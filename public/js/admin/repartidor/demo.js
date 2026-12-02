import { formatearFechaSql } from "../cocina/tiempo.js";

// Modo demostración: mismos métodos que api.js, con datos en memoria.
const MINUTO = 60000;
let contador = 1044;
let pedidos = null;

function crear(cliente, extra, estado, minutosAtras) {
  const id = contador++;
  const creado = Date.now() - minutosAtras * MINUTO;
  const subtotal = extra.items.reduce((suma, i) => suma + i.cantidad * i.precio, 0);
  const ahora = Date.now();
  return {
    id_pedido: id,
    folio: `CJR-${formatearFechaSql(creado).slice(0, 10).replaceAll("-", "")}-${String(id).padStart(5, "0")}`,
    nombre_cliente: cliente,
    direccion_entrega: extra.direccion,
    referencias_entrega: extra.referencias ?? null,
    telefono_contacto: extra.telefono,
    notas_entrega: extra.notas ?? null,
    metodo_pago: extra.pago,
    subtotal,
    costo_envio: 35,
    total: subtotal + 35,
    estado,
    fecha_creacion: formatearFechaSql(creado),
    fecha_entrega_estimada: formatearFechaSql(creado + 67 * MINUTO),
    fecha_actualizacion: formatearFechaSql(ahora),
    items: extra.items.map(({ nombre, cantidad }) => ({ nombre, cantidad })),
  };
}

function inicializar() {
  contador = 1044;
  pedidos = [
    crear("Sofía Torres", {
      direccion: "Calle Marina 128, Col. Centro, La Paz, B.C.S.",
      referencias: "Portón azul, frente a la tienda",
      telefono: "6121234567",
      notas: "Tocar el timbre dos veces",
      pago: "efectivo",
      items: [{ nombre: "Combo Completo", cantidad: 2, precio: 189 }],
    }, "en_camino", 22),
    crear("Diego Ramírez", {
      direccion: "Av. Álvaro Obregón 455 int. 3, Col. Pueblo Nuevo, La Paz, B.C.S.",
      referencias: "Departamentos con reja negra",
      telefono: "6129876543",
      pago: "transferencia",
      items: [
        { nombre: "Papas Carlos JR", cantidad: 2, precio: 55 },
        { nombre: "Refresco 500 ml", cantidad: 2, precio: 30 },
      ],
    }, "en_camino", 40),
    crear("Elena Cota", {
      direccion: "Calle Revolución 77, Col. Los Olivos, La Paz, B.C.S.",
      telefono: "6125550101",
      notas: "Sin cambio, pagará con billete de $500",
      pago: "efectivo",
      items: [{ nombre: "Combo Familiar", cantidad: 1, precio: 349 }],
    }, "en_camino", 8),
    crear("Jorge Salazar", {
      direccion: "Blvd. Forjadores 910, Col. Fovissste, La Paz, B.C.S.",
      telefono: "6125552020",
      pago: "transferencia",
      items: [{ nombre: "Hamburguesa Clásica", cantidad: 2, precio: 95 }],
    }, "entregado", 75),
  ];
}

export async function obtenerPedidos(tipo) {
  if (!pedidos) inicializar();
  const lista = pedidos.filter((p) => p.estado === tipo);
  if (tipo === "entregado") {
    lista.sort((a, b) => b.fecha_actualizacion.localeCompare(a.fecha_actualizacion));
  }
  const rol = new URLSearchParams(window.location.search).get("rol");
  return {
    ahora: formatearFechaSql(Date.now()),
    usuario: { id_usuario: 0, nombre: "Reparto", rol: rol === "repartidor" ? "repartidor" : "administrador" },
    pedidos: structuredClone(lista),
  };
}

export async function terminarPedido(idPedido) {
  const pedido = pedidos?.find((p) => p.id_pedido === idPedido);
  if (!pedido || pedido.estado !== "en_camino") {
    throw new Error("Este pedido ya no está en camino.");
  }
  pedido.estado = "entregado";
  pedido.fecha_actualizacion = formatearFechaSql(Date.now());
  return { id_pedido: idPedido, estado: "entregado" };
}

export async function cerrarSesion() {}
