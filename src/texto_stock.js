// Stock desde texto: el usuario pega o dicta una lista ("harina 000 25 kg", "muzza x 10", "3 cajas de tomate")
// y la app propone, para cada renglón, el producto o ingrediente más parecido y la cantidad (convertida a su unidad).
// No toca el stock: el usuario revisa la propuesta y la confirma como Ajuste, Recepción o Consumo (/api/movimientos).

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9.,/ ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Abreviaturas y nombres de barra/cocina → como suelen estar cargados
const SINONIMOS = {
  muzza: 'muzzarella', muza: 'muzzarella', mozza: 'muzzarella', mozzarella: 'muzzarella', muzarella: 'muzzarella', mozarella: 'muzzarella',
  birra: 'cerveza', birras: 'cerveza', fernecito: 'fernet', coca: 'coca cola', cocacola: 'coca cola', sprite: 'sprite', tonica: 'agua tonica',
  jamon: 'jamon', jyq: 'jamon queso', tomates: 'tomate', cebollas: 'cebolla', limones: 'limon', papas: 'papa', huevos: 'huevo',
  aceitunas: 'aceituna', morrones: 'morron', choclos: 'choclo', panes: 'pan', salsas: 'salsa', quesos: 'queso', harinas: 'harina',
  oliva: 'aceite oliva', provo: 'provolone', parme: 'parmesano', rucula: 'rucula', albaca: 'albahaca', azucar: 'azucar',
};
// Unidades que se pueden escribir junto a la cantidad: factor a la unidad base (KG, LT o UN)
const UNIDADES_TXT = {
  kg: ['KG', 1], kgs: ['KG', 1], kilo: ['KG', 1], kilos: ['KG', 1], k: ['KG', 1], g: ['KG', 0.001], gr: ['KG', 0.001], grs: ['KG', 0.001], gramo: ['KG', 0.001], gramos: ['KG', 0.001],
  l: ['LT', 1], lt: ['LT', 1], lts: ['LT', 1], litro: ['LT', 1], litros: ['LT', 1], ml: ['LT', 0.001], cc: ['LT', 0.001], cm3: ['LT', 0.001],
  u: ['UN', 1], un: ['UN', 1], uni: ['UN', 1], unid: ['UN', 1], unids: ['UN', 1], unidad: ['UN', 1], unidades: ['UN', 1],
};
// Envases: se guardan como texto ("3 cajas") pero la cantidad queda en las unidades del producto
const ENVASES = new Set(['caja', 'cajas', 'bolsa', 'bolsas', 'paquete', 'paquetes', 'paq', 'botella', 'botellas', 'bot', 'lata', 'latas', 'pack', 'packs', 'bidon', 'bidones', 'barril', 'barriles', 'horma', 'hormas', 'docena', 'docenas', 'fardo', 'fardos', 'balde', 'baldes', 'sobre', 'sobres', 'frasco', 'frascos']);
const RELLENO = new Set(['x', 'de', 'del', 'la', 'el', 'los', 'las', 'y', 'con', 'en', 'hay', 'quedan', 'queda', 'son', 'total', 'tengo', 'tenemos', 'unas', 'unos', '=', ':', '-']);

const numero = (t) => {
  if (/^\d+\/\d+$/.test(t)) { const [a, b] = t.split('/').map(Number); return b ? a / b : NaN; }
  if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  return NaN;
};
const esCodigoNum = (t) => /^0\d+$/.test(t); // "000", "0000": parte del nombre (harina 000)

// Nombre tal como lo escribió el usuario (con mayúsculas y acentos), sin cantidades ni unidades: para crear productos nuevos
function nombreEscrito(resto) {
  let tk = String(resto || '').replace(/(\d)([a-záéíóúñ])/gi, '$1 $2').split(/\s+/).filter(Boolean)
    .filter((t) => { const n = norm(t); return n && !Number.isFinite(numero(n)) && !UNIDADES_TXT[n] && !ENVASES.has(n) && !/^[x=:\-–—|]+$/.test(t); });
  while (tk.length && RELLENO.has(norm(tk[0]))) tk.shift();
  while (tk.length && RELLENO.has(norm(tk[tk.length - 1]))) tk.pop();
  const s = tk.join(' ').replace(/[:,;|]+$/, '').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}
const UNIDAD_NUEVA = { kg: 'KG', kgs: 'KG', kilo: 'KG', kilos: 'KG', k: 'KG', g: 'G', gr: 'G', grs: 'G', gramo: 'G', gramos: 'G', l: 'LT', lt: 'LT', lts: 'LT', litro: 'LT', litros: 'LT', ml: 'ML', cc: 'ML', cm3: 'ML' };

// Números dichos en palabras (dictado por micrófono): "tres kilos", "veinticinco", "doce y medio", "media docena"
const UNI = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29 };
const DEC = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const CEN = { cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500,
  seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900 };
const esPalNum = (t) => t in UNI || t in DEC || t in CEN || t === 'mil';
function palabrasANumeros(s) {
  const tk = s.split(' '), out = [];
  for (let i = 0; i < tk.length; i++) {
    if (!esPalNum(tk[i]) || ((tk[i] === 'un' || tk[i] === 'una') && !(i + 1 < tk.length && /^(kg|kilo|kilos|caja|cajas|bolsa|bolsas|botella|botellas|lata|latas|docena|horma|paquete|litro|litros|unidad|balde|bidon|barril|pack|frasco|fardo|sobre)$/.test(tk[i + 1])))) { out.push(tk[i]); continue; }
    let total = 0, parcial = 0, j = i;
    for (; j < tk.length; j++) {
      const t = tk[j];
      if (t in UNI) parcial += UNI[t]; else if (t in DEC) parcial += DEC[t]; else if (t in CEN) parcial += CEN[t];
      else if (t === 'mil') { total += (parcial || 1) * 1000; parcial = 0; }
      else if (t === 'y' && j + 1 < tk.length && (tk[j + 1] in UNI) && parcial >= 30 && parcial % 10 === 0) continue;
      else break;
    }
    let n = total + parcial;
    if (tk[j] === 'y' && (tk[j + 1] === 'medio' || tk[j + 1] === 'media')) { n += 0.5; j += 2; }
    out.push(String(n)); i = j - 1;
  }
  return out.join(' ');
}

/** Separa un renglón en nombre, cantidad y unidad escrita. */
function partirRenglon(original) {
  let s = norm(original).replace(/(\d)([a-z])/g, '$1 $2').replace(/([a-z])(\d)/g, (m, a, b) => (a === 'x' ? `x ${b}` : `${a} ${b}`));
  s = palabrasANumeros(s);
  s = s.replace(/\bmedia docena\b/g, '6').replace(/\bmedio kilo\b/g, '0.5 kilo').replace(/\bmedio\b/g, '0.5').replace(/\bmedia\b/g, '0.5').replace(/\buna?\b(?= (kg|kilo|caja|bolsa|botella|lata|docena|horma|paquete))/g, '1');
  const tk = s.split(' ').filter(Boolean);
  let cant = null, unidad = null, envase = null, usado = new Set();
  // 1) número seguido de unidad o envase
  for (let i = 0; i < tk.length - 1 && cant === null; i++) {
    const n = numero(tk[i]); if (!Number.isFinite(n) || esCodigoNum(tk[i])) continue;
    const u = tk[i + 1];
    if (UNIDADES_TXT[u]) { cant = n; unidad = u; usado.add(i).add(i + 1); }
    else if (ENVASES.has(u)) { cant = n; envase = u; usado.add(i).add(i + 1); }
  }
  // 2) "x 10", "= 10", ": 10"
  if (cant === null) for (let i = 0; i < tk.length - 1; i++) if (['x', '=', ':', 'por'].includes(tk[i]) && Number.isFinite(numero(tk[i + 1]))) { cant = numero(tk[i + 1]); usado.add(i).add(i + 1); break; }
  // 3) número al principio o al final
  if (cant === null) {
    const ult = tk.length - 1;
    if (ult > 0 && Number.isFinite(numero(tk[ult])) && !esCodigoNum(tk[ult])) { cant = numero(tk[ult]); usado.add(ult); }
    else if (ult > 0 && Number.isFinite(numero(tk[0])) && !esCodigoNum(tk[0])) { cant = numero(tk[0]); usado.add(0); }
  }
  // unidad suelta después de la cantidad ("10 de harina kg")
  if (!unidad) for (let i = 0; i < tk.length; i++) if (!usado.has(i) && UNIDADES_TXT[tk[i]] && tk[i].length > 1 && cant !== null) { unidad = tk[i]; usado.add(i); break; }
  const nombre = tk.filter((t, i) => !usado.has(i) && !RELLENO.has(t) && !ENVASES.has(t)).join(' ').trim();
  return { nombre, cant, unidad, envase };
}

/** Separa la descripción de un renglón: "muzza 10 | Muzza, salsa y orégano", "muzza — ...", "muzza: Muzza, salsa..." o "desc: ...". */
function separarDescripcion(linea) {
  const l = String(linea);
  const m = /\s*(?:descripci[oó]n|desc)\s*[:=]\s*/i.exec(l);
  if (m && m.index > 0) return { resto: l.slice(0, m.index).trim(), descripcion: l.slice(m.index + m[0].length).trim() || null };
  for (const sep of ['|', ' — ', ' – ', ' - ', ': ']) {
    const i = l.indexOf(sep); if (i <= 0) continue;
    const der = l.slice(i + sep.length).trim();
    const palabras = der.split(/\s+/).filter((w) => /[a-záéíóúñ]{2,}/i.test(w));
    // una descripción es texto: al menos 3 palabras (así "Coca - cola - lata" o "tomate: 8" no se confunden)
    if (sep === '|' ? palabras.length >= 1 : palabras.length >= 3 && !/^\d+([.,]\d+)?\s*[a-z]{0,6}$/i.test(der)) return { resto: l.slice(0, i).trim(), descripcion: der };
  }
  return { resto: l, descripcion: null };
}

/** Divide el texto pegado en renglones (también separa "harina 25, azúcar 3"). */
function renglones(texto) {
  // los renglones con descripción no se cortan por comas (la descripción suele tenerlas)
  return String(texto || '').split(/\r?\n/).flatMap((l) => (separarDescripcion(l).descripcion ? [l] : l.split(/;|•|·|(?:,\s+(?=[^\d\s]))/)))
    .map((l) => l.replace(/^\s*(?:[-*]|\d+[).]\s)\s*/, '').trim()).filter((l) => l && /[a-záéíóúñ]/i.test(l)).slice(0, 200);
}

// --- parecido entre textos ---
function lev(a, b) {
  if (a === b) return 0; const m = a.length, n = b.length; if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
const simTok = (q, t) => {
  if (q === t) return 1;
  if (q.length >= 3 && t.startsWith(q)) return 0.92 - Math.min(0.2, (t.length - q.length) * 0.02);
  if (t.length >= 3 && q.startsWith(t)) return 0.85;
  if (q.replace(/s$/, '') === t.replace(/s$/, '')) return 0.97;
  const d = lev(q, t), mx = Math.max(q.length, t.length);
  return Math.max(0, 1 - d / mx) * (mx >= 4 ? 0.95 : 0.7);
};
const bigramas = (s) => { const x = ` ${s} `, out = new Map(); for (let i = 0; i < x.length - 1; i++) { const k = x.slice(i, i + 2); out.set(k, (out.get(k) || 0) + 1); } return out; };
function dice(a, b) {
  const A = bigramas(a), B = bigramas(b); let inter = 0, ta = 0, tb = 0;
  for (const v of A.values()) ta += v; for (const v of B.values()) tb += v;
  for (const [k, v] of A) inter += Math.min(v, B.get(k) || 0);
  return ta + tb ? (2 * inter) / (ta + tb) : 0;
}
const expandir = (s) => norm(s).split(' ').filter((t) => t && !RELLENO.has(t)).flatMap((t) => (SINONIMOS[t] || t).split(' '));

function puntaje(qTok, qTxt, p) {
  const pTok = p._tok, pTxt = p._txt;
  if (!pTok.length || !qTok.length) return 0;
  if (qTxt === pTxt) return 1;
  let suma = 0, peso = 0;
  for (const q of qTok) { const w = /^\d/.test(q) ? 0.5 : Math.min(1.4, 0.6 + q.length / 8); suma += w * Math.max(...pTok.map((t) => simTok(q, t))); peso += w; }
  const cubre = suma / peso;
  // cuántas palabras del producto quedaron sin nombrar (penaliza poco: "muzza" → "Muzzarella en barra")
  const extra = pTok.filter((t) => !qTok.some((q) => simTok(q, t) > 0.8)).length / pTok.length;
  const codigo = p._cod && qTok.includes(p._cod) ? 0.15 : 0;
  return Math.min(1, cubre * 0.72 + dice(qTxt, pTxt) * 0.28 - extra * 0.08 + codigo);
}

/** Propuesta para cada renglón: candidatos ordenados y cantidad convertida a la unidad del producto. */
function interpretar(texto, productos) {
  for (const p of productos) { if (!p._tok) { p._txt = expandir(p.nombre).join(' '); p._tok = p._txt.split(' ').filter((t) => t.length > 1 || /\d/.test(t)); p._cod = norm(p.codigo); } }
  return renglones(texto).map((original) => {
    const { resto, descripcion } = separarDescripcion(original);
    const r = partirRenglon(resto);
    const qTok = expandir(r.nombre), qTxt = qTok.join(' ');
    // solo stock → productos con gestión de stock; solo descripción → productos de venta (no ingredientes); las dos cosas → todos
    const base = descripcion && r.cant === null ? productos.filter((p) => p.tipo !== 'INGREDIENTE') : descripcion ? productos : productos.filter((p) => p.gestion_stock);
    const cand = qTok.length ? base.map((p) => ({ p, s: puntaje(qTok, qTxt, p) })).filter((x) => x.s >= 0.35).sort((a, b) => b.s - a.s || (a.p.tipo === 'INGREDIENTE' ? -1 : 0) - (b.p.tipo === 'INGREDIENTE' ? -1 : 0) || a.p.nombre.length - b.p.nombre.length).slice(0, 6) : [];
    const elegido = cand[0] && cand[0].s >= 0.55 ? cand[0] : null;
    let cantidad = r.cant, aviso = null;
    const cantTexto = r.cant === null ? null : Math.round(r.cant * 1000) / 1000;
    if (elegido && r.unidad && cantidad !== null) {
      const [base, f] = UNIDADES_TXT[r.unidad], uni = String(elegido.p.unidad || 'UN').toUpperCase();
      const uniBase = /^(KG|KGS|KILO)/.test(uni) ? 'KG' : /^(G|GR|GRS)$/.test(uni) ? 'G' : /^(LT|L|LTS|LITRO)/.test(uni) ? 'LT' : /^(ML|CC)$/.test(uni) ? 'ML' : 'UN';
      if (base === 'KG' && uniBase === 'KG') cantidad *= f;
      else if (base === 'KG' && uniBase === 'G') cantidad *= f * 1000;
      else if (base === 'LT' && uniBase === 'LT') cantidad *= f;
      else if (base === 'LT' && uniBase === 'ML') cantidad *= f * 1000;
      else if ((base === 'KG' && (uniBase === 'LT' || uniBase === 'ML')) || (base === 'LT' && (uniBase === 'KG' || uniBase === 'G'))) {
        cantidad *= f * (uniBase === 'ML' || uniBase === 'G' ? 1000 : 1);
        aviso = `Escribiste ${r.unidad} pero el producto se mide en ${uni}: se tomó 1 kg = 1 litro`;
      }
      else if (base !== 'UN' && uniBase === 'UN') aviso = `Escribiste ${r.unidad} pero el producto se cuenta en ${uni}: revisá la cantidad`;
      else if (base === 'UN' && uniBase !== 'UN') aviso = `El producto se cuenta en ${uni}: revisá la cantidad`;
    }
    if (cantidad !== null && !Number.isInteger(cantidad)) { const red = Math.round(cantidad); aviso = `${aviso ? aviso + '. ' : ''}El stock se lleva en números enteros: ${String(Math.round(cantidad * 1000) / 1000).replace('.', ',')} se redondeó a ${red}`; cantidad = red; }
    if (elegido && cantidad !== null && !elegido.p.gestion_stock) aviso = `${aviso ? aviso + '. ' : ''}"${elegido.p.nombre}" no tiene gestión de stock: de este renglón solo se actualiza la descripción`;
    if (r.envase && !aviso) aviso = `Dice "${r.envase}": verificá si la cantidad va en ${elegido ? elegido.p.unidad : 'unidades'}`;
    let conf = !elegido ? 'nada' : elegido.s >= 0.85 ? 'alta' : elegido.s >= 0.68 ? 'media' : 'baja';
    // Dos candidatos casi iguales (p. ej. "Hielo Rolo" y "Hielo molido", o el ingrediente y el producto de venta): que lo confirme el usuario
    if (elegido && cand[1] && cand[0].s - cand[1].s < 0.04) { if (conf === 'alta') conf = 'media'; const otro = cand[1].p; aviso = `${aviso ? aviso + '. ' : ''}También puede ser "${otro.nombre}"${otro.tipo !== elegido.p.tipo ? ` (${otro.tipo === 'INGREDIENTE' ? 'ingrediente' : 'producto'})` : ''}`; }
    return {
      original, nombre: r.nombre, descripcion: descripcion ? descripcion.slice(0, 2000) : null, descripcion_explicita: !!descripcion,
      // para crear el producto si no existe
      nuevo: { nombre: nombreEscrito(resto).slice(0, 200), unidad: (r.unidad && UNIDAD_NUEVA[r.unidad]) || 'UN', cantidad: cantTexto === null ? null : Math.round(cantTexto),
        tipo: r.unidad && UNIDAD_NUEVA[r.unidad] ? 'INGREDIENTE' : (descripcion && r.cant === null ? 'PRODUCTO' : 'INGREDIENTE') },
      cantidad, unidad_texto: r.unidad || r.envase || null, aviso, confianza: conf,
      producto_id: elegido ? elegido.p.id : null,
      candidatos: cand.map((c) => ({ id: c.p.id, codigo: c.p.codigo, nombre: c.p.nombre, unidad: c.p.unidad, tipo: c.p.tipo, descripcion: c.p.descripcion || null, fudo: !!(c.p.fudo_id || c.p.fudo_bar_id), gestion_stock: !!c.p.gestion_stock, categoria: c.p.categoria, stock: c.p.stock, puntaje: Math.round(c.s * 100) })),
    };
  });
}

module.exports = function registrarTextoStock({ route, query, fail, permitirAlguno, toInt, exigirAlmacen, sqlProdSuc }) {
  route('POST', '/api/stock/interpretar', async ({ user, body }) => {
    permitirAlguno(user, 'ajustar', 'recibir', 'consumir');
    const texto = String(body.texto || '').slice(0, 20000);
    if (!texto.trim()) fail(400, 'Pegá o escribí la lista de productos con sus cantidades');
    const alm = toInt(body.almacen_id);
    if (!Number.isInteger(alm)) fail(400, 'Elegí el almacén');
    exigirAlmacen(user, alm, 'almacén');
    const { rows: a } = await query('SELECT id, sucursal_id FROM almacenes WHERE id = $1 AND activo', [alm]);
    if (!a[0]) fail(400, 'Almacén inexistente o inactivo');
    const suc = a[0].sucursal_id == null ? null : Number(a[0].sucursal_id);
    const { rows } = await query(`SELECT p.id, p.codigo, p.nombre, p.unidad, p.categoria, p.tipo, p.descripcion, p.fudo_id, p.fudo_bar_id, p.gestion_stock, COALESCE(s.cantidad, 0) AS stock
      FROM productos p LEFT JOIN stock s ON s.producto_id = p.id AND s.almacen_id = $1
      WHERE p.activo ${sqlProdSuc(user, 'p.id')}
        ${suc ? `AND (NOT EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = p.id) OR EXISTS (SELECT 1 FROM producto_sucursales ps WHERE ps.producto_id = p.id AND ps.sucursal_id = ${suc}))` : ''}`, [alm]);
    const productos = rows.map((r) => ({ ...r, id: Number(r.id), stock: Number(r.stock), tipo: r.tipo || 'PRODUCTO', gestion_stock: r.gestion_stock === true || r.gestion_stock === 't' }));
    if (!productos.length) fail(400, 'Ese almacén no tiene productos');
    const lineas = interpretar(texto, productos);
    if (!lineas.length) fail(400, 'No encontré renglones con productos en el texto');
    return { lineas };
  });
};
module.exports.interpretar = interpretar;
module.exports.partirRenglon = partirRenglon;
module.exports.renglones = renglones;
module.exports.separarDescripcion = separarDescripcion;
module.exports.nombreEscrito = nombreEscrito;
