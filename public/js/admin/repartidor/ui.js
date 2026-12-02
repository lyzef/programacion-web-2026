import { folioCorto, icono } from "../cocina/ui.js";
import { formatearHora } from "../cocina/tiempo.js";

function el(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined) nodo.textContent = texto;
  return nodo;
}

const FORMATO_MONEDA = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
export const moneda = (valor) => FORMATO_MONEDA.format(Number(valor) || 0);

export const METODOS_PAGO = { efectivo: "Efectivo", transferencia: "Transferencia" };

/* ---------- Tarjeta de pedido ---------- */

export function crearTarjeta(pedido, { creadoMs, estimadaMs, actualizadoMs, ahoraMs, ocupada }) {
  const entregado = pedido.estado === "entregado";
  const atrasado = !entregado && ahoraMs > estimadaMs;
  const minAtraso = Math.max(1, Math.floor((ahoraMs - estimadaMs) / 60000));

  const tarjeta = el("article", "entrega");
  tarjeta.dataset.id = String(pedido.id_pedido);
  if (atrasado) tarjeta.classList.add("entrega--atrasada");
  if (entregado) tarjeta.classList.add("entrega--entregado");

  const cabecera = el("header", "entrega__cabecera");
  const folio = el("h3", "entrega__folio", folioCorto(pedido.folio, pedido.id_pedido));
  folio.title = pedido.folio;
  const chip = el("span", "comanda__tiempo");
  if (entregado) {
    chip.append(icono("check"), document.createTextNode(`Entregado ${formatearHora(actualizadoMs)}`));
  } else if (atrasado) {
    chip.classList.add("comanda__tiempo--alerta");
    chip.append(icono("alerta"), document.createTextNode(`Atrasado ${minAtraso} min`));
  } else {
    chip.append(icono("reloj"), document.createTextNode(`Llegada ${formatearHora(estimadaMs)}`));
  }
  cabecera.append(folio, chip);

  const cliente = el("p", "entrega__cliente", pedido.nombre_cliente);

  const direccion = el("p", "entrega__direccion");
  direccion.append(icono("ubicacion"), document.createTextNode(pedido.direccion_entrega));

  const pago = el("div", "entrega__pago");
  pago.append(el("span", "entrega__metodo", METODOS_PAGO[pedido.metodo_pago] ?? pedido.metodo_pago));
  pago.append(el("strong", "entrega__total", moneda(pedido.total)));
  if (!entregado && pedido.metodo_pago === "efectivo") {
    pago.append(el("small", "entrega__cobrar", "Cobrar al entregar"));
  }

  const acciones = el("div", "entrega__acciones");
  const detalles = el("button", "entrega__boton");
  detalles.type = "button";
  detalles.dataset.accion = "detalles";
  detalles.textContent = "Ver detalles";
  acciones.append(detalles);

  if (!entregado) {
    const terminar = el("button", "entrega__boton entrega__boton--primario");
    terminar.type = "button";
    terminar.dataset.accion = "terminar";
    terminar.disabled = ocupada;
    terminar.append(document.createTextNode(ocupada ? "Actualizando…" : "Terminar pedido"), icono("check"));
    acciones.append(terminar);
  }

  tarjeta.append(cabecera, cliente, direccion, pago, acciones);
  return tarjeta;
}

export function renderizarLista(contenedor, tarjetas) {
  contenedor.replaceChildren(...tarjetas);
}

/* ---------- Detalle del pedido (diálogo) ---------- */

function fila(etiqueta, valor, enlaceTel) {
  const bloque = el("div", "detalle__fila");
  bloque.append(el("dt", "detalle__etiqueta", etiqueta));
  const dd = el("dd", "detalle__valor");
  if (enlaceTel) {
    const enlace = el("a", "", valor);
    enlace.href = `tel:${valor}`;
    dd.append(enlace);
  } else {
    dd.textContent = valor;
  }
  bloque.append(dd);
  return bloque;
}

export function llenarDetalle(refs, pedido) {
  refs.titulo.textContent = `Pedido ${folioCorto(pedido.folio, pedido.id_pedido)}`;
  refs.folio.textContent = pedido.folio;

  const datos = el("dl", "detalle__lista");
  datos.append(
    fila("Nombre de usuario", pedido.nombre_cliente),
    fila("Dirección de entrega", pedido.direccion_entrega),
    fila("Referencias", pedido.referencias_entrega || "Sin referencias"),
    fila("Teléfono de contacto", pedido.telefono_contacto, true),
    fila("Notas de entrega", pedido.notas_entrega || "Sin notas"),
    fila("Método de pago", METODOS_PAGO[pedido.metodo_pago] ?? pedido.metodo_pago),
  );

  const productos = el("ul", "detalle__productos");
  for (const item of pedido.items) {
    const li = el("li", "detalle__producto");
    li.append(el("span", "comanda__cantidad", String(item.cantidad)), el("span", "", item.nombre));
    productos.append(li);
  }

  const totales = el("dl", "detalle__totales");
  totales.append(
    fila("Subtotal", moneda(pedido.subtotal)),
    fila("Envío", moneda(pedido.costo_envio)),
    fila("Total", moneda(pedido.total)),
  );
  totales.lastChild.classList.add("detalle__fila--total");

  refs.cuerpo.replaceChildren(datos, el("h3", "detalle__subtitulo", "Productos"), productos, totales);
  refs.terminar.hidden = pedido.estado !== "en_camino";
}
