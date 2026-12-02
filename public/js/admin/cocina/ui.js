const NS_SVG = "http://www.w3.org/2000/svg";

const ICONOS = {
  tablero:
    '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bolsa: '<path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
  gorro:
    '<path d="M7 17h10v3H7z"/><path d="M7 17c-2.5 0-4-2-4-4s1.7-3.8 4-3.9C7.4 7 9.4 5 12 5s4.6 2 5 4.1c2.3.1 4 1.9 4 3.9s-1.5 4-4 4"/>',
  buscar: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  flecha: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  salir: '<path d="M10 4H5v16h5"/><path d="m15 8 4 4-4 4M19 12H9"/>',
  externo: '<path d="M14 5h5v5M10 14 19 5M19 14v5H5V5h5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  reparto:
    '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
  nota: '<path d="M5 4h14v12l-5 5H5z"/><path d="M14 21v-5h5"/>',
  ubicacion:
    '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  moneda:
    '<circle cx="12" cy="12" r="9"/><path d="M14.6 9.3c-.4-.8-1.3-1.3-2.6-1.3-1.5 0-2.5.8-2.5 1.9 0 2.5 5 1.2 5 3.8 0 1.1-1 2-2.6 2-1.3 0-2.3-.5-2.7-1.4M12 6.5V8m0 8v1.5"/>',
  recibo:
    '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/>',
  cancelar: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  grafica: '<path d="M4 20V4M4 20h16"/><path d="m8 15 3-4 3 2 5-6"/>',
  alerta: '<path d="M12 4 2.5 20h19L12 4Z"/><path d="M12 10v4M12 17h.01"/>',
};

export function icono(nombre) {
  const svg = document.createElementNS(NS_SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.classList.add("icono");
  svg.innerHTML = ICONOS[nombre] ?? "";
  return svg;
}

function el(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined) nodo.textContent = texto;
  return nodo;
}

/** "CJR-20261130-00048" -> "#0048" (el folio completo queda en el title). */
export function folioCorto(folio, idPedido) {
  const secuencia = /-(\d+)$/.exec(String(folio ?? ""))?.[1];
  const numero = secuencia ? Number(secuencia) : idPedido;
  return `#${String(numero).padStart(4, "0")}`;
}

export function iniciales(nombre) {
  const palabras = String(nombre ?? "").trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return "--";
  const texto =
    palabras.length > 1 ? palabras[0][0] + palabras[1][0] : palabras[0].slice(0, 2);
  return texto.toUpperCase();
}

/* ---------- Tarjeta de comanda ---------- */

export function crearTarjeta(pedido, opciones) {
  const {
    textoTiempo,
    retrasada,
    destacada,
    nueva,
    ocupada,
    horaIngreso,
    accion,
  } = opciones;

  const tarjeta = el("article", `comanda comanda--${pedido.estado}`);
  tarjeta.dataset.id = String(pedido.id_pedido);
  if (retrasada) tarjeta.classList.add("comanda--retrasada");
  if (destacada) tarjeta.classList.add("comanda--destacada");
  if (nueva) tarjeta.classList.add("comanda--nueva");

  const cabecera = el("header", "comanda__cabecera");
  const folio = el("h3", "comanda__folio", folioCorto(pedido.folio, pedido.id_pedido));
  folio.title = pedido.folio;
  cabecera.append(folio);
  if (nueva) cabecera.append(el("span", "comanda__etiqueta-nueva", "Nueva"));

  const tiempo = el("span", "comanda__tiempo");
  tiempo.append(icono(retrasada ? "alerta" : pedido.estado === "entregado" ? "check" : "reloj"));
  tiempo.append(document.createTextNode(textoTiempo));
  if (retrasada) {
    tiempo.classList.add("comanda__tiempo--alerta");
    tiempo.title = "Retraso: superó el tiempo máximo de espera";
  }
  cabecera.append(tiempo);

  const cliente = el("p", "comanda__cliente");
  cliente.append(el("span", "", pedido.nombre_cliente));
  cliente.append(el("span", "comanda__hora", `Ingresó ${horaIngreso}`));

  const lista = el("ul", "comanda__lista");
  for (const linea of pedido.items) {
    const fila = el("li", "comanda__item");
    fila.append(el("span", "comanda__cantidad", String(linea.cantidad)));
    const detalle = el("div", "comanda__detalle");
    detalle.append(el("strong", "comanda__platillo", linea.nombre));
    if (linea.extras?.length) {
      detalle.append(el("p", "comanda__extras", `Extras: ${linea.extras.join(", ")}`));
    }
    if (linea.notas_cocina) {
      const nota = el("p", "comanda__nota");
      nota.append(icono("nota"), document.createTextNode(linea.notas_cocina));
      detalle.append(nota);
    }
    fila.append(detalle);
    lista.append(fila);
  }

  tarjeta.append(cabecera, cliente, lista);

  if (accion) {
    const boton = el("button", `comanda__accion comanda__accion--${pedido.estado}`);
    boton.type = "button";
    boton.dataset.accion = "avanzar";
    boton.disabled = ocupada;
    boton.append(
      document.createTextNode(ocupada ? "Actualizando…" : accion),
      icono(pedido.estado === "pendiente" ? "flecha" : "check"),
    );
    tarjeta.append(boton);
  } else if (pedido.estado === "en_camino") {
    const espera = el("p", "comanda__espera");
    espera.append(icono("reparto"), document.createTextNode("En espera del repartidor"));
    tarjeta.append(espera);
  }

  return tarjeta;
}

/* ---------- Tablero ---------- */

export function crearColumna({ clave, titulo, total, tarjetas }) {
  const columna = el("section", `columna columna--${clave}`);
  columna.setAttribute("aria-label", titulo);

  const cabecera = el("header", "columna__cabecera");
  const nombre = el("h2", "columna__titulo");
  nombre.append(el("span", "columna__punto"), document.createTextNode(titulo));
  cabecera.append(nombre, el("span", "columna__contador", String(total)));

  const cuerpo = el("div", "columna__lista");
  if (tarjetas.length === 0) {
    cuerpo.append(el("p", "columna__vacia", "Sin órdenes en este estado"));
  } else {
    cuerpo.append(...tarjetas);
  }

  columna.append(cabecera, cuerpo);
  return columna;
}

export function renderizarTablero(contenedor, columnas, unaColumna) {
  contenedor.classList.toggle("tablero--una-columna", unaColumna);
  contenedor.replaceChildren(...columnas.map(crearColumna));
}

export function mostrarEstadoVacio(contenedor, { titulo, texto }) {
  const bloque = el("div", "estado-vacio");
  bloque.setAttribute("role", "status");
  const marca = el("span", "estado-vacio__icono");
  marca.append(icono("gorro"));
  bloque.append(marca, el("h2", "estado-vacio__titulo", titulo), el("p", "estado-vacio__texto", texto));
  contenedor.classList.remove("tablero--una-columna");
  contenedor.replaceChildren(bloque);
}

/* ---------- Encabezado, métricas y avisos ---------- */

export function actualizarResumen(refs, datos) {
  refs.contadorActivas.textContent = String(datos.activas);
  refs.contadorEntregadas.textContent = String(datos.entregadas);
  refs.kpiActivas.textContent = String(datos.activas);
  refs.kpiPreparando.textContent = String(datos.preparando);
  refs.kpiEnCamino.textContent = String(datos.enCamino);

  const retrasadas = datos.retrasadas;
  refs.eyebrow.classList.toggle("cocina-intro__eyebrow--alerta", retrasadas > 0);
  refs.eyebrowTexto.textContent =
    retrasadas > 0
      ? `${retrasadas} ${retrasadas === 1 ? "orden con retraso" : "órdenes con retraso"}`
      : "Todo bajo control";

  refs.indicadorNuevas.hidden = datos.nuevas === 0;
  refs.indicadorNuevasTexto.textContent =
    datos.nuevas === 1 ? "1 orden nueva" : `${datos.nuevas} órdenes nuevas`;

  document.title = `${datos.activas > 0 ? `(${datos.activas}) ` : ""}Pantalla de cocina - Carlos JR`;
}

export function actualizarReloj(refs, ahoraMs, textoHora, textoFecha) {
  refs.relojHora.textContent = textoHora;
  refs.relojFecha.textContent = textoFecha;
  refs.relojHora.dateTime = new Date(ahoraMs).toISOString();
}

export function mostrarAviso(contenedor, texto, tipo = "info") {
  const aviso = el("div", `aviso aviso--${tipo}`, texto);
  aviso.setAttribute("role", tipo === "error" ? "alert" : "status");
  contenedor.append(aviso);
  window.setTimeout(() => aviso.remove(), 4500);
}

export function mostrarBloqueo(contenedor, { mensaje, urlLogin, urlInicio, urlDemo }) {
  const bloque = el("div", "estado-vacio estado-vacio--bloqueo");
  bloque.setAttribute("role", "alert");
  const marca = el("span", "estado-vacio__icono");
  marca.append(icono("alerta"));
  bloque.append(marca, el("h2", "estado-vacio__titulo", "Acceso restringido"), el("p", "estado-vacio__texto", mensaje));

  const acciones = el("div", "estado-vacio__acciones");
  const login = el("a", "cocina-boton cocina-boton--primario", "Iniciar sesión");
  login.href = urlLogin;
  const inicio = el("a", "cocina-boton", "Ir al inicio");
  inicio.href = urlInicio;
  acciones.append(login, inicio);
  bloque.append(acciones);

  if (urlDemo) {
    const demo = el("a", "estado-vacio__enlace", "Ver en modo demostración");
    demo.href = urlDemo;
    bloque.append(demo);
  }
  contenedor.replaceChildren(bloque);
}

/* ---------- Menús desplegables ---------- */

export function inicializarMenus() {
  const botones = [...document.querySelectorAll("[data-menu]")];

  function cerrarTodos(excepto) {
    for (const boton of botones) {
      if (boton === excepto) continue;
      boton.setAttribute("aria-expanded", "false");
      document.getElementById(boton.dataset.menu).hidden = true;
    }
  }

  for (const boton of botones) {
    boton.addEventListener("click", (evento) => {
      evento.stopPropagation();
      const panel = document.getElementById(boton.dataset.menu);
      const abrir = panel.hidden;
      cerrarTodos(boton);
      panel.hidden = !abrir;
      boton.setAttribute("aria-expanded", String(abrir));
    });
  }

  document.addEventListener("click", (evento) => {
    if (!evento.target.closest(".menu-desplegable")) cerrarTodos();
  });
  document.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape") cerrarTodos();
  });
}
