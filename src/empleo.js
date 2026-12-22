// Trabajá con nosotros: página pública /trabaja donde la gente se postula y sube su CV;
// los que tienen el permiso "postulaciones" las ven, califican y manejan las búsquedas desde la app.
const crypto = require('crypto');
const push = require('./push');

const ESTADOS = ['NUEVA', 'VISTA', 'ENTREVISTA', 'CONTRATADA', 'DESCARTADA'];
const DIAS = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'];
const TURNOS = ['manana', 'tarde', 'noche'];
const VIDEO_MB = 10; // en base64 entra en el límite de 15 MB por pedido
const CV_MIME = /^(application\/pdf|image\/(jpeg|png|webp)|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/;
const iso = (v) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const js = (v, d) => { if (v == null) return d; if (typeof v === 'string') { try { return JSON.parse(v); } catch (_) { return d; } } return v; };

module.exports = function registrarEmpleo({ route, query, fail, permitir, toInt, fechaOk, str }) {
  const intentos = new Map();
  const limitar = (clave, max, ms) => { const t = Date.now(); const h = (intentos.get(clave) || []).filter((x) => t - x < ms); if (h.length >= max) fail(429, 'Demasiados envíos. Probá de nuevo en un rato.'); h.push(t); intentos.set(clave, h); };
  const ipDe = (req) => String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim().slice(0, 60);
  async function cfg() {
    const { rows } = await query("SELECT clave, valor FROM app_config WHERE clave IN ('empleo_activo', 'empleo_texto')");
    const m = Object.fromEntries(rows.map((r) => [r.clave, r.valor]));
    return { activo: m.empleo_activo !== '0', texto: m.empleo_texto || '' };
  }
  const archivo = (dataUrl, re, maxMB, nombre) => {
    const m = /^data:([\w/+.-]+);base64,(.+)$/.exec(String(dataUrl || ''));
    if (!m) fail(400, `${nombre}: archivo inválido`);
    if (!re.test(m[1])) fail(400, `${nombre}: formato no permitido`);
    if (m[2].length * 0.75 > maxMB * 1024 * 1024) fail(413, `${nombre}: pesa más de ${maxMB} MB`);
    return { mime: m[1], b64: m[2] };
  };

  // ----- Público -----
  route('GET', '/api/empleo/info', async () => {
    const c = await cfg();
    const { rows: ps } = await query('SELECT p.id, p.nombre, p.descripcion, p.sucursal_id, s.nombre AS local FROM empleo_puestos p LEFT JOIN sucursales s ON s.id = p.sucursal_id WHERE p.activo ORDER BY p.orden, p.nombre');
    const { rows: ss } = await query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY id');
    return { activo: c.activo, texto: c.texto, puestos: ps.map((p) => ({ id: Number(p.id), nombre: p.nombre, descripcion: p.descripcion, sucursal_id: p.sucursal_id == null ? null : Number(p.sucursal_id), local: p.local })), locales: ss.map((s) => ({ id: Number(s.id), nombre: s.nombre })) };
  }, { auth: false });

  route('POST', '/api/empleo/postular', async ({ req, body }) => {
    if (body.web) return { ok: true }; // trampa para robots
    const c = await cfg(); if (!c.activo) fail(409, 'Por ahora no estamos recibiendo postulaciones');
    limitar('emp:' + ipDe(req), 5, 3600e3);
    const nombre = str(body.nombre, 80), apellido = str(body.apellido, 80);
    if (!nombre || !apellido) fail(400, 'Completá nombre y apellido');
    const cel = String(body.celular || '').replace(/[^\d+]/g, '').slice(0, 20); if (cel.replace(/\D/g, '').length < 8) fail(400, 'Poné un celular válido (con código de área)');
    const email = str(body.email, 120); if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'El email no parece válido');
    const dni = String(body.dni || '').replace(/\D/g, '').slice(0, 9) || null;
    const nac = body.nacimiento ? fechaOk(body.nacimiento) : null;
    if (nac) { const edad = (Date.now() - Date.parse(nac)) / (365.25 * 864e5); if (edad < 16 || edad > 90) fail(400, 'Revisá la fecha de nacimiento'); }
    if (!body.acepta) fail(400, 'Tenés que aceptar que guardemos tus datos para la búsqueda');
    if (!body.cv) fail(400, 'Adjuntá tu CV');
    const cv = archivo(body.cv, CV_MIME, 8, 'CV');
    const foto = body.foto ? archivo(body.foto, /^image\/(jpeg|png|webp)$/, 4, 'Foto') : null;
    const { rows: pv } = await query('SELECT id, nombre FROM empleo_puestos WHERE activo');
    const puestos = (Array.isArray(body.puestos) ? body.puestos : []).map(toInt).filter((id) => pv.some((p) => Number(p.id) === id)).map((id) => pv.find((p) => Number(p.id) === id).nombre);
    const { rows: ls } = await query('SELECT id FROM sucursales WHERE activo');
    const locales = (Array.isArray(body.locales) ? body.locales : []).map(toInt).filter((id) => ls.some((l) => Number(l.id) === id));
    const disp = {}; const d0 = body.disponibilidad || {};
    for (const d of DIAS) if (Array.isArray(d0[d])) { const t = d0[d].filter((x) => TURNOS.includes(x)); if (t.length) disp[d] = t; }
    // si la misma persona se vuelve a postular en 30 días, se actualiza la postulación anterior
    const { rows: prev } = await query("SELECT id FROM postulaciones WHERE regexp_replace(celular, '\\D', '', 'g') = $1 AND creado_en > now() - interval '30 days' ORDER BY id DESC LIMIT 1", [cel.replace(/\D/g, '')]);
    const vals = [nombre, apellido, dni, nac, cel, email, str(body.localidad, 80), str(body.instagram, 60), JSON.stringify(locales), JSON.stringify(puestos), JSON.stringify(disp),
      String(body.experiencia || '').trim().slice(0, 3000) || null, String(body.mensaje || '').trim().slice(0, 2000) || null, str(body.cv_nombre, 160) || 'CV', cv.mime, cv.b64, foto ? foto.mime : null, foto ? foto.b64 : null, ipDe(req)];
    let id;
    if (prev.length) {
      await query(`UPDATE postulaciones SET nombre=$1, apellido=$2, dni=$3, nacimiento=$4, celular=$5, email=$6, localidad=$7, instagram=$8, locales=$9, puestos=$10, disponibilidad=$11, experiencia=$12, mensaje=$13,
        cv_nombre=$14, cv_mime=$15, cv=decode($16, 'base64'), foto_mime=COALESCE($17, foto_mime), foto=COALESCE(decode($18, 'base64'), foto), ip=$19, estado = CASE WHEN estado = 'DESCARTADA' THEN estado ELSE 'NUEVA' END, resumen_ia = NULL, actualizado_en = now() WHERE id = $20`, [...vals, prev[0].id]);
      id = Number(prev[0].id);
    } else {
      const { rows } = await query(`INSERT INTO postulaciones (nombre, apellido, dni, nacimiento, celular, email, localidad, instagram, locales, puestos, disponibilidad, experiencia, mensaje, cv_nombre, cv_mime, cv, foto_mime, foto, ip)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,decode($16, 'base64'),$17,decode($18, 'base64'),$19) RETURNING id`, vals);
      id = Number(rows[0].id);
    }
    const { rows: us } = await query("SELECT u.id FROM usuarios u LEFT JOIN roles r ON r.codigo = u.rol WHERE u.activo AND (u.rol = 'ADMIN' OR (',' || coalesce(r.permisos,'') || ',') LIKE '%,postulaciones,%')").catch(() => ({ rows: [] }));
    push.enviarAUsuarios(us.map((u) => Number(u.id)), { title: '🧑‍🍳 Nueva postulación', body: `${nombre} ${apellido}${puestos.length ? ' · ' + puestos.join(', ') : ''}`, url: `/#/postulaciones?id=${id}`, tag: 'postulacion' }).catch(() => {});
    const video_token = crypto.randomBytes(16).toString('hex');
    await query('UPDATE postulaciones SET video_token = $2 WHERE id = $1', [id, video_token]);
    return { ok: true, id, video_token };
  }, { auth: false });

  // El video va en un segundo envío (pesa más que el resto): sólo con el token que devolvió la postulación
  route('POST', '/api/empleo/video', async ({ req, body }) => {
    limitar('empv:' + ipDe(req), 8, 3600e3);
    const id = toInt(body.id), token = String(body.token || '');
    if (!id || token.length !== 32) fail(400, 'Datos inválidos');
    const m = /^data:(video\/[\w.+-]+)[^,]*?;base64,(.+)$/.exec(String(body.video || ''));
    if (!m) fail(400, 'El video no es válido');
    if (m[2].length * 0.75 > VIDEO_MB * 1024 * 1024) fail(413, `El video pesa más de ${VIDEO_MB} MB: grabalo desde esta página o acortalo`);
    const seg = Math.max(1, Math.min(600, Math.round(Number(body.segundos) || 0))) || null;
    const { rows } = await query("UPDATE postulaciones SET video_mime = $3, video = decode($4, 'base64'), video_seg = $5, video_token = NULL, actualizado_en = now() WHERE id = $1 AND video_token = $2 RETURNING id", [id, token, m[1].slice(0, 60), m[2], seg]);
    if (!rows.length) fail(403, 'Este video ya se subió o el enlace venció');
    return { ok: true };
  }, { auth: false });

  // ----- App -----
  // mismo puntaje que ve el postulante en /trabaja (0 a 100, 20 puntos = 1 estrella)
  const completitud = (r) => {
    const disp = js(r.disponibilidad, {}), nDisp = Object.values(disp).reduce((a, t) => a + (Array.isArray(t) ? t.length : 0), 0), exp = String(r.experiencia || '').trim().length;
    return Math.round(10 + (r.cv_mime ? 12 : 0) + (r.video_mime ? 15 : 0) + (exp >= 120 ? 15 : exp >= 25 ? 7.5 : 0) + (js(r.puestos, []).length ? 10 : 0) + (nDisp >= 6 ? 10 : nDisp ? 5 : 0)
      + (r.foto_mime ? 5 : 0) + (r.email ? 5 : 0) + (r.nacimiento ? 5 : 0) + (String(r.dni || '').length >= 7 ? 4 : 0) + (r.localidad ? 4 : 0) + (String(r.mensaje || '').trim().length >= 15 ? 3 : 0) + (String(r.instagram || '').length >= 3 ? 2 : 0));
  };
  const salida = (r) => ({ completitud: completitud(r), id: Number(r.id), nombre: r.nombre, apellido: r.apellido, dni: r.dni, nacimiento: iso(r.nacimiento), edad: r.nacimiento ? Math.floor((Date.now() - Date.parse(iso(r.nacimiento))) / (365.25 * 864e5)) : null,
    celular: r.celular, email: r.email, localidad: r.localidad, instagram: r.instagram, locales: js(r.locales, []), puestos: js(r.puestos, []), disponibilidad: js(r.disponibilidad, {}),
    experiencia: r.experiencia, mensaje: r.mensaje, cv_nombre: r.cv_nombre, cv_mime: r.cv_mime, tiene_foto: !!r.foto_mime, tiene_video: !!r.video_mime, video_seg: r.video_seg == null ? null : Number(r.video_seg), estado: r.estado, estrellas: r.estrellas == null ? null : Number(r.estrellas),
    notas: r.notas, resumen_ia: r.resumen_ia, creado_en: r.creado_en, actualizado_en: r.actualizado_en });
  const COLS = 'id, nombre, apellido, dni, nacimiento, celular, email, localidad, instagram, locales, puestos, disponibilidad, experiencia, mensaje, cv_nombre, cv_mime, foto_mime, video_mime, video_seg, estado, estrellas, notas, resumen_ia, creado_en, actualizado_en';
  route('GET', '/api/postulaciones', async ({ user }) => {
    permitir(user, 'postulaciones');
    const { rows } = await query(`SELECT ${COLS} FROM postulaciones ORDER BY creado_en DESC LIMIT 1000`);
    const { rows: ps } = await query('SELECT p.*, s.nombre AS local, (SELECT count(*) FROM postulaciones x WHERE x.puestos ? p.nombre)::int AS n FROM empleo_puestos p LEFT JOIN sucursales s ON s.id = p.sucursal_id ORDER BY p.activo DESC, p.orden, p.nombre');
    const { rows: ss } = await query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY id');
    return { postulaciones: rows.map(salida), puestos: ps.map((p) => ({ id: Number(p.id), nombre: p.nombre, descripcion: p.descripcion, sucursal_id: p.sucursal_id == null ? null : Number(p.sucursal_id), local: p.local, activo: p.activo === true || p.activo === 't', n: Number(p.n) })),
      sucursales: ss.map((s) => ({ id: Number(s.id), nombre: s.nombre })), config: await cfg(), clave_claude: !!process.env.ANTHROPIC_API_KEY };
  });
  route('GET', '/api/postulaciones/:id/archivo', async ({ user, params, url }) => {
    permitir(user, 'postulaciones');
    const que = url.searchParams.get('que');
    const sel = que === 'foto' ? "foto_mime AS mime, 'foto' AS nombre, encode(foto, 'base64') AS b64" : que === 'video' ? "video_mime AS mime, 'video' AS nombre, encode(video, 'base64') AS b64" : "cv_mime AS mime, cv_nombre AS nombre, encode(cv, 'base64') AS b64";
    const { rows } = await query(`SELECT ${sel} FROM postulaciones WHERE id = $1`, [toInt(params.id)]);
    if (!rows[0] || !rows[0].b64) fail(404, 'No hay archivo');
    await query("UPDATE postulaciones SET estado = 'VISTA', visto_por = $2 WHERE id = $1 AND estado = 'NUEVA'", [toInt(params.id), user.id]);
    return { mime: rows[0].mime, nombre: rows[0].nombre, archivo: `data:${rows[0].mime};base64,${String(rows[0].b64).replace(/\s/g, '')}` };
  });
  route('PUT', '/api/postulaciones/:id', async ({ user, params, body }) => {
    permitir(user, 'postulaciones');
    const set = [], v = [toInt(params.id)];
    if (body.estado !== undefined) { if (!ESTADOS.includes(body.estado)) fail(400, 'Estado inválido'); v.push(body.estado); set.push(`estado = $${v.length}`); }
    if (body.estrellas !== undefined) { const e = body.estrellas == null ? null : toInt(body.estrellas); if (e != null && !(e >= 1 && e <= 5)) fail(400, 'Calificación inválida'); v.push(e); set.push(`estrellas = $${v.length}`); }
    if (body.notas !== undefined) { v.push(String(body.notas || '').slice(0, 4000) || null); set.push(`notas = $${v.length}`); }
    if (!set.length) fail(400, 'Nada para cambiar');
    v.push(user.id); set.push(`visto_por = $${v.length}`);
    const { rows } = await query(`UPDATE postulaciones SET ${set.join(', ')}, actualizado_en = now() WHERE id = $1 RETURNING id`, v);
    if (!rows[0]) fail(404, 'Postulación inexistente');
    return { ok: true };
  });
  route('DELETE', '/api/postulaciones/:id', async ({ user, params }) => { permitir(user, 'postulaciones'); await query('DELETE FROM postulaciones WHERE id = $1', [toInt(params.id)]); return { ok: true }; });

  // Resumen del CV con Claude (PDF o foto)
  route('POST', '/api/postulaciones/:id/resumir', async ({ user, params }) => {
    permitir(user, 'postulaciones');
    if (!process.env.ANTHROPIC_API_KEY) fail(503, 'Falta la clave de Claude en Integraciones y claves');
    const { rows } = await query("SELECT puestos, experiencia, cv_mime, encode(cv, 'base64') AS b64 FROM postulaciones WHERE id = $1", [toInt(params.id)]);
    const p = rows[0]; if (!p) fail(404, 'Postulación inexistente');
    const b64 = String(p.b64 || '').replace(/\s/g, '');
    let adjunto = null;
    if (p.cv_mime === 'application/pdf') adjunto = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } };
    else if (/^image\//.test(p.cv_mime || '')) adjunto = { type: 'image', source: { type: 'base64', media_type: p.cv_mime, data: b64 } };
    else fail(400, 'El resumen automático funciona con CV en PDF o foto (no Word)');
    const r = await fetch(process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1/messages', { method: 'POST', signal: AbortSignal.timeout(90000),
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: process.env.EMPLEO_MODEL || 'claude-sonnet-5-5', max_tokens: 700, messages: [{ role: 'user', content: [adjunto,
        { type: 'text', text: `Es el CV de alguien que se postula para trabajar en un bar/restaurante de Junín (Argentina)${js(p.puestos, []).length ? ` como ${js(p.puestos, []).join(', ')}` : ''}. Escribí en castellano rioplatense un resumen para el dueño, de 4 a 6 viñetas cortas con guion: experiencia en gastronomía (dónde, cuánto tiempo, qué hacía), otra experiencia relevante, estudios, disponibilidad o datos útiles, y una línea final "Para la entrevista:" con 1 o 2 cosas para preguntar. No inventes nada que no esté en el CV.` }] }] }) });
    const j = await r.json().catch(() => null);
    if (!r.ok) fail(502, `No se pudo resumir el CV (HTTP ${r.status}${j && j.error ? ': ' + j.error.message : ''})`);
    const txt = ((j && j.content) || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
    await query('UPDATE postulaciones SET resumen_ia = $2 WHERE id = $1', [toInt(params.id), txt.slice(0, 3000)]);
    return { resumen: txt };
  });

  // Búsquedas abiertas y configuración de la página
  route('POST', '/api/empleo/puestos', async ({ user, body }) => {
    permitir(user, 'postulaciones');
    const nombre = str(body.nombre, 60); if (!nombre) fail(400, 'Poné el nombre del puesto');
    const vals = [nombre, str(body.descripcion, 400), toInt(body.sucursal_id) || null, body.activo !== false, toInt(body.orden) || 100];
    if (body.id) { await query('UPDATE empleo_puestos SET nombre=$1, descripcion=$2, sucursal_id=$3, activo=$4, orden=$5 WHERE id=$6', [...vals, toInt(body.id)]); return { id: toInt(body.id) }; }
    const { rows } = await query('INSERT INTO empleo_puestos (nombre, descripcion, sucursal_id, activo, orden) VALUES ($1,$2,$3,$4,$5) RETURNING id', vals);
    return { id: Number(rows[0].id) };
  });
  route('DELETE', '/api/empleo/puestos/:id', async ({ user, params }) => { permitir(user, 'postulaciones'); await query('DELETE FROM empleo_puestos WHERE id = $1', [toInt(params.id)]); return { ok: true }; });
  route('PUT', '/api/empleo/config', async ({ user, body }) => {
    permitir(user, 'postulaciones');
    await query("INSERT INTO app_config (clave, valor) VALUES ('empleo_activo', $1), ('empleo_texto', $2) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()",
      [body.activo === false ? '0' : '1', String(body.texto || '').slice(0, 1500)]);
    return { ok: true };
  });
};
