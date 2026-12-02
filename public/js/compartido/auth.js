const TOKEN_KEY = 'cjr_auth_token';
const USER_KEY = 'cjr_auth_user';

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
  return window.location.pathname.includes('/pages/') ? '../../api' : '../api';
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

export async function protegerRuta(rolesPermitidos = null) {
  const token = getToken();
  if (!token || !getUsuarioActual()) {
    window.location.href = `${getPagesBase()}/login.html`;
    return null;
  }

  let user;
  try {
    const response = await apiFetch('auth.php?action=me');
    user = response.usuario;
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      cerrarSesion(false);
      window.location.href = `${getPagesBase()}/login.html`;
      return null;
    }
    throw error;
  }

  if (!user || (rolesPermitidos && !rolesPermitidos.includes(user.rol))) {
    if (user) {
      redirigirSegunRol(user.rol);
    } else {
      window.location.href = `${getPagesBase()}/login.html`;
    }
    return null;
  }

  guardarSesion(token, user);
  return user;
}