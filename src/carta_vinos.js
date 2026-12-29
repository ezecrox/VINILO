// Carga única: CARTA VINOS GALPÓN (de la carta impresa de diciembre 2026). Corre una sola vez y no pisa nada.
const fs = require('fs'), path = require('path');
const VI = 'VINOS';
// [id, nombre en Productos (control), nombre en la carta, precio impreso]
const ITEMS = { [VI]: [[118, 'COPA DE VINO', 'Copa de vino', 6000], [130, 'ANDELUNA RAÍCES MALBEC', 'Andeluna Raíces Malbec', 19000], [112, 'ANDELUNA 1300 TORRONTES DULCE', 'Andeluna 1300 Torrontés Dulce Natural', 17500], [937, 'CHATEAU VIEX GRAN RESERVA TINTO 2017', 'Chateau Vieux Gran Reserva Tinto 2017', 19000], [140, 'TRIVENTO BRUT NATURE', 'Trivento Brut Nature', 39000], [143, 'TRIVENTO GOLDEN RESERVE MALBEC', 'Trivento Golden Reserve Malbec', 29800], [142, 'TRIVENTO GOLDEN RESERVE CABERNET FRANC', 'Trivento Golden Reserve Cabernet Franc', 31500], [145, 'TRIVENTO RESERVE MALBEC', 'Trivento Reserve Malbec', 18500], [147, 'TRIVENTO RESERVE RED BLEND', 'Trivento Reserve Mezcla Tinta', 22500], [144, 'TRIVENTO RESERVE CABERNET SAUVIGNON', 'Trivento Reserve Cabernet Sauvignon', 18500], [146, 'TRIVENTO RESERVE WHITE MALBEC', 'Trivento Reserve Malbec White', 18500], [149, 'TRUMPETER RESERVE CHARDONNAY', 'Trumpeter Reserve Chardonnay', 24000], [120, 'COQUENA TORRONTES', 'Coquena Torrontés, Bodega Yacochuya', 19800], [151, 'ZUCCARDI MALBEC', 'Zuccardi Malbec', 24000], [124, 'HINOJOSA GRAN RESERVA MALBEC', 'Hinojosa Malbec Gran Reserva', 36000], [116, 'CONO SUR RESERVA ESPECIAL CARMENERE', 'Cono Sur Reserva Especial Carmenere', 32500], [117, 'CONO SUR RESERVA ESPECIAL PINOT NOIR', 'Cono Sur Reserva Especial Pinot Noir', 32500], [127, 'NUMINA MALBEC', 'Numina Malbec', 28500], [132, 'SALENTEIN BARREL BLEND MALBEC-CABERNET FRANC', 'Salentein Barrel Blend Malbec/Cabernet Franc', 19800], [136, 'SALENTEIN RESERVA CABERNET', 'Salentein Reserva Cabernet Sauvignon', 26800], [131, 'SALENTEIN', 'Salentein Reserva Cabernet Franc\nSalentein Reserva Chardonnay\nSalentein Reserva Malbec', 26800], [137, 'SALENTEIN RESERVA MERLOT', 'Salentein Reserva Merlot', 26800], [134, 'SALENTEIN PRIMUS CHARDONNAY', 'Salentein Primus Chardonnay', 50000], [135, 'SALENTEIN PRIMUS PINOT NOIR', 'Salentein Primus Pinot Noir', 65500], [18, 'YACOCHUYA 2023', '★ Yacochuya 2023', 99000]] };
const DISENO = { hoja: 'TIRA', papel: '#faf5ed', texto: '#000000', nombres: '#165f96', acento: '#c0241e', recuadro: '#ffffff', opacidad: 0, columnas: 1, descripciones: true, logo: 'no', titulo: 'VINOS', letra: 'fuerte', fondoweb: false,
  bloques: { __cab: { p: 0, x: 7.7, y: 258, w: 45, e: 0.85, c: 1 }, [VI]: { p: 0, x: 6.75, y: 304, w: 92.4, e: 1.05, c: 1, g: 3.5, t: false } } };
exports.crear = async (pool) => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const { rowCount } = await c.query("INSERT INTO app_config (clave, valor) VALUES ('cp_carta_vinos', '1') ON CONFLICT (clave) DO NOTHING"); if (!rowCount) { await c.query('ROLLBACK'); return; }
    const { rows: s } = await c.query("SELECT id FROM sucursales WHERE id = 2 AND nombre ~* 'galp'"); if (!s[0]) throw new Error('no está el local Galpón');
    // Sin canales: es para imprimir y para el QR; no cambia lo que se puede vender en el salón
    const { rows: [k] } = await c.query(`INSERT INTO pos_cartas (sucursal_id, nombre, canales, dias, activa, secciones, diseno, orden) VALUES (2, 'CARTA VINOS GALPÓN', '', '0123456', true, $1, $2, 15) RETURNING id`, [JSON.stringify(Object.keys(ITEMS)), JSON.stringify(DISENO)]);
    let i = 0;
    for (const [sec, its] of Object.entries(ITEMS)) for (const [id, control, nom, precio, des] of its) {
      const { rows: [p] } = await c.query('SELECT p.nombre, p.descripcion, pp.precio FROM productos p LEFT JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = 2 WHERE p.id = $1 AND p.activo', [id]);
      if (!p || p.nombre !== control) throw new Error(`el producto ${id} no es ${control}`);
      const dif = Number(p.precio) !== precio; if (dif) console.log(`Carta vinos: ${control} dice ${precio} en la carta y ${p.precio} en la app`);
      // '' = sin descripción en esta carta, aunque el producto tenga
      await c.query('INSERT INTO pos_carta_items (carta_id, producto_id, seccion, orden, precio, nombre, descripcion) VALUES ($1,$2,$3,$4,$5,$6,$7)', [k.id, id, sec, (i += 10), dif ? precio : null, nom, des || '']);
    }
    for (const p of [0]) await c.query('INSERT INTO pos_carta_fondos (carta_id, pagina, mime, b64, version) VALUES ($1, $2, $3, $4, $5)', [k.id, p, 'image/png', fs.readFileSync(path.join(__dirname, '..', 'db', 'fondo_vinos.png')).toString('base64'), Date.now().toString(36)]);
    await c.query('COMMIT'); console.log(`Carta vinos creada (id ${k.id}, ${i / 10} productos)`);
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); console.error('Carta vinos:', e.message); } finally { c.release(); }
};
