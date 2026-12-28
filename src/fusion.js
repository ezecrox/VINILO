// Unir productos repetidos (ADMIN): stock, mínimos, movimientos, conteos, recetas, costos y pedidos pasan al producto que queda.
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'y', 'x', 'en', 'al', 'a']);
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = (s) => norm(s).split(' ').filter((t) => t && !STOP.has(t));

// Similitud entre dos nombres: 1 = mismas palabras (ignorando "de", "la", etc.)
function similitud(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let inter = 0; for (const t of A) if (B.has(t)) inter++;
  const jac = inter / (A.size + B.size - inter);
  const contenido = inter / Math.min(A.size, B.size); // uno contenido en el otro
  return Math.max(jac, contenido >= 1 && Math.min(A.size, B.size) >= 2 ? 0.8 + 0.2 * jac : 0);
}

module.exports = function registrarFusion({ route, query, tx, fail, toInt }) {
  const soloAdmin = (user) => { if (user.rol !== 'ADMIN') fail(403, 'Solo el administrador puede fusionar productos'); };

  // Pares sugeridos: productos activos del mismo tipo con las mismas palabras en el nombre
  route('GET', '/api/productos/fusion/sugerencias', async ({ user }) => {
    soloAdmin(user);
    const { rows } = await query("SELECT id, codigo, nombre, categoria, unidad, COALESCE(tipo, 'PRODUCTO') AS tipo FROM productos WHERE activo ORDER BY id");
    const pares = [];
    for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
      if (rows[i].tipo !== rows[j].tipo) continue; const s = similitud(rows[i].nombre, rows[j].nombre);
      if (s >= 0.999) pares.push({ similitud: Math.round(s * 100), a: { ...rows[i], id: Number(rows[i].id) }, b: { ...rows[j], id: Number(rows[j].id) } });
    }
    return pares.sort((x, y) => y.similitud - x.similitud || x.a.nombre.localeCompare(y.a.nombre)).slice(0, 200);
  });

  // Fusiona "otro" dentro de "principal" (el principal conserva código, nombre y categoría)
  route('POST', '/api/productos/fusionar', async ({ user, body }) => {
    soloAdmin(user);
    const pid = toInt(body.principal_id), oid = toInt(body.otro_id);
    if (!Number.isInteger(pid) || !Number.isInteger(oid) || pid === oid) fail(400, 'Elegí dos productos distintos');
    return tx(async (c) => {
      const { rows } = await c.query('SELECT * FROM productos WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE', [`{${pid},${oid}}`]);
      const P = rows.find((r) => Number(r.id) === pid), O = rows.find((r) => Number(r.id) === oid);
      if (!P || !O) fail(404, 'Producto inexistente');
      const q = (sql, extra = []) => c.query(sql, [pid, oid, ...extra]);
      // Stock y mínimos: se suman / se toma el mayor
      await q(`INSERT INTO stock (almacen_id, producto_id, cantidad) SELECT almacen_id, $1, cantidad FROM stock WHERE producto_id = $2
               ON CONFLICT (almacen_id, producto_id) DO UPDATE SET cantidad = stock.cantidad + EXCLUDED.cantidad`);
      await c.query('DELETE FROM stock WHERE producto_id = $1', [oid]);
      await q(`INSERT INTO stock_minimos (almacen_id, producto_id, minimo) SELECT almacen_id, $1, minimo FROM stock_minimos WHERE producto_id = $2
               ON CONFLICT (almacen_id, producto_id) DO UPDATE SET minimo = GREATEST(stock_minimos.minimo, EXCLUDED.minimo)`);
      await c.query('DELETE FROM stock_minimos WHERE producto_id = $1', [oid]);
      // Sucursales: la unión de ambas
      await q('INSERT INTO producto_sucursales (producto_id, sucursal_id) SELECT $1, sucursal_id FROM producto_sucursales WHERE producto_id = $2 ON CONFLICT DO NOTHING');
      // Conteos: si el mismo conteo tiene los dos, se suman las cantidades contadas
      await q(`UPDATE conteo_items ci SET cantidad = CASE WHEN ci.cantidad IS NULL AND o.cantidad IS NULL THEN NULL ELSE coalesce(ci.cantidad,0) + coalesce(o.cantidad,0) END
               FROM conteo_items o WHERE ci.producto_id = $1 AND o.producto_id = $2 AND o.conteo_id = ci.conteo_id`);
      await q('DELETE FROM conteo_items o WHERE o.producto_id = $2 AND EXISTS (SELECT 1 FROM conteo_items x WHERE x.conteo_id = o.conteo_id AND x.producto_id = $1)');
      await q('UPDATE conteo_items SET producto_id = $1 WHERE producto_id = $2');
      // Recetas: como insumo; y la receta propia si el principal no tiene
      await q(`UPDATE receta_insumos r SET cantidad = r.cantidad + o.cantidad FROM receta_insumos o
               WHERE r.insumo_id = $1 AND o.insumo_id = $2 AND o.producto_id = r.producto_id`);
      await q('DELETE FROM receta_insumos o WHERE o.insumo_id = $2 AND EXISTS (SELECT 1 FROM receta_insumos x WHERE x.producto_id = o.producto_id AND x.insumo_id = $1)');
      await q('UPDATE receta_insumos SET insumo_id = $1 WHERE insumo_id = $2');
      await c.query('DELETE FROM receta_insumos WHERE producto_id = $1 AND insumo_id = $1', [pid]); // por si quedó como insumo de sí mismo
      const { rows: rp } = await c.query('SELECT 1 FROM recetas WHERE producto_id = $1', [pid]);
      if (!rp.length) {
        const { rows: ro } = await c.query('SELECT 1 FROM recetas WHERE producto_id = $1', [oid]);
        if (ro.length) {
          await q('INSERT INTO recetas (producto_id, rendimiento, instrucciones, actualizado_en) SELECT $1, rendimiento, instrucciones, actualizado_en FROM recetas WHERE producto_id = $2');
          await q('UPDATE receta_insumos SET producto_id = $1 WHERE producto_id = $2');
        }
      }
      // Historial: movimientos, pedidos, órdenes de compra e gastos
      await q('DELETE FROM gasto_costos o WHERE o.producto_id = $2 AND $1::int IS NOT NULL');
      const historial = {};
      for (const t of ['movimiento_items', 'pedido_items', 'oc_items', 'gasto_items', 'gasto_equivalencias']) {
        const r = await q(`UPDATE ${t} SET producto_id = $1 WHERE producto_id = $2 RETURNING 1`);
        historial[t] = r.rows.length;
      }
      const barras = P.codigo_barras || O.codigo_barras;
      await q('INSERT INTO producto_precios (producto_id, sucursal_id, precio) SELECT $1, sucursal_id, precio FROM producto_precios WHERE producto_id = $2 ON CONFLICT DO NOTHING');
      await q('UPDATE pos_venta_items SET producto_id = $1 WHERE producto_id = $2');
      await c.query('UPDATE productos SET codigo_barras = NULL WHERE id = $1', [oid]);
      await c.query(`UPDATE productos p SET codigo_barras = $2, categoria = coalesce(p.categoria, o.categoria), costo = coalesce(p.costo, o.costo),
          gestion_stock = p.gestion_stock OR o.gestion_stock, gestion_produccion = p.gestion_produccion OR o.gestion_produccion,
          alerta_vencimiento = p.alerta_vencimiento OR o.alerta_vencimiento, alerta_cuidado = p.alerta_cuidado OR o.alerta_cuidado, alerta_frio = p.alerta_frio OR o.alerta_frio,
          fecha_vencimiento = coalesce(p.fecha_vencimiento, o.fecha_vencimiento), nota_alerta = coalesce(nullif(p.nota_alerta, ''), o.nota_alerta), activo = p.activo OR o.activo
        FROM productos o WHERE p.id = $1 AND o.id = $3`, [pid, barras, oid]);
      await c.query('DELETE FROM productos WHERE id = $1', [oid]);
      console.log(`Unir productos por ${user.username}: #${oid} "${O.nombre}" → #${pid} "${P.nombre}"`);
      return { ok: true, id: pid, nombre: P.nombre, eliminado: O.nombre, historial };
    });
  });
};
module.exports.similitud = similitud;
