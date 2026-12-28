// Liquidación de sueldos interna: cómo cobra cada empleado (por hora, fijo, fijo + extras o por jornada), feriados,
// y liquidaciones por período libre con horas fichadas (normales, extra, nocturnas, feriado), adelantos aprobados,
// consumos del personal y ajustes manuales (premios / descuentos). Borrador → recalculable; Cerrada → fija.
const crosschex = require('./crosschex');
const TZ = 'America/Argentina/Buenos_Aires';
const OFF = 3 * 3600e3; // Argentina: UTC-3, sin horario de verano
const MOD = { HORA: 'Por hora', FIJO: 'Sueldo fijo', FIJO_EXTRA: 'Fijo + horas extra', JORNADA: 'Por jornada' };
const js = (v, def) => { if (v == null) return def; if (typeof v === 'string') { try { return JSON.parse(v); } catch (_) { return def; } } return v; };
const n = (v) => (v == null || v === '' ? null : Number(v));
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));
const diaLocal = (ms) => new Date(ms - OFF).toISOString().slice(0, 10);

/** Minutos de [ini, fin] (ms) que caen en la franja nocturna (de 'desde' a 'hasta' horas, hora local; cruza la medianoche si desde > hasta). */
function minutosNocturnos(ini, fin, desde, hasta) {
  if (!(fin > ini) || desde === hasta) return 0;
  let tot = 0;
  const d0 = Date.parse(`${diaLocal(ini)}T00:00:00Z`) + OFF - 86400e3; // medianoche local del día anterior
  for (let d = d0; d < fin; d += 86400e3) {
    const a = d + desde * 3600e3, b = desde > hasta ? d + 86400e3 + hasta * 3600e3 : d + hasta * 3600e3;
    tot += Math.max(0, Math.min(fin, b) - Math.max(ini, a));
  }
  return Math.round(tot / 60e3);
}
/** Parte de un sueldo mensual que corresponde al período: suma, mes por mes, días del período / días del mes. */
function factorMensual(desde, hasta) {
  let f = 0;
  for (let d = new Date(`${desde}T12:00:00Z`); iso(d) <= hasta; d.setUTCDate(d.getUTCDate() + 1)) {
    f += 1 / new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  }
  return Math.round(f * 10000) / 10000;
}

module.exports = function registrarSueldos({ route, query, fail, permitir, permitirAlguno, fechaOk, toInt }) {
  const params = async () => {
    const { rows } = await query('SELECT * FROM sueldo_params WHERE id = 1');
    const p = rows[0] || {};
    return { recargo_feriado_pct: n(p.recargo_feriado_pct) ?? 100, recargo_nocturno_pct: n(p.recargo_nocturno_pct) ?? 14.29, nocturno_desde: n(p.nocturno_desde) ?? 21, nocturno_hasta: n(p.nocturno_hasta) ?? 6, extra_pct: n(p.extra_pct) ?? 50 };
  };
  const configDe = (c) => (!c ? null : { modalidad: c.modalidad, valor_hora: n(c.valor_hora), sueldo_mensual: n(c.sueldo_mensual), horas_mes: n(c.horas_mes) ?? 200,
    valor_hora_extra: n(c.valor_hora_extra), valor_jornada: n(c.valor_jornada), descontar_consumos: c.descontar_consumos === true || c.descontar_consumos === 't', notas: c.notas || '' });

  /** Calcula (o recalcula) una liquidación en borrador: conserva ajustes manuales y pagos. */
  async function calcular(liqId) {
    const { rows: lq } = await query('SELECT * FROM liquidaciones WHERE id = $1', [liqId]);
    const liq = lq[0]; if (!liq) fail(404, 'Liquidación inexistente');
    if (liq.estado !== 'BORRADOR') fail(400, 'Solo se recalcula una liquidación en borrador');
    const desde = iso(liq.desde), hasta = iso(liq.hasta);
    const P = await params();
    const { rows: fer } = await query('SELECT fecha, nombre FROM feriados WHERE fecha BETWEEN $1 AND $2', [desde, hasta]);
    const feriados = new Map(fer.map((f) => [iso(f.fecha), f.nombre]));
    const { rows: cfgs } = await query('SELECT c.*, u.nombre, u.activo FROM sueldo_config c JOIN usuarios u ON u.id = c.usuario_id');
    const cfg = new Map(cfgs.map((c) => [Number(c.usuario_id), configDe(c)]));
    const emps = typeof crosschex.horas === 'function' ? await crosschex.horas(desde, hasta) : [];
    const porUsuario = new Map(emps.filter((e) => e.usuario_id).map((e) => [Number(e.usuario_id), e]));
    const { rows: adel } = await query(`SELECT id, usuario_id, monto_aprobado, resuelto_en FROM solicitudes
      WHERE tipo = 'ADELANTO' AND estado = 'APROBADA' AND monto_aprobado IS NOT NULL AND (resuelto_en AT TIME ZONE '${TZ}')::date BETWEEN $1 AND $2`, [desde, hasta]);
    const { rows: cons } = await query(`SELECT usuario_id, count(*)::int AS n, coalesce(sum(importe), 0) AS total, coalesce(sum(coalesce(importe_lista, importe)), 0) AS lista
      FROM consumos_equipo WHERE (fecha AT TIME ZONE '${TZ}')::date BETWEEN $1 AND $2 GROUP BY usuario_id`, [desde, hasta]);
    const consDe = new Map(cons.map((c) => [Number(c.usuario_id), c]));
    const { rows: prev } = await query('SELECT usuario_id, ajustes, pagado, pagado_en, medio_pago FROM liquidacion_items WHERE liquidacion_id = $1', [liqId]);
    const previo = new Map(prev.map((x) => [Number(x.usuario_id), x]));
    const { rows: otras } = await query(`SELECT i.usuario_id, l.id, l.nombre, l.desde, l.hasta FROM liquidacion_items i JOIN liquidaciones l ON l.id = i.liquidacion_id
      WHERE l.id <> $1 AND l.estado <> 'ANULADA' AND l.desde <= $3 AND l.hasta >= $2`, [liqId, desde, hasta]);
    const solapa = new Map(); for (const o of otras) { const k = Number(o.usuario_id); solapa.set(k, [...(solapa.get(k) || []), `#${o.id} ${o.nombre || ''} (${iso(o.desde)} al ${iso(o.hasta)})`.trim()]); }
    const factor = factorMensual(desde, hasta);

    // Empleados: los que tienen forma de pago (y siguen activos) + los que ficharon + los que ya estaban con ajustes
    const ids = new Set([...[...cfg.keys()].filter((id) => { const c = cfgs.find((x) => Number(x.usuario_id) === id); return c && c.activo !== false && c.activo !== 'f'; }), ...porUsuario.keys(), ...[...previo].filter(([, x]) => js(x.ajustes, []).length).map(([id]) => id), ...adel.map((x) => Number(x.usuario_id)), ...consDe.keys()]);
    const items = [];
    for (const uid of ids) {
      const c = cfg.get(uid), e = porUsuario.get(uid), pv = previo.get(uid);
      const ajustes = pv ? js(pv.ajustes, []) : [];
      const avisos = [];
      // Horas: totales, nocturnas y en feriado (un turno es de feriado si la jornada cae en feriado)
      let min = 0, noct = 0, ferMin = 0, incompletas = 0; const dias = new Set(), diasFer = new Set(), porSuc = {};
      for (const d of (e ? e.dias : [])) {
        for (const t of d.tramos) {
          if (!t.fin) { incompletas++; continue; }
          const ini = new Date(t.ini).getTime(), fin = new Date(t.fin).getTime();
          min += t.minutos; porSuc[t.suc || 0] = (porSuc[t.suc || 0] || 0) + t.minutos;
          noct += minutosNocturnos(ini, fin, P.nocturno_desde, P.nocturno_hasta);
          if (feriados.has(d.fecha)) { ferMin += t.minutos; diasFer.add(d.fecha); }
        }
        if (d.minutos > 0) dias.add(d.fecha);
      }
      if (incompletas) avisos.push(`${incompletas} ${incompletas === 1 ? 'turno sin salida' : 'turnos sin salida'}: no se pagan hasta corregir la fichada`);
      const horas = min / 60, hNoct = noct / 60, hFer = ferMin / 60;
      const lineas = [];
      const H = (concepto, detalle, importe) => { if (Math.abs(importe) >= 0.005) lineas.push({ tipo: 'H', concepto, detalle, importe: r2(importe) }); };
      const D = (concepto, detalle, importe) => { if (Math.abs(importe) >= 0.005) lineas.push({ tipo: 'D', concepto, detalle, importe: r2(importe) }); };
      const fmtH = (h) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')} h`;
      const $ = (v) => `$ ${Number(v).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;
      let vh = 0, hExtra = 0;
      if (!c) avisos.push('Sin forma de pago configurada: completala en «Cómo cobra cada uno»');
      else {
        vh = c.valor_hora || (c.sueldo_mensual && c.horas_mes ? c.sueldo_mensual / c.horas_mes : 0) || (c.valor_jornada ? c.valor_jornada / 8 : 0);
        if (c.modalidad === 'HORA') {
          if (!c.valor_hora) avisos.push('Falta el valor hora');
          H('Horas trabajadas', `${fmtH(horas)} × ${$(c.valor_hora || 0)}`, horas * (c.valor_hora || 0));
        } else if (c.modalidad === 'FIJO' || c.modalidad === 'FIJO_EXTRA') {
          if (!c.sueldo_mensual) avisos.push('Falta el sueldo mensual');
          H('Sueldo', factor === 1 ? 'Mes completo' : `${$(c.sueldo_mensual || 0)} × ${Math.round(factor * 1000) / 10} % del mes`, (c.sueldo_mensual || 0) * factor);
          if (c.modalidad === 'FIJO_EXTRA') {
            const tope = c.horas_mes * factor; hExtra = Math.max(0, horas - tope);
            const vx = c.valor_hora_extra || vh * (1 + P.extra_pct / 100);
            H('Horas extra', `${fmtH(hExtra)} (más de ${Math.round(tope * 10) / 10} h) × ${$(r2(vx))}`, hExtra * vx);
          }
        } else if (c.modalidad === 'JORNADA') {
          if (!c.valor_jornada) avisos.push('Falta el valor de la jornada');
          H('Jornadas trabajadas', `${dias.size} × ${$(c.valor_jornada || 0)}`, dias.size * (c.valor_jornada || 0));
        }
        if (P.recargo_nocturno_pct > 0 && hNoct > 0 && vh) H('Recargo nocturno', `${fmtH(hNoct)} (${P.nocturno_desde} a ${P.nocturno_hasta} h) × ${$(r2(vh))} × ${P.recargo_nocturno_pct} %`, hNoct * vh * P.recargo_nocturno_pct / 100);
        if (P.recargo_feriado_pct > 0 && hFer > 0 && vh) H('Recargo feriado', `${fmtH(hFer)} en ${[...diasFer].map((f) => `${f.slice(8, 10)}/${f.slice(5, 7)}`).join(', ')} × ${$(r2(vh))} × ${P.recargo_feriado_pct} %`, hFer * vh * P.recargo_feriado_pct / 100);
      }
      for (const a of adel.filter((x) => Number(x.usuario_id) === uid)) D('Adelanto de sueldo', `Solicitud #${a.id} del ${new Date(a.resuelto_en).toLocaleDateString('es-AR', { timeZone: TZ })}`, Number(a.monto_aprobado));
      const cs = consDe.get(uid);
      if (cs && Number(cs.total) > 0) {
        if (!c || c.descontar_consumos) D('Consumos del personal', `${cs.n} ${Number(cs.n) === 1 ? 'producto' : 'productos'}${Number(cs.lista) > Number(cs.total) + 0.5 ? ` (con ${$(r2(cs.lista - cs.total))} de descuento)` : ''}`, Number(cs.total));
        else avisos.push(`Tiene ${$(r2(cs.total))} de consumos que no se descuentan (así está configurado)`);
      }
      for (const a of ajustes) { const v = Number(a.importe) || 0; if (v >= 0) H(a.concepto || 'Ajuste', a.detalle || 'Cargado a mano', v); else D(a.concepto || 'Ajuste', a.detalle || 'Cargado a mano', -v); }
      if (solapa.has(uid)) avisos.push(`También está en: ${solapa.get(uid).join('; ')}. Revisá no pagar ni descontar dos veces.`);
      const haberes = r2(lineas.filter((l) => l.tipo === 'H').reduce((t, l) => t + l.importe, 0));
      const descuentos = r2(lineas.filter((l) => l.tipo === 'D').reduce((t, l) => t + l.importe, 0));
      if (descuentos > haberes) avisos.push('Los descuentos superan lo que cobra: queda saldo en contra');
      if (!lineas.length && !c) continue; // ni horas ni forma de pago ni nada que descontar
      const datos = { modalidad: c ? c.modalidad : null, horas: r2(horas), horas_nocturnas: r2(hNoct), horas_feriado: r2(hFer), horas_extra: r2(hExtra), dias: dias.size, incompletas, valor_hora_ref: r2(vh), factor, por_sucursal: porSuc, workno: e ? e.workno : null, avisos };
      items.push({ uid, datos, lineas, ajustes, haberes, descuentos, neto: r2(haberes - descuentos) });
    }
    await query('DELETE FROM liquidacion_items WHERE liquidacion_id = $1 AND NOT (usuario_id = ANY(string_to_array($2, \',\')::int[]))', [liqId, items.map((x) => x.uid).join(',') || '0']);
    for (const it of items) {
      await query(`INSERT INTO liquidacion_items (liquidacion_id, usuario_id, datos, lineas, ajustes, haberes, descuentos, neto) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (liquidacion_id, usuario_id) DO UPDATE SET datos = EXCLUDED.datos, lineas = EXCLUDED.lineas, ajustes = EXCLUDED.ajustes, haberes = EXCLUDED.haberes, descuentos = EXCLUDED.descuentos, neto = EXCLUDED.neto`,
      [liqId, it.uid, JSON.stringify(it.datos), JSON.stringify(it.lineas), JSON.stringify(it.ajustes), it.haberes, it.descuentos, it.neto]);
    }
    await query('UPDATE liquidaciones SET calculado_en = now() WHERE id = $1', [liqId]);
  }

  async function detalle(liqId, soloUsuario) {
    const { rows: lq } = await query(`SELECT l.*, u.nombre AS creado_por_nombre, c.nombre AS cerrado_por_nombre FROM liquidaciones l
      LEFT JOIN usuarios u ON u.id = l.creado_por LEFT JOIN usuarios c ON c.id = l.cerrado_por WHERE l.id = $1`, [liqId]);
    const l = lq[0]; if (!l) fail(404, 'Liquidación inexistente');
    const { rows: it } = await query(`SELECT i.*, u.nombre, u.legajo FROM liquidacion_items i JOIN usuarios u ON u.id = i.usuario_id
      WHERE i.liquidacion_id = $1 ${soloUsuario ? 'AND i.usuario_id = $2' : ''} ORDER BY u.nombre`, soloUsuario ? [liqId, soloUsuario] : [liqId]);
    const items = it.map((x) => ({ usuario_id: Number(x.usuario_id), nombre: x.nombre, legajo: x.legajo, datos: js(x.datos, {}), lineas: js(x.lineas, []), ajustes: js(x.ajustes, []),
      haberes: Number(x.haberes), descuentos: Number(x.descuentos), neto: Number(x.neto), pagado: x.pagado === true || x.pagado === 't', pagado_en: x.pagado_en, medio_pago: x.medio_pago }));
    const { rows: sucs } = await query('SELECT id, nombre FROM sucursales ORDER BY id');
    return { id: Number(l.id), nombre: l.nombre, desde: iso(l.desde), hasta: iso(l.hasta), estado: l.estado, notas: l.notas, creado_en: l.creado_en, creado_por: l.creado_por_nombre,
      calculado_en: l.calculado_en, cerrado_en: l.cerrado_en, cerrado_por: l.cerrado_por_nombre, modalidades: MOD, sucursales: sucs.map((s) => ({ id: Number(s.id), nombre: s.nombre })),
      items, total: { haberes: r2(items.reduce((t, x) => t + x.haberes, 0)), descuentos: r2(items.reduce((t, x) => t + x.descuentos, 0)), neto: r2(items.reduce((t, x) => t + x.neto, 0)), pagado: r2(items.filter((x) => x.pagado).reduce((t, x) => t + x.neto, 0)) } };
  }

  // ----- Configuración -----
  route('GET', '/api/sueldos/config', async ({ user }) => {
    permitir(user, 'sueldos');
    const { rows } = await query(`SELECT u.id, u.nombre, u.legajo, u.activo, r.nombre AS rol_nombre, c.* FROM usuarios u
      LEFT JOIN sueldo_config c ON c.usuario_id = u.id LEFT JOIN roles r ON r.codigo = u.rol
      WHERE u.rol NOT IN ('PROVEEDOR') ORDER BY (c.usuario_id IS NULL), u.activo DESC, u.nombre`).catch(async () => query(`SELECT u.id, u.nombre, u.legajo, u.activo, NULL AS rol_nombre, c.* FROM usuarios u
      LEFT JOIN sueldo_config c ON c.usuario_id = u.id WHERE u.rol NOT IN ('PROVEEDOR') ORDER BY (c.usuario_id IS NULL), u.activo DESC, u.nombre`));
    const { rows: fer } = await query('SELECT fecha, nombre FROM feriados WHERE fecha >= CURRENT_DATE - 400 ORDER BY fecha');
    return { params: await params(), modalidades: MOD,
      empleados: rows.map((x) => ({ id: Number(x.id), nombre: x.nombre, legajo: x.legajo, activo: x.activo !== false && x.activo !== 'f', rol: x.rol_nombre, config: x.usuario_id ? configDe(x) : null })),
      feriados: fer.map((f) => ({ fecha: iso(f.fecha), nombre: f.nombre })) };
  });
  route('POST', '/api/sueldos/config/:id', async ({ user, params: pr, body }) => {
    permitir(user, 'sueldos');
    const uid = toInt(pr.id); if (!uid) fail(400, 'Empleado inválido');
    if (body.quitar) { await query('DELETE FROM sueldo_config WHERE usuario_id = $1', [uid]); return { ok: true }; }
    const mod = String(body.modalidad || ''); if (!MOD[mod]) fail(400, 'Elegí cómo cobra');
    const num = (v, nom) => { if (v === '' || v == null) return null; const x = Number(v); if (!Number.isFinite(x) || x < 0) fail(400, `${nom} inválido`); return x; };
    const c = { vh: num(body.valor_hora, 'Valor hora'), sm: num(body.sueldo_mensual, 'Sueldo'), hm: num(body.horas_mes, 'Horas del mes') || 200, vx: num(body.valor_hora_extra, 'Valor hora extra'), vj: num(body.valor_jornada, 'Valor jornada') };
    if (mod === 'HORA' && !c.vh) fail(400, 'Cargá el valor hora');
    if ((mod === 'FIJO' || mod === 'FIJO_EXTRA') && !c.sm) fail(400, 'Cargá el sueldo mensual');
    if (mod === 'JORNADA' && !c.vj) fail(400, 'Cargá el valor de la jornada');
    await query(`INSERT INTO sueldo_config (usuario_id, modalidad, valor_hora, sueldo_mensual, horas_mes, valor_hora_extra, valor_jornada, descontar_consumos, notas, actualizado_en)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now()) ON CONFLICT (usuario_id) DO UPDATE SET modalidad = EXCLUDED.modalidad, valor_hora = EXCLUDED.valor_hora, sueldo_mensual = EXCLUDED.sueldo_mensual,
      horas_mes = EXCLUDED.horas_mes, valor_hora_extra = EXCLUDED.valor_hora_extra, valor_jornada = EXCLUDED.valor_jornada, descontar_consumos = EXCLUDED.descontar_consumos, notas = EXCLUDED.notas, actualizado_en = now()`,
    [uid, mod, c.vh, c.sm, c.hm, c.vx, c.vj, body.descontar_consumos !== false, String(body.notas || '').slice(0, 255) || null]);
    return { ok: true };
  });
  route('POST', '/api/sueldos/params', async ({ user, body }) => {
    permitir(user, 'sueldos');
    const pct = (v, nom) => { const x = Number(v); if (!Number.isFinite(x) || x < 0 || x > 500) fail(400, `${nom} inválido`); return x; };
    const hr = (v, nom) => { const x = Number(v); if (!Number.isInteger(x) || x < 0 || x > 23) fail(400, `${nom}: poné una hora de 0 a 23`); return x; };
    await query(`UPDATE sueldo_params SET recargo_feriado_pct = $1, recargo_nocturno_pct = $2, nocturno_desde = $3, nocturno_hasta = $4, extra_pct = $5 WHERE id = 1`,
      [pct(body.recargo_feriado_pct, 'Recargo feriado'), pct(body.recargo_nocturno_pct, 'Recargo nocturno'), hr(body.nocturno_desde, 'Nocturno desde'), hr(body.nocturno_hasta, 'Nocturno hasta'), pct(body.extra_pct, 'Recargo hora extra')]);
    return { ok: true };
  });
  route('POST', '/api/sueldos/feriados', async ({ user, body }) => {
    permitir(user, 'sueldos');
    const f = fechaOk(body.fecha); if (!f) fail(400, 'Fecha inválida');
    const nom = String(body.nombre || '').trim().slice(0, 120); if (!nom) fail(400, 'Poné el nombre del feriado');
    await query('INSERT INTO feriados (fecha, nombre) VALUES ($1, $2) ON CONFLICT (fecha) DO UPDATE SET nombre = EXCLUDED.nombre', [f, nom]);
    return { ok: true };
  });
  route('DELETE', '/api/sueldos/feriados/:fecha', async ({ user, params: pr }) => {
    permitir(user, 'sueldos');
    const f = fechaOk(pr.fecha); if (!f) fail(400, 'Fecha inválida');
    await query('DELETE FROM feriados WHERE fecha = $1', [f]);
    return { ok: true };
  });

  // ----- Liquidaciones -----
  route('GET', '/api/sueldos/liquidaciones', async ({ user }) => {
    permitir(user, 'sueldos');
    const { rows } = await query(`SELECT l.id, l.nombre, l.desde, l.hasta, l.estado, l.creado_en, l.cerrado_en, count(i.id)::int AS empleados,
        coalesce(sum(i.neto), 0) AS neto, coalesce(sum(i.neto) FILTER (WHERE i.pagado), 0) AS pagado, count(i.id) FILTER (WHERE i.pagado)::int AS pagados
      FROM liquidaciones l LEFT JOIN liquidacion_items i ON i.liquidacion_id = l.id GROUP BY l.id ORDER BY l.desde DESC, l.id DESC LIMIT 200`);
    return rows.map((x) => ({ id: Number(x.id), nombre: x.nombre, desde: iso(x.desde), hasta: iso(x.hasta), estado: x.estado, creado_en: x.creado_en, cerrado_en: x.cerrado_en,
      empleados: Number(x.empleados), neto: Number(x.neto), pagado: Number(x.pagado), pagados: Number(x.pagados) }));
  });
  route('POST', '/api/sueldos/liquidaciones', async ({ user, body }) => {
    permitir(user, 'sueldos');
    const desde = fechaOk(body.desde), hasta = fechaOk(body.hasta);
    if (!desde || !hasta || hasta < desde) fail(400, 'Elegí un período válido');
    if (Date.parse(hasta) - Date.parse(desde) > 92 * 86400e3) fail(400, 'El período puede ser de hasta 3 meses');
    const nombre = String(body.nombre || '').trim().slice(0, 120) || null;
    const { rows } = await query('INSERT INTO liquidaciones (nombre, desde, hasta, creado_por) VALUES ($1,$2,$3,$4) RETURNING id', [nombre, desde, hasta, user.id]);
    const id = Number(rows[0].id);
    await calcular(id);
    return { id };
  });
  route('GET', '/api/sueldos/liquidaciones/:id', async ({ user, params: pr }) => { permitir(user, 'sueldos'); return detalle(toInt(pr.id)); });
  route('POST', '/api/sueldos/liquidaciones/:id/recalcular', async ({ user, params: pr }) => { permitir(user, 'sueldos'); await calcular(toInt(pr.id)); return detalle(toInt(pr.id)); });
  route('POST', '/api/sueldos/liquidaciones/:id/datos', async ({ user, params: pr, body }) => {
    permitir(user, 'sueldos');
    const { rows } = await query("UPDATE liquidaciones SET nombre = $2, notas = $3 WHERE id = $1 RETURNING id", [toInt(pr.id), String(body.nombre || '').trim().slice(0, 120) || null, String(body.notas || '').slice(0, 2000) || null]);
    if (!rows.length) fail(404, 'Liquidación inexistente');
    return { ok: true };
  });
  route('POST', '/api/sueldos/liquidaciones/:id/ajustes', async ({ user, params: pr, body }) => {
    permitir(user, 'sueldos');
    const id = toInt(pr.id), uid = toInt(body.usuario_id);
    const { rows: lq } = await query('SELECT estado FROM liquidaciones WHERE id = $1', [id]);
    if (!lq.length) fail(404, 'Liquidación inexistente');
    if (lq[0].estado !== 'BORRADOR') fail(400, 'La liquidación está cerrada: reabrila para cambiarla');
    const aj = (Array.isArray(body.ajustes) ? body.ajustes : []).slice(0, 30).map((a) => ({ concepto: String(a.concepto || '').trim().slice(0, 80), detalle: String(a.detalle || '').trim().slice(0, 120), importe: r2(a.importe) }))
      .filter((a) => a.concepto && a.importe);
    await query(`INSERT INTO liquidacion_items (liquidacion_id, usuario_id, ajustes) VALUES ($1,$2,$3)
      ON CONFLICT (liquidacion_id, usuario_id) DO UPDATE SET ajustes = EXCLUDED.ajustes`, [id, uid, JSON.stringify(aj)]);
    await calcular(id);
    return detalle(id);
  });
  route('POST', '/api/sueldos/liquidaciones/:id/pago', async ({ user, params: pr, body }) => {
    permitir(user, 'sueldos');
    const id = toInt(pr.id), uid = toInt(body.usuario_id);
    const { rows: lq } = await query('SELECT estado FROM liquidaciones WHERE id = $1', [id]);
    if (!lq.length) fail(404, 'Liquidación inexistente');
    if (lq[0].estado !== 'CERRADA') fail(400, 'Primero cerrá la liquidación');
    const pag = !!body.pagado;
    const { rows } = await query(`UPDATE liquidacion_items SET pagado = $3, pagado_en = CASE WHEN $3 THEN now() END, medio_pago = CASE WHEN $3 THEN $4 END
      WHERE liquidacion_id = $1 AND usuario_id = $2 RETURNING id`, [id, uid, pag, String(body.medio_pago || '').slice(0, 40) || null]);
    if (!rows.length) fail(404, 'Ese empleado no está en la liquidación');
    return { ok: true };
  });
  // Al cerrar, lo descontado por consumos salda la cuenta corriente del empleado; si se reabre o anula, vuelve la deuda
  async function saldarConsumos(id, user) {
    await query('DELETE FROM pos_cc_movs WHERE liquidacion_id = $1', [id]); if (!user) return;
    const { rows } = await query('SELECT i.usuario_id, i.lineas, c.id AS cliente_id FROM liquidacion_items i JOIN pos_clientes c ON c.usuario_id = i.usuario_id WHERE i.liquidacion_id = $1', [id]);
    for (const r of rows) { const m = r2(js(r.lineas, []).filter((l) => l.tipo === 'D' && l.concepto === 'Consumos del personal').reduce((t, l) => t + Number(l.importe), 0));
      if (m > 0) await query("INSERT INTO pos_cc_movs (cliente_id, tipo, monto, nota, creado_por, liquidacion_id) VALUES ($1,'PAGO',$2,$3,$4,$5)", [r.cliente_id, -m, `Descontado en la liquidación #${id}`, user.id, id]); }
  }
  route('POST', '/api/sueldos/liquidaciones/:id/estado', async ({ user, params: pr, body }) => {
    permitir(user, 'sueldos');
    const id = toInt(pr.id), est = String(body.estado || '');
    const { rows: lq } = await query('SELECT estado FROM liquidaciones WHERE id = $1', [id]);
    if (!lq.length) fail(404, 'Liquidación inexistente');
    const de = lq[0].estado;
    if (est === 'CERRADA') { if (de !== 'BORRADOR') fail(400, 'Solo se cierra un borrador'); await calcular(id); await query("UPDATE liquidaciones SET estado = 'CERRADA', cerrado_por = $2, cerrado_en = now() WHERE id = $1", [id, user.id]); await saldarConsumos(id, user); }
    else if (est === 'BORRADOR') {
      if (de === 'BORRADOR') return detalle(id);
      const { rows: p } = await query('SELECT count(*)::int AS n FROM liquidacion_items WHERE liquidacion_id = $1 AND pagado', [id]);
      if (de === 'CERRADA' && Number(p[0].n)) fail(400, 'Ya hay sueldos marcados como pagados: desmarcalos antes de reabrir');
      await query("UPDATE liquidaciones SET estado = 'BORRADOR', cerrado_por = NULL, cerrado_en = NULL WHERE id = $1", [id]); await saldarConsumos(id, null);
    } else if (est === 'ANULADA') {
      const { rows: p } = await query('SELECT count(*)::int AS n FROM liquidacion_items WHERE liquidacion_id = $1 AND pagado', [id]);
      if (Number(p[0].n)) fail(400, 'Ya hay sueldos marcados como pagados: desmarcalos antes de anular');
      await query("UPDATE liquidaciones SET estado = 'ANULADA' WHERE id = $1", [id]); await saldarConsumos(id, null);
    } else fail(400, 'Estado inválido');
    return detalle(id);
  });

  // ----- Mis recibos (cada empleado ve sus liquidaciones cerradas) -----
  route('GET', '/api/sueldos/mios', async ({ user }) => {
    permitirAlguno(user, 'misHoras', 'solicitudes', 'sueldos');
    const { rows } = await query(`SELECT l.id FROM liquidaciones l JOIN liquidacion_items i ON i.liquidacion_id = l.id
      WHERE l.estado = 'CERRADA' AND i.usuario_id = $1 ORDER BY l.desde DESC LIMIT 36`, [user.id]);
    const out = [];
    for (const r of rows) { const d = await detalle(Number(r.id), user.id); out.push({ id: d.id, nombre: d.nombre, desde: d.desde, hasta: d.hasta, cerrado_en: d.cerrado_en, modalidades: d.modalidades, item: d.items[0] }); }
    return out;
  });
};
module.exports.minutosNocturnos = minutosNocturnos;
module.exports.factorMensual = factorMensual;
