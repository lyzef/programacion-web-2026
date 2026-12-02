import { urlApi } from "../../compartido/rutas.js";
import { getToken } from "../../compartido/auth.js";

const URL_SUPERVISION = urlApi("supervision.php");

function cabeceraAuth() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export class ErrorApi extends Error {
  constructor(mensaje, estado, datos) {
    super(mensaje);
    this.name = "ErrorApi";
    this.estado = estado;
    this.datos = datos;
  }
}

async function solicitar(url, metodo = "GET", datos) {
  const opciones = { method: metodo, credentials: "same-origin", cache: "no-store" };
  if (datos) {
    opciones.headers = { "Content-Type": "application/json" };
    opciones.body = JSON.stringify(datos);
  }
  opciones.headers = { ...opciones.headers, ...cabeceraAuth() };

  let respuesta;
  try {
    respuesta = await fetch(url, opciones);
  } catch {
    throw new ErrorApi(
      "No se pudo conectar con el servidor. Intenta de nuevo más tarde.",
      0,
    );
  }

  let cuerpo;
  try {
    cuerpo = await respuesta.json();
  } catch {
    throw new ErrorApi(
      respuesta.ok
        ? "La API devolvió una respuesta JSON inválida."
        : `La solicitud falló: ${respuesta.status}`,
      respuesta.ok ? 502 : respuesta.status,
    );
  }

  if (!respuesta.ok) {
    const texto = cuerpo?.error ?? cuerpo?.mensaje;
    const mensaje = typeof texto === "string" ? texto : `La solicitud falló: ${respuesta.status}`;
    throw new ErrorApi(mensaje, respuesta.status, cuerpo);
  }

  return cuerpo;
}

/** Pedidos de una fecha (AAAA-MM-DD); sin fecha, los de hoy. */
export async function obtenerPedidos(fecha) {
  const url = fecha ? `${URL_SUPERVISION}?fecha=${encodeURIComponent(fecha)}` : URL_SUPERVISION;
  const datos = await solicitar(url);
  if (!datos || !Array.isArray(datos.pedidos) || !datos.usuario) {
    throw new ErrorApi("La respuesta de supervisión no tiene el formato esperado.", 502);
  }
  return datos;
}

export async function obtenerDetalle(idPedido) {
  return solicitar(`${URL_SUPERVISION}?id=${encodeURIComponent(idPedido)}`);
}

export async function cambiarEstado(idPedido, estadoNuevo) {
  const url = `${URL_SUPERVISION}?id=${encodeURIComponent(idPedido)}`;
  return solicitar(url, "PUT", { estado_nuevo: estadoNuevo });
}
