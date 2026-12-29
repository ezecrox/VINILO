// Carga única: CARTA BARRA GALPÓN (de la carta impresa de diciembre 2026). Corre una sola vez y no pisa nada.
const fs = require('fs'), path = require('path');
const TRAGOS = 'TRAGOS', SIN = 'SIN ALCOHOL', SIEMPRE = 'LOS DE SIEMPRE';
// [id, nombre en Productos (control), sección, nombre en la carta, descripción, precio impreso]
const ITEMS = [
  [100, 'PENICILLIN', TRAGOS, null, 'Jameson, jengibre, miel, limón,\nperfume de single malt ahumado', 13000],
  [66, 'ESPRESSO MARTINI', TRAGOS, null, 'Vodka Skyy, licor de café, café espresso', 13000],
  [95, 'NEGRONI', TRAGOS, null, 'Gin Bulldog, Campari, Cinzano Rosso', 10000],
  [96, 'NEGRONI SBAGLIATO', TRAGOS, 'SBAGLIATO', 'Campari, Cinzano Rosso, Cinzano espumante', 10000],
  [49, 'BOULEVARDIER', TRAGOS, null, 'Wild Turkey, Campari, Cinzano Rosso', 11000],
  [98, 'PALOMA', TRAGOS, null, 'Tequila Espolón, limón, pomelo', 13000],
  [86, 'MARGARITA', TRAGOS, null, 'Tequila Espolón, licor de naranja, lima', 13000],
  [68, 'FUNGI SOUR', TRAGOS, null, 'Jameson, hongo de pino, miel, miso, limón', 13000],
  [102, 'POP STAR MARTINI', TRAGOS, 'POPSTAR MARTINI', 'Vodka Skyy, vainilla, durazno, limón', 13000],
  [99, 'PELUSA', TRAGOS, 'PELUSA DEL 86', 'Gin Bulldog, Campari, Cinzano Rosso, canela, naranja, chocolate, albahaca', 13000],
  [50, 'BRAMBLE DEL GALPON', TRAGOS, 'BRAMBLE DEL GALPÓN', 'Gin, frambuesas, limón, almíbar, crema de frambuesas', 13000],
  [60, 'COLLINS DEL GALPÓN', TRAGOS, null, 'Gin Bulldog, albahaca, pomelo, limón', 13000],
  [108, 'TE DE CAZADOR', TRAGOS, 'TÉ DE CAZADOR', 'Jägermeister, Earl Grey, naranja, limón', 14000],
  [947, 'IRLANDÉS ERRANTE', TRAGOS, null, 'Jameson, jengibre, albahaca y limón', 14000],
  [948, 'TINTO DE VERANO VASO', TRAGOS, 'TINTO DE VERANO', 'Vino tinto, limón, almíbar, frutas y gaseosa de lima-limón', 4500],
  [71, 'GANCIA SIN ALCOHOL', SIN, 'GANCIA 0.0', 'Opción 1: limón y menta\nOpción 2: frutillas y albahaca', 7500],
  [949, 'SOFT PENICILLIN', SIN, null, 'Té de jazmín, jengibre, limón y miel', 8000],
  [61, 'CUBA LIBRE', SIEMPRE, 'Bacardí Cuba Libre', null, 7500],
  [43, 'APEROL SPRITZ', SIEMPRE, 'Aperol Spritz', null, 9500],
  [72, 'GARIBALDI', SIEMPRE, 'Garibaldi', null, 7500],
  [53, 'CAMPARI TONIC', SIEMPRE, 'Campari Tonic', null, 7500],
  [67, 'FERNET BRANCA', SIEMPRE, 'Fernet con coca', null, 9000],
  [70, 'GANCIA CON SPRITE', SIEMPRE, 'Gancia', null, 6000],
  [69, 'GANCIA BATIDO', SIEMPRE, 'Gancia Batido', null, 5500],
  [75, 'GIN TONIC BULLDOG', SIEMPRE, 'Gin Tonic', null, 9000],
  [90, 'MARTINI ROSSO', SIEMPRE, 'Vermut - Martini - Rosso', null, 5000],
  [42, 'AMERICANO', SIEMPRE, 'Americano', null, 5500],
  [91, 'MARTINI TONIC', SIEMPRE, 'Vermut Tonic', null, 6500],
  [41, 'AMARGO OBRERO', SIEMPRE, 'Amargo Obrero', null, 5000],
];
const DISENO = { hoja: 'TIRA', papel: '#faf7f0', texto: '#000000', nombres: '#165f96', acento: '#c0241e', recuadro: '#ffffff', opacidad: 0, columnas: 1, descripciones: true, logo: 'no', titulo: 'BARRA GALPÓN', letra: 'ancha',
  bloques: { __cab: { p: 0, x: 7.3, y: 22, w: 92, e: 0.88, c: 1 }, [TRAGOS]: { p: 0, x: 7.4, y: 80, w: 84.6, e: 0.86, c: 1, g: 17, t: false }, [SIN]: { p: 0, x: 7.4, y: 757, w: 84.6, e: 0.86, c: 1, g: 17 }, [SIEMPRE]: { p: 0, x: 7.4, y: 884, w: 84.6, e: 0.86, c: 1, g: 0 } } };
exports.DISENO = DISENO;
exports.crear = async (pool) => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const { rowCount } = await c.query("INSERT INTO app_config (clave, valor) VALUES ('cp_carta_barra', '1') ON CONFLICT (clave) DO NOTHING"); if (!rowCount) { await c.query('ROLLBACK'); return; }
    const { rows: s } = await c.query("SELECT id FROM sucursales WHERE id = 2 AND nombre ~* 'galp'"); if (!s[0]) throw new Error('no está el local Galpón');
    // Sin canales: es para imprimir y para el QR; no cambia lo que se puede vender en el salón
    const { rows: [k] } = await c.query(`INSERT INTO pos_cartas (sucursal_id, nombre, canales, dias, activa, secciones, diseno, orden) VALUES (2, 'CARTA BARRA GALPÓN', '', '0123456', true, $1, $2, 10) RETURNING id`, [JSON.stringify([TRAGOS, SIN, SIEMPRE]), JSON.stringify(DISENO)]);
    let i = 0;
    for (const [id, control, sec, nom, des, precio] of ITEMS) {
      const { rows: [p] } = await c.query('SELECT p.nombre, pp.precio FROM productos p LEFT JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = 2 WHERE p.id = $1 AND p.activo', [id]);
      if (!p || p.nombre !== control) throw new Error(`el producto ${id} no es ${control}`);
      const dif = Number(p.precio) !== precio; if (dif) console.log(`Carta barra: ${control} dice ${precio} en la carta y ${p.precio} en la app`);
      await c.query('INSERT INTO pos_carta_items (carta_id, producto_id, seccion, orden, precio, nombre, descripcion) VALUES ($1,$2,$3,$4,$5,$6,$7)', [k.id, id, sec, (i += 10), dif ? precio : null, nom, des]);
    }
    await c.query('INSERT INTO pos_carta_fondos (carta_id, mime, b64, version) VALUES ($1, $2, $3, $4)', [k.id, 'image/jpeg', fs.readFileSync(path.join(__dirname, '..', 'db', 'fondo_barra_galpon.jpg')).toString('base64'), Date.now().toString(36)]);
    await c.query('COMMIT'); console.log(`Carta barra galpón creada (id ${k.id})`);
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); console.error('Carta barra galpón:', e.message); } finally { c.release(); }
};
