// Tablero Kanban de logística: tareas libres (las notas de pedido y las compras usan sus propias rutas).
// Columnas: PENDIENTE → PREPARANDO → EN_CAMINO → HECHO. Las tareas hechas hace más de 14 días ya no se muestran.
const COLUMNAS = ['PENDIENTE', 'PREPARANDO', 'EN_CAMINO', 'HECHO'];

module.exports = function registrarKanban({ route, query, fail, toInt, str }) {
  const puedeTablero = (user) => ['verPedidos', 'compras', 'verCompras'].some((k) => user.permisos.includes(k));
  const exigir = (user) => { if (!puedeTablero(user)) fail(403, 'No tenés permiso para el tablero de logística'); };
  const fecha = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(String(f || '')) ? f : null);
  const salida = (r) => ({ ...r, id: Number(r.id), responsable_id: r.responsable_id && Number(r.responsable_id), almacen_id: r.almacen_id && Number(r.almacen_id),
    orden: Number(r.orden), urgente: r.urgente === true || r.urgente === 't', vence: r.vence ? String(r.vence).slice(0, 10) : null });
  const SELECT = `SELECT t.id, t.titulo, t.detalle, t.columna, t.urgente, t.responsable_id, t.almacen_id, t.vence, t.orden, t.creado_en, t.movido_en, t.hecho_en,
      r.nombre AS responsable, a.nombre AS almacen, c.nombre AS creado_por
    FROM logistica_tareas t LEFT JOIN usuarios r ON r.id = t.responsable_id LEFT JOIN almacenes a ON a.id = t.almacen_id LEFT JOIN usuarios c ON c.id = t.creado_por`;

  route('GET', '/api/kanban/tareas', async ({ user }) => {
    exigir(user);
    const { rows } = await query(`${SELECT} WHERE t.columna <> 'HECHO' OR t.hecho_en > now() - interval '14 days' ORDER BY t.orden, t.id`);
    return rows.map(salida);
  });

  // personas a las que se les puede asignar una tarea, y almacenes
  route('GET', '/api/kanban/datos', async ({ user }) => {
    exigir(user);
    const [{ rows: us }, { rows: al }] = await Promise.all([
      query("SELECT id, nombre FROM usuarios WHERE activo AND rol <> 'PROVEEDOR' ORDER BY nombre"),
      query('SELECT id, nombre FROM almacenes WHERE activo ORDER BY nombre'),
    ]);
    return { usuarios: us.map((u) => ({ id: Number(u.id), nombre: u.nombre })), almacenes: al.map((a) => ({ id: Number(a.id), nombre: a.nombre })) };
  });

  function datos(b, parcial) {
    const d = {};
    if (!parcial || b.titulo !== undefined) { d.titulo = str(b.titulo, 140); if (!d.titulo) fail(400, 'Poné un título para la tarea'); }
    if (!parcial || b.detalle !== undefined) d.detalle = str(b.detalle, 2000) || null;
    if (!parcial || b.columna !== undefined) { d.columna = COLUMNAS.includes(b.columna) ? b.columna : 'PENDIENTE'; }
    if (!parcial || b.urgente !== undefined) d.urgente = !!b.urgente;
    if (!parcial || b.responsable_id !== undefined) d.responsable_id = toInt(b.responsable_id) || null;
    if (!parcial || b.almacen_id !== undefined) d.almacen_id = toInt(b.almacen_id) || null;
    if (!parcial || b.vence !== undefined) d.vence = fecha(b.vence);
    if (b.orden !== undefined) d.orden = Math.max(0, Math.min(1e6, toInt(b.orden) || 0));
    return d;
  }

  route('POST', '/api/kanban/tareas', async ({ user, body }) => {
    exigir(user);
    const d = datos(body, false);
    const { rows } = await query(`INSERT INTO logistica_tareas (titulo, detalle, columna, urgente, responsable_id, almacen_id, vence, orden, creado_por, hecho_en)
      VALUES ($1,$2,$3,$4,$5,$6,$7,COALESCE($8, (SELECT COALESCE(MAX(orden), 0) + 10 FROM logistica_tareas)),$9, CASE WHEN $3 = 'HECHO' THEN now() END) RETURNING id`,
    [d.titulo, d.detalle, d.columna, d.urgente, d.responsable_id, d.almacen_id, d.vence, d.orden ?? null, user.id]);
    return { id: Number(rows[0].id) };
  });

  route('PUT', '/api/kanban/tareas/:id', async ({ user, body, params }) => {
    exigir(user);
    const id = toInt(params.id);
    const d = datos(body, true);
    const campos = Object.keys(d); if (!campos.length) return { ok: true };
    const sets = campos.map((k, i) => `${k} = $${i + 2}`);
    if (d.columna) sets.push("movido_en = now()", `hecho_en = CASE WHEN $${campos.indexOf('columna') + 2} = 'HECHO' THEN COALESCE(hecho_en, now()) ELSE NULL END`);
    const { rows } = await query(`UPDATE logistica_tareas SET ${sets.join(', ')} WHERE id = $1 RETURNING id`, [id, ...campos.map((k) => d[k])]);
    if (!rows.length) fail(404, 'La tarea no existe');
    return { ok: true };
  });

  route('DELETE', '/api/kanban/tareas/:id', async ({ user, params }) => {
    exigir(user);
    await query('DELETE FROM logistica_tareas WHERE id = $1', [toInt(params.id)]);
    return { ok: true };
  });
};
