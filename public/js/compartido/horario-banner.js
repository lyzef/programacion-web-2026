import { apiFetch } from './auth.js';

let estadoTiendaCache = null;
let temporizadorBannerHorario = null;

export async function obtenerEstadoTienda(forzar = false) {
  if (estadoTiendaCache && !forzar) {
    return estadoTiendaCache;
  }
  const res = await apiFetch('horarios.php');
  estadoTiendaCache = res;
  return res;
}

export async function iniciarBannerHorario(selectorContenedor = '#banner-horario-tienda') {
  const contenedor = document.querySelector(selectorContenedor) || crearBannerFlotante();
  if (temporizadorBannerHorario !== null) {
    window.clearTimeout(temporizadorBannerHorario);
    temporizadorBannerHorario = null;
  }
  contenedor.hidden = false;

  try {
    const { estado_hoy } = await obtenerEstadoTienda();
    const abierto = Boolean(estado_hoy.abierto_ahora);

    contenedor.innerHTML = `
      <div style="
        display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:10px;
        padding:10px 16px; border-radius:12px; font-weight:600; font-size:0.92rem;
        background:${abierto ? '#DCFCE7' : '#FEE2E2'};
        color:${abierto ? '#166534' : '#991B1B'};
        border:1px solid ${abierto ? '#86EFAC' : '#FCA5A5'};
      ">
        <span>${abierto ? '🟢 Abierto ahora' : '🔴 Cerrado por el momento'}</span>
        <span>• Horario hoy (${estado_hoy.dia_semana}): ${estado_hoy.hora_apertura} - ${estado_hoy.hora_cierre}</span>
        <span>• Envío: $${Number(estado_hoy.costo_envio_fijo).toFixed(2)} (${estado_hoy.tiempo_estimado_minutos} min aprox.)</span>
      </div>
    `;

    if (abierto) {
      temporizadorBannerHorario = window.setTimeout(() => {
        contenedor.hidden = true;
        temporizadorBannerHorario = null;
      }, 6000);
    }

    return estado_hoy;
  } catch (err) {
    contenedor.innerHTML = '';
    return null;
  }
}

function crearBannerFlotante() {
  const div = document.createElement('div');
  div.id = 'banner-horario-tienda';
  div.style.cssText = 'max-width:1200px;margin:12px auto;padding:0 16px;';
  const main = document.querySelector('main') || document.body;
  main.prepend(div);
  return div;
}