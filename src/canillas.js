// Canillas de cerveza: cada canilla tiene conectado un barril; los litros que salen se calculan con las ventas del POS
// (cada producto vinculado a la canilla descuenta sus ml) más los ajustes (mermas, cortesías, pruebas, mediciones).
// Al terminar un barril queda su rendimiento (litros vendidos ÷ litros del barril) y el costo real por litro vendido.
const n = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const r1 = (v) => (v == null ? null : Math.round(Number(v) * 10) / 10);
const r2 = (v) => (v == null ? null : Math.round((Number(v) + Number.EPSILON) * 100) / 100);
const si = (v) => v === true || v === 't' || v === 'true';
const AJUSTES = { MERMA: 'Merma (espuma, purga, derrame)', CORTESIA: 'Cortesía', PRUEBA: 'Degustación / prueba', FUERA_POS: 'Vendido fuera del POS', MEDICION: 'Medición' };

// Litros consumidos de cada barril (ventas del POS + ajustes)
async function consumos(query, barriles) {
  const ids = barriles.map((b) => b.id);
  if (!ids.length) return new Map();
  const lista = `{${ids.join(',')}}`;
  const { rows: ventas } = await query(`
    SELECT b.id, COALESCE(sum(i.cantidad * cp.ml) / 1000.0, 0) AS litros, COALESCE(sum(i.cantidad), 0) AS vasos
      FROM barriles b
      JOIN canilla_productos cp ON cp.canilla_id = b.canilla_id
      JOIN pos_venta_items i ON i.producto_id = cp.producto_id AND i.estado <> 'ANULADO'
       AND i.creado_en >= b.conectado_en AND i.creado_en < COALESCE(b.terminado_en, now())
      JOIN pos_ventas v ON v.id = i.venta_id AND v.estado <> 'ANULADA' AND v.sucursal_id = b.sucursal_id
     WHERE b.id = ANY($1::int[]) AND b.conectado_en IS NOT NULL
     GROUP BY b.id`, [lista]);
  const { rows: aj } = await query('SELECT barril_id, COALESCE(sum(litros), 0) AS litros FROM barril_ajustes WHERE barril_id = ANY($1::int[]) GROUP BY barril_id', [lista]);
  const m = new Map();
  for (const b of barriles) m.set(b.id, { ventas: 0, vasos: 0, ajustes: 0 });
  ventas.forEach((r) => Object.assign(m.get(Number(r.id)), { ventas: n(r.litros), vasos: n(r.vasos) }));
  aj.forEach((r) => { m.get(Number(r.barril_id)).ajustes = n(r.litros); });
  return m;
}

function armarBarril(b, c) {
  const litros = n(b.litros), previo = n(b.consumido_previo) || 0;
  const vendidos = r2((c ? c.ventas : 0) + previo), ajustes = r2(c ? c.ajustes : 0);
  const salieron = r2(vendidos + ajustes);
  const quedan = r2(Math.max(0, litros - salieron));
  const horas = b.conectado_en ? Math.max(0.5, ((b.terminado_en ? new Date(b.terminado_en) : new Date()) - new Date(b.conectado_en)) / 3600000) : null;
  const porDia = horas && salieron > 0 ? r1((salieron / horas) * 24) : null;
  const costo = n(b.costo);
  return {
    id: Number(b.id), sucursal_id: Number(b.sucursal_id), cerveza: b.cerveza, cerveceria: b.cerveceria, estilo: b.estilo, abv: n(b.abv), ibu: n(b.ibu), color: b.color,
    litros, costo, proveedor_id: b.proveedor_id ? Number(b.proveedor_id) : null, proveedor: b.proveedor || null, estado: b.estado,
    canilla_id: b.canilla_id ? Number(b.canilla_id) : null, canilla_numero: b.canilla_numero ? Number(b.canilla_numero) : null,
    conectado_en: b.conectado_en, terminado_en: b.terminado_en, creado_en: b.creado_en, vence: b.vence, nota: b.nota,
    vendidos, vasos: c ? c.vasos : 0, ajustes, quedan, pct: r1((quedan / litros) * 100),
    por_dia: porDia, dias_restantes: b.estado === 'CONECTADO' && porDia ? r1(quedan / porDia) : null,
    rendimiento: r1((vendidos / litros) * 100), perdida: r2(Math.max(0, litros - vendidos)),
    costo_litro: costo != null ? r2(costo / litros) : null, costo_litro_vendido: costo != null && vendidos > 0 ? r2(costo / vendidos) : null,
  };
}

// ---------- La canilla como producto ----------
const CATEGORIA = 'BEBIDAS / CERVEZAS EN CANILLA';
const corto = (v, k) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, k).trim();
// Deja los productos propios de la canilla al día: nombre con la cerveza conectada, tamaños juntos y si se venden o no.
// Si la canilla todavía no tiene ninguno, le crea la pinta (sin precio no aparece en la venta).
async function sincronizar(db, canillaId) {
  const { rows: [c] } = await db.query(`SELECT c.*, b.cerveza, b.cerveceria FROM canillas c LEFT JOIN barriles b ON b.canilla_id = c.id AND b.estado = 'CONECTADO' WHERE c.id = $1`, [canillaId]);
  if (!c) return null;
  const leer = async () => (await db.query('SELECT cp.*, p.nombre, p.activo, p.variante_grupo, p.variante FROM canilla_productos cp JOIN productos p ON p.id = cp.producto_id WHERE cp.canilla_id = $1 AND cp.propio ORDER BY cp.ml, cp.producto_id', [c.id])).rows;
  let ps = await leer();
  if (!ps.length && si(c.activa)) { await crearTamano(db, c, 'PINTA', 473); ps = await leer(); }
  const otra = c.cerveza && c.cerveceria && !c.cerveza.toUpperCase().includes(c.cerveceria.toUpperCase()) ? ` ${c.cerveceria}` : '';
  const cerveza = c.cerveza ? `${c.cerveza}${otra}` : c.nombre || '', base = corto(`CANILLA ${c.numero}${cerveza ? ` - ${cerveza}` : ''}`, 110).toUpperCase();
  const vivos = ps.filter((p) => !si(p.quitado)), varios = vivos.length > 1;
  for (const p of ps) {
    const t = corto(p.tamano, 30).toUpperCase(), activo = si(c.activa) && si(c.en_venta) && !si(p.quitado);
    const nombre = `${base} ${t}`.trim(), g = varios && !si(p.quitado) ? base : null, v = g ? t : null;
    if (p.nombre !== nombre || si(p.activo) !== activo || (p.variante_grupo || null) !== g || (p.variante || null) !== v) {
      await db.query('UPDATE productos SET nombre = $2, activo = $3, variante_grupo = $4, variante = $5 WHERE id = $1', [p.producto_id, nombre, activo, g, v]);
    }
  }
  return base;
}
async function crearTamano(db, c, tamano, ml) {
  const codigo = `CAN-${c.id}-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 46656).toString(36).toUpperCase()}`;
  const { rows } = await db.query("INSERT INTO productos (codigo, nombre, categoria, unidad, activo, tipo, gestion_stock) VALUES ($1,$2,$3,'UN',TRUE,'PRODUCTO',FALSE) RETURNING id", [codigo, `CANILLA ${c.numero} ${tamano}`, CATEGORIA]);
  const id = Number(rows[0].id);
  await db.query('INSERT INTO producto_sucursales (producto_id, sucursal_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, c.sucursal_id]);
  await db.query('INSERT INTO canilla_productos (producto_id, canilla_id, ml, propio, tamano) VALUES ($1,$2,$3,TRUE,$4)', [id, c.id, ml, tamano]);
  // Si una carta ya muestra canillas de este local, el tamaño (o la canilla) nueva se suma sola, al lado de sus hermanos
  await db.query(`INSERT INTO pos_carta_items (carta_id, producto_id, seccion, orden)
    SELECT DISTINCT ON (i.carta_id) i.carta_id, $1::int, i.seccion, i.orden FROM pos_carta_items i JOIN canilla_productos cp ON cp.producto_id = i.producto_id AND cp.propio JOIN canillas ca ON ca.id = cp.canilla_id AND ca.sucursal_id = $3
    ORDER BY i.carta_id, (cp.canilla_id = $2) DESC, i.orden DESC ON CONFLICT DO NOTHING`, [id, c.id, c.sucursal_id]);
  return id;
}
const SQL_BARRIL = `SELECT b.*, c.numero AS canilla_numero, p.nombre AS proveedor FROM barriles b
  LEFT JOIN canillas c ON c.id = b.canilla_id LEFT JOIN proveedores p ON p.id = b.proveedor_id`;

module.exports = function canillas({ route, query, tx, fail, permitir, toInt, str }) {
  // Avisa a las pantallas de venta que cambió el catálogo del local
  const avisar = (suc) => { try { require('./pos').bump(Number(suc)); } catch (_) { /* el catálogo se renueva solo */ } };
  const sucursalesDe = async (user) => {
    const { rows } = await query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY id');
    return rows.map((s) => ({ id: Number(s.id), nombre: s.nombre })).filter((s) => !user.sucursales || user.sucursales.map(Number).includes(s.id));
  };
  const sucOk = (user, suc) => { if (!suc) fail(400, 'Elegí la sucursal'); if (user.sucursales && !user.sucursales.map(Number).includes(Number(suc))) fail(403, 'No tenés acceso a esa sucursal'); return Number(suc); };
  async function barril(db, id, user) {
    const { rows } = await db.query(`${SQL_BARRIL} WHERE b.id = $1`, [id]);
    if (!rows[0]) fail(404, 'Barril inexistente');
    if (user) sucOk(user, rows[0].sucursal_id);
    return rows[0];
  }
  async function canilla(db, id, user) {
    const { rows } = await db.query('SELECT * FROM canillas WHERE id = $1', [id]);
    if (!rows[0]) fail(404, 'Canilla inexistente');
    if (user) sucOk(user, rows[0].sucursal_id);
    return rows[0];
  }

  // Tablero: canillas con su barril, barriles en depósito y terminados
  route('GET', '/api/canillas', async ({ user, url }) => {
    permitir(user, 'canillas');
    const sucs = await sucursalesDe(user);
    const suc = toInt(url.searchParams.get('suc')) || (sucs[0] || {}).id;
    if (!suc) return { sucursales: sucs, canillas: [], stock: [], terminados: [] };
    sucOk(user, suc);
    const { rows: cs } = await query('SELECT * FROM canillas WHERE sucursal_id = $1 ORDER BY numero', [suc]);
    const { rows: bs } = await query(`${SQL_BARRIL} WHERE b.sucursal_id = $1 AND (b.estado IN ('CONECTADO','STOCK') OR (b.estado = 'TERMINADO' AND b.terminado_en > now() - interval '60 days')) ORDER BY b.terminado_en DESC NULLS LAST, b.creado_en`, [suc]);
    const cons = await consumos(query, bs.filter((b) => b.estado !== 'STOCK').map((b) => ({ id: Number(b.id) })));
    const barriles = bs.map((b) => armarBarril(b, cons.get(Number(b.id))));
    const { rows: cp } = await query(`SELECT cp.canilla_id, cp.producto_id, cp.ml, cp.propio, cp.tamano, p.nombre, pp.precio FROM canilla_productos cp JOIN productos p ON p.id = cp.producto_id AND NOT cp.quitado
      LEFT JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = $1 JOIN canillas c ON c.id = cp.canilla_id AND c.sucursal_id = $1 ORDER BY cp.ml`, [suc]);
    const { rows: aj } = await query(`SELECT a.*, u.nombre AS usuario FROM barril_ajustes a JOIN barriles b ON b.id = a.barril_id LEFT JOIN usuarios u ON u.id = a.usuario_id
      WHERE b.sucursal_id = $1 AND b.estado = 'CONECTADO' ORDER BY a.creado_en DESC`, [suc]);
    return {
      sucursales: sucs, sucursal: suc,
      canillas: cs.map((c) => {
        const b = barriles.find((x) => x.estado === 'CONECTADO' && x.canilla_id === Number(c.id)) || null;
        if (b) b.ajustes_lista = aj.filter((a) => Number(a.barril_id) === b.id).slice(0, 10).map((a) => ({ tipo: a.tipo, litros: n(a.litros), nota: a.nota, usuario: a.usuario, fecha: a.creado_en }));
        const prods = cp.filter((x) => Number(x.canilla_id) === Number(c.id)).map((x) => ({ producto_id: Number(x.producto_id), nombre: x.nombre, propio: si(x.propio), tamano: x.tamano, ml: Number(x.ml), precio: n(x.precio),
          costo: b && b.costo_litro != null ? r2((b.costo_litro * Number(x.ml)) / 1000) : null }));
        return { id: Number(c.id), numero: Number(c.numero), nombre: c.nombre, activa: si(c.activa), en_venta: si(c.en_venta), barril: b, productos: prods };
      }),
      stock: barriles.filter((b) => b.estado === 'STOCK'),
      terminados: barriles.filter((b) => b.estado === 'TERMINADO').slice(0, 40),
    };
  });

  // ---- Configuración de canillas ----
  route('POST', '/api/canillas', async ({ user, body }) => {
    permitir(user, 'canillasConfig');
    const suc = sucOk(user, toInt(body.sucursal_id));
    let numero = toInt(body.numero);
    if (!numero) { const { rows } = await query('SELECT COALESCE(max(numero), 0) + 1 AS n FROM canillas WHERE sucursal_id = $1', [suc]); numero = Number(rows[0].n); }
    const cuantas = Math.min(Math.max(toInt(body.cantidad) || 1, 1), 30);
    const ids = [];
    for (let k = 0; k < cuantas; k++) {
      try {
        const { rows } = await query('INSERT INTO canillas (sucursal_id, numero, nombre) VALUES ($1,$2,$3) RETURNING id', [suc, numero + k, cuantas === 1 ? str(body.nombre, 40) : null]);
        ids.push(Number(rows[0].id));
      } catch (e) { if (e.code === '23505' || /duplicate|unique/i.test(e.message)) fail(409, `Ya existe la canilla ${numero + k}`); throw e; }
    }
    for (const id of ids) await tx((db) => sincronizar(db, id));
    return { ids };
  });
  route('PUT', '/api/canillas/:id', async ({ user, body, params }) => {
    permitir(user, 'canillasConfig');
    const c = await canilla({ query }, toInt(params.id), user);
    const numero = body.numero === undefined ? Number(c.numero) : toInt(body.numero);
    if (!(numero > 0)) fail(400, 'Poné el número de canilla');
    try {
      await query('UPDATE canillas SET numero = $2, nombre = $3, activa = $4 WHERE id = $1', [c.id, numero, body.nombre === undefined ? c.nombre : str(body.nombre, 40), body.activa === undefined ? si(c.activa) : !!body.activa]);
    } catch (e) { if (e.code === '23505' || /duplicate|unique/i.test(e.message)) fail(409, `Ya existe la canilla ${numero}`); throw e; }
    await tx((db) => sincronizar(db, c.id)); avisar(c.sucursal_id);
    return { ok: true };
  });
  route('DELETE', '/api/canillas/:id', async ({ user, params }) => {
    permitir(user, 'canillasConfig');
    const c = await canilla({ query }, toInt(params.id), user);
    const { rows } = await query("SELECT 1 FROM barriles WHERE canilla_id = $1 AND estado = 'CONECTADO'", [c.id]);
    if (rows.length) fail(400, 'La canilla tiene un barril conectado: terminalo o desconectalo primero');
    const { rows: hist } = await query('SELECT 1 FROM barriles WHERE canilla_id = $1 LIMIT 1', [c.id]);
    if (hist.length) { await query('UPDATE canillas SET activa = FALSE WHERE id = $1', [c.id]); await tx((db) => sincronizar(db, c.id)); avisar(c.sucursal_id); return { ok: true, desactivada: true }; }
    // Sus productos: se borran si nunca se vendieron; si no, quedan inactivos
    const { rows: pr } = await query('SELECT producto_id FROM canilla_productos WHERE canilla_id = $1 AND propio', [c.id]);
    for (const p of pr) { await query('UPDATE productos SET activo = FALSE WHERE id = $1', [p.producto_id]); try { await query('DELETE FROM productos WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM pos_venta_items WHERE producto_id = $1)', [p.producto_id]); } catch (_) { /* está en uso: queda inactivo */ } }
    await query('DELETE FROM canillas WHERE id = $1', [c.id]); avisar(c.sucursal_id);
    return { ok: true };
  });
  // Precio y venta: los tamaños de la canilla, cada uno con sus ml y su precio
  route('PUT', '/api/canillas/:id/venta', async ({ user, body, params }) => {
    permitir(user, 'canillasConfig');
    const c = await canilla({ query }, toInt(params.id), user), vistos = new Set();
    const ts = (Array.isArray(body.tamanos) ? body.tamanos : []).slice(0, 8).map((x) => {
      const tamano = corto(x.tamano, 30).toUpperCase(), ml = toInt(x.ml), precio = x.precio === '' || x.precio == null ? null : Math.round(Number(String(x.precio).replace(',', '.')) * 100) / 100;
      if (!tamano) fail(400, 'Poné el nombre de cada tamaño (por ejemplo Pinta)');
      if (vistos.has(tamano)) fail(400, `El tamaño ${tamano} está repetido`); vistos.add(tamano);
      if (!(ml > 0 && ml <= 20000)) fail(400, `Poné los ml de ${tamano}`);
      if (precio != null && !(precio > 0 && precio < 1e9)) fail(400, `Revisá el precio de ${tamano}`);
      return { tamano, ml, precio };
    });
    if (!ts.length) fail(400, 'Dejá al menos un tamaño');
    const nombre = await tx(async (db) => {
      await db.query('UPDATE canillas SET en_venta = $2 WHERE id = $1', [c.id, body.en_venta === undefined ? si(c.en_venta) : !!body.en_venta]);
      const { rows: ya } = await db.query('SELECT producto_id, tamano FROM canilla_productos WHERE canilla_id = $1 AND propio', [c.id]), ids = new Map(ya.map((x) => [String(x.tamano).toUpperCase(), Number(x.producto_id)]));
      for (const t of ts) {
        let id = ids.get(t.tamano);
        if (id) await db.query('UPDATE canilla_productos SET ml = $2, quitado = FALSE WHERE producto_id = $1', [id, t.ml]); else id = await crearTamano(db, c, t.tamano, t.ml);
        if (t.precio == null) await db.query('DELETE FROM producto_precios WHERE producto_id = $1 AND sucursal_id = $2', [id, c.sucursal_id]);
        else await db.query('INSERT INTO producto_precios (producto_id, sucursal_id, precio) VALUES ($1,$2,$3) ON CONFLICT (producto_id, sucursal_id) DO UPDATE SET precio = EXCLUDED.precio', [id, c.sucursal_id, t.precio]);
      }
      // El tamaño que se saca deja de venderse, pero lo que ya se vendió sigue descontando del barril
      for (const [t, id] of ids) if (!vistos.has(t)) await db.query('UPDATE canilla_productos SET quitado = TRUE WHERE producto_id = $1', [id]);
      return sincronizar(db, c.id);
    });
    avisar(c.sucursal_id);
    return { ok: true, nombre };
  });
  // Otros productos del POS que también salen de la canilla (con sus ml)
  route('PUT', '/api/canillas/:id/productos', async ({ user, body, params }) => {
    permitir(user, 'canillasConfig');
    const c = await canilla({ query }, toInt(params.id), user);
    const items = (Array.isArray(body.items) ? body.items : []).map((x) => ({ producto_id: toInt(x.producto_id), ml: toInt(x.ml) })).filter((x) => x.producto_id && x.ml > 0);
    if (items.some((x) => x.ml > 20000)) fail(400, 'Revisá los ml: hay uno demasiado grande');
    return tx(async (db) => {
      await db.query('DELETE FROM canilla_productos WHERE canilla_id = $1 AND NOT propio', [c.id]);
      for (const x of items) {
        await db.query('INSERT INTO canilla_productos (producto_id, canilla_id, ml) VALUES ($1,$2,$3) ON CONFLICT (producto_id) DO UPDATE SET canilla_id = EXCLUDED.canilla_id, ml = EXCLUDED.ml WHERE NOT canilla_productos.propio', [x.producto_id, c.id, x.ml]);
      }
      return { ok: true };
    });
  });
  // Productos que se pueden vincular (los de la sucursal)
  route('GET', '/api/canillas/productos', async ({ user, url }) => {
    permitir(user, 'canillasConfig');
    const suc = sucOk(user, toInt(url.searchParams.get('suc')));
    const { rows } = await query(`SELECT p.id, p.nombre, p.categoria, pp.precio, cp.canilla_id, c.numero AS canilla_numero FROM productos p
      LEFT JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = $1
      LEFT JOIN canilla_productos cp ON cp.producto_id = p.id LEFT JOIN canillas c ON c.id = cp.canilla_id
      WHERE p.activo AND COALESCE(p.tipo, 'PRODUCTO') = 'PRODUCTO' AND cp.propio IS NOT TRUE
        AND (NOT EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = p.id) OR EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = p.id AND ps.sucursal_id = $1))
      ORDER BY (p.categoria ~* 'cerve|chop|birra|pinta|tap|canill') DESC, p.categoria NULLS LAST, p.nombre`, [suc]);
    return rows.map((r) => ({ id: Number(r.id), nombre: r.nombre, categoria: r.categoria, precio: n(r.precio), canilla_id: r.canilla_id ? Number(r.canilla_id) : null, canilla_numero: r.canilla_numero ? Number(r.canilla_numero) : null }));
  });

  // ---- Barriles ----
  const datosBarril = (body) => {
    const cerveza = str(body.cerveza, 80);
    if (!cerveza) fail(400, 'Poné el nombre de la cerveza');
    const litros = Number(String(body.litros ?? '').replace(',', '.'));
    if (!(litros > 0 && litros <= 1000)) fail(400, 'Poné los litros del barril');
    const costo = body.costo === '' || body.costo == null ? null : Number(String(body.costo).replace(',', '.'));
    if (costo != null && !(costo >= 0)) fail(400, 'El costo no puede ser negativo');
    const abv = body.abv === '' || body.abv == null ? null : Number(String(body.abv).replace(',', '.'));
    const ibu = body.ibu === '' || body.ibu == null ? null : toInt(body.ibu);
    const color = /^#[0-9a-f]{6}$/i.test(String(body.color || '')) ? body.color : null;
    const vence = /^\d{4}-\d{2}-\d{2}$/.test(String(body.vence || '')) ? body.vence : null;
    return { cerveza, cerveceria: str(body.cerveceria, 80), estilo: str(body.estilo, 60), abv, ibu, color, litros, costo, proveedor_id: toInt(body.proveedor_id) || null, vence, nota: str(body.nota, 500) };
  };
  route('POST', '/api/barriles', async ({ user, body }) => {
    permitir(user, 'canillas');
    const suc = sucOk(user, toInt(body.sucursal_id));
    const d = datosBarril(body);
    const cuantos = Math.min(Math.max(toInt(body.cantidad) || 1, 1), 50);
    return tx(async (db) => {
      const ids = [];
      for (let k = 0; k < cuantos; k++) {
        const { rows } = await db.query(`INSERT INTO barriles (sucursal_id, cerveza, cerveceria, estilo, abv, ibu, color, litros, costo, proveedor_id, vence, nota, creado_por)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`, [suc, d.cerveza, d.cerveceria, d.estilo, d.abv, d.ibu, d.color, d.litros, d.costo, d.proveedor_id, d.vence, d.nota, user.id]);
        ids.push(Number(rows[0].id));
      }
      if (body.conectar_a) await conectar(db, ids[0], toInt(body.conectar_a), body.anterior, user);
      return { ids };
    });
  });
  route('PUT', '/api/barriles/:id', async ({ user, body, params }) => {
    permitir(user, 'canillas');
    const b = await barril({ query }, toInt(params.id), user);
    const d = datosBarril({ ...b, ...body });
    await query(`UPDATE barriles SET cerveza=$2, cerveceria=$3, estilo=$4, abv=$5, ibu=$6, color=$7, litros=$8, costo=$9, proveedor_id=$10, vence=$11, nota=$12 WHERE id=$1`,
      [b.id, d.cerveza, d.cerveceria, d.estilo, d.abv, d.ibu, d.color, d.litros, d.costo, d.proveedor_id, d.vence, d.nota]);
    if (b.estado === 'CONECTADO') { await tx((db) => sincronizar(db, b.canilla_id)); avisar(b.sucursal_id); }
    return { ok: true };
  });
  async function conectar(db, barrilId, canillaId, anterior, user) {
    const b = await barril(db, barrilId, user);
    const c = await canilla(db, canillaId, user);
    if (Number(c.sucursal_id) !== Number(b.sucursal_id)) fail(400, 'El barril y la canilla son de distintos locales');
    if (b.estado !== 'STOCK') fail(400, 'Ese barril no está en el depósito');
    if (!si(c.activa)) fail(400, 'La canilla está desactivada');
    const { rows: act } = await db.query("SELECT id FROM barriles WHERE canilla_id = $1 AND estado = 'CONECTADO'", [c.id]);
    if (act[0]) await sacar(db, Number(act[0].id), anterior === 'STOCK' ? 'STOCK' : 'TERMINADO');
    await db.query("UPDATE barriles SET estado = 'CONECTADO', canilla_id = $2, conectado_en = now(), terminado_en = NULL WHERE id = $1", [b.id, c.id]);
    await sincronizar(db, c.id); avisar(c.sucursal_id);
  }
  // Saca el barril de la canilla: terminado, o de vuelta al depósito guardando lo que ya salió
  async function sacar(db, id, destino) {
    const { rows } = await db.query(`${SQL_BARRIL} WHERE b.id = $1`, [id]);
    const b = rows[0];
    if (!b || b.estado !== 'CONECTADO') fail(400, 'Ese barril no está conectado');
    if (destino === 'STOCK') {
      const c = (await consumos(db.query.bind(db), [{ id }])).get(id);
      await db.query("UPDATE barriles SET estado = 'STOCK', consumido_previo = consumido_previo + $2, conectado_en = NULL, canilla_id = NULL WHERE id = $1", [id, r2(c.ventas)]);
    } else await db.query("UPDATE barriles SET estado = 'TERMINADO', terminado_en = now() WHERE id = $1", [id]);
    await sincronizar(db, b.canilla_id); avisar(b.sucursal_id);
  }
  route('POST', '/api/barriles/:id/conectar', async ({ user, body, params }) => {
    permitir(user, 'canillas');
    return tx(async (db) => { await conectar(db, toInt(params.id), toInt(body.canilla_id), body.anterior, user); return { ok: true }; });
  });
  route('POST', '/api/barriles/:id/terminar', async ({ user, params }) => {
    permitir(user, 'canillas');
    await barril({ query }, toInt(params.id), user);
    return tx(async (db) => { await sacar(db, toInt(params.id), 'TERMINADO'); return { ok: true }; });
  });
  route('POST', '/api/barriles/:id/desconectar', async ({ user, params }) => {
    permitir(user, 'canillas');
    await barril({ query }, toInt(params.id), user);
    return tx(async (db) => { await sacar(db, toInt(params.id), 'STOCK'); return { ok: true }; });
  });
  route('POST', '/api/barriles/:id/devolver', async ({ user, params }) => {
    permitir(user, 'canillas');
    const b = await barril({ query }, toInt(params.id), user);
    if (b.estado !== 'STOCK') fail(400, 'Solo se devuelven barriles que están en el depósito');
    await query("UPDATE barriles SET estado = 'DEVUELTO', terminado_en = now() WHERE id = $1", [b.id]);
    return { ok: true };
  });
  route('DELETE', '/api/barriles/:id', async ({ user, params }) => {
    permitir(user, 'canillas');
    const b = await barril({ query }, toInt(params.id), user);
    if (b.estado !== 'STOCK' || b.conectado_en || n(b.consumido_previo) > 0) fail(400, 'Solo se borra un barril que nunca se conectó (los demás quedan en el historial)');
    await query('DELETE FROM barriles WHERE id = $1', [b.id]);
    return { ok: true };
  });
  // Ajustes: litros que salieron fuera de las ventas, o una medición ("quedan X litros")
  route('POST', '/api/barriles/:id/ajuste', async ({ user, body, params }) => {
    permitir(user, 'canillas');
    const b = await barril({ query }, toInt(params.id), user);
    if (b.estado !== 'CONECTADO') fail(400, 'Solo se ajusta el barril que está en la canilla');
    const tipo = Object.keys(AJUSTES).includes(body.tipo) ? body.tipo : 'MERMA';
    let litros;
    if (tipo === 'MEDICION') {
      const quedan = Number(String(body.quedan ?? '').replace(',', '.'));
      if (!(quedan >= 0)) fail(400, 'Poné cuántos litros quedan');
      const actual = armarBarril(b, (await consumos(query, [{ id: Number(b.id) }])).get(Number(b.id)));
      if (quedan > actual.litros) fail(400, 'No puede quedar más de lo que tiene el barril');
      litros = r2(actual.quedan - quedan);
      if (Math.abs(litros) < 0.01) return { ok: true, sin_cambio: true };
    } else {
      litros = Number(String(body.litros ?? '').replace(',', '.'));
      if (!(litros > 0 && litros <= 1000)) fail(400, 'Poné los litros');
    }
    await query('INSERT INTO barril_ajustes (barril_id, tipo, litros, nota, usuario_id) VALUES ($1,$2,$3,$4,$5)', [b.id, tipo, litros, str(body.nota, 200), user.id]);
    return { ok: true, litros };
  });

  // Pizarra pública para la TV: qué sale de cada canilla y a qué precio
  route('GET', '/api/canillas/pizarra/:suc', async ({ params }) => {
    const suc = toInt(params.suc);
    const { rows: s } = await query('SELECT id, nombre FROM sucursales WHERE id = $1 AND activo', [suc]);
    if (!s[0]) fail(404, 'Local inexistente');
    const { rows: cs } = await query('SELECT * FROM canillas WHERE sucursal_id = $1 AND activa ORDER BY numero', [suc]);
    const { rows: bs } = await query(`${SQL_BARRIL} WHERE b.sucursal_id = $1 AND b.estado = 'CONECTADO'`, [suc]);
    const cons = await consumos(query, bs.map((b) => ({ id: Number(b.id) })));
    const { rows: cp } = await query(`SELECT cp.canilla_id, cp.ml, cp.tamano, p.nombre, pp.precio FROM canilla_productos cp JOIN productos p ON p.id = cp.producto_id AND p.activo
      LEFT JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = $1 JOIN canillas c ON c.id = cp.canilla_id AND c.sucursal_id = $1 ORDER BY cp.ml`, [suc]);
    return {
      local: s[0].nombre,
      canillas: cs.map((c) => {
        const b = bs.find((x) => Number(x.canilla_id) === Number(c.id));
        const a = b ? armarBarril(b, cons.get(Number(b.id))) : null;
        return { numero: Number(c.numero), nombre: c.nombre, cerveza: a ? a.cerveza : null, cerveceria: a ? a.cerveceria : null, estilo: a ? a.estilo : null, abv: a ? a.abv : null, ibu: a ? a.ibu : null,
          color: a ? a.color : null, ultimos: a ? a.pct <= 15 : false,
          vasos: cp.filter((x) => Number(x.canilla_id) === Number(c.id) && n(x.precio) > 0).map((x) => ({ nombre: x.tamano || x.nombre, tamano: x.tamano, ml: Number(x.ml), precio: n(x.precio) })) };
      }),
    };
  }, { auth: false });
};

// Para Costos: costo por litro del barril conectado en cada canilla, y ml de cada producto vinculado
module.exports.costosCanilla = async function costosCanilla(db) {
  try {
    const { rows } = await db.query(`SELECT cp.producto_id, cp.ml, b.costo, b.litros FROM canilla_productos cp
      JOIN barriles b ON b.canilla_id = cp.canilla_id AND b.estado = 'CONECTADO' AND b.costo IS NOT NULL`);
    return new Map(rows.map((r) => [Number(r.producto_id), r2((Number(r.costo) / Number(r.litros)) * Number(r.ml) / 1000)]));
  } catch (_) { return new Map(); }
};
// Para el panel: barriles por terminarse y canillas vacías
module.exports.alertas = async function alertas(query, sucursales) {
  const { rows: bs } = await query(`${SQL_BARRIL} WHERE b.estado = 'CONECTADO'${sucursales ? ' AND b.sucursal_id = ANY($1::int[])' : ''}`, sucursales ? [`{${sucursales.join(',')}}`] : []);
  const cons = await consumos(query, bs.map((b) => ({ id: Number(b.id) })));
  const { rows: ss } = await query('SELECT id, nombre FROM sucursales');
  const nom = new Map(ss.map((x) => [Number(x.id), x.nombre]));
  const bajos = bs.map((b) => ({ ...armarBarril(b, cons.get(Number(b.id))), sucursal: nom.get(Number(b.sucursal_id)) })).filter((b) => b.pct <= 15);
  const { rows: vacias } = await query(`SELECT c.numero, s.nombre AS sucursal FROM canillas c JOIN sucursales s ON s.id = c.sucursal_id
    WHERE c.activa AND NOT EXISTS (SELECT 1 FROM barriles b WHERE b.canilla_id = c.id AND b.estado = 'CONECTADO')${sucursales ? ' AND c.sucursal_id = ANY($1::int[])' : ''} ORDER BY s.nombre, c.numero`, sucursales ? [`{${sucursales.join(',')}}`] : []);
  return { bajos, vacias };
};
module.exports.AJUSTES = AJUSTES;
// Al arrancar: que toda canilla activa tenga su producto
module.exports.sincronizarTodas = async function sincronizarTodas(pool) {
  const { rows } = await pool.query('SELECT id FROM canillas');
  for (const r of rows) { try { await sincronizar(pool, Number(r.id)); } catch (e) { console.error('Canilla', r.id, e.message); } }
};
