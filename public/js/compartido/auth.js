const TOKEN_KEY = 'cjr_auth_token';
const USER_KEY = 'cjr_auth_user';
const REDIRECT_KEY = 'cjr_redirect_after_login';
const DESTINOS_SEGUROS = new Set([
  'checkout.html',
  'carrito.html',
  'perfil.html',
  'menu.html',
  'seguimiento-pedido.html'
]);

export const ROLES_POR_PAGINA_ADMIN = {
  'admin-cocina.html': ['administrador', 'cocinero'],
  'admin-repartidor.html': ['administrador', 'repartidor'],
  'admin-pedidos.html': ['administrador'],
  'admin-menu.html': ['administrador'],
  'admin-usuarios.html': ['administrador'],
  'admin-resumen-ventas.html': ['administrador'],
  'admin-reporte-ventas.html': ['administrador']
};

export function getApiBase() {
  const path = window.location.pathname;
  const enPublic = /\/public(?:\/|$)/.test(path);
  const enPagina = path.includes('/pages/');

  if (enPublic) {
    return enPagina ? '../../api' : '../api';
  }
  return enPagina ? '../api' : './api';
}

export function getPagesBase() {
  return window.location.pathname.includes('/pages/') ? '.' : './pages';
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getUsuarioActual() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
}

export function guardarSesion(token, usuario) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(usuario));
}

export function cerrarSesion(redirigir = true) {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  if (redirigir) {
    window.location.href = `${getPagesBase()}/login.html`;
  }
}

export async function apiFetch(endpoint, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${getApiBase()}/${endpoint}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({ ok: false, mensaje: 'Respuesta inválida del servidor' }));
  if (!response.ok || data.ok === false) {
    if (response.status === 401 && token) {
      cerrarSesion(false);
    }
    const error = new Error(data.mensaje || `Error HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function redirigirSegunRol(rol) {
  const pagina = {
    administrador: 'admin-usuarios.html',
    cocinero: 'admin-cocina.html',
    repartidor: 'admin-repartidor.html',
    cliente: 'menu.html'
  }[rol] || 'menu.html';
  window.location.href = `${getPagesBase()}/${pagina}`;
}

function normalizarDestinoPostLogin(destino) {
  if (!destino || typeof destino !== 'string') return null;
  const limpio = destino.trim().replace(/^.*\//, '').split('?')[0];
  return DESTINOS_SEGUROS.has(limpio) ? limpio : null;
}

export function guardarDestinoPostLogin(destino) {
  const seguro = normalizarDestinoPostLogin(destino);
  if (seguro) {
    sessionStorage.setItem(REDIRECT_KEY, seguro);
  }
}

export function obtenerDestinoPostLogin() {
  const params = new URLSearchParams(window.location.search);
  const desdeQuery = normalizarDestinoPostLogin(params.get('next'));
  if (desdeQuery) return desdeQuery;
  return normalizarDestinoPostLogin(sessionStorage.getItem(REDIRECT_KEY));
}

export function limpiarDestinoPostLogin() {
  sessionStorage.removeItem(REDIRECT_KEY);
}

function irALogin({ guardarDestino = false } = {}) {
  const paginaActual = window.location.pathname.split('/').pop() || '';
  if (guardarDestino) {
    const destino = normalizarDestinoPostLogin(paginaActual);
    if (destino) {
      guardarDestinoPostLogin(destino);
      window.location.href = `${getPagesBase()}/login.html?next=${encodeURIComponent(destino)}`;
      return;
    }
  }
  window.location.href = `${getPagesBase()}/login.html`;
}

export async function protegerRuta(rolesPermitidos = null, opciones = {}) {
  const { guardarDestino = false } = opciones;
  const token = getToken();
  if (!token || !getUsuarioActual()) {
    irALogin({ guardarDestino });
    return null;
  }

  let user;
  try {
    const response = await apiFetch('auth.php?action=me');
    user = response.usuario;
  } catch {
    cerrarSesion(false);
    irALogin({ guardarDestino });
    return null;
  }

  if (!user || (rolesPermitidos && !rolesPermitidos.includes(user.rol))) {
    if (user) {
      redirigirSegunRol(user.rol);
    } else {
      irALogin({ guardarDestino });
    }
    return null;
  }

  guardarSesion(token, user);
  return user;
}