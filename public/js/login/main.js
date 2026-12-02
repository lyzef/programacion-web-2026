import Swal from '../../vendor/sweetalert2.esm.all.js';
import {
  apiFetch,
  guardarDestinoPostLogin,
  guardarSesion,
  limpiarDestinoPostLogin,
  obtenerDestinoPostLogin
} from '../compartido/auth.js';

const formLogin = document.getElementById('form-login');
const destinoPendiente = obtenerDestinoPostLogin();

if (destinoPendiente) {
  guardarDestinoPostLogin(destinoPendiente);
  const enlaceRegistro = document.querySelector('a[href="registro.html"]');
  if (enlaceRegistro) {
    enlaceRegistro.href = `registro.html?next=${encodeURIComponent(destinoPendiente)}`;
  }
}

function redirigirPorRol(rol) {
  switch (rol) {
    case 'administrador':
      limpiarDestinoPostLogin();
      window.location.href = 'admin-usuarios.html';
      break;
    case 'cocinero':
      limpiarDestinoPostLogin();
      window.location.href = 'admin-cocina.html';
      break;
    case 'repartidor':
      limpiarDestinoPostLogin();
      window.location.href = 'admin-repartidor.html';
      break;
    default: {
      const destino = obtenerDestinoPostLogin();
      limpiarDestinoPostLogin();
      window.location.href = destino || 'menu.html';
      break;
    }
  }
}

function mostrarEstado(contenedor, mensaje, tipo) {
  contenedor.textContent = mensaje;
  contenedor.hidden = false;
  contenedor.classList.toggle('registro-formulario__estado--error', tipo === 'error');
  contenedor.classList.toggle('registro-formulario__estado--exito', tipo === 'exito');
}

function limpiarEstado(contenedor) {
  contenedor.textContent = '';
  contenedor.hidden = true;
  contenedor.classList.remove(
    'registro-formulario__estado--error',
    'registro-formulario__estado--exito'
  );
}

formLogin.addEventListener('submit', async (e) => {
  e.preventDefault();
  const estadoEl = document.getElementById('login-formulario-estado');
  limpiarEstado(estadoEl);

  const correoInput = document.getElementById('login-correo');
  const passInput = document.getElementById('login-password');
  const errCorreo = document.getElementById('login-correo-error');
  const errPass = document.getElementById('login-password-error');

  let valido = true;
  if (!correoInput.value.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoInput.value.trim())) {
    correoInput.classList.add('is-invalid');
    errCorreo.textContent = 'Ingresa un correo electrónico válido.';
    errCorreo.hidden = false;
    valido = false;
  } else {
    correoInput.classList.remove('is-invalid');
    errCorreo.hidden = true;
  }

  if (!passInput.value) {
    passInput.classList.add('is-invalid');
    errPass.textContent = 'Ingresa tu contraseña.';
    errPass.hidden = false;
    valido = false;
  } else {
    passInput.classList.remove('is-invalid');
    errPass.hidden = true;
  }

  if (!valido) return;

  const btn = formLogin.querySelector('button[type="submit"]');
  btn.disabled = true;

  try {
    const res = await apiFetch('auth.php?action=login', {
      method: 'POST',
      body: JSON.stringify({
        correo: correoInput.value.trim(),
        password: passInput.value
      })
    });

    guardarSesion(res.token, res.usuario);
    mostrarEstado(estadoEl, `¡Bienvenido, ${res.usuario.nombre_completo}!`, 'exito');

    await Swal.fire({
      icon: 'success',
      title: '¡Sesión iniciada!',
      text: `Bienvenido de vuelta, ${res.usuario.nombre_completo}.`,
      confirmButtonText: 'Continuar',
      confirmButtonColor: '#fbbf24'
    });

    redirigirPorRol(res.usuario.rol);
  } catch (err) {
    mostrarEstado(estadoEl, err.message, 'error');
  } finally {
    btn.disabled = false;
  }
});