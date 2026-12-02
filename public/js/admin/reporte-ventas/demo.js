/**
 * Datos de ejemplo para revisar la pantalla sin sesión ni base de datos.
 * Se activa con ?demo=1. Se puede borrar este archivo junto con su uso en main.js.
 * Replica las reglas del backend: KPIs/gráficas/Top solo con pedidos entregados.
 */
import { ErrorApi } from "./api.js";
import { formatearDia } from "./formato.js";

const CATALOGO = [
  ["Paceña", 119], ["Psicologa", 129], ["Doblecarne", 139],
  ["Combo Clásico", 159], ["Papas a la francesa", 49], ["Limonada Fresca", 32],
];
const EXTRAS = [["Tocino extra", 15], ["Queso extra", 12], ["Aguacate", 18]];
const CLIENTES = [
  "María López", "Juan Pérez", "Ana Torres", "Luis Ramírez", "Sofía Cota",
  "Diego Arce", "Paola Núñez", "Jorge Meza", "Elena Ruiz", "Carlos Soto",
];
const COSTO_ENVIO = 35;

let pedidos = null;

function aleatorio(semilla) {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatoSql(fecha) {
  const dos = (n) => String(n).padStart(2, "0");
  return `${formatearDia(fecha)} ${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:00`;
}

function generar() {
  const azar = aleatorio(2026);
  const entero = (min, max) => min + Math.floor(azar() * (max - min + 1));
  const lista = [];
  let id = 1;
  const hoy = new Date();

  for (let atras = 60; atras >= 0; atras -= 1) {
    const dia = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - atras);
    const finDeSemana = [0, 5, 6].includes(dia.getDay());
    const cantidad = entero(2, 5) + (finDeSemana ? 3 : 0);

    for (let n = 0; n < cantidad; n += 1) {
      const fecha = new Date(dia);
      fecha.setHours(entero(12, 21), entero(0, 59));
      if (atras === 0 && fecha > hoy) continue;

      const tirada = azar();
      let estado = tirada < 0.84 ? "entregado" : "cancelado";
      if (atras === 0) estado = ["pendiente", "preparando", "en_camino", "entregado", "cancelado"][entero(0, 4)];

      const items = Array.from({ length: entero(1, 3) }, () => {
        const [nombre, precio] = CATALOGO[entero(0, CATALOGO.length - 1)];
        const extras = azar() < 0.35 ? [EXTRAS[entero(0, EXTRAS.length - 1)]] : [];
        return {
          nombre, cantidad: entero(1, 3), precio_unitario: precio,
          notas_cocina: azar() < 0.15 ? "Sin cebolla" : null,
          extras: extras.map(([n2, p2]) => ({ nombre: n2, precio: p2 })),
        };
      });
      const subtotal = items.reduce(
        (s, i) => s + i.cantidad * (i.precio_unitario + i.extras.reduce((e, x) => e + x.precio, 0)),
        0,
      );
      lista.push({
        id_pedido: id,
        folio: `CJR-${formatearDia(fecha).replaceAll("-", "")}-${String(id).padStart(5, "0")}`,
        fecha_creacion: formatoSql(fecha),
        nombre_cliente: CLIENTES[entero(0, CLIENTES.length - 1)],
        metodo_pago: azar() < 0.6 ? "efectivo" : "transferencia",
        estado, subtotal, costo_envio: COSTO_ENVIO, total: subtotal + COSTO_ENVIO, items,
      });
      id += 1;
    }
  }
  return lista.sort((a, b) => b.fecha_creacion.localeCompare(a.fecha_creacion) || b.id_pedido - a.id_pedido);
}

const redondear = (n) => Math.round(n * 100) / 100;

export async function obtenerReporte(filtros) {
  pedidos ??= generar();
  const hoy = formatearDia(new Date());
  const desde = filtros.desde || `${hoy.slice(0, 8)}01`;
  const hasta = filtros.hasta || hoy;
  const metodo = filtros.metodo_pago || "todos";
  const estado = filtros.estado || "todos";

  const delPeriodo = pedidos.filter((p) => {
    const dia = p.fecha_creacion.slice(0, 10);
    return dia >= desde && dia <= hasta && (metodo === "todos" || p.metodo_pago === metodo);
  });
  const entregados = delPeriodo.filter((p) => p.estado === "entregado");
  const cancelados = delPeriodo.filter((p) => p.estado === "cancelado");

  const ventas = entregados.reduce((s, p) => s + p.total, 0);
  let platillos = 0;
  let extras = 0;
  const porPlatillo = new Map();
  for (const p of entregados) {
    for (const item of p.items) {
      const extrasUnit = item.extras.reduce((s, e) => s + e.precio, 0);
      platillos += item.cantidad * item.precio_unitario;
      extras += item.cantidad * extrasUnit;
      const acumulado = porPlatillo.get(item.nombre) ?? { nombre: item.nombre, cantidad: 0, ingreso: 0 };
      acumulado.cantidad += item.cantidad;
      acumulado.ingreso += item.cantidad * (item.precio_unitario + extrasUnit);
      porPlatillo.set(item.nombre, acumulado);
    }
  }

  const porDia = new Map();
  for (const p of entregados) {
    const dia = p.fecha_creacion.slice(0, 10);
    const actual = porDia.get(dia) ?? { fecha: dia, ventas: 0, pedidos: 0 };
    actual.ventas += p.total;
    actual.pedidos += 1;
    porDia.set(dia, actual);
  }

  const cerrados = entregados.length + cancelados.length;
  return {
    hoy,
    filtros: { desde, hasta, metodo_pago: metodo, estado },
    usuario: { id_usuario: 1, nombre: "Administrador Demo", rol: "administrador" },
    kpis: {
      ventas_totales: redondear(ventas),
      pedidos_completados: entregados.length,
      ticket_promedio: entregados.length ? redondear(ventas / entregados.length) : 0,
      ingresos_platillos: redondear(platillos),
      ingresos_extras: redondear(extras),
      ingresos_envio: redondear(entregados.length * COSTO_ENVIO),
      cancelaciones: cancelados.length,
      monto_cancelado: redondear(cancelados.reduce((s, p) => s + p.total, 0)),
      porcentaje_cancelacion: cerrados ? Math.round((cancelados.length * 1000) / cerrados) / 10 : 0,
    },
    ventas_por_dia: [...porDia.values()]
      .sort((a, b) => a.fecha.localeCompare(b.fecha))
      .map((d) => ({ ...d, ventas: redondear(d.ventas) })),
    top_platillos: [...porPlatillo.values()]
      .sort((a, b) => b.cantidad - a.cantidad || b.ingreso - a.ingreso)
      .slice(0, 5)
      .map((p, i) => ({ id_platillo: i + 1, ...p, ingreso: redondear(p.ingreso) })),
    ventas: delPeriodo
      .filter((p) => estado === "todos" || p.estado === estado)
      .map(({ items, subtotal, costo_envio, ...fila }) => fila),
    ventas_truncadas: false,
  };
}

export async function obtenerDetalle(idPedido) {
  pedidos ??= generar();
  const pedido = pedidos.find((p) => p.id_pedido === idPedido);
  if (!pedido) throw new ErrorApi("Pedido no encontrado", 404);
  return structuredClone(pedido);
}
