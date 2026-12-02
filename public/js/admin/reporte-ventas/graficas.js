import { dinero, formatearDiaCorto, listarDias } from "./formato.js";

const NS = "http://www.w3.org/2000/svg";
const ANCHO = 720;
const ALTO = 250;
const MARGEN = { arriba: 12, derecha: 10, abajo: 30, izquierda: 52 };

function nodo(nombre, atributos = {}, texto) {
  const el = document.createElementNS(NS, nombre);
  for (const [clave, valor] of Object.entries(atributos)) el.setAttribute(clave, String(valor));
  if (texto !== undefined) el.textContent = texto;
  return el;
}

/** Máximo "redondo" para el eje Y y el paso entre guías. */
function escalaEjeY(maximo) {
  if (maximo <= 0) return { tope: 100, paso: 25 };
  const bruto = maximo / 4;
  const magnitud = 10 ** Math.floor(Math.log10(bruto));
  const normalizado = bruto / magnitud;
  const factor = normalizado <= 1 ? 1 : normalizado <= 2 ? 2 : normalizado <= 5 ? 5 : 10;
  const paso = factor * magnitud;
  return { tope: Math.ceil(maximo / paso) * paso, paso };
}

function abreviar(valor) {
  return valor >= 1000 ? `$${+(valor / 1000).toFixed(1)}k` : `$${Math.round(valor)}`;
}

/** Gráfica de barras de ventas por día. Los días sin ventas se muestran en cero. */
export function renderizarVentasPorDia(contenedor, ventasPorDia, desde, hasta) {
  contenedor.replaceChildren();

  const total = ventasPorDia.reduce((suma, d) => suma + d.ventas, 0);
  if (ventasPorDia.length === 0 || total <= 0) {
    const mensaje = document.createElement("p");
    mensaje.className = "reporte__mensaje";
    mensaje.textContent = "No hay ventas entregadas en este periodo.";
    contenedor.append(mensaje);
    return;
  }

  const porFecha = new Map(ventasPorDia.map((d) => [d.fecha, d]));
  const dias = listarDias(desde, hasta).map(
    (fecha) => porFecha.get(fecha) ?? { fecha, ventas: 0, pedidos: 0 },
  );

  const { tope, paso } = escalaEjeY(Math.max(...dias.map((d) => d.ventas)));
  const anchoUtil = ANCHO - MARGEN.izquierda - MARGEN.derecha;
  const altoUtil = ALTO - MARGEN.arriba - MARGEN.abajo;
  const anchoColumna = anchoUtil / dias.length;
  const anchoBarra = Math.max(2, Math.min(34, anchoColumna * 0.68));
  const salto = Math.max(1, Math.ceil(dias.length / 9));

  const svg = nodo("svg", {
    class: "grafica",
    viewBox: `0 0 ${ANCHO} ${ALTO}`,
    role: "img",
    "aria-label": `Ventas por día del ${formatearDiaCorto(dias[0].fecha)} al ${formatearDiaCorto(dias.at(-1).fecha)}. Total: ${dinero(total)}.`,
  });

  for (let valor = 0; valor <= tope + 0.001; valor += paso) {
    const y = MARGEN.arriba + altoUtil - (valor / tope) * altoUtil;
    svg.append(
      nodo("line", {
        class: valor === 0 ? "grafica__eje" : "grafica__guia",
        x1: MARGEN.izquierda,
        x2: ANCHO - MARGEN.derecha,
        y1: y,
        y2: y,
      }),
      nodo("text", { class: "grafica__texto", x: MARGEN.izquierda - 6, y: y + 3, "text-anchor": "end" }, abreviar(valor)),
    );
  }

  dias.forEach((dia, indice) => {
    const x = MARGEN.izquierda + indice * anchoColumna;
    const alto = (dia.ventas / tope) * altoUtil;
    const grupo = nodo("g");
    grupo.append(
      nodo(
        "title",
        {},
        `${formatearDiaCorto(dia.fecha)}: ${dinero(dia.ventas)} · ${dia.pedidos} ${dia.pedidos === 1 ? "pedido" : "pedidos"}`,
      ),
    );
    if (dia.ventas > 0) {
      grupo.append(
        nodo("rect", {
          class: "grafica__barra",
          x: x + (anchoColumna - anchoBarra) / 2,
          y: MARGEN.arriba + altoUtil - alto,
          width: anchoBarra,
          height: alto,
          rx: Math.min(3, anchoBarra / 2),
        }),
      );
    }
    // Zona de interacción a toda la altura para que el tooltip sea fácil de activar.
    grupo.append(
      nodo("rect", {
        class: "grafica__zona",
        x,
        y: MARGEN.arriba,
        width: anchoColumna,
        height: altoUtil,
      }),
    );
    svg.append(grupo);

    if (indice % salto === 0) {
      svg.append(
        nodo(
          "text",
          { class: "grafica__texto", x: x + anchoColumna / 2, y: ALTO - 10, "text-anchor": "middle" },
          formatearDiaCorto(dia.fecha),
        ),
      );
    }
  });

  contenedor.append(svg);
}

/** Ranking de los platillos más vendidos (barras relativas al primero). */
export function renderizarTopPlatillos(contenedor, top) {
  contenedor.replaceChildren();

  if (top.length === 0) {
    const mensaje = document.createElement("p");
    mensaje.className = "reporte__mensaje";
    mensaje.textContent = "Aún no hay platillos vendidos en este periodo.";
    contenedor.append(mensaje);
    return;
  }

  const maximo = Math.max(...top.map((p) => p.cantidad), 1);
  const lista = document.createElement("ol");
  lista.className = "top";

  top.forEach((platillo, indice) => {
    const item = document.createElement("li");
    const cabecera = document.createElement("div");
    cabecera.className = "top__cabecera";

    const nombre = document.createElement("span");
    const posicion = document.createElement("span");
    posicion.className = "top__posicion";
    posicion.textContent = `${indice + 1}.`;
    nombre.append(posicion, document.createTextNode(platillo.nombre));

    const datos = document.createElement("span");
    datos.className = "top__datos";
    datos.textContent = `${platillo.cantidad} ${platillo.cantidad === 1 ? "unidad" : "unidades"} · ${dinero(platillo.ingreso)}`;
    cabecera.append(nombre, datos);

    const pista = document.createElement("div");
    pista.className = "top__pista";
    const barra = document.createElement("span");
    barra.className = "top__barra";
    barra.style.width = `${Math.max(4, (platillo.cantidad / maximo) * 100)}%`;
    pista.append(barra);

    item.append(cabecera, pista);
    lista.append(item);
  });

  contenedor.append(lista);
}
