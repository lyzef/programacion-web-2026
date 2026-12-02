import { formatearFechaSql } from "./tiempo.js";

// Modo demostración: mismos métodos que api.js, con datos en memoria.
const MINUTO = 60000;
const SIGUIENTE = { pendiente: "preparando", preparando: "en_camino" };

const PLANTILLAS = [
  {
    cliente: "Valeria Núñez",
    items: [
      { nombre: "Hamburguesa Doble", cantidad: 1, extras: ["Tocino", "Queso extra"], notas_cocina: "Bien cocida" },
      { nombre: "Papas Carlos JR", cantidad: 1, extras: [], notas_cocina: null },
    ],
  },
  {
    cliente: "Jorge Salazar",
    items: [
      { nombre: "Hamburguesa Clásica", cantidad: 3, extras: [], notas_cocina: "Una sin pepinillos" },
      { nombre: "Limonada fresca", cantidad: 3, extras: [], notas_cocina: null },
    ],
  },
  {
    cliente: "Paola Medina",
    items: [{ nombre: "Combo Completo", cantidad: 1, extras: ["Aderezo extra"], notas_cocina: null }],
  },
];

let contador = 1048;
let pedidos = null;

function item(nombre, cantidad, notas = null, extras = []) {
  return { nombre, cantidad, notas_cocina: notas, extras };
}

function crearPedido(cliente, items, estado, minutosAtras) {
  const id = contador++;
  const creado = Date.now() - minutosAtras * MINUTO;
  return {
    id_pedido: id,
    folio: `CJR-${formatearFechaSql(creado).slice(0, 10).replaceAll("-", "")}-${String(id).padStart(5, "0")}`,
    nombre_cliente: cliente,
    estado,
    fecha_creacion: formatearFechaSql(creado),
    items,
  };
}

function inicializar() {
  contador = 1044;
  pedidos = [
    crearPedido("Sofía Torres", [item("Combo Completo", 2)], "en_camino", 22),
    crearPedido("Diego Ramírez", [item("Papas Carlos JR", 2), item("Refresco 500 ml", 2)], "en_camino", 19),
    crearPedido("Luis Hernández", [item("Combo Familiar", 1, "4 clásicas, 4 papas, 4 bebidas")], "preparando", 16),
    crearPedido("Ana García", [item("Hamburguesa Clásica", 1), item("Limonada fresca", 1)], "preparando", 9),
    crearPedido(
      "Carlos Martínez",
      [item("Hamburguesa Clásica", 2, "Sin cebolla"), item("Papas Carlos JR", 1), item("Refresco 500 ml", 2)],
      "pendiente",
      12,
    ),
    crearPedido("Mariana Ruiz", [item("Hamburguesa Doble", 1, null, ["Tocino"]), item("Refresco 500 ml", 1)], "pendiente", 4),
  ];
}

function usuarioDemo() {
  const rol = new URLSearchParams(window.location.search).get("rol");
  return {
    id_usuario: 0,
    nombre: "Cocina",
    rol: rol === "cocinero" ? "cocinero" : "administrador",
  };
}

export async function obtenerPedidos() {
  if (!pedidos) inicializar();
  return {
    ahora: formatearFechaSql(Date.now()),
    umbral_retraso_minutos: 30,
    usuario: usuarioDemo(),
    pedidos: structuredClone(pedidos),
  };
}

export async function avanzarEstado(idPedido, estadoNuevo) {
  const pedido = pedidos?.find((p) => p.id_pedido === idPedido);
  if (!pedido) throw new Error("Pedido no encontrado");
  if (SIGUIENTE[pedido.estado] !== estadoNuevo) {
    throw new Error("Este pedido ya cambió de estado.");
  }
  pedido.estado = estadoNuevo;
  return { id_pedido: idPedido, estado: estadoNuevo };
}

export function simularPedido() {
  const plantilla = PLANTILLAS[Math.floor(Math.random() * PLANTILLAS.length)];
  pedidos.push(crearPedido(plantilla.cliente, structuredClone(plantilla.items), "pendiente", 0));
}

export async function cerrarSesion() {}
