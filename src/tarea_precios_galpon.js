// Tarea de una sola vez (pedido del 16/12/2026): actualizar precios de venta en el Fudo de VINILO GALPON
// según "Galpon_Precios_Confirmados_Para_IA_Fudo.pdf". No cambia nada de la app.
// Fase PLAN: solo lee Fudo y guarda en app_config qué ficha corresponde a cada renglón (sin escribir).
// Fase APLICAR: cambia el precio de las fichas confirmadas (lista fija de IDs revisada a mano) y guarda el resultado.
const fudo = require('./fudo');

const LISTA = [
  // [categoría, producto, alias en Fudo (separados por /), precio]
  ['Empanadas', 'Carne', 'Carne / Empanada de carne', 4500],
  ['Empanadas', 'Carne picante', 'Carne Picante / Empanada de carne picante', 4500],
  ['Empanadas', 'Verdura y queso', '', 4500],
  ['Empanadas', 'Humita', '', 4500],
  ['Pizzas napolitanas', 'Margherita', '', 22500],
  ['Pizzas napolitanas', 'Muzza Argenta', '', 22500],
  ['Pizzas napolitanas', 'Rúcula y Jamón Serrano', '', 30000],
  ['Pizzas napolitanas', 'Hongos', '', 32000],
  ['Pizzas napolitanas', 'Vegana', '', 24000],
  ['Pizzas napolitanas', 'Griega', '', 29500],
  ['Pizzas napolitanas', 'Napolitana con Ajo', '', 24500],
  ['Pizzas napolitanas', 'Jamón y Pimientos Asados', '', 27500],
  ['Pizzas napolitanas', 'Mortadela con Pistachos', '', 27500],
  ['Pizzas napolitanas', 'Provolone', 'Provolone.', 29500],
  ['Pizzas napolitanas', 'Queso Azul', '', 29500],
  ['Pizzas napolitanas', 'Pepperoni', 'Peperoni', 27500],
  ['Sin TACC', 'Pizza de queso deslactosado', '', 22000],
  ['Sin TACC', 'Pizza de jamón y queso deslactosado', '', 24500],
  ['Sin TACC', 'Pizza napolitana con queso deslactosado', '', 23500],
  ['Sin TACC', 'Pizza 4 quesos', '', 28000],
  ['Cervezas', 'Heineken 330 ml', 'Heineken Porron', 8000],
  ['Cervezas', 'Imperial Cream Stout (lata)', '', 6500],
  ['Cervezas', 'Imperial Roja (lata)', '', 6500],
  ['Cervezas', 'Miller 1 L', 'MILLER 1Lt.', 11500],
  ['Cervezas', 'Imperial IPA (lata)', '', 6500],
  ['Cervezas', 'Michelob Ultra Sin Gluten (porrón)', 'Michelob', 7500],
  ['Coctelería', 'Negroni', '', 10000],
  ['Coctelería', 'Sbagliato', 'Negroni Sbagliato', 10000],
  ['Tragos clásicos', 'Aperol Spritz', '', 9500],
  ['Tragos clásicos', 'Garibaldi', '', 7500],
  ['Tragos clásicos', 'Campari Tonic', '', 7500],
  ['Tragos clásicos', 'Fernet con Coca', 'Fernet', 9000],
  ['Tragos clásicos', 'Gancia Batido', '', 5500],
  ['Tragos clásicos', 'Gin Tonic Bulldog', '', 9000],
  ['Tragos sin alcohol', 'Gancia 0.0 con menta y limón', 'Gancia 0.0 / Gancia Sin Alcohol', 7500],
  ['Tragos sin alcohol', 'Gancia 0.0 con frutillas y albahaca', 'Gancia 0.0 / Gancia Sin Alcohol', 7500],
  // Productos incorporados a la carta: solo si hay una ficha inequívoca
  ['Porciones', 'Porción de Fugazzeta rellena con jamón', '', 6800],
  ['Vinos', 'Andeluna 1300 Torrontés Dulce Natural', '', 17500],
  ['Vinos', 'Chateau Vieux Gran Reserva Tinto 2017', '', 19000],
  ['Cervezas', 'Peroni Nastro Azzurro importada 330 ml', 'Peroni', 8500],
  ['Coctelería', 'Irlandés Errante', '', 14000],
  ['Coctelería', 'Tinto de Verano', '', 4500],
  ['Tragos sin alcohol', 'Soft Penicillin', '', 8000],
];

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const palabras = (s) => norm(s).split(' ').filter((w) => w.length > 2);

async function leerProductos() {
  const [prods, cats] = await Promise.all([fudo.listarCon(fudo.fudoGet, '/products'), fudo.listarCon(fudo.fudoGet, '/product-categories')]);
  const nomCat = new Map(cats.map((c) => [String(c.id), (c.attributes || {}).name || '']));
  return prods.map((p) => {
    const a = p.attributes || {}, rel = p.relationships && p.relationships.productCategory && p.relationships.productCategory.data;
    return { id: String(p.id), nombre: a.name || '', precio: a.price == null ? null : Number(a.price), activo: a.active !== false, categoria: rel ? nomCat.get(String(rel.id)) || '' : '' };
  });
}

async function plan(pool) {
  const ps = await leerProductos();
  const res = LISTA.map(([cat, prod, alias, precio]) => {
    const nombres = [prod, ...alias.split('/').map((x) => x.trim()).filter(Boolean)].map(norm);
    const exactos = ps.filter((p) => nombres.includes(norm(p.nombre)));
    // Parecidos (para revisar a mano): todas las palabras importantes del producto o de un alias están en el nombre
    const parecidos = ps.filter((p) => !exactos.includes(p) && [prod, ...alias.split('/')].some((n) => { const w = palabras(n); return w.length && w.every((x) => norm(p.nombre).split(' ').some((y) => y.startsWith(x.slice(0, 5)))); }));
    const corto = (p) => ({ id: p.id, nombre: p.nombre, categoria: p.categoria, precio: p.precio, activo: p.activo });
    return { cat, prod, alias, precio, exactos: exactos.map(corto), parecidos: parecidos.slice(0, 8).map(corto) };
  });
  const trumpeter = ps.filter((p) => /trumpeter/i.test(p.nombre)).map((p) => ({ id: p.id, nombre: p.nombre, activo: p.activo, precio: p.precio }));
  return { leidos: ps.length, trumpeter, res };
}

// Fichas confirmadas a mano después de revisar el plan: [id de Fudo, precio, renglón del documento]
const CONFIRMADAS = [
  ['13', 4500, 'Empanadas · Carne'], ['14', 4500, 'Empanadas · Carne picante'], ['16', 4500, 'Empanadas · Verdura y queso'], ['17', 4500, 'Empanadas · Humita'],
  ['2', 22500, 'Pizzas · Margherita'], ['8', 22500, 'Pizzas · Muzza Argenta'], ['9', 30000, 'Pizzas · Rúcula y Jamón Serrano'], ['19', 32000, 'Pizzas · Hongos'],
  ['20', 24000, 'Pizzas · Vegana'], ['21', 29500, 'Pizzas · Griega'], ['22', 24500, 'Pizzas · Napolitana con Ajo'], ['24', 27500, 'Pizzas · Jamón y Pimientos Asados'],
  ['25', 27500, 'Pizzas · Mortadela con Pistachos'], ['169', 29500, 'Pizzas · Provolone (alias «Provolone.»)'], ['27', 29500, 'Pizzas · Queso Azul'], ['101', 27500, 'Pizzas · Pepperoni (alias «Peperoni»)'],
  ['110', 28000, 'Sin TACC · Pizza 4 quesos («Pizza 4 quesos SIN TACC»)'],
  ['35', 8000, 'Cervezas · Heineken 330 ml (alias «Heineken Porron»)'], ['36', 6500, 'Cervezas · Imperial Cream Stout (lata)'], ['37', 6500, 'Cervezas · Imperial Roja (lata)'],
  ['54', 11500, 'Cervezas · Miller 1 L (alias «MILLER 1Lt.»)'], ['89', 6500, 'Cervezas · Imperial IPA (lata)'], ['174', 7500, 'Cervezas · Michelob Ultra Sin Gluten (alias «Michelob»)'],
  ['65', 10000, 'Coctelería · Negroni'], ['66', 10000, 'Coctelería · Sbagliato (alias «Negroni Sbagliato»)'],
  ['63', 9500, 'Tragos clásicos · Aperol Spritz'], ['62', 7500, 'Tragos clásicos · Garibaldi'], ['61', 7500, 'Tragos clásicos · Campari Tonic'], ['60', 9000, 'Tragos clásicos · Fernet con Coca (alias «Fernet»)'],
  ['76', 5500, 'Tragos clásicos · Gancia Batido'], ['73', 9000, 'Tragos clásicos · Gin Tonic Bulldog'],
  ['212', 7500, 'Tragos sin alcohol · Gancia 0.0 (las dos opciones comparten la ficha «Gancia Sin Alcohol»)'],
  ['216', 8500, 'Cervezas · Peroni Nastro Azzurro 330 ml (alias «Peroni»)'],
];

async function aplicar(lista = CONFIRMADAS) {
  const ps = new Map((await leerProductos()).map((p) => [p.id, p]));
  const out = [];
  for (const [id, precio, renglon] of lista) {
    const p = ps.get(String(id));
    if (!p) { out.push({ id, renglon, estado: 'PENDIENTE', nota: 'La ficha ya no existe en Fudo' }); continue; }
    if (Number(p.precio) === Number(precio)) { out.push({ id, renglon, nombre: p.nombre, estado: 'YA_CORRECTO', precio }); continue; }
    const r = await fudo.cambiarPrecioFudo(id, precio);
    const despues = await fudo.fudoGet(`/products/${id}`).catch(() => null);
    const pd = despues && despues.data && despues.data.attributes ? Number(despues.data.attributes.price) : null;
    out.push({ id, renglon, nombre: p.nombre, estado: r.ok && pd === Number(precio) ? 'ACTUALIZADO' : 'ERROR', antes: p.precio, despues: pd, status: r.intentos.map((i) => i.status) });
    await new Promise((ok) => setTimeout(ok, 400));
  }
  return out;
}

async function correr(pool) {
  if (!fudo.configurado()) return;
  const paso = async (clave, fn) => {
    const { rows } = await pool.query("INSERT INTO app_config (clave, valor) VALUES ($1, 'en curso') ON CONFLICT (clave) DO NOTHING RETURNING clave", [clave]);
    if (!rows.length) return;
    try { const r = await fn(); await pool.query('UPDATE app_config SET valor = $2 WHERE clave = $1', [clave, JSON.stringify(r)]); console.log(`Tarea ${clave}: lista`); }
    catch (e) { await pool.query('UPDATE app_config SET valor = $2 WHERE clave = $1', [clave, JSON.stringify({ error: e.message })]); console.error(`Tarea ${clave}:`, e.message); }
  };
  await paso('precios_galpon_dic26_plan', () => plan(pool));
  await paso('precios_galpon_dic26_lista', async () => (await leerProductos()).map((p) => [p.id, p.nombre, p.categoria, p.precio, p.activo ? 1 : 0]));
  if (CONFIRMADAS.length) await paso('precios_galpon_dic26_aplicar', aplicar);
  await paso('precios_galpon_dic26_aplicar2', () => aplicar([['213', 17500, 'Vinos · Andeluna 1300 Torrontés Dulce Natural («Andeluna 1300 Torrontes Dulce», única ficha Andeluna)']]));
}

module.exports = { correr };
