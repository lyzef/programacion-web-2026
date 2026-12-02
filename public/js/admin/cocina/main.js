import * as apiReal from "./api.js";
import * as demo from "./demo.js";
import { cerrarSesion as cerrarSesionApp, protegerRuta, ROLES_POR_PAGINA_ADMIN } from "../../compartido/auth.js";
import {
  actualizarReloj,
  actualizarResumen,
  crearTarjeta,
  folioCorto,
  iniciales,
  inicializarMenus,
  mostrarAviso,
  mostrarBloqueo,
  mostrarEstadoVacio,
  renderizarTablero,
} from "./ui.js";
import {
  formatearDuracion,
  formatearFechaLarga,
  formatearHora,
  formatearReloj,
  minutosTranscurridos,
  parsearFechaSql,
} from "./tiempo.js";

const INTERVALO_ACTUALIZACION = 10000;
const INTERVALO_RELOJ = 20000;
const DURACION_NUEVA = 20000;
const ESTADOS_ACTIVOS = ["pendiente", "preparando", "en_camino"];
const SIGUIENTE = { pendiente: "preparando", preparando: "en_camino" };
const ACCION = {
  pendiente: "Aceptar / Iniciar preparación",
  preparando: "Marcar como entregado",
};
const TITULOS = {
  pendiente: "Pendientes",
  preparando: "En preparación",
  en_camino: "En camino",
};

const refs = {
  tablero: document.getElementById("tablero"),
  contenido: document.getElementById("cocina-contenido"),
  avisos: document.getElementById("avisos"),
  etiquetaModo: document.getElementById("etiqueta-demo"),
  relojHora: document.getElementById("reloj-hora"),
  relojFecha: document.getElementById("reloj-fecha"),
  contadorActivas: document.getElementById("contador-activas"),
  contadorEntregadas: document.getElementById("contador-entregadas"),
  kpiActivas: document.getElementById("kpi-activas"),
  kpiPreparando: document.getElementById("kpi-preparando"),
  kpiEnCamino: document.getElementById("kpi-en-camino"),
  eyebrow: document.getElementById("cocina-eyebrow"),
  eyebrowTexto: document.getElementById("cocina-eyebrow-texto"),
  indicadorNuevas: document.getElementById("indicador-nuevas"),
  indicadorNuevasTexto: document.getElementById("indicador-nuevas-texto"),
  busqueda: document.getElementById("buscar-pedido"),
  filtroEstado: document.getElementById("filtro-estado"),
  orden: document.getElementById("orden-pedidos"),
  pestanas: [...document.querySelectorAll("[data-vista]")],
  botonSimular: document.getElementById("simular-pedido"),
  menuAdmin: document.getElementById("menu-admin-contenedor"),
  iniciales: document.getElementById("usuario-iniciales"),
  nombre: document.getElementById("usuario-nombre"),
  rol: document.getElementById("usuario-rol"),
  cerrarSesion: document.getElementById("cerrar-sesion"),
};

const estado = {
  fuente: apiReal,
  modoDemo: false,
  pedidos: [],
  umbral: 30,
  desfase: 0,
  vista: "activas",
  idsConocidos: null,
  nuevas: new Map(),
  enCurso: new Set(),
  cargando: false,
  temporizador: null,
};

const ahora = () => Date.now() + estado.desfase;

function normalizar(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/* ---------- Datos ---------- */

function aplicarDatos(datos) {
  estado.umbral = Number(datos.umbral_retraso_minutos) || 30;
  const servidorMs = parsearFechaSql(datos.ahora);
  estado.desfase = Number.isNaN(servidorMs) ? 0 : servidorMs - Date.now();
  estado.pedidos = datos.pedidos.map((pedido) => ({
    ...pedido,
    creadoMs: parsearFechaSql(pedido.fecha_creacion),
  }));

  const ids = new Set(estado.pedidos.map((p) => p.id_pedido));
  if (estado.idsConocidos) {
    for (const pedido of estado.pedidos) {
      if (!estado.idsConocidos.has(pedido.id_pedido) && pedido.estado === "pendiente") {
        estado.nuevas.set(pedido.id_pedido, Date.now() + DURACION_NUEVA);
        mostrarAviso(refs.avisos, `Nueva orden ${folioCorto(pedido.folio, pedido.id_pedido)}`, "info");
      }
    }
  }
  estado.idsConocidos = ids;
  mostrarUsuario(datos.usuario);
}

function mostrarUsuario(usuario) {
  refs.iniciales.textContent = iniciales(usuario.nombre);
  refs.nombre.textContent = usuario.nombre;
  refs.rol.textContent = usuario.rol === "administrador" ? "Administrador" : "Cocinero";
  refs.menuAdmin.hidden = usuario.rol !== "administrador";
}

function activarDemo(motivo) {
  estado.fuente = demo;
  estado.modoDemo = true;
  refs.etiquetaModo.hidden = false;
  refs.botonSimular.hidden = false;
  if (motivo) console.warn("Pantalla de cocina en modo demostración:", motivo);
}

/** 401: la sesión expiró -> a Iniciar sesión. 403: sin permiso -> bloqueo. Devuelve true si lo manejó. */
function manejarSesion(error) {
  if (error.estado === 401) {
    cerrarSesionApp(true);
    return true;
  }
  if (error.estado === 403) {
    bloquearAcceso(error);
    return true;
  }
  return false;
}

function bloquearAcceso(error) {
  detenerActualizacion();
  refs.contenido.hidden = true;
  const bloqueo = document.getElementById("bloqueo");
  bloqueo.hidden = false;
  mostrarBloqueo(bloqueo, {
    mensaje: error.message,
    urlLogin: "login.html",
    urlInicio: "../index.html",
  });
}

async function cargar(inicial = false) {
  if (estado.cargando) return;
  estado.cargando = true;
  try {
    aplicarDatos(await estado.fuente.obtenerPedidos());
    renderizar();
  } catch (error) {
    if (manejarSesion(error)) {
      // sesión expirada o sin permiso: ya se redirigió o bloqueó
    } else if (!inicial) {
      console.warn("No se pudo actualizar la pantalla de cocina:", error);
    } else {
      mostrarAviso(refs.avisos, error.message, "error");
    }
  } finally {
    estado.cargando = false;
  }
}

/* ---------- Render ---------- */

function describir(pedido, referencia) {
  const minutos = minutosTranscurridos(pedido.creadoMs, referencia);
  const activo = ESTADOS_ACTIVOS.includes(pedido.estado);
  return {
    textoTiempo: activo ? formatearDuracion(minutos) : "Entregado",
    retrasada: activo && minutos >= estado.umbral,
    horaIngreso: formatearHora(pedido.creadoMs),
    minutos,
  };
}

function coincideBusqueda(pedido, texto) {
  if (!texto) return true;
  return (
    normalizar(pedido.folio).includes(texto) ||
    normalizar(pedido.nombre_cliente).includes(texto)
  );
}

function ordenar(lista) {
  const factor = refs.orden.value === "recientes" ? -1 : 1;
  return [...lista].sort(
    (a, b) => factor * (a.creadoMs - b.creadoMs || a.id_pedido - b.id_pedido),
  );
}

function renderizar() {
  const referencia = ahora();
  for (const [id, expira] of estado.nuevas) {
    if (expira <= Date.now()) estado.nuevas.delete(id);
  }

  const activos = estado.pedidos.filter((p) => ESTADOS_ACTIVOS.includes(p.estado));
  const entregados = estado.pedidos.filter((p) => p.estado === "entregado");
  const textoBusqueda = normalizar(refs.busqueda.value.trim());
  const verActivas = estado.vista === "activas";

  actualizarResumen(refs, {
    activas: activos.length,
    entregadas: entregados.length,
    preparando: activos.filter((p) => p.estado === "preparando").length,
    enCamino: activos.filter((p) => p.estado === "en_camino").length,
    retrasadas: activos.filter((p) => describir(p, referencia).retrasada).length,
    nuevas: activos.filter((p) => estado.nuevas.has(p.id_pedido)).length,
  });

  refs.filtroEstado.hidden = !verActivas;

  const construirTarjetas = (lista, esPrimeraColumnaOrdenada) =>
    ordenar(lista.filter((p) => coincideBusqueda(p, textoBusqueda))).map((pedido, indice) => {
      const info = describir(pedido, referencia);
      return crearTarjeta(pedido, {
        ...info,
        destacada: esPrimeraColumnaOrdenada && indice === 0 && refs.orden.value !== "recientes",
        nueva: estado.nuevas.has(pedido.id_pedido),
        ocupada: estado.enCurso.has(pedido.id_pedido),
        accion: ACCION[pedido.estado] ?? null,
      });
    });

  let columnas;
  if (verActivas) {
    const seleccion = refs.filtroEstado.value;
    const claves = ESTADOS_ACTIVOS.filter((c) => seleccion === "todos" || c === seleccion);
    columnas = claves.map((clave) => {
      const tarjetas = construirTarjetas(
        activos.filter((p) => p.estado === clave),
        clave !== "en_camino",
      );
      return { clave, titulo: TITULOS[clave], total: tarjetas.length, tarjetas };
    });
  } else {
    const tarjetas = construirTarjetas(entregados, false);
    columnas = [{ clave: "entregado", titulo: "Entregadas hoy", total: tarjetas.length, tarjetas }];
  }

  const totalMostrado = columnas.reduce((suma, c) => suma + c.total, 0);
  if (totalMostrado === 0 && verActivas && activos.length === 0) {
    mostrarEstadoVacio(refs.tablero, {
      titulo: "No hay pedidos pendientes",
      texto: "La cocina está al día. Las órdenes nuevas aparecerán aquí automáticamente.",
    });
  } else if (totalMostrado === 0 && textoBusqueda) {
    mostrarEstadoVacio(refs.tablero, {
      titulo: "Sin coincidencias",
      texto: "No encontramos órdenes con ese folio o cliente.",
    });
  } else {
    renderizarTablero(refs.tablero, columnas, columnas.length === 1);
  }
}

function actualizarRelojPantalla() {
  const referencia = ahora();
  actualizarReloj(refs, referencia, formatearReloj(referencia), formatearFechaLarga(referencia));
}

/* ---------- Acciones ---------- */

async function avanzar(idPedido) {
  const pedido = estado.pedidos.find((p) => p.id_pedido === idPedido);
  const siguiente = pedido && SIGUIENTE[pedido.estado];
  if (!siguiente || estado.enCurso.has(idPedido)) return;

  estado.enCurso.add(idPedido);
  renderizar();
  try {
    const respuesta = await estado.fuente.avanzarEstado(idPedido, siguiente);
    pedido.estado = respuesta.estado ?? siguiente;
    estado.nuevas.delete(idPedido);
    mostrarAviso(
      refs.avisos,
      siguiente === "preparando"
        ? `${folioCorto(pedido.folio, pedido.id_pedido)} pasó a preparación`
        : `${folioCorto(pedido.folio, pedido.id_pedido)} entregado a reparto`,
      "exito",
    );
  } catch (error) {
    if (manejarSesion(error)) return;
    mostrarAviso(refs.avisos, error.message, "error");
    void cargar();
  } finally {
    estado.enCurso.delete(idPedido);
    renderizar();
  }
}

function cambiarVista(vista) {
  estado.vista = vista;
  for (const pestana of refs.pestanas) {
    const activa = pestana.dataset.vista === vista;
    pestana.classList.toggle("cocina-pestana--activa", activa);
    pestana.setAttribute("aria-selected", String(activa));
  }
  renderizar();
}

function detenerActualizacion() {
  window.clearInterval(estado.temporizador);
  estado.temporizador = null;
}

function iniciarActualizacion() {
  detenerActualizacion();
  estado.temporizador = window.setInterval(() => {
    if (!document.hidden) void cargar();
  }, INTERVALO_ACTUALIZACION);
}

/* ---------- Eventos ---------- */

refs.tablero.addEventListener("click", (evento) => {
  const boton = evento.target.closest('[data-accion="avanzar"]');
  if (!boton) return;
  const tarjeta = boton.closest("[data-id]");
  void avanzar(Number(tarjeta.dataset.id));
});

for (const pestana of refs.pestanas) {
  pestana.addEventListener("click", () => cambiarVista(pestana.dataset.vista));
}
refs.busqueda.addEventListener("input", renderizar);
refs.filtroEstado.addEventListener("change", renderizar);
refs.orden.addEventListener("change", renderizar);

refs.botonSimular.addEventListener("click", () => {
  demo.simularPedido();
  void cargar();
});

refs.cerrarSesion.addEventListener("click", () => cerrarSesionApp(true));

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !estado.modoDemo) void cargar();
});

/* ---------- Inicio ---------- */

async function iniciar() {
  inicializarMenus();
  actualizarRelojPantalla();
  window.setInterval(() => {
    actualizarRelojPantalla();
    renderizar();
  }, INTERVALO_RELOJ);

  if (new URLSearchParams(window.location.search).get("demo") === "1") {
    activarDemo("Activado con ?demo=1");
  } else if (!(await protegerRuta(ROLES_POR_PAGINA_ADMIN["admin-cocina.html"]))) {
    return; // sin sesión o sin rol: protegerRuta ya redirigió
  }
  await cargar(true);
  actualizarRelojPantalla();
  iniciarActualizacion();
}

void iniciar();
