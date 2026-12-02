import Swal from '../../vendor/sweetalert2.esm.all.js';
import { inicializarNavegacion } from '../compartido/navegacion.js';
import { resolverRutaImagen } from '../compartido/rutas.js';
import { iniciarBannerHorario } from '../compartido/horario-banner.js';
import { getToken, getUsuarioActual } from '../compartido/auth.js';
import {
  CANTIDAD_MAX,
  CANTIDAD_MIN,
  actualizarBadgeCarrito,
  actualizarCantidadItem,
  actualizarEnlaceSesionHeader,
  calcularPrecioUnitarioItem,
  calcularSubtotalCarrito,
  calcularSubtotalItem,
  eliminarItemCarrito,
  formatearMoneda,
  leerCarrito,
  navegarACheckoutConSesion,
  obtenerConfiguracionEnvio,
  vaciarCarrito,
} from '../compartido/carrito.js';

const usuarioActual = getUsuarioActual();
if (
  getToken() &&
  usuarioActual &&
  usuarioActual.rol &&
  usuarioActual.rol !== 'cliente'
) {
  const rutasOperacion = {
    administrador: 'admin-resumen-ventas.html',
    cocinero: 'admin-cocina.html',
    repartidor: 'admin-repartidor.html',
  };
  window.location.href = rutasOperacion[usuarioActual.rol] || 'menu.html';
}

inicializarNavegacion();
actualizarEnlaceSesionHeader();
iniciarBannerHorario();

let configEnvio = {
  costo_envio_fijo: 35.0,
  tiempo_estimado_minutos: 67,
};

async function confirmarEliminacionItem(indice, nombre) {
  const res = await Swal.fire({
    icon: 'question',
    title: '¿Quitar platillo?',
    text: `¿Deseas retirar «${nombre}» de tu carrito?`,
    showCancelButton: true,
    confirmButtonText: 'Sí, quitar',
    cancelButtonText: 'Conservar',
    confirmButtonColor: '#dc2626',
  });
  if (res.isConfirmed) {
    eliminarItemCarrito(indice);
    renderizarCarrito();
  } else {
    renderizarCarrito();
  }
}

function renderizarResumen(items) {
  const subtotal = calcularSubtotalCarrito(items);
  const envio = items.length > 0 ? configEnvio.costo_envio_fijo : 0;
  const total = Math.round((subtotal + envio) * 100) / 100;

  document.getElementById('carrito-subtotal').textContent =
    formatearMoneda(subtotal);
  document.getElementById('carrito-envio').textContent = formatearMoneda(envio);
  document.getElementById('carrito-tiempo').textContent =
    `${configEnvio.tiempo_estimado_minutos} min aprox.`;
  document.getElementById('carrito-total').textContent = formatearMoneda(total);
}

function renderizarCarrito() {
  const items = leerCarrito();
  actualizarBadgeCarrito(items);

  const vacioEl = document.getElementById('carrito-vacio');
  const contenidoEl = document.getElementById('carrito-contenido');
  const listaEl = document.getElementById('carrito-lista');
  if (!vacioEl || !contenidoEl || !listaEl) return;

  if (items.length === 0) {
    vacioEl.hidden = false;
    contenidoEl.hidden = true;
    listaEl.replaceChildren();
    renderizarResumen([]);
    return;
  }

  vacioEl.hidden = true;
  contenidoEl.hidden = false;
  listaEl.replaceChildren();

  items.forEach((item, indice) => {
    const tarjeta = document.createElement('article');
    tarjeta.className = 'carrito-item';

    const media = document.createElement('div');
    media.className = 'carrito-item__media';
    const img = document.createElement('img');
    img.className = 'carrito-item__imagen';
    img.src = resolverRutaImagen(item.imagen_url);
    img.alt = item.nombre;
    img.width = 320;
    img.height = 200;
    img.loading = 'lazy';
    media.append(img);

    const info = document.createElement('div');
    info.className = 'carrito-item__info';

    const titulo = document.createElement('h2');
    titulo.className = 'carrito-item__nombre';
    titulo.textContent = item.nombre;
    info.append(titulo);

    const precioUnit = document.createElement('p');
    precioUnit.className = 'carrito-item__unitario';
    precioUnit.textContent = `${formatearMoneda(calcularPrecioUnitarioItem(item))} c/u`;
    info.append(precioUnit);

    if (item.extras.length > 0) {
      const extrasWrap = document.createElement('div');
      extrasWrap.className = 'carrito-item__extras';
      item.extras.forEach((ex) => {
        const chip = document.createElement('span');
        chip.className = 'carrito-item__extra';
        chip.textContent =
          Number(ex.precio) > 0
            ? `${ex.nombre} (+${formatearMoneda(ex.precio)})`
            : ex.nombre;
        extrasWrap.append(chip);
      });
      info.append(extrasWrap);
    }

    if (item.notas_cocina) {
      const notas = document.createElement('p');
      notas.className = 'carrito-item__notas';
      notas.textContent = `Notas para cocina: ${item.notas_cocina}`;
      info.append(notas);
    }

    const controles = document.createElement('div');
    controles.className = 'carrito-item__controles';

    const selectorCant = document.createElement('div');
    selectorCant.className = 'carrito-item__cantidad';

    const btnMenos = document.createElement('button');
    btnMenos.type = 'button';
    btnMenos.className = 'carrito-item__qty-btn';
    btnMenos.textContent = '−';
    btnMenos.setAttribute('aria-label', `Disminuir cantidad de ${item.nombre}`);
    btnMenos.addEventListener('click', () => {
      if (item.cantidad <= CANTIDAD_MIN) {
        confirmarEliminacionItem(indice, item.nombre);
        return;
      }
      actualizarCantidadItem(indice, item.cantidad - 1);
      renderizarCarrito();
    });

    const inputCant = document.createElement('input');
    inputCant.type = 'number';
    inputCant.className = 'carrito-item__qty-input';
    inputCant.min = String(CANTIDAD_MIN);
    inputCant.max = String(CANTIDAD_MAX);
    inputCant.value = String(item.cantidad);
    inputCant.setAttribute('aria-label', `Cantidad de ${item.nombre}`);
    inputCant.addEventListener('change', () => {
      const valor = Math.trunc(Number(inputCant.value));
      if (!Number.isFinite(valor) || valor < CANTIDAD_MIN) {
        confirmarEliminacionItem(indice, item.nombre);
        return;
      }
      actualizarCantidadItem(indice, Math.min(CANTIDAD_MAX, valor));
      renderizarCarrito();
    });

    const btnMas = document.createElement('button');
    btnMas.type = 'button';
    btnMas.className = 'carrito-item__qty-btn';
    btnMas.textContent = '+';
    btnMas.disabled = item.cantidad >= CANTIDAD_MAX;
    btnMas.setAttribute('aria-label', `Aumentar cantidad de ${item.nombre}`);
    btnMas.addEventListener('click', () => {
      actualizarCantidadItem(indice, item.cantidad + 1);
      renderizarCarrito();
    });

    selectorCant.append(btnMenos, inputCant, btnMas);

    const subtotalEl = document.createElement('p');
    subtotalEl.className = 'carrito-item__subtotal';
    subtotalEl.textContent = formatearMoneda(calcularSubtotalItem(item));

    const btnEliminar = document.createElement('button');
    btnEliminar.type = 'button';
    btnEliminar.className = 'carrito-item__eliminar';
    btnEliminar.textContent = 'Eliminar';
    btnEliminar.addEventListener('click', () =>
      confirmarEliminacionItem(indice, item.nombre)
    );

    controles.append(selectorCant, subtotalEl, btnEliminar);
    tarjeta.append(media, info, controles);
    listaEl.append(tarjeta);
  });

  renderizarResumen(items);
}

document
  .getElementById('btn-vaciar-carrito')
  ?.addEventListener('click', async () => {
    const items = leerCarrito();
    if (items.length === 0) return;

    const confirmacion = await Swal.fire({
      icon: 'warning',
      title: '¿Vaciar carrito?',
      text: 'Se eliminarán todos los platillos agregados a tu pedido actual.',
      showCancelButton: true,
      confirmButtonText: 'Sí, vaciar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc2626',
    });

    if (confirmacion.isConfirmed) {
      vaciarCarrito();
      renderizarCarrito();
    }
  });

document
  .getElementById('btn-proceder-checkout')
  ?.addEventListener('click', () => navegarACheckoutConSesion(Swal));

async function inicializarCarrito() {
  renderizarCarrito();
  configEnvio = await obtenerConfiguracionEnvio();
  renderizarResumen(leerCarrito());
}

inicializarCarrito();
