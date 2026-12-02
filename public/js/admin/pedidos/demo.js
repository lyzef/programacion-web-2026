/**
 * Datos de ejemplo para revisar la pantalla sin sesión ni base de datos.
 * Se activa con ?demo=1. Se puede borrar este archivo junto con su uso en main.js.
 */
import { formatearDia, formatearFechaSql } from "./tiempo.js";
import { ErrorApi } from "./api.js";

const UMBRAL = 30;
const SIGUIENTE = { pendiente: "preparando", preparando: "en_camino", en_camino: "entregado" };
const min = (n) => n * 60000;

const CLIENTES = [
  ["María López", "6121112233"], ["Juan Pérez", "6124445566"], ["Ana Torres", "6127778899"],
  ["Luis Ramírez", "6121239876"], ["Sofía Cota", "6125550101"], ["Diego Arce", "6129990202"],
  ["Paola Núñez", "6122223344"], ["Jorge Meza", "6126667788"],
];

function crearPedido(id, cliente, estado, haceMin, duracionMin = null) {
  const creado = Date.now() - min(haceMin);
  const items = [
    { nombre: "Doblecarne", cantidad: 1 + (id % 2), precio_unitario: 129, notas_cocina: id % 3 === 0 ? "Sin cebolla" : null, extras: id % 2 ? [{ nombre: "Tocino extra", precio: 15 }] : [] },
    { nombre: "Papas a la francesa", cantidad: 1, precio_unitario: 49, notas_cocina: null, extras: [] },
  ];
  const subtotal = items.reduce(
    (s, i) => s + i.cantidad * (i.precio_unitario + i.extras.reduce((e, x) => e + x.precio, 0)),
    0,
  );
  const historial = [
    { estado_anterior: null, estado_nuevo: "pendiente", observacion: "Pedido registrado en Checkout", fecha_cambio: formatearFechaSql(creado), responsable: cliente[0], rol_responsable: "cliente" },
  ];
  const orden = ["pendiente", "preparando", "en_camino", "entregado"];
  const alcanzado = estado === "cancelado" ? 1 : orden.indexOf(estado);
  for (let i = 1; i <= alcanzado; i += 1) {
    historial.push({
      estado_anterior: orden[i - 1], estado_nuevo: orden[i], observacion: null,
      fecha_cambio: formatearFechaSql(creado + min(i * 8)),
      responsable: i === 3 ? "Repartidor Demo" : "Cocinero Demo", rol_responsable: i === 3 ? "repartidor" : "cocinero",
    });
  }
  const final = estado === "entregado" || estado === "cancelado";
  if (estado === "cancelado") {
    historial.push({ estado_anterior: "preparando", estado_nuevo: "cancelado", observacion: "Cliente no contestó el teléfono.", fecha_cambio: formatearFechaSql(creado + min(20)), responsable: "Administrador Demo", rol_responsable: "administrador" });
  }
  return {
    id_pedido: id, folio: `CJR-${formatearDia(creado).replaceAll("-", "")}-${String(id).padStart(5, "0")}`,
    nombre_cliente: cliente[0], estado, metodo_pago: id % 2 ? "efectivo" : "transferencia",
    subtotal, costo_envio: 35, total: subtotal + 35, correo_cliente: "cliente@correo.com",
    telefono_contacto: cliente[1], direccion_entrega_texto: "Calle Revolución 123, Col. Centro, La Paz, B.C.S.",
    referencias_entrega: "Portón negro", notas_entrega: id % 3 === 0 ? "Tocar el timbre" : null,
    motivo_cancelacion: estado === "cancelado" ? "Cliente no contestó el teléfono." : null,
    fecha_creacion: formatearFechaSql(creado),
    fecha_fin: final ? formatearFechaSql(creado + min(duracionMin ?? 25)) : null,
    fecha_entrega_estimada: formatearFechaSql(creado + min(67)),
    items, historial,
  };
}

let pedidos = null;

function iniciar() {
  if (pedidos) return;
  pedidos = [
    crearPedido(8, CLIENTES[7], "pendiente", 3),
    crearPedido(7, CLIENTES[6], "pendiente", 41),
    crearPedido(6, CLIENTES[5], "preparando", 18),
    crearPedido(5, CLIENTES[4], "preparando", 52),
    crearPedido(4, CLIENTES[3], "en_camino", 27),
    crearPedido(3, CLIENTES[2], "entregado", 95, 44),
    crearPedido(2, CLIENTES[1], "entregado", 130, 36),
    crearPedido(1, CLIENTES[0], "cancelado", 160),
  ];
}

function resumen(p) {
  const { items, historial, subtotal, costo_envio, correo_cliente, telefono_contacto, direccion_entrega_texto, referencias_entrega, notas_entrega, motivo_cancelacion, ...fila } = p;
  return fila;
}

export async function obtenerPedidos(fecha) {
  iniciar();
  const hoy = formatearDia(Date.now());
  return {
    ahora: formatearFechaSql(Date.now()), fecha: fecha || hoy, hoy, umbral_retraso_minutos: UMBRAL,
    usuario: { id_usuario: 1, nombre: "Administrador Demo", rol: "administrador" },
    pedidos: (fecha && fecha !== hoy ? [] : pedidos).map(resumen),
  };
}

export async function obtenerDetalle(idPedido) {
  iniciar();
  const pedido = pedidos.find((p) => p.id_pedido === idPedido);
  if (!pedido) throw new ErrorApi("Pedido no encontrado", 404);
  return structuredClone(pedido);
}

export async function cambiarEstado(idPedido, estadoNuevo) {
  iniciar();
  const pedido = pedidos.find((p) => p.id_pedido === idPedido);
  if (!pedido) throw new ErrorApi("Pedido no encontrado", 404);
  if (SIGUIENTE[pedido.estado] !== estadoNuevo) {
    throw new ErrorApi("Este pedido ya cambió de estado. Se actualizará el tablero.", 409);
  }
  const anterior = pedido.estado;
  pedido.estado = estadoNuevo;
  pedido.historial.push({ estado_anterior: anterior, estado_nuevo: estadoNuevo, observacion: null, fecha_cambio: formatearFechaSql(Date.now()), responsable: "Administrador Demo", rol_responsable: "administrador" });
  if (estadoNuevo === "entregado") pedido.fecha_fin = formatearFechaSql(Date.now());
  return { id_pedido: idPedido, estado: estadoNuevo };
}
