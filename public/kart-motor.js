// Gran Premio Delivery: motor de dibujo 2.5D estilo F1 (celular y ventana EN VIVO de la TV).
// Proyecta los segmentos de la pista desde la cámara detrás del auto, de adelante hacia el fondo, y dibuja
// escenografía, autos, cajas, aceite y bolas de muzza de atrás hacia adelante, recortados por las lomas.
(function () {
  const KP = window.KartPistas, SEG = KP.SEG;
  const lienzo = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
  let sem = 1; const rnd = () => { sem = (sem * 16807) % 2147483647; return sem / 2147483647; };
  const FUENTE = '"Lilita One", Impact, sans-serif';

  // ---------- sprites ----------
  const autos = new Map();
  function auto(color, giro) {
    const k = color + giro; if (autos.has(k)) return autos.get(k);
    const c = lienzo(160, 96, (g) => {
      g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = '#141010';
      const t = giro * 6;                                        // al doblar, la carrocería se corre un poco
      // sombra
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(80, 90, 70, 6, 0, 0, 7); g.fill();
      // ruedas traseras
      g.fillStyle = '#1b1b1b'; g.fillRect(8 - t * .3, 50, 30, 40); g.fillRect(122 - t * .3, 50, 30, 40);
      g.fillStyle = '#333'; g.fillRect(12 - t * .3, 56, 22, 4); g.fillRect(126 - t * .3, 56, 22, 4); g.fillRect(12 - t * .3, 74, 22, 4); g.fillRect(126 - t * .3, 74, 22, 4);
      // pontones y motor
      g.fillStyle = color; g.beginPath(); g.moveTo(36 + t, 82); g.lineTo(42 + t, 48); g.lineTo(118 + t, 48); g.lineTo(124 + t, 82); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(46 + t, 52, 68, 6);
      g.fillStyle = '#141010'; g.fillRect(68 + t, 70, 24, 14); g.fillStyle = '#c8281e'; g.fillRect(74 + t, 74, 12, 6);   // luz de lluvia
      // caja de pizza arriba (delivery)
      g.fillStyle = '#e8c48a'; g.beginPath(); g.moveTo(54 + t, 46); g.lineTo(106 + t, 46); g.lineTo(100 + t, 30); g.lineTo(60 + t, 30); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#c8281e'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.fillText('PIZZA', 80 + t, 42);
      // casco
      g.fillStyle = '#f6ede3'; g.beginPath(); g.arc(80 + t * 1.2, 28, 9, Math.PI, 0); g.fill(); g.stroke(); g.fillStyle = color; g.fillRect(71 + t * 1.2, 24, 18, 4);
      // alerón trasero
      g.fillStyle = '#141010'; g.fillRect(26 + t * .6, 8, 108, 14); g.fillRect(30 + t * .6, 22, 4, 24); g.fillRect(126 + t * .6, 22, 4, 24);
      g.fillStyle = color; g.fillRect(30 + t * .6, 11, 100, 8); g.fillStyle = '#fff'; g.font = `11px ${FUENTE}`; g.fillText('DELIVERY', 80 + t * .6, 19);
    });
    autos.set(k, c); return c;
  }
  const SP = {
    arbol: lienzo(120, 180, (g) => { g.fillStyle = '#5a3a22'; g.fillRect(54, 110, 12, 70); for (let k = 0; k < 22; k++) { g.fillStyle = ['#2f6b37', '#3b7d43', '#265a2e'][k % 3]; g.beginPath(); g.arc(60 + Math.cos(k * 2.3) * (14 + k % 4 * 8), 70 + Math.sin(k * 2.3) * (14 + k % 3 * 10), 22, 0, 7); g.fill(); } }),
    pino: lienzo(90, 200, (g) => { g.fillStyle = '#5a3a22'; g.fillRect(40, 160, 10, 40); for (let k = 0; k < 5; k++) { g.fillStyle = k % 2 ? '#24572c' : '#2f6b37'; g.beginPath(); g.moveTo(45, 10 + k * 26); g.lineTo(85, 70 + k * 22); g.lineTo(5, 70 + k * 22); g.fill(); } }),
    cubiertas: lienzo(90, 60, (g) => { for (let f = 0; f < 3; f++) for (let c = 0; c < 4 - (f ? 1 : 0); c++) { const x = 12 + c * 22 + (f % 2) * 11, y = 50 - f * 16; g.fillStyle = '#1b1b1b'; g.beginPath(); g.ellipse(x, y, 11, 8, 0, 0, 7); g.fill(); g.fillStyle = (c + f) % 2 ? '#c8281e' : '#f6ede3'; g.fillRect(x - 11, y - 2, 22, 3); } }),
    tribuna: lienzo(300, 150, (g) => { g.fillStyle = '#8a929c'; g.beginPath(); g.moveTo(0, 150); g.lineTo(0, 60); g.lineTo(300, 20); g.lineTo(300, 150); g.fill();
      g.fillStyle = '#c8281e'; g.fillRect(0, 0, 300, 12); g.fillStyle = '#f6ede3'; for (let x = 0; x < 300; x += 30) g.fillRect(x, 0, 15, 12);
      for (let f = 0; f < 7; f++) for (let x = 6; x < 296; x += 9) { const y = 70 - x * 40 / 300 + f * 12; g.fillStyle = ['#f5c232', '#c8281e', '#3d86e0', '#f6ede3', '#2f8f3c', '#141010'][(x * 7 + f * 3) % 6]; g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill(); } }),
    boxes: lienzo(260, 120, (g) => { g.fillStyle = '#e9e3d5'; g.fillRect(0, 20, 260, 100); g.fillStyle = '#141010'; g.fillRect(0, 10, 260, 14); g.fillStyle = '#f5c232'; g.font = `16px ${FUENTE}`; g.textAlign = 'center'; g.fillText('PITS · DELIVERY', 130, 22);
      for (let k = 0; k < 4; k++) { g.fillStyle = '#2b2b2b'; g.fillRect(10 + k * 62, 50, 54, 70); g.fillStyle = ['#c8281e', '#3d86e0', '#f5c232', '#2f8f3c'][k]; g.fillRect(10 + k * 62, 44, 54, 6); } }),
    largada: lienzo(420, 160, (g) => { g.fillStyle = '#2b2b2b'; g.fillRect(6, 30, 12, 130); g.fillRect(402, 30, 12, 130); g.fillStyle = '#141010'; g.fillRect(0, 0, 420, 44);
      for (let x = 0; x < 420; x += 14) for (let y = 0; y < 2; y++) { g.fillStyle = (x / 14 + y) % 2 ? '#fff' : '#141010'; g.fillRect(x, 30 + y * 7, 14, 7); }
      g.fillStyle = '#f5c232'; g.font = `22px ${FUENTE}`; g.textAlign = 'center'; g.fillText('GRAN PREMIO DELIVERY', 210, 24);
      for (let k = 0; k < 5; k++) { g.fillStyle = '#c8281e'; g.beginPath(); g.arc(150 + k * 30, 58, 8, 0, 7); g.fill(); } }),
    caja: lienzo(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(255,230,120,.9)'); gr.addColorStop(1, 'rgba(255,200,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#e8c48a'; g.strokeStyle = '#141010'; g.lineWidth = 2; g.fillRect(12, 14, 40, 36); g.strokeRect(12, 14, 40, 36); g.fillStyle = '#c8281e'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.fillText('?', 32, 42); }),
    cerveza: lienzo(48, 64, (g) => { g.fillStyle = 'rgba(255,207,63,.3)'; g.beginPath(); g.arc(22, 36, 22, 0, 7); g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#141010';
      g.fillStyle = '#f5b51e'; g.beginPath(); g.moveTo(8, 22); g.lineTo(34, 22); g.lineTo(32, 60); g.lineTo(10, 60); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.arc(36, 40, 8, -1.3, 1.3); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(12, 20, 6, 0, 7); g.arc(21, 16, 8, 0, 7); g.arc(30, 20, 6, 0, 7); g.fill(); g.stroke(); }),
    aceite: lienzo(120, 30, (g) => { g.fillStyle = 'rgba(40,36,10,.85)'; g.beginPath(); g.ellipse(60, 15, 56, 13, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(190,200,60,.5)'; g.beginPath(); g.ellipse(48, 11, 20, 4, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(120,200,255,.35)'; g.beginPath(); g.ellipse(76, 17, 14, 3, 0, 0, 7); g.fill(); }),
    bola: lienzo(64, 64, (g) => { g.fillStyle = '#f6efd6'; g.beginPath(); g.arc(32, 32, 26, 0, 7); g.fill(); g.strokeStyle = '#141010'; g.lineWidth = 2.5; g.stroke(); g.fillStyle = '#e9d9a2'; [[22, 24, 6], [40, 30, 7], [30, 44, 5]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }); g.fillStyle = '#c8281e'; g.beginPath(); g.arc(38, 46, 4, 0, 7); g.fill(); }),
    llama: lienzo(60, 50, (g) => { const gr = g.createLinearGradient(0, 0, 0, 50); gr.addColorStop(0, '#fff6a8'); gr.addColorStop(.5, '#ff8a1f'); gr.addColorStop(1, 'rgba(200,40,30,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(10, 0); g.quadraticCurveTo(30, 60, 50, 0); g.fill(); }),
  };
  const CARTELES = [['VINILO BAR', '#141010', '#ff5a4a'], ['EL GALPÓN', '#141010', '#f5c232'], ['VINILO COINS', '#c8281e', '#fff'], ['PIZZA AL TOQUE', '#f5c232', '#141010'], ['DELIVERY 🍕', '#2f8f3c', '#fff'], ['MUZZA RACING', '#3d86e0', '#fff']];
  const cartel = CARTELES.map(([t, f, c]) => lienzo(320, 140, (g) => { g.fillStyle = '#555'; g.fillRect(40, 80, 10, 60); g.fillRect(270, 80, 10, 60); g.fillStyle = f; g.fillRect(0, 0, 320, 90); g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(4, 4, 312, 82);
    g.fillStyle = c; g.font = `40px ${FUENTE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const k = Math.min(1, 290 / g.measureText(t).width); g.save(); g.translate(160, 47); g.scale(k, 1); g.fillText(t, 0, 0); g.restore(); }));
  // ancho en el mundo (en anchos de pista) de cada sprite
  const ANCHO = { arbol: 0.9, pino: 0.6, cubiertas: 0.5, tribuna: 2.2, boxes: 2.2, largada: 2.6, cartel: 1.2, caja: 0.22, cerveza: 0.17, aceite: 0.45, bola: 0.2, auto: 0.34 };

  // ---------- escenografía (fija por pista) ----------
  const escenarios = new Map();
  function escenografia(P) {
    if (escenarios.has(P.id)) return escenarios.get(P.id);
    sem = 777 + P.id * 31;
    const porSeg = Array.from({ length: P.n }, () => []);
    const poner = (i, img, x, ancho) => porSeg[((i % P.n) + P.n) % P.n].push({ img, x, ancho });
    poner(4, SP.largada, 0, ANCHO.largada);
    for (let i = 8; i < 60; i += 9) { poner(i, SP.tribuna, -1.9, ANCHO.tribuna); poner(i + 4, SP.tribuna, 1.9, ANCHO.tribuna); }
    for (let i = P.n - 40; i < P.n; i += 10) poner(i, SP.boxes, -2.1, ANCHO.boxes);
    for (let i = 70; i < P.n - 40; i++) {
      const s = P.segs[i];
      if (Math.abs(s.curva) > 1.8 && i % 5 === 0) poner(i, SP.cubiertas, Math.sign(s.curva) * 1.25, ANCHO.cubiertas);
      if (i % 47 === 0) { const lado = s.curva > 0.5 ? -1 : 1; poner(i, cartel[Math.floor(rnd() * cartel.length)], lado * 1.35, ANCHO.cartel); }
      if (i % 9 === 0) { const lado = rnd() < .5 ? -1 : 1; poner(i, rnd() < .6 ? SP.arbol : SP.pino, lado * (1.6 + rnd() * 1.8), rnd() < .6 ? ANCHO.arbol : ANCHO.pino); }
      if (i % 120 === 60) for (let k = 0; k < 4; k++) poner(i + k * 4, SP.tribuna, (s.curva > 0 ? -1 : 1) * 2.0, ANCHO.tribuna);
    }
    // fondo acumulado (para el desplazamiento del paisaje)
    const acum = new Float32Array(P.n); let a = 0; for (let i = 0; i < P.n; i++) { acum[i] = a; a += P.segs[i].curva; }
    const fondo = { cielo: lienzo(1024, 200, (g) => { const gr = g.createLinearGradient(0, 0, 0, 200); gr.addColorStop(0, P.cielo[0]); gr.addColorStop(1, P.cielo[1]); g.fillStyle = gr; g.fillRect(0, 0, 1024, 200);
        g.fillStyle = 'rgba(255,255,255,.85)'; for (let k = 0; k < 9; k++) { const x = rnd() * 1024, y = 20 + rnd() * 70; for (let j = 0; j < 5; j++) { g.beginPath(); g.arc(x + j * 16, y + Math.sin(j) * 5, 14 + rnd() * 8, 0, 7); g.fill(); } } }),
      lomas: lienzo(1024, 120, (g) => { g.fillStyle = '#7aa86a'; g.beginPath(); g.moveTo(0, 120); for (let x = 0; x <= 1024; x += 16) g.lineTo(x, 60 + Math.sin(x / 90) * 18 + Math.sin(x / 37) * 8); g.lineTo(1024, 120); g.fill();
        // perfil de ciudad: tanque de agua, iglesia y edificios
        g.fillStyle = '#6b7f8f'; for (let x = 40; x < 1024; x += 120) { const h = 20 + (x * 13 % 40); g.fillRect(x, 70 - h, 26, h + 10); g.fillRect(x + 30, 80 - h / 2, 18, h / 2 + 10); }
        g.fillRect(500, 22, 6, 50); g.beginPath(); g.moveTo(490, 30); g.lineTo(516, 30); g.lineTo(503, 8); g.fill(); g.fillRect(780, 30, 30, 10); g.fillRect(793, 40, 4, 40); }),
      arboles: lienzo(1024, 80, (g) => { for (let x = 0; x < 1024; x += 14) { g.fillStyle = x % 28 ? '#3d7a3a' : '#356f33'; g.beginPath(); g.arc(x, 60 + Math.sin(x / 50) * 6, 14, 0, 7); g.fill(); } g.fillRect(0, 62, 1024, 18); }) };
    const r = { porSeg, acum, fondo }; escenarios.set(P.id, r); return r;
  }

  // ---------- render ----------
  function crear(pista) {
    const P = pista, N = P.n, L = P.largo, ANCHO_PISTA = P.ancho;
    const esc = escenografia(P);
    const camAlto = 1000, fov = 100, prof = 1 / Math.tan((fov / 2) * Math.PI / 180), distAuto = camAlto * prof, verSeg = 220;
    const proy = Array.from({ length: N }, () => ({ x1: 0, y1: 0, w1: 0, s1: 0, x2: 0, y2: 0, w2: 0, s2: 0, clip: 0, ok: false }));
    const segIdx = (z) => Math.floor(((z % L) + L) % L / SEG) % N;
    const altura = (z) => { const i = segIdx(z), s = P.segs[i], p = (((z % L) + L) % L - i * SEG) / SEG; return s.y1 + (s.y2 - s.y1) * p; };

    function poligono(g, x1, y1, x2, y2, x3, y3, x4, y4, color) { g.fillStyle = color; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.lineTo(x4, y4); g.closePath(); g.fill(); }

    /**
     * Dibuja la vista detrás del auto `cam` ({ s, x, v, giro, color, flags }) con los demás autos y objetos.
     * autos: [{ s, x, color, giro, nombre, flags }]; objetos: [{ s, x, tipo }] (caja, cerveza, aceite, bola).
     */
    function dibujar(g, W, H, cam, autos = [], objetos = [], opc = {}) {
      const posAuto = cam.s, pos = posAuto - distAuto;
      const base = segIdx(pos), bs = P.segs[base], basePct = (((pos % L) + L) % L - base * SEG) / SEG;
      const autoY = altura(posAuto);
      // fondo con paralaje según la curva acumulada
      const curvaAcum = esc.acum[base] + bs.curva * basePct;
      const capa = (img, vel, y, h) => { const off = ((curvaAcum * vel) % img.width + img.width) % img.width; const sw = img.width / 2; let sx = off; const dw = W;
        g.drawImage(img, sx, 0, Math.min(sw, img.width - sx), img.height, 0, y, dw * Math.min(sw, img.width - sx) / sw, h);
        if (img.width - sx < sw) g.drawImage(img, 0, 0, sw - (img.width - sx), img.height, dw * (img.width - sx) / sw, y, dw * (sw - (img.width - sx)) / sw, h); };
      const desn = (autoY / SEG) * 0.6;
      capa(esc.fondo.cielo, 0.6, 0, H * 0.55);
      capa(esc.fondo.lomas, 1.2, H * 0.24 + desn, H * 0.3);
      capa(esc.fondo.arboles, 2.0, H * 0.4 + desn * 1.5, H * 0.18);
      let maxy = H, x = 0, dx = -(bs.curva * basePct);
      for (let n = 0; n < verSeg; n++) {
        const i = (base + n) % N, s = P.segs[i], pr = proy[i];
        const vuelta = i < base ? L : 0;
        const camX = cam.x * ANCHO_PISTA, camY = autoY + camAlto, camZ = pos - vuelta;
        const z1 = i * SEG - camZ, z2 = (i + 1) * SEG - camZ;
        pr.ok = false; pr.clip = maxy;
        if (z1 <= prof) { pr.s1 = 0; x += dx; dx += s.curva; continue; }
        const sc1 = prof / z1, sc2 = prof / z2;
        pr.s1 = sc1; pr.x1 = Math.round(W / 2 + sc1 * (x - camX) * W / 2); pr.y1 = Math.round(H / 2 - sc1 * (s.y1 - camY) * H / 2); pr.w1 = Math.round(sc1 * ANCHO_PISTA * W / 2);
        pr.s2 = sc2; pr.x2 = Math.round(W / 2 + sc2 * (x + dx - camX) * W / 2); pr.y2 = Math.round(H / 2 - sc2 * (s.y2 - camY) * H / 2); pr.w2 = Math.round(sc2 * ANCHO_PISTA * W / 2);
        x += dx; dx += s.curva;
        if (pr.y2 >= pr.y1 || pr.y2 >= maxy) continue;
        pr.ok = true;
        const claro = Math.floor(i / 3) % 2;
        const niebla = Math.min(1, n / verSeg);
        // pasto
        g.fillStyle = P.pasto[claro]; g.fillRect(0, pr.y2, W, pr.y1 - pr.y2);
        // pianitos (rojo y blanco) en las curvas, línea blanca en las rectas
        const kerb = Math.abs(s.curva) > 0.6, r1 = pr.w1 / (kerb ? 6 : 14), r2 = pr.w2 / (kerb ? 6 : 14);
        const colKerb = kerb ? (claro ? '#d8301f' : '#f6ede3') : '#e9e6df';
        poligono(g, pr.x1 - pr.w1 - r1, pr.y1, pr.x1 - pr.w1, pr.y1, pr.x2 - pr.w2, pr.y2, pr.x2 - pr.w2 - r2, pr.y2, colKerb);
        poligono(g, pr.x1 + pr.w1 + r1, pr.y1, pr.x1 + pr.w1, pr.y1, pr.x2 + pr.w2, pr.y2, pr.x2 + pr.w2 + r2, pr.y2, colKerb);
        // asfalto
        poligono(g, pr.x1 - pr.w1, pr.y1, pr.x1 + pr.w1, pr.y1, pr.x2 + pr.w2, pr.y2, pr.x2 - pr.w2, pr.y2, claro ? '#5b5d63' : '#55575d');
        // largada a cuadros
        if (i < 2) { const k = 10; for (let c = 0; c < k; c++) { const a = c / k, b = (c + 1) / k; poligono(g, pr.x1 - pr.w1 + 2 * pr.w1 * a, pr.y1, pr.x1 - pr.w1 + 2 * pr.w1 * b, pr.y1, pr.x2 - pr.w2 + 2 * pr.w2 * b, pr.y2, pr.x2 - pr.w2 + 2 * pr.w2 * a, pr.y2, (c + i) % 2 ? '#fff' : '#141010'); } }
        else if (claro) { const l1 = pr.w1 / 40, l2 = pr.w2 / 40; for (const f of [-1 / 3, 1 / 3]) poligono(g, pr.x1 + f * pr.w1 - l1, pr.y1, pr.x1 + f * pr.w1 + l1, pr.y1, pr.x2 + f * pr.w2 + l2, pr.y2, pr.x2 + f * pr.w2 - l2, pr.y2, 'rgba(255,255,255,.55)'); }
        if (niebla > 0.55) { g.fillStyle = `rgba(220,235,245,${((niebla - 0.55) / 0.45 * 0.8).toFixed(2)})`; g.fillRect(0, pr.y2, W, pr.y1 - pr.y2); }
        maxy = pr.y1;
      }
      // sprites de atrás hacia adelante
      const porSegAutos = new Map(), porSegObj = new Map();
      for (const a of autos) { const i = segIdx(a.s); if (!porSegAutos.has(i)) porSegAutos.set(i, []); porSegAutos.get(i).push(a); }
      for (const o of objetos) { const i = segIdx(o.s); if (!porSegObj.has(i)) porSegObj.set(i, []); porSegObj.get(i).push(o); }
      const sprite = (img, ancho, sc, sx, sy, clip, alt = 0) => {
        const w = ancho * sc * ANCHO_PISTA * W / 2, h = w * img.height / img.width;
        const dx2 = sx - w / 2, dy2 = sy - h - alt * sc * H / 2;
        const recorte = Math.max(0, dy2 + h - clip);
        if (recorte < h && w > 1) g.drawImage(img, 0, 0, img.width, img.height - img.height * recorte / h, dx2, dy2, w, h - recorte);
        return { x: dx2, y: dy2, w, h };
      };
      for (let n = verSeg - 1; n > 0; n--) {
        const i = (base + n) % N, pr = proy[i];
        if (pr.s1 <= 0) continue;
        for (const e of esc.porSeg[i]) sprite(e.img, e.ancho, pr.s1, pr.x1 + pr.s1 * e.x * ANCHO_PISTA * W / 2, pr.y1, pr.clip);
        for (const o of porSegObj.get(i) || []) {
          const img = SP[o.tipo]; if (!img) continue;
          const pct = (((o.s % L) + L) % L - i * SEG) / SEG, sc = pr.s1 + (pr.s2 - pr.s1) * pct, sx = pr.x1 + (pr.x2 - pr.x1) * pct, sy = pr.y1 + (pr.y2 - pr.y1) * pct;
          const flota = o.tipo === 'caja' || o.tipo === 'cerveza' ? 60 + Math.sin(performance.now() / 250 + o.s) * 25 : o.tipo === 'bola' ? 40 : 0;
          sprite(img, ANCHO[o.tipo], sc, sx + sc * o.x * ANCHO_PISTA * W / 2, sy, pr.clip, flota);
        }
        for (const a of porSegAutos.get(i) || []) {
          const pct = (((a.s % L) + L) % L - i * SEG) / SEG, sc = pr.s1 + (pr.s2 - pr.s1) * pct, sx = pr.x1 + (pr.x2 - pr.x1) * pct, sy = pr.y1 + (pr.y2 - pr.y1) * pct;
          if (!(sc > 0)) continue;
          const giro = a.flags & 2 ? (Math.floor(performance.now() / 90) % 3) - 1 : a.giro || 0;
          const r = sprite(auto(a.color, giro), ANCHO.auto, sc, sx + sc * a.x * ANCHO_PISTA * W / 2, sy, pr.clip);
          if (a.flags & 1 && r.w > 4) { g.strokeStyle = 'rgba(120,200,255,.8)'; g.lineWidth = Math.max(1, r.w / 40); g.beginPath(); g.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w * .65, r.h * .8, 0, 0, 7); g.stroke(); }
          if (a.nombre && opc.nombres !== false && r.w > 18 && r.y + r.h < pr.clip) { g.font = `bold ${Math.max(9, Math.min(15, r.w / 6))}px sans-serif`; g.textAlign = 'center'; const tw = g.measureText(a.nombre).width; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(r.x + r.w / 2 - tw / 2 - 4, r.y - 16, tw + 8, 14); g.fillStyle = '#fff'; g.fillText(a.nombre, r.x + r.w / 2, r.y - 5); }
        }
      }
      // auto propio (o el que sigue la cámara), abajo al centro
      if (cam.color) {
        const rebote = (Math.random() - .5) * 2 * Math.min(1, (cam.v || 0) / KP.MAX_VEL) * (H / 300);
        const giro = cam.flags & 2 ? (Math.floor(performance.now() / 70) % 3) - 1 : cam.giro || 0;
        const img = auto(cam.color, giro), w = W * 0.3, h = w * img.height / img.width, x2 = W / 2 - w / 2 + (cam.flags & 2 ? Math.sin(performance.now() / 50) * w * .1 : 0), y2 = H - h - H * 0.03 + rebote;
        if (cam.flags & 4) { const ll = SP.llama, lw = w * .25; for (const fx of [.38, .62]) g.drawImage(ll, x2 + w * fx - lw / 2, y2 + h * .72, lw, lw * ll.height / ll.width * (1 + Math.random() * .4)); }
        g.drawImage(img, x2, y2, w, h);
        if (cam.flags & 1) { g.strokeStyle = 'rgba(120,200,255,.85)'; g.lineWidth = 4; g.beginPath(); g.ellipse(W / 2, y2 + h / 2, w * .62, h * .85, 0, 0, 7); g.stroke(); g.fillStyle = 'rgba(120,200,255,.15)'; g.fill(); }
      }
    }
    return { dibujar, altura, segIdx, pista: P };
  }

  window.KartMotor = { crear, auto, SP };
}());
