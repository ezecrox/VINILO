// Página web para clientes y reservas.
// Público (sin login): datos de cada local, turnos libres, reservar, ver y cancelar la reserva con su token.
// Personal (permiso "reservas"): agenda por día, confirmar, cancelar, marcar llegada o ausencia, asignar mesa,
// cargar reservas por teléfono. Configuración de la web y de los cupos: permiso "reservasConfig".
const crypto = require('crypto');
const TZ = 'America/Argentina/Buenos_Aires';
const ESTADOS = ['PENDIENTE', 'CONFIRMADA', 'CANCELADA', 'LLEGO', 'NO_VINO'];
const OCUPAN = "('PENDIENTE','CONFIRMADA','LLEGO')";
const n = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const si = (v) => v === true || v === 't' || v === 'true';
const hhmm = (t) => (t ? String(t).slice(0, 5) : null);
const aMin = (t) => { const [h, m] = String(t).slice(0, 5).split(':').map(Number); return h * 60 + m; };
const deMin = (x) => { const v = ((x % 1440) + 1440) % 1440; return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };
const jsonArr = (t) => { try { const v = typeof t === 'string' ? JSON.parse(t) : t; return Array.isArray(v) ? v : []; } catch (_) { return []; } };
const fechaOk = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(String(f || '')) ? String(f) : null);
const horaOk = (h) => (/^\d{1,2}:\d{2}$/.test(String(h || '')) ? String(h).padStart(5, '0') : null);

// Fecha y hora de Buenos Aires como texto
function ahoraBA() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute), dow: new Date(`${p.year}-${p.month}-${p.day}T12:00:00Z`).getUTCDay() };
}
const sumarDias = (f, d) => { const x = new Date(`${f}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
const dowDe = (f) => new Date(`${f}T12:00:00Z`).getUTCDay();
const diffDias = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 864e5);

const DEF = { visible: true, carta_publica: true, reservas_activas: false, res_auto: false, res_dias: '0123456', res_desde: '20:00', res_hasta: '23:00', res_intervalo: 30, res_duracion: 120,
  res_cupo: 40, res_max_personas: 12, res_anticipacion: 2, res_dias_max: 30, eventos: true, horarios: [] };
function cfgDe(r, suc) {
  const c = r ? { ...r } : { ...DEF, sucursal_id: suc.id };
  return {
    sucursal_id: Number(suc.id), nombre: suc.nombre, visible: r ? si(c.visible) : true, titulo: c.titulo || null, descripcion: c.descripcion || null, direccion: c.direccion || suc.direccion || null,
    barrio: c.barrio || null, telefono: c.telefono || null, whatsapp: c.whatsapp || null, instagram: c.instagram || null, mapa_url: c.mapa_url || null,
    horarios: (() => { const h = jsonArr(c.horarios); return [0, 1, 2, 3, 4, 5, 6].map((d) => (h[d] && h[d].abre && h[d].cierra ? { abre: hhmm(h[d].abre), cierra: hhmm(h[d].cierra) } : null)); })(),
    carta_publica: r ? si(c.carta_publica) : true, reservas_activas: si(c.reservas_activas), res_auto: si(c.res_auto), res_dias: String(c.res_dias || '0123456'),
    res_desde: hhmm(c.res_desde) || '20:00', res_hasta: hhmm(c.res_hasta) || '23:00', res_intervalo: Number(c.res_intervalo) || 30, res_duracion: Number(c.res_duracion) || 120,
    res_cupo: Number(c.res_cupo) || 40, res_max_personas: Number(c.res_max_personas) || 12, res_anticipacion: n(c.res_anticipacion) ?? 2, res_dias_max: Number(c.res_dias_max) || 30,
    res_nota: c.res_nota || null, eventos: r ? si(c.eventos) : true,
  };
}
// ¿Abierto ahora? (contempla horarios que pasan la medianoche)
function abiertoAhora(cfg) {
  const a = ahoraBA();
  const hoy = cfg.horarios[a.dow], ayer = cfg.horarios[(a.dow + 6) % 7];
  const dentro = (h, min, deAyer) => {
    if (!h) return false;
    const ab = aMin(h.abre), ci = aMin(h.cierra);
    if (ci > ab) return !deAyer && min >= ab && min < ci;
    return deAyer ? min < ci : min >= ab;
  };
  return dentro(hoy, a.min, false) || dentro(ayer, a.min, true);
}
// Turnos de un día (las horas después de medianoche cuentan como del mismo día de servicio)
function turnosDe(cfg) {
  const d = aMin(cfg.res_desde); let h = aMin(cfg.res_hasta); if (h <= d) h += 1440;
  const out = []; for (let m = d; m <= h && out.length < 96; m += Math.max(10, cfg.res_intervalo)) out.push(m);
  return out;
}
const minServicio = (cfg, hora) => { const d = aMin(cfg.res_desde), m = aMin(hora); return m < d && aMin(cfg.res_hasta) < d ? m + 1440 : m; };

module.exports = function reservas({ route, query, tx, fail, permitir, toInt, str }) {
  const push = require('./push');
  const rf = require('./reservas_fudo')({ query });
  const aFudo = (id) => rf.despues(id).catch((e) => ({ error: e.message })); // manda a Fudo lo que cambió en la app
  const intentos = new Map();
  const limitar = (clave, max, ms) => { const t = Date.now(); const h = (intentos.get(clave) || []).filter((x) => t - x < ms); if (h.length >= max) fail(429, 'Demasiados intentos. Probá de nuevo en un rato.'); h.push(t); intentos.set(clave, h); };
  const ipDe = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().slice(0, 60);

  async function locales() {
    const { rows: ss } = await query('SELECT id, nombre, direccion FROM sucursales WHERE activo ORDER BY id');
    const { rows: ws } = await query('SELECT * FROM web_locales');
    return ss.map((s) => cfgDe(ws.find((w) => Number(w.sucursal_id) === Number(s.id)), s));
  }
  async function local(suc) {
    const l = (await locales()).find((x) => x.sucursal_id === Number(suc));
    if (!l) fail(404, 'Local inexistente');
    return l;
  }
  // Personas ya reservadas que se superponen con un turno
  async function ocupados(suc, fecha, cfg, excepto = null) {
    const { rows } = await query(`SELECT hora, personas FROM reservas WHERE sucursal_id = $1 AND fecha = $2 AND tipo = 'MESA' AND estado IN ${OCUPAN}${excepto ? ' AND id <> $3' : ''}`, excepto ? [suc, fecha, excepto] : [suc, fecha]);
    return rows.map((r) => ({ m: minServicio(cfg, hhmm(r.hora)), p: Number(r.personas) }));
  }
  function libresEn(cfg, ocup, m) { return cfg.res_cupo - ocup.filter((o) => Math.abs(o.m - m) < cfg.res_duracion).reduce((a, o) => a + o.p, 0); }
  async function turnos(cfg, fecha, personas) {
    const a = ahoraBA();
    const dd = diffDias(a.fecha, fecha);
    if (dd < 0 || dd > cfg.res_dias_max) return { cerrado: 'Fecha fuera de rango', turnos: [] };
    if (!cfg.res_dias.includes(String(dowDe(fecha)))) return { cerrado: 'Ese día no tomamos reservas', turnos: [] };
    const ocup = await ocupados(cfg.sucursal_id, fecha, cfg);
    const limite = a.min + cfg.res_anticipacion * 60;
    return { turnos: turnosDe(cfg).map((m) => {
      const pasado = dd === 0 ? m < limite : dd === 1 && m >= 1440 ? false : false;
      const libres = libresEn(cfg, ocup, m);
      return { hora: deMin(m), libre: !pasado && libres >= personas, pocos: !pasado && libres >= personas && libres - personas < Math.max(4, cfg.res_cupo * 0.15) };
    }) };
  }
  const salida = (r, cfg) => ({ token: r.token, id: Number(r.id), sucursal_id: Number(r.sucursal_id), local: cfg ? cfg.nombre : undefined, tipo: r.tipo,
    fecha: String(r.fecha instanceof Date ? r.fecha.toISOString().slice(0, 10) : r.fecha).slice(0, 10), hora: hhmm(r.hora), personas: Number(r.personas),
    nombre: r.nombre, ocasion: r.ocasion, comentario: r.comentario, estado: r.estado, respuesta: r.respuesta, creado_en: r.creado_en });
  async function avisar(suc, titulo, cuerpo) {
    try {
      const { rows } = await query(`SELECT u.id FROM usuarios u LEFT JOIN roles r ON r.codigo = u.rol WHERE u.activo AND (u.rol = 'ADMIN' OR (',' || COALESCE(r.permisos, '') || ',') LIKE '%,reservas,%')
        AND (NOT EXISTS (SELECT 1 FROM usuario_sucursales us WHERE us.usuario_id = u.id) OR EXISTS (SELECT 1 FROM usuario_sucursales us WHERE us.usuario_id = u.id AND us.sucursal_id = $1))`, [suc]);
      if (rows.length) await push.enviarAUsuarios(rows.map((r) => Number(r.id)), { title: titulo, body: cuerpo, url: '/#/reservas', tag: 'reserva' });
    } catch (e) { console.error('Aviso de reserva:', e.message); }
  }

  // ---------------- Público ----------------
  route('GET', '/api/web/info', async () => {
    const ls = (await locales()).filter((l) => l.visible);
    const { rows: on } = await query('SELECT sucursal_id FROM pos_config WHERE online_activo').catch(() => ({ rows: [] }));
    const online = new Set(on.map((r) => Number(r.sucursal_id)));
    const { rows: cc } = await query("SELECT valor FROM app_config WHERE clave = 'coins_config'").catch(() => ({ rows: [] }));
    let coins = { activo: false, nombre: 'Vinilo Coins' }; try { const c = JSON.parse(cc[0].valor); coins = { activo: c.activo !== false, nombre: c.nombre || 'Vinilo Coins' }; } catch (_) { coins.activo = true; }
    return {
      coins,
      locales: ls.map((l) => ({ id: l.sucursal_id, nombre: l.nombre, titulo: l.titulo, descripcion: l.descripcion, direccion: l.direccion, barrio: l.barrio, telefono: l.telefono, whatsapp: l.whatsapp,
        instagram: l.instagram, mapa_url: l.mapa_url, horarios: l.horarios, abierto: abiertoAhora(l), carta: l.carta_publica, pedir: online.has(l.sucursal_id),
        reservas: l.reservas_activas ? { max_personas: l.res_max_personas, dias_max: l.res_dias_max, dias: l.res_dias, nota: l.res_nota, desde: l.res_desde, hasta: l.res_hasta } : null, eventos: l.eventos })),
    };
  }, { auth: false });

  route('GET', '/api/web/turnos', async ({ url }) => {
    const cfg = await local(toInt(url.searchParams.get('l')));
    if (!cfg.reservas_activas || !cfg.visible) fail(409, `${cfg.nombre} no está tomando reservas online`);
    const fecha = fechaOk(url.searchParams.get('fecha')); if (!fecha) fail(400, 'Elegí la fecha');
    const personas = Math.max(1, toInt(url.searchParams.get('personas')) || 2);
    return turnos(cfg, fecha, personas);
  }, { auth: false });

  route('POST', '/api/web/reservas', async ({ req, body }) => {
    limitar('res:' + ipDe(req), 10, 3600e3);
    const cfg = await local(toInt(body.local));
    const tipo = body.tipo === 'EVENTO' ? 'EVENTO' : 'MESA';
    if (!cfg.visible || (tipo === 'MESA' ? !cfg.reservas_activas : !cfg.eventos)) fail(409, `${cfg.nombre} no está tomando ${tipo === 'MESA' ? 'reservas' : 'consultas de eventos'} online`);
    const fecha = fechaOk(body.fecha); if (!fecha) fail(400, 'Elegí la fecha');
    const hora = horaOk(body.hora); if (!hora) fail(400, 'Elegí el horario');
    const personas = toInt(body.personas); if (!(personas >= 1 && personas <= (tipo === 'MESA' ? cfg.res_max_personas : 500))) fail(400, tipo === 'MESA' ? `Para más de ${cfg.res_max_personas} personas consultanos como evento` : 'Revisá la cantidad de personas');
    const nombre = str(body.nombre, 80); if (!nombre || nombre.length < 2) fail(400, 'Poné tu nombre');
    const celular = String(body.celular || '').replace(/[^\d+]/g, '').slice(0, 20); if (celular.replace(/\D/g, '').length < 8) fail(400, 'Poné un celular de contacto');
    const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email || '') ? str(body.email, 120) : null;
    const a = ahoraBA(); const dd = diffDias(a.fecha, fecha);
    if (dd < 0) fail(400, 'Esa fecha ya pasó');
    if (tipo === 'MESA') {
      const t = await turnos(cfg, fecha, personas);
      if (t.cerrado) fail(409, t.cerrado);
      const turno = t.turnos.find((x) => x.hora === hora);
      if (!turno) fail(400, 'Ese horario no está disponible');
      if (!turno.libre) fail(409, 'Ese horario se completó. Elegí otro.');
    } else if (dd > 365) fail(400, 'Elegí una fecha dentro del próximo año');
    // Si está logueado en Vinilo Coins, la reserva queda asociada
    let coinsId = null;
    const ct = String(req.headers['x-coins-token'] || '').slice(0, 64);
    if (ct) { const { rows } = await query('SELECT id FROM coins_clientes WHERE token = $1 AND activo', [ct]).catch(() => ({ rows: [] })); if (rows[0]) coinsId = Number(rows[0].id); }
    const { rows: dup } = await query(`SELECT 1 FROM reservas WHERE sucursal_id = $1 AND fecha = $2 AND celular = $3 AND estado IN ('PENDIENTE','CONFIRMADA') AND creado_en > now() - interval '10 minutes'`, [cfg.sucursal_id, fecha, celular]);
    if (dup.length) fail(409, 'Ya tenés una reserva para ese día: revisá el link que te dimos');
    const token = crypto.randomBytes(18).toString('base64url');
    const estado = tipo === 'MESA' && cfg.res_auto ? 'CONFIRMADA' : 'PENDIENTE';
    const { rows } = await query(`INSERT INTO reservas (sucursal_id, token, tipo, fecha, hora, personas, nombre, celular, email, ocasion, comentario, estado, origen, coins_cliente_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'WEB',$13) RETURNING *`,
      [cfg.sucursal_id, token, tipo, fecha, hora, personas, nombre, celular, email, str(body.ocasion, 40), str(body.comentario, 500), estado, coinsId]);
    const fTxt = new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
    if (estado === 'CONFIRMADA') aFudo(Number(rows[0].id));
    avisar(cfg.sucursal_id, tipo === 'EVENTO' ? '🎉 Consulta de evento' : estado === 'CONFIRMADA' ? '📅 Nueva reserva' : '📅 Reserva para confirmar',
      `${nombre} · ${personas} ${personas === 1 ? 'persona' : 'personas'} · ${fTxt} ${hora} · ${cfg.nombre}`);
    return salida(rows[0], cfg);
  }, { auth: false });

  route('GET', '/api/web/reservas/:token', async ({ params }) => {
    const { rows } = await query('SELECT * FROM reservas WHERE token = $1', [String(params.token).slice(0, 40)]);
    if (!rows[0]) fail(404, 'No encontramos esa reserva');
    const cfg = await local(rows[0].sucursal_id);
    return { ...salida(rows[0], cfg), local_info: { direccion: cfg.direccion, telefono: cfg.telefono, whatsapp: cfg.whatsapp, mapa_url: cfg.mapa_url, nota: cfg.res_nota } };
  }, { auth: false });

  route('POST', '/api/web/reservas/:token/cancelar', async ({ params }) => {
    const { rows } = await query("UPDATE reservas SET estado = 'CANCELADA', cancelada_por = 'CLIENTE', actualizado_en = now() WHERE token = $1 AND estado IN ('PENDIENTE','CONFIRMADA') RETURNING *", [String(params.token).slice(0, 40)]);
    if (!rows[0]) fail(409, 'Esa reserva ya no se puede cancelar');
    const cfg = await local(rows[0].sucursal_id);
    if (rows[0].fudo_id) aFudo(Number(rows[0].id));
    avisar(cfg.sucursal_id, '❌ Reserva cancelada', `${rows[0].nombre} canceló · ${hhmm(rows[0].hora)} · ${Number(rows[0].personas)} personas`);
    return salida(rows[0], cfg);
  }, { auth: false });

  // ---- Para el agente de WhatsApp ----
  module.exports.agente = {
    locales,
    local,
    abierto: abiertoAhora,
    ahora: ahoraBA,
    // Turnos libres: si el local tiene reservas online configuradas, con sus reglas; si no, el local confirma a mano
    turnos: async (suc, fecha, personas) => { const cfg = await local(suc); if (!cfg.reservas_activas) return { manual: true, nota: 'El local confirma a mano: tomá el horario que pida el cliente', desde: cfg.res_desde, hasta: cfg.res_hasta }; return turnos(cfg, fecha, personas); },
    async crear({ suc, tipo = 'MESA', fecha, hora, personas, nombre, celular, ocasion, comentario }) {
      const cfg = await local(suc);
      fecha = fechaOk(fecha) || fail(400, 'Fecha inválida (usá AAAA-MM-DD)');
      hora = horaOk(hora) || fail(400, 'Hora inválida (usá HH:MM)');
      personas = toInt(personas); if (!(personas >= 1 && personas <= 500)) fail(400, 'Cantidad de personas inválida');
      nombre = str(nombre, 80); if (!nombre || nombre.length < 2) fail(400, 'Falta el nombre');
      const a = ahoraBA(); if (diffDias(a.fecha, fecha) < 0) fail(400, 'Esa fecha ya pasó');
      if (tipo === 'MESA' && personas > cfg.res_max_personas) tipo = 'EVENTO';
      let estado = 'PENDIENTE';
      if (tipo === 'MESA' && cfg.reservas_activas) {
        const t = await turnos(cfg, fecha, personas); if (t.cerrado) fail(409, t.cerrado);
        const turno = t.turnos.find((x) => x.hora === hora); if (!turno) fail(409, `Ese horario no está entre los turnos (${t.turnos.map((x) => x.hora).join(', ')})`);
        if (!turno.libre) fail(409, 'Ese horario está completo');
        if (cfg.res_auto) estado = 'CONFIRMADA';
      }
      const { rows: dup } = await query("SELECT id FROM reservas WHERE sucursal_id = $1 AND fecha = $2 AND celular = $3 AND estado IN ('PENDIENTE','CONFIRMADA')", [cfg.sucursal_id, fecha, celular]);
      if (dup.length) fail(409, `Ya hay una reserva de este número para ese día (n.º ${dup[0].id})`);
      const token = crypto.randomBytes(18).toString('base64url');
      const { rows } = await query(`INSERT INTO reservas (sucursal_id, token, tipo, fecha, hora, personas, nombre, celular, ocasion, comentario, estado, origen)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'WHATSAPP') RETURNING *`, [cfg.sucursal_id, token, tipo, fecha, hora, personas, nombre, celular, str(ocasion, 40), str(comentario, 500), estado]);
      if (estado === 'CONFIRMADA') aFudo(Number(rows[0].id));
      const fTxt = new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
      avisar(cfg.sucursal_id, tipo === 'EVENTO' ? '🎉 Consulta de evento por WhatsApp' : estado === 'CONFIRMADA' ? '📅 Nueva reserva por WhatsApp' : '📅 Reserva por WhatsApp para confirmar', `${nombre} · ${personas} personas · ${fTxt} ${hora} · ${cfg.nombre}`);
      return salida(rows[0], cfg);
    },
    async delCliente(celular) {
      const { rows } = await query(`SELECT r.*, s.nombre AS local FROM reservas r JOIN sucursales s ON s.id = r.sucursal_id WHERE r.celular = $1 AND r.fecha >= $2 AND r.estado IN ('PENDIENTE','CONFIRMADA') ORDER BY r.fecha, r.hora LIMIT 10`, [celular, ahoraBA().fecha]);
      return rows.map((r) => ({ ...salida(r), local: r.local }));
    },
    async cancelar(id, celular) {
      const { rows } = await query("UPDATE reservas SET estado = 'CANCELADA', cancelada_por = 'CLIENTE', actualizado_en = now() WHERE id = $1 AND celular = $2 AND estado IN ('PENDIENTE','CONFIRMADA') RETURNING *", [toInt(id), celular]);
      if (!rows[0]) fail(409, 'No encontré esa reserva activa a nombre de este número');
      const cfg = await local(rows[0].sucursal_id);
      if (rows[0].fudo_id) aFudo(Number(rows[0].id));
      avisar(cfg.sucursal_id, '❌ Reserva cancelada por WhatsApp', `${rows[0].nombre} · ${hhmm(rows[0].hora)} · ${Number(rows[0].personas)} personas`);
      return salida(rows[0], cfg);
    },
  };

  // ---------------- Personal ----------------
  const sucOk = (user, suc) => { suc = Number(suc); if (!suc) fail(400, 'Elegí la sucursal'); if (user.sucursales && !user.sucursales.map(Number).includes(suc)) fail(403, 'No tenés acceso a esa sucursal'); return suc; };
  const sucursalesDe = async (user) => (await query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY id')).rows.map((s) => ({ id: Number(s.id), nombre: s.nombre })).filter((s) => !user.sucursales || user.sucursales.map(Number).includes(s.id));
  const staff = (r) => ({ ...salida(r), celular: r.celular, email: r.email, origen: r.origen, mesa_id: r.mesa_id ? Number(r.mesa_id) : null, mesa: r.mesa || null, nota_interna: r.nota_interna,
    coins: r.coins_codigo ? { codigo: r.coins_codigo, nivel: r.coins_nivel || null } : null, cancelada_por: r.cancelada_por, usuario: r.usuario || null, actualizado_en: r.actualizado_en,
    fudo: r.fudo_id ? { id: r.fudo_id, pendiente: r.fudo_pend === true || r.fudo_pend === 't', error: r.fudo_error || null } : (r.fudo_error ? { id: null, pendiente: true, error: r.fudo_error } : null) });

  route('GET', '/api/reservas', async ({ user, url }) => {
    permitir(user, 'reservas');
    const sucs = await sucursalesDe(user);
    const suc = sucOk(user, toInt(url.searchParams.get('suc')) || (sucs[0] || {}).id);
    const fecha = fechaOk(url.searchParams.get('fecha')) || ahoraBA().fecha;
    const cfg = await local(suc);
    const { rows } = await query(`SELECT r.*, m.nombre AS mesa, u.nombre AS usuario, cc.codigo AS coins_codigo FROM reservas r
      LEFT JOIN pos_mesas m ON m.id = r.mesa_id LEFT JOIN usuarios u ON u.id = r.usuario_id LEFT JOIN coins_clientes cc ON cc.id = r.coins_cliente_id
      WHERE r.sucursal_id = $1 AND r.fecha = $2 ORDER BY r.hora, r.id`, [suc, fecha]);
    const { rows: prox } = await query(`SELECT fecha, count(*) FILTER (WHERE estado IN ('PENDIENTE','CONFIRMADA')) AS n, sum(personas) FILTER (WHERE estado IN ('PENDIENTE','CONFIRMADA')) AS p,
        count(*) FILTER (WHERE estado = 'PENDIENTE') AS pend FROM reservas WHERE sucursal_id = $1 AND fecha BETWEEN $2::date AND $2::date + 13 GROUP BY fecha ORDER BY fecha`, [suc, ahoraBA().fecha]);
    const { rows: pend } = await query("SELECT count(*) AS n FROM reservas WHERE sucursal_id = $1 AND estado = 'PENDIENTE' AND fecha >= $2", [suc, ahoraBA().fecha]);
    const { rows: mesas } = await query('SELECT id, nombre, sector, capacidad FROM pos_mesas WHERE sucursal_id = $1 AND activa ORDER BY sector, nombre', [suc]).catch(() => ({ rows: [] }));
    return {
      sucursales: sucs, sucursal: suc, fecha, hoy: ahoraBA().fecha, config: cfg, pendientes: Number(pend[0].n),
      reservas: rows.map(staff), proximos: prox.map((x) => ({ fecha: String(x.fecha instanceof Date ? x.fecha.toISOString() : x.fecha).slice(0, 10), reservas: Number(x.n), personas: Number(x.p || 0), pendientes: Number(x.pend) })),
      mesas: mesas.map((m) => ({ id: Number(m.id), nombre: m.nombre, sector: m.sector, capacidad: Number(m.capacidad) })),
      turnos: turnosDe(cfg).map(deMin), fudo: await rf.estado(suc),
    };
  });
  route('POST', '/api/reservas', async ({ user, body }) => {
    permitir(user, 'reservas');
    const suc = sucOk(user, toInt(body.sucursal_id));
    const fecha = fechaOk(body.fecha), hora = horaOk(body.hora);
    if (!fecha || !hora) fail(400, 'Poné fecha y hora');
    const personas = toInt(body.personas); if (!(personas >= 1 && personas <= 500)) fail(400, 'Revisá la cantidad de personas');
    const nombre = str(body.nombre, 80); if (!nombre) fail(400, 'Poné el nombre');
    const token = crypto.randomBytes(18).toString('base64url');
    const { rows } = await query(`INSERT INTO reservas (sucursal_id, token, tipo, fecha, hora, personas, nombre, celular, email, ocasion, comentario, estado, origen, mesa_id, nota_interna, usuario_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id, token`,
      [suc, token, body.tipo === 'EVENTO' ? 'EVENTO' : 'MESA', fecha, hora, personas, nombre, String(body.celular || '').replace(/[^\d+]/g, '').slice(0, 20) || null, str(body.email, 120),
        str(body.ocasion, 40), str(body.comentario, 500), body.estado === 'PENDIENTE' ? 'PENDIENTE' : 'CONFIRMADA', ['TELEFONO', 'LOCAL', 'WHATSAPP'].includes(body.origen) ? body.origen : 'TELEFONO',
        toInt(body.mesa_id) || null, str(body.nota_interna, 500), user.id]);
    return { id: Number(rows[0].id), token: rows[0].token, fudo: await aFudo(Number(rows[0].id)) };
  });
  // Traer ya de Fudo (y mandar lo pendiente)
  route('POST', '/api/reservas/fudo', async ({ user, body }) => {
    permitir(user, 'reservas');
    const sucs = (await sucursalesDe(user)).map((x) => x.id);
    const suc = toInt(body.sucursal_id);
    return { resultado: await rf.sincronizar(suc ? [sucOk(user, suc)] : sucs) };
  });
  // Reservas de hoy de todos los locales del usuario (para el Panel)
  route('GET', '/api/reservas/hoy', async ({ user }) => {
    permitir(user, 'reservas');
    const sucs = await sucursalesDe(user), hoy = ahoraBA().fecha;
    const { rows } = await query(`SELECT r.*, m.nombre AS mesa, u.nombre AS usuario, cc.codigo AS coins_codigo FROM reservas r
      LEFT JOIN pos_mesas m ON m.id = r.mesa_id LEFT JOIN usuarios u ON u.id = r.usuario_id LEFT JOIN coins_clientes cc ON cc.id = r.coins_cliente_id
      WHERE r.fecha = $1 AND r.sucursal_id = ANY(string_to_array($2, ',')::int[]) ORDER BY r.hora, r.id`, [hoy, sucs.map((x) => x.id).join(',') || '0']);
    const { rows: pend } = await query(`SELECT count(*) AS n FROM reservas WHERE estado = 'PENDIENTE' AND fecha >= $1 AND sucursal_id = ANY(string_to_array($2, ',')::int[])`, [hoy, sucs.map((x) => x.id).join(',') || '0']);
    const fudoEst = {}; for (const x of sucs) fudoEst[x.id] = await rf.estado(x.id);
    return { hoy, sucursales: sucs.map((x) => ({ ...x, fudo: fudoEst[x.id] })), pendientes: Number(pend[0].n), reservas: rows.map((r) => ({ ...staff(r), sucursal_id: Number(r.sucursal_id) })) };
  });
  // Configuración de la web y de las reservas de cada local
  route('GET', '/api/reservas/config', async ({ user, url }) => {
    permitir(user, 'reservasConfig');
    const suc = sucOk(user, toInt(url.searchParams.get('suc')));
    return local(suc);
  });
  route('PUT', '/api/reservas/config', async ({ user, body }) => {
    permitir(user, 'reservasConfig');
    const suc = sucOk(user, toInt(body.sucursal_id));
    const c = { ...(await local(suc)), ...body };
    const ent = (v, min, max, def) => { const x = toInt(v); return x >= min && x <= max ? x : def; };
    const hor = (Array.isArray(c.horarios) ? c.horarios : []).slice(0, 7).map((h) => (h && horaOk(h.abre) && horaOk(h.cierra) ? { abre: horaOk(h.abre), cierra: horaOk(h.cierra) } : null));
    while (hor.length < 7) hor.push(null);
    const dias = [...new Set(String(c.res_dias || '').replace(/[^0-6]/g, ''))].sort().join('');
    const url = (u) => { const t = str(u, 400); return t && /^https?:\/\//i.test(t) ? t : null; };
    await query(`INSERT INTO web_locales (sucursal_id, visible, titulo, descripcion, direccion, barrio, telefono, whatsapp, instagram, mapa_url, horarios, carta_publica, reservas_activas, res_auto,
        res_dias, res_desde, res_hasta, res_intervalo, res_duracion, res_cupo, res_max_personas, res_anticipacion, res_dias_max, res_nota, eventos, actualizado_en)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,now())
      ON CONFLICT (sucursal_id) DO UPDATE SET visible=EXCLUDED.visible, titulo=EXCLUDED.titulo, descripcion=EXCLUDED.descripcion, direccion=EXCLUDED.direccion, barrio=EXCLUDED.barrio,
        telefono=EXCLUDED.telefono, whatsapp=EXCLUDED.whatsapp, instagram=EXCLUDED.instagram, mapa_url=EXCLUDED.mapa_url, horarios=EXCLUDED.horarios, carta_publica=EXCLUDED.carta_publica,
        reservas_activas=EXCLUDED.reservas_activas, res_auto=EXCLUDED.res_auto, res_dias=EXCLUDED.res_dias, res_desde=EXCLUDED.res_desde, res_hasta=EXCLUDED.res_hasta,
        res_intervalo=EXCLUDED.res_intervalo, res_duracion=EXCLUDED.res_duracion, res_cupo=EXCLUDED.res_cupo, res_max_personas=EXCLUDED.res_max_personas,
        res_anticipacion=EXCLUDED.res_anticipacion, res_dias_max=EXCLUDED.res_dias_max, res_nota=EXCLUDED.res_nota, eventos=EXCLUDED.eventos, actualizado_en=now()`,
      [suc, !!si(c.visible), str(c.titulo, 80), str(c.descripcion, 400), str(c.direccion, 200), str(c.barrio, 80), str(c.telefono, 40), String(c.whatsapp || '').replace(/[^\d+]/g, '').slice(0, 40) || null,
        String(c.instagram || '').replace(/^@/, '').replace(/[^\w.]/g, '').slice(0, 60) || null, url(c.mapa_url), JSON.stringify(hor), !!si(c.carta_publica), !!si(c.reservas_activas), !!si(c.res_auto),
        dias || '0123456', horaOk(c.res_desde) || '20:00', horaOk(c.res_hasta) || '23:00', ent(c.res_intervalo, 10, 120, 30), ent(c.res_duracion, 30, 480, 120), ent(c.res_cupo, 1, 2000, 40),
        ent(c.res_max_personas, 1, 200, 12), ent(c.res_anticipacion, 0, 72, 2), ent(c.res_dias_max, 1, 365, 30), str(c.res_nota, 300), !!si(c.eventos)]);
    return local(suc);
  });
  route('PUT', '/api/reservas/:id', async ({ user, body, params }) => {
    permitir(user, 'reservas');
    const { rows } = await query('SELECT * FROM reservas WHERE id = $1', [toInt(params.id)]);
    const r = rows[0]; if (!r) fail(404, 'Reserva inexistente');
    sucOk(user, r.sucursal_id);
    const set = {}, v = (k) => body[k] !== undefined;
    if (v('estado')) { if (!ESTADOS.includes(body.estado)) fail(400, 'Estado inválido'); set.estado = body.estado; if (body.estado === 'CANCELADA') set.cancelada_por = 'LOCAL'; }
    if (v('fecha')) { set.fecha = fechaOk(body.fecha) || fail(400, 'Fecha inválida'); }
    if (v('hora')) { set.hora = horaOk(body.hora) || fail(400, 'Hora inválida'); }
    if (v('personas')) { const p = toInt(body.personas); if (!(p >= 1 && p <= 500)) fail(400, 'Revisá la cantidad de personas'); set.personas = p; }
    if (v('mesa_id')) {
      const m = toInt(body.mesa_id) || null;
      if (m) { const { rows: mm } = await query('SELECT 1 FROM pos_mesas WHERE id = $1 AND sucursal_id = $2', [m, r.sucursal_id]); if (!mm.length) fail(400, 'Esa mesa no es de este local'); }
      set.mesa_id = m;
    }
    for (const [k, max] of [['nombre', 80], ['celular', 30], ['email', 120], ['ocasion', 40], ['comentario', 500], ['nota_interna', 500], ['respuesta', 300]]) if (v(k)) set[k] = str(body[k], max);
    if (v('nombre') && !set.nombre) fail(400, 'Poné el nombre');
    const ks = Object.keys(set); if (!ks.length) return { ok: true };
    await query(`UPDATE reservas SET ${ks.map((k, i) => `${k} = $${i + 2}`).join(', ')}, actualizado_en = now() WHERE id = $1`, [r.id, ...ks.map((k) => set[k])]);
    // a Fudo solo le importan fecha, hora, personas, estado y mesa
    const fudo = ['estado', 'fecha', 'hora', 'personas', 'mesa_id'].some((k) => k in set) ? await aFudo(r.id) : null;
    if (r.origen === 'WHATSAPP' && ['estado', 'fecha', 'hora', 'personas'].some((k) => k in set && String(set[k]) !== String(r[k]))) { const wa = require('./wa_agente'); if (wa.avisoReserva) wa.avisoReserva(r.id).catch((e) => console.error('WhatsApp aviso de reserva:', e.message)); }
    return { ok: true, fudo };
  });

};

// Para el Panel: reservas pendientes de confirmar y las de hoy
module.exports.alertas = async function alertas(query, sucursales) {
  const a = ahoraBA();
  const f = sucursales ? ' AND r.sucursal_id = ANY($2::int[])' : '';
  const p = sucursales ? [a.fecha, `{${sucursales.join(',')}}`] : [a.fecha];
  const { rows: pend } = await query(`SELECT r.id, r.nombre, r.personas, r.fecha, r.hora, r.tipo, s.nombre AS local FROM reservas r JOIN sucursales s ON s.id = r.sucursal_id
    WHERE r.estado = 'PENDIENTE' AND r.fecha >= $1${f} ORDER BY r.fecha, r.hora LIMIT 20`, p);
  const { rows: hoy } = await query(`SELECT r.id, r.nombre, r.personas, r.hora, s.nombre AS local FROM reservas r JOIN sucursales s ON s.id = r.sucursal_id
    WHERE r.estado IN ('PENDIENTE','CONFIRMADA') AND r.fecha = $1${f} ORDER BY r.hora LIMIT 30`, p);
  return { pendientes: pend, hoy };
};
module.exports.ahoraBA = ahoraBA;
