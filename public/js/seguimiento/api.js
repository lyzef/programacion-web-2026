import { getToken } from "../compartido/auth.js";
import { urlApi } from "../compartido/rutas.js";
import { cancelarDemo, modoDemo, obtenerDemo } from "./demo.js";

const URL_PEDIDO = urlApi("pedido.php");

export class ErrorApi extends Error {
  constructor(mensaje, estado) {
    super(mensaje);
    this.name = "ErrorApi";
    this.estado = estado;
  }
}

async function solicitar(url, metodo = "GET", datos) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const opciones = { method: metodo, headers, cache: "no-store" };
  if (datos) {
    headers["Content-Type"] = "application/json";
    opciones.body = JSON.stringify(datos);
  }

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
    const mensaje =
      cuerpo && typeof cuerpo.error === "string"
        ? cuerpo.error
        : cuerpo && typeof cuerpo.mensaje === "string"
          ? cuerpo.mensaje
          : `La solicitud falló: ${respuesta.status}`;
    throw new ErrorApi(mensaje, respuesta.status);
  }

  return cuerpo;
}

function validarRespuesta(datos) {
  if (!datos || !datos.pedido || !datos.usuario) {
    throw new ErrorApi("La respuesta del pedido no tiene el formato esperado.", 502);
  }
  return datos;
}

/** Consulta el pedido por id o por folio (uno de los dos es obligatorio). */
export async function obtenerPedido({ id, folio }) {
  if (modoDemo()) return obtenerDemo();

  const parametros = folio
    ? `folio=${encodeURIComponent(folio)}`
    : `id=${encodeURIComponent(id)}`;
  return validarRespuesta(await solicitar(`${URL_PEDIDO}?${parametros}`));
}

/** Cancela el pedido (solo administrador). El servidor valida el motivo. */
export async function cancelarPedido(idPedido, motivo) {
  if (modoDemo()) return cancelarDemo(motivo);

  const url = `${URL_PEDIDO}?id=${encodeURIComponent(idPedido)}`;
  return validarRespuesta(
    await solicitar(url, "PUT", {
      estado_nuevo: "cancelado",
      motivo_cancelacion: motivo,
    }),
  );
}
