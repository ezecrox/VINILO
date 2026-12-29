// Hoja de la carta: dibuja las páginas en un canvas (lo mismo que se ve es lo que sale en el PDF) y arma el PDF.
// Lo usan el diseñador (carta-diseno.js) y la carta pública del QR (menu.html).
(function () {
  const HOJAS = { A4: [794, 1123, 'A4 vertical'], A4H: [1123, 794, 'A4 horizontal'], A5: [559, 794, 'A5 (media hoja)'], A3: [1123, 1587, 'A3 vertical'] };
  const TIT = "'Barlow Condensed', 'Arial Narrow', sans-serif", TXT = "Inter, system-ui, 'Segoe UI', Roboto, Arial, sans-serif", CAB = '__cab';
  const pesos = (v) => '$ ' + Number(v).toLocaleString('es-AR', { maximumFractionDigits: 2 });
  const BASE = { hoja: 'A4', papel: '#fdf6ec', texto: '#1d2430', acento: '#c0221f', recuadro: '#ffffff', opacidad: 0, columnas: 2, descripciones: true, logo: 'auto', titulo: '', bloques: {} };
  const completo = (d) => ({ ...BASE, ...(d || {}), bloques: { ...((d && d.bloques) || {}) } });
  const medidas = (d) => HOJAS[d.hoja] || HOJAS.A4;

  function renglones(ctx, texto, ancho) {
    const out = []; let l = '';
    String(texto || '').split(/\s+/).filter(Boolean).forEach((p) => { const t = l ? l + ' ' + p : p; if (l && ctx.measureText(t).width > ancho) { out.push(l); l = p; } else l = t; });
    if (l) out.push(l); return out;
  }
  // Devuelve { alto, ops } de una sección con un ancho dado; las ops se dibujan después corridas a su lugar
  function medirSeccion(ctx, sec, ancho, esc, cols, d) {
    const pad = 14 * esc, util = ancho - pad * 2, ops = [], f = (w, t, fam) => `${w} ${t * esc}px ${fam}`;
    let y = pad;
    ctx.font = f(700, 30, TIT);
    renglones(ctx, sec.nombre, util).forEach((t) => { ops.push({ t, x: pad, y: y + 25 * esc, font: f(700, 30, TIT), c: 'acento' }); y += 31 * esc; });
    y += 7 * esc;
    const gap = 26 * esc, cw = (util - gap * (cols - 1)) / cols, bloques = sec.items.map((it) => item(ctx, it, cw, esc, d, f));
    // Reparte los productos en columnas parejas, sin cortar ninguno
    const total = bloques.reduce((t, b) => t + b.alto, 0), corte = [];
    let meta = total / cols, col = 0, yc = 0, max = 0;
    bloques.forEach((b) => { if (col < cols - 1 && yc > 0 && yc + b.alto / 2 > meta) { col++; yc = 0; } corte.push([col, yc]); yc += b.alto; max = Math.max(max, yc); });
    bloques.forEach((b, i) => { const [k, dy] = corte[i], x0 = pad + k * (cw + gap); b.ops.forEach((o) => ops.push({ ...o, x: o.x + x0, y: o.y + y + dy, ...(o.x2 !== undefined ? { x2: o.x2 + x0 } : {}) })); });
    return { alto: y + max + pad - 4 * esc, ops };
  }
  function item(ctx, it, cw, esc, d, f) {
    const ops = [], fn = f(600, 19, TIT), fp = f(700, 19, TIT); let y = 0;
    const linea = (nombre, precio, sang, fuente) => {
      ctx.font = fp; const pw = precio == null ? 0 : ctx.measureText(pesos(precio)).width; ctx.font = fuente;
      const rs = renglones(ctx, nombre, cw - sang - (pw ? pw + 16 * esc : 0));
      rs.forEach((t, i) => {
        ops.push({ t, x: sang, y: y + 17 * esc, font: fuente, c: 'texto' });
        if (i === rs.length - 1 && precio != null) { const nw = ctx.measureText(t).width; ops.push({ puntos: true, x: sang + nw + 6 * esc, x2: cw - pw - 6 * esc, y: y + 16 * esc, e: esc }); ops.push({ t: pesos(precio), x: cw, y: y + 17 * esc, font: fp, c: 'texto', der: true }); }
        y += 21 * esc;
      });
    };
    if (it.opciones) { linea(it.nombre, null, 0, fn); it.opciones.forEach((o) => linea(o.nombre, o.precio, 12 * esc, f(500, 17, TIT))); } else linea(it.nombre, it.precio, 0, fn);
    if (d.descripciones && it.descripcion) { const fd = f(400, 11.5, TXT); ctx.font = fd; renglones(ctx, it.descripcion, cw - 10 * esc).forEach((t) => { ops.push({ t, x: 0, y: y + 11 * esc, font: fd, c: 'suave' }); y += 15 * esc; }); }
    return { ops, alto: y + 6 * esc };
  }
  function medirCab(ctx, datos, ancho, esc, d, logo) {
    const pad = 10 * esc, ops = []; let x = pad, alto = 74 * esc;
    if (logo) { const h = 72 * esc, w = h * (logo.width / logo.height); ops.push({ img: logo, x, y: pad, w, h }); x += w + 18 * esc; alto = h + pad * 2; }
    const f = `700 ${46 * esc}px ${TIT}`; ctx.font = f; const rs = renglones(ctx, d.titulo || datos.nombre, ancho - x - pad), bl = rs.length * 46 * esc + (datos.descripcion ? 20 * esc : 0);
    alto = Math.max(alto, bl + pad * 2); let y = (alto - bl) / 2;
    rs.forEach((t) => { ops.push({ t, x, y: y + 38 * esc, font: f, c: 'acento' }); y += 46 * esc; });
    if (datos.descripcion) { const fd = `400 ${14 * esc}px ${TXT}`; ops.push({ t: datos.descripcion, x, y: y + 13 * esc, font: fd, c: 'texto' }); }
    return { alto, ops };
  }
  const rgba = (hex, a) => { const n = parseInt(String(hex).slice(1), 16) || 0; return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  // El logo del bar viene con fondo blanco: se recorta redondo para que no quede un cuadrado sobre el fondo
  function logoEn(ctx, img, x, y, w, h) { ctx.save(); if (/gato\.png/.test(img.src)) { ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.clip(); } ctx.drawImage(img, x, y, w, h); ctx.restore(); }
  function pintar(ctx, ops, x0, y0, d) {
    ops.forEach((o) => {
      if (o.img) return logoEn(ctx, o.img, x0 + o.x, y0 + o.y, o.w, o.h);
      if (o.puntos) { if (o.x2 - o.x < 8) return; ctx.fillStyle = rgba(d.texto, 0.45); for (let x = o.x; x < o.x2; x += 5 * o.e) ctx.fillRect(x0 + x, y0 + o.y, 1.3 * o.e, 1.3 * o.e); return; }
      ctx.font = o.font; ctx.textAlign = o.der ? 'right' : 'left'; ctx.fillStyle = o.c === 'acento' ? d.acento : o.c === 'suave' ? rgba(d.texto, 0.78) : d.texto; ctx.fillText(o.t, x0 + o.x, y0 + o.y);
    });
  }
  const cargarImg = (src) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  async function fuentes() { try { await Promise.all(['500', '600', '700'].map((w) => document.fonts.load(`${w} 20px 'Barlow Condensed'`))); } catch (_) { /* usa la de reserva */ } }
  const logoDe = (d, datos) => (d.logo === 'no' ? null : d.logo === 'galpon' ? '/logo.png' : d.logo === 'bar' ? '/gato.png' : /galp/i.test(datos.local || '') ? '/logo.png' : '/gato.png');

  // Lugar de cada bloque: { p: página, x, y, w (en % de la hoja), e: tamaño, c: columnas }
  function calcular(ctx, datos, d, logo) {
    const [W] = medidas(d), out = [];
    const poner = (k, m, b) => out.push({ k, ...b, px: (b.x / 100) * W, py: b.y, pw: (b.w / 100) * W, alto: m.alto, ops: m.ops });
    const cab = d.bloques[CAB]; if (cab && !cab.no) poner(CAB, medirCab(ctx, datos, (cab.w / 100) * W, cab.e || 1, d, logo), cab);
    datos.secciones.forEach((s) => { const b = d.bloques[s.nombre]; if (b && !b.no && s.items.length) poner(s.nombre, medirSeccion(ctx, s, (b.w / 100) * W, b.e || 1, b.c || 1, d), b); });
    return out;
  }
  // Acomoda todo solo: llena columnas de arriba a abajo y agrega páginas cuando hace falta. "solo" = ubicar nada más que esas secciones, en páginas nuevas
  function acomodar(ctx, datos, d, logo, solo = null) {
    const [W, H] = medidas(d), mg = 34, gap = 16, n = Math.max(1, Math.min(3, d.columnas || 2)), pc = (v) => Math.round((v / W) * 10000) / 100, bl = solo ? { ...d.bloques } : {};
    let p = 0, techo = mg;
    if (solo) p = Object.values(bl).reduce((m, b) => Math.max(m, b.p + 1), 0);
    else { const e = W < 600 ? 0.8 : 1, w = W - mg * 2, m = medirCab(ctx, datos, w, e, d, logo); bl[CAB] = { p: 0, x: pc(mg), y: mg - 8, w: pc(w), e, c: 1 }; techo = mg + m.alto; }
    const cw = (W - mg * 2 - gap * (n - 1)) / n; let col = 0, ys = Array(n).fill(techo);
    const nueva = () => { p++; col = 0; ys = Array(n).fill(mg); };
    datos.secciones.filter((s) => s.items.length && (!solo || solo.includes(s.nombre))).forEach((s) => {
      const antes = d.bloques[s.nombre]; if (!solo && antes && antes.no) { bl[s.nombre] = { ...antes }; return; }
      const e0 = W < 600 ? 0.85 : 1, m = medirSeccion(ctx, s, cw, e0, 1, d);
      // Si no entra en ninguna columna de esta página, prueba a todo el ancho en lo que queda libre antes de abrir otra
      const abajo = Math.max(...ys);
      if (ys.slice(col).every((y) => y + m.alto > H - mg) && abajo > mg + 1) {
        const w = W - mg * 2; let ok = null;
        for (const e of [e0, e0 * 0.95, e0 * 0.9]) for (const c of W < 600 ? [2] : [2, 3]) { if (!ok) { const mm = medirSeccion(ctx, s, w, e, c, d); if (abajo + mm.alto <= H - mg) ok = { mm, e: Math.round(e * 100) / 100, c }; } }
        if (ok) { bl[s.nombre] = { p, x: pc(mg), y: Math.round(abajo), w: pc(w), e: ok.e, c: ok.c }; col = 0; ys = Array(n).fill(abajo + ok.mm.alto + gap); return; }
      }
      if (m.alto <= H - mg * 2) {
        while (ys[col] + m.alto > H - mg) { if (col < n - 1) col++; else nueva(); }
        bl[s.nombre] = { p, x: pc(mg + col * (cw + gap)), y: Math.round(ys[col]), w: pc(cw), e: e0, c: 1 }; ys[col] += m.alto + gap; return;
      }
      // Sección larga: a todo el ancho, en columnas y, si hace falta, con letra más chica
      const w = W - mg * 2; let e = e0, c = 2, mm;
      do { c = W < 600 ? 2 : 3; mm = medirSeccion(ctx, s, w, e, c, d); if (mm.alto <= H - mg * 2) break; e = Math.round((e - 0.05) * 100) / 100; } while (e > 0.5);
      if (Math.max(...ys) > mg + 1 && Math.max(...ys) + mm.alto > H - mg) nueva();
      const y = Math.max(...ys); bl[s.nombre] = { p, x: pc(mg), y: Math.round(y), w: pc(w), e, c }; col = 0; ys = Array(n).fill(y + mm.alto + gap);
    });
    return bl;
  }
  const paginas = (d) => 1 + Object.values(d.bloques).filter((b) => !b.no).reduce((m, b) => Math.max(m, b.p), 0);
  function dibujar(canvas, d, bloques, fondo, pag, escala) {
    const [W, H] = medidas(d), ctx = canvas.getContext('2d'); canvas.width = Math.round(W * escala); canvas.height = Math.round(H * escala);
    ctx.setTransform(escala, 0, 0, escala, 0, 0); ctx.fillStyle = d.papel; ctx.fillRect(0, 0, W, H);
    if (fondo) { const r = Math.max(W / fondo.width, H / fondo.height), w = fondo.width * r, h = fondo.height * r; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(fondo, (W - w) / 2, (H - h) / 2, w, h); }
    ctx.textBaseline = 'alphabetic';
    bloques.filter((b) => b.p === pag).forEach((b) => {
      if (d.opacidad > 0) { ctx.fillStyle = rgba(d.recuadro, d.opacidad / 100); ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(b.px, b.py, b.pw, b.alto, 12); else ctx.rect(b.px, b.py, b.pw, b.alto); ctx.fill(); }
      pintar(ctx, b.ops, b.px, b.py, d);
    });
  }
  // PDF con una imagen por página
  function pdfDe(imgs) {
    const enc = new TextEncoder(), partes = [], pos = []; let largo = 0;
    const w = (x) => { const u = typeof x === 'string' ? enc.encode(x) : x; partes.push(u); largo += u.length; }, obj = (n, f) => { pos[n] = largo; w(`${n} 0 obj\n`); f(); w('\nendobj\n'); };
    w('%PDF-1.4\n'); w(new Uint8Array([37, 226, 227, 207, 211, 10]));
    obj(1, () => w('<< /Type /Catalog /Pages 2 0 R >>')); obj(2, () => w(`<< /Type /Pages /Count ${imgs.length} /Kids [${imgs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`));
    imgs.forEach((g, i) => { const k = 3 + i * 3, W = (g.W * 0.75).toFixed(2), H = (g.H * 0.75).toFixed(2), c = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
      obj(k, () => w(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /I ${k + 1} 0 R >> >> /Contents ${k + 2} 0 R >>`));
      obj(k + 1, () => { w(`<< /Type /XObject /Subtype /Image /Width ${g.w} /Height ${g.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${g.jpg.length} >>\nstream\n`); w(g.jpg); w('\nendstream'); });
      obj(k + 2, () => w(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`)); });
    const ini = largo, n = 3 + imgs.length * 3; w(`xref\n0 ${n}\n0000000000 65535 f \n`); for (let i = 1; i < n; i++) w(`${String(pos[i]).padStart(10, '0')} 00000 n \n`);
    w(`trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${ini}\n%%EOF`);
    return new Blob(partes, { type: 'application/pdf' });
  }
  const jpgDe = (cv, q = 0.9) => new Promise((ok, mal) => cv.toBlob(async (b) => (b ? ok(new Uint8Array(await b.arrayBuffer())) : mal(new Error('No se pudo armar la página'))), 'image/jpeg', q));
  function bajar(blob, nombre) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  const archivo = (t) => String(t || 'carta').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, ' ').trim() || 'carta';

  // Prepara todo lo necesario para dibujar una carta; si nunca se diseñó, se acomoda sola
  async function preparar(datos) {
    const d = completo(datos.diseno); await fuentes();
    const [fondo, logo] = await Promise.all([cargarImg(datos.fondo), cargarImg(logoDe(d, datos))]), ctx = document.createElement('canvas').getContext('2d');
    if (!Object.keys(d.bloques).length) d.bloques = acomodar(ctx, datos, d, logo);
    else { const f = datos.secciones.filter((s) => s.items.length && !d.bloques[s.nombre]).map((s) => s.nombre); if (f.length) d.bloques = acomodar(ctx, datos, d, logo, f); }
    return { d, fondo, logo, ctx };
  }
  async function pdf(datos, prep = null) {
    const P = prep || await preparar(datos), [W, H] = medidas(P.d), bl = calcular(P.ctx, datos, P.d, P.logo), imgs = [], esc = Math.min(2.3, Math.sqrt(9e6 / (W * H)));
    for (let i = 0; i < paginas(P.d); i++) { const cv = document.createElement('canvas'); dibujar(cv, P.d, bl, P.fondo, i, esc); imgs.push({ W, H, w: cv.width, h: cv.height, jpg: await jpgDe(cv) }); cv.width = cv.height = 0; }
    return pdfDe(imgs);
  }
  // Cartelito para la mesa con el QR (A6)
  async function cartelQR(datos, svg, { papel = '#fdf6ec', tinta = '#0f3557' } = {}) {
    await fuentes(); const W = 397, H = 559, e = 3, cv = document.createElement('canvas'), c = cv.getContext('2d'); cv.width = W * e; cv.height = H * e; c.scale(e, e);
    const [qr, logo] = await Promise.all([cargarImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', '<svg width="900" height="900" '))), cargarImg(logoDe({ logo: 'auto' }, datos))]);
    c.fillStyle = papel; c.fillRect(0, 0, W, H); if (logo) { const h = 78, w = h * (logo.width / logo.height); logoEn(c, logo, (W - w) / 2, 34, w, h); }
    c.textAlign = 'center'; c.fillStyle = tinta; c.font = `700 46px ${TIT}`; c.fillText('Mirá la carta', W / 2, 164);
    c.fillStyle = '#fff'; c.beginPath(); if (c.roundRect) c.roundRect(58, 188, 281, 281, 18); else c.rect(58, 188, 281, 281); c.fill(); c.imageSmoothingEnabled = false; c.drawImage(qr, 66, 196, 265, 265);
    c.fillStyle = tinta; c.font = `500 19px ${TXT}`; c.fillText('Apuntá con la cámara del celular', W / 2, 508); return { cv, W, H };
  }
  window.CartaHoja = { HOJAS, CAB, BASE, completo, medidas, preparar, calcular, acomodar, paginas, dibujar, pdf, pdfDe, jpgDe, bajar, archivo, cartelQR, cargarImg, logoDe, pesos };
})();
