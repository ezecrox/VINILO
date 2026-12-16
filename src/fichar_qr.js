// Fichar entrada y salida con un QR del local.
// - Pantalla de fichaje (/fichar-qr?k=...): una tablet o PC del local muestra un QR que cambia cada 30 segundos.
//   El empleado lo escanea con su celular (logueado en la app) y queda registrada la fichada. Una foto del QR
//   no sirve después, porque vence enseguida.
// - QR impreso (fijo): para pegar en la pared. Si el local tiene cargada su ubicación, exige que el celular esté
//   cerca (GPS); sin ubicación cargada funciona igual (la configuración lo avisa).
// Las fichadas van a la misma tabla que el reloj CrossChex ("fichadas", por legajo), así que las horas se calculan igual.
const crypto = require('crypto');
const qr = require('./qr');
const { calcularJornadas } = require('./crosschex');

const VENTANA = 30; // segundos de vida de cada QR de la pantalla
const TZ = 'America/Argentina/Buenos_Aires';
const CORTE = () => Math.min(Math.max(Number(process.env.CROSSCHEX_CORTE_HORA ?? 6), 0), 12);
const firma = (secreto, s, t) => crypto.createHmac('sha256', secreto).update(`${s}.${t}`).digest('base64url').slice(0, 16);
const iguales = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const distanciaM = (a, b, c, d) => { const R = 6371000, r = (x) => (x * Math.PI) / 180; const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const hhmm = (d) => new Date(d).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ });

module.exports = function registrarFicharQR({ route, query, fail, permitir, toInt, str }) {
  const origen = (req) => `${String(req.headers['x-forwarded-proto'] || 'https').split(',')[0]}://${req.headers['x-forwarded-host'] || req.headers.host}`;

  // configuración de cada local (se crea sola la primera vez)
  async function local(suc) {
    let { rows } = await query(`SELECT f.*, s.nombre FROM fichar_locales f JOIN sucursales s ON s.id = f.sucursal_id WHERE f.sucursal_id = $1`, [suc]);
    if (!rows[0]) {
      const { rows: s } = await query('SELECT id FROM sucursales WHERE id = $1 AND activo', [suc]); if (!s[0]) fail(404, 'No existe ese local');
      await query(`INSERT INTO fichar_locales (sucursal_id, clave_pantalla, secreto) VALUES ($1, $2, $3) ON CONFLICT (sucursal_id) DO NOTHING`,
        [suc, crypto.randomBytes(18).toString('base64url'), crypto.randomBytes(32).toString('hex')]);
      ({ rows } = await query(`SELECT f.*, s.nombre FROM fichar_locales f JOIN sucursales s ON s.id = f.sucursal_id WHERE f.sucursal_id = $1`, [suc]));
    }
    const r = rows[0];
    return { ...r, sucursal_id: Number(r.sucursal_id), lat: r.lat == null ? null : Number(r.lat), lng: r.lng == null ? null : Number(r.lng), radio_m: Number(r.radio_m) || 150,
      exigir_ubicacion: r.exigir_ubicacion === true || r.exigir_ubicacion === 't', activo: r.activo !== false && r.activo !== 'f' };
  }
  const linkPantalla = (req, L) => `${origen(req)}/fichar-qr?k=${L.clave_pantalla}`;
  const linkFijo = (req, L) => `${origen(req)}/#/fichar?s=${L.sucursal_id}&t=F&h=${firma(L.secreto, L.sucursal_id, 'F')}`;

  // ---------- Configuración (Horas del personal) ----------
  route('GET', '/api/fichar/config', async ({ user, req }) => {
    permitir(user, 'verHoras');
    const { rows: s } = await query('SELECT id FROM sucursales WHERE activo ORDER BY id');
    const out = [];
    for (const x of s) {
      const L = await local(Number(x.id));
      const { rows: hoy } = await query(`SELECT count(*)::int AS n FROM fichadas WHERE device_sn = $1 AND checktime > now() - interval '24 hours'`, [`QR-${L.sucursal_id}`]);
      out.push({ sucursal_id: L.sucursal_id, nombre: L.nombre, activo: L.activo, lat: L.lat, lng: L.lng, radio_m: L.radio_m, exigir_ubicacion: L.exigir_ubicacion,
        pantalla: linkPantalla(req, L), fijo: linkFijo(req, L), fichadas_24h: Number(hoy[0].n) });
    }
    const { rows: sin } = await query("SELECT count(*)::int AS n FROM usuarios WHERE activo AND rol <> 'PROVEEDOR' AND (legajo IS NULL OR legajo = '')");
    return { locales: out, sin_legajo: Number(sin[0].n) };
  });
  route('PUT', '/api/fichar/config/:suc', async ({ user, params, body }) => {
    permitir(user, 'verHoras');
    const L = await local(toInt(params.suc));
    const num = (v, min, max) => (v === null || v === '' || v === undefined ? null : Math.min(Math.max(Number(v), min), max));
    const lat = body.lat !== undefined ? num(body.lat, -90, 90) : L.lat, lng = body.lng !== undefined ? num(body.lng, -180, 180) : L.lng;
    await query(`UPDATE fichar_locales SET lat = $2, lng = $3, radio_m = $4, exigir_ubicacion = $5, activo = $6,
        secreto = CASE WHEN $7 THEN $8 ELSE secreto END, clave_pantalla = CASE WHEN $7 THEN $9 ELSE clave_pantalla END WHERE sucursal_id = $1`,
    [L.sucursal_id, lat, lng, Math.round(num(body.radio_m ?? L.radio_m, 30, 2000)), body.exigir_ubicacion !== undefined ? !!body.exigir_ubicacion : L.exigir_ubicacion,
      body.activo !== undefined ? !!body.activo : L.activo, !!body.regenerar, crypto.randomBytes(32).toString('hex'), crypto.randomBytes(18).toString('base64url')]);
    return { ok: true };
  });
  route('GET', '/api/fichar/qr.svg', async ({ user, url }) => {
    permitir(user, 'verHoras');
    const t = String(url.searchParams.get('t') || '').slice(0, 600); if (!t) fail(400, 'Falta el texto');
    return { __raw: { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=300' }, body: qr.svg(t) } };
  });

  // ---------- Pantalla de fichaje (sin login, con la clave del local) ----------
  route('GET', '/api/fichar/pantalla', async ({ req, url }) => {
    const k = String(url.searchParams.get('k') || '').slice(0, 60);
    const { rows } = await query('SELECT sucursal_id FROM fichar_locales WHERE clave_pantalla = $1', [k]);
    if (!rows[0]) fail(404, 'Esta pantalla de fichaje ya no es válida: pedí el link nuevo en Horas del personal');
    const L = await local(Number(rows[0].sucursal_id));
    if (!L.activo) fail(409, 'El fichaje con QR está apagado para este local');
    const t = Math.floor(Date.now() / 1000 / VENTANA);
    const link = `${origen(req)}/#/fichar?s=${L.sucursal_id}&t=${t}&h=${firma(L.secreto, L.sucursal_id, t)}`;
    const { rows: ult } = await query(`SELECT nombre, checktime FROM fichadas WHERE device_sn = $1 AND checktime > now() - interval '12 hours' ORDER BY checktime DESC LIMIT 6`, [`QR-${L.sucursal_id}`]);
    return { local: L.nombre, svg: qr.svg(link, { borde: 2 }), vence_en: (t + 1) * VENTANA * 1000 - Date.now(), ventana: VENTANA,
      ultimas: ult.map((f) => ({ nombre: String(f.nombre || '').split(' ')[0], hora: hhmm(f.checktime) })) };
  }, { auth: false });

  // ---------- Fichar (el empleado escaneó el QR) ----------
  route('POST', '/api/fichar', async ({ user, body }) => {
    if (user.rol === 'PROVEEDOR' || user.permisos.includes('portalProveedor')) fail(403, 'Los proveedores no fichan');
    if (user.ver_como) fail(403, 'Estás viendo la app como otro usuario: no se puede fichar');
    const s = toInt(body.s); const L = await local(s);
    if (!L.activo) fail(409, 'El fichaje con QR está apagado para este local');
    const t = String(body.t || ''), h = String(body.h || '');
    const fijo = t === 'F';
    if (fijo) { if (!iguales(h, firma(L.secreto, s, 'F'))) fail(400, 'Este QR ya no es válido. Pedí el nuevo en el local.'); }
    else {
      const ahora = Math.floor(Date.now() / 1000 / VENTANA), n = Number(t);
      if (!Number.isInteger(n) || n > ahora || ahora - n > 2 || !iguales(h, firma(L.secreto, s, n))) fail(400, 'El QR venció: escaneá el que está en la pantalla ahora.');
    }
    // ubicación: obligatoria con el QR impreso (si el local tiene la ubicación cargada) o si el local la exige
    let distancia = null;
    if (L.lat != null && L.lng != null && (fijo || L.exigir_ubicacion)) {
      const la = Number(body.lat), ln = Number(body.lng), prec = Math.min(Math.max(Number(body.precision) || 0, 0), 500);
      if (!Number.isFinite(la) || !Number.isFinite(ln)) fail(400, 'Para fichar con este QR tenés que permitir la ubicación del celular.');
      distancia = Math.round(distanciaM(la, ln, L.lat, L.lng));
      if (distancia - prec > L.radio_m) fail(403, `Estás a ${distancia >= 1000 ? (distancia / 1000).toFixed(1) + ' km' : distancia + ' m'} de ${String(L.nombre).replace(/^VINILO\s+GALP[OÓ]N$/i, 'El Galpón').replace(/^VINILO BAR$/i, 'Vinilo Bar')}: tenés que fichar en el local.`);
    }
    // legajo: si no tiene, se le asigna uno de la app (A + id) para que sus horas se calculen como las del reloj
    let { rows: u } = await query('SELECT legajo, nombre FROM usuarios WHERE id = $1', [user.id]);
    let legajo = u[0] && u[0].legajo, nuevoLegajo = false;
    if (!legajo) { legajo = `A${user.id}`; await query("UPDATE usuarios SET legajo = $2 WHERE id = $1 AND (legajo IS NULL OR legajo = '')", [user.id, legajo]); nuevoLegajo = true; }
    // doble escaneo (menos de 2 minutos): no se registra de nuevo
    const { rows: prev } = await query('SELECT checktime FROM fichadas WHERE workno = $1 AND checktime > now() - interval \'2 minutes\' ORDER BY checktime DESC LIMIT 1', [legajo]);
    let registrada = false;
    if (!prev[0]) {
      await query(`INSERT INTO fichadas (workno, nombre, checktime, checktype, device_sn, device_name) VALUES ($1, $2, now(), NULL, $3, $4) ON CONFLICT DO NOTHING`,
        [legajo, u[0].nombre, `QR-${s}`, `QR ${L.nombre}${distancia != null ? ` (${distancia} m)` : ''}`]);
      registrada = true;
    }
    // jornada actual: entrada o salida y lo trabajado
    const corte = CORTE();
    const { rows: fs } = await query(`SELECT workno, nombre, checktime, device_name FROM fichadas WHERE workno = $1 AND checktime > now() - interval '36 hours' ORDER BY checktime`, [legajo]);
    const emp = calcularJornadas(fs)[0];
    const dia = emp ? emp.dias[emp.dias.length - 1] : null;
    const marcas = dia ? dia.marcas.length : 1;
    const tipo = marcas % 2 === 1 ? 'ENTRADA' : 'SALIDA';
    return { ok: true, registrada, tipo, hora: hhmm(prev[0] ? prev[0].checktime : new Date()), local: L.nombre, nuevo_legajo: nuevoLegajo ? legajo : null,
      jornada: dia ? { fecha: dia.fecha, marcas: dia.marcas, minutos: dia.minutos, tramos: dia.tramos } : null, distancia, corte };
  });
};
