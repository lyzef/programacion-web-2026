import { resolverRutaImagen } from "../../compartido/rutas.js";
import {
  fechaDesdeClave,
  formatearHora,
  formatoDiaCorto,
  formatoDiaLargo,
  formatoMes,
  moneda,
  parsearFechaSql,
} from "./formato.js";

function el(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined) nodo.textContent = texto;
  return nodo;
}

const METODOS_PAGO = { efectivo: "Efectivo", transferencia: "Transferencia" };
const plural = (n, singular, pluralTexto) => `${n} ${n === 1 ? singular : pluralTexto}`;

export function etiquetaPeriodo(datos) {
  const desde = fechaDesdeClave(datos.desde);
  const hasta = fechaDesdeClave(datos.hasta);
  if (datos.periodo === "hoy") {
    const texto = formatoDiaLargo.format(hasta);
    return `HOY · ${texto}`.toUpperCase();
  }
  if (datos.periodo === "7dias") {
    return `ÚLTIMOS 7 DÍAS · ${formatoDiaCorto.format(desde)} – ${formatoDiaCorto.format(hasta)}`.toUpperCase();
  }
  return `ESTE MES · ${formatoMes.format(hasta)}`.toUpperCase();
}

/* ---------- KPIs ---------- */

export function actualizarKpis(refs, kpis) {
  const tieneVentas = kpis.pedidos_completados > 0;
  refs.ingresos.textContent = moneda(kpis.ingresos_totales);
  refs.ingresosNota.textContent = tieneVentas
    ? `Productos ${moneda(kpis.subtotal_productos)} · Envío ${moneda(kpis.costo_envio_total)}`
    : "Sin ventas en este periodo";
  refs.pedidos.textContent = String(kpis.pedidos_completados);
  refs.ticket.textContent = moneda(kpis.ticket_promedio);
  refs.cancelaciones.textContent = String(kpis.cancelaciones);

  refs.efectivoMonto.textContent = moneda(kpis.efectivo.ingresos);
  refs.efectivoPedidos.textContent = `(${kpis.efectivo.pedidos})`;
  refs.efectivoPedidos.title = plural(kpis.efectivo.pedidos, "pedido", "pedidos");
  refs.transferenciaMonto.textContent = moneda(kpis.transferencia.ingresos);
  refs.transferenciaPedidos.textContent = `(${kpis.transferencia.pedidos})`;
  refs.transferenciaPedidos.title = plural(kpis.transferencia.pedidos, "pedido", "pedidos");

  const total = kpis.efectivo.ingresos + kpis.transferencia.ingresos;
  const porcentajeEfectivo = total > 0 ? (kpis.efectivo.ingresos / total) * 100 : 0;
  refs.barraEfectivo.style.width = `${porcentajeEfectivo}%`;
  refs.barraTransferencia.style.width = total > 0 ? `${100 - porcentajeEfectivo}%` : "0%";
  refs.barra.setAttribute(
    "aria-label",
    total > 0
      ? `Efectivo ${Math.round(porcentajeEfectivo)} por ciento, transferencia ${Math.round(100 - porcentajeEfectivo)} por ciento`
      : "Sin ingresos en este periodo",
  );
}

/* ---------- Top 5 ---------- */

export function renderizarTop(contenedor, lista) {
  if (lista.length === 0) {
    contenedor.replaceChildren(el("p", "resumen__mensaje", "Aún no hay platillos vendidos en este periodo."));
    return;
  }

  const ol = el("ol", "top");
  lista.forEach((platillo, indice) => {
    const li = el("li", "top__item");
    li.append(el("span", "top__posicion", String(indice + 1)));

    const miniatura = el("div", "top__miniatura");
    if (platillo.imagen_url) {
      const imagen = document.createElement("img");
      imagen.src = resolverRutaImagen(platillo.imagen_url);
      imagen.alt = "";
      imagen.loading = "lazy";
      imagen.addEventListener("error", () => imagen.remove());
      miniatura.append(imagen);
    }

    const texto = el("div", "top__texto");
    texto.append(
      el("strong", "top__nombre", platillo.nombre),
      el("span", "top__unidades", plural(platillo.unidades, "unidad", "unidades")),
    );
    li.append(miniatura, texto, el("strong", "top__ingreso", moneda(platillo.ingreso)));
    ol.append(li);
  });
  contenedor.replaceChildren(ol);
}

/* ---------- Actividad reciente ---------- */

export function renderizarRecientes(contenedor, lista, periodo) {
  if (lista.length === 0) {
    contenedor.replaceChildren(el("p", "resumen__mensaje", "No hay ventas completadas en este periodo."));
    return;
  }

  const ul = el("ul", "reciente-lista");
  for (const venta of lista) {
    const ms = parsearFechaSql(venta.fecha_creacion);
    const hora = formatearHora(ms);
    const cuando = periodo === "hoy" ? hora : `${formatoDiaCorto.format(new Date(ms))}, ${hora}`;

    const enlace = el("a", "reciente");
    enlace.href = `admin-pedidos.html?folio=${encodeURIComponent(venta.folio)}`;
    enlace.title = `Ver ${venta.folio} en Supervisión de pedidos`;

    const principal = el("span", "reciente__principal");
    principal.append(el("strong", "reciente__folio", venta.folio), el("small", "reciente__cliente", venta.nombre_cliente));

    enlace.append(
      principal,
      el("span", "reciente__hora", cuando),
      el("span", `reciente__pago reciente__pago--${venta.metodo_pago}`, METODOS_PAGO[venta.metodo_pago] ?? venta.metodo_pago),
      el("strong", "reciente__monto", moneda(venta.total)),
      el("span", "reciente__flecha", "›"),
    );

    const li = el("li", "reciente-lista__item");
    li.append(enlace);
    ul.append(li);
  }
  contenedor.replaceChildren(ul);
}

/* ---------- Gráfica (Chart.js) ---------- */

let grafica = null;

export function dibujarGrafica(refs, tendencia) {
  const Chart = window.Chart;
  grafica?.destroy();
  grafica = null;

  const hayVentas = tendencia.puntos.some((p) => p.ingresos > 0);
  refs.graficaVacia.hidden = hayVentas || !Chart;
  refs.graficaError.hidden = Boolean(Chart);
  refs.lienzo.hidden = !Chart || !hayVentas;
  if (!Chart || !hayVentas) return;

  const esBarra = tendencia.granularidad === "hora";
  const etiquetas = tendencia.puntos.map((p) => (esBarra ? p.clave : formatoDiaCorto.format(fechaDesdeClave(p.clave))));
  const valores = tendencia.puntos.map((p) => p.ingresos);

  Chart.defaults.font.family = '"Fredoka", system-ui, sans-serif';
  Chart.defaults.font.size = 12;
  Chart.defaults.color = "#848995";
  grafica = new Chart(refs.lienzo, {
    type: esBarra ? "bar" : "line",
    data: {
      labels: etiquetas,
      datasets: [
        {
          label: "Ingresos",
          data: valores,
          borderColor: "#f59e0b",
          backgroundColor: esBarra ? "#fbbf24" : "rgba(251, 191, 36, 0.25)",
          borderRadius: 5,
          maxBarThickness: 44,
          fill: !esBarra,
          tension: 0.3,
          pointRadius: valores.length > 15 ? 0 : 3,
          pointHoverRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          bodyFont: { size: 12 },
          titleFont: { size: 12 },
          callbacks: {
            label: (contexto) => {
              const punto = tendencia.puntos[contexto.dataIndex];
              return `${moneda(contexto.parsed.y)} · ${plural(punto.pedidos, "pedido", "pedidos")}`;
            },
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 10 } },
        y: {
          beginAtZero: true,
          grid: { color: "#f0f1f4" },
          ticks: { callback: (valor) => `$${Number(valor).toLocaleString("es-MX")}` },
        },
      },
    },
  });

  const total = valores.reduce((s, v) => s + v, 0);
  refs.lienzo.setAttribute("aria-label", `Gráfica de ingresos ${esBarra ? "por hora" : "por día"}. Total ${moneda(total)}.`);
}

/* ---------- Avisos y bloqueo ---------- */

export function mostrarAviso(contenedor, texto, tipo = "info") {
  const aviso = el("div", `resumen__aviso resumen__aviso--${tipo}`, texto);
  aviso.setAttribute("role", tipo === "error" ? "alert" : "status");
  contenedor.append(aviso);
  window.setTimeout(() => aviso.remove(), 4500);
}

/** acciones: [{ texto, href } | { texto, alPulsar }] */
export function mostrarBloqueo(contenedor, { titulo, mensaje, acciones }) {
  const bloque = el("div", "resumen__bloqueo-contenido");
  bloque.append(el("h2", "resumen__bloqueo-titulo", titulo), el("p", "resumen__bloqueo-texto", mensaje));

  const fila = el("div", "resumen__bloqueo-acciones");
  acciones.forEach((accion, indice) => {
    const clase = `resumen__boton${indice > 0 ? " resumen__boton--claro" : ""}`;
    const control = accion.href ? el("a", clase, accion.texto) : el("button", clase, accion.texto);
    if (accion.href) control.href = accion.href;
    else {
      control.type = "button";
      control.addEventListener("click", accion.alPulsar);
    }
    fila.append(control);
  });
  bloque.append(fila);
  contenedor.replaceChildren(bloque);
  contenedor.hidden = false;
}
