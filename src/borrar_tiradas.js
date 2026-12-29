'use strict';
// Única vez: borra las cervezas tiradas viejas, ya desactivadas (ahora salen de las canillas).
// Si alguna quedó usada en un historial, la base no deja borrarla y no se toca.
exports.crear = async (pool) => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const g = await c.query("INSERT INTO app_config (clave, valor) VALUES ('cp_borrar_tiradas', '1') ON CONFLICT (clave) DO NOTHING RETURNING clave");
    if (!g.rowCount) { await c.query('ROLLBACK'); return; }
    const ids = [661, 660, 655, 673, 672, 731, 705, 627, 427, 430, 304, 315, 309, 519, 711, 540, 520, 676, 678, 675, 605, 606, 457, 629, 626, 547, 546, 545, 633, 577];
    const { rows } = await c.query(`SELECT id, nombre FROM productos WHERE id = ANY($1) AND NOT activo AND categoria = 'BEBIDAS / CERVEZAS EN CANILLA'
      AND id NOT IN (SELECT producto_id FROM canilla_productos WHERE propio)`, [ids]);
    let n = 0; const no = [];
    for (const p of rows) {
      await c.query('SAVEPOINT p');
      try { await c.query('DELETE FROM stock WHERE producto_id = $1 AND cantidad = 0', [p.id]); await c.query('DELETE FROM productos WHERE id = $1', [p.id]); n++; } catch (e) { await c.query('ROLLBACK TO p'); no.push(`${p.id} ${p.nombre}: ${e.message}`); }
    }
    await c.query('COMMIT'); console.log(`Cervezas tiradas viejas borradas: ${n} de ${ids.length}${no.length ? ` · quedaron: ${no.join(' | ')}` : ''}`);
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); console.error('borrar_tiradas:', e.message); } finally { c.release(); }
};
