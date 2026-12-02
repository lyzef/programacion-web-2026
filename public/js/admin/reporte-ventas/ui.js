import { ESTADOS, METODOS_PAGO, dinero, formatearFechaHora } from "./formato.js";

function crear(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined && texto !== null) nodo.textContent = texto;
  return nodo;
}

/* ---------- KPIs ---------- */

export function renderizarKpis(refs, kpis) {
  refs.ventas.textContent = dinero(kpis.ventas_totales);
  refs.ventasNota.textContent =
    `Platillos ${dinero(kpis.ingresos_platillos)} · Extras ${dinero(kpis.ingresos_extras)} · Envíos ${dinero(kpis.ingresos_envio)}`;
  refs.pedidos.textContent = kpis.pedidos_completados;
  refs.ticket.textContent = dinero(kpis.ticket_promedio);
  refs.cancelaciones.textContent = kpis.cancelaciones;
  refs.cancelacionesNota.textContent =
    kpis.cancelaciones > 0
      ? `${kpis.porcentaje_cancelacion}% de los pedidos cerrados · ${dinero(kpis.monto_cancelado)} no concretados`
      : "Sin pedidos cancelados en el periodo";
  refs.cancelacionesTarjeta.classList.toggle("kpi--alerta", kpis.cancelaciones > 0);
}

/* ---------- Tabla ---------- */

function insigniaEstado(estado) {
  const meta = ESTADOS[estado];
  return crear("span", `estado ${meta ? meta.clase : ""}`, meta ? meta.texto : estado);
}

function crearDetalle(detalle) {
  const contenedor = crear("div", "detalle");

  if (!detalle) {
    contenedor.append(crear("p", "reporte__mensaje", "Cargando detalle..."));
    return contenedor;
  }
  if (detalle.error) {
    contenedor.append(crear("p", "reporte__mensaje", detalle.error));
    return contenedor;
  }

  const lista = crear("ul", "detalle__lista");
  for (const item of detalle.items) {
    const extrasUnitario = item.extras.reduce((suma, e) => suma + e.precio, 0);
    const importe = item.cantidad * (item.precio_unitario + extrasUnitario);

    const li = crear("li");
    const linea = crear("div", "detalle__linea");
    const nombre = crear("span");
    nombre.append(crear("span", "detalle__cantidad", `${item.cantidad}×`));
    nombre.append(document.createTextNode(` ${item.nombre}`));
    linea.append(nombre, crear("span", "", dinero(importe)));
    li.append(linea);

    if (item.extras.length > 0) {
      const extras = crear("ul", "detalle__sub");
      for (const extra of item.extras) {
        extras.append(
          crear("li", "", extra.precio > 0 ? `+ ${extra.nombre} (${dinero(extra.precio)})` : `+ ${extra.nombre}`),
        );
      }
      li.append(extras);
    }
    if (item.notas_cocina) li.append(crear("p", "detalle__nota", `Nota: ${item.notas_cocina}`));
    lista.append(li);
  }
  contenedor.append(lista);

  const totales = crear("p", "detalle__totales");
  const parte = (etiqueta, valor) => {
    const span = crear("span", "", `${etiqueta}: `);
    span.append(crear("strong", "", valor));
    return span;
  };
  totales.append(
    parte("Subtotal", dinero(detalle.subtotal)),
    parte("Envío", dinero(detalle.costo_envio)),
    parte("Total", dinero(detalle.total)),
    parte("Pago", METODOS_PAGO[detalle.metodo_pago] ?? detalle.metodo_pago),
  );
  contenedor.append(totales);
  return contenedor;
}

/**
 * Renderiza las filas de la página actual. `abiertos` es el conjunto de ids desplegados
 * y `detalles` el caché de detalle (o { error }) por id.
 */
export function renderizarTabla(tbody, filas, { abiertos, detalles, mensajeVacio }) {
  tbody.replaceChildren();

  if (filas.length === 0) {
    const fila = crear("tr");
    const td = crear("td", "reporte__vacio", mensajeVacio);
    td.colSpan = 6;
    fila.append(td);
    tbody.append(fila);
    return;
  }

  for (const venta of filas) {
    const abierta = abiertos.has(venta.id_pedido);
    const fila = crear("tr", `reporte__fila${abierta ? " reporte__fila--abierta" : ""}`);
    fila.dataset.id = venta.id_pedido;

    const celdaFolio = crear("td", "reporte__folio");
    const boton = crear("button", "reporte__folio-boton", venta.folio);
    boton.type = "button";
    boton.setAttribute("aria-expanded", String(abierta));
    boton.title = abierta ? "Ocultar detalle" : "Ver platillos y extras";
    celdaFolio.append(boton);

    const celdaEstado = crear("td");
    celdaEstado.append(insigniaEstado(venta.estado));

    fila.append(
      celdaFolio,
      crear("td", "", formatearFechaHora(venta.fecha_creacion)),
      crear("td", "", venta.nombre_cliente),
      crear("td", "", METODOS_PAGO[venta.metodo_pago] ?? venta.metodo_pago),
      celdaEstado,
      crear("td", "reporte__monto", dinero(venta.total)),
    );
    tbody.append(fila);

    if (abierta) {
      const filaDetalle = crear("tr", "reporte__detalle-fila");
      const td = crear("td");
      td.colSpan = 6;
      td.append(crearDetalle(detalles.get(venta.id_pedido)));
      filaDetalle.append(td);
      tbody.append(filaDetalle);
    }
  }
}

/* ---------- Avisos y bloqueo ---------- */

export function mostrarAviso(contenedor, texto, tipo = "info") {
  const aviso = crear("div", `aviso aviso--${tipo}`, texto);
  contenedor.append(aviso);
  window.setTimeout(() => aviso.remove(), 4500);
}

export function mostrarBloqueo(contenedor, { titulo, mensaje, acciones }) {
  contenedor.replaceChildren();
  contenedor.append(crear("h1", "reporte__bloqueo-titulo", titulo));
  contenedor.append(crear("p", "reporte__bloqueo-texto", mensaje));
  const grupo = crear("div", "reporte__bloqueo-acciones");
  for (const accion of acciones) {
    const enlace = crear(
      "a",
      `reporte__boton ${accion.primario ? "" : "reporte__boton--claro"}`,
      accion.texto,
    );
    enlace.href = accion.href;
    grupo.append(enlace);
  }
  contenedor.append(grupo);
}
