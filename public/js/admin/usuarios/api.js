import { apiFetch } from '../../compartido/auth.js';

export function obtenerUsuarios({
  q = '',
  rol = 'todos',
  estado = 'todos',
  incluirClientes = false
} = {}) {
  const params = new URLSearchParams({
    q,
    rol,
    estado,
    incluir_clientes: incluirClientes ? '1' : '0'
  });
  return apiFetch(`usuarios.php?${params.toString()}`);
}

export function crearPersonal(datos) {
  return apiFetch('usuarios.php', {
    method: 'POST',
    body: JSON.stringify(datos)
  });
}

export function cambiarEstadoUsuario(id_usuario, estado) {
  return apiFetch('usuarios.php?action=estado', {
    method: 'PATCH',
    body: JSON.stringify({ id_usuario, estado })
  });
}
