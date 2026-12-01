// Juegos → Laberinto del Pizzaiolo: carrera en primera persona por un laberinto 3D hasta el horno.
// Cada celular dibuja su vista 3D; el servidor genera el laberinto, valida movimientos, golpes de pala y llegadas,
// y reparte las posiciones. La pantalla del bar muestra el mapa completo con cada jugador y su nombre.
// Hay premios escondidos (configurables) que se ganan pasando por encima, y cuatro niveles de laberinto.
const crypto = require('crypto');
const { aceptar } = require('./ws');
const qr = require('./qr');

const salas = new Map();
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const COLORES = ['#c8281e', '#3d86e0', '#2f8f3c', '#f5c232', '#8e44ad', '#ff8a1f', '#16a5a5', '#e8579b', '#6b4f2a', '#4a4a4a'];
const VEL = 3.2;            // casillas por segundo (el celular usa la misma)
// Niveles elegibles por el admin: habitaciones por lado y largo mínimo del camino más corto
const NIVELES = {
  1: { nom: 'Fácil', lado: 7, min: 40 },      // 15×15
  2: { nom: 'Medio', lado: 10, min: 80 },     // 21×21
  3: { nom: 'Difícil', lado: 14, min: 130 },  // 29×29
  4: { nom: 'Experto', lado: 19, min: 190 },  // 39×39 (2 a 3 minutos)
};
const CFG_INICIAL = { nivel: 4, premios: 5, premio: 'Cerveza gratis' };
const limpiarCfg = (c = {}, base = CFG_INICIAL) => ({
  nivel: NIVELES[c.nivel] ? Number(c.nivel) : base.nivel,
  premios: Number.isFinite(Number(c.premios)) ? Math.max(0, Math.min(10, Math.round(Number(c.premios)))) : base.premios,
  premio: String(c.premio == null ? base.premio : c.premio).replace(/[<>"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30) || base.premio,
});
const nuevoCodigo = () => { let c; do { c = Array.from({ length: 4 }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join(''); } while (salas.has(c)); return c; };
const limpiarNombre = (n) => String(n || '').replace(/[<>"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const baseUrl = (req) => (process.env.PUBLIC_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`).replace(/\/$/, '');

// ---------- laberinto ----------
function generar(cfg = CFG_INICIAL) {
  const NV = NIVELES[cfg.nivel] || NIVELES[4];
  for (let intento = 0; intento < 40; intento++) {
    const R = NV.lado, N = R * 2 + 1;
    const g = Array.from({ length: N }, () => Array(N).fill('#'));
    const vis = Array.from({ length: R }, () => Array(R).fill(false));
    const pila = [[0, 0]]; vis[0][0] = true; g[1][1] = '.';
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (pila.length) {
      const [cx, cy] = pila[pila.length - 1];
      const op = dirs.map(([dx, dy]) => [cx + dx, cy + dy, dx, dy]).filter(([x, y]) => x >= 0 && y >= 0 && x < R && y < R && !vis[y][x]);
      if (!op.length) { pila.pop(); continue; }
      const [x, y, dx, dy] = op[crypto.randomInt(op.length)];
      vis[y][x] = true; g[cy * 2 + 1 + dy][cx * 2 + 1 + dx] = '.'; g[y * 2 + 1][x * 2 + 1] = '.'; pila.push([x, y]);
    }
    // Atajos: abrir algunas paredes internas para que haya vueltas y los jugadores se crucen
    let abiertas = 0;
    for (let k = 0; k < 4000 && abiertas < Math.round(R * R * 0.07); k++) {
      const x = 1 + crypto.randomInt(N - 2), y = 1 + crypto.randomInt(N - 2);
      if (g[y][x] !== '#') continue;
      const h = (x % 2 === 0 && y % 2 === 1 && g[y][x - 1] === '.' && g[y][x + 1] === '.'), v = (x % 2 === 1 && y % 2 === 0 && g[y - 1][x] === '.' && g[y + 1][x] === '.');
      if (h || v) { g[y][x] = '.'; abiertas++; }
    }
    // Horno: la casilla más lejana (en recorrido) desde la salida
    const dist = Array.from({ length: N }, () => Array(N).fill(-1)); dist[1][1] = 0; const cola = [[1, 1]]; let lejos = [1, 1];
    while (cola.length) { const [x, y] = cola.shift(); for (const [dx, dy] of dirs) { const nx = x + dx, ny = y + dy; if (g[ny][nx] === '.' && dist[ny][nx] < 0) { dist[ny][nx] = dist[y][x] + 1; cola.push([nx, ny]); if (dist[ny][nx] > dist[lejos[1]][lejos[0]]) lejos = [nx, ny]; } } }
    const largo = dist[lejos[1]][lejos[0]];
    if (largo < NV.min && intento < 39) continue; // recorrido mínimo largo: partidas de 2 a 3 minutos
    // Decoración en pasillos (no bloquea): ayuda a orientarse
    const deco = []; const tipos = 4, maxDeco = Math.round(46 * (R * R) / 361);
    for (let k = 0; k < 600 && deco.length < maxDeco; k++) {
      const x = 1 + crypto.randomInt(N - 2), y = 1 + crypto.randomInt(N - 2);
      if (g[y][x] !== '.' || (x < 4 && y < 4) || (Math.abs(x - lejos[0]) < 3 && Math.abs(y - lejos[1]) < 3) || deco.some((d) => Math.abs(d[0] - x) + Math.abs(d[1] - y) < 4)) continue;
      deco.push([x, y, crypto.randomInt(tipos)]);
    }
    // Premios escondidos: preferentemente en callejones sin salida, lejos de la salida, del horno y entre sí
    const premios = [];
    const libres = []; for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) if (g[y][x] === '.' && dist[y][x] >= Math.max(8, largo * 0.15) && Math.abs(x - lejos[0]) + Math.abs(y - lejos[1]) > 4) {
      const paredes = dirs.filter(([dx, dy]) => g[y + dy][x + dx] === '#').length; libres.push([x, y, paredes === 3 ? 0 : 1, crypto.randomInt(1000)]); }
    libres.sort((a, b) => a[2] - b[2] || a[3] - b[3]);
    for (const sep of [Math.round(N / 3), Math.round(N / 5), 3]) for (const [x, y] of libres) {
      if (premios.length >= cfg.premios) break;
      if (premios.some((p) => Math.abs(p.x - 0.5 - x) + Math.abs(p.y - 0.5 - y) < sep) || deco.some((d) => d[0] === x && d[1] === y)) continue;
      premios.push({ x: x + 0.5, y: y + 0.5, por: null });
    }
    return { n: N, filas: g.map((r) => r.join('')), inicio: { x: 1.5, y: 1.5 }, horno: { x: lejos[0] + 0.5, y: lejos[1] + 0.5 }, deco, largo, nivel: cfg.nivel, premios, premio: cfg.premio };
  }
}
const esPared = (m, x, y) => { const fx = Math.floor(x), fy = Math.floor(y); return fx < 0 || fy < 0 || fx >= m.n || fy >= m.n || m.filas[fy][fx] === '#'; };
const vistaDirecta = (m, ax, ay, bx, by) => { for (let i = 1; i < 8; i++) { const k = i / 8; if (esPared(m, ax + (bx - ax) * k, ay + (by - ay) * k)) return false; } return true; };

// ---------- personajes perdidos en el laberinto ----------
// 0 guardacárcel · 1 perrito · 2 pizzaiolo · 3 DJ · 4 moza · 5 ratón
const NPC = [
  { nom: 'guardacárcel', vel: 0.9, cae: 'botella', golpe: '¡Se le cayó la birra al guardacárcel!' },
  { nom: 'perrito', vel: 1.8, esquiva: 'El perrito esquivó la pala 🐶' },
  { nom: 'pizzaiolo', vel: 1.1, golpe: '¡Mamma mia! 🤌' },
  { nom: 'DJ', vel: 1.0, cae: 'vinilo', golpe: '¡Se le cayó el vinilo al DJ!' },
  { nom: 'moza', vel: 1.3, cae: 'bandeja', golpe: '¡Se le cayó la bandeja a la moza!' },
  { nom: 'ratón', vel: 2.8, esquiva: 'El ratón se escapó 🐭' },
];
const CANT_NPC = { 1: 5, 2: 7, 3: 9, 4: 12 };
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function crearNpcs(m) {
  const n = CANT_NPC[m.nivel] || 8, tipos = [0, 1, 2, 3, 4, 5];
  while (tipos.length < n) tipos.push([0, 2, 3, 4, 5, 0, 1][crypto.randomInt(7)]);
  const out = [];
  for (const k of tipos) {
    for (let t = 0; t < 300; t++) {
      const x = 1 + crypto.randomInt(m.n - 2), y = 1 + crypto.randomInt(m.n - 2);
      if (m.filas[y][x] !== '.' || x + y < 8 || Math.abs(x + 0.5 - m.horno.x) + Math.abs(y + 0.5 - m.horno.y) < 4 || out.some((o) => Math.abs(o.x - x) + Math.abs(o.y - y) < 5)) continue;
      out.push({ k, x: x + 0.5, y: y + 0.5, a: crypto.randomInt(628) / 100, tx: x + 0.5, ty: y + 0.5, st: 0, obj: true, mira: false, huye: 0, sigue: null, hasta: 0 });
      break;
    }
  }
  return out;
}
const libre = (m, x, y) => !esPared(m, x, y);
function proximaCasilla(m, n) {
  const cx = Math.floor(n.x), cy = Math.floor(n.y);
  const atras = [Math.round(-Math.cos(n.a)), Math.round(-Math.sin(n.a))];
  let op = DIRS.filter(([dx, dy]) => libre(m, cx + dx + 0.5, cy + dy + 0.5));
  if (op.length > 1) op = op.filter(([dx, dy]) => !(dx === atras[0] && dy === atras[1]));
  const [dx, dy] = op[crypto.randomInt(op.length)] || [0, 0];
  n.tx = cx + dx + 0.5; n.ty = cy + dy + 0.5;
}
function moverNpcs(s, dt) {
  const m = s.mapa, ahora = Date.now(), jug = [...s.jugadores.values()].filter((j) => !j.llego);
  for (const n of s.npcs || []) {
    if (n.st > ahora) continue;
    const cerca = jug.map((j) => ({ j, d: Math.hypot(j.x - n.x, j.y - n.y) })).filter((o) => o.d < 6 && vistaDirecta(m, n.x, n.y, o.j.x, o.j.y)).sort((a, b) => a.d - b.d)[0];
    // El guardacárcel no dice nada: se queda quieto y te sigue con la mirada
    if (n.k === 0) { n.mira = !!cerca; if (cerca) { n.a = Math.atan2(cerca.j.y - n.y, cerca.j.x - n.x); continue; } }
    // El perrito se pega un rato al que encuentra
    if (n.k === 1 && n.huye < ahora) {
      if (!n.sigue && cerca && cerca.d < 3.5 && n.hasta < ahora - 4000) { n.sigue = cerca.j.id; n.hasta = ahora + 5000; }
      const j = n.sigue && s.jugadores.get(n.sigue);
      if (j && n.hasta > ahora && !j.llego && vistaDirecta(m, n.x, n.y, j.x, j.y)) {
        const d = Math.hypot(j.x - n.x, j.y - n.y); n.a = Math.atan2(j.y - n.y, j.x - n.x);
        if (d > 0.9) { const p = Math.min(d - 0.9, 2.6 * dt), nx = n.x + Math.cos(n.a) * p, ny = n.y + Math.sin(n.a) * p; if (libre(m, nx, ny)) { n.x = nx; n.y = ny; } }
        n.tx = Math.floor(n.x) + 0.5; n.ty = Math.floor(n.y) + 0.5; continue;
      }
      if (n.sigue) { n.sigue = null; n.hasta = ahora; }
    }
    const vel = NPC[n.k].vel * (n.huye > ahora ? 2.2 : 1);
    let p = vel * dt;
    for (let i = 0; i < 3 && p > 0; i++) {
      const d = Math.hypot(n.tx - n.x, n.ty - n.y);
      if (d < 0.001) { proximaCasilla(m, n); continue; }
      n.a = Math.atan2(n.ty - n.y, n.tx - n.x);
      if (d <= p) { n.x = n.tx; n.y = n.ty; p -= d; proximaCasilla(m, n); } else { n.x += (n.tx - n.x) / d * p; n.y += (n.ty - n.y) / d * p; p = 0; }
    }
  }
}
const npcsMsg = (s) => (s.npcs || []).map((n) => [n.k, Math.round(n.x * 100) / 100, Math.round(n.y * 100) / 100, Math.round(n.a * 100) / 100, (n.st > Date.now() ? 1 : 0) | (n.obj ? 0 : 2) | (n.mira ? 4 : 0)]);

// ---------- salas ----------
const publico = (s) => [...s.jugadores.values()].map((j) => ({ id: j.id, nombre: j.nombre, c: j.color, conectado: !!(j.ws && j.ws.abierto) }));
function aTodos(s, m, conTv = true) { const txt = JSON.stringify(m); for (const j of s.jugadores.values()) if (j.ws && j.ws.abierto) j.ws.enviar(txt); if (conTv && s.tv && s.tv.abierto) s.tv.enviar(txt); }
const estado = (s) => ({ t: 'estado', fase: s.fase, cuenta: s.cuentaFin ? s.cuentaFin - Date.now() : 0, inicio: s.inicio, ahora: Date.now(), llegaron: s.llegaron.map((l) => ({ ...l, premios: premiosDe(s, l.id) })), jugando: s.jugadores.size, fin: s.finEn ? s.finEn - Date.now() : null,
  cfg: s.cfg, niveles: NIVELES, premios: { total: s.mapa.premios.length, quedan: s.mapa.premios.filter((p) => !p.por).length, ganadores: ganadores(s) } });
const mapaMsg = (s) => ({ t: 'mapa', ...s.mapa, caidos: s.mapa.caidos || [], premios: s.mapa.premios.map((p) => [p.x, p.y, p.por ? 1 : 0]) });
const premiosDe = (s, id) => s.mapa.premios.filter((p) => p.por && p.por.id === id).length;
const ganadores = (s) => { const m = new Map(); for (const p of s.mapa.premios) if (p.por) { const g = m.get(p.por.id) || { id: p.por.id, nombre: p.por.nombre, n: 0 }; g.n++; m.set(p.por.id, g); } return [...m.values()]; };
function avisar(s) { aTodos(s, estado(s)); aTodos(s, { t: 'jug', lista: publico(s) }); }
function ubicarEnSalida(s, j, i) { const a = (i % 6) * 0.12 - 0.3; j.x = s.mapa.inicio.x + (i % 3 - 1) * 0.18; j.y = s.mapa.inicio.y + Math.floor(i / 3 % 3 - 1) * 0.18; j.a = Math.PI / 4 + a * 0.2; j.st = 0; j.llego = null; j.t = Date.now(); }
function nuevaCarrera(s) {
  s.mapa = generar(s.cfg); s.mapa.caidos = []; s.npcs = crearNpcs(s.mapa); s.fase = 'lobby'; s.llegaron = []; s.inicio = null; s.cuentaFin = null; s.finEn = null; clearTimeout(s.tFin);
  [...s.jugadores.values()].forEach((j, i) => ubicarEnSalida(s, j, i));
  aTodos(s, mapaMsg(s)); avisar(s);
}
function crearSala() {
  const s = { codigo: nuevoCodigo(), tv: null, jugadores: new Map(), fase: 'lobby', llegaron: [], visto: Date.now(), colorI: 0, cfg: { ...CFG_INICIAL } };
  s.mapa = generar(s.cfg); s.mapa.caidos = []; s.npcs = crearNpcs(s.mapa);
  s.tick = setInterval(() => {
    if (!s.jugadores.size) return;
    moverNpcs(s, 0.1);
    const j = [...s.jugadores.values()].map((p) => [p.id, Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.a * 100) / 100, p.st > Date.now() ? 1 : 0, p.llego ? 1 : 0]);
    aTodos(s, { t: 'pos', j, n: npcsMsg(s) });
  }, 100);
  s.tick.unref && s.tick.unref();
  salas.set(s.codigo, s);
  return s;
}
setInterval(() => { const ahora = Date.now(); for (const [c, s] of salas) if (!(s.tv && s.tv.abierto) && ahora - s.visto > 30 * 60e3) { clearInterval(s.tick); salas.delete(c); } }, 5 * 60e3).unref();

function largar(s) {
  if (s.fase === 'cuenta' || s.fase === 'carrera') return;
  if (s.fase === 'fin') { nuevaCarrera(s); }
  [...s.jugadores.values()].forEach((j, i) => ubicarEnSalida(s, j, i));
  s.fase = 'cuenta'; s.cuentaFin = Date.now() + 3500; avisar(s);
  setTimeout(() => { if (s.fase !== 'cuenta') return; s.fase = 'carrera'; s.inicio = Date.now(); s.cuentaFin = null; avisar(s); }, 3500);
}
function terminar(s) { if (s.fase === 'fin') return; s.fase = 'fin'; s.finEn = null; clearTimeout(s.tFin); avisar(s); }

function conectarTv(ws, codigo) {
  let s = codigo && salas.get(codigo);
  if (!s) s = crearSala();
  if (s.tv && s.tv !== ws && s.tv.abierto) s.tv.cerrar();
  s.tv = ws; s.visto = Date.now();
  ws.enviar({ t: 'sala', codigo: s.codigo }); ws.enviar(mapaMsg(s)); ws.enviar(estado(s)); ws.enviar({ t: 'jug', lista: publico(s) });
  ws.onmensaje = (m) => {
    s.visto = Date.now();
    if (m.t === 'largar') largar(s);
    else if (m.t === 'nuevo') nuevaCarrera(s);
    else if (m.t === 'config') { const antes = JSON.stringify(s.cfg); s.cfg = limpiarCfg(m, s.cfg); if (JSON.stringify(s.cfg) !== antes) { if (s.fase === 'lobby' || s.fase === 'fin') nuevaCarrera(s); else avisar(s); } }
    else if (m.t === 'terminar') terminar(s);
    else if (m.t === 'liberar') { for (const j of s.jugadores.values()) if (j.ws) { j.ws.enviar({ t: 'liberado' }); j.ws.cerrar(); } s.jugadores.clear(); nuevaCarrera(s); }
  };
  ws.oncierre = () => { s.visto = Date.now(); };
}

function conectarJugador(ws, codigo) {
  const s = salas.get(String(codigo || '').toUpperCase());
  if (!s) { ws.enviar({ t: 'error', msg: 'Esta sala ya no existe. Escaneá de nuevo el QR de la pantalla.' }); setTimeout(() => ws.cerrar(), 300); return; }
  let yo = null, ultPala = 0;
  ws.onmensaje = (m) => {
    s.visto = Date.now();
    if (m.t === 'unir' && !yo) {
      const id = String(m.id || '').slice(0, 40), nombre = limpiarNombre(m.nombre);
      if (!id) return;
      if (nombre.length < 2) return ws.enviar({ t: 'error', msg: 'Poné tu nombre (al menos 2 letras)' });
      const previo = s.jugadores.get(id);
      if (previo) { yo = previo; if (previo.ws && previo.ws !== ws && previo.ws.abierto) previo.ws.cerrar(); yo.ws = ws; yo.nombre = nombre; }
      else {
        if (s.jugadores.size >= 40) return ws.enviar({ t: 'error', msg: 'El laberinto está lleno (40 jugadores). ¡Esperá la próxima!' });
        yo = { id, nombre, ws, color: COLORES[s.colorI++ % COLORES.length] }; s.jugadores.set(id, yo);
        ubicarEnSalida(s, yo, s.jugadores.size - 1);
        if (s.fase === 'carrera') yo.tarde = true; // entra con la carrera empezada: arranca desde la salida igual
      }
      ws.enviar({ t: 'unido', id: yo.id, color: yo.color, x: yo.x, y: yo.y, a: yo.a, vel: VEL });
      ws.enviar(mapaMsg(s)); avisar(s);
    } else if (yo && m.t === 'mov') {
      const ahora = Date.now(); const dt = Math.min(1.5, (ahora - yo.t) / 1000); yo.t = ahora;
      const x = Number(m.x), y = Number(m.y), a = Number(m.a);
      if (![x, y, a].every(Number.isFinite)) return;
      yo.a = a;
      if (s.fase !== 'carrera' || yo.llego) { if (Math.hypot(x - yo.x, y - yo.y) > 0.05) ws.enviar({ t: 'corr', x: yo.x, y: yo.y }); return; }
      const d = Math.hypot(x - yo.x, y - yo.y);
      if (d > VEL * Math.max(dt, 0.12) * 1.5 + 0.35 || esPared(s.mapa, x, y)) { ws.enviar({ t: 'corr', x: yo.x, y: yo.y }); return; }
      yo.x = x; yo.y = y;
      // ¿pasó por un premio escondido?
      s.mapa.premios.forEach((p, i) => {
        if (p.por || Math.hypot(p.x - x, p.y - y) > 0.6) return;
        p.por = { id: yo.id, nombre: yo.nombre };
        ws.enviar({ t: 'premioTuyo', premio: s.mapa.premio, total: premiosDe(s, yo.id) });
        aTodos(s, { t: 'premio', i, nombre: yo.nombre, x: p.x, y: p.y });
        avisar(s);
      });
    } else if (yo && m.t === 'pala') {
      const ahora = Date.now(); if (ahora - ultPala < 800 || s.fase !== 'carrera' || yo.st > ahora) return; ultPala = ahora;
      for (const o of s.jugadores.values()) {
        if (o === yo || o.llego || o.st > ahora) continue;
        const dx = o.x - yo.x, dy = o.y - yo.y, d = Math.hypot(dx, dy);
        if (d > 1.35 || d < 0.01) continue;
        let dif = Math.atan2(dy, dx) - yo.a; while (dif > Math.PI) dif -= 2 * Math.PI; while (dif < -Math.PI) dif += 2 * Math.PI;
        if (Math.abs(dif) > 0.9 || !vistaDirecta(s.mapa, yo.x, yo.y, o.x, o.y)) continue;
        o.st = ahora + 1500;
        if (o.ws) o.ws.enviar({ t: 'golpe', dx: dx / d * 0.9, dy: dy / d * 0.9, por: yo.nombre });
        ws.enviar({ t: 'acerto', a: o.nombre });
        if (s.tv && s.tv.abierto) s.tv.enviar({ t: 'paf', x: o.x, y: o.y });
      }
      // personajes del laberinto
      (s.npcs || []).forEach((n, i) => {
        if (n.st > ahora) return;
        const dx = n.x - yo.x, dy = n.y - yo.y, d = Math.hypot(dx, dy);
        if (d > 1.35 || d < 0.01) return;
        let dif = Math.atan2(dy, dx) - yo.a; while (dif > Math.PI) dif -= 2 * Math.PI; while (dif < -Math.PI) dif += 2 * Math.PI;
        if (Math.abs(dif) > 0.9 || !vistaDirecta(s.mapa, yo.x, yo.y, n.x, n.y)) return;
        const T = NPC[n.k];
        if (T.esquiva) { n.huye = ahora + 2500; n.sigue = null; n.hasta = ahora; n.a = Math.atan2(dy, dx); ws.enviar({ t: 'acerto', a: T.nom, txt: T.esquiva, npc: n.k }); return; }
        n.st = ahora + 1800;
        if (T.cae && n.obj) { n.obj = false; const c = [Math.round((n.x + Math.cos(n.a) * 0.3) * 100) / 100, Math.round((n.y + Math.sin(n.a) * 0.3) * 100) / 100, T.cae]; s.mapa.caidos.push(c); aTodos(s, { t: 'caido', c }); }
        ws.enviar({ t: 'acerto', a: T.nom, txt: T.golpe, npc: n.k });
        if (s.tv && s.tv.abierto) s.tv.enviar({ t: 'paf', x: n.x, y: n.y });
      });
    } else if (yo && m.t === 'llegue') {
      if (s.fase !== 'carrera' || yo.llego) return;
      if (Math.hypot(yo.x - s.mapa.horno.x, yo.y - s.mapa.horno.y) > 1.2) return;
      yo.llego = Date.now();
      s.llegaron.push({ id: yo.id, nombre: yo.nombre, ms: yo.llego - s.inicio, puesto: s.llegaron.length + 1 });
      if (s.llegaron.length === 1) { s.finEn = Date.now() + 25000; s.tFin = setTimeout(() => terminar(s), 25000); }
      if (s.llegaron.length >= s.jugadores.size) terminar(s); else avisar(s);
    }
  };
  ws.oncierre = () => { if (yo && yo.ws === ws) aTodos(s, { t: 'jug', lista: publico(s) }); };
}

module.exports = function registrarLaberinto({ route, fail, permitir, server, currentUser }) {
  route('GET', '/api/laberinto/qr', async ({ user, url, req }) => {
    permitir(user, 'juegos');
    const c = String(url.searchParams.get('sala') || '').toUpperCase(); if (!salas.has(c)) fail(404, 'Sala inexistente');
    const link = `${baseUrl(req)}/laberinto?sala=${c}`;
    return { link, qr: qr.svg(link, { color: '#1a1010' }) };
  });
  server.on('upgrade', async (req, socket) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws/laberinto') return;
    if (url.searchParams.get('rol') === 'tv') {
      const user = await currentUser({ headers: { authorization: 'Bearer ' + (url.searchParams.get('token') || '') } }).catch(() => null);
      if (!user || !(user.permisos || []).includes('juegos')) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
      const ws = aceptar(req, socket); if (ws) conectarTv(ws, String(url.searchParams.get('sala') || '').toUpperCase());
    } else {
      const ws = aceptar(req, socket); if (ws) conectarJugador(ws, url.searchParams.get('sala'));
    }
  });
};
module.exports.generar = generar;
