const http = require('http');
const fs = require('fs');
const path = require('path');
const { query, tx, migrate } = require('./src/db');
const { hashPassword, verifyPassword, signToken, verifyToken } = require('./src/auth');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const { CATALOGO, permisosDe } = require('./src/permisos');

const PERMISO_POR_TIPO = { RECEPCION: 'recibir', TRANSFERENCIA: 'transferir', CONSUMO: 'consumir', AJUSTE: 'ajustar' };

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, msg) => { throw new HttpError(status, msg); };
const permitir = (user, accion) => { if (!user.permisos.includes(accion)) fail(403, 'No tenés permiso para esta operación'); };
const permitirAlguno = (user, ...acc) => { if (!acc.some((a) => user.permisos.includes(a))) fail(403, 'No tenés permiso para esta operación'); };

// Almacenes visibles: user.almacenes = null (todos) o lista de ids
const veAlmacen = (user, id) => !user.almacenes || user.almacenes.includes(Number(id));
const exigirAlmacen = (user, id, etiqueta = '') => {
  if (id !== null && id !== undefined && id !== '' && !veAlmacen(user, id)) fail(403, `No tenés acceso a ese almacén${etiqueta ? ' (' + etiqueta + ')' : ''}`);
};
// Productos visibles según las sucursales del usuario: los de sus sucursales y los que no tienen sucursal (compartidos)
const sqlProdSuc = (user, col = 'productos.id') => (user && user.sucursales ? ` AND (NOT EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = ${col})
  OR EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = ${col} AND ps.sucursal_id = ANY('{${user.sucursales.map(Number).filter(Number.isInteger).join(',')}}'::int[])))` : '');
// Fragmento SQL seguro (ids enteros validados) para filtrar por almacenes visibles
const sqlAlm = (user, col) => (user.almacenes ? ` AND ${col} = ANY('{${user.almacenes.map(Number).filter(Number.isInteger).join(',')}}'::int[])` : '');

// ---------- Mini router ----------
const routes = [];
function route(method, pattern, handler, { auth = true } = {}) {
  const keys = [];
  const regex = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ method, pattern, regex, keys, handler, auth });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 15 * 1024 * 1024) { reject(new HttpError(413, 'Cuerpo demasiado grande')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      req.rawBody = Buffer.concat(chunks);
      try { resolve(JSON.parse(req.rawBody.toString('utf8'))); }
      catch (_) { reject(new HttpError(400, 'JSON inválido')); }
    });
    req.on('error', reject);
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.csv': 'text/csv; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.json': 'application/json; charset=utf-8', '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
function serveStatic(req, res, pathname) {
  let file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(pathname)));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  if (pathname === '/jugar' || pathname === '/jugar/') file = path.join(PUBLIC_DIR, 'juego.html'); // juego QR para comensales
  if (pathname === '/pong' || pathname === '/pong/') file = path.join(PUBLIC_DIR, 'pong.html'); // control del Pong Pizza
  if (pathname === '/hornos' || pathname === '/hornos/') file = path.join(PUBLIC_DIR, 'hornos.html'); // control de Guerra de Hornos
  if (pathname === '/laberinto' || pathname === '/laberinto/') file = path.join(PUBLIC_DIR, 'laberinto.html'); // juego del Laberinto del Pizzaiolo
  if (pathname === '/karts' || pathname === '/karts/') file = path.join(PUBLIC_DIR, 'karts.html'); // Gran Premio Delivery
  if (pathname === '/presupuesto' || pathname === '/presupuesto/') file = path.join(PUBLIC_DIR, 'presupuesto.html'); // presupuesto de evento para el cliente
  if (pathname === '/pedir' || pathname === '/pedir/') file = path.join(PUBLIC_DIR, 'pedir.html'); // pedido online de clientes
  if (['/web', '/web/', '/reserva', '/reserva/', '/reservas', '/carta'].includes(pathname)) file = path.join(PUBLIC_DIR, 'web.html'); // página web para clientes
  if (pathname === '/canillas-tv' || pathname === '/canillas-tv/') file = path.join(PUBLIC_DIR, 'canillas-tv.html'); // pizarra de canillas para la TV
  if (pathname === '/fichar-qr' || pathname === '/fichar-qr/') file = path.join(PUBLIC_DIR, 'fichar-qr.html'); // pantalla de fichaje con QR (tablet del local)
  if (pathname === '/coins' || pathname === '/coins/') file = path.join(PUBLIC_DIR, 'coins.html'); // portal de clientes de Vinilo Coins
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC_DIR, 'index.html');
  // Siempre revalidar: así cada publicación nueva llega al navegador sin tener que forzar la recarga
  const st = fs.statSync(file);
  const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const headers = { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: etag };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
  // Pedidos por partes (los videos en iPhone/Safari los necesitan)
  const rango = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
  if (rango && (rango[1] || rango[2])) {
    let ini = rango[1] ? Number(rango[1]) : Math.max(0, st.size - Number(rango[2])), fin = rango[1] && rango[2] ? Math.min(Number(rango[2]), st.size - 1) : st.size - 1;
    if (ini >= st.size || ini > fin) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...headers, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${ini}-${fin}/${st.size}`, 'Content-Length': fin - ini + 1 });
    return fs.createReadStream(file, { start: ini, end: fin }).pipe(res);
  }
  res.writeHead(200, { ...headers, 'Accept-Ranges': 'bytes', 'Content-Length': st.size });
  fs.createReadStream(file).pipe(res);
}

async function currentUser(req) {
  const h = req.headers.authorization || '';
  const payload = verifyToken(h.startsWith('Bearer ') ? h.slice(7) : null);
  if (!payload) return null;
  const { rows } = await query(
    `SELECT u.id, u.username, u.nombre, u.rol, u.activo, u.permiso_compras, u.proveedor_id, u.legajo, p.nombre AS proveedor,
            r.nombre AS rol_nombre, r.permisos AS rol_permisos, r.almacenes AS rol_almacenes,
            (SELECT string_agg(us.sucursal_id::text, ',') FROM usuario_sucursales us WHERE us.usuario_id = u.id) AS sucursales_csv
     FROM usuarios u LEFT JOIN proveedores p ON p.id = u.proveedor_id LEFT JOIN roles r ON r.codigo = u.rol WHERE u.id = $1`, [payload.uid]);
  const u = rows[0];
  if (!u || !isTrue(u.activo)) return null;
  if (u.rol === 'PROVEEDOR' && !u.proveedor_id) return null;
  const user = {
    id: Number(u.id), username: u.username, nombre: u.nombre, rol: u.rol, rol_nombre: u.rol_nombre || u.rol,
    permiso_compras: isTrue(u.permiso_compras) || u.rol === 'ADMIN',
    proveedor_id: u.proveedor_id ? Number(u.proveedor_id) : null, proveedor: u.proveedor || null, legajo: u.legajo || null,
    almacenes: u.rol === 'ADMIN' || u.rol === 'PROVEEDOR' || u.rol_almacenes === null || u.rol_almacenes === undefined || u.rol_almacenes === ''
      ? null : String(u.rol_almacenes).split(',').map(Number).filter(Number.isInteger),
    // Sucursales para la visibilidad de productos: null = ve todos (ADMIN o usuario sin sucursal asignada)
    sucursales: u.rol === 'ADMIN' || !u.sucursales_csv ? null : String(u.sucursales_csv).split(',').map(Number).filter(Number.isInteger),
  };
  user.permisos = permisosDe(user, u.rol_permisos);
  // Con sucursal asignada: solo los almacenes de esas sucursales y los compartidos (sin sucursal), dentro de los del rol
  if (user.sucursales) {
    const { rows: al } = await query('SELECT id FROM almacenes WHERE sucursal_id IS NULL OR sucursal_id = ANY($1::int[])', [`{${user.sucursales.join(',')}}`]);
    const ids = al.map((a) => Number(a.id));
    user.almacenes = user.almacenes ? user.almacenes.filter((x) => ids.includes(x)) : ids;
  }
  // "Ver como": token emitido por un ADMIN para ver la app como este usuario (solo lectura, 2 h)
  if (payload.imp) {
    if (!payload.vc_hasta || payload.vc_hasta < Date.now()) return null;
    const a = (await query('SELECT id, nombre, rol, activo FROM usuarios WHERE id = $1', [payload.imp])).rows[0];
    if (!a || !isTrue(a.activo) || a.rol !== 'ADMIN') return null;
    user.ver_como = { id: Number(a.id), nombre: a.nombre, hasta: new Date(payload.vc_hasta).toISOString() };
  }
  return user;
}

// ---------- Helpers ----------
const isTrue = (v) => v === true || v === 't' || v === 'true';
const toInt = (v) => { const n = Number(v); return Number.isInteger(n) ? n : NaN; };
const str = (v, max = 500) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const bool = (v) => v === true || v === 'true' || v === 1 || v === '1' || v === 'SI' || v === 'si' || v === 'S' || v === 's' || v === 'x' || v === 'X';
const fechaOk = (v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

async function almacenActivo(client, id, etiqueta) {
  if (!Number.isInteger(id)) fail(400, `Seleccioná el almacén de ${etiqueta}`);
  const { rows } = await client.query('SELECT id, nombre, activo FROM almacenes WHERE id = $1', [id]);
  if (!rows[0]) fail(400, `Almacén de ${etiqueta} inexistente`);
  if (!isTrue(rows[0].activo)) fail(400, `El almacén ${rows[0].nombre} está inactivo`);
  return rows[0];
}

/**
 * Registra un movimiento y actualiza el stock dentro de una transacción.
 * items: [{ producto_id, cantidad }]  (en AJUSTE: cantidad = cantidad contada final)
 */
async function registrarMovimiento(client, mov) {
  const tipo = mov.tipo;
  if (!PERMISO_POR_TIPO[tipo]) fail(400, 'Tipo de movimiento inválido');
  const origenId = mov.origen_id == null || mov.origen_id === '' ? null : toInt(mov.origen_id);
  const destinoId = mov.destino_id == null || mov.destino_id === '' ? null : toInt(mov.destino_id);

  let origen = null, destino = null;
  if (tipo === 'RECEPCION') destino = await almacenActivo(client, destinoId, 'destino');
  if (tipo === 'TRANSFERENCIA') {
    origen = await almacenActivo(client, origenId, 'origen');
    destino = await almacenActivo(client, destinoId, 'destino');
    if (origenId === destinoId) fail(400, 'El origen y el destino deben ser distintos');
  }
  if (tipo === 'CONSUMO' || tipo === 'AJUSTE') origen = await almacenActivo(client, origenId, tipo === 'AJUSTE' ? 'ajuste' : 'consumo');

  // Consolidar ítems por producto
  if (!Array.isArray(mov.items) || mov.items.length === 0) fail(400, 'Agregá al menos un producto');
  const porProducto = new Map();
  for (const it of mov.items) {
    const pid = toInt(it.producto_id);
    const cant = toInt(it.cantidad);
    if (!Number.isInteger(pid)) fail(400, 'Producto inválido');
    if (!Number.isInteger(cant) || (tipo === 'AJUSTE' ? cant < 0 : cant <= 0)) {
      fail(400, tipo === 'AJUSTE' ? 'La cantidad contada debe ser un entero mayor o igual a 0' : 'Las cantidades deben ser enteros mayores a 0');
    }
    if (tipo === 'AJUSTE') {
      if (porProducto.has(pid)) fail(400, 'Un producto aparece repetido en el ajuste');
      porProducto.set(pid, cant);
    } else {
      porProducto.set(pid, (porProducto.get(pid) || 0) + cant);
    }
  }
  const ids = [...porProducto.keys()].sort((a, b) => a - b);
  const { rows: prods } = await client.query('SELECT id, codigo, nombre, activo, gestion_stock FROM productos WHERE id = ANY($1::int[])', [`{${ids.join(',')}}`]);
  const prodMap = new Map(prods.map((p) => [Number(p.id), p]));
  for (const pid of ids) {
    const p = prodMap.get(pid);
    if (!p) fail(400, `Producto ${pid} inexistente`);
    if (!isTrue(p.activo) && tipo === 'RECEPCION') fail(400, `El producto ${p.nombre} está inactivo`);
    if (!isTrue(p.gestion_stock)) fail(400, `"${p.nombre}" no tiene gestión de stock: activala en Productos para poder operarlo`);
  }

  const sumar = (almId, pid, cant) => client.query(
    `INSERT INTO stock (almacen_id, producto_id, cantidad) VALUES ($1, $2, $3)
     ON CONFLICT (almacen_id, producto_id) DO UPDATE SET cantidad = stock.cantidad + EXCLUDED.cantidad`,
    [almId, pid, cant]
  );
  const bloquear = async (almId, pid) => {
    const { rows } = await client.query('SELECT cantidad FROM stock WHERE almacen_id = $1 AND producto_id = $2 FOR UPDATE', [almId, pid]);
    return rows[0] ? Number(rows[0].cantidad) : 0;
  };

  const itemsFinales = []; // { pid, cantidad (con signo para AJUSTE) }
  for (const pid of ids) {
    const cant = porProducto.get(pid);
    const p = prodMap.get(pid);
    if (tipo === 'RECEPCION') {
      await sumar(destino.id, pid, cant);
      itemsFinales.push([pid, cant]);
    } else if (tipo === 'TRANSFERENCIA' || tipo === 'CONSUMO') {
      const disp = await bloquear(origen.id, pid);
      if (disp < cant) fail(409, `Stock insuficiente de "${p.nombre}" en ${origen.nombre}: disponible ${disp}, solicitado ${cant}`);
      await client.query('UPDATE stock SET cantidad = cantidad - $3 WHERE almacen_id = $1 AND producto_id = $2', [origen.id, pid, cant]);
      if (tipo === 'TRANSFERENCIA') await sumar(destino.id, pid, cant);
      itemsFinales.push([pid, cant]);
    } else if (tipo === 'AJUSTE') {
      const actual = await bloquear(origen.id, pid);
      const dif = cant - actual;
      if (dif === 0) continue;
      if (dif > 0) await sumar(origen.id, pid, dif);
      else await client.query('UPDATE stock SET cantidad = $3 WHERE almacen_id = $1 AND producto_id = $2', [origen.id, pid, cant]);
      itemsFinales.push([pid, dif]);
    }
  }
  if (itemsFinales.length === 0) fail(400, 'El ajuste no produce cambios: las cantidades contadas coinciden con el stock');

  const { rows: m } = await client.query(
    `INSERT INTO movimientos (tipo, origen_id, destino_id, usuario_id, pedido_id, oc_id, proveedor_id, referencia, observacion)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [tipo, origen ? origen.id : null, destino ? destino.id : null, mov.usuario_id, mov.pedido_id || null, mov.oc_id || null,
     tipo === 'RECEPCION' && mov.proveedor_id ? mov.proveedor_id : null, str(mov.referencia, 120), str(mov.observacion, 1000)]
  );
  const movId = Number(m[0].id);
  for (const [pid, cant] of itemsFinales) {
    await client.query('INSERT INTO movimiento_items (movimiento_id, producto_id, cantidad) VALUES ($1, $2, $3)', [movId, pid, cant]);
  }
  return movId;
}

// ---------- Auth ----------
function origen(req) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
  return { ip: ip.slice(0, 60), ua: String(req.headers['user-agent'] || '').slice(0, 300) };
}
async function registrarAcceso(req, { usuario_id = null, username, evento, motivo = null }) {
  const o = origen(req);
  try {
    await query('INSERT INTO login_log (usuario_id, username, evento, motivo, ip, user_agent) VALUES ($1,$2,$3,$4,$5,$6)',
      [usuario_id, String(username || '').slice(0, 120), evento, motivo, o.ip, o.ua]);
  } catch (e) { console.error('No se pudo registrar el acceso:', e.message); }
}

route('POST', '/api/login', async ({ req, body }) => {
  const username = String(body.username || '').trim();
  const { rows } = await query('SELECT * FROM usuarios WHERE lower(username) = lower($1)', [username]);
  const u = rows[0];
  let motivo = null;
  if (!u) motivo = 'Usuario inexistente';
  else if (!isTrue(u.activo)) motivo = 'Usuario inactivo';
  else if (!verifyPassword(body.password || '', u.password_hash)) motivo = 'Contraseña incorrecta';
  if (motivo) {
    await registrarAcceso(req, { usuario_id: u ? Number(u.id) : null, username, evento: 'FALLIDO', motivo });
    fail(401, 'Usuario o contraseña incorrectos');
  }
  await registrarAcceso(req, { usuario_id: Number(u.id), username: u.username, evento: 'INGRESO' });
  return { token: signToken({ uid: Number(u.id) }), user: { id: Number(u.id), username: u.username, nombre: u.nombre, rol: u.rol } };
}, { auth: false });

// El administrador entra a ver la aplicación como otro usuario (solo lectura)
route('POST', '/api/usuarios/:id/ver-como', async ({ req, user, params }) => {
  if (user.rol !== 'ADMIN' || user.ver_como) fail(403, 'Solo el administrador puede ver la aplicación como otro usuario');
  const id = toInt(params.id);
  const u = (await query('SELECT id, username, nombre, activo FROM usuarios WHERE id = $1', [id])).rows[0];
  if (!u) fail(404, 'Usuario inexistente');
  if (Number(u.id) === user.id) fail(400, 'Ese es tu propio usuario');
  if (!isTrue(u.activo)) fail(400, 'El usuario está inactivo');
  await registrarAcceso(req, { usuario_id: user.id, username: user.username, evento: 'VER_COMO', motivo: `Vio la app como ${u.nombre} (${u.username})` });
  return { token: signToken({ uid: Number(u.id), imp: user.id, vc_hasta: Date.now() + 2 * 3600e3 }), nombre: u.nombre };
});

route('POST', '/api/logout', async ({ req, user }) => {
  if (user.ver_como) return { ok: true };
  await registrarAcceso(req, { usuario_id: user.id, username: user.username, evento: 'SALIDA' });
  return { ok: true };
});

// Registro de accesos: solo el rol ADMIN
route('GET', '/api/accesos', async ({ user, url }) => {
  if (user.rol !== 'ADMIN') fail(403, 'Solo el administrador puede ver el registro de accesos');
  const q = url.searchParams;
  const where = [];
  const params = [];
  const add = (cond, v) => { params.push(v); where.push(cond.replace('?', `$${params.length}`)); };
  if (q.get('usuario_id')) add('l.usuario_id = ?', toInt(q.get('usuario_id')));
  if (q.get('evento')) add('l.evento = ?', q.get('evento'));
  if (fechaOk(q.get('desde'))) add("l.fecha >= (?::date)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'", q.get('desde'));
  if (fechaOk(q.get('hasta'))) add("l.fecha < ((?::date) + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'", q.get('hasta'));
  const { rows } = await query(
    `SELECT l.id, l.fecha, l.usuario_id, l.username, l.evento, l.motivo, l.ip, l.user_agent, u.nombre, u.rol
     FROM login_log l LEFT JOIN usuarios u ON u.id = l.usuario_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY l.fecha DESC, l.id DESC LIMIT 500`, params);
  const { rows: r24 } = await query(
    `SELECT count(*) FILTER (WHERE evento = 'INGRESO')::int AS ingresos, count(*) FILTER (WHERE evento = 'FALLIDO')::int AS fallidos,
            count(DISTINCT usuario_id) FILTER (WHERE evento = 'INGRESO')::int AS usuarios
     FROM login_log WHERE fecha > now() - interval '24 hours'`);
  return {
    ultimas24h: { ingresos: Number(r24[0].ingresos), fallidos: Number(r24[0].fallidos), usuarios: Number(r24[0].usuarios) },
    registros: rows.map((r) => ({ ...r, id: Number(r.id), usuario_id: r.usuario_id ? Number(r.usuario_id) : null })),
  };
});

route('GET', '/api/me', async ({ user }) => ({ user, permisos: user.permisos }));

route('POST', '/api/me/password', async ({ user, body }) => {
  const { rows } = await query('SELECT password_hash FROM usuarios WHERE id = $1', [user.id]);
  if (!verifyPassword(body.actual || '', rows[0].password_hash)) fail(400, 'La contraseña actual no es correcta');
  if (!body.nueva || String(body.nueva).length < 6) fail(400, 'La nueva contraseña debe tener al menos 6 caracteres');
  await query('UPDATE usuarios SET password_hash = $2 WHERE id = $1', [user.id, hashPassword(body.nueva)]);
  return { ok: true };
});

// ---------- Usuarios ----------
route('GET', '/api/usuarios', async ({ user }) => {
  permitir(user, 'usuarios');
  const { rows } = await query(
    `SELECT u.id, u.username, u.nombre, u.rol, u.activo, u.permiso_compras, u.proveedor_id, p.nombre AS proveedor, u.creado_en, r.nombre AS rol_nombre, u.legajo, u.telefono, u.whatsapp_ok,
            (SELECT coalesce(array_agg(us.sucursal_id ORDER BY us.sucursal_id), '{}') FROM usuario_sucursales us WHERE us.usuario_id = u.id) AS sucursales,
            (SELECT max(l.fecha) FROM login_log l WHERE l.usuario_id = u.id AND l.evento = 'INGRESO') AS ultimo_ingreso
     FROM usuarios u LEFT JOIN proveedores p ON p.id = u.proveedor_id LEFT JOIN roles r ON r.codigo = u.rol ORDER BY u.nombre`);
  return rows.map((r) => ({ ...r, id: Number(r.id), activo: isTrue(r.activo), permiso_compras: isTrue(r.permiso_compras), proveedor_id: r.proveedor_id ? Number(r.proveedor_id) : null, sucursales: arrInt(r.sucursales), whatsapp_ok: r.whatsapp_ok === null || r.whatsapp_ok === undefined ? true : isTrue(r.whatsapp_ok) }));
});

// int[] de Postgres (array o texto '{1,2}', según el driver)
const arrInt = (v) => (Array.isArray(v) ? v : String(v || '').replace(/[{}]/g, '').split(',')).map(Number).filter(Number.isInteger);

// Celular para WhatsApp: vacío o un número argentino válido (se guarda como se escribió)
function telValido(t) {
  const v = str(t, 30);
  if (v && !require('./src/whatsapp').normTel(v)) fail(400, 'Celular inválido. Escribilo con código de área, sin 0 ni 15 (ej.: 236 4123456).');
  return v;
}

// Sucursales en las que trabaja el usuario (una o varias)
async function guardarSucursalesUsuario(id, rol, sucursales) {
  if (!Array.isArray(sucursales)) return;
  const ids = [...new Set(sucursales.map(toInt).filter(Number.isInteger))];
  await query('DELETE FROM usuario_sucursales WHERE usuario_id = $1', [id]);
  if (rol === 'PROVEEDOR') return;
  for (const s of ids) await query('INSERT INTO usuario_sucursales (usuario_id, sucursal_id) SELECT $1, id FROM sucursales WHERE id = $2 ON CONFLICT DO NOTHING', [id, s]);
}

// Valida rol / proveedor / permiso de compras
async function datosRolUsuario(body, actual = {}) {
  const rol = body.rol ?? actual.rol;
  const { rows: rr } = await query('SELECT codigo FROM roles WHERE codigo = $1', [rol]);
  if (!rr[0]) fail(400, 'Rol inválido');
  let proveedorId = null;
  let compras = body.permiso_compras === undefined ? isTrue(actual.permiso_compras) : bool(body.permiso_compras);
  if (rol === 'PROVEEDOR') {
    proveedorId = toInt(body.proveedor_id ?? actual.proveedor_id);
    if (!Number.isInteger(proveedorId)) fail(400, 'Un usuario PROVEEDOR debe estar vinculado a un proveedor');
    const { rows } = await query('SELECT id FROM proveedores WHERE id = $1', [proveedorId]);
    if (!rows[0]) fail(400, 'Proveedor inexistente');
    compras = false;
  }
  return { rol, proveedorId, compras };
}

route('POST', '/api/usuarios', async ({ user, body }) => {
  permitir(user, 'usuarios');
  const username = str(body.username, 60);
  const nombre = str(body.nombre, 120);
  if (!username || !nombre) fail(400, 'Usuario y nombre son obligatorios');
  const { rol, proveedorId, compras } = await datosRolUsuario(body);
  if (!body.password || String(body.password).length < 6) fail(400, 'La contraseña debe tener al menos 6 caracteres');
  try {
    const { rows } = await query(
      `INSERT INTO usuarios (username, nombre, password_hash, rol, proveedor_id, permiso_compras, legajo, telefono, whatsapp_ok)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [username, nombre, hashPassword(body.password), rol, proveedorId, compras, str(body.legajo, 30), telValido(body.telefono), body.whatsapp_ok === undefined ? true : bool(body.whatsapp_ok)]
    );
    await guardarSucursalesUsuario(Number(rows[0].id), rol, body.sucursales);
    return { id: Number(rows[0].id) };
  } catch (e) {
    if (e.code === '23505' || /duplicate|unique/i.test(e.message)) fail(409, /legajo/.test(e.message) ? 'Ese N° de reloj ya está asignado a otro usuario' : 'Ese nombre de usuario ya existe');
    throw e;
  }
});

route('PUT', '/api/usuarios/:id', async ({ user, body, params }) => {
  permitir(user, 'usuarios');
  const id = toInt(params.id);
  const { rows } = await query('SELECT * FROM usuarios WHERE id = $1', [id]);
  const u = rows[0];
  if (!u) fail(404, 'Usuario inexistente');
  const { rol, proveedorId, compras } = await datosRolUsuario(body, u);
  const activo = body.activo === undefined ? isTrue(u.activo) : bool(body.activo);
  if (id === user.id && (!activo || rol !== 'ADMIN')) fail(400, 'No podés quitarte el rol ADMIN ni desactivarte a vos mismo');
  try {
    await query('UPDATE usuarios SET nombre = $2, rol = $3, activo = $4, proveedor_id = $5, permiso_compras = $6, legajo = $7, telefono = $8, whatsapp_ok = $9 WHERE id = $1',
      [id, str(body.nombre, 120) || u.nombre, rol, activo, proveedorId, compras, body.legajo === undefined ? u.legajo : str(body.legajo, 30),
        body.telefono === undefined ? u.telefono : telValido(body.telefono), body.whatsapp_ok === undefined ? isTrue(u.whatsapp_ok) : bool(body.whatsapp_ok)]);
  } catch (e) {
    if (e.code === '23505' || /duplicate|unique/i.test(e.message)) fail(409, 'Ese N° de reloj ya está asignado a otro usuario');
    throw e;
  }
  await guardarSucursalesUsuario(id, rol, body.sucursales);
  if (body.password) {
    if (String(body.password).length < 6) fail(400, 'La contraseña debe tener al menos 6 caracteres');
    await query('UPDATE usuarios SET password_hash = $2 WHERE id = $1', [id, hashPassword(body.password)]);
  }
  return { ok: true };
});

// ---------- Roles ----------
const FIJOS = ['ADMIN', 'PROVEEDOR']; // ADMIN = todo; PROVEEDOR = portal (no se configuran)

route('GET', '/api/roles/catalogo', async ({ user }) => {
  permitir(user, 'usuarios');
  return CATALOGO;
});

route('GET', '/api/roles', async ({ user }) => {
  permitirAlguno(user, 'usuarios');
  const { rows } = await query(
    `SELECT r.*, (SELECT count(*)::int FROM usuarios u WHERE u.rol = r.codigo) AS usuarios FROM roles r
     ORDER BY CASE r.codigo WHEN 'ADMIN' THEN 0 WHEN 'PROVEEDOR' THEN 2 ELSE 1 END, r.nombre`);
  return rows.map((r) => ({
    codigo: r.codigo, nombre: r.nombre, descripcion: r.descripcion, sistema: isTrue(r.sistema), fijo: FIJOS.includes(r.codigo),
    permisos: r.codigo === 'ADMIN' ? CATALOGO.map((c) => c.clave) : String(r.permisos || '').split(',').filter(Boolean),
    almacenes: r.almacenes === null || r.almacenes === undefined || r.almacenes === '' ? null : String(r.almacenes).split(',').map(Number),
    usuarios: Number(r.usuarios),
  }));
});

function datosRol(body) {
  const nombre = str(body.nombre, 80);
  if (!nombre) fail(400, 'El nombre del rol es obligatorio');
  const claves = CATALOGO.map((c) => c.clave);
  const permisos = (Array.isArray(body.permisos) ? body.permisos : []).filter((p) => claves.includes(p));
  if (!permisos.length) fail(400, 'Elegí al menos una opción del menú');
  let almacenes = null;
  if (Array.isArray(body.almacenes)) {
    almacenes = [...new Set(body.almacenes.map(toInt).filter(Number.isInteger))];
    if (!almacenes.length) fail(400, 'Elegí al menos un almacén o "Todos los almacenes"');
  }
  return { nombre, descripcion: str(body.descripcion, 300), permisos: permisos.join(','), almacenes: almacenes ? almacenes.join(',') : null };
}

route('POST', '/api/roles', async ({ user, body }) => {
  permitir(user, 'usuarios');
  const codigo = String(body.codigo || body.nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);
  if (!codigo) fail(400, 'Indicá el nombre del rol');
  const d = datosRol(body);
  try {
    await query('INSERT INTO roles (codigo, nombre, descripcion, permisos, almacenes) VALUES ($1,$2,$3,$4,$5)', [codigo, d.nombre, d.descripcion, d.permisos, d.almacenes]);
  } catch (e) {
    if (e.code === '23505' || /duplicate|unique/i.test(e.message)) fail(409, `Ya existe un rol con el código ${codigo}`);
    throw e;
  }
  return { codigo };
});

route('PUT', '/api/roles/:codigo', async ({ user, body, params }) => {
  permitir(user, 'usuarios');
  const codigo = params.codigo;
  if (FIJOS.includes(codigo)) fail(400, codigo === 'ADMIN' ? 'El rol Administrador siempre tiene acceso total' : 'El rol Proveedor tiene un acceso fijo a su portal');
  const d = datosRol(body);
  // Evitar que quien edita se quite el acceso a Usuarios y roles
  if (user.rol === codigo && !d.permisos.split(',').includes('usuarios')) fail(400, 'No podés quitarle "Usuarios y roles" a tu propio rol');
  const { rows } = await query('UPDATE roles SET nombre=$2, descripcion=$3, permisos=$4, almacenes=$5 WHERE codigo=$1 RETURNING codigo',
    [codigo, d.nombre, d.descripcion, d.permisos, d.almacenes]);
  if (!rows[0]) fail(404, 'Rol inexistente');
  return { ok: true };
});

route('DELETE', '/api/roles/:codigo', async ({ user, params }) => {
  permitir(user, 'usuarios');
  const { rows } = await query('SELECT sistema, (SELECT count(*)::int FROM usuarios u WHERE u.rol = roles.codigo) AS n FROM roles WHERE codigo = $1', [params.codigo]);
  if (!rows[0]) fail(404, 'Rol inexistente');
  if (isTrue(rows[0].sistema)) fail(400, 'Los roles de sistema no se eliminan (se pueden editar)');
  if (Number(rows[0].n) > 0) fail(409, 'El rol tiene usuarios asignados: cambiales el rol antes de eliminarlo');
  await query('DELETE FROM roles WHERE codigo = $1', [params.codigo]);
  return { ok: true };
});

// ---------- Almacenes ----------
// ?todos=1 devuelve todos los almacenes (para elegir el destino de una transferencia o el origen de un pedido)
route('GET', '/api/almacenes', async ({ user, url }) => {
  const { rows } = await query('SELECT a.id, a.nombre, a.activo, a.sucursal_id, s.nombre AS sucursal FROM almacenes a LEFT JOIN sucursales s ON s.id = a.sucursal_id ORDER BY a.id');
  const todos = url.searchParams.get('todos') === '1' || user.permisos.includes('almacenes');
  return rows.map((r) => ({ ...r, id: Number(r.id), activo: isTrue(r.activo), sucursal_id: r.sucursal_id ? Number(r.sucursal_id) : null, visible: veAlmacen(user, r.id) }))
    .filter((r) => todos || r.visible);
});

route('POST', '/api/almacenes', async ({ user, body }) => {
  permitir(user, 'almacenes');
  const nombre = str(body.nombre, 80);
  if (!nombre) fail(400, 'El nombre es obligatorio');
  try {
    const suc = toInt(body.sucursal_id);
    const { rows } = await query('INSERT INTO almacenes (nombre, sucursal_id) VALUES ($1, (SELECT id FROM sucursales WHERE id = $2)) RETURNING id', [nombre.toUpperCase(), Number.isInteger(suc) ? suc : null]);
    return { id: Number(rows[0].id) };
  } catch (e) {
    if (e.code === '23505' || /duplicate|unique/i.test(e.message)) fail(409, 'Ya existe un almacén con ese nombre');
    throw e;
  }
});

route('PUT', '/api/almacenes/:id', async ({ user, body, params }) => {
  permitir(user, 'almacenes');
  const id = toInt(params.id);
  const nombre = str(body.nombre, 80);
  if (!nombre) fail(400, 'El nombre es obligatorio');
  const activo = bool(body.activo);
  if (!activo) {
    const { rows } = await query('SELECT coalesce(sum(cantidad),0)::int AS n FROM stock WHERE almacen_id = $1', [id]);
    if (Number(rows[0].n) > 0) fail(409, 'No se puede desactivar un almacén con stock. Transferí o ajustá primero.');
  }
  const suc = toInt(body.sucursal_id);
  await query('UPDATE almacenes SET nombre = $2, activo = $3' + (body.sucursal_id !== undefined ? ', sucursal_id = (SELECT id FROM sucursales WHERE id = $4)' : '') + ' WHERE id = $1',
    body.sucursal_id !== undefined ? [id, nombre.toUpperCase(), activo, Number.isInteger(suc) ? suc : null] : [id, nombre.toUpperCase(), activo]);
  return { ok: true };
});

// ---------- Productos ----------
const PRODUCTO_COLS = `id, codigo, nombre, categoria, unidad, alerta_vencimiento, fecha_vencimiento,
  alerta_cuidado, alerta_frio, nota_alerta, activo, fudo_id, fudo_bar_id, tipo, costo, merma_pct, descripcion, descripcion_pendiente, descripcion_error, fudo_ing_id, fudo_bar_ing_id, gestion_stock, gestion_produccion, codigo_barras,
  (SELECT string_agg(ps.sucursal_id::text, ',') FROM producto_sucursales ps WHERE ps.producto_id = productos.id) AS sucursales_csv,
  CASE WHEN fecha_vencimiento IS NULL THEN NULL ELSE (fecha_vencimiento - CURRENT_DATE) END AS dias_venc`;

function normalizarProducto(r) {
  return {
    ...r,
    id: Number(r.id),
    costo: r.costo === null || r.costo === undefined ? null : Number(r.costo),
    merma_pct: r.merma_pct === null || r.merma_pct === undefined ? 0 : Number(r.merma_pct),
    tipo: r.tipo || 'PRODUCTO',
    alerta_vencimiento: isTrue(r.alerta_vencimiento),
    alerta_cuidado: isTrue(r.alerta_cuidado),
    alerta_frio: isTrue(r.alerta_frio),
    activo: isTrue(r.activo),
    descripcion_pendiente: isTrue(r.descripcion_pendiente),
    gestion_stock: r.gestion_stock === undefined ? true : isTrue(r.gestion_stock),
    gestion_produccion: isTrue(r.gestion_produccion),
    fecha_vencimiento: r.fecha_vencimiento || null,
    dias_venc: r.dias_venc === null || r.dias_venc === '' || r.dias_venc === undefined ? null : Number(r.dias_venc),
    sucursales: r.sucursales_csv ? String(r.sucursales_csv).split(',').map(Number) : [],
    sucursales_csv: undefined,
  };
}

// Por defecto solo productos con gestión de stock (para operar); ?todos=1 trae el maestro completo (Parametrización)
route('GET', '/api/productos', async ({ user, url }) => {
  permitir(user, 'verProductos');
  const todos = url.searchParams.get('todos') === '1' && user.permisos.includes('productos');
  const { rows } = await query(`SELECT ${PRODUCTO_COLS} FROM productos WHERE ${todos ? 'TRUE' : 'gestion_stock'} ${sqlProdSuc(user)} ORDER BY nombre`);
  return rows.map(normalizarProducto);
});

// Cambio masivo de "gestión de stock"
route('POST', '/api/productos/gestion-stock', async ({ user, body }) => {
  permitir(user, 'productos');
  const ids = (Array.isArray(body.ids) ? body.ids : []).map(toInt).filter(Number.isInteger);
  if (!ids.length) fail(400, 'No hay productos seleccionados');
  const { rows } = await query(
    `UPDATE productos SET gestion_stock = $2, gestion_produccion = CASE WHEN $2 THEN gestion_produccion ELSE FALSE END, actualizado_en = now()
     WHERE id = ANY($1::int[]) AND gestion_stock <> $2 RETURNING id`,
    [`{${ids.join(',')}}`, !!body.valor]);
  return { cambiados: rows.length };
});

function datosProducto(body) {
  const codigo = str(body.codigo, 40);
  const nombre = str(body.nombre, 200);
  if (!codigo || !nombre) fail(400, 'Código y nombre son obligatorios');
  return [
    codigo.toUpperCase(), nombre, str(body.categoria, 80), (str(body.unidad, 20) || 'UN').toUpperCase(),
    bool(body.alerta_vencimiento), fechaOk(body.fecha_vencimiento), bool(body.alerta_cuidado), bool(body.alerta_frio),
    str(body.nota_alerta, 500), body.activo === undefined ? true : bool(body.activo),
    bool(body.gestion_produccion) ? true : (body.gestion_stock === undefined || body.gestion_stock === null || body.gestion_stock === '' ? null : bool(body.gestion_stock)),
    body.gestion_produccion === undefined || body.gestion_produccion === null || body.gestion_produccion === '' ? null : bool(body.gestion_produccion),
  ];
}

route('POST', '/api/productos', async ({ user, body }) => {
  permitir(user, 'productos');
  try {
    const { rows } = await query(
      `INSERT INTO productos (codigo, nombre, categoria, unidad, alerta_vencimiento, fecha_vencimiento, alerta_cuidado, alerta_frio, nota_alerta, activo, gestion_stock, gestion_produccion)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,coalesce($11::boolean, TRUE),coalesce($12::boolean, FALSE)) RETURNING id`, datosProducto(body));
    await guardarSucursalesProducto(Number(rows[0].id), body.sucursales);
    if (['PRODUCTO', 'INGREDIENTE'].includes(body.tipo)) await query('UPDATE productos SET tipo = $2 WHERE id = $1', [Number(rows[0].id), body.tipo]);
    if (str(body.descripcion, 2000)) await query('UPDATE productos SET descripcion = $2 WHERE id = $1', [Number(rows[0].id), str(body.descripcion, 2000)]);
    return { id: Number(rows[0].id) };
  } catch (e) {
    if (e.code === '23505' || /duplicate|unique/i.test(e.message)) fail(409, 'Ya existe un producto con ese código');
    throw e;
  }
});

route('PUT', '/api/productos/:id', async ({ user, body, params }) => {
  permitir(user, 'productos');
  const pid = toInt(params.id);
  const { rows: antes } = await query('SELECT descripcion FROM productos WHERE id = $1', [pid]);
  try {
    await query(
      `UPDATE productos SET codigo=$2, nombre=$3, categoria=$4, unidad=$5, alerta_vencimiento=$6, fecha_vencimiento=$7,
       alerta_cuidado=$8, alerta_frio=$9, nota_alerta=$10, activo=$11, gestion_stock=coalesce($12::boolean, gestion_stock),
       gestion_produccion=CASE WHEN coalesce($12::boolean, gestion_stock) = FALSE THEN FALSE ELSE coalesce($13::boolean, gestion_produccion) END, actualizado_en=now() WHERE id=$1`,
      [toInt(params.id), ...datosProducto(body)]);
  } catch (e) {
    if (e.code === '23505' || /duplicate|unique/i.test(e.message)) fail(409, 'Ya existe un producto con ese código');
    throw e;
  }
  await guardarSucursalesProducto(toInt(params.id), body.sucursales);
  if (['PRODUCTO', 'INGREDIENTE'].includes(body.tipo)) await query('UPDATE productos SET tipo = $2 WHERE id = $1', [pid, body.tipo]);
  // Descripción: si cambió, se guarda y se publica en Fudo (GALPON y BAR)
  if (body.descripcion !== undefined) {
    const desc = str(body.descripcion, 2000);
    if ((antes[0] && antes[0].descripcion || null) !== desc) {
      await query('UPDATE productos SET descripcion = $2, descripcion_pendiente = TRUE, descripcion_error = NULL WHERE id = $1', [pid, desc]);
      const fudoRes = await require('./src/fudo').publicarDescripcion(pool, pid);
      return { ok: true, fudo: fudoRes };
    }
  }
  return { ok: true };
});
// Alta rápida (Stock desde texto): crea un producto o ingrediente con lo mínimo, en la sucursal del almacén.
// Si ya existe uno activo con el mismo nombre y tipo, devuelve ese (no duplica).
route('POST', '/api/productos/rapido', async ({ user, body }) => {
  permitir(user, 'productos');
  const nombre = str(body.nombre, 200);
  if (!nombre || nombre.length < 2) fail(400, 'Poné el nombre del producto nuevo');
  const tipo = body.tipo === 'PRODUCTO' ? 'PRODUCTO' : 'INGREDIENTE';
  const unidad = (str(body.unidad, 20) || 'UN').toUpperCase();
  const desc = str(body.descripcion, 2000);
  const normN = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const { rows: ya } = await query(`SELECT id, nombre FROM productos WHERE activo AND tipo = $1 ${sqlProdSuc(user)}`, [tipo]);
  const igual = ya.find((p) => normN(p.nombre) === normN(nombre));
  if (igual) return { id: Number(igual.id), existente: true };
  // Alta en Fudo (solo productos; la API de Fudo no permite crear ingredientes)
  const pedidoFudo = tipo === 'PRODUCTO' && body.fudo && typeof body.fudo === 'object' ? body.fudo : null;
  const cuentasFudo = pedidoFudo ? Object.keys(pedidoFudo).filter((k) => ['galpon', 'bar'].includes(k) && pedidoFudo[k] && pedidoFudo[k].categoria_id) : [];
  const precio = Number(body.precio);
  if (cuentasFudo.length) {
    if (!(precio > 0)) fail(400, `Para crear "${nombre}" en Fudo poné el precio de venta`);
    if (nombre.length > 45) fail(400, `En Fudo el nombre puede tener hasta 45 caracteres: "${nombre}" tiene ${nombre.length}`);
  }
  let sucursal = null;
  if (body.almacen_id != null) { const { rows: a } = await query('SELECT sucursal_id FROM almacenes WHERE id = $1', [toInt(body.almacen_id)]); sucursal = a[0] && a[0].sucursal_id != null ? Number(a[0].sucursal_id) : null; }
  for (let i = 0; i < 5; i++) {
    const codigo = `${tipo === 'INGREDIENTE' ? 'ING' : 'PRD'}-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 36 * 36).toString(36).toUpperCase()}`;
    try {
      const { rows } = await query(`INSERT INTO productos (codigo, nombre, categoria, unidad, activo, tipo, descripcion, gestion_stock) VALUES ($1,$2,$3,$4,TRUE,$5,$6,$7) RETURNING id`,
        [codigo, nombre, 'Nuevos', unidad, tipo, desc, body.gestion_stock === false ? false : true]);
      const id = Number(rows[0].id);
      if (sucursal) await query('INSERT INTO producto_sucursales (producto_id, sucursal_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, sucursal]);
      const fudoRes = {};
      for (const cta of cuentasFudo) {
        const r = await fudo.crearProductoFudo(cta, { nombre, precio, categoriaId: pedidoFudo[cta].categoria_id, descripcion: desc, codigo });
        fudoRes[cta] = r;
        if (r.ok) {
          await query(`UPDATE productos SET ${cta === 'bar' ? 'fudo_bar_id' : 'fudo_id'} = $2, fudo_sync_en = now() WHERE id = $1`, [id, r.id]);
          const suc = await fudo.sucursalDeCuenta(pool, cta);
          if (suc) await query('INSERT INTO producto_sucursales (producto_id, sucursal_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, suc]);
        }
      }
      return { id, codigo, creado: true, fudo: fudoRes };
    } catch (e) { if (!(e.code === '23505' || /duplicate|unique/i.test(e.message))) throw e; }
  }
  fail(500, 'No se pudo generar un código para el producto nuevo');
});
// Cuentas de Fudo con sus categorías de productos (para crear productos nuevos en Fudo)
route('GET', '/api/fudo/categorias', async ({ user }) => {
  permitir(user, 'productos');
  const out = [];
  for (const c of fudo.cuentasTablero()) {
    let categorias = [], error = null;
    try { categorias = await fudo.categoriasProductoFudo(c.id); } catch (e) { error = e.message; }
    out.push({ id: c.id, nombre: c.nombre, sucursal_id: await fudo.sucursalDeCuenta(pool, c.id), categorias, error });
  }
  return { cuentas: out };
});
// Descripciones en lote (Stock desde texto): guarda y publica en Fudo las que cambian
route('POST', '/api/productos/descripciones', async ({ user, body }) => {
  permitir(user, 'productos');
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 200);
  if (!items.length) fail(400, 'No hay descripciones para actualizar');
  const fudoMod = require('./src/fudo'), out = [];
  for (const it of items) {
    const id = toInt(it.producto_id), desc = str(it.descripcion, 2000);
    if (!Number.isInteger(id)) continue;
    const { rows } = await query(`SELECT id, nombre, descripcion FROM productos WHERE id = $1 ${sqlProdSuc(user)}`, [id]);
    if (!rows[0]) { out.push({ id, error: 'Producto inexistente o no visible' }); continue; }
    if ((rows[0].descripcion || null) === desc) { out.push({ id, nombre: rows[0].nombre, cambiada: false }); continue; }
    await query('UPDATE productos SET descripcion = $2, descripcion_pendiente = TRUE, descripcion_error = NULL, actualizado_en = now() WHERE id = $1', [id, desc]);
    out.push({ id, nombre: rows[0].nombre, cambiada: true, fudo: await fudoMod.publicarDescripcion(pool, id) });
  }
  return { resultados: out };
});
// Reintentar publicar la descripción en Fudo
route('POST', '/api/productos/:id/descripcion-fudo', async ({ user, params }) => {
  permitir(user, 'productos');
  return { ok: true, fudo: await require('./src/fudo').publicarDescripcion(pool, toInt(params.id)) };
});
// Sucursales de un producto (si no viene la lista, no se tocan)
async function guardarSucursalesProducto(id, lista) {
  if (!Array.isArray(lista)) return;
  const ids = [...new Set(lista.map(toInt).filter((x) => Number.isInteger(x) && x > 0))];
  await query('DELETE FROM producto_sucursales WHERE producto_id = $1', [id]);
  for (const s of ids) await query('INSERT INTO producto_sucursales (producto_id, sucursal_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, s]);
}

// Importación del maestro: crea o actualiza por código
route('POST', '/api/productos/importar', async ({ user, body }) => {
  permitir(user, 'productos');
  const filas = Array.isArray(body.productos) ? body.productos : [];
  if (!filas.length) fail(400, 'No hay filas para importar');
  return tx(async (client) => {
    let creados = 0, actualizados = 0;
    const errores = [];
    for (let i = 0; i < filas.length; i++) {
      let datos;
      try { datos = datosProducto(filas[i]); } catch (e) { errores.push(`Fila ${i + 2}: ${e.message}`); continue; }
      const { rows } = await client.query(
        `INSERT INTO productos (codigo, nombre, categoria, unidad, alerta_vencimiento, fecha_vencimiento, alerta_cuidado, alerta_frio, nota_alerta, activo, gestion_stock, gestion_produccion)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,coalesce($11::boolean, TRUE),coalesce($12::boolean, FALSE))
         ON CONFLICT (codigo) DO UPDATE SET nombre=EXCLUDED.nombre, categoria=EXCLUDED.categoria, unidad=EXCLUDED.unidad,
           alerta_vencimiento=EXCLUDED.alerta_vencimiento, fecha_vencimiento=EXCLUDED.fecha_vencimiento,
           alerta_cuidado=EXCLUDED.alerta_cuidado, alerta_frio=EXCLUDED.alerta_frio, nota_alerta=EXCLUDED.nota_alerta,
           activo=EXCLUDED.activo, gestion_stock=coalesce($11::boolean, productos.gestion_stock),
           gestion_produccion=coalesce($12::boolean, productos.gestion_produccion), actualizado_en=now()
         RETURNING (xmax = 0) AS insertado`, datos);
      if (isTrue(rows[0].insertado)) creados++; else actualizados++;
    }
    return { creados, actualizados, errores };
  });
});

// ---------- Stock ----------
route('GET', '/api/stock', async ({ user }) => {
  permitir(user, 'verStock');
  const [alm, prods, st, mins] = await Promise.all([
    query('SELECT id, nombre, activo FROM almacenes ORDER BY id'),
    query(`SELECT ${PRODUCTO_COLS} FROM productos WHERE gestion_stock ${sqlProdSuc(user)} ORDER BY nombre`),
    query('SELECT almacen_id, producto_id, cantidad FROM stock WHERE cantidad <> 0'),
    query('SELECT almacen_id, producto_id, minimo FROM stock_minimos'),
  ]);
  const stockMap = {};
  for (const r of st.rows) (stockMap[Number(r.producto_id)] = stockMap[Number(r.producto_id)] || {})[Number(r.almacen_id)] = Number(r.cantidad);
  const minMap = {};
  for (const r of mins.rows) (minMap[Number(r.producto_id)] = minMap[Number(r.producto_id)] || {})[Number(r.almacen_id)] = Number(r.minimo);
  for (const k of Object.keys(stockMap)) for (const a of Object.keys(stockMap[k])) if (!veAlmacen(user, a)) delete stockMap[k][a];
  return {
    almacenes: alm.rows.map((a) => ({ id: Number(a.id), nombre: a.nombre, activo: isTrue(a.activo) })).filter((a) => veAlmacen(user, a.id)),
    productos: prods.rows.map(normalizarProducto).map((p) => {
      const porAlmacen = stockMap[p.id] || {};
      return { ...p, stock: porAlmacen, minimos: minMap[p.id] || {}, total: Object.values(porAlmacen).reduce((x, y) => x + y, 0) };
    }),
  };
});

// Stock mínimo por almacén de un producto
route('GET', '/api/productos/:id/minimos', async ({ user, params }) => {
  permitirAlguno(user, 'verStock', 'productos');
  const { rows } = await query('SELECT almacen_id, minimo FROM stock_minimos WHERE producto_id = $1', [toInt(params.id)]);
  return Object.fromEntries(rows.map((r) => [Number(r.almacen_id), Number(r.minimo)]));
});

route('PUT', '/api/productos/:id/minimos', async ({ user, body, params }) => {
  permitir(user, 'minimos');
  const pid = toInt(params.id);
  const mins = body && typeof body.minimos === 'object' ? body.minimos : {};
  return tx(async (client) => {
    const { rows } = await client.query('SELECT 1 FROM productos WHERE id = $1', [pid]);
    if (!rows[0]) fail(404, 'Producto inexistente');
    for (const [alm, v] of Object.entries(mins)) {
      const almId = toInt(alm);
      const min = v === '' || v === null || v === undefined ? 0 : toInt(v);
      if (!Number.isInteger(almId) || !Number.isInteger(min) || min < 0) fail(400, 'Los mínimos deben ser enteros mayores o iguales a 0');
      exigirAlmacen(user, almId);
      if (min === 0) await client.query('DELETE FROM stock_minimos WHERE almacen_id = $1 AND producto_id = $2', [almId, pid]);
      else await client.query(
        `INSERT INTO stock_minimos (almacen_id, producto_id, minimo) VALUES ($1,$2,$3)
         ON CONFLICT (almacen_id, producto_id) DO UPDATE SET minimo = EXCLUDED.minimo`, [almId, pid, min]);
    }
    return { ok: true };
  });
});

// ---------- Movimientos ----------
route('POST', '/api/movimientos', async ({ user, body }) => {
  const accion = PERMISO_POR_TIPO[body.tipo];
  if (!accion) fail(400, 'Tipo de movimiento inválido');
  permitir(user, accion);
  if (body.tipo === 'RECEPCION') {
    exigirAlmacen(user, body.destino_id, 'destino');
    if (body.proveedor_id !== null && body.proveedor_id !== undefined && body.proveedor_id !== '') {
      const { rows } = await query('SELECT activo FROM proveedores WHERE id = $1', [toInt(body.proveedor_id)]);
      if (!rows[0]) fail(400, 'Proveedor inexistente');
      body.proveedor_id = toInt(body.proveedor_id);
    } else body.proveedor_id = null;
  }
  else exigirAlmacen(user, body.origen_id, 'origen');
  const id = await tx((client) => registrarMovimiento(client, { ...body, usuario_id: user.id, pedido_id: null, oc_id: null }));
  return { id };
});

route('GET', '/api/movimientos', async ({ user, url }) => {
  permitir(user, 'verMovimientos');
  const q = url.searchParams;
  const where = [];
  const params = [];
  const add = (cond, val) => { params.push(val); where.push(cond.replace('?', `$${params.length}`)); };
  if (q.get('tipo')) add('m.tipo = ?', q.get('tipo'));
  if (user.almacenes) where.push(`(m.origen_id = ANY('{${user.almacenes.join(',')}}'::int[]) OR m.destino_id = ANY('{${user.almacenes.join(',')}}'::int[]))`);
  if (q.get('almacen_id')) { params.push(toInt(q.get('almacen_id'))); where.push(`(m.origen_id = $${params.length} OR m.destino_id = $${params.length})`); }
  if (fechaOk(q.get('desde'))) add("m.fecha >= (?::date)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'", q.get('desde'));
  if (fechaOk(q.get('hasta'))) add("m.fecha < ((?::date) + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires'", q.get('hasta'));
  if (q.get('producto_id')) add('EXISTS (SELECT 1 FROM movimiento_items x WHERE x.movimiento_id = m.id AND x.producto_id = ?)', toInt(q.get('producto_id')));
  const { rows } = await query(
    `SELECT m.id, m.tipo, m.fecha, m.referencia, m.observacion, m.pedido_id,
            o.nombre AS origen, d.nombre AS destino, u.nombre AS usuario, pv.nombre AS proveedor,
            (SELECT count(*)::int FROM movimiento_items i WHERE i.movimiento_id = m.id) AS items,
            (SELECT coalesce(sum(CASE WHEN m.tipo = 'PRODUCCION' THEN GREATEST(i.cantidad, 0) ELSE i.cantidad END),0)::int FROM movimiento_items i WHERE i.movimiento_id = m.id) AS unidades
     FROM movimientos m
     LEFT JOIN almacenes o ON o.id = m.origen_id
     LEFT JOIN almacenes d ON d.id = m.destino_id
     JOIN usuarios u ON u.id = m.usuario_id
     LEFT JOIN proveedores pv ON pv.id = m.proveedor_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY m.fecha DESC, m.id DESC LIMIT 500`, params);
  return rows.map((r) => ({ ...r, id: Number(r.id), items: Number(r.items), unidades: Number(r.unidades) }));
});

route('GET', '/api/movimientos/:id', async ({ user, params }) => {
  permitir(user, 'verMovimientos');
  const id = toInt(params.id);
  const { rows } = await query(
    `SELECT m.*, o.nombre AS origen, d.nombre AS destino, u.nombre AS usuario, pv.nombre AS proveedor
     FROM movimientos m LEFT JOIN almacenes o ON o.id = m.origen_id LEFT JOIN almacenes d ON d.id = m.destino_id
     JOIN usuarios u ON u.id = m.usuario_id LEFT JOIN proveedores pv ON pv.id = m.proveedor_id WHERE m.id = $1`, [id]);
  if (!rows[0]) fail(404, 'Movimiento inexistente');
  if (![rows[0].origen_id, rows[0].destino_id].filter(Boolean).some((a) => veAlmacen(user, a))) fail(404, 'Movimiento inexistente');
  const { rows: items } = await query(
    `SELECT i.cantidad, p.codigo, p.nombre, p.unidad FROM movimiento_items i JOIN productos p ON p.id = i.producto_id
     WHERE i.movimiento_id = $1 ORDER BY p.nombre`, [id]);
  return { ...rows[0], items: items.map((i) => ({ ...i, cantidad: Number(i.cantidad) })) };
});

// ---------- Notas de pedido ----------
async function cargarPedidos(whereSql, params) {
  const { rows } = await query(
    `SELECT pe.id, pe.estado, pe.observacion, pe.motivo_rechazo, pe.creado_en, pe.atendido_en,
            pe.origen_id, pe.destino_id, pe.solicitante_id, pe.etapa, pe.etapa_en,
            o.nombre AS origen, d.nombre AS destino, s.nombre AS solicitante, a.nombre AS atendido_por, ea.nombre AS etapa_por
     FROM pedidos pe JOIN almacenes o ON o.id = pe.origen_id JOIN almacenes d ON d.id = pe.destino_id
     JOIN usuarios s ON s.id = pe.solicitante_id LEFT JOIN usuarios a ON a.id = pe.atendido_por LEFT JOIN usuarios ea ON ea.id = pe.etapa_por
     ${whereSql} ORDER BY (pe.estado = 'PENDIENTE') DESC, pe.creado_en DESC LIMIT 300`, params);
  if (!rows.length) return [];
  const ids = rows.map((r) => Number(r.id));
  const { rows: items } = await query(
    `SELECT pi.id, pi.pedido_id, pi.producto_id, pi.cantidad, pi.cantidad_entregada, p.codigo, p.nombre, p.unidad,
            coalesce(st.cantidad, 0) AS disponible_origen
     FROM pedido_items pi JOIN productos p ON p.id = pi.producto_id
     JOIN pedidos pe ON pe.id = pi.pedido_id
     LEFT JOIN stock st ON st.almacen_id = pe.origen_id AND st.producto_id = pi.producto_id
     WHERE pi.pedido_id = ANY($1::int[]) ORDER BY p.nombre`, [`{${ids.join(',')}}`]);
  const porPedido = {};
  for (const it of items) {
    (porPedido[Number(it.pedido_id)] = porPedido[Number(it.pedido_id)] || []).push({
      id: Number(it.id), producto_id: Number(it.producto_id), codigo: it.codigo, nombre: it.nombre, unidad: it.unidad,
      cantidad: Number(it.cantidad), cantidad_entregada: Number(it.cantidad_entregada), disponible_origen: Number(it.disponible_origen),
    });
  }
  return rows.map((r) => ({ ...r, id: Number(r.id), origen_id: Number(r.origen_id), destino_id: Number(r.destino_id), solicitante_id: Number(r.solicitante_id), items: porPedido[Number(r.id)] || [] }));
}

route('GET', '/api/pedidos', async ({ user, url }) => {
  permitir(user, 'verPedidos');
  const estado = url.searchParams.get('estado');
  const where = [];
  const params = [];
  if (user.rol === 'REQUIRENTE') { params.push(user.id); where.push(`pe.solicitante_id = $${params.length}`); }
  if (estado) { params.push(estado); where.push(`pe.estado = $${params.length}`); }
  if (user.almacenes && user.rol !== 'REQUIRENTE') where.push(`(pe.origen_id = ANY('{${user.almacenes.join(',')}}'::int[]) OR pe.destino_id = ANY('{${user.almacenes.join(',')}}'::int[]))`);
  return cargarPedidos(where.length ? 'WHERE ' + where.join(' AND ') : '', params);
});

route('POST', '/api/pedidos', async ({ user, body }) => {
  permitir(user, 'crearPedido');
  return tx(async (client) => {
    const origenId = toInt(body.origen_id);
    const destinoId = toInt(body.destino_id);
    exigirAlmacen(user, destinoId, 'destino');
    await almacenActivo(client, origenId, 'origen');
    await almacenActivo(client, destinoId, 'destino');
    if (origenId === destinoId) fail(400, 'El origen y el destino deben ser distintos');
    if (!Array.isArray(body.items) || !body.items.length) fail(400, 'Agregá al menos un producto');
    const consolidados = new Map();
    for (const it of body.items) {
      const pid = toInt(it.producto_id);
      const cant = toInt(it.cantidad);
      if (!Number.isInteger(pid) || !Number.isInteger(cant) || cant <= 0) fail(400, 'Cada ítem necesita producto y cantidad entera mayor a 0');
      consolidados.set(pid, (consolidados.get(pid) || 0) + cant);
    }
    const { rows } = await client.query(
      'INSERT INTO pedidos (solicitante_id, origen_id, destino_id, observacion) VALUES ($1, $2, $3, $4) RETURNING id',
      [user.id, origenId, destinoId, str(body.observacion, 1000)]);
    const pedidoId = Number(rows[0].id);
    for (const [pid, cant] of consolidados) {
      const { rows: p } = await client.query('SELECT activo, gestion_stock, nombre FROM productos WHERE id = $1', [pid]);
      if (!p[0] || !isTrue(p[0].activo)) fail(400, 'Hay un producto inexistente o inactivo en el pedido');
      if (!isTrue(p[0].gestion_stock)) fail(400, `"${p[0].nombre}" no tiene gestión de stock`);
      await client.query('INSERT INTO pedido_items (pedido_id, producto_id, cantidad) VALUES ($1, $2, $3)', [pedidoId, pid, cant]);
    }
    return { id: pedidoId };
  });
});

async function pedidoPendiente(client, id) {
  const { rows } = await client.query('SELECT * FROM pedidos WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) fail(404, 'Pedido inexistente');
  if (rows[0].estado !== 'PENDIENTE') fail(409, `El pedido ya está ${rows[0].estado}`);
  return rows[0];
}

// Atender: genera la transferencia (permite entregas parciales)
route('POST', '/api/pedidos/:id/atender', async ({ user, body, params }) => {
  permitir(user, 'atenderPedido');
  const id = toInt(params.id);
  return tx(async (client) => {
    const pe = await pedidoPendiente(client, id);
    exigirAlmacen(user, pe.origen_id, 'origen');
    const { rows: items } = await client.query('SELECT id, producto_id, cantidad FROM pedido_items WHERE pedido_id = $1', [id]);
    const entregas = new Map((Array.isArray(body.items) ? body.items : []).map((i) => [toInt(i.item_id), toInt(i.cantidad)]));
    const movItems = [];
    for (const it of items) {
      const itemId = Number(it.id);
      const cant = entregas.has(itemId) ? entregas.get(itemId) : Number(it.cantidad);
      if (!Number.isInteger(cant) || cant < 0) fail(400, 'Cantidades a entregar inválidas');
      await client.query('UPDATE pedido_items SET cantidad_entregada = $2 WHERE id = $1', [itemId, cant]);
      if (cant > 0) movItems.push({ producto_id: Number(it.producto_id), cantidad: cant });
    }
    if (!movItems.length) fail(400, 'No hay cantidades a entregar. Si no se puede atender, rechazá el pedido.');
    const movId = await registrarMovimiento(client, {
      tipo: 'TRANSFERENCIA', origen_id: Number(pe.origen_id), destino_id: Number(pe.destino_id), items: movItems,
      usuario_id: user.id, pedido_id: id, referencia: `Nota de pedido #${id}`, observacion: str(body.observacion, 1000),
    });
    await client.query("UPDATE pedidos SET estado = 'COMPLETADO', atendido_por = $2, atendido_en = now() WHERE id = $1", [id, user.id]);
    return { movimiento_id: movId };
  });
});

route('POST', '/api/pedidos/:id/rechazar', async ({ user, body, params }) => {
  permitir(user, 'atenderPedido');
  const id = toInt(params.id);
  return tx(async (client) => {
    const pe = await pedidoPendiente(client, id);
    if (!veAlmacen(user, pe.origen_id) && !veAlmacen(user, pe.destino_id)) fail(403, 'No tenés acceso a los almacenes de este pedido');
    await client.query("UPDATE pedidos SET estado = 'RECHAZADO', motivo_rechazo = $2, atendido_por = $3, atendido_en = now() WHERE id = $1",
      [id, str(body.motivo, 500), user.id]);
    return { ok: true };
  });
});

// Etapa de una nota de pedido pendiente (tablero Kanban): en preparación o en camino
route('POST', '/api/pedidos/:id/etapa', async ({ user, body, params }) => {
  permitir(user, 'atenderPedido');
  const id = toInt(params.id);
  const etapa = body.etapa == null || body.etapa === '' ? null : String(body.etapa);
  if (etapa && !['PREPARANDO', 'EN_CAMINO'].includes(etapa)) fail(400, 'Etapa inválida');
  return tx(async (client) => {
    const pe = await pedidoPendiente(client, id);
    if (!veAlmacen(user, pe.origen_id) && !veAlmacen(user, pe.destino_id)) fail(403, 'No tenés acceso a los almacenes de este pedido');
    await client.query('UPDATE pedidos SET etapa = $2, etapa_en = now(), etapa_por = $3 WHERE id = $1', [id, etapa, user.id]);
    return { ok: true };
  });
});

route('POST', '/api/pedidos/:id/cancelar', async ({ user, params }) => {
  permitir(user, 'verPedidos');
  const id = toInt(params.id);
  return tx(async (client) => {
    const pe = await pedidoPendiente(client, id);
    if (Number(pe.solicitante_id) !== user.id && user.rol !== 'ADMIN') fail(403, 'Solo quien hizo el pedido puede cancelarlo');
    await client.query("UPDATE pedidos SET estado = 'CANCELADO', atendido_en = now() WHERE id = $1", [id]);
    return { ok: true };
  });
});

// ---------- Compras a proveedores ----------
require('./src/compras')({ route, query, tx, fail, permitir, registrarMovimiento, almacenActivo, isTrue, toInt, str, fechaOk, veAlmacen, exigirAlmacen });

// ---------- Integración Fudo ----------
const fudo = require('./src/fudo');
const { pool } = require('./src/db');
route('GET', '/api/fudo/estado', async ({ user }) => {
  permitirAlguno(user, 'compras', 'productos', 'proveedores');
  const ultimo = {};
  for (const e of ['proveedores', 'productos', 'productos_bar', 'ingredientes', 'ingredientes_bar']) {
    const { rows } = await query('SELECT * FROM fudo_sync_log WHERE entidad = $1 ORDER BY id DESC LIMIT 1', [e]);
    ultimo[e] = rows[0] || null;
  }
  const { rows: v } = await query(`SELECT (SELECT count(*)::int FROM proveedores WHERE fudo_id IS NOT NULL) AS prov,
    (SELECT count(*)::int FROM productos WHERE fudo_id IS NOT NULL) AS prod, (SELECT count(*)::int FROM productos WHERE fudo_bar_id IS NOT NULL) AS prod_bar,
    (SELECT count(*)::int FROM productos WHERE fudo_ing_id IS NOT NULL) AS ing, (SELECT count(*)::int FROM productos WHERE fudo_bar_ing_id IS NOT NULL) AS ing_bar`);
  return {
    configurado: fudo.configurado(), minutos: Number(process.env.FUDO_SYNC_MINUTES ?? 30),
    ultimo: ultimo.proveedores, ultimo_productos: ultimo.productos, ultimos: ultimo,
    vinculados: Number(v[0].prov), vinculados_productos: Number(v[0].prod), vinculados_productos_bar: Number(v[0].prod_bar),
    bar_configurado: fudo.cuentasTablero().some((c) => c.id === 'bar'), ultimo_productos_bar: ultimo.productos_bar,
    vinculados_ingredientes: Number(v[0].ing), vinculados_ingredientes_bar: Number(v[0].ing_bar), ultimo_ingredientes: ultimo.ingredientes, ultimo_ingredientes_bar: ultimo.ingredientes_bar,
  };
});
route('POST', '/api/fudo/sincronizar', async ({ user, url }) => {
  permitirAlguno(user, 'compras', 'productos', 'proveedores');
  if (!fudo.configurado()) fail(400, 'La integración con Fudo no está configurada: cargá FUDO_API_KEY y FUDO_API_SECRET en Render.');
  const entidad = url.searchParams.get('entidad') || 'proveedores';
  if (entidad === 'productos_bar') { try { return await fudo.sincronizarProductosBar(pool, 'MANUAL'); } catch (e) { fail(502, e.message); } }
  if (entidad === 'ingredientes') { try { return await fudo.sincronizarIngredientes(pool, 'MANUAL'); } catch (e) { fail(502, e.message); } }
  if (entidad === 'ingredientes_bar') { try { return await fudo.sincronizarIngredientesBar(pool, 'MANUAL'); } catch (e) { fail(502, e.message); } }
  const fn = entidad === 'productos' ? fudo.sincronizarProductos : fudo.sincronizarProveedores;
  try {
    const r = await fn(pool, 'MANUAL');
    // Al sincronizar productos se sincronizan también los del BAR (si está configurado)
    if (entidad === 'productos' && fudo.cuentasTablero().some((c) => c.id === 'bar')) { try { r.bar = await fudo.sincronizarProductosBar(pool, 'MANUAL'); } catch (e) { r.bar = { error: e.message }; } }
    // ...y los ingredientes de las dos cuentas
    if (entidad === 'productos') {
      try { r.ingredientes = await fudo.sincronizarIngredientes(pool, 'MANUAL'); } catch (e) { r.ingredientes = { error: e.message }; }
      if (fudo.cuentasTablero().some((c) => c.id === 'bar')) { try { r.ingredientes_bar = await fudo.sincronizarIngredientesBar(pool, 'MANUAL'); } catch (e) { r.ingredientes_bar = { error: e.message }; } }
    }
    return r;
  } catch (e) { fail(502, e.message); }
});

// ---------- Consumos desde ventas de Fudo ----------
require('./src/consumos')({ route, query, tx, fail, permitir, registrarMovimiento, almacenActivo, isTrue, toInt, str, pool, veAlmacen, exigirAlmacen });
require('./src/conteos')({ route, query, tx, fail, permitir, permitirAlguno, registrarMovimiento, almacenActivo, isTrue, toInt, str, veAlmacen, exigirAlmacen, sqlAlm, sqlProdSuc });
require('./src/eliminar')({ route, query, tx, fail, toInt });
// Stock desde texto: propone producto/ingrediente y cantidad por renglón
require('./src/texto_stock')({ route, query, fail, permitirAlguno, toInt, exigirAlmacen, sqlProdSuc });
require('./src/fusion')({ route, query, tx, fail, toInt });
require('./src/consumo_personal')({ route, query, fail, permitir, toInt, str, isTrue });

const { calcularTareas } = require('./src/tareas');

// ---------- Vinilito (asistente) ----------
// Ejecuta una ruta de la API desde adentro (Vinilito en modo administrador), con el usuario que la pide
async function ejecutarRuta(method, ruta, body, user) {
  const url = new URL(ruta, 'http://localhost');
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = r.regex.exec(url.pathname); if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const req = { method, headers: { 'user-agent': 'Vinilito', 'x-forwarded-for': '127.0.0.1' }, socket: { remoteAddress: '127.0.0.1' }, rawBody: Buffer.from(JSON.stringify(body || {})) };
    try {
      const data = await r.handler({ req, url, params, body: body || {}, user });
      if (data && data.__raw) return { ok: true, nota: 'La función devuelve un archivo; abrila desde la pantalla correspondiente.' };
      return { ok: true, datos: data };
    } catch (err) {
      if (err instanceof HttpError) return { error: err.message, status: err.status };
      if (err && err.code === '23514') return { error: 'La operación dejaría stock negativo o datos inválidos' };
      return { error: err.message || 'Error interno' };
    }
  }
  return { error: 'No existe esa función (método o ruta)', status: 404 };
}
const listarRutas = () => routes.filter((r) => r.auth).map((r) => ({ metodo: r.method, ruta: r.pattern, handler: r.handler }));
require('./src/vinilito/agente')({ route, query, fail, calcularTareas, fudo, sqlAlm, sqlProdSuc, ejecutarRuta, listarRutas });

// ---------- Producción ----------
require('./src/produccion')({ route, query, tx, fail, permitir, permitirAlguno, almacenActivo, exigirAlmacen, isTrue, toInt, str, veAlmacen, sqlProdSuc });

// ---------- Personal (solicitudes de empleados) ----------
require('./src/personal')({ route, query, tx, fail, permitir, permitirAlguno, isTrue, toInt, str, fechaOk });
require('./src/clima')({ route, query });
const push = require('./src/push');
push.init({ query });
push.registrar({ route, fail, permitir, str, toInt });
const whatsapp = require('./src/whatsapp');
whatsapp.init({ query });
whatsapp.registrar({ route, fail, permitir, isTrue, toInt, str });
require('./src/tablero')({ route, query, fail, permitir });
require('./src/ventas_producto')({ route, query, fail, permitir });
require('./src/bolsa')({ route, query, fail, permitir });
require('./src/avisos')({ route, query, fail, permitir });
require('./src/juego')({ route, query, fail, permitir });
require('./src/checklist')({ route, query, tx, fail, permitir, permitirAlguno, isTrue, toInt, str, fechaOk });
require('./src/programacion')({ route, query, tx, fail, permitir, permitirAlguno, isTrue, toInt, str, fechaOk });

// ---------- CrossChex (reloj de asistencia) ----------
const crosschex = require('./src/crosschex');
crosschex({ route, query, fail, permitir, permitirAlguno, toInt, fechaOk, pool });
require('./src/sueldos')({ route, query, fail, permitir, permitirAlguno, fechaOk, toInt });
require('./src/fichar_qr')({ route, query, fail, permitir, toInt, str });

// ---------- Panel ----------
route('GET', '/api/dashboard', async ({ user }) => {
  const res = { rol: user.rol, pedidos_pendientes: 0, tareas: await calcularTareas(user, { query, fudo, sqlAlm, sqlProdSuc }) };
  if (user.permisos.includes('verCompras') || user.permisos.includes('portalProveedor')) {
    const prov = user.rol === 'PROVEEDOR';
    const { rows } = await query(
      `SELECT estado, count(*)::int AS n FROM ordenes_compra ${prov ? "WHERE proveedor_id = $1 AND estado <> 'BORRADOR'" : ''} GROUP BY estado`,
      prov ? [user.proveedor_id] : []);
    res.oc = Object.fromEntries(rows.map((r) => [r.estado, Number(r.n)]));
  }
  if (!user.permisos.includes('verPedidos')) return res;
  const pend = await query(
    user.rol === 'REQUIRENTE'
      ? "SELECT count(*)::int AS n FROM pedidos WHERE estado = 'PENDIENTE' AND solicitante_id = $1"
      : "SELECT count(*)::int AS n FROM pedidos WHERE estado = 'PENDIENTE'",
    user.rol === 'REQUIRENTE' ? [user.id] : []);
  res.pedidos_pendientes = Number(pend.rows[0].n);
  if (user.permisos.includes('verStock')) {
    const { rows: alm } = await query(
      `SELECT a.id, a.nombre, a.activo,
              count(s.producto_id) FILTER (WHERE s.cantidad > 0)::int AS productos,
              coalesce(sum(s.cantidad), 0)::int AS unidades
       FROM almacenes a LEFT JOIN stock s ON s.almacen_id = a.id GROUP BY a.id ORDER BY a.id`);
    res.almacenes = alm.map((a) => ({ id: Number(a.id), nombre: a.nombre, activo: isTrue(a.activo), productos: Number(a.productos), unidades: Number(a.unidades) }))
      .filter((a) => veAlmacen(user, a.id));
    const { rows: alertas } = await query(
      `SELECT ${PRODUCTO_COLS}, (SELECT coalesce(sum(cantidad),0)::int FROM stock s WHERE s.producto_id = productos.id) AS total
       FROM productos WHERE activo AND gestion_stock AND (alerta_vencimiento OR alerta_cuidado OR alerta_frio) ${sqlProdSuc(user)}
       ORDER BY alerta_vencimiento DESC, fecha_vencimiento NULLS LAST, nombre`);
    res.alertas = alertas.map((a) => ({ ...normalizarProducto(a), total: Number(a.total) }));
    const { rows: ult } = await query(
      `SELECT m.id, m.tipo, m.fecha, o.nombre AS origen, d.nombre AS destino, u.nombre AS usuario
       FROM movimientos m LEFT JOIN almacenes o ON o.id = m.origen_id LEFT JOIN almacenes d ON d.id = m.destino_id
       JOIN usuarios u ON u.id = m.usuario_id
       ${user.almacenes ? `WHERE (m.origen_id = ANY('{${user.almacenes.join(',')}}'::int[]) OR m.destino_id = ANY('{${user.almacenes.join(',')}}'::int[]))` : ''}
       ORDER BY m.fecha DESC, m.id DESC LIMIT 8`);
    res.ultimos = ult.map((m) => ({ ...m, id: Number(m.id) }));
  }
  return res;
});

route('GET', '/healthz', async () => ({ ok: true }), { auth: false });

// ---------- Servidor ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  if (!pathname.startsWith('/api/') && pathname !== '/healthz') {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return serveStatic(req, res, pathname);
  }
  try {
    let match = null;
    let methodMismatch = false;
    for (const r of routes) {
      const m = r.regex.exec(pathname);
      if (!m) continue;
      if (r.method !== req.method) { methodMismatch = true; continue; }
      match = { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
      break;
    }
    if (!match) fail(methodMismatch ? 405 : 404, 'Ruta no encontrada');
    let user = null;
    if (match.r.auth) {
      user = await currentUser(req);
      if (!user) fail(401, 'Sesión vencida o inválida. Ingresá nuevamente.');
      if (user.ver_como && req.method !== 'GET' && pathname !== '/api/logout')
        fail(403, `Estás viendo la aplicación como ${user.nombre}: es solo lectura. Volvé a tu usuario para hacer cambios.`);
    }
    const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : {};
    const data = await match.r.handler({ req, url, params: match.params, body, user });
    if (data && data.__raw) { res.writeHead(200, data.__raw.headers); return res.end(data.__raw.body); }
    sendJson(res, 200, data);
  } catch (err) {
    if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message });
    if (err && err.code === '23514') return sendJson(res, 409, { error: 'La operación dejaría stock negativo o datos inválidos' });
    console.error(err);
    sendJson(res, 500, { error: 'Error interno del servidor' });
  }
});
require('./src/pong')({ route, fail, permitir, server, currentUser });
require('./src/hornos')({ route, fail, permitir, server, currentUser });
require('./src/laberinto')({ route, fail, permitir, server, currentUser });
require('./src/karts')({ route, fail, permitir, server, currentUser });
require('./src/coins')({ route, query, tx, fail, permitir, toInt, str });
const categoriasMod = require('./src/categorias')({ route, query, tx, fail, permitir, toInt, str });
require('./src/costos')({ route, query, tx, fail, permitir, toInt, str });
require('./src/canillas')({ route, query, tx, fail, permitir, toInt, str });
require('./src/reservas')({ route, query, tx, fail, permitir, toInt, str });
require('./src/ventas_semana')({ route, query, tx, fail, permitir, toInt, str });
require('./src/gastos')({ route, query, fail, permitir, toInt, str });
require('./src/kanban')({ route, query, fail, toInt, str });
require('./src/plano_fudo')({ route, query, tx, fail, permitir, toInt });
require('./src/presupuestos')({ route, query, tx, fail, permitir, toInt, str, isTrue });
require('./src/reseteo')({ route, query, tx, fail, verifyPassword });
const parametros = require('./src/parametros');
parametros({ route, query, fail, verifyPassword });
require('./src/finanzas')({ route, query, fail, permitir, toInt, fechaOk });
require('./src/informes')({ route, query, fail, permitir, toInt, fechaOk });
require('./src/wa_agente')({ route, query, fail, permitir, toInt, str });
require('./src/pos')({ route, query, tx, fail, permitir, permitirAlguno, registrarMovimiento, isTrue, toInt, str, pool });


// Prueba única (pedida por el dueño): cambiar en Fudo el precio de "Franco de Aji Picante" (ID 157) a 88888
async function pruebaPrecioFudo() {
  if (!fudo.configurado()) return;
  try {
    const { rows } = await pool.query("INSERT INTO app_config (clave, valor) VALUES ('prueba_precio_fudo_157', $1) ON CONFLICT (clave) DO NOTHING RETURNING clave", [new Date().toISOString()]);
    if (!rows.length) return; // ya se hizo
    const antes = await fudo.fudoGet('/products/157').catch((e) => ({ error: e.message }));
    const a0 = (antes && antes.data && antes.data.attributes) || {};
    console.log('Prueba precio Fudo · antes:', JSON.stringify({ nombre: a0.name, precio: a0.price, error: antes.error }));
    const r = await fudo.cambiarPrecioFudo('157', 88888);
    console.log('Prueba precio Fudo · resultado:', JSON.stringify(r));
    const despues = await fudo.fudoGet('/products/157').catch((e) => ({ error: e.message }));
    const a1 = (despues && despues.data && despues.data.attributes) || {};
    console.log('Prueba precio Fudo · después:', JSON.stringify({ nombre: a1.name, precio: a1.price, error: despues.error }));
    await pool.query("UPDATE app_config SET valor = $1 WHERE clave = 'prueba_precio_fudo_157'", [JSON.stringify({ antes: a0.price, despues: a1.price, ok: r.ok, status: r.intentos.map((i) => i.status) })]);
  } catch (e) { console.error('Prueba precio Fudo · error:', e.message); }
}

console.log(`Iniciando VINILO APP (Node ${process.version})…`);
migrate()
  .then(() => parametros.cargar(query).then((n) => { if (n) console.log(`Integraciones: ${n} ajustes cargados desde la app`); }).catch((e) => console.error('Integraciones:', e.message)))
  // Tarea única (21/12/2026): valores de sueldo pedidos por el dueño. Solo crea la configuración si el empleado no tiene; nunca pisa lo que ya esté cargado.
  .then(() => query(`INSERT INTO sueldo_config (usuario_id, modalidad, valor_hora, sueldo_mensual, horas_mes, notas)
      SELECT u.id, v.modalidad, v.vh, v.sm, 200, v.notas FROM (VALUES
        (8, 'Federico Gago', 'HORA', 6763::numeric, NULL::numeric, NULL),
        (10, 'Juan Pablo Gatti', 'HORA', 6763, NULL, NULL),
        (14, 'Sofia Medina', 'HORA', 6936, 1000000, 'Cuando la tomamos como fija: $1.000.000 por mes (cambiar a Sueldo fijo)'),
        (13, 'Nerea Florido', 'HORA', 6358, NULL, NULL),
        (9, 'Francina Cabral', 'HORA', 6358, NULL, NULL),
        (20, 'Tania Busto', 'HORA', 6358, NULL, NULL),
        (22, 'Fergus Leonard', 'HORA', 5402, NULL, NULL),
        (15, 'Octavio Frias', 'FIJO', NULL, 1200000, NULL),
        (5, 'Agustin Ottaviano', 'FIJO', NULL, 1450000, NULL)
      ) AS v(id, nombre, modalidad, vh, sm, notas) JOIN usuarios u ON u.id = v.id AND u.nombre = v.nombre
      ON CONFLICT (usuario_id) DO NOTHING RETURNING usuario_id`).then((r) => { if (r.rows.length) console.log(`Sueldos: configuración cargada para ${r.rows.length} empleados`); }).catch((e) => console.error('Sueldos (tarea única):', e.message)))
  .then(() => server.listen(PORT, '0.0.0.0', () => {
    console.log(`Vinilo Almacén escuchando en puerto ${PORT}`);
    fudo.iniciarSincronizacionAutomatica(pool);
    crosschex.iniciarSincronizacionAutomatica(pool); push.iniciarProgramador();
    setTimeout(pruebaPrecioFudo, 12000);
  }))
  .catch((err) => { console.error('Error al inicializar la base de datos:', err.message || err); process.exit(1); });
