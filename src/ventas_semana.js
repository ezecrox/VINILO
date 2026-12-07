// Tablero semanal de ventas: importa de Fudo (las dos cuentas) los cobros por día y por tipo de cobro,
// suma las ventas cobradas en la app (POS) y arma la semana de lunes a domingo de los dos locales.
// La jornada arranca a las 6 h: lo cobrado de madrugada cuenta para el día anterior.
const fudo = require('./fudo');
const { parseCSV } = require('./csv');
const TZ = 'America/Argentina/Buenos_Aires';
const CORTE_H = 6;

// Tipos de cobro (orden fijo: es el orden de los colores en el gráfico)
const TIPOS = [
  { k: 'EFECTIVO', lbl: 'Efectivo' }, { k: 'DEBITO', lbl: 'Débito' }, { k: 'CREDITO', lbl: 'Crédito' }, { k: 'QR', lbl: 'QR / Mercado Pago' },
  { k: 'TRANSFERENCIA', lbl: 'Transferencia' }, { k: 'APPS', lbl: 'Apps de delivery' }, { k: 'CUENTA_CORRIENTE', lbl: 'Cuenta corriente' }, { k: 'OTRO', lbl: 'Otros' },
];
const sinAcento = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function tipoDe(nombre) {
  const n = sinAcento(nombre);
  if (/efectivo|cash|contado|billete/.test(n)) return 'EFECTIVO';
  if (/debito|debit|maestro|electron/.test(n)) return 'DEBITO';
  if (/credito|credit|visa|master|amex|american|naranja|cabal|diners|tarjeta/.test(n)) return 'CREDITO';
  if (/pedidos ?ya|rappi|glovo|uber|didi/.test(n)) return 'APPS';
  if (/\bqr\b|mercado ?pago|m\.? ?pago|\bmp\b|modo|uala|cuenta dni|billetera|naranja x|personal pay/.test(n)) return 'QR';
  if (/tra[n]?sf|cbu|cvu|alias|deposito/.test(n)) return 'TRANSFERENCIA';
  if (/cuenta corriente|cta\.? ?cte|fiado|a cuenta/.test(n)) return 'CUENTA_CORRIENTE';
  return 'OTRO';
}
const TIPO_POS = { EFECTIVO: 'EFECTIVO', DEBITO: 'DEBITO', CREDITO: 'CREDITO', QR: 'QR', TRANSFERENCIA: 'TRANSFERENCIA', CUENTA_CORRIENTE: 'CUENTA_CORRIENTE', OTRO: 'OTRO' };

const pick = (o, ...ks) => { for (const k of ks) if (o && o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; return undefined; };
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const relId = (x, rel) => { const r = x.relationships && x.relationships[rel]; const d = r && r.data; return d && !Array.isArray(d) ? String(d.id) : null; };
// fecha de la jornada (YYYY-MM-DD) de un instante
const jornada = (t) => new Date(new Date(t).getTime() - CORTE_H * 3600e3).toLocaleDateString('en-CA', { timeZone: TZ });
const fechaOk = (f) => /^\d{4}-\d{2}-\d{2}$/.test(String(f || '')) && !Number.isNaN(Date.parse(f + 'T12:00:00Z'));
const sumarDias = (f, n) => new Date(Date.parse(f + 'T12:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const lunesDe = (f) => { const d = new Date(f + 'T12:00:00Z'); return sumarDias(f, -((d.getUTCDay() + 6) % 7)); };
const hoyBA = () => jornada(Date.now());
// instante en que arranca la jornada de una fecha
const inicioDe = (f) => new Date(`${f}T0${CORTE_H}:00:00-03:00`);

// ---------- lectura de Fudo ----------
async function paginar(get, path, params, desde, maxPag = 80) {
  const out = []; let usarOrden = true;
  for (let p = 1; p <= maxPag; p++) {
    let d;
    try { d = await get(path, { 'page[size]': 500, 'page[number]': p, ...(usarOrden ? { sort: '-createdAt' } : {}), ...params }); }
    catch (e) { if (usarOrden && p === 1 && /HTTP 400/.test(e.message)) { usarOrden = false; p = 0; continue; } throw e; }
    const lote = d.data || []; out.push({ data: lote, included: d.included || [] });
    if (lote.length < 500) break;
    if (usarOrden) { const ult = lote[lote.length - 1]; const f = new Date(pick(ult.attributes || {}, 'createdAt', 'paidAt')); if (!Number.isNaN(f.getTime()) && f < desde) break; }
  }
  return out;
}

async function leerCuenta(get, desde, hasta) {
  // ventas cerradas del período: tickets y total por día, y a qué día corresponde cada venta
  const dias = new Map(), ventas = new Map();   // fecha -> { tickets, total } · id venta -> fecha | null (anulada/abierta)
  const desdeV = new Date(desde.getTime() - 2 * 86400e3);  // las ventas se leen con 2 días de margen (cobros de mesas abiertas antes)
  for (const pg of await paginar(get, '/sales', {}, desdeV)) for (const s of pg.data) {
    const a = s.attributes || {}; const estado = String(pick(a, 'saleState', 'state', 'status') || '').toUpperCase();
    const t = new Date(pick(a, 'closedAt', 'createdAt')); if (Number.isNaN(t.getTime())) continue;
    if (!/CLOSE/.test(estado)) { ventas.set(String(s.id), null); continue; }
    if (t < desde || t >= hasta) { ventas.set(String(s.id), 'fuera'); continue; }
    const f = jornada(t); ventas.set(String(s.id), f);
    const x = dias.get(f) || { tickets: 0, total: 0 }; x.tickets++; x.total += num(pick(a, 'total', 'totalAmount', 'amount')); dias.set(f, x);
  }
  // nombres de los medios de pago
  const medios = new Map();
  try { for (const pg of await paginar(get, '/payment-methods', {}, new Date(0), 5)) for (const m of pg.data) medios.set(String(m.id), pick(m.attributes || {}, 'name', 'description') || `Medio ${m.id}`); } catch (_) { /* se usan los incluidos */ }
  // cobros: cada uno va al día de su venta (si la venta está anulada o abierta no cuenta)
  const pagos = new Map();   // fecha|medio -> { monto, cobros }
  const diag = { atributos: null, relaciones: null, con_venta: 0, sin_venta: 0, venta_anulada_o_abierta: 0, venta_fuera_de_rango: 0 };
  let leidos = 0, conPagos = true;
  try {
    let paginas;
    try { paginas = await paginar(get, '/payments', { include: 'paymentMethod' }, new Date(desde.getTime() - 86400e3)); }
    catch (e) { if (/HTTP 400/.test(e.message)) paginas = await paginar(get, '/payments', {}, new Date(desde.getTime() - 86400e3)); else throw e; }
    for (const pg of paginas) {
      for (const inc of pg.included) if (/payment.?method/i.test(inc.type || '')) medios.set(String(inc.id), pick(inc.attributes || {}, 'name') || medios.get(String(inc.id)));
      for (const p of pg.data) {
        const a = p.attributes || {};
        if (!diag.atributos) { diag.atributos = Object.keys(a); diag.relaciones = Object.keys(p.relationships || {}); }
        if (a.canceled === true || a.cancelled === true) continue;
        const monto = num(pick(a, 'amount', 'total')); if (!monto) continue;
        const sid = relId(p, 'sale'); let f;
        // con relación de venta: un cobro sin venta es un gasto o un cobro de cuenta corriente, no una venta del día
        if (!sid && p.relationships && ('sale' in p.relationships || 'expense' in p.relationships)) { diag.sin_venta++; continue; }
        if (sid && ventas.has(sid)) { const fv = ventas.get(sid); if (fv === null) { diag.venta_anulada_o_abierta++; continue; } if (fv === 'fuera') { diag.venta_fuera_de_rango++; continue; } f = fv; diag.con_venta++; }
        else { const t = new Date(pick(a, 'paidAt', 'createdAt')); if (Number.isNaN(t.getTime()) || t < desde || t >= hasta) continue; if (sid) { diag.venta_fuera_de_rango++; continue; } f = jornada(t); diag.por_fecha = (diag.por_fecha || 0) + 1; }
        const mid = relId(p, 'paymentMethod'); const medio = (mid && medios.get(mid)) || (mid ? `Medio ${mid}` : 'Sin medio');
        const k = f + '|' + medio; const x = pagos.get(k) || { monto: 0, cobros: 0 }; x.monto += monto; x.cobros++; pagos.set(k, x); leidos++;
      }
    }
  } catch (e) { if (/HTTP 40[34]/.test(e.message)) conPagos = false; else throw e; }
  if (!conPagos) for (const [f, d] of dias) pagos.set(f + '|Sin detalle de cobro', { monto: d.total, cobros: d.tickets });
  return { pagos, dias, leidos, conPagos, diag };
}

module.exports = function registrarVentasSemana({ route, query, tx, fail, permitir, toInt, str }) {
  const pool = { query };

  async function guardar(sucursalId, fuente, desdeF, hastaF, pagos, dias) {
    await tx(async (c) => {
      await c.query('DELETE FROM ventas_imp_cobros WHERE sucursal_id = $1 AND fuente = $2 AND fecha BETWEEN $3 AND $4', [sucursalId, fuente, desdeF, hastaF]);
      await c.query('DELETE FROM ventas_imp_dias WHERE sucursal_id = $1 AND fuente = $2 AND fecha BETWEEN $3 AND $4', [sucursalId, fuente, desdeF, hastaF]);
      for (const [k, v] of pagos) { const [f, medio] = [k.slice(0, 10), k.slice(11)]; if (f < desdeF || f > hastaF) continue;
        await c.query('INSERT INTO ventas_imp_cobros (fecha, sucursal_id, fuente, medio, tipo, monto, cobros) VALUES ($1,$2,$3,$4,$5,$6,$7)', [f, sucursalId, fuente, medio.slice(0, 60), tipoDe(medio), Math.round(v.monto * 100) / 100, v.cobros]); }
      for (const [f, d] of dias) { if (f < desdeF || f > hastaF) continue;
        await c.query('INSERT INTO ventas_imp_dias (fecha, sucursal_id, fuente, tickets, total) VALUES ($1,$2,$3,$4,$5)', [f, sucursalId, fuente, d.tickets, Math.round(d.total * 100) / 100]); }
    });
  }

  async function importarFudo(desdeF, hastaF, usuario, origen = 'MANUAL') {
    const cuentas = fudo.cuentasTablero(); if (!cuentas.length) fail(400, 'Fudo no está configurado: cargá las claves de las dos cuentas en Render → Environment.');
    const out = [];
    for (const c of cuentas) {
      const suc = await fudo.sucursalDeCuenta(pool, c.id);
      if (!suc) { out.push({ cuenta: c.nombre, error: 'No encontré la sucursal de esta cuenta en Sucursales' }); continue; }
      try {
        const r = await leerCuenta(c.get, inicioDe(desdeF), inicioDe(sumarDias(hastaF, 1)));
        await guardar(suc, 'FUDO', desdeF, hastaF, r.pagos, r.dias);
        out.push({ cuenta: c.nombre, sucursal_id: suc, cobros: r.leidos, dias: r.dias.size, total: Math.round([...r.pagos.values()].reduce((a, x) => a + x.monto, 0)), ventas: Math.round([...r.dias.values()].reduce((a, x) => a + x.total, 0)), sin_detalle: !r.conPagos, diag: r.diag });
        console.log(`Ventas importadas ${c.nombre} ${desdeF} a ${hastaF}:`, JSON.stringify(out[out.length - 1]));
      } catch (e) { out.push({ cuenta: c.nombre, sucursal_id: suc, error: e.message }); }
    }
    await query('INSERT INTO ventas_imp_log (desde, hasta, origen, usuario_id, resultado) VALUES ($1,$2,$3,$4,$5)', [desdeF, hastaF, origen, usuario || null, JSON.stringify(out)]);
    return out;
  }

  // ---------- semana ----------
  async function semana(lunes, sucs) {
    const domingo = sumarDias(lunes, 6), desde8 = sumarDias(lunes, -7 * 7), lista = sucs.join(',');
    const { rows: imp } = await query(`SELECT fecha::text AS fecha, sucursal_id, fuente, tipo, medio, SUM(monto)::float AS monto FROM ventas_imp_cobros
      WHERE fecha BETWEEN $1 AND $2 AND sucursal_id = ANY(string_to_array($3, ',')::int[]) GROUP BY 1,2,3,4,5`, [desde8, domingo, lista]);
    const { rows: impD } = await query("SELECT fecha::text AS fecha, sucursal_id, fuente, tickets, total::float AS total FROM ventas_imp_dias WHERE fecha BETWEEN $1 AND $2 AND sucursal_id = ANY(string_to_array($3, ',')::int[])", [desde8, domingo, lista]);
    // cobros de la app (POS), por jornada
    const { rows: app } = await query(`SELECT to_char((p.creado_en AT TIME ZONE '${TZ}') - interval '${CORTE_H} hours', 'YYYY-MM-DD') AS fecha, p.sucursal_id, m.tipo, m.nombre AS medio, SUM(p.monto - p.vuelto)::float AS monto
      FROM pos_pagos p JOIN pos_medios m ON m.id = p.medio_id WHERE NOT p.anulado AND p.tipo = 'VENTA' AND p.sucursal_id = ANY(string_to_array($3, ',')::int[])
        AND p.creado_en >= $1 AND p.creado_en < $2 GROUP BY 1,2,3,4`, [inicioDe(desde8).toISOString(), inicioDe(sumarDias(domingo, 1)).toISOString(), lista]);
    const { rows: appD } = await query(`SELECT to_char((cerrada_en AT TIME ZONE '${TZ}') - interval '${CORTE_H} hours', 'YYYY-MM-DD') AS fecha, sucursal_id, COUNT(*)::int AS tickets
      FROM pos_ventas WHERE estado = 'CERRADA' AND sucursal_id = ANY(string_to_array($3, ',')::int[]) AND cerrada_en >= $1 AND cerrada_en < $2 GROUP BY 1,2`, [inicioDe(desde8).toISOString(), inicioDe(sumarDias(domingo, 1)).toISOString(), lista]).catch(() => ({ rows: [] }));
    const { rows: ovr } = await query('SELECT medio, tipo FROM ventas_medios_tipo').catch(() => ({ rows: [] }));
    const tipoFijo = new Map(ovr.map((o) => [o.medio, o.tipo]));
    for (const r of imp) if (tipoFijo.has(r.medio)) r.tipo = tipoFijo.get(r.medio);
    for (const r of [...imp, ...impD, ...app, ...appD]) { r.sucursal_id = Number(r.sucursal_id); if ('monto' in r) r.monto = num(r.monto); if ('tickets' in r) r.tickets = num(r.tickets); if ('total' in r) r.total = num(r.total); }
    // por día y local se usa una sola fuente: Fudo (o CSV) si hay datos importados, si no la app
    const fuenteDe = new Map();
    for (const r of imp) { const k = r.fecha + '|' + r.sucursal_id; const prev = fuenteDe.get(k); if (!prev || (prev === 'CSV' && r.fuente === 'FUDO')) fuenteDe.set(k, r.fuente); }
    const celdas = new Map();  // fecha|suc -> { tipos:{}, medios:{}, total, tickets, fuente }
    const celda = (f, s) => { const k = f + '|' + s; if (!celdas.has(k)) celdas.set(k, { tipos: {}, medios: {}, total: 0, tickets: 0, fuente: fuenteDe.get(k) || 'APP' }); return celdas.get(k); };
    for (const r of imp) { if (fuenteDe.get(r.fecha + '|' + r.sucursal_id) !== r.fuente) continue; const c = celda(r.fecha, r.sucursal_id); c.tipos[r.tipo] = (c.tipos[r.tipo] || 0) + r.monto; c.medios[r.medio] = (c.medios[r.medio] || 0) + r.monto; c.total += r.monto; }
    for (const r of impD) { if (fuenteDe.get(r.fecha + '|' + r.sucursal_id) !== r.fuente) continue; celda(r.fecha, r.sucursal_id).tickets += r.tickets; }
    for (const r of app) { if (fuenteDe.has(r.fecha + '|' + r.sucursal_id)) continue; const c = celda(r.fecha, r.sucursal_id); const t = TIPO_POS[r.tipo] || 'OTRO'; c.tipos[t] = (c.tipos[t] || 0) + r.monto; c.medios[r.medio] = (c.medios[r.medio] || 0) + r.monto; c.total += r.monto; }
    for (const r of appD) { if (fuenteDe.has(r.fecha + '|' + r.sucursal_id)) continue; celda(r.fecha, r.sucursal_id).tickets += r.tickets; }
    const dias = []; for (let i = 0; i < 7; i++) { const f = sumarDias(lunes, i); const porSuc = {}; for (const s of sucs) { const c = celdas.get(f + '|' + s); if (c) porSuc[s] = c; } dias.push({ fecha: f, porSuc }); }
    const tendencia = []; for (let w = 7; w >= 0; w--) { const l = sumarDias(lunes, -7 * w), porSuc = {}; for (const s of sucs) { let t = 0, tk = 0; for (let i = 0; i < 7; i++) { const c = celdas.get(sumarDias(l, i) + '|' + s); if (c) { t += c.total; tk += c.tickets; } } porSuc[s] = { total: Math.round(t), tickets: tk }; } tendencia.push({ lunes: l, porSuc }); }
    return { dias, tendencia };
  }

  async function sucursalesDe(user) {
    const { rows } = await query("SELECT id, nombre FROM sucursales WHERE activo IS NOT FALSE ORDER BY id").catch(() => query('SELECT id, nombre FROM sucursales ORDER BY id'));
    return rows.map((s) => ({ id: Number(s.id), nombre: s.nombre })).filter((s) => !/central|deposito|depósito/i.test(s.nombre) && (!user.sucursales || user.sucursales.map(Number).includes(s.id)));
  }

  route('GET', '/api/ventas-semana', async ({ user, url }) => {
    permitir(user, 'ventasSemana');
    const q = url.searchParams.get('semana'); const lunes = lunesDe(fechaOk(q) ? q : hoyBA());
    const sucursales = await sucursalesDe(user); if (!sucursales.length) fail(403, 'No tenés locales asignados');
    const ids = sucursales.map((s) => s.id);
    const d = await semana(lunes, ids);
    const { rows: ult } = await query(`SELECT l.creado_en, l.desde::text AS desde, l.hasta::text AS hasta, l.origen, l.resultado, u.nombre AS usuario FROM ventas_imp_log l LEFT JOIN usuarios u ON u.id = l.usuario_id ORDER BY l.id DESC LIMIT 1`).catch(() => ({ rows: [] }));
    if (ult[0] && typeof ult[0].resultado === 'string') { try { ult[0].resultado = JSON.parse(ult[0].resultado); } catch (_) { ult[0].resultado = []; } }
    return { lunes, domingo: sumarDias(lunes, 6), hoy: hoyBA(), tipos: TIPOS, sucursales, ...d, ultima: ult[0] || null, fudo: fudo.cuentasTablero().map((c) => c.nombre) };
  });

  route('POST', '/api/ventas-semana/importar', async ({ user, body }) => {
    permitir(user, 'ventasSemana');
    const hoy = hoyBA(); const desdeF = fechaOk(body.desde) ? body.desde : sumarDias(lunesDe(hoy), -21); const hastaF = fechaOk(body.hasta) ? body.hasta : hoy;
    if (desdeF > hastaF) fail(400, 'La fecha desde tiene que ser anterior a la fecha hasta');
    if ((Date.parse(hastaF) - Date.parse(desdeF)) / 86400e3 > 120) fail(400, 'Importá de a 120 días como máximo');
    return { desde: desdeF, hasta: hastaF, cuentas: await importarFudo(desdeF, hastaF, user.id) };
  });

  // Medios de pago importados y su tipo de cobro (se puede corregir a mano)
  route('GET', '/api/ventas-semana/medios', async ({ user }) => {
    permitir(user, 'ventasSemana');
    const { rows } = await query(`SELECT c.medio, MAX(c.tipo) AS auto, t.tipo AS fijo, SUM(c.monto)::float AS monto, MAX(c.fecha)::text AS ultimo
      FROM ventas_imp_cobros c LEFT JOIN ventas_medios_tipo t ON t.medio = c.medio GROUP BY c.medio, t.tipo ORDER BY SUM(c.monto) DESC`);
    return { tipos: TIPOS, medios: rows.map((r) => ({ medio: r.medio, auto: tipoDe(r.medio), fijo: r.fijo || null, monto: num(r.monto), ultimo: r.ultimo })) };
  });
  route('PUT', '/api/ventas-semana/medios', async ({ user, body }) => {
    permitir(user, 'ventasSemana');
    const medio = String(body.medio || '').slice(0, 60); if (!medio) fail(400, 'Falta el medio de pago');
    if (!body.tipo) { await query('DELETE FROM ventas_medios_tipo WHERE medio = $1', [medio]); return { ok: true }; }
    if (!TIPOS.some((t) => t.k === body.tipo)) fail(400, 'Tipo de cobro inválido');
    await query('INSERT INTO ventas_medios_tipo (medio, tipo) VALUES ($1,$2) ON CONFLICT (medio) DO UPDATE SET tipo = EXCLUDED.tipo', [medio, body.tipo]);
    return { ok: true };
  });

  // Importación desde un archivo CSV (por ejemplo el reporte de cobros exportado de Fudo): fecha, medio de pago y monto
  route('POST', '/api/ventas-semana/csv', async ({ user, body }) => {
    permitir(user, 'ventasSemana');
    const suc = toInt(body.sucursal_id); const sucs = await sucursalesDe(user); if (!sucs.some((s) => s.id === suc)) fail(400, 'Elegí el local de estas ventas');
    const filas = parseCSV(String(body.texto || '').slice(0, 5e6)); if (filas.length < 2) fail(400, 'El archivo está vacío');
    const norm = (h) => sinAcento(h).trim();
    const cab = filas[0].map(norm);
    const col = (...re) => cab.findIndex((h) => re.some((r) => r.test(h)));
    const cF = col(/^fecha/, /^date/, /^dia$/, /cerrad/, /creado/), cM = col(/medio/, /forma de pago/, /metodo/, /^pago$/, /payment/, /tipo de pago/), cT = col(/^monto/, /importe/, /^total/, /amount/, /cobrado/);
    if (cF < 0 || cM < 0 || cT < 0) fail(400, `No encontré las columnas de fecha, medio de pago y monto. Columnas del archivo: ${filas[0].join(', ').slice(0, 200)}`);
    const pagos = new Map(), dias = new Map(); let leidas = 0, malas = 0;
    const aNum = (v) => { let t = String(v || '').replace(/[$\s]/g, ''); if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, ''); return Number(t); };
    for (const f of filas.slice(1)) {
      const raw = String(f[cF] || '').trim(); let iso = null;
      let m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:[ T](\d{1,2}):(\d{2}))?/.exec(raw);
      if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; iso = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; if (m[4] !== undefined && Number(m[4]) < CORTE_H) iso = sumarDias(iso, -1); }
      else if ((m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(raw))) { iso = `${m[1]}-${m[2]}-${m[3]}`; if (m[4] !== undefined && Number(m[4]) < CORTE_H) iso = sumarDias(iso, -1); }
      const monto = aNum(f[cT]);
      if (!iso || !fechaOk(iso) || !Number.isFinite(monto) || !monto) { malas++; continue; }
      const medio = String(f[cM] || '').trim() || 'Sin medio';
      const k = iso + '|' + medio; const x = pagos.get(k) || { monto: 0, cobros: 0 }; x.monto += monto; x.cobros++; pagos.set(k, x);
      const d = dias.get(iso) || { tickets: 0, total: 0 }; d.tickets++; d.total += monto; dias.set(iso, d); leidas++;
    }
    if (!leidas) fail(400, 'No pude leer ninguna fila con fecha y monto');
    const fechas = [...dias.keys()].sort(); const desdeF = fechas[0], hastaF = fechas[fechas.length - 1];
    await guardar(suc, 'CSV', desdeF, hastaF, pagos, dias);
    await query('INSERT INTO ventas_imp_log (desde, hasta, origen, usuario_id, resultado) VALUES ($1,$2,$3,$4,$5)', [desdeF, hastaF, 'CSV', user.id, JSON.stringify([{ sucursal_id: suc, filas: leidas, descartadas: malas }])]);
    return { desde: desdeF, hasta: hastaF, filas: leidas, descartadas: malas, total: Math.round([...pagos.values()].reduce((a, x) => a + x.monto, 0)) };
  });

  // Importación automática: cada 6 h, los últimos 3 días (si Fudo está configurado)
  const minutos = Number(process.env.FUDO_SYNC_MINUTES ?? 30);
  if (minutos > 0 && fudo.cuentasTablero().length) {
    const correr = () => { const h = hoyBA(); importarFudo(sumarDias(h, -2), h, null, 'AUTO').catch((e) => console.error('Importación de ventas:', e.message)); };
    setTimeout(correr, 90e3); setInterval(correr, 6 * 3600e3);
  }
};
module.exports.tipoDe = tipoDe;
