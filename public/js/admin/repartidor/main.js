import * as apiReal from "./api.js";
import * as demo from "./demo.js";
import { cerrarSesion as cerrarSesionApp, protegerRuta, ROLES_POR_PAGINA_ADMIN } from "../../compartido/auth.js";
import {
  iniciales,
  inicializarMenus,
  mostrarAviso,
  mostrarBloqueo,
  mostrarEstadoVacio,
  folioCorto,
} from "../cocina/ui.js";
import {
  formatearFechaLarga,
  formatearReloj,
  parsearFechaSql,
} from "../cocina/tiempo.js";
import { crearTarjeta, llenarDetalle, moneda, renderizarLista } from "./ui.js";

const INTERVALO_ACTUALIZACION = 10000;
const INTERVALO_RELOJ = 20000;

const refs = {
  lista: document.getElementById("lista-pedidos"),
  contenido: document.getElementById("reparto-contenido"),
  bloqueo: document.getElementById("bloqueo"),
  avisos: document.getElementById("avisos"),
  etiquetaModo: document.getElementById("etiqueta-demo"),
  relojHora: document.getElementById("reloj-hora"),
  relojFecha: document.getElementById("reloj-fecha"),
  eyebrow: document.getElementById("cocina-eyebrow"),
  eyebrowTexto: document.getElementById("cocina-eyebrow-texto"),
  titulo: document.getElementById("reparto-titulo"),
  tipo: document.getElementById("tipo-pedido"),
  menuAdmin: document.getElementById("menu-admin-contenedor"),
  iniciales: document.getElementById("usuario-iniciales"),
  nombre: document.getElementById("usuario-nombre"),
  rol: document.getElementById("usuario-rol"),
  cerrarSesion: [...document.querySelectorAll("[data-cerrar-sesion]")],
  detalle: {
    dialogo: document.getElementById("dialogo-detalle"),
    titulo: document.getElementById("detalle-titulo"),
    folio: document.getElementById("detalle-folio"),
    cuerpo: document.getElementById("detalle-cuerpo"),
    terminar: document.getElementById("detalle-terminar"),
    cerrar: document.querySelectorAll("[data-cerrar-detalle]"),
  },
  confirmar: {
    dialogo: document.getElementById("dialogo-confirmar"),
    texto: document.getElementById("confirmar-texto"),
    aceptar: document.getElementById("confirmar-aceptar"),
  },
};

const estado = {
  fuente: apiReal,
  modoDemo: false,
  pedidos: [],
  desfase: 0,
  idsConocidos: null,
  enCurso: new Set(),
  cargando: false,
  temporizador: null,
  idDetalle: null,
  idConfirmar: null,
};

const ahora = () => Date.now() + estado.desfase;
const tipoActual = () => refs.tipo.value;

/* ---------- Datos ---------- */

function aplicarDatos(datos, tipo) {
  const servidorMs = parsearFechaSql(datos.ahora);
  estado.desfase = Number.isNaN(servidorMs) ? 0 : servidorMs - Date.now();
  estado.pedidos = datos.pedidos.map((p) => ({
    ...p,
    creadoMs: parsearFechaSql(p.fecha_creacion),
    estimadaMs: parsearFechaSql(p.fecha_entrega_estimada),
    actualizadoMs: parsearFechaSql(p.fecha_actualizacion),
  }));

  const ids = new Set(estado.pedidos.map((p) => p.id_pedido));
  if (estado.idsConocidos && tipo === "en_camino") {
    for (const pedido of estado.pedidos) {
      if (!estado.idsConocidos.has(pedido.id_pedido)) {
        mostrarAviso(refs.avisos, `Nuevo pedido en camino ${folioCorto(pedido.folio, pedido.id_pedido)}`, "info");
      }
    }
  }
  estado.idsConocidos = ids;

  const usuario = datos.usuario;
  refs.iniciales.textContent = iniciales(usuario.nombre);
  refs.nombre.textContent = usuario.nombre;
  refs.rol.textContent = usuario.rol === "administrador" ? "Administrador" : "Repartidor";
  refs.menuAdmin.hidden = usuario.rol !== "administrador";
}

function activarDemo(motivo) {
  estado.fuente = demo;
  estado.modoDemo = true;
  refs.etiquetaModo.hidden = false;
  if (motivo) console.warn("Pantalla de repartidor en modo demostración:", motivo);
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
  cerrarDialogos();
  refs.contenido.hidden = true;
  refs.bloqueo.hidden = false;
  mostrarBloqueo(refs.bloqueo, {
    mensaje: error.message,
    urlLogin: "login.html",
    urlInicio: "../index.html",
  });
}

async function cargar(inicial = false) {
  if (estado.cargando) return;
  estado.cargando = true;
  const tipo = tipoActual();
  try {
    const datos = await estado.fuente.obtenerPedidos(tipo);
    if (tipo !== tipoActual()) return; // el usuario cambió de selector mientras cargaba
    aplicarDatos(datos, tipo);
    renderizar();
  } catch (error) {
    if (manejarSesion(error)) {
      // sesión expirada o sin permiso: ya se redirigió o bloqueó
    } else if (inicial) {
      mostrarAviso(refs.avisos, error.message, "error");
    } else {
      console.warn("No se pudo actualizar la pantalla de repartidor:", error);
    }
  } finally {
    estado.cargando = false;
  }
}

/* ---------- Render ---------- */

function renderizar() {
  const referencia = ahora();
  const tipo = tipoActual();
  const total = estado.pedidos.length;

  if (tipo === "en_camino") {
    refs.titulo.textContent = "Pedidos en camino";
    refs.eyebrowTexto.textContent =
      total === 0 ? "Sin entregas pendientes" : total === 1 ? "1 pedido por entregar" : `${total} pedidos por entregar`;
  } else {
    refs.titulo.textContent = "Pedidos entregados";
    refs.eyebrowTexto.textContent = total === 1 ? "1 entrega hoy" : `${total} entregas hoy`;
  }
  const hayAtraso = tipo === "en_camino" && estado.pedidos.some((p) => referencia > p.estimadaMs);
  refs.eyebrow.classList.toggle("cocina-intro__eyebrow--alerta", hayAtraso);
  document.title = `${tipo === "en_camino" && total > 0 ? `(${total}) ` : ""}Pantalla de repartidor - Carlos JR`;

  if (total === 0) {
    mostrarEstadoVacio(refs.lista, {
      titulo: tipo === "en_camino" ? "No hay pedidos en camino" : "Aún no hay entregas hoy",
      texto:
        tipo === "en_camino"
          ? "Cuando cocina entregue una orden a reparto aparecerá aquí automáticamente."
          : "Los pedidos que termines hoy se mostrarán en esta lista.",
    });
    refs.lista.classList.add("reparto-lista--vacia");
    return;
  }

  refs.lista.classList.remove("reparto-lista--vacia");
  renderizarLista(
    refs.lista,
    estado.pedidos.map((pedido) =>
      crearTarjeta(pedido, {
        creadoMs: pedido.creadoMs,
        estimadaMs: pedido.estimadaMs,
        actualizadoMs: pedido.actualizadoMs,
        ahoraMs: referencia,
        ocupada: estado.enCurso.has(pedido.id_pedido),
      }),
    ),
  );
}

function actualizarRelojPantalla() {
  const referencia = ahora();
  refs.relojHora.textContent = formatearReloj(referencia);
  refs.relojHora.dateTime = new Date(referencia).toISOString();
  refs.relojFecha.textContent = formatearFechaLarga(referencia);
}

/* ---------- Acciones ---------- */

const buscarPedido = (id) => estado.pedidos.find((p) => p.id_pedido === id);

function abrirDetalle(id) {
  const pedido = buscarPedido(id);
  if (!pedido) return;
  estado.idDetalle = id;
  llenarDetalle(refs.detalle, pedido);
  if (!refs.detalle.dialogo.open) refs.detalle.dialogo.showModal();
}

function pedirConfirmacion(id) {
  const pedido = buscarPedido(id);
  if (!pedido || pedido.estado !== "en_camino") return;
  estado.idConfirmar = id;
  const numero = folioCorto(pedido.folio, pedido.id_pedido);
  refs.confirmar.texto.textContent =
    pedido.metodo_pago === "efectivo"
      ? `¿Confirmas que entregaste el pedido ${numero}? Recuerda cobrar ${moneda(pedido.total)} en efectivo.`
      : `¿Confirmas que entregaste el pedido ${numero}? El pago ya se realizó por transferencia.`;
  refs.confirmar.dialogo.showModal();
}

async function terminar(id) {
  const pedido = buscarPedido(id);
  if (!pedido || pedido.estado !== "en_camino" || estado.enCurso.has(id)) return;

  estado.enCurso.add(id);
  renderizar();
  try {
    await estado.fuente.terminarPedido(id);
    estado.pedidos = estado.pedidos.filter((p) => p.id_pedido !== id);
    estado.idsConocidos?.delete(id);
    mostrarAviso(refs.avisos, `Pedido ${folioCorto(pedido.folio, id)} entregado`, "exito");
  } catch (error) {
    if (manejarSesion(error)) return;
    mostrarAviso(refs.avisos, error.message, "error");
    void cargar();
  } finally {
    estado.enCurso.delete(id);
    renderizar();
  }
}

function cerrarDialogos() {
  for (const dialogo of [refs.detalle.dialogo, refs.confirmar.dialogo]) {
    if (dialogo.open) dialogo.close();
  }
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

refs.lista.addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-accion]");
  if (!boton) return;
  const id = Number(boton.closest("[data-id]").dataset.id);
  if (boton.dataset.accion === "detalles") abrirDetalle(id);
  if (boton.dataset.accion === "terminar") pedirConfirmacion(id);
});

refs.tipo.addEventListener("change", () => {
  estado.pedidos = [];
  estado.idsConocidos = null;
  renderizar();
  void cargar();
});

refs.detalle.terminar.addEventListener("click", () => {
  const id = estado.idDetalle;
  refs.detalle.dialogo.close();
  pedirConfirmacion(id);
});

for (const boton of refs.detalle.cerrar) {
  boton.addEventListener("click", () => refs.detalle.dialogo.close());
}

for (const dialogo of [refs.detalle.dialogo, refs.confirmar.dialogo]) {
  // Clic en el fondo oscuro cierra el diálogo.
  dialogo.addEventListener("click", (evento) => {
    if (evento.target === dialogo) dialogo.close();
  });
}

refs.confirmar.aceptar.addEventListener("click", () => {
  const id = estado.idConfirmar;
  refs.confirmar.dialogo.close();
  void terminar(id);
});

for (const boton of document.querySelectorAll("[data-cancelar-confirmacion]")) {
  boton.addEventListener("click", () => refs.confirmar.dialogo.close());
}

for (const boton of refs.cerrarSesion) {
  boton.addEventListener("click", () => cerrarSesionApp(true));
}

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
  } else if (!(await protegerRuta(ROLES_POR_PAGINA_ADMIN["admin-repartidor.html"]))) {
    return; // sin sesión o sin rol: protegerRuta ya redirigió
  }
  await cargar(true);
  actualizarRelojPantalla();
  iniciarActualizacion();
}

void iniciar();
