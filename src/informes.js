// Informe semanal: la app junta los números de la semana (lunes a domingo) de cada local y un agente (Claude) los lee
// con cinco miradas — contable, logística, económica, comercial y marketing — y escribe el diagnóstico de cada local y
// de los dos juntos, con propuestas concretas, cómo aplicarlas y el resultado económico esperado.
// Los números del resultado económico los calcula la app (no el agente) para que no haya cifras inventadas.
const fudo = require('./fudo');
const push = require('./push');
const TZ = 'America/Argentina/Buenos_Aires';
const API_URL = () => process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1/messages';
const MODELO = () => process.env.INFORME_MODEL || 'claude-opus-5-5';
const SEM_MES = 4.345;
const n = (v) => Number(v) || 0;
const r0 = (v) => Math.round(n(v));
const pct = (a, b) => (n(b) ? Math.round(((n(a) - n(b)) / n(b)) * 1000) / 10 : null);
const sumar = (d, k) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
const hoyAR = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const horaAR = () => Number(new Date().toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hour12: false })) % 24;
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const dow = (d) => DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()];
// Lunes de la semana de una fecha
const lunesDe = (d) => { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); return sumar(d, -((w + 6) % 7)); };
const iso = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const js = (v, d) => { if (v == null) return d; if (typeof v === 'string') { try { return JSON.parse(v); } catch (_) { return d; } } return v; };

module.exports = function registrarInformes({ route, query, fail, permitir, toInt, fechaOk }) {
  const enCurso = new Set();

  // ---------- 1. Juntar los datos ----------
  async function juntar(desde, hasta) {
    const vs = require('./ventas_semana');
    const tipoGasto = vs.tipoGasto || ((c, f) => (/GOODS|PURCHASE/i.test(f || '') ? 'VARIABLE' : 'FIJO'));
    const ini8 = sumar(desde, -7 * 8);
    const { rows: sucs } = await query(`SELECT s.id, s.nombre FROM sucursales s WHERE s.activo AND EXISTS (SELECT 1 FROM ventas_imp_dias d WHERE d.sucursal_id = s.id AND d.fecha >= $1) ORDER BY s.id`, [ini8]);
    const { rows: vd } = await query('SELECT fecha, sucursal_id, sum(tickets)::int AS tickets, sum(total) AS total FROM ventas_imp_dias WHERE fecha BETWEEN $1 AND $2 GROUP BY 1,2', [ini8, hasta]);
    const { rows: gd } = await query('SELECT fecha, sucursal_id, categoria, financiera, monto FROM gastos_diarios WHERE fecha BETWEEN $1 AND $2', [sumar(desde, -28), hasta]);
    const { rows: gt } = await query('SELECT categoria, tipo FROM ventas_gasto_tipo').catch(() => ({ rows: [] }));
    const { rows: gini } = await query('SELECT sucursal_id, MIN(fecha)::text AS desde FROM gastos_diarios GROUP BY 1');
    const gastosDesde = new Map(gini.map((g) => [Number(g.sucursal_id), g.desde]));
    const tipoMan = new Map(gt.map((x) => [x.categoria, x.tipo]));
    const { rows: pe } = await query('SELECT sucursal_id, fijos_extra FROM ventas_pe_config').catch(() => ({ rows: [] }));
    const { rows: cob } = await query('SELECT sucursal_id, tipo, sum(monto) AS monto, sum(cobros)::int AS cobros FROM ventas_imp_cobros WHERE fecha BETWEEN $1 AND $2 GROUP BY 1,2', [desde, hasta]);
    const { rows: fer } = await query("SELECT fecha, nombre FROM feriados WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha", [desde, sumar(hasta, 14)]).catch(() => ({ rows: [] }));

    // horas fichadas por local
    let horas = null;
    try {
      const cx = require('./crosschex');
      if (cx.horas) { const emps = await cx.horas(desde, hasta); horas = {}; for (const e of emps) for (const [s, m] of Object.entries(e.por_sucursal || {})) { horas[s] = horas[s] || { minutos: 0, personas: new Set() }; horas[s].minutos += n(m); if (n(m) > 0) horas[s].personas.add(e.workno); } }
    } catch (e) { horas = null; }

    // consumos del personal (por cuenta de Fudo → local)
    const cuentaSuc = {};
    for (const c of fudo.cuentasTablero()) cuentaSuc[c.id] = await fudo.sucursalDeCuenta({ query }, c.id).catch(() => null);
    const { rows: cp } = await query(`SELECT cuenta, count(*)::int AS lineas, count(DISTINCT usuario_id)::int AS personas, coalesce(sum(importe),0) AS importe, coalesce(sum(coalesce(importe_lista, importe)),0) AS lista
      FROM consumos_personal WHERE (fecha AT TIME ZONE '${TZ}')::date BETWEEN $1 AND $2 GROUP BY 1`, [desde, hasta]).catch(() => ({ rows: [] }));
    // reservas
    const { rows: rs } = await query(`SELECT sucursal_id, (fecha BETWEEN $1 AND $2) AS esta, estado, count(*)::int AS n, sum(personas)::int AS personas FROM reservas WHERE fecha BETWEEN $1 AND $3 GROUP BY 1,2,3`, [desde, hasta, sumar(hasta, 7)]).catch(() => ({ rows: [] }));
    // bancos
    const { rows: fm } = await query(`SELECT m.sucursal_id, coalesce(c.nombre, 'Sin categoría') AS cat, sum(m.importe) AS imp FROM fin_movimientos m LEFT JOIN fin_categorias c ON c.id = m.categoria_id WHERE m.fecha BETWEEN $1 AND $2 GROUP BY 1,2`, [desde, hasta]).catch(() => ({ rows: [] }));

    const semanas = (sid) => { const out = []; for (let k = 7; k >= 0; k--) { const d1 = sumar(desde, -7 * k), d2 = sumar(d1, 6); const f = vd.filter((x) => Number(x.sucursal_id) === sid && iso(x.fecha) >= d1 && iso(x.fecha) <= d2); out.push({ desde: d1, total: r0(f.reduce((t, x) => t + n(x.total), 0)), tickets: f.reduce((t, x) => t + n(x.tickets), 0), dias_con_venta: f.length }); } return out; };
    const tipoDe = (g) => tipoMan.get(g.categoria) || tipoGasto(g.categoria, g.financiera);

    const locales = sucs.map((s) => {
      const sid = Number(s.id);
      const sem = semanas(sid), act = sem[7], ant = sem[6], prev4 = sem.slice(3, 7);
      const prom4 = prev4.reduce((t, x) => t + x.total, 0) / 4;
      const dias = []; for (let i = 0; i < 7; i++) { const d = sumar(desde, i); const x = vd.find((y) => Number(y.sucursal_id) === sid && iso(y.fecha) === d); const xa = vd.find((y) => Number(y.sucursal_id) === sid && iso(y.fecha) === sumar(d, -7));
        dias.push({ fecha: d, dia: dow(d), ventas: r0(x && x.total), tickets: n(x && x.tickets), ticket_promedio: x && n(x.tickets) ? r0(n(x.total) / n(x.tickets)) : null, ventas_semana_anterior: r0(xa && xa.total) }); }
      const gS = gd.filter((g) => Number(g.sucursal_id) === sid);
      const gSem = gS.filter((g) => iso(g.fecha) >= desde && iso(g.fecha) <= hasta);
      const g4 = gS.filter((g) => iso(g.fecha) >= sumar(desde, -21) && iso(g.fecha) <= hasta); // 4 semanas con la actual
      const porTipo = (lista) => { const o = { VARIABLE: 0, FIJO: 0, NO: 0 }; for (const g of lista) o[tipoDe(g)] += n(g.monto); return o; };
      const tS = porTipo(gSem), t4 = porTipo(g4);
      const cats = new Map(); for (const g of gSem) { const c = cats.get(g.categoria) || { categoria: g.categoria, tipo: tipoDe(g), monto: 0 }; c.monto += n(g.monto); cats.set(g.categoria, c); }
      const ventas4 = sem.slice(4, 8).reduce((t, x) => t + x.total, 0);
      const fijosExtraMes = n((pe.find((x) => Number(x.sucursal_id) === sid) || {}).fijos_extra);
      const fijosSem = t4.FIJO / 4 + fijosExtraMes / SEM_MES;
      const gIni = gastosDesde.get(sid), conSem = !!gIni && gIni <= sumar(desde, 1), con4 = !!gIni && gIni <= sumar(desde, -18); // sin gastos cargados no se calculan resultados
      const cmv = con4 && ventas4 ? t4.VARIABLE / ventas4 : null;
      const h = horas && horas[sid];
      const cps = cp.filter((x) => cuentaSuc[x.cuenta] === sid);
      const resv = rs.filter((x) => Number(x.sucursal_id) === sid);
      return {
        sucursal_id: sid, nombre: s.nombre,
        ventas: { semana: act.total, tickets: act.tickets, ticket_promedio: act.tickets ? r0(act.total / act.tickets) : null, dias_con_venta: act.dias_con_venta,
          semana_anterior: ant.total, var_semana_anterior_pct: pct(act.total, ant.total), promedio_4_semanas_previas: r0(prom4), var_promedio_4s_pct: pct(act.total, prom4),
          ticket_promedio_semana_anterior: ant.tickets ? r0(ant.total / ant.tickets) : null, tendencia_8_semanas: sem.map((x) => ({ semana_del: x.desde, ventas: x.total, tickets: x.tickets })), por_dia: dias },
        cobros_por_tipo: cob.filter((x) => Number(x.sucursal_id) === sid).map((x) => ({ tipo: x.tipo, monto: r0(x.monto), cobros: n(x.cobros), pct: act.total ? Math.round((n(x.monto) / act.total) * 1000) / 10 : null })).sort((a, b) => b.monto - a.monto),
        gastos: { semana_total: r0(tS.VARIABLE + tS.FIJO + tS.NO), mercaderia_variable: r0(tS.VARIABLE), fijos: r0(tS.FIJO), no_operativos: r0(tS.NO),
          sin_categoria: r0(gSem.filter((g) => /sin categor/i.test(g.categoria)).reduce((t, g) => t + n(g.monto), 0)),
          por_categoria: [...cats.values()].map((c) => ({ ...c, monto: r0(c.monto) })).sort((a, b) => b.monto - a.monto).slice(0, 25),
          promedio_4_semanas: { mercaderia_variable: r0(t4.VARIABLE / 4), fijos: r0(t4.FIJO / 4), no_operativos: r0(t4.NO / 4) }, fijos_extra_mensuales_cargados: r0(fijosExtraMes) },
        economia: {
          ventas: act.total, mercaderia: r0(tS.VARIABLE), otros_gastos: r0(tS.FIJO + fijosExtraMes / SEM_MES),
          resultado_caja: !conSem ? null : r0(act.total - tS.VARIABLE - tS.FIJO - fijosExtraMes / SEM_MES),
          costo_mercaderia_pct_4s: cmv == null ? null : Math.round(cmv * 1000) / 10,
          fijos_semanales_promedio: r0(fijosSem),
          resultado_estimado: cmv == null ? null : r0(act.total * (1 - cmv) - fijosSem),
          punto_equilibrio_semanal: cmv == null || cmv >= 1 ? null : r0(fijosSem / (1 - cmv)),
          margen_pct: cmv == null || !act.total ? null : Math.round(((act.total * (1 - cmv) - fijosSem) / act.total) * 1000) / 10,
        },
        personal: { horas_fichadas: h ? Math.round(h.minutos / 6) / 10 : null, personas_que_ficharon: h ? h.personas.size : null, ventas_por_hora_trabajada: h && h.minutos ? r0(act.total / (h.minutos / 60)) : null,
          consumos: cps.length ? { importe_cobrado: r0(cps.reduce((t, x) => t + n(x.importe), 0)), importe_lista: r0(cps.reduce((t, x) => t + n(x.lista), 0)), personas: cps.reduce((t, x) => t + n(x.personas), 0), lineas: cps.reduce((t, x) => t + n(x.lineas), 0) } : null },
        reservas: { semana: resv.filter((x) => isT(x.esta)).map((x) => ({ estado: x.estado, reservas: n(x.n), personas: n(x.personas) })), proxima_semana: resv.filter((x) => !isT(x.esta)).map((x) => ({ estado: x.estado, reservas: n(x.n), personas: n(x.personas) })) },
        bancos: fm.filter((x) => Number(x.sucursal_id) === sid).map((x) => ({ categoria: x.cat, neto: r0(x.imp) })),
      };
    });

    // conjunto
    const suma = (f) => locales.reduce((t, l) => t + n(f(l)), 0);
    const conj = {
      ventas: suma((l) => l.ventas.semana), tickets: suma((l) => l.ventas.tickets), semana_anterior: suma((l) => l.ventas.semana_anterior), promedio_4_semanas_previas: suma((l) => l.ventas.promedio_4_semanas_previas),
      mercaderia: suma((l) => l.economia.mercaderia), otros_gastos: suma((l) => l.economia.otros_gastos), resultado_caja: locales.every((l) => l.economia.resultado_caja != null) ? suma((l) => l.economia.resultado_caja) : null,
      resultado_estimado: locales.every((l) => l.economia.resultado_estimado != null) ? suma((l) => l.economia.resultado_estimado) : null,
      punto_equilibrio_semanal: locales.every((l) => l.economia.punto_equilibrio_semanal != null) ? suma((l) => l.economia.punto_equilibrio_semanal) : null,
      horas_fichadas: locales.some((l) => l.personal.horas_fichadas != null) ? Math.round(suma((l) => l.personal.horas_fichadas) * 10) / 10 : null,
    };
    conj.ticket_promedio = conj.tickets ? r0(conj.ventas / conj.tickets) : null;
    { const v4 = locales.reduce((t, l) => t + l.ventas.tendencia_8_semanas.slice(4).reduce((a, x) => a + x.ventas, 0), 0), m4 = locales.reduce((t, l) => t + n(l.gastos.promedio_4_semanas.mercaderia_variable) * 4, 0); conj.costo_mercaderia_pct_4s = v4 && locales.every((l) => l.economia.costo_mercaderia_pct_4s != null) ? Math.round((m4 / v4) * 1000) / 10 : null; }
    conj.var_semana_anterior_pct = pct(conj.ventas, conj.semana_anterior);
    conj.var_promedio_4s_pct = pct(conj.ventas, conj.promedio_4_semanas_previas);
    conj.margen_pct = conj.resultado_estimado != null && conj.ventas ? Math.round((conj.resultado_estimado / conj.ventas) * 1000) / 10 : null;
    conj.participacion = locales.map((l) => ({ local: l.nombre, pct: conj.ventas ? Math.round((l.ventas.semana / conj.ventas) * 1000) / 10 : null }));

    // productos (Fudo): semana actual y anterior
    let productos = null;
    try { productos = await productosFudo(desde, hasta, cuentaSuc, locales); } catch (e) { productos = { error: e.message }; }

    // logística (stock de la app)
    const logistica = {};
    try {
      const { rows: mv } = await query(`SELECT tipo, count(*)::int AS n FROM movimientos WHERE (fecha AT TIME ZONE '${TZ}')::date BETWEEN $1 AND $2 GROUP BY 1`, [desde, hasta]);
      logistica.movimientos = Object.fromEntries(mv.map((x) => [x.tipo, n(x.n)]));
      const { rows: bm } = await query(`SELECT p.nombre, a.nombre AS almacen, coalesce(s.cantidad,0) AS cantidad, m.minimo FROM stock_minimos m JOIN productos p ON p.id = m.producto_id JOIN almacenes a ON a.id = m.almacen_id
        LEFT JOIN stock s ON s.almacen_id = m.almacen_id AND s.producto_id = m.producto_id WHERE coalesce(s.cantidad,0) < m.minimo AND p.activo ORDER BY (coalesce(s.cantidad,0)::float / m.minimo) LIMIT 15`);
      logistica.bajo_minimo = bm.map((x) => ({ producto: x.nombre, almacen: x.almacen, hay: n(x.cantidad), minimo: n(x.minimo) }));
      const { rows: oc } = await query(`SELECT estado, count(*)::int AS n FROM ordenes_compra WHERE (creado_en AT TIME ZONE '${TZ}')::date BETWEEN $1 AND $2 GROUP BY 1`, [desde, hasta]);
      logistica.ordenes_de_compra = Object.fromEntries(oc.map((x) => [x.estado, n(x.n)]));
      const { rows: cf } = await query('SELECT count(*)::int AS n FROM costo_fichas'); logistica.fichas_de_costo_cargadas = n(cf[0].n);
    } catch (e) { logistica.error = e.message; }

    // seguimiento de la semana anterior
    const { rows: prevInf } = await query("SELECT id, desde FROM informes_semanales WHERE estado = 'LISTO' AND desde < $1 ORDER BY desde DESC LIMIT 1", [desde]);
    let seguimiento = [];
    if (prevInf.length) {
      const { rows: pp } = await query('SELECT id, local, area, titulo, estado, nota, impacto_mensual FROM informe_propuestas WHERE informe_id = $1 ORDER BY orden', [prevInf[0].id]);
      seguimiento = pp.map((p) => ({ id: Number(p.id), local: p.local, area: p.area, titulo: p.titulo, estado: p.estado, nota: p.nota, impacto_mensual_estimado: r0(p.impacto_mensual) }));
    }

    return { periodo: { desde, hasta, semana_del_anio: Math.ceil((new Date(`${desde}T12:00:00Z`) - new Date(`${desde.slice(0, 4)}-01-01T12:00:00Z`)) / 864e5 / 7) + 1 },
      feriados_semana_y_proximas_dos: fer.map((f) => ({ fecha: iso(f.fecha), nombre: f.nombre })), locales, conjunto: conj, productos, logistica, seguimiento_semana_anterior: seguimiento,
      notas_de_datos: ['Los gastos salen del módulo Gastos de la app: lo que no se carga ahí no está. Se empezó a cargar a fines de diciembre de 2026: los resultados en null son porque todavía no hay 4 semanas de gastos cargados, no porque no haya gastos. No estimes márgenes ni resultados sin ese dato.',
        'La categoría financiera GOODS-PURCHASES se toma como costo de mercadería (variable); el resto de gastos operativos como fijos.',
        'El resultado estimado usa el costo de mercadería y los fijos promedio de 4 semanas para suavizar compras grandes.'] };
  }
  const isT = (v) => v === true || v === 't';

  async function productosFudo(desde, hasta, cuentaSuc, locales) {
    const vp = require('./ventas_producto');
    if (!vp.leerItems) return null;
    const { esCancelado } = require('./consumos');
    const ini = vp.inicioJornada(sumar(desde, -7)), fin = new Date(vp.inicioJornada(hasta).getTime() + 864e5), corte = vp.inicioJornada(desde);
    const out = [];
    for (const cta of fudo.cuentasTablero()) {
      const suc = cuentaSuc[cta.id]; const loc = locales.find((l) => l.sucursal_id === suc);
      const [prods, cats] = await Promise.all([fudo.listarCon(cta.get, '/products'), fudo.listarCon(cta.get, '/product-categories')]);
      const nomCat = new Map(cats.map((c) => [String(c.id), (c.attributes || {}).name || 'Sin categoría']));
      const info = new Map(prods.map((p) => { const rel = p.relationships && p.relationships.productCategory && p.relationships.productCategory.data; return [String(p.id), { nombre: (p.attributes || {}).name, precio: n((p.attributes || {}).price), categoria: rel ? nomCat.get(String(rel.id)) || 'Sin categoría' : 'Sin categoría' }]; }));
      const leido = await vp.leerItems(cta.get, ini, fin, () => {});
      const P = new Map(), C = new Map();
      for (const it of leido.items) {
        if (esCancelado(it, leido.ventas)) continue;
        const a = it.attributes || {}; const rel = it.relationships && it.relationships.product && it.relationships.product.data; if (!rel) continue;
        const cant = n(a.quantity ?? 1); if (cant <= 0) continue;
        const imp = Number.isFinite(Number(a.price)) ? n(a.price) : cant * n((info.get(String(rel.id)) || {}).precio);
        const esta = new Date(a.createdAt) >= corte; const k = esta ? 'a' : 'b';
        const p = info.get(String(rel.id)) || { nombre: a.name || `Producto ${rel.id}`, categoria: 'Sin categoría', precio: 0 };
        const x = P.get(rel.id) || { producto: p.nombre, categoria: p.categoria, precio_lista: p.precio, cant_a: 0, imp_a: 0, cant_b: 0, imp_b: 0 };
        x[`cant_${k}`] += cant; x[`imp_${k}`] += imp; P.set(rel.id, x);
        const c = C.get(p.categoria) || { categoria: p.categoria, imp_a: 0, imp_b: 0, cant_a: 0 }; c[`imp_${k}`] += imp; if (esta) c.cant_a += cant; C.set(p.categoria, c);
      }
      const lista = [...P.values()];
      const totA = lista.reduce((t, x) => t + x.imp_a, 0);
      const fmt = (x) => ({ producto: x.producto, categoria: x.categoria, unidades: Math.round(x.cant_a * 10) / 10, importe: r0(x.imp_a), unidades_semana_anterior: Math.round(x.cant_b * 10) / 10, var_unidades_pct: pct(x.cant_a, x.cant_b), precio_lista: r0(x.precio_lista), participacion_pct: totA ? Math.round((x.imp_a / totA) * 1000) / 10 : null });
      out.push({ local: loc ? loc.nombre : cta.nombre,
        top_por_importe: lista.sort((a, b) => b.imp_a - a.imp_a).slice(0, 20).map(fmt),
        mas_crecieron: lista.filter((x) => x.cant_b >= 3).sort((a, b) => (b.cant_a - b.cant_b) - (a.cant_a - a.cant_b)).slice(0, 6).map(fmt),
        mas_cayeron: lista.filter((x) => x.cant_b >= 3).sort((a, b) => (a.cant_a - a.cant_b) - (b.cant_a - b.cant_b)).slice(0, 6).map(fmt),
        sin_ventas_esta_semana_que_vendian: lista.filter((x) => x.cant_a === 0 && x.cant_b >= 3).slice(0, 10).map((x) => x.producto),
        categorias: [...C.values()].map((c) => ({ categoria: c.categoria, importe: r0(c.imp_a), unidades: Math.round(c.cant_a), importe_semana_anterior: r0(c.imp_b), participacion_pct: totA ? Math.round((c.imp_a / totA) * 1000) / 10 : null })).sort((a, b) => b.importe - a.importe),
        productos_distintos_vendidos: lista.filter((x) => x.cant_a > 0).length, productos_en_carta: prods.filter((p) => (p.attributes || {}).active !== false).length });
    }
    return out;
  }

  // ---------- 2. El agente ----------
  const SISTEMA = `Sos el equipo asesor de dos locales gastronómicos de Junín (provincia de Buenos Aires, Argentina) del mismo dueño: VINILO BAR y VINILO GALPÓN. Trabajás como cinco especialistas a la vez y escribís un informe semanal para el dueño:
- CONTABLE: calidad de los registros, gastos sin categoría o mal cargados, conciliación con bancos, impuestos, orden de los comprobantes.
- LOGÍSTICA: compras, stock, faltantes, mermas, proveedores, organización del personal y de los turnos.
- ECONÓMICA: resultado, márgenes, costo de mercadería, gastos fijos, punto de equilibrio, rentabilidad por producto y por día.
- COMERCIAL: ventas, ticket promedio, mix de productos, precios, días y franjas flojas, reservas, medios de cobro.
- MARKETING: cómo traer más gente y que vuelva: redes, promos, eventos, fidelización (Vinilo Coins), calendario (fiestas, feriados, verano), diferenciación entre los dos locales.

Reglas:
- Usá SOLO los números que te paso. No inventes cifras. Si falta un dato, decilo y proponé cómo conseguirlo (eso va en "datos_faltantes").
- Comparás siempre contra la semana anterior y el promedio de las 4 semanas previas; tené en cuenta la estacionalidad y los feriados.
- Las propuestas tienen que ser concretas y aplicables YA por un local chico (dueño, encargados, mozos, cocina), con pasos claros, responsable, plazo y costo.
- Cada propuesta lleva un impacto económico mensual en pesos argentinos con el cálculo explícito y sus supuestos (por ejemplo: "subir el ticket promedio 5 % en el Bar: 320 tickets/semana × $2.300 × 4,35 = $3.200.000/mes de ventas; con 62 % de margen de contribución = $1.980.000"). Sé conservador.
- Distinguí ventas de margen: si el impacto es sobre ventas, pasalo a resultado con el margen de contribución (1 − costo de mercadería %).
- Entre 6 y 10 propuestas en total, priorizadas, repartidas entre los locales y el conjunto. No repitas propuestas que siguen en curso; comentalas en "seguimiento".
- Escribí en castellano rioplatense, claro y directo, sin jerga innecesaria. Montos en pesos con separador de miles (ej. $1.250.000).`;

  const ESQUEMA = {
    type: 'object', required: ['resumen_ejecutivo', 'semaforo', 'secciones', 'propuestas'],
    properties: {
      titulo: { type: 'string' },
      resumen_ejecutivo: { type: 'string', description: '4 a 6 oraciones: cómo fue la semana, lo más importante y qué hacer primero.' },
      semaforo: { type: 'string', enum: ['verde', 'amarillo', 'rojo'] },
      secciones: { type: 'array', description: 'Una por local y una "Conjunto" (los dos juntos), en ese orden: Conjunto primero.', items: { type: 'object', required: ['local', 'situacion', 'miradas'], properties: {
        local: { type: 'string' }, semaforo: { type: 'string', enum: ['verde', 'amarillo', 'rojo'] },
        situacion: { type: 'string', description: '3 a 5 oraciones' },
        indicadores: { type: 'array', items: { type: 'object', required: ['nombre', 'valor'], properties: { nombre: { type: 'string' }, valor: { type: 'string' }, comparacion: { type: 'string' }, estado: { type: 'string', enum: ['bien', 'atento', 'mal'] }, lectura: { type: 'string' } } } },
        miradas: { type: 'object', properties: { contable: { type: 'array', items: { type: 'string' } }, logistica: { type: 'array', items: { type: 'string' } }, economica: { type: 'array', items: { type: 'string' } }, comercial: { type: 'array', items: { type: 'string' } }, marketing: { type: 'array', items: { type: 'string' } } } },
        alertas: { type: 'array', items: { type: 'string' } } } } },
      propuestas: { type: 'array', items: { type: 'object', required: ['local', 'area', 'titulo', 'por_que', 'como', 'impacto_mensual_pesos', 'calculo_impacto', 'prioridad'], properties: {
        local: { type: 'string', description: 'Nombre del local o "Conjunto"' }, area: { type: 'string', enum: ['contable', 'logistica', 'economica', 'comercial', 'marketing'] },
        titulo: { type: 'string' }, por_que: { type: 'string', description: 'El problema u oportunidad, con el dato que lo muestra' },
        como: { type: 'array', items: { type: 'string' }, description: 'Pasos concretos para aplicarla' },
        responsable: { type: 'string' }, plazo: { type: 'string' }, costo_estimado_pesos: { type: 'number' },
        impacto_mensual_pesos: { type: 'number', description: 'Mejora mensual estimada del RESULTADO (no de ventas), en pesos' },
        calculo_impacto: { type: 'string' }, prioridad: { type: 'string', enum: ['alta', 'media', 'baja'] }, indicador_seguimiento: { type: 'string' } } } },
      seguimiento: { type: 'array', items: { type: 'object', properties: { id: { type: 'number' }, titulo: { type: 'string' }, comentario: { type: 'string' } } } },
      datos_faltantes: { type: 'array', items: { type: 'object', properties: { que: { type: 'string' }, para_que: { type: 'string' }, como: { type: 'string' } } } },
    },
  };

  async function llamarAgente(datos) {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('Falta la clave de Claude (ANTHROPIC_API_KEY) en Integraciones y claves');
    // Sin tool_choice forzado (algunos modelos no lo aceptan): se pide la herramienta y, si contesta en texto, se le vuelve a pedir.
    const messages = [{ role: 'user', content: `Estos son los datos de la semana del ${datos.periodo.desde} al ${datos.periodo.hasta} (hoy es ${hoyAR()}). Analizalos y entregá el informe llamando a la herramienta entregar_informe (no lo escribas como texto).\n\n${JSON.stringify(datos)}` }];
    const uso = { input_tokens: 0, output_tokens: 0 }; let modelo = MODELO();
    for (let intento = 0; intento < 3; intento++) {
      const r = await fetch(API_URL(), {
        method: 'POST', signal: AbortSignal.timeout(10 * 60e3),
        headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODELO(), max_tokens: 20000, system: SISTEMA, tools: [{ name: 'entregar_informe', description: 'Entrega el informe semanal terminado. Es la única forma de entregarlo.', input_schema: ESQUEMA }], messages }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(`Claude respondió HTTP ${r.status}${j && j.error ? ': ' + j.error.message : ''}`);
      modelo = j.model || modelo;
      if (j.usage) { uso.input_tokens += n(j.usage.input_tokens); uso.output_tokens += n(j.usage.output_tokens); }
      const blk = (j.content || []).find((c) => c.type === 'tool_use' && c.name === 'entregar_informe');
      if (blk && blk.input && blk.input.resumen_ejecutivo) return { informe: blk.input, tokens: uso, modelo };
      if (j.stop_reason === 'max_tokens') throw new Error('El informe quedó demasiado largo y se cortó: volvé a intentar');
      messages.push({ role: 'assistant', content: j.content });
      const tu = (j.content || []).filter((c) => c.type === 'tool_use');
      messages.push({ role: 'user', content: tu.length ? tu.map((c) => ({ type: 'tool_result', tool_use_id: c.id, is_error: true, content: 'Falta completar el informe: llamá a entregar_informe con todos los campos obligatorios.' }))
        : 'Ahora entregá el informe completo llamando a la herramienta entregar_informe.' });
    }
    throw new Error('El agente no devolvió el informe');
  }

  async function generar(desde, { origen = 'MANUAL', usuario = null } = {}) {
    const hasta = sumar(desde, 6);
    if (enCurso.has(desde)) fail(409, 'Ese informe ya se está generando');
    enCurso.add(desde);
    const { rows } = await query('INSERT INTO informes_semanales (desde, hasta, origen, usuario_id, modelo) VALUES ($1,$2,$3,$4,$5) RETURNING id', [desde, hasta, origen, usuario, MODELO()]);
    const id = Number(rows[0].id);
    (async () => {
      try {
        const vs = require('./ventas_semana');
        if (process.env.INFORME_IMPORTAR !== '0' && vs.importarFudo && fudo.cuentasTablero().length) await vs.importarFudo(sumar(desde, -1), sumar(hasta, 1), null, 'AUTO').catch(() => {});
        const datos = await juntar(desde, hasta);
        await query('UPDATE informes_semanales SET datos = $2 WHERE id = $1', [id, JSON.stringify(datos)]);
        if (!datos.locales.length) throw new Error('No hay ventas cargadas para esa semana');
        const { informe, tokens, modelo } = await llamarAgente(datos);
        (informe.propuestas || []).forEach((p, i) => { p.n = i + 1; });
        await query("UPDATE informes_semanales SET informe = $2, tokens = $3, modelo = $4, estado = 'LISTO', terminado_en = now(), error = NULL WHERE id = $1", [id, JSON.stringify(informe), JSON.stringify(tokens), modelo]);
        let i = 0;
        for (const p of informe.propuestas || []) await query('INSERT INTO informe_propuestas (informe_id, orden, local, area, titulo, datos, impacto_mensual) VALUES ($1,$2,$3,$4,$5,$6,$7)',
          [id, ++i, String(p.local || 'Conjunto').slice(0, 40), String(p.area || 'comercial').slice(0, 20), String(p.titulo || '').slice(0, 200), JSON.stringify(p), Number(p.impacto_mensual_pesos) || null]);
        // las propuestas de antes que el agente da por terminadas quedan como estaban; se avisa a quienes lo pueden ver
        const { rows: us } = await query("SELECT u.id FROM usuarios u LEFT JOIN roles r ON r.codigo = u.rol WHERE u.activo AND (u.rol = 'ADMIN' OR (',' || coalesce(r.permisos,'') || ',') LIKE '%,informes,%')");
        const sem = informe.semaforo === 'rojo' ? '🔴' : informe.semaforo === 'amarillo' ? '🟡' : '🟢';
        await push.enviarAUsuarios(us.map((u) => Number(u.id)), { title: `${sem} Informe semanal listo`, body: String(informe.resumen_ejecutivo || '').slice(0, 170), url: `/#/informes?id=${id}`, tag: 'informe-semanal' }).catch(() => {});
        await query("DELETE FROM informes_semanales WHERE desde = $1 AND id <> $2 AND estado <> 'GENERANDO'", [desde, id]);
      } catch (e) {
        console.error('Informe semanal:', e.message);
        await query("UPDATE informes_semanales SET estado = 'ERROR', error = $2, terminado_en = now() WHERE id = $1", [id, String(e.message).slice(0, 500)]).catch(() => {});
      } finally { enCurso.delete(desde); }
    })();
    return id;
  }

  // Automático: los lunes desde las 9 h, el de la semana que terminó (una vez)
  async function revisarAuto() {
    if (process.env.INFORME_AUTO === '0' || !process.env.ANTHROPIC_API_KEY) return;
    const hoy = hoyAR(); if (dow(hoy) !== 'lunes' || horaAR() < 9) return;
    const desde = sumar(hoy, -7);
    const { rows } = await query("SELECT 1 FROM informes_semanales WHERE desde = $1 AND (estado <> 'ERROR' OR origen = 'AUTO')", [desde]);
    if (!rows.length) await generar(desde, { origen: 'AUTO' }).catch((e) => console.error('Informe automático:', e.message));
  }
  // Si quedó alguno "generando" por un reinicio, se marca con error
  query("UPDATE informes_semanales SET estado = 'ERROR', error = 'Se cortó por un reinicio del servidor: volvé a generarlo' WHERE estado = 'GENERANDO'").catch(() => {});
  setTimeout(() => revisarAuto().catch(() => {}), 3 * 60e3).unref();
  setInterval(() => revisarAuto().catch(() => {}), 20 * 60e3).unref();

  // ---------- 3. API ----------
  route('GET', '/api/informes', async ({ user }) => {
    permitir(user, 'informes');
    const { rows } = await query(`SELECT i.id, i.desde, i.hasta, i.estado, i.origen, i.error, i.creado_en, i.terminado_en, i.informe->>'semaforo' AS semaforo, i.informe->>'resumen_ejecutivo' AS resumen,
      (SELECT count(*) FROM informe_propuestas p WHERE p.informe_id = i.id)::int AS propuestas, (SELECT count(*) FROM informe_propuestas p WHERE p.informe_id = i.id AND p.estado = 'HECHA')::int AS hechas,
      (SELECT coalesce(sum(impacto_mensual),0) FROM informe_propuestas p WHERE p.informe_id = i.id) AS impacto
      FROM informes_semanales i ORDER BY i.desde DESC, i.id DESC LIMIT 60`);
    return { informes: rows.map((r) => ({ id: Number(r.id), desde: iso(r.desde), hasta: iso(r.hasta), estado: r.estado, origen: r.origen, error: r.error, creado_en: r.creado_en, terminado_en: r.terminado_en, semaforo: r.semaforo, resumen: r.resumen, propuestas: n(r.propuestas), hechas: n(r.hechas), impacto: n(r.impacto) })),
      ultima_semana: sumar(lunesDe(hoyAR()), -7), semana_actual: lunesDe(hoyAR()), clave_claude: !!process.env.ANTHROPIC_API_KEY, modelo: MODELO() };
  });
  route('GET', '/api/informes/:id', async ({ user, params }) => {
    permitir(user, 'informes');
    const { rows } = await query('SELECT * FROM informes_semanales WHERE id = $1', [toInt(params.id)]);
    if (!rows.length) fail(404, 'Informe inexistente');
    const r = rows[0];
    const { rows: pp } = await query('SELECT p.*, u.nombre AS actualizado_nombre FROM informe_propuestas p LEFT JOIN usuarios u ON u.id = p.actualizado_por WHERE p.informe_id = $1 ORDER BY p.orden', [r.id]);
    return { id: Number(r.id), desde: iso(r.desde), hasta: iso(r.hasta), estado: r.estado, error: r.error, origen: r.origen, modelo: r.modelo, creado_en: r.creado_en, terminado_en: r.terminado_en,
      datos: js(r.datos, null), informe: js(r.informe, null),
      propuestas: pp.map((p) => ({ id: Number(p.id), orden: n(p.orden), local: p.local, area: p.area, titulo: p.titulo, estado: p.estado, nota: p.nota, impacto_mensual: n(p.impacto_mensual), actualizado_nombre: p.actualizado_nombre, actualizado_en: p.actualizado_en, ...js(p.datos, {}) })) };
  });
  route('POST', '/api/informes', async ({ user, body }) => {
    permitir(user, 'informes');
    const d = fechaOk(body.desde) || sumar(lunesDe(hoyAR()), -7);
    const desde = lunesDe(d);
    if (desde > hoyAR()) fail(400, 'Esa semana todavía no empezó');
    return { id: await generar(desde, { usuario: user.id }) };
  });
  route('POST', '/api/informes/propuestas/:id', async ({ user, params, body }) => {
    permitir(user, 'informes');
    const est = ['PENDIENTE', 'EN_CURSO', 'HECHA', 'DESCARTADA'].includes(body.estado) ? body.estado : null;
    const { rows } = await query('UPDATE informe_propuestas SET estado = coalesce($2, estado), nota = CASE WHEN $3::text IS NULL THEN nota ELSE nullif($3::text, \'\') END, actualizado_por = $4, actualizado_en = now() WHERE id = $1 RETURNING id',
      [toInt(params.id), est, body.nota == null ? null : String(body.nota).slice(0, 500), user.id]);
    if (!rows.length) fail(404, 'Propuesta inexistente');
    return { ok: true };
  });
  route('DELETE', '/api/informes/:id', async ({ user, params }) => {
    permitir(user, 'informes');
    await query("DELETE FROM informes_semanales WHERE id = $1 AND estado <> 'GENERANDO'", [toInt(params.id)]);
    return { ok: true };
  });
};
