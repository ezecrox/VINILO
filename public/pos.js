/* VINILO APP — POS propio: salón, mostrador, delivery, cocina/barra, caja, cuentas corrientes, ventas y configuración */
(() => {
  'use strict';
  let C = null; // contexto de app.js: api, $, $$, esc, toast, modal, closeModal, puede, S…
  const P = { ini: null, iniEn: 0, suc: null, cat: null, catSuc: null, catEn: 0 };
  const $ = (q, r) => C.$(q, r), $$ = (q, r) => C.$$(q, r), esc = (v) => C.esc(v);
  const pesos = (v) => '$ ' + Number(v || 0).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const pesos2 = (v) => '$ ' + Number(v || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const minutos = (d) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 60000));
  const durTxt = (m) => (m < 60 ? `${m}′` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`);
  const hora = (d) => (d ? new Date(d).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '');
  const cant = (x) => (Number.isInteger(Number(x)) ? String(Number(x)) : Number(x).toLocaleString('es-AR'));
  const puede = (p) => C.puede(p);
  const TIPO_LBL = { SALON: 'Salón', MOSTRADOR: 'Mostrador', DELIVERY: 'Delivery' };
  const DEL_LBL = { PENDIENTE: 'Pendiente', PREPARANDO: 'En cocina', EN_CAMINO: 'En camino', ENTREGADO: 'Entregado' };
  const lugar = (v) => (v.tipo === 'SALON' ? `Mesa ${v.mesa || '?'}` : v.tipo === 'DELIVERY' ? `Delivery · ${v.cliente_nombre || v.cliente || ''}` : `Mostrador #${v.numero}`);
  const param = (k) => new URLSearchParams((location.hash.split('?')[1] || '')).get(k);
  const irA = (vista, q = '') => { location.hash = `#/${vista}${q ? '?' + q : ''}`; };

  async function inicio(forzar = false) {
    if (!P.ini || forzar || Date.now() - P.iniEn > 60000) { P.ini = await C.api('/api/pos/inicio'); P.iniEn = Date.now(); }
    const guardada = Number(localStorage.getItem('pos_suc'));
    if (!P.suc || !P.ini.sucursales.some((s) => s.id === P.suc)) P.suc = P.ini.sucursales.some((s) => s.id === guardada) ? guardada : (P.ini.sucursales[0] || {}).id;
    if (!P.suc) throw new Error('No tenés ninguna sucursal asignada');
    return P.ini;
  }
  const cfg = () => (P.ini.config || {})[P.suc] || {};
  const medios = () => P.ini.medios.filter((m) => (m.activo_suc ? m.activo_suc[P.suc] : m.activo));
  // Catálogo por canal (salón, mostrador, delivery): si el local tiene una carta vigente, trae esa carta
  async function catalogo(forzar = false, canal = '', carta = '') {
    const k = `${P.suc}|${canal}|${carta}`;
    if (forzar || !P.cat || P.catKey !== k || Date.now() - P.catEn > 120000) {
      P.cat = await C.api(`/api/pos/catalogo?suc=${P.suc}${canal ? `&canal=${canal}` : ''}${carta ? `&carta=${carta}` : ''}`); P.catKey = k; P.catEn = Date.now();
    }
    return P.cat;
  }
  // El Galpón usa la G; Vinilo Bar, el gato
  const logoSuc = (nombre) => (/galp/i.test(String(nombre || '')) ? '<img class="ps-suc-logo" src="/logo.png" alt="El Galpón">' : '<img class="ps-suc-logo" src="/gato.png" alt="Vinilo Bar">');
  function selSuc(onCambio) {
    if (P.ini.sucursales.length < 2) return `${logoSuc((P.ini.sucursales[0] || {}).nombre)}<span class="ps-suc1">${esc((P.ini.sucursales[0] || {}).nombre || '')}</span>`;
    setTimeout(() => chipsSuc.enlazar(document.querySelector('.ps-head,.ps-kds') || document, onCambio));
    return chipsSuc();
  }
  // Sucursales como botones con su logo, igual que en Productos
  const corto = (n) => String(n || '').replace(/^VINILO\s*/i, '').replace(/GALPON/i, 'Galpón');
  function chipsSuc() { return P.ini.sucursales.length < 2 ? '' : `<div class="pv-sucs sa-sucs" role="group" aria-label="Sucursal">${P.ini.sucursales.map((x) => `<button data-suc="${x.id}" class="${x.id === P.suc ? 'on' : ''}">${/galp/i.test(x.nombre) ? '<img class="pv-lg" src="/logo.png" alt="" width="24" height="24">' : '<img class="pv-lg r" src="/gato.png" alt="" width="24" height="24">'}<span>${esc(corto(x.nombre))}</span></button>`).join('')}</div>`; }
  chipsSuc.enlazar = (cont, alCambiar) => $$('[data-suc]', cont).forEach((x) => (x.onclick = () => { P.suc = Number(x.dataset.suc); localStorage.setItem('pos_suc', P.suc); $$('[data-suc]', cont).forEach((y) => y.classList.toggle('on', y === x)); alCambiar(P.suc); }));
  // ---- Sin caja abierta no se vende ----
  const avisoCaja = (abierta) => (abierta ? '' : `<div class="cj-no">${VIC.svg('a_pos', 40)}<span><b>La caja está cerrada</b><small>No se puede vender hasta que se abra.</small></span>${puede('posCaja') ? '<button class="btn" data-abrircaja>Abrir caja</button>' : ''}</div>`);
  const enlazarAviso = (cont, luego) => { const b = cont && cont.querySelector('[data-abrircaja]'); if (b) b.onclick = async () => { if (await conCaja()) luego(); }; };
  // Devuelve true si hay caja; si no, ofrece abrirla ahí mismo y sigue
  async function conCaja() {
    let d; try { d = await C.api(`/api/pos/caja-estado?suc=${P.suc}`); } catch (e) { C.toast(e.message, true); return false; }
    if (d.abierta) return true;
    const local = (P.ini.sucursales.find((x) => x.id === P.suc) || {}).nombre || '', abre = puede('posCaja') && d.cajas.length;
    return new Promise((res) => {
      const md = C.modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><div class="pv-fc" style="--c:#fbe0a0"><div class="pv-fi">${VIC.svg('a_pos', 66)}</div><div><h2>La caja está cerrada</h2><small>${esc(local)}</small></div></div>
        ${abre ? `<p>Para vender, primero abrila con el efectivo que hay para dar cambio.</p>${d.cajas.length > 1 ? `<label>Caja</label><select id="cc-c">${d.cajas.map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select>` : ''}
          <label style="margin-top:10px">Fondo de cambio ($)</label><input id="cc-f" type="number" inputmode="decimal" min="0" step="any" placeholder="0"><div class="form-actions"><button class="btn pv-guardar" id="cc-ok">Abrir caja y seguir</button></div>`
          : `<p>${d.cajas.length ? 'Pedile a un encargado que la abra. Hasta entonces no se puede vender.' : `Este local no tiene ninguna caja creada.${puede('posConfig') ? ' Creala en Configuración del POS → General y cajas.' : ' Avisale a un administrador.'}`}</p>`}`);
      const bg = md.parentElement; bg.classList.add('pv-hoja'); let listo = false;
      const fin = (x) => { if (listo) return; listo = true; res(x); };
      $$('[data-close]', md).forEach((b) => b.addEventListener('click', () => fin(false))); bg.addEventListener('mousedown', (e) => { if (e.target === bg) fin(false); });
      if (!abre) return;
      const ok = $('#cc-ok', md), f = $('#cc-f', md); setTimeout(() => f.focus(), 30); f.onkeydown = (e) => { if (e.key === 'Enter') ok.click(); };
      ok.onclick = () => conCarga(ok, async () => { const id = d.cajas.length > 1 ? $('#cc-c', md).value : d.cajas[0].id; await C.api(`/api/pos/cajas/${id}/abrir`, { method: 'POST', body: { fondo: Number(f.value) || 0 } }); C.closeModal(); C.toast('Caja abierta'); fin(true); });
    });
  }
  // Refresco en vivo: consulta la versión de la sucursal cada 2 s y redibuja cuando cambia (y cada 30 s por los relojes)
  function vivo(raiz, fn, { cada = 2000 } = {}) {
    let v = null, ult = Date.now(), ocupado = false;
    const t = setInterval(async () => {
      if (!document.body.contains(raiz)) { clearInterval(t); return; }
      if (ocupado || document.hidden || document.querySelector('.modal-bg')) return;
      ocupado = true;
      try {
        const r = await C.api(`/api/pos/version?suc=${P.suc}`);
        if (v !== null && (r.v !== v || Date.now() - ult > 30000)) { ult = Date.now(); await fn(); }
        v = r.v;
      } catch (_) { /* sin conexión: se reintenta */ } finally { ocupado = false; }
    }, cada);
    return () => clearInterval(t);
  }
  const conCarga = async (btn, fn) => { const t = btn && btn.innerHTML; if (btn) { btn.disabled = true; btn.textContent = '…'; } try { return await fn(); } catch (e) { C.toast(e.message, true); return null; } finally { if (btn) { btn.disabled = false; btn.innerHTML = t; } } };
  const pedir = (titulo, { label = '', valor = '', tipo = 'text', ok = 'Aceptar', requerido = true } = {}) => new Promise((res) => {
    const m = C.modal(`<h2>${esc(titulo)}</h2><label>${esc(label)}</label><input id="pd-v" type="${tipo}" value="${esc(valor)}" ${tipo === 'number' ? 'inputmode="decimal" step="any"' : ''}>
      <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="pd-ok">${esc(ok)}</button></div>`);
    const i = $('#pd-v', m); setTimeout(() => { i.focus(); i.select(); }, 30);
    const fin = () => { const v = i.value.trim(); if (requerido && !v) { i.focus(); return; } C.closeModal(); res(v); };
    $('#pd-ok', m).onclick = fin; i.onkeydown = (e) => { if (e.key === 'Enter') fin(); };
    $$('[data-close]', m).forEach((b) => b.addEventListener('click', () => res(null)));
  });

  // =====================================================================
  // SALÓN: plano de mesas
  // =====================================================================
  async function vistaSalon(main) {
    await inicio();
    const vid = Number(param('v'));
    if (vid) return editorVenta(main, vid, 'salon');
    let editar = false, sector = localStorage.getItem('pos_sector2') || '*', datos = null, fil = '', busca = '';
    let modo = localStorage.getItem('pos_salon_modo') || 'plano';
    const TODOS = '*', chico = () => window.innerWidth <= 700;
    main.innerHTML = `<div class="pv sa" id="sa">
      <div class="pv-cab"><h1>Salón</h1>
        <div class="pv-tabs sa-modo" id="sa-modo" role="group" aria-label="Cómo ver el salón"><button data-modo="mesas">Mesas</button><button data-modo="plano">Plano</button></div>
        <input id="sa-q" class="pv-q" type="search" placeholder="Número de mesa, mozo o cliente" aria-label="Buscar mesa" autocomplete="off">
        ${puede('posConfig') ? '<details class="pm-mas"><summary class="pv-redondo" aria-label="Más opciones">⋯</summary><div><button id="ps-edit">Editar el plano</button></div></details>' : ''}
        <details class="pm-mas"><summary class="btn pv-new">+ Pedido</summary><div><button id="ps-mos">Mostrador</button><button id="ps-del">Delivery</button></div></details></div>
      ${chipsSuc()}
      <div id="sa-caja"></div>
      <div class="sa-est" id="sa-est" role="group" aria-label="Filtrar por estado"></div>
      <div class="ps-pal" id="ps-pal" hidden></div>
      <div id="ps-otras"></div>
      <div class="ps-tabs sa-sec" id="ps-sec"></div>
      <div class="sa-cuerpo" id="sa-cuerpo"><div id="sa-mesas"></div><div class="sa-plano" id="sa-pl"><div class="ps-plano" id="ps-plano"></div></div><aside class="sa-lado" id="sa-lado"></aside></div></div>`;
    chipsSuc.enlazar(main, () => { fil = ''; sector = TODOS; cargar(); });
    const alCambiarTam = () => { if (!document.body.contains($('#ps-plano') || null)) return window.removeEventListener('resize', alCambiarTam); pintar(); };
    window.addEventListener('resize', alCambiarTam);
    $('#ps-mos').onclick = () => nuevaMostrador('salon');
    $('#ps-del').onclick = () => nuevoDelivery('salon');
    const editarPlano = (si) => { editar = si; fil = ''; busca = ''; $('#sa-q').value = ''; pintar(); };
    if ($('#ps-edit')) $('#ps-edit').onclick = (e) => { e.target.closest('details').open = false; editarPlano(true); };
    $$('#sa-modo button').forEach((x) => (x.onclick = () => { modo = x.dataset.modo; localStorage.setItem('pos_salon_modo', modo); pintar(); }));
    $('#sa-q').oninput = (e) => { busca = e.target.value.trim(); pintar(); };
    // Enter abre la mesa que se escribió
    $('#sa-q').onkeydown = (e) => { if (e.key !== 'Enter' || !busca) return; const m = datos.mesas.find((x) => x.nombre.toLowerCase() === busca.toLowerCase()) || (visibles().length === 1 && visibles()[0]); if (m) abrirMesa(m, ventaDe(m)); else C.toast(`No encontré la mesa ${busca}`, true); };
    // ---- Estado de cada mesa
    const ventaDe = (m) => datos.ventas.find((v) => v.mesa_id === m.id);
    const EST = { listo: ['Listas', 'campana', '#c3e3cd'], cuenta: ['La cuenta', 'receta', '#d9cdf0'], pend: ['Sin enviar', 'enviar', '#f8c9a0'], ocup: ['Ocupadas', 'mesa', '#fbe0a0'], libre: ['Libres', 'mesalibre', '#e6ddcd'] };
    const estado = (v) => (!v ? 'libre' : v.listos ? 'listo' : v.estado === 'CUENTA' ? 'cuenta' : v.pendientes ? 'pend' : 'ocup');
    const cumple = (v, k) => (k === 'libre' ? !v : !!v && (k === 'ocup' || (k === 'listo' ? v.listos > 0 : k === 'cuenta' ? v.estado === 'CUENTA' : v.pendientes > 0)));
    const nrm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const pasa = (m) => { const v = ventaDe(m), q = nrm(busca); if (q && !(/^\d+$/.test(q) ? m.nombre.toLowerCase().startsWith(q) : nrm(m.nombre).includes(q) || (v && nrm(`${v.mozo || ''} ${v.cliente_nombre || ''}`).includes(q)))) return false; return !fil || cumple(v, fil); };
    const visibles = () => datos.mesas.filter((m) => (sector === TODOS || m.sector === sector) && pasa(m));
    const corta = (n) => (n >= 1000 ? `${(n / 1000).toLocaleString('es-AR', { maximumFractionDigits: n < 10000 ? 1 : 0 })}k` : String(Math.round(n)));
    const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true });
    // Primero lo que espera algo del mozo, y dentro de eso lo más viejo
    const PESO = { listo: 0, cuenta: 1, pend: 2, ocup: 3 }, orden = (a, b) => { const x = ventaDe(a), y = ventaDe(b); return PESO[estado(x)] - PESO[estado(y)] || new Date(x.abierta_en) - new Date(y.abierta_en); };
    const tarjeta = (m) => {
      const v = ventaDe(m), e = estado(v), min = minutos(v.abierta_en);
      const frase = e === 'listo' ? `${v.listos} ${v.listos === 1 ? 'plato listo' : 'platos listos'}` : e === 'cuenta' ? `Pidió la cuenta${v.cuenta_en && minutos(v.cuenta_en) > 0 ? ` · ${durTxt(minutos(v.cuenta_en))}` : ''}` : e === 'pend' ? `${v.pendientes} sin enviar` : !v.items ? 'Todavía no pidió' : v.en_cocina ? 'En preparación' : 'Servida';
      const acc = e === 'listo' ? ['ent', 'Entregué'] : e === 'cuenta' && puede('posCobrar') ? ['cob', 'Cobrar'] : e === 'pend' ? ['env', 'Enviar'] : null;
      return `<div class="sa-m" style="--c:${EST[e][2]}"><button class="sa-ab" data-id="${m.id}"><strong>${esc(m.nombre)}</strong><span><b>${v.total ? pesos(Math.round(v.total)) : 'Sin pedido'}</b><small class="sa-fr">${frase}</small><small class="sa-t ${!v.items && min >= 10 ? 'tarde' : ''}">${durTxt(min)}${v.comensales ? ` · ${v.comensales} pers.` : ''}${v.mozo ? ` · ${esc(v.mozo.split(' ')[0])}` : ''}</small></span></button>${acc ? `<button class="sa-ac" data-ac="${acc[0]}" data-v="${v.id}">${acc[1]}</button>` : ''}</div>`;
    };
    function enlazarMesas(cont) {
      $$('[data-id]', cont).forEach((x) => { const m = datos.mesas.find((y) => y.id === Number(x.dataset.id)); x.onclick = () => abrirMesa(m, ventaDe(m)); });
      $$('[data-ac]', cont).forEach((x) => (x.onclick = () => {
        const id = Number(x.dataset.v), k = x.dataset.ac;
        if (k === 'cob') return irA('salon', `v=${id}&cob=1`);
        conCarga(x, async () => { if (k === 'ent') { await C.api(`/api/pos/ventas/${id}/entregados`, { method: 'POST' }); C.toast('Entregado'); } else { const r = await C.api(`/api/pos/ventas/${id}/enviar`, { method: 'POST' }); C.toast(`Comanda ${r.comanda} enviada`); } await cargar(); });
      }));
    }
    function pintarTablero() {
      const base = datos.mesas.filter((m) => sector === TODOS || m.sector === sector), n = (k) => base.filter((m) => cumple(ventaDe(m), k)).length;
      const plata = base.reduce((t, m) => t + Number((ventaDe(m) || {}).total || 0), 0);
      $('#sa-est').innerHTML = Object.entries(EST).map(([k, [t, ico, c]]) => { const x = n(k); return `<button data-f="${k}" class="${fil === k ? 'on' : ''} ${x ? '' : 'cero'}" style="--c:${c}" aria-pressed="${fil === k}">${VIC.svg(ico, 40)}<span><b>${x}</b><i>${t}</i></span>${k === 'ocup' && plata ? `<small>${pesos(Math.round(plata))}</small>` : ''}</button>`; }).join('');
      $$('#sa-est [data-f]').forEach((x) => (x.onclick = () => { fil = fil === x.dataset.f ? '' : x.dataset.f; pintar(); }));
    }
    function pintarListas(conPlano) {
      const vis = visibles(), ab = vis.filter((m) => ventaDe(m)).sort(orden), li = vis.filter((m) => !ventaDe(m)).sort(porNombre);
      const secs = [...new Set(datos.salones.map((x) => x.nombre).concat(li.map((m) => m.sector)))].filter((x) => li.some((m) => m.sector === x));
      const abHtml = ab.length ? `<div class="sa-lista">${ab.map(tarjeta).join('')}</div>` : '';
      if (conPlano) { $('#sa-lado').innerHTML = `<h3 class="pv-h">Mesas abiertas <i>${ab.length}</i></h3>${abHtml || '<p class="muted">Ninguna mesa abierta con ese filtro.</p>'}`; enlazarMesas($('#sa-lado')); return; }
      $('#sa-mesas').innerHTML = `${abHtml ? `<h3 class="pv-h">Abiertas <i>${ab.length}</i></h3>${abHtml}` : ''}${secs.map((x) => `<h3 class="pv-h">Libres${secs.length > 1 || sector === TODOS ? ` · ${esc(x)}` : ''} <i>${li.filter((m) => m.sector === x).length}</i></h3><div class="sa-libres">${li.filter((m) => m.sector === x).map((m) => `<button data-id="${m.id}" class="${m.forma === 'RED' || m.forma === 'BANQ' ? 'red' : ''}" aria-label="Abrir mesa ${esc(m.nombre)}, ${m.capacidad} lugares">${esc(m.nombre)}</button>`).join('')}</div>`).join('')}
        ${!vis.length ? `<div class="card empty">${datos.mesas.length ? 'Ninguna mesa con ese filtro.' : `Todavía no hay mesas.${puede('posConfig') ? ' Tocá ⋯ y <b>Editar el plano</b> para armarlas.' : ''}`}</div>` : ''}`;
      enlazarMesas($('#sa-mesas'));
    }
    async function cargar() { datos = await C.api(`/api/pos/salon?suc=${P.suc}`); pintar(); }
    const salonAct = () => datos.salones.find((s) => s.nombre === sector) || { nombre: sector, alto: 56 };
    const ICON = { PARED: 'Pared', REJA: 'Reja', BARRA: 'Barra', COLUMNA: 'Columna', PUERTA: 'Puerta', PLANTA: 'Planta', TEXTO: 'Cartel' };
    const TAM_EL = { PARED: [30, 1], REJA: [30, 1.2], BARRA: [30, 4], COLUMNA: [2.5, 2.5], PUERTA: [7, 1.4], PLANTA: [3.5, 3.5], TEXTO: [14, 3] };
    function pintar() {
      const salones = datos.salones.length ? datos.salones : [{ nombre: 'Salón', alto: 56 }];
      if (salones.length < 2 && sector === TODOS) sector = salones[0].nombre;
      if (editar && sector === TODOS) sector = salones[0].nombre;
      if (sector !== TODOS && !salones.some((s) => s.nombre === sector)) sector = salones.length > 1 ? TODOS : salones[0].nombre;
      const todos = sector === TODOS;
      $('#ps-sec').innerHTML = salones.length > 1 || editar ? (salones.length > 1 && !editar ? `<button class="${todos ? 'on' : ''}" data-s="${TODOS}" title="Ver todos los salones juntos">Todos</button>` : '') + salones.map((s) => `<button class="${s.nombre === sector ? 'on' : ''}" data-s="${esc(s.nombre)}">${esc(s.nombre)}</button>`).join('') : '';
      $$('#ps-sec button').forEach((b) => (b.onclick = () => { sector = b.dataset.s; localStorage.setItem('pos_sector2', sector); pintar(); }));
      const verPlano = editar || (modo === 'plano' && !chico()), lado = verPlano && !editar && window.innerWidth >= 1000;
      $('#sa').className = `pv sa ${editar ? 'editando' : ''} ${verPlano ? 'con-plano' : 'con-mesas'} ${lado ? 'con-lado' : ''}`;
      $$('#sa-modo button').forEach((x) => x.classList.toggle('on', x.dataset.modo === modo));
      if (!editar) pintarTablero(); else $('#sa-est').innerHTML = '';
      if (!verPlano) { $('#sa-lado').innerHTML = ''; pintarListas(false); } else { $('#sa-mesas').innerHTML = ''; if (lado) pintarListas(true); else $('#sa-lado').innerHTML = ''; }
      $('#sa-caja').innerHTML = editar ? '' : avisoCaja(datos.caja_abierta); enlazarAviso($('#sa-caja'), cargar);
      const pal = $('#ps-pal'); pal.hidden = !editar;
      if (editar) {
        pal.innerHTML = `<div class="sa-ed"><b>Editando el plano</b><button class="btn" id="sa-fin">Terminar</button></div><div class="pp-g"><small>Mesas</small><button data-m="CUAD"><i class="ic-cuad"></i>Cuadrada</button><button data-m="RED"><i class="ic-red"></i>Redonda</button><button data-m="RECT"><i class="ic-rect"></i>Rectangular</button><button data-barra="1"><i class="ic-barra"></i>Barra con banquetas</button></div>
          <div class="pp-g"><small>Elementos</small>${Object.keys(TAM_EL).map((t) => `<button data-e="${t}"><i class="ic-${t.toLowerCase()}"></i>${ICON[t]}</button>`).join('')}</div>
          <div class="pp-g"><small>Salón «${esc(sector)}»</small><button data-s="nuevo">+ Nuevo salón</button><button data-s="ren">Renombrar</button><select data-s="alto" title="Largo del plano">${[[40, 'Plano ancho'], [56, 'Plano normal'], [75, 'Plano alto'], [100, 'Plano cuadrado'], [140, 'Plano muy alto']].map(([v, t]) => `<option value="${v}" ${v === salonAct().alto ? 'selected' : ''}>${t}</option>`).join('')}</select><button data-s="borrar" class="pp-del">Borrar salón</button></div>
          <p class="muted pp-ayuda">Arrastrá para mover · tirá de la esquina ◢ para cambiar el tamaño · tocá un elemento para editarlo, girarlo o borrarlo.</p>`;
        $('#sa-fin', pal).onclick = () => editarPlano(false);
        $$('[data-m]', pal).forEach((b) => (b.onclick = () => conCarga(b, async () => { const f = b.dataset.m; await C.api('/api/pos/mesas', { method: 'POST', body: { sucursal_id: P.suc, sector, forma: f, nombre: proximoNombre(), x: 44, y: 40, capacidad: f === 'RECT' ? 6 : f === 'RED' ? 4 : 4 } }); await cargar(); })));
        $$('[data-e]', pal).forEach((b) => (b.onclick = () => conCarga(b, async () => { const t = b.dataset.e, [w, h] = TAM_EL[t]; await C.api('/api/pos/plano', { method: 'POST', body: { sucursal_id: P.suc, sector, tipo: t, x: 35, y: 45, w, h, texto: t === 'TEXTO' ? 'Cocina' : t === 'BARRA' ? 'Barra' : null } }); await cargar(); })));
        $('[data-barra]', pal).onclick = () => nuevaBarra();
        $('[data-s="nuevo"]', pal).onclick = async () => { const n = await pedir('Nuevo salón', { label: 'Nombre (ej.: Patio, Terraza, Planta alta)' }); if (n) conCarga(null, async () => { await C.api('/api/pos/salones', { method: 'POST', body: { sucursal_id: P.suc, nombre: n } }); sector = n; localStorage.setItem('pos_sector2', n); await cargar(); }); };
        $('[data-s="ren"]', pal).onclick = async () => { const n = await pedir('Renombrar salón', { valor: sector }); if (n && n !== sector) conCarga(null, async () => { await C.api('/api/pos/salones', { method: 'PUT', body: { sucursal_id: P.suc, nombre: sector, nuevo: n } }); sector = n; localStorage.setItem('pos_sector2', n); await cargar(); }); };
        $('[data-s="alto"]', pal).onchange = (e) => conCarga(null, async () => { await C.api('/api/pos/salones', { method: 'PUT', body: { sucursal_id: P.suc, nombre: sector, alto: Number(e.target.value) } }); await cargar(); });
        $('[data-s="borrar"]', pal).onclick = () => { if (!confirm(`¿Borrar el salón «${sector}» con todas sus mesas y elementos?`)) return; conCarga(null, async () => { await C.api(`/api/pos/salones?suc=${P.suc}&nombre=${encodeURIComponent(sector)}`, { method: 'DELETE' }); sector = ''; await cargar(); }); };
      }
      const caja = (o) => `left:${o.x}%;top:${o.y}%;--w:${o.w};--h:${o.h};--m:${Math.min(o.w, o.h)}`;
      const htmlPlano = (sec) => {
        const mesas = datos.mesas.filter((m) => m.sector === sec).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
        const elems = datos.plano.filter((e) => e.sector === sec);
        return elems.map((e) => `<div class="ps-el el-${e.tipo.toLowerCase()} ${e.h > e.w ? 'vert' : ''}" data-e="${e.id}" style="${caja(e)}">${e.texto && ['TEXTO', 'BARRA'].includes(e.tipo) ? `<span>${esc(e.texto)}</span>` : ''}${editar ? '<b class="ps-rs"></b>' : ''}</div>`).join('')
        + mesas.map((m) => {
          const v = ventaDe(m), est = estado(v), chica = m.forma === 'BANQ' || Math.min(m.w, m.h) < 6;
          return `<button class="ps-mesa sm-${est} f-${m.forma.toLowerCase()} ${chica ? 'chica' : ''} ${!editar && !pasa(m) ? 'tenue' : ''}" data-id="${m.id}" style="${caja(m)};--c:${EST[est][2]}" title="Mesa ${esc(m.nombre)}${v ? ` · ${pesos(v.total)} · ${durTxt(minutos(v.abierta_en))}${v.mozo ? ` · ${esc(v.mozo)}` : ''}` : ` · ${m.capacidad} lugares`}">
            <b>${esc(m.nombre)}</b>${v ? `<span class="m-tot">${v.total ? corta(v.total) : '—'}</span><span class="m-info">${durTxt(minutos(v.abierta_en))}</span>` : ''}${editar ? '<b class="ps-rs"></b>' : ''}</button>`;
        }).join('')
        + (!mesas.length && !elems.length ? `<p class="muted ps-vacio">Todavía no hay nada en «${esc(sec)}».${puede('posConfig') ? (editar ? ' Agregá mesas y elementos con los botones de arriba.' : ' Tocá ⋯ y <b>Editar el plano</b> para armarlo.') : ''}</p>` : '');
      };
      const cont = $('#ps-plano');
      if (!verPlano) cont.innerHTML = '';
      else if (todos) {
        cont.className = 'ps-todos'; cont.style.removeProperty('--alto');
        const conAlgo = salones.filter((s) => datos.mesas.some((m) => m.sector === s.nombre) || datos.plano.some((e) => e.sector === s.nombre));
        cont.innerHTML = (conAlgo.length ? conAlgo : salones).map((s) => {
          const ms = datos.mesas.filter((m) => m.sector === s.nombre), oc = ms.filter((m) => ventaDe(m)).length;
          const plata = ms.reduce((t, m) => t + Number((ventaDe(m) || {}).total || 0), 0);
          return `<section class="ps-tsal"><header><button class="ps-tsal-n" data-s="${esc(s.nombre)}" title="Ver solo este salón">${esc(s.nombre)} ›</button><span class="muted">${oc}/${ms.length} ocupadas${plata ? ` · <b>${pesos(Math.round(plata))}</b>` : ''}</span></header>
            <div class="ps-plano" style="--alto:${s.alto || 56}">${htmlPlano(s.nombre)}</div></section>`;
        }).join('');
        $$('.ps-tsal-n', cont).forEach((b) => (b.onclick = () => { sector = b.dataset.s; localStorage.setItem('pos_sector2', sector); pintar(); }));
        $$('.ps-mesa', cont).forEach((b) => { const m = datos.mesas.find((x) => x.id === Number(b.dataset.id)); b.onclick = () => abrirMesa(m, ventaDe(m)); });
      } else {
        const plano = cont; plano.className = 'ps-plano'; plano.classList.toggle('editando', editar);
        plano.style.setProperty('--alto', salonAct().alto);
        plano.innerHTML = htmlPlano(sector);
        $$('.ps-mesa', plano).forEach((b) => {
          const m = datos.mesas.find((x) => x.id === Number(b.dataset.id));
          if (editar) arrastrable(b, m, plano, `/api/pos/mesas/${m.id}`, () => editarMesa(m)); else b.onclick = () => abrirMesa(m, ventaDe(m));
        });
        if (editar) $$('.ps-el', plano).forEach((d) => { const e = datos.plano.find((x) => x.id === Number(d.dataset.e)); arrastrable(d, e, plano, `/api/pos/plano/${e.id}`, () => editarElemento(e)); });
      }
      let chip = $('#ps-onl'); if (!chip) { chip = document.createElement('a'); chip.id = 'ps-onl'; chip.className = 'ps-onl'; chip.href = '#/online'; $('.sa .pv-cab').insertBefore(chip, $('#sa-modo')); }
      chip.hidden = !datos.online_nuevos; chip.textContent = `${datos.online_nuevos} pedido${datos.online_nuevos === 1 ? '' : 's'} online`;
      if (datos.online_nuevos > (P.onlVistos || 0)) beep(); P.onlVistos = datos.online_nuevos;
      const otras = datos.ventas.filter((v) => !v.mesa_id);
      $('#ps-otras').innerHTML = otras.length && !editar ? `<div class="sa-otras">${otras.map((v) => `<button data-v="${v.id}">${VIC.svg(v.tipo === 'DELIVERY' ? 'ENVIOS' : 'a_pos', 30)}<span><b>${esc(lugar(v))}</b><small>${pesos(v.total)}${v.listos ? ' · listo' : v.estado === 'CUENTA' ? ' · pidió la cuenta' : ''}</small></span></button>`).join('')}</div>` : '';
      $$('#ps-otras [data-v]').forEach((b) => (b.onclick = () => irA(datos.ventas.find((x) => x.id === Number(b.dataset.v)).tipo === 'DELIVERY' ? 'delivery' : 'mostrador', `v=${b.dataset.v}`)));
      ajustar();
    }
    // Que entren todas las mesas en la pantalla, sin desplazar: achica los planos según el alto libre
    function ajustar() {
      const cont = $('#ps-plano'); if (!cont || !datos || !cont.offsetParent) return;
      const libreH = Math.max(window.innerHeight - (cont.getBoundingClientRect().top + window.scrollY) - 14, 420);
      const W = cont.parentElement.clientWidth, celu = window.innerWidth <= 700;
      const planos = cont.classList.contains('ps-todos') ? $$('.ps-tsal', cont) : [];
      cont.style.width = ''; cont.style.gridTemplateColumns = '';
      if (celu) {
        // En el celular las mesas van en cuadrícula: elijo cuántas columnas para que entren todas
        const grupos = planos.length ? planos.map((sec) => $$('.ps-mesa', sec).length) : [$$('.ps-mesa', cont).length];
        const cab = planos.length ? 34 : 0, gap = 8, pad = 20;
        let cols = 3;
        for (let c = 3; c <= 8; c++) { cols = c; const cel = (W - pad - gap * (c - 1)) / c; const tot = grupos.reduce((t, n) => t + cab + pad + Math.ceil(n / c) * (cel + gap), 0) + (grupos.length - 1) * 12; if (tot <= libreH) break; }
        const pls = planos.length ? planos.map((sec) => $('.ps-plano', sec)) : [cont];
        pls.forEach((pl) => { pl.style.setProperty('--cols', cols); pl.classList.add('ps-ajust'); pl.style.width = ''; });
        cont.style.gridTemplateColumns = '';
        return;
      }
      if (!planos.length) {
        const alto = Number(cont.style.getPropertyValue('--alto')) || 56;
        cont.style.width = `${Math.min(W, Math.max(640, (libreH * 100) / alto))}px`;
        return;
      }
      // Varios salones: dos por fila y la página baja; achicarlos para que entren todos los deja ilegibles
      cont.style.gridTemplateColumns = `repeat(${W >= 640 ? Math.min(2, planos.length) : 1}, minmax(0, 1fr))`;
    }
    function proximoNombre() { const nums = datos.mesas.map((m) => Number(m.nombre)).filter(Number.isFinite); return String((nums.length ? Math.max(...nums) : 0) + 1); }
    // Arrastrar (mover) y tirar de la esquina (tamaño). Las medidas: x/y en % del plano, w/h en % del ancho del plano.
    function arrastrable(el, o, plano, url, alTocar) {
      let ini = null, modo = null, movio = false;
      el.onpointerdown = (e) => { e.preventDefault(); modo = e.target.classList.contains('ps-rs') ? 'tam' : 'mover'; ini = { x: e.clientX, y: e.clientY, ox: o.x, oy: o.y, ow: o.w, oh: o.h }; movio = false; el.setPointerCapture(e.pointerId); el.classList.add('arrastrando'); };
      el.onpointermove = (e) => {
        if (!ini) return; const r = plano.getBoundingClientRect();
        const dx = (e.clientX - ini.x) / r.width * 100, dy = (e.clientY - ini.y) / r.height * 100, dwx = (e.clientX - ini.x) / r.width * 100, dwy = (e.clientY - ini.y) / r.width * 100;
        if (Math.abs(e.clientX - ini.x) + Math.abs(e.clientY - ini.y) > 4) movio = true;
        const pas = (v) => Math.round(v * 2) / 2; // grilla de medio punto
        if (modo === 'mover') { o.x = Math.max(0, Math.min(98, pas(ini.ox + dx))); o.y = Math.max(0, Math.min(98, pas(ini.oy + dy))); el.style.left = o.x + '%'; el.style.top = o.y + '%'; }
        else { o.w = Math.max(0.5, Math.min(100, pas(ini.ow + dwx))); o.h = Math.max(0.5, Math.min(100, pas(ini.oh + dwy))); if (el.classList.contains('f-red') || el.classList.contains('f-banq') || el.classList.contains('f-cuad')) { const l = Math.max(o.w, o.h); o.w = l; o.h = l; } el.style.setProperty('--w', o.w); el.style.setProperty('--h', o.h); el.style.setProperty('--m', Math.min(o.w, o.h)); }
      };
      el.onpointerup = async () => {
        if (!ini) return; ini = null; el.classList.remove('arrastrando');
        if (!movio) return alTocar();
        try { await C.api(url, { method: 'PUT', body: { x: o.x, y: o.y, w: o.w, h: o.h } }); } catch (err) { C.toast(err.message, true); cargar(); }
      };
    }
    function editarMesa(m) {
      const md = C.modal(`<h2>${m.id ? 'Mesa ' + esc(m.nombre) : 'Nueva mesa'}</h2>
        <div class="row"><div class="f"><label>Número / nombre</label><input id="em-n" value="${esc(m.nombre)}" maxlength="20"></div><div class="f"><label>Salón</label><select id="em-s">${datos.salones.map((s) => `<option ${s.nombre === m.sector ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div></div>
        <div class="row" style="margin-top:10px"><div class="f"><label>Forma</label><select id="em-f"><option value="CUAD">Cuadrada</option><option value="RED">Redonda</option><option value="RECT">Rectangular</option><option value="BANQ">Banqueta de barra</option></select></div><div class="f s"><label>Lugares</label><input id="em-c" type="number" min="1" max="40" value="${m.capacidad}"></div></div>
        <div class="row" style="margin-top:10px"><div class="f s"><label>Ancho</label><input id="em-w" type="number" step="0.5" min="2" max="60" value="${m.w}"></div><div class="f s"><label>Alto</label><input id="em-h" type="number" step="0.5" min="2" max="60" value="${m.h}"></div><div class="f"><label>&nbsp;</label><button class="btn sec" id="em-gir" type="button">↻ Girar 90°</button></div></div>
        <div class="form-actions"><button class="btn danger" id="em-del">Quitar mesa</button><button class="btn ghost" id="em-dup">Duplicar</button><span style="flex:1"></span><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="em-ok">Guardar</button></div>`);
      $('#em-f', md).value = m.forma;
      $('#em-gir', md).onclick = () => { const w = $('#em-w', md).value; $('#em-w', md).value = $('#em-h', md).value; $('#em-h', md).value = w; };
      $('#em-f', md).onchange = (e) => { const t = { CUAD: [8, 8], RED: [8, 8], RECT: [15, 8], BANQ: [4, 4] }[e.target.value]; $('#em-w', md).value = t[0]; $('#em-h', md).value = t[1]; if (e.target.value === 'BANQ') $('#em-c', md).value = 1; };
      $('#em-ok', md).onclick = () => conCarga($('#em-ok', md), async () => {
        const b = { nombre: $('#em-n', md).value, sector: $('#em-s', md).value, forma: $('#em-f', md).value, capacidad: $('#em-c', md).value, w: $('#em-w', md).value, h: $('#em-h', md).value };
        await C.api(`/api/pos/mesas/${m.id}`, { method: 'PUT', body: b }); C.closeModal(); cargar();
      });
      $('#em-dup', md).onclick = () => conCarga($('#em-dup', md), async () => { await C.api('/api/pos/mesas', { method: 'POST', body: { ...m, sucursal_id: P.suc, nombre: proximoNombre(), x: Math.min(95, m.x + 4), y: Math.min(92, m.y + 4) } }); C.closeModal(); cargar(); });
      $('#em-del', md).onclick = () => conCarga($('#em-del', md), async () => { await C.api(`/api/pos/mesas/${m.id}`, { method: 'PUT', body: { activa: false } }); C.closeModal(); cargar(); });
    }
    function editarElemento(e) {
      const md = C.modal(`<h2>${ICON[e.tipo]}</h2>
        ${['TEXTO', 'BARRA'].includes(e.tipo) ? `<label>Texto</label><input id="ee-t" value="${esc(e.texto || '')}" maxlength="60">` : ''}
        <div class="row" style="margin-top:10px"><div class="f"><label>Tipo</label><select id="ee-ti">${Object.keys(ICON).map((t) => `<option value="${t}" ${t === e.tipo ? 'selected' : ''}>${ICON[t]}</option>`).join('')}</select></div><div class="f s"><label>Largo</label><input id="ee-w" type="number" step="0.5" value="${e.w}"></div><div class="f s"><label>Grosor</label><input id="ee-h" type="number" step="0.5" value="${e.h}"></div></div>
        <div class="form-actions"><button class="btn danger" id="ee-del">Borrar</button><button class="btn ghost" id="ee-dup">Duplicar</button><button class="btn sec" id="ee-gir">↻ Girar 90°</button><span style="flex:1"></span><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="ee-ok">Guardar</button></div>`);
      const guardar = (extra = {}) => C.api(`/api/pos/plano/${e.id}`, { method: 'PUT', body: { tipo: $('#ee-ti', md).value, texto: $('#ee-t', md) ? $('#ee-t', md).value : e.texto, w: $('#ee-w', md).value, h: $('#ee-h', md).value, ...extra } });
      $('#ee-ok', md).onclick = () => conCarga($('#ee-ok', md), async () => { await guardar(); C.closeModal(); cargar(); });
      $('#ee-gir', md).onclick = () => conCarga($('#ee-gir', md), async () => { await guardar({ w: $('#ee-h', md).value, h: $('#ee-w', md).value }); C.closeModal(); cargar(); });
      $('#ee-dup', md).onclick = () => conCarga($('#ee-dup', md), async () => { await C.api('/api/pos/plano', { method: 'POST', body: { ...e, sucursal_id: P.suc, x: Math.min(95, e.x + 3), y: Math.min(95, e.y + 5) } }); C.closeModal(); cargar(); });
      $('#ee-del', md).onclick = () => conCarga($('#ee-del', md), async () => { await C.api(`/api/pos/plano/${e.id}`, { method: 'DELETE' }); C.closeModal(); cargar(); });
    }
    function nuevaBarra() {
      const md = C.modal(`<h2>Barra con banquetas</h2><p class="muted">Cada banqueta funciona como una mesa (se le carga el pedido y se cobra aparte).</p>
        <div class="row"><div class="f s"><label>Banquetas</label><input id="nb-n" type="number" min="1" max="30" value="8"></div><div class="f s"><label>Prefijo</label><input id="nb-p" value="B" maxlength="6"></div><div class="f"><label>Texto de la barra</label><input id="nb-t" value="Barra"></div></div>
        <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="nb-ok">Crear</button></div>`);
      $('#nb-ok', md).onclick = () => conCarga($('#nb-ok', md), async () => { await C.api('/api/pos/barra', { method: 'POST', body: { sucursal_id: P.suc, sector, asientos: $('#nb-n', md).value, prefijo: $('#nb-p', md).value, texto: $('#nb-t', md).value, x: 10, y: 8, alto: salonAct().alto } }); C.closeModal(); cargar(); });
    }
    async function abrirMesa(m, v) {
      if (v) return irA('salon', `v=${v.id}`);
      if (!puede('posVender')) return C.toast('No tenés permiso para abrir mesas', true);
      if (!(await conCaja())) return;
      if (m.forma === 'BANQ') return conCarga(null, async () => { const r = await C.api('/api/pos/ventas', { method: 'POST', body: { sucursal_id: P.suc, tipo: 'SALON', mesa_id: m.id, comensales: 1 } }); irA('salon', `v=${r.id}`); });
      const md = C.modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><div class="pv-fc" style="--c:#fbe0a0"><div class="pv-fi">${VIC.svg('mesa', 66)}</div><div><h2>Mesa ${esc(m.nombre)}</h2><small>${esc(m.sector)} · ${m.capacidad} lugares</small></div></div>
        <h3 class="pv-h">¿Cuántas personas?</h3><div class="sa-num">${[1, 2, 3, 4, 5, 6, 7, 8].map((k) => `<button data-n="${k}" class="${k === m.capacidad ? 'on' : ''}">${k}</button>`).join('')}</div>
        <div class="sa-otra"><input id="am-n" type="number" min="1" max="99" inputmode="numeric" placeholder="Otra cantidad" aria-label="Otra cantidad"><button class="btn sec" id="am-ok">Abrir</button></div>`);
      md.parentElement.classList.add('pv-hoja');
      const abrir = (k) => conCarga(null, async () => { const r = await C.api('/api/pos/ventas', { method: 'POST', body: { sucursal_id: P.suc, tipo: 'SALON', mesa_id: m.id, comensales: k } }); C.closeModal(); irA('salon', `v=${r.id}`); });
      $$('[data-n]', md).forEach((b) => (b.onclick = () => abrir(Number(b.dataset.n))));
      $('#am-ok', md).onclick = () => abrir(Number($('#am-n', md).value) || m.capacidad);
    }
    await cargar();
    vivo(main.firstElementChild, async () => { if (!editar) await cargar(); });
  }
  async function nuevaMostrador(volver) {
    if (!puede('posVender')) return C.toast('No tenés permiso para vender', true);
    if (!(await conCaja())) return;
    const r = await C.api('/api/pos/ventas', { method: 'POST', body: { sucursal_id: P.suc, tipo: 'MOSTRADOR' } }).catch((e) => C.toast(e.message, true));
    if (r) irA(volver === 'salon' ? 'mostrador' : volver, `v=${r.id}`);
  }

  // =====================================================================
  // EDITOR DE VENTA (mozo / cajero): carta + pedido
  // =====================================================================
  async function editorVenta(main, id, volver) {
    await inicio();
    let v = await C.api(`/api/pos/ventas/${id}`);
    if (v.sucursal_id !== P.suc) { P.suc = v.sucursal_id; }
    let cat = await catalogo(false, v.tipo);
    let catSel = localStorage.getItem('pos_cat') || '', busca = '', tab = 'carta';
    let cola = Promise.resolve();
    main.innerHTML = `<div class="ps-ed">
      <div class="ps-ed-top"><button class="btn ghost" id="ed-volver">← ${volver === 'salon' ? 'Salón' : volver === 'delivery' ? 'Delivery' : volver === 'ventas' ? 'Ventas' : 'Mostrador'}</button><div id="ed-tit" class="ps-ed-tit"></div></div><div id="ed-caja"></div>
      <div class="ps-ed-tabs"><button data-t="carta" class="on">Carta</button><button data-t="pedido">Pedido <b id="ed-n"></b></button></div>
      <div class="ps-ed-body">
        <section class="ps-carta"><div class="ps-busca"><input id="ed-q" placeholder="Buscar producto…" autocomplete="off"><select id="ed-carta" class="ps-carta-sel" hidden aria-label="Carta"></select></div><div class="ps-cats" id="ed-cats"></div><div class="ps-cats ps-subcats" id="ed-subs" hidden></div><div class="ps-prods" id="ed-prods"></div></section>
        <section class="ps-pedido"><button class="ed-mas-prod" id="ed-seguir">+ Agregar productos</button><div id="ed-lineas" class="ps-lineas"></div><div id="ed-tot" class="ps-tot"></div><div id="ed-acc" class="ps-acc"></div></section>
      </div><div class="ed-barra" id="ed-barra"></div></div>`;
    const raiz = main.firstElementChild;
    $('#ed-volver').onclick = () => irA(volver === 'ventas' ? 'ventas' : volver);
    const verTab = (t) => { tab = t; $$('.ps-ed-tabs button').forEach((x) => x.classList.toggle('on', x.dataset.t === t)); raiz.dataset.tab = t; };
    $$('.ps-ed-tabs button').forEach((b) => (b.onclick = () => verTab(b.dataset.t))); $('#ed-seguir').onclick = () => verTab('carta');
    raiz.dataset.tab = tab;
    $('#ed-q').oninput = (e) => { busca = e.target.value.trim().toLowerCase(); pintarProds(); };
    // Selector de carta (si el local tiene cartas)
    const pintarSelCarta = () => {
      const sel = $('#ed-carta'); if (!sel) return;
      sel.hidden = !(cat.cartas && cat.cartas.length);
      sel.innerHTML = (cat.cartas || []).map((c) => `<option value="${c.id}" ${cat.carta && cat.carta.id === c.id ? 'selected' : ''}>📋 ${esc(c.nombre)}</option>`).join('') + `<option value="todo" ${cat.carta ? '' : 'selected'}>Todo el catálogo</option>`;
      sel.onchange = async () => { cat = await catalogo(true, v.tipo, sel.value); catSel = ''; pintarSelCarta(); pintarCats(); pintarProds(); };
    };
    pintarSelCarta();
    const abierta = () => ['ABIERTA', 'CUENTA'].includes(v.estado);
    const ORDEN_CAT = ['ENTRANTES', 'PRINCIPAL', 'POSTRE', 'BEBIDAS', 'EVENTOS', 'ENVIOS', 'OTROS'];
    const arribaDe = (c) => c.split(' / ')[0], enCat = (c) => !catSel || c === catSel || c.startsWith(catSel + ' / ');
    function pintarCats() {
      if (catSel && !cat.categorias.some((c) => c.nombre === catSel || arribaDe(c.nombre) === catSel)) catSel = '';
      const pos = (x) => { const i = ORDEN_CAT.indexOf(x); return i < 0 ? 99 : i; }, sel = catSel ? arribaDe(catSel) : '';
      const tops = [...new Set(cat.categorias.map((c) => arribaDe(c.nombre)))].sort((x, y) => pos(x) - pos(y));
      const subs = sel ? cat.categorias.filter((c) => c.nombre.startsWith(sel + ' / ')) : [];
      const bot = (n, txt, on, color) => `<button class="${on ? 'on' : ''}" data-c="${esc(n)}" ${color ? `style="--cc:${color}"` : ''}>${esc(txt)}</button>`;
      const conDib = (n, txt, on, ico, col) => `<button class="ed-cat ${on ? 'on' : ''}" data-c="${esc(n)}" style="--c:${col}">${VIC.svg(ico, 34)}<span>${esc(txt)}</span></button>`;
      const col = (n) => (cat.categorias.find((c) => c.nombre === n) || {}).color;
      $('#ed-cats').innerHTML = conDib('', 'Todo', !catSel, 'a_pos', '#e6ddcd') + tops.map((n) => (ORDEN_CAT.includes(n) ? conDib(n, n, n === sel, VIC.cat(n), VIC.color(n)) : conDib(n, n, n === sel, VIC.sub(n, 'OTROS'), '#e6ddcd'))).join('');
      $('#ed-subs').hidden = subs.length < 2;
      $('#ed-subs').innerHTML = subs.length < 2 ? '' : bot(sel, 'Todas', catSel === sel) + subs.map((c) => bot(c.nombre, c.nombre.slice(sel.length + 3), c.nombre === catSel, c.color)).join('');
      ['#ed-cats', '#ed-subs'].forEach((k) => { const c = $(k), on = $('.on', c); if (on) c.scrollLeft = on.offsetLeft - c.offsetLeft - 40; });
      $$('#ed-cats button, #ed-subs button').forEach((b) => (b.onclick = () => { catSel = b.dataset.c; localStorage.setItem('pos_cat', catSel); pintarCats(); pintarProds(); }));
    }
    function pintarProds() {
      const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      const q = norm(busca);
      const lista = cat.productos.filter((p) => (q ? norm(p.nombre).includes(q) || p.codigo_barras === busca : enCat(p.categoria))).slice(0, 300);
      const color = new Map(cat.categorias.map((c) => [c.nombre, c.color]));
      // Las opciones de un mismo producto (simple / doble, pinta / jarra) van en un solo botón
      const vistos = new Set(), tiles = [];
      lista.forEach((p) => { if (!p.grupo || !p.variante) return tiles.push({ p }); if (vistos.has(p.grupo)) return; vistos.add(p.grupo); const vs = cat.productos.filter((x) => x.grupo === p.grupo && x.variante).sort((a, b) => a.precio - b.precio || a.id - b.id); tiles.push(vs.length > 1 ? { p, vs } : { p }); });
      const cc = (p) => (color.get(p.categoria) ? `style="--cc:${color.get(p.categoria)}"` : '');
      const dib = (p, g) => `<em style="--c:${VIC.color(arribaDe(p.categoria))}">${VIC.svg(VIC.de({ nombre: g || p.nombre, categoria: p.categoria, tipo: 'PRODUCTO', grupo: !!g }), 34)}</em>`;
      $('#ed-prods').innerHTML = tiles.length ? tiles.map(({ p, vs }) => (vs ? `<button class="ps-prod ed-p ps-var" data-g="${esc(p.grupo)}" data-ids="${vs.map((x) => x.id).join()}">${dib(p, p.grupo)}<span>${esc(p.grupo)}</span><b>${pesos(vs[0].precio)} a ${pesos(vs[vs.length - 1].precio)}</b></button>` : `<button class="ps-prod ed-p" data-p="${p.id}" data-ids="${p.id}">${dib(p)}<span>${esc(p.nombre)}</span><b>${pesos(p.precio)}</b></button>`)).join('')
        : `<p class="muted">${cat.productos.length ? 'Sin resultados.' : 'No hay productos con precio en esta sucursal. Cargalos en Productos.'}</p>`;
      marcarCant();
      const elegir = (g, nota) => { const vs = tiles.find((t) => t.vs && t.p.grupo === g).vs;
        const md = C.modal(`<h2>${esc(g)}</h2><div class="ps-ops">${vs.map((x) => `<button data-op="${x.id}"><span>${esc(x.variante)}</span><b>${pesos(x.precio)}</b></button>`).join('')}</div><div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button></div>`);
        $$('[data-op]', md).forEach((b) => (b.onclick = () => { C.closeModal(); (nota ? agregarConNota : agregar)(Number(b.dataset.op)); })); };
      $$('#ed-prods .ps-prod').forEach((b) => { const g = b.dataset.g; b.onclick = () => (g ? elegir(g) : agregar(Number(b.dataset.p))); b.oncontextmenu = (e) => { e.preventDefault(); if (g) elegir(g, true); else agregarConNota(Number(b.dataset.p)); }; });
    }
    // Cuántos hay cargados sin enviar, sobre cada producto
    function marcarCant() {
      const n = new Map(); if (abierta()) v.items.filter((i) => i.estado === 'PENDIENTE').forEach((i) => n.set(i.producto_id, (n.get(i.producto_id) || 0) + Number(i.cantidad)));
      $$('#ed-prods [data-ids]').forEach((x) => { const t = x.dataset.ids.split(',').reduce((a, k) => a + (n.get(Number(k)) || 0), 0); let u = x.querySelector(':scope > u'); if (!t) { if (u) u.remove(); } else { if (!u) { u = document.createElement('u'); x.appendChild(u); } u.textContent = cant(t); } x.classList.toggle('tiene', !!t); });
    }
    const trasCaja = async () => { v = await C.api(`/api/pos/ventas/${id}`); pintarPedido(); };
    async function agregar(pid, nota = null, cantidad = 1) {
      if (!abierta()) return C.toast('La venta ya está cerrada', true);
      if (!v.caja_abierta) { if (!(await conCaja())) return; v.caja_abierta = true; }
      const el = $(`[data-p="${pid}"]`); if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
      cola = cola.then(async () => { try { v = await C.api(`/api/pos/ventas/${id}/items`, { method: 'POST', body: { items: [{ producto_id: pid, cantidad, nota, carta_id: cat.carta ? cat.carta.id : null }] } }); pintarPedido(); } catch (e) { C.toast(e.message, true); } });
    }
    async function agregarConNota(pid) { const nota = await pedir('Nota para cocina', { label: 'Ej.: sin cebolla, bien cocida, para compartir', requerido: false }); if (nota !== null) agregar(pid, nota || null); }
    function pintarPedido() {
      $('#ed-caja').innerHTML = abierta() ? avisoCaja(v.caja_abierta) : ''; enlazarAviso($('#ed-caja'), trasCaja);
      const lineas = v.items.filter((i) => i.estado !== 'ANULADO' || i.enviado_en);
      const pend = v.items.filter((i) => i.estado === 'PENDIENTE');
      $('#ed-n').textContent = v.items.filter((i) => i.estado !== 'ANULADO').reduce((a, i) => a + i.cantidad, 0) || '';
      $('#ed-tit').innerHTML = `<b>${esc(lugar(v))}</b> <span class="muted">· venta ${v.numero}${v.comensales ? ` · ${v.comensales} pers.` : ''}${v.mozo ? ` · ${esc(v.mozo)}` : ''}</span>
        ${v.estado === 'CUENTA' ? '<span class="badge ps-b-cuenta">Cuenta pedida</span>' : v.estado === 'CERRADA' ? '<span class="badge ps-b-ok">Cobrada</span>' : v.estado === 'ANULADA' ? '<span class="badge ps-b-anul">Anulada</span>' : ''}
        ${v.tipo === 'DELIVERY' ? `<div class="ps-del-info">📞 ${esc(v.telefono || '-')} · 📍 ${esc(v.direccion || '-')}${v.repartidor ? ` · 🛵 ${esc(v.repartidor)}` : ''} · <b>${DEL_LBL[v.delivery_estado] || ''}</b></div>` : ''}
        ${v.cliente ? `<div class="ps-del-info">👤 ${esc(v.cliente)}</div>` : ''}${v.nota ? `<div class="ps-del-info">📝 ${esc(v.nota)}</div>` : ''}`;
      let com = null;
      $('#ed-lineas').innerHTML = lineas.length ? lineas.map((i) => {
        const sep = i.comanda !== com && i.estado !== 'PENDIENTE' ? `<div class="ps-com">Comanda ${i.comanda} · ${hora(i.enviado_en)}</div>` : ''; if (i.estado !== 'PENDIENTE') com = i.comanda;
        const est = { PENDIENTE: '<i class="e-pend">sin enviar</i>', ENVIADO: '<i class="e-env">en preparación</i>', LISTO: '<i class="e-listo">🔔 listo</i>', ENTREGADO: '', ANULADO: '<i class="e-anul">anulado</i>' }[i.estado];
        return `${sep}<div class="ps-linea ${i.estado.toLowerCase()}" data-i="${i.id}">${i.estado === 'PENDIENTE' && abierta() ? `<span class="l-q"><button data-mn="${i.id}" aria-label="Uno menos">−</button><b>${cant(i.cantidad)}</b><button data-mx="${i.id}" aria-label="Uno más">+</button></span>` : `<span class="l-c">${cant(i.cantidad)}</span>`}<span class="l-n">${esc(i.nombre)}${i.nota ? `<small>» ${esc(i.nota)}</small>` : ''}${est}${i.cortesia ? '<i class="e-cort">cortesía</i>' : ''}</span><span class="l-p">${i.cortesia || i.estado === 'ANULADO' ? '<s>' + pesos(i.cantidad * i.precio) + '</s>' : pesos(i.cantidad * i.precio)}</span></div>`;
      }).join('') : '<p class="muted ps-vacio">Tocá productos de la carta para cargar el pedido.</p>';
      const mover = (id2, d) => { const it = v.items.find((x) => x.id === id2); if (!it) return; const c2 = Number(it.cantidad) + d; cola = cola.then(async () => { try { v = c2 > 0 ? await C.api(`/api/pos/items/${id2}`, { method: 'PUT', body: { cantidad: c2 } }) : await C.api(`/api/pos/items/${id2}`, { method: 'DELETE' }); pintarPedido(); } catch (e) { C.toast(e.message, true); } }); };
      $$('#ed-lineas [data-mn]').forEach((x) => (x.onclick = (e) => { e.stopPropagation(); mover(Number(x.dataset.mn), -1); })); $$('#ed-lineas [data-mx]').forEach((x) => (x.onclick = (e) => { e.stopPropagation(); mover(Number(x.dataset.mx), 1); }));
      marcarCant();
      // Barra de abajo en el celular: total a la vista y enviar sin cambiar de pantalla
      const np = pend.reduce((a, i) => a + Number(i.cantidad), 0), nt = v.items.filter((i) => i.estado !== 'ANULADO').reduce((a, i) => a + Number(i.cantidad), 0);
      $('#ed-barra').innerHTML = abierta() ? `<button class="eb-ver" id="eb-ver"><small>${nt ? `${cant(nt)} ${nt === 1 ? 'producto' : 'productos'}` : 'Pedido vacío'}</small><b>${pesos(v.total)}</b><i>Ver pedido</i></button>${np ? `<button class="btn eb-env" id="eb-env">Enviar ${cant(np)}</button>` : ''}` : '';
      if ($('#eb-ver')) $('#eb-ver').onclick = () => verTab('pedido'); if ($('#eb-env')) $('#eb-env').onclick = () => { const e = $('#ed-env'); if (e) { $('#eb-env').disabled = true; e.click(); } };
      $$('#ed-lineas .ps-linea').forEach((el) => (el.onclick = () => editarLinea(v.items.find((i) => i.id === Number(el.dataset.i)))));
      $('#ed-tot').innerHTML = `${v.descuento ? `<div><span>Subtotal</span><span>${pesos(v.subtotal)}</span></div><div><span>Descuento ${v.descuento_pct}%</span><span>- ${pesos(v.descuento)}</span></div>` : ''}${v.envio ? `<div><span>Envío</span><span>${pesos(v.envio)}</span></div>` : ''}<div class="t"><span>Total</span><b>${pesos(v.total)}</b></div>`;
      const acc = [];
      if (abierta()) {
        if (pend.length) acc.push(`<button class="btn ps-enviar" id="ed-env">Enviar a cocina/barra (${pend.reduce((a, i) => a + i.cantidad, 0)})</button>`);
        if (v.items.some((i) => i.estado === 'LISTO')) acc.push('<button class="btn sec" id="ed-ent">✓ Entregué lo listo</button>');
        acc.push('<button class="btn sec" id="ed-pre">🧾 Precuenta</button>');
        if (puede('posCobrar')) acc.push('<button class="btn ok" id="ed-cob">💵 Cobrar</button>');
        acc.push('<button class="btn sec" id="ed-mas">⋯ Más</button>');
      } else {
        acc.push('<button class="btn sec" id="ed-tk">🖨️ Imprimir ticket</button>');
        if (v.tipo === 'DELIVERY' && v.estado === 'CERRADA' && v.delivery_estado !== 'ENTREGADO') acc.push('<button class="btn" id="ed-dnext">Marcar entregado</button>');
        if (v.estado === 'CERRADA' && puede('posAnular')) acc.push('<button class="btn sec" id="ed-mas">⋯ Más</button>');
      }
      $('#ed-acc').innerHTML = acc.join('');
      const on = (sel, fn) => { const b = $(sel); if (b) b.onclick = () => fn(b); };
      on('#ed-env', (b) => conCarga(b, async () => { await cola; if (!v.caja_abierta && !(await conCaja())) { pintarPedido(); return; } const r = await C.api(`/api/pos/ventas/${id}/enviar`, { method: 'POST' }); v = r.venta; pintarPedido(); C.toast(`Comanda ${r.comanda} enviada${r.impresiones ? ` · ${r.impresiones} impresión(es)` : ''}`); if (volver === 'salon' && window.innerWidth < 900) irA('salon'); }));
      on('#ed-ent', (b) => conCarga(b, async () => { await C.api(`/api/pos/ventas/${id}/entregados`, { method: 'POST' }); v = await C.api(`/api/pos/ventas/${id}`); pintarPedido(); }));
      on('#ed-pre', (b) => conCarga(b, async () => { await cola; const r = await C.api(`/api/pos/ventas/${id}/cuenta`, { method: 'POST', body: { imprimir: tieneImpresoraCaja() } }); v = r.venta; pintarPedido(); if (!r.impreso) imprimirTicket(v, { precuenta: true }); else C.toast('Precuenta enviada a la impresora de caja'); }));
      on('#ed-cob', async () => { await cola; if (!(await conCaja())) return; cobrar(v, async (nv) => { v = nv; pintarPedido(); }); });
      on('#ed-mas', () => menuMas());
      on('#ed-tk', () => imprimirTicket(v));
      on('#ed-dnext', (b) => conCarga(b, async () => { v = await C.api(`/api/pos/ventas/${id}`, { method: 'PUT', body: { delivery_estado: 'ENTREGADO' } }); pintarPedido(); }));
    }
    function editarLinea(i) {
      if (!i) return;
      const md = C.modal(`<h2>${esc(i.nombre)}</h2><p class="muted" style="margin-top:-8px">${pesos(i.precio)} c/u · ${{ PENDIENTE: 'sin enviar', ENVIADO: 'en preparación', LISTO: 'listo', ENTREGADO: 'entregado', ANULADO: 'anulado' }[i.estado]}${i.cargado_por_nombre ? ' · cargó ' + esc(i.cargado_por_nombre) : ''}</p>
        ${i.estado === 'PENDIENTE' ? `<label>Cantidad</label><div class="ps-cant"><button class="btn sec" id="el-m">−</button><input id="el-c" type="number" min="0.5" step="0.5" value="${i.cantidad}" inputmode="decimal"><button class="btn sec" id="el-p">+</button></div>
          <label style="margin-top:12px">Nota para cocina</label><input id="el-n" value="${esc(i.nota || '')}" maxlength="200" placeholder="Ej.: sin sal, punto jugoso">
          <div class="ps-notas">${['Sin sal', 'Sin cebolla', 'Bien cocido', 'Jugoso', 'Para compartir', 'Sale primero', 'Sin hielo'].map((x) => `<button class="btn ghost sm" data-n="${x}">${x}</button>`).join('')}</div>` : i.anulado_motivo ? `<p>Motivo de anulación: ${esc(i.anulado_motivo)}</p>` : ''}
        <div class="form-actions">${i.estado !== 'ANULADO' && abierta() ? `<button class="btn danger" id="el-del">${i.estado === 'PENDIENTE' ? 'Quitar' : 'Anular'}</button>` : ''}
          ${puede('posCobrar') && abierta() && i.estado !== 'ANULADO' ? `<button class="btn sec" id="el-cort">${i.cortesia ? 'Quitar cortesía' : '🎁 Cortesía'}</button>` : ''}
          ${abierta() && i.estado !== 'ANULADO' ? '<button class="btn sec" id="el-rep">+1 igual</button>' : ''}<span style="flex:1"></span><button class="btn ghost" data-close>Cerrar</button>${i.estado === 'PENDIENTE' ? '<button class="btn" id="el-ok">Guardar</button>' : ''}</div>`);
      const c = $('#el-c', md);
      if (c) { $('#el-m', md).onclick = () => { c.value = Math.max(0.5, Number(c.value) - 1); }; $('#el-p', md).onclick = () => { c.value = Number(c.value) + 1; }; $$('[data-n]', md).forEach((b) => (b.onclick = () => { const n = $('#el-n', md); n.value = n.value ? `${n.value}, ${b.dataset.n.toLowerCase()}` : b.dataset.n; })); }
      const hecho = (nv) => { v = nv; C.closeModal(); pintarPedido(); };
      if ($('#el-ok', md)) $('#el-ok', md).onclick = () => conCarga($('#el-ok', md), async () => hecho(await C.api(`/api/pos/items/${i.id}`, { method: 'PUT', body: { cantidad: c.value, nota: $('#el-n', md).value } })));
      if ($('#el-del', md)) $('#el-del', md).onclick = async () => {
        let motivo = '';
        if (i.estado !== 'PENDIENTE') { if (!puede('posAnular')) return C.toast('Para anular algo ya enviado pedíselo al encargado', true); motivo = await pedir(`Anular ${i.nombre}`, { label: 'Motivo (le llega a cocina)', ok: 'Anular' }); if (!motivo) return; }
        conCarga(null, async () => hecho(await C.api(`/api/pos/items/${i.id}?motivo=${encodeURIComponent(motivo)}`, { method: 'DELETE' })));
      };
      if ($('#el-cort', md)) $('#el-cort', md).onclick = () => conCarga($('#el-cort', md), async () => hecho(await C.api(`/api/pos/items/${i.id}`, { method: 'PUT', body: { cortesia: !i.cortesia } })));
      if ($('#el-rep', md)) $('#el-rep', md).onclick = () => { C.closeModal(); if (i.producto_id) agregar(i.producto_id, i.nota); else C.toast('Cargalo de nuevo desde Varios', true); };
    }
    function menuMas() {
      const ab = abierta();
      const ops = [];
      if (ab) {
        if (v.tipo === 'SALON') ops.push(['com', '👥 Comensales'], ['mesa', '↔️ Pasar a otra mesa'], ['mozo', '🧑‍🍳 Cambiar mozo']);
        ops.push(['cli', '👤 Cliente'], ['nota', '📝 Nota de la venta']);
        if (v.tipo === 'DELIVERY') ops.push(['del', '🛵 Datos del delivery']);
        if (puede('posCobrar')) ops.push(['desc', '🏷️ Descuento'], ['varios', '➕ Ítem libre (Varios)']);
        if (v.estado === 'CUENTA') ops.push(['reab', '↩️ Reabrir (seguir pidiendo)']);
        ops.push(['anu', '🗑️ Anular venta']);
      } else if (v.estado === 'CERRADA') ops.push(['anu', '🗑️ Anular venta cobrada']);
      const md = C.modal(`<h2>${esc(lugar(v))}</h2><div class="ps-menu">${ops.map(([k, t]) => `<button class="btn sec" data-k="${k}">${t}</button>`).join('')}</div><div class="form-actions"><button class="btn ghost" data-close>Cerrar</button></div>`);
      const put = async (body) => { v = await C.api(`/api/pos/ventas/${id}`, { method: 'PUT', body }); pintarPedido(); };
      $$('[data-k]', md).forEach((b) => (b.onclick = async () => {
        const k = b.dataset.k; C.closeModal();
        try {
          if (k === 'com') { const n = await pedir('Comensales', { tipo: 'number', valor: v.comensales || 2 }); if (n) await put({ comensales: n }); }
          if (k === 'nota') { const n = await pedir('Nota de la venta', { valor: v.nota || '', requerido: false, label: 'Sale en las comandas' }); if (n !== null) await put({ nota: n }); }
          if (k === 'desc') { const n = await pedir('Descuento (%)', { tipo: 'number', valor: v.descuento_pct || 0 }); if (n !== null) await put({ descuento_pct: n }); }
          if (k === 'reab') { v = await C.api(`/api/pos/ventas/${id}/reabrir`, { method: 'POST' }); pintarPedido(); }
          if (k === 'mesa') elegirMesa();
          if (k === 'mozo') elegirMozo();
          if (k === 'cli') elegirCliente(v, async (c) => put({ cliente_id: c ? c.id : null }));
          if (k === 'del') datosDelivery(v, put);
          if (k === 'varios') {
            const md2 = C.modal(`<h2>Ítem libre</h2><div class="row"><div class="f w"><label>Descripción</label><input id="vv-n" value="Varios"></div><div class="f s"><label>Precio</label><input id="vv-p" type="number" inputmode="decimal"></div></div>
              <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="vv-ok">Agregar</button></div>`);
            $('#vv-ok', md2).onclick = () => conCarga($('#vv-ok', md2), async () => { v = await C.api(`/api/pos/ventas/${id}/items`, { method: 'POST', body: { items: [{ nombre: $('#vv-n', md2).value, precio: $('#vv-p', md2).value, cantidad: 1 }] } }); C.closeModal(); pintarPedido(); });
          }
          if (k === 'anu') {
            const md2 = C.modal(`<h2>Anular ${esc(lugar(v))}</h2>${v.estado === 'CERRADA' ? '<p>La venta ya está cobrada: se devuelven los pagos de la caja, se revierte la cuenta corriente y, si tenía factura, se hace la <b>nota de crédito</b> en ARCA.</p>' : ''}
              <label>Motivo</label><input id="an-m" maxlength="300"><div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn danger" id="an-ok">Anular</button></div>`);
            $('#an-ok', md2).onclick = () => conCarga($('#an-ok', md2), async () => {
              const r = await C.api(`/api/pos/ventas/${id}/anular`, { method: 'POST', body: { motivo: $('#an-m', md2).value } });
              C.closeModal(); v = r.venta; pintarPedido();
              C.toast(['Venta anulada', r.devolucion ? `devolución ${pesos(r.devolucion)}` : '', r.nota ? (r.nota.ok ? `nota de crédito ${r.nota.comprobante.numero}` : `nota de crédito con error: ${r.nota.error}`) : '', r.aviso_stock || ''].filter(Boolean).join(' · '), r.nota && !r.nota.ok);
            });
          }
        } catch (e) { C.toast(e.message, true); }
      }));
    }
    async function elegirMesa() {
      const s = await C.api(`/api/pos/salon?suc=${P.suc}`); const ocup = new Set(s.ventas.map((x) => x.mesa_id));
      const md = C.modal(`<h2>Pasar a otra mesa</h2>${[...new Set(s.mesas.map((m) => m.sector))].map((sec) => { const l = s.mesas.filter((m) => m.sector === sec && !ocup.has(m.id)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true })); return l.length ? `${new Set(s.mesas.map((m) => m.sector)).size > 1 ? `<h3>${esc(sec)}</h3>` : ''}<div class="ps-num">${l.map((m) => `<button class="btn sec" data-m="${m.id}">${esc(m.nombre)}</button>`).join('')}</div>` : ''; }).join('') || '<p class="muted">No hay mesas libres.</p>'}<div class="form-actions"><button class="btn ghost" data-close>Cancelar</button></div>`);
      $$('[data-m]', md).forEach((b) => (b.onclick = () => conCarga(b, async () => { v = await C.api(`/api/pos/ventas/${id}`, { method: 'PUT', body: { mesa_id: Number(b.dataset.m) } }); C.closeModal(); pintarPedido(); })));
    }
    async function elegirMozo() {
      const ms = await C.api(`/api/pos/mozos?suc=${P.suc}`);
      const md = C.modal(`<h2>Cambiar mozo</h2><div class="ps-menu">${ms.map((m) => `<button class="btn sec" data-m="${m.id}">${esc(m.nombre)}</button>`).join('')}</div><div class="form-actions"><button class="btn ghost" data-close>Cancelar</button></div>`);
      $$('[data-m]', md).forEach((b) => (b.onclick = () => conCarga(b, async () => { v = await C.api(`/api/pos/ventas/${id}`, { method: 'PUT', body: { mozo_id: Number(b.dataset.m) } }); C.closeModal(); pintarPedido(); })));
    }
    pintarCats(); pintarProds(); pintarPedido();
    if (v.estado !== 'CERRADA' && v.items.length && v.estado === 'CUENTA') verTab('pedido');
    if (param('cob') && $('#ed-cob')) { history.replaceState(null, '', location.hash.replace(/&cob=1/, '')); $('#ed-cob').click(); }
    vivo(raiz, async () => { if (document.querySelector('.modal-bg')) return; await cola; v = await C.api(`/api/pos/ventas/${id}`); pintarPedido(); });
  }
  const tieneImpresoraCaja = () => !!cfg().tiene_caja;

  function datosDelivery(v, guardar) {
    const md = C.modal(`<h2>Datos del delivery</h2>
      <div class="row"><div class="f"><label>Cliente</label><input id="dd-n" value="${esc(v.cliente_nombre || '')}"></div><div class="f"><label>Teléfono</label><input id="dd-t" value="${esc(v.telefono || '')}" inputmode="tel"></div></div>
      <div class="row" style="margin-top:10px"><div class="f w"><label>Dirección</label><input id="dd-d" value="${esc(v.direccion || '')}"></div><div class="f s"><label>Envío $</label><input id="dd-e" type="number" value="${v.envio || 0}" inputmode="decimal"></div></div>
      <div class="row" style="margin-top:10px"><div class="f"><label>Repartidor</label><input id="dd-r" value="${esc(v.repartidor || '')}"></div><div class="f"><label>Estado</label><select id="dd-s">${Object.entries(DEL_LBL).map(([k, t]) => `<option value="${k}" ${k === v.delivery_estado ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
      <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="dd-ok">Guardar</button></div>`);
    $('#dd-ok', md).onclick = () => conCarga($('#dd-ok', md), async () => {
      const b = { cliente_nombre: $('#dd-n', md).value, telefono: $('#dd-t', md).value, direccion: $('#dd-d', md).value, envio: $('#dd-e', md).value, repartidor: $('#dd-r', md).value, delivery_estado: $('#dd-s', md).value };
      if (!['ABIERTA', 'CUENTA'].includes(v.estado)) { delete b.cliente_nombre; delete b.telefono; delete b.direccion; delete b.envio; }
      await guardar(b); C.closeModal();
    });
  }

  // ---------- Elegir / crear cliente ----------
  function elegirCliente(v, alElegir) {
    const md = C.modal(`<h2>Cliente</h2><input id="ec-q" placeholder="Buscar por nombre, CUIT/DNI o teléfono…" autocomplete="off"><div id="ec-l" class="ps-cli-l"></div>
      <div class="form-actions">${v && v.cliente_id ? '<button class="btn ghost" id="ec-quitar">Quitar cliente</button>' : ''}<span style="flex:1"></span><button class="btn ghost" data-close>Cancelar</button><button class="btn sec" id="ec-nuevo">+ Nuevo cliente</button></div>`);
    const buscar = async () => {
      const q = $('#ec-q', md).value.trim();
      const l = await C.api(`/api/pos/clientes?q=${encodeURIComponent(q)}`);
      $('#ec-l', md).innerHTML = l.slice(0, 40).map((c) => `<button class="ps-cli" data-c="${c.id}"><b>${esc(c.nombre)}</b><span>${c.doc_nro ? (c.doc_tipo === 80 || String(c.doc_tipo) === '80' ? 'CUIT ' : 'DNI ') + esc(c.doc_nro) : 'Sin documento'} · ${esc({ CF: 'Cons. final', RI: 'Resp. inscripto', MONO: 'Monotributo', EXENTO: 'Exento' }[c.condicion_iva])}${c.cc_habilitada ? ` · CC: debe ${pesos(c.saldo)}` : ''}</span></button>`).join('') || '<p class="muted">Sin resultados.</p>';
      $$('[data-c]', md).forEach((b) => (b.onclick = async () => { C.closeModal(); await alElegir(l.find((c) => c.id === Number(b.dataset.c))); }));
    };
    let t; $('#ec-q', md).oninput = () => { clearTimeout(t); t = setTimeout(buscar, 250); };
    buscar(); setTimeout(() => $('#ec-q', md).focus(), 30);
    if ($('#ec-quitar', md)) $('#ec-quitar', md).onclick = async () => { C.closeModal(); await alElegir(null); };
    $('#ec-nuevo', md).onclick = () => fichaCliente(null, async (c) => alElegir(c));
  }
  function fichaCliente(c, alGuardar) {
    c = c || { nombre: '', doc_tipo: 99, doc_nro: '', condicion_iva: 'CF', telefono: '', email: '', direccion: '', cc_habilitada: false, limite: null, notas: '' };
    const md = C.modal(`<h2>${c.id ? esc(c.nombre) : 'Nuevo cliente'}</h2>
      <div class="row"><div class="f w"><label>Nombre o razón social</label><input id="fc-n" value="${esc(c.nombre)}" maxlength="120"></div></div>
      <div class="row" style="margin-top:10px"><div class="f"><label>CUIT o DNI</label><input id="fc-d" value="${esc(c.doc_nro || '')}" inputmode="numeric" placeholder="Solo números"></div>
        <div class="f"><label>Condición frente al IVA</label><select id="fc-c"><option value="CF">Consumidor final</option><option value="RI">Responsable inscripto</option><option value="MONO">Monotributo</option><option value="EXENTO">Exento</option></select></div></div>
      <div class="row" style="margin-top:10px"><div class="f"><label>Teléfono</label><input id="fc-t" value="${esc(c.telefono || '')}" inputmode="tel"></div><div class="f"><label>Email</label><input id="fc-e" value="${esc(c.email || '')}" type="email"></div></div>
      <div class="row" style="margin-top:10px"><div class="f w"><label>Dirección</label><input id="fc-dir" value="${esc(c.direccion || '')}"></div></div>
      ${puede('posCuentas') ? `<div class="row" style="margin-top:10px;align-items:center"><label class="check" style="flex:1"><input type="checkbox" id="fc-cc" ${c.cc_habilitada ? 'checked' : ''}> Cuenta corriente habilitada</label><div class="f s"><label>Límite $ (vacío = sin límite)</label><input id="fc-l" type="number" value="${c.limite ?? ''}" inputmode="decimal"></div></div>` : ''}
      <label style="margin-top:10px">Notas</label><input id="fc-no" value="${esc(c.notas || '')}">
      <div class="form-actions">${c.id && puede('posCuentas') ? '<button class="btn ghost" id="fc-baja">Dar de baja</button><span style="flex:1"></span>' : ''}<button class="btn ghost" data-close>Cancelar</button><button class="btn" id="fc-ok">Guardar</button></div>`);
    $('#fc-c', md).value = c.condicion_iva;
    $('#fc-ok', md).onclick = () => conCarga($('#fc-ok', md), async () => {
      const doc = $('#fc-d', md).value.replace(/\D/g, '');
      const b = { nombre: $('#fc-n', md).value, doc_nro: doc, doc_tipo: doc.length === 11 ? 80 : doc ? 96 : 99, condicion_iva: $('#fc-c', md).value, telefono: $('#fc-t', md).value, email: $('#fc-e', md).value, direccion: $('#fc-dir', md).value, notas: $('#fc-no', md).value,
        cc_habilitada: $('#fc-cc', md) ? $('#fc-cc', md).checked : c.cc_habilitada, limite: $('#fc-l', md) ? $('#fc-l', md).value : c.limite };
      const r = c.id ? (await C.api(`/api/pos/clientes/${c.id}`, { method: 'PUT', body: b }), { ...c, ...b }) : await C.api('/api/pos/clientes', { method: 'POST', body: b });
      C.closeModal(); await alGuardar(r);
    });
    if ($('#fc-baja', md)) $('#fc-baja', md).onclick = () => conCarga($('#fc-baja', md), async () => { await C.api(`/api/pos/clientes/${c.id}`, { method: 'PUT', body: { activo: false } }); C.closeModal(); await alGuardar(null); });
  }

  // =====================================================================
  // COBRO
  // =====================================================================
  function cobrar(v, alTerminar, ini = {}) {
    const conf = cfg(), ms = medios();
    let cliente = v.cliente_id ? { id: v.cliente_id, nombre: v.cliente, condicion_iva: v.cli_cond, doc_tipo: Number(v.cli_doc_tipo), doc_nro: v.cli_doc_nro, cc_habilitada: v.cli_cc === true || v.cli_cc === 't' } : null;
    let desc = ini.desc ?? (v.descuento_pct || 0), propina = ini.propina || 0, pagos = ini.pagos || [];
    const factDef = conf.facturar === 'SIEMPRE';
    const md = C.modal(`<h2>Cobrar · ${esc(lugar(v))}</h2>
      <div class="ps-cob">
        <div class="ps-cob-izq">
          <div class="ps-cob-tot"><small>Total a cobrar</small><b id="cb-tot"></b><span id="cb-det" class="muted"></span></div>
          <div class="row"><div class="f s"><label>Descuento %</label><input id="cb-desc" type="number" min="0" max="100" value="${desc}" inputmode="decimal"></div>
            <div class="f"><label>Propina</label><div class="ps-prop">${[0, conf.propina_sugerida || 10, 15].filter((x, i, a) => a.indexOf(x) === i).map((p) => `<button class="btn sec sm" data-pp="${p}">${p ? p + '%' : 'Sin'}</button>`).join('')}<input id="cb-prop" type="number" min="0" value="${propina}" inputmode="decimal" placeholder="$"></div></div></div>
          <label style="margin-top:10px">Cliente</label><div class="ps-cob-cli"><span id="cb-cli"></span><button class="btn ghost sm" id="cb-cli-b">Elegir</button></div>
          ${conf.facturar !== 'NO' ? `<div class="ps-fact"><label class="check"><input type="checkbox" id="cb-fac" ${factDef ? 'checked' : ''}> Factura electrónica ARCA <b id="cb-ftipo"></b></label>
            <div id="cb-fdoc" class="row" style="margin-top:6px"><div class="f"><input id="cb-doc" placeholder="DNI o CUIT (opcional para consumidor final)" inputmode="numeric"></div></div>
            ${!conf.arca_cuit || !conf.arca_certificado ? '<p class="ps-aviso">⚠️ Falta configurar ARCA en esta sucursal (CUIT, punto de venta y certificado): la factura va a dar error.</p>' : ''}</div>` : ''}
          <label class="check" style="margin-top:8px"><input type="checkbox" id="cb-imp" checked> Imprimir ticket</label>
        </div>
        <div class="ps-cob-der">
          <label>Medios de pago</label><div class="ps-medios">${ms.map((m) => `<button class="btn sec" data-m="${m.id}">${esc(m.nombre)}</button>`).join('')}</div>
          <div id="cb-pagos" class="ps-pagos"></div><div id="cb-falta" class="ps-falta"></div>
        </div>
      </div>
      <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn ok" id="cb-ok">Confirmar cobro</button></div>`, { wide: true });
    const total = () => { const sub = v.subtotal; const d = Math.round(sub * desc) / 100; return Math.round((sub - d + v.envio) * 100) / 100; };
    const aCobrar = () => Math.round((total() + propina) * 100) / 100;
    const pagado = () => pagos.reduce((a, p) => a + Number(p.monto || 0), 0);
    function tipoFactura() {
      const cond = cliente ? cliente.condicion_iva : 'CF';
      if (conf.arca_condicion !== 'RI') return 'C';
      return ['RI', 'MONO'].includes(cond) ? 'A' : 'B';
    }
    function pintar() {
      $('#cb-tot', md).textContent = pesos2(aCobrar());
      $('#cb-det', md).textContent = [v.subtotal !== total() || desc ? `consumo ${pesos(total())}` : '', propina ? `+ propina ${pesos(propina)}` : ''].filter(Boolean).join(' ');
      $('#cb-cli', md).innerHTML = cliente ? `<b>${esc(cliente.nombre)}</b>${cliente.doc_nro ? ' · ' + esc(cliente.doc_nro) : ''}` : '<span class="muted">Consumidor final</span>';
      if ($('#cb-ftipo', md)) { const t = tipoFactura(); $('#cb-ftipo', md).textContent = `(Factura ${t})`; $('#cb-fdoc', md).style.display = $('#cb-fac', md).checked && !cliente ? '' : 'none'; }
      $('#cb-pagos', md).innerHTML = pagos.map((p, i) => `<div class="ps-pago"><span>${esc(p.nombre)}</span><input type="number" inputmode="decimal" data-i="${i}" value="${p.monto}">${p.tipo === 'DEBITO' || p.tipo === 'CREDITO' || p.tipo === 'QR' || p.tipo === 'TRANSFERENCIA' ? `<input class="ref" data-r="${i}" placeholder="N° cupón / op." value="${esc(p.referencia || '')}">` : ''}<button class="btn ghost sm" data-x="${i}">✕</button></div>`).join('');
      $$('#cb-pagos [data-i]', md).forEach((inp) => (inp.oninput = () => { pagos[Number(inp.dataset.i)].monto = Number(inp.value) || 0; falta(); }));
      $$('#cb-pagos [data-r]', md).forEach((inp) => (inp.oninput = () => { pagos[Number(inp.dataset.r)].referencia = inp.value; }));
      $$('#cb-pagos [data-x]', md).forEach((b) => (b.onclick = () => { pagos.splice(Number(b.dataset.x), 1); pintar(); }));
      falta();
    }
    function falta() {
      const f = Math.round((aCobrar() - pagado()) * 100) / 100;
      $('#cb-falta', md).innerHTML = f > 0.009 ? `Falta <b>${pesos2(f)}</b>` : f < -0.009 ? `Vuelto <b class="vuelto">${pesos2(-f)}</b>` : '<span class="okp">✓ Pago completo</span>';
    }
    $$('[data-m]', md).forEach((b) => (b.onclick = () => {
      const m = ms.find((x) => x.id === Number(b.dataset.m));
      if (m.tipo === 'CUENTA_CORRIENTE' && !(cliente && cliente.cc_habilitada)) { C.toast('Elegí un cliente con cuenta corriente habilitada', true); return; }
      const f = Math.max(0, Math.round((aCobrar() - pagado()) * 100) / 100);
      pagos.push({ medio_id: m.id, nombre: m.nombre, tipo: m.tipo, monto: f });
      pintar();
      const inp = $(`#cb-pagos [data-i="${pagos.length - 1}"]`, md); if (inp) { inp.focus(); inp.select(); }
    }));
    $('#cb-desc', md).oninput = (e) => { desc = Math.max(0, Math.min(100, Number(e.target.value) || 0)); pintar(); };
    $('#cb-prop', md).oninput = (e) => { propina = Math.max(0, Number(e.target.value) || 0); pintar(); };
    $$('[data-pp]', md).forEach((b) => (b.onclick = () => { propina = Math.round(total() * Number(b.dataset.pp)) / 100; $('#cb-prop', md).value = propina; pintar(); }));
    $('#cb-cli-b', md).onclick = () => { const guard = { pagos, desc, propina }; elegirCliente(v, async (c) => { cliente = c; cobrarReabrir(guard); }); };
    function cobrarReabrir(g) { C.closeModal(); const v2 = { ...v, cliente_id: cliente ? cliente.id : null, cliente: cliente ? cliente.nombre : null, cli_cond: cliente ? cliente.condicion_iva : null, cli_doc_tipo: cliente ? cliente.doc_tipo : null, cli_doc_nro: cliente ? cliente.doc_nro : null, cli_cc: cliente ? cliente.cc_habilitada : false }; cobrar(v2, alTerminar, g); }
    if ($('#cb-fac', md)) $('#cb-fac', md).onchange = pintar;
    $('#cb-ok', md).onclick = () => conCarga($('#cb-ok', md), async () => {
      const fac = $('#cb-fac', md);
      const body = { descuento_pct: desc, propina, cliente_id: cliente ? cliente.id : null, pagos: pagos.map((p) => ({ medio_id: p.medio_id, monto: p.monto, referencia: p.referencia })),
        factura: fac ? { emitir: fac.checked, doc_nro: $('#cb-doc', md) ? $('#cb-doc', md).value : '', doc_tipo: ($('#cb-doc', md) && $('#cb-doc', md).value.replace(/\D/g, '').length === 11) ? 80 : 96 } : { emitir: false },
        imprimir: $('#cb-imp', md).checked && tieneImpresoraCaja() };
      const r = await C.api(`/api/pos/ventas/${v.id}/cobrar`, { method: 'POST', body });
      C.closeModal();
      if (r.config) P.ini.config[r.venta.sucursal_id] = { ...P.ini.config[r.venta.sucursal_id], ...r.config };
      const vu = r.venta.pagos.reduce((a, p) => a + p.vuelto, 0);
      const fm = r.factura ? (r.factura.ok ? `✅ ${r.factura.comprobante.tipo_nombre} ${String(r.factura.comprobante.pto_vta).padStart(5, '0')}-${String(r.factura.comprobante.numero).padStart(8, '0')} · CAE ${r.factura.comprobante.cae}` : `⚠️ La factura no salió: ${r.factura.error}`) : '';
      const rm = C.modal(`<h2>✅ Cobrado ${pesos2(r.venta.total + r.venta.propina)}</h2>${vu ? `<div class="ps-vuelto">Vuelto: <b>${pesos2(vu)}</b></div>` : ''}${fm ? `<p class="${r.factura.ok ? '' : 'ps-aviso'}">${esc(fm)}</p>` : ''}
        ${r.stock && r.stock.error ? `<p class="ps-aviso">Stock: ${esc(r.stock.error)}</p>` : ''}
        <div class="form-actions">${r.factura && !r.factura.ok ? '<button class="btn sec" id="rc-ref">Reintentar factura</button>' : ''}<button class="btn sec" id="rc-tk">🖨️ Ticket</button><button class="btn" id="rc-ok">Listo</button></div>`);
      const fin = async () => { C.closeModal(); await alTerminar(r.venta); };
      $('#rc-ok', rm).onclick = fin;
      $('#rc-tk', rm).onclick = () => imprimirTicket(r.venta);
      if ($('#rc-ref', rm)) $('#rc-ref', rm).onclick = () => conCarga($('#rc-ref', rm), async () => { const f = await C.api(`/api/pos/ventas/${v.id}/facturar`, { method: 'POST', body: body.factura }); r.venta = f.venta; C.toast(`Factura ${f.comprobante.numero} autorizada`); $('#rc-ref', rm).remove(); });
      if (impAuto && !body.imprimir) setTimeout(() => imprimirTicket(r.venta), 50);
    });
    let impAuto = true;
    $('#cb-imp', md).onchange = (e) => { impAuto = e.target.checked; };
    if (!ms.length) C.toast('No hay medios de pago activos', true);
    pintar();
  }

  // ---------- Ticket en el navegador (80 mm) ----------
  async function svgQR(texto) {
    const r = await fetch(`/api/pos/qr?t=${encodeURIComponent(texto)}`, { headers: { Authorization: 'Bearer ' + C.S.token } });
    return r.ok ? r.text() : '';
  }
  async function imprimirTicket(v, { precuenta = false } = {}) {
    const conf = cfg();
    const cbte = precuenta ? null : (v.comprobantes || []).filter((c) => c.estado === 'AUTORIZADO' && [1, 6, 11].includes(c.tipo_cbte)).pop();
    const qr = cbte ? await svgQR(cbte.qr_url) : '';
    const its = v.items.filter((i) => i.estado !== 'ANULADO');
    const fila = (a, b, cls = '') => `<tr class="${cls}"><td>${a}</td><td class="r">${b}</td></tr>`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Ticket</title><style>
      @page{size:80mm auto;margin:3mm}body{font:12px/1.3 'Courier New',monospace;width:72mm;margin:0;color:#000}h1{font-size:16px;margin:0}.c{text-align:center}table{width:100%;border-collapse:collapse}td{padding:1px 0;vertical-align:top}.r{text-align:right;white-space:nowrap}
      hr{border:0;border-top:1px dashed #000;margin:5px 0}.big td{font-size:16px;font-weight:bold}.qr svg{width:34mm;height:34mm}small{font-size:10px}</style></head><body>
      <div class="c">${conf.arca_razon_social && cbte ? `<b>${esc(conf.arca_razon_social)}</b>` : `<h1>${esc(v.sucursal || 'VINILO')}</h1>`}${conf.arca_domicilio ? `<div>${esc(conf.arca_domicilio)}</div>` : ''}
      ${cbte ? `<div>CUIT ${esc(cbte.cuit_emisor)}${conf.arca_iibb ? ' · IIBB ' + esc(conf.arca_iibb) : ''}</div><div>${conf.arca_condicion === 'MONO' ? 'Responsable Monotributo' : conf.arca_condicion === 'EXENTO' ? 'IVA Exento' : 'IVA Responsable Inscripto'}</div>${conf.arca_inicio_act ? `<div>Inicio de actividades ${esc(String(conf.arca_inicio_act).split('-').reverse().join('/'))}</div>` : ''}
        <hr><b>${esc(cbte.tipo_nombre)}</b> <small>cód. ${String(cbte.tipo_cbte).padStart(3, '0')}</small><div>N° ${String(cbte.pto_vta).padStart(5, '0')}-${String(cbte.numero).padStart(8, '0')} · ${esc(String(cbte.fecha).split('-').reverse().join('/'))}</div>
        <div>${cbte.doc_tipo === 99 ? 'A consumidor final' : `${cbte.doc_tipo === 80 ? 'CUIT' : 'DNI'} ${esc(cbte.doc_nro)} · ${esc(cbte.receptor || '')}`}</div>`
        : `<div><b>${precuenta ? 'PRECUENTA' : 'TICKET'}</b></div><small>No válido como factura</small>`}</div><hr>
      <div>${esc(lugar(v))} · venta ${v.numero} · ${new Date(v.cerrada_en || Date.now()).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}</div>${v.mozo ? `<div>Atendió: ${esc(v.mozo)}${v.comensales ? ` · ${v.comensales} pers.` : ''}</div>` : ''}<hr>
      <table>${its.map((i) => `<tr><td colspan="2">${cant(i.cantidad)} x ${esc(i.nombre)}</td></tr>${fila(i.cortesia ? '&nbsp;&nbsp;(cortesía)' : `&nbsp;&nbsp;${pesos2(i.precio)} c/u`, pesos2(i.cortesia ? 0 : i.cantidad * i.precio))}`).join('')}</table><hr>
      <table>${fila('Subtotal', pesos2(v.subtotal))}${v.descuento ? fila(`Descuento ${v.descuento_pct}%`, '-' + pesos2(v.descuento)) : ''}${v.envio ? fila('Envío', pesos2(v.envio)) : ''}${fila('TOTAL', pesos2(v.total), 'big')}
      ${cbte && cbte.letra === 'A' ? fila('Neto gravado', pesos2(cbte.neto)) + (cbte.detalle_iva || []).map((d) => fila(`IVA ${d.alic}%`, pesos2(d.importe))).join('') : ''}</table>
      ${cbte && cbte.letra === 'B' ? `<small>Régimen de Transparencia Fiscal al Consumidor (Ley 27.743): IVA contenido ${pesos2(cbte.iva)}</small>` : ''}
      ${!precuenta && v.pagos && v.pagos.length ? `<hr><table>${v.pagos.filter((p) => !p.anulado).map((p) => fila(esc(p.medio), pesos2(p.monto))).join('')}${v.pagos.some((p) => p.vuelto) ? fila('Vuelto', pesos2(v.pagos.reduce((a, p) => a + p.vuelto, 0))) : ''}${v.propina ? fila('Propina', pesos2(v.propina)) : ''}</table>` : ''}
      ${precuenta && conf.propina_sugerida ? `<hr><div class="c">Propina sugerida ${conf.propina_sugerida}%: ${pesos2(v.total * conf.propina_sugerida / 100)}</div>` : ''}
      ${cbte ? `<hr><div class="c qr">${qr}</div><div class="c">CAE ${esc(cbte.cae)} · Vto. ${esc(String(cbte.cae_vto).split('-').reverse().join('/'))}</div>` : ''}
      ${conf.ticket_pie ? `<hr><div class="c">${esc(conf.ticket_pie)}</div>` : ''}<div class="c" style="margin-top:6px">¡Gracias por elegirnos!</div></body></html>`;
    imprimirHTML(html);
  }
  function imprimirHTML(html) {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (_) { /* nada */ } setTimeout(() => f.remove(), 60000); }, 250);
  }
  // =====================================================================
  // MOSTRADOR
  // =====================================================================
  async function vistaMostrador(main) {
    await inicio();
    const vid = Number(param('v'));
    if (vid) return editorVenta(main, vid, 'mostrador');
    main.innerHTML = `<div class="ps-head"><h1>Mostrador</h1>${selSuc(() => cargar())}<span class="spacer"></span><button class="btn" id="mo-nueva">+ Nueva venta</button></div><div id="mo-caja"></div><div id="mo-l"></div>`;
    $('#mo-nueva').onclick = () => nuevaMostrador('mostrador');
    async function cargar() {
      const d = await C.api(`/api/pos/salon?suc=${P.suc}`);
      const l = d.ventas.filter((v) => v.tipo === 'MOSTRADOR'); $('#mo-caja').innerHTML = avisoCaja(d.caja_abierta); enlazarAviso($('#mo-caja'), cargar);
      $('#mo-l').innerHTML = l.length ? `<div class="ps-cards">${l.map((v) => `<button class="ps-vcard" data-v="${v.id}"><b>#${v.numero}</b><span>${esc(v.cliente_nombre || '')}</span><strong>${pesos(v.total)}</strong><small>${v.items} ítems · ${durTxt(minutos(v.abierta_en))}${v.listos ? ' · 🔔 listo' : ''}${v.pendientes ? ' · ⏳ sin enviar' : ''}</small></button>`).join('')}</div>`
        : '<div class="card muted">No hay ventas de mostrador abiertas. Tocá <b>+ Nueva venta</b> para empezar.</div>';
      $$('#mo-l [data-v]').forEach((b) => (b.onclick = () => irA('mostrador', `v=${b.dataset.v}`)));
    }
    await cargar(); vivo(main.firstElementChild, cargar);
  }

  // =====================================================================
  // DELIVERY
  // =====================================================================
  async function vistaDelivery(main) {
    await inicio();
    const vid = Number(param('v'));
    if (vid) return editorVenta(main, vid, 'delivery');
    main.innerHTML = `<div class="ps-head"><h1>Delivery</h1>${selSuc(() => cargar())}<span class="spacer"></span><button class="btn" id="de-nuevo">+ Nuevo pedido</button></div><div id="de-caja"></div><div class="ps-kanban" id="de-k"></div>`;
    $('#de-nuevo').onclick = () => nuevoDelivery('delivery');
    async function cargar() {
      const d = await C.api(`/api/pos/salon?suc=${P.suc}`);
      const l = d.ventas.filter((v) => v.tipo === 'DELIVERY'); $('#de-caja').innerHTML = avisoCaja(d.caja_abierta); enlazarAviso($('#de-caja'), cargar);
      const col = (k) => l.filter((v) => (v.delivery_estado || 'PENDIENTE') === k);
      const sig = { PENDIENTE: null, PREPARANDO: 'EN_CAMINO', EN_CAMINO: 'ENTREGADO' };
      $('#de-k').innerHTML = ['PENDIENTE', 'PREPARANDO', 'EN_CAMINO'].map((k) => `<div class="ps-col"><h3>${DEL_LBL[k]} <span>${col(k).length}</span></h3>${col(k).map((v) => `
        <div class="ps-dcard ${v.estado === 'CERRADA' ? 'pagado' : ''}"><div class="dc-top"><b>#${v.numero} ${esc(v.cliente_nombre || '')}</b><span>${durTxt(minutos(v.abierta_en))}</span></div>
          <div class="dc-dir">📍 ${esc(v.direccion || '-')}</div><div class="dc-dir">📞 ${esc(v.telefono || '-')}${v.repartidor ? ` · 🛵 ${esc(v.repartidor)}` : ''}</div>
          <div class="dc-tot">${pesos(v.total)} ${v.estado === 'CERRADA' ? '<span class="badge ps-b-ok">Pagado</span>' : '<span class="badge ps-b-cuenta">Cobrar al entregar</span>'}${v.listos ? ' 🔔' : ''}</div>
          <div class="dc-acc"><button class="btn sec sm" data-ab="${v.id}">Abrir</button>${v.telefono ? `<a class="btn ghost sm" target="_blank" rel="noopener" href="https://wa.me/549${esc(String(v.telefono).replace(/\D/g, '').replace(/^0/, ''))}?text=${encodeURIComponent(`¡Hola ${v.cliente_nombre || ''}! Tu pedido de Vinilo ${k === 'EN_CAMINO' ? 'ya salió y está en camino 🛵' : 'está en preparación 🍕'}`)}">WhatsApp</a>` : ''}
          ${sig[k] ? `<button class="btn sm" data-sig="${v.id}" data-e="${sig[k]}">${sig[k] === 'EN_CAMINO' ? 'Salió 🛵' : 'Entregado ✓'}</button>` : ''}</div></div>`).join('') || '<p class="muted">—</p>'}</div>`).join('');
      $$('#de-k [data-ab]').forEach((b) => (b.onclick = () => irA('delivery', `v=${b.dataset.ab}`)));
      $$('#de-k [data-sig]').forEach((b) => (b.onclick = () => conCarga(b, async () => {
        const v = l.find((x) => x.id === Number(b.dataset.sig));
        let rep = v.repartidor;
        if (b.dataset.e === 'EN_CAMINO' && !rep) { rep = await pedir('¿Quién lo lleva?', { label: 'Repartidor', requerido: false }); if (rep === null) return; }
        if (b.dataset.e === 'ENTREGADO' && v.estado !== 'CERRADA') { C.toast('Primero cobralo: abrilo y tocá Cobrar', true); return irA('delivery', `v=${v.id}`); }
        await C.api(`/api/pos/ventas/${v.id}`, { method: 'PUT', body: { delivery_estado: b.dataset.e, repartidor: rep } }); cargar();
      })));
    }
    await cargar(); vivo(main.firstElementChild, cargar);
  }
  async function nuevoDelivery(volver) {
    if (!puede('posVender')) return C.toast('No tenés permiso para vender', true);
    if (!(await conCaja())) return;
    const md = C.modal(`<h2>Nuevo delivery</h2>
      <div class="row"><div class="f"><label>Teléfono</label><input id="nd-t" inputmode="tel" placeholder="Buscá clientes por teléfono"></div><div class="f"><label>Nombre</label><input id="nd-n"></div></div>
      <div id="nd-sug" class="ps-cli-l"></div>
      <div class="row" style="margin-top:10px"><div class="f w"><label>Dirección</label><input id="nd-d"></div><div class="f s"><label>Envío $</label><input id="nd-e" type="number" inputmode="decimal" value="0"></div></div>
      <label style="margin-top:10px">Nota</label><input id="nd-no" placeholder="Ej.: timbre B, paga con $20.000">
      <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="nd-ok">Crear y cargar pedido</button></div>`);
    let cli = null, t;
    $('#nd-t', md).oninput = () => { clearTimeout(t); t = setTimeout(async () => {
      const q = $('#nd-t', md).value.replace(/\D/g, ''); if (q.length < 4) { $('#nd-sug', md).innerHTML = ''; return; }
      const l = await C.api(`/api/pos/clientes?q=${q}`);
      $('#nd-sug', md).innerHTML = l.slice(0, 5).map((c) => `<button class="ps-cli" data-c="${c.id}"><b>${esc(c.nombre)}</b><span>${esc(c.telefono || '')} · ${esc(c.direccion || '')}</span></button>`).join('');
      $$('[data-c]', md).forEach((b) => (b.onclick = () => { cli = l.find((c) => c.id === Number(b.dataset.c)); $('#nd-n', md).value = cli.nombre; $('#nd-d', md).value = cli.direccion || ''; $('#nd-t', md).value = cli.telefono || ''; $('#nd-sug', md).innerHTML = ''; }));
    }, 300); };
    $('#nd-ok', md).onclick = () => conCarga($('#nd-ok', md), async () => {
      const r = await C.api('/api/pos/ventas', { method: 'POST', body: { sucursal_id: P.suc, tipo: 'DELIVERY', cliente_id: cli && cli.id, cliente_nombre: $('#nd-n', md).value, telefono: $('#nd-t', md).value, direccion: $('#nd-d', md).value, envio: $('#nd-e', md).value, nota: $('#nd-no', md).value } });
      C.closeModal(); irA(volver === 'salon' ? 'delivery' : volver, `v=${r.id}`);
    });
    setTimeout(() => $('#nd-t', md).focus(), 30);
  }

  // =====================================================================
  // COCINA / BARRA (pantalla de comandas)
  // =====================================================================
  const titMon = (id, t) => `<h1 class="mo-tit">${VIC.svg(VIC.mod(id), 40)}${t}</h1>`;
  const btnFull = '<button class="btn ghost sm" id="kds-full">Pantalla completa</button>';
  const pantallaCompleta = (raiz) => { $('#kds-full').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else if (raiz.requestFullscreen) raiz.requestFullscreen().catch(() => {}); }; document.addEventListener('fullscreenchange', function f() { const b = $('#kds-full'); if (!b || !document.body.contains(raiz)) return document.removeEventListener('fullscreenchange', f); b.textContent = document.fullscreenElement ? 'Salir' : 'Pantalla completa'; }); };
  // Monitor de Salón: las mesas en vivo para una tele. No se toca nada.
  async function vistaMonSalon(main) {
    await inicio();
    main.innerHTML = `<div class="ps-kds mo-sal"><div class="ps-kds-top">${titMon('monitor-salon', 'Salón')}${selSuc(() => cargar())}<span class="spacer"></span><span class="mo-hora" id="mo-hora"></span>${btnFull}</div><div class="mo-res" id="mo-res"></div><div id="mo-g"></div></div>`;
    const raiz = main.firstElementChild; pantallaCompleta(raiz);
    let d = null;
    const EST = { listo: ['Listas para llevar', 'campana', '#c3e3cd'], cuenta: ['Piden la cuenta', 'receta', '#d9cdf0'], ocup: ['Ocupadas', 'mesa', '#fbe0a0'], libre: ['Libres', 'mesalibre', '#3a3734'] };
    const est = (v) => (!v ? 'libre' : v.listos ? 'listo' : v.estado === 'CUENTA' ? 'cuenta' : 'ocup');
    async function cargar() { d = await C.api(`/api/pos/salon?suc=${P.suc}`); pintar(); }
    function pintar() {
      if (!d || !$('#mo-g')) return;
      $('#mo-hora').textContent = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      const de = new Map(d.ventas.filter((v) => v.mesa_id).map((v) => [v.mesa_id, v])), n = (k) => d.mesas.filter((m) => est(de.get(m.id)) === k).length, pers = [...de.values()].reduce((a, v) => a + (Number(v.comensales) || 0), 0);
      $('#mo-res').innerHTML = Object.entries(EST).map(([k, [t, i, c]]) => `<div class="mo-e ${k}" style="--c:${c}">${VIC.svg(i, 40)}<span><b>${n(k)}</b><i>${t}</i></span></div>`).join('') + `<div class="mo-e" style="--c:#bfdcee">${VIC.svg('a_clientes', 40)}<span><b>${pers}</b><i>Personas</i></span></div>`;
      $('#mo-g').innerHTML = d.mesas.length ? d.salones.map((s) => { const ms = d.mesas.filter((m) => m.sector === s.nombre).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true })); return ms.length ? `<section><h2>${esc(s.nombre)}</h2><div class="mo-mesas">${ms.map((m) => { const v = de.get(m.id), k = est(v); return `<div class="mo-m ${k}" style="--c:${EST[k][2]}"><b>${esc(m.nombre)}</b>${v ? `<small>${durTxt(minutos(v.abierta_en))}${v.comensales ? ` · ${v.comensales}p` : ''}</small>` : ''}</div>`; }).join('')}</div></section>` : ''; }).join('') : '<div class="ps-kds-vacio">Este local no tiene mesas cargadas</div>';
    }
    await cargar(); vivo(raiz, cargar, { cada: 2500 });
    const reloj = setInterval(() => { if (!document.body.contains(raiz)) return clearInterval(reloj); pintar(); }, 20000);
  }
  // Monitor de Canillas: la pizarra para la tele. La gestión está en Canillas.
  async function vistaMonCanillas(main) {
    await inicio();
    main.innerHTML = `<div class="ps-kds mo-can"><div class="ps-kds-top">${titMon('monitor-canillas', 'Canillas')}${selSuc(() => pintar())}<span class="spacer"></span><a class="btn ghost sm" id="mo-link" target="_blank" rel="noopener">Abrir en otra pestaña</a>${btnFull}</div><iframe id="mo-if" title="Pizarra de canillas"></iframe></div>`;
    pantallaCompleta(main.firstElementChild);
    function pintar() { const u = `/canillas-tv?s=${P.suc}`; $('#mo-if').src = u; $('#mo-link').href = u; }
    pintar();
  }
  async function vistaCocina(main, est) {
    await inicio();
    let datos = null, vistos = null, sonido = localStorage.getItem('pos_kds_son') !== '0';
    main.innerHTML = `<div class="ps-kds"><div class="ps-kds-top">${titMon(est === 'BARRA' ? 'monitor-barra' : 'monitor-cocina', est === 'BARRA' ? 'Barra' : 'Cocina')}${selSuc(() => { vistos = null; cargar(); })}
      <span class="spacer"></span><span id="kds-n" class="kds-n"></span><button class="btn ghost sm" id="kds-son"></button>${btnFull}</div>
      <div class="ps-kds-grid" id="kds-g"></div><div class="ps-kds-listas" id="kds-l"></div></div>`;
    const raiz = main.firstElementChild;
    const pSon = () => { $('#kds-son').textContent = sonido ? 'Sonido' : 'Sin sonido'; };
    $('#kds-son').onclick = () => { sonido = !sonido; localStorage.setItem('pos_kds_son', sonido ? '1' : '0'); pSon(); if (sonido) beep(); };
    pantallaCompleta(raiz);
    pSon();
    async function cargar() {
      datos = await C.api(`/api/pos/kds?suc=${P.suc}&estacion=${est}`);
      const claves = new Set(datos.pendientes.map((c) => c.clave));
      if (vistos && sonido && [...claves].some((k) => !vistos.has(k))) beep();
      vistos = claves; pintar();
    }
    function pintar() {
      $('#kds-n').textContent = `${datos.pendientes.length} comanda${datos.pendientes.length === 1 ? '' : 's'} en curso`;
      $('#kds-g').innerHTML = datos.pendientes.length ? datos.pendientes.map((c) => {
        const m = minutos(c.enviado_en), nivel = m >= 20 ? 'r' : m >= 10 ? 'a' : 'v';
        return `<div class="ps-com-card n-${nivel}"><div class="cc-top"><b>${c.tipo === 'SALON' ? 'Mesa ' + esc(c.mesa) : c.tipo === 'DELIVERY' ? '🛵 ' + esc(c.cliente || 'Delivery') : '🧾 Mostrador #' + c.numero}</b><span class="cc-t">${durTxt(m)}</span></div>
          <div class="cc-sub">Comanda ${c.comanda} · ${hora(c.enviado_en)}${c.mozo ? ' · ' + esc(c.mozo) : ''}</div>
          <div class="cc-items">${c.items.map((i) => `<button class="cc-it ${i.estado.toLowerCase()}" data-i="${i.id}" ${i.estado !== 'ENVIADO' ? 'disabled' : ''}><b>${cant(i.cantidad)}</b><span>${esc(i.nombre)}${i.nota ? `<small>» ${esc(i.nota)}</small>` : ''}${i.estado === 'ANULADO' ? `<small class="anul">ANULADO${i.motivo ? ': ' + esc(i.motivo) : ''}</small>` : ''}</span></button>`).join('')}</div>
          ${c.nota ? `<div class="cc-nota">📝 ${esc(c.nota)}</div>` : ''}<button class="btn ok cc-listo" data-c="${esc(c.clave)}">✓ Listo</button></div>`;
      }).join('') : '<div class="ps-kds-vacio">Sin comandas pendientes 👌</div>';
      $('#kds-l').innerHTML = datos.listas.length ? `<span class="muted">Listas:</span> ${datos.listas.map((c) => `<button class="ps-chip" data-u="${esc(c.clave)}" title="Tocá para volver a ponerla en curso">${c.tipo === 'SALON' ? 'Mesa ' + esc(c.mesa) : '#' + c.numero} · ${hora(c.listo_en)} ↩</button>`).join('')}` : '';
      $$('#kds-g [data-i]').forEach((b) => (b.onclick = () => marcar([Number(b.dataset.i)], 'listo')));
      $$('#kds-g [data-c]').forEach((b) => (b.onclick = () => { const c = datos.pendientes.find((x) => x.clave === b.dataset.c); marcar(c.items.filter((i) => i.estado === 'ENVIADO').map((i) => i.id), 'listo'); }));
      $$('#kds-l [data-u]').forEach((b) => (b.onclick = () => { const c = datos.listas.find((x) => x.clave === b.dataset.u); marcar(c.items.filter((i) => i.estado === 'LISTO').map((i) => i.id), 'deshacer'); }));
    }
    async function marcar(ids, que) { if (!ids.length) return; try { await C.api(`/api/pos/kds/${que}`, { method: 'POST', body: { ids } }); await cargar(); } catch (e) { C.toast(e.message, true); } }
    await cargar();
    vivo(raiz, cargar, { cada: 2500 });
    const reloj = setInterval(() => { if (!document.body.contains(raiz)) return clearInterval(reloj); if (datos) pintar(); }, 30000);
  }
  let actx = null;
  function beep() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); [880, 1175].forEach((f, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = f; o.connect(g); g.connect(actx.destination); const t = actx.currentTime + i * 0.16; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); o.start(t); o.stop(t + 0.16); }); } catch (_) { /* sin audio */ } }

  // =====================================================================
  // CAJA
  // =====================================================================
  async function vistaCaja(main) {
    await inicio();
    main.innerHTML = `<div class="ps-head"><h1>Caja</h1>${selSuc(() => cargar())}</div><div id="cj-c"></div><h2 style="margin-top:22px">Cierres anteriores</h2><div id="cj-h"></div>`;
    async function cargar() {
      const d = await C.api(`/api/pos/caja?suc=${P.suc}`);
      $('#cj-c').innerHTML = d.cajas.length ? d.cajas.map((c) => {
        if (!c.turno) return `<div class="card ps-caja"><div class="pc-top"><h2>${esc(c.nombre)}</h2><span class="badge">Cerrada</span></div><p class="muted">Abrila con el fondo de cambio para empezar a vender.</p><button class="btn" data-abrir="${c.id}">Abrir caja</button></div>`;
        const t = c.turno, r = t.resumen;
        return `<div class="card ps-caja abierta"><div class="pc-top"><h2>${esc(c.nombre)}</h2><span class="badge ps-b-ok">Abierta</span><span class="muted">desde ${C.fmtFecha(t.abierto_en)} · ${esc(t.abierto_por_nombre)}</span></div>
          <div class="ps-kpis"><div><small>Ventas</small><b>${r.ventas}</b></div><div><small>Vendido</small><b>${pesos(r.total_ventas)}</b></div><div><small>Propinas</small><b>${pesos(r.propinas)}</b></div><div><small>Comensales</small><b>${r.comensales}</b></div></div>
          <div class="tbl-wrap"><table><thead><tr><th>Medio</th><th class="num">Fondo</th><th class="num">Ventas</th><th class="num">Vuelto</th><th class="num">Cobros CC</th><th class="num">Ingresos</th><th class="num">Egresos</th><th class="num">Retiros</th><th class="num">En caja</th></tr></thead>
          <tbody>${r.medios.map((m) => `<tr><td>${esc(m.medio)}</td><td class="num">${m.fondo ? pesos(m.fondo) : ''}</td><td class="num">${pesos(m.ventas)}</td><td class="num">${m.vuelto ? '-' + pesos(m.vuelto) : ''}</td><td class="num">${m.cobros ? pesos(m.cobros) : ''}</td><td class="num">${m.ingresos ? pesos(m.ingresos) : ''}</td><td class="num">${m.egresos ? '-' + pesos(m.egresos) : ''}</td><td class="num">${m.retiros ? '-' + pesos(m.retiros) : ''}</td><td class="num tot">${m.tipo === 'CUENTA_CORRIENTE' ? '<span class="muted">a cobrar</span>' : pesos(m.esperado)}</td></tr>`).join('')}</tbody></table></div>
          <div class="form-actions" style="justify-content:flex-start"><button class="btn sec" data-mov="INGRESO" data-t="${t.id}">+ Ingreso</button><button class="btn sec" data-mov="EGRESO" data-t="${t.id}">− Egreso / gasto</button><button class="btn sec" data-mov="RETIRO" data-t="${t.id}">Retiro</button>
            <button class="btn sec" data-det="${t.id}">Ver detalle</button><span style="flex:1"></span><button class="btn danger" data-cerrar="${t.id}">Cerrar caja (arqueo)</button></div></div>`;
      }).join('') : `<div class="card muted">No hay cajas en esta sucursal.${puede('posConfig') ? ' Creala en Configuración del POS → General.' : ''}</div>`;
      $('#cj-h').innerHTML = d.historial.length ? `<div class="tbl-wrap"><table><thead><tr><th>Caja</th><th>Apertura</th><th>Cierre</th><th>Cerró</th><th class="num">Vendido</th><th class="num">Diferencia</th><th></th></tr></thead><tbody>${d.historial.map((h) => `<tr><td>${esc(h.caja)}</td><td>${C.fmtFecha(h.abierto_en)}</td><td>${C.fmtFecha(h.cerrado_en)}</td><td>${esc(h.cerrado_por || '')}</td><td class="num">${pesos(h.total)}</td><td class="num ${h.diferencia && Math.abs(h.diferencia) > 0.5 ? (h.diferencia < 0 ? 'ps-neg' : 'ps-pos') : ''}">${h.diferencia == null ? '' : pesos(h.diferencia)}</td><td><button class="btn ghost sm" data-det="${h.id}">Ver</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Todavía no hay cierres.</p>';
      $$('[data-abrir]').forEach((b) => (b.onclick = async () => { const f = await pedir('Abrir caja', { label: 'Fondo de cambio inicial ($)', tipo: 'number', valor: '0', ok: 'Abrir' }); if (f === null) return; conCarga(null, async () => { await C.api(`/api/pos/cajas/${b.dataset.abrir}/abrir`, { method: 'POST', body: { fondo: f } }); cargar(); }); }));
      $$('[data-mov]').forEach((b) => (b.onclick = () => movCaja(Number(b.dataset.t), b.dataset.mov)));
      $$('[data-det]').forEach((b) => (b.onclick = () => detalleTurno(Number(b.dataset.det))));
      $$('[data-cerrar]').forEach((b) => (b.onclick = () => cerrarTurno(Number(b.dataset.cerrar))));
    }
    function movCaja(tid, tipo) {
      const ms = medios().filter((m) => m.tipo !== 'CUENTA_CORRIENTE');
      const md = C.modal(`<h2>${{ INGRESO: 'Ingreso de dinero', EGRESO: 'Egreso / gasto', RETIRO: 'Retiro de caja' }[tipo]}</h2>
        <div class="row"><div class="f"><label>Medio</label><select id="mc-m">${ms.map((m) => `<option value="${m.id}">${esc(m.nombre)}</option>`).join('')}</select></div><div class="f"><label>Monto</label><input id="mc-v" type="number" inputmode="decimal"></div></div>
        <label style="margin-top:10px">Motivo</label><input id="mc-mo" placeholder="${tipo === 'EGRESO' ? 'Ej.: hielo, proveedor de pan' : tipo === 'RETIRO' ? 'Ej.: retiro a caja fuerte' : 'Ej.: cambio'}">
        <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="mc-ok">Registrar</button></div>`);
      $('#mc-ok', md).onclick = () => conCarga($('#mc-ok', md), async () => { await C.api(`/api/pos/turnos/${tid}/movimiento`, { method: 'POST', body: { tipo, medio_id: $('#mc-m', md).value, monto: $('#mc-v', md).value, motivo: $('#mc-mo', md).value } }); C.closeModal(); cargar(); });
    }
    async function cerrarTurno(tid) {
      const [t, sal, cjs] = await Promise.all([C.api(`/api/pos/turnos/${tid}`), C.api(`/api/pos/salon?suc=${P.suc}`), C.api(`/api/pos/caja?suc=${P.suc}`)]);
      const sinCobrar = cjs.cajas.filter((c) => c.turno).length > 1 ? 0 : sal.ventas.filter((x) => ['ABIERTA', 'CUENTA'].includes(x.estado)).length;
      const filas = t.resumen.medios.filter((m) => m.tipo !== 'CUENTA_CORRIENTE');
      const md = C.modal(`<h2>Cerrar ${esc(t.caja)} · arqueo</h2><p class="muted">Contá lo que hay en la caja y anotalo. Los medios electrónicos vienen completos con lo registrado: corregilos si el cierre del posnet o de Mercado Pago da distinto.</p>
        ${sinCobrar ? `<div class="cj-no">${VIC.svg('receta', 40)}<span><b>${sinCobrar === 1 ? 'Queda 1 venta sin cobrar' : `Quedan ${sinCobrar} ventas sin cobrar`}</b><small>Si cerrás la caja, no se van a poder cobrar hasta que se abra de nuevo.</small></span></div>` : ''}
        <div class="tbl-wrap"><table><thead><tr><th>Medio</th><th class="num">Según sistema</th><th class="num">Contado</th><th class="num">Diferencia</th></tr></thead><tbody>${filas.map((m) => `<tr><td>${esc(m.medio)}</td><td class="num">${pesos2(m.esperado)}</td><td class="num"><input class="ps-arq" data-m="${m.medio_id}" data-e="${m.esperado}" type="number" inputmode="decimal" value="${m.tipo === 'EFECTIVO' ? '' : m.esperado}" placeholder="${m.esperado}"></td><td class="num" data-d="${m.medio_id}"></td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="3"><b>Diferencia total</b></td><td class="num" id="ct-dt"></td></tr></tfoot></table></div>
        <label style="margin-top:10px">Notas del cierre</label><input id="ct-n">
        <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn danger" id="ct-ok">Cerrar caja</button></div>`, { wide: true });
      const calc = () => { let dt = 0; $$('.ps-arq', md).forEach((i) => { const e = Number(i.dataset.e), v = i.value === '' ? e : Number(i.value), d = Math.round((v - e) * 100) / 100; dt += d; const c = $(`[data-d="${i.dataset.m}"]`, md); c.textContent = d ? pesos2(d) : '✓'; c.className = 'num ' + (d < 0 ? 'ps-neg' : d > 0 ? 'ps-pos' : ''); }); $('#ct-dt', md).textContent = pesos2(dt); };
      $$('.ps-arq', md).forEach((i) => (i.oninput = calc)); calc();
      $('#ct-ok', md).onclick = () => conCarga($('#ct-ok', md), async () => {
        const dec = {}; $$('.ps-arq', md).forEach((i) => { dec[i.dataset.m] = i.value === '' ? Number(i.dataset.e) : Number(i.value); });
        if (filas.some((m) => m.tipo === 'EFECTIVO') && $$('.ps-arq', md).some((i) => i.value === '' && filas.find((m) => String(m.medio_id) === i.dataset.m).tipo === 'EFECTIVO') && !confirm('No anotaste el efectivo contado: se toma lo del sistema. ¿Cerrar igual?')) return;
        const r = await C.api(`/api/pos/turnos/${tid}/cerrar`, { method: 'POST', body: { declarado: dec, notas: $('#ct-n', md).value } });
        C.closeModal(); C.toast(`Caja cerrada · diferencia ${pesos2(r.diferencia)}`, Math.abs(r.diferencia) > 0.5); await cargar(); detalleTurno(tid, true);
      });
    }
    await cargar(); vivo(main.firstElementChild, cargar, { cada: 5000 });
  }
  async function detalleTurno(tid, imprimir = false) {
    const t = await C.api(`/api/pos/turnos/${tid}`);
    const r = t.resumen;
    const html = `<h2>${esc(t.caja)} · ${esc(t.sucursal)}</h2><p class="muted" style="margin-top:-8px">Abrió ${esc(t.abierto_por_nombre)} ${C.fmtFecha(t.abierto_en)}${t.cerrado_en ? ` · cerró ${esc(t.cerrado_por_nombre || '')} ${C.fmtFecha(t.cerrado_en)}` : ' · abierta'}</p>
      <div class="ps-kpis"><div><small>Ventas</small><b>${r.ventas}</b></div><div><small>Vendido</small><b>${pesos(r.total_ventas)}</b></div><div><small>Propinas</small><b>${pesos(r.propinas)}</b></div><div><small>Diferencia</small><b class="${t.diferencia < 0 ? 'ps-neg' : ''}">${t.diferencia == null ? '-' : pesos2(t.diferencia)}</b></div></div>
      <div class="tbl-wrap"><table><thead><tr><th>Medio</th><th class="num">Sistema</th><th class="num">Contado</th></tr></thead><tbody>${r.medios.filter((m) => m.tipo !== 'CUENTA_CORRIENTE').map((m) => `<tr><td>${esc(m.medio)}</td><td class="num">${pesos2(t.esperado ? t.esperado[m.medio_id] ?? m.esperado : m.esperado)}</td><td class="num">${t.declarado ? pesos2(t.declarado[m.medio_id] ?? 0) : '-'}</td></tr>`).join('')}</tbody></table></div>
      ${t.movimientos.length ? `<h3>Movimientos de caja</h3><div class="tbl-wrap"><table><tbody>${t.movimientos.map((x) => `<tr><td>${hora(x.creado_en)}</td><td>${x.tipo}</td><td>${esc(x.medio)}</td><td>${esc(x.motivo)}</td><td class="num">${pesos2(x.monto)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <h3>Cobros (${t.pagos.length})</h3><div class="tbl-wrap" style="max-height:260px;overflow:auto"><table><tbody>${t.pagos.map((p) => `<tr class="${p.anulado ? 'ps-anul' : ''}"><td>${hora(p.creado_en)}</td><td>${p.numero ? 'Venta ' + p.numero : 'Cobro CC ' + esc(p.cliente || '')}</td><td>${esc(p.medio)}${p.referencia ? ' · ' + esc(p.referencia) : ''}</td><td class="num">${pesos2(p.monto)}${p.vuelto ? ` <small>(vuelto ${pesos(p.vuelto)})</small>` : ''}</td></tr>`).join('')}</tbody></table></div>
      ${t.notas ? `<p>📝 ${esc(t.notas)}</p>` : ''}`;
    const md = C.modal(html + '<div class="form-actions"><button class="btn sec" id="dt-imp">🖨️ Imprimir cierre</button><button class="btn" data-close>Cerrar</button></div>', { wide: true });
    const imp = () => imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><style>@page{size:80mm auto;margin:3mm}body{font:11px/1.3 'Courier New',monospace;width:72mm}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:1px 0}.num{text-align:right}h2,h3{font-size:13px;margin:6px 0}.ps-kpis{display:flex;flex-wrap:wrap;gap:6px}.ps-kpis div{width:45%}small{display:block}.muted{color:#444}</style></head><body>${html}</body></html>`);
    $('#dt-imp', md).onclick = imp; if (imprimir) imp();
  }
  // =====================================================================
  // PEDIDOS ONLINE (bandeja del local)
  // =====================================================================
  const urlPedir = (m) => `${location.origin}/pedir?l=${P.suc}${m ? '&m=' + m : ''}`;
  async function vistaOnline(main) {
    await inicio();
    let d = null, vistos = null;
    main.innerHTML = `<div class="ps-head"><h1>Pedidos online</h1>${selSuc(() => { vistos = null; cargar(); })}<span class="spacer"></span><span id="on-sw"></span>
      <a class="btn sec sm" id="on-ver" target="_blank" rel="noopener">Ver la página</a><button class="btn sec sm" id="on-qr">QR para compartir</button></div><div id="on-c"></div>`;
    $('#on-qr').onclick = () => qrModal(urlPedir(), 'Pedí online');
    async function cargar() {
      d = await C.api(`/api/pos/online?suc=${P.suc}`);
      const nuevos = d.pedidos.filter((p) => p.estado === 'NUEVO');
      const ids = new Set(nuevos.map((p) => p.id));
      if (vistos && [...ids].some((i) => !vistos.has(i))) beep();
      vistos = ids; pintar();
    }
    function pintar() {
      const c = d.config; $('#on-ver').href = urlPedir();
      $('#on-sw').innerHTML = c.activo ? `<label class="ps-sw ${c.abierto ? 'on' : ''}"><input type="checkbox" id="on-ab" ${c.abierto ? 'checked' : ''}> ${c.abierto ? '🟢 Tomando pedidos' : '🔴 Pedidos pausados'}</label>` : '';
      if ($('#on-ab')) $('#on-ab').onchange = (e) => conCarga(null, async () => { await C.api(`/api/pos/online/config/${P.suc}`, { method: 'PUT', body: { abierto: e.target.checked } }); cargar(); });
      if (!c.activo) { $('#on-c').innerHTML = `<div class="card">El pedido online está apagado en esta sucursal.${puede('posConfig') ? ' Activalo en <a href="#/pos-config?tab=online">Configuración del POS → Pedido online</a>.' : ' Pedile al encargado que lo active.'}</div>`; return; }
      const nuevos = d.pedidos.filter((p) => p.estado === 'NUEVO'), resto = d.pedidos.filter((p) => p.estado !== 'NUEVO');
      const EST = { NUEVO: 'sin confirmar', ACEPTADO: 'aceptado', RECHAZADO: 'rechazado', CANCELADO: 'cancelado' };
      const combo = (p) => (p.combinado.length ? `<div class="on-combo">🔗 Pedido combinado: el cliente también le pidió a ${p.combinado.map((x) => `<b>${esc(x.local)}</b> (#${x.id} · ${pesos(x.total)} · ${EST[x.estado]})`).join(', ')}. Cada local lo prepara, lo lleva y lo cobra por separado.</div>` : '');
      const tipoTxt = (p) => (p.tipo === 'DELIVERY' ? '🛵 Delivery' : p.tipo === 'RETIRO' ? '🏪 Retira en el local' : `📍 Mesa ${esc(p.mesa || '')}`);
      $('#on-c').innerHTML = `${nuevos.length ? `<h2>Para confirmar (${nuevos.length})</h2><div class="ps-on-l">${nuevos.map((p) => `<div class="card ps-on nuevo"><div class="on-top"><b>${tipoTxt(p)}</b><span class="muted">#${p.id} · hace ${durTxt(minutos(p.creado_en))}</span></div>${combo(p)}${p.para ? `<div class="on-nota"><b>Para las ${esc(p.para)}</b>: no va a cocina hasta que lo mandes desde la venta, o marcá "Mandar a cocina".</div>` : ''}
          <div class="on-cli"><b>${esc(p.nombre)}</b>${p.telefono ? ` · <a href="https://wa.me/${esc(p.telefono.replace(/\D/g, '').replace(/^0/, '').replace(/^(?!54)/, '549'))}" target="_blank" rel="noopener">${esc(p.telefono)}</a>` : ''}${p.direccion ? `<div>📍 ${esc(p.direccion)}</div>` : ''}</div>
          <div class="on-items">${p.items.map((i) => `<div><span><b>${i.cantidad}</b> ${esc(i.nombre)}${i.nota ? ` <small>» ${esc(i.nota)}</small>` : ''}</span><span>${pesos(i.cantidad * i.precio)}</span></div>`).join('')}${p.envio ? `<div><span>Envío</span><span>${pesos(p.envio)}</span></div>` : ''}<div class="t"><span>Total</span><span>${pesos(p.total)}</span></div></div>
          ${p.tipo !== 'MESA' ? `<div class="muted">💳 ${esc(p.pago_txt)}${p.paga_con ? ` · paga con ${pesos(p.paga_con)}` : ''}</div>` : ''}${p.nota ? `<div class="on-nota">📝 ${esc(p.nota)}</div>` : ''}
          <div class="on-acc">${p.tipo !== 'MESA' ? `<select data-dem="${p.id}">${[15, 20, 30, 40, 45, 60, 75, 90].map((m) => `<option value="${m}" ${m === c.demora ? 'selected' : ''}>${m} min</option>`).join('')}</select>` : ''}<label class="check"><input type="checkbox" data-env="${p.id}" ${p.para ? '' : 'checked'}> Mandar a cocina</label>
            <span style="flex:1"></span><button class="btn ghost" data-rech="${p.id}">Rechazar</button><button class="btn ok" data-acep="${p.id}">Aceptar</button></div></div>`).join('')}</div>` : '<div class="card ps-on-vacio">🛎️ No hay pedidos esperando. Cuando entre uno suena y aparece acá.</div>'}
        <h2 style="margin-top:20px">Hoy</h2>${resto.length ? `<div class="tbl-wrap"><table><thead><tr><th>#</th><th>Hora</th><th>Tipo</th><th>Cliente</th><th>Estado</th><th class="num">Total</th><th></th></tr></thead><tbody>${resto.map((p) => `<tr class="${['RECHAZADO', 'CANCELADO'].includes(p.estado) ? 'ps-anul' : ''}"><td>${p.id}</td><td>${hora(p.creado_en)}</td><td>${tipoTxt(p)}</td><td>${esc(p.nombre)}${p.combinado.length ? ' <span class="badge ps-b-cuenta">🔗 combinado</span>' : ''}</td>
          <td>${p.estado === 'ACEPTADO' ? esc(p.seguimiento ? p.seguimiento.texto : 'Aceptado') : p.estado === 'RECHAZADO' ? `Rechazado${p.motivo ? ': ' + esc(p.motivo) : ''}` : 'Cancelado por el cliente'}${p.atendio ? ` <small class="muted">· ${esc(p.atendio)}</small>` : ''}</td><td class="num">${pesos(p.total)}</td>
          <td>${p.venta_id ? `<button class="btn ghost sm" data-venta="${p.venta_id}" data-t="${p.tipo}">Abrir</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Todavía no hubo pedidos hoy.</p>'}`;
      $$('[data-acep]').forEach((b) => (b.onclick = () => conCarga(b, async () => {
        const id = b.dataset.acep, dem = $(`[data-dem="${id}"]`), env = $(`[data-env="${id}"]`);
        if (!(await conCaja())) return;
        const r = await C.api(`/api/pos/online/${id}/aceptar`, { method: 'POST', body: { demora: dem ? dem.value : null, enviar: env ? env.checked : true } });
        C.toast(`Pedido aceptado · venta creada${env && env.checked ? ' y enviada a cocina' : ''}`); await cargar();
        if (r.venta_id && env && !env.checked) irA(d.pedidos.find((p) => String(p.id) === id).tipo === 'DELIVERY' ? 'delivery' : d.pedidos.find((p) => String(p.id) === id).tipo === 'MESA' ? 'salon' : 'mostrador', `v=${r.venta_id}`);
      })));
      $$('[data-rech]').forEach((b) => (b.onclick = () => {
        const md = C.modal(`<h2>Rechazar pedido #${b.dataset.rech}</h2><p class="muted">El cliente ve el motivo en la página de su pedido.</p><div class="ps-menu">${['Estamos sin cocina en este momento', 'No llegamos a esa zona', 'Se nos terminó un producto del pedido', 'Estamos cerrando'].map((m) => `<button class="btn sec" data-m="${esc(m)}">${esc(m)}</button>`).join('')}</div><label style="margin-top:10px">Otro motivo</label><input id="rc-m"><div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn danger" id="rc-ok">Rechazar</button></div>`);
        const ir = (motivo) => conCarga(null, async () => { await C.api(`/api/pos/online/${b.dataset.rech}/rechazar`, { method: 'POST', body: { motivo } }); C.closeModal(); cargar(); });
        $$('[data-m]', md).forEach((x) => (x.onclick = () => ir(x.dataset.m))); $('#rc-ok', md).onclick = () => ir($('#rc-m', md).value);
      }));
      $$('[data-venta]').forEach((b) => (b.onclick = () => irA(b.dataset.t === 'DELIVERY' ? 'delivery' : b.dataset.t === 'MESA' ? 'salon' : 'mostrador', `v=${b.dataset.venta}`)));
    }
    await cargar();
    vivo(main.firstElementChild, cargar, { cada: 3000 });
  }
  async function qrModal(url, titulo) {
    const svg = await svgQR(url);
    const md = C.modal(`<h2>${esc(titulo)}</h2><div class="ps-qr">${svg}</div><p style="word-break:break-all"><a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a></p>
      <div class="form-actions"><button class="btn sec" id="qr-cop">Copiar link</button><button class="btn sec" id="qr-imp">🖨️ Imprimir</button><button class="btn" data-close>Cerrar</button></div>`);
    $('#qr-cop', md).onclick = () => { navigator.clipboard && navigator.clipboard.writeText(url); C.toast('Link copiado'); };
    $('#qr-imp', md).onclick = () => imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial;text-align:center;padding:20mm}svg{width:90mm;height:90mm}h1{font-size:30px}</style></head><body><h1>${esc(titulo)}</h1>${svg}<p>Escaneá con la cámara del celular</p></body></html>`);
  }
  // =====================================================================
  // PRESUPUESTOS DE EVENTOS
  // =====================================================================
  const PRES_EST = { BORRADOR: ['Borrador', ''], ENVIADO: ['Enviado', 'ps-b-cuenta'], ACEPTADO: ['Aceptado', 'ps-b-ok'], RECHAZADO: ['Rechazado', 'ps-b-anul'] };
  const SECCIONES_BASE = ['RECEPCIÓN', 'ENTRADA', 'PRINCIPAL', 'BEBIDAS', 'POSTRE'];
  const PIE_BASE = '* Si los asistentes desean llevar torta, dulces u otros productos para el momento del postre, se cobrará adicionalmente el valor de un café por persona.';
  const CANTS = [[1, '1 por persona'], [0.5, '1 cada dos'], [1 / 3, '1 cada tres'], [0.25, '1 cada cuatro'], [2, '2 por persona'], [3, '3 por persona']];
  const urlPres = (t, prev) => `${location.origin}/presupuesto?t=${t}${prev ? '&prev=1&r=' + Date.now() : ''}`;
  async function vistaPresupuestos(main) {
    const pid = param('p');
    if (pid) return editorPresupuesto(main, pid === 'nuevo' ? null : Number(pid));
    main.innerHTML = `<div class="ps-head"><h1>Presupuestos de eventos</h1><span class="spacer"></span><button class="btn" id="pr-n">+ Nuevo presupuesto</button></div>
      <p class="sub">Armá el menú por persona con los productos del maestro: el precio se calcula solo con los precios de venta y le mandás al cliente un link con el presupuesto.</p><div id="pr-l"></div>`;
    $('#pr-n').onclick = () => irA('presupuestos', 'p=nuevo');
    const l = await C.api('/api/presupuestos');
    $('#pr-l').innerHTML = l.length ? `<div class="tbl-wrap"><table><thead><tr><th>N°</th><th>Cliente</th><th>Ocasión</th><th>Fecha</th><th class="num">Personas</th><th class="num">Por persona</th><th class="num">Total</th><th>Estado</th><th></th></tr></thead><tbody>${l.map((p) => `<tr class="ps-click" data-p="${p.id}"><td>${p.numero}</td><td><b>${esc(p.cliente)}</b></td><td>${esc(p.ocasion || '')}</td><td>${p.fecha_evento ? esc(p.fecha_evento.split('-').reverse().join('/')) : ''}</td><td class="num">${p.personas}</td><td class="num">${p.precio_final == null ? '—' : pesos(p.precio_final)}</td><td class="num">${p.precio_final == null ? '' : pesos(p.precio_final * p.personas)}</td><td><span class="badge ${PRES_EST[p.estado][1]}">${PRES_EST[p.estado][0]}</span></td><td><a class="btn ghost sm" href="${esc(urlPres(p.token))}" target="_blank" rel="noopener" data-x>Ver</a></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card ps-on-vacio">Todavía no hay presupuestos. Tocá <b>+ Nuevo presupuesto</b>.</div>';
    $$('#pr-l [data-p]').forEach((tr) => (tr.onclick = (e) => { if (!e.target.closest('[data-x]')) irA('presupuestos', `p=${tr.dataset.p}`); }));
  }
  async function editorPresupuesto(main, id) {
    const sucs = await C.api('/api/presupuestos/sucursales');
    let p = id ? await C.api(`/api/presupuestos/${id}`) : { cliente: '', contacto: '', ocasion: '', fecha_evento: '', hora: '', personas: 20, sucursal_id: Number(localStorage.getItem('pos_suc')) || (sucs[0] || {}).id, estado: 'BORRADOR', validez_dias: 15,
      ajuste_pct: 0, redondeo: 500, precio_manual: null, mostrar_total: true, nota_pie: PIE_BASE, secciones: SECCIONES_BASE.map((t) => ({ titulo: t, lineas: [] })), calculo: null };
    let prods = [], prodsSuc = null, timer = null, guardando = false, pendiente = false;
    const cargarProds = async () => { if (prodsSuc !== p.sucursal_id) { prods = await C.api(`/api/presupuestos/productos?suc=${p.sucursal_id || 0}`); prodsSuc = p.sucursal_id; } };
    await cargarProds();
    const estado = (t) => { const e = document.getElementById('pr-est'); if (e) e.textContent = t; };
    const nomProd = (i) => (prods.find((x) => x.id === i) || {}).nombre || `#${i}`;
    main.innerHTML = `<div class="pr-ed"><div class="pr-izq">
      <div class="ps-head"><button class="btn ghost" id="pr-v">← Presupuestos</button><h1 id="pr-tit"></h1><span class="spacer"></span><span id="pr-est" class="muted"></span></div>
      <div class="card"><h2>Evento</h2>
        <div class="row"><div class="f w"><label>Cliente / nombre del presupuesto</label><input id="f-cliente" placeholder="Ej.: Charlie"></div><div class="f"><label>Contacto</label><input id="f-contacto" placeholder="Teléfono o email"></div></div>
        <div class="row" style="margin-top:10px"><div class="f"><label>Ocasión</label><input id="f-ocasion" placeholder="Ej.: Cumpleaños de 30"></div><div class="f"><label>Fecha</label><input id="f-fecha_evento" type="date"></div><div class="f s"><label>Hora</label><input id="f-hora" placeholder="21:00"></div><div class="f s"><label>Personas</label><input id="f-personas" type="number" min="1"></div></div>
        <div class="row" style="margin-top:10px"><div class="f"><label>Precios de</label><select id="f-sucursal_id">${sucs.map((s) => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('')}</select></div><div class="f"><label>Estado</label><select id="f-estado">${Object.entries(PRES_EST).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></div><div class="f s"><label>Validez (días)</label><input id="f-validez_dias" type="number" min="1"></div></div></div>
      <div class="card"><h2>Menú por persona</h2><p class="muted" style="margin-top:-6px">Cada línea puede ser un producto del maestro, una elección entre varios productos o un texto libre. La cantidad es <b>por persona</b>, o una <b>cantidad fija</b> para todo el evento (ej.: 1 torta, 10 pizzas).</p><div id="pr-secs"></div>
        <div class="form-actions" style="justify-content:flex-start"><button class="btn sec" id="pr-addsec">+ Sección</button></div></div>
      <div class="card"><h2>Precio</h2><div id="pr-precio"></div>
        <div class="row" style="margin-top:12px"><div class="f s"><label>Ajuste %</label><input id="f-ajuste_pct" type="number" step="1" title="Margen (+) o descuento (−) sobre el costo calculado"></div><div class="f s"><label>Redondear a</label><select id="f-redondeo">${[1, 100, 500, 1000, 5000].map((r) => `<option value="${r}">${r === 1 ? 'Sin redondeo' : pesos(r)}</option>`).join('')}</select></div>
          <div class="f"><label>Precio por persona a mano (opcional)</label><input id="f-precio_manual" type="number" placeholder="Vacío = el calculado"></div></div>
        <label class="check" style="margin-top:10px"><input type="checkbox" id="f-mostrar_total"> Mostrar también el total para todas las personas</label>
        <label style="margin-top:12px">Nota al pie</label><textarea id="f-nota_pie" rows="3"></textarea></div>
      <div class="form-actions pr-acc"><button class="btn ghost sm" id="pr-del">Eliminar</button><button class="btn ghost sm" id="pr-dup">Duplicar</button><span style="flex:1"></span><button class="btn sec sm" id="pr-wa">WhatsApp</button><button class="btn sec sm" id="pr-cop">Copiar link</button><button class="btn sec sm" id="pr-ver">Ver / imprimir</button><button class="btn" id="pr-ok">Guardar</button></div>
      </div><div class="pr-der"><div class="pr-prev-tit">Así lo ve el cliente</div><iframe id="pr-if" title="Vista previa"></iframe></div></div>`;
    const campos = ['cliente', 'contacto', 'ocasion', 'fecha_evento', 'hora', 'personas', 'sucursal_id', 'estado', 'validez_dias', 'ajuste_pct', 'redondeo', 'precio_manual', 'nota_pie'];
    for (const k of campos) { const el = $(`#f-${k}`); el.value = p[k] ?? ''; el.oninput = el.onchange = async () => { p[k] = el.type === 'number' || k === 'sucursal_id' || k === 'redondeo' ? (el.value === '' ? (k === 'precio_manual' ? null : '') : Number(el.value)) : el.value; if (k === 'sucursal_id') { await cargarProds(); pintarSecs(); } programar(); }; }
    $('#f-mostrar_total').checked = p.mostrar_total; $('#f-mostrar_total').onchange = (e) => { p.mostrar_total = e.target.checked; programar(); };
    $('#pr-v').onclick = () => irA('presupuestos');
    const titulo = () => { $('#pr-tit').textContent = p.id ? `Presupuesto N° ${p.numero}` : 'Nuevo presupuesto'; };
    titulo();
    function pintarSecs() {
      const cl = p.calculo ? p.calculo.secciones : null;
      $('#pr-secs').innerHTML = p.secciones.map((s, si) => `<div class="pr-sec" data-s="${si}"><div class="pr-sec-h"><input class="pr-sec-t" value="${esc(s.titulo)}" list="pr-tits" placeholder="Título (ej.: ENTRADA)"><button class="btn ghost sm" data-ms="-1" title="Subir">↑</button><button class="btn ghost sm" data-ms="1" title="Bajar">↓</button><button class="btn ghost sm" data-xs title="Quitar sección">✕</button></div>
        ${s.lineas.map((l, li) => {
          const costo = p.calculo && p.calculo._lineas ? p.calculo._lineas[`${si}-${li}`] : null;
          let cuerpo = '';
          if (l.tipo === 'PRODUCTO') cuerpo = `<button class="pr-pick" data-pick>${l.productos[0] ? esc(nomProd(l.productos[0])) : 'Elegir producto…'}</button>${cantSel(l)}`;
          if (l.tipo === 'ELECCION') cuerpo = `<span class="pr-chips">${l.productos.map((i) => `<span class="pr-chip">${esc(nomProd(i))}<b data-qp="${i}">×</b></span>`).join('')}<button class="pr-pick sm" data-pick>+ opción</button></span>${cantSel(l)}<select class="pr-modo" title="Cómo se calcula el precio"><option value="PROMEDIO" ${l.modo !== 'MAXIMO' ? 'selected' : ''}>precio promedio</option><option value="MAXIMO" ${l.modo === 'MAXIMO' ? 'selected' : ''}>precio más alto</option></select>`;
          if (l.tipo === 'TEXTO') cuerpo = `<span class="pr-txt-p">$ por persona <input class="pr-num" data-k="precio" type="number" value="${l.precio || ''}" placeholder="0"></span><span class="pr-txt-p">$ fijo del evento <input class="pr-num" data-k="fijo" type="number" value="${l.fijo || ''}" placeholder="0"></span>`;
          return `<div class="pr-lin" data-l="${li}"><span class="pr-tipo t-${l.tipo.toLowerCase()}">${{ PRODUCTO: 'Producto', ELECCION: 'A elección', TEXTO: 'Texto' }[l.tipo]}</span><div class="pr-lin-c">${cuerpo}
            <input class="pr-texto" value="${esc(l.texto || '')}" placeholder="${l.tipo === 'TEXTO' ? 'Texto (ej.: Consultar por otras opciones)' : l.tipo === 'ELECCION' ? 'Encabezado (ej.: Trago a elección)' : 'Texto para el cliente (vacío = automático)'}">
            <label class="check pr-dest"><input type="checkbox" ${l.destacado ? 'checked' : ''}> cursiva</label></div>
            <span class="pr-costo">${costo != null ? pesos(costo) + '<small>/pers.</small>' : ''}</span><span class="pr-lin-b"><button class="btn ghost sm" data-ml="-1">↑</button><button class="btn ghost sm" data-ml="1">↓</button><button class="btn ghost sm" data-xl>✕</button></span></div>`;
        }).join('')}
        <div class="pr-add"><button class="btn ghost sm" data-add="PRODUCTO">+ Producto</button><button class="btn ghost sm" data-add="ELECCION">+ A elección</button><button class="btn ghost sm" data-add="TEXTO">+ Texto</button></div></div>`).join('') + `<datalist id="pr-tits">${SECCIONES_BASE.concat(['BEBIDAS SIN ALCOHOL', 'BRINDIS', 'MESA DULCE', 'FIN DE FIESTA', 'MÚSICA', 'SERVICIO']).map((t) => `<option value="${t}">`).join('')}</datalist>`;
      $$('#pr-secs .pr-sec').forEach((sd) => {
        const si = Number(sd.dataset.s), s = p.secciones[si];
        $('.pr-sec-t', sd).oninput = (e) => { s.titulo = e.target.value; programar(); };
        $$('[data-ms]', sd).forEach((b) => (b.onclick = () => { const j = si + Number(b.dataset.ms); if (j < 0 || j >= p.secciones.length) return; [p.secciones[si], p.secciones[j]] = [p.secciones[j], p.secciones[si]]; pintarSecs(); programar(); }));
        $('[data-xs]', sd).onclick = () => { if (s.lineas.length && !confirm(`¿Quitar la sección ${s.titulo || ''}?`)) return; p.secciones.splice(si, 1); pintarSecs(); programar(); };
        $$('[data-add]', sd).forEach((b) => (b.onclick = () => { const l = { tipo: b.dataset.add, productos: [], cantidad: 1, texto: '', modo: 'PROMEDIO' }; s.lineas.push(l); pintarSecs(); programar(); if (l.tipo !== 'TEXTO') elegirProductos(l, l.tipo === 'ELECCION'); }));
        $$('.pr-lin', sd).forEach((ld) => {
          const li = Number(ld.dataset.l), l = s.lineas[li];
          const pick = $('[data-pick]', ld); if (pick) pick.onclick = () => elegirProductos(l, l.tipo === 'ELECCION');
          $$('[data-qp]', ld).forEach((x) => (x.onclick = () => { l.productos = l.productos.filter((i) => i !== Number(x.dataset.qp)); pintarSecs(); programar(); }));
          const cs = $('.pr-cant', ld); if (cs) cs.onchange = async () => {
            if (cs.value === 'otra') { const v = await pedir('Cantidad por persona', { tipo: 'number', valor: l.fija ? 1 : l.cantidad, label: 'Ej.: 0.5 = uno cada dos personas; 2 = dos por persona' }); if (v) { l.cantidad = Number(v); l.fija = false; } }
            else if (cs.value === 'fija') { const v = await pedir('Cantidad fija para todo el evento', { tipo: 'number', valor: l.fija ? l.cantidad : 1, label: 'No depende de cuántas personas vengan. Ej.: 1 torta, 10 pizzas, 3 champagnes' }); if (v && Number(v) > 0) { l.cantidad = Number(v); l.fija = true; } }
            else if (cs.value !== 'fija-act') { l.cantidad = Number(cs.value); l.fija = false; }
            pintarSecs(); programar(); };
          const md = $('.pr-modo', ld); if (md) md.onchange = () => { l.modo = md.value; programar(); };
          $$('.pr-num', ld).forEach((i) => (i.oninput = () => { l[i.dataset.k] = Number(i.value) || 0; programar(); }));
          $('.pr-texto', ld).oninput = (e) => { l.texto = e.target.value; programar(); };
          $('.pr-dest input', ld).onchange = (e) => { l.destacado = e.target.checked; programar(); };
          $$('[data-ml]', ld).forEach((b) => (b.onclick = () => { const j = li + Number(b.dataset.ml); if (j < 0 || j >= s.lineas.length) return; [s.lineas[li], s.lineas[j]] = [s.lineas[j], s.lineas[li]]; pintarSecs(); programar(); }));
          $('[data-xl]', ld).onclick = () => { s.lineas.splice(li, 1); pintarSecs(); programar(); };
        });
      });
    }
    function cantSel(l) {
      if (l.fija) return `<select class="pr-cant pr-cant-fija" title="Cantidad fija para todo el evento"><option value="fija-act" selected>${cant(l.cantidad)} en total (fijo)</option><option value="fija">Cambiar cantidad fija…</option>${CANTS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}<option value="otra">Otra por persona…</option></select>`;
      const conocida = CANTS.some(([v]) => Math.abs(v - l.cantidad) < 1e-6);
      return `<select class="pr-cant">${CANTS.map(([v, t]) => `<option value="${v}" ${Math.abs(v - l.cantidad) < 1e-6 ? 'selected' : ''}>${t}</option>`).join('')}${conocida ? '' : `<option value="${l.cantidad}" selected>${cant(l.cantidad)} por persona</option>`}<option value="otra">Otra por persona…</option><option value="fija">Cantidad fija para el evento…</option></select>`; }
    function elegirProductos(l, multi) {
      const md = C.modal(`<h2>${multi ? 'Opciones a elección' : 'Elegí el producto'}</h2><input id="ep-q" placeholder="Buscar en el maestro de productos…" autocomplete="off"><div id="ep-l" class="ps-cli-l" style="max-height:420px"></div>
        <div class="form-actions"><button class="btn ghost" data-close>Cerrar</button>${multi ? '<button class="btn" id="ep-ok">Listo</button>' : ''}</div>`, { wide: true });
      const sel = new Set(l.productos);
      const pintar = () => {
        const q = $('#ep-q', md).value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        const lista = prods.filter((x) => !q || (x.nombre + ' ' + x.categoria).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q)).slice(0, 120);
        $('#ep-l', md).innerHTML = lista.map((x) => `<button class="ps-cli ${sel.has(x.id) ? 'pr-sel' : ''}" data-i="${x.id}"><b>${multi ? (sel.has(x.id) ? '☑ ' : '☐ ') : ''}${esc(x.nombre)}</b><span>${esc(x.categoria)} · ${x.precio == null ? '<span style="color:var(--danger)">sin precio</span>' : pesos(x.precio) + (x.de_otra ? ' (precio de otra sucursal)' : '')}</span></button>`).join('') || '<p class="muted">Sin resultados.</p>';
        $$('[data-i]', md).forEach((b) => (b.onclick = () => { const i = Number(b.dataset.i); if (multi) { if (sel.has(i)) sel.delete(i); else sel.add(i); pintar(); } else { l.productos = [i]; C.closeModal(); pintarSecs(); programar(); } }));
      };
      $('#ep-q', md).oninput = pintar; pintar(); setTimeout(() => $('#ep-q', md).focus(), 30);
      if (multi) $('#ep-ok', md).onclick = () => { l.productos = [...sel]; C.closeModal(); pintarSecs(); programar(); };
    }
    function pintarPrecio() {
      const c = p.calculo;
      $('#pr-precio').innerHTML = c ? `<div class="ps-kpis pr-kpis"><div><small>Costo según maestro</small><b>${pesos(c.costo)}</b><span class="muted">por persona</span></div><div><small>Con ajuste ${p.ajuste_pct || 0}% y redondeo</small><b>${pesos(c.calculado)}</b><span class="muted">por persona</span></div>
        <div class="pr-final"><small>Precio final por persona</small><b>${pesos(c.final)}</b><span>Total ${c.personas} personas: ${pesos(c.total)}</span></div></div>${c.avisos.length ? `<p class="ps-aviso">⚠️ ${c.avisos.map(esc).join('<br>⚠️ ')}</p>` : ''}` : '<p class="muted">Agregá productos al menú para calcular el precio.</p>';
    }
    async function calcular() {
      const c = await C.api('/api/presupuestos/calcular', { method: 'POST', body: p });
      c._lineas = {}; (c.por_linea || []).forEach((ls, si) => ls.forEach((v, li) => { const l = p.secciones[si] && p.secciones[si].lineas[li]; if (l && (l.productos.length || (l.tipo === 'TEXTO' && (v || 0) > 0))) c._lineas[`${si}-${li}`] = v; }));
      p.calculo = c; pintarPrecio(); pintarCostos();
    }
    function pintarCostos() { $$('#pr-secs .pr-sec').forEach((sd) => { const si = Number(sd.dataset.s); $$('.pr-lin', sd).forEach((ld) => { const v = p.calculo && p.calculo._lineas[`${si}-${ld.dataset.l}`]; $('.pr-costo', ld).innerHTML = v != null ? pesos(v) + '<small>/pers.</small>' : ''; }); }); }
    function programar() { pendiente = true; estado('Cambios sin guardar…'); clearTimeout(timer); timer = setTimeout(async () => { if (!document.getElementById('pr-secs')) return; try { await calcular(); } catch (_) { /* nada */ } if (p.cliente.trim()) guardar(); }, 900); }
    async function guardar() {
      if (guardando) { pendiente = true; return; }
      if (!p.cliente.trim()) { C.toast('Poné el nombre del cliente', true); $('#f-cliente').focus(); return; }
      guardando = true; pendiente = false; estado('Guardando…');
      try {
        const r = await C.api(p.id ? `/api/presupuestos/${p.id}` : '/api/presupuestos', { method: p.id ? 'PUT' : 'POST', body: p });
        const nuevo = !p.id; Object.assign(p, { id: r.id, numero: r.numero, token: r.token });
        if (nuevo) history.replaceState(null, '', `#/presupuestos?p=${r.id}`);
        if ($('#pr-tit')) titulo(); estado(`Guardado ${new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`);
        const f = $('#pr-if'); if (f) { f.removeAttribute('srcdoc'); f.src = urlPres(p.token, true); }
      } catch (e) { estado(''); C.toast(e.message, true); }
      finally { guardando = false; if (pendiente) programar(); }
    }
    $('#pr-ok').onclick = () => { clearTimeout(timer); calcular().catch(() => {}); guardar(); };
    $('#pr-addsec').onclick = () => { p.secciones.push({ titulo: '', lineas: [] }); pintarSecs(); programar(); };
    const necesitaToken = async () => { if (!p.token) await guardar(); return p.token; };
    $('#pr-ver').onclick = async () => { if (await necesitaToken()) window.open(urlPres(p.token), '_blank'); };
    $('#pr-cop').onclick = async () => { if (await necesitaToken()) { navigator.clipboard && navigator.clipboard.writeText(urlPres(p.token)); C.toast('Link copiado'); } };
    $('#pr-wa').onclick = async () => { if (!(await necesitaToken())) return; const txt = `¡Hola! Te paso el presupuesto${p.ocasion ? ' para ' + p.ocasion : ''}: ${urlPres(p.token)}`; const tel = String(p.contacto || '').replace(/\D/g, ''); window.open(`https://wa.me/${tel.length >= 8 ? tel.replace(/^0/, '').replace(/^(?!54)/, '549') : ''}?text=${encodeURIComponent(txt)}`, '_blank'); if (p.estado === 'BORRADOR') { p.estado = 'ENVIADO'; $('#f-estado').value = 'ENVIADO'; guardar(); } };
    $('#pr-dup').onclick = async () => { if (!p.id) return C.toast('Primero guardalo', true); const r = await C.api(`/api/presupuestos/${p.id}/duplicar`, { method: 'POST' }); irA('presupuestos', `p=${r.id}`); };
    $('#pr-del').onclick = async () => { if (!p.id) return irA('presupuestos'); if (!confirm('¿Eliminar este presupuesto? El link que tenga el cliente deja de funcionar.')) return; await C.api(`/api/presupuestos/${p.id}`, { method: 'DELETE' }); irA('presupuestos'); };
    pintarSecs(); pintarPrecio();
    if (p.id) { $('#pr-if').src = urlPres(p.token, true); estado('Guardado'); await calcular().catch(() => {}); }
    else { $('#pr-if').srcdoc = '<p style="font-family:sans-serif;color:#777;text-align:center;padding:40px">Poné el nombre del cliente y agregá el menú: la vista previa aparece cuando se guarda.</p>'; $('#f-cliente').focus(); }
  }

  // =====================================================================
  // RESETEO DE DATOS (solo administrador)
  // =====================================================================
  async function vistaReseteo(main) {
    const d = await C.api('/api/admin/reseteo');
    main.innerHTML = `<div class="ps-head"><h1>Reseteo de datos</h1></div>
      <div class="ps-aviso" style="margin-bottom:16px">⚠️ Esto <b>borra datos de forma definitiva</b>. Antes de borrar se descarga una copia de respaldo. Nunca se tocan los usuarios, roles, sucursales, almacenes, la configuración ni los comprobantes fiscales de ARCA.</div>
      ${d.ultimo ? `<p class="muted">Último reseteo: ${C.fmtFecha(d.ultimo.fecha)} por ${esc(d.ultimo.por)} · ${esc(d.ultimo.grupos.join(', '))} (${d.ultimo.registros} registros).</p>` : ''}
      ${['Transacciones', 'Maestros'].map((tipo) => `<div class="card"><h2>${tipo}</h2>${d.grupos.filter((g) => g.tipo === tipo).map((g) => `<label class="rs-g"><input type="checkbox" value="${g.clave}"><span><b>${esc(g.nombre)}</b> <span class="badge">${g.total.toLocaleString('es-AR')} registros</span>${g.requiere.length ? ` <small class="muted">· también borra: ${g.requiere.map((r) => esc(d.grupos.find((x) => x.clave === r).nombre)).join(', ')}</small>` : ''}<small>${esc(g.desc)}</small></span></label>`).join('')}</div>`).join('')}
      <div class="card"><h2>Confirmar</h2><div id="rs-res" class="muted">Elegí qué querés resetear.</div>
        <div class="row" style="margin-top:12px"><div class="f"><label>Tu contraseña</label><input id="rs-pw" type="password" autocomplete="current-password"></div><div class="f"><label>Escribí BORRAR para confirmar</label><input id="rs-cf" autocomplete="off"></div></div>
        <div class="form-actions"><button class="btn sec" id="rs-bk">1 · Descargar copia de respaldo</button><button class="btn danger" id="rs-ok" disabled>2 · Resetear</button></div></div>`;
    let respaldo = false;
    const elegidos = () => { const s = new Set($$('.rs-g input:checked').map((i) => i.value)); for (const k of [...s]) for (const r of d.grupos.find((g) => g.clave === k).requiere) s.add(r); return d.grupos.filter((g) => s.has(g.clave)); };
    const pintar = () => {
      const e = elegidos();
      $$('.rs-g input').forEach((i) => { const forzado = !i.checked && e.some((g) => g.clave === i.value); i.indeterminate = forzado; i.closest('.rs-g').classList.toggle('on', i.checked || forzado); });
      $('#rs-res').innerHTML = e.length ? `Se van a borrar <b>${e.reduce((a, g) => a + g.total, 0).toLocaleString('es-AR')} registros</b> de: ${e.map((g) => esc(g.nombre)).join(', ')}.` : 'Elegí qué querés resetear.';
      $('#rs-ok').disabled = !(e.length && respaldo && $('#rs-cf').value.trim().toUpperCase() === 'BORRAR' && $('#rs-pw').value);
    };
    $$('.rs-g input').forEach((i) => (i.onchange = () => { respaldo = false; $('#rs-bk').textContent = '1 · Descargar copia de respaldo'; pintar(); }));
    $('#rs-cf').oninput = pintar; $('#rs-pw').oninput = pintar;
    $('#rs-bk').onclick = () => conCarga($('#rs-bk'), async () => {
      const g = elegidos().map((x) => x.clave); if (!g.length) return C.toast('Elegí qué querés resetear', true);
      const r = await C.api('/api/admin/reseteo/respaldo', { method: 'POST', body: { grupos: g } });
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r)], { type: 'application/json' })); a.download = `respaldo-vinilo-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`; a.click();
      respaldo = true; setTimeout(() => { $('#rs-bk').textContent = '✓ Copia descargada'; pintar(); });
    });
    $('#rs-ok').onclick = () => conCarga($('#rs-ok'), async () => {
      const e = elegidos(); if (!confirm(`Última confirmación: se borran definitivamente ${e.map((g) => g.nombre).join(', ')}. ¿Seguir?`)) return;
      const r = await C.api('/api/admin/reseteo', { method: 'POST', body: { grupos: e.map((g) => g.clave), password: $('#rs-pw').value, confirmacion: $('#rs-cf').value, respaldo_descargado: respaldo } });
      C.toast(`Listo: se borraron ${Object.values(r.borrados).reduce((a, b) => a + (b || 0), 0).toLocaleString('es-AR')} registros`);
      vistaReseteo(main);
    });
  }
  // =====================================================================
  // CUENTAS CORRIENTES
  // =====================================================================
  async function vistaCuentas(main) {
    await inicio();
    main.innerHTML = `<div class="ps-head"><h1>Cuentas corrientes</h1>${selSuc(() => {})}<span class="spacer"></span><button class="btn" id="cc-nuevo">+ Nuevo cliente</button></div>
      <div class="toolbar"><div class="grow"><input id="cc-q" placeholder="Buscar cliente por nombre, CUIT/DNI o teléfono…"></div><label class="check"><input type="checkbox" id="cc-solo" checked> Solo con cuenta corriente</label></div>
      <div id="cc-kpi" class="ps-kpis"></div><div id="cc-l"></div>`;
    let l = [];
    async function cargar() {
      l = await C.api(`/api/pos/clientes?cc=1&q=${encodeURIComponent($('#cc-q').value.trim())}`);
      const solo = $('#cc-solo').checked, vis = l.filter((c) => !solo || c.cc_habilitada || Math.abs(c.saldo) > 0.009);
      const deuda = l.reduce((a, c) => a + Math.max(0, c.saldo), 0);
      $('#cc-kpi').innerHTML = `<div><small>Clientes con deuda</small><b>${l.filter((c) => c.saldo > 0.009).length}</b></div><div><small>Total a cobrar</small><b>${pesos(deuda)}</b></div>`;
      $('#cc-l').innerHTML = vis.length ? `<div class="tbl-wrap"><table><thead><tr><th>Cliente</th><th>CUIT / DNI</th><th>Teléfono</th><th class="num">Límite</th><th class="num">Saldo</th><th>Último mov.</th></tr></thead><tbody>${vis.map((c) => `<tr class="ps-click" data-c="${c.id}"><td><b>${esc(c.nombre)}</b>${c.cc_habilitada ? '' : ' <span class="badge">sin CC</span>'}</td><td>${esc(c.doc_nro || '')}</td><td>${esc(c.telefono || '')}</td><td class="num">${c.limite == null ? '—' : pesos(c.limite)}</td><td class="num tot ${c.saldo > 0.009 ? 'ps-neg' : c.saldo < -0.009 ? 'ps-pos' : ''}">${pesos2(c.saldo)}</td><td>${c.ultimo_mov ? C.fmtFecha(c.ultimo_mov) : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card muted">No hay clientes para mostrar.</div>';
      $$('#cc-l [data-c]').forEach((tr) => (tr.onclick = () => fichaCC(Number(tr.dataset.c), cargar)));
    }
    let t; $('#cc-q').oninput = () => { clearTimeout(t); t = setTimeout(cargar, 300); }; $('#cc-solo').onchange = cargar;
    $('#cc-nuevo').onclick = () => fichaCliente(null, async () => cargar());
    await cargar();
  }
  async function fichaCC(id, alCambiar) {
    const d = await C.api(`/api/pos/clientes/${id}/cc`), c = d.cliente;
    const md = C.modal(`<h2>${esc(c.nombre)}</h2><p class="muted" style="margin-top:-8px">${c.doc_nro ? esc(c.doc_nro) + ' · ' : ''}${esc(c.telefono || '')}${c.limite != null ? ` · límite ${pesos(c.limite)}` : ''}</p>
      <div class="ps-kpis"><div><small>Saldo</small><b class="${d.saldo > 0 ? 'ps-neg' : ''}">${pesos2(d.saldo)}</b></div></div>
      <div class="tbl-wrap" style="max-height:340px;overflow:auto"><table><thead><tr><th>Fecha</th><th>Concepto</th><th class="num">Debe</th><th class="num">Haber</th><th class="num">Saldo</th></tr></thead><tbody>${d.movimientos.map((m) => `<tr><td>${C.fmtFecha(m.creado_en)}</td><td>${esc(m.nota || m.tipo)}${m.sucursal ? ` <small class="muted">${esc(m.sucursal)}</small>` : ''}${m.usuario ? ` <small class="muted">· ${esc(m.usuario)}</small>` : ''}</td><td class="num">${m.monto > 0 ? pesos2(m.monto) : ''}</td><td class="num">${m.monto < 0 ? pesos2(-m.monto) : ''}</td><td class="num">${pesos2(m.saldo)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sin movimientos</td></tr>'}</tbody></table></div>
      <div class="form-actions"><button class="btn ghost" id="fc-ed">Editar datos</button><button class="btn ghost" id="fc-aj">Ajuste</button><button class="btn sec" id="fc-pdf">🖨️ Resumen</button><span style="flex:1"></span><button class="btn ghost" data-close>Cerrar</button><button class="btn ok" id="fc-pago">Registrar pago</button></div>`, { wide: true });
    $('#fc-ed', md).onclick = () => fichaCliente(c, async () => { alCambiar && alCambiar(); });
    $('#fc-aj', md).onclick = () => {
      const m2 = C.modal(`<h2>Ajuste de cuenta</h2><p class="muted">Positivo aumenta la deuda, negativo la baja (ej.: bonificación).</p><div class="row"><div class="f s"><label>Monto</label><input id="aj-m" type="number" inputmode="decimal"></div><div class="f w"><label>Motivo</label><input id="aj-n"></div></div><div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="aj-ok">Registrar</button></div>`);
      $('#aj-ok', m2).onclick = () => conCarga($('#aj-ok', m2), async () => { await C.api(`/api/pos/clientes/${id}/ajuste`, { method: 'POST', body: { monto: $('#aj-m', m2).value, nota: $('#aj-n', m2).value } }); C.closeModal(); alCambiar && alCambiar(); fichaCC(id, alCambiar); });
    };
    $('#fc-pago', md).onclick = () => {
      const ms = medios().filter((m) => m.tipo !== 'CUENTA_CORRIENTE');
      const m2 = C.modal(`<h2>Pago de ${esc(c.nombre)}</h2><p class="muted">Entra en la caja abierta de ${esc((P.ini.sucursales.find((s) => s.id === P.suc) || {}).nombre || '')}.</p><div class="row"><div class="f"><label>Medio</label><select id="pg-m">${ms.map((m) => `<option value="${m.id}">${esc(m.nombre)}</option>`).join('')}</select></div><div class="f"><label>Monto</label><input id="pg-v" type="number" inputmode="decimal" value="${Math.max(0, d.saldo)}"></div></div><label style="margin-top:10px">Nota</label><input id="pg-n"><div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn ok" id="pg-ok">Registrar pago</button></div>`);
      $('#pg-ok', m2).onclick = () => conCarga($('#pg-ok', m2), async () => { const r = await C.api(`/api/pos/clientes/${id}/pago`, { method: 'POST', body: { sucursal_id: P.suc, medio_id: $('#pg-m', m2).value, monto: $('#pg-v', m2).value, nota: $('#pg-n', m2).value } }); C.closeModal(); C.toast(`Pago registrado · saldo ${pesos2(r.saldo)}`); alCambiar && alCambiar(); fichaCC(id, alCambiar); });
    };
    $('#fc-pdf', md).onclick = () => imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><style>body{font:12px Arial;margin:15mm}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ccc;padding:4px;text-align:left}.num{text-align:right}</style></head><body><h2>Resumen de cuenta · ${esc(c.nombre)}</h2><p>${new Date().toLocaleDateString('es-AR')} · Saldo: <b>${pesos2(d.saldo)}</b></p><table><tr><th>Fecha</th><th>Concepto</th><th class="num">Debe</th><th class="num">Haber</th><th class="num">Saldo</th></tr>${[...d.movimientos].reverse().map((m) => `<tr><td>${C.fmtFecha(m.creado_en)}</td><td>${esc(m.nota || m.tipo)}</td><td class="num">${m.monto > 0 ? pesos2(m.monto) : ''}</td><td class="num">${m.monto < 0 ? pesos2(-m.monto) : ''}</td><td class="num">${pesos2(m.saldo)}</td></tr>`).join('')}</table></body></html>`);
  }

  // =====================================================================
  // VENTAS Y REPORTES
  // =====================================================================
  async function vistaVentas(main) {
    await inicio();
    const vid = Number(param('v'));
    if (vid) return editorVenta(main, vid, 'ventas');
    let tab = param('tab') || 'ventas';
    const hoy = C.hoyISO();
    main.innerHTML = `<div class="ps-head"><h1>Ventas y reportes</h1>${selSuc(() => cargar())}</div>
      <div class="tabs"><a href="#/ventas?tab=ventas" data-t="ventas">Ventas</a><a href="#/ventas?tab=reportes" data-t="reportes">Reportes</a><a href="#/ventas?tab=cbtes" data-t="cbtes">Comprobantes ARCA</a></div>
      <div class="toolbar"><div class="f"><label>Desde</label><input type="date" id="vr-d" value="${sessionStorage.getItem('vr_d') || hoy}"></div><div class="f"><label>Hasta</label><input type="date" id="vr-h" value="${sessionStorage.getItem('vr_h') || hoy}"></div>
        <div class="f" id="vr-fe"><label>Estado</label><select id="vr-e"><option value="">Todas</option><option value="CERRADA">Cobradas</option><option value="ABIERTA">Abiertas</option><option value="ANULADA">Anuladas</option></select></div>
        <div class="f" id="vr-ft"><label>Tipo</label><select id="vr-t"><option value="">Todos</option><option value="SALON">Salón</option><option value="MOSTRADOR">Mostrador</option><option value="DELIVERY">Delivery</option></select></div>
        <div class="grow" id="vr-fq"><label>Buscar</label><input id="vr-q" placeholder="N° de venta, mesa o cliente"></div><button class="btn sec" id="vr-csv">⬇ CSV</button></div>
      <p class="muted" style="margin-top:-6px;font-size:.8rem">El día comercial va de 6 a 6 (lo de la madrugada cuenta para la noche anterior).</p><div id="vr-c"></div>`;
    $$('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.t === tab));
    ['#vr-fe', '#vr-ft', '#vr-fq'].forEach((s) => ($(s).style.display = tab === 'ventas' ? '' : 'none'));
    let datos = null;
    const qs = () => `suc=${P.suc}&desde=${$('#vr-d').value}&hasta=${$('#vr-h').value}`;
    async function cargar() {
      sessionStorage.setItem('vr_d', $('#vr-d').value); sessionStorage.setItem('vr_h', $('#vr-h').value);
      if (tab === 'ventas') {
        datos = await C.api(`/api/pos/ventas?${qs()}&estado=${$('#vr-e').value}&tipo=${$('#vr-t').value}&q=${encodeURIComponent($('#vr-q').value.trim())}`);
        const tot = datos.filter((v) => v.estado === 'CERRADA').reduce((a, v) => a + v.total, 0);
        $('#vr-c').innerHTML = `<div class="ps-kpis"><div><small>Ventas</small><b>${datos.length}</b></div><div><small>Cobrado</small><b>${pesos(tot)}</b></div></div>
          <div class="tbl-wrap"><table><thead><tr><th>N°</th><th>Hora</th><th>Tipo</th><th>Mesa / cliente</th><th>Mozo</th><th>Estado</th><th>Pagos</th><th>Comprobante</th><th class="num">Total</th></tr></thead><tbody>${datos.map((v) => `<tr class="ps-click ${v.estado === 'ANULADA' ? 'ps-anul' : ''}" data-v="${v.id}"><td>${v.numero}</td><td>${hora(v.abierta_en)}</td><td>${TIPO_LBL[v.tipo]}</td><td>${esc(v.mesa ? 'Mesa ' + v.mesa : v.cliente || v.cliente_nombre || '')}</td><td>${esc(v.mozo || '')}</td><td>${{ ABIERTA: 'Abierta', CUENTA: 'Cuenta pedida', CERRADA: 'Cobrada', ANULADA: 'Anulada' }[v.estado]}</td><td>${esc(v.medios || '')}</td><td>${esc(v.comprobantes || '')}${v.factura_error ? ' <span class="badge ps-b-anul">factura con error</span>' : ''}</td><td class="num">${pesos(v.total)}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Sin ventas en el período</td></tr>'}</tbody></table></div>`;
        $$('#vr-c [data-v]').forEach((tr) => (tr.onclick = () => irA('ventas', `v=${tr.dataset.v}`)));
      } else if (tab === 'reportes') {
        if (!puede('posReportes')) { $('#vr-c').innerHTML = '<div class="card muted">Necesitás el permiso de reportes.</div>'; return; }
        datos = await C.api(`/api/pos/reportes?${qs()}`);
        const t = datos.totales, max = (arr, k) => Math.max(1, ...arr.map((x) => x[k]));
        const barras = (arr, et, k = 'total') => `<div class="ps-bars">${arr.map((x) => `<div class="ps-bar"><span>${et(x)}</span><i style="width:${(x[k] / max(arr, k)) * 100}%"></i><b>${pesos(x[k])}</b></div>`).join('') || '<p class="muted">—</p>'}</div>`;
        $('#vr-c').innerHTML = `<div class="ps-kpis"><div><small>Vendido</small><b>${pesos(t.total)}</b></div><div><small>Ventas</small><b>${t.ventas}</b></div><div><small>Ticket promedio</small><b>${pesos(t.ventas ? t.total / t.ventas : 0)}</b></div><div><small>Comensales</small><b>${t.comensales}</b></div><div><small>Por comensal</small><b>${pesos(t.comensales ? t.total / t.comensales : 0)}</b></div><div><small>Propinas</small><b>${pesos(t.propinas)}</b></div><div><small>Descuentos</small><b>${pesos(t.descuentos)}</b></div><div><small>Anuladas</small><b>${datos.anuladas.c} · ${pesos(datos.anuladas.total)}</b></div></div>
          <div class="ps-rep"><div class="card"><h2>Por medio de pago</h2>${barras(datos.por_medio, (x) => esc(x.medio))}</div><div class="card"><h2>Por tipo de venta</h2>${barras(datos.por_tipo, (x) => TIPO_LBL[x.tipo])}</div>
          <div class="card"><h2>Por mozo</h2>${barras(datos.por_mozo, (x) => `${esc(x.mozo)} <small>(${x.ventas} · propinas ${pesos(x.propinas)})</small>`)}</div><div class="card"><h2>Por hora</h2>${barras(datos.por_hora, (x) => `${String(x.hora).padStart(2, '0')} h`)}</div></div>
          <div class="card"><h2>Comprobantes emitidos</h2>${datos.comprobantes.length ? `<table><thead><tr><th>Tipo</th><th class="num">Cantidad</th><th class="num">Neto</th><th class="num">IVA</th><th class="num">Total</th></tr></thead><tbody>${datos.comprobantes.map((c) => `<tr><td>${esc(c.nombre)}</td><td class="num">${c.c}</td><td class="num">${pesos2(c.neto)}</td><td class="num">${pesos2(c.iva)}</td><td class="num">${pesos2(c.total)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No se emitieron comprobantes.</p>'}</div>
          <div class="card"><h2>Productos más vendidos</h2><div class="tbl-wrap" style="max-height:420px;overflow:auto"><table><thead><tr><th>Producto</th><th>Categoría</th><th class="num">Cantidad</th><th class="num">Total</th></tr></thead><tbody>${datos.productos.map((p) => `<tr><td>${esc(p.nombre)}</td><td>${esc(p.categoria || '')}</td><td class="num">${cant(p.cantidad)}</td><td class="num">${pesos(p.total)}</td></tr>`).join('')}</tbody></table></div></div>`;
      } else {
        datos = await C.api(`/api/pos/comprobantes?${qs()}`);
        $('#vr-c').innerHTML = `<div class="tbl-wrap"><table><thead><tr><th>Fecha</th><th>Comprobante</th><th>Receptor</th><th>Venta</th><th>CAE</th><th>Estado</th><th class="num">Neto</th><th class="num">IVA</th><th class="num">Total</th></tr></thead><tbody>${datos.map((c) => `<tr class="${c.estado !== 'AUTORIZADO' ? 'ps-anul' : ''} ${c.venta_id ? 'ps-click' : ''}" data-v="${c.venta_id || ''}"><td>${esc(String(c.fecha).split('-').reverse().join('/'))}</td><td>${esc(c.tipo_nombre)} ${c.numero ? `${String(c.pto_vta).padStart(5, '0')}-${String(c.numero).padStart(8, '0')}` : ''}${c.produccion ? '' : ' <span class="badge">prueba</span>'}</td><td>${esc(c.receptor || 'Consumidor final')}${c.doc_tipo !== 99 ? ` <small>${esc(c.doc_nro)}</small>` : ''}</td><td>${c.venta_numero || ''}</td><td>${esc(c.cae || '')}</td><td>${c.estado === 'AUTORIZADO' ? '✅' : `⚠️ <small>${esc(c.mensaje || '')}</small>`}</td><td class="num">${pesos2(c.neto)}</td><td class="num">${pesos2(c.iva)}</td><td class="num">${[3, 8, 13].includes(c.tipo_cbte) ? '-' : ''}${pesos2(c.total)}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Sin comprobantes en el período</td></tr>'}</tbody></table></div>`;
        $$('#vr-c [data-v]').forEach((tr) => { if (tr.dataset.v) tr.onclick = () => irA('ventas', `v=${tr.dataset.v}`); });
      }
    }
    $('#vr-csv').onclick = () => {
      if (!datos) return;
      if (tab === 'ventas') C.descargarCSV(`ventas_${$('#vr-d').value}_${$('#vr-h').value}.csv`, [['Numero', 'Fecha', 'Tipo', 'Mesa/Cliente', 'Mozo', 'Estado', 'Pagos', 'Comprobantes', 'Total', 'Propina'], ...datos.map((v) => [v.numero, C.fmtFecha(v.abierta_en), TIPO_LBL[v.tipo], v.mesa ? 'Mesa ' + v.mesa : v.cliente || v.cliente_nombre || '', v.mozo || '', v.estado, v.medios || '', v.comprobantes || '', String(v.total).replace('.', ','), String(v.propina).replace('.', ',')])]);
      else if (tab === 'cbtes') C.descargarCSV(`comprobantes_${$('#vr-d').value}_${$('#vr-h').value}.csv`, [['Fecha', 'Tipo', 'Punto de venta', 'Numero', 'Doc tipo', 'Doc numero', 'Receptor', 'CAE', 'Vto CAE', 'Neto', 'IVA', 'Total', 'Estado'], ...datos.map((c) => [c.fecha, c.tipo_nombre, c.pto_vta, c.numero || '', c.doc_tipo, c.doc_nro, c.receptor || '', c.cae || '', c.cae_vto || '', String(c.neto).replace('.', ','), String(c.iva).replace('.', ','), String(([3, 8, 13].includes(c.tipo_cbte) ? -1 : 1) * c.total).replace('.', ','), c.estado])]);
      else C.descargarCSV(`productos_${$('#vr-d').value}_${$('#vr-h').value}.csv`, [['Producto', 'Categoria', 'Cantidad', 'Total'], ...datos.productos.map((p) => [p.nombre, p.categoria || '', String(p.cantidad).replace('.', ','), String(p.total).replace('.', ',')])]);
    };
    ['#vr-d', '#vr-h', '#vr-e', '#vr-t'].forEach((s) => ($(s).onchange = cargar));
    let t; $('#vr-q').oninput = () => { clearTimeout(t); t = setTimeout(cargar, 300); };
    await cargar();
  }

  // =====================================================================
  // CONFIGURACIÓN DEL POS
  // =====================================================================
  async function vistaConfig(main) {
    await inicio();
    const tab = param('tab') || 'general';
    main.innerHTML = `<div class="ps-head"><h1>Configuración del POS</h1>${selSuc(() => cargar())}</div>
      <div class="ps-suc-banner" id="pc-suc"></div>
      <div class="tabs">${[['general', 'General y cajas'], ['online', 'Pedido online'], ['arca', 'Facturación ARCA'], ['precios', 'Precios y carta'], ['impresoras', 'Impresoras'], ['medios', 'Medios de pago']].map(([k, t]) => `<a href="#/pos-config?tab=${k}" class="${k === tab ? 'on' : ''}">${t}</a>`).join('')}</div><div id="pc-c"></div>`;
    async function cargar() {
      const d = await C.api(`/api/pos/config/${P.suc}`), c = d.config, el = $('#pc-c');
      const nomSuc = (P.ini.sucursales.find((s) => s.id === P.suc) || {}).nombre || '';
      const otras = P.ini.sucursales.filter((s) => s.id !== P.suc);
      $('#pc-suc').innerHTML = `<span>Estás configurando <b>${esc(nomSuc)}</b>. Todo lo de esta pantalla vale solo para este local.</span>${otras.length && ['precios', 'medios'].includes(tab) ? `<button class="btn ghost sm" id="pc-copiar">Copiar de ${esc(otras[0].nombre)}…</button>` : ''}`;
      if ($('#pc-copiar')) $('#pc-copiar').onclick = () => {
        const md = C.modal(`<h2>Copiar a ${esc(nomSuc)}</h2><div class="row"><div class="f"><label>Desde</label><select id="cp-d">${otras.map((o) => `<option value="${o.id}">${esc(o.nombre)}</option>`).join('')}</select></div></div>
          <div style="margin-top:12px;display:grid;gap:6px"><label class="check"><input type="checkbox" value="categorias" checked> Categorías (estación, orden, color, visible)</label><label class="check"><input type="checkbox" value="productos" checked> Ajustes de productos (IVA, estación, visible)</label>
          <label class="check"><input type="checkbox" value="precios"> Precios que falten en ${esc(nomSuc)} (no pisa los que ya tiene)</label><label class="check"><input type="checkbox" value="medios" checked> Medios de pago habilitados</label></div>
          <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="cp-ok">Copiar</button></div>`);
        $('#cp-ok', md).onclick = () => conCarga($('#cp-ok', md), async () => { await C.api(`/api/pos/config/${P.suc}/copiar`, { method: 'POST', body: { desde: Number($('#cp-d', md).value), que: $$('input[type=checkbox]:checked', md).map((i) => i.value) } }); C.closeModal(); P.cat = null; await inicio(true); C.toast('Configuración copiada'); cargar(); });
      };
      const guardar = async (btn, extra) => conCarga(btn, async () => { await C.api(`/api/pos/config/${P.suc}`, { method: 'PUT', body: { ...c, ...extra } }); await inicio(true); C.toast('Guardado'); cargar(); });
      if (tab === 'general') {
        el.innerHTML = `<div class="card"><h2>Ventas</h2>
          <div class="row"><div class="f"><label>Factura electrónica al cobrar</label><select id="g-fac"><option value="PREGUNTAR">Preguntar en cada cobro</option><option value="SIEMPRE">Siempre (viene marcada)</option><option value="NO">Nunca desde el POS</option></select></div><div class="f s"><label>Propina sugerida %</label><input id="g-prop" type="number" min="0" max="50" value="${c.propina_sugerida}"></div></div>
          <label style="margin-top:10px">Pie del ticket</label><input id="g-pie" value="${esc(c.ticket_pie || '')}" placeholder="Ej.: Seguinos en Instagram @vinilobar · Wifi: vinilo2024">
          <h2 style="margin-top:18px">Stock</h2><p class="muted">Cada venta cobrada descuenta del almacén del local los productos que llevan control de stock.</p>
          <div class="row"><label class="check f"><input type="checkbox" id="g-st" ${c.descuenta_stock ? 'checked' : ''}> Descontar stock al cobrar cada venta</label><div class="f"><label>Almacén de donde sale</label><select id="g-alm"><option value="">—</option>${d.almacenes.map((a) => `<option value="${a.id}" ${Number(a.id) === c.almacen_id ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select></div></div>
          <div class="form-actions"><button class="btn" id="g-ok">Guardar</button></div></div>
          <div class="card"><h2>Cajas</h2>${d.cajas.map((x) => `<div class="ps-fila"><b>${esc(x.nombre)}</b>${x.activa === false || x.activa === 'f' ? ' <span class="badge">inactiva</span>' : ''}<span style="flex:1"></span><button class="btn ghost sm" data-cj="${x.id}">Renombrar</button></div>`).join('') || '<p class="muted">Sin cajas.</p>'}<div class="form-actions" style="justify-content:flex-start"><button class="btn sec" id="g-caja">+ Nueva caja</button></div></div>
          <div class="card"><h2>Mesas</h2><p>${d.mesas.filter((m) => m.activa !== false && m.activa !== 'f').length} mesas activas. Se agregan, se mueven y se editan desde <a href="#/salon">Salón → ✏️ Editar plano</a>.</p></div>`;
        $('#g-fac').value = c.facturar;
        $('#g-ok').onclick = () => guardar($('#g-ok'), { facturar: $('#g-fac').value, propina_sugerida: $('#g-prop').value, ticket_pie: $('#g-pie').value, descuenta_stock: $('#g-st').checked, almacen_id: $('#g-alm').value || null });
        $('#g-caja').onclick = async () => { const n = await pedir('Nueva caja', { label: 'Nombre', valor: `Caja ${d.cajas.length + 1}` }); if (n) conCarga(null, async () => { await C.api('/api/pos/cajas', { method: 'POST', body: { sucursal_id: P.suc, nombre: n } }); cargar(); }); };
        $$('[data-cj]').forEach((b) => (b.onclick = async () => { const x = d.cajas.find((k) => String(k.id) === b.dataset.cj); const n = await pedir('Renombrar caja', { valor: x.nombre }); if (n) conCarga(null, async () => { await C.api(`/api/pos/cajas/${x.id}`, { method: 'PUT', body: { nombre: n } }); cargar(); }); }));
      }
      if (tab === 'online') {
        const o = (await C.api(`/api/pos/online?suc=${P.suc}`)).config;
        const sal = await C.api(`/api/pos/salon?suc=${P.suc}`);
        el.innerHTML = `<div class="card"><h2>Pedido online de clientes</h2>
          <label class="check ps-prod-sw"><input type="checkbox" id="o-act" ${o.activo ? 'checked' : ''}> <b>Activar el pedido online en esta sucursal</b></label>
          <p>Página para los clientes: <a href="${esc(urlPedir())}" target="_blank" rel="noopener">${esc(urlPedir())}</a> <button class="btn ghost sm" id="o-qr">QR</button></p>
          <div class="row"><label class="check f"><input type="checkbox" id="o-del" ${o.delivery ? 'checked' : ''}> 🛵 Delivery</label><label class="check f"><input type="checkbox" id="o-ret" ${o.retiro ? 'checked' : ''}> 🏪 Retiro en el local</label><label class="check f"><input type="checkbox" id="o-mesa" ${o.mesa ? 'checked' : ''}> 📍 Pedir desde la mesa (QR en cada mesa)</label></div>
          <div class="row" style="margin-top:10px"><div class="f s"><label>Costo de envío $</label><input id="o-env" type="number" value="${o.envio}"></div><div class="f s"><label>Pedido mínimo $</label><input id="o-min" type="number" value="${o.minimo}"></div><div class="f s"><label>Demora habitual (min)</label><input id="o-dem" type="number" value="${o.demora}"></div><div class="f"><label>Alias para transferencias</label><input id="o-ali" value="${esc(o.alias || '')}" placeholder="vinilo.bar.mp"></div></div>
          <div class="row" style="margin-top:10px"><div class="f s"><label>Toma pedidos desde</label><input id="o-des" type="time" value="${o.desde || ''}"></div><div class="f s"><label>Hasta</label><input id="o-has" type="time" value="${o.hasta || ''}"></div></div>
          <p class="muted" style="margin:6px 0 0">Fuera de ese horario la página muestra el local cerrado. Vacío: se abre y se cierra solo con la llave de Pedidos online. La cerveza y el vino para llevar se cortan solos a las 23 de diciembre a abril y a las 21 de mayo a noviembre.</p>
          <p style="margin:10px 0 0">Los productos salen de la carta que tenga marcado <b>Pedido online</b> en <a href="#/cartas">Cartas</a>.</p>
          <label style="margin-top:10px">Mensaje arriba de la carta</label><input id="o-msg" value="${esc(o.mensaje || '')}" maxlength="300" placeholder="Ej.: Delivery de 20 a 0 h en todo Junín">
          <label class="check" style="margin-top:10px"><input type="checkbox" id="o-auto" ${o.auto ? 'checked' : ''}> <span>Los pedidos <b>desde la mesa</b> se aceptan solos y van directo a cocina o barra. Si no, el mozo los confirma en Pedidos online.</span></label>
          <div class="form-actions"><button class="btn" id="o-ok">Guardar</button></div></div>
          <div class="card"><h2>QR de las mesas</h2><p class="muted">Imprimí y pegá uno en cada mesa: el cliente escanea, ve la carta y pide; el pedido queda cargado en esa mesa.</p><div class="form-actions" style="justify-content:flex-start"><button class="btn sec" id="o-qrs">🖨️ Imprimir QR de todas las mesas (${sal.mesas.length})</button></div></div>`;
        $('#o-qr').onclick = () => qrModal(urlPedir(), 'Pedí online');
        $('#o-ok').onclick = () => conCarga($('#o-ok'), async () => { await C.api(`/api/pos/online/config/${P.suc}`, { method: 'PUT', body: { activo: $('#o-act').checked, delivery: $('#o-del').checked, retiro: $('#o-ret').checked, mesa: $('#o-mesa').checked, envio: $('#o-env').value, minimo: $('#o-min').value, demora: $('#o-dem').value, alias: $('#o-ali').value, mensaje: $('#o-msg').value, auto: $('#o-auto').checked, desde: $('#o-des').value, hasta: $('#o-has').value, abierto: o.abierto } }); C.toast('Guardado'); cargar(); });
        $('#o-qrs').onclick = () => conCarga($('#o-qrs'), async () => {
          const ms = [...sal.mesas].sort((a, b) => a.sector.localeCompare(b.sector) || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
          const qrs = []; for (const m of ms) qrs.push(await svgQR(urlPedir(m.id)));
          imprimirHTML(`<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:10mm}body{font-family:Arial;margin:0}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm}.q{border:1px dashed #999;border-radius:4mm;padding:5mm;text-align:center;break-inside:avoid}.q svg{width:48mm;height:48mm}.q b{display:block;font-size:20px}.q small{color:#555}</style></head><body><div class="g">${ms.map((m, i) => `<div class="q"><b>${m.forma === 'BANQ' ? 'Banqueta' : 'Mesa'} ${esc(m.nombre)}</b>${qrs[i]}<small>Escaneá y pedí desde tu celular<br>${esc((P.ini.sucursales.find((s) => s.id === P.suc) || {}).nombre || '')}</small></div>`).join('')}</div></body></html>`);
        });
      }
      if (tab === 'arca') {
        el.innerHTML = `<div class="card"><h2>Datos fiscales de ${esc((P.ini.sucursales.find((s) => s.id === P.suc) || {}).nombre)}</h2>
          <div class="ps-estado ${c.arca_certificado ? 'ok' : 'mal'}">${c.arca_certificado ? '✅ Certificado de ARCA cargado en el servidor para este CUIT' : c.arca_cuit ? '⚠️ Falta el certificado: cargá <code>ARCA_CERT</code> y <code>ARCA_KEY</code> (o <code>ARCA_CERT_' + esc(c.arca_cuit) + '</code> y <code>ARCA_KEY_' + esc(c.arca_cuit) + '</code>) en Render → Environment.' : 'Completá el CUIT y el punto de venta.'}</div>
          <div class="row" style="margin-top:12px"><div class="f"><label>CUIT</label><input id="a-cuit" value="${esc(c.arca_cuit || '')}" inputmode="numeric" maxlength="13"></div><div class="f s"><label>Punto de venta</label><input id="a-pv" type="number" value="${c.arca_pv || ''}"></div>
            <div class="f"><label>Condición frente al IVA</label><select id="a-cond"><option value="RI">Responsable inscripto (factura A/B)</option><option value="MONO">Monotributo (factura C)</option><option value="EXENTO">Exento (factura C)</option></select></div></div>
          <div class="row" style="margin-top:10px"><div class="f w"><label>Razón social</label><input id="a-rs" value="${esc(c.arca_razon_social || '')}"></div><div class="f"><label>Ingresos brutos</label><input id="a-iibb" value="${esc(c.arca_iibb || '')}"></div></div>
          <div class="row" style="margin-top:10px"><div class="f w"><label>Domicilio comercial</label><input id="a-dom" value="${esc(c.arca_domicilio || '')}"></div><div class="f"><label>Inicio de actividades</label><input id="a-ini" type="date" value="${esc(c.arca_inicio_act || '')}"></div></div>
          <div class="ps-prod-sw"><label class="check"><input type="checkbox" id="a-prod" ${c.arca_produccion ? 'checked' : ''}> <b>Producción</b> (facturas reales). Apagado = homologación de ARCA, para probar sin validez fiscal.</label></div>
          <div class="form-actions"><button class="btn sec" id="a-test">Probar conexión</button><button class="btn" id="a-ok">Guardar</button></div></div>
          <div class="card"><h2>Cómo obtener el certificado</h2><ol class="ps-pasos">
            <li>En ARCA, con clave fiscal, entrá a <b>Administración de certificados digitales</b> (si no aparece, habilitalo en "Administrador de relaciones").</li>
            <li>Generá la clave privada y el pedido (CSR) en una PC: <code>openssl genrsa -out vinilo.key 2048</code> y <code>openssl req -new -key vinilo.key -subj "/C=AR/O=VINILO/CN=vinilo-pos/serialNumber=CUIT ${esc(c.arca_cuit || 'XXXXXXXXXXX')}" -out vinilo.csr</code></li>
            <li>Subí el <code>.csr</code> en ARCA, descargá el certificado (<code>.crt</code>) y en <b>Administrador de relaciones</b> autorizá el servicio <b>Facturación electrónica (wsfe)</b> a ese certificado.</li>
            <li>Creá un <b>punto de venta</b> tipo "Factura electrónica - Web services" en <b>ABM de puntos de venta</b> y ponelo arriba.</li>
            <li>En Render → Environment cargá el contenido del <code>.crt</code> en <code>ARCA_CERT</code> y el del <code>.key</code> en <code>ARCA_KEY</code> (nunca los pegues en un chat). Si los dos locales tienen CUIT distinto usá <code>ARCA_CERT_&lt;CUIT&gt;</code> y <code>ARCA_KEY_&lt;CUIT&gt;</code>.</li>
            <li>Primero probá en homologación (con un certificado de homologación) y después activá <b>Producción</b>.</li></ol></div>`;
        $('#a-cond').value = c.arca_condicion;
        const datosA = () => ({ arca_cuit: $('#a-cuit').value.replace(/\D/g, ''), arca_pv: $('#a-pv').value, arca_condicion: $('#a-cond').value, arca_razon_social: $('#a-rs').value, arca_iibb: $('#a-iibb').value, arca_domicilio: $('#a-dom').value, arca_inicio_act: $('#a-ini').value, arca_produccion: $('#a-prod').checked });
        $('#a-prod').onchange = (e) => { if (e.target.checked && !confirm('En producción cada factura es real y tiene validez fiscal. ¿Activar?')) e.target.checked = false; };
        $('#a-ok').onclick = () => guardar($('#a-ok'), datosA());
        $('#a-test').onclick = () => conCarga($('#a-test'), async () => { await C.api(`/api/pos/config/${P.suc}`, { method: 'PUT', body: { ...c, ...datosA() } }); const r = await C.api(`/api/pos/config/${P.suc}/arca-prueba`, { method: 'POST' }); C.toast(r.msg); });
      }
      if (tab === 'impresoras') {
        const pu = d.puente;
        el.innerHTML = `<div class="card"><h2>Puente de impresión</h2><p>Las comanderas (impresoras térmicas en red) imprimen a través de un programita que corre en una PC del local, conectada a la misma red que las impresoras.</p>
          <div class="ps-estado ${pu && Date.now() - new Date(pu.visto).getTime() < 60000 ? 'ok' : 'mal'}">${pu ? `Último contacto del puente: ${C.fmtFecha(pu.visto)}${Date.now() - new Date(pu.visto).getTime() < 60000 ? ' ✅ conectado' : ' ⚠️ sin conexión'}` : '⚠️ El puente todavía no se conectó'}</div>
          <ol class="ps-pasos"><li>En la PC del local instalá <a href="https://nodejs.org" target="_blank" rel="noopener">Node.js</a> (versión LTS).</li><li>Descargá <a href="/pos-puente.js" download>pos-puente.js</a> y guardalo en una carpeta.</li>
            <li>Generá el código de la sucursal: <button class="btn sec sm" id="i-tok">Generar código</button> <span id="i-tokv"></span></li>
            <li>Abrí una terminal en esa carpeta y ejecutá: <code>node pos-puente.js ${esc(location.origin)} CODIGO</code> (dejala abierta; para que arranque sola con la PC, el archivo explica cómo).</li></ol></div>
          <div class="card"><h2>Impresoras</h2><div class="tbl-wrap"><table><thead><tr><th>Nombre</th><th>Para</th><th>IP:puerto</th><th>Papel</th><th></th></tr></thead><tbody>${d.impresoras.map((i) => `<tr class="${i.activa === false || i.activa === 'f' ? 'ps-anul' : ''}"><td>${esc(i.nombre)}</td><td>${{ COCINA: '🍳 Comandas de cocina', BARRA: '🍸 Comandas de barra', CAJA: '🧾 Tickets y precuentas' }[i.estacion]}</td><td>${esc(i.ip)}:${i.puerto}</td><td>${Number(i.ancho) === 32 ? '58 mm' : '80 mm'}</td><td><button class="btn ghost sm" data-pr="${i.id}">Probar</button><button class="btn ghost sm" data-ei="${i.id}">Editar</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sin impresoras. Sin comandera, las comandas se ven igual en la pantalla de Cocina / Barra.</td></tr>'}</tbody></table></div>
          <div class="form-actions" style="justify-content:flex-start"><button class="btn sec" id="i-nueva">+ Agregar impresora</button></div></div>
          <div class="card"><h2>Últimas impresiones</h2><div class="tbl-wrap"><table><tbody>${d.cola.map((j) => `<tr><td>${C.fmtFecha(j.creado_en)}</td><td>${esc(j.impresora)}</td><td>${esc(j.titulo)}</td><td>${j.estado === 'IMPRESO' ? '✅' : j.estado === 'ERROR' ? '❌ ' + esc(j.error || '') : `⏳ ${j.intentos > 0 ? `${j.intentos} intento(s) ${esc(j.error || '')}` : 'pendiente'}`}</td><td>${j.estado !== 'IMPRESO' ? `<button class="btn ghost sm" data-re="${j.id}">Reintentar</button>` : ''}</td></tr>`).join('') || '<tr><td class="muted">Nada impreso todavía.</td></tr>'}</tbody></table></div></div>`;
        $('#i-tok').onclick = () => conCarga($('#i-tok'), async () => { if (c.tiene_token && !confirm('Ya hay un código: si generás otro, el puente que está andando deja de imprimir hasta que le pongas el nuevo. ¿Seguir?')) return; const r = await C.api(`/api/pos/config/${P.suc}/token`, { method: 'POST' }); $('#i-tokv').innerHTML = `<code class="ps-tok">${esc(r.token)}</code>`; });
        const editarImp = (i) => {
          i = i || { nombre: '', estacion: 'COCINA', ip: '', puerto: 9100, ancho: 42, activa: true };
          const md = C.modal(`<h2>${i.id ? esc(i.nombre) : 'Nueva impresora'}</h2><div class="row"><div class="f"><label>Nombre</label><input id="ni-n" value="${esc(i.nombre)}"></div><div class="f"><label>Para</label><select id="ni-e"><option value="COCINA">Comandas de cocina</option><option value="BARRA">Comandas de barra</option><option value="CAJA">Tickets y precuentas</option></select></div></div>
            <div class="row" style="margin-top:10px"><div class="f"><label>IP</label><input id="ni-ip" value="${esc(i.ip)}" placeholder="192.168.0.50"></div><div class="f s"><label>Puerto</label><input id="ni-p" type="number" value="${i.puerto}"></div><div class="f s"><label>Papel</label><select id="ni-a"><option value="42">80 mm</option><option value="48">80 mm (fuente chica)</option><option value="32">58 mm</option></select></div></div>
            ${i.id ? `<label class="check" style="margin-top:10px"><input type="checkbox" id="ni-act" ${i.activa === false || i.activa === 'f' ? '' : 'checked'}> Activa</label>` : ''}
            <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="ni-ok">Guardar</button></div>`);
          $('#ni-e', md).value = i.estacion; $('#ni-a', md).value = String(i.ancho);
          $('#ni-ok', md).onclick = () => conCarga($('#ni-ok', md), async () => { const b = { sucursal_id: P.suc, nombre: $('#ni-n', md).value, estacion: $('#ni-e', md).value, ip: $('#ni-ip', md).value, puerto: $('#ni-p', md).value, ancho: $('#ni-a', md).value, activa: $('#ni-act', md) ? $('#ni-act', md).checked : true }; await C.api(i.id ? `/api/pos/impresoras/${i.id}` : '/api/pos/impresoras', { method: i.id ? 'PUT' : 'POST', body: b }); C.closeModal(); await inicio(true); cargar(); });
        };
        $('#i-nueva').onclick = () => editarImp(null);
        $$('[data-ei]').forEach((b) => (b.onclick = () => editarImp(d.impresoras.find((x) => String(x.id) === b.dataset.ei))));
        $$('[data-pr]').forEach((b) => (b.onclick = () => conCarga(b, async () => { await C.api(`/api/pos/impresoras/${b.dataset.pr}/prueba`, { method: 'POST' }); C.toast('Prueba enviada: debería salir en unos segundos'); setTimeout(cargar, 4000); })));
        $$('[data-re]').forEach((b) => (b.onclick = () => conCarga(b, async () => { await C.api(`/api/pos/impresiones/${b.dataset.re}/reintentar`, { method: 'POST' }); cargar(); })));
      }
      if (tab === 'medios') {
        el.innerHTML = `<div class="card"><h2>Medios de pago de ${esc(nomSuc)}</h2><p class="muted">Marcá los que se aceptan en este local.</p>${P.ini.medios.map((m) => `<div class="ps-fila"><label class="check"><input type="checkbox" data-md="${m.id}" ${(m.activo_suc ? m.activo_suc[P.suc] : m.activo) ? 'checked' : ''}> ${esc(m.nombre)}</label><span class="muted">${{ EFECTIVO: 'Efectivo (da vuelto)', DEBITO: 'Tarjeta de débito', CREDITO: 'Tarjeta de crédito', QR: 'QR / billetera', TRANSFERENCIA: 'Transferencia', CUENTA_CORRIENTE: 'Cuenta corriente del cliente', OTRO: 'Otro' }[m.tipo]}</span></div>`).join('')}
          <div class="form-actions" style="justify-content:flex-start"><button class="btn sec" id="m-nuevo">+ Nuevo medio</button></div></div>`;
        $$('[data-md]').forEach((i) => (i.onchange = () => conCarga(null, async () => { await C.api(`/api/pos/medios/${i.dataset.md}`, { method: 'PUT', body: { activo: i.checked, sucursal_id: P.suc } }); await inicio(true); })));
        $('#m-nuevo').onclick = () => {
          const md = C.modal(`<h2>Nuevo medio de pago</h2><div class="row"><div class="f"><label>Nombre</label><input id="mn-n" placeholder="Ej.: Cuenta DNI, Naranja X"></div><div class="f"><label>Tipo</label><select id="mn-t"><option value="QR">QR / billetera</option><option value="DEBITO">Débito</option><option value="CREDITO">Crédito</option><option value="TRANSFERENCIA">Transferencia</option><option value="OTRO">Otro</option></select></div></div><div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="mn-ok">Crear</button></div>`);
          $('#mn-ok', md).onclick = () => conCarga($('#mn-ok', md), async () => { await C.api('/api/pos/medios', { method: 'POST', body: { nombre: $('#mn-n', md).value, tipo: $('#mn-t', md).value, sucursal_id: P.suc } }); C.closeModal(); await inicio(true); cargar(); });
        };
      }
      if (tab === 'precios') {
        const pr = await C.api(`/api/pos/precios?suc=${P.suc}`);
        const catCfg = new Map(pr.categorias.map((x) => [x.categoria, x]));
        const cats = [...new Set(pr.productos.map((p) => p.categoria || 'Varios'))];
        el.innerHTML = `<div class="card"><h2>Categorías de la carta de ${esc(nomSuc)}</h2><p class="muted">A qué pantalla/comandera va cada categoría, en qué orden aparece, con qué color y si se muestra en este local.</p>
          <div class="tbl-wrap"><table><thead><tr><th>Categoría</th><th>Va a</th><th class="num">Orden</th><th>Color</th><th>En la carta</th></tr></thead><tbody>${cats.map((k) => { const x = catCfg.get(k) || {}; return `<tr data-cat="${esc(k)}"><td>${esc(k)}</td><td><select class="c-e"><option value="COCINA">🍳 Cocina</option><option value="BARRA">🍸 Barra</option><option value="NINGUNA">— Ninguna</option></select></td><td class="num"><input class="c-o" type="number" value="${x.orden ?? 100}" style="width:80px"></td><td><input class="c-c" type="color" value="${x.color || '#c0221f'}" style="width:52px;padding:2px"></td><td><input class="c-v" type="checkbox" ${x.visible === false || x.visible === 'f' ? '' : 'checked'}></td></tr>`; }).join('')}</tbody></table></div>
          <div class="form-actions"><button class="btn" id="p-cats">Guardar categorías</button></div></div>
          <div class="card"><h2>Productos en ${esc(nomSuc)}</h2><p class="muted">Precio, IVA, a dónde va la comanda y si aparece en la carta, solo para este local. Solo se venden los productos con precio.</p>
          <div class="toolbar"><div class="grow"><input id="p-q" placeholder="Buscar…"></div><label class="check"><input type="checkbox" id="p-sin"> Solo sin precio</label></div>
          <div class="tbl-wrap" style="max-height:560px;overflow:auto"><table><thead><tr><th>Producto</th><th>Categoría</th><th class="num">Precio $</th><th>IVA</th><th>Va a</th><th>Visible</th></tr></thead><tbody id="p-tb"></tbody></table></div></div>`;
        $$('[data-cat]').forEach((tr) => { const x = catCfg.get(tr.dataset.cat) || {}; $('.c-e', tr).value = x.estacion || (/(bebid|trago|cervez|vino|gin|c[oó]ctel|aperitiv|whisk|fernet|gaseos|agua|jugo|caf[eé]|licor|vermut|espumante|champ|shot|birra|tirada|barra)/i.test(tr.dataset.cat) ? 'BARRA' : 'COCINA'); });
        $('#p-cats').onclick = () => conCarga($('#p-cats'), async () => { await C.api('/api/pos/categorias', { method: 'PUT', body: { sucursal_id: P.suc, categorias: $$('[data-cat]').map((tr) => ({ categoria: tr.dataset.cat, estacion: $('.c-e', tr).value, orden: $('.c-o', tr).value, color: $('.c-c', tr).value, visible: $('.c-v', tr).checked })) } }); P.cat = null; C.toast('Categorías guardadas'); });
        const pintarP = () => {
          const q = $('#p-q').value.trim().toLowerCase(), sin = $('#p-sin').checked;
          $('#p-tb').innerHTML = pr.productos.filter((p) => (!q || p.nombre.toLowerCase().includes(q) || (p.categoria || '').toLowerCase().includes(q)) && (!sin || p.precio == null)).slice(0, 400).map((p) => `<tr data-p="${p.id}"><td>${esc(p.nombre)}</td><td>${esc(p.categoria || '')}</td><td class="num"><input class="p-pr" type="number" inputmode="decimal" value="${p.precio ?? ''}" style="width:110px;text-align:right"></td>
            <td><select class="p-iva">${[21, 10.5, 27, 5, 2.5, 0].map((a) => `<option value="${a}" ${a === p.iva ? 'selected' : ''}>${a}%</option>`).join('')}</select></td><td><select class="p-es"><option value="">Según categoría</option><option value="COCINA">🍳 Cocina</option><option value="BARRA">🍸 Barra</option><option value="NINGUNA">— Ninguna</option></select></td><td><input class="p-vi" type="checkbox" ${p.pos_visible ? 'checked' : ''}></td></tr>`).join('');
          $$('#p-tb tr').forEach((tr) => {
            const p = pr.productos.find((x) => x.id === Number(tr.dataset.p)); $('.p-es', tr).value = p.pos_estacion || '';
            const put = async (body, inp) => { try { await C.api(`/api/pos/precios/${p.id}`, { method: 'PUT', body: { sucursal_id: P.suc, ...body } }); Object.assign(p, body); inp.classList.add('ps-ok'); setTimeout(() => inp.classList.remove('ps-ok'), 900); P.cat = null; } catch (e) { C.toast(e.message, true); } };
            $('.p-pr', tr).onchange = (e) => put({ precio: e.target.value === '' ? null : Number(e.target.value) }, e.target);
            $('.p-iva', tr).onchange = (e) => put({ iva: Number(e.target.value) }, e.target);
            $('.p-es', tr).onchange = (e) => put({ pos_estacion: e.target.value || null }, e.target);
            $('.p-vi', tr).onchange = (e) => put({ pos_visible: e.target.checked }, e.target);
          });
        };
        $('#p-q').oninput = pintarP; $('#p-sin').onchange = pintarP; pintarP();
      }
    }
    await cargar();
  }

  // ======================= Reservas (agenda del personal) =======================
  const RES_EST = { PENDIENTE: 'Por confirmar', CONFIRMADA: 'Confirmada', CANCELADA: 'Cancelada', LLEGO: 'Llegó', NO_VINO: 'No vino' };
  const DIAS_L = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const fLarga = (f) => { const d = new Date(f + 'T12:00:00Z'); return `${DIAS_L[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };
  const sumD = (f, n) => { const x = new Date(f + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const lindoLocal = (n) => String(n || '').replace(/^VINILO\s+GALP[OÓ]N$/i, 'El Galpón').replace(/^VINILO BAR$/i, 'Vinilo Bar');
  async function vistaReservas(main) {
    let suc = Number(localStorage.getItem('pos_suc')) || null, fecha = null, d = null;
    const cfgOk = puede('reservasConfig');
    async function cargar() {
      d = await C.api(`/api/reservas?${suc ? `suc=${suc}&` : ''}${fecha ? `fecha=${fecha}` : ''}`);
      suc = d.sucursal; fecha = d.fecha; localStorage.setItem('pos_suc', suc);
      pintar();
    }
    const nomSuc = () => (d.sucursales.find((s) => s.id === suc) || {}).nombre || '';
    const waLink = (r, txt) => (r.celular ? `https://wa.me/${String(r.celular).replace(/\D/g, '').replace(/^(?!54)/, '549')}?text=${encodeURIComponent(txt)}` : null);
    const msgConfirma = (r) => `¡Hola ${String(r.nombre).split(' ')[0]}! Tu reserva en ${lindoLocal(nomSuc())} para el ${fLarga(r.fecha)} a las ${r.hora} (${r.personas} personas) está confirmada.${d.config.res_nota ? ' ' + d.config.res_nota : ''} Podés verla o cancelarla acá: ${location.origin}/reserva?t=${r.token}`;
    function tarjeta(r) {
      const activa = ['PENDIENTE', 'CONFIRMADA'].includes(r.estado);
      const wa = waLink(r, r.estado === 'CONFIRMADA' ? msgConfirma(r) : `¡Hola ${String(r.nombre).split(' ')[0]}! Te escribimos de ${lindoLocal(nomSuc())} por tu reserva del ${fLarga(r.fecha)} a las ${r.hora}.`);
      return `<div class="rv ${r.estado}" data-r="${r.id}">
        <div class="rv-h"><b>${r.hora}</b>${r.tipo === 'EVENTO' ? '<span class="rv-ev">Evento</span>' : ''}</div>
        <div class="rv-c">
          <div class="rv-t"><b>${esc(r.nombre)}</b><span class="rv-p">${r.personas} ${r.personas === 1 ? 'persona' : 'personas'}</span><span class="rv-e ${r.estado}">${RES_EST[r.estado]}</span>${r.coins ? '<span class="rv-coins" title="Cliente de Vinilo Coins">🪙 Coins</span>' : ''}</div>
          <div class="rv-d">${[r.ocasion ? `🎉 ${esc(r.ocasion)}` : '', r.celular ? `📱 ${esc(r.celular)}` : '', r.origen !== 'WEB' ? `vía ${esc(r.origen.toLowerCase())}${r.usuario ? ` (${esc(r.usuario)})` : ''}` : 'vía web', r.mesa ? `🪑 ${esc(r.mesa)}` : ''].filter(Boolean).join(' · ')}</div>
          ${r.comentario ? `<p class="rv-com">“${esc(r.comentario)}”</p>` : ''}${r.nota_interna ? `<p class="rv-nota">📝 ${esc(r.nota_interna)}</p>` : ''}${r.respuesta ? `<p class="rv-nota">💬 Al cliente: ${esc(r.respuesta)}</p>` : ''}
          <div class="rv-acc">
            ${r.estado === 'PENDIENTE' ? `<button class="btn sm" data-est="CONFIRMADA">✓ Confirmar</button><button class="btn ghost sm" data-est="CANCELADA">Rechazar</button>` : ''}
            ${r.estado === 'CONFIRMADA' ? `<button class="btn sm" data-est="LLEGO">Llegó</button><button class="btn ghost sm" data-est="NO_VINO">No vino</button><button class="btn ghost sm" data-est="CANCELADA">Cancelar</button>` : ''}
            ${!activa ? `<button class="btn ghost sm" data-est="${r.estado === 'LLEGO' || r.estado === 'NO_VINO' ? 'CONFIRMADA' : 'PENDIENTE'}">Deshacer</button>` : ''}
            ${activa && r.tipo === 'MESA' && d.mesas.length ? `<select class="rv-mesa" aria-label="Mesa"><option value="">Mesa…</option>${d.mesas.map((m) => `<option value="${m.id}" ${m.id === r.mesa_id ? 'selected' : ''}>${esc(m.sector)} · ${esc(m.nombre)}${m.capacidad ? ` (${m.capacidad})` : ''}</option>`).join('')}</select>` : ''}
            ${wa ? `<a class="btn ghost sm" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
            <button class="btn ghost sm" data-edit title="Editar">✎</button>
          </div></div></div>`;
    }
    function pintar() {
      const rs = d.reservas, act = rs.filter((r) => ['PENDIENTE', 'CONFIRMADA', 'LLEGO'].includes(r.estado));
      const pers = act.reduce((a, r) => a + r.personas, 0);
      const prox = new Map(d.proximos.map((x) => [x.fecha, x]));
      main.innerHTML = `<div class="ps-cab"><h1>Reservas</h1>${d.sucursales.length > 1 ? `<div class="pv-sucs sa-sucs" role="group" aria-label="Sucursal">${d.sucursales.map((x) => `<button data-rs="${x.id}" class="${x.id === suc ? 'on' : ''}">${/galp/i.test(x.nombre) ? '<img class="pv-lg" src="/logo.png" alt="" width="24" height="24">' : '<img class="pv-lg r" src="/gato.png" alt="" width="24" height="24">'}<span>${esc(corto(x.nombre))}</span></button>`).join('')}</div>` : ''}
        <span class="spacer"></span><a class="btn ghost sm" href="/web" target="_blank" rel="noopener">🌐 Ver la página</a>${cfgOk ? '<button class="btn ghost sm" id="rv-cfg">⚙ Web y reservas</button>' : ''}<button class="btn sm" id="rv-nueva">+ Reserva</button></div>
        ${!d.config.reservas_activas ? `<div class="card rv-aviso">Las reservas online de este local están <b>apagadas</b>: en la web se ve "reservá por teléfono o WhatsApp". ${cfgOk ? '<button class="btn sm" id="rv-activar">Configurar y activar</button>' : 'Pedile a un encargado que las active.'}</div>` : ''}
        <div class="rv-dias">${Array.from({ length: 14 }, (_, i) => sumD(d.hoy, i)).map((f, i) => { const x = prox.get(f); return `<button data-f="${f}" class="${f === fecha ? 'on' : ''}"><small>${i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : DIAS_L[new Date(f + 'T12:00:00Z').getUTCDay()].slice(0, 3)}</small><b>${Number(f.slice(8))}</b>${x ? `<i class="${x.pendientes ? 'pend' : ''}">${x.reservas}</i>` : '<i class="cero">·</i>'}</button>`; }).join('')}
          <label class="rv-otra"><span class="sr">Otra fecha</span><input type="date" id="rv-f" value="${fecha}"></label></div>
        <div class="rv-res"><h2>${fecha === d.hoy ? 'Hoy' : fLarga(fecha)}</h2><span><b>${act.length}</b> ${act.length === 1 ? 'reserva' : 'reservas'} · <b>${pers}</b> personas${d.config.res_cupo ? ` · cupo ${d.config.res_cupo} a la vez` : ''}</span>${d.pendientes ? `<span class="rv-e PENDIENTE">${d.pendientes} por confirmar en total</span>` : ''}</div>
        ${rs.length ? `<div class="rv-lista">${rs.map(tarjeta).join('')}</div>` : '<div class="card empty">No hay reservas para este día.</div>'}`;
      $$('[data-rs]').forEach((b) => (b.onclick = () => { suc = Number(b.dataset.rs); cargar(); }));
      $$('[data-f]').forEach((b) => (b.onclick = () => { fecha = b.dataset.f; cargar(); }));
      $('#rv-f').onchange = (e) => { if (e.target.value) { fecha = e.target.value; cargar(); } };
      $('#rv-nueva').onclick = () => editar(null);
      if ($('#rv-cfg')) $('#rv-cfg').onclick = () => configWeb();
      if ($('#rv-activar')) $('#rv-activar').onclick = () => configWeb();
      $$('.rv').forEach((el) => {
        const r = rs.find((x) => x.id === Number(el.dataset.r));
        $$('[data-est]', el).forEach((b) => (b.onclick = () => conCarga(b, async () => {
          const est = b.dataset.est;
          if (est === 'CANCELADA' && !confirm(`¿${r.estado === 'PENDIENTE' ? 'Rechazar' : 'Cancelar'} la reserva de ${r.nombre}?`)) return;
          let respuesta;
          if (est === 'CANCELADA') { const m = await pedir('Mensaje para el cliente (opcional)', { label: 'Lo ve en el link de su reserva. Ej.: Ese horario está completo, ¿te sirve a las 22?', requerido: false }); if (m === null) return; respuesta = m || undefined; }
          await C.api(`/api/reservas/${r.id}`, { method: 'PUT', body: { estado: est, ...(respuesta ? { respuesta } : {}) } });
          C.toast(`${r.nombre}: ${RES_EST[est].toLowerCase()}`);
          await cargar();
          if (est === 'CONFIRMADA' && r.estado === 'PENDIENTE' && r.celular) {
            const r2 = d.reservas.find((x) => x.id === r.id) || r;
            const md = C.modal(`<h2>Reserva confirmada ✓</h2><p>¿Le avisás a ${esc(r.nombre)} por WhatsApp? El mensaje lleva el link para ver o cancelar la reserva.</p>
              <div class="form-actions"><button class="btn ghost" data-close>Ahora no</button><a class="btn" href="${esc(waLink(r2, msgConfirma(r2)))}" target="_blank" rel="noopener" id="rv-wa">Abrir WhatsApp</a></div>`);
            $('#rv-wa', md).onclick = () => C.closeModal();
          }
        })));
        const sel = $('.rv-mesa', el); if (sel) sel.onchange = async () => { try { await C.api(`/api/reservas/${r.id}`, { method: 'PUT', body: { mesa_id: sel.value ? Number(sel.value) : null } }); C.toast(sel.value ? `Mesa asignada a ${r.nombre}` : 'Mesa quitada'); cargar(); } catch (e) { C.toast(e.message, true); } };
        $('[data-edit]', el).onclick = () => editar(r);
      });
    }
    function editar(r) {
      const nuevo = !r;
      r = r || { fecha, hora: d.turnos[Math.min(2, d.turnos.length - 1)] || '21:00', personas: 2, tipo: 'MESA', estado: 'CONFIRMADA', origen: 'TELEFONO' };
      const m = C.modal(`<h2>${nuevo ? 'Nueva reserva' : `Reserva de ${esc(r.nombre)}`}</h2>
        <form id="rv-form"><div class="row"><div class="f"><label>Fecha</label><input name="fecha" type="date" value="${r.fecha}" required></div>
          <div class="f s"><label>Hora</label><input name="hora" type="time" value="${r.hora}" required list="rv-turnos"><datalist id="rv-turnos">${d.turnos.map((t) => `<option value="${t}">`).join('')}</datalist></div>
          <div class="f s"><label>Personas</label><input name="personas" type="number" min="1" max="500" value="${r.personas}" required></div>
          <div class="f s"><label>Tipo</label><select name="tipo"><option value="MESA" ${r.tipo === 'MESA' ? 'selected' : ''}>Mesa</option><option value="EVENTO" ${r.tipo === 'EVENTO' ? 'selected' : ''}>Evento</option></select></div></div>
        <div class="row mt"><div class="f w"><label>Nombre *</label><input name="nombre" value="${esc(r.nombre || '')}" maxlength="80" required></div><div class="f"><label>Celular</label><input name="celular" type="tel" value="${esc(r.celular || '')}" maxlength="30"></div></div>
        <div class="row mt"><div class="f"><label>Ocasión</label><input name="ocasion" value="${esc(r.ocasion || '')}" maxlength="40" placeholder="Cumpleaños, after office…"></div>
          ${nuevo ? `<div class="f s"><label>Vino por</label><select name="origen"><option value="TELEFONO">Teléfono</option><option value="WHATSAPP">WhatsApp</option><option value="LOCAL">En el local</option></select></div>` : ''}</div>
        <div class="f mt"><label>Comentario del cliente</label><input name="comentario" value="${esc(r.comentario || '')}" maxlength="500"></div>
        <div class="f mt"><label>Nota interna <small class="muted">(solo el equipo)</small></label><input name="nota_interna" value="${esc(r.nota_interna || '')}" maxlength="500"></div>
        ${nuevo ? '' : `<div class="f mt"><label>Mensaje al cliente <small class="muted">(lo ve en el link de su reserva)</small></label><input name="respuesta" value="${esc(r.respuesta || '')}" maxlength="300"></div>`}
        ${!nuevo && r.token ? `<p class="stock-hint">Link del cliente: <a href="/reserva?t=${esc(r.token)}" target="_blank" rel="noopener">${location.origin}/reserva?t=${esc(r.token)}</a></p>` : ''}
        <div class="form-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn">${nuevo ? 'Guardar reserva' : 'Guardar cambios'}</button></div></form>`);
      $('#rv-form', m).onsubmit = (e) => { e.preventDefault(); conCarga($('#rv-form button:last-child', m), async () => {
        const body = Object.fromEntries(new FormData(e.target).entries()); body.sucursal_id = suc;
        if (nuevo) await C.api('/api/reservas', { method: 'POST', body }); else await C.api(`/api/reservas/${r.id}`, { method: 'PUT', body });
        C.closeModal(); C.toast(nuevo ? 'Reserva cargada' : 'Reserva guardada'); fecha = body.fecha; cargar();
      }); };
    }
    async function configWeb() {
      const c = await C.api(`/api/reservas/config?suc=${suc}`);
      const DN = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
      const m = C.modal(`<h2>Web y reservas · ${esc(lindoLocal(nomSuc()))}</h2>
        <form id="cw"><div class="cw-sec"><h3>En la página web</h3>
          <label class="check"><input type="checkbox" name="visible" ${c.visible ? 'checked' : ''}> Mostrar este local en la página</label>
          <div class="row mt"><div class="f w"><label>Bajada</label><input name="titulo" value="${esc(c.titulo || '')}" maxlength="80" placeholder="Ej.: Pizzería y patio cervecero"></div></div>
          <div class="f mt"><label>Descripción</label><textarea name="descripcion" rows="2" maxlength="400">${esc(c.descripcion || '')}</textarea></div>
          <div class="row mt"><div class="f w"><label>Dirección</label><input name="direccion" value="${esc(c.direccion || '')}" maxlength="200"></div><div class="f"><label>Barrio / ciudad</label><input name="barrio" value="${esc(c.barrio || '')}" maxlength="80"></div></div>
          <div class="row mt"><div class="f"><label>Teléfono</label><input name="telefono" value="${esc(c.telefono || '')}" maxlength="40"></div><div class="f"><label>WhatsApp (con código, ej. 5491122334455)</label><input name="whatsapp" value="${esc(c.whatsapp || '')}" maxlength="40"></div><div class="f"><label>Instagram</label><input name="instagram" value="${esc(c.instagram ? '@' + c.instagram : '')}" maxlength="60"></div></div>
          <div class="f mt"><label>Link de Google Maps</label><input name="mapa_url" value="${esc(c.mapa_url || '')}" maxlength="400" placeholder="https://maps.app.goo.gl/…"></div>
          <label class="check mt"><input type="checkbox" name="carta_publica" ${c.carta_publica ? 'checked' : ''}> Mostrar la carta (la del salón; si no hay carta de salón, todo el catálogo con precio)</label>
          <h4 class="mt">Horarios</h4><div class="cw-horas">${[1, 2, 3, 4, 5, 6, 0].map((i) => `<div class="cw-h" data-d="${i}"><span>${DN[i]}</span><label class="check"><input type="checkbox" class="cw-ab" ${c.horarios[i] ? 'checked' : ''}> Abre</label><input type="time" class="cw-a" value="${c.horarios[i] ? c.horarios[i].abre : '19:00'}" aria-label="${DN[i]} abre"><span>a</span><input type="time" class="cw-c" value="${c.horarios[i] ? c.horarios[i].cierra : '01:00'}" aria-label="${DN[i]} cierra"></div>`).join('')}</div></div>
        <div class="cw-sec"><h3>Reservas online</h3>
          <label class="check"><input type="checkbox" name="reservas_activas" ${c.reservas_activas ? 'checked' : ''}> Tomar reservas desde la web</label>
          <label class="check"><input type="checkbox" name="res_auto" ${c.res_auto ? 'checked' : ''}> Confirmarlas solas si hay cupo <small class="muted">(si no, quedan "por confirmar" y les llega aviso)</small></label>
          <div class="f mt"><label>Días que se reserva</label><div class="ce-dias">${['D', 'L', 'M', 'M', 'J', 'V', 'S'].map((x, i) => `<button type="button" data-rd="${i}" class="${c.res_dias.includes(String(i)) ? 'on' : ''}">${x}</button>`).join('')}</div></div>
          <div class="row mt"><div class="f s"><label>Primer turno</label><input name="res_desde" type="time" value="${c.res_desde}"></div><div class="f s"><label>Último turno</label><input name="res_hasta" type="time" value="${c.res_hasta}"></div>
            <div class="f s"><label>Cada (min)</label><input name="res_intervalo" type="number" min="10" max="120" value="${c.res_intervalo}"></div><div class="f s"><label>Dura (min)</label><input name="res_duracion" type="number" min="30" max="480" value="${c.res_duracion}"></div></div>
          <div class="row mt"><div class="f s"><label>Cupo (personas a la vez)</label><input name="res_cupo" type="number" min="1" max="2000" value="${c.res_cupo}"></div><div class="f s"><label>Máx. por reserva</label><input name="res_max_personas" type="number" min="1" max="200" value="${c.res_max_personas}"></div>
            <div class="f s"><label>Anticipación (h)</label><input name="res_anticipacion" type="number" min="0" max="72" value="${c.res_anticipacion}"></div><div class="f s"><label>Hasta (días)</label><input name="res_dias_max" type="number" min="1" max="365" value="${c.res_dias_max}"></div></div>
          <div class="f mt"><label>Nota para el cliente</label><input name="res_nota" value="${esc(c.res_nota || '')}" maxlength="300" placeholder="Ej.: Te guardamos la mesa 15 minutos."></div>
          <p class="stock-hint">El cupo cuenta las personas con reserva que se superponen en el tiempo que dura cada una. Más de "máx. por reserva" se consulta como evento.</p>
          <label class="check mt"><input type="checkbox" name="eventos" ${c.eventos ? 'checked' : ''}> Recibir consultas de eventos desde la web</label></div>
        <div class="form-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`, { wide: true });
      $$('[data-rd]', m).forEach((b) => (b.onclick = () => b.classList.toggle('on')));
      $('#cw', m).onsubmit = (e) => { e.preventDefault(); conCarga($('#cw > .form-actions .btn:last-child', m), async () => {
        const f = e.target, body = { sucursal_id: suc };
        ['titulo', 'descripcion', 'direccion', 'barrio', 'telefono', 'whatsapp', 'instagram', 'mapa_url', 'res_desde', 'res_hasta', 'res_intervalo', 'res_duracion', 'res_cupo', 'res_max_personas', 'res_anticipacion', 'res_dias_max', 'res_nota'].forEach((k) => { body[k] = f[k].value; });
        ['visible', 'carta_publica', 'reservas_activas', 'res_auto', 'eventos'].forEach((k) => { body[k] = f[k].checked; });
        body.res_dias = $$('[data-rd].on', m).map((b) => b.dataset.rd).join('');
        body.horarios = [0, 1, 2, 3, 4, 5, 6].map((i) => { const fila = $(`.cw-h[data-d="${i}"]`, m); return $('.cw-ab', fila).checked ? { abre: $('.cw-a', fila).value, cierra: $('.cw-c', fila).value } : null; });
        await C.api('/api/reservas/config', { method: 'PUT', body });
        C.closeModal(); C.toast('Guardado: ya se ve en la página'); cargar();
      }); };
    }
    await cargar();
    const t = setInterval(() => { if (!document.body.contains(main) || !$('.rv-dias')) return clearInterval(t); if (!document.querySelector('.modal-bg') && !document.hidden) cargar().catch(() => {}); }, 30000);
  }

  // ======================= Cartas (agrupadores de productos vendibles por local) =======================
  const CANAL_LBL = { SALON: 'Salón', MOSTRADOR: 'Mostrador', DELIVERY: 'Delivery', ONLINE: 'Pedido online' };
  const DIAS_LBL = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const diasTxt = (d) => (d === '0123456' ? 'Todos los días' : d === '12345' ? 'Lunes a viernes' : d === '06' || d === '60' ? 'Fines de semana' : [...d].map((x) => ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][x]).join(', '));
  const sumar = (src) => new Promise((ok, mal) => { if (document.querySelector(`script[data-src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.dataset.src = src; s.onload = ok; s.onerror = () => { s.remove(); mal(new Error('No se pudo cargar la pantalla: revisá la conexión')); }; document.head.appendChild(s); });
  // QR para los clientes: se ve, se copia el link y se baja como imagen o cartel para la mesa
  async function qrCarta(id) {
    await sumar('/carta-hoja.js?v=5');
    const [q, h] = await Promise.all([C.api(`/api/pos/cartas/${id}/qr?suc=${P.suc}`), C.api(`/api/pos/cartas/${id}/hoja?suc=${P.suc}`)]), nom = CartaHoja.archivo(`QR ${h.nombre} ${h.local}`);
    const m = C.modal(`<h2>QR de la carta</h2><p class="sub">${esc(h.nombre)} · ${esc(h.local)}</p>${q.activa ? '' : '<p class="bad">La carta está pausada: el cliente no la va a ver hasta que la actives.</p>'}
      <div class="cq-qr">${q.svg}</div><p class="stock-hint" style="text-align:center">El cliente lo escanea y ve la carta en el celular, siempre con los precios de hoy. Si cambiás un precio, el QR sigue sirviendo.</p>
      <div class="cq-link"><input readonly value="${esc(q.link)}" aria-label="Link de la carta"><button class="btn sec sm" id="cq-cop">Copiar</button></div>
      <div class="cq-acc"><button class="btn" id="cq-cartel">Cartel para la mesa (PDF)</button><button class="btn sec" id="cq-png">Imagen del QR</button><a class="btn sec" href="${esc(q.link)}" target="_blank" rel="noopener">Ver como cliente</a></div>
      <div class="form-actions"><button class="btn ghost" data-close>Cerrar</button></div>`);
    const con = (b, f) => (b.onclick = async () => { b.disabled = true; try { await f(); } catch (e) { C.toast(e.message, true); } b.disabled = false; });
    con($('#cq-cop', m), async () => { try { await navigator.clipboard.writeText(q.link); } catch (_) { $('.cq-link input', m).select(); document.execCommand('copy'); } C.toast('Link copiado'); });
    con($('#cq-cartel', m), async () => { const k = await CartaHoja.cartelQR(h, q.svg); CartaHoja.bajar(CartaHoja.pdfDe([{ W: k.W, H: k.H, w: k.cv.width, h: k.cv.height, jpg: await CartaHoja.jpgDe(k.cv, 0.95) }]), `${nom}.pdf`); });
    con($('#cq-png', m), async () => { const i = await CartaHoja.cargarImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(q.svg.replace('<svg ', '<svg width="1200" height="1200" '))), cv = document.createElement('canvas'); cv.width = cv.height = 1200; const x = cv.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(i, 0, 0, 1200, 1200); CartaHoja.bajar(await new Promise((ok) => cv.toBlob(ok, 'image/png')), `${nom}.png`); });
  }
  async function vistaCartas(main) {
    await inicio();
    const q = new URLSearchParams((location.hash.split('?')[1]) || '');
    if (q.get('d')) { await sumar('/carta-hoja.js?v=5'); await sumar('/carta-diseno.js?v=5'); return window.CartaDiseno.abrir(main, { C, P, id: Number(q.get('d')), volver: () => irA('cartas'), irA }); }
    if (q.get('c')) return editorCarta(main, q.get('c') === 'nueva' ? null : Number(q.get('c')));
    const d = await C.api(`/api/pos/cartas?suc=${P.suc}`);
    const nomSuc = (P.ini.sucursales.find((s) => s.id === P.suc) || {}).nombre || '';
    main.innerHTML = `<div class="ps-cab"><h1>Cartas</h1>${selSuc(() => vistaCartas(main))}<span class="spacer"></span><button class="btn" id="ca-nueva">+ Nueva carta</button></div>
      <p class="sub" style="margin-top:-8px">Cada carta agrupa los productos que se venden en ${esc(nomSuc)} (o en ambas sucursales), ordenados en secciones y con precios propios si querés. Elegí en qué canales y horarios se usa sola; si un canal no tiene carta, se ve el catálogo completo.</p>
      <div class="ca-ahora">${Object.keys(CANAL_LBL).map((k) => `<div><small>${CANAL_LBL[k]}</small><b>${d.vigentes[k] ? `📋 ${esc(d.vigentes[k].nombre)}` : '<span class="muted">Catálogo completo</span>'}</b></div>`).join('')}</div>
      ${d.cartas.length ? `<div class="ca-grid">${d.cartas.map((c) => `<div class="ca-card ${c.activa ? '' : 'off'}">
        <div class="ca-cab"><b>${esc(c.nombre)}${c.ambas ? ' <span class="ca-ambas">Ambas sucursales</span>' : ''}</b><label class="ca-sw" title="${c.activa ? 'Activa' : 'Pausada'}"><input type="checkbox" data-act="${c.id}" ${c.activa ? 'checked' : ''}><span></span></label></div>
        ${c.descripcion ? `<p class="muted ca-desc">${esc(c.descripcion)}</p>` : ''}
        <div class="ca-chips">${c.canales.length ? c.canales.map((k) => `<span>${CANAL_LBL[k]}</span>`).join('') : '<span class="off">Solo a mano</span>'}</div>
        <p class="ca-hor">🗓 ${diasTxt(c.dias)}${c.desde ? ` · ${c.desde} a ${c.hasta}` : ''}<br>🍕 ${c.productos} ${c.productos === 1 ? 'producto' : 'productos'} · ${c.n_secciones} ${c.n_secciones === 1 ? 'sección' : 'secciones'}</p>
        <div class="ca-acc"><button class="btn sm" data-dis="${c.id}">Diseño y PDF</button><button class="btn sec sm" data-qr="${c.id}">QR</button><button class="btn sec sm" data-ed="${c.id}">Editar</button><button class="btn ghost sm" data-dup="${c.id}">Duplicar</button><button class="btn ghost sm" data-del="${c.id}" title="Borrar">🗑</button></div></div>`).join('')}</div>`
        : '<div class="card empty">Todavía no hay cartas en este local. Creá la primera (por ejemplo "Salón" o "Delivery").</div>'}
      <p class="ca-ayuda"><a href="#/manuales?m=cartas&video=1">▶ Ver cómo se usa</a> · <a href="/manuales/manual-cartas.pdf" target="_blank" rel="noopener">📖 Manual</a></p>`;
    $('#ca-nueva').onclick = () => irA('cartas', 'c=nueva');
    $$('[data-ed]').forEach((b) => (b.onclick = () => irA('cartas', `c=${b.dataset.ed}`)));
    $$('[data-dis]').forEach((b) => (b.onclick = () => irA('cartas', `d=${b.dataset.dis}`)));
    $$('[data-qr]').forEach((b) => (b.onclick = () => qrCarta(Number(b.dataset.qr)).catch((e) => C.toast(e.message, true))));
    $$('[data-act]').forEach((x) => (x.onchange = async () => { try { await C.api(`/api/pos/cartas/${x.dataset.act}`, { method: 'PUT', body: { activa: x.checked } }); P.cat = null; vistaCartas(main); } catch (e) { C.toast(e.message, true); x.checked = !x.checked; } }));
    $$('[data-del]').forEach((b) => (b.onclick = async () => { const c = d.cartas.find((x) => x.id === Number(b.dataset.del)); if (!confirm(`¿Borrar la carta "${c.nombre}"? Los productos no se borran.`)) return; try { await C.api(`/api/pos/cartas/${c.id}`, { method: 'DELETE' }); P.cat = null; C.toast('Carta borrada'); vistaCartas(main); } catch (e) { C.toast(e.message, true); } }));
    $$('[data-dup]').forEach((b) => (b.onclick = () => {
      const c = d.cartas.find((x) => x.id === Number(b.dataset.dup));
      const m = C.modal(`<h2>Duplicar "${esc(c.nombre)}"</h2>
        <div class="f"><label>¿En qué local?</label><select id="du-s">${P.ini.sucursales.map((s) => `<option value="${s.id}" ${!c.ambas && s.id === P.suc ? 'selected' : ''}>${esc(s.nombre)}${s.id === P.suc ? ' (este)' : ''}</option>`).join('')}${P.ini.sucursales.length > 1 ? `<option value="ambas" ${c.ambas ? 'selected' : ''}>Ambas sucursales</option>` : ''}</select></div>
        <div class="f mt"><label>Nombre</label><input id="du-n" value="${esc(c.nombre)}${' (copia)'}" maxlength="60"></div>
        <p class="stock-hint">Si es en este local, la copia queda pausada para que la edites. En otro local se copian solo los productos que se venden allá; los precios de la carta se copian igual.</p>
        <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="du-ok">Duplicar</button></div>`);
      const mismoDu = () => ($('#du-s', m).value === 'ambas' ? c.ambas : !c.ambas && Number($('#du-s', m).value) === P.suc);
      $('#du-s', m).onchange = () => { $('#du-n', m).value = mismoDu() ? `${c.nombre} (copia)` : c.nombre; };
      $('#du-ok', m).onclick = async () => {
        try { const r = await C.api(`/api/pos/cartas/${c.id}/duplicar`, { method: 'POST', body: { sucursal_id: $('#du-s', m).value === 'ambas' ? 'ambas' : Number($('#du-s', m).value), nombre: $('#du-n', m).value } }); C.closeModal();
          C.toast(`Carta duplicada · ${r.copiados} productos${r.omitidos ? ` (${r.omitidos} no se venden en ese local)` : ''}`); P.cat = null; vistaCartas(main); } catch (e) { C.toast(e.message, true); }
      };
    }));
  }

  async function editorCarta(main, id) {
    let c = id ? await C.api(`/api/pos/cartas/${id}`) : { ambas: false, nombre: '', descripcion: '', canales: ['SALON', 'MOSTRADOR', 'DELIVERY', 'ONLINE'], dias: '0123456', desde: null, hasta: null, activa: true, secciones: [], items: [] };
    if (c.sucursal_id && c.sucursal_id !== P.suc) { P.suc = c.sucursal_id; localStorage.setItem('pos_suc', P.suc); }
    let ambas = !!c.ambas;
    let prods = await C.api(`/api/pos/cartas-productos?suc=${ambas ? 'ambas' : P.suc}`);
    let porId = new Map(prods.map((p) => [p.id, p]));
    const sucs = P.ini.sucursales;
    const inicial = (nombre) => (/galp/i.test(nombre) ? 'G' : /bar/i.test(nombre) ? 'B' : String(nombre || '?').replace(/^VINILO\s*/i, '').charAt(0));
    const preciosTxt = (mapa, base) => (ambas ? sucs.map((s) => `${inicial(s.nombre)} ${mapa && mapa[s.id] != null ? pesos(mapa[s.id]) : '—'}`).join(' · ') : base != null ? pesos(base) : 'sin precio');
    // Cada ítem queda con su sección explícita (si no tenía, la categoría del producto)
    let secciones = [...c.secciones];
    let items = (c.items || []).map((i) => ({ ...i, seccion: i.seccion || i.categoria || 'Varios' }));
    items.forEach((i) => { if (!secciones.includes(i.seccion)) secciones.push(i.seccion); });
    let secAct = secciones[0] || '', cambios = false, busca = '', catF = '';
    let cats = [...new Set(prods.map((p) => p.categoria || 'Varios'))];
    const nomSuc = (P.ini.sucursales.find((s) => s.id === P.suc) || {}).nombre || '';
    main.innerHTML = `<div class="ps-cab"><button class="btn ghost" id="ce-volver">← Cartas</button><h1 style="margin-left:4px">${id ? 'Editar carta' : 'Nueva carta'}</h1>
        <span class="spacer"></span><span class="muted" id="ce-est"></span>${id ? '<button class="btn sec" id="ce-dis">Diseño y PDF</button>' : ''}<button class="btn" id="ce-guardar">Guardar</button></div>
      <div class="card ce-datos">
        <div class="row">${sucs.length > 1 ? `<div class="f"><label>Local</label><select id="ce-suc"><option value="${P.suc}" ${ambas ? '' : 'selected'}>${esc(nomSuc)}</option><option value="ambas" ${ambas ? 'selected' : ''}>Ambas sucursales</option></select></div>` : ''}
          <div class="f w"><label>Nombre *</label><input id="ce-nom" value="${esc(c.nombre)}" maxlength="60" placeholder="Ej.: Salón, Delivery, Mediodía, Eventos"></div>
          <div class="f w"><label>Descripción</label><input id="ce-desc" value="${esc(c.descripcion || '')}" maxlength="200" placeholder="Opcional"></div>
          <label class="check" style="align-self:end"><input type="checkbox" id="ce-act" ${c.activa ? 'checked' : ''}> Activa</label></div>
        <div class="row mt ce-cfg">
          <div class="f"><label>Se usa sola en</label><div class="ce-canales">${Object.keys(CANAL_LBL).map((k) => `<label><input type="checkbox" value="${k}" ${c.canales.includes(k) ? 'checked' : ''}> ${CANAL_LBL[k]}</label>`).join('')}</div></div>
          <div class="f"><label>Días</label><div class="ce-dias">${DIAS_LBL.map((x, i) => `<button type="button" data-d="${i}" class="${c.dias.includes(String(i)) ? 'on' : ''}">${x}</button>`).join('')}</div></div>
          <div class="f s"><label>Desde</label><input id="ce-desde" type="time" value="${c.desde || ''}"></div><div class="f s"><label>Hasta</label><input id="ce-hasta" type="time" value="${c.hasta || ''}"></div>
        </div>
        <p class="stock-hint">Sin horario vale todo el día. Si dos cartas valen a la vez para un canal, gana la que tiene horario (por ejemplo "Mediodía" de 12 a 16 sobre "Salón"). Sin canales marcados, la carta solo se elige a mano en la venta.</p>
      </div>
      <div class="ce-cuerpo">
        <section class="ce-carta"><div class="ce-carta-cab"><h2>Carta <span class="muted" id="ce-n"></span></h2><button class="btn ghost sm" id="ce-sec">+ Sección</button></div><div id="ce-secs"></div></section>
        <aside class="ce-prods"><h2 id="ce-ptit">Productos de ${ambas ? 'ambas sucursales' : esc(nomSuc)}</h2>
          <div class="ce-filtros"><input id="ce-q" placeholder="Buscar…"><select id="ce-cf"><option value="">Todas las categorías</option>${cats.map((x) => `<option>${esc(x)}</option>`).join('')}</select></div>
          <p class="stock-hint" id="ce-dest"></p><div id="ce-lista" class="ce-lista"></div></aside>
      </div>`;
    const renombres = [];
    if ($('#ce-dis')) $('#ce-dis').onclick = () => { if (cambios) return C.toast('Guardá los cambios antes de pasar al diseño', true); window.onbeforeunload = null; irA('cartas', `d=${id}`); };
    const marcar = () => { cambios = true; $('#ce-est').textContent = 'Cambios sin guardar'; };
    window.onbeforeunload = () => (cambios ? true : undefined);
    $('#ce-volver').onclick = () => { if (cambios && !confirm('Hay cambios sin guardar. ¿Salir igual?')) return; cambios = false; window.onbeforeunload = null; irA('cartas'); };
    ['#ce-nom', '#ce-desc', '#ce-desde', '#ce-hasta', '#ce-act'].forEach((x) => $(x).addEventListener('input', marcar));
    $$('.ce-canales input').forEach((x) => (x.onchange = marcar));
    $$('.ce-dias button').forEach((b) => (b.onclick = () => { b.classList.toggle('on'); marcar(); }));
    function pintarCarta() {
      $('#ce-n').textContent = `${items.length} ${items.length === 1 ? 'producto' : 'productos'}`;
      if (secAct && !secciones.includes(secAct)) secAct = secciones[0] || '';
      $('#ce-secs').innerHTML = secciones.length ? secciones.map((s, si) => {
        const its = items.filter((i) => i.seccion === s);
        return `<div class="ce-sec ${s === secAct ? 'act' : ''}" data-s="${esc(s)}">
          <div class="ce-sec-cab"><button class="ce-sec-nom" data-sel="${si}" title="Agregar productos acá">${esc(s)} <i>${its.length}</i></button><span class="spacer"></span>
            <button class="btn ghost sm" data-ren="${si}" title="Renombrar">✎</button><button class="btn ghost sm" data-su="${si}" ${si ? '' : 'disabled'} title="Subir">↑</button><button class="btn ghost sm" data-sb="${si}" ${si < secciones.length - 1 ? '' : 'disabled'} title="Bajar">↓</button><button class="btn ghost sm" data-sd="${si}" title="Quitar sección">🗑</button></div>
          ${its.length ? its.map((i) => { const k = items.indexOf(i); return `<div class="ce-it ${i.activo === false ? 'off' : ''}"><span class="ce-it-n">${esc(i.nombre_carta || i.nombre)}${i.nombre_carta ? ` <small class="muted">(${esc(i.nombre)})</small>` : ''}${i.descripcion_carta ? `<small class="ce-pro">${esc(i.descripcion_carta)}</small>` : ''}${i.activo === false ? ' <small>(inactivo)</small>' : ''}</span>
            <span class="ce-it-p"><input type="number" min="0" step="0.01" data-pr="${k}" value="${i.precio ?? ''}" placeholder="${ambas ? 'del local' : i.precio_local != null ? Math.round(i.precio_local) : 'sin precio'}" title="Precio en esta carta (vacío = el del local)${ambas ? `\n${preciosTxt(i.precios)}` : ''}"></span>
            ${secciones.length > 1 ? `<select class="ce-it-s" data-is="${k}" title="Pasar a otra sección">${secciones.map((x) => `<option ${x === i.seccion ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>` : ''}
            <button class="btn ghost sm" data-it="${k}" title="Nombre y descripción en esta carta" aria-label="Nombre y descripción de ${esc(i.nombre)} en esta carta">✎</button><button class="btn ghost sm" data-iu="${k}" title="Subir">↑</button><button class="btn ghost sm" data-ib="${k}" title="Bajar">↓</button><button class="btn ghost sm" data-iq="${k}" title="Quitar">✕</button></div>`; }).join('') : '<p class="muted ce-vacia">Sección vacía: tocá su nombre y agregá productos desde la derecha.</p>'}</div>`;
      }).join('') : '<div class="card empty">Agregá una sección (por ejemplo "Pizzas") o tocá "+ Toda la categoría" en un producto de la derecha.</div>';
      $$('[data-sel]').forEach((b) => (b.onclick = () => { secAct = secciones[Number(b.dataset.sel)]; pintarCarta(); pintarProds(); }));
      $$('[data-ren]').forEach((b) => (b.onclick = async () => { const i = Number(b.dataset.ren), viejo = secciones[i]; const nv = await pedir('Nombre de la sección', { valor: viejo }); if (!nv || nv === viejo) return; if (secciones.includes(nv)) return C.toast('Ya hay una sección con ese nombre', true); secciones[i] = nv; renombres.push([viejo, nv]); items.forEach((x) => { if (x.seccion === viejo) x.seccion = nv; }); if (secAct === viejo) secAct = nv; marcar(); pintarCarta(); }));
      const mover = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; marcar(); pintarCarta(); };
      $$('[data-su]').forEach((b) => (b.onclick = () => mover(secciones, Number(b.dataset.su), -1)));
      $$('[data-sb]').forEach((b) => (b.onclick = () => mover(secciones, Number(b.dataset.sb), 1)));
      $$('[data-sd]').forEach((b) => (b.onclick = () => { const s = secciones[Number(b.dataset.sd)], n = items.filter((x) => x.seccion === s).length; if (n && !confirm(`¿Quitar la sección "${s}" y sus ${n} productos de la carta?`)) return; secciones = secciones.filter((x) => x !== s); items = items.filter((x) => x.seccion !== s); marcar(); pintarCarta(); pintarProds(); }));
      const moverIt = (k, d) => { const s = items[k].seccion; const mismos = items.map((x, i) => i).filter((i) => items[i].seccion === s); const p = mismos.indexOf(k), q2 = mismos[p + d]; if (q2 === undefined) return; [items[k], items[q2]] = [items[q2], items[k]]; marcar(); pintarCarta(); };
      $$('[data-iu]').forEach((b) => (b.onclick = () => moverIt(Number(b.dataset.iu), -1)));
      $$('[data-ib]').forEach((b) => (b.onclick = () => moverIt(Number(b.dataset.ib), 1)));
      $$('[data-it]').forEach((b) => (b.onclick = () => {
        const it = items[Number(b.dataset.it)], m = C.modal(`<h2>${esc(it.nombre)}</h2><p class="stock-hint">Así lo ve el cliente en esta carta. Vacío = como está en Productos. No cambia el producto ni lo que sale en la comanda.</p>
          <div class="f"><label>Nombre en la carta</label><textarea id="ci-n" rows="2" maxlength="500" placeholder="${esc(it.nombre)}">${esc(it.nombre_carta || '')}</textarea><p class="stock-hint">Si escribís varios renglones, cada uno sale como un producto con el mismo precio (por ejemplo, una empanada en tres sabores).</p></div>
          <div class="f mt"><label>Descripción en la carta</label><textarea id="ci-d" rows="3" maxlength="500" placeholder="${esc(it.descripcion || 'Ej.: Gin, Campari, Cinzano Rosso')}">${esc(it.descripcion_carta || '')}</textarea></div>
          ${it.descripcion ? `<label class="check"><input type="checkbox" id="ci-s" ${it.descripcion_carta === '' ? 'checked' : ''}> Sin descripción en esta carta</label>` : ''}
          <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="ci-ok">Listo</button></div>`);
        $('#ci-ok', m).onclick = () => { it.nombre_carta = $('#ci-n', m).value.trim() || null; const sin = $('#ci-s', m); it.descripcion_carta = sin && sin.checked ? '' : $('#ci-d', m).value.trim() || null; C.closeModal(); marcar(); pintarCarta(); };
      }));
      $$('[data-iq]').forEach((b) => (b.onclick = () => { items.splice(Number(b.dataset.iq), 1); marcar(); pintarCarta(); pintarProds(); }));
      $$('[data-is]').forEach((x) => (x.onchange = () => { const it = items[Number(x.dataset.is)]; items.splice(Number(x.dataset.is), 1); it.seccion = x.value; items.push(it); marcar(); pintarCarta(); }));
      $$('[data-pr]').forEach((x) => (x.oninput = () => { items[Number(x.dataset.pr)].precio = x.value === '' ? null : Number(x.value); marcar(); }));
    }
    function pintarProds() {
      const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      const qq = norm(busca), en = new Set(items.map((i) => i.producto_id));
      const lista = prods.filter((p) => (!catF || (p.categoria || 'Varios') === catF) && (!qq || norm(p.nombre).includes(qq)));
      $('#ce-dest').innerHTML = secAct ? `Se agregan en <b>${esc(secAct)}</b>. Tocá otra sección para cambiar.` : 'Se agregan en una sección con el nombre de su categoría.';
      const grupos = new Map(); lista.forEach((p) => { const k = p.categoria || 'Varios'; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); });
      $('#ce-lista').innerHTML = lista.length ? [...grupos.entries()].map(([g, ps]) => `<div class="ce-g"><div class="ce-g-cab"><b>${esc(g)}</b><button class="btn ghost sm" data-gall="${esc(g)}">+ Toda la categoría</button></div>
        ${ps.map((p) => `<button class="ce-p ${en.has(p.id) ? 'en' : ''}" data-add="${p.id}" ${en.has(p.id) ? 'disabled' : ''}><span>${esc(p.nombre)}</span><small>${preciosTxt(p.precios, p.precio)}</small><i>${en.has(p.id) ? '✓' : '+'}</i></button>`).join('')}</div>`).join('')
        : '<p class="muted">No hay productos con ese filtro.</p>';
      const agregar = (p, sec) => {
        if (items.some((i) => i.producto_id === p.id)) return;
        const s = sec || p.categoria || 'Varios';
        if (!secciones.includes(s)) secciones.push(s);
        items.push({ producto_id: p.id, nombre: p.nombre, categoria: p.categoria, activo: true, seccion: s, precio: null, precio_local: p.precio, precios: p.precios });
      };
      $$('[data-add]').forEach((b) => (b.onclick = () => { agregar(porId.get(Number(b.dataset.add)), secAct); marcar(); pintarCarta(); pintarProds(); }));
      $$('[data-gall]').forEach((b) => (b.onclick = () => { const g = b.dataset.gall; prods.filter((p) => (p.categoria || 'Varios') === g).forEach((p) => agregar(p, g)); secAct = g; marcar(); pintarCarta(); pintarProds(); }));
    }
    $('#ce-q').oninput = (e) => { busca = e.target.value; pintarProds(); };
    if ($('#ce-suc')) $('#ce-suc').onchange = async () => {
      ambas = $('#ce-suc').value === 'ambas'; marcar();
      prods = await C.api(`/api/pos/cartas-productos?suc=${ambas ? 'ambas' : P.suc}`); porId = new Map(prods.map((p) => [p.id, p]));
      cats = [...new Set(prods.map((p) => p.categoria || 'Varios'))];
      $('#ce-cf').innerHTML = '<option value="">Todas las categorías</option>' + cats.map((x) => `<option>${esc(x)}</option>`).join(''); catF = '';
      items.forEach((i) => { const p = porId.get(i.producto_id); if (p) { i.precios = p.precios; i.precio_local = p.precio; } });
      $('#ce-ptit').textContent = `Productos de ${ambas ? 'ambas sucursales' : nomSuc}`;
      pintarCarta(); pintarProds();
    };
    $('#ce-cf').onchange = (e) => { catF = e.target.value; pintarProds(); };
    $('#ce-sec').onclick = async () => { const nv = await pedir('Nombre de la nueva sección', { label: 'Ej.: Entradas, Pizzas, Promos, Bebidas' }); if (!nv) return; if (secciones.includes(nv)) return C.toast('Ya existe', true); secciones.push(nv); secAct = nv; marcar(); pintarCarta(); pintarProds(); };
    $('#ce-guardar').onclick = () => conCarga($('#ce-guardar'), async () => {
      const body = { sucursal_id: ambas ? 'ambas' : P.suc, nombre: $('#ce-nom').value, descripcion: $('#ce-desc').value, activa: $('#ce-act').checked,
        canales: $$('.ce-canales input:checked').map((x) => x.value), dias: $$('.ce-dias .on').map((b) => b.dataset.d).join(''),
        desde: $('#ce-desde').value || null, hasta: $('#ce-hasta').value || null, secciones, renombres,
        items: secciones.flatMap((s) => items.filter((i) => i.seccion === s)).map((i) => ({ producto_id: i.producto_id, seccion: i.seccion, precio: i.precio })) };
      if (!body.items.length && !confirm('La carta no tiene productos: no se va a usar en ningún canal. ¿Guardar igual?')) return;
      if (id) await C.api(`/api/pos/cartas/${id}`, { method: 'PUT', body });
      else { const r = await C.api('/api/pos/cartas', { method: 'POST', body }); id = r.id; history.replaceState(null, '', `#/cartas?c=${id}`); }
      cambios = false; window.onbeforeunload = null; renombres.length = 0; $('#ce-est').textContent = 'Guardado ✓'; P.cat = null; C.toast('Carta guardada');
    });
    pintarCarta(); pintarProds();
  }

  // ======================= Canillas de cerveza =======================
  const litrosTxt = (v) => `${Number(v || 0).toLocaleString('es-AR', { maximumFractionDigits: 1 })} L`;
  const AJ_LBL = { MEDICION: 'Medición', MERMA: 'Merma', CORTESIA: 'Cortesía', PRUEBA: 'Prueba', FUERA_POS: 'Fuera del POS' };
  async function vistaCanillas(main) {
    let suc = Number(localStorage.getItem('pos_suc')) || null, d = null;
    const cfgOk = puede('canillasConfig');
    async function cargar() {
      d = await C.api(`/api/canillas${suc ? `?suc=${suc}` : ''}`);
      suc = d.sucursal; if (suc) localStorage.setItem('pos_suc', suc);
      pintar();
    }
    const nombreSuc = () => (d.sucursales.find((s) => s.id === suc) || {}).nombre || '';
    const vasoRef = (c) => (c.productos.find((x) => x.ml >= 400 && x.ml <= 600) || c.productos[0] || { ml: 473 }).ml;
    // La canilla como producto: precios por tamaño y si aparece en la venta
    const min = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t);
    const hoja = (html) => { const m = C.modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button>${html}`); m.parentElement.classList.add('pv-hoja'); return m; };
    // Vaso con la cerveza al nivel que le queda al barril
    const vaso = (b, t) => { const y = b ? 13 + (1 - Math.max(4, Math.min(100, b.pct)) / 100) * 28 : 0, col = b ? b.color || '#d99a2b' : ''; // el vaso va de y=13 a y=41
      const x = (yy) => 12 + ((yy - 13) / 28) * 3;
      return `<svg class="vic" width="${t}" height="${t}" viewBox="0 0 48 48" aria-hidden="true"><path d="M12 13h24l-3 28H15z" fill="#fff"></path>${b ? `<path d="M${x(y)} ${y}H${48 - x(y)}L33 41H15z" fill="${esc(col)}"></path><path d="M${x(y)} ${y}H${48 - x(y)}" stroke="#fff8e8" stroke-width="3" fill="none"></path>` : ''}<path d="M12 13h24l-3 28H15z" fill="none" class="l"></path>${b && b.pct > 85 ? '<path d="M10 14c0-5 5-6 7-4 2-4 9-4 11 0 3-2 9 0 9 4 0 3-3 4-5 3-2 2-5 2-7 0-2 2-6 2-7 0-3 1-8 1-8-3z" fill="#fff" class="l"></path>' : ''}</svg>`; };
    const preciosDe = (c) => c.productos.filter((x) => x.propio && x.precio > 0);
    const nomC = (c) => (c.barril ? c.barril.cerveza : c.nombre || 'Libre');
    const datosB = (b) => [b.cerveceria, b.estilo, b.abv != null ? `${String(b.abv).replace('.', ',')} % ABV` : '', b.ibu != null ? `${b.ibu} IBU` : ''].filter(Boolean).map(esc).join(' · ');
    function tarjeta(c) {
      const b = c.barril, con = preciosDe(c), bajo = b && b.pct <= 15;
      const pr = con.length ? con.map((x) => `<span>${con.length > 1 ? `${esc(min(x.tamano))} ` : ''}<b>${pesos(x.precio)}</b></span>`).join('') : '<span class="no">Sin precio</span>';
      return `<button class="ct ${b ? '' : 'libre'} ${bajo ? 'bajo' : ''}" data-c="${c.id}" style="--c:${b ? `color-mix(in srgb, ${esc(b.color || '#d99a2b')} 30%, #fff8ea)` : '#f4ecdf'}">
        <i class="ct-n">${c.numero}</i>${vaso(b, 96)}
        <span class="ct-t"><b>${esc(nomC(c))}</b><small>${b ? `Quedan ${litrosTxt(b.quedan)}` : 'Sin barril'}</small></span>
        <span class="ct-p">${!c.en_venta ? '<span class="no">No se vende</span>' : pr}</span></button>`;
    }
    // Ficha de una canilla
    function ficha(id) {
      const c = d.canillas.find((x) => x.id === id); if (!c) return;
      const b = c.barril, ps = c.productos.filter((x) => x.propio), otros = c.productos.filter((x) => !x.propio), con = preciosDe(c), ml = vasoRef(c);
      const m = hoja(`<div class="pv-fc" style="--c:${b ? `color-mix(in srgb, ${esc(b.color || '#d99a2b')} 30%, #fff8ea)` : '#f4ecdf'}"><div class="pv-fi">${vaso(b, 72)}</div><div><h2>${esc(nomC(c))}</h2><small>Canilla ${c.numero}${b && datosB(b) ? ` · ${datosB(b)}` : ''}</small></div></div>
        ${b ? `<div class="pv-stock ${b.pct <= 15 ? 'falta' : ''}">${VIC.svg('barril', 42)}<span><b>Quedan ${litrosTxt(b.quedan)} de ${litrosTxt(b.litros)}</b><small>Unos ${Math.floor((b.quedan * 1000) / ml)} vasos de ${ml} ml${b.dias_restantes != null ? ` · ${b.dias_restantes < 1 ? 'se termina hoy' : `alcanza para ${String(b.dias_restantes).replace('.', ',')} días`}` : ''}</small></span><strong>${Math.round(b.pct)}%</strong></div>` : `<div class="pv-stock">${VIC.svg('barril', 42)}<span><b>Sin barril conectado</b><small>${d.stock.length ? `Hay ${d.stock.length} en el depósito` : 'No hay barriles en el depósito'}</small></span></div>`}
        <h3 class="pv-h">Precios</h3><div class="pv-l">${ps.length ? ps.map((x) => `<div class="pv-f"><span class="pv-n"><b>${esc(min(x.tamano))} <small>${x.ml} ml</small></b>${x.costo != null ? `<small class="muted">cuesta ${pesos(x.costo)}</small>` : ''}</span><span class="pv-pr ${x.precio > 0 ? '' : 'no'}">${x.precio > 0 ? pesos(x.precio) : 'sin precio'}</span></div>`).join('') : '<div class="pv-f"><span class="pv-pr no">Sin tamaños cargados</span></div>'}${otros.map((x) => `<div class="pv-f"><span class="pv-n"><b>${esc(x.nombre)} <small>${x.ml} ml</small></b></span><span class="pv-pr">${x.precio ? pesos(x.precio) : ''}</span></div>`).join('')}</div>
        <p class="ct-est">${!c.en_venta ? 'No aparece en la venta: está apagada.' : con.length ? 'Aparece en la venta.' : 'No aparece en la venta hasta que tenga precio.'}</p>
        <div class="ct-acc">${cfgOk ? `<button class="btn ${b ? '' : 'sec'} pv-guardar" id="ct-pr">${con.length ? 'Cambiar precio' : 'Poner precio'}</button>` : ''}<button class="btn ${b ? 'sec' : ''} pv-guardar" id="ct-ba">${b ? 'Cambiar barril' : 'Conectar barril'}</button></div>
        ${b ? '<div class="pv-mas"><button id="ct-me">Anotar merma o medir</button><button id="ct-ma">Más del barril</button></div>' : ''}`);
      if ($('#ct-pr', m)) $('#ct-pr', m).onclick = () => precioCanilla(id);
      $('#ct-ba', m).onclick = () => elegirBarril(id, !!b);
      if (b) { $('#ct-me', m).onclick = () => ajuste(b.id); $('#ct-ma', m).onclick = () => masConectado(b.id); }
    }
    function pintar() {
      const activas = d.canillas.filter((c) => c.activa), enStock = d.stock, term = d.terminados, grupos = new Map();
      enStock.forEach((b) => { const k = `${b.cerveza}|${b.cerveceria || ''}|${b.litros}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(b); });
      const rendProm = term.length ? Math.round(term.reduce((a, b) => a + b.rendimiento, 0) / term.length) : null;
      const sinP = activas.filter((c) => c.barril && c.en_venta && !preciosDe(c).length);
      main.innerHTML = `<div class="pv ct-v"><div class="pv-cab"><h1>Canillas</h1>
          <details class="pm-mas"><summary class="pv-redondo" aria-label="Más opciones">⋯</summary><div><a href="/canillas-tv?s=${suc}" target="_blank" rel="noopener">Pizarra para la TV</a>${cfgOk ? '<button id="cn-cfg">Canillas y productos</button>' : ''}</div></details>
          <button class="btn pv-new" id="cn-nuevo">+ Barril</button></div>
        ${d.sucursales.length > 1 ? `<div class="pv-sucs sa-sucs" role="group" aria-label="Sucursal">${d.sucursales.map((x) => `<button data-csuc="${x.id}" class="${x.id === suc ? 'on' : ''}">${/galp/i.test(x.nombre) ? '<img class="pv-lg" src="/logo.png" alt="" width="24" height="24">' : '<img class="pv-lg r" src="/gato.png" alt="" width="24" height="24">'}<span>${esc(corto(x.nombre))}</span></button>`).join('')}</div>` : ''}
        ${sinP.length && cfgOk ? `<button class="pv-falta" id="ct-falta">${VIC.svg('precio', 36)}<span>${sinP.length === 1 ? `Canilla ${sinP[0].numero} no tiene precio: no se puede vender` : `${sinP.length} canillas con barril no tienen precio: no se pueden vender`}</span><b>Poner</b></button>` : ''}
        ${activas.length ? `<div class="ct-grid">${activas.map(tarjeta).join('')}</div>` : `<div class="card empty">Este local todavía no tiene canillas. ${cfgOk ? '<button class="btn sm" id="cn-crear">Crear canillas</button>' : ''}</div>`}
        <section><h3 class="pv-h">En depósito <i>${enStock.length ? `${enStock.length} ${enStock.length === 1 ? 'barril' : 'barriles'} · ${litrosTxt(enStock.reduce((a, b) => a + b.quedan, 0))}` : ''}</i></h3>
        ${enStock.length ? `<div class="pv-l">${[...grupos.values()].map((g) => { const b = g[0]; return `<div class="pv-f">${VIC.svg('barril', 44)}<span class="pv-n"><b>${esc(b.cerveza)} <small>${g.length > 1 ? `${g.length} barriles` : ''}</small></b><small class="muted">${[b.cerveceria, litrosTxt(b.litros)].filter(Boolean).map(esc).join(' · ')}${b.vendidos > 0 ? ` · empezado, quedan ${litrosTxt(b.quedan)}` : ''}${b.vence ? ` · vence ${new Date(b.vence + 'T12:00').toLocaleDateString('es-AR')}` : ''}</small></span><button class="btn sec sm" data-conectar-b="${b.id}">Conectar</button><button class="ct-mas" data-mas-st="${b.id}" aria-label="Más opciones de ${esc(b.cerveza)}">⋯</button></div>`; }).join('')}</div>`
          : '<p class="muted">No hay barriles. Cuando llegue uno, tocá <b>+ Barril</b>.</p>'}</section>
        ${term.length ? `<section><h3 class="pv-h">Terminados <i>últimos 60 días · se aprovechó el ${rendProm} %</i></h3><div class="pv-l">${term.map((b) => { const dias = b.conectado_en ? Math.max(0.1, (new Date(b.terminado_en) - new Date(b.conectado_en)) / 864e5) : null;
            return `<div class="pv-f">${VIC.svg('barril', 44)}<span class="pv-n"><b>${esc(b.cerveza)} <small>${litrosTxt(b.litros)}</small></b><small class="muted">Terminó ${C.fmtFecha(b.terminado_en)}${b.canilla_numero ? ` · canilla ${b.canilla_numero}` : ''}${dias == null ? '' : ` · duró ${dias < 1 ? `${Math.round(dias * 24)} h` : `${dias.toLocaleString('es-AR', { maximumFractionDigits: 1 })} días`}`}</small><small class="muted">Vendido ${litrosTxt(b.vendidos)}, perdido ${litrosTxt(b.perdida)}${b.costo_litro_vendido != null ? ` · ${pesos(b.costo_litro_vendido)} por litro vendido (pagado ${pesos(b.costo_litro)})` : ''}</small></span><strong class="ct-re ${b.rendimiento >= 90 ? 'ok' : b.rendimiento >= 80 ? 'med' : 'mal'}">${Math.round(b.rendimiento)}%</strong></div>`; }).join('')}</div>
          <p class="stock-hint">El porcentaje es lo vendido sobre los litros del barril. Lo que falta es espuma, purga, cortesías o ventas que no pasaron por el sistema.</p></section>` : ''}</div>`;
      $$('[data-csuc]').forEach((x) => (x.onclick = () => { suc = Number(x.dataset.csuc); cargar(); }));
      $('#cn-nuevo').onclick = () => nuevoBarril();
      if ($('#cn-cfg')) $('#cn-cfg').onclick = () => configCanillas();
      if ($('#cn-crear')) $('#cn-crear').onclick = () => configCanillas(true);
      if ($('#ct-falta')) $('#ct-falta').onclick = () => precioCanilla(sinP[0].id);
      $$('.ct[data-c]').forEach((x) => (x.onclick = () => ficha(Number(x.dataset.c))));
      $$('[data-conectar-b]').forEach((x) => (x.onclick = () => elegirCanilla(Number(x.dataset.conectarB))));
      $$('[data-mas-st]').forEach((x) => (x.onclick = () => masStock(Number(x.dataset.masSt))));
    }
    const todosBarriles = () => [...d.canillas.map((c) => c.barril).filter(Boolean), ...d.stock, ...d.terminados];
    const buscarB = (id) => todosBarriles().find((b) => b.id === id);
    // Formulario de barril (nuevo o editar)
    function nuevoBarril(edit = null, conectarA = null) {
      const previos = [...new Map(todosBarriles().map((b) => [b.cerveza, b])).values()];
      const b = edit || { cerveza: '', litros: 50, color: '#d99a2b' };
      const libres = d.canillas.filter((c) => c.activa);
      const m = hoja(`<h2>${edit ? 'Editar barril' : 'Ingresar barriles'}</h2>
        <form id="cn-fb"><div class="row"><div class="f w"><label>Cerveza *</label><input name="cerveza" list="cn-prev" value="${esc(b.cerveza)}" required maxlength="80" placeholder="Ej.: IPA Patagonia"><datalist id="cn-prev">${previos.map((x) => `<option value="${esc(x.cerveza)}">`).join('')}</datalist></div>
          <div class="f"><label>Cervecería</label><input name="cerveceria" value="${esc(b.cerveceria || '')}" maxlength="80"></div></div>
        <div class="row mt"><div class="f"><label>Estilo</label><input name="estilo" value="${esc(b.estilo || '')}" maxlength="60" placeholder="IPA, Stout, Honey…"></div>
          <div class="f s"><label>ABV %</label><input name="abv" type="number" step="0.1" min="0" max="25" value="${b.abv ?? ''}"></div>
          <div class="f s"><label>IBU</label><input name="ibu" type="number" min="0" max="200" value="${b.ibu ?? ''}"></div>
          <div class="f s"><label>Color</label><input name="color" type="color" value="${esc(b.color || '#d99a2b')}"></div></div>
        <div class="row mt"><div class="f s"><label>Litros *</label><input name="litros" type="number" step="0.5" min="1" value="${b.litros}" required></div>
          <div class="f"><label>&nbsp;</label><div class="cn-chips">${[20, 30, 50].map((l) => `<button type="button" data-l="${l}">${l} L</button>`).join('')}</div></div>
          <div class="f"><label>Costo del barril ($, sin IVA)</label><input name="costo" type="number" min="0" step="0.01" value="${b.costo ?? ''}"></div></div>
        <div class="row mt">${edit ? '' : '<div class="f s"><label>Cantidad</label><input name="cantidad" type="number" min="1" max="50" value="1"></div>'}
          <div class="f"><label>Vence</label><input name="vence" type="date" value="${esc(b.vence ? String(b.vence).slice(0, 10) : '')}"></div>
          ${edit ? '' : `<div class="f"><label>Conectar ya a</label><select name="conectar_a"><option value="">No, queda en el depósito</option>${libres.map((c) => `<option value="${c.id}" ${conectarA === c.id ? 'selected' : ''}>Canilla ${c.numero}${c.barril ? ` (reemplaza ${esc(c.barril.cerveza)})` : ' (libre)'}</option>`).join('')}</select></div>`}</div>
        <div class="f mt"><label>Nota</label><input name="nota" value="${esc(b.nota || '')}" maxlength="500"></div>
        <div class="form-actions"><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn">${edit ? 'Guardar' : 'Ingresar'}</button></div></form>`);
      const f = $('#cn-fb', m);
      $$('[data-l]', m).forEach((x) => (x.onclick = () => { f.litros.value = x.dataset.l; }));
      f.cerveza.onchange = () => { const p = previos.find((x) => x.cerveza === f.cerveza.value); if (!p || edit) return; ['cerveceria', 'estilo', 'abv', 'ibu', 'litros', 'costo'].forEach((k) => { if (p[k] != null && !f[k].value) f[k].value = p[k]; }); if (p.color) f.color.value = p.color; };
      f.onsubmit = async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(f).entries()); body.sucursal_id = suc;
        try {
          if (edit) await C.api(`/api/barriles/${edit.id}`, { method: 'PUT', body });
          else { const r = await C.api('/api/barriles', { method: 'POST', body }); C.toast(`${r.ids.length === 1 ? 'Barril ingresado' : `${r.ids.length} barriles ingresados`}${body.conectar_a ? ' y conectado' : ''}`); }
          C.closeModal(); if (edit) C.toast('Barril guardado'); if (!edit && body.conectar_a) revisarPrecio(Number(body.conectar_a)); else { P.cat = null; cargar(); }
        } catch (err) { C.toast(err.message, true); }
      };
    }
    // Precio y venta de una canilla
    function precioCanilla(id, recien = false) {
      const c = d.canillas.find((x) => x.id === id), b = c.barril; if (!c) return;
      const ps = c.productos.filter((x) => x.propio), filas = ps.length ? ps.map((x) => ({ tamano: min(x.tamano), ml: x.ml, precio: x.precio })) : [{ tamano: 'Pinta', ml: 473, precio: null }];
      const SUG = [['Pinta', 473], ['Media pinta', 285], ['Jarra', 1000], ['Growler', 1900]];
      const m = hoja(`<h2>Canilla ${c.numero}${b ? ` · ${esc(b.cerveza)}` : ''}</h2><p class="sub" style="margin-top:-6px">${recien ? 'Cambió la cerveza: revisá los precios.' : 'Se vende como un producto más. El nombre cambia solo con el barril.'}</p>
        <label class="check cn-sw"><input type="checkbox" id="cv-on" ${c.en_venta ? 'checked' : ''}> Aparece para la venta</label>
        <div class="cv-filas" id="cv-f"></div><div class="cn-chips cv-sug" id="cv-s"></div>
        <p class="stock-hint" id="cv-v"></p>
        <div class="form-actions"><button class="btn ghost" data-close>${recien ? 'Dejar igual' : 'Cancelar'}</button><button class="btn" id="cv-ok">Guardar</button></div>`);
      const litro = b && b.costo_litro != null ? b.costo_litro : null;
      const leer = () => $$('.cv-fila', m).forEach((r, i) => { filas[i] = { tamano: $('.cv-t', r).value, ml: $('.cv-m', r).value, precio: $('.cv-p', r).value }; });
      const nota = () => { leer(); $$('.cv-c', m).forEach((e, i) => { const f = filas[i]; const cu = litro != null && Number(f.ml) > 0 ? (litro * Number(f.ml)) / 1000 : null; e.textContent = cu == null ? '' : `costo ${pesos(cu)}${Number(f.precio) > 0 ? ` · ganás ${pesos(Number(f.precio) - cu)}` : ''}`; }); };
      const pintar = () => {
        $('#cv-f', m).innerHTML = filas.map((f, i) => `<div class="cv-fila"><label>Tamaño<input class="cv-t" maxlength="30" value="${esc(f.tamano)}"></label><label>ml<input class="cv-m" type="number" inputmode="numeric" min="1" max="20000" value="${f.ml ?? ''}"></label><label>Precio<input class="cv-p" type="number" inputmode="decimal" min="0" step="any" value="${f.precio ?? ''}" placeholder="$"></label>
          ${filas.length > 1 ? `<button type="button" class="btn ghost sm" data-x="${i}" aria-label="Quitar ${esc(f.tamano)}">✕</button>` : ''}<small class="cv-c"></small></div>`).join('');
        const falta = SUG.filter(([t]) => !filas.some((f) => f.tamano.toLowerCase() === t.toLowerCase()));
        $('#cv-s', m).innerHTML = `${falta.map(([t, ml]) => `<button type="button" data-t="${t}" data-ml="${ml}">+ ${t}</button>`).join('')}<button type="button" data-t="" data-ml="">+ Otro</button>`;
        $$('[data-x]', m).forEach((x) => (x.onclick = () => { leer(); filas.splice(Number(x.dataset.x), 1); pintar(); }));
        $$('[data-t]', m).forEach((x) => (x.onclick = () => { leer(); filas.push({ tamano: x.dataset.t, ml: x.dataset.ml, precio: '' }); pintar(); const r = $$('.cv-fila', m).pop(); $(x.dataset.t ? '.cv-p' : '.cv-t', r).focus(); }));
        $$('.cv-fila input', m).forEach((x) => (x.oninput = nota)); nota();
      };
      pintar(); $('#cv-v', m).textContent = 'Sin precio, ese tamaño no aparece en la venta. Cada venta descuenta sus ml del barril.';
      $('#cv-ok', m).onclick = async () => {
        leer(); const bt = $('#cv-ok', m); bt.disabled = true;
        try { const on = $('#cv-on', m).checked; const r = await C.api(`/api/canillas/${id}/venta`, { method: 'PUT', body: { en_venta: on, tamanos: filas } }); P.cat = null; C.closeModal(); C.toast(on && filas.some((f) => Number(f.precio) > 0) ? `En venta: ${r.nombre}` : 'Guardado: no aparece en la venta'); cargar(); } catch (err) { C.toast(err.message, true); bt.disabled = false; }
      };
    }
    const revisarPrecio = async (id) => { P.cat = null; await cargar(); if (cfgOk && id) precioCanilla(id, true); };
    // Conectar a una canilla: elegir barril del depósito
    function elegirBarril(canillaId, cambio = false) {
      const c = d.canillas.find((x) => x.id === canillaId);
      if (!d.stock.length) return nuevoBarril(null, canillaId);
      const m = hoja(`<h2>${cambio ? 'Cambiar barril' : 'Conectar barril'} · canilla ${c.numero}</h2>
        ${c.barril ? `<p>Sale <b>${esc(c.barril.cerveza)}</b> (quedan ${litrosTxt(c.barril.quedan)}). ¿Qué pasa con ese barril?</p>
          <div class="co-modo"><label><input type="radio" name="ant" value="TERMINADO" checked> <b>Se terminó</b><small>Queda en el historial con su rendimiento</small></label>
          <label><input type="radio" name="ant" value="STOCK"> <b>Vuelve al depósito</b><small>Se desconecta a medias y se guarda lo que salió</small></label></div>` : ''}
        <p class="mt"><b>¿Qué barril entra?</b></p>
        <div class="cn-elige">${d.stock.map((b) => `<button class="cn-op" data-b="${b.id}" style="--cerv:${b.color || '#d99a2b'}"><span class="cn-dot"></span><span><b>${esc(b.cerveza)}</b><small>${[b.cerveceria, litrosTxt(b.quedan)].filter(Boolean).map(esc).join(' · ')}</small></span></button>`).join('')}</div>
        <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn ghost" id="cn-otro">+ Ingresar uno nuevo</button></div>`);
      $('#cn-otro', m).onclick = () => nuevoBarril(null, canillaId);
      $$('[data-b]', m).forEach((x) => (x.onclick = async () => {
        const ant = $('[name=ant]:checked', m);
        try { await C.api(`/api/barriles/${x.dataset.b}/conectar`, { method: 'POST', body: { canilla_id: canillaId, anterior: ant ? ant.value : undefined } }); C.closeModal(); C.toast(`Canilla ${c.numero}: ${buscarB(Number(x.dataset.b)).cerveza}`); revisarPrecio(canillaId); } catch (err) { C.toast(err.message, true); }
      }));
    }
    // Conectar un barril del depósito: elegir canilla
    function elegirCanilla(barrilId) {
      const b = buscarB(barrilId), cs = d.canillas.filter((c) => c.activa);
      if (!cs.length) return C.toast('Primero creá las canillas', true);
      const m = hoja(`<h2>Conectar ${esc(b.cerveza)}</h2><p>¿En qué canilla?</p>
        <div class="cn-elige">${cs.map((c) => `<button class="cn-op" data-c="${c.id}"><span class="cn-num sm">${c.numero}</span><span><b>${c.barril ? esc(c.barril.cerveza) : 'Libre'}</b><small>${c.barril ? `quedan ${litrosTxt(c.barril.quedan)} · se reemplaza` : 'sin barril'}</small></span></button>`).join('')}</div>
        <div class="co-modo mt" id="cn-ant" hidden><label><input type="radio" name="ant" value="TERMINADO" checked> <b>El que sale se terminó</b></label><label><input type="radio" name="ant" value="STOCK"> <b>El que sale vuelve al depósito</b></label></div>
        <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="cn-ok" disabled>Conectar</button></div>`);
      let elegida = null;
      $$('[data-c]', m).forEach((x) => (x.onclick = () => { elegida = Number(x.dataset.c); $$('[data-c]', m).forEach((y) => y.classList.toggle('on', y === x)); $('#cn-ant', m).hidden = !cs.find((c) => c.id === elegida).barril; $('#cn-ok', m).disabled = false; }));
      $('#cn-ok', m).onclick = async () => {
        try { await C.api(`/api/barriles/${barrilId}/conectar`, { method: 'POST', body: { canilla_id: elegida, anterior: ($('[name=ant]:checked', m) || {}).value } }); C.closeModal(); C.toast('Barril conectado'); revisarPrecio(elegida); } catch (err) { C.toast(err.message, true); }
      };
    }
    function ajuste(barrilId) {
      const b = buscarB(barrilId), c = d.canillas.find((x) => x.barril && x.barril.id === barrilId);
      const m = hoja(`<h2>Canilla ${c.numero} · ${esc(b.cerveza)}</h2><p class="sub" style="margin-top:-6px">Según las ventas quedan <b>${litrosTxt(b.quedan)}</b> de ${litrosTxt(b.litros)}.</p>
        <div class="cn-tipos">${Object.entries(AJ_LBL).map(([k, v], i) => `<label><input type="radio" name="tipo" value="${k}" ${i === 0 ? 'checked' : ''}> ${v}</label>`).join('')}</div>
        <div class="f mt" id="aj-q"><label>¿Cuántos litros quedan? (pesando o midiendo el barril)</label><input id="aj-quedan" type="number" step="0.1" min="0" max="${b.litros}" value="${b.quedan}"></div>
        <div class="f mt" id="aj-l" hidden><label>Litros que salieron</label><input id="aj-litros" type="number" step="0.1" min="0.1" placeholder="Ej.: 1,5"></div>
        <div class="f mt"><label>Nota</label><input id="aj-nota" maxlength="200" placeholder="Opcional"></div>
        ${b.ajustes_lista && b.ajustes_lista.length ? `<p class="stock-hint mt">Últimos: ${b.ajustes_lista.slice(0, 5).map((a) => `${AJ_LBL[a.tipo]} ${litrosTxt(a.litros)} (${C.fmtFecha(a.fecha)}${a.usuario ? ', ' + esc(a.usuario) : ''})`).join(' · ')}</p>` : ''}
        <div class="form-actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="aj-ok">Guardar</button></div>`);
      const tipo = () => $('[name=tipo]:checked', m).value;
      $$('[name=tipo]', m).forEach((r) => (r.onchange = () => { $('#aj-q', m).hidden = tipo() !== 'MEDICION'; $('#aj-l', m).hidden = tipo() === 'MEDICION'; }));
      $('#aj-ok', m).onclick = async () => {
        const body = { tipo: tipo(), nota: $('#aj-nota', m).value };
        if (body.tipo === 'MEDICION') body.quedan = $('#aj-quedan', m).value; else body.litros = $('#aj-litros', m).value;
        try { const r = await C.api(`/api/barriles/${barrilId}/ajuste`, { method: 'POST', body }); C.closeModal(); C.toast(r.sin_cambio ? 'Coincide con lo calculado' : 'Ajuste guardado'); cargar(); } catch (err) { C.toast(err.message, true); }
      };
    }
    function masConectado(barrilId) {
      const b = buscarB(barrilId);
      const m = hoja(`<h2>${esc(b.cerveza)}</h2><p class="sub" style="margin-top:-6px">Conectado ${C.fmtFecha(b.conectado_en)} · salieron ${litrosTxt(b.vendidos)} por ventas (${C.esc(String(b.vasos))} vasos) y ${litrosTxt(b.ajustes)} por ajustes</p>
        <div class="cn-menu"><button class="btn sec" id="mm-term">✓ Se terminó</button><button class="btn sec" id="mm-desc">↩ Volver al depósito</button><button class="btn sec" id="mm-ed">✎ Editar datos del barril</button></div>
        <div class="form-actions"><button class="btn ghost" data-close>Cerrar</button></div>`);
      const hacer = async (url, txt) => { try { await C.api(url, { method: 'POST' }); C.closeModal(); C.toast(txt); cargar(); } catch (err) { C.toast(err.message, true); } };
      $('#mm-term', m).onclick = () => { if (confirm(`¿Se terminó ${b.cerveza}? Queda en el historial con su rendimiento.`)) hacer(`/api/barriles/${b.id}/terminar`, 'Barril terminado'); };
      $('#mm-desc', m).onclick = () => hacer(`/api/barriles/${b.id}/desconectar`, 'Volvió al depósito');
      $('#mm-ed', m).onclick = () => nuevoBarril(b);
    }
    function masStock(barrilId) {
      const b = buscarB(barrilId);
      const m = hoja(`<h2>${esc(b.cerveza)}</h2><p class="sub" style="margin-top:-6px">En depósito desde ${C.fmtFecha(b.creado_en)}${b.costo != null ? ` · costo ${pesos(b.costo)} (${pesos(b.costo_litro)}/L)` : ''}</p>
        <div class="cn-menu"><button class="btn sec" id="ms-ed">✎ Editar</button><button class="btn sec" id="ms-dev">↩ Devolver al proveedor</button>${b.vendidos > 0 ? '' : '<button class="btn sec" id="ms-del">🗑 Borrar (cargado por error)</button>'}</div>
        <div class="form-actions"><button class="btn ghost" data-close>Cerrar</button></div>`);
      $('#ms-ed', m).onclick = () => nuevoBarril(b);
      $('#ms-dev', m).onclick = async () => { try { await C.api(`/api/barriles/${b.id}/devolver`, { method: 'POST' }); C.closeModal(); C.toast('Barril devuelto'); cargar(); } catch (err) { C.toast(err.message, true); } };
      if ($('#ms-del', m)) $('#ms-del', m).onclick = async () => { if (!confirm('¿Borrar este barril?')) return; try { await C.api(`/api/barriles/${b.id}`, { method: 'DELETE' }); C.closeModal(); C.toast('Barril borrado'); cargar(); } catch (err) { C.toast(err.message, true); } };
    }
    // Configuración: canillas y productos del POS que salen de cada una
    async function configCanillas(crear = false) {
      const prods = await C.api(`/api/canillas/productos?suc=${suc}`);
      const m = C.modal('<p class="muted">Cargando…</p>', { wide: true });
      const pintarCfg = () => {
        m.innerHTML = `<h2>Canillas de ${esc(nombreSuc())}</h2>
          <p class="sub" style="margin-top:-4px">Cada canilla ya es un producto: el precio se pone desde su tarjeta. Acá podés sumar otros productos del POS que también salgan de ella (por ejemplo una promo), con sus ml.</p>
          <form class="gc-nueva" id="cc-nueva"><label class="gc-o">Agregar <input name="cantidad" type="number" min="1" max="30" value="${crear && !d.canillas.length ? 6 : 1}"> canillas</label><button class="btn sm">+ Agregar</button></form>
          <div class="gc-lista">${d.canillas.map((c) => `<div class="gc-grupo ${c.activa ? '' : 'inactiva'}" data-cc="${c.id}">
            <div class="gc-fila"><span class="cn-num sm">${c.numero}</span><input class="cc-nom" value="${esc(c.nombre || '')}" placeholder="Nombre (opcional)" maxlength="40" aria-label="Nombre de la canilla ${c.numero}">
              <label class="check"><input type="checkbox" class="cc-act" ${c.activa ? 'checked' : ''}> Activa</label><span class="spacer"></span><button class="btn ghost sm" data-del-c="${c.id}" title="Borrar">🗑</button></div>
            <div class="gc-fila sub cc-prods">${c.productos.filter((x) => !x.propio).map((x) => `<span class="cc-p" data-p="${x.producto_id}">${esc(x.nombre)} <input type="number" min="1" max="20000" value="${x.ml}" aria-label="ml de ${esc(x.nombre)}"> ml <button type="button" class="cc-q" title="Quitar">✕</button></span>`).join('') || '<span class="muted">Sin otros productos</span>'}
              <span class="cc-add"><select><option value="">+ Producto…</option>${prods.filter((p) => !c.productos.some((x) => x.producto_id === p.id)).map((p) => `<option value="${p.id}">${esc(p.nombre)}${p.canilla_numero && p.canilla_id !== c.id ? ` (hoy canilla ${p.canilla_numero})` : ''}${p.precio ? ` · ${pesos(p.precio)}` : ''}</option>`).join('')}</select>
                <span class="cn-chips">${[330, 473, 500, 1000].map((ml) => `<button type="button" data-ml="${ml}">${ml}</button>`).join('')}</span></span></div></div>`).join('')}</div>
          <div class="form-actions"><button class="btn ghost" data-close>Cerrar</button><button class="btn" id="cc-guardar">Guardar cambios</button></div>`;
        $$('[data-close]', m).forEach((b) => (b.onclick = C.closeModal));
        $('#cc-nueva', m).onsubmit = async (e) => { e.preventDefault(); try { await C.api('/api/canillas', { method: 'POST', body: { sucursal_id: suc, cantidad: e.target.cantidad.value } }); d = await C.api(`/api/canillas?suc=${suc}`); pintarCfg(); C.toast('Canillas agregadas'); } catch (err) { C.toast(err.message, true); } };
        $$('.cc-q', m).forEach((b) => (b.onclick = () => b.closest('.cc-p').remove()));
        $$('.cc-add', m).forEach((w) => {
          const sel = $('select', w);
          const agregar = (ml) => {
            if (!sel.value) return C.toast('Elegí el producto', true);
            const p = prods.find((x) => x.id === Number(sel.value));
            const span = document.createElement('span'); span.className = 'cc-p'; span.dataset.p = p.id;
            span.innerHTML = `${esc(p.nombre)} <input type="number" min="1" max="20000" value="${ml}"> ml <button type="button" class="cc-q" title="Quitar">✕</button>`;
            $('.cc-q', span).onclick = () => span.remove();
            w.before(span); sel.querySelector(`option[value="${p.id}"]`).remove(); sel.value = '';
            const vacio = w.parentElement.querySelector(':scope > .muted'); if (vacio) vacio.remove();
          };
          sel.onchange = () => { const p = prods.find((x) => x.id === Number(sel.value)); if (!p) return; const g = /media|chica|330/i.test(p.nombre) ? 330 : /jarra|litro|1000/i.test(p.nombre) ? 1000 : /pinta|473/i.test(p.nombre) ? 473 : 0; if (g) agregar(g); };
          $$('[data-ml]', w).forEach((b) => (b.onclick = () => agregar(Number(b.dataset.ml))));
        });
        $$('[data-del-c]', m).forEach((b) => (b.onclick = async () => { if (!confirm('¿Borrar esta canilla? Si tuvo barriles queda desactivada.')) return; try { const r = await C.api(`/api/canillas/${b.dataset.delC}`, { method: 'DELETE' }); C.toast(r.desactivada ? 'Canilla desactivada (tiene historial)' : 'Canilla borrada'); d = await C.api(`/api/canillas?suc=${suc}`); pintarCfg(); } catch (err) { C.toast(err.message, true); } }));
        $('#cc-guardar', m).onclick = async () => {
          try {
            for (const g of $$('[data-cc]', m)) {
              const id = Number(g.dataset.cc), c = d.canillas.find((x) => x.id === id);
              const nom = $('.cc-nom', g).value.trim(), act = $('.cc-act', g).checked;
              if (nom !== (c.nombre || '') || act !== c.activa) await C.api(`/api/canillas/${id}`, { method: 'PUT', body: { nombre: nom, activa: act } });
              const items = $$('.cc-p', g).map((x) => ({ producto_id: Number(x.dataset.p), ml: Number($('input', x).value) }));
              const antes = c.productos.filter((x) => !x.propio).map((x) => `${x.producto_id}:${x.ml}`).sort().join(','), ahora = items.map((x) => `${x.producto_id}:${x.ml}`).sort().join(',');
              if (antes !== ahora) await C.api(`/api/canillas/${id}/productos`, { method: 'PUT', body: { items } });
            }
            C.closeModal(); C.toast('Canillas guardadas'); cargar();
          } catch (err) { C.toast(err.message, true); }
        };
      };
      pintarCfg();
    }
    await cargar();
    // Los litros bajan con las ventas: se actualiza solo cada 30 s
    const t = setInterval(() => { if (!document.body.contains(main) || !$('.cn-grid')) return clearInterval(t); if (!document.querySelector('.modal-bg') && !document.hidden) cargar().catch(() => {}); }, 30000);
  }

  window.POS = {
    qrCarta,
    init(ctx) { C = ctx; },
    vistas: { reservas: vistaReservas, cartas: vistaCartas, canillas: vistaCanillas, presupuestos: vistaPresupuestos, reseteo: vistaReseteo, salon: vistaSalon, mostrador: vistaMostrador, delivery: vistaDelivery, online: vistaOnline, 'monitor-cocina': (m) => vistaCocina(m, 'COCINA'), 'monitor-barra': (m) => vistaCocina(m, 'BARRA'), 'monitor-salon': vistaMonSalon, 'monitor-canillas': vistaMonCanillas, caja: vistaCaja, cuentas: vistaCuentas, ventas: vistaVentas, 'pos-config': vistaConfig },
  };
})();
