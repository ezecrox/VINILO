// Categorías y subcategorías de productos e ingredientes (dos niveles, separadas por tipo).
// El producto guarda el texto "Categoría / Subcategoría" en productos.categoria, que es lo que usan
// el POS, los filtros y los reportes; esta tabla ordena ese texto y permite renombrar, mover y borrar.
const TIPOS = ['PRODUCTO', 'INGREDIENTE'];
const SEP = ' / ';
// Categoría general (nivel superior), solo para productos: ordena las categorías; no cambia el texto que guarda el producto
const GRUPOS = ['ENTRANTES', 'PRINCIPAL', 'POSTRE', 'BEBIDAS', 'EVENTOS', 'ENVIOS', 'OTROS'];

function partir(texto) {
  const t = String(texto || '').trim();
  if (!t) return null;
  const i = t.indexOf(SEP);
  return i < 0 ? { cat: t.slice(0, 60), sub: null } : { cat: t.slice(0, i).trim().slice(0, 60), sub: t.slice(i + SEP.length).trim().slice(0, 60) || null };
}
const ruta = (cat, sub) => (sub ? `${cat}${SEP}${sub}` : cat).slice(0, 80);

module.exports = function categorias({ route, query, tx, fail, permitir, toInt, str }) {
  const tipoOk = (t) => (TIPOS.includes(String(t || '').toUpperCase()) ? String(t).toUpperCase() : 'PRODUCTO');

  const grupoOk = (tipo, g) => { if (tipo !== 'PRODUCTO' || g == null || g === '') return null; const x = String(g).toUpperCase(); if (!GRUPOS.includes(x)) fail(400, 'Categoría general inválida'); return x; };

  // Toda categoría usada por algún producto existe en la tabla 
  async function sincronizar(db = { query }) {
    const { rows } = await db.query("SELECT DISTINCT COALESCE(NULLIF(tipo, ''), 'PRODUCTO') AS tipo, categoria FROM productos WHERE categoria IS NOT NULL AND categoria <> ''");
    for (const r of rows) {
      const p = partir(r.categoria); if (!p) continue;
      const tipo = tipoOk(r.tipo);
      const padre = await asegurar(db, tipo, p.cat, null);
      if (p.sub) await asegurar(db, tipo, p.sub, padre);
    }
  }
  async function asegurar(db, tipo, nombre, padreId) {
    const { rows } = await db.query('SELECT id FROM categorias WHERE tipo = $1 AND COALESCE(padre_id, 0) = $2 AND lower(nombre) = lower($3)', [tipo, padreId || 0, nombre]);
    if (rows[0]) return Number(rows[0].id);
    const { rows: n } = await db.query('INSERT INTO categorias (tipo, nombre, padre_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id', [tipo, nombre, padreId]);
    if (n[0]) return Number(n[0].id);
    const { rows: o } = await db.query('SELECT id FROM categorias WHERE tipo = $1 AND COALESCE(padre_id, 0) = $2 AND lower(nombre) = lower($3)', [tipo, padreId || 0, nombre]);
    return Number(o[0].id);
  }
  async function arbol(tipo) {
    await sincronizar();
    const { rows } = await query('SELECT id, tipo, nombre, padre_id, orden, objetivo_costo, grupo FROM categorias WHERE tipo = $1 ORDER BY orden, lower(nombre)', [tipo]);
    const { rows: cuenta } = await query('SELECT categoria, count(*)::int AS n, count(*) FILTER (WHERE activo)::int AS activos FROM productos WHERE COALESCE(tipo, \'PRODUCTO\') = $1 AND categoria IS NOT NULL GROUP BY categoria', [tipo]);
    const nPor = new Map(cuenta.map((c) => [c.categoria, Number(c.activos)]));
    const padres = rows.filter((r) => !r.padre_id).map((r) => ({ id: Number(r.id), nombre: r.nombre, orden: Number(r.orden), grupo: r.grupo || null, objetivo_costo: r.objetivo_costo == null ? null : Number(r.objetivo_costo), productos: nPor.get(r.nombre) || 0, subs: [] }));
    const porId = new Map(padres.map((p) => [p.id, p]));
    for (const r of rows.filter((x) => x.padre_id)) {
      const p = porId.get(Number(r.padre_id)); if (!p) continue;
      p.subs.push({ id: Number(r.id), nombre: r.nombre, orden: Number(r.orden), grupo: r.grupo || null, objetivo_costo: r.objetivo_costo == null ? null : Number(r.objetivo_costo), productos: nPor.get(ruta(p.nombre, r.nombre)) || 0 });
    }
    padres.forEach((p) => { p.total = p.productos + p.subs.reduce((a, s) => a + s.productos, 0); });
    return padres;
  }
  async function leer(db, id) {
    const { rows } = await db.query('SELECT c.*, p.nombre AS padre_nombre FROM categorias c LEFT JOIN categorias p ON p.id = c.padre_id WHERE c.id = $1', [id]);
    if (!rows[0]) fail(404, 'Categoría inexistente');
    const c = rows[0];
    return { ...c, id: Number(c.id), padre_id: c.padre_id ? Number(c.padre_id) : null, ruta: c.padre_id ? ruta(c.padre_nombre, c.nombre) : c.nombre };
  }
  // Cambia el texto de categoría en productos y en la configuración del POS; deja un alias con el nombre viejo
  async function renombrarRuta(db, tipo, de, a) {
    if (de === a) return 0;
    const { rows: mov } = await db.query('UPDATE productos SET categoria = $3, actualizado_en = now() WHERE COALESCE(tipo, \'PRODUCTO\') = $1 AND categoria = $2 RETURNING id', [tipo, de, a]);
    if (tipo === 'PRODUCTO' && a) {
      await db.query('UPDATE pos_categorias SET categoria = $2 WHERE categoria = $1 AND NOT EXISTS (SELECT 1 FROM pos_categorias WHERE categoria = $2)', [de, a]).catch(() => {});
      await db.query('UPDATE pos_categorias_suc s SET categoria = $2 WHERE categoria = $1 AND NOT EXISTS (SELECT 1 FROM pos_categorias_suc x WHERE x.sucursal_id = s.sucursal_id AND x.categoria = $2)', [de, a]).catch(() => {});
    }
    await db.query('INSERT INTO categoria_alias (tipo, de, a) VALUES ($1,$2,$3) ON CONFLICT (tipo, de) DO UPDATE SET a = EXCLUDED.a', [tipo, de, a]);
    await db.query('UPDATE categoria_alias SET a = $3 WHERE tipo = $1 AND a = $2', [tipo, de, a]);
    await db.query('DELETE FROM categoria_alias WHERE tipo = $1 AND de = $2 AND a = $2', [tipo, a]);
    return mov.length;
  }

  route('GET', '/api/categorias', async ({ user, url }) => {
    permitir(user, 'verProductos');
    const tipo = tipoOk(url.searchParams.get('tipo'));
    return { tipo, grupos: tipo === 'PRODUCTO' ? GRUPOS : [], categorias: await arbol(tipo) };
  });

  route('POST', '/api/categorias', async ({ user, body }) => {
    permitir(user, 'productos');
    const tipo = tipoOk(body.tipo), nombre = str(body.nombre, 60);
    if (!nombre) fail(400, 'Poné el nombre de la categoría');
    if (nombre.includes('/')) fail(400, 'El nombre no puede tener "/"');
    let padre = null;
    if (body.padre_id) { padre = await leer({ query }, toInt(body.padre_id)); if (padre.padre_id) fail(400, 'Solo hay dos niveles: categoría y subcategoría'); if (padre.tipo !== tipo) fail(400, 'La categoría padre es de otro tipo'); }
    const { rows } = await query('SELECT 1 FROM categorias WHERE tipo = $1 AND COALESCE(padre_id, 0) = $2 AND lower(nombre) = lower($3)', [tipo, padre ? padre.id : 0, nombre]);
    if (rows.length) fail(409, 'Ya existe una categoría con ese nombre');
    const obj = body.objetivo_costo === '' || body.objetivo_costo == null ? null : Number(body.objetivo_costo);
    await query('DELETE FROM categoria_alias WHERE tipo = $1 AND de = $2', [tipo, padre ? ruta(padre.nombre, nombre) : nombre]);
    const { rows: n } = await query('INSERT INTO categorias (tipo, nombre, padre_id, objetivo_costo, grupo) VALUES ($1,$2,$3,$4,$5) RETURNING id', [tipo, nombre, padre ? padre.id : null, Number.isFinite(obj) ? obj : null, grupoOk(tipo, body.grupo)]);
    return { id: Number(n[0].id) };
  });

  route('PUT', '/api/categorias/:id', async ({ user, body, params }) => {
    permitir(user, 'productos');
    return tx(async (db) => {
      const c = await leer(db, toInt(params.id));
      const nombre = body.nombre === undefined ? c.nombre : str(body.nombre, 60);
      if (!nombre) fail(400, 'Poné el nombre de la categoría');
      if (nombre !== c.nombre && nombre.includes('/')) fail(400, 'El nombre no puede tener "/"');
      // Mover: una subcategoría puede pasar a otra categoría o volverse categoría principal
      let padreId = c.padre_id;
      if (body.padre_id !== undefined) {
        padreId = body.padre_id ? toInt(body.padre_id) : null;
        if (padreId) {
          const p = await leer(db, padreId);
          if (p.padre_id) fail(400, 'Solo hay dos niveles: categoría y subcategoría');
          if (p.tipo !== c.tipo) fail(400, 'La categoría padre es de otro tipo');
          if (p.id === c.id) fail(400, 'Una categoría no puede ser su propia subcategoría');
          const { rows: hijos } = await db.query('SELECT 1 FROM categorias WHERE padre_id = $1 LIMIT 1', [c.id]);
          if (hijos.length) fail(400, 'Esta categoría tiene subcategorías: no se puede convertir en subcategoría');
        }
      }
      const { rows: dup } = await db.query('SELECT 1 FROM categorias WHERE tipo = $1 AND COALESCE(padre_id, 0) = $2 AND lower(nombre) = lower($3) AND id <> $4', [c.tipo, padreId || 0, nombre, c.id]);
      if (dup.length) fail(409, 'Ya existe una categoría con ese nombre ahí');
      const obj = body.objetivo_costo === undefined ? c.objetivo_costo : (body.objetivo_costo === '' || body.objetivo_costo == null ? null : Number(body.objetivo_costo));
      if (obj != null && !(Number(obj) > 0 && Number(obj) < 100)) fail(400, 'El costo objetivo va entre 1 y 99 %');
      const orden = body.orden === undefined ? c.orden : (toInt(body.orden) || 100);
      const grupo = body.grupo === undefined ? c.grupo : grupoOk(c.tipo, body.grupo);
      await db.query('UPDATE categorias SET nombre = $2, padre_id = $3, objetivo_costo = $4, orden = $5, grupo = $6 WHERE id = $1', [c.id, nombre, padreId, obj, orden, grupo]);
      // Textos de los productos
      let padreNombre = null;
      if (padreId) { const { rows } = await db.query('SELECT nombre FROM categorias WHERE id = $1', [padreId]); padreNombre = rows[0].nombre; }
      const nueva = padreNombre ? ruta(padreNombre, nombre) : nombre;
      let movidos = await renombrarRuta(db, c.tipo, c.ruta, nueva);
      if (!c.padre_id) {
        const { rows: subs } = await db.query('SELECT nombre FROM categorias WHERE padre_id = $1', [c.id]);
        for (const s of subs) movidos += await renombrarRuta(db, c.tipo, ruta(c.ruta, s.nombre), ruta(nueva, s.nombre));
      }
      return { ok: true, ruta: nueva, productos: movidos };
    });
  });

  // Borrar: los productos pasan a otra categoría (o a la categoría padre, o quedan sin categoría)
  route('DELETE', '/api/categorias/:id', async ({ user, body, params, url }) => {
    permitir(user, 'productos');
    const destinoId = toInt((body && body.mover_a) || url.searchParams.get('mover_a'));
    return tx(async (db) => {
      const c = await leer(db, toInt(params.id));
      const { rows: subs } = await db.query('SELECT nombre FROM categorias WHERE padre_id = $1', [c.id]);
      if (subs.length) fail(400, `Tiene ${subs.length} ${subs.length === 1 ? 'subcategoría' : 'subcategorías'}: borralas o movelas primero`);
      let destino = null;
      if (destinoId) { const d = await leer(db, destinoId); if (d.tipo !== c.tipo) fail(400, 'La categoría destino es de otro tipo'); if (d.id === c.id) fail(400, 'Elegí otra categoría'); destino = d.ruta; }
      else if (c.padre_id) destino = c.padre_nombre;
      const { rows: mov } = await db.query('UPDATE productos SET categoria = $3, actualizado_en = now() WHERE COALESCE(tipo, \'PRODUCTO\') = $1 AND categoria = $2 RETURNING id', [c.tipo, c.ruta, destino]);
      await db.query('INSERT INTO categoria_alias (tipo, de, a) VALUES ($1,$2,$3) ON CONFLICT (tipo, de) DO UPDATE SET a = EXCLUDED.a', [c.tipo, c.ruta, destino]);
      await db.query('DELETE FROM categorias WHERE id = $1', [c.id]);
      return { ok: true, productos: mov.length, destino };
    });
  });

  return { sincronizar, partir, ruta };
};
module.exports.partir = partir;
module.exports.ruta = ruta;

// Traduce los nombres viejos de categorías renombradas
module.exports.cargarAlias = async function cargarAlias(pool, tipo) {
  try {
    const { rows } = await pool.query('SELECT de, a FROM categoria_alias WHERE tipo = $1', [tipo]);
    const m = new Map(rows.map((r) => [r.de, r.a]));
    return (cat) => (cat && m.has(cat) ? m.get(cat) : cat);
  } catch (_) { return (cat) => cat; }
};
