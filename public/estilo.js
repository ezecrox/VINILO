/* El estilo de Productos en toda la app: títulos con dibujo, locales con logo, íconos propios en lugar de emojis
   y tablas que en el celular se leen como fichas. Mira lo que cada pantalla dibuja y lo viste; no cambia ninguna función. */
(function () {
  const E = { '🗑': 'tacho', '✏': 'lapiz', '✎': 'lapiz', '📝': 'lapiz', '⬇': 'bajar', '📥': 'bajar', '⬆': 'subir', '⇪': 'subir', '⚙': 'a_sistema', '🔧': 'a_sistema', '📺': 'tele', '📱': 'celular', '📲': 'celular', '💵': 'dinero', '💸': 'dinero', '💲': 'costo', '🪙': 'vinilo', '⭐': 'moneda',
    '📷': 'camara', '🎥': 'camara', '🎬': 'camara', '🖼': 'foto', '🏞': 'foto', '🧾': 'receta', '📄': 'receta', '📋': 'lista', '🗂': 'lista', '📎': 'clip', '🔔': 'campanita', '🛎': 'campana', '📢': 'megafono', '📅': 'calendario', '🗓': 'calendario', '📖': 'libro', '📚': 'libro', '📒': 'libro',
    '👥': 'a_clientes', '👤': 'persona', '🚚': 'a_proveedores', '🛵': 'ENVIOS', '📦': 'OTROS', '🛒': 'carrito', '🏖': 'playa', '🤒': 'enfermo', '⏱': 'reloj', '⏳': 'reloj', '🌙': 'luna', '🌅': 'sol', '☀': 'sol', '🖨': 'impresora', '📍': 'pin', '📞': 'telefono', '💬': 'chat', '🎤': 'micro',
    '🪑': 'mesa', '🏆': 'premio', '🥇': 'premio', '⚠': 'aviso', '✅': 'ok', '🎁': 'regalo', '🎟': 'EVENTOS', '🏷': 'etiqueta', '🏠': 'casa', '🏪': 'local', '📊': 'a_reportes', '📉': 'grafico', '🔎': 'buscar', '🔐': 'candado', '🔓': 'candado', '💡': 'idea', '🍕': 'pizza', '🍺': 'pinta', '🍸': 'BEBIDAS', '🥫': 'frasco', '🍳': 'olla', '🎯': 'grafico' };
  const RX = new RegExp(`(${Object.keys(E).join('|')})\\uFE0F? ?`, 'gu');
  // Los que no tienen dibujo se sacan de botones, títulos y pestañas (si además hay texto)
  const SUELTO = /^(?:[\u{1F300}-\u{1FAFF}✨⚡❄🔴🟢🟡]\uFE0F?\s*)+(?=\S)/u;
  const NO = 'script,style,textarea,select,option,svg,canvas,input,.pz,.bv,.ps-kds,.vn-panel,.wa-msgs,.wa-chat,.wa-b,.ct-prev,.xmas,[class*="xmas"],[class*="nav-"],[contenteditable],[data-crudo],.toast';
  const ico = (k) => { const t = document.createElement('template'); t.innerHTML = VIC.svg(k, 20); const s = t.content.firstChild; s.classList.add('vi'); return s; };
  function emojis(raiz) {
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT), L = [];
    if (raiz.nodeType === 3) L.push(raiz); else while (w.nextNode()) L.push(w.currentNode);
    for (const n of L) {
      const p = n.parentElement; if (!p || !/[\u2600-\u{1FAFF}⬇⬆⏱⏳⇪]/u.test(n.data) || p.closest(NO)) continue;
      RX.lastIndex = 0;
      if (RX.test(n.data)) {
        RX.lastIndex = 0; const f = document.createDocumentFragment(); let i = 0, m;
        while ((m = RX.exec(n.data))) { if (m.index > i) f.append(n.data.slice(i, m.index)); f.append(ico(E[m[1]])); i = m.index + m[0].length; }
        const resto = n.data.slice(i); if (resto) f.append(resto);
        if (!p.textContent.replace(RX, '').trim()) f.querySelectorAll('.vi').forEach((x) => x.classList.add('solo'));
        if (p.closest('button,.btn') && !p.closest('button,.btn').getAttribute('aria-label') && !n.data.replace(RX, '').trim() && p.closest('button,.btn').title) p.closest('button,.btn').setAttribute('aria-label', p.closest('button,.btn').title);
        n.replaceWith(f);
      } else if (p.closest('button,.btn,h1,h2,h3,.tabs') && SUELTO.test(n.data)) n.data = n.data.replace(SUELTO, '');
    }
  }
  // "VINILO BAR" / "VINILO GALPÓN" como opción para elegir: logo y nombre corto
  const LOC = /^\s*(?:VINILO )?(BAR|GALP[OÓ]N)\s*$/i;
  function locales(raiz) {
    const bs = raiz.querySelectorAll ? [...raiz.querySelectorAll('button,.tabs a,a.chip')] : []; if (raiz.matches && raiz.matches('button')) bs.push(raiz);
    for (const b of bs) {
      if (b.closest(NO)) continue; const m = LOC.exec(b.textContent); if (!m) continue;
      const bar = /bar/i.test(m[1]), con = b.querySelector('img'); b.classList.add('v-loc');
      for (const t of [...b.querySelectorAll('*'), b]) for (const n of [...t.childNodes]) if (n.nodeType === 3 && LOC.test(n.data)) n.data = bar ? 'Bar' : 'Galpón';
      if (!con) b.insertAdjacentHTML('afterbegin', `<img class="pv-lg ${bar ? 'r' : ''}" src="${bar ? '/gato.png' : '/logo.png'}" alt="" width="22" height="22">`);
    }
  }
  // Tablas simples: en el celular cada renglón se lee como una ficha
  function tablas(raiz) {
    const ts = raiz.querySelectorAll ? [...raiz.querySelectorAll('table')] : []; const cerca = raiz.closest && raiz.closest('table'); if (cerca && !ts.includes(cerca)) ts.push(cerca);
    for (const t of ts) {
      if (t.closest(NO) || !t.closest('.tbl-wrap')) continue;
      const hs = t.tHead && t.tHead.rows.length === 1 ? [...t.tHead.rows[0].cells] : []; if (hs.length < 4 || hs.length > 13 || hs.some((h) => h.colSpan > 1 || h.rowSpan > 1)) continue;
      const cuerpos = [...t.tBodies], filas = cuerpos.flatMap((b) => [...b.rows]);
      if (!filas.length || filas.some((r) => r.cells.length !== hs.length && r.cells.length !== 1)) { t.classList.remove('t-fichas'); continue; }
      // Una grilla de días u horas no es una lista
      const tit = hs.map((h) => h.textContent.trim()); if (tit.filter((x) => /^(lun|mar|mi[eé]|jue|vie|s[aá]b|dom)\b/i.test(x)).length > 2) continue;
      t.classList.add('t-fichas'); if (/^#?$/.test(tit[0]) && hs.length > 1) t.classList.add('t-num');
      filas.forEach((r) => { if (r.cells.length === 1) { r.classList.add('t-una'); return; } [...r.cells].forEach((c, i) => { if (c.dataset.th !== tit[i]) c.dataset.th = tit[i]; const v = !c.textContent.trim().replace('—', '') && !c.querySelector('input,select,button,a,img,svg,i'); if (c.classList.contains('t-vacia') !== v) c.classList.toggle('t-vacia', v); }); });
      if (t.tFoot) [...t.tFoot.rows].forEach((r) => { let k = 0; [...r.cells].forEach((c) => { if (c.colSpan === 1 && tit[k]) c.dataset.th = tit[k]; k += c.colSpan; }); });
    }
  }
  // Título con el dibujo del módulo y, al lado, el botón principal
  const vista = () => (location.hash.replace(/^#\/?/, '') || 'inicio').split('?')[0];
  function titulo(main) {
    if (main.querySelector('.pz,.bv,.ps-kds')) return;
    const h = main.querySelector('h1'); if (!h || h.closest('.pv-cab')) return;
    const v = vista();
    if (!h.dataset.v && v !== 'inicio' && VIC.mod(v) && !h.closest('.ct-top,.ini')) { h.dataset.v = v; h.classList.add('v-tit'); const e0 = h.firstElementChild; if (e0 && e0.classList.contains('vi')) e0.remove(); const s = ico(VIC.mod(v)); s.classList.add('v-ti'); h.prepend(s); }
    if (h.parentElement !== main) { const cab = h.closest('.toolbar,.kb-cab,.if-cab,.tb-head,.ps-head,.ps-cab'); if (cab) cab.classList.add('v-cab'); return; }
    const cab = document.createElement('div'); cab.className = 'v-cab v-sola'; h.before(cab); cab.append(h);
    const tabs = cab.previousElementSibling; if (tabs && tabs.classList.contains('tabs')) { const s = cab.nextElementSibling; (s && s.classList.contains('sub') ? s : cab).after(tabs); }
    const tb = [...main.children].slice(0, 6).find((x) => x.classList.contains('toolbar')); if (!tb) return;
    const b = [...tb.children].find((x) => x.classList.contains('btn') && !x.classList.contains('sec') && !x.classList.contains('ghost') && /^\s*\+/.test(x.textContent)); if (!b) return;
    cab.append(b); if (![...tb.children].some((x) => !x.classList.contains('spacer'))) tb.hidden = true;
  }
  function vestir(n) {
    if (n.nodeType === 3) return emojis(n); if (n.nodeType !== 1 || !n.isConnected) return;
    emojis(n); locales(n); tablas(n);
  }
  let main = null;
  const obs = new MutationObserver((ms) => {
    const v = new Set(); ms.forEach((m) => m.addedNodes.forEach((n) => v.add(n)));
    if (!v.size) return;
    if (!main || !main.isConnected) main = document.getElementById('main');
    v.forEach((n) => { if (n.isConnected) vestir(n); }); if (main) titulo(main);
    obs.takeRecords(); // lo que se acaba de vestir no se vuelve a mirar
  });
  obs.observe(document.body, { childList: true, subtree: true });
  // La explicación de cada pantalla se corta en el celular; tocándola se lee entera
  document.addEventListener('click', (e) => { const p = e.target.closest('#main > .sub'); if (p && !e.target.closest('a,button')) p.classList.toggle('entera'); });
})();
