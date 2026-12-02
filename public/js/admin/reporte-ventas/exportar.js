import { METODOS_PAGO, ESTADOS, formatearFechaHora } from "./formato.js";

/** Escapa una celda CSV; los textos que Excel interpretaría como fórmula se neutralizan. */
function celda(valor) {
  if (typeof valor === "number") return String(valor);
  let texto = String(valor ?? "");
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[",\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

const linea = (...celdas) => celdas.map(celda).join(",");
const monto = (n) => Number(n).toFixed(2);

export function nombreArchivo(filtros) {
  return `reporte-ventas_${filtros.desde}_${filtros.hasta}.csv`;
}

/** Arma el CSV del periodo filtrado con lo que la pantalla muestra. */
export function construirCsv(datos) {
  const { filtros, kpis } = datos;
  const filas = [
    linea("Reporte de ventas - Carlos JR"),
    linea("Periodo", filtros.desde, filtros.hasta),
    linea("Método de pago", METODOS_PAGO[filtros.metodo_pago] ?? "Todos"),
    linea("Estado (detalle de ventas)", ESTADOS[filtros.estado]?.texto ?? "Todos"),
    "",
    linea("Indicadores (pedidos entregados)"),
    linea("Ventas totales", monto(kpis.ventas_totales)),
    linea("Pedidos completados", kpis.pedidos_completados),
    linea("Ticket promedio", monto(kpis.ticket_promedio)),
    linea("Ingresos por platillos", monto(kpis.ingresos_platillos)),
    linea("Ingresos por extras", monto(kpis.ingresos_extras)),
    linea("Ingresos por envío", monto(kpis.ingresos_envio)),
    "",
    linea("Cancelaciones (pedidos cancelados, aparte)"),
    linea("Pedidos cancelados", kpis.cancelaciones),
    linea("Porcentaje de cancelación", `${kpis.porcentaje_cancelacion}%`),
    linea("Monto de pedidos cancelados", monto(kpis.monto_cancelado)),
    "",
    linea("Ventas por día"),
    linea("Fecha", "Ventas", "Pedidos"),
    ...datos.ventas_por_dia.map((d) => linea(d.fecha, monto(d.ventas), d.pedidos)),
    "",
    linea("Top 5 de platillos"),
    linea("Posición", "Platillo", "Unidades", "Ingreso (con extras)"),
    ...datos.top_platillos.map((p, i) => linea(i + 1, p.nombre, p.cantidad, monto(p.ingreso))),
    "",
    linea("Detalle de ventas"),
    linea("Folio", "Fecha y hora", "Cliente", "Método de pago", "Estado", "Monto total"),
    ...datos.ventas.map((v) =>
      linea(
        v.folio,
        formatearFechaHora(v.fecha_creacion),
        v.nombre_cliente,
        METODOS_PAGO[v.metodo_pago] ?? v.metodo_pago,
        ESTADOS[v.estado]?.texto ?? v.estado,
        monto(v.total),
      ),
    ),
  ];

  if (datos.ventas_truncadas) {
    filas.push("", linea("Aviso", "El detalle se limitó a las primeras filas; acota el periodo para verlas todas."));
  }

  // BOM para que Excel reconozca UTF-8 (acentos); CRLF por compatibilidad.
  return `\ufeff${filas.join("\r\n")}\r\n`;
}

export function descargarCsv(contenido, nombre) {
  const blob = new Blob([contenido], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
