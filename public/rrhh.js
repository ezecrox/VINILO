/* VINILO APP — Recursos Humanos: portada, horas, solicitudes, sueldos, legajos y consumos del personal. Se carga al entrar. */
(function () {
  let C, $, $$, esc, api, puede, S, toast, modal, closeModal, hm, fmtDia, fmtN, fmtFecha, pesos2, hoyISO, descargarExcel, menuHoja, chipsLoc, diaSem, addDias;
  const init = (c) => { C = c; ({ $, $$, esc, api, puede, S, toast, modal, closeModal, hm, fmtDia, fmtN, fmtFecha, pesos2, hoyISO, descargarExcel, menuHoja, chipsLoc, diaSem, addDias } = c); };
  const nor = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const hash = () => new URLSearchParams(location.hash.split('?')[1] || '');
  const pl = (n, uno, mas) => `${fmtN(n)} ${n === 1 ? uno : mas}`;
  const COL = ['#c3e3cd', '#bfdcee', '#f8c9a0', '#fbe0a0', '#d9cdf0', '#f8cfd6'];
  const cara = (n) => { const p = String(n || '?').trim().split(/\s+/); let h = 0; for (const c of String(n)) h = (h * 31 + c.charCodeAt(0)) % 997; return `<span class="rh-av" style="--c:${COL[h % COL.length]}" aria-hidden="true">${esc(((p[0] || '?')[0] + ((p[1] || '')[0] || '')).toUpperCase())}</span>`; };
  const SOL = { ADELANTO: 'dinero', VACACIONES: 'playa', EXAMEN: 'libro', ENFERMEDAD: 'enfermo', MATRIMONIO: 'regalo', NACIMIENTO: 'persona', FALLECIMIENTO: 'sobre', MUDANZA: 'OTROS', TRAMITE: 'lista', OTRO: 'lapiz' };
  const sucN = (n) => String(n || '').replace(/^VINILO\s+/i, '').replace(/GALPON/i, 'GALPÓN');
  const chips = (l, sel, attr) => `<div class="lgt-cats">${l.map(([k, t, ico, c]) => `<button ${attr}="${esc(k)}" class="${ico ? '' : 'rh-sin'} ${k === sel ? 'on' : ''}" aria-pressed="${k === sel}" style="--c:${c || '#e6ddcd'}">${ico ? VIC.svg(ico, 30) : ''}${esc(t)}</button>`).join('')}</div>`;
  const vacio = (ico, t, s = '', b = '') => `<div class="card lgt-fin">${VIC.svg(ico, 72)}<h2>${t}</h2>${s ? `<p class="muted">${s}</p>` : ''}${b}</div>`;
  const cab = (t, d = '') => `<div class="pv-cab"><h1>${t}</h1>${d}</div>`;
  const mas = '<button type="button" class="pv-redondo" id="rh-mas" aria-label="Más opciones">⋯</button>';
  const err = (e) => toast(e.message, true);
  // Meses: ◀ diciembre 2026 ▶
  const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const pasoMes = (m, n) => { const [y, x] = m.split('-').map(Number), d = new Date(y, x - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const nomMes = (m) => { const [y, x] = m.split('-').map(Number); return `${MES[x - 1]} ${y}`; };
  const selMes = (m) => `<div class="rh-mes"><button type="button" data-mm="-1" aria-label="Mes anterior">‹</button><b>${nomMes(m)}</b><button type="button" data-mm="1" aria-label="Mes siguiente" ${m >= hoyISO().slice(0, 7) ? 'disabled' : ''}>›</button></div>`;

  // =====================================================================
  // PORTADA
  // =====================================================================
  async function portada(main) {
    const v = (id) => C.visible(id);
    const EQ = [['programacion', 'Armar la semana', 'Quién trabaja y a qué hora', '#c3e3cd'], ['horas', 'Ver las horas', 'Lo que fichó cada uno', '#bfdcee'], ['solicitudes', 'Responder pedidos', 'Adelantos, vacaciones y licencias', '#f8cfd6'], ['sueldos', 'Liquidar sueldos', 'Calcular, cerrar y pagar', '#fbe0a0'], ['legajos', 'Legajos', 'Datos y documentos', '#d9cdf0'], ['postulaciones', 'Postulaciones', 'Gente que quiere trabajar', '#f8c9a0']].filter(([id]) => v(id));
    const MIO = [['fichar', 'Fichar', 'Entrada y salida con el QR', '#c3e3cd'], ['mis-horas', 'Mis horas', 'Tus días y lo que trabajaste', '#bfdcee'], ['mis-solicitudes', 'Pedir algo', 'Adelanto, vacaciones o licencia', '#f8cfd6'], ['mis-recibos', 'Mis recibos', 'Lo que cobraste', '#fbe0a0'], ['mis-consumos', 'Mis consumos', 'Lo que se cargó a tu cuenta', '#f8c9a0'], ['mi-legajo', 'Mi legajo', 'Tus datos y documentos', '#d9cdf0']].filter(([id]) => v(id));
    const tiles = (l) => `<div class="lgt-acc">${l.map(([id, t, s, c]) => `<a href="#/${id}" style="--c:${c}">${VIC.svg(VIC.mod(id), 64)}<b>${t}</b><small>${s}</small></a>`).join('')}</div>`;
    const filas = (l) => `<div class="pv-l lgt-mas">${l.map(([id, t, s]) => `<a class="pv-f" href="#/${id}">${VIC.svg(VIC.mod(id), 42)}<span class="pv-n"><b>${t}</b><small class="muted">${s}</small></span><span class="lgt-fl" aria-hidden="true">›</span></a>`).join('')}</div>`;
    const jefe = EQ.length > 0;
    main.innerHTML = `<div class="pv lgt rh">${cab('Recursos Humanos')}${jefe ? `<div id="rh-at"></div><h3 class="pv-h">El equipo</h3>${tiles(EQ)}<div id="rh-hoy"></div>${v('consumos-personal') ? filas([['consumos-personal', 'Consumo del personal', 'Lo que cada uno cargó a su cuenta']]) : ''}` : ''}
      ${MIO.length ? `<h3 class="pv-h">Lo mío</h3>${jefe ? filas(MIO) : tiles(MIO)}` : ''}</div>`;
    if (!jefe) return;
    const nada = () => null, hoy = hoyISO(), p = (id, u) => (v(id) ? api(u).catch(nada) : null);
    const [sol, leg, pos, hor, liq, pro] = await Promise.all([p('solicitudes', '/api/solicitudes?todas=1&estado=PENDIENTE'), p('legajos', '/api/legajos'), p('postulaciones', '/api/postulaciones'), p('horas', `/api/horas?desde=${addDias(hoy, -7)}&hasta=${addDias(hoy, -1)}`), p('sueldos', '/api/sueldos/liquidaciones'), p('programacion', `/api/programacion?desde=${hoy}&hasta=${hoy}`)]);
    if (!$('#rh-at')) return;
    const A = [], gente = (l) => [...new Set(l)].slice(0, 3).join(', ') + (new Set(l).size > 3 ? ` y ${new Set(l).size - 3} más` : '');
    if (sol && sol.solicitudes.length) A.push(['sobre', pl(sol.solicitudes.length, 'pedido sin responder', 'pedidos sin responder'), gente(sol.solicitudes.map((x) => x.empleado)), '#/solicitudes']);
    if (hor) { const m = hor.empleados.filter((e) => e.incompletas); if (m.length) A.push(['reloj', pl(m.reduce((t, e) => t + e.incompletas, 0), 'jornada con una fichada de menos', 'jornadas con una fichada de menos'), `${gente(m.map((e) => e.usuario || e.nombre))} · últimos 7 días`, '#/horas?f=inc']); }
    if (liq) { const b = liq.filter((l) => l.estado === 'BORRADOR'), c = liq.filter((l) => l.estado === 'CERRADA' && l.pagados < l.empleados); b.slice(0, 2).forEach((l) => A.push(['dinero', `${l.nombre || 'Liquidación'}: falta cerrarla`, `${pl(l.empleados, 'empleado', 'empleados')} · ${pesos2(l.neto)}`, `#/sueldos?id=${l.id}`])); c.slice(0, 2).forEach((l) => A.push(['dinero', `${l.nombre || 'Liquidación'}: ${pl(l.empleados - l.pagados, 'pago pendiente', 'pagos pendientes')}`, `${l.pagados} de ${l.empleados} pagados`, `#/sueldos?id=${l.id}`])); }
    if (pos) { const n = pos.postulaciones.filter((x) => x.estado === 'NUEVA'); if (n.length) A.push(['persona', pl(n.length, 'postulación nueva', 'postulaciones nuevas'), gente(n.map((x) => x.nombre)), '#/postulaciones']); }
    if (leg) { const en30 = addDias(hoy, 30), ac = leg.legajos.filter((l) => l.activo), ve = ac.filter((l) => l.datos.manipulador_vence && l.datos.manipulador_vence <= en30), inc = ac.filter((l) => l.completo < 100 && l.rol !== 'ADMIN');
      if (ve.length) A.push(['ficha', pl(ve.length, 'carnet de manipulador vencido o por vencer', 'carnets de manipulador vencidos o por vencer'), gente(ve.map((l) => l.nombre)), '#/legajos?f=carnet']);
      if (inc.length) A.push(['ficha', pl(inc.length, 'legajo sin completar', 'legajos sin completar'), 'Podés pedirles que lo terminen', '#/legajos?f=incompletos']); }
    $('#rh-at').innerHTML = A.length ? `<h3 class="pv-h">Para atender</h3><div class="pv-l">${A.map(([i, t, s, h]) => `<a class="pv-f" href="${h}">${VIC.svg(i, 42)}<span class="pv-n"><b>${esc(t)}</b><small class="muted">${esc(s)}</small></span><span class="btn sec sm">Ver</span></a>`).join('')}</div>` : '';
    if (pro) {
      const nom = new Map(pro.empleados.map((e) => [e.id, e.nombre])), T = [...pro.turnos].sort((a, b) => String(a.hora_desde || '99').localeCompare(String(b.hora_desde || '99')));
      const lic = [...new Map(pro.licencias.filter((l) => l.estado === 'APROBADA').map((l) => [l.usuario_id, l])).values()];
      $('#rh-hoy').innerHTML = `<h3 class="pv-h">Hoy trabajan <i>${new Set(T.map((t) => t.usuario_id)).size}</i></h3>${T.length ? `<div class="rh-hoy">${T.map((t) => `<a href="#/programacion">${cara(nom.get(t.usuario_id))}<span><b>${esc(nom.get(t.usuario_id) || '')}</b><small>${esc(sucN(t.sucursal))} · ${C.horario(t)}</small></span></a>`).join('')}</div>` : '<div class="pv-l"><a class="pv-f" href="#/programacion">' + VIC.svg('calendario', 42) + '<span class="pv-n"><b>Nadie programado para hoy</b><small class="muted">Armá la semana y cada uno ve sus días en su celular</small></span><span class="btn sec sm">Armar</span></a></div>'}
        ${lic.length ? `<p class="muted">De licencia: ${lic.map((l) => `${esc(nom.get(l.usuario_id) || '')} (${esc(l.tipo_nombre.toLowerCase())})`).join(', ')}</p>` : ''}`;
    }
  }

  // =====================================================================
  // SOLICITUDES DEL PERSONAL
  // =====================================================================
  async function solicitudes(main) {
    const h = hash(), [tipos, aus] = await Promise.all([api('/api/solicitudes/tipos'), api('/api/solicitudes-ausencias')]); let est = 'PENDIENTE', tipo = '', q = '', todas = [];
    main.innerHTML = `<div class="pv lgt rh"><div class="pv-cab"><h1>Pedidos del personal</h1><input id="sg-q" class="pv-q" type="search" placeholder="Buscar empleado" aria-label="Buscar empleado" autocomplete="off">${mas}</div><div id="sg-c"></div><div id="sg-l"><p class="muted">Cargando…</p></div>
      ${aus.length ? `<h3 class="pv-h">Van a faltar <small class="muted">próximos 60 días</small></h3><div class="pv-l">${aus.map((a) => `<div class="pv-f">${VIC.svg(SOL[a.tipo] || 'lapiz', 38)}<span class="pv-n"><b>${esc(a.empleado)}</b><small class="muted">${esc(a.tipo_nombre)} · ${fmtDia(a.desde)}${a.hasta !== a.desde ? ' al ' + fmtDia(a.hasta) : ''}</small></span></div>`).join('')}</div>` : ''}</div>`;
    const lista = () => todas.filter((x) => (!est || x.estado === est) && (!tipo || x.tipo === tipo) && (!q || nor(x.empleado).includes(q)));
    const pintar = () => {
      const n = (e) => todas.filter((x) => x.estado === e).length, usados = [...new Set(todas.map((x) => x.tipo))];
      $('#sg-c').innerHTML = chips([['PENDIENTE', `Sin responder ${n('PENDIENTE')}`, 'sobre', '#f8cfd6'], ['APROBADA', `Aprobados ${n('APROBADA')}`, 'ok', '#c3e3cd'], ['RECHAZADA', `Rechazados ${n('RECHAZADA')}`, 'aviso', '#f8c9a0'], ['', 'Todos', 'lista', '#e6ddcd']], est, 'data-e') + (usados.length > 1 ? chips([['', 'Todo tipo'], ...tipos.filter((t) => usados.includes(t.codigo)).map((t) => [t.codigo, t.nombre])], tipo, 'data-t') : '');
      const l = lista();
      $('#sg-l').innerHTML = l.length ? `<div class="rh-sol">${l.map((x) => { const mio = x.usuario_id === S.user.id, resp = x.estado === 'PENDIENTE' && !mio; return `<article class="card"><header>${VIC.svg(SOL[x.tipo] || 'lapiz', 46)}<div><b>${esc(x.empleado)}</b><small>${esc(x.tipo_nombre)}</small></div>${x.estado === 'PENDIENTE' ? '' : `<span class="badge sol-${x.estado}">${C.SOL_EST[x.estado]}</span>`}</header>
        <strong>${C.periodoSol(x)}</strong>${x.motivo ? `<p>${esc(x.motivo)}</p>` : ''}${x.respuesta ? `<p class="muted">Respuesta: ${esc(x.respuesta)}</p>` : ''}<footer><small class="muted">Pedido el ${fmtFecha(x.creado_en)}${x.archivos ? ` · ${pl(x.archivos, 'adjunto', 'adjuntos')}` : ''}</small><button class="btn ${resp ? '' : 'sec'} sm" data-ver="${x.id}">${resp ? 'Responder' : 'Ver'}</button></footer></article>`; }).join('')}</div>`
        : vacio('ok', est === 'PENDIENTE' && !q && !tipo ? 'Está todo respondido' : 'No hay pedidos así', est === 'PENDIENTE' && !q && !tipo ? 'Cuando alguien pida un adelanto, vacaciones o una licencia, aparece acá.' : 'Probá con otro filtro.');
      $$('[data-e]').forEach((b) => (b.onclick = () => { est = b.dataset.e; pintar(); })); $$('#sg-c [data-t]').forEach((b) => (b.onclick = () => { tipo = b.dataset.t; pintar(); }));
      $$('[data-ver]').forEach((b) => (b.onclick = () => C.verSolicitud(Number(b.dataset.ver), cargar)));
    };
    const cargar = async () => { todas = (await api('/api/solicitudes?todas=1')).solicitudes; if ($('#sg-c')) pintar(); };
    $('#sg-q').oninput = (e) => { q = nor(e.target.value.trim()); pintar(); };
    $('#rh-mas').onclick = () => menuHoja('Pedidos del personal', [['bajar', 'Descargar en Excel', 'Los que se ven con el filtro elegido', () => descargarExcel(`Solicitudes ${hoyISO()}.xlsx`, [{ nombre: 'Solicitudes', formatos: { 5: 'num', 6: 'pesos', 7: 'pesos' }, filas: [
      ['Id', 'Empleado', 'Tipo', 'Desde', 'Hasta', 'Dias', 'Monto', 'Monto aprobado', 'Estado', 'Motivo', 'Respuesta', 'Pedida', 'Resuelta por'],
      ...lista().map((x) => [x.id, x.empleado, x.tipo_nombre, x.desde || '', x.hasta || '', x.dias == null ? '' : Number(x.dias), x.monto == null ? '' : Number(x.monto), x.monto_aprobado == null ? '' : Number(x.monto_aprobado), C.SOL_EST[x.estado], x.motivo || '', x.respuesta || '', fmtFecha(x.creado_en), x.resuelto_por_nombre || ''])] }])]]);
    await cargar(); if (h.get('id')) C.verSolicitud(Number(h.get('id')), cargar);
  }

  // =====================================================================
  // HORAS DEL PERSONAL
  // =====================================================================
  const diasHtml = (dias, nomSuc) => `<div class="rh-dias">${dias.map((d) => `<div class="${d.incompleta ? 'inc' : ''}"><span><b>${diaSem(d.fecha)}</b> ${fmtDia(d.fecha).slice(0, 5)}</span><p>${d.tramos.map((t) => `${t.entrada} a ${t.salida || '<b class="bad">sin salida</b>'}${nomSuc ? ` <small class="muted">${esc(nomSuc(t.suc))}</small>` : ''}`).join('<br>')}</p><strong>${hm(d.minutos)}</strong></div>`).join('')}</div>`;
  async function horas(main) {
    const pre = C.presetsPeriodo(); let per = hash().get('f') === 'inc' ? 'ult7' : 'mes', soloInc = hash().get('f') === 'inc', q = '', datos = null, suc = localStorage.getItem('hs_suc') || '';
    pre.ult7 = [addDias(hoyISO(), -7), addDias(hoyISO(), -1)]; let [desde, hasta] = pre[per];
    main.innerHTML = `<div class="pv lgt rh"><div class="pv-cab"><h1>Horas del personal</h1><input id="hs-q" class="pv-q" type="search" placeholder="Buscar empleado" aria-label="Buscar empleado" autocomplete="off">${mas}</div><div id="hs-av"></div><div id="hs-loc"></div><div id="hs-per"></div>
      <div class="lgt-fe" id="hs-fe" hidden><label>Desde<input type="date" id="hs-d"></label><label>Hasta<input type="date" id="hs-h"></label></div><div id="hs-t"></div><div id="hs-l"><p class="muted">Cargando…</p></div></div>`;
    const nomSuc = (id) => { if (!id) return 'Sin local'; const x = (datos.sucursales || []).find((s) => s.id === Number(id)); return x ? sucN(x.nombre) : `Local ${id}`; };
    // Solo los tramos del local elegido (las horas cuentan para el local donde se fichó la entrada)
    const filtrar = (emps) => (!suc ? emps : emps.map((e) => {
      const dias = e.dias.map((d) => { const tr = d.tramos.filter((t) => String(t.suc || 0) === suc); return tr.length ? { ...d, tramos: tr, minutos: tr.reduce((a, t) => a + t.minutos, 0), incompleta: tr.some((t) => !t.salida) } : null; }).filter(Boolean);
      return { ...e, dias, minutos: dias.reduce((a, d) => a + d.minutos, 0), dias_trabajados: dias.filter((d) => d.minutos > 0).length, incompletas: dias.filter((d) => d.incompleta).length };
    }).filter((e) => e.dias.length));
    const conHoras = () => { const s = new Set(); for (const e of datos.empleados) for (const k of Object.keys(e.por_sucursal || {})) s.add(Number(k)); return [...s].sort((a, b) => (a || 999) - (b || 999)); };
    const nombre = (e) => e.usuario || e.nombre || '—';
    function relojes() {
      const rs = datos.relojes || [];
      const m = modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><h2>Relojes y locales</h2><p class="muted">Elegí en qué local está cada reloj. Las horas cuentan para el local donde se fichó la entrada. Los QR ya saben su local.</p>
        ${rs.length ? `<div class="pv-l rh-rel">${rs.map((r) => `<div class="pv-f">${VIC.svg(r.es_qr ? 'qr' : 'reloj', 40)}<span class="pv-n"><b>${esc(r.device_name || r.device_sn)}</b><small class="muted">${pl(r.fichadas, 'fichada', 'fichadas')}${r.ultima ? ` · última ${fmtFecha(r.ultima)}` : ''}</small></span>${r.es_qr ? `<span class="badge">${esc(nomSuc(r.sucursal_id))}</span>` : `<select data-rel="${esc(r.device_sn)}" aria-label="Local de ${esc(r.device_name || r.device_sn)}"><option value="">Elegir local</option>${datos.sucursales.map((s) => `<option value="${s.id}" ${s.id === r.sucursal_id ? 'selected' : ''}>${esc(sucN(s.nombre))}</option>`).join('')}</select>`}</div>`).join('')}</div>` : '<p>Todavía no fichó nadie, así que no hay relojes para asignar.</p>'}`); m.parentElement.classList.add('pv-hoja');
      $$('[data-rel]', m).forEach((s) => (s.onchange = async () => { try { await api('/api/horas/relojes', { method: 'POST', body: { device_sn: s.dataset.rel, sucursal_id: s.value ? Number(s.value) : null } }); toast('Local del reloj guardado'); await cargar(); } catch (e) { err(e); } }));
    }
    const sync = async (dias) => { try { await api('/api/horas/sincronizar', { method: 'POST', body: dias ? { dias } : {} }); toast('Trayendo las fichadas del reloj. Puede tardar un minuto.'); await cargar(); } catch (e) { err(e); } };
    function ficha(e) {
      const m = modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><div class="rh-fic">${cara(nombre(e))}<div><h2>${esc(nombre(e))}</h2><small class="muted">${fmtDia(desde)} al ${fmtDia(hasta)} · n.º de reloj ${esc(e.workno)}</small></div></div>
        ${e.usuario_id ? '' : '<div class="card hs-aviso">Este número de reloj no está cargado en ningún usuario. Cargalo en Usuarios para que se liquiden sus horas.</div>'}
        <div class="rh-3"><div><b>${hm(e.minutos)}</b><small>horas</small></div><div><b>${e.dias_trabajados}</b><small>días</small></div><div><b>${e.dias_trabajados ? hm(Math.round(e.minutos / e.dias_trabajados)) : '—'}</b><small>por día</small></div></div>${diasHtml([...e.dias].reverse(), conHoras().length > 1 || suc ? nomSuc : null)}`); m.parentElement.classList.add('pv-hoja');
    }
    const pintar = () => {
      const locs = conHoras(), op = [...new Set([...datos.sucursales.map((x) => x.id), ...locs])].filter((id) => id !== 0 || locs.includes(0)); if (suc && !op.map(String).includes(suc)) suc = '';
      const sinL = (datos.relojes || []).filter((r) => !r.sucursal_id && !r.es_qr), malo = datos.configurado && datos.ultimo && datos.ultimo.ok === false;
      $('#hs-av').innerHTML = `${sinL.length ? `<div class="card hs-aviso rh-av2">${VIC.svg('reloj', 40)}<span>${sinL.length === 1 ? `El reloj <b>${esc(sinL[0].device_name || sinL[0].device_sn)}</b> no tiene local.` : `${sinL.length} relojes no tienen local.`} Sus horas figuran como «Sin local».</span><button class="btn sm" id="hs-asig">Asignar</button></div>` : ''}${malo ? `<div class="card hs-aviso rh-av2">${VIC.svg('aviso', 40)}<span>El reloj no respondió la última vez: ${esc(datos.ultimo.detalle || '')}</span><button class="btn sm" id="hs-re">Reintentar</button></div>` : ''}${datos.sincronizando ? '<p class="muted">Trayendo las fichadas del reloj…</p>' : ''}`;
      if ($('#hs-asig')) $('#hs-asig').onclick = relojes; if ($('#hs-re')) $('#hs-re').onclick = () => sync();
      $('#hs-loc').innerHTML = op.length > 1 ? chipsLoc(op.map((id) => ({ id: id || '0', nombre: nomSuc(id) })), suc, 'data-l', true) : '';
      $('#hs-per').innerHTML = chips([['semana', 'Esta semana'], ['quincena', 'Quincena'], ['mes', 'Este mes'], ['mesAnt', 'Mes pasado'], ...(per === 'ult7' ? [['ult7', 'Últimos 7 días']] : []), ['otro', 'Elegir fechas']], per, 'data-p'); $('#hs-fe').hidden = per !== 'otro'; $('#hs-d').value = desde; $('#hs-h').value = hasta;
      const todos = filtrar(datos.empleados), tot = todos.reduce((a, e) => a + e.minutos, 0), inc = todos.filter((e) => e.incompletas), cols = !suc && locs.length > 1 ? locs : [], l = todos.filter((e) => (!soloInc || e.incompletas) && (!q || nor(nombre(e)).includes(q))).sort((a, b) => b.minutos - a.minutos);
      $('#hs-t').innerHTML = todos.length ? `<div class="rh-est"><div style="--c:#bfdcee">${VIC.svg('reloj', 34)}<b>${hm(tot)}</b><small>horas</small></div><div style="--c:#c3e3cd">${VIC.svg('a_clientes', 34)}<b>${todos.length}</b><small>${todos.length === 1 ? 'persona' : 'personas'}</small></div><button id="hs-i" class="${soloInc ? 'on' : ''}" aria-pressed="${soloInc}" style="--c:#f8c9a0">${VIC.svg('aviso', 34)}<b>${inc.reduce((a, e) => a + e.incompletas, 0)}</b><small>incompletas</small></button></div>${cols.length ? `<p class="muted">${cols.map((id) => `${esc(nomSuc(id))}: ${hm(todos.reduce((a, e) => a + ((e.por_sucursal || {})[id] || 0), 0))}`).join(' · ')}</p>` : ''}` : '';
      const mx = Math.max(1, ...l.map((e) => e.minutos));
      $('#hs-l').innerHTML = l.length ? `<div class="pv-l">${l.map((e) => `<button class="pv-f" data-w="${esc(e.workno)}">${cara(nombre(e))}<span class="pv-n"><b>${esc(nombre(e))}</b><small class="muted">${pl(e.dias_trabajados, 'día', 'días')}${e.incompletas ? ` · <span class="bad">${pl(e.incompletas, 'incompleta', 'incompletas')}</span>` : ''}${e.usuario_id ? '' : ' · <span class="bad">sin usuario</span>'}</small><i class="rh-b"><i style="width:${Math.round((e.minutos / mx) * 100)}%"></i></i></span><span class="lgt-c">${hm(e.minutos)}<i>h</i></span></button>`).join('')}</div>`
        : todos.length ? vacio('ok', soloInc ? 'No hay jornadas incompletas' : 'No hay nadie con ese nombre') : vacio('reloj', 'No hay fichadas en estas fechas', 'El personal ficha con el QR del local desde su celular, o con el reloj.', '<button class="btn" id="hs-qr">Preparar el QR</button>');
      if ($('#hs-qr')) $('#hs-qr').onclick = C.configFicharQR; if ($('#hs-i')) $('#hs-i').onclick = () => { soloInc = !soloInc; pintar(); };
      $$('[data-l]').forEach((b) => (b.onclick = () => { suc = b.dataset.l; try { localStorage.setItem('hs_suc', suc); } catch (_) { /* nada */ } pintar(); }));
      $$('[data-p]').forEach((b) => (b.onclick = () => { per = b.dataset.p; if (per !== 'otro') { [desde, hasta] = pre[per]; cargar().catch(err); } else pintar(); }));
      $$('[data-w]').forEach((b) => (b.onclick = () => ficha(l.find((e) => String(e.workno) === b.dataset.w))));
      clearTimeout(horas._t); if (datos.sincronizando) horas._t = setTimeout(() => { if (location.hash.startsWith('#/horas') && $('#hs-l')) cargar().then(() => { if (!datos.sincronizando && datos.ultimo && datos.ultimo.ok) toast(`Reloj al día: ${pl(datos.ultimo.creados, 'fichada nueva', 'fichadas nuevas')}`); }).catch(() => {}); }, 5000);
    };
    const cargar = async () => { datos = await api(`/api/horas?desde=${desde}&hasta=${hasta}`); if ($('#hs-l')) pintar(); };
    const excel = () => {
      const emps = filtrar(datos.empleados), locs = conHoras(), cols = !suc && locs.length > 1 ? locs : [], h = (m) => Math.round((m || 0) / 6) / 10, fmtR = { 3: 'entero' }; cols.forEach((_, i) => { fmtR[4 + i] = 'num'; }); fmtR[4 + cols.length] = 'num'; fmtR[5 + cols.length] = 'entero';
      descargarExcel(`Horas${suc ? ` ${nomSuc(Number(suc))}` : ''} ${desde} al ${hasta}.xlsx`, [{ nombre: 'Resumen', totales: true, formatos: fmtR, filas: [['Empleado', 'Nombre en reloj', 'N reloj', 'Días trabajados', ...cols.map((id) => `Horas ${nomSuc(id)}`), cols.length ? 'Horas total' : 'Horas', 'Jornadas incompletas'],
        ...emps.map((e) => [e.usuario || '', e.nombre || '', e.workno, e.dias_trabajados, ...cols.map((id) => h((e.por_sucursal || {})[id])), h(e.minutos), e.incompletas])] },
      { nombre: 'Detalle por día', totales: true, formatos: { 9: 'num' }, filas: [['Empleado', 'N reloj', 'Jornada', 'Día', 'Local', 'Entrada', 'Salida', 'Fichadas', 'Horas (h:mm)', 'Horas', 'Incompleta'],
        ...emps.flatMap((e) => e.dias.flatMap((d) => d.tramos.map((t) => [e.usuario || e.nombre || '', e.workno, d.fecha, diaSem(d.fecha), nomSuc(t.suc), t.entrada, t.salida || 'sin salida', d.marcas.join(' '), hm(t.minutos), h(t.minutos), t.salida ? '' : 'SI'])))] }]);
    };
    $('#hs-q').oninput = (e) => { q = nor(e.target.value.trim()); pintar(); };
    ['#hs-d', '#hs-h'].forEach((s) => ($(s).onchange = () => { if (!$('#hs-d').value || !$('#hs-h').value) return; desde = $('#hs-d').value; hasta = $('#hs-h').value; if (desde > hasta) return toast('La fecha «desde» tiene que ser anterior', true); cargar().catch(err); }));
    $('#rh-mas').onclick = () => { const u = datos.ultimo; menuHoja('Horas del personal', [['bajar', 'Descargar en Excel', 'Resumen y detalle por día', excel], ['qr', 'Fichar con QR', 'La pantalla o el QR impreso de cada local', C.configFicharQR], ['reloj', 'Relojes y locales', 'En qué local está cada reloj', relojes],
      ...(datos.configurado ? [['bajar', 'Traer fichadas del reloj', u ? `Última vez: ${fmtFecha(u.fin || u.inicio)}` : 'Todavía no se trajeron', () => sync()], ['calendario', 'Traer los últimos 31 días', 'Si falta algo de este mes', () => sync(31)]] : [])],
      datos.configurado ? `Los turnos que pasan la medianoche cuentan para el día en que empezaron (corte ${datos.corte}:00 h).` : 'El reloj CrossChex no está conectado. Se conecta cargando CROSSCHEX_API_KEY y CROSSCHEX_API_SECRET en Render. El QR funciona igual.'); };
    await cargar();
  }

  // =====================================================================
  // MIS HORAS
  // =====================================================================
  async function misHoras(main) {
    let mes = hoyISO().slice(0, 7), v = 'mes'; const hoy = hoyISO();
    main.innerHTML = `<div class="pv lgt rh">${cab('Mis horas', '<a class="btn sec sm" href="#/fichar">Fichar</a>')}<div id="mh-prog"></div><h3 class="pv-h">Lo que trabajé</h3><div id="mh-m"></div><div id="mh-v"></div><div id="mh-r"></div></div>`;
    const rango = () => { const [y, m] = mes.split('-').map(Number), fin = `${mes}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`; if (v === 'semana') return C.presetsPeriodo().semana; const [d, h] = v === 'q1' ? [`${mes}-01`, `${mes}-15`] : v === 'q2' ? [`${mes}-16`, fin] : [`${mes}-01`, fin]; return [d, h > hoy ? hoy : h]; };
    const cargar = async () => {
      $('#mh-m').innerHTML = selMes(mes); $('#mh-v').innerHTML = chips([['mes', 'Todo el mes'], ['q1', '1ª quincena'], ['q2', '2ª quincena'], ...(mes === hoy.slice(0, 7) ? [['semana', 'Esta semana']] : [])], v, 'data-v');
      $$('[data-mm]').forEach((b) => (b.onclick = () => { mes = pasoMes(mes, Number(b.dataset.mm)); if (v === 'semana') v = 'mes'; cargar(); })); $$('[data-v]').forEach((b) => (b.onclick = () => { v = b.dataset.v; cargar(); }));
      const [d, h] = rango(); if (d > hoy) { $('#mh-r').innerHTML = vacio('calendario', 'Esas fechas todavía no llegaron'); return; }
      let r; try { r = await api(`/api/horas/mias?desde=${d}&hasta=${h}`); } catch (e) { $('#mh-r').innerHTML = `<div class="card empty">${esc(e.message)}</div>`; return; } if (!$('#mh-r')) return;
      if (!r.vinculado) { $('#mh-r').innerHTML = vacio('reloj', 'Todavía no fichaste', 'Escaneá el QR del local con tu celular al entrar y al salir. Si usás el reloj, pedile a un encargado que cargue tu número en tu usuario.', '<a class="btn" href="#/fichar">Cómo se ficha</a>'); return; }
      $('#mh-r').innerHTML = `<div class="rh-est"><div style="--c:#bfdcee">${VIC.svg('reloj', 34)}<b>${hm(r.minutos)}</b><small>horas</small></div><div style="--c:#c3e3cd">${VIC.svg('calendario', 34)}<b>${r.dias_trabajados}</b><small>${r.dias_trabajados === 1 ? 'día' : 'días'}</small></div><div style="--c:#fbe0a0">${VIC.svg('grafico', 34)}<b>${r.dias_trabajados ? hm(Math.round(r.minutos / r.dias_trabajados)) : '—'}</b><small>por día</small></div></div>
        ${r.incompletas ? `<div class="card hs-aviso rh-av2">${VIC.svg('aviso', 40)}<span>${r.incompletas === 1 ? 'Hay una jornada' : `Hay ${r.incompletas} jornadas`} con una fichada de menos. Esas horas no se cuentan: avisale a tu encargado.</span></div>` : ''}
        ${r.dias.length ? diasHtml([...r.dias].reverse()) : vacio('calendario', 'No fichaste en estas fechas')}<p class="muted">N.º de reloj ${esc(r.legajo)}${r.ultima_fichada ? ` · última fichada ${fmtFecha(r.ultima_fichada)}` : ''} · Si el turno pasa la medianoche, cuenta para el día en que empezó.</p>`;
    };
    C.misProximosDias($('#mh-prog')); await cargar();
  }

  // =====================================================================
  // CONSUMO DEL PERSONAL
  // =====================================================================
  async function consumos(main) {
    let mes = hoyISO().slice(0, 7), d = null, pide = 0; const P = (n) => '$ ' + Math.round(n || 0).toLocaleString('es-AR');
    main.innerHTML = `<div class="pv lgt rh">${cab('Consumo del personal', mas)}<div id="cp-m"></div><div id="cp-b"></div></div>`;
    const cargar = async () => {
      const yo = ++pide; d = null; $('#cp-m').innerHTML = selMes(mes); $$('[data-mm]').forEach((b) => (b.onclick = () => { mes = pasoMes(mes, Number(b.dataset.mm)); cargar(); })); $('#cp-b').innerHTML = '<p class="muted">Cargando…</p>';
      let r; try { r = await api('/api/consumos-personal?mes=' + mes); } catch (e) { if (yo === pide && $('#cp-b')) $('#cp-b').innerHTML = `<div class="card empty bad">${esc(e.message)}</div>`; return; } if (yo !== pide || !$('#cp-b')) return;
      d = r; d.empleados.sort((a, b) => b.total - a.total); const lis = d.empleados.reduce((t, e) => t + e.lista, 0);
      $('#cp-b').innerHTML = !d.empleados.length ? vacio('cafe', 'Nadie consumió este mes', 'Lo que se cobra a la cuenta corriente de cada empleado aparece acá. La cuenta se activa en Usuarios.')
        : `<div class="rh-tot"><small>Para descontar en ${nomMes(mes)}</small><b>${P(d.total)}</b>${lis - d.total >= 0.01 ? `<small>ya con ${P(lis - d.total)} de descuento</small>` : ''}</div><div class="pv-l">${d.empleados.map((e, i) => `<button class="pv-f" data-cp="${i}">${cara(e.empleado)}<span class="pv-n"><b>${esc(e.empleado)}</b><small class="muted">${pl(e.unidades, 'producto', 'productos')}${e.lista - e.total >= 0.01 ? ` · ${P(e.lista - e.total)} de descuento` : ''}${e.sin_precio ? ` · <span class="bad">${e.sin_precio} sin precio</span>` : ''}</small></span><span class="lgt-c">${P(e.total)}</span></button>`).join('')}</div>`;
      $$('[data-cp]').forEach((b) => (b.onclick = () => { const e = d.empleados[b.dataset.cp]; const m = modal(`<button type="button" class="pv-cerrar" data-close aria-label="Cerrar">✕</button><div class="rh-fic">${cara(e.empleado)}<div><h2>${esc(e.empleado)}</h2><small class="muted">${nomMes(mes)} · ${P(e.total)}</small></div></div>${C.tablaConsumos(e.items)}<button class="btn sec lgt-ok" id="cp-xe">Descargar su detalle</button>`, { wide: true }); m.parentElement.classList.add('pv-hoja'); $('#cp-xe', m).onclick = () => C.excelConsumos(mes, [e], `Consumo ${e.empleado} ${mes}.xlsx`); }));
    };
    $('#rh-mas').onclick = () => menuHoja('Consumo del personal', [['bajar', 'Descargar el mes', 'Resumen, por producto y una hoja por empleado', () => (d && d.empleados.length ? C.excelConsumos(mes, d.empleados) : toast('No hay consumos en este mes', true))]]);
    await cargar();
  }

  // =====================================================================
  // SUELDOS: liquidaciones y cómo cobra cada uno
  // =====================================================================
  const pestanias = (t) => chips([['liq', 'Liquidaciones', 'dinero', '#fbe0a0'], ['cfg', 'Cómo cobra cada uno', 'a_clientes', '#c3e3cd'], ['fer', 'Feriados y recargos', 'calendario', '#bfdcee']], t, 'data-tb');
  async function sueldos(main) {
    const t = hash().get('t') || 'liq';
    main.innerHTML = `<div class="pv lgt rh">${cab('Sueldos', t === 'liq' ? '<button class="btn pv-new" id="su-nueva">+ Nueva</button>' : '')}${pestanias(t)}<div id="su-body"><p class="muted">Cargando…</p></div></div>`;
    $$('[data-tb]').forEach((b) => (b.onclick = () => { location.hash = b.dataset.tb === 'liq' ? '#/sueldos' : `#/sueldos?t=${b.dataset.tb}`; }));
    const body = $('#su-body');
    if (t === 'fer') return C.feriadosSueldos(body);
    if (t === 'cfg') return comoCobra(body);
    $('#su-nueva').onclick = C.nuevaLiquidacion;
    const lista = await api('/api/sueldos/liquidaciones'), viva = lista.filter((l) => l.estado !== 'ANULADA'), anu = lista.filter((l) => l.estado === 'ANULADA');
    const ico = { BORRADOR: ['lapiz', '#fbe0a0'], CERRADA: ['ok', '#c3e3cd'], ANULADA: ['tacho', '#e6ddcd'] };
    const tar = (l) => { const falta = l.empleados - l.pagados; return `<a href="#/sueldos?id=${l.id}" style="--c:${l.estado === 'CERRADA' && falta ? '#f8c9a0' : ico[l.estado][1]}">${VIC.svg(l.estado === 'CERRADA' && falta ? 'dinero' : ico[l.estado][0], 48)}<b>${esc(l.nombre || `Liquidación ${l.id}`)}</b><small>${C.perLbl(l.desde, l.hasta)}</small><span class="rh-pl">${pesos2(l.neto)}</span><span>${l.estado === 'BORRADOR' ? `Borrador · ${pl(l.empleados, 'empleado', 'empleados')}` : l.estado === 'ANULADA' ? 'Anulada' : falta ? `Cerrada · faltan ${pl(falta, 'pago', 'pagos')}` : 'Cerrada y pagada'}</span></a>`; };
    if (viva.length) body.innerHTML = `<div class="cn-g">${viva.map(tar).join('')}</div>`;
    else {
      const c = await api('/api/sueldos/config').catch(() => null), ac = c ? c.empleados.filter((e) => e.activo) : [], ok = ac.filter((e) => e.config).length;
      body.innerHTML = `<div class="pv-l rh-pasos"><a class="pv-f" href="#/sueldos?t=cfg"><u class="${c && ok ? 'ok' : ''}">1</u><span class="pv-n"><b>Decí cómo cobra cada uno</b><small class="muted">${c ? `Ya cargaste ${ok} de ${ac.length}` : 'Por hora, por jornada o fijo'}</small></span><span class="btn sec sm">${ok ? 'Revisar' : 'Empezar'}</span></a>
        <a class="pv-f" href="#/horas"><u>2</u><span class="pv-n"><b>Revisá las horas</b><small class="muted">Que no queden fichadas de menos</small></span><span class="btn sec sm">Ver horas</span></a>
        <button class="pv-f" id="su-n2"><u>3</u><span class="pv-n"><b>Armá la liquidación</b><small class="muted">Suma horas, recargos y premios, y descuenta adelantos y consumos</small></span><span class="btn sm">Armar</span></button>
        <div class="pv-f"><u>4</u><span class="pv-n"><b>Cerrala y marcá los pagos</b><small class="muted">Al cerrarla, cada uno ve su recibo en su celular</small></span></div></div>`; $('#su-n2').onclick = C.nuevaLiquidacion;
    }
    if (anu.length) body.insertAdjacentHTML('beforeend', `<details class="rh-det"><summary>${pl(anu.length, 'anulada', 'anuladas')}</summary><div class="cn-g">${anu.map(tar).join('')}</div></details>`);
  }
  async function comoCobra(body) {
    const d = await api('/api/sueldos/config'); let q = '';
    const val = (c) => (c.modalidad === 'HORA' ? `${pesos2(c.valor_hora)} la hora` : c.modalidad === 'JORNADA' ? `${pesos2(c.valor_jornada)} la jornada` : `${pesos2(c.sueldo_mensual)} por mes${c.modalidad === 'FIJO_EXTRA' ? ` · extras después de ${fmtN(c.horas_mes)} h` : ''}`);
    body.innerHTML = '<input id="cb-q" class="pv-q" type="search" placeholder="Buscar empleado" aria-label="Buscar empleado" autocomplete="off"><div id="cb-l"></div>';
    const pintar = () => {
      const l = d.empleados.filter((e) => (e.config || e.activo) && (!q || nor(e.nombre).includes(q))), sin = l.filter((e) => !e.config), con = l.filter((e) => e.config);
      const f = (e) => `<button class="pv-f ${e.activo ? '' : 'inactive'}" data-e="${e.id}">${cara(e.nombre)}<span class="pv-n"><b>${esc(e.nombre)}</b><small class="muted">${e.config ? val(e.config) : esc(e.rol || '')}${e.activo ? '' : ' · inactivo'}${e.legajo ? '' : ' · <span class="bad">sin n.º de reloj</span>'}${e.config && e.config.descontar_consumos === false ? ' · no se le descuentan consumos' : ''}</small></span>${e.config ? '<span class="lgt-fl" aria-hidden="true">›</span>' : '<span class="btn sm">Cargar</span>'}</button>`;
      $('#cb-l').innerHTML = `${sin.length ? `<h3 class="pv-h">Falta cargar <i>${sin.length}</i></h3><div class="pv-l">${sin.map(f).join('')}</div>` : ''}${con.length ? `<h3 class="pv-h">Listos <i>${con.length}</i></h3><div class="pv-l">${con.map(f).join('')}</div>` : ''}${l.length ? '' : vacio('persona', 'No hay nadie con ese nombre')}`;
      $$('[data-e]', body).forEach((b) => (b.onclick = () => C.editarSueldo(d, d.empleados.find((x) => x.id === Number(b.dataset.e)), () => comoCobra(body))));
    };
    $('#cb-q').oninput = (e) => { q = nor(e.target.value.trim()); pintar(); }; pintar();
  }

  // =====================================================================
  // LEGAJOS
  // =====================================================================
  async function legajos(main) {
    const R = await api('/api/legajos'), hoy = hoyISO(), en30 = addDias(hoy, 30); let f = hash().get('f') || 'activos', q = '';
    const act = R.legajos.filter((l) => l.activo), vence = (l) => l.datos.manipulador_vence && l.datos.manipulador_vence <= en30;
    const G = { activos: act, incompletos: act.filter((l) => l.completo < 100), carnet: act.filter(vence), inactivos: R.legajos.filter((l) => !l.activo) }; if (!G[f]) f = 'activos'; const pedir = G.incompletos.filter((l) => l.rol !== 'ADMIN');
    main.innerHTML = `<div class="pv lgt rh"><div class="pv-cab"><h1>Legajos</h1><input id="lj-q" class="pv-q" type="search" placeholder="Nombre, DNI o número" aria-label="Buscar" autocomplete="off">${mas}</div><div id="lj-c"></div><div id="lj-p"></div><div id="lj-l"></div></div>`;
    const pintar = () => {
      $('#lj-c').innerHTML = chips([['activos', `Trabajando ${G.activos.length}`, 'a_clientes', '#c3e3cd'], ['incompletos', `Sin completar ${G.incompletos.length}`, 'ficha', '#fbe0a0'], ['carnet', `Carnet por vencer ${G.carnet.length}`, 'aviso', '#f8c9a0'], ...(G.inactivos.length ? [['inactivos', `Ya no están ${G.inactivos.length}`, 'lista', '#e6ddcd']] : [])], f, 'data-f');
      $('#lj-p').innerHTML = f === 'incompletos' && pedir.length ? `<div class="card hs-aviso rh-av2">${VIC.svg('campanita', 40)}<span>Cada uno puede completar el suyo desde el celular, con una foto del DNI.</span><button class="btn sm" id="lj-pe">Pedirles que lo completen</button></div>` : '';
      const l = G[f].filter((x) => !q || nor(`${x.nombre} ${x.datos.dni || ''} ${x.nro_legajo || ''}`).includes(q));
      $('#lj-l').innerHTML = l.length ? `<div class="pv-l">${l.map((x) => `<a class="pv-f" href="#/legajos?u=${x.usuario_id}">${cara(x.nombre)}<span class="pv-n"><b>${esc(x.nombre)}</b><small class="muted">${[x.datos.puesto, x.sucursal && sucN(x.sucursal), x.datos.ingreso && `desde ${fmtDia(x.datos.ingreso)}`].filter(Boolean).map(esc).join(' · ') || 'Sin datos laborales'}${vence(x) ? ` · <span class="bad">carnet ${x.datos.manipulador_vence < hoy ? 'vencido' : 'vence'} ${fmtDia(x.datos.manipulador_vence)}</span>` : ''}</small><i class="rh-b"><i class="${x.completo === 100 ? 'ok' : ''}" style="width:${x.completo}%"></i></i></span><span class="lgt-c">${x.completo}<i>%</i></span></a>`).join('')}</div>` : vacio('ok', f === 'carnet' && !q ? 'Ningún carnet por vencer' : f === 'incompletos' && !q ? 'Están todos completos' : 'No hay nadie así');
      $$('#lj-c [data-f]').forEach((b) => (b.onclick = () => { f = b.dataset.f; pintar(); }));
      if ($('#lj-pe')) $('#lj-pe').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { const r = await api('/api/legajos/pedir', { method: 'POST', body: {} }); toast(r.avisados ? `Avisamos a ${pl(r.avisados, 'persona', 'personas')} en el celular` : 'Nadie tiene activadas las notificaciones: avisales vos'); } catch (x) { err(x); } b.disabled = false; };
    };
    $('#lj-q').oninput = (e) => { q = nor(e.target.value.trim()); pintar(); };
    $('#rh-mas').onclick = () => menuHoja('Legajos', [['bajar', 'Descargar en Excel', 'Todos los datos de todos los legajos', () => C.excelLegajos(R)]]);
    pintar();
  }

  window.RRHH = { init, portada, cara, vistas: { solicitudes, horas, 'mis-horas': misHoras, 'consumos-personal': consumos, sueldos, legajos } };
})();
