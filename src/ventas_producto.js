// Ventas por producto: lo vendido en la app en un período, por producto y categoría, con el promedio por día.
const V = require('./local');

module.exports = function registrarVentasProducto({ route, query, fail, permitir }) {
  const db = { query };
  route('GET', '/api/ventas/productos', async ({ user, url }) => {
    permitir(user, 'tablero');
    const re = /^\d{4}-\d{2}-\d{2}$/, d1 = url.searchParams.get('desde') || '', d2 = url.searchParams.get('hasta') || '', cual = url.searchParams.get('cuenta');
    if (!re.test(d1) || !re.test(d2) || d1 > d2) fail(400, 'Elegí un período válido');
    const desde = V.inicioDe(d1), hasta = new Date(V.inicioDe(d2).getTime() + 24 * 3600e3), dias = Math.round((hasta - desde) / 86400e3);
    if (dias > 371) fail(400, 'El período puede ser de hasta un año');
    let cuentas = await V.cuentasDeUsuario(db, user); if (cual && cual !== 'todas') cuentas = cuentas.filter((c) => c.id === cual);
    if (!cuentas.length) fail(403, 'No tenés acceso a ese local');
    const productos = new Map(), conVenta = {};
    for (const c of cuentas) {
      const ds = new Set();
      for (const it of await V.items(db, c.sucursal_id, desde, hasta)) {
        const dia = V.diaDe(it.creado), k = `${c.id}|${it.producto}`; ds.add(dia);
        const x = productos.get(k) || { cuenta: c.id, cuenta_nombre: c.nombre, producto: it.nombre, categoria: it.categoria, cantidad: 0, importe: 0, por_dia: {} };
        x.cantidad += it.cantidad; x.importe += it.importe; x.por_dia[dia] = (x.por_dia[dia] || 0) + it.cantidad; productos.set(k, x);
      }
      conVenta[c.id] = ds.size;
    }
    return { desde: d1, hasta: d2, dias, dias_con_venta: conVenta, cuentas: cuentas.map(({ id, nombre }) => ({ id, nombre })), productos: [...productos.values()].sort((a, b) => b.cantidad - a.cantidad), generado: new Date().toISOString() };
  });
};
