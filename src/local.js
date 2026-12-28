// Ventas propias (punto de venta de la app) para los tableros, informes y juegos.
// Una "cuenta" es una sucursal: { id: '1', sucursal_id: 1, nombre: 'VINILO BAR' }.
const TZ = 'America/Argentina/Buenos_Aires';
const CORTE = 6; // la jornada arranca a las 6 h: lo vendido de madrugada cuenta para el día anterior
const si = (v) => v === true || v === 't';

function inicioJornada(ahora = new Date()) {
  const fecha = diaDe(ahora);
  return { fecha, desde: inicioDe(fecha) };
}
const diaDe = (f) => new Date(f.getTime() - CORTE * 3600e3).toLocaleDateString('en-CA', { timeZone: TZ });
const inicioDe = (d) => new Date(`${d}T0${CORTE}:00:00-03:00`);

async function cuentas(db) {
  const { rows } = await db.query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY id');
  return rows.map((r) => ({ id: String(r.id), sucursal_id: Number(r.id), nombre: r.nombre }));
}
const cuentasDeUsuario = async (db, user) => (await cuentas(db)).filter((c) => !user.sucursales || user.sucursales.map(Number).includes(c.sucursal_id));

// Ventas del período por hora de apertura. Las abiertas de antes también, con { abiertas: true }
async function ventas(db, suc, desde, hasta = null, { abiertas = false } = {}) {
  const { rows } = await db.query(`SELECT v.id, v.numero, v.tipo, v.estado, v.mesa_id, v.comensales, v.total, v.abierta_en, v.cerrada_en FROM pos_ventas v
    WHERE v.sucursal_id = $1 AND ((v.abierta_en >= $2 AND ($3::timestamptz IS NULL OR v.abierta_en < $3)) ${abiertas ? "OR v.estado IN ('ABIERTA','CUENTA')" : ''}) ORDER BY v.id`, [suc, desde.toISOString(), hasta ? hasta.toISOString() : null]);
  return rows.map((r) => ({ id: String(r.id), numero: Number(r.numero), tipo: r.tipo, anulada: r.estado === 'ANULADA', cerrada_ok: r.estado === 'CERRADA', abierta: r.estado === 'ABIERTA' || r.estado === 'CUENTA',
    total: Number(r.total) || 0, personas: Number(r.comensales) || 0, creada: new Date(r.abierta_en), cerrada: r.cerrada_en ? new Date(r.cerrada_en) : null, mesa: r.mesa_id == null ? null : String(r.mesa_id) }));
}

// Productos vendidos en el período (sin anulados). importe = lo que se cobró, con el descuento de la venta repartido
async function items(db, suc, desde, hasta = null) {
  const { rows } = await db.query(`SELECT i.id, i.producto_id, i.nombre, COALESCE(p.categoria, 'Sin categoría') AS categoria, i.venta_id, i.cantidad, i.precio, i.cortesia, i.creado_en,
      CASE WHEN v.subtotal > 0 THEN GREATEST(0, 1 - v.descuento / v.subtotal) ELSE 1 END AS factor
    FROM pos_venta_items i JOIN pos_ventas v ON v.id = i.venta_id LEFT JOIN productos p ON p.id = i.producto_id
    WHERE v.sucursal_id = $1 AND v.estado <> 'ANULADA' AND i.estado <> 'ANULADO' AND i.creado_en >= $2 AND ($3::timestamptz IS NULL OR i.creado_en < $3) ORDER BY i.id`, [suc, desde.toISOString(), hasta ? hasta.toISOString() : null]);
  return rows.map((r) => { const cantidad = Number(r.cantidad), precio = Number(r.precio);
    return { id: String(r.id), producto: r.producto_id == null ? 'n:' + r.nombre : String(r.producto_id), nombre: r.nombre, categoria: r.categoria, venta: String(r.venta_id), cantidad, precio,
      importe: si(r.cortesia) ? 0 : Math.round(cantidad * precio * Number(r.factor) * 100) / 100, creado: new Date(r.creado_en) }; });
}

module.exports = { TZ, CORTE, inicioJornada, diaDe, inicioDe, cuentas, cuentasDeUsuario, ventas, items };
