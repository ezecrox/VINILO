// Tiro al trago: el cliente apunta la cámara a la barra, un trago cruza volando y si le pega con un corcho se lo gana.
// El servidor arma los vuelos, controla lugar, intentos y tragos por noche, y vuelve a calcular cada tiro antes de dar el premio.
const push = require('./push'), { distancia } = require('./caza');
const DURA = 26, VUELA = 0.3, LIMITE = 80; // segundos: partida, viaje del corcho y tiempo máximo para terminar
const NIVEL = { 1: { radio: 6.2, cruza: 4.6 }, 2: { radio: 4.6, cruza: 3.5 }, 3: { radio: 3.6, cruza: 2.7 } }; // grados y segundos
const NOCHE = "((now() AT TIME ZONE 'America/Argentina/Buenos_Aires') - interval '6 hours')::date"; // la noche termina a las 6
const n = (v) => (v == null || v === '' ? null : Number(v)), r2 = (x) => Math.round(x * 100) / 100, azar = (a, b) => a + Math.random() * (b - a);
// Lugar (en grados, desde donde apuntaba al empezar) de algo que vuela, en el segundo t. Es la misma cuenta que hace tiro.html.
function lugar(v, t) { const k = (t - v.t0) / v.dur; if (k < 0 || k > 1) return null; return { x: v.x0 + (v.x1 - v.x0) * k, y: v.y + v.amp * Math.sin(v.fase + v.vueltas * k * 2 * Math.PI) }; }
function armar(dif) {
  const N = NIVEL[dif], vuelo = (t0, dur, tipo) => { const d = Math.random() < 0.5 ? 1 : -1; return { tipo, t0: r2(t0), dur: r2(dur), x0: -38 * d, x1: 38 * d, y: r2(azar(-6, 12)), amp: r2(azar(2, 6)), fase: r2(azar(0, 6.28)), vueltas: r2(azar(0.6, 1.4)) }; };
  const v = [vuelo(azar(3, 5), N.cruza * 1.15, 'TRAGO'), vuelo(azar(10.5, 13), N.cruza, 'TRAGO'), vuelo(azar(18.5, 20.5), N.cruza * 0.88, 'TRAGO')];
  for (const t of [0.5, 7, 8.6, 15, 16.4, 22.5]) v.push(vuelo(t + azar(0, 1), azar(3, 4.2), 'VINILO')); // distracciones
  return { vuelos: v, radio: N.radio, dura: DURA, vuela: VUELA };
}
function pega(p, tiros, max) {
  let antes = -1;
  for (const s of (Array.isArray(tiros) ? tiros : []).slice(0, max)) {
    const t = n(s && s.t), x = n(s && s.x), y = n(s && s.y); if (![t, x, y].every(Number.isFinite) || t < 0 || t > p.dura || t - antes < 0.2) continue; antes = t;
    for (const v of p.vuelos) { if (v.tipo !== 'TRAGO') continue; const l = lugar(v, t + p.vuela); if (l && Math.hypot(l.x - x, l.y - y) <= p.radio + 0.3) return t; }
  }
  return null;
}
module.exports = function tiro({ route, query, tx, fail, permitir, toInt, str, clienteDeToken, limitar, cod, ipDe, qr, baseUrl }) {
  const nomLocal = (x) => (/galp/i.test(x) ? 'El Galpón' : /bar/i.test(x) ? 'Vinilo Bar' : x);
  const lugares = async () => { try { return JSON.parse(((await query("SELECT valor FROM app_config WHERE clave = 'caza_locales'")).rows[0] || {}).valor || '{}') || {}; } catch (_) { return {}; } };
  const CFG = `SELECT s.id AS sucursal_id, s.nombre, COALESCE(c.activo, FALSE) AS activo, COALESCE(c.premio, 'TRAGO DE LA CASA') AS premio, c.condiciones, COALESCE(c.por_noche, 5) AS por_noche, COALESCE(c.intentos, 1) AS intentos, COALESCE(c.tiros, 3) AS tiros,
      COALESCE(c.dificultad, 2) AS dificultad, COALESCE(c.dias_uso, 1) AS dias_uso, COALESCE(c.radio_m, 150) AS radio_m,
      (SELECT count(*) FROM tiro_partidas p WHERE p.sucursal_id = s.id AND p.noche = ${NOCHE})::int AS jugadas, (SELECT count(*) FROM tiro_partidas p WHERE p.sucursal_id = s.id AND p.noche = ${NOCHE} AND p.gano)::int AS ganados
    FROM sucursales s LEFT JOIN tiro_config c ON c.sucursal_id = s.id WHERE s.activo`;
  const jugados = async (c, suc, cli) => Number((await c.query(`SELECT count(*) AS c FROM tiro_partidas WHERE sucursal_id = $1 AND cliente_id = $2 AND noche = ${NOCHE}`, [suc, cli])).rows[0].c);
  const yaGano = async (c, suc, cli) => (await c.query(`SELECT 1 FROM tiro_partidas WHERE sucursal_id = $1 AND cliente_id = $2 AND noche = ${NOCHE} AND gano`, [suc, cli])).rows.length > 0;

  // ---------- cliente ----------
  route('GET', '/api/tiro/publico/estado', async ({ req }) => {
    limitar('tiro:' + ipDe(req), 3000, 3600e3); let cli = null; if (req.headers['x-coins-token']) { try { cli = await clienteDeToken(req); } catch (_) { /* sin sesión */ } }
    const { rows } = await query(`${CFG} AND c.activo ORDER BY s.id`);
    return { cliente: cli ? { nombre: cli.nombre } : null, locales: rows.map((x) => ({ local: nomLocal(x.nombre), premio: x.premio, tiros: Number(x.tiros), quedan: Math.max(0, Number(x.por_noche) - Number(x.ganados)) })) };
  }, { auth: false });
  route('POST', '/api/tiro/publico/empezar', async ({ req, body }) => {
    const cli = await clienteDeToken(req); limitar('tiroe:' + cli.id, 20, 600e3); if (body.mayor !== true) fail(400, 'Tenés que ser mayor de 18 para jugar por un trago');
    const lat = n(body.lat), lng = n(body.lng), pre = n(body.precision); if (![lat, lng, pre].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lng) > 180) fail(400, 'Falta tu ubicación'); if (pre < 0 || pre > 300) fail(422, 'Tu GPS está impreciso. Acercate a la puerta o a una ventana y probá otra vez.');
    const pts = await lugares(), { rows } = await query(`${CFG} AND c.activo`); if (!rows.length) fail(404, 'El juego no está abierto en este momento');
    const cerca = rows.filter((x) => pts[x.sucursal_id]).map((x) => ({ ...x, d: distancia({ lat, lng }, pts[x.sucursal_id]) })).sort((a, b) => a.d - b.d)[0];
    if (!cerca || cerca.d > Number(cerca.radio_m) + Math.min(pre, 100)) fail(403, `Este juego es en el local. Vení a ${rows.map((x) => nomLocal(x.nombre)).join(' o a ')}.`);
    const suc = Number(cerca.sucursal_id);
    return tx(async (c) => {
      const f = (await c.query('SELECT * FROM tiro_config WHERE sucursal_id = $1 FOR UPDATE', [suc])).rows[0]; if (!f || !(f.activo === true || f.activo === 't')) fail(404, 'El juego no está abierto en este momento'); // de a uno por local: así nunca se pasa del cupo
      if (await yaGano(c, suc, cli.id)) fail(409, 'Ya ganaste esta noche. ¡Volvé mañana!'); if (await jugados(c, suc, cli.id) >= Number(f.intentos)) fail(409, 'Ya jugaste esta noche. Mañana tenés otra oportunidad.');
      const u = (await c.query(`SELECT count(*) FILTER (WHERE gano)::int AS g, count(*) FILTER (WHERE terminada_en IS NULL AND creado_en > now() - interval '${LIMITE} seconds')::int AS a FROM tiro_partidas WHERE sucursal_id = $1 AND noche = ${NOCHE}`, [suc])).rows[0];
      if (Number(u.g) >= Number(f.por_noche)) fail(410, 'Por hoy ya salieron todos los tragos. ¡Mañana hay más!'); if (Number(u.g) + Number(u.a) >= Number(f.por_noche)) fail(423, 'Están tirando por los últimos tragos. Probá en un minuto.');
      const p = armar(Number(f.dificultad)), { rows: q } = await c.query(`INSERT INTO tiro_partidas (sucursal_id, cliente_id, noche, vuelos) VALUES ($1,$2,${NOCHE},$3) RETURNING id`, [suc, cli.id, JSON.stringify(p)]);
      return { ...p, id: Number(q[0].id), tiros: Number(f.tiros), premio: f.premio, local: nomLocal(cerca.nombre) };
    });
  }, { auth: false });
  route('POST', '/api/tiro/publico/:id/terminar', async ({ req, params, body }) => {
    const cli = await clienteDeToken(req); limitar('tirot:' + cli.id, 40, 600e3); let aviso = null;
    const r = await tx(async (c) => {
      const p = (await c.query('SELECT p.*, EXTRACT(EPOCH FROM now() - p.creado_en) AS seg, s.nombre AS local FROM tiro_partidas p JOIN sucursales s ON s.id = p.sucursal_id WHERE p.id = $1 AND p.cliente_id = $2 FOR UPDATE OF p', [toInt(params.id), cli.id])).rows[0]; if (!p) fail(404, 'No encontramos esa partida');
      const f = (await c.query('SELECT * FROM tiro_config WHERE sucursal_id = $1 FOR UPDATE', [p.sucursal_id])).rows[0];
      if (p.terminada_en) { // si se cortó internet y vuelve a mandar, recibe lo mismo
        if (!(p.gano === true || p.gano === 't')) return { gano: false }; const k = (await c.query("SELECT c.codigo, c.vence, o.titulo, o.descripcion FROM caza_capturas c JOIN caza_ofertas o ON o.id = c.oferta_id WHERE c.cliente_id = $1 AND o.juego = 'TIRO' AND o.sucursal_id = $2 AND o.noche = $3", [cli.id, p.sucursal_id, p.noche])).rows[0]; return { gano: true, codigo: k.codigo, vence: k.vence, premio: k.titulo, condiciones: k.descripcion, local: nomLocal(p.local) };
      }
      const datos = typeof p.vuelos === 'string' ? JSON.parse(p.vuelos) : p.vuelos, t = pega(datos, body.tiros, Number(f.tiros)), seg = Number(p.seg), gano = t != null && seg <= LIMITE && seg >= t + datos.vuela - 0.5; // no puede haberle pegado antes de que pase
      await c.query('UPDATE tiro_partidas SET terminada_en = now(), gano = $2 WHERE id = $1', [p.id, gano]); if (!gano) return { gano: false };
      const pts = (await lugares())[p.sucursal_id] || { lat: -34.5869, lng: -60.9466 };
      const mismo = async () => (await c.query("SELECT id, titulo, descripcion FROM caza_ofertas WHERE juego = 'TIRO' AND sucursal_id = $1 AND noche = $2 AND titulo = $3 AND COALESCE(descripcion, '') = COALESCE($4, '')", [p.sucursal_id, p.noche, f.premio, f.condiciones])).rows[0];
      if (!(await mismo())) await c.query(`INSERT INTO caza_ofertas (sucursal_id, titulo, descuento, descripcion, lat, lng, radio_m, desde, hasta, rareza, coins, dias_uso, activa, borrada, juego, noche) VALUES ($1,$2,'GRATIS',$3,$4,$5,60,now(),now(),'LEGENDARIA',0,$6,FALSE,TRUE,'TIRO',$7)`, [p.sucursal_id, f.premio, f.condiciones, pts.lat, pts.lng, f.dias_uso, p.noche]);
      const o = await mismo();
      let codigo; do { codigo = cod(6); } while ((await c.query('SELECT 1 FROM caza_capturas WHERE codigo = $1 UNION ALL SELECT 1 FROM coins_cupones WHERE codigo = $1', [codigo])).rows.length);
      const vence = new Date(Date.now() + Number(f.dias_uso) * 86400e3); await c.query('INSERT INTO caza_capturas (oferta_id, cliente_id, codigo, vence) VALUES ($1,$2,$3,$4)', [o.id, cli.id, codigo, vence.toISOString()]);
      const g = Number((await c.query('SELECT count(*) AS c FROM tiro_partidas WHERE sucursal_id = $1 AND noche = $2 AND gano', [p.sucursal_id, p.noche])).rows[0].c); aviso = { local: nomLocal(p.local), premio: o.titulo, quedan: Math.max(0, Number(f.por_noche) - g), id: p.id };
      return { gano: true, codigo, vence, premio: o.titulo, condiciones: o.descripcion, local: nomLocal(p.local) };
    });
    if (aviso) (async () => { const { rows } = await query("SELECT id FROM usuarios WHERE activo AND rol = 'ADMIN'"); if (rows.length) await push.enviarAUsuarios(rows.map((u) => Number(u.id)), { title: `${cli.nombre} le pegó al trago`, body: `Ganó ${aviso.premio} en ${aviso.local}. ${aviso.quedan ? `Quedan ${aviso.quedan} esta noche.` : 'Era el último de esta noche.'}`.slice(0, 180), url: '/#/coins?tab=ofertas&ver=cazadas', tag: `tiro-${aviso.id}` }); })().catch((e) => console.warn('Aviso de tiro:', e.message));
    return r;
  }, { auth: false });

  // ---------- gestión ----------
  route('GET', '/api/tiro/config', async ({ user, req }) => {
    permitir(user, 'coins'); const pts = await lugares(), { rows } = await query(`${CFG} ORDER BY s.id`);
    return { qr: qr.svg(`${baseUrl(req)}/tiro`, { color: '#141414' }), locales: rows.filter((x) => !user.sucursales || user.sucursales.includes(Number(x.sucursal_id))).map((x) => ({ id: Number(x.sucursal_id), local: nomLocal(x.nombre), ubicado: !!pts[x.sucursal_id], activo: x.activo === true || x.activo === 't', premio: x.premio, condiciones: x.condiciones, por_noche: Number(x.por_noche), intentos: Number(x.intentos), tiros: Number(x.tiros), dificultad: Number(x.dificultad), dias_uso: Number(x.dias_uso), jugadas: Number(x.jugadas), ganados: Number(x.ganados) })) };
  });
  route('PUT', '/api/tiro/config/:id', async ({ user, params, body }) => {
    permitir(user, 'coinsConfig'); const suc = toInt(params.id); if (user.sucursales && !user.sucursales.includes(suc)) fail(403, 'No tenés acceso a ese local');
    const ent = (v, a, b, t) => { const x = Number(v); if (!Number.isInteger(x) || x < a || x > b) fail(400, `${t}: poné un número entre ${a} y ${b}`); return x; };
    const premio = str(body.premio, 60); if (!premio) fail(400, 'Poné qué se gana'); if (body.activo === true && !(await lugares())[suc]) fail(409, 'Primero marcá dónde está el local en el mapa');
    await query(`INSERT INTO tiro_config (sucursal_id, activo, premio, condiciones, por_noche, intentos, tiros, dificultad, dias_uso) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (sucursal_id) DO UPDATE SET activo=EXCLUDED.activo, premio=EXCLUDED.premio, condiciones=EXCLUDED.condiciones, por_noche=EXCLUDED.por_noche, intentos=EXCLUDED.intentos, tiros=EXCLUDED.tiros, dificultad=EXCLUDED.dificultad, dias_uso=EXCLUDED.dias_uso`,
    [suc, body.activo === true, premio.toUpperCase(), str(body.condiciones, 200), ent(body.por_noche, 1, 200, 'Tragos por noche'), ent(body.intentos, 1, 10, 'Partidas por persona'), ent(body.tiros, 1, 12, 'Corchazos'), ent(body.dificultad, 1, 3, 'Dificultad'), ent(body.dias_uso, 1, 60, 'Días para usarlo')]);
    return { ok: true };
  });
  // «Probar»: el equipo juega con su sesión, desde cualquier lado y sin gastar premios
  route('POST', '/api/tiro/prueba', async ({ user, body }) => { permitir(user, 'coins'); const { rows } = await query(`${CFG} AND s.id = $1`, [toInt(body.local) || 1]), x = rows[0]; if (!x) fail(404, 'No existe ese local'); return { ...armar(Number(x.dificultad)), id: 0, tiros: Number(x.tiros), premio: x.premio, local: nomLocal(x.nombre) }; });
};
Object.assign(module.exports, { lugar, armar, pega });
