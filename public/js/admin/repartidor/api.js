import { urlApi } from "../../compartido/rutas.js";
import { getToken } from "../../compartido/auth.js";
import { ErrorApi } from "../cocina/api.js";

const URL_REPARTIDOR = urlApi("repartidor.php");


function cabeceraAuth() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function solicitar(url, metodo = "GET", datos) {
  const opciones = { method: metodo, credentials: "same-origin" };
  if (datos) {
    opciones.headers = { "Content-Type": "application/json" };
    opciones.body = JSON.stringify(datos);
  }
  opciones.headers = { ...opciones.headers, ...cabeceraAuth() };

  let respuesta;
  try {
    respuesta = await fetch(url, opciones);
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
  return cuerpo;
}

/** tipo: "en_camino" | "entregado" */
export async function obtenerPedidos(tipo) {
  const datos = await solicitar(`${URL_REPARTIDOR}?estado=${encodeURIComponent(tipo)}`);
  if (!datos || !Array.isArray(datos.pedidos) || !datos.usuario) {
    throw new ErrorApi("La respuesta de reparto no tiene el formato esperado.", 502);
  }
  return datos;
}

export async function terminarPedido(idPedido) {
  return solicitar(`${URL_REPARTIDOR}?id=${encodeURIComponent(idPedido)}`, "PUT", {
    estado_nuevo: "entregado",
  });
}

