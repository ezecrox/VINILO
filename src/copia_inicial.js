// Copia única de los maestros desde la base de la app anterior (ORIGEN_DATABASE_URL). La base de origen se abre en modo
// solo lectura y no se modifica. Conserva los números (id) de cada registro. No copia ventas, stock, movimientos,
// fichadas, reservas, postulaciones ni nada de Fudo.
const pg = require('pg');

const TABLAS = ['roles', 'sucursales', 'almacenes', 'usuarios', 'usuario_sucursales', 'categorias', 'categoria_alias', 'productos', 'producto_sucursales', 'producto_precios', 'producto_pos', 'stock_minimos',
  'recetas', 'receta_insumos', 'costo_fichas', 'costo_ficha_items', 'proveedores', 'gasto_categorias', 'pos_categorias', 'pos_categorias_suc', 'pos_config', 'pos_mesas', 'pos_salones', 'pos_plano', 'pos_cajas', 'pos_medios', 'pos_medios_suc',
  'pos_clientes', 'pos_impresoras', 'pos_cartas', 'pos_carta_items', 'canillas', 'canilla_productos', 'web_locales', 'coins_premios', 'checklist_plantillas', 'checklist_items', 'empleo_puestos', 'feriados', 'ipc_mensual',
  'fichar_locales', 'relojes', 'sueldo_config', 'sueldo_params', 'personal_legajos', 'personal_documentos', 'fin_cuentas', 'fin_categorias', 'fin_reglas', 'ventas_pe_config', 'ventas_gasto_tipo', 'app_config'];
const VACIAR = { productos: ['fudo_id', 'fudo_bar_id', 'fudo_ing_id', 'fudo_bar_ing_id', 'fudo_sync_en', 'descripcion_error'], proveedores: ['fudo_id', 'fudo_sync_en'] };
// De la configuración quedan afuera los diagnósticos, las cargas puntuales y los juegos en curso
const FILTRO = { app_config: "clave !~ '(fudo|^diag|^prueba|^bolsa|^juego_|^precios_|^crear_|^clima|^vapid|^copia|^cp_|^ultimo)'" };

async function copiar(pool) {
  const url = process.env.ORIGEN_DATABASE_URL; if (!url) return;
  const { rows: ya } = await pool.query("SELECT 1 FROM app_config WHERE clave = 'copia_inicial'"); if (ya.length) return;
  const origen = new pg.Client({ connectionString: url, ssl: /render\.com/.test(url) ? { rejectUnauthorized: false } : false, connectionTimeoutMillis: 20000 });
  await origen.connect();
  const c = await pool.connect(), resumen = {};
  try {
    const { rows: [a] } = await origen.query('SELECT current_database() AS b, inet_server_addr()::text AS h, inet_server_port() AS p'), { rows: [b] } = await c.query('SELECT current_database() AS b, inet_server_addr()::text AS h, inet_server_port() AS p');
    if (a.b === b.b && a.h === b.h && a.p === b.p) throw new Error('la base de origen es la misma que la de destino');
    await origen.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await c.query('BEGIN');
    // Solo sobre una app recién creada: si ya se usó, no se pisa nada
    const { rows: [uso] } = await c.query('SELECT (SELECT COUNT(*) FROM pos_ventas) + (SELECT COUNT(*) FROM movimientos) + (SELECT COUNT(*) FROM gastos_foto) + (SELECT COUNT(*) FROM usuarios WHERE id > 1) AS n');
    if (Number(uso.n)) throw new Error('esta app ya tiene datos cargados');
    const cols = async (db) => { const m = new Map(); (await db.query("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND is_generated = 'NEVER' ORDER BY ordinal_position")).rows.forEach((r) => { if (!m.has(r.table_name)) m.set(r.table_name, []); m.get(r.table_name).push(r.column_name); }); return m; };
    const co = await cols(origen), cd = await cols(c), lista = TABLAS.filter((t) => co.has(t) && cd.has(t));
    // Referencias entre tablas: orden de carga, y se vacían las que apuntan a algo que no se copia
    const { rows: fks } = await c.query(`SELECT con.conrelid::regclass::text AS tabla, att.attname AS col, con.confrelid::regclass::text AS ref FROM pg_constraint con JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
      WHERE con.contype = 'f' AND con.connamespace = 'public'::regnamespace`);
    const orden = [], falta = new Set(lista);
    while (falta.size) { const listas = [...falta].filter((t) => !fks.some((f) => f.tabla === t && f.ref !== t && falta.has(f.ref))); if (!listas.length) throw new Error('referencias circulares: ' + [...falta].join(', ')); listas.forEach((t) => { orden.push(t); falta.delete(t); }); }
    const borrar = orden.filter((t) => t !== 'app_config'); await c.query(`TRUNCATE ${borrar.map((t) => `"${t}"`).join(', ')} CASCADE`);
    for (const t of orden) {
      const nulas = new Set([...(VACIAR[t] || []), ...fks.filter((f) => f.tabla === t && !lista.includes(f.ref)).map((f) => f.col)]);
      const cs = cd.get(t).filter((x) => co.get(t).includes(x) && !nulas.has(x)), nom = cs.map((x) => `"${x}"`).join(', ');
      const { rows } = await origen.query(`SELECT row_to_json(fila__)::text AS j FROM (SELECT ${nom} FROM "${t}" ${FILTRO[t] ? 'WHERE ' + FILTRO[t] : ''}) fila__`);
      for (let i = 0; i < rows.length; i += (t === 'personal_documentos' ? 1 : 500)) await c.query(`INSERT INTO "${t}" (${nom}) SELECT ${nom} FROM json_populate_recordset(NULL::"${t}", $1::json) ${t === 'app_config' ? 'ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor' : ''}`, [`[${rows.slice(i, i + (t === 'personal_documentos' ? 1 : 500)).map((r) => r.j).join(',')}]`]);
      resumen[t] = rows.length;
      if (cd.get(t).includes('id')) await c.query(`SELECT setval(pg_get_serial_sequence('"${t}"', 'id'), GREATEST((SELECT MAX(id) FROM "${t}"), 1)) WHERE pg_get_serial_sequence('"${t}"', 'id') IS NOT NULL`);
    }
    // Sin Fudo, el stock lo descuenta cada venta cobrada en la app: del almacén de su local
    await c.query(`INSERT INTO pos_config (sucursal_id, almacen_id, descuenta_stock) SELECT DISTINCT ON (sucursal_id) sucursal_id, id, TRUE FROM almacenes WHERE activo AND sucursal_id IS NOT NULL ORDER BY sucursal_id, id
      ON CONFLICT (sucursal_id) DO UPDATE SET almacen_id = COALESCE(pos_config.almacen_id, EXCLUDED.almacen_id), descuenta_stock = TRUE`);
    await c.query("INSERT INTO app_config (clave, valor) VALUES ('copia_inicial', $1)", [JSON.stringify({ fecha: new Date().toISOString(), tablas: resumen })]);
    await c.query('COMMIT');
    console.log('Copia inicial de maestros:', JSON.stringify(resumen));
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {}); console.error('Copia inicial: no se hizo.', e.message);
  } finally { c.release(); await origen.end().catch(() => {}); }
}
module.exports = { copiar };
