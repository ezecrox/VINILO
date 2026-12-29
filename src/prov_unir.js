'use strict';
// Única vez: une proveedores repetidos, borra los que no lo son y pasa los nombres a mayúscula.
const UNIR = [[9, 34, 'RED BOX', 'REDBOX'], [149, 158, 'Sanicer', 'Sani Cer'], [16, 57, 'PAILEMA SRL', 'PROMARK (PIALEMA)', 'PAILEMA SRL (PROMARK)'], [164, 165, 'Gran Mayorista de Bebidas', 'Gran Mayorista'], [88, 27, 'MANTENIMIENTO/LIMPIEZA', 'LIMPIEZA']];
const BORRAR = { 18: 'PRESTAMOS - ALQUILER BAR', 49: 'PRESTAMO BAR', 161: 'prueba api sinc', 163: 'X', 154: 'FUDO', 17: 'EMP - AGUS OTTA', 77: 'EMP - AGUSTIN O.', 25: 'EMP Federico', 150: 'EMP - FERGUS', 141: 'EMP - FERPA', 76: 'EMP - FRANCINA', 75: 'EMP - JUAN PABLO GATTI', 143: 'EMP - Leticia Barbieri', 86: 'EMP - LUCAS', 19: 'EMP Mariano Foresi', 70: 'EMP - Nerea', 73: 'EMP - Sofia', 535: 'EMP - TANIA' };
const REF = [['usuarios', 'proveedor_id'], ['ordenes_compra', 'proveedor_id'], ['movimientos', 'proveedor_id'], ['notificaciones', 'proveedor_id'], ['barriles', 'proveedor_id'], ['gastos_foto', 'prov_id'], ['gasto_pagos', 'prov_id']];
exports.crear = async (pool) => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    if (!(await c.query("INSERT INTO app_config (clave, valor) VALUES ('cp_prov_unir', '1') ON CONFLICT (clave) DO NOTHING RETURNING clave")).rowCount) { await c.query('ROLLBACK'); return; }
    const es = async (id, n) => (await c.query('SELECT 1 FROM proveedores WHERE id = $1 AND upper(nombre) = upper($2)', [id, n])).rowCount > 0;
    let u = 0, b = 0; const no = [];
    for (const [queda, sale, nq, ns, final] of UNIR) {
      if (!(await es(queda, nq)) || !(await es(sale, ns))) { no.push(ns); continue; }
      for (const [t, col] of REF) await c.query(`UPDATE ${t} SET ${col} = $1 WHERE ${col} = $2`, [queda, sale]);
      await c.query('DELETE FROM proveedores WHERE id = $1', [sale]); if (final) await c.query('UPDATE proveedores SET nombre = $2 WHERE id = $1', [queda, final]); u++;
    }
    for (const [id, n] of Object.entries(BORRAR)) {
      if (!(await es(id, n))) { no.push(n); continue; }
      let usado = false; for (const [t, col] of REF) if ((await c.query(`SELECT 1 FROM ${t} WHERE ${col} = $1 LIMIT 1`, [id])).rowCount) usado = true;
      if (usado) { no.push(n + ' (en uso)'); continue; }
      await c.query('DELETE FROM proveedores WHERE id = $1', [id]); b++;
    }
    const m = await c.query("UPDATE proveedores SET nombre = nombre WHERE nombre <> upper(btrim(regexp_replace(nombre, '\\s+', ' ', 'g')))");
    await c.query('COMMIT'); console.log(`Proveedores: ${u} unidos, ${b} borrados, ${m.rowCount} a mayúscula${no.length ? ` · sin tocar: ${no.join(', ')}` : ''}`);
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); console.error('prov_unir:', e.message); } finally { c.release(); }
};
