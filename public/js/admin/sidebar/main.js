import {
  cerrarSesion,
  protegerRuta,
  ROLES_POR_PAGINA_ADMIN,
} from "../../compartido/auth.js";
import { obtenerBarraLateral } from "./api.js";
import { mostrarErrorBarraLateral, renderizarBarraLateral } from "./ui.js";

const contenedor = document.getElementById("admin-sidebar");

if (!contenedor) {
  throw new Error('No se encontró el contenedor "#admin-sidebar".');
}

async function inicializarBarraLateral() {
  try {
    const paginaActual = window.location.pathname.split("/").pop();
    const rolesPermitidos = ROLES_POR_PAGINA_ADMIN[paginaActual] || [
      "administrador",
    ];
    const usuario = await protegerRuta(rolesPermitidos);
    if (!usuario) return;

    const contenido = await obtenerBarraLateral();
    renderizarBarraLateral(
      contenedor,
      contenido,
      paginaActual,
      usuario.rol,
    );
  } catch (error) {
    console.error("No se pudo cargar la barra lateral administrativa:", error);
    mostrarErrorBarraLateral(contenedor);
  }
}

contenedor.addEventListener("click", (evento) => {
  if (
    evento.target instanceof Element &&
    evento.target.closest(".admin-account__logout")
  ) {
    cerrarSesion(true);
  }
});

void inicializarBarraLateral();
