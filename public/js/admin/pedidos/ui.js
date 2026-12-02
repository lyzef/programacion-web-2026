import {
  formatearDuracion,
  formatearFechaHora,
  formatearHora,
  formatearIngreso,
  minutosEntre,
  parsearFechaSql,
} from "./tiempo.js";

export const ESTADOS = {
  pendiente: { texto: "Pendiente", clase: "estado--pendiente" },
  preparando: { texto: "Preparando", clase: "estado--preparando" },
  en_camino: { texto: "En camino", clase: "estado--en-camino" },
  entregado: { texto: "Entregado", clase: "estado--entregado" },
  cancelado: { texto: "Cancelado", clase: "estado--cancelado" },
};

/** Avance estrictamente hacia adelante, un paso a la vez. */
export const SIGUIENTE = {
  pendiente: "preparando",
  preparando: "en_camino",
  en_camino: "entregado",
};

const METODOS_PAGO = { efectivo: "Efectivo", transferencia: "Transferencia" };

export const urlSeguimiento = (idPedido) =>
  `seguimiento-pedido.html?id=${encodeURIComponent(idPedido)}`;

/* ---------- Utilidades ---------- */

function crear(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined && texto !== null) nodo.textContent = texto;
  return nodo;
}

const formatoMoneda = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const dinero = (valor) => formatoMoneda.format(Number(valor) || 0);

function formatearTelefono(telefono) {
  const digitos = String(telefono ?? "");
  return /^\d{10}$/.test(digitos)
    ? `${digitos.slice(0, 3)} ${digitos.slice(3, 6)} ${digitos.slice(6)}`
    : digitos;
}

export function textoEstado(estado) {
  return (ESTADOS[estado] ?? ESTADOS.pendiente).texto;
}

function insigniaEstado(estado) {
  const meta = ESTADOS[estado] ?? ESTADOS.pendiente;
  return crear("span", `estado ${meta.clase}`, meta.texto);
}

function esFinal(estado) {
  return estado === "entregado" || estado === "cancelado";
}

/* ---------- Tarjetas de monitoreo ---------- */

export function renderizarKpis(refs, conteos, umbral) {
  refs.kpiPendientes.textContent = conteos.pendientes;
  refs.kpiPreparando.textContent = conteos.preparando;
  refs.kpiEnCamino.textContent = conteos.enCamino;
  refs.kpiEntregados.textContent = conteos.entregados;
  refs.kpiRetrasados.textContent = conteos.retrasados;
  refs.kpiUmbral.textContent = umbral;
  refs.kpiRetrasoTarjeta.classList.toggle("kpi--alerta", conteos.retrasados > 0);
}

/* ---------- Tabla ---------- */

function celda(etiqueta, clase, ...hijos) {
  const td = crear("td", clase);
  const label = crear("span", "pedidos__celda-etiqueta", etiqueta);
  label.setAttribute("aria-hidden", "true");
  td.append(label, ...hijos);
  return td;
}

function crearBoton(texto, clase, datos = {}) {
  const boton = crear("button", `pedidos__boton pedidos__boton--tabla ${clase}`, texto);
  boton.type = "button";
  Object.assign(boton.dataset, datos);
  return boton;
}

function crearTiempo(pedido) {
  const contenedor = crear("span", "tiempo");
  if (pedido.retrasado) {
    contenedor.classList.add("tiempo--alerta");
    const icono = crear("span", "tiempo__icono", "⚠");
    icono.setAttribute("aria-hidden", "true");
    contenedor.append(icono);
  }
  contenedor.append(document.createTextNode(formatearDuracion(pedido.minutos)));
  if (pedido.retrasado) {
    contenedor.append(crear("span", "visually-hidden", " (con retraso)"));
  }
  if (esFinal(pedido.estado)) contenedor.title = "Duración total del pedido";
  return contenedor;
}

function crearAcciones(pedido, enCurso) {
  const acciones = crear("div", "pedidos__acciones");
  const siguiente = SIGUIENTE[pedido.estado];

  acciones.append(
    crearBoton("Ver detalle", "pedidos__boton--claro", {
      accion: "detalle",
      id: pedido.id_pedido,
    }),
  );

  const cambiar = crearBoton(
    enCurso ? "Actualizando..." : "Cambiar estado",
    "",
    { accion: "avanzar", id: pedido.id_pedido },
  );
  cambiar.disabled = !siguiente || enCurso;
  cambiar.title = siguiente
    ? `Pasar a ${textoEstado(siguiente)}`
    : "El pedido ya no admite cambios de estado";
  acciones.append(cambiar);

  if (esFinal(pedido.estado)) {
    const inactivo = crear("span", "pedidos__boton pedidos__boton--tabla pedidos__boton--peligro is-inactivo", "Cancelar pedido");
    inactivo.setAttribute("aria-disabled", "true");
    inactivo.title = "Solo se puede cancelar antes de llegar a entregado";
    acciones.append(inactivo);
  } else {
    const cancelar = crear("a", "pedidos__boton pedidos__boton--tabla pedidos__boton--peligro", "Cancelar pedido");
    cancelar.href = urlSeguimiento(pedido.id_pedido);
    cancelar.title = "Abre el seguimiento del pedido para capturar el motivo";
    acciones.append(cancelar);
  }

  return acciones;
}

/** `pedidos` ya viene enriquecido: { ..., creadoMs, minutos, retrasado }. */
export function renderizarTabla(tbody, pedidos, { ahoraMs, enCurso, mensajeVacio }) {
  tbody.replaceChildren();

  if (pedidos.length === 0) {
    const fila = crear("tr");
    const td = crear("td", "pedidos__vacio", mensajeVacio);
    td.colSpan = 7;
    fila.append(td);
    tbody.append(fila);
    return;
  }

  for (const pedido of pedidos) {
    const fila = crear("tr", "pedidos__fila");
    fila.classList.toggle("pedidos__fila--retraso", pedido.retrasado);
    fila.dataset.id = pedido.id_pedido;

    fila.append(
      celda("Folio", "pedidos__folio", pedido.folio),
      celda("Cliente", "", pedido.nombre_cliente),
      celda("Ingreso", "", formatearIngreso(pedido.creadoMs, ahoraMs)),
      celda("Tiempo", "", crearTiempo(pedido)),
      celda("Estado", "", insigniaEstado(pedido.estado)),
      celda("Total", "text-end pedidos__total", dinero(pedido.total)),
      celda("Acciones", "", crearAcciones(pedido, enCurso.has(pedido.id_pedido))),
    );
    tbody.append(fila);
  }
}

/* ---------- Modal de detalle ---------- */

function agregarDato(lista, etiqueta, valor, enlace) {
  const fila = crear("div", "detalle__dato");
  fila.append(crear("dt", "", etiqueta));
  const dd = crear("dd");
  if (enlace && valor) {
    const a = crear("a", "", valor);
    a.href = enlace;
    dd.append(a);
  } else {
    dd.textContent = valor || "—";
  }
  fila.append(dd);
  lista.append(fila);
}

function renderizarItems(refs, detalle) {
  refs.items.replaceChildren();
  for (const item of detalle.items ?? []) {
    const extrasUnitario = item.extras.reduce((suma, e) => suma + e.precio, 0);
    const importe = item.cantidad * (item.precio_unitario + extrasUnitario);

    const li = crear("li", "detalle__item");
    const cabecera = crear("div", "detalle__item-cabecera");
    const nombre = crear("span");
    nombre.append(crear("span", "detalle__cantidad", `${item.cantidad}×`));
    nombre.append(document.createTextNode(` ${item.nombre}`));
    cabecera.append(nombre, crear("span", "", dinero(importe)));
    li.append(cabecera);

    if (item.extras.length > 0) {
      const extras = crear("ul", "list-unstyled detalle__extras");
      for (const extra of item.extras) {
        extras.append(
          crear(
            "li",
            "",
            extra.precio > 0 ? `+ ${extra.nombre} (${dinero(extra.precio)})` : `+ ${extra.nombre}`,
          ),
        );
      }
      li.append(extras);
    }

    if (item.notas_cocina) {
      li.append(crear("p", "detalle__nota", `Nota de cocina: ${item.notas_cocina}`));
    }
    refs.items.append(li);
  }

  refs.totales.replaceChildren();
  const filas = [
    ["Subtotal", detalle.subtotal, ""],
    ["Envío", detalle.costo_envio, ""],
    ["Total", detalle.total, "detalle__fila-total"],
  ];
  for (const [etiqueta, valor, clase] of filas) {
    const fila = crear("div", `detalle__fila ${clase}`);
    fila.append(crear("dt", "", etiqueta), crear("dd", "", dinero(valor)));
    refs.totales.append(fila);
  }
}

function renderizarHistorial(refs, detalle) {
  refs.historial.replaceChildren();
  let anteriorMs = null;

  for (const registro of detalle.historial ?? []) {
    const cambioMs = parsearFechaSql(registro.fecha_cambio);
    const li = crear("li", "historial__registro");
    li.append(crear("span", "historial__punto"));

    const cuerpo = crear("div", "historial__cuerpo");
    const titulo = crear("div", "historial__titulo");
    titulo.append(insigniaEstado(registro.estado_nuevo));
    const cuando = crear("span", "historial__cuando", formatearFechaHora(cambioMs));
    titulo.append(cuando);
    cuerpo.append(titulo);

    const quien = [registro.responsable, registro.rol_responsable].filter(Boolean);
    const linea = [];
    if (quien.length > 0) linea.push(`${quien[0]}${quien[1] ? ` (${quien[1]})` : ""}`);
    if (anteriorMs !== null) {
      linea.push(`+${formatearDuracion(minutosEntre(anteriorMs, cambioMs))} desde el cambio anterior`);
    } else {
      linea.push("Pedido registrado");
    }
    cuerpo.append(crear("p", "historial__detalle", linea.join(" · ")));

    if (registro.observacion) {
      cuerpo.append(crear("p", "historial__observacion", registro.observacion));
    }

    li.append(cuerpo);
    refs.historial.append(li);
    anteriorMs = cambioMs;
  }
}

export function renderizarDetalle(refs, detalle, { ahoraMs, umbral }) {
  const creadoMs = parsearFechaSql(detalle.fecha_creacion);
  const finMs = detalle.fecha_fin ? parsearFechaSql(detalle.fecha_fin) : ahoraMs;
  const minutos = minutosEntre(creadoMs, finMs);
  const final = esFinal(detalle.estado);
  const retrasado = !final && minutos >= umbral;

  refs.folio.textContent = detalle.folio;
  refs.estado.className = `estado ${(ESTADOS[detalle.estado] ?? ESTADOS.pendiente).clase}`;
  refs.estado.textContent = textoEstado(detalle.estado);

  refs.tiempo.textContent = `${final ? "Duración total" : "Tiempo transcurrido"}: ${formatearDuracion(minutos)}${retrasado ? " · ⚠ con retraso" : ""}`;
  refs.tiempo.classList.toggle("detalle__tiempo--alerta", retrasado);

  refs.cancelado.hidden = detalle.estado !== "cancelado";
  refs.motivo.textContent = detalle.motivo_cancelacion || "No especificado";

  refs.entrega.replaceChildren();
  agregarDato(refs.entrega, "Cliente", detalle.nombre_cliente);
  agregarDato(refs.entrega, "Teléfono de contacto", formatearTelefono(detalle.telefono_contacto), `tel:${detalle.telefono_contacto}`);
  agregarDato(refs.entrega, "Correo", detalle.correo_cliente);
  agregarDato(refs.entrega, "Dirección", detalle.direccion_entrega_texto);
  agregarDato(refs.entrega, "Referencias", detalle.referencias_entrega);
  agregarDato(refs.entrega, "Notas de entrega", detalle.notas_entrega);
  agregarDato(refs.entrega, "Método de pago", METODOS_PAGO[detalle.metodo_pago] ?? detalle.metodo_pago);
  agregarDato(
    refs.entrega,
    "Entrega estimada",
    `${formatearHora(parsearFechaSql(detalle.fecha_entrega_estimada))} (67 min desde el ingreso)`,
  );

  renderizarItems(refs, detalle);
  renderizarHistorial(refs, detalle);

  const siguiente = SIGUIENTE[detalle.estado];
  refs.avanzar.hidden = !siguiente;
  refs.avanzar.textContent = siguiente ? `Avanzar a ${textoEstado(siguiente)}` : "";
  refs.cancelar.hidden = final;
  refs.cancelar.href = urlSeguimiento(detalle.id_pedido);
  refs.ayuda.textContent = final
    ? "Este pedido ya está cerrado y no admite más cambios de estado."
    : "El estado solo avanza un paso a la vez y queda registrado a tu nombre. Para cancelar se te pedirá el motivo en el seguimiento del pedido.";
}

/* ---------- Avisos y bloqueo ---------- */

export function mostrarAviso(contenedor, texto, tipo = "info") {
  const aviso = crear("div", `aviso aviso--${tipo}`, texto);
  contenedor.append(aviso);
  window.setTimeout(() => aviso.remove(), 4500);
}

export function mostrarBloqueo(contenedor, { titulo, mensaje, acciones }) {
  contenedor.replaceChildren();
  contenedor.append(crear("h1", "pedidos__bloqueo-titulo", titulo));
  contenedor.append(crear("p", "pedidos__bloqueo-texto", mensaje));
  const grupo = crear("div", "pedidos__bloqueo-acciones");
  for (const accion of acciones) {
    const enlace = crear(
      "a",
      `pedidos__boton ${accion.primario ? "" : "pedidos__boton--claro"}`,
      accion.texto,
    );
    enlace.href = accion.href;
    grupo.append(enlace);
  }
  contenedor.append(grupo);
}
