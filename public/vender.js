// Vinilo Ventas: app de venta y atención al cliente (celular y terminal).
// Usa la misma base y las mismas reglas que el punto de venta de la app de gestión (rutas /api/pos/*, /api/reservas, /api/coins).
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pesos = (v) => '$' + Math.round(Number(v) || 0).toLocaleString('es-AR');
  const pesos2 = (v) => '$' + (Number(v) || 0).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const hhmm = (t) => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const minutos = (t) => Math.max(0, Math.round((Date.now() - new Date(t)) / 60000));
  const hoyAR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const S = { token: localStorage.getItem('vinilo_token'), me: null, ini: null, suc: Number(localStorage.getItem('vender_suc')) || null, vista: localStorage.getItem('vender_vista') || 'mesas', venta: null, cat: {}, ver: 0, cola: Promise.resolve(), ocupado: 0 };
  const puede = (p) => S.me && (S.me.user.rol === 'ADMIN' || S.me.permisos.includes(p));

  async function api(path, { method = 'GET', body } = {}) {
    const r = await fetch(path, { method, headers: { 'content-type': 'application/json', ...(S.token ? { authorization: `Bearer ${S.token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !path.endsWith('/login')) { salir(); throw new Error('Tu sesión venció: ingresá de nuevo'); }
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return j;
  }
  let tt; function toast(t, mal) { const e = $('#toast'); e.textContent = t; e.className = mal ? 'mal' : ''; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => (e.hidden = true), mal ? 4500 : 2400); }
  function modal(html) { const m = $('#modal'); m.innerHTML = `<div>${html}</div>`; m.hidden = false; m.onclick = (e) => { if (e.target === m) cerrar(); }; $$('[data-cerrar]', m).forEach((b) => (b.onclick = cerrar)); return m.firstElementChild; }
  function cerrar() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; }
  const vibrar = () => { try { navigator.vibrate && navigator.vibrate(12); } catch (_) { /* nada */ } };

  // ---------------- Ingreso ----------------
  function salir() { localStorage.removeItem('vinilo_token'); S.token = null; S.me = null; pantallaLogin(); }
  function pantallaLogin(msg) {
    $('#app').innerHTML = `<form class="login" id="lf"><img src="/gato.png" alt=""><h1>Vinilo · Ventas</h1>
      <input id="lu" autocomplete="username" placeholder="Usuario" autocapitalize="none"><input id="lp" type="password" autocomplete="current-password" placeholder="Contraseña">
      ${msg ? `<div class="err">${esc(msg)}</div>` : ''}<button class="b oro ancho" type="submit">Ingresar</button>
      <p class="muted" style="text-align:center;font-size:13px">El mismo usuario que la app de Vinilo.</p></form>`;
    $('#lf').onsubmit = async (e) => {
      e.preventDefault();
      try { const r = await api('/api/login', { method: 'POST', body: { username: $('#lu').value.trim(), password: $('#lp').value } }); S.token = r.token; localStorage.setItem('vinilo_token', r.token); iniciar(); }
      catch (x) { pantallaLogin(x.message); }
    };
    setTimeout(() => $('#lu') && $('#lu').focus(), 50);
  }

  async function iniciar() {
    if (!S.token) return pantallaLogin();
    try { S.me = await api('/api/me'); } catch (e) { return pantallaLogin(); }
    try { S.ini = await api('/api/pos/inicio'); } catch (e) { $('#app').innerHTML = `<div class="login"><img src="/gato.png" alt=""><h1>Sin acceso a ventas</h1><p class="muted" style="text-align:center">${esc(e.message)}. Pedile a un administrador que le dé a tu rol los permisos del punto de venta.</p><button class="b ancho" id="sx">Salir</button></div>`; $('#sx').onclick = salir; return; }
    if (!S.ini.sucursales.some((s) => s.id === S.suc)) S.suc = (S.ini.sucursales[0] || {}).id;
    if (!S.suc) { $('#app').innerHTML = '<div class="vacio">No tenés ningún local asignado.</div>'; return; }
    armar();
    if (window.AVISO_LISTO) window.AVISO_LISTO.iniciar({ api, toast, activo: () => !!(S.token && S.me && S.ini && puede('posVender')), abrir: (x) => { cerrar(); if (S.ini.sucursales.some((s) => s.id === x.sucursal_id)) S.suc = x.sucursal_id; abrirVenta(x.venta_id).catch((e) => toast(e.message, true)); } });
  }

  const TABS = [
    ['mesas', '🪑', 'Mesas', () => puede('posVender') || puede('posCobrar')],
    ['mostrador', '🧾', 'Mostrador', () => puede('posVender') || puede('posCobrar')],
    ['delivery', '🛵', 'Delivery', () => puede('posVender') || puede('posCobrar')],
    ['reservas', '📅', 'Reservas', () => puede('reservas')],
    ['caja', '💵', 'Caja', () => puede('posCaja') || puede('posCobrar')],
  ];
  function armar() {
    const tabs = TABS.filter((t) => t[3]());
    if (!tabs.some((t) => t[0] === S.vista)) S.vista = tabs[0][0];
    $('#app').innerHTML = `<header class="top"><img src="/gato.png" alt="">
        ${S.ini.sucursales.length > 1 ? `<select id="suc">${S.ini.sucursales.map((s) => `<option value="${s.id}" ${s.id === S.suc ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select>` : `<b>${esc(S.ini.sucursales[0].nombre)}</b>`}
        <div class="yo"><b>${esc(S.me.user.nombre)}</b><button id="out" class="muted" style="font-size:12px">Salir</button></div></header>
      <nav class="tabs">${tabs.map(([k, ic, t]) => `<button data-tab="${k}" class="${S.vista === k ? 'on' : ''}"><span>${ic}</span>${t}${k === 'delivery' ? '<i id="b-onl" hidden></i>' : ''}</button>`).join('')}</nav>
      <main id="main"></main>`;
    if ($('#suc')) $('#suc').onchange = (e) => { S.suc = Number(e.target.value); localStorage.setItem('vender_suc', S.suc); S.venta = null; ir(S.vista); };
    $('#out').onclick = () => { if (confirm('¿Cerrar la sesión en este equipo?')) salir(); };
    $$('[data-tab]').forEach((b) => (b.onclick = () => { S.venta = null; ir(b.dataset.tab); }));
    ir(S.vista);
  }
  function ir(v) {
    S.vista = v; localStorage.setItem('vender_vista', v);
    $$('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === v));
    if (S.venta) return pantallaVenta();
    ({ mesas: pantallaMesas, mostrador: pantallaMostrador, delivery: pantallaDelivery, reservas: pantallaReservas, caja: pantallaCaja })[v]();
  }
  const cfg = () => S.ini.config[S.suc] || {};
  const medios = () => S.ini.medios.filter((m) => (m.activo_suc && S.suc in m.activo_suc ? m.activo_suc[S.suc] : m.activo));

  // Refresco: cuando cambia algo en el local (otra terminal, cocina, pedidos online) se vuelve a dibujar
  setInterval(async () => {
    if (!S.token || !S.ini || document.hidden || S.ocupado || !$('#main') || !$('#modal').hidden) return;
    try { const r = await api(`/api/pos/version?suc=${S.suc}`); if (r.v !== S.ver) { S.ver = r.v; if (S.venta) await recargarVenta(); else if (['mesas', 'mostrador', 'delivery', 'caja'].includes(S.vista)) ir(S.vista); } } catch (_) { /* reintenta */ }
  }, 4000);

  // ---------------- Sin caja abierta no se vende ----------------
  const avisoCaja = (ok) => (ok ? '' : `<div class="sincaja"><span><b>La caja está cerrada</b><br>No se puede vender hasta que se abra.</span>${puede('posCaja') ? '<button class="b oro" data-abrircaja>Abrir caja</button>' : ''}</div>`);
  const enlazarAviso = (luego) => $$('[data-abrircaja]').forEach((b) => (b.onclick = async () => { if (await conCaja()) luego(); }));
  async function conCaja() {
    let d; try { d = await api(`/api/pos/caja-estado?suc=${S.suc}`); } catch (e) { toast(e.message, true); return false; }
    if (d.abierta) return true;
    const abre = puede('posCaja') && d.cajas.length;
    return new Promise((res) => {
      const md = modal(`<h3>La caja está cerrada</h3>${abre ? `<p class="muted">Para vender, primero abrila con el efectivo que hay para dar cambio.</p>${d.cajas.length > 1 ? `<div class="campo"><label>Caja</label><select id="cc">${d.cajas.map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select></div>` : ''}
        <div class="campo"><label>Fondo de cambio</label><input id="cf" type="number" inputmode="decimal" placeholder="0"></div>` : `<p class="muted">${d.cajas.length ? 'Pedile a un encargado que la abra. Hasta entonces no se puede vender.' : 'Este local no tiene ninguna caja creada: avisale a un administrador.'}</p>`}
        <div class="botones"><button class="b" id="cno">${abre ? 'Cancelar' : 'Entendido'}</button>${abre ? '<button class="b oro" id="csi">Abrir caja y seguir</button>' : ''}</div>`);
      $('#cno', md).onclick = () => { cerrar(); res(false); }; const m = $('#modal'); m.onclick = (e) => { if (e.target === m) { cerrar(); res(false); } };
      if (abre) $('#csi', md).onclick = async () => { const b = $('#csi', md); b.disabled = true; try { await api(`/api/pos/cajas/${d.cajas.length > 1 ? $('#cc', md).value : d.cajas[0].id}/abrir`, { method: 'POST', body: { fondo: Number($('#cf', md).value) || 0 } }); cerrar(); toast('Caja abierta'); res(true); } catch (e) { toast(e.message, true); b.disabled = false; } };
    });
  }

  // ---------------- Mesas ----------------
  async function pantallaMesas() {
    const main = $('#main'); if (!main.innerHTML) main.innerHTML = '<div class="vacio">Cargando…</div>';
    const [R, res] = await Promise.all([api(`/api/pos/salon?suc=${S.suc}`), puede('reservas') ? api(`/api/reservas?suc=${S.suc}&fecha=${hoyAR()}`).catch(() => null) : null]);
    S.ver = R.v; marcaOnline(R.online_nuevos);
    if (!R.mesas.length) { main.innerHTML = '<div class="vacio">Este local no tiene mesas cargadas. Se arman en la app de gestión → Configuración del punto de venta.</div>'; return; }
    const venta = (m) => R.ventas.find((v) => v.mesa_id === m.id && ['ABIERTA', 'CUENTA'].includes(v.estado));
    const reserva = (m) => res && res.reservas.find((r) => r.mesa_id === m.id && ['PENDIENTE', 'CONFIRMADA'].includes(r.estado));
    const sectores = [...new Set(R.mesas.map((m) => m.sector))];
    const ocup = R.mesas.filter(venta).length;
    main.innerHTML = `${avisoCaja(R.caja_abierta)}<div class="fila" style="justify-content:space-between"><h2>Mesas <span class="muted" style="font-size:15px">${ocup} de ${R.mesas.length} ocupadas</span></h2></div>
      <div class="leyenda"><span><i style="background:var(--panel);border:2px solid var(--linea)"></i>Libre</span><span><i style="background:#fbe0a0;border:2px solid var(--oro2)"></i>Ocupada</span><span><i style="background:#d9cdf0;border:2px solid var(--rojo)"></i>Pidió la cuenta</span><span>🔔 Listo en cocina</span><span><i style="border:2px dashed var(--azul)"></i>Reservada</span></div>
      ${sectores.map((sec) => `<div class="sector"><h3>${esc(sec)}</h3><div class="mesas">${R.mesas.filter((m) => m.sector === sec).map((m) => { const v = venta(m), rv = !v && reserva(m);
        return `<button class="mesa ${v ? (v.estado === 'CUENTA' ? 'cuenta' : 'ocupada') : ''} ${v && v.listos ? 'listo' : ''} ${rv ? 'reservada' : ''}" data-m="${m.id}">
          <b>${esc(m.nombre)}</b>${v ? `<small>${esc(v.mozo || '')} · ${v.comensales || '?'} pers · ${minutos(v.abierta_en)}′</small><span class="tot">${pesos(v.total)}</span>` : rv ? `<small>📅 ${esc(rv.nombre)}<br>${String(rv.hora).slice(0, 5)} · ${rv.personas} pers</small>` : `<small>${m.capacidad} lugares</small>`}</button>`; }).join('')}</div></div>`).join('')}`;
    enlazarAviso(pantallaMesas);
    $$('[data-m]').forEach((b) => (b.onclick = async () => {
      const m = R.mesas.find((x) => x.id === Number(b.dataset.m)), v = venta(m);
      if (v) return abrirVenta(v.id);
      if (!puede('posVender')) return toast('No tenés permiso para abrir mesas', true);
      if (!(await conCaja())) return;
      const rv = reserva(m);
      const md = modal(`<h3>Abrir ${esc(m.nombre)}</h3>${rv ? `<p class="muted">Reservada: ${esc(rv.nombre)} · ${String(rv.hora).slice(0, 5)} · ${rv.personas} personas</p>` : ''}<p class="muted">¿Cuántas personas?</p>
        <div class="numeros">${[1, 2, 3, 4, 5, 6, 7, 8, 10, 12].map((k) => `<button data-c="${k}" class="${k === (rv ? rv.personas : 2) ? 'on' : ''}">${k}</button>`).join('')}</div>
        <div class="botones"><button class="b" data-cerrar>Cancelar</button><button class="b oro" id="ab">Abrir mesa</button></div>`);
      let c = rv ? rv.personas : 2;
      $$('[data-c]', md).forEach((x) => (x.onclick = () => { c = Number(x.dataset.c); $$('[data-c]', md).forEach((y) => y.classList.toggle('on', y === x)); }));
      $('#ab', md).onclick = async () => { try { const r = await api('/api/pos/ventas', { method: 'POST', body: { sucursal_id: S.suc, tipo: 'SALON', mesa_id: m.id, comensales: c } }); if (rv) api(`/api/reservas/${rv.id}`, { method: 'PUT', body: { estado: 'LLEGO' } }).catch(() => {}); cerrar(); abrirVenta(r.id); } catch (e) { toast(e.message, true); } };
    }));
  }
  function marcaOnline(n) { const b = $('#b-onl'); if (b) { b.hidden = !n; b.textContent = n; } }

  // ---------------- Mostrador ----------------
  async function pantallaMostrador() {
    const main = $('#main'); const R = await api(`/api/pos/salon?suc=${S.suc}`); S.ver = R.v; marcaOnline(R.online_nuevos);
    const abiertas = R.ventas.filter((v) => v.tipo === 'MOSTRADOR' && ['ABIERTA', 'CUENTA'].includes(v.estado));
    main.innerHTML = `${avisoCaja(R.caja_abierta)}<div class="fila" style="justify-content:space-between"><h2>Mostrador</h2><button class="b oro" id="nv">+ Nueva venta</button></div>
      ${abiertas.length ? `<div class="tarjetas">${abiertas.map((v) => `<button class="tarj" data-v="${v.id}"><div class="cab"><b>Venta #${v.numero}</b><span class="chip ${v.estado === 'CUENTA' ? 'rojo' : 'oro'}">${v.estado === 'CUENTA' ? 'Para cobrar' : 'Abierta'}</span></div>
        <span class="muted">${esc(v.cliente_nombre || v.mozo || '')} · hace ${minutos(v.abierta_en)}′ · ${v.items} ítems</span><b style="font-size:18px">${pesos(v.total)}</b></button>`).join('')}</div>` : '<div class="vacio">No hay ventas de mostrador abiertas.<br>Tocá «Nueva venta» para empezar.</div>'}`;
    enlazarAviso(pantallaMostrador);
    $('#nv').onclick = async () => { if (!(await conCaja())) return; try { const r = await api('/api/pos/ventas', { method: 'POST', body: { sucursal_id: S.suc, tipo: 'MOSTRADOR' } }); abrirVenta(r.id); } catch (e) { toast(e.message, true); } };
    $$('[data-v]').forEach((b) => (b.onclick = () => abrirVenta(Number(b.dataset.v))));
  }

  // ---------------- Delivery y pedidos online ----------------
  const DEL_EST = { PENDIENTE: ['Pendiente', ''], PREPARANDO: ['En cocina', 'oro'], EN_CAMINO: ['En camino', 'azul'], ENTREGADO: ['Entregado', 'verde'] };
  async function pantallaDelivery() {
    const main = $('#main');
    const [R, O] = await Promise.all([api(`/api/pos/salon?suc=${S.suc}`), api(`/api/pos/online?suc=${S.suc}`).catch(() => ({ pedidos: [] }))]);
    S.ver = R.v; marcaOnline(R.online_nuevos);
    const dels = R.ventas.filter((v) => v.tipo === 'DELIVERY');
    const nuevos = O.pedidos.filter((p) => p.estado === 'NUEVO');
    main.innerHTML = `${avisoCaja(R.caja_abierta)}<div class="fila" style="justify-content:space-between"><h2>Delivery y pedidos</h2><button class="b oro" id="nd">+ Nuevo delivery</button></div>
      ${nuevos.length ? `<h3 style="margin:6px 0 8px">🔔 Pedidos online nuevos</h3><div class="tarjetas" style="margin-bottom:16px">${nuevos.map((p) => `<div class="tarj nuevo"><div class="cab"><b>${esc(p.nombre)}</b><span class="chip rojo">${p.tipo === 'DELIVERY' ? '🛵 Delivery' : p.tipo === 'MESA' ? `Mesa ${esc(p.mesa || '')}` : '🏃 Retira'}</span></div>
          <span class="muted">${hhmm(p.creado_en)} · ${esc(p.telefono || '')}${p.direccion ? ' · ' + esc(p.direccion) : ''}</span>
          <span>${p.items.map((i) => `${i.cantidad} × ${esc(i.nombre)}`).join('<br>')}</span>${p.nota ? `<span class="muted">📝 ${esc(p.nota)}</span>` : ''}
          <span><b>${pesos(p.total)}</b> · ${esc(p.pago_txt)}${p.paga_con ? ` (con ${pesos(p.paga_con)})` : ''}</span>
          <div class="fila" style="margin-top:6px"><button class="b verde chico" data-acep="${p.id}">Aceptar</button><button class="b chico" data-rech="${p.id}">Rechazar</button></div></div>`).join('')}</div>` : ''}
      ${dels.length ? `<div class="tarjetas">${dels.map((v) => { const e = DEL_EST[v.delivery_estado] || ['', '']; return `<button class="tarj" data-v="${v.id}"><div class="cab"><b>${esc(v.cliente_nombre || 'Sin nombre')}</b><span class="chip ${e[1]}">${e[0]}</span></div>
        <span class="muted">#${v.numero} · ${hhmm(v.abierta_en)}${v.direccion ? ' · ' + esc(v.direccion) : ''}${v.repartidor ? ' · 🛵 ' + esc(v.repartidor) : ''}</span>
        <span><b>${pesos(v.total)}</b> ${v.estado === 'CERRADA' ? '<span class="chip verde">Cobrado</span>' : ''}</span></button>`; }).join('')}</div>` : (nuevos.length ? '' : '<div class="vacio">No hay deliveries en curso.</div>')}`;
    enlazarAviso(pantallaDelivery);
    $('#nd').onclick = async () => { if (await conCaja()) nuevoDelivery(); };
    $$('[data-v]').forEach((b) => (b.onclick = () => abrirVenta(Number(b.dataset.v))));
    $$('[data-acep]').forEach((b) => (b.onclick = async () => {
      if (!(await conCaja())) return;
      const md = modal(`<h3>Aceptar pedido</h3><p class="muted">¿En cuánto tiempo está? Se le avisa al cliente.</p><div class="numeros">${[15, 20, 30, 40, 45, 60, 90].map((k) => `<button data-d="${k}" class="${k === 30 ? 'on' : ''}">${k}′</button>`).join('')}</div>
        <div class="botones"><button class="b" data-cerrar>Cancelar</button><button class="b verde" id="ok">Aceptar y mandar a cocina</button></div>`);
      let d = 30; $$('[data-d]', md).forEach((x) => (x.onclick = () => { d = Number(x.dataset.d); $$('[data-d]', md).forEach((y) => y.classList.toggle('on', y === x)); }));
      $('#ok', md).onclick = async () => { try { await api(`/api/pos/online/${b.dataset.acep}/aceptar`, { method: 'POST', body: { demora: d } }); cerrar(); toast('Pedido aceptado'); pantallaDelivery(); } catch (e) { toast(e.message, true); } };
    }));
    $$('[data-rech]').forEach((b) => (b.onclick = async () => { const m = prompt('Motivo (le llega al cliente):', 'No podemos tomarlo ahora'); if (m === null) return; try { await api(`/api/pos/online/${b.dataset.rech}/rechazar`, { method: 'POST', body: { motivo: m } }); pantallaDelivery(); } catch (e) { toast(e.message, true); } }));
  }
  function nuevoDelivery() {
    const md = modal(`<h3>Nuevo delivery</h3><div class="campo"><label>Teléfono</label><input id="dt" type="tel" inputmode="tel" placeholder="Buscá un cliente por teléfono o nombre"></div><div id="dcl" class="lista-sel"></div>
      <div class="campo"><label>Nombre</label><input id="dn"></div><div class="campo"><label>Dirección</label><input id="dd" placeholder="Calle, número, entre calles"></div>
      <div class="dos"><div class="campo"><label>Envío</label><input id="de" type="number" inputmode="decimal" value="0"></div><div class="campo"><label>Nota</label><input id="dno" placeholder="Timbre, paga con…"></div></div>
      <div class="botones"><button class="b" data-cerrar>Cancelar</button><button class="b oro" id="ok">Crear y cargar pedido</button></div>`);
    let cli = null, tq;
    $('#dt', md).oninput = () => { clearTimeout(tq); tq = setTimeout(async () => { const q = $('#dt', md).value.trim(); if (q.length < 3) { $('#dcl', md).innerHTML = ''; return; }
      const lista = await api(`/api/pos/clientes?q=${encodeURIComponent(q)}`).catch(() => []);
      $('#dcl', md).innerHTML = lista.slice(0, 4).map((c) => `<button data-cl="${c.id}"><span>${esc(c.nombre)}<br><small class="muted">${esc(c.direccion || '')}</small></span><small>${esc(c.telefono || '')}</small></button>`).join('');
      $$('[data-cl]', md).forEach((x) => (x.onclick = () => { cli = lista.find((c) => Number(c.id) === Number(x.dataset.cl)); $('#dn', md).value = cli.nombre || ''; $('#dd', md).value = cli.direccion || ''; $('#dt', md).value = cli.telefono || $('#dt', md).value; $('#dcl', md).innerHTML = ''; }));
    }, 300); };
    $('#ok', md).onclick = async () => {
      try { const r = await api('/api/pos/ventas', { method: 'POST', body: { sucursal_id: S.suc, tipo: 'DELIVERY', cliente_id: cli && cli.id, cliente_nombre: $('#dn', md).value, telefono: $('#dt', md).value, direccion: $('#dd', md).value, envio: Number($('#de', md).value) || 0, nota: $('#dno', md).value } });
        cerrar(); abrirVenta(r.id); } catch (e) { toast(e.message, true); }
    };
  }

  // ---------------- Venta (cargar, mandar a cocina, cobrar) ----------------
  async function abrirVenta(id) { S.venta = { id, data: null, catSel: null, q: '' }; await recargarVenta(true); }
  async function recargarVenta(dibujar) {
    if (!S.venta) return;
    const v = await api(`/api/pos/ventas/${S.venta.id}`); S.venta.data = v;
    const canal = v.tipo === 'SALON' ? 'SALON' : v.tipo;
    const k = `${S.suc}|${canal}`;
    if (!S.cat[k] || S.cat[k].t < Date.now() - 5 * 60e3) S.cat[k] = { t: Date.now(), v: await api(`/api/pos/catalogo?suc=${S.suc}&canal=${canal}`) };
    S.venta.cat = S.cat[k].v;
    if (dibujar || !$('#vprods')) pantallaVenta(); else pintarOrden();
  }
  const lugar = (v) => (v.tipo === 'SALON' ? `Mesa ${v.mesa}` : v.tipo === 'DELIVERY' ? `Delivery · ${v.cliente_nombre || ''}` : `Mostrador #${v.numero}`);
  function pantallaVenta() {
    const V = S.venta, v = V.data, C = V.cat; if (!v) return;
    const cats = [...new Set(C.productos.map((p) => p.categoria))];
    if (!V.catSel) V.catSel = cats[0] || null;
    $('#main').innerHTML = `<div class="venta-cab"><button class="b chico" id="vol">← Volver</button><h2>${esc(lugar(v))}</h2><span class="muted">#${v.numero}${v.comensales ? ` · ${v.comensales} pers` : ''}${v.mozo ? ` · ${esc(v.mozo)}` : ''}</span>
        ${['ABIERTA', 'CUENTA'].includes(v.estado) ? '' : `<span class="chip ${v.estado === 'CERRADA' ? 'verde' : 'rojo'}">${v.estado === 'CERRADA' ? 'Cobrada' : 'Anulada'}</span>`}</div>
      <div class="venta"><div>${['ABIERTA', 'CUENTA'].includes(v.estado) ? `<div class="buscar"><input id="vq" placeholder="🔍 Buscar producto o código…" value="${esc(V.q)}" autocomplete="off"><div class="cats" id="vcats">${cats.map((c) => `<button data-cat="${esc(c)}" class="${!V.q && c === V.catSel ? 'on' : ''}">${esc(c.includes(' / ') ? c.slice(c.indexOf(' / ') + 3) : c)}</button>`).join('')}</div></div><div class="prods" id="vprods"></div>` : '<div class="vacio">Esta venta ya está cerrada.</div>'}</div>
        <div class="orden cerrada-movil" id="vorden"></div></div>
      <div class="barra-movil" id="vbarra"></div>`;
    $('#vol').onclick = () => { S.venta = null; ir(S.vista); };
    if ($('#vq')) {
      $('#vq').oninput = (e) => { V.q = e.target.value.trim(); pintarProds(); $$('#vcats button').forEach((b) => b.classList.toggle('on', !V.q && b.dataset.cat === V.catSel)); };
      $('#vq').onkeydown = (e) => { if (e.key === 'Enter') { const p = filtrados()[0]; if (p) { agregar(p); e.target.value = ''; V.q = ''; pintarProds(); } } };
      $$('#vcats button').forEach((b) => (b.onclick = () => { V.catSel = b.dataset.cat; V.q = ''; $('#vq').value = ''; $$('#vcats button').forEach((x) => x.classList.toggle('on', x === b)); pintarProds(); }));
      pintarProds();
    }
    pintarOrden();
  }
  function filtrados() {
    const V = S.venta, C = V.cat;
    if (V.q) { const q = V.q.toLowerCase(); return C.productos.filter((p) => p.nombre.toLowerCase().includes(q) || String(p.codigo_barras || '') === V.q).slice(0, 60); }
    return C.productos.filter((p) => p.categoria === V.catSel);
  }
  function pintarProds() {
    const box = $('#vprods'); if (!box) return;
    const enOrden = {}; for (const it of S.venta.data.items) if (it.estado === 'PENDIENTE' && it.producto_id) enOrden[it.producto_id] = (enOrden[it.producto_id] || 0) + it.cantidad;
    const L = filtrados();
    // Las opciones de un mismo producto (simple / doble, pinta / jarra) van en un solo botón
    const vistos = new Set(), T = [], todos = S.venta.cat.productos;
    L.forEach((p) => { if (!p.grupo || !p.variante) return T.push({ p }); if (vistos.has(p.grupo)) return; vistos.add(p.grupo); const vs = todos.filter((x) => x.grupo === p.grupo && x.variante).sort((a, b) => a.precio - b.precio || a.id - b.id); T.push(vs.length > 1 ? { p, vs } : { p }); });
    const cuantos = (xs) => { const c = xs.reduce((t, x) => t + (enOrden[x.id] || 0), 0); return c ? `<i>${c}</i>` : ''; };
    box.innerHTML = T.map(({ p, vs }, i) => (vs ? `<button class="prod" data-g="${i}"><span>${esc(p.grupo)}</span><small>${vs.length} opciones</small>${cuantos(vs)}</button>` : `<button class="prod" data-p="${p.id}"><span>${esc(p.nombre)}</span><small>${pesos(p.precio)}</small>${cuantos([p])}</button>`)).join('') || '<div class="vacio">Sin resultados</div>';
    $$('[data-p]', box).forEach((b) => (b.onclick = () => agregar(todos.find((p) => p.id === Number(b.dataset.p)))));
    $$('[data-g]', box).forEach((b) => (b.onclick = () => { const { p, vs } = T[Number(b.dataset.g)];
      const md = modal(`<h3>${esc(p.grupo)}</h3><div style="display:grid;gap:10px">${vs.map((x) => `<button class="b" data-op="${x.id}" style="display:flex;justify-content:space-between;padding:16px"><span>${esc(x.variante)}</span><b>${pesos(x.precio)}</b></button>`).join('')}</div>`);
      $$('[data-op]', md).forEach((o) => (o.onclick = () => { cerrar(); agregar(vs.find((x) => x.id === Number(o.dataset.op))); })); }));
  }
  // Los toques se mandan en fila para no pisarse
  function enFila(fn) { S.ocupado++; S.cola = S.cola.then(fn).catch((e) => toast(e.message, true)).finally(() => { S.ocupado--; }); return S.cola; }
  async function agregar(p) {
    vibrar();
    if (S.venta.data.caja_abierta === false) { if (!(await conCaja()) || !S.venta) return; S.venta.data.caja_abierta = true; }
    const v = S.venta.data;
    // se muestra al instante y se confirma con el servidor
    const it = v.items.find((i) => i.producto_id === p.id && i.estado === 'PENDIENTE' && !i.nota && !i.cortesia);
    if (it) it.cantidad += 1; else v.items.push({ id: 'tmp' + Date.now(), producto_id: p.id, nombre: p.nombre, cantidad: 1, precio: p.precio, estado: 'PENDIENTE', tmp: true });
    v.total = v.items.filter((i) => i.estado !== 'ANULADO' && !i.cortesia).reduce((t, i) => t + i.cantidad * i.precio, 0) * (1 - (v.descuento_pct || 0) / 100) + (v.envio || 0);
    pintarOrden(); pintarProds();
    enFila(async () => { const r = await api(`/api/pos/ventas/${v.id}/items`, { method: 'POST', body: { items: [{ producto_id: p.id, cantidad: 1, carta_id: S.venta.cat.carta && S.venta.cat.carta.id }] } }); if (S.venta && S.venta.id === r.id) { S.venta.data = r; pintarOrden(); pintarProds(); } });
  }
  function pintarOrden() {
    const v = S.venta.data, box = $('#vorden'); if (!box) return;
    const abierta = ['ABIERTA', 'CUENTA'].includes(v.estado);
    const pend = v.items.filter((i) => i.estado === 'PENDIENTE').length;
    const vis = v.items.filter((i) => i.estado !== 'ANULADO' || true);
    const EST = { PENDIENTE: 'Sin enviar', ENVIADO: 'En cocina', LISTO: 'Listo', ENTREGADO: 'Entregado', ANULADO: 'Anulado' };
    box.innerHTML = `<div class="fila" style="justify-content:space-between"><b>${esc(lugar(v))}</b><button class="b chico" id="vcer" style="display:none">✕</button></div>
      <div class="items">${vis.map((i) => `<div class="it ${i.estado === 'ANULADO' ? 'anulado' : ''}" data-it="${i.id}">
          <div class="n"><b>${esc(i.nombre)}</b><small>${i.cortesia ? '🎁 cortesía · ' : ''}${pesos2(i.precio)} c/u${i.nota ? ' · 📝 ' + esc(i.nota) : ''} · <span class="est ${i.estado}">${EST[i.estado] || i.estado}</span></small></div>
          ${i.estado === 'PENDIENTE' && abierta && !i.tmp ? `<div class="cant"><button data-menos="${i.id}">−</button><b style="min-width:26px;text-align:center">${i.cantidad}</b><button data-mas="${i.id}">+</button></div>` : `<b>${i.cantidad}×</b>`}
          <span class="p">${pesos(i.cortesia ? 0 : i.cantidad * i.precio)}</span></div>`).join('') || '<div class="vacio" style="padding:20px">Tocá productos para agregarlos</div>'}</div>
      ${v.descuento ? `<div class="total"><span>Descuento ${v.descuento_pct}%</span><span>−${pesos(v.descuento)}</span></div>` : ''}${v.envio ? `<div class="total"><span>Envío</span><span>${pesos(v.envio)}</span></div>` : ''}
      <div class="total grande"><span>Total</span><span>${pesos(v.total)}</span></div>
      ${abierta ? `<div class="acciones">
        ${pend ? `<button class="b oro ancho2" id="venv">🔥 Mandar a cocina (${pend})</button>` : ''}
        ${v.tipo === 'SALON' && v.estado === 'ABIERTA' ? '<button class="b" id="vcta">🧾 Pedir cuenta</button>' : ''}
        ${v.estado === 'CUENTA' ? '<button class="b" id="vreab">↩ Reabrir</button>' : ''}
        ${puede('posCobrar') ? '<button class="b verde" id="vcob">💵 Cobrar</button>' : ''}
        <button class="b" id="vmas">⋯ Más</button></div>` : `<div class="acciones">${v.tipo === 'DELIVERY' && v.delivery_estado !== 'ENTREGADO' ? '<button class="b oro ancho2" id="vdel">Cambiar estado del delivery</button>' : ''}<button class="b ancho2" id="vvol2">Volver</button></div>`}`;
    const barra = $('#vbarra');
    if (barra) barra.innerHTML = abierta ? `<button class="b" id="mver">🧾 Ver pedido · ${pesos(v.total)}</button>${pend ? `<button class="b oro" id="menv">🔥 Mandar (${pend})</button>` : puede('posCobrar') ? '<button class="b verde" id="mcob">💵 Cobrar</button>' : ''}` : '';
    const ver = (m) => { box.classList.toggle('cerrada-movil', !m); $('#vcer').style.display = m && window.innerWidth < 900 ? '' : 'none'; if (m) box.scrollIntoView({ behavior: 'smooth' }); };
    if ($('#mver')) $('#mver').onclick = () => ver(box.classList.contains('cerrada-movil'));
    if ($('#vcer')) $('#vcer').onclick = () => ver(false);
    const accion = (sel, fn) => { const b = $(sel); if (b) b.onclick = fn; };
    accion('#venv', enviarCocina); accion('#menv', enviarCocina);
    accion('#vcta', () => enFila(async () => { const r = await api(`/api/pos/ventas/${v.id}/cuenta`, { method: 'POST', body: { imprimir: cfg().tiene_caja } }); S.venta.data = r.venta; pintarOrden(); toast(r.impreso ? 'Precuenta impresa' : 'Cuenta pedida'); }));
    accion('#vreab', () => enFila(async () => { S.venta.data = await api(`/api/pos/ventas/${v.id}/reabrir`, { method: 'POST' }); pintarOrden(); }));
    accion('#vcob', () => cobrar()); accion('#mcob', () => cobrar());
    accion('#vmas', masOpciones);
    accion('#vvol2', () => { S.venta = null; ir(S.vista); });
    accion('#vdel', estadoDelivery);
    $$('[data-mas]', box).forEach((b) => (b.onclick = () => cambiarCant(Number(b.dataset.mas), +1)));
    $$('[data-menos]', box).forEach((b) => (b.onclick = () => cambiarCant(Number(b.dataset.menos), -1)));
    $$('[data-it]', box).forEach((d) => d.querySelector('.n').onclick = () => opcionesItem(v.items.find((i) => String(i.id) === d.dataset.it)));
  }
  function cambiarCant(id, d) {
    const it = S.venta.data.items.find((i) => i.id === id); if (!it) return; vibrar();
    const c = it.cantidad + d;
    enFila(async () => { S.venta.data = c <= 0 ? await api(`/api/pos/items/${id}`, { method: 'DELETE' }) : await api(`/api/pos/items/${id}`, { method: 'PUT', body: { cantidad: c } }); pintarOrden(); pintarProds(); });
  }
  async function enviarCocina() {
    if (S.venta.data.caja_abierta === false && !(await conCaja())) return;
    return enFila(async () => { const r = await api(`/api/pos/ventas/${S.venta.data.id}/enviar`, { method: 'POST' }); S.venta.data = r.venta; pintarOrden(); pintarProds(); toast(`Enviado a cocina${r.impresiones ? ' · comanda impresa' : ''}`);
      if (S.venta.data.tipo === 'SALON' && window.innerWidth < 900) { S.venta = null; ir('mesas'); } });
  }
  function opcionesItem(it) {
    if (!it || it.tmp) return;
    const v = S.venta.data, abierta = ['ABIERTA', 'CUENTA'].includes(v.estado); if (!abierta) return;
    const md = modal(`<h3>${esc(it.nombre)}</h3>${it.estado === 'PENDIENTE' ? `<div class="campo"><label>Nota para la cocina</label><input id="in" value="${esc(it.nota || '')}" placeholder="Sin cebolla, bien cocido…"></div>` : `<p class="muted">Ya se mandó a cocina. Para cambiarlo, anulalo y cargalo de nuevo.</p>`}
      <div class="botones" style="flex-wrap:wrap">${it.estado === 'PENDIENTE' ? '<button class="b oro" id="iok">Guardar nota</button><button class="b rojo" id="idel">Quitar</button>' : it.estado !== 'ANULADO' && puede('posAnular') ? '<button class="b rojo" id="ianu">Anular</button>' : ''}
        ${puede('posCobrar') && it.estado !== 'ANULADO' ? `<button class="b" id="icor">${it.cortesia ? 'Quitar cortesía' : '🎁 Cortesía'}</button>` : ''}<button class="b" data-cerrar>Cerrar</button></div>`);
    const listo = (r) => { S.venta.data = r; cerrar(); pintarOrden(); pintarProds(); };
    if ($('#iok', md)) $('#iok', md).onclick = () => enFila(async () => listo(await api(`/api/pos/items/${it.id}`, { method: 'PUT', body: { nota: $('#in', md).value } })));
    if ($('#idel', md)) $('#idel', md).onclick = () => enFila(async () => listo(await api(`/api/pos/items/${it.id}`, { method: 'DELETE' })));
    if ($('#ianu', md)) $('#ianu', md).onclick = () => { const m = prompt('Motivo de la anulación:'); if (!m) return; enFila(async () => listo(await api(`/api/pos/items/${it.id}?motivo=${encodeURIComponent(m)}`, { method: 'DELETE' }))); };
    if ($('#icor', md)) $('#icor', md).onclick = () => enFila(async () => listo(await api(`/api/pos/items/${it.id}`, { method: 'PUT', body: { cortesia: !it.cortesia } })));
  }
  function masOpciones() {
    const v = S.venta.data;
    const md = modal(`<h3>${esc(lugar(v))}</h3><div class="lista-sel">
      ${v.tipo === 'SALON' ? '<button id="om">🔀 Cambiar de mesa<span>›</span></button><button id="oc">👥 Cantidad de personas<span>›</span></button>' : ''}
      ${puede('posCobrar') ? '<button id="od">🏷️ Descuento<span>›</span></button>' : ''}
      <button id="on">📝 Nota de la venta<span>›</span></button>
      ${cfg().tiene_caja ? '<button id="oi">🖨️ Imprimir precuenta<span>›</span></button>' : ''}
      ${v.tipo === 'DELIVERY' ? '<button id="oe">🛵 Estado del delivery<span>›</span></button>' : ''}
      <button id="oa" style="color:#a11a18">🗑️ Anular la venta<span>›</span></button></div><div class="botones"><button class="b" data-cerrar>Cerrar</button></div>`);
    const put = (b) => enFila(async () => { S.venta.data = await api(`/api/pos/ventas/${v.id}`, { method: 'PUT', body: b }); cerrar(); pintarOrden(); });
    if ($('#om', md)) $('#om', md).onclick = async () => { const R = await api(`/api/pos/salon?suc=${S.suc}`); const libres = R.mesas.filter((m) => !R.ventas.some((x) => x.mesa_id === m.id && ['ABIERTA', 'CUENTA'].includes(x.estado)));
      const m2 = modal(`<h3>Mover a…</h3><div class="numeros">${libres.map((m) => `<button data-mm="${m.id}">${esc(m.nombre)}</button>`).join('')}</div><div class="botones"><button class="b" data-cerrar>Cancelar</button></div>`);
      $$('[data-mm]', m2).forEach((b) => (b.onclick = () => put({ mesa_id: Number(b.dataset.mm) }))); };
    if ($('#oc', md)) $('#oc', md).onclick = () => { const c = prompt('¿Cuántas personas?', v.comensales || 2); if (c) put({ comensales: Number(c) }); };
    if ($('#od', md)) $('#od', md).onclick = () => { const m2 = modal(`<h3>Descuento</h3><div class="numeros">${[0, 5, 10, 15, 20, 25, 30, 50, 100].map((k) => `<button data-ds="${k}" class="${k === v.descuento_pct ? 'on' : ''}">${k}%</button>`).join('')}</div><div class="botones"><button class="b" data-cerrar>Cancelar</button></div>`);
      $$('[data-ds]', m2).forEach((b) => (b.onclick = () => put({ descuento_pct: Number(b.dataset.ds) }))); };
    $('#on', md).onclick = () => { const t = prompt('Nota de la venta:', v.nota || ''); if (t !== null) put({ nota: t }); };
    if ($('#oi', md)) $('#oi', md).onclick = () => enFila(async () => { await api(`/api/pos/ventas/${v.id}/imprimir`, { method: 'POST', body: { que: 'precuenta' } }); cerrar(); toast('Mandado a imprimir'); });
    if ($('#oe', md)) $('#oe', md).onclick = estadoDelivery;
    $('#oa', md).onclick = () => { const m = prompt('Motivo de la anulación de toda la venta:'); if (!m) return; enFila(async () => { await api(`/api/pos/ventas/${v.id}/anular`, { method: 'POST', body: { motivo: m } }); cerrar(); toast('Venta anulada'); S.venta = null; ir(S.vista); }); };
  }
  function estadoDelivery() {
    const v = S.venta.data;
    const md = modal(`<h3>Delivery de ${esc(v.cliente_nombre || '')}</h3><div class="campo"><label>Repartidor</label><input id="rp" value="${esc(v.repartidor || '')}"></div>
      <div class="lista-sel">${Object.entries(DEL_EST).map(([k, [t]]) => `<button data-de="${k}">${t}${v.delivery_estado === k ? '<span>✔</span>' : ''}</button>`).join('')}</div><div class="botones"><button class="b" data-cerrar>Cerrar</button></div>`);
    $$('[data-de]', md).forEach((b) => (b.onclick = () => enFila(async () => { S.venta.data = await api(`/api/pos/ventas/${v.id}`, { method: 'PUT', body: { delivery_estado: b.dataset.de, repartidor: $('#rp', md).value } }); cerrar(); pintarOrden(); toast('Estado actualizado'); })));
  }

  // ---------------- Cobro (medios, propina, Vinilos, factura) ----------------
  async function cobrar() {
    await S.cola;
    if (!(await conCaja())) return;
    const v = S.venta.data; const ms = medios();
    if (!ms.length) return toast('No hay medios de pago habilitados en este local', true);
    const c = cfg();
    const pagos = []; let coinsCli = null;
    const md = modal(`<h3>Cobrar ${esc(lugar(v))}</h3>
      <div class="total grande"><span>Total</span><span id="ctot">${pesos2(v.total)}</span></div>
      <div class="campo"><label>Propina (opcional)</label><input id="cprop" type="number" inputmode="decimal" placeholder="${c.propina_sugerida ? `Sugerida ${c.propina_sugerida}%: ${pesos(v.total * c.propina_sugerida / 100)}` : '0'}"></div>
      <label class="muted" style="font-weight:700;font-size:13.5px">Forma de pago (tocá una o más)</label>
      <div class="medios">${ms.map((m) => `<button data-md="${m.id}">${esc(m.nombre)}</button>`).join('')}</div>
      <div class="pagos" id="cpg"></div><div class="total"><span id="cfalta"></span><span id="cvuelto"></span></div>
      ${puede('coins') ? `<div class="coins"><b>🪙 VINILOS</b><div class="fila" style="margin-top:6px"><input id="ccq" placeholder="Código, celular o nombre del cliente" style="flex:1"><button class="b chico" id="ccb">Buscar</button></div><div id="ccr" class="lista-sel" style="margin-top:6px"></div></div>` : ''}
      ${c.arca_certificado ? `<label class="fila" style="margin:8px 0"><input type="checkbox" id="cfac" style="width:22px;height:22px" ${c.facturar === 'SIEMPRE' ? 'checked' : ''}> Hacer factura (ARCA)</label><div id="cfacd" hidden class="dos"><div class="campo"><label>DNI o CUIT (opcional)</label><input id="cdoc" inputmode="numeric"></div><div class="campo"><label>Nombre</label><input id="cdn"></div></div>` : ''}
      ${c.tiene_caja ? '<label class="fila" style="margin:8px 0"><input type="checkbox" id="cimp" checked style="width:22px;height:22px"> Imprimir ticket</label>' : ''}
      <div class="botones"><button class="b" data-cerrar>Cancelar</button><button class="b verde" id="cok">Cobrar</button></div>`);
    const total = () => Math.round((v.total + (Number($('#cprop', md).value) || 0)) * 100) / 100;
    const pintar = () => {
      $('#cpg', md).innerHTML = pagos.map((p, i) => `<div class="pg"><span>${esc(p.medio.nombre)}</span><input type="number" inputmode="decimal" data-pm="${i}" value="${p.monto}"><button class="b chico" data-px="${i}">✕</button></div>`).join('');
      $$('[data-pm]', md).forEach((x) => (x.oninput = () => { pagos[Number(x.dataset.pm)].monto = Number(x.value) || 0; resumen(); }));
      $$('[data-px]', md).forEach((x) => (x.onclick = () => { pagos.splice(Number(x.dataset.px), 1); pintar(); }));
      $$('[data-md]', md).forEach((b) => b.classList.toggle('on', pagos.some((p) => p.medio.id === Number(b.dataset.md))));
      resumen();
    };
    const resumen = () => { const pag = pagos.reduce((t, p) => t + p.monto, 0), t = total(); $('#ctot', md).textContent = pesos2(t);
      $('#cfalta', md).innerHTML = pag < t - 0.001 ? `<span style="color:#a11a18">Faltan ${pesos2(t - pag)}</span>` : '';
      $('#cvuelto', md).innerHTML = pag > t + 0.001 ? `<b style="color:var(--oro)">Vuelto ${pesos2(pag - t)}</b>` : ''; };
    $$('[data-md]', md).forEach((b) => (b.onclick = () => {
      const m = ms.find((x) => x.id === Number(b.dataset.md)); const i = pagos.findIndex((p) => p.medio.id === m.id);
      if (i >= 0) pagos.splice(i, 1); else { const ya = pagos.reduce((t, p) => t + p.monto, 0); pagos.push({ medio: m, monto: Math.max(0, Math.round((total() - ya) * 100) / 100) }); }
      pintar(); }));
    $('#cprop', md).oninput = () => { if (pagos.length === 1) { pagos[0].monto = total(); pintar(); } else resumen(); };
    if ($('#cfac', md)) { const t = () => { $('#cfacd', md).hidden = !$('#cfac', md).checked; }; $('#cfac', md).onchange = t; t(); }
    if ($('#ccb', md)) {
      const buscar = async () => { const q = $('#ccq', md).value.trim(); if (q.length < 2) return; const L = await api(`/api/coins/buscar?q=${encodeURIComponent(q)}`).catch((e) => { toast(e.message, true); return []; });
        $('#ccr', md).innerHTML = L.map((x) => `<button data-co="${x.id}"><span>${esc(x.nombre)} <small class="muted">${esc(x.codigo)}</small></span><b>${x.saldo} vinilos</b></button>`).join('') || '<p class="muted">No encontré a nadie.</p>';
        $$('[data-co]', md).forEach((b) => (b.onclick = () => { coinsCli = L.find((x) => x.id === Number(b.dataset.co)); $('#ccr', md).innerHTML = `<p>✔ Suma vinilos a <b>${esc(coinsCli.nombre)}</b> (tiene ${coinsCli.saldo}) <button class="b chico" id="ccx">Quitar</button></p>`; $('#ccx', md).onclick = () => { coinsCli = null; $('#ccr', md).innerHTML = ''; }; })); };
      $('#ccb', md).onclick = buscar; $('#ccq', md).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } };
    }
    if (ms.length === 1) { pagos.push({ medio: ms[0], monto: v.total }); }
    pintar();
    $('#cok', md).onclick = async () => {
      const b = $('#cok', md); b.disabled = true; b.textContent = 'Cobrando…';
      try {
        const body = { pagos: pagos.map((p) => ({ medio_id: p.medio.id, monto: p.monto })), propina: Number($('#cprop', md).value) || 0, imprimir: $('#cimp', md) ? $('#cimp', md).checked : false };
        if ($('#cfac', md)) body.factura = { emitir: $('#cfac', md).checked, doc_nro: ($('#cdoc', md).value || '').replace(/\D/g, '') || undefined, receptor: $('#cdn', md).value || undefined };
        const r = await api(`/api/pos/ventas/${v.id}/cobrar`, { method: 'POST', body });
        let msg = `Cobrado ${pesos(r.venta.total)}`;
        if (r.factura) msg += r.factura.ok ? ` · ${r.factura.comprobante.tipo_nombre} emitida` : ` · factura con error: ${r.factura.error}`;
        if (coinsCli) { try { const k = await api(`/api/coins/clientes/${coinsCli.id}/consumo`, { method: 'POST', body: { monto: r.venta.total, sucursal_id: S.suc } }); msg += ` · ⭐ +${k.coins} vinilos a ${coinsCli.nombre}`; } catch (e) { msg += ` · Vinilos: ${e.message}`; } }
        cerrar(); toast(msg, r.factura && !r.factura.ok);
        if (r.venta.tipo === 'DELIVERY') { S.venta.data = r.venta; pintarOrden(); } else { S.venta = null; ir(S.vista); }
      } catch (e) { toast(e.message, true); b.disabled = false; b.textContent = 'Cobrar'; }
    };
  }

  // ---------------- Reservas del día ----------------
  const RES_EST = { PENDIENTE: ['Por confirmar', 'oro'], CONFIRMADA: ['Confirmada', 'azul'], LLEGO: ['Llegó', 'verde'], NO_VINO: ['No vino', ''], CANCELADA: ['Cancelada', ''] };
  let fechaRes = hoyAR();
  async function pantallaReservas() {
    const main = $('#main');
    const R = await api(`/api/reservas?suc=${S.suc}&fecha=${fechaRes}`);
    const act = R.reservas.filter((r) => ['PENDIENTE', 'CONFIRMADA'].includes(r.estado));
    main.innerHTML = `<div class="fila" style="justify-content:space-between"><h2>Reservas</h2><div class="fila"><input type="date" id="rf" value="${fechaRes}" style="width:auto"><button class="b oro chico" id="rn">+ Nueva</button></div></div>
      <p class="muted">${act.length} por venir · ${act.reduce((t, r) => t + r.personas, 0)} personas${R.pendientes ? ` · <b style="color:var(--oro)">${R.pendientes} por confirmar</b>` : ''}</p>
      ${R.reservas.map((r) => { const e = RES_EST[r.estado] || [r.estado, '']; return `<div class="res ${r.estado}"><div class="h">${String(r.hora).slice(0, 5)}</div>
        <div class="d"><b>${esc(r.nombre)}</b> · ${r.personas} pers ${r.tipo === 'EVENTO' ? '🎉' : ''}<small>${r.mesa ? `Mesa ${esc(r.mesa)} · ` : ''}${r.celular ? esc(r.celular) + ' · ' : ''}${esc(r.ocasion || '')} ${esc(r.comentario || '')}</small></div>
        <span class="chip ${e[1]}">${e[0]}</span>${['PENDIENTE', 'CONFIRMADA'].includes(r.estado) ? `<button class="b chico" data-r="${r.id}">⋯</button>` : ''}</div>`; }).join('') || '<div class="vacio">No hay reservas para este día.</div>'}`;
    $('#rf').onchange = (e) => { fechaRes = e.target.value || hoyAR(); pantallaReservas(); };
    $('#rn').onclick = () => nuevaReserva(R);
    $$('[data-r]').forEach((b) => (b.onclick = () => {
      const r = R.reservas.find((x) => x.id === Number(b.dataset.r));
      const md = modal(`<h3>${esc(r.nombre)} · ${String(r.hora).slice(0, 5)} · ${r.personas} pers</h3><div class="lista-sel">
        ${puede('posVender') && fechaRes === hoyAR() ? '<button id="rs">🪑 Llegó: sentar en una mesa<span>›</span></button>' : ''}<button id="rl">✔ Llegó<span>›</span></button>
        ${r.estado === 'PENDIENTE' ? '<button id="rc">Confirmar<span>›</span></button>' : ''}<button id="rnv">No vino<span>›</span></button><button id="rx" style="color:#a11a18">Cancelar reserva<span>›</span></button>
        ${r.celular ? `<a class="b" style="margin-top:6px" href="https://wa.me/${String(r.celular).replace(/\D/g, '').replace(/^(?!54)/, '549')}" target="_blank" rel="noopener">💬 WhatsApp</a>` : ''}</div><div class="botones"><button class="b" data-cerrar>Cerrar</button></div>`);
      const est = async (e) => { try { await api(`/api/reservas/${r.id}`, { method: 'PUT', body: { estado: e } }); cerrar(); pantallaReservas(); } catch (x) { toast(x.message, true); } };
      if ($('#rs', md)) $('#rs', md).onclick = async () => { const S2 = await api(`/api/pos/salon?suc=${S.suc}`); const libres = S2.mesas.filter((m) => !S2.ventas.some((x) => x.mesa_id === m.id && ['ABIERTA', 'CUENTA'].includes(x.estado)));
        const m2 = modal(`<h3>¿En qué mesa?</h3><div class="numeros">${libres.map((m) => `<button data-mm="${m.id}" class="${m.id === r.mesa_id ? 'on' : ''}">${esc(m.nombre)}</button>`).join('')}</div><div class="botones"><button class="b" data-cerrar>Cancelar</button></div>`);
        $$('[data-mm]', m2).forEach((x) => (x.onclick = async () => { try { const v = await api('/api/pos/ventas', { method: 'POST', body: { sucursal_id: S.suc, tipo: 'SALON', mesa_id: Number(x.dataset.mm), comensales: r.personas, nota: `Reserva ${r.nombre}` } });
          await api(`/api/reservas/${r.id}`, { method: 'PUT', body: { estado: 'LLEGO', mesa_id: Number(x.dataset.mm) } }); cerrar(); ir('mesas'); abrirVenta(v.id); } catch (e) { toast(e.message, true); } })); };
      $('#rl', md).onclick = () => est('LLEGO'); if ($('#rc', md)) $('#rc', md).onclick = () => est('CONFIRMADA'); $('#rnv', md).onclick = () => est('NO_VINO');
      $('#rx', md).onclick = () => { if (confirm('¿Cancelar la reserva?')) est('CANCELADA'); };
    }));
  }
  function nuevaReserva(R) {
    const md = modal(`<h3>Nueva reserva</h3><div class="dos"><div class="campo"><label>Fecha</label><input type="date" id="nf" value="${fechaRes}"></div><div class="campo"><label>Hora</label><input type="time" id="nh" value="21:00"></div></div>
      <div class="dos"><div class="campo"><label>Personas</label><input type="number" id="np" value="2" inputmode="numeric"></div><div class="campo"><label>Celular</label><input type="tel" id="nc"></div></div>
      <div class="campo"><label>Nombre</label><input id="nn"></div><div class="campo"><label>Comentario</label><input id="nco" placeholder="Cumpleaños, silla de bebé…"></div>
      <div class="campo"><label>Mesa (opcional)</label><select id="nm"><option value="">—</option>${(R.mesas || []).map((m) => `<option value="${m.id}">${esc(m.nombre)} (${m.capacidad})</option>`).join('')}</select></div>
      <div class="botones"><button class="b" data-cerrar>Cancelar</button><button class="b oro" id="nok">Guardar</button></div>`);
    $('#nok', md).onclick = async () => { try { await api('/api/reservas', { method: 'POST', body: { sucursal_id: S.suc, fecha: $('#nf', md).value, hora: $('#nh', md).value, personas: Number($('#np', md).value), nombre: $('#nn', md).value, celular: $('#nc', md).value, comentario: $('#nco', md).value, mesa_id: $('#nm', md).value || null, origen: 'LOCAL' } }); cerrar(); toast('Reserva guardada'); pantallaReservas(); } catch (e) { toast(e.message, true); } };
  }

  // ---------------- Caja ----------------
  async function pantallaCaja() {
    const main = $('#main'); const R = await api(`/api/pos/caja?suc=${S.suc}`);
    if (!R.cajas.length) { main.innerHTML = '<div class="vacio">Este local no tiene cajas configuradas (se crean en la app de gestión).</div>'; return; }
    main.innerHTML = `<h2>Caja</h2>${R.cajas.map((c) => { const t = c.turno; return `<div class="caja"><div class="fila" style="justify-content:space-between"><b style="font-size:18px">${esc(c.nombre)}</b>${t ? '<span class="chip verde">Abierta</span>' : '<span class="chip">Cerrada</span>'}</div>
      ${t ? `<p class="muted">Abierta por ${esc(t.abierto_por_nombre)} a las ${hhmm(t.abierto_en)} · fondo ${pesos(t.fondo)}</p>
        <table>${(t.resumen.medios || []).map((m) => `<tr><td>${esc(m.medio)}</td><td>${pesos2(m.esperado)}</td></tr>`).join('')}<tr><td><b>Cobrado (${t.resumen.ventas} ${t.resumen.ventas === 1 ? "venta" : "ventas"})</b></td><td>${pesos2(t.resumen.total_ventas || 0)}</td></tr></table>
        ${puede('posCaja') ? `<div class="fila"><button class="b chico" data-mov="${t.id}">± Ingreso / retiro</button><button class="b rojo chico" data-cer="${t.id}">Cerrar caja</button></div>` : ''}`
        : puede('posCaja') ? `<div class="fila" style="margin-top:8px"><button class="b oro" data-ab="${c.id}">Abrir caja</button></div>` : '<p class="muted">Pedile al encargado que abra la caja.</p>'}</div>`; }).join('')}
      ${R.historial.length ? `<h3>Últimos cierres</h3>${R.historial.slice(0, 6).map((h) => `<div class="res"><div class="d"><b>${esc(h.caja)}</b> · ${new Date(h.cerrado_en).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}<small>${esc(h.cerrado_por || '')} · ventas ${pesos(h.total)}</small></div><span class="chip ${h.diferencia && Math.abs(h.diferencia) >= 1 ? 'rojo' : 'verde'}">${h.diferencia == null ? '—' : h.diferencia >= 0 ? '+' + pesos(h.diferencia) : '−' + pesos(-h.diferencia)}</span></div>`).join('')}` : ''}`;
    $$('[data-ab]').forEach((b) => (b.onclick = () => { const md = modal(`<h3>Abrir caja</h3><div class="campo"><label>Fondo inicial en efectivo</label><input id="af" type="number" inputmode="decimal" value="0"></div><div class="botones"><button class="b" data-cerrar>Cancelar</button><button class="b oro" id="aok">Abrir</button></div>`);
      $('#aok', md).onclick = async () => { try { await api(`/api/pos/cajas/${b.dataset.ab}/abrir`, { method: 'POST', body: { fondo: Number($('#af', md).value) || 0 } }); cerrar(); toast('Caja abierta'); pantallaCaja(); } catch (e) { toast(e.message, true); } }; }));
    $$('[data-mov]').forEach((b) => (b.onclick = () => { const ms = medios().filter((m) => m.tipo !== 'CUENTA_CORRIENTE');
      const md = modal(`<h3>Movimiento de caja</h3><div class="campo"><label>Tipo</label><select id="mt"><option value="RETIRO">Retiro (sale plata)</option><option value="EGRESO">Gasto pagado con la caja</option><option value="INGRESO">Ingreso</option></select></div>
        <div class="dos"><div class="campo"><label>Monto</label><input id="mm" type="number" inputmode="decimal"></div><div class="campo"><label>Medio</label><select id="mmd">${ms.map((m) => `<option value="${m.id}">${esc(m.nombre)}</option>`).join('')}</select></div></div>
        <div class="campo"><label>Motivo</label><input id="mmo" placeholder="Ej.: pago al hielero"></div><div class="botones"><button class="b" data-cerrar>Cancelar</button><button class="b oro" id="mok">Guardar</button></div>`);
      $('#mok', md).onclick = async () => { try { await api(`/api/pos/turnos/${b.dataset.mov}/movimiento`, { method: 'POST', body: { tipo: $('#mt', md).value, monto: Number($('#mm', md).value), medio_id: Number($('#mmd', md).value), motivo: $('#mmo', md).value } }); cerrar(); toast('Movimiento guardado'); pantallaCaja(); } catch (e) { toast(e.message, true); } }; }));
    $$('[data-cer]').forEach((b) => (b.onclick = async () => { const T = await api(`/api/pos/turnos/${b.dataset.cer}`), sal = await api(`/api/pos/salon?suc=${S.suc}`); const nab = R.cajas.filter((c) => c.turno).length > 1 ? 0 : sal.ventas.filter((x) => ['ABIERTA', 'CUENTA'].includes(x.estado)).length; const fil = T.resumen.medios.filter((m) => m.tipo !== 'CUENTA_CORRIENTE');
      const md = modal(`<h3>Cerrar caja</h3><p class="muted">Contá lo que hay y cargalo. Lo que dejes vacío se toma como lo esperado.</p>${nab ? `<div class="sincaja"><span><b>${nab === 1 ? 'Queda 1 venta sin cobrar' : `Quedan ${nab} ventas sin cobrar`}</b><br>Si cerrás, no se van a poder cobrar hasta que se abra la caja de nuevo.</span></div>` : ''}
        ${fil.map((m) => `<div class="dos"><div class="campo"><label>${esc(m.medio)} · esperado ${pesos2(m.esperado)}</label><input type="number" inputmode="decimal" data-dc="${m.medio_id}" placeholder="${m.esperado}"></div></div>`).join('')}
        <div class="campo"><label>Notas</label><input id="cn"></div><div class="botones"><button class="b" data-cerrar>Cancelar</button><button class="b rojo" id="cok">Cerrar caja</button></div>`);
      $('#cok', md).onclick = async () => { const dec = {}; $$('[data-dc]', md).forEach((x) => { if (x.value !== '') dec[x.dataset.dc] = Number(x.value); });
        try { const r = await api(`/api/pos/turnos/${b.dataset.cer}/cerrar`, { method: 'POST', body: { declarado: dec, notas: $('#cn', md).value } }); cerrar(); toast(Math.abs(r.diferencia) < 1 ? 'Caja cerrada sin diferencias' : `Caja cerrada · diferencia ${r.diferencia > 0 ? '+' : ''}${pesos(r.diferencia)}`, Math.abs(r.diferencia) >= 1); pantallaCaja(); } catch (e) { toast(e.message, true); } }; }));
  }

  iniciar();
})();
