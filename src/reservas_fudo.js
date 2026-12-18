// Reservas sincronizadas con Fudo (API /reservations, no está en la documentación pública de Fudo).
// - Trae de Fudo las reservas de ayer a 60 días (las del portal de reservas de Fudo incluidas) y las guarda en "reservas".
// - Lo que se carga o cambia en la app (alta, confirmación, llegada, cancelación, mesa, horario) se manda a Fudo.
// Estados de Fudo: CONFIRMED, SEATED, CLOSED, CANCELLED, NO-SHOW. Fudo no tiene "por confirmar": las reservas
// de la web de la app que todavía esperan confirmación no se mandan hasta que alguien las confirma.
const crypto = require('crypto');
const fudo = require('./fudo');

const TZ = 'America/Argentina/Buenos_Aires';
const DE_FUDO = { CONFIRMED: 'CONFIRMADA', SEATED: 'LLEGO', CLOSED: 'LLEGO', CANCELLED: 'CANCELADA', 'NO-SHOW': 'NO_VINO' };
const A_FUDO = { CONFIRMADA: 'CONFIRMED', LLEGO: 'SEATED', CANCELADA: 'CANCELLED', NO_VINO: 'NO-SHOW' };
const relId = (x, rel) => { const d = x.relationships && x.relationships[rel] && x.relationships[rel].data; return d && !Array.isArray(d) ? String(d.id) : null; };
const relIds = (x, rel) => { const d = x.relationships && x.relationships[rel] && x.relationships[rel].data; return Array.isArray(d) ? d.map((y) => String(y.id)) : []; };
const fechaTxt = (f) => String(f instanceof Date ? f.toISOString() : f).slice(0, 10);

// "2026-12-20" + "20:30" (hora de Buenos Aires) → "2026-12-20T23:30:00Z"
const aUTC = (fecha, hora) => new Date(`${fechaTxt(fecha)}T${String(hora).slice(0, 5)}:00-03:00`).toISOString().replace(/\.\d{3}Z$/, 'Z');
function deUTC(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}
const hoyBA = () => deUTC(new Date().toISOString()).fecha;
const sumarDias = (f, d) => { const x = new Date(`${f}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
const errTxt = (r) => (typeof r.body === 'string' ? r.body : JSON.stringify((r.body && r.body.errors) || r.body || '')).slice(0, 240);

module.exports = function reservasFudo({ query }) {
  // cuenta de Fudo de cada sucursal
  let mapa = null, mapaEn = 0;
  async function cuentas() {
    if (mapa && Date.now() - mapaEn < 600000) return mapa;
    mapa = [];
    for (const c of fudo.cuentasTablero()) { const suc = await fudo.sucursalDeCuenta({ query }, c.id); if (suc) mapa.push({ ...c, sucursal_id: suc }); }
    mapaEn = Date.now();
    return mapa;
  }
  const cuentaDeSucursal = async (suc) => (await cuentas()).find((c) => c.sucursal_id === Number(suc)) || null;
  const enviarDe = (c) => c.get.enviar || fudo.fudoEnviar;

  // ---------------- Traer de Fudo ----------------
  async function traer(c, desde, hasta) {
    const data = [], included = [];
    for (let page = 1; page <= 20; page++) {
      const d = await c.get('/reservations', { 'page[size]': 100, 'page[number]': page, 'filter[date]': `and(gte.${aUTC(desde, '00:00')},lte.${aUTC(hasta, '23:59')})`,
        include: 'customer,tables.room', sort: 'id',
        // sin fields Fudo devuelve las reservas vacías (solo el id)
        'fields[reservation]': 'canceledAt,canceledBy,comment,createdAt,customer,date,origin,partySize,state,tables', 'fields[customer]': 'name,phone,email' });
      const lote = Array.isArray(d.data) ? d.data : []; data.push(...lote); if (Array.isArray(d.included)) included.push(...d.included);
      if (lote.length < 100) break;
    }
    const clientes = new Map(included.filter((x) => x.type === 'Customer').map((x) => [String(x.id), x.attributes || {}]));
    const { rows: ms } = await query('SELECT id, fudo_id FROM pos_mesas WHERE sucursal_id = $1 AND fudo_id IS NOT NULL', [c.sucursal_id]).catch(() => ({ rows: [] }));
    const mesaDe = new Map(ms.map((m) => [String(m.fudo_id), Number(m.id)]));
    let nuevas = 0, actualizadas = 0;
    for (const x of data) {
      const a = x.attributes || {}; if (!a.date) continue;
      const { fecha, hora } = deUTC(a.date);
      const cli = clientes.get(relId(x, 'customer')) || {};
      const estado = DE_FUDO[a.state] || 'CONFIRMADA';
      const mesa = relIds(x, 'tables').map((t) => mesaDe.get(t)).find(Boolean) || null;
      const personas = Math.max(1, Number(a.partySize) || 1);
      const { rows: ex } = await query('SELECT id, fudo_pend, estado, fecha, hora, personas, mesa_id FROM reservas WHERE fudo_cuenta = $1 AND fudo_id = $2', [c.id, String(x.id)]);
      const nombre = String(cli.name || 'Cliente de Fudo').slice(0, 80), cel = String(cli.phone || '').replace(/[^\d+]/g, '').slice(0, 20) || null;
      if (!ex.length) {
        await query(`INSERT INTO reservas (sucursal_id, token, tipo, fecha, hora, personas, nombre, celular, email, comentario, estado, origen, mesa_id, fudo_id, fudo_cuenta, fudo_cliente_id, fudo_sync_en)
          VALUES ($1,$2,'MESA',$3,$4,$5,$6,$7,$8,$9,$10,'FUDO',$11,$12,$13,$14,now())`,
        [c.sucursal_id, crypto.randomBytes(18).toString('base64url'), fecha, hora, personas, nombre, cel, cli.email ? String(cli.email).slice(0, 120) : null,
          a.comment ? String(a.comment).slice(0, 500) : null, estado, mesa, String(x.id), c.id, relId(x, 'customer')]);
        nuevas++;
      } else {
        const r = ex[0]; if (r.fudo_pend === true || r.fudo_pend === 't') continue; // hay un cambio de la app sin mandar: gana la app
        const cambio = r.estado !== estado || fechaTxt(r.fecha) !== fecha || String(r.hora).slice(0, 5) !== hora || Number(r.personas) !== personas || (mesa && Number(r.mesa_id) !== mesa);
        if (!cambio) continue;
        await query(`UPDATE reservas SET estado = $2::text, fecha = $3, hora = $4, personas = $5, mesa_id = COALESCE($6, mesa_id), fudo_sync_en = now(), actualizado_en = now(),
            cancelada_por = CASE WHEN $2::text = 'CANCELADA' AND estado <> 'CANCELADA' THEN 'LOCAL' ELSE cancelada_por END WHERE id = $1`, [r.id, estado, fecha, hora, personas, mesa]);
        actualizadas++;
      }
    }
    return { leidas: data.length, nuevas, actualizadas };
  }

  // ---------------- Mandar a Fudo ----------------
  async function cliente(c, r) {
    if (r.fudo_cliente_id) return r.fudo_cliente_id;
    const cel = String(r.celular || '').replace(/\D/g, '');
    if (cel.length >= 6) {
      const { rows } = await query("SELECT fudo_cliente_id FROM reservas WHERE fudo_cuenta = $1 AND fudo_cliente_id IS NOT NULL AND regexp_replace(COALESCE(celular, ''), '\\D', '', 'g') = $2 ORDER BY id DESC LIMIT 1", [c.id, cel]);
      if (rows[0]) return rows[0].fudo_cliente_id;
    }
    const medios = await c.get('/payment-methods', { 'page[size]': 50 }).then((d) => d.data || []).catch(() => []);
    const efectivo = medios.find((m) => (m.attributes || {}).kind === 'CASH' || (m.attributes || {}).code === 'cash') || medios[0];
    const nombres = [r.nombre, cel ? `${r.nombre} (${cel.slice(-4)})` : null, `${r.nombre} · reserva ${r.id}`].filter(Boolean);
    let ultimo = null;
    for (const nombre of nombres) {
      const attributes = { name: String(nombre).slice(0, 90), origin: 'RESERVATION' };
      if (r.celular) attributes.phone = String(r.celular).slice(0, 45);
      if (r.email && /@/.test(r.email)) attributes.email = String(r.email).slice(0, 90);
      const body = { data: { type: 'Customer', attributes, ...(efectivo ? { relationships: { paymentMethod: { data: { id: String(efectivo.id), type: 'PaymentMethod' } } } } : {}) } };
      const res = await enviarDe(c)('POST', '/customers', body);
      if (res.ok && res.body && res.body.data) return String(res.body.data.id);
      ultimo = res; if (res.status !== 422) break; // 422 = el nombre ya existe en Fudo: se prueba con otro
    }
    throw new Error(`Fudo no creó el cliente (HTTP ${ultimo && ultimo.status}): ${ultimo ? errTxt(ultimo) : ''}`);
  }

  async function mandar(id) {
    const { rows } = await query(`SELECT r.*, m.fudo_id AS mesa_fudo FROM reservas r LEFT JOIN pos_mesas m ON m.id = r.mesa_id WHERE r.id = $1`, [id]);
    const r = rows[0]; if (!r) return null;
    const c = await cuentaDeSucursal(r.sucursal_id); if (!c) return null;
    const marcar = (err) => query(`UPDATE reservas SET fudo_pend = $2, fudo_error = $3::text, fudo_sync_en = CASE WHEN $3::text IS NULL THEN now() ELSE fudo_sync_en END WHERE id = $1`, [r.id, !!err, err ? String(err).slice(0, 300) : null]);
    try {
      if (!r.fudo_id) {
        // a Fudo solo van las reservas confirmadas (o que ya llegaron), de ayer en adelante
        if (!['CONFIRMADA', 'LLEGO'].includes(r.estado) || fechaTxt(r.fecha) < sumarDias(hoyBA(), -1)) { await query('UPDATE reservas SET fudo_pend = false WHERE id = $1', [r.id]); return { omitida: true }; }
        const cid = await cliente(c, r);
        await query('UPDATE reservas SET fudo_cliente_id = $2, fudo_cuenta = $3 WHERE id = $1', [r.id, cid, c.id]);
        const comentario = [r.ocasion, r.comentario, r.tipo === 'EVENTO' ? 'EVENTO' : null].filter(Boolean).join(' · ').slice(0, 250);
        const base = { type: 'Reservation', attributes: { date: aUTC(r.fecha, r.hora), partySize: Number(r.personas), ...(comentario ? { comment: comentario } : {}) },
          relationships: { customer: { data: { id: cid, type: 'Customer' } } } };
        let res = await enviarDe(c)('POST', '/reservations', { data: r.mesa_fudo ? { ...base, relationships: { ...base.relationships, tables: { data: [{ id: String(r.mesa_fudo), type: 'Table' }] } } } : base });
        if (!res.ok && r.mesa_fudo) res = await enviarDe(c)('POST', '/reservations', { data: base });
        if (!res.ok || !(res.body && res.body.data)) throw new Error(`Fudo no aceptó la reserva (HTTP ${res.status}): ${errTxt(res)}`);
        const fid = String(res.body.data.id);
        await query('UPDATE reservas SET fudo_id = $2, fudo_cuenta = $3 WHERE id = $1', [r.id, fid, c.id]);
        if (r.estado === 'LLEGO') await enviarDe(c)('PATCH', `/reservations/${fid}`, { data: { id: fid, type: 'Reservation', attributes: { state: 'SEATED' } } });
        await marcar(null);
        return { creada: fid };
      }
      const attributes = { date: aUTC(r.fecha, r.hora), partySize: Number(r.personas) };
      if (A_FUDO[r.estado]) attributes.state = A_FUDO[r.estado];
      const cuerpo = (conMesa) => ({ data: { id: String(r.fudo_id), type: 'Reservation', attributes, ...(conMesa && r.mesa_fudo ? { relationships: { tables: { data: [{ id: String(r.mesa_fudo), type: 'Table' }] } } } : {}) } });
      let res = await enviarDe(c)('PATCH', `/reservations/${r.fudo_id}`, cuerpo(true));
      if (!res.ok && r.mesa_fudo) res = await enviarDe(c)('PATCH', `/reservations/${r.fudo_id}`, cuerpo(false));
      if (!res.ok) throw new Error(`Fudo no aceptó el cambio (HTTP ${res.status}): ${errTxt(res)}`);
      await marcar(null);
      return { actualizada: r.fudo_id };
    } catch (e) {
      console.warn(`Reserva ${r.id} → Fudo:`, e.message);
      await marcar(e.message);
      return { error: e.message };
    }
  }

  // Marca una reserva para mandar a Fudo y la manda (se espera hasta 8 s; si tarda, sigue en segundo plano)
  async function despues(id) {
    const c = await (async () => { const { rows } = await query('SELECT sucursal_id FROM reservas WHERE id = $1', [id]); return rows[0] ? cuentaDeSucursal(rows[0].sucursal_id) : null; })().catch(() => null);
    if (!c) return null;
    await query('UPDATE reservas SET fudo_pend = true WHERE id = $1', [id]);
    return Promise.race([mandar(id), new Promise((ok) => setTimeout(() => ok({ demora: true }), 8000))]);
  }

  // Sincronización completa: primero lo pendiente de la app, después lo de Fudo
  let corriendo = null; const ultima = {};
  async function sincronizar(sucursales = null) {
    if (corriendo) return corriendo;
    corriendo = (async () => {
      const out = [];
      for (const c of await cuentas()) {
        if (sucursales && !sucursales.includes(c.sucursal_id)) continue;
        const res = { cuenta: c.nombre, sucursal_id: c.sucursal_id };
        try {
          const { rows: pend } = await query('SELECT id FROM reservas WHERE sucursal_id = $1 AND fudo_pend ORDER BY id LIMIT 50', [c.sucursal_id]);
          for (const p of pend) await mandar(Number(p.id));
          Object.assign(res, await traer(c, sumarDias(hoyBA(), -1), sumarDias(hoyBA(), 60)), { enviadas: pend.length });
        } catch (e) { res.error = e.message; console.warn(`Reservas Fudo (${c.nombre}):`, e.message); }
        ultima[c.sucursal_id] = { en: new Date().toISOString(), ...res };
        out.push(res);
      }
      return out;
    })().finally(() => { corriendo = null; });
    return corriendo;
  }
  const estado = async (suc) => { const c = await cuentaDeSucursal(suc); return c ? { conectada: true, cuenta: c.nombre, ultima: ultima[Number(suc)] || null } : { conectada: false }; };

  // cada 5 minutos (FUDO_SYNC_MINUTES=0 lo apaga, como el resto de Fudo)
  if (fudo.configurado() && Number(process.env.FUDO_SYNC_MINUTES ?? 30) > 0) {
    setTimeout(() => sincronizar().then((r) => console.log('Reservas Fudo (ARRANQUE):', JSON.stringify(r))).catch(() => {}), 45000);
    setInterval(() => sincronizar().catch(() => {}), 5 * 60000);
  }
  return { sincronizar, despues, estado, cuentaDeSucursal };
};
