'use strict';
// Única vez: proveedores que en realidad son gastos. Se crean las categorías que faltan y salen de Proveedores.
const CATS = [['EVENTOS', 'OPERATIONAL-EXPENSES'], ['SOCIOS › JERO', null], ['SOCIOS › EZE', null]];
const SALEN = { 10: 'ALQUILER', 32: 'VARIOS', 41: 'ILUMINACION', 82: 'EVENTO GASTON', 74: 'EVENTO 4 GNERACION', 39: 'SOCIO - JERO', 15: 'SOCIOS - EZE', 88: 'MANTENIMIENTO/LIMPIEZA' };
const REF = [['usuarios', 'proveedor_id'], ['ordenes_compra', 'proveedor_id'], ['movimientos', 'proveedor_id'], ['notificaciones', 'proveedor_id'], ['barriles', 'proveedor_id'], ['gastos_foto', 'prov_id'], ['gasto_pagos', 'prov_id']];
exports.crear = async (pool) => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    if (!(await c.query("INSERT INTO app_config (clave, valor) VALUES ('cp_prov_gastos', '1') ON CONFLICT (clave) DO NOTHING RETURNING clave")).rowCount) { await c.query('ROLLBACK'); return; }
    for (const [n, f] of CATS) await c.query('INSERT INTO gasto_categorias (nombre, financiera) VALUES ($1, $2) ON CONFLICT (nombre) DO NOTHING', [n, f]);
    let b = 0; const no = [];
    for (const [id, n] of Object.entries(SALEN)) {
      let usado = false; for (const [t, col] of REF) if ((await c.query(`SELECT 1 FROM ${t} WHERE ${col} = $1 LIMIT 1`, [id])).rowCount) usado = true;
      if (usado) { no.push(n); continue; }
      b += (await c.query('DELETE FROM proveedores WHERE id = $1 AND nombre = $2', [id, n])).rowCount;
    }
    await c.query('COMMIT'); console.log(`Proveedores pasados a gastos: ${b}${no.length ? ` · en uso: ${no.join(', ')}` : ''}`);
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); console.error('prov_gastos:', e.message); } finally { c.release(); }
};
