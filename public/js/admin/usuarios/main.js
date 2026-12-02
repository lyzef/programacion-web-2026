import Swal from '../../../vendor/sweetalert2.esm.all.js';
import { protegerRuta } from '../../compartido/auth.js';
import { obtenerUsuarios, crearPersonal, cambiarEstadoUsuario } from './api.js';
import { renderKPIs, renderTablaUsuarios, renderBitacora } from './ui.js';

const admin = await protegerRuta(['administrador']);
if (!admin) throw new Error('Acceso restringido');

let usuarioASuspenderId = null;

async function refrescar() {
  try {
    const data = await obtenerUsuarios({
      q: document.getElementById('filtro-q').value,
      rol: document.getElementById('filtro-rol').value,
      estado: document.getElementById('filtro-estado').value,
      incluirClientes: document.getElementById('filtro-ambito').value === 'todos'
    });

    renderKPIs(data.kpis);
    renderTablaUsuarios(data.usuarios, {
      onAbrirSuspender(u) {
        usuarioASuspenderId = u.id_usuario;
        document.getElementById('suspender-usuario-info').textContent = `${u.nombre_completo} · ${u.correo}`;
        document.getElementById('modal-suspender').classList.add('open');
      },
      async onReactivar(idUsuario) {
        try {
          const res = await cambiarEstadoUsuario(idUsuario, 'activo');
          Swal.fire({ icon: 'success', title: res.mensaje, timer: 1400, showConfirmButton: false });
          refrescar();
        } catch (err) {
          Swal.fire({ icon: 'error', title: 'No permitido', text: err.message });
        }
      }
    });
    renderBitacora(data.bitacora || []);
  } catch (err) {
    Swal.fire({ icon: 'error', title: 'Error cargando usuarios', text: err.message });
  }
}

// Filtros en vivo
['filtro-q', 'filtro-rol', 'filtro-estado', 'filtro-ambito'].forEach((id) => {
  document.getElementById(id).addEventListener('input', refrescar);
  document.getElementById(id).addEventListener('change', refrescar);
});

// Pestañas Personal interno / Registro de actividad
const tabPersonal = document.querySelector('[data-tab="cuentas"]');
const tabActividad = document.querySelector('[data-tab="actividad"]');
const vistaCuentas = document.getElementById('vista-cuentas');
const vistaActividad = document.getElementById('vista-actividad');
tabPersonal.addEventListener('click', () => {
  tabPersonal.classList.add('active');
  tabActividad.classList.remove('active');
  vistaCuentas.classList.remove('admin-usuarios__table-card--hidden');
  vistaActividad.classList.add('admin-usuarios__table-card--hidden');
});
tabActividad.addEventListener('click', () => {
  tabActividad.classList.add('active');
  tabPersonal.classList.remove('active');
  vistaActividad.classList.remove('admin-usuarios__table-card--hidden');
  vistaCuentas.classList.add('admin-usuarios__table-card--hidden');
});

// Modales
document.getElementById('btn-abrir-alta').addEventListener('click', () => {
  document.getElementById('modal-alta').classList.add('open');
});

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.getElementById(btn.dataset.close).classList.remove('open');
  });
});

document.getElementById('form-alta-personal').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    const res = await crearPersonal({
      nombre: fd.get('nombre'),
      apellidos: fd.get('apellidos'),
      correo: fd.get('correo'),
      telefono: fd.get('telefono'),
      password: fd.get('password'),
      rol: fd.get('rol')
    });
    document.getElementById('modal-alta').classList.remove('open');
    e.target.reset();
    await Swal.fire({
      icon: 'success',
      title: 'Cuenta creada',
      text: res.mensaje
    });
    refrescar();
  } catch (err) {
    Swal.fire({ icon: 'error', title: 'No se pudo crear la cuenta', text: err.message });
  }
});

document.getElementById('btn-confirmar-suspender').addEventListener('click', async () => {
  if (!usuarioASuspenderId) return;
  try {
    const res = await cambiarEstadoUsuario(usuarioASuspenderId, 'suspendido');
    document.getElementById('modal-suspender').classList.remove('open');
    usuarioASuspenderId = null;
    Swal.fire({ icon: 'success', title: res.mensaje, timer: 1500, showConfirmButton: false });
    refrescar();
  } catch (err) {
    Swal.fire({ icon: 'error', title: 'Acción bloqueada', text: err.message });
  }
});

refrescar();