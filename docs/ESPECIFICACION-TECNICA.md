# VINILO APP · Especificación técnica

Versión del 29 de diciembre de 2026 · rama `sin-fudo` · código `8294bce`

Este documento describe cómo está construida la app: componentes, datos, seguridad, integraciones, despliegue y mantenimiento. Las listas de rutas, tablas, permisos y variables salen del propio código y de la base, no de memoria. No contiene claves ni contraseñas.

## 1. Resumen

VINILO APP maneja los dos locales, **Vinilo Bar** y **El Galpón**: ventas, stock, compras, personal, clientes y reportes. Es una sola aplicación web, para celular y computadora.

| Aspecto | Valor |
|---|---|
| Servidor | Node.js 18 o más nuevo (Render usa 20), sin framework |
| Dependencias | Una: `pg` (cliente de PostgreSQL) |
| Base de datos | PostgreSQL |
| Pantallas | HTML, CSS y JavaScript sin framework ni compilación |
| Alojamiento | Render, región Oregon: un servicio web y una base |
| Código | 13.294 líneas de servidor. 12.507 de pantallas |
| API | 455 rutas, 44 públicas |
| Datos | 126 tablas y 4 vistas |

### Direcciones

| Qué | Dirección o identificador |
|---|---|
| App nueva | https://vinilo-nueva-qvnk.onrender.com |
| Servicio en Render | `vinilo-nueva` · srv-dcp98nkipgvc73a1eqt0 |
| Base en Render | `vinilo-nueva-db` · dpg-dcp98asipgvc73a1dgug-a |
| Repositorio | github.com/ezecrox/VINILO, rama `sin-fudo` |
| App anterior | https://vinilo-almacen.onrender.com, rama `main`. Funciona aparte y no comparte datos. |

> **Atención:** la base está en el plan gratuito y **vence el 27 de enero de 2027**. Hay que pasarla a un plan pago antes de esa fecha para no perder los datos.

## 2. Arquitectura

```
 Celulares y PC ──HTTPS──▶  Render: server.js (Node)  ──▶  PostgreSQL
   app principal  (/)          │  archivos estáticos (public/)
   app de ventas  (/vender)    │  API JSON (/api/…)
   páginas públicas            │  WebSocket (juegos)
                               │  tareas periódicas
 PC del local ──HTTPS──▶  pos-puente.js ──TCP 9100──▶ comanderas
                               │
        Servicios externos: ARCA · Mercado Pago · Meta WhatsApp · CrossChex
                            Anthropic (Claude) · Open-Meteo · Web Push
```

- **Un solo proceso.** `server.js` atiende la API, los archivos y los WebSocket, y corre las tareas periódicas. No hay colas ni procesos aparte.
- **Ruteo propio.** Cada módulo de `src/` registra sus rutas con `route(método, patrón, función, opciones)`. Por defecto piden sesión; las públicas llevan `auth: false`.
- **Respuestas.** JSON. Los errores vuelven como `{"error": "mensaje"}` con su código HTTP: 400 datos inválidos, 401 sin sesión, 403 sin permiso, 404 no existe, 409 conflicto, 500 interno.
- **Límite de carga:** 15 MB por pedido.
- **Una sola instancia.** Las salas de los juegos, los límites de intentos y el contador de cambios del POS viven en memoria. Para correr más de una instancia habría que llevarlos a la base o a un servicio compartido.

### Actualización en vivo

El POS no usa WebSocket. Cada pantalla consulta `/api/pos/version` cada 2 a 4 segundos: es un número por local que sube con cada cambio. Solo si cambió se vuelven a pedir los datos. El cartel de pedido listo consulta `/api/pos/listos` cada 4 segundos.

## 3. Código

### Servidor

| Archivo | Líneas | Qué hace |
|---|---|---|
| `server.js` | 1157 | Servidor HTTP, ruteo, archivos estáticos, usuarios, productos, stock, movimientos y notas de pedido. |
| `src/arca.js` | 189 | Factura electrónica de ARCA (ex AFIP): WSAA (login con certificado) + WSFEv1 (CAE). |
| `src/auth.js` | 49 | Contraseñas (scrypt) y tokens de sesión (HMAC-SHA256). |
| `src/avisos.js` | 103 | Avisos del administrador en el Panel: aparecen arriba de todo para los usuarios elegidos hasta que los marcan como leídos. |
| `src/bolsa.js` | 175 | Juegos → Bolsa de tragos: una "bolsa de valores" simulada con los tragos que se venden en el local. |
| `src/canillas.js` | 396 | Canillas y barriles de cerveza, con el consumo calculado desde las ventas. |
| `src/cantidad.js` | 9 | Cantidades de stock: hasta 3 decimales (0,05 LT, 1,250 KG). |
| `src/carta_online.js` | 119 | Carta de venta online: arma, una sola vez, la carta corta de cada local para la página /pedir (canal ONLINE). |
| `src/cartas.js` | 264 | Cartas por local: secciones, precios propios, diseño y versión pública. |
| `src/categorias.js` | 161 | Categorías y subcategorías de productos e ingredientes (dos niveles, separadas por tipo). |
| `src/caza.js` | 164 | Cazador de ofertas: cada local esconde ofertas en el mapa y el cliente las atrapa cuando está cerca. |
| `src/checklist.js` | 290 | Checklists de apertura y cierre: plantillas por sucursal, un registro por jornada que varios completan desde el celular. |
| `src/clima.js` | 141 | Pronóstico de la noche (18 a 3 h) para el panel, desde Open-Meteo (sin clave). |
| `src/coins.js` | 444 | VINILOS (antes Vinilo Coins; por dentro sigue como "coins"): programa de fidelidad común a todas las sucursales. |
| `src/compras.js` | 372 | Notas de pedido a proveedores (órdenes de compra), archivos de remito/factura y recepción validada. |
| `src/consumo_personal.js` | 45 | Consumo del personal: cada empleado tiene su cliente con cuenta corriente en el punto de venta (pos_clientes.usuario_id). |
| `src/conteos.js` | 173 | Conteo de inventario desde el celular: varios usuarios cuentan a la vez, se guarda cada producto al instante y quien tiene "Ajuste de inventario" revisa diferencias y aplica (genera un movimiento de AJUSTE). |
| `src/copia_inicial.js` | 55 | Copia única de los maestros desde la base de la app anterior (ORIGEN_DATABASE_URL). |
| `src/costos.js` | 220 | Costos de ingredientes, fichas de costo y objetivos. |
| `src/crosschex.js` | 287 | Integración con CrossChex Cloud (Anviz): trae fichadas del reloj y calcula horas trabajadas. |
| `src/csv.js` | 53 | Parser CSV (separador ; o , autodetectado, comillas y saltos de línea dentro de campos). |
| `src/db.js` | 79 | Conexión a Postgres, transacciones y arranque de la base. |
| `src/eliminar.js` | 46 | Eliminación por el ADMIN de conteos. |
| `src/empleo.js` | 177 | Trabajá con nosotros: página pública /trabaja donde la gente se postula y sube su CV; los que tienen el permiso "postulaciones" las ven, califican y manejan las búsquedas desde la app. |
| `src/fichar_qr.js` | 128 | Fichar entrada y salida con un QR del local. |
| `src/finanzas.js` | 289 | Bancos y billeteras: cuentas (bancos, Mercado Pago, efectivo), movimientos importados del extracto del banco o sincronizados con la API de Mercado Pago, categorías, reglas para clasificar solas, local de cada movimiento y resumen. |
| `src/fusion.js` | 92 | Unir productos repetidos (ADMIN): stock, mínimos, movimientos, conteos, recetas, costos y pedidos pasan al producto que queda. |
| `src/gastos.js` | 765 | Gastos: compras, cuentas corrientes de proveedores y pagos. |
| `src/hornos.js` | 112 | Juegos → Guerra de Hornos: dos equipos (Tomate vs Albahaca) juegan con el celular; la pantalla del bar muestra los hornos. |
| `src/informes.js` | 332 | Informe semanal: la app junta los números de la semana (lunes a domingo) de cada local y un agente (Claude) los lee con cinco miradas — contable, logística, económica, comercial y marketing — y escribe el diagnóstico de cada local y de los dos juntos, con propuestas concretas, cómo aplicarlas y el resultado económico esperado. |
| `src/juego.js` | 141 | Juego QR "Pizzaiolo de la Noche": los comensales escanean el QR de la pantalla del bar y juegan en el celular con su nombre (sin usuario). |
| `src/karts.js` | 317 | Juegos → Gran Premio Delivery: carrera de autos estilo F1 con delivery de pizza. |
| `src/laberinto.js` | 299 | Juegos → Laberinto del Pizzaiolo: carrera en primera persona por un laberinto 3D hasta el horno. |
| `src/legajos.js` | 142 | Legajo del personal: cada empleado completa sus datos personales y sube sus documentos desde "Mi legajo"; quien tiene el permiso "legajos" ve y edita los de todos (también los datos laborales) y les pide que completen. |
| `src/local.js` | 40 | Ventas propias (punto de venta de la app) para los tableros, informes y juegos. |
| `src/parametros.js` | 193 | Integraciones: el administrador carga y cambia desde la app las claves del reloj, Mercado Pago, WhatsApp, ARCA, IA y clima. |
| `src/permisos.js` | 77 | Catálogo de permisos configurables por rol (puntos de menú y acciones). |
| `src/personal.js` | 208 | Personal: solicitudes de empleados (adelantos de sueldo, vacaciones y licencias) y su aprobación. |
| `src/pong.js` | 75 | Juegos → Pong Pizza: la cancha se ve en la pantalla del bar (VINILO APP) y dos personas juegan con el celular como control. |
| `src/pos.js` | 1565 | POS propio de los dos locales: salón con mesas y mozos, mostrador, delivery, comandas a cocina y barra (pantalla + comanderas), caja con turnos y arqueo, cuentas corrientes y factura electrónica de ARCA. |
| `src/presupuestos.js` | 156 | Presupuestos de eventos: menú por persona armado con productos del maestro. |
| `src/produccion.js` | 132 | Producción: recetas (insumos por tanda) y órdenes de producción que descuentan insumos y suman lo producido. |
| `src/programacion.js` | 306 | Sucursales (ABM), asignación de empleados y programación de días de trabajo. |
| `src/push.js` | 162 | Notificaciones push al celular: suscripciones por usuario, envíos manuales y programados por rol (días + hora). |
| `src/qr.js` | 110 | Generador de códigos QR (modo byte, corrección M) sin dependencias. |
| `src/reservas.js` | 344 | Página web para clientes y reservas. |
| `src/reseteo.js` | 92 | Reseteo de maestros y transacciones (solo ADMIN). |
| `src/rubros.js` | 5 | Rubros de proveedores (nombre → dibujo y color los pone la pantalla). |
| `src/sueldos.js` | 296 | Liquidación de sueldos interna: cómo cobra cada empleado (por hora, fijo, fijo + extras o por jornada), feriados, y liquidaciones por período libre con horas fichadas (normales, extra, nocturnas, feriado), adelantos aprobados, consumos del personal y ajustes manuales (premios / descuentos). |
| `src/tablero.js` | 99 | Tablero en vivo de cada local. |
| `src/tareas.js` | 237 | Tareas pendientes del panel inicial, según los permisos de cada usuario. |
| `src/texto_stock.js` | 230 | Stock desde texto: el usuario pega o dicta una lista ("harina 000 25 kg", "muzza x 10", "3 cajas de tomate") y la app propone, para cada renglón, el producto o ingrediente más parecido y la cantidad (convertida a su unidad). |
| `src/ticket_texto.js` | 166 | Interpreta el texto de un ticket o factura argentina (el que saca el lector de texto del celular) y arma los datos del gasto: proveedor, CUIT, tipo y número de comprobante, fecha, total, medio de pago, ítems y una categoría sugerida. |
| `src/tiro.js` | 97 | Tiro al trago: el cliente apunta la cámara a la barra, un trago cruza volando y si le pega con un corcho se lo gana. |
| `src/ventas_producto.js` | 27 | Ventas por producto: lo vendido en la app en un período, por producto y categoría, con el promedio por día. |
| `src/ventas_semana.js` | 219 | Tablero semanal de ventas: las ventas cobradas en la app (y, si hace falta historia, un archivo CSV), por día y tipo de cobro, de lunes a domingo, de los dos locales. |
| `src/wa_agente.js` | 341 | Agente de WhatsApp: contesta a los clientes en el número de cada local (WhatsApp Cloud API de Meta + Claude). |
| `src/webpush.js` | 62 | Web Push sin dependencias: cifrado aes128gcm (RFC 8291) y autenticación VAPID (RFC 8292) con el módulo crypto de Node. |
| `src/whatsapp.js` | 223 | Avisos por WhatsApp con la WhatsApp Cloud API de Meta (mensajes de plantilla aprobada). |
| `src/ws.js` | 47 | WebSocket mínimo (RFC 6455) sin dependencias: mensajes de texto, ping/pong y cierre. |

### Pantallas (`public/`)

| Archivo | Líneas | Qué hace |
|---|---|---|
| `app.js` | 7202 | Aplicación principal: ingreso, menú, ruteo por hash y la mayoría de las pantallas |
| `pos.js` | 1990 | Pantallas del punto de venta (se carga al entrar) |
| `logistica.js` | 282 | Pantallas de Logística (se carga al entrar) |
| `rrhh.js` | 244 | Pantallas de Recursos Humanos (se carga al entrar) |
| `gastos.js` | 472 | Pantallas de gastos y pagos (se carga al entrar) |
| `listo.js` | 59 | Cartel «pedido listo» para el camarero |
| `vender.js` | 463 | App de ventas para camareros y terminales (/vender) |
| `iconos.js` | 143 | Dibujos propios en SVG y su relación con módulos y categorías |
| `estilo.js` | 85 | Capa que viste cada pantalla: títulos con ícono, logos y tablas como fichas en el celular |
| `carta-diseno.js` | 131 | Editor del diseño de cartas |
| `carta-hoja.js` | 194 | Dibujo de la hoja de la carta y su PDF |
| `sw.js` | 21 | Service worker: recibe notificaciones push |
| `pos-puente.js` | 70 | Puente de impresión que corre en una PC del local |
| `navidad-anim.js` | 573 | Animación navideña |
| `kart-motor.js` | 493 | Motor del juego de karts |
| `kart-pistas.js` | 85 | Pistas del juego de karts |

Los estilos están en `styles.css` (base), `calma.css` (diseño actual), `estilo.css` (última capa, manda sobre las demás), `gastos.css` y `vender.css`.

**Caché.** El navegador revalida siempre (ETag). Además, los archivos se piden con un número de versión (`app.js?v=…`): al cambiar uno hay que subir ese número en `index.html`, `vender.html` o en la función que lo carga.

### Páginas

| Dirección | Para quién | Qué es |
|---|---|---|
| / | Equipo | App principal |
| /vender | Equipo | App de ventas |
| /web, /reserva, /carta | Clientes | Página de los locales, reservas y carta |
| /menu | Clientes | Carta del QR |
| /pedir | Clientes | Pedido online |
| /coins | Clientes | VINILOS |
| /presupuesto | Clientes | Presupuesto de un evento, con link secreto |
| /trabaja | Público | Postulaciones |
| /jugar, /pong, /hornos, /laberinto, /karts | Clientes | Juegos |
| /fichar-qr | Tablet del local | QR para fichar |
| /canillas-tv | Tele del local | Pizarra de canillas |
| /healthz | Render | Control de que la app responde |

## 4. Seguridad

- **Contraseñas:** scrypt con sal propia de 16 bytes. Nunca se guardan en texto.
- **Sesión:** token firmado con HMAC-SHA256, válido 12 horas, enviado en `Authorization: Bearer`. Se guarda en el navegador. En cada pedido se vuelve a leer el usuario, así que desactivarlo o cambiarle el rol tiene efecto enseguida.
- **Permisos:** se controlan en el servidor, ruta por ruta. La pantalla solo oculta lo que no corresponde.
- **Alcance por local:** el rol limita los almacenes y las sucursales asignadas limitan ventas, productos y personal.
- **Ver como:** un administrador puede mirar la app como otra persona, en modo de solo lectura.
- **Claves de servicios:** cifradas en la base con AES-256-GCM. La app muestra solo los últimos 4 caracteres.
- **SQL:** consultas con parámetros.
- **Webhook de WhatsApp:** se verifica la firma de Meta.
- **Páginas públicas:** usan identificadores al azar para reservas, pedidos y presupuestos, y límite de intentos en los pedidos online y en VINILOS.
- **Archivos públicos:** todo lo que está en `public/`, incluidos los manuales, se puede abrir sin usuario. No hay que poner ahí nada reservado.

### Roles

| Rol | Personas | Permisos |
|---|---|---|
| Administrador (`ADMIN`) | 3 | Todos |
| Encargado (`ENCARGADO`) | 4 | verStock, minimos, verPedidos, crearPedido, reservas, verCompras, compras, gastos, gastosBorrador, proveedores, recibir, contar, cerrarConteo, checklist, solicitudes, misHoras, programacion, verHoras, productos, checklistConfig |
| Empleado (`EMPLEADO`) | 11 | verStock, minimos, reservas, contar, cerrarConteo, checklist, solicitudes, misHoras |
| Cajero (`CAJERO`) | 0 | posVender, posCobrar, posCaja, posCuentas, posReportes |
| Mozo (`MOZO`) | 0 | posVender |
| Cocina / Barra (`COCINA`) | 0 | posCocina |
| Receptor (`RECEPTOR`) | 0 | verStock, verPedidos, atenderPedido, verCompras, recibir, transferir, consumir, verMovimientos |
| Requirente (`REQUIRENTE`) | 0 | verPedidos, crearPedido |
| Proveedor (`PROVEEDOR`) | 0 | Solo sus pedidos |

Se cambian en Sistema → Usuarios y roles. La tabla muestra cómo estaban en la app real el 29 de diciembre de 2026.

### Permisos

| Permiso | Grupo | Permite | Necesita |
|---|---|---|---|
| `tablero` | General | Ver el estado del bar en vivo: mesas, comensales y ventas de la jornada |  |
| `avisos` | General | Publicar avisos que aparecen en el Panel de todos los usuarios (o de algunos roles o sucursales) |  |
| `juegos` | Juegos | Ver la bolsa de tragos: precios que suben y bajan según las ventas (para mostrar en una pantalla) |  |
| `juegosCrash` | Juegos | Lanzar un CRASH en la bolsa (bajan todos los precios por unos minutos) | `juegos` |
| `juegosControl` | Juegos | Reiniciar el ranking del Pizzaiolo y mostrar el podio del ganador | `juegos` |
| `posVender` | Ventas (POS) | Mozo o vendedor: abrir mesas, tomar pedidos, enviar comandas a cocina y barra, pedir la cuenta e imprimir la precuenta |  |
| `posCobrar` | Ventas (POS) | Cobrar ventas (con la caja abierta), hacer descuentos y emitir la factura electrónica | `posVender` |
| `posAnular` | Ventas (POS) | Anular ítems ya enviados a cocina, anular ventas cobradas y hacer notas de crédito | `posVender` |
| `posCaja` | Ventas (POS) | Abrir y cerrar la caja, registrar ingresos, egresos y retiros, y hacer el arqueo |  |
| `posCocina` | Ventas (POS) | Ver las comandas en la pantalla de cocina o barra y marcarlas como listas |  |
| `posCuentas` | Ventas (POS) | Clientes, cuentas corrientes y cobro de saldos |  |
| `posReportes` | Ventas (POS) | Historial de ventas, comprobantes, cierres de caja y reportes |  |
| `ventasSemana` | Ventas (POS) | Ver las ventas de los dos locales por día y por tipo de cobro, semana a semana, y cargar ventas viejas desde un archivo |  |
| `reservas` | Ventas (POS) | Ver la agenda de reservas, confirmarlas, cancelarlas, marcar llegadas, asignar mesa y cargar reservas por teléfono |  |
| `reservasConfig` | Ventas (POS) | Configurar la página web (datos de los locales, horarios, carta) y los cupos y horarios de reservas | `reservas` |
| `canillas` | Ventas (POS) | Ver las canillas de cerveza, cargar barriles, cambiar el barril de una canilla y registrar mermas y mediciones |  |
| `canillasConfig` | Ventas (POS) | Crear canillas y elegir qué productos del POS salen de cada una (con sus ml) | `canillas` |
| `presupuestos` | Ventas (POS) | Armar presupuestos de eventos con los precios del maestro de productos y compartirlos con el cliente |  |
| `posConfig` | Ventas (POS) | Mesas, cajas, medios de pago, precios, impresoras, categorías y datos de facturación ARCA |  |
| `coins` | Clientes | Caja de VINILOS: escanear el QR del cliente, sumar vinilos por consumo y validar cupones y ofertas cazadas |  |
| `coinsConfig` | Clientes | Definir reglas, niveles, bonos y premios; crear las ofertas del cazador de cada local; ajustar o anular vinilos y cupones | `coins` |
| `verStock` | General | Ver el stock de los almacenes habilitados |  |
| `minimos` | General | Definir stock mínimo por almacén | `verStock` |
| `verPedidos` | General | Ver notas de pedido entre almacenes |  |
| `crearPedido` | General | Crear notas de pedido | `verPedidos` |
| `atenderPedido` | General | Atender o rechazar notas de pedido (genera la transferencia) | `verPedidos` |
| `verCompras` | Compras | Ver pedidos a proveedores |  |
| `compras` | Compras | Crear, confirmar, cerrar y anular pedidos a proveedores | `verCompras` |
| `gastos` | Compras | Gastos completo: cargar con foto (con stock y costos), comprobantes y cuentas corrientes de proveedores, pagos, anular y resumen del mes |  |
| `gastosBorrador` | Compras | Solo subir la foto del ticket o la factura como borrador, para que otro lo complete |  |
| `proveedores` | Compras | Alta y edición de proveedores |  |
| `recibir` | Operaciones | Recibir mercadería (también la de pedidos a proveedores) |  |
| `transferir` | Operaciones | Transferir entre almacenes |  |
| `consumir` | Operaciones | Registrar consumos |  |
| `contar` | Operaciones | Abrir conteos y contar el stock desde el celular (también en conteos que abrió otro usuario) |  |
| `cerrarConteo` | Operaciones | Cerrar conteos: aplicar o anular cualquier conteo aunque lo haya abierto otro usuario, omitiendo los productos sin contar | `contar` |
| `ajustar` | Operaciones | Ajustar stock por conteo físico |  |
| `producir` | Operaciones | Producir productos con receta (descuenta insumos y suma lo producido) |  |
| `checklist` | Operaciones | Completar los checklists de apertura y cierre del local |  |
| `verMovimientos` | Operaciones | Ver el historial de movimientos |  |
| `solicitudes` | Personal | Pedir adelantos de sueldo, vacaciones y licencias (examen, enfermedad, etc.) |  |
| `misHoras` | Personal | Ver las propias horas trabajadas. Todo usuario con N° en el reloj ya lo tiene, sea cual sea su rol |  |
| `gestionarSolicitudes` | Personal | Ver, aprobar o rechazar las solicitudes de los empleados |  |
| `programacion` | Personal | Programar los días y horarios que trabaja cada empleado en cada sucursal |  |
| `whatsapp` | General | Ver las conversaciones de WhatsApp de los clientes, responder a mano, pausar el agente y configurar lo que sabe |  |
| `informes` | General | Ver el informe semanal del agente (los dos locales: números, diagnóstico y propuestas de mejora) y marcar el avance de las propuestas |  |
| `finanzas` | Compras | Ver y clasificar los movimientos de bancos y billeteras (Mercado Pago), importar extractos y ver saldos |  |
| `postulaciones` | Personal | Ver los CV y postulaciones que llegan desde «Trabajá con nosotros», calificarlas y manejar las búsquedas abiertas |  |
| `legajos` | Personal | Ver y completar los legajos de todo el personal (datos personales, laborales y documentos) y pedirles que completen lo que falta |  |
| `sueldos` | Personal | Configurar cómo cobra cada empleado, armar, cerrar y pagar liquidaciones de sueldo (ve montos de todos) |  |
| `verHoras` | Personal | Ver fichadas y horas trabajadas (CrossChex) y sincronizar el reloj |  |
| `productos` | Parametrización | Maestro de productos e ingredientes, categorías y subcategorías, alertas e importación |  |
| `costos` | Parametrización | Ver y cargar costos: costo de ingredientes y merma, fichas de costo de los productos, costo % contra el precio de venta y costo objetivo |  |
| `sucursales` | Parametrización | Alta y edición de sucursales y qué empleados trabajan en cada una |  |
| `almacenes` | Parametrización | Alta y edición de almacenes |  |
| `checklistConfig` | Parametrización | Armar las plantillas de checklist y ver el historial de todos | `checklist` |
| `notificaciones` | Parametrización | Programar y enviar notificaciones al celular por rol |  |
| `usuarios` | Parametrización | Usuarios, roles y permisos |  |

Todos los usuarios tienen además `verProductos`. Quien tiene número de reloj recibe `misHoras`.

## 5. Datos

- `db/schema.sql` crea y actualiza toda la estructura. Corre en **cada arranque** y se puede repetir sin riesgo (`IF NOT EXISTS`).
- Los cambios de datos que se hacen una sola vez quedan anotados en `app_config`, para que no se repitan.
- Los nombres de productos, categorías y proveedores se pasan a mayúscula con disparadores de la base.
- Las cantidades admiten 3 decimales. La base impide el stock negativo.
- Las fechas de día se guardan sin hora. La hora de referencia es la de Argentina (UTC-3).
- La jornada de ventas va de 6 a 6.
- Las fotos y los documentos se guardan dentro de la base.

### Cómo se mueve el stock

Todo cambio de stock pasa por un movimiento (`movimientos` y `movimiento_items`) dentro de una transacción: `RECEPCION`, `TRANSFERENCIA`, `CONSUMO`, `AJUSTE` o `PRODUCCION`. El saldo está en `stock`, por producto y almacén. Una venta cobrada genera un consumo si el local tiene activado descontar stock.

### Recorrido de una venta

1. Se abre la caja: `pos_turnos`. Sin turno abierto no se puede vender.
2. Se crea la venta en `pos_ventas` y sus productos en `pos_venta_items`, en estado `PENDIENTE`.
3. Al enviar, los productos pasan a `ENVIADO`, reciben número de comanda y se generan las impresiones.
4. Cocina o barra los marca `LISTO`. Cuando está todo lo que se mandó a esa estación, se avisa a quien los cargó.
5. El camarero los marca `ENTREGADO`.
6. Al cobrar se registran los pagos (`pos_pagos`), la venta pasa a `CERRADA`, se descuenta el stock y, si se pidió, se emite la factura.

### Tablas

En cada tabla, **PK** es la clave y la flecha indica a qué tabla apunta. El asterisco marca los datos obligatorios.

#### Usuarios y accesos

| Tabla | Columnas |
|---|---|
| `login_log` | **PK** id <em>integer</em>, fecha\* <em>timestamptz</em>, usuario_id <em>integer</em> → usuarios, username <em>varchar(120)</em>, evento\* <em>varchar(20)</em>, motivo <em>varchar(60)</em>, ip <em>varchar(60)</em>, user_agent <em>varchar(300)</em> |
| `roles` | **PK** codigo <em>varchar(30)</em>, nombre\* <em>varchar(80)</em>, descripcion <em>text</em>, permisos\* <em>text</em>, almacenes <em>text</em>, sistema\* <em>boolean</em>, creado_en\* <em>timestamptz</em> |
| `sucursales` | **PK** id <em>integer</em>, nombre\* <em>varchar(80)</em>, direccion <em>varchar(200)</em>, activo\* <em>boolean</em>, creado_en\* <em>timestamptz</em> |
| `usuario_sucursales` | **PK** usuario_id <em>integer</em> → usuarios, **PK** sucursal_id <em>integer</em> → sucursales |
| `usuarios` | **PK** id <em>integer</em>, username\* <em>varchar(60)</em>, nombre\* <em>varchar(120)</em>, password_hash\* <em>text</em>, rol\* <em>varchar(30)</em> → roles, activo\* <em>boolean</em>, creado_en\* <em>timestamptz</em>, permiso_compras\* <em>boolean</em>, proveedor_id <em>integer</em> → proveedores, legajo <em>varchar(30)</em>, telefono <em>varchar(30)</em>, whatsapp_ok\* <em>boolean</em> |

#### Productos y categorías

| Tabla | Columnas |
|---|---|
| `categoria_alias` | **PK** tipo <em>varchar(12)</em>, **PK** de <em>varchar(80)</em>, a <em>varchar(80)</em> |
| `categorias` | **PK** id <em>integer</em>, tipo\* <em>varchar(12)</em>, nombre\* <em>varchar(60)</em>, padre_id <em>integer</em> → categorias, orden\* <em>integer</em>, objetivo_costo <em>numeric(5,2)</em>, creado_en\* <em>timestamptz</em> |
| `producto_pos` | **PK** producto_id <em>integer</em> → productos, **PK** sucursal_id <em>integer</em> → sucursales, iva <em>numeric(5,2)</em>, estacion <em>varchar(10)</em>, visible <em>boolean</em> |
| `producto_precios` | **PK** producto_id <em>integer</em> → productos, **PK** sucursal_id <em>integer</em> → sucursales, precio\* <em>numeric(14,2)</em>, actualizado_en\* <em>timestamptz</em> |
| `producto_sucursales` | **PK** producto_id <em>integer</em> → productos, **PK** sucursal_id <em>integer</em> → sucursales |
| `productos` | **PK** id <em>integer</em>, codigo\* <em>varchar(40)</em>, nombre\* <em>varchar(200)</em>, categoria <em>varchar(80)</em>, unidad\* <em>varchar(20)</em>, alerta_vencimiento\* <em>boolean</em>, fecha_vencimiento <em>date</em>, alerta_cuidado\* <em>boolean</em>, alerta_frio\* <em>boolean</em>, nota_alerta <em>text</em>, activo\* <em>boolean</em>, creado_en\* <em>timestamptz</em>, actualizado_en\* <em>timestamptz</em>, fudo_id <em>varchar(20)</em>, fudo_sync_en <em>timestamptz</em>, gestion_stock\* <em>boolean</em>, gestion_produccion\* <em>boolean</em>, codigo_barras <em>varchar(40)</em>, fudo_bar_id <em>varchar(20)</em>, tipo\* <em>varchar(12)</em>, costo <em>numeric(14,2)</em>, fudo_ing_id <em>varchar(20)</em>, fudo_bar_ing_id <em>varchar(20)</em>, descripcion <em>text</em>, descripcion_pendiente\* <em>boolean</em>, descripcion_error <em>text</em>, iva\* <em>numeric(5,2)</em>, pos_estacion <em>varchar(10)</em>, pos_visible\* <em>boolean</em>, merma_pct\* <em>numeric(5,2)</em>, costo_manual\* <em>boolean</em>, costo_modo\* <em>varchar(8)</em>, costo_en <em>timestamptz</em>, variante_grupo <em>varchar(120)</em>, variante <em>varchar(40)</em>, contenido <em>numeric(10,3)</em>, costo_envase <em>numeric(14,2)</em> |
| `receta_insumos` | **PK** producto_id <em>integer</em> → recetas, **PK** insumo_id <em>integer</em> → productos, cantidad\* <em>numeric(12,3)</em> |
| `recetas` | **PK** producto_id <em>integer</em> → productos, rendimiento\* <em>integer</em>, instrucciones <em>text</em>, actualizado_en\* <em>timestamptz</em> |

#### Costos

| Tabla | Columnas |
|---|---|
| `costo_ficha_items` | **PK** producto_id <em>integer</em> → costo_fichas, **PK** insumo_id <em>integer</em> → productos, cantidad\* <em>numeric(12,4)</em> |
| `costo_fichas` | **PK** producto_id <em>integer</em> → productos, rinde\* <em>numeric(10,2)</em>, extra\* <em>numeric(14,2)</em>, nota <em>text</em>, actualizado_en\* <em>timestamptz</em> |
| `costo_historial` | **PK** id <em>integer</em>, producto_id\* <em>integer</em> → productos, costo_antes <em>numeric(14,2)</em>, costo <em>numeric(14,2)</em>, origen\* <em>varchar(12)</em>, usuario_id <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |

#### Stock y movimientos

| Tabla | Columnas |
|---|---|
| `almacenes` | **PK** id <em>integer</em>, nombre\* <em>varchar(80)</em>, activo\* <em>boolean</em>, creado_en\* <em>timestamptz</em>, sucursal_id <em>integer</em> → sucursales |
| `conteo_items` | **PK** conteo_id <em>integer</em> → conteos, **PK** producto_id <em>integer</em> → productos, cantidad\* <em>numeric(12,3)</em>, contado_por <em>integer</em> → usuarios, contado_en\* <em>timestamptz</em> |
| `conteos` | **PK** id <em>integer</em>, almacen_id\* <em>integer</em> → almacenes, estado\* <em>varchar(20)</em>, categoria <em>varchar(80)</em>, ciego\* <em>boolean</em>, observacion <em>text</em>, creado_por\* <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, cerrado_por <em>integer</em> → usuarios, cerrado_en <em>timestamptz</em>, no_contados <em>varchar(10)</em>, movimiento_id <em>integer</em> → movimientos |
| `logistica_tareas` | **PK** id <em>integer</em>, titulo\* <em>varchar(140)</em>, detalle <em>text</em>, columna\* <em>varchar(20)</em>, urgente\* <em>boolean</em>, responsable_id <em>integer</em> → usuarios, almacen_id <em>integer</em> → almacenes, vence <em>date</em>, orden\* <em>integer</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, movido_en\* <em>timestamptz</em>, hecho_en <em>timestamptz</em> |
| `movimiento_items` | **PK** id <em>integer</em>, movimiento_id\* <em>integer</em> → movimientos, producto_id\* <em>integer</em> → productos, cantidad\* <em>numeric(12,3)</em> |
| `movimientos` | **PK** id <em>integer</em>, tipo\* <em>varchar(20)</em>, origen_id <em>integer</em> → almacenes, destino_id <em>integer</em> → almacenes, usuario_id\* <em>integer</em> → usuarios, pedido_id <em>integer</em> → pedidos, referencia <em>varchar(120)</em>, observacion <em>text</em>, fecha\* <em>timestamptz</em>, oc_id <em>integer</em> → ordenes_compra, proveedor_id <em>integer</em> → proveedores |
| `pedido_items` | **PK** id <em>integer</em>, pedido_id\* <em>integer</em> → pedidos, producto_id\* <em>integer</em> → productos, cantidad\* <em>numeric(12,3)</em>, cantidad_entregada\* <em>numeric(12,3)</em> |
| `pedidos` | **PK** id <em>integer</em>, solicitante_id\* <em>integer</em> → usuarios, origen_id\* <em>integer</em> → almacenes, destino_id\* <em>integer</em> → almacenes, estado\* <em>varchar(20)</em>, observacion <em>text</em>, motivo_rechazo <em>text</em>, atendido_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, atendido_en <em>timestamptz</em>, etapa <em>varchar(20)</em>, etapa_en <em>timestamptz</em>, etapa_por <em>integer</em> → usuarios |
| `stock` | **PK** almacen_id <em>integer</em> → almacenes, **PK** producto_id <em>integer</em> → productos, cantidad\* <em>numeric(12,3)</em> |
| `stock_minimos` | **PK** almacen_id <em>integer</em> → almacenes, **PK** producto_id <em>integer</em> → productos, minimo\* <em>numeric(12,3)</em> |

#### Compras, proveedores y gastos

| Tabla | Columnas |
|---|---|
| `gasto_categorias` | **PK** id <em>integer</em>, nombre\* <em>varchar(120)</em>, financiera <em>varchar(40)</em>, activa\* <em>boolean</em> |
| `gasto_costos` | **PK** gasto_id <em>integer</em> → gastos_foto, **PK** producto_id <em>integer</em> → productos, costo_antes <em>numeric(14,2)</em>, manual_antes\* <em>boolean</em>, costo\* <em>numeric(14,2)</em> |
| `gasto_equivalencias` | **PK** prov_id <em>integer</em>, **PK** texto <em>varchar(200)</em>, producto_id <em>integer</em> → productos, factor\* <em>numeric(14,4)</em>, actualizado_en\* <em>timestamptz</em> |
| `gasto_items` | **PK** id <em>integer</em>, gasto_id\* <em>integer</em> → gastos_foto, orden\* <em>integer</em>, detalle\* <em>varchar(200)</em>, producto_id <em>integer</em> → productos, creado\* <em>boolean</em>, cantidad_comp <em>numeric(14,3)</em>, factor <em>numeric(14,4)</em>, cantidad <em>numeric(12,3)</em>, importe <em>numeric(14,2)</em> |
| `gasto_pagos` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, prov_id\* <em>integer</em> → proveedores, fecha\* <em>date</em>, monto\* <em>numeric(14,2)</em>, medio_id <em>integer</em>, medio <em>varchar(80)</em>, nota <em>varchar(200)</em>, aplicado <em>jsonb</em>, mime <em>varchar(40)</em>, foto <em>bytea</em>, caja_mov_id <em>integer</em>, clave <em>varchar(40)</em>, estado\* <em>varchar(10)</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, anulado_por <em>integer</em> → usuarios, anulado_en <em>timestamptz</em> |
| `gastos_foto` | **PK** id <em>integer</em>, cuenta <em>varchar(10)</em>, sucursal_id <em>integer</em> → sucursales, fudo_id <em>varchar(20)</em>, fecha <em>date</em>, monto <em>numeric(14,2)</em>, proveedor_id <em>varchar(20)</em>, proveedor <em>varchar(150)</em>, comprobante <em>varchar(45)</em>, categoria <em>varchar(120)</em>, medio <em>varchar(80)</em>, descripcion <em>varchar(255)</em>, pagado\* <em>boolean</em>, estado\* <em>varchar(20)</em>, datos <em>jsonb</em>, mime <em>varchar(40)</em>, foto <em>bytea</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, form <em>jsonb</em>, nota <em>varchar(200)</em>, miniatura <em>bytea</em>, actualizado_en <em>timestamptz</em>, enviado_por <em>integer</em> → usuarios, enviado_en <em>timestamptz</em>, anulado_por <em>integer</em> → usuarios, anulado_en <em>timestamptz</em>, clase <em>varchar(10)</em>, comprobante_tipo <em>varchar(10)</em>, prov_id <em>integer</em> → proveedores, medio_id <em>integer</em>, vence <em>date</em>, almacen_id <em>integer</em> → almacenes, movimiento_id <em>integer</em> → movimientos, caja_mov_id <em>integer</em>, clave <em>varchar(40)</em> |
| `oc_archivos` | **PK** id <em>integer</em>, oc_id\* <em>integer</em> → ordenes_compra, tipo\* <em>varchar(20)</em>, numero <em>varchar(60)</em>, nombre_archivo\* <em>varchar(200)</em>, mime\* <em>varchar(120)</em>, tamano\* <em>integer</em>, contenido\* <em>bytea</em>, subido_por\* <em>integer</em> → usuarios, subido_en\* <em>timestamptz</em> |
| `oc_items` | **PK** id <em>integer</em>, oc_id\* <em>integer</em> → ordenes_compra, producto_id\* <em>integer</em> → productos, cantidad\* <em>numeric(12,3)</em>, cantidad_recibida\* <em>numeric(12,3)</em> |
| `ordenes_compra` | **PK** id <em>integer</em>, proveedor_id\* <em>integer</em> → proveedores, almacen_id\* <em>integer</em> → almacenes, estado\* <em>varchar(20)</em>, fecha_entrega <em>date</em>, observacion <em>text</em>, creado_por\* <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, confirmado_por <em>integer</em> → usuarios, confirmado_en <em>timestamptz</em>, cerrado_por <em>integer</em> → usuarios, cerrado_en <em>timestamptz</em>, motivo_cierre <em>text</em> |
| `proveedores` | **PK** id <em>integer</em>, nombre\* <em>varchar(150)</em>, cuit <em>varchar(20)</em>, email <em>varchar(150)</em>, telefono <em>varchar(50)</em>, contacto <em>varchar(120)</em>, activo\* <em>boolean</em>, creado_en\* <em>timestamptz</em>, direccion <em>varchar(200)</em>, comentario <em>text</em>, fudo_id <em>varchar(20)</em>, fudo_sync_en <em>timestamptz</em>, whatsapp_ok\* <em>boolean</em>, rubro <em>varchar(60)</em> |

#### Punto de venta

| Tabla | Columnas |
|---|---|
| `barril_ajustes` | **PK** id <em>integer</em>, barril_id\* <em>integer</em> → barriles, tipo\* <em>varchar(10)</em>, litros\* <em>numeric(7,2)</em>, nota <em>varchar(200)</em>, usuario_id <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `barriles` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, cerveza\* <em>varchar(80)</em>, cerveceria <em>varchar(80)</em>, estilo <em>varchar(60)</em>, abv <em>numeric(4,1)</em>, ibu <em>integer</em>, color <em>varchar(9)</em>, litros\* <em>numeric(7,2)</em>, costo <em>numeric(14,2)</em>, proveedor_id <em>integer</em> → proveedores, estado\* <em>varchar(10)</em>, canilla_id <em>integer</em> → canillas, conectado_en <em>timestamptz</em>, terminado_en <em>timestamptz</em>, consumido_previo\* <em>numeric(7,2)</em>, vence <em>date</em>, nota <em>text</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `canilla_productos` | **PK** producto_id <em>integer</em> → productos, canilla_id\* <em>integer</em> → canillas, ml\* <em>integer</em>, propio\* <em>boolean</em>, tamano <em>varchar(30)</em>, quitado\* <em>boolean</em> |
| `canillas` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, numero\* <em>integer</em>, nombre <em>varchar(40)</em>, activa\* <em>boolean</em>, creado_en\* <em>timestamptz</em>, en_venta\* <em>boolean</em> |
| `pos_caja_movs` | **PK** id <em>integer</em>, turno_id\* <em>integer</em> → pos_turnos, tipo\* <em>varchar(8)</em>, medio_id\* <em>integer</em> → pos_medios, monto\* <em>numeric(14,2)</em>, motivo\* <em>varchar(200)</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `pos_cajas` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, nombre\* <em>varchar(40)</em>, activa\* <em>boolean</em> |
| `pos_carta_fondos` | **PK** carta_id <em>integer</em> → pos_cartas, mime\* <em>varchar(20)</em>, b64\* <em>text</em>, version\* <em>varchar(16)</em>, **PK** pagina <em>integer</em> |
| `pos_carta_items` | **PK** carta_id <em>integer</em> → pos_cartas, **PK** producto_id <em>integer</em> → productos, seccion <em>varchar(60)</em>, orden\* <em>integer</em>, precio <em>numeric(14,2)</em>, nombre <em>text</em>, descripcion <em>text</em> |
| `pos_cartas` | **PK** id <em>integer</em>, sucursal_id <em>integer</em> → sucursales, nombre\* <em>varchar(60)</em>, descripcion <em>varchar(200)</em>, canales\* <em>varchar(60)</em>, dias\* <em>varchar(7)</em>, desde <em>time without time zone</em>, hasta <em>time without time zone</em>, secciones\* <em>text</em>, activa\* <em>boolean</em>, orden\* <em>integer</em>, creado_en\* <em>timestamptz</em>, actualizado_en\* <em>timestamptz</em>, diseno <em>text</em>, codigo <em>varchar(24)</em> |
| `pos_categorias` | **PK** categoria <em>varchar(80)</em>, estacion\* <em>varchar(10)</em>, orden\* <em>integer</em>, color <em>varchar(9)</em>, visible\* <em>boolean</em> |
| `pos_categorias_suc` | **PK** sucursal_id <em>integer</em> → sucursales, **PK** categoria <em>varchar(80)</em>, estacion\* <em>varchar(10)</em>, orden\* <em>integer</em>, color <em>varchar(9)</em>, visible\* <em>boolean</em> |
| `pos_cc_movs` | **PK** id <em>integer</em>, cliente_id\* <em>integer</em> → pos_clientes, sucursal_id <em>integer</em> → sucursales, tipo\* <em>varchar(7)</em>, monto\* <em>numeric(14,2)</em>, venta_id <em>integer</em> → pos_ventas, pago_id <em>integer</em> → pos_pagos, nota <em>varchar(200)</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, liquidacion_id <em>integer</em> → liquidaciones |
| `pos_clientes` | **PK** id <em>integer</em>, nombre\* <em>varchar(120)</em>, doc_tipo\* <em>integer</em>, doc_nro <em>varchar(11)</em>, condicion_iva\* <em>varchar(6)</em>, telefono <em>varchar(40)</em>, email <em>varchar(120)</em>, direccion <em>varchar(200)</em>, cc_habilitada\* <em>boolean</em>, limite <em>numeric(14,2)</em>, notas <em>text</em>, activo\* <em>boolean</em>, creado_en\* <em>timestamptz</em>, usuario_id <em>integer</em> → usuarios |
| `pos_comprobantes` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, venta_id <em>integer</em> → pos_ventas, tipo_cbte\* <em>integer</em>, pto_vta\* <em>integer</em>, numero <em>bigint</em>, fecha\* <em>date</em>, cuit_emisor\* <em>varchar(11)</em>, doc_tipo\* <em>integer</em>, doc_nro\* <em>varchar(11)</em>, receptor <em>varchar(120)</em>, cond_iva_receptor <em>integer</em>, neto\* <em>numeric(14,2)</em>, iva\* <em>numeric(14,2)</em>, total\* <em>numeric(14,2)</em>, detalle_iva <em>jsonb</em>, cae <em>varchar(20)</em>, cae_vto <em>date</em>, estado\* <em>varchar(10)</em>, mensaje <em>text</em>, asociado_id <em>integer</em> → pos_comprobantes, produccion\* <em>boolean</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `pos_config` | **PK** sucursal_id <em>integer</em> → sucursales, almacen_id <em>integer</em> → almacenes, descuenta_stock\* <em>boolean</em>, arca_cuit <em>varchar(11)</em>, arca_pv <em>integer</em>, arca_condicion\* <em>varchar(10)</em>, arca_razon_social <em>varchar(120)</em>, arca_domicilio <em>varchar(200)</em>, arca_iibb <em>varchar(40)</em>, arca_inicio_act <em>date</em>, arca_produccion\* <em>boolean</em>, facturar\* <em>varchar(10)</em>, propina_sugerida\* <em>integer</em>, ticket_pie <em>text</em>, impresion_token <em>varchar(64)</em>, actualizado_en\* <em>timestamptz</em>, online_activo\* <em>boolean</em>, online_abierto\* <em>boolean</em>, online_delivery\* <em>boolean</em>, online_retiro\* <em>boolean</em>, online_mesa\* <em>boolean</em>, online_envio\* <em>numeric(14,2)</em>, online_minimo\* <em>numeric(14,2)</em>, online_demora\* <em>integer</em>, online_alias <em>varchar(80)</em>, online_mensaje <em>varchar(300)</em>, online_auto\* <em>boolean</em>, online_desde <em>time without time zone</em>, online_hasta <em>time without time zone</em> |
| `pos_impresiones` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, impresora_id\* <em>integer</em> → pos_impresoras, titulo <em>varchar(120)</em>, datos\* <em>text</em>, estado\* <em>varchar(9)</em>, intentos\* <em>integer</em>, error <em>text</em>, creado_en\* <em>timestamptz</em>, impreso_en <em>timestamptz</em> |
| `pos_impresoras` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, nombre\* <em>varchar(40)</em>, estacion\* <em>varchar(10)</em>, ip\* <em>varchar(60)</em>, puerto\* <em>integer</em>, ancho\* <em>integer</em>, activa\* <em>boolean</em> |
| `pos_medios` | **PK** id <em>integer</em>, nombre\* <em>varchar(40)</em>, tipo\* <em>varchar(16)</em>, activo\* <em>boolean</em>, orden\* <em>integer</em> |
| `pos_medios_suc` | **PK** medio_id <em>integer</em> → pos_medios, **PK** sucursal_id <em>integer</em> → sucursales, activo\* <em>boolean</em> |
| `pos_mesas` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, sector\* <em>varchar(40)</em>, nombre\* <em>varchar(20)</em>, x\* <em>numeric(6,2)</em>, y\* <em>numeric(6,2)</em>, forma\* <em>varchar(6)</em>, capacidad\* <em>integer</em>, activa\* <em>boolean</em>, w <em>numeric(6,2)</em>, h <em>numeric(6,2)</em>, fudo_id <em>varchar(20)</em> |
| `pos_pagos` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, tipo\* <em>varchar(8)</em>, venta_id <em>integer</em> → pos_ventas, cliente_id <em>integer</em> → pos_clientes, turno_id <em>integer</em> → pos_turnos, medio_id\* <em>integer</em> → pos_medios, monto\* <em>numeric(14,2)</em>, vuelto\* <em>numeric(14,2)</em>, referencia <em>varchar(80)</em>, anulado\* <em>boolean</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `pos_pedidos_online` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, token\* <em>varchar(40)</em>, tipo\* <em>varchar(8)</em>, mesa_id <em>integer</em> → pos_mesas, nombre\* <em>varchar(80)</em>, telefono <em>varchar(40)</em>, direccion <em>varchar(200)</em>, nota <em>varchar(300)</em>, pago\* <em>varchar(14)</em>, paga_con <em>numeric(14,2)</em>, items\* <em>jsonb</em>, subtotal\* <em>numeric(14,2)</em>, envio\* <em>numeric(14,2)</em>, total\* <em>numeric(14,2)</em>, estado\* <em>varchar(10)</em>, motivo <em>varchar(200)</em>, demora <em>integer</em>, venta_id <em>integer</em> → pos_ventas, ip <em>varchar(60)</em>, creado_en\* <em>timestamptz</em>, atendido_en <em>timestamptz</em>, atendido_por <em>integer</em> → usuarios, grupo <em>varchar(40)</em>, para <em>varchar(5)</em> |
| `pos_plano` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, sector\* <em>varchar(40)</em>, tipo\* <em>varchar(8)</em>, x\* <em>numeric(6,2)</em>, y\* <em>numeric(6,2)</em>, w\* <em>numeric(6,2)</em>, h\* <em>numeric(6,2)</em>, texto <em>varchar(60)</em> |
| `pos_salones` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, nombre\* <em>varchar(40)</em>, orden\* <em>integer</em>, alto\* <em>integer</em> |
| `pos_turnos` | **PK** id <em>integer</em>, caja_id\* <em>integer</em> → pos_cajas, sucursal_id\* <em>integer</em> → sucursales, estado\* <em>varchar(8)</em>, fondo\* <em>numeric(14,2)</em>, abierto_por\* <em>integer</em> → usuarios, abierto_en\* <em>timestamptz</em>, cerrado_por <em>integer</em> → usuarios, cerrado_en <em>timestamptz</em>, esperado <em>jsonb</em>, declarado <em>jsonb</em>, diferencia <em>numeric(14,2)</em>, notas <em>text</em> |
| `pos_venta_items` | **PK** id <em>integer</em>, venta_id\* <em>integer</em> → pos_ventas, producto_id <em>integer</em> → productos, nombre\* <em>varchar(200)</em>, cantidad\* <em>numeric(10,2)</em>, precio\* <em>numeric(14,2)</em>, iva\* <em>numeric(5,2)</em>, nota <em>varchar(200)</em>, estacion\* <em>varchar(10)</em>, estado\* <em>varchar(9)</em>, comanda <em>integer</em>, cortesia\* <em>boolean</em>, cargado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, enviado_en <em>timestamptz</em>, listo_en <em>timestamptz</em>, anulado_por <em>integer</em> → usuarios, anulado_motivo <em>varchar(200)</em> |
| `pos_ventas` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, numero\* <em>integer</em>, tipo\* <em>varchar(10)</em>, estado\* <em>varchar(8)</em>, mesa_id <em>integer</em> → pos_mesas, mozo_id <em>integer</em> → usuarios, comensales <em>integer</em>, cliente_id <em>integer</em> → pos_clientes, cliente_nombre <em>varchar(120)</em>, telefono <em>varchar(40)</em>, direccion <em>varchar(200)</em>, delivery_estado <em>varchar(10)</em>, repartidor <em>varchar(60)</em>, nota <em>text</em>, descuento_pct\* <em>numeric(5,2)</em>, descuento\* <em>numeric(14,2)</em>, envio\* <em>numeric(14,2)</em>, propina\* <em>numeric(14,2)</em>, subtotal\* <em>numeric(14,2)</em>, total\* <em>numeric(14,2)</em>, turno_id <em>integer</em> → pos_turnos, abierta_por <em>integer</em> → usuarios, abierta_en\* <em>timestamptz</em>, cuenta_en <em>timestamptz</em>, cerrada_por <em>integer</em> → usuarios, cerrada_en <em>timestamptz</em>, anulada_por <em>integer</em> → usuarios, motivo_anulacion <em>text</em>, movimiento_id <em>integer</em> |
| `presupuestos` | **PK** id <em>integer</em>, numero\* <em>integer</em>, token\* <em>varchar(40)</em>, sucursal_id <em>integer</em> → sucursales, cliente\* <em>varchar(120)</em>, contacto <em>varchar(120)</em>, ocasion <em>varchar(120)</em>, fecha_evento <em>date</em>, hora <em>varchar(10)</em>, personas\* <em>integer</em>, secciones\* <em>jsonb</em>, ajuste_pct\* <em>numeric(6,2)</em>, redondeo\* <em>integer</em>, precio_manual <em>numeric(14,2)</em>, precio_calc <em>numeric(14,2)</em>, precio_final <em>numeric(14,2)</em>, mostrar_total\* <em>boolean</em>, nota_pie <em>text</em>, validez_dias\* <em>integer</em>, estado\* <em>varchar(10)</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, actualizado_en\* <em>timestamptz</em> |
| `reservas` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, token\* <em>varchar(40)</em>, tipo\* <em>varchar(8)</em>, fecha\* <em>date</em>, hora\* <em>time without time zone</em>, personas\* <em>integer</em>, nombre\* <em>varchar(80)</em>, celular <em>varchar(30)</em>, email <em>varchar(120)</em>, ocasion <em>varchar(40)</em>, comentario <em>varchar(500)</em>, estado\* <em>varchar(12)</em>, origen\* <em>varchar(10)</em>, mesa_id <em>integer</em> → pos_mesas, nota_interna <em>varchar(500)</em>, respuesta <em>varchar(300)</em>, coins_cliente_id <em>integer</em> → coins_clientes, cancelada_por <em>varchar(10)</em>, usuario_id <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, actualizado_en\* <em>timestamptz</em>, fudo_id <em>varchar(20)</em>, fudo_cuenta <em>varchar(10)</em>, fudo_cliente_id <em>varchar(20)</em>, fudo_pend\* <em>boolean</em>, fudo_sync_en <em>timestamptz</em>, fudo_error <em>varchar(300)</em> |
| `web_locales` | **PK** sucursal_id <em>integer</em> → sucursales, visible\* <em>boolean</em>, titulo <em>varchar(80)</em>, descripcion <em>varchar(400)</em>, direccion <em>varchar(200)</em>, barrio <em>varchar(80)</em>, telefono <em>varchar(40)</em>, whatsapp <em>varchar(40)</em>, instagram <em>varchar(60)</em>, mapa_url <em>varchar(400)</em>, horarios\* <em>text</em>, carta_publica\* <em>boolean</em>, reservas_activas\* <em>boolean</em>, res_auto\* <em>boolean</em>, res_dias\* <em>varchar(7)</em>, res_desde\* <em>time without time zone</em>, res_hasta\* <em>time without time zone</em>, res_intervalo\* <em>integer</em>, res_duracion\* <em>integer</em>, res_cupo\* <em>integer</em>, res_max_personas\* <em>integer</em>, res_anticipacion\* <em>integer</em>, res_dias_max\* <em>integer</em>, res_nota <em>varchar(300)</em>, eventos\* <em>boolean</em>, actualizado_en\* <em>timestamptz</em> |

#### Ventas y reportes

| Tabla | Columnas |
|---|---|
| `informe_propuestas` | **PK** id <em>integer</em>, informe_id\* <em>integer</em> → informes_semanales, orden\* <em>integer</em>, local\* <em>varchar(40)</em>, area\* <em>varchar(20)</em>, titulo\* <em>varchar(200)</em>, datos\* <em>jsonb</em>, impacto_mensual <em>numeric(14,2)</em>, estado\* <em>varchar(10)</em>, nota <em>varchar(500)</em>, actualizado_por <em>integer</em> → usuarios, actualizado_en <em>timestamptz</em> |
| `informes_semanales` | **PK** id <em>integer</em>, desde\* <em>date</em>, hasta\* <em>date</em>, estado\* <em>varchar(10)</em>, datos <em>jsonb</em>, informe <em>jsonb</em>, modelo <em>varchar(60)</em>, tokens <em>jsonb</em>, error <em>varchar(500)</em>, origen\* <em>varchar(8)</em>, usuario_id <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, terminado_en <em>timestamptz</em> |
| `ipc_mensual` | **PK** mes <em>character</em>, var_pct\* <em>numeric(6,2)</em>, fuente\* <em>varchar(10)</em>, actualizado_en\* <em>timestamptz</em> |
| `ventas_gasto_tipo` | **PK** categoria <em>varchar(80)</em>, tipo\* <em>varchar(10)</em> |
| `ventas_imp_cobros` | **PK** fecha <em>date</em>, **PK** sucursal_id <em>integer</em> → sucursales, **PK** fuente <em>varchar(8)</em>, **PK** medio <em>varchar(60)</em>, tipo\* <em>varchar(16)</em>, monto\* <em>numeric(14,2)</em>, cobros\* <em>integer</em> |
| `ventas_imp_dias` | **PK** fecha <em>date</em>, **PK** sucursal_id <em>integer</em> → sucursales, **PK** fuente <em>varchar(8)</em>, tickets\* <em>integer</em>, total\* <em>numeric(14,2)</em> |
| `ventas_imp_log` | **PK** id <em>integer</em>, desde\* <em>date</em>, hasta\* <em>date</em>, origen\* <em>varchar(8)</em>, usuario_id <em>integer</em> → usuarios, resultado <em>jsonb</em>, creado_en\* <em>timestamptz</em> |
| `ventas_medios_tipo` | **PK** medio <em>varchar(60)</em>, tipo\* <em>varchar(16)</em> |
| `ventas_pe_config` | **PK** sucursal_id <em>integer</em> → sucursales, fijos_extra\* <em>numeric(14,2)</em> |

#### Bancos

| Tabla | Columnas |
|---|---|
| `fin_categorias` | **PK** id <em>integer</em>, nombre\* <em>varchar(60)</em>, tipo\* <em>varchar(8)</em>, orden\* <em>integer</em> |
| `fin_cuentas` | **PK** id <em>integer</em>, nombre\* <em>varchar(80)</em>, tipo\* <em>varchar(12)</em>, entidad <em>varchar(60)</em>, numero <em>varchar(80)</em>, moneda\* <em>varchar(3)</em>, sucursal_id <em>integer</em> → sucursales, origen\* <em>varchar(10)</em>, mp_token <em>varchar(40)</em>, mp_tiendas\* <em>jsonb</em>, formato <em>jsonb</em>, saldo_inicial\* <em>numeric(16,2)</em>, saldo_fecha <em>date</em>, activa\* <em>boolean</em>, sync_en <em>timestamptz</em>, sync_error <em>varchar(300)</em>, creado_en\* <em>timestamptz</em> |
| `fin_importaciones` | **PK** id <em>integer</em>, cuenta_id\* <em>integer</em> → fin_cuentas, archivo <em>varchar(160)</em>, filas\* <em>integer</em>, nuevos\* <em>integer</em>, repetidos\* <em>integer</em>, desde <em>date</em>, hasta <em>date</em>, usuario_id <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `fin_movimientos` | **PK** id <em>bigint</em>, cuenta_id\* <em>integer</em> → fin_cuentas, fecha\* <em>date</em>, descripcion\* <em>varchar(300)</em>, referencia <em>varchar(120)</em>, importe\* <em>numeric(16,2)</em>, saldo <em>numeric(16,2)</em>, categoria_id <em>integer</em> → fin_categorias, sucursal_id <em>integer</em> → sucursales, contraparte <em>varchar(160)</em>, origen\* <em>varchar(10)</em>, externo_id\* <em>varchar(120)</em>, importacion_id <em>integer</em> → fin_importaciones, datos <em>jsonb</em>, notas <em>varchar(300)</em>, clasificado\* <em>varchar(8)</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `fin_reglas` | **PK** id <em>integer</em>, texto\* <em>varchar(120)</em>, cuenta_id <em>integer</em> → fin_cuentas, signo\* <em>smallint</em>, categoria_id <em>integer</em> → fin_categorias, sucursal_id <em>integer</em> → sucursales, orden\* <em>integer</em>, creado_en\* <em>timestamptz</em> |

#### Personal

| Tabla | Columnas |
|---|---|
| `consumo_import_items` | **PK** id <em>integer</em>, importacion_id\* <em>integer</em> → consumo_importaciones, fudo_product_id <em>varchar(20)</em>, producto_id <em>integer</em> → productos, nombre_fudo <em>varchar(200)</em>, cantidad_vendida\* <em>numeric(12,3)</em>, cantidad\* <em>integer</em>, incluir\* <em>boolean</em>, usuario_id <em>integer</em> → usuarios |
| `consumo_importaciones` | **PK** id <em>integer</em>, desde\* <em>timestamptz</em>, hasta\* <em>timestamptz</em>, estado\* <em>varchar(20)</em>, almacen_id <em>integer</em> → almacenes, items_leidos\* <em>integer</em>, items_cancelados\* <em>integer</em>, observacion <em>text</em>, movimiento_id <em>integer</em> → movimientos, creado_por\* <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, confirmado_por <em>integer</em> → usuarios, confirmado_en <em>timestamptz</em>, cuenta\* <em>varchar(10)</em> |
| `consumos_personal` | **PK** id <em>integer</em>, importacion_id <em>integer</em> → consumo_importaciones, usuario_id\* <em>integer</em> → usuarios, cuenta\* <em>varchar(10)</em>, venta_id <em>varchar(30)</em>, fecha\* <em>timestamptz</em>, fudo_product_id <em>varchar(20)</em>, producto_id <em>integer</em> → productos, nombre <em>varchar(200)</em>, cantidad\* <em>numeric(12,3)</em>, importe <em>numeric(14,2)</em>, importe_lista <em>numeric(14,2)</em> |
| `empleo_puestos` | **PK** id <em>integer</em>, nombre\* <em>varchar(60)</em>, descripcion <em>varchar(400)</em>, sucursal_id <em>integer</em> → sucursales, activo\* <em>boolean</em>, orden\* <em>integer</em>, creado_en\* <em>timestamptz</em> |
| `eventos` | **PK** id <em>integer</em>, nombre\* <em>varchar(120)</em>, sucursal_id\* <em>integer</em> → sucursales, fecha\* <em>date</em>, hora_desde <em>time without time zone</em>, hora_hasta <em>time without time zone</em>, descripcion <em>varchar(500)</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `feriados` | **PK** fecha <em>date</em>, nombre\* <em>varchar(120)</em> |
| `fichadas` | **PK** id <em>integer</em>, workno\* <em>varchar(30)</em>, nombre <em>varchar(150)</em>, checktime\* <em>timestamptz</em>, checktype <em>integer</em>, device_sn\* <em>varchar(60)</em>, device_name <em>varchar(120)</em>, importado_en\* <em>timestamptz</em> |
| `fichar_locales` | **PK** sucursal_id <em>integer</em> → sucursales, clave_pantalla\* <em>varchar(60)</em>, secreto\* <em>varchar(80)</em>, lat <em>numeric(10,7)</em>, lng <em>numeric(10,7)</em>, radio_m\* <em>integer</em>, exigir_ubicacion\* <em>boolean</em>, activo\* <em>boolean</em> |
| `liquidacion_items` | **PK** id <em>integer</em>, liquidacion_id\* <em>integer</em> → liquidaciones, usuario_id\* <em>integer</em> → usuarios, datos\* <em>jsonb</em>, lineas\* <em>jsonb</em>, ajustes\* <em>jsonb</em>, haberes\* <em>numeric(14,2)</em>, descuentos\* <em>numeric(14,2)</em>, neto\* <em>numeric(14,2)</em>, pagado\* <em>boolean</em>, pagado_en <em>timestamptz</em>, medio_pago <em>varchar(40)</em> |
| `liquidaciones` | **PK** id <em>integer</em>, nombre <em>varchar(120)</em>, desde\* <em>date</em>, hasta\* <em>date</em>, estado\* <em>varchar(10)</em>, notas <em>text</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, calculado_en <em>timestamptz</em>, cerrado_por <em>integer</em> → usuarios, cerrado_en <em>timestamptz</em> |
| `personal_documentos` | **PK** id <em>integer</em>, usuario_id\* <em>integer</em> → usuarios, tipo\* <em>varchar(30)</em>, nombre <em>varchar(160)</em>, mime\* <em>varchar(80)</em>, archivo\* <em>bytea</em>, vence <em>date</em>, subido_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `personal_legajos` | **PK** usuario_id <em>integer</em> → usuarios, apellido <em>varchar(80)</em>, nombres <em>varchar(80)</em>, dni <em>varchar(15)</em>, cuil <em>varchar(15)</em>, nacimiento <em>date</em>, nacionalidad <em>varchar(40)</em>, estado_civil <em>varchar(20)</em>, domicilio <em>varchar(160)</em>, localidad <em>varchar(80)</em>, telefono <em>varchar(30)</em>, email <em>varchar(120)</em>, emergencia_nombre <em>varchar(100)</em>, emergencia_vinculo <em>varchar(40)</em>, emergencia_tel <em>varchar(30)</em>, obra_social <em>varchar(80)</em>, afiliado <em>varchar(40)</em>, salud_notas <em>varchar(300)</em>, cbu_alias <em>varchar(60)</em>, banco <em>varchar(60)</em>, estudios <em>varchar(60)</em>, talle_remera <em>varchar(10)</em>, talle_pantalon <em>varchar(10)</em>, calzado <em>varchar(10)</em>, manipulador_vence <em>date</em>, hijos <em>smallint</em>, ingreso <em>date</em>, puesto <em>varchar(60)</em>, sucursal_id <em>integer</em> → sucursales, contratacion <em>varchar(20)</em>, categoria <em>varchar(60)</em>, egreso <em>date</em>, egreso_motivo <em>varchar(120)</em>, notas_rrhh <em>text</em>, confirmado_en <em>timestamptz</em>, actualizado_en\* <em>timestamptz</em>, actualizado_por <em>integer</em> → usuarios |
| `postulaciones` | **PK** id <em>integer</em>, nombre\* <em>varchar(80)</em>, apellido\* <em>varchar(80)</em>, dni <em>varchar(15)</em>, nacimiento <em>date</em>, celular\* <em>varchar(30)</em>, email <em>varchar(120)</em>, localidad <em>varchar(80)</em>, instagram <em>varchar(60)</em>, locales\* <em>jsonb</em>, puestos\* <em>jsonb</em>, disponibilidad\* <em>jsonb</em>, experiencia <em>text</em>, mensaje <em>text</em>, cv_nombre <em>varchar(160)</em>, cv_mime <em>varchar(120)</em>, cv <em>bytea</em>, foto_mime <em>varchar(40)</em>, foto <em>bytea</em>, estado\* <em>varchar(12)</em>, estrellas <em>smallint</em>, notas <em>text</em>, resumen_ia <em>text</em>, ip <em>varchar(60)</em>, visto_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, actualizado_en\* <em>timestamptz</em>, video_mime <em>varchar(60)</em>, video <em>bytea</em>, video_seg <em>smallint</em>, video_token <em>varchar(40)</em> |
| `programacion` | **PK** id <em>integer</em>, usuario_id\* <em>integer</em> → usuarios, sucursal_id\* <em>integer</em> → sucursales, fecha\* <em>date</em>, hora_desde <em>time without time zone</em>, hora_hasta <em>time without time zone</em>, nota <em>varchar(200)</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, evento_id <em>integer</em> → eventos |
| `relojes` | **PK** device_sn <em>varchar(60)</em>, sucursal_id <em>integer</em> → sucursales, actualizado_en\* <em>timestamptz</em> |
| `solicitud_archivos` | **PK** id <em>integer</em>, solicitud_id\* <em>integer</em> → solicitudes, nombre_archivo\* <em>varchar(200)</em>, mime\* <em>varchar(120)</em>, tamano\* <em>integer</em>, contenido\* <em>bytea</em>, subido_por\* <em>integer</em> → usuarios, subido_en\* <em>timestamptz</em> |
| `solicitudes` | **PK** id <em>integer</em>, usuario_id\* <em>integer</em> → usuarios, tipo\* <em>varchar(20)</em>, desde <em>date</em>, hasta <em>date</em>, dias <em>integer</em>, monto <em>numeric(12,2)</em>, monto_aprobado <em>numeric(12,2)</em>, motivo <em>text</em>, estado\* <em>varchar(20)</em>, respuesta <em>text</em>, resuelto_por <em>integer</em> → usuarios, resuelto_en <em>timestamptz</em>, creado_en\* <em>timestamptz</em> |
| `sueldo_config` | **PK** usuario_id <em>integer</em> → usuarios, modalidad\* <em>varchar(12)</em>, valor_hora <em>numeric(14,2)</em>, sueldo_mensual <em>numeric(14,2)</em>, horas_mes\* <em>numeric(8,2)</em>, valor_hora_extra <em>numeric(14,2)</em>, valor_jornada <em>numeric(14,2)</em>, descontar_consumos\* <em>boolean</em>, notas <em>varchar(255)</em>, actualizado_en\* <em>timestamptz</em> |
| `sueldo_params` | **PK** id <em>integer</em>, recargo_feriado_pct\* <em>numeric(6,2)</em>, recargo_nocturno_pct\* <em>numeric(6,2)</em>, nocturno_desde\* <em>smallint</em>, nocturno_hasta\* <em>smallint</em>, extra_pct\* <em>numeric(6,2)</em> |
| `usuario_fudo_clientes` | usuario_id\* <em>integer</em> → usuarios, **PK** cuenta <em>varchar(10)</em>, **PK** cliente_id <em>varchar(20)</em>, cliente_nombre <em>varchar(200)</em> |

#### Clientes y juegos

| Tabla | Columnas |
|---|---|
| `coins_clientes` | **PK** id <em>integer</em>, codigo\* <em>varchar(12)</em>, token\* <em>varchar(64)</em>, nombre\* <em>varchar(80)</em>, celular\* <em>varchar(20)</em>, dni <em>varchar(15)</em>, email <em>varchar(120)</em>, nacimiento <em>date</em>, pin_hash\* <em>varchar(200)</em>, activo\* <em>boolean</em>, bono_cumple <em>integer</em>, creado_en\* <em>timestamptz</em> |
| `coins_cupones` | **PK** id <em>integer</em>, codigo\* <em>varchar(10)</em>, cliente_id\* <em>integer</em> → coins_clientes, premio_id <em>integer</em> → coins_premios, premio\* <em>varchar(120)</em>, costo\* <em>integer</em>, estado\* <em>varchar(10)</em>, vence\* <em>timestamptz</em>, creado_en\* <em>timestamptz</em>, usado_en <em>timestamptz</em>, usado_por <em>integer</em> → usuarios, sucursal_id <em>integer</em> → sucursales |
| `coins_movimientos` | **PK** id <em>integer</em>, cliente_id\* <em>integer</em> → coins_clientes, tipo\* <em>varchar(12)</em>, coins\* <em>integer</em>, monto <em>numeric(14,2)</em>, sucursal_id <em>integer</em> → sucursales, venta_suc <em>varchar(10)</em>, venta_num <em>varchar(30)</em>, detalle <em>varchar(200)</em>, usuario_id <em>integer</em> → usuarios, anulado\* <em>boolean</em>, creado_en\* <em>timestamptz</em> |
| `coins_premios` | **PK** id <em>integer</em>, nombre\* <em>varchar(80)</em>, descripcion <em>varchar(250)</em>, emoji <em>varchar(8)</em>, costo\* <em>integer</em>, tipo\* <em>varchar(12)</em>, valor <em>numeric(12,2)</em>, nivel_min\* <em>integer</em>, sucursal_id <em>integer</em> → sucursales, activo\* <em>boolean</em>, orden\* <em>integer</em> |
| `juego_partidas` | **PK** id <em>integer</em>, token\* <em>varchar(48)</em>, sucursal_id <em>integer</em> → sucursales, mesa <em>integer</em>, nombre\* <em>varchar(20)</em>, jornada\* <em>date</em>, estado\* <em>varchar(10)</em>, preguntas\* <em>text</em>, puntos\* <em>integer</em>, r1 <em>integer</em>, r2 <em>integer</em>, r3 <em>integer</em>, ip <em>varchar(64)</em>, creado_en\* <em>timestamptz</em>, terminado_en <em>timestamptz</em> |
| `wa_conversaciones` | **PK** id <em>integer</em>, sucursal_id <em>integer</em> → sucursales, phone_number_id <em>varchar(40)</em>, cliente_wa\* <em>varchar(40)</em>, cliente_nombre <em>varchar(120)</em>, modo\* <em>varchar(8)</em>, persona_hasta <em>timestamptz</em>, derivada\* <em>boolean</em>, derivada_motivo <em>varchar(300)</em>, prueba\* <em>boolean</em>, no_leidos\* <em>integer</em>, ultimo_en\* <em>timestamptz</em>, ultimo_cliente_en <em>timestamptz</em>, creado_en\* <em>timestamptz</em> |
| `wa_mensajes` | **PK** id <em>bigint</em>, conversacion_id\* <em>integer</em> → wa_conversaciones, autor\* <em>varchar(10)</em>, tipo\* <em>varchar(20)</em>, texto <em>text</em>, wa_id <em>varchar(120)</em>, estado <em>varchar(12)</em>, error <em>varchar(300)</em>, datos <em>jsonb</em>, usuario_id <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `wa_numeros` | **PK** id <em>integer</em>, sucursal_id\* <em>integer</em> → sucursales, phone_number_id <em>varchar(40)</em>, numero <em>varchar(30)</em>, activo\* <em>boolean</em>, agente_activo\* <em>boolean</em>, pausa_horas\* <em>numeric(5,2)</em>, info <em>text</em>, actualizado_en\* <em>timestamptz</em> |

#### Checklist, avisos y sistema

| Tabla | Columnas |
|---|---|
| `app_config` | **PK** clave <em>varchar(60)</em>, valor <em>text</em>, actualizado_en\* <em>timestamptz</em> |
| `app_parametros` | **PK** clave <em>varchar(60)</em>, valor\* <em>text</em>, secreto\* <em>boolean</em>, fin <em>varchar(8)</em>, actualizado_por <em>integer</em> → usuarios, actualizado_en\* <em>timestamptz</em> |
| `app_parametros_log` | **PK** id <em>integer</em>, clave\* <em>varchar(60)</em>, accion\* <em>varchar(20)</em>, usuario_id <em>integer</em> → usuarios, detalle <em>varchar(200)</em>, en\* <em>timestamptz</em> |
| `avisos` | **PK** id <em>integer</em>, titulo\* <em>varchar(120)</em>, mensaje\* <em>text</em>, tipo\* <em>varchar(12)</em>, roles\* <em>text</em>, sucursales\* <em>text</em>, desde\* <em>timestamptz</em>, hasta <em>timestamptz</em>, activo\* <em>boolean</em>, push\* <em>boolean</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `avisos_leidos` | **PK** aviso_id <em>integer</em> → avisos, **PK** usuario_id <em>integer</em> → usuarios, leido_en\* <em>timestamptz</em> |
| `caza_capturas` | **PK** id <em>integer</em>, oferta_id\* <em>integer</em> → caza_ofertas, cliente_id\* <em>integer</em> → coins_clientes, codigo\* <em>varchar(10)</em>, vence\* <em>timestamptz</em>, creado_en\* <em>timestamptz</em>, usado_en <em>timestamptz</em>, usado_por <em>integer</em> → usuarios, sucursal_id <em>integer</em> → sucursales |
| `caza_ofertas` | **PK** id <em>integer</em>, sucursal_id <em>integer</em> → sucursales, titulo\* <em>varchar(80)</em>, descuento <em>varchar(20)</em>, descripcion <em>varchar(250)</em>, lat\* <em>numeric(10,7)</em>, lng\* <em>numeric(10,7)</em>, radio_m\* <em>integer</em>, desde\* <em>timestamptz</em>, hasta\* <em>timestamptz</em>, cupo <em>integer</em>, rareza\* <em>varchar(10)</em>, coins\* <em>integer</em>, dias_uso\* <em>integer</em>, activa\* <em>boolean</em>, borrada\* <em>boolean</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, ver_m <em>integer</em>, usar_hasta <em>timestamptz</em>, juego <em>text</em>, noche <em>date</em> |
| `checklist_items` | **PK** id <em>integer</em>, plantilla_id\* <em>integer</em> → checklist_plantillas, seccion <em>varchar(60)</em>, texto\* <em>varchar(200)</em>, orden\* <em>integer</em>, tipo_valor <em>varchar(10)</em>, unidad <em>varchar(20)</em>, obligatorio\* <em>boolean</em>, activo\* <em>boolean</em> |
| `checklist_plantillas` | **PK** id <em>integer</em>, nombre\* <em>varchar(80)</em>, tipo\* <em>varchar(20)</em>, sucursal_id <em>integer</em> → sucursales, hora_limite <em>varchar(5)</em>, activo\* <em>boolean</em>, orden\* <em>integer</em>, creado_en\* <em>timestamptz</em> |
| `checklist_registros` | **PK** id <em>integer</em>, plantilla_id\* <em>integer</em> → checklist_plantillas, sucursal_id\* <em>integer</em> → sucursales, jornada\* <em>date</em>, estado\* <em>varchar(20)</em>, iniciado_por <em>integer</em> → usuarios, iniciado_en\* <em>timestamptz</em>, completado_por <em>integer</em> → usuarios, completado_en <em>timestamptz</em>, observacion <em>text</em> |
| `checklist_respuestas` | **PK** registro_id <em>integer</em> → checklist_registros, **PK** item_id <em>integer</em> → checklist_items, hecho\* <em>boolean</em>, valor <em>varchar(60)</em>, nota <em>varchar(300)</em>, usuario_id <em>integer</em> → usuarios, hecho_en\* <em>timestamptz</em> |
| `notificaciones` | **PK** id <em>integer</em>, canal\* <em>varchar(20)</em>, evento\* <em>varchar(40)</em>, referencia <em>varchar(60)</em>, usuario_id <em>integer</em> → usuarios, proveedor_id <em>integer</em> → proveedores, destinatario <em>varchar(150)</em>, telefono <em>varchar(30)</em>, plantilla <em>varchar(80)</em>, parametros <em>text</em>, texto <em>text</em>, estado\* <em>varchar(20)</em>, detalle <em>text</em>, mensaje_id <em>varchar(120)</em>, intentos\* <em>integer</em>, creado_en\* <em>timestamptz</em>, enviado_en <em>timestamptz</em> |
| `push_envios` | **PK** id <em>integer</em>, programada_id <em>integer</em> → push_programadas, origen\* <em>varchar(20)</em>, titulo <em>varchar(80)</em>, mensaje <em>varchar(300)</em>, roles <em>text</em>, usuarios\* <em>integer</em>, dispositivos\* <em>integer</em>, enviados\* <em>integer</em>, fallidos\* <em>integer</em>, sin_activar\* <em>integer</em>, enviado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em> |
| `push_programadas` | **PK** id <em>integer</em>, titulo\* <em>varchar(80)</em>, mensaje\* <em>varchar(300)</em>, link <em>varchar(120)</em>, roles\* <em>text</em>, dias\* <em>varchar(20)</em>, hora\* <em>varchar(5)</em>, activo\* <em>boolean</em>, creado_por <em>integer</em> → usuarios, creado_en\* <em>timestamptz</em>, ultimo_envio <em>timestamptz</em> |
| `push_suscripciones` | **PK** id <em>integer</em>, usuario_id\* <em>integer</em> → usuarios, endpoint\* <em>text</em>, p256dh\* <em>varchar(200)</em>, auth\* <em>varchar(100)</em>, dispositivo <em>varchar(200)</em>, creado_en\* <em>timestamptz</em>, ultimo_ok <em>timestamptz</em>, fallos\* <em>integer</em> |
| `sync_log` | **PK** id <em>integer</em>, entidad\* <em>varchar(30)</em>, origen\* <em>varchar(20)</em>, inicio\* <em>timestamptz</em>, fin <em>timestamptz</em>, ok <em>boolean</em>, leidos <em>integer</em>, creados <em>integer</em>, actualizados <em>integer</em>, desactivados <em>integer</em>, detalle <em>text</em> |
| `tiro_config` | **PK** sucursal_id <em>integer</em> → sucursales, activo\* <em>boolean</em>, premio\* <em>text</em>, condiciones <em>text</em>, por_noche\* <em>integer</em>, intentos\* <em>integer</em>, tiros\* <em>integer</em>, dificultad\* <em>integer</em>, dias_uso\* <em>integer</em>, radio_m\* <em>integer</em> |
| `tiro_partidas` | **PK** id <em>bigint</em>, sucursal_id\* <em>integer</em> → sucursales, cliente_id\* <em>bigint</em> → coins_clientes, noche\* <em>date</em>, vuelos\* <em>jsonb</em>, creado_en\* <em>timestamptz</em>, terminada_en <em>timestamptz</em>, gano\* <em>boolean</em> |

**Vistas:** `gastos_diarios`, `consumos_equipo`, `ventas_dias`, `ventas_cobros`. Las vistas de ventas juntan lo vendido en la app con lo cargado por archivo.

## 6. API

Todas las rutas empiezan con `/api/`, salvo `/healthz`. La columna Acceso es el permiso que se controla al entrar a la ruta. «Sesión iniciada» quiere decir que alcanza con estar identificado, o que el control depende de los datos pedidos.

#### `server.js`

| Método | Ruta | Acceso |
|---|---|---|
| POST | `/api/login` | pública |
| POST | `/api/usuarios/:id/ver-como` | ADMIN |
| POST | `/api/logout` | sesión iniciada |
| GET | `/api/accesos` | ADMIN |
| GET | `/api/me` | sesión iniciada |
| POST | `/api/me/password` | sesión iniciada |
| GET | `/api/usuarios` | usuarios |
| POST | `/api/usuarios` | usuarios |
| PUT | `/api/usuarios/:id` | usuarios |
| GET | `/api/roles/catalogo` | usuarios |
| GET | `/api/roles` | usuarios |
| POST | `/api/roles` | usuarios |
| PUT | `/api/roles/:codigo` | usuarios |
| DELETE | `/api/roles/:codigo` | usuarios |
| GET | `/api/almacenes` | sesión iniciada |
| POST | `/api/almacenes` | almacenes |
| PUT | `/api/almacenes/:id` | almacenes |
| GET | `/api/productos` | verProductos |
| POST | `/api/productos/gestion-stock` | productos |
| POST | `/api/productos` | productos |
| PUT | `/api/productos/:id` | productos |
| POST | `/api/productos/rapido` | productos |
| POST | `/api/productos/descripciones` | productos |
| POST | `/api/productos/importar` | productos |
| GET | `/api/stock` | verStock |
| GET | `/api/productos/:id/minimos` | verStock o productos |
| PUT | `/api/productos/:id/minimos` | minimos |
| POST | `/api/movimientos` | sesión iniciada |
| GET | `/api/movimientos` | verMovimientos |
| GET | `/api/movimientos/:id` | verMovimientos |
| GET | `/api/pedidos` | verPedidos |
| POST | `/api/pedidos` | crearPedido |
| POST | `/api/pedidos/:id/atender` | atenderPedido |
| POST | `/api/pedidos/:id/rechazar` | atenderPedido |
| POST | `/api/pedidos/:id/etapa` | atenderPedido |
| POST | `/api/pedidos/:id/cancelar` | ADMIN |
| GET | `/api/dashboard` | sesión iniciada |
| GET | `/api/manuales/tecnica` | ADMIN |
| GET | `/healthz` | pública |

#### `src/avisos.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/avisos/mios` | sesión iniciada |
| POST | `/api/avisos/:id/leido` | sesión iniciada |
| GET | `/api/avisos` | avisos |
| GET | `/api/avisos/:id/lecturas` | avisos |
| POST | `/api/avisos` | avisos |
| PUT | `/api/avisos/:id` | avisos |
| POST | `/api/avisos/:id/push` | avisos |
| DELETE | `/api/avisos/:id` | avisos |

#### `src/bolsa.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/bolsa/cuentas` | juegos |
| GET | `/api/bolsa` | juegos |
| GET | `/api/bolsa/config` | sesión iniciada |
| PUT | `/api/bolsa/config` | sesión iniciada |
| POST | `/api/bolsa/crash` | juegosCrash |
| DELETE | `/api/bolsa/crash` | juegosCrash |

#### `src/canillas.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/canillas` | canillas |
| POST | `/api/canillas` | canillasConfig |
| PUT | `/api/canillas/:id` | canillasConfig |
| DELETE | `/api/canillas/:id` | canillasConfig |
| PUT | `/api/canillas/:id/venta` | canillasConfig |
| PUT | `/api/canillas/:id/productos` | canillasConfig |
| GET | `/api/canillas/productos` | canillasConfig |
| POST | `/api/barriles` | canillas |
| PUT | `/api/barriles/:id` | canillas |
| POST | `/api/barriles/:id/conectar` | canillas |
| POST | `/api/barriles/:id/terminar` | canillas |
| POST | `/api/barriles/:id/desconectar` | canillas |
| POST | `/api/barriles/:id/devolver` | canillas |
| DELETE | `/api/barriles/:id` | canillas |
| POST | `/api/barriles/:id/ajuste` | canillas |
| GET | `/api/canillas/pizarra/:suc` | pública |

#### `src/cartas.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/pos/cartas` | posConfig |
| GET | `/api/pos/cartas/:id` | posConfig |
| GET | `/api/pos/cartas-productos` | posConfig |
| POST | `/api/pos/cartas` | posConfig |
| PUT | `/api/pos/cartas/:id` | posConfig |
| DELETE | `/api/pos/cartas/:id` | posConfig |
| GET | `/api/pos/cartas/:id/hoja` | posConfig |
| PUT | `/api/pos/cartas/:id/diseno` | posConfig |
| GET | `/api/pos/cartas/:id/qr` | posConfig |
| GET | `/api/carta/publica` | pública |
| GET | `/api/carta/fondo` | pública |
| POST | `/api/pos/cartas/:id/duplicar` | posConfig |

#### `src/categorias.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/categorias` | verProductos |
| POST | `/api/categorias` | productos |
| PUT | `/api/categorias/:id` | productos |
| DELETE | `/api/categorias/:id` | productos |

#### `src/caza.js`

| Método | Ruta | Acceso |
|---|---|---|
| POST | `/api/caza/publico/cerca` | pública |
| POST | `/api/caza/prueba` | coins |
| POST | `/api/caza/publico/:id/cazar` | pública |
| GET | `/api/caza/publico/mochila` | pública |
| GET | `/api/caza/ofertas` | coins |
| POST | `/api/caza/ofertas` | sesión iniciada |
| PUT | `/api/caza/ofertas/:id` | sesión iniciada |
| DELETE | `/api/caza/ofertas/:id` | coinsConfig |
| GET | `/api/caza/capturas` | sesión iniciada |
| POST | `/api/caza/capturas/:id/deshacer` | sesión iniciada |
| GET | `/api/caza/ofertas/:id/capturas` | coins |
| PUT | `/api/caza/locales/:id` | coinsConfig |
| GET | `/api/caza/qr` | coins |

#### `src/checklist.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/checklist/hoy` | checklist o checklistConfig |
| POST | `/api/checklist/abrir` | checklist |
| GET | `/api/checklist/registros/:id` | checklist o checklistConfig |
| PUT | `/api/checklist/registros/:id/items/:item` | checklist o checklistConfig |
| POST | `/api/checklist/registros/:id/completar` | checklist |
| POST | `/api/checklist/registros/:id/reabrir` | checklistConfig |
| GET | `/api/checklist/historial` | checklistConfig |
| GET | `/api/checklist/estadisticas` | checklistConfig |
| GET | `/api/checklist/plantillas` | checklistConfig |
| POST | `/api/checklist/plantillas` | sesión iniciada |
| PUT | `/api/checklist/plantillas/:id` | sesión iniciada |

#### `src/clima.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/clima` | sesión iniciada |

#### `src/coins.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/coins/publico/info` | pública |
| POST | `/api/coins/publico/registro` | pública |
| POST | `/api/coins/publico/ingresar` | pública |
| GET | `/api/coins/publico/yo` | pública |
| GET | `/api/coins/publico/qr` | pública |
| PUT | `/api/coins/publico/yo` | pública |
| POST | `/api/coins/publico/canjear` | pública |
| GET | `/api/coins/buscar` | coins |
| GET | `/api/coins/clientes` | coins |
| GET | `/api/coins/clientes/:id` | coins |
| POST | `/api/coins/clientes/:id/previa` | coins |
| POST | `/api/coins/clientes/:id/consumo` | coins |
| GET | `/api/coins/cupones/:codigo` | coins |
| POST | `/api/coins/cupones/:codigo/usar` | coins |
| POST | `/api/coins/clientes/:id/ajuste` | coinsConfig |
| POST | `/api/coins/movimientos/:id/anular` | coinsConfig |
| POST | `/api/coins/cupones/:id/anular` | coinsConfig |
| PUT | `/api/coins/clientes/:id` | coinsConfig |
| GET | `/api/coins/config` | coins |
| PUT | `/api/coins/config` | coinsConfig |
| GET | `/api/coins/premios` | coins |
| POST | `/api/coins/premios` | sesión iniciada |
| PUT | `/api/coins/premios/:id` | sesión iniciada |
| GET | `/api/coins/resumen` | coins |

#### `src/compras.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/proveedores` | compras o verCompras o proveedores o usuarios o recibir |
| POST | `/api/proveedores` | proveedores |
| PUT | `/api/proveedores/:id` | proveedores |
| GET | `/api/proveedores/rubros` | compras o verCompras o proveedores o gastos |
| PUT | `/api/proveedores/:id/rubro` | proveedores |
| GET | `/api/oc` | compras o verCompras |
| GET | `/api/oc/:id` | sesión iniciada |
| POST | `/api/oc` | compras |
| PUT | `/api/oc/:id` | compras |
| POST | `/api/oc/:id/confirmar` | compras |
| POST | `/api/oc/:id/anular` | compras |
| POST | `/api/oc/:id/cerrar` | compras |
| POST | `/api/oc/:id/recibir` | recibir |
| POST | `/api/oc/:id/archivos` | compras o recibir |
| GET | `/api/oc/:id/archivos/:aid` | sesión iniciada |
| DELETE | `/api/oc/:id/archivos/:aid` | sesión iniciada |

#### `src/consumo_personal.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/usuarios/:id/cliente` | usuarios |
| PUT | `/api/usuarios/:id/cliente` | usuarios |
| GET | `/api/mis-consumos` | sesión iniciada |
| GET | `/api/consumos-personal` | sesión iniciada |

#### `src/conteos.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/conteos` | contar o ajustar |
| POST | `/api/conteos` | contar |
| GET | `/api/conteos/:id` | contar o ajustar |
| PUT | `/api/conteos/:id/items` | contar |
| DELETE | `/api/conteos/:id/items/:pid` | contar |
| POST | `/api/conteos/:id/aplicar` | sesión iniciada |
| POST | `/api/conteos/:id/anular` | contar o ajustar |
| GET | `/api/productos/barras/:codigo` | contar o productos o ajustar |
| PUT | `/api/productos/:id/barras` | contar o productos |

#### `src/costos.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/costos` | costos |
| GET | `/api/costos/producto/:id` | costos |
| PUT | `/api/costos/producto/:id` | costos |
| PUT | `/api/costos/ingrediente/:id` | costos |
| PUT | `/api/costos/objetivo` | costos |

#### `src/crosschex.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/horas` | verHoras |
| GET | `/api/horas/mias` | misHoras o solicitudes o verHoras |
| POST | `/api/horas/sincronizar` | verHoras |
| POST | `/api/horas/relojes` | verHoras |
| GET | `/api/horas/sin-vincular` | verHoras o usuarios |

#### `src/eliminar.js`

| Método | Ruta | Acceso |
|---|---|---|
| DELETE | `/api/conteos/:id` | ADMIN |

#### `src/empleo.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/empleo/info` | pública |
| POST | `/api/empleo/postular` | pública |
| POST | `/api/empleo/video` | pública |
| GET | `/api/postulaciones` | postulaciones |
| GET | `/api/postulaciones/:id/archivo` | postulaciones |
| PUT | `/api/postulaciones/:id` | postulaciones |
| DELETE | `/api/postulaciones/:id` | postulaciones |
| POST | `/api/postulaciones/:id/resumir` | postulaciones |
| POST | `/api/empleo/puestos` | postulaciones |
| DELETE | `/api/empleo/puestos/:id` | postulaciones |
| PUT | `/api/empleo/config` | postulaciones |

#### `src/fichar_qr.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/fichar/config` | verHoras |
| PUT | `/api/fichar/config/:suc` | verHoras |
| GET | `/api/fichar/qr.svg` | verHoras |
| GET | `/api/fichar/pantalla` | pública |
| POST | `/api/fichar` | sesión iniciada |

#### `src/finanzas.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/fin/config` | finanzas |
| POST | `/api/fin/cuentas` | finanzas |
| DELETE | `/api/fin/cuentas/:id` | finanzas |
| POST | `/api/fin/categorias` | finanzas |
| GET | `/api/fin/movimientos` | finanzas |
| POST | `/api/fin/movimientos` | finanzas |
| POST | `/api/fin/movimientos/editar` | finanzas |
| DELETE | `/api/fin/movimientos/:id` | finanzas |
| POST | `/api/fin/importar` | finanzas |
| GET | `/api/fin/importaciones` | finanzas |
| DELETE | `/api/fin/importaciones/:id` | finanzas |
| POST | `/api/fin/reglas` | finanzas |
| DELETE | `/api/fin/reglas/:id` | finanzas |
| POST | `/api/fin/reglas/aplicar` | finanzas |
| GET | `/api/fin/resumen` | finanzas |
| POST | `/api/fin/mp/sincronizar` | finanzas |

#### `src/fusion.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/productos/fusion/sugerencias` | ADMIN |
| POST | `/api/productos/fusionar` | ADMIN |

#### `src/gastos.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/gastos/opciones` | gastos o gastosBorrador |
| GET | `/api/gastos/catalogo` | gastos |
| POST | `/api/gastos/leer` | gastos |
| POST | `/api/gastos/plan` | gastos |
| POST | `/api/gastos` | gastos |
| GET | `/api/gastos` | gastos o gastosBorrador |
| GET | `/api/gastos/pendientes` | sesión iniciada |
| POST | `/api/gastos/borradores` | gastos o gastosBorrador |
| PUT | `/api/gastos/:id/borrador` | gastos |
| DELETE | `/api/gastos/:id` | gastos o gastosBorrador |
| GET | `/api/gastos/proveedores` | gastos |
| GET | `/api/gastos/proveedores/:id` | gastos |
| POST | `/api/gastos/saldo-inicial` | gastos |
| POST | `/api/gastos/pagos/plan` | gastos |
| POST | `/api/gastos/pagos` | gastos |
| GET | `/api/gastos/pagos` | gastos |
| POST | `/api/gastos/pagos/:id/anular` | gastos |
| GET | `/api/gastos/pagos/:id/foto` | gastos |
| GET | `/api/gastos/categorias` | gastos |
| POST | `/api/gastos/categorias` | gastos |
| PUT | `/api/gastos/categorias/:id` | gastos |
| GET | `/api/gastos/resumen` | gastos |
| GET | `/api/gastos/:id` | gastos |
| POST | `/api/gastos/:id/anular` | gastos |
| GET | `/api/gastos/:id/foto` | gastos o gastosBorrador |

#### `src/hornos.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/hornos/qr` | juegos |

#### `src/informes.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/informes` | informes |
| GET | `/api/informes/:id` | informes |
| POST | `/api/informes` | informes |
| POST | `/api/informes/propuestas/:id` | informes |
| DELETE | `/api/informes/:id` | informes |

#### `src/juego.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/juego/info` | pública |
| POST | `/api/juego/iniciar` | pública |
| POST | `/api/juego/terminar` | pública |
| GET | `/api/juego/top` | pública |
| GET | `/api/juego/tablero` | juegos |
| POST | `/api/juego/abrir` | juegosControl |
| POST | `/api/juego/cerrar` | juegosControl |
| POST | `/api/juego/reiniciar` | juegosControl |
| GET | `/api/juego/config` | juegos |
| PUT | `/api/juego/config` | ADMIN |
| DELETE | `/api/juego/partidas/:id` | ADMIN |

#### `src/karts.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/karts/qr` | juegos |

#### `src/laberinto.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/laberinto/qr` | juegos |

#### `src/legajos.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/legajo` | sesión iniciada |
| PUT | `/api/legajo` | sesión iniciada |
| POST | `/api/legajo/leer-dni` | sesión iniciada |
| POST | `/api/legajos/:uid/documentos` | sesión iniciada |
| GET | `/api/legajos/documentos/:id` | sesión iniciada |
| DELETE | `/api/legajos/documentos/:id` | sesión iniciada |
| GET | `/api/legajos` | legajos |
| GET | `/api/legajos/:uid` | legajos |
| PUT | `/api/legajos/:uid` | legajos |
| POST | `/api/legajos/pedir` | legajos |

#### `src/parametros.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/parametros` | ADMIN |
| POST | `/api/parametros` | ADMIN |
| POST | `/api/parametros/ver` | ADMIN |
| POST | `/api/parametros/probar` | ADMIN |
| GET | `/api/parametros/historial` | ADMIN |

#### `src/personal.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/solicitudes/tipos` | solicitudes o gestionarSolicitudes |
| GET | `/api/solicitudes` | solicitudes o gestionarSolicitudes |
| GET | `/api/solicitudes/:id` | solicitudes o gestionarSolicitudes |
| POST | `/api/solicitudes` | solicitudes |
| POST | `/api/solicitudes/:id/cancelar` | solicitudes |
| POST | `/api/solicitudes/:id/resolver` | gestionarSolicitudes |
| POST | `/api/solicitudes/:id/archivos` | solicitudes o gestionarSolicitudes |
| GET | `/api/solicitudes/:id/archivos/:aid` | solicitudes o gestionarSolicitudes |
| GET | `/api/solicitudes-ausencias` | gestionarSolicitudes |

#### `src/pong.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/pong/qr` | juegos |

#### `src/pos.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/pos/inicio` | alguno del POS |
| GET | `/api/pos/version` | alguno del POS |
| GET | `/api/pos/config/:suc` | posConfig |
| PUT | `/api/pos/config/:suc` | posConfig |
| POST | `/api/pos/config/:suc/copiar` | posConfig |
| POST | `/api/pos/config/:suc/token` | posConfig |
| POST | `/api/pos/config/:suc/arca-prueba` | posConfig |
| GET | `/api/pos/mesas` | alguno del POS |
| POST | `/api/pos/mesas` | posConfig |
| PUT | `/api/pos/mesas/:id` | posConfig |
| POST | `/api/pos/salones` | posConfig |
| PUT | `/api/pos/salones` | posConfig |
| DELETE | `/api/pos/salones` | posConfig |
| POST | `/api/pos/plano` | posConfig |
| PUT | `/api/pos/plano/:id` | posConfig |
| DELETE | `/api/pos/plano/:id` | posConfig |
| POST | `/api/pos/barra` | posConfig |
| POST | `/api/pos/cajas` | posConfig |
| PUT | `/api/pos/cajas/:id` | posConfig |
| POST | `/api/pos/medios` | posConfig |
| PUT | `/api/pos/medios/:id` | posConfig |
| POST | `/api/pos/impresoras` | posConfig |
| PUT | `/api/pos/impresoras/:id` | posConfig |
| POST | `/api/pos/impresoras/:id/prueba` | posConfig |
| POST | `/api/pos/impresiones/:id/reintentar` | posConfig |
| GET | `/api/pos/impresion/pendientes` | pública |
| POST | `/api/pos/impresion/:id/resultado` | pública |
| GET | `/api/pos/precios` | posConfig |
| PUT | `/api/pos/precios/:id` | posConfig |
| PUT | `/api/pos/categorias` | posConfig |
| GET | `/api/pos/catalogo` | posVender o posCobrar |
| GET | `/api/pos/salon` | alguno del POS |
| POST | `/api/pos/ventas` | posVender |
| GET | `/api/pos/ventas/:id` | alguno del POS |
| POST | `/api/pos/ventas/:id/items` | posVender |
| PUT | `/api/pos/items/:id` | posVender |
| DELETE | `/api/pos/items/:id` | posVender |
| POST | `/api/pos/ventas/:id/enviar` | posVender |
| PUT | `/api/pos/ventas/:id` | posVender |
| POST | `/api/pos/ventas/:id/cuenta` | posVender |
| POST | `/api/pos/ventas/:id/reabrir` | posVender |
| POST | `/api/pos/ventas/:id/entregados` | posVender |
| POST | `/api/pos/ventas/:id/imprimir` | alguno del POS |
| GET | `/api/pos/qr` | alguno del POS |
| POST | `/api/pos/ventas/:id/cobrar` | posCobrar |
| POST | `/api/pos/ventas/:id/facturar` | posCobrar |
| POST | `/api/pos/ventas/:id/anular` | posVender |
| POST | `/api/pos/ventas/:id/nota-credito` | posAnular |
| GET | `/api/pos/kds` | posCocina o posVender |
| GET | `/api/pos/listos` | posVender |
| POST | `/api/pos/kds/listo` | sesión iniciada |
| POST | `/api/pos/kds/deshacer` | sesión iniciada |
| GET | `/api/pos/caja` | posCaja o posCobrar o posReportes |
| GET | `/api/pos/caja-estado` | alguno del POS |
| POST | `/api/pos/cajas/:id/abrir` | posCaja |
| POST | `/api/pos/turnos/:id/movimiento` | posCaja |
| GET | `/api/pos/turnos/:id` | posCaja o posReportes |
| POST | `/api/pos/turnos/:id/cerrar` | posCaja |
| GET | `/api/pos/clientes` | alguno del POS |
| POST | `/api/pos/clientes` | posCuentas o posCobrar o posVender |
| PUT | `/api/pos/clientes/:id` | posCuentas |
| GET | `/api/pos/clientes/:id/cc` | posCuentas o posCobrar |
| POST | `/api/pos/clientes/:id/pago` | posCuentas |
| POST | `/api/pos/clientes/:id/ajuste` | posCuentas |
| GET | `/api/pos/ventas` | posReportes o posCobrar o posCaja |
| GET | `/api/pos/reportes` | posReportes |
| GET | `/api/pos/comprobantes` | posReportes |
| GET | `/api/pos/mozos` | alguno del POS |
| GET | `/api/online/locales` | pública |
| GET | `/api/web/carta` | pública |
| GET | `/api/online/carta` | pública |
| POST | `/api/online/pedido` | pública |
| POST | `/api/online/pedidos` | pública |
| GET | `/api/online/pedido/:token` | pública |
| GET | `/api/online/grupo/:grupo` | pública |
| POST | `/api/online/pedido/:token/cancelar` | pública |
| GET | `/api/pos/online` | alguno del POS |
| POST | `/api/pos/online/:id/aceptar` | posVender |
| POST | `/api/pos/online/:id/rechazar` | posVender |
| PUT | `/api/pos/online/config/:suc` | posVender |

#### `src/presupuestos.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/presupuestos` | presupuestos |
| GET | `/api/presupuestos/productos` | presupuestos |
| GET | `/api/presupuestos/sucursales` | presupuestos |
| GET | `/api/presupuestos/:id` | presupuestos |
| POST | `/api/presupuestos/calcular` | presupuestos |
| POST | `/api/presupuestos` | presupuestos |
| PUT | `/api/presupuestos/:id` | presupuestos |
| POST | `/api/presupuestos/:id/duplicar` | presupuestos |
| DELETE | `/api/presupuestos/:id` | presupuestos |
| GET | `/api/presupuesto-publico/:token` | pública |

#### `src/produccion.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/recetas/:id` | productos o producir |
| PUT | `/api/recetas/:id` | productos |
| GET | `/api/produccion` | producir |
| POST | `/api/produccion` | producir |

#### `src/programacion.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/sucursales` | sucursales o programacion o usuarios o misHoras o solicitudes o avisos o juegos |
| POST | `/api/sucursales` | sesión iniciada |
| PUT | `/api/sucursales/:id` | sesión iniciada |
| GET | `/api/programacion/empleados` | sucursales o programacion o usuarios |
| GET | `/api/programacion` | programacion |
| POST | `/api/eventos` | sesión iniciada |
| PUT | `/api/eventos/:id` | sesión iniciada |
| DELETE | `/api/eventos/:id` | programacion |
| POST | `/api/programacion` | programacion |
| PUT | `/api/programacion/:id` | programacion |
| DELETE | `/api/programacion/:id` | programacion |
| POST | `/api/programacion/quitar` | programacion |
| POST | `/api/programacion/copiar-semana` | programacion |
| GET | `/api/programacion/mia` | sesión iniciada |

#### `src/push.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/push/clave` | sesión iniciada |
| POST | `/api/push/suscribir` | sesión iniciada |
| POST | `/api/push/desuscribir` | sesión iniciada |
| POST | `/api/push/prueba` | sesión iniciada |
| GET | `/api/push/programadas` | notificaciones |
| POST | `/api/push/programadas` | notificaciones |
| PUT | `/api/push/programadas/:id` | notificaciones |
| DELETE | `/api/push/programadas/:id` | notificaciones |
| POST | `/api/push/programadas/:id/enviar` | notificaciones |
| POST | `/api/push/enviar` | notificaciones |

#### `src/reservas.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/web/info` | pública |
| GET | `/api/web/turnos` | pública |
| POST | `/api/web/reservas` | pública |
| GET | `/api/web/reservas/:token` | pública |
| POST | `/api/web/reservas/:token/cancelar` | pública |
| GET | `/api/reservas` | reservas |
| POST | `/api/reservas` | reservas |
| GET | `/api/reservas/hoy` | reservas |
| GET | `/api/reservas/config` | reservasConfig |
| PUT | `/api/reservas/config` | reservasConfig |
| PUT | `/api/reservas/:id` | reservas |

#### `src/reseteo.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/admin/reseteo` | ADMIN |
| POST | `/api/admin/reseteo/respaldo` | ADMIN |
| POST | `/api/admin/reseteo` | ADMIN |

#### `src/sueldos.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/sueldos/config` | sueldos |
| POST | `/api/sueldos/config/:id` | sueldos |
| POST | `/api/sueldos/params` | sueldos |
| POST | `/api/sueldos/feriados` | sueldos |
| DELETE | `/api/sueldos/feriados/:fecha` | sueldos |
| GET | `/api/sueldos/liquidaciones` | sueldos |
| POST | `/api/sueldos/liquidaciones` | sueldos |
| GET | `/api/sueldos/liquidaciones/:id` | sueldos |
| POST | `/api/sueldos/liquidaciones/:id/recalcular` | sueldos |
| POST | `/api/sueldos/liquidaciones/:id/datos` | sueldos |
| POST | `/api/sueldos/liquidaciones/:id/ajustes` | sueldos |
| POST | `/api/sueldos/liquidaciones/:id/pago` | sueldos |
| POST | `/api/sueldos/liquidaciones/:id/estado` | sueldos |
| GET | `/api/sueldos/mios` | misHoras o solicitudes o sueldos |

#### `src/tablero.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/tablero/cuentas` | tablero |
| GET | `/api/tablero` | tablero |
| GET | `/api/tablero/comparacion` | tablero |

#### `src/texto_stock.js`

| Método | Ruta | Acceso |
|---|---|---|
| POST | `/api/stock/interpretar` | ajustar o recibir o consumir |

#### `src/tiro.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/tiro/publico/estado` | pública |
| POST | `/api/tiro/publico/empezar` | pública |
| POST | `/api/tiro/publico/:id/terminar` | pública |
| GET | `/api/tiro/config` | coins |
| PUT | `/api/tiro/config/:id` | coinsConfig |
| POST | `/api/tiro/prueba` | coins |

#### `src/ventas_producto.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/ventas/productos` | tablero |

#### `src/ventas_semana.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/ventas-semana` | ventasSemana |
| GET | `/api/ventas-semana/medios` | ventasSemana |
| PUT | `/api/ventas-semana/medios` | ventasSemana |
| PUT | `/api/ventas-semana/equilibrio` | ventasSemana |
| PUT | `/api/ventas-semana/ipc` | ventasSemana |
| POST | `/api/ventas-semana/csv` | ventasSemana |

#### `src/wa_agente.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/wa/webhook` | pública |
| POST | `/api/wa/webhook` | pública |
| GET | `/api/wa/conversaciones` | whatsapp |
| GET | `/api/wa/conversaciones/:id` | whatsapp |
| POST | `/api/wa/conversaciones/:id/enviar` | whatsapp |
| POST | `/api/wa/conversaciones/:id/modo` | whatsapp |
| POST | `/api/wa/conversaciones/:id/resuelta` | whatsapp |
| GET | `/api/wa/config` | whatsapp |
| PUT | `/api/wa/config/:suc` | whatsapp |
| POST | `/api/wa/probar` | whatsapp |

#### `src/whatsapp.js`

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/whatsapp` | usuarios |
| POST | `/api/whatsapp/prueba` | usuarios |
| POST | `/api/whatsapp/:id/reintentar` | usuarios |
| PUT | `/api/me/whatsapp` | sesión iniciada |
| GET | `/api/me/whatsapp` | sesión iniciada |

## 7. Integraciones

| Servicio | Para qué | Cómo se conecta |
|---|---|---|
| ARCA | Factura electrónica A, B, C y notas de crédito | WSAA con certificado y WSFEv1. Homologación o producción según la configuración de cada local. |
| Mercado Pago | Movimientos y saldos de la billetera | API con token de cada cuenta. Se actualiza solo. |
| WhatsApp Cloud API (Meta) | Avisos al equipo y a proveedores, y asistente para clientes | Token, un número por local y webhook en `/api/wa/webhook` |
| CrossChex Cloud | Fichadas del reloj | API con clave y secreto. Una consulta cada 15 segundos. |
| Anthropic (Claude) | Leer facturas y DNI, resumir CV, asistente Vinilito, informe semanal y WhatsApp | API de mensajes. Tiene costo por uso. |
| Open-Meteo | Pronóstico de la noche | Sin clave |
| Web Push | Notificaciones al celular | VAPID, sin intermediarios |
| Comanderas | Imprimir comandas y tickets | `pos-puente.js` en una PC del local consulta cada 2 segundos y manda ESC/POS al puerto 9100 |

Si falta la clave de un servicio, esa función queda apagada y el resto de la app sigue andando.

## 8. Tareas automáticas

| Tarea | Cada cuánto | Archivo |
|---|---|---|
| Notificaciones programadas | 30 segundos. Si el servidor estuvo dormido, manda las de los últimos 20 minutos. | push.js |
| Fichadas del reloj | Según CROSSCHEX_SYNC_MINUTES, y al arrancar | crosschex.js |
| Movimientos de Mercado Pago | Según FIN_SYNC_MINUTES | finanzas.js |
| Informe semanal | Revisa cada 20 minutos y lo genera los lunes a la mañana | informes.js |
| Vencimiento de cupones | 30 minutos | coins.js |
| Limpieza de salas de juegos | 5 minutos | pong, hornos, laberinto, karts |

Corren dentro del servidor. En el plan gratuito de Render el servicio se duerme si nadie lo usa, y mientras duerme no corren.

## 9. Configuración

Las variables se cargan en Render → Environment. Las de servicios también se pueden cargar en Sistema → Integraciones y claves: **lo cargado en la app tiene prioridad**.

| Variable | Para qué | La usa |
|---|---|---|
| `ADMIN_PASSWORD` | Contraseña del primer administrador. Solo se usa si no hay ninguno. | db.js |
| `ADMIN_USER` | Usuario del primer administrador (por defecto admin). | db.js |
| `ANTHROPIC_API_KEY` | Claude: lectura de facturas y DNI, asistente, informe semanal, WhatsApp y CV. | empleo.js, gastos.js, informes.js, legajos.js, parametros.js, wa_agente.js |
| `APP_URL` | Alternativa a PUBLIC_URL. | wa_agente.js, whatsapp.js |
| `ARCA_CERT` | Certificado de ARCA (PEM o base64). También ARCA_CERT_<CUIT>. | arca.js, parametros.js |
| `ARCA_KEY` | Clave privada de ARCA. También ARCA_KEY_<CUIT>. | arca.js, parametros.js |
| `CLIMA_CIUDAD` | Ciudad del pronóstico. | clima.js, parametros.js |
| `CLIMA_LAT` | Latitud. | clima.js, parametros.js |
| `CLIMA_LON` | Longitud. | clima.js, parametros.js |
| `CONFIG_SECRET` | Llave para cifrar las claves cargadas en la app. Si falta se usa SESSION_SECRET. Si cambia, hay que volver a cargarlas. | parametros.js |
| `CROSSCHEX_API_KEY` | Reloj CrossChex. | crosschex.js, parametros.js |
| `CROSSCHEX_API_SECRET` | Reloj CrossChex. | crosschex.js, parametros.js |
| `CROSSCHEX_CORTE_HORA` | Hora de corte de la jornada. | crosschex.js, fichar_qr.js, parametros.js |
| `CROSSCHEX_ESPERA_MS` | Espera entre consultas al reloj. | crosschex.js |
| `CROSSCHEX_SYNC_MINUTES` | Cada cuánto se traen las fichadas. | crosschex.js, parametros.js |
| `DATABASE_URL` | Conexión a Postgres. Obligatoria. | db.js |
| `EMPLEO_MODEL` | Modelo para resumir CV. | empleo.js |
| `FIN_SYNC_MINUTES` | Cada cuánto se traen movimientos de Mercado Pago. | finanzas.js |
| `GASTOS_MODEL` | Modelo para leer facturas. | gastos.js, parametros.js |
| `INFORME_AUTO` | Informe automático de los lunes. Se apaga con 0. | informes.js |
| `INFORME_MODEL` | Modelo del informe semanal. | informes.js, parametros.js |
| `LEGAJO_MODEL` | Modelo para leer el DNI. | legajos.js |
| `MP_ACCESS_TOKEN` | Mercado Pago, cuenta del Galpón. | parametros.js |
| `MP_ACCESS_TOKEN_BAR` | Mercado Pago, cuenta del Bar. | parametros.js |
| `ORIGEN_DATABASE_URL` | Base de la app anterior, solo lectura. Se usó una vez para copiar los maestros; se puede quitar. | copia_inicial.js |
| `PGSSL` | true para forzar SSL en la base. | db.js |
| `PORT` | Puerto HTTP. Lo pone Render (local: 3000). | server.js |
| `PUBLIC_URL` | Dirección pública, para armar links y QR. | cartas.js, coins.js, hornos.js, juego.js, karts.js, laberinto.js, pong.js |
| `RENDER_EXTERNAL_URL` | La pone Render; reemplaza a PUBLIC_URL si falta. | wa_agente.js, whatsapp.js |
| `SESSION_SECRET` | Firma de las sesiones. Si falta, se generan al azar y se cierran en cada reinicio. | auth.js, parametros.js |
| `VAPID_PRIVATE_KEY` | Clave privada de notificaciones push. | push.js |
| `VAPID_PUBLIC_KEY` | Clave pública de notificaciones push. Si falta, se genera y se guarda en la base. | push.js |
| `VAPID_SUBJECT` | Contacto para el servicio push. | push.js |
| `VINILITO_MODEL` | Modelo del asistente interno. | parametros.js |
| `WA_APP_SECRET` | Verifica la firma de los mensajes entrantes. | parametros.js, wa_agente.js |
| `WA_ESPERA_MS` | Espera antes de contestar, para juntar mensajes. | wa_agente.js |
| `WA_MODEL` | Modelo del asistente de WhatsApp. | parametros.js, wa_agente.js |
| `WA_VERIFY_TOKEN` | Verificación del webhook de Meta. | parametros.js, wa_agente.js |
| `WHATSAPP_LANG` | Idioma de las plantillas. | parametros.js, whatsapp.js |
| `WHATSAPP_PHONE_ID` | Número que manda los avisos. | parametros.js, whatsapp.js |
| `WHATSAPP_TOKEN` | Token de la Cloud API de Meta. | parametros.js, wa_agente.js, whatsapp.js |
| `ANTHROPIC_API_URL` | Ajuste interno o para pruebas. | empleo.js, gastos.js, informes.js, legajos.js, wa_agente.js |
| `ARCA_WSAA_URL` | Ajuste interno o para pruebas. | arca.js |
| `ARCA_WSFE_URL` | Ajuste interno o para pruebas. | arca.js |
| `CLIMA_MET_URL` | Ajuste interno o para pruebas. | clima.js |
| `CLIMA_UA` | Ajuste interno o para pruebas. | clima.js |
| `CLIMA_URL` | Ajuste interno o para pruebas. | clima.js |
| `CROSSCHEX_API_URL` | Ajuste interno o para pruebas. | crosschex.js |
| `MP_API_URL` | Ajuste interno o para pruebas. | finanzas.js |
| `PUSH_TEST` | Ajuste interno o para pruebas. | push.js |
| `WA_CLAUDE_URL` | Ajuste interno o para pruebas. | wa_agente.js |
| `WHATSAPP_API_URL` | Ajuste interno o para pruebas. | parametros.js, wa_agente.js, whatsapp.js |
| `WHATSAPP_API_VERSION` | Ajuste interno o para pruebas. | parametros.js, wa_agente.js, whatsapp.js |

## 10. Despliegue y mantenimiento

### Publicar un cambio

1. Subir el cambio a la rama `sin-fudo`.
2. Render lo toma solo: instala, arranca, corre `schema.sql` y prueba `/healthz`.
3. Tarda cerca de un minuto. Si falla, sigue activa la versión anterior.

Para volver atrás: Render → `vinilo-nueva` → Deploys → elegir una versión anterior → Rollback. Eso no deshace cambios en la base.

### Correrla en una computadora

```
git clone https://github.com/ezecrox/VINILO.git && cd VINILO
git checkout sin-fudo
npm install
DATABASE_URL=postgres://usuario:clave@localhost:5432/vinilo ADMIN_PASSWORD=una-clave node server.js
```

Abre en http://localhost:3000. La base puede estar vacía: las tablas se crean solas.

### Copias de seguridad

- El plan gratuito de la base **no** incluye copias automáticas.
- Para hacer una a mano: `pg_dump` con la dirección externa de la base, que está en Render.
- Reseteo de datos baja un respaldo de lo que va a borrar.

### Si algo falla

| Síntoma | Dónde mirar |
|---|---|
| La app no abre | Render → Logs. Si dice que falta DATABASE_URL o que no conecta, revisar la base. |
| Tarda en abrir la primera vez | Es normal en el plan gratuito: el servicio estaba dormido. |
| Se cierran las sesiones con cada cambio | Falta SESSION_SECRET |
| Las claves cargadas dejaron de leerse | Cambió CONFIG_SECRET o SESSION_SECRET. Volver a cargarlas. |
| No salen comandas en papel | La PC del puente apagada, el código cambiado o la impresora sin red |
| No llegan notificaciones | La persona no las activó en ese teléfono |
| No se ve un cambio recién publicado | Cerrar y abrir la app. Si sigue, falta subir el número de versión del archivo. |

## 11. Pendientes técnicos

| Tema | Por qué importa |
|---|---|
| Pasar la base a un plan pago antes del 27/1/2027 | Se pierden los datos |
| Pasar el servicio web a un plan pago | Evita que se duerma y que se corten las tareas automáticas |
| Copias de seguridad automáticas | Hoy no hay |
| Permisos de los camareros | En la app real, el rol Empleado no puede vender y nadie tiene el rol Mozo |
| Revisar claves de fábrica | Si se instala sin ADMIN_PASSWORD, el primer administrador queda con una clave conocida. Hay que cargarla siempre. |
| Límite de intentos al ingresar | Los ingresos fallidos se registran, pero no se bloquean después de varios intentos |
| Pruebas automáticas | Hoy se prueba a mano y con guiones propios; el repositorio no tiene una batería que corra con cada cambio |
| Quitar ORIGEN_DATABASE_URL | Ya se usó y da acceso a la base anterior |
| Tabla `logistica_tareas` | Quedó sin uso al sacar el tablero |
