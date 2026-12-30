// Agente de WhatsApp: contesta a los clientes en el número de cada local (WhatsApp Cloud API de Meta + Claude).
// - Webhook: GET/POST /api/wa/webhook (Meta). Firma con WA_APP_SECRET; verificación con WA_VERIFY_TOKEN.
// - Usa el mismo token que los avisos (WHATSAPP_TOKEN). Cada local tiene su número (wa_numeros.phone_number_id).
// - Si alguien del local contesta desde el celular (coexistence: smb_message_echoes) o desde la app, el agente se calla
//   en ese chat por unas horas. Lo que no puede resolver se lo deriva al dueño (aviso push a los ADMIN).
// - Reservas y pedidos usan las mismas reglas que la web (src/reservas.js y src/pos.js → .agente).
const crypto = require('crypto');
const push = require('./push');
const TZ = 'America/Argentina/Buenos_Aires';
const GRAPH = () => (process.env.WHATSAPP_API_URL || `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || 'v26.0'}`).replace(/\/$/, '');
const CLAUDE = () => process.env.WA_CLAUDE_URL || process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1/messages';
const MODELO = () => process.env.WA_MODEL || 'claude-sonnet-5-5';
const isT = (v) => v === true || v === 't';
const n = (v) => Number(v) || 0;
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const pesos = (v) => '$' + Math.round(n(v)).toLocaleString('es-AR');

module.exports = function registrarWA({ route, query, fail, permitir, toInt, str }) {
  const timers = new Map(), ocupado = new Set(), pendiente = new Set();

  // ---------- Envío por la API de WhatsApp ----------
  async function graph(phoneId, cuerpo) {
    if (!process.env.WHATSAPP_TOKEN) throw new Error('Falta el token de WhatsApp (Integraciones y claves → WhatsApp)');
    const r = await fetch(`${GRAPH()}/${encodeURIComponent(phoneId)}/messages`, { method: 'POST', signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', ...cuerpo }) });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`WhatsApp respondió HTTP ${r.status}${j && j.error ? ': ' + (j.error.error_data && j.error.error_data.details || j.error.message) : ''}`);
    return j;
  }
  // Guarda y manda un texto (en partes si es largo). En las conversaciones de prueba no se manda nada.
  async function enviar(conv, texto, autor, { usuario = null, datos = null } = {}) {
    texto = String(texto || '').trim(); if (!texto) return;
    const partes = []; let t = texto; while (t.length > 3800) { let k = t.lastIndexOf('\n', 3800); if (k < 1500) k = 3800; partes.push(t.slice(0, k)); t = t.slice(k).trim(); } partes.push(t);
    for (const p of partes) {
      let waId = null, error = null;
      if (!isT(conv.prueba)) { try { const j = await graph(conv.phone_number_id, { to: conv.cliente_wa, type: 'text', text: { body: p, preview_url: true } }); waId = j && j.messages && j.messages[0] && j.messages[0].id; } catch (e) { error = e.message.slice(0, 300); } }
      await query('INSERT INTO wa_mensajes (conversacion_id, autor, texto, wa_id, estado, error, datos, usuario_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [conv.id, autor, p, waId, error ? 'failed' : isT(conv.prueba) ? null : 'sent', error, datos ? JSON.stringify(datos) : null, usuario]);
      if (error) throw new Error(error);
    }
    await query('UPDATE wa_conversaciones SET ultimo_en = now() WHERE id = $1', [conv.id]);
  }
  async function leido(conv, msgId) { if (isT(conv.prueba) || !msgId) return; try { await graph(conv.phone_number_id, { status: 'read', message_id: msgId, typing_indicator: { type: 'text' } }); } catch (_) { /* no importa */ } }

  // ---------- Datos del local para el agente ----------
  async function numeroDe(phoneId) { const { rows } = await query('SELECT * FROM wa_numeros WHERE phone_number_id = $1', [phoneId]); return rows[0] || null; }
  async function contexto(suc) {
    const RES = require('./reservas').agente, POS = require('./pos').agente;
    const { rows: nr } = await query('SELECT * FROM wa_numeros WHERE sucursal_id = $1', [suc]);
    const cfg = RES ? await RES.local(suc).catch(() => null) : null;
    const op = POS ? await POS.opciones(suc).catch(() => null) : null;
    const ah = RES ? RES.ahora() : null;
    const hor = cfg && cfg.horarios.some(Boolean) ? cfg.horarios.map((h, d) => `${DIAS[d]}: ${h ? `${h.abre} a ${h.cierra}` : 'cerrado'}`).join('; ') : null;
    return { nombre: cfg ? cfg.nombre : `Local ${suc}`, info: nr[0] && nr[0].info, cfg, op, hor, abierto: cfg && hor ? RES.abierto(cfg) : null, ahora: ah };
  }
  function sistema(ctx, conv) {
    const ah = ctx.ahora; const hoy = ah ? `${DIAS[ah.dow]} ${ah.fecha.split('-').reverse().join('/')} ${String(Math.floor(ah.min / 60)).padStart(2, '0')}:${String(ah.min % 60).padStart(2, '0')}` : new Date().toLocaleString('es-AR', { timeZone: TZ });
    const op = ctx.op;
    return `Sos quien atiende el WhatsApp de ${ctx.nombre}, un local gastronómico de Junín (provincia de Buenos Aires, Argentina). Hablás con clientes.
Hoy es ${hoy} (hora de Argentina).${ctx.abierto == null ? '' : ctx.abierto ? ' Ahora el local está ABIERTO.' : ' Ahora el local está CERRADO.'}
${ctx.hor ? `Horarios: ${ctx.hor}.` : ''}${ctx.cfg && ctx.cfg.direccion ? `\nDirección: ${ctx.cfg.direccion}${ctx.cfg.barrio ? ', ' + ctx.cfg.barrio : ''}.` : ''}${ctx.cfg && ctx.cfg.instagram ? `\nInstagram: ${ctx.cfg.instagram}.` : ''}
${ctx.info ? `\nLo que sabés del local (información cargada por el dueño, es la fuente de verdad):\n${ctx.info}\n` : ''}
Reservas: ${ctx.cfg && ctx.cfg.reservas_activas ? `se toman de ${ctx.cfg.res_desde} a ${ctx.cfg.res_hasta}, hasta ${ctx.cfg.res_max_personas} personas por mesa (más que eso es un evento)${ctx.cfg.res_auto ? '; quedan confirmadas al instante' : '; el local las confirma'}.${ctx.cfg.res_nota ? ' ' + ctx.cfg.res_nota : ''}` : 'se toman por acá y el local las confirma a mano.'}
Pedidos: ${op && op.activo ? `${[op.delivery && `delivery (envío ${op.envio ? pesos(op.envio) : 'sin cargo'})`, op.retiro && 'retiro en el local'].filter(Boolean).join(' y ') || 'no disponibles'}${op.minimo ? `, pedido mínimo ${pesos(op.minimo)}` : ''}, demora aproximada ${op.demora} min${op.desde && op.hasta ? `, se toman de ${op.desde} a ${op.hasta}` : ''}. Las bebidas con alcohol para llevar tienen horario límite por ley (si el sistema las rechaza, explicalo y ofrecé seguir sin ellas), se paga con ${Object.values(op.pagos || {}).join(', ')}${op.alias ? ` (alias para transferir: ${op.alias})` : ''}. ${op.abierto ? 'Ahora se están tomando pedidos.' : 'AHORA NO se están tomando pedidos (el local cerró la toma de pedidos): avisale al cliente y ofrecé reservar o pedir más tarde.'}${op.mensaje ? ' ' + op.mensaje : ''}` : 'este local no toma pedidos por ahora.'}
El cliente escribe desde el número +${conv.cliente_wa}${conv.cliente_nombre ? ` y se llama (según WhatsApp) ${conv.cliente_nombre}` : ''}.

Cómo atender:
- Escribí como una persona del local: castellano rioplatense, cálido, breve (2 a 5 líneas), sin formalidades de más. Podés usar algún emoji. Nada de markdown con # ni tablas; para listas usá guiones. Negritas con *asterisco simple*.
- No inventes nada: precios, productos, horarios y disponibilidad salen de las herramientas o de la información de arriba. Si no lo sabés, decilo y ofrecé consultarlo (derivar_al_dueno).
- Carta y precios: usá ver_carta. No mandes la carta entera: mostrá lo que pidió o lo más relevante (máximo 10 ítems) con su precio.
- Reservas: necesitás fecha, hora, cantidad de personas y nombre. Consultá ver_turnos antes. Antes de crear_reserva, repetí los datos y pedí que confirme. Después contá si quedó confirmada o si el local la confirma.
- Pedidos: armá el pedido con productos de ver_carta (usá los id), preguntá si es delivery (con dirección) o retiro, nombre y forma de pago. Antes de crear_pedido mostrá el resumen con el total y pedí que confirme con un "sí". Aclarale que el local lo confirma y le avisamos por acá.
- Derivá al dueño (derivar_al_dueno) si hay un reclamo, un problema con un pedido o un pago, un pedido de evento grande o presupuesto, proveedores o trabajo, temas de personal, o si el cliente pide hablar con una persona. Después avisale al cliente que alguien del local le va a escribir.
- No hables de otros temas que no tengan que ver con el local. No des datos internos (costos, empleados, ventas).
- Si mandan audio, foto o sticker, decí con amabilidad que por ahora solo leés mensajes de texto.`;
  }
  const HERRAMIENTAS = [
    { name: 'ver_carta', description: 'Productos de la carta de este local con id, categoría, descripción y precio. Filtrá por texto o categoría para no traer todo.', input_schema: { type: 'object', properties: { buscar: { type: 'string', description: 'Palabras a buscar en nombre, descripción o categoría (ej. "pizza", "ipa", "sin tacc")' }, categoria: { type: 'string' } } } },
    { name: 'ver_turnos', description: 'Horarios con lugar para reservar una mesa en una fecha.', input_schema: { type: 'object', required: ['fecha', 'personas'], properties: { fecha: { type: 'string', description: 'AAAA-MM-DD' }, personas: { type: 'integer' } } } },
    { name: 'crear_reserva', description: 'Crea la reserva una vez que el cliente confirmó los datos.', input_schema: { type: 'object', required: ['fecha', 'hora', 'personas', 'nombre'], properties: { fecha: { type: 'string', description: 'AAAA-MM-DD' }, hora: { type: 'string', description: 'HH:MM' }, personas: { type: 'integer' }, nombre: { type: 'string' }, ocasion: { type: 'string', description: 'cumpleaños, aniversario, etc.' }, comentario: { type: 'string' } } } },
    { name: 'mis_reservas', description: 'Reservas activas (de hoy en adelante) hechas desde el número de este cliente.', input_schema: { type: 'object', properties: {} } },
    { name: 'cancelar_reserva', description: 'Cancela una reserva del cliente (id de mis_reservas) cuando lo pide.', input_schema: { type: 'object', required: ['id'], properties: { id: { type: 'integer' } } } },
    { name: 'crear_pedido', description: 'Carga el pedido (delivery o retiro) una vez que el cliente confirmó el resumen y el total. Queda para que el local lo acepte.', input_schema: { type: 'object', required: ['tipo', 'items', 'nombre', 'pago'], properties: {
      tipo: { type: 'string', enum: ['DELIVERY', 'RETIRO'] }, items: { type: 'array', items: { type: 'object', required: ['id', 'cantidad'], properties: { id: { type: 'integer' }, cantidad: { type: 'integer' }, nota: { type: 'string' } } } },
      nombre: { type: 'string' }, direccion: { type: 'string' }, pago: { type: 'string', enum: ['EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'QR'] }, paga_con: { type: 'number', description: 'Si paga en efectivo, con cuánto' }, nota: { type: 'string' } } } },
    { name: 'mis_pedidos', description: 'Estado de los pedidos de los últimos 2 días hechos desde el número de este cliente.', input_schema: { type: 'object', properties: {} } },
    { name: 'derivar_al_dueno', description: 'Pasa la conversación a una persona del local y le avisa al dueño. El agente deja de contestar en este chat.', input_schema: { type: 'object', required: ['motivo'], properties: { motivo: { type: 'string', description: 'En una línea, qué necesita el cliente' } } } },
  ];
  async function ejecutar(nombre, inp, conv) {
    const RES = require('./reservas').agente, POS = require('./pos').agente;
    const suc = Number(conv.sucursal_id), tel = '+' + conv.cliente_wa, prueba = isT(conv.prueba);
    switch (nombre) {
      case 'ver_carta': {
        if (!POS) return { error: 'Carta no disponible' };
        let ps = await POS.carta(suc);
        const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (inp.categoria) ps = ps.filter((p) => norm(p.categoria).includes(norm(inp.categoria)));
        if (inp.buscar) { const ws = norm(inp.buscar).split(/\s+/).filter((w) => w.length > 1); ps = ps.filter((p) => ws.some((w) => norm(`${p.nombre} ${p.descripcion} ${p.categoria}`).includes(w.replace(/s$/, '')))); }
        const cats = [...new Set((await POS.carta(suc)).map((p) => p.categoria))];
        return { categorias: cats, productos: ps.slice(0, 60), total_encontrados: ps.length };
      }
      case 'ver_turnos': return RES ? RES.turnos(suc, inp.fecha, toInt(inp.personas) || 2) : { error: 'Reservas no disponibles' };
      case 'crear_reserva':
        if (prueba) return { ok: true, prueba: true, nota: 'MODO PRUEBA: no se guardó ninguna reserva', ...inp };
        return RES.crear({ suc, fecha: inp.fecha, hora: inp.hora, personas: inp.personas, nombre: inp.nombre, celular: tel, ocasion: inp.ocasion, comentario: inp.comentario });
      case 'mis_reservas': return RES ? RES.delCliente(tel) : [];
      case 'cancelar_reserva': if (prueba) return { ok: true, prueba: true }; return RES.cancelar(inp.id, tel);
      case 'crear_pedido': {
        if (!POS) return { error: 'Pedidos no disponibles' };
        if (prueba) { const ps = new Map((await POS.carta(suc)).map((p) => [p.id, p])); const items = (inp.items || []).map((i) => ({ ...i, nombre: (ps.get(toInt(i.id)) || {}).nombre, precio: (ps.get(toInt(i.id)) || {}).precio })); const op = await POS.opciones(suc);
          const sub = items.reduce((t, i) => t + n(i.precio) * n(i.cantidad), 0); return { ok: true, prueba: true, nota: 'MODO PRUEBA: no se cargó ningún pedido', items, subtotal: sub, envio: inp.tipo === 'DELIVERY' ? op.envio : 0, total: sub + (inp.tipo === 'DELIVERY' ? op.envio : 0) }; }
        const r = await POS.pedir({ l: suc, tipo: inp.tipo, items: inp.items, nombre: inp.nombre, telefono: tel, direccion: inp.direccion, pago: inp.pago, paga_con: inp.paga_con, nota: [inp.nota, 'Pedido por WhatsApp'].filter(Boolean).join(' · ') });
        return { ok: true, numero: r.id, total: r.total, envio: r.envio, items: r.items.map((i) => `${i.cantidad} × ${i.nombre}`), aviso: 'El local tiene que aceptarlo; cuando lo acepte le avisamos por acá con la demora.' };
      }
      case 'mis_pedidos': return POS ? POS.delCliente(tel) : [];
      case 'derivar_al_dueno': {
        const motivo = str(inp.motivo, 300) || 'Pidió hablar con una persona';
        await query("UPDATE wa_conversaciones SET derivada = TRUE, derivada_motivo = $2, modo = 'PERSONA', persona_hasta = now() + interval '24 hours' WHERE id = $1", [conv.id, motivo]);
        conv.modo = 'PERSONA';
        if (!prueba) {
          const { rows } = await query("SELECT id FROM usuarios WHERE activo AND rol = 'ADMIN'");
          const ctx = await query('SELECT nombre FROM sucursales WHERE id = $1', [suc]);
          await push.enviarAUsuarios(rows.map((x) => Number(x.id)), { title: `💬 WhatsApp ${(ctx.rows[0] || {}).nombre || ''}: te necesitan`, body: `${conv.cliente_nombre || '+' + conv.cliente_wa}: ${motivo}`.slice(0, 180), url: `/#/whatsapp?c=${conv.id}`, tag: `wa-${conv.id}` }).catch(() => {});
        }
        return { ok: true, nota: 'Listo: le avisamos al dueño. Decile al cliente que alguien del local le va a escribir por acá.' };
      }
      default: return { error: 'Herramienta desconocida' };
    }
  }

  // ---------- El agente contesta ----------
  async function historial(convId) {
    const { rows } = await query("SELECT autor, texto, tipo FROM wa_mensajes WHERE conversacion_id = $1 AND creado_en > now() - interval '3 days' ORDER BY id DESC LIMIT 40", [convId]);
    const msgs = [];
    for (const m of rows.reverse()) {
      if (m.autor === 'SISTEMA') continue;
      const role = m.autor === 'CLIENTE' ? 'user' : 'assistant';
      const txt = m.autor === 'CLIENTE' && m.tipo !== 'text' ? `[El cliente mandó un ${m.tipo}${m.texto ? ': ' + m.texto : ''}]` : (m.autor === 'PERSONA' || m.autor === 'CELULAR' ? `[Respondió una persona del local] ${m.texto || ''}` : m.texto || '');
      if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += '\n' + txt; else msgs.push({ role, content: txt });
    }
    while (msgs.length && msgs[0].role !== 'user') msgs.shift();
    return msgs;
  }
  async function responder(convId) {
    if (ocupado.has(convId)) { pendiente.add(convId); return; }
    ocupado.add(convId);
    try {
      const { rows } = await query('SELECT * FROM wa_conversaciones WHERE id = $1', [convId]); const conv = rows[0]; if (!conv) return;
      if (conv.modo === 'PERSONA' && (!conv.persona_hasta || new Date(conv.persona_hasta) > new Date())) return;
      if (conv.modo === 'PERSONA') await query("UPDATE wa_conversaciones SET modo = 'BOT', persona_hasta = NULL WHERE id = $1", [convId]);
      if (!process.env.ANTHROPIC_API_KEY) throw new Error('Falta la clave de Claude');
      const ctx = await contexto(conv.sucursal_id);
      const messages = await historial(convId);
      if (!messages.length || messages[messages.length - 1].role !== 'user') return;
      const acciones = [];
      for (let vuelta = 0; vuelta < 8; vuelta++) {
        const r = await fetch(CLAUDE(), { method: 'POST', signal: AbortSignal.timeout(90000), headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
          body: JSON.stringify({ model: MODELO(), max_tokens: 1500, system: sistema(ctx, conv), tools: HERRAMIENTAS, messages }) });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error(`Claude respondió HTTP ${r.status}${j && j.error ? ': ' + j.error.message : ''}`);
        const usos = (j.content || []).filter((c) => c.type === 'tool_use');
        const texto = (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
        if (!usos.length) { if (texto) await enviar(conv, texto, 'AGENTE', { datos: acciones.length ? { acciones } : null }); return; }
        messages.push({ role: 'assistant', content: j.content });
        const res = [];
        for (const u of usos) {
          let out; try { out = await ejecutar(u.name, u.input || {}, conv); } catch (e) { out = { error: e.message }; }
          acciones.push({ herramienta: u.name, entrada: u.input, resultado: out && out.error ? { error: out.error } : u.name === 'ver_carta' ? { encontrados: out.total_encontrados } : out });
          res.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(out).slice(0, 30000), is_error: !!(out && out.error) });
        }
        messages.push({ role: 'user', content: res });
      }
    } catch (e) {
      console.error('Agente WhatsApp:', e.message);
      await query("INSERT INTO wa_mensajes (conversacion_id, autor, texto) VALUES ($1, 'SISTEMA', $2)", [convId, `El agente no pudo contestar: ${e.message}`.slice(0, 500)]).catch(() => {});
    } finally {
      ocupado.delete(convId);
      if (pendiente.delete(convId)) programar(convId, 500);
    }
  }
  // Espera unos segundos por si el cliente manda varios mensajes seguidos
  function programar(convId, ms = Number(process.env.WA_ESPERA_MS || 3500)) { clearTimeout(timers.get(convId)); timers.set(convId, setTimeout(() => { timers.delete(convId); responder(convId); }, ms)); }

  // ---------- Webhook de Meta ----------
  async function conversacion(numero, waId, nombre) {
    const { rows } = await query(`INSERT INTO wa_conversaciones (sucursal_id, phone_number_id, cliente_wa, cliente_nombre) VALUES ($1,$2,$3,$4)
      ON CONFLICT (phone_number_id, cliente_wa) DO UPDATE SET cliente_nombre = COALESCE(EXCLUDED.cliente_nombre, wa_conversaciones.cliente_nombre), sucursal_id = EXCLUDED.sucursal_id RETURNING *`,
    [numero.sucursal_id, numero.phone_number_id, waId, nombre ? String(nombre).slice(0, 120) : null]);
    return rows[0];
  }
  const textoDe = (m) => (m.type === 'text' ? m.text && m.text.body : m.type === 'interactive' ? (m.interactive.button_reply || m.interactive.list_reply || {}).title : m.type === 'button' ? m.button && m.button.text
    : m.type === 'location' ? `Ubicación: ${m.location.latitude},${m.location.longitude}${m.location.address ? ' ' + m.location.address : ''}` : (m[m.type] && m[m.type].caption) || null);
  async function procesar(cuerpo) {
    for (const e of cuerpo.entry || []) for (const ch of e.changes || []) {
      const v = ch.value || {}; const phoneId = v.metadata && v.metadata.phone_number_id; if (!phoneId) continue;
      const numero = await numeroDe(phoneId); if (!numero || !isT(numero.activo)) continue;
      if (ch.field === 'messages') {
        for (const m of v.messages || []) {
          const ct = (v.contacts || []).find((c) => c.wa_id === m.from) || {};
          const conv = await conversacion(numero, m.from, ct.profile && ct.profile.name);
          const tipo = m.type === 'interactive' || m.type === 'button' ? 'text' : m.type;
          const { rows: ins } = await query('INSERT INTO wa_mensajes (conversacion_id, autor, tipo, texto, wa_id, datos) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (wa_id) DO NOTHING RETURNING id',
            [conv.id, 'CLIENTE', tipo, textoDe(m), m.id, JSON.stringify({ type: m.type })]);
          if (!ins.length) continue; // repetido
          await query('UPDATE wa_conversaciones SET ultimo_en = now(), ultimo_cliente_en = now(), no_leidos = no_leidos + 1 WHERE id = $1', [conv.id]);
          const pausado = conv.modo === 'PERSONA' && (!conv.persona_hasta || new Date(conv.persona_hasta) > new Date());
          if (isT(numero.agente_activo) && !pausado) { leido(conv, m.id); programar(conv.id); }
        }
        for (const s of v.statuses || []) await query('UPDATE wa_mensajes SET estado = $2, error = COALESCE($3, error) WHERE wa_id = $1', [s.id, s.status, s.errors && s.errors[0] ? String(s.errors[0].title || s.errors[0].message).slice(0, 300) : null]);
      } else if (ch.field === 'smb_message_echoes') {
        // Alguien del local contestó desde el celular (WhatsApp Business app): se guarda y el agente se calla en ese chat
        for (const m of v.message_echoes || []) {
          const conv = await conversacion(numero, m.to, null);
          const { rows: ins } = await query('INSERT INTO wa_mensajes (conversacion_id, autor, tipo, texto, wa_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (wa_id) DO NOTHING RETURNING id', [conv.id, 'CELULAR', m.type === 'text' ? 'text' : m.type, textoDe(m), m.id]);
          if (ins.length) await query("UPDATE wa_conversaciones SET modo = 'PERSONA', persona_hasta = now() + make_interval(mins => $2::int), ultimo_en = now(), no_leidos = 0 WHERE id = $1", [conv.id, Math.round(n(numero.pausa_horas || 3) * 60)]);
        }
      }
    }
  }
  route('GET', '/api/wa/webhook', async ({ url }) => {
    const ok = url.searchParams.get('hub.mode') === 'subscribe' && process.env.WA_VERIFY_TOKEN && url.searchParams.get('hub.verify_token') === process.env.WA_VERIFY_TOKEN;
    if (!ok) fail(403, 'Token de verificación incorrecto');
    return { __raw: { headers: { 'Content-Type': 'text/plain' }, body: String(url.searchParams.get('hub.challenge') || '') } };
  }, { auth: false });
  route('POST', '/api/wa/webhook', async ({ req, body }) => {
    if (process.env.WA_APP_SECRET) {
      const firma = String(req.headers['x-hub-signature-256'] || '');
      const esperada = 'sha256=' + crypto.createHmac('sha256', process.env.WA_APP_SECRET).update(req.rawBody || Buffer.from('')).digest('hex');
      if (firma.length !== esperada.length || !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))) fail(401, 'Firma inválida');
    }
    procesar(body).catch((e) => console.error('Webhook WhatsApp:', e.message));
    return { ok: true };
  }, { auth: false });

  // ---------- Avisos al cliente cuando el local resuelve ----------
  async function convDeTel(suc, tel) {
    const wa = String(tel || '').replace(/\D/g, ''); if (!wa) return null;
    const { rows } = await query("SELECT * FROM wa_conversaciones WHERE sucursal_id = $1 AND cliente_wa = $2 AND NOT prueba ORDER BY ultimo_en DESC LIMIT 1", [suc, wa]);
    return rows[0] || null;
  }
  module.exports.avisoReserva = async (id) => {
    const { rows } = await query('SELECT r.*, s.nombre AS local FROM reservas r JOIN sucursales s ON s.id = r.sucursal_id WHERE r.id = $1', [id]); const r = rows[0]; if (!r) return;
    const conv = await convDeTel(r.sucursal_id, r.celular); if (!conv) return;
    const f = new Date(`${String(r.fecha instanceof Date ? r.fecha.toISOString() : r.fecha).slice(0, 10)}T12:00:00Z`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
    const h = String(r.hora).slice(0, 5);
    const t = r.estado === 'CONFIRMADA' ? `¡Hola ${r.nombre}! Tu reserva en ${r.local} quedó *confirmada* ✅\n${f} a las ${h} · ${r.personas} personas.${r.respuesta ? '\n' + r.respuesta : ''}\n¡Te esperamos!`
      : r.estado === 'CANCELADA' ? `Hola ${r.nombre}, tu reserva en ${r.local} del ${f} a las ${h} quedó cancelada.${r.respuesta ? ' ' + r.respuesta : ''} Si querés buscamos otro horario.`
        : r.estado === 'PENDIENTE' ? `Hola ${r.nombre}, actualizamos tu reserva en ${r.local}: ${f} a las ${h} · ${r.personas} personas.` : null;
    if (t) await enviar(conv, t, 'AGENTE', { datos: { aviso: 'reserva', reserva_id: Number(r.id) } });
  };
  module.exports.avisoPedido = async (id) => {
    const POS = require('./pos').agente; if (!POS) return;
    const p = await POS.datos(id); if (!p || String(p.ip) !== 'WHATSAPP') return;
    const conv = await convDeTel(p.sucursal_id, p.telefono); if (!conv) return;
    const t = p.estado === 'ACEPTADO' ? `¡${p.nombre}, tu pedido n.º ${p.id} en ${p.local} fue aceptado! 🙌${p.demora ? ` Estará ${p.tipo === 'DELIVERY' ? 'llegando' : 'listo para retirar'} en unos ${p.demora} minutos.` : ''} Total ${pesos(p.total)}.`
      : p.estado === 'RECHAZADO' ? `${p.nombre}, lamentablemente ${p.local} no pudo tomar tu pedido n.º ${p.id}${p.motivo ? `: ${p.motivo}` : ''}. Perdón por las molestias 🙏` : null;
    if (t) await enviar(conv, t, 'AGENTE', { datos: { aviso: 'pedido', pedido_id: Number(p.id) } });
  };

  // ---------- Pantallas ----------
  const convOut = (c) => ({ id: Number(c.id), sucursal_id: c.sucursal_id == null ? null : Number(c.sucursal_id), local: c.local, cliente_wa: c.cliente_wa, cliente_nombre: c.cliente_nombre, modo: c.modo, persona_hasta: c.persona_hasta,
    derivada: isT(c.derivada), derivada_motivo: c.derivada_motivo, prueba: isT(c.prueba), no_leidos: n(c.no_leidos), ultimo_en: c.ultimo_en, ultimo_cliente_en: c.ultimo_cliente_en, ultimo_texto: c.ultimo_texto, ultimo_autor: c.ultimo_autor });
  route('GET', '/api/wa/conversaciones', async ({ user, url }) => {
    permitir(user, 'whatsapp');
    const w = ['NOT c.prueba'], v = [];
    if (url.searchParams.get('suc')) { v.push(toInt(url.searchParams.get('suc'))); w.push(`c.sucursal_id = $${v.length}`); }
    if (url.searchParams.get('f') === 'derivadas') w.push('c.derivada');
    if (url.searchParams.get('f') === 'persona') w.push("c.modo = 'PERSONA'");
    if (url.searchParams.get('q')) { v.push(`%${String(url.searchParams.get('q')).slice(0, 60)}%`); w.push(`(c.cliente_nombre ILIKE $${v.length} OR c.cliente_wa ILIKE $${v.length} OR EXISTS (SELECT 1 FROM wa_mensajes m WHERE m.conversacion_id = c.id AND m.texto ILIKE $${v.length}))`); }
    const { rows } = await query(`SELECT c.*, s.nombre AS local, lm.texto AS ultimo_texto, lm.autor AS ultimo_autor FROM wa_conversaciones c LEFT JOIN sucursales s ON s.id = c.sucursal_id
      LEFT JOIN LATERAL (SELECT texto, autor FROM wa_mensajes m WHERE m.conversacion_id = c.id ORDER BY id DESC LIMIT 1) lm ON TRUE WHERE ${w.join(' AND ')} ORDER BY c.ultimo_en DESC LIMIT 200`, v);
    const { rows: nums } = await query('SELECT w.*, s.nombre AS local FROM wa_numeros w JOIN sucursales s ON s.id = w.sucursal_id ORDER BY w.sucursal_id');
    return { conversaciones: rows.map(convOut), numeros: nums.map((x) => ({ sucursal_id: Number(x.sucursal_id), local: x.local, numero: x.numero, agente_activo: isT(x.agente_activo), conectado: !!x.phone_number_id })) };
  });
  route('GET', '/api/wa/conversaciones/:id', async ({ user, params }) => {
    permitir(user, 'whatsapp');
    const { rows } = await query('SELECT c.*, s.nombre AS local FROM wa_conversaciones c LEFT JOIN sucursales s ON s.id = c.sucursal_id WHERE c.id = $1', [toInt(params.id)]);
    if (!rows[0]) fail(404, 'Conversación inexistente');
    const { rows: ms } = await query('SELECT m.*, u.nombre AS usuario FROM wa_mensajes m LEFT JOIN usuarios u ON u.id = m.usuario_id WHERE m.conversacion_id = $1 ORDER BY m.id DESC LIMIT 300', [rows[0].id]);
    if (!isT(rows[0].prueba)) await query('UPDATE wa_conversaciones SET no_leidos = 0 WHERE id = $1', [rows[0].id]);
    return { ...convOut(rows[0]), mensajes: ms.reverse().map((m) => ({ id: Number(m.id), autor: m.autor, tipo: m.tipo, texto: m.texto, estado: m.estado, error: m.error, datos: m.datos ? (typeof m.datos === 'string' ? JSON.parse(m.datos) : m.datos) : null, usuario: m.usuario, creado_en: m.creado_en })) };
  });
  route('POST', '/api/wa/conversaciones/:id/enviar', async ({ user, params, body }) => {
    permitir(user, 'whatsapp');
    const { rows } = await query('SELECT c.*, w.pausa_horas FROM wa_conversaciones c LEFT JOIN wa_numeros w ON w.phone_number_id = c.phone_number_id WHERE c.id = $1', [toInt(params.id)]);
    const conv = rows[0]; if (!conv) fail(404, 'Conversación inexistente');
    const texto = String(body.texto || '').trim().slice(0, 3900); if (!texto) fail(400, 'Escribí el mensaje');
    if (conv.ultimo_cliente_en && Date.now() - new Date(conv.ultimo_cliente_en) > 24 * 3600e3) fail(409, 'Pasaron más de 24 h desde el último mensaje del cliente: WhatsApp no deja escribirle hasta que vuelva a escribir');
    try { await enviar(conv, texto, 'PERSONA', { usuario: user.id }); } catch (e) { fail(502, e.message); }
    await query("UPDATE wa_conversaciones SET modo = 'PERSONA', persona_hasta = now() + make_interval(mins => $2::int), no_leidos = 0 WHERE id = $1", [conv.id, Math.round(n(conv.pausa_horas || 3) * 60)]);
    return { ok: true };
  });
  route('POST', '/api/wa/conversaciones/:id/modo', async ({ user, params, body }) => {
    permitir(user, 'whatsapp');
    const bot = body.modo === 'BOT';
    const { rows } = await query(`UPDATE wa_conversaciones SET modo = $2, persona_hasta = ${bot ? 'NULL' : "now() + interval '24 hours'"}, derivada = CASE WHEN $2 = 'BOT' THEN FALSE ELSE derivada END WHERE id = $1 RETURNING id`, [toInt(params.id), bot ? 'BOT' : 'PERSONA']);
    if (!rows[0]) fail(404, 'Conversación inexistente');
    return { ok: true };
  });
  route('POST', '/api/wa/conversaciones/:id/resuelta', async ({ user, params }) => {
    permitir(user, 'whatsapp');
    await query('UPDATE wa_conversaciones SET derivada = FALSE WHERE id = $1', [toInt(params.id)]);
    return { ok: true };
  });

  // Configuración por local
  route('GET', '/api/wa/config', async ({ user }) => {
    permitir(user, 'whatsapp');
    const { rows: ss } = await query('SELECT w.*, s.id AS sid, s.nombre AS snombre FROM sucursales s LEFT JOIN wa_numeros w ON w.sucursal_id = s.id WHERE s.activo ORDER BY s.id');
    return { locales: ss.map((x) => ({ sucursal_id: Number(x.sid), local: x.snombre, phone_number_id: x.phone_number_id || '', numero: x.numero || '', activo: x.activo == null ? true : isT(x.activo), agente_activo: x.agente_activo == null ? true : isT(x.agente_activo), pausa_horas: x.pausa_horas == null ? 3 : n(x.pausa_horas), info: x.info || '' })),
      token: !!process.env.WHATSAPP_TOKEN, secreto: !!process.env.WA_APP_SECRET, verify: process.env.WA_VERIFY_TOKEN || '', claude: !!process.env.ANTHROPIC_API_KEY, modelo: MODELO(),
      webhook: `${(process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || 'https://vinilo-almacen.onrender.com').replace(/\/$/, '')}/api/wa/webhook` };
  });
  route('PUT', '/api/wa/config/:suc', async ({ user, params, body }) => {
    permitir(user, 'whatsapp');
    const suc = toInt(params.suc);
    const pid = String(body.phone_number_id || '').replace(/\D/g, '').slice(0, 40) || null;
    if (pid) { const { rows } = await query('SELECT sucursal_id FROM wa_numeros WHERE phone_number_id = $1 AND sucursal_id <> $2', [pid, suc]); if (rows.length) fail(409, 'Ese número ya está asignado a otro local'); }
    await query(`INSERT INTO wa_numeros (sucursal_id, phone_number_id, numero, activo, agente_activo, pausa_horas, info, actualizado_en) VALUES ($1,$2,$3,$4,$5,$6,$7, now())
      ON CONFLICT (sucursal_id) DO UPDATE SET phone_number_id = EXCLUDED.phone_number_id, numero = EXCLUDED.numero, activo = EXCLUDED.activo, agente_activo = EXCLUDED.agente_activo, pausa_horas = EXCLUDED.pausa_horas, info = EXCLUDED.info, actualizado_en = now()`,
    [suc, pid, str(body.numero, 30), body.activo !== false, body.agente_activo !== false, Math.max(0.25, Math.min(72, Number(body.pausa_horas) || 3)), String(body.info || '').slice(0, 8000) || null]);
    await query('UPDATE wa_conversaciones SET phone_number_id = $2 WHERE sucursal_id = $1 AND NOT prueba AND phone_number_id IS DISTINCT FROM $2 AND NOT EXISTS (SELECT 1 FROM wa_conversaciones c2 WHERE c2.phone_number_id = $2 AND c2.cliente_wa = wa_conversaciones.cliente_wa)', [suc, pid]).catch(() => {});
    return { ok: true };
  });

  // Simulador: chatear con el agente desde la app (no manda nada a WhatsApp ni guarda reservas/pedidos)
  route('POST', '/api/wa/probar', async ({ user, body }) => {
    permitir(user, 'whatsapp');
    const suc = toInt(body.sucursal_id); if (!suc) fail(400, 'Elegí el local');
    const clave = `PRUEBA-${user.id}-${suc}`;
    if (body.reiniciar) { await query('DELETE FROM wa_conversaciones WHERE prueba AND cliente_wa = $1', [clave]); if (!body.texto) return { mensajes: [] }; }
    const { rows } = await query(`INSERT INTO wa_conversaciones (sucursal_id, phone_number_id, cliente_wa, cliente_nombre, prueba) VALUES ($1, $2, $2, $3, TRUE)
      ON CONFLICT (phone_number_id, cliente_wa) DO UPDATE SET ultimo_en = now(), modo = 'BOT', persona_hasta = NULL RETURNING *`, [suc, clave, user.nombre]);
    const conv = rows[0];
    const texto = String(body.texto || '').trim().slice(0, 2000);
    if (texto) { await query("INSERT INTO wa_mensajes (conversacion_id, autor, texto) VALUES ($1, 'CLIENTE', $2)", [conv.id, texto]); await responder(conv.id); }
    const { rows: ms } = await query('SELECT id, autor, texto, datos, creado_en FROM wa_mensajes WHERE conversacion_id = $1 ORDER BY id', [conv.id]);
    return { mensajes: ms.map((m) => ({ id: Number(m.id), autor: m.autor, texto: m.texto, datos: m.datos ? (typeof m.datos === 'string' ? JSON.parse(m.datos) : m.datos) : null, creado_en: m.creado_en })) };
  });
};
