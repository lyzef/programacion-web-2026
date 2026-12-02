const PATRON_FECHA_SQL = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;

/** Convierte "YYYY-MM-DD HH:MM:SS" (formato de MySQL) a milisegundos. */
export function parsearFechaSql(valor) {
  const partes = PATRON_FECHA_SQL.exec(String(valor ?? ""));
  if (!partes) return Number.NaN;
  const [, anio, mes, dia, hora, minuto, segundo] = partes.map(Number);
  return new Date(anio, mes - 1, dia, hora, minuto, segundo).getTime();
}

export function formatearFechaSql(milisegundos) {
  const fecha = new Date(milisegundos);
  const dos = (n) => String(n).padStart(2, "0");
  return (
    `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())} ` +
    `${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}`
  );
}

/** "AAAA-MM-DD" de una fecha en hora local. */
export function formatearDia(milisegundos) {
  return formatearFechaSql(milisegundos).slice(0, 10);
}

export function minutosEntre(inicioMs, finMs) {
  if (Number.isNaN(inicioMs) || Number.isNaN(finMs)) return 0;
  return Math.max(0, Math.floor((finMs - inicioMs) / 60000));
}

export function formatearDuracion(minutos) {
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto ? `${horas} h ${String(resto).padStart(2, "0")} min` : `${horas} h`;
}

export function formatearHora(milisegundos) {
  return new Date(milisegundos)
    .toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", hour12: true })
    .replace(/\s+/g, " ");
}

export function formatearHoraCompleta(milisegundos) {
  return new Date(milisegundos).toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

/** Hora, y la fecha corta delante cuando no es del día de referencia. */
export function formatearIngreso(milisegundos, referenciaMs) {
  const hora = formatearHora(milisegundos);
  if (new Date(milisegundos).toDateString() === new Date(referenciaMs).toDateString()) {
    return hora;
  }
  const dia = new Date(milisegundos).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
  });
  return `${dia}, ${hora}`;
}

export function formatearFechaHora(milisegundos) {
  return new Date(milisegundos).toLocaleString("es-MX", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}
