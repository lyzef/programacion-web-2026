import { ROLES_POR_PAGINA_ADMIN } from "../../compartido/auth.js";

export function renderizarBarraLateral(
  contenedor,
  contenido,
  paginaActual,
  rol,
) {
  contenedor.innerHTML = contenido;

  for (const enlace of contenedor.querySelectorAll(".admin-nav__link")) {
    const roles = ROLES_POR_PAGINA_ADMIN[enlace.dataset.page] || [];
    if (!roles.includes(rol)) enlace.remove();
  }

  for (const titulo of contenedor.querySelectorAll(".admin-nav__title")) {
    let siguiente = titulo.nextElementSibling;
    let tieneEnlace = false;
    while (siguiente && !siguiente.matches(".admin-nav__title")) {
      if (siguiente.matches(".admin-nav__link")) tieneEnlace = true;
      siguiente = siguiente.nextElementSibling;
    }
    if (!tieneEnlace) titulo.remove();
  }

  const enlaceActivo = [
    ...contenedor.querySelectorAll(".admin-nav__link"),
  ].find((enlace) => enlace.dataset.page === paginaActual);

  if (!enlaceActivo) {
    throw new Error(`No hay una opción de navegación para "${paginaActual}".`);
  }

  enlaceActivo.classList.add("admin-nav__link--active");
  enlaceActivo.setAttribute("aria-current", "page");
}

export function mostrarErrorBarraLateral(contenedor) {
  const mensaje = document.createElement("p");
  mensaje.setAttribute("role", "alert");
  mensaje.textContent = "No se pudo cargar la barra lateral.";
  contenedor.replaceChildren(mensaje);
}
