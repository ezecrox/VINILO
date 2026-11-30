// Consulta puntual (temporal): descuentos del Fudo del GALPON en los últimos 7 días, escritos en el log.
const fudo = require('./fudo');
module.exports = function ({ query }) {
  setTimeout(async () => {
    try {
      const { rows } = await query("SELECT 1 FROM app_config WHERE clave = 'diag_desc_20261130'");
      if (rows.length) return;
      const cta = fudo.cuentasTablero().find((c) => c.id === 'galpon'); if (!cta) return;
      const desde = new Date('2026-11-23T00:00:00-03:00');
      const ventas = [], desc = new Map();
      for (let page = 1; page <= 60; page++) {
        const d = await cta.get('/sales', { 'page[size]': 500, 'page[number]': page, sort: '-createdAt', include: 'discounts' });
        const lote = Array.isArray(d.data) ? d.data : [];
        for (const inc of d.included || []) if (inc.type === 'Discount') desc.set(String(inc.id), inc);
        let vieja = false;
        for (const v of lote) { const f = new Date((v.attributes || {}).createdAt); if (f < desde) { vieja = true; continue; } ventas.push(v); }
        if (lote.length < 500 || vieja) break;
      }
      const conDesc = ventas.filter((v) => ((v.relationships || {}).discounts || {}).data && v.relationships.discounts.data.length);
      const ej = [...desc.values()][0];
      console.log('DIAGDESC ejemplo: ' + JSON.stringify(ej || null));
      const filas = conDesc.map((v) => ({ venta: v.id, fecha: v.attributes.createdAt, total: v.attributes.total, estado: v.attributes.saleState, tipo: v.attributes.saleType, cliente: v.attributes.customerName || null,
        mesa: ((v.relationships.table || {}).data || {}).id || null, mozo: ((v.relationships.waiter || {}).data || {}).id || null,
        desc: v.relationships.discounts.data.map((x) => { const r = desc.get(String(x.id)); return r ? { id: r.id, ...r.attributes, rel: Object.fromEntries(Object.entries(r.relationships || {}).map(([k, val]) => [k, val && val.data ? val.data.id || val.data : null])) } : { id: x.id }; }) }));
      console.log(`DIAGDESC resumen: ventas=${ventas.length} con_descuento=${conDesc.length} descuentos_incluidos=${desc.size}`);
      const txt = JSON.stringify(filas);
      for (let i = 0, n = 0; i < txt.length; i += 3500, n++) console.log(`DIAGDESC parte ${n}: ` + txt.slice(i, i + 3500));
      await query("INSERT INTO app_config (clave, valor) VALUES ('diag_desc_20261130', '1') ON CONFLICT DO NOTHING");
    } catch (e) { console.warn('DIAGDESC error: ' + e.message); }
  }, 12000);
  // Segunda pasada: detalle de las ventas con descuento (ítems, mozo, mesa)
  setTimeout(async () => {
    try {
      const { rows } = await query("SELECT 1 FROM app_config WHERE clave = 'diag_desc_20261130b'");
      if (rows.length) return;
      const cta = fudo.cuentasTablero().find((c) => c.id === 'galpon'); if (!cta) return;
      const out = [];
      for (const id of ['7568', '7567', '7528', '7490', '7483', '7482', '7481', '7477', '7476', '7473']) {
        const v = await cta.get('/sales/' + id, { include: 'items,items.product,waiter,table' });
        const inc = v.included || [];
        const prod = Object.fromEntries(inc.filter((x) => x.type === 'Product').map((x) => [x.id, x.attributes.name]));
        const its = inc.filter((x) => x.type === 'Item' && !(x.attributes || {}).canceled).map((x) => ({ p: prod[((x.relationships.product || {}).data || {}).id] || ((x.relationships.product || {}).data || {}).id, q: x.attributes.quantity, $: x.attributes.price }));
        const w = inc.find((x) => x.type === 'User' || x.type === 'Waiter'); const tb = inc.find((x) => x.type === 'Table');
        out.push({ v: id, mozo: w ? (w.attributes.name || w.attributes.firstName || JSON.stringify(w.attributes).slice(0, 60)) : null, mesa: tb ? tb.attributes.number : null, items: its });
      }
      const txt = JSON.stringify(out);
      for (let i = 0, n = 0; i < txt.length; i += 3500, n++) console.log(`DIAGDESC2 parte ${n}: ` + txt.slice(i, i + 3500));
      await query("INSERT INTO app_config (clave, valor) VALUES ('diag_desc_20261130b', '1') ON CONFLICT DO NOTHING");
    } catch (e) { console.warn('DIAGDESC2 error: ' + e.message); }
  }, 15000);
};
