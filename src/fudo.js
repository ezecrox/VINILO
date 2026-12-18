// Integración con Fudo (https://dev.fu.do/api/): sincroniza proveedores y productos Fudo -> Vinilo.
// Variables de entorno: FUDO_API_KEY, FUDO_API_SECRET (obligatorias para activar),
// FUDO_SYNC_MINUTES (default 30, 0 = solo manual), FUDO_AUTH_URL y FUDO_API_URL (opcionales).
const AUTH_URL = process.env.FUDO_AUTH_URL || 'https://auth.fu.do/api';
const API_URL = (process.env.FUDO_API_URL || 'https://api.fu.do/v1alpha1').replace(/\/$/, '');
const PAGE_SIZE = 100;

const configurado = () => !!(process.env.FUDO_API_KEY && process.env.FUDO_API_SECRET);

let tokenCache = null; // { token, exp }
const enCurso = {};

async function obtenerToken() {
  const ahora = Math.floor(Date.now() / 1000);
  if (tokenCache && tokenCache.exp - 300 > ahora) return tokenCache.token;
  const res = await fetch(AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ apiKey: process.env.FUDO_API_KEY, apiSecret: process.env.FUDO_API_SECRET }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Fudo rechazó las credenciales (HTTP ${res.status}). Revisá FUDO_API_KEY y FUDO_API_SECRET.`);
  const data = await res.json();
  if (!data.token) throw new Error('Fudo no devolvió un token');
  tokenCache = { token: data.token, exp: Number(data.exp) || ahora + 23 * 3600 };
  return tokenCache.token;
}

async function fudoGet(path, params, reintento = true) {
  const token = await obtenerToken();
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${API_URL}${path}${qs ? '?' + qs : ''}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(30000),
  });
  if (res.status === 401 && reintento) { tokenCache = null; return fudoGet(path, params, false); }
  if (res.status === 403) {
    const que = path.includes('provider') ? 'Proveedores' : path.includes('ingredient') ? 'Ingredientes' : 'Productos';
    throw new Error(`Fudo denegó el acceso (403): el usuario de Fudo dueño de la apiKey no tiene permiso para ver ${que}. `
      + `En Fudo, asignale un rol con acceso a ${que} (por ejemplo Administrador) y volvé a sincronizar.`);
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Fudo respondió HTTP ${res.status} en ${path}: ${txt.slice(0, 200)}`);
  }
  return res.json();
}

async function listarTodo(path, extra = {}) {
  const todos = [];
  for (let page = 1; page <= 500; page++) {
    const data = await fudoGet(path, { 'page[size]': PAGE_SIZE, 'page[number]': page, sort: 'id', ...extra });
    const lote = Array.isArray(data.data) ? data.data : [];
    todos.push(...lote);
    if (lote.length < PAGE_SIZE) break;
  }
  return todos;
}
const listarProveedoresFudo = () => listarTodo('/providers');

// Fudo guarda la dirección como JSON ["calle","número","piso","ciudad"] o como texto
function direccionLegible(v) {
  if (!v) return null;
  const s = String(v).trim();
  if (s.startsWith('[')) {
    try {
      const p = JSON.parse(s).filter((x) => x !== null && String(x).trim() !== '').map(String);
      if (!p.length) return null;
      return [p.slice(0, 2).join(' '), ...p.slice(2)].join(', ').slice(0, 200);
    } catch (_) { /* texto común */ }
  }
  return s.slice(0, 200) || null;
}

const limpio = (v, max) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).replace(/\s+/g, ' ').trim().slice(0, max));
const IGNORAR = new Set(['cash_count', 'proveedor ejemplo']); // registros técnicos / de ejemplo de Fudo

/** Sincroniza proveedores. Devuelve el resumen y lo registra en fudo_sync_log. */
async function sincronizarProveedores(pool, origen = 'MANUAL') {
  if (!configurado()) throw new Error('La integración con Fudo no está configurada (faltan FUDO_API_KEY y FUDO_API_SECRET en Render).');
  if (enCurso.proveedores) return enCurso.proveedores; // evita dos sincronizaciones simultáneas
  enCurso.proveedores = (async () => {
    const { rows: lg } = await pool.query("INSERT INTO fudo_sync_log (entidad, origen) VALUES ('proveedores', $1) RETURNING id", [origen]);
    const logId = lg[0].id;
    const r = { leidos: 0, creados: 0, actualizados: 0, desactivados: 0, avisos: [] };
    try {
      const remotos = await listarProveedoresFudo();
      r.leidos = remotos.length;
      const vistos = new Set();
      for (const item of remotos) {
        const fid = String(item.id);
        const a = item.attributes || {};
        const nombre = limpio(a.name, 150);
        if (!nombre || IGNORAR.has(nombre.toLowerCase())) continue;
        vistos.add(fid);
        let telefono = limpio(a.phone, 50);
        let cuit = limpio(a.fiscalNumber, 20);
        // Algunos proveedores tienen el teléfono (236…) cargado como Nro. fiscal en Fudo
        if (cuit && /^236\d{7}$/.test(cuit.replace(/\D/g, '')) && !telefono) { telefono = cuit; cuit = null; }
        const comentario = a.comment ? limpio(String(a.comment).split(/\s*\n\s*/).filter(Boolean).join(' / '), 1000) : null;
        const datos = {
          nombre, email: limpio(a.email, 150), telefono, direccion: direccionLegible(a.address),
          cuit, comentario, activo: a.active !== false,
        };
        // 1) por fudo_id  2) por nombre (sin vínculo previo)
        let { rows } = await pool.query('SELECT * FROM proveedores WHERE fudo_id = $1', [fid]);
        if (!rows.length) {
          ({ rows } = await pool.query('SELECT * FROM proveedores WHERE fudo_id IS NULL AND lower(trim(nombre)) = lower($1)', [nombre]));
        }
        try {
          if (rows.length) {
            const p = rows[0];
            const cambia = p.fudo_id !== fid || p.nombre !== datos.nombre || (p.email || null) !== datos.email || (p.telefono || null) !== datos.telefono
              || (p.direccion || null) !== datos.direccion || (p.cuit || null) !== datos.cuit || (p.comentario || null) !== datos.comentario
              || (p.activo === true || p.activo === 't') !== datos.activo;
            if (cambia) {
              await pool.query(
                `UPDATE proveedores SET fudo_id=$2, nombre=$3, email=$4, telefono=$5, direccion=$6, cuit=$7, comentario=$8, activo=$9, fudo_sync_en=now()
                 WHERE id=$1`, [p.id, fid, datos.nombre, datos.email, datos.telefono, datos.direccion, datos.cuit, datos.comentario, datos.activo]);
              r.actualizados++;
            }
          } else {
            await pool.query(
              `INSERT INTO proveedores (fudo_id, nombre, email, telefono, direccion, cuit, comentario, activo, fudo_sync_en)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())`,
              [fid, datos.nombre, datos.email, datos.telefono, datos.direccion, datos.cuit, datos.comentario, datos.activo]);
            r.creados++;
          }
        } catch (e) {
          if (e.code === '23505' || /duplicate|unique/i.test(e.message)) r.avisos.push(`"${nombre}" (Fudo ${fid}): ya existe otro proveedor con ese nombre`);
          else throw e;
        }
      }
      // Borrados en Fudo -> inactivos (solo si la lectura vino completa)
      if (remotos.length) {
        const { rows: locales } = await pool.query('SELECT id, fudo_id FROM proveedores WHERE fudo_id IS NOT NULL AND activo');
        for (const p of locales) {
          if (!vistos.has(String(p.fudo_id))) {
            await pool.query('UPDATE proveedores SET activo = FALSE, fudo_sync_en = now() WHERE id = $1', [p.id]);
            r.desactivados++;
          }
        }
      }
      await pool.query(
        'UPDATE fudo_sync_log SET fin=now(), ok=TRUE, leidos=$2, creados=$3, actualizados=$4, desactivados=$5, detalle=$6 WHERE id=$1',
        [logId, r.leidos, r.creados, r.actualizados, r.desactivados, r.avisos.join('\n') || null]);
      console.log(`Fudo proveedores (${origen}): ${r.leidos} leídos, ${r.creados} nuevos, ${r.actualizados} actualizados, ${r.desactivados} desactivados`);
      return r;
    } catch (e) {
      await pool.query('UPDATE fudo_sync_log SET fin=now(), ok=FALSE, detalle=$2 WHERE id=$1', [logId, String(e.message).slice(0, 1000)]).catch(() => {});
      console.error('Error sincronizando con Fudo:', e.message);
      throw e;
    }
  })();
  try { return await enCurso.proveedores; } finally { enCurso.proveedores = null; }
}

// ---------- Productos ----------
async function listarCon(get, path) {
  const todos = [];
  for (let page = 1; page <= 500; page++) {
    const data = await get(path, { 'page[size]': PAGE_SIZE, 'page[number]': page, sort: 'id' });
    const lote = Array.isArray(data.data) ? data.data : [];
    todos.push(...lote);
    if (lote.length < PAGE_SIZE) break;
  }
  return todos;
}
// Sucursal de cada cuenta de Fudo (por nombre, o fijada por variable de entorno)
async function sucursalDeCuenta(pool, cuenta) {
  const env = cuenta === 'bar' ? process.env.FUDO_BAR_SUCURSAL_ID : process.env.FUDO_SUCURSAL_ID;
  if (env) return Number(env);
  const patron = cuenta === 'bar' ? '%BAR%' : '%GALP%';
  const { rows } = await pool.query('SELECT id FROM sucursales WHERE nombre ILIKE $1 ORDER BY id LIMIT 1', [patron]);
  return rows[0] ? Number(rows[0].id) : null;
}
const normNombre = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
async function categoriasFudo(get = null) {
  const cats = get ? await listarCon(get, '/product-categories') : await listarTodo('/product-categories');
  const porId = new Map(cats.map((c) => [String(c.id), {
    nombre: limpio(c.attributes && c.attributes.name, 90),
    padre: c.relationships && c.relationships.parentCategory && c.relationships.parentCategory.data ? String(c.relationships.parentCategory.data.id) : null,
  }]));
  const etiqueta = (id) => {
    const c = porId.get(String(id));
    if (!c) return null;
    const padre = c.padre && porId.get(c.padre);
    return (padre && padre.nombre ? `${padre.nombre} / ${c.nombre}` : c.nombre || '').slice(0, 80) || null;
  };
  return etiqueta;
}

/** Sincroniza productos Fudo -> Vinilo: nombre, categoría y activo. No toca stock, unidad ni alertas. */
// Precio de venta de Fudo → precio del POS propio en esa sucursal
async function guardarPrecio(pool, col, fid, sucursalId, price) {
  const precio = Number(price);
  if (!sucursalId || price == null || !Number.isFinite(precio) || precio < 0) return;
  await pool.query(`INSERT INTO producto_precios (producto_id, sucursal_id, precio) SELECT id, $2, $3 FROM productos WHERE ${col} = $1
    ON CONFLICT (producto_id, sucursal_id) DO UPDATE SET precio = EXCLUDED.precio, actualizado_en = now() WHERE producto_precios.precio <> EXCLUDED.precio`, [fid, sucursalId, precio]).catch(() => {});
}
async function sincronizarProductos(pool, origen = 'MANUAL') {
  if (!configurado()) throw new Error('La integración con Fudo no está configurada (faltan FUDO_API_KEY y FUDO_API_SECRET en Render).');
  if (enCurso.productos) return enCurso.productos;
  enCurso.productos = (async () => {
    const { rows: lg } = await pool.query("INSERT INTO fudo_sync_log (entidad, origen) VALUES ('productos', $1) RETURNING id", [origen]);
    const logId = lg[0].id;
    const r = { leidos: 0, creados: 0, actualizados: 0, desactivados: 0, avisos: [] };
    try {
      let etiqueta = () => null;
      const aliasCat = await require('./categorias').cargarAlias(pool, 'PRODUCTO');
      try { etiqueta = await categoriasFudo(); } catch (e) { r.avisos.push(`Categorías no disponibles: ${e.message}`); }
      const remotos = await listarTodo('/products');
      r.leidos = remotos.length;
      const vistos = new Set();
      const sucPrecio = await sucursalDeCuenta(pool, 'galpon').catch(() => null);
      for (const item of remotos) {
        const fid = String(item.id);
        const a = item.attributes || {};
        const nombre = limpio(a.name, 200);
        if (!nombre) continue;
        vistos.add(fid);
        const rel = item.relationships && item.relationships.productCategory && item.relationships.productCategory.data;
        const categoria = aliasCat(rel ? etiqueta(rel.id) : null);
        const activo = a.active !== false;
        // 1) por fudo_id  2) producto sin vínculo cuyo código es el ID de Fudo
        let { rows } = await pool.query('SELECT * FROM productos WHERE fudo_id = $1', [fid]);
        if (!rows.length) ({ rows } = await pool.query('SELECT * FROM productos WHERE fudo_id IS NULL AND codigo = $1', [fid]));
        if (rows.length) {
          const p = rows[0];
          const nuevaCat = categoria || p.categoria; // si Fudo no informa categoría, se conserva
          const pend = p.descripcion_pendiente === true || p.descripcion_pendiente === 't';
          const nuevaDesc = 'description' in a && !pend ? (limpio(a.description, 2000) || null) : (p.descripcion || null);
          const cambia = p.fudo_id !== fid || p.nombre !== nombre || (p.categoria || null) !== (nuevaCat || null)
            || (p.activo === true || p.activo === 't') !== activo || (p.descripcion || null) !== nuevaDesc;
          if (cambia) {
            await pool.query('UPDATE productos SET fudo_id=$2, nombre=$3, categoria=$4, activo=$5, descripcion=$6, fudo_sync_en=now(), actualizado_en=now() WHERE id=$1',
              [p.id, fid, nombre, nuevaCat, activo, nuevaDesc]);
            r.actualizados++;
          }
        } else {
          // Código interno = ID de Fudo (como el maestro inicial); si está ocupado por un producto propio, se usa F<ID>
          const { rows: ocupado } = await pool.query('SELECT 1 FROM productos WHERE codigo = $1', [fid]);
          const codigo = ocupado.length ? `F${fid}` : fid;
          try {
            await pool.query(
              `INSERT INTO productos (codigo, nombre, categoria, unidad, activo, fudo_id, descripcion, fudo_sync_en) VALUES ($1,$2,$3,'UN',$4,$5,$6,now())`,
              [codigo, nombre, categoria, activo, fid, limpio(a.description, 2000) || null]);
            r.creados++;
          } catch (e) {
            if (e.code === '23505' || /duplicate|unique/i.test(e.message)) r.avisos.push(`"${nombre}" (Fudo ${fid}): código ${codigo} en uso`);
            else throw e;
          }
        }
        await guardarPrecio(pool, 'fudo_id', fid, sucPrecio, a.price);
      }
      // Todos los productos del Fudo del Galpón quedan en su sucursal
      const sucG = await sucursalDeCuenta(pool, 'galpon');
      if (sucG) await pool.query('INSERT INTO producto_sucursales (producto_id, sucursal_id) SELECT id, $1 FROM productos WHERE fudo_id IS NOT NULL ON CONFLICT DO NOTHING', [sucG]);
      if (remotos.length) {
        const { rows: locales } = await pool.query('SELECT id, fudo_id FROM productos WHERE fudo_id IS NOT NULL AND activo');
        for (const p of locales) {
          if (!vistos.has(String(p.fudo_id))) {
            await pool.query('UPDATE productos SET activo = FALSE, fudo_sync_en = now(), actualizado_en = now() WHERE id = $1', [p.id]);
            r.desactivados++;
          }
        }
      }
      await pool.query(
        'UPDATE fudo_sync_log SET fin=now(), ok=TRUE, leidos=$2, creados=$3, actualizados=$4, desactivados=$5, detalle=$6 WHERE id=$1',
        [logId, r.leidos, r.creados, r.actualizados, r.desactivados, r.avisos.join('\n') || null]);
      console.log(`Fudo productos (${origen}): ${r.leidos} leídos, ${r.creados} nuevos, ${r.actualizados} actualizados, ${r.desactivados} desactivados`);
      return r;
    } catch (e) {
      await pool.query('UPDATE fudo_sync_log SET fin=now(), ok=FALSE, detalle=$2 WHERE id=$1', [logId, String(e.message).slice(0, 1000)]).catch(() => {});
      console.error('Error sincronizando productos con Fudo:', e.message);
      throw e;
    }
  })();
  try { return await enCurso.productos; } finally { enCurso.productos = null; }
}

/** Productos del Fudo de VINILO BAR: se vinculan por nombre con los existentes; los que solo existen en el BAR se crean. */
async function sincronizarProductosBar(pool, origen = 'MANUAL') {
  const cta = cuentasTablero().find((c) => c.id === 'bar');
  if (!cta) throw new Error('Falta configurar el Fudo de VINILO BAR (FUDO_BAR_API_KEY y FUDO_BAR_API_SECRET en Render).');
  if (enCurso.productosBar) return enCurso.productosBar;
  enCurso.productosBar = (async () => {
    const { rows: lg } = await pool.query("INSERT INTO fudo_sync_log (entidad, origen) VALUES ('productos_bar', $1) RETURNING id", [origen]);
    const logId = lg[0].id;
    const r = { leidos: 0, creados: 0, actualizados: 0, vinculados: 0, desactivados: 0, avisos: [] };
    try {
      const suc = await sucursalDeCuenta(pool, 'bar');
      if (!suc) throw new Error('No encontré la sucursal VINILO BAR en Parametrización → Sucursales');
      let etiqueta = () => null;
      const aliasCat = await require('./categorias').cargarAlias(pool, 'PRODUCTO');
      try { etiqueta = await categoriasFudo(cta.get); } catch (e) { r.avisos.push(`Categorías del BAR no disponibles: ${e.message}`); }
      const remotos = await listarCon(cta.get, '/products');
      r.leidos = remotos.length;
      // Índice por nombre de los productos que todavía no están vinculados al BAR
      const { rows: libres } = await pool.query("SELECT id, nombre FROM productos WHERE fudo_bar_id IS NULL AND tipo <> 'INGREDIENTE'");
      const porNombre = new Map();
      for (const p of libres) { const k = normNombre(p.nombre); porNombre.set(k, porNombre.has(k) ? null : p); } // null = nombre repetido, no se adivina
      const vistos = new Set();
      for (const item of remotos) {
        const fid = String(item.id), a = item.attributes || {};
        const nombre = limpio(a.name, 200); if (!nombre) continue;
        vistos.add(fid);
        const rel = item.relationships && item.relationships.productCategory && item.relationships.productCategory.data;
        const categoria = aliasCat(rel ? etiqueta(rel.id) : null); const activo = a.active !== false;
        let { rows } = await pool.query('SELECT * FROM productos WHERE fudo_bar_id = $1', [fid]);
        let p = rows[0];
        if (!p) {
          const cand = porNombre.get(normNombre(nombre));
          if (cand) { await pool.query('UPDATE productos SET fudo_bar_id = $2, actualizado_en = now() WHERE id = $1', [cand.id, fid]); porNombre.delete(normNombre(nombre)); r.vinculados++; p = { ...cand, fudo_id: 'x' }; }
        }
        if (p) {
          // Si el producto es solo del BAR (no viene del Galpón), el BAR manda en nombre, categoría y activo
          if (!p.fudo_id) {
            const nuevaCat = categoria || p.categoria;
            const pend = p.descripcion_pendiente === true || p.descripcion_pendiente === 't';
            const nuevaDesc = 'description' in a && !pend ? (limpio(a.description, 2000) || null) : (p.descripcion || null);
            if (p.nombre !== nombre || (p.categoria || null) !== (nuevaCat || null) || (p.activo === true || p.activo === 't') !== activo || (p.descripcion || null) !== nuevaDesc) {
              await pool.query('UPDATE productos SET nombre=$2, categoria=$3, activo=$4, descripcion=$5, fudo_sync_en=now(), actualizado_en=now() WHERE id=$1', [p.id, nombre, nuevaCat, activo, nuevaDesc]);
              r.actualizados++;
            }
          }
          await pool.query('INSERT INTO producto_sucursales (producto_id, sucursal_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [p.id, suc]);
          await guardarPrecio(pool, 'fudo_bar_id', fid, suc, a.price);
        } else {
          const { rows: ocupado } = await pool.query('SELECT 1 FROM productos WHERE codigo = $1', [`B${fid}`]);
          const codigo = ocupado.length ? `BAR${fid}` : `B${fid}`;
          try {
            const { rows: n } = await pool.query(`INSERT INTO productos (codigo, nombre, categoria, unidad, activo, fudo_bar_id, descripcion, fudo_sync_en) VALUES ($1,$2,$3,'UN',$4,$5,$6,now()) RETURNING id`, [codigo, nombre, categoria, activo, fid, limpio(a.description, 2000) || null]);
            await pool.query('INSERT INTO producto_sucursales (producto_id, sucursal_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [n[0].id, suc]);
            await guardarPrecio(pool, 'fudo_bar_id', fid, suc, a.price);
            r.creados++;
          } catch (e) {
            if (e.code === '23505' || /duplicate|unique/i.test(e.message)) r.avisos.push(`"${nombre}" (Fudo BAR ${fid}): código ${codigo} en uso`); else throw e;
          }
        }
      }
      // Borrados en el Fudo del BAR: los que son solo del BAR quedan inactivos
      if (remotos.length) {
        const { rows: locales } = await pool.query('SELECT id, fudo_bar_id FROM productos WHERE fudo_bar_id IS NOT NULL AND fudo_id IS NULL AND activo');
        for (const p of locales) if (!vistos.has(String(p.fudo_bar_id))) { await pool.query('UPDATE productos SET activo = FALSE, fudo_sync_en = now(), actualizado_en = now() WHERE id = $1', [p.id]); r.desactivados++; }
      }
      await pool.query('UPDATE fudo_sync_log SET fin=now(), ok=TRUE, leidos=$2, creados=$3, actualizados=$4, desactivados=$5, detalle=$6 WHERE id=$1',
        [logId, r.leidos, r.creados, r.actualizados + r.vinculados, r.desactivados, [`${r.vinculados} vinculados por nombre con productos existentes`, ...r.avisos].join('\n')]);
      console.log(`Fudo productos BAR (${origen}): ${r.leidos} leídos, ${r.vinculados} vinculados por nombre, ${r.creados} nuevos, ${r.actualizados} actualizados, ${r.desactivados} desactivados`);
      return r;
    } catch (e) {
      await pool.query('UPDATE fudo_sync_log SET fin=now(), ok=FALSE, detalle=$2 WHERE id=$1', [logId, String(e.message).slice(0, 1000)]).catch(() => {});
      console.error('Error sincronizando productos del BAR con Fudo:', e.message);
      throw e;
    }
  })();
  try { return await enCurso.productosBar; } finally { enCurso.productosBar = null; }
}

// ---------- Ingredientes (insumos) ----------
// Fudo: GET /ingredients (name, cost, stock, minStock, stockControl) con include=ingredientCategory,unit.
// En Vinilo quedan en el maestro de productos con tipo INGREDIENTE y la categoría de Fudo (un árbol aparte del de productos),
// unidad y costo de Fudo. El stock lo sigue manejando la app (no se pisa con el de Fudo).
const UNIDADES = { kilogramo: 'KG', kilogramos: 'KG', kilo: 'KG', kilos: 'KG', kg: 'KG', gramo: 'G', gramos: 'G', gr: 'G', g: 'G', litro: 'LT', litros: 'LT', l: 'LT', lt: 'LT', lts: 'LT',
  litre: 'LT', liter: 'LT', litres: 'LT', liters: 'LT', unit: 'UN', units: 'UN', kilogram: 'KG', kilograms: 'KG', gram: 'G', grams: 'G', millilitre: 'ML', milliliter: 'ML', ounce: 'OZ', dozen: 'DOC', mililitro: 'ML', mililitros: 'ML', ml: 'ML', centimetro: 'CM', centimetros: 'CM', cm: 'CM', metro: 'M', metros: 'M', unidad: 'UN', unidades: 'UN', u: 'UN', un: 'UN', unid: 'UN', cc: 'CC', onza: 'OZ', oz: 'OZ', docena: 'DOC', porcion: 'PORC', porciones: 'PORC', paquete: 'PAQ', caja: 'CAJA', botella: 'BOT', lata: 'LATA', bolsa: 'BOLSA' };
function unidadDe(u) {
  if (!u) return null;
  const a = u.attributes || {};
  for (const v of [a.symbol, a.abbreviation, a.shortName, a.code, a.name]) { const k = normNombre(v); if (k && UNIDADES[k]) return UNIDADES[k]; }
  const txt = limpio(a.symbol || a.abbreviation || a.shortName || a.name, 20);
  return txt ? txt.toUpperCase() : null;
}
async function listarIngredientes(get) {
  const data = [], incl = new Map();
  let conInclude = true;
  for (let page = 1; page <= 500; page++) {
    let r;
    const params = { 'page[size]': PAGE_SIZE, 'page[number]': page, sort: 'id' };
    try { r = await get('/ingredients', conInclude ? { ...params, include: 'ingredientCategory,unit' } : params); }
    catch (e) { if (conInclude && /HTTP 400/.test(e.message)) { conInclude = false; page--; continue; } throw e; }
    const lote = Array.isArray(r.data) ? r.data : [];
    data.push(...lote);
    for (const x of r.included || []) incl.set(`${x.type}:${x.id}`, x);
    if (lote.length < PAGE_SIZE) break;
  }
  return { data, incl };
}
async function sincronizarIngredientes(pool, origen = 'MANUAL', cuenta = 'galpon') {
  const esBar = cuenta === 'bar';
  const cta = esBar ? cuentasTablero().find((c) => c.id === 'bar') : null;
  if (esBar && !cta) throw new Error('Falta configurar el Fudo de VINILO BAR (FUDO_BAR_API_KEY y FUDO_BAR_API_SECRET en Render).');
  if (!esBar && !configurado()) throw new Error('La integración con Fudo no está configurada (faltan FUDO_API_KEY y FUDO_API_SECRET en Render).');
  const clave = esBar ? 'ingredientesBar' : 'ingredientes', entidad = esBar ? 'ingredientes_bar' : 'ingredientes', col = esBar ? 'fudo_bar_ing_id' : 'fudo_ing_id', otra = esBar ? 'fudo_ing_id' : 'fudo_bar_ing_id';
  if (enCurso[clave]) return enCurso[clave];
  enCurso[clave] = (async () => {
    const { rows: lg } = await pool.query('INSERT INTO fudo_sync_log (entidad, origen) VALUES ($1, $2) RETURNING id', [entidad, origen]);
    const logId = lg[0].id;
    const r = { leidos: 0, creados: 0, actualizados: 0, vinculados: 0, desactivados: 0, avisos: [] };
    try {
      const suc = await sucursalDeCuenta(pool, cuenta);
      const aliasIng = await require('./categorias').cargarAlias(pool, 'INGREDIENTE');
      const { data: remotos, incl } = await listarIngredientes(esBar ? cta.get : fudoGet);
      r.leidos = remotos.length;
      // Ingredientes todavía sin vínculo con esta cuenta: se vinculan por nombre (p. ej. el mismo insumo en el Galpón y en el Bar)
      const { rows: libres } = await pool.query(`SELECT id, nombre FROM productos WHERE tipo = 'INGREDIENTE' AND ${col} IS NULL`);
      const porNombre = new Map();
      for (const p of libres) { const k = normNombre(p.nombre); porNombre.set(k, porNombre.has(k) ? null : p); }
      const vistos = new Set();
      for (const item of remotos) {
        const fid = String(item.id), a = item.attributes || {};
        const nombre = limpio(a.name, 200); if (!nombre) continue;
        vistos.add(fid);
        const rc = item.relationships && item.relationships.ingredientCategory && item.relationships.ingredientCategory.data;
        const cat = rc && incl.get(`IngredientCategory:${rc.id}`);
        // Los ingredientes son un tipo aparte: su categoría es la de Fudo, sin prefijo
        const categoria = aliasIng(cat && cat.attributes && cat.attributes.name ? limpio(cat.attributes.name, 80) : null);
        const ru = item.relationships && item.relationships.unit && item.relationships.unit.data;
        const unidad = unidadDe(ru && incl.get(`Unit:${ru.id}`));
        const costo = Number.isFinite(Number(a.cost)) ? Number(a.cost) : null;
        let { rows } = await pool.query(`SELECT * FROM productos WHERE ${col} = $1`, [fid]);
        let p = rows[0];
        if (!p) {
          const cand = porNombre.get(normNombre(nombre));
          if (cand) { await pool.query(`UPDATE productos SET ${col} = $2, actualizado_en = now() WHERE id = $1`, [cand.id, fid]); porNombre.delete(normNombre(nombre)); r.vinculados++; ({ rows } = await pool.query('SELECT * FROM productos WHERE id = $1', [cand.id])); p = rows[0]; }
        }
        if (p) {
          // El Galpón manda en nombre y categoría; si el ingrediente es solo del Bar, manda el Bar
          const manda = !esBar || !p[otra];
          const nuevoNombre = manda ? nombre : p.nombre, nuevaCat = manda ? categoria : p.categoria;
          const nuevaUni = unidad && (manda || !p.unidad || p.unidad === 'UN') ? unidad : p.unidad;
          const manual = p.costo_manual === true || p.costo_manual === 't';
          const nuevoCosto = manual && p.costo != null ? Number(p.costo) : manda && costo !== null ? costo : (p.costo === null || p.costo === undefined ? costo : Number(p.costo));
          if (nuevoCosto != null && Number(p.costo) !== Number(nuevoCosto)) await pool.query("INSERT INTO costo_historial (producto_id, costo_antes, costo, origen) VALUES ($1,$2,$3,'FUDO')", [p.id, p.costo, nuevoCosto]).catch(() => {});
          const activo = p.activo === true || p.activo === 't';
          if (p.nombre !== nuevoNombre || (p.categoria || null) !== nuevaCat || p.unidad !== nuevaUni || Number(p.costo) !== Number(nuevoCosto) || !activo) {
            await pool.query(`UPDATE productos SET nombre=$2, categoria=$3, unidad=$4, costo=$5, activo=TRUE, fudo_sync_en=now(), actualizado_en=now()${Number(p.costo) !== Number(nuevoCosto) ? ', costo_en=now()' : ''} WHERE id=$1`, [p.id, nuevoNombre, nuevaCat, nuevaUni, nuevoCosto]);
            r.actualizados++;
          }
          if (suc) await pool.query('INSERT INTO producto_sucursales (producto_id, sucursal_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [p.id, suc]);
        } else {
          const pref = esBar ? 'BI' : 'I';
          const { rows: ocupado } = await pool.query('SELECT 1 FROM productos WHERE codigo = $1', [`${pref}${fid}`]);
          const codigo = ocupado.length ? `${pref}F${fid}` : `${pref}${fid}`;
          try {
            const { rows: n } = await pool.query(
              `INSERT INTO productos (codigo, nombre, categoria, unidad, activo, tipo, costo, ${col}, fudo_sync_en) VALUES ($1,$2,$3,$4,TRUE,'INGREDIENTE',$5,$6,now()) RETURNING id`,
              [codigo, nombre, categoria, unidad || 'UN', costo, fid]);
            if (suc) await pool.query('INSERT INTO producto_sucursales (producto_id, sucursal_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [n[0].id, suc]);
            r.creados++;
          } catch (e) {
            if (e.code === '23505' || /duplicate|unique/i.test(e.message)) r.avisos.push(`"${nombre}" (Fudo ${esBar ? 'BAR ' : ''}${fid}): código ${codigo} en uso`); else throw e;
          }
        }
      }
      // Borrados en Fudo: si el ingrediente no sigue en la otra cuenta, queda inactivo
      if (remotos.length) {
        const { rows: locales } = await pool.query(`SELECT id, ${col} AS fid FROM productos WHERE ${col} IS NOT NULL AND ${otra} IS NULL AND activo`);
        for (const p of locales) if (!vistos.has(String(p.fid))) { await pool.query('UPDATE productos SET activo = FALSE, fudo_sync_en = now(), actualizado_en = now() WHERE id = $1', [p.id]); r.desactivados++; }
      }
      await pool.query('UPDATE fudo_sync_log SET fin=now(), ok=TRUE, leidos=$2, creados=$3, actualizados=$4, desactivados=$5, detalle=$6 WHERE id=$1',
        [logId, r.leidos, r.creados, r.actualizados + r.vinculados, r.desactivados, [r.vinculados ? `${r.vinculados} vinculados por nombre con ingredientes existentes` : null, ...r.avisos].filter(Boolean).join('\n') || null]);
      console.log(`Fudo ingredientes ${esBar ? 'BAR' : 'GALPON'} (${origen}): ${r.leidos} leídos, ${r.creados} nuevos, ${r.actualizados} actualizados, ${r.vinculados} vinculados, ${r.desactivados} desactivados`);
      return r;
    } catch (e) {
      await pool.query('UPDATE fudo_sync_log SET fin=now(), ok=FALSE, detalle=$2 WHERE id=$1', [logId, String(e.message).slice(0, 1000)]).catch(() => {});
      console.error(`Error sincronizando ingredientes ${esBar ? 'del BAR ' : ''}con Fudo:`, e.message);
      throw e;
    }
  })();
  try { return await enCurso[clave]; } finally { enCurso[clave] = null; }
}
const sincronizarIngredientesBar = (pool, origen = 'MANUAL') => sincronizarIngredientes(pool, origen, 'bar');

/** Sincroniza todas las entidades; un error en una no frena las otras. */
async function sincronizarTodo(pool, origen = 'MANUAL') {
  const out = {};
  const tareas = [['proveedores', sincronizarProveedores], ['productos', sincronizarProductos], ['ingredientes', sincronizarIngredientes]];
  if (cuentasTablero().some((c) => c.id === 'bar')) tareas.push(['productos_bar', sincronizarProductosBar], ['ingredientes_bar', sincronizarIngredientesBar]);
  // primero se publican en Fudo las descripciones que quedaron pendientes, para que la lectura no las pise
  try { out.descripciones_pendientes = await publicarPendientes(pool); } catch (e) { out.descripciones_pendientes = { error: e.message }; }
  for (const [k, fn] of tareas) {
    try { out[k] = await fn(pool, origen); } catch (e) { out[k] = { error: e.message }; }
  }
  return out;
}

function iniciarSincronizacionAutomatica(pool) {
  if (!configurado()) { console.log('Fudo: integración no configurada (sin FUDO_API_KEY/FUDO_API_SECRET)'); return; }
  const minutos = Number(process.env.FUDO_SYNC_MINUTES ?? 30);
  setTimeout(() => sincronizarTodo(pool, 'ARRANQUE'), 5000);
  if (minutos > 0) {
    setInterval(() => sincronizarTodo(pool, 'AUTO'), minutos * 60 * 1000).unref();
    console.log(`Fudo: sincronización de proveedores y productos cada ${minutos} min`);
  }
}

// Escritura en Fudo (JSON:API). Devuelve { status, body } sin lanzar error, para poder diagnosticar.
async function fudoEnviar(metodo, path, cuerpo, tipo = 'application/json') {
  const token = await obtenerToken();
  const res = await fetch(`${API_URL}${path}`, {
    method: metodo, headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': tipo },
    body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(30000),
  });
  const txt = await res.text().catch(() => '');
  let body = txt; try { body = JSON.parse(txt); } catch (_) { /* texto */ }
  return { status: res.status, ok: res.ok, body };
}
// Cambia el precio de un producto en Fudo. Prueba el formato JSON:API y, si Fudo lo rechaza por formato, variantes.
async function cambiarPrecioFudo(fudoId, precio) {
  const id = String(fudoId); const intentos = [];
  const variantes = [
    [{ data: { type: 'Product', id, attributes: { price: precio } } }, 'application/json'],
    [{ data: { type: 'Product', id, attributes: { price: precio } } }, 'application/vnd.api+json'],
    [{ data: { type: 'Product', id, attributes: { price: String(precio) } } }, 'application/json'],
    [{ price: precio }, 'application/json'],
  ];
  for (const [cuerpo, tipo] of variantes) {
    const r = await fudoEnviar('PATCH', `/products/${id}`, cuerpo, tipo);
    intentos.push({ tipo, cuerpo, status: r.status, respuesta: typeof r.body === 'string' ? r.body.slice(0, 300) : JSON.stringify(r.body).slice(0, 300) });
    if (r.ok) { const a = (r.body && r.body.data && r.body.data.attributes) || {}; return { ok: true, precio_nuevo: a.price, intentos }; }
    if ([401, 403, 404].includes(r.status)) break; // permiso o producto: no tiene sentido probar otros formatos
  }
  return { ok: false, intentos };
}

// Cambia la descripción de un producto en una cuenta de Fudo ('galpon' o 'bar'). No lanza error: devuelve { ok, error }.
async function cambiarDescripcionFudo(cuenta, fudoId, descripcion) {
  const id = String(fudoId), valor = String(descripcion || '').trim().slice(0, 255);
  if (!valor) return { ok: true, nota: 'Fudo no permite descripciones vacías: quedó la que tenía' };
  let enviar = fudoEnviar;
  if (cuenta === 'bar') { const c = cuentasTablero().find((x) => x.id === 'bar'); if (!c) return { ok: false, error: 'El Fudo del BAR no está configurado' }; enviar = c.get.enviar; }
  else if (!configurado()) return { ok: false, error: 'Fudo no está configurado' };
  let ultimo = null;
  for (const tipo of ['application/json', 'application/vnd.api+json']) {
    let r;
    try { r = await enviar('PATCH', `/products/${id}`, { data: { type: 'Product', id, attributes: { description: valor } } }, tipo); }
    catch (e) { return { ok: false, error: e.message }; }
    if (r.ok) {
      const a = (r.body && r.body.data && r.body.data.attributes) || {};
      if ('description' in a && (a.description || '') !== valor) return { ok: false, error: 'Fudo aceptó el cambio pero devolvió otra descripción' };
      return { ok: true };
    }
    const det = typeof r.body === 'string' ? r.body.slice(0, 200) : JSON.stringify((r.body && r.body.errors) || r.body).slice(0, 200);
    ultimo = `HTTP ${r.status}${det ? ': ' + det : ''}`;
    if ([401, 403, 404].includes(r.status)) break;
  }
  if (/403/.test(ultimo)) ultimo += ' (el usuario de Fudo de esta cuenta no tiene permiso para editar productos)';
  return { ok: false, error: ultimo };
}
/** Publica la descripción del producto en las cuentas de Fudo donde está vinculado y guarda el resultado. */
async function publicarDescripcion(pool, productoId) {
  const { rows } = await pool.query('SELECT id, descripcion, fudo_id, fudo_bar_id FROM productos WHERE id = $1', [productoId]);
  const p = rows[0]; if (!p) return null;
  const res = {};
  if (p.fudo_id) res.galpon = await cambiarDescripcionFudo('galpon', p.fudo_id, p.descripcion);
  if (p.fudo_bar_id && cuentasTablero().some((c) => c.id === 'bar')) res.bar = await cambiarDescripcionFudo('bar', p.fudo_bar_id, p.descripcion);
  const errores = Object.entries(res).filter(([, r]) => !r.ok).map(([k, r]) => `${k === 'bar' ? 'BAR' : 'GALPON'}: ${r.error}`);
  await pool.query('UPDATE productos SET descripcion_pendiente = $2, descripcion_error = $3 WHERE id = $1', [p.id, errores.length > 0, errores.join(' · ') || null]);
  return res;
}
// Reintenta las descripciones que no se pudieron publicar (se llama en cada sincronización)
async function publicarPendientes(pool) {
  const { rows } = await pool.query('SELECT id FROM productos WHERE descripcion_pendiente ORDER BY id LIMIT 50');
  for (const r of rows) await publicarDescripcion(pool, r.id).catch(() => {});
  return rows.length;
}

// Envío con la cuenta que corresponda
function enviarCon(cuenta) {
  if (cuenta === 'bar') { const c = cuentasTablero().find((x) => x.id === 'bar'); return c ? c.get.enviar : null; }
  return configurado() ? fudoEnviar : null;
}
// Categorías de productos de una cuenta (para elegir dónde crear el producto). Caché de 10 min.
const catCache = {};
async function categoriasProductoFudo(cuenta) {
  const c = cuentasTablero().find((x) => x.id === cuenta); if (!c) return [];
  if (catCache[cuenta] && catCache[cuenta].t > Date.now() - 600000) return catCache[cuenta].lista;
  const cats = await listarCon(c.get, '/product-categories');
  const porId = new Map(cats.map((x) => [String(x.id), { nombre: limpio(x.attributes && x.attributes.name, 90), padre: x.relationships && x.relationships.parentCategory && x.relationships.parentCategory.data ? String(x.relationships.parentCategory.data.id) : null }]));
  const lista = cats.map((x) => { const e = porId.get(String(x.id)), pa = e.padre && porId.get(e.padre); return { id: String(x.id), nombre: pa && pa.nombre ? `${pa.nombre} / ${e.nombre}` : e.nombre }; })
    .filter((x) => x.nombre).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  catCache[cuenta] = { t: Date.now(), lista };
  return lista;
}
/** Crea un producto en Fudo (POST /products). Fudo exige nombre (≤45), precio y categoría; la descripción va de 1 a 255. */
async function crearProductoFudo(cuenta, { nombre, precio, categoriaId, descripcion, codigo }) {
  const enviar = enviarCon(cuenta);
  if (!enviar) return { ok: false, error: `El Fudo ${cuenta === 'bar' ? 'del BAR' : 'del GALPON'} no está configurado` };
  const attributes = { name: String(nombre).trim().slice(0, 45), price: Number(precio) };
  const d = String(descripcion || '').trim().slice(0, 255); if (d) attributes.description = d;
  if (codigo) attributes.code = String(codigo).slice(0, 45);
  const cuerpo = { data: { type: 'Product', attributes, relationships: { productCategory: { data: { id: String(categoriaId), type: 'ProductCategory' } } } } };
  let r;
  try { r = await enviar('POST', '/products', cuerpo); } catch (e) { return { ok: false, error: e.message }; }
  if (r.ok && r.body && r.body.data && r.body.data.id) { delete catCache[cuenta]; return { ok: true, id: String(r.body.data.id) }; }
  const det = typeof r.body === 'string' ? r.body.slice(0, 200) : JSON.stringify((r.body && r.body.errors) || r.body).slice(0, 300);
  return { ok: false, error: `HTTP ${r.status}${det ? ': ' + det : ''}${r.status === 403 ? ' (el usuario de Fudo de esta cuenta no tiene permiso para crear productos)' : ''}` };
}

// Cliente de lectura para otra cuenta de Fudo (otra sucursal), con su propio token. Solo lo usa el tablero.
function crearCliente(key, secret) {
  let tk = null;
  async function token() {
    const ahora = Math.floor(Date.now() / 1000);
    if (tk && tk.exp - 300 > ahora) return tk.token;
    const res = await fetch(AUTH_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ apiKey: key, apiSecret: secret }), signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`Fudo rechazó las credenciales de esta sucursal (HTTP ${res.status}).`);
    const data = await res.json(); if (!data.token) throw new Error('Fudo no devolvió un token');
    tk = { token: data.token, exp: Number(data.exp) || ahora + 23 * 3600 }; return tk.token;
  }
  async function get(path, params, reintento = true) {
    const qs = new URLSearchParams(params).toString();
    const res = await fetch(`${API_URL}${path}${qs ? '?' + qs : ''}`, { headers: { Authorization: `Bearer ${await token()}`, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
    if (res.status === 401 && reintento) { tk = null; return get(path, params, false); }
    if (!res.ok) { const txt = await res.text().catch(() => ''); throw new Error(`Fudo respondió HTTP ${res.status} en ${path}: ${txt.slice(0, 200)}`); }
    return res.json();
  }
  // escritura con la cuenta de esta sucursal
  get.enviar = async (metodo, path, cuerpo, tipo = 'application/json') => {
    const res = await fetch(`${API_URL}${path}`, { method: metodo, headers: { Authorization: `Bearer ${await token()}`, Accept: 'application/json', 'Content-Type': tipo }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(30000) });
    const txt = await res.text().catch(() => ''); let body = txt; try { body = JSON.parse(txt); } catch (_) { /* texto */ }
    return { status: res.status, ok: res.ok, body };
  };
  return get;
}
// Cuentas de Fudo para el tablero: la principal (FUDO_API_KEY) y la del bar (FUDO_BAR_API_KEY), cada una con su nombre.
let cuentasCache = null;
function cuentasTablero() {
  if (cuentasCache) return cuentasCache;
  const c = [];
  if (configurado()) c.push({ id: 'galpon', nombre: process.env.FUDO_NOMBRE || 'VINILO GALPON', principal: true, get: fudoGet });
  if (process.env.FUDO_BAR_API_KEY && process.env.FUDO_BAR_API_SECRET) c.push({ id: 'bar', nombre: process.env.FUDO_BAR_NOMBRE || 'VINILO BAR', principal: false, get: crearCliente(process.env.FUDO_BAR_API_KEY, process.env.FUDO_BAR_API_SECRET) });
  return (cuentasCache = c);
}

// Cuentas de Fudo que puede ver el usuario según sus sucursales (null = todas)
async function cuentasDeUsuario(pool, user) {
  const cs = cuentasTablero();
  if (!user || !user.sucursales) return cs;
  const out = [];
  for (const c of cs) { const s = await sucursalDeCuenta(pool, c.id); if (s === null || user.sucursales.includes(s)) out.push(c); }
  return out;
}
module.exports = { olvidarToken: () => { tokenCache = null; }, categoriasProductoFudo, crearProductoFudo, publicarDescripcion, publicarPendientes, cambiarDescripcionFudo, sincronizarIngredientes, sincronizarIngredientesBar, listarCon, cuentasDeUsuario, sincronizarProductosBar, sucursalDeCuenta, cambiarPrecioFudo, fudoEnviar, cuentasTablero, crearCliente, fudoGet, configurado, sincronizarProveedores, sincronizarProductos, sincronizarTodo, iniciarSincronizacionAutomatica, direccionLegible };
