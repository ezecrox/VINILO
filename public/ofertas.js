/* VINILO APP — Cazador de ofertas: gestión de las ofertas de Vinilo Bar y El Galpón. Se carga al entrar en VINILOS → Ofertas. */
(function () {
  const RAR = { COMUN: ['Común', '#c3e3cd', 'Para todos los días'], RARA: ['Rara', '#bfdcee', 'Más tentadora, menos cantidad'], LEGENDARIA: ['Legendaria', '#fbe0a0', 'La que todos quieren'] };
  let C, d = null, suc = '', ver = 'activas', caz = [], fil = 'VIGENTE', busca = '';
  const cargarMapa = () => new Promise((ok, mal) => {
    if (window.L) return ok(); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/vendor/leaflet/leaflet.css'; document.head.appendChild(l);
    const s = document.createElement('script'); s.src = '/vendor/leaflet/leaflet.js'; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar el mapa')); document.head.appendChild(s);
  });
  const nom = (n) => (/galp/i.test(n || '') ? 'El Galpón' : /bar/i.test(n || '') ? 'Vinilo Bar' : n);
  const aLocal = (iso) => { const x = new Date(iso); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
  const fch = (f) => new Date(f).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const estado = (o) => { const a = Date.now(); return !o.activa ? ['Pausada', 'pausada'] : new Date(o.hasta) <= a ? ['Terminó', 'fin'] : new Date(o.desde) > a ? [`Empieza el ${fch(o.desde)}`, 'prog'] : o.cupo != null && o.cazadas >= o.cupo ? ['Agotada', 'fin'] : ['En el mapa', 'viva']; };
  const enMapa = (o) => ['viva', 'prog'].includes(estado(o)[1]);
  const link = () => `${location.origin}/cazar`;
  const nuevoMapa = (el, p, z = 16, op = {}) => { const m = L.map(el, { scrollWheelZoom: false, ...op }).setView([p.lat, p.lng], z); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(m); return m; };
  const pin = (color, t = '%') => L.divIcon({ className: '', html: `<div class="of-pin" style="--c:${color}">${t}</div>`, iconSize: [40, 40], iconAnchor: [20, 20] });

  async function vista(main, c, tabs) {
    C = c; const { api, $, $$, esc, puede, toast, menuHoja, chipsLoc } = C, edita = puede('coinsConfig'), adm = C.S.user.rol === 'ADMIN';
    ver = adm && /[?&]ver=cazadas/.test(location.hash) ? 'cazadas' : 'activas';
    main.innerHTML = `${tabs}<div class="pv of"><div class="pv-cab"><h1>Cazador de ofertas</h1></div><div id="of-c"><p class="muted">Cargando…</p></div></div>`;
    [d, caz] = await Promise.all([api('/api/caza/ofertas'), adm ? api('/api/caza/capturas') : [], cargarMapa()]);
    const pintar = () => {
      const l = d.ofertas.filter((o) => !suc || o.sucursal_id == null || String(o.sucursal_id) === String(suc)), vivas = l.filter(enMapa), otras = l.filter((o) => !enMapa(o)), lista = ver === 'activas' ? vivas : otras;
      const nCaz = l.reduce((a, o) => a + o.cazadas, 0), mias = caz.filter((x) => !suc || x.sucursal_id == null || String(x.sucursal_id) === String(suc)), pend = mias.filter((x) => x.estado === 'VIGENTE').length, usa = l.reduce((a, o) => a + o.usadas, 0), sinLugar = d.locales.filter((x) => x.lat == null);
      $('#of-c').innerHTML = `${ver === 'cazadas' ? '' : `<p class="muted">Escondé ofertas en el mapa. El cliente se acerca, la atrapa con la cámara y la usa en el local. El premio es sorpresa: recién lo ve cuando lo caza. Cada uno puede cazarla una sola vez, y espera 2 horas para cazar otra.</p>`}
        ${d.locales.length > 1 ? chipsLoc(d.locales, suc, 'data-suc', true) : ''}
        ${edita && ver !== 'cazadas' ? '<button class="btn lgt-ok" id="of-n">+ Nueva oferta</button>' : ''}
        <div class="of-res"><div style="--c:#c3e3cd"><b>${vivas.length}</b><small>en el mapa</small></div><div style="--c:#bfdcee"><b>${nCaz}</b><small>cazadas</small></div><div style="--c:#fbe0a0"><b>${usa}</b><small>usadas en el local</small></div></div>
        ${edita && ver !== 'cazadas' && sinLugar.length ? `<button type="button" class="pv-f of-av" id="of-ub">${VIC.svg('pin', 42)}<span class="pv-n"><b>Marcá dónde ${sinLugar.length > 1 ? 'están los locales' : `está ${esc(nom(sinLugar[0].nombre))}`}</b><small class="muted">Así las ofertas nuevas arrancan desde ahí</small></span><span class="lgt-fl" aria-hidden="true">›</span></button>` : ''}
        ${vivas.length && ver !== 'cazadas' ? '<div id="of-mapa" class="of-mapa" aria-label="Mapa de las ofertas"></div>' : ''}
        <div class="tabs"><a href="#" data-v="activas" class="${ver === 'activas' ? 'on' : ''}">En el mapa</a>${adm ? `<a href="#" data-v="cazadas" class="${ver === 'cazadas' ? 'on' : ''}">Cazadas${pend ? ` (${pend})` : ''}</a>` : ''}<a href="#" data-v="otras" class="${ver === 'otras' ? 'on' : ''}">${adm ? 'Pausadas' : 'Pausadas y terminadas'}</a></div>
        ${ver === 'cazadas' ? `<input id="cz-b" type="search" class="cz-b" placeholder="Buscar por cliente o código" aria-label="Buscar por cliente o código" value="${esc(busca)}"><div class="of-op tres" id="cz-f">${[['VIGENTE', 'Sin usar'], ['USADA', 'Usadas'], ['VENCIDA', 'Vencidas']].map(([k, t]) => `<button type="button" data-cf="${k}" aria-pressed="${k === fil}" class="${k === fil ? 'on' : ''}">${t} ${mias.filter((x) => x.estado === k).length}</button>`).join('')}</div><div id="cz-l"></div>` : lista.length ? `<div class="pv-l">${lista.map((o) => { const e = estado(o); return `<button type="button" class="pv-f of-f" data-o="${o.id}"><span class="of-d" style="--c:${RAR[o.rareza][1]}">${esc(o.descuento || '%')}</span><span class="pv-n"><b>${esc(o.titulo)}</b><small class="muted">${esc(o.local)} · hasta el ${fch(o.hasta)}</small><small><span class="of-e ${e[1]}">${e[0]}</span> ${o.cazadas}${o.cupo != null ? ` de ${o.cupo}` : ''} ${o.cazadas === 1 && o.cupo == null ? 'cazada' : 'cazadas'} · ${o.usadas} ${o.usadas === 1 ? 'usada' : 'usadas'}</small><small class="muted">${o.ver_m ? `Aparece a ${o.ver_m}\u00a0m` : 'Se ve siempre'} · se caza a ${o.radio_m}\u00a0m${o.usar_hasta ? ` · para usar hasta el ${fch(o.usar_hasta)}` : ''}</small></span><span class="lgt-fl" aria-hidden="true">›</span></button>`; }).join('')}</div>` : `<div class="card lgt-fin">${VIC.svg('premio', 72)}<h2>${ver === 'activas' ? 'No hay ofertas en el mapa' : 'Nada por acá'}</h2>${ver === 'activas' && edita ? '<p class="muted">Creá la primera con el botón de arriba.</p>' : ''}</div>`}
        <div class="pv-l"><button type="button" class="pv-f" id="of-qr">${VIC.svg('qr', 42)}<span class="pv-n"><b>QR y link para los clientes</b><small class="muted">Para la mesa, el mostrador o Instagram</small></span><span class="lgt-fl" aria-hidden="true">›</span></button>
          <a class="pv-f" href="/cazar?prueba" target="_blank" rel="noopener">${VIC.svg('celular', 42)}<span class="pv-n"><b>Probar como cliente</b><small class="muted">Te movés tocando el mapa. No gasta ofertas</small></span><span class="lgt-fl" aria-hidden="true">›</span></a>
          ${edita && !sinLugar.length ? `<button type="button" class="pv-f" id="of-ub">${VIC.svg('pin', 42)}<span class="pv-n"><b>Ubicación de los locales</b></span><span class="lgt-fl" aria-hidden="true">›</span></button>` : ''}</div>`;
      $$('[data-suc]').forEach((b) => (b.onclick = () => { suc = b.dataset.suc; pintar(); })); $$('.of [data-v]').forEach((b) => (b.onclick = (e) => { e.preventDefault(); ver = b.dataset.v; pintar(); }));
      if (ver === 'cazadas') {
        const listar = () => {
          const q = busca.trim().toLowerCase(), v = mias.filter((x) => (q ? `${x.cliente} ${x.codigo}`.toLowerCase().includes(q) : x.estado === fil)); // al buscar, mira en todas
          $('#cz-l').innerHTML = v.length ? `<div class="pv-l">${v.map((x) => `<div class="pv-f of-f cz"><span class="of-d" style="--c:${RAR[x.rareza][1]}">${esc(x.descuento || '%')}</span><span class="pv-n"><b>${esc(x.cliente)}</b><small>${esc(x.titulo)} · ${esc(x.local)}</small><small class="muted">Código <b class="cz-c">${esc(x.codigo)}</b> · cazada el ${fch(x.creado_en)}</small><small>${x.estado === 'USADA' ? `<span class="of-e viva">Usada</span> el ${fch(x.usado_en)}${x.usada_en ? ` en ${esc(x.usada_en)}` : ''}${x.usada_por ? ` · la marcó ${esc(x.usada_por)}` : ''}` : x.estado === 'VENCIDA' ? `<span class="of-e">Venció</span> el ${fch(x.vence)}` : `<span class="of-e prog">Sin usar</span> vale hasta el ${fch(x.vence)}`}</small></span>${x.estado === 'VIGENTE' ? `<button type="button" class="btn cz-u" data-usar="${x.id}">Dar como utilizada</button>` : x.estado === 'USADA' ? `<button type="button" class="btn sec cz-u" data-deshacer="${x.id}">Deshacer</button>` : ''}</div>`).join('')}</div>` : `<div class="card lgt-fin">${VIC.svg('premio', 72)}<h2>${q ? 'Nadie coincide' : fil === 'VIGENTE' ? 'No hay ofertas sin usar' : fil === 'USADA' ? 'Todavía no se usó ninguna' : 'No venció ninguna'}</h2></div>`;
          $$('[data-usar]').forEach((b) => (b.onclick = () => usar(mias.find((x) => x.id === Number(b.dataset.usar)), recargar))); $$('[data-deshacer]').forEach((b) => (b.onclick = () => deshacer(mias.find((x) => x.id === Number(b.dataset.deshacer)), recargar)));
        };
        $('#cz-b').oninput = (e) => { busca = e.target.value; listar(); }; $$('[data-cf]').forEach((b) => (b.onclick = () => { fil = b.dataset.cf; busca = ''; pintar(); })); listar();
      }
      if ($('#of-n')) $('#of-n').onclick = () => editar(null, recargar); if ($('#of-ub')) $('#of-ub').onclick = () => ubicar(recargar); $('#of-qr').onclick = qr;
      $$('[data-o]').forEach((b) => (b.onclick = () => abrir(d.ofertas.find((o) => o.id === Number(b.dataset.o)), recargar)));
      if ($('#of-mapa')) { const m = nuevoMapa($('#of-mapa'), vivas[0]); vivas.forEach((o) => L.marker([o.lat, o.lng], { icon: pin(RAR[o.rareza][1]), title: o.titulo }).addTo(m).on('click', () => abrir(o, recargar))); d.locales.filter((x) => x.lat != null).forEach((x) => L.marker([x.lat, x.lng], { icon: L.divIcon({ className: '', html: `<img class="of-loc" src="${/galp/i.test(x.nombre) ? '/logo.png' : '/gato.png'}" alt="${esc(nom(x.nombre))}">`, iconSize: [38, 38] }), interactive: false }).addTo(m)); m.fitBounds([...vivas, ...d.locales.filter((x) => x.lat != null)].map((x) => [x.lat, x.lng]), { padding: [36, 36], maxZoom: 16 }); }
    };
    const recargar = async () => { [d, caz] = await Promise.all([api('/api/caza/ofertas'), adm ? api('/api/caza/capturas') : []]); if ($('#of-c')) pintar(); };
    if (suc && !d.locales.some((x) => String(x.id) === String(suc))) suc = ''; pintar();
  }

  // Dar como utilizada: misma validación que la caja (vigencia, local y una sola vez)
  function usar(x, listo) {
    const { api, toast, menuHoja } = C, locs = d.locales.filter((l) => x.sucursal_id == null || l.id === x.sucursal_id);
    menuHoja(`${x.cliente}: ${[x.descuento, x.titulo].filter(Boolean).join(' · ')}`, [...locs.map((l) => ['ok', locs.length > 1 ? `Sí, la usó en ${nom(l.nombre)}` : 'Sí, darla como utilizada', `Código ${x.codigo}`, async () => { try { await api(`/api/coins/cupones/${encodeURIComponent(x.codigo)}/usar`, { method: 'POST', body: { sucursal_id: l.id } }); toast('Marcada como utilizada'); } catch (e) { toast(e.message, true); } listo(); }]), ['flechas', 'No, dejarla sin usar', '', () => {}]], x.descripcion || '');
  }
  function deshacer(x, listo) {
    const { api, toast, menuHoja } = C;
    menuHoja(`¿${x.cliente} no la usó?`, [['flechas', 'Sí, volver a dejarla sin usar', x.coins ? `Se le quitan los ${x.coins} vinilos de regalo` : 'Va a poder usar el código', async () => { try { await api(`/api/caza/capturas/${x.id}/deshacer`, { method: 'POST' }); toast('Quedó sin usar'); } catch (e) { toast(e.message, true); } listo(); }], ['ok', 'No, está bien', '', () => {}]]);
  }

  function abrir(o, listo) {
    const { api, toast, menuHoja, puede, modal, esc, closeModal } = C, ops = [];
    ops.push(['persona', 'Quiénes la cazaron', `${o.cazadas} ${o.cazadas === 1 ? 'cazada' : 'cazadas'}, ${o.usadas} ${o.usadas === 1 ? 'usada' : 'usadas'}`, async () => {
      const l = await api(`/api/caza/ofertas/${o.id}/capturas`), m = modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><h2>${esc(o.titulo)}</h2>${l.length ? `<div class="pv-l">${l.map((x) => `<div class="pv-f"><span class="pv-n"><b>${esc(x.cliente)}</b><small class="muted">${esc(x.codigo)} · cazada el ${fch(x.creado_en)}</small><small>${x.usado_en ? `Usada el ${fch(x.usado_en)}${x.sucursal ? ` en ${esc(nom(x.sucursal))}` : ''}` : new Date(x.vence) < new Date() ? 'Venció sin usarse' : `Vale hasta el ${fch(x.vence)}`}</small></span></div>`).join('')}</div>` : '<p class="muted">Todavía no la cazó nadie.</p>'}`); m.parentElement.classList.add('pv-hoja');
    }]);
    if (puede('coinsConfig') && (o.sucursal_id != null || !C.S.user.sucursales)) {
      const hacer = (f, t) => async () => { try { await f(); toast(t); listo(); } catch (e) { toast(e.message, true); } };
      ops.push(['lapiz', 'Cambiar', 'Texto, lugar, fechas y cantidad', () => editar(o, listo)]);
      ops.push(['etiqueta', 'Hacer otra igual', 'Copia los datos para una oferta nueva', () => editar({ ...o, usar_hasta: null, id: null, cazadas: 0, usadas: 0, desde: new Date().toISOString(), hasta: new Date(Date.now() + 7 * 864e5).toISOString(), activa: true }, listo)]);
      ops.push(['llave', o.activa ? 'Pausar' : 'Volver a activar', o.activa ? 'Deja de verse en el mapa' : 'Vuelve al mapa', hacer(() => api(`/api/caza/ofertas/${o.id}`, { method: 'PUT', body: { activa: !o.activa } }), o.activa ? 'Oferta pausada' : 'Oferta activa')]);
      ops.push(['tacho', 'Borrar', 'Los códigos ya cazados siguen valiendo', () => menuHoja(`¿Borrar "${o.titulo}"?`, [['tacho', 'Sí, borrar', '', hacer(() => api(`/api/caza/ofertas/${o.id}`, { method: 'DELETE' }), 'Oferta borrada')], ['flechas', 'No, dejarla', '', () => {}]])]);
    }
    menuHoja([o.descuento, o.titulo].filter(Boolean).join(' · '), ops);
  }

  function editar(o, listo) {
    const { api, modal, closeModal, esc, toast, $, $$, S } = C, nueva = !o || !o.id, locs = d.locales, unico = S.user.sucursales && locs.length === 1;
    o = o || { sucursal_id: suc ? Number(suc) : unico || S.user.sucursales ? locs[0].id : null, titulo: '', descuento: '', descripcion: '', rareza: 'COMUN', radio_m: 60, ver_m: 300, cupo: null, coins: 0, dias_uso: 7, desde: new Date().toISOString(), hasta: new Date(Date.now() + 7 * 864e5).toISOString(), activa: true, lat: null, lng: null };
    const base = () => { const l = locs.find((x) => x.id === Number(sel)) || locs.find((x) => x.lat != null); return l && l.lat != null ? l : d.centro; }; let sel = o.sucursal_id, p = o.lat != null ? { lat: o.lat, lng: o.lng } : null, movido = !!p, rar = o.rareza;
    const m = modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><h2>${nueva ? 'Nueva oferta' : 'Cambiar oferta'}</h2><form id="of-f" class="of-form">
      <label>¿En qué local se usa?</label><div class="of-op" id="of-l">${[...locs.map((x) => [x.id, nom(x.nombre)]), ...(S.user.sucursales ? [] : [['', 'En los dos']])].map(([k, t]) => `<button type="button" data-l="${k}" aria-pressed="${String(k) === String(sel ?? '')}" class="${String(k) === String(sel ?? '') ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>
      <label for="of-d">Lo que se lee grande</label><input id="of-d" maxlength="20" value="${esc(o.descuento || '')}" placeholder="Ej.: 2x1, 30% OFF, REGALO">
      <label for="of-t">¿En qué?</label><input id="of-t" maxlength="80" required value="${esc(o.titulo)}" placeholder="Ej.: PINTA DE CERVEZA">
      <label for="of-de">Condiciones (opcional)</label><input id="of-de" maxlength="250" value="${esc(o.descripcion || '')}" placeholder="Ej.: de martes a jueves, consumiendo en el salón">
      <label>¿Dónde la escondés?</label><p class="muted of-ay">Tocá el mapa o arrastrá el punto. El círculo rojo es desde dónde se caza. El azul, desde dónde se ve.</p><div id="of-m" class="of-mapa"></div><button type="button" class="btn sec sm" id="of-aqui">Usar mi ubicación</button>
      <label for="of-v">¿A cuántos metros aparece en el mapa?</label><div class="of-op of-ver"><input id="of-v" type="number" min="15" max="5000" inputmode="numeric" value="${o.ver_m ?? ''}" placeholder="Siempre" aria-describedby="of-vt">${[100, 300, 500, 1000].map((x) => `<button type="button" data-ver="${x}">${x} m</button>`).join('')}<button type="button" data-ver="">Siempre</button></div>
      <label for="of-r">¿A cuántos metros se puede cazar?</label><div class="of-op of-ver"><input id="of-r" type="number" min="15" max="500" required inputmode="numeric" value="${o.radio_m}">${[30, 60, 100, 200].map((x) => `<button type="button" data-caz="${x}">${x} m</button>`).join('')}</div><p class="muted of-ay" id="of-vt" style="margin-top:8px"></p>
      <label>¿Qué tan especial es?</label><div class="of-op tres" id="of-ra">${Object.entries(RAR).map(([k, [t, c]]) => `<button type="button" data-r="${k}" style="--c:${c}" aria-pressed="${k === rar}" class="${k === rar ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="of-2"><div><label for="of-de1">Desde</label><input id="of-de1" type="datetime-local" required value="${aLocal(o.desde)}"></div><div><label for="of-ha">Hasta</label><input id="of-ha" type="datetime-local" required value="${aLocal(o.hasta)}"></div></div>
      <div class="of-2"><div><label for="of-cu">¿Cuántas hay?</label><input id="of-cu" type="number" min="1" inputmode="numeric" value="${o.cupo ?? ''}" placeholder="Sin límite"></div><div><label for="of-di">Días para usarla</label><input id="of-di" type="number" min="1" max="90" inputmode="numeric" value="${o.dias_uso}"></div></div>
      <label for="of-uh">O usarla hasta una fecha fija (opcional)</label><input id="of-uh" type="date" value="${o.usar_hasta ? new Date(o.usar_hasta).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }) : ''}"><p class="muted of-ay">Si ponés una fecha, vale hasta ese día a las 23:59 y no se cuentan los días.</p>
      <label for="of-co">Vinilos de regalo al usarla</label><input id="of-co" type="number" min="0" inputmode="numeric" value="${o.coins}">
      <p class="bad" id="of-er" role="alert"></p><button class="btn lgt-ok">${nueva ? 'Esconder la oferta' : 'Guardar'}</button></form>`);
    m.parentElement.classList.add('pv-hoja');
    p = p || { lat: base().lat, lng: base().lng }; const mp = nuevoMapa($('#of-m', m), p, 16, { zoomSnap: .25 }), mk = L.marker([p.lat, p.lng], { draggable: true, icon: pin(RAR[rar][1]) }).addTo(mp), ci = L.circle([p.lat, p.lng], { radius: o.radio_m, color: '#c0221f', weight: 2, fillOpacity: .12, interactive: false }).addTo(mp), cv = L.circle([p.lat, p.lng], { radius: 1, color: '#1f6fb2', weight: 2, dashArray: '6 6', fillOpacity: .05, interactive: false });
    const poner = (la, ln, ver2 = false) => { p = { lat: la, lng: ln }; mk.setLatLng([la, ln]); ci.setLatLng([la, ln]); cv.setLatLng([la, ln]); if (ver2) mp.setView([la, ln], 17); };
    mp.on('click', (e) => { movido = true; poner(e.latlng.lat, e.latlng.lng); }); mk.on('drag', () => { movido = true; const x = mk.getLatLng(); p = { lat: x.lat, lng: x.lng }; ci.setLatLng(x); cv.setLatLng(x); }); setTimeout(() => mp.invalidateSize(), 250);
    $('#of-aqui', m).onclick = () => navigator.geolocation ? navigator.geolocation.getCurrentPosition((x) => { movido = true; poner(x.coords.latitude, x.coords.longitude, true); }, () => toast('No pudimos ver tu ubicación. Marcá el lugar en el mapa.', true), { enableHighAccuracy: true, timeout: 15000 }) : toast('Este navegador no da la ubicación', true);
    const radios = (encuadra = true) => {
      const ve = Number($('#of-v', m).value) || null, ca = Number($('#of-r', m).value) || 0, mal = ve && ve < ca; ci.setRadius(Math.max(1, ca)); if (ve) cv.setRadius(ve).addTo(mp); else cv.remove(); if (encuadra) mp.fitBounds((ve && ve > ca ? cv : ci).getBounds(), { padding: [12, 12], maxZoom: 17 });
      $$('[data-ver]', m).forEach((b) => { const on = b.dataset.ver === String(ve || ''); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); $$('[data-caz]', m).forEach((b) => { const on = Number(b.dataset.caz) === ca; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      $('#of-vt', m).textContent = mal ? `Tiene que verse antes de poder cazarla: poné ${ca} metros o más arriba.` : ve ? `Aparece en el mapa a ${ve} metros y se caza a ${ca}.` : `Se ve siempre en el mapa y se caza a ${ca} metros.`; $('#of-vt', m).classList.toggle('bad', !!mal);
    };
    $('#of-v', m).oninput = $('#of-r', m).oninput = () => radios(); $$('[data-ver]', m).forEach((b) => (b.onclick = () => { $('#of-v', m).value = b.dataset.ver; radios(); })); $$('[data-caz]', m).forEach((b) => (b.onclick = () => { $('#of-r', m).value = b.dataset.caz; radios(); })); radios(false); setTimeout(() => radios(), 300);
    const elegir = (q, k, v) => $$(q, m).forEach((b) => { const on = b.dataset[k] === String(v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $$('[data-l]', m).forEach((b) => (b.onclick = () => { sel = b.dataset.l ? Number(b.dataset.l) : null; elegir('[data-l]', 'l', b.dataset.l); if (!movido) { const x = base(); poner(x.lat, x.lng, true); } }));
    $$('[data-r]', m).forEach((b) => (b.onclick = () => { rar = b.dataset.r; elegir('[data-r]', 'r', rar); mk.setIcon(pin(RAR[rar][1])); }));
    $('#of-f', m).onsubmit = async (e) => {
      e.preventDefault(); const v = (q) => $(q, m).value, b = $('.lgt-ok', m); b.disabled = true; $('#of-er', m).textContent = '';
      try { await api(nueva ? '/api/caza/ofertas' : `/api/caza/ofertas/${o.id}`, { method: nueva ? 'POST' : 'PUT', body: { sucursal_id: sel, titulo: v('#of-t').trim(), descuento: v('#of-d').trim(), descripcion: v('#of-de').trim(), lat: p.lat, lng: p.lng, radio_m: Number(v('#of-r')), ver_m: v('#of-v') || null, rareza: rar, desde: new Date(v('#of-de1')), hasta: new Date(v('#of-ha')), cupo: v('#of-cu'), dias_uso: v('#of-di'), usar_hasta: v('#of-uh') || null, coins: v('#of-co'), activa: o.activa } }); closeModal(); toast(nueva ? 'Oferta escondida en el mapa' : 'Oferta guardada'); listo(); }
      catch (x) { $('#of-er', m).textContent = x.message; b.disabled = false; }
    };
  }

  function ubicar(listo) {
    const { api, modal, closeModal, esc, toast, $, $$ } = C, locs = d.locales; let sel = (locs.find((x) => x.lat == null) || locs[0]).id, p;
    const m = modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><h2>¿Dónde está el local?</h2><div class="of-form"><div class="of-op" id="ub-l">${locs.map((x) => `<button type="button" data-l="${x.id}">${esc(nom(x.nombre))}</button>`).join('')}</div><p class="muted of-ay">Tocá el mapa justo en la puerta.</p><div id="ub-m" class="of-mapa"></div><button type="button" class="btn sec sm" id="ub-a">Estoy en el local: usar mi ubicación</button><button type="button" class="btn lgt-ok" id="ub-ok">Guardar</button></div>`); m.parentElement.classList.add('pv-hoja');
    const mp = nuevoMapa($('#ub-m', m), d.centro, 15), mk = L.marker([d.centro.lat, d.centro.lng], { draggable: true, icon: pin('#c0221f', '') }).addTo(mp); setTimeout(() => mp.invalidateSize(), 250);
    const poner = (x, z) => { p = { lat: x.lat, lng: x.lng }; mk.setLatLng([p.lat, p.lng]); if (z) mp.setView([p.lat, p.lng], z); }; mp.on('click', (e) => poner(e.latlng)); mk.on('dragend', () => poner(mk.getLatLng()));
    const el = () => { $$('[data-l]', m).forEach((b) => b.classList.toggle('on', Number(b.dataset.l) === sel)); const x = locs.find((y) => y.id === sel); poner(x.lat != null ? x : d.centro, x.lat != null ? 17 : 15); if (x.lat == null) p = null; }; el(); $$('[data-l]', m).forEach((b) => (b.onclick = () => { sel = Number(b.dataset.l); el(); }));
    $('#ub-a', m).onclick = () => navigator.geolocation && navigator.geolocation.getCurrentPosition((x) => poner({ lat: x.coords.latitude, lng: x.coords.longitude }, 18), () => toast('No pudimos ver tu ubicación', true), { enableHighAccuracy: true, timeout: 15000 });
    $('#ub-ok', m).onclick = async () => { if (!p) return toast('Tocá el mapa para marcar el local', true); try { await api(`/api/caza/locales/${sel}`, { method: 'PUT', body: p }); const x = locs.find((y) => y.id === sel); Object.assign(x, p); toast(`${nom(x.nombre)} guardado`); const falta = locs.find((y) => y.lat == null); if (falta) { sel = falta.id; el(); } else { closeModal(); listo(); } } catch (e) { toast(e.message, true); } };
  }

  async function qr() {
    const { api, modal, $, toast } = C, r = await api('/api/caza/qr'), m = modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><h2>Cazador de ofertas</h2><div class="of-qr">${r.qr}</div><p class="of-lk">${link()}</p><button class="btn lgt-ok" id="qr-c">Copiar el link</button><button class="btn sec lgt-ok" id="qr-i" style="margin-top:8px">Imprimir cartel</button>`); m.parentElement.classList.add('pv-hoja');
    $('#qr-c', m).onclick = async () => { try { await navigator.clipboard.writeText(link()); toast('Link copiado'); } catch (_) { toast('No se pudo copiar: mantené apretado el link', true); } };
    $('#qr-i', m).onclick = () => { const w = window.open('', '_blank'); if (!w) return toast('Permití las ventanas emergentes para imprimir', true); w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Cazador de ofertas</title><style>@page{size:A4;margin:18mm}body{font-family:Arial,sans-serif;text-align:center;color:#0f3557;margin:0}h1{font-size:64px;line-height:1;margin:10mm 0 4mm}p{font-size:24px;margin:0 0 8mm}svg{width:115mm;height:115mm}.l{display:flex;justify-content:center;gap:8mm}.l img{height:26mm}small{font-size:18px}</style></head><body><div class="l"><img src="${location.origin}/gato.png"><img src="${location.origin}/logo.png"></div><h1>CAZÁ TU OFERTA</h1><p>Escaneá, caminá por Junín y atrapá descuentos<br>de Vinilo Bar y El Galpón.</p>${r.qr}<br><small>${link()}</small></body></html>`); w.document.close(); w.onload = () => w.print(); };
  }
  window.OFERTAS = { vista };
})();
