// Copia el plano de mesas de Fudo (salones, número, posición, forma y tamaño de cada mesa) al Salón de la app.
// Fudo ubica las mesas en una grilla (columna, fila), con forma "0" (cuadrada) o "1" (redonda) y tamaño "s" o "l".
const fudo = require('./fudo');

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r2 = (v) => Math.round(v * 100) / 100;

async function leerPlano(get) {
  let d;
  try { d = await get('/tables', { 'page[size]': 500, include: 'room' }); }
  catch (e) { if (/HTTP 400/.test(e.message)) d = await get('/tables', { 'page[size]': 500 }); else throw e; }
  const salas = new Map((d.included || []).filter((i) => i.type === 'Room').map((r) => [String(r.id), String((r.attributes || {}).name || `Salón ${r.id}`).trim().slice(0, 40)]));
  const mesas = (d.data || []).map((t) => {
    const a = t.attributes || {}; const rel = t.relationships && t.relationships.room && t.relationships.room.data;
    return { fudo_id: String(t.id), numero: String(a.number ?? a.name ?? t.id).slice(0, 20), sala_id: rel ? String(rel.id) : '', col: num(a.column), fila: num(a.row), forma: String(a.shape ?? '0'), tam: String(a.size || 's') };
  });
  return { salas, mesas };
}

// Convierte la grilla de Fudo de un salón a posiciones del plano de la app (x/y en % del plano, w/h en % del ancho)
function ubicar(mesas) {
  const maxC = Math.max(0, ...mesas.map((m) => m.col)), maxF = Math.max(0, ...mesas.map((m) => m.fila));
  const margen = 4, celda = Math.min(13, 92 / (maxC + 1), (150 - margen * 2) / (maxF + 1));
  const ancho = (maxC + 1) * celda, x0 = (100 - ancho) / 2;
  const alto = Math.max(30, Math.min(150, Math.round((maxF + 1) * celda + margen * 2)));
  const out = mesas.map((m) => {
    const grande = /^l/i.test(m.tam), forma = m.forma === '1' ? 'RED' : 'CUAD';
    const lado = r2(celda * (grande ? 0.86 : 0.64));
    const x = r2(x0 + m.col * celda + (celda - lado) / 2);
    const y = r2(((margen + m.fila * celda + (celda - lado) / 2) / alto) * 100);
    return { ...m, forma, capacidad: grande ? 4 : 2, x: Math.max(0, Math.min(98, x)), y: Math.max(0, Math.min(98, y)), w: Math.max(2, lado), h: Math.max(2, lado) };
  });
  return { alto, mesas: out };
}

module.exports = function registrarPlanoFudo({ route, query, tx, fail, permitir, toInt }) {
  const pool = { query };
  route('POST', '/api/pos/plano/fudo', async ({ user, body }) => {
    permitir(user, 'posConfig');
    const suc = toInt(body.sucursal_id); if (!suc) fail(400, 'Falta el local');
    if (user.sucursales && !user.sucursales.map(Number).includes(suc)) fail(403, 'No tenés acceso a ese local');
    let cuenta = null;
    for (const c of fudo.cuentasTablero()) if (Number(await fudo.sucursalDeCuenta(pool, c.id)) === suc) cuenta = c;
    if (!cuenta) fail(400, 'Este local no tiene una cuenta de Fudo configurada');
    const { salas, mesas } = await leerPlano(cuenta.get);
    if (!mesas.length) fail(400, 'Fudo no devolvió mesas para este local');
    // agrupar por salón y ubicar
    const porSala = new Map();
    for (const m of mesas) { const nombre = salas.get(m.sala_id) || 'Salón'; if (!porSala.has(nombre)) porSala.set(nombre, []); porSala.get(nombre).push(m); }
    const plan = [...porSala].map(([nombre, ms]) => ({ nombre, ...ubicar(ms) }));
    // estado actual en la app
    const { rows: actuales } = await query('SELECT id, sector, nombre, fudo_id, activa FROM pos_mesas WHERE sucursal_id = $1', [suc]);
    const { rows: abiertas } = await query("SELECT DISTINCT mesa_id FROM pos_ventas WHERE sucursal_id = $1 AND estado IN ('ABIERTA','CUENTA') AND mesa_id IS NOT NULL", [suc]);
    const conVenta = new Set(abiertas.map((r) => Number(r.mesa_id)));
    const { rows: salones } = await query('SELECT nombre FROM pos_salones WHERE sucursal_id = $1', [suc]);
    const { rows: elems } = await query('SELECT sector, COUNT(*)::int AS n FROM pos_plano WHERE sucursal_id = $1 GROUP BY sector', [suc]);
    const nombresFudo = new Set(plan.map((p) => p.nombre));
    const usadas = new Set(); const pares = [];
    for (const p of plan) for (const m of p.mesas) {
      const a = actuales.find((x) => x.fudo_id === m.fudo_id && !usadas.has(x.id)) || actuales.find((x) => x.activa && x.nombre === m.numero && !usadas.has(x.id)) || actuales.find((x) => x.nombre === m.numero && !usadas.has(x.id));
      if (a) usadas.add(a.id); pares.push({ sala: p.nombre, m, actual: a || null });
    }
    const sobran = actuales.filter((x) => x.activa && !usadas.has(x.id));
    const quedanAbiertas = sobran.filter((x) => conVenta.has(Number(x.id)));
    const aDesactivar = sobran.filter((x) => !conVenta.has(Number(x.id)));
    const salonesBorrar = salones.map((s) => s.nombre).filter((n) => !nombresFudo.has(n) && !quedanAbiertas.some((x) => x.sector === n));
    const elemN = (n) => (elems.find((e) => e.sector === n) || { n: 0 }).n;
    const borrarElementos = !!body.borrar_elementos;
    const resumen = {
      cuenta: cuenta.nombre,
      salones: plan.map((p) => ({ nombre: p.nombre, mesas: p.mesas.length, nuevo: !salones.some((s) => s.nombre === p.nombre), elementos: elemN(p.nombre),
        dibujo: p.mesas.map((m) => ({ n: m.numero, x: m.x, y: m.y, w: m.w, f: m.forma })), alto: p.alto })),
      nuevas: pares.filter((x) => !x.actual).length, actualizadas: pares.filter((x) => x.actual).length,
      desactivadas: aDesactivar.map((x) => `${x.sector} ${x.nombre}`), con_venta_abierta: quedanAbiertas.map((x) => `${x.sector} ${x.nombre}`),
      salones_borrar: salonesBorrar.map((n) => ({ nombre: n, elementos: elemN(n) })),
      elementos_en_salones_fudo: plan.reduce((a, p) => a + elemN(p.nombre), 0),
    };
    if (!body.aplicar) return resumen;
    await tx(async (db) => {
      let orden = 1;
      for (const p of plan) {
        await db.query('INSERT INTO pos_salones (sucursal_id, nombre, orden, alto) VALUES ($1,$2,$3,$4) ON CONFLICT (sucursal_id, nombre) DO UPDATE SET orden = EXCLUDED.orden, alto = EXCLUDED.alto', [suc, p.nombre, orden++, p.alto]);
        if (borrarElementos) await db.query('DELETE FROM pos_plano WHERE sucursal_id = $1 AND sector = $2', [suc, p.nombre]);
      }
      for (const { sala, m, actual } of pares) {
        if (actual) await db.query('UPDATE pos_mesas SET sector = $2, nombre = $3, x = $4, y = $5, forma = $6, w = $7, h = $8, capacidad = $9, fudo_id = $10, activa = TRUE WHERE id = $1', [actual.id, sala, m.numero, m.x, m.y, m.forma, m.w, m.h, m.capacidad, m.fudo_id]);
        else await db.query('INSERT INTO pos_mesas (sucursal_id, sector, nombre, x, y, forma, capacidad, w, h, fudo_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [suc, sala, m.numero, m.x, m.y, m.forma, m.capacidad, m.w, m.h, m.fudo_id]);
      }
      for (const x of aDesactivar) await db.query('UPDATE pos_mesas SET activa = FALSE WHERE id = $1', [x.id]);
      for (const n of salonesBorrar) { await db.query('DELETE FROM pos_plano WHERE sucursal_id = $1 AND sector = $2', [suc, n]); await db.query('DELETE FROM pos_salones WHERE sucursal_id = $1 AND nombre = $2', [suc, n]); }
    });
    console.log(`Plano copiado de Fudo (${cuenta.nombre}):`, JSON.stringify({ salones: plan.length, nuevas: resumen.nuevas, actualizadas: resumen.actualizadas, desactivadas: aDesactivar.length }));
    return { ...resumen, aplicado: true };
  });
};
module.exports.ubicar = ubicar;
