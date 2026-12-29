'use strict';
// Única vez: rubro de cada proveedor cuando el nombre lo dice. Los demás quedan sin catalogar.
const R = require('./rubros');
const M = [[2, 60, 142, 153, 164, 62, 8, 137], [3, 120, 13], [38, 136, 5, 85, 78, 106], [113, 92, 65], [90, 31, 99], [103, 36, 26, 140], [139, 7, 72, 125, 47, 563], [111, 91, 33, 94, 56], [29, 152], [22, 81, 63, 124, 127, 144, 59, 97, 129],
  [145, 53, 148, 98, 135, 151, 23], [96, 122], [95, 52, 162, 105, 126], [84, 42, 68], [43, 134, 132, 133, 116, 108, 117, 115, 109, 79, 156], [54, 160, 28, 104, 55, 147, 100], [67, 110]];
exports.crear = async (pool) => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    if (!(await c.query("INSERT INTO app_config (clave, valor) VALUES ('cp_prov_rubros', '1') ON CONFLICT (clave) DO NOTHING RETURNING clave")).rowCount) { await c.query('ROLLBACK'); return; }
    let n = 0; for (let i = 0; i < R.length; i++) n += (await c.query('UPDATE proveedores SET rubro = $1 WHERE id = ANY($2) AND rubro IS NULL', [R[i], M[i]])).rowCount;
    await c.query('COMMIT'); console.log(`Proveedores catalogados: ${n}`);
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); console.error('prov_rubros:', e.message); } finally { c.release(); }
};
