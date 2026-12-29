// Diseñador de la carta: fondo, colores y secciones que se arrastran sobre la hoja. Usa carta-hoja.js para dibujar.
(function () {
  const H = window.CartaHoja, TEMAS = { claro: { papel: '#fdf6ec', texto: '#1d2430', acento: '#c0221f', recuadro: '#ffffff' }, pizarra: { papel: '#1d2622', texto: '#f6efe2', acento: '#f0b23c', recuadro: '#000000' }, azul: { papel: '#0f3557', texto: '#fdf6ec', acento: '#f0b23c', recuadro: '#0a2540' }, blanco: { papel: '#ffffff', texto: '#1a1a1a', acento: '#0f3557', recuadro: '#ffffff' } };
  const NTEMA = { claro: 'Crema', pizarra: 'Pizarra', azul: 'Azul', blanco: 'Blanco' };
  async function abrir(main, { C, P, id, volver }) {
    const { $, $$, esc, toast, api } = C;
    let datos = await api(`/api/pos/cartas/${id}/hoja?suc=${P.suc}`), X = await H.preparar(datos), d = X.d, sel = null, masAb = false, cambios = false, fondosNuevos = {}, hf = 0, Z = 1, B = [], sucia = 0;
    const sucs = P.ini.sucursales, nueva = !datos.diseno, nomb = (k) => (k === H.CAB ? 'Encabezado' : k);
    main.innerHTML = `<div class="cd"><div class="ps-cab"><button class="btn ghost" id="cd-volver">← Cartas</button><h1>${esc(datos.nombre)}</h1>
        ${datos.ambas && sucs.length > 1 ? `<select id="cd-suc" class="ps-suc" aria-label="Precios de">${sucs.map((s) => `<option value="${s.id}" ${s.id === P.suc ? 'selected' : ''}>Precios de ${esc(s.nombre)}</option>`).join('')}</select>` : ''}
        <span class="spacer"></span><span class="muted" id="cd-est"></span><button class="btn sec" id="cd-qr">QR</button><button class="btn sec" id="cd-pdf">Descargar PDF</button><button class="btn" id="cd-ok">Guardar</button></div>
      <div class="cd-cuerpo"><aside class="cd-panel">
        <div class="cd-caja" id="cd-sel"></div>
        <div class="cd-caja"><h3>Fondo</h3><div class="cd-fondo" id="cd-fondo"></div><input type="file" id="cd-file" accept="image/jpeg,image/png,image/webp" hidden><label class="check"><input type="checkbox" id="cd-fweb"> Mostrarlo también en el celular del cliente</label></div>
        <div class="cd-caja"><h3>Colores</h3><div class="cd-temas">${Object.entries(TEMAS).map(([k, t]) => `<button data-tema="${k}" style="background:${t.papel};color:${t.texto}"><b style="color:${t.acento}">Aa</b>${NTEMA[k]}</button>`).join('')}</div>
          <div class="cd-cols">${[['acento', 'Títulos'], ['nombres', 'Productos'], ['texto', 'Detalle'], ['papel', 'Hoja'], ['recuadro', 'Recuadro']].map(([k, t]) => `<label><input type="color" data-col="${k}">${t}</label>`).join('')}</div>
          <label class="cd-rg">Recuadro detrás del texto <output id="cd-opv"></output><input type="range" id="cd-op" min="0" max="100" step="5"></label></div>
        <div class="cd-caja"><h3>Hoja</h3><div class="cd-dos"><label>Tamaño<select id="cd-hoja">${Object.entries(H.HOJAS).map(([k, v]) => `<option value="${k}">${v[2]}</option>`).join('')}</select></label><label>Columnas<select id="cd-colu"><option>1</option><option>2</option><option>3</option></select></label></div>
          <label class="cd-uno">Letra<select id="cd-letra"><option value="angosta">Angosta (entran más productos)</option><option value="ancha">Ancha</option><option value="mixta">Ancha con precio fino al pie</option><option value="fina">Fina</option><option value="fuerte">Fina en negrita</option></select></label>
          <div class="cd-dos"><label>Título<input id="cd-tit" maxlength="60" placeholder="${esc(datos.nombre)}"></label><label>Logo<select id="cd-logo"><option value="auto">El del local</option><option value="galpon">Galpón</option><option value="bar">Bar</option><option value="no">Sin logo</option></select></label></div>
          <label class="check"><input type="checkbox" id="cd-desc"> Mostrar descripciones</label>
          <button class="btn sec" id="cd-auto">Acomodar todo solo</button></div>
      </aside><div class="cd-hojas" id="cd-hojas"></div></div></div>`;
    const marcar = () => { cambios = true; $('#cd-est').textContent = 'Cambios sin guardar'; };
    window.onbeforeunload = () => (cambios ? true : undefined);
    const soltar = () => { window.onbeforeunload = null; window.removeEventListener('hashchange', soltar); window.removeEventListener('resize', alCambiar); };
    window.addEventListener('hashchange', soltar);
    const calcular = () => { B = H.calcular(X.ctx, datos, d, X.logo); };
    // Dibuja las hojas y encima un marco invisible por sección, que es lo que se arrastra
    function pintar() {
      calcular(); const hs = $('#cf-hoja'); if ((hs ? hs.options.length : 1) !== H.paginas(d)) pintarPanel(); const [W, Hh] = H.medidas(d), cont = $('#cd-hojas'), n = H.paginas(d) + 1; Z = Math.min(1, (cont.clientWidth - 4) / W);
      const y0 = cont.scrollTop;
      cont.innerHTML = Array.from({ length: n }, (_, p) => (p === n - 1 && n > 12 ? '' : `<div class="cd-pag ${p === n - 1 ? 'vacia' : ''}" data-p="${p}" style="width:${W * Z}px;height:${p === n - 1 ? 90 : Hh * Z}px">${p === n - 1 ? '<span>Arrastrá una sección acá para usar otra página</span>' : '<canvas></canvas>'}</div>`)).join('');
      $$('.cd-pag:not(.vacia)', cont).forEach((e) => { const p = Number(e.dataset.p); lienzo(p);
        B.filter((b) => b.p === p).forEach((b) => { const m = document.createElement('div'); m.className = 'cd-b'; m.dataset.k = b.k; m.tabIndex = 0; m.setAttribute('role', 'button'); m.setAttribute('aria-label', `${nomb(b.k)}: arrastrá para mover`); m.innerHTML = '<i class="cd-asa" title="Cambiar el ancho"></i>'; e.appendChild(m); ubicar(m, b); agarrar(m); }); });
      cont.scrollTop = y0; marcarSel();
    }
    const lienzo = (p) => { const cv = $(`.cd-pag[data-p="${p}"] canvas`); if (cv) H.dibujar(cv, d, B, H.fondoDe(X, p), p, Z * Math.min(2, window.devicePixelRatio || 1)); };
    const ubicar = (m, b) => { const Hh = H.medidas(d)[1]; m.style.cssText = `left:${b.px * Z}px;top:${b.py * Z}px;width:${b.pw * Z}px;height:${b.alto * Z}px`; m.classList.toggle('sale', b.py + b.alto > Hh + 2 || b.x + b.w > 100.5); };
    const refrescar = (p) => { if (sucia) return; sucia = requestAnimationFrame(() => { sucia = 0; calcular(); lienzo(p); B.forEach((b) => { const m = $$('.cd-b').find((x) => x.dataset.k === b.k); if (m) ubicar(m, b); }); }); };
    function marcarSel() {
      $$('.cd-b').forEach((m) => m.classList.toggle('on', m.dataset.k === sel));
      $('#cd-sel').classList.toggle('fija', !!sel);
      const b = sel && d.bloques[sel], ocultas = datos.secciones.filter((s) => s.items.length && d.bloques[s.nombre] && d.bloques[s.nombre].no), sale = B.filter((x) => x.py + x.alto > H.medidas(d)[1] + 2);
      $('#cd-sel').innerHTML = `${b ? `<h3>${esc(nomb(sel))}<button class="btn ghost sm" id="cs-listo">Listo</button></h3><label class="cd-rg">Tamaño de letra <output>${Math.round((b.e || 1) * 100)} %</output><input type="range" id="cs-e" min="50" max="180" step="5" value="${Math.round((b.e || 1) * 100)}"></label>
          <label class="cd-rg">Ancho <output>${Math.round(b.w)} %</output><input type="range" id="cs-w" min="15" max="100" step="1" value="${Math.round(b.w)}"></label>
          ${sel === H.CAB ? '' : `<label class="cd-rg">Espacio <output>${b.g == null ? 6 : b.g}</output><input type="range" id="cs-g" min="0" max="40" step="1" value="${b.g == null ? 6 : b.g}"></label><label class="check cd-ti"><input type="checkbox" id="cs-t" ${b.t === false ? '' : 'checked'}> Mostrar título</label><div class="cd-seg" role="group" aria-label="Columnas de la sección">${[1, 2, 3].map((c) => `<button data-cc="${c}" class="${(b.c || 1) === c ? 'on' : ''}">${c} ${c === 1 ? 'columna' : 'col.'}</button>`).join('')}</div>`}
          ${sel === H.CAB ? '' : `<details class="cd-mas" ${masAb ? 'open' : ''}><summary>Letra y colores de esta sección</summary><select id="cs-l" aria-label="Letra de la sección">${[['', 'Letra de la carta'], ['angosta', 'Angosta'], ['ancha', 'Ancha'], ['mixta', 'Ancha con precio fino al pie'], ['fina', 'Fina'], ['fuerte', 'Fina en negrita']].map(([v, t]) => `<option value="${v}" ${(b.l || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
            <div class="cd-cols cd-cs"><label><input type="color" id="cs-ct" value="${b.ct || d.acento}">Título</label><label><input type="color" id="cs-cn" value="${b.cn || d.nombres || d.texto}">Productos</label><button class="btn ghost sm" id="cs-cq">Usar los de la carta</button></div></details>`}
          <div class="cd-fila"><button class="btn ghost sm" id="cs-ant" ${b.p ? '' : 'disabled'}>← Página</button><button class="btn ghost sm" id="cs-sig">Página →</button><button class="btn ghost sm" id="cs-no">Ocultar</button></div>`
        : '<h3>Secciones</h3><p class="stock-hint" style="margin:0">Arrastrá cada sección a su lugar. Tocá una para moverla o cambiarle el tamaño de letra o el ancho.</p>'}
        ${sale.length ? `<p class="cd-av">No entra en la hoja: ${sale.map((x) => esc(nomb(x.k))).join(', ')}. Achicá la letra, usá más columnas o pasala a otra página.</p>` : ''}
        ${datos.sin_precio ? `<p class="stock-hint">${datos.sin_precio} ${datos.sin_precio === 1 ? 'producto no se muestra' : 'productos no se muestran'} porque no ${datos.sin_precio === 1 ? 'tiene' : 'tienen'} precio en este local.</p>` : ''}
        ${ocultas.length || (d.bloques[H.CAB] && d.bloques[H.CAB].no) ? `<div class="cd-ocu"><small>Ocultas</small>${[...(d.bloques[H.CAB] && d.bloques[H.CAB].no ? [H.CAB] : []), ...ocultas.map((s) => s.nombre)].map((k) => `<button data-mos="${esc(k)}">+ ${esc(nomb(k))}</button>`).join('')}</div>` : ''}`;
      const cs = $('#cd-sel'), rg = (q, f) => { const e = $(q, cs); if (e) e.oninput = () => { f(Number(e.value)); e.previousElementSibling.textContent = `${e.value} %`; marcar(); refrescar(b.p); }; };
      rg('#cs-e', (v) => { b.e = v / 100; }); rg('#cs-w', (v) => { b.w = v; if (b.x + v > 100) b.x = Math.max(0, 100 - v); });
      if ($('#cs-e', cs)) ['#cs-e', '#cs-w'].forEach((q) => ($(q, cs).onchange = () => marcarSel()));
      if ($('#cs-g', cs)) { $('#cs-g', cs).oninput = (e) => { b.g = Number(e.target.value); e.target.previousElementSibling.textContent = b.g; marcar(); refrescar(b.p); }; $('#cs-g', cs).onchange = () => marcarSel(); $('#cs-t', cs).onchange = (e) => { b.t = e.target.checked; marcar(); pintar(); }; }
      if ($('#cs-l', cs)) {
        $('.cd-mas', cs).ontoggle = (e) => { masAb = e.target.open; };
        $('#cs-l', cs).onchange = (e) => { if (e.target.value) b.l = e.target.value; else delete b.l; marcar(); pintar(); };
        $('#cs-ct', cs).oninput = (e) => { b.ct = e.target.value; marcar(); refrescar(b.p); }; $('#cs-cn', cs).oninput = (e) => { b.cn = e.target.value; marcar(); refrescar(b.p); };
        $('#cs-cq', cs).onclick = () => { delete b.ct; delete b.cn; marcar(); pintar(); };
      }
      $$('[data-cc]', cs).forEach((x) => (x.onclick = () => { b.c = Number(x.dataset.cc); marcar(); pintar(); }));
      if ($('#cs-listo', cs)) $('#cs-listo', cs).onclick = () => { sel = null; if (document.activeElement) document.activeElement.blur(); marcarSel(); };
      const pag = (dp) => { b.p = Math.max(0, Math.min(11, b.p + dp)); marcar(); pintar(); const e = $(`.cd-pag[data-p="${b.p}"]`); if (e) e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
      if ($('#cs-ant', cs)) { $('#cs-ant', cs).onclick = () => pag(-1); $('#cs-sig', cs).onclick = () => pag(1); $('#cs-no', cs).onclick = () => { b.no = true; sel = null; marcar(); pintar(); }; }
      $$('[data-mos]', cs).forEach((x) => (x.onclick = () => { const k = x.dataset.mos; delete d.bloques[k].no; sel = k; marcar(); pintar(); }));
    }
    const elegir = (k) => { if (sel !== k) { sel = k; marcarSel(); } };
    function agarrar(m) {
      const k = m.dataset.k;
      m.onfocus = () => elegir(k); m.onclick = () => elegir(k);
      m.onkeydown = (e) => { const b = d.bloques[k], [W, Hh] = H.medidas(d), s = e.shiftKey ? 20 : 4, mv = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]; if (!mv) return; e.preventDefault(); b.x = Math.max(0, Math.min(100 - b.w, b.x + (mv[0] / W) * 100)); b.y = Math.max(0, Math.min(Hh - 30, b.y + mv[1])); marcar(); refrescar(b.p); };
      m.onpointerdown = (e) => {
        // Con el dedo: primero se toca para elegir (así se puede desplazar la página) y después se arrastra
        if (e.button || (e.pointerType === 'touch' && sel !== k)) return; e.preventDefault(); m.focus({ preventScroll: true }); elegir(k);
        const b = d.bloques[k], [W, Hh] = H.medidas(d), ancho = e.target.classList.contains('cd-asa'), ini = { x: e.clientX, y: e.clientY, bx: b.x, by: b.y, bw: b.w, r: m.getBoundingClientRect() }; let movio = false, dest = b.p;
        const guias = B.filter((o) => o.k !== k && o.p === b.p), iman = (v, vs, t) => { const c = vs.find((q) => Math.abs(q - v) < t); return c === undefined ? v : c; };
        m.setPointerCapture(e.pointerId); m.classList.add('mueve');
        m.onpointermove = (ev) => { const dx = (ev.clientX - ini.x) / Z, dy = (ev.clientY - ini.y) / Z; if (!movio && Math.hypot(dx, dy) < 4) return; movio = true;
          if (ancho) { b.w = Math.max(15, Math.min(100 - b.x, iman(ini.bw + (dx / W) * 100, guias.map((o) => o.x + o.w - b.x), 1.2))); refrescar(b.p); return; }
          const pg = $$('.cd-pag').find((q) => { const r = q.getBoundingClientRect(); return ev.clientY >= r.top && ev.clientY <= r.bottom; }); dest = pg ? Number(pg.dataset.p) : dest; $$('.cd-pag').forEach((q) => q.classList.toggle('dest', q === pg && dest !== b.p));
          if (dest !== b.p) { m.style.transform = `translate(${ev.clientX - ini.x}px,${ev.clientY - ini.y}px)`; m.style.left = `${(ini.bx / 100) * W * Z}px`; m.style.top = `${ini.by * Z}px`; return; }
          m.style.transform = ''; b.x = Math.max(0, Math.min(100 - b.w, iman(ini.bx + (dx / W) * 100, [...guias.map((o) => o.x), (100 - b.w) / 2], 1))); b.y = Math.max(0, Math.min(Hh - 30, iman(ini.by + dy, guias.map((o) => o.y), 6))); refrescar(b.p); };
        const fin = (ev) => { m.onpointermove = m.onpointerup = m.onpointercancel = null; m.classList.remove('mueve'); m.style.transform = ''; if (!movio) return; marcar();
          if (dest !== b.p) { const r = $(`.cd-pag[data-p="${dest}"]`).getBoundingClientRect(), vac = $(`.cd-pag[data-p="${dest}"]`).classList.contains('vacia'); b.x = Math.max(0, Math.min(100 - b.w, ini.bx + ((ev.clientX - ini.x) / Z / W) * 100)); b.y = vac ? 34 : Math.max(0, Math.min(Hh - 30, (ini.r.top + ev.clientY - ini.y - r.top) / Z)); b.p = dest; pintar(); return; }
          b.x = Math.round(b.x * 100) / 100; b.y = Math.round(b.y); calcular(); marcarSel(); };
        m.onpointerup = fin; m.onpointercancel = fin;
      };
    }
    function pintarPanel() {
      ['acento', 'nombres', 'texto', 'papel', 'recuadro'].forEach((k) => ($(`[data-col=${k}]`).value = d[k] || d.texto)); $('#cd-letra').value = d.letra; $('#cd-op').value = d.opacidad; $('#cd-opv').textContent = d.opacidad ? `${d.opacidad} %` : 'sin recuadro';
      $('#cd-hoja').value = d.hoja; $('#cd-colu').value = String(d.columnas); $('#cd-tit').value = d.titulo; $('#cd-logo').value = d.logo; $('#cd-desc').checked = d.descripciones;
      const np = H.paginas(d); hf = Math.min(hf, np - 1); const hay = !!X.fondos[hf]; $('#cd-fondo').innerHTML = `${hay ? `<img src="${esc(X.fondos[hf].src)}" alt="Fondo actual">` : ''}<div>${np > 1 ? `<select id="cf-hoja" aria-label="Fondo de qué hoja">${Array.from({ length: np }, (_, i) => `<option value="${i}" ${i === hf ? 'selected' : ''}>Hoja ${i + 1}</option>`).join('')}</select>` : ''}<button class="btn ${hay ? 'sec' : ''} sm" id="cf-subir">${hay ? 'Cambiar imagen' : 'Cargar imagen de fondo'}</button>${hay ? '<button class="btn ghost sm" id="cf-quitar">Quitar</button>' : ''}<small>JPG, PNG o WEBP. Se ajusta sola al tamaño de la hoja.${hf ? ' Sin fondo propio usa el de la hoja 1.' : ''}</small></div>`;
      if ($('#cf-hoja')) $('#cf-hoja').onchange = (e) => { hf = Number(e.target.value); pintarPanel(); };
      $('#cd-fweb').checked = d.fondoweb !== false;
      $('#cf-subir').onclick = () => $('#cd-file').click();
      if ($('#cf-quitar')) $('#cf-quitar').onclick = () => { fondosNuevos[hf] = null; delete X.fondos[hf]; marcar(); pintarPanel(); pintar(); };
    }
    $('#cd-file').onchange = async (e) => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return; const u = URL.createObjectURL(f), im = await H.cargarImg(u); URL.revokeObjectURL(u);
      if (!im) return toast('No se pudo leer esa imagen. Probá con una JPG o PNG', true);
      const r = Math.min(1, 2400 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * r); cv.height = Math.round(im.height * r); const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(im, 0, 0, cv.width, cv.height);
      const primero = !Object.keys(X.fondos).length; fondosNuevos[hf] = cv.toDataURL('image/jpeg', 0.86); X.fondos[hf] = await H.cargarImg(fondosNuevos[hf]); if (primero && !d.opacidad) d.opacidad = 75; marcar(); pintarPanel(); pintar();
      if (Math.max(im.width, im.height) < 1100) toast('La imagen es chica: impresa se puede ver borrosa', true);
    };
    $$('[data-tema]').forEach((b) => (b.onclick = () => { Object.assign(d, TEMAS[b.dataset.tema], { nombres: '' }); marcar(); pintarPanel(); pintar(); }));
    $$('[data-col]').forEach((i) => (i.oninput = () => { d[i.dataset.col] = i.value; marcar(); for (let p = 0; p < H.paginas(d); p++) lienzo(p); }));
    $('#cd-op').oninput = () => { d.opacidad = Number($('#cd-op').value); $('#cd-opv').textContent = d.opacidad ? `${d.opacidad} %` : 'sin recuadro'; marcar(); for (let p = 0; p < H.paginas(d); p++) lienzo(p); };
    const auto = () => { d.bloques = H.acomodar(X.ctx, datos, d, X.logo); sel = null; marcar(); pintar(); };
    $('#cd-fweb').onchange = (e) => { d.fondoweb = e.target.checked; marcar(); };
    $('#cd-letra').onchange = () => { d.letra = $('#cd-letra').value; marcar(); pintar(); };
    $('#cd-hoja').onchange = () => { d.hoja = $('#cd-hoja').value; auto(); }; $('#cd-colu').onchange = () => { d.columnas = Number($('#cd-colu').value); auto(); };
    $('#cd-auto').onclick = () => { if (!cambios || confirm('Se vuelven a ubicar todas las secciones. ¿Seguir?')) auto(); };
    $('#cd-desc').onchange = () => { d.descripciones = $('#cd-desc').checked; marcar(); pintar(); }; $('#cd-tit').oninput = () => { d.titulo = $('#cd-tit').value; marcar(); pintar(); };
    $('#cd-logo').onchange = async () => { d.logo = $('#cd-logo').value; X.logo = await H.cargarImg(H.logoDe(d, datos)); marcar(); pintar(); };
    if ($('#cd-suc')) $('#cd-suc').onchange = async () => { try { P.suc = Number($('#cd-suc').value); localStorage.setItem('pos_suc', P.suc); datos = await api(`/api/pos/cartas/${id}/hoja?suc=${P.suc}`); X.logo = await H.cargarImg(H.logoDe(d, datos)); const f = datos.secciones.filter((s) => s.items.length && !d.bloques[s.nombre]).map((s) => s.nombre); if (f.length) d.bloques = H.acomodar(X.ctx, datos, d, X.logo, f); pintar(); } catch (e) { toast(e.message, true); } };
    const con = (b, f) => (b.onclick = async () => { b.disabled = true; try { await f(); } catch (e) { toast(e.message, true); } b.disabled = false; });
    const guardar = async () => { const r = await api(`/api/pos/cartas/${id}/diseno`, { method: 'PUT', body: { diseno: d, fondos: fondosNuevos } }); fondosNuevos = {}; cambios = false; datos.fondos = r.fondos; $('#cd-est').textContent = 'Guardado ✓'; };
    con($('#cd-ok'), async () => { await guardar(); toast('Diseño guardado'); });
    con($('#cd-pdf'), async () => { H.bajar(await H.pdf(datos, X), `${H.archivo(`${d.titulo || datos.nombre} ${datos.local}`)}.pdf`); toast('PDF descargado'); });
    con($('#cd-qr'), async () => { if (cambios) await guardar(); await window.POS.qrCarta(id); });
    $('#cd-volver').onclick = () => { if (cambios && !confirm('Hay cambios sin guardar. ¿Salir igual?')) return; cambios = false; soltar(); volver(); };
    let tm = 0, an = window.innerWidth; const alCambiar = () => { if (window.innerWidth === an) return; an = window.innerWidth; clearTimeout(tm); tm = setTimeout(() => { if ($('#cd-hojas')) pintar(); }, 200); }; window.addEventListener('resize', alCambiar);
    pintarPanel(); pintar(); if (nueva) $('#cd-est').textContent = 'Acomodada sola, sin guardar';
  }
  window.CartaDiseno = { abrir };
})();
