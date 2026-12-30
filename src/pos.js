// POS propio de los dos locales: salón con mesas y mozos, mostrador, delivery, comandas a cocina y barra
// (pantalla + comanderas), caja con turnos y arqueo, cuentas corrientes y factura electrónica de ARCA.
const crypto = require('crypto');
const arca = require('./arca');
const qr = require('./qr');

const n = (v) => Number(v || 0);
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const si = (v) => v === true || v === 't' || v === 'true' || v === 1;
const ESTACIONES = ['COCINA', 'BARRA', 'NINGUNA'];
const PERMS_POS = ['posVender', 'posCobrar', 'posCaja', 'posCocina', 'posCuentas', 'posReportes', 'posConfig', 'posAnular'];

// ---------- ESC/POS (comanderas) ----------
// Página de códigos PC858 (español con €): ESC t 19
const CP858 = { 'Ç': 0x80, 'ü': 0x81, 'é': 0x82, 'â': 0x83, 'ä': 0x84, 'à': 0x85, 'ç': 0x87, 'ê': 0x88, 'ë': 0x89, 'è': 0x8a, 'ï': 0x8b, 'î': 0x8c, 'ì': 0x8d, 'Ä': 0x8e, 'É': 0x90, 'ô': 0x93, 'ö': 0x94, 'ò': 0x95, 'û': 0x96, 'ù': 0x97, 'Ö': 0x99, 'Ü': 0x9a, 'á': 0xa0, 'í': 0xa1, 'ó': 0xa2, 'ú': 0xa3, 'ñ': 0xa4, 'Ñ': 0xa5, 'ª': 0xa6, 'º': 0xa7, '¿': 0xa8, '¡': 0xad, 'Á': 0xb5, 'Â': 0xb6, 'À': 0xb7, '°': 0xf8, 'Í': 0xd6, 'Ó': 0xe0, 'Ú': 0xe9, '€': 0xd5, '·': 0xfa };
class Ticket {
  constructor(ancho = 42) { this.w = ancho; this.b = [0x1b, 0x40, 0x1b, 0x74, 19]; }
  raw(...x) { this.b.push(...x); return this; }
  txt(s) { for (const ch of String(s)) { const c = ch.charCodeAt(0); this.b.push(c < 128 ? c : (CP858[ch] || 0x3f)); } return this; }
  ln(s = '') { return this.txt(s).raw(0x0a); }
  centro(on = true) { return this.raw(0x1b, 0x61, on ? 1 : 0); }
  negrita(on = true) { return this.raw(0x1b, 0x45, on ? 1 : 0); }
  grande(on = true) { return this.raw(0x1d, 0x21, on ? 0x11 : 0); }
  alto(on = true) { return this.raw(0x1d, 0x21, on ? 0x01 : 0); }
  linea(c = '-') { return this.ln(c.repeat(this.w)); }
  dos(a, b, w = this.w) { a = String(a); b = String(b); return this.ln(a + ' '.repeat(Math.max(1, w - a.length - b.length)) + b); }
  envolver(s, w = this.w, sangria = '') { const out = []; let l = ''; for (const p of String(s).split(/\s+/)) { if ((l + ' ' + p).trim().length > w - sangria.length) { if (l) out.push(l); l = p; } else l = (l + ' ' + p).trim(); } if (l) out.push(l); out.forEach((x, i) => this.ln((i ? sangria : '') + x)); return this; }
  qr(texto) { const d = Buffer.from(texto, 'utf8'), L = d.length + 3; this.raw(0x1d, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0x00).raw(0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x43, 5).raw(0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x31).raw(0x1d, 0x28, 0x6b, L & 255, L >> 8, 0x31, 0x50, 0x30, ...d).raw(0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30); return this; }
  cortar() { return this.raw(0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x00); }
  base64() { return Buffer.from(this.b).toString('base64'); }
}
const pesos = (v) => '$ ' + r2(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const horaAR = (d = new Date()) => new Date(d).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const cant = (v) => { const x = n(v); return Number.isInteger(x) ? String(x) : x.toLocaleString('es-AR'); };

module.exports = function registrarPos({ route, query, tx, fail, permitir, permitirAlguno, registrarMovimiento, isTrue, toInt, str, pool }) {
  arca.usarPool(pool);
  // Ajustes por sucursal: producto_pos (IVA, estación, visible) y pos_categorias_suc (estación, orden, color, visible)
  const { r3 } = require('./cantidad');
  const hojaCat = (c) => (c && c.includes(' / ') ? c.slice(c.indexOf(' / ') + 3) : c); // "BEBIDAS / Tragos" → "Tragos"
  const JOIN_SUC = (k) => `LEFT JOIN producto_pos ppos ON ppos.producto_id = p.id AND ppos.sucursal_id = $${k} LEFT JOIN pos_categorias_suc pcs ON pcs.sucursal_id = $${k} AND pcs.categoria = p.categoria`;
  const EST_SQL = `COALESCE(ppos.estacion, NULLIF(p.pos_estacion, ''), pcs.estacion, CASE WHEN p.categoria ~* '(bebid|trago|cervez|vino|gin|c[oó]ctel|coctel|aperitiv|whisk|fernet|gaseos|agua|jugo|caf[eé]|licor|vermut|espumante|champ|shot|birra|tirada|barra)' THEN 'BARRA' ELSE 'COCINA' END)`;
  const IVA_SQL = 'COALESCE(ppos.iva, p.iva)';
  const VIS_SQL = 'COALESCE(ppos.visible, p.pos_visible)';
  // ---------- Versión por sucursal: las pantallas consultan cada 2 s y recargan cuando cambia ----------
  const version = new Map(), puente = new Map();
  const bump = (suc) => version.set(Number(suc), (version.get(Number(suc)) || 0) + 1);
  module.exports.bump = bump;
  const CARTAS = require('./cartas');
  CARTAS({ route, query, tx, fail, permitir, toInt, str, bump });
  const algunoPos = (u) => permitirAlguno(u, ...PERMS_POS);

  async function sucursalesDe(user) {
    const { rows } = await query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY id');
    return rows.map((s) => ({ id: Number(s.id), nombre: s.nombre })).filter((s) => !user.sucursales || user.sucursales.includes(s.id));
  }
  function exigirSuc(user, suc) {
    const id = toInt(suc);
    if (!Number.isInteger(id) || id <= 0) fail(400, 'Elegí la sucursal');
    if (user.sucursales && !user.sucursales.includes(id)) fail(403, 'No trabajás en esa sucursal');
    return id;
  }
  async function config(db, suc) {
    const { rows } = await db.query('SELECT * FROM pos_config WHERE sucursal_id = $1', [suc]);
    if (rows[0]) return rows[0];
    const { rows: r } = await db.query('INSERT INTO pos_config (sucursal_id) VALUES ($1) ON CONFLICT (sucursal_id) DO UPDATE SET sucursal_id = EXCLUDED.sucursal_id RETURNING *', [suc]);
    return r[0];
  }
  const cfgPublica = (c) => ({ ...c, arca_produccion: si(c.arca_produccion), descuenta_stock: si(c.descuenta_stock), arca_pv: c.arca_pv == null ? null : Number(c.arca_pv), propina_sugerida: n(c.propina_sugerida), almacen_id: c.almacen_id == null ? null : Number(c.almacen_id), sucursal_id: Number(c.sucursal_id), impresion_token: undefined, tiene_token: !!c.impresion_token, arca_certificado: c.arca_cuit ? arca.configurado(c.arca_cuit) : false });

  // ---------- Ventas: lectura y totales ----------
  async function leerVenta(db, id, { lock = false } = {}) {
    const { rows } = await db.query(`SELECT v.*, m.nombre AS mesa, m.sector, u.nombre AS mozo, c.nombre AS cliente, c.doc_tipo AS cli_doc_tipo, c.doc_nro AS cli_doc_nro,
        c.condicion_iva AS cli_cond, c.cc_habilitada AS cli_cc, c.limite AS cli_limite, s.nombre AS sucursal
      FROM pos_ventas v LEFT JOIN pos_mesas m ON m.id = v.mesa_id LEFT JOIN usuarios u ON u.id = v.mozo_id LEFT JOIN pos_clientes c ON c.id = v.cliente_id
      JOIN sucursales s ON s.id = v.sucursal_id WHERE v.id = $1 ${lock ? 'FOR UPDATE OF v' : ''}`, [id]);
    if (!rows[0]) fail(404, 'Venta inexistente');
    return rows[0];
  }
  // Sin una caja abierta en el local no se vende: ni abrir mesas o pedidos, ni cargar, ni enviar, ni cobrar
  async function hayCaja(db, suc) { const { rows } = await db.query("SELECT 1 FROM pos_turnos WHERE sucursal_id = $1 AND estado = 'ABIERTO' LIMIT 1", [suc]); return rows.length > 0; }
  async function exigirCaja(db, suc) { if (!(await hayCaja(db, suc))) fail(409, 'La caja está cerrada: hay que abrirla para poder vender'); }
  async function ventaCompleta(db, id) {
    const v = await leerVenta(db, id);
    const [{ rows: items }, { rows: pagos }, { rows: cbtes }] = await Promise.all([
      db.query('SELECT i.*, u.nombre AS cargado_por_nombre FROM pos_venta_items i LEFT JOIN usuarios u ON u.id = i.cargado_por WHERE venta_id = $1 ORDER BY i.id', [id]),
      db.query('SELECT p.*, m.nombre AS medio, m.tipo AS medio_tipo FROM pos_pagos p JOIN pos_medios m ON m.id = p.medio_id WHERE venta_id = $1 ORDER BY p.id', [id]),
      db.query('SELECT * FROM pos_comprobantes WHERE venta_id = $1 ORDER BY id', [id])]);
    return {
      ...v, id: Number(v.id), sucursal_id: Number(v.sucursal_id), mesa_id: v.mesa_id && Number(v.mesa_id), mozo_id: v.mozo_id && Number(v.mozo_id), cliente_id: v.cliente_id && Number(v.cliente_id),
      subtotal: n(v.subtotal), descuento: n(v.descuento), descuento_pct: n(v.descuento_pct), envio: n(v.envio), propina: n(v.propina), total: n(v.total),
      items: items.map((i) => ({ ...i, id: Number(i.id), producto_id: i.producto_id && Number(i.producto_id), cantidad: n(i.cantidad), precio: n(i.precio), iva: n(i.iva), cortesia: si(i.cortesia) })),
      pagos: pagos.map((p) => ({ ...p, id: Number(p.id), medio_id: Number(p.medio_id), monto: n(p.monto), vuelto: n(p.vuelto), anulado: si(p.anulado) })),
      comprobantes: cbtes.map(cbteOut), caja_abierta: await hayCaja(db, Number(v.sucursal_id)),
    };
  }
  async function mediosActivos(db, suc) {
    const { rows } = await db.query('SELECT m.* FROM pos_medios m LEFT JOIN pos_medios_suc ms ON ms.medio_id = m.id AND ms.sucursal_id = $1 WHERE COALESCE(ms.activo, m.activo)', [suc]);
    return new Map(rows.map((m) => [Number(m.id), m]));
  }
  const cbteOut = (c0) => { const c = { ...c0, tipo_cbte: Number(c0.tipo_cbte), pto_vta: Number(c0.pto_vta), doc_tipo: Number(c0.doc_tipo), cond_iva_receptor: c0.cond_iva_receptor == null ? null : Number(c0.cond_iva_receptor), produccion: si(c0.produccion), asociado_id: c0.asociado_id == null ? null : Number(c0.asociado_id), detalle_iva: typeof c0.detalle_iva === 'string' ? JSON.parse(c0.detalle_iva) : c0.detalle_iva };
    return { ...c, id: Number(c.id), numero: c.numero && Number(c.numero), total: n(c.total), neto: n(c.neto), iva: n(c.iva), tipo_nombre: arca.TIPOS[c.tipo_cbte], letra: arca.LETRA[c.tipo_cbte],
    qr_url: c.estado === 'AUTORIZADO' ? arca.urlQR(c) : null }; };
  async function recalcular(db, id) {
    const { rows } = await db.query(`SELECT COALESCE(SUM(cantidad * precio) FILTER (WHERE estado <> 'ANULADO' AND NOT cortesia), 0) AS sub FROM pos_venta_items WHERE venta_id = $1`, [id]);
    const { rows: v } = await db.query('SELECT descuento_pct, envio FROM pos_ventas WHERE id = $1', [id]);
    const sub = r2(rows[0].sub), desc = r2(sub * n(v[0].descuento_pct) / 100), total = r2(sub - desc + n(v[0].envio));
    await db.query('UPDATE pos_ventas SET subtotal = $2, descuento = $3, total = $4 WHERE id = $1', [id, sub, desc, total]);
    return { subtotal: sub, descuento: desc, total };
  }
  function exigirAbierta(v) { if (!['ABIERTA', 'CUENTA'].includes(v.estado)) fail(409, `La venta #${v.numero} ya está ${v.estado === 'CERRADA' ? 'cobrada' : 'anulada'}`); }
  function exigirVentaSuc(user, v) { if (user.sucursales && !user.sucursales.includes(Number(v.sucursal_id))) fail(403, 'Esa venta es de otra sucursal'); }

  // ---------- Impresión ----------
  async function encolar(db, suc, estacion, titulo, armar) {
    const { rows: imps } = await db.query('SELECT * FROM pos_impresoras WHERE sucursal_id = $1 AND estacion = $2 AND activa ORDER BY id', [suc, estacion]);
    for (const imp of imps) {
      const t = new Ticket(Number(imp.ancho) || 42); armar(t);
      await db.query('INSERT INTO pos_impresiones (sucursal_id, impresora_id, titulo, datos) VALUES ($1,$2,$3,$4)', [suc, imp.id, String(titulo).slice(0, 120), t.cortar().base64()]);
    }
    return imps.length;
  }
  const lugarDe = (v) => (v.tipo === 'SALON' ? `MESA ${v.mesa || '?'}` : v.tipo === 'DELIVERY' ? 'DELIVERY' : 'MOSTRADOR');
  async function imprimirComanda(db, v, items, comanda, { anulacion = false } = {}) {
    const porEst = new Map();
    for (const it of items) { if (it.estacion === 'NINGUNA') continue; if (!porEst.has(it.estacion)) porEst.set(it.estacion, []); porEst.get(it.estacion).push(it); }
    let jobs = 0;
    for (const [est, its] of porEst) {
      jobs += await encolar(db, v.sucursal_id, est, `${anulacion ? 'ANULACIÓN ' : ''}${est} · ${lugarDe(v)} · comanda ${comanda}`, (t) => {
        t.centro().negrita().grande().ln(anulacion ? '*** ANULADO ***' : est).grande(false).negrita(false).centro(false);
        t.negrita().alto().dos(lugarDe(v), `#${comanda}`).alto(false).negrita(false);
        if (v.tipo === 'DELIVERY' && v.cliente_nombre) t.ln(`Cliente: ${v.cliente_nombre}`);
        t.dos(`Venta ${v.numero}${v.mozo ? ' · ' + v.mozo : ''}`, horaAR()).linea();
        for (const it of its) { t.grande().envolver(`${cant(it.cantidad)} x ${it.nombre}`, Math.floor(t.w / 2), '   ').grande(false); if (it.nota) t.negrita().envolver(`  >> ${it.nota}`).negrita(false); }
        if (v.nota && !anulacion) t.linea().envolver(`Nota: ${v.nota}`);
        t.linea();
      });
    }
    return jobs;
  }

  // =====================================================================
  // Inicio y configuración
  // =====================================================================
  route('GET', '/api/pos/inicio', async ({ user }) => {
    algunoPos(user);
    const sucs = await sucursalesDe(user);
    const { rows: medios } = await query('SELECT id, nombre, tipo, activo, orden FROM pos_medios ORDER BY orden, id');
    const { rows: mss } = await query('SELECT medio_id, sucursal_id, activo FROM pos_medios_suc');
    const activoEn = (m, sid) => { const r = mss.find((x) => Number(x.medio_id) === Number(m.id) && Number(x.sucursal_id) === sid); return r ? si(r.activo) : si(m.activo); };
    const cfgs = {};
    const { rows: cajaImp } = await query("SELECT DISTINCT sucursal_id FROM pos_impresoras WHERE estacion = 'CAJA' AND activa");
    const conCaja = new Set(cajaImp.map((r) => Number(r.sucursal_id)));
    for (const s of sucs) cfgs[s.id] = { ...cfgPublica(await config({ query }, s.id)), tiene_caja: conCaja.has(s.id) };
    return { sucursales: sucs, medios: medios.map((m) => ({ ...m, id: Number(m.id), activo: si(m.activo), activo_suc: Object.fromEntries(sucs.map((x) => [x.id, activoEn(m, x.id)])) })), config: cfgs, permisos: PERMS_POS.filter((p) => user.permisos.includes(p)), yo: { id: user.id, nombre: user.nombre } };
  });
  route('GET', '/api/pos/version', async ({ user, url }) => {
    algunoPos(user);
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    return { v: version.get(suc) || 0 };
  });

  route('GET', '/api/pos/config/:suc', async ({ user, params }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, params.suc);
    const [c, { rows: mesas }, { rows: cajas }, { rows: imps }, { rows: alm }] = await Promise.all([config({ query }, suc),
      query('SELECT * FROM pos_mesas WHERE sucursal_id = $1 ORDER BY activa DESC, sector, nombre', [suc]),
      query('SELECT * FROM pos_cajas WHERE sucursal_id = $1 ORDER BY id', [suc]),
      query('SELECT * FROM pos_impresoras WHERE sucursal_id = $1 ORDER BY id', [suc]),
      query('SELECT id, nombre FROM almacenes WHERE activo ORDER BY nombre')]);
    const { rows: cola } = await query(`SELECT i.id, i.titulo, i.estado, i.intentos, i.error, i.creado_en, i.impreso_en, p.nombre AS impresora FROM pos_impresiones i
      JOIN pos_impresoras p ON p.id = i.impresora_id WHERE i.sucursal_id = $1 ORDER BY i.id DESC LIMIT 25`, [suc]);
    return { config: cfgPublica(c), mesas, cajas, impresoras: imps, almacenes: alm, cola, puente: puente.get(suc) || null };
  });
  route('PUT', '/api/pos/config/:suc', async ({ user, params, body }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, params.suc);
    await config({ query }, suc);
    const cuit = body.arca_cuit ? String(body.arca_cuit).replace(/\D/g, '') : null;
    if (cuit && cuit.length !== 11) fail(400, 'El CUIT tiene que tener 11 números');
    const pv = body.arca_pv === '' || body.arca_pv == null ? null : toInt(body.arca_pv);
    if (pv != null && !(pv > 0 && pv < 100000)) fail(400, 'Punto de venta inválido');
    const cond = ['RI', 'MONO', 'EXENTO'].includes(body.arca_condicion) ? body.arca_condicion : 'RI';
    const fac = ['NO', 'PREGUNTAR', 'SIEMPRE'].includes(body.facturar) ? body.facturar : 'PREGUNTAR';
    const alm = body.almacen_id ? toInt(body.almacen_id) : null;
    if (isTrue(body.descuenta_stock) && !alm) fail(400, 'Para descontar stock elegí el almacén de donde sale la mercadería');
    await query(`UPDATE pos_config SET almacen_id=$2, descuenta_stock=$3, arca_cuit=$4, arca_pv=$5, arca_condicion=$6, arca_razon_social=$7, arca_domicilio=$8,
        arca_iibb=$9, arca_inicio_act=$10, arca_produccion=$11, facturar=$12, propina_sugerida=$13, ticket_pie=$14, actualizado_en=now() WHERE sucursal_id=$1`,
    [suc, alm, isTrue(body.descuenta_stock), cuit, pv, cond, str(body.arca_razon_social, 120), str(body.arca_domicilio, 200), str(body.arca_iibb, 40),
      /^\d{4}-\d{2}-\d{2}$/.test(String(body.arca_inicio_act || '')) ? body.arca_inicio_act : null, isTrue(body.arca_produccion), fac,
      Math.max(0, Math.min(50, toInt(body.propina_sugerida) || 0)), str(body.ticket_pie, 500)]);
    bump(suc);
    return { ok: true };
  });
  // Copiar la configuración de la carta y los medios de pago de otra sucursal
  route('POST', '/api/pos/config/:suc/copiar', async ({ user, params, body }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, params.suc), desde = exigirSuc(user, body.desde);
    if (suc === desde) fail(400, 'Elegí otra sucursal');
    const que = new Set(Array.isArray(body.que) ? body.que : []);
    return tx(async (db) => {
      if (que.has('categorias')) await db.query(`INSERT INTO pos_categorias_suc (sucursal_id, categoria, estacion, orden, color, visible) SELECT $1, categoria, estacion, orden, color, visible FROM pos_categorias_suc WHERE sucursal_id = $2
        ON CONFLICT (sucursal_id, categoria) DO UPDATE SET estacion = EXCLUDED.estacion, orden = EXCLUDED.orden, color = EXCLUDED.color, visible = EXCLUDED.visible`, [suc, desde]);
      if (que.has('productos')) await db.query(`INSERT INTO producto_pos (producto_id, sucursal_id, iva, estacion, visible) SELECT producto_id, $1, iva, estacion, visible FROM producto_pos WHERE sucursal_id = $2
        ON CONFLICT (producto_id, sucursal_id) DO UPDATE SET iva = EXCLUDED.iva, estacion = EXCLUDED.estacion, visible = EXCLUDED.visible`, [suc, desde]);
      if (que.has('precios')) await db.query(`INSERT INTO producto_precios (producto_id, sucursal_id, precio) SELECT producto_id, $1, precio FROM producto_precios WHERE sucursal_id = $2
        ON CONFLICT (producto_id, sucursal_id) DO NOTHING`, [suc, desde]);
      if (que.has('medios')) await db.query(`INSERT INTO pos_medios_suc (medio_id, sucursal_id, activo) SELECT m.id, $1, COALESCE(ms.activo, m.activo) FROM pos_medios m LEFT JOIN pos_medios_suc ms ON ms.medio_id = m.id AND ms.sucursal_id = $2
        ON CONFLICT (medio_id, sucursal_id) DO UPDATE SET activo = EXCLUDED.activo`, [suc, desde]);
      bump(suc); return { ok: true };
    });
  });
  route('POST', '/api/pos/config/:suc/token', async ({ user, params }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, params.suc);
    await config({ query }, suc);
    const token = `${suc}-${crypto.randomBytes(18).toString('hex')}`;
    await query('UPDATE pos_config SET impresion_token = $2 WHERE sucursal_id = $1', [suc, token]);
    return { token };
  });
  route('POST', '/api/pos/config/:suc/arca-prueba', async ({ user, params }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, params.suc);
    const c = await config({ query }, suc);
    try {
      const tipo = arca.tipoPara(c.arca_condicion, 'CF');
      const ult = await arca.ultimoAutorizado(c, tipo);
      return { ok: true, msg: `Conexión correcta con ARCA (${si(c.arca_produccion) ? 'producción' : 'homologación'}). Último ${arca.TIPOS[tipo]} autorizado en el punto de venta ${c.arca_pv}: ${ult}.` };
    } catch (e) { fail(502, e.message); }
  });

  // ---- Mesas ----
  route('GET', '/api/pos/mesas', async ({ user, url }) => {
    algunoPos(user);
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    const { rows } = await query('SELECT * FROM pos_mesas WHERE sucursal_id = $1 AND activa ORDER BY sector, nombre', [suc]);
    return rows;
  });
  const FORMAS = ['CUAD', 'RED', 'RECT', 'BANQ'];
  const TAM = { CUAD: [8, 8], RED: [8, 8], RECT: [15, 8], BANQ: [4, 4] };
  const clamp = (v, a, b, d) => { const x = Number(v); return Number.isFinite(x) ? Math.max(a, Math.min(b, Math.round(x * 100) / 100)) : d; };
  const datosMesa = (x) => {
    const forma = FORMAS.includes(x.forma) ? x.forma : 'CUAD';
    return [str(x.sector, 40) || 'Salón', str(x.nombre, 20), clamp(x.x, 0, 98, 10), clamp(x.y, 0, 98, 10), forma,
      Math.max(1, Math.min(40, toInt(x.capacidad) || (forma === 'BANQ' ? 1 : 4))), x.w == null || x.w === '' ? null : clamp(x.w, 2, 60, TAM[forma][0]), x.h == null || x.h === '' ? null : clamp(x.h, 2, 60, TAM[forma][1])];
  };
  async function asegurarSalon(db, suc, nombre) {
    await db.query('INSERT INTO pos_salones (sucursal_id, nombre, orden) VALUES ($1,$2,(SELECT COALESCE(MAX(orden),0)+1 FROM pos_salones WHERE sucursal_id = $1)) ON CONFLICT (sucursal_id, nombre) DO NOTHING', [suc, nombre]);
  }
  route('POST', '/api/pos/mesas', async ({ user, body }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, body.sucursal_id);
    const d = datosMesa(body); if (!d[1]) fail(400, 'Poné el número o nombre de la mesa');
    await asegurarSalon({ query }, suc, d[0]);
    const { rows } = await query(`INSERT INTO pos_mesas (sucursal_id, sector, nombre, x, y, forma, capacidad, w, h) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [suc, ...d]);
    bump(suc); return rows[0];
  });
  route('PUT', '/api/pos/mesas/:id', async ({ user, params, body }) => {
    permitir(user, 'posConfig');
    const { rows: m } = await query('SELECT * FROM pos_mesas WHERE id = $1', [toInt(params.id)]); if (!m[0]) fail(404, 'Mesa inexistente');
    exigirSuc(user, m[0].sucursal_id);
    const x = { ...m[0], ...body };
    if (body.activa !== undefined && !isTrue(body.activa)) {
      const { rows: oc } = await query("SELECT numero FROM pos_ventas WHERE mesa_id = $1 AND estado IN ('ABIERTA','CUENTA')", [m[0].id]);
      if (oc[0]) fail(409, `La mesa tiene la venta #${oc[0].numero} abierta: cobrala o pasala a otra mesa antes de quitarla`);
    }
    const d = datosMesa(x); d[1] = d[1] || m[0].nombre;
    await asegurarSalon({ query }, m[0].sucursal_id, d[0]);
    await query('UPDATE pos_mesas SET sector=$2, nombre=$3, x=$4, y=$5, forma=$6, capacidad=$7, w=$8, h=$9, activa=$10 WHERE id=$1', [m[0].id, ...d, x.activa === true || x.activa === 't' || x.activa === 'true']);
    bump(m[0].sucursal_id); return { ok: true };
  });

  // ---- Salones de cada sucursal ----
  route('POST', '/api/pos/salones', async ({ user, body }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, body.sucursal_id);
    const nombre = str(body.nombre, 40); if (!nombre) fail(400, 'Poné el nombre del salón');
    const { rows: ya } = await query('SELECT 1 FROM pos_salones WHERE sucursal_id = $1 AND lower(nombre) = lower($2)', [suc, nombre]); if (ya[0]) fail(409, 'Ya hay un salón con ese nombre');
    await asegurarSalon({ query }, suc, nombre);
    bump(suc); return { ok: true, nombre };
  });
  route('PUT', '/api/pos/salones', async ({ user, body }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, body.sucursal_id);
    const viejo = str(body.nombre, 40), nuevo = str(body.nuevo, 40) || viejo; if (!viejo) fail(400, 'Falta el salón');
    return tx(async (db) => {
      await asegurarSalon(db, suc, viejo);
      if (nuevo !== viejo) {
        const { rows: ya } = await db.query('SELECT 1 FROM pos_salones WHERE sucursal_id = $1 AND nombre = $2', [suc, nuevo]); if (ya[0]) fail(409, 'Ya hay un salón con ese nombre');
        await db.query('UPDATE pos_salones SET nombre = $3 WHERE sucursal_id = $1 AND nombre = $2', [suc, viejo, nuevo]);
        await db.query('UPDATE pos_mesas SET sector = $3 WHERE sucursal_id = $1 AND sector = $2', [suc, viejo, nuevo]);
        await db.query('UPDATE pos_plano SET sector = $3 WHERE sucursal_id = $1 AND sector = $2', [suc, viejo, nuevo]);
      }
      if (body.alto !== undefined) await db.query('UPDATE pos_salones SET alto = $3 WHERE sucursal_id = $1 AND nombre = $2', [suc, nuevo, Math.max(30, Math.min(150, toInt(body.alto) || 56))]);
      if (body.orden !== undefined) await db.query('UPDATE pos_salones SET orden = $3 WHERE sucursal_id = $1 AND nombre = $2', [suc, nuevo, toInt(body.orden) || 100]);
      bump(suc); return { ok: true, nombre: nuevo };
    });
  });
  route('DELETE', '/api/pos/salones', async ({ user, url }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, url.searchParams.get('suc')), nombre = str(url.searchParams.get('nombre'), 40);
    return tx(async (db) => {
      const { rows: oc } = await db.query("SELECT COUNT(*) AS c FROM pos_ventas v JOIN pos_mesas m ON m.id = v.mesa_id WHERE m.sucursal_id = $1 AND m.sector = $2 AND v.estado IN ('ABIERTA','CUENTA')", [suc, nombre]);
      if (Number(oc[0].c)) fail(409, 'Hay mesas abiertas en ese salón: cerralas antes de borrarlo');
      await db.query('UPDATE pos_mesas SET activa = FALSE WHERE sucursal_id = $1 AND sector = $2', [suc, nombre]);
      await db.query('DELETE FROM pos_plano WHERE sucursal_id = $1 AND sector = $2', [suc, nombre]);
      await db.query('DELETE FROM pos_salones WHERE sucursal_id = $1 AND nombre = $2', [suc, nombre]);
      bump(suc); return { ok: true };
    });
  });

  // ---- Elementos del plano (paredes, rejas, barras, columnas, puertas, plantas, carteles) ----
  const TIPOS_PLANO = ['PARED', 'REJA', 'BARRA', 'COLUMNA', 'PUERTA', 'PLANTA', 'TEXTO'];
  const datosPlano = (b) => [str(b.sector, 40) || 'Salón', TIPOS_PLANO.includes(b.tipo) ? b.tipo : fail(400, 'Elemento inválido'),
    clamp(b.x, 0, 99, 10), clamp(b.y, 0, 99, 10), clamp(b.w, 0.5, 100, 20), clamp(b.h, 0.5, 100, 1), str(b.texto, 60)];
  route('POST', '/api/pos/plano', async ({ user, body }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, body.sucursal_id);
    const d = datosPlano(body); await asegurarSalon({ query }, suc, d[0]);
    const { rows } = await query('INSERT INTO pos_plano (sucursal_id, sector, tipo, x, y, w, h, texto) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *', [suc, ...d]);
    bump(suc); return rows[0];
  });
  route('PUT', '/api/pos/plano/:id', async ({ user, params, body }) => {
    permitir(user, 'posConfig');
    const { rows } = await query('SELECT * FROM pos_plano WHERE id = $1', [toInt(params.id)]); if (!rows[0]) fail(404, 'Elemento inexistente');
    exigirSuc(user, rows[0].sucursal_id);
    await query('UPDATE pos_plano SET sector=$2, tipo=$3, x=$4, y=$5, w=$6, h=$7, texto=$8 WHERE id=$1', [rows[0].id, ...datosPlano({ ...rows[0], ...body })]);
    bump(rows[0].sucursal_id); return { ok: true };
  });
  route('DELETE', '/api/pos/plano/:id', async ({ user, params }) => {
    permitir(user, 'posConfig');
    const { rows } = await query('DELETE FROM pos_plano WHERE id = $1 RETURNING sucursal_id', [toInt(params.id)]);
    if (rows[0]) { exigirSuc(user, rows[0].sucursal_id); bump(rows[0].sucursal_id); }
    return { ok: true };
  });
  // Barra con banquetas: cada banqueta es una mesa (B1, B2, …) alineada debajo de la barra
  route('POST', '/api/pos/barra', async ({ user, body }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, body.sucursal_id);
    const sector = str(body.sector, 40) || 'Salón', n = Math.max(1, Math.min(30, toInt(body.asientos) || 6));
    const pref = str(body.prefijo, 6) || 'B', x = clamp(body.x, 0, 90, 10), y = clamp(body.y, 0, 90, 10), alto = Math.max(30, Math.min(150, toInt(body.alto) || 56));
    const paso = 5, ancho = Math.min(98 - x, n * paso + 1);
    return tx(async (db) => {
      await asegurarSalon(db, suc, sector);
      await db.query("INSERT INTO pos_plano (sucursal_id, sector, tipo, x, y, w, h, texto) VALUES ($1,$2,'BARRA',$3,$4,$5,4,$6)", [suc, sector, x, y, ancho, str(body.texto, 60) || 'Barra']);
      const { rows: usados } = await db.query('SELECT nombre FROM pos_mesas WHERE sucursal_id = $1 AND activa', [suc]);
      const ocupado = new Set(usados.map((r) => r.nombre));
      let k = 1;
      // y de las banquetas: justo debajo de la barra (la barra mide 4 % del ancho → en % del alto del plano)
      const yb = Math.min(96, y + (4 / alto) * 100 + 1);
      for (let i = 0; i < n; i++) {
        while (ocupado.has(`${pref}${k}`)) k++;
        ocupado.add(`${pref}${k}`);
        await db.query("INSERT INTO pos_mesas (sucursal_id, sector, nombre, x, y, forma, capacidad, w, h) VALUES ($1,$2,$3,$4,$5,'BANQ',1,4,4)", [suc, sector, `${pref}${k}`, Math.min(96, x + 0.5 + i * paso), yb]);
      }
      bump(suc); return { ok: true };
    });
  });

  // ---- Cajas ----
  route('POST', '/api/pos/cajas', async ({ user, body }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, body.sucursal_id);
    const nombre = str(body.nombre, 40); if (!nombre) fail(400, 'Poné el nombre de la caja');
    const { rows } = await query('INSERT INTO pos_cajas (sucursal_id, nombre) VALUES ($1,$2) RETURNING *', [suc, nombre]);
    return rows[0];
  });
  route('PUT', '/api/pos/cajas/:id', async ({ user, params, body }) => {
    permitir(user, 'posConfig');
    const { rows } = await query('SELECT * FROM pos_cajas WHERE id = $1', [toInt(params.id)]); if (!rows[0]) fail(404, 'Caja inexistente');
    exigirSuc(user, rows[0].sucursal_id);
    await query('UPDATE pos_cajas SET nombre = $2, activa = $3 WHERE id = $1', [rows[0].id, str(body.nombre, 40) || rows[0].nombre, body.activa === undefined ? true : isTrue(body.activa)]);
    return { ok: true };
  });

  // ---- Medios de pago ----
  route('POST', '/api/pos/medios', async ({ user, body }) => {
    permitir(user, 'posConfig');
    const nombre = str(body.nombre, 40); if (!nombre) fail(400, 'Poné el nombre');
    const tipo = ['EFECTIVO', 'DEBITO', 'CREDITO', 'QR', 'TRANSFERENCIA', 'CUENTA_CORRIENTE', 'OTRO'].includes(body.tipo) ? body.tipo : 'OTRO';
    const suc = exigirSuc(user, body.sucursal_id);
    const { rows } = await query('INSERT INTO pos_medios (nombre, tipo, orden) VALUES ($1,$2,(SELECT COALESCE(MAX(orden),0)+1 FROM pos_medios)) RETURNING *', [nombre, tipo]).catch((e) => { if (e.code === '23505') fail(409, 'Ya existe un medio con ese nombre'); throw e; });
    // El medio nuevo queda habilitado solo en la sucursal donde se creó
    await query('INSERT INTO pos_medios_suc (medio_id, sucursal_id, activo) SELECT $1, s.id, s.id = $2 FROM sucursales s ON CONFLICT (medio_id, sucursal_id) DO UPDATE SET activo = EXCLUDED.activo', [rows[0].id, suc]);
    return rows[0];
  });
  route('PUT', '/api/pos/medios/:id', async ({ user, params, body }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, body.sucursal_id);
    if (body.nombre) await query('UPDATE pos_medios SET nombre = $2 WHERE id = $1', [toInt(params.id), str(body.nombre, 40)]);
    if (body.activo !== undefined) await query('INSERT INTO pos_medios_suc (medio_id, sucursal_id, activo) VALUES ($1,$2,$3) ON CONFLICT (medio_id, sucursal_id) DO UPDATE SET activo = EXCLUDED.activo', [toInt(params.id), suc, isTrue(body.activo)]);
    bump(suc);
    return { ok: true };
  });

  // ---- Impresoras ----
  const datosImpresora = (body) => {
    const nombre = str(body.nombre, 40); if (!nombre) fail(400, 'Poné el nombre de la impresora');
    const ip = String(body.ip || '').trim(); if (!/^[\w.-]{3,60}$/.test(ip)) fail(400, 'IP o nombre de equipo inválido (ej.: 192.168.0.50)');
    const est = ['COCINA', 'BARRA', 'CAJA'].includes(body.estacion) ? body.estacion : fail(400, 'Elegí para qué se usa');
    return [nombre, est, ip, Math.max(1, Math.min(65535, toInt(body.puerto) || 9100)), [32, 42, 48].includes(toInt(body.ancho)) ? toInt(body.ancho) : 42];
  };
  route('POST', '/api/pos/impresoras', async ({ user, body }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, body.sucursal_id);
    const { rows } = await query('INSERT INTO pos_impresoras (sucursal_id, nombre, estacion, ip, puerto, ancho) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [suc, ...datosImpresora(body)]);
    return rows[0];
  });
  route('PUT', '/api/pos/impresoras/:id', async ({ user, params, body }) => {
    permitir(user, 'posConfig');
    const { rows } = await query('SELECT * FROM pos_impresoras WHERE id = $1', [toInt(params.id)]); if (!rows[0]) fail(404, 'Impresora inexistente');
    exigirSuc(user, rows[0].sucursal_id);
    await query('UPDATE pos_impresoras SET nombre=$2, estacion=$3, ip=$4, puerto=$5, ancho=$6, activa=$7 WHERE id=$1', [rows[0].id, ...datosImpresora(body), body.activa === undefined ? true : isTrue(body.activa)]);
    return { ok: true };
  });
  route('POST', '/api/pos/impresoras/:id/prueba', async ({ user, params }) => {
    permitir(user, 'posConfig');
    const { rows } = await query('SELECT * FROM pos_impresoras WHERE id = $1', [toInt(params.id)]); if (!rows[0]) fail(404, 'Impresora inexistente');
    const imp = rows[0]; exigirSuc(user, imp.sucursal_id);
    const t = new Ticket(Number(imp.ancho)); t.centro().grande().ln('VINILO').grande(false).ln('Prueba de impresión').ln(`${imp.nombre} · ${imp.estacion}`).ln(horaAR()).ln('Ñandú ¿áéíóú? ¡ok!').centro(false).linea();
    await query('INSERT INTO pos_impresiones (sucursal_id, impresora_id, titulo, datos) VALUES ($1,$2,$3,$4)', [imp.sucursal_id, imp.id, `Prueba ${imp.nombre}`, t.cortar().base64()]);
    return { ok: true };
  });
  route('POST', '/api/pos/impresiones/:id/reintentar', async ({ user, params }) => {
    permitir(user, 'posConfig');
    const { rows } = await query("UPDATE pos_impresiones SET estado = 'PENDIENTE', error = NULL WHERE id = $1 RETURNING sucursal_id", [toInt(params.id)]);
    if (rows[0]) exigirSuc(user, rows[0].sucursal_id);
    return { ok: true };
  });
  // Puente de impresión (programa en una PC del local): sin usuario, con el token de la sucursal
  async function sucDeToken(url) {
    const t = String(url.searchParams.get('token') || '');
    if (t.length < 20) fail(401, 'Token inválido');
    const { rows } = await query('SELECT sucursal_id FROM pos_config WHERE impresion_token = $1', [t]);
    if (!rows[0]) fail(401, 'Token inválido: generá uno nuevo en Configuración del POS → Impresoras');
    return Number(rows[0].sucursal_id);
  }
  route('GET', '/api/pos/impresion/pendientes', async ({ url }) => {
    const suc = await sucDeToken(url);
    puente.set(suc, { visto: new Date().toISOString(), version: url.searchParams.get('v') || null });
    const { rows } = await query(`UPDATE pos_impresiones i SET intentos = intentos + 1 FROM pos_impresoras p
      WHERE i.id IN (SELECT id FROM pos_impresiones WHERE sucursal_id = $1 AND estado = 'PENDIENTE' AND intentos < 20 ORDER BY id LIMIT 10) AND p.id = i.impresora_id
      RETURNING i.id, i.titulo, i.datos, p.ip, p.puerto, p.nombre`, [suc]);
    return rows.sort((a, b) => a.id - b.id).map((r) => ({ ...r, id: Number(r.id), puerto: Number(r.puerto) }));
  }, { auth: false });
  route('POST', '/api/pos/impresion/:id/resultado', async ({ url, params, body }) => {
    const suc = await sucDeToken(url);
    const ok = isTrue(body.ok);
    await query(`UPDATE pos_impresiones SET estado = $3, error = $4, impreso_en = CASE WHEN $3 = 'IMPRESO' THEN now() ELSE impreso_en END
      WHERE id = $1 AND sucursal_id = $2`, [toInt(params.id), suc, ok ? 'IMPRESO' : (n(body.intentos) >= 19 ? 'ERROR' : 'PENDIENTE'), ok ? null : str(body.error, 300)]);
    return { ok: true };
  }, { auth: false });

  // ---- Categorías y precios ----
  route('GET', '/api/pos/precios', async ({ user, url }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    const { rows } = await query(`SELECT p.id, p.codigo, p.nombre, p.categoria, ${IVA_SQL} AS iva, ppos.estacion AS pos_estacion, ${VIS_SQL} AS pos_visible, pp.precio, pp.actualizado_en
      FROM productos p LEFT JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = $1 ${JOIN_SUC(1)}
      WHERE p.activo AND p.tipo <> 'INGREDIENTE' AND (NOT EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = p.id) OR EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = p.id AND ps.sucursal_id = $1))
      ORDER BY p.categoria NULLS LAST, p.nombre`, [suc]);
    const { rows: cats } = await query('SELECT categoria, estacion, orden, color, visible FROM pos_categorias_suc WHERE sucursal_id = $1', [suc]);
    return { productos: rows.map((p) => ({ ...p, id: Number(p.id), iva: n(p.iva), precio: p.precio == null ? null : n(p.precio), pos_visible: si(p.pos_visible) })), categorias: cats };
  });
  route('PUT', '/api/pos/precios/:id', async ({ user, params, body }) => {
    permitir(user, 'posConfig');
    const pid = toInt(params.id), suc = exigirSuc(user, body.sucursal_id);
    if (body.precio !== undefined) {
      if (body.precio === null || body.precio === '') await query('DELETE FROM producto_precios WHERE producto_id = $1 AND sucursal_id = $2', [pid, suc]);
      else { const p = n(body.precio); if (!(p >= 0) || p > 1e9) fail(400, 'Precio inválido'); await query('INSERT INTO producto_precios (producto_id, sucursal_id, precio) VALUES ($1,$2,$3) ON CONFLICT (producto_id, sucursal_id) DO UPDATE SET precio = EXCLUDED.precio, actualizado_en = now()', [pid, suc, r2(p)]); }
    }
    const ajuste = async (col, val) => query(`INSERT INTO producto_pos (producto_id, sucursal_id, ${col}) VALUES ($1,$2,$3) ON CONFLICT (producto_id, sucursal_id) DO UPDATE SET ${col} = EXCLUDED.${col}`, [pid, suc, val]);
    if (body.iva !== undefined) { if (![0, 2.5, 5, 10.5, 21, 27].includes(n(body.iva))) fail(400, 'Alícuota de IVA inválida'); await ajuste('iva', n(body.iva)); }
    if (body.pos_estacion !== undefined) await ajuste('estacion', ESTACIONES.includes(body.pos_estacion) ? body.pos_estacion : null);
    if (body.pos_visible !== undefined) await ajuste('visible', isTrue(body.pos_visible));
    bump(suc); return { ok: true };
  });
  route('PUT', '/api/pos/categorias', async ({ user, body }) => {
    permitir(user, 'posConfig');
    const suc = exigirSuc(user, body.sucursal_id);
    for (const c of Array.isArray(body.categorias) ? body.categorias : []) {
      const cat = str(c.categoria, 80); if (!cat) continue;
      await query(`INSERT INTO pos_categorias_suc (sucursal_id, categoria, estacion, orden, color, visible) VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (sucursal_id, categoria) DO UPDATE SET estacion = EXCLUDED.estacion, orden = EXCLUDED.orden, color = EXCLUDED.color, visible = EXCLUDED.visible`,
      [suc, cat, ESTACIONES.includes(c.estacion) ? c.estacion : 'COCINA', toInt(c.orden) || 100, /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : null, c.visible === undefined ? true : isTrue(c.visible)]);
    }
    bump(suc);
    return { ok: true };
  });

  // =====================================================================
  // Catálogo para vender
  // =====================================================================
  // Catálogo de un local. Si hay una carta vigente para el canal (o se pide una), muestra solo esa carta,
  // con sus secciones y sus precios; si no, el catálogo completo del local.
  async function leerCatalogo(suc, { canal = null, cartaId = null, todo = false } = {}) {
    let carta = null;
    if (todo) carta = null;
    else if (cartaId) {
      const { rows } = await query('SELECT id, nombre FROM pos_cartas WHERE id = $1 AND (sucursal_id = $2 OR sucursal_id IS NULL) AND activa', [cartaId, suc]);
      carta = rows[0] ? { id: Number(rows[0].id), nombre: rows[0].nombre } : null;
    } else if (canal) carta = await CARTAS.cartaVigente(query, suc, canal);
    const cartas = canal || cartaId || todo ? await CARTAS.cartasDe(query, suc) : [];
    if (carta) {
      const { rows: cc } = await query('SELECT secciones FROM pos_cartas WHERE id = $1', [carta.id]);
      let orden = []; try { orden = JSON.parse(cc[0].secciones) || []; } catch (_) { /* sin orden */ }
      const { rows } = await query(`SELECT p.id, p.nombre, p.categoria, p.descripcion, ci.nombre AS cnombre, ci.descripcion AS cdesc, p.codigo_barras, p.variante_grupo, p.variante, ${IVA_SQL} AS iva, COALESCE(ci.precio, pp.precio) AS precio, ${EST_SQL} AS estacion,
          ci.seccion, ci.orden AS iorden, pcs.orden AS corden, pcs.color
        FROM pos_carta_items ci JOIN productos p ON p.id = ci.producto_id LEFT JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = $1 ${JOIN_SUC(1)}
        WHERE ci.carta_id = $2 AND p.activo AND COALESCE(ci.precio, pp.precio) IS NOT NULL`, [suc, carta.id]);
      const sec = (r) => r.seccion || r.categoria || 'Varios';
      const pos = (r) => { const i = orden.indexOf(sec(r)); return i < 0 ? 1000 + (r.corden == null ? 100 : Number(r.corden)) : i; };
      rows.sort((a, b) => pos(a) - pos(b) || sec(a).localeCompare(sec(b), 'es') || Number(a.iorden) - Number(b.iorden) || a.nombre.localeCompare(b.nombre, 'es'));
      const cats = []; const vistos = new Set();
      for (const r of rows) { const c = sec(r); if (!vistos.has(c)) { vistos.add(c); cats.push({ nombre: c, color: r.seccion ? null : r.color || null }); } }
      return { carta, cartas, categorias: cats, productos: rows.map((r) => ({ id: Number(r.id), nombre: r.nombre, titulo: r.cnombre && !/\n/.test(r.cnombre) ? r.cnombre : null, categoria: sec(r), categoria_real: r.categoria, descripcion: r.cdesc == null ? r.descripcion : r.cdesc, codigo_barras: r.codigo_barras, grupo: r.variante_grupo || null, variante: r.variante || null, precio: n(r.precio), iva: n(r.iva), estacion: r.estacion })) };
    }
    const { rows } = await query(`SELECT p.id, p.nombre, p.categoria, p.descripcion, p.codigo_barras, p.variante_grupo, p.variante, ${IVA_SQL} AS iva, pp.precio, ${EST_SQL} AS estacion, pcs.orden, pcs.color
      FROM productos p JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = $1 ${JOIN_SUC(1)}
      WHERE p.activo AND ${VIS_SQL} AND p.tipo <> 'INGREDIENTE' AND COALESCE(pcs.visible, TRUE)
      ORDER BY COALESCE(pcs.orden, 100), p.categoria NULLS LAST, p.nombre`, [suc]);
    const cats = []; const vistos = new Set();
    for (const r of rows) { const c = r.categoria || 'Varios'; if (!vistos.has(c)) { vistos.add(c); cats.push({ nombre: c, color: r.color || null }); } }
    return { carta: null, cartas, categorias: cats, productos: rows.map((r) => ({ id: Number(r.id), nombre: r.nombre, categoria: r.categoria || 'Varios', descripcion: r.descripcion, codigo_barras: r.codigo_barras, grupo: r.variante_grupo || null, variante: r.variante || null, precio: n(r.precio), iva: n(r.iva), estacion: r.estacion })) };
  }
  route('GET', '/api/pos/catalogo', async ({ user, url }) => {
    permitirAlguno(user, 'posVender', 'posCobrar');
    const canal = url.searchParams.get('canal');
    const carta = url.searchParams.get('carta');
    return leerCatalogo(exigirSuc(user, url.searchParams.get('suc')), { canal: CARTAS.CANALES.includes(canal) ? canal : null, cartaId: carta === 'todo' ? null : toInt(carta) || null, todo: carta === 'todo' });
  });

  // =====================================================================
  // Salón, mostrador y delivery
  // =====================================================================
  route('GET', '/api/pos/salon', async ({ user, url }) => {
    algunoPos(user);
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    const [{ rows: plano }, { rows: salones }] = await Promise.all([query('SELECT * FROM pos_plano WHERE sucursal_id = $1 ORDER BY id', [suc]), query('SELECT * FROM pos_salones WHERE sucursal_id = $1', [suc])]);
    const [{ rows: mesas }, { rows: ventas }] = await Promise.all([
      query('SELECT id, sector, nombre, x, y, forma, capacidad, w, h FROM pos_mesas WHERE sucursal_id = $1 AND activa ORDER BY sector, nombre', [suc]),
      query(`SELECT v.id, v.numero, v.tipo, v.estado, v.mesa_id, v.mozo_id, u.nombre AS mozo, v.comensales, v.total, v.abierta_en, v.cuenta_en, v.cliente_nombre, v.telefono, v.direccion,
          v.delivery_estado, v.repartidor, v.envio,
          COUNT(i.id) FILTER (WHERE i.estado = 'PENDIENTE') AS pendientes, COUNT(i.id) FILTER (WHERE i.estado = 'ENVIADO') AS en_cocina,
          COUNT(i.id) FILTER (WHERE i.estado = 'LISTO') AS listos, COUNT(i.id) FILTER (WHERE i.estado <> 'ANULADO') AS items
        FROM pos_ventas v LEFT JOIN usuarios u ON u.id = v.mozo_id LEFT JOIN pos_venta_items i ON i.venta_id = v.id
        WHERE v.sucursal_id = $1 AND (v.estado IN ('ABIERTA','CUENTA') OR (v.tipo = 'DELIVERY' AND v.estado = 'CERRADA' AND v.delivery_estado <> 'ENTREGADO' AND v.cerrada_en > now() - interval '12 hours'))
        GROUP BY v.id, u.nombre ORDER BY v.abierta_en`, [suc])]);
    const { rows: onl } = await query("SELECT COUNT(*) AS c FROM pos_pedidos_online WHERE sucursal_id = $1 AND estado = 'NUEVO'", [suc]);
    return {
      v: version.get(suc) || 0, online_nuevos: Number(onl[0].c), caja_abierta: await hayCaja({ query }, suc),
      mesas: mesas.map((m) => ({ ...m, id: Number(m.id), x: n(m.x), y: n(m.y), capacidad: Number(m.capacidad), w: m.w == null ? TAM[m.forma][0] : n(m.w), h: m.h == null ? TAM[m.forma][1] : n(m.h) })),
      plano: plano.map((e) => ({ ...e, id: Number(e.id), x: n(e.x), y: n(e.y), w: n(e.w), h: n(e.h) })),
      salones: (() => { const l = salones.map((x) => ({ nombre: x.nombre, orden: Number(x.orden), alto: Number(x.alto) })); for (const m of mesas) if (!l.some((x) => x.nombre === m.sector)) l.push({ nombre: m.sector, orden: 999, alto: 56 }); return l.sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre)); })(),
      ventas: ventas.map((v) => ({ ...v, id: Number(v.id), mesa_id: v.mesa_id && Number(v.mesa_id), mozo_id: v.mozo_id && Number(v.mozo_id), total: n(v.total), envio: n(v.envio),
        pendientes: Number(v.pendientes), en_cocina: Number(v.en_cocina), listos: Number(v.listos), items: Number(v.items) })),
    };
  });

  route('POST', '/api/pos/ventas', async ({ user, body }) => {
    permitir(user, 'posVender');
    const suc = exigirSuc(user, body.sucursal_id);
    const tipo = ['SALON', 'MOSTRADOR', 'DELIVERY'].includes(body.tipo) ? body.tipo : fail(400, 'Tipo de venta inválido');
    return tx(async (db) => {
      let mesa = null;
      if (tipo === 'SALON') {
        const { rows } = await db.query('SELECT * FROM pos_mesas WHERE id = $1 AND sucursal_id = $2 AND activa FOR UPDATE', [toInt(body.mesa_id), suc]);
        if (!rows[0]) fail(400, 'Elegí una mesa de esta sucursal');
        mesa = rows[0];
        const { rows: oc } = await db.query("SELECT id FROM pos_ventas WHERE mesa_id = $1 AND estado IN ('ABIERTA','CUENTA')", [mesa.id]);
        if (oc[0]) return { id: Number(oc[0].id), ya_abierta: true };
      }
      await exigirCaja(db, suc);
      let cli = null;
      if (body.cliente_id) { const { rows } = await db.query('SELECT * FROM pos_clientes WHERE id = $1 AND activo', [toInt(body.cliente_id)]); cli = rows[0] || null; }
      if (tipo === 'DELIVERY' && !(str(body.cliente_nombre, 120) || cli)) fail(400, 'Poné el nombre del cliente del delivery');
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`pos_venta_${suc}`]);
      const { rows: nx } = await db.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM pos_ventas WHERE sucursal_id = $1', [suc]);
      const { rows } = await db.query(`INSERT INTO pos_ventas (sucursal_id, numero, tipo, mesa_id, mozo_id, comensales, cliente_id, cliente_nombre, telefono, direccion, delivery_estado, envio, nota, abierta_por)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [suc, Number(nx[0].n), tipo, mesa && mesa.id, user.id, tipo === 'SALON' ? Math.max(1, Math.min(99, toInt(body.comensales) || 2)) : null, cli && cli.id,
        str(body.cliente_nombre, 120) || (cli && cli.nombre) || null, str(body.telefono, 40) || (cli && cli.telefono) || null, str(body.direccion, 200) || (cli && cli.direccion) || null,
        tipo === 'DELIVERY' ? 'PENDIENTE' : null, tipo === 'DELIVERY' ? Math.max(0, r2(n(body.envio))) : 0, str(body.nota, 500), user.id]);
      const id = Number(rows[0].id);
      await recalcular(db, id);
      bump(suc);
      return { id };
    });
  });

  route('GET', '/api/pos/ventas/:id', async ({ user, params }) => {
    algunoPos(user);
    const v = await ventaCompleta({ query }, toInt(params.id));
    exigirVentaSuc(user, v);
    return v;
  });

  route('POST', '/api/pos/ventas/:id/items', async ({ user, params, body }) => {
    permitir(user, 'posVender');
    const id = toInt(params.id);
    const lista = Array.isArray(body.items) ? body.items : []; if (!lista.length) fail(400, 'Agregá al menos un producto');
    return tx(async (db) => {
      const v = await leerVenta(db, id, { lock: true }); exigirVentaSuc(user, v); exigirAbierta(v); await exigirCaja(db, v.sucursal_id);
      for (const it of lista) {
        const cantidad = r2(n(it.cantidad) || 1); if (!(cantidad > 0 && cantidad <= 999)) fail(400, 'Cantidad inválida');
        if (it.producto_id) {
          const { rows } = await db.query(`SELECT p.id, p.nombre, ${IVA_SQL} AS iva, pp.precio, ${EST_SQL} AS estacion
            FROM productos p LEFT JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = $2 ${JOIN_SUC(2)} WHERE p.id = $1`, [toInt(it.producto_id), v.sucursal_id]);
          const p = rows[0]; if (!p) fail(400, 'Producto inexistente');
          // Precio propio de la carta con la que se cargó (si la tiene)
          if (toInt(it.carta_id)) {
            const { rows: cp } = await db.query('SELECT i.precio FROM pos_carta_items i JOIN pos_cartas c ON c.id = i.carta_id WHERE i.carta_id = $1 AND i.producto_id = $2 AND (c.sucursal_id = $3 OR c.sucursal_id IS NULL) AND i.precio IS NOT NULL', [toInt(it.carta_id), p.id, v.sucursal_id]);
            if (cp[0]) p.precio = cp[0].precio;
          }
          if (p.precio == null) fail(400, `"${p.nombre}" no tiene precio en ${v.sucursal}`);
          // Si ya hay el mismo producto sin enviar y sin nota, se suma a esa línea
          const nota = str(it.nota, 200);
          const { rows: igual } = nota ? { rows: [] } : await db.query("SELECT id FROM pos_venta_items WHERE venta_id = $1 AND producto_id = $2 AND estado = 'PENDIENTE' AND nota IS NULL AND NOT cortesia AND precio = $3 ORDER BY id LIMIT 1", [id, p.id, n(p.precio)]);
          if (igual[0]) await db.query('UPDATE pos_venta_items SET cantidad = cantidad + $2 WHERE id = $1', [igual[0].id, cantidad]);
          else await db.query('INSERT INTO pos_venta_items (venta_id, producto_id, nombre, cantidad, precio, iva, nota, estacion, cargado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [id, p.id, p.nombre, cantidad, n(p.precio), n(p.iva), nota, p.estacion, user.id]);
        } else {
          // Ítem libre ("Varios") con precio a mano: solo quien cobra
          permitir(user, 'posCobrar');
          const nombre = str(it.nombre, 200) || 'Varios', precio = r2(n(it.precio)); if (!(precio >= 0)) fail(400, 'Precio inválido');
          await db.query('INSERT INTO pos_venta_items (venta_id, nombre, cantidad, precio, iva, nota, estacion, cargado_por) VALUES ($1,$2,$3,$4,21,$5,$6,$7)',
            [id, nombre, cantidad, precio, str(it.nota, 200), ESTACIONES.includes(it.estacion) ? it.estacion : 'NINGUNA', user.id]);
        }
      }
      if (v.estado === 'CUENTA') await db.query("UPDATE pos_ventas SET estado = 'ABIERTA', cuenta_en = NULL WHERE id = $1", [id]);
      await recalcular(db, id); bump(v.sucursal_id);
      return ventaCompleta(db, id);
    });
  });

  route('PUT', '/api/pos/items/:id', async ({ user, params, body }) => {
    permitir(user, 'posVender');
    return tx(async (db) => {
      const { rows } = await db.query('SELECT * FROM pos_venta_items WHERE id = $1', [toInt(params.id)]); const it = rows[0]; if (!it) fail(404, 'Ítem inexistente');
      const v = await leerVenta(db, it.venta_id, { lock: true }); exigirVentaSuc(user, v); exigirAbierta(v);
      if (body.cortesia !== undefined) { permitir(user, 'posCobrar'); await db.query('UPDATE pos_venta_items SET cortesia = $2 WHERE id = $1', [it.id, isTrue(body.cortesia)]); }
      if (body.cantidad !== undefined || body.nota !== undefined) {
        if (it.estado !== 'PENDIENTE') fail(409, 'Ese ítem ya se envió a cocina: para cambiarlo anulalo y cargalo de nuevo');
        const c = body.cantidad !== undefined ? r2(n(body.cantidad)) : n(it.cantidad); if (!(c > 0 && c <= 999)) fail(400, 'Cantidad inválida');
        if (c > n(it.cantidad)) await exigirCaja(db, v.sucursal_id);
        await db.query('UPDATE pos_venta_items SET cantidad = $2, nota = $3 WHERE id = $1', [it.id, c, body.nota !== undefined ? str(body.nota, 200) : it.nota]);
      }
      await recalcular(db, v.id); bump(v.sucursal_id);
      return ventaCompleta(db, v.id);
    });
  });
  route('DELETE', '/api/pos/items/:id', async ({ user, params, url }) => {
    permitir(user, 'posVender');
    return tx(async (db) => {
      const { rows } = await db.query('SELECT * FROM pos_venta_items WHERE id = $1', [toInt(params.id)]); const it = rows[0]; if (!it) fail(404, 'Ítem inexistente');
      const v = await leerVenta(db, it.venta_id, { lock: true }); exigirVentaSuc(user, v); exigirAbierta(v);
      if (it.estado === 'PENDIENTE') await db.query('DELETE FROM pos_venta_items WHERE id = $1', [it.id]);
      else if (it.estado !== 'ANULADO') {
        permitir(user, 'posAnular');
        const motivo = str(url.searchParams.get('motivo'), 200); if (!motivo) fail(400, 'Escribí el motivo de la anulación');
        await db.query("UPDATE pos_venta_items SET estado = 'ANULADO', anulado_por = $2, anulado_motivo = $3 WHERE id = $1", [it.id, user.id, motivo]);
        if (it.estado === 'ENVIADO') await imprimirComanda(db, v, [{ ...it, nota: `ANULADO: ${motivo}` }], it.comanda, { anulacion: true });
      }
      await recalcular(db, v.id); bump(v.sucursal_id);
      return ventaCompleta(db, v.id);
    });
  });

  async function enviarPendientes(db, v) {
    const { rows: pend } = await db.query("SELECT * FROM pos_venta_items WHERE venta_id = $1 AND estado = 'PENDIENTE' ORDER BY id", [v.id]);
    if (!pend.length) return { enviados: 0, impresiones: 0 };
    const { rows: c } = await db.query('SELECT COALESCE(MAX(comanda), 0) + 1 AS c FROM pos_venta_items WHERE venta_id = $1', [v.id]);
    const comanda = Number(c[0].c);
    // Lo que no va a ninguna estación queda directamente entregado
    await db.query(`UPDATE pos_venta_items SET estado = CASE WHEN estacion = 'NINGUNA' THEN 'ENTREGADO' ELSE 'ENVIADO' END, comanda = $2, enviado_en = now()
      WHERE venta_id = $1 AND estado = 'PENDIENTE'`, [v.id, comanda]);
    const impresiones = await imprimirComanda(db, v, pend, comanda);
    if (v.tipo === 'DELIVERY' && v.delivery_estado === 'PENDIENTE') await db.query("UPDATE pos_ventas SET delivery_estado = 'PREPARANDO' WHERE id = $1", [v.id]);
    return { enviados: pend.length, impresiones, comanda };
  }
  route('POST', '/api/pos/ventas/:id/enviar', async ({ user, params }) => {
    permitir(user, 'posVender');
    return tx(async (db) => {
      const v = await leerVenta(db, toInt(params.id), { lock: true }); exigirVentaSuc(user, v); exigirAbierta(v); await exigirCaja(db, v.sucursal_id);
      const r = await enviarPendientes(db, v);
      if (!r.enviados) fail(400, 'No hay nada nuevo para enviar');
      bump(v.sucursal_id);
      return { ...r, venta: await ventaCompleta(db, v.id) };
    });
  });

  route('PUT', '/api/pos/ventas/:id', async ({ user, params, body }) => {
    permitir(user, 'posVender');
    return tx(async (db) => {
      const v = await leerVenta(db, toInt(params.id), { lock: true }); exigirVentaSuc(user, v);
      const abierta = ['ABIERTA', 'CUENTA'].includes(v.estado);
      const set = [], vals = [v.id];
      const poner = (col, val) => { vals.push(val); set.push(`${col} = $${vals.length}`); };
      if (body.delivery_estado !== undefined && v.tipo === 'DELIVERY') { if (!['PENDIENTE', 'PREPARANDO', 'EN_CAMINO', 'ENTREGADO'].includes(body.delivery_estado)) fail(400, 'Estado inválido'); poner('delivery_estado', body.delivery_estado); }
      if (body.repartidor !== undefined) poner('repartidor', str(body.repartidor, 60));
      if (abierta) {
        if (body.comensales !== undefined) poner('comensales', Math.max(1, Math.min(99, toInt(body.comensales) || 1)));
        if (body.nota !== undefined) poner('nota', str(body.nota, 500));
        if (body.cliente_nombre !== undefined) poner('cliente_nombre', str(body.cliente_nombre, 120));
        if (body.telefono !== undefined) poner('telefono', str(body.telefono, 40));
        if (body.direccion !== undefined) poner('direccion', str(body.direccion, 200));
        if (body.envio !== undefined) poner('envio', Math.max(0, r2(n(body.envio))));
        if (body.cliente_id !== undefined) { const cid = body.cliente_id ? toInt(body.cliente_id) : null; if (cid) { const { rows } = await db.query('SELECT 1 FROM pos_clientes WHERE id = $1 AND activo', [cid]); if (!rows[0]) fail(400, 'Cliente inexistente'); } poner('cliente_id', cid); }
        if (body.descuento_pct !== undefined) { permitir(user, 'posCobrar'); const d = n(body.descuento_pct); if (!(d >= 0 && d <= 100)) fail(400, 'Descuento inválido'); poner('descuento_pct', d); }
        if (body.mozo_id !== undefined) { const { rows } = await db.query('SELECT 1 FROM usuarios WHERE id = $1 AND activo', [toInt(body.mozo_id)]); if (!rows[0]) fail(400, 'Mozo inexistente'); poner('mozo_id', toInt(body.mozo_id)); }
        if (body.mesa_id !== undefined && v.tipo === 'SALON') {
          const { rows } = await db.query('SELECT * FROM pos_mesas WHERE id = $1 AND sucursal_id = $2 AND activa', [toInt(body.mesa_id), v.sucursal_id]); if (!rows[0]) fail(400, 'Mesa inexistente');
          const { rows: oc } = await db.query("SELECT numero FROM pos_ventas WHERE mesa_id = $1 AND estado IN ('ABIERTA','CUENTA') AND id <> $2", [rows[0].id, v.id]);
          if (oc[0]) fail(409, `La mesa ${rows[0].nombre} está ocupada (venta #${oc[0].numero})`);
          poner('mesa_id', rows[0].id);
        }
      } else if (Object.keys(body).some((k) => !['delivery_estado', 'repartidor'].includes(k))) fail(409, 'La venta ya está cerrada');
      if (set.length) await db.query(`UPDATE pos_ventas SET ${set.join(', ')} WHERE id = $1`, vals);
      if (abierta) await recalcular(db, v.id);
      bump(v.sucursal_id);
      return ventaCompleta(db, v.id);
    });
  });

  route('POST', '/api/pos/ventas/:id/cuenta', async ({ user, params, body }) => {
    permitir(user, 'posVender');
    return tx(async (db) => {
      const v = await leerVenta(db, toInt(params.id), { lock: true }); exigirVentaSuc(user, v); exigirAbierta(v);
      await enviarPendientes(db, v);
      await db.query("UPDATE pos_ventas SET estado = 'CUENTA', cuenta_en = now() WHERE id = $1", [v.id]);
      const full = await ventaCompleta(db, v.id);
      let impreso = 0;
      if (isTrue(body.imprimir)) { const cfg = await config(db, v.sucursal_id); impreso = await encolar(db, v.sucursal_id, 'CAJA', `Precuenta ${lugarDe(full)}`, (t) => ticketTexto(t, full, { precuenta: true, cfg })); }
      bump(v.sucursal_id);
      return { venta: full, impreso };
    });
  });
  route('POST', '/api/pos/ventas/:id/reabrir', async ({ user, params }) => {
    permitir(user, 'posVender');
    return tx(async (db) => {
      const v = await leerVenta(db, toInt(params.id), { lock: true }); exigirVentaSuc(user, v);
      if (v.estado !== 'CUENTA') fail(409, 'Solo se reabre una mesa con la cuenta pedida');
      await db.query("UPDATE pos_ventas SET estado = 'ABIERTA', cuenta_en = NULL WHERE id = $1", [v.id]);
      bump(v.sucursal_id); return ventaCompleta(db, v.id);
    });
  });
  route('POST', '/api/pos/ventas/:id/entregados', async ({ user, params, body }) => {
    permitir(user, 'posVender');
    const v = await leerVenta({ query }, toInt(params.id)); exigirVentaSuc(user, v);
    const ids = body && Array.isArray(body.ids) ? body.ids.map(toInt).filter(Number.isInteger) : null; // sin ids: todo lo que esté listo
    await query(`UPDATE pos_venta_items SET estado = 'ENTREGADO' WHERE venta_id = $1 AND estado = 'LISTO' ${ids ? 'AND id = ANY($2::int[])' : ''}`, ids ? [v.id, `{${ids.join(',')}}`] : [v.id]);
    bump(v.sucursal_id); return { ok: true };
  });

  // ---------- Ticket (ESC/POS, para la impresora de caja) ----------
  function ticketTexto(t, v, { precuenta = false, cbte = null, cfg = null } = {}) {
    t.centro();
    if (cfg && cfg.arca_razon_social) t.negrita().ln(cfg.arca_razon_social).negrita(false); else t.negrita().grande().ln(v.sucursal || 'VINILO').grande(false).negrita(false);
    if (cfg && cfg.arca_domicilio) t.ln(cfg.arca_domicilio);
    if (cbte) {
      t.ln(`CUIT ${cbte.cuit_emisor}${cfg && cfg.arca_iibb ? ' · IIBB ' + cfg.arca_iibb : ''}`).ln(cfg && cfg.arca_condicion === 'MONO' ? 'Responsable Monotributo' : cfg && cfg.arca_condicion === 'EXENTO' ? 'IVA Exento' : 'IVA Responsable Inscripto');
      if (cfg && cfg.arca_inicio_act) t.ln(`Inicio de actividades: ${String(cfg.arca_inicio_act).split('-').reverse().join('/')}`);
      t.linea().negrita().ln(`${arca.TIPOS[cbte.tipo_cbte]} (cód. ${String(cbte.tipo_cbte).padStart(3, '0')})`).negrita(false)
        .ln(`N° ${String(cbte.pto_vta).padStart(5, '0')}-${String(cbte.numero).padStart(8, '0')}   ${String(cbte.fecha).split('-').reverse().join('/')}`);
      t.ln(cbte.doc_tipo === 99 ? 'A consumidor final' : `${cbte.doc_tipo === 80 ? 'CUIT' : 'DNI'} ${cbte.doc_nro} · ${cbte.receptor || ''}`);
    } else t.ln(precuenta ? '*** PRECUENTA - NO VÁLIDO COMO FACTURA ***' : 'Comprobante no válido como factura');
    t.centro(false).linea().dos(`${lugarDe(v)} · Venta ${v.numero}`, horaAR(v.cerrada_en || new Date()));
    if (v.mozo) t.ln(`Atendió: ${v.mozo}${v.comensales ? ` · ${v.comensales} pers.` : ''}`);
    t.linea();
    for (const it of v.items.filter((i) => i.estado !== 'ANULADO')) {
      t.envolver(`${cant(it.cantidad)} x ${it.nombre}`);
      t.dos(it.cortesia ? '   (cortesía)' : `   ${pesos(it.precio)} c/u`, it.cortesia ? pesos(0) : pesos(it.cantidad * it.precio));
    }
    t.linea().dos('Subtotal', pesos(v.subtotal));
    if (v.descuento) t.dos(`Descuento ${n(v.descuento_pct)}%`, '-' + pesos(v.descuento));
    if (v.envio) t.dos('Envío', pesos(v.envio));
    t.negrita().grande().dos('TOTAL', pesos(v.total), Math.floor(t.w / 2)).grande(false).negrita(false);
    if (cbte && cbte.letra === 'A') { t.dos('Neto gravado', pesos(cbte.neto)); for (const d of cbte.detalle_iva || []) t.dos(`IVA ${d.alic}%`, pesos(d.importe)); }
    else if (cbte && cbte.letra === 'B') t.ln(`Régimen de Transparencia Fiscal: IVA contenido ${pesos(cbte.iva)}`);
    if (!precuenta && v.pagos && v.pagos.length) { t.linea(); for (const p of v.pagos.filter((x) => !x.anulado)) t.dos(p.medio, pesos(p.monto)); const vu = v.pagos.reduce((a, p) => a + p.vuelto, 0); if (vu) t.dos('Vuelto', pesos(vu)); if (v.propina) t.dos('Propina (incluida en los pagos)', pesos(v.propina)); }
    if (precuenta && cfg && n(cfg.propina_sugerida)) t.linea().centro().ln(`Propina sugerida ${n(cfg.propina_sugerida)}%: ${pesos(v.total * n(cfg.propina_sugerida) / 100)}`).centro(false);
    if (cbte) { t.linea().centro().qr(cbte.qr_url).ln().ln(`CAE ${cbte.cae}  Vto. ${String(cbte.cae_vto).split('-').reverse().join('/')}`).centro(false); }
    if (cfg && cfg.ticket_pie) t.linea().centro().envolver(cfg.ticket_pie).centro(false);
    t.centro().ln('¡Gracias por elegirnos!').centro(false);
  }
  route('POST', '/api/pos/ventas/:id/imprimir', async ({ user, params, body }) => {
    algunoPos(user);
    const v = await ventaCompleta({ query }, toInt(params.id)); exigirVentaSuc(user, v);
    const cfg = await config({ query }, v.sucursal_id);
    const cbte = v.comprobantes.filter((c) => c.estado === 'AUTORIZADO' && [1, 6, 11].includes(c.tipo_cbte)).pop() || null;
    const k = await encolar({ query }, v.sucursal_id, 'CAJA', `${cbte ? cbte.tipo_nombre : 'Ticket'} venta ${v.numero}`, (t) => ticketTexto(t, v, { precuenta: body.que === 'precuenta', cbte: body.que === 'precuenta' ? null : cbte, cfg }));
    if (!k) fail(400, 'No hay una impresora de CAJA configurada en esta sucursal');
    return { ok: true, impresoras: k };
  });
  route('GET', '/api/pos/qr', async ({ user, url }) => {
    algunoPos(user);
    const t = String(url.searchParams.get('t') || '').slice(0, 600);
    if (!t) fail(400, 'Falta el texto');
    return { __raw: { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=86400' }, body: qr.svg(t) } };
  });

  // =====================================================================
  // Cobro, facturación y anulación
  // =====================================================================
  async function turnoAbierto(db, suc, turnoId) {
    const { rows } = await db.query(`SELECT t.*, c.nombre AS caja FROM pos_turnos t JOIN pos_cajas c ON c.id = t.caja_id
      WHERE t.sucursal_id = $1 AND t.estado = 'ABIERTO' ${turnoId ? 'AND t.id = $2' : ''} ORDER BY t.id`, turnoId ? [suc, turnoId] : [suc]);
    if (!rows.length) fail(409, 'No hay ninguna caja abierta en esta sucursal: abrí la caja para poder cobrar');
    if (rows.length > 1 && !turnoId) fail(409, 'Hay más de una caja abierta: elegí en cuál cobrar');
    return rows[0];
  }
  async function saldoCliente(db, id) { const { rows } = await db.query('SELECT COALESCE(SUM(monto), 0) AS s FROM pos_cc_movs WHERE cliente_id = $1', [id]); return r2(rows[0].s); }

  async function facturarVenta(venta, datos, user) {
    const cfg = await config({ query }, venta.sucursal_id);
    const cond = ['CF', 'RI', 'MONO', 'EXENTO'].includes(datos.cond) ? datos.cond : (venta.cli_cond || 'CF');
    const tipo = arca.tipoPara(cfg.arca_condicion, cond);
    let docTipo = Number(datos.doc_tipo || venta.cli_doc_tipo || 99), docNro = String(datos.doc_nro || venta.cli_doc_nro || '').replace(/\D/g, '');
    if (!docNro) docTipo = 99;
    if (arca.LETRA[tipo] === 'A') docTipo = 80;
    const lineas = []; const items = venta.items.filter((i) => i.estado !== 'ANULADO' && !i.cortesia);
    const factor = venta.subtotal > 0 ? (venta.subtotal - venta.descuento) / venta.subtotal : 1;
    for (const i of items) lineas.push({ total: r2(i.cantidad * i.precio * factor), iva: i.iva });
    if (venta.envio) lineas.push({ total: venta.envio, iva: 21 });
    // Ajuste de redondeo para que coincida exactamente con el total de la venta
    const dif = r2(venta.total - lineas.reduce((a, l) => a + l.total, 0)); if (dif && lineas.length) lineas[0].total = r2(lineas[0].total + dif);
    const receptor = str(datos.nombre, 120) || venta.cliente || venta.cliente_nombre || null;
    const base = { sucursal_id: venta.sucursal_id, venta_id: venta.id, tipo_cbte: tipo, pto_vta: cfg.arca_pv || 0, cuit_emisor: cfg.arca_cuit || '00000000000', doc_tipo: docTipo, doc_nro: docTipo === 99 ? '0' : docNro, receptor, cond_iva_receptor: arca.COND_RECEPTOR[cond] };
    try {
      const r = await arca.autorizar(cfg, { tipo, docTipo, docNro, condReceptor: cond, lineas });
      const { rows } = await query(`INSERT INTO pos_comprobantes (sucursal_id, venta_id, tipo_cbte, pto_vta, numero, fecha, cuit_emisor, doc_tipo, doc_nro, receptor, cond_iva_receptor, neto, iva, total, detalle_iva, cae, cae_vto, estado, mensaje, produccion, creado_por)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'AUTORIZADO',$18,$19,$20) RETURNING *`,
      [base.sucursal_id, base.venta_id, tipo, base.pto_vta, r.numero, r.fecha, base.cuit_emisor, base.doc_tipo, base.doc_nro, receptor, base.cond_iva_receptor, r.neto, r.iva, r.total, JSON.stringify(r.detalle), r.cae, r.cae_vto, r.obs.join(' · ') || null, r.produccion, user.id]);
      return { ok: true, comprobante: cbteOut(rows[0]) };
    } catch (e) {
      const { rows } = await query(`INSERT INTO pos_comprobantes (sucursal_id, venta_id, tipo_cbte, pto_vta, fecha, cuit_emisor, doc_tipo, doc_nro, receptor, cond_iva_receptor, total, estado, mensaje, produccion, creado_por)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'ERROR',$12,$13,$14) RETURNING *`,
      [base.sucursal_id, base.venta_id, tipo, base.pto_vta, arca.fechaAR(), base.cuit_emisor, base.doc_tipo, base.doc_nro, receptor, base.cond_iva_receptor, venta.total, String(e.message).slice(0, 1000), si(cfg.arca_produccion), user.id]);
      return { ok: false, error: e.message, comprobante: cbteOut(rows[0]) };
    }
  }

  async function descontarStock(db, v, user) {
    const cfg = await config(db, v.sucursal_id);
    if (!si(cfg.descuenta_stock) || !cfg.almacen_id) return null;
    const { rows } = await db.query(`SELECT i.producto_id, SUM(i.cantidad) AS c FROM pos_venta_items i WHERE i.venta_id = $1 AND i.estado <> 'ANULADO' AND i.producto_id IS NOT NULL GROUP BY i.producto_id`, [v.id]);
    if (!rows.length) return null;
    // Lo que se compra y se vende igual descuenta su unidad; lo que se prepara, los ingredientes de su ficha (con merma)
    const { rows: pr } = await db.query('SELECT id, nombre, gestion_stock, merma_pct FROM productos'), { rows: fi } = await db.query('SELECT f.producto_id, f.rinde, i.insumo_id, i.cantidad FROM costo_fichas f JOIN costo_ficha_items i ON i.producto_id = f.producto_id');
    const P = new Map(pr.map((p) => [Number(p.id), p])), F = new Map(), usa = new Map();
    fi.forEach((x) => { const k = Number(x.producto_id); if (!F.has(k)) F.set(k, []); F.get(k).push({ id: Number(x.insumo_id), c: n(x.cantidad) / (n(x.rinde) || 1) }); });
    const bajar = (id, c, pila) => {
      const p = P.get(id); if (!p || pila.includes(id)) return;
      if (si(p.gestion_stock)) { const m = pila.length ? Math.min(Math.max(n(p.merma_pct) || 0, 0), 95) : 0; usa.set(id, (usa.get(id) || 0) + c / (1 - m / 100)); return; }
      (F.get(id) || []).forEach((x) => bajar(x.id, c * x.c, [...pila, id]));
    };
    rows.forEach((r) => bajar(Number(r.producto_id), n(r.c), []));
    const items = []; const faltan = [];
    for (const [pid, total] of usa) {
      let c = r3(total); if (!(c > 0)) continue;
      const { rows: s } = await db.query('SELECT cantidad FROM stock WHERE almacen_id = $1 AND producto_id = $2', [cfg.almacen_id, pid]);
      const disp = s[0] ? Number(s[0].cantidad) : 0; if (disp < c) { faltan.push(`${P.get(pid).nombre}: vendido ${c}, en stock ${disp}`); c = disp; }
      if (c > 0) items.push({ producto_id: pid, cantidad: c });
    }
    if (!items.length) return null;
    const movId = await registrarMovimiento(db, { tipo: 'CONSUMO', origen_id: Number(cfg.almacen_id), items, usuario_id: user.id, referencia: `Venta POS ${v.numero} (${v.sucursal})`.slice(0, 120), observacion: faltan.length ? `Sin stock suficiente: ${faltan.join('; ')}`.slice(0, 1000) : null });
    await db.query('UPDATE pos_ventas SET movimiento_id = $2 WHERE id = $1', [v.id, movId]);
    return movId;
  }

  route('POST', '/api/pos/ventas/:id/cobrar', async ({ user, params, body }) => {
    permitir(user, 'posCobrar');
    const id = toInt(params.id);
    const cerrada = await tx(async (db) => {
      let v = await leerVenta(db, id, { lock: true }); exigirVentaSuc(user, v); exigirAbierta(v);
      const medioDe = await mediosActivos(db, v.sucursal_id);
      if (body.descuento_pct !== undefined) { const d = n(body.descuento_pct); if (!(d >= 0 && d <= 100)) fail(400, 'Descuento inválido'); await db.query('UPDATE pos_ventas SET descuento_pct = $2 WHERE id = $1', [id, d]); }
      if (body.cliente_id !== undefined) await db.query('UPDATE pos_ventas SET cliente_id = $2 WHERE id = $1', [id, body.cliente_id ? toInt(body.cliente_id) : null]);
      await enviarPendientes(db, v);
      const tot = await recalcular(db, id);
      v = await leerVenta(db, id);
      const turno = await turnoAbierto(db, v.sucursal_id, body.turno_id ? toInt(body.turno_id) : null);
      const propina = Math.max(0, r2(n(body.propina)));
      const pagos = (Array.isArray(body.pagos) ? body.pagos : []).map((p) => ({ medio: medioDe.get(toInt(p.medio_id)), monto: r2(n(p.monto)), referencia: str(p.referencia, 80) })).filter((p) => p.monto > 0);
      if (pagos.some((p) => !p.medio)) fail(400, `Medio de pago no habilitado en ${v.sucursal}`);
      const aCobrar = r2(tot.total + propina);
      const pagado = r2(pagos.reduce((a, p) => a + p.monto, 0));
      if (aCobrar > 0 && !pagos.length) fail(400, 'Cargá al menos un pago');
      if (pagado < aCobrar) fail(400, `Faltan ${pesos(aCobrar - pagado)} para completar el pago`);
      let vuelto = r2(pagado - aCobrar);
      const efectivo = pagos.filter((p) => p.medio.tipo === 'EFECTIVO').reduce((a, p) => a + p.monto, 0);
      if (vuelto > 0 && vuelto > efectivo + 0.001) fail(400, 'Solo se puede dar vuelto de lo pagado en efectivo: revisá los montos');
      const cc = pagos.filter((p) => p.medio.tipo === 'CUENTA_CORRIENTE');
      if (cc.length) {
        if (!v.cliente_id) fail(400, 'Para cargar a cuenta corriente elegí el cliente');
        if (!si(v.cli_cc)) fail(400, `${v.cliente} no tiene la cuenta corriente habilitada`);
        const monto = cc.reduce((a, p) => a + p.monto, 0), saldo = await saldoCliente(db, v.cliente_id);
        if (v.cli_limite != null && saldo + monto > n(v.cli_limite) + 0.001) fail(409, `${v.cliente} supera el límite de cuenta corriente (${pesos(v.cli_limite)}; debe ${pesos(saldo)})`);
      }
      for (const p of pagos) {
        const vu = p.medio.tipo === 'EFECTIVO' ? Math.min(vuelto, p.monto) : 0; vuelto = r2(vuelto - vu);
        const { rows: pg } = await db.query('INSERT INTO pos_pagos (sucursal_id, tipo, venta_id, cliente_id, turno_id, medio_id, monto, vuelto, referencia, creado_por) VALUES ($1,\'VENTA\',$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
          [v.sucursal_id, id, v.cliente_id, turno.id, p.medio.id, p.monto, vu, p.referencia, user.id]);
        if (p.medio.tipo === 'CUENTA_CORRIENTE') await db.query("INSERT INTO pos_cc_movs (cliente_id, sucursal_id, tipo, monto, venta_id, pago_id, nota, creado_por) VALUES ($1,$2,'CARGO',$3,$4,$5,$6,$7)",
          [v.cliente_id, v.sucursal_id, p.monto, id, pg[0].id, `Venta ${v.numero} · ${lugarDe(v)}`, user.id]);
      }
      await db.query(`UPDATE pos_ventas SET estado = 'CERRADA', propina = $2, turno_id = $3, cerrada_por = $4, cerrada_en = now(),
        delivery_estado = CASE WHEN tipo = 'DELIVERY' AND delivery_estado = 'PENDIENTE' THEN 'PREPARANDO' ELSE delivery_estado END WHERE id = $1`, [id, propina, turno.id, user.id]);
      let stock = null; try { await db.query('SAVEPOINT st'); stock = await descontarStock(db, v, user); await db.query('RELEASE SAVEPOINT st'); } catch (e) { await db.query('ROLLBACK TO SAVEPOINT st'); stock = { error: e.message }; }
      bump(v.sucursal_id);
      return { stock };
    });
    let venta = await ventaCompleta({ query }, id);
    const cfg = await config({ query }, venta.sucursal_id);
    let factura = null;
    const quiere = body.factura && body.factura.emitir !== undefined ? isTrue(body.factura.emitir) : cfg.facturar === 'SIEMPRE';
    if (quiere && venta.total > 0) { factura = await facturarVenta(venta, body.factura || {}, user); venta = await ventaCompleta({ query }, id); }
    if (isTrue(body.imprimir)) {
      const cbte = factura && factura.ok ? factura.comprobante : null;
      await encolar({ query }, venta.sucursal_id, 'CAJA', `${cbte ? cbte.tipo_nombre : 'Ticket'} venta ${venta.numero}`, (t) => ticketTexto(t, venta, { cbte, cfg }));
    }
    return { venta, factura, stock: cerrada.stock, config: cfgPublica(cfg) };
  });

  route('POST', '/api/pos/ventas/:id/facturar', async ({ user, params, body }) => {
    permitir(user, 'posCobrar');
    const venta = await ventaCompleta({ query }, toInt(params.id)); exigirVentaSuc(user, venta);
    if (venta.estado !== 'CERRADA') fail(409, 'Primero cobrá la venta');
    if (venta.comprobantes.some((c) => c.estado === 'AUTORIZADO' && [1, 6, 11].includes(c.tipo_cbte)) && !venta.comprobantes.some((c) => c.estado === 'AUTORIZADO' && [3, 8, 13].includes(c.tipo_cbte))) fail(409, 'Esta venta ya tiene factura');
    const r = await facturarVenta(venta, body || {}, user);
    if (!r.ok) fail(502, `ARCA: ${r.error}`);
    return { ...r, venta: await ventaCompleta({ query }, venta.id) };
  });

  route('POST', '/api/pos/ventas/:id/anular', async ({ user, params, body }) => {
    permitir(user, 'posVender');
    const motivo = str(body.motivo, 300);
    const id = toInt(params.id);
    const res = await tx(async (db) => {
      const v = await leerVenta(db, id, { lock: true }); exigirVentaSuc(user, v);
      if (v.estado === 'ANULADA') fail(409, 'La venta ya está anulada');
      const { rows: env } = await db.query("SELECT COUNT(*) AS c FROM pos_venta_items WHERE venta_id = $1 AND estado NOT IN ('PENDIENTE','ANULADO')", [id]);
      if (v.estado === 'CERRADA' || Number(env[0].c) > 0) permitir(user, 'posAnular');
      if (!motivo && (v.estado === 'CERRADA' || Number(env[0].c) > 0)) fail(400, 'Escribí el motivo de la anulación');
      let devolucion = 0;
      if (v.estado === 'CERRADA') {
        const { rows: pagos } = await db.query('SELECT p.*, m.tipo AS medio_tipo, t.estado AS turno_estado FROM pos_pagos p JOIN pos_medios m ON m.id = p.medio_id LEFT JOIN pos_turnos t ON t.id = p.turno_id WHERE p.venta_id = $1 AND NOT p.anulado', [id]);
        let turnoActual = null;
        for (const p of pagos) {
          if (p.medio_tipo === 'CUENTA_CORRIENTE') {
            await db.query("INSERT INTO pos_cc_movs (cliente_id, sucursal_id, tipo, monto, venta_id, nota, creado_por) VALUES ($1,$2,'AJUSTE',$3,$4,$5,$6)", [p.cliente_id, v.sucursal_id, -n(p.monto), id, `Anulación venta ${v.numero}`, user.id]);
            await db.query('UPDATE pos_pagos SET anulado = TRUE WHERE id = $1', [p.id]);
          } else if (p.turno_estado === 'ABIERTO') await db.query('UPDATE pos_pagos SET anulado = TRUE WHERE id = $1', [p.id]);
          else {
            // La caja de ese cobro ya se cerró: la devolución sale de la caja abierta ahora
            if (!turnoActual) turnoActual = await turnoAbierto(db, v.sucursal_id, body.turno_id ? toInt(body.turno_id) : null);
            const neto = r2(n(p.monto) - n(p.vuelto));
            await db.query("INSERT INTO pos_pagos (sucursal_id, tipo, venta_id, turno_id, medio_id, monto, referencia, creado_por) VALUES ($1,'VENTA',$2,$3,$4,$5,$6,$7)", [v.sucursal_id, id, turnoActual.id, p.medio_id, -neto, `Devolución venta ${v.numero}`, user.id]);
            devolucion += neto;
          }
        }
      }
      await db.query("UPDATE pos_ventas SET estado = 'ANULADA', anulada_por = $2, motivo_anulacion = $3, cerrada_en = COALESCE(cerrada_en, now()) WHERE id = $1", [id, user.id, motivo || 'Anulada antes de enviar']);
      const { rows: enCocina } = await db.query("SELECT * FROM pos_venta_items WHERE venta_id = $1 AND estado = 'ENVIADO'", [id]);
      if (enCocina.length) await imprimirComanda(db, v, enCocina.map((i) => ({ ...i, nota: `ANULADO: ${motivo}` })), Math.max(...enCocina.map((i) => Number(i.comanda) || 0)), { anulacion: true });
      await db.query("UPDATE pos_venta_items SET estado = 'ANULADO', anulado_por = $2, anulado_motivo = COALESCE(anulado_motivo, $3) WHERE venta_id = $1 AND estado <> 'ANULADO'", [id, user.id, motivo || 'Venta anulada']);
      bump(v.sucursal_id);
      return { devolucion: r2(devolucion), movimiento_id: v.movimiento_id };
    });
    // Nota de crédito si la venta tenía factura autorizada
    let nota = null;
    const venta = await ventaCompleta({ query }, id);
    const fac = venta.comprobantes.filter((c) => c.estado === 'AUTORIZADO' && [1, 6, 11].includes(c.tipo_cbte)).pop();
    const yaNc = venta.comprobantes.some((c) => c.estado === 'AUTORIZADO' && [3, 8, 13].includes(c.tipo_cbte));
    if (fac && !yaNc) nota = await notaCredito(venta, fac, user);
    return { ...res, nota, venta: await ventaCompleta({ query }, id), aviso_stock: res.movimiento_id ? 'El stock que descontó esta venta no vuelve solo: si corresponde, hacé un ajuste o una recepción.' : null };
  });
  async function notaCredito(venta, fac, user) {
    const cfg = await config({ query }, venta.sucursal_id);
    const tipo = arca.NC_DE[fac.tipo_cbte];
    const lineas = (fac.detalle_iva && fac.detalle_iva.length ? fac.detalle_iva.map((d) => ({ total: r2(n(d.base) + n(d.importe)), iva: d.alic })) : [{ total: n(fac.total), iva: 21 }]);
    const cond = Object.keys(arca.COND_RECEPTOR).find((k) => arca.COND_RECEPTOR[k] === Number(fac.cond_iva_receptor)) || 'CF';
    try {
      const r = await arca.autorizar(cfg, { tipo, docTipo: fac.doc_tipo, docNro: fac.doc_nro, condReceptor: cond, lineas, asociado: { tipo: fac.tipo_cbte, pv: fac.pto_vta, numero: fac.numero, fecha: fac.fecha } });
      const { rows } = await query(`INSERT INTO pos_comprobantes (sucursal_id, venta_id, tipo_cbte, pto_vta, numero, fecha, cuit_emisor, doc_tipo, doc_nro, receptor, cond_iva_receptor, neto, iva, total, detalle_iva, cae, cae_vto, estado, asociado_id, produccion, creado_por)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'AUTORIZADO',$18,$19,$20) RETURNING *`,
      [venta.sucursal_id, venta.id, tipo, fac.pto_vta, r.numero, r.fecha, fac.cuit_emisor, fac.doc_tipo, fac.doc_nro, fac.receptor, fac.cond_iva_receptor, r.neto, r.iva, r.total, JSON.stringify(r.detalle), r.cae, r.cae_vto, fac.id, r.produccion, user.id]);
      return { ok: true, comprobante: cbteOut(rows[0]) };
    } catch (e) {
      await query(`INSERT INTO pos_comprobantes (sucursal_id, venta_id, tipo_cbte, pto_vta, fecha, cuit_emisor, doc_tipo, doc_nro, receptor, total, estado, mensaje, asociado_id, creado_por)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'ERROR',$11,$12,$13)`, [venta.sucursal_id, venta.id, tipo, fac.pto_vta, arca.fechaAR(), fac.cuit_emisor, fac.doc_tipo, fac.doc_nro, fac.receptor, fac.total, String(e.message).slice(0, 1000), fac.id, user.id]);
      return { ok: false, error: e.message };
    }
  }
  route('POST', '/api/pos/ventas/:id/nota-credito', async ({ user, params }) => {
    permitir(user, 'posAnular');
    const venta = await ventaCompleta({ query }, toInt(params.id)); exigirVentaSuc(user, venta);
    const fac = venta.comprobantes.filter((c) => c.estado === 'AUTORIZADO' && [1, 6, 11].includes(c.tipo_cbte)).pop();
    if (!fac) fail(409, 'La venta no tiene factura autorizada');
    if (venta.comprobantes.some((c) => c.estado === 'AUTORIZADO' && [3, 8, 13].includes(c.tipo_cbte))) fail(409, 'Ya tiene nota de crédito');
    const r = await notaCredito(venta, fac, user); if (!r.ok) fail(502, `ARCA: ${r.error}`);
    return r;
  });

  // =====================================================================
  // Cocina y barra (KDS)
  // =====================================================================
  route('GET', '/api/pos/kds', async ({ user, url }) => {
    permitirAlguno(user, 'posCocina', 'posVender');
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    const est = ['COCINA', 'BARRA'].includes(url.searchParams.get('estacion')) ? url.searchParams.get('estacion') : 'COCINA';
    const { rows } = await query(`SELECT i.id, i.venta_id, i.nombre, i.cantidad, i.nota, i.estado, i.comanda, i.enviado_en, i.listo_en, i.anulado_motivo,
        v.numero, v.tipo, v.cliente_nombre, v.nota AS venta_nota, m.nombre AS mesa, u.nombre AS mozo
      FROM pos_venta_items i JOIN pos_ventas v ON v.id = i.venta_id LEFT JOIN pos_mesas m ON m.id = v.mesa_id LEFT JOIN usuarios u ON u.id = v.mozo_id
      WHERE v.sucursal_id = $1 AND i.estacion = $2 AND i.enviado_en > now() - interval '18 hours'
        AND (i.estado = 'ENVIADO' OR (i.estado IN ('LISTO','ENTREGADO') AND i.listo_en > now() - interval '20 minutes') OR (i.estado = 'ANULADO' AND i.enviado_en IS NOT NULL AND i.listo_en IS NULL AND i.enviado_en > now() - interval '30 minutes'))
      ORDER BY i.enviado_en, i.id`, [suc, est]);
    const comandas = new Map();
    for (const r of rows) {
      const k = `${r.venta_id}-${r.comanda}`;
      if (!comandas.has(k)) comandas.set(k, { clave: k, venta_id: Number(r.venta_id), numero: Number(r.numero), comanda: Number(r.comanda), tipo: r.tipo, mesa: r.mesa, mozo: r.mozo, cliente: r.cliente_nombre, nota: r.venta_nota, enviado_en: r.enviado_en, items: [] });
      comandas.get(k).items.push({ id: Number(r.id), nombre: r.nombre, cantidad: n(r.cantidad), nota: r.nota, estado: r.estado, listo_en: r.listo_en, motivo: r.anulado_motivo });
    }
    const lista = [...comandas.values()];
    for (const c of lista) { c.pendiente = c.items.some((i) => i.estado === 'ENVIADO'); c.listo_en = c.pendiente ? null : c.items.map((i) => i.listo_en).filter(Boolean).sort().pop() || null; }
    return { v: version.get(suc) || 0, ahora: new Date().toISOString(), pendientes: lista.filter((c) => c.pendiente), listas: lista.filter((c) => !c.pendiente && c.items.some((i) => i.estado !== 'ANULADO')).reverse().slice(0, 12) };
  });
  async function marcar(user, ids, estado) {
    permitirAlguno(user, 'posCocina', 'posVender');
    const lista = (Array.isArray(ids) ? ids : []).map(toInt).filter(Number.isInteger); if (!lista.length) fail(400, 'Nada para marcar');
    const desde = estado === 'LISTO' ? 'ENVIADO' : 'LISTO';
    const { rows } = await query(`UPDATE pos_venta_items i SET estado = $2, listo_en = ${estado === 'LISTO' ? 'now()' : 'NULL'} FROM pos_ventas v
      WHERE i.id = ANY($1::int[]) AND i.estado = $3 AND v.id = i.venta_id ${user.sucursales ? `AND v.sucursal_id = ANY('{${user.sucursales.join(',')}}'::int[])` : ''} RETURNING v.sucursal_id, v.id, i.comanda`, [`{${lista.join(',')}}`, estado, desde]);
    for (const s of new Set(rows.map((r) => Number(r.sucursal_id)))) bump(s);
    if (estado === 'LISTO' && rows.length) avisarListos(rows).catch((e) => console.error('Aviso de pedido listo:', e.message));
    return { ok: true, marcados: rows.length };
  }
  // Tandas terminadas: lo que se mandó junto a una estación y ya no tiene nada en preparación. Son de quien cargó los productos
  // (o del mozo de la mesa si entraron solos, como los pedidos online).
  async function tandasListas(filtro, vals) {
    const { rows } = await query(`SELECT i.id, i.nombre, i.cantidad, i.comanda, i.estacion, i.listo_en, COALESCE(i.cargado_por, v.mozo_id) AS usuario, v.id AS venta_id, v.sucursal_id, v.numero, v.tipo, v.cliente_nombre, m.nombre AS mesa
      FROM pos_venta_items i JOIN pos_ventas v ON v.id = i.venta_id LEFT JOIN pos_mesas m ON m.id = v.mesa_id
      WHERE i.estado = 'LISTO' AND i.listo_en > now() - interval '30 minutes' AND v.estado <> 'ANULADA' AND ${filtro}
        AND NOT EXISTS (SELECT 1 FROM pos_venta_items p WHERE p.venta_id = i.venta_id AND p.comanda = i.comanda AND p.estacion = i.estacion AND p.estado = 'ENVIADO')
      ORDER BY i.listo_en, i.id`, vals);
    const t = new Map();
    for (const r of rows) {
      const k = `${r.venta_id}-${r.comanda}-${r.estacion}-${r.usuario}`;
      if (!t.has(k)) t.set(k, { k, usuario: Number(r.usuario), venta_id: Number(r.venta_id), sucursal_id: Number(r.sucursal_id), tipo: r.tipo, lugar: r.tipo === 'SALON' ? `Mesa ${r.mesa || '?'}` : `${r.tipo === 'DELIVERY' ? 'Delivery' : 'Mostrador'} ${r.numero}`, cliente: r.cliente_nombre, estacion: r.estacion, items: [], ult: 0 });
      const x = t.get(k); x.items.push({ id: Number(r.id), nombre: r.nombre, cantidad: n(r.cantidad) }); x.ult = Math.max(x.ult, new Date(r.listo_en).getTime());
    }
    return [...t.values()].map(({ k, ult, ...x }) => ({ clave: `${k}-${ult}`, ...x }));
  }
  route('GET', '/api/pos/listos', async ({ user }) => {
    permitir(user, 'posVender');
    return { listos: (await tandasListas('COALESCE(i.cargado_por, v.mozo_id) = $1', [user.id])).map(({ usuario, ...x }) => x) };
  });
  // Además del cartel en la app, notificación al celular de quien las tenga activadas
  async function avisarListos(filas) {
    const tandas = new Set(filas.map((f) => `${f.id}-${f.comanda}`));
    const l = (await tandasListas('i.venta_id = ANY($1::int[])', [`{${[...new Set(filas.map((f) => Number(f.id)))].join(',')}}`])).filter((x) => x.usuario && tandas.has(x.clave.split('-').slice(0, 2).join('-')));
    for (const x of l) await push.enviarAUsuarios([x.usuario], { title: `${x.lugar}: pedido listo`, body: x.items.map((i) => `${i.cantidad} ${i.nombre}`).join(', ').slice(0, 170), url: `/#/${x.tipo === 'SALON' ? 'salon' : x.tipo === 'DELIVERY' ? 'delivery' : 'mostrador'}?v=${x.venta_id}`, tag: `listo-${x.clave}` });
  }
  route('POST', '/api/pos/kds/listo', async ({ user, body }) => marcar(user, body.ids, 'LISTO'));
  route('POST', '/api/pos/kds/deshacer', async ({ user, body }) => marcar(user, body.ids, 'ENVIADO'));

  // =====================================================================
  // Caja: turnos, movimientos y arqueo
  // =====================================================================
  async function resumenTurno(db, t) {
    const { rows: medios } = await db.query('SELECT * FROM pos_medios ORDER BY orden, id');
    const { rows: pagos } = await db.query("SELECT medio_id, tipo, SUM(monto) AS monto, SUM(vuelto) AS vuelto, COUNT(*) AS c FROM pos_pagos WHERE turno_id = $1 AND NOT anulado GROUP BY medio_id, tipo", [t.id]);
    const { rows: movs } = await db.query('SELECT medio_id, tipo, SUM(monto) AS monto FROM pos_caja_movs WHERE turno_id = $1 GROUP BY medio_id, tipo', [t.id]);
    const { rows: vtas } = await db.query("SELECT COUNT(*) AS c, COALESCE(SUM(total),0) AS total, COALESCE(SUM(propina),0) AS propinas, COALESCE(SUM(comensales),0) AS comensales FROM pos_ventas WHERE turno_id = $1 AND estado = 'CERRADA'", [t.id]);
    const filas = medios.map((m) => {
      const id = Number(m.id), de = (tipo) => pagos.filter((p) => Number(p.medio_id) === id && p.tipo === tipo);
      const ventas = r2(de('VENTA').reduce((a, p) => a + n(p.monto), 0)), vuelto = r2(de('VENTA').reduce((a, p) => a + n(p.vuelto), 0)), cobros = r2(de('COBRO_CC').reduce((a, p) => a + n(p.monto), 0));
      const mv = (tipo) => r2(movs.filter((x) => Number(x.medio_id) === id && x.tipo === tipo).reduce((a, x) => a + n(x.monto), 0));
      const ingresos = mv('INGRESO'), egresos = mv('EGRESO'), retiros = mv('RETIRO');
      const fondo = m.tipo === 'EFECTIVO' ? n(t.fondo) : 0;
      return { medio_id: id, medio: m.nombre, tipo: m.tipo, fondo, ventas, vuelto, cobros, ingresos, egresos, retiros, esperado: r2(fondo + ventas - vuelto + cobros + ingresos - egresos - retiros) };
    }).filter((f) => f.fondo || f.ventas || f.cobros || f.ingresos || f.egresos || f.retiros || (f.tipo === 'EFECTIVO'));
    return { medios: filas, ventas: Number(vtas[0].c), total_ventas: n(vtas[0].total), propinas: n(vtas[0].propinas), comensales: Number(vtas[0].comensales) };
  }
  route('GET', '/api/pos/caja', async ({ user, url }) => {
    permitirAlguno(user, 'posCaja', 'posCobrar', 'posReportes');
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    const { rows: cajas } = await query('SELECT * FROM pos_cajas WHERE sucursal_id = $1 AND activa ORDER BY id', [suc]);
    const out = [];
    for (const c of cajas) {
      const { rows: t } = await query("SELECT t.*, u.nombre AS abierto_por_nombre FROM pos_turnos t JOIN usuarios u ON u.id = t.abierto_por WHERE caja_id = $1 AND estado = 'ABIERTO'", [c.id]);
      const turno = t[0] ? { ...t[0], id: Number(t[0].id), fondo: n(t[0].fondo), resumen: await resumenTurno({ query }, t[0]) } : null;
      out.push({ id: Number(c.id), nombre: c.nombre, turno });
    }
    const { rows: hist } = await query(`SELECT t.id, t.caja_id, c.nombre AS caja, t.abierto_en, t.cerrado_en, t.fondo, t.diferencia, ua.nombre AS abierto_por, uc.nombre AS cerrado_por,
        (SELECT COALESCE(SUM(total),0) FROM pos_ventas v WHERE v.turno_id = t.id AND v.estado = 'CERRADA') AS total
      FROM pos_turnos t JOIN pos_cajas c ON c.id = t.caja_id JOIN usuarios ua ON ua.id = t.abierto_por LEFT JOIN usuarios uc ON uc.id = t.cerrado_por
      WHERE t.sucursal_id = $1 AND t.estado = 'CERRADO' ORDER BY t.cerrado_en DESC LIMIT 30`, [suc]);
    return { cajas: out, historial: hist.map((h) => ({ ...h, id: Number(h.id), fondo: n(h.fondo), diferencia: h.diferencia == null ? null : n(h.diferencia), total: n(h.total) })) };
  });
  // ¿Se puede vender? Lo consulta cualquiera que venda, aunque no maneje la caja
  route('GET', '/api/pos/caja-estado', async ({ user, url }) => {
    algunoPos(user);
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    const { rows } = await query('SELECT id, nombre FROM pos_cajas WHERE sucursal_id = $1 AND activa ORDER BY id', [suc]);
    return { abierta: await hayCaja({ query }, suc), cajas: rows.map((c) => ({ id: Number(c.id), nombre: c.nombre })) };
  });
  route('POST', '/api/pos/cajas/:id/abrir', async ({ user, params, body }) => {
    permitir(user, 'posCaja');
    const { rows } = await query('SELECT * FROM pos_cajas WHERE id = $1 AND activa', [toInt(params.id)]); if (!rows[0]) fail(404, 'Caja inexistente');
    const suc = exigirSuc(user, rows[0].sucursal_id);
    const fondo = r2(n(body.fondo)); if (!(fondo >= 0)) fail(400, 'Fondo inválido');
    const { rows: t } = await query('INSERT INTO pos_turnos (caja_id, sucursal_id, fondo, abierto_por, notas) VALUES ($1,$2,$3,$4,$5) RETURNING id', [rows[0].id, suc, fondo, user.id, str(body.notas, 500)])
      .catch((e) => { if (e.code === '23505') fail(409, 'Esa caja ya está abierta'); throw e; });
    bump(suc); return { id: Number(t[0].id) };
  });
  async function leerTurno(user, id) {
    const { rows } = await query('SELECT t.*, c.nombre AS caja, ua.nombre AS abierto_por_nombre, uc.nombre AS cerrado_por_nombre, s.nombre AS sucursal FROM pos_turnos t JOIN pos_cajas c ON c.id = t.caja_id JOIN sucursales s ON s.id = t.sucursal_id JOIN usuarios ua ON ua.id = t.abierto_por LEFT JOIN usuarios uc ON uc.id = t.cerrado_por WHERE t.id = $1', [id]);
    if (!rows[0]) fail(404, 'Turno de caja inexistente');
    exigirSuc(user, rows[0].sucursal_id);
    return rows[0];
  }
  route('POST', '/api/pos/turnos/:id/movimiento', async ({ user, params, body }) => {
    permitir(user, 'posCaja');
    const t = await leerTurno(user, toInt(params.id)); if (t.estado !== 'ABIERTO') fail(409, 'La caja está cerrada');
    const tipo = ['INGRESO', 'EGRESO', 'RETIRO'].includes(body.tipo) ? body.tipo : fail(400, 'Tipo inválido');
    const monto = r2(n(body.monto)); if (!(monto > 0)) fail(400, 'Monto inválido');
    const motivo = str(body.motivo, 200); if (!motivo) fail(400, 'Escribí el motivo');
    const { rows: m } = await query('SELECT id, tipo FROM pos_medios WHERE id = $1', [toInt(body.medio_id)]); if (!m[0] || m[0].tipo === 'CUENTA_CORRIENTE') fail(400, 'Medio inválido');
    await query('INSERT INTO pos_caja_movs (turno_id, tipo, medio_id, monto, motivo, creado_por) VALUES ($1,$2,$3,$4,$5,$6)', [t.id, tipo, m[0].id, monto, motivo, user.id]);
    bump(t.sucursal_id); return { ok: true };
  });
  route('GET', '/api/pos/turnos/:id', async ({ user, params }) => {
    permitirAlguno(user, 'posCaja', 'posReportes');
    const t = await leerTurno(user, toInt(params.id));
    const [resumen, { rows: movs }, { rows: pagos }] = await Promise.all([resumenTurno({ query }, t),
      query('SELECT x.*, m.nombre AS medio, u.nombre AS usuario FROM pos_caja_movs x JOIN pos_medios m ON m.id = x.medio_id LEFT JOIN usuarios u ON u.id = x.creado_por WHERE turno_id = $1 ORDER BY x.id', [t.id]),
      query(`SELECT p.id, p.tipo, p.monto, p.vuelto, p.anulado, p.creado_en, p.referencia, m.nombre AS medio, v.numero, c.nombre AS cliente FROM pos_pagos p JOIN pos_medios m ON m.id = p.medio_id
        LEFT JOIN pos_ventas v ON v.id = p.venta_id LEFT JOIN pos_clientes c ON c.id = p.cliente_id WHERE p.turno_id = $1 ORDER BY p.id`, [t.id])]);
    return { ...t, id: Number(t.id), fondo: n(t.fondo), diferencia: t.diferencia == null ? null : n(t.diferencia), resumen,
      movimientos: movs.map((x) => ({ ...x, monto: n(x.monto) })), pagos: pagos.map((p) => ({ ...p, monto: n(p.monto), vuelto: n(p.vuelto), anulado: si(p.anulado) })) };
  });
  route('POST', '/api/pos/turnos/:id/cerrar', async ({ user, params, body }) => {
    permitir(user, 'posCaja');
    return tx(async (db) => {
      const { rows } = await db.query('SELECT * FROM pos_turnos WHERE id = $1 FOR UPDATE', [toInt(params.id)]); const t = rows[0];
      if (!t) fail(404, 'Turno inexistente'); exigirSuc(user, t.sucursal_id); if (t.estado !== 'ABIERTO') fail(409, 'La caja ya está cerrada');
      const res = await resumenTurno(db, t);
      const dec = body.declarado && typeof body.declarado === 'object' ? body.declarado : {};
      const esperado = {}, declarado = {}; let dif = 0;
      for (const f of res.medios) { if (f.tipo === 'CUENTA_CORRIENTE') continue; esperado[f.medio_id] = f.esperado; const d = dec[f.medio_id] === undefined || dec[f.medio_id] === '' ? f.esperado : r2(n(dec[f.medio_id])); declarado[f.medio_id] = d; dif += d - f.esperado; }
      await db.query("UPDATE pos_turnos SET estado = 'CERRADO', cerrado_por = $2, cerrado_en = now(), esperado = $3, declarado = $4, diferencia = $5, notas = COALESCE($6, notas) WHERE id = $1",
        [t.id, user.id, JSON.stringify(esperado), JSON.stringify(declarado), r2(dif), str(body.notas, 500)]);
      bump(t.sucursal_id);
      return { ok: true, diferencia: r2(dif) };
    });
  });

  // =====================================================================
  // Clientes y cuentas corrientes
  // =====================================================================
  const datosCliente = (b) => {
    const nombre = str(b.nombre, 120); if (!nombre) fail(400, 'Poné el nombre o la razón social');
    let docTipo = [80, 96, 99].includes(toInt(b.doc_tipo)) ? toInt(b.doc_tipo) : 99; const doc = String(b.doc_nro || '').replace(/\D/g, '') || null;
    if (doc && docTipo === 99) docTipo = doc.length === 11 ? 80 : 96;
    if (docTipo === 80 && (!doc || doc.length !== 11)) fail(400, 'El CUIT tiene que tener 11 números');
    const cond = ['CF', 'RI', 'MONO', 'EXENTO'].includes(b.condicion_iva) ? b.condicion_iva : 'CF';
    if (['RI', 'MONO'].includes(cond) && docTipo !== 80) fail(400, 'Para Responsable Inscripto o Monotributo cargá el CUIT');
    const limite = b.limite === '' || b.limite == null ? null : r2(n(b.limite));
    return [nombre, doc ? docTipo : 99, doc, cond, str(b.telefono, 40), str(b.email, 120), str(b.direccion, 200), isTrue(b.cc_habilitada), limite, str(b.notas, 500)];
  };
  route('GET', '/api/pos/clientes', async ({ user, url }) => {
    algunoPos(user);
    const q = String(url.searchParams.get('q') || '').trim();
    const { rows } = await query(`SELECT c.*, COALESCE((SELECT SUM(monto) FROM pos_cc_movs m WHERE m.cliente_id = c.id), 0) AS saldo,
        (SELECT MAX(creado_en) FROM pos_cc_movs m WHERE m.cliente_id = c.id) AS ultimo_mov
      FROM pos_clientes c WHERE c.activo ${q ? "AND (c.nombre ILIKE $1 OR c.doc_nro ILIKE $1 OR c.telefono ILIKE $1)" : ''}
      ORDER BY ${url.searchParams.get('cc') ? 'saldo DESC,' : ''} c.nombre LIMIT 200`, q ? [`%${q}%`] : []);
    return rows.map((c) => ({ ...c, id: Number(c.id), saldo: n(c.saldo), limite: c.limite == null ? null : n(c.limite), cc_habilitada: si(c.cc_habilitada) }));
  });
  route('POST', '/api/pos/clientes', async ({ user, body }) => {
    permitirAlguno(user, 'posCuentas', 'posCobrar', 'posVender');
    const d = datosCliente(body);
    if ((d[7] || d[8] != null) && !user.permisos.includes('posCuentas')) fail(403, 'Solo quien maneja cuentas corrientes puede habilitarlas');
    const { rows } = await query('INSERT INTO pos_clientes (nombre, doc_tipo, doc_nro, condicion_iva, telefono, email, direccion, cc_habilitada, limite, notas) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *', d);
    return { ...rows[0], id: Number(rows[0].id) };
  });
  route('PUT', '/api/pos/clientes/:id', async ({ user, params, body }) => {
    permitir(user, 'posCuentas');
    if (body.activo !== undefined && !isTrue(body.activo)) {
      const s = await saldoCliente({ query }, toInt(params.id)); if (Math.abs(s) > 0.009) fail(409, `No se puede dar de baja: tiene saldo ${pesos(s)}`);
      await query('UPDATE pos_clientes SET activo = FALSE WHERE id = $1', [toInt(params.id)]); return { ok: true };
    }
    await query('UPDATE pos_clientes SET nombre=$2, doc_tipo=$3, doc_nro=$4, condicion_iva=$5, telefono=$6, email=$7, direccion=$8, cc_habilitada=$9, limite=$10, notas=$11 WHERE id=$1', [toInt(params.id), ...datosCliente(body)]);
    return { ok: true };
  });
  route('GET', '/api/pos/clientes/:id/cc', async ({ user, params }) => {
    permitirAlguno(user, 'posCuentas', 'posCobrar');
    const id = toInt(params.id);
    const { rows: c } = await query('SELECT * FROM pos_clientes WHERE id = $1', [id]); if (!c[0]) fail(404, 'Cliente inexistente');
    const { rows } = await query(`SELECT m.*, u.nombre AS usuario, s.nombre AS sucursal, v.numero AS venta_numero, md.nombre AS medio FROM pos_cc_movs m LEFT JOIN usuarios u ON u.id = m.creado_por
      LEFT JOIN sucursales s ON s.id = m.sucursal_id LEFT JOIN pos_ventas v ON v.id = m.venta_id LEFT JOIN pos_pagos p ON p.id = m.pago_id LEFT JOIN pos_medios md ON md.id = p.medio_id
      WHERE m.cliente_id = $1 ORDER BY m.creado_en, m.id`, [id]);
    let saldo = 0;
    const movs = rows.map((m) => { saldo = r2(saldo + n(m.monto)); return { ...m, id: Number(m.id), monto: n(m.monto), saldo }; });
    return { cliente: { ...c[0], id, limite: c[0].limite == null ? null : n(c[0].limite), cc_habilitada: si(c[0].cc_habilitada) }, saldo, movimientos: movs.reverse() };
  });
  route('POST', '/api/pos/clientes/:id/pago', async ({ user, params, body }) => {
    permitir(user, 'posCuentas');
    const id = toInt(params.id), monto = r2(n(body.monto)); if (!(monto > 0)) fail(400, 'Monto inválido');
    const suc = exigirSuc(user, body.sucursal_id);
    return tx(async (db) => {
      const { rows: c } = await db.query('SELECT * FROM pos_clientes WHERE id = $1 FOR UPDATE', [id]); if (!c[0]) fail(404, 'Cliente inexistente');
      const md = (await mediosActivos(db, suc)).get(toInt(body.medio_id)); const m = md ? [md] : []; if (!m[0] || m[0].tipo === 'CUENTA_CORRIENTE') fail(400, 'Elegí con qué paga');
      const turno = await turnoAbierto(db, suc, body.turno_id ? toInt(body.turno_id) : null);
      const { rows: p } = await db.query("INSERT INTO pos_pagos (sucursal_id, tipo, cliente_id, turno_id, medio_id, monto, referencia, creado_por) VALUES ($1,'COBRO_CC',$2,$3,$4,$5,$6,$7) RETURNING id",
        [suc, id, turno.id, m[0].id, monto, str(body.referencia, 80), user.id]);
      await db.query("INSERT INTO pos_cc_movs (cliente_id, sucursal_id, tipo, monto, pago_id, nota, creado_por) VALUES ($1,$2,'PAGO',$3,$4,$5,$6)", [id, suc, -monto, p[0].id, str(body.nota, 200) || `Pago en ${m[0].nombre}`, user.id]);
      bump(suc);
      return { ok: true, saldo: await saldoCliente(db, id) };
    });
  });
  route('POST', '/api/pos/clientes/:id/ajuste', async ({ user, params, body }) => {
    permitir(user, 'posCuentas');
    const monto = r2(n(body.monto)); if (!monto) fail(400, 'Monto inválido');
    const nota = str(body.nota, 200); if (!nota) fail(400, 'Escribí el motivo del ajuste');
    await query("INSERT INTO pos_cc_movs (cliente_id, tipo, monto, nota, creado_por) VALUES ($1,'AJUSTE',$2,$3,$4)", [toInt(params.id), monto, nota, user.id]);
    return { ok: true };
  });

  // =====================================================================
  // Historial, comprobantes y reportes
  // =====================================================================
  const rango = (url) => {
    const d = String(url.searchParams.get('desde') || ''), h = String(url.searchParams.get('hasta') || '');
    const ok = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x);
    const hoy = arca.fechaAR();
    // El día comercial va de 06:00 a 06:00 (la noche del sábado cuenta para el sábado)
    return [`${ok(d) ? d : hoy}T06:00:00-03:00`, new Date(new Date(`${ok(h) ? h : (ok(d) ? d : hoy)}T06:00:00-03:00`).getTime() + 24 * 3600e3).toISOString()];
  };
  route('GET', '/api/pos/ventas', async ({ user, url }) => {
    permitirAlguno(user, 'posReportes', 'posCobrar', 'posCaja');
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    const [desde, hasta] = rango(url);
    const est = url.searchParams.get('estado'), tipo = url.searchParams.get('tipo'), q = String(url.searchParams.get('q') || '').trim();
    const vals = [suc, desde, hasta]; let extra = '';
    if (['ABIERTA', 'CUENTA', 'CERRADA', 'ANULADA'].includes(est)) { vals.push(est); extra += ` AND v.estado = $${vals.length}`; }
    if (['SALON', 'MOSTRADOR', 'DELIVERY'].includes(tipo)) { vals.push(tipo); extra += ` AND v.tipo = $${vals.length}`; }
    if (q) { vals.push(q, `%${q}%`); extra += ` AND (v.numero::text = $${vals.length - 1} OR v.cliente_nombre ILIKE $${vals.length} OR m.nombre ILIKE $${vals.length} OR c.nombre ILIKE $${vals.length})`; }
    const { rows } = await query(`SELECT v.id, v.numero, v.tipo, v.estado, v.total, v.propina, v.comensales, v.abierta_en, v.cerrada_en, v.cliente_nombre, m.nombre AS mesa, u.nombre AS mozo, c.nombre AS cliente,
        (SELECT string_agg(DISTINCT md.nombre, ', ') FROM pos_pagos p JOIN pos_medios md ON md.id = p.medio_id WHERE p.venta_id = v.id AND NOT p.anulado AND p.monto > 0) AS medios,
        (SELECT string_agg(CASE cb.tipo_cbte WHEN 1 THEN 'FA' WHEN 6 THEN 'FB' WHEN 11 THEN 'FC' WHEN 3 THEN 'NCA' WHEN 8 THEN 'NCB' ELSE 'NCC' END || ' ' || LPAD(cb.pto_vta::text, 5, '0') || '-' || LPAD(cb.numero::text, 8, '0'), ', ')
           FROM pos_comprobantes cb WHERE cb.venta_id = v.id AND cb.estado = 'AUTORIZADO') AS comprobantes,
        EXISTS (SELECT 1 FROM pos_comprobantes cb WHERE cb.venta_id = v.id AND cb.estado = 'ERROR' AND NOT EXISTS (SELECT 1 FROM pos_comprobantes c2 WHERE c2.venta_id = v.id AND c2.estado = 'AUTORIZADO' AND c2.tipo_cbte = cb.tipo_cbte)) AS factura_error
      FROM pos_ventas v LEFT JOIN pos_mesas m ON m.id = v.mesa_id LEFT JOIN usuarios u ON u.id = v.mozo_id LEFT JOIN pos_clientes c ON c.id = v.cliente_id
      WHERE v.sucursal_id = $1 AND v.abierta_en >= $2 AND v.abierta_en < $3 ${extra} ORDER BY v.numero DESC LIMIT 1000`, vals);
    return rows.map((v) => ({ ...v, id: Number(v.id), total: n(v.total), propina: n(v.propina), factura_error: si(v.factura_error), comensales: v.comensales == null ? null : Number(v.comensales) }));
  });
  route('GET', '/api/pos/reportes', async ({ user, url }) => {
    permitir(user, 'posReportes');
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    const [desde, hasta] = rango(url);
    const base = "FROM pos_ventas v WHERE v.sucursal_id = $1 AND v.estado = 'CERRADA' AND v.cerrada_en >= $2 AND v.cerrada_en < $3";
    const P = [suc, desde, hasta];
    const [{ rows: tot }, { rows: tipos }, { rows: medios }, { rows: mozos }, { rows: prods }, { rows: horas }, { rows: anul }, { rows: cbtes }] = await Promise.all([
      query(`SELECT COUNT(*) AS ventas, COALESCE(SUM(total),0) AS total, COALESCE(SUM(descuento),0) AS descuentos, COALESCE(SUM(propina),0) AS propinas, COALESCE(SUM(comensales),0) AS comensales, COALESCE(SUM(envio),0) AS envios ${base}`, P),
      query(`SELECT tipo, COUNT(*) AS ventas, SUM(total) AS total ${base} GROUP BY tipo ORDER BY total DESC`, P),
      query(`SELECT md.nombre AS medio, SUM(p.monto - p.vuelto) AS total, COUNT(*) AS pagos FROM pos_pagos p JOIN pos_medios md ON md.id = p.medio_id JOIN pos_ventas v ON v.id = p.venta_id
        WHERE v.sucursal_id = $1 AND v.estado = 'CERRADA' AND v.cerrada_en >= $2 AND v.cerrada_en < $3 AND NOT p.anulado GROUP BY md.nombre ORDER BY total DESC`, P),
      query(`SELECT COALESCE(u.nombre, '—') AS mozo, COUNT(*) AS ventas, SUM(v.total) AS total, SUM(v.propina) AS propinas, SUM(v.comensales) AS comensales ${base.replace('FROM pos_ventas v', 'FROM pos_ventas v LEFT JOIN usuarios u ON u.id = v.mozo_id')} GROUP BY u.nombre ORDER BY total DESC`, P),
      query(`SELECT i.nombre, SUM(i.cantidad) AS cantidad, SUM(CASE WHEN i.cortesia THEN 0 ELSE i.cantidad * i.precio END) AS total, MIN(p.categoria) AS categoria
        FROM pos_venta_items i JOIN pos_ventas v ON v.id = i.venta_id LEFT JOIN productos p ON p.id = i.producto_id
        WHERE v.sucursal_id = $1 AND v.estado = 'CERRADA' AND v.cerrada_en >= $2 AND v.cerrada_en < $3 AND i.estado <> 'ANULADO' GROUP BY i.nombre ORDER BY total DESC LIMIT 200`, P),
      query(`SELECT EXTRACT(HOUR FROM v.cerrada_en AT TIME ZONE 'America/Argentina/Buenos_Aires')::int AS hora, COUNT(*) AS ventas, SUM(total) AS total ${base} GROUP BY 1 ORDER BY 1`, P),
      query(`SELECT COUNT(*) AS c, COALESCE(SUM(total),0) AS total FROM pos_ventas WHERE sucursal_id = $1 AND estado = 'ANULADA' AND abierta_en >= $2 AND abierta_en < $3`, P),
      query(`SELECT tipo_cbte, COUNT(*) AS c, SUM(total) AS total, SUM(neto) AS neto, SUM(iva) AS iva FROM pos_comprobantes WHERE sucursal_id = $1 AND estado = 'AUTORIZADO' AND creado_en >= $2 AND creado_en < $3 GROUP BY tipo_cbte ORDER BY tipo_cbte`, P)]);
    const N = (rows, ks) => rows.map((r) => { const o = { ...r }; for (const k of ks) o[k] = n(r[k]); return o; });
    return { desde, hasta, totales: N(tot, ['ventas', 'total', 'descuentos', 'propinas', 'comensales', 'envios'])[0], por_tipo: N(tipos, ['ventas', 'total']), por_medio: N(medios, ['total', 'pagos']),
      por_mozo: N(mozos, ['ventas', 'total', 'propinas', 'comensales']), productos: N(prods, ['cantidad', 'total']), por_hora: N(horas, ['ventas', 'total']), anuladas: N(anul, ['c', 'total'])[0],
      comprobantes: N(cbtes, ['c', 'total', 'neto', 'iva']).map((c) => ({ ...c, nombre: arca.TIPOS[c.tipo_cbte] })) };
  });
  route('GET', '/api/pos/comprobantes', async ({ user, url }) => {
    permitir(user, 'posReportes');
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    const [desde, hasta] = rango(url);
    const { rows } = await query('SELECT c.*, v.numero AS venta_numero FROM pos_comprobantes c LEFT JOIN pos_ventas v ON v.id = c.venta_id WHERE c.sucursal_id = $1 AND c.creado_en >= $2 AND c.creado_en < $3 ORDER BY c.id DESC', [suc, desde, hasta]);
    return rows.map(cbteOut);
  });
  route('GET', '/api/pos/mozos', async ({ user, url }) => {
    algunoPos(user);
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    const { rows } = await query(`SELECT u.id, u.nombre FROM usuarios u WHERE u.activo AND u.rol <> 'PROVEEDOR'
      AND (NOT EXISTS (SELECT 1 FROM usuario_sucursales us WHERE us.usuario_id = u.id) OR EXISTS (SELECT 1 FROM usuario_sucursales us WHERE us.usuario_id = u.id AND us.sucursal_id = $1)) ORDER BY u.nombre`, [suc]);
    return rows.map((u) => ({ id: Number(u.id), nombre: u.nombre }));
  });

  // =====================================================================
  // PEDIDO ONLINE DE CLIENTES (página pública /pedir)
  // =====================================================================
  const push = require('./push');
  const HOR = require('./carta_online');
  const onlineCfg = (c) => ({ activo: si(c.online_activo), abierto: si(c.online_abierto), delivery: si(c.online_delivery), retiro: si(c.online_retiro), mesa: si(c.online_mesa),
    envio: n(c.online_envio), minimo: n(c.online_minimo), demora: Number(c.online_demora) || 40, alias: c.online_alias || null, mensaje: c.online_mensaje || null, auto: si(c.online_auto),
    desde: c.online_desde ? String(c.online_desde).slice(0, 5) : null, hasta: c.online_hasta ? String(c.online_hasta).slice(0, 5) : null });
  // Toma pedidos ahora: la llave prendida y dentro del horario cargado
  const tomando = (o) => o.abierto && HOR.enFranja(HOR.ahora().min, o.desde, o.hasta);
  const PAGOS = { EFECTIVO: 'Efectivo', TARJETA: 'Tarjeta (débito o crédito)', TRANSFERENCIA: 'Transferencia', QR: 'QR / Mercado Pago' };
  const intentosIp = new Map();
  const ipDe = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().slice(0, 60);
  async function localPublico(l) {
    const suc = toInt(l); if (!(suc > 0)) fail(404, 'Local inexistente');
    const { rows } = await query('SELECT id, nombre, direccion FROM sucursales WHERE id = $1 AND activo', [suc]); if (!rows[0]) fail(404, 'Local inexistente');
    const c = await config({ query }, suc);
    if (!si(c.online_activo)) fail(404, `${rows[0].nombre} todavía no toma pedidos online`);
    return { suc, local: { id: suc, nombre: rows[0].nombre, direccion: rows[0].direccion }, cfg: c };
  }
  route('GET', '/api/online/locales', async () => {
    const { rows } = await query('SELECT s.id, s.nombre, s.direccion FROM sucursales s JOIN pos_config c ON c.sucursal_id = s.id WHERE s.activo AND c.online_activo ORDER BY s.id');
    return rows.map((r) => ({ id: Number(r.id), nombre: r.nombre, direccion: r.direccion }));
  }, { auth: false });
  // Carta pública para la página web (la carta del salón, sin pedir)
  route('GET', '/api/web/carta', async ({ url }) => {
    const suc = toInt(url.searchParams.get('l'));
    const { rows } = await query('SELECT s.id, s.nombre, w.visible, w.carta_publica FROM sucursales s LEFT JOIN web_locales w ON w.sucursal_id = s.id WHERE s.id = $1 AND s.activo', [suc]);
    const r = rows[0];
    if (!r || r.visible === false || r.visible === 'f' || r.carta_publica === false || r.carta_publica === 'f') fail(404, 'Carta no disponible');
    const cat = await leerCatalogo(suc, { canal: 'SALON' });
    return { local: r.nombre, carta: cat.carta ? cat.carta.nombre : null, categorias: [...new Set(cat.categorias.map((c) => hojaCat(c.nombre)))], productos: cat.productos.map((p) => ({ nombre: p.nombre, descripcion: p.descripcion, categoria: hojaCat(p.categoria), precio: p.precio })) };
  }, { auth: false });
  route('GET', '/api/online/carta', async ({ url }) => {
    const { suc, local, cfg } = await localPublico(url.searchParams.get('l'));
    let mesa = null;
    if (url.searchParams.get('m')) { const { rows } = await query('SELECT id, nombre, sector, forma FROM pos_mesas WHERE id = $1 AND sucursal_id = $2 AND activa', [toInt(url.searchParams.get('m')), suc]); if (rows[0]) mesa = { id: Number(rows[0].id), nombre: rows[0].nombre, sector: rows[0].sector, banqueta: rows[0].forma === 'BANQ' }; }
    const o = onlineCfg(cfg); delete o.auto; o.abierto = tomando(o);
    const cat = await leerCatalogo(suc, { canal: mesa ? 'SALON' : 'ONLINE' }), a = HOR.ahora(); // en la mesa va la carta completa del salón
    o.turnos = mesa || !o.abierto ? [] : HOR.turnos(o, a);
    o.alcohol = { hasta: HOR.hhmm(HOR.alcoholHasta(a.mes)), ahora: !!mesa || HOR.alcoholOk((a.min + o.demora) % 1440, a.mes) };
    const destacados = mesa ? [] : await destacadosDe(suc, new Set(cat.productos.map((p) => p.id)));
    return { local, opciones: o, pagos: PAGOS, mesa, destacados, categorias: cat.categorias.map((c) => ({ ...c, nombre: hojaCat(c.nombre) })).filter((c, i, l) => l.findIndex((x) => x.nombre === c.nombre) === i), productos: cat.productos.map(({ codigo_barras, iva, estacion, categoria_real, ...p }) => ({ ...p, categoria: hojaCat(p.categoria), ...(!mesa && HOR.esAlcohol({ ...p, categoria_real }) ? { alcohol: true } : {}) })) };
  }, { auth: false });
  // Lo que más se vendió en los últimos 60 días (si todavía hay pocas ventas, lo elegido al armar la carta)
  async function destacadosDe(suc, enCarta) {
    const { rows } = await query(`SELECT i.producto_id AS id, SUM(i.cantidad) AS c FROM pos_venta_items i JOIN pos_ventas v ON v.id = i.venta_id
      WHERE v.sucursal_id = $1 AND v.estado = 'CERRADA' AND i.estado <> 'ANULADO' AND i.creado_en > now() - interval '60 days' AND i.estacion = 'COCINA' GROUP BY 1 ORDER BY 2 DESC LIMIT 60`, [suc]);
    const l = rows.filter((r) => enCarta.has(Number(r.id)));
    if (l.reduce((a, r) => a + n(r.c), 0) >= 50) return l.slice(0, 2).map((r) => Number(r.id));
    const { rows: g } = await query("SELECT valor FROM app_config WHERE clave = 'online_destacados'");
    try { return ((JSON.parse(g[0].valor) || {})[suc] || []).filter((x) => enCarta.has(x)); } catch (_) { return []; }
  }

  async function avisarPersonal(suc, titulo, cuerpo, tag) {
    try {
      const { rows } = await query(`SELECT u.id FROM usuarios u LEFT JOIN roles r ON r.codigo = u.rol WHERE u.activo AND (u.rol = 'ADMIN' OR (',' || COALESCE(r.permisos, '') || ',') LIKE '%,posVender,%')
        AND (NOT EXISTS (SELECT 1 FROM usuario_sucursales us WHERE us.usuario_id = u.id) OR EXISTS (SELECT 1 FROM usuario_sucursales us WHERE us.usuario_id = u.id AND us.sucursal_id = $1))`, [suc]);
      if (rows.length) await push.enviarAUsuarios(rows.map((r) => Number(r.id)), { title: titulo, body: cuerpo, url: '/#/online', tag });
    } catch (e) { console.error('Aviso de pedido online:', e.message); }
  }

  // Valida un pedido de un local (precios del servidor, opciones, mínimo) sin guardarlo
  async function prepararPedido(l, body, items0, { pagaCon0 } = {}) {
    const { suc, local, cfg } = await localPublico(l);
    const o = onlineCfg(cfg);
    const tipo = ['DELIVERY', 'RETIRO', 'MESA'].includes(body.tipo) ? body.tipo : fail(400, 'Elegí cómo querés tu pedido');
    if (tipo === 'MESA' ? !o.mesa : (!o[tipo === 'DELIVERY' ? 'delivery' : 'retiro'])) fail(400, `${local.nombre} no ofrece ${tipo === 'DELIVERY' ? 'delivery' : tipo === 'RETIRO' ? 'retiro en el local' : 'pedidos desde la mesa'}`);
    if (tipo !== 'MESA' && !tomando(o)) fail(409, `${local.nombre} no está tomando pedidos en este momento${o.desde && o.hasta ? ` (de ${o.desde} a ${o.hasta})` : ''}`);
    const para = tipo !== 'MESA' && body.para ? String(body.para).slice(0, 5) : null;
    if (para && !HOR.turnos(o).includes(para)) fail(409, 'Ese horario ya no está disponible: elegí otro');
    let mesa = null;
    if (tipo === 'MESA') { const { rows } = await query('SELECT id, nombre FROM pos_mesas WHERE id = $1 AND sucursal_id = $2 AND activa', [toInt(body.mesa_id), suc]); if (!rows[0]) fail(400, 'No encontramos tu mesa: escaneá de nuevo el QR'); mesa = rows[0]; }
    const nombre = str(body.nombre, 80); if (!nombre || nombre.length < 2) fail(400, 'Poné tu nombre');
    const tel = String(body.telefono || '').replace(/[^\d+]/g, '');
    if (tipo !== 'MESA' && tel.replace(/\D/g, '').length < 8) fail(400, 'Poné un teléfono de contacto');
    const direccion = str(body.direccion, 200); if (tipo === 'DELIVERY' && (!direccion || direccion.length < 5)) fail(400, 'Poné la dirección de entrega');
    const pago = tipo === 'MESA' ? 'EFECTIVO' : (PAGOS[body.pago] ? body.pago : 'EFECTIVO');
    const cat = await leerCatalogo(suc, { canal: tipo === 'MESA' ? 'SALON' : 'ONLINE' }), porId = new Map(cat.productos.map((p) => [p.id, p]));
    const lineas = (Array.isArray(items0) ? items0 : []).slice(0, 40);
    if (!lineas.length) fail(400, `Tu pedido a ${local.nombre} está vacío`);
    const items = [], a = HOR.ahora(), entrega = para ? HOR.min(para) : (a.min + o.demora) % 1440;
    for (const it of lineas) {
      const p = porId.get(toInt(it.id)); if (!p) fail(409, `Un producto de ${local.nombre} ya no está disponible: actualizá la carta`);
      if (tipo !== 'MESA' && HOR.esAlcohol(p) && !HOR.alcoholOk(entrega, a.mes)) fail(409, `Las bebidas con alcohol se entregan hasta las ${HOR.hhmm(HOR.alcoholHasta(a.mes))}: sacá ${p.nombre} para seguir`);
      const c = toInt(it.cantidad); if (!(c >= 1 && c <= 30)) fail(400, 'Cantidad inválida');
      items.push({ producto_id: p.id, nombre: p.nombre, cantidad: c, precio: p.precio, nota: str(it.nota, 180) });
    }
    const subtotal = r2(items.reduce((a, x) => a + x.cantidad * x.precio, 0));
    if (tipo !== 'MESA' && o.minimo && subtotal < o.minimo) fail(400, `El pedido mínimo en ${local.nombre} es ${pesos(o.minimo)}`);
    const envio = tipo === 'DELIVERY' ? o.envio : 0;
    const pagaCon = pago === 'EFECTIVO' && n(pagaCon0) > 0 ? r2(n(pagaCon0)) : null;
    return { suc, local, o, tipo, mesa, nombre, tel, direccion: tipo === 'DELIVERY' ? direccion : null, nota: str(body.nota, 300), para, pago, pagaCon, items, subtotal, envio, total: r2(subtotal + envio) };
  }
  async function guardarPedido(db, x, ip, grupo = null) {
    const token = crypto.randomBytes(16).toString('hex');
    const { rows } = await db.query(`INSERT INTO pos_pedidos_online (sucursal_id, token, tipo, mesa_id, nombre, telefono, direccion, nota, pago, paga_con, items, subtotal, envio, total, ip, grupo, para)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id`,
    [x.suc, token, x.tipo, x.mesa && x.mesa.id, x.nombre, x.tel || null, x.direccion, x.nota, x.pago, x.pagaCon, JSON.stringify(x.items), x.subtotal, x.envio, x.total, ip, grupo, x.para || null]);
    return { id: Number(rows[0].id), token };
  }
  function limiteIp(req) {
    const ip = ipDe(req), ahora = Date.now();
    const prev = (intentosIp.get(ip) || []).filter((t) => ahora - t < 15 * 60e3);
    if (prev.length >= 6) fail(429, 'Hiciste muchos pedidos seguidos: esperá unos minutos o llamá al local');
    return { ip, registrar: () => { prev.push(ahora); intentosIp.set(ip, prev); } };
  }
  async function despuesDeGuardar(x, id, extra = '') {
    bump(x.suc);
    if (x.tipo === 'MESA' && x.o.auto) { try { await aceptarPedido(id, null, { enviar: true }); } catch (e) { console.error('Auto-aceptar pedido de mesa:', e.message); } }
    avisarPersonal(x.suc, x.tipo === 'MESA' ? `🛎️ Pedido desde la mesa ${x.mesa.nombre}` : `🛎️ Pedido online · ${x.tipo === 'DELIVERY' ? 'delivery' : 'para retirar'}${extra}`, `${x.para ? `Para las ${x.para} · ` : ''}${x.nombre} · ${x.items.reduce((a, i) => a + i.cantidad, 0)} productos · ${pesos(x.total)}`, `pos-online-${id}`);
  }
  // Pedido a un local (también el de la mesa)
  route('POST', '/api/online/pedido', async ({ req, body }) => {
    const lim = limiteIp(req);
    const x = await prepararPedido(body.l, body, body.items, { pagaCon0: body.paga_con });
    const r = await guardarPedido({ query }, x, lim.ip);
    lim.registrar();
    await despuesDeGuardar(x, r.id);
    return { token: r.token };
  }, { auth: false });
  // Pedido a varios locales a la vez: se valida todo y se crea un pedido por local (cada uno le llega a su local)
  route('POST', '/api/online/pedidos', async ({ req, body }) => {
    const lim = limiteIp(req);
    const partes = (Array.isArray(body.pedidos) ? body.pedidos : []).filter((p) => p && Array.isArray(p.items) && p.items.length).slice(0, 5);
    if (!partes.length) fail(400, 'Tu pedido está vacío');
    if (new Set(partes.map((p) => toInt(p.l))).size !== partes.length) fail(400, 'Hay un local repetido en el pedido');
    if (body.tipo === 'MESA') fail(400, 'Los pedidos desde la mesa son de un solo local');
    const preparados = [];
    for (const p of partes) preparados.push(await prepararPedido(p.l, body, p.items, { pagaCon0: p.paga_con }));
    const grupo = preparados.length > 1 ? crypto.randomBytes(12).toString('hex') : null;
    const creados = await tx(async (db) => { const out = []; for (const x of preparados) out.push({ ...(await guardarPedido(db, x, lim.ip, grupo)), x }); return out; });
    lim.registrar();
    for (const c of creados) await despuesDeGuardar(c.x, c.id, grupo ? ' (combinado con otro local)' : '');
    return { grupo, pedidos: creados.map((c) => ({ token: c.token, local: c.x.local.nombre, total: c.x.total })) };
  }, { auth: false });

  async function estadoParaCliente(p) {
    if (p.estado === 'NUEVO') return { codigo: 'ESPERA', paso: 1, texto: 'Esperando que el local confirme tu pedido' };
    if (p.estado === 'RECHAZADO') return { codigo: 'RECHAZADO', paso: 0, texto: `El local no pudo tomar tu pedido${p.motivo ? `: ${p.motivo}` : ''}` };
    if (p.estado === 'CANCELADO') return { codigo: 'CANCELADO', paso: 0, texto: 'Cancelaste el pedido' };
    const { rows: vs } = await query('SELECT estado, delivery_estado, tipo FROM pos_ventas WHERE id = $1', [p.venta_id]); const v = vs[0];
    if (!v || v.estado === 'ANULADA') return { codigo: 'CANCELADO', paso: 0, texto: 'El pedido fue cancelado por el local' };
    if (p.tipo === 'DELIVERY' && v.delivery_estado === 'ENTREGADO') return { codigo: 'ENTREGADO', paso: 5, texto: '¡Entregado! Que lo disfrutes 🍕' };
    if (p.tipo === 'DELIVERY' && v.delivery_estado === 'EN_CAMINO') return { codigo: 'EN_CAMINO', paso: 4, texto: 'Tu pedido está en camino 🛵' };
    const { rows: its } = await query("SELECT estado FROM pos_venta_items WHERE venta_id = $1 AND estado <> 'ANULADO' AND estacion <> 'NINGUNA' AND creado_en >= $2", [p.venta_id, p.atendido_en || p.creado_en]);
    if (p.tipo === 'RETIRO' && v.estado === 'CERRADA' && (!its.length || its.every((i) => ['LISTO', 'ENTREGADO'].includes(i.estado)))) return { codigo: 'ENTREGADO', paso: 5, texto: '¡Retirado! Gracias 🍕' };
    if (its.length && its.every((i) => ['LISTO', 'ENTREGADO'].includes(i.estado))) return { codigo: 'LISTO', paso: 4, texto: p.tipo === 'RETIRO' ? '¡Listo! Ya podés pasar a retirarlo' : p.tipo === 'MESA' ? '¡Listo! Ya te lo llevan a la mesa' : 'Listo: sale en un ratito' };
    if (its.some((i) => i.estado === 'ENVIADO')) return { codigo: 'PREPARANDO', paso: 3, texto: 'Estamos preparando tu pedido 👨‍🍳' };
    return { codigo: 'CONFIRMADO', paso: 2, texto: 'Pedido confirmado' };
  }
  const pedidoOut = (p) => ({ id: Number(p.id), tipo: p.tipo, mesa: p.mesa || null, nombre: p.nombre, telefono: p.telefono, direccion: p.direccion, nota: p.nota, pago: p.pago, pago_txt: PAGOS[p.pago] || p.pago,
    paga_con: p.paga_con == null ? null : n(p.paga_con), items: typeof p.items === 'string' ? JSON.parse(p.items) : p.items, subtotal: n(p.subtotal), envio: n(p.envio), total: n(p.total),
    para: p.para || null, estado: p.estado, motivo: p.motivo, demora: p.demora == null ? null : Number(p.demora), venta_id: p.venta_id && Number(p.venta_id), creado_en: p.creado_en, atendido_en: p.atendido_en });
  route('GET', '/api/online/pedido/:token', async ({ params }) => {
    const { rows } = await query('SELECT o.*, m.nombre AS mesa, s.nombre AS local, c.online_alias FROM pos_pedidos_online o JOIN sucursales s ON s.id = o.sucursal_id LEFT JOIN pos_mesas m ON m.id = o.mesa_id LEFT JOIN pos_config c ON c.sucursal_id = o.sucursal_id WHERE o.token = $1', [String(params.token).slice(0, 40)]);
    if (!rows[0]) fail(404, 'Pedido inexistente');
    const p = rows[0];
    const { telefono, ...out } = pedidoOut(p);
    return { ...out, local: p.local, sucursal_id: Number(p.sucursal_id), alias: p.pago === 'TRANSFERENCIA' ? p.online_alias : null, seguimiento: await estadoParaCliente(p) };
  }, { auth: false });
  route('GET', '/api/online/grupo/:grupo', async ({ params }) => {
    const { rows } = await query('SELECT o.*, m.nombre AS mesa, s.nombre AS local, c.online_alias FROM pos_pedidos_online o JOIN sucursales s ON s.id = o.sucursal_id LEFT JOIN pos_mesas m ON m.id = o.mesa_id LEFT JOIN pos_config c ON c.sucursal_id = o.sucursal_id WHERE o.grupo = $1 ORDER BY o.sucursal_id', [String(params.grupo).slice(0, 40)]);
    if (!rows.length) fail(404, 'Pedido inexistente');
    const out = [];
    for (const p of rows) { const { telefono, ...x } = pedidoOut(p); out.push({ ...x, token: p.token, local: p.local, sucursal_id: Number(p.sucursal_id), alias: p.pago === 'TRANSFERENCIA' ? p.online_alias : null, seguimiento: await estadoParaCliente(p) }); }
    return out;
  }, { auth: false });
  route('POST', '/api/online/pedido/:token/cancelar', async ({ params }) => {
    const { rows } = await query("UPDATE pos_pedidos_online SET estado = 'CANCELADO', atendido_en = now() WHERE token = $1 AND estado = 'NUEVO' RETURNING sucursal_id", [String(params.token).slice(0, 40)]);
    if (!rows[0]) fail(409, 'El local ya confirmó tu pedido: para cancelarlo llamá al local');
    bump(rows[0].sucursal_id); return { ok: true };
  }, { auth: false });

  // ---- Para el agente de WhatsApp: carta, opciones y pedido con las mismas reglas que la web ----
  module.exports.agente = {
    async carta(suc) { const cat = await leerCatalogo(suc, { canal: 'ONLINE' }); return cat.productos.map((p) => ({ id: p.id, nombre: p.nombre, categoria: p.categoria, descripcion: p.descripcion, precio: p.precio })); },
    async opciones(suc) { const c = await config({ query }, suc); const o = onlineCfg(c); return { activo: si(c.online_activo), ...o, abierto: tomando(o), pagos: PAGOS }; },
    async pedir(body) {
      const x = await prepararPedido(body.l, body, body.items, { pagaCon0: body.paga_con });
      const r = await guardarPedido({ query }, x, 'WHATSAPP');
      await despuesDeGuardar(x, r.id, ' por WhatsApp');
      return { id: r.id, token: r.token, local: x.local.nombre, tipo: x.tipo, items: x.items, subtotal: x.subtotal, envio: x.envio, total: x.total, pago: PAGOS[x.pago] || x.pago };
    },
    async delCliente(tel) {
      const { rows } = await query("SELECT o.*, s.nombre AS local FROM pos_pedidos_online o JOIN sucursales s ON s.id = o.sucursal_id WHERE o.telefono = $1 AND o.creado_en > now() - interval '2 days' ORDER BY o.creado_en DESC LIMIT 5", [tel]);
      const out = []; for (const p of rows) out.push({ id: Number(p.id), local: p.local, total: n(p.total), creado_en: p.creado_en, estado: (await estadoParaCliente(p)).texto }); return out;
    },
    async datos(id) { const { rows } = await query('SELECT o.*, s.nombre AS local FROM pos_pedidos_online o JOIN sucursales s ON s.id = o.sucursal_id WHERE o.id = $1', [id]); return rows[0] || null; },
  };

  // ---- Bandeja del local ----
  async function aceptarPedido(id, user, { demora = null, enviar = true } = {}) {
    return tx(async (db) => {
      const { rows } = await db.query('SELECT * FROM pos_pedidos_online WHERE id = $1 FOR UPDATE', [id]); const p = rows[0];
      if (!p) fail(404, 'Pedido inexistente'); if (user) exigirSuc(user, p.sucursal_id);
      if (p.estado !== 'NUEVO') fail(409, p.estado === 'CANCELADO' ? 'El cliente canceló el pedido' : 'El pedido ya fue atendido');
      const suc = Number(p.sucursal_id), uid = user ? user.id : null;
      await exigirCaja(db, suc);
      const items = typeof p.items === 'string' ? JSON.parse(p.items) : p.items;
      const pagoTxt = `Online · paga ${PAGOS[p.pago] || p.pago}${p.paga_con ? ` (con ${pesos(p.paga_con)})` : ''}`;
      let ventaId = null;
      if (p.tipo === 'MESA') { const { rows: oc } = await db.query("SELECT id FROM pos_ventas WHERE mesa_id = $1 AND estado IN ('ABIERTA','CUENTA') FOR UPDATE", [p.mesa_id]); if (oc[0]) ventaId = Number(oc[0].id); }
      if (!ventaId) {
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`pos_venta_${suc}`]);
        const { rows: nx } = await db.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM pos_ventas WHERE sucursal_id = $1', [suc]);
        const tipoV = p.tipo === 'MESA' ? 'SALON' : p.tipo === 'DELIVERY' ? 'DELIVERY' : 'MOSTRADOR';
        const { rows: nv } = await db.query(`INSERT INTO pos_ventas (sucursal_id, numero, tipo, mesa_id, mozo_id, comensales, cliente_nombre, telefono, direccion, delivery_estado, envio, nota, abierta_por)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [suc, Number(nx[0].n), tipoV, p.tipo === 'MESA' ? p.mesa_id : null, uid, p.tipo === 'MESA' ? 1 : null, p.nombre, p.telefono, p.direccion, tipoV === 'DELIVERY' ? 'PENDIENTE' : null, n(p.envio),
          [p.para ? `PARA LAS ${p.para}` : null, p.tipo === 'MESA' ? null : pagoTxt, p.nota].filter(Boolean).join(' · ') || null, uid]);
        ventaId = Number(nv[0].id);
      } else if (p.nota) await db.query("UPDATE pos_ventas SET nota = CONCAT_WS(' · ', NULLIF(nota, ''), $2::text) WHERE id = $1", [ventaId, `Online: ${p.nota}`]);
      for (const it of items) {
        const { rows: pr } = await db.query(`SELECT ${IVA_SQL} AS iva, ${EST_SQL} AS estacion FROM productos p ${JOIN_SUC(2)} WHERE p.id = $1`, [it.producto_id, suc]);
        await db.query('INSERT INTO pos_venta_items (venta_id, producto_id, nombre, cantidad, precio, iva, nota, estacion, cargado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [ventaId, it.producto_id, it.nombre, it.cantidad, it.precio, pr[0] ? n(pr[0].iva) : 21, it.nota ? `${it.nota} (online)` : (p.tipo === 'MESA' ? 'pedido desde la mesa' : null), pr[0] ? pr[0].estacion : 'COCINA', uid]);
      }
      await db.query("UPDATE pos_ventas SET estado = 'ABIERTA', cuenta_en = NULL WHERE id = $1 AND estado = 'CUENTA'", [ventaId]);
      await recalcular(db, ventaId);
      if (enviar) await enviarPendientes(db, await leerVenta(db, ventaId));
      await db.query("UPDATE pos_pedidos_online SET estado = 'ACEPTADO', venta_id = $2, demora = $3, atendido_en = now(), atendido_por = $4 WHERE id = $1", [id, ventaId, demora, uid]);
      bump(suc);
      return { venta_id: ventaId };
    });
  }
  route('GET', '/api/pos/online', async ({ user, url }) => {
    algunoPos(user);
    const suc = exigirSuc(user, url.searchParams.get('suc'));
    const { rows } = await query(`SELECT o.*, m.nombre AS mesa, u.nombre AS atendio FROM pos_pedidos_online o LEFT JOIN pos_mesas m ON m.id = o.mesa_id LEFT JOIN usuarios u ON u.id = o.atendido_por
      WHERE o.sucursal_id = $1 AND (o.estado = 'NUEVO' OR o.creado_en > now() - interval '18 hours') ORDER BY o.id DESC LIMIT 150`, [suc]);
    const grupos = rows.filter((p) => p.grupo).map((p) => p.grupo);
    const { rows: otros } = grupos.length ? await query(`SELECT o.grupo, o.id, o.estado, o.total, s.nombre AS local FROM pos_pedidos_online o JOIN sucursales s ON s.id = o.sucursal_id WHERE o.grupo = ANY($1::text[]) AND o.sucursal_id <> $2`, [`{${[...new Set(grupos)].join(',')}}`, suc]) : { rows: [] };
    const out = [];
    for (const p of rows) out.push({ ...pedidoOut(p), atendio: p.atendio, token: p.token, seguimiento: p.estado === 'ACEPTADO' ? await estadoParaCliente(p) : null,
      combinado: p.grupo ? otros.filter((x) => x.grupo === p.grupo).map((x) => ({ id: Number(x.id), local: x.local, estado: x.estado, total: n(x.total) })) : [] });
    return { v: version.get(suc) || 0, config: onlineCfg(await config({ query }, suc)), pedidos: out };
  });
  route('POST', '/api/pos/online/:id/aceptar', async ({ user, params, body }) => {
    permitir(user, 'posVender');
    const demora = body.demora == null || body.demora === '' ? null : Math.max(5, Math.min(240, toInt(body.demora) || 30));
    const out = await aceptarPedido(toInt(params.id), user, { demora, enviar: body.enviar === undefined ? true : isTrue(body.enviar) });
    const wa = require('./wa_agente'); if (wa.avisoPedido) wa.avisoPedido(toInt(params.id)).catch((e) => console.error('WhatsApp aviso de pedido:', e.message));
    return out;
  });
  route('POST', '/api/pos/online/:id/rechazar', async ({ user, params, body }) => {
    permitir(user, 'posVender');
    const motivo = str(body.motivo, 200) || 'No podemos tomarlo ahora';
    const { rows } = await query("UPDATE pos_pedidos_online SET estado = 'RECHAZADO', motivo = $2, atendido_en = now(), atendido_por = $3 WHERE id = $1 AND estado = 'NUEVO' RETURNING sucursal_id", [toInt(params.id), motivo, user.id]);
    if (!rows[0]) fail(409, 'El pedido ya fue atendido o cancelado');
    exigirSuc(user, rows[0].sucursal_id); bump(rows[0].sucursal_id);
    const wa = require('./wa_agente'); if (wa.avisoPedido) wa.avisoPedido(toInt(params.id)).catch((e) => console.error('WhatsApp aviso de pedido:', e.message));
    return { ok: true };
  });
  route('PUT', '/api/pos/online/config/:suc', async ({ user, params, body }) => {
    const suc = exigirSuc(user, params.suc);
    await config({ query }, suc);
    // Abrir / cerrar la toma de pedidos lo puede hacer cualquiera que venda; el resto, configuración
    if (Object.keys(body).every((k) => k === 'abierto')) { permitir(user, 'posVender'); await query('UPDATE pos_config SET online_abierto = $2 WHERE sucursal_id = $1', [suc, isTrue(body.abierto)]); bump(suc); return { ok: true }; }
    permitir(user, 'posConfig');
    const c = { ...onlineCfg(await config({ query }, suc)), ...body }, hor = (v) => (HOR.min(v) == null ? null : HOR.hhmm(HOR.min(v)));
    if (!hor(c.desde) !== !hor(c.hasta)) fail(400, 'Poné el horario completo (desde y hasta) o dejalo vacío');
    await query(`UPDATE pos_config SET online_activo=$2, online_abierto=$3, online_delivery=$4, online_retiro=$5, online_mesa=$6, online_envio=$7, online_minimo=$8, online_demora=$9, online_alias=$10, online_mensaje=$11, online_auto=$12, online_desde=$13, online_hasta=$14 WHERE sucursal_id=$1`,
      [suc, isTrue(c.activo), isTrue(c.abierto), isTrue(c.delivery), isTrue(c.retiro), isTrue(c.mesa), Math.max(0, r2(n(c.envio))), Math.max(0, r2(n(c.minimo))), Math.max(5, Math.min(240, toInt(c.demora) || 40)), str(c.alias, 80), str(c.mensaje, 300), isTrue(c.auto), hor(c.desde), hor(c.hasta)]);
    bump(suc); return { ok: true };
  });
};
module.exports.Ticket = Ticket;
