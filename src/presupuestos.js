// Presupuestos de eventos: menú por persona armado con productos del maestro.
// El precio por persona sale de los precios de venta (producto_precios) de la sucursal elegida,
// con un ajuste (margen o descuento) y redondeo. El cliente ve un documento lindo en /presupuesto?t=TOKEN.
const crypto = require('crypto');

const n = (v) => Number(v || 0);
const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const si = (v) => v === true || v === 't' || v === 'true' || v === 1;
const NUM_TXT = { 2: 'dos', 3: 'tres', 4: 'cuatro', 5: 'cinco', 6: 'seis' };

// "1 cerveza cada dos comensales", "2 empanadas por persona", "Paté"
function fraseCantidad(c, nombre) {
  c = Number(c) || 1;
  if (Math.abs(c - 1) < 1e-9) return nombre;
  const inv = 1 / c;
  if (c < 1 && Math.abs(inv - Math.round(inv)) < 0.02 && NUM_TXT[Math.round(inv)]) return `1 ${nombre} cada ${NUM_TXT[Math.round(inv)]} comensales`;
  return `${Number.isInteger(c) ? c : c.toLocaleString('es-AR')} ${nombre} por persona`;
}
// Cantidad fija para todo el evento: "Torta de cumpleaños", "Pizza muzzarella (10 en total)"
const fraseFija = (c, nombre) => (Math.abs(Number(c) - 1) < 1e-9 ? nombre : `${nombre} (${Number.isInteger(Number(c)) ? c : Number(c).toLocaleString('es-AR')} en total)`);
const punto = (s) => (/[.!?…:)]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

/** Calcula costo por línea y precio por persona. precios: Map(producto_id → { nombre, precio }) */
function calcular(p, precios) {
  const personas = Math.max(1, Number(p.personas) || 1);
  let subtotal = 0; const avisos = [];
  const crudas = (Array.isArray(p.secciones) ? p.secciones : []).map((s) => ({
    titulo: String(s.titulo || '').slice(0, 60),
    lineas: (Array.isArray(s.lineas) ? s.lineas : []).map((l) => {
      const tipo = ['PRODUCTO', 'ELECCION', 'TEXTO'].includes(l.tipo) ? l.tipo : 'TEXTO';
      const cant = Number(l.cantidad) > 0 ? Number(l.cantidad) : 1;
      const prods = (Array.isArray(l.productos) ? l.productos : []).map((id) => ({ id: Number(id), ...(precios.get(Number(id)) || {}) }));
      for (const x of prods) if (x.precio == null) avisos.push(`"${x.nombre || 'Producto ' + x.id}" no tiene precio en el maestro`);
      const conPrecio = prods.filter((x) => x.precio != null).map((x) => n(x.precio));
      let unit = 0;
      if (tipo === 'PRODUCTO') unit = conPrecio[0] || 0;
      if (tipo === 'ELECCION' && conPrecio.length) unit = l.modo === 'MAXIMO' ? Math.max(...conPrecio) : conPrecio.reduce((a, b) => a + b, 0) / conPrecio.length;
      const fija = !!l.fija;
      let pp = fija ? (unit * cant) / personas : unit * cant;
      if (tipo === 'TEXTO') pp = n(l.precio) + n(l.fijo) / personas;
      subtotal += pp;
      let texto = String(l.texto || '').trim();
      if (tipo === 'PRODUCTO' && !texto) texto = (fija ? fraseFija : fraseCantidad)(cant, prods[0] ? prods[0].nombre || '' : '');
      if (tipo === 'ELECCION') { const lista = prods.map((x) => x.nombre).filter(Boolean).join(' / '); texto = `${texto || (fija ? (cant === 1 ? '1 a elección' : `${cant} a elección (en total)`) : cant === 1 ? 'A elección' : fraseCantidad(cant, 'a elección'))}: ${lista}`; }
      return { tipo, texto: texto ? punto(texto) : '', destacado: !!l.destacado, por_persona: r2(pp) };
    }),
  }));
  const porLinea = crudas.map((s) => s.lineas.map((l) => l.por_persona));
  const secciones = crudas.map((s) => ({ titulo: s.titulo, lineas: s.lineas.filter((l) => l.texto) })).filter((s) => s.titulo || s.lineas.length);
  const conAjuste = subtotal * (1 + n(p.ajuste_pct) / 100);
  const red = Math.max(1, Number(p.redondeo) || 1);
  const calc = Math.ceil(conAjuste / red - 1e-9) * red;
  const final = p.precio_manual != null && p.precio_manual !== '' ? r2(n(p.precio_manual)) : calc;
  return { secciones, por_linea: porLinea, costo: r2(subtotal), con_ajuste: r2(conAjuste), calculado: calc, final, total: r2(final * personas), personas, avisos: [...new Set(avisos)] };
}

module.exports = function registrarPresupuestos({ route, query, tx, fail, permitir, toInt, str, isTrue }) {
  async function preciosDe(suc) {
    // Precio de la sucursal elegida; si no tiene, el más alto de las otras sucursales
    const { rows } = await query(`SELECT p.id, p.nombre, p.categoria, COALESCE(pp.precio, (SELECT MAX(x.precio) FROM producto_precios x WHERE x.producto_id = p.id)) AS precio,
        pp.precio IS NULL AS de_otra FROM productos p LEFT JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = $1
      WHERE p.activo AND p.tipo <> 'INGREDIENTE' ORDER BY p.categoria NULLS LAST, p.nombre`, [suc || 0]);
    return rows.map((r) => ({ id: Number(r.id), nombre: r.nombre, categoria: r.categoria || 'Varios', precio: r.precio == null ? null : n(r.precio), de_otra: si(r.de_otra) && r.precio != null }));
  }
  const mapa = (lista) => new Map(lista.map((x) => [x.id, x]));
  const salida = (r, calc) => ({ ...r, id: Number(r.id), numero: Number(r.numero), personas: Number(r.personas), sucursal_id: r.sucursal_id && Number(r.sucursal_id), ajuste_pct: n(r.ajuste_pct), redondeo: Number(r.redondeo),
    precio_manual: r.precio_manual == null ? null : n(r.precio_manual), precio_calc: r.precio_calc == null ? null : n(r.precio_calc), precio_final: r.precio_final == null ? null : n(r.precio_final),
    mostrar_total: si(r.mostrar_total), validez_dias: Number(r.validez_dias), secciones: typeof r.secciones === 'string' ? JSON.parse(r.secciones) : r.secciones, fecha_evento: r.fecha_evento ? String(r.fecha_evento).slice(0, 10) : null, calculo: calc });
  function datos(b) {
    const cliente = str(b.cliente, 120); if (!cliente) fail(400, 'Poné el nombre del cliente o del evento');
    const secciones = (Array.isArray(b.secciones) ? b.secciones : []).slice(0, 20).map((s) => ({
      titulo: String(s.titulo || '').slice(0, 60),
      lineas: (Array.isArray(s.lineas) ? s.lineas : []).slice(0, 40).map((l) => ({
        tipo: ['PRODUCTO', 'ELECCION', 'TEXTO'].includes(l.tipo) ? l.tipo : 'TEXTO', productos: (Array.isArray(l.productos) ? l.productos : []).map(Number).filter(Number.isInteger).slice(0, 15),
        fija: !!l.fija, cantidad: l.fija ? Math.max(1, Math.min(5000, Math.round((Number(l.cantidad) || 1) * 100) / 100)) : Math.max(0.01, Math.min(50, Number(l.cantidad) || 1)), texto: String(l.texto || '').slice(0, 300), modo: l.modo === 'MAXIMO' ? 'MAXIMO' : 'PROMEDIO',
        precio: Math.max(0, n(l.precio)), fijo: Math.max(0, n(l.fijo)), destacado: !!l.destacado })),
    }));
    return {
      sucursal_id: b.sucursal_id ? toInt(b.sucursal_id) : null, cliente, contacto: str(b.contacto, 120), ocasion: str(b.ocasion, 120),
      fecha_evento: /^\d{4}-\d{2}-\d{2}$/.test(String(b.fecha_evento || '')) ? b.fecha_evento : null, hora: str(b.hora, 10), personas: Math.max(1, Math.min(5000, toInt(b.personas) || 20)),
      secciones, ajuste_pct: Math.max(-90, Math.min(500, n(b.ajuste_pct))), redondeo: [1, 10, 50, 100, 500, 1000, 5000].includes(toInt(b.redondeo)) ? toInt(b.redondeo) : 500,
      precio_manual: b.precio_manual === '' || b.precio_manual == null ? null : Math.max(0, r2(n(b.precio_manual))), mostrar_total: isTrue(b.mostrar_total) || b.mostrar_total === undefined,
      nota_pie: str(b.nota_pie, 1500), validez_dias: Math.max(1, Math.min(365, toInt(b.validez_dias) || 15)),
      estado: ['BORRADOR', 'ENVIADO', 'ACEPTADO', 'RECHAZADO'].includes(b.estado) ? b.estado : 'BORRADOR',
    };
  }

  route('GET', '/api/presupuestos', async ({ user }) => {
    permitir(user, 'presupuestos');
    const { rows } = await query(`SELECT p.id, p.numero, p.cliente, p.ocasion, p.fecha_evento, p.personas, p.precio_final, p.estado, p.token, p.actualizado_en, s.nombre AS sucursal, u.nombre AS autor
      FROM presupuestos p LEFT JOIN sucursales s ON s.id = p.sucursal_id LEFT JOIN usuarios u ON u.id = p.creado_por ORDER BY p.id DESC LIMIT 500`);
    return rows.map((r) => ({ ...r, id: Number(r.id), numero: Number(r.numero), personas: Number(r.personas), precio_final: r.precio_final == null ? null : n(r.precio_final), fecha_evento: r.fecha_evento ? String(r.fecha_evento).slice(0, 10) : null }));
  });
  route('GET', '/api/presupuestos/productos', async ({ user, url }) => {
    permitir(user, 'presupuestos');
    return preciosDe(toInt(url.searchParams.get('suc')));
  });
  route('GET', '/api/presupuestos/sucursales', async ({ user }) => {
    permitir(user, 'presupuestos');
    const { rows } = await query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY id');
    return rows.map((r) => ({ id: Number(r.id), nombre: r.nombre }));
  });
  route('GET', '/api/presupuestos/:id', async ({ user, params }) => {
    permitir(user, 'presupuestos');
    const { rows } = await query('SELECT * FROM presupuestos WHERE id = $1', [toInt(params.id)]); if (!rows[0]) fail(404, 'Presupuesto inexistente');
    const r = rows[0];
    return salida(r, calcular(salida(r), mapa(await preciosDe(r.sucursal_id))));
  });
  // Calcular sin guardar (vista previa mientras se edita)
  route('POST', '/api/presupuestos/calcular', async ({ user, body }) => {
    permitir(user, 'presupuestos');
    const d = datos({ ...body, cliente: body.cliente || '—' });
    return calcular(d, mapa(await preciosDe(d.sucursal_id)));
  });
  async function guardar(db, id, d, user) {
    const calc = calcular(d, mapa(await preciosDe(d.sucursal_id)));
    const vals = [d.sucursal_id, d.cliente, d.contacto, d.ocasion, d.fecha_evento, d.hora, d.personas, JSON.stringify(d.secciones), d.ajuste_pct, d.redondeo, d.precio_manual, calc.calculado, calc.final, d.mostrar_total, d.nota_pie, d.validez_dias, d.estado];
    if (id) {
      const { rows } = await db.query(`UPDATE presupuestos SET sucursal_id=$2, cliente=$3, contacto=$4, ocasion=$5, fecha_evento=$6, hora=$7, personas=$8, secciones=$9, ajuste_pct=$10, redondeo=$11, precio_manual=$12, precio_calc=$13, precio_final=$14,
        mostrar_total=$15, nota_pie=$16, validez_dias=$17, estado=$18, actualizado_en=now() WHERE id=$1 RETURNING *`, [id, ...vals]);
      if (!rows[0]) fail(404, 'Presupuesto inexistente');
      return salida(rows[0], calc);
    }
    await db.query("SELECT pg_advisory_xact_lock(hashtext('presupuestos'))");
    const { rows: nx } = await db.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM presupuestos');
    const { rows } = await db.query(`INSERT INTO presupuestos (sucursal_id, cliente, contacto, ocasion, fecha_evento, hora, personas, secciones, ajuste_pct, redondeo, precio_manual, precio_calc, precio_final, mostrar_total, nota_pie, validez_dias, estado, numero, token, creado_por)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`, [...vals, Number(nx[0].n), crypto.randomBytes(16).toString('hex'), user.id]);
    return salida(rows[0], calc);
  }
  route('POST', '/api/presupuestos', async ({ user, body }) => { permitir(user, 'presupuestos'); return tx((db) => guardar(db, null, datos(body), user)); });
  route('PUT', '/api/presupuestos/:id', async ({ user, params, body }) => { permitir(user, 'presupuestos'); return tx((db) => guardar(db, toInt(params.id), datos(body), user)); });
  route('POST', '/api/presupuestos/:id/duplicar', async ({ user, params }) => {
    permitir(user, 'presupuestos');
    const { rows } = await query('SELECT * FROM presupuestos WHERE id = $1', [toInt(params.id)]); if (!rows[0]) fail(404, 'Presupuesto inexistente');
    const o = salida(rows[0]);
    return tx((db) => guardar(db, null, datos({ ...o, cliente: `${o.cliente} (copia)`, estado: 'BORRADOR' }), user));
  });
  route('DELETE', '/api/presupuestos/:id', async ({ user, params }) => {
    permitir(user, 'presupuestos');
    await query('DELETE FROM presupuestos WHERE id = $1', [toInt(params.id)]);
    return { ok: true };
  });
  // Documento para el cliente (sin costos internos)
  route('GET', '/api/presupuesto-publico/:token', async ({ params }) => {
    const { rows } = await query(`SELECT p.*, s.nombre AS local, s.direccion AS local_dir FROM presupuestos p LEFT JOIN sucursales s ON s.id = p.sucursal_id WHERE p.token = $1`, [String(params.token).slice(0, 40)]);
    if (!rows[0]) fail(404, 'Presupuesto inexistente');
    const r = salida(rows[0]);
    const calc = calcular(r, mapa(await preciosDe(r.sucursal_id)));
    return { numero: r.numero, cliente: r.cliente, ocasion: r.ocasion, fecha_evento: r.fecha_evento, hora: r.hora, personas: r.personas, local: rows[0].local, local_dir: rows[0].local_dir,
      secciones: calc.secciones.map((s) => ({ titulo: s.titulo, lineas: s.lineas.map((l) => ({ texto: l.texto, destacado: l.destacado })) })),
      precio_persona: r.precio_final, total: r.mostrar_total ? r2(r.precio_final * r.personas) : null, nota_pie: r.nota_pie, validez_dias: r.validez_dias, emitido: String(r.actualizado_en || r.creado_en) };
  }, { auth: false });
};
module.exports.calcular = calcular;
module.exports.fraseCantidad = fraseCantidad;
