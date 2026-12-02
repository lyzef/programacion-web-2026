import Swal from '../../vendor/sweetalert2.esm.all.js';
import { apiFetch, protegerRuta, cerrarSesion, getPagesBase } from '../compartido/auth.js';

const user = await protegerRuta();
if (!user) throw new Error('No autenticado');

document.getElementById('btn-logout').addEventListener('click', () => cerrarSesion(true));

async function cargarPerfil() {
  const data = await apiFetch('perfil.php');
  document.getElementById('perfil-nombre').value = data.usuario.nombre_completo || '';
  document.getElementById('perfil-correo').value = data.usuario.correo || '';
  document.getElementById('perfil-telefono').value = data.usuario.telefono || '';

  if (data.direccion) {
    document.getElementById('dir-completa').value = data.direccion.direccion_completa || '';
    document.getElementById('dir-referencias').value = data.direccion.referencias || '';
    document.getElementById('dir-telefono').value = data.direccion.telefono_contacto || '';
  }

  renderPedidos(data.pedidos || []);
}

function renderPedidos(pedidos) {
  const cont = document.getElementById('lista-pedidos-cliente');
  if (!pedidos.length) {
    cont.innerHTML = '<p style="color:#78716C;">Aún no has realizado pedidos.</p>';
    return;
  }

  cont.innerHTML = pedidos.map((p) => `
    <div style="border:1px solid #E7E5E4; border-radius:12px; padding:14px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px;">
      <div>
        <strong>${p.folio}</strong> · <span style="text-transform:uppercase; font-size:0.82rem; font-weight:700;">${p.estado}</span>
        <div style="font-size:0.9rem; color:#57534E;">${p.direccion_entrega_texto}</div>
        <div style="font-size:0.85rem; color:#78716C;">${p.fecha_creacion} · Total: <strong>$${Number(p.total).toFixed(2)}</strong> (${p.metodo_pago})</div>
      </div>
      <a href="seguimiento-pedido.html?id=${p.id_pedido}"
         style="padding:10px 16px; border:2px solid #FBBF24; border-radius:10px; color:#1A1A1A; font-weight:700; text-decoration:none;">
        Ver seguimiento
      </a>
      <button type="button" data-repetir="${p.id_pedido}"
              style="padding:10px 16px; border:none; border-radius:10px; background:#FBBF24; color:#1A1A1A; font-weight:700; cursor:pointer;">
        Repetir pedido
      </button>
    </div>
  `).join('');

  cont.querySelectorAll('[data-repetir]').forEach((btn) => {
    btn.addEventListener('click', () => repetirPedido(btn.dataset.repetir));
  });
}

async function repetirPedido(idPedido) {
  try {
    const res = await apiFetch(`perfil.php?action=repetir_pedido&id_pedido=${idPedido}`);
    if (!res.items.length) {
      await Swal.fire({
        icon: 'warning',
        title: 'Platillos agotados',
        text: 'Ninguno de los platillos de ese pedido está disponible actualmente.'
      });
      return;
    }

    // Guarda el carrito compatible con el módulo de Menú/Checkout en localStorage
    localStorage.setItem('carrito', JSON.stringify(res.items));

    const aviso = res.advertencias.length
      ? `\n\nNota: ${res.advertencias.join(' ')}`
      : '';

    await Swal.fire({
      icon: 'success',
      title: '¡Pedido cargado al carrito!',
      text: `Se agregaron ${res.items.length} producto(s) con precios vigentes.${aviso}`
    });
    window.location.href = `${getPagesBase()}/carrito.html`;
  } catch (err) {
    Swal.fire({ icon: 'error', title: 'Error', text: err.message });
  }
}

document.getElementById('form-perfil').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await apiFetch('perfil.php', {
      method: 'PUT',
      body: JSON.stringify({
        nombre_completo: document.getElementById('perfil-nombre').value,
        telefono: document.getElementById('perfil-telefono').value,
        password: document.getElementById('perfil-password').value
      })
    });
    document.getElementById('perfil-password').value = '';
    Swal.fire({ icon: 'success', title: 'Perfil actualizado' });
  } catch (err) {
    Swal.fire({ icon: 'error', title: 'Error', text: err.message });
  }
});

document.getElementById('form-direccion').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await apiFetch('perfil.php?action=direccion', {
      method: 'PUT',
      body: JSON.stringify({
        direccion_completa: document.getElementById('dir-completa').value,
        referencias: document.getElementById('dir-referencias').value,
        telefono_contacto: document.getElementById('dir-telefono').value
      })
    });
    Swal.fire({ icon: 'success', title: 'Dirección guardada correctamente' });
  } catch (err) {
    Swal.fire({ icon: 'error', title: 'Error', text: err.message });
  }
});

cargarPerfil();