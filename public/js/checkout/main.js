import Swal from '../../vendor/sweetalert2.esm.all.js';
import { apiFetch, protegerRuta } from '../compartido/auth.js';
import { iniciarBannerHorario } from '../compartido/horario-banner.js';
import { resolverRutaImagen } from '../compartido/rutas.js';
import {
  CANTIDAD_MAX,
  CANTIDAD_MIN,
  calcularSubtotalCarrito,
  calcularSubtotalItem,
  formatearMoneda,
  leerCarrito,
  obtenerConfiguracionEnvio,
  vaciarCarrito,
} from '../compartido/carrito.js';

let configEnvio = {
  costo_envio_fijo: 35.0,
  tiempo_estimado_minutos: 67,
};

const CLAVE_IDEMPOTENCIA_STORAGE = 'cjr_checkout_idempotency_key';
let claveIdempotencia = sessionStorage.getItem(CLAVE_IDEMPOTENCIA_STORAGE);

function crearClaveIdempotencia() {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

function obtenerClaveIdempotencia() {
  if (!claveIdempotencia) {
    claveIdempotencia = crearClaveIdempotencia();
    sessionStorage.setItem(CLAVE_IDEMPOTENCIA_STORAGE, claveIdempotencia);
  }
  return claveIdempotencia;
}

function actualizarContador(inputId, contadorId, max) {
  const input = document.getElementById(inputId);
  const contador = document.getElementById(contadorId);
  if (!input || !contador) return;
  contador.textContent = `${input.value.length} / ${max}`;
}

function mostrarErrorCampo(inputId, errorId, mensaje) {
  const input = document.getElementById(inputId);
  const errorEl = document.getElementById(errorId);
  if (input) input.classList.toggle('is-invalid', Boolean(mensaje));
  if (errorEl) {
    errorEl.textContent = mensaje || '';
    errorEl.hidden = !mensaje;
  }
}

function actualizarInfoMetodoPago(metodo) {
  const infoEl = document.getElementById('checkout-pago-info');
  if (!infoEl) return;

  if (metodo === 'transferencia') {
    infoEl.innerHTML = `
      <strong>Instrucciones para Transferencia (SPEI):</strong><br />
      Banco: <strong>BBVA México</strong> · Beneficiario: <strong>Carlos JR Dark Kitchen S.A.</strong><br />
      CLABE: <strong>0120 4000 1234 5678 90</strong><br />
      Usa tu <strong>folio de pedido</strong> como concepto de pago al transferir y ten tu comprobante listo al recibir.
    `;
    return;
  }

  infoEl.innerHTML = `
    <strong>Pago en efectivo contra entrega:</strong><br />
    Pagarás directamente al repartidor al recibir tu pedido en la puerta de tu domicilio. Si requieres cambio de un billete grande, indícalo en las notas para el repartidor.
  `;
}

function renderizarResumenCheckout(items) {
  const listaEl = document.getElementById('checkout-resumen-lista');
  if (!listaEl) return;

  listaEl.replaceChildren();
  items.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'checkout-resumen__item';

    const img = document.createElement('img');
    img.className = 'checkout-resumen__imagen';
    img.src = resolverRutaImagen(item.imagen_url);
    img.alt = item.nombre;
    img.width = 96;
    img.height = 60;
    img.loading = 'lazy';

    const info = document.createElement('div');
    const nombre = document.createElement('p');
    nombre.className = 'checkout-resumen__item-nombre';
    nombre.textContent = `${item.cantidad}x ${item.nombre}`;
    info.append(nombre);

    if (item.extras.length > 0) {
      const extras = document.createElement('p');
      extras.className = 'checkout-resumen__item-meta';
      extras.textContent = `Extras: ${item.extras.map((ex) => ex.nombre).join(', ')}`;
      info.append(extras);
    }

    if (item.notas_cocina) {
      const notas = document.createElement('p');
      notas.className = 'checkout-resumen__item-meta';
      notas.textContent = `Cocina: ${item.notas_cocina}`;
      info.append(notas);
    }

    const subtotalEl = document.createElement('span');
    subtotalEl.className = 'checkout-resumen__item-subtotal';
    subtotalEl.textContent = formatearMoneda(calcularSubtotalItem(item));

    li.append(img, info, subtotalEl);
    listaEl.append(li);
  });

  const subtotal = calcularSubtotalCarrito(items);
  const envio = configEnvio.costo_envio_fijo;
  const total = Math.round((subtotal + envio) * 100) / 100;

  document.getElementById('checkout-subtotal').textContent =
    formatearMoneda(subtotal);
  document.getElementById('checkout-envio').textContent = formatearMoneda(envio);
  document.getElementById('checkout-eta').textContent =
    `${configEnvio.tiempo_estimado_minutos} minutos aprox.`;
  document.getElementById('checkout-total').textContent = formatearMoneda(total);
}

function validarFormularioCheckout() {
  const dirInput = document.getElementById('chk-direccion');
  const refInput = document.getElementById('chk-referencias');
  const telInput = document.getElementById('chk-telefono');
  const notasInput = document.getElementById('chk-notas');
  const metodoInput = document.querySelector('input[name="metodo_pago"]:checked');

  const direccion = (dirInput?.value || '').trim();
  const referencias = (refInput?.value || '').trim();
  const telefono = (telInput?.value || '').replace(/\D/g, '');
  const notas = (notasInput?.value || '').trim();
  const metodoPago = metodoInput?.value || '';
  const camposPorRevisar = [];

  if (telInput && telInput.value !== telefono) {
    telInput.value = telefono;
  }

  let valido = true;

  if (direccion.length < 10 || direccion.length > 255) {
    mostrarErrorCampo(
      'chk-direccion',
      'chk-direccion-error',
      'Ingresa una dirección completa de entre 10 y 255 caracteres.'
    );
    camposPorRevisar.push('Dirección de entrega');
    valido = false;
  } else {
    mostrarErrorCampo('chk-direccion', 'chk-direccion-error', '');
  }

  if (referencias.length > 150) {
    mostrarErrorCampo(
      'chk-referencias',
      'chk-referencias-error',
      'Las referencias no pueden superar 150 caracteres.'
    );
    camposPorRevisar.push('Referencias de entrega');
    valido = false;
  } else {
    mostrarErrorCampo('chk-referencias', 'chk-referencias-error', '');
  }

  if (!/^[0-9]{10}$/.test(telefono)) {
    mostrarErrorCampo(
      'chk-telefono',
      'chk-telefono-error',
      'El teléfono debe tener exactamente 10 dígitos.'
    );
    camposPorRevisar.push('Teléfono de contacto');
    valido = false;
  } else {
    mostrarErrorCampo('chk-telefono', 'chk-telefono-error', '');
  }

  if (notas.length > 150) {
    mostrarErrorCampo(
      'chk-notas',
      'chk-notas-error',
      'Las notas no pueden superar 150 caracteres.'
    );
    camposPorRevisar.push('Notas para el repartidor');
    valido = false;
  } else {
    mostrarErrorCampo('chk-notas', 'chk-notas-error', '');
  }

  const pagoErr = document.getElementById('chk-pago-error');
  if (!['efectivo', 'transferencia'].includes(metodoPago)) {
    if (pagoErr) {
      pagoErr.textContent = 'Selecciona un método de pago.';
      pagoErr.hidden = false;
    }
    camposPorRevisar.push('Método de pago');
    valido = false;
  } else if (pagoErr) {
    pagoErr.hidden = true;
  }

  if (!valido) {
    return { datosEntrega: null, camposPorRevisar };
  }

  return {
    datosEntrega: {
      direccion_entrega_texto: direccion,
      referencias_entrega: referencias,
      telefono_contacto: telefono,
      notas_entrega: notas,
      metodo_pago: metodoPago,
    },
    camposPorRevisar,
  };
}

function mostrarConfirmacionLocal(pedido) {
  document.getElementById('form-checkout').hidden = true;
  const panel = document.getElementById('checkout-confirmado');
  panel.hidden = false;

  document.getElementById('confirm-folio').textContent = pedido.folio;
  document.getElementById('confirm-estado').textContent =
    pedido.estado.charAt(0).toUpperCase() + pedido.estado.slice(1);
  document.getElementById('confirm-eta').textContent =
    pedido.fecha_entrega_estimada || `${configEnvio.tiempo_estimado_minutos} min aprox.`;
  document.getElementById('confirm-direccion').textContent =
    pedido.direccion_entrega_texto;

  const refWrap = document.getElementById('confirm-referencias-wrap');
  if (pedido.referencias_entrega) {
    refWrap.hidden = false;
    document.getElementById('confirm-referencias').textContent =
      pedido.referencias_entrega;
  } else {
    refWrap.hidden = true;
  }

  document.getElementById('confirm-telefono').textContent =
    pedido.telefono_contacto;
  document.getElementById('confirm-metodo-pago').textContent =
    pedido.metodo_pago === 'transferencia' ? 'Transferencia SPEI' : 'Efectivo';

  const pagoDetalle = document.getElementById('confirm-pago-detalle');
  if (pedido.metodo_pago === 'transferencia') {
    pagoDetalle.innerHTML = `
      <strong>Datos bancarios para tu transferencia:</strong><br />
      BBVA México · CLABE <strong>0120 4000 1234 5678 90</strong><br />
      Concepto sugerido: <strong>${pedido.folio}</strong>
    `;
  } else {
    pagoDetalle.textContent = `Prepara ${formatearMoneda(pedido.total)} en efectivo para pagar al repartidor al recibir tu pedido.`;
  }

  const listaItems = document.getElementById('confirm-items');
  listaItems.replaceChildren();
  (pedido.items || []).forEach((item) => {
    const li = document.createElement('li');
    const desc = document.createElement('span');
    const extrasTexto = item.extras?.length
      ? ` (+ ${item.extras.map((ex) => ex.nombre).join(', ')})`
      : '';
    desc.textContent = `${item.cantidad}x ${item.nombre}${extrasTexto}`;

    const monto = document.createElement('strong');
    monto.textContent = formatearMoneda(item.subtotal_linea);
    li.append(desc, monto);
    listaItems.append(li);
  });

  document.getElementById('confirm-subtotal').textContent = formatearMoneda(
    pedido.subtotal
  );
  document.getElementById('confirm-envio').textContent = formatearMoneda(
    pedido.costo_envio
  );
  document.getElementById('confirm-total').textContent = formatearMoneda(
    pedido.total
  );
}

async function verificarSeguimientoDisponible() {
  try {
    const res = await fetch('seguimiento-pedido.html', { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

async function inicializarCheckout() {
  const usuario = await protegerRuta(['cliente'], { guardarDestino: true });
  if (!usuario) return;

  const mainEl = document.getElementById('checkout-main');
  if (mainEl) {
    mainEl.hidden = false;
  }

  const badgeUsuario = document.getElementById('checkout-usuario-nombre');
  if (badgeUsuario) {
    badgeUsuario.textContent = usuario.nombre_completo;
  }

  iniciarBannerHorario();

  const items = leerCarrito();
  const vacioEl = document.getElementById('checkout-vacio');
  const formEl = document.getElementById('form-checkout');

  if (items.length === 0) {
    vacioEl.hidden = false;
    formEl.hidden = true;
    return;
  }

  vacioEl.hidden = true;
  formEl.hidden = false;

  const [perfilRes, envioRes] = await Promise.all([
    apiFetch('perfil.php').catch(() => null),
    obtenerConfiguracionEnvio(),
  ]);
  configEnvio = envioRes;

  const dir = perfilRes?.direccion;
  const dirInput = document.getElementById('chk-direccion');
  const refInput = document.getElementById('chk-referencias');
  const telInput = document.getElementById('chk-telefono');
  const notasInput = document.getElementById('chk-notas');

  if (dirInput) dirInput.value = dir?.direccion_completa || '';
  if (refInput) refInput.value = dir?.referencias || '';
  if (telInput) {
    telInput.value = dir?.telefono_contacto || usuario.telefono || '';
  }

  actualizarContador('chk-direccion', 'chk-direccion-contador', 255);
  actualizarContador('chk-referencias', 'chk-referencias-contador', 150);
  actualizarContador('chk-notas', 'chk-notas-contador', 150);
  actualizarInfoMetodoPago('efectivo');
  renderizarResumenCheckout(items);

  dirInput?.addEventListener('input', () =>
    actualizarContador('chk-direccion', 'chk-direccion-contador', 255)
  );
  refInput?.addEventListener('input', () =>
    actualizarContador('chk-referencias', 'chk-referencias-contador', 150)
  );
  notasInput?.addEventListener('input', () =>
    actualizarContador('chk-notas', 'chk-notas-contador', 150)
  );
  telInput?.addEventListener('input', () => {
    telInput.value = telInput.value.replace(/\D/g, '').slice(0, 10);
  });

  document.querySelectorAll('input[name="metodo_pago"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        actualizarInfoMetodoPago(radio.value);
      }
    });
  });

  document
    .getElementById('btn-guardar-direccion')
    ?.addEventListener('click', async () => {
      const direccion = (dirInput?.value || '').trim();
      const referencias = (refInput?.value || '').trim();
      const telefono = (telInput?.value || '').replace(/\D/g, '');

      if (direccion.length < 10 || direccion.length > 255) {
        mostrarErrorCampo(
          'chk-direccion',
          'chk-direccion-error',
          'Ingresa una dirección de entre 10 y 255 caracteres para guardarla.'
        );
        return;
      }
      if (!/^[0-9]{10}$/.test(telefono)) {
        mostrarErrorCampo(
          'chk-telefono',
          'chk-telefono-error',
          'Ingresa un teléfono de 10 dígitos.'
        );
        return;
      }

      mostrarErrorCampo('chk-direccion', 'chk-direccion-error', '');
      mostrarErrorCampo('chk-telefono', 'chk-telefono-error', '');

      try {
        await apiFetch('perfil.php?action=direccion', {
          method: 'PUT',
          body: JSON.stringify({
            direccion_completa: direccion,
            referencias,
            telefono_contacto: telefono,
          }),
        });
        await Swal.fire({
          toast: true,
          position: 'top-end',
          icon: 'success',
          title: 'Dirección única guardada',
          showConfirmButton: false,
          timer: 1800,
        });
      } catch (err) {
        Swal.fire({
          icon: 'error',
          title: 'No se pudo guardar la dirección',
          text: err.message,
          confirmButtonColor: '#fbbf24',
        });
      }
    });

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertaEl = document.getElementById('checkout-alerta');
    if (alertaEl) {
      alertaEl.hidden = true;
      alertaEl.textContent = '';
    }

    const carritoActual = leerCarrito();
    if (carritoActual.length === 0) {
      vacioEl.hidden = false;
      formEl.hidden = true;
      return;
    }

    const invalidoCantidad = carritoActual.some(
      (item) => item.cantidad < CANTIDAD_MIN || item.cantidad > CANTIDAD_MAX
    );
    if (invalidoCantidad) {
      if (alertaEl) {
        alertaEl.textContent =
          'Uno o más platillos tienen una cantidad fuera del rango permitido (1 a 20).';
        alertaEl.hidden = false;
      }
      return;
    }

    const validacion = validarFormularioCheckout();
    if (!validacion.datosEntrega) {
      await Swal.fire({
        icon: 'warning',
        title: 'Faltan datos por completar',
        text: `Completa o corrige: ${validacion.camposPorRevisar.join(', ')}.`,
        confirmButtonText: 'Entendido',
        confirmButtonColor: '#fbbf24',
      });
      return;
    }
    const datosEntrega = validacion.datosEntrega;

    const btnSubmit = document.getElementById('btn-confirmar-pedido');
    const textoOriginal = btnSubmit.textContent;
    btnSubmit.disabled = true;
    btnSubmit.innerHTML =
      '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Confirmando pedido...';

    try {
      const payload = {
        ...datosEntrega,
        items: carritoActual.map((item) => ({
          id_platillo: item.id_platillo,
          cantidad: item.cantidad,
          notas_cocina: item.notas_cocina || null,
          extras: (item.extras || []).map((ex) => ex.id_extra),
        })),
      };

      const res = await apiFetch('pedidos.php', {
        method: 'POST',
        headers: { 'Idempotency-Key': obtenerClaveIdempotencia() },
        body: JSON.stringify(payload),
      });

      const pedido = res.pedido;
      sessionStorage.removeItem(CLAVE_IDEMPOTENCIA_STORAGE);
      claveIdempotencia = null;
      vaciarCarrito();

      const haySeguimiento = await verificarSeguimientoDisponible();
      await Swal.fire({
        icon: 'success',
        title: '¡Pedido confirmado!',
        html: `Tu orden <strong>${pedido.folio}</strong> fue registrada y ya está en cocina.`,
        confirmButtonText: haySeguimiento ? 'Ver seguimiento' : 'Ver comprobante',
        confirmButtonColor: '#fbbf24',
      });

      if (haySeguimiento) {
        window.location.href = `seguimiento-pedido.html?folio=${encodeURIComponent(pedido.folio)}`;
        return;
      }

      mostrarConfirmacionLocal(pedido);
    } catch (err) {
      if (alertaEl) {
        alertaEl.textContent = err.message;
        alertaEl.hidden = false;
      }
      await Swal.fire({
        icon: 'error',
        title: 'No se pudo confirmar el pedido',
        text: err.message,
        confirmButtonColor: '#fbbf24',
      });
    } finally {
      btnSubmit.disabled = false;
      btnSubmit.textContent = textoOriginal;
    }
  });
}

inicializarCheckout();
