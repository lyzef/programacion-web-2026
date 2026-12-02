import Swal from '../../vendor/sweetalert2.esm.all.js';

export function mostrarError(mensaje) {
  return Swal.fire({
    icon: 'warning',
    title: 'Revisa tus datos',
    text: mensaje,
    confirmButtonColor: '#FBBF24'
  });
}

export function mostrarExito(mensaje) {
  return Swal.fire({
    icon: 'success',
    title: '¡Registro completado!',
    text: mensaje,
    confirmButtonColor: '#16A34A'
  });
}