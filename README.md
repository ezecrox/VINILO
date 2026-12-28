# VINILO APP

Aplicación web para controlar el stock (en unidades) de los almacenes **CENTRAL**, **VINILO BAR** y **EL GALPON VINILO**:
recepción de mercadería, transferencias entre depósitos, consumos, ajustes de inventario y notas de pedido.

- **Backend:** Node.js (sin framework) + PostgreSQL (única dependencia: `pg`)
- **Frontend:** HTML/CSS/JS sin dependencias, adaptable a celular
- **Despliegue:** Render (Blueprint `render.yaml` incluido)

## Roles

| Rol | Puede |
|---|---|
| **ADMIN** | Todo: usuarios, almacenes, productos y alertas, importación del maestro, recepción, transferencia, consumo, ajuste de inventario, notas de pedido, consultas |
| **RECEPTOR** | Recepción, transferencia entre depósitos, consumo, atender/rechazar notas de pedido, ver stock y movimientos |
| **ENCARGADO** | Ver stock por almacén (con filtros y exportación CSV), movimientos y notas de pedido |
| **REQUIRENTE** | Crear notas de pedido (solicitud de transferencia de un depósito a otro), ver y cancelar las propias |
| **PROVEEDOR** | Vinculado a un proveedor. Solo ve **sus** pedidos ya confirmados (lo pedido, lo recibido y lo pendiente) y sube remitos / facturas |

**Roles configurables:** en **Usuarios y roles → Roles** se elige, para cada rol, qué opciones del menú y acciones tiene habilitadas y **qué almacenes ve** (todos o una lista). Se pueden crear roles nuevos (p. ej. "Barra Galpón" que solo ve EL GALPON VINILO y registra consumos). La tabla de arriba describe la configuración inicial. ADMIN siempre tiene acceso total y PROVEEDOR solo a su portal. Un usuario solo ve el stock, los movimientos, pedidos y tareas de sus almacenes; para transferir o pedir mercadería puede elegir cualquier almacén como contraparte.

**Permiso de Compras:** el ADMIN lo puede sumar a cualquier usuario (ADMIN lo tiene siempre). Solo con este permiso se crean, confirman, cierran o anulan pedidos a proveedores.

> El consumo quedó habilitado para ADMIN y RECEPTOR. Para cambiarlo, editar el objeto `PUEDE` al principio de `server.js`.

## Funcionalidades

- **Pantalla de inicio con módulos:** no hay menú lateral. Al entrar se ven pocas áreas grandes (Ventas, Logística, Compras, Personal, Gestión, Clientes y juegos, Configuración); cada una abre sus módulos (por ejemplo Logística: stock, productos, almacenes, notas de pedido, transferencias, recepción, consumos, producción, conteo, ajustes y movimientos). Solo aparecen los módulos permitidos y un área con un único módulo lo abre directo. El buscador encuentra cualquier módulo (Enter abre el primero). La barra superior muestra Inicio › Área › Módulo. Debajo de las áreas aparece siempre el Panel con tus pendientes (tareas, avisos, calendario del personal y resumen de stock). Arriba queda una barra fina con el logo (vuelve al inicio), el módulo actual, un botón Inicio y el usuario (contraseña, notificaciones, WhatsApp, salir).
- **Panel de tareas pendientes:** aparece siempre en la pantalla de inicio; cada usuario ve lo que tiene que hacer según su rol, ordenado por urgencia: consumos de Fudo sin confirmar, ventas sin importar, mercadería de proveedores por recibir (con entregas vencidas), pedidos a proveedores sin confirmar o con faltantes, notas de pedido por atender, **productos para reponer** (bajo el stock mínimo, con sugerencia de transferir desde otro almacén o pedir a proveedor), productos por vencer y errores de sincronización con Fudo. El proveedor ve sus pedidos por entregar y los que no tienen remito.
- **Stock mínimo por almacén:** ADMIN y ENCARGADO lo cargan desde Stock por almacén (✎). Las celdas bajo mínimo se marcan en rojo y hay un filtro "Solo bajo mínimo".

- **Stock por almacén:** tabla con una columna por depósito y total, búsqueda, filtros por almacén / categoría / alerta, exportación CSV.
- **Gestión de stock por producto:** si está activada, el producto se opera en la app (recepción, transferencias, consumos, ajustes, notas de pedido, pedidos a proveedores, consumos de Fudo) y aparece en Stock, el panel y Vinilito. Si está desactivada, el producto solo figura en **Productos** (p. ej. tragos o platos de la carta). Se cambia desde la ficha, tocando la etiqueta en la lista o en forma masiva sobre los productos filtrados (por categoría). Columna opcional `gestion_stock` en el CSV del maestro.
- **Producción:** los productos con **Gestión de producción** (implica gestión de stock) tienen una **receta**: rendimiento por tanda e insumos por tanda (insumos = productos con gestión de stock). En **Operaciones → Producción** se elige producto, almacén y tandas; se ve el consumo según receta contra el stock, se puede corregir el consumo real y la cantidad obtenida, y al confirmar se descuentan los insumos y se suma lo producido en un movimiento **Producción**. Permiso `Producción` en el catálogo de roles (por defecto solo ADMIN).
- **Alertas por producto** (definidas por el ADMIN): ⏳ vencimiento próximo (con fecha opcional), ⚠ producto de cuidado, ❄ cadena de frío, y una nota libre. Se muestran en el stock, en los formularios de movimientos y en el panel.
- **Recepción:** ingreso a un almacén con referencia (remito / proveedor).
- **Transferencia:** valida stock disponible en el origen.
- **Consumo:** baja de stock por uso, venta, merma o rotura.
- **Ajuste de inventario (ADMIN):** se carga la cantidad contada y se registra la diferencia.
- **Notas de pedido:** el requirente pide productos de un depósito a otro; el receptor/admin la atiende (con entregas parciales si falta stock) y se genera la transferencia automáticamente, o la rechaza con motivo.
- **Pedidos a proveedores:** Compras arma la nota de pedido (proveedor, almacén de entrega, fecha prevista, productos) como borrador y la confirma; recién ahí el proveedor la ve. El proveedor sube el remito o la factura (PDF, foto, Excel, Word; máx. 8 MB, guardados en la base). El receptor registra lo que llegó y el sistema **valida contra lo pedido** ítem por ítem (completo / faltan N / excede N): admite entregas parciales, pide confirmación si llega más de lo pedido y genera la recepción de stock automáticamente. Estados: Borrador → Confirmada → Recepción parcial → Recibida, o Cerrada con faltante / Anulada. Se puede imprimir.
- **Movimientos:** historial completo con filtros y detalle; exportación CSV.
- Todas las operaciones son transaccionales: el stock nunca queda negativo.

## Despliegue en Render

1. Subí esta carpeta a un repositorio de GitHub (o GitLab).
2. En Render: **New → Blueprint** y elegí el repositorio. Render lee `render.yaml` y crea:
   - la base PostgreSQL `vinilo-db`
   - el servicio web `vinilo-almacen`
3. Cuando lo pida, cargá `ADMIN_PASSWORD` (la contraseña del usuario `admin`).
4. Al terminar el deploy, entrá a la URL del servicio con `admin` y esa contraseña.

Las tablas y los 3 almacenes se crean solos en el primer arranque.

**Planes:** el `render.yaml` usa `plan: free` para probar. En los planes gratuitos el servicio web se "duerme" sin uso y la base gratuita tiene vencimiento, así que para uso real conviene pasar ambos a un plan pago (cambiá `plan:` en `render.yaml` o desde el panel de Render).

### Despliegue manual (sin Blueprint)

1. Crear una base **PostgreSQL** en Render.
2. Crear un **Web Service** desde el repositorio: Build `npm install`, Start `node server.js`.
3. Variables de entorno:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | *Internal Database URL* de la base |
| `SESSION_SECRET` | una cadena larga aleatoria |
| `ADMIN_USER` | `admin` (opcional) |
| `ADMIN_PASSWORD` | contraseña inicial del admin |
| `PGSSL` | `true` solo si usás la URL externa de la base |

## Productos por tarjetas

En Productos primero se elige la sucursal y después la categoría, las dos con tarjetas. Cada tarjeta de categoría muestra cuántos productos e ingredientes tiene, algunos ejemplos, cuántos tienen gestión de stock y cuántos tienen alertas, respetando los filtros de arriba. Al tocar una se abre la lista; «← Categorías» vuelve. Si se escribe en Buscar, se busca directo en todas las categorías.

## Categorías, subcategorías e ingredientes

Productos e ingredientes son dos tipos aparte (pestañas en «Productos e ingredientes»), cada uno con su propio árbol de categorías de dos niveles: categoría y subcategoría. Desde «Categorías y subcategorías» se crean, renombran, mueven (una subcategoría puede pasar a otra categoría o volverse principal) y borran; al borrar una con productos se elige a qué categoría pasan. El producto sigue guardando el texto «Categoría / Subcategoría» (lo usan el POS, Fudo y los reportes), así que renombrar actualiza los productos y la configuración del POS. Si se renombra una categoría que viene de Fudo, lo que Fudo siga mandando con el nombre viejo se guarda con el nuevo (tabla `categoria_alias`). Los ingredientes ya no llevan el prefijo «Ingredientes / » (migración única).

## Costos

Módulo **Costos** (Logística, permiso «Costos»):

- **Ingredientes:** costo por unidad (de Fudo o cargado a mano; si se carga a mano, Fudo deja de pisarlo hasta tocar «↺ Fudo») y **merma %**. El costo real que usan las fichas es costo ÷ (1 − merma). Cada cambio queda en el historial y se ve la variación.
- **Productos:** **por ficha** (ingredientes u otros productos con su cantidad, lo que rinde y otros costos por unidad como packaging) o **costo fijo** (lo que se compra hecho). Si no tiene ficha pero sí receta de producción, se usa la receta. Se detectan los ciclos y se avisa qué insumos no tienen costo.
- **Costo %** = costo ÷ precio de venta sin IVA del local elegido, con margen y **precio sugerido** para llegar al costo objetivo. El objetivo es general (30 % por defecto) y se puede fijar por categoría o subcategoría en el gestor de categorías. Semáforo: verde hasta el objetivo, amarillo hasta 15 % arriba, rojo más arriba.

## Página web para clientes y reservas

**`/web`** es la página pública, con el estilo de Vinilo Coins (disco dorado, Lilita One y Nunito, crema, negro, rojo y dorado). También responde en `/reserva` y `/carta`. Cuando haya dominio propio puede ir en la raíz. Tiene:

- **Locales:** bajada, descripción, «abierto/cerrado ahora», dirección, teléfono, horarios de la semana (hoy resaltado) y botones de reservar, pedir online, cómo llegar, WhatsApp e Instagram.
- **Carta:** la carta del salón de cada local (la carta vigente para el canal Salón; si no hay, todo el catálogo con precio), por secciones, sin pedir.
- **Reservas:** local, personas, día (próximos días o calendario), horarios libres según el cupo (marca «últimos»), datos, ocasión y comentario. Más personas que el máximo se consulta como **evento**.
  - Al reservar se abre un **ticket** (`/reserva?t=…`) con el estado, el mensaje del local, «Agendar» (.ics), cómo llegar, WhatsApp y cancelar.
  - El navegador recuerda las reservas próximas («Mis reservas»).
  - Si el cliente tiene sesión de Vinilo Coins, se completan sus datos y la reserva queda asociada a su cuenta.
- **Vinilo Coins:** cómo funciona (coins por monto, regalo de bienvenida, promos activas), premios, niveles y, con sesión, el saldo.
- **Eventos:** formulario de consulta (fecha, personas, qué festejan).
- **Carta y horarios desplegables:** cada categoría de la carta arranca cerrada y se abre al tocarla (hay un «Abrir todo»). En las tarjetas de los locales se ve el horario de hoy y la semana completa se despliega con «Ver horarios».
- **Fotos:** en `public/fotos/`, en dos tamaños (1080 px y 640 px). Del Galpón, las del brochure de eventos (horno, pizzas, tragos, vereda, fachada, platos); del Bar, neón, burger, latas Veo Doble, lámparas y sangría. La galería «Así se vive» mezcla las dos (en el celular es un carrusel para deslizar); el neón es la portada de la tarjeta del Bar y la vereda la del Galpón. Para cambiarlas se reemplazan los archivos con el mismo nombre.

**Reservas** (Ventas; permisos «Reservas» y «Reservas: configuración»):

- **Agenda:** próximos 14 días con cantidad y pendientes. Cada día muestra reservas y personas, y cada reserva permite confirmar, rechazar (con mensaje para el cliente), llegó, no vino, cancelar, deshacer, asignar mesa, WhatsApp con mensaje armado (con el link de la reserva) y editar.
- **Carga manual:** se cargan reservas por teléfono, WhatsApp o en el local.
- **Web y reservas:** datos públicos del local, horarios por día, mostrar carta y reservas online.
  - Las reservas online pueden confirmarse solas si hay cupo, o quedar «por confirmar».
  - Se configuran días y primer/último turno, cada cuántos minutos, cuánto dura una reserva, cupo de personas a la vez, máximo por reserva, anticipación, hasta cuántos días, nota para el cliente y consultas de eventos.
- **Avisos:** cada reserva nueva o cancelada manda un aviso push a quien tiene el permiso. En el Panel aparecen «Reservas para confirmar» y «Reservas de hoy».

## Cartas

Módulo **Cartas** (Ventas, permiso de configuración del POS): cada local puede tener las cartas que quiera, por ejemplo Salón, Delivery, Mediodía o Eventos.

- **Contenido:** cada carta agrupa productos vendibles del local en **secciones** ordenables (por ejemplo Promos, Pizzas, Tragos), con **precio propio opcional** por producto. Si no se pone precio, usa el del local.
- **Canales:** se elige en qué canales se usa sola (salón, mostrador, delivery, pedido online), qué **días** y en qué **horario**. Si dos cartas valen a la vez para un canal, gana la que tiene horario. Si un canal no tiene ninguna carta vigente, se ve el catálogo completo, como antes.
- **En la venta:** el mozo o el cajero ve la carta vigente y puede cambiarla a mano desde un selector, o pasar a «Todo el catálogo». Cada ítem se cobra con el precio de la carta con la que se cargó.
- **Pedido online:** `/pedir` usa la carta del canal «Pedido online».
- **Ambas sucursales:** una carta puede ser de un local o de **ambas sucursales**. Se arma una sola vez y la usan los dos locales: cada uno muestra los productos que vende y con su propio precio, salvo los precios propios de la carta, que valen para los dos. Si un local tiene además una carta propia para el mismo canal, gana la del local. Solo quien tiene acceso a todos los locales puede crear o editar cartas de ambas sucursales.
- **Duplicar:** se puede duplicar una carta en el mismo local (la copia queda pausada), en el otro local (solo se copian los productos que se venden allá) o como carta de ambas sucursales.

## Canillas de cerveza

Módulo **Canillas** (Ventas; permisos «Canillas» para operar y «Canillas: configuración» para armar las canillas):

- **Canillas por local**, cada una con el barril conectado: cerveza, cervecería, estilo, ABV, IBU y color.
- **Barriles:** se ingresan al depósito (varios a la vez, con litros y costo) y se conectan a una canilla. Al cambiar, el que sale **se terminó** (queda en el historial) o **vuelve al depósito** a medias, y se guarda lo que ya salió.
- **Litros que quedan, calculados con las ventas del POS:** en «Canillas y productos» se elige qué productos salen de cada canilla y cuántos ml lleva cada uno (pinta 473, media 330, jarra 1000…). Cada venta no anulada descuenta del barril conectado. Lo que no pasa por el POS se carga como merma, cortesía, prueba o venta fuera del POS. Con una **medición** («quedan X litros») se corrige la diferencia.
- Muestra vasos que quedan, litros por día y en cuántos días se termina. En el Panel aparecen **barriles con 15 % o menos** y **canillas sin barril**.
- **Rendimiento** de cada barril terminado (litros vendidos ÷ litros del barril), litros perdidos y **costo real por litro vendido**.
- **Costos:** los productos vinculados a una canilla toman el costo del barril conectado (costo ÷ litros × ml), salvo que tengan ficha o costo fijo.
- **Pizarra para la TV:** `/canillas-tv?s=<id de sucursal>` muestra qué sale de cada canilla con precios de pinta, media y jarra. Se actualiza cada minuto y marca «Últimos litros».
- Hoy los litros se descuentan solo con las ventas del POS propio. Lo que se venda por Fudo se carga como «Fuera del POS» o se corrige con una medición.

## Cargar el maestro de productos

El archivo `db/productos_iniciales.csv` (exportado del sistema de ventas) se carga automáticamente al arrancar **si la tabla de productos está vacía**. El código de cada producto es el **ID** del maestro y la categoría queda como `Categoría / Subcategoría`.

El importador de la pantalla acepta tanto ese mismo formato (ID, Categoría, Subcategoría, Código, Nombre, …, Activo) como la plantilla propia:

**Productos → Importar maestro** acepta un CSV (separado por `;` o `,`) con encabezado. Descargá la plantilla desde el botón **Plantilla CSV**.

| Columna | Obligatoria | Ejemplo |
|---|---|---|
| `codigo` | Sí | `BEB001` |
| `nombre` | Sí | `Cerveza rubia lata 473ml` |
| `categoria` | No | `Bebidas` |
| `unidad` | No (por defecto `UN`) | `UN` |
| `vencimiento_proximo` | No | `SI` |
| `fecha_vencimiento` | No | `2026-12-15` o `15/12/2026` |
| `cuidado` | No | `SI` |
| `cadena_frio` | No | `SI` |
| `nota_alerta` | No | `Conservar entre 2 y 8 °C` |
| `activo` | No (por defecto `SI`) | `SI` |

Si el código ya existe, el producto se actualiza (se puede reimportar sin duplicar). También se aceptan encabezados como `descripcion`, `rubro`, `sku`.

## Stock desde texto

En **Operaciones → Stock desde texto** se pega o escribe una lista libre con productos y cantidades. Sirven formatos como "harina 25 kg", "muzza x 10", "3 kg de cebolla", "500 g azúcar", uno por renglón o separados por comas.

**Cómo propone (`src/texto_stock.js`):**
- Para cada renglón propone el **producto o ingrediente más parecido** entre los que tienen gestión de stock y son visibles en el almacén elegido.
- Entiende abreviaturas ("muzza" → Muzzarella, "albaca" → Albahaca), plurales y errores de tipeo.
- Muestra hasta 6 alternativas con su porcentaje de parecido y una etiqueta de confianza: *Seguro*, *Revisar* o *Dudoso*.
- Si dos candidatos son casi iguales (por ejemplo, el ingrediente y el producto de venta), lo marca para revisar.
- Convierte gramos y mililitros a la unidad del producto. Como el stock se lleva en enteros, redondea y avisa.

**La operación se elige:**
- **Fijar stock** (lo que se contó): ajuste.
- **Sumar** (entró mercadería): recepción.
- **Restar** (se usó o se tiró): consumo.

**Descripción en el mismo texto** (con permiso de Productos): lo que va después de `|`, `:`, `-` o `descripción:` se toma como la descripción del producto, siempre que tenga al menos tres palabras, para no confundirlo con "tomate: 8" o "Coca - cola". Por ejemplo, "margherita: tomate, muzzarella y albahaca fresca" o "fernet branca 6 | Fernet Branca 750 ml". La tabla muestra la descripción actual y la nueva (editable), con la opción *Actualizar*. Al confirmar se guarda y se publica en Fudo, en el GALPON y el BAR, igual que desde la ficha del producto. Si el renglón no trae cantidad, o el producto no tiene gestión de stock (por ejemplo, una pizza de la carta), solo se actualiza la descripción. En ese caso la búsqueda prioriza los productos de venta por sobre los ingredientes.

**Descripción propuesta:** es la del texto, es decir, la escrita después del separador. Si no hay separador, se propone el nombre tal como se escribió, pero ahí la casilla *Actualizar* viene destildada, para no pisar descripciones buenas sin querer.

**Productos que no existen:** si un renglón no coincide con ningún producto, se propone **➕ Crear nuevo** con el nombre tal como se escribió (por ejemplo, "3 kg de Queso Sardo" → "Queso Sardo", en KG). Se puede elegir **Ingrediente** o **Producto** y la unidad (UN, KG, G, LT, ML). Por defecto es ingrediente, salvo que el renglón traiga solo una descripción. La opción de crear también está en la lista de cualquier renglón. Al confirmar, primero se crean los productos y después se registra el stock. Los productos nuevos:
- tienen código `ING-…` o `PRD-…` y categoría "Ingredientes / Nuevos" o "Nuevos";
- quedan en la sucursal del almacén, con la descripción del texto;
- tienen gestión de stock si son ingredientes o si se les cargó una cantidad.

Si ya existe uno activo con el mismo nombre y tipo, se usa ese en lugar de duplicarlo. **Alta en Fudo:** los **productos** nuevos se pueden crear también en Fudo, en el GALPON, en el BAR o en los dos. Por defecto se marca el Fudo de la sucursal del almacén, o los dos si el almacén no tiene sucursal. Fudo exige **precio de venta** y **categoría** (se elige entre las categorías de cada cuenta), y el nombre puede tener hasta 45 caracteres. La descripción del texto se envía recortada a 255 caracteres, que es el máximo de Fudo. El producto queda vinculado (`fudo_id` / `fudo_bar_id`), así que la sincronización no lo duplica. Si Fudo rechaza el alta, el producto queda en la app y se muestra el motivo. **Los ingredientes no se pueden crear en Fudo**, porque su API no tiene alta de ingredientes, así que esos se crean solo en la app. Crear productos requiere el permiso de Productos.

La tabla muestra el stock actual y cómo queda. Se puede cambiar el producto de cada renglón (o buscar otro), corregir la cantidad o destildarlo. Nada se guarda hasta confirmar. Al confirmar se registra un movimiento normal (aparece en Movimientos). Permisos: los mismos de ajuste, recepción y consumo.

## Integración con Fudo (proveedores, productos e ingredientes)

La app trae los proveedores desde Fudo y mantiene sus cambios: crea los nuevos, actualiza nombre, email, teléfono, dirección, CUIT, comentario y estado, y deja **inactivos** los que se borran en Fudo. El campo *Contacto* es solo de esta app. La relación es por el **Id de Fudo** (los proveedores importados desde la planilla de Fudo ya quedan vinculados).

**Productos:** se traen nombre, categoría (`Categoría / Subcategoría`, igual que el maestro) y estado; los nuevos se crean con código = ID de Fudo y los borrados quedan inactivos. **Stock, unidad y alertas no se tocan**: se manejan solo en esta app. Los 199 productos del maestro inicial quedan vinculados por su ID.

**Descripción de productos:** se edita en la ficha del producto (Productos → Editar) y, al guardar, se publica en Fudo en las cuentas donde el producto está vinculado: **GALPON** (`fudo_id`), **BAR** (`fudo_bar_id`) o las dos. Si Fudo la rechaza (por permisos, por ejemplo), queda marcada **"⚠ Descripción sin publicar"** con el motivo. Se reintenta en cada sincronización o con *Reintentar ahora*, y mientras tanto la sincronización no la pisa con la de Fudo. Al sincronizar, las descripciones cargadas en Fudo se traen a la app. El usuario de Fudo de cada apiKey necesita permiso para **editar** productos.

**Ingredientes (insumos):** se traen de Fudo (`/ingredients`) de las dos cuentas, el GALPON y el BAR. Quedan en el maestro de **Productos** con la etiqueta 🥫 *Ingrediente* y la categoría `Ingredientes / <categoría de Fudo>`. Se trae el nombre, la unidad (KG, G, LT, ML, UN…) y el costo. Los códigos son `I<id>` para los del Galpón y `BI<id>` para los del Bar. Cada ingrediente queda en la sucursal de su cuenta, y si el mismo ingrediente está en las dos cuentas, se une por nombre. Para los ingredientes de las dos cuentas, el Galpón manda en nombre, categoría y costo; el Bar solo completa los que no están en el Galpón. Los que se borran en Fudo quedan inactivos. **El stock y las alertas no se tocan.** En Productos se pueden filtrar con **Tipo → Ingredientes**. El usuario de Fudo de cada apiKey necesita permiso para ver ingredientes.

Se sincroniza al arrancar, cada `FUDO_SYNC_MINUTES` minutos (30 por defecto; con el plan gratuito de Render solo mientras el servicio está despierto) y con los botones **Sincronizar con Fudo** en Proveedores y en Productos.

| Variable | Valor |
|---|---|
| `FUDO_API_KEY` | apiKey de Fudo (Administración → Usuarios → "Establecer API Secret", o pedirla a soporte@fu.do) |
| `FUDO_API_SECRET` | apiSecret correspondiente |
| `FUDO_SYNC_MINUTES` | opcional, minutos entre sincronizaciones (0 = solo manual) |

La API de Fudo requiere plan Pro o superior y el usuario de la apiKey debe tener permiso para ver proveedores y productos (si no, Fudo responde 403).

## Consumos desde las ventas de Fudo

En **Operaciones → Consumos desde Fudo** (ADMIN y RECEPTOR) se elige un período (desde / hasta, con atajos como "jornada de ayer 06:00 a 06:00") y la app trae de Fudo los ítems vendidos, descarta los cancelados y suma las unidades por producto.

- Se muestra el **último período importado** y el nuevo empieza ahí; si un período se superpone con otra importación (no anulada) se rechaza.
- La importación queda en **borrador**: se elige el **almacén** donde se consumió, se ve el stock disponible, se pueden corregir cantidades, excluir productos o categorías enteras (p. ej. platos que no llevan stock) y guardar.
- Al **confirmar** se registra un movimiento **Consumo** en ese almacén. Si falta stock, se puede optar por consumir solo lo disponible (la diferencia queda anotada).
- Los productos vendidos que no están en la app aparecen como "No está en la app" y no se consumen; antes de importar se sincronizan los productos.
- Un borrador se puede **anular** y el período queda libre para importarlo de nuevo.

## Personal: solicitudes de empleados

- Rol **Empleado** (de sistema): solo ve **Personal → Mis solicitudes**. Pide **adelantos de sueldo** (monto y motivo), **vacaciones** y **licencias** (examen, enfermedad, matrimonio, nacimiento, fallecimiento de familiar, mudanza, trámite, otro) con fechas; se calculan los días corridos. Puede adjuntar certificados (PDF o foto, 8 MB), cancelar mientras está pendiente y ve un resumen anual (vacaciones y licencias aprobadas, adelantos del mes).
- Permiso **Solicitudes del personal** (ADMIN por defecto, asignable a cualquier rol): lista con filtros, ausencias aprobadas de los próximos 60 días, aviso de superposición con otras ausencias, aprobación (en adelantos se puede aprobar un monto menor) o rechazo con motivo, y exportación CSV. Nadie resuelve su propia solicitud.
- Panel: quien aprueba ve las pendientes; el empleado, las respuestas recientes.

## Reloj de asistencia (CrossChex Cloud)

La app trae las fichadas del reloj Anviz desde **CrossChex Cloud** y calcula las horas trabajadas.

- **Personal → Horas del personal** (permiso `Horas del personal`, ADMIN por defecto): horas por empleado en el período (atajos: semana, quincena, mes, mes anterior), días trabajados, promedio, jornadas incompletas (fichada sin par) y detalle por día con entradas/salidas; exportación CSV.
- **Turnos nocturnos:** lo fichado antes de las 6:00 cuenta para la jornada del día anterior (configurable con `CROSSCHEX_CORTE_HORA`). Las fichadas del mismo empleado a menos de 2 minutos se toman como una sola.
- **Vínculo con usuarios:** en cada usuario se carga su **N° en el reloj** (workno). Con eso el empleado ve su propia pantalla **Personal → Mis horas** (permiso `misHoras`, incluido en el rol Empleado): horas por mes o quincena, días trabajados, promedio, detalle de fichadas por jornada y aviso de fichadas incompletas; también un resumen del mes en su panel, y el panel avisa qué números del reloj no tienen usuario.
- **Sincronización:** al arrancar, cada `CROSSCHEX_SYNC_MINUTES` (60 por defecto) y con el botón *Sincronizar*; la primera vez trae 31 días. No duplica fichadas.

| Variable | Valor |
|---|---|
| `CROSSCHEX_API_KEY` / `CROSSCHEX_API_SECRET` | credenciales de la API de CrossChex Cloud (requiere modo desarrollador habilitado por Anviz) |
| `CROSSCHEX_API_URL` | opcional; por defecto `https://api.us.crosschexcloud.com/` (región US). Para Asia: `https://api.ap.crosschexcloud.com/` |
| `CROSSCHEX_SYNC_MINUTES` | opcional, minutos entre sincronizaciones (0 = solo manual) |
| `CROSSCHEX_CORTE_HORA` | opcional, hora de corte de la jornada (por defecto 6) |

## Vinilito, el asistente

Botón flotante abajo a la derecha (no aparece para proveedores). Responde con los datos de la app y **respeta los permisos y almacenes** del usuario. Es de solo lectura: no registra nada, pero lleva a la pantalla correspondiente.

Ejemplos: "¿Cuántas Coca-Cola tengo en el Galpón?", "¿Qué tengo que reponer?", "¿Qué tareas tengo pendientes?", "¿Qué vence pronto?", "¿Qué pedidos a proveedores faltan recibir?", "¿Cuánto Fernet se consumió esta semana?".

- **Sin configuración:** entiende esas consultas con un motor de reglas en español.
- **Con IA (opcional):** cargando `ANTHROPIC_API_KEY` en Render usa Claude con herramientas de consulta (stock, reposición, tareas, vencimientos, pedidos, notas de pedido y movimientos) y entiende preguntas libres. Modelo configurable con `VINILITO_MODEL` (por defecto `claude-haiku-5-5`). Límite de 30 consultas cada 10 minutos por usuario; si la API falla, responde con el motor de reglas.

## Ejecutar localmente

```bash
npm install
DATABASE_URL=postgresql://usuario:clave@localhost:5432/vinilo \
SESSION_SECRET=algo-largo ADMIN_PASSWORD=admin123 node server.js
# http://localhost:3000
```

## Estructura

```
server.js          API + servidor de archivos estáticos
src/db.js          conexión, migración automática y usuario admin inicial
src/auth.js        contraseñas (scrypt) y tokens de sesión firmados
db/schema.sql      tablas: usuarios, almacenes, productos, stock, movimientos, pedidos, proveedores, órdenes de compra
src/compras.js     pedidos a proveedores, archivos y recepción validada
public/            interfaz web (index.html, app.js, styles.css)
render.yaml        Blueprint de Render
```

## Sucursales y programación del personal

- **Parametrización → Sucursales** (permiso `sucursales`): alta y edición de sucursales (se cargan VINILO BAR y VINILO GALPON) y qué empleados trabajan en cada una. Un empleado puede estar en una o varias; también se asigna desde **Usuarios**.
- **Personal → Programación** (permiso `programacion`): grilla semanal por empleado con los días y horarios a trabajar en cada sucursal. Filtro por sucursal, alta/edición de un día tocando la celda, **Programar varios días** (rango de fechas + días de la semana + horario, para varios empleados a la vez, o quitar días) y **Copiar semana anterior**. Un día sin programar es franco; los turnos que cruzan la medianoche se cargan en el día en que empiezan.
- El empleado ve sus próximos días de trabajo en su **Panel** y en **Mis horas**.
- Ambos permisos se habilitan por rol en Usuarios → Roles.
- **Eventos** (en Programación, botón *Nuevo evento* o el + de la fila 🎉 Eventos): nombre, sucursal, fecha, horario del evento, horario del personal (si entra antes o sale después) y descripción. El personal elegido queda programado ese día en esa sucursal, vinculado al evento; editar o eliminar el evento actualiza su personal. *Copiar semana anterior* no copia eventos. El empleado ve "Evento: …" en sus próximos días.
- **Vacaciones y licencias en la programación**: las solicitudes aprobadas se ven en la grilla (celda verde rayada, sin poder programar ese día) y las pendientes con borde punteado. Al aprobar una licencia se quitan de la programación los días que abarca. *Programar varios días* y *Copiar semana* saltean los días de licencia aprobada, y un evento no acepta a quien está de licencia. El panel (hoy/mañana) muestra quién está de licencia y el empleado ve sus días de licencia junto a sus próximos turnos.

## Pronóstico en el panel

Todos los usuarios ven en su panel el pronóstico de la noche (18 a 3 h) de Junín (Bs. As.): temperatura, lluvia, viento y avisos (lluvia probable, tormenta, ráfagas, frío o calor), hora por hora. Fuente: Open-Meteo, sin clave; se actualiza cada 30 minutos. Entre las 0 y las 6 h muestra la noche en curso. La ubicación se puede cambiar con `CLIMA_LAT`, `CLIMA_LON` y `CLIMA_CIUDAD`.

## Avisos por WhatsApp (WhatsApp Cloud API de Meta)

Avisos automáticos:
- **Nueva solicitud del personal** → a quienes pueden aprobarlas (Administrador y roles con *Solicitudes del personal*).
- **Solicitud aprobada o rechazada** → al empleado, con el comentario.
- **Pedido a proveedor confirmado** → al teléfono del proveedor y a los usuarios de su portal.

Configuración:
1. En Meta for Developers creá una app de tipo *Business* con el producto **WhatsApp**, y registrá un número propio (que no esté en WhatsApp común).
2. Generá un **token permanente** (usuario del sistema con permiso `whatsapp_business_messaging`) y copiá el **Phone number ID**.
3. En Render → Environment cargá `WHATSAPP_TOKEN` y `WHATSAPP_PHONE_ID` (opcionales: `WHATSAPP_LANG`, por defecto `es_AR`; `APP_URL`).
4. En WhatsApp Manager creá las plantillas `vinilo_solicitud_nueva`, `vinilo_solicitud_resuelta` y `vinilo_pedido_proveedor` (categoría **Utilidad**, idioma **Español (ARG)**), con el texto que muestra **Usuarios → WhatsApp**.
5. Cargá los celulares: en **Usuarios → Editar** (o cada uno desde **📱 WhatsApp** en su menú) y el teléfono de cada proveedor. Formato: código de área + número, sin 0 ni 15.

En **Usuarios → WhatsApp** se ve el estado de la conexión, se manda un mensaje de prueba y está el registro de cada aviso (enviado, con error o no enviado) con opción de reintentar.

## Conteo de inventario desde el celular

**Operaciones → Conteo de inventario** (permiso `contar`; aplicar requiere `ajustar`). Se crea un conteo por almacén (todos los productos con gestión de stock o una categoría), por defecto **ciego** (quien cuenta no ve el stock del sistema). Varias personas cuentan a la vez desde el celular: botones − / +, cantidad directa o “＋ sumar” lo encontrado en otro lugar; cada producto se guarda al instante y la pantalla se actualiza sola. Búsqueda por nombre o código, lector de código de barras (cámara en Android/Chrome o lector Bluetooth/USB) y asociación de códigos nuevos a productos. Quien puede ajustar revisa diferencias (sistema vs contado), decide qué hacer con lo no contado (dejar o poner en 0) y aplica: el stock pasa a ser lo contado y queda un movimiento de **Ajuste** con referencia al conteo. Un conteo en curso por almacén; aparece como tarea en el panel.

## Notificaciones push al celular

Web Push estándar, sin servicios externos ni costo (claves VAPID generadas solas y guardadas en la base; opcional `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).
- Cada usuario las activa desde el banner **🔔 Activar** del panel o desde **🔔 Avisos** en su menú. En iPhone (iOS 16.4+) primero hay que **agregar la app a la pantalla de inicio** y abrirla desde ese ícono.
- **Parametrización → Notificaciones push** (permiso `notificaciones`): notificaciones programadas por **roles**, **días de la semana** y **hora** (Argentina), con la pantalla que abren al tocarlas; enviar ahora, pausar, historial de envíos y cuántos usuarios de cada rol las tienen activadas.
- El programador revisa cada 30 s; si el servidor estaba en reposo, envía las de los últimos 20 minutos. En el plan gratuito de Render el servicio se duerme sin tráfico: para que salgan de madrugada conviene un plan pago o un “ping” externo periódico.

## Checklist de apertura y cierre

**Operaciones → Checklist apertura / cierre** (permiso `checklist`, incluido en Empleado y Encargado). Plantillas Apertura y Cierre cargadas por defecto (por secciones: salón, barra, cocina, caja), con tareas para tildar, valores (temperaturas en °C, efectivo en $) y notas. Un checklist por sucursal y jornada (antes de las 6 h cuenta para el día anterior) que varios completan a la vez desde el celular; se finaliza cuando están todas las obligatorias. Panel: checklists pendientes (urgentes después de la hora límite). Con `checklistConfig`: **Historial** (con valores registrados y checklists faltantes) y **Plantillas** (tareas, secciones, tipo de dato, obligatoria, orden, sucursal y hora límite).

## Tablero en vivo (Fudo)
Menú **General → Tablero en vivo** (permiso `tablero`, solo ADMIN por defecto; se puede dar a otros roles en Roles y permisos).
Lee de Fudo las mesas (`/tables` con ventas activas y salas), las ventas de la jornada (`/sales`, desde las 6 h) y los ítems (`/items`), con caché de 30 s; la pantalla se actualiza sola cada 60 s.
Muestra: mesas ocupadas, comensales ahora y pico, ventas de la jornada (cobrado + en mesas) comparadas con el mismo día de la semana pasada a la misma hora, ticket promedio, gasto por comensal, permanencia promedio, gráficos de comensales y mesas ocupadas cada 15 min (hoy vs. semana pasada), ventas por hora, lo más vendido, mix salón/para llevar/delivery y la lista de mesas abiertas hace más de 1 h 30 (las de más de 2 h 30 resaltadas). Botón **Modo TV** para dejarlo en una pantalla del bar.

### Tablero de dos sucursales
La cuenta principal de Fudo (`FUDO_API_KEY`/`FUDO_API_SECRET`) es **VINILO GALPON** y es la que sincroniza productos, proveedores y consumos.
Para sumar **VINILO BAR** al tablero, cargar en Render `FUDO_BAR_API_KEY` y `FUDO_BAR_API_SECRET` (apiKey/apiSecret de un usuario de Fudo de esa sucursal). Aparecen pestañas para elegir la sucursal (se recuerda la última). Esa cuenta se usa **solo para el tablero**; no sincroniza nada.
Nombres opcionales: `FUDO_NOMBRE` (default VINILO GALPON) y `FUDO_BAR_NOMBRE` (default VINILO BAR).

## Ver como otro usuario (ADMIN)
En **Usuarios**, el botón **👁 Ver como** abre la aplicación tal como la ve ese usuario (menú, permisos, almacenes, sus datos).
Es **solo lectura**: el servidor rechaza cualquier alta, cambio o borrado mientras dure. El token dura 2 h y se invalida si el administrador deja de ser ADMIN o se desactiva.
Una barra arriba indica a quién se está viendo y tiene el botón **Volver a mi usuario**. Cada uso queda en **Usuarios → Accesos** como evento "Ver como".

## Juegos → Bolsa de tragos
Pantalla tipo bolsa de valores con los tragos (productos de Fudo cuya categoría es **Tragos**). Permiso `juegos` (solo ADMIN por defecto).
Cada 5 minutos el precio de cada trago se mueve según lo vendido en Fudo: sube cuando se pide (+4,5 % por 1 unidad, rinde menos cada unidad extra), baja de a poco si no sale, y siempre tiende a volver al precio de carta (límites 70 %–160 %). El mercado abre a las 18 h o con el primer trago vendido.
Muestra la cinta con cotizaciones, el **Índice VINILO** (base 1000), lo que más sube y baja en 30 minutos, una tarjeta por trago con precio, variación, gráfico, volumen y máx/mín del día, y los tragos sin operar. Modo TV y pestañas por sucursal (usa las mismas cuentas de Fudo del tablero).
El ADMIN elige qué tragos se muestran con el botón **⚙️ Tragos**. Es un juego de pantalla: **los precios de Fudo no se modifican**.

### Bolsa: pizzas, crash y animaciones
- **Mercados**: selector 🍸 Tragos / 🍕 Pizzas (categorías de Fudo que contienen "Tragos" o "Pizza"). Cada mercado tiene su propia lista de productos ocultos (⚙️ Productos).
- **CRASH** (permiso `juegosCrash`): baja todos los precios de la sucursal un 20–50 % durante 5–30 minutos, con animación y cuenta regresiva en pantalla. Se puede terminar antes; los precios se recuperan de a poco en 10 minutos. Queda guardado en `app_config` (`bolsa_crash_<cuenta>`).
- **Animaciones**: cada venta nueva de una pizza o un trago dispara una animación al azar (pizza que cruza, sube, rebota o llueve; dos copas que brindan en el centro, desde los costados, en un lugar al azar o de a dos), con el nombre del producto. La pantalla consulta Fudo cada 20 s.
- Logo del juego: `public/vinilo-club-blanco.png` (y la versión roja `vinilo-club.png`).
- **Modo demo** (botón 🎬 Demo o `#/bolsa?demo=1`): ventas inventadas en vivo sobre los productos y precios reales de Fudo, para mostrar cómo funciona sin esperar a la noche. Tiene su propio crash (no afecta la bolsa real).

## Avisos en el panel
Menú **General → Avisos en el panel** (permiso `avisos`, ADMIN por defecto). El aviso aparece arriba de todo en el Panel de los usuarios elegidos (todos, ciertos roles y/o sucursales) hasta que cada uno toca **Entendido**; los leídos quedan en "Ver avisos leídos".
Tipos: 📢 Aviso, ⚠️ Importante, 🚨 Urgente (va primero y titila). Vencimiento opcional (1 día, 3 días, 1 semana, 1 mes, fecha o sin vencimiento). Opción de mandarlo también como notificación push al celular.
El administrador ve cuántos lo leyeron y quiénes sí/no, puede editarlo (y volver a mostrarlo a todos), pausarlo o borrarlo. Tablas `avisos` y `avisos_leidos`.

## Juegos → Pizzaiolo de la Noche (juego por QR para comensales)
- Los comensales escanean **un único QR** que se muestra en la pantalla del bar (o impreso) → `/jugar?s=<sucursal>` (página pública `public/juego.html`, sin usuario). Ponen su nombre y juegan 3 rondas: **Al punto** (sacar la pizza del horno), **Armá la Margherita** (tocar ingredientes correctos) y **Trivia del bar** (4 preguntas al azar).
- El puntaje lo calcula el servidor (`src/juego.js`): la trivia se corrige en el servidor (el celular nunca recibe la respuesta), hay topes por ronda, duración mínima de 30 s, token de un solo uso y límite de partidas por IP.
- En VINILO APP: **Juegos → Pizzaiolo (juego QR)** (permiso `juegos`): ranking de la jornada en vivo con el QR del local, jugadores activos, último puntaje y premio; Modo TV; pestañas por sucursal; **🖨️ Imprimir QR** genera un cartel A4 con el QR del local; **⚙️ Configurar** (ADMIN): activar/pausar, premio y preguntas de la trivia; el ADMIN puede borrar partidas (nombres inapropiados).
- **🔄 Reiniciar** y **🏆 Mostrar ganador** (permiso `juegosControl`, ADMIN por defecto): reiniciar archiva las partidas terminadas de la jornada (estado `REINICIADA`, no se borran) y el ranking vuelve a cero; mostrar ganador abre a pantalla completa el podio del 3.º al 1.º con confeti, corona y el premio (se cierra con Esc o Cerrar).
- Los QR se generan en el servidor sin dependencias (`src/qr.js`, verificado con lectores reales). Si la app está detrás de otro dominio, se puede fijar `PUBLIC_URL`.
- Tabla `juego_partidas`; configuración en `app_config` (`juego_config`).

## Juegos → Pong Pizza (cancha en la pantalla, control en el celular)
- **Juegos → Pong Pizza** (permiso `juegos`) abre la cancha con un QR. Dos personas lo escanean (`/pong?sala=CODIGO`, página `public/pong.html`), ponen su nombre y su celular se vuelve el control: arrastran el dedo para mover la pala de pizzero (roja a la izquierda, verde a la derecha). La pelota es una pizza.
- Cuenta regresiva al estar los dos, puntos con cartel, vibración en el celular al pegarle y al recibir un punto, partido a 3, 5, 7 o 10 puntos, festejo del ganador y revancha (los dos tocan 🔁 en el celular o el botón de la pantalla). **Liberar cancha** / **Que jueguen otros** desconecta a los jugadores para que entren otros. Si alguien se desconecta, el partido queda en pausa y al volver recupera su pala.
- Tiempo real por WebSocket propio sin dependencias (`src/ws.js`); salas en memoria (`src/pong.js`). La física corre en la pantalla; el servidor solo reenvía los movimientos (~25 por segundo por jugador). Teclado para probar sin celulares: W/S y ↑/↓.

## Presupuestos de eventos
**Ventas (POS) → Presupuestos de eventos** (permiso `presupuestos`). Menú por persona en secciones (Recepción, Entrada, Principal, Bebidas, Postre…). Cada línea es un **producto** del maestro, una **elección** entre varios productos ("Trago a elección: Aperol / Garibaldi / …", precio promedio o el más alto) o un **texto** (con precio por persona o costo fijo del evento, opcional). La cantidad es por persona ("1 cada dos comensales" se escribe solo). El precio sale de los precios de venta de la sucursal elegida (si un producto no tiene, se usa el de la otra), con ajuste % (margen o descuento), redondeo y opción de fijarlo a mano. Se guarda solo y tiene vista previa en vivo. El cliente recibe un link (`/presupuesto?t=…`) con el logo, el menú, el **precio final por persona** (y el total si se quiere) y la nota al pie; lo puede imprimir o guardar en PDF. Estados: borrador, enviado, aceptado, rechazado. Duplicar para reutilizar. La cantidad de un producto o elección puede ser **por persona** (1, 1 cada dos, 2…) o **fija para todo el evento** (ej.: 1 torta, 10 pizzas): en ese caso el costo se reparte entre las personas y el cliente ve "Pizza muzzarella (10 en total)".

## Reseteo de datos
**Parametrización → Reseteo de datos** (solo el administrador). Transacciones (ventas del POS y caja, movimientos y stock, compras, presupuestos, registros del personal, Vinilo Coins, historial) y maestros (productos, proveedores, clientes del POS, clientes de Coins, mesas y plano). Las dependencias se marcan solas. Muestra cuántos registros se borran, obliga a descargar una copia de respaldo (JSON), pide la contraseña y escribir BORRAR, y hace todo en una sola transacción. Nunca toca usuarios, roles, sucursales, almacenes, configuración ni los comprobantes fiscales de ARCA (`src/reseteo.js`).

## Estilo
`public/calma.css` es una capa que se carga después de `styles.css` y le da a toda la app un estilo minimalista y tranquilo (más aire, bordes y sombras suaves, tipografía más liviana, movimientos lentos y `prefers-reduced-motion`) sin cambiar la paleta del logo. Para volver al estilo anterior alcanza con sacar ese `<link>` de `index.html`.

## Ventas (POS propio de los dos locales)
El sistema reemplaza a Fudo como punto de venta. **Transición**: se usan los dos en paralelo unas semanas; los precios se siguen trayendo de Fudo en cada sincronización y el stock lo sigue descontando *Consumos desde Fudo* hasta que se active "Descontar stock al cobrar" en Configuración del POS.

- **Salón** (`posVender`): plano de mesas por sector (libre / ocupada / pidió la cuenta, total, minutos, mozo, 🔔 listo en cocina, ⏳ sin enviar). El plano se arma con *✏️ Editar plano* (arrastrar mesas, forma, lugares). En el celular las mesas se ven como grilla.
- **Toma de pedido** (mozo en el celular o cajero): carta por categorías con buscador, notas para cocina, cantidades, *Enviar a cocina/barra* (cada envío es una comanda numerada), precuenta, pasar de mesa, cambiar mozo, comensales, cortesías, ítem libre, descuento y anulación (lo ya enviado necesita `posAnular` y motivo, y sale "ANULADO" en la comanda).
- **Mostrador** y **Delivery** (tablero Pendiente → En cocina → En camino → Entregado, con repartidor, costo de envío y aviso por WhatsApp).
- **Cocina / Barra** (`posCocina`): pantalla de comandas con reloj por color (verde < 10 min, amarillo < 20, rojo), sonido al entrar una comanda, marcar ítem o comanda lista, deshacer y pantalla completa. Cada categoría (o producto) va a cocina, barra o ninguna.
- **Cobro** (`posCobrar`, con caja abierta): pagos combinados, vuelto, propina, descuento, cliente, cuenta corriente con límite y **factura electrónica ARCA** (A/B/C según condición del emisor y del cliente, IVA por alícuota, CAE y QR fiscal en el ticket). Si ARCA falla, la venta queda cobrada y se reintenta la factura. Anular una venta facturada hace la **nota de crédito**.
- **Caja** (`posCaja`): apertura con fondo, ingresos / egresos / retiros, resumen por medio de pago, arqueo al cierre con diferencia e impresión del cierre.
- **Cuentas corrientes** (`posCuentas`): clientes (CUIT/DNI, condición de IVA), límite, saldo, movimientos, pagos (entran en la caja abierta), ajustes y resumen imprimible.
- **Ventas y reportes** (`posReportes`): historial con filtros (día comercial de 6 a 6), detalle, reimpresión, reportes por medio de pago, tipo, mozo, hora, productos y comprobantes; exportación CSV (incluye libro de comprobantes).
- **Todo por sucursal**: precios, IVA, estación y visibilidad de cada producto (`producto_pos`), categorías de la carta (`pos_categorias_suc`), medios de pago habilitados (`pos_medios_suc`), mesas y salones, cajas, impresoras, ARCA y pedido online. En Configuración del POS se elige la sucursal arriba y hay un botón para copiar la configuración de la carta y los medios de pago de un local al otro.
- **Configuración del POS** (`posConfig`): cajas, factura al cobrar, propina sugerida, pie del ticket, descuento de stock, datos fiscales y prueba de conexión con ARCA, precios / IVA / estación por producto, categorías (estación, orden, color), medios de pago e impresoras.
- Roles nuevos: **Mozo**, **Cajero** y **Cocina / Barra** (editables en Usuarios y roles).

**Pedido online de clientes** (`/pedir?l=SUCURSAL`, `public/pedir.html`): carta con descripciones y precios del POS, carrito, delivery (con envío y pedido mínimo), retiro en el local o **desde la mesa** escaneando el QR de cada mesa (`/pedir?l=1&m=MESA`). Pago al recibir (efectivo con "paga con", tarjeta, transferencia con alias, QR). El local lo ve en **Pedidos online** (suena, aviso push y chip en el Salón), lo acepta con demora estimada (se crea la venta y va a cocina/barra) o lo rechaza con motivo; el cliente sigue el estado en vivo (confirmado → preparando → listo / en camino → entregado). Se configura en Configuración del POS → Pedido online (activar, opciones, envío, mínimo, alias, mensaje, aceptar solos los pedidos de mesa, imprimir QR de todas las mesas) y se pausa con "Tomando pedidos". Límite de 6 pedidos cada 15 min por IP. **Pedido a los dos locales a la vez**: en `/pedir` el cliente cambia de local con las pestañas y arma un solo carrito; al confirmar se crea un pedido por local (unidos por `grupo`), cada local lo recibe en su bandeja con el aviso "🔗 combinado" y lo acepta, prepara, envía y cobra por separado; el cliente sigue los dos en la misma pantalla.

**Factura electrónica ARCA**: en Render → Environment cargar `ARCA_CERT` y `ARCA_KEY` (PEM o base64; por CUIT: `ARCA_CERT_<CUIT>` / `ARCA_KEY_<CUIT>`). CUIT, punto de venta (tipo web services), condición de IVA y homologación / producción se configuran por sucursal. Usa WSAA + WSFEv1 (`src/arca.js`, firma con `openssl cms`).

**Comanderas**: impresoras térmicas en red (ESC/POS, puerto 9100). En una PC del local se ejecuta `node pos-puente.js https://LA-APP CODIGO` (se descarga desde Configuración del POS → Impresoras, donde también se genera el código). Sin comandera, las comandas se ven igual en la pantalla de Cocina / Barra; los tickets también se imprimen desde el navegador (80 mm).

## Juegos → Gran Premio Delivery (carreras tipo Mario Kart, estilo F1)
- **Juegos → Gran Premio Delivery** (permiso `juegos`; largar/terminar con `juegosControl`). La pantalla grande es como una transmisión de F1: la cámara **● EN VIVO** ocupa casi todo, sigue a un piloto al azar (cambia sola ante pasadas, bolas de muzza, choques o cada 8 s) y muestra cada jugada en un cartel grande. Encima, a la izquierda, va la **torre de tiempos** (puesto, diferencia, vuelta, poderes y cervezas). Al costado quedan el **plano de la pista** con los autos, el tiempo, los premios especiales y el feed de jugadas.
- Cada uno juega en su celular escaneando el QR (`/karts?sala=CODIGO`, `public/karts.html`): vista 3D de su autito de delivery, acelera solo; ◀ ▶ (o inclinando el celular), FRENO y PODER. Semáforo de largada F1, minimapa, km/h, puesto y vuelta.
- **4 pistas** (`public/kart-pistas.js`): Circuito del Galpón (fácil), Autódromo Vinilo (media), Gran Premio de Junín (difícil) y **Autódromo de Junín** (Eusebio Marcilla, trazado 2011 aproximado: recta principal, chicana, curvón, horquilla y chicana final, sentido horario).
- **Escenarios:** carteles con estructura de reticulado, reflectores y diseños de la casa (Vinilo Bar con el gato y neón, El Galpón con la G, Vinilo Coins, Pizza al toque, Birra tirada, Muzza Racing), vallas de publicidad en las rectas, puentes de publicidad sobre la pista, canteros de grava afuera de las curvas cerradas, torres de luz, puestos de banderilleros, público con banderas, carpa y food truck de pizza, y la pampa a lo lejos (silos, molinos, tanque de agua de Junín y vacas).
- **Parada en boxes obligatoria** (se puede apagar con 🔧 Boxes obligatorio): una vez por carrera cada auto entra a la calle de boxes, a la izquierda antes de la meta (cartel azul ⬅ BOXES). Ahí hay límite de 96 km/h, el auto para solo en la línea amarilla y le cambian las gomas en 3 s. El servidor valida la parada; quien cruza la meta final sin haber parado tiene que dar otra vuelta. En el celular se ve 🔧 pendiente / ✓ y en la torre de la TV un 🔧 al lado de los que ya pararon.
- **Autos para elegir** en el celular antes de entrar (`KP.MODELOS`, dibujos en `public/kart-motor.js`): F1 Delivery, F1 Flecha, F1 Clásico 75, Colapinto 43 (azul y rosa con franja celeste y blanca), Horno Rodante, Torino 380 y Fiat 600. Se recuerda la última elección; los demás jugadores y la cámara EN VIVO de la TV ven el auto de cada uno. Configurable: vueltas (1–6), cantidad de 🍺 en pista (0–10), texto del premio y premio también al ganador.
- **Poderes** de las cajas "?" (sorteados según el puesto, los de atrás reciben mejores): 🔥 turbo, 🫒 mancha de aceite, 🧀 bola de muzza teledirigida al de adelante, 🛡️ escudo.
- **Manejo**: dirección suave; **derrape** (mantener FRENO doblando a buena velocidad, chispas azules y después naranjas) que al soltar da un **mini-turbo**; **rebufo** pegado atrás de otro auto (+9 %); ayuda leve a los de atrás (hasta +6 %); el pasto frena, levanta polvo y hace vibrar el celular; el paredón rebota.
- **Premios especiales** (se activan en la configuración, dan el mismo premio): **⚡ Max Speed** a la vuelta más rápida y **🌾 Fuera de Pista** al que estuvo más tiempo afuera (lo mide el servidor). En vivo: tarjetas en la pantalla que se encienden con cada récord o salida al pasto, ⚡ violeta en la torre, anillo en el plano y la cámara EN VIVO salta al récord. En el celular se ve la última y la mejor vuelta. La tabla final muestra la mejor vuelta y el tiempo fuera de pista de cada uno.
- El servidor (`src/karts.js`, WebSocket `/ws/karts`) valida posiciones, cuenta vueltas, arma el ranking y la tabla final con tiempos y premios.

### Inicio de los juegos (Pizzaiolo y Pong)
- Los juegos arrancan **cerrados**: la pantalla de entrada es minimalista, con los logos de Vinilo Bar y El Galpón arriba, el emblema del juego (un disco de vinilo con el nombre alrededor y un ícono en la etiqueta: gorro de chef, palas cruzadas, laberinto, bandera a cuadros o paletas), el nombre, una línea de cómo se juega y el QR para anotarse.
- **▶ Iniciar juego** (permiso `juegosControl`) muestra en la pantalla y en los celulares un conteo de **10 a 0** sincronizado (hora del servidor). En el Pizzaiolo, los que ya se anotaron arrancan solos al llegar a cero; en el Pong, al terminar el conteo empieza el partido (con su 3‑2‑1) cuando están los dos jugadores.
- **⏹ Terminar juego** vuelve a la escena de espera. Estado del Pizzaiolo por sucursal en `app_config` (`juego_estado_<id>`).
- Pong más rápido: el celular manda cada movimiento en el próximo cuadro (~60/s) y la pantalla sigue a la pala casi sin suavizado.

### Conteos: abrir, cerrar y omitir
- Con `contar` cualquiera abre conteos y cuenta en cualquier conteo en curso de sus almacenes, aunque lo haya abierto otro.
- Permiso **`cerrarConteo`** ("Cerrar conteos"): aplicar o anular cualquier conteo aunque lo haya abierto otro usuario. Se otorgó una vez a los roles que tenían `ajustar` (que también puede cerrar). Quien abrió un conteo siempre puede anular el suyo.
- Al cerrar, los productos sin contar se pueden **omitir** (su stock queda como está; opción por defecto) o poner en 0.

### Eliminar conteos e importaciones de Fudo (solo ADMIN)
- 🗑 en el historial de **Conteo de inventario** (y en el detalle de cada conteo) y en **Consumos desde Fudo**.
- En curso, borrador o anulado: se borra directamente. Si ya **cambió el stock** (conteo aplicado o importación confirmada), se elige: **revertir el stock** (deshace el movimiento y lo borra; si algún producto ya no tiene stock suficiente queda en 0 y se avisa) o **dejar el stock como está** (se borra solo el registro). Al eliminar una importación, su período se puede volver a importar. Código: `src/eliminar.js`.

## Productos por sucursal (VINILO BAR / VINILO GALPON)

- Cada producto puede pertenecer a una o varias sucursales (Productos → Editar → *Sucursales*). Un producto **sin sucursal** se considera compartido y lo ven todos.
- **Visibilidad:** el usuario con sucursal asignada (Usuarios → sucursales) ve solo lo de sus sucursales más lo compartido: productos (Productos, Stock, Conteos, Producción, Panel, Vinilito), almacenes (Almacenes → *Sucursal*; los almacenes sin sucursal, como CENTRAL, son compartidos y siempre dentro de los almacenes que permite su rol), Tablero en vivo, Bolsa de tragos y Consumos desde Fudo (solo la cuenta de Fudo de su sucursal). ADMIN y los usuarios sin sucursal asignada ven todo.
- **Sincronización Fudo:** la cuenta del GALPON usa `fudo_id`; la del BAR (`FUDO_BAR_API_KEY` / `FUDO_BAR_API_SECRET`) usa `fudo_bar_id`. Al sincronizar el BAR, un producto que ya existe con el mismo nombre (sin acentos ni mayúsculas) se vincula en lugar de duplicarse; los que solo existen en el BAR se crean con código `B<id>`. Opcional: `FUDO_SUCURSAL_ID` / `FUDO_BAR_SUCURSAL_ID` para fijar la sucursal de cada cuenta (por defecto se detecta por nombre).
- **Consumos desde Fudo:** pestañas por cuenta (GALPON / BAR); cada una lleva su propio control de períodos superpuestos y sugiere el almacén de esa sucursal.
- **Fusionar productos (ADMIN):** Productos → *🔗 Fusionar productos*. Une un producto del Fudo del GALPON con su equivalente del BAR (sugeridos por nombre parecido, o a mano). Queda un solo producto con `fudo_id` y `fudo_bar_id`, así cada importación de consumos lo identifica por el ID de su cuenta; stock por almacén y mínimos se combinan, y movimientos, conteos, recetas, pedidos e importaciones pasan al producto que queda.

## Consumo del personal (cuenta corriente en Fudo)

- **Usuarios → Editar → 🧾 Consumo del personal:** se elige el cliente de Fudo (cuenta corriente) del empleado en cada cuenta (GALPON / BAR). Un cliente solo puede estar asignado a un empleado.
- **Consumos desde Fudo:** al importar, lo vendido a esos clientes queda separado en la opción **Consumo del personal** (agrupado por empleado). Igual se descuenta del stock al confirmar.
- **Mis consumos** (Personal): cada empleado ve lo que consumió por mes, con fecha, sucursal, producto e importe. Las importaciones en borrador figuran como *Pendiente*; las anuladas no cuentan.
- **Consumo del personal** (Personal, ADMIN / Usuarios / Horas): resumen mensual por empleado con el detalle.

## Juegos → Guerra de Hornos

Dos equipos (🍅 Tomate vs 🌿 Albahaca) juegan con el celular; la pantalla del bar muestra los hornos. Se elige la **cantidad de jugadores por lado** (1 a 30); con un QR único cada uno pone su nombre y se reparte solo en el equipo con menos gente. El admin (permiso *juegosControl*) inicia (conteo 10→0), arma los equipos y toca **Comenzar partida**.
Rondas: **Amasado** (tocar o agitar), **Armado** (tocar solo el ingrediente que sigue en el pedido), **Horneado** (mantener el horno en la zona justa) y **La Pala** (cincha, vale doble). Se puntúa por promedio por jugador, así equipos desparejos compiten parejo; tope de toques por celular. Al final: equipo ganador, figuras de cada equipo, revancha o mezclar equipos.

## Juegos → Laberinto del Pizzaiolo

Carrera multijugador en primera persona (hasta 40 jugadores). Cada uno, desde el celular (`/laberinto?sala=CÓDIGO`, por QR), es un pizzaiolo con la pizza en la pala y tiene que llegar al horno del final del laberinto. El primero que llega gana; desde esa llegada quedan 25 segundos para que lleguen los demás.

- Laberinto nuevo en cada carrera, con callejones sin salida y algunos atajos. El admin elige el mapa: **1 · Fácil** (15×15), **2 · Medio** (21×21), **3 · Difícil** (29×29) o **4 · Experto** (39×39, el horno a 190 casillas o más: 2 a 3 minutos).
- **Premios escondidos** (configurable: cantidad de 0 a 10 y texto del premio, por defecto 5 × "Cerveza gratis"). Están en callejones, lejos de la salida y del horno; el primero que pasa por encima se lo lleva. En la pantalla aparecen recién cuando alguien los encuentra.
- Andan **personajes perdidos** por el laberinto (los ven todos igual): el guardacárcel (pelado, cara de loco, callado; cuando te ve se queda quieto y te sigue con la mirada, y si le pegás con la pala se le cae la botella de cerveza verde), un perrito que te sigue un rato y ladra, el pizzaiolo que busca el horno, el DJ (se le cae el vinilo), la moza (se le cae la bandeja) y un ratón. Lo que se cae queda en el piso. El perrito y el ratón esquivan la pala.
- Las paredes tienen cada tanto los logos de la casa y frases pintadas ("Queso. Salsa. Repetir.", "In pizza we trust"…).
- Controles: joystick (caminar y girar), arrastrar en la pantalla para mirar, botón **PALA** (o W/A/S/D y espacio en la compu).
- Si te cruzás a otro, un palazo lo deja aturdido 1,5 s y lo empuja un poco. Es solo para divertirse.
- En la pantalla general (Juegos → Laberinto) se ve cuántos juegan, el tiempo, quién llegó, cuántos premios quedan y el mapa completo con cada jugador (color y nombre).
- Al final se listan las llegadas con el tiempo y los premios de cada uno (también los que encontraron premio y no llegaron). El celular de cada ganador muestra su premio para reclamarlo en la barra.
- Quien tenga *Controlar juegos* inicia, larga la carrera, termina, pide revancha con otro laberinto o libera la sala.
- El servidor valida la velocidad y las paredes, así que no se puede hacer trampa atravesando muros.

## Vinilo Coins (fidelidad, común a VINILO BAR y VINILO GALPON)

- **Clientes:** se registran en `/coins` (QR del cartel de la pestaña *Resumen*) con nombre, celular, PIN y fecha de nacimiento. Obtienen su **QR personal**, ven saldo, nivel, movimientos, premios y cupones.
- **Caja** (permiso *coins*): escanear el QR del cliente (cámara o código/celular/nombre) → sumar coins por **N° de venta de Fudo** (toma el total de la venta y no deja usarla dos veces) o por monto. Se informa el **descuento fijo del nivel** para aplicarlo en Fudo. **Validar cupón** por código y marcarlo usado.
- **Reglas** (permiso *coinsConfig*): coins cada $X, compra mínima, validez de cupones, **niveles** por consumo de los últimos N días (multiplicador y % de descuento), **bonos** (bienvenida, cumpleaños ±3 días, primera visita a la otra sucursal, cada N visitas) y **promociones** por días/horario/sucursal/vigencia (se usa la mayor, combinada con el nivel).
- **Premios:** producto, % o $ de descuento, costo en coins, nivel mínimo y sucursal. Al canjear se descuentan los coins y se genera un cupón; si vence sin usarse o se anula, los coins vuelven.
- **Clientes / Resumen:** saldo, nivel y consumo de cada cliente; ajustes, anulaciones y cambio de PIN; métricas de 30 días.


## Tablero semanal de ventas

Ventas → **Tablero semanal de ventas** (también en Gestión; permiso `ventasSemana`). Muestra lo cobrado en los dos locales de **lunes a domingo**, por día y por **tipo de cobro**: Efectivo, Débito, Crédito, QR / Mercado Pago, Transferencia, Apps de delivery, Cuenta corriente y Otros. La jornada arranca a las 6 h: lo cobrado de madrugada cuenta para el día anterior.

- **Arriba:** semana anterior/siguiente, "Esta semana" y filtro Los dos locales / Vinilo Bar / El Galpón.
- **Tarjetas:** total de la semana con la variación contra la anterior, tickets, ticket promedio, mejor día y lo de cada local con su porcentaje.
- **Gráficos:** barras apiladas por día y tipo de cobro (al pasar el mouse se ve el detalle con montos y %), participación de cada tipo y las últimas 8 semanas (tocando una barra se va a esa semana).
- **Tablas:** detalle por día con cada tipo de cobro, total, tickets y ticket promedio, y otra por local.
- **Importar ventas:** trae de **Fudo** (las dos cuentas) los cobros con su medio de pago (`/payments` + `/payment-methods`) y los tickets del día (`/sales`) para el rango elegido (hasta 120 días); los días ya importados se reemplazan. Se actualiza **solo cada 6 h** con los últimos 3 días. También acepta un **CSV** (fecha, medio de pago, monto) por local. El nombre de cada medio de pago se clasifica solo en su tipo de cobro (`src/ventas_semana.js`, `tipoDe`); con **⚙ Medios de pago** se corrige a mano el tipo de cualquiera (tabla `ventas_medios_tipo`). Cada cobro se asigna al día de su venta (por `closedAt`) y no cuentan los cobros de ventas anuladas o abiertas.
- **Fuente por día:** para cada local y día se usa Fudo si hay datos importados (si no, el CSV) y, si no hay nada importado, lo cobrado en la app (POS). Así no se duplica nada mientras conviven Fudo y la app; debajo de cada barra dice de dónde salió.
- **Índice Vinilo (tipo bolsa):** cada semana vale sus ventas contra el promedio de las últimas 26 semanas (base 100). Muestra el valor de la última semana completa con su variación, máximo y mínimo de 6 meses, el promedio móvil de 4 semanas y la semana en curso proyectada. Tocando un punto se va a esa semana.
- **Punto de equilibrio (6 meses):** con los gastos cargados en el módulo Gastos (vista `gastos_diarios`) calcula el costo variable (mercadería: categorías financieras de compras) como % de las ventas y los gastos fijos promedio por mes (el resto; inversiones y retiros no cuentan). Equilibrio = gastos fijos ÷ (1 − % variable). Muestra las ventas de cada mes contra la línea de equilibrio, el resultado de cada mes y el mes en curso proyectado. En **⚙ Gastos** se cambia cómo cuenta cada categoría y se cargan gastos fijos que no pasan por Gastos (tablas `ventas_gasto_tipo`, `ventas_pe_config`).
- Al arrancar, si faltan ventas de los últimos 6 meses, se traen solas de Fudo en tramos de 100 días.
- Tablas `ventas_imp_cobros`, `ventas_imp_dias` y `ventas_imp_log` (se pueden borrar desde Reseteo de datos y volver a importar).

## Modo Navidad

Del 1 de diciembre al 6 de enero la app se viste sola de fiesta: nieve que cae (se pausa en los juegos de pantalla y si el dispositivo pide menos movimiento), guirnalda de luces que titilan bajo el encabezado, gorro de Papá Noel en el gato y un saludo en el inicio con los días que faltan para Nochebuena y Año Nuevo (se puede cerrar con ✕). Cada uno lo apaga o lo prende con el 🎄 del encabezado; queda guardado en ese dispositivo. No sale al imprimir.


## Copiar las mesas de Fudo

En Salón → ✏️ Editar plano → **⇩ Copiar las mesas de Fudo** se trae el plano de la cuenta de Fudo de ese local (`src/plano_fudo.js`): los mismos salones, el número, el lugar, la forma (cuadrada o redonda) y el tamaño de cada mesa (Fudo las ubica en una grilla de columnas y filas). Antes de aplicar muestra cómo va a quedar cada salón y qué cambia. Las mesas que ya estaban se reubican y conservan su historial (se emparejan por la mesa de Fudo o por el número), las que no están en Fudo se quitan (salvo que tengan una venta abierta) y los salones que no están en Fudo se borran. Las paredes y elementos dibujados se pueden conservar o borrar.


## Stock desde texto con dictado

En Logística → **Stock desde texto** el botón **🎤 Dictar** usa el micrófono del celular o la compu (Web Speech API, español de Argentina): cada frase dicha queda en un renglón y diciendo "siguiente" (o "próximo", "nueva línea") se pasa al otro producto. Se entienden los números dichos en palabras ("tres kilos de harina", "veinticinco latas de coca", "doce y medio", "media docena de huevos", "mil quinientos gramos"). Al tocar **⏹ Terminar** busca los productos solo y muestra la propuesta para confirmar. Si el navegador no permite dictar, se puede usar el micrófono del teclado del celular sobre la lista.

## Gastos (propio de la app)

Menú **Compras → Gastos**. No lee ni manda nada a Fudo. `src/gastos.js`, `public/gastos.js` (se carga al entrar) y `public/gastos.css`; pensado primero para el celular. Dos permisos: *Gastos* (todo) y *Fotos de tickets* (solo subir fotos como borrador). Además se respetan *Recepción* (para sumar stock), *Costos* y *Productos* (para crear).

- **Gasto eventual:** ya se compró y se pagó. **Comprobante de proveedor:** factura, remito, ticket, nota de crédito o nada; pagado en el momento o a cuenta corriente (con vencimiento opcional). Las notas de crédito se guardan en negativo.
- **Foto:** la IA (`ANTHROPIC_API_KEY`, modelo `GASTOS_MODEL`) lee el encabezado y los renglones, y propone producto, cantidad por bulto y costo. El QR de ARCA manda sobre la IA. Sin IA, el celular lee el texto (Tesseract, `src/ticket_texto.js`).
- **Renglones:** cada uno se asigna a un producto o ingrediente, se crea uno nuevo o no va al stock. Cantidad comprada × contenido = lo que entra. El stock va en enteros (se avisa si redondea); el costo usa la cantidad exacta. Costos como figuran, sin IVA o con IVA. Si el producto tiene ficha, receta o canilla, su costo no se toca.
- **Aprende:** `gasto_equivalencias` recuerda, por proveedor, qué producto es cada detalle y cuánto trae.
- **Siempre muestra antes lo que va a pasar:** `POST /api/gastos/plan` devuelve el gasto, la cuenta corriente, el stock, los costos, lo que se crea y los avisos (repetidos, remito + factura de lo mismo, renglones que no suman, costos que saltan). `POST /api/gastos` exige la `firma` de ese plan, lo recalcula en la transacción y graba todo junto. `clave` evita cargarlo dos veces si se corta la señal.
- **Pagos** (`gasto_pagos`): cancelan los comprobantes en cuenta corriente del más viejo al más nuevo (se calcula en vivo, `cuentaCorriente()`); lo que sobra queda a favor. También muestran antes qué cancelan.
- **Saldo inicial** (`clase = 'SALDO'`): lo que ya se debía. No cuenta como gasto.
- **Anular** un gasto descuenta el stock que entró (hasta lo que quede) y vuelve el costo anterior si no cambió después. Si salió de una caja abierta, la plata vuelve a la caja.
- **Categorías** propias (`gasto_categorias`).
- **Informes:** el punto de equilibrio y el informe semanal leen la vista `gastos_diarios` (solo gastos de la app). Un mes entra al equilibrio si se cargaban gastos desde el principio, y el resultado estimado aparece con 4 semanas de gastos. Los gastos que se importaban de Fudo se quitaron el 28/12/2026; queda una copia sin uso en `respaldo_gastos_fudo`.
- **Manual y video:** `public/manuales/manual-gastos.pdf` y `video-gastos.mp4` (vertical), en Configuración → Manuales y desde la pantalla Cargar.

## Logística: tablero Kanban

Tocando **Logística** en el inicio se abre el tablero (módulo `kanban`; arriba quedan los accesos al resto de los módulos de logística). Cuatro columnas — **Pendiente → En preparación → En camino → Listo** (lo terminado de los últimos 7 días) — con tres tipos de tarjeta:

- **📦 Notas de pedido** entre almacenes: se mueven por las etapas (columna `etapa` de `pedidos`, ruta `POST /api/pedidos/:id/etapa`); al pasarlas a **Listo** se abre la entrega, que registra la transferencia como siempre. Marca "sin stock" si falta en el origen.
- **🚚 Compras a proveedores:** borrador en Pendiente; al pasarla a **En camino** se confirma; al pasarla a **Listo** se abre para registrar lo recibido. Marca las entregas atrasadas.
- **📝 Tareas libres** (`logistica_tareas`): título, detalle, responsable, fecha, almacén y urgente; se mueven libremente.

En la compu se arrastran; en el celular, con el botón **⇄ Pasar a…**. Filtros por tipo, almacén, "solo lo mío" y búsqueda. Se actualiza solo cada minuto.

## Reservas conectadas con Fudo

`src/reservas_fudo.js` usa la API de reservas de Fudo (`/reservations` y `/customers`; no figura en la documentación pública).

- **Traer:** cada 5 minutos (y al abrir la agenda o el Panel) trae de Fudo las reservas de ayer a 60 días de cada local (incluidas las del portal de reservas de Fudo) y las guarda en `reservas` (`origen = 'FUDO'`, `fudo_id`). Los cambios de estado, horario, personas y mesa hechos en Fudo se copian a la app.
- **Mandar:** lo que se carga o cambia en la app (reserva nueva, confirmar, llegó, no vino, cancelar, horario, personas, mesa) se manda a Fudo. Crea el cliente en Fudo si hace falta (o reutiliza el de reservas anteriores con el mismo celular). Las reservas de la web que esperan confirmación se mandan cuando se confirman (Fudo no tiene "por confirmar"). Si Fudo rechaza algo queda marcado ⚠️ y se reintenta en la próxima sincronización.
- Estados: Confirmada ↔ CONFIRMED, Llegó ↔ SEATED (CLOSED también se ve como Llegó), Cancelada ↔ CANCELLED, No vino ↔ NO-SHOW.
- **Panel:** bloque "Reservas de hoy" con todas las reservas del día de los locales del usuario, la próxima resaltada y botones Llegó / No vino / Confirmar.

## Fichar con QR

`src/fichar_qr.js` · En **Horas del personal → 📱 Fichar con QR** se configura cada local:

- **Pantalla de fichaje** (`/fichar-qr?k=…`, sin login): una tablet o compu del local muestra un QR que cambia cada 30 segundos y las últimas fichadas. El empleado lo escanea con la cámara del celular (logueado en la app) y queda registrada la entrada o la salida. Un QR vencido no sirve (una foto no alcanza para fichar desde otro lado).
- **QR impreso** (fijo, para la pared): si el local tiene la ubicación cargada ("📍 Estoy en el local: usar mi ubicación"), exige que el celular esté dentro del radio (GPS). Opcionalmente la ubicación se puede pedir también con la pantalla. "Cambiar códigos" invalida el QR impreso y el link de la pantalla.
- Las fichadas van a la tabla `fichadas` (como las del reloj CrossChex, `device_sn = 'QR-<local>'`), por legajo: quien no tiene legajo recibe uno de la app (`A<id>`). La entrada o salida sale del orden de las fichadas de la jornada (mismo corte nocturno que el reloj). Dos escaneos en menos de 2 minutos cuentan como uno.
- **Manual y video:** `public/manuales/manual-fichar.pdf` (8 páginas) y `public/manuales/video-fichar.mp4` (55 s), en **Configuración → Manuales** (botón ▶ Video) y enlazados desde Fichar, Mis horas y la configuración del QR. El servidor de archivos responde pedidos por partes (Range) para que los videos anden en iPhone.

## Menú en cascada

`AREAS` (en `public/app.js`) ordena los módulos en **área → grupo → módulo**. El inicio los muestra como acordeón (cada área se abre y muestra sus grupos; recuerda cuáles quedaron abiertas) y el botón **☰ Menú** del encabezado abre el mismo menú desde cualquier pantalla: en la compu, las áreas a la izquierda y sus grupos al costado al pasar el mouse; en el celular, como acordeón. Los avisos (pendientes) se ven en el área y en cada módulo.

### Menú en árbol a la derecha
- El botón **☰ Menú** abre un árbol a la derecha: Área → Grupo → Módulo, con buscador y contadores.
- En compu y tablet (≥900 px) queda **fijo** a la derecha. 📌 lo suelta o lo vuelve a fijar (se recuerda en el navegador); ✕ lo cierra solo por ahora y vuelve a aparecer al recargar.
- En el Inicio, cuando el árbol no está fijo (celular o soltado), el menú del Inicio es el mismo árbol; si está fijo, el Inicio no repite el menú.
- Se abre solo el camino del módulo actual y queda resaltado. En celular es un panel deslizable que se cierra al elegir.

### Salón: todos los planos en una pantalla
En **Ventas → Salón**, la pestaña **▦ Todos** (por defecto cuando hay más de un salón) muestra los planos de todos los salones juntos, cada uno con sus mesas ocupadas y lo que está abierto. Se toca una mesa para abrirla igual que siempre; tocando el nombre de un salón se ve solo ese. Para editar el plano se elige un salón.
Los planos se achican solos según el alto de la pantalla para que **todas las mesas se vean sin desplazar** (en compu y tablet; en el celular las mesas van en cuadrícula con las columnas justas para que entren). Los salones vacíos no se muestran en «Todos».

### Ventas por producto (Fudo)
**Gestión → Tableros → Ventas por producto** (permiso `tablero`). Lee de Fudo los ítems vendidos del período (los dos locales o uno), sin cancelados, con la jornada desde las 6 h, y muestra por categoría y por producto las unidades, el **promedio por día** (días calendario del período), el promedio por día con ventas, el mejor día, las unidades día por día y el promedio por día de la semana. Filtros por categoría y buscador (el total se recalcula con lo filtrado, ej. «burger» junta las hamburguesas de todas las categorías). Varios meses tardan uno o dos minutos: se calcula en segundo plano y queda guardado 30 minutos. Link directo a una categoría: `#/ventas-producto?cat=hamburguesas`.

### Reportes en Excel
`descargarExcel(nombre, hojas)` en `public/app.js` arma un .xlsx de verdad en el navegador, sin librerías (zip sin comprimir): encabezado en color, fila congelada, filtros, anchos de columna, formatos de pesos/fecha/número y fila de **Total** con `SUBTOTAL` (se recalcula al filtrar).
- **Consumo del personal**: «⬇ Excel del mes» baja *Resumen* (por empleado), *Por producto*, *Detalle* y una hoja por empleado; «⬇» en cada fila o «Bajar en Excel» en el detalle baja solo ese empleado. **Mis consumos**: cada empleado baja el suyo.
- También en Excel: Stock, Movimientos, Horas del personal (Resumen + Detalle por día), Solicitudes, Cuentas corrientes de proveedores y Ventas por producto (Productos, Por día, Categorías).

### PDF y descuentos en el consumo del personal
- Cada botón **⬇ Descargar** pregunta **Excel** o **PDF**. El PDF se arma en el navegador sin librerías (`bajarPdf`): A4 (apaisado si la tabla es ancha), encabezado con título y fecha, tablas con encabezado que se repite en cada página, fila de Total y «Página n de N». Cada hoja del Excel es una sección del PDF; `soloExcel`/`soloPdf` en una hoja la deja en un solo formato (el *Detalle* del consumo del personal va solo en Excel, porque el PDF ya trae una página por empleado).
- **Descuentos de Fudo**: el consumo del personal guarda el precio de lista (`importe_lista`) y en `importe` lo que se cobró. Por cada venta se toma el total de Fudo y se reparte el descuento entre sus productos en proporción (`factoresDescuento` en `src/consumos.js`; solo si el total es menor que la suma de los productos). Se aplica en las importaciones de consumos y en «Traer cuentas corrientes del mes desde Fudo», que además corrige lo ya importado de ese mes. Al arrancar se recalculan una vez noviembre y diciembre (`carga_personal_desc_v1`).

### Horas del personal por local
Cada turno (tramo entrada–salida) cuenta para el **local donde se fichó la entrada**. El local sale del reloj: los QR (`QR-<sucursal>`) ya lo traen y los relojes físicos se asignan en **Horas → 🏠 Relojes y locales** (tabla `relojes`). En Horas: selector **Local** (Todos / cada local / «Sin local»), columnas de horas por local con totales cuando se ven todos, el local en cada tramo del detalle y la descarga (Excel/PDF) respeta el filtro, con horas por local en el resumen y una fila por tramo con su local en el detalle.

### Menú: vuelta a las tarjetas (17/12)
A pedido, el Inicio vuelve a mostrar las **tarjetas de áreas** (Ventas, Logística, Compras…). Se quitaron el árbol a la derecha y el botón «☰ Menú» del encabezado. Dentro de cada área los módulos siguen como tarjetas, separados por grupo.

### Liquidación de sueldos (interna)
**Personal → El equipo → Liquidación de sueldos** (permiso `sueldos`; el ADMIN lo tiene). `src/sueldos.js`.
- **Cómo cobra cada uno** (`sueldo_config`): por hora, sueldo fijo, fijo + horas extra (las que pasen de las «horas del mes», proporcionales al período; valor hora extra propio o valor hora + % extra) o por jornada. Opción de descontar o no sus consumos.
- **Feriados y recargos** (`feriados`, `sueldo_params`): recargo feriado (% sobre el valor hora, para las jornadas que caen en feriado), recargo nocturno (% para las horas entre «desde» y «hasta»; 14,29 % = 8 por 7) y % de hora extra. Vienen cargados los feriados de fecha fija, Carnaval y Viernes Santo 2026–2027; los trasladables se cargan a mano.
- **Liquidaciones** (`liquidaciones`, `liquidacion_items`): período libre (mes, quincena, semana o fechas). Toma las fichadas (`crosschex.horas`, con `ini`/`fin` de cada tramo), los adelantos aprobados en el período, los consumos del personal (con descuentos de Fudo) y los ajustes manuales (premios / descuentos). Borrador → «Recalcular» (conserva ajustes); Cerrar → queda fija, se marca el pago de cada uno (medio de pago) y el empleado la ve en **Mis recibos de sueldo**. Avisos: sin forma de pago, turnos sin salida, descuentos mayores que haberes y empleados que están en otra liquidación que se superpone. Descarga Excel/PDF: resumen + un recibo por empleado.

### Cartel navideño animado del Inicio
Con el **modo Navidad** prendido, el saludo del Inicio es la ilustración animada de los dos locales (`public/navidad-anim.js`), 72 s por local: pasan autos, llega un remís y baja gente, sale alguien a recibirlos y se abrazan, el mozo lleva cervezas a una mesa, las mesas y rondas brindan, pasea un perro, pasa una bici de reparto, corren con paraguas cuando llueve y a los 64 s hay cuenta regresiva, brindis general, fuegos artificiales y Papá Noel en un 3CV. El guion está en `AUTOS`, `ACTORES`, `MESAS`, `BURB` y `FUEGOS`. Cada local usa un fondo sin la gente que se mueve (`*-fondo.jpg`) y una lámina con los recortes (`*-atlas.webp`). Se carga solo cuando se muestra el saludo, dibuja a 30 cuadros por segundo, se pausa si no está a la vista y respeta «reducir movimiento». «⤢ Ver en grande» la abre entera con botones para elegir el clima.
- «Película completa» (161 s): dos gnomos traen rodando los logos (`navidad-sellos.webp`), escena del Galpón, el sello gira como moneda y pasa al Bar, y despedida. Cada local tiene escenas propias (`extras`): en el Galpón el trineo tira regalos, tres gnomos se llevan un paquete, pasan los Reyes Magos y un gnomo pesca una cerveza; en el Bar hay conga de gnomos, un reno, un muñeco de nieve en patineta y una galletita que se escapa. En «Ver en grande» se elige la película, un local o el clima. La ilustración de Vinilo Bar lleva el sello del gato de Vinilo Bar y el texto «VINILO BAR · JUNÍN · ARGENTINA».

### Integraciones y claves (solo ADMIN)
**Configuración → La empresa → Integraciones y claves** (`src/parametros.js`, tablas `app_parametros` y `app_parametros_log`). El administrador carga, cambia o quita las claves y ajustes de Fudo (las dos cuentas), reloj CrossChex, Mercado Pago (`MP_ACCESS_TOKEN`, `MP_ACCESS_TOKEN_BAR`), WhatsApp, ARCA (certificado y clave, subiendo el archivo), IA (Anthropic y modelos) y clima.
- Lo cargado en la app **reemplaza** la variable de Render; al quitarlo vuelve a usar la de Render. Se aplica al instante (se vuelven a pedir los tokens de Fudo y del reloj); las frecuencias de sincronización, al reiniciar.
- Los secretos se guardan **cifrados** (AES-256-GCM con `CONFIG_SECRET`, o `SESSION_SECRET` si no está) y nunca se devuelven: solo los últimos 4 caracteres. Para guardar o quitar se pide la contraseña del administrador, y queda un historial (quién, cuándo, qué).
- **👁 Ver**: muestra una clave completa (de la app o de Render) después de pedir la contraseña del administrador, con botón Copiar; se oculta a los 30 s y queda en el historial como «Vista».
- «Probar conexión» de cada integración: Fudo (las dos cuentas), reloj, Mercado Pago (`/users/me`), WhatsApp (número), ARCA (certificado válido, que corresponda a la clave, y vencimiento), IA y clima.
- En Render quedan: `DATABASE_URL`, `SESSION_SECRET`, `CONFIG_SECRET`, `ADMIN_USER`/`ADMIN_PASSWORD`, `PORT`. Si se agrega o cambia `CONFIG_SECRET` después de guardar claves, esas claves quedan «No se puede leer» y hay que volver a cargarlas.

## Bancos y billeteras (Gestión → Finanzas)

Permiso `finanzas`. Junta en un solo lugar los movimientos de cada banco y de Mercado Pago.

- **Cuentas**: banco, billetera, efectivo u otra, con local opcional y saldo inicial a una fecha (saldo = saldo inicial + movimientos posteriores).
- **Importar extracto** (bancos sin API, como Banco Provincia / BIP Empresas): se sube el .xlsx/.csv/.txt (o una tabla HTML "xls") o se pega la tabla del home banking. El navegador lee el archivo, adivina las columnas (fecha, concepto, débito/crédito o importe, saldo, referencia) y la app las recuerda por cuenta. Los repetidos se saltean (huella de fecha+importe+texto+ref+saldo). Cada importación se puede deshacer.
- **Mercado Pago**: cuenta con origen "API" que usa `MP_ACCESS_TOKEN` o `MP_ACCESS_TOKEN_BAR` (Integraciones y claves). Trae pagos aprobados (ingreso bruto), la comisión (egreso) y las devoluciones; cada `store_id` se asigna a un local. Se sincroniza sola cada `FIN_SYNC_MINUTES` (30 por defecto, 0 la apaga) con los últimos 3 días, y a mano para más atrás. `MP_API_URL` permite apuntar a un simulador.
- **Reglas**: "si el texto contiene X" → categoría y/o local (opcionalmente solo para una cuenta o solo ingresos/egresos). Se aplican al importar y con "Aplicar a lo ya cargado"; lo clasificado a mano no se pisa.
- **Movimientos**: filtros, edición masiva de categoría y local, notas, carga manual, descarga Excel/PDF. **Resumen**: saldo por cuenta y totales por categoría, local, cuenta y mes.

## Informe semanal del agente (Gestión → Informe del agente)

Permiso `informes` (los ADMIN lo ven siempre). Cada lunes desde las 9 h la app genera sola el informe de la semana que terminó (lunes a domingo) y avisa por push; también se puede generar a mano para cualquiera de las últimas 10 semanas.

- **Datos** (`src/informes.js` → `juntar`): ventas por día, tickets y ticket promedio (semana, anterior, promedio de 4 y tendencia de 8 semanas), cobros por tipo, gastos de Fudo por categoría (variable/fijo como en el punto de equilibrio), productos más vendidos/que crecieron/cayeron (ítems de Fudo), horas fichadas por local, consumos del personal, reservas, bancos, stock bajo mínimo y el estado de las propuestas de la semana anterior. Antes de juntar reimporta de Fudo las ventas de esa semana (`INFORME_IMPORTAR=0` lo apaga).
- **Resultados económicos**: los calcula la app, no el agente (resultado de caja, resultado estimado con costo de mercadería y fijos promedio de 4 semanas, margen, punto de equilibrio semanal, ventas por hora).
- **Agente**: Claude (`INFORME_MODEL`, por defecto `claude-opus-5-5`; usa `ANTHROPIC_API_KEY`) con cinco miradas (contable, logística, económica, comercial, marketing). Devuelve, con salida estructurada, el resumen, el diagnóstico del conjunto y de cada local, las propuestas (pasos, responsable, plazo, costo, impacto mensual en $ con su cálculo), el seguimiento y los datos que faltan.
- **Seguimiento**: cada propuesta se marca Pendiente / En curso / Hecha / Descartada con nota; el informe siguiente lo lee. `INFORME_AUTO=0` apaga la generación automática.

## WhatsApp: agente de atención a clientes (Ventas → Clientes por WhatsApp)

Permiso `whatsapp`. Un número por local (`wa_numeros.phone_number_id`), con la WhatsApp Cloud API de Meta y Claude (`WA_MODEL`, por defecto `claude-sonnet-5-5`).

- **Webhook**: `GET/POST /api/wa/webhook`. Verificación con `WA_VERIFY_TOKEN`; firma `X-Hub-Signature-256` con `WA_APP_SECRET` (el servidor guarda `req.rawBody`). Suscribirse a `messages` y `smb_message_echoes`. Envía con el mismo `WHATSAPP_TOKEN` de los avisos.
- **Agente** (`src/wa_agente.js`): agrupa mensajes seguidos (`WA_ESPERA_MS`), un turno por chat, herramientas: `ver_carta` (carta online de la app con precios), `ver_turnos`/`crear_reserva`/`mis_reservas`/`cancelar_reserva` (reglas de `src/reservas.js`, origen WHATSAPP; si el local no tiene reservas online, quedan pendientes), `crear_pedido`/`mis_pedidos` (mismas reglas que el pedido online, `ip = 'WHATSAPP'`, cae en Pedidos online), `derivar_al_dueno` (aviso push a los ADMIN, el chat pasa a persona por 24 h). Lo que sabe del local sale de Configuración (texto libre) + horarios y reglas de la app.
- **Persona**: si alguien contesta desde el celular (coexistencia, eco) o desde la app, el agente se calla en ese chat por `pausa_horas`. Botón para devolverlo al agente.
- **Avisos al cliente**: cuando el local acepta/rechaza el pedido o cambia la reserva hecha por WhatsApp, se le escribe por el mismo chat.
- **Simulador** (`POST /api/wa/probar`): chatear con el agente sin WhatsApp; no guarda reservas ni pedidos.

## Vinilito en modo administrador

Para usuarios ADMIN (y con clave de Claude) Vinilito accede a toda la app (`src/vinilito/agente.js`, modelo `VINILITO_ADMIN_MODEL`, por defecto `claude-sonnet-5-5`):
- `ver_tablas` / `consultar_base`: SQL SELECT en una transacción de solo lectura (15 s, hasta 200 filas); no deja leer contraseñas, tokens ni claves.
- `buscar_funciones` / `ver_funcion` / `usar_funcion`: usa las rutas de la API con el usuario que pregunta (`ejecutarRuta` en server.js). Las GET se ejecutan; las que cambian datos quedan como botón «Confirmar» en el chat (`POST /api/vinilito/confirmar/:id`, misma persona, 20 min). Bloqueadas: login, parámetros/claves, reseteo, contraseñas, ver como, webhooks.
- El resto de los usuarios sigue con el Vinilito de siempre (solo lectura de stock, pedidos y tareas).

## Legajo del personal

- **Mi legajo** (todos menos proveedores): datos personales, contacto, emergencia, salud, talles, carnet de manipulador y documentos (DNI frente/dorso, CUIL, carnet, CV, certificados). **Autocompletar**: con la foto del DNI, Claude (`LEGAJO_MODEL`, por defecto `claude-sonnet-5-5`) lee apellido, nombres, DNI, CUIL, nacimiento, nacionalidad y domicilio y los completa para revisar. Porcentaje de completitud (10 datos obligatorios + DNI frente y dorso) y casilla «confirmo que mis datos son correctos».
- **Legajos del personal** (permiso `legajos`): lista con completitud, vencimiento del carnet de manipulador, datos laborales (ingreso, puesto, local, contratación, categoría, egreso, notas internas), descarga a Excel y aviso push «Completá tu legajo» a quienes les falta.
- Tablas `personal_legajos` y `personal_documentos` (archivos en la base, hasta 8 MB, las fotos se achican en el navegador).

## Trabajá con nosotros (postulaciones)

- Página pública **/trabaja** (también /trabajo, /empleo, /postulate): datos, puestos, locales, disponibilidad por día y turno, experiencia, CV (PDF, Word o foto, hasta 8 MB) y foto opcional. Consentimiento obligatorio, trampa anti-robots y límite de 5 envíos por hora por IP. Si la misma persona se postula de nuevo en 30 días, se actualiza su postulación.
- En la app, **Personal → Postulaciones** (permiso `postulaciones`): lista con filtros, estado (nueva, vista, entrevista, contratada, descartada), estrellas, notas, WhatsApp directo, ver/descargar el CV, **resumen del CV con IA** (PDF o foto, `EMPLEO_MODEL`), Excel. Aviso push a los admin con cada postulación.
- **Búsquedas y página**: abrir/cerrar la recepción, texto de presentación y puestos visibles (`empleo_puestos`).

## Vinilo Ventas (`/vender`)

App aparte para vender desde el celular del mozo o una terminal de caja, con la misma base y las mismas reglas del punto de venta (`/api/pos/*`). Se instala como app ("Agregar a pantalla de inicio") y entra con el mismo usuario y contraseña.

- **Mesas**: plano por sector (libre, ocupada, pidió la cuenta, listo en cocina, reservada). Abrir mesa con cantidad de personas, cargar productos, notas, mandar a cocina, pedir cuenta, cambiar de mesa, descuento, cortesía, anular.
- **Mostrador** y **Delivery**: ventas rápidas, delivery con cliente, dirección, envío, repartidor y estado; pedidos online nuevos para aceptar (demora) o rechazar.
- **Cobro**: varios medios, propina, vuelto, factura ARCA si el local tiene certificado, ticket, y suma de **Vinilo Coins** al cliente.
- **Reservas del día**: confirmar, "llegó: sentar en una mesa" (abre la venta), no vino, nueva reserva.
- **Caja**: abrir con fondo, ingresos/retiros, cierre con arqueo por medio.

Cada pestaña aparece según los permisos del rol: `posVender`, `posCobrar`, `posCaja`, `posAnular`, `reservas`, `coins`.

### Video de presentación en /trabaja
El postulante puede grabar un video de hasta 30 segundos desde la página (cámara frontal, ~1 Mbps, unos 4 MB) o subir uno del celular (máx. 10 MB). Se envía aparte con un token de un solo uso que devuelve `/api/empleo/postular` (`POST /api/empleo/video`). En la app se ve con «▶ Ver video» en la ficha; la lista marca 🎥 a quienes lo mandaron.

### Índice Vinilo: inflación y semana en curso
- **Ajustado por inflación** (por defecto): cada semana se lleva a precios de hoy con el IPC nacional del INDEC (tabla `ipc_mensual`, cada mes ubicado a mitad de mes e interpolado). Los meses todavía no publicados se estiman con el último dato. Los datos se cargan o corrigen desde «Ver o cargar inflación». Botón para ver en pesos corrientes.
- **Semana en curso**: se proyecta según cuánto pesa cada día de la semana en las últimas 26 semanas de cada local (no lo que va ÷ días × 7). Si lo corrido suele ser menos del 5 % de la semana, no se proyecta.

### Medidor de postulación completa
En /trabaja una barra fija abajo muestra, en estrellas (0 a 5), qué tan completa va la postulación y cuál es el próximo dato que más suma (video 15, experiencia 15, CV 12, puestos 10, disponibilidad 10, datos básicos 10, foto/email/nacimiento 5, DNI/localidad 4, mensaje 3, Instagram 2). El mismo puntaje (`completitud`) se ve en la app con estrellas verdes, distintas de la calificación del encargado (doradas), y en el Excel.
