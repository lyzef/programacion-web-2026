// Punto de entrada de PRUEBA: abre la pantalla de repartidor directamente,
// sin sesión ni base de datos, con datos de demostración.
// Rol de prueba: ?rol=repartidor (por defecto administrador).
const url = new URL(window.location.href);
if (url.searchParams.get("demo") !== "1") {
  url.searchParams.set("demo", "1");
  window.history.replaceState(null, "", url);
}

await import("./main.js");
