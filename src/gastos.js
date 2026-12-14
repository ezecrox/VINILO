// Cargar gastos desde una foto: se saca una foto del ticket o la factura, la app lee los datos
// (el QR de ARCA de las facturas electrónicas y, si hay ANTHROPIC_API_KEY, la IA lee cualquier ticket)
// y crea el gasto en la cuenta de Fudo del local (POST /expenses). La foto queda guardada en la app.
const fudo = require('./fudo');
const { tipoDe } = require('./ventas_semana');
const { interpretarTicket } = require('./ticket_texto');

const IA_URL = process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1/messages';
const IA_MODELO = process.env.GASTOS_MODEL || 'claude-sonnet-5-5';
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
      .map((x) => ({ id: String(x.id), nombre: String(x.attributes.name || ''), kind: x.attributes.kind || null })),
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
    body: JSON.stringify({ model: IA_MODELO, max_tokens: 2000, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mime, data: base64 } }, { type: 'text', text: texto }] }] }),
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
  const cuentaDe = async (user, id) => {
    if (!fudo.cuentasTablero().length) fail(400, 'Fudo no está configurado: cargá FUDO_API_KEY y FUDO_API_SECRET en Render.');
    const cs = await fudo.cuentasDeUsuario({ query }, user); if (!cs.length) fail(403, 'Tu sucursal no tiene una cuenta de Fudo asociada');
    return cs.find((x) => x.id === id) || cs[0];
  };

  route('GET', '/api/gastos/opciones', async ({ user, url }) => {
    const q = { cuenta: url.searchParams.get('cuenta') };
    permitir(user, 'gastos');
    const cs = await fudo.cuentasDeUsuario({ query }, user);
    const c = await cuentaDe(user, q.cuenta);
    let cat; try { cat = await catalogo(c); } catch (e) { fail(502, 'No se pudieron leer los datos de Fudo: ' + e.message); }
    return { cuentas: cs.map((x) => ({ id: x.id, nombre: x.nombre })), cuenta: c.id, ...cat, ia: iaDisponible(), hoy: hoyAR() };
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

    // foto (opcional)
    let foto = null, mime = null;
    const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(String(body.imagen || ''));
    if (m) { if (!MIMES.includes(m[1])) fail(400, 'Formato de imagen no soportado'); foto = m[2]; mime = m[1]; if (foto.length * 0.75 > MAX_FOTO) fail(400, 'La foto es demasiado grande'); }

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
    const { rows } = await query(`INSERT INTO gastos_foto (cuenta, sucursal_id, fudo_id, fecha, monto, proveedor_id, proveedor, comprobante, categoria, medio, descripcion, pagado, estado, datos, mime, foto, creado_por)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'CREADO',$13,$14,decode($15, 'base64'),$16) RETURNING id`,
    [c.id, sucursal, fudoId, fecha, monto, prov ? prov.id : null, (prov ? prov.nombre : str(body.proveedor_texto, 150)) || null, numero, categoria.nombre, medio ? medio.nombre : null, desc || null, pagado, datos, mime, foto, user.id]);
    // que el punto de equilibrio lo vea enseguida (la importación automática lo reemplaza con lo de Fudo)
    if (sucursal) await query(`INSERT INTO ventas_imp_gastos (fecha, sucursal_id, categoria, financiera, monto, gastos) VALUES ($1,$2,$3,$4,$5,1)
      ON CONFLICT (fecha, sucursal_id, categoria) DO UPDATE SET monto = ventas_imp_gastos.monto + EXCLUDED.monto, gastos = ventas_imp_gastos.gastos + 1`,
    [fecha, sucursal, categoria.nombre, categoria.financiera]).catch(() => {});
    return { ok: true, id: Number(rows[0].id), fudo_id: fudoId, estado_fudo: estado, cuenta: c.nombre };
  });

  route('GET', '/api/gastos', async ({ user, url }) => {
    const q = { limite: url.searchParams.get('limite') };
    permitir(user, 'gastos');
    const cs = (await fudo.cuentasDeUsuario({ query }, user)).map((x) => x.id);
    const { rows } = await query(`SELECT g.id, g.cuenta, g.fudo_id, g.fecha::text AS fecha, g.monto, g.proveedor, g.comprobante, g.categoria, g.medio, g.descripcion, g.pagado,
        g.creado_en, u.nombre AS creado_por, (g.foto IS NOT NULL) AS con_foto
      FROM gastos_foto g LEFT JOIN usuarios u ON u.id = g.creado_por WHERE g.cuenta = ANY(string_to_array($1, ',')) ORDER BY g.id DESC LIMIT $2`,
    [cs.join(','), Math.min(toInt(q.limite) || 30, 200)]);
    const nombres = Object.fromEntries(fudo.cuentasTablero().map((x) => [x.id, x.nombre]));
    return rows.map((r) => ({ ...r, id: Number(r.id), monto: Number(r.monto), cuenta_nombre: nombres[r.cuenta] || r.cuenta,
      pagado: r.pagado === true || r.pagado === 't', con_foto: r.con_foto === true || r.con_foto === 't' }));
  });

  route('GET', '/api/gastos/:id/foto', async ({ user, params }) => {
    permitir(user, 'gastos');
    const { rows } = await query("SELECT cuenta, mime, encode(foto, 'base64') AS b64 FROM gastos_foto WHERE id = $1", [toInt(params.id)]);
    if (!rows[0] || !rows[0].b64) fail(404, 'Este gasto no tiene foto');
    const cs = (await fudo.cuentasDeUsuario({ query }, user)).map((x) => x.id); if (!cs.includes(rows[0].cuenta)) fail(403, 'No podés ver este gasto');
    return { imagen: `data:${rows[0].mime};base64,${String(rows[0].b64).replace(/\s/g, '')}` };
  });
};
module.exports.leerQrArca = leerQrArca;
module.exports.buscarProveedor = buscarProveedor;
