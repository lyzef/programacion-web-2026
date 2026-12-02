/**
 * Datos de ejemplo para revisar la pantalla sin sesión ni base de datos.
 * Se activa solo con ?demo=<estado>[&rol=administrador], por ejemplo:
 *   seguimiento-pedido.html?demo=preparando
 *   seguimiento-pedido.html?demo=en_camino&rol=administrador
 * Se puede borrar este archivo junto con sus 3 usos en api.js.
 */

const ESTADOS = ["pendiente", "preparando", "en_camino", "entregado", "cancelado"];
const MINUTOS_ETA = 67;

let estadoDemo = null;

function parametros() {
  return new URLSearchParams(window.location.search);
}

export function modoDemo() {
  return ESTADOS.includes(parametros().get("demo") ?? "");
}

function formato(fecha) {
  const dos = (n) => String(n).padStart(2, "0");
  return (
    `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())} ` +
    `${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}`
  );
}

function construir() {
  if (!estadoDemo) {
    estadoDemo = {
      estado: parametros().get("demo"),
      motivo: "Pedido duplicado por el cliente.",
    };
  }
  const { estado } = estadoDemo;
  const admin = parametros().get("rol") === "administrador";
  const ahora = new Date();
  const creacion = new Date(ahora.getTime() - 35 * 60000);
  const eta = new Date(creacion.getTime() + MINUTOS_ETA * 60000);

  // Cuántas fases alcanzó antes de terminar (cancelado se queda en "preparando").
  const alcanzadas = estado === "cancelado" ? 1 : ESTADOS.indexOf(estado);
  const historial = [];
  for (let i = 0; i <= alcanzadas; i += 1) {
    historial.push({
      estado_anterior: i === 0 ? null : ESTADOS[i - 1],
      estado_nuevo: ESTADOS[i],
      observacion: i === 0 ? "Pedido registrado en Checkout" : null,
      fecha_cambio: formato(new Date(creacion.getTime() + i * 9 * 60000)),
      ...(admin ? { responsable: "Personal Carlos JR" } : {}),
    });
  }
  if (estado === "cancelado") {
    historial.push({
      estado_anterior: "preparando",
      estado_nuevo: "cancelado",
      observacion: estadoDemo.motivo,
      fecha_cambio: formato(new Date(creacion.getTime() + 20 * 60000)),
      ...(admin ? { responsable: "Administrador" } : {}),
    });
  }

  return {
    ahora: formato(ahora),
    usuario: {
      id_usuario: 1,
      nombre: admin ? "Administrador" : "Cliente Demo",
      rol: admin ? "administrador" : "cliente",
    },
    puede_cancelar: admin && !["entregado", "cancelado"].includes(estado),
    pedido: {
      id_pedido: 1,
      folio: `CJR-${formato(creacion).slice(0, 10).replaceAll("-", "")}-00001`,
      estado,
      motivo_cancelacion: estado === "cancelado" ? estadoDemo.motivo : null,
      nombre_cliente: "Cliente Demo",
      direccion_entrega_texto: "Calle Revolución 123, Col. Centro, La Paz, B.C.S.",
      referencias_entrega: "Portón negro, junto a la tienda de abarrotes",
      telefono_contacto: "6121234567",
      notas_entrega: "Tocar el timbre dos veces",
      metodo_pago: "efectivo",
      subtotal: 320,
      costo_envio: 35,
      total: 355,
      fecha_creacion: formato(creacion),
      fecha_entrega_estimada: formato(eta),
      fecha_actualizacion: formato(ahora),
      items: [
        {
          nombre: "Doblecarne",
          cantidad: 2,
          precio_unitario: 129,
          notas_cocina: "Sin cebolla",
          extras: [{ nombre: "Tocino extra", precio: 15 }],
        },
        {
          nombre: "Limonada Fresca",
          cantidad: 1,
          precio_unitario: 32,
          notas_cocina: null,
          extras: [],
        },
      ],
      historial,
    },
  };
}

export async function obtenerDemo() {
  return construir();
}

export async function cancelarDemo(motivo) {
  estadoDemo = { estado: "cancelado", motivo };
  return construir();
}
