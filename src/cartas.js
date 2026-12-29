// Cartas: agrupadores de productos vendibles por sucursal. Un local puede tener varias (Salón, Delivery,
// Mediodía, Eventos…). Cada carta elige en qué canales se usa sola (salón, mostrador, delivery, pedido online),
// en qué días y horario, ordena sus productos en secciones y puede tener precios propios.
// Si un canal no tiene ninguna carta vigente, se muestra el catálogo completo del local (como siempre).
const crypto = require('crypto');
const qr = require('./qr');
const CANALES = ['SALON', 'MOSTRADOR', 'DELIVERY', 'ONLINE'];
const TZ = 'America/Argentina/Buenos_Aires';
const n = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const si = (v) => v === true || v === 't' || v === 'true';
const hhmm = (t) => (t ? String(t).slice(0, 5) : null);
const json = (t, def) => { try { const v = JSON.parse(t); return Array.isArray(v) ? v : def; } catch (_) { return def; } };

// Carta que corresponde a un canal ahora mismo (la que tiene horario gana sobre la de todo el día)
async function cartaVigente(query, suc, canal) {
  if (!CANALES.includes(canal)) return null;
  const { rows } = await query(`SELECT c.id, c.nombre FROM pos_cartas c, (SELECT (now() AT TIME ZONE '${TZ}') AS ahora) t
    WHERE (c.sucursal_id = $1 OR c.sucursal_id IS NULL) AND c.activa AND (',' || c.canales || ',') LIKE '%,' || $2 || ',%'
      AND EXISTS (SELECT 1 FROM pos_carta_items i WHERE i.carta_id = c.id)
      AND position(extract(dow FROM t.ahora)::int::text IN c.dias) > 0
      AND (c.desde IS NULL OR c.hasta IS NULL OR CASE WHEN c.desde <= c.hasta THEN t.ahora::time BETWEEN c.desde AND c.hasta ELSE (t.ahora::time >= c.desde OR t.ahora::time <= c.hasta) END)
    ORDER BY (c.desde IS NOT NULL AND c.hasta IS NOT NULL) DESC, (c.sucursal_id IS NOT NULL) DESC, c.orden, c.id LIMIT 1`, [suc, canal]);
  return rows[0] ? { id: Number(rows[0].id), nombre: rows[0].nombre } : null;
}
async function cartasDe(query, suc) {
  const { rows } = await query(`SELECT c.id, c.nombre, c.canales, (SELECT count(*) FROM pos_carta_items i WHERE i.carta_id = c.id) AS n
    FROM pos_cartas c WHERE (c.sucursal_id = $1 OR c.sucursal_id IS NULL) AND c.activa ORDER BY (c.sucursal_id IS NULL), c.orden, c.id`, [suc]);
  return rows.filter((r) => Number(r.n) > 0).map((r) => ({ id: Number(r.id), nombre: r.nombre, canales: String(r.canales || '').split(',').filter(Boolean) }));
}

module.exports = function cartas({ route, query, tx, fail, permitir, toInt, str, bump }) {
  const AMBAS = 'ambas';
  const sucOk = (user, suc) => {
    if (suc === AMBAS || suc === null) { if (user.sucursales) fail(403, 'Solo quien tiene acceso a todos los locales puede manejar cartas de ambas sucursales'); return null; }
    if (!suc) fail(400, 'Elegí la sucursal'); if (user.sucursales && !user.sucursales.map(Number).includes(Number(suc))) fail(403, 'No tenés acceso a esa sucursal'); return Number(suc);
  };
  const sucParam = (v) => (String(v) === AMBAS ? AMBAS : toInt(v));
  async function leer(db, id, user) {
    const { rows } = await db.query('SELECT * FROM pos_cartas WHERE id = $1', [id]);
    if (!rows[0]) fail(404, 'Carta inexistente');
    if (user) sucOk(user, rows[0].sucursal_id == null ? null : rows[0].sucursal_id);
    return rows[0];
  }
  const salida = (c, items = null, extra = {}) => ({
    id: Number(c.id), sucursal_id: c.sucursal_id == null ? null : Number(c.sucursal_id), ambas: c.sucursal_id == null, nombre: c.nombre, descripcion: c.descripcion, canales: String(c.canales || '').split(',').filter(Boolean),
    dias: String(c.dias || ''), desde: hhmm(c.desde), hasta: hhmm(c.hasta), secciones: json(c.secciones, []), activa: si(c.activa), orden: Number(c.orden),
    actualizado_en: c.actualizado_en, ...(items ? { items } : {}), ...extra,
  });
  const datos = (body, c = {}) => {
    const nombre = body.nombre === undefined ? c.nombre : str(body.nombre, 60);
    if (!nombre) fail(400, 'Poné el nombre de la carta');
    const canales = body.canales === undefined ? (c.id ? String(c.canales || '').split(',').filter(Boolean) : CANALES) : (Array.isArray(body.canales) ? body.canales : []).filter((x) => CANALES.includes(x));
    let dias = body.dias === undefined ? String(c.dias || '0123456') : [...new Set(String(body.dias).replace(/[^0-6]/g, ''))].sort().join('');
    if (!dias) fail(400, 'Elegí al menos un día');
    const hora = (v, def) => (v === undefined ? def : /^\d{1,2}:\d{2}$/.test(String(v || '')) ? v : null);
    const desde = hora(body.desde, c.desde || null), hasta = hora(body.hasta, c.hasta || null);
    if ((desde && !hasta) || (!desde && hasta)) fail(400, 'Poné el horario completo (desde y hasta) o dejalo vacío');
    return { nombre, descripcion: body.descripcion === undefined ? c.descripcion : str(body.descripcion, 200), canales: canales.join(','), dias, desde, hasta,
      activa: body.activa === undefined ? (c.activa === undefined ? true : si(c.activa)) : !!body.activa };
  };

  route('GET', '/api/pos/cartas', async ({ user, url }) => {
    permitir(user, 'posConfig');
    const suc = sucOk(user, toInt(url.searchParams.get('suc')));
    const { rows } = await query(`SELECT c.*, (SELECT count(*) FROM pos_carta_items i JOIN productos p ON p.id = i.producto_id AND p.activo WHERE i.carta_id = c.id) AS productos,
        (SELECT count(DISTINCT COALESCE(i.seccion, p.categoria, 'Varios')) FROM pos_carta_items i JOIN productos p ON p.id = i.producto_id AND p.activo WHERE i.carta_id = c.id) AS n_secciones
      FROM pos_cartas c WHERE c.sucursal_id = $1 OR c.sucursal_id IS NULL ORDER BY (c.sucursal_id IS NULL), c.orden, c.id`, [suc]);
    const vig = {};
    for (const canal of CANALES) vig[canal] = await cartaVigente(query, suc, canal);
    return { cartas: rows.map((c) => salida(c, null, { productos: Number(c.productos), n_secciones: Number(c.n_secciones) })), vigentes: vig };
  });
  route('GET', '/api/pos/cartas/:id', async ({ user, params }) => {
    permitir(user, 'posConfig');
    const c = await leer({ query }, toInt(params.id), user);
    const { rows } = await query(`SELECT i.producto_id, i.seccion, i.orden, i.precio, i.nombre AS nombre_carta, i.descripcion AS descripcion_carta, p.descripcion, p.nombre, p.categoria, p.activo,
        (SELECT json_object_agg(pp.sucursal_id, pp.precio) FROM producto_precios pp WHERE pp.producto_id = p.id AND ($2::int IS NULL OR pp.sucursal_id = $2)) AS precios
      FROM pos_carta_items i JOIN productos p ON p.id = i.producto_id
      WHERE i.carta_id = $1 ORDER BY i.orden, p.nombre`, [c.id, c.sucursal_id]);
    return salida(c, rows.map((r) => { const pr = precios(r.precios, c.sucursal_id); return { producto_id: Number(r.producto_id), nombre: r.nombre, nombre_carta: r.nombre_carta, descripcion_carta: r.descripcion_carta, descripcion: r.descripcion, categoria: r.categoria, activo: si(r.activo), seccion: r.seccion, orden: Number(r.orden), precio: n(r.precio), precio_local: pr.precio, precios: pr.mapa }; }));
  });
  // Productos vendibles del local para armar cartas
  route('GET', '/api/pos/cartas-productos', async ({ user, url }) => {
    permitir(user, 'posConfig');
    const suc = sucOk(user, sucParam(url.searchParams.get('suc')));
    const { rows } = await query(`SELECT p.id, p.nombre, p.categoria,
        (SELECT json_object_agg(pp.sucursal_id, pp.precio) FROM producto_precios pp WHERE pp.producto_id = p.id AND ($1::int IS NULL OR pp.sucursal_id = $1)) AS precios
      FROM productos p
      WHERE p.activo AND COALESCE(p.tipo, 'PRODUCTO') <> 'INGREDIENTE'
        AND ($1::int IS NULL OR NOT EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = p.id) OR EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = p.id AND ps.sucursal_id = $1))
      ORDER BY p.categoria NULLS LAST, p.nombre`, [suc]);
    return rows.map((r) => { const pr = precios(r.precios, suc); return { id: Number(r.id), nombre: r.nombre, categoria: r.categoria, precio: pr.precio, precios: pr.mapa }; });
  });
  // Precios del local (o de cada local, si la carta es de ambas)
  function precios(js, suc) {
    let m = js; if (typeof m === 'string') { try { m = JSON.parse(m); } catch (_) { m = null; } }
    const mapa = {}; Object.entries(m || {}).forEach(([k, v]) => { if (v != null) mapa[k] = Number(v); });
    return { mapa, precio: suc ? (mapa[suc] ?? null) : (Object.values(mapa)[0] ?? null) };
  }
  const bumpTodos = async (suc) => { if (!bump) return; if (suc) return bump(suc); const { rows } = await query('SELECT id FROM sucursales'); rows.forEach((r) => bump(Number(r.id))); };
  async function guardarItems(db, cartaId, body) {
    if (!Array.isArray(body.items)) return;
    const vistos = new Set();
    // Descripción: null = la del producto; vacía = no se muestra en esta carta
    // Si la pantalla no manda los textos propios (versión vieja abierta), se conservan los que había
    const { rows: ant } = await db.query('SELECT producto_id, nombre, descripcion FROM pos_carta_items WHERE carta_id = $1', [cartaId]), previo = new Map(ant.map((x) => [Number(x.producto_id), x]));
    const propio = (it, k, campo, max) => (it[k] === undefined ? (previo.get(toInt(it.producto_id)) || {})[campo] ?? null : it[k] === null ? null : String(it[k]).trim().slice(0, max));
    await db.query('DELETE FROM pos_carta_items WHERE carta_id = $1', [cartaId]);
    let k = 0;
    for (const it of body.items) {
      const pid = toInt(it.producto_id); if (!pid || vistos.has(pid)) continue; vistos.add(pid);
      const precio = it.precio === '' || it.precio == null ? null : Number(String(it.precio).replace(',', '.'));
      if (precio != null && !(precio >= 0)) fail(400, 'Hay un precio inválido');
      await db.query('INSERT INTO pos_carta_items (carta_id, producto_id, seccion, orden, precio, nombre, descripcion) VALUES ($1,$2,$3,$4,$5,$6,$7)', [cartaId, pid, str(it.seccion, 60), (k += 10), precio, propio(it, 'nombre_carta', 'nombre', 500) || null, propio(it, 'descripcion_carta', 'descripcion', 500)]);
    }
  }
  const seccionesOk = (s) => JSON.stringify([...new Set((Array.isArray(s) ? s : []).map((x) => String(x || '').trim().slice(0, 60)).filter(Boolean))].slice(0, 60));
  route('POST', '/api/pos/cartas', async ({ user, body }) => {
    permitir(user, 'posConfig');
    const suc = sucOk(user, sucParam(body.sucursal_id));
    const d = datos(body);
    return tx(async (db) => {
      const { rows } = await db.query(`INSERT INTO pos_cartas (sucursal_id, nombre, descripcion, canales, dias, desde, hasta, activa, secciones, orden)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,(SELECT COALESCE(max(orden), 0) + 10 FROM pos_cartas WHERE sucursal_id IS NOT DISTINCT FROM $1::int)) RETURNING id`,
        [suc, d.nombre, d.descripcion, d.canales, d.dias, d.desde, d.hasta, d.activa, seccionesOk(body.secciones)]);
      await guardarItems(db, Number(rows[0].id), body);
      await bumpTodos(suc);
      return { id: Number(rows[0].id) };
    });
  });
  route('PUT', '/api/pos/cartas/:id', async ({ user, body, params }) => {
    permitir(user, 'posConfig');
    return tx(async (db) => {
      const c = await leer(db, toInt(params.id), user);
      const d = datos(body, c);
      if (body.sucursal_id !== undefined) {
        const nueva = sucOk(user, sucParam(body.sucursal_id));
        if (nueva !== (c.sucursal_id == null ? null : Number(c.sucursal_id))) { await db.query('UPDATE pos_cartas SET sucursal_id = $2 WHERE id = $1', [c.id, nueva]); await bumpTodos(nueva); }
      }
      await db.query(`UPDATE pos_cartas SET nombre=$2, descripcion=$3, canales=$4, dias=$5, desde=$6, hasta=$7, activa=$8, secciones=COALESCE($9, secciones), orden=COALESCE($10, orden), actualizado_en=now() WHERE id=$1`,
        [c.id, d.nombre, d.descripcion, d.canales, d.dias, d.desde, d.hasta, d.activa, body.secciones === undefined ? null : seccionesOk(body.secciones), body.orden === undefined ? null : toInt(body.orden)]);
      await guardarItems(db, c.id, body);
      // Si se renombró una sección, conserva su lugar en la hoja
      if (c.diseno && Array.isArray(body.renombres) && body.renombres.length) { const dz = JSON.parse(c.diseno); body.renombres.slice(0, 60).forEach(([a, b]) => { if (dz.bloques && dz.bloques[a] && b) { dz.bloques[String(b).slice(0, 60)] = dz.bloques[a]; delete dz.bloques[a]; } }); await db.query('UPDATE pos_cartas SET diseno = $2 WHERE id = $1', [c.id, JSON.stringify(disenoOk(dz))]); }
      await bumpTodos(c.sucursal_id == null ? null : Number(c.sucursal_id));
      return { ok: true };
    });
  });
  route('DELETE', '/api/pos/cartas/:id', async ({ user, params }) => {
    permitir(user, 'posConfig');
    const c = await leer({ query }, toInt(params.id), user);
    await query('DELETE FROM pos_cartas WHERE id = $1', [c.id]);
    await bumpTodos(c.sucursal_id == null ? null : Number(c.sucursal_id));
    return { ok: true };
  });
  // ---------- Diseño de la hoja, fondo, QR y carta pública ----------
  const HEX = /^#[0-9a-f]{6}$/i, lim = (v, a, b, def) => { const x = Number(v); return Number.isFinite(x) ? Math.min(b, Math.max(a, Math.round(x * 100) / 100)) : def; };
  const LETRAS = ['angosta', 'ancha', 'mixta', 'fina', 'fuerte'];
  function disenoOk(d) {
    if (!d || typeof d !== 'object') fail(400, 'Diseño inválido');
    const col = (v, def) => (HEX.test(String(v || '')) ? v : def), bloques = {};
    Object.entries(d.bloques || {}).slice(0, 80).forEach(([k, b]) => { if (!b || typeof b !== 'object' || k === '__proto__') return; bloques[String(k).slice(0, 60)] = { p: Math.round(lim(b.p, 0, 11, 0)), x: lim(b.x, 0, 98, 0), y: lim(b.y, 0, 1600, 0), w: lim(b.w, 10, 100, 45), e: lim(b.e, 0.4, 2, 1), c: Math.round(lim(b.c, 1, 3, 1)), g: lim(b.g == null ? 6 : b.g, 0, 60, 6), ...(b.t === false ? { t: false } : {}), ...(LETRAS.includes(b.l) ? { l: b.l } : {}), ...(HEX.test(b.ct || '') ? { ct: b.ct } : {}), ...(HEX.test(b.cn || '') ? { cn: b.cn } : {}), ...(b.no ? { no: true } : {}) }; });
    return { hoja: ['A4', 'A4H', 'A5', 'A3', 'TIRA'].includes(d.hoja) ? d.hoja : 'A4', papel: col(d.papel, '#fdf6ec'), texto: col(d.texto, '#1d2430'), acento: col(d.acento, '#c0221f'), nombres: col(d.nombres, ''), letra: LETRAS.includes(d.letra) ? d.letra : 'angosta', fondoweb: d.fondoweb !== false, recuadro: col(d.recuadro, '#ffffff'), opacidad: lim(d.opacidad, 0, 100, 0),
      columnas: Math.round(lim(d.columnas, 1, 3, 2)), descripciones: d.descripciones !== false, logo: ['auto', 'galpon', 'bar', 'no'].includes(d.logo) ? d.logo : 'auto', titulo: str(d.titulo, 60) || '', bloques };
  }
  async function codigoDe(c) {
    if (c.codigo) return c.codigo;
    const { rows } = await query('UPDATE pos_cartas SET codigo = COALESCE(codigo, $2) WHERE id = $1 RETURNING codigo', [c.id, crypto.randomBytes(9).toString('base64url')]);
    return rows[0].codigo;
  }
  // Un fondo por hoja: { 0: url, 1: url }
  async function fondosDe(c) {
    const { rows } = await query('SELECT pagina, version FROM pos_carta_fondos WHERE carta_id = $1 ORDER BY pagina', [c.id]); if (!rows.length) return {};
    const cod = encodeURIComponent(await codigoDe(c)); return Object.fromEntries(rows.map((r) => [r.pagina, `/api/carta/fondo?c=${cod}&p=${r.pagina}&v=${r.version}`]));
  }
  // La carta lista para mostrar en un local: secciones en orden, variantes juntas y solo lo que tiene precio
  async function hojaDe(c, suc) {
    const { rows: ls } = await query('SELECT id, nombre FROM sucursales WHERE id = $1', [suc]); if (!ls[0]) fail(404, 'Local inexistente');
    const { rows } = await query(`SELECT p.id, COALESCE(i.nombre, p.nombre) AS nombre, COALESCE(i.descripcion, p.descripcion) AS descripcion, i.nombre AS propio, EXISTS (SELECT 1 FROM canilla_productos cp WHERE cp.producto_id = p.id AND cp.propio) AS canilla, p.variante_grupo, p.variante, COALESCE(i.seccion, p.categoria, 'VARIOS') AS seccion, COALESCE(i.precio, pp.precio) AS precio
      FROM pos_carta_items i JOIN productos p ON p.id = i.producto_id AND p.activo LEFT JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = $2
      WHERE i.carta_id = $1 AND (NOT EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = p.id) OR EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = p.id AND ps.sucursal_id = $2)) ORDER BY i.orden, p.nombre`, [c.id, suc]);
    const S = new Map(json(c.secciones, []).map((x) => [x, []])), G = new Map(); let sin = 0;
    // La cerveza de una canilla se muestra sin «CANILLA 3 -»
    const sinNumero = (es, t) => (si(es) ? String(t).replace(/^CANILLA \d+ - /, '') : t);
    const min = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t);
    rows.forEach((x) => {
      const precio = n(x.precio); if (!(precio > 0)) { sin++; return; }
      if (!S.has(x.seccion)) S.set(x.seccion, []);
      const d = x.descripcion && String(x.descripcion).trim(), k = x.variante_grupo ? `${x.seccion}|${x.variante_grupo}|${x.propio || ''}` : null;
      if (k && x.variante) { let g = G.get(k); if (!g) { g = { nombre: x.propio || sinNumero(x.canilla, x.variante_grupo), propio: x.propio, descripcion: d || null, opciones: [] }; G.set(k, g); S.get(x.seccion).push(g); } g.descripcion = g.descripcion || d || null; g.opciones.push({ nombre: min(x.variante), precio }); return; }
      // Nombre propio de varios renglones: cada uno es un producto con el mismo precio (ej.: empanada sin TACC de carne / de verdura)
      (x.propio ? String(x.propio).split('\n').map((t) => t.trim()).filter(Boolean) : [sinNumero(x.canilla, x.nombre)]).forEach((nombre) => S.get(x.seccion).push({ nombre, descripcion: d || null, precio }));
    });
    // Un producto con nombre propio y una sola opción en la carta va como producto simple
    G.forEach((g) => { g.opciones.sort((a, b) => a.precio - b.precio); if (g.propio && g.opciones.length === 1) { g.precio = g.opciones[0].precio; delete g.opciones; } delete g.propio; });
    let diseno = null; try { diseno = c.diseno ? JSON.parse(c.diseno) : null; } catch (_) { /* se acomoda sola */ }
    const nombreLocal = /galp/i.test(ls[0].nombre) ? 'Galpón Vinilo' : /bar/i.test(ls[0].nombre) ? 'Vinilo Bar' : ls[0].nombre;
    return { id: Number(c.id), nombre: c.nombre, descripcion: c.descripcion || null, local: nombreLocal, secciones: [...S].map(([nombre, items]) => ({ nombre, items })), sin_precio: sin, diseno,
      fondos: await fondosDe(c) };
  }
  const sucDe = (c, v, user) => { const s = c.sucursal_id == null ? toInt(v) : Number(c.sucursal_id); if (!s) fail(400, 'Elegí el local'); if (user && user.sucursales && !user.sucursales.map(Number).includes(s)) fail(403, 'No tenés acceso a esa sucursal'); return s; };
  const base = (req) => (process.env.PUBLIC_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`).replace(/\/$/, '');

  route('GET', '/api/pos/cartas/:id/hoja', async ({ user, params, url }) => {
    permitir(user, 'posConfig');
    const c = await leer({ query }, toInt(params.id));
    return { ...(await hojaDe(c, sucDe(c, url.searchParams.get('suc'), user))), ambas: c.sucursal_id == null, activa: si(c.activa) };
  });
  route('PUT', '/api/pos/cartas/:id/diseno', async ({ user, params, body }) => {
    permitir(user, 'posConfig');
    const c = await leer({ query }, toInt(params.id), user);
    if (body.diseno !== undefined) await query('UPDATE pos_cartas SET diseno = $2 WHERE id = $1', [c.id, JSON.stringify(disenoOk(body.diseno))]);
    for (const [k, v] of Object.entries(body.fondos || {}).slice(0, 12)) {
      const pag = Number(k); if (!Number.isInteger(pag) || pag < 0 || pag > 11) continue;
      if (v === null) { await query('DELETE FROM pos_carta_fondos WHERE carta_id = $1 AND pagina = $2', [c.id, pag]); continue; }
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(v)); if (!m) fail(400, 'El fondo tiene que ser una imagen JPG, PNG o WEBP');
      if (m[2].length * 0.75 > 5 * 1024 * 1024) fail(400, 'El fondo es demasiado pesado (máximo 5 MB)');
      await query('INSERT INTO pos_carta_fondos (carta_id, mime, b64, version, pagina) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (carta_id, pagina) DO UPDATE SET mime = EXCLUDED.mime, b64 = EXCLUDED.b64, version = EXCLUDED.version', [c.id, m[1], m[2], Date.now().toString(36), pag]);
    }
    return { ok: true, fondos: await fondosDe(c) };
  });
  route('GET', '/api/pos/cartas/:id/qr', async ({ user, params, url, req }) => {
    permitir(user, 'posConfig');
    const c = await leer({ query }, toInt(params.id)), suc = sucDe(c, url.searchParams.get('suc'), user);
    const link = `${base(req)}/menu?c=${encodeURIComponent(await codigoDe(c))}${c.sucursal_id == null ? `&l=${suc}` : ''}`;
    return { link, svg: qr.svg(link), activa: si(c.activa) };
  });
  // Públicos (los abre el cliente con el QR): solo nombres, descripciones y precios de esa carta
  const porCodigo = async (v) => { const cod = String(v || ''); if (!/^[\w-]{8,24}$/.test(cod)) fail(404, 'Carta inexistente'); const { rows } = await query('SELECT * FROM pos_cartas WHERE codigo = $1', [cod]); if (!rows[0]) fail(404, 'Carta inexistente'); return rows[0]; };
  route('GET', '/api/carta/publica', async ({ url }) => {
    const c = await porCodigo(url.searchParams.get('c')); if (!si(c.activa)) fail(404, 'Esta carta no está disponible en este momento');
    const { id, sin_precio, ...h } = await hojaDe(c, sucDe(c, url.searchParams.get('l'))); return h;
  }, { auth: false });
  route('GET', '/api/carta/fondo', async ({ url }) => {
    const c = await porCodigo(url.searchParams.get('c')), { rows } = await query('SELECT mime, b64 FROM pos_carta_fondos WHERE carta_id = $1 AND pagina = $2', [c.id, toInt(url.searchParams.get('p')) || 0]); if (!rows[0]) fail(404, 'Sin fondo');
    return { __raw: { headers: { 'Content-Type': rows[0].mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' }, body: Buffer.from(rows[0].b64, 'base64') } };
  }, { auth: false });

  // Duplicar (en el mismo local o en otro): solo lleva los productos que se venden en el destino
  route('POST', '/api/pos/cartas/:id/duplicar', async ({ user, body, params }) => {
    permitir(user, 'posConfig');
    return tx(async (db) => {
      const c = await leer(db, toInt(params.id), user);
      const origen = c.sucursal_id == null ? null : Number(c.sucursal_id);
      const destino = body.sucursal_id === undefined ? origen : sucOk(user, sucParam(body.sucursal_id));
      const mismo = destino === origen;
      const nombre = str(body.nombre, 60) || (mismo ? `${c.nombre} (copia)`.slice(0, 60) : c.nombre);
      const { rows } = await db.query(`INSERT INTO pos_cartas (sucursal_id, nombre, descripcion, canales, dias, desde, hasta, activa, secciones, diseno, orden)
        SELECT $2, $3, descripcion, canales, dias, desde, hasta, ${mismo ? 'FALSE' : 'activa'}, secciones, diseno, (SELECT COALESCE(max(orden), 0) + 10 FROM pos_cartas WHERE sucursal_id IS NOT DISTINCT FROM $2::int) FROM pos_cartas WHERE id = $1 RETURNING id`, [c.id, destino, nombre]);
      const nueva = Number(rows[0].id);
      await db.query('INSERT INTO pos_carta_fondos (carta_id, mime, b64, version, pagina) SELECT $2, mime, b64, version, pagina FROM pos_carta_fondos WHERE carta_id = $1', [c.id, nueva]);
      const { rows: it } = await db.query(`INSERT INTO pos_carta_items (carta_id, producto_id, seccion, orden, precio, nombre, descripcion)
        SELECT $2, i.producto_id, i.seccion, i.orden, i.precio, i.nombre, i.descripcion FROM pos_carta_items i
        WHERE i.carta_id = $1 AND ($3::int IS NULL OR NOT EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = i.producto_id) OR EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = i.producto_id AND ps.sucursal_id = $3))
        RETURNING producto_id`, [c.id, nueva, destino]);
      const { rows: tot } = await db.query('SELECT count(*) AS n FROM pos_carta_items WHERE carta_id = $1', [c.id]);
      await bumpTodos(destino);
      return { id: nueva, copiados: it.length, omitidos: Number(tot[0].n) - it.length };
    });
  });
};
module.exports.cartaVigente = cartaVigente;
module.exports.cartasDe = cartasDe;
module.exports.CANALES = CANALES;
