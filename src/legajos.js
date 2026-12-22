// Legajo del personal: cada empleado completa sus datos personales y sube sus documentos desde "Mi legajo";
// quien tiene el permiso "legajos" ve y edita los de todos (también los datos laborales) y les pide que completen.
const push = require('./push');

// Campos que completa el empleado (y los obligatorios para que el legajo esté "completo")
const PERSONALES = ['apellido', 'nombres', 'dni', 'cuil', 'nacimiento', 'nacionalidad', 'estado_civil', 'domicilio', 'localidad', 'telefono', 'email',
  'emergencia_nombre', 'emergencia_vinculo', 'emergencia_tel', 'obra_social', 'afiliado', 'salud_notas', 'cbu_alias', 'banco', 'estudios',
  'talle_remera', 'talle_pantalon', 'calzado', 'manipulador_vence', 'hijos'];
const LABORALES = ['ingreso', 'puesto', 'sucursal_id', 'contratacion', 'categoria', 'egreso', 'egreso_motivo', 'notas_rrhh'];
const OBLIGATORIOS = ['apellido', 'nombres', 'dni', 'cuil', 'nacimiento', 'domicilio', 'localidad', 'telefono', 'emergencia_nombre', 'emergencia_tel', 'cbu_alias'];
const DOCS_OBLIG = ['DNI_FRENTE', 'DNI_DORSO'];
const FECHAS = new Set(['nacimiento', 'manipulador_vence', 'ingreso', 'egreso']);
const LARGO = { apellido: 80, nombres: 80, dni: 15, cuil: 15, nacionalidad: 40, estado_civil: 20, domicilio: 160, localidad: 80, telefono: 30, email: 120, emergencia_nombre: 100, emergencia_vinculo: 40, emergencia_tel: 30,
  obra_social: 80, afiliado: 40, salud_notas: 300, cbu_alias: 60, banco: 60, estudios: 60, talle_remera: 10, talle_pantalon: 10, calzado: 10, puesto: 60, contratacion: 20, categoria: 60, egreso_motivo: 120, notas_rrhh: 4000 };
const TIPOS_DOC = { DNI_FRENTE: 'DNI (frente)', DNI_DORSO: 'DNI (dorso)', CUIL: 'Constancia de CUIL', MANIPULADOR: 'Carnet de manipulador', CV: 'Currículum', CERTIFICADO: 'Certificado médico', CONTRATO: 'Contrato / alta', OTRO: 'Otro' };
const iso = (v) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

module.exports = function registrarLegajos({ route, query, fail, permitir, toInt, fechaOk }) {
  const puedeGestionar = (u) => u && (u.rol === 'ADMIN' || (u.permisos || []).includes('legajos'));

  function limpiar(campo, v) {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    if (FECHAS.has(campo)) { const f = fechaOk(v); if (!f) fail(400, `Fecha inválida en ${campo}`); return f; }
    if (campo === 'hijos') { const n = toInt(v); if (!(n >= 0 && n <= 30)) fail(400, 'Cantidad de hijos inválida'); return n; }
    if (campo === 'sucursal_id') return toInt(v) || null;
    let s = String(v).trim().slice(0, LARGO[campo] || 120);
    if (campo === 'dni') { s = s.replace(/\D/g, ''); if (s && !/^\d{7,9}$/.test(s)) fail(400, 'El DNI tiene que tener 7 u 8 números'); }
    if (campo === 'cuil') { const d = s.replace(/\D/g, ''); if (d && !/^\d{11}$/.test(d)) fail(400, 'El CUIL tiene que tener 11 números'); s = d ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : ''; }
    if (campo === 'email' && s && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) fail(400, 'El email no parece válido');
    return s || null;
  }
  async function leer(uid) {
    const { rows } = await query(`SELECT u.id, u.nombre, u.username, u.legajo, u.rol, u.activo, u.telefono AS u_tel, l.*, s.nombre AS sucursal
      FROM usuarios u LEFT JOIN personal_legajos l ON l.usuario_id = u.id LEFT JOIN sucursales s ON s.id = l.sucursal_id WHERE u.id = $1`, [uid]);
    if (!rows[0]) fail(404, 'Empleado inexistente');
    const r = rows[0];
    const { rows: docs } = await query('SELECT id, tipo, nombre, mime, vence, creado_en, length(archivo) AS peso FROM personal_documentos WHERE usuario_id = $1 ORDER BY creado_en DESC', [uid]);
    const datos = {}; for (const k of [...PERSONALES, ...LABORALES]) datos[k] = FECHAS.has(k) ? iso(r[k]) : r[k] == null ? null : (k === 'hijos' || k === 'sucursal_id' ? Number(r[k]) : r[k]);
    if (!datos.telefono && r.u_tel) datos.telefono = r.u_tel;
    const faltan = OBLIGATORIOS.filter((k) => datos[k] == null || datos[k] === '');
    const faltanDocs = DOCS_OBLIG.filter((t) => !docs.some((d) => d.tipo === t));
    const total = OBLIGATORIOS.length + DOCS_OBLIG.length, hechos = total - faltan.length - faltanDocs.length;
    return { usuario_id: Number(r.id), nombre: r.nombre, username: r.username, nro_legajo: r.legajo, rol: r.rol, activo: r.activo === true || r.activo === 't', sucursal: r.sucursal,
      datos, faltan, faltan_docs: faltanDocs, completo: Math.round((hechos / total) * 100), confirmado_en: r.confirmado_en, actualizado_en: r.actualizado_en,
      documentos: docs.map((d) => ({ id: Number(d.id), tipo: d.tipo, tipo_nombre: TIPOS_DOC[d.tipo] || d.tipo, nombre: d.nombre, mime: d.mime, vence: iso(d.vence), creado_en: d.creado_en, peso: Number(d.peso) })) };
  }
  async function guardar(uid, body, user, laborales) {
    const campos = [...PERSONALES, ...(laborales ? LABORALES : [])];
    const set = {}; for (const k of campos) { const v = limpiar(k, body[k]); if (v !== undefined) set[k] = v; }
    if (set.dni) { const { rows } = await query('SELECT usuario_id FROM personal_legajos WHERE dni = $1 AND usuario_id <> $2', [set.dni, uid]); if (rows.length) fail(409, 'Ese DNI ya está en el legajo de otra persona'); }
    const ks = Object.keys(set);
    await query(`INSERT INTO personal_legajos (usuario_id${ks.map((k) => ', ' + k).join('')}, actualizado_en, actualizado_por${body.confirmar ? ', confirmado_en' : ''})
      VALUES ($1${ks.map((_, i) => `, $${i + 3}`).join('')}, now(), $2${body.confirmar ? ', now()' : ''})
      ON CONFLICT (usuario_id) DO UPDATE SET ${[...ks.map((k) => `${k} = EXCLUDED.${k}`), 'actualizado_en = now()', 'actualizado_por = EXCLUDED.actualizado_por', ...(body.confirmar ? ['confirmado_en = now()'] : [])].join(', ')}`,
    [uid, user.id, ...ks.map((k) => set[k])]);
    if (set.telefono) await query('UPDATE usuarios SET telefono = COALESCE(NULLIF(telefono, \'\'), $2) WHERE id = $1', [uid, set.telefono]).catch(() => {});
    return leer(uid);
  }

  // ----- Mi legajo -----
  route('GET', '/api/legajo', async ({ user }) => {
    if (user.rol === 'PROVEEDOR') fail(403, 'Sin legajo');
    return { ...(await leer(user.id)), tipos_doc: TIPOS_DOC, obligatorios: OBLIGATORIOS, docs_obligatorios: DOCS_OBLIG };
  });
  route('PUT', '/api/legajo', async ({ user, body }) => {
    if (user.rol === 'PROVEEDOR') fail(403, 'Sin legajo');
    if (user.ver_como) fail(403, 'Estás viendo la app como otra persona');
    return guardar(user.id, body || {}, user, false);
  });

  // Autocompletar: lee las fotos del DNI con Claude y devuelve los datos para revisar (no guarda nada)
  route('POST', '/api/legajo/leer-dni', async ({ user, body }) => {
    if (user.rol === 'PROVEEDOR') fail(403, 'Sin legajo');
    if (!process.env.ANTHROPIC_API_KEY) fail(503, 'La lectura automática no está configurada (falta la clave de Claude)');
    const imgs = (Array.isArray(body.imagenes) ? body.imagenes : []).slice(0, 2).map((x) => /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(String(x || ''))).filter(Boolean);
    if (!imgs.length) fail(400, 'Mandá una foto del DNI');
    const r = await fetch(process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1/messages', { method: 'POST', signal: AbortSignal.timeout(60000),
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: process.env.LEGAJO_MODEL || 'claude-sonnet-5-5', max_tokens: 800,
        messages: [{ role: 'user', content: [...imgs.map((m) => ({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[3] } })),
          { type: 'text', text: 'Son fotos de un DNI argentino (frente y/o dorso). Extraé los datos y respondé SOLO con un JSON: {"apellido":"","nombres":"","dni":"solo números","cuil":"11 números sin guiones o null","nacimiento":"AAAA-MM-DD","nacionalidad":"","domicilio":"calle y número, piso/depto","localidad":"ciudad y provincia"}. Apellido y nombres con mayúscula inicial (no todo en mayúsculas). Si un dato no se ve, null. No inventes.' }] }] }) });
    const j = await r.json().catch(() => null);
    if (!r.ok) fail(502, `No se pudo leer el DNI (HTTP ${r.status})`);
    const txt = ((j && j.content) || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
    const m = txt.match(/\{[\s\S]*\}/); if (!m) fail(502, 'No se pudo leer el DNI: probá con una foto más nítida');
    let d; try { d = JSON.parse(m[0]); } catch (_) { fail(502, 'No se pudo leer el DNI: probá con una foto más nítida'); }
    const out = {}; for (const k of ['apellido', 'nombres', 'dni', 'cuil', 'nacimiento', 'nacionalidad', 'domicilio', 'localidad']) if (d[k]) { try { const v = limpiar(k, d[k]); if (v != null) out[k] = v; } catch (_) { /* dato raro: se ignora */ } }
    return { datos: out };
  });

  // ----- Documentos (el propio empleado o quien gestiona legajos) -----
  const dueno = (user, uid) => { if (uid !== user.id && !puedeGestionar(user)) fail(403, 'No tenés permiso para ver el legajo de otra persona'); };
  route('POST', '/api/legajos/:uid/documentos', async ({ user, params, body }) => {
    const uid = toInt(params.uid); dueno(user, uid);
    const tipo = TIPOS_DOC[body.tipo] ? body.tipo : 'OTRO';
    const m = /^data:([\w/+.-]+);base64,(.+)$/.exec(String(body.archivo || ''));
    if (!m) fail(400, 'Archivo inválido');
    if (!/^(image\/(jpeg|png|webp|heic)|application\/pdf)$/.test(m[1])) fail(400, 'Solo fotos (JPG/PNG) o PDF');
    const buf = Buffer.from(m[2], 'base64'); if (buf.length > 8 * 1024 * 1024) fail(413, 'El archivo pesa más de 8 MB');
    if (['DNI_FRENTE', 'DNI_DORSO', 'CUIL'].includes(tipo)) await query('DELETE FROM personal_documentos WHERE usuario_id = $1 AND tipo = $2', [uid, tipo]);
    const vence = body.vence ? fechaOk(body.vence) : null;
    const { rows } = await query("INSERT INTO personal_documentos (usuario_id, tipo, nombre, mime, archivo, vence, subido_por) VALUES ($1,$2,$3,$4,decode($5, 'base64'),$6,$7) RETURNING id", [uid, tipo, String(body.nombre || TIPOS_DOC[tipo]).slice(0, 160), m[1], m[2], vence, user.id]);
    if (tipo === 'MANIPULADOR' && vence) await query('INSERT INTO personal_legajos (usuario_id, manipulador_vence) VALUES ($1,$2) ON CONFLICT (usuario_id) DO UPDATE SET manipulador_vence = EXCLUDED.manipulador_vence', [uid, vence]);
    return { id: Number(rows[0].id) };
  });
  route('GET', '/api/legajos/documentos/:id', async ({ user, params }) => {
    const { rows } = await query("SELECT usuario_id, mime, nombre, encode(archivo, 'base64') AS b64 FROM personal_documentos WHERE id = $1", [toInt(params.id)]);
    if (!rows[0]) fail(404, 'Documento inexistente');
    dueno(user, Number(rows[0].usuario_id));
    return { mime: rows[0].mime, nombre: rows[0].nombre, archivo: `data:${rows[0].mime};base64,${String(rows[0].b64).replace(/\s/g, '')}` };
  });
  route('DELETE', '/api/legajos/documentos/:id', async ({ user, params }) => {
    const { rows } = await query('SELECT usuario_id FROM personal_documentos WHERE id = $1', [toInt(params.id)]);
    if (!rows[0]) fail(404, 'Documento inexistente');
    dueno(user, Number(rows[0].usuario_id));
    await query('DELETE FROM personal_documentos WHERE id = $1', [toInt(params.id)]);
    return { ok: true };
  });

  // ----- Gestión de legajos -----
  route('GET', '/api/legajos', async ({ user }) => {
    permitir(user, 'legajos');
    const { rows } = await query("SELECT id FROM usuarios WHERE rol NOT IN ('PROVEEDOR') ORDER BY activo DESC, nombre");
    const out = []; for (const r of rows) { const l = await leer(Number(r.id)); delete l.datos.notas_rrhh; out.push(l); }
    const { rows: ss } = await query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY id');
    return { legajos: out, sucursales: ss.map((s) => ({ id: Number(s.id), nombre: s.nombre })), tipos_doc: TIPOS_DOC, obligatorios: OBLIGATORIOS };
  });
  route('GET', '/api/legajos/:uid', async ({ user, params }) => { permitir(user, 'legajos'); return { ...(await leer(toInt(params.uid))), tipos_doc: TIPOS_DOC }; });
  route('PUT', '/api/legajos/:uid', async ({ user, params, body }) => { permitir(user, 'legajos'); return guardar(toInt(params.uid), body || {}, user, true); });
  // Aviso push a quienes tienen el legajo incompleto
  route('POST', '/api/legajos/pedir', async ({ user, body }) => {
    permitir(user, 'legajos');
    const ids = Array.isArray(body.ids) && body.ids.length ? body.ids.map(toInt).filter(Boolean) : null;
    const { rows } = await query("SELECT id FROM usuarios WHERE activo AND rol NOT IN ('PROVEEDOR','ADMIN')");
    const destino = [];
    for (const r of rows) { if (ids && !ids.includes(Number(r.id))) continue; const l = await leer(Number(r.id)); if (l.completo < 100) destino.push(Number(r.id)); }
    if (destino.length) await push.enviarAUsuarios(destino, { title: '🗂️ Completá tu legajo', body: 'Faltan datos en tu legajo del personal. Entrá a la app → Mi legajo, te lleva 5 minutos.', url: '/#/mi-legajo', tag: 'legajo' }).catch(() => {});
    return { avisados: destino.length };
  });
};
