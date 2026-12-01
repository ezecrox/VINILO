// Junín (estilizado) para el juego del Pizzaiolo: mundo abierto en casillas.
// Cuadrícula del centro con la numeración desde la plaza 25 de Mayo, el Vinilo Bar (Sáenz Peña 212)
// y El Galpón (Urquiza 77) armados según los planos, y algunos lugares conocidos. Distancias aproximadas.
//
// Códigos de casilla (un carácter):
//   pisos (se camina): ' ' asfalto · '.' vereda · '_' baldosa de plaza · 'g' pasto · 'r' balasto · 'l' riel
//                      'm' madera (bar) · 't' azulejo · 'p' cemento (galpón) · 'c' damero (iglesia) · 'o' mosaico (estación) · 'd' muelle
//   paredes altas:     '0' manzana · '1'..'9' fachadas · 'V' Vinilo Bar · 'G' El Galpón · 'M' Municipalidad · 'I' Iglesia
//                      'E' Estación · 'C' Teatro San Carlos · 'N' Banco Nación · 'S' Escuela N.º 1 · 'R' vagón · 'x' cerco
//                      interiores: 'i' bar · 'j' galpón · 'k' azulejo · 'a' iglesia · 's' estación
//   bajos (no se pasan, se ve por encima): 'b' barra · 'e' estantería · 'z' bacha · 'q' escenario · 'T' mesa · 'u' banco largo
//   invisibles que bloquean: 'H' base del horno · 'w' agua
const PISOS = " ._grlmtpcod";
const OPACOS = '0123456789VGMIECNSRxijkas';
const SOLIDOS = OPACOS + 'bezqTuHw';

const B = 30, S = 7, P = B + S;       // manzana, calle, paso
const NC = 8, NR = 5;                 // manzanas a lo ancho y a lo alto
const CALLES_V = ['Italia', 'Benito de Miguel', 'Mayor López', 'Arias', 'Urquiza', 'Gandini', 'Alberdi', '25 de Mayo', 'Av. San Martín'];
const CALLES_H = ['Belgrano', 'Rivadavia', 'Roque Sáenz Peña', 'General Paz', 'Pellegrini', 'Av. Circunvalación'];

// PRNG fijo: la ciudad es siempre igual
let semilla = 20261201;
const rnd = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };

function plano(ancho, fondo) {
  const g = Array.from({ length: fondo }, () => Array(ancho).fill(' '));
  const p = { ancho, fondo, g, props: [],
    rect(u0, v0, u1, v1, ch) { for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) g[v][u] = ch; return p; },
    set(u, v, ch) { g[v][u] = ch; return p; },
    prop(u, v, tipo, r = 0, extra = {}) { p.props.push({ u, v, tipo, r, ...extra }); return p; } };
  return p;
}

// Vinilo Bar (según el plano: dos salones, cocina al fondo, baño, barra junto a la puerta)
function planoBar() {
  const p = plano(18, 22);
  p.rect(6, 0, 17, 21, 'i').rect(7, 1, 16, 3, 't').set(15, 4, 't').set(16, 4, 't').rect(7, 5, 16, 20, 'm');
  p.rect(0, 7, 6, 21, 'i').rect(1, 8, 5, 11, 't').set(2, 12, 'm').set(3, 12, 'm').rect(1, 13, 5, 20, 'm').rect(6, 14, 6, 17, 'm');
  p.rect(2, 21, 4, 21, 'm').rect(8, 21, 11, 21, 'm');              // puertas a la calle
  p.rect(7, 6, 12, 6, 'b');                                          // mostrador de la cocina
  p.rect(8, 8, 8, 11, 'T');                                          // mesa larga
  p.rect(14, 8, 15, 9, 'T').rect(14, 11, 15, 12, 'T').rect(8, 15, 9, 16, 'T');
  p.rect(14, 17, 15, 20, 'b');                                       // barra
  p.rect(1, 13, 2, 14, 'T').rect(1, 16, 2, 17, 'T').rect(1, 19, 2, 19, 'T');
  p.prop(13.5, 17.6, 'taburete', 0.22).prop(13.5, 19, 'taburete', 0.22).prop(13.5, 20.3, 'taburete', 0.22);
  p.prop(9.5, 6.5, 'tocadiscos', 0, { elev: 0.55 });
  p.prop(14.9, 18.4, 'chopera', 0, { elev: 0.55 });
  return p;
}

// El Galpón (según el plano: horno al fondo a la izquierda, barras, estanterías, escenario, bacha y baño)
function planoGalpon() {
  const p = plano(20, 22);
  p.rect(0, 0, 19, 21, 'j').rect(1, 1, 18, 20, 'p');
  p.rect(5, 1, 10, 1, 'e').rect(12, 1, 18, 1, 'b').rect(18, 2, 18, 5, 'b');
  p.prop(12.8, 2.9, 'taburete', 0.22).prop(14.6, 2.9, 'taburete', 0.22).prop(16.4, 2.9, 'taburete', 0.22);
  p.rect(1, 6, 1, 10, 'e').rect(5, 4, 6, 10, 'b').rect(7, 4, 10, 4, 'b').rect(1, 12, 6, 12, 'z');
  p.rect(1, 15, 7, 15, 'j').rect(7, 15, 7, 20, 'j').set(7, 17, 't').set(7, 18, 't').rect(1, 16, 6, 20, 't');
  for (const [a, b, c, d] of [[8, 6, 9, 7], [12, 6, 13, 7], [15, 6, 16, 7], [9, 9, 10, 10], [12, 11, 13, 12], [9, 13, 10, 14], [13, 15, 14, 16], [8, 17, 9, 17], [11, 19, 16, 19]]) p.rect(a, b, c, d, 'T');
  p.rect(15, 9, 18, 13, 'q');
  p.rect(9, 21, 12, 21, 'p');                                        // puerta
  // horno a leña redondo
  const hu = 2.9, hv = 3.3;
  for (let v = 1; v <= 5; v++) for (let u = 1; u <= 4; u++) if (Math.hypot(u + 0.5 - hu, v + 0.5 - hv) < 1.75) p.set(u, v, 'H');
  p.prop(hu, hv, 'horno', 0);
  p.prop(7.5, 3, 'pizza', 0, { elev: 0.55 });
  return p;
}

function planoIglesia() {
  const p = plano(12, 18);
  p.rect(0, 0, 11, 17, 'a').rect(1, 1, 10, 16, 'c').rect(4, 2, 7, 2, 'b');
  for (let v = 6; v <= 14; v += 2) p.rect(1, v, 4, v, 'u').rect(7, v, 10, v, 'u');
  p.rect(5, 17, 6, 17, 'c');
  p.prop(6, 1.6, 'cruz', 0);
  return p;
}

function planoEstacion() {
  const p = plano(24, 14);
  p.rect(0, 0, 23, 13, 's').rect(1, 1, 22, 12, 'o').rect(3, 2, 9, 2, 'b');
  for (const v of [6, 9]) p.rect(4, v, 9, v, 'u').rect(14, v, 19, v, 'u');
  p.rect(10, 13, 13, 13, 'o');
  p.prop(16, 1.5, 'reloj', 0, { elev: 0.5 });
  return p;
}

function construir() {
  const W = NC * P + S + 14, H = NR * P + S;
  const g = Array.from({ length: H }, () => Array(W).fill('0'));
  const props = [], zonas = [];
  const set = (x, y, ch) => { if (x >= 0 && y >= 0 && x < W && y < H) g[y][x] = ch; };
  const fill = (x0, y0, x1, y1, ch) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, ch); };
  const manzana = (c, r) => { const x0 = c * P + S, y0 = r * P + S; return { x0, y0, x1: x0 + B - 1, y1: y0 + B - 1 }; };

  // calles
  for (let k = 0; k <= NC; k++) fill(k * P, 0, k * P + S - 1, H - 1, ' ');
  for (let r = 0; r <= NR; r++) fill(0, r * P, NC * P + S - 1, r * P + S - 1, ' ');
  // manzanas: vereda + fachadas por lotes
  for (let c = 0; c < NC; c++) for (let r = 0; r < NR; r++) {
    const m = manzana(c, r);
    fill(m.x0, m.y0, m.x1, m.y1, '.');
    fill(m.x0 + 2, m.y0 + 2, m.x1 - 2, m.y1 - 2, '0');
    const borde = [];
    for (let x = m.x0 + 2; x <= m.x1 - 2; x++) borde.push([x, m.y0 + 2]);
    for (let y = m.y0 + 3; y <= m.y1 - 2; y++) borde.push([m.x1 - 2, y]);
    for (let x = m.x1 - 3; x >= m.x0 + 2; x--) borde.push([x, m.y1 - 2]);
    for (let y = m.y1 - 3; y >= m.y0 + 3; y--) borde.push([m.x0 + 2, y]);
    let i = 0;
    while (i < borde.length) { const largo = 3 + Math.floor(rnd() * 6), ch = String(1 + Math.floor(rnd() * 9)); for (let k = 0; k < largo && i < borde.length; k++, i++) set(borde[i][0], borde[i][1], ch); }
    // faroles y árboles en la vereda (no en la plaza, el parque ni la laguna)
    if ((c === 1 && r === 1) || (c < 2 && r > 2) || (c > 4 && r === 4)) continue;
    for (let k = 4; k < B - 3; k += 8) { props.push({ x: m.x0 + 0.5, y: m.y0 + k + 0.5, tipo: 'farol', r: 0.15 }, { x: m.x1 + 0.5, y: m.y0 + k + 4.5, tipo: 'farol', r: 0.15 }); }
    for (let k = 7; k < B - 3; k += 8) { props.push({ x: m.x0 + k + 0.5, y: m.y0 + 0.5, tipo: 'arbol', r: 0.3 }, { x: m.x0 + k + 2.5, y: m.y1 + 0.5, tipo: 'arbol', r: 0.3 }); }
    props.push({ x: m.x0 + 0.6, y: m.y0 + 0.6, tipo: 'cartel', r: 0.1, txt: [CALLES_H[r], CALLES_V[c]] });
  }

  // ubica un plano en el borde de una manzana que da a la calle `lado` (N/S/E/O), corrido `off` casillas
  function ubicar(pl, c, r, lado, off, fachada) {
    const m = manzana(c, r), Wd = pl.ancho, D = pl.fondo;
    const map = (u, v) => {                     // casilla del plano → casilla del mapa (sin espejar, mirando desde la calle)
      if (lado === 'N') return [m.x0 + 2 + off + (Wd - 1 - u), m.y0 + 3 + (D - 1 - v)];
      if (lado === 'S') return [m.x0 + 2 + off + u, m.y1 - 3 - (D - 1 - v)];
      if (lado === 'E') return [m.x1 - 3 - (D - 1 - v), m.y0 + 2 + off + (Wd - 1 - u)];
      return [m.x0 + 3 + (D - 1 - v), m.y0 + 2 + off + u];
    };
    const mapF = (fu, fv) => {                  // coordenadas continuas
      if (lado === 'N') return [m.x0 + 2 + off + Wd - fu, m.y0 + 3 + D - fv];
      if (lado === 'S') return [m.x0 + 2 + off + fu, m.y1 - 2 - (D - fv)];
      if (lado === 'E') return [m.x1 - 2 - (D - fv), m.y0 + 2 + off + Wd - fu];
      return [m.x0 + 3 + D - fv, m.y0 + 2 + off + fu];
    };
    const fach = (u) => { const [x, y] = map(u, D - 1); return lado === 'N' ? [x, y - 1] : lado === 'S' ? [x, y + 1] : lado === 'E' ? [x + 1, y] : [x - 1, y]; };
    for (let v = 0; v < D; v++) for (let u = 0; u < Wd; u++) { const ch = pl.g[v][u]; if (ch !== ' ') { const [x, y] = map(u, v); set(x, y, ch); } }
    for (let u = 0; u < Wd; u++) { const [x, y] = fach(u), ch = pl.g[D - 1][u]; set(x, y, ch === ' ' ? '0' : PISOS.includes(ch) ? ch : fachada); }
    for (const pr of pl.props) { const [x, y] = mapF(pr.u, pr.v); props.push({ ...pr, x, y, u: undefined, v: undefined }); }
    const esq = [map(0, 0), map(Wd - 1, D - 1)];
    return { mapF, x0: Math.min(esq[0][0], esq[1][0]), y0: Math.min(esq[0][1], esq[1][1]), x1: Math.max(esq[0][0], esq[1][0]), y1: Math.max(esq[0][1], esq[1][1]) };
  }
  const fachada = (c, r, lado, off, largo, ch) => {
    const m = manzana(c, r);
    for (let k = 0; k < largo; k++) {
      if (lado === 'N') set(m.x0 + 2 + off + k, m.y0 + 2, ch); else if (lado === 'S') set(m.x0 + 2 + off + k, m.y1 - 2, ch);
      else if (lado === 'E') set(m.x1 - 2, m.y0 + 2 + off + k, ch); else set(m.x0 + 2, m.y0 + 2 + off + k, ch);
    }
  };

  // Plaza 25 de Mayo (c1, r1): pasto, senderos, pirámide de Mayo, bancos y árboles
  { const m = manzana(1, 1), cx = m.x0 + B / 2, cy = m.y0 + B / 2;
    fill(m.x0, m.y0, m.x1, m.y1, '.'); fill(m.x0 + 2, m.y0 + 2, m.x1 - 2, m.y1 - 2, 'g');
    for (let y = m.y0 + 2; y <= m.y1 - 2; y++) for (let x = m.x0 + 2; x <= m.x1 - 2; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
      if (Math.abs(dx) < 1.2 || Math.abs(dy) < 1.2 || Math.abs(Math.abs(dx) - Math.abs(dy)) < 1.1 || (d > 4 && d < 6)) set(x, y, '_');
      if (d <= 4) set(x, y, '_');
    }
    props.push({ x: cx, y: cy, tipo: 'piramide', r: 1.2 });
    for (const [dx, dy] of [[-8, -4], [-4, -8], [8, -4], [4, -8], [-8, 4], [-4, 8], [8, 4], [4, 8], [-10, -10], [10, -10], [-10, 10], [10, 10], [-11, 0.5], [11, 0.5], [0.5, -11], [0.5, 11]]) props.push({ x: cx + dx, y: cy + dy, tipo: 'arbol', r: 0.35 });
    for (const [dx, dy] of [[-3, -6.5], [3, -6.5], [-3, 6.5], [3, 6.5], [-6.5, -3], [-6.5, 3], [6.5, -3], [6.5, 3]]) props.push({ x: cx + dx, y: cy + dy, tipo: 'banco', r: 0.3 });
    for (const [dx, dy] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) props.push({ x: cx + dx, y: cy + dy, tipo: 'farol', r: 0.15 });
    props.push({ x: m.x0 + 3, y: m.y0 + 3, tipo: 'letrero', r: 0.15, txt: ['Plaza', '25 de Mayo'] });
    zonas.push({ nom: 'Plaza 25 de Mayo', x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1 });
  }
  // Frente a la plaza: Municipalidad e Iglesia San Ignacio (c0), Banco Nación (c2), Escuela N.º 1 (c1, r2)
  fachada(0, 1, 'E', 0, 13, 'M'); zonas.push({ nom: 'Municipalidad', ...(() => { const m = manzana(0, 1); return { x0: m.x1 - 2, y0: m.y0 + 2, x1: m.x1 - 2, y1: m.y0 + 14, solo: 1 }; })() });
  { const ig = ubicar(planoIglesia(), 0, 1, 'E', 14, 'I'); zonas.push({ nom: 'Iglesia San Ignacio', x0: ig.x0, y0: ig.y0, x1: ig.x1, y1: ig.y1 }); }
  fachada(2, 1, 'O', 0, 12, 'N'); fachada(1, 2, 'N', 6, 14, 'S'); fachada(4, 0, 'S', 4, 14, 'C');
  // El Galpón: Urquiza 77 (c3, r1, mirando a Urquiza, cerca de Sáenz Peña)
  const gal = ubicar(planoGalpon(), 3, 1, 'E', B - 4 - 20, 'G');
  zonas.push({ nom: 'El Galpón', x0: gal.x0, y0: gal.y0, x1: gal.x1, y1: gal.y1 });
  const [hx, hy] = gal.mapF(2.9, 3.3);
  // Vinilo Bar: Sáenz Peña 212 (c4, r2, mirando a Sáenz Peña, cerca de Urquiza)
  const bar = ubicar(planoBar(), 4, 2, 'N', 1, 'V');
  zonas.push({ nom: 'Vinilo Bar', x0: bar.x0, y0: bar.y0, x1: bar.x1, y1: bar.y1 });
  // Estación Junín (c7, r1) con el hall abierto a Rivadavia, y las vías al este
  { const m = manzana(7, 1);
    for (let x = m.x0 + 2; x <= m.x1 - 2; x++) { set(x, m.y0 + 2, 'E'); set(x, m.y1 - 2, 'E'); }
    for (let y = m.y0 + 2; y <= m.y1 - 2; y++) { set(m.x0 + 2, y, 'E'); set(m.x1 - 2, y, 'E'); }
    const est = ubicar(planoEstacion(), 7, 1, 'N', 1, 'E');
    zonas.push({ nom: 'Estación Junín', x0: est.x0, y0: est.y0, x1: est.x1, y1: est.y1 });
    const xr = NC * P + S;
    fill(xr, 1, W - 2, NR * P + S - 1, 'r');
    for (let y = 1; y < H - 1; y++) for (const x of [xr + 3, xr + 5, xr + 8, xr + 10]) set(x, y, 'l');
    fill(xr + 8, 3 * S + 20, xr + 10, 3 * S + 70, 'R');
    zonas.push({ nom: 'Vías del tren', x0: xr, y0: 0, x1: W - 1, y1: H - 1 });
    props.push({ x: m.x0 + 10, y: m.y0 + 1, tipo: 'letrero', r: 0.15, txt: ['Estación', 'Junín'] });
  }
  // Parque Borchex (c0-c1, r3-r4)
  { const x0 = S, y0 = 3 * P + S, x1 = 2 * P - 1, y1 = 5 * P - 1;
    fill(x0, y0, x1, y1, '.'); fill(x0 + 2, y0 + 2, x1 - 2, y1 - 2, 'g');
    for (let y = y0 + 2; y <= y1 - 2; y++) { const x = Math.round(x0 + (x1 - x0) / 2 + Math.sin((y - y0) / 7) * 12); fill(x - 1, y, x + 1, y, '_'); }
    for (let k = 0; k < 140; k++) { const x = x0 + 3 + rnd() * (x1 - x0 - 6), y = y0 + 3 + rnd() * (y1 - y0 - 6); if (g[Math.floor(y)][Math.floor(x)] === 'g' && !props.some((p) => p.tipo === 'arbol' && Math.hypot(p.x - x, p.y - y) < 2.2)) props.push({ x, y, tipo: 'arbol', r: 0.35 }); }
    props.push({ x: x0 + 3, y: y0 + 3, tipo: 'letrero', r: 0.15, txt: ['Parque', 'Borchex'] });
    zonas.push({ nom: 'Parque Borchex', x0, y0, x1, y1 });
  }
  // Laguna El Carpincho (sudeste) con muelle
  let muelle;
  { const x0 = 5 * P + S, y0 = 4 * P + S, x1 = W - 2, y1 = H - 2;
    fill(x0, y0, x1, y1, 'w'); fill(x0, y0, x1, y0 + 3, 'g'); fill(x0, y0, x1, y0, '.');
    const mx = x0 + 32; fill(mx, y0 + 1, mx + 1, y1 - 4, 'd'); fill(mx - 2, y1 - 6, mx + 3, y1 - 4, 'd'); muelle = { x: mx + 1, y: y1 - 5 };
    for (let x = x0 + 3; x < x1 - 2; x += 6) props.push({ x: x + 0.5, y: y0 + 2.5, tipo: 'arbol', r: 0.35 });
    for (let y = y0 + 5; y < y1 - 4; y += 7) props.push({ x: mx - 0.1, y: y + 0.5, tipo: 'farol', r: 0.12 });
    for (let k = 0; k < 9; k++) props.push({ x: x0 + 8 + rnd() * (x1 - x0 - 16), y: y0 + 8 + rnd() * (y1 - y0 - 12), tipo: k < 7 ? 'pato' : 'bote', r: 0 });
    props.push({ x: mx - 2.5, y: y0 + 1.5, tipo: 'letrero', r: 0.15, txt: ['Laguna', 'El Carpincho'] });
    zonas.push({ nom: 'Laguna El Carpincho', x0, y0, x1, y1 });
  }
  // Teatro San Carlos y Banco Nación como zonas (no se entra)
  { const m = manzana(4, 0); zonas.push({ nom: 'Teatro San Carlos', x0: m.x0 + 6, y0: m.y1 - 2, x1: m.x0 + 19, y1: m.y1 - 2, solo: 1 }); }
  { const m = manzana(2, 1); zonas.push({ nom: 'Banco Nación', x0: m.x0 + 2, y0: m.y0 + 2, x1: m.x0 + 2, y1: m.y0 + 13, solo: 1 }); }
  { const m = manzana(1, 2); zonas.push({ nom: 'Escuela N.º 1', x0: m.x0 + 8, y0: m.y0 + 2, x1: m.x0 + 21, y1: m.y0 + 2, solo: 1 }); }
  // cerco en el borde del mundo
  for (let x = 0; x < W; x++) { set(x, 0, 'x'); set(x, H - 1, 'x'); }
  for (let y = 0; y < H; y++) { set(0, y, 'x'); set(W - 1, y, 'x'); }
  // limpiar props que quedaron sobre algo sólido
  const filas = g.map((f) => f.join(''));
  const props2 = props.filter((p) => { const ch = filas[Math.floor(p.y)] && filas[Math.floor(p.y)][Math.floor(p.x)]; return p.tipo === 'pato' || p.tipo === 'bote' || p.tipo === 'horno' || (ch && !SOLIDOS.includes(ch)) || p.elev; })
    .map((p) => { const o = { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, t: p.tipo }; if (p.r) o.r = p.r; if (p.txt) o.txt = p.txt; if (p.elev) o.e = p.elev; return o; });

  const salaPlaza = manzana(1, 1), est = manzana(7, 1), mBar = manzana(4, 2);
  const salidas = {
    1: { nom: 'Frente al Vinilo Bar', x: mBar.x0 + 9.5, y: mBar.y0 - 3, a: Math.PI },
    2: { nom: 'Plaza 25 de Mayo', x: salaPlaza.x0 + B / 2, y: salaPlaza.y0 + B / 2 - 5, a: 0 },
    3: { nom: 'Estación Junín', x: est.x0 + 14, y: est.y0 + 10, a: -Math.PI / 2 },
    4: { nom: 'Muelle de la Laguna El Carpincho', x: muelle.x, y: muelle.y, a: -Math.PI / 2 },
  };
  const calles = {
    v: CALLES_V.map((nom, k) => ({ nom, a: k * P, b: k * P + S - 1 })),
    h: CALLES_H.map((nom, r) => ({ nom, a: r * P, b: r * P + S - 1 })),
  };
  return { w: W, h: H, filas, props: props2, zonas, calles, salidas, horno: { x: Math.round(hx * 100) / 100, y: Math.round(hy * 100) / 100 }, solidos: SOLIDOS, opacos: OPACOS, paso: P, calle: S };
}

const CIUDAD = construir();
module.exports = { CIUDAD, SOLIDOS, OPACOS };
