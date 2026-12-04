// Juegos → Gran Premio Delivery: carrera de autos estilo F1 con delivery de pizza.
// Cada celular simula y dibuja su auto (vista detrás del auto); el servidor valida el avance, cuenta vueltas,
// arma el ranking, reparte poderes de las cajas (turbo, aceite, bola de muzza, escudo), mueve las bolas,
// resuelve choques con aceite y bolas, maneja los premios y le avisa a la TV de las jugadas para la cámara EN VIVO.
const crypto = require('crypto');
const { aceptar } = require('./ws');
const qr = require('./qr');
const KP = require('../public/kart-pistas.js');

const salas = new Map();
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const COLORES = ['#c8281e', '#3d86e0', '#2f8f3c', '#f5c232', '#8e44ad', '#ff8a1f', '#16a5a5', '#e8579b', '#6b4f2a', '#4a4a4a', '#1d1d1d', '#9fb6cf'];
const PODERES = { turbo: '🔥 Turbo', aceite: '🫒 Aceite de oliva', bola: '🧀 Bola de muzza', escudo: '🛡️ Escudo de pala' };
const CFG_INICIAL = { pista: 1, vueltas: 3, premios: 3, premio: 'Cerveza gratis', ganador: true, maxSpeed: true, fueraPista: true, boxes: true };
const siNo = (v, base) => (v === undefined ? base : v === true || v === 'true' || v === 1);
const FUERA = 1.08;   // |x| más allá del pianito = fuera de pista
const limpiarCfg = (c = {}, base = CFG_INICIAL) => ({
  pista: KP.PISTAS[c.pista] ? Number(c.pista) : base.pista,
  vueltas: Number.isFinite(Number(c.vueltas)) ? Math.max(1, Math.min(6, Math.round(Number(c.vueltas)))) : base.vueltas,
  premios: Number.isFinite(Number(c.premios)) ? Math.max(0, Math.min(10, Math.round(Number(c.premios)))) : base.premios,
  premio: String(c.premio == null ? base.premio : c.premio).replace(/[<>"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30) || base.premio,
  ganador: siNo(c.ganador, base.ganador),
  maxSpeed: siNo(c.maxSpeed, base.maxSpeed !== false),
  fueraPista: siNo(c.fueraPista, base.fueraPista !== false),
  boxes: siNo(c.boxes, base.boxes !== false),
});
const nuevoCodigo = () => { let c; do { c = Array.from({ length: 4 }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join(''); } while (salas.has(c)); return c; };
const limpiarNombre = (n) => String(n || '').replace(/[<>"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const baseUrl = (req) => (process.env.PUBLIC_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`).replace(/\/$/, '');
const r2 = (n) => Math.round(n * 100) / 100;

// distancia con vuelta: cuánto está b delante de a sobre la pista (entre -L/2 y L/2)
const delta = (a, b, L) => { let d = (b - a) % L; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; };
const fmtMs = (ms) => { const t = ms / 1000; return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`; };
const progreso = (j, L) => (j.llego ? 1e15 - j.llego : j.lap * L + j.s);

function prepararPista(s) {
  s.P = KP.construir(s.cfg.pista);
  s.cajas = s.P.cajas.map((c) => ({ ...c, vuelve: 0 }));
  s.peligros = []; s.idPel = 1;
  const L = s.P.largo;
  s.cervezas = [];
  for (let k = 0; k < s.cfg.premios; k++) {
    for (let t = 0; t < 50; t++) {
      const ps = Math.floor((0.08 + Math.random() * 0.86) * L), px = r2((Math.random() * 1.3) - 0.65);
      if (s.cervezas.some((c) => Math.abs(delta(c.s, ps, L)) < L / (s.cfg.premios + 2)) || s.cajas.some((c) => Math.abs(delta(c.s, ps, L)) < 800)) continue;
      s.cervezas.push({ s: ps, x: px, por: null }); break;
    }
  }
}
const pistaMsg = (s) => ({ t: 'pista', id: s.P.id, cajas: s.cajas.map((c) => [c.id, c.s, c.x]), cervezas: s.cervezas.map((c) => [c.s, c.x, c.por ? 1 : 0]), premio: s.cfg.premio, vueltas: s.cfg.vueltas });
const publico = (s) => [...s.jugadores.values()].map((j) => ({ id: j.id, nombre: j.nombre, c: j.color, m: j.modelo || 'f1', conectado: !!(j.ws && j.ws.abierto) }));
function aTodos(s, m, conTv = true) { const txt = JSON.stringify(m); for (const j of s.jugadores.values()) if (j.ws && j.ws.abierto) j.ws.enviar(txt); if (conTv && s.tv && s.tv.abierto) s.tv.enviar(txt); }
const aTv = (s, m) => { if (s.tv && s.tv.abierto) s.tv.enviar(m); };
function ranking(s) {
  const L = s.P.largo;
  return [...s.jugadores.values()].sort((a, b) => progreso(b, L) - progreso(a, L));
}
const cervezasDe = (s, id) => s.cervezas.filter((c) => c.por && c.por.id === id).length;
// premios especiales: vuelta más rápida (Max Speed) y más tiempo fuera de pista
function especiales(s) {
  let ms = null, fp = null;
  for (const j of s.jugadores.values()) {
    if (j.mejor && (!ms || j.mejor < ms.mejor)) ms = j;
    if (j.fuera >= 1000 && (!fp || j.fuera > fp.fuera)) fp = j;
  }
  return { maxSpeed: ms ? { id: ms.id, nombre: ms.nombre, c: ms.color, ms: ms.mejor, vuelta: ms.mejorN } : null,
    fueraPista: fp ? { id: fp.id, nombre: fp.nombre, c: fp.color, ms: Math.round(fp.fuera) } : null };
}
function estado(s) {
  const L = s.P.largo, rk = ranking(s), lider = rk[0], esp = especiales(s), fin = s.fase === 'fin';
  return { t: 'estado', fase: s.fase, cuenta: s.cuentaFin ? s.cuentaFin - Date.now() : 0, inicio: s.inicio, ahora: Date.now(), fin: s.finEn ? s.finEn - Date.now() : null,
    cfg: s.cfg, pistas: KP.listar(),
    ranking: rk.map((j, i) => ({ id: j.id, nombre: j.nombre, c: j.color, puesto: i + 1, vuelta: Math.max(1, Math.min(s.cfg.vueltas, j.lap + 1)), llego: j.llego ? j.llego - s.inicio : null,
      dif: lider && !lider.llego && i > 0 && !j.llego ? Math.round(Math.max(0, progreso(lider, L) - progreso(j, L)) / KP.MAX_VEL * 10) / 10 : null, cervezas: cervezasDe(s, j.id), gana: !!(s.cfg.ganador && s.fase === 'fin' && i === 0 && j.llego),
      mejor: j.mejor || null, fuera: Math.round(j.fuera || 0), pit: !!j.pit, ms: !!(fin && s.cfg.maxSpeed && esp.maxSpeed && esp.maxSpeed.id === j.id), fp: !!(fin && s.cfg.fueraPista && esp.fueraPista && esp.fueraPista.id === j.id) })),
    especiales: esp,
    cervezas: { total: s.cervezas.length, quedan: s.cervezas.filter((c) => !c.por).length } };
}
function avisar(s) { aTodos(s, estado(s)); aTodos(s, { t: 'jug', lista: publico(s) }); }
function ubicarEnGrilla(s, j, i) {
  const L = s.P.largo, fila = Math.floor(i / 2);
  j.s = ((L - 500 - fila * 650) % L + L) % L; j.x = i % 2 ? 0.38 : -0.38; j.v = 0; j.lap = -1; j.giro = 0;
  j.llego = null; j.item = null; j.escudo = 0; j.spin = 0; j.turbo = 0; j.t = Date.now(); j.pasadaT = 0;
  j.lapIni = 0; j.mejor = 0; j.mejorN = 0; j.ultima = 0; j.fuera = 0; j.fueraDesde = 0; j.pastoT = 0; j.pit = false; j.parando = 0;
}
function nuevaCarrera(s) {
  clearTimeout(s.tFin); clearTimeout(s.tLargada);
  s.fase = 'lobby'; s.inicio = null; s.cuentaFin = null; s.finEn = null; s.orden = [];
  prepararPista(s);
  [...s.jugadores.values()].forEach((j, i) => ubicarEnGrilla(s, j, i));
  for (const j of s.jugadores.values()) if (j.ws && j.ws.abierto) j.ws.enviar({ t: 'grilla', s: j.s, x: j.x, lap: j.lap });
  aTodos(s, pistaMsg(s)); avisar(s);
}

// poder según el puesto: los de atrás reciben más turbos y bolas, los de adelante más aceite y escudos
function sortearPoder(s, j) {
  const rk = ranking(s), n = Math.max(1, rk.length - 1), f = rk.length > 1 ? rk.indexOf(j) / n : 0.5;
  const pesos = { turbo: 0.15 + 0.55 * f, bola: 0.25 + 0.2 * f, aceite: 0.45 - 0.3 * f, escudo: 0.3 - 0.1 * f };
  let r = Math.random() * Object.values(pesos).reduce((a, b) => a + b, 0);
  for (const [k, w] of Object.entries(pesos)) { r -= w; if (r <= 0) return k; }
  return 'turbo';
}

function tick(s) {
  if (!s.jugadores.size) return;
  const ahora = Date.now(), L = s.P.largo, dt = 0.1;
  if (s.fase === 'carrera') {
    // bolas de muzza: avanzan y buscan al de adelante
    for (const p of s.peligros) {
      if (p.tipo !== 'bola') continue;
      p.s = (p.s + p.v * dt) % L;
      let obj = null, mejor = 4500;
      for (const j of s.jugadores.values()) { if (j.id === p.dueno || j.llego) continue; const d = delta(p.s, j.s, L); if (d > 0 && d < mejor) { mejor = d; obj = j; } }
      if (obj) p.x += Math.max(-1.6 * dt, Math.min(1.6 * dt, obj.x - p.x));
    }
    s.peligros = s.peligros.filter((p) => p.hasta > ahora);
    // choques con aceite y bolas
    for (const p of [...s.peligros]) {
      for (const j of s.jugadores.values()) {
        if (j.llego || j.spin > ahora) continue;
        if (p.tipo === 'bola' && j.id === p.dueno) continue;
        if (p.tipo === 'aceite' && j.id === p.dueno && ahora - p.desde < 1500) continue;
        if (Math.abs(delta(j.s, p.s, L)) > (p.tipo === 'bola' ? 320 : 260) || Math.abs(j.x - p.x) > (p.tipo === 'bola' ? 0.3 : 0.28)) continue;
        s.peligros = s.peligros.filter((q) => q !== p);
        const quien = s.jugadores.get(p.dueno), por = quien ? quien.nombre : '';
        if (j.escudo > ahora) {
          j.escudo = 0;
          if (j.ws) j.ws.enviar({ t: 'escudo', tipo: p.tipo });
          aTv(s, { t: 'evento', tipo: 'escudo', id: j.id, txt: `¡El escudo de ${j.nombre} frenó ${p.tipo === 'bola' ? 'la bola de muzza' : 'el aceite'}!` });
        } else {
          j.spin = ahora + (p.tipo === 'bola' ? 1600 : 1200); j.turbo = 0;
          if (j.ws) j.ws.enviar({ t: 'golpe', tipo: p.tipo, por: p.tipo === 'bola' ? por : '' });
          if (quien && quien.ws && quien !== j) quien.ws.enviar({ t: 'acerto', a: j.nombre, tipo: p.tipo });
          aTv(s, { t: 'evento', tipo: p.tipo, id: j.id, txt: p.tipo === 'bola' ? `🧀 ¡${por} le dio a ${j.nombre} con una bola de muzza!` : `🫒 ¡${j.nombre} patinó en el aceite${quien && quien !== j ? ` de ${por}` : ''}!` });
        }
        break;
      }
    }
    // pasadas (para la cámara EN VIVO)
    const rk = ranking(s).map((j) => j.id);
    if (s.orden && s.orden.length === rk.length) {
      rk.forEach((id, i) => {
        const antes = s.orden.indexOf(id); const j = s.jugadores.get(id);
        if (antes > i && j && !j.llego && ahora - j.pasadaT > 2500) { j.pasadaT = ahora; const b = s.jugadores.get(s.orden[i]); aTv(s, { t: 'evento', tipo: 'pasada', id, txt: `🏁 ¡${j.nombre} pasó a ${b ? b.nombre : 'otro'} y va ${i + 1}.º!` }); }
      });
    }
    s.orden = rk;
    // cajas que vuelven a aparecer
    if (s.cajas.some((c) => c.vuelve && c.vuelve <= ahora)) { s.cajas.forEach((c) => { if (c.vuelve && c.vuelve <= ahora) c.vuelve = 0; }); aTodos(s, { t: 'cajas', off: s.cajas.filter((c) => c.vuelve).map((c) => c.id) }); }
  }
  const a = [...s.jugadores.values()].map((j) => [j.id, Math.round(j.s), r2(j.x), Math.round(j.v), j.giro || 0, (j.escudo > ahora ? 1 : 0) | (j.spin > ahora ? 2 : 0) | (j.turbo > ahora ? 4 : 0) | (j.llego ? 8 : 0), j.lap]);
  const o = s.peligros.map((p) => [p.tipo, Math.round(p.s), r2(p.x)]);
  aTodos(s, { t: 'pos', a, o });
  if (++s.n % 10 === 0) aTodos(s, estado(s));
}

function crearSala() {
  const s = { codigo: nuevoCodigo(), tv: null, jugadores: new Map(), fase: 'lobby', visto: Date.now(), colorI: 0, cfg: { ...CFG_INICIAL }, n: 0, orden: [] };
  prepararPista(s);
  s.tick = setInterval(() => tick(s), 100); s.tick.unref && s.tick.unref();
  salas.set(s.codigo, s);
  return s;
}
setInterval(() => { const ahora = Date.now(); for (const [c, s] of salas) if (!(s.tv && s.tv.abierto) && ahora - s.visto > 30 * 60e3) { clearInterval(s.tick); salas.delete(c); } }, 5 * 60e3).unref();

function largar(s) {
  if (s.fase === 'cuenta' || s.fase === 'carrera') return;
  if (s.fase === 'fin') nuevaCarrera(s);
  [...s.jugadores.values()].forEach((j, i) => { ubicarEnGrilla(s, j, i); if (j.ws && j.ws.abierto) j.ws.enviar({ t: 'grilla', s: j.s, x: j.x, lap: j.lap }); });
  s.fase = 'cuenta'; s.cuentaFin = Date.now() + 5000; avisar(s);
  s.tLargada = setTimeout(() => { if (s.fase !== 'cuenta') return; s.fase = 'carrera'; s.inicio = Date.now(); s.cuentaFin = null; for (const j of s.jugadores.values()) j.t = Date.now(); avisar(s); aTv(s, { t: 'evento', tipo: 'largada', txt: '🚦 ¡Largaron!' }); }, 5000);
}
function terminar(s) { if (s.fase === 'fin') return; s.fase = 'fin'; s.finEn = null; clearTimeout(s.tFin); avisar(s); }

function conectarTv(ws, codigo) {
  let s = codigo && salas.get(codigo);
  if (!s) s = crearSala();
  if (s.tv && s.tv !== ws && s.tv.abierto) s.tv.cerrar();
  s.tv = ws; s.visto = Date.now();
  ws.enviar({ t: 'sala', codigo: s.codigo }); ws.enviar(pistaMsg(s)); ws.enviar(estado(s)); ws.enviar({ t: 'jug', lista: publico(s) });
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
  let yo = null;
  ws.onmensaje = (m) => {
    s.visto = Date.now();
    const ahora = Date.now(), L = s.P.largo;
    if (m.t === 'unir' && !yo) {
      const id = String(m.id || '').slice(0, 40), nombre = limpiarNombre(m.nombre);
      const modelo = KP.MODELOS.some((x) => x.id === m.modelo) ? m.modelo : 'f1';
      if (!id) return;
      if (nombre.length < 2) return ws.enviar({ t: 'error', msg: 'Poné tu nombre (al menos 2 letras)' });
      const previo = s.jugadores.get(id);
      if (previo) { yo = previo; if (previo.ws && previo.ws !== ws && previo.ws.abierto) previo.ws.cerrar(); yo.ws = ws; yo.nombre = nombre; yo.modelo = modelo; }
      else {
        if (s.jugadores.size >= 16) return ws.enviar({ t: 'error', msg: 'La grilla está completa (16 autos). ¡Esperá la próxima carrera!' });
        yo = { id, nombre, ws, modelo, color: COLORES[s.colorI++ % COLORES.length] }; s.jugadores.set(id, yo);
        ubicarEnGrilla(s, yo, s.jugadores.size - 1);
      }
      ws.enviar({ t: 'unido', id: yo.id, color: yo.color, s: yo.s, x: yo.x, lap: yo.lap, item: yo.item });
      ws.enviar(pistaMsg(s)); ws.enviar({ t: 'cajas', off: s.cajas.filter((c) => c.vuelve).map((c) => c.id) }); avisar(s);
    } else if (yo && m.t === 'modelo') {
      if (KP.MODELOS.some((x) => x.id === m.modelo)) { yo.modelo = m.modelo; avisar(s); }
    } else if (yo && m.t === 'pos') {
      const ns = Number(m.s), nx = Number(m.x), nv = Number(m.v);
      if (![ns, nx, nv].every(Number.isFinite)) return;
      yo.giro = Math.max(-1, Math.min(1, Math.round(Number(m.giro) || 0)));
      const dt = Math.min(1.5, (ahora - yo.t) / 1000); yo.t = ahora;
      if (s.fase !== 'carrera' || yo.llego) { if (Math.abs(delta(yo.s, ns, L)) > 60 && !yo.llego) ws.enviar({ t: 'corr', s: yo.s, x: yo.x }); yo.v = yo.llego ? nv : 0; if (yo.llego) { yo.s = ((ns % L) + L) % L; yo.x = nx; } return; }
      const d = delta(yo.s, ns, L), tope = KP.MAX_VEL * (yo.turbo > ahora ? 1.55 : 1.32);
      if (d > tope * Math.max(dt, 0.1) * 1.4 + 900 || d < -1500 || Math.abs(nx) > 3.2) { ws.enviar({ t: 'corr', s: yo.s, x: yo.x }); return; }
      const antes = yo.s; yo.s = ((ns % L) + L) % L; yo.x = nx; yo.v = Math.max(0, Math.min(tope, nv));
      // parada en boxes: quieto en el lugar de parada de la calle de boxes al menos 2,5 s
      const enPit = KP.enPit(s.P, yo.s, nx), segI = Math.floor(yo.s / KP.SEG) % s.P.n;
      if (s.cfg.boxes && !yo.pit && enPit && Math.abs(segI - s.P.pit.para) <= 4 && nv < 400) {
        if (!yo.parando) { yo.parando = ahora; aTv(s, { t: 'evento', tipo: 'boxes', id: yo.id, txt: `🔧 ¡${yo.nombre} entra a boxes!` }); }
        else if (ahora - yo.parando >= KP.PIT_PARADA - 500) { yo.pit = true; yo.parando = 0; ws.enviar({ t: 'boxesOk' }); aTv(s, { t: 'evento', tipo: 'boxes', id: yo.id, txt: `🔧 ${yo.nombre} cambió gomas y sale de boxes` }); avisar(s); }
      } else if (!enPit) yo.parando = 0;
      // tiempo fuera de pista (lo mide el servidor)
      if (Math.abs(nx) > FUERA && !enPit && yo.v > 300) {
        yo.fuera = (yo.fuera || 0) + dt * 1000;
        if (!yo.fueraDesde) yo.fueraDesde = ahora;
        else if (ahora - yo.fueraDesde > 1200 && ahora - yo.pastoT > 9000) {
          yo.pastoT = ahora; const e = especiales(s).fueraPista;
          aTv(s, { t: 'evento', tipo: 'pasto', id: yo.id, txt: e && e.id === yo.id && s.cfg.fueraPista ? `🌾 ¡${yo.nombre} otra vez al pasto! Lidera "Fuera de Pista" con ${(e.ms / 1000).toFixed(1)} s` : `🌾 ${yo.nombre} se fue a pasear por el pasto…` });
        }
      } else yo.fueraDesde = 0;
      // vueltas: cruzar la línea hacia adelante suma, hacia atrás resta
      if (antes > L * 0.8 && yo.s < L * 0.2) {
        yo.lap++;
        // tiempo de vuelta: la primera vez que cruza la línea (desde la grilla) empieza a contar
        if (yo.lap === 0) yo.lapIni = ahora;
        else if (yo.lapIni) {
          const t = ahora - yo.lapIni; yo.lapIni = ahora; yo.ultima = t;
          const previo = especiales(s).maxSpeed, mejora = !yo.mejor || t < yo.mejor;
          if (mejora) { yo.mejor = t; yo.mejorN = yo.lap; }
          const record = mejora && (!previo || t < previo.ms);
          ws.enviar({ t: 'tiempo', ms: t, mejor: yo.mejor, record });
          if (record) aTv(s, { t: 'evento', tipo: 'record', id: yo.id, ms: t, txt: `⚡ ¡VUELTA MÁS RÁPIDA! ${yo.nombre} · ${fmtMs(t)}${s.cfg.maxSpeed ? ' · va por el premio Max Speed' : ''}` });
        }
        if (yo.lap >= s.cfg.vueltas && s.cfg.boxes && !yo.pit) {
          yo.lap = s.cfg.vueltas - 1;
          ws.enviar({ t: 'faltaBoxes' });
          aTv(s, { t: 'evento', tipo: 'aviso', id: yo.id, txt: `⚠️ ¡${yo.nombre} no paró en boxes! Tiene que dar otra vuelta` });
        } else if (yo.lap >= s.cfg.vueltas) {
          yo.llego = ahora;
          const puesto = [...s.jugadores.values()].filter((j) => j.llego).length;
          ws.enviar({ t: 'llegaste', puesto, ms: ahora - s.inicio });
          aTv(s, { t: 'evento', tipo: 'llegada', id: yo.id, txt: puesto === 1 ? `🏆 ¡${yo.nombre} GANA el Gran Premio!` : `🏁 ${yo.nombre} llegó ${puesto}.º` });
          if (puesto === 1) { s.finEn = ahora + 30000; s.tFin = setTimeout(() => terminar(s), 30000); }
          if ([...s.jugadores.values()].every((j) => j.llego)) terminar(s); else avisar(s);
        } else {
          ws.enviar({ t: 'vuelta', vuelta: yo.lap + 1 });
          if (yo.lap + 1 === s.cfg.vueltas && ranking(s)[0] === yo) aTv(s, { t: 'evento', tipo: 'final', id: yo.id, txt: `🏁 ¡Última vuelta! Lidera ${yo.nombre}` });
        }
      } else if (antes < L * 0.2 && yo.s > L * 0.8) yo.lap--;
      // ¿pasó por una cerveza?
      s.cervezas.forEach((c, i) => {
        if (c.por || Math.abs(delta(yo.s, c.s, L)) > 350 || Math.abs(yo.x - c.x) > 0.3) return;
        c.por = { id: yo.id, nombre: yo.nombre };
        ws.enviar({ t: 'premioTuyo', premio: s.cfg.premio, total: cervezasDe(s, yo.id) });
        aTodos(s, { t: 'cerveza', i, nombre: yo.nombre });
        aTv(s, { t: 'evento', tipo: 'premio', id: yo.id, txt: `🍺 ¡${yo.nombre} agarró una ${s.cfg.premio}!` });
      });
    } else if (yo && m.t === 'caja') {
      const c = s.cajas.find((k) => k.id === Number(m.id));
      if (!c || c.vuelve || yo.item || s.fase !== 'carrera' || yo.llego) return;
      if (Math.abs(delta(yo.s, c.s, L)) > 450 || Math.abs(yo.x - c.x) > 0.3) return;
      c.vuelve = ahora + 3000; yo.item = sortearPoder(s, yo);
      ws.enviar({ t: 'item', item: yo.item, nombre: PODERES[yo.item] });
      aTodos(s, { t: 'cajas', off: s.cajas.filter((k) => k.vuelve).map((k) => k.id) });
    } else if (yo && m.t === 'usar') {
      if (!yo.item || s.fase !== 'carrera' || yo.llego || yo.spin > ahora) return;
      const it = yo.item; yo.item = null;
      if (it === 'turbo') { yo.turbo = ahora + 2500; aTv(s, { t: 'evento', tipo: 'turbo', id: yo.id, txt: `🔥 ¡${yo.nombre} metió turbo!` }); }
      else if (it === 'escudo') yo.escudo = ahora + 9000;
      else if (it === 'aceite') s.peligros.push({ id: s.idPel++, tipo: 'aceite', s: ((yo.s - 420) % L + L) % L, x: yo.x, desde: ahora, hasta: ahora + 30000, dueno: yo.id });
      else if (it === 'bola') { s.peligros.push({ id: s.idPel++, tipo: 'bola', s: (yo.s + 450) % L, x: yo.x, v: Math.max(yo.v, 6000) + 5500, desde: ahora, hasta: ahora + 5000, dueno: yo.id }); aTv(s, { t: 'evento', tipo: 'tira', id: yo.id, txt: `🧀 ${yo.nombre} tiró una bola de muzza…` }); }
      ws.enviar({ t: 'usado', item: it });
    }
  };
  ws.oncierre = () => { if (yo && yo.ws === ws) aTodos(s, { t: 'jug', lista: publico(s) }); };
}

module.exports = function registrarKarts({ route, fail, permitir, server, currentUser }) {
  route('GET', '/api/karts/qr', async ({ user, url, req }) => {
    permitir(user, 'juegos');
    const c = String(url.searchParams.get('sala') || '').toUpperCase(); if (!salas.has(c)) fail(404, 'Sala inexistente');
    const link = `${baseUrl(req)}/karts?sala=${c}`;
    return { link, qr: qr.svg(link, { color: '#1a1010' }) };
  });
  server.on('upgrade', async (req, socket) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws/karts') return;
    if (url.searchParams.get('rol') === 'tv') {
      const user = await currentUser({ headers: { authorization: 'Bearer ' + (url.searchParams.get('token') || '') } }).catch(() => null);
      if (!user || !(user.permisos || []).includes('juegos')) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
      const ws = aceptar(req, socket); if (ws) conectarTv(ws, String(url.searchParams.get('sala') || '').toUpperCase());
    } else {
      const ws = aceptar(req, socket); if (ws) conectarJugador(ws, url.searchParams.get('sala'));
    }
  });
};
module.exports.PODERES = PODERES;
