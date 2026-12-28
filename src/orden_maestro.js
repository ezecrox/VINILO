// TEMPORAL (una sola vez, solo app nueva): ordena el maestro de productos e ingredientes. Pedido del 28/12/2026. Antes guarda todo en el esquema "respaldo".
const CLAVE = 'orden_maestro_20261228';
// [queda, se une]: el mismo artículo cargado una vez por local con otro nombre
const UNIR = [[24, 717], [25, 610], [26, 611], [32, 734], [34, 716], [36, 719], [37, 938], [8, 294], [12, 295], [9, 297],
  [44, 663], [46, 730], [54, 551], [80, 460], [82, 448], [111, 669], [51, 398], [52, 423], [94, 425], [86, 590], [67, 393],
  [130, 728], [133, 724], [132, 721], [148, 621], [152, 207],
  // ingredientes (queda el del Bar, que ya está en litros)
  [865, 776], [893, 777], [867, 772], [888, 789], [891, 773], [879, 774], [902, 804], [883, 790], [877, 779], [880, 775], [877, 921]];
// No son productos de la carta: quedan inactivos (no se borran). Los de Pedidos Ya van aparte, por categoría
const INACTIVOS = [199, 197, 198, 164, 677, 323, 562];
const A_ING = { 923: 'BEBIDAS ALCOHÓLICAS', 924: 'BEBIDAS ALCOHÓLICAS', 921: 'BEBIDAS ALCOHÓLICAS', 922: 'BEBIDAS ALCOHÓLICAS', 925: 'ALMACÉN', 926: 'BEBIDAS SIN ALCOHOL', 927: 'BEBIDAS SIN ALCOHOL' };
const A_VINOS = [918, 919, 920];
const NOMBRES = {
  21: 'HEINEKEN 1 L', 22: 'IMPERIAL CREAM STOUT LATA', 23: 'IMPERIAL ROJA LATA', 24: 'GROLSCH RUBIA 925 ML', 25: 'HEINEKEN 330 ML', 26: 'HEINEKEN SIN ALCOHOL 330 ML', 27: 'IMPERIAL GOLDEN 1 L', 28: 'IMPERIAL IPA LATA',
  29: 'NEIPA CAPITÁN NELSON LATA', 30: 'NEIPA CITRA A CIEGAS LATA', 31: 'NEPA FRUTA 40 LATA', 32: 'STRANGE NEPA MANOS FRESCAS LATA', 34: 'MILLER 1 L', 36: 'STELLA ARTOIS 330 ML', 37: 'STELLA ARTOIS 975 ML', 39: 'VEO DOBLE',
  941: 'CORONA 330 ML', 389: 'CORONA 710 ML', 681: 'BEERDIER HAZY IPA LATA', 754: 'HEINEKEN SIN ALCOHOL LATA', 755: 'JUGUETES PERDIDOS HOPPY SAISON', 702: 'BEERDIER IMPERIAL STOUT LATA', 757: 'JUGUETES PERDIDOS KELLER KLAN',
  739: 'BEERDIER LAGER', 933: 'LA SALTENSE 473 ML', 710: 'MICHELOB LATA', 746: 'OTRA RONDA LAGER', 940: 'BEERDIER PORTER LATA', 709: 'QUILMES LATA', 756: 'JUGUETES PERDIDOS SAISON MARACUYÁ', 713: 'STELLA ARTOIS 710 ML',
  729: 'STELLA ARTOIS PURE GOLD 330 ML', 493: 'BEERDIER VEO DOBLE LATA', 701: 'BEERDIER WEST COAST LATA',
  3: 'AGUA SABORIZADA PERA', 641: 'COCA-COLA LATA', 8: 'COCA-COLA ZERO', 639: 'COCA-COLA ZERO LATA', 9: 'FANTA NARANJA ZERO', 603: 'PASO DE LOS TOROS POMELO', 13: 'SCHWEPPES TÓNICA', 561: 'SIFÓN DE SODA 1,5 L',
  14: 'CAFÉ DESCAFFEINATO', 15: 'CAFÉ FINEZZO', 16: 'CAFÉ FORTE', 17: 'CAFÉ GUATEMALA',
  44: "BALLANTINE'S FINEST MEDIDA", 45: "BALLANTINE'S JOHN LENNON MEDIDA", 46: 'BENCHMARK N° 8 MEDIDA', 47: 'JOHNNIE WALKER BLACK LABEL MEDIDA', 54: 'CHIVAS REGAL 12 AÑOS MEDIDA', 76: 'GLEN MORAY MEDIDA', 684: 'GLENMORANGIE MEDIDA',
  77: 'GREY GOOSE MEDIDA', 78: "GIN HENDRICK'S", 80: "JACK DANIEL'S MEDIDA", 81: "JACK DANIEL'S GENTLEMAN JACK MEDIDA", 703: "JACK DANIEL'S HONEY MEDIDA", 82: 'JAMESON MEDIDA', 636: 'JIM BEAM MEDIDA', 84: 'MACALLAN 12 AÑOS MEDIDA',
  85: "MAKER'S MARK MEDIDA", 680: 'GIN MEDIDA', 696: 'SKYY MEDIDA', 92: 'GLENFIDDICH 12 AÑOS MEDIDA', 93: 'MONKEY SHOULDER MEDIDA', 708: 'OLD PARR MEDIDA', 105: 'TALISKER 10 AÑOS MEDIDA', 106: 'GIN TANQUERAY', 107: 'GIN TANQUERAY SEVILLA',
  111: 'WILD TURKEY MEDIDA', 542: 'DIRTY MARTINI', 743: 'TITO', 725: 'LA FUERZA BLANCO', 51: 'CAIPIRINHA', 52: 'CAIPIROSKA', 94: 'MOJITO', 86: 'MARGARITA', 67: 'FERNET BRANCA',
  113: 'CAFAYATE TERROIR DE ALTURA TORRONTÉS DULCE TARDÍO', 130: 'ANDELUNA RAÍCES MALBEC', 563: 'CASILLERO DEL DIABLO RED BLEND 2024', 697: 'CINCO SENTIDOS MALBEC 2024', 121: 'DON SILVESTRE CHARDONNAY', 706: 'FIN DEL MUNDO RESERVA PINOT NOIR',
  124: 'HINOJOSA GRAN RESERVA MALBEC', 125: 'HINOJOSA RESERVA MALBEC', 132: 'SALENTEIN BARREL BLEND MALBEC-CABERNET FRANC', 133: 'SALENTEIN BARREL BLEND MALBEC-PETIT VERDOT', 749: 'SALENTEIN RESERVA MALBEC', 144: 'TRIVENTO RESERVE CABERNET SAUVIGNON',
  146: 'TRIVENTO RESERVE WHITE MALBEC', 148: 'TRUMPETER MALBEC', 646: 'TRUMPETER RESERVA BONARDA 2021', 150: 'TRUMPETER SAUVIGNON BLANC', 549: 'ANDELUNA BLANC DE FRANC', 511: 'ANGÉLICA ZAPATA CABERNET SAUVIGNON',
  529: 'GRAN ENEMIGO AGRELO CABERNET FRANC 2020', 528: "L'AMITIÉ ROBUSTO BLEND 2020", 920: 'CHANDON ROSÉ',
  152: 'EMPANADA DE CARNE SUAVE', 153: 'EMPANADA DE CARNE PICANTE', 154: 'EMPANADA DE CHORIZO, POMAROLA Y MUZZA', 156: 'EMPANADA DE HUMITA', 157: 'EMPANADA DE JAMÓN Y QUESO', 158: 'EMPANADA DE VERDURA Y QUESO', 720: 'EMPANADA DE VACÍO',
  218: 'ENSALADA CAESAR', 217: 'ENSALADA CLÁSICA', 216: 'ENSALADA DE RÚCULA', 557: 'ALBÓNDIGAS A LA POMAROLA', 438: '4 EMPANADAS + 2 COPAS DE VINO', 434: 'PAPAS VINILO + 2 BIRRAS', 488: '1 EMPANADA + VERMÚ',
  165: 'FAINÁ PORCIÓN', 732: 'PIZZA ESPECIAL SIN TACC', 598: 'PIZZA QUESO Y ACEITUNAS SIN TACC', 167: 'PIZZA AL MOLDE FUGAZZETA RELLENA', 168: 'PIZZA AL MOLDE JAMÓN Y MORRONES', 169: 'PIZZA AL MOLDE MUZZARELLA',
  170: 'PIZZA AL MOLDE FUGAZZETA PORCIÓN', 946: 'PIZZA AL MOLDE FUGAZZETA RELLENA CON JAMÓN PORCIÓN', 171: 'PIZZA AL MOLDE JAMÓN Y MORRONES PORCIÓN', 172: 'PIZZA AL MOLDE MUZZARELLA PORCIÓN',
  173: 'PIZZA ANCHOAS', 174: 'PIZZA GRIEGA', 175: 'PIZZA HONGOS', 176: 'PIZZA JAMÓN Y PIMIENTOS ASADOS', 177: 'PIZZA MARGHERITA', 178: 'PIZZA MORTADELA CON PISTACHOS', 179: 'PIZZA MUZZA ARGENTA', 180: 'PIZZA NAPOLITANA CON AJO', 181: 'PIZZA PEPERONI',
  182: 'PIZZA CUATRO QUESOS SIN TACC', 183: 'PIZZA JAMÓN Y QUESO SIN TACC', 185: 'PIZZA PROVOLONE', 186: 'PIZZA QUESO AZUL', 187: 'PIZZA RÚCULA Y JAMÓN SERRANO', 188: 'PIZZA VEGANA',
  193: 'MOUSSE DE CHOCOLATE BLANCO', 194: 'MOUSSE DE CHOCOLATE NEGRO', 213: 'TOSTADO JAMÓN, QUESO Y TOMATE', 214: 'TOSTADO JAMÓN Y QUESO', 484: 'ENVÍO LLUVIA',
  865: 'APEROL', 893: 'CINZANO PRO-SPRITZ', 867: 'GANCIA AMERICANO', 888: 'GIN BEEFEATER', 891: 'GIN BULLDOG', 879: 'JAMESON', 902: 'MARTINI EXTRA DRY', 883: 'RON BACARDI BLANCO', 884: 'RON BACARDI DORADO', 877: "JACK DANIEL'S", 880: 'WILD TURKEY',
  783: "BALLANTINE'S FINEST", 784: "BALLANTINE'S JOHN LENNON", 881: "MAKER'S MARK", 787: 'JOHNNIE WALKER BLACK LABEL', 782: 'BENCHMARK N° 8', 858: "GIN HENDRICK'S", 859: 'GIN TANQUERAY', 860: 'GIN TANQUERAY SEVILLA', 855: 'VODKA GREY GOOSE', 780: 'VODKA SKYY',
  781: "JACK DANIEL'S GENTLEMAN JACK", 807: 'RAMAZZOTTI', 866: 'RAMAZZOTTI APERITIVO ROSATO', 785: 'GLEN MORAY', 924: 'GIN RESTINGA BAG', 764: 'COCA-COLA 1,5 L', 820: 'COCA-COLA 1 L', 765: 'CUNNINGTON POMELO 1,5 L', 767: 'SCHWEPPES TÓNICA 1,5 L',
  768: 'SODA SIFÓN VEA 1,75 L', 766: 'CUNNINGTON TÓNICA 1,5 L', 832: 'CUNNINGTON TÓNICA 2,25 L', 854: 'SPRITE 500 ML', 904: 'COCA-COLA LATA', 926: 'COCA-COLA VIDRIO 1,25 L', 927: 'COCA-COLA VIDRIO CHICA', 930: 'ACEITE DE OLIVA ZUELO BAG', 912: 'NACHOS MACRITAS 250 G',
  795: 'AJO', 814: 'LIMÓN', 796: 'MORRÓN ROJO', 797: 'MORRÓN VERDE', 853: 'AZÚCAR', 906: 'MANÍ', 799: 'PIMENTÓN DULCE', 833: 'TÉ EARLY GREY',
};
// Variantes: [producto, [[id, opción]…]]
const VAR = [];
for (const [g, a, b] of [['CRISPY BACON', 230, 439], ['CRISPY BBQ AND BACON', 224, 223], ['CRISPY BLUE', 226, 225], ['CRISPY BLUE MOOD', 222, 221], ['CRISPY CLÁSICO', 232, 231], ['CRISPY FLAMING TEX MEX', 220, 219], ['CRISPY VINILO CHEESE', 228, 227],
  ['BURGER BACON', 243, 244], ['BURGER BBQ AND BACON', 238, 237], ['BURGER BLUE', 240, 239], ['BURGER BLUE MOOD', 236, 235], ['BURGER CLÁSICA', 246, 245], ['BURGER FLAMING TEX MEX', 234, 233], ['BURGER VINILO CHEESE', 242, 241], ['SMOKED BURGER', 482, 483]]) VAR.push([g, [[a, 'SIMPLE'], [b, 'DOBLE']]]);
VAR.push(['AMBER LAGER DE LA PALOMA', [[660, 'PINTA'], [661, 'JARRA']]], ['CREAM ALE DE LA PALOMA', [[672, 'PINTA'], [673, 'JARRA']]], ['HONEY DE BEERDIER', [[304, 'PINTA'], [427, 'JARRA'], [430, 'JARRA HAPPY']]], ['IPA DE BEERDIER', [[309, 'PINTA'], [315, 'JARRA']]],
  ['KOLSCH DE BEERDIER', [[520, 'PINTA'], [711, 'JARRA'], [540, 'JARRA HAPPY']]], ['MAIL BOOK DE DINANT', [[675, 'PINTA'], [676, 'JARRA'], [678, 'JARRA HAPPY']]], ['PILSEN DE DINANT', [[457, 'PINTA'], [605, 'JARRA'], [606, 'JARRA HAPPY']]],
  ['PORTER DE DINANT', [[626, 'PINTA'], [629, 'JARRA']]], ['SCOTTISH DE DINANT', [[545, 'PINTA'], [547, 'JARRA'], [546, 'JARRA HAPPY']]], ['TINTO DE VERANO', [[948, 'VASO'], [658, 'JARRA']]],
  ['PIZZA AL MOLDE MUZZARELLA', [[169, 'ENTERA'], [172, 'PORCIÓN']]], ['PIZZA AL MOLDE JAMÓN Y MORRONES', [[168, 'ENTERA'], [171, 'PORCIÓN']]]);
// Ingredientes: 7 categorías
const CAT_ING = ['BEBIDAS ALCOHÓLICAS', 'BEBIDAS SIN ALCOHOL', 'BARRILES', 'ALMACÉN', 'FRESCOS', 'PREPARADOS', 'OTROS'];
const DE_ING = { 'BEBIDAS ALCOHOLICAS': 0, 'ESPIRITUOSAS BARRA': 0, 'INSUMOS GASEOSAS BARRA': 1, BARRILES: 2, COCINA: 3, CONDIMENTOS: 3, NUEVOS: 3, VARIOS: 3, CARNICERIA: 4, QUESOS: 4, VERDULERIA: 4, PREPARADOS: 5, MASAS: 5, 'INSUMOS COMIDA PERSONAL': 6 };
const ING_ID = { 892: 1, 904: 1, 758: 1, 840: 4, 851: 4, 819: 4, 829: 4, 828: 4, 939: 4, 950: 4, 847: 5, 837: 5, 845: 5, 849: 5, 836: 5, 816: 6, 817: 6 };

async function ordenar(pool) {
  const c = await pool.connect(), R = {}; const q = async (s, v) => (await c.query(s, v)).rows;
  try {
    await c.query('BEGIN');
    const m = (await q('SELECT clave FROM app_config WHERE clave = ANY($1::text[])', [['copia_inicial', CLAVE]])).map((r) => r.clave);
    if (!m.includes('copia_inicial') || m.includes(CLAVE)) { await c.query('ROLLBACK'); return; }
    // Respaldo completo
    await c.query('CREATE SCHEMA IF NOT EXISTS respaldo');
    for (const t of ['productos', 'producto_precios', 'producto_sucursales', 'categorias', 'pos_carta_items', 'stock_minimos']) await c.query(`CREATE TABLE respaldo.${t}_20261228 AS SELECT * FROM public.${t}`);
    const cuenta = async () => (await q("SELECT tipo, COUNT(*)::int AS n FROM productos WHERE activo GROUP BY 1 ORDER BY 1 DESC")).map((r) => `${r.tipo} ${r.n}`).join(', ');
    R.antes = await cuenta();
    // Botellas cargadas como productos → ingredientes, sin precio de venta
    for (const [id, cat] of Object.entries(A_ING)) await c.query("UPDATE productos SET tipo = 'INGREDIENTE', categoria = $2, unidad = CASE WHEN id IN (925) THEN unidad ELSE 'LT' END, gestion_stock = TRUE WHERE id = $1", [Number(id), cat]);
    await c.query('DELETE FROM producto_precios WHERE producto_id = ANY($1::int[])', [Object.keys(A_ING).map(Number)]);
    await c.query("UPDATE productos SET categoria = 'BEBIDAS / VINOS' WHERE id = ANY($1::int[])", [A_VINOS]);
    await c.query('DELETE FROM producto_precios WHERE producto_id = ANY($1::int[]) AND precio < 1', [A_VINOS]);
    // Unir repetidos: cada local conserva su precio
    const usan = (await q(`SELECT conrelid::regclass::text AS t, a.attname AS col FROM pg_constraint k JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1] WHERE k.contype = 'f' AND k.confrelid = 'productos'::regclass`))
      .filter((r) => ['pos_venta_items', 'movimiento_items', 'gasto_items', 'gasto_equivalencias', 'pedido_items', 'oc_items', 'conteo_items', 'costo_historial'].includes(r.t));
    R.unidos = 0;
    for (const [a, b] of UNIR) {
      const [B] = await q('SELECT * FROM productos WHERE id = $1', [b]), [A] = await q('SELECT * FROM productos WHERE id = $1', [a]); if (!A || !B) throw new Error(`falta ${a} o ${b}`);
      await c.query('INSERT INTO producto_precios (producto_id, sucursal_id, precio) SELECT $1, sucursal_id, precio FROM producto_precios WHERE producto_id = $2 AND precio > 1 ON CONFLICT (producto_id, sucursal_id) DO UPDATE SET precio = CASE WHEN producto_precios.precio > 1 THEN producto_precios.precio ELSE EXCLUDED.precio END', [a, b]);
      await c.query('INSERT INTO producto_sucursales (producto_id, sucursal_id) SELECT $1, sucursal_id FROM producto_sucursales WHERE producto_id = $2 ON CONFLICT DO NOTHING', [a, b]);
      await c.query('INSERT INTO stock (almacen_id, producto_id, cantidad) SELECT almacen_id, $1, cantidad FROM stock WHERE producto_id = $2 ON CONFLICT (almacen_id, producto_id) DO UPDATE SET cantidad = stock.cantidad + EXCLUDED.cantidad', [a, b]); await c.query('DELETE FROM stock WHERE producto_id = $1', [b]);
      await c.query('UPDATE pos_carta_items i SET producto_id = $1 WHERE producto_id = $2 AND NOT EXISTS (SELECT 1 FROM pos_carta_items x WHERE x.carta_id = i.carta_id AND x.producto_id = $1)', [a, b]);
      for (const u of usan) await c.query(`UPDATE ${u.t} SET "${u.col}" = $1 WHERE "${u.col}" = $2`, [a, b]);
      await c.query(`UPDATE productos SET descripcion = COALESCE(NULLIF(descripcion, ''), $2), costo_envase = CASE WHEN tipo = 'INGREDIENTE' AND $4 = 'UN' AND $3::numeric > 0 THEN $3::numeric ELSE costo_envase END WHERE id = $1`, [a, B.descripcion, B.costo, B.unidad]);
      await c.query('DELETE FROM stock_minimos WHERE producto_id = $1', [b]);
      await c.query('DELETE FROM productos WHERE id = $1', [b]); R.unidos++;
    }
    for (const [id, nom] of Object.entries(NOMBRES)) await c.query('UPDATE productos SET nombre = $2 WHERE id = $1', [Number(id), nom]);
    // Lo que no es de la carta: inactivo
    R.inactivos = (await q("UPDATE productos SET activo = FALSE WHERE id = ANY($1::int[]) OR (tipo = 'PRODUCTO' AND categoria IN ('ENVIOS / PEDIDOS YA', 'ENVIOS / OPCIONES PEDIDOS YA')) RETURNING id", [INACTIVOS])).length;
    // Variantes
    for (const [g, ops] of VAR) for (const [id, v] of ops) await c.query('UPDATE productos SET variante_grupo = $2, variante = $3, nombre = $4 WHERE id = $1', [id, g, v, `${g} ${v}`]);
    R.variantes = VAR.length;
    await c.query("UPDATE productos SET categoria = 'BEBIDAS / CERVEZAS EN CANILLA' WHERE categoria = 'BEBIDAS / HAPPY HOUR (DE 19 A 21)'");
    // Ingredientes: categorías y bebidas alcohólicas en litros (el costo por botella queda aparte hasta saber cuánto trae)
    for (const [de, i] of Object.entries(DE_ING)) await c.query("UPDATE productos SET categoria = $2 WHERE tipo = 'INGREDIENTE' AND categoria = $1", [de, CAT_ING[i]]);
    for (const [id, i] of Object.entries(ING_ID)) await c.query("UPDATE productos SET categoria = $2 WHERE id = $1 AND tipo = 'INGREDIENTE'", [Number(id), CAT_ING[i]]);
    R.a_litros = (await q("UPDATE productos SET unidad = 'LT', costo_envase = CASE WHEN costo > 0 THEN costo ELSE costo_envase END, costo = NULL WHERE tipo = 'INGREDIENTE' AND categoria = $1 AND unidad = 'UN' RETURNING id", [CAT_ING[0]])).length;
    await c.query("UPDATE productos SET costo = NULL WHERE tipo = 'INGREDIENTE' AND costo = 0");
    // Stock: se cuenta lo que se compra y se vende igual; lo que se prepara descuenta por ficha
    await c.query(`UPDATE productos SET gestion_stock = (categoria IN ('BEBIDAS / BEBIDAS SIN ALCOHOL', 'BEBIDAS / CERVEZAS', 'BEBIDAS / VINOS', 'BEBIDAS / CAVA', 'BEBIDAS / VINOS SELECCIONADOS - CAVA DE VINILO') AND id NOT IN (118, 456)) WHERE tipo = 'PRODUCTO'`);
    // Árbol de categorías
    await c.query("DELETE FROM categorias WHERE tipo = 'INGREDIENTE'");
    for (let i = 0; i < CAT_ING.length; i++) await c.query("INSERT INTO categorias (tipo, nombre, orden) VALUES ('INGREDIENTE', $1, $2)", [CAT_ING[i], i + 1]);
    await c.query("DELETE FROM categorias x USING categorias p WHERE x.padre_id = p.id AND x.tipo = 'PRODUCTO' AND NOT EXISTS (SELECT 1 FROM productos z WHERE z.tipo = 'PRODUCTO' AND z.categoria = p.nombre || ' / ' || x.nombre)");
    R.despues = await cuenta();
    const mal = await q("SELECT tipo, nombre FROM productos WHERE activo GROUP BY 1, 2 HAVING COUNT(*) > 1"); if (mal.length) R.nombres_iguales = mal.map((x) => x.nombre);
    const fuera = await q("SELECT DISTINCT categoria FROM productos WHERE tipo = 'INGREDIENTE' AND categoria <> ALL($1::text[])", [CAT_ING]); if (fuera.length) throw new Error('categorías de ingredientes sin mapear: ' + fuera.map((x) => x.categoria).join(', '));
    await c.query('INSERT INTO app_config (clave, valor) VALUES ($1, $2)', [CLAVE, JSON.stringify(R)]);
    await c.query('COMMIT'); console.log('Orden del maestro:', JSON.stringify(R));
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); console.error('Orden del maestro: no se hizo.', e.message); } finally { c.release(); }
}
module.exports = { ordenar };
