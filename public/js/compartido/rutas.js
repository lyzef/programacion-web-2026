const BASE_API = new URL("../../../api/", import.meta.url);

export function urlApi(recurso) {
  return new URL(recurso, BASE_API).href;
}

export function resolverRutaImagen(ruta) {
  if (!ruta) return "";
  const limpia = String(ruta).trim();
  if (/^(https?:)?\/\//i.test(limpia) || limpia.startsWith("data:")) {
    return limpia;
  }

  const enPages = window.location.pathname.includes("/pages/");
  const sinPrefijo = limpia.replace(/^(\.\.\/|\/)+/, "");
  if (sinPrefijo.startsWith("assets/")) {
    return enPages ? `../${sinPrefijo}` : sinPrefijo;
  }
  return limpia;
}
