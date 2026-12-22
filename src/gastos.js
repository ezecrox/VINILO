// Cargar gastos desde una foto: se saca una foto del ticket o la factura, la app lee los datos
// (el QR de ARCA de las facturas electrónicas y, si hay ANTHROPIC_API_KEY, la IA lee cualquier ticket)
// y crea el gasto en la cuenta de Fudo del local (POST /expenses). La foto queda guardada en la app.
const fudo = require('./fudo');
const { tipoDe } = require('./ventas_semana');
const { interpretarTicket } = require('./ticket_texto');

const IA_URL = process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1/messages';
const IA_MODELO_DEF = 'claude-sonnet-5-5';
const iaDisponible = () => !!process.env.ANTHROPIC_API_KEY;
const MAX_FOTO = 6 * 1024 * 1024;
const MIMES = ['image/jpeg', 'image/png', 'image/webp'];

const normNombre = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const soloDig = (s) => String(s || '').replace(/\D/g, '');
const fechaOk = (f) => /^\d{4}-\d{2}-\d{2}$/.test(String(f || ''));
const hoyAR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
const relId = (x, rel) => { const d = x.relationships && x.relationships[rel] && x.relationships[rel].data; return d && !Array.isArray(d) ? String(d.id) : null; };

// ---------- QR de ARCA (facturas electrónicas) ----------
// https://www.afip.gob.ar/fe/qr/?p=<JSON en base64> con fecha, cuit, ptoVta, tipoCmp, nroCmp, importe, moneda…
const TIPOS_CMP = { 1: 'Factura A', 2: 'Nota de débito A', 3: 'Nota de crédito A', 6: 'Factura B', 7: 'Nota de débito B', 8: 'Nota de crédito B',
  11: 'Factura C', 12: 'Nota de débito C', 13: 'Nota de crédito C', 51: 'Factura M', 81: 'Tique factura A', 82: 'Tique factura B', 83: 'Tique',
  111: 'Tique factura C', 201: 'Factura de crédito A', 206: 'Factura de crédito B', 211: 'Factura de crédito C' };
const ES_NC = new Set([3, 8, 13, 53, 113, 203, 208, 213]);
function leerQrArca(txt) {
  try {
    const s = String(txt || '').trim();
    const m = /[?&]p=([^&#\s]+)/.exec(s); if (!m || !/afip|arca/i.test(s)) return null;
    const j = JSON.parse(Buffer.from(decodeURIComponent(m[1]).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    const tipo = Number(j.tipoCmp);
    return {
      fecha: fechaOk(j.fecha) ? j.fecha : null, cuit: soloDig(j.cuit) || null,
      numero: j.nroCmp ? `${String(j.ptoVta || 0).padStart(5, '0')}-${String(j.nroCmp).padStart(8, '0')}` : null,
      tipo: TIPOS_CMP[tipo] || (tipo ? `Comprobante tipo ${tipo}` : null), nota_credito: ES_NC.has(tipo),
      total: Number(j.importe) || null, moneda: j.moneda || 'PES', cotizacion: Number(j.ctz) || 1,
    };
  } catch (_) { return null; }
}

// ---------- Datos de cada cuenta de Fudo (categorías, medios, proveedores, cajas). Caché de 10 min. ----------
async function todo(get, path, extra = {}, maxPag = 20) {
  const out = [];
  for (let page = 1; page <= maxPag; page++) {
    const d = await get(path, { 'page[size]': 100, 'page[number]': page, ...extra });
    const lote = Array.isArray(d.data) ? d.data : []; out.push(...lote);
    if (lote.length < 100) break;
  }
  return out;
}
// Igual que todo() pero junta también los "included" (los pagos de cada gasto)
async function todoConIncluidos(get, path, extra = {}, maxPag = 30) {
  const data = [], included = [];
  for (let page = 1; page <= maxPag; page++) {
    const d = await get(path, { 'page[size]': 100, 'page[number]': page, ...extra });
    const lote = Array.isArray(d.data) ? d.data : []; data.push(...lote);
    if (Array.isArray(d.included)) included.push(...d.included);
    if (lote.length < 100) break;
  }
  return { data, included };
}
// Gastos con lo pagado de cada uno (pagos parciales incluidos). Si Fudo no acepta include, se usa el estado.
// En Fudo un gasto "a pagar" lleva un pago con el medio Cuenta corriente: ese no es un pago, es la deuda
const esCtaCte = (m) => !!m && (m.kind === 'HOUSE-ACCOUNT' || m.code === 'house-account' || /cta\.?\s*cte|cuenta\s*corriente/i.test(m.nombre || ''));
async function gastosConPagos(c, filtros, medios = []) {
  const ctaCte = new Set(medios.filter(esCtaCte).map((m) => m.id));
  const campos = 'amount,canceled,date,description,dueDate,paymentDate,receiptNumber,status,expenseCategory,provider,paymentMethod,payments';
  let r, conPagos = true;
  try { r = await todoConIncluidos(c.get, '/expenses', { ...filtros, 'fields[expense]': campos, include: 'payments' }); }
  catch (e) {
    if (!/HTTP 400/.test(e.message)) throw e;
    conPagos = false; r = await todoConIncluidos(c.get, '/expenses', { ...filtros, 'fields[expense]': campos.replace(',payments', '') });
  }
  const pagos = new Map();
  for (const x of r.included) {
    if (!/payment/i.test(x.type || '')) continue; const a = x.attributes || {};
    pagos.set(String(x.id), { monto: Number(a.amount) || 0, anulado: !!a.canceled, fecha: String(a.paidAt || a.paid_at || a.createdAt || a.created_at || '').slice(0, 10) || null, medio_id: relId(x, 'paymentMethod') });
  }
  return r.data.filter((x) => !(x.attributes || {}).canceled).map((x) => {
    const a = x.attributes || {}, monto = Number(a.amount) || 0;
    const rel = x.relationships && x.relationships.payments && x.relationships.payments.data;
    const todos = (Array.isArray(rel) ? rel : []).map((p) => pagos.get(String(p.id))).filter((p) => p && !p.anulado);
    const ps = todos.filter((p) => !ctaCte.has(p.medio_id));
    const medioGasto = relId(x, 'paymentMethod');
    // Lo pagado sale de los pagos reales (no de cuenta corriente). Si el gasto no trae pagos: a cuenta corriente = nada pagado; si no, pagado en el momento.
    let pagado;
    if (conPagos && todos.length) pagado = ps.reduce((t, p) => t + p.monto, 0);
    else if (medioGasto && ctaCte.has(medioGasto)) pagado = 0;
    else if (conPagos && !todos.length && a.status === 'UNPAID') pagado = 0;
    else if (!conPagos) pagado = a.status === 'UNPAID' ? 0 : monto;
    else pagado = monto;
    return { fudo_id: String(x.id), fecha: a.date, monto, pagado, saldo: Math.round((monto - pagado) * 100) / 100, estado: a.status || null,
      vence: a.dueDate || (a.status === 'UNPAID' ? a.paymentDate : null) || null, comprobante: a.receiptNumber || null, descripcion: a.description || '',
      proveedor_id: relId(x, 'provider'), categoria_id: relId(x, 'expenseCategory'), medio_id: relId(x, 'paymentMethod'), pagos: ps };
  });
}
const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
// Cuenta corriente sin imputación: saldo = todo lo comprado − todo lo pagado (sin importar el estado de cada gasto).
// Para la antigüedad y los vencimientos, los pagos se aplican a las compras más viejas primero.
function abiertoFIFO(gastos) {
  const orden = [...gastos].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  let pagos = orden.reduce((t, g) => t + g.pagado, 0);
  return orden.map((g) => { const aplicado = Math.min(g.monto, Math.max(0, pagos)); pagos -= aplicado; return { ...g, abierto: Math.round((g.monto - aplicado) * 100) / 100 }; }).filter((g) => g.abierto > 0.5);
}
const CC_MESES = () => Math.min(Math.max(Number(process.env.CTACTE_MESES) || 18, 1), 60);
const ccCache = new Map();
// Un gasto cargado como pago al proveedor (categoría o descripción "pago a proveedor", "pago a cuenta", "cancelación"…) es solo un pago, no una compra
const ES_PAGO = /\bpagos? (a|al|de) (proveedor|cuenta|cta|factura|saldo)|\bpago a cuenta\b|\bcancelaci[oó]n\b|\bentrega a cuenta\b/i;
async function gastosCtaCte(c, cat, hoy, provId) {
  const medios = cat.medios, catN = new Map((cat.categorias || []).map((x) => [x.id, x.nombre]));
  const desde = new Date(Date.parse(hoy) - CC_MESES() * 30.5 * 86400000).toISOString().slice(0, 10);
  const k = `${c.id}|${provId || '*'}|${desde}`; const h = ccCache.get(k);
  if (h && h.t > Date.now() - 3 * 60000) return { desde, gastos: h.v };
  const f = { 'filter[date]': `and(gte.${desde},lte.${hoy})` }; if (provId) f['filter[providerId]'] = `eq.${provId}`;
  const v = (await gastosConPagos(c, f, medios)).map((g) => (ES_PAGO.test(`${catN.get(g.categoria_id) || ''} ${g.descripcion || ''}`) ? { ...g, monto: 0, es_pago: true } : g));
  ccCache.set(k, { t: Date.now(), v }); return { desde, gastos: v };
}

const cache = {};
async function catalogo(c) {
  if (cache[c.id] && cache[c.id].t > Date.now() - 600000) return cache[c.id].v;
  const [cats, medios, provs, cajas] = await Promise.all([
    todo(c.get, '/expense-categories', { 'fields[expenseCategory]': 'name,financialCategory,parentCategory,active' }),
    todo(c.get, '/payment-methods', {}),
    todo(c.get, '/providers', {}),
    todo(c.get, '/cash-registers', {}, 2).catch(() => []),
  ]);
  const porId = new Map(cats.map((x) => [String(x.id), x]));
  const nombreCat = (x) => { const a = x.attributes || {}, m = porId.get(relId(x, 'parentCategory')); return (m ? `${(m.attributes || {}).name} › ${a.name}` : String(a.name || '')).slice(0, 80); };
  const madres = new Set(cats.map((x) => relId(x, 'parentCategory')).filter(Boolean));
  const v = {
    categorias: cats.filter((x) => (x.attributes || {}).active !== false && x.attributes && x.attributes.name)
      .map((x) => ({ id: String(x.id), nombre: nombreCat(x), financiera: x.attributes.financialCategory || null, madre: madres.has(String(x.id)) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    medios: medios.filter((x) => (x.attributes || {}).active !== false && !/fudo_?pay/i.test((x.attributes || {}).code || ''))
      .map((x) => ({ id: String(x.id), nombre: String(x.attributes.name || ''), kind: x.attributes.kind || null, code: x.attributes.code || null })),
    proveedores: provs.filter((x) => (x.attributes || {}).active !== false && x.attributes && x.attributes.name)
      .map((x) => ({ id: String(x.id), nombre: String(x.attributes.name).trim(), cuit: soloDig(x.attributes.fiscalNumber) || null }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    cajas: cajas.map((x) => ({ id: String(x.id), nombre: String((x.attributes || {}).name || `Caja ${x.id}`) })),
  };
  cache[c.id] = { t: Date.now(), v };
  return v;
}

// Proveedor de Fudo que corresponde al CUIT o al nombre leído
function buscarProveedor(provs, cuit, nombre) {
  const c = soloDig(cuit);
  if (c.length >= 10) { const p = provs.find((x) => x.cuit && x.cuit === c); if (p) return p; }
  const n = normNombre(nombre); if (n.length < 3) return null;
  return provs.find((x) => normNombre(x.nombre) === n)
    || provs.find((x) => { const m = normNombre(x.nombre); return m.length >= 4 && (n.includes(m) || m.includes(n)); }) || null;
}

// Medio de pago de Fudo que corresponde a lo que dice el comprobante ("EFECTIVO", "Tarjeta de débito"…)
function medioPorTexto(medios, texto) {
  if (!texto) return null;
  const n = normNombre(texto); const exacto = medios.find((m) => normNombre(m.nombre) === n); if (exacto) return exacto.id;
  const t = tipoDe(texto); if (t === 'OTRO') return null;
  const m = medios.find((x) => tipoDe(x.nombre) === t); return m ? m.id : null;
}

// ---------- Lectura con IA ----------
function sacarJSON(t) { const i = t.indexOf('{'), j = t.lastIndexOf('}'); if (i < 0 || j < i) throw new Error('La IA no devolvió datos'); return JSON.parse(t.slice(i, j + 1)); }
async function leerConIA(base64, mime, cat) {
  const lista = (xs, f) => xs.map(f).join('\n');
  const texto = `Esta es la foto de un comprobante de gasto de un bar en Argentina (ticket, factura, remito o recibo).
Leé los datos y respondé SOLO con un JSON, sin texto alrededor, con esta forma:
{"es_comprobante": true, "proveedor": "razón social o nombre del comercio", "cuit": "solo números o null", "tipo": "Factura A/B/C, Tique, Remito, Recibo… o null",
 "numero": "número de comprobante tal como figura (ej. 00003-00012345) o null", "fecha": "AAAA-MM-DD o null", "vencimiento": "AAAA-MM-DD o null",
 "total": número con decimales (el TOTAL final a pagar, sin separador de miles) o null, "medio_pago": "como figura (efectivo, tarjeta, transferencia, cuenta corriente…) o null",
 "items": [{"detalle": "...", "importe": número}], "descripcion": "resumen corto de lo que se compró (máx. 100 caracteres)",
 "categoria_id": "id de la categoría de la lista que mejor corresponde, o null", "proveedor_id": "id del proveedor de la lista si es el mismo comercio, o null",
 "medio_id": "id del medio de pago de la lista si figura en el comprobante, o null", "confianza": "alta|media|baja", "notas": "algo dudoso o ilegible, o null"}
Si la foto no es un comprobante, poné "es_comprobante": false. Las fechas argentinas vienen como día/mes/año. No inventes datos: si algo no se lee, null.
Como máximo 15 items.

Categorías de gastos (id: nombre [tipo]):
${lista(cat.categorias, (c) => `${c.id}: ${c.nombre}${c.financiera ? ` [${c.financiera}]` : ''}`)}

Proveedores (id: nombre · CUIT):
${lista(cat.proveedores, (p) => `${p.id}: ${p.nombre}${p.cuit ? ' · ' + p.cuit : ''}`)}

Medios de pago (id: nombre):
${lista(cat.medios, (m) => `${m.id}: ${m.nombre}`)}`;
  const res = await fetch(IA_URL, {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: process.env.GASTOS_MODEL || IA_MODELO_DEF, max_tokens: 2000, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mime, data: base64 } }, { type: 'text', text: texto }] }] }),
    signal: AbortSignal.timeout(90000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`La IA respondió HTTP ${res.status}${body && body.error ? ': ' + String(body.error.message || '').slice(0, 160) : ''}`);
  const t = ((body && body.content) || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  return sacarJSON(t);
}

// Lo que se cargó antes para ese proveedor en Fudo (categoría y medio de pago del último gasto)
async function historialProveedor(c, provId) {
  try {
    const d = await c.get('/expenses', { 'page[size]': 5, sort: '-id', 'filter[providerId]': `eq.${provId}`, 'fields[expense]': 'amount,date,canceled,expenseCategory,paymentMethod' });
    const x = (d.data || []).find((e) => !(e.attributes || {}).canceled);
    return x ? { categoria_id: relId(x, 'expenseCategory'), medio_id: relId(x, 'paymentMethod') } : null;
  } catch (_) { return null; }
}

// Gastos que ya están en Fudo para ese proveedor y fecha con el mismo monto o comprobante
async function duplicadoEnFudo(c, provId, fecha, monto, numero) {
  if (!provId) return null;
  try {
    const d = await c.get('/expenses', { 'page[size]': 50, 'filter[providerId]': `eq.${provId}`, 'filter[date]': `and(gte.${fecha},lte.${fecha})`, 'fields[expense]': 'amount,date,canceled,receiptNumber' });
    const nn = soloDig(numero);
    return (d.data || []).find((e) => { const a = e.attributes || {}; if (a.canceled) return false;
      return Math.abs(Number(a.amount) - monto) < 0.01 || (nn && soloDig(a.receiptNumber) === nn); }) || null;
  } catch (_) { return null; }
}

module.exports = function registrarGastos({ route, query, fail, permitir, toInt, str }) {
  const permitirAlguno = (user, ...acc) => { if (!acc.some((a) => user.permisos.includes(a))) fail(403, 'No tenés permiso para esta operación'); };
  const cuentasIds = async (user) => (await fudo.cuentasDeUsuario({ query }, user)).map((x) => x.id);
  const nombresCuentas = () => Object.fromEntries(fudo.cuentasTablero().map((x) => [x.id, x.nombre]));
  const leerFoto = (img, max = MAX_FOTO) => { const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(String(img || '')); if (!m) return null;
    if (!MIMES.includes(m[1])) fail(400, 'Formato de imagen no soportado'); if (m[2].length * 0.75 > max) fail(400, 'La foto es demasiado grande'); return { mime: m[1], b64: m[2] }; };
  // un gasto de la app que el usuario puede ver
  async function gastoDe(user, id) {
    const { rows } = await query(`SELECT id, cuenta, estado, fudo_id, creado_por, fecha::text AS fecha, monto, categoria, sucursal_id FROM gastos_foto WHERE id = $1`, [toInt(id)]);
    const g = rows[0]; if (!g) fail(404, 'No existe ese gasto');
    if (!(await cuentasIds(user)).includes(g.cuenta)) fail(403, 'No podés ver este gasto');
    if (!user.permisos.includes('gastos') && Number(g.creado_por) !== Number(user.id)) fail(403, 'Solo podés ver las fotos que subiste vos');
    return g;
  }
  const cuentaDe = async (user, id) => {
    if (!fudo.cuentasTablero().length) fail(400, 'Fudo no está configurado: cargá FUDO_API_KEY y FUDO_API_SECRET en Render.');
    const cs = await fudo.cuentasDeUsuario({ query }, user); if (!cs.length) fail(403, 'Tu sucursal no tiene una cuenta de Fudo asociada');
    return cs.find((x) => x.id === id) || cs[0];
  };

  route('GET', '/api/gastos/opciones', async ({ user, url }) => {
    const q = { cuenta: url.searchParams.get('cuenta') };
    permitirAlguno(user, 'gastos', 'gastosBorrador');
    const cs = await fudo.cuentasDeUsuario({ query }, user);
    const c = await cuentaDe(user, q.cuenta);
    const completo = user.permisos.includes('gastos');
    let cat = { categorias: [], medios: [], proveedores: [], cajas: [] };
    if (completo) { try { cat = await catalogo(c); } catch (e) { fail(502, 'No se pudieron leer los datos de Fudo: ' + e.message); } }
    return { cuentas: cs.map((x) => ({ id: x.id, nombre: x.nombre })), cuenta: c.id, ...cat, ia: iaDisponible(), hoy: hoyAR(), completo };
  });

  // Lee la foto: QR de ARCA (si el celular lo pudo leer) y la IA (si está configurada)
  route('POST', '/api/gastos/leer', async ({ user, body }) => {
    permitir(user, 'gastos');
    const c = await cuentaDe(user, body.cuenta);
    const cat = await catalogo(c);
    const qr = body.qr ? leerQrArca(body.qr) : null;
    let ia = null, aviso = null;
    const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(String(body.imagen || ''));
    if (m && iaDisponible()) {
      if (!MIMES.includes(m[1])) fail(400, 'Formato de imagen no soportado');
      try { ia = await leerConIA(m[2], m[1], cat); } catch (e) { aviso = 'No se pudo leer la foto con IA: ' + e.message; console.warn('Gastos IA:', e.message); }
    }
    // sin IA (o si falló): se interpreta el texto que leyó el celular
    let txt = null;
    const texto = String(body.texto || '').slice(0, 20000);
    if (!ia && texto.trim()) { txt = interpretarTicket(texto, { categorias: cat.categorias, proveedores: cat.proveedores, hoy: hoyAR() }); }
    if (!ia && !txt && !qr && !aviso) aviso = 'No se pudo leer el comprobante: completá los datos a mano.';
    if (txt && !txt.total && !qr) aviso = 'No se encontró el total en el ticket: revisá los datos y completá lo que falte.';
    if (ia && ia.es_comprobante === false) aviso = 'La foto no parece un comprobante. Revisá los datos.';
    if (!ia && txt) ia = txt;
    const d = { ...(ia || {}) };
    if (qr) { for (const k of ['fecha', 'cuit', 'numero', 'tipo', 'total']) if (qr[k]) d[k] = qr[k];
      if (qr.nota_credito) aviso = 'Es una nota de crédito: Fudo no acepta gastos negativos, cargala como corresponda en Fudo.';
      if (qr.moneda && qr.moneda !== 'PES') aviso = `El comprobante está en ${qr.moneda} (cotización ${qr.cotizacion}): revisá el monto en pesos.`; }
    // proveedor: CUIT o nombre contra los proveedores de Fudo; si la IA eligió uno, se respeta salvo que el CUIT diga otro
    const porDatos = buscarProveedor(cat.proveedores, d.cuit, d.proveedor);
    const provIA = d.proveedor_id && cat.proveedores.find((p) => p.id === String(d.proveedor_id));
    const prov = (porDatos && (!provIA || (d.cuit && porDatos.cuit === soloDig(d.cuit)))) ? porDatos : (provIA || porDatos);
    const hist = prov ? await historialProveedor(c, prov.id) : null;
    const valido = (lista, id) => (id && lista.some((x) => x.id === String(id)) ? String(id) : null);
    const sug = {
      proveedor_id: prov ? prov.id : null,
      categoria_id: valido(cat.categorias, hist && hist.categoria_id) || valido(cat.categorias, d.categoria_id),
      medio_id: valido(cat.medios, d.medio_id) || medioPorTexto(cat.medios, d.medio_pago) || valido(cat.medios, hist && hist.medio_id),
      categoria_de: hist && valido(cat.categorias, hist.categoria_id) ? 'historial' : (d.categoria_id ? (txt ? 'texto' : 'ia') : null),
    };
    return { fuente: [qr && 'QR', txt ? 'TEXTO' : ia && 'IA'].filter(Boolean), datos: {
      proveedor: d.proveedor || null, cuit: d.cuit ? soloDig(d.cuit) : null, tipo: d.tipo || null, numero: d.numero ? String(d.numero).slice(0, 45) : null,
      fecha: fechaOk(d.fecha) ? d.fecha : null, vencimiento: fechaOk(d.vencimiento) ? d.vencimiento : null, total: Number(d.total) > 0 ? Math.round(Number(d.total) * 100) / 100 : null,
      medio_pago: d.medio_pago || null, items: Array.isArray(d.items) ? d.items.slice(0, 15) : [], descripcion: d.descripcion ? String(d.descripcion).slice(0, 120) : null,
      confianza: d.confianza || (qr ? 'alta' : null), notas: d.notas || null }, sugerido: sug, aviso };
  });

  // Crea el gasto en Fudo y lo guarda en la app con la foto
  route('POST', '/api/gastos', async ({ user, body }) => {
    permitir(user, 'gastos');
    const c = await cuentaDe(user, body.cuenta);
    const cat = await catalogo(c);
    const fecha = String(body.fecha || ''); if (!fechaOk(fecha)) fail(400, 'Fecha inválida');
    if (fecha > hoyAR()) fail(400, 'La fecha no puede ser futura');
    const monto = Math.round(Number(body.monto) * 100) / 100; if (!(monto > 0) || monto > 99999999.99) fail(400, 'El monto tiene que ser mayor a 0');
    const categoria = cat.categorias.find((x) => x.id === String(body.categoria_id)); if (!categoria) fail(400, 'Elegí la categoría del gasto');
    const medio = body.medio_id ? cat.medios.find((x) => x.id === String(body.medio_id)) : null;
    const prov = body.proveedor_id ? cat.proveedores.find((x) => x.id === String(body.proveedor_id)) : null;
    const caja = body.caja_id ? cat.cajas.find((x) => x.id === String(body.caja_id)) : null;
    const pagado = body.pagado !== false;
    if (pagado && !medio) fail(400, 'Elegí con qué se pagó');
    const vence = body.vence && fechaOk(body.vence) ? body.vence : null;
    const numero = str(body.numero, 45) || null;
    let desc = str(body.descripcion, 255) || '';
    if (!prov && body.proveedor_texto) desc = `${str(body.proveedor_texto, 80)}${body.cuit ? ' (CUIT ' + soloDig(body.cuit) + ')' : ''}${desc ? ' · ' + desc : ''}`;
    desc = desc.slice(0, 255);

    // foto (opcional) y borrador del que sale
    const f = leerFoto(body.imagen); const foto = f ? f.b64 : null, mime = f ? f.mime : null;
    const mini = leerFoto(body.miniatura, 200000);
    let borrador = null;
    if (body.borrador_id) { borrador = await gastoDe(user, body.borrador_id); if (borrador.estado !== 'BORRADOR') fail(409, 'Ese borrador ya se mandó a Fudo'); }

    // duplicados: en la app y en Fudo
    if (!body.forzar) {
      const { rows } = await query(`SELECT id, fudo_id FROM gastos_foto WHERE cuenta = $1 AND estado = 'CREADO' AND ((comprobante IS NOT NULL AND comprobante = $2 AND proveedor_id IS NOT DISTINCT FROM $3) OR (fecha = $4 AND monto = $5 AND proveedor_id IS NOT DISTINCT FROM $3))
        ORDER BY id DESC LIMIT 1`, [c.id, numero, prov ? prov.id : null, fecha, monto]);
      if (rows[0]) fail(409, `Este gasto ya se cargó desde la app (gasto #${rows[0].fudo_id || rows[0].id} de Fudo). ¿Lo cargás igual?`);
      const dup = await duplicadoEnFudo(c, prov && prov.id, fecha, monto, numero);
      if (dup) fail(409, `En Fudo ya hay un gasto de ${prov.nombre} del ${fecha.split('-').reverse().join('/')} por $ ${Number(dup.attributes.amount).toLocaleString('es-AR')} (gasto #${dup.id}). ¿Lo cargás igual?`);
    }

    const attributes = { amount: monto, date: fecha, useInCashCount: !!(pagado && caja), description: desc };
    if (numero) attributes.receiptNumber = numero;
    if (pagado) attributes.paymentDate = fecha; else if (vence) { attributes.paymentDate = vence; attributes.dueDate = vence; }
    const relationships = { expenseCategory: { data: { id: categoria.id, type: 'ExpenseCategory' } } };
    if (medio) relationships.paymentMethod = { data: { id: medio.id, type: 'PaymentMethod' } };
    if (prov) relationships.provider = { data: { id: prov.id, type: 'Provider' } };
    if (pagado && caja) relationships.cashRegister = { data: { id: caja.id, type: 'CashRegister' } };
    const enviar = c.get.enviar || fudo.fudoEnviar;
    let r;
    try { r = await enviar('POST', '/expenses', { data: { type: 'Expense', attributes, relationships } }); } catch (e) { fail(502, 'No se pudo conectar con Fudo: ' + e.message); }
    const sucursal = await fudo.sucursalDeCuenta({ query }, c.id);
    const datos = JSON.stringify({ attributes, relationships, leido: body.leido || null });
    if (!r.ok || !(r.body && r.body.data && r.body.data.id)) {
      const det = typeof r.body === 'string' ? r.body.slice(0, 200) : JSON.stringify((r.body && r.body.errors) || r.body).slice(0, 300);
      console.warn('Gasto a Fudo rechazado:', r.status, det);
      fail(502, `Fudo no aceptó el gasto (HTTP ${r.status})${r.status === 403 ? ': el usuario de Fudo de esta cuenta no tiene permiso para cargar gastos' : det ? ': ' + det : ''}`);
    }
    const fudoId = String(r.body.data.id), estado = (r.body.data.attributes || {}).status || null;
    const vals = [c.id, sucursal, fudoId, fecha, monto, prov ? prov.id : null, (prov ? prov.nombre : str(body.proveedor_texto, 150)) || null, numero, categoria.nombre, medio ? medio.nombre : null, desc || null, pagado, datos, mime, foto, user.id, mini ? mini.b64 : null];
    let rows;
    if (borrador) {
      ({ rows } = await query(`UPDATE gastos_foto SET cuenta = $1, sucursal_id = $2, fudo_id = $3, fecha = $4, monto = $5, proveedor_id = $6, proveedor = $7, comprobante = $8, categoria = $9, medio = $10,
          descripcion = $11, pagado = $12, estado = 'CREADO', datos = $13, mime = COALESCE($14, mime), foto = COALESCE(decode($15, 'base64'), foto), enviado_por = $16, enviado_en = now(), actualizado_en = now(),
          miniatura = COALESCE(decode($17, 'base64'), miniatura) WHERE id = $18 RETURNING id`, [...vals, borrador.id]));
    } else {
      ({ rows } = await query(`INSERT INTO gastos_foto (cuenta, sucursal_id, fudo_id, fecha, monto, proveedor_id, proveedor, comprobante, categoria, medio, descripcion, pagado, estado, datos, mime, foto, creado_por, miniatura, enviado_por, enviado_en)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'CREADO',$13,$14,decode($15, 'base64'),$16,decode($17, 'base64'),$16,now()) RETURNING id`, vals));
    }
    // que el punto de equilibrio lo vea enseguida (la importación automática lo reemplaza con lo de Fudo)
    if (sucursal) await query(`INSERT INTO ventas_imp_gastos (fecha, sucursal_id, categoria, financiera, monto, gastos) VALUES ($1,$2,$3,$4,$5,1)
      ON CONFLICT (fecha, sucursal_id, categoria) DO UPDATE SET monto = ventas_imp_gastos.monto + EXCLUDED.monto, gastos = ventas_imp_gastos.gastos + 1`,
    [fecha, sucursal, categoria.nombre, categoria.financiera]).catch(() => {});
    return { ok: true, id: Number(rows[0].id), fudo_id: fudoId, estado_fudo: estado, cuenta: c.nombre };
  });

  // Listado: borradores, cargados y anulados, con filtros
  route('GET', '/api/gastos', async ({ user, url }) => {
    permitirAlguno(user, 'gastos', 'gastosBorrador');
    const sp = url.searchParams, completo = user.permisos.includes('gastos');
    const estado = ['BORRADOR', 'CREADO', 'ANULADO'].includes(sp.get('estado')) ? sp.get('estado') : null;
    let cs = await cuentasIds(user); if (sp.get('cuenta') && cs.includes(sp.get('cuenta'))) cs = [sp.get('cuenta')];
    const w = ['g.cuenta = ANY(string_to_array($1, \',\'))'], v = [cs.join(',')];
    const add = (cond, val) => { v.push(val); w.push(cond.replace('?', '$' + v.length)); };
    if (estado) add('g.estado = ?', estado);
    if (!completo) add('g.creado_por = ?', user.id);
    if (fechaOk(sp.get('desde'))) add('COALESCE(g.fecha, g.creado_en::date) >= ?', sp.get('desde'));
    if (fechaOk(sp.get('hasta'))) add('COALESCE(g.fecha, g.creado_en::date) <= ?', sp.get('hasta'));
    if (sp.get('q')) { v.push('%' + String(sp.get('q')).slice(0, 60) + '%'); const i = '$' + v.length; w.push(`(g.proveedor ILIKE ${i} OR g.descripcion ILIKE ${i} OR g.comprobante ILIKE ${i} OR g.categoria ILIKE ${i} OR g.nota ILIKE ${i})`); }
    v.push(Math.min(toInt(sp.get('limite')) || 60, 300));
    const { rows } = await query(`SELECT g.id, g.cuenta, g.estado, g.fudo_id, g.fecha::text AS fecha, g.monto, g.proveedor, g.comprobante, g.categoria, g.medio, g.descripcion, g.pagado, g.nota, g.form,
        g.creado_en, g.creado_por AS creado_por_id, u.nombre AS creado_por, e.nombre AS enviado_por, g.enviado_en, (g.foto IS NOT NULL) AS con_foto, encode(g.miniatura, 'base64') AS mini
      FROM gastos_foto g LEFT JOIN usuarios u ON u.id = g.creado_por LEFT JOIN usuarios e ON e.id = g.enviado_por
      WHERE ${w.join(' AND ')} ORDER BY (g.estado = 'BORRADOR') DESC, g.id DESC LIMIT $${v.length}`, v);
    const nombres = nombresCuentas(), b = (x) => x === true || x === 't';
    return rows.map((r) => ({ ...r, id: Number(r.id), monto: r.monto == null ? null : Number(r.monto), cuenta_nombre: nombres[r.cuenta] || r.cuenta,
      form: typeof r.form === 'string' ? JSON.parse(r.form) : r.form, pagado: b(r.pagado), con_foto: b(r.con_foto),
      mini: r.mini ? `data:image/jpeg;base64,${String(r.mini).replace(/\s/g, '')}` : null, creado_por_id: Number(r.creado_por_id) }));
  });

  // Borradores pendientes (para el aviso del menú)
  route('GET', '/api/gastos/pendientes', async ({ user }) => {
    if (!user.permisos.includes('gastos')) return { borradores: 0 };
    const { rows } = await query("SELECT count(*) AS n FROM gastos_foto WHERE estado = 'BORRADOR' AND cuenta = ANY(string_to_array($1, ','))", [(await cuentasIds(user)).join(',')]);
    return { borradores: Number(rows[0].n) };
  });

  // Borrador: solo la foto (y una nota), o el formulario a medio completar
  route('POST', '/api/gastos/borradores', async ({ user, body }) => {
    permitirAlguno(user, 'gastos', 'gastosBorrador');
    const c = await cuentaDe(user, body.cuenta);
    const f = leerFoto(body.imagen), mini = leerFoto(body.miniatura, 200000);
    if (!f && !body.form) fail(400, 'Falta la foto del comprobante');
    const form = body.form && user.permisos.includes('gastos') ? JSON.stringify(body.form).slice(0, 20000) : null;
    const sucursal = await fudo.sucursalDeCuenta({ query }, c.id);
    const fm = body.form || {};
    const { rows } = await query(`INSERT INTO gastos_foto (cuenta, sucursal_id, estado, fecha, monto, proveedor, comprobante, descripcion, nota, form, mime, foto, miniatura, creado_por)
      VALUES ($1,$2,'BORRADOR',$3,$4,$5,$6,$7,$8,$9,$10,decode($11, 'base64'),decode($12, 'base64'),$13) RETURNING id`,
    [c.id, sucursal, fechaOk(fm.fecha) ? fm.fecha : null, Number(fm.monto) > 0 ? Number(fm.monto) : null, str(fm.proveedor_nombre, 150) || null, str(fm.numero, 45) || null,
      str(fm.descripcion, 255) || null, str(body.nota, 200) || null, form, f ? f.mime : null, f ? f.b64 : null, mini ? mini.b64 : null, user.id]);
    return { ok: true, id: Number(rows[0].id) };
  });

  route('PUT', '/api/gastos/:id/borrador', async ({ user, params, body }) => {
    permitirAlguno(user, 'gastos', 'gastosBorrador');
    const g = await gastoDe(user, params.id); if (g.estado !== 'BORRADOR') fail(409, 'Este gasto ya no es un borrador');
    const fm = body.form || null, f = leerFoto(body.imagen), mini = leerFoto(body.miniatura, 200000);
    let cuenta = g.cuenta; if (body.cuenta && body.cuenta !== g.cuenta) cuenta = (await cuentaDe(user, body.cuenta)).id;
    await query(`UPDATE gastos_foto SET cuenta = $2, sucursal_id = $3, nota = COALESCE($4, nota), form = COALESCE($5, form),
        fecha = COALESCE($6, fecha), monto = COALESCE($7, monto), proveedor = COALESCE($8, proveedor), comprobante = COALESCE($9, comprobante), descripcion = COALESCE($10, descripcion),
        mime = COALESCE($11, mime), foto = COALESCE(decode($12, 'base64'), foto), miniatura = COALESCE(decode($13, 'base64'), miniatura), actualizado_en = now() WHERE id = $1`,
    [g.id, cuenta, await fudo.sucursalDeCuenta({ query }, cuenta), body.nota != null ? str(body.nota, 200) : null, fm && user.permisos.includes('gastos') ? JSON.stringify(fm).slice(0, 20000) : null,
      fm && fechaOk(fm.fecha) ? fm.fecha : null, fm && Number(fm.monto) > 0 ? Number(fm.monto) : null, fm ? str(fm.proveedor_nombre, 150) || null : null, fm ? str(fm.numero, 45) || null : null,
      fm ? str(fm.descripcion, 255) || null : null, f ? f.mime : null, f ? f.b64 : null, mini ? mini.b64 : null]);
    return { ok: true };
  });

  route('DELETE', '/api/gastos/:id', async ({ user, params }) => {
    permitirAlguno(user, 'gastos', 'gastosBorrador');
    const g = await gastoDe(user, params.id); if (g.estado !== 'BORRADOR') fail(409, 'Solo se pueden borrar borradores. Un gasto cargado en Fudo se anula.');
    await query('DELETE FROM gastos_foto WHERE id = $1', [g.id]);
    return { ok: true };
  });

  // Anula en Fudo un gasto cargado desde la app
  route('POST', '/api/gastos/:id/anular', async ({ user, params }) => {
    permitir(user, 'gastos');
    const g = await gastoDe(user, params.id); if (g.estado !== 'CREADO' || !g.fudo_id) fail(409, 'Este gasto no está cargado en Fudo');
    const c = fudo.cuentasTablero().find((x) => x.id === g.cuenta); if (!c) fail(400, 'La cuenta de Fudo de este gasto no está configurada');
    const enviar = c.get.enviar || fudo.fudoEnviar;
    let r; try { r = await enviar('PATCH', `/expenses/${g.fudo_id}`, { data: { id: String(g.fudo_id), type: 'Expense', attributes: { canceled: true } } }); } catch (e) { fail(502, 'No se pudo conectar con Fudo: ' + e.message); }
    if (!r.ok) fail(502, `Fudo no anuló el gasto (HTTP ${r.status})${r.status === 403 ? ': el usuario de Fudo no tiene permiso' : ''}`);
    await query("UPDATE gastos_foto SET estado = 'ANULADO', anulado_por = $2, anulado_en = now() WHERE id = $1", [g.id, user.id]);
    if (g.sucursal_id && g.fecha) await query('UPDATE ventas_imp_gastos SET monto = GREATEST(monto - $4, 0), gastos = GREATEST(gastos - 1, 0) WHERE fecha = $1 AND sucursal_id = $2 AND categoria = $3',
      [g.fecha, g.sucursal_id, g.categoria, Number(g.monto)]).catch(() => {});
    return { ok: true };
  });

  route('GET', '/api/gastos/:id/foto', async ({ user, params }) => {
    permitirAlguno(user, 'gastos', 'gastosBorrador');
    const g = await gastoDe(user, params.id);
    const { rows } = await query("SELECT mime, encode(foto, 'base64') AS b64 FROM gastos_foto WHERE id = $1", [g.id]);
    if (!rows[0] || !rows[0].b64) fail(404, 'Este gasto no tiene foto');
    return { imagen: `data:${rows[0].mime};base64,${String(rows[0].b64).replace(/\s/g, '')}` };
  });

  // Cuentas corrientes de proveedores: saldo = compras − pagos (sin imputación ni estado del gasto), vencimientos y antigüedad (pagos aplicados a lo más viejo)
  route('GET', '/api/gastos/proveedores', async ({ user, url }) => {
    permitir(user, 'gastos');
    const c = await cuentaDe(user, url.searchParams.get('cuenta'));
    const cat = await catalogo(c), hoy = hoyAR();
    let todos;
    try { todos = (await gastosCtaCte(c, cat, hoy, null)).gastos; } catch (e) { fail(502, 'No se pudieron leer los gastos de Fudo: ' + e.message); }
    const provN = new Map(cat.proveedores.map((x) => [x.id, x]));
    const desde90 = new Date(Date.parse(hoy) - 90 * 86400000).toISOString().slice(0, 10);
    const grupos = new Map();
    for (const g of todos) { if (!g.proveedor_id) continue; if (!grupos.has(g.proveedor_id)) grupos.set(g.proveedor_id, []); grupos.get(g.proveedor_id).push(g); }
    const porProv = new Map(), compras90 = new Map();
    for (const [k, gs] of grupos) {
      compras90.set(k, gs.filter((g) => g.fecha >= desde90).reduce((t, g) => t + g.monto, 0));
      const compras = gs.reduce((t, g) => t + g.monto, 0), pagos = gs.reduce((t, g) => t + g.pagado, 0), saldoP = Math.round((compras - pagos) * 100) / 100;
      if (Math.abs(saldoP) < 1) continue;
      const o = { proveedor_id: k, proveedor: (provN.get(k) || {}).nombre || `Proveedor #${k}`, cuit: (provN.get(k) || {}).cuit || null, saldo: saldoP, compras, pagos, vencido: 0, vence_7: 0, comprobantes: 0, mas_antigua: null, proximo_vto: null, tramos: [0, 0, 0, 0] };
      for (const g of abiertoFIFO(gs)) {
        o.comprobantes += 1;
        if (g.vence && g.vence < hoy) o.vencido += g.abierto;
        else if (g.vence && diasEntre(hoy, g.vence) <= 7) o.vence_7 += g.abierto;
        if (g.vence && g.vence >= hoy && (!o.proximo_vto || g.vence < o.proximo_vto)) o.proximo_vto = g.vence;
        if (!o.mas_antigua || g.fecha < o.mas_antigua) o.mas_antigua = g.fecha;
        const d = diasEntre(g.fecha, hoy); o.tramos[d <= 30 ? 0 : d <= 60 ? 1 : d <= 90 ? 2 : 3] += g.abierto;
      }
      porProv.set(k, o);
    }
    const lista = [...porProv.values()].map((o) => ({ ...o, dias: o.mas_antigua ? diasEntre(o.mas_antigua, hoy) : null, compras_90: compras90.get(o.proveedor_id || '—') || 0 }))
      .sort((a, b) => b.saldo - a.saldo);
    const sum = (k) => lista.reduce((t, o) => t + o[k], 0);
    return { cuenta: c.id, cuenta_nombre: c.nombre, hoy, desde: new Date(Date.parse(hoy) - CC_MESES() * 30.5 * 86400000).toISOString().slice(0, 10), total: sum('saldo'), vencido: sum('vencido'), vence_7: sum('vence_7'), proveedores: lista,
      tramos: [0, 1, 2, 3].map((i) => lista.reduce((t, o) => t + o.tramos[i], 0)) };
  });

  // Cuenta corriente de un proveedor: impagos y movimientos (compras y pagos) de los últimos 12 meses
  route('GET', '/api/gastos/proveedores/:id', async ({ user, url, params }) => {
    permitir(user, 'gastos');
    const c = await cuentaDe(user, url.searchParams.get('cuenta'));
    const cat = await catalogo(c), hoy = hoyAR();
    const pid = String(params.id).replace(/\D/g, ''); if (!pid) fail(400, 'Proveedor inválido');
    const meses = Math.min(Math.max(toInt(url.searchParams.get('meses')) || 12, 1), 36);
    const desde = new Date(Date.parse(hoy) - meses * 30.5 * 86400000).toISOString().slice(0, 10);
    let todos;
    try { todos = (await gastosCtaCte(c, cat, hoy, pid)).gastos; } catch (e) { fail(502, 'No se pudieron leer los gastos de Fudo: ' + e.message); }
    const gastos = todos.filter((g) => g.fecha >= desde);
    const catN = new Map(cat.categorias.map((x) => [x.id, x.nombre])), medN = new Map(cat.medios.map((x) => [x.id, x.nombre]));
    const { rows: app } = await query('SELECT fudo_id, id FROM gastos_foto WHERE cuenta = $1 AND fudo_id IS NOT NULL', [c.id]);
    const deApp = new Map(app.map((r) => [String(r.fudo_id), Number(r.id)]));
    const prov = cat.proveedores.find((x) => x.id === pid) || { id: pid, nombre: `Proveedor #${pid}`, cuit: null };
    // movimientos: cada gasto es un cargo; cada pago (o el gasto pagado en el momento) es un pago
    const movs = [];
    for (const g of gastos) {
      if (!g.es_pago) movs.push({ fecha: g.fecha, tipo: 'COMPRA', detalle: [g.comprobante, catN.get(g.categoria_id), g.descripcion].filter(Boolean).join(' · '), debe: g.monto, haber: 0, fudo_id: g.fudo_id, app_id: deApp.get(g.fudo_id) || null });
      if (g.pagos.length) g.pagos.forEach((p) => movs.push({ fecha: p.fecha || g.fecha, tipo: 'PAGO', detalle: [medN.get(p.medio_id), g.comprobante ? `de ${g.comprobante}` : null].filter(Boolean).join(' · '), debe: 0, haber: p.monto, fudo_id: g.fudo_id }));
      else if (g.pagado > 0 && !esCtaCte(cat.medios.find((m) => m.id === g.medio_id))) movs.push({ fecha: g.fecha, tipo: 'PAGO', detalle: [medN.get(g.medio_id) || 'Pagado', g.comprobante ? `de ${g.comprobante}` : null].filter(Boolean).join(' · '), debe: 0, haber: g.pagado, fudo_id: g.fudo_id });
    }
    movs.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.tipo === 'COMPRA' ? -1 : 1));
    // saldo al inicio del período = compras − pagos de antes del período (sin imputación)
    const previo = Math.round(todos.filter((g) => g.fecha < desde).reduce((t, g) => t + g.monto - g.pagado, 0) * 100) / 100;
    let saldo = previo; movs.forEach((m) => { saldo += m.debe - m.haber; m.saldo = Math.round(saldo * 100) / 100; });
    const imp = abiertoFIFO(todos).map((g) => ({ fudo_id: g.fudo_id, fecha: g.fecha, comprobante: g.comprobante, descripcion: g.descripcion,
      categoria: catN.get(g.categoria_id) || null, monto: g.monto, pagado: Math.round((g.monto - g.abierto) * 100) / 100, saldo: g.abierto, vence: g.vence, vencido: !!(g.vence && g.vence < hoy), dias: diasEntre(g.fecha, hoy), app_id: deApp.get(g.fudo_id) || null }));
    const saldoTotal = Math.round(todos.reduce((t, g) => t + g.monto - g.pagado, 0) * 100) / 100;
    return { proveedor: prov, hoy, desde, meses, saldo_inicial: previo, saldo: saldoTotal, vencido: imp.filter((g) => g.vencido).reduce((t, g) => t + g.saldo, 0),
      compras: gastos.reduce((t, g) => t + g.monto, 0), pagos: movs.reduce((t, m) => t + m.haber, 0), impagos: imp, movimientos: movs.reverse() };
  });

  // Resumen del mes con todos los gastos de Fudo (cargados desde la app o desde Fudo)
  route('GET', '/api/gastos/resumen', async ({ user, url }) => {
    permitir(user, 'gastos');
    const c = await cuentaDe(user, url.searchParams.get('cuenta'));
    const mes = /^\d{4}-\d{2}$/.test(url.searchParams.get('mes') || '') ? url.searchParams.get('mes') : hoyAR().slice(0, 7);
    const desde = mes + '-01', fin = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const cat = await catalogo(c);
    let lista;
    try { lista = await todo(c.get, '/expenses', { 'filter[date]': `and(gte.${desde},lte.${fin})`, 'fields[expense]': 'amount,canceled,date,description,receiptNumber,status,dueDate,paymentDate,expenseCategory,provider,paymentMethod', sort: '-date' }, 30); }
    catch (e) { fail(502, 'No se pudieron leer los gastos de Fudo: ' + e.message); }
    const catN = new Map(cat.categorias.map((x) => [x.id, x])), provN = new Map(cat.proveedores.map((x) => [x.id, x.nombre])), medN = new Map(cat.medios.map((x) => [x.id, x.nombre]));
    const { rows: app } = await query("SELECT fudo_id, id FROM gastos_foto WHERE cuenta = $1 AND fudo_id IS NOT NULL", [c.id]);
    const deApp = new Map(app.map((r) => [String(r.fudo_id), Number(r.id)]));
    const gastos = lista.filter((x) => !(x.attributes || {}).canceled).map((x) => { const a = x.attributes || {}, cid = relId(x, 'expenseCategory'), ct = cid && catN.get(cid);
      return { fudo_id: String(x.id), fecha: a.date, monto: Number(a.amount) || 0, descripcion: a.description || '', comprobante: a.receiptNumber || null, estado: a.status || null, vence: a.dueDate || a.paymentDate || null,
        categoria: ct ? ct.nombre : 'Sin categoría', financiera: ct ? ct.financiera : null, proveedor: provN.get(relId(x, 'provider')) || null, medio: medN.get(relId(x, 'paymentMethod')) || null, app_id: deApp.get(String(x.id)) || null }; });
    gastos.sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : Number(b.fudo_id) - Number(a.fudo_id)));
    const agrupar = (k) => { const m = new Map(); gastos.forEach((g) => { const key = g[k] || '—'; const o = m.get(key) || { nombre: key, monto: 0, gastos: 0 }; o.monto += g.monto; o.gastos += 1; m.set(key, o); });
      return [...m.values()].sort((a, b) => b.monto - a.monto); };
    const total = gastos.reduce((t, g) => t + g.monto, 0), aPagar = gastos.filter((g) => g.estado === 'UNPAID').reduce((t, g) => t + g.monto, 0);
    return { cuenta: c.id, cuenta_nombre: c.nombre, mes, desde, hasta: fin, total, a_pagar: aPagar, cantidad: gastos.length, desde_app: gastos.filter((g) => g.app_id).length,
      mercaderia: gastos.filter((g) => g.financiera === 'GOODS-PURCHASES').reduce((t, g) => t + g.monto, 0),
      por_categoria: agrupar('categoria'), por_proveedor: agrupar('proveedor').slice(0, 15), por_medio: agrupar('medio'), gastos };
  });
};
module.exports.leerQrArca = leerQrArca;
module.exports.buscarProveedor = buscarProveedor;
