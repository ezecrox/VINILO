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
  const aclarar = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
  // Modelos de auto (los mismos que valida el servidor en KartPistas.MODELOS)
  const LISTA_MODELOS = (KP.MODELOS || []).map((m) => m.id);
  const rr = (g, x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
  function rueda(g, x0, y0, w, h, llanta = '#f5c232', lado = 'izq') {
    g.fillStyle = '#161616'; rr(g, x0, y0, w, h, Math.min(6, w / 4)); g.fill();
    g.fillStyle = '#2c2c2c'; for (let y = y0 + 4; y < y0 + h - 3; y += 6) g.fillRect(x0 + 3, y, w - 6, 2);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x0 + 4, y0 + 2, Math.max(2, w / 7), h - 4);
    if (llanta) { g.fillStyle = llanta; g.fillRect(x0 + (lado === 'izq' ? w - 4 : 0), y0 + h * .28, 4, h * .42); }
  }
  const degrade = (g, y0, y1, color) => { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, aclarar(color, .35)); gr.addColorStop(.5, color); gr.addColorStop(1, aclarar(color, -.35)); return gr; };
  const cajaPizza = (g, cx, y, w) => { g.fillStyle = '#e8c48a'; g.beginPath(); g.moveTo(cx - w / 2, y); g.lineTo(cx + w / 2, y); g.lineTo(cx + w / 2 - 4, y - 12); g.lineTo(cx - w / 2 + 4, y - 12); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#c8281e'; g.font = 'bold 7px sans-serif'; g.textAlign = 'center'; g.fillText('PIZZA', cx, y - 3); };

  const DIBUJOS = {
    // F1 de delivery (el de siempre): pontones, caja de pizza arriba y alerón DELIVERY
    f1(g, color, t) {
        // sombra
        g.fillStyle = 'rgba(0,0,0,.38)'; g.beginPath(); g.ellipse(80, 90, 74, 6, 0, 0, 7); g.fill();
        // ruedas traseras con dibujo y brillo
        for (const rx of [6, 120]) { const x0 = rx - t * .3;
          g.fillStyle = '#161616'; g.beginPath(); g.roundRect ? g.roundRect(x0, 48, 34, 42, 6) : g.rect(x0, 48, 34, 42); g.fill();
          g.fillStyle = '#2c2c2c'; for (let y = 52; y < 88; y += 6) g.fillRect(x0 + 3, y, 28, 2);
          g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x0 + 4, 50, 5, 38);
          g.fillStyle = '#f5c232'; g.fillRect(x0 + (rx < 60 ? 30 : 0), 60, 4, 18); }
        // difusor
        g.fillStyle = '#222'; g.beginPath(); g.moveTo(40 + t, 84); g.lineTo(120 + t, 84); g.lineTo(114 + t, 92); g.lineTo(46 + t, 92); g.closePath(); g.fill();
        g.fillStyle = '#444'; for (let x = 52; x < 112; x += 10) g.fillRect(x + t, 85, 3, 6);
        // pontones y motor con degradé
        const gr = g.createLinearGradient(0, 46, 0, 84); gr.addColorStop(0, aclarar(color, .35)); gr.addColorStop(.5, color); gr.addColorStop(1, aclarar(color, -.35));
        g.fillStyle = gr; g.beginPath(); g.moveTo(36 + t, 84); g.lineTo(40 + t, 58); g.quadraticCurveTo(44 + t, 46, 60 + t, 46); g.lineTo(100 + t, 46); g.quadraticCurveTo(116 + t, 46, 120 + t, 58); g.lineTo(124 + t, 84); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(48 + t, 50, 64, 3);
        g.fillStyle = '#fff'; g.fillRect(44 + t, 64, 72, 5); g.fillStyle = color; g.font = 'bold 7px sans-serif'; g.textAlign = 'center'; g.fillText('VINILO · GALPÓN', 80 + t, 69);
        g.fillStyle = '#141010'; g.fillRect(70 + t, 72, 20, 12); g.fillStyle = '#ff3324'; g.fillRect(74 + t, 75, 12, 5);   // luz de lluvia
        // escapes
        g.fillStyle = '#555'; g.beginPath(); g.arc(64 + t, 80, 3, 0, 7); g.arc(96 + t, 80, 3, 0, 7); g.fill();
        // caja de pizza arriba (delivery)
        g.fillStyle = '#e8c48a'; g.beginPath(); g.moveTo(52 + t, 46); g.lineTo(108 + t, 46); g.lineTo(101 + t, 28); g.lineTo(59 + t, 28); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#d6ad6c'; g.fillRect(59 + t, 28, 42, 4);
        g.fillStyle = '#c8281e'; g.font = 'bold 9px sans-serif'; g.fillText('🍕 PIZZA', 80 + t, 42);
        // halo y casco
        g.strokeStyle = '#2a2a2a'; g.lineWidth = 3; g.beginPath(); g.arc(80 + t * 1.2, 30, 13, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); g.lineWidth = 1.6; g.strokeStyle = '#141010';
        g.fillStyle = '#f6ede3'; g.beginPath(); g.arc(80 + t * 1.2, 27, 9, Math.PI, 0); g.fill(); g.stroke(); g.fillStyle = color; g.fillRect(71 + t * 1.2, 23, 18, 4);
        // alerón trasero
        g.fillStyle = '#141010'; g.fillRect(24 + t * .6, 6, 112, 16); g.fillRect(30 + t * .6, 22, 5, 26); g.fillRect(125 + t * .6, 22, 5, 26);
        g.fillStyle = color; g.fillRect(28 + t * .6, 9, 104, 9); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(28 + t * .6, 9, 104, 2);
        g.fillStyle = '#fff'; g.font = `11px ${FUENTE}`; g.fillText('DELIVERY', 80 + t * .6, 18);
        g.fillStyle = '#f5c232'; g.fillRect(24 + t * .6, 6, 6, 16); g.fillRect(130 + t * .6, 6, 6, 16);
    },
    // F1 de los 70: neumáticos enormes, toma de aire alta, motor a la vista y alerón sobre un mástil
    'f1-clasico'(g, color, t) {
      g.fillStyle = 'rgba(0,0,0,.38)'; g.beginPath(); g.ellipse(80, 91, 76, 6, 0, 0, 7); g.fill();
      rueda(g, 2 - t * .3, 38, 40, 52, '#ddd', 'izq'); rueda(g, 118 - t * .3, 38, 40, 52, '#ddd', 'der');
      g.fillStyle = '#3a3a3a'; g.fillRect(44 + t, 70, 72, 14); g.fillStyle = '#7d7d7d'; for (let x = 50; x < 112; x += 12) g.fillRect(x + t, 72, 6, 10);
      g.strokeStyle = '#9a9a9a'; g.lineWidth = 4; g.beginPath(); g.moveTo(66 + t, 84); g.quadraticCurveTo(60 + t, 92, 52 + t, 88); g.moveTo(94 + t, 84); g.quadraticCurveTo(100 + t, 92, 108 + t, 88); g.stroke(); g.lineWidth = 1.6; g.strokeStyle = '#141010';
      g.fillStyle = degrade(g, 46, 72, color); rr(g, 58 + t, 46, 44, 28, 10); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.fillRect(58 + t, 58, 44, 5); g.fillStyle = color; g.font = 'bold 5px sans-serif'; g.textAlign = 'center'; g.fillText('VINILO', 80 + t, 62.5);
      g.fillStyle = degrade(g, 24, 50, color); g.beginPath(); g.moveTo(66 + t * 1.1, 50); g.lineTo(70 + t * 1.1, 26); g.lineTo(90 + t * 1.1, 26); g.lineTo(94 + t * 1.1, 50); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#141010'; rr(g, 73 + t * 1.1, 29, 14, 9, 3); g.fill();
      g.fillStyle = '#ff3324'; g.fillRect(74 + t, 76, 12, 5);
      g.fillStyle = '#141010'; g.fillRect(77 + t * .7, 14, 6, 14);
      g.fillStyle = color; g.fillRect(22 + t * .6, 4, 116, 12); g.strokeRect(22 + t * .6, 4, 116, 12); g.fillStyle = '#fff'; g.font = `9px ${FUENTE}`; g.fillText('DELIVERY 1975', 80 + t * .6, 13.5);
      cajaPizza(g, 80 + t, 46, 26);
    },
    // F1 moderno, bajo y ancho, con aleta de tiburón y halo
    'f1-flecha'(g, color, t, liv) {
      const c2 = (liv && liv.c2) || '#141010', c3 = (liv && liv.c3) || '#f5c232';
      g.fillStyle = 'rgba(0,0,0,.38)'; g.beginPath(); g.ellipse(80, 90, 78, 6, 0, 0, 7); g.fill();
      rueda(g, 4 - t * .3, 54, 34, 36, c3, 'izq'); rueda(g, 122 - t * .3, 54, 34, 36, c3, 'der');
      g.fillStyle = '#1d1d1d'; g.beginPath(); g.moveTo(36 + t, 82); g.lineTo(124 + t, 82); g.lineTo(116 + t, 92); g.lineTo(44 + t, 92); g.closePath(); g.fill();
      g.fillStyle = '#555'; for (let x = 50; x < 112; x += 8) g.fillRect(x + t, 84, 2, 7);
      g.fillStyle = degrade(g, 56, 84, color); g.beginPath(); g.moveTo(34 + t, 84); g.lineTo(42 + t, 62); g.quadraticCurveTo(50 + t, 54, 66 + t, 54); g.lineTo(94 + t, 54); g.quadraticCurveTo(110 + t, 54, 118 + t, 62); g.lineTo(126 + t, 84); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = c2; g.fillRect(40 + t, 72, 80, 6);
      g.fillStyle = degrade(g, 30, 60, color); g.beginPath(); g.moveTo(72 + t, 58); g.lineTo(76 + t, 30); g.lineTo(84 + t, 30); g.lineTo(88 + t, 58); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = c3; g.fillRect(76 + t, 34, 8, 4);
      g.strokeStyle = '#2a2a2a'; g.lineWidth = 3; g.beginPath(); g.arc(80 + t * 1.2, 42, 12, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); g.lineWidth = 1.6; g.strokeStyle = '#141010';
      g.fillStyle = '#f6ede3'; g.beginPath(); g.arc(80 + t * 1.2, 40, 8, Math.PI, 0); g.fill(); g.stroke(); g.fillStyle = c3; g.fillRect(72 + t * 1.2, 36, 16, 3);
      g.fillStyle = '#141010'; g.fillRect(70 + t, 74, 20, 10); g.fillStyle = '#ff3324'; g.fillRect(74 + t, 77, 12, 4);
      g.fillStyle = c2; g.fillRect(14 + t * .6, 6, 8, 46); g.fillRect(138 + t * .6, 6, 8, 46);
      g.fillStyle = color; g.fillRect(20 + t * .6, 8, 120, 10); g.fillStyle = c2; g.fillRect(20 + t * .6, 20, 120, 6); g.strokeRect(20 + t * .6, 8, 120, 18);
      g.fillStyle = c3; g.fillRect(14 + t * .6, 6, 8, 6); g.fillRect(138 + t * .6, 6, 8, 6);
      g.fillStyle = '#fff'; g.font = `9px ${FUENTE}`; g.textAlign = 'center'; g.fillText((liv && liv.txt) || 'VINILO RACING', 80 + t * .6, 17);
    },
    // Horno napolitano con ruedas: cúpula de ladrillos, chimenea y la boca con fuego
    horno(g, color, t) {
      g.fillStyle = 'rgba(0,0,0,.38)'; g.beginPath(); g.ellipse(80, 90, 72, 6, 0, 0, 7); g.fill();
      rueda(g, 10 - t * .3, 62, 30, 28, '#ddd', 'izq'); rueda(g, 120 - t * .3, 62, 30, 28, '#ddd', 'der');
      g.fillStyle = '#7a4a2a'; g.fillRect(16 + t, 64, 128, 14); g.strokeRect(16 + t, 64, 128, 14); g.fillStyle = '#5a321b'; for (let x = 22; x < 140; x += 14) g.fillRect(x + t, 66, 2, 10);
      g.fillStyle = '#9a9a9a'; g.fillRect(96 + t * 1.1, 8, 12, 24); g.strokeRect(96 + t * 1.1, 8, 12, 24); g.fillStyle = '#6e6e6e'; g.fillRect(94 + t * 1.1, 6, 16, 4);
      g.fillStyle = 'rgba(210,210,210,.7)'; g.beginPath(); g.arc(103 + t * 1.1, 5, 5, 0, 7); g.arc(111 + t * 1.1, 3, 4, 0, 7); g.fill();
      g.fillStyle = '#b4482b'; g.beginPath(); g.moveTo(24 + t, 66); g.bezierCurveTo(24 + t, 12, 136 + t, 12, 136 + t, 66); g.closePath(); g.fill(); g.stroke();
      g.save(); g.clip(); g.strokeStyle = 'rgba(80,20,10,.45)'; g.lineWidth = 1; for (let y = 22; y < 66; y += 7) { g.beginPath(); g.moveTo(0, y); g.lineTo(160, y); g.stroke(); for (let x = (y / 7) % 2 ? 24 : 31; x < 140; x += 14) { g.beginPath(); g.moveTo(x + t, y); g.lineTo(x + t, y + 7); g.stroke(); } } g.restore();
      g.strokeStyle = '#141010'; g.lineWidth = 1.6;
      g.fillStyle = color; g.fillRect(24 + t, 58, 112, 6);
      g.fillStyle = '#1c0a05'; g.beginPath(); g.moveTo(60 + t, 58); g.lineTo(60 + t, 44); g.quadraticCurveTo(80 + t, 26, 100 + t, 44); g.lineTo(100 + t, 58); g.closePath(); g.fill();
      g.strokeStyle = '#e7d2b8'; g.lineWidth = 3; g.stroke(); g.lineWidth = 1.6; g.strokeStyle = '#141010';
      const gr = g.createRadialGradient(80 + t, 58, 2, 80 + t, 54, 18); gr.addColorStop(0, '#fff2a0'); gr.addColorStop(.5, '#ff8a1f'); gr.addColorStop(1, 'rgba(200,40,30,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(80 + t, 54, 18, 10, 0, Math.PI, 0); g.fill();
      g.fillStyle = '#e7d2b8'; rr(g, 60 + t, 66, 40, 10, 3); g.fill(); g.fillStyle = '#7d2c16'; g.font = `8px ${FUENTE}`; g.textAlign = 'center'; g.fillText('VINILO', 80 + t, 74);
      g.fillStyle = '#ff3324'; g.fillRect(18 + t, 70, 6, 5); g.fillRect(136 + t, 70, 6, 5);
    },
    // Torino de los 70: ancho y bajo, cola fastback, faros traseros en franja y paragolpes cromado
    torino(g, color, t) {
      g.fillStyle = 'rgba(0,0,0,.38)'; g.beginPath(); g.ellipse(80, 90, 76, 6, 0, 0, 7); g.fill();
      rueda(g, 12 - t * .2, 68, 24, 22, '#cfcfcf', 'izq'); rueda(g, 124 - t * .2, 68, 24, 22, '#cfcfcf', 'der');
      g.fillStyle = degrade(g, 22, 50, color); g.beginPath(); g.moveTo(26 + t * 1.1, 50); g.lineTo(42 + t * 1.1, 20); g.quadraticCurveTo(80 + t * 1.1, 14, 118 + t * 1.1, 20); g.lineTo(134 + t * 1.1, 50); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#26313a'; g.beginPath(); g.moveTo(40 + t * 1.1, 46); g.lineTo(50 + t * 1.1, 26); g.quadraticCurveTo(80 + t * 1.1, 21, 110 + t * 1.1, 26); g.lineTo(120 + t * 1.1, 46); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(54 + t * 1.1, 28); g.lineTo(66 + t * 1.1, 26); g.lineTo(56 + t * 1.1, 44); g.lineTo(46 + t * 1.1, 44); g.closePath(); g.fill();
      g.fillStyle = degrade(g, 46, 82, color); rr(g, 6 + t, 46, 148, 36, 8); g.fill(); g.stroke();
      g.fillStyle = '#7a0f0b'; g.fillRect(10 + t, 54, 140, 10); g.fillStyle = '#ff3a2a'; for (const x of [12, 30, 112, 130]) g.fillRect(x + t, 55, 16, 8); g.fillStyle = '#ffb000'; g.fillRect(48 + t, 55, 8, 8); g.fillRect(104 + t, 55, 8, 8);
      g.fillStyle = '#fff'; g.fillRect(66 + t, 66, 28, 10); g.strokeRect(66 + t, 66, 28, 10); g.fillStyle = '#141010'; g.font = 'bold 7px sans-serif'; g.textAlign = 'center'; g.fillText('VNL 380', 80 + t, 74);
      g.fillStyle = '#d9dde2'; rr(g, 2 + t, 78, 156, 6, 3); g.fill(); g.stroke();
      g.fillStyle = '#555'; g.beginPath(); g.arc(30 + t, 86, 3, 0, 7); g.arc(38 + t, 86, 3, 0, 7); g.fill();
      cajaPizza(g, 80 + t * 1.1, 20, 30);
    },
    // Fiat 600 (fitito): chiquito y redondo, tapa del motor con rejillas y luces redondas
    fitito(g, color, t) {
      g.fillStyle = 'rgba(0,0,0,.38)'; g.beginPath(); g.ellipse(80, 90, 60, 6, 0, 0, 7); g.fill();
      rueda(g, 26 - t * .2, 70, 20, 20, '#cfcfcf', 'izq'); rueda(g, 114 - t * .2, 70, 20, 20, '#cfcfcf', 'der');
      g.fillStyle = degrade(g, 20, 84, color); g.beginPath(); g.moveTo(28 + t, 84); g.lineTo(28 + t, 46); g.bezierCurveTo(28 + t, 18, 132 + t, 18, 132 + t, 46); g.lineTo(132 + t, 84); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#26313a'; rr(g, 52 + t * 1.1, 26, 56, 16, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(58 + t * 1.1, 28, 8, 12);
      g.fillStyle = aclarar(color, -.15); rr(g, 54 + t, 48, 52, 28, 6); g.fill(); g.stroke();
      g.fillStyle = '#141010'; for (let y = 52; y < 72; y += 5) g.fillRect(60 + t, y, 40, 2);
      g.fillStyle = '#ff3a2a'; for (const x of [40, 120]) { g.beginPath(); g.arc(x + t, 56, 5, 0, 7); g.fill(); g.stroke(); }
      g.fillStyle = '#fff'; g.fillRect(70 + t, 76, 20, 6); g.fillStyle = '#141010'; g.font = 'bold 5px sans-serif'; g.textAlign = 'center'; g.fillText('600', 80 + t, 81);
      g.fillStyle = '#d9dde2'; g.fillRect(26 + t, 82, 108, 3);
      g.fillStyle = '#555'; g.fillRect(36 + t, 84, 8, 3);
      g.fillStyle = '#3a3a3a'; g.fillRect(52 + t * 1.1, 18, 56, 3);
      cajaPizza(g, 80 + t * 1.1, 18, 34);
    },
  };
  // decoraciones especiales sobre una base
  const ESPECIAL = {
    colapinto: { base: 'f1-flecha', color: '#1f5fe0', c2: '#ff4fa3', c3: '#7fc8ff', txt: '43 · ARG' },
  };
  function auto(color, giro, modelo) {
    const md = LISTA_MODELOS.includes(modelo) ? modelo : 'f1';
    const k = color + giro + md; if (autos.has(k)) return autos.get(k);
    const c = lienzo(320, 192, (g) => {
      g.scale(2, 2); g.lineJoin = 'round'; g.lineWidth = 1.6; g.strokeStyle = '#141010';
      const t = giro * 6;                                        // al doblar, la carrocería se corre un poco
      const esp = ESPECIAL[md];
      if (esp) {
        DIBUJOS[esp.base](g, esp.color, t, esp);
        // franja celeste y blanca en la tapa del motor
        g.fillStyle = '#7fc8ff'; g.fillRect(77 + t, 40, 2, 16); g.fillStyle = '#fff'; g.fillRect(79 + t, 40, 2, 16); g.fillStyle = '#7fc8ff'; g.fillRect(81 + t, 40, 2, 16);
      } else (DIBUJOS[md] || DIBUJOS.f1)(g, color, t);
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
    bandera: lienzo(60, 110, (g) => { g.fillStyle = '#ddd'; g.fillRect(8, 10, 4, 100); for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) { g.fillStyle = (x + y) % 2 ? '#fff' : '#141010'; g.fillRect(12 + x * 7, 10 + y * 7 + Math.sin(x) * 2, 7, 7); }
      g.fillStyle = '#f26b1d'; g.fillRect(14, 70, 22, 30); g.fillStyle = '#f6ede3'; g.beginPath(); g.arc(25, 62, 7, 0, 7); g.fill(); g.fillStyle = '#333'; g.fillRect(16, 100, 6, 10); g.fillRect(28, 100, 6, 10); }),
    cono: lienzo(40, 50, (g) => { g.fillStyle = '#ff7a1a'; g.beginPath(); g.moveTo(20, 2); g.lineTo(34, 44); g.lineTo(6, 44); g.fill(); g.fillStyle = '#fff'; g.fillRect(12, 22, 16, 6); g.fillStyle = '#222'; g.fillRect(2, 44, 36, 6); }),
    pizzaGigante: lienzo(220, 240, (g) => { g.fillStyle = '#666'; g.fillRect(104, 150, 12, 90); g.save(); g.translate(110, 92); g.rotate(-.25);
      g.fillStyle = '#d99a4e'; g.beginPath(); g.moveTo(0, -88); g.lineTo(70, 60); g.quadraticCurveTo(0, 86, -70, 60); g.closePath(); g.fill(); g.strokeStyle = '#141010'; g.lineWidth = 4; g.stroke();
      g.fillStyle = '#f7d046'; g.beginPath(); g.moveTo(0, -70); g.lineTo(58, 52); g.quadraticCurveTo(0, 70, -58, 52); g.closePath(); g.fill();
      g.fillStyle = '#c8281e'; [[0, -20], [-22, 25], [24, 30], [0, 44]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); }); g.restore(); }),
    llama: lienzo(60, 50, (g) => { const gr = g.createLinearGradient(0, 0, 0, 50); gr.addColorStop(0, '#fff6a8'); gr.addColorStop(.5, '#ff8a1f'); gr.addColorStop(1, 'rgba(200,40,30,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(10, 0); g.quadraticCurveTo(30, 60, 50, 0); g.fill(); }),
  };
  const CARTELES = [['VINILO BAR', '#141010', '#ff5a4a'], ['EL GALPÓN', '#141010', '#f5c232'], ['VINILO COINS', '#c8281e', '#fff'], ['PIZZA AL TOQUE', '#f5c232', '#141010'], ['DELIVERY 🍕', '#2f8f3c', '#fff'], ['MUZZA RACING', '#3d86e0', '#fff']];
  const cartel = CARTELES.map(([t, f, c]) => lienzo(320, 140, (g) => { g.fillStyle = '#555'; g.fillRect(40, 80, 10, 60); g.fillRect(270, 80, 10, 60); g.fillStyle = f; g.fillRect(0, 0, 320, 90); g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(4, 4, 312, 82);
    g.fillStyle = c; g.font = `40px ${FUENTE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const k = Math.min(1, 290 / g.measureText(t).width); g.save(); g.translate(160, 47); g.scale(k, 1); g.fillText(t, 0, 0); g.restore(); }));
  // ancho en el mundo (en anchos de pista) de cada sprite
  const ANCHO = { arbol: 0.9, pino: 0.6, cubiertas: 0.5, tribuna: 2.2, boxes: 2.2, largada: 2.6, cartel: 1.2, bandera: 0.25, cono: 0.1, pizzaGigante: 1.1, caja: 0.22, cerveza: 0.17, aceite: 0.45, bola: 0.2, auto: 0.34 };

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
      if (i % 160 === 100) poner(i, SP.pizzaGigante, (s.curva > 0 ? -1 : 1) * 2.4, ANCHO.pizzaGigante);
      if (i % 61 === 30) poner(i, SP.bandera, (rnd() < .5 ? -1 : 1) * 1.3, ANCHO.bandera);
      if (Math.abs(s.curva) > 2.5 && i % 7 === 3) poner(i, SP.cono, -Math.sign(s.curva) * 1.15, ANCHO.cono);
      if (i % 120 === 60) for (let k = 0; k < 4; k++) poner(i + k * 4, SP.tribuna, (s.curva > 0 ? -1 : 1) * 2.0, ANCHO.tribuna);
    }
    // fondo acumulado (para el desplazamiento del paisaje)
    const acum = new Float32Array(P.n); let a = 0; for (let i = 0; i < P.n; i++) { acum[i] = a; a += P.segs[i].curva; }
    const fondo = { cielo: lienzo(1024, 200, (g) => { const gr = g.createLinearGradient(0, 0, 0, 200); gr.addColorStop(0, P.cielo[0]); gr.addColorStop(1, P.cielo[1]); g.fillStyle = gr; g.fillRect(0, 0, 1024, 200);
        const sol = g.createRadialGradient(780, 50, 6, 780, 50, 90); sol.addColorStop(0, 'rgba(255,250,215,1)'); sol.addColorStop(.18, 'rgba(255,240,170,.9)'); sol.addColorStop(1, 'rgba(255,240,170,0)'); g.fillStyle = sol; g.fillRect(680, 0, 200, 150);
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

    const parts = []; let tPart = 0;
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
        // marcas de goma de la trazada
        if (!(i < 2)) { const tr = -Math.max(-0.5, Math.min(0.5, s.curva * 0.12)), m1 = pr.w1 / 9, m2 = pr.w2 / 9; poligono(g, pr.x1 + tr * pr.w1 - m1, pr.y1, pr.x1 + tr * pr.w1 + m1, pr.y1, pr.x2 + tr * pr.w2 + m2, pr.y2, pr.x2 + tr * pr.w2 - m2, pr.y2, 'rgba(30,30,34,.22)'); }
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
          const r = sprite(auto(a.color, giro, a.modelo), ANCHO.auto, sc, sx + sc * a.x * ANCHO_PISTA * W / 2, sy, pr.clip);
          if (a.flags & 4 && r.w > 6) { const ll = SP.llama, lw = r.w * .22; for (const fx of [.4, .6]) g.drawImage(ll, r.x + r.w * fx - lw / 2, r.y + r.h * .8, lw, lw * .9 * (1 + Math.random() * .4)); }
          if (a.flags & 1 && r.w > 4) { g.strokeStyle = 'rgba(120,200,255,.8)'; g.lineWidth = Math.max(1, r.w / 40); g.beginPath(); g.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w * .65, r.h * .8, 0, 0, 7); g.stroke(); }
          if (a.nombre && opc.nombres !== false && r.w > 18 && r.y + r.h < pr.clip) { g.font = `bold ${Math.max(9, Math.min(15, r.w / 6))}px sans-serif`; g.textAlign = 'center'; const tw = g.measureText(a.nombre).width; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(r.x + r.w / 2 - tw / 2 - 4, r.y - 16, tw + 8, 14); g.fillStyle = '#fff'; g.fillText(a.nombre, r.x + r.w / 2, r.y - 5); }
        }
      }
      const fx = cam.fx || {}, ahoraP = performance.now(), vp = Math.min(1.6, (cam.v || 0) / KP.MAX_VEL);
      // líneas de velocidad (turbo, mini-turbo o rebufo)
      if (vp > 0.92 || cam.flags & 4 || fx.rebufo) {
        const n = cam.flags & 4 ? 26 : fx.rebufo ? 18 : 10; g.lineWidth = Math.max(1, W / 320);
        for (let k = 0; k < n; k++) { const a = rnd() * Math.PI * 2, r0 = W * (0.25 + rnd() * 0.2), r1 = r0 + W * (0.08 + rnd() * 0.18);
          g.strokeStyle = fx.rebufo && !(cam.flags & 4) ? 'rgba(170,220,255,.45)' : 'rgba(255,255,255,.35)';
          g.beginPath(); g.moveTo(W / 2 + Math.cos(a) * r0, H * .45 + Math.sin(a) * r0 * .6); g.lineTo(W / 2 + Math.cos(a) * r1, H * .45 + Math.sin(a) * r1 * .6); g.stroke(); }
      }
      // auto propio (o el que sigue la cámara), abajo al centro
      if (cam.color) {
        const rebote = (Math.random() - .5) * 2 * Math.min(1, (cam.v || 0) / KP.MAX_VEL) * (H / 300);
        const giro = cam.flags & 2 ? (Math.floor(performance.now() / 70) % 3) - 1 : cam.giro || 0;
        const img = auto(cam.color, giro, cam.modelo), w = W * 0.3, h = w * img.height / img.width, x2 = W / 2 - w / 2 + (cam.flags & 2 ? Math.sin(performance.now() / 50) * w * .1 : 0), y2 = H - h - H * 0.03 + rebote;
        if (cam.flags & 4) { const ll = SP.llama, lw = w * .25; for (const fx of [.38, .62]) g.drawImage(ll, x2 + w * fx - lw / 2, y2 + h * .72, lw, lw * ll.height / ll.width * (1 + Math.random() * .4)); }
        // partículas: polvo en el pasto, chispas del derrape, humo del trompo
        const ps = parts, dtp = Math.min(0.05, (ahoraP - (tPart || ahoraP)) / 1000); tPart = ahoraP;
        const emitir = (n, f) => { for (let k = 0; k < n; k++) ps.push(f()); };
        if (fx.fuera && vp > 0.1) emitir(3, () => ({ x: x2 + w * (rnd() < .5 ? .12 : .88), y: y2 + h * .9, vx: (rnd() - .5) * W * .25, vy: -H * (.15 + rnd() * .25), vida: .6, t: 0, c: P.pasto[0] === '#3f8f3a' ? '161,120,70' : '150,118,72', r: W / 90 }));
        if (fx.derrape) emitir(2, () => ({ x: x2 + w * (rnd() < .5 ? .12 : .88), y: y2 + h * .95, vx: (rnd() - .5) * W * .3, vy: -H * rnd() * .3, vida: .35, t: 0, c: fx.derrape > 1 ? '255,150,40' : '110,190,255', r: W / 200, chispa: 1 }));
        if (cam.flags & 2) emitir(2, () => ({ x: x2 + w * rnd(), y: y2 + h * .8, vx: (rnd() - .5) * W * .1, vy: -H * .2, vida: .8, t: 0, c: '230,230,230', r: W / 60 }));
        for (let k = ps.length - 1; k >= 0; k--) { const q = ps[k]; q.t += dtp; if (q.t > q.vida) { ps.splice(k, 1); continue; } q.x += q.vx * dtp; q.y += q.vy * dtp; q.vy += H * 0.8 * dtp;
          const a = 1 - q.t / q.vida; g.fillStyle = `rgba(${q.c},${(q.chispa ? a : a * .6).toFixed(2)})`; g.beginPath(); g.arc(q.x, q.y, q.r * (q.chispa ? 1 : 1 + q.t * 3), 0, 7); g.fill(); }
        if (ps.length > 300) ps.splice(0, ps.length - 300);
        g.save(); g.translate(x2 + w / 2, y2 + h); g.rotate((cam.giro || 0) * 0.05 + (fx.derrape ? Math.sign(cam.giro || 1) * 0.06 : 0)); g.drawImage(img, -w / 2, -h, w, h); g.restore();
        if (fx.derrape) { g.fillStyle = fx.derrape > 1 ? 'rgba(255,150,40,.9)' : 'rgba(110,190,255,.9)'; for (const fx2 of [.14, .86]) { g.beginPath(); g.arc(x2 + w * fx2, y2 + h * .95, W / 110 * (1 + Math.random()), 0, 7); g.fill(); } }
        if (cam.flags & 1) { g.strokeStyle = 'rgba(120,200,255,.85)'; g.lineWidth = 4; g.beginPath(); g.ellipse(W / 2, y2 + h / 2, w * .62, h * .85, 0, 0, 7); g.stroke(); g.fillStyle = 'rgba(120,200,255,.15)'; g.fill(); }
      }
    }
    return { dibujar, altura, segIdx, pista: P };
  }

  window.KartMotor = { crear, auto, SP };
}());
