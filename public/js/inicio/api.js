import { urlApi } from "../compartido/rutas.js";

const URL_PLATILLOS = urlApi("platillos.php");

export async function obtenerPlatillosInicio() {
  const respuesta = await fetch(URL_PLATILLOS);
  if (!respuesta.ok) {
    throw new Error(`La solicitud falló: ${respuesta.status}`);
  }

  const platillos = await respuesta.json();
  if (!Array.isArray(platillos)) {
    throw new Error("Los datos de platillos no tienen el formato esperado.");
  }

  return platillos;
}
