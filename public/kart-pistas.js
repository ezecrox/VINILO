// Gran Premio Delivery: pistas compartidas por el servidor (require) y por el navegador (window.KartPistas).
// Cada pista es una lista de tramos (entrada, recta, salida, curva, desnivel) al estilo de los juegos de carreras 2.5D.
// De ahí sale la geometría de los segmentos (curva y altura), el plano visto desde arriba y la ubicación de las cajas.
(function (raiz, fabrica) {
  const m = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = m; else raiz.KartPistas = m;
}(typeof self !== 'undefined' ? self : this, () => {
  const SEG = 200;            // largo de cada segmento (unidades del mundo)
  const MAX_VEL = SEG * 60;   // velocidad máxima: un segmento por cuadro a 60 fps
  const KMH = 320 / MAX_VEL;  // para mostrar km/h estilo F1

  // tramos: [entrada, recta, salida, curva (-6..6, + = derecha), desnivel en alturas de segmento]
  const PISTAS = {
    1: { id: 1, nombre: 'Circuito del Galpón', dificultad: 'Fácil', ancho: 2400, vueltas: 3, cielo: ['#7ec8f2', '#d9f1ff'], pasto: ['#4fa346', '#479c3f'],
      tramos: [[0, 60, 0, 0, 0], [30, 60, 30, 2, 0], [20, 80, 20, 0, 20], [30, 70, 30, 3, -20], [20, 60, 20, 0, 0], [40, 80, 40, 2.5, 30], [30, 60, 30, -1.5, 0],
        [30, 60, 30, 3, -30], [20, 90, 20, 0, 0], [30, 60, 30, 2, 0], [20, 60, 20, 0, 0]] },
    2: { id: 2, nombre: 'Autódromo Vinilo', dificultad: 'Media', ancho: 2100, vueltas: 3, cielo: ['#6fb7ea', '#e3f3ff'], pasto: ['#58a94d', '#4e9e44'],
      tramos: [[0, 80, 0, 0, 0], [25, 40, 25, 4, 0], [15, 30, 15, -3, 10], [15, 30, 15, 3.5, -10], [20, 100, 20, 0, 40], [30, 50, 30, 4.5, -40], [20, 60, 20, 0, 0],
        [20, 40, 20, -4, 20], [20, 40, 20, 5, -20], [30, 80, 30, 0, 0], [30, 60, 30, 3, 25], [20, 40, 20, -2.5, -25], [30, 60, 30, 4, 0], [20, 70, 20, 0, 0]] },
    3: { id: 3, nombre: 'Gran Premio de Junín', dificultad: 'Difícil', ancho: 1800, vueltas: 3, cielo: ['#5aa6e0', '#f2e6d0'], pasto: ['#5c9e45', '#53953e'],
      tramos: [[0, 90, 0, 0, 0], [20, 30, 20, 6, 0], [15, 20, 15, -5, 0], [15, 20, 15, 5.5, 20], [30, 120, 30, 0, 60], [20, 40, 20, -6, -30], [20, 40, 20, 6, -30],
        [15, 25, 15, -4, 0], [15, 25, 15, 4.5, 0], [25, 90, 25, 0, 30], [25, 40, 25, 6, -30], [15, 30, 15, -5.5, 15], [15, 30, 15, 5.5, -15], [30, 80, 30, 0, 0],
        [20, 50, 20, 5, 40], [20, 40, 20, -3, -40], [25, 60, 25, 6, 0], [20, 80, 20, 0, 0]] },
    // Autódromo Eusebio Marcilla (Junín, trazado 2011): 4,2 km, sentido horario, plano como la pampa.
    // Recta principal larga, chicana de frenada, el curvón rápido, la horquilla y la chicana antes de volver a la principal.
    4: { id: 4, nombre: 'Autódromo de Junín', dificultad: 'Media', ancho: 2200, vueltas: 3, cielo: ['#6db3e8', '#eef6ff'], pasto: ['#62a84c', '#5a9f45'],
      tramos: [[0, 150, 0, 0, 0], [10, 10, 10, 4.5, 0], [10, 10, 10, -4, 0], [25, 40, 25, 2.5, 0], [0, 90, 0, 0, 0], [40, 90, 40, 2, 0], [0, 80, 0, 0, 0],
        [15, 35, 15, 6, 0], [0, 55, 0, 0, 0], [10, 12, 10, -4.5, 0], [10, 12, 10, 4.5, 0], [0, 90, 0, 0, 0], [20, 40, 20, 3.5, 0], [0, 40, 0, 0, 0]] },
  };
  // autos para elegir en el celular (el dibujo de cada uno está en kart-motor.js)
  const MODELOS = [
    { id: 'f1', nombre: 'F1 Delivery' }, { id: 'f1-flecha', nombre: 'F1 Flecha' }, { id: 'f1-clasico', nombre: 'F1 Clásico 75' },
    { id: 'colapinto', nombre: 'Colapinto 43' }, { id: 'horno', nombre: 'Horno Rodante' }, { id: 'torino', nombre: 'Torino 380' }, { id: 'fitito', nombre: 'Fiat 600' },
  ];

  const easeIn = (a, b, p) => a + (b - a) * Math.pow(p, 2);
  const easeInOut = (a, b, p) => a + (b - a) * ((-Math.cos(p * Math.PI) / 2) + 0.5);

  /** Arma los segmentos (curva y altura) de una pista y su plano 2D cerrado. */
  function construir(id) {
    const P = PISTAS[id] || PISTAS[1];
    const segs = [];
    let y = 0;
    const agregar = (curva, yFin) => { const n = segs.length; segs.push({ i: n, curva, y1: y, y2: yFin }); y = yFin; };
    const tramo = (ent, rec, sal, curva, alto) => {
      const y0 = y, yF = y0 + alto * SEG, tot = ent + rec + sal;
      for (let n = 0; n < ent; n++) agregar(easeIn(0, curva, n / ent), easeInOut(y0, yF, (n + 1) / tot));
      for (let n = 0; n < rec; n++) agregar(curva, easeInOut(y0, yF, (ent + n + 1) / tot));
      for (let n = 0; n < sal; n++) agregar(easeInOut(curva, 0, n / sal), easeInOut(y0, yF, (ent + rec + n + 1) / tot));
    };
    for (const t of P.tramos) tramo(...t);
    // volver a la altura de largada
    if (Math.abs(y) > 1) tramo(20, 20, 20, 0, -y / SEG);
    const n = segs.length, largo = n * SEG;
    // plano: el rumbo gira según la curva; se escala para cerrar en 360° y se corrige el error de cierre
    const suma = segs.reduce((a, s) => a + s.curva, 0) || 1;
    const k = (2 * Math.PI) / suma;
    let ang = -Math.PI / 2, px = 0, py = 0;
    const pts = [];
    for (const s of segs) { pts.push([px, py]); ang += s.curva * k; px += Math.cos(ang); py += Math.sin(ang); }
    const ex = px, ey = py;
    pts.forEach((p, i) => { p[0] -= ex * i / n; p[1] -= ey * i / n; });
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [a, b] of pts) { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, a); y1 = Math.max(y1, b); }
    const esc = 1 / Math.max(x1 - x0, y1 - y0);
    const plano = pts.map(([a, b]) => [(a - x0) * esc, (b - y0) * esc]);
    // cajas de poderes: filas de 4 a lo ancho, en 4 lugares de la vuelta (en rectas, lejos de la largada)
    const cajas = [];
    for (const f of [0.17, 0.41, 0.63, 0.86]) {
      let i = Math.floor(n * f);
      for (let d = 0; d < 60 && Math.abs(segs[i % n].curva) > 1.5; d++) i++;
      [-0.6, -0.2, 0.2, 0.6].forEach((x) => cajas.push({ id: cajas.length, s: (i % n) * SEG + SEG / 2, x }));
    }
    // calle de boxes, a la izquierda antes de la meta: entrada, lugar de parada y salida (en segmentos)
    const pit = { entra: n - 80, para: n - 44, sale: n - 14 };
    return { pit, id: P.id, nombre: P.nombre, dificultad: P.dificultad, ancho: P.ancho, cielo: P.cielo, pasto: P.pasto, vueltas: P.vueltas, segs, n, largo, plano, ancho_plano: (x1 - x0) * esc, alto_plano: (y1 - y0) * esc, cajas };
  }

  /** ¿Está en la calle de boxes? (zona de boxes y del lado de adentro de la línea blanca de la izquierda) */
  const enPit = (P, s, x) => { const i = Math.floor(((s % P.largo) + P.largo) % P.largo / SEG) % P.n; return i >= P.pit.entra && i <= P.pit.sale && x < -1.1; };
  const PIT_X = -1.7, PIT_VEL = MAX_VEL * 0.3, PIT_PARADA = 3000;
  const listar = () => Object.values(PISTAS).map((p) => ({ id: p.id, nombre: p.nombre, dificultad: p.dificultad }));
  return { SEG, MAX_VEL, KMH, PISTAS, MODELOS, construir, listar, enPit, PIT_X, PIT_VEL, PIT_PARADA };
}));
