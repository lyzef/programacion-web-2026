const PATRON_FECHA_SQL = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;

/** "YYYY-MM-DD HH:MM:SS" (formato de MySQL) -> milisegundos. */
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

/** "YYYY-MM-DD" -> Date local (sin desfase por zona horaria). */
export function fechaDesdeClave(clave) {
  const [anio, mes, dia] = String(clave).split("-").map(Number);
  return new Date(anio, mes - 1, dia);
}

export function formatearHora(milisegundos) {
  return new Date(milisegundos)
    .toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", hour12: true })
    .replace(/\s+/g, " ");
}

const FORMATO_MONEDA = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
export const moneda = (valor) => FORMATO_MONEDA.format(Number(valor) || 0);

export const formatoDiaCorto = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });
export const formatoDiaLargo = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long" });
export const formatoMes = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric" });
