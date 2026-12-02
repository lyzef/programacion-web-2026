import {
  apiFetch,
  guardarDestinoPostLogin,
  guardarSesion,
  getPagesBase,
  limpiarDestinoPostLogin,
  obtenerDestinoPostLogin
} from '../compartido/auth.js';
import { validarRegistro } from './validators.js';
import { mostrarError, mostrarExito } from './ui.js';

const form = document.querySelector('#form-registro') || document.querySelector('form');
const destinoPendiente = obtenerDestinoPostLogin();

if (destinoPendiente) {
  guardarDestinoPostLogin(destinoPendiente);
  const enlaceLogin = document.querySelector('a[href="login.html"]');
  if (enlaceLogin) {
    enlaceLogin.href = `login.html?next=${encodeURIComponent(destinoPendiente)}`;
  }
}

if (form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);

    const payload = {
      nombre_completo: (fd.get('nombre_completo') || fd.get('nombre') || '').toString().trim(),
      correo: (fd.get('correo') || fd.get('email') || '').toString().trim(),
      telefono: (fd.get('telefono') || '').toString().replace(/\D/g, ''),
      password: (fd.get('password') || '').toString(),
      confirmarPassword: fd.get('confirmar_password')?.toString(),
      direccion: (fd.get('direccion') || '').toString().trim(),
      referencias: (fd.get('referencias') || '').toString().trim()
    };

    const error = validarRegistro(payload);
    if (error) {
      await mostrarError(error);
      return;
    }

    const btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;

    try {
      const res = await apiFetch('auth.php?action=register', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      guardarSesion(res.token, res.usuario);
      await mostrarExito('Tu cuenta ha sido creada. ¡Ya puedes ordenar!');
      const destino = obtenerDestinoPostLogin();
      limpiarDestinoPostLogin();
      window.location.href = `${getPagesBase()}/${destino || 'menu.html'}`;
    } catch (err) {
      await mostrarError(err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}