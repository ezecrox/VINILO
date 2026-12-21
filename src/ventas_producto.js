// Ventas por producto: lee de Fudo los ítems vendidos en un período (las dos cuentas) y los agrupa por producto y categoría,
// con el promedio por día. La lectura de varios meses puede tardar: corre en segundo plano y la pantalla consulta el avance.
const fudo = require('./fudo');
const { esCancelado } = require('./consumos');
const TZ = 'America/Argentina/Buenos_Aires';
const PAGE = 500;
const CORTE = 6; // la jornada arranca a las 6 h: lo vendido de madrugada cuenta para el día anterior

const diaDe = (f) => new Date(f.getTime() - CORTE * 3600e3).toLocaleDateString('en-CA', { timeZone: TZ });
// Inicio de una jornada (fecha YYYY-MM-DD) a las 6 h de Argentina (UTC-3)
const inicioJornada = (d) => new Date(`${d}T0${CORTE}:00:00-03:00`);

async function leerItems(get, desde, hasta, avance) {
  const items = [], ventas = new Map();
  let incluir = true;
  for (let page = 1; page <= 3000; page++) {
    const params = { 'page[size]': PAGE, 'page[number]': page, sort: '-createdAt' };
    if (incluir) params.include = 'sale';
    let data;
    try { data = await get('/items', params); } catch (e) { if (incluir && /HTTP 400/.test(e.message)) { incluir = false; page--; continue; } throw e; }
    for (const inc of data.included || []) if (inc.type === 'Sale') ventas.set(String(inc.id), inc.attributes || {});
    const lote = Array.isArray(data.data) ? data.data : [];
    let viejo = null;
    for (const it of lote) {
      const f = new Date((it.attributes || {}).createdAt); if (Number.isNaN(f.getTime())) continue;
      viejo = f; if (f >= desde && f < hasta) items.push(it);
    }
    avance(page, viejo);
    if (lote.length < PAGE || (viejo && viejo < desde)) break;
  }
  return { items, ventas };
}

module.exports = function registrarVentasProducto({ route, query, fail, permitir }) {
  const trabajos = new Map(); // clave → { estado, avance, resultado, error, creado }

  async function calcular(t, cuentas, d1, d2) {
    const desde = inicioJornada(d1), hasta = new Date(inicioJornada(d2).getTime() + 24 * 3600e3);
    const dias = Math.round((hasta - desde) / 86400e3);
    const productos = new Map(); const diasConVenta = {};
    for (const cta of cuentas) {
      t.avance = `${cta.nombre}: leyendo productos…`;
      const [prods, cats] = await Promise.all([fudo.listarCon(cta.get, '/products'), fudo.listarCon(cta.get, '/product-categories')]);
      const nomCat = new Map(cats.map((c) => [String(c.id), (c.attributes || {}).name || `Categoría ${c.id}`]));
      const info = new Map(prods.map((p) => { const rel = p.relationships && p.relationships.productCategory && p.relationships.productCategory.data; return [String(p.id), { nombre: (p.attributes || {}).name || `Producto #${p.id}`, categoria: rel ? nomCat.get(String(rel.id)) || 'Sin categoría' : 'Sin categoría' }]; }));
      const leido = await leerItems(cta.get, desde, hasta, (pag, viejo) => { t.avance = `${cta.nombre}: leyendo ventas${viejo ? ` (voy por el ${viejo.toLocaleDateString('es-AR', { timeZone: TZ, day: '2-digit', month: '2-digit' })})` : ''}… página ${pag}`; });
      const dset = new Set();
      for (const it of leido.items) {
        if (esCancelado(it, leido.ventas)) continue;
        const a = it.attributes || {};
        const rel = it.relationships && it.relationships.product && it.relationships.product.data; if (!rel) continue;
        const cant = Number(a.quantity ?? a.amount ?? 1); if (!Number.isFinite(cant) || cant <= 0) continue;
        const dia = diaDe(new Date(a.createdAt)); dset.add(dia);
        const p = info.get(String(rel.id)) || { nombre: a.name || a.productName || `Producto #${rel.id}`, categoria: 'Sin categoría' };
        const k = `${cta.id}|${rel.id}`;
        const x = productos.get(k) || { cuenta: cta.id, cuenta_nombre: cta.nombre, producto: p.nombre, categoria: p.categoria, cantidad: 0, por_dia: {} };
        x.cantidad += cant; x.por_dia[dia] = (x.por_dia[dia] || 0) + cant;
        productos.set(k, x);
      }
      diasConVenta[cta.id] = dset.size;
    }
    return { desde: d1, hasta: d2, dias, dias_con_venta: diasConVenta, cuentas: cuentas.map(({ id, nombre }) => ({ id, nombre })),
      productos: [...productos.values()].sort((a, b) => b.cantidad - a.cantidad), generado: new Date().toISOString() };
  }

  route('POST', '/api/ventas/productos', async ({ user, body }) => {
    permitir(user, 'tablero');
    const re = /^\d{4}-\d{2}-\d{2}$/;
    const d1 = String(body.desde || ''), d2 = String(body.hasta || '');
    if (!re.test(d1) || !re.test(d2) || d1 > d2) fail(400, 'Elegí un período válido');
    if ((inicioJornada(d2) - inicioJornada(d1)) / 86400e3 > 370) fail(400, 'El período puede ser de hasta un año');
    let cuentas = await fudo.cuentasDeUsuario({ query }, user);
    if (body.cuenta && body.cuenta !== 'todas') cuentas = cuentas.filter((c) => c.id === body.cuenta);
    if (!cuentas.length) fail(400, 'No hay cuentas de Fudo configuradas para tu sucursal');
    const clave = `${d1}|${d2}|${cuentas.map((c) => c.id).join(',')}`;
    const prev = trabajos.get(clave);
    if (prev && !body.refrescar && (prev.estado === 'calculando' || (prev.estado === 'listo' && Date.now() - prev.creado < 30 * 60e3))) return { clave, estado: prev.estado };
    const t = { estado: 'calculando', avance: 'Empezando…', creado: Date.now() };
    trabajos.set(clave, t);
    for (const [k, v] of trabajos) if (Date.now() - v.creado > 6 * 3600e3) trabajos.delete(k);
    calcular(t, cuentas, d1, d2).then((r) => { t.estado = 'listo'; t.resultado = r; t.creado = Date.now(); }).catch((e) => { t.estado = 'error'; t.error = e.message; });
    return { clave, estado: t.estado };
  });

  route('GET', '/api/ventas/productos', async ({ user, url }) => {
    permitir(user, 'tablero');
    const t = trabajos.get(url.searchParams.get('clave') || '');
    if (!t) fail(404, 'El cálculo ya no está disponible, volvé a pedirlo');
    if (t.estado === 'error') fail(502, `Fudo: ${t.error}`);
    return t.estado === 'listo' ? { estado: 'listo', ...t.resultado } : { estado: 'calculando', avance: t.avance };
  });
};

module.exports.leerItems = leerItems;
module.exports.inicioJornada = inicioJornada;
module.exports.diaDe = diaDe;
