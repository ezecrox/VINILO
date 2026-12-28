// Gastos propios de la app (no dependen de Fudo).
//  1. Un gasto es EVENTUAL (ya se compró y se pagó) o un COMPROBANTE DE PROVEEDOR (factura, remito, ticket, nota de crédito o nada),
//     pagado en el momento o a cuenta corriente.
//  2. Los pagos a un proveedor cancelan los comprobantes en cuenta corriente del más viejo al más nuevo.
//  3. De una foto, la IA lee el comprobante con sus renglones y propone producto, cantidad y costo de cada uno. Siempre se
//     arma un "plan" con todo lo que va a pasar (POST /plan) y recién al confirmarlo se graba, todo junto en una transacción.
const crypto = require('crypto');
const { tipoDe } = require('./ventas_semana');
const { interpretarTicket } = require('./ticket_texto');
const { cargarModelo, costeador } = require('./costos');

const IA_URL = process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1/messages';
const IA_MODELO_DEF = 'claude-sonnet-5-5';
const iaDisponible = () => !!process.env.ANTHROPIC_API_KEY;
const MAX_FOTO = 6 * 1024 * 1024;
const MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_ITEMS = 80;

const normNombre = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const soloDig = (s) => String(s || '').replace(/\D/g, '');
const fechaOk = (f) => /^\d{4}-\d{2}-\d{2}$/.test(String(f || '')) && !Number.isNaN(Date.parse(f));
const hoyAR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const r3 = (v) => Math.round(Number(v) * 1000) / 1000;
const num = (v) => { if (v === null || v === undefined || v === '') return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
const si = (v) => v === true || v === 't';
const cap = (v, max) => { const s = String(v == null ? '' : v).trim(); return s ? s.slice(0, max) : null; };
const enteros = (xs) => `{${xs.map(Number).filter(Number.isInteger).join(',')}}`;
const plata = (v) => '$ ' + Number(v || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 });
const fmtF = (f) => String(f).split('-').reverse().join('/');
const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const UNIDADES = ['UN', 'KG', 'LT'];
const TIPOS = { FACTURA: 'Factura', TICKET: 'Ticket', REMITO: 'Remito', NC: 'Nota de crédito', NINGUNO: 'Sin comprobante' };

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

// ---------- Cuenta corriente ----------
// gastos: comprobantes sin pagar en el momento (monto negativo = nota de crédito o saldo a favor). pagos: [{ monto }].
// Los pagos y las notas de crédito cancelan los comprobantes del más viejo al más nuevo.
function cuentaCorriente(gastos, pagos) {
  const cargos = gastos.filter((g) => g.monto > 0).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.id - b.id));
  let credito = pagos.reduce((t, p) => t + p.monto, 0) - gastos.filter((g) => g.monto < 0).reduce((t, g) => t + g.monto, 0);
  const saldo = r2(cargos.reduce((t, g) => t + g.monto, 0) - credito);
  const comprobantes = cargos.map((g) => {
    const aplicado = Math.min(g.monto, Math.max(0, credito)); credito = r2(credito - aplicado);
    const abierto = r2(g.monto - aplicado);
    return { ...g, aplicado: r2(aplicado), abierto, estado_pago: abierto <= 0.009 ? 'PAGADO' : aplicado > 0.009 ? 'PARCIAL' : 'PENDIENTE' };
  });
  return { saldo, a_favor: Math.max(0, r2(credito)), comprobantes };
}

// Proveedor que corresponde al CUIT o al nombre leído
function buscarProveedor(provs, cuit, nombre) {
  const c = soloDig(cuit);
  if (c.length >= 10) { const p = provs.find((x) => x.cuit && soloDig(x.cuit) === c); if (p) return p; }
  const n = normNombre(nombre); if (n.length < 3) return null;
  return provs.find((x) => normNombre(x.nombre) === n)
    || provs.find((x) => { const m = normNombre(x.nombre); return m.length >= 4 && (` ${n} `.includes(` ${m} `) || ` ${m} `.includes(` ${n} `)); }) || null;
}
// Medio de pago que corresponde a lo que dice el comprobante ("EFECTIVO", "Tarjeta de débito"…)
function medioPorTexto(medios, texto) {
  if (!texto) return null;
  const n = normNombre(texto); const exacto = medios.find((m) => normNombre(m.nombre) === n); if (exacto) return exacto.id;
  const t = tipoDe(texto); if (t === 'OTRO') return null;
  const m = medios.find((x) => tipoDe(x.nombre) === t); return m ? m.id : null;
}

// Productos parecidos a un renglón del comprobante
const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'y', 'x', 'en', 'al', 'a', 'un', 'kg', 'lt', 'lts', 'cc', 'ml', 'gr', 'grs', 'caja', 'pack', 'bolsa', 'unidad', 'unidades']);
const palabras = (s) => normNombre(s).split(' ').filter((t) => t.length > 1 && !VACIAS.has(t) && !/^\d+$/.test(t)).map((t) => (t.length > 4 ? t.replace(/(es|s)$/, '') : t.replace(/s$/, '')));
function parecidos(detalle, productos, max = 4) {
  const A = [...new Set(palabras(detalle))]; if (!A.length) return [];
  const igual = (a, b) => a === b || (a.length >= 4 && b.startsWith(a)) || (b.length >= 4 && a.startsWith(b));
  return productos.map((p) => {
    const B = p.pal || (p.pal = [...new Set(palabras(p.nombre))]); if (!B.length) return null;
    const inter = B.filter((b) => A.some((a) => igual(a, b))).length; if (!inter) return null;
    return { id: p.id, puntaje: r2(0.65 * (inter / B.length) + 0.35 * (inter / A.length)) + (p.tipo === 'INGREDIENTE' ? 0.02 : 0) };
  }).filter((x) => x && x.puntaje >= 0.38).sort((a, b) => b.puntaje - a.puntaje).slice(0, max);
}

// ---------- Lectura con IA ----------
function sacarJSON(t) { const i = t.indexOf('{'), j = t.lastIndexOf('}'); if (i < 0 || j < i) throw new Error('La IA no devolvió datos'); return JSON.parse(t.slice(i, j + 1)); }
async function leerConIA(base64, mime, cat, productos) {
  const texto = `Sos quien carga las compras de un bar en Argentina. Esta es la foto de un comprobante (factura, ticket, remito, recibo o nota escrita a mano).
Leé los datos y TODOS los renglones, y respondé SOLO con un JSON, sin texto alrededor, con esta forma:
{"es_comprobante": true, "proveedor": "razón social o nombre del comercio que vende (no el bar)", "cuit": "CUIT del que vende, solo números, o null",
 "tipo": "FACTURA|TICKET|REMITO|NC|NINGUNO", "letra": "A|B|C|M o null", "numero": "número tal como figura (ej. 00003-00012345) o null",
 "fecha": "AAAA-MM-DD o null", "vencimiento": "AAAA-MM-DD o null", "total": TOTAL final a pagar o null,
 "medio_pago": "como figura (efectivo, tarjeta, transferencia, cuenta corriente…) o null",
 "items_con_iva": true si los importes de los renglones ya incluyen IVA, false si son netos (típico de la Factura A),
 "items": [{"detalle": "tal como figura", "cantidad": cantidad comprada tal como figura, "importe": importe total del renglón con sus descuentos, "iva_pct": 21,
   "producto_id": id del producto o ingrediente de la lista que es lo mismo, o null,
   "contenido": cuántas unidades de stock trae CADA unidad comprada, en la unidad de ese producto (una caja de 12 botellas para un producto en UN = 12; una bolsa de 5 kg para un ingrediente en KG = 5; si se vendió suelto = 1),
   "al_stock": false si no es mercadería (flete, percepciones, envases, descuentos, servicios),
   "nuevo": {"nombre": "nombre corto y claro", "tipo": "INGREDIENTE|PRODUCTO", "unidad": "UN|KG|LT"} solo si es mercadería y no está en la lista, si no null}],
 "categoria_id": id de la categoría que mejor corresponde o null, "proveedor_id": id del proveedor de la lista si es el mismo comercio o null,
 "descripcion": "resumen corto de lo que se compró (máx. 100 caracteres)", "confianza": "alta|media|baja", "notas": "algo dudoso o ilegible, o null"}
Reglas: los números van sin separador de miles y con punto decimal. Las fechas argentinas vienen día/mes/año. No inventes: lo que no se lee es null.
Usá un producto_id solo si estás seguro de que es el mismo producto (marca y presentación incluidas); ante la duda, null.
INGREDIENTE es lo que se usa para preparar (harina, queso, tomate); PRODUCTO es lo que se vende como viene (una cerveza, un vino).
Si la foto no es un comprobante, poné "es_comprobante": false. Como máximo ${MAX_ITEMS} renglones.

Categorías de gastos (id: nombre):
${cat.categorias.map((c) => `${c.id}: ${c.nombre}`).join('\n')}

Proveedores (id: nombre · CUIT):
${cat.proveedores.map((p) => `${p.id}: ${p.nombre}${p.cuit ? ' · ' + p.cuit : ''}`).join('\n')}

Productos e ingredientes (id: nombre [unidad] I=ingrediente P=producto):
${productos.map((p) => `${p.id}: ${p.nombre} [${p.unidad}] ${p.tipo === 'INGREDIENTE' ? 'I' : 'P'}`).join('\n')}`;
  const res = await fetch(IA_URL, {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: process.env.GASTOS_MODEL || IA_MODELO_DEF, max_tokens: 8000, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mime, data: base64 } }, { type: 'text', text: texto }] }] }),
    signal: AbortSignal.timeout(90000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`La IA respondió HTTP ${res.status}${body && body.error ? ': ' + String(body.error.message || '').slice(0, 160) : ''}`);
  if (body && body.stop_reason === 'max_tokens') throw new Error('el comprobante tiene demasiados renglones para leerlo de una vez');
  return sacarJSON(((body && body.content) || []).filter((b) => b.type === 'text').map((b) => b.text).join(''));
}

module.exports = function registrarGastos({ route, query, tx, fail, permitir, toInt, str, registrarMovimiento, veAlmacen, sqlProdSuc }) {
  const tiene = (user, p) => user.permisos.includes(p);
  const permitirAlguno = (user, ...acc) => { if (!acc.some((a) => tiene(user, a))) fail(403, 'No tenés permiso para esta operación'); };
  const leerFoto = (img, max = MAX_FOTO) => { const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(img || '')); if (!m) return null;
    if (!MIMES.includes(m[1])) fail(400, 'Formato de imagen no soportado'); if (m[2].length * 0.75 > max) fail(400, 'La foto es demasiado grande'); return { mime: m[1], b64: m[2] }; };
  const jsonForm = (f) => { if (!f || typeof f !== 'object') return null; const s = JSON.stringify(f); if (s.length > 90000) fail(400, 'El borrador es demasiado grande'); return s; };

  // ---------- Locales y listas ----------
  async function locales(user) {
    const { rows } = await query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY id');
    const ls = rows.map((r) => ({ id: Number(r.id), nombre: r.nombre })).filter((s) => !user.sucursales || user.sucursales.map(Number).includes(s.id));
    if (!ls.length) fail(403, 'No tenés ningún local asignado');
    return ls;
  }
  async function localDe(user, id, exigir = false) {
    const ls = await locales(user), l = ls.find((x) => x.id === toInt(id));
    if (!l && exigir) fail(400, 'Elegí el local del gasto');
    return l || ls[0];
  }
  const idsLocales = async (user, id) => { const ls = (await locales(user)).map((x) => x.id); const x = toInt(id); return ls.includes(x) ? [x] : ls; };
  async function listas(db = { query }) {
    const { rows: cats } = await db.query('SELECT id, nombre, financiera, activa FROM gasto_categorias ORDER BY lower(nombre)');
    const { rows: med } = await db.query("SELECT id, nombre, tipo FROM pos_medios WHERE activo AND tipo <> 'CUENTA_CORRIENTE' ORDER BY orden, id");
    const { rows: prov } = await db.query('SELECT id, nombre, cuit FROM proveedores WHERE activo ORDER BY lower(nombre)');
    return {
      categorias: cats.filter((c) => si(c.activa)).map((c) => ({ id: Number(c.id), nombre: c.nombre, financiera: c.financiera })),
      medios: med.map((m) => ({ id: Number(m.id), nombre: m.nombre, tipo: m.tipo })),
      proveedores: prov.map((p) => ({ id: Number(p.id), nombre: p.nombre, cuit: soloDig(p.cuit) || null })),
    };
  }
  const almacenesDe = async (user, db = { query }) => (await db.query('SELECT id, nombre, sucursal_id FROM almacenes WHERE activo ORDER BY id')).rows
    .map((a) => ({ id: Number(a.id), nombre: a.nombre, sucursal_id: a.sucursal_id == null ? null : Number(a.sucursal_id) })).filter((a) => veAlmacen(user, a.id));
  const catalogo = async (user) => (await query(`SELECT id, nombre, unidad, COALESCE(tipo, 'PRODUCTO') AS tipo, costo, gestion_stock FROM productos WHERE activo ${sqlProdSuc(user)} ORDER BY lower(nombre)`)).rows
    .map((p) => ({ id: Number(p.id), nombre: p.nombre, unidad: String(p.unidad || 'UN').toUpperCase(), tipo: p.tipo, costo: num(p.costo), gs: si(p.gestion_stock) }));
  async function turnoAbierto(sucursal, db = { query }) {
    const { rows } = await db.query("SELECT t.id, c.nombre FROM pos_turnos t JOIN pos_cajas c ON c.id = t.caja_id WHERE t.estado = 'ABIERTO' AND t.sucursal_id = $1 ORDER BY t.id DESC LIMIT 1", [sucursal]);
    return rows[0] ? { id: Number(rows[0].id), nombre: rows[0].nombre } : null;
  }
  const desdePropios = async () => { const { rows } = await query("SELECT valor FROM app_config WHERE clave = 'gastos_propios_desde'"); return rows[0] && fechaOk(rows[0].valor) ? rows[0].valor : '2027-01-01'; };
  async function egresoCaja(db, user, sucursal, medioId, monto, motivo) {
    const t = await turnoAbierto(sucursal, db); if (!t) fail(409, 'Ya no hay una caja abierta en ese local: destildá "Sale de la caja"');
    const { rows } = await db.query("INSERT INTO pos_caja_movs (turno_id, tipo, medio_id, monto, motivo, creado_por) VALUES ($1,'EGRESO',$2,$3,$4,$5) RETURNING id", [t.id, medioId, monto, motivo.slice(0, 200), user.id]);
    return Number(rows[0].id);
  }
  // Devuelve a la caja lo que salió, si el turno sigue abierto
  async function devolverCaja(db, user, movId, motivo) {
    if (!movId) return null;
    const { rows } = await db.query('SELECT m.*, t.estado FROM pos_caja_movs m JOIN pos_turnos t ON t.id = m.turno_id WHERE m.id = $1', [movId]);
    if (!rows[0]) return null;
    if (rows[0].estado !== 'ABIERTO') return 'La caja de ese día ya está cerrada: el egreso quedó como estaba.';
    await db.query("INSERT INTO pos_caja_movs (turno_id, tipo, medio_id, monto, motivo, creado_por) VALUES ($1,'INGRESO',$2,$3,$4,$5)", [rows[0].turno_id, rows[0].medio_id, rows[0].monto, motivo.slice(0, 200), user.id]);
    return null;
  }

  // Comprobantes y pagos en cuenta corriente de uno o de todos los proveedores de un local
  async function datosCC(db, sucursal, prov = null) {
    const v = prov ? [sucursal, prov] : [sucursal], w = prov ? ' AND prov_id = $2' : '';
    const { rows: g } = await db.query(`SELECT id, prov_id, clase, comprobante_tipo, comprobante, fecha::text AS fecha, vence::text AS vence, monto, descripcion, categoria, (foto IS NOT NULL) AS con_foto
      FROM gastos_foto WHERE sucursal_id = $1 ${w} AND prov_id IS NOT NULL AND clase IN ('PROVEEDOR','SALDO') AND estado = 'CREADO' AND NOT pagado`, v);
    const { rows: p } = await db.query(`SELECT id, prov_id, fecha::text AS fecha, monto, medio, nota, (foto IS NOT NULL) AS con_foto FROM gasto_pagos WHERE sucursal_id = $1 ${w} AND estado = 'ACTIVO'`, v);
    const limpio = (r) => ({ ...r, id: Number(r.id), prov_id: Number(r.prov_id), monto: Number(r.monto), con_foto: si(r.con_foto) });
    return { gastos: g.map(limpio), pagos: p.map(limpio) };
  }
  const saldoDe = async (db, sucursal, prov) => { const d = await datosCC(db, sucursal, prov); return cuentaCorriente(d.gastos, d.pagos); };
  const nombreComp = (g) => (g.clase === 'SALDO' ? 'Saldo inicial' : `${TIPOS[g.comprobante_tipo] || 'Comprobante'}${g.comprobante ? ' ' + g.comprobante : ''}`);

  // ---------- Opciones y catálogo ----------
  route('GET', '/api/gastos/opciones', async ({ user, url }) => {
    permitirAlguno(user, 'gastos', 'gastosBorrador');
    const ls = await locales(user), l = await localDe(user, url.searchParams.get('sucursal'));
    const completo = tiene(user, 'gastos');
    const base = { locales: ls, sucursal: l.id, ia: iaDisponible(), hoy: hoyAR(), completo };
    if (!completo) return { ...base, categorias: [], medios: [], proveedores: [], almacenes: [] };
    const L = await listas();
    // lo último que se cargó de cada proveedor: sirve para proponer la categoría y la forma de pago
    const { rows: ult } = await query(`SELECT DISTINCT ON (prov_id) prov_id, categoria, medio_id, pagado, comprobante_tipo FROM gastos_foto
      WHERE prov_id IS NOT NULL AND clase = 'PROVEEDOR' AND estado = 'CREADO' AND monto > 0 ORDER BY prov_id, id DESC`);
    const U = new Map(ult.map((u) => [Number(u.prov_id), u]));
    L.proveedores.forEach((p) => { const u = U.get(p.id); if (u) { const c = L.categorias.find((x) => x.nombre === u.categoria); p.ult = { categoria_id: c ? c.id : null, medio_id: u.medio_id == null ? null : Number(u.medio_id), pagado: si(u.pagado), tipo: u.comprobante_tipo }; } });
    const alms = await almacenesDe(user);
    const def = alms.find((a) => a.sucursal_id === l.id) || alms[0];
    return { ...base, ...L, almacenes: alms, almacen_id: def ? def.id : null, caja: tiene(user, 'posCaja') ? await turnoAbierto(l.id) : null, propios_desde: await desdePropios(),
      puede: { stock: tiene(user, 'recibir'), costos: tiene(user, 'costos'), productos: tiene(user, 'productos') } };
  });
  route('GET', '/api/gastos/catalogo', async ({ user }) => { permitir(user, 'gastos'); return catalogo(user); });

  // ---------- Leer la foto ----------
  // El QR de ARCA (si el celular lo pudo leer) manda sobre la IA. No graba nada: devuelve una propuesta para revisar.
  route('POST', '/api/gastos/leer', async ({ user, body }) => {
    permitir(user, 'gastos');
    const L = await listas(), prods = await catalogo(user);
    const qr = body.qr ? leerQrArca(body.qr) : null;
    let d = null, fuente = null; const avisos = [];
    const f = leerFoto(body.imagen);
    if (f && iaDisponible()) {
      try { d = await leerConIA(f.b64, f.mime, L, prods); fuente = 'IA'; } catch (e) { avisos.push('No se pudo leer la foto con IA: ' + e.message); console.warn('Gastos IA:', e.message); }
    }
    const texto = String(body.texto || '').slice(0, 20000);
    if (!d && texto.trim()) {
      const cs = L.categorias.map((c) => ({ ...c, id: String(c.id) })), ps = L.proveedores.map((p) => ({ ...p, id: String(p.id) }));
      d = interpretarTicket(texto, { categorias: cs, proveedores: ps, hoy: hoyAR() }); fuente = 'TEXTO';
      if (!d.total && !qr) avisos.push('No se encontró el total: revisá los datos y completá lo que falte.');
    }
    if (!d && !qr && !avisos.length) avisos.push('No se pudo leer el comprobante: completá los datos a mano.');
    if (d && d.es_comprobante === false) avisos.push('La foto no parece un comprobante. Revisá los datos.');
    d = { ...(d || {}) };
    let tipo = TIPOS[String(d.tipo || '').toUpperCase()] ? String(d.tipo).toUpperCase() : /cr[eé]dito/i.test(d.tipo || '') ? 'NC' : /factura/i.test(d.tipo || '') ? 'FACTURA' : /remito/i.test(d.tipo || '') ? 'REMITO' : d.tipo ? 'TICKET' : null;
    let letra = /^[ABCM]$/i.test(d.letra || '') ? String(d.letra).toUpperCase() : ((/ ([ABCM])$/.exec(d.tipo || '') || [])[1] || null);
    if (qr) {
      for (const k of ['fecha', 'cuit', 'numero', 'total']) if (qr[k]) d[k] = qr[k];
      if (qr.nota_credito) tipo = 'NC'; else if (/factura/i.test(qr.tipo || '')) tipo = 'FACTURA'; else if (/tique/i.test(qr.tipo || '')) tipo = 'TICKET';
      letra = (/ ([ABCM])$/.exec(qr.tipo || '') || [])[1] || letra;
      if (qr.moneda && qr.moneda !== 'PES') avisos.push(`El comprobante está en ${qr.moneda} (cotización ${qr.cotizacion}): revisá el monto en pesos.`);
    }
    const porDatos = buscarProveedor(L.proveedores, d.cuit, d.proveedor);
    const provIA = d.proveedor_id && L.proveedores.find((p) => p.id === toInt(d.proveedor_id));
    const prov = porDatos && (!provIA || (d.cuit && porDatos.cuit === soloDig(d.cuit))) ? porDatos : (provIA || porDatos);
    const existe = (lista, id) => (lista.some((x) => x.id === toInt(id)) ? toInt(id) : null);
    // lo aprendido de compras anteriores manda sobre lo que propone la IA
    const { rows: eq } = await query('SELECT texto, producto_id, factor FROM gasto_equivalencias WHERE prov_id = $1', [prov ? prov.id : 0]);
    const E = new Map(eq.map((e) => [e.texto, e])), P = new Map(prods.map((p) => [p.id, p]));
    const items = (Array.isArray(d.items) ? d.items : []).slice(0, MAX_ITEMS).map((it) => {
      const detalle = cap(it.detalle, 200) || 'Sin detalle', e = E.get(normNombre(detalle).slice(0, 200));
      const o = { detalle, cantidad_comp: num(it.cantidad) > 0 ? r3(it.cantidad) : 1, factor: num(it.contenido) > 0 ? r3(it.contenido) : 1, importe: num(it.importe) == null ? null : r2(it.importe),
        iva_pct: num(it.iva_pct) != null && num(it.iva_pct) >= 0 && num(it.iva_pct) <= 40 ? num(it.iva_pct) : 21, accion: 'NADA', producto_id: null, nuevo: null, candidatos: [], de: null };
      const pIA = P.get(toInt(it.producto_id));
      if (e && e.producto_id == null) return { ...o, de: 'aprendido' };
      if (e && P.get(Number(e.producto_id))) return { ...o, accion: 'ASIGNAR', producto_id: Number(e.producto_id), factor: Number(e.factor), de: 'aprendido' };
      if (it.al_stock === false) return o;
      const cand = parecidos(detalle, prods); o.candidatos = cand.map((c) => c.id);
      const nv = it.nuevo && typeof it.nuevo === 'object' ? it.nuevo : {};
      const u = UNIDADES.includes(String(nv.unidad || '').toUpperCase()) ? String(nv.unidad).toUpperCase() : 'UN';
      o.nuevo = { nombre: cap(nv.nombre, 120) || (detalle.charAt(0).toUpperCase() + detalle.slice(1).toLowerCase()).slice(0, 120), tipo: nv.tipo === 'PRODUCTO' ? 'PRODUCTO' : 'INGREDIENTE', unidad: u };
      if (pIA) return { ...o, accion: 'ASIGNAR', producto_id: pIA.id, de: 'ia', candidatos: [pIA.id, ...o.candidatos.filter((x) => x !== pIA.id)].slice(0, 4) };
      if (cand[0] && cand[0].puntaje >= 0.85 && (!cand[1] || cand[0].puntaje - cand[1].puntaje > 0.08)) return { ...o, accion: 'ASIGNAR', producto_id: cand[0].id, de: 'parecido' };
      return { ...o, accion: 'PENDIENTE' };
    });
    const conIva = d.items_con_iva !== false;
    const medioCC = /cuenta corriente|cta\.? ?cte/i.test(d.medio_pago || '');
    const fecha = fechaOk(d.fecha) && d.fecha <= hoyAR() ? d.fecha : null;
    const vence = fechaOk(d.vencimiento) && (!fecha || d.vencimiento > fecha) ? d.vencimiento : null;
    return { fuente: [qr && 'QR', fuente].filter(Boolean), avisos, notas: cap(d.notas, 300), confianza: d.confianza || (qr ? 'alta' : null),
      datos: { proveedor_id: prov ? prov.id : null, proveedor_texto: cap(d.proveedor, 150), cuit: soloDig(d.cuit) || null, comprobante_tipo: tipo, letra, numero: cap(d.numero, 45), fecha, vence,
        monto: num(d.total) > 0 ? r2(d.total) : null, categoria_id: existe(L.categorias, d.categoria_id), medio_id: medioPorTexto(L.medios, d.medio_pago), a_cuenta: medioCC || !!vence,
        descripcion: cap(d.descripcion, 200), costo_iva: letra === 'A' && conIva ? 'SACAR' : 'IGUAL', items_netos: !conIva }, items };
  });

  // ---------- Plan: qué va a pasar si se confirma ----------
  async function armarPlan(db, user, b) {
    const local = await localDe(user, b.sucursal_id, true), L = await listas(db), hoy = hoyAR(), avisos = [];
    const alerta = (texto, nivel = 'medio') => avisos.push({ nivel, texto });
    const clase = b.clase === 'PROVEEDOR' ? 'PROVEEDOR' : 'EVENTUAL';
    if (!fechaOk(b.fecha)) fail(400, 'Poné la fecha del gasto');
    if (b.fecha > hoy) fail(400, 'La fecha no puede ser futura');
    if (diasEntre(b.fecha, hoy) > 60) alerta(`La fecha es de hace ${diasEntre(b.fecha, hoy)} días: revisá que esté bien.`);
    const total = r2(num(b.monto) || 0); if (!(total > 0) || total > 999999999) fail(400, 'Poné el total del gasto');
    const categoria = L.categorias.find((x) => x.id === toInt(b.categoria_id)); if (!categoria) fail(400, 'Elegí la categoría');
    // proveedor
    let prov = null, provNuevo = null;
    if (b.proveedor_id) { prov = L.proveedores.find((x) => x.id === toInt(b.proveedor_id)); if (!prov) fail(400, 'Ese proveedor no existe o está inactivo'); }
    else if (b.proveedor_nuevo && cap(b.proveedor_nuevo.nombre, 150)) {
      const n = cap(b.proveedor_nuevo.nombre, 150), ya = (await db.query('SELECT id, nombre, activo FROM proveedores')).rows.find((x) => normNombre(x.nombre) === normNombre(n));
      if (ya && si(ya.activo)) prov = L.proveedores.find((x) => x.id === Number(ya.id));
      else if (ya) fail(409, `El proveedor "${ya.nombre}" ya existe pero está inactivo: activalo en Proveedores`);
      else provNuevo = { nombre: n, cuit: soloDig(b.proveedor_nuevo.cuit).slice(0, 11) || null };
    }
    if (clase === 'PROVEEDOR' && !prov && !provNuevo) fail(400, 'Elegí el proveedor');
    const cuit = soloDig(b.cuit), guardarCuit = prov && !prov.cuit && cuit.length === 11 && !L.proveedores.some((x) => x.cuit === cuit) ? cuit : null;
    const tipo = TIPOS[b.comprobante_tipo] ? b.comprobante_tipo : 'NINGUNO';
    const nc = tipo === 'NC'; if (nc && clase !== 'PROVEEDOR') fail(400, 'Una nota de crédito tiene que ser de un proveedor');
    const numero = cap(b.numero, 45);
    const pagado = clase === 'EVENTUAL' ? true : nc ? false : b.pagado !== false;
    const medio = pagado ? L.medios.find((x) => x.id === toInt(b.medio_id)) : null;
    if (pagado && !medio) fail(400, 'Elegí con qué se pagó');
    const vence = !pagado && !nc && fechaOk(b.vence) ? b.vence : null; if (vence && vence < b.fecha) fail(400, 'El vencimiento no puede ser anterior a la fecha');
    const monto = nc ? -total : total;
    // ¿ya está cargado?
    if (prov) {
      const { rows } = await db.query("SELECT id, comprobante, fecha::text AS fecha, monto FROM gastos_foto WHERE prov_id = $1 AND estado = 'CREADO' AND clase = 'PROVEEDOR' AND (comprobante IS NOT NULL OR (fecha = $2 AND monto = $3 AND sucursal_id = $4))", [prov.id, b.fecha, monto, local.id]);
      const nn = soloDig(numero).replace(/^0+/, '');
      const mismo = nn && rows.find((r) => soloDig(r.comprobante).replace(/^0+/, '') === nn), igual = rows.find((r) => r.fecha === b.fecha && Number(r.monto) === monto && (!nn || !r.comprobante));
      if (mismo) alerta(`Parece repetido: el comprobante ${mismo.comprobante} de ${prov.nombre} ya está cargado (gasto #${mismo.id}, ${fmtF(mismo.fecha)}, ${plata(Math.abs(mismo.monto))}).`, 'alto');
      else if (igual) alerta(`Puede estar repetido: ya hay un comprobante de ${prov.nombre} del mismo día y por el mismo total (gasto #${igual.id}).`, 'alto');
      if (tipo === 'FACTURA' || tipo === 'REMITO') { // primero llega el remito y después la factura de lo mismo
        const { rows: par } = await db.query("SELECT id, comprobante, fecha::text AS fecha FROM gastos_foto WHERE prov_id = $1 AND estado = 'CREADO' AND clase = 'PROVEEDOR' AND comprobante_tipo = $2 AND sucursal_id = $3 AND ABS(monto - $4) <= $4 * 0.01 AND ABS(fecha - $5::date) <= 45 LIMIT 1", [prov.id, tipo === 'FACTURA' ? 'REMITO' : 'FACTURA', local.id, monto, b.fecha]);
        if (par[0]) alerta(`Puede estar repetido: ya cargaste ${tipo === 'FACTURA' ? 'un remito' : 'una factura'} de ${prov.nombre} por el mismo total (gasto #${par[0].id}, ${fmtF(par[0].fecha)}). Si es la misma compra, no cargues las dos.`, 'alto');
      }
    } else if (clase === 'EVENTUAL') {
      const { rows } = await db.query("SELECT id, descripcion FROM gastos_foto WHERE prov_id IS NULL AND estado = 'CREADO' AND clase = 'EVENTUAL' AND fecha = $1 AND monto = $2 AND sucursal_id = $3 AND categoria = $4 LIMIT 1", [b.fecha, monto, local.id, categoria.nombre]);
      if (rows[0]) alerta(`Puede estar repetido: ya hay un gasto igual ese día (#${rows[0].id}${rows[0].descripcion ? ', ' + rows[0].descripcion : ''}).`, 'alto');
    }

    // renglones
    const crudos = (Array.isArray(b.items) ? b.items : []).slice(0, MAX_ITEMS + 1); if (crudos.length > MAX_ITEMS) fail(400, `Como máximo ${MAX_ITEMS} renglones por gasto`);
    const conStock = b.con_stock !== false && !nc;
    if (nc && crudos.some((i) => i.accion === 'ASIGNAR' || i.accion === 'CREAR')) alerta('En una nota de crédito no se toca el stock ni los costos: si devolviste mercadería, descontala con un ajuste.');
    const ids = crudos.filter((i) => i.accion === 'ASIGNAR').map((i) => toInt(i.producto_id));
    const { rows: pr } = ids.length ? await db.query('SELECT id, nombre, unidad, COALESCE(tipo, \'PRODUCTO\') AS tipo, activo, gestion_stock, costo, costo_manual FROM productos WHERE id = ANY($1::int[])', [enteros(ids)]) : { rows: [] };
    const P = new Map(pr.map((p) => [Number(p.id), { ...p, id: Number(p.id), costo: num(p.costo), activo: si(p.activo), gs: si(p.gestion_stock), manual: si(p.costo_manual), unidad: String(p.unidad || 'UN').toUpperCase() }]));
    const crear = [], items = [], acum = new Map();
    crudos.forEach((it, i) => {
      const detalle = cap(it.detalle, 200); const fila = `Renglón ${i + 1}${detalle ? ` (${detalle.slice(0, 40)})` : ''}`;
      if (!detalle && it.accion !== 'ASIGNAR' && it.accion !== 'CREAR') return;
      const importe = num(it.importe) == null ? null : r2(it.importe);
      const o = { detalle: detalle || '', importe, cantidad_comp: num(it.cantidad_comp) > 0 ? r3(it.cantidad_comp) : null, factor: num(it.factor) > 0 ? Number(it.factor) : 1, key: null, cantidad: null, accion: 'NADA' };
      items.push(o);
      if (it.accion === 'PENDIENTE') fail(400, `${fila}: elegí qué producto es, creá uno nuevo o marcá "No va al stock"`);
      if (!conStock || !['ASIGNAR', 'CREAR'].includes(it.accion)) return;
      let p;
      if (it.accion === 'ASIGNAR') {
        p = P.get(toInt(it.producto_id)); if (!p) fail(400, `${fila}: el producto elegido no existe`);
        if (!p.activo) fail(400, `${fila}: "${p.nombre}" está inactivo`);
        o.key = p.id; o.producto = p.nombre;
      } else {
        if (!tiene(user, 'productos')) fail(403, 'No tenés permiso para crear productos: asigná uno existente o marcá "No va al stock"');
        const nv = it.nuevo || {}, nombre = cap(nv.nombre, 200); if (!nombre) fail(400, `${fila}: poné el nombre del producto nuevo`);
        const t = nv.tipo === 'PRODUCTO' ? 'PRODUCTO' : 'INGREDIENTE', u = UNIDADES.includes(nv.unidad) ? nv.unidad : 'UN';
        p = crear.find((c) => normNombre(c.nombre) === normNombre(nombre) && c.tipo === t);
        if (!p) { p = { id: `n${crear.length}`, nombre, tipo: t, unidad: u, costo: null, gs: true, nuevo: true, manual: false }; crear.push(p); }
        o.key = p.id; o.producto = nombre;
      }
      if (!o.detalle) o.detalle = p.nombre;
      if (!(o.cantidad_comp > 0)) fail(400, `${fila}: poné la cantidad`);
      o.accion = it.accion;
      const real = r3(o.cantidad_comp * o.factor), iva = Math.min(Math.max(num(it.iva_pct) == null ? 21 : num(it.iva_pct), 0), 40) / 100;
      const neto = importe == null ? null : b.costo_iva === 'SACAR' ? importe / (1 + iva) : b.costo_iva === 'SUMAR' ? importe * (1 + iva) : importe;
      const a = acum.get(p.id) || { p, real: 0, stock: 0, costoImp: 0, costoCant: 0, fijo: null }; acum.set(p.id, a);
      a.real = r3(a.real + real); if (it.stock !== false) a.stock = r3(a.stock + real);
      o.va_stock = it.stock !== false; o.real = real;
      if (it.costo !== false) {
        if (num(it.costo_unit) > 0) a.fijo = r2(it.costo_unit);
        else if (neto > 0) { a.costoImp += neto; a.costoCant += real; }
      }
    });
    // nombres parecidos a los que se van a crear
    if (crear.length) {
      const { rows: todos } = await db.query("SELECT id, nombre, COALESCE(tipo, 'PRODUCTO') AS tipo FROM productos WHERE activo");
      for (const c of crear) { const ya = todos.find((x) => normNombre(x.nombre) === normNombre(c.nombre)); if (ya) alerta(`Ya existe ${ya.tipo === 'INGREDIENTE' ? 'el ingrediente' : 'el producto'} "${ya.nombre}": quizás convenga asignarlo en vez de crear otro.`, 'alto'); }
    }

    // stock
    let almacen = null; const stock = [];
    const paraStock = [...acum.values()].filter((a) => a.stock > 0);
    if (paraStock.length) {
      if (!tiene(user, 'recibir')) alerta('No tenés permiso de recepción: el gasto se carga, pero la mercadería no entra al stock.', 'alto');
      else {
        almacen = (await almacenesDe(user, db)).find((x) => x.id === toInt(b.almacen_id)); if (!almacen) fail(400, 'Elegí a qué almacén entra la mercadería');
        const { rows: st } = await db.query('SELECT producto_id, cantidad FROM stock WHERE almacen_id = $1 AND producto_id = ANY($2::int[])', [almacen.id, enteros(paraStock.map((a) => a.p.id))]);
        const S = new Map(st.map((s) => [Number(s.producto_id), Number(s.cantidad)]));
        for (const a of paraStock) {
          if (!a.p.gs) { alerta(`"${a.p.nombre}" no lleva control de stock: solo se actualiza el costo.`); continue; }
          const entra = Math.round(a.stock);
          if (!entra) { alerta(`"${a.p.nombre}": ${String(a.stock).replace('.', ',')} ${a.p.unidad} es menos de una unidad y el stock va en enteros, así que no suma.`, 'alto'); continue; }
          if (Math.abs(entra - a.stock) > 0.001) alerta(`"${a.p.nombre}": el stock va en enteros, ${String(a.stock).replace('.', ',')} ${a.p.unidad} entra como ${entra}. El costo se calcula con la cantidad exacta.`);
          const antes = S.get(a.p.id) || 0;
          stock.push({ key: a.p.id, producto: a.p.nombre, unidad: a.p.unidad, antes, suma: entra, despues: antes + entra });
        }
      }
    }
    // costos
    const costos = []; const paraCosto = [...acum.values()].filter((a) => a.fijo || a.costoCant > 0);
    if (paraCosto.length) {
      if (!tiene(user, 'costos')) alerta('No tenés permiso de costos: los costos quedan como están.');
      else {
        const calc = paraCosto.some((a) => a.p.tipo === 'PRODUCTO' && !a.p.nuevo) ? costeador(await cargarModelo(db)) : null;
        for (const a of paraCosto) {
          const costo = a.fijo || r2(a.costoImp / a.costoCant);
          if (!(costo > 0)) continue;
          if (a.p.tipo === 'PRODUCTO' && !a.p.nuevo) { const o = origenCosto(calc, a.p.id); if (['FICHA', 'RECETA', 'CANILLA'].includes(o)) { alerta(`"${a.p.nombre}" tiene ${o === 'FICHA' ? 'ficha de costo' : o === 'RECETA' ? 'receta' : 'costo por canilla'}: su costo sale de ahí y no se cambia.`); continue; } }
          const pct = a.p.costo > 0 ? Math.round((costo / a.p.costo - 1) * 1000) / 10 : null;
          if (a.p.costo != null && Math.abs(a.p.costo - costo) < 0.005) continue;
          if (pct != null && Math.abs(pct) >= 40) alerta(`El costo de "${a.p.nombre}" cambia ${pct > 0 ? '+' : ''}${String(pct).replace('.', ',')}%: revisá la cantidad por bulto.`, 'alto');
          costos.push({ key: a.p.id, producto: a.p.nombre, unidad: a.p.unidad, antes: a.p.costo, despues: costo, pct, manual: a.p.manual });
        }
      }
    }
    // ¿los renglones cierran con el total?
    const conImp = items.filter((i) => i.importe != null);
    if (conImp.length && conImp.length === items.length) {
      const suma = r2(conImp.reduce((t, i) => t + i.importe, 0)), cierra = (x) => Math.abs(x - total) <= Math.max(total * 0.03, 1);
      if (!cierra(suma) && !cierra(suma * 1.21) && !cierra(suma * 1.105) && !(b.items_netos && suma < total && suma * 1.32 > total)) alerta(`Los renglones suman ${plata(suma)} y el total es ${plata(total)}: puede faltar un renglón o haber un importe mal leído.`);
    }
    // cuenta corriente y caja
    let cc = null;
    if (!pagado) { const antes = prov ? (await saldoDe(db, local.id, prov.id)).saldo : 0; cc = { antes, despues: r2(antes + monto) }; }
    let caja = null;
    if (pagado && b.sale_caja && medio.tipo === 'EFECTIVO' && tiene(user, 'posCaja')) { caja = await turnoAbierto(local.id, db); if (!caja) alerta('No hay una caja abierta en ese local: el gasto no sale de ninguna caja.'); }
    const plan = {
      gasto: { clase, sucursal_id: local.id, local: local.nombre, tipo, tipo_nombre: TIPOS[tipo], proveedor_id: prov ? prov.id : null, proveedor: prov ? prov.nombre : provNuevo ? provNuevo.nombre : null, numero, fecha: b.fecha, monto,
        categoria: categoria.nombre, pagado, medio_id: medio ? medio.id : null, medio: medio ? medio.nombre : null, vence, descripcion: cap(b.descripcion, 255) },
      proveedor_nuevo: provNuevo, guardar_cuit: guardarCuit, cc, caja: caja ? caja.nombre : null, almacen, stock, costos,
      crear: crear.map((c) => ({ key: c.id, nombre: c.nombre, tipo: c.tipo, unidad: c.unidad })),
      items: items.map((i) => ({ detalle: i.detalle, importe: i.importe, accion: i.accion, producto: i.producto || null, key: i.key, cantidad_comp: i.cantidad_comp, factor: i.factor, real: i.real == null ? null : i.real, va_stock: !!i.va_stock })), avisos };
    // lo que se confirma tiene que ser exactamente lo que se mostró
    plan.firma = crypto.createHash('sha1').update(JSON.stringify([plan.gasto, provNuevo, guardarCuit, plan.caja, almacen && almacen.id, stock.map((s) => [s.key, s.suma]), costos.map((c) => [c.key, c.antes, c.despues]), plan.crear, plan.items])).digest('hex').slice(0, 20);
    return plan;
  }
  const origenCosto = (calc, id) => { try { return (typeof calc === 'function' ? calc(id) : calc.calc(id)).origen; } catch (_) { return null; } };

  route('POST', '/api/gastos/plan', async ({ user, body }) => { permitir(user, 'gastos'); return armarPlan({ query }, user, body); });

  // Confirmar: vuelve a armar el plan dentro de la transacción y, si es el mismo que se mostró, graba todo junto
  route('POST', '/api/gastos', async ({ user, body }) => {
    permitir(user, 'gastos');
    const clave = cap(body.clave, 40), foto = leerFoto(body.imagen), mini = leerFoto(body.miniatura, 200000);
    const previo = async () => { if (!clave) return null; const { rows } = await query('SELECT id FROM gastos_foto WHERE clave = $1', [clave]); return rows[0] ? { ok: true, id: Number(rows[0].id), repetido: true } : null; };
    const ya = await previo(); if (ya) return ya;
    let borr = null; if (body.borrador_id) { borr = await gastoDe(user, body.borrador_id); if (borr.estado !== 'BORRADOR') fail(409, 'Ese borrador ya se cargó'); }
    try {
      return await tx(async (db) => {
        const plan = await armarPlan(db, user, body), g = plan.gasto;
        if (!body.firma || body.firma !== plan.firma) fail(409, 'Algo cambió desde que lo revisaste (un costo, el stock o los datos). Mirá de nuevo el resumen antes de confirmar.');
        // proveedor
        let provId = g.proveedor_id;
        if (plan.proveedor_nuevo) { const { rows } = await db.query('INSERT INTO proveedores (nombre, cuit) VALUES ($1,$2) RETURNING id', [plan.proveedor_nuevo.nombre, plan.proveedor_nuevo.cuit]); provId = Number(rows[0].id); }
        else if (plan.guardar_cuit) await db.query("UPDATE proveedores SET cuit = $2 WHERE id = $1 AND COALESCE(cuit, '') = ''", [provId, plan.guardar_cuit]);
        // productos nuevos
        const real = new Map();
        for (const c of plan.crear) {
          const codigo = `${c.tipo === 'INGREDIENTE' ? 'ING' : 'PRD'}-${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
          const { rows } = await db.query("INSERT INTO productos (codigo, nombre, categoria, unidad, activo, tipo, gestion_stock) VALUES ($1,$2,'Nuevos',$3,TRUE,$4,TRUE) RETURNING id", [codigo, c.nombre, c.unidad, c.tipo]);
          real.set(c.key, Number(rows[0].id));
          await db.query('INSERT INTO producto_sucursales (producto_id, sucursal_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [Number(rows[0].id), g.sucursal_id]);
        }
        const pid = (k) => (real.has(k) ? real.get(k) : k);
        // stock
        const ref = `${g.clase === 'EVENTUAL' ? 'Compra' : g.tipo_nombre}${g.numero ? ' ' + g.numero : ''}${g.proveedor ? ' · ' + g.proveedor : ''}`.slice(0, 120);
        const movId = plan.stock.length ? await registrarMovimiento(db, { tipo: 'RECEPCION', destino_id: plan.almacen.id, usuario_id: user.id, proveedor_id: provId, referencia: ref, observacion: 'Desde Gastos', items: plan.stock.map((s) => ({ producto_id: pid(s.key), cantidad: s.suma })) }) : null;
        const cajaMov = plan.caja ? await egresoCaja(db, user, g.sucursal_id, g.medio_id, g.monto, `Gasto: ${g.proveedor || g.descripcion || g.categoria}`) : null;
        // gasto
        const cols = { sucursal_id: g.sucursal_id, estado: 'CREADO', clase: g.clase, comprobante_tipo: g.tipo, prov_id: provId, proveedor: g.proveedor, comprobante: g.numero, fecha: g.fecha, monto: g.monto, categoria: g.categoria,
          medio_id: g.medio_id, medio: g.medio, pagado: g.pagado, vence: g.vence, descripcion: g.descripcion, almacen_id: plan.almacen ? plan.almacen.id : null, movimiento_id: movId, caja_mov_id: cajaMov, clave, form: null };
        const ks = Object.keys(cols), vs = Object.values(cols); let id;
        if (borr) {
          const { rows } = await db.query(`UPDATE gastos_foto SET ${ks.map((k, i) => `${k} = $${i + 2}`).join(', ')}, enviado_por = $${ks.length + 2}, enviado_en = now() WHERE id = $1 AND estado = 'BORRADOR' RETURNING id`, [borr.id, ...vs, user.id]);
          if (!rows[0]) fail(409, 'Ese borrador ya se cargó'); id = borr.id;
        } else { const { rows } = await db.query(`INSERT INTO gastos_foto (${ks.join(', ')}, creado_por) VALUES (${ks.map((_, i) => '$' + (i + 1)).join(',')}, $${ks.length + 1}) RETURNING id`, [...vs, user.id]); id = Number(rows[0].id); }
        if (foto) await db.query("UPDATE gastos_foto SET mime = $2, foto = decode($3, 'base64'), miniatura = decode($4, 'base64') WHERE id = $1", [id, foto.mime, foto.b64, mini ? mini.b64 : null]);
        const entro = new Map(plan.stock.map((s) => [s.key, s]));
        for (const [i, it] of plan.items.entries()) {
          const s = it.key != null && it.va_stock ? entro.get(it.key) : null;
          await db.query('INSERT INTO gasto_items (gasto_id, orden, detalle, producto_id, creado, cantidad_comp, factor, cantidad, importe) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [id, i, it.detalle, it.key == null ? null : pid(it.key), it.accion === 'CREAR', it.cantidad_comp, it.factor, s ? Math.round(it.real) : null, it.importe]);
          // se acuerda para la próxima compra a este proveedor
          const texto = normNombre(it.detalle).slice(0, 200);
          if (texto && body.con_stock !== false && g.tipo !== 'NC') await db.query(`INSERT INTO gasto_equivalencias (prov_id, texto, producto_id, factor) VALUES ($1,$2,$3,$4)
            ON CONFLICT (prov_id, texto) DO UPDATE SET producto_id = EXCLUDED.producto_id, factor = EXCLUDED.factor, actualizado_en = now()`, [provId || 0, texto, it.key == null ? null : pid(it.key), it.factor]);
        }
        for (const c of plan.costos) {
          await db.query('UPDATE productos SET costo = $2, costo_manual = TRUE, costo_en = now(), actualizado_en = now() WHERE id = $1', [pid(c.key), c.despues]);
          await db.query("INSERT INTO costo_historial (producto_id, costo_antes, costo, origen, usuario_id) VALUES ($1,$2,$3,'GASTO',$4)", [pid(c.key), c.antes, c.despues, user.id]);
          await db.query('INSERT INTO gasto_costos (gasto_id, producto_id, costo_antes, manual_antes, costo) VALUES ($1,$2,$3,$4,$5)', [id, pid(c.key), c.antes, !!c.manual, c.despues]);
        }
        return { ok: true, id, movimiento_id: movId, saldo: plan.cc ? plan.cc.despues : null };
      });
    } catch (e) {
      if (e.code === '23505') { const y = await previo(); if (y) return y; if (/proveedores/.test(e.table || '')) fail(409, 'Ya existe un proveedor con ese nombre'); }
      throw e;
    }
  });

  // ---------- Listado, detalle y anulación ----------
  async function gastoDe(user, id) {
    const { rows } = await query(`SELECT id, sucursal_id, estado, clase, comprobante_tipo, comprobante, prov_id, proveedor, creado_por, fecha::text AS fecha, vence::text AS vence, monto, categoria, medio, pagado, descripcion, nota, almacen_id, movimiento_id, caja_mov_id, fudo_id, (foto IS NOT NULL) AS con_foto
      FROM gastos_foto WHERE id = $1`, [toInt(id)]);
    const g = rows[0]; if (!g) fail(404, 'No existe ese gasto');
    if (g.sucursal_id != null && !(await locales(user)).some((l) => l.id === Number(g.sucursal_id))) fail(403, 'No podés ver este gasto');
    if (!tiene(user, 'gastos') && Number(g.creado_por) !== Number(user.id)) fail(403, 'Solo podés ver las fotos que subiste vos');
    return { ...g, id: Number(g.id), monto: num(g.monto), pagado: si(g.pagado), con_foto: si(g.con_foto) };
  }
  route('GET', '/api/gastos', async ({ user, url }) => {
    permitirAlguno(user, 'gastos', 'gastosBorrador');
    const sp = url.searchParams, ls = await locales(user), ids = await idsLocales(user, sp.get('sucursal'));
    const w = ["(g.sucursal_id = ANY($1::int[]) OR g.sucursal_id IS NULL)", "COALESCE(g.clase, '') <> 'SALDO'"], v = [enteros(ids)];
    const add = (cond, val) => { v.push(val); w.push(cond.replace('?', '$' + v.length)); };
    if (['BORRADOR', 'CREADO', 'ANULADO'].includes(sp.get('estado'))) add('g.estado = ?', sp.get('estado')); else w.push("g.estado <> 'BORRADOR'");
    if (['EVENTUAL', 'PROVEEDOR'].includes(sp.get('clase'))) add('g.clase = ?', sp.get('clase'));
    if (!tiene(user, 'gastos')) add('g.creado_por = ?', user.id);
    if (fechaOk(sp.get('desde'))) add('COALESCE(g.fecha, g.creado_en::date) >= ?', sp.get('desde'));
    if (fechaOk(sp.get('hasta'))) add('COALESCE(g.fecha, g.creado_en::date) <= ?', sp.get('hasta'));
    if (sp.get('q')) { v.push('%' + String(sp.get('q')).slice(0, 60) + '%'); const i = '$' + v.length; w.push(`(g.proveedor ILIKE ${i} OR g.descripcion ILIKE ${i} OR g.comprobante ILIKE ${i} OR g.categoria ILIKE ${i} OR g.nota ILIKE ${i})`); }
    v.push(Math.min(toInt(sp.get('limite')) || 60, 300));
    const { rows } = await query(`SELECT g.id, g.sucursal_id, g.estado, g.clase, g.comprobante_tipo, g.fecha::text AS fecha, g.vence::text AS vence, g.monto, g.prov_id, g.proveedor, g.comprobante, g.categoria, g.medio, g.descripcion, g.pagado, g.nota,
        ${sp.get('estado') === 'BORRADOR' ? 'g.form,' : ''} g.movimiento_id, g.creado_en, u.nombre AS creado_por, e.nombre AS enviado_por, (g.foto IS NOT NULL) AS con_foto, encode(g.miniatura, 'base64') AS mini,
        (SELECT COUNT(*) FROM gasto_items i WHERE i.gasto_id = g.id) AS renglones
      FROM gastos_foto g LEFT JOIN usuarios u ON u.id = g.creado_por LEFT JOIN usuarios e ON e.id = g.enviado_por
      WHERE ${w.join(' AND ')} ORDER BY ${sp.get('estado') === 'BORRADOR' ? 'g.id' : 'g.fecha'} DESC, g.id DESC LIMIT $${v.length}`, v);
    // estado de pago de lo que está en cuenta corriente
    const pend = new Map();
    for (const s of new Set(rows.filter((r) => r.clase === 'PROVEEDOR' && !si(r.pagado) && r.estado === 'CREADO').map((r) => Number(r.sucursal_id)))) {
      const d = await datosCC({ query }, s);
      for (const p of new Set(d.gastos.map((g) => g.prov_id))) cuentaCorriente(d.gastos.filter((g) => g.prov_id === p), d.pagos.filter((x) => x.prov_id === p)).comprobantes.forEach((c) => pend.set(c.id, c));
    }
    const nom = new Map(ls.map((l) => [l.id, l.nombre]));
    return rows.map((r) => { const c = pend.get(Number(r.id));
      return { ...r, id: Number(r.id), sucursal_id: r.sucursal_id == null ? null : Number(r.sucursal_id), monto: num(r.monto), local: nom.get(Number(r.sucursal_id)) || '', pagado: si(r.pagado), con_foto: si(r.con_foto), renglones: Number(r.renglones),
        form: typeof r.form === 'string' ? JSON.parse(r.form) : r.form || null, mini: r.mini ? `data:image/jpeg;base64,${String(r.mini).replace(/\s/g, '')}` : null,
        estado_pago: si(r.pagado) ? 'PAGADO' : c ? c.estado_pago : null, abierto: c ? c.abierto : 0 }; });
  });

  route('GET', '/api/gastos/pendientes', async ({ user }) => {
    if (!tiene(user, 'gastos')) return { borradores: 0 };
    const { rows } = await query("SELECT count(*) AS n FROM gastos_foto WHERE estado = 'BORRADOR' AND (sucursal_id = ANY($1::int[]) OR sucursal_id IS NULL)", [enteros((await locales(user)).map((l) => l.id))]);
    return { borradores: Number(rows[0].n) };
  });

  // ---------- Borradores: solo la foto (y una nota) o el formulario a medio completar ----------
  const datosForm = (fm) => [fechaOk(fm.fecha) ? fm.fecha : null, num(fm.monto) > 0 ? r2(fm.monto) : null, cap(fm.proveedor_nombre, 150), cap(fm.numero, 45), cap(fm.descripcion, 255)];
  route('POST', '/api/gastos/borradores', async ({ user, body }) => {
    permitirAlguno(user, 'gastos', 'gastosBorrador');
    const l = await localDe(user, body.sucursal_id), f = leerFoto(body.imagen), mini = leerFoto(body.miniatura, 200000), fm = tiene(user, 'gastos') && body.form ? body.form : null;
    if (!f && !fm) fail(400, 'Falta la foto del comprobante');
    const { rows } = await query(`INSERT INTO gastos_foto (sucursal_id, estado, fecha, monto, proveedor, comprobante, descripcion, nota, form, mime, foto, miniatura, creado_por)
      VALUES ($1,'BORRADOR',$2,$3,$4,$5,$6,$7,$8,$9,decode($10, 'base64'),decode($11, 'base64'),$12) RETURNING id`,
    [l.id, ...datosForm(fm || {}), cap(body.nota, 200), jsonForm(fm), f ? f.mime : null, f ? f.b64 : null, mini ? mini.b64 : null, user.id]);
    return { ok: true, id: Number(rows[0].id) };
  });
  route('PUT', '/api/gastos/:id/borrador', async ({ user, params, body }) => {
    permitir(user, 'gastos');
    const g = await gastoDe(user, params.id); if (g.estado !== 'BORRADOR') fail(409, 'Este gasto ya no es un borrador');
    const l = await localDe(user, body.sucursal_id || g.sucursal_id), f = leerFoto(body.imagen), mini = leerFoto(body.miniatura, 200000);
    await query(`UPDATE gastos_foto SET sucursal_id = $2, fecha = $3, monto = $4, proveedor = $5, comprobante = $6, descripcion = $7, form = $8,
        mime = COALESCE($9, mime), foto = COALESCE(decode($10, 'base64'), foto), miniatura = COALESCE(decode($11, 'base64'), miniatura), actualizado_en = now() WHERE id = $1`,
    [g.id, l.id, ...datosForm(body.form || {}), jsonForm(body.form), f ? f.mime : null, f ? f.b64 : null, mini ? mini.b64 : null]);
    return { ok: true };
  });
  route('DELETE', '/api/gastos/:id', async ({ user, params }) => {
    permitirAlguno(user, 'gastos', 'gastosBorrador');
    const g = await gastoDe(user, params.id); if (g.estado !== 'BORRADOR') fail(409, 'Solo se pueden borrar borradores. Un gasto ya cargado se anula.');
    await query('DELETE FROM gastos_foto WHERE id = $1', [g.id]);
    return { ok: true };
  });

  // ---------- Proveedores: cuentas corrientes ----------
  route('GET', '/api/gastos/proveedores', async ({ user, url }) => {
    permitir(user, 'gastos');
    const l = await localDe(user, url.searchParams.get('sucursal')), d = await datosCC({ query }, l.id), hoy = hoyAR();
    const { rows: pv } = await query('SELECT id, nombre, telefono FROM proveedores'); const N = new Map(pv.map((p) => [Number(p.id), p]));
    const provs = [...new Set([...d.gastos, ...d.pagos].map((x) => x.prov_id))].map((id) => {
      const pagos = d.pagos.filter((x) => x.prov_id === id), cc = cuentaCorriente(d.gastos.filter((x) => x.prov_id === id), pagos), ab = cc.comprobantes.filter((c) => c.abierto > 0.009);
      const venc = ab.filter((c) => c.vence && c.vence < hoy), prox = ab.filter((c) => c.vence && c.vence >= hoy).map((c) => c.vence).sort()[0] || null;
      return { id, nombre: (N.get(id) || {}).nombre || `#${id}`, telefono: (N.get(id) || {}).telefono || null, saldo: cc.saldo, comprobantes: ab.length, vencido: r2(venc.reduce((t, c) => t + c.abierto, 0)), proximo: prox,
        mas_viejo: ab[0] ? ab[0].fecha : null, dias: ab[0] ? diasEntre(ab[0].fecha, hoy) : null, ultimo_pago: pagos.map((p) => p.fecha).sort().pop() || null };
    }).sort((a, b) => b.saldo - a.saldo || a.nombre.localeCompare(b.nombre, 'es'));
    const suma = (f) => r2(provs.reduce((t, p) => t + f(p), 0));
    return { local: l, hoy, proveedores: provs, total: suma((p) => Math.max(0, p.saldo)), a_favor: suma((p) => Math.max(0, -p.saldo)), vencido: suma((p) => p.vencido) };
  });
  route('GET', '/api/gastos/proveedores/:id', async ({ user, params, url }) => {
    permitir(user, 'gastos');
    const l = await localDe(user, url.searchParams.get('sucursal')), id = toInt(params.id);
    const { rows: pv } = await query('SELECT id, nombre, cuit, telefono FROM proveedores WHERE id = $1', [id]); if (!pv[0]) fail(404, 'No existe ese proveedor');
    const d = await datosCC({ query }, l.id, id), cc = cuentaCorriente(d.gastos, d.pagos);
    // resumen de cuenta con saldo corrido (lo pagado en el momento no mueve la cuenta)
    const movs = [...d.gastos.map((g) => ({ tipo: g.monto < 0 ? 'CREDITO' : 'COMPRA', id: g.id, clase: g.clase, fecha: g.fecha, detalle: nombreComp(g), importe: g.monto, con_foto: g.con_foto, vence: g.vence })),
      ...d.pagos.map((p) => ({ tipo: 'PAGO', id: p.id, fecha: p.fecha, detalle: `Pago${p.medio ? ' · ' + p.medio : ''}${p.nota ? ' · ' + p.nota : ''}`, importe: -p.monto, con_foto: p.con_foto }))]
      .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.tipo === 'PAGO') - (b.tipo === 'PAGO') || a.id - b.id));
    let s = 0; movs.forEach((m) => { s = r2(s + m.importe); m.saldo = s; });
    const { rows: contado } = await query("SELECT COUNT(*) AS n, COALESCE(SUM(monto), 0) AS total FROM gastos_foto WHERE sucursal_id = $1 AND prov_id = $2 AND estado = 'CREADO' AND pagado AND clase IN ('PROVEEDOR','EVENTUAL') AND fecha >= $3", [l.id, id, new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10)]);
    return { local: l, hoy: hoyAR(), proveedor: { ...pv[0], id }, saldo: cc.saldo, a_favor: cc.a_favor, pendientes: cc.comprobantes.filter((c) => c.abierto > 0.009).map((c) => ({ ...c, nombre: nombreComp(c) })), movimientos: movs.reverse(),
      tiene_saldo_inicial: d.gastos.some((g) => g.clase === 'SALDO'), contado: { n: Number(contado[0].n), total: Number(contado[0].total) } };
  });
  // Lo que ya se debía (o el saldo a favor) antes de empezar a usar el módulo. No cuenta como gasto.
  route('POST', '/api/gastos/saldo-inicial', async ({ user, body }) => {
    permitir(user, 'gastos');
    const l = await localDe(user, body.sucursal_id, true), monto = r2(num(body.monto) || 0); if (!monto) fail(400, 'Poné el saldo');
    const fecha = fechaOk(body.fecha) && body.fecha <= hoyAR() ? body.fecha : hoyAR();
    return tx(async (db) => {
      const { rows: pv } = await db.query('SELECT id, nombre FROM proveedores WHERE id = $1 FOR UPDATE', [toInt(body.proveedor_id)]); if (!pv[0]) fail(400, 'Elegí el proveedor');
      const { rows: ya } = await db.query("SELECT id FROM gastos_foto WHERE sucursal_id = $1 AND prov_id = $2 AND clase = 'SALDO' AND estado = 'CREADO'", [l.id, pv[0].id]);
      if (ya[0]) fail(409, `${pv[0].nombre} ya tiene un saldo inicial en ${l.nombre}: anulalo antes de cargar otro`);
      const { rows } = await db.query("INSERT INTO gastos_foto (sucursal_id, estado, clase, prov_id, proveedor, fecha, monto, pagado, descripcion, creado_por) VALUES ($1,'CREADO','SALDO',$2,$3,$4,$5,FALSE,$6,$7) RETURNING id", [l.id, pv[0].id, pv[0].nombre, fecha, monto, cap(body.nota, 200) || 'Saldo inicial', user.id]);
      return { ok: true, id: Number(rows[0].id) };
    });
  });

  // ---------- Pagos ----------
  async function planPago(db, user, b) {
    const l = await localDe(user, b.sucursal_id, true), L = await listas(db);
    const { rows: pv } = await db.query('SELECT id, nombre FROM proveedores WHERE id = $1', [toInt(b.proveedor_id)]); if (!pv[0]) fail(400, 'Elegí el proveedor');
    if (!fechaOk(b.fecha) || b.fecha > hoyAR()) fail(400, 'La fecha del pago no puede ser futura');
    const monto = r2(num(b.monto) || 0); if (!(monto > 0)) fail(400, 'Poné cuánto se pagó');
    const medio = L.medios.find((m) => m.id === toInt(b.medio_id)); if (!medio) fail(400, 'Elegí con qué se pagó');
    const provId = Number(pv[0].id), d = await datosCC(db, l.id, provId), antes = cuentaCorriente(d.gastos, d.pagos), despues = cuentaCorriente(d.gastos, [...d.pagos, { monto }]), avisos = [];
    const cancela = despues.comprobantes.map((c, i) => ({ id: c.id, nombre: nombreComp(c), fecha: c.fecha, vence: c.vence, monto: c.monto, debia: antes.comprobantes[i].abierto, paga: r2(antes.comprobantes[i].abierto - c.abierto), queda: c.abierto })).filter((c) => c.paga > 0.009);
    if (antes.saldo <= 0) avisos.push({ nivel: 'alto', texto: `No hay deuda cargada con ${pv[0].nombre} en ${l.nombre}: el pago queda como saldo a favor.` });
    else if (monto > antes.saldo + 0.009) avisos.push({ nivel: 'medio', texto: `Se paga más de lo que se debe: ${plata(monto - antes.saldo)} quedan como saldo a favor.` });
    if (d.pagos.some((p) => p.fecha === b.fecha && p.monto === monto)) avisos.push({ nivel: 'alto', texto: 'Ya hay un pago a este proveedor del mismo día y por el mismo monto: fijate que no esté repetido.' });
    let caja = null; if (b.sale_caja && medio.tipo === 'EFECTIVO' && tiene(user, 'posCaja')) caja = await turnoAbierto(l.id, db);
    const plan = { local: l, proveedor: { id: provId, nombre: pv[0].nombre }, fecha: b.fecha, monto, medio, nota: cap(b.nota, 200), saldo_antes: antes.saldo, saldo_despues: despues.saldo, cancela, caja: caja ? caja.nombre : null, avisos };
    plan.firma = crypto.createHash('sha1').update(JSON.stringify([l.id, provId, b.fecha, monto, medio.id, plan.nota, antes.saldo, plan.caja, cancela.map((c) => [c.id, c.paga])])).digest('hex').slice(0, 20);
    return plan;
  }
  route('POST', '/api/gastos/pagos/plan', async ({ user, body }) => { permitir(user, 'gastos'); return planPago({ query }, user, body); });
  route('POST', '/api/gastos/pagos', async ({ user, body }) => {
    permitir(user, 'gastos');
    const clave = cap(body.clave, 40), foto = leerFoto(body.imagen);
    const previo = async () => { if (!clave) return null; const { rows } = await query('SELECT id FROM gasto_pagos WHERE clave = $1', [clave]); return rows[0] ? { ok: true, id: Number(rows[0].id), repetido: true } : null; };
    const ya = await previo(); if (ya) return ya;
    try {
      return await tx(async (db) => {
        await db.query('SELECT id FROM proveedores WHERE id = $1 FOR UPDATE', [toInt(body.proveedor_id)]);
        const p = await planPago(db, user, body);
        if (!body.firma || body.firma !== p.firma) fail(409, 'La cuenta cambió desde que lo revisaste. Mirá de nuevo el resumen antes de confirmar.');
        const cajaMov = p.caja ? await egresoCaja(db, user, p.local.id, p.medio.id, p.monto, `Pago a ${p.proveedor.nombre}`) : null;
        const { rows } = await db.query(`INSERT INTO gasto_pagos (sucursal_id, prov_id, fecha, monto, medio_id, medio, nota, aplicado, mime, foto, caja_mov_id, clave, creado_por)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,decode($10, 'base64'),$11,$12,$13) RETURNING id`,
        [p.local.id, p.proveedor.id, p.fecha, p.monto, p.medio.id, p.medio.nombre, p.nota, JSON.stringify(p.cancela.map((c) => ({ id: c.id, nombre: c.nombre, fecha: c.fecha, paga: c.paga, queda: c.queda }))), foto ? foto.mime : null, foto ? foto.b64 : null, cajaMov, clave, user.id]);
        return { ok: true, id: Number(rows[0].id), saldo: p.saldo_despues };
      });
    } catch (e) { if (e.code === '23505') { const y = await previo(); if (y) return y; } throw e; }
  });
  route('GET', '/api/gastos/pagos', async ({ user, url }) => {
    permitir(user, 'gastos');
    const sp = url.searchParams, ids = await idsLocales(user, sp.get('sucursal')), v = [enteros(ids)], w = ['p.sucursal_id = ANY($1::int[])'];
    if (toInt(sp.get('proveedor'))) { v.push(toInt(sp.get('proveedor'))); w.push(`p.prov_id = $${v.length}`); }
    if (fechaOk(sp.get('desde'))) { v.push(sp.get('desde')); w.push(`p.fecha >= $${v.length}`); }
    if (fechaOk(sp.get('hasta'))) { v.push(sp.get('hasta')); w.push(`p.fecha <= $${v.length}`); }
    const { rows } = await query(`SELECT p.id, p.fecha::text AS fecha, p.monto, p.medio, p.nota, p.estado, p.aplicado, p.prov_id, v.nombre AS proveedor, u.nombre AS creado_por, p.creado_en, (p.foto IS NOT NULL) AS con_foto
      FROM gasto_pagos p JOIN proveedores v ON v.id = p.prov_id LEFT JOIN usuarios u ON u.id = p.creado_por WHERE ${w.join(' AND ')} ORDER BY p.fecha DESC, p.id DESC LIMIT 200`, v);
    return rows.map((r) => ({ ...r, id: Number(r.id), prov_id: Number(r.prov_id), monto: Number(r.monto), con_foto: si(r.con_foto), aplicado: typeof r.aplicado === 'string' ? JSON.parse(r.aplicado) : r.aplicado || [] }));
  });
  async function pagoDe(user, id) {
    const { rows } = await query('SELECT id, sucursal_id, prov_id, estado, caja_mov_id FROM gasto_pagos WHERE id = $1', [toInt(id)]); const p = rows[0]; if (!p) fail(404, 'No existe ese pago');
    if (!(await locales(user)).some((l) => l.id === Number(p.sucursal_id))) fail(403, 'No podés ver ese pago');
    return p;
  }
  route('POST', '/api/gastos/pagos/:id/anular', async ({ user, params }) => {
    permitir(user, 'gastos'); const p = await pagoDe(user, params.id);
    return tx(async (db) => {
      const { rows } = await db.query("UPDATE gasto_pagos SET estado = 'ANULADO', anulado_por = $2, anulado_en = now() WHERE id = $1 AND estado = 'ACTIVO' RETURNING id", [p.id, user.id]); if (!rows[0]) fail(409, 'Ese pago ya estaba anulado');
      const aviso = await devolverCaja(db, user, p.caja_mov_id, `Pago #${p.id} anulado`);
      return { ok: true, avisos: aviso ? [aviso] : [] };
    });
  });
  const enviarFoto = (rows) => { if (!rows[0] || !rows[0].b64) fail(404, 'No tiene foto'); return { imagen: `data:${rows[0].mime};base64,${String(rows[0].b64).replace(/\s/g, '')}` }; };
  route('GET', '/api/gastos/pagos/:id/foto', async ({ user, params }) => { permitir(user, 'gastos'); const p = await pagoDe(user, params.id); return enviarFoto((await query("SELECT mime, encode(foto, 'base64') AS b64 FROM gasto_pagos WHERE id = $1", [p.id])).rows); });

  // ---------- Categorías ----------
  const FIN = ['GOODS-PURCHASES', 'OPERATIONAL-EXPENSES', 'ADMINISTRATIVE-EXPENSES'];
  route('GET', '/api/gastos/categorias', async ({ user }) => {
    permitir(user, 'gastos');
    const { rows } = await query("SELECT c.id, c.nombre, c.financiera, c.activa, (SELECT COUNT(*) FROM gastos_foto g WHERE g.categoria = c.nombre AND g.clase IS NOT NULL) AS usos FROM gasto_categorias c ORDER BY c.activa DESC, lower(c.nombre)");
    return rows.map((r) => ({ id: Number(r.id), nombre: r.nombre, financiera: r.financiera, activa: si(r.activa), usos: Number(r.usos) }));
  });
  route('POST', '/api/gastos/categorias', async ({ user, body }) => {
    permitir(user, 'gastos'); const n = cap(body.nombre, 120); if (!n) fail(400, 'Poné el nombre');
    const { rows: ya } = await query('SELECT id, nombre, activa FROM gasto_categorias'); const x = ya.find((c) => normNombre(c.nombre) === normNombre(n));
    if (x && si(x.activa)) fail(409, `Ya existe la categoría "${x.nombre}"`);
    if (x) { await query('UPDATE gasto_categorias SET activa = TRUE WHERE id = $1', [x.id]); return { ok: true, id: Number(x.id), nombre: x.nombre }; }
    const { rows } = await query('INSERT INTO gasto_categorias (nombre, financiera) VALUES ($1,$2) RETURNING id', [n, FIN.includes(body.financiera) ? body.financiera : null]);
    return { ok: true, id: Number(rows[0].id), nombre: n };
  });
  // Cambiar el nombre también lo cambia en los gastos cargados; el historial importado queda como estaba
  route('PUT', '/api/gastos/categorias/:id', async ({ user, params, body }) => {
    permitir(user, 'gastos');
    return tx(async (db) => {
      const { rows } = await db.query('SELECT * FROM gasto_categorias WHERE id = $1 FOR UPDATE', [toInt(params.id)]); const c = rows[0]; if (!c) fail(404, 'No existe esa categoría');
      const n = cap(body.nombre, 120) || c.nombre;
      if (n !== c.nombre) { const { rows: ya } = await db.query('SELECT 1 FROM gasto_categorias WHERE nombre = $1 AND id <> $2', [n, c.id]); if (ya[0]) fail(409, `Ya existe la categoría "${n}"`); await db.query('UPDATE gastos_foto SET categoria = $2 WHERE categoria = $1 AND clase IS NOT NULL', [c.nombre, n]); }
      await db.query('UPDATE gasto_categorias SET nombre = $2, financiera = $3, activa = $4 WHERE id = $1', [c.id, n, body.financiera === undefined ? c.financiera : FIN.includes(body.financiera) ? body.financiera : null, body.activa === undefined ? si(c.activa) : !!body.activa]);
      return { ok: true };
    });
  });

  // ---------- Resumen del mes ----------
  route('GET', '/api/gastos/resumen', async ({ user, url }) => {
    permitir(user, 'gastos');
    const l = await localDe(user, url.searchParams.get('sucursal')), hoy = hoyAR(), mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(url.searchParams.get('mes') || '') ? url.searchParams.get('mes') : hoy.slice(0, 7);
    const d1 = `${mes}-01`, d2 = `${mes}-${String(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`, propios = await desdePropios();
    const { rows: g } = await query("SELECT clase, categoria, proveedor, medio, pagado, monto FROM gastos_foto WHERE sucursal_id = $1 AND fecha BETWEEN $2 AND $3 AND estado = 'CREADO' AND clase IN ('EVENTUAL','PROVEEDOR')", [l.id, d1, d2]);
    const { rows: p } = await query("SELECT monto FROM gasto_pagos WHERE sucursal_id = $1 AND fecha BETWEEN $2 AND $3 AND estado = 'ACTIVO'", [l.id, d1, d2]);
    const { rows: h } = await query('SELECT categoria, SUM(monto) AS monto, SUM(gastos) AS n FROM ventas_imp_gastos WHERE sucursal_id = $1 AND fecha BETWEEN $2 AND $3 AND fecha < $4 GROUP BY 1 ORDER BY 2 DESC', [l.id, d1, d2, propios]);
    const { rows: fc } = await query('SELECT nombre, financiera FROM gasto_categorias'); const F = new Map(fc.map((c) => [c.nombre, c.financiera]));
    const agrupar = (k, filas = g) => { const m = new Map(); filas.forEach((x) => { const n = k(x); const o = m.get(n) || { nombre: n, monto: 0, n: 0 }; o.monto = r2(o.monto + Number(x.monto)); o.n++; m.set(n, o); }); return [...m.values()].sort((a, b) => b.monto - a.monto); };
    const suma = (xs) => r2(xs.reduce((t, x) => t + Number(x.monto), 0));
    return { local: l, mes, propios_desde: propios, total: suma(g), cantidad: g.length, eventuales: suma(g.filter((x) => x.clase === 'EVENTUAL')), comprobantes: suma(g.filter((x) => x.clase === 'PROVEEDOR')),
      mercaderia: suma(g.filter((x) => F.get(x.categoria) === 'GOODS-PURCHASES')), contado: suma(g.filter((x) => si(x.pagado))), a_cuenta: suma(g.filter((x) => !si(x.pagado))), pagos: suma(p), salio: r2(suma(g.filter((x) => si(x.pagado))) + suma(p)),
      categorias: agrupar((x) => x.categoria || 'Sin categoría'), proveedores: agrupar((x) => x.proveedor || 'Sin proveedor'), medios: agrupar((x) => (si(x.pagado) ? x.medio || 'Sin medio' : 'Cuenta corriente')),
      historial: { total: suma(h), cantidad: h.reduce((t, x) => t + Number(x.n), 0), categorias: h.map((x) => ({ nombre: x.categoria, monto: Number(x.monto), n: Number(x.n) })) } };
  });
  route('PUT', '/api/gastos/config', async ({ user, body }) => {
    if (user.rol !== 'ADMIN') fail(403, 'Solo el administrador puede cambiar esta fecha');
    if (!fechaOk(body.propios_desde)) fail(400, 'Fecha inválida');
    await query("INSERT INTO app_config (clave, valor) VALUES ('gastos_propios_desde', $1) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()", [body.propios_desde]);
    return { ok: true };
  });

  // ---------- Un gasto (van al final: :id también coincidiría con las rutas de arriba) ----------
  // Qué se va a deshacer si se anula
  async function planAnular(db, g) {
    const stock = [], costos = [], avisos = [];
    if (g.movimiento_id && g.almacen_id) {
      const { rows } = await db.query('SELECT i.producto_id, p.nombre, p.unidad, SUM(i.cantidad) AS entro, COALESCE((SELECT cantidad FROM stock s WHERE s.almacen_id = $2 AND s.producto_id = i.producto_id), 0) AS hay FROM movimiento_items i JOIN productos p ON p.id = i.producto_id WHERE i.movimiento_id = $1 GROUP BY i.producto_id, p.nombre, p.unidad ORDER BY p.nombre', [g.movimiento_id, g.almacen_id]);
      for (const r of rows) { const entro = Number(r.entro), hay = Number(r.hay), saca = Math.min(entro, hay); stock.push({ producto_id: Number(r.producto_id), producto: r.nombre, unidad: r.unidad, saca, hay, queda: hay - saca });
        if (saca < entro) avisos.push(`De "${r.nombre}" entraron ${entro} y quedan ${hay}: se descuentan ${saca}.`); }
    }
    const { rows: cs } = await db.query('SELECT c.*, p.nombre, p.costo AS actual FROM gasto_costos c JOIN productos p ON p.id = c.producto_id WHERE c.gasto_id = $1', [g.id]);
    for (const c of cs) { if (num(c.actual) === num(c.costo)) costos.push({ producto_id: Number(c.producto_id), producto: c.nombre, antes: num(c.actual), despues: num(c.costo_antes), manual: si(c.manual_antes) }); else avisos.push(`El costo de "${c.nombre}" ya cambió después de este gasto: queda como está.`); }
    return { stock, costos, avisos };
  }
  route('GET', '/api/gastos/:id', async ({ user, params }) => {
    permitir(user, 'gastos');
    const g = await gastoDe(user, params.id);
    const { rows: items } = await query('SELECT i.detalle, i.producto_id, p.nombre AS producto, p.unidad, i.creado, i.cantidad_comp, i.factor, i.cantidad, i.importe FROM gasto_items i LEFT JOIN productos p ON p.id = i.producto_id WHERE i.gasto_id = $1 ORDER BY i.orden', [g.id]);
    const { rows: costos } = await query('SELECT p.nombre AS producto, p.unidad, c.costo_antes, c.costo FROM gasto_costos c JOIN productos p ON p.id = c.producto_id WHERE c.gasto_id = $1 ORDER BY p.nombre', [g.id]);
    const { rows: ex } = await query('SELECT u.nombre AS creado_por, g.creado_en, x.nombre AS anulado_por, g.anulado_en, a.nombre AS almacen, s.nombre AS local FROM gastos_foto g LEFT JOIN usuarios u ON u.id = g.creado_por LEFT JOIN usuarios x ON x.id = g.anulado_por LEFT JOIN almacenes a ON a.id = g.almacen_id LEFT JOIN sucursales s ON s.id = g.sucursal_id WHERE g.id = $1', [g.id]);
    let pago = null; if (g.prov_id && !g.pagado && g.estado === 'CREADO' && g.monto > 0) pago = (await saldoDe({ query }, g.sucursal_id, g.prov_id)).comprobantes.find((c) => c.id === g.id) || null;
    return { ...g, ...ex[0], nombre: g.clase === 'EVENTUAL' ? 'Gasto eventual' : g.clase ? nombreComp(g) : 'Gasto anterior', estado_pago: g.pagado ? 'PAGADO' : pago ? pago.estado_pago : null, abierto: pago ? pago.abierto : 0,
      items: items.map((i) => ({ ...i, creado: si(i.creado), cantidad_comp: num(i.cantidad_comp), factor: num(i.factor), cantidad: num(i.cantidad), importe: num(i.importe) })), costos: costos.map((c) => ({ ...c, costo_antes: num(c.costo_antes), costo: num(c.costo) })),
      anular: g.estado === 'CREADO' && g.clase ? await planAnular({ query }, g) : null };
  });
  route('POST', '/api/gastos/:id/anular', async ({ user, params }) => {
    permitir(user, 'gastos');
    const g = await gastoDe(user, params.id); if (!g.clase) fail(409, 'Este gasto se cargó antes de que el módulo fuera propio: no se puede anular desde acá');
    return tx(async (db) => {
      const { rows } = await db.query("UPDATE gastos_foto SET estado = 'ANULADO', anulado_por = $2, anulado_en = now() WHERE id = $1 AND estado = 'CREADO' RETURNING id", [g.id, user.id]); if (!rows[0]) fail(409, 'Este gasto ya estaba anulado');
      const p = await planAnular(db, g), saca = p.stock.filter((s) => s.saca > 0);
      if (saca.length) await registrarMovimiento(db, { tipo: 'AJUSTE', origen_id: g.almacen_id, usuario_id: user.id, referencia: `Gasto #${g.id} anulado`, observacion: 'Se descuenta lo que había entrado con el gasto', items: saca.map((s) => ({ producto_id: s.producto_id, cantidad: s.queda })) });
      for (const c of p.costos) { await db.query('UPDATE productos SET costo = $2, costo_manual = $3, costo_en = now() WHERE id = $1', [c.producto_id, c.despues, c.manual]);
        await db.query("INSERT INTO costo_historial (producto_id, costo_antes, costo, origen, usuario_id) VALUES ($1,$2,$3,'GASTO',$4)", [c.producto_id, c.antes, c.despues, user.id]); }
      const aviso = await devolverCaja(db, user, g.caja_mov_id, `Gasto #${g.id} anulado`); if (aviso) p.avisos.push(aviso);
      return { ok: true, avisos: p.avisos };
    });
  });
  route('GET', '/api/gastos/:id/foto', async ({ user, params }) => {
    permitirAlguno(user, 'gastos', 'gastosBorrador');
    const g = await gastoDe(user, params.id);
    return enviarFoto((await query("SELECT mime, encode(foto, 'base64') AS b64 FROM gastos_foto WHERE id = $1", [g.id])).rows);
  });
};
module.exports.leerQrArca = leerQrArca;
module.exports.buscarProveedor = buscarProveedor;
module.exports.cuentaCorriente = cuentaCorriente;
