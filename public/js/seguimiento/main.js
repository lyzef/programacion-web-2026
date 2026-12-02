import { inicializarNavegacion } from "../compartido/navegacion.js";
import { inicializarTema } from "../compartido/tema.js";
import Swal from "../../vendor/sweetalert2.esm.all.js";
import { cancelarPedido, obtenerPedido } from "./api.js";
import { modoDemo } from "./demo.js";
import {
  anunciar,
  configurarSoporte,
  esEstadoFinal,
  marcarSinConexion,
  mostrarEstadoPantalla,
  renderizarPedido,
  textoEstado,
} from "./ui.js";

// Canal de contacto del restaurante (WhatsApp, lada país + número, sin signos).
const TELEFONO_SOPORTE = "526122126676";
const INTERVALO_ACTUALIZACION_MS = 15000;
const MOTIVO_MIN = 5;
const MOTIVO_MAX = 200;

const parametros = new URLSearchParams(window.location.search);
const idPedido = Number.parseInt(parametros.get("id") ?? "", 10);
const folio = (parametros.get("folio") ?? "").trim();

let datosActuales = null;
let temporizador = null;
let consultando = false;
let cancelando = false;

inicializarTema();
inicializarNavegacion();

const ACCIONES_SESION = [
  { texto: "Iniciar sesión", href: "login.html?next=seguimiento-pedido.html", primario: true },
  { texto: "Volver al Menú", href: "menu.html" },
];

const ACCIONES_VOLVER = [
  { texto: "Ver mis pedidos", href: "perfil.html#mis-pedidos", primario: true },
  { texto: "Volver al Menú", href: "menu.html" },
];

function mostrarError(error) {
  if (error.estado === 401) {
    mostrarEstadoPantalla({
      titulo: "Inicia sesión",
      mensaje: "Debes iniciar sesión para consultar el seguimiento de tu pedido.",
      acciones: ACCIONES_SESION,
    });
  } else if (error.estado === 404) {
    mostrarEstadoPantalla({
      titulo: "Pedido no encontrado",
      mensaje:
        "No encontramos este pedido en tu cuenta. Revisa el enlace o entra desde tus pedidos.",
      acciones: ACCIONES_VOLVER,
    });
  } else {
    mostrarEstadoPantalla({
      titulo: "No pudimos cargar tu pedido",
      mensaje: error.message || "Ocurrió un error inesperado. Intenta de nuevo.",
      acciones: [
        { texto: "Reintentar", href: window.location.href, primario: true },
        { texto: "Volver al Menú", href: "menu.html" },
      ],
    });
  }
}

function aplicarDatos(datos) {
  const estadoAnterior = datosActuales?.pedido.estado;
  datosActuales = datos;
  renderizarPedido(datos);
  configurarSoporte(datos.pedido, TELEFONO_SOPORTE);
  marcarSinConexion(false);

  if (estadoAnterior && estadoAnterior !== datos.pedido.estado) {
    anunciar(`Tu pedido ahora está: ${textoEstado(datos.pedido.estado)}.`);
  }

  if (esEstadoFinal(datos.pedido.estado)) detenerActualizacion();
}

async function cargar() {
  if (consultando) return;
  consultando = true;
  try {
    aplicarDatos(await obtenerPedido({ id: idPedido, folio }));
  } catch (error) {
    if (!datosActuales) {
      detenerActualizacion();
      mostrarError(error);
    } else if (error.estado === 401 || error.estado === 404) {
      // La sesión expiró o el pedido dejó de estar disponible.
      detenerActualizacion();
      mostrarError(error);
    } else {
      // Fallo temporal: se conserva lo último que se vio y se reintenta.
      marcarSinConexion(true);
    }
  } finally {
    consultando = false;
  }
}

function iniciarActualizacion() {
  detenerActualizacion();
  if (document.hidden) return;
  temporizador = window.setInterval(cargar, INTERVALO_ACTUALIZACION_MS);
}

function detenerActualizacion() {
  if (temporizador !== null) {
    window.clearInterval(temporizador);
    temporizador = null;
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    detenerActualizacion();
  } else if (!datosActuales || !esEstadoFinal(datosActuales.pedido.estado)) {
    cargar();
    iniciarActualizacion();
  }
});

/* ---------- Cancelación (administrador) ---------- */

function validarMotivo(valor) {
  const motivo = String(valor ?? "").trim();
  if (motivo.length < MOTIVO_MIN || motivo.length > MOTIVO_MAX) {
    return `El motivo debe tener entre ${MOTIVO_MIN} y ${MOTIVO_MAX} caracteres.`;
  }
  return null;
}

async function pedirConfirmacionCancelacion(pedido) {
  const resultado = await Swal.fire({
    icon: "warning",
    title: "Cancelar pedido",
    text: `Vas a cancelar el pedido ${pedido.folio}. Esta acción no se puede deshacer.`,
    input: "textarea",
    inputLabel: "Motivo de cancelación (obligatorio)",
    inputPlaceholder: "Describe por qué se cancela el pedido...",
    inputAttributes: { maxlength: String(MOTIVO_MAX), "aria-label": "Motivo de cancelación" },
    showCancelButton: true,
    confirmButtonText: "Cancelar pedido",
    cancelButtonText: "Volver",
    confirmButtonColor: "#dc3545",
    focusCancel: false,
    inputValidator: validarMotivo,
  });

  return resultado.isConfirmed ? String(resultado.value).trim() : null;
}

async function manejarCancelacion() {
  if (cancelando || !datosActuales?.puede_cancelar) return;

  const motivo = await pedirConfirmacionCancelacion(datosActuales.pedido);
  if (motivo === null) return;

  cancelando = true;
  const boton = document.getElementById("btn-cancelar");
  boton.disabled = true;

  try {
    const datos = await cancelarPedido(datosActuales.pedido.id_pedido, motivo);
    aplicarDatos(datos);
    anunciar("El pedido fue cancelado.");
    await Swal.fire({
      icon: "success",
      title: "Pedido cancelado",
      text: "El cambio quedó registrado en el historial del pedido.",
      confirmButtonText: "Entendido",
      confirmButtonColor: "#fbbf24",
    });
  } catch (error) {
    await Swal.fire({
      icon: "error",
      title: "No se pudo cancelar",
      text: error.message,
      confirmButtonText: "Entendido",
      confirmButtonColor: "#fbbf24",
    });
    // Si otro usuario movió el pedido, se refresca para mostrar el estado real.
    await cargar();
  } finally {
    cancelando = false;
    if (datosActuales) {
      boton.disabled = !datosActuales.puede_cancelar;
    }
  }
}

document.getElementById("btn-cancelar")?.addEventListener("click", manejarCancelacion);

/* ---------- Arranque ---------- */

if (!modoDemo() && !(idPedido > 0) && folio === "") {
  mostrarEstadoPantalla({
    titulo: "Falta indicar el pedido",
    mensaje: "Entra desde tus pedidos o desde la confirmación de tu compra.",
    acciones: ACCIONES_VOLVER,
  });
} else {
  await cargar();
  if (datosActuales && !esEstadoFinal(datosActuales.pedido.estado)) {
    iniciarActualizacion();
  }
}
