// Integraciones: el administrador carga y cambia desde la app las claves de Fudo, reloj, Mercado Pago, WhatsApp,
// ARCA, IA y clima. Lo cargado en la app tiene prioridad; si una clave no está cargada, se usa la de Render.
// Los secretos se guardan cifrados y nunca se devuelven enteros (solo los últimos 4 caracteres).
const crypto = require('crypto');

const GRUPOS = [
  { id: 'fudo', nombre: 'Fudo', desc: 'Ventas, productos, gastos y reservas de los dos locales.', campos: [
    { clave: 'FUDO_API_KEY', nombre: 'API key · Galpón', secreto: true },
    { clave: 'FUDO_API_SECRET', nombre: 'API secret · Galpón', secreto: true },
    { clave: 'FUDO_NOMBRE', nombre: 'Nombre de la cuenta · Galpón', ayuda: 'Ej.: VINILO GALPON' },
    { clave: 'FUDO_SUCURSAL_ID', nombre: 'Sucursal de la app · Galpón', ayuda: 'Número de sucursal de la app a la que corresponde esta cuenta', tipo: 'numero' },
    { clave: 'FUDO_BAR_API_KEY', nombre: 'API key · Bar', secreto: true },
    { clave: 'FUDO_BAR_API_SECRET', nombre: 'API secret · Bar', secreto: true },
    { clave: 'FUDO_BAR_NOMBRE', nombre: 'Nombre de la cuenta · Bar', ayuda: 'Ej.: VINILO BAR' },
    { clave: 'FUDO_BAR_SUCURSAL_ID', nombre: 'Sucursal de la app · Bar', tipo: 'numero' },
    { clave: 'FUDO_SYNC_MINUTES', nombre: 'Sincronizar cada (minutos)', tipo: 'numero', reinicio: true, ayuda: '0 apaga la sincronización automática' },
  ] },
  { id: 'reloj', nombre: 'Reloj de fichadas (CrossChex)', desc: 'Trae las fichadas del reloj para las horas del personal.', campos: [
    { clave: 'CROSSCHEX_API_KEY', nombre: 'API key', secreto: true },
    { clave: 'CROSSCHEX_API_SECRET', nombre: 'API secret', secreto: true },
    { clave: 'CROSSCHEX_CORTE_HORA', nombre: 'Hora de corte de la jornada', tipo: 'numero', ayuda: 'Lo fichado antes de esta hora cuenta para el día anterior (0 a 12)' },
    { clave: 'CROSSCHEX_SYNC_MINUTES', nombre: 'Sincronizar cada (minutos)', tipo: 'numero', reinicio: true },
  ] },
  { id: 'mp', nombre: 'Mercado Pago', desc: 'Cobros con QR y cuenta de ingresos y egresos.', campos: [
    { clave: 'MP_ACCESS_TOKEN', nombre: 'Access token de producción · Galpón', secreto: true, ayuda: 'Mercado Pago Developers → Tus integraciones → tu aplicación → Credenciales de producción' },
    { clave: 'MP_ACCESS_TOKEN_BAR', nombre: 'Access token de producción · Bar', secreto: true, ayuda: 'Solo si el Bar tiene otra cuenta de Mercado Pago' },
  ] },
  { id: 'whatsapp', nombre: 'WhatsApp Business', desc: 'Avisos automáticos y agente que contesta a los clientes (Cloud API de Meta). Los números de cada local se cargan en WhatsApp → Configuración.', campos: [
    { clave: 'WHATSAPP_TOKEN', nombre: 'Token permanente', secreto: true },
    { clave: 'WHATSAPP_PHONE_ID', nombre: 'Phone number ID' },
    { clave: 'WHATSAPP_LANG', nombre: 'Idioma de las plantillas', ayuda: 'Ej.: es_AR' },
    { clave: 'WA_APP_SECRET', nombre: 'Clave secreta de la app (App Secret)', secreto: true, ayuda: 'Agente de WhatsApp: comprueba que los mensajes que llegan vienen de Meta' },
    { clave: 'WA_VERIFY_TOKEN', nombre: 'Token de verificación del webhook', ayuda: 'Agente de WhatsApp: una palabra cualquiera, la misma que pongas en Meta al configurar el webhook' },
    { clave: 'WA_MODEL', nombre: 'Modelo del agente de WhatsApp', ayuda: 'Vacío = claude-sonnet-5-5 (rápido)' },
  ] },
  { id: 'arca', nombre: 'ARCA (factura electrónica)', desc: 'Certificado y clave privada para facturar.', campos: [
    { clave: 'ARCA_CERT', nombre: 'Certificado (.crt / .pem)', secreto: true, tipo: 'archivo' },
    { clave: 'ARCA_KEY', nombre: 'Clave privada (.key)', secreto: true, tipo: 'archivo' },
  ] },
  { id: 'ia', nombre: 'Inteligencia artificial (Anthropic)', desc: 'Lectura de tickets de gastos, Vinilito y el informe semanal del agente.', campos: [
    { clave: 'ANTHROPIC_API_KEY', nombre: 'API key', secreto: true },
    { clave: 'GASTOS_MODEL', nombre: 'Modelo para leer tickets', ayuda: 'Vacío = el que trae la app' },
    { clave: 'VINILITO_MODEL', nombre: 'Modelo de Vinilito', ayuda: 'Vacío = el que trae la app' },
    { clave: 'INFORME_MODEL', nombre: 'Modelo del informe semanal', ayuda: 'Vacío = claude-opus-5-5' },
  ] },
  { id: 'clima', nombre: 'Clima', desc: 'Pronóstico de la noche en el Inicio.', campos: [
    { clave: 'CLIMA_CIUDAD', nombre: 'Ciudad', ayuda: 'Ej.: Junín (Bs. As.)' },
    { clave: 'CLIMA_LAT', nombre: 'Latitud', tipo: 'numero' },
    { clave: 'CLIMA_LON', nombre: 'Longitud', tipo: 'numero' },
  ] },
];
const CAMPOS = new Map(GRUPOS.flatMap((g) => g.campos.map((c) => [c.clave, { ...c, grupo: g.id }])));
const ORIGINAL = Object.fromEntries([...CAMPOS.keys()].map((k) => [k, process.env[k]])); // lo de Render al arrancar

const llaveMaestra = () => { const s = process.env.CONFIG_SECRET || process.env.SESSION_SECRET || ''; return s ? crypto.createHash('sha256').update(`vinilo-parametros:${s}`).digest() : null; };
const idLlave = (k) => crypto.createHash('sha256').update(k).digest('hex').slice(0, 8);
function cifrar(txt) {
  const k = llaveMaestra(); if (!k) throw new Error('Falta CONFIG_SECRET en Render: sin eso no se pueden guardar claves');
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const ct = Buffer.concat([c.update(String(txt), 'utf8'), c.final()]);
  return ['v1', idLlave(k), iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}
function descifrar(v) {
  const [ver, kid, iv, tag, ct] = String(v).split(':');
  const k = llaveMaestra(); if (ver !== 'v1' || !k || kid !== idLlave(k)) return null;
  try { const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64')); d.setAuthTag(Buffer.from(tag, 'base64')); return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8'); }
  catch (_) { return null; }
}
const isT = (v) => v === true || v === 't';

let ilegibles = new Set();
/** Lee lo guardado en la app y lo aplica (sobre lo de Render). Llamar al arrancar y después de cada cambio. */
async function cargar(query) {
  const { rows } = await query('SELECT clave, valor, secreto FROM app_parametros');
  const app = new Map(); ilegibles = new Set();
  for (const r of rows) { if (!CAMPOS.has(r.clave)) continue; const v = isT(r.secreto) ? descifrar(r.valor) : r.valor; if (v == null) ilegibles.add(r.clave); else app.set(r.clave, v); }
  for (const k of CAMPOS.keys()) {
    const v = app.has(k) ? app.get(k) : ORIGINAL[k];
    if (v === undefined || v === '') delete process.env[k]; else process.env[k] = v;
  }
  // Credenciales nuevas: olvidar los tokens viejos
  try { require('./fudo').olvidarToken(); } catch (_) { /* nada */ }
  try { require('./crosschex').olvidarToken(); } catch (_) { /* nada */ }
  return app.size;
}

const fetchJ = async (url, opc = {}) => { const r = await fetch(url, { ...opc, signal: AbortSignal.timeout(15000) }); let j = null; try { j = await r.json(); } catch (_) { /* nada */ } return { ok: r.ok, status: r.status, j }; };
const PRUEBAS = {
  async fudo() {
    const fudo = require('./fudo'); const out = [];
    for (const c of fudo.cuentasTablero()) {
      try { const r = await c.get('/products', { 'page[size]': 1, 'page[number]': 1 }); out.push(`${c.nombre}: conectada${r && Array.isArray(r.data) ? '' : ' (respuesta rara)'}`); }
      catch (e) { out.push(`${c.nombre}: ${e.message}`); throw new Error(out.join(' · ')); }
    }
    if (!out.length) throw new Error('Faltan la API key y el secret');
    return out.join(' · ');
  },
  async reloj() { const cx = require('./crosschex'); if (!cx.configurado()) throw new Error('Faltan la API key y el secret'); await cx.probar(); return 'El reloj respondió bien'; },
  async mp() {
    const out = [];
    for (const [k, lbl] of [['MP_ACCESS_TOKEN', 'Galpón'], ['MP_ACCESS_TOKEN_BAR', 'Bar']]) {
      if (!process.env[k]) continue;
      const r = await fetchJ('https://api.mercadopago.com/users/me', { headers: { Authorization: `Bearer ${process.env[k]}` } });
      if (!r.ok) throw new Error(`${lbl}: Mercado Pago rechazó el token (HTTP ${r.status})`);
      out.push(`${lbl}: cuenta ${(r.j && (r.j.nickname || r.j.email || r.j.id)) || 'OK'}`);
    }
    if (!out.length) throw new Error('Falta el access token');
    return out.join(' · ');
  },
  async whatsapp() {
    if (!process.env.WHATSAPP_TOKEN) throw new Error('Falta el token');
    if (!process.env.WHATSAPP_PHONE_ID) { const base0 = (process.env.WHATSAPP_API_URL || `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || 'v26.0'}`).replace(/\/$/, ''); const r0 = await fetchJ(`${base0}/me`, { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` } }); if (!r0.ok) throw new Error(`Meta rechazó el token (HTTP ${r0.status}${r0.j && r0.j.error ? ': ' + r0.j.error.message : ''})`); return `Token válido (${r0.j.name || r0.j.id || 'ok'})`; }
    const base = (process.env.WHATSAPP_API_URL || `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || 'v26.0'}`).replace(/\/$/, '');
    const r = await fetchJ(`${base}/${encodeURIComponent(process.env.WHATSAPP_PHONE_ID)}?fields=display_phone_number,verified_name`, { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` } });
    if (!r.ok) throw new Error(`Meta rechazó los datos (HTTP ${r.status}${r.j && r.j.error ? ': ' + r.j.error.message : ''})`);
    return `Número ${r.j.display_phone_number || ''} · ${r.j.verified_name || ''}`.trim();
  },
  async arca() {
    const pem = (s) => String(s || '').replace(/\\n/g, '\n');
    if (!process.env.ARCA_CERT || !process.env.ARCA_KEY) throw new Error('Faltan el certificado y la clave');
    const cert = new crypto.X509Certificate(pem(process.env.ARCA_CERT));
    const key = crypto.createPrivateKey(pem(process.env.ARCA_KEY));
    if (!cert.checkPrivateKey(key)) throw new Error('La clave privada no corresponde a este certificado');
    const vence = new Date(cert.validTo);
    const dias = Math.round((vence - Date.now()) / 86400e3);
    if (dias < 0) throw new Error(`El certificado venció el ${vence.toLocaleDateString('es-AR')}`);
    const cn = (cert.subject.match(/CN=([^\n,]+)/) || [])[1] || '';
    return `Certificado ${cn} válido hasta el ${vence.toLocaleDateString('es-AR')} (${dias} días)${dias < 30 ? ' · ¡renovalo pronto!' : ''}`;
  },
  async ia() {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('Falta la API key');
    const r = await fetchJ('https://api.anthropic.com/v1/models?limit=1', { headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' } });
    if (!r.ok) throw new Error(`Anthropic rechazó la clave (HTTP ${r.status})`);
    return 'La clave funciona';
  },
  async clima() { const c = require('./clima'); return `Ciudad: ${process.env.CLIMA_CIUDAD || 'Junín (Bs. As.)'} (${process.env.CLIMA_LAT || '-34.5853'}, ${process.env.CLIMA_LON || '-60.9589'})${c ? '' : ''}`; },
};

module.exports = function registrarParametros({ route, query, fail, verifyPassword }) {
  const soloAdmin = (user) => { if (!user || user.rol !== 'ADMIN') fail(403, 'Solo los administradores pueden ver y cambiar las integraciones'); };

  route('GET', '/api/parametros', async ({ user }) => {
    soloAdmin(user);
    const { rows } = await query(`SELECT p.clave, p.valor, p.secreto, p.fin, p.actualizado_en, u.nombre AS por FROM app_parametros p LEFT JOIN usuarios u ON u.id = p.actualizado_por`);
    const app = new Map(rows.map((r) => [r.clave, r]));
    const fin4 = (v) => (v ? String(v).replace(/\s+/g, '').slice(-4) : '');
    return {
      llave: process.env.CONFIG_SECRET ? 'propia' : process.env.SESSION_SECRET ? 'sesion' : 'ninguna',
      grupos: GRUPOS.map((g) => ({ id: g.id, nombre: g.nombre, desc: g.desc, campos: g.campos.map((c) => {
        const a = app.get(c.clave), render = ORIGINAL[c.clave];
        const origen = a ? 'app' : render ? 'render' : 'falta';
        return { clave: c.clave, nombre: c.nombre, ayuda: c.ayuda || '', secreto: !!c.secreto, tipo: c.tipo || 'texto', reinicio: !!c.reinicio, origen, ilegible: ilegibles.has(c.clave),
          valor: c.secreto ? null : (a ? a.valor : render || ''), fin: c.secreto ? (a ? a.fin : fin4(render)) : null, por: a ? a.por : null, en: a ? a.actualizado_en : null, hay_render: !!render };
      }) })),
    };
  });

  route('POST', '/api/parametros', async ({ user, body }) => {
    soloAdmin(user);
    const c = CAMPOS.get(String(body.clave || '')); if (!c) fail(400, 'Ajuste desconocido');
    const { rows: u } = await query('SELECT password_hash FROM usuarios WHERE id = $1', [user.id]);
    if (!u.length || !verifyPassword(String(body.password || ''), u[0].password_hash)) fail(400, 'Tu contraseña no es correcta');
    if (body.quitar) {
      await query('DELETE FROM app_parametros WHERE clave = $1', [c.clave]);
      await query('INSERT INTO app_parametros_log (clave, accion, usuario_id, detalle) VALUES ($1, $2, $3, $4)', [c.clave, 'QUITADO', user.id, ORIGINAL[c.clave] ? 'Vuelve a usar el de Render' : 'Queda sin cargar']);
    } else {
      let v = String(body.valor ?? '').trim();
      if (!v) fail(400, 'Escribí el valor (o usá «Quitar»)');
      if (v.length > 20000) fail(400, 'El valor es demasiado largo');
      if (c.tipo === 'numero' && !Number.isFinite(Number(v))) fail(400, `${c.nombre}: tiene que ser un número`);
      if (c.tipo === 'archivo' && !/-----BEGIN [A-Z ]+-----/.test(v)) fail(400, 'Eso no parece un certificado o clave en formato PEM («-----BEGIN …»)');
      if (c.clave === 'ARCA_CERT') { try { new crypto.X509Certificate(v); } catch (_) { fail(400, 'No se pudo leer el certificado'); } }
      if (c.clave === 'ARCA_KEY') { try { crypto.createPrivateKey(v); } catch (_) { fail(400, 'No se pudo leer la clave privada'); } }
      const guardado = c.secreto ? cifrar(v) : v;
      const fin = c.secreto ? v.replace(/-----(BEGIN|END) [A-Z ]+-----/g, '').replace(/\s+/g, '').slice(-4) : null;
      await query(`INSERT INTO app_parametros (clave, valor, secreto, fin, actualizado_por, actualizado_en) VALUES ($1,$2,$3,$4,$5, now())
        ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, secreto = EXCLUDED.secreto, fin = EXCLUDED.fin, actualizado_por = EXCLUDED.actualizado_por, actualizado_en = now()`,
      [c.clave, guardado, !!c.secreto, fin, user.id]);
      await query('INSERT INTO app_parametros_log (clave, accion, usuario_id, detalle) VALUES ($1, $2, $3, $4)', [c.clave, 'CAMBIADO', user.id, c.secreto ? `termina en ${fin}` : v.slice(0, 120)]);
    }
    await cargar(query);
    return { ok: true, reinicio: !!c.reinicio };
  });

  // Ver una clave completa: pide la contraseña y queda en el historial
  route('POST', '/api/parametros/ver', async ({ user, body }) => {
    soloAdmin(user);
    const c = CAMPOS.get(String(body.clave || '')); if (!c) fail(400, 'Ajuste desconocido');
    const { rows: u } = await query('SELECT password_hash FROM usuarios WHERE id = $1', [user.id]);
    if (!u.length || !verifyPassword(String(body.password || ''), u[0].password_hash)) fail(400, 'Tu contraseña no es correcta');
    const { rows } = await query('SELECT valor, secreto FROM app_parametros WHERE clave = $1', [c.clave]);
    let valor = null, origen = 'falta';
    if (rows.length) { valor = isT(rows[0].secreto) ? descifrar(rows[0].valor) : rows[0].valor; origen = 'app'; if (valor == null) fail(400, 'Esta clave se guardó con otra llave y no se puede leer: volvé a cargarla'); }
    else if (ORIGINAL[c.clave]) { valor = ORIGINAL[c.clave]; origen = 'render'; }
    if (valor == null) fail(404, 'No hay ningún valor cargado');
    await query('INSERT INTO app_parametros_log (clave, accion, usuario_id, detalle) VALUES ($1, $2, $3, $4)', [c.clave, 'VISTO', user.id, origen === 'app' ? 'Valor de la app' : 'Valor de Render']);
    return { valor, origen };
  });

  route('POST', '/api/parametros/probar', async ({ user, body }) => {
    soloAdmin(user);
    const f = PRUEBAS[String(body.grupo || '')]; if (!f) fail(400, 'Integración desconocida');
    try { return { ok: true, mensaje: await f() }; }
    catch (e) { const red = /fetch failed|ENOTFOUND|ECONNREFUSED|timeout|aborted/i.test(e.message); return { ok: false, mensaje: red ? `No se pudo conectar con el servicio (${e.message}). Probá de nuevo en un rato.` : e.message }; }
  });

  route('GET', '/api/parametros/historial', async ({ user }) => {
    soloAdmin(user);
    const { rows } = await query(`SELECT l.clave, l.accion, l.detalle, l.en, u.nombre AS por FROM app_parametros_log l LEFT JOIN usuarios u ON u.id = l.usuario_id ORDER BY l.en DESC LIMIT 100`);
    return rows.map((r) => ({ ...r, nombre: (CAMPOS.get(r.clave) || {}).nombre || r.clave, grupo: (GRUPOS.find((g) => g.id === (CAMPOS.get(r.clave) || {}).grupo) || {}).nombre || '' }));
  });
};
module.exports.cargar = cargar;
