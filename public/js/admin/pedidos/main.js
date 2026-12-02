import Swal from "../../../vendor/sweetalert2.esm.all.js";
import * as apiReal from "./api.js";
import {
  SIGUIENTE,
  mostrarAviso,
  mostrarBloqueo,
  renderizarDetalle,
  renderizarKpis,
  renderizarTabla,
  textoEstado,
} from "./ui.js";
import {
  formatearDia,
  formatearHoraCompleta,
  minutosEntre,
  parsearFechaSql,
} from "./tiempo.js";

const INTERVALO_ACTUALIZACION = 10000;
const MAX_BUSQUEDA = 50;
const ESTADOS_ACTIVOS = ["pendiente", "preparando", "en_camino"];

const modoDemo = new URLSearchParams(window.location.search).get("demo") === "1";
const fuente = modoDemo ? await import("./demo.js") : apiReal;

const $ = (id) => document.getElementById(id);

const refs = {
  contenido: $("pedidos-contenido"),
  bloqueo: $("bloqueo"),
  etiquetaDemo: $("etiqueta-demo"),
  tabla: $("tabla-pedidos"),
  conteo: $("conteo-pedidos"),
  avisos: $("avisos"),
  ultima: $("ultima-actualizacion"),
  btnActualizar: $("btn-actualizar"),
  busqueda: $("buscar-pedido"),
  filtroEstado: $("filtro-estado"),
  filtroFecha: $("filtro-fecha"),
  btnHoy: $("btn-hoy"),
  kpis: {
    kpiPendientes: $("kpi-pendientes"),
    kpiPreparando: $("kpi-preparando"),
    kpiEnCamino: $("kpi-en-camino"),
    kpiEntregados: $("kpi-entregados"),
    kpiRetrasados: $("kpi-retrasados"),
    kpiUmbral: $("kpi-umbral"),
    kpiRetrasoTarjeta: $("kpi-retraso-tarjeta"),
  },
  dialogo: $("dialogo-detalle"),
  detalle: {
    folio: $("detalle-folio"),
    estado: $("detalle-estado"),
    tiempo: $("detalle-tiempo"),
    cancelado: $("detalle-cancelado"),
    motivo: $("detalle-motivo"),
    entrega: $("detalle-entrega"),
    items: $("detalle-items"),
    totales: $("detalle-totales"),
    historial: $("detalle-historial"),
    ayuda: $("detalle-ayuda"),
    avanzar: $("detalle-avanzar"),
    cancelar: $("detalle-cancelar"),
  },
};

const estado = {
  pedidos: [],
  umbral: 30,
  desfase: 0,
  hoy: formatearDia(Date.now()),
  idsConocidos: null,
  enCurso: new Set(),
  detalleActual: null,
  secuencia: 0,
  temporizador: null,
  fallando: false,
  cargado: false,
};

const ahora = () => Date.now() + estado.desfase;

function normalizar(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/* ---------- Render ---------- */

function enriquecer(pedido) {
  const creadoMs = parsearFechaSql(pedido.fecha_creacion);
  const finMs = pedido.fecha_fin ? parsearFechaSql(pedido.fecha_fin) : ahora();
  const minutos = minutosEntre(creadoMs, finMs);
  return {
    ...pedido,
    creadoMs,
    minutos,
    retrasado: ESTADOS_ACTIVOS.includes(pedido.estado) && minutos >= estado.umbral,
  };
}

function render() {
  const enriquecidos = estado.pedidos.map(enriquecer);

  // La búsqueda afecta tarjetas y tabla; el filtro de estado solo la tabla,
  // para que los contadores sigan mostrando el panorama completo.
  const termino = normalizar(refs.busqueda.value.trim());
  const porBusqueda = termino
    ? enriquecidos.filter(
        (p) => normalizar(p.folio).includes(termino) || normalizar(p.nombre_cliente).includes(termino),
      )
    : enriquecidos;

  const cuenta = (e) => porBusqueda.filter((p) => p.estado === e).length;
  renderizarKpis(
    refs.kpis,
    {
      pendientes: cuenta("pendiente"),
      preparando: cuenta("preparando"),
      enCamino: cuenta("en_camino"),
      entregados: cuenta("entregado"),
      retrasados: porBusqueda.filter((p) => p.retrasado).length,
    },
    estado.umbral,
  );

  const filtro = refs.filtroEstado.value;
  const visibles = filtro === "todos" ? porBusqueda : porBusqueda.filter((p) => p.estado === filtro);

  let mensajeVacio = "No hay órdenes para esta fecha.";
  if (!estado.cargado) mensajeVacio = "Cargando órdenes...";
  else if (estado.pedidos.length > 0) mensajeVacio = "Ninguna orden coincide con los filtros.";

  renderizarTabla(refs.tabla, visibles, {
    ahoraMs: ahora(),
    enCurso: estado.enCurso,
    mensajeVacio,
  });
  refs.conteo.textContent = estado.cargado
    ? `${visibles.length} de ${estado.pedidos.length} órdenes`
    : "Cargando órdenes...";
}

/* ---------- Datos ---------- */

function bloquearAcceso(error) {
  detenerActualizacion();
  refs.contenido.hidden = true;
  refs.bloqueo.hidden = false;
  const acciones = [
    { texto: "Iniciar sesión", href: "login.html", primario: true },
    { texto: "Ir al inicio", href: "../index.html" },
  ];
  if (!modoDemo) acciones.push({ texto: "Ver demostración", href: "?demo=1" });
  mostrarBloqueo(refs.bloqueo, {
    titulo: error.estado === 403 ? "Acceso restringido" : "Inicia sesión",
    mensaje: error.message,
    acciones,
  });
}

function esErrorDeAcceso(error) {
  return error.estado === 401 || error.estado === 403;
}

function detectarNuevas(pedidos) {
  const ids = new Set(pedidos.map((p) => p.id_pedido));
  if (estado.idsConocidos) {
    for (const pedido of pedidos) {
      if (!estado.idsConocidos.has(pedido.id_pedido) && pedido.estado === "pendiente") {
        mostrarAviso(refs.avisos, `Nueva orden ${pedido.folio}`, "info");
      }
    }
  }
  estado.idsConocidos = ids;
}

async function cargar() {
  const token = ++estado.secuencia;
  const fecha = refs.filtroFecha.value || undefined;

  try {
    const datos = await fuente.obtenerPedidos(fecha);
    if (token !== estado.secuencia) return; // llegó una respuesta más reciente

    const servidorMs = parsearFechaSql(datos.ahora);
    estado.desfase = Number.isNaN(servidorMs) ? 0 : servidorMs - Date.now();
    estado.umbral = Number(datos.umbral_retraso_minutos) || 30;
    estado.hoy = datos.hoy || estado.hoy;
    estado.pedidos = datos.pedidos;
    estado.cargado = true;

    if (!refs.filtroFecha.value) refs.filtroFecha.value = datos.fecha;
    refs.filtroFecha.max = estado.hoy;

    detectarNuevas(datos.pedidos);
    refs.bloqueo.hidden = true;
    refs.contenido.hidden = false;
    refs.ultima.textContent = formatearHoraCompleta(ahora());

    if (estado.fallando) {
      estado.fallando = false;
      mostrarAviso(refs.avisos, "Conexión restablecida.", "exito");
    }
    render();
    await refrescarDetalleAbierto();
  } catch (error) {
    if (token !== estado.secuencia) return;
    if (esErrorDeAcceso(error)) {
      bloquearAcceso(error);
      return;
    }
    if (!estado.cargado) {
      estado.cargado = true;
      estado.pedidos = [];
      renderizarTabla(refs.tabla, [], {
        ahoraMs: ahora(),
        enCurso: estado.enCurso,
        mensajeVacio: "No se pudieron cargar las órdenes. Verifica la conexión con el servidor.",
      });
      refs.conteo.textContent = "Sin datos";
    }
    if (!estado.fallando) {
      estado.fallando = true;
      mostrarAviso(refs.avisos, error.message, "error");
    }
  }
}

function iniciarActualizacion() {
  detenerActualizacion();
  if (document.hidden) return;
  estado.temporizador = window.setInterval(cargar, INTERVALO_ACTUALIZACION);
}

function detenerActualizacion() {
  if (estado.temporizador !== null) {
    window.clearInterval(estado.temporizador);
    estado.temporizador = null;
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    detenerActualizacion();
  } else {
    cargar();
    iniciarActualizacion();
  }
});

/* ---------- Cambio de estado ---------- */

async function solicitarAvance(idPedido) {
  const pedido = estado.pedidos.find((p) => p.id_pedido === idPedido);
  const siguiente = pedido ? SIGUIENTE[pedido.estado] : null;
  if (!pedido || !siguiente || estado.enCurso.has(idPedido)) return false;

  const respuesta = await Swal.fire({
    icon: "question",
    title: "Cambiar estado",
    text: `El pedido ${pedido.folio} pasará de ${textoEstado(pedido.estado)} a ${textoEstado(siguiente)}. Quedará registrado a tu nombre en el historial.`,
    showCancelButton: true,
    confirmButtonText: `Pasar a ${textoEstado(siguiente)}`,
    cancelButtonText: "Volver",
    confirmButtonColor: "#fbbf24",
  });
  if (!respuesta.isConfirmed) return false;

  estado.enCurso.add(idPedido);
  render();
  let aplicado = false;
  try {
    await fuente.cambiarEstado(idPedido, siguiente);
    aplicado = true;
    mostrarAviso(refs.avisos, `${pedido.folio}: ${textoEstado(siguiente)}`, "exito");
  } catch (error) {
    if (esErrorDeAcceso(error)) {
      bloquearAcceso(error);
    } else {
      mostrarAviso(refs.avisos, error.message, error.estado === 409 ? "advertencia" : "error");
    }
  } finally {
    estado.enCurso.delete(idPedido);
    await cargar();
  }
  return aplicado;
}

/* ---------- Detalle ---------- */

function contextoDetalle() {
  return { ahoraMs: ahora(), umbral: estado.umbral };
}

async function abrirDetalle(idPedido) {
  try {
    const detalle = await fuente.obtenerDetalle(idPedido);
    estado.detalleActual = detalle;
    renderizarDetalle(refs.detalle, detalle, contextoDetalle());
    if (!refs.dialogo.open) refs.dialogo.showModal();
  } catch (error) {
    if (esErrorDeAcceso(error)) bloquearAcceso(error);
    else mostrarAviso(refs.avisos, error.message, "error");
  }
}

async function refrescarDetalleAbierto() {
  if (!refs.dialogo.open || !estado.detalleActual) return;
  try {
    const detalle = await fuente.obtenerDetalle(estado.detalleActual.id_pedido);
    estado.detalleActual = detalle;
    renderizarDetalle(refs.detalle, detalle, contextoDetalle());
  } catch {
    // El detalle abierto se conserva; el siguiente ciclo lo reintenta.
  }
}

function cerrarDetalle() {
  refs.dialogo.close();
  estado.detalleActual = null;
}

/* ---------- Eventos ---------- */

refs.tabla.addEventListener("click", (evento) => {
  const boton = evento.target.closest("button[data-accion]");
  if (!boton || boton.disabled) return;
  const id = Number(boton.dataset.id);
  if (boton.dataset.accion === "detalle") abrirDetalle(id);
  else if (boton.dataset.accion === "avanzar") solicitarAvance(id);
});

refs.detalle.avanzar.addEventListener("click", async () => {
  const id = estado.detalleActual?.id_pedido;
  if (!id) return;
  // El modal nativo cubre cualquier otro diálogo, por eso se cierra durante la confirmación.
  cerrarDetalle();
  await solicitarAvance(id);
  await abrirDetalle(id);
});

$("cerrar-detalle").addEventListener("click", cerrarDetalle);
refs.dialogo.addEventListener("click", (evento) => {
  if (evento.target === refs.dialogo) cerrarDetalle();
});
refs.dialogo.addEventListener("close", () => {
  estado.detalleActual = null;
});

refs.busqueda.addEventListener("input", () => {
  // Solo letras, números, espacios y guion; máximo 50 caracteres.
  const limpio = refs.busqueda.value.replace(/[^\p{L}\p{N}\s-]/gu, "").slice(0, MAX_BUSQUEDA);
  if (limpio !== refs.busqueda.value) refs.busqueda.value = limpio;
  render();
});

refs.filtroEstado.addEventListener("change", render);

refs.filtroFecha.addEventListener("change", () => {
  estado.cargado = false;
  estado.pedidos = [];
  render();
  cargar();
});

refs.btnHoy.addEventListener("click", () => {
  refs.filtroFecha.value = estado.hoy;
  estado.cargado = false;
  estado.pedidos = [];
  render();
  cargar();
});

refs.btnActualizar.addEventListener("click", cargar);

/* ---------- Arranque ---------- */

if (modoDemo) refs.etiquetaDemo.hidden = false;
render();
await cargar();
if (!refs.contenido.hidden) iniciarActualizacion();
