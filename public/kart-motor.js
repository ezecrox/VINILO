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
    tribuna: lienzo(420, 200, (g, W, H) => {
      // techo voladizo con columnas, gradas escalonadas con butacas y gente, y baranda con publicidad abajo
      const sem0 = 4242; let q = sem0; const r = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
      g.fillStyle = '#3b4148'; for (const x of [16, W / 2 - 4, W - 24]) g.fillRect(x, 30, 8, H - 30);
      g.fillStyle = '#2b3036'; g.beginPath(); g.moveTo(0, 30); g.lineTo(W, 18); g.lineTo(W, 30); g.lineTo(0, 42); g.closePath(); g.fill();
      g.fillStyle = '#c8281e'; g.fillRect(0, 40, W, 3);
      const filas = 7, y0 = 48, alto = 15, colores = ['#c8281e', '#c8281e', '#1d4fb8', '#f5c232'];
      for (let f = 0; f < filas; f++) {
        const y = y0 + f * alto;
        g.fillStyle = f % 2 ? '#9aa1a9' : '#a9b0b7'; g.fillRect(0, y, W, alto);                        // escalón
        g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, y + alto - 3, W, 3);
        for (let x = 6; x < W - 4; x += 12) {
          const bloque = Math.floor(x / 105) % colores.length;
          g.fillStyle = colores[bloque]; g.fillRect(x, y + 5, 9, alto - 7);                           // butaca
          if (r() < .62) {                                                                             // espectador
            const cam = ['#f6ede3', '#141010', '#c8281e', '#7fc8ff', '#2f8f3c', '#f5c232', '#3d86e0'][Math.floor(r() * 7)];
            g.fillStyle = cam; g.fillRect(x, y - 1, 9, 9);
            g.fillStyle = ['#f1c19a', '#d9a27a', '#b07a55'][Math.floor(r() * 3)]; g.beginPath(); g.arc(x + 4.5, y - 4, 3.6, 0, 7); g.fill();
            if (r() < .18) { g.strokeStyle = g.fillStyle; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 1, y); g.lineTo(x - 2, y - 9); g.moveTo(x + 8, y); g.lineTo(x + 11, y - 9); g.stroke(); }
          }
        }
      }
      // banderas argentinas y de la casa
      for (const [x, c1, c2] of [[70, '#7fc8ff', '#fff'], [210, '#c8281e', '#f5c232'], [330, '#7fc8ff', '#fff']]) { g.fillStyle = '#ddd'; g.fillRect(x, y0 - 2, 2, 30); g.fillStyle = c1; g.fillRect(x + 2, y0 - 2, 22, 5); g.fillStyle = c2; g.fillRect(x + 2, y0 + 3, 22, 5); g.fillStyle = c1; g.fillRect(x + 2, y0 + 8, 22, 5); }
      // baranda y franja de publicidad
      const yb = y0 + filas * alto; g.fillStyle = '#141010'; g.fillRect(0, yb, W, H - yb);
      g.fillStyle = '#f5c232'; g.font = `20px ${FUENTE}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('VINILO BAR  ·  EL GALPÓN  ·  VINILO COINS', W / 2, yb + (H - yb) / 2 + 1);
      g.strokeStyle = '#d0d4d8'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, yb - 1); g.lineTo(W, yb - 1); g.stroke();
    }),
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
  // ---------- carteles con estructura, luces y logos ----------
  const LOGO = { gato: new Image(), g: new Image() };
  LOGO.gato.src = '/gato.png'; LOGO.g.src = '/logo.png';
  // dibuja el logo cuando termina de cargar (el canvas del sprite se actualiza solo)
  const conLogo = (c, img, x, y, w, h, fondo = '#fdf6ec') => { const pintar = () => { const g = c.getContext('2d'); g.fillStyle = fondo; g.beginPath(); if (g.roundRect) g.roundRect(x - 4, y - 4, w + 8, h + 8, 10); else g.rect(x - 4, y - 4, w + 8, h + 8); g.fill(); g.drawImage(img, x, y, w, h); };
    if (img.complete && img.naturalWidth) pintar(); else img.addEventListener('load', pintar, { once: true }); };
  const textoAjustado = (g, t, x, y, maxW, px, color, fuente = FUENTE) => { g.font = `${px}px ${fuente}`; const k = Math.min(1, maxW / g.measureText(t).width); g.save(); g.translate(x, y); g.scale(k, 1); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 0); g.restore(); };
  function estructura(g, W, H, top) {
    // patas de reticulado, pasarela y tres reflectores arriba
    g.strokeStyle = '#5d636b'; g.lineWidth = 5;
    for (const x of [W * .18, W * .82]) { g.fillStyle = '#6b727a'; g.fillRect(x - 6, top, 12, H - top); g.lineWidth = 2; g.beginPath(); for (let y = top + 6; y < H - 8; y += 18) { g.moveTo(x - 6, y); g.lineTo(x + 6, y + 18); g.moveTo(x + 6, y); g.lineTo(x - 6, y + 18); } g.stroke(); g.fillStyle = '#3d4248'; g.fillRect(x - 14, H - 8, 28, 8); }
    g.fillStyle = '#4a5057'; g.fillRect(W * .06, top - 6, W * .88, 6);
    for (let k = 0; k < 3; k++) { const x = W * (.25 + k * .25); g.fillStyle = '#4a5057'; g.fillRect(x - 2, 0, 4, 14); g.fillStyle = '#2b2f33'; g.fillRect(x - 12, 0, 24, 9); g.fillStyle = '#fff6c8'; g.fillRect(x - 10, 7, 20, 3); }
  }
  const DISENOS = [
    // Vinilo Bar: negro con neón rojo y el gato
    (g, c, W, H) => { g.fillStyle = '#141010'; g.fillRect(0, 0, W, H); g.strokeStyle = '#ff4a3a'; g.lineWidth = 3; g.shadowColor = '#ff4a3a'; g.shadowBlur = 12; g.strokeRect(10, 10, W - 20, H - 20); g.shadowBlur = 14;
      textoAjustado(g, 'VINILO BAR', W * .6, H * .44, W * .56, 50, '#ff6a5a'); g.shadowBlur = 0; textoAjustado(g, 'ROCK · BIRRA · PIZZA', W * .6, H * .76, W * .5, 18, '#f5c232', 'Nunito, sans-serif');
      conLogo(c, LOGO.gato, 26, 20 + 16, H - 52, H - 52); },
    // El Galpón: amarillo con la G
    (g, c, W, H) => { g.fillStyle = '#f5c232'; g.fillRect(0, 0, W, H); g.fillStyle = '#141010'; for (let x = -H; x < W; x += 26) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + 12, H); g.lineTo(x + 12 + H * .3, H * .7); g.lineTo(x + H * .3, H * .7); g.fill(); }
      textoAjustado(g, 'EL GALPÓN', W * .6, H * .36, W * .56, 50, '#141010'); textoAjustado(g, 'PIZZA NAPOLITANA', W * .6, H * .58, W * .5, 18, '#c8281e', 'Nunito, sans-serif');
      conLogo(c, LOGO.g, 26, 22 + 16, H - 56, H - 56, '#fff'); },
    // Vinilo Coins: rojo con la moneda dorada
    (g, c, W, H) => { const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, '#a81c14'); gr.addColorStop(1, '#e0392b'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      const cx = 70, cy = H / 2; g.fillStyle = '#8a5a00'; g.beginPath(); g.arc(cx, cy, 46, 0, 7); g.fill(); g.fillStyle = '#f5c232'; g.beginPath(); g.arc(cx, cy, 40, 0, 7); g.fill(); g.strokeStyle = '#d9a520'; g.lineWidth = 2; for (let r = 14; r < 40; r += 6) { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); }
      g.fillStyle = '#c8281e'; g.beginPath(); g.arc(cx, cy, 14, 0, 7); g.fill(); textoAjustado(g, 'V', cx, cy + 1, 30, 20, '#f5c232');
      textoAjustado(g, 'VINILO COINS', W * .6, H * .4, W * .6, 46, '#fff'); textoAjustado(g, 'CADA VUELTA SUMA', W * .6, H * .7, W * .5, 18, '#ffd9d4', 'Nunito, sans-serif'); },
    // Pizza al toque: porción gigante
    (g, c, W, H) => { g.fillStyle = '#fff4dc'; g.fillRect(0, 0, W, H); g.fillStyle = '#c8281e'; g.fillRect(0, H - 22, W, 22); for (let x = 0; x < W; x += 24) { g.fillStyle = x % 48 ? '#fff' : '#c8281e'; g.fillRect(x, H - 22, 12, 22); }
      g.save(); g.translate(64, H / 2 - 6); g.rotate(-.35); g.fillStyle = '#d99a4e'; g.beginPath(); g.moveTo(0, -48); g.lineTo(38, 34); g.quadraticCurveTo(0, 46, -38, 34); g.closePath(); g.fill(); g.fillStyle = '#f7d046'; g.beginPath(); g.moveTo(0, -38); g.lineTo(30, 28); g.quadraticCurveTo(0, 38, -30, 28); g.closePath(); g.fill();
      g.fillStyle = '#c8281e'; [[0, -10], [-12, 14], [13, 18]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }); g.restore();
      textoAjustado(g, 'PIZZA AL TOQUE', W * .6, H * .38, W * .58, 46, '#c8281e'); textoAjustado(g, 'PEDÍ ONLINE', W * .6, H * .64, W * .5, 20, '#141010', 'Nunito, sans-serif'); },
    // Birra tirada: verde con chopp
    (g, c, W, H) => { g.fillStyle = '#1f6b34'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,255,255,.08)'; for (let k = 0; k < 8; k++) { g.beginPath(); g.arc(30 + k * 50, H * (.2 + (k % 3) * .3), 10 + k % 3 * 6, 0, 7); g.fill(); }
      g.fillStyle = '#f5b51e'; g.fillRect(40, 40, 50, H - 64); g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(94, H / 2 + 6, 16, -1.3, 1.3); g.stroke(); g.fillStyle = '#fff'; [[48, 40, 12], [65, 34, 15], [82, 40, 12]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
      textoAjustado(g, 'BIRRA TIRADA', W * .62, H * .4, W * .56, 46, '#fff'); textoAjustado(g, 'HAPPY HOUR 19 A 21', W * .62, H * .68, W * .5, 18, '#f5c232', 'Nunito, sans-serif'); },
    // Muzza Racing: azul con bandera a cuadros
    (g, c, W, H) => { g.fillStyle = '#1d4fb8'; g.fillRect(0, 0, W, H); for (let y = 0; y < H; y += 14) for (let x = 0; x < 84; x += 14) { g.fillStyle = ((x + y) / 14) % 2 ? '#fff' : '#141010'; g.fillRect(x, y, 14, 14); }
      g.fillStyle = '#f5c232'; g.beginPath(); g.moveTo(84, 0); g.lineTo(104, 0); g.lineTo(84, H); g.fill();
      textoAjustado(g, 'MUZZA RACING', W * .62, H * .42, W * .56, 46, '#fff'); textoAjustado(g, 'ESCUDERÍA OFICIAL', W * .62, H * .7, W * .5, 18, '#bcd3ff', 'Nunito, sans-serif'); },
  ];
  const cartel = DISENOS.map((d) => lienzo(440, 250, (g, W, H) => {
    const bw = W * .92, bh = 140, bx = (W - bw) / 2, by = 16;
    estructura(g, W, H, by + bh);
    const tabla = document.createElement('canvas'); tabla.width = bw; tabla.height = bh; d(tabla.getContext('2d'), tabla, bw, bh);
    // marco y sombra
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(bx + 6, by + 6, bw, bh); g.fillStyle = '#e9e6df'; g.fillRect(bx - 6, by - 6, bw + 12, bh + 12);
    g.drawImage(tabla, bx, by);
    // el logo carga después: se vuelve a copiar la tabla al sprite cuando cambia
    const recopiar = () => g.drawImage(tabla, bx, by); for (const im of [LOGO.gato, LOGO.g]) if (!im.complete) im.addEventListener('load', () => setTimeout(recopiar, 0), { once: true });
    g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + bw * .4, by); g.lineTo(bx + bw * .25, by + bh); g.lineTo(bx, by + bh); g.fill();
  }));
  // vallas bajas de publicidad al costado de la pista
  const VALLAS = [['VINILO BAR', '#141010', '#ff6a5a'], ['EL GALPÓN', '#f5c232', '#141010'], ['VINILO COINS', '#c8281e', '#fff'], ['PIZZA AL TOQUE', '#fff4dc', '#c8281e'], ['BIRRA TIRADA', '#1f6b34', '#fff'], ['MUZZA RACING', '#1d4fb8', '#fff']];
  const valla = VALLAS.map(([t, f, c]) => lienzo(360, 56, (g, W, H) => { g.fillStyle = '#8b9096'; g.fillRect(0, H - 10, W, 10); g.fillStyle = f; g.fillRect(0, 0, W, H - 10); g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(0, 0, W, 6);
    for (let k = 0; k < 2; k++) textoAjustado(g, t, W * (.25 + k * .5), (H - 10) / 2 + 2, W * .44, 30, c); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(W / 2 - 1, 0, 2, H - 10); }));
  const lienzoSP = {
    reflector: lienzo(80, 300, (g) => { g.fillStyle = '#7c838b'; g.fillRect(36, 40, 8, 260); g.strokeStyle = '#7c838b'; g.lineWidth = 2; g.beginPath(); for (let y = 50; y < 290; y += 22) { g.moveTo(30, y); g.lineTo(50, y + 22); g.moveTo(50, y); g.lineTo(30, y + 22); } g.stroke();
      g.fillStyle = '#3d4248'; g.fillRect(4, 4, 72, 40); for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) { g.fillStyle = '#fffbe0'; g.beginPath(); g.arc(14 + k * 17, 14 + r * 18, 6, 0, 7); g.fill(); } }),
    banderillero: lienzo(110, 130, (g) => { g.fillStyle = '#f26b1d'; g.fillRect(8, 40, 70, 90); g.fillStyle = '#fff'; for (let y = 50; y < 130; y += 20) g.fillRect(8, y, 70, 8); g.fillStyle = '#3d4248'; g.fillRect(2, 30, 82, 12); g.fillStyle = '#26313a'; g.fillRect(20, 54, 46, 26);
      g.fillStyle = '#f26b1d'; g.fillRect(84, 74, 18, 34); g.fillStyle = '#f1c19a'; g.beginPath(); g.arc(93, 66, 8, 0, 7); g.fill(); g.fillStyle = '#333'; g.fillRect(86, 108, 6, 22); g.fillRect(96, 108, 6, 22);
      g.fillStyle = '#ddd'; g.fillRect(100, 26, 3, 50); g.fillStyle = '#ffd400'; g.fillRect(103, 26, 7, 4); g.fillStyle = '#2f8f3c'; g.fillRect(103, 30, 7, 14); }),
    puente: lienzo(640, 240, (g, W, H) => { g.fillStyle = '#5d636b'; g.fillRect(10, 40, 26, H - 40); g.fillRect(W - 36, 40, 26, H - 40); g.fillStyle = '#141010'; g.fillRect(0, 20, W, 70);
      g.fillStyle = '#c8281e'; g.fillRect(0, 84, W, 8); textoAjustado(g, 'VINILO BAR  ·  EL GALPÓN', W / 2, 55, W * .62, 46, '#f5c232');
      for (let k = 0; k < 9; k++) { g.fillStyle = '#2b2f33'; g.fillRect(40 + k * 68, 6, 26, 14); g.fillStyle = '#fff6c8'; g.fillRect(42 + k * 68, 16, 22, 3); }
      const c = g.canvas; conLogo(c, LOGO.gato, 50, 30, 50, 50); conLogo(c, LOGO.g, W - 100, 30, 50, 50, '#fff'); }),
    carpa: lienzo(200, 150, (g, W, H) => { g.fillStyle = '#e9e3d5'; g.fillRect(20, 60, 160, 90); for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? '#fff' : '#c8281e'; g.beginPath(); g.moveTo(100, 10); g.lineTo(10 + k * 22.5, 64); g.lineTo(32.5 + k * 22.5, 64); g.closePath(); g.fill(); }
      g.fillStyle = '#c8281e'; for (let x = 10; x < 190; x += 22.5) { g.beginPath(); g.arc(x + 11, 64, 11, 0, Math.PI); g.fill(); } g.fillStyle = '#141010'; g.fillRect(40, 90, 120, 30); textoAjustado(g, 'PIZZA', 100, 105, 110, 24, '#f5c232'); g.fillStyle = '#8a5532'; g.fillRect(30, 120, 140, 30); }),
    foodtruck: lienzo(260, 150, (g, W, H) => { g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(130, 142, 120, 8, 0, 0, 7); g.fill(); g.fillStyle = '#f5c232'; g.beginPath(); if (g.roundRect) g.roundRect(10, 20, 240, 104, 16); else g.rect(10, 20, 240, 104); g.fill();
      g.fillStyle = '#141010'; g.fillRect(40, 40, 130, 46); g.fillStyle = '#c8281e'; g.fillRect(34, 34, 142, 8); for (let x = 34; x < 176; x += 14) { g.fillStyle = x % 28 ? '#fff' : '#c8281e'; g.fillRect(x, 34, 14, 8); }
      textoAjustado(g, 'PIZZA TRUCK', 105, 64, 120, 24, '#f5c232'); g.fillStyle = '#26313a'; g.fillRect(190, 36, 46, 40); for (const x of [56, 200]) { g.fillStyle = '#161616'; g.beginPath(); g.arc(x, 124, 18, 0, 7); g.fill(); g.fillStyle = '#bbb'; g.beginPath(); g.arc(x, 124, 7, 0, 7); g.fill(); } }),
    silo: lienzo(170, 260, (g, W, H) => { for (const [x, w, h] of [[10, 70, 200], [86, 70, 230]]) { const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, '#9aa3ab'); gr.addColorStop(.4, '#e2e6ea'); gr.addColorStop(1, '#7d868f'); g.fillStyle = gr; g.fillRect(x, H - h, w, h);
      g.fillStyle = '#8e979f'; g.beginPath(); g.moveTo(x - 4, H - h); g.lineTo(x + w / 2, H - h - 30); g.lineTo(x + w + 4, H - h); g.fill(); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 2; for (let y = H - h + 14; y < H; y += 14) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke(); } } }),
    molino: lienzo(140, 260, (g, W, H) => { g.strokeStyle = '#6b6f74'; g.lineWidth = 4; g.beginPath(); g.moveTo(40, H); g.lineTo(66, 70); g.lineTo(92, H); g.moveTo(48, H - 60); g.lineTo(84, H - 60); g.moveTo(56, H - 120); g.lineTo(76, H - 120); g.moveTo(46, H - 30); g.lineTo(86, H - 90); g.stroke();
      g.save(); g.translate(66, 60); for (let k = 0; k < 16; k++) { g.rotate(Math.PI / 8); g.fillStyle = k % 2 ? '#c9cdd1' : '#9aa0a6'; g.beginPath(); g.moveTo(4, -3); g.lineTo(50, -9); g.lineTo(50, 9); g.lineTo(4, 3); g.fill(); } g.restore(); g.fillStyle = '#555'; g.beginPath(); g.arc(66, 60, 8, 0, 7); g.fill(); g.fillStyle = '#9aa0a6'; g.beginPath(); g.moveTo(70, 56); g.lineTo(128, 50); g.lineTo(128, 72); g.lineTo(70, 64); g.fill(); }),
    vaca: lienzo(90, 60, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(42, 28, 30, 16, 0, 0, 7); g.fill(); g.fillStyle = '#141010'; [[30, 22, 9], [52, 32, 8], [58, 20, 6]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(76, 22, 10, 8, 0, 0, 7); g.fill(); g.fillStyle = '#f2a7a0'; g.beginPath(); g.ellipse(82, 25, 5, 4, 0, 0, 7); g.fill(); g.fillStyle = '#ddd'; for (const x of [20, 30, 54, 62]) g.fillRect(x, 40, 5, 18); }),
    tanque: lienzo(110, 260, (g, W, H) => { g.fillStyle = '#9aa3ab'; for (const x of [22, 82]) g.fillRect(x, 100, 8, 160); g.strokeStyle = '#9aa3ab'; g.lineWidth = 3; g.beginPath(); for (let y = 110; y < 250; y += 36) { g.moveTo(26, y); g.lineTo(86, y + 36); g.moveTo(86, y); g.lineTo(26, y + 36); } g.stroke();
      g.fillStyle = '#e8e2d6'; g.fillRect(6, 30, 98, 72); g.fillStyle = '#c8281e'; g.fillRect(6, 30, 98, 10); g.fillStyle = '#b9b2a6'; g.beginPath(); g.moveTo(2, 30); g.lineTo(55, 4); g.lineTo(108, 30); g.fill(); textoAjustado(g, 'JUNÍN', 55, 70, 80, 22, '#c8281e'); }),
    publico: lienzo(300, 90, (g, W, H) => { for (let f = 0; f < 4; f++) for (let x = 4; x < W; x += 9) { const y = 24 + f * 14 + (x % 3); g.fillStyle = ['#f5c232', '#c8281e', '#3d86e0', '#f6ede3', '#2f8f3c', '#141010', '#7fc8ff'][(x * 7 + f * 5) % 7]; g.fillRect(x - 3, y, 7, 12); g.fillStyle = '#f1c19a'; g.beginPath(); g.arc(x, y - 3, 3.5, 0, 7); g.fill(); }
      g.fillStyle = '#7fc8ff'; g.fillRect(60, 4, 40, 22); g.fillStyle = '#fff'; g.fillRect(60, 11, 40, 7); g.fillStyle = '#c8281e'; g.fillRect(200, 6, 40, 20); textoAjustado(g, 'VAMOS!', 220, 16, 36, 12, '#fff', 'Nunito, sans-serif');
      g.strokeStyle = '#8b9096'; g.lineWidth = 2; for (let x = 0; x < W; x += 10) { g.beginPath(); g.moveTo(x, 40); g.lineTo(x, H); g.stroke(); } g.beginPath(); g.moveTo(0, 40); g.lineTo(W, 40); g.stroke(); }),
  };
  lienzoSP.pitCartel = lienzo(200, 170, (g) => { g.fillStyle = '#6b727a'; g.fillRect(96, 90, 8, 80); g.fillStyle = '#1d4fb8'; g.fillRect(4, 4, 192, 90); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(9, 9, 182, 80);
    textoAjustado(g, '⬅ BOXES', 100, 40, 170, 40, '#fff'); textoAjustado(g, 'PARADA OBLIGATORIA', 100, 74, 170, 15, '#f5c232', 'Nunito, sans-serif'); });
  lienzoSP.piruli = lienzo(70, 150, (g) => { g.fillStyle = '#f26b1d'; g.fillRect(22, 70, 26, 50); g.fillStyle = '#f1c19a'; g.beginPath(); g.arc(35, 60, 11, 0, 7); g.fill(); g.fillStyle = '#333'; g.fillRect(24, 120, 9, 30); g.fillRect(37, 120, 9, 30);
    g.fillStyle = '#ddd'; g.fillRect(50, 20, 4, 70); g.fillStyle = '#c8281e'; g.beginPath(); g.arc(52, 20, 16, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); textoAjustado(g, 'STOP', 52, 21, 26, 11, '#fff', 'Nunito, sans-serif'); });
  Object.assign(SP, lienzoSP);
  // ancho en el mundo (en anchos de pista) de cada sprite
  const ANCHO = { pitCartel: 0.5, piruli: 0.22, valla: 0.75, reflector: 0.28, banderillero: 0.3, puente: 2.8, carpa: 0.6, foodtruck: 0.75, silo: 0.9, molino: 0.7, vaca: 0.22, tanque: 0.55, publico: 1.4, arbol: 0.9, pino: 0.6, cubiertas: 0.5, tribuna: 2.1, boxes: 2.2, largada: 2.6, cartel: 1.45, bandera: 0.25, cono: 0.1, pizzaGigante: 1.1, caja: 0.22, cerveza: 0.17, aceite: 0.45, bola: 0.2, auto: 0.34 };

  // ---------- escenografía (fija por pista) ----------
  const escenarios = new Map();
  function escenografia(P) {
    if (escenarios.has(P.id)) return escenarios.get(P.id);
    sem = 777 + P.id * 31;
    const porSeg = Array.from({ length: P.n }, () => []);
    const poner = (i, img, x, ancho) => porSeg[((i % P.n) + P.n) % P.n].push({ img, x, ancho });
    poner(4, SP.largada, 0, ANCHO.largada);
    for (let i = 10; i < 60; i += 16) { poner(i, SP.tribuna, -2.5, ANCHO.tribuna); poner(i + 8, SP.tribuna, 2.5, ANCHO.tribuna); }
    for (let i = P.pit.entra + 14; i < P.pit.sale - 4; i += 9) poner(i, SP.boxes, -3.0, ANCHO.boxes);
    poner(P.pit.entra - 6, SP.pitCartel, -1.3, ANCHO.pitCartel); poner(P.pit.para + 1, SP.piruli, -2.45, ANCHO.piruli);
    for (let i = 70; i < P.n - 40; i++) {
      const s = P.segs[i];
      if (Math.abs(s.curva) > 1.8 && i % 5 === 0) poner(i, SP.cubiertas, Math.sign(s.curva) * 1.25, ANCHO.cubiertas);
      const recta = Math.abs(s.curva) < 0.8, ext = s.curva > 0 ? -1 : 1;
      if (i % 47 === 0) poner(i, cartel[Math.floor(rnd() * cartel.length)], ext * 1.55, ANCHO.cartel);
      if (recta && i % 5 === 0) { if (i < P.pit.entra - 4 || i > P.pit.sale + 2) poner(i, valla[(i / 5) % valla.length], -1.42, ANCHO.valla); poner(i + 2, valla[(i / 5 + 3) % valla.length], 1.42, ANCHO.valla); }
      if (i % 38 === 0) poner(i, SP.reflector, (i % 76 ? 1 : -1) * 2.3, ANCHO.reflector);
      if (i % 85 === 40) poner(i, SP.banderillero, ext * 1.75, ANCHO.banderillero);
      if (recta && i % 25 === 12) poner(i, SP.publico, (i % 50 ? 1 : -1) * 2.6, ANCHO.publico);
      if (i % 140 === 70) { poner(i, SP.carpa, 3.0, ANCHO.carpa); poner(i + 3, SP.foodtruck, -3.2, ANCHO.foodtruck); }
      if (i % 23 === 11) { const r = rnd(), lado = rnd() < .5 ? -1 : 1, lejos = lado * (4 + rnd() * 5);
        if (r < .25) poner(i, SP.silo, lejos, ANCHO.silo); else if (r < .45) poner(i, SP.molino, lejos, ANCHO.molino); else if (r < .55) poner(i, SP.tanque, lejos, ANCHO.tanque);
        else for (let k = 0; k < 3; k++) poner(i + k * 2, SP.vaca, lado * (3.4 + rnd() * 2.5), ANCHO.vaca); }
      if (i % 9 === 0) { const lado = rnd() < .5 ? -1 : 1; poner(i, rnd() < .6 ? SP.arbol : SP.pino, lado * (1.6 + rnd() * 1.8), rnd() < .6 ? ANCHO.arbol : ANCHO.pino); }
      if (i % 160 === 100) poner(i, SP.pizzaGigante, (s.curva > 0 ? -1 : 1) * 2.4, ANCHO.pizzaGigante);
      if (i % 61 === 30) poner(i, SP.bandera, (rnd() < .5 ? -1 : 1) * 1.3, ANCHO.bandera);
      if (Math.abs(s.curva) > 2.5 && i % 7 === 3) poner(i, SP.cono, -Math.sign(s.curva) * 1.15, ANCHO.cono);
      if (i % 120 === 60) for (let k = 0; k < 2; k++) poner(i + k * 10, SP.tribuna, (s.curva > 0 ? -1 : 1) * 2.6, ANCHO.tribuna);
    }
    // puentes de publicidad sobre la pista, en las rectas más largas
    let corrida = 0, puestos = 0;
    for (let i = 80; i < P.n - 60 && puestos < 3; i++) { if (Math.abs(P.segs[i].curva) < 0.3) corrida++; else corrida = 0; if (corrida === 40) { poner(i - 20, SP.puente, 0, ANCHO.puente); puestos++; corrida = -120; } }
    // fondo acumulado (para el desplazamiento del paisaje)
    const acum = new Float32Array(P.n); let a = 0; for (let i = 0; i < P.n; i++) { acum[i] = a; a += P.segs[i].curva; }
    const fondo = { cielo: lienzo(1024, 200, (g) => { const gr = g.createLinearGradient(0, 0, 0, 200); gr.addColorStop(0, P.cielo[0]); gr.addColorStop(1, P.cielo[1]); g.fillStyle = gr; g.fillRect(0, 0, 1024, 200);
        const sol = g.createRadialGradient(780, 50, 6, 780, 50, 90); sol.addColorStop(0, 'rgba(255,250,215,1)'); sol.addColorStop(.18, 'rgba(255,240,170,.9)'); sol.addColorStop(1, 'rgba(255,240,170,0)'); g.fillStyle = sol; g.fillRect(680, 0, 200, 150);
        g.fillStyle = 'rgba(255,255,255,.85)'; for (let k = 0; k < 9; k++) { const x = rnd() * 1024, y = 20 + rnd() * 70; for (let j = 0; j < 5; j++) { g.beginPath(); g.arc(x + j * 16, y + Math.sin(j) * 5, 14 + rnd() * 8, 0, 7); g.fill(); } } }),
      lomas: lienzo(1024, 120, (g) => { g.fillStyle = '#7aa86a'; g.beginPath(); g.moveTo(0, 120); for (let x = 0; x <= 1024; x += 16) g.lineTo(x, 60 + Math.sin(x / 90) * 18 + Math.sin(x / 37) * 8); g.lineTo(1024, 120); g.fill();
        // perfil de ciudad: tanque de agua, iglesia y edificios
        g.fillStyle = '#6b7f8f'; for (let x = 40; x < 1024; x += 120) { const h = 20 + (x * 13 % 40); g.fillRect(x, 70 - h, 26, h + 10); g.fillRect(x + 30, 80 - h / 2, 18, h / 2 + 10); }
        g.fillRect(500, 22, 6, 50); g.beginPath(); g.moveTo(490, 30); g.lineTo(516, 30); g.lineTo(503, 8); g.fill(); g.fillRect(780, 30, 30, 10); g.fillRect(793, 40, 4, 40);
        // silos y molinos de la pampa a lo lejos
        g.fillStyle = '#8796a3'; for (const x of [240, 262, 640, 930]) { g.fillRect(x, 44, 18, 40); g.beginPath(); g.moveTo(x - 2, 44); g.lineTo(x + 9, 34); g.lineTo(x + 20, 44); g.fill(); }
        g.strokeStyle = '#71808c'; g.lineWidth = 2; for (const x of [360, 880]) { g.beginPath(); g.moveTo(x - 8, 84); g.lineTo(x, 46); g.lineTo(x + 8, 84); g.stroke(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; g.beginPath(); g.moveTo(x, 46); g.lineTo(x + Math.cos(a) * 12, 46 + Math.sin(a) * 12); g.stroke(); } } }),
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
        // cantero de grava en el lado de afuera de las curvas cerradas
        if (Math.abs(s.curva) > 2) { const lado = s.curva > 0 ? -1 : 1, a1 = pr.w1 * (kerb ? 1.17 : 1.07), b1 = pr.w1 * 1.75, a2 = pr.w2 * (kerb ? 1.17 : 1.07), b2 = pr.w2 * 1.75;
          poligono(g, pr.x1 + lado * a1, pr.y1, pr.x1 + lado * b1, pr.y1, pr.x2 + lado * b2, pr.y2, pr.x2 + lado * a2, pr.y2, claro ? '#d9c79c' : '#cfbd92'); }
        // calle de boxes a la izquierda (se ensancha en la entrada y se cierra en la salida)
        if (i >= P.pit.entra && i <= P.pit.sale) { const f = Math.max(0, Math.min(1, (i - P.pit.entra) / 14, (P.pit.sale - i) / 8));
          if (f > 0) { const a1 = pr.w1 * 1.08, b1 = pr.w1 * (1.08 + 1.2 * f), a2 = pr.w2 * 1.08, b2 = pr.w2 * (1.08 + 1.2 * f);
            poligono(g, pr.x1 - b1, pr.y1, pr.x1 - a1, pr.y1, pr.x2 - a2, pr.y2, pr.x2 - b2, pr.y2, claro ? '#4f5157' : '#4a4c52');
            const l1 = pr.w1 * .025, l2 = pr.w2 * .025; poligono(g, pr.x1 - a1 - l1, pr.y1, pr.x1 - a1 + l1, pr.y1, pr.x2 - a2 + l2, pr.y2, pr.x2 - a2 - l2, pr.y2, '#f6ede3');
            if (Math.abs(i - P.pit.para) <= 2) { const c1 = pr.w1 * 1.7, c2 = pr.w2 * 1.7, h1 = pr.w1 * .3, h2 = pr.w2 * .3; poligono(g, pr.x1 - c1 - h1, pr.y1, pr.x1 - c1 + h1, pr.y1, pr.x2 - c2 + h2, pr.y2, pr.x2 - c2 - h2, pr.y2, i === P.pit.para ? '#f5c232' : '#c8281e'); } } }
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
