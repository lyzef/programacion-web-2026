const MINUTOS_ETA = 67;

export const FASES = [
  { estado: "pendiente", titulo: "Pendiente", detalle: "Recibido" },
  { estado: "preparando", titulo: "Preparando", detalle: "En cocina" },
  { estado: "en_camino", titulo: "En camino", detalle: "En reparto" },
  { estado: "entregado", titulo: "Entregado", detalle: "Recibido por el cliente" },
];

const INSIGNIAS = {
  pendiente: { texto: "Pendiente", clase: "text-bg-secondary" },
  preparando: { texto: "Preparando", clase: "text-bg-warning" },
  en_camino: { texto: "En camino", clase: "text-bg-info" },
  entregado: { texto: "Entregado", clase: "text-bg-success" },
  cancelado: { texto: "Cancelado", clase: "text-bg-danger" },
};

const METODOS_PAGO = { efectivo: "Efectivo", transferencia: "Transferencia" };

const ESTADOS_FINALES = ["entregado", "cancelado"];

export function esEstadoFinal(estado) {
  return ESTADOS_FINALES.includes(estado);
}

/* ---------- Utilidades ---------- */

function porId(id) {
  return document.getElementById(id);
}

function crear(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined) nodo.textContent = texto;
  return nodo;
}

/** "2026-06-12 14:05:00" (hora del servidor) -> Date. */
export function leerFecha(texto) {
  if (!texto) return null;
  const fecha = new Date(String(texto).replace(" ", "T"));
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

function mismoDia(a, b) {
  return a.toDateString() === b.toDateString();
}

function formatearHora(fecha) {
  return new Intl.DateTimeFormat("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(fecha);
}

function formatearFechaHora(fecha) {
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(fecha);
}

const formatoMoneda = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
});

function dinero(valor) {
  return formatoMoneda.format(Number(valor) || 0);
}

function formatearTelefono(telefono) {
  const digitos = String(telefono ?? "");
  return /^\d{10}$/.test(digitos)
    ? `${digitos.slice(0, 3)} ${digitos.slice(3, 6)} ${digitos.slice(6)}`
    : digitos;
}

/** Fecha en que el pedido pasó a $estado, según historial_estados_pedido. */
function fechaDeEstado(pedido, estado) {
  const registro = (pedido.historial ?? []).find((h) => h.estado_nuevo === estado);
  return registro ? leerFecha(registro.fecha_cambio) : null;
}

/* ---------- Estado de carga / error ---------- */

/**
 * Muestra el panel de carga o de error y oculta el contenido del pedido.
 * `acciones` es una lista de { texto, href, primario }.
 */
export function mostrarEstadoPantalla({ titulo, mensaje, acciones = [] }) {
  const panel = porId("seguimiento-estado");
  panel.replaceChildren();
  panel.setAttribute("aria-busy", "false");
  panel.hidden = false;
  porId("seguimiento-contenido").hidden = true;

  panel.append(crear("h1", "seguimiento__estado-titulo", titulo));
  panel.append(crear("p", "seguimiento__estado-texto", mensaje));

  if (acciones.length > 0) {
    const grupo = crear("div", "acciones justify-content-center");
    for (const accion of acciones) {
      const enlace = crear(
        "a",
        `boton ${accion.primario ? "boton--primario" : "boton--secundario"}`,
        accion.texto,
      );
      enlace.href = accion.href;
      grupo.append(enlace);
    }
    panel.append(grupo);
  }
}

function mostrarContenido() {
  porId("seguimiento-estado").hidden = true;
  porId("seguimiento-contenido").hidden = false;
}

/* ---------- Encabezado de orden ---------- */

function renderizarEncabezado(pedido) {
  porId("orden-folio").textContent = pedido.folio;

  const insignia = INSIGNIAS[pedido.estado] ?? INSIGNIAS.pendiente;
  const nodoInsignia = porId("orden-insignia");
  nodoInsignia.className = `badge orden__insignia ${insignia.clase}`;
  nodoInsignia.textContent = insignia.texto;

  const creacion = leerFecha(pedido.fecha_creacion);
  porId("orden-fecha").textContent = creacion ? formatearFechaHora(creacion) : "—";

  const etiqueta = porId("orden-eta-etiqueta");
  const valor = porId("orden-eta");

  if (pedido.estado === "entregado") {
    const entregado = fechaDeEstado(pedido, "entregado");
    etiqueta.textContent = "Entregado";
    valor.textContent = entregado ? formatearFechaHora(entregado) : "—";
  } else if (pedido.estado === "cancelado") {
    const cancelado = fechaDeEstado(pedido, "cancelado");
    etiqueta.textContent = "Cancelado";
    valor.textContent = cancelado ? formatearFechaHora(cancelado) : "—";
  } else {
    // La hora estimada es fija: 67 minutos desde la creación del pedido.
    const estimada =
      leerFecha(pedido.fecha_entrega_estimada) ??
      (creacion ? new Date(creacion.getTime() + MINUTOS_ETA * 60000) : null);
    etiqueta.textContent = "Entrega estimada";
    valor.textContent = !estimada
      ? "—"
      : creacion && mismoDia(estimada, creacion)
        ? formatearHora(estimada)
        : formatearFechaHora(estimada);
  }
}

/* ---------- Stepper ---------- */

function crearPaso(clase, numero, titulo, detalle, fecha) {
  const paso = crear("li", `stepper__paso ${clase}`);
  paso.append(crear("span", "stepper__marcador", numero));

  const texto = crear("div", "stepper__texto");
  texto.append(crear("strong", "stepper__titulo", titulo));
  texto.append(crear("span", "stepper__detalle", detalle));
  if (fecha) texto.append(crear("time", "stepper__hora", formatearHora(fecha)));
  paso.append(texto);
  return paso;
}

function renderizarStepper(pedido) {
  const lista = porId("stepper");
  lista.replaceChildren();

  const cancelado = pedido.estado === "cancelado";
  const indiceActual = FASES.findIndex((f) => f.estado === pedido.estado);

  // En un pedido cancelado, las fases que sí alcanzó se ven completadas
  // y las demás quedan apagadas; al final aparece el paso "Cancelado".
  FASES.forEach((fase, indice) => {
    const fecha = fechaDeEstado(pedido, fase.estado);
    let clase = "stepper__paso--pendiente";
    let marcador = String(indice + 1);

    if (cancelado) {
      if (fecha) {
        clase = "stepper__paso--completado";
        marcador = "✓";
      } else {
        clase = "stepper__paso--omitido";
      }
    } else if (pedido.estado === "entregado" || indice < indiceActual) {
      clase = "stepper__paso--completado";
      marcador = "✓";
    } else if (indice === indiceActual) {
      clase = "stepper__paso--actual";
    }

    const paso = crearPaso(clase, marcador, fase.titulo, fase.detalle, fecha);
    if (!cancelado && indice === indiceActual) {
      paso.setAttribute("aria-current", "step");
    }
    lista.append(paso);
  });

  if (cancelado) {
    const paso = crearPaso(
      "stepper__paso--cancelado",
      "✕",
      "Cancelado",
      "Pedido cancelado",
      fechaDeEstado(pedido, "cancelado"),
    );
    paso.setAttribute("aria-current", "step");
    lista.append(paso);
  }

  lista.classList.toggle("stepper--cancelado", cancelado);
}

function renderizarCancelacion(pedido) {
  const aviso = porId("orden-cancelado");
  const cancelado = pedido.estado === "cancelado";
  aviso.hidden = !cancelado;
  if (cancelado) {
    porId("orden-motivo").textContent = pedido.motivo_cancelacion || "No especificado";
  }
}

/* ---------- Resumen ---------- */

function renderizarItems(pedido) {
  const lista = porId("resumen-items");
  lista.replaceChildren();

  for (const item of pedido.items ?? []) {
    const extrasUnitario = item.extras.reduce((suma, e) => suma + e.precio, 0);
    const importe = item.cantidad * (item.precio_unitario + extrasUnitario);

    const fila = crear("li", "resumen__item");
    const cabecera = crear("div", "resumen__item-cabecera");
    const nombre = crear("span", "resumen__item-nombre");
    nombre.append(crear("span", "resumen__item-cantidad", `${item.cantidad}×`));
    nombre.append(document.createTextNode(` ${item.nombre}`));
    cabecera.append(nombre, crear("span", "resumen__item-importe", dinero(importe)));
    fila.append(cabecera);

    if (item.extras.length > 0) {
      const extras = crear("ul", "list-unstyled resumen__extras");
      for (const extra of item.extras) {
        const texto =
          extra.precio > 0
            ? `+ ${extra.nombre} (${dinero(extra.precio)})`
            : `+ ${extra.nombre}`;
        extras.append(crear("li", "", texto));
      }
      fila.append(extras);
    }

    if (item.notas_cocina) {
      fila.append(crear("p", "resumen__notas", `Nota: ${item.notas_cocina}`));
    }

    lista.append(fila);
  }
}

function renderizarTotales(pedido) {
  porId("total-subtotal").textContent = dinero(pedido.subtotal);
  porId("total-envio").textContent = dinero(pedido.costo_envio);
  porId("total-total").textContent = dinero(pedido.total);
  porId("total-etiqueta").textContent =
    pedido.estado === "entregado" ? "Total pagado" : "Total";
}

function renderizarEntrega(pedido) {
  porId("entrega-direccion").textContent = pedido.direccion_entrega_texto;
  porId("entrega-referencias").textContent = pedido.referencias_entrega || "Sin referencias";
  porId("entrega-telefono").textContent = formatearTelefono(pedido.telefono_contacto);
  porId("entrega-pago").textContent =
    METODOS_PAGO[pedido.metodo_pago] ?? pedido.metodo_pago;
  porId("entrega-notas").textContent = pedido.notas_entrega || "Sin notas";
}

/* ---------- Control administrativo y enlaces ---------- */

function renderizarControlAdmin(datos) {
  const esAdmin = datos.usuario.rol === "administrador";
  porId("control-admin").hidden = !esAdmin;
  porId("enlace-supervision").hidden = !esAdmin;
  porId("btn-supervision").hidden = !esAdmin;
  if (!esAdmin) return;

  const boton = porId("btn-cancelar");
  boton.disabled = !datos.puede_cancelar;
  porId("control-admin-ayuda").textContent = datos.puede_cancelar
    ? "Puedes cancelar el pedido mientras no esté entregado ni cancelado."
    : `Este pedido ya está ${datos.pedido.estado === "entregado" ? "entregado" : "cancelado"} y no se puede cancelar.`;
}

/** Enlace de contacto del restaurante con el folio como referencia. */
export function configurarSoporte(pedido, telefonoWhatsapp) {
  const mensaje = `Hola, tengo una duda sobre mi pedido ${pedido.folio}.`;
  const enlace = porId("btn-soporte");
  enlace.href = `https://wa.me/${telefonoWhatsapp}?text=${encodeURIComponent(mensaje)}`;
  enlace.target = "_blank";
  enlace.rel = "noopener noreferrer";
}

/* ---------- Render general ---------- */

export function renderizarPedido(datos) {
  const { pedido } = datos;
  mostrarContenido();
  renderizarEncabezado(pedido);
  renderizarCancelacion(pedido);
  renderizarStepper(pedido);
  renderizarItems(pedido);
  renderizarTotales(pedido);
  renderizarEntrega(pedido);
  renderizarControlAdmin(datos);
  document.title = `Pedido ${pedido.folio} - Carlos JR`;
}

export function anunciar(texto) {
  porId("seguimiento-anuncio").textContent = texto;
}

export function textoEstado(estado) {
  return (INSIGNIAS[estado] ?? INSIGNIAS.pendiente).texto;
}

export function marcarSinConexion(sinConexion) {
  porId("orden-insignia").title = sinConexion
    ? "Sin conexión: mostrando la última información recibida"
    : "";
  porId("seguimiento-contenido").classList.toggle("seguimiento--sin-conexion", sinConexion);
}
