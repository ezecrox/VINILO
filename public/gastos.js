/* VINILO APP — Gastos: eventuales y comprobantes de proveedores (con stock y costos), cuentas corrientes y pagos.
   Pensado primero para el celular: botones grandes, hojas que suben desde abajo y siempre un resumen antes de confirmar. */
(() => {
  'use strict';
  let C = null, O = null, CAT = null, main = null, tab = 'cargar', sub = 'deuda';
  const $ = (q, r) => C.$(q, r), $$ = (q, r) => C.$$(q, r), esc = (v) => C.esc(v == null ? '' : v), toast = (m, e) => C.toast(m, e), api = (...a) => C.api(...a);
  const plata = (n) => (Number(n) < 0 ? '−' : '') + '$ ' + Math.abs(Number(n || 0)).toLocaleString('es-AR', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const nro = (n) => Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 3 });
  const dia = (f) => (f ? f.split('-').reverse().join('/') : '');
  const diaCorto = (f) => (f ? f.slice(8) + '/' + f.slice(5, 7) : '');
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // "12.500,50", "12500,5", "12.500" o "12500.5" → número
  const leerNum = (t) => { let s = String(t == null ? '' : t).replace(/[^\d.,-]/g, ''); if (!s) return null; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); const n = Number(s); return Number.isFinite(n) ? n : null; };
  const verNum = (n) => (n == null || n === '' ? '' : Number(n).toLocaleString('es-AR', { maximumFractionDigits: 3 }));
  const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
  const TIPOS = { FACTURA: 'Factura', REMITO: 'Remito', TICKET: 'Ticket', NC: 'Nota de crédito', NINGUNO: 'Nada' };
  const UN = { UN: 'unidades', KG: 'kg', LT: 'litros' };
  const LS = { suc: 'vinilo_gastos_local', form: 'vinilo_gastos_form' };
  const guardarLS = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch (_) { return false; } };
  const leerLS = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };

  // ---------- Hojas (en el celular suben desde abajo; en la compu son una ventana) ----------
  function hoja({ titulo, cuerpo = '', pie = '', alta = false, alCerrar }) {
    const el = document.createElement('div'); el.className = 'gs-fondo';
    el.innerHTML = `<div class="gs-hoja ${alta ? 'alta' : ''}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><div class="gs-hoja-cab"><h2>${esc(titulo)}</h2><button type="button" class="gs-x" aria-label="Cerrar">✕</button></div><div class="gs-hoja-cuerpo">${cuerpo}</div>${pie ? `<div class="gs-hoja-pie">${pie}</div>` : ''}</div>`;
    document.body.appendChild(el); document.body.classList.add('gs-sin-scroll');
    el.cerrar = () => { if (!el.isConnected) return; el.remove(); if (!document.querySelector('.gs-fondo')) document.body.classList.remove('gs-sin-scroll'); if (alCerrar) alCerrar(); };
    el.addEventListener('mousedown', (e) => { if (e.target === el) el.cerrar(); });
    $('.gs-x', el).onclick = el.cerrar;
    return el;
  }
  const cerrarHojas = () => { document.querySelectorAll('.gs-fondo').forEach((x) => x.remove()); document.body.classList.remove('gs-sin-scroll'); };
  // Buscador con lista grande para tocar. opciones: [{id, nombre, sub, grupo}]
  function elegir({ titulo, opciones, placeholder = 'Buscar…', arriba = '', crear, vacio }) {
    return new Promise((ok) => {
      let listo = false; const fin = (v) => { if (listo) return; listo = true; h.cerrar(); ok(v); };
      const h = hoja({ titulo, alta: true, cuerpo: `${arriba}<input type="search" class="gs-in gs-busca" placeholder="${esc(placeholder)}" autocomplete="off"><div class="gs-lista"></div>`, alCerrar: () => { if (!listo) { listo = true; ok(undefined); } } });
      const inp = $('.gs-busca', h), L = $('.gs-lista', h);
      const pintar = () => {
        const q = norm(inp.value).split(/\s+/).filter(Boolean); let xs = opciones.filter((o) => { const t = norm(o.nombre + ' ' + (o.busca || '')); return q.every((w) => t.includes(w)); });
        if (q.length) { const q0 = q.join(' '); xs = xs.slice().sort((a, b) => (norm(b.nombre).startsWith(q0) ? 1 : 0) - (norm(a.nombre).startsWith(q0) ? 1 : 0)); }
        let g = null; const txt = inp.value.trim();
        L.innerHTML = (vacio ? `<button type="button" class="gs-op suave" data-v="">${esc(vacio)}</button>` : '')
          + xs.slice(0, 120).map((o) => `${!q.length && o.grupo && o.grupo !== g ? `<div class="gs-grupo">${esc((g = o.grupo))}</div>` : ''}<button type="button" class="gs-op" data-v="${esc(o.id)}"><span>${esc(o.nombre)}</span>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`).join('')
          + (crear && txt && !xs.some((o) => norm(o.nombre) === norm(txt)) ? `<button type="button" class="gs-op crear" data-crear>➕ ${esc(crear)} «${esc(txt)}»</button>` : crear && !txt ? `<p class="gs-ayuda">¿No está? Escribí el nombre y lo creás.</p>` : '')
          + (!xs.length && !crear ? '<p class="gs-ayuda">No hay nada con ese nombre.</p>' : '');
        $$('.gs-op', L).forEach((b) => (b.onclick = () => (b.dataset.crear !== undefined ? fin({ crear: txt }) : fin(b.dataset.v === '' ? null : opciones.find((o) => String(o.id) === b.dataset.v)))));
      };
      inp.oninput = pintar; pintar(); if (window.matchMedia('(min-width: 761px)').matches) setTimeout(() => inp.focus(), 40);
    });
  }
  const confirmar = (titulo, html, boton, peligro) => new Promise((ok) => { let r = false; const h = hoja({ titulo, cuerpo: html, pie: `<button type="button" class="btn sec" data-n>Volver</button><button type="button" class="btn ${peligro ? 'danger' : ''}" data-s>${esc(boton)}</button>`, alCerrar: () => ok(r) }); $('[data-n]', h).onclick = h.cerrar; $('[data-s]', h).onclick = () => { r = true; h.cerrar(); }; });
  const avisosHtml = (A) => (A || []).slice().sort((a, b) => (b.nivel === 'alto') - (a.nivel === 'alto')).map((a) => `<div class="gs-aviso ${a.nivel === 'alto' ? 'alto' : ''}">${a.nivel === 'alto' ? '🔴' : '⚠️'} <span>${esc(a.texto)}</span></div>`).join('');
  const seg = (nombre, ops, val) => `<div class="gs-seg" data-seg="${nombre}">${ops.map(([k, l]) => `<button type="button" class="${String(val) === String(k) ? 'on' : ''}" data-k="${esc(k)}">${l}</button>`).join('')}</div>`;
  const verFoto = async (src) => { try { const s = src.startsWith('data:') ? src : (await api(src)).imagen; const h = hoja({ titulo: 'Foto del comprobante', alta: true, cuerpo: `<img class="gs-foto-big" src="${s}" alt="Comprobante"><p class="gs-ayuda">Tocá la foto para agrandarla.</p>` }); $('.gs-foto-big', h).onclick = (e) => e.target.classList.toggle('zoom'); } catch (e) { toast(e.message, true); } };
  const cargando = (t = 'Cargando…') => `<div class="gs-carga"><i></i><b>${esc(t)}</b></div>`;
  const nombreLocal = (id) => ((O.locales.find((l) => l.id === Number(id)) || {}).nombre || '');

  // ---------- Marco ----------
  async function opciones(suc) {
    O = await api('/api/gastos/opciones' + (suc ? `?sucursal=${suc}` : '')); guardarLS(LS.suc, O.sucursal); return O;
  }
  const catalogo = async (forzar) => { if (!CAT || forzar) { CAT = await api('/api/gastos/catalogo'); CAT.mapa = new Map(CAT.map((p) => [p.id, p])); } return CAT; };
  async function vista(m) {
    main = m; tab = new URLSearchParams(location.hash.split('?')[1] || '').get('tab') || 'cargar'; if (tab === 'cc') tab = 'proveedores'; if (tab === 'nuevo') tab = 'cargar'; if (tab === 'cargados') tab = 'gastos'; cerrarHojas();
    main.innerHTML = cargando();
    try { await opciones(leerLS(LS.suc)); } catch (e) { main.innerHTML = `<div class="card"><p>⚠️ ${esc(e.message)}</p></div>`; return; }
    marco(); await mostrar();
  }
  let nBorr = 0;
  function marco() {
    main.innerHTML = `<div class="gs"><div class="gs-cab"><h1>Gastos</h1><div class="gs-locales">${O.locales.length > 1 ? O.locales.map((l) => `<button type="button" class="${l.id === O.sucursal ? 'on' : ''}" data-l="${l.id}">${esc(l.nombre.replace(/^vinilo /i, ''))}</button>`).join('') : `<span class="muted">${esc(O.locales[0].nombre)}</span>`}</div></div>
      <nav class="gs-nav" id="gs-nav"></nav><div id="gs-cuerpo"></div></div>`;
    $$('[data-l]').forEach((b) => (b.onclick = async () => { try { await opciones(b.dataset.l); marco(); await mostrar(); } catch (e) { toast(e.message, true); } }));
    nav(); contar();
  }
  function nav() {
    const T = O.completo ? [['cargar', '📷', 'Cargar'], ['borradores', '📥', 'Borradores'], ['gastos', '🧾', 'Gastos'], ['proveedores', '🚚', 'Proveedores'], ['resumen', '📊', 'Resumen']] : [['cargar', '📷', 'Subir foto'], ['borradores', '📥', 'Mis fotos']];
    const n = $('#gs-nav'); if (!n) return;
    n.innerHTML = T.map(([k, i, l]) => `<button type="button" class="${tab === k ? 'on' : ''}" data-t="${k}"><i>${i}</i><span>${l}</span>${k === 'borradores' && nBorr ? `<em>${nBorr}</em>` : ''}</button>`).join('');
    $$('[data-t]', n).forEach((b) => (b.onclick = () => { tab = b.dataset.t; mostrar(); }));
  }
  async function contar() { try { const r = O.completo ? await api('/api/gastos/pendientes') : { borradores: (await api('/api/gastos?estado=BORRADOR&limite=300')).length }; nBorr = r.borradores; nav(); } catch (_) { /* sin aviso */ } if (C.actualizarPill) C.actualizarPill(); }
  const cuerpo = () => $('#gs-cuerpo');
  async function mostrar() { nav(); const n = $('#gs-nav'); if (n) n.hidden = false; try { await ({ cargar: vInicio, borradores: vBorradores, gastos: vGastos, proveedores: vProveedores, resumen: vResumen }[tab] || vInicio)(); } catch (e) { if (cuerpo()) cuerpo().innerHTML = `<div class="card"><p>⚠️ ${esc(e.message)}</p></div>`; } }

  // ---------- Inicio: cargar ----------
  const enCurso = () => { try { const x = JSON.parse(leerLS(LS.form) || 'null'); return x && x.F && Date.now() - x.t < 7 * 86400000 ? x : null; } catch (_) { return null; } };
  function vInicio() {
    const ec = O.completo ? enCurso() : null;
    cuerpo().innerHTML = O.completo ? `
      ${ec ? `<div class="gs-curso"><div><b>Tenés un gasto a medio cargar</b><small>${esc([ec.F.proveedor_nombre, ec.F.monto ? plata(ec.F.monto) : null, nombreLocal(ec.F.sucursal_id)].filter(Boolean).join(' · ') || 'Sin datos todavía')}</small></div><button type="button" class="btn sm" id="gs-seguir">Seguir</button><button type="button" class="gs-x" id="gs-tirar" aria-label="Descartar">✕</button></div>` : ''}
      <label class="gs-foto-btn"><i>📷</i><div><b>Sacar foto al comprobante</b><small>${O.ia ? 'La IA lee todo: proveedor, total, productos, cantidades y costos. Vos revisás y confirmás.' : 'La app lee los datos del ticket. Vos revisás y confirmás.'}</small></div><input type="file" accept="image/*" capture="environment" id="gs-cam" hidden></label>
      <div class="gs-dos">
        <label class="gs-op2"><i>🏞️</i><b>Elegir de la galería</b><input type="file" accept="image/*" id="gs-gal" hidden></label>
        <button type="button" class="gs-op2" id="gs-pago"><i>💵</i><b>Registrar un pago</b></button>
      </div>
      <h3 class="gs-tit">Cargar a mano</h3>
      <div class="gs-dos">
        <button type="button" class="gs-op2 alto" data-nuevo="EVENTUAL"><i>🛒</i><b>Gasto eventual</b><small>Ya lo compré y lo pagué</small></button>
        <button type="button" class="gs-op2 alto" data-nuevo="PROVEEDOR"><i>🚚</i><b>De un proveedor</b><small>Factura, remito o nada. Pagado o a cuenta corriente</small></button>
      </div>
      <h3 class="gs-tit">¿Sin tiempo ahora?</h3>
      ${rapidoHtml('Guardar solo la foto', 'Queda como borrador para completar después.')}
      <p class="gs-ayuda centro"><a class="gs-link" href="#/manuales?m=gastos&video=1">▶ Ver cómo se usa</a> · <a class="gs-link" href="/manuales/manual-gastos.pdf" target="_blank" rel="noopener">📖 Manual</a></p>`
      : `<p class="gs-ayuda">Sacale una foto al ticket o a la factura. La administración la completa y la carga.</p>${rapidoHtml('Sacar foto del ticket', 'Entero, derecho y con buena luz.', true)}`;
    if (O.completo) {
      const abrir = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) desdeFoto(f); };
      $('#gs-cam').onchange = abrir; $('#gs-gal').onchange = abrir; $('#gs-pago').onclick = () => pagar();
      $$('[data-nuevo]').forEach((b) => (b.onclick = () => formulario({ F: nuevoF({ clase: b.dataset.nuevo }) })));
      if (ec) { $('#gs-seguir').onclick = async () => { if (ec.F.sucursal_id !== O.sucursal) { await opciones(ec.F.sucursal_id); marco(); } formulario({ F: ec.F, foto: ec.foto, borr: ec.borr }); }; $('#gs-tirar').onclick = async () => { if (await confirmar('¿Descartar lo que estabas cargando?', '<p>Se pierde lo que habías completado.</p>', 'Descartar', true)) { guardarLS(LS.form, null); vInicio(); } }; }
    }
    const subir = async (fs) => {
      fs = [...fs]; if (!fs.length) return; const R = $('#gs-rap-r'), nota = $('#gs-nota').value.trim(); let ok = 0;
      for (const [i, f] of fs.entries()) { R.innerHTML = cargando(fs.length > 1 ? `Guardando foto ${i + 1} de ${fs.length}…` : 'Guardando la foto…');
        try { const p = await C.prepararFoto(f, { ocr: false }); await api('/api/gastos/borradores', { method: 'POST', body: { sucursal_id: O.sucursal, imagen: p.imagen, miniatura: p.mini, nota } }); ok++; } catch (e) { toast(e.message, true); } }
      R.innerHTML = ok ? `<div class="gs-ok">✅ ${ok === 1 ? 'Foto guardada' : `${ok} fotos guardadas`} en borradores de ${esc(nombreLocal(O.sucursal))}.</div>` : ''; if (ok) $('#gs-nota').value = ''; contar();
    };
    for (const id of ['#gs-rcam', '#gs-rgal']) $(id).onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; subir(fs); };
  }
  const rapidoHtml = (t, s, grande) => `<div class="gs-rapido"><input class="gs-in" id="gs-nota" maxlength="200" placeholder="Nota (opcional): pagado con caja, falta pagar…">
      <label class="${grande ? 'gs-foto-btn' : 'gs-op2 fila'}"><i>📥</i><div><b>${t}</b><small>${s}</small></div><input type="file" accept="image/*" capture="environment" id="gs-rcam" hidden></label>
      <label class="gs-op2 fila"><i>🏞️</i><div><b>Varias fotos de la galería</b></div><input type="file" accept="image/*" multiple id="gs-rgal" hidden></label><div id="gs-rap-r"></div></div>`;

  const nuevoF = (x = {}) => ({ clave: uid(), sucursal_id: O.sucursal, clase: 'EVENTUAL', comprobante_tipo: 'NINGUNO', proveedor_id: null, proveedor_nuevo: null, proveedor_nombre: null, cuit: null, numero: '', fecha: O.hoy, monto: null, categoria_id: null,
    pagado: true, medio_id: (O.medios.find((m) => m.tipo === 'EFECTIVO') || O.medios[0] || {}).id || null, vence: null, descripcion: '', almacen_id: O.almacen_id, costo_iva: 'IGUAL', items_netos: false, sale_caja: false, items: [], ...x });

  // ---------- Desde una foto ----------
  async function desdeFoto(file, borr) {
    $('#gs-nav').hidden = true; cuerpo().innerHTML = `<div class="card">${cargando('Leyendo el comprobante…')}<p class="gs-ayuda centro" id="gs-lee">${O.ia ? 'La IA está leyendo los renglones. Puede tardar hasta un minuto si es largo.' : 'Un momento…'}</p></div>`; window.scrollTo(0, 0);
    let foto = null, r = null;
    try {
      const ph = await C.prepararFoto(file, { ocr: !O.ia }); foto = { imagen: ph.imagen, mini: ph.mini, guardada: !!borr }; let texto = null;
      if (!O.ia) { try { texto = await C.leerTexto(ph.ocr, (m) => { const e = $('#gs-lee'); if (e && m.status === 'recognizing text') e.textContent = `Leyendo… ${Math.round((m.progress || 0) * 100)}%`; }); } catch (e) { toast(e.message, true); } }
      r = await api('/api/gastos/leer', { method: 'POST', body: { imagen: O.ia ? ph.imagen : null, qr: ph.qr, texto } }); await catalogo();
    } catch (e) { toast(e.message, true); }
    const F = nuevoF({ clase: 'EVENTUAL' });
    if (r) {
      const d = r.datos, p = O.proveedores.find((x) => x.id === d.proveedor_id), u = (p && p.ult) || {};
      const deProv = !!p || ['FACTURA', 'REMITO', 'NC'].includes(d.comprobante_tipo) || d.a_cuenta;
      Object.assign(F, { clase: deProv ? 'PROVEEDOR' : 'EVENTUAL', proveedor_id: p ? p.id : null, proveedor_nombre: p ? p.nombre : d.proveedor_texto, proveedor_nuevo: !p && deProv && d.proveedor_texto ? { nombre: d.proveedor_texto, cuit: d.cuit } : null, cuit: d.cuit,
        comprobante_tipo: d.comprobante_tipo || 'NINGUNO', numero: d.numero || '', fecha: d.fecha || O.hoy, monto: d.monto, categoria_id: u.categoria_id || d.categoria_id, pagado: d.a_cuenta ? false : u.pagado != null ? u.pagado : true,
        medio_id: d.medio_id || u.medio_id || F.medio_id, vence: d.vence, descripcion: d.descripcion || (!deProv && d.proveedor_texto) || '', costo_iva: d.costo_iva, items_netos: d.items_netos, items: r.items.map((i) => ({ ...i, stock: true, costo: true, costo_unit: null })) });
    }
    formulario({ F, foto, borr, lectura: r });
  }

  // ---------- Formulario ----------
  const provDe = (F) => (F.proveedor_id ? O.proveedores.find((p) => p.id === F.proveedor_id) : null);
  const realDe = (it) => Math.round((Number(it.cantidad_comp) || 0) * (Number(it.factor) || 1) * 1000) / 1000;
  const netoDe = (F, it) => { if (it.importe == null) return null; const k = 1 + (it.iva_pct == null ? 21 : Number(it.iva_pct)) / 100; return F.costo_iva === 'SACAR' ? it.importe / k : F.costo_iva === 'SUMAR' ? it.importe * k : it.importe; };
  const costoDe = (F, it) => { if (it.costo_unit > 0) return Number(it.costo_unit); const n = netoDe(F, it), r = realDe(it); return n > 0 && r > 0 ? Math.round((n / r) * 100) / 100 : null; };
  const prodDe = (it) => (it.accion === 'ASIGNAR' && CAT ? CAT.mapa.get(it.producto_id) : it.accion === 'CREAR' ? it.nuevo : null);

  function formulario({ F, foto = null, borr = null, lectura = null }) {
    if (CAT) armar(); else { cuerpo().innerHTML = cargando(); catalogo().then(armar).catch((e) => { toast(e.message, true); mostrar(); }); }
    let tg; const recordar = () => { clearTimeout(tg); tg = setTimeout(() => { const f = foto ? { imagen: foto.guardada ? null : foto.imagen, mini: foto.mini, guardada: foto.guardada } : null; const b = borr ? { id: borr.id, nota: borr.nota, creado_por: borr.creado_por, con_foto: borr.con_foto } : null;
      if (!guardarLS(LS.form, JSON.stringify({ t: Date.now(), F, foto: f, borr: b }))) guardarLS(LS.form, JSON.stringify({ t: Date.now(), F, foto: null, borr: b })); }, 400); };
    const olvidar = () => { clearTimeout(tg); guardarLS(LS.form, null); };
    function armar() { $('#gs-nav').hidden = true; pintar(); window.scrollTo(0, 0); }
    function pintar() {
      const y = window.scrollY, P = provDe(F), prov = F.clase === 'PROVEEDOR', nc = F.comprobante_tipo === 'NC', cat = O.categorias.find((c) => c.id === F.categoria_id), medio = O.medios.find((m) => m.id === F.medio_id), pend = F.items.filter((i) => i.accion === 'PENDIENTE').length;
      const src = foto ? foto.mini || foto.imagen : null;
      cuerpo().innerHTML = `<div class="gs-form">
        <div class="gs-volver"><button type="button" class="gs-atras" id="f-volver">‹ Volver</button><b>${borr ? 'Completar borrador' : 'Nuevo gasto'}</b>${O.locales.length > 1 ? `<div class="gs-locales">${O.locales.map((l) => `<button type="button" class="${l.id === F.sucursal_id ? 'on' : ''}" data-fl="${l.id}">${esc(l.nombre.replace(/^vinilo /i, ''))}</button>`).join('')}</div>` : ''}</div>
        ${lectura && lectura.fuente.length ? `<div class="gs-ok">${lectura.fuente.includes('IA') ? '🤖 Lo leyó la IA' : lectura.fuente.includes('QR') ? '✅ Leído del QR de ARCA' : '✅ Leído del ticket'}${lectura.confianza ? ` · confianza ${esc(lectura.confianza)}` : ''}. Revisá los datos: todavía no se cargó nada.</div>` : ''}
        ${lectura ? avisosHtml(lectura.avisos.map((texto) => ({ texto }))) + (lectura.notas ? `<div class="gs-aviso">📝 <span>${esc(lectura.notas)}</span></div>` : '') : ''}
        ${borr && borr.nota ? `<div class="gs-aviso">📝 <span>${esc(borr.creado_por || '')}: “${esc(borr.nota)}”</span></div>` : ''}
        <section class="gs-sec">
          <div class="gs-foto-fila">${src || (borr && borr.con_foto) ? `<button type="button" class="gs-mini" id="f-foto">${src ? `<img src="${src}" alt="">` : '🖼'}<span>Ver</span></button>` : `<label class="gs-mini vacia">📷<span>Foto</span><input type="file" accept="image/*" id="f-cam" hidden></label>`}
            <div class="gs-total"><label for="f-monto">Total</label><div><i>$</i><input id="f-monto" inputmode="decimal" autocomplete="off" placeholder="0" value="${verNum(F.monto)}"></div></div></div>
          ${seg('clase', [['EVENTUAL', '🛒 Gasto eventual'], ['PROVEEDOR', '🚚 De un proveedor']], F.clase)}
        </section>
        <section class="gs-sec">
          <button type="button" class="gs-fila" id="f-prov"><small>Proveedor${prov ? '' : ' (opcional)'}</small><b class="${F.proveedor_id || F.proveedor_nuevo ? '' : 'falta'}">${P ? esc(P.nombre) : F.proveedor_nuevo ? `${esc(F.proveedor_nuevo.nombre)} <em class="gs-nuevo">nuevo</em>` : prov ? 'Elegí el proveedor' : 'Sin proveedor'}</b></button>
          ${prov ? `<div class="gs-campo"><small>Comprobante</small>${seg('tipo', Object.entries(TIPOS), F.comprobante_tipo).replace('gs-seg', 'gs-seg chips')}</div>` : ''}
          <div class="gs-par"><label class="gs-campo"><small>Fecha</small><input class="gs-in" type="date" id="f-fecha" max="${O.hoy}" value="${esc(F.fecha)}"></label>
            <label class="gs-campo"><small>N.º de comprobante</small><input class="gs-in" id="f-nro" maxlength="45" inputmode="text" autocomplete="off" placeholder="Opcional" value="${esc(F.numero)}"></label></div>
          <button type="button" class="gs-fila" id="f-cat"><small>Categoría</small><b class="${cat ? '' : 'falta'}">${cat ? esc(cat.nombre) : 'Elegí la categoría'}</b></button>
          <label class="gs-campo"><small>Descripción</small><input class="gs-in" id="f-desc" maxlength="200" autocomplete="off" placeholder="Qué se compró" value="${esc(F.descripcion)}"></label>
        </section>
        <section class="gs-sec">
          ${nc ? '<p class="gs-ayuda">La nota de crédito baja lo que le debés al proveedor.</p>' : `${prov ? seg('pagado', [['1', '✅ Ya está pago'], ['0', '📒 A cuenta corriente']], F.pagado ? '1' : '0') : ''}
          ${F.pagado || !prov ? `<div class="gs-campo"><small>Pagado con</small>${seg('medio', O.medios.map((m) => [m.id, esc(m.nombre)]), F.medio_id).replace('gs-seg', 'gs-seg chips')}</div>
            ${O.caja && medio && medio.tipo === 'EFECTIVO' ? `<label class="gs-check"><input type="checkbox" id="f-caja" ${F.sale_caja ? 'checked' : ''}><span>Sale de la caja abierta (${esc(O.caja.nombre)})</span></label>` : ''}`
            : `<label class="gs-campo"><small>Vence (opcional)</small><input class="gs-in" type="date" id="f-vence" min="${esc(F.fecha)}" value="${esc(F.vence || '')}"></label>`}`}
        </section>
        ${nc ? '' : `<section class="gs-sec">
          <div class="gs-sec-cab"><h3>Mercadería</h3><small class="${pend ? 'rojo' : 'muted'}">${F.items.length ? (pend ? `Falta decir qué es ${pend === 1 ? '1 renglón' : `${pend} renglones`}` : `${F.items.length} renglón${F.items.length > 1 ? 'es' : ''}`) : 'Opcional: para sumar stock y actualizar costos'}</small></div>
          <div class="gs-items">${F.items.map(tarjeta).join('')}</div>
          <button type="button" class="gs-agregar" id="f-mas">➕ Agregar producto o ingrediente</button>
          ${pend > 1 ? '<button type="button" class="gs-link" id="f-nada">Marcar los que faltan como “No va al stock”</button>' : ''}
          ${F.items.some((i) => i.accion === 'ASIGNAR' || i.accion === 'CREAR') ? `<div class="gs-par"><label class="gs-campo"><small>Entra a</small><select class="gs-in" id="f-alm">${O.almacenes.map((a) => `<option value="${a.id}" ${a.id === F.almacen_id ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select></label>
            <label class="gs-campo"><small>Costos</small><select class="gs-in" id="f-iva">${[['IGUAL', 'Como figuran'], ['SACAR', 'Sacarles el IVA'], ['SUMAR', 'Sumarles el IVA']].map(([k, l]) => `<option value="${k}" ${k === F.costo_iva ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>` : ''}
        </section>`}
        <div class="gs-pie"><button type="button" class="btn sec" id="f-borr">💾<span> Borrador</span></button><button type="button" class="btn" id="f-ok">Revisar y confirmar</button></div>
      </div>`;
      window.scrollTo(0, y); enlazar();
    }
    function tarjeta(it, i) {
      const p = prodDe(it), r = realDe(it), c = costoDe(F, it), u = p ? p.unidad : 'UN', antes = p && it.accion === 'ASIGNAR' ? p.costo : null, pct = antes > 0 && c ? Math.round((c / antes - 1) * 100) : null;
      const est = it.accion === 'PENDIENTE' ? 'pend' : it.accion === 'NADA' ? 'nada' : 'ok';
      const cand = it.accion === 'PENDIENTE' ? (it.candidatos || []).map((id) => CAT.mapa.get(id)).filter(Boolean).slice(0, 3) : [];
      return `<div class="gs-item ${est}"><button type="button" class="gs-item-t" data-ed="${i}"><span class="gs-item-d">${esc(it.detalle || (p && p.nombre) || 'Renglón')}</span><b>${it.importe == null ? '' : plata(it.importe)}</b>
        ${p ? `<span class="gs-item-p">${it.accion === 'CREAR' ? '🆕 Crear: ' : '→ '}${esc(p.nombre)}${it.de === 'aprendido' ? ' <em>ya conocido</em>' : ''}</span><span class="gs-item-n">${it.stock === false ? 'No suma stock' : `+${nro(r)} ${u}`}${c && it.costo !== false ? ` · ${plata(c)} por ${u}${pct ? ` <em class="${pct > 0 ? 'rojo' : 'verde'}">${pct > 0 ? '▲' : '▼'}${Math.abs(pct)}%</em>` : ''}` : ''}</span>`
          : it.accion === 'NADA' ? '<span class="gs-item-n">No va al stock</span>' : '<span class="gs-item-p rojo">¿Qué producto es?</span>'}</button>
        ${it.accion === 'PENDIENTE' ? `<div class="gs-cands">${cand.map((x) => `<button type="button" data-as="${i}" data-id="${x.id}">${esc(x.nombre)}</button>`).join('')}${it.nuevo && O.puede.productos ? `<button type="button" data-cr="${i}">🆕 Crear «${esc(it.nuevo.nombre)}»</button>` : ''}<button type="button" class="s" data-ed="${i}">🔎 Buscar otro</button><button type="button" class="s" data-no="${i}">No va al stock</button></div>` : ''}</div>`;
    }
    const cambiarProv = (p) => { F.proveedor_id = p.id; F.proveedor_nuevo = null; F.proveedor_nombre = p.nombre; const u = p.ult; if (u) { if (!F.categoria_id) F.categoria_id = u.categoria_id; if (F.clase === 'PROVEEDOR' && u.pagado === false) F.pagado = false; } };
    async function elegirProv() {
      const r = await elegir({ titulo: 'Proveedor', opciones: O.proveedores.map((p) => ({ id: p.id, nombre: p.nombre, sub: p.cuit ? 'CUIT ' + p.cuit : '', busca: p.cuit || '' })), crear: 'Crear proveedor', vacio: F.clase === 'EVENTUAL' ? 'Sin proveedor' : null, placeholder: 'Buscar por nombre o CUIT…' });
      if (r === undefined) return; if (r === null) { F.proveedor_id = null; F.proveedor_nuevo = null; F.proveedor_nombre = null; } else if (r.crear) { F.proveedor_id = null; F.proveedor_nuevo = { nombre: r.crear, cuit: F.cuit }; F.proveedor_nombre = r.crear; } else cambiarProv(O.proveedores.find((p) => p.id === r.id));
      pintar(); recordar();
    }
    async function elegirCat() {
      const G = { 'GOODS-PURCHASES': '1Mercadería y compras', 'OPERATIONAL-EXPENSES': '2Gastos operativos', 'ADMINISTRATIVE-EXPENSES': '3Gastos administrativos' };
      const r = await elegir({ titulo: 'Categoría', crear: 'Crear categoría', opciones: O.categorias.map((c) => ({ id: c.id, nombre: c.nombre, g: G[c.financiera] || '4Otras' })).sort((a, b) => a.g.localeCompare(b.g) || a.nombre.localeCompare(b.nombre, 'es')).map((c) => ({ ...c, grupo: c.g.slice(1) })) });
      if (!r) return;
      if (r.crear) { try { const x = await nuevaCategoria(r.crear); if (!x) return; F.categoria_id = x.id; } catch (e) { toast(e.message, true); return; } } else F.categoria_id = r.id;
      pintar(); recordar();
    }
    function enlazar() {
      const txt = (id, k, f = (v) => v) => { const e = $(id); if (e) e.oninput = () => { F[k] = f(e.value); recordar(); }; };
      $('#f-volver').onclick = async () => { const algo = F.monto || F.items.length || foto; if (!algo) olvidar(); tab = borr ? 'borradores' : 'cargar'; await mostrar(); };
      const mo = $('#f-monto'); mo.oninput = () => { F.monto = leerNum(mo.value); recordar(); }; mo.onblur = () => { mo.value = verNum(F.monto); };
      txt('#f-nro', 'numero'); txt('#f-desc', 'descripcion'); $('#f-fecha').onchange = (e) => { F.fecha = e.target.value; recordar(); }; if ($('#f-vence')) $('#f-vence').onchange = (e) => { F.vence = e.target.value || null; recordar(); };
      if ($('#f-caja')) $('#f-caja').onchange = (e) => { F.sale_caja = e.target.checked; recordar(); };
      if ($('#f-alm')) $('#f-alm').onchange = (e) => { F.almacen_id = Number(e.target.value); recordar(); };
      if ($('#f-iva')) $('#f-iva').onchange = (e) => { F.costo_iva = e.target.value; pintar(); recordar(); };
      if ($('#f-foto')) $('#f-foto').onclick = () => verFoto(foto && foto.imagen ? foto.imagen : `/api/gastos/${borr.id}/foto`);
      if ($('#f-cam')) $('#f-cam').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const p = await C.prepararFoto(f, { ocr: false }); foto = { imagen: p.imagen, mini: p.mini }; pintar(); recordar(); } catch (err) { toast(err.message, true); } };
      $$('[data-seg]', cuerpo()).forEach((s) => $$('button', s).forEach((b) => (b.onclick = () => { const k = b.dataset.k;
        if (s.dataset.seg === 'clase') { F.clase = k; if (k === 'EVENTUAL') { F.pagado = true; if (F.comprobante_tipo === 'NC') F.comprobante_tipo = 'NINGUNO'; } else if (!F.proveedor_id && !F.proveedor_nuevo && F.proveedor_nombre) F.proveedor_nuevo = { nombre: F.proveedor_nombre, cuit: F.cuit }; }
        if (s.dataset.seg === 'tipo') F.comprobante_tipo = k; if (s.dataset.seg === 'pagado') F.pagado = k === '1'; if (s.dataset.seg === 'medio') F.medio_id = Number(k);
        pintar(); recordar(); })));
      $$('[data-fl]').forEach((b) => (b.onclick = async () => { try { await opciones(b.dataset.fl); F.sucursal_id = O.sucursal; F.almacen_id = O.almacen_id; F.sale_caja = false; $$('[data-l]').forEach((x) => x.classList.toggle('on', Number(x.dataset.l) === O.sucursal)); pintar(); recordar(); } catch (e) { toast(e.message, true); } }));
      $('#f-prov').onclick = elegirProv; $('#f-cat').onclick = elegirCat;
      if ($('#f-mas')) $('#f-mas').onclick = agregar;
      if ($('#f-nada')) $('#f-nada').onclick = () => { F.items.forEach((i) => { if (i.accion === 'PENDIENTE') i.accion = 'NADA'; }); pintar(); recordar(); };
      $$('[data-ed]').forEach((b) => (b.onclick = () => editar(Number(b.dataset.ed))));
      $$('[data-no]').forEach((b) => (b.onclick = () => { F.items[b.dataset.no].accion = 'NADA'; pintar(); recordar(); }));
      $$('[data-as]').forEach((b) => (b.onclick = () => { const it = F.items[b.dataset.as]; it.accion = 'ASIGNAR'; it.producto_id = Number(b.dataset.id); it.de = null; pintar(); recordar(); editar(Number(b.dataset.as)); }));
      $$('[data-cr]').forEach((b) => (b.onclick = () => { F.items[b.dataset.cr].accion = 'CREAR'; pintar(); recordar(); editar(Number(b.dataset.cr)); }));
      $('#f-borr').onclick = guardarBorrador; $('#f-ok').onclick = revisar;
    }
    // Buscar un producto o crearlo
    const buscarProd = (titulo, cands = []) => { const cs = cands.map((id) => CAT.mapa.get(id)).filter(Boolean); const sub = (p) => `${p.tipo === 'INGREDIENTE' ? 'Ingrediente' : 'Producto'} · ${p.unidad}${p.costo ? ' · costo ' + plata(p.costo) : ''}`;
      return elegir({ titulo, crear: O.puede.productos ? 'Crear' : null, placeholder: 'Buscar producto o ingrediente…', opciones: [...cs.map((p) => ({ id: p.id, nombre: p.nombre, sub: sub(p), grupo: 'Se parecen' })), ...CAT.filter((p) => !cs.includes(p)).map((p) => ({ id: p.id, nombre: p.nombre, sub: sub(p), grupo: cs.length ? 'Todos' : null }))] }); };
    async function agregar() {
      const r = await buscarProd('¿Qué compraste?'); if (!r) return;
      F.items.push(r.crear ? { detalle: r.crear, accion: 'CREAR', nuevo: { nombre: r.crear, tipo: 'INGREDIENTE', unidad: 'UN' }, cantidad_comp: 1, factor: 1, importe: null, iva_pct: 21, stock: true, costo: true, costo_unit: null, manual: true }
        : { detalle: r.nombre, accion: 'ASIGNAR', producto_id: r.id, cantidad_comp: 1, factor: 1, importe: null, iva_pct: 21, stock: true, costo: true, costo_unit: null, manual: true });
      pintar(); recordar(); editar(F.items.length - 1);
    }
    // Un renglón: qué es, cuánto entra y a qué costo
    function editar(i) {
      const it = { ...F.items[i], nuevo: F.items[i].nuevo ? { ...F.items[i].nuevo } : null };
      const h = hoja({ titulo: 'Renglón', cuerpo: '<div class="gs-ed"></div>', pie: '<button type="button" class="btn sec" data-b aria-label="Quitar renglón">🗑</button><button type="button" class="btn" data-g>Listo</button>' });
      const E = $('.gs-ed', h);
      const render = () => {
        const p = prodDe(it), va = it.accion === 'ASIGNAR' || it.accion === 'CREAR', u = p ? p.unidad : 'UN';
        E.innerHTML = `<p class="gs-ed-d">“${esc(it.detalle)}”</p>
          ${seg('acc', [['ASIGNAR', 'Ya existe'], ...(O.puede.productos ? [['CREAR', 'Es nuevo']] : []), ['NADA', 'No va al stock']], it.accion)}
          ${it.accion === 'ASIGNAR' ? `<button type="button" class="gs-fila" data-buscar><small>Producto o ingrediente</small><b class="${p ? '' : 'falta'}">${p ? esc(p.nombre) : 'Buscar…'}</b></button>` : ''}
          ${it.accion === 'CREAR' ? `<label class="gs-campo"><small>Nombre</small><input class="gs-in" data-n maxlength="120" value="${esc(it.nuevo.nombre)}"></label>
            <div class="gs-campo"><small>¿Para qué es?</small>${seg('tipo', [['INGREDIENTE', '🧂 Para preparar'], ['PRODUCTO', '🍾 Se vende así']], it.nuevo.tipo)}</div>
            <div class="gs-campo"><small>El stock se cuenta en</small>${seg('un', [['UN', 'Unidades'], ['KG', 'Kilos'], ['LT', 'Litros']], it.nuevo.unidad)}</div>` : ''}
          ${va ? `<div class="gs-cuenta"><label><small>Compré</small><input class="gs-in" inputmode="decimal" data-c value="${verNum(it.cantidad_comp)}"></label><i>×</i><label><small>${UN[u] || 'unidades'} en cada uno</small><input class="gs-in" inputmode="decimal" data-f value="${verNum(it.factor)}"></label><i>=</i><div><small>Entran</small><b data-r></b></div></div>
            <p class="gs-ayuda">Ej.: 3 cajas de 12 botellas → 3 × 12. Suelto → × 1.</p>` : ''}
          <label class="gs-campo"><small>Importe del renglón</small><input class="gs-in" inputmode="decimal" data-i placeholder="$" value="${verNum(it.importe)}"></label>
          ${va ? `<label class="gs-check"><input type="checkbox" data-s ${it.stock !== false ? 'checked' : ''}><span data-st></span></label>
            <label class="gs-check"><input type="checkbox" data-k ${it.costo !== false ? 'checked' : ''}><span>Actualizar el costo <small class="muted" data-kt></small></span></label>
            <label class="gs-campo" data-kc><small>Costo por ${u}${F.costo_iva === 'SACAR' ? ' (sin IVA)' : F.costo_iva === 'SUMAR' ? ' (con IVA)' : ''}</small><input class="gs-in" inputmode="decimal" data-ku placeholder="Poné el importe y se calcula solo"></label>` : ''}`;
        const calc = () => { if (!va) return; const r = realDe(it), c = costoDe(F, it), x = $('[data-r]', E); x.textContent = `${nro(r)} ${u}`; $('[data-st]', E).textContent = `Sumar ${nro(Math.round(r))} ${u} al stock${Math.abs(r - Math.round(r)) > 0.001 ? ' (va en enteros)' : ''}`;
          const a = it.accion === 'ASIGNAR' && p ? p.costo : null; $('[data-kt]', E).textContent = a ? `(hoy ${plata(a)})` : ''; const ku = $('[data-ku]', E); if (document.activeElement !== ku) ku.value = c ? verNum(c) : ''; $('[data-kc]', E).hidden = it.costo === false; };
        const n = (sel, k) => { const e = $(sel, E); if (e) e.oninput = () => { it[k] = leerNum(e.value); if (k !== 'costo_unit') it.costo_unit = null; calc(); }; };
        n('[data-c]', 'cantidad_comp'); n('[data-f]', 'factor'); n('[data-i]', 'importe'); n('[data-ku]', 'costo_unit');
        if ($('[data-s]', E)) { $('[data-s]', E).onchange = (e) => { it.stock = e.target.checked; }; $('[data-k]', E).onchange = (e) => { it.costo = e.target.checked; calc(); }; }
        if ($('[data-n]', E)) $('[data-n]', E).oninput = (e) => { it.nuevo.nombre = e.target.value; };
        if ($('[data-buscar]', E)) $('[data-buscar]', E).onclick = buscar;
        $$('[data-seg]', E).forEach((s) => $$('button', s).forEach((b) => (b.onclick = () => { const k = b.dataset.k; if (s.dataset.seg === 'acc') { it.accion = k; if (k === 'CREAR' && !it.nuevo) it.nuevo = { nombre: it.detalle.slice(0, 120), tipo: 'INGREDIENTE', unidad: 'UN' }; render(); if (k === 'ASIGNAR' && !prodDe(it)) buscar(); return; } if (s.dataset.seg === 'tipo') it.nuevo.tipo = k; else it.nuevo.unidad = k; render(); })));
        calc();
      };
      const buscar = async () => { const r = await buscarProd('¿Qué es?', it.candidatos || []); if (!r) return; if (r.crear) { it.accion = 'CREAR'; it.nuevo = { tipo: 'INGREDIENTE', unidad: 'UN', ...(it.nuevo || {}), nombre: r.crear }; } else { it.accion = 'ASIGNAR'; it.producto_id = r.id; it.de = null; } render(); };
      if (it.accion === 'PENDIENTE') { it.accion = 'ASIGNAR'; it.producto_id = null; }
      render();
      $('[data-b]', h).onclick = () => { F.items.splice(i, 1); h.cerrar(); pintar(); recordar(); };
      $('[data-g]', h).onclick = () => {
        if (it.accion === 'ASIGNAR' && !it.producto_id) { toast('Elegí qué producto es', true); return; } if (it.accion === 'CREAR' && !it.nuevo.nombre.trim()) { toast('Poné el nombre', true); return; }
        if (it.accion !== 'NADA' && !(it.cantidad_comp > 0 && it.factor > 0)) { toast('Poné la cantidad', true); return; }
        F.items[i] = it; if (!F.monto && F.items.every((x) => x.importe != null)) F.monto = Math.round(F.items.reduce((t, x) => t + x.importe, 0) * 100) / 100;
        h.cerrar(); pintar(); recordar(); };
    }
    async function guardarBorrador() {
      const b = $('#f-borr'); b.disabled = true; const img = foto && foto.imagen && !foto.guardada ? { imagen: foto.imagen, miniatura: foto.mini } : {};
      try { await api(borr ? `/api/gastos/${borr.id}/borrador` : '/api/gastos/borradores', { method: borr ? 'PUT' : 'POST', body: { sucursal_id: F.sucursal_id, form: F, ...img } }); olvidar(); toast('💾 Guardado en borradores'); contar(); tab = 'borradores'; mostrar(); } catch (e) { toast(e.message, true); b.disabled = false; }
    }
    // Muestra todo lo que va a pasar y recién ahí se confirma
    async function revisar() {
      const falta = !(F.monto > 0) ? ['Poné el total', '#f-monto'] : F.clase === 'PROVEEDOR' && !F.proveedor_id && !F.proveedor_nuevo ? ['Elegí el proveedor', '#f-prov'] : !F.categoria_id ? ['Elegí la categoría', '#f-cat'] : F.items.some((i) => i.accion === 'PENDIENTE') && F.comprobante_tipo !== 'NC' ? ['Falta decir qué producto es algún renglón', '.gs-item.pend'] : null;
      if (falta) { toast(falta[0], true); const e = $(falta[1]); if (e) { e.scrollIntoView({ behavior: 'smooth', block: 'center' }); e.classList.add('gs-late'); setTimeout(() => e.classList.remove('gs-late'), 1500); } return; }
      const b = $('#f-ok'); b.disabled = true; b.textContent = 'Preparando…'; let P;
      try { P = await api('/api/gastos/plan', { method: 'POST', body: F }); } catch (e) { toast(e.message, true); return; } finally { b.disabled = false; b.textContent = 'Revisar y confirmar'; }
      const g = P.gasto, rep = P.avisos.some((a) => /repetido/.test(a.texto));
      const h = hoja({ titulo: 'Esto es lo que va a pasar', alta: true, cuerpo: `${avisosHtml(P.avisos)}
          <div class="gs-plan"><h4>🧾 Se carga el gasto</h4><p class="gs-plan-t">${plata(g.monto)}</p><p>${esc(g.clase === 'EVENTUAL' ? 'Gasto eventual' : `${g.tipo_nombre}${g.numero ? ' ' + g.numero : ''}`)}${g.proveedor ? ` de <b>${esc(g.proveedor)}</b>` : ''} · ${dia(g.fecha)} · ${esc(g.local)}</p><p class="muted">${esc(g.categoria)}${g.descripcion ? ' · ' + esc(g.descripcion) : ''}</p></div>
          <div class="gs-plan"><h4>${g.pagado ? '💵 Queda pago' : '📒 Cuenta corriente'}</h4>${g.pagado ? `<p>Pagado con <b>${esc(g.medio)}</b>${P.caja ? `. Sale de la caja <b>${esc(P.caja)}</b>` : ''}.</p>` : `<p class="gs-paso"><span>${P.cc.antes < 0 ? 'A favor' : 'Debías'} <b>${plata(Math.abs(P.cc.antes))}</b></span><i>→</i><span>${P.cc.despues < 0 ? 'Queda a favor' : 'Pasás a deber'} <b>${plata(Math.abs(P.cc.despues))}</b></span></p>${g.vence ? `<p class="muted">Vence el ${dia(g.vence)}</p>` : ''}`}</div>
          ${P.proveedor_nuevo ? `<div class="gs-plan"><h4>🚚 Se crea el proveedor</h4><p><b>${esc(P.proveedor_nuevo.nombre)}</b>${P.proveedor_nuevo.cuit ? ' · CUIT ' + esc(P.proveedor_nuevo.cuit) : ''}</p></div>` : ''}
          ${P.guardar_cuit ? `<div class="gs-plan"><h4>🚚 Se guarda el CUIT del proveedor</h4><p>${esc(P.guardar_cuit)}</p></div>` : ''}
          ${P.crear.length ? `<div class="gs-plan"><h4>🆕 Se ${P.crear.length > 1 ? 'crean' : 'crea'}</h4>${P.crear.map((c) => `<p><b>${esc(c.nombre)}</b> <span class="muted">${c.tipo === 'INGREDIENTE' ? 'ingrediente' : 'producto'} en ${c.unidad}</span></p>`).join('')}</div>` : ''}
          ${P.stock.length ? `<div class="gs-plan"><h4>📦 Entra al stock de ${esc(P.almacen.nombre)}</h4><table>${P.stock.map((s) => `<tr><td>${esc(s.producto)}</td><td>${nro(s.antes)} → <b>${nro(s.despues)}</b> ${s.unidad}</td><td class="verde">+${nro(s.suma)}</td></tr>`).join('')}</table></div>` : ''}
          ${P.costos.length ? `<div class="gs-plan"><h4>💲 Cambian los costos</h4><table>${P.costos.map((c) => `<tr><td>${esc(c.producto)}</td><td>${c.antes == null ? 'sin costo' : plata(c.antes)} → <b>${plata(c.despues)}</b></td><td class="${c.pct > 0 ? 'rojo' : 'verde'}">${c.pct == null ? '' : `${c.pct > 0 ? '+' : ''}${nro(c.pct)}%`}</td></tr>`).join('')}</table></div>` : ''}
          ${P.items.some((i) => i.accion === 'NADA') ? `<div class="gs-plan"><h4>➖ Solo queda anotado</h4><p class="muted">${P.items.filter((i) => i.accion === 'NADA').map((i) => esc(i.detalle)).join(' · ')}</p></div>` : ''}
          ${!P.stock.length && !P.costos.length ? '<p class="gs-ayuda centro">No se toca el stock ni los costos.</p>' : ''}`,
        pie: `<button type="button" class="btn sec" data-n>Corregir</button><button type="button" class="btn ${rep ? 'danger' : ''}" data-s>${rep ? 'Cargar igual' : '✅ Confirmar'}</button>` });
      $('[data-n]', h).onclick = h.cerrar;
      $('[data-s]', h).onclick = async () => {
        const s = $('[data-s]', h); s.disabled = true; s.textContent = 'Cargando…'; const img = foto && foto.imagen && !foto.guardada ? { imagen: foto.imagen, miniatura: foto.mini } : {};
        try { const r = await api('/api/gastos', { method: 'POST', body: { ...F, ...img, firma: P.firma, borrador_id: borr ? borr.id : null } }); olvidar(); h.cerrar(); CAT = null; opciones(F.sucursal_id).catch(() => {}); contar(); listo(r, P); }
        catch (e) { toast(e.message, true); if (/Algo cambió/.test(e.message)) { h.cerrar(); revisar(); } else { s.disabled = false; s.textContent = 'Reintentar'; } }
      };
    }
  }
  function listo(r, P) {
    const g = P.gasto; $('#gs-nav').hidden = false; tab = 'cargar'; nav();
    cuerpo().innerHTML = `<div class="gs-listo"><i>✅</i><h2>Gasto cargado</h2><p><b>${plata(g.monto)}</b>${g.proveedor ? ' · ' + esc(g.proveedor) : ''}</p>
      <p class="muted">${[P.stock.length ? `${P.stock.length} producto${P.stock.length > 1 ? 's' : ''} al stock` : '', P.costos.length ? `${P.costos.length} costo${P.costos.length > 1 ? 's' : ''} actualizado${P.costos.length > 1 ? 's' : ''}` : '', r.saldo != null ? `saldo ${plata(r.saldo)}` : ''].filter(Boolean).join(' · ')}</p>
      <button type="button" class="btn" id="l-otro">Cargar otro</button><button type="button" class="btn sec" id="l-ver">Ver el gasto</button></div>`;
    window.scrollTo(0, 0); $('#l-otro').onclick = () => { tab = 'cargar'; mostrar(); }; $('#l-ver').onclick = () => verGasto(r.id);
  }
  const FINS = [['GOODS-PURCHASES', 'Mercadería'], ['OPERATIONAL-EXPENSES', 'Operativo'], ['ADMINISTRATIVE-EXPENSES', 'Administrativo']];
  function nuevaCategoria(nombre) { return new Promise((ok) => { let f = 'OPERATIONAL-EXPENSES', res = null; const h = hoja({ titulo: 'Nueva categoría', cuerpo: `<label class="gs-campo"><small>Nombre</small><input class="gs-in" data-n maxlength="120" value="${esc(nombre)}"></label><div class="gs-campo"><small>Tipo de gasto (para los informes)</small>${seg('fin', FINS, f)}</div>`, pie: '<button type="button" class="btn" data-g>Crear</button>', alCerrar: () => ok(res) });
    $$('[data-seg] button', h).forEach((b) => (b.onclick = () => { f = b.dataset.k; $$('[data-seg] button', h).forEach((x) => x.classList.toggle('on', x === b)); }));
    $('[data-g]', h).onclick = async () => { try { const n = $('[data-n]', h).value.trim(), r = await api('/api/gastos/categorias', { method: 'POST', body: { nombre: n, financiera: f } }); res = { id: r.id, nombre: r.nombre, financiera: f }; O.categorias.push(res); h.cerrar(); } catch (e) { toast(e.message, true); } }; }); }

  // ---------- Borradores ----------
  async function vBorradores() {
    cuerpo().innerHTML = cargando(); const L = await api('/api/gastos?estado=BORRADOR&limite=300');
    cuerpo().innerHTML = `<p class="gs-ayuda">${O.completo ? 'Fotos y gastos a medio cargar. Tocá uno para completarlo.' : 'Las fotos que subiste y todavía no se cargaron.'}</p>${L.length ? L.map((b) => `<div class="gs-borr"><button type="button" class="gs-mini" data-ver="${b.id}" ${b.con_foto ? '' : 'disabled'}>${b.mini ? `<img src="${b.mini}" alt="">` : '🧾'}</button>
      <div><b>${esc([b.proveedor, b.monto ? plata(b.monto) : null].filter(Boolean).join(' · ') || 'Solo la foto')}</b>${b.nota ? `<em>“${esc(b.nota)}”</em>` : ''}<small>${esc([b.local, b.creado_por, C.fechaHora(b.creado_en)].filter(Boolean).join(' · '))}</small>
      <div class="gs-borr-b">${O.completo ? `<button type="button" class="btn sm" data-ab="${b.id}">Completar</button>` : ''}<button type="button" class="btn sec sm" data-del="${b.id}" aria-label="Eliminar">🗑</button></div></div></div>`).join('') : '<div class="gs-vacio">📭<br>No hay borradores pendientes</div>'}`;
    const de = (id) => L.find((x) => x.id === Number(id));
    $$('[data-ver]').forEach((b) => (b.onclick = () => verFoto(`/api/gastos/${b.dataset.ver}/foto`)));
    $$('[data-del]').forEach((b) => (b.onclick = async () => { if (!(await confirmar('Eliminar borrador', '<p>Se borra la foto y lo que se haya completado. No se puede deshacer.</p>', 'Eliminar', true))) return; try { await api(`/api/gastos/${b.dataset.del}`, { method: 'DELETE' }); toast('Borrador eliminado'); contar(); vBorradores(); } catch (e) { toast(e.message, true); } }));
    $$('[data-ab]').forEach((b) => (b.onclick = async () => { const x = de(b.dataset.ab); try { if (x.sucursal_id && x.sucursal_id !== O.sucursal) { await opciones(x.sucursal_id); marco(); }
      if (x.form && x.form.items) return formulario({ F: { ...nuevoF(), ...x.form, sucursal_id: O.sucursal, clave: uid() }, foto: x.mini ? { mini: x.mini, guardada: true } : null, borr: x });
      if (!x.con_foto) return formulario({ F: nuevoF(), borr: x });
      cuerpo().innerHTML = cargando(); const { imagen } = await api(`/api/gastos/${x.id}/foto`); await desdeFoto(await (await fetch(imagen)).blob(), x); } catch (e) { toast(e.message, true); mostrar(); } }));
  }

  // ---------- Gastos cargados ----------
  const fl = { q: '', clase: '', dias: '30', estado: 'CREADO' };
  const haceDias = (n) => { const d = new Date(O.hoy + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const pillPago = (g) => (g.estado === 'ANULADO' ? '<em class="gs-pill gris">Anulado</em>' : g.monto < 0 ? '<em class="gs-pill azul">A favor</em>' : g.estado_pago === 'PENDIENTE' ? '<em class="gs-pill rojo">Falta pagar</em>' : g.estado_pago === 'PARCIAL' ? `<em class="gs-pill ambar">Faltan ${plata(g.abierto)}</em>` : '<em class="gs-pill verde">Pago</em>');
  async function vGastos() {
    cuerpo().innerHTML = `<input type="search" class="gs-in" id="l-q" placeholder="Buscar proveedor, categoría, número…" value="${esc(fl.q)}">
      <div class="gs-filtros"><select class="gs-in" id="l-c"><option value="">Todos</option><option value="EVENTUAL">Eventuales</option><option value="PROVEEDOR">De proveedores</option></select><select class="gs-in" id="l-d"><option value="7">7 días</option><option value="30">30 días</option><option value="90">90 días</option><option value="">Todo</option></select><select class="gs-in" id="l-e"><option value="CREADO">Vigentes</option><option value="ANULADO">Anulados</option></select></div><div id="l-r">${cargando()}</div>`;
    $('#l-c').value = fl.clase; $('#l-d').value = fl.dias; $('#l-e').value = fl.estado; let tq;
    const pedir = async () => { const qs = new URLSearchParams({ sucursal: O.sucursal, estado: fl.estado, limite: 300 }); if (fl.q) qs.set('q', fl.q); if (fl.clase) qs.set('clase', fl.clase); if (fl.dias) qs.set('desde', haceDias(Number(fl.dias)));
      let L; try { L = await api('/api/gastos?' + qs); } catch (e) { $('#l-r').innerHTML = `<p>⚠️ ${esc(e.message)}</p>`; return; } if (!$('#l-r')) return; let f = null;
      $('#l-r').innerHTML = L.length ? `<div class="gs-tot"><span>${L.length} gasto${L.length > 1 ? 's' : ''}</span><b>${plata(L.reduce((t, g) => t + g.monto, 0))}</b><button type="button" class="gs-link" id="l-x">⬇ Excel</button></div>${L.map((g) => `${g.fecha !== f ? `<div class="gs-grupo">${dia((f = g.fecha))}</div>` : ''}<button type="button" class="gs-g" data-g="${g.id}"><span><b>${esc(g.proveedor || g.descripcion || g.categoria || 'Gasto')}</b><small>${esc([g.clase === 'EVENTUAL' ? 'Eventual' : g.clase ? `${TIPOS[g.comprobante_tipo] === 'Nada' ? 'Sin comprobante' : TIPOS[g.comprobante_tipo]}${g.comprobante ? ' ' + g.comprobante : ''}` : 'Anterior', g.categoria].filter(Boolean).join(' · '))}</small></span><span class="der"><b>${plata(g.monto)}</b>${pillPago(g)}</span></button>`).join('')}` : '<div class="gs-vacio">No hay gastos con esos filtros</div>';
      $$('[data-g]').forEach((b) => (b.onclick = () => verGasto(b.dataset.g, pedir)));
      if ($('#l-x')) $('#l-x').onclick = () => C.descargarExcel(`Gastos ${nombreLocal(O.sucursal)}.xlsx`, [{ nombre: 'Gastos', filas: [['Fecha', 'Tipo', 'Comprobante', 'Número', 'Proveedor', 'Categoría', 'Descripción', 'Pagado con', 'Falta pagar', 'Total'], ...L.map((g) => [dia(g.fecha), g.clase === 'EVENTUAL' ? 'Eventual' : 'Proveedor', TIPOS[g.comprobante_tipo] || '', g.comprobante || '', g.proveedor || '', g.categoria || '', g.descripcion || '', g.pagado ? g.medio || '' : 'Cuenta corriente', g.abierto || 0, g.monto])] }]); };
    $('#l-q').oninput = (e) => { clearTimeout(tq); tq = setTimeout(() => { fl.q = e.target.value.trim(); pedir(); }, 300); };
    $('#l-c').onchange = (e) => { fl.clase = e.target.value; pedir(); }; $('#l-d').onchange = (e) => { fl.dias = e.target.value; pedir(); }; $('#l-e').onchange = (e) => { fl.estado = e.target.value; pedir(); };
    await pedir();
  }
  async function verGasto(id, alCambiar) {
    let g; try { g = await api(`/api/gastos/${id}`); } catch (e) { toast(e.message, true); return; }
    const fila = (a, b) => (b ? `<tr><td>${a}</td><td>${b}</td></tr>` : '');
    const h = hoja({ titulo: g.nombre, alta: true, cuerpo: `<p class="gs-plan-t">${plata(g.monto)} ${pillPago(g)}</p><table class="gs-ficha">${fila('Proveedor', esc(g.proveedor || ''))}${fila('Fecha', dia(g.fecha))}${fila('Local', esc(g.local || ''))}${fila('Categoría', esc(g.categoria || ''))}${fila('Pago', g.clase === 'SALDO' ? '' : g.pagado ? esc(g.medio || '') : 'Cuenta corriente')}${fila('Vence', dia(g.vence))}${fila('Descripción', esc(g.descripcion || ''))}${fila('Cargó', `${esc(g.creado_por || '')} · ${C.fechaHora(g.creado_en)}`)}${g.estado === 'ANULADO' ? fila('Anuló', `${esc(g.anulado_por || '')} · ${C.fechaHora(g.anulado_en)}`) : ''}</table>
      ${g.con_foto ? '<button type="button" class="btn sec gs-ancho" data-foto>🖼 Ver la foto</button>' : ''}
      ${g.items.length ? `<div class="gs-plan"><h4>📦 Renglones${g.almacen ? ` · ${esc(g.almacen)}` : ''}</h4>${g.items.map((i) => `<div class="gs-reng"><span>${esc(i.detalle)}${i.producto ? `<small>${i.creado ? '🆕 ' : '→ '}${esc(i.producto)}${i.cantidad ? ` · +${nro(i.cantidad)} ${esc(i.unidad)}` : ''}</small>` : ''}</span><b>${i.importe == null ? '' : plata(i.importe)}</b></div>`).join('')}</div>` : ''}
      ${g.costos.length ? `<div class="gs-plan"><h4>💲 Costos que cambió</h4><table>${g.costos.map((c) => `<tr><td>${esc(c.producto)}</td><td>${c.costo_antes == null ? 'sin costo' : plata(c.costo_antes)} → <b>${plata(c.costo)}</b></td></tr>`).join('')}</table></div>` : ''}`,
      pie: g.anular ? `<button type="button" class="btn sec" data-an>Anular</button>${g.abierto > 0 ? '<button type="button" class="btn" data-pg>💵 Registrar pago</button>' : ''}` : '' });
    if ($('[data-foto]', h)) $('[data-foto]', h).onclick = () => verFoto(`/api/gastos/${g.id}/foto`);
    if ($('[data-pg]', h)) $('[data-pg]', h).onclick = () => { h.cerrar(); pagar({ proveedor_id: Number(g.prov_id), monto: g.abierto }); };
    if ($('[data-an]', h)) $('[data-an]', h).onclick = async () => {
      const A = g.anular, si = await confirmar('Si anulás este gasto…', `${avisosHtml(A.avisos.map((texto) => ({ texto })))}<div class="gs-plan"><p>El gasto deja de contar${g.pagado ? '' : ' y sale de la cuenta corriente del proveedor'}.</p></div>
        ${A.stock.some((s) => s.saca) ? `<div class="gs-plan"><h4>📦 Sale del stock</h4><table>${A.stock.filter((s) => s.saca).map((s) => `<tr><td>${esc(s.producto)}</td><td>${nro(s.hay)} → <b>${nro(s.queda)}</b> ${esc(s.unidad)}</td></tr>`).join('')}</table></div>` : ''}
        ${A.costos.length ? `<div class="gs-plan"><h4>💲 Vuelven los costos</h4><table>${A.costos.map((c) => `<tr><td>${esc(c.producto)}</td><td>${plata(c.antes)} → <b>${c.despues == null ? 'sin costo' : plata(c.despues)}</b></td></tr>`).join('')}</table></div>` : ''}`, 'Anular gasto', true);
      if (!si) return; try { await api(`/api/gastos/${g.id}/anular`, { method: 'POST' }); toast('Gasto anulado'); CAT = null; h.cerrar(); if (alCambiar) alCambiar(); else mostrar(); } catch (e) { toast(e.message, true); } };
  }

  // ---------- Proveedores y pagos ----------
  async function vProveedores() {
    cuerpo().innerHTML = `${seg('sub', [['deuda', 'Lo que debemos'], ['pagos', 'Pagos hechos']], sub)}<div id="p-r">${cargando()}</div>`;
    $$('[data-seg="sub"] button').forEach((b) => (b.onclick = () => { sub = b.dataset.k; vProveedores(); }));
    if (sub === 'pagos') {
      const L = await api(`/api/gastos/pagos?sucursal=${O.sucursal}`); let f = null;
      $('#p-r').innerHTML = `<button type="button" class="btn gs-ancho" id="p-n">💵 Registrar un pago</button>${L.length ? L.map((p) => `${p.fecha !== f ? `<div class="gs-grupo">${dia((f = p.fecha))}</div>` : ''}<button type="button" class="gs-g ${p.estado === 'ANULADO' ? 'an' : ''}" data-p="${p.id}"><span><b>${esc(p.proveedor)}</b><small>${esc([p.medio, p.nota, p.aplicado.length ? `canceló ${p.aplicado.length} comprobante${p.aplicado.length > 1 ? 's' : ''}` : 'a favor'].filter(Boolean).join(' · '))}</small></span><span class="der"><b>${plata(p.monto)}</b>${p.estado === 'ANULADO' ? '<em class="gs-pill gris">Anulado</em>' : ''}</span></button>`).join('') : '<div class="gs-vacio">Todavía no hay pagos registrados</div>'}`;
      $('#p-n').onclick = () => pagar(); $$('[data-p]').forEach((b) => (b.onclick = () => verPago(L.find((p) => p.id === Number(b.dataset.p))))); return;
    }
    const R = await api(`/api/gastos/proveedores?sucursal=${O.sucursal}`);
    $('#p-r').innerHTML = `<div class="gs-deuda"><small>Debemos en ${esc(R.local.nombre)}</small><b>${plata(R.total)}</b>${R.vencido ? `<em>${plata(R.vencido)} vencido</em>` : ''}${R.a_favor ? `<span>A favor: ${plata(R.a_favor)}</span>` : ''}</div>
      <div class="gs-dos chico"><button type="button" class="gs-op2" id="p-n"><i>💵</i><b>Registrar pago</b></button><button type="button" class="gs-op2" id="p-s"><i>📒</i><b>Cargar saldo inicial</b></button></div>
      ${R.proveedores.length ? R.proveedores.map((p) => `<button type="button" class="gs-g" data-pv="${p.id}"><span><b>${esc(p.nombre)}</b><small>${p.comprobantes ? `${p.comprobantes} sin pagar · desde el ${diaCorto(p.mas_viejo)}${p.proximo ? ` · vence ${diaCorto(p.proximo)}` : ''}` : 'Al día'}</small></span><span class="der"><b class="${p.saldo < 0 ? 'verde' : ''}">${plata(Math.abs(p.saldo))}</b>${p.vencido ? '<em class="gs-pill rojo">Vencido</em>' : p.saldo < 0 ? '<em class="gs-pill azul">A favor</em>' : ''}</span></button>`).join('') + '<button type="button" class="gs-link" id="p-x">⬇ Descargar en Excel</button>'
        : '<div class="gs-vacio">No hay cuentas corrientes con movimientos.<br>Si ya le debés a algún proveedor, cargá el saldo inicial.</div>'}`;
    $('#p-n').onclick = () => pagar(); $('#p-s').onclick = () => saldoInicial(); $$('[data-pv]').forEach((b) => (b.onclick = () => verProveedor(b.dataset.pv)));
    if ($('#p-x')) $('#p-x').onclick = () => C.descargarExcel(`Proveedores ${R.local.nombre} ${R.hoy}.xlsx`, [{ nombre: 'Saldos', filas: [['Proveedor', 'Comprobantes sin pagar', 'Más viejo', 'Vencido', 'Último pago', 'Saldo'], ...R.proveedores.map((p) => [p.nombre, p.comprobantes, dia(p.mas_viejo), p.vencido, dia(p.ultimo_pago), p.saldo])] }]);
  }
  async function verProveedor(id) {
    let R; try { R = await api(`/api/gastos/proveedores/${id}?sucursal=${O.sucursal}`); } catch (e) { toast(e.message, true); return; }
    const h = hoja({ titulo: R.proveedor.nombre, alta: true, cuerpo: `<div class="gs-deuda"><small>${R.saldo < 0 ? 'Saldo a favor nuestro' : 'Le debemos'} · ${esc(R.local.nombre)}</small><b>${plata(Math.abs(R.saldo))}</b></div>
      ${R.pendientes.length ? `<div class="gs-plan"><h4>Comprobantes sin pagar, del más viejo al más nuevo</h4>${R.pendientes.map((c) => `<button type="button" class="gs-reng" data-c="${c.id}"><span>${esc(c.nombre)}<small>${dia(c.fecha)}${c.vence ? ` · <span class="${c.vence < R.hoy ? 'rojo' : ''}">vence ${dia(c.vence)}</span>` : ''}${c.estado_pago === 'PARCIAL' ? ` · era ${plata(c.monto)}` : ''}</small></span><b>${plata(c.abierto)}</b></button>`).join('')}</div>` : ''}
      <div class="gs-plan"><h4>Movimientos</h4>${R.movimientos.length ? R.movimientos.map((m) => `<button type="button" class="gs-reng" ${m.tipo === 'PAGO' ? `data-mp="${m.id}"` : `data-c="${m.id}"`}><span>${m.tipo === 'PAGO' ? '💵 ' : ''}${esc(m.detalle)}<small>${dia(m.fecha)} · saldo ${plata(m.saldo)}</small></span><b class="${m.importe < 0 ? 'verde' : ''}">${plata(m.importe)}</b></button>`).join('') : '<p class="muted">Sin movimientos en cuenta corriente.</p>'}</div>
      ${R.contado.n ? `<p class="gs-ayuda">Además, en el último año se le compró pagando en el momento: ${plata(R.contado.total)} (${R.contado.n}).</p>` : ''}${R.tiene_saldo_inicial ? '' : '<button type="button" class="gs-link" data-si>Cargar saldo inicial</button>'}`, pie: '<button type="button" class="btn" data-pg>💵 Registrar pago</button>' });
    $('[data-pg]', h).onclick = () => { h.cerrar(); pagar({ proveedor_id: R.proveedor.id, monto: R.saldo > 0 ? R.saldo : null }); }; if ($('[data-si]', h)) $('[data-si]', h).onclick = () => { h.cerrar(); saldoInicial(R.proveedor.id); };
    $$('[data-c]', h).forEach((b) => (b.onclick = () => verGasto(b.dataset.c, () => { h.cerrar(); mostrar(); })));
    $$('[data-mp]', h).forEach((b) => (b.onclick = async () => { const L = await api(`/api/gastos/pagos?sucursal=${O.sucursal}&proveedor=${R.proveedor.id}`); const p = L.find((x) => x.id === Number(b.dataset.mp)); if (p) verPago(p, () => h.cerrar()); }));
  }
  function verPago(p, despues) {
    const h = hoja({ titulo: 'Pago a proveedor', cuerpo: `<p class="gs-plan-t">${plata(p.monto)}</p><p><b>${esc(p.proveedor)}</b> · ${dia(p.fecha)} · ${esc(p.medio || '')}</p>${p.nota ? `<p class="muted">${esc(p.nota)}</p>` : ''}<p class="muted">Lo registró ${esc(p.creado_por || '')}</p>${p.con_foto ? '<button type="button" class="btn sec gs-ancho" data-foto>🖼 Ver comprobante</button>' : ''}
      ${p.aplicado.length ? `<div class="gs-plan"><h4>Al registrarlo canceló</h4>${p.aplicado.map((a) => `<div class="gs-reng"><span>${esc(a.nombre)}<small>${dia(a.fecha)}${a.queda > 0 ? ` · quedaron ${plata(a.queda)}` : ''}</small></span><b>${plata(a.paga)}</b></div>`).join('')}</div>` : ''}`, pie: p.estado === 'ACTIVO' ? '<button type="button" class="btn sec" data-an>Anular pago</button>' : '' });
    if ($('[data-foto]', h)) $('[data-foto]', h).onclick = () => verFoto(`/api/gastos/pagos/${p.id}/foto`);
    if ($('[data-an]', h)) $('[data-an]', h).onclick = async () => { if (!(await confirmar('Anular el pago', `<p>Los ${plata(p.monto)} vuelven a la deuda con <b>${esc(p.proveedor)}</b>.</p>`, 'Anular pago', true))) return; try { const r = await api(`/api/gastos/pagos/${p.id}/anular`, { method: 'POST' }); toast(r.avisos[0] || 'Pago anulado'); h.cerrar(); if (despues) despues(); mostrar(); } catch (e) { toast(e.message, true); } };
  }
  // Registrar un pago: se ve en el momento qué comprobantes cancela
  async function pagar(ini = {}) {
    let deuda; try { deuda = await api(`/api/gastos/proveedores?sucursal=${O.sucursal}`); } catch (e) { toast(e.message, true); return; }
    const S = new Map(deuda.proveedores.map((p) => [p.id, p])), G = { clave: uid(), sucursal_id: O.sucursal, proveedor_id: ini.proveedor_id || null, fecha: O.hoy, monto: ini.monto || null, medio_id: (O.medios.find((m) => m.tipo === 'TRANSFERENCIA') || O.medios[0] || {}).id, nota: '', sale_caja: false }; let foto = null, plan = null, tp, n = 0;
    const elegirP = async () => { const r = await elegir({ titulo: '¿A quién le pagaste?', opciones: O.proveedores.map((p) => ({ id: p.id, nombre: p.nombre, saldo: (S.get(p.id) || {}).saldo || 0 })).sort((a, b) => b.saldo - a.saldo).map((p) => ({ ...p, sub: p.saldo ? `${p.saldo > 0 ? 'Le debemos' : 'A favor'} ${plata(Math.abs(p.saldo))}` : '', grupo: p.saldo > 0 ? 'Con deuda' : 'Los demás' })) }); if (!r) return false; G.proveedor_id = r.id; G.monto = r.saldo > 0 ? r.saldo : null; return true; };
    if (!G.proveedor_id && !(await elegirP())) return;
    const h = hoja({ titulo: 'Registrar pago', alta: true, cuerpo: '<div id="pg"></div>', pie: '<button type="button" class="btn" data-ok disabled>Confirmar pago</button>' });
    const pintar = () => { const p = O.proveedores.find((x) => x.id === G.proveedor_id), s = S.get(G.proveedor_id), medio = O.medios.find((m) => m.id === G.medio_id);
      $('#pg', h).innerHTML = `<button type="button" class="gs-fila" data-p><small>Proveedor · ${esc(nombreLocal(O.sucursal))}</small><b>${esc(p ? p.nombre : '')}</b></button><p class="gs-ayuda">${s && s.saldo > 0 ? `Le debemos ${plata(s.saldo)}` : s && s.saldo < 0 ? `Tenemos ${plata(-s.saldo)} a favor` : 'No hay deuda cargada'}</p>
        <div class="gs-total"><label for="pg-m">¿Cuánto pagaste?</label><div><i>$</i><input id="pg-m" inputmode="decimal" autocomplete="off" placeholder="0" value="${verNum(G.monto)}"></div></div>
        <div class="gs-campo"><small>Con</small>${seg('medio', O.medios.map((m) => [m.id, esc(m.nombre)]), G.medio_id).replace('gs-seg', 'gs-seg chips')}</div>${O.caja && medio && medio.tipo === 'EFECTIVO' ? `<label class="gs-check"><input type="checkbox" data-cj ${G.sale_caja ? 'checked' : ''}><span>Sale de la caja abierta (${esc(O.caja.nombre)})</span></label>` : ''}
        <div class="gs-par"><label class="gs-campo"><small>Fecha</small><input type="date" class="gs-in" data-f max="${O.hoy}" value="${G.fecha}"></label><label class="gs-campo"><small>Nota</small><input class="gs-in" data-n maxlength="200" placeholder="Opcional" value="${esc(G.nota)}"></label></div>
        <label class="gs-op2 fila"><i>📎</i><div><b>${foto ? '✅ Comprobante adjuntado' : 'Adjuntar foto del comprobante'}</b></div><input type="file" accept="image/*" data-ft hidden></label><div data-plan></div>`;
      $('[data-p]', h).onclick = async () => { if (await elegirP()) { pintar(); calc(); } }; const m = $('#pg-m', h); m.oninput = () => { G.monto = leerNum(m.value); calc(); }; m.onblur = () => { m.value = verNum(G.monto); };
      $$('[data-seg] button', $('#pg', h)).forEach((b) => (b.onclick = () => { G.medio_id = Number(b.dataset.k); pintar(); calc(); })); $('[data-f]', h).onchange = (e) => { G.fecha = e.target.value; calc(); }; $('[data-n]', h).oninput = (e) => { G.nota = e.target.value; calc(); };
      if ($('[data-cj]', h)) $('[data-cj]', h).onchange = (e) => { G.sale_caja = e.target.checked; calc(); };
      $('[data-ft]', h).onchange = async (e) => { try { foto = (await C.prepararFoto(e.target.files[0], { ocr: false })).imagen; pintar(); calc(); } catch (err) { toast(err.message, true); } }; mostrarPlan(); };
    const mostrarPlan = () => { const d = $('[data-plan]', h); if (!d) return; $('[data-ok]', h).disabled = !plan; $('[data-ok]', h).textContent = plan ? `Confirmar pago de ${plata(plan.monto)}` : 'Confirmar pago'; if (!plan) { d.innerHTML = ''; return; }
      d.innerHTML = `${avisosHtml(plan.avisos)}<div class="gs-plan"><h4>Esto es lo que va a pasar</h4>${plan.cancela.map((c) => `<div class="gs-reng"><span>${c.queda > 0 ? '◐' : '✅'} ${esc(c.nombre)}<small>${dia(c.fecha)} · ${c.queda > 0 ? `queda debiendo ${plata(c.queda)}` : 'queda pago'}</small></span><b>${plata(c.paga)}</b></div>`).join('')}<p class="gs-paso"><span>Saldo <b>${plata(plan.saldo_antes)}</b></span><i>→</i><span>${plan.saldo_despues < 0 ? 'A favor' : 'Queda'} <b>${plata(Math.abs(plan.saldo_despues))}</b></span></p>${plan.caja ? `<p class="muted">Sale de la caja ${esc(plan.caja)}.</p>` : ''}</div>`; };
    const calc = () => { plan = null; mostrarPlan(); clearTimeout(tp); if (!(G.monto > 0)) return; const k = ++n; tp = setTimeout(async () => { try { const r = await api('/api/gastos/pagos/plan', { method: 'POST', body: G }); if (k !== n) return; plan = r; mostrarPlan(); } catch (e) { if (k === n) toast(e.message, true); } }, 350); };
    pintar(); calc();
    $('[data-ok]', h).onclick = async () => { if (!plan) return; const b = $('[data-ok]', h); b.disabled = true; b.textContent = 'Registrando…'; try { const r = await api('/api/gastos/pagos', { method: 'POST', body: { ...G, firma: plan.firma, imagen: foto } }); h.cerrar(); toast(`💵 Pago registrado. Saldo: ${plata(r.saldo)}`); if (tab === 'cargar') { tab = 'proveedores'; sub = 'deuda'; } mostrar(); } catch (e) { toast(e.message, true); calc(); } };
  }
  async function saldoInicial(prov) {
    if (!prov) { const r = await elegir({ titulo: '¿De qué proveedor?', opciones: O.proveedores.map((p) => ({ id: p.id, nombre: p.nombre })) }); if (!r) return; prov = r.id; }
    const p = O.proveedores.find((x) => x.id === prov); let favor = false; const h = hoja({ titulo: 'Saldo inicial', cuerpo: `<p class="gs-ayuda">Lo que ya había con <b>${esc(p.nombre)}</b> en ${esc(nombreLocal(O.sucursal))} antes de usar este módulo. No cuenta como gasto del mes.</p>${seg('f', [['0', 'Le debemos'], ['1', 'Tenemos a favor']], '0')}<div class="gs-total"><label for="si-m">Monto</label><div><i>$</i><input id="si-m" inputmode="decimal" placeholder="0"></div></div><label class="gs-campo"><small>Al día</small><input type="date" class="gs-in" data-f max="${O.hoy}" value="${O.hoy}"></label>`, pie: '<button type="button" class="btn" data-g>Cargar saldo</button>' });
    $$('[data-seg] button', h).forEach((b) => (b.onclick = () => { favor = b.dataset.k === '1'; $$('[data-seg] button', h).forEach((x) => x.classList.toggle('on', x === b)); }));
    $('[data-g]', h).onclick = async () => { const m = leerNum($('#si-m', h).value); if (!(m > 0)) { toast('Poné el monto', true); return; } if (!(await confirmar('Confirmá el saldo inicial', `<div class="gs-plan"><p>${favor ? 'Queda a favor nuestro con' : 'Pasamos a deberle a'} <b>${esc(p.nombre)}</b>:</p><p class="gs-plan-t">${plata(m)}</p><p class="muted">${esc(nombreLocal(O.sucursal))} · al ${dia($('[data-f]', h).value)}</p></div>`, 'Confirmar'))) return; try { await api('/api/gastos/saldo-inicial', { method: 'POST', body: { sucursal_id: O.sucursal, proveedor_id: prov, monto: favor ? -m : m, fecha: $('[data-f]', h).value } }); h.cerrar(); toast('Saldo inicial cargado'); tab = 'proveedores'; sub = 'deuda'; mostrar(); } catch (e) { toast(e.message, true); } };
  }

  // ---------- Resumen ----------
  let mes = null;
  async function vResumen() {
    if (!mes) mes = O.hoy.slice(0, 7); cuerpo().innerHTML = cargando(); const R = await api(`/api/gastos/resumen?sucursal=${O.sucursal}&mes=${mes}`), d = new Date(mes + '-15T12:00:00Z'), otro = (k) => { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() + k); return x.toISOString().slice(0, 7); };
    const barras = (t, xs, max = 12) => { if (!xs.length) return ''; const top = Math.max(...xs.map((x) => x.monto), 1); return `<div class="gs-plan"><h4>${t}</h4>${xs.slice(0, max).map((x) => `<div class="gs-barra"><span>${esc(x.nombre)}</span><b>${plata(x.monto)}</b><i><u style="width:${Math.max(1, Math.round((Math.max(0, x.monto) / top) * 100))}%"></u></i></div>`).join('')}${xs.length > max ? `<p class="muted">y ${xs.length - max} más</p>` : ''}</div>`; };
    cuerpo().innerHTML = `<div class="gs-mes"><button type="button" data-m="${otro(-1)}" aria-label="Mes anterior">‹</button><b>${d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</b><button type="button" data-m="${otro(1)}" ${mes >= O.hoy.slice(0, 7) ? 'disabled' : ''} aria-label="Mes siguiente">›</button></div>
      <div class="gs-deuda"><small>Gastos del mes · ${esc(R.local.nombre)}</small><b>${plata(R.total)}</b><span>${R.cantidad} gasto${R.cantidad === 1 ? '' : 's'}</span></div>
      <div class="gs-tiles"><div><small>Eventuales</small><b>${plata(R.eventuales)}</b></div><div><small>De proveedores</small><b>${plata(R.comprobantes)}</b></div><div><small>Mercadería</small><b>${plata(R.mercaderia)}</b></div><div><small>Plata que salió</small><b>${plata(R.salio)}</b><small>${plata(R.contado)} al contado + ${plata(R.pagos)} en pagos</small></div></div>
      <div class="gs-dos-col">${barras('Por categoría', R.categorias)}${barras('Por proveedor', R.proveedores)}${barras('Cómo se pagó', R.medios)}${R.historial.total ? barras(`Historial importado: ${plata(R.historial.total)} (hasta el ${dia(R.propios_desde)}, no sumado arriba)`, R.historial.categorias, 10) : ''}</div>
      <div class="gs-plan"><h4>⚙ Ajustes</h4><button type="button" class="gs-link" id="r-cat">Categorías de gastos</button><p class="muted">El punto de equilibrio y el informe semanal usan estos gastos desde el <b>${dia(R.propios_desde)}</b>. ${C.S && C.S.user && C.S.user.rol === 'ADMIN' ? '<button type="button" class="gs-link" id="r-des">Cambiar fecha</button>' : ''}</p></div>`;
    $$('[data-m]').forEach((b) => (b.onclick = () => { mes = b.dataset.m; vResumen(); })); $('#r-cat').onclick = categorias;
    if ($('#r-des')) $('#r-des').onclick = () => { const h = hoja({ titulo: 'Desde cuándo cuentan', cuerpo: `<p class="gs-ayuda">Antes de esta fecha, los informes usan el historial importado; desde esta fecha, solo lo que se carga acá. Así no se cuenta nada dos veces.</p><input type="date" class="gs-in" value="${R.propios_desde}">`, pie: '<button type="button" class="btn" data-g>Guardar</button>' }); $('[data-g]', h).onclick = async () => { try { await api('/api/gastos/config', { method: 'PUT', body: { propios_desde: $('input', h).value } }); h.cerrar(); vResumen(); } catch (e) { toast(e.message, true); } }; };
  }
  async function categorias() {
    const L = await api('/api/gastos/categorias'), F = Object.fromEntries(FINS);
    const r = await elegir({ titulo: 'Categorías de gastos', crear: 'Crear categoría', opciones: L.map((c) => ({ id: c.id, nombre: c.nombre, sub: `${F[c.financiera] || 'Sin tipo'}${c.activa ? '' : ' · oculta'}` })) }); if (!r) return;
    if (r.crear) { if (await nuevaCategoria(r.crear)) categorias(); return; } const c = L.find((x) => x.id === r.id); let f = c.financiera, act = c.activa;
    const h = hoja({ titulo: 'Categoría', cuerpo: `<label class="gs-campo"><small>Nombre</small><input class="gs-in" data-n maxlength="120" value="${esc(c.nombre)}"></label><div class="gs-campo"><small>Tipo de gasto (para los informes)</small>${seg('fin', FINS, f)}</div><label class="gs-check"><input type="checkbox" data-a ${act ? 'checked' : ''}><span>Mostrarla al cargar gastos</span></label>`, pie: '<button type="button" class="btn" data-g>Guardar</button>' });
    $$('[data-seg] button', h).forEach((b) => (b.onclick = () => { f = b.dataset.k; $$('[data-seg] button', h).forEach((x) => x.classList.toggle('on', x === b)); })); $('[data-a]', h).onchange = (e) => { act = e.target.checked; };
    $('[data-g]', h).onclick = async () => { try { await api(`/api/gastos/categorias/${c.id}`, { method: 'PUT', body: { nombre: $('[data-n]', h).value.trim(), financiera: f, activa: act } }); h.cerrar(); await opciones(O.sucursal); categorias(); } catch (e) { toast(e.message, true); } };
  }

  window.addEventListener('hashchange', () => { if (C) cerrarHojas(); });
  window.GASTOS = { init: (ctx) => { C = ctx; }, vista };
})();
