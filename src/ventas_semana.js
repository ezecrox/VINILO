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

// ---------- gastos de Fudo (para el punto de equilibrio) ----------
async function leerGastos(get, desdeF, hastaF) {
  const cats = new Map();   // id -> { nombre, financiera, madre }
  for (const pg of await paginar(get, '/expense-categories', { 'fields[expenseCategory]': 'name,financialCategory,parentCategory,active' }, new Date(0), 5))
    for (const c of pg.data) { const a = c.attributes || {}; cats.set(String(c.id), { nombre: String(a.name || `Categoría ${c.id}`), financiera: a.financialCategory || null, madre: relId(c, 'parentCategory') }); }
  const nombreCat = (id) => { const c = cats.get(id); if (!c) return { nombre: 'Sin categoría', financiera: null }; const m = c.madre && cats.get(c.madre);
    return { nombre: (m ? `${m.nombre} › ${c.nombre}` : c.nombre).slice(0, 80), financiera: c.financiera || (m && m.financiera) || null }; };
  let paginas;
  const params = (conRel) => ({ 'fields[expense]': conRel ? 'amount,canceled,createdAt,date,description,expenseCategory' : 'amount,canceled,createdAt,date,description' });
  try { paginas = await paginar(get, '/expenses', params(true), inicioDe(sumarDias(desdeF, -40))); }
  catch (e) { if (/HTTP 400/.test(e.message)) paginas = await paginar(get, '/expenses', params(false), inicioDe(sumarDias(desdeF, -40))); else throw e; }
  const out = new Map(); let leidos = 0;   // fecha|categoria -> { monto, gastos, financiera }
  for (const pg of paginas) for (const x of pg.data) {
    const a = x.attributes || {}; if (a.canceled === true) continue;
    const f = String(a.date || '').slice(0, 10) || (a.createdAt ? jornada(a.createdAt) : ''); if (!fechaOk(f) || f < desdeF || f > hastaF) continue;
    const monto = num(a.amount); if (!monto) continue;
    const c = nombreCat(relId(x, 'expenseCategory'));
    const k = f + '|' + c.nombre; const v = out.get(k) || { monto: 0, gastos: 0, financiera: c.financiera }; v.monto += monto; v.gastos++; out.set(k, v); leidos++;
  }
  return { gastos: out, leidos };
}
// tipo por defecto de una categoría de gasto: la mercadería es variable; inversiones y retiros no cuentan; el resto es fijo
const tipoGasto = (cat, fin) => (/GOODS|PURCHASE|MERCADER|COST/i.test(fin || '') ? 'VARIABLE' : /INVEST|CAPEX|WITHDRAW|DIVIDEND|RETIRO/i.test(fin || '') || /inversi[oó]n|retiro de socio|retiros? socios?|dividend/i.test(sinAcento(cat)) ? 'NO' : 'FIJO');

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
        let gastosInfo = null;
        try {
          const g = await leerGastos(c.get, desdeF, hastaF);
          await tx(async (db) => {
            await db.query('DELETE FROM ventas_imp_gastos WHERE sucursal_id = $1 AND fecha BETWEEN $2 AND $3', [suc, desdeF, hastaF]);
            for (const [k, v] of g.gastos) await db.query('INSERT INTO ventas_imp_gastos (fecha, sucursal_id, categoria, financiera, monto, gastos) VALUES ($1,$2,$3,$4,$5,$6)', [k.slice(0, 10), suc, k.slice(11), v.financiera, Math.round(v.monto * 100) / 100, v.gastos]);
          });
          gastosInfo = { gastos: g.leidos, total: Math.round([...g.gastos.values()].reduce((a2, x) => a2 + x.monto, 0)) };
        } catch (e) { gastosInfo = { error: e.message }; }
        out.push({ cuenta: c.nombre, sucursal_id: suc, cobros: r.leidos, dias: r.dias.size, total: Math.round([...r.pagos.values()].reduce((a, x) => a + x.monto, 0)), ventas: Math.round([...r.dias.values()].reduce((a, x) => a + x.total, 0)), sin_detalle: !r.conPagos, diag: r.diag, gastos: gastosInfo });
        console.log(`Ventas importadas ${c.nombre} ${desdeF} a ${hastaF}:`, JSON.stringify(out[out.length - 1]));
      } catch (e) { out.push({ cuenta: c.nombre, sucursal_id: suc, error: e.message }); }
    }
    await query('INSERT INTO ventas_imp_log (desde, hasta, origen, usuario_id, resultado) VALUES ($1,$2,$3,$4,$5)', [desdeF, hastaF, origen, usuario || null, JSON.stringify(out)]);
    return out;
  }

  // ---------- semana ----------
  async function semana(lunes, sucs) {
    const domingo = sumarDias(lunes, 6), lista = sucs.join(','), hoy = hoyBA();
    const mesIni = (() => { const d = new Date(hoy.slice(0, 7) + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 6); return d.toISOString().slice(0, 10); })();
    const desde8 = [sumarDias(lunes, -7 * 26), mesIni].sort()[0], hasta8 = [domingo, hoy].sort()[1];
    const { rows: imp } = await query(`SELECT fecha::text AS fecha, sucursal_id, fuente, tipo, medio, SUM(monto)::float AS monto FROM ventas_imp_cobros
      WHERE fecha BETWEEN $1 AND $2 AND sucursal_id = ANY(string_to_array($3, ',')::int[]) GROUP BY 1,2,3,4,5`, [desde8, hasta8, lista]);
    const { rows: impD } = await query("SELECT fecha::text AS fecha, sucursal_id, fuente, tickets, total::float AS total FROM ventas_imp_dias WHERE fecha BETWEEN $1 AND $2 AND sucursal_id = ANY(string_to_array($3, ',')::int[])", [desde8, hasta8, lista]);
    // cobros de la app (POS), por jornada
    const { rows: app } = await query(`SELECT to_char((p.creado_en AT TIME ZONE '${TZ}') - interval '${CORTE_H} hours', 'YYYY-MM-DD') AS fecha, p.sucursal_id, m.tipo, m.nombre AS medio, SUM(p.monto - p.vuelto)::float AS monto
      FROM pos_pagos p JOIN pos_medios m ON m.id = p.medio_id WHERE NOT p.anulado AND p.tipo = 'VENTA' AND p.sucursal_id = ANY(string_to_array($3, ',')::int[])
        AND p.creado_en >= $1 AND p.creado_en < $2 GROUP BY 1,2,3,4`, [inicioDe(desde8).toISOString(), inicioDe(sumarDias(hasta8, 1)).toISOString(), lista]);
    const { rows: appD } = await query(`SELECT to_char((cerrada_en AT TIME ZONE '${TZ}') - interval '${CORTE_H} hours', 'YYYY-MM-DD') AS fecha, sucursal_id, COUNT(*)::int AS tickets
      FROM pos_ventas WHERE estado = 'CERRADA' AND sucursal_id = ANY(string_to_array($3, ',')::int[]) AND cerrada_en >= $1 AND cerrada_en < $2 GROUP BY 1,2`, [inicioDe(desde8).toISOString(), inicioDe(sumarDias(hasta8, 1)).toISOString(), lista]).catch(() => ({ rows: [] }));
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
    // ---- índice tipo bolsa: 26 semanas completas + la semana en curso, por local ----
    const lunesHoy = lunesDe(hoy);
    const indice = []; for (let w = 26; w >= 0; w--) { const l = sumarDias(lunesHoy, -7 * w), porSuc = {}; for (const s2 of sucs) { let t = 0; for (let i = 0; i < 7; i++) { const c = celdas.get(sumarDias(l, i) + '|' + s2); if (c) t += c.total; } porSuc[s2] = Math.round(t); }
      const diasCorridos = l === lunesHoy ? Math.max(1, Math.round((Date.parse(hoy) - Date.parse(l)) / 864e5)) : 7;   // la semana en curso se cuenta hasta ayer
      indice.push({ lunes: l, porSuc, dias: diasCorridos, en_curso: l === lunesHoy }); }
    // La semana en curso se proyecta según cuánto pesa cada día en una semana típica de ese local
    // (no "lo que va ÷ días × 7": el lunes vende mucho menos que el sábado)
    { const cur = indice[indice.length - 1], peso = {};
      for (const s2 of sucs) {
        const dia = [0, 0, 0, 0, 0, 0, 0]; let tot = 0;
        for (const w of indice) { if (w.en_curso) continue; for (let i = 0; i < 7; i++) { const c = celdas.get(sumarDias(w.lunes, i) + '|' + s2); if (c) { dia[i] += c.total; tot += c.total; } } }
        peso[s2] = tot > 0 ? dia.map((x) => x / tot) : null;
      }
      cur.proy = {}; cur.fraccion = {};
      for (const s2 of sucs) {
        const p = peso[s2]; const f = p ? p.slice(0, cur.dias).reduce((a, x) => a + x, 0) : cur.dias / 7;
        cur.fraccion[s2] = Math.round(f * 1000) / 1000;
        cur.proy[s2] = f >= 0.05 ? Math.round(cur.porSuc[s2] / f) : null;   // con muy poca semana corrida no se proyecta
      } }
    const { rows: ipc } = await query("SELECT mes, var_pct::float AS var_pct, fuente FROM ipc_mensual ORDER BY mes").catch(() => ({ rows: [] }));
    // ---- punto de equilibrio: 6 meses completos + el mes en curso ----
    const { rows: gas } = await query(`SELECT to_char(fecha, 'YYYY-MM') AS mes, sucursal_id, categoria, MAX(financiera) AS financiera, SUM(monto)::float AS monto FROM ventas_imp_gastos
      WHERE fecha >= $1 AND sucursal_id = ANY(string_to_array($2, ',')::int[]) GROUP BY 1,2,3`, [mesIni, lista]).catch(() => ({ rows: [] }));
    const { rows: gtipo } = await query('SELECT categoria, tipo FROM ventas_gasto_tipo').catch(() => ({ rows: [] }));
    const tipoFijoG = new Map(gtipo.map((g) => [g.categoria, g.tipo]));
    const { rows: cfg } = await query("SELECT sucursal_id, fijos_extra::float AS fijos_extra FROM ventas_pe_config WHERE sucursal_id = ANY(string_to_array($1, ',')::int[])", [lista]).catch(() => ({ rows: [] }));
    const meses = []; { const d = new Date(mesIni + 'T12:00:00Z'); for (let k = 0; k < 7; k++) { meses.push(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() + 1); } }
    const mesesOut = meses.map((m) => {
      const porSuc = {};
      for (const s2 of sucs) {
        let ventas = 0, diasCon = 0; for (const [k, c] of celdas) if (k.startsWith(m) && k.endsWith('|' + s2)) { ventas += c.total; if (c.total) diasCon++; }
        const o = { ventas: Math.round(ventas), dias_con_ventas: diasCon, variable: 0, fijo: 0, no: 0 };
        for (const g of gas) if (g.mes === m && Number(g.sucursal_id) === s2) { const t = tipoFijoG.get(g.categoria) || tipoGasto(g.categoria, g.financiera); o[t === 'VARIABLE' ? 'variable' : t === 'FIJO' ? 'fijo' : 'no'] += num(g.monto); }
        o.variable = Math.round(o.variable); o.fijo = Math.round(o.fijo); o.no = Math.round(o.no); porSuc[s2] = o;
      }
      const dm = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
      return { mes: m, dias_mes: dm, en_curso: m === hoy.slice(0, 7), dias_corridos: m === hoy.slice(0, 7) ? Math.max(1, Number(hoy.slice(8)) - 1) : dm, porSuc };
    });
    const categorias = [...new Set(gas.map((g) => g.categoria))].map((c) => { const g = gas.find((x) => x.categoria === c); const auto = tipoGasto(c, g.financiera);
      return { categoria: c, financiera: g.financiera, auto, fijo: tipoFijoG.get(c) || null, monto: Math.round(gas.filter((x) => x.categoria === c).reduce((a2, x) => a2 + num(x.monto), 0)) }; }).sort((a2, b2) => b2.monto - a2.monto);
    const equilibrio = { meses: mesesOut, categorias, fijos_extra: Object.fromEntries(sucs.map((s2) => [s2, num((cfg.find((c) => Number(c.sucursal_id) === s2) || {}).fijos_extra)])) };
    return { dias, tendencia, indice, equilibrio, ipc: ipc.map((r) => ({ mes: String(r.mes).trim(), var_pct: num(r.var_pct), fuente: r.fuente })) };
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

  // Punto de equilibrio: tipo de cada categoría de gasto y gastos fijos que no están en Fudo
  route('PUT', '/api/ventas-semana/equilibrio', async ({ user, body }) => {
    permitir(user, 'ventasSemana');
    if (body.categoria !== undefined) {
      const cat = String(body.categoria || '').slice(0, 80); if (!cat) fail(400, 'Falta la categoría');
      if (!body.tipo) await query('DELETE FROM ventas_gasto_tipo WHERE categoria = $1', [cat]);
      else { if (!['VARIABLE', 'FIJO', 'NO'].includes(body.tipo)) fail(400, 'Tipo inválido'); await query('INSERT INTO ventas_gasto_tipo (categoria, tipo) VALUES ($1,$2) ON CONFLICT (categoria) DO UPDATE SET tipo = EXCLUDED.tipo', [cat, body.tipo]); }
    }
    if (body.sucursal_id !== undefined) {
      const suc = toInt(body.sucursal_id); const sucs = await sucursalesDe(user); if (!sucs.some((x) => x.id === suc)) fail(400, 'Local inválido');
      const v = Math.max(0, Math.min(1e11, Number(body.fijos_extra) || 0));
      await query('INSERT INTO ventas_pe_config (sucursal_id, fijos_extra) VALUES ($1,$2) ON CONFLICT (sucursal_id) DO UPDATE SET fijos_extra = EXCLUDED.fijos_extra', [suc, v]);
    }
    return { ok: true };
  });

  // Inflación mensual para el Índice Vinilo ajustado
  route('PUT', '/api/ventas-semana/ipc', async ({ user, body }) => {
    permitir(user, 'ventasSemana');
    const mes = String(body.mes || ''); if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(mes)) fail(400, 'Mes inválido');
    if (body.var_pct === null || body.var_pct === '') { await query('DELETE FROM ipc_mensual WHERE mes = $1', [mes]); return { ok: true }; }
    const v = Number(String(body.var_pct).replace(',', '.')); if (!Number.isFinite(v) || v < -10 || v > 50) fail(400, 'Poné el porcentaje del mes (por ejemplo 1,5)');
    await query("INSERT INTO ipc_mensual (mes, var_pct, fuente) VALUES ($1,$2,'MANUAL') ON CONFLICT (mes) DO UPDATE SET var_pct = EXCLUDED.var_pct, fuente = 'MANUAL', actualizado_en = now()", [mes, v]);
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

  module.exports.importarFudo = importarFudo;
  // Al arrancar: si faltan datos de los últimos 6 meses (ventas o gastos), se traen de Fudo en tramos
  async function completarSemestre() {
    const h = hoyBA(), desde = sumarDias(h, -200);
    const { rows } = await query('SELECT (SELECT MIN(fecha)::text FROM ventas_imp_cobros) AS v, (SELECT MIN(fecha)::text FROM ventas_imp_gastos) AS g');
    const v = rows[0] && rows[0].v, g = rows[0] && rows[0].g;
    if (v && v <= sumarDias(desde, 7) && g && g <= sumarDias(desde, 7)) return;
    for (let d = desde; d <= h; d = sumarDias(d, 100)) { const hasta = [sumarDias(d, 99), h].sort()[0]; await importarFudo(d, hasta, null, 'AUTO'); }
    console.log('Ventas y gastos: últimos 6 meses completados desde Fudo');
  }
  // Importación automática: cada 6 h, los últimos 3 días (si Fudo está configurado)
  const minutos = Number(process.env.FUDO_SYNC_MINUTES ?? 30);
  if (minutos > 0 && fudo.cuentasTablero().length) {
    const correr = () => { const h = hoyBA(); importarFudo(sumarDias(h, -2), h, null, 'AUTO').catch((e) => console.error('Importación de ventas:', e.message)); };
    setTimeout(() => completarSemestre().catch((e) => console.error('Completar 6 meses:', e.message)).finally(correr), 90e3); setInterval(correr, 6 * 3600e3);
  }
};
module.exports.tipoDe = tipoDe;
module.exports.tipoGasto = tipoGasto;
