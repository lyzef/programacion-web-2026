export function validarRegistro({ nombre_completo, correo, telefono, password, confirmarPassword, direccion }) {
  if (!nombre_completo || nombre_completo.trim().length < 3) {
    return 'El nombre completo debe tener al menos 3 caracteres.';
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(correo)) {
    return 'Ingresa un correo electrónico válido.';
  }
  if (!/^[0-9]{10}$/.test(telefono)) {
    return 'El teléfono debe contener exactamente 10 dígitos numéricos.';
  }
  if (!password || password.length < 8) {
    return 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (confirmarPassword !== undefined && password !== confirmarPassword) {
    return 'Las contraseñas no coinciden.';
  }
  if (direccion && direccion.trim().length > 0 && direccion.trim().length < 10) {
    return 'Si agregas dirección inicial, debe tener al menos 10 caracteres.';
  }
  return null;
}