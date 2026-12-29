/* VINILO APP — Logística: portada, mover mercadería, stock, movimientos y notas de pedido. Se carga al entrar. */
(function () {
  let C, $, $$, esc, api, puede, S;
  const init = (c) => { C = c; ({ $, $$, esc, api, puede, S } = c); };
  const nor = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : NaN; };
  const fN = (v) => Number(v || 0).toLocaleString('es-AR', { maximumFractionDigits: 3 });
  const uni = (p) => ({ UN: 'u', KG: 'kg', G: 'g', LT: 'L', L: 'L', ML: 'ml' }[String(p.unidad || 'UN').toUpperCase()] || String(p.unidad).toLowerCase());
  const top = (p) => (p.categoria ? p.categoria.split(' / ')[0] : 'OTROS');
  const dib = (p, t = 42) => VIC.svg(VIC.de({ ...p, grupo: p.variante_grupo }), t);
  const cortoA = (n) => String(n || '').replace(/^(VINILO|EL)\s+/i, '').replace(/\s*VINILO$/i, '').replace(/GALPON/i, 'GALPÓN');
  const logoA = (n, t = 24) => (/galp/i.test(n) ? `<img class="pv-lg" src="/logo.png" alt="" width="${t}" height="${t}">` : /bar/i.test(n) ? `<img class="pv-lg r" src="/gato.png" alt="" width="${t}" height="${t}">` : VIC.svg('galpon', t));
  const chipsAlm = (lista, sel, attr = 'data-alm', todos = false) => `<div class="pv-sucs lgt-alms">${todos ? `<button ${attr}="" class="${sel ? '' : 'on'}"><span>Todos</span></button>` : ''}${lista.map((a) => `<button ${attr}="${a.id}" class="${Number(sel) === a.id ? 'on' : ''}">${logoA(a.nombre)}<span>${esc(cortoA(a.nombre))}</span></button>`).join('')}</div>`;
  const hash = () => new URLSearchParams(location.hash.split('?')[1] || '');
  const LS = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } }, set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* sin storage */ } } };
  const activos = () => S.almacenes.filter((a) => a.activo);
  const TIPOS = {
    RECEPCION: { r: 'recepcion', ico: 'OTROS', col: '#c3e3cd', t: 'Ingresar mercadería', sub: 'Entró de un proveedor', per: 'recibir', dest: '¿Dónde entra?', btn: 'Ingresar', hecho: 'Ingreso registrado' },
    TRANSFERENCIA: { r: 'transferencia', ico: 'flechas', col: '#bfdcee', t: 'Pasar de un lugar a otro', sub: 'Entre almacenes', per: 'transferir', orig: '¿De dónde sale?', dest: '¿A dónde va?', btn: 'Pasar', hecho: 'Pase registrado' },
    CONSUMO: { r: 'consumo', ico: 'plato', col: '#f8c9a0', t: 'Consumo o merma', sub: 'Se usó, se rompió o se tiró', per: 'consumir', orig: '¿De dónde sale?', btn: 'Descontar', hecho: 'Consumo registrado' },
    AJUSTE: { r: 'ajuste', ico: 'medida', col: '#d9cdf0', t: 'Corregir stock', sub: 'La cantidad no coincide', per: 'ajustar', orig: '¿En qué almacén?', btn: 'Corregir', hecho: 'Stock corregido' },
    PEDIDO: { r: 'pedidos', ico: 'lista', col: '#fbe0a0', t: 'Nota de pedido', sub: 'Pedir a otro almacén', per: 'crearPedido', orig: '¿A quién le pedís?', dest: '¿Para dónde es?', btn: 'Enviar pedido', hecho: 'Pedido enviado' },
  };
  const MOTIVOS = ['Uso en cocina', 'Uso en barra', 'Rotura', 'Vencido', 'Merma', 'Invitación'];

  // =====================================================================
  // PORTADA
  // =====================================================================
  async function portada(main) {
    main.innerHTML = `<div class="pv lgt"><div class="pv-cab"><h1>Logística</h1></div>
      ${Object.entries(TIPOS).filter(([k, x]) => k !== 'PEDIDO' && k !== 'AJUSTE' && puede(x.per)).length || puede('contar') || puede('ajustar') ? `<h3 class="pv-h">¿Qué necesitás hacer?</h3><div class="lgt-acc">
        ${['RECEPCION', 'TRANSFERENCIA', 'CONSUMO'].filter((k) => puede(TIPOS[k].per)).map((k) => { const x = TIPOS[k]; return `<a href="#/${x.r}" style="--c:${x.col}">${VIC.svg(x.ico, 64)}<b>${x.t}</b><small>${x.sub}</small></a>`; }).join('')}
        ${puede('contar') || puede('ajustar') ? `<a href="#/conteo" style="--c:#fbe0a0">${VIC.svg('lista', 64)}<b>Contar el stock</b><small>Por rubro, desde el celular</small></a>` : ''}
        ${puede('ajustar') ? `<a href="#/ajuste" style="--c:#d9cdf0">${VIC.svg('medida', 64)}<b>Corregir stock</b><small>La cantidad no coincide</small></a>` : ''}
        ${puede('crearPedido') ? `<a href="#/pedidos?nuevo=1" style="--c:#f8cfd6">${VIC.svg('sobre', 64)}<b>Pedir a otro almacén</b><small>Nota de pedido</small></a>` : ''}</div>` : ''}
      <div id="lgt-at"></div>
      <h3 class="pv-h">Ver y configurar</h3><div class="pv-l lgt-mas">${[['stock', 'Stock', 'Qué hay en cada almacén'], ['movimientos', 'Movimientos', 'Todo lo que entró, salió o se corrigió'], ['pedidos', 'Notas de pedido', 'Lo que se piden los almacenes'], ['checklist', 'Apertura y cierre', 'Las listas de control del local'], ['stock-texto', 'Cargar con una lista', 'Pegando el texto o dictando'], ['produccion', 'Producción', 'Elaborar con receta'],
        ['productos', 'Productos e ingredientes', 'Precios, recetas y categorías'], ['costos', 'Costos', 'Cuánto cuesta y cuánto deja cada producto'], ['almacenes', 'Almacenes', 'Los depósitos']].filter(([id]) => C.visible(id)).map(([id, t, s]) => `<a class="pv-f" href="#/${id}">${VIC.svg(VIC.mod(id), 42)}<span class="pv-n"><b>${t}</b><small class="muted">${s}</small></span><span class="lgt-fl" aria-hidden="true">›</span></a>`).join('')}</div></div>`;
    // Lo que está esperando a alguien
    const A = [], nada = () => null;
    const [st, ped, con] = await Promise.all([puede('verStock') ? api('/api/stock').catch(nada) : null, puede('verPedidos') ? api('/api/pedidos?estado=PENDIENTE').catch(nada) : null, puede('contar') || puede('ajustar') ? api('/api/conteos').catch(nada) : null]);
    if (!$('#lgt-at')) return;
    if (st) { const b = st.productos.filter((p) => p.activo && bajo(p)).length; if (b) A.push(['a_logistica', `${b} ${b === 1 ? 'producto para reponer' : 'productos para reponer'}`, 'Están por debajo del mínimo', '#/stock?f=bajo']);
      const v = st.productos.filter((p) => p.activo && p.total > 0 && p.alerta_vencimiento && p.dias_venc != null && p.dias_venc <= 7).length; if (v) A.push(['reloj', `${v} ${v === 1 ? 'producto vence' : 'productos vencen'} esta semana`, 'O ya vencieron', '#/stock?f=alerta']); }
    if (ped && ped.length) A.push(['sobre', `${ped.length} ${ped.length === 1 ? 'nota de pedido' : 'notas de pedido'} sin atender`, [...new Set(ped.map((p) => `${cortoA(p.origen)} → ${cortoA(p.destino)}`))].slice(0, 2).join(' · '), '#/pedidos']);
    const ec = (con || []).filter((c) => c.estado === 'EN_CURSO'); ec.forEach((c) => A.push(['lista', `Conteo en curso: ${c.categoria || 'todos los rubros'}`, `${cortoA(c.almacen)} · ${c.contados} de ${c.total} contados`, `#/conteo?id=${c.id}`]));
    $('#lgt-at').innerHTML = A.length ? `<h3 class="pv-h">Para atender</h3><div class="pv-l lgt-at">${A.map(([i, t, s, h]) => `<a class="pv-f" href="${h}">${VIC.svg(i, 42)}<span class="pv-n"><b>${esc(t)}</b><small class="muted">${esc(s)}</small></span><span class="btn sec sm">Ver</span></a>`).join('')}</div>` : '';
  }
  const bajo = (p, alm = null) => (alm ? [alm] : Object.keys(p.minimos || {})).some((a) => p.minimos && p.minimos[a] && (p.stock[a] || 0) < p.minimos[a]);

  // =====================================================================
  // MOVER MERCADERÍA: ingreso, pase, consumo, corrección y nota de pedido, todos con la misma pantalla
  // =====================================================================
  const mover = (tipo) => async (main) => {
    const X = TIPOS[tipo], ped = tipo === 'PEDIDO', aj = tipo === 'AJUSTE', KB = `lg_b_${tipo}`, h = hash();
    const [st, provs] = await Promise.all([puede('verStock') ? api('/api/stock') : api('/api/productos').then((l) => ({ productos: l.filter((p) => p.gestion_stock) })), tipo === 'RECEPCION' ? api('/api/proveedores').then((l) => l.filter((p) => p.activo)).catch(() => []) : []]);
    const prods = st.productos.filter((p) => p.activo), pm = new Map(prods.map((p) => [p.id, p])), mios = activos(), todosA = (ped ? S.todosAlmacenes : S.almacenes).filter((a) => a.activo);
    const b0 = LS.get(KB) || {}, ult = Number(LS.get('lg_alm')) || null, val = (id, l) => (l.some((a) => a.id === Number(id)) ? Number(id) : null), uno = (l) => (l.length === 1 ? l[0].id : null);
    const F = { orig: X.orig ? val(h.get('alm'), todosA) || val(b0.orig, todosA) || (ped ? null : val(ult, todosA)) || uno(todosA) : null, dest: X.dest ? val(b0.dest, ped ? mios : tipo === 'TRANSFERENCIA' ? S.todosAlmacenes : mios) || (tipo === 'RECEPCION' ? val(h.get('alm'), mios) || val(ult, mios) : null) || (tipo === 'TRANSFERENCIA' ? null : uno(mios)) : null,
      prov: b0.prov && provs.some((p) => p.id === b0.prov) ? b0.prov : null, ref: b0.ref || '', obs: b0.obs || '', L: (b0.L || []).filter((l) => pm.has(l.id)) };
    let q = '', cat = '', verTodo = false, tab = 'prod';
    const pre = Number(h.get('p')); if (pm.has(pre) && !F.L.some((l) => l.id === pre)) F.L.unshift({ id: pre, c: aj ? null : 1 });
    const guardar = () => LS.set(KB, F.L.length || F.prov || F.ref || F.obs ? F : null);
    const almDest = tipo === 'TRANSFERENCIA' ? S.todosAlmacenes.filter((a) => a.activo) : mios;
    const hay = (p) => (p.stock && (X.orig ? F.orig : F.dest) ? p.stock[X.orig ? F.orig : F.dest] || 0 : null);
    const linea = (id) => F.L.find((l) => l.id === id);
    const saca = tipo === 'TRANSFERENCIA' || tipo === 'CONSUMO';
    main.innerHTML = `<div class="pv lgt lgt-mv" id="lgt"><div class="pv-cab"><a class="pv-volver lgt-vol" href="${ped ? '#/pedidos' : '#/inicio?a=logistica'}" aria-label="Volver"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4l-6 6 6 6"></path></svg></a><h1>${VIC.svg(X.ico, 40)}<span>${X.t}</span></h1>
        ${['RECEPCION', 'CONSUMO', 'AJUSTE'].includes(tipo) ? '<a class="btn sec sm lgt-dic" href="#/stock-texto">Pegar o dictar una lista</a>' : ''}</div>
      <div class="lgt-dd" id="lgt-dd"></div>
      <div class="lgt-2"><section class="lgt-prod"><input id="lgt-q" class="pv-q" type="search" placeholder="Buscar producto" aria-label="Buscar producto" autocomplete="off"><div class="lgt-cats" id="lgt-cats"></div><div id="lgt-l"></div></section>
        <section class="lgt-lista"><button class="ed-mas-prod" id="lgt-seg">+ Agregar productos</button><div id="lgt-r"></div></section></div>
      <div class="lgt-barra" id="lgt-ba"></div></div>`;
    const raiz = $('#lgt');
    const verTab = (t) => { tab = t; raiz.dataset.tab = t; window.scrollTo(0, 0); }; verTab(h.get('p') || (F.L.length && b0.L) ? 'lista' : 'prod');
    $('#lgt-seg').onclick = () => verTab('prod');
    $('#lgt-q').oninput = (e) => { q = e.target.value.trim(); pProd(); };
    $('#lgt-q').onkeydown = (e) => { if (e.key !== 'Enter') return; const l = filtrados(); if (l.length === 1 || (q && l.length)) { poner(l[0].id, 1); $('#lgt-q').value = ''; q = ''; pProd(); } };
    function pDonde() {
      $('#lgt-dd').innerHTML = `${X.orig ? `<div><label>${X.orig}</label>${chipsAlm(todosA, F.orig, 'data-o')}</div>` : ''}${X.dest ? `<div><label>${X.dest}</label>${chipsAlm(almDest, F.dest, 'data-d')}</div>` : ''}`;
      $$('[data-o]', raiz).forEach((b) => (b.onclick = () => { F.orig = Number(b.dataset.o); if (F.dest === F.orig) F.dest = null; if (!ped) LS.set('lg_alm', F.orig); guardar(); todo(); }));
      $$('[data-d]', raiz).forEach((b) => (b.onclick = () => { F.dest = Number(b.dataset.d); if (F.orig === F.dest) F.orig = null; if (tipo === 'RECEPCION') LS.set('lg_alm', F.dest); guardar(); todo(); }));
    }
    const delLocal = (p) => { const a = S.todosAlmacenes.find((x) => x.id === (X.orig ? F.orig : F.dest)); return !a || !a.sucursal_id || !(p.sucursales || []).length || p.sucursales.includes(a.sucursal_id); };
    const cats = () => { const m = new Map(); prods.filter(delLocal).forEach((p) => m.set(top(p), (m.get(top(p)) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
    function filtrados() {
      const ws = nor(q).split(/\s+/).filter(Boolean);
      return prods.filter((p) => delLocal(p) && (!cat || ws.length || top(p) === cat) && (ws.length ? ws.every((w) => nor(`${p.nombre} ${p.codigo} ${p.codigo_barras || ''}`).includes(w)) : !saca || verTodo || hay(p) === null || hay(p) > 0));
    }
    function pProd() {
      const cs = cats(); $('#lgt-cats').innerHTML = q ? '' : [['', 'Todo'], ...cs.map(([c]) => [c, c])].map(([c, t]) => `<button data-c="${esc(c)}" class="${c === cat ? 'on' : ''}" style="--c:${c ? VIC.color(c) : '#e6ddcd'}">${VIC.svg(c ? VIC.cat(c) : 'a_logistica', 30)}<span>${esc(t)}</span></button>`).join('');
      $$('[data-c]', raiz).forEach((b) => (b.onclick = () => { const x = $('#lgt-cats').scrollLeft; cat = b.dataset.c; pProd(); $('#lgt-cats').scrollLeft = x; }));
      const l = filtrados(), falta = X.orig ? !F.orig : !F.dest, ocultos = saca && !verTodo && !q && F.orig && st.almacenes ? prods.filter((p) => delLocal(p) && (!cat || top(p) === cat) && !(hay(p) > 0)).length : 0;
      $('#lgt-l').innerHTML = falta && st.almacenes && X.orig && !ped ? '<div class="card empty">Elegí primero el almacén y vas a ver qué hay.</div>' : `${l.length ? `<div class="pv-l">${l.slice(0, 80).map((p) => { const x = linea(p.id), d = hay(p); return `<button class="pv-f lgt-f ${x ? 'on' : ''}" data-p="${p.id}">${dib(p, 38)}<span class="pv-n"><b>${esc(p.nombre)}</b><small class="muted">${d === null ? esc(top(p)) : `Hay ${fN(d)} ${uni(p)}`}</small></span>${x ? `<u>${x.c == null ? '?' : fN(x.c)}</u>` : '<i class="lgt-mas1" aria-hidden="true">+</i>'}</button>`; }).join('')}</div>${l.length > 80 ? `<p class="muted lgt-nota">Hay ${l.length - 80} más: buscá por nombre o elegí un rubro.</p>` : ''}` : `<div class="card empty">${q ? 'No encontré ese producto.' : saca && F.orig ? 'No hay stock cargado en este almacén.' : 'No hay productos.'}</div>`}
        ${ocultos ? `<button class="btn ghost lgt-ver" id="lgt-vt">Ver también los ${ocultos} sin stock</button>` : ''}`;
      $$('[data-p]', $('#lgt-l')).forEach((b) => (b.onclick = () => poner(Number(b.dataset.p), 1))); if ($('#lgt-vt')) $('#lgt-vt').onclick = () => { verTodo = true; pProd(); };
    }
    function poner(id, n) { const x = linea(id); if (aj) { if (!x) F.L.unshift({ id, c: null }); if (tab === 'prod' && innerWidth < 1000) verTab('lista'); } else if (x) x.c = num((x.c || 0) + n); else F.L.unshift({ id, c: n }); guardar(); pProd(); pLista(); if (aj) { const i = $(`#lgt-r [data-q="${id}"]`); if (i) i.focus(); } }
    const mal = (l) => { const p = pm.get(l.id), d = hay(p); return l.c == null || Number.isNaN(l.c) || (!aj && l.c <= 0) ? 'Poné la cantidad' : saca && d !== null && l.c > d ? `Solo hay ${fN(d)} ${uni(p)}` : ''; };
    function pLista() {
      $('#lgt-r').innerHTML = `<div class="lgt-tit"><h2>${F.L.length ? `${F.L.length} ${F.L.length === 1 ? 'producto' : 'productos'}` : 'Sin productos'}</h2>${F.L.length ? '<button class="btn ghost sm" id="lgt-lim">Vaciar</button>' : ''}</div>
        ${F.L.length ? `<div class="pv-l">${F.L.map((l) => { const p = pm.get(l.id), d = hay(p), e = mal(l), dif = aj && d !== null && l.c != null ? num(l.c - d) : null; return `<div class="pv-f lgt-li" data-li="${l.id}">${dib(p, 38)}<span class="pv-n"><b>${esc(p.nombre)}</b><small class="${e && l.c != null ? 'bad' : 'muted'}" data-m="${l.id}">${detalle(l)}</small></span>
            <span class="lgt-qt">${aj ? '' : `<button data-r="${l.id}" aria-label="Menos">−</button>`}<label><input data-q="${l.id}" inputmode="decimal" value="${l.c == null ? '' : String(l.c).replace('.', ',')}" placeholder="${aj ? 'Hay…' : '0'}" aria-label="Cantidad de ${esc(p.nombre)}"><i>${uni(p)}</i></label>${aj ? '' : `<button data-s="${l.id}" aria-label="Más">+</button>`}</span><button class="lgt-x" data-x="${l.id}" aria-label="Quitar ${esc(p.nombre)}">✕</button></div>`; }).join('')}</div>` : `<div class="card empty">Tocá los productos para agregarlos.</div>`}
        <div class="lgt-extra">${tipo === 'RECEPCION' ? `<button class="lgt-prov" id="lgt-pr">${VIC.svg('a_proveedores', 34)}<span><small>Proveedor</small><b>${F.prov ? esc((provs.find((p) => p.id === F.prov) || {}).nombre) : 'Elegir (si hay)'}</b></span><i>›</i></button><label>N° de remito o factura<input id="lgt-ref" maxlength="50" value="${esc(F.ref)}" placeholder="0001-00001234"></label>` : ''}
          ${tipo === 'CONSUMO' ? `<div><label>¿Por qué?</label><div class="lgt-mot">${MOTIVOS.map((m) => `<button data-mo="${m}" class="${F.ref === m ? 'on' : ''}">${m}</button>`).join('')}</div></div>` : ''}
          <label>Comentario<input id="lgt-obs" maxlength="500" value="${esc(F.obs)}" placeholder="Opcional"></label></div>
        <button class="btn lgt-ok" id="lgt-ok"></button>`;
      const R = $('#lgt-r');
      if ($('#lgt-lim')) $('#lgt-lim').onclick = () => { if (!confirm('¿Sacar todos los productos de la lista?')) return; F.L = []; guardar(); todo(); };
      const cambia = (id, c, pinta) => { linea(id).c = c; guardar(); if (pinta) pLista(); else { const m = $(`[data-m="${id}"]`, R), l = linea(id); m.innerHTML = detalle(l); m.className = mal(l) && l.c != null ? 'bad' : 'muted'; pBoton(); } pProd(); };
      $$('[data-s]', R).forEach((b) => (b.onclick = () => cambia(Number(b.dataset.s), num((linea(Number(b.dataset.s)).c || 0) + 1), true)));
      $$('[data-r]', R).forEach((b) => (b.onclick = () => { const id = Number(b.dataset.r), c = num((linea(id).c || 0) - 1); if (c <= 0) { F.L = F.L.filter((l) => l.id !== id); guardar(); todo(); } else cambia(id, c, true); }));
      $$('[data-x]', R).forEach((b) => (b.onclick = () => { F.L = F.L.filter((l) => l.id !== Number(b.dataset.x)); guardar(); todo(); }));
      $$('[data-q]', R).forEach((i) => { i.oninput = () => { const c = num(i.value); cambia(Number(i.dataset.q), i.value.trim() === '' || Number.isNaN(c) || c < 0 ? null : c); }; i.onfocus = () => i.select(); i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); }; });
      if ($('#lgt-ref')) $('#lgt-ref').oninput = (e) => { F.ref = e.target.value; guardar(); }; $('#lgt-obs').oninput = (e) => { F.obs = e.target.value; guardar(); };
      $$('[data-mo]', R).forEach((b) => (b.onclick = () => { F.ref = F.ref === b.dataset.mo ? '' : b.dataset.mo; guardar(); pLista(); }));
      if ($('#lgt-pr')) $('#lgt-pr').onclick = elegirProv; $('#lgt-ok').onclick = registrar; pBoton();
    }
    function detalle(l) { const p = pm.get(l.id), d = hay(p), e = mal(l); if (e) return aj && d !== null ? `El sistema dice ${fN(d)} ${uni(p)}. ¿Cuánto hay?` : esc(e); if (d === null) return esc(top(p)); if (aj) { const x = num(l.c - d); return x ? `Decía ${fN(d)}: <b>${x > 0 ? '+' : ''}${fN(x)} ${uni(p)}</b>` : 'Coincide, no cambia'; } return ped ? `Hay ${fN(d)} ${uni(p)}` : `Hay ${fN(d)} → quedan <b>${fN(tipo === 'RECEPCION' ? d + l.c : d - l.c)} ${uni(p)}</b>`; }
    const traba = () => (X.orig && !F.orig ? X.orig.replace(/[¿?]/g, '') : X.dest && !F.dest ? X.dest.replace(/[¿?]/g, '') : !F.L.length ? 'Agregá productos' : F.L.some(mal) ? 'Revisá las cantidades' : aj && F.L.every((l) => hay(pm.get(l.id)) === l.c) ? 'Coincide: nada para corregir' : '');
    function pBoton() {
      const t = traba(), n = F.L.length, b = $('#lgt-ok'); if (b) { b.disabled = !!t; b.textContent = t || `${X.btn} ${n} ${n === 1 ? 'producto' : 'productos'}`; }
      $('#lgt-ba').innerHTML = `<button class="eb-ver" id="lgt-bv"><small>${n ? 'En la lista' : 'Lista vacía'}</small><b>${n} ${n === 1 ? 'producto' : 'productos'}</b><i>${n ? 'Revisar y confirmar' : ''}</i></button>`; $('#lgt-bv').onclick = () => verTab('lista');
    }
    function elegirProv() {
      const m = C.modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><h2>¿De qué proveedor?</h2><input id="lp-q" type="search" placeholder="Buscar" autocomplete="off"><div class="pv-l lgt-pl" id="lp-l"></div>`); m.parentElement.classList.add('pv-hoja');
      const pt = () => { const w = nor($('#lp-q', m).value); $('#lp-l', m).innerHTML = `<button class="pv-f" data-v=""><span class="pv-n"><b>Sin proveedor</b><small class="muted">Devolución u otro ingreso</small></span></button>` + provs.filter((p) => !w || nor(`${p.nombre} ${p.rubro || ''}`).includes(w)).slice(0, 60).map((p) => `<button class="pv-f" data-v="${p.id}"><span class="pv-n"><b>${esc(p.nombre)}</b>${p.rubro ? `<small class="muted">${esc(p.rubro)}</small>` : ''}</span></button>`).join(''); $$('[data-v]', m).forEach((b) => (b.onclick = () => { F.prov = Number(b.dataset.v) || null; guardar(); C.closeModal(); pLista(); })); };
      $('#lp-q', m).oninput = pt; pt(); setTimeout(() => $('#lp-q', m) && $('#lp-q', m).focus(), 30);
    }
    async function registrar() {
      if (traba()) return; const b = $('#lgt-ok'); b.disabled = true; b.textContent = 'Guardando…';
      const items = F.L.map((l) => ({ producto_id: l.id, cantidad: l.c }));
      try {
        const r = ped ? await api('/api/pedidos', { method: 'POST', body: { origen_id: F.orig, destino_id: F.dest, observacion: F.obs, items } })
          : await api('/api/movimientos', { method: 'POST', body: { tipo, origen_id: X.orig ? F.orig : null, destino_id: X.dest ? F.dest : null, proveedor_id: F.prov, referencia: tipo === 'RECEPCION' ? (F.ref.trim() ? `Remito ${F.ref.trim()}` : '') : F.ref, observacion: F.obs, items } });
        LS.set(KB, null); const n = (id) => cortoA((S.todosAlmacenes.find((a) => a.id === id) || {}).nombre);
        main.innerHTML = `<div class="pv lgt"><div class="card lgt-fin">${VIC.svg('ok', 72)}<h1>${X.hecho}</h1><p>${items.length} ${items.length === 1 ? 'producto' : 'productos'}${X.orig && X.dest ? ` de ${esc(n(F.orig))} a ${esc(n(F.dest))}` : ` en ${esc(n(F.orig || F.dest))}`}</p><div class="form-actions"><button class="btn sec" id="lf-o">Cargar otro</button><a class="btn" href="${ped ? '#/pedidos' : '#/inicio?a=logistica'}">Listo</a></div>${!ped && puede('verMovimientos') ? `<button class="btn ghost" id="lf-v">Ver el movimiento #${r.id}</button>` : ''}</div></div>`;
        window.scrollTo(0, 0); $('#lf-o').onclick = () => { history.replaceState(null, '', `#/${X.r}${ped ? '?nuevo=1' : ''}`); mover(tipo)(main); }; if ($('#lf-v')) $('#lf-v').onclick = () => C.verMovimiento(r.id); C.actualizarPill();
      } catch (e) { C.toast(e.message, true); pBoton(); }
    }
    const todo = () => { pDonde(); pProd(); pLista(); };
    todo();
  };

  // =====================================================================
  // STOCK
  // =====================================================================
  async function stock(main) {
    const d = await api('/api/stock'), alms = d.almacenes.filter((a) => a.activo), h = hash();
    let alm = Number(h.get('alm')) || null, fil = h.get('f') || (h.get('bajo') ? 'bajo' : ''), cat = '', q = '';
    if (!alms.some((a) => a.id === alm)) alm = null;
    const cant = (p) => (alm ? p.stock[alm] || 0 : p.total), EST = { hay: ['Con stock', 'a_logistica', '#c3e3cd', (p) => cant(p) > 0], bajo: ['Para reponer', 'carrito', '#f8c9a0', (p) => bajo(p, alm)], cero: ['Sin stock', 'OTROS', '#e6ddcd', (p) => cant(p) <= 0], alerta: ['Con alerta', 'aviso', '#fbe0a0', (p) => cant(p) > 0 && C.tieneAlerta(p)] };
    const ver = Math.max(60, 0); let lim = ver;
    main.innerHTML = `<div class="pv lgt"><div class="pv-cab"><h1>Stock</h1><input id="st-q" class="pv-q" type="search" placeholder="Buscar producto o código" aria-label="Buscar" autocomplete="off">
        <details class="pm-mas"><summary class="pv-redondo" aria-label="Más opciones">⋯</summary><div><button id="st-x">Descargar Excel</button>${puede('ajustar') ? '<a href="#/ajuste">Corregir stock</a>' : ''}${puede('contar') || puede('ajustar') ? '<a href="#/conteo">Contar</a>' : ''}</div></details></div>
      <div id="st-a"></div><div class="sa-est lgt-est" id="st-e"></div><div class="lgt-cats" id="st-c"></div><div id="st-l"></div></div>`;
    const base = () => d.productos.filter((p) => p.activo || cant(p) > 0), ws = () => nor(q).split(/\s+/).filter(Boolean);
    const lista = () => base().filter((p) => (ws().length ? ws().every((w) => nor(`${p.nombre} ${p.codigo} ${p.codigo_barras || ''}`).includes(w)) : (!cat || top(p) === cat) && (!fil || EST[fil][3](p)))).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    function pintar() {
      $('#st-a').innerHTML = alms.length > 1 ? chipsAlm(alms, alm, 'data-alm', true) : ''; $$('#st-a [data-alm]').forEach((b) => (b.onclick = () => { alm = Number(b.dataset.alm) || null; lim = ver; pintar(); }));
      const bs = base(); $('#st-e').innerHTML = Object.entries(EST).map(([k, [t, i, c, f]]) => { const n = bs.filter(f).length; return `<button data-f="${k}" class="${fil === k ? 'on' : ''} ${n ? '' : 'cero'}" style="--c:${c}" aria-pressed="${fil === k}">${VIC.svg(i, 38)}<span><b>${n}</b><i>${t}</i></span></button>`; }).join('');
      $$('#st-e [data-f]').forEach((b) => (b.onclick = () => { fil = fil === b.dataset.f ? '' : b.dataset.f; lim = ver; pintar(); }));
      const cs = [...new Set(bs.map(top))].sort((a, b) => a.localeCompare(b, 'es')); if (cat && !cs.includes(cat)) cat = '';
      $('#st-c').innerHTML = q ? '' : [['', 'Todos los rubros'], ...cs.map((c) => [c, c])].map(([c, t]) => `<button data-c="${esc(c)}" class="${c === cat ? 'on' : ''}" style="--c:${c ? VIC.color(c) : '#e6ddcd'}">${VIC.svg(c ? VIC.cat(c) : 'a_logistica', 30)}<span>${esc(t)}</span></button>`).join('');
      $$('#st-c [data-c]').forEach((b) => (b.onclick = () => { const x = $('#st-c').scrollLeft; cat = b.dataset.c; lim = ver; pintar(); $('#st-c').scrollLeft = x; })); pLista();
    }
    function pLista() {
      const l = lista(); $('#st-l').innerHTML = l.length ? `<div class="pv-l">${l.slice(0, lim).map((p) => { const c = cant(p), b = bajo(p, alm), mn = alm && p.minimos[alm]; return `<button class="pv-f" data-p="${p.id}">${dib(p, 42)}<span class="pv-n"><b>${esc(p.nombre)}</b><small class="muted">${alm ? (mn ? `Mínimo ${fN(mn)}` : esc(top(p))) : alms.filter((a) => p.stock[a.id]).map((a) => `${esc(cortoA(a.nombre))} ${fN(p.stock[a.id])}`).join(' · ') || esc(top(p))}</small>${C.badgesAlerta(p)}</span><strong class="lgt-c ${b ? 'bajo' : c > 0 ? '' : 'cero'}">${fN(c)}<i>${uni(p)}</i></strong></button>`; }).join('')}</div>${l.length > lim ? `<button class="btn sec lgt-ver" id="st-m">Ver más (${l.length - lim})</button>` : ''}`
        : `<div class="card empty">${ws().length ? 'No encontré ese producto.' : fil === 'bajo' ? 'No hay nada para reponer. Los mínimos se ponen tocando cada producto.' : fil === 'hay' ? 'Todavía no hay stock cargado. Empezá con un conteo o ingresando mercadería.' : 'No hay productos con ese filtro.'}</div>`;
      $$('#st-l [data-p]').forEach((b) => (b.onclick = () => ficha(d.productos.find((p) => p.id === Number(b.dataset.p))))); if ($('#st-m')) $('#st-m').onclick = () => { lim += 100; pLista(); };
    }
    function ficha(p) {
      const ed = puede('minimos'), ac = ['RECEPCION', 'TRANSFERENCIA', 'CONSUMO', 'AJUSTE'].filter((k) => puede(TIPOS[k].per));
      const m = C.modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><div class="pv-fc" style="--c:${VIC.color(top(p))}"><div class="pv-fi">${dib(p, 66)}</div><div><h2>${esc(p.nombre)}</h2><small>${esc(p.categoria || '')}</small></div></div>${C.badgesAlerta(p)}${p.nota_alerta ? `<p class="pv-fd">${esc(p.nota_alerta)}</p>` : ''}
        <h3 class="pv-h">Cuánto hay</h3><div class="pv-l">${alms.map((a) => `<div class="pv-f lgt-fa">${logoA(a.nombre, 32)}<span class="pv-n"><b>${esc(cortoA(a.nombre))}</b></span>${ed ? `<label>mínimo<input data-mn="${a.id}" inputmode="numeric" value="${p.minimos[a.id] || ''}" placeholder="—"></label>` : p.minimos[a.id] ? `<small class="muted">mínimo ${fN(p.minimos[a.id])}</small>` : ''}<strong class="lgt-c ${bajo(p, a.id) ? 'bajo' : p.stock[a.id] ? '' : 'cero'}">${fN(p.stock[a.id])}<i>${uni(p)}</i></strong></div>`).join('')}</div>
        ${ed ? '<button class="btn sec lgt-gm" id="fi-m" hidden>Guardar mínimos</button>' : ''}
        ${ac.length ? `<div class="lgt-ac4">${ac.map((k) => `<a href="#/${TIPOS[k].r}?p=${p.id}${alm ? `&alm=${alm}` : ''}" style="--c:${TIPOS[k].col}">${VIC.svg(TIPOS[k].ico, 34)}<b>${{ RECEPCION: 'Ingresar', TRANSFERENCIA: 'Pasar', CONSUMO: 'Consumir', AJUSTE: 'Corregir' }[k]}</b></a>`).join('')}</div>` : ''}
        ${puede('verMovimientos') ? '<h3 class="pv-h">Últimos movimientos</h3><div id="fi-mv"><p class="muted">Cargando…</p></div>' : ''}`); m.parentElement.classList.add('pv-hoja');
      $$('[data-mn]', m).forEach((i) => (i.oninput = () => { $('#fi-m', m).hidden = false; }));
      if ($('#fi-m', m)) $('#fi-m', m).onclick = async () => { const minimos = Object.fromEntries($$('[data-mn]', m).map((i) => [i.dataset.mn, Math.max(0, parseInt(i.value, 10) || 0)])); try { await api(`/api/productos/${p.id}/minimos`, { method: 'PUT', body: { minimos } }); p.minimos = Object.fromEntries(Object.entries(minimos).filter(([, v]) => v > 0)); C.closeModal(); C.toast('Mínimos guardados'); pintar(); } catch (e) { C.toast(e.message, true); } };
      if ($('#fi-mv', m)) api(`/api/movimientos?producto_id=${p.id}`).then((l) => { if (!$('#fi-mv')) return; $('#fi-mv').innerHTML = l.length ? `<div class="pv-l">${l.slice(0, 5).map(filaMov).join('')}</div>` : '<p class="muted">Todavía no tuvo movimientos.</p>'; $$('#fi-mv [data-mv]').forEach((b) => (b.onclick = () => C.verMovimiento(b.dataset.mv))); }).catch(() => {});
    }
    $('#st-q').oninput = (e) => { q = e.target.value.trim(); lim = ver; pintar(); };
    $('#st-x').onclick = () => { const cols = alm ? alms.filter((a) => a.id === alm) : alms, l = lista(); C.descargarExcel(`Stock ${C.hoyISO()}.xlsx`, [{ nombre: 'Stock', totales: true, formatos: Object.fromEntries(Array.from({ length: cols.length + 1 }, (_, i) => [4 + i, 'num'])), filas: [['Codigo', 'Producto', 'Categoria', 'Unidad', ...cols.map((a) => a.nombre), 'Total'], ...l.map((p) => [p.codigo, p.nombre, p.categoria || '', p.unidad, ...cols.map((a) => Number(p.stock[a.id]) || 0), cols.reduce((t, a) => t + (Number(p.stock[a.id]) || 0), 0)])] }]); };
    pintar();
  }

  // =====================================================================
  // MOVIMIENTOS
  // =====================================================================
  const MV = { RECEPCION: ['Ingreso', 'OTROS', '#c3e3cd'], TRANSFERENCIA: ['Pase', 'flechas', '#bfdcee'], CONSUMO: ['Consumo o merma', 'plato', '#f8c9a0'], AJUSTE: ['Corrección', 'medida', '#d9cdf0'], PRODUCCION: ['Producción', 'olla', '#fbe0a0'] };
  const dondeMov = (m) => (m.origen && m.destino && m.origen !== m.destino ? `${cortoA(m.origen)} → ${cortoA(m.destino)}` : cortoA(m.destino || m.origen || ''));
  const filaMov = (m) => { const x = MV[m.tipo] || [m.tipo, 'OTROS'], f = new Date(m.fecha); return `<button class="pv-f" data-mv="${m.id}">${VIC.svg(x[1], 40)}<span class="pv-n"><b>${x[0]}${m.proveedor ? ` · ${esc(m.proveedor)}` : ''}</b><small class="muted">${esc([dondeMov(m), m.referencia, String(m.usuario || '').split(' ')[0]].filter(Boolean).join(' · '))}</small></span><span class="lgt-md"><b>${m.items} ${m.items === 1 ? 'producto' : 'productos'}</b><small>${f.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })} ${f.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</small></span></button>`; };
  async function movimientos(main) {
    let tipo = '', alm = null, desde = '', hasta = '', rows = [];
    main.innerHTML = `<div class="pv lgt"><div class="pv-cab"><h1>Movimientos</h1><details class="pm-mas"><summary class="pv-redondo" aria-label="Más opciones">⋯</summary><div><button id="mv-x">Descargar Excel</button></div></details></div>
      <div id="mv-a"></div><div class="lgt-cats" id="mv-t"></div><div class="lgt-fe"><label>Desde<input type="date" id="mv-d"></label><label>Hasta<input type="date" id="mv-h"></label></div><div id="mv-l"></div></div>`;
    const filtros = () => {
      $('#mv-a').innerHTML = S.almacenes.length > 1 ? chipsAlm(S.almacenes, alm, 'data-alm', true) : ''; $$('#mv-a [data-alm]').forEach((b) => (b.onclick = () => { alm = Number(b.dataset.alm) || null; cargar(); }));
      $('#mv-t').innerHTML = [['', ['Todos', 'a_logistica', '#e6ddcd']], ...Object.entries(MV)].map(([k, [t, i, c]]) => `<button data-t="${k}" class="${k === tipo ? 'on' : ''}" style="--c:${c}">${VIC.svg(i, 30)}<span>${t}</span></button>`).join(''); $$('#mv-t [data-t]').forEach((b) => (b.onclick = () => { tipo = b.dataset.t; cargar(); }));
    };
    async function cargar() {
      filtros(); const qs = new URLSearchParams(Object.entries({ tipo, almacen_id: alm || '', desde, hasta }).filter(([, v]) => v)); rows = await api('/api/movimientos?' + qs).catch((e) => { C.toast(e.message, true); return []; }); if (!$('#mv-l')) return;
      const dias = new Map(); rows.forEach((m) => { const k = new Date(m.fecha).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }); if (!dias.has(k)) dias.set(k, []); dias.get(k).push(m); });
      $('#mv-l').innerHTML = rows.length ? [...dias].map(([k, l]) => `<h3 class="pv-h">${k.charAt(0).toUpperCase() + k.slice(1)} <i>${l.length}</i></h3><div class="pv-l">${l.map(filaMov).join('')}</div>`).join('') + (rows.length >= 500 ? '<p class="muted lgt-nota">Se muestran los 500 más nuevos: elegí fechas para ver más atrás.</p>' : '') : `<div class="card empty">${tipo || alm || desde || hasta ? 'No hay movimientos con ese filtro.' : 'Todavía no hay movimientos. Van a aparecer cuando ingreses, pases o corrijas mercadería.'}</div>`;
      $$('#mv-l [data-mv]').forEach((b) => (b.onclick = () => C.verMovimiento(b.dataset.mv)));
    }
    $('#mv-d').onchange = (e) => { desde = e.target.value; cargar(); }; $('#mv-h').onchange = (e) => { hasta = e.target.value; cargar(); };
    $('#mv-x').onclick = () => C.descargarExcel(`Movimientos ${C.hoyISO()}.xlsx`, [{ nombre: 'Movimientos', formatos: { 7: 'entero', 8: 'num' }, filas: [['Id', 'Fecha', 'Tipo', 'Desde', 'Hacia', 'Proveedor', 'Referencia', 'Items', 'Unidades', 'Usuario', 'Observacion'], ...rows.map((m) => [m.id, C.fmtFecha(m.fecha), (MV[m.tipo] || [m.tipo])[0], m.origen || '', m.destino || '', m.proveedor || '', m.referencia || '', Number(m.items) || 0, Number(m.unidades) || 0, m.usuario, m.observacion || ''])] }]);
    await cargar();
  }

  // =====================================================================
  // NOTAS DE PEDIDO
  // =====================================================================
  async function pedidos(main) {
    if (hash().get('nuevo') && puede('crearPedido')) return mover('PEDIDO')(main);
    let est = 'PENDIENTE'; const EST = { PENDIENTE: ['Sin atender', 'sobre', '#fbe0a0'], COMPLETADO: ['Entregados', 'ok', '#c3e3cd'], RECHAZADO: ['Rechazados', 'aviso', '#f8cfd6'], CANCELADO: ['Cancelados', 'tacho', '#e6ddcd'] };
    main.innerHTML = `<div class="pv lgt"><div class="pv-cab"><h1>Notas de pedido</h1>${puede('crearPedido') ? '<a class="btn pv-new" href="#/pedidos?nuevo=1">+ Nuevo</a>' : ''}</div><div class="lgt-cats" id="pe-e"></div><div id="pe-l"></div></div>`;
    async function cargar() {
      const todos = await api('/api/pedidos'); if (!$('#pe-e')) return;
      $('#pe-e').innerHTML = Object.entries(EST).map(([k, [t, i, c]]) => `<button data-e="${k}" class="${k === est ? 'on' : ''}" style="--c:${c}">${VIC.svg(i, 30)}<span>${t} ${todos.filter((p) => p.estado === k).length}</span></button>`).join(''); $$('#pe-e [data-e]').forEach((b) => (b.onclick = () => { est = b.dataset.e; cargar(); }));
      const l = todos.filter((p) => p.estado === est), at = puede('atenderPedido');
      $('#pe-l').innerHTML = l.length ? `<div class="lgt-ped">${l.map((p) => `<article class="card"><header><b>${esc(cortoA(p.origen))} → ${esc(cortoA(p.destino))}</b><small class="muted">Pedido ${p.id} · ${esc(p.solicitante)} · ${C.fmtFecha(p.creado_en)}</small></header>
          <ul>${p.items.map((i) => { const f = est === 'PENDIENTE' && at && i.disponible_origen < i.cantidad; return `<li><b>${fN(est === 'COMPLETADO' ? i.cantidad_entregada : i.cantidad)}</b><span>${esc(i.nombre)}${f ? `<small class="bad">Hay ${fN(i.disponible_origen)}</small>` : est === 'COMPLETADO' && i.cantidad_entregada !== i.cantidad ? `<small class="muted">Pidieron ${fN(i.cantidad)}</small>` : ''}</span></li>`; }).join('')}</ul>
          ${p.observacion ? `<p class="obs">${esc(p.observacion)}</p>` : ''}${p.motivo_rechazo ? `<p class="obs">Motivo: ${esc(p.motivo_rechazo)}</p>` : ''}${p.atendido_por ? `<p class="muted">Lo atendió ${esc(p.atendido_por)}</p>` : ''}
          ${est === 'PENDIENTE' ? `<div class="form-actions">${p.solicitante_id === S.user.id || S.user.rol === 'ADMIN' ? `<button class="btn ghost" data-ca="${p.id}">Cancelar</button>` : ''}${at ? `<button class="btn sec" data-re="${p.id}">Rechazar</button><button class="btn" data-at="${p.id}">Entregar</button>` : ''}</div>` : ''}</article>`).join('')}</div>` : `<div class="card empty">${est === 'PENDIENTE' ? 'No hay pedidos esperando.' : 'No hay pedidos en este estado.'}</div>`;
      $$('[data-at]', main).forEach((b) => (b.onclick = () => C.atenderPedido(l.find((x) => x.id === Number(b.dataset.at)), cargar))); $$('[data-re]', main).forEach((b) => (b.onclick = () => C.rechazarPedido(b.dataset.re, cargar)));
      $$('[data-ca]', main).forEach((b) => (b.onclick = async () => { if (!confirm('¿Cancelar esta nota de pedido?')) return; try { await api(`/api/pedidos/${b.dataset.ca}/cancelar`, { method: 'POST' }); C.toast('Pedido cancelado'); cargar(); C.actualizarPill(); } catch (e) { C.toast(e.message, true); } }));
    }
    await cargar();
  }

  // =====================================================================
  // CONTAR EL STOCK: conteos en curso, historial y conteo nuevo
  // =====================================================================
  async function conteos(main) {
    const lista = await api('/api/conteos'), curso = lista.filter((c) => c.estado === 'EN_CURSO'), hist = lista.filter((c) => c.estado !== 'EN_CURSO');
    const rub = (c) => c.categoria || 'Todos los rubros', dc = (k) => { const [a, b] = k.split(' / '); return (b && VIC.sub(b, a)) || VIC.cat(a); }, col = (k) => VIC.color(k.split(' / ')[0]), ico = (c, t) => VIC.svg(c.categoria ? dc(c.categoria) : 'lista', t), pct = (c) => (c.total ? Math.min(100, Math.round((c.contados / c.total) * 100)) : 0);
    main.innerHTML = `<div class="pv lgt"><div class="pv-cab"><h1>Contar el stock</h1>${puede('contar') ? '<button class="btn pv-new" id="cn-new">+ Nuevo</button>' : ''}</div>
      ${curso.length ? `<h3 class="pv-h">En curso</h3><div class="cn-g">${curso.map((c) => `<a href="#/conteo?id=${c.id}" style="--c:${c.categoria ? col(c.categoria) : '#fbe0a0'}">${ico(c, 56)}<b>${esc(rub(c))}</b><small>${esc(cortoA(c.almacen))} · empezó ${esc(c.creado_por)}</small><i class="cn-b"><i style="width:${pct(c)}%"></i></i><span><b>${c.contados}</b> de ${c.total} contados${c.personas > 1 ? ` · ${c.personas} personas` : ''}</span></a>`).join('')}</div>`
        : `<div class="card lgt-fin">${VIC.svg('lista', 72)}<h2>No hay conteos en curso</h2><p class="muted">Elegís el almacén y el rubro, y cargás lo que ves. Pueden contar varias personas a la vez.</p>${puede('contar') ? '<button class="btn" id="cn-new2">Empezar un conteo</button>' : ''}</div>`}
      ${hist.length ? `<h3 class="pv-h">Terminados</h3><div class="pv-l">${hist.map((c) => `<div class="pv-f"><a class="cn-h" href="#/conteo?id=${c.id}">${ico(c, 42)}<span class="pv-n"><b>${esc(rub(c))}</b><small class="muted">${esc(cortoA(c.almacen))} · ${c.contados} contados · ${c.cerrado_en ? C.fmtFecha(c.cerrado_en) : ''}${c.cerrado_por ? ' · ' + esc(c.cerrado_por) : ''}</small></span></a><span class="badge ${c.estado === 'APLICADO' ? 'b-COMPLETADO' : ''}">${c.estado === 'APLICADO' ? 'Aplicado' : 'Anulado'}</span>${S.user.rol === 'ADMIN' ? `<button class="lgt-bo" data-el="${c.id}" aria-label="Eliminar el conteo de ${esc(rub(c))}">✕</button>` : ''}</div>`).join('')}</div>` : ''}</div>`;
    $$('[data-el]').forEach((b) => (b.onclick = () => { const c = lista.find((x) => x.id === Number(b.dataset.el)); C.modalEliminar({ titulo: `el conteo #${c.id}`, que: 'conteo', aplicado: c.estado === 'APLICADO' && !!c.movimiento_id, url: '/api/conteos/' + c.id, alTerminar: () => C.recargar(), detalle: `${esc(rub(c))} · ${esc(c.almacen)} · ${c.contados} contados.` }); }));
    const nuevo = async () => {
      const prods = (await api('/api/productos')).filter((p) => p.gestion_stock !== false && p.activo !== false), n = {}; prods.forEach((p) => { if (p.categoria) n[p.categoria] = (n[p.categoria] || 0) + 1; });
      const cats = Object.keys(n).sort((a, b) => a.localeCompare(b, 'es')), alms = activos(); let alm = alms.length === 1 ? alms[0].id : (alms.find((a) => a.id === Number(LS.get('lg_alm'))) || {}).id || null, cat = null;
      const m = C.modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><h2>Nuevo conteo</h2><div id="cn-f"></div>
        ${puede('ajustar') ? '<label class="check mt"><input type="checkbox" id="cn-ci" checked> Quien cuenta no ve lo que dice el sistema (recomendado)</label>' : ''}
        <div class="f mt"><label for="cn-ob">Comentario</label><input id="cn-ob" maxlength="500" placeholder="Opcional"></div><p class="muted">Contá con el local cerrado o sin movimientos: al cerrar el conteo, el stock pasa a ser lo contado.</p><button class="btn lgt-ok" id="cn-ok" disabled>Empezar</button>`); m.parentElement.classList.add('pv-hoja');
      const pintar = () => {
        const ab = curso.filter((c) => c.almacen_id === alm), oc = new Set(ab.map((c) => c.categoria || '')), todos = oc.has(''); if (cat !== null && (oc.has(cat) || todos || (cat === '' && ab.length))) cat = null;
        const y = $('.cn-r', m) ? $('.cn-r', m).scrollTop : 0;
        $('#cn-f', m).innerHTML = `<h3 class="pv-h">¿En qué almacén?</h3>${chipsAlm(alms, alm, 'data-ca')}<h3 class="pv-h">¿Qué vas a contar?</h3>${alm ? `<div class="cn-r">${[['', 'Todos los rubros', prods.length], ...cats.map((c) => [c, c, n[c]])].map(([k, t, q]) => { const no = todos || oc.has(k) || (k === '' && ab.length); return `<button data-cr="${esc(k)}" ${no ? 'disabled' : ''} class="${cat === k ? 'on' : ''}" style="--c:${k ? col(k) : '#fbe0a0'}">${VIC.svg(k ? dc(k) : 'lista', 34)}<span><b>${esc(t.replace(' / ', ' · '))}</b><small>${oc.has(k) ? 'Ya se está contando' : no ? 'Hay otro conteo abierto' : `${q} ${q === 1 ? 'producto' : 'productos'}`}</small></span></button>`; }).join('')}</div>` : '<p class="muted">Elegí primero el almacén.</p>'}`;
        if ($('.cn-r', m)) $('.cn-r', m).scrollTop = y;
        $$('[data-ca]', m).forEach((b) => (b.onclick = () => { alm = Number(b.dataset.ca); pintar(); })); $$('[data-cr]', m).forEach((b) => (b.onclick = () => { cat = b.dataset.cr; pintar(); }));
        $('#cn-ok', m).disabled = !alm || cat === null; $('#cn-ok', m).textContent = cat === null ? 'Elegí qué vas a contar' : 'Empezar';
      }; pintar();
      $('#cn-ok', m).onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { const r = await api('/api/conteos', { method: 'POST', body: { almacen_id: alm, categoria: cat, ciego: $('#cn-ci', m) ? $('#cn-ci', m).checked : true, observacion: $('#cn-ob', m).value } }); LS.set('lg_alm', alm); C.closeModal(); location.hash = '#/conteo?id=' + r.id; } catch (err) { C.toast(err.message, true); b.disabled = false; } };
    };
    ['#cn-new', '#cn-new2'].forEach((x) => { if ($(x)) $(x).onclick = nuevo; });
  }

  // =====================================================================
  // ALMACENES
  // =====================================================================
  async function almacenes(main) {
    const [alms, dash, sucs] = await Promise.all([api('/api/almacenes'), api('/api/dashboard'), C.sucursalesLista()]), info = new Map((dash.almacenes || []).map((a) => [a.id, a]));
    main.innerHTML = `<div class="pv lgt"><div class="pv-cab"><h1>Almacenes</h1><button class="btn pv-new" id="al-new">+ Nuevo</button></div><div class="cn-g">${alms.map((a) => { const n = Number((info.get(a.id) || {}).productos || 0), su = sucs.find((x) => x.id === a.sucursal_id);
      return `<article style="--c:${/galp/i.test(a.nombre) ? '#bfdcee' : /bar/i.test(a.nombre) ? '#f8c9a0' : '#c3e3cd'}" class="${a.activo ? '' : 'inactive'}">${logoA(a.nombre, 56)}<b>${esc(cortoA(a.nombre))}</b><small>${su ? `Solo ${esc(cortoA(su.nombre))}` : 'Lo comparten las dos sucursales'}${a.activo ? '' : ' · inactivo'}</small><span>${n ? `<b>${fN(n)}</b> ${n === 1 ? 'producto' : 'productos'} con stock` : 'Sin stock cargado'}</span><div class="cn-ab"><a class="btn sec sm" href="#/stock?alm=${a.id}">Ver stock</a><button class="btn sec sm" data-ed="${a.id}">Editar</button></div></article>`; }).join('')}</div></div>`;
    const editar = (a) => {
      const m = C.modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><h2>${a ? 'Editar almacén' : 'Nuevo almacén'}</h2><form id="f-al"><div class="f"><label>Nombre</label><input name="nombre" value="${esc(a ? a.nombre : '')}" required maxlength="80"></div>
        ${sucs.length ? `<div class="f mt"><label>¿Quién lo usa?</label><select name="sucursal_id"><option value="">Todas las sucursales</option>${sucs.map((s) => `<option value="${s.id}" ${a && a.sucursal_id === s.id ? 'selected' : ''}>Solo ${esc(s.nombre)}</option>`).join('')}</select></div>` : ''}
        ${a ? `<label class="check mt"><input type="checkbox" name="activo" ${a.activo ? 'checked' : ''}> Activo</label>` : ''}<button class="btn lgt-ok mt">Guardar</button></form>`); m.parentElement.classList.add('pv-hoja');
      $('#f-al', m).addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target; try { await api(a ? '/api/almacenes/' + a.id : '/api/almacenes', { method: a ? 'PUT' : 'POST', body: { nombre: f.nombre.value, activo: a ? f.activo.checked : true, ...(f.sucursal_id ? { sucursal_id: f.sucursal_id.value || null } : {}) } }); await C.cargarAlmacenes(); C.closeModal(); C.toast('Almacén guardado'); C.recargar(); } catch (err) { C.toast(err.message, true); } });
    };
    $('#al-new').onclick = () => editar(null); $$('[data-ed]').forEach((b) => (b.onclick = () => editar(alms.find((a) => a.id === Number(b.dataset.ed)))));
  }

  window.LOGISTICA = { init, portada, vistas: { conteos, almacenes, stock, movimientos, pedidos, recepcion: mover('RECEPCION'), transferencia: mover('TRANSFERENCIA'), consumo: mover('CONSUMO'), ajuste: mover('AJUSTE') } };
})();
