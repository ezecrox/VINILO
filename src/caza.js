// Cazador de ofertas: cada local esconde ofertas en el mapa y el cliente las atrapa cuando está cerca.
// Usa la cuenta de VINILOS. El servidor valida distancia, vigencia, cupo y una captura por cliente.
// No se guarda la ubicación del cliente: solo se usa para medir la distancia en el momento.
const push = require('./push');
const JUNIN = { lat: -34.5869, lng: -60.9466 }, RAREZAS = ['COMUN', 'RARA', 'LEGENDARIA'], PRECISION_MAX = 100, ESPERA_MIN = 120, TOPE = 3; // TOPE: ofertas sin usar que puede tener un cliente a la vez · minutos entre una captura y la siguiente
const n = (v) => (v == null || v === '' ? null : Number(v)), si = (v) => v === true || v === 't';
function distancia(a, b) {
  const r = (g) => (g * Math.PI) / 180, x = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(x)));
}
module.exports = function caza({ route, query, tx, fail, permitir, toInt, str, clienteDeToken, limitar, cod, config, ipDe, qr, baseUrl }) {
  const coord = (la, ln) => { const lat = n(la), lng = n(ln); return Number.isFinite(lat) && Number.isFinite(lng) && lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null; };
  const nomLocal = (x) => (x ? (/galp/i.test(x) ? 'El Galpón' : /bar/i.test(x) ? 'Vinilo Bar' : x) : 'Vinilo Bar y El Galpón');
  const SQL = `SELECT o.*, s.nombre AS sucursal, (SELECT count(*) FROM caza_capturas c WHERE c.oferta_id = o.id)::int AS cazadas,
      (SELECT count(*) FROM caza_capturas c WHERE c.oferta_id = o.id AND c.usado_en IS NOT NULL)::int AS usadas FROM caza_ofertas o LEFT JOIN sucursales s ON s.id = o.sucursal_id`;
  const salida = (o) => ({ id: Number(o.id), sucursal_id: n(o.sucursal_id), local: nomLocal(o.sucursal), titulo: o.titulo, descuento: o.descuento, descripcion: o.descripcion, lat: n(o.lat), lng: n(o.lng), radio_m: Number(o.radio_m), ver_m: n(o.ver_m),
    desde: o.desde, hasta: o.hasta, cupo: n(o.cupo), rareza: o.rareza, coins: Number(o.coins), dias_uso: Number(o.dias_uso), usar_hasta: o.usar_hasta || null, activa: si(o.activa), cazadas: Number(o.cazadas), usadas: Number(o.usadas) });

  // Segundos que le faltan al cliente para poder cazar otra (0 = ya puede)
  const espera = async (c, id) => Math.max(0, Math.ceil(Number((await c.query("SELECT COALESCE(EXTRACT(EPOCH FROM max(creado_en) + ($2 || ' minutes')::interval - now()), 0) AS s FROM caza_capturas WHERE cliente_id = $1 AND oferta_id NOT IN (SELECT id FROM caza_ofertas WHERE juego IS NOT NULL)", [id, String(ESPERA_MIN)])).rows[0].s)));
  // Ofertas del mapa que el cliente tiene sin usar y sin vencer (los tragos del tiro van aparte)
  const sinUsar = async (c, id) => Number((await c.query('SELECT count(*) AS c FROM caza_capturas c JOIN caza_ofertas o ON o.id = c.oferta_id WHERE c.cliente_id = $1 AND c.usado_en IS NULL AND c.vence > now() AND o.juego IS NULL', [id])).rows[0].c);
  const falta = (s) => { const m = Math.ceil(s / 60), h = Math.floor(m / 60), r = m % 60; return [h && `${h} ${h === 1 ? 'hora' : 'horas'}`, r && `${r} ${r === 1 ? 'minuto' : 'minutos'}`].filter(Boolean).join(' y '); };

  // ---------- cliente ----------
  // Las ofertas con distancia de visualización no se mandan al celular hasta que el cliente está cerca: solo se dice cuántas hay.
  // La ubicación va en el cuerpo (no en la dirección) para que no quede en los registros.
  route('POST', '/api/caza/publico/cerca', async ({ req, body }) => {
    limitar('caza:' + ipDe(req), 6000, 3600e3);
    let cli = null; if (req.headers['x-coins-token']) { try { cli = await clienteDeToken(req); } catch (_) { /* sin sesión: solo sabe cuántas hay */ } }
    const r = await cerca(body, cli); return cli ? r : { ...r, ofertas: [], escondidas: r.ofertas.length + r.escondidas }; // para jugar hay que tener cuenta
  }, { auth: false });
  // «Probar como cliente»: el equipo ve el mapa sin cuenta de VINILOS, con su sesión de la app
  route('POST', '/api/caza/prueba', async ({ user, body }) => { permitir(user, 'coins'); return cerca(body, null); });
  async function cerca(body, cli) {
    const cfg = await config();
    const yo = coord(body.lat, body.lng), vistas = new Set((Array.isArray(body.vistas) ? body.vistas : []).slice(0, 300).map(Number)); // las que ya veía tienen 25 m de margen, para que no titilen con el GPS
    const { rows } = cfg.activo ? await query(`${SQL} WHERE o.activa AND NOT o.borrada AND o.desde <= now() AND o.hasta > now() ORDER BY o.id LIMIT 300`) : { rows: [] };
    const mias = new Set(cli ? (await query('SELECT oferta_id FROM caza_capturas WHERE cliente_id = $1', [cli.id])).rows.map((r) => Number(r.oferta_id)) : []);
    const todas = rows.map(salida).map(({ usadas, cazadas, activa, sucursal_id, desde, cupo, ...o }) => ({ ...o, mia: mias.has(o.id), quedan: cupo == null ? null : Math.max(0, cupo - cazadas) })).filter((o) => o.quedan !== 0 || o.mia);
    // Leyenda para el cliente: unidades que quedan por cazar. Descuento = dice %, OFF, descuento o 2x1; lo demás es premio
    const hay = { descuentos: 0, premios: 0 }; for (const o of todas) hay[/%|\boff\b|descuento|\b\dx\d\b/i.test(`${o.descuento || ''} ${o.titulo}`) ? 'descuentos' : 'premios'] += o.quedan == null ? 1 : o.quedan;
    const seVe = (o) => o.mia || o.ver_m == null || (!!yo && distancia(yo, o) <= o.ver_m + (vistas.has(o.id) ? 25 : 0)), ofertas = todas.filter(seVe).map((o) => (o.mia ? o : { ...o, titulo: null, descuento: null, descripcion: null })); // el premio es sorpresa: no sale del servidor hasta que lo cazan
    return { activo: cfg.activo, cliente: cli ? { nombre: cli.nombre } : null, espera: cli ? await espera({ query }, cli.id) : 0, espera_horas: ESPERA_MIN / 60, tope: TOPE, tengo: cli ? await sinUsar({ query }, cli.id) : 0, centro: JUNIN,
      ofertas, escondidas: todas.length - ofertas.length, hay };
  }
  // Push a los administradores por cada captura. Va después de confirmar y sin esperar: si falla, el cliente ya tiene su premio.
  async function avisarCaptura(o, cliente, cazadas) {
    const { rows } = await query("SELECT u.id, s.nombre AS local FROM usuarios u LEFT JOIN sucursales s ON s.id = $1 WHERE u.activo AND u.rol = 'ADMIN'", [o.sucursal_id]); if (!rows.length) return;
    const quedan = o.cupo == null ? null : Math.max(0, Number(o.cupo) - cazadas);
    await push.enviarAUsuarios(rows.map((u) => Number(u.id)), { title: `${cliente} cazó una oferta`, body: `${[o.descuento, o.titulo].filter(Boolean).join(' · ')}. Para usar en ${nomLocal(rows[0].local)}.${quedan == null ? '' : quedan ? ` Quedan ${quedan}.` : ' Era la última.'}`.slice(0, 180), url: '/#/coins?tab=ofertas&ver=cazadas', tag: `caza-${o.id}-${cazadas}` });
  }
  route('POST', '/api/caza/publico/:id/cazar', async ({ req, params, body }) => {
    const cli = await clienteDeToken(req), cfg = await config(); if (!cfg.activo) fail(403, 'El programa no está disponible en este momento');
    limitar('cazar:' + cli.id, 20, 60e3);
    const yo = coord(body.lat, body.lng); if (!yo) fail(400, 'Falta tu ubicación');
    const pre = n(body.precision); if (pre == null || !(pre >= 0 && pre <= PRECISION_MAX)) fail(422, 'Tu GPS está impreciso. Probá al aire libre.');
    let aviso = null; const r = await tx(async (c) => {
      await c.query('SELECT id FROM coins_clientes WHERE id = $1 FOR UPDATE', [cli.id]); // de a una captura por cliente
      const { rows } = await c.query('SELECT * FROM caza_ofertas WHERE id = $1 AND activa AND NOT borrada AND desde <= now() AND hasta > now() FOR UPDATE', [toInt(params.id)]);
      const o = rows[0]; if (!o) fail(404, 'Esta oferta ya no está disponible');
      const d = distancia(yo, { lat: n(o.lat), lng: n(o.lng) }); if (d > Number(o.radio_m)) fail(403, `Estás a ${Math.round(d)} m. Acercate a menos de ${o.radio_m} m.`);
      if ((await c.query('SELECT 1 FROM caza_capturas WHERE oferta_id = $1 AND cliente_id = $2', [o.id, cli.id])).rows.length) fail(409, 'Ya cazaste esta oferta');
      const tengo = await sinUsar(c, cli.id); if (tengo >= TOPE) fail(409, `Ya tenés ${tengo} ofertas sin usar. Usá ${tengo === TOPE ? 'una' : tengo - TOPE + 1} en el local, o esperá el vencimiento, para cazar otra.`);
      const seg = await espera(c, cli.id); if (seg > 0) fail(429, `Podés cazar una oferta cada ${ESPERA_MIN / 60} horas. Podés volver a cazar en ${falta(seg)}.`);
      const van = Number((await c.query('SELECT count(*) AS c FROM caza_capturas WHERE oferta_id = $1', [o.id])).rows[0].c); if (o.cupo != null && van >= Number(o.cupo)) fail(410, 'Se agotó: otro cazador llegó primero');
      let codigo; do { codigo = cod(6); } while ((await c.query('SELECT 1 FROM caza_capturas WHERE codigo = $1 UNION ALL SELECT 1 FROM coins_cupones WHERE codigo = $1', [codigo])).rows.length);
      const vence = o.usar_hasta ? new Date(o.usar_hasta) : new Date(Date.now() + Number(o.dias_uso) * 86400e3);
      await c.query('INSERT INTO caza_capturas (oferta_id, cliente_id, codigo, vence) VALUES ($1,$2,$3,$4)', [o.id, cli.id, codigo, vence.toISOString()]);
      aviso = [o, cli.nombre, van + 1]; return { codigo, vence, titulo: o.titulo, descuento: o.descuento, descripcion: o.descripcion, rareza: o.rareza, coins: Number(o.coins), espera: ESPERA_MIN * 60, tengo: tengo + 1 };
    });
    avisarCaptura(...aviso).catch((e) => console.warn('Aviso de captura:', e.message)); return r;
  }, { auth: false });
  route('GET', '/api/caza/publico/mochila', async ({ req }) => {
    const cli = await clienteDeToken(req);
    const { rows } = await query(`SELECT c.codigo, c.vence, c.creado_en, c.usado_en, o.titulo, o.descuento, o.descripcion, o.rareza, o.coins, s.nombre AS sucursal FROM caza_capturas c JOIN caza_ofertas o ON o.id = c.oferta_id LEFT JOIN sucursales s ON s.id = o.sucursal_id
      WHERE c.cliente_id = $1 ORDER BY (c.usado_en IS NULL AND c.vence > now()) DESC, c.creado_en DESC LIMIT 100`, [cli.id]);
    return rows.map((r) => ({ codigo: r.codigo, vence: r.vence, creado_en: r.creado_en, usado_en: r.usado_en, titulo: r.titulo, descuento: r.descuento, descripcion: r.descripcion, rareza: r.rareza, coins: Number(r.coins), local: nomLocal(r.sucursal), estado: r.usado_en ? 'USADA' : new Date(r.vence) < new Date() ? 'VENCIDA' : 'VIGENTE' }));
  }, { auth: false });

  // ---------- gestión por local ----------
  const local = (user, suc) => { if (user.sucursales && (!suc || !user.sucursales.includes(Number(suc)))) fail(403, suc ? 'No tenés acceso a ese local' : 'Solo quien maneja los dos locales puede hacer ofertas para ambos'); return suc; };
  const ubicaciones = async () => {
    const { rows } = await query("SELECT s.id, s.nombre, f.lat, f.lng, (SELECT valor FROM app_config WHERE clave = 'caza_locales') AS cfg FROM sucursales s LEFT JOIN fichar_locales f ON f.sucursal_id = s.id WHERE s.activo ORDER BY s.id");
    let g = {}; try { g = JSON.parse((rows[0] || {}).cfg || '{}') || {}; } catch (_) { g = {}; }
    return rows.map((r) => ({ id: Number(r.id), nombre: r.nombre, ...(g[r.id] || coord(r.lat, r.lng) || { lat: null, lng: null }) }));
  };
  route('GET', '/api/caza/ofertas', async ({ user }) => {
    permitir(user, 'coins');
    const { rows } = await query(`${SQL} WHERE NOT o.borrada ORDER BY o.id DESC LIMIT 500`), locs = await ubicaciones(), ve = (id) => !user.sucursales || id == null || user.sucursales.includes(id);
    return { centro: JUNIN, locales: locs.filter((l) => ve(l.id)), ofertas: rows.map(salida).filter((o) => ve(o.sucursal_id)), ahora: new Date() };
  });
  async function guardar(user, body, id) {
    permitir(user, 'coinsConfig');
    const previa = id ? (await query('SELECT * FROM caza_ofertas WHERE id = $1 AND NOT borrada', [id])).rows[0] : null; if (id && !previa) fail(404, 'Oferta inexistente');
    if (previa) local(user, n(previa.sucursal_id));
    if (previa && Object.keys(body).every((k) => k === 'activa')) { await query('UPDATE caza_ofertas SET activa = $2 WHERE id = $1', [id, body.activa === true]); return { ok: true, id }; }
    const suc = local(user, toInt(body.sucursal_id) || null), titulo = str(body.titulo, 80); if (!titulo) fail(400, 'Poné qué se lleva el cliente');
    const p = coord(body.lat, body.lng); if (!p) fail(400, 'Marcá en el mapa dónde se esconde la oferta');
    const f = (v, que) => { const d = new Date(v || NaN); if (Number.isNaN(d.getTime())) fail(400, `Revisá la fecha ${que}`); return d; }, desde = f(body.desde, 'de inicio'), hasta = f(body.hasta, 'de fin'); if (hasta <= desde) fail(400, 'La oferta tiene que terminar después de empezar');
    const usar = body.usar_hasta ? f(/^\d{4}-\d\d-\d\d$/.test(body.usar_hasta) ? `${body.usar_hasta}T23:59:00-03:00` : body.usar_hasta, 'para usarla') : null; if (usar && usar < hasta) fail(400, 'La fecha para usarla no puede ser anterior al fin de la oferta');
    const ent = (v, min, max, def) => { const x = Math.round(Number(v)); return v === '' || v == null || !Number.isFinite(x) ? def : Math.min(max, Math.max(min, x)); };
    const radio = ent(body.radio_m, 15, 500, 60), verM = ent(body.ver_m, 15, 5000, null); if (verM != null && verM < radio) fail(400, `Tiene que verse antes de poder cazarla: poné ${radio} metros o más para que aparezca en el mapa`);
    const vals = [suc, titulo, str(body.descuento, 20), str(body.descripcion, 250), p.lat, p.lng, radio, desde.toISOString(), hasta.toISOString(), ent(body.cupo, 1, 100000, null), RAREZAS.includes(body.rareza) ? body.rareza : 'COMUN', ent(body.coins, 0, 100000, 0), ent(body.dias_uso, 1, 90, 7), body.activa !== false, verM, usar && usar.toISOString()];
    if (previa) { await query('UPDATE caza_ofertas SET sucursal_id=$2, titulo=$3, descuento=$4, descripcion=$5, lat=$6, lng=$7, radio_m=$8, desde=$9, hasta=$10, cupo=$11, rareza=$12, coins=$13, dias_uso=$14, activa=$15, ver_m=$16, usar_hasta=$17 WHERE id=$1', [id, ...vals]); return { ok: true, id }; }
    const { rows } = await query('INSERT INTO caza_ofertas (sucursal_id, titulo, descuento, descripcion, lat, lng, radio_m, desde, hasta, cupo, rareza, coins, dias_uso, activa, ver_m, usar_hasta, creado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id', [...vals, user.id]);
    return { ok: true, id: Number(rows[0].id) };
  }
  route('POST', '/api/caza/ofertas', ({ user, body }) => guardar(user, body, null));
  route('PUT', '/api/caza/ofertas/:id', ({ user, body, params }) => guardar(user, body, toInt(params.id)));
  // Borrar la saca del mapa; los códigos que ya se cazaron siguen valiendo
  route('DELETE', '/api/caza/ofertas/:id', async ({ user, params }) => {
    permitir(user, 'coinsConfig'); const { rows } = await query('SELECT * FROM caza_ofertas WHERE id = $1 AND NOT borrada', [toInt(params.id)]); if (!rows[0]) fail(404, 'Oferta inexistente');
    local(user, n(rows[0].sucursal_id)); await query('UPDATE caza_ofertas SET borrada = TRUE, activa = FALSE WHERE id = $1', [rows[0].id]); return { ok: true };
  });
  // Todo lo cazado, para administradores. Se marca como usada con la misma ruta que valida los códigos en la caja.
  const admin = (user) => { if (user.rol !== 'ADMIN') fail(403, 'Solo para administradores'); };
  route('GET', '/api/caza/capturas', async ({ user }) => {
    admin(user);
    const { rows } = await query(`SELECT c.id, c.codigo, c.creado_en, c.vence, c.usado_en, k.nombre AS cliente, o.titulo, o.descuento, o.descripcion, o.rareza, o.coins, o.sucursal_id, so.nombre AS sucursal, s.nombre AS usada_en, u.nombre AS usada_por
      FROM caza_capturas c JOIN caza_ofertas o ON o.id = c.oferta_id JOIN coins_clientes k ON k.id = c.cliente_id LEFT JOIN sucursales so ON so.id = o.sucursal_id LEFT JOIN sucursales s ON s.id = c.sucursal_id LEFT JOIN usuarios u ON u.id = c.usado_por
      ORDER BY (c.usado_en IS NULL AND c.vence > now()) DESC, COALESCE(c.usado_en, c.creado_en) DESC LIMIT 1000`);
    return rows.map((r) => ({ id: Number(r.id), codigo: r.codigo, creado_en: r.creado_en, vence: r.vence, usado_en: r.usado_en, cliente: r.cliente, titulo: r.titulo, descuento: r.descuento, descripcion: r.descripcion, rareza: r.rareza, coins: Number(r.coins), sucursal_id: n(r.sucursal_id), local: nomLocal(r.sucursal), usada_en: r.usada_en ? nomLocal(r.usada_en) : null, usada_por: r.usada_por, estado: r.usado_en ? 'USADA' : new Date(r.vence) < new Date() ? 'VENCIDA' : 'VIGENTE' }));
  });
  route('POST', '/api/caza/capturas/:id/deshacer', async ({ user, params }) => {
    admin(user);
    return tx(async (c) => {
      const r = (await c.query('SELECT * FROM caza_capturas WHERE id = $1 FOR UPDATE', [toInt(params.id)])).rows[0]; if (!r) fail(404, 'No existe'); if (!r.usado_en) fail(409, 'Todavía no figura como usada');
      await c.query("UPDATE coins_movimientos m SET anulado = TRUE FROM caza_capturas x WHERE x.id = $1 AND m.cliente_id = x.cliente_id AND m.tipo = 'BONO' AND m.creado_en = x.usado_en AND m.detalle LIKE 'Oferta cazada:%'", [r.id]); // los vinilos que se dieron al usarla
      await c.query('UPDATE caza_capturas SET usado_en = NULL, usado_por = NULL, sucursal_id = NULL WHERE id = $1', [r.id]); return { ok: true };
    });
  });
  route('GET', '/api/caza/ofertas/:id/capturas', async ({ user, params }) => {
    permitir(user, 'coins'); const { rows: o } = await query('SELECT sucursal_id FROM caza_ofertas WHERE id = $1', [toInt(params.id)]); if (!o[0]) fail(404, 'Oferta inexistente'); if (o[0].sucursal_id != null) local(user, n(o[0].sucursal_id));
    const { rows } = await query('SELECT c.codigo, c.creado_en, c.vence, c.usado_en, k.nombre AS cliente, s.nombre AS sucursal FROM caza_capturas c JOIN coins_clientes k ON k.id = c.cliente_id LEFT JOIN sucursales s ON s.id = c.sucursal_id WHERE c.oferta_id = $1 ORDER BY c.id DESC LIMIT 200', [toInt(params.id)]);
    return rows;
  });
  route('PUT', '/api/caza/locales/:id', async ({ user, params, body }) => {
    permitir(user, 'coinsConfig'); const suc = local(user, toInt(params.id)), p = coord(body.lat, body.lng); if (!p) fail(400, 'Marcá el local en el mapa');
    await tx(async (c) => { await c.query("INSERT INTO app_config (clave, valor) VALUES ('caza_locales', '{}') ON CONFLICT (clave) DO NOTHING"); const { rows } = await c.query("SELECT valor FROM app_config WHERE clave = 'caza_locales' FOR UPDATE"); let g = {}; try { g = JSON.parse(rows[0].valor) || {}; } catch (_) { g = {}; } g[suc] = p; await c.query("UPDATE app_config SET valor = $1 WHERE clave = 'caza_locales'", [JSON.stringify(g)]); });
    return { ok: true };
  });

  route('GET', '/api/caza/qr', async ({ user, req }) => { permitir(user, 'coins'); return { qr: qr.svg(`${baseUrl(req)}/cazar`, { color: '#141414' }) }; });

  // ---------- validación en caja (la usa la pantalla de cupones de VINILOS) ----------
  const buscar = async (c, codigo, bloquear = false) => (await c.query(`SELECT c.*, o.titulo, o.descuento, o.descripcion, o.coins, o.sucursal_id AS premio_sucursal, k.nombre AS cliente, k.codigo AS cliente_codigo, s.nombre AS sucursal_uso, u.nombre AS usado_por_nombre
    FROM caza_capturas c JOIN caza_ofertas o ON o.id = c.oferta_id JOIN coins_clientes k ON k.id = c.cliente_id LEFT JOIN sucursales s ON s.id = c.sucursal_id LEFT JOIN usuarios u ON u.id = c.usado_por WHERE upper(c.codigo) = upper($1)${bloquear ? ' FOR UPDATE OF c' : ''}`, [String(codigo || '').trim()])).rows[0];
  const estado = (r) => (r.usado_en ? 'USADO' : new Date(r.vence) < new Date() ? 'VENCIDO' : 'VIGENTE');
  return {
    async cupon(codigo) {
      const r = await buscar({ query }, codigo); if (!r) return null;
      return { oferta: true, codigo: r.codigo, premio: [r.descuento, r.titulo].filter(Boolean).join(' · '), descripcion: r.descripcion, emoji: '🎯', tipo: 'OFERTA', valor: null, coins: Number(r.coins), cliente: r.cliente, cliente_codigo: r.cliente_codigo, estado: estado(r), vence: r.vence, usado_en: r.usado_en,
        sucursal_uso: r.sucursal_uso, usado_por_nombre: r.usado_por_nombre, premio_sucursal: n(r.premio_sucursal), local: nomLocal(r.premio_sucursal ? (await query('SELECT nombre FROM sucursales WHERE id = $1', [r.premio_sucursal])).rows[0].nombre : null) };
    },
    async usar(c, codigo, suc, user) {
      const r = await buscar(c, codigo, true); if (!r) return null; const e = estado(r);
      if (e !== 'VIGENTE') fail(409, e === 'USADO' ? 'Esta oferta ya se usó' : 'Esta oferta venció');
      if (r.premio_sucursal && Number(r.premio_sucursal) !== suc) fail(409, 'Esta oferta es para el otro local');
      await c.query('UPDATE caza_capturas SET usado_en = now(), usado_por = $2, sucursal_id = $3 WHERE id = $1', [r.id, user.id, suc]);
      if (Number(r.coins) > 0) await c.query("INSERT INTO coins_movimientos (cliente_id, tipo, coins, sucursal_id, detalle, usuario_id) VALUES ($1,'BONO',$2,$3,$4,$5)", [r.cliente_id, Number(r.coins), suc, `Oferta cazada: ${r.titulo}`.slice(0, 200), user.id]);
      return { ok: true, premio: r.titulo, coins: Number(r.coins) };
    },
  };
};
module.exports.distancia = distancia;
