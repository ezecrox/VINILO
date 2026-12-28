// TEMPORAL (una sola vez, solo app nueva): unifica los productos repetidos en los dos locales y borra los inactivos. Pedido del 28/12/2026.
const CLAVE = 'limpieza_repetidos_20261228';
// Los que estaban inactivos al confirmarlo
const INACTIVOS = [506,418,501,564,532,533,712,324,594,585,584,300,386,565,502,303,656,311,588,541,514,513,388,526,595,307,525,653,229,268,622,623,699,429,535,422,397,387,657,20,352,351,569,659,936,618,407,383,665,467,437,685,436,625,470,411,390,491,609,624,548,401,554,458,509,466,522,613,614,530,543,645,510,293,576,292,348,726,463,648,571,700,505,642,378,394,619,531,485,559,628,279,566,212,211,687,664,512,538,516,638,308,503,601,692,695,694,693,306,654,391,524,604,464,400,682,521,314,637,313,454,539,583,426,432,674,433,431,281,698,446,589,450,453,455,452,451,404,572,667,574,679,727,553,442,544,338,683,707,523,671,670,461,288,570,392,275,447,568,251,252,250,210,617,408,287,599,555,278,527,489,410,262,649,247,248,254,255,253,600,616,556,416,301,575,573,413,316,476,504,471,472,487,495,496,479,478,480,475,474,473,500,184,550,552,312,481,498,417,289,269,302,441,469,592,379,406,612,405,374,277,631,607,640,305,704,424,579,578,635,634,282,257,465,560,582,580,382,384,385,689,290,440,38,499,534,444,110,490,507,508,367,286,209,615,310,597,596,567];
// queda: producto compartido · copias: se borran · precios por sucursal (1 Bar, 2 Galpón)
const UNIR = [
  { queda: 108, nombre: 'Te de cazador', copias: [934], precios: { 1: 12000, 2: 13000 } },
  { queda: 948, nombre: 'Tinto de Verano', copias: [273], precios: { 1: 4500, 2: 4500 } },
  { queda: 947, nombre: 'Irlandés Errante', copias: [691], precios: { 1: 12500, 2: 14000 } },
];
async function limpiar(pool) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const { rows: m } = await c.query('SELECT clave FROM app_config WHERE clave = ANY($1::text[])', [['copia_inicial', CLAVE]]);
    if (!m.some((r) => r.clave === 'copia_inicial') || m.some((r) => r.clave === CLAVE)) { await c.query('ROLLBACK'); return; }
    const antes = Number((await c.query('SELECT COUNT(*) AS n FROM productos')).rows[0].n);
    // Si alguno se empezó a usar mientras tanto, no se borra nada de él
    const { rows: refs } = await c.query(`SELECT conrelid::regclass::text AS t, a.attname AS col FROM pg_constraint k JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
      WHERE k.contype = 'f' AND k.confrelid = 'productos'::regclass AND k.conrelid::regclass::text NOT IN ('producto_sucursales', 'producto_precios')`);
    const libre = refs.map((r) => `NOT EXISTS (SELECT 1 FROM ${r.t} z WHERE z."${r.col}" = p.id)`).join(' AND ');
    for (const u of UNIR) {
      const { rows } = await c.query('SELECT 1 FROM productos WHERE id = $1 AND nombre = $2 AND activo', [u.queda, u.nombre]);
      if (!rows.length) throw new Error('no está ' + u.nombre);
      const d = await c.query(`DELETE FROM productos p WHERE id = ANY($1::int[]) AND ${libre} RETURNING id`, [u.copias]);
      if (d.rows.length !== u.copias.length) throw new Error('la copia de ' + u.nombre + ' ya se usó');
      for (const [s, precio] of Object.entries(u.precios)) {
        await c.query('INSERT INTO producto_sucursales (producto_id, sucursal_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [u.queda, Number(s)]);
        await c.query('INSERT INTO producto_precios (producto_id, sucursal_id, precio) VALUES ($1,$2,$3) ON CONFLICT (producto_id, sucursal_id) DO UPDATE SET precio = EXCLUDED.precio, actualizado_en = now()', [u.queda, Number(s), precio]);
      }
    }
    const i = await c.query(`DELETE FROM productos p WHERE NOT activo AND id = ANY($1::int[]) AND ${libre} RETURNING id`, [INACTIVOS]);
    const r = JSON.stringify({ antes, inactivos: i.rows.length, despues: Number((await c.query('SELECT COUNT(*) AS n FROM productos')).rows[0].n) });
    await c.query('INSERT INTO app_config (clave, valor) VALUES ($1, $2)', [CLAVE, r]);
    await c.query('COMMIT'); console.log('Limpieza de repetidos:', r);
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); console.error('Limpieza de repetidos: no se hizo.', e.message); } finally { c.release(); }
}
module.exports = { limpiar };
