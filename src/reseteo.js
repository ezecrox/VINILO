// Reseteo de maestros y transacciones (solo ADMIN).
// Resguardos: muestra cuántos registros se borran, obliga a descargar una copia (JSON) antes,
// pide la contraseña y escribir BORRAR, y hace todo en una sola transacción (si algo falla no se borra nada).
// Nunca toca: usuarios, roles, sucursales, almacenes, configuración, ni los comprobantes fiscales de ARCA.

// Cada grupo: tablas que se vacían (en orden) y desvinculaciones previas (SET NULL) para no romper lo que queda.
const GRUPOS = [
  { clave: 'ventas', tipo: 'Transacciones', nombre: 'Ventas del POS, caja y cuentas corrientes', desc: 'Ventas, ítems, pagos, turnos de caja, movimientos de caja, movimientos de cuentas corrientes, pedidos online y cola de impresión. Los comprobantes de ARCA (facturas y notas de crédito) se conservan siempre: son registros fiscales.',
    antes: ['UPDATE pos_comprobantes SET venta_id = NULL'],
    tablas: ['pos_impresiones', 'pos_pedidos_online', 'pos_cc_movs', 'pos_pagos', 'pos_caja_movs', 'pos_venta_items', 'pos_ventas', 'pos_turnos'] },
  { clave: 'stock', tipo: 'Transacciones', nombre: 'Movimientos y stock', desc: 'Stock de todos los almacenes (queda en cero), movimientos (recepciones, transferencias, consumos, ajustes), conteos e importaciones de consumo de Fudo (con los consumos del personal importados).',
    antes: ['UPDATE pos_ventas SET movimiento_id = NULL'],
    tablas: ['conteo_items', 'conteos', 'consumo_import_items', 'consumos_personal', 'consumo_importaciones', 'movimiento_items', 'movimientos', 'stock'] },
  { clave: 'compras', tipo: 'Transacciones', nombre: 'Órdenes de compra y notas de pedido', desc: 'Órdenes de compra a proveedores (con sus archivos) y notas de pedido internas.',
    antes: ['UPDATE movimientos SET oc_id = NULL, pedido_id = NULL'],
    tablas: ['oc_archivos', 'oc_items', 'ordenes_compra', 'pedido_items', 'pedidos'] },
  { clave: 'gastos', tipo: 'Transacciones', nombre: 'Gastos y pagos a proveedores', desc: 'Gastos con sus fotos y renglones, borradores, pagos, saldos de cuentas corrientes de proveedores y lo aprendido de cada proveedor (las categorías se conservan). El stock y los costos quedan como están.',
    tablas: ['gasto_costos', 'gasto_items', 'gasto_pagos', 'gasto_equivalencias', 'gastos_foto'] },
  { clave: 'ventasImportadas', tipo: 'Transacciones', nombre: 'Ventas importadas (tablero semanal)', desc: 'Cobros por día y medio de pago importados de Fudo o de archivos CSV para el tablero semanal (se pueden volver a importar).', tablas: ['ventas_imp_cobros', 'ventas_imp_dias', 'ventas_imp_log'] },
  { clave: 'reservas', tipo: 'Transacciones', nombre: 'Reservas', desc: 'Reservas y consultas de eventos de la web y del teléfono (la configuración de la web se conserva).', tablas: ['reservas'] },
  { clave: 'barriles', tipo: 'Transacciones', nombre: 'Barriles de cerveza', desc: 'Barriles en depósito, conectados y terminados, con sus mermas y mediciones (las canillas y sus productos se conservan).', tablas: ['barril_ajustes', 'barriles'] },
  { clave: 'presupuestos', tipo: 'Transacciones', nombre: 'Presupuestos de eventos', desc: 'Todos los presupuestos (los links que ya se mandaron dejan de funcionar).', tablas: ['presupuestos'] },
  { clave: 'personal', tipo: 'Transacciones', nombre: 'Registros del personal', desc: 'Fichadas, solicitudes (adelantos, vacaciones, licencias) y checklists completados.',
    tablas: ['fichadas', 'solicitud_archivos', 'solicitudes', 'checklist_respuestas', 'checklist_registros'] },
  { clave: 'coins', tipo: 'Transacciones', nombre: 'Movimientos de Vinilo Coins', desc: 'Puntos ganados y canjeados y cupones de los clientes (los clientes quedan con saldo cero).', tablas: ['coins_cupones', 'coins_movimientos'] },
  { clave: 'registros', tipo: 'Transacciones', nombre: 'Historial y registros', desc: 'Registro de accesos, sincronizaciones con Fudo, notificaciones, envíos de push, avisos leídos y partidas de los juegos.',
    tablas: ['login_log', 'fudo_sync_log', 'notificaciones', 'push_envios', 'avisos_leidos', 'juego_partidas'] },
  { clave: 'productos', tipo: 'Maestros', nombre: 'Productos e ingredientes', requiere: ['stock', 'compras'], desc: 'Productos, ingredientes, categorías, precios, costos y fichas de costo, ajustes del POS por sucursal, recetas y stock mínimo. Mientras Fudo siga conectado, en la próxima sincronización se vuelven a traer los productos de Fudo.',
    antes: ['UPDATE pos_venta_items SET producto_id = NULL', 'UPDATE consumos_personal SET producto_id = NULL'],
    tablas: ['stock_minimos', 'pos_carta_items', 'canilla_productos', 'costo_historial', 'costo_ficha_items', 'costo_fichas', 'receta_insumos', 'recetas', 'producto_pos', 'producto_precios', 'producto_sucursales', 'productos', 'categoria_alias', 'categorias'] },
  { clave: 'proveedores', tipo: 'Maestros', nombre: 'Proveedores', requiere: ['compras', 'gastos'], desc: 'Proveedores (los usuarios de tipo proveedor quedan sin proveedor asignado). Mientras Fudo siga conectado, se vuelven a traer en la próxima sincronización.',
    antes: ['UPDATE movimientos SET proveedor_id = NULL', 'UPDATE usuarios SET proveedor_id = NULL', 'UPDATE notificaciones SET proveedor_id = NULL'],
    tablas: ['proveedores'] },
  { clave: 'clientes', tipo: 'Maestros', nombre: 'Clientes y cuentas corrientes del POS', desc: 'Clientes del POS con sus cuentas corrientes (las ventas ya hechas quedan sin cliente asignado).',
    antes: ['DELETE FROM pos_cc_movs', 'UPDATE pos_pagos SET cliente_id = NULL', 'UPDATE pos_ventas SET cliente_id = NULL'],
    tablas: ['pos_clientes'] },
  { clave: 'coins_clientes', tipo: 'Maestros', nombre: 'Clientes de Vinilo Coins', requiere: ['coins'], desc: 'Clientes registrados en Vinilo Coins.', tablas: ['coins_clientes'] },
  { clave: 'mesas', tipo: 'Maestros', nombre: 'Mesas, salones y plano', desc: 'Mesas, banquetas, salones y elementos del plano de todas las sucursales (las ventas ya hechas quedan sin mesa).',
    antes: ['UPDATE pos_ventas SET mesa_id = NULL', 'UPDATE pos_pedidos_online SET mesa_id = NULL'],
    tablas: ['pos_plano', 'pos_mesas', 'pos_salones'] },
];
const POR_CLAVE = new Map(GRUPOS.map((g) => [g.clave, g]));
const ORDEN = GRUPOS.map((g) => g.clave); // primero transacciones, después maestros

module.exports = function registrarReseteo({ route, query, tx, fail, verifyPassword }) {
  const soloAdmin = (user) => { if (user.rol !== 'ADMIN' || user.ver_como) fail(403, 'Solo el administrador puede resetear datos'); };
  async function existe(t) { const { rows } = await query('SELECT to_regclass($1) AS r', [`public.${t}`]); return !!rows[0].r; }
  async function contar(t) { if (!(await existe(t))) return 0; const { rows } = await query(`SELECT COUNT(*) AS c FROM ${t}`); return Number(rows[0].c); }
  function elegir(lista) {
    const set = new Set((Array.isArray(lista) ? lista : []).filter((k) => POR_CLAVE.has(k)));
    if (!set.size) fail(400, 'Elegí qué querés resetear');
    for (const k of [...set]) for (const r of POR_CLAVE.get(k).requiere || []) set.add(r); // dependencias obligatorias
    return ORDEN.filter((k) => set.has(k));
  }

  route('GET', '/api/admin/reseteo', async ({ user }) => {
    soloAdmin(user);
    const out = [];
    for (const g of GRUPOS) { let total = 0; const detalle = {}; for (const t of g.tablas) { const c = await contar(t); detalle[t] = c; total += c; } out.push({ clave: g.clave, tipo: g.tipo, nombre: g.nombre, desc: g.desc, requiere: g.requiere || [], total, detalle }); }
    const { rows } = await query("SELECT valor FROM app_config WHERE clave = 'ultimo_reseteo'");
    return { grupos: out, ultimo: rows[0] ? JSON.parse(rows[0].valor) : null };
  });
  // Copia de respaldo de todo lo que se va a borrar (se descarga antes de resetear)
  route('POST', '/api/admin/reseteo/respaldo', async ({ user, body }) => {
    soloAdmin(user);
    const claves = elegir(body.grupos), datos = {};
    for (const k of claves) for (const t of POR_CLAVE.get(k).tablas) if (await existe(t)) datos[t] = (await query(`SELECT * FROM ${t}`)).rows;
    return { app: 'VINILO APP', tipo: 'respaldo-antes-de-reseteo', fecha: new Date().toISOString(), por: user.nombre, grupos: claves, datos };
  });
  route('POST', '/api/admin/reseteo', async ({ user, body }) => {
    soloAdmin(user);
    if (String(body.confirmacion || '').trim().toUpperCase() !== 'BORRAR') fail(400, 'Escribí BORRAR para confirmar');
    const { rows: u } = await query('SELECT password_hash FROM usuarios WHERE id = $1', [user.id]);
    if (!u[0] || !verifyPassword(String(body.password || ''), u[0].password_hash)) fail(403, 'La contraseña no es correcta');
    if (!body.respaldo_descargado) fail(400, 'Primero descargá la copia de respaldo');
    const claves = elegir(body.grupos);
    const borrados = {};
    await tx(async (db) => {
      for (const k of claves) {
        const g = POR_CLAVE.get(k);
        for (const sql of g.antes || []) { const t = sql.match(/(?:UPDATE|FROM)\s+(\w+)/i)[1]; if (await existe(t)) await db.query(sql); }
        for (const t of g.tablas) { if (!(await existe(t))) continue; const r = await db.query(`DELETE FROM ${t}`); borrados[t] = r.rowCount; }
      }
      const reg = { fecha: new Date().toISOString(), por: user.nombre, grupos: claves.map((k) => POR_CLAVE.get(k).nombre), registros: Object.values(borrados).reduce((a, b) => a + (b || 0), 0) };
      await db.query("INSERT INTO app_config (clave, valor) VALUES ('ultimo_reseteo', $1) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor", [JSON.stringify(reg)]);
    });
    console.log(`RESETEO por ${user.username}: ${claves.join(', ')} →`, borrados);
    return { ok: true, grupos: claves, borrados };
  });
};
module.exports.GRUPOS = GRUPOS;
