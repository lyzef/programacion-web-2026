const formatoMoneda = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

export const dinero = (valor) => formatoMoneda.format(Number(valor) || 0);

const PATRON_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "AAAA-MM-DD" -> Date local (medianoche), o null si no es una fecha real. */
export function leerDia(texto) {
  const partes = PATRON_DIA.exec(String(texto ?? ""));
  if (!partes) return null;
  const [, anio, mes, dia] = partes.map(Number);
  const fecha = new Date(anio, mes - 1, dia);
  const valida =
    fecha.getFullYear() === anio && fecha.getMonth() === mes - 1 && fecha.getDate() === dia;
  return valida ? fecha : null;
}

export function formatearDia(fecha) {
  const dos = (n) => String(n).padStart(2, "0");
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

export function diasEntre(desde, hasta) {
  const a = leerDia(desde);
  const b = leerDia(hasta);
  if (!a || !b) return 0;
  return Math.round((b - a) / 86400000) + 1;
}

/** Lista de todos los días (AAAA-MM-DD) del rango, ambos incluidos. */
export function listarDias(desde, hasta) {
  const inicio = leerDia(desde);
  const fin = leerDia(hasta);
  if (!inicio || !fin || inicio > fin) return [];
  const dias = [];
  for (let d = new Date(inicio); d <= fin; d.setDate(d.getDate() + 1)) {
    dias.push(formatearDia(d));
  }
  return dias;
}

export function formatearDiaCorto(texto) {
  const fecha = leerDia(texto);
  return fecha
    ? fecha.toLocaleDateString("es-MX", { day: "numeric", month: "short" }).replace(".", "")
    : texto;
}

/** "AAAA-MM-DD HH:MM:SS" (formato de MySQL) -> "1 dic 2026, 10:02 p.m." */
export function formatearFechaHora(texto) {
  const partes = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(texto ?? ""));
  if (!partes) return String(texto ?? "");
  const [, anio, mes, dia, hora, minuto, segundo] = partes.map(Number);
  return new Date(anio, mes - 1, dia, hora, minuto, segundo)
    .toLocaleString("es-MX", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .replace(/\s+/g, " ");
}

export const METODOS_PAGO = { efectivo: "Efectivo", transferencia: "Transferencia" };

export const ESTADOS = {
  pendiente: { texto: "Pendiente", clase: "estado--pendiente" },
  preparando: { texto: "Preparando", clase: "estado--preparando" },
  en_camino: { texto: "En camino", clase: "estado--en-camino" },
  entregado: { texto: "Entregado", clase: "estado--entregado" },
  cancelado: { texto: "Cancelado", clase: "estado--cancelado" },
};
