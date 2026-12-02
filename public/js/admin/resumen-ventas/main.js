import * as apiReal from "./api.js";
import { cerrarSesion, getToken } from "../../compartido/auth.js";
import {
  actualizarKpis,
  dibujarGrafica,
  etiquetaPeriodo,
  mostrarAviso,
  mostrarBloqueo,
  renderizarRecientes,
  renderizarTop,
} from "./ui.js";

const INTERVALO_ACTUALIZACION = 30000;
const PERIODOS_VALIDOS = ["hoy", "7dias", "mes"];

const modoDemo = new URLSearchParams(window.location.search).get("demo") === "1";
const fuente = modoDemo ? await import("./demo.js") : apiReal;

const $ = (id) => document.getElementById(id);

const refs = {
  contenido: $("resumen-contenido"),
  bloqueo: $("bloqueo"),
  avisos: $("avisos"),
  etiquetaDemo: $("etiqueta-demo"),
  periodoTexto: $("resumen-periodo"),
  pestanas: [...document.querySelectorAll("[data-periodo]")],
  enlaceReporte: $("ver-reporte"),
  kpis: {
    ingresos: $("kpi-ingresos"),
    ingresosNota: $("kpi-ingresos-nota"),
    pedidos: $("kpi-pedidos"),
    ticket: $("kpi-ticket"),
    cancelaciones: $("kpi-cancelaciones"),
    efectivoMonto: $("kpi-efectivo"),
    efectivoPedidos: $("kpi-efectivo-pedidos"),
    transferenciaMonto: $("kpi-transferencia"),
    transferenciaPedidos: $("kpi-transferencia-pedidos"),
    barra: $("kpi-barra"),
    barraEfectivo: $("kpi-barra-efectivo"),
    barraTransferencia: $("kpi-barra-transferencia"),
  },
  grafica: {
    lienzo: $("grafica-ventas"),
    graficaVacia: $("grafica-vacia"),
    graficaError: $("grafica-error"),
  },
  top: $("top-platillos"),
  recientes: $("ventas-recientes"),
};

const estado = {
  periodo: "hoy",
  solicitud: 0,
  primeraCarga: true,
  temporizador: null,
};

/* ---------- Datos y render ---------- */

function bloquear(error) {
  detenerActualizacion();
  refs.contenido.hidden = true;
  const sinPermiso = error.estado === 401 || error.estado === 403;
  mostrarBloqueo(refs.bloqueo, {
    titulo: sinPermiso ? "Acceso restringido" : "No se pudo cargar el resumen",
    mensaje: error.message,
    acciones: sinPermiso
      ? [
          { texto: "Iniciar sesión", href: "login.html" },
          { texto: "Ir al inicio", href: "../index.html" },
        ]
      : [{ texto: "Reintentar", alPulsar: () => window.location.reload() }],
  });
}

function renderizar(datos) {
  refs.periodoTexto.textContent = etiquetaPeriodo(datos);
  actualizarKpis(refs.kpis, datos.kpis);
  dibujarGrafica(refs.grafica, datos.tendencia);
  renderizarTop(refs.top, datos.top_platillos);
  renderizarRecientes(refs.recientes, datos.recientes, datos.periodo);
  // El Reporte de ventas recibe el mismo rango; tomará los filtros de la URL cuando los lea.
  refs.enlaceReporte.href = `admin-reporte-ventas.html?desde=${datos.desde}&hasta=${datos.hasta}`;
}

async function cargar() {
  const numero = ++estado.solicitud;
  refs.contenido.setAttribute("aria-busy", "true");
  try {
    const datos = await fuente.obtenerResumen(estado.periodo);
    if (numero !== estado.solicitud) return; // llegó una respuesta más nueva
    renderizar(datos);
    estado.primeraCarga = false;
  } catch (error) {
    if (numero !== estado.solicitud) return;
    if (error.estado === 401) {
      cerrarSesion(true);
    } else if (error.estado === 403 || estado.primeraCarga) {
      bloquear(error);
    } else {
      mostrarAviso(refs.avisos, error.message, "error");
    }
  } finally {
    if (numero === estado.solicitud) refs.contenido.setAttribute("aria-busy", "false");
  }
}

function marcarPestana(periodo) {
  for (const pestana of refs.pestanas) {
    const activa = pestana.dataset.periodo === periodo;
    pestana.classList.toggle("resumen__periodo--activo", activa);
    pestana.setAttribute("aria-selected", String(activa));
    pestana.tabIndex = activa ? 0 : -1;
  }
}

function seleccionarPeriodo(periodo) {
  if (!PERIODOS_VALIDOS.includes(periodo)) return;
  estado.periodo = periodo;
  marcarPestana(periodo);
  void cargar();
}

function detenerActualizacion() {
  window.clearInterval(estado.temporizador);
  estado.temporizador = null;
}

function iniciarActualizacion() {
  detenerActualizacion();
  estado.temporizador = window.setInterval(() => {
    if (!document.hidden) void cargar();
  }, INTERVALO_ACTUALIZACION);
}

/* ---------- Eventos ---------- */

for (const pestana of refs.pestanas) {
  pestana.addEventListener("click", () => seleccionarPeriodo(pestana.dataset.periodo));
  pestana.addEventListener("keydown", (evento) => {
    if (evento.key !== "ArrowRight" && evento.key !== "ArrowLeft") return;
    const indice = refs.pestanas.indexOf(pestana);
    const salto = evento.key === "ArrowRight" ? 1 : -1;
    const siguiente = refs.pestanas[(indice + salto + refs.pestanas.length) % refs.pestanas.length];
    siguiente.focus();
    seleccionarPeriodo(siguiente.dataset.periodo);
  });
}

/* ---------- Inicio ---------- */

async function iniciar() {
  refs.etiquetaDemo.hidden = !modoDemo;

  const pedido = new URLSearchParams(window.location.search).get("periodo");
  estado.periodo = PERIODOS_VALIDOS.includes(pedido) ? pedido : "hoy";
  marcarPestana(estado.periodo);

  // Sin token, la barra lateral (protegerRuta) redirige a Iniciar sesión: no se consulta la API.
  if (!modoDemo && !getToken()) return;

  await cargar();
  if (!refs.contenido.hidden) iniciarActualizacion();
}

void iniciar();
