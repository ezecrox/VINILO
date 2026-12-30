// Carta de venta online: arma, una sola vez, la carta corta de cada local para la página /pedir (canal ONLINE).
// Después se edita como cualquier otra en POS → Cartas. Si el local ya tiene una carta para pedidos online, no toca nada.
// También guarda acá las reglas de horario de los pedidos y del alcohol para llevar.
const TZ = 'America/Argentina/Buenos_Aires';
const CLAVE = 'carta_online_1';
// [productos (variantes juntas), título en la carta, descripción en la carta (null = la del producto; '' = sin descripción)]
const v = (base, titulo, desc) => [[`${base} SIMPLE`, `${base} DOBLE`], titulo, desc];
const u = (nombre, titulo = null, desc = '') => [[nombre], titulo, desc];
const BAR = [
  ['BURGERS', [
    v('BURGER VINILO CHEESE', 'VINILO CHEESE', 'Carne, doble cheddar, cebolla y salsa mil islas'),
    v('BURGER CLÁSICA', 'CLÁSICA', 'Carne, lechuga, tomate, cebolla morada y doble cheddar'),
    v('BURGER BACON', 'BACON', 'Carne, bacon, cheddar y pepinos en conserva'),
    v('BURGER BBQ AND BACON', 'BBQ AND BACON', 'Carne, cheddar, bacon, pepinillos, barbacoa de la casa y cebolla caramelizada'),
    v('BURGER BLUE', 'BLUE', 'Carne, roquefort, cebolla morada, rúcula y cherrys confitados'),
    v('BURGER BLUE MOOD', 'BLUE MOOD', 'Carne, aderezo ranchero, roquefort, muzzarella y cebolla caramelizada al vino'),
    v('BURGER FLAMING TEX MEX', 'FLAMING TEX MEX', 'Carne, cheddar, nachos, palta y salsa picante'),
    v('SMOKED BURGER', 'SMOKED', null)]],
  ['CRISPYS DE POLLO', [
    v('CRISPY VINILO CHEESE', 'VINILO CHEESE', 'Pollo crispy, doble cheddar, cebolla y salsa mil islas'),
    v('CRISPY CLÁSICO', 'CLÁSICO', 'Pollo crispy, lechuga, tomate y doble cheddar'),
    v('CRISPY BACON', 'BACON', 'Pollo crispy, doble bacon, doble cheddar y pepinos en conserva'),
    v('CRISPY BBQ AND BACON', 'BBQ AND BACON', 'Pollo crispy, cheddar, bacon, pepinillos, barbacoa de la casa y cebolla caramelizada'),
    v('CRISPY BLUE', 'BLUE', 'Pollo crispy, roquefort, cebolla morada, rúcula y tomates secos'),
    v('CRISPY BLUE MOOD', 'BLUE MOOD', 'Pollo crispy, aderezo ranchero, roquefort, muzzarella y cebolla caramelizada al vino'),
    v('CRISPY FLAMING TEX MEX', 'FLAMING TEX MEX', 'Pollo crispy, cheddar, nachos, palta y salsa picante')]],
  ['PAPAS', [u('PAPAS VINILO', null, 'Cheddar, queso fundido, salsa con carne picada y verdeo'), u('PAPAS CHEDDAR Y BACON'), u('PAPAS CHEDDAR'),
    u('PAPAS BLUE', null, 'Roquefort, muzza y mayo de jalapeño'), u('PAPAS BRAVAS', null, 'Con salsa picante'), u('PAPAS FRITAS')]],
  ['PICOTEO', [u('NUGGETS DE POLLO', null, 'Con dip de barbacoa y mostaza con miel'), u('BASTONES DE MUZZA', null, '4 bastones con dip de barbacoa'),
    u('CROQUETAS DE ACELGA', null, '6 croquetas con dip de alioli'), u('ALITAS BARBACOA')]],
  ['EMPANADAS', [u('EMPANADA DE VACÍO', 'VACÍO', 'Vacío desmenuzado, provolone y pimientos asados'), u('EMPANADA DE CARNE SUAVE', 'CARNE SUAVE', 'Frita, como la hacía la abuela'), u('EMPANADA DE CARNE PICANTE', 'CARNE PICANTE')]],
  ['PIZZAS', [u('PIZZA MUZZA', 'MUZZA', 'Salsa de tomate, muzzarella y orégano'), u('PIZZA NAPOLITANA', 'NAPOLITANA', 'Muzzarella, tomate fresco, ajo y orégano'),
    u('PIZZA FUGAZZETA', 'FUGAZZETA', 'Cebolla, muzzarella y aceitunas verdes'), u('PIZZA ESPECIAL', 'ESPECIAL', 'Muzzarella, jamón cocido, morrones asados y aceitunas'),
    u('PIZZA RÚCULA Y PARMESANO', 'RÚCULA Y PARMESANO', 'Muzzarella, rúcula fresca, parmesano y oliva'), u('PIZZA CUATRO QUESOS', 'CUATRO QUESOS', 'Muzzarella, provolone, roquefort y sardo'),
    u('PIZZA DE CRUDO', 'CRUDO', 'Jamón crudo, muzzarella, cherrys y albahaca')]],
  ['SÁNDWICHES Y MILANESAS', [u('SANDWICH ROSBIF', 'ROSBIF', 'Roast beef desmenuzado, aderezo ruso, cherrys, rúcula y tybo. Con fritas'),
    u('SANDWICH VEGETARIANO', 'VEGETARIANO', 'Champignones, gouda, rúcula, cherrys y cebolla crispy en ciabatta. Con fritas'),
    u('BONDIOLITA VINILO', null, 'Bondiola, cheddar, cebolla caramelizada y honey mustard. Con fritas'), u('SANDWICH DE LOMO COMPLETO', 'LOMO COMPLETO', 'Lomo, lechuga, tomate, huevo, jamón y queso'),
    u('MILANESA DE BIFE DE CHORIZO', null, 'Con papas fritas o ensalada'), u('MILANESA NAPOLITANA', null, 'Para compartir, con jamón, queso gratinado y papas fritas')]],
  ['SIN TACC', [u('PIZZA ESPECIAL SIN TACC'), u('PIZZA NAPOLITANA SIN TACC'), u('PIZZA QUESO Y ACEITUNAS SIN TACC'), u('PIZZA JAMÓN Y QUESO SIN TACC'), u('EMPANADAS SIN TACC')]],
  ['POSTRES', [u('FLAN CASERO', null, 'Con dulce de leche'), u('MOUSSE DE CHOCOLATE')]],
  ['SIN ALCOHOL', [u('COCA-COLA'), u('COCA-COLA ZERO'), u('SPRITE'), u('FANTA NARANJA'), u('AGUA MINERAL'), u('AGUA MINERAL GASIFICADA')]],
  ['CERVEZAS EN LATA', [u('BEERDIER VEO DOBLE LATA', 'BEERDIER VEO DOBLE'), u('BEERDIER HAZY IPA LATA', 'BEERDIER HAZY IPA'), u('BEERDIER WEST COAST LATA', 'BEERDIER WEST COAST'), u('BEERDIER PORTER LATA', 'BEERDIER PORTER'), u('QUILMES LATA', 'QUILMES')]],
];
const GALPON = [
  ['PIZZAS NAPOLITANAS', [u('PIZZA RÚCULA Y JAMÓN SERRANO', 'RÚCULA Y JAMÓN SERRANO', 'Queso fresco, salsa de tomate, rúcula, serrano, aceto, sardo y oliva'),
    u('PIZZA JAMÓN Y PIMIENTOS ASADOS', 'JAMÓN Y PIMIENTOS ASADOS', 'Muzza, salsa de tomate, jamón natural, morrones y olivas'), u('PIZZA MARGHERITA', 'MARGHERITA', 'Muzza, salsa de tomate, albahaca fresca y oliva'),
    u('PIZZA MUZZA ARGENTA', 'MUZZA ARGENTA', 'Muzza, salsa de tomate, orégano, olivas verdes y oliva'), u('PIZZA NAPOLITANA CON AJO', 'NAPOLITANA CON AJO', 'Muzza, tomate natural, orégano, olivas y aceite de ajo'),
    u('PIZZA HONGOS', 'HONGOS', 'Queso fresco, salsa de tomate, hongos, olivas negras y aceite trufado'), u('PIZZA MORTADELA CON PISTACHOS', 'MORTADELA CON PISTACHOS', 'Queso fresco, mortadela, stracciatella y pesto de albahaca'),
    u('PIZZA QUESO AZUL', 'QUESO AZUL', 'Muzza, queso azul, nueces garrapiñadas y miel trufada'), u('PIZZA PROVOLONE', 'PROVOLONE', null), u('PIZZA PEPERONI', 'PEPERONI', null),
    u('PIZZA VEGANA', 'VEGANA', 'Muzzapapa, salsa de tomate, papa, olivas, rúcula y tomates frescos')]],
  ['PIZZAS AL MOLDE', [u('PIZZA AL MOLDE FUGAZZETA RELLENA', 'FUGAZZETA RELLENA', 'Entera. Queso, mix de cebollas, olivas verdes y orégano'), u('PIZZA AL MOLDE MUZZARELLA ENTERA', 'MUZZARELLA', 'Entera. Salsa de tomate, olivas y orégano'),
    u('PIZZA AL MOLDE JAMÓN Y MORRONES ENTERA', 'JAMÓN Y MORRONES', 'Entera. Muzza, salsa de tomate, jamón, morrones y olivas')]],
  ['EMPANADAS', [u('EMPANADA DE CARNE SUAVE', 'CARNE SUAVE', 'Frita, como la hacía la abuela'), u('EMPANADA DE CARNE PICANTE', 'CARNE PICANTE'), u('EMPANADA DE JAMÓN Y QUESO', 'JAMÓN Y QUESO'),
    u('EMPANADA DE CHORIZO, POMAROLA Y MUZZA', 'CHORIZO, POMAROLA Y MUZZA'), u('EMPANADA DE VERDURA Y QUESO', 'VERDURA Y QUESO'), u('EMPANADA DE HUMITA', 'HUMITA')]],
  ['PARA PICAR', [u('PICADA VERMUTERA', null, 'Salame, queso artesanal, berenjena en escabeche y olivas marinadas'), u('PATÉ DE POLLO Y HONGOS', null, 'Con pan de pizza')]],
  ['SIN TACC Y DESLACTOSADAS', [u('PIZZA NAPOLITANA SIN TACC'), u('PIZZA JAMÓN Y QUESO SIN TACC'), u('PIZZA CUATRO QUESOS SIN TACC'), u('EMPANADA SIN TACC'), u('PIZZA DE QUESO DESLACTOSADO'), u('PIZZA NAPOLITANA CON QUESO DESLACTOSADO'), u('PIZZA DE JAMÓN Y QUESO DESLACTOSADO')]],
  ['POSTRES', [u('TIRAMISÚ'), u('FLAN', null, 'Con dulce de leche y crema'), u('MARQUISE DE CHOCOLATE Y NARANJA'), u('MOUSSE DE CHOCOLATE NEGRO')]],
  ['SIN ALCOHOL', [u('COCA-COLA'), u('COCA-COLA ZERO'), u('SPRITE'), u('FANTA NARANJA'), u('AGUA MINERAL'), u('AGUA MINERAL GASIFICADA')]],
  ['CERVEZAS Y VINOS', [u('HEINEKEN 1 L'), u('MILLER 1 L'), u('IMPERIAL GOLDEN 1 L'), u('VEO DOBLE'), u('TRUMPETER MALBEC'), u('TRIVENTO RESERVE MALBEC'), u('COQUENA ROSADO'), u('TRUMPETER SAUVIGNON BLANC')]],
];
// Lo que más sale en el salón (dic. 2026): se muestra al inicio hasta que haya ventas propias suficientes
const DESTACADOS = { bar: ['NUGGETS DE POLLO', 'PIZZA RÚCULA Y PARMESANO'], galpon: ['EMPANADA DE CARNE SUAVE', 'PIZZA RÚCULA Y JAMÓN SERRANO'] };

async function crear(pool) {
  const { rows: ya } = await pool.query('SELECT 1 FROM app_config WHERE clave = $1', [CLAVE]); if (ya.length) return;
  const { rows: sucs } = await pool.query('SELECT id, nombre FROM sucursales WHERE activo ORDER BY id'); if (!sucs.length) return;
  const c = await pool.connect(); const informe = {}, destacados = {};
  try {
    await c.query('BEGIN'); await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [CLAVE]);
    if ((await c.query('SELECT 1 FROM app_config WHERE clave = $1', [CLAVE])).rows.length) { await c.query('ROLLBACK'); return; }
    for (const s of sucs) {
      const galpon = /galp/i.test(s.nombre), suc = Number(s.id), lista = galpon ? GALPON : BAR;
      if (!galpon && !/bar/i.test(s.nombre)) continue;
      const { rows: tiene } = await c.query("SELECT 1 FROM pos_cartas WHERE sucursal_id = $1 AND activa AND (',' || canales || ',') LIKE '%,ONLINE,%'", [suc]);
      const { rows: ps } = await c.query('SELECT p.id, p.nombre FROM productos p JOIN producto_precios pp ON pp.producto_id = p.id AND pp.sucursal_id = $1 WHERE p.activo AND pp.precio > 0', [suc]);
      const id = new Map(ps.map((p) => [p.nombre, Number(p.id)]));
      destacados[suc] = DESTACADOS[galpon ? 'galpon' : 'bar'].map((x) => id.get(x)).filter(Boolean);
      if (tiene.length) { informe[suc] = 'ya tenía carta online'; continue; }
      const { rows: n } = await c.query("INSERT INTO pos_cartas (sucursal_id, nombre, descripcion, canales, secciones, orden) VALUES ($1,$2,'La que ven los clientes en la página de pedidos','ONLINE',$3,200) RETURNING id",
        [suc, `CARTA ONLINE ${galpon ? 'GALPÓN' : 'VINILO BAR'}`, JSON.stringify(lista.map((x) => x[0]))]);
      let k = 0; const faltan = [];
      for (const [sec, items] of lista) for (const [nombres, titulo, desc] of items) for (const nom of nombres) {
        if (!id.has(nom)) { faltan.push(nom); continue; }
        await c.query('INSERT INTO pos_carta_items (carta_id, producto_id, seccion, orden, nombre, descripcion) VALUES ($1,$2,$3,$4,$5,$6)', [n[0].id, id.get(nom), sec, (k += 10), titulo, desc]);
      }
      informe[suc] = { carta: Number(n[0].id), productos: k / 10, faltan };
      if (!k) await c.query('DELETE FROM pos_cartas WHERE id = $1', [n[0].id]);
      // El Bar ya avisaba "Delivery de 20 a 1": pasa a ser su horario de pedidos
      await c.query("UPDATE pos_config SET online_desde = '20:00', online_hasta = '01:00' WHERE sucursal_id = $1 AND online_desde IS NULL AND online_mensaje = 'Delivery de 20 a 1'", [suc]);
    }
    await c.query("INSERT INTO app_config (clave, valor) VALUES ('online_destacados', $1) ON CONFLICT (clave) DO NOTHING", [JSON.stringify(destacados)]);
    await c.query('INSERT INTO app_config (clave, valor) VALUES ($1, $2)', [CLAVE, JSON.stringify({ fecha: new Date().toISOString(), ...informe })]);
    await c.query('COMMIT'); console.log('Carta online:', JSON.stringify(informe));
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); console.error('Carta online:', e.message); } finally { c.release(); }
}

// ---------- Horarios ----------
const min = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hhmm = (m) => `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;
function ahora(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', month: 'numeric' }).formatToParts(d).map((x) => [x.type, x.value]));
  return { min: Number(p.hour) * 60 + Number(p.minute), mes: Number(p.month) };
}
// ¿m (minutos del día) cae en la franja desde–hasta? (puede pasar la medianoche; sin horario = siempre)
const enFranja = (m, desde, hasta) => { const a = min(desde), b = min(hasta); if (a == null || b == null || a === b) return true; return a < b ? m >= a && m < b : m >= a || m < b; };
// Ley 11.825 (texto Ley 15.109), provincia de Buenos Aires: para llevar o a domicilio, de 10 a 21; de diciembre a abril, hasta las 23
const alcoholHasta = (mes) => (mes >= 5 && mes <= 11 ? 21 : 23) * 60;
const alcoholOk = (m, mes) => m >= 600 && m <= alcoholHasta(mes);
const esAlcohol = (p) => /CERVEZA|VINO|TRAGO|CAVA|WHISKY|VERM|APERITIVO/i.test(p.categoria_real || p.categoria || '') && !/SIN ALCOHOL/i.test(`${p.nombre} ${p.categoria_real || p.categoria || ''}`) && !/^LIMONADA|^ICED TEA/i.test(p.nombre || '');
// Horarios que puede elegir el cliente: cada 30 min desde lo que se tarda hasta el cierre
function turnos(cfg, a = ahora()) {
  const ini = min(cfg.desde), fin = min(cfg.hasta); if (ini == null || fin == null) return [];
  const falta = ((fin - a.min) % 1440 + 1440) % 1440, out = [];
  for (let t = Math.ceil((a.min + cfg.demora + 10) / 30) * 30; t <= a.min + falta; t += 30) out.push(hhmm(t));
  return out;
}
module.exports = { crear, ahora, enFranja, alcoholHasta, alcoholOk, esAlcohol, turnos, min, hhmm };
