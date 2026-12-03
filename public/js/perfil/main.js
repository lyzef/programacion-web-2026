import Swal from '../../vendor/sweetalert2.esm.all.js';
import {
  apiFetch,
  cerrarSesion,
  getPagesBase,
  getToken,
  guardarSesion,
  protegerRuta,
} from '../compartido/auth.js';
import {
  actualizarBadgeCarrito,
  actualizarEnlaceSesionHeader,
  formatearMoneda,
  guardarCarrito,
} from '../compartido/carrito.js';
import { iniciarBannerHorario } from '../compartido/horario-banner.js';
import { inicializarNavegacion } from '../compartido/navegacion.js';

inicializarNavegacion();
actualizarBadgeCarrito();
actualizarEnlaceSesionHeader();
iniciarBannerHorario();

const user = await protegerRuta(['cliente'], { guardarDestino: true });
if (!user) throw new Error('No autenticado');

let pedidosCache = [];
let filtroActivo = 'todos';

const ESTADOS_INFO = {
  pendiente: { etiqueta: 'Pendiente', clase: 'pendiente', esActivo: true },
  preparando: { etiqueta: 'Preparando', clase: 'preparando', esActivo: true },
  en_camino: { etiqueta: 'En camino', clase: 'en_camino', esActivo: true },
  entregado: { etiqueta: 'Entregado', clase: 'entregado', esActivo: false },
  cancelado: { etiqueta: 'Cancelado', clase: 'cancelado', esActivo: false },
};

function escapeHtml(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function obtenerIniciales(nombre) {
  const partes = String(nombre || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (partes.length === 0) return 'CJ';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

function formatearFechaPedido(fechaStr) {
  if (!fechaStr) return '';
  const fechaIso = String(fechaStr).replace(' ', 'T');
  const fecha = new Date(fechaIso);
  if (Number.isNaN(fecha.getTime())) {
    return String(fechaStr);
  }
  const fechaParte = fecha.toLocaleDateString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const horaParte = fecha.toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${fechaParte}, ${horaParte} hrs`;
}

function formatearEstado(estado) {
  const clave = String(estado || '').toLowerCase();
  return (
    ESTADOS_INFO[clave] || {
      etiqueta: clave || 'Desconocido',
      clase: 'pendiente',
      esActivo: false,
    }
  );
}

function formatearMetodoPago(metodo) {
  return String(metodo || '').toLowerCase() === 'transferencia'
    ? 'Transferencia'
    : 'Efectivo';
}

function actualizarSidebarUsuario(usuario) {
  const nombre = usuario?.nombre_completo || 'Cliente Carlos JR';
  const correo = usuario?.correo || '';

  const avatarEl = document.getElementById('sidebar-avatar');
  const nombreEl = document.getElementById('sidebar-nombre');
  const correoEl = document.getElementById('sidebar-correo');

  if (avatarEl) avatarEl.textContent = obtenerIniciales(nombre);
  if (nombreEl) nombreEl.textContent = nombre;
  if (correoEl) correoEl.textContent = correo;
}

function setBloquePasswordAbierto(abierto) {
  const bloque = document.getElementById('bloque-password');
  const boton = document.getElementById('btn-toggle-password');
  if (!bloque || !boton) return;

  bloque.hidden = !abierto;
  boton.setAttribute('aria-expanded', String(abierto));

  if (!abierto) {
    const passEl = document.getElementById('perfil-password');
    const confirmEl = document.getElementById('perfil-password-confirm');
    if (passEl) passEl.value = '';
    if (confirmEl) confirmEl.value = '';
  }
}

function filtrarPedidos(pedidos, filtro) {
  if (filtro === 'en_curso') {
    return pedidos.filter((p) => formatearEstado(p.estado).esActivo);
  }
  if (filtro === 'entregado') {
    return pedidos.filter(
      (p) => String(p.estado || '').toLowerCase() === 'entregado'
    );
  }
  if (filtro === 'cancelado') {
    return pedidos.filter(
      (p) => String(p.estado || '').toLowerCase() === 'cancelado'
    );
  }
  return pedidos;
}

function renderPedidos() {
  const cont = document.getElementById('lista-pedidos-cliente');
  if (!cont) return;

  if (!pedidosCache.length) {
    cont.innerHTML = `
      <div class="perfil-historial__vacio">
        <p>Aún no has realizado pedidos con tu cuenta.</p>
        <a href="menu.html" class="perfil-pedido__btn-repetir">Explorar el menú</a>
      </div>
    `;
    return;
  }

  const visibles = filtrarPedidos(pedidosCache, filtroActivo);
  if (!visibles.length) {
    cont.innerHTML = `
      <div class="perfil-historial__vacio">
        <p class="mb-0">No hay pedidos que coincidan con este filtro.</p>
      </div>
    `;
    return;
  }

  cont.innerHTML = visibles
    .map((p) => {
      const infoEstado = formatearEstado(p.estado);
      const folio = escapeHtml(p.folio);
      const fecha = escapeHtml(formatearFechaPedido(p.fecha_creacion));
      const direccion = escapeHtml(p.direccion_entrega_texto || 'Sin dirección');
      const metodo = escapeHtml(formatearMetodoPago(p.metodo_pago));
      const total = escapeHtml(formatearMoneda(p.total));
      const idPedido = Number(p.id_pedido);
      const claseSeguimiento = infoEstado.esActivo
        ? 'perfil-pedido__btn-seguimiento perfil-pedido__btn-seguimiento--activo'
        : 'perfil-pedido__btn-seguimiento';

      return `
        <article class="perfil-pedido">
          <div class="perfil-pedido__bloque">
            <span class="perfil-pedido__etiqueta">Folio</span>
            <strong class="perfil-pedido__folio">${folio}</strong>
            <span class="perfil-pedido__fecha">${fecha}</span>
          </div>

          <div class="perfil-pedido__bloque">
            <span class="perfil-pedido__etiqueta">Estado</span>
            <span class="perfil-estado perfil-estado--${infoEstado.clase}">
              ${escapeHtml(infoEstado.etiqueta)}
            </span>
          </div>

          <div class="perfil-pedido__bloque">
            <span class="perfil-pedido__etiqueta">Entrega y pago</span>
            <span class="perfil-pedido__direccion" title="${direccion}">${direccion}</span>
            <span class="perfil-pedido__pago">${metodo}</span>
          </div>

          <div class="perfil-pedido__bloque">
            <span class="perfil-pedido__etiqueta">Total</span>
            <strong class="perfil-pedido__total">${total}</strong>
          </div>

          <div class="perfil-pedido__acciones">
            <a
              href="seguimiento-pedido.html?id=${idPedido}"
              class="${claseSeguimiento}"
            >
              Ver seguimiento
            </a>
            <button
              type="button"
              class="perfil-pedido__btn-repetir"
              data-repetir="${idPedido}"
            >
              Repetir pedido
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  cont.querySelectorAll('[data-repetir]').forEach((btn) => {
    btn.addEventListener('click', () => repetirPedido(btn.dataset.repetir));
  });
}

async function cargarPerfil() {
  try {
    const data = await apiFetch('perfil.php');
    const usuario = data.usuario || user;

    document.getElementById('perfil-nombre').value =
      usuario?.nombre_completo || '';
    document.getElementById('perfil-correo').value = usuario?.correo || '';
    document.getElementById('perfil-telefono').value = usuario?.telefono || '';

    actualizarSidebarUsuario(usuario);

    if (data.direccion) {
      document.getElementById('dir-completa').value =
        data.direccion.direccion_completa || '';
      document.getElementById('dir-referencias').value =
        data.direccion.referencias || '';
      document.getElementById('dir-telefono').value =
        data.direccion.telefono_contacto || '';
    }

    pedidosCache = Array.isArray(data.pedidos) ? data.pedidos : [];
    renderPedidos();
  } catch (err) {
    Swal.fire({
      icon: 'error',
      title: 'No se pudo cargar tu perfil',
      text: err.message,
      confirmButtonColor: '#fbbf24',
    });
  }
}

async function repetirPedido(idPedido) {
  try {
    const res = await apiFetch(
      `perfil.php?action=repetir_pedido&id_pedido=${encodeURIComponent(idPedido)}`
    );
    if (!res.items || !res.items.length) {
      await Swal.fire({
        icon: 'warning',
        title: 'Platillos agotados',
        text: 'Ninguno de los platillos de ese pedido está disponible actualmente.',
        confirmButtonColor: '#fbbf24',
      });
      return;
    }

    const guardados = guardarCarrito(res.items);
    const aviso = res.advertencias?.length
      ? `\n\nNota: ${res.advertencias.join(' ')}`
      : '';

    await Swal.fire({
      icon: 'success',
      title: '¡Pedido cargado al carrito!',
      text: `Se agregaron ${guardados.length} producto(s) con precios vigentes.${aviso}`,
      confirmButtonColor: '#fbbf24',
    });
    window.location.href = `${getPagesBase()}/carrito.html`;
  } catch (err) {
    Swal.fire({
      icon: 'error',
      title: 'Error',
      text: err.message,
      confirmButtonColor: '#fbbf24',
    });
  }
}

document.getElementById('btn-logout')?.addEventListener('click', async () => {
  const res = await Swal.fire({
    icon: 'question',
    title: '¿Cerrar sesión?',
    text: 'Tendrás que volver a ingresar para consultar tus pedidos o confirmar una compra.',
    showCancelButton: true,
    confirmButtonText: 'Sí, cerrar sesión',
    cancelButtonText: 'Cancelar',
    confirmButtonColor: '#dc2626',
  });
  if (res.isConfirmed) {
    cerrarSesion(true);
  }
});

document
  .getElementById('btn-toggle-password')
  ?.addEventListener('click', () => {
    const bloque = document.getElementById('bloque-password');
    const abrir = Boolean(bloque?.hidden);
    setBloquePasswordAbierto(abrir);
    if (abrir) {
      document.getElementById('perfil-password')?.focus();
    }
  });

document.querySelectorAll('.perfil-filtro').forEach((boton) => {
  boton.addEventListener('click', () => {
    filtroActivo = boton.dataset.filtro || 'todos';
    document.querySelectorAll('.perfil-filtro').forEach((item) => {
      const activo = item === boton;
      item.classList.toggle('perfil-filtro--activo', activo);
      item.setAttribute('aria-pressed', String(activo));
    });
    renderPedidos();
  });
});

document.getElementById('form-perfil')?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const nombre = document.getElementById('perfil-nombre').value.trim();
  const telefono = document
    .getElementById('perfil-telefono')
    .value.replace(/\D/g, '');
  const password = document.getElementById('perfil-password').value;
  const passwordConfirm = document.getElementById(
    'perfil-password-confirm'
  ).value;

  if (nombre.length < 3) {
    Swal.fire({
      icon: 'warning',
      title: 'Nombre inválido',
      text: 'El nombre completo debe tener al menos 3 caracteres.',
      confirmButtonColor: '#fbbf24',
    });
    return;
  }

  if (!/^[0-9]{10}$/.test(telefono)) {
    Swal.fire({
      icon: 'warning',
      title: 'Teléfono inválido',
      text: 'El teléfono debe tener exactamente 10 dígitos numéricos.',
      confirmButtonColor: '#fbbf24',
    });
    return;
  }

  if (password !== '') {
    if (password.length < 8) {
      Swal.fire({
        icon: 'warning',
        title: 'Contraseña muy corta',
        text: 'La nueva contraseña debe tener al menos 8 caracteres.',
        confirmButtonColor: '#fbbf24',
      });
      return;
    }
    if (password !== passwordConfirm) {
      Swal.fire({
        icon: 'warning',
        title: 'Las contraseñas no coinciden',
        text: 'Verifica que ambas contraseñas nuevas sean idénticas.',
        confirmButtonColor: '#fbbf24',
      });
      return;
    }
  }

  try {
    const res = await apiFetch('perfil.php', {
      method: 'PUT',
      body: JSON.stringify({
        nombre_completo: nombre,
        telefono,
        password,
      }),
    });

    if (res.usuario) {
      guardarSesion(getToken(), res.usuario);
      actualizarSidebarUsuario(res.usuario);
      actualizarEnlaceSesionHeader();
    }

    setBloquePasswordAbierto(false);
    Swal.fire({
      icon: 'success',
      title: 'Perfil actualizado',
      text: res.mensaje || 'Tus datos se guardaron correctamente.',
      confirmButtonColor: '#fbbf24',
    });
  } catch (err) {
    Swal.fire({
      icon: 'error',
      title: 'Error',
      text: err.message,
      confirmButtonColor: '#fbbf24',
    });
  }
});

document
  .getElementById('form-direccion')
  ?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const direccion = document.getElementById('dir-completa').value.trim();
    const referencias = document.getElementById('dir-referencias').value.trim();
    const telefono = document
      .getElementById('dir-telefono')
      .value.replace(/\D/g, '');

    if (direccion.length < 10) {
      Swal.fire({
        icon: 'warning',
        title: 'Dirección incompleta',
        text: 'La dirección debe tener al menos 10 caracteres.',
        confirmButtonColor: '#fbbf24',
      });
      return;
    }

    if (!/^[0-9]{10}$/.test(telefono)) {
      Swal.fire({
        icon: 'warning',
        title: 'Teléfono de contacto inválido',
        text: 'El teléfono de contacto debe tener exactamente 10 dígitos numéricos.',
        confirmButtonColor: '#fbbf24',
      });
      return;
    }

    try {
      await apiFetch('perfil.php?action=direccion', {
        method: 'PUT',
        body: JSON.stringify({
          direccion_completa: direccion,
          referencias,
          telefono_contacto: telefono,
        }),
      });
      Swal.fire({
        icon: 'success',
        title: 'Dirección guardada correctamente',
        confirmButtonColor: '#fbbf24',
      });
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: err.message,
        confirmButtonColor: '#fbbf24',
      });
    }
  });

actualizarSidebarUsuario(user);
cargarPerfil();
