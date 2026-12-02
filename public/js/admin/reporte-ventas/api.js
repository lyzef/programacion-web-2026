import { urlApi } from "../../compartido/rutas.js";
import { getToken } from "../../compartido/auth.js";

const URL_REPORTE = urlApi("reporte_ventas.php");

function cabeceraAuth() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export class ErrorApi extends Error {
  constructor(mensaje, estado) {
    super(mensaje);
    this.name = "ErrorApi";
    this.estado = estado;
  }
}

async function solicitar(url) {
  let respuesta;
  try {
    respuesta = await fetch(url, { credentials: "same-origin", cache: "no-store", headers: cabeceraAuth() });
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
    throw new ErrorApi(mensaje, respuesta.status);
  }

  return cuerpo;
}

/** filtros: { desde, hasta, metodo_pago, estado }. Sin fechas, el servidor usa el mes en curso. */
export async function obtenerReporte(filtros) {
  const parametros = new URLSearchParams();
  for (const [clave, valor] of Object.entries(filtros)) {
    if (valor) parametros.set(clave, valor);
  }
  const consulta = parametros.toString();
  const datos = await solicitar(consulta ? `${URL_REPORTE}?${consulta}` : URL_REPORTE);
  if (!datos || !datos.kpis || !Array.isArray(datos.ventas) || !datos.filtros) {
    throw new ErrorApi("La respuesta del reporte no tiene el formato esperado.", 502);
  }
  return datos;
}

export async function obtenerDetalle(idPedido) {
  return solicitar(`${URL_REPORTE}?id=${encodeURIComponent(idPedido)}`);
}
