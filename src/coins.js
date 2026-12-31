// VINILOS (antes Vinilo Coins; por dentro sigue como "coins"): programa de fidelidad común a todas las sucursales.
// El cliente se registra desde su celular (/coins) y tiene un QR personal; en caja se escanea el QR para sumar coins
// por consumo (monto o número de venta). Los coins se canjean por premios del catálogo: el cliente obtiene un cupón
// con código que se valida en caja. Reglas configurables: coins por monto, multiplicadores por día/horario/sucursal,
// niveles por gasto reciente, bonos y vencimiento de cupones.
const crypto = require('crypto');
const { hashPassword, verifyPassword } = require('./auth');
const qr = require('./qr');

const TZ = 'America/Argentina/Buenos_Aires';
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const cod = (n) => Array.from({ length: n }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join('');
const ipDe = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().slice(0, 60);
const baseUrl = (req) => (process.env.PUBLIC_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`).replace(/\/$/, '');

const DEF = {
  activo: true,
  nombre: 'VINILOS',
  monto_base: 1000, coins_base: 1, // 1 coin cada $1.000
  minimo_compra: 0,
  dias_nivel: 90,
  niveles: [
    { nombre: 'Bronce', emoji: '🥉', desde: 0, mult: 1, descuento: 0 },
    { nombre: 'Plata', emoji: '🥈', desde: 150000, mult: 1.25, descuento: 5 },
    { nombre: 'Oro', emoji: '🥇', desde: 400000, mult: 1.5, descuento: 10 },
  ],
  bonos: { bienvenida: 50, cumple: 100, otra_sucursal: 30, visitas_cada: 5, visitas_coins: 50 },
  multiplicadores: [
    { id: 'martes', nombre: 'Martes doble', dias: [2], desde: '', hasta: '', sucursal_id: null, mult: 2, activo: false, vigencia_desde: '', vigencia_hasta: '' },
  ],
  cupon_dias: 15,
};

// Hora local (Buenos Aires) de una fecha: { dia (0=domingo), min, fecha 'YYYY-MM-DD', mmdd }
function local(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(d).map((x) => [x.type, x.value]));
  const dias = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { dia: dias[p.weekday], min: (Number(p.hour) % 24) * 60 + Number(p.minute), fecha: `${p.year}-${p.month}-${p.day}`, mmdd: `${p.month}-${p.day}`, anio: Number(p.year) };
}
const aMin = (hhmm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

module.exports = function registrarCoins({ route, query, tx, fail, permitir, toInt, str }) {
  // ---------- configuración ----------
  let cacheCfg = null, cacheT = 0;
  async function config() {
    if (cacheCfg && Date.now() - cacheT < 30e3) return cacheCfg;
    const { rows } = await query("SELECT valor FROM app_config WHERE clave = 'coins_config'");
    let c = {}; try { c = rows[0] ? JSON.parse(rows[0].valor) : {}; } catch (_) { c = {}; }
    if (c.nombre === 'Vinilo Coins') c.nombre = DEF.nombre;
    cacheCfg = { ...DEF, ...c, bonos: { ...DEF.bonos, ...(c.bonos || {}) }, niveles: Array.isArray(c.niveles) && c.niveles.length ? c.niveles : DEF.niveles,
      multiplicadores: Array.isArray(c.multiplicadores) ? c.multiplicadores : DEF.multiplicadores };
    cacheT = Date.now();
    return cacheCfg;
  }
  const num = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
  function limpiarConfig(b) {
    const niveles = (Array.isArray(b.niveles) ? b.niveles : []).map((n) => ({ nombre: str(n.nombre, 30) || 'Nivel', emoji: str(n.emoji, 8) || '⭐', desde: num(n.desde, 0, 1e10, 0), mult: num(n.mult, 0.1, 10, 1), descuento: num(n.descuento, 0, 100, 0) }))
      .sort((a, b2) => a.desde - b2.desde);
    if (niveles.length) niveles[0].desde = 0;
    const hhmm = (v) => (/^\d{1,2}:\d{2}$/.test(v || '') ? v : '');
    const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
    return {
      activo: b.activo !== false, nombre: str(b.nombre, 40) || DEF.nombre,
      monto_base: num(b.monto_base, 1, 1e9, DEF.monto_base), coins_base: num(b.coins_base, 0, 1e6, DEF.coins_base), minimo_compra: num(b.minimo_compra, 0, 1e9, 0),
      dias_nivel: Math.round(num(b.dias_nivel, 7, 730, 90)), cupon_dias: Math.round(num(b.cupon_dias, 1, 365, 15)),
      niveles: niveles.length ? niveles : DEF.niveles,
      bonos: { bienvenida: Math.round(num(b.bonos && b.bonos.bienvenida, 0, 1e6, 0)), cumple: Math.round(num(b.bonos && b.bonos.cumple, 0, 1e6, 0)), otra_sucursal: Math.round(num(b.bonos && b.bonos.otra_sucursal, 0, 1e6, 0)),
        visitas_cada: Math.round(num(b.bonos && b.bonos.visitas_cada, 0, 1000, 0)), visitas_coins: Math.round(num(b.bonos && b.bonos.visitas_coins, 0, 1e6, 0)) },
      multiplicadores: (Array.isArray(b.multiplicadores) ? b.multiplicadores : []).slice(0, 40).map((m) => ({
        id: str(m.id, 20) || cod(6), nombre: str(m.nombre, 60) || 'Promo', dias: (Array.isArray(m.dias) ? m.dias : []).map(Number).filter((d) => d >= 0 && d <= 6),
        desde: hhmm(m.desde), hasta: hhmm(m.hasta), sucursal_id: toInt(m.sucursal_id) || null, mult: num(m.mult, 0.1, 20, 1), activo: m.activo !== false,
        vigencia_desde: fecha(m.vigencia_desde), vigencia_hasta: fecha(m.vigencia_hasta) })),
    };
  }

  // ---------- cálculos ----------
  const saldo = async (c, id) => Number((await c.query('SELECT coalesce(sum(coins),0)::int AS s FROM coins_movimientos WHERE cliente_id = $1 AND NOT anulado', [id])).rows[0].s);
  async function gastoReciente(c, id, cfg) {
    const { rows } = await c.query(`SELECT coalesce(sum(monto),0) AS g FROM coins_movimientos WHERE cliente_id = $1 AND tipo = 'CONSUMO' AND NOT anulado AND creado_en > now() - ($2 || ' days')::interval`, [id, String(cfg.dias_nivel)]);
    return Number(rows[0].g);
  }
  function nivelDe(cfg, gasto) {
    let i = 0; cfg.niveles.forEach((n, k) => { if (gasto >= n.desde) i = k; });
    const sig = cfg.niveles[i + 1] || null;
    return { indice: i, ...cfg.niveles[i], gasto, siguiente: sig ? { nombre: sig.nombre, emoji: sig.emoji, falta: Math.max(0, sig.desde - gasto), desde: sig.desde } : null };
  }
  // Multiplicador de promociones vigente (se toma el mayor que aplique)
  function promoVigente(cfg, sucursalId, cuando = new Date()) {
    const l = local(cuando);
    let mejor = null;
    for (const m of cfg.multiplicadores) {
      if (!m.activo) continue;
      if (m.vigencia_desde && l.fecha < m.vigencia_desde) continue;
      if (m.vigencia_hasta && l.fecha > m.vigencia_hasta) continue;
      if (m.sucursal_id && Number(m.sucursal_id) !== Number(sucursalId)) continue;
      if (m.dias && m.dias.length && !m.dias.includes(l.dia)) continue;
      const d = aMin(m.desde), h = aMin(m.hasta);
      if (d !== null && h !== null) { const dentro = d <= h ? l.min >= d && l.min < h : l.min >= d || l.min < h; if (!dentro) continue; }
      if (!mejor || m.mult > mejor.mult) mejor = m;
    }
    return mejor;
  }
  function calcular(cfg, monto, nivel, promo) {
    if (monto < cfg.minimo_compra) return { base: 0, coins: 0 };
    const base = Math.floor((monto / cfg.monto_base) * cfg.coins_base);
    return { base, coins: Math.floor(base * (promo ? promo.mult : 1) * (nivel.mult || 1)) };
  }

  // Cupones vencidos: se marcan y se devuelven los coins
  async function vencerCupones() {
    const { rows } = await query("UPDATE coins_cupones SET estado = 'VENCIDO' WHERE estado = 'VIGENTE' AND vence < now() RETURNING id, cliente_id, costo, premio, codigo");
    for (const c of rows) await query("INSERT INTO coins_movimientos (cliente_id, tipo, coins, detalle) VALUES ($1, 'DEVOLUCION', $2, $3)", [c.cliente_id, c.costo, `Cupón ${c.codigo} vencido sin usar: ${c.premio}`.slice(0, 200)]);
  }
  setInterval(() => vencerCupones().catch(() => {}), 30 * 60e3).unref();

  async function ficha(c, cli, cfg) {
    const id = Number(cli.id);
    const [s, g] = [await saldo(c, id), await gastoReciente(c, id, cfg)];
    const { rows: movs } = await c.query(`SELECT m.id, m.tipo, m.coins, m.monto, m.detalle, m.anulado, m.creado_en, m.venta_num, s.nombre AS sucursal, u.nombre AS usuario
      FROM coins_movimientos m LEFT JOIN sucursales s ON s.id = m.sucursal_id LEFT JOIN usuarios u ON u.id = m.usuario_id WHERE m.cliente_id = $1 ORDER BY m.creado_en DESC, m.id DESC LIMIT 60`, [id]);
    const { rows: cups } = await c.query(`SELECT c.id, c.codigo, c.premio, c.costo, c.estado, c.vence, c.creado_en, c.usado_en, s.nombre AS sucursal FROM coins_cupones c LEFT JOIN sucursales s ON s.id = c.sucursal_id
      WHERE c.cliente_id = $1 ORDER BY (c.estado = 'VIGENTE') DESC, c.creado_en DESC LIMIT 30`, [id]);
    return { id, codigo: cli.codigo, nombre: cli.nombre, celular: cli.celular, dni: cli.dni, email: cli.email, nacimiento: cli.nacimiento ? String(cli.nacimiento).slice(0, 10) : null,
      activo: cli.activo === true || cli.activo === 't', creado_en: cli.creado_en, saldo: s, nivel: nivelDe(cfg, g),
      movimientos: movs.map((m) => ({ ...m, id: Number(m.id), coins: Number(m.coins), monto: m.monto === null ? null : Number(m.monto), anulado: m.anulado === true || m.anulado === 't' })),
      cupones: cups.map((x) => ({ ...x, id: Number(x.id), costo: Number(x.costo) })) };
  }
  const premiosActivos = async () => (await query('SELECT p.*, s.nombre AS sucursal FROM coins_premios p LEFT JOIN sucursales s ON s.id = p.sucursal_id WHERE p.activo ORDER BY p.orden, p.costo, p.id')).rows
    .map((p) => ({ id: Number(p.id), nombre: p.nombre, descripcion: p.descripcion, emoji: p.emoji, costo: Number(p.costo), tipo: p.tipo, valor: p.valor === null ? null : Number(p.valor), nivel_min: Number(p.nivel_min), sucursal: p.sucursal || null }));

  // ---------- portal del cliente (público) ----------
  const intentos = new Map();
  const limitar = (clave, max, ms) => { const ahora = Date.now(); const h = (intentos.get(clave) || []).filter((t) => ahora - t < ms); if (h.length >= max) fail(429, 'Demasiados intentos. Probá de nuevo en un rato.'); h.push(ahora); intentos.set(clave, h); };
  setInterval(() => { const ahora = Date.now(); for (const [k, h] of intentos) if (!h.some((t) => ahora - t < 3600e3)) intentos.delete(k); }, 10 * 60e3).unref();
  const celularOk = (v) => { const d = String(v || '').replace(/\D/g, ''); if (d.length < 8 || d.length > 15) fail(400, 'Ingresá un celular válido (con característica)'); return d; };
  const pinOk = (v) => { const p = String(v || ''); if (!/^\d{4,6}$/.test(p)) fail(400, 'El PIN tiene que tener de 4 a 6 números'); return p; };
  async function clienteDeToken(req) {
    const t = String(req.headers['x-coins-token'] || '').slice(0, 64);
    if (t.length < 20) fail(401, 'Ingresá con tu celular y PIN');
    const { rows } = await query('SELECT * FROM coins_clientes WHERE token = $1', [t]);
    if (!rows[0]) fail(401, 'Tu sesión venció. Ingresá con tu celular y PIN');
    if (!(rows[0].activo === true || rows[0].activo === 't')) fail(403, 'Tu cuenta está deshabilitada. Consultá en el local.');
    return rows[0];
  }
  const infoPublica = async (cfg) => ({ nombre: cfg.nombre, activo: cfg.activo, monto_base: cfg.monto_base, coins_base: cfg.coins_base, niveles: cfg.niveles, dias_nivel: cfg.dias_nivel, bonos: cfg.bonos, cupon_dias: cfg.cupon_dias,
    promos: cfg.multiplicadores.filter((m) => m.activo && (!m.vigencia_hasta || m.vigencia_hasta >= local().fecha)).map((m) => ({ nombre: m.nombre, mult: m.mult, dias: m.dias, desde: m.desde, hasta: m.hasta, sucursal_id: m.sucursal_id })),
    ofertas: Number((await query('SELECT count(*) AS c FROM caza_ofertas o WHERE activa AND NOT borrada AND desde <= now() AND hasta > now() AND (cupo IS NULL OR cupo > (SELECT count(*) FROM caza_capturas k WHERE k.oferta_id = o.id))')).rows[0].c),
    premios: await premiosActivos(), sucursales: (await query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY nombre')).rows.map((s) => ({ id: Number(s.id), nombre: s.nombre })) });

  route('GET', '/api/coins/publico/info', async () => infoPublica(await config()), { auth: false });

  route('POST', '/api/coins/publico/registro', async ({ req, body }) => {
    const cfg = await config(); if (!cfg.activo) fail(403, 'El programa no está disponible en este momento');
    limitar('reg:' + ipDe(req), 80, 3600e3); // en el local todos salen por el mismo Wi-Fi
    const nombre = str(body.nombre, 80); if (!nombre || nombre.length < 2) fail(400, 'Poné tu nombre');
    const celular = celularOk(body.celular), pin = pinOk(body.pin);
    const nac = /^\d{4}-\d{2}-\d{2}$/.test(body.nacimiento || '') ? body.nacimiento : null;
    const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email || '') ? str(body.email, 120) : null;
    const { rows: ya } = await query('SELECT 1 FROM coins_clientes WHERE celular = $1', [celular]);
    if (ya.length) fail(409, 'Ese celular ya está registrado. Ingresá con tu PIN.');
    return tx(async (c) => {
      let codigo; do { codigo = 'VC' + cod(6); } while ((await c.query('SELECT 1 FROM coins_clientes WHERE codigo = $1', [codigo])).rows.length);
      const token = crypto.randomBytes(30).toString('base64url');
      const { rows } = await c.query(`INSERT INTO coins_clientes (codigo, token, nombre, celular, dni, email, nacimiento, pin_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [codigo, token, nombre, celular, str(body.dni, 15), email, nac, hashPassword(pin)]);
      if (cfg.bonos.bienvenida > 0) await c.query("INSERT INTO coins_movimientos (cliente_id, tipo, coins, detalle) VALUES ($1, 'BONO', $2, '¡Bienvenida a VINILOS!')", [rows[0].id, cfg.bonos.bienvenida]);
      return { token, codigo, bienvenida: cfg.bonos.bienvenida };
    });
  }, { auth: false });

  route('POST', '/api/coins/publico/ingresar', async ({ req, body }) => {
    const celular = celularOk(body.celular);
    limitar('pin:' + celular, 6, 15 * 60e3); limitar('ing:' + ipDe(req), 300, 3600e3);
    const { rows } = await query('SELECT id, pin_hash, token, activo FROM coins_clientes WHERE celular = $1', [celular]);
    if (!rows[0] || !verifyPassword(String(body.pin || ''), rows[0].pin_hash)) fail(401, 'Celular o PIN incorrectos');
    if (!(rows[0].activo === true || rows[0].activo === 't')) fail(403, 'Tu cuenta está deshabilitada. Consultá en el local.');
    return { token: rows[0].token };
  }, { auth: false });

  route('GET', '/api/coins/publico/yo', async ({ req }) => {
    await vencerCupones();
    const cli = await clienteDeToken(req), cfg = await config();
    const f = await ficha({ query }, cli, cfg);
    return { ...f, programa: await infoPublica(cfg), qr_link: `${baseUrl(req)}/vinilos?c=${cli.codigo}` };
  }, { auth: false });

  route('GET', '/api/coins/publico/qr', async ({ req }) => {
    const cli = await clienteDeToken(req);
    return { codigo: cli.codigo, qr: qr.svg(`${baseUrl(req)}/vinilos?c=${cli.codigo}`, { color: '#141414' }) };
  }, { auth: false });

  route('PUT', '/api/coins/publico/yo', async ({ req, body }) => {
    const cli = await clienteDeToken(req);
    const nombre = str(body.nombre, 80) || cli.nombre;
    const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email || '') ? str(body.email, 120) : cli.email;
    // La fecha de nacimiento se carga una sola vez (evita cambiarla para cobrar el bono de cumpleaños)
    const nac = !cli.nacimiento && /^\d{4}-\d{2}-\d{2}$/.test(body.nacimiento || '') ? body.nacimiento : cli.nacimiento;
    await query('UPDATE coins_clientes SET nombre = $2, email = $3, nacimiento = $4 WHERE id = $1', [cli.id, nombre, email, nac]);
    return { ok: true };
  }, { auth: false });

  route('POST', '/api/coins/publico/canjear', async ({ req, body }) => {
    const cli = await clienteDeToken(req), cfg = await config();
    if (!cfg.activo) fail(403, 'El programa no está disponible en este momento');
    limitar('canje:' + cli.id, 10, 3600e3);
    const pid = toInt(body.premio_id);
    return tx(async (c) => {
      await c.query('SELECT id FROM coins_clientes WHERE id = $1 FOR UPDATE', [cli.id]);
      const { rows: pr } = await c.query('SELECT * FROM coins_premios WHERE id = $1 AND activo', [pid]);
      const p = pr[0]; if (!p) fail(404, 'Ese premio ya no está disponible');
      const s = await saldo(c, cli.id); const costo = Number(p.costo);
      if (s < costo) fail(409, `Te faltan ${costo - s} vinilos para este premio`);
      const niv = nivelDe(cfg, await gastoReciente(c, cli.id, cfg));
      if (niv.indice < Number(p.nivel_min)) fail(409, `Este premio es para clientes ${cfg.niveles[Number(p.nivel_min)] ? cfg.niveles[Number(p.nivel_min)].nombre : 'de nivel superior'}`);
      let codigo; do { codigo = cod(6); } while ((await c.query('SELECT 1 FROM coins_cupones WHERE codigo = $1 UNION ALL SELECT 1 FROM caza_capturas WHERE codigo = $1', [codigo])).rows.length);
      const vence = new Date(Date.now() + cfg.cupon_dias * 86400e3);
      await c.query(`INSERT INTO coins_cupones (codigo, cliente_id, premio_id, premio, costo, vence, sucursal_id) VALUES ($1,$2,$3,$4,$5,$6,NULL)`, [codigo, cli.id, p.id, p.nombre, costo, vence.toISOString()]);
      await c.query("INSERT INTO coins_movimientos (cliente_id, tipo, coins, detalle) VALUES ($1, 'CANJE', $2, $3)", [cli.id, -costo, `Canje: ${p.nombre} (cupón ${codigo})`.slice(0, 200)]);
      return { codigo, premio: p.nombre, vence, saldo: s - costo };
    });
  }, { auth: false });

  // ---------- cazador de ofertas (misma cuenta de clientes) ----------
  const CAZA = require('./caza')({ route, query, tx, fail, permitir, toInt, str, clienteDeToken, limitar, cod, config, ipDe, qr, baseUrl });
  require('./tiro')({ route, query, tx, fail, permitir, toInt, str, clienteDeToken, limitar, cod, ipDe, qr, baseUrl }); // tiro al trago

  // ---------- caja (personal) ----------
  async function clientePorId(id) { const { rows } = await query('SELECT * FROM coins_clientes WHERE id = $1', [toInt(id)]); if (!rows[0]) fail(404, 'Cliente inexistente'); return rows[0]; }

  route('GET', '/api/coins/buscar', async ({ user, url }) => {
    permitir(user, 'coins');
    let q = String(url.searchParams.get('q') || '').trim();
    const m = /[?&]c=([A-Z0-9]+)/i.exec(q); if (m) q = m[1]; // QR escaneado (link)
    if (q.length < 2) return [];
    const dig = q.replace(/\D/g, '');
    const { rows } = await query(`SELECT c.id, c.codigo, c.nombre, c.celular, c.activo, (SELECT coalesce(sum(coins),0)::int FROM coins_movimientos m WHERE m.cliente_id = c.id AND NOT m.anulado) AS saldo
      FROM coins_clientes c WHERE upper(c.codigo) = upper($1) OR c.nombre ILIKE $2 ${dig.length >= 4 ? 'OR c.celular LIKE $3 OR c.dni = $4' : ''} ORDER BY (upper(c.codigo) = upper($1)) DESC, c.nombre LIMIT 20`,
      dig.length >= 4 ? [q, `%${q}%`, `%${dig}%`, dig] : [q, `%${q}%`]);
    return rows.map((r) => ({ ...r, id: Number(r.id), saldo: Number(r.saldo) }));
  });

  route('GET', '/api/coins/clientes', async ({ user, url }) => {
    permitir(user, 'coins');
    const cfg = await config();
    const q = String(url.searchParams.get('q') || '').trim();
    const { rows } = await query(`SELECT c.id, c.codigo, c.nombre, c.celular, c.activo, c.creado_en,
        (SELECT coalesce(sum(coins),0)::int FROM coins_movimientos m WHERE m.cliente_id = c.id AND NOT m.anulado) AS saldo,
        (SELECT coalesce(sum(monto),0) FROM coins_movimientos m WHERE m.cliente_id = c.id AND m.tipo = 'CONSUMO' AND NOT m.anulado AND m.creado_en > now() - ($2 || ' days')::interval) AS gasto,
        (SELECT max(creado_en) FROM coins_movimientos m WHERE m.cliente_id = c.id AND m.tipo = 'CONSUMO' AND NOT m.anulado) AS ultima
      FROM coins_clientes c WHERE ($1 = '' OR c.nombre ILIKE '%' || $1 || '%' OR c.celular LIKE '%' || $1 || '%' OR upper(c.codigo) = upper($1))
      ORDER BY ultima DESC NULLS LAST, c.creado_en DESC LIMIT 300`, [q, String(cfg.dias_nivel)]);
    return rows.map((r) => { const n = nivelDe(cfg, Number(r.gasto)); return { ...r, id: Number(r.id), saldo: Number(r.saldo), gasto: Number(r.gasto), nivel: { nombre: n.nombre, emoji: n.emoji, indice: n.indice }, activo: r.activo === true || r.activo === 't' }; });
  });

  route('GET', '/api/coins/clientes/:id', async ({ user, params }) => {
    permitir(user, 'coins'); await vencerCupones();
    const cfg = await config(), cli = await clientePorId(params.id);
    const f = await ficha({ query }, cli, cfg);
    return { ...f, promo_ahora: null };
  });

  // Vista previa de lo que suma un consumo (monto o número de venta)
  async function montoDeVenta(suc, numero) {
    if (!suc) fail(400, 'Elegí el local de la venta');
    const { rows } = await query('SELECT v.id, v.numero, v.estado, v.total, v.propina, COALESCE(v.cerrada_en, v.abierta_en) AS fecha, s.nombre FROM pos_ventas v JOIN sucursales s ON s.id = v.sucursal_id WHERE v.sucursal_id = $1 AND v.numero = $2', [suc, toInt(numero) || 0]);
    const v = rows[0]; if (!v) fail(404, `No existe la venta ${numero} en ese local`);
    if (v.estado === 'ANULADA') fail(409, 'Esa venta está anulada'); if (v.estado !== 'CERRADA') fail(409, 'Esa venta todavía no se cobró');
    return { total: Number(v.total) || 0, fecha: v.fecha, estado: v.estado, cuenta: String(suc), cuenta_nombre: v.nombre };
  }

  route('POST', '/api/coins/clientes/:id/previa', async ({ user, params, body }) => {
    permitir(user, 'coins');
    const cfg = await config(), cli = await clientePorId(params.id);
    let monto = Number(body.monto) || 0, venta = null, sucId = toInt(body.sucursal_id) || null;
    if (body.venta) { sucId = toInt(body.cuenta) || sucId; venta = await montoDeVenta(sucId, String(body.venta).trim()); monto = venta.total;
      const { rows } = await query("SELECT c.nombre FROM coins_movimientos m JOIN coins_clientes c ON c.id = m.cliente_id WHERE m.venta_suc = $1 AND m.venta_num = $2 AND m.tipo = 'CONSUMO' AND NOT m.anulado", [venta.cuenta, String(body.venta).trim()]);
      if (rows[0]) venta.usada_por = rows[0].nombre; }
    const niv = nivelDe(cfg, await gastoReciente({ query }, cli.id, cfg)), promo = promoVigente(cfg, sucId);
    return { monto, venta, nivel: niv, promo, ...calcular(cfg, monto, niv, promo) };
  });

  route('POST', '/api/coins/clientes/:id/consumo', async ({ user, params, body }) => {
    permitir(user, 'coins');
    const cfg = await config(); if (!cfg.activo) fail(403, 'El programa está pausado');
    const cli = await clientePorId(params.id);
    if (!(cli.activo === true || cli.activo === 't')) fail(409, 'El cliente está deshabilitado');
    let monto = Math.round((Number(body.monto) || 0) * 100) / 100, cuenta = null, venta = null;
    let sucId = toInt(body.sucursal_id) || null;
    if (body.venta) {
      sucId = toInt(body.cuenta) || sucId; cuenta = String(sucId); venta = String(toInt(body.venta) || '').slice(0, 30);
      const v = await montoDeVenta(sucId, venta); monto = v.total;
    }
    if (!(monto > 0)) fail(400, 'Ingresá el monto del consumo');
    if (monto > 10e6) fail(400, 'Monto fuera de rango');
    if (!sucId) fail(400, 'Elegí la sucursal');
    if (user.sucursales && !user.sucursales.includes(sucId)) fail(403, 'No podés cargar consumos de otra sucursal');
    return tx(async (c) => {
      await c.query('SELECT id FROM coins_clientes WHERE id = $1 FOR UPDATE', [cli.id]);
      if (venta) { const { rows } = await c.query("SELECT 1 FROM coins_movimientos WHERE venta_suc = $1 AND venta_num = $2 AND tipo = 'CONSUMO' AND NOT anulado", [cuenta, venta]); if (rows.length) fail(409, `La venta ${venta} ya sumó coins`); }
      const niv = nivelDe(cfg, await gastoReciente(c, cli.id, cfg)), promo = promoVigente(cfg, sucId);
      const calc = calcular(cfg, monto, niv, promo);
      const l = local();
      // Datos previos para los bonos
      const { rows: prev } = await c.query(`SELECT count(DISTINCT (creado_en AT TIME ZONE '${TZ}')::date)::int AS dias, count(*) FILTER (WHERE sucursal_id = $2)::int AS en_suc, count(*)::int AS total,
          count(*) FILTER (WHERE (creado_en AT TIME ZONE '${TZ}')::date = $3::date)::int AS hoy
        FROM coins_movimientos WHERE cliente_id = $1 AND tipo = 'CONSUMO' AND NOT anulado`, [cli.id, sucId, l.fecha]);
      const p = prev[0];
      const det = [promo ? `${promo.nombre} x${promo.mult}` : null, niv.mult && niv.mult !== 1 ? `${niv.nombre} x${niv.mult}` : null].filter(Boolean).join(' · ');
      await c.query(`INSERT INTO coins_movimientos (cliente_id, tipo, coins, monto, sucursal_id, venta_suc, venta_num, detalle, usuario_id) VALUES ($1,'CONSUMO',$2,$3,$4,$5,$6,$7,$8)`,
        [cli.id, calc.coins, monto, sucId, cuenta, venta, (`Consumo${venta ? ` · venta ${venta}` : ''}${det ? ` · ${det}` : ''}`).slice(0, 200), user.id]);
      const bonos = [];
      const bono = async (coins, detalle) => { if (coins > 0) { await c.query("INSERT INTO coins_movimientos (cliente_id, tipo, coins, sucursal_id, detalle, usuario_id) VALUES ($1,'BONO',$2,$3,$4,$5)", [cli.id, coins, sucId, detalle, user.id]); bonos.push({ coins, detalle }); } };
      if (Number(p.total) > 0 && Number(p.en_suc) === 0) await bono(cfg.bonos.otra_sucursal, '¡Primera visita a esta sucursal!');
      const diasNuevos = Number(p.dias) + (Number(p.hoy) ? 0 : 1);
      if (!Number(p.hoy) && cfg.bonos.visitas_cada > 0 && diasNuevos % cfg.bonos.visitas_cada === 0) await bono(cfg.bonos.visitas_coins, `¡Visita número ${diasNuevos}!`);
      if (cli.nacimiento && Number(cli.bono_cumple || 0) !== l.anio) {
        const nac = String(cli.nacimiento).slice(5, 10);
        const cumple = new Date(`${l.anio}-${nac}T12:00:00-03:00`), hoy = new Date(`${l.fecha}T12:00:00-03:00`);
        if (Math.abs(hoy - cumple) <= 3 * 86400e3) { await bono(cfg.bonos.cumple, '¡Feliz cumpleaños! 🎂'); if (cfg.bonos.cumple > 0) await c.query('UPDATE coins_clientes SET bono_cumple = $2 WHERE id = $1', [cli.id, l.anio]); }
      }
      return { ok: true, monto, coins: calc.coins, base: calc.base, promo, nivel: { nombre: niv.nombre, emoji: niv.emoji, mult: niv.mult, descuento: niv.descuento }, bonos, saldo: await saldo(c, cli.id) };
    });
  });

  route('GET', '/api/coins/cupones/:codigo', async ({ user, params }) => {
    permitir(user, 'coins'); await vencerCupones();
    const { rows } = await query(`SELECT c.*, cl.nombre AS cliente, cl.codigo AS cliente_codigo, p.tipo, p.valor, p.descripcion, p.emoji, p.sucursal_id AS premio_sucursal, s.nombre AS sucursal_uso, u.nombre AS usado_por_nombre
      FROM coins_cupones c JOIN coins_clientes cl ON cl.id = c.cliente_id LEFT JOIN coins_premios p ON p.id = c.premio_id LEFT JOIN sucursales s ON s.id = c.sucursal_id LEFT JOIN usuarios u ON u.id = c.usado_por
      WHERE upper(c.codigo) = upper($1)`, [String(params.codigo || '').trim()]);
    if (!rows[0]) { const o = await CAZA.cupon(params.codigo); if (o) return o; fail(404, 'No existe un cupón ni una oferta con ese código'); }
    const r = rows[0];
    return { ...r, id: Number(r.id), costo: Number(r.costo), valor: r.valor === null ? null : Number(r.valor), premio_sucursal: r.premio_sucursal ? Number(r.premio_sucursal) : null };
  });

  route('POST', '/api/coins/cupones/:codigo/usar', async ({ user, params, body }) => {
    permitir(user, 'coins');
    const sucId = toInt(body.sucursal_id) || null; if (!sucId) fail(400, 'Elegí la sucursal'); if (user.sucursales && !user.sucursales.includes(sucId)) fail(403, 'No podés validar en ese local');
    return tx(async (c) => {
      const { rows } = await c.query(`SELECT c.*, p.sucursal_id AS premio_sucursal FROM coins_cupones c LEFT JOIN coins_premios p ON p.id = c.premio_id WHERE upper(c.codigo) = upper($1) FOR UPDATE OF c`, [String(params.codigo || '').trim()]);
      const r = rows[0]; if (!r) { const o = await CAZA.usar(c, params.codigo, sucId, user); if (o) return o; fail(404, 'No existe un cupón ni una oferta con ese código'); }
      if (r.estado !== 'VIGENTE') fail(409, `Este cupón está ${r.estado.toLowerCase()}`);
      if (new Date(r.vence) < new Date()) fail(409, 'Este cupón venció');
      if (r.premio_sucursal && Number(r.premio_sucursal) !== sucId) fail(409, 'Este premio es para otra sucursal');
      await c.query("UPDATE coins_cupones SET estado = 'USADO', usado_en = now(), usado_por = $2, sucursal_id = $3 WHERE id = $1", [r.id, user.id, sucId]);
      return { ok: true, premio: r.premio };
    });
  });

  // ---------- administración ----------
  route('POST', '/api/coins/clientes/:id/ajuste', async ({ user, params, body }) => {
    permitir(user, 'coinsConfig');
    const cli = await clientePorId(params.id);
    const coins = Math.round(Number(body.coins) || 0); if (!coins || Math.abs(coins) > 1e6) fail(400, 'Indicá cuántos vinilos sumar o restar');
    const detalle = str(body.detalle, 180); if (!detalle) fail(400, 'Indicá el motivo');
    if (coins < 0 && (await saldo({ query }, cli.id)) + coins < 0) fail(409, 'El cliente no tiene tantos vinilos');
    await query("INSERT INTO coins_movimientos (cliente_id, tipo, coins, detalle, usuario_id, sucursal_id) VALUES ($1,'AJUSTE',$2,$3,$4,$5)", [cli.id, coins, detalle, user.id, toInt(body.sucursal_id) || null]);
    return { ok: true };
  });

  route('POST', '/api/coins/movimientos/:id/anular', async ({ user, params }) => {
    permitir(user, 'coinsConfig');
    const { rows } = await query("UPDATE coins_movimientos SET anulado = TRUE WHERE id = $1 AND NOT anulado AND tipo IN ('CONSUMO','BONO','AJUSTE') RETURNING cliente_id, coins", [toInt(params.id)]);
    if (!rows[0]) fail(409, 'Ese movimiento no se puede anular (los canjes se anulan desde el cupón)');
    return { ok: true };
  });

  route('POST', '/api/coins/cupones/:id/anular', async ({ user, params }) => {
    permitir(user, 'coinsConfig');
    return tx(async (c) => {
      const { rows } = await c.query("UPDATE coins_cupones SET estado = 'ANULADO' WHERE id = $1 AND estado = 'VIGENTE' RETURNING cliente_id, costo, codigo, premio", [toInt(params.id)]);
      if (!rows[0]) fail(409, 'Solo se pueden anular cupones vigentes');
      const r = rows[0];
      await c.query("INSERT INTO coins_movimientos (cliente_id, tipo, coins, detalle, usuario_id) VALUES ($1,'DEVOLUCION',$2,$3,$4)", [r.cliente_id, r.costo, `Cupón ${r.codigo} anulado: ${r.premio}`.slice(0, 200), user.id]);
      return { ok: true };
    });
  });

  route('PUT', '/api/coins/clientes/:id', async ({ user, params, body }) => {
    permitir(user, 'coinsConfig');
    const cli = await clientePorId(params.id);
    const nombre = str(body.nombre, 80) || cli.nombre;
    const celular = body.celular ? celularOk(body.celular) : cli.celular;
    const nac = body.nacimiento === '' ? null : /^\d{4}-\d{2}-\d{2}$/.test(body.nacimiento || '') ? body.nacimiento : cli.nacimiento;
    const { rows: otro } = await query('SELECT 1 FROM coins_clientes WHERE celular = $1 AND id <> $2', [celular, cli.id]); if (otro.length) fail(409, 'Ese celular ya es de otro cliente');
    await query('UPDATE coins_clientes SET nombre = $2, celular = $3, nacimiento = $4, dni = $5, activo = $6 WHERE id = $1',
      [cli.id, nombre, celular, nac, body.dni === undefined ? cli.dni : str(body.dni, 15), body.activo === undefined ? cli.activo : !!body.activo]);
    if (body.pin) await query('UPDATE coins_clientes SET pin_hash = $2, token = $3 WHERE id = $1', [cli.id, hashPassword(pinOk(body.pin)), crypto.randomBytes(30).toString('base64url')]);
    return { ok: true };
  });

  route('GET', '/api/coins/config', async ({ user }) => { permitir(user, 'coins'); return config(); });
  route('PUT', '/api/coins/config', async ({ user, body }) => {
    permitir(user, 'coinsConfig');
    const c = limpiarConfig(body || {});
    await query("INSERT INTO app_config (clave, valor) VALUES ('coins_config', $1) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor", [JSON.stringify(c)]);
    cacheCfg = null; return c;
  });

  route('GET', '/api/coins/premios', async ({ user }) => {
    permitir(user, 'coins');
    const { rows } = await query(`SELECT p.*, s.nombre AS sucursal, (SELECT count(*)::int FROM coins_cupones c WHERE c.premio_id = p.id) AS canjes,
        (SELECT count(*)::int FROM coins_cupones c WHERE c.premio_id = p.id AND c.estado = 'USADO') AS usados FROM coins_premios p LEFT JOIN sucursales s ON s.id = p.sucursal_id ORDER BY p.activo DESC, p.orden, p.costo`);
    return rows.map((p) => ({ ...p, id: Number(p.id), costo: Number(p.costo), valor: p.valor === null ? null : Number(p.valor), nivel_min: Number(p.nivel_min), sucursal_id: p.sucursal_id ? Number(p.sucursal_id) : null,
      activo: p.activo === true || p.activo === 't', canjes: Number(p.canjes), usados: Number(p.usados) }));
  });
  async function guardarPremio(user, body, id) {
    permitir(user, 'coinsConfig');
    const nombre = str(body.nombre, 80); if (!nombre) fail(400, 'Poné el nombre del premio');
    const costo = Math.round(Number(body.costo)); if (!(costo > 0)) fail(400, 'El costo en vinilos tiene que ser mayor a 0');
    const tipo = ['PORCENTAJE', 'MONTO', 'PRODUCTO'].includes(body.tipo) ? body.tipo : 'PRODUCTO';
    const valor = tipo === 'PRODUCTO' ? null : Number(body.valor);
    if (tipo !== 'PRODUCTO' && !(valor > 0)) fail(400, tipo === 'PORCENTAJE' ? 'Indicá el porcentaje de descuento' : 'Indicá el monto del descuento');
    if (tipo === 'PORCENTAJE' && valor > 100) fail(400, 'El porcentaje no puede superar 100');
    const vals = [nombre, str(body.descripcion, 250), str(body.emoji, 8), costo, tipo, valor, Math.max(0, toInt(body.nivel_min) || 0), toInt(body.sucursal_id) || null, body.activo !== false, toInt(body.orden) || 0];
    if (id) { await query('UPDATE coins_premios SET nombre=$1, descripcion=$2, emoji=$3, costo=$4, tipo=$5, valor=$6, nivel_min=$7, sucursal_id=$8, activo=$9, orden=$10 WHERE id=$11', [...vals, id]); return { id }; }
    const { rows } = await query('INSERT INTO coins_premios (nombre, descripcion, emoji, costo, tipo, valor, nivel_min, sucursal_id, activo, orden) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id', vals);
    return { id: Number(rows[0].id) };
  }
  route('POST', '/api/coins/premios', ({ user, body }) => guardarPremio(user, body, null));
  route('PUT', '/api/coins/premios/:id', ({ user, body, params }) => guardarPremio(user, body, toInt(params.id)));

  route('GET', '/api/coins/resumen', async ({ user, req }) => {
    permitir(user, 'coins'); await vencerCupones();
    const cfg = await config();
    const { rows: r } = await query(`SELECT
        (SELECT count(*)::int FROM coins_clientes) AS clientes,
        (SELECT count(*)::int FROM coins_clientes WHERE creado_en > now() - interval '30 days') AS nuevos30,
        (SELECT count(DISTINCT cliente_id)::int FROM coins_movimientos WHERE tipo = 'CONSUMO' AND NOT anulado AND creado_en > now() - interval '30 days') AS activos30,
        (SELECT coalesce(sum(coins),0)::int FROM coins_movimientos WHERE coins > 0 AND tipo IN ('CONSUMO','BONO','AJUSTE') AND NOT anulado AND creado_en > now() - interval '30 days') AS emitidos30,
        (SELECT coalesce(-sum(coins),0)::int FROM coins_movimientos WHERE tipo = 'CANJE' AND creado_en > now() - interval '30 days') AS canjeados30,
        (SELECT coalesce(sum(monto),0) FROM coins_movimientos WHERE tipo = 'CONSUMO' AND NOT anulado AND creado_en > now() - interval '30 days') AS gasto30,
        (SELECT coalesce(sum(coins),0)::int FROM coins_movimientos WHERE NOT anulado) AS circulacion,
        (SELECT count(*)::int FROM coins_cupones WHERE estado = 'VIGENTE') AS cupones_vigentes,
        (SELECT count(*)::int FROM coins_cupones WHERE estado = 'USADO' AND usado_en > now() - interval '30 days') AS cupones_usados30`);
    const { rows: suc } = await query(`SELECT s.nombre, count(*)::int AS consumos, coalesce(sum(m.monto),0) AS monto, coalesce(sum(m.coins),0)::int AS coins FROM coins_movimientos m JOIN sucursales s ON s.id = m.sucursal_id
      WHERE m.tipo = 'CONSUMO' AND NOT m.anulado AND m.creado_en > now() - interval '30 days' GROUP BY s.nombre ORDER BY s.nombre`);
    const x = r[0];
    return { ...Object.fromEntries(Object.entries(x).map(([k, v]) => [k, Number(v)])), por_sucursal: suc.map((s) => ({ ...s, consumos: Number(s.consumos), monto: Number(s.monto), coins: Number(s.coins) })),
      promo_ahora: (await query('SELECT id FROM sucursales WHERE activo')).rows.map((s) => ({ sucursal_id: Number(s.id), promo: promoVigente(cfg, Number(s.id)) })),
      link: `${baseUrl(req)}/vinilos`, qr: qr.svg(`${baseUrl(req)}/vinilos`, { color: '#141414' }) };
  });
};
