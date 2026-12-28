// Modelo de costos simple:
//  - Ingrediente: costo por unidad (de la última compra o cargado a mano) + merma %. Costo efectivo = costo / (1 − merma).
//  - Producto: costo por ficha (insumos × cantidad ÷ lo que rinde + otros costos por unidad), por la receta de
//    producción si no tiene ficha, o un costo fijo (lo que se compra hecho: una cerveza, un vino).
//    Una ficha puede usar otros productos con costo (p. ej. "Masa" dentro de una pizza).
//  - Contra el precio de venta de cada sucursal (sin IVA): costo %, margen y precio sugerido para el costo objetivo
//    (el de la subcategoría, si no el de la categoría, si no el general).
const n = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const r2 = (v) => (v == null ? null : Math.round((Number(v) + Number.EPSILON) * 100) / 100);
const si = (v) => v === true || v === 't' || v === 'true';
const SEP = ' / ';

async function cargarModelo(db) {
  const { rows: prods } = await db.query(`SELECT id, codigo, nombre, COALESCE(tipo, 'PRODUCTO') AS tipo, categoria, unidad, costo, merma_pct, costo_manual, costo_modo,
      costo_en, iva, activo FROM productos`);
  const { rows: fichas } = await db.query('SELECT producto_id, rinde, extra, nota, actualizado_en FROM costo_fichas');
  const { rows: fi } = await db.query('SELECT producto_id, insumo_id, cantidad FROM costo_ficha_items');
  const { rows: rec } = await db.query('SELECT r.producto_id, r.rendimiento, i.insumo_id, i.cantidad FROM recetas r JOIN receta_insumos i ON i.producto_id = r.producto_id');
  const P = new Map(prods.map((p) => [Number(p.id), { ...p, id: Number(p.id), costo: n(p.costo), merma_pct: n(p.merma_pct) || 0, iva: n(p.iva) == null ? 21 : n(p.iva), activo: si(p.activo), costo_manual: si(p.costo_manual) }]));
  const F = new Map(fichas.map((f) => [Number(f.producto_id), { rinde: n(f.rinde) || 1, extra: n(f.extra) || 0, nota: f.nota, actualizado_en: f.actualizado_en, items: [] }]));
  fi.forEach((x) => { const f = F.get(Number(x.producto_id)); if (f) f.items.push({ insumo_id: Number(x.insumo_id), cantidad: n(x.cantidad) }); });
  const R = new Map();
  rec.forEach((x) => { const k = Number(x.producto_id); if (!R.has(k)) R.set(k, { rinde: n(x.rendimiento) || 1, items: [] }); R.get(k).items.push({ insumo_id: Number(x.insumo_id), cantidad: n(x.cantidad) }); });
  const C = await require('./canillas').costosCanilla(db);
  return { P, F, R, C };
}

// Costo por unidad de cada producto/ingrediente. Devuelve { costo, origen, faltan[] }
function costeador({ P, F, R, C = new Map() }) {
  const memo = new Map();
  const sumar = (items, rinde, extra, pila) => {
    let total = 0; const faltan = [];
    for (const it of items) {
      const c = calc(it.insumo_id, pila);
      const ins = P.get(it.insumo_id);
      if (c.costo == null) { faltan.push(ins ? ins.nombre : `#${it.insumo_id}`); continue; }
      if (c.faltan.length) faltan.push(...c.faltan);
      total += c.costo * it.cantidad;
    }
    return { costo: r2(total / (rinde || 1) + (extra || 0)), faltan: [...new Set(faltan)] };
  };
  function calc(id, pila = new Set()) {
    if (memo.has(id)) return memo.get(id);
    const p = P.get(id);
    if (!p) return { costo: null, origen: null, faltan: [] };
    if (pila.has(id)) return { costo: null, origen: 'CICLO', faltan: [p.nombre] };
    const pila2 = new Set(pila); pila2.add(id);
    let out;
    if (p.tipo === 'INGREDIENTE') {
      const merma = Math.min(Math.max(p.merma_pct || 0, 0), 95);
      out = { costo: p.costo == null ? null : r2(p.costo / (1 - merma / 100)), origen: p.costo == null ? null : 'INGREDIENTE', faltan: [] };
    } else {
      const f = F.get(id), r = R.get(id), modo = p.costo_modo || 'AUTO';
      if (modo !== 'FIJO' && f && f.items.length) out = { ...sumar(f.items, f.rinde, f.extra, pila2), origen: 'FICHA' };
      else if (modo !== 'FIJO' && C.has(id)) out = { costo: C.get(id), origen: 'CANILLA', faltan: [] };
      else if (modo === 'AUTO' && r && r.items.length) out = { ...sumar(r.items, r.rinde, 0, pila2), origen: 'RECETA' };
      else out = { costo: p.costo, origen: p.costo == null ? null : 'FIJO', faltan: [] };
    }
    memo.set(id, out);
    return out;
  }
  return calc;
}

module.exports = function costos({ route, query, tx, fail, permitir, toInt, str }) {
  const objetivoGeneral = async () => { const { rows } = await query("SELECT valor FROM app_config WHERE clave = 'costo_objetivo'"); return n(rows[0] && rows[0].valor) || 30; };
  async function objetivos() {
    const general = await objetivoGeneral();
    const { rows } = await query("SELECT c.nombre, c.objetivo_costo, p.nombre AS padre, p.objetivo_costo AS obj_padre FROM categorias c LEFT JOIN categorias p ON p.id = c.padre_id WHERE c.tipo = 'PRODUCTO'");
    const m = new Map();
    rows.forEach((r) => { m.set(r.padre ? `${r.padre}${SEP}${r.nombre}` : r.nombre, n(r.objetivo_costo) || (r.padre ? n(r.obj_padre) : null) || null); });
    return { general, de: (cat) => (cat && m.get(cat)) || (cat && m.get(cat.split(SEP)[0])) || general };
  }
  const sucOk = (user, suc) => { if (user.sucursales && suc && !user.sucursales.map(Number).includes(suc)) fail(403, 'No tenés acceso a esa sucursal'); };
  async function visibles(suc) {
    const { rows } = await query('SELECT producto_id, array_agg(sucursal_id) AS s FROM producto_sucursales GROUP BY producto_id');
    const m = new Map(rows.map((r) => [Number(r.producto_id), (Array.isArray(r.s) ? r.s : String(r.s).replace(/[{}]/g, '').split(',')).map(Number)]));
    return (id) => !suc || !m.has(id) || m.get(id).includes(suc);
  }
  async function precios(suc) {
    const { rows } = await query('SELECT producto_id, sucursal_id, precio FROM producto_precios' + (suc ? ' WHERE sucursal_id = $1' : ''), suc ? [suc] : []);
    return rows;
  }
  const analisis = (costo, precio, iva, obj) => {
    if (precio == null || !(precio > 0)) return { precio: null, neto: null, pct: null, margen: null, sugerido: costo != null ? Math.ceil((costo / (obj / 100)) * (1 + iva / 100) / 100) * 100 : null };
    const neto = r2(precio / (1 + iva / 100));
    return { precio: r2(precio), neto, pct: costo != null ? r2((costo / neto) * 100) : null, margen: costo != null ? r2(neto - costo) : null,
      sugerido: costo != null ? Math.ceil((costo / (obj / 100)) * (1 + iva / 100) / 100) * 100 : null };
  };

  route('GET', '/api/costos', async ({ user, url }) => {
    permitir(user, 'costos');
    const suc = toInt(url.searchParams.get('suc')) || null;
    sucOk(user, suc);
    const modelo = await cargarModelo({ query });
    const calc = costeador(modelo), ve = await visibles(suc), obj = await objetivos();
    const pr = new Map((await precios(suc)).map((x) => [Number(x.producto_id), n(x.precio)]));
    const usos = new Map();
    for (const [pid, f] of modelo.F) f.items.forEach((i) => { if (!usos.has(i.insumo_id)) usos.set(i.insumo_id, new Set()); usos.get(i.insumo_id).add(pid); });
    for (const [pid, r] of modelo.R) r.items.forEach((i) => { if (!usos.has(i.insumo_id)) usos.set(i.insumo_id, new Set()); usos.get(i.insumo_id).add(pid); });
    const { rows: hist } = await query('SELECT DISTINCT ON (producto_id) producto_id, costo_antes, costo, creado_en, origen FROM costo_historial ORDER BY producto_id, creado_en DESC');
    const ult = new Map(hist.map((h) => [Number(h.producto_id), h]));
    const productos = [], ingredientes = [];
    for (const p of modelo.P.values()) {
      if (!p.activo || !ve(p.id)) continue;
      const c = calc(p.id), h = ult.get(p.id);
      const varia = h && n(h.costo_antes) > 0 && n(h.costo) != null ? r2(((n(h.costo) - n(h.costo_antes)) / n(h.costo_antes)) * 100) : null;
      if (p.tipo === 'INGREDIENTE') {
        ingredientes.push({ id: p.id, codigo: p.codigo, nombre: p.nombre, categoria: p.categoria, unidad: p.unidad, costo: p.costo, merma_pct: p.merma_pct, costo_efectivo: c.costo,
          costo_manual: p.costo_manual, usado_en: usos.has(p.id) ? usos.get(p.id).size : 0, variacion: varia, cambio_en: h ? h.creado_en : p.costo_en });
      } else {
        const o = obj.de(p.categoria);
        productos.push({ id: p.id, codigo: p.codigo, nombre: p.nombre, categoria: p.categoria, unidad: p.unidad, iva: p.iva, costo: c.costo, origen: c.origen, faltan: c.faltan,
          modo: p.costo_modo, objetivo: o, usado_en: usos.has(p.id) ? usos.get(p.id).size : 0, variacion: c.origen === 'FIJO' ? varia : null, ...analisis(c.costo, pr.get(p.id), p.iva, o) });
      }
    }
    const orden = (a, b) => String(a.categoria || '~').localeCompare(String(b.categoria || '~'), 'es') || a.nombre.localeCompare(b.nombre, 'es');
    productos.sort(orden); ingredientes.sort(orden);
    return { objetivo: obj.general, sucursal: suc, productos, ingredientes };
  });

  route('GET', '/api/costos/producto/:id', async ({ user, params }) => {
    permitir(user, 'costos');
    const id = toInt(params.id);
    const modelo = await cargarModelo({ query });
    const p = modelo.P.get(id);
    if (!p) fail(404, 'Producto inexistente');
    const calc = costeador(modelo), obj = await objetivos();
    const linea = (it) => { const ins = modelo.P.get(it.insumo_id) || {}; const c = calc(it.insumo_id); return { insumo_id: it.insumo_id, nombre: ins.nombre, unidad: ins.unidad, tipo: ins.tipo, cantidad: it.cantidad, costo_unit: c.costo, subtotal: c.costo == null ? null : r2(c.costo * it.cantidad) }; };
    const f = modelo.F.get(id), r = modelo.R.get(id);
    const { rows: sucs } = await query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY id');
    const ve = await visibles(null), { rows: ps } = await query('SELECT sucursal_id FROM producto_sucursales WHERE producto_id = $1', [id]);
    const susSuc = ps.map((x) => Number(x.sucursal_id));
    const pr = new Map((await precios(null)).filter((x) => Number(x.producto_id) === id).map((x) => [Number(x.sucursal_id), n(x.precio)]));
    const c = calc(id), o = obj.de(p.categoria);
    const insumos = [...modelo.P.values()].filter((x) => x.activo && x.id !== id && (x.tipo === 'INGREDIENTE' || calc(x.id).costo != null || (modelo.F.get(x.id) || {}).items))
      .map((x) => ({ id: x.id, nombre: x.nombre, unidad: x.unidad, tipo: x.tipo, categoria: x.categoria, costo_unit: calc(x.id).costo }))
      .sort((a, b) => (a.tipo !== b.tipo ? (a.tipo === 'INGREDIENTE' ? -1 : 1) : a.nombre.localeCompare(b.nombre, 'es')));
    const { rows: hist } = await query('SELECT h.costo_antes, h.costo, h.origen, h.creado_en, u.nombre AS usuario FROM costo_historial h LEFT JOIN usuarios u ON u.id = h.usuario_id WHERE h.producto_id = $1 ORDER BY h.creado_en DESC LIMIT 8', [id]);
    return {
      producto: { id, nombre: p.nombre, codigo: p.codigo, tipo: p.tipo, categoria: p.categoria, unidad: p.unidad, iva: p.iva, modo: p.costo_modo || 'AUTO', costo_fijo: p.costo, merma_pct: p.merma_pct, costo_manual: p.costo_manual, fudo: !!(p.fudo_ing_id || p.fudo_bar_ing_id) },
      costo: c.costo, origen: c.origen, faltan: c.faltan, objetivo: o,
      ficha: f ? { rinde: f.rinde, extra: f.extra, nota: f.nota, items: f.items.map(linea) } : null,
      receta: r ? { rinde: r.rinde, items: r.items.map(linea) } : null,
      precios: sucs.filter((s) => (!susSuc.length || susSuc.includes(Number(s.id))) && (!user.sucursales || user.sucursales.map(Number).includes(Number(s.id))))
        .map((s) => ({ sucursal_id: Number(s.id), sucursal: s.nombre, ...analisis(c.costo, pr.get(Number(s.id)), p.iva, o) })),
      historial: hist.map((h) => ({ costo_antes: n(h.costo_antes), costo: n(h.costo), origen: h.origen, fecha: h.creado_en, usuario: h.usuario })),
      insumos, visible: ve(id),
    };
  });

  // Guardar el costo de un producto: ficha (insumos), costo fijo o automático
  route('PUT', '/api/costos/producto/:id', async ({ user, body, params }) => {
    permitir(user, 'costos');
    const id = toInt(params.id);
    const modo = ['AUTO', 'FICHA', 'FIJO'].includes(body.modo) ? body.modo : 'AUTO';
    return tx(async (db) => {
      const { rows } = await db.query("SELECT id, costo, COALESCE(tipo, 'PRODUCTO') AS tipo FROM productos WHERE id = $1", [id]);
      if (!rows[0]) fail(404, 'Producto inexistente');
      if (rows[0].tipo === 'INGREDIENTE') fail(400, 'Es un ingrediente: su costo se carga en la lista de ingredientes');
      const items = (Array.isArray(body.items) ? body.items : []).map((i) => ({ insumo_id: toInt(i.insumo_id), cantidad: Number(String(i.cantidad).replace(',', '.')) }))
        .filter((i) => Number.isInteger(i.insumo_id) && i.insumo_id !== id && i.cantidad > 0);
      if (new Set(items.map((i) => i.insumo_id)).size !== items.length) fail(400, 'Hay un insumo repetido en la ficha');
      const rinde = Number(String(body.rinde || 1).replace(',', '.')), extra = Number(String(body.extra || 0).replace(',', '.'));
      if (!(rinde > 0)) fail(400, 'Lo que rinde tiene que ser mayor a cero');
      if (!(extra >= 0)) fail(400, 'Otros costos no puede ser negativo');
      if (modo === 'FIJO') {
        const fijo = n(String(body.costo ?? '').replace(',', '.'));
        if (fijo == null || !(fijo >= 0)) fail(400, 'Poné el costo por unidad');
        if (n(rows[0].costo) !== fijo) await db.query("INSERT INTO costo_historial (producto_id, costo_antes, costo, origen, usuario_id) VALUES ($1,$2,$3,'MANUAL',$4)", [id, rows[0].costo, fijo, user.id]);
        await db.query('UPDATE productos SET costo = $2, costo_modo = $3, costo_manual = TRUE, costo_en = now(), actualizado_en = now() WHERE id = $1', [id, fijo, modo]);
      } else await db.query('UPDATE productos SET costo_modo = $2, actualizado_en = now() WHERE id = $1', [id, modo]);
      if (modo === 'FIJO' && !items.length) return { ok: true };
      if (items.length) {
        await db.query(`INSERT INTO costo_fichas (producto_id, rinde, extra, nota) VALUES ($1,$2,$3,$4)
          ON CONFLICT (producto_id) DO UPDATE SET rinde = EXCLUDED.rinde, extra = EXCLUDED.extra, nota = EXCLUDED.nota, actualizado_en = now()`, [id, rinde, extra, str(body.nota, 500)]);
        await db.query('DELETE FROM costo_ficha_items WHERE producto_id = $1', [id]);
        for (const i of items) await db.query('INSERT INTO costo_ficha_items (producto_id, insumo_id, cantidad) VALUES ($1,$2,$3)', [id, i.insumo_id, i.cantidad]);
      } else if (body.items !== undefined) await db.query('DELETE FROM costo_fichas WHERE producto_id = $1', [id]);
      // Evitar ciclos (A usa B y B usa A)
      const modelo = await cargarModelo(db);
      const c = costeador(modelo)(id);
      if (c.origen === 'CICLO' || (c.faltan || []).includes(modelo.P.get(id).nombre)) fail(400, 'La ficha se usa a sí misma a través de otro producto');
      return { ok: true, costo: c.costo, faltan: c.faltan };
    });
  });

  // Costo y merma de un ingrediente
  route('PUT', '/api/costos/ingrediente/:id', async ({ user, body, params }) => {
    permitir(user, 'costos');
    const id = toInt(params.id);
    const { rows } = await query("SELECT id, costo, merma_pct, COALESCE(tipo, 'PRODUCTO') AS tipo FROM productos WHERE id = $1", [id]);
    if (!rows[0]) fail(404, 'Ingrediente inexistente');
    let costo = body.costo === undefined ? n(rows[0].costo) : body.costo === null || body.costo === '' ? null : n(String(body.costo).replace(',', '.'));
    // Se compra por envase (botella, bolsa…): costo por unidad = precio del envase ÷ lo que trae
    if (body.contenido !== undefined || body.costo_envase !== undefined) {
      const num = (x) => (x === null || x === undefined || x === '' ? null : Number(String(x).replace(',', '.'))), cont = num(body.contenido), env = num(body.costo_envase);
      if ((cont !== null && !(cont > 0)) || (env !== null && !(env >= 0))) fail(400, 'Revisá el precio y el contenido del envase');
      await query('UPDATE productos SET contenido = $2, costo_envase = $3 WHERE id = $1', [id, cont, env]);
      if (cont && env !== null) costo = r2(env / cont);
    }
    const merma = body.merma_pct === undefined ? n(rows[0].merma_pct) : (n(String(body.merma_pct).replace(',', '.')) || 0);
    if (costo != null && !(costo >= 0)) fail(400, 'El costo no puede ser negativo');
    if (!(merma >= 0 && merma < 95)) fail(400, 'La merma va de 0 a 94 %');
    const cambia = n(rows[0].costo) !== costo;
    if (cambia) await query("INSERT INTO costo_historial (producto_id, costo_antes, costo, origen, usuario_id) VALUES ($1,$2,$3,'MANUAL',$4)", [id, rows[0].costo, costo, user.id]);
    await query(`UPDATE productos SET costo = $2, merma_pct = $3${cambia ? ', costo_manual = TRUE, costo_en = now()' : ''}, actualizado_en = now() WHERE id = $1`, [id, costo, merma]);
    return { ok: true };
  });
  route('PUT', '/api/costos/objetivo', async ({ user, body }) => {
    permitir(user, 'costos');
    const v = Number(String(body.objetivo).replace(',', '.'));
    if (!(v > 0 && v < 100)) fail(400, 'El costo objetivo va entre 1 y 99 %');
    await query("INSERT INTO app_config (clave, valor) VALUES ('costo_objetivo', $1) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor", [String(v)]);
    return { ok: true };
  });
};
module.exports.cargarModelo = cargarModelo;
module.exports.costeador = costeador;
