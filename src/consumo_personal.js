// Consumo del personal: cada empleado tiene su cliente con cuenta corriente en el punto de venta (pos_clientes.usuario_id).
// Lo que se le carga a esa cuenta corriente es su consumo: lo ve en "Mis consumos" y se descuenta en la liquidación.
module.exports = function registrarConsumoPersonal({ route, query, fail, permitir, toInt }) {
  const puedeVerTodos = (u) => u.rol === 'ADMIN' || ['usuarios', 'verHoras', 'consumir'].some((p) => u.permisos.includes(p));

  route('GET', '/api/usuarios/:id/cliente', async ({ user, params }) => {
    permitir(user, 'usuarios');
    const { rows } = await query('SELECT id, nombre, cc_habilitada FROM pos_clientes WHERE usuario_id = $1', [toInt(params.id)]);
    const { rows: libres } = await query('SELECT id, nombre FROM pos_clientes WHERE activo AND (usuario_id IS NULL OR usuario_id = $1) ORDER BY lower(nombre)', [toInt(params.id)]);
    return { cliente: rows[0] ? { id: Number(rows[0].id), nombre: rows[0].nombre } : null, clientes: libres.map((c) => ({ id: Number(c.id), nombre: c.nombre })) };
  });
  // cliente_id: uno que ya existe · 'nuevo': lo crea con el nombre del empleado · null: lo desvincula
  route('PUT', '/api/usuarios/:id/cliente', async ({ user, params, body }) => {
    permitir(user, 'usuarios');
    const uid = toInt(params.id), { rows: u } = await query('SELECT nombre FROM usuarios WHERE id = $1', [uid]); if (!u[0]) fail(404, 'No existe ese usuario');
    const cid = body.cliente_id === 'nuevo' ? null : toInt(body.cliente_id);
    if (cid) { const { rows } = await query('SELECT usuario_id FROM pos_clientes WHERE id = $1', [cid]); if (!rows[0]) fail(400, 'Ese cliente no existe'); if (rows[0].usuario_id && Number(rows[0].usuario_id) !== uid) fail(409, 'Ese cliente ya está asignado a otro empleado'); }
    await query('UPDATE pos_clientes SET usuario_id = NULL WHERE usuario_id = $1 AND id <> COALESCE($2::int, 0)', [uid, cid || null]);
    if (cid) await query('UPDATE pos_clientes SET usuario_id = $2, cc_habilitada = TRUE WHERE id = $1', [cid, uid]);
    else if (body.cliente_id === 'nuevo') await query('INSERT INTO pos_clientes (nombre, cc_habilitada, usuario_id, notas) VALUES ($1, TRUE, $2, $3)', [`${u[0].nombre} (personal)`.slice(0, 120), uid, 'Consumo del personal']);
    return { ok: true };
  });

  const rango = (url) => {
    const ahora = new Date(Date.now() - 3 * 3600e3), pedido = url.searchParams.get('mes') || '';
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(pedido) ? pedido : `${ahora.getUTCFullYear()}-${String(ahora.getUTCMonth() + 1).padStart(2, '0')}`, [y, mm] = m.split('-').map(Number);
    return { mes: m, desde: `${m}-01T00:00:00-03:00`, hasta: `${mm === 12 ? y + 1 : y}-${String(mm === 12 ? 1 : mm + 1).padStart(2, '0')}-01T00:00:00-03:00` };
  };
  const filas = async (r, uid) => (await query(`SELECT c.id, c.usuario_id, u.nombre AS empleado, c.sucursal, c.venta_id, c.fecha, c.nombre, c.cantidad, c.importe, c.importe_lista FROM consumos_equipo c JOIN usuarios u ON u.id = c.usuario_id
      WHERE c.fecha >= $1 AND c.fecha < $2 ${uid ? 'AND c.usuario_id = $3' : ''} ORDER BY u.nombre, c.fecha DESC, c.id`, uid ? [r.desde, r.hasta, uid] : [r.desde, r.hasta])).rows
    .map((x) => ({ ...x, id: Number(x.id), usuario_id: Number(x.usuario_id), venta_id: String(x.venta_id), estado: 'CONFIRMADA', cantidad: Number(x.cantidad), importe: Number(x.importe), importe_lista: Number(x.importe_lista) }));

  route('GET', '/api/mis-consumos', async ({ user, url }) => {
    const r = rango(url), items = await filas(r, user.id), { rows: vinc } = await query('SELECT 1 FROM pos_clientes WHERE usuario_id = $1', [user.id]);
    const total = items.reduce((s, x) => s + x.importe, 0), lista = items.reduce((s, x) => s + x.importe_lista, 0);
    return { mes: r.mes, vinculado: vinc.length > 0, items, total, lista, descuento: Math.round((lista - total) * 100) / 100, unidades: items.reduce((s, x) => s + x.cantidad, 0) };
  });
  route('GET', '/api/consumos-personal', async ({ user, url }) => {
    if (!puedeVerTodos(user)) fail(403, 'No tenés permiso para esta operación');
    const r = rango(url), items = await filas(r, null), por = new Map();
    for (const x of items) { const e = por.get(x.usuario_id) || { usuario_id: x.usuario_id, empleado: x.empleado, total: 0, lista: 0, unidades: 0, sin_precio: 0, items: [] }; e.total += x.importe; e.lista += x.importe_lista; e.unidades += x.cantidad; e.items.push(x); por.set(x.usuario_id, e); }
    return { mes: r.mes, empleados: [...por.values()], total: items.reduce((s, x) => s + x.importe, 0) };
  });
};
