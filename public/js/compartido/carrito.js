import { guardarStorage, leerStorage } from './storage.js';
import {
  apiFetch,
  cerrarSesion,
  getPagesBase,
  getToken,
  getUsuarioActual,
  guardarDestinoPostLogin,
} from './auth.js';
import { obtenerEstadoTienda } from './horario-banner.js';

export const CLAVE_CARRITO = 'carrito';
export const CANTIDAD_MIN = 1;
export const CANTIDAD_MAX = 20;

const CONFIG_ENVIO_DEFAULT = {
  costo_envio_fijo: 35.0,
  tiempo_estimado_minutos: 67,
};

function normalizarExtra(extra) {
  if (!extra || typeof extra !== 'object') return null;
  const idExtra = Number(extra.id_extra);
  if (!Number.isInteger(idExtra) || idExtra <= 0) return null;

  return {
    id_extra: idExtra,
    nombre: String(extra.nombre || '').trim(),
    precio: Number(extra.precio ?? extra.precio_adicional ?? 0) || 0,
  };
}

function normalizarItem(item) {
  if (!item || typeof item !== 'object') return null;
  const idPlatillo = Number(item.id_platillo);
  if (!Number.isInteger(idPlatillo) || idPlatillo <= 0) return null;

  const cantidadCruda = Number(item.cantidad);
  const cantidad = Number.isFinite(cantidadCruda)
    ? Math.min(CANTIDAD_MAX, Math.max(CANTIDAD_MIN, Math.trunc(cantidadCruda)))
    : CANTIDAD_MIN;

  const extrasMap = new Map();
  if (Array.isArray(item.extras)) {
    item.extras.forEach((raw) => {
      const ex = normalizarExtra(raw);
      if (ex && !extrasMap.has(ex.id_extra)) {
        extrasMap.set(ex.id_extra, ex);
      }
    });
  }

  const extras = Array.from(extrasMap.values()).sort(
    (a, b) => a.id_extra - b.id_extra
  );

  return {
    id_platillo: idPlatillo,
    nombre: String(item.nombre || '').trim(),
    precio: Number(item.precio) || 0,
    imagen_url: String(item.imagen_url || '').trim(),
    cantidad,
    notas_cocina: String(item.notas_cocina || '').trim().slice(0, 150),
    extras,
  };
}

function claveComparacionItem(item) {
  const extrasIds = item.extras.map((ex) => ex.id_extra).join(',');
  return `${item.id_platillo}|${extrasIds}|${item.notas_cocina}`;
}

export function leerCarrito() {
  const datos = leerStorage(CLAVE_CARRITO, []);
  if (!Array.isArray(datos)) return [];
  return datos.map(normalizarItem).filter(Boolean);
}

export function guardarCarrito(items) {
  const limpios = Array.isArray(items)
    ? items.map(normalizarItem).filter(Boolean)
    : [];
  guardarStorage(CLAVE_CARRITO, limpios);
  actualizarBadgeCarrito(limpios);
  return limpios;
}

export function agregarItemCarrito(nuevoItem) {
  const itemNormalizado = normalizarItem(nuevoItem);
  if (!itemNormalizado) {
    return { items: leerCarrito(), limitado: false };
  }

  const items = leerCarrito();
  const claveNueva = claveComparacionItem(itemNormalizado);
  const indiceExistente = items.findIndex(
    (item) => claveComparacionItem(item) === claveNueva
  );

  let limitado = false;

  if (indiceExistente >= 0) {
    const suma = items[indiceExistente].cantidad + itemNormalizado.cantidad;
    if (suma > CANTIDAD_MAX) {
      items[indiceExistente].cantidad = CANTIDAD_MAX;
      limitado = true;
    } else {
      items[indiceExistente].cantidad = suma;
    }
    items[indiceExistente].nombre = itemNormalizado.nombre;
    items[indiceExistente].precio = itemNormalizado.precio;
    items[indiceExistente].imagen_url = itemNormalizado.imagen_url;
    items[indiceExistente].extras = itemNormalizado.extras;
  } else {
    items.push(itemNormalizado);
  }

  return {
    items: guardarCarrito(items),
    limitado,
  };
}

export function actualizarCantidadItem(indice, cantidad) {
  const items = leerCarrito();
  if (indice < 0 || indice >= items.length) return items;

  const nuevaCantidad = Math.min(
    CANTIDAD_MAX,
    Math.max(CANTIDAD_MIN, Math.trunc(Number(cantidad) || CANTIDAD_MIN))
  );
  items[indice].cantidad = nuevaCantidad;
  return guardarCarrito(items);
}

export function eliminarItemCarrito(indice) {
  const items = leerCarrito();
  if (indice < 0 || indice >= items.length) return items;
  items.splice(indice, 1);
  return guardarCarrito(items);
}

export function vaciarCarrito() {
  localStorage.removeItem(CLAVE_CARRITO);
  actualizarBadgeCarrito([]);
  return [];
}

export function contarArticulosCarrito(items = leerCarrito()) {
  return items.reduce((total, item) => total + (Number(item.cantidad) || 0), 0);
}

export function calcularPrecioUnitarioItem(item) {
  const precioBase = Number(item?.precio) || 0;
  const sumaExtras = Array.isArray(item?.extras)
    ? item.extras.reduce((acc, ex) => acc + (Number(ex.precio) || 0), 0)
    : 0;
  return Math.round((precioBase + sumaExtras) * 100) / 100;
}

export function calcularSubtotalItem(item) {
  const unitario = calcularPrecioUnitarioItem(item);
  const cantidad = Number(item?.cantidad) || 0;
  return Math.round(unitario * cantidad * 100) / 100;
}

export function calcularSubtotalCarrito(items = leerCarrito()) {
  const suma = items.reduce((acc, item) => acc + calcularSubtotalItem(item), 0);
  return Math.round(suma * 100) / 100;
}

export function formatearMoneda(valor) {
  const numero = Number(valor) || 0;
  return `$${numero.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export async function obtenerConfiguracionEnvio() {
  try {
    const res = await obtenerEstadoTienda();
    const hoy = res?.estado_hoy;
    const cfg = res?.configuracion;
    return {
      costo_envio_fijo: Number(
        hoy?.costo_envio_fijo ?? cfg?.costo_envio_fijo ?? CONFIG_ENVIO_DEFAULT.costo_envio_fijo
      ),
      tiempo_estimado_minutos: Number(
        hoy?.tiempo_estimado_minutos ??
          cfg?.tiempo_estimado_minutos ??
          CONFIG_ENVIO_DEFAULT.tiempo_estimado_minutos
      ),
    };
  } catch {
    return { ...CONFIG_ENVIO_DEFAULT };
  }
}

export function actualizarBadgeCarrito(items = leerCarrito()) {
  const cantidad = contarArticulosCarrito(items);
  document.querySelectorAll('.encabezado__carrito-cantidad').forEach((badge) => {
    badge.textContent = String(cantidad);
  });
  document.querySelectorAll('.encabezado__carrito').forEach((boton) => {
    boton.setAttribute(
      'aria-label',
      `Mi pedido, ${cantidad} ${cantidad === 1 ? 'producto' : 'productos'}`
    );
  });
  return cantidad;
}

export function actualizarEnlaceSesionHeader() {
  const enlace = document.querySelector('.encabezado__pedido');
  if (!enlace) return;

  const token = getToken();
  const usuario = getUsuarioActual();
  const pagesBase = getPagesBase();

  if (token && usuario) {
    if (usuario.rol === 'cliente') {
      enlace.href = `${pagesBase}/perfil.html`;
      enlace.textContent = usuario.nombre_completo?.split(' ')[0] || 'Mi perfil';
      enlace.setAttribute('aria-label', 'Ir a mi perfil y pedidos');
      return;
    }

    const destinosOperacion = {
      administrador: 'admin-resumen-ventas.html',
      cocinero: 'admin-cocina.html',
      repartidor: 'admin-repartidor.html',
    };
    const destino = destinosOperacion[usuario.rol] || 'menu.html';
    enlace.href = `${pagesBase}/${destino}`;
    enlace.textContent = 'Panel';
    enlace.setAttribute('aria-label', 'Ir al panel operativo');
    return;
  }

  enlace.href = `${pagesBase}/login.html`;
  enlace.textContent = 'Entrar';
  enlace.setAttribute('aria-label', 'Iniciar sesión o registrarse');
}

export async function navegarACheckoutConSesion(Swal) {
  const items = leerCarrito();
  if (items.length === 0) {
    await Swal.fire({
      icon: 'info',
      title: 'Carrito vacío',
      text: 'Agrega al menos un platillo del menú antes de ir al checkout.',
      confirmButtonColor: '#fbbf24',
    });
    return;
  }

  const cantidadInvalida = items.some(
    (item) => item.cantidad < CANTIDAD_MIN || item.cantidad > CANTIDAD_MAX
  );
  if (cantidadInvalida) {
    await Swal.fire({
      icon: 'warning',
      title: 'Cantidad inválida',
      text: `Cada platillo debe tener entre ${CANTIDAD_MIN} y ${CANTIDAD_MAX} unidades.`,
      confirmButtonColor: '#fbbf24',
    });
    return;
  }

  const pagesBase = getPagesBase();
  const pedirLogin = async (titulo, texto) => {
    const confirmacion = await Swal.fire({
      icon: 'info',
      title: titulo,
      text: texto,
      showCancelButton: true,
      confirmButtonText: 'Iniciar sesión',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#fbbf24',
    });
    if (confirmacion.isConfirmed) {
      guardarDestinoPostLogin('checkout.html');
      window.location.href = `${pagesBase}/login.html?next=checkout.html`;
    }
  };

  const token = getToken();
  const usuario = getUsuarioActual();
  if (!token || !usuario) {
    await pedirLogin(
      'Inicia sesión para continuar',
      'Necesitas una sesión activa de cliente para ir al checkout.'
    );
    return;
  }

  try {
    const res = await apiFetch('auth.php?action=me');
    if (!res?.usuario) {
      cerrarSesion(false);
      await pedirLogin(
        'Inicia sesión para continuar',
        'Tu sesión no pudo verificarse. Inicia sesión nuevamente para continuar.'
      );
      return;
    }

    if (res.usuario.rol !== 'cliente') {
      await Swal.fire({
        icon: 'warning',
        title: 'Acceso solo para clientes',
        text: 'Solo una cuenta con rol cliente puede confirmar pedidos a domicilio.',
        confirmButtonColor: '#fbbf24',
      });
      return;
    }

    window.location.href = `${pagesBase}/checkout.html`;
  } catch {
    cerrarSesion(false);
    await pedirLogin(
      'Sesión expirada o no válida',
      'Inicia sesión nuevamente con tu cuenta de cliente para continuar al checkout.'
    );
  }
}
