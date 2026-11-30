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
};
