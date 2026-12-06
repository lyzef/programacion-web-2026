import { apiFetch } from './auth.js';

const DIAS_SEMANA = [
  'domingo',
  'lunes',
  'martes',
  'miercoles',
  'jueves',
  'viernes',
  'sabado',
];

let estadoTiendaCache = null;
let temporizadorBannerHorario = null;

function horaAMinutos(hhmm) {
  const [horas = 0, minutos = 0] = String(hhmm || '00:00').split(':').map(Number);
  return horas * 60 + minutos;
}

function calcularEstadoLocal(res) {
  const ahora = new Date();
  const diaLocal = DIAS_SEMANA[ahora.getDay()];
  const horarios = Array.isArray(res?.horarios) ? res.horarios : [];
  const horarioHoy = horarios.find((h) => h.dia_semana === diaLocal);

  if (!horarioHoy) {
    return res?.estado_hoy ?? null;
  }

  const minutosAhora = ahora.getHours() * 60 + ahora.getMinutes();
  const minutosApertura = horaAMinutos(horarioHoy.hora_apertura);
  const minutosCierre = horaAMinutos(horarioHoy.hora_cierre);
  const activo = Boolean(Number(horarioHoy.activo));
  const abiertoAhora =
    activo && minutosAhora >= minutosApertura && minutosAhora <= minutosCierre;

  return {
    ...(res.estado_hoy || {}),
    abierto_ahora: abiertoAhora,
    dia_semana: diaLocal,
    hora_apertura: String(horarioHoy.hora_apertura).slice(0, 5),
    hora_cierre: String(horarioHoy.hora_cierre).slice(0, 5),
    tiempo_estimado_minutos: Number(
      res?.estado_hoy?.tiempo_estimado_minutos ??
        res?.configuracion?.tiempo_estimado_minutos ??
        67
    ),
    costo_envio_fijo: Number(
      res?.estado_hoy?.costo_envio_fijo ??
        res?.configuracion?.costo_envio_fijo ??
        35
    ),
  };
}

export async function obtenerEstadoTienda(forzar = false) {
  if (!estadoTiendaCache || forzar) {
    estadoTiendaCache = await apiFetch('horarios.php');
  }
  return {
    ...estadoTiendaCache,
    estado_hoy: calcularEstadoLocal(estadoTiendaCache),
  };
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