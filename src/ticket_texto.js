// Interpreta el texto de un ticket o factura argentina (el que saca el lector de texto del celular)
// y arma los datos del gasto: proveedor, CUIT, tipo y número de comprobante, fecha, total, medio de pago,
// ítems y una categoría sugerida. Sin IA: reglas para los formatos de tickets y facturas de Argentina.

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const soloDig = (s) => String(s || '').replace(/\D/g, '');

// "125.430,50" · "125430.50" · "$1.234" · "1,234.50" → número
function aNumero(t) {
  let s = String(t).replace(/[^\d.,]/g, ''); if (!s) return null;
  const uc = s.lastIndexOf(','), up = s.lastIndexOf('.');
  if (uc > -1 && up > -1) { s = uc > up ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''); }
  else if (uc > -1) { s = /,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''); }
  else if (up > -1) { const partes = s.split('.'); if (!(partes.length === 2 && partes[1].length <= 2)) s = s.replace(/\./g, ''); }
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
// importes de una línea (con decimales o con separador de miles, para no confundir cantidades o códigos)
const RE_IMPORTE = /\$?\s?(\d{1,3}(?:[.,\s]\d{3})+(?:[.,]\d{1,2})?|\d+[.,]\d{2})(?!\d)/g;
function importes(linea) { const out = []; let m; RE_IMPORTE.lastIndex = 0; while ((m = RE_IMPORTE.exec(linea))) { const n = aNumero(m[1].replace(/\s/g, '')); if (n !== null && n > 0) out.push(n); } return out; }

// CUIT válido (dígito verificador)
function cuitValido(c) {
  const d = soloDig(c); if (d.length !== 11) return false;
  const pes = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < 10; i++) s += Number(d[i]) * pes[i];
  let v = 11 - (s % 11); if (v === 11) v = 0; if (v === 10) v = 9; return v === Number(d[10]);
}

function fechaDe(texto, hoy) {
  const cands = [];
  const re = /\b(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{2,4})\b/g; let m;
  while ((m = re.exec(texto))) {
    let [, d, mes, a] = m; d = Number(d); mes = Number(mes); a = Number(a); if (a < 100) a += 2000;
    if (d < 1 || d > 31 || mes < 1 || mes > 12 || a < 2015 || a > 2100) continue;
    const f = `${a}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const previo = norm(texto.slice(Math.max(0, m.index - 30), m.index));
    const peso = /venc|vto/.test(previo) ? -1 : /fecha|emision|fec\b/.test(previo) ? 2 : /inicio|activ|cai|desde|hasta/.test(previo) ? -2 : 0;
    cands.push({ f, peso, venc: /venc|vto/.test(previo) });
  }
  const validas = cands.filter((c) => !hoy || c.f <= hoy);
  const fecha = validas.filter((c) => !c.venc).sort((a, b) => b.peso - a.peso)[0];
  const venc = cands.find((c) => c.venc);
  return { fecha: fecha ? fecha.f : null, vencimiento: venc ? venc.f : null };
}

const MEDIOS = [
  ['Cuenta corriente', /cuenta\s*corriente|cta\.?\s*cte|a\s*cuenta/],
  ['Transferencia', /transf|cbu|cvu|alias/],
  ['Mercado Pago', /mercado\s*pago|mercadopago|\bqr\b/],
  ['Tarjeta de débito', /debito|maestro|electron/],
  ['Tarjeta de crédito', /credito|visa|master|amex|cabal|naranja/],
  ['Efectivo', /efectivo|contado|su pago|vuelto/],
];

// Palabras de cada rubro (para sugerir la categoría cuando no hay historial del proveedor)
const RUBROS = [
  [['verdul', 'fruta', 'verdura'], ['tomate', 'lechuga', 'papa', 'cebolla', 'zanahoria', 'limon', 'naranja', 'banana', 'manzana', 'zapallo', 'morron', 'ajo', 'perejil', 'albahaca', 'rucula', 'palta', 'verdu', 'frut']],
  [['carnic', 'carne'], ['carne', 'bife', 'asado', 'vacio', 'pollo', 'cerdo', 'molida', 'chorizo', 'morcilla', 'lomo', 'nalga', 'peceto', 'matambre', 'milanesa', 'bondiola', 'costilla', 'carnic', 'frigorif']],
  [['fiamb'], ['jamon', 'queso', 'salame', 'mortadela', 'muzzarella', 'mozzarella', 'cheddar', 'panceta', 'fiambre', 'tybo', 'provolone']],
  [['bebid', 'barra'], ['coca', 'fernet', 'cerveza', 'gaseosa', 'sprite', 'fanta', 'quilmes', 'stella', 'brahma', 'gin', 'vodka', 'vino', 'aperol', 'campari', 'gancia', 'tonica', 'soda', 'agua mineral', 'whisky', 'ron ', 'licor', 'barril']],
  [['hielo'], ['hielo']],
  [['limpi'], ['lavandina', 'detergente', 'limpieza', 'trapo', 'esponja', 'desengrasante', 'alcohol', 'bolsa resid', 'rollo cocina', 'papel higien', 'jabon', 'cif ', 'virulana']],
  [['almac', 'supermerc', 'cocina'], ['harina', 'azucar', 'aceite', 'arroz', 'fideo', 'yerba', 'sal fina', 'leche', 'manteca', 'huevo', 'pan ', 'crema', 'vinagre', 'mayonesa', 'ketchup', 'mostaza', 'condimento', 'levadura', 'pimienta', 'oregano']],
  [['luz', 'electric', 'energ'], ['edenor', 'edesur', 'edea', 'edes', 'energia', 'kwh', 'cooperativa electr']],
  [['gas'], ['camuzzi', 'metrogas', 'naturgy', 'garrafa', 'gas natural']],
  [['internet', 'telefon'], ['telecom', 'fibertel', 'personal', 'claro', 'movistar', 'internet', 'telefonica']],
  [['mantenim', 'reparac', 'ferret', 'electric'], ['ferreteria', 'tornillo', 'pintura', 'lampara', 'cable', 'canilla', 'reparacion', 'plomer']],
  [['librer', 'papeler', 'oficina'], ['resma', 'birome', 'cuaderno', 'libreria', 'papeleria', 'toner', 'cartucho']],
  [['flete', 'transport', 'combust'], ['nafta', 'gasoil', 'ypf', 'shell', 'axion', 'combustible', 'peaje', 'flete', 'uber', 'remis']],
  [['descart', 'packag', 'envas'], ['descartable', 'bandeja', 'servilleta', 'sorbete', 'vaso plast', 'film', 'aluminio', 'packaging', 'caja pizza']],
];

function categoriaSugerida(textoN, categorias) {
  if (!categorias || !categorias.length) return null;
  let mejor = null;
  for (const [claves, palabras] of RUBROS) {
    const hits = palabras.reduce((n, p) => n + (textoN.includes(p) ? 1 : 0), 0); if (!hits) continue;
    // preferir la subcategoría (Madre › Hija) que nombra el rubro
    const cs = categorias.filter((c) => !c.madre && claves.some((k) => norm(c.nombre.split('›').pop()).includes(k)));
    const c = cs.sort((a, b) => (b.nombre.includes('›') ? 1 : 0) - (a.nombre.includes('›') ? 1 : 0))[0]
      || categorias.find((x) => !x.madre && claves.some((k) => norm(x.nombre).includes(k)));
    if (c && (!mejor || hits > mejor.hits)) mejor = { id: c.id, hits };
  }
  if (mejor) return mejor.id;
  // por defecto, una compra de mercadería genérica
  const hoja = (c) => norm(c.nombre.split('›').pop());
  const gen = categorias.find((c) => !c.madre && /mercader|insumo|compras? (varias|generales|eventuales)|^compras?\b/.test(hoja(c))) || categorias.find((c) => c.financiera === 'GOODS-PURCHASES' && /mercader|compra|proveed|insumo/.test(hoja(c)));
  return gen ? gen.id : null;
}

// Proveedor de Fudo cuyo nombre aparece en el texto
function proveedorEnTexto(textoN, proveedores) {
  const t = ' ' + textoN.replace(/[^a-z0-9]+/g, ' ') + ' ';
  let mejor = null;
  for (const p of proveedores || []) {
    const pal = norm(p.nombre).replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length >= 3 && !['sa', 'srl', 'sas', 'del', 'los', 'las', 'de', 'la', 'el', 'hnos', 'cia'].includes(w));
    if (!pal.length) continue;
    const hits = pal.filter((w) => t.includes(' ' + w + ' ')).length;
    const score = hits / pal.length;
    if (pal.length === 1 && pal[0].length < 5) continue;
    if (score >= 0.6 && (!mejor || score > mejor.score || (score === mejor.score && pal.length > mejor.n))) mejor = { p, score, n: pal.length };
  }
  return mejor ? mejor.p : null;
}

const RUIDO_NOMBRE = /factura|original|duplicado|tique|ticket|remito|recibo|cuit|iva |i\.v\.a|ing\.? ?br|inicio|fecha|domicilio|tel\b|tel\.|www|@|responsable|monotribut|consumidor|comprobante|cod\.|p\.?v\.?|punto de venta|nro|n°|numero|cajer|caja\b|bienvenid|gracias/;
function nombreComercio(lineas) {
  const sociedad = lineas.find((l) => /\b(s\.?\s?a\.?|s\.?\s?r\.?\s?l\.?|s\.?\s?a\.?\s?s\.?)\s*$/i.test(l.trim()) && l.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '').length >= 4);
  if (sociedad) return sociedad.trim();
  for (const l of lineas.slice(0, 8)) {
    const n = norm(l); const letras = n.replace(/[^a-z]/g, '');
    if (letras.length < 4 || RUIDO_NOMBRE.test(n) || /\d{4,}/.test(n)) continue;
    if (letras.length / n.replace(/\s/g, '').length < 0.6) continue;
    return l.trim().replace(/\s{2,}/g, ' ');
  }
  return null;
}

/**
 * @param {string} texto  texto leído del ticket
 * @param {{categorias, proveedores, hoy}} ctx
 */
function interpretarTicket(texto, ctx = {}) {
  const lineas = String(texto || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const todoN = norm(lineas.join('\n'));
  // CUIT del emisor: el primero válido (el del cliente aparece después, en facturas A)
  const cuits = [...lineas.join('\n').matchAll(/\b(\d{2})[\s.-]?(\d{8})[\s.-]?(\d)\b/g)].map((m) => m[1] + m[2] + m[3]).filter((c) => /^(20|23|24|27|30|33|34)/.test(c));
  const cuit = cuits.find(cuitValido) || cuits[0] || null;
  // tipo y número de comprobante
  let tipo = null; const tm = /(factura|tique\s*factura|nota de credito|nota de debito|remito|recibo|tique|ticket)\s*(?:tipo\s*)?\(?\s*["']?([abcm])?\b/.exec(todoN);
  if (tm) tipo = (tm[1].replace(/\s+/g, ' ').replace(/^./, (c) => c.toUpperCase()) + (tm[2] ? ' ' + tm[2].toUpperCase() : '')).replace('Ticket', 'Tique').replace('credito', 'crédito').replace('debito', 'débito');
  let numero = null;
  const nm = /\b(\d{4,5})\s*-\s*(\d{6,8})\b/.exec(lineas.join(' ')) || /(?:p\.?\s?v\.?|pto\.?\s*(?:de\s*)?vta\.?|punto de venta)\s*:?\s*(\d{1,5}).{0,25}?(?:nro|n°|comp\.?|numero)\.?\s*:?\s*(\d{1,8})/i.exec(lineas.join(' '));
  if (nm) numero = `${nm[1].padStart(5, '0')}-${nm[2].padStart(8, '0')}`;
  else { const n2 = /(?:nro|n°|numero|ticket|comp\.?)\s*:?\s*(\d{3,12})\b/i.exec(lineas.join(' ')); if (n2) numero = n2[1]; }
  const { fecha, vencimiento } = fechaDe(lineas.join('\n'), ctx.hoy);
  // total: la línea TOTAL (no subtotal); si no, el importe más grande
  let total = null;
  const lTot = lineas.map((l, i) => ({ l, i, n: norm(l) })).filter((x) => /\btotal\b|importe\s*total|total\s*a\s*pagar|a\s*pagar|\bsaldo\b/.test(x.n) && !/sub\s*-?\s*total|total\s*(iva|neto|bonif|desc|item|unid|art)|cant/.test(x.n));
  for (const x of lTot) { const im = importes(x.l).concat(importes(lineas[x.i + 1] || '').slice(0, 1)); const v = importes(x.l).length ? importes(x.l).pop() : im[0]; if (v && (!total || /total\s*a\s*pagar|importe\s*total/.test(x.n) || v > total)) total = v; }
  const todos = lineas.flatMap(importes);
  if (!total && todos.length) total = Math.max(...todos);
  // medio de pago
  const medio = (MEDIOS.find(([, re]) => re.test(todoN)) || [null])[0];
  // ítems: texto + importe al final, sin totales ni impuestos
  const items = [];
  for (const l of lineas) {
    const n = norm(l); if (/total|iva|i\.v\.a|neto|percep|ret\.|impuesto|vuelto|cambio|pago|efectivo|tarjeta|cuit|fecha|desc\w*|bonif|recargo|saldo/.test(n)) continue;
    const im = importes(l); if (!im.length) continue;
    const detalle = l.replace(RE_IMPORTE, ' ').replace(/[$x*]\s*$/i, '').replace(/\s{2,}/g, ' ').trim();
    if (detalle.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '').length < 3) continue;
    items.push({ detalle: detalle.slice(0, 60), importe: im[im.length - 1] });
    if (items.length >= 15) break;
  }
  const prov = proveedorEnTexto(todoN, ctx.proveedores);
  const proveedor = nombreComercio(lineas);
  const descripcion = items.length ? items.slice(0, 4).map((i) => i.detalle.replace(/^\d+([.,]\d+)?\s*(x|un|kg|u)?\s*/i, '')).join(', ').slice(0, 100) : null;
  const encontrados = [cuit, fecha, total, numero].filter(Boolean).length;
  return {
    es_comprobante: encontrados >= 1 && !!total, proveedor: prov ? prov.nombre : proveedor, cuit, tipo, numero, fecha, vencimiento, total,
    medio_pago: medio, items, descripcion, proveedor_id: prov ? prov.id : null, categoria_id: categoriaSugerida(todoN, ctx.categorias),
    confianza: encontrados >= 3 ? 'media' : 'baja',
  };
}

module.exports = { interpretarTicket, aNumero, cuitValido, importes };
