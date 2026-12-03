import { inicializarNavegacion } from "../compartido/navegacion.js";
import { inicializarTema } from "../compartido/tema.js";
import { iniciarBannerHorario } from "../compartido/horario-banner.js";
import { actualizarEnlaceSesionHeader } from "../compartido/carrito.js";
import { obtenerPlatillosInicio } from "./api.js";
import {
  inicializarCarrusel,
  mostrarEstadoCarrusel,
  ocultarEstadoCarrusel,
  renderizarCarrusel,
} from "./ui.js";

inicializarTema();
inicializarNavegacion();
iniciarBannerHorario();
actualizarEnlaceSesionHeader();

async function cargarSeccionesInicio() {
  const pistaPromociones = document.getElementById("lista-promociones");
  const estadoPromociones = document.getElementById("estado-promociones");
  const carruselPromociones = document.querySelector('[data-carrusel="promociones"]');

  const pistaFavoritos = document.getElementById("lista-favoritos");
  const estadoFavoritos = document.getElementById("estado-favoritos");
  const carruselFavoritos = document.querySelector('[data-carrusel="favoritos"]');

  if (!pistaPromociones || !pistaFavoritos) {
    return;
  }

  const actualizarPromociones = inicializarCarrusel(carruselPromociones);
  const actualizarFavoritos = inicializarCarrusel(carruselFavoritos);

  pistaPromociones.setAttribute("aria-busy", "true");
  pistaFavoritos.setAttribute("aria-busy", "true");

  try {
    const platillos = await obtenerPlatillosInicio();
    const promociones = platillos.filter((platillo) => Boolean(platillo.es_promocion));
    const favoritos = platillos.filter((platillo) => Boolean(platillo.es_favorito));

    if (promociones.length > 0) {
      renderizarCarrusel(pistaPromociones, promociones, "promociones");
      ocultarEstadoCarrusel(estadoPromociones);
    } else {
      pistaPromociones.replaceChildren();
      mostrarEstadoCarrusel(
        estadoPromociones,
        "No hay promociones vigentes por el momento.",
        { mostrarEnlaceMenu: true },
      );
    }

    if (favoritos.length > 0) {
      renderizarCarrusel(pistaFavoritos, favoritos, "favoritos");
      ocultarEstadoCarrusel(estadoFavoritos);
    } else {
      pistaFavoritos.replaceChildren();
      mostrarEstadoCarrusel(
        estadoFavoritos,
        "Aún no hay platillos destacados en favoritos.",
        { mostrarEnlaceMenu: true },
      );
    }
  } catch (error) {
    console.error("No se pudieron cargar las secciones de inicio.", error);
    pistaPromociones.replaceChildren();
    pistaFavoritos.replaceChildren();
    mostrarEstadoCarrusel(
      estadoPromociones,
      "No se pudieron cargar las promociones. Intenta de nuevo más tarde.",
    );
    mostrarEstadoCarrusel(
      estadoFavoritos,
      "No se pudieron cargar los favoritos. Intenta de nuevo más tarde.",
    );
  } finally {
    pistaPromociones.setAttribute("aria-busy", "false");
    pistaFavoritos.setAttribute("aria-busy", "false");
    actualizarPromociones();
    actualizarFavoritos();
  }
}

void cargarSeccionesInicio();
