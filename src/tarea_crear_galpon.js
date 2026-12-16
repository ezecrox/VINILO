// Tarea de una sola vez (pedido del 16/12/2026): crear en el Fudo de VINILO GALPON los productos que quedaron
// pendientes de la lista de precios de diciembre. No cambia nada de la app. Guarda el resultado en app_config.
const fudo = require('./fudo');

const NUEVOS = [
  // [nombre, precio, categoría de Fudo donde ya están los productos de ese tipo]
  ['Pizza de queso deslactosado', 22000, 'Pizzas Napolitanas'],
  ['Pizza de jamón y queso deslactosado', 24500, 'Pizzas Napolitanas'],
  ['Pizza napolitana con queso deslactosado', 23500, 'Pizzas Napolitanas'],
  ['Porción de Fugazzeta rellena con jamón', 6800, 'Pizzas al Molde'],
  ['Irlandés Errante', 14000, 'Tragos'],
  ['Tinto de Verano', 4500, 'Tragos'],
  ['Soft Penicillin', 8000, 'Tragos'],
];
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

async function crear() {
  const cats = await fudo.categoriasProductoFudo('galpon');
  const prods = await fudo.listarCon(fudo.fudoGet, '/products');
  const existentes = new Map(prods.map((p) => [norm((p.attributes || {}).name), p]));
  const out = [];
  for (const [nombre, precio, cat] of NUEVOS) {
    const ya = existentes.get(norm(nombre));
    if (ya) { out.push({ nombre, estado: 'YA_EXISTIA', id: String(ya.id), precio: (ya.attributes || {}).price }); continue; }
    const cs = cats.filter((c) => norm(c.nombre) === norm(cat) || norm(c.nombre.split(' / ').pop()) === norm(cat));
    if (cs.length !== 1) { out.push({ nombre, estado: 'PENDIENTE', nota: `Categoría «${cat}»: ${cs.length} coincidencias`, categorias: cats.map((c) => c.nombre) }); continue; }
    const r = await fudo.crearProductoFudo('galpon', { nombre, precio, categoriaId: cs[0].id });
    if (!r.ok) { out.push({ nombre, estado: 'ERROR', error: r.error }); continue; }
    const d = await fudo.fudoGet(`/products/${r.id}`).catch(() => null);
    const a = (d && d.data && d.data.attributes) || {};
    out.push({ nombre, estado: 'CREADO', id: r.id, categoria: cs[0].nombre, precio: a.price, nombre_fudo: a.name, activo: a.active });
    await new Promise((ok) => setTimeout(ok, 400));
  }
  return out;
}

async function correr(pool) {
  if (!fudo.configurado()) return;
  const clave = 'crear_galpon_dic26';
  const { rows } = await pool.query("INSERT INTO app_config (clave, valor) VALUES ($1, 'en curso') ON CONFLICT (clave) DO NOTHING RETURNING clave", [clave]);
  if (!rows.length) return;
  try { await pool.query('UPDATE app_config SET valor = $2 WHERE clave = $1', [clave, JSON.stringify(await crear())]); }
  catch (e) { await pool.query('UPDATE app_config SET valor = $2 WHERE clave = $1', [clave, JSON.stringify({ error: e.message })]); }
}

module.exports = { correr };
