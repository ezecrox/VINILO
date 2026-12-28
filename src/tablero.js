// Tablero en vivo de cada local con las ventas de la app: mesas, comensales, ventas de la jornada, evolución y lo más vendido.
const V = require('./local');
const TZ = 'America/Argentina/Buenos_Aires';
const PASO_MIN = 15;      // resolución de la curva
const CACHE_MS = 15e3;

const esSalon = (v) => v.tipo === 'SALON';
const TIPO = { SALON: 'Salón', MOSTRADOR: 'Mostrador', DELIVERY: 'Delivery' };

// ---- Cálculos ----
function serie(ventas, desde, hasta) {
  const pts = [];
  const inicio = new Date(Math.ceil(desde.getTime() / (PASO_MIN * 60e3)) * PASO_MIN * 60e3);
  for (let t = inicio.getTime(); t <= hasta.getTime(); t += PASO_MIN * 60e3) {
    const abiertas = ventas.filter((v) => !v.anulada && esSalon(v) && v.creada && v.creada.getTime() <= t && (!v.cerrada || v.cerrada.getTime() > t) && (v.cerrada || v.abierta));
    pts.push({ t: new Date(t).toISOString(), comensales: abiertas.reduce((s, v) => s + v.personas, 0), mesas: new Set(abiertas.map((v) => v.mesa || v.id)).size });
  }
  return pts;
}
function porHora(ventas, desde, hasta) {
  const h = new Map();
  for (let t = new Date(desde); t <= hasta; t = new Date(t.getTime() + 3600e3)) {
    const k = Number(t.toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hour12: false })) % 24; h.set(k, { hora: k, ventas: 0, tickets: 0, comensales: 0 });
  }
  for (const v of ventas) {
    if (v.anulada || !v.creada) continue;
    const k = Number(v.creada.toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hour12: false })) % 24;
    const x = h.get(k); if (!x) continue;
    x.ventas += v.total; x.tickets++; x.comensales += v.personas;
  }
  return [...h.values()];
}

const cache = {}, cacheComp = {};

async function armar(db, cta) {
  const ahora = new Date(), { fecha, desde } = V.inicioJornada(ahora);
  const [todas, items, m, sal] = await Promise.all([V.ventas(db, cta.sucursal_id, desde, null, { abiertas: true }), V.items(db, cta.sucursal_id, desde),
    db.query('SELECT id, nombre, sector, capacidad FROM pos_mesas WHERE sucursal_id = $1 AND activa ORDER BY sector, nombre', [cta.sucursal_id]), db.query('SELECT nombre FROM pos_salones WHERE sucursal_id = $1 ORDER BY orden, nombre', [cta.sucursal_id])]);
  const validas = todas.filter((v) => !v.anulada), abiertas = validas.filter((v) => v.abierta), cerradas = validas.filter((v) => v.cerrada_ok), salon = validas.filter(esSalon);
  const suma = (xs) => xs.reduce((t, v) => t + v.total, 0), pers = (xs) => xs.reduce((t, v) => t + v.personas, 0);
  const permanencias = cerradas.filter((v) => esSalon(v) && v.cerrada).map((v) => (v.cerrada - v.creada) / 60e3).filter((x) => x > 2 && x < 600);
  const mix = {}; for (const v of validas) { const k = TIPO[v.tipo] || v.tipo; mix[k] = mix[k] || { tipo: k, tickets: 0, total: 0 }; mix[k].tickets++; mix[k].total += v.total; }
  const top = new Map(); for (const it of items) { const x = top.get(it.producto) || { producto: it.nombre, cantidad: 0, importe: 0 }; x.cantidad += it.cantidad; x.importe += it.importe; top.set(it.producto, x); }
  const deMesa = new Map(abiertas.filter((v) => v.mesa).map((v) => [v.mesa, v]));
  const mapa = m.rows.map((t) => { const v = deMesa.get(String(t.id));
    return { id: String(t.id), numero: t.nombre, sala_id: t.sector, ocupada: !!v, personas: v ? v.personas : 0, total: v ? v.total : 0, desde: v ? v.creada.toISOString() : null, minutos: v ? Math.round((ahora - v.creada) / 60e3) : null }; });
  const ocupadas = mapa.filter((x) => x.ocupada), salas = [...new Set([...sal.rows.map((r) => r.nombre), ...m.rows.map((r) => r.sector)])].map((n) => ({ id: n, nombre: n }));
  const ser = serie(validas, new Date(Math.max(desde.getTime(), Math.min(...validas.map((v) => v.creada.getTime()), ahora.getTime()) - PASO_MIN * 60e3)), ahora);
  const pico = ser.reduce((b, p) => (p.comensales > b.comensales ? p : b), { comensales: 0, t: null }), cs = cerradas.filter(esSalon), persC = pers(cs);
  return {
    jornada: fecha, desde: desde.toISOString(), actualizado: ahora.toISOString(),
    kpi: {
      mesas_ocupadas: ocupadas.length, mesas_total: mapa.length, comensales: pers(abiertas.filter(esSalon)),
      ventas_cerradas: Math.round(suma(cerradas)), ventas_abiertas: Math.round(suma(abiertas)), tickets_cerrados: cerradas.length, tickets_abiertos: abiertas.length,
      ticket_promedio: cerradas.length ? Math.round(suma(cerradas) / cerradas.length) : 0, por_comensal: persC ? Math.round(suma(cs) / persC) : 0,
      comensales_jornada: pers(salon), permanencia_min: permanencias.length ? Math.round(permanencias.reduce((a, b) => a + b, 0) / permanencias.length) : null,
      pico_comensales: pico.comensales, pico_hora: pico.t,
    },
    salas, mapa, largas: ocupadas.filter((x) => x.minutos >= 150).sort((a, b) => b.minutos - a.minutos).slice(0, 6), serie: ser,
    por_hora: porHora(validas, desde, ahora).filter((x, i, arr) => arr.slice(0, i + 1).some((y) => y.tickets) || x.tickets),
    mix: Object.values(mix).sort((a, b) => b.total - a.total), top: [...top.values()].sort((a, b) => b.cantidad - a.cantidad).slice(0, 8), personas_informadas: true,
  };
}

// Comparación con el mismo día de la semana anterior, hasta la misma hora (se cachea por jornada)
async function comparacion(db, cta) {
  const ahora = new Date();
  const { fecha, desde } = V.inicioJornada(ahora);
  const d0 = new Date(desde.getTime() - 7 * 86400e3), hasta = new Date(ahora.getTime() - 7 * 86400e3);
  const cc = cacheComp[cta.id];
  if (!cc || cc.fecha !== fecha) {
    const vs = (await V.ventas(db, cta.sucursal_id, d0, new Date(d0.getTime() + 24 * 3600e3))).filter((v) => !v.anulada);
    cacheComp[cta.id] = { fecha, datos: vs };
  }
  const vs = cacheComp[cta.id].datos;
  const hastaAhora = vs.filter((v) => v.creada && v.creada <= hasta);
  return {
    fecha: d0.toISOString().slice(0, 10),
    ventas_a_esta_hora: Math.round(hastaAhora.reduce((s, v) => s + v.total, 0)), tickets_a_esta_hora: hastaAhora.length,
    comensales_a_esta_hora: hastaAhora.filter(esSalon).reduce((s, v) => s + v.personas, 0),
    ventas_total_dia: Math.round(vs.reduce((s, v) => s + v.total, 0)),
    serie: serie(vs, d0, new Date(d0.getTime() + 24 * 3600e3 - 1)).map((p) => ({ ...p, t: new Date(new Date(p.t).getTime() + 7 * 86400e3).toISOString() })),
  };
}

module.exports = function registrarTablero({ route, query, fail, permitir }) {
  const db = { query };
  const cuenta = async (url, user) => { const cs = await V.cuentasDeUsuario(db, user); if (!cs.length) fail(403, 'No tenés ningún local asignado'); return cs.find((x) => x.id === url.searchParams.get('cuenta')) || cs[0]; };
  route('GET', '/api/tablero/cuentas', async ({ user }) => { permitir(user, 'tablero'); return (await V.cuentasDeUsuario(db, user)).map(({ id, nombre }) => ({ id, nombre })); });
  route('GET', '/api/tablero', async ({ user, url }) => {
    permitir(user, 'tablero');
    const cta = await cuenta(url, user), ch = cache[cta.id];
    if (ch && Date.now() - ch.t < CACHE_MS && !url.searchParams.get('t')) return ch.datos;
    const datos = { ...(await armar(db, cta)), cuenta: cta.id, sucursal: cta.nombre }; cache[cta.id] = { t: Date.now(), datos }; return datos;
  });
  route('GET', '/api/tablero/comparacion', async ({ user, url }) => { permitir(user, 'tablero'); return comparacion(db, await cuenta(url, user)); });
};
