import { resolverRutaImagen } from "../compartido/rutas.js";

const UMBRAL_ARRASTRE_PX = 6;
const TOLERANCIA_SCROLL_PX = 2;

function formatearPrecio(precio) {
  return `$${Number(precio || 0).toFixed(2)}`;
}

function obtenerEtiquetaTarjeta(platillo, tipo) {
  if (!platillo.disponible) {
    return "Agotado";
  }
  if (tipo === "promociones") {
    return platillo.categoria ? `🔥 ${platillo.categoria}` : "🔥 Promoción";
  }
  return "⭐ Favorito";
}

function crearTarjetaInicio(platillo, tipo) {
  const disponible = Boolean(platillo.disponible);

  const articulo = document.createElement("article");
  articulo.className = [
    "tarjeta",
    tipo === "promociones" ? "promociones__tarjeta" : "favoritos__tarjeta",
    disponible ? "" : "tarjeta--agotada",
  ]
    .filter(Boolean)
    .join(" ");
  articulo.dataset.platilloId = String(platillo.id_platillo);

  const imagen = document.createElement("img");
  imagen.src = resolverRutaImagen(platillo.imagen_url);
  imagen.alt = platillo.nombre || "Platillo de Carlos JR";
  imagen.width = 320;
  imagen.height = 200;
  imagen.loading = "lazy";
  imagen.draggable = false;

  const etiqueta = document.createElement("p");
  etiqueta.className = "etiqueta";
  etiqueta.textContent = obtenerEtiquetaTarjeta(platillo, tipo);

  const titulo = document.createElement("p");
  titulo.className = "tarjeta__titulo";
  titulo.textContent = platillo.nombre || "";

  const descripcion = document.createElement("p");
  descripcion.className = "tarjeta__descripcion";
  descripcion.textContent = platillo.descripcion || "";

  const pie = document.createElement("div");
  pie.className = "tarjeta__pie";

  const precio = document.createElement("p");
  precio.className = "tarjeta__precio";
  precio.textContent = formatearPrecio(platillo.precio);

  let accion;
  if (disponible) {
    accion = document.createElement("a");
    accion.href = `pages/menu.html?platillo=${encodeURIComponent(String(platillo.id_platillo))}`;
    accion.className = "boton boton--primario";
    accion.draggable = false;
    accion.textContent = "Pedir";
  } else {
    accion = document.createElement("button");
    accion.type = "button";
    accion.className = "boton boton--primario tarjeta__agotado";
    accion.disabled = true;
    accion.setAttribute("aria-disabled", "true");
    accion.textContent = "Agotado";
  }

  pie.append(precio, accion);
  articulo.append(imagen, etiqueta, titulo, descripcion, pie);
  return articulo;
}

export function renderizarCarrusel(contenedor, platillos, tipo) {
  if (!contenedor) return;
  contenedor.replaceChildren(
    ...platillos.map((platillo) => crearTarjetaInicio(platillo, tipo)),
  );
  contenedor.scrollLeft = 0;
}

export function mostrarEstadoCarrusel(
  elementoEstado,
  mensaje,
  { mostrarEnlaceMenu = false } = {},
) {
  if (!elementoEstado) return;
  elementoEstado.hidden = false;
  elementoEstado.replaceChildren(document.createTextNode(mensaje));

  if (mostrarEnlaceMenu) {
    const enlace = document.createElement("a");
    enlace.href = "pages/menu.html";
    enlace.className = "carrusel__enlace-menu";
    enlace.textContent = "Explora el menú completo";
    elementoEstado.append(" ", enlace);
  }
}

export function ocultarEstadoCarrusel(elementoEstado) {
  if (!elementoEstado) return;
  elementoEstado.hidden = true;
  elementoEstado.replaceChildren();
}

export function inicializarCarrusel(contenedorCarrusel) {
  if (!contenedorCarrusel) {
    return () => {};
  }

  const pista = contenedorCarrusel.querySelector(".carrusel__pista");
  const btnPrev = contenedorCarrusel.querySelector("[data-carrusel-prev]");
  const btnNext = contenedorCarrusel.querySelector("[data-carrusel-next]");
  if (!pista || !btnPrev || !btnNext) {
    return () => {};
  }

  const calcularPaso = () => {
    const tarjeta = pista.querySelector(".tarjeta");
    if (!tarjeta) {
      return Math.max(260, pista.clientWidth * 0.8);
    }
    const estilos = window.getComputedStyle(pista);
    const gap = Number.parseFloat(estilos.columnGap || estilos.gap || "0") || 0;
    return tarjeta.offsetWidth + gap;
  };

  const actualizarControles = () => {
    const hayDesborde =
      pista.scrollWidth > pista.clientWidth + TOLERANCIA_SCROLL_PX;
    contenedorCarrusel.classList.toggle("carrusel--centrado", !hayDesborde);
    btnPrev.hidden = !hayDesborde;
    btnNext.hidden = !hayDesborde;

    if (!hayDesborde) {
      btnPrev.disabled = true;
      btnNext.disabled = true;
      return;
    }

    btnPrev.disabled = pista.scrollLeft <= TOLERANCIA_SCROLL_PX;
    btnNext.disabled =
      pista.scrollLeft + pista.clientWidth >=
      pista.scrollWidth - TOLERANCIA_SCROLL_PX;
  };

  const desplazar = (direccion) => {
    pista.scrollBy({
      left: direccion * calcularPaso(),
      behavior: "smooth",
    });
  };

  btnPrev.addEventListener("click", () => desplazar(-1));
  btnNext.addEventListener("click", () => desplazar(1));

  pista.addEventListener("keydown", (evento) => {
    if (evento.key === "ArrowLeft") {
      evento.preventDefault();
      desplazar(-1);
    } else if (evento.key === "ArrowRight") {
      evento.preventDefault();
      desplazar(1);
    }
  });

  // Arrastre horizontal con mouse en escritorio sin interferir con clics en enlaces o botones
  let punteroActivo = false;
  let arrastrando = false;
  let inicioX = 0;
  let scrollInicial = 0;
  let bloquearClic = false;

  pista.addEventListener("mousedown", (evento) => {
    if (evento.button !== 0) return;
    if (
      evento.target instanceof Element &&
      evento.target.closest("a, button")
    ) {
      return;
    }
    punteroActivo = true;
    arrastrando = false;
    inicioX = evento.clientX;
    scrollInicial = pista.scrollLeft;
  });

  window.addEventListener("mousemove", (evento) => {
    if (!punteroActivo) return;
    const deltaX = evento.clientX - inicioX;
    if (!arrastrando && Math.abs(deltaX) > UMBRAL_ARRASTRE_PX) {
      arrastrando = true;
      bloquearClic = true;
      pista.classList.add("carrusel__pista--arrastrando");
    }
    if (arrastrando) {
      pista.scrollLeft = scrollInicial - deltaX;
    }
  });

  const finalizarArrastre = () => {
    if (!punteroActivo) return;
    punteroActivo = false;
    if (arrastrando) {
      arrastrando = false;
      pista.classList.remove("carrusel__pista--arrastrando");
      window.setTimeout(() => {
        bloquearClic = false;
      }, 0);
    }
  };

  window.addEventListener("mouseup", finalizarArrastre);
  window.addEventListener("blur", finalizarArrastre);

  pista.addEventListener(
    "click",
    (evento) => {
      if (bloquearClic) {
        evento.preventDefault();
        evento.stopPropagation();
        bloquearClic = false;
      }
    },
    true,
  );

  pista.addEventListener("scroll", actualizarControles, { passive: true });
  window.addEventListener("resize", actualizarControles);

  if (typeof window.ResizeObserver === "function") {
    const observer = new window.ResizeObserver(actualizarControles);
    observer.observe(pista);
  }

  actualizarControles();
  return actualizarControles;
}
