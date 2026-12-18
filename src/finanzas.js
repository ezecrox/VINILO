// Bancos y billeteras: cuentas (bancos, Mercado Pago, efectivo), movimientos importados del extracto del banco o
// sincronizados con la API de Mercado Pago, categorías, reglas para clasificar solas, local de cada movimiento y resumen.
const crypto = require('crypto');
const TZ = 'America/Argentina/Buenos_Aires';
const MP_API = () => (process.env.MP_API_URL || 'https://api.mercadopago.com').replace(/\/$/, '');
const MP_TOKENS = { MP_ACCESS_TOKEN: 'Mercado Pago · Galpón', MP_ACCESS_TOKEN_BAR: 'Mercado Pago · Bar' };
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const iso = (d) => (d instanceof Date ? new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10) : String(d).slice(0, 10));
const diaAR = (s) => iso(new Date(s));
const js = (v, d) => { if (v == null) return d; if (typeof v === 'string') { try { return JSON.parse(v); } catch (_) { return d; } } return v; };
const isT = (v) => v === true || v === 't';

module.exports = function registrarFinanzas({ route, query, fail, permitir, toInt, fechaOk }) {
  // ----- reglas -----
  async function reglas() {
    const { rows } = await query('SELECT * FROM fin_reglas ORDER BY orden, id');
    return rows.map((r) => ({ id: Number(r.id), texto: String(r.texto).toLowerCase(), cuenta_id: r.cuenta_id == null ? null : Number(r.cuenta_id), signo: Number(r.signo), categoria_id: r.categoria_id == null ? null : Number(r.categoria_id), sucursal_id: r.sucursal_id == null ? null : Number(r.sucursal_id) }));
  }
  const coincide = (rg, m) => {
    if (rg.cuenta_id && rg.cuenta_id !== Number(m.cuenta_id)) return false;
    if (rg.signo && Math.sign(Number(m.importe)) !== rg.signo) return false;
    const t = `${m.descripcion || ''} ${m.contraparte || ''} ${m.referencia || ''}`.toLowerCase();
    return t.includes(rg.texto);
  };
  const aplicarReglas = (rgs, m) => { const rg = rgs.find((x) => coincide(x, m)); if (!rg) return null; return { categoria_id: rg.categoria_id, sucursal_id: rg.sucursal_id }; };
  async function catPorNombre() { const { rows } = await query('SELECT id, nombre FROM fin_categorias'); return new Map(rows.map((r) => [r.nombre, Number(r.id)])); }

  async function insertar(cuenta, m, rgs, extra = {}) {
    let cat = m.categoria_id || null, suc = m.sucursal_id || cuenta.sucursal_id || null, clas = 'NO';
    const rr = aplicarReglas(rgs, { ...m, cuenta_id: cuenta.id });
    if (rr) { if (rr.categoria_id) cat = rr.categoria_id; if (rr.sucursal_id) suc = rr.sucursal_id; clas = 'REGLA'; }
    const { rows } = await query(`INSERT INTO fin_movimientos (cuenta_id, fecha, descripcion, referencia, importe, saldo, categoria_id, sucursal_id, contraparte, origen, externo_id, importacion_id, datos, clasificado, creado_por)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT (cuenta_id, externo_id) DO NOTHING RETURNING id`,
    [cuenta.id, m.fecha, String(m.descripcion || '').slice(0, 300), m.referencia ? String(m.referencia).slice(0, 120) : null, r2(m.importe), m.saldo == null || m.saldo === '' ? null : r2(m.saldo),
      cat, suc, m.contraparte ? String(m.contraparte).slice(0, 160) : null, extra.origen || 'ARCHIVO', m.externo_id, extra.importacion_id || null, m.datos ? JSON.stringify(m.datos) : null, cat ? clas : 'NO', extra.usuario || null]);
    return rows.length > 0;
  }

  async function cuentaDe(id) {
    const { rows } = await query('SELECT * FROM fin_cuentas WHERE id = $1', [id]);
    if (!rows.length) fail(404, 'Cuenta inexistente');
    const c = rows[0]; return { ...c, id: Number(c.id), sucursal_id: c.sucursal_id == null ? null : Number(c.sucursal_id), mp_tiendas: js(c.mp_tiendas, {}), formato: js(c.formato, null) };
  }

  // ----- Mercado Pago -----
  async function sincronizarMP(cuenta, dias) {
    const token = process.env[cuenta.mp_token || ''];
    if (!token) throw new Error('Falta el token de Mercado Pago (cargalo en Integraciones y claves)');
    const cats = await catPorNombre(), rgs = await reglas();
    const fin = new Date(), ini = new Date(Date.now() - dias * 86400e3);
    let offset = 0, nuevos = 0, leidos = 0;
    const sucDe = (p) => { const s = p.store_id != null ? cuenta.mp_tiendas[String(p.store_id)] : null; return s ? Number(s) : cuenta.sucursal_id; };
    for (let vuelta = 0; vuelta < 100; vuelta++) {
      const u = new URL(`${MP_API()}/v1/payments/search`);
      Object.entries({ sort: 'date_created', criteria: 'desc', range: 'date_created', begin_date: ini.toISOString(), end_date: fin.toISOString(), limit: 100, offset }).forEach(([k, v]) => u.searchParams.set(k, v));
      const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(`Mercado Pago respondió HTTP ${r.status}${j && j.message ? ': ' + j.message : ''}`);
      const res = (j && j.results) || [];
      for (const p of res) {
        leidos++;
        if (!p.date_approved || !['approved', 'refunded', 'charged_back', 'in_mediation', 'partially_refunded'].includes(p.status)) continue;
        const transf = p.operation_type === 'money_transfer' || p.operation_type === 'account_fund';
        const payer = p.payer || {};
        const quien = [payer.first_name, payer.last_name].filter(Boolean).join(' ') || payer.email || (payer.identification && payer.identification.number) || '';
        const base = { fecha: diaAR(p.date_approved), referencia: p.external_reference || String(p.id), contraparte: quien, sucursal_id: sucDe(p),
          datos: { mp_id: p.id, store_id: p.store_id || null, pos_id: p.pos_id || null, medio: p.payment_method_id || null, tipo: p.payment_type_id || null, operacion: p.operation_type || null } };
        if (await insertar(cuenta, { ...base, externo_id: `pay:${p.id}`, importe: Number(p.transaction_amount) || 0,
          descripcion: `${transf ? 'Transferencia recibida' : 'Cobro'}${p.payment_method_id ? ' · ' + p.payment_method_id : ''}${p.description ? ' · ' + p.description : ''}`,
          categoria_id: cats.get(transf ? 'Transferencias recibidas' : 'Cobros Mercado Pago') }, rgs, { origen: 'MP' })) nuevos++;
        const fee = (p.fee_details || []).filter((f) => !f.fee_payer || f.fee_payer === 'collector').reduce((t, f) => t + (Number(f.amount) || 0), 0);
        if (fee > 0 && await insertar(cuenta, { ...base, externo_id: `fee:${p.id}`, importe: -fee, descripcion: `Comisión Mercado Pago · cobro ${p.id}`, categoria_id: cats.get('Comisiones y gastos bancarios') }, rgs, { origen: 'MP' })) nuevos++;
        const refunds = Array.isArray(p.refunds) && p.refunds.length ? p.refunds : (Number(p.transaction_amount_refunded) > 0 ? [{ id: `t${p.id}`, amount: p.transaction_amount_refunded, date_created: p.date_last_updated || p.date_approved }] : []);
        for (const rf of refunds) {
          if (await insertar(cuenta, { ...base, fecha: diaAR(rf.date_created || p.date_last_updated || p.date_approved), externo_id: `ref:${rf.id}`, importe: -(Number(rf.amount) || 0), descripcion: `Devolución · cobro ${p.id}`, categoria_id: cats.get('Devoluciones') }, rgs, { origen: 'MP' })) nuevos++;
        }
      }
      offset += res.length;
      const total = j && j.paging ? Number(j.paging.total) : 0;
      if (res.length < 100 || offset >= total || offset >= 10000) break;
    }
    await query('UPDATE fin_cuentas SET sync_en = now(), sync_error = NULL WHERE id = $1', [cuenta.id]);
    return { leidos, nuevos };
  }
  async function syncTodas(dias) {
    const { rows } = await query("SELECT id FROM fin_cuentas WHERE origen = 'MP' AND activa");
    for (const r of rows) {
      const c = await cuentaDe(Number(r.id));
      if (!process.env[c.mp_token || '']) continue;
      try { await sincronizarMP(c, dias); } catch (e) { await query('UPDATE fin_cuentas SET sync_error = $2 WHERE id = $1', [c.id, e.message.slice(0, 300)]); }
    }
  }
  const minSync = Number(process.env.FIN_SYNC_MINUTES ?? 30);
  if (minSync > 0) { setTimeout(() => syncTodas(3).catch(() => {}), 120e3).unref(); setInterval(() => syncTodas(3).catch(() => {}), minSync * 60e3).unref(); }

  // ----- configuración -----
  route('GET', '/api/fin/config', async ({ user }) => {
    permitir(user, 'finanzas');
    const { rows: cs } = await query(`SELECT c.*, s.nombre AS sucursal,
        coalesce((SELECT sum(importe) FROM fin_movimientos m WHERE m.cuenta_id = c.id AND (c.saldo_fecha IS NULL OR m.fecha > c.saldo_fecha)), 0) AS movs,
        (SELECT count(*) FROM fin_movimientos m WHERE m.cuenta_id = c.id)::int AS cantidad,
        (SELECT max(fecha) FROM fin_movimientos m WHERE m.cuenta_id = c.id) AS ultimo,
        (SELECT saldo FROM fin_movimientos m WHERE m.cuenta_id = c.id AND saldo IS NOT NULL ORDER BY fecha DESC, id DESC LIMIT 1) AS saldo_banco,
        (SELECT string_agg(DISTINCT m.datos->>'store_id', ',') FROM fin_movimientos m WHERE m.cuenta_id = c.id AND m.datos->>'store_id' IS NOT NULL) AS tiendas_vistas
      FROM fin_cuentas c LEFT JOIN sucursales s ON s.id = c.sucursal_id ORDER BY c.activa DESC, c.nombre`);
    const { rows: cats } = await query('SELECT id, nombre, tipo FROM fin_categorias ORDER BY orden, nombre');
    const { rows: rg } = await query('SELECT * FROM fin_reglas ORDER BY orden, id');
    const { rows: sucs } = await query('SELECT id, nombre FROM sucursales ORDER BY id');
    return {
      cuentas: cs.map((c) => ({ id: Number(c.id), nombre: c.nombre, tipo: c.tipo, entidad: c.entidad, numero: c.numero, moneda: c.moneda, sucursal_id: c.sucursal_id == null ? null : Number(c.sucursal_id), sucursal: c.sucursal,
        origen: c.origen, mp_token: c.mp_token, mp_tiendas: js(c.mp_tiendas, {}), formato: js(c.formato, null), saldo_inicial: Number(c.saldo_inicial), saldo_fecha: c.saldo_fecha ? iso(c.saldo_fecha) : null,
        activa: isT(c.activa), sync_en: c.sync_en, sync_error: c.sync_error, saldo: r2(Number(c.saldo_inicial) + Number(c.movs)), cantidad: Number(c.cantidad), ultimo: c.ultimo ? iso(c.ultimo) : null,
        saldo_banco: c.saldo_banco == null ? null : Number(c.saldo_banco), tiendas_vistas: c.tiendas_vistas ? String(c.tiendas_vistas).split(',') : [], token_ok: c.mp_token ? !!process.env[c.mp_token] : null })),
      categorias: cats.map((c) => ({ id: Number(c.id), nombre: c.nombre, tipo: c.tipo })),
      reglas: rg.map((r) => ({ id: Number(r.id), texto: r.texto, cuenta_id: r.cuenta_id == null ? null : Number(r.cuenta_id), signo: Number(r.signo), categoria_id: r.categoria_id == null ? null : Number(r.categoria_id), sucursal_id: r.sucursal_id == null ? null : Number(r.sucursal_id), orden: Number(r.orden) })),
      sucursales: sucs.map((s) => ({ id: Number(s.id), nombre: s.nombre })),
      tokens_mp: Object.entries(MP_TOKENS).map(([k, n]) => ({ clave: k, nombre: n, cargado: !!process.env[k] })),
    };
  });
  route('POST', '/api/fin/cuentas', async ({ user, body }) => {
    permitir(user, 'finanzas');
    const nombre = String(body.nombre || '').trim().slice(0, 80); if (!nombre) fail(400, 'Poné un nombre a la cuenta');
    const tipo = ['BANCO', 'BILLETERA', 'EFECTIVO', 'OTRA'].includes(body.tipo) ? body.tipo : 'BANCO';
    const origen = body.origen === 'MP' ? 'MP' : 'ARCHIVO';
    const mpTok = origen === 'MP' ? (MP_TOKENS[body.mp_token] ? body.mp_token : fail(400, 'Elegí de qué token de Mercado Pago lee')) : null;
    const tiendas = {}; for (const [k, v] of Object.entries(body.mp_tiendas || {})) if (/^\d+$/.test(k) && toInt(v)) tiendas[k] = toInt(v);
    const vals = [nombre, tipo, String(body.entidad || '').slice(0, 60) || null, String(body.numero || '').slice(0, 80) || null, /^[A-Z]{3}$/.test(body.moneda || '') ? body.moneda : 'ARS',
      toInt(body.sucursal_id) || null, origen, mpTok, JSON.stringify(tiendas), r2(body.saldo_inicial), fechaOk(body.saldo_fecha) || null, body.activa !== false];
    if (body.id) {
      const { rows } = await query(`UPDATE fin_cuentas SET nombre=$1, tipo=$2, entidad=$3, numero=$4, moneda=$5, sucursal_id=$6, origen=$7, mp_token=$8, mp_tiendas=$9, saldo_inicial=$10, saldo_fecha=$11, activa=$12 WHERE id=$13 RETURNING id`, [...vals, toInt(body.id)]);
      if (!rows.length) fail(404, 'Cuenta inexistente');
      return { id: toInt(body.id) };
    }
    const { rows } = await query(`INSERT INTO fin_cuentas (nombre, tipo, entidad, numero, moneda, sucursal_id, origen, mp_token, mp_tiendas, saldo_inicial, saldo_fecha, activa) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`, vals);
    return { id: Number(rows[0].id) };
  });
  route('DELETE', '/api/fin/cuentas/:id', async ({ user, params }) => {
    permitir(user, 'finanzas');
    const { rows } = await query('SELECT count(*)::int AS n FROM fin_movimientos WHERE cuenta_id = $1', [toInt(params.id)]);
    if (Number(rows[0].n)) fail(400, 'La cuenta tiene movimientos: desactivala en vez de borrarla');
    await query('DELETE FROM fin_cuentas WHERE id = $1', [toInt(params.id)]);
    return { ok: true };
  });
  route('POST', '/api/fin/categorias', async ({ user, body }) => {
    permitir(user, 'finanzas');
    const nombre = String(body.nombre || '').trim().slice(0, 60); if (!nombre) fail(400, 'Poné un nombre');
    const tipo = ['INGRESO', 'EGRESO', 'AMBOS'].includes(body.tipo) ? body.tipo : 'AMBOS';
    const { rows } = await query('INSERT INTO fin_categorias (nombre, tipo) VALUES ($1,$2) ON CONFLICT (nombre) DO UPDATE SET tipo = EXCLUDED.tipo RETURNING id', [nombre, tipo]);
    return { id: Number(rows[0].id) };
  });

  // ----- movimientos -----
  function filtros(q) {
    const w = [], v = [];
    const add = (sql, val) => { v.push(val); w.push(sql.replace('?', `$${v.length}`)); };
    const d = fechaOk(q.get('desde')), h = fechaOk(q.get('hasta'));
    if (d) add('m.fecha >= ?', d); if (h) add('m.fecha <= ?', h);
    if (q.get('cuenta')) add('m.cuenta_id = ?', toInt(q.get('cuenta')));
    if (q.get('suc') === '0') w.push('m.sucursal_id IS NULL'); else if (q.get('suc')) add('m.sucursal_id = ?', toInt(q.get('suc')));
    if (q.get('cat') === '0') w.push('m.categoria_id IS NULL'); else if (q.get('cat')) add('m.categoria_id = ?', toInt(q.get('cat')));
    if (q.get('tipo') === 'in') w.push('m.importe > 0'); else if (q.get('tipo') === 'out') w.push('m.importe < 0');
    if (q.get('q')) add("(m.descripcion || ' ' || coalesce(m.contraparte,'') || ' ' || coalesce(m.referencia,'') || ' ' || coalesce(m.notas,'')) ILIKE ?", `%${String(q.get('q')).slice(0, 80)}%`);
    return { where: w.length ? 'WHERE ' + w.join(' AND ') : '', v };
  }
  route('GET', '/api/fin/movimientos', async ({ user, url }) => {
    permitir(user, 'finanzas');
    const { where, v } = filtros(url.searchParams);
    const lim = Math.min(5000, toInt(url.searchParams.get('limit')) || 1000);
    const { rows } = await query(`SELECT m.*, c.nombre AS cuenta, c.moneda, cat.nombre AS categoria, s.nombre AS sucursal FROM fin_movimientos m JOIN fin_cuentas c ON c.id = m.cuenta_id
      LEFT JOIN fin_categorias cat ON cat.id = m.categoria_id LEFT JOIN sucursales s ON s.id = m.sucursal_id ${where} ORDER BY m.fecha DESC, m.id DESC LIMIT ${lim}`, v);
    const { rows: t } = await query(`SELECT count(*)::int AS n, coalesce(sum(m.importe) FILTER (WHERE m.importe > 0), 0) AS ing, coalesce(sum(m.importe) FILTER (WHERE m.importe < 0), 0) AS egr,
      count(*) FILTER (WHERE m.categoria_id IS NULL)::int AS sin_cat, count(*) FILTER (WHERE m.sucursal_id IS NULL)::int AS sin_suc FROM fin_movimientos m ${where}`, v);
    return { movimientos: rows.map((m) => ({ id: Number(m.id), cuenta_id: Number(m.cuenta_id), cuenta: m.cuenta, moneda: m.moneda, fecha: iso(m.fecha), descripcion: m.descripcion, referencia: m.referencia, importe: Number(m.importe), saldo: m.saldo == null ? null : Number(m.saldo),
      categoria_id: m.categoria_id == null ? null : Number(m.categoria_id), categoria: m.categoria, sucursal_id: m.sucursal_id == null ? null : Number(m.sucursal_id), sucursal: m.sucursal, contraparte: m.contraparte, origen: m.origen, notas: m.notas, clasificado: m.clasificado, datos: js(m.datos, null) })),
    total: { n: Number(t[0].n), ingresos: Number(t[0].ing), egresos: Number(t[0].egr), sin_cat: Number(t[0].sin_cat), sin_suc: Number(t[0].sin_suc) }, limite: lim };
  });
  route('POST', '/api/fin/movimientos', async ({ user, body }) => {
    permitir(user, 'finanzas');
    const c = await cuentaDe(toInt(body.cuenta_id));
    const fecha = fechaOk(body.fecha); if (!fecha) fail(400, 'Fecha inválida');
    const imp = r2(body.importe); if (!imp) fail(400, 'Poné el importe (negativo si es un egreso)');
    const desc = String(body.descripcion || '').trim(); if (!desc) fail(400, 'Poné una descripción');
    await insertar(c, { fecha, descripcion: desc, importe: imp, categoria_id: toInt(body.categoria_id) || null, sucursal_id: toInt(body.sucursal_id) || null, contraparte: body.contraparte, externo_id: `man:${crypto.randomUUID()}` }, [], { origen: 'MANUAL', usuario: user.id });
    if (toInt(body.categoria_id)) await query("UPDATE fin_movimientos SET clasificado = 'MANO' WHERE cuenta_id = $1 AND origen = 'MANUAL' AND clasificado = 'NO' AND categoria_id IS NOT NULL", [c.id]);
    return { ok: true };
  });
  route('POST', '/api/fin/movimientos/editar', async ({ user, body }) => {
    permitir(user, 'finanzas');
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(toInt).filter(Boolean).slice(0, 5000);
    if (!ids.length) fail(400, 'Elegí al menos un movimiento');
    const sets = [], v = [ids.join(',')];
    if ('categoria_id' in body) { v.push(toInt(body.categoria_id) || null); sets.push(`categoria_id = $${v.length}`); sets.push("clasificado = 'MANO'"); }
    if ('sucursal_id' in body) { v.push(toInt(body.sucursal_id) || null); sets.push(`sucursal_id = $${v.length}`); }
    if ('notas' in body) { v.push(String(body.notas || '').slice(0, 300) || null); sets.push(`notas = $${v.length}`); }
    if (!sets.length) fail(400, 'Nada para cambiar');
    const { rows } = await query(`UPDATE fin_movimientos SET ${sets.join(', ')} WHERE id = ANY(string_to_array($1, ',')::bigint[]) RETURNING id`, v);
    return { cambiados: rows.length };
  });
  route('DELETE', '/api/fin/movimientos/:id', async ({ user, params }) => {
    permitir(user, 'finanzas');
    const { rows } = await query("DELETE FROM fin_movimientos WHERE id = $1 AND origen = 'MANUAL' RETURNING id", [toInt(params.id)]);
    if (!rows.length) fail(400, 'Solo se borran los movimientos cargados a mano (los importados se deshacen desde la importación)');
    return { ok: true };
  });

  // ----- importar extracto (el navegador ya leyó el archivo y manda las filas) -----
  route('POST', '/api/fin/importar', async ({ user, body }) => {
    permitir(user, 'finanzas');
    const c = await cuentaDe(toInt(body.cuenta_id));
    const filas = Array.isArray(body.filas) ? body.filas.slice(0, 20000) : [];
    if (!filas.length) fail(400, 'No hay movimientos para importar');
    const ok = [];
    for (const f of filas) { const fecha = fechaOk(f.fecha); const imp = r2(f.importe); if (fecha && imp) ok.push({ ...f, fecha, importe: imp }); }
    if (!ok.length) fail(400, 'Ninguna fila tiene fecha e importe válidos');
    const fechas = ok.map((f) => f.fecha).sort();
    const { rows: im } = await query('INSERT INTO fin_importaciones (cuenta_id, archivo, filas, desde, hasta, usuario_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [c.id, String(body.archivo || '').slice(0, 160) || null, ok.length, fechas[0], fechas[fechas.length - 1], user.id]);
    const impId = Number(im[0].id);
    const rgs = await reglas(); const vistos = new Map(); let nuevos = 0;
    for (const f of ok) {
      const base = crypto.createHash('sha1').update([f.fecha, f.importe.toFixed(2), String(f.descripcion || '').trim().toLowerCase(), String(f.referencia || '').trim(), f.saldo == null || f.saldo === '' ? '' : r2(f.saldo).toFixed(2)].join('|')).digest('hex').slice(0, 24);
      const n = (vistos.get(base) || 0) + 1; vistos.set(base, n);
      if (await insertar(c, { fecha: f.fecha, descripcion: f.descripcion, referencia: f.referencia, importe: f.importe, saldo: f.saldo, contraparte: f.contraparte, externo_id: `arc:${base}#${n}` }, rgs, { origen: 'ARCHIVO', importacion_id: impId, usuario: user.id })) nuevos++;
    }
    await query('UPDATE fin_importaciones SET nuevos = $2, repetidos = $3 WHERE id = $1', [impId, nuevos, ok.length - nuevos]);
    if (body.formato && typeof body.formato === 'object') await query('UPDATE fin_cuentas SET formato = $2 WHERE id = $1', [c.id, JSON.stringify(body.formato).slice(0, 4000)]);
    if (!nuevos) await query('DELETE FROM fin_importaciones WHERE id = $1', [impId]);
    return { filas: ok.length, nuevos, repetidos: ok.length - nuevos, descartadas: filas.length - ok.length, importacion_id: nuevos ? impId : null };
  });
  route('GET', '/api/fin/importaciones', async ({ user }) => {
    permitir(user, 'finanzas');
    const { rows } = await query(`SELECT i.*, c.nombre AS cuenta, u.nombre AS usuario FROM fin_importaciones i JOIN fin_cuentas c ON c.id = i.cuenta_id LEFT JOIN usuarios u ON u.id = i.usuario_id ORDER BY i.creado_en DESC LIMIT 60`);
    return rows.map((r) => ({ id: Number(r.id), cuenta: r.cuenta, archivo: r.archivo, filas: Number(r.filas), nuevos: Number(r.nuevos), repetidos: Number(r.repetidos), desde: r.desde ? iso(r.desde) : null, hasta: r.hasta ? iso(r.hasta) : null, usuario: r.usuario, creado_en: r.creado_en }));
  });
  route('DELETE', '/api/fin/importaciones/:id', async ({ user, params }) => {
    permitir(user, 'finanzas');
    const { rows } = await query('DELETE FROM fin_importaciones WHERE id = $1 RETURNING id', [toInt(params.id)]);
    if (!rows.length) fail(404, 'Importación inexistente');
    return { ok: true };
  });

  // ----- reglas -----
  route('POST', '/api/fin/reglas', async ({ user, body }) => {
    permitir(user, 'finanzas');
    const texto = String(body.texto || '').trim().slice(0, 120); if (texto.length < 2) fail(400, 'Escribí el texto que tiene que contener el movimiento');
    if (!toInt(body.categoria_id) && !toInt(body.sucursal_id)) fail(400, 'Elegí una categoría o un local');
    const vals = [texto, toInt(body.cuenta_id) || null, [-1, 0, 1].includes(Number(body.signo)) ? Number(body.signo) : 0, toInt(body.categoria_id) || null, toInt(body.sucursal_id) || null, toInt(body.orden) || 100];
    if (body.id) { await query('UPDATE fin_reglas SET texto=$1, cuenta_id=$2, signo=$3, categoria_id=$4, sucursal_id=$5, orden=$6 WHERE id=$7', [...vals, toInt(body.id)]); return { id: toInt(body.id) }; }
    const { rows } = await query('INSERT INTO fin_reglas (texto, cuenta_id, signo, categoria_id, sucursal_id, orden) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', vals);
    return { id: Number(rows[0].id) };
  });
  route('DELETE', '/api/fin/reglas/:id', async ({ user, params }) => { permitir(user, 'finanzas'); await query('DELETE FROM fin_reglas WHERE id = $1', [toInt(params.id)]); return { ok: true }; });
  // Aplica las reglas a lo que no se clasificó a mano
  route('POST', '/api/fin/reglas/aplicar', async ({ user }) => {
    permitir(user, 'finanzas');
    const rgs = await reglas(); let cambiados = 0;
    const { rows } = await query("SELECT id, cuenta_id, descripcion, contraparte, referencia, importe, categoria_id, sucursal_id FROM fin_movimientos WHERE clasificado <> 'MANO' ORDER BY id DESC LIMIT 50000");
    for (const m of rows) {
      const rr = aplicarReglas(rgs, m); if (!rr) continue;
      const cat = rr.categoria_id || (m.categoria_id == null ? null : Number(m.categoria_id)), suc = rr.sucursal_id || (m.sucursal_id == null ? null : Number(m.sucursal_id));
      if (cat === (m.categoria_id == null ? null : Number(m.categoria_id)) && suc === (m.sucursal_id == null ? null : Number(m.sucursal_id))) continue;
      await query("UPDATE fin_movimientos SET categoria_id = $2, sucursal_id = $3, clasificado = 'REGLA' WHERE id = $1", [m.id, cat, suc]); cambiados++;
    }
    return { cambiados };
  });

  // ----- resumen -----
  route('GET', '/api/fin/resumen', async ({ user, url }) => {
    permitir(user, 'finanzas');
    const { where, v } = filtros(url.searchParams);
    const g = async (col, join = '') => (await query(`SELECT ${col} AS k, coalesce(sum(m.importe) FILTER (WHERE m.importe > 0), 0) AS ing, coalesce(-sum(m.importe) FILTER (WHERE m.importe < 0), 0) AS egr, count(*)::int AS n
      FROM fin_movimientos m ${join} ${where} GROUP BY 1 ORDER BY 3 DESC, 2 DESC`, v)).rows.map((r) => ({ k: r.k, ing: Number(r.ing), egr: Number(r.egr), n: Number(r.n) }));
    return {
      por_categoria: await g("coalesce(cat.nombre, 'Sin categoría')", 'LEFT JOIN fin_categorias cat ON cat.id = m.categoria_id'),
      por_cuenta: await g('c.nombre', 'JOIN fin_cuentas c ON c.id = m.cuenta_id'),
      por_local: await g("coalesce(s.nombre, 'Sin local')", 'LEFT JOIN sucursales s ON s.id = m.sucursal_id'),
      por_mes: (await g("to_char(m.fecha, 'YYYY-MM')")).sort((a, b) => String(a.k).localeCompare(String(b.k))),
    };
  });

  route('POST', '/api/fin/mp/sincronizar', async ({ user, body }) => {
    permitir(user, 'finanzas');
    const c = await cuentaDe(toInt(body.cuenta_id));
    if (c.origen !== 'MP') fail(400, 'Esa cuenta no está conectada a Mercado Pago');
    const dias = Math.min(365, Math.max(1, toInt(body.dias) || 30));
    try { return await sincronizarMP(c, dias); }
    catch (e) { await query('UPDATE fin_cuentas SET sync_error = $2 WHERE id = $1', [c.id, e.message.slice(0, 300)]); fail(502, e.message); }
  });
};
