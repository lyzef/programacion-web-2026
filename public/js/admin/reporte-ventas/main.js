import * as apiReal from "./api.js";
import { construirCsv, descargarCsv, nombreArchivo } from "./exportar.js";
import { diasEntre, leerDia } from "./formato.js";
import { renderizarTopPlatillos, renderizarVentasPorDia } from "./graficas.js";
import { mostrarAviso, mostrarBloqueo, renderizarKpis, renderizarTabla } from "./ui.js";

const FILAS_POR_PAGINA = 10;
const MAX_DIAS = 366;

const modoDemo = new URLSearchParams(window.location.search).get("demo") === "1";
const fuente = modoDemo ? await import("./demo.js") : apiReal;

const $ = (id) => document.getElementById(id);

const refs = {
  contenido: $("reporte-contenido"),
  bloqueo: $("bloqueo"),
  etiquetaDemo: $("etiqueta-demo"),
  raiz: document.querySelector(".reporte"),
  avisos: $("avisos"),
  desde: $("filtro-desde"),
  hasta: $("filtro-hasta"),
  metodo: $("filtro-metodo"),
  estado: $("filtro-estado"),
  errorFiltros: $("error-filtros"),
  btnExportar: $("btn-exportar"),
  kpis: {
    ventas: $("kpi-ventas"),
    ventasNota: $("kpi-ventas-nota"),
    pedidos: $("kpi-pedidos"),
    ticket: $("kpi-ticket"),
    cancelaciones: $("kpi-cancelaciones"),
    cancelacionesNota: $("kpi-cancelaciones-nota"),
    cancelacionesTarjeta: $("kpi-cancelaciones-tarjeta"),
  },
  graficaDias: $("grafica-dias"),
  top: $("top-platillos"),
  tabla: $("tabla-ventas"),
  conteo: $("conteo-ventas"),
  paginacionTexto: $("paginacion-texto"),
  anterior: $("pagina-anterior"),
  siguiente: $("pagina-siguiente"),
};

const estado = {
  datos: null,
  pagina: 1,
  abiertos: new Set(),
  detalles: new Map(),
  secuencia: 0,
  filtrosValidos: true,
};

/* ---------- Validación de filtros ---------- */

function validarFiltros() {
  const { value: desde } = refs.desde;
  const { value: hasta } = refs.hasta;

  if (!leerDia(desde) || !leerDia(hasta)) {
    return { mensaje: "Selecciona una fecha de inicio y una fecha de fin válidas.", campos: [refs.desde, refs.hasta].filter((c) => !leerDia(c.value)) };
  }
  if (desde > hasta) {
    return { mensaje: "La fecha de inicio no puede ser posterior a la fecha de fin.", campos: [refs.desde, refs.hasta] };
  }
  if (diasEntre(desde, hasta) > MAX_DIAS) {
    return { mensaje: `El rango de fechas no puede superar ${MAX_DIAS} días.`, campos: [refs.desde, refs.hasta] };
  }
  return null;
}

function mostrarErrorFiltros(error) {
  refs.errorFiltros.hidden = !error;
  refs.errorFiltros.textContent = error ? error.mensaje : "";
  for (const campo of [refs.desde, refs.hasta]) {
    const invalido = Boolean(error?.campos.includes(campo));
    campo.classList.toggle("is-invalid", invalido);
    campo.setAttribute("aria-invalid", String(invalido));
  }
  estado.filtrosValidos = !error;
  refs.btnExportar.disabled = Boolean(error) || !estado.datos;
}

/* ---------- Render ---------- */

function renderizarPagina() {
  const ventas = estado.datos?.ventas ?? [];
  const totalPaginas = Math.max(1, Math.ceil(ventas.length / FILAS_POR_PAGINA));
  estado.pagina = Math.min(Math.max(1, estado.pagina), totalPaginas);

  const inicio = (estado.pagina - 1) * FILAS_POR_PAGINA;
  const visibles = ventas.slice(inicio, inicio + FILAS_POR_PAGINA);

  renderizarTabla(refs.tabla, visibles, {
    abiertos: estado.abiertos,
    detalles: estado.detalles,
    mensajeVacio: estado.datos
      ? "No hay pedidos con los filtros seleccionados."
      : "No se pudo cargar el reporte. Verifica la conexión con el servidor.",
  });

  const sufijo = estado.datos?.ventas_truncadas ? " (se muestran las más recientes)" : "";
  refs.conteo.textContent = estado.datos
    ? `${ventas.length} ${ventas.length === 1 ? "pedido" : "pedidos"}${sufijo}`
    : "Sin datos";
  refs.paginacionTexto.textContent = ventas.length
    ? `Mostrando ${inicio + 1}–${inicio + visibles.length} de ${ventas.length}`
    : "";
  refs.anterior.disabled = estado.pagina <= 1;
  refs.siguiente.disabled = estado.pagina >= totalPaginas;
}

function renderizarTodo() {
  const { datos } = estado;
  renderizarKpis(refs.kpis, datos.kpis);
  renderizarVentasPorDia(refs.graficaDias, datos.ventas_por_dia, datos.filtros.desde, datos.filtros.hasta);
  renderizarTopPlatillos(refs.top, datos.top_platillos);
  renderizarPagina();
}

/* ---------- Datos ---------- */

function esErrorDeAcceso(error) {
  return error.estado === 401 || error.estado === 403;
}

function bloquearAcceso(error) {
  refs.contenido.hidden = true;
  refs.bloqueo.hidden = false;
  const acciones = [
    { texto: "Iniciar sesión", href: "login.html", primario: true },
    { texto: "Ir al inicio", href: "../index.html" },
  ];
  if (!modoDemo) acciones.push({ texto: "Ver demostración", href: "?demo=1" });
  mostrarBloqueo(refs.bloqueo, {
    titulo: error.estado === 403 ? "Acceso restringido" : "Inicia sesión",
    mensaje: error.message,
    acciones,
  });
}

function leerFiltros() {
  return {
    desde: refs.desde.value,
    hasta: refs.hasta.value,
    metodo_pago: refs.metodo.value,
    estado: refs.estado.value,
  };
}

async function cargar() {
  const token = ++estado.secuencia;
  refs.raiz.classList.add("reporte--cargando");

  try {
    const datos = await fuente.obtenerReporte(leerFiltros());
    if (token !== estado.secuencia) return; // llegó una consulta más reciente

    estado.datos = datos;
    estado.pagina = 1;
    estado.abiertos.clear();
    estado.detalles.clear();

    // Primera carga: el servidor propone el periodo (mes en curso hasta hoy).
    refs.desde.value = datos.filtros.desde;
    refs.hasta.value = datos.filtros.hasta;
    refs.desde.max = datos.hoy;
    refs.hasta.max = datos.hoy;

    refs.bloqueo.hidden = true;
    refs.contenido.hidden = false;
    mostrarErrorFiltros(null);
    renderizarTodo();
  } catch (error) {
    if (token !== estado.secuencia) return;
    if (esErrorDeAcceso(error)) {
      bloquearAcceso(error);
    } else if (error.estado === 422) {
      mostrarErrorFiltros({ mensaje: error.message, campos: [refs.desde, refs.hasta] });
    } else {
      mostrarAviso(refs.avisos, error.message, "error");
      if (!estado.datos) {
        refs.contenido.hidden = false;
        renderizarPagina();
      }
    }
  } finally {
    if (token === estado.secuencia) refs.raiz.classList.remove("reporte--cargando");
  }
}

function aplicarFiltros() {
  const error = validarFiltros();
  mostrarErrorFiltros(error);
  if (!error) cargar();
}

/* ---------- Detalle desplegable ---------- */

async function alternarDetalle(idPedido) {
  if (estado.abiertos.has(idPedido)) {
    estado.abiertos.delete(idPedido);
    renderizarPagina();
    return;
  }

  estado.abiertos.add(idPedido);
  renderizarPagina();
  if (estado.detalles.has(idPedido)) return;

  const token = estado.secuencia;
  try {
    const detalle = await fuente.obtenerDetalle(idPedido);
    if (token === estado.secuencia) estado.detalles.set(idPedido, detalle);
  } catch (error) {
    if (esErrorDeAcceso(error)) {
      bloquearAcceso(error);
      return;
    }
    if (token === estado.secuencia) estado.detalles.set(idPedido, { error: error.message });
  }
  if (token === estado.secuencia) renderizarPagina();
}

/* ---------- Exportación ---------- */

function exportar() {
  if (!estado.datos || !estado.filtrosValidos) {
    mostrarAviso(refs.avisos, "Corrige los filtros antes de exportar.", "advertencia");
    return;
  }
  const nombre = nombreArchivo(estado.datos.filtros);
  descargarCsv(construirCsv(estado.datos), nombre);
  mostrarAviso(refs.avisos, `Reporte exportado: ${nombre}`, "exito");
}

/* ---------- Eventos ---------- */

for (const campo of [refs.desde, refs.hasta, refs.metodo, refs.estado]) {
  campo.addEventListener("change", aplicarFiltros);
}

$("filtros").addEventListener("submit", (evento) => {
  evento.preventDefault();
  aplicarFiltros();
});

refs.tabla.addEventListener("click", (evento) => {
  const fila = evento.target.closest("tr.reporte__fila");
  if (fila) alternarDetalle(Number(fila.dataset.id));
});

refs.anterior.addEventListener("click", () => {
  estado.pagina -= 1;
  renderizarPagina();
});

refs.siguiente.addEventListener("click", () => {
  estado.pagina += 1;
  renderizarPagina();
});

refs.btnExportar.addEventListener("click", exportar);

/* ---------- Arranque ---------- */

if (modoDemo) refs.etiquetaDemo.hidden = false;
refs.btnExportar.disabled = true;
await cargar();
