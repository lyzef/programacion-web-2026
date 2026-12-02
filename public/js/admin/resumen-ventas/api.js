import { urlApi } from "../../compartido/rutas.js";
import { getToken } from "../../compartido/auth.js";

const URL_RESUMEN = urlApi("resumen-ventas.php");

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

/** periodo: "hoy" | "7dias" | "mes" */
export async function obtenerResumen(periodo) {
  let respuesta;
  try {
    respuesta = await fetch(`${URL_RESUMEN}?periodo=${encodeURIComponent(periodo)}`, {
      credentials: "same-origin",
      headers: cabeceraAuth(),
    });
  } catch {
    throw new ErrorApi("No se pudo conectar con el servidor. Intenta de nuevo más tarde.", 0);
  }

  let cuerpo;
  try {
    cuerpo = await respuesta.json();
  } catch {
    throw new ErrorApi(
      respuesta.ok ? "La API devolvió una respuesta JSON inválida." : `La solicitud falló: ${respuesta.status}`,
      respuesta.ok ? 502 : respuesta.status,
    );
  }

  if (!respuesta.ok) {
    const texto = cuerpo?.error ?? cuerpo?.mensaje;
    const mensaje = typeof texto === "string" ? texto : `La solicitud falló: ${respuesta.status}`;
    throw new ErrorApi(mensaje, respuesta.status);
  }
  if (!cuerpo?.kpis || !cuerpo?.tendencia) {
    throw new ErrorApi("La respuesta del resumen no tiene el formato esperado.", 502);
  }
  return cuerpo;
}
