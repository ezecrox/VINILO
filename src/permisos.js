// Catálogo de permisos configurables por rol (puntos de menú y acciones).
const CATALOGO = [
  { grupo: 'General', clave: 'tablero', menu: 'Tablero en vivo', desc: 'Ver el estado del bar en vivo: mesas, comensales y ventas de la jornada' },
  { grupo: 'General', clave: 'avisos', menu: 'Avisos en el panel', desc: 'Publicar avisos que aparecen en el Panel de todos los usuarios (o de algunos roles o sucursales)' },
  { grupo: 'Juegos', clave: 'juegos', menu: 'Bolsa de tragos', desc: 'Ver la bolsa de tragos: precios que suben y bajan según las ventas (para mostrar en una pantalla)' },
  { grupo: 'Juegos', clave: 'juegosCrash', menu: 'Bolsa de tragos', desc: 'Lanzar un CRASH en la bolsa (bajan todos los precios por unos minutos)', requiere: 'juegos' },
  { grupo: 'Juegos', clave: 'juegosControl', menu: 'Pizzaiolo (juego QR)', desc: 'Reiniciar el ranking del Pizzaiolo y mostrar el podio del ganador', requiere: 'juegos' },
  { grupo: 'Ventas (POS)', clave: 'posVender', menu: 'Salón / Mostrador / Delivery', desc: 'Mozo o vendedor: abrir mesas, tomar pedidos, enviar comandas a cocina y barra, pedir la cuenta e imprimir la precuenta' },
  { grupo: 'Ventas (POS)', clave: 'posCobrar', menu: 'Salón / Mostrador / Delivery', desc: 'Cobrar ventas (con la caja abierta), hacer descuentos y emitir la factura electrónica', requiere: 'posVender' },
  { grupo: 'Ventas (POS)', clave: 'posAnular', menu: 'Salón / Ventas', desc: 'Anular ítems ya enviados a cocina, anular ventas cobradas y hacer notas de crédito', requiere: 'posVender' },
  { grupo: 'Ventas (POS)', clave: 'posCaja', menu: 'Caja', desc: 'Abrir y cerrar la caja, registrar ingresos, egresos y retiros, y hacer el arqueo' },
  { grupo: 'Ventas (POS)', clave: 'posCocina', menu: 'Cocina / Barra', desc: 'Ver las comandas en la pantalla de cocina o barra y marcarlas como listas' },
  { grupo: 'Ventas (POS)', clave: 'posCuentas', menu: 'Cuentas corrientes', desc: 'Clientes, cuentas corrientes y cobro de saldos' },
  { grupo: 'Ventas (POS)', clave: 'posReportes', menu: 'Ventas y reportes', desc: 'Historial de ventas, comprobantes, cierres de caja y reportes' },
  { grupo: 'Ventas (POS)', clave: 'ventasSemana', menu: 'Tablero semanal de ventas', desc: 'Ver las ventas de los dos locales por día y por tipo de cobro, semana a semana, y cargar ventas viejas desde un archivo' },
  { grupo: 'Ventas (POS)', clave: 'reservas', menu: 'Reservas', desc: 'Ver la agenda de reservas, confirmarlas, cancelarlas, marcar llegadas, asignar mesa y cargar reservas por teléfono' },
  { grupo: 'Ventas (POS)', clave: 'reservasConfig', menu: 'Reservas', desc: 'Configurar la página web (datos de los locales, horarios, carta) y los cupos y horarios de reservas', requiere: 'reservas' },
  { grupo: 'Ventas (POS)', clave: 'canillas', menu: 'Canillas', desc: 'Ver las canillas de cerveza, cargar barriles, cambiar el barril de una canilla y registrar mermas y mediciones' },
  { grupo: 'Ventas (POS)', clave: 'canillasConfig', menu: 'Canillas', desc: 'Crear canillas y elegir qué productos del POS salen de cada una (con sus ml)', requiere: 'canillas' },
  { grupo: 'Ventas (POS)', clave: 'presupuestos', menu: 'Presupuestos de eventos', desc: 'Armar presupuestos de eventos con los precios del maestro de productos y compartirlos con el cliente' },
  { grupo: 'Ventas (POS)', clave: 'posConfig', menu: 'Configuración del POS', desc: 'Mesas, cajas, medios de pago, precios, impresoras, categorías y datos de facturación ARCA' },
  { grupo: 'Clientes', clave: 'coins', menu: 'Vinilo Coins y ofertas', desc: 'Caja de Vinilo Coins: escanear el QR del cliente, sumar coins por consumo y validar cupones y ofertas cazadas' },
  { grupo: 'Clientes', clave: 'coinsConfig', menu: 'Vinilo Coins y ofertas', desc: 'Definir reglas, niveles, bonos y premios; crear las ofertas del cazador de cada local; ajustar o anular coins y cupones', requiere: 'coins' },
  { grupo: 'General', clave: 'verStock', menu: 'Stock por almacén', desc: 'Ver el stock de los almacenes habilitados' },
  { grupo: 'General', clave: 'minimos', menu: 'Stock por almacén', desc: 'Definir stock mínimo por almacén', requiere: 'verStock' },
  { grupo: 'General', clave: 'verPedidos', menu: 'Notas de pedido', desc: 'Ver notas de pedido entre almacenes' },
  { grupo: 'General', clave: 'crearPedido', menu: 'Notas de pedido', desc: 'Crear notas de pedido', requiere: 'verPedidos' },
  { grupo: 'General', clave: 'atenderPedido', menu: 'Notas de pedido', desc: 'Atender o rechazar notas de pedido (genera la transferencia)', requiere: 'verPedidos' },
  { grupo: 'Compras', clave: 'verCompras', menu: 'Pedidos a proveedores', desc: 'Ver pedidos a proveedores' },
  { grupo: 'Compras', clave: 'compras', menu: 'Pedidos a proveedores', desc: 'Crear, confirmar, cerrar y anular pedidos a proveedores', requiere: 'verCompras' },
  { grupo: 'Compras', clave: 'gastos', menu: 'Gastos', desc: 'Gastos completo: cargar con foto (con stock y costos), comprobantes y cuentas corrientes de proveedores, pagos, anular y resumen del mes' },
  { grupo: 'Compras', clave: 'gastosBorrador', menu: 'Fotos de tickets', desc: 'Solo subir la foto del ticket o la factura como borrador, para que otro lo complete' },
  { grupo: 'Compras', clave: 'proveedores', menu: 'Proveedores', desc: 'Alta y edición de proveedores' },
  { grupo: 'Operaciones', clave: 'recibir', menu: 'Recepción', desc: 'Recibir mercadería (también la de pedidos a proveedores)' },
  { grupo: 'Operaciones', clave: 'transferir', menu: 'Transferencia', desc: 'Transferir entre almacenes' },
  { grupo: 'Operaciones', clave: 'consumir', menu: 'Consumo', desc: 'Registrar consumos' },
  { grupo: 'Operaciones', clave: 'contar', menu: 'Conteo de inventario', desc: 'Abrir conteos y contar el stock desde el celular (también en conteos que abrió otro usuario)' },
  { grupo: 'Operaciones', clave: 'cerrarConteo', menu: 'Conteo de inventario', desc: 'Cerrar conteos: aplicar o anular cualquier conteo aunque lo haya abierto otro usuario, omitiendo los productos sin contar', requiere: 'contar' },
  { grupo: 'Operaciones', clave: 'ajustar', menu: 'Ajuste de inventario', desc: 'Ajustar stock por conteo físico' },
  { grupo: 'Operaciones', clave: 'producir', menu: 'Producción', desc: 'Producir productos con receta (descuenta insumos y suma lo producido)' },
  { grupo: 'Operaciones', clave: 'checklist', menu: 'Checklist apertura / cierre', desc: 'Completar los checklists de apertura y cierre del local' },
  { grupo: 'Operaciones', clave: 'verMovimientos', menu: 'Movimientos', desc: 'Ver el historial de movimientos' },
  { grupo: 'Personal', clave: 'solicitudes', menu: 'Mis solicitudes', desc: 'Pedir adelantos de sueldo, vacaciones y licencias (examen, enfermedad, etc.)' },
  { grupo: 'Personal', clave: 'misHoras', menu: 'Mis horas', desc: 'Ver las propias horas trabajadas. Todo usuario con N° en el reloj ya lo tiene, sea cual sea su rol' },
  { grupo: 'Personal', clave: 'gestionarSolicitudes', menu: 'Solicitudes del personal', desc: 'Ver, aprobar o rechazar las solicitudes de los empleados' },
  { grupo: 'Personal', clave: 'programacion', menu: 'Programación', desc: 'Programar los días y horarios que trabaja cada empleado en cada sucursal' },
  { grupo: 'General', clave: 'whatsapp', menu: 'WhatsApp', desc: 'Ver las conversaciones de WhatsApp de los clientes, responder a mano, pausar el agente y configurar lo que sabe' },
  { grupo: 'General', clave: 'informes', menu: 'Informe semanal', desc: 'Ver el informe semanal del agente (los dos locales: números, diagnóstico y propuestas de mejora) y marcar el avance de las propuestas' },
  { grupo: 'Compras', clave: 'finanzas', menu: 'Bancos y billeteras', desc: 'Ver y clasificar los movimientos de bancos y billeteras (Mercado Pago), importar extractos y ver saldos' },
  { grupo: 'Personal', clave: 'postulaciones', menu: 'Postulaciones', desc: 'Ver los CV y postulaciones que llegan desde «Trabajá con nosotros», calificarlas y manejar las búsquedas abiertas' },
  { grupo: 'Personal', clave: 'legajos', menu: 'Legajos del personal', desc: 'Ver y completar los legajos de todo el personal (datos personales, laborales y documentos) y pedirles que completen lo que falta' },
  { grupo: 'Personal', clave: 'sueldos', menu: 'Liquidación de sueldos', desc: 'Configurar cómo cobra cada empleado, armar, cerrar y pagar liquidaciones de sueldo (ve montos de todos)' },
  { grupo: 'Personal', clave: 'verHoras', menu: 'Horas del personal', desc: 'Ver fichadas y horas trabajadas (CrossChex) y sincronizar el reloj' },
  { grupo: 'Parametrización', clave: 'productos', menu: 'Productos', desc: 'Maestro de productos e ingredientes, categorías y subcategorías, alertas e importación' },
  { grupo: 'Parametrización', clave: 'costos', menu: 'Costos', desc: 'Ver y cargar costos: costo de ingredientes y merma, fichas de costo de los productos, costo % contra el precio de venta y costo objetivo' },
  { grupo: 'Parametrización', clave: 'sucursales', menu: 'Sucursales', desc: 'Alta y edición de sucursales y qué empleados trabajan en cada una' },
  { grupo: 'Parametrización', clave: 'almacenes', menu: 'Almacenes', desc: 'Alta y edición de almacenes' },
  { grupo: 'Parametrización', clave: 'checklistConfig', menu: 'Checklist apertura / cierre', desc: 'Armar las plantillas de checklist y ver el historial de todos', requiere: 'checklist' },
  { grupo: 'Parametrización', clave: 'notificaciones', menu: 'Notificaciones push', desc: 'Programar y enviar notificaciones al celular por rol' },
  { grupo: 'Parametrización', clave: 'usuarios', menu: 'Usuarios y roles', desc: 'Usuarios, roles y permisos' },
];
const CLAVES = CATALOGO.map((c) => c.clave);

/** Permisos efectivos de un usuario a partir de su rol (ya cargado desde la tabla roles). */
function permisosDe(u, permisosRol) {
  if (u.rol === 'PROVEEDOR') return ['portalProveedor'];
  let p = u.rol === 'ADMIN' ? [...CLAVES] : String(permisosRol || '').split(',').map((x) => x.trim()).filter((x) => CLAVES.includes(x));
  if (u.permiso_compras) p.push('compras', 'verCompras');
  p.push('verProductos'); // listas de productos para formularios
  if (u.legajo) p.push('misHoras'); // quien ficha en el reloj siempre ve sus propias horas
  // Dependencias: una acción implica poder ver su menú
  for (const c of CATALOGO) if (c.requiere && p.includes(c.clave)) p.push(c.requiere);
  return [...new Set(p)];
}

module.exports = { CATALOGO, CLAVES, permisosDe };
