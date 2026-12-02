const ETIQUETAS_ROL = {
  administrador: 'Administrador',
  cocinero: 'Cocinero',
  repartidor: 'Repartidor',
  cliente: 'Cliente'
};

const ETIQUETAS_ESTADO = {
  activo: 'Activa',
  suspendido: 'Suspendida'
};

export function renderKPIs(kpis) {
  document.getElementById('kpi-total').textContent = String(kpis.total).padStart(2, '0');
  document.getElementById('kpi-activas').textContent = String(kpis.activas).padStart(2, '0');
  document.getElementById('kpi-suspendidas').textContent = String(kpis.suspendidas).padStart(2, '0');
}

export function renderTablaUsuarios(usuarios, handlers) {
  const tbody = document.getElementById('tbody-usuarios');
  document.getElementById('texto-resultados').textContent = `${usuarios.length} resultados`;

  if (!usuarios.length) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#78716C; padding:24px;">No se encontraron cuentas con los filtros seleccionados.</td></tr>';
    return;
  }

  tbody.innerHTML = usuarios.map((u) => {
    let accionHtml = '';
    if (u.estado === 'activo') {
      accionHtml = `<button type="button" class="admin-usuarios__btn-primary admin-usuarios__btn-danger" data-suspender="${u.id_usuario}" data-nombre="${u.nombre_completo}" data-correo="${u.correo}">Suspender</button>`;
    } else {
      accionHtml = `<button type="button" class="btn-accion btn-accion--neutral" data-reactivar="${u.id_usuario}">Reactivar</button>`;
    }

    return `
      <tr>
        <td>
          <strong>${u.nombre_completo}</strong><br />
          <small style="color:#78716C;">${u.correo}</small>
        </td>
        <td>${ETIQUETAS_ROL[u.rol] || u.rol}</td>
        <td><span class="badge ${u.estado}">• ${ETIQUETAS_ESTADO[u.estado] || u.estado}</span></td>
        <td style="color:#57534E;">${u.ultimo_acceso || 'Sin acceso aún'}</td>
        <td>${accionHtml}</td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('[data-suspender]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onAbrirSuspender({
      id_usuario: Number(btn.dataset.suspender),
      nombre_completo: btn.dataset.nombre,
      correo: btn.dataset.correo
    }));
  });

  tbody.querySelectorAll('[data-reactivar]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onReactivar(Number(btn.dataset.reactivar)));
  });
}

export function renderBitacora(registros) {
  const tbody = document.getElementById('tbody-actividad');
  if (!registros.length) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#78716C; padding:24px;">Sin movimientos registrados aún.</td></tr>';
    return;
  }
  tbody.innerHTML = registros.map((r) => `
    <tr>
      <td>${r.fecha_evento}</td>
      <td><span class="badge">${r.accion}</span></td>
      <td>${r.afectado_nombre}<br /><small>${r.afectado_correo}</small></td>
      <td>${r.detalle}</td>
      <td>${r.actor_nombre || 'Sistema'}</td>
    </tr>
  `).join('');
}