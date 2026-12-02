import Swal from '../../vendor/sweetalert2.esm.all.js';
import { apiFetch, protegerRuta } from '../compartido/auth.js';
import { obtenerEstadoTienda } from '../compartido/horario-banner.js';

export async function inicializarCheckoutDereck({
  contenedorDireccionSelector = '#checkout-direccion-box',
  selectMetodoPagoSelector = '#checkout-metodo-pago'
} = {}) {
  const usuario = await protegerRuta(['cliente']);
  if (!usuario) return null;

  // 1. Validar que la tienda esté abierta según horarios_atencion
  const { estado_hoy } = await obtenerEstadoTienda(true);
  if (!estado_hoy.abierto_ahora) {
    await Swal.fire({
      icon: 'warning',
      title: 'Tienda cerrada',
      text: `Nuestro horario de hoy (${estado_hoy.dia_semana}) es de ${estado_hoy.hora_apertura} a ${estado_hoy.hora_cierre}.`
    });
    return { permitido: false, estado_hoy };
  }

  // 2. Cargar dirección única del cliente desde direcciones_entrega
  const perfil = await apiFetch('perfil.php');
  const box = document.querySelector(contenedorDireccionSelector);
  let direccionActual = perfil.direccion;

  if (box) {
    box.innerHTML = `
      <div style="background:#FFFBEB; border:1px solid #FDE68A; border-radius:14px; padding:16px;">
        <h3 style="margin:0 0 10px; font-size:1rem;">Dirección única de entrega</h3>
        <div style="display:grid; gap:10px;">
          <input id="chk-dir-texto" type="text" placeholder="Calle, número, colonia y ciudad (mín. 10 caracteres)"
                 value="${direccionActual?.direccion_completa || ''}"
                 style="padding:10px; border-radius:8px; border:1px solid #D6D3D1;" />
          <input id="chk-dir-ref" type="text" placeholder="Referencias (color de casa, entre calles...)"
                 value="${direccionActual?.referencias || ''}"
                 style="padding:10px; border-radius:8px; border:1px solid #D6D3D1;" />
          <input id="chk-dir-tel" type="tel" maxlength="10" placeholder="Teléfono de contacto (10 dígitos)"
                 value="${direccionActual?.telefono_contacto || usuario.telefono || ''}"
                 style="padding:10px; border-radius:8px; border:1px solid #D6D3D1;" />
          <button type="button" id="btn-guardar-dir-checkout"
                  style="justify-self:start; padding:8px 14px; border-radius:8px; border:none; background:#1A1A1A; color:#FBBF24; font-weight:700; cursor:pointer;">
            Guardar dirección
          </button>
        </div>
      </div>
    `;

    document.getElementById('btn-guardar-dir-checkout')?.addEventListener('click', async () => {
      try {
        const res = await apiFetch('perfil.php?action=direccion', {
          method: 'PUT',
          body: JSON.stringify({
            direccion_completa: document.getElementById('chk-dir-texto').value,
            referencias: document.getElementById('chk-dir-ref').value,
            telefono_contacto: document.getElementById('chk-dir-tel').value
          })
        });
        direccionActual = res.direccion;
        Swal.fire({ icon: 'success', title: 'Dirección guardada', timer: 1200, showConfirmButton: false });
      } catch (err) {
        Swal.fire({ icon: 'error', title: 'Dirección inválida', text: err.message });
      }
    });
  }

  return {
    permitido: true,
    usuario,
    estado_hoy,
    obtenerDatosCheckout() {
      const metodoPagoEl = document.querySelector(selectMetodoPagoSelector);
      return {
        id_usuario: usuario.id_usuario,
        id_direccion: direccionActual?.id_direccion || null,
        direccion_entrega_texto: document.getElementById('chk-dir-texto')?.value.trim() || direccionActual?.direccion_completa || '',
        referencias_entrega: document.getElementById('chk-dir-ref')?.value.trim() || direccionActual?.referencias || '',
        telefono_contacto: document.getElementById('chk-dir-tel')?.value.trim() || direccionActual?.telefono_contacto || usuario.telefono,
        metodo_pago: metodoPagoEl?.value || 'efectivo',
        costo_envio: estado_hoy.costo_envio_fijo
      };
    }
  };
}