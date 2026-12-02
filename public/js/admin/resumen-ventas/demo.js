import { formatearFechaSql } from "./formato.js";

// Modo demostración: genera ventas ficticias (siempre las mismas) y las agrega
// con la misma lógica y forma de respuesta que api/resumen-ventas.php.
const DIA = 86400000;
const ENVIO = 35;

const CATALOGO = [
  { id: 1, nombre: "Hamburguesa Clásica", precio: 95, imagen_url: "assets/images/menu/clasica-con-papas.jpg" },
  { id: 2, nombre: "Combo Familiar", precio: 349, imagen_url: "assets/images/menu/combo-familiar.png" },
  { id: 3, nombre: "Limonada fresca", precio: 35, imagen_url: "assets/images/menu/limonada_fresca.jpg" },
  { id: 4, nombre: "Papas Carlos JR", precio: 55, imagen_url: "assets/images/menu/papas-480w.webp" },
  { id: 5, nombre: "Agua de jamaica", precio: 35, imagen_url: "assets/images/menu/bebida_jamaica.jpg" },
  { id: 6, nombre: "Hamburguesa Doble", precio: 135, imagen_url: "assets/images/menu/clasico-con-papas-2.jpg" },
];
const CLIENTES = ["Sofía Torres", "Diego Ramírez", "Elena Cota", "Jorge Salazar", "Ana García", "Luis Hernández", "Paola Medina", "Carlos Martínez"];

function generador(semilla) {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let ventas = null;

function inicioDelDia(ms) {
  const f = new Date(ms);
  return new Date(f.getFullYear(), f.getMonth(), f.getDate()).getTime();
}

function generar() {
  const azar = generador(2026);
  const hoy = inicioDelDia(Date.now());
  const lista = [];
  let id = 1000;
  for (let atras = 40; atras >= 0; atras--) {
    const dia = hoy - atras * DIA;
    const fin = new Date(dia).getDay();
    const cuantos = 5 + Math.floor(azar() * 6) + (fin === 5 || fin === 6 ? 4 : 0);
    for (let n = 0; n < cuantos; n++) {
      const lineas = [];
      const piezas = 1 + Math.floor(azar() * 3);
      for (let k = 0; k < piezas; k++) {
        const producto = CATALOGO[Math.floor(azar() ** 1.6 * CATALOGO.length)];
        const cantidad = 1 + Math.floor(azar() * 2);
        const extra = azar() < 0.25 ? 15 : 0;
        lineas.push({ producto, cantidad, extra });
      }
      const subtotal = lineas.reduce((s, l) => s + l.cantidad * (l.producto.precio + l.extra), 0);
      const hora = 12 + Math.floor(azar() * 10);
      const minuto = Math.floor(azar() * 60);
      const creado = dia + hora * 3600000 + minuto * 60000;
      id += 1;
      lista.push({
        id_pedido: id,
        folio: `CJR-${formatearFechaSql(creado).slice(0, 10).replaceAll("-", "")}-${String(id - 999).padStart(5, "0")}`,
        nombre_cliente: CLIENTES[Math.floor(azar() * CLIENTES.length)],
        metodo_pago: azar() < 0.55 ? "efectivo" : "transferencia",
        estado: azar() < 0.08 ? "cancelado" : "entregado",
        creado,
        subtotal,
        total: subtotal + ENVIO,
        lineas,
      });
    }
  }
  return lista;
}

function rango(periodo) {
  const hoy = inicioDelDia(Date.now());
  const f = new Date(hoy);
  const desde =
    periodo === "7dias" ? hoy - 6 * DIA : periodo === "mes" ? new Date(f.getFullYear(), f.getMonth(), 1).getTime() : hoy;
  return { desde, hasta: hoy + DIA, hoy };
}

const dia = (ms) => formatearFechaSql(ms).slice(0, 10);

export async function obtenerResumen(periodo) {
  ventas ??= generar();
  const { desde, hasta, hoy } = rango(periodo);
  const enPeriodo = ventas.filter((v) => v.creado >= desde && v.creado < hasta);
  const entregadas = enPeriodo.filter((v) => v.estado === "entregado");

  const suma = (lista, campo) => lista.reduce((s, v) => s + v[campo], 0);
  const metodo = (m) => {
    const l = entregadas.filter((v) => v.metodo_pago === m);
    return { ingresos: suma(l, "total"), pedidos: l.length };
  };
  const total = suma(entregadas, "total");

  let puntos = [];
  if (periodo === "hoy") {
    const horas = entregadas.map((v) => new Date(v.creado).getHours());
    const inicio = Math.min(12, ...horas);
    const fin = Math.max(22, ...horas);
    for (let h = inicio; h <= fin; h++) {
      const l = entregadas.filter((v) => new Date(v.creado).getHours() === h);
      puntos.push({ clave: `${String(h).padStart(2, "0")}:00`, ingresos: suma(l, "total"), pedidos: l.length });
    }
  } else {
    for (let d = desde; d <= hoy; d += DIA) {
      const clave = dia(d);
      const l = entregadas.filter((v) => dia(v.creado) === clave);
      puntos.push({ clave, ingresos: suma(l, "total"), pedidos: l.length });
    }
  }

  const acumulado = new Map();
  for (const v of entregadas) {
    for (const l of v.lineas) {
      const actual = acumulado.get(l.producto.id) ?? { ...l.producto, id_platillo: l.producto.id, unidades: 0, ingreso: 0 };
      actual.unidades += l.cantidad;
      actual.ingreso += l.cantidad * (l.producto.precio + l.extra);
      acumulado.set(l.producto.id, actual);
    }
  }
  const top = [...acumulado.values()]
    .sort((a, b) => b.unidades - a.unidades || b.ingreso - a.ingreso)
    .slice(0, 5)
    .map(({ id_platillo, nombre, imagen_url, unidades, ingreso }) => ({ id_platillo, nombre, imagen_url, unidades, ingreso }));

  const recientes = [...entregadas]
    .sort((a, b) => b.creado - a.creado)
    .slice(0, 8)
    .map((v) => ({
      id_pedido: v.id_pedido,
      folio: v.folio,
      nombre_cliente: v.nombre_cliente,
      metodo_pago: v.metodo_pago,
      total: v.total,
      fecha_creacion: formatearFechaSql(v.creado),
    }));

  const rol = "administrador";
  return {
    periodo,
    desde: dia(desde),
    hasta: dia(hoy),
    ahora: formatearFechaSql(Date.now()),
    usuario: { id_usuario: 0, nombre: "Administrador", rol },
    kpis: {
      ingresos_totales: total,
      subtotal_productos: suma(entregadas, "subtotal"),
      costo_envio_total: entregadas.length * ENVIO,
      pedidos_completados: entregadas.length,
      ticket_promedio: entregadas.length ? total / entregadas.length : 0,
      efectivo: metodo("efectivo"),
      transferencia: metodo("transferencia"),
      cancelaciones: enPeriodo.filter((v) => v.estado === "cancelado").length,
    },
    tendencia: { granularidad: periodo === "hoy" ? "hora" : "dia", puntos },
    top_platillos: top,
    recientes,
  };
}
