import Swal from "../../vendor/sweetalert2.esm.all.js";
import { inicializarNavegacion } from "../compartido/navegacion.js";
import { guardarStorage, leerStorage } from "../compartido/storage.js";
import { resolverRutaImagen } from "../compartido/rutas.js";
import {
  CANTIDAD_MAX,
  CANTIDAD_MIN,
  actualizarBadgeCarrito,
  actualizarCantidadItem,
  actualizarEnlaceSesionHeader,
  agregarItemCarrito,
  calcularPrecioUnitarioItem,
  calcularSubtotalCarrito,
  calcularSubtotalItem,
  eliminarItemCarrito,
  formatearMoneda,
  leerCarrito,
  navegarACheckoutConSesion,
} from "../compartido/carrito.js";
import { obtenerCategorias, obtenerProductos } from "./api.js";
import { iniciarBannerHorario } from "../compartido/horario-banner.js";
import {
  actualizarFiltrosUI,
  actualizarProductosUI,
  mostrarEstadoMenu,
  ocultarEstadoMenu,
  renderizarFiltrosCategorias,
  renderizarHistorialUI,
  renderizarProductos,
} from "./ui.js";

iniciarBannerHorario();
inicializarNavegacion();
actualizarEnlaceSesionHeader();
actualizarBadgeCarrito();

const productosPorId = new Map();
let platilloActivo = null;
let instanciaModal = null;

function obtenerInstanciaModal() {
  if (!instanciaModal) {
    const el = document.getElementById("modal-personalizar-platillo");
    if (el && window.bootstrap?.Modal) {
      instanciaModal = new window.bootstrap.Modal(el);
    }
  }
  return instanciaModal;
}

function obtenerExtrasSeleccionadosModal() {
  if (!platilloActivo) return [];
  const checkboxes = document.querySelectorAll(
    '#modal-extras-lista input[type="checkbox"]:checked',
  );
  const extrasDisponibles = new Map(
    (platilloActivo.extras || []).map((ex) => [Number(ex.id_extra), ex]),
  );

  return Array.from(checkboxes)
    .map((cb) => extrasDisponibles.get(Number(cb.value)))
    .filter(Boolean)
    .map((ex) => ({
      id_extra: Number(ex.id_extra),
      nombre: ex.nombre,
      precio: Number(ex.precio_adicional) || 0,
    }));
}

function actualizarSubtotalModal() {
  if (!platilloActivo) return;
  const inputCant = document.getElementById("modal-cantidad-input");
  const subtotalEl = document.getElementById("modal-platillo-subtotal");
  if (!inputCant || !subtotalEl) return;

  const cantidad = Math.min(
    CANTIDAD_MAX,
    Math.max(CANTIDAD_MIN, Math.trunc(Number(inputCant.value) || CANTIDAD_MIN)),
  );
  const extras = obtenerExtrasSeleccionadosModal();
  const subtotal = calcularSubtotalItem({
    precio: platilloActivo.precio,
    extras,
    cantidad,
  });
  subtotalEl.textContent = formatearMoneda(subtotal);
}

function abrirModalPersonalizacion(idPlatillo) {
  const platillo = productosPorId.get(Number(idPlatillo));
  if (!platillo || !platillo.disponible) return;

  platilloActivo = platillo;

  const imgEl = document.getElementById("modal-platillo-imagen");
  const catEl = document.getElementById("modal-platillo-categoria");
  const tituloEl = document.getElementById("modal-platillo-titulo");
  const descEl = document.getElementById("modal-platillo-descripcion");
  const precioEl = document.getElementById("modal-platillo-precio");
  const extrasEl = document.getElementById("modal-extras-lista");
  const notasEl = document.getElementById("modal-notas-cocina");
  const contadorEl = document.getElementById("modal-notas-contador");
  const cantEl = document.getElementById("modal-cantidad-input");

  if (imgEl) {
    imgEl.src = resolverRutaImagen(platillo.imagen_url);
    imgEl.alt = platillo.nombre;
  }
  if (catEl) catEl.textContent = platillo.categoria || "Platillo";
  if (tituloEl) tituloEl.textContent = platillo.nombre;
  if (descEl) descEl.textContent = platillo.descripcion;
  if (precioEl) precioEl.textContent = formatearMoneda(platillo.precio);

  if (notasEl) notasEl.value = "";
  if (contadorEl) contadorEl.textContent = "0 / 150 caracteres";
  if (cantEl) cantEl.value = "1";

  if (extrasEl) {
    extrasEl.replaceChildren();
    const extras = Array.isArray(platillo.extras) ? platillo.extras : [];
    if (extras.length === 0) {
      const vacio = document.createElement("p");
      vacio.className = "menu-modal__sin-extras";
      vacio.textContent = "Este platillo no tiene extras adicionales disponibles.";
      extrasEl.append(vacio);
    } else {
      extras.forEach((extra) => {
        const label = document.createElement("label");
        label.className = "menu-modal__extra";

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "form-check-input menu-modal__extra-check";
        checkbox.value = String(extra.id_extra);
        checkbox.addEventListener("change", actualizarSubtotalModal);

        const nombre = document.createElement("span");
        nombre.className = "menu-modal__extra-nombre";
        nombre.textContent = extra.nombre;

        const precio = document.createElement("span");
        precio.className = "menu-modal__extra-precio";
        precio.textContent =
          Number(extra.precio_adicional) > 0
            ? `+${formatearMoneda(extra.precio_adicional)}`
            : "Incluido";

        label.append(checkbox, nombre, precio);
        extrasEl.append(label);
      });
    }
  }

  actualizarSubtotalModal();
  obtenerInstanciaModal()?.show();
}

function renderizarPanelCarrito() {
  const listaEl = document.getElementById("panel-carrito-lista");
  const vacioEl = document.getElementById("panel-carrito-vacio");
  const pieEl = document.getElementById("panel-carrito-pie");
  const subtotalEl = document.getElementById("panel-carrito-subtotal");
  if (!listaEl || !vacioEl || !pieEl || !subtotalEl) return;

  const items = leerCarrito();
  actualizarBadgeCarrito(items);
  listaEl.replaceChildren();

  if (items.length === 0) {
    vacioEl.hidden = false;
    pieEl.hidden = true;
    subtotalEl.textContent = formatearMoneda(0);
    return;
  }

  vacioEl.hidden = true;
  pieEl.hidden = false;

  items.forEach((item, indice) => {
    const li = document.createElement("li");
    li.className = "panel-carrito__item";

    const img = document.createElement("img");
    img.className = "panel-carrito__imagen";
    img.src = resolverRutaImagen(item.imagen_url);
    img.alt = item.nombre;
    img.width = 96;
    img.height = 60;
    img.loading = "lazy";

    const info = document.createElement("div");
    info.className = "panel-carrito__info";

    const titulo = document.createElement("h3");
    titulo.className = "panel-carrito__nombre";
    titulo.textContent = item.nombre;
    info.append(titulo);

    if (item.extras.length > 0) {
      const extrasTexto = document.createElement("p");
      extrasTexto.className = "panel-carrito__meta";
      extrasTexto.textContent = `Extras: ${item.extras.map((ex) => ex.nombre).join(", ")}`;
      info.append(extrasTexto);
    }

    if (item.notas_cocina) {
      const notasTexto = document.createElement("p");
      notasTexto.className = "panel-carrito__meta";
      notasTexto.textContent = `Nota: ${item.notas_cocina}`;
      info.append(notasTexto);
    }

    const precioUnit = document.createElement("p");
    precioUnit.className = "panel-carrito__unitario";
    precioUnit.textContent = `${formatearMoneda(calcularPrecioUnitarioItem(item))} c/u`;
    info.append(precioUnit);

    const controles = document.createElement("div");
    controles.className = "panel-carrito__controles";

    const grupoCant = document.createElement("div");
    grupoCant.className = "panel-carrito__cantidad";

    const btnMenos = document.createElement("button");
    btnMenos.type = "button";
    btnMenos.className = "panel-carrito__qty-btn";
    btnMenos.textContent = "−";
    btnMenos.setAttribute("aria-label", `Disminuir cantidad de ${item.nombre}`);
    btnMenos.addEventListener("click", () => {
      if (item.cantidad <= 1) {
        eliminarItemCarrito(indice);
      } else {
        actualizarCantidadItem(indice, item.cantidad - 1);
      }
      renderizarPanelCarrito();
    });

    const spanCant = document.createElement("span");
    spanCant.className = "panel-carrito__qty-valor";
    spanCant.textContent = String(item.cantidad);

    const btnMas = document.createElement("button");
    btnMas.type = "button";
    btnMas.className = "panel-carrito__qty-btn";
    btnMas.textContent = "+";
    btnMas.disabled = item.cantidad >= CANTIDAD_MAX;
    btnMas.setAttribute("aria-label", `Aumentar cantidad de ${item.nombre}`);
    btnMas.addEventListener("click", () => {
      actualizarCantidadItem(indice, item.cantidad + 1);
      renderizarPanelCarrito();
    });

    grupoCant.append(btnMenos, spanCant, btnMas);

    const subtotalItem = document.createElement("strong");
    subtotalItem.className = "panel-carrito__item-subtotal";
    subtotalItem.textContent = formatearMoneda(calcularSubtotalItem(item));

    const btnEliminar = document.createElement("button");
    btnEliminar.type = "button";
    btnEliminar.className = "panel-carrito__eliminar";
    btnEliminar.textContent = "Quitar";
    btnEliminar.setAttribute("aria-label", `Quitar ${item.nombre} del carrito`);
    btnEliminar.addEventListener("click", () => {
      eliminarItemCarrito(indice);
      renderizarPanelCarrito();
    });

    controles.append(grupoCant, subtotalItem, btnEliminar);
    info.append(controles);
    li.append(img, info);
    listaEl.append(li);
  });

  subtotalEl.textContent = formatearMoneda(calcularSubtotalCarrito(items));
}

function inicializarEventosModalYPanel() {
  const formModal = document.getElementById("form-personalizar-platillo");
  const notasEl = document.getElementById("modal-notas-cocina");
  const contadorEl = document.getElementById("modal-notas-contador");
  const cantEl = document.getElementById("modal-cantidad-input");
  const btnMenos = document.getElementById("modal-cantidad-menos");
  const btnMas = document.getElementById("modal-cantidad-mas");
  const panelEl = document.getElementById("panel-carrito");
  const btnCheckoutPanel = document.getElementById("btn-panel-checkout");

  notasEl?.addEventListener("input", () => {
    if (contadorEl) {
      contadorEl.textContent = `${notasEl.value.length} / 150 caracteres`;
    }
  });

  btnMenos?.addEventListener("click", () => {
    if (!cantEl) return;
    const actual = Number(cantEl.value) || CANTIDAD_MIN;
    cantEl.value = String(Math.max(CANTIDAD_MIN, actual - 1));
    actualizarSubtotalModal();
  });

  btnMas?.addEventListener("click", () => {
    if (!cantEl) return;
    const actual = Number(cantEl.value) || CANTIDAD_MIN;
    cantEl.value = String(Math.min(CANTIDAD_MAX, actual + 1));
    actualizarSubtotalModal();
  });

  cantEl?.addEventListener("input", () => {
    const num = Math.trunc(Number(cantEl.value) || CANTIDAD_MIN);
    if (num > CANTIDAD_MAX) cantEl.value = String(CANTIDAD_MAX);
    if (num < CANTIDAD_MIN) cantEl.value = String(CANTIDAD_MIN);
    actualizarSubtotalModal();
  });

  formModal?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!platilloActivo) return;

    const cantidad = Math.min(
      CANTIDAD_MAX,
      Math.max(
        CANTIDAD_MIN,
        Math.trunc(Number(cantEl?.value) || CANTIDAD_MIN),
      ),
    );
    const notasCocina = (notasEl?.value || "").trim().slice(0, 150);
    const extras = obtenerExtrasSeleccionadosModal();

    const { limitado } = agregarItemCarrito({
      id_platillo: platilloActivo.id_platillo,
      nombre: platilloActivo.nombre,
      precio: Number(platilloActivo.precio),
      imagen_url: platilloActivo.imagen_url,
      cantidad,
      notas_cocina: notasCocina,
      extras,
    });

    obtenerInstanciaModal()?.hide();
    renderizarPanelCarrito();

    Swal.fire({
      toast: true,
      position: "top-end",
      icon: limitado ? "info" : "success",
      title: limitado
        ? `${platilloActivo.nombre} ajustado al máximo de ${CANTIDAD_MAX} unidades`
        : `${platilloActivo.nombre} agregado al carrito`,
      showConfirmButton: false,
      timer: 2200,
      timerProgressBar: true,
    });
  });

  panelEl?.addEventListener("show.bs.offcanvas", renderizarPanelCarrito);

  btnCheckoutPanel?.addEventListener("click", () =>
    navegarACheckoutConSesion(Swal),
  );

  renderizarPanelCarrito();
}

export async function inicializarMenu() {
  const contenedorFiltros = document.getElementById("filtros-menu");
  const busqueda = document.getElementById("busqueda-menu");
  const mensajeVacio = document.getElementById("menu-sin-resultados");
  const contenedor = document.getElementById("productos-menu");
  const historial = document.getElementById("historial-busqueda");
  if (
    !contenedorFiltros ||
    !busqueda ||
    !mensajeVacio ||
    !contenedor ||
    !historial
  ) {
    return;
  }

  inicializarEventosModalYPanel();

  let categoriaActiva = "todas";

  const actualizarProductos = () => {
    actualizarProductosUI(
      contenedor,
      mensajeVacio,
      busqueda.value.trim(),
      categoriaActiva,
    );
  };

  const normalizar = (texto) =>
    texto
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("es");

  const CLAVE_HISTORIAL = "historialBusquedasMenu";
  const MAX_HISTORIAL = 5;

  const leerHistorial = () => {
    const datos = leerStorage(CLAVE_HISTORIAL, []);
    return Array.isArray(datos) ? datos : [];
  };

  const guardarHistorial = (lista) => guardarStorage(CLAVE_HISTORIAL, lista);

  const mostrarHistorial = () =>
    renderizarHistorialUI(
      historial,
      leerHistorial(),
      (termino) => {
        busqueda.value = termino;
        actualizarProductos();
        registrarBusqueda(termino);
      },
      () => {
        guardarHistorial([]);
        mostrarHistorial();
      },
    );

  const registrarBusqueda = (texto) => {
    const termino = texto.trim();
    if (!termino) return;
    const lista = leerHistorial().filter(
      (item) => normalizar(item) !== normalizar(termino),
    );
    lista.unshift(termino);
    guardarHistorial(lista.slice(0, MAX_HISTORIAL));
    mostrarHistorial();
  };

  contenedorFiltros.addEventListener("click", (evento) => {
    if (!(evento.target instanceof Element)) return;
    const filtro = evento.target.closest(".catalogo__filtro[data-filtro]");
    if (!filtro) return;

    categoriaActiva = filtro.dataset.filtro ?? "todas";
    const filtros = Array.from(
      contenedorFiltros.querySelectorAll(".catalogo__filtro[data-filtro]"),
    );
    actualizarFiltrosUI(filtros, filtro);
    actualizarProductos();
  });

  contenedor.addEventListener("click", (evento) => {
    if (!(evento.target instanceof Element)) return;
    const boton = evento.target.closest("[data-agregar-id]");
    if (boton) {
      abrirModalPersonalizacion(boton.dataset.agregarId);
      return;
    }

    const tarjeta = evento.target.closest(".producto:not(.producto--agotado)");
    if (tarjeta?.dataset.platilloId) {
      abrirModalPersonalizacion(tarjeta.dataset.platilloId);
    }
  });

  busqueda.addEventListener("input", actualizarProductos);
  busqueda.addEventListener("change", () => registrarBusqueda(busqueda.value));
  mostrarHistorial();

  if (await cargarMenu(contenedorFiltros, categoriaActiva)) {
    actualizarProductos();
    const params = new URLSearchParams(window.location.search);
    const idInicial = Number(params.get("platillo"));
    if (idInicial > 0 && productosPorId.has(idInicial)) {
      abrirModalPersonalizacion(idInicial);
    }
  }
}

async function cargarMenu(contenedorFiltros, categoriaActiva) {
  const contenedor = document.getElementById("productos-menu");
  const estado = document.getElementById("menu-estado");
  if (!contenedor || !estado) return false;

  contenedor.setAttribute("aria-busy", "true");
  const inicioCarga = Date.now();
  const esperarCargaMinima = async () => {
    const tiempoRestante = 500 - (Date.now() - inicioCarga);
    if (tiempoRestante > 0) {
      await new Promise((resolve) => setTimeout(resolve, tiempoRestante));
    }
  };

  mostrarEstadoMenu(estado, "Cargando el menú...", "cargando");

  try {
    const [categorias, productos] = await Promise.all([
      obtenerCategorias(),
      obtenerProductos(),
    ]);
    await esperarCargaMinima();
    productosPorId.clear();
    productos.forEach((p) => productosPorId.set(Number(p.id_platillo), p));

    renderizarFiltrosCategorias(contenedorFiltros, categorias, categoriaActiva);
    renderizarProductos(contenedor, productos);
    mostrarEstadoMenu(estado, "El menú se cargó correctamente.", "exito");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    ocultarEstadoMenu(estado);
    return true;
  } catch (error) {
    console.error("No se pudo cargar el menú.", error);
    await esperarCargaMinima();
    mostrarEstadoMenu(
      estado,
      "No se pudo cargar el menú. Intenta de nuevo más tarde.",
      "error",
    );
    return false;
  } finally {
    contenedor.setAttribute("aria-busy", "false");
  }
}

inicializarMenu();
