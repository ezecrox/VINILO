-- Vinilo - Gestión de Almacén
-- Esquema idempotente: se ejecuta en cada arranque.

CREATE TABLE IF NOT EXISTS usuarios (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(60)  NOT NULL UNIQUE,
  nombre        VARCHAR(120) NOT NULL,
  password_hash TEXT         NOT NULL,
  rol           VARCHAR(30)  NOT NULL,
  activo        BOOLEAN      NOT NULL DEFAULT TRUE,
  creado_en     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS almacenes (
  id        SERIAL PRIMARY KEY,
  nombre    VARCHAR(80) NOT NULL UNIQUE,
  activo    BOOLEAN     NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS productos (
  id                 SERIAL PRIMARY KEY,
  codigo             VARCHAR(40)  NOT NULL UNIQUE,
  nombre             VARCHAR(200) NOT NULL,
  categoria          VARCHAR(80),
  unidad             VARCHAR(20)  NOT NULL DEFAULT 'UN',
  alerta_vencimiento BOOLEAN      NOT NULL DEFAULT FALSE,  -- vencimiento próximo
  fecha_vencimiento  DATE,
  alerta_cuidado     BOOLEAN      NOT NULL DEFAULT FALSE,  -- producto de cuidado
  alerta_frio        BOOLEAN      NOT NULL DEFAULT FALSE,  -- cadena de frío
  nota_alerta        TEXT,
  activo             BOOLEAN      NOT NULL DEFAULT TRUE,
  creado_en          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  actualizado_en     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stock (
  almacen_id  INT NOT NULL REFERENCES almacenes(id),
  producto_id INT NOT NULL REFERENCES productos(id),
  cantidad    INT NOT NULL DEFAULT 0 CHECK (cantidad >= 0),
  PRIMARY KEY (almacen_id, producto_id)
);

CREATE TABLE IF NOT EXISTS pedidos (
  id             SERIAL PRIMARY KEY,
  solicitante_id INT NOT NULL REFERENCES usuarios(id),
  origen_id      INT NOT NULL REFERENCES almacenes(id),
  destino_id     INT NOT NULL REFERENCES almacenes(id),
  estado         VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE'
                 CHECK (estado IN ('PENDIENTE','COMPLETADO','RECHAZADO','CANCELADO')),
  observacion    TEXT,
  motivo_rechazo TEXT,
  atendido_por   INT REFERENCES usuarios(id),
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  atendido_en    TIMESTAMPTZ,
  CHECK (origen_id <> destino_id)
);

CREATE TABLE IF NOT EXISTS pedido_items (
  id                 SERIAL PRIMARY KEY,
  pedido_id          INT NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  producto_id        INT NOT NULL REFERENCES productos(id),
  cantidad           INT NOT NULL CHECK (cantidad > 0),
  cantidad_entregada INT NOT NULL DEFAULT 0 CHECK (cantidad_entregada >= 0)
);

CREATE TABLE IF NOT EXISTS movimientos (
  id          SERIAL PRIMARY KEY,
  tipo        VARCHAR(20) NOT NULL CHECK (tipo IN ('RECEPCION','TRANSFERENCIA','CONSUMO','AJUSTE')),
  origen_id   INT REFERENCES almacenes(id),
  destino_id  INT REFERENCES almacenes(id),
  usuario_id  INT NOT NULL REFERENCES usuarios(id),
  pedido_id   INT REFERENCES pedidos(id),
  referencia  VARCHAR(120),   -- remito, proveedor, etc.
  observacion TEXT,
  fecha       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS movimiento_items (
  id            SERIAL PRIMARY KEY,
  movimiento_id INT NOT NULL REFERENCES movimientos(id) ON DELETE CASCADE,
  producto_id   INT NOT NULL REFERENCES productos(id),
  cantidad      INT NOT NULL CHECK (cantidad <> 0)  -- en AJUSTE puede ser negativa
);

CREATE INDEX IF NOT EXISTS idx_mov_fecha   ON movimientos (fecha DESC);
CREATE INDEX IF NOT EXISTS idx_movi_mov    ON movimiento_items (movimiento_id);
CREATE INDEX IF NOT EXISTS idx_movi_prod   ON movimiento_items (producto_id);
CREATE INDEX IF NOT EXISTS idx_pedido_est  ON pedidos (estado);
CREATE INDEX IF NOT EXISTS idx_pitems_ped  ON pedido_items (pedido_id);

-- Almacenes iniciales
INSERT INTO almacenes (nombre) VALUES ('CENTRAL'), ('VINILO BAR'), ('EL GALPON VINILO')
ON CONFLICT (nombre) DO NOTHING;

-- ===== Compras a proveedores =====
CREATE TABLE IF NOT EXISTS proveedores (
  id        SERIAL PRIMARY KEY,
  nombre    VARCHAR(150) NOT NULL UNIQUE,
  cuit      VARCHAR(20),
  email     VARCHAR(150),
  telefono  VARCHAR(50),
  contacto  VARCHAR(120),
  activo    BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS permiso_compras BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS proveedor_id INT REFERENCES proveedores(id);
-- (los roles válidos ahora están en la tabla roles; ver más abajo)

CREATE TABLE IF NOT EXISTS ordenes_compra (
  id             SERIAL PRIMARY KEY,
  proveedor_id   INT NOT NULL REFERENCES proveedores(id),
  almacen_id     INT NOT NULL REFERENCES almacenes(id),   -- almacén de entrega
  estado         VARCHAR(20) NOT NULL DEFAULT 'BORRADOR'
                 CHECK (estado IN ('BORRADOR','CONFIRMADA','PARCIAL','RECIBIDA','CERRADA','ANULADA')),
  fecha_entrega  DATE,
  observacion    TEXT,
  creado_por     INT NOT NULL REFERENCES usuarios(id),
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmado_por INT REFERENCES usuarios(id),
  confirmado_en  TIMESTAMPTZ,
  cerrado_por    INT REFERENCES usuarios(id),
  cerrado_en     TIMESTAMPTZ,
  motivo_cierre  TEXT
);

CREATE TABLE IF NOT EXISTS oc_items (
  id                SERIAL PRIMARY KEY,
  oc_id             INT NOT NULL REFERENCES ordenes_compra(id) ON DELETE CASCADE,
  producto_id       INT NOT NULL REFERENCES productos(id),
  cantidad          INT NOT NULL CHECK (cantidad > 0),
  cantidad_recibida INT NOT NULL DEFAULT 0 CHECK (cantidad_recibida >= 0)
);

CREATE TABLE IF NOT EXISTS oc_archivos (
  id             SERIAL PRIMARY KEY,
  oc_id          INT NOT NULL REFERENCES ordenes_compra(id) ON DELETE CASCADE,
  tipo           VARCHAR(20) NOT NULL CHECK (tipo IN ('REMITO','FACTURA','OTRO')),
  numero         VARCHAR(60),
  nombre_archivo VARCHAR(200) NOT NULL,
  mime           VARCHAR(120) NOT NULL,
  tamano         INT NOT NULL,
  contenido      BYTEA NOT NULL,
  subido_por     INT NOT NULL REFERENCES usuarios(id),
  subido_en      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE movimientos ADD COLUMN IF NOT EXISTS oc_id INT REFERENCES ordenes_compra(id);

CREATE INDEX IF NOT EXISTS idx_oc_estado    ON ordenes_compra (estado);
CREATE INDEX IF NOT EXISTS idx_oc_prov      ON ordenes_compra (proveedor_id);
CREATE INDEX IF NOT EXISTS idx_ocitems_oc   ON oc_items (oc_id);
CREATE INDEX IF NOT EXISTS idx_ocarch_oc    ON oc_archivos (oc_id);
CREATE INDEX IF NOT EXISTS idx_mov_oc       ON movimientos (oc_id);

ALTER TABLE proveedores ADD COLUMN IF NOT EXISTS direccion  VARCHAR(200);
ALTER TABLE proveedores ADD COLUMN IF NOT EXISTS comentario TEXT;

-- Marcas de cargas iniciales ya realizadas
CREATE TABLE IF NOT EXISTS app_config (
  clave VARCHAR(60) PRIMARY KEY,
  valor TEXT,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Integración Fudo =====
ALTER TABLE proveedores ADD COLUMN IF NOT EXISTS fudo_id VARCHAR(20);
ALTER TABLE proveedores ADD COLUMN IF NOT EXISTS fudo_sync_en TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS idx_prov_fudo ON proveedores (fudo_id) WHERE fudo_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS sync_log (
  id            SERIAL PRIMARY KEY,
  entidad       VARCHAR(30) NOT NULL DEFAULT 'proveedores',
  origen        VARCHAR(20) NOT NULL,          -- AUTO / MANUAL / ARRANQUE
  inicio        TIMESTAMPTZ NOT NULL DEFAULT now(),
  fin           TIMESTAMPTZ,
  ok            BOOLEAN,
  leidos        INT DEFAULT 0,
  creados       INT DEFAULT 0,
  actualizados  INT DEFAULT 0,
  desactivados  INT DEFAULT 0,
  detalle       TEXT
);

ALTER TABLE productos ADD COLUMN IF NOT EXISTS fudo_id VARCHAR(20);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS fudo_sync_en TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS idx_prod_fudo ON productos (fudo_id) WHERE fudo_id IS NOT NULL;

-- ===== Consumos importados desde ventas de Fudo =====
CREATE TABLE IF NOT EXISTS consumo_importaciones (
  id             SERIAL PRIMARY KEY,
  desde          TIMESTAMPTZ NOT NULL,
  hasta          TIMESTAMPTZ NOT NULL,
  estado         VARCHAR(20) NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','CONFIRMADA','ANULADA')),
  almacen_id     INT REFERENCES almacenes(id),
  items_leidos   INT NOT NULL DEFAULT 0,
  items_cancelados INT NOT NULL DEFAULT 0,
  observacion    TEXT,
  movimiento_id  INT REFERENCES movimientos(id),
  creado_por     INT NOT NULL REFERENCES usuarios(id),
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmado_por INT REFERENCES usuarios(id),
  confirmado_en  TIMESTAMPTZ,
  CHECK (hasta > desde)
);

CREATE TABLE IF NOT EXISTS consumo_import_items (
  id              SERIAL PRIMARY KEY,
  importacion_id  INT NOT NULL REFERENCES consumo_importaciones(id) ON DELETE CASCADE,
  fudo_product_id VARCHAR(20),
  producto_id     INT REFERENCES productos(id),      -- NULL si el producto de Fudo no está en la app
  nombre_fudo     VARCHAR(200),
  cantidad_vendida NUMERIC(12,3) NOT NULL DEFAULT 0,
  cantidad        INT NOT NULL DEFAULT 0 CHECK (cantidad >= 0),  -- a consumir (editable)
  incluir         BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS idx_cii_imp ON consumo_import_items (importacion_id);
CREATE INDEX IF NOT EXISTS idx_ci_estado ON consumo_importaciones (estado, hasta);

-- ===== Stock mínimo por almacén (punto de reposición) =====
CREATE TABLE IF NOT EXISTS stock_minimos (
  almacen_id  INT NOT NULL REFERENCES almacenes(id),
  producto_id INT NOT NULL REFERENCES productos(id),
  minimo      INT NOT NULL CHECK (minimo > 0),
  PRIMARY KEY (almacen_id, producto_id)
);

-- ===== Roles configurables =====
CREATE TABLE IF NOT EXISTS roles (
  codigo      VARCHAR(30) PRIMARY KEY,
  nombre      VARCHAR(80) NOT NULL,
  descripcion TEXT,
  permisos    TEXT NOT NULL DEFAULT '',   -- claves separadas por coma
  almacenes   TEXT,                       -- ids separados por coma; NULL = todos
  sistema     BOOLEAN NOT NULL DEFAULT FALSE,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO roles (codigo, nombre, descripcion, permisos, sistema) VALUES
  ('ADMIN', 'Administrador', 'Acceso total a parametrizaciones y transacciones', '', TRUE),
  ('RECEPTOR', 'Receptor', 'Recibe, transfiere, registra consumos y atiende pedidos',
     'verStock,verPedidos,atenderPedido,verCompras,recibir,transferir,consumir,verMovimientos', TRUE),
  ('ENCARGADO', 'Encargado', 'Consulta stock y movimientos; define stock mínimo',
     'verStock,minimos,verPedidos,verCompras,verMovimientos', TRUE),
  ('REQUIRENTE', 'Requirente', 'Hace notas de pedido de transferencia', 'verPedidos,crearPedido', TRUE),
  ('PROVEEDOR', 'Proveedor', 'Portal del proveedor: solo sus pedidos y documentos', 'portalProveedor', TRUE)
ON CONFLICT (codigo) DO NOTHING;

ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_rol_check;
ALTER TABLE usuarios ALTER COLUMN rol TYPE VARCHAR(30);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuarios_rol_fk') THEN
    ALTER TABLE usuarios ADD CONSTRAINT usuarios_rol_fk FOREIGN KEY (rol) REFERENCES roles(codigo) ON UPDATE CASCADE;
  END IF;
END $$;

-- ===== Registro de accesos (solo ADMIN) =====
CREATE TABLE IF NOT EXISTS login_log (
  id          SERIAL PRIMARY KEY,
  fecha       TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id  INT REFERENCES usuarios(id),
  username    VARCHAR(120),
  evento      VARCHAR(20) NOT NULL,   -- INGRESO / FALLIDO / SALIDA
  motivo      VARCHAR(60),
  ip          VARCHAR(60),
  user_agent  VARCHAR(300)
);
CREATE INDEX IF NOT EXISTS idx_login_fecha ON login_log (fecha DESC);
CREATE INDEX IF NOT EXISTS idx_login_user ON login_log (usuario_id, fecha DESC);
DELETE FROM login_log WHERE fecha < now() - interval '400 days';

ALTER TABLE movimientos ADD COLUMN IF NOT EXISTS proveedor_id INT REFERENCES proveedores(id);
CREATE INDEX IF NOT EXISTS idx_mov_prov ON movimientos (proveedor_id);

-- Gestión de stock: si es FALSE el producto solo existe en el maestro (no se transacciona)
ALTER TABLE productos ADD COLUMN IF NOT EXISTS gestion_stock BOOLEAN NOT NULL DEFAULT TRUE;

-- ===== Producción =====
ALTER TABLE productos ADD COLUMN IF NOT EXISTS gestion_produccion BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS recetas (
  producto_id  INT PRIMARY KEY REFERENCES productos(id) ON DELETE CASCADE,
  rendimiento  INT NOT NULL DEFAULT 1 CHECK (rendimiento > 0),   -- unidades que rinde una tanda
  instrucciones TEXT,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS receta_insumos (
  producto_id INT NOT NULL REFERENCES recetas(producto_id) ON DELETE CASCADE,
  insumo_id   INT NOT NULL REFERENCES productos(id),
  cantidad    INT NOT NULL CHECK (cantidad > 0),                  -- por tanda
  PRIMARY KEY (producto_id, insumo_id),
  CHECK (producto_id <> insumo_id)
);
ALTER TABLE movimientos DROP CONSTRAINT IF EXISTS movimientos_tipo_check;
ALTER TABLE movimientos ADD CONSTRAINT movimientos_tipo_check CHECK (tipo IN ('RECEPCION','TRANSFERENCIA','CONSUMO','AJUSTE','PRODUCCION'));

-- ===== Personal: solicitudes de empleados =====
INSERT INTO roles (codigo, nombre, descripcion, permisos, sistema) VALUES
  ('EMPLEADO', 'Empleado', 'Pide adelantos de sueldo, vacaciones y licencias y ve sus horas', 'solicitudes,misHoras', TRUE)
ON CONFLICT (codigo) DO NOTHING;
-- Una sola vez: el rol Empleado existente pasa a ver "Mis horas"
UPDATE roles SET permisos = permisos || ',misHoras', descripcion = 'Pide adelantos de sueldo, vacaciones y licencias y ve sus horas'
 WHERE codigo = 'EMPLEADO' AND (',' || permisos || ',') NOT LIKE '%,misHoras,%'
   AND NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'rol_empleado_mis_horas');
INSERT INTO app_config (clave, valor) VALUES ('rol_empleado_mis_horas', '1') ON CONFLICT (clave) DO NOTHING;

CREATE TABLE IF NOT EXISTS solicitudes (
  id             SERIAL PRIMARY KEY,
  usuario_id     INT NOT NULL REFERENCES usuarios(id),
  tipo           VARCHAR(20) NOT NULL CHECK (tipo IN ('ADELANTO','VACACIONES','EXAMEN','ENFERMEDAD','MATRIMONIO','NACIMIENTO','FALLECIMIENTO','MUDANZA','TRAMITE','OTRO')),
  desde          DATE,
  hasta          DATE,
  dias           INT,
  monto          NUMERIC(12,2),
  monto_aprobado NUMERIC(12,2),
  motivo         TEXT,
  estado         VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','APROBADA','RECHAZADA','CANCELADA')),
  respuesta      TEXT,
  resuelto_por   INT REFERENCES usuarios(id),
  resuelto_en    TIMESTAMPTZ,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (hasta IS NULL OR desde IS NULL OR hasta >= desde)
);
CREATE INDEX IF NOT EXISTS idx_sol_usuario ON solicitudes (usuario_id, creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_sol_estado ON solicitudes (estado);

CREATE TABLE IF NOT EXISTS solicitud_archivos (
  id             SERIAL PRIMARY KEY,
  solicitud_id   INT NOT NULL REFERENCES solicitudes(id) ON DELETE CASCADE,
  nombre_archivo VARCHAR(200) NOT NULL,
  mime           VARCHAR(120) NOT NULL,
  tamano         INT NOT NULL,
  contenido      BYTEA NOT NULL,
  subido_por     INT NOT NULL REFERENCES usuarios(id),
  subido_en      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_solarch ON solicitud_archivos (solicitud_id);

-- ===== CrossChex Cloud (reloj de asistencia) =====
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS legajo VARCHAR(30);   -- N° de empleado en el reloj (workno)
CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_legajo ON usuarios (legajo) WHERE legajo IS NOT NULL AND legajo <> '';
CREATE TABLE IF NOT EXISTS fichadas (
  id          SERIAL PRIMARY KEY,
  workno      VARCHAR(30) NOT NULL,
  nombre      VARCHAR(150),
  checktime   TIMESTAMPTZ NOT NULL,
  checktype   INT,
  device_sn   VARCHAR(60) NOT NULL DEFAULT '',
  device_name VARCHAR(120),
  importado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workno, checktime, device_sn)
);
CREATE INDEX IF NOT EXISTS idx_fichadas_time ON fichadas (checktime);
CREATE INDEX IF NOT EXISTS idx_fichadas_workno ON fichadas (workno, checktime);

-- ===== Limpieza única de datos de prueba (pedido del 25/11/2026) =====
-- Borra notas de pedido, pedidos a proveedores, movimientos (recepción, transferencia, consumo,
-- producción, ajuste), importaciones de consumos de Fudo y solicitudes del personal; deja el stock en cero.
-- Se ejecuta una sola vez (marca en app_config). No toca productos, proveedores, usuarios, roles,
-- almacenes, mínimos, recetas ni fichadas del reloj.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'limpieza_transacciones_20261125') THEN
    TRUNCATE consumo_import_items, consumo_importaciones, movimiento_items, movimientos,
             pedido_items, pedidos, oc_archivos, oc_items, ordenes_compra,
             solicitud_archivos, solicitudes, stock RESTART IDENTITY;
    INSERT INTO app_config (clave, valor) VALUES ('limpieza_transacciones_20261125', now()::text);
    RAISE NOTICE 'Limpieza de transacciones realizada';
  END IF;
END $$;

-- ===== Sucursales y programación de días de trabajo =====
CREATE TABLE IF NOT EXISTS sucursales (
  id         SERIAL PRIMARY KEY,
  nombre     VARCHAR(80) NOT NULL UNIQUE,
  direccion  VARCHAR(200),
  activo     BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'seed_sucursales') THEN
    INSERT INTO sucursales (nombre) VALUES ('VINILO BAR'), ('VINILO GALPON') ON CONFLICT (nombre) DO NOTHING;
    INSERT INTO app_config (clave, valor) VALUES ('seed_sucursales', '1');
  END IF;
END $$;

-- Un empleado puede estar en una o varias sucursales
CREATE TABLE IF NOT EXISTS usuario_sucursales (
  usuario_id  INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  PRIMARY KEY (usuario_id, sucursal_id)
);

-- Días calendario programados para trabajar (sin fila = no trabaja / franco)
CREATE TABLE IF NOT EXISTS programacion (
  id          SERIAL PRIMARY KEY,
  usuario_id  INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  sucursal_id INT NOT NULL REFERENCES sucursales(id),
  fecha       DATE NOT NULL,
  hora_desde  TIME,
  hora_hasta  TIME,
  nota        VARCHAR(200),
  creado_por  INT REFERENCES usuarios(id),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, fecha, sucursal_id)
);
CREATE INDEX IF NOT EXISTS programacion_fecha_idx ON programacion (fecha);

-- ===== Eventos (fiesta, show, privado…) con el personal asignado =====
CREATE TABLE IF NOT EXISTS eventos (
  id          SERIAL PRIMARY KEY,
  nombre      VARCHAR(120) NOT NULL,
  sucursal_id INT NOT NULL REFERENCES sucursales(id),
  fecha       DATE NOT NULL,
  hora_desde  TIME,
  hora_hasta  TIME,
  descripcion VARCHAR(500),
  creado_por  INT REFERENCES usuarios(id),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS eventos_fecha_idx ON eventos (fecha);
-- El personal de un evento se guarda como días programados vinculados al evento
ALTER TABLE programacion ADD COLUMN IF NOT EXISTS evento_id INT REFERENCES eventos(id) ON DELETE CASCADE;

-- Limpieza única de la programación cargada en pruebas (pedido del 25/11/2026). No toca sucursales ni asignaciones.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'limpieza_programacion_20261125') THEN
    DELETE FROM programacion;
    DELETE FROM eventos;
    INSERT INTO app_config (clave, valor) VALUES ('limpieza_programacion_20261125', now()::text);
  END IF;
END $$;

-- ===== Avisos por WhatsApp (WhatsApp Cloud API de Meta) =====
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS telefono VARCHAR(30);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS whatsapp_ok BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE proveedores ADD COLUMN IF NOT EXISTS whatsapp_ok BOOLEAN NOT NULL DEFAULT TRUE;
CREATE TABLE IF NOT EXISTS notificaciones (
  id           SERIAL PRIMARY KEY,
  canal        VARCHAR(20) NOT NULL DEFAULT 'WHATSAPP',
  evento       VARCHAR(40) NOT NULL,
  referencia   VARCHAR(60),
  usuario_id   INT REFERENCES usuarios(id) ON DELETE SET NULL,
  proveedor_id INT REFERENCES proveedores(id) ON DELETE SET NULL,
  destinatario VARCHAR(150),
  telefono     VARCHAR(30),
  plantilla    VARCHAR(80),
  parametros   TEXT,
  texto        TEXT,
  estado       VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','ENVIADA','ERROR','OMITIDA')),
  detalle      TEXT,
  mensaje_id   VARCHAR(120),
  intentos     INT NOT NULL DEFAULT 0,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  enviado_en   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS notificaciones_creado_idx ON notificaciones (creado_en DESC);

-- ===== Conteo de inventario desde el celular =====
ALTER TABLE productos ADD COLUMN IF NOT EXISTS codigo_barras VARCHAR(40);
CREATE UNIQUE INDEX IF NOT EXISTS productos_codigo_barras_uq ON productos (codigo_barras) WHERE codigo_barras IS NOT NULL;
CREATE TABLE IF NOT EXISTS conteos (
  id            SERIAL PRIMARY KEY,
  almacen_id    INT NOT NULL REFERENCES almacenes(id),
  estado        VARCHAR(20) NOT NULL DEFAULT 'EN_CURSO' CHECK (estado IN ('EN_CURSO','APLICADO','ANULADO')),
  categoria     VARCHAR(80),                       -- NULL = todos los productos con gestión de stock
  ciego         BOOLEAN NOT NULL DEFAULT TRUE,     -- quien cuenta no ve el stock del sistema
  observacion   TEXT,
  creado_por    INT NOT NULL REFERENCES usuarios(id),
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  cerrado_por   INT REFERENCES usuarios(id),
  cerrado_en    TIMESTAMPTZ,
  no_contados   VARCHAR(10),                       -- MANTENER | CERO (al aplicar)
  movimiento_id INT REFERENCES movimientos(id)
);
-- Un conteo en curso por almacén y rubro (se pueden abrir varios a la vez si son de rubros distintos)
DROP INDEX IF EXISTS conteos_uno_en_curso;
CREATE UNIQUE INDEX IF NOT EXISTS conteos_en_curso_rubro ON conteos (almacen_id, coalesce(categoria, '')) WHERE estado = 'EN_CURSO';
CREATE TABLE IF NOT EXISTS conteo_items (
  conteo_id   INT NOT NULL REFERENCES conteos(id) ON DELETE CASCADE,
  producto_id INT NOT NULL REFERENCES productos(id),
  cantidad    INT NOT NULL CHECK (cantidad >= 0),
  contado_por INT REFERENCES usuarios(id),
  contado_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conteo_id, producto_id)
);
-- Una sola vez: quien ya podía ajustar inventario también puede contar
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'permiso_contar') THEN
    UPDATE roles SET permisos = permisos || ',contar' WHERE (',' || permisos || ',') LIKE '%,ajustar,%' AND (',' || permisos || ',') NOT LIKE '%,contar,%';
    INSERT INTO app_config (clave, valor) VALUES ('permiso_contar', '1');
  END IF;
END $$;

-- Limpieza única (pedido del 25/11/2026): conteos de prueba y la solicitud de vacaciones de Nico Aguilar
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'limpieza_conteos_solicitud_20261125') THEN
    DELETE FROM conteos WHERE movimiento_id IS NULL;   -- ninguno fue aplicado: no hay stock que revertir
    DELETE FROM solicitudes s USING usuarios u
     WHERE u.id = s.usuario_id AND u.nombre = 'Nico Aguilar' AND s.tipo = 'VACACIONES' AND s.desde = DATE '2026-12-01' AND s.hasta = DATE '2026-12-08';
    INSERT INTO app_config (clave, valor) VALUES ('limpieza_conteos_solicitud_20261125', now()::text);
  END IF;
END $$;

-- ===== Notificaciones push (Web Push) =====
CREATE TABLE IF NOT EXISTS push_suscripciones (
  id          SERIAL PRIMARY KEY,
  usuario_id  INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  endpoint    TEXT NOT NULL UNIQUE,
  p256dh      VARCHAR(200) NOT NULL,
  auth        VARCHAR(100) NOT NULL,
  dispositivo VARCHAR(200),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  ultimo_ok   TIMESTAMPTZ,
  fallos      INT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS push_programadas (
  id           SERIAL PRIMARY KEY,
  titulo       VARCHAR(80) NOT NULL,
  mensaje      VARCHAR(300) NOT NULL,
  link         VARCHAR(120),
  roles        TEXT NOT NULL DEFAULT '',        -- códigos de rol separados por coma ('' = todos)
  dias         VARCHAR(20) NOT NULL,            -- 0=domingo … 6=sábado, separados por coma
  hora         VARCHAR(5) NOT NULL,             -- HH:MM (hora de Argentina)
  activo       BOOLEAN NOT NULL DEFAULT TRUE,
  creado_por   INT REFERENCES usuarios(id),
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ultimo_envio TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS push_envios (
  id            SERIAL PRIMARY KEY,
  programada_id INT REFERENCES push_programadas(id) ON DELETE SET NULL,
  origen        VARCHAR(20) NOT NULL,           -- PROGRAMADA | MANUAL | PRUEBA
  titulo        VARCHAR(80),
  mensaje       VARCHAR(300),
  roles         TEXT,
  usuarios      INT NOT NULL DEFAULT 0,
  dispositivos  INT NOT NULL DEFAULT 0,
  enviados      INT NOT NULL DEFAULT 0,
  fallidos      INT NOT NULL DEFAULT 0,
  sin_activar   INT NOT NULL DEFAULT 0,         -- usuarios del rol sin notificaciones activadas
  enviado_por   INT REFERENCES usuarios(id),
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Checklist de apertura y cierre =====
CREATE TABLE IF NOT EXISTS checklist_plantillas (
  id          SERIAL PRIMARY KEY,
  nombre      VARCHAR(80) NOT NULL,
  tipo        VARCHAR(20) NOT NULL DEFAULT 'OTRO' CHECK (tipo IN ('APERTURA','CIERRE','OTRO')),
  sucursal_id INT REFERENCES sucursales(id),     -- NULL = todas las sucursales
  hora_limite VARCHAR(5),                        -- HH:MM: después de esa hora el panel lo marca urgente
  activo      BOOLEAN NOT NULL DEFAULT TRUE,
  orden       INT NOT NULL DEFAULT 0,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS checklist_items (
  id           SERIAL PRIMARY KEY,
  plantilla_id INT NOT NULL REFERENCES checklist_plantillas(id) ON DELETE CASCADE,
  seccion      VARCHAR(60),
  texto        VARCHAR(200) NOT NULL,
  orden        INT NOT NULL DEFAULT 0,
  tipo_valor   VARCHAR(10) CHECK (tipo_valor IN ('NUMERO','TEXTO')),
  unidad       VARCHAR(20),
  obligatorio  BOOLEAN NOT NULL DEFAULT TRUE,
  activo       BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS checklist_registros (
  id             SERIAL PRIMARY KEY,
  plantilla_id   INT NOT NULL REFERENCES checklist_plantillas(id),
  sucursal_id    INT NOT NULL REFERENCES sucursales(id),
  jornada        DATE NOT NULL,
  estado         VARCHAR(20) NOT NULL DEFAULT 'EN_CURSO' CHECK (estado IN ('EN_CURSO','COMPLETO')),
  iniciado_por   INT REFERENCES usuarios(id),
  iniciado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  completado_por INT REFERENCES usuarios(id),
  completado_en  TIMESTAMPTZ,
  observacion    TEXT,
  UNIQUE (plantilla_id, sucursal_id, jornada)
);
CREATE TABLE IF NOT EXISTS checklist_respuestas (
  registro_id INT NOT NULL REFERENCES checklist_registros(id) ON DELETE CASCADE,
  item_id     INT NOT NULL REFERENCES checklist_items(id),
  hecho       BOOLEAN NOT NULL DEFAULT FALSE,
  valor       VARCHAR(60),
  nota        VARCHAR(300),
  usuario_id  INT REFERENCES usuarios(id),
  hecho_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (registro_id, item_id)
);
DO $$
DECLARE ap INT; ci INT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'seed_checklist') THEN
    INSERT INTO checklist_plantillas (nombre, tipo, hora_limite, orden) VALUES ('Apertura', 'APERTURA', '20:00', 1) RETURNING id INTO ap;
    INSERT INTO checklist_items (plantilla_id, seccion, texto, orden, tipo_valor, unidad, obligatorio) VALUES
      (ap, 'Salón', 'Encender luces, música y cartel', 1, NULL, NULL, TRUE),
      (ap, 'Salón', 'Salón, mesas y sillas limpias y en su lugar', 2, NULL, NULL, TRUE),
      (ap, 'Salón', 'Baños limpios y con papel, jabón y toallas', 3, NULL, NULL, TRUE),
      (ap, 'Barra', 'Temperatura de heladeras de barra', 4, 'NUMERO', '°C', TRUE),
      (ap, 'Barra', 'Reponer bebidas en heladeras', 5, NULL, NULL, TRUE),
      (ap, 'Barra', 'Hielo cargado', 6, NULL, NULL, TRUE),
      (ap, 'Barra', 'Cristalería y vajilla limpias', 7, NULL, NULL, TRUE),
      (ap, 'Cocina', 'Temperatura de cámara / heladera de cocina', 8, 'NUMERO', '°C', TRUE),
      (ap, 'Cocina', 'Temperatura del freezer', 9, 'NUMERO', '°C', TRUE),
      (ap, 'Cocina', 'Encender equipos (horno, freidora, plancha)', 10, NULL, NULL, TRUE),
      (ap, 'Cocina', 'Mise en place lista', 11, NULL, NULL, TRUE),
      (ap, 'Cocina', 'Revisar vencimientos de productos abiertos', 12, NULL, NULL, TRUE),
      (ap, 'Caja', 'Cambio inicial en caja', 13, 'NUMERO', '$', TRUE),
      (ap, 'Caja', 'Fudo y posnet funcionando', 14, NULL, NULL, TRUE),
      (ap, 'Caja', 'Revisar reservas y eventos del día', 15, NULL, NULL, FALSE);
    INSERT INTO checklist_plantillas (nombre, tipo, hora_limite, orden) VALUES ('Cierre', 'CIERRE', '05:00', 2) RETURNING id INTO ci;
    INSERT INTO checklist_items (plantilla_id, seccion, texto, orden, tipo_valor, unidad, obligatorio) VALUES
      (ci, 'Caja', 'Cerrar caja en Fudo', 1, NULL, NULL, TRUE),
      (ci, 'Caja', 'Efectivo contado', 2, 'NUMERO', '$', TRUE),
      (ci, 'Caja', 'Efectivo guardado en caja fuerte', 3, NULL, NULL, TRUE),
      (ci, 'Cocina', 'Alimentos guardados, tapados y rotulados con fecha', 4, NULL, NULL, TRUE),
      (ci, 'Cocina', 'Temperatura de cámara / heladera de cocina', 5, 'NUMERO', '°C', TRUE),
      (ci, 'Cocina', 'Hornos, freidoras, plancha y gas apagados', 6, NULL, NULL, TRUE),
      (ci, 'Cocina', 'Cocina y equipos limpios', 7, NULL, NULL, TRUE),
      (ci, 'Barra', 'Barra y cristalería limpias', 8, NULL, NULL, TRUE),
      (ci, 'Barra', 'Temperatura de heladeras de barra', 9, 'NUMERO', '°C', TRUE),
      (ci, 'Barra', 'Botellas abiertas tapadas y guardadas', 10, NULL, NULL, TRUE),
      (ci, 'Salón', 'Salón y baños limpios', 11, NULL, NULL, TRUE),
      (ci, 'Salón', 'Basura y reciclables afuera', 12, NULL, NULL, TRUE),
      (ci, 'Salón', 'Luces, aire, música y cartel apagados', 13, NULL, NULL, TRUE),
      (ci, 'Salón', 'Puertas y ventanas cerradas, alarma activada', 14, NULL, NULL, TRUE),
      (ci, 'Salón', 'Novedades para el turno siguiente', 15, 'TEXTO', NULL, FALSE);
    -- Quien atiende el local completa los checklists
    UPDATE roles SET permisos = permisos || ',checklist' WHERE codigo IN ('EMPLEADO','ENCARGADO') AND (',' || permisos || ',') NOT LIKE '%,checklist,%';
    INSERT INTO app_config (clave, valor) VALUES ('seed_checklist', '1');
  END IF;
END $$;

-- Avisos del administrador que aparecen en el Panel de los usuarios
CREATE TABLE IF NOT EXISTS avisos (
  id          SERIAL PRIMARY KEY,
  titulo      VARCHAR(120) NOT NULL,
  mensaje     TEXT NOT NULL,
  tipo        VARCHAR(12) NOT NULL DEFAULT 'INFO',      -- INFO | IMPORTANTE | URGENTE
  roles       TEXT NOT NULL DEFAULT '',                 -- CSV de códigos de rol ('' = todos)
  sucursales  TEXT NOT NULL DEFAULT '',                 -- CSV de ids de sucursal ('' = todas)
  desde       TIMESTAMPTZ NOT NULL DEFAULT now(),
  hasta       TIMESTAMPTZ,                              -- NULL = sin vencimiento
  activo      BOOLEAN NOT NULL DEFAULT TRUE,
  push        BOOLEAN NOT NULL DEFAULT FALSE,
  creado_por  INT REFERENCES usuarios(id),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS avisos_leidos (
  aviso_id   INT NOT NULL REFERENCES avisos(id) ON DELETE CASCADE,
  usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  leido_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (aviso_id, usuario_id)
);

-- Juego QR "Pizzaiolo de la Noche": partidas de los comensales
CREATE TABLE IF NOT EXISTS juego_partidas (
  id           SERIAL PRIMARY KEY,
  token        VARCHAR(48) NOT NULL UNIQUE,
  sucursal_id  INT REFERENCES sucursales(id) ON DELETE SET NULL,
  mesa         INT,
  nombre       VARCHAR(20) NOT NULL,
  jornada      DATE NOT NULL,
  estado       VARCHAR(10) NOT NULL DEFAULT 'JUGANDO',   -- JUGANDO | TERMINADA
  preguntas    TEXT NOT NULL DEFAULT '[]',                -- índices correctos (no se mandan al celular)
  puntos       INT NOT NULL DEFAULT 0,
  r1 INT, r2 INT, r3 INT,
  ip           VARCHAR(64),
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  terminado_en TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS juego_partidas_rank ON juego_partidas (sucursal_id, jornada, estado, puntos DESC);

-- Una sola vez: quien ya podía ajustar inventario también puede cerrar (aplicar/anular) cualquier conteo
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'permiso_cerrar_conteo') THEN
    UPDATE roles SET permisos = permisos || ',cerrarConteo' WHERE (',' || permisos || ',') LIKE '%,ajustar,%' AND (',' || permisos || ',') NOT LIKE '%,cerrarConteo,%';
    INSERT INTO app_config (clave, valor) VALUES ('permiso_cerrar_conteo', '1');
  END IF;
END $$;

-- Almacenes por sucursal (NULL = compartido entre sucursales, p. ej. CENTRAL)
ALTER TABLE almacenes ADD COLUMN IF NOT EXISTS sucursal_id INT REFERENCES sucursales(id) ON DELETE SET NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'almacenes_sucursal') THEN
    UPDATE almacenes a SET sucursal_id = (SELECT id FROM sucursales WHERE nombre ILIKE '%BAR%' ORDER BY id LIMIT 1) WHERE a.sucursal_id IS NULL AND a.nombre ILIKE '%BAR%';
    UPDATE almacenes a SET sucursal_id = (SELECT id FROM sucursales WHERE nombre ILIKE '%GALP%' ORDER BY id LIMIT 1) WHERE a.sucursal_id IS NULL AND a.nombre ILIKE '%GALP%';
    INSERT INTO app_config (clave, valor) VALUES ('almacenes_sucursal', '1');
  END IF;
END $$;

-- Productos por sucursal (un producto puede estar en una o en las dos) y vínculo con el Fudo de VINILO BAR
CREATE TABLE IF NOT EXISTS producto_sucursales (
  producto_id INT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  PRIMARY KEY (producto_id, sucursal_id)
);
CREATE INDEX IF NOT EXISTS idx_prod_suc_suc ON producto_sucursales (sucursal_id);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS fudo_bar_id VARCHAR(20);
CREATE UNIQUE INDEX IF NOT EXISTS idx_prod_fudo_bar ON productos (fudo_bar_id) WHERE fudo_bar_id IS NOT NULL;
ALTER TABLE consumo_importaciones ADD COLUMN IF NOT EXISTS cuenta VARCHAR(10) NOT NULL DEFAULT 'galpon';
-- Una sola vez: los productos que vienen del Fudo del Galpón quedan en VINILO GALPON
DO $$
DECLARE g INT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'productos_sucursal_galpon') THEN
    SELECT id INTO g FROM sucursales WHERE nombre ILIKE '%GALP%' ORDER BY id LIMIT 1;
    IF g IS NOT NULL THEN
      INSERT INTO producto_sucursales (producto_id, sucursal_id) SELECT id, g FROM productos WHERE fudo_id IS NOT NULL ON CONFLICT DO NOTHING;
    END IF;
    INSERT INTO app_config (clave, valor) VALUES ('productos_sucursal_galpon', '1');
  END IF;
END $$;

-- Consumo del personal: cliente de Fudo (cuenta corriente) de cada empleado, por cuenta de Fudo (galpon / bar)
CREATE TABLE IF NOT EXISTS usuario_fudo_clientes (
  usuario_id     INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  cuenta         VARCHAR(10) NOT NULL,
  cliente_id     VARCHAR(20) NOT NULL,
  cliente_nombre VARCHAR(200),
  PRIMARY KEY (cuenta, cliente_id)
);
CREATE INDEX IF NOT EXISTS idx_ufc_usuario ON usuario_fudo_clientes (usuario_id);
ALTER TABLE consumo_import_items ADD COLUMN IF NOT EXISTS usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL;
-- Detalle por venta de lo consumido por cada empleado (para "Mis consumos")
CREATE TABLE IF NOT EXISTS consumos_personal (
  id              SERIAL PRIMARY KEY,
  importacion_id  INT NOT NULL REFERENCES consumo_importaciones(id) ON DELETE CASCADE,
  usuario_id      INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  cuenta          VARCHAR(10) NOT NULL,
  venta_id        VARCHAR(30),
  fecha           TIMESTAMPTZ NOT NULL,
  fudo_product_id VARCHAR(20),
  producto_id     INT REFERENCES productos(id) ON DELETE SET NULL,
  nombre          VARCHAR(200),
  cantidad        NUMERIC(12,3) NOT NULL DEFAULT 0,
  importe         NUMERIC(14,2)
);
CREATE INDEX IF NOT EXISTS idx_cp_usuario ON consumos_personal (usuario_id, fecha);
CREATE INDEX IF NOT EXISTS idx_cp_imp ON consumos_personal (importacion_id);
-- Carga inicial del consumo del personal (sin importación asociada: no mueve stock)
ALTER TABLE consumos_personal ALTER COLUMN importacion_id DROP NOT NULL;
-- Precio de lista (sin descuento); importe queda con el descuento de la venta de Fudo aplicado
ALTER TABLE consumos_personal ADD COLUMN IF NOT EXISTS importe_lista NUMERIC(14,2);
-- Corrección (una vez): el price de los ítems de Fudo es el total de la línea; antes se multiplicaba por la cantidad
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'cp_importe_total_linea') THEN
    UPDATE consumos_personal SET importe = round(importe / cantidad, 2) WHERE importe IS NOT NULL AND cantidad > 0;
    INSERT INTO app_config (clave, valor) VALUES ('cp_importe_total_linea', '1');
  END IF;
END $$;

-- ===== VINILOS (fidelidad, común a todas las sucursales) =====
CREATE TABLE IF NOT EXISTS coins_clientes (
  id          SERIAL PRIMARY KEY,
  codigo      VARCHAR(12) NOT NULL UNIQUE,          -- va en el QR personal
  token       VARCHAR(64) NOT NULL UNIQUE,          -- sesión del celular del cliente
  nombre      VARCHAR(80) NOT NULL,
  celular     VARCHAR(20) NOT NULL UNIQUE,
  dni         VARCHAR(15),
  email       VARCHAR(120),
  nacimiento  DATE,
  pin_hash    VARCHAR(200) NOT NULL,
  activo      BOOLEAN NOT NULL DEFAULT TRUE,
  bono_cumple INT,                                  -- año del último bono de cumpleaños
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS coins_movimientos (
  id          SERIAL PRIMARY KEY,
  cliente_id  INT NOT NULL REFERENCES coins_clientes(id) ON DELETE CASCADE,
  tipo        VARCHAR(12) NOT NULL CHECK (tipo IN ('CONSUMO','BONO','CANJE','DEVOLUCION','AJUSTE','ANULACION')),
  coins       INT NOT NULL,
  monto       NUMERIC(14,2),
  sucursal_id INT REFERENCES sucursales(id),
  venta_suc VARCHAR(10),
  venta_num  VARCHAR(30),
  detalle     VARCHAR(200),
  usuario_id  INT REFERENCES usuarios(id),
  anulado     BOOLEAN NOT NULL DEFAULT FALSE,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cm_cliente ON coins_movimientos (cliente_id, creado_en);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cm_venta ON coins_movimientos (venta_suc, venta_num) WHERE venta_num IS NOT NULL AND tipo = 'CONSUMO' AND NOT anulado;
CREATE TABLE IF NOT EXISTS coins_premios (
  id          SERIAL PRIMARY KEY,
  nombre      VARCHAR(80) NOT NULL,
  descripcion VARCHAR(250),
  emoji       VARCHAR(8),
  costo       INT NOT NULL CHECK (costo > 0),
  tipo        VARCHAR(12) NOT NULL DEFAULT 'PRODUCTO' CHECK (tipo IN ('PORCENTAJE','MONTO','PRODUCTO')),
  valor       NUMERIC(12,2),
  nivel_min   INT NOT NULL DEFAULT 0,               -- índice del nivel mínimo para canjearlo
  sucursal_id INT REFERENCES sucursales(id),        -- NULL = ambas
  activo      BOOLEAN NOT NULL DEFAULT TRUE,
  orden       INT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS coins_cupones (
  id          SERIAL PRIMARY KEY,
  codigo      VARCHAR(10) NOT NULL UNIQUE,
  cliente_id  INT NOT NULL REFERENCES coins_clientes(id) ON DELETE CASCADE,
  premio_id   INT REFERENCES coins_premios(id) ON DELETE SET NULL,
  premio      VARCHAR(120) NOT NULL,
  costo       INT NOT NULL,
  estado      VARCHAR(10) NOT NULL DEFAULT 'VIGENTE' CHECK (estado IN ('VIGENTE','USADO','VENCIDO','ANULADO')),
  vence       TIMESTAMPTZ NOT NULL,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  usado_en    TIMESTAMPTZ,
  usado_por   INT REFERENCES usuarios(id),
  sucursal_id INT REFERENCES sucursales(id)
);
CREATE INDEX IF NOT EXISTS idx_cc_cliente ON coins_cupones (cliente_id, estado);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'seed_coins') THEN
    INSERT INTO coins_premios (nombre, descripcion, emoji, costo, tipo, valor, nivel_min, orden) VALUES
      ('Fernet de la casa', 'Un fernet con coca de regalo', '🥃', 150, 'PRODUCTO', NULL, 0, 1),
      ('10% de descuento', '10% en tu próxima cuenta', '🏷️', 200, 'PORCENTAJE', 10, 0, 2),
      ('Pizza Margherita', 'Una pizza margherita de regalo', '🍕', 400, 'PRODUCTO', NULL, 0, 3),
      ('$ 15.000 de descuento', 'Descuento fijo en tu cuenta', '💸', 600, 'MONTO', 15000, 1, 4);
    INSERT INTO app_config (clave, valor) VALUES ('seed_coins', '1');
  END IF;
END $$;

-- Ingredientes (insumos) traídos de Fudo: quedan en el maestro de productos con tipo INGREDIENTE
ALTER TABLE productos ADD COLUMN IF NOT EXISTS tipo VARCHAR(12) NOT NULL DEFAULT 'PRODUCTO';
ALTER TABLE productos ADD COLUMN IF NOT EXISTS costo NUMERIC(14,2);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS fudo_ing_id VARCHAR(20);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS fudo_bar_ing_id VARCHAR(20);
CREATE INDEX IF NOT EXISTS productos_fudo_ing_idx ON productos (fudo_ing_id);
CREATE INDEX IF NOT EXISTS productos_fudo_bar_ing_idx ON productos (fudo_bar_ing_id);

-- Descripción de producto (se publica en Fudo, en el GALPON y en el BAR)
ALTER TABLE productos ADD COLUMN IF NOT EXISTS descripcion TEXT;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS descripcion_pendiente BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS descripcion_error TEXT;

-- =====================================================================
-- ===== POS propio (ventas, mozos, cocina, cajas, cuentas corrientes, factura ARCA) =====
-- =====================================================================
-- Precio de venta de cada producto en cada sucursal (se trae de Fudo y se puede editar)
CREATE TABLE IF NOT EXISTS producto_precios (
  producto_id    INT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  sucursal_id    INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  precio         NUMERIC(14,2) NOT NULL CHECK (precio >= 0),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (producto_id, sucursal_id)
);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS iva NUMERIC(5,2) NOT NULL DEFAULT 21;
ALTER TABLE productos ADD COLUMN IF NOT EXISTS pos_estacion VARCHAR(10);          -- COCINA / BARRA / NINGUNA; NULL = según la categoría
ALTER TABLE productos ADD COLUMN IF NOT EXISTS pos_visible BOOLEAN NOT NULL DEFAULT TRUE;

-- Categorías en el POS: orden, color y a qué estación va la comanda
CREATE TABLE IF NOT EXISTS pos_categorias (
  categoria VARCHAR(80) PRIMARY KEY,
  estacion  VARCHAR(10) NOT NULL DEFAULT 'COCINA' CHECK (estacion IN ('COCINA','BARRA','NINGUNA')),
  orden     INT NOT NULL DEFAULT 100,
  color     VARCHAR(9),
  visible   BOOLEAN NOT NULL DEFAULT TRUE
);

-- Configuración del POS por sucursal
CREATE TABLE IF NOT EXISTS pos_config (
  sucursal_id        INT PRIMARY KEY REFERENCES sucursales(id) ON DELETE CASCADE,
  almacen_id         INT REFERENCES almacenes(id),
  descuenta_stock    BOOLEAN NOT NULL DEFAULT FALSE,     -- cada venta cobrada descuenta del almacén del local
  arca_cuit          VARCHAR(11),
  arca_pv            INT,
  arca_condicion     VARCHAR(10) NOT NULL DEFAULT 'RI' CHECK (arca_condicion IN ('RI','MONO','EXENTO')),
  arca_razon_social  VARCHAR(120),
  arca_domicilio     VARCHAR(200),
  arca_iibb          VARCHAR(40),
  arca_inicio_act    DATE,
  arca_produccion    BOOLEAN NOT NULL DEFAULT FALSE,     -- FALSE = homologación (pruebas)
  facturar           VARCHAR(10) NOT NULL DEFAULT 'PREGUNTAR' CHECK (facturar IN ('NO','PREGUNTAR','SIEMPRE')),
  propina_sugerida   INT NOT NULL DEFAULT 10,
  ticket_pie         TEXT,
  impresion_token    VARCHAR(64),
  actualizado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pos_mesas (
  id          SERIAL PRIMARY KEY,
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  sector      VARCHAR(40) NOT NULL DEFAULT 'Salón',
  nombre      VARCHAR(20) NOT NULL,
  x           NUMERIC(6,2) NOT NULL DEFAULT 10,     -- posición en % del plano
  y           NUMERIC(6,2) NOT NULL DEFAULT 10,
  forma       VARCHAR(6) NOT NULL DEFAULT 'CUAD' CHECK (forma IN ('CUAD','RED','RECT')),
  capacidad   INT NOT NULL DEFAULT 4,
  activa      BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS idx_pos_mesas_suc ON pos_mesas (sucursal_id);

CREATE TABLE IF NOT EXISTS pos_cajas (
  id          SERIAL PRIMARY KEY,
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  nombre      VARCHAR(40) NOT NULL,
  activa      BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS pos_turnos (
  id           SERIAL PRIMARY KEY,
  caja_id      INT NOT NULL REFERENCES pos_cajas(id),
  sucursal_id  INT NOT NULL REFERENCES sucursales(id),
  estado       VARCHAR(8) NOT NULL DEFAULT 'ABIERTO' CHECK (estado IN ('ABIERTO','CERRADO')),
  fondo        NUMERIC(14,2) NOT NULL DEFAULT 0,
  abierto_por  INT NOT NULL REFERENCES usuarios(id),
  abierto_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  cerrado_por  INT REFERENCES usuarios(id),
  cerrado_en   TIMESTAMPTZ,
  esperado     JSONB,
  declarado    JSONB,
  diferencia   NUMERIC(14,2),
  notas        TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_turno_abierto ON pos_turnos (caja_id) WHERE estado = 'ABIERTO';

CREATE TABLE IF NOT EXISTS pos_medios (
  id      SERIAL PRIMARY KEY,
  nombre  VARCHAR(40) NOT NULL UNIQUE,
  tipo    VARCHAR(16) NOT NULL CHECK (tipo IN ('EFECTIVO','DEBITO','CREDITO','QR','TRANSFERENCIA','CUENTA_CORRIENTE','OTRO')),
  activo  BOOLEAN NOT NULL DEFAULT TRUE,
  orden   INT NOT NULL DEFAULT 10
);
INSERT INTO pos_medios (nombre, tipo, orden) VALUES ('Efectivo','EFECTIVO',1), ('Débito','DEBITO',2), ('Crédito','CREDITO',3),
  ('Mercado Pago QR','QR',4), ('Transferencia','TRANSFERENCIA',5), ('Cuenta corriente','CUENTA_CORRIENTE',6)
ON CONFLICT (nombre) DO NOTHING;

CREATE TABLE IF NOT EXISTS pos_clientes (
  id            SERIAL PRIMARY KEY,
  nombre        VARCHAR(120) NOT NULL,
  doc_tipo      INT NOT NULL DEFAULT 99,                 -- 80 CUIT · 96 DNI · 99 sin identificar
  doc_nro       VARCHAR(11),
  condicion_iva VARCHAR(6) NOT NULL DEFAULT 'CF' CHECK (condicion_iva IN ('CF','RI','MONO','EXENTO')),
  telefono      VARCHAR(40),
  email         VARCHAR(120),
  direccion     VARCHAR(200),
  cc_habilitada BOOLEAN NOT NULL DEFAULT FALSE,
  limite        NUMERIC(14,2),
  notas         TEXT,
  activo        BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_cli_tel ON pos_clientes (telefono);

CREATE TABLE IF NOT EXISTS pos_ventas (
  id             SERIAL PRIMARY KEY,
  sucursal_id    INT NOT NULL REFERENCES sucursales(id),
  numero         INT NOT NULL,
  tipo           VARCHAR(10) NOT NULL CHECK (tipo IN ('SALON','MOSTRADOR','DELIVERY')),
  estado         VARCHAR(8) NOT NULL DEFAULT 'ABIERTA' CHECK (estado IN ('ABIERTA','CUENTA','CERRADA','ANULADA')),
  mesa_id        INT REFERENCES pos_mesas(id),
  mozo_id        INT REFERENCES usuarios(id),
  comensales     INT,
  cliente_id     INT REFERENCES pos_clientes(id),
  cliente_nombre VARCHAR(120),
  telefono       VARCHAR(40),
  direccion      VARCHAR(200),
  delivery_estado VARCHAR(10) CHECK (delivery_estado IN ('PENDIENTE','PREPARANDO','EN_CAMINO','ENTREGADO')),
  repartidor     VARCHAR(60),
  nota           TEXT,
  descuento_pct  NUMERIC(5,2) NOT NULL DEFAULT 0,
  descuento      NUMERIC(14,2) NOT NULL DEFAULT 0,
  envio          NUMERIC(14,2) NOT NULL DEFAULT 0,
  propina        NUMERIC(14,2) NOT NULL DEFAULT 0,
  subtotal       NUMERIC(14,2) NOT NULL DEFAULT 0,
  total          NUMERIC(14,2) NOT NULL DEFAULT 0,
  turno_id       INT REFERENCES pos_turnos(id),
  abierta_por    INT REFERENCES usuarios(id),
  abierta_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  cuenta_en      TIMESTAMPTZ,
  cerrada_por    INT REFERENCES usuarios(id),
  cerrada_en     TIMESTAMPTZ,
  anulada_por    INT REFERENCES usuarios(id),
  motivo_anulacion TEXT,
  movimiento_id  INT,
  UNIQUE (sucursal_id, numero)
);
CREATE INDEX IF NOT EXISTS idx_pos_ventas_estado ON pos_ventas (sucursal_id, estado);
CREATE INDEX IF NOT EXISTS idx_pos_ventas_fecha ON pos_ventas (sucursal_id, abierta_en);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_mesa_abierta ON pos_ventas (mesa_id) WHERE estado IN ('ABIERTA','CUENTA') AND mesa_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pos_venta_items (
  id          SERIAL PRIMARY KEY,
  venta_id    INT NOT NULL REFERENCES pos_ventas(id) ON DELETE CASCADE,
  producto_id INT REFERENCES productos(id),
  nombre      VARCHAR(200) NOT NULL,
  cantidad    NUMERIC(10,2) NOT NULL CHECK (cantidad > 0),
  precio      NUMERIC(14,2) NOT NULL CHECK (precio >= 0),
  iva         NUMERIC(5,2) NOT NULL DEFAULT 21,
  nota        VARCHAR(200),
  estacion    VARCHAR(10) NOT NULL DEFAULT 'COCINA',
  estado      VARCHAR(9) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','ENVIADO','LISTO','ENTREGADO','ANULADO')),
  comanda     INT,
  cortesia    BOOLEAN NOT NULL DEFAULT FALSE,
  cargado_por INT REFERENCES usuarios(id),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  enviado_en  TIMESTAMPTZ,
  listo_en    TIMESTAMPTZ,
  anulado_por INT REFERENCES usuarios(id),
  anulado_motivo VARCHAR(200)
);
CREATE INDEX IF NOT EXISTS idx_pos_items_venta ON pos_venta_items (venta_id);
CREATE INDEX IF NOT EXISTS idx_pos_items_kds ON pos_venta_items (estado, estacion) WHERE estado IN ('ENVIADO','LISTO');

CREATE TABLE IF NOT EXISTS pos_pagos (
  id          SERIAL PRIMARY KEY,
  sucursal_id INT NOT NULL REFERENCES sucursales(id),
  tipo        VARCHAR(8) NOT NULL DEFAULT 'VENTA' CHECK (tipo IN ('VENTA','COBRO_CC')),
  venta_id    INT REFERENCES pos_ventas(id),
  cliente_id  INT REFERENCES pos_clientes(id),
  turno_id    INT REFERENCES pos_turnos(id),
  medio_id    INT NOT NULL REFERENCES pos_medios(id),
  monto       NUMERIC(14,2) NOT NULL,
  vuelto      NUMERIC(14,2) NOT NULL DEFAULT 0,
  referencia  VARCHAR(80),
  anulado     BOOLEAN NOT NULL DEFAULT FALSE,
  creado_por  INT REFERENCES usuarios(id),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_pagos_turno ON pos_pagos (turno_id);
CREATE INDEX IF NOT EXISTS idx_pos_pagos_venta ON pos_pagos (venta_id);

CREATE TABLE IF NOT EXISTS pos_caja_movs (
  id          SERIAL PRIMARY KEY,
  turno_id    INT NOT NULL REFERENCES pos_turnos(id),
  tipo        VARCHAR(8) NOT NULL CHECK (tipo IN ('INGRESO','EGRESO','RETIRO')),
  medio_id    INT NOT NULL REFERENCES pos_medios(id),
  monto       NUMERIC(14,2) NOT NULL CHECK (monto > 0),
  motivo      VARCHAR(200) NOT NULL,
  creado_por  INT REFERENCES usuarios(id),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pos_cc_movs (
  id          SERIAL PRIMARY KEY,
  cliente_id  INT NOT NULL REFERENCES pos_clientes(id),
  sucursal_id INT REFERENCES sucursales(id),
  tipo        VARCHAR(7) NOT NULL CHECK (tipo IN ('CARGO','PAGO','AJUSTE')),
  monto       NUMERIC(14,2) NOT NULL,                      -- + aumenta la deuda, - la baja
  venta_id    INT REFERENCES pos_ventas(id),
  pago_id     INT REFERENCES pos_pagos(id),
  nota        VARCHAR(200),
  creado_por  INT REFERENCES usuarios(id),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_cc_cli ON pos_cc_movs (cliente_id);

CREATE TABLE IF NOT EXISTS pos_comprobantes (
  id            SERIAL PRIMARY KEY,
  sucursal_id   INT NOT NULL REFERENCES sucursales(id),
  venta_id      INT REFERENCES pos_ventas(id),
  tipo_cbte     INT NOT NULL,                  -- 1 FA · 6 FB · 11 FC · 3 NCA · 8 NCB · 13 NCC
  pto_vta       INT NOT NULL,
  numero        BIGINT,
  fecha         DATE NOT NULL,
  cuit_emisor   VARCHAR(11) NOT NULL,
  doc_tipo      INT NOT NULL DEFAULT 99,
  doc_nro       VARCHAR(11) NOT NULL DEFAULT '0',
  receptor      VARCHAR(120),
  cond_iva_receptor INT,
  neto          NUMERIC(14,2) NOT NULL DEFAULT 0,
  iva           NUMERIC(14,2) NOT NULL DEFAULT 0,
  total         NUMERIC(14,2) NOT NULL,
  detalle_iva   JSONB,
  cae           VARCHAR(20),
  cae_vto       DATE,
  estado        VARCHAR(10) NOT NULL CHECK (estado IN ('AUTORIZADO','RECHAZADO','ERROR')),
  mensaje       TEXT,
  asociado_id   INT REFERENCES pos_comprobantes(id),
  produccion    BOOLEAN NOT NULL DEFAULT FALSE,
  creado_por    INT REFERENCES usuarios(id),
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pos_cbte_venta ON pos_comprobantes (venta_id);

CREATE TABLE IF NOT EXISTS pos_impresoras (
  id          SERIAL PRIMARY KEY,
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  nombre      VARCHAR(40) NOT NULL,
  estacion    VARCHAR(10) NOT NULL CHECK (estacion IN ('COCINA','BARRA','CAJA')),
  ip          VARCHAR(60) NOT NULL,
  puerto      INT NOT NULL DEFAULT 9100,
  ancho       INT NOT NULL DEFAULT 42,          -- caracteres por línea (80 mm = 42-48, 58 mm = 32)
  activa      BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS pos_impresiones (
  id           SERIAL PRIMARY KEY,
  sucursal_id  INT NOT NULL REFERENCES sucursales(id),
  impresora_id INT NOT NULL REFERENCES pos_impresoras(id) ON DELETE CASCADE,
  titulo       VARCHAR(120),
  datos        TEXT NOT NULL,                    -- bytes ESC/POS en base64
  estado       VARCHAR(9) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','IMPRESO','ERROR')),
  intentos     INT NOT NULL DEFAULT 0,
  error        TEXT,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  impreso_en   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_pos_impr_pend ON pos_impresiones (sucursal_id, estado);

-- Roles del POS
INSERT INTO roles (codigo, nombre, descripcion, permisos, sistema) VALUES
  ('MOZO', 'Mozo', 'Abre mesas, toma pedidos desde el celular, envía comandas y pide la cuenta', 'posVender', FALSE),
  ('CAJERO', 'Cajero', 'Vende en mostrador, cobra, factura, maneja la caja y las cuentas corrientes', 'posVender,posCobrar,posCaja,posCuentas,posReportes', FALSE),
  ('COCINA', 'Cocina / Barra', 'Ve las comandas en la pantalla de cocina o barra y las marca como listas', 'posCocina', FALSE)
ON CONFLICT (codigo) DO NOTHING;

-- ===== Plano del salón: tamaños, banquetas de barra, elementos (paredes, rejas, barras…) y varios salones =====
ALTER TABLE pos_mesas ADD COLUMN IF NOT EXISTS w NUMERIC(6,2);   -- ancho y alto en % del ancho del plano (NULL = según la forma)
ALTER TABLE pos_mesas ADD COLUMN IF NOT EXISTS h NUMERIC(6,2);
ALTER TABLE pos_mesas DROP CONSTRAINT IF EXISTS pos_mesas_forma_check;
ALTER TABLE pos_mesas ADD CONSTRAINT pos_mesas_forma_check CHECK (forma IN ('CUAD','RED','RECT','BANQ'));
CREATE TABLE IF NOT EXISTS pos_salones (
  id          SERIAL PRIMARY KEY,
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  nombre      VARCHAR(40) NOT NULL,
  orden       INT NOT NULL DEFAULT 100,
  alto        INT NOT NULL DEFAULT 56,        -- alto del plano en % del ancho (56 ≈ 16:9)
  UNIQUE (sucursal_id, nombre)
);
CREATE TABLE IF NOT EXISTS pos_plano (
  id          SERIAL PRIMARY KEY,
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  sector      VARCHAR(40) NOT NULL,
  tipo        VARCHAR(8) NOT NULL CHECK (tipo IN ('PARED','REJA','BARRA','COLUMNA','PUERTA','PLANTA','TEXTO')),
  x           NUMERIC(6,2) NOT NULL DEFAULT 10,
  y           NUMERIC(6,2) NOT NULL DEFAULT 10,
  w           NUMERIC(6,2) NOT NULL DEFAULT 20,
  h           NUMERIC(6,2) NOT NULL DEFAULT 1,
  texto       VARCHAR(60)
);
CREATE INDEX IF NOT EXISTS idx_pos_plano_suc ON pos_plano (sucursal_id, sector);

-- ===== Pedido online de clientes (delivery, retiro en el local y desde la mesa con QR) =====
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_activo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_abierto BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_delivery BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_retiro BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_mesa BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_envio NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_minimo NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_demora INT NOT NULL DEFAULT 40;
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_alias VARCHAR(80);
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_mensaje VARCHAR(300);
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_auto BOOLEAN NOT NULL DEFAULT FALSE;   -- aceptar solo los pedidos desde la mesa
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_desde TIME;   -- horario en que se toman pedidos online (vacío = sin horario)
ALTER TABLE pos_config ADD COLUMN IF NOT EXISTS online_hasta TIME;
CREATE TABLE IF NOT EXISTS pos_pedidos_online (
  id           SERIAL PRIMARY KEY,
  sucursal_id  INT NOT NULL REFERENCES sucursales(id),
  token        VARCHAR(40) NOT NULL UNIQUE,
  tipo         VARCHAR(8) NOT NULL CHECK (tipo IN ('DELIVERY','RETIRO','MESA')),
  mesa_id      INT REFERENCES pos_mesas(id),
  nombre       VARCHAR(80) NOT NULL,
  telefono     VARCHAR(40),
  direccion    VARCHAR(200),
  nota         VARCHAR(300),
  pago         VARCHAR(14) NOT NULL DEFAULT 'EFECTIVO',
  paga_con     NUMERIC(14,2),
  items        JSONB NOT NULL,
  subtotal     NUMERIC(14,2) NOT NULL,
  envio        NUMERIC(14,2) NOT NULL DEFAULT 0,
  total        NUMERIC(14,2) NOT NULL,
  estado       VARCHAR(10) NOT NULL DEFAULT 'NUEVO' CHECK (estado IN ('NUEVO','ACEPTADO','RECHAZADO','CANCELADO')),
  motivo       VARCHAR(200),
  demora       INT,
  venta_id     INT REFERENCES pos_ventas(id),
  ip           VARCHAR(60),
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  atendido_en  TIMESTAMPTZ,
  atendido_por INT REFERENCES usuarios(id)
);
CREATE INDEX IF NOT EXISTS idx_pos_online_suc ON pos_pedidos_online (sucursal_id, estado, creado_en);
-- Pedido online combinado (el cliente le pide a los dos locales a la vez: un pedido por local, unidos por "grupo")
ALTER TABLE pos_pedidos_online ADD COLUMN IF NOT EXISTS grupo VARCHAR(40);
ALTER TABLE pos_pedidos_online ADD COLUMN IF NOT EXISTS para VARCHAR(5);   -- hora pedida por el cliente (vacío = lo antes posible)
CREATE INDEX IF NOT EXISTS idx_pos_online_grupo ON pos_pedidos_online (grupo) WHERE grupo IS NOT NULL;

-- ===== Configuración del POS por sucursal: categorías, ajustes de producto y medios de pago =====
CREATE TABLE IF NOT EXISTS pos_categorias_suc (
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  categoria   VARCHAR(80) NOT NULL,
  estacion    VARCHAR(10) NOT NULL DEFAULT 'COCINA' CHECK (estacion IN ('COCINA','BARRA','NINGUNA')),
  orden       INT NOT NULL DEFAULT 100,
  color       VARCHAR(9),
  visible     BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (sucursal_id, categoria)
);
-- Lo que estaba configurado para todos pasa a cada sucursal (una sola vez: solo si la tabla nueva está vacía)
INSERT INTO pos_categorias_suc (sucursal_id, categoria, estacion, orden, color, visible)
  SELECT s.id, c.categoria, c.estacion, c.orden, c.color, c.visible FROM pos_categorias c CROSS JOIN sucursales s
  WHERE NOT EXISTS (SELECT 1 FROM pos_categorias_suc)
ON CONFLICT DO NOTHING;
-- Ajustes de cada producto en cada sucursal (NULL = usa el valor general del producto)
CREATE TABLE IF NOT EXISTS producto_pos (
  producto_id INT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  iva         NUMERIC(5,2),
  estacion    VARCHAR(10) CHECK (estacion IN ('COCINA','BARRA','NINGUNA')),
  visible     BOOLEAN,
  PRIMARY KEY (producto_id, sucursal_id)
);
-- Medios de pago habilitados en cada sucursal (sin fila = usa el valor general)
CREATE TABLE IF NOT EXISTS pos_medios_suc (
  medio_id    INT NOT NULL REFERENCES pos_medios(id) ON DELETE CASCADE,
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  activo      BOOLEAN NOT NULL,
  PRIMARY KEY (medio_id, sucursal_id)
);

-- ===== Presupuestos de eventos (menú por persona con precios del maestro de productos) =====
CREATE TABLE IF NOT EXISTS presupuestos (
  id             SERIAL PRIMARY KEY,
  numero         INT NOT NULL,
  token          VARCHAR(40) NOT NULL UNIQUE,
  sucursal_id    INT REFERENCES sucursales(id),
  cliente        VARCHAR(120) NOT NULL,
  contacto       VARCHAR(120),
  ocasion        VARCHAR(120),
  fecha_evento   DATE,
  hora           VARCHAR(10),
  personas       INT NOT NULL DEFAULT 20,
  secciones      JSONB NOT NULL DEFAULT '[]',
  ajuste_pct     NUMERIC(6,2) NOT NULL DEFAULT 0,      -- margen (+) o descuento (−) sobre el costo calculado
  redondeo       INT NOT NULL DEFAULT 500,
  precio_manual  NUMERIC(14,2),                        -- si se fija a mano el precio por persona
  precio_calc    NUMERIC(14,2),                        -- precio calculado al guardar (con ajuste y redondeo)
  precio_final   NUMERIC(14,2),                        -- el que ve el cliente
  mostrar_total  BOOLEAN NOT NULL DEFAULT TRUE,
  nota_pie       TEXT,
  validez_dias   INT NOT NULL DEFAULT 15,
  estado         VARCHAR(10) NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','ENVIADO','ACEPTADO','RECHAZADO')),
  creado_por     INT REFERENCES usuarios(id),
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =====================================================================
-- Categorías y subcategorías de productos e ingredientes (dos niveles, por tipo).
-- productos.categoria sigue guardando el texto "Categoría / Subcategoría" (lo usan el POS, Fudo y los filtros).
CREATE TABLE IF NOT EXISTS categorias (
  id             SERIAL PRIMARY KEY,
  tipo           VARCHAR(12) NOT NULL DEFAULT 'PRODUCTO' CHECK (tipo IN ('PRODUCTO','INGREDIENTE')),
  nombre         VARCHAR(60) NOT NULL,
  padre_id       INT REFERENCES categorias(id) ON DELETE CASCADE,
  orden          INT NOT NULL DEFAULT 100,
  objetivo_costo NUMERIC(5,2),             -- costo % objetivo (si no, el de la categoría padre o el general)
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS categorias_uk ON categorias (tipo, COALESCE(padre_id, 0), lower(nombre));
-- Renombres: lo que Fudo sigue mandando con el nombre viejo se guarda con el nuevo
CREATE TABLE IF NOT EXISTS categoria_alias (
  tipo VARCHAR(12) NOT NULL,
  de   VARCHAR(80) NOT NULL,
  a    VARCHAR(80),
  PRIMARY KEY (tipo, de)
);
-- Los ingredientes son un tipo aparte: sus categorías ya no llevan el prefijo "Ingredientes / " (una sola vez)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'mig_ing_categorias') THEN
    UPDATE productos SET categoria = NULLIF(regexp_replace(categoria, '^Ingredientes( / )?', ''), '')
      WHERE tipo = 'INGREDIENTE' AND categoria ~ '^Ingredientes( / |$)';
    INSERT INTO app_config (clave, valor) VALUES ('mig_ing_categorias', '1');
  END IF;
END $$;

-- ===== Costos =====
ALTER TABLE productos ADD COLUMN IF NOT EXISTS merma_pct NUMERIC(5,2) NOT NULL DEFAULT 0;      -- ingredientes: desperdicio
ALTER TABLE productos ADD COLUMN IF NOT EXISTS costo_manual BOOLEAN NOT NULL DEFAULT FALSE;    -- si se cargó a mano, Fudo no lo pisa
ALTER TABLE productos ADD COLUMN IF NOT EXISTS costo_modo VARCHAR(8) NOT NULL DEFAULT 'AUTO';  -- productos: AUTO / FICHA / FIJO
ALTER TABLE productos ADD COLUMN IF NOT EXISTS costo_en TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS costo_fichas (
  producto_id    INT PRIMARY KEY REFERENCES productos(id) ON DELETE CASCADE,
  rinde          NUMERIC(10,2) NOT NULL DEFAULT 1 CHECK (rinde > 0),   -- porciones o unidades que salen
  extra          NUMERIC(14,2) NOT NULL DEFAULT 0,                     -- otros costos por unidad (packaging, gas…)
  nota           TEXT,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS costo_ficha_items (
  producto_id INT NOT NULL REFERENCES costo_fichas(producto_id) ON DELETE CASCADE,
  insumo_id   INT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  cantidad    NUMERIC(12,4) NOT NULL CHECK (cantidad > 0),             -- en la unidad del insumo, para toda la ficha
  PRIMARY KEY (producto_id, insumo_id),
  CHECK (producto_id <> insumo_id)
);
CREATE TABLE IF NOT EXISTS costo_historial (
  id          SERIAL PRIMARY KEY,
  producto_id INT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  costo_antes NUMERIC(14,2),
  costo       NUMERIC(14,2),
  origen      VARCHAR(12) NOT NULL DEFAULT 'MANUAL',                   -- MANUAL / FUDO
  usuario_id  INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS costo_historial_prod_idx ON costo_historial (producto_id, creado_en DESC);
INSERT INTO app_config (clave, valor) VALUES ('costo_objetivo', '30') ON CONFLICT (clave) DO NOTHING;

-- ===== Canillas de cerveza =====
CREATE TABLE IF NOT EXISTS canillas (
  id          SERIAL PRIMARY KEY,
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  numero      INT NOT NULL CHECK (numero > 0),
  nombre      VARCHAR(40),
  activa      BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sucursal_id, numero)
);
CREATE TABLE IF NOT EXISTS barriles (
  id             SERIAL PRIMARY KEY,
  sucursal_id    INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  cerveza        VARCHAR(80) NOT NULL,
  cerveceria     VARCHAR(80),
  estilo         VARCHAR(60),
  abv            NUMERIC(4,1),
  ibu            INT,
  color          VARCHAR(9),
  litros         NUMERIC(7,2) NOT NULL CHECK (litros > 0),
  costo          NUMERIC(14,2),                   -- lo que se pagó por el barril (sin IVA)
  proveedor_id   INT REFERENCES proveedores(id) ON DELETE SET NULL,
  estado         VARCHAR(10) NOT NULL DEFAULT 'STOCK' CHECK (estado IN ('STOCK','CONECTADO','TERMINADO','DEVUELTO')),
  canilla_id     INT REFERENCES canillas(id) ON DELETE SET NULL,
  conectado_en   TIMESTAMPTZ,
  terminado_en   TIMESTAMPTZ,
  consumido_previo NUMERIC(7,2) NOT NULL DEFAULT 0, -- litros que salieron en conexiones anteriores (si se desconectó a medias)
  vence          DATE,
  nota           TEXT,
  creado_por     INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS barriles_conectado_uk ON barriles (canilla_id) WHERE estado = 'CONECTADO';
CREATE INDEX IF NOT EXISTS barriles_suc_estado_idx ON barriles (sucursal_id, estado);
CREATE TABLE IF NOT EXISTS barril_ajustes (
  id         SERIAL PRIMARY KEY,
  barril_id  INT NOT NULL REFERENCES barriles(id) ON DELETE CASCADE,
  tipo       VARCHAR(10) NOT NULL CHECK (tipo IN ('MERMA','CORTESIA','PRUEBA','MEDICION','FUERA_POS')),
  litros     NUMERIC(7,2) NOT NULL,              -- litros que salieron fuera de las ventas (o diferencia de la medición)
  nota       VARCHAR(200),
  usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Qué productos del POS salen de cada canilla y cuántos ml lleva cada uno (pinta 473, media 330, jarra 1000…)
CREATE TABLE IF NOT EXISTS canilla_productos (
  producto_id INT PRIMARY KEY REFERENCES productos(id) ON DELETE CASCADE,
  canilla_id  INT NOT NULL REFERENCES canillas(id) ON DELETE CASCADE,
  ml          INT NOT NULL CHECK (ml > 0)
);

-- ===== Cartas: agrupan los productos que se venden, por sucursal (Salón, Delivery, Mediodía, Eventos…) =====
CREATE TABLE IF NOT EXISTS pos_cartas (
  id          SERIAL PRIMARY KEY,
  sucursal_id INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  nombre      VARCHAR(60) NOT NULL,
  descripcion VARCHAR(200),
  canales     VARCHAR(60) NOT NULL DEFAULT 'SALON,MOSTRADOR,DELIVERY,ONLINE', -- dónde se usa sola
  dias        VARCHAR(7) NOT NULL DEFAULT '0123456',                            -- 0 = domingo
  desde       TIME,
  hasta       TIME,
  secciones   TEXT NOT NULL DEFAULT '[]',                                       -- orden de las secciones (JSON)
  activa      BOOLEAN NOT NULL DEFAULT TRUE,
  orden       INT NOT NULL DEFAULT 100,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pos_carta_items (
  carta_id    INT NOT NULL REFERENCES pos_cartas(id) ON DELETE CASCADE,
  producto_id INT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  seccion     VARCHAR(60),                 -- si no tiene, va en la categoría del producto
  orden       INT NOT NULL DEFAULT 100,
  precio      NUMERIC(14,2),               -- precio propio de esta carta (si no, el del local)
  PRIMARY KEY (carta_id, producto_id)
);
-- Cartas de ambas sucursales: sucursal_id vacío = la usan todos los locales
ALTER TABLE pos_cartas ALTER COLUMN sucursal_id DROP NOT NULL;

-- ===== Página web para clientes y reservas =====
CREATE TABLE IF NOT EXISTS web_locales (
  sucursal_id      INT PRIMARY KEY REFERENCES sucursales(id) ON DELETE CASCADE,
  visible          BOOLEAN NOT NULL DEFAULT TRUE,
  titulo           VARCHAR(80),
  descripcion      VARCHAR(400),
  direccion        VARCHAR(200),
  barrio           VARCHAR(80),
  telefono         VARCHAR(40),
  whatsapp         VARCHAR(40),
  instagram        VARCHAR(60),
  mapa_url         VARCHAR(400),
  horarios         TEXT NOT NULL DEFAULT '[]',     -- JSON: 7 días (0 = domingo) {abre, cierra} o null = cerrado
  carta_publica    BOOLEAN NOT NULL DEFAULT TRUE,
  reservas_activas BOOLEAN NOT NULL DEFAULT FALSE,
  res_auto         BOOLEAN NOT NULL DEFAULT FALSE, -- confirmar solas (si hay cupo)
  res_dias         VARCHAR(7) NOT NULL DEFAULT '0123456',
  res_desde        TIME NOT NULL DEFAULT '20:00',
  res_hasta        TIME NOT NULL DEFAULT '23:00',
  res_intervalo    INT NOT NULL DEFAULT 30,
  res_duracion     INT NOT NULL DEFAULT 120,       -- minutos que ocupa una reserva (para el cupo)
  res_cupo         INT NOT NULL DEFAULT 40,        -- personas reservadas a la vez
  res_max_personas INT NOT NULL DEFAULT 12,
  res_anticipacion INT NOT NULL DEFAULT 2,         -- horas mínimas de anticipación
  res_dias_max     INT NOT NULL DEFAULT 30,
  res_nota         VARCHAR(300),
  eventos          BOOLEAN NOT NULL DEFAULT TRUE,
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS reservas (
  id               SERIAL PRIMARY KEY,
  sucursal_id      INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  token            VARCHAR(40) NOT NULL UNIQUE,
  tipo             VARCHAR(8) NOT NULL DEFAULT 'MESA' CHECK (tipo IN ('MESA','EVENTO')),
  fecha            DATE NOT NULL,
  hora             TIME NOT NULL,
  personas         INT NOT NULL CHECK (personas > 0),
  nombre           VARCHAR(80) NOT NULL,
  celular          VARCHAR(30),
  email            VARCHAR(120),
  ocasion          VARCHAR(40),
  comentario       VARCHAR(500),
  estado           VARCHAR(12) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','CONFIRMADA','CANCELADA','LLEGO','NO_VINO')),
  origen           VARCHAR(10) NOT NULL DEFAULT 'WEB',
  mesa_id          INT REFERENCES pos_mesas(id) ON DELETE SET NULL,
  nota_interna     VARCHAR(500),
  respuesta        VARCHAR(300),                   -- mensaje del local que ve el cliente
  coins_cliente_id INT REFERENCES coins_clientes(id) ON DELETE SET NULL,
  cancelada_por    VARCHAR(10),
  usuario_id       INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reservas_suc_fecha_idx ON reservas (sucursal_id, fecha, hora);

-- ===== Tablero semanal de ventas: cobros importados de Fudo (o de un CSV) por día, local y medio de pago =====
CREATE TABLE IF NOT EXISTS ventas_imp_cobros (
  fecha        DATE NOT NULL,                 -- jornada (arranca a las 6 h)
  sucursal_id  INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  fuente       VARCHAR(8) NOT NULL CHECK (fuente IN ('FUDO','CSV')),
  medio        VARCHAR(60) NOT NULL,          -- nombre del medio de pago tal como viene
  tipo         VARCHAR(16) NOT NULL,          -- tipo de cobro normalizado (Efectivo, Débito, Crédito, QR…)
  monto        NUMERIC(14,2) NOT NULL,
  cobros       INT NOT NULL DEFAULT 0,
  PRIMARY KEY (fecha, sucursal_id, fuente, medio)
);
CREATE TABLE IF NOT EXISTS ventas_imp_dias (
  fecha        DATE NOT NULL,
  sucursal_id  INT NOT NULL REFERENCES sucursales(id) ON DELETE CASCADE,
  fuente       VARCHAR(8) NOT NULL CHECK (fuente IN ('FUDO','CSV')),
  tickets      INT NOT NULL DEFAULT 0,
  total        NUMERIC(14,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (fecha, sucursal_id, fuente)
);
CREATE TABLE IF NOT EXISTS ventas_imp_log (
  id          SERIAL PRIMARY KEY,
  desde       DATE NOT NULL,
  hasta       DATE NOT NULL,
  origen      VARCHAR(8) NOT NULL,            -- MANUAL · AUTO · CSV
  usuario_id  INT REFERENCES usuarios(id) ON DELETE SET NULL,
  resultado   JSONB,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- tipo de cobro elegido a mano para un medio de pago de Fudo (si no, se deduce del nombre)
CREATE TABLE IF NOT EXISTS ventas_medios_tipo (
  medio  VARCHAR(60) PRIMARY KEY,
  tipo   VARCHAR(16) NOT NULL
);
ALTER TABLE pos_mesas ADD COLUMN IF NOT EXISTS fudo_id VARCHAR(20);   -- mesa de Fudo de la que se copió (plano copiado de Fudo)

-- Una vez (pedido del 9/12/2026): quitar la mesa «REDONDA/COM» del Galpón (BARRAS), que no está en Fudo.
-- Tenía abierta una venta de prueba vacía (sin productos ni pagos) que se anula para poder quitarla.
UPDATE pos_ventas SET estado = 'ANULADA', motivo_anulacion = 'Mesa REDONDA/COM quitada del plano (venta vacía)'
  WHERE mesa_id = (SELECT id FROM pos_mesas WHERE id = 29 AND nombre = 'REDONDA/COM') AND estado IN ('ABIERTA','CUENTA')
    AND NOT EXISTS (SELECT 1 FROM pos_venta_items i WHERE i.venta_id = pos_ventas.id) AND NOT EXISTS (SELECT 1 FROM pos_pagos p WHERE p.venta_id = pos_ventas.id);
UPDATE pos_mesas SET activa = FALSE
  WHERE id = 29 AND nombre = 'REDONDA/COM' AND activa
    AND NOT EXISTS (SELECT 1 FROM pos_ventas v WHERE v.mesa_id = 29 AND v.estado IN ('ABIERTA','CUENTA'));

-- ===== Punto de equilibrio =====
-- cómo cuenta cada categoría de gasto en el punto de equilibrio (si no, se deduce de la categoría financiera)
CREATE TABLE IF NOT EXISTS ventas_gasto_tipo (
  categoria  VARCHAR(80) PRIMARY KEY,
  tipo       VARCHAR(10) NOT NULL CHECK (tipo IN ('VARIABLE','FIJO','NO'))
);
-- gastos fijos mensuales que no se cargan en Gastos (alquiler pagado por banco, contador…), por local
CREATE TABLE IF NOT EXISTS ventas_pe_config (
  sucursal_id  INT PRIMARY KEY REFERENCES sucursales(id) ON DELETE CASCADE,
  fijos_extra  NUMERIC(14,2) NOT NULL DEFAULT 0
);

-- inflación mensual (IPC nacional INDEC, % de variación) para ajustar el Índice Vinilo; se carga/corrige desde el tablero semanal
CREATE TABLE IF NOT EXISTS ipc_mensual (
  mes            CHAR(7) PRIMARY KEY,
  var_pct        NUMERIC(6,2) NOT NULL,
  fuente         VARCHAR(10) NOT NULL DEFAULT 'INDEC',
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO ipc_mensual (mes, var_pct) VALUES ('2026-01',2.9),('2026-02',2.9),('2026-03',3.4),('2026-04',2.6),('2026-05',2.1),('2026-06',1.9),('2026-07',2.1),('2026-08',1.7),('2026-09',1.9),('2026-10',2.2),('2026-11',1.5)
  ON CONFLICT (mes) DO NOTHING;

-- Gastos cargados en la app, con la foto del comprobante
CREATE TABLE IF NOT EXISTS gastos_foto (
  id            SERIAL PRIMARY KEY,
  cuenta        VARCHAR(10) NOT NULL,          -- cuenta de Fudo: galpon | bar
  sucursal_id   INT REFERENCES sucursales(id),
  fudo_id       VARCHAR(20),
  fecha         DATE NOT NULL,
  monto         NUMERIC(14,2) NOT NULL,
  proveedor_id  VARCHAR(20),                   -- id del proveedor en Fudo
  proveedor     VARCHAR(150),
  comprobante   VARCHAR(45),
  categoria     VARCHAR(120),
  medio         VARCHAR(80),
  descripcion   VARCHAR(255),
  pagado        BOOLEAN NOT NULL DEFAULT true,
  estado        VARCHAR(20) NOT NULL DEFAULT 'CREADO',
  datos         JSONB,
  mime          VARCHAR(40),
  foto          BYTEA,
  creado_por    INT REFERENCES usuarios(id),
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_gastos_foto_cuenta ON gastos_foto (cuenta, id DESC);
-- Gastos: borradores (solo la foto), anulación y miniatura para el listado
ALTER TABLE gastos_foto ALTER COLUMN fecha DROP NOT NULL;
ALTER TABLE gastos_foto ALTER COLUMN monto DROP NOT NULL;
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS form JSONB;
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS nota VARCHAR(200);
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS miniatura BYTEA;
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS actualizado_en TIMESTAMPTZ;
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS enviado_por INT REFERENCES usuarios(id);
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS enviado_en TIMESTAMPTZ;
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS anulado_por INT REFERENCES usuarios(id);
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS anulado_en TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_gastos_foto_estado ON gastos_foto (estado, cuenta);
-- ===== Gastos propios de la app (no dependen de Fudo) =====
-- clase: EVENTUAL (ya comprado y pagado) / PROVEEDOR (factura, remito, etc.) / SALDO (saldo inicial de cuenta corriente). NULL = cargado antes en Fudo.
-- Las notas de crédito se guardan con el monto en negativo.
ALTER TABLE gastos_foto ALTER COLUMN cuenta DROP NOT NULL;
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS clase VARCHAR(10);
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS comprobante_tipo VARCHAR(10);    -- FACTURA / TICKET / REMITO / NC / NINGUNO
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS prov_id INT REFERENCES proveedores(id);
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS medio_id INT;                    -- pos_medios
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS vence DATE;
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS almacen_id INT REFERENCES almacenes(id);
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS movimiento_id INT REFERENCES movimientos(id) ON DELETE SET NULL;
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS caja_mov_id INT;                 -- egreso de caja (pos_caja_movs)
ALTER TABLE gastos_foto ADD COLUMN IF NOT EXISTS clave VARCHAR(40);               -- evita cargarlo dos veces si se corta la señal
CREATE UNIQUE INDEX IF NOT EXISTS idx_gastos_foto_clave ON gastos_foto (clave) WHERE clave IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_gastos_foto_prov ON gastos_foto (sucursal_id, prov_id, fecha) WHERE clase IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_gastos_foto_fecha ON gastos_foto (fecha, sucursal_id) WHERE clase IS NOT NULL;
CREATE TABLE IF NOT EXISTS gasto_items (
  id            SERIAL PRIMARY KEY,
  gasto_id      INT NOT NULL REFERENCES gastos_foto(id) ON DELETE CASCADE,
  orden         INT NOT NULL DEFAULT 0,
  detalle       VARCHAR(200) NOT NULL,             -- como figura en el comprobante
  producto_id   INT REFERENCES productos(id) ON DELETE SET NULL,
  creado        BOOLEAN NOT NULL DEFAULT FALSE,    -- el producto se creó con este gasto
  cantidad_comp NUMERIC(14,3),                     -- cantidad del comprobante (cajas, bolsas, kg…)
  factor        NUMERIC(14,4),                     -- cuántas unidades de stock trae cada una
  cantidad      INT,                               -- lo que entró al stock, en la unidad del producto
  importe       NUMERIC(14,2)
);
CREATE INDEX IF NOT EXISTS idx_gasto_items_gasto ON gasto_items (gasto_id);
CREATE INDEX IF NOT EXISTS idx_gasto_items_prod ON gasto_items (producto_id);
-- Costos que cambió cada gasto (para poder volver atrás si se anula)
CREATE TABLE IF NOT EXISTS gasto_costos (
  gasto_id    INT NOT NULL REFERENCES gastos_foto(id) ON DELETE CASCADE,
  producto_id INT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  costo_antes NUMERIC(14,2),
  manual_antes BOOLEAN NOT NULL DEFAULT FALSE,
  costo       NUMERIC(14,2) NOT NULL,
  PRIMARY KEY (gasto_id, producto_id)
);
-- Lo aprendido: cómo llama cada proveedor a cada producto y cuántas unidades de stock trae cada unidad comprada
CREATE TABLE IF NOT EXISTS gasto_equivalencias (
  prov_id        INT NOT NULL DEFAULT 0,           -- 0 = compras sin proveedor
  texto          VARCHAR(200) NOT NULL,            -- detalle normalizado
  producto_id    INT REFERENCES productos(id) ON DELETE CASCADE,  -- NULL = no va al stock
  factor         NUMERIC(14,4) NOT NULL DEFAULT 1,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (prov_id, texto)
);
-- Pagos a proveedores: cancelan los comprobantes en cuenta corriente del más viejo al más nuevo
CREATE TABLE IF NOT EXISTS gasto_pagos (
  id           SERIAL PRIMARY KEY,
  sucursal_id  INT NOT NULL REFERENCES sucursales(id),
  prov_id      INT NOT NULL REFERENCES proveedores(id),
  fecha        DATE NOT NULL,
  monto        NUMERIC(14,2) NOT NULL CHECK (monto > 0),
  medio_id     INT,
  medio        VARCHAR(80),
  nota         VARCHAR(200),
  aplicado     JSONB,                              -- a qué comprobantes se aplicó al registrarlo
  mime         VARCHAR(40),
  foto         BYTEA,
  caja_mov_id  INT,
  clave        VARCHAR(40),
  estado       VARCHAR(10) NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO','ANULADO')),
  creado_por   INT REFERENCES usuarios(id),
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  anulado_por  INT REFERENCES usuarios(id),
  anulado_en   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_gasto_pagos_prov ON gasto_pagos (sucursal_id, prov_id, fecha);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gasto_pagos_clave ON gasto_pagos (clave) WHERE clave IS NOT NULL;
-- Categorías de gasto propias, se editan en la app.
CREATE TABLE IF NOT EXISTS gasto_categorias (
  id         SERIAL PRIMARY KEY,
  nombre     VARCHAR(120) NOT NULL UNIQUE,
  financiera VARCHAR(40),                          -- GOODS-PURCHASES (mercadería) / OPERATIONAL-EXPENSES / ADMINISTRATIVE-EXPENSES
  activa     BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO gasto_categorias (nombre, financiera)
  SELECT v.n, v.f FROM (VALUES ('Mercadería','GOODS-PURCHASES'),('Bebidas','GOODS-PURCHASES'),('Verdulería','GOODS-PURCHASES'),('Limpieza','OPERATIONAL-EXPENSES'),
    ('Servicios','OPERATIONAL-EXPENSES'),('Mantenimiento','OPERATIONAL-EXPENSES'),('Impuestos','ADMINISTRATIVE-EXPENSES'),('Otros gastos','OPERATIONAL-EXPENSES')) v(n, f)
   WHERE NOT EXISTS (SELECT 1 FROM gasto_categorias)
  ON CONFLICT (nombre) DO NOTHING;
-- Lo que leen el punto de equilibrio y el informe semanal: solo los gastos cargados en la app
CREATE OR REPLACE VIEW gastos_diarios AS
  SELECT g.fecha, g.sucursal_id, COALESCE(g.categoria, 'Sin categoría')::varchar AS categoria, MAX(c.financiera)::varchar AS financiera, SUM(g.monto)::numeric AS monto, COUNT(*)::int AS gastos
    FROM gastos_foto g LEFT JOIN gasto_categorias c ON c.nombre = g.categoria
   WHERE g.clase IN ('EVENTUAL','PROVEEDOR') AND g.estado = 'CREADO'
   GROUP BY g.fecha, g.sucursal_id, COALESCE(g.categoria, 'Sin categoría');
DELETE FROM app_config WHERE clave = 'gastos_propios_desde';
-- Gastos de Fudo: se borraron del todo el 28/12/2026 (importados y cargados en Fudo desde la app), a pedido
DROP TABLE IF EXISTS ventas_imp_gastos;
DROP TABLE IF EXISTS respaldo_gastos_fudo;
DELETE FROM gastos_foto WHERE fudo_id IS NOT NULL AND clase IS NULL AND estado <> 'BORRADOR';

-- Tablero Kanban de logística: etapas de las notas de pedido y tareas libres
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS etapa VARCHAR(20);
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS etapa_en TIMESTAMPTZ;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS etapa_por INT REFERENCES usuarios(id);
CREATE TABLE IF NOT EXISTS logistica_tareas (
  id             SERIAL PRIMARY KEY,
  titulo         VARCHAR(140) NOT NULL,
  detalle        TEXT,
  columna        VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (columna IN ('PENDIENTE','PREPARANDO','EN_CAMINO','HECHO')),
  urgente        BOOLEAN NOT NULL DEFAULT false,
  responsable_id INT REFERENCES usuarios(id),
  almacen_id     INT REFERENCES almacenes(id),
  vence          DATE,
  orden          INT NOT NULL DEFAULT 0,
  creado_por     INT REFERENCES usuarios(id),
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  movido_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  hecho_en       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_log_tareas_col ON logistica_tareas (columna, hecho_en);

-- Reservas sincronizadas con Fudo
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS fudo_id VARCHAR(20);
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS fudo_cuenta VARCHAR(10);
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS fudo_cliente_id VARCHAR(20);
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS fudo_pend BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS fudo_sync_en TIMESTAMPTZ;
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS fudo_error VARCHAR(300);
CREATE UNIQUE INDEX IF NOT EXISTS reservas_fudo_uq ON reservas (fudo_cuenta, fudo_id) WHERE fudo_id IS NOT NULL;

-- Fichar con QR: configuración de cada local (pantalla con QR que cambia y QR impreso con ubicación)
CREATE TABLE IF NOT EXISTS fichar_locales (
  sucursal_id      INT PRIMARY KEY REFERENCES sucursales(id),
  clave_pantalla   VARCHAR(60) NOT NULL UNIQUE,
  secreto          VARCHAR(80) NOT NULL,
  lat              NUMERIC(10,7),
  lng              NUMERIC(10,7),
  radio_m          INT NOT NULL DEFAULT 150,
  exigir_ubicacion BOOLEAN NOT NULL DEFAULT false,
  activo           BOOLEAN NOT NULL DEFAULT true
);

-- ===== Relojes de fichadas → local (para separar las horas por sucursal) =====
CREATE TABLE IF NOT EXISTS relojes (
  device_sn      VARCHAR(60) PRIMARY KEY,
  sucursal_id    INT REFERENCES sucursales(id) ON DELETE SET NULL,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Liquidación de sueldos (interna) =====
CREATE TABLE IF NOT EXISTS sueldo_config (
  usuario_id         INT PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  modalidad          VARCHAR(12) NOT NULL DEFAULT 'HORA' CHECK (modalidad IN ('HORA','FIJO','FIJO_EXTRA','JORNADA')),
  valor_hora         NUMERIC(14,2),
  sueldo_mensual     NUMERIC(14,2),
  horas_mes          NUMERIC(8,2) NOT NULL DEFAULT 200,
  valor_hora_extra   NUMERIC(14,2),
  valor_jornada      NUMERIC(14,2),
  descontar_consumos BOOLEAN NOT NULL DEFAULT TRUE,
  notas              VARCHAR(255),
  actualizado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sueldo_params (
  id                   INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  recargo_feriado_pct  NUMERIC(6,2) NOT NULL DEFAULT 100,
  recargo_nocturno_pct NUMERIC(6,2) NOT NULL DEFAULT 14.29,
  nocturno_desde       SMALLINT NOT NULL DEFAULT 21,
  nocturno_hasta       SMALLINT NOT NULL DEFAULT 6,
  extra_pct            NUMERIC(6,2) NOT NULL DEFAULT 50
);
INSERT INTO sueldo_params (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
CREATE TABLE IF NOT EXISTS feriados (
  fecha  DATE PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL
);
-- Feriados nacionales de fecha fija + Carnaval y Viernes Santo (los trasladables se cargan a mano)
INSERT INTO feriados (fecha, nombre) VALUES
  ('2026-01-01','Año Nuevo'), ('2026-02-16','Carnaval'), ('2026-02-17','Carnaval'), ('2026-03-24','Día de la Memoria'),
  ('2026-04-02','Malvinas'), ('2026-04-03','Viernes Santo'), ('2026-05-01','Día del Trabajador'), ('2026-05-25','Revolución de Mayo'),
  ('2026-06-20','Día de la Bandera'), ('2026-07-09','Día de la Independencia'), ('2026-12-08','Inmaculada Concepción'), ('2026-12-25','Navidad'),
  ('2027-01-01','Año Nuevo'), ('2027-02-08','Carnaval'), ('2027-02-09','Carnaval'), ('2027-03-24','Día de la Memoria'),
  ('2027-03-26','Viernes Santo'), ('2027-04-02','Malvinas'), ('2027-05-01','Día del Trabajador'), ('2027-05-25','Revolución de Mayo'),
  ('2027-06-20','Día de la Bandera'), ('2027-07-09','Día de la Independencia'), ('2027-12-08','Inmaculada Concepción'), ('2027-12-25','Navidad')
ON CONFLICT (fecha) DO NOTHING;
CREATE TABLE IF NOT EXISTS liquidaciones (
  id           SERIAL PRIMARY KEY,
  nombre       VARCHAR(120),
  desde        DATE NOT NULL,
  hasta        DATE NOT NULL,
  estado       VARCHAR(10) NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','CERRADA','ANULADA')),
  notas        TEXT,
  creado_por   INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  calculado_en TIMESTAMPTZ,
  cerrado_por  INT REFERENCES usuarios(id) ON DELETE SET NULL,
  cerrado_en   TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS liquidacion_items (
  id             SERIAL PRIMARY KEY,
  liquidacion_id INT NOT NULL REFERENCES liquidaciones(id) ON DELETE CASCADE,
  usuario_id     INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  datos          JSONB NOT NULL DEFAULT '{}',
  lineas         JSONB NOT NULL DEFAULT '[]',
  ajustes        JSONB NOT NULL DEFAULT '[]',
  haberes        NUMERIC(14,2) NOT NULL DEFAULT 0,
  descuentos     NUMERIC(14,2) NOT NULL DEFAULT 0,
  neto           NUMERIC(14,2) NOT NULL DEFAULT 0,
  pagado         BOOLEAN NOT NULL DEFAULT FALSE,
  pagado_en      TIMESTAMPTZ,
  medio_pago     VARCHAR(40),
  UNIQUE (liquidacion_id, usuario_id)
);

-- ===== Integraciones: claves y ajustes que el administrador maneja desde la app =====
-- Los secretos van cifrados (AES-256-GCM con CONFIG_SECRET o, si no está, SESSION_SECRET). Nunca se devuelven enteros.
CREATE TABLE IF NOT EXISTS app_parametros (
  clave           VARCHAR(60) PRIMARY KEY,
  valor           TEXT NOT NULL,
  secreto         BOOLEAN NOT NULL DEFAULT FALSE,
  fin             VARCHAR(8),
  actualizado_por INT REFERENCES usuarios(id) ON DELETE SET NULL,
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS app_parametros_log (
  id         SERIAL PRIMARY KEY,
  clave      VARCHAR(60) NOT NULL,
  accion     VARCHAR(20) NOT NULL,
  usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
  detalle    VARCHAR(200),
  en         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Bancos y billeteras: cuentas, movimientos, categorías, reglas e importaciones =====
CREATE TABLE IF NOT EXISTS fin_cuentas (
  id             SERIAL PRIMARY KEY,
  nombre         VARCHAR(80) NOT NULL,
  tipo           VARCHAR(12) NOT NULL DEFAULT 'BANCO' CHECK (tipo IN ('BANCO','BILLETERA','EFECTIVO','OTRA')),
  entidad        VARCHAR(60),
  numero         VARCHAR(80),
  moneda         VARCHAR(3) NOT NULL DEFAULT 'ARS',
  sucursal_id    INT REFERENCES sucursales(id) ON DELETE SET NULL,
  origen         VARCHAR(10) NOT NULL DEFAULT 'ARCHIVO' CHECK (origen IN ('ARCHIVO','MP')),
  mp_token       VARCHAR(40),
  mp_tiendas     JSONB NOT NULL DEFAULT '{}',
  formato        JSONB,
  saldo_inicial  NUMERIC(16,2) NOT NULL DEFAULT 0,
  saldo_fecha    DATE,
  activa         BOOLEAN NOT NULL DEFAULT TRUE,
  sync_en        TIMESTAMPTZ,
  sync_error     VARCHAR(300),
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS fin_categorias (
  id     SERIAL PRIMARY KEY,
  nombre VARCHAR(60) NOT NULL UNIQUE,
  tipo   VARCHAR(8) NOT NULL DEFAULT 'AMBOS' CHECK (tipo IN ('INGRESO','EGRESO','AMBOS')),
  orden  INT NOT NULL DEFAULT 100
);
INSERT INTO fin_categorias (nombre, tipo, orden) VALUES
  ('Ventas con tarjeta', 'INGRESO', 10), ('Cobros Mercado Pago', 'INGRESO', 11), ('Transferencias recibidas', 'INGRESO', 12), ('Depósitos en efectivo', 'INGRESO', 13),
  ('Proveedores', 'EGRESO', 20), ('Sueldos y adelantos', 'EGRESO', 21), ('Impuestos y tasas', 'EGRESO', 22), ('Comisiones y gastos bancarios', 'EGRESO', 23),
  ('Servicios (luz, gas, internet)', 'EGRESO', 24), ('Alquiler', 'EGRESO', 25), ('Retiros de socios', 'EGRESO', 26), ('Devoluciones', 'EGRESO', 27),
  ('Transferencias entre cuentas', 'AMBOS', 30), ('Intereses e inversiones', 'AMBOS', 31), ('Otros', 'AMBOS', 99)
ON CONFLICT (nombre) DO NOTHING;
CREATE TABLE IF NOT EXISTS fin_importaciones (
  id          SERIAL PRIMARY KEY,
  cuenta_id   INT NOT NULL REFERENCES fin_cuentas(id) ON DELETE CASCADE,
  archivo     VARCHAR(160),
  filas       INT NOT NULL DEFAULT 0,
  nuevos      INT NOT NULL DEFAULT 0,
  repetidos   INT NOT NULL DEFAULT 0,
  desde       DATE,
  hasta       DATE,
  usuario_id  INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS fin_movimientos (
  id             BIGSERIAL PRIMARY KEY,
  cuenta_id      INT NOT NULL REFERENCES fin_cuentas(id) ON DELETE CASCADE,
  fecha          DATE NOT NULL,
  descripcion    VARCHAR(300) NOT NULL DEFAULT '',
  referencia     VARCHAR(120),
  importe        NUMERIC(16,2) NOT NULL,
  saldo          NUMERIC(16,2),
  categoria_id   INT REFERENCES fin_categorias(id) ON DELETE SET NULL,
  sucursal_id    INT REFERENCES sucursales(id) ON DELETE SET NULL,
  contraparte    VARCHAR(160),
  origen         VARCHAR(10) NOT NULL DEFAULT 'ARCHIVO' CHECK (origen IN ('ARCHIVO','MP','MANUAL')),
  externo_id     VARCHAR(120) NOT NULL,
  importacion_id INT REFERENCES fin_importaciones(id) ON DELETE CASCADE,
  datos          JSONB,
  notas          VARCHAR(300),
  clasificado    VARCHAR(8) NOT NULL DEFAULT 'NO' CHECK (clasificado IN ('NO','REGLA','MANO')),
  creado_por     INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cuenta_id, externo_id)
);
CREATE INDEX IF NOT EXISTS fin_mov_fecha ON fin_movimientos (fecha);
CREATE INDEX IF NOT EXISTS fin_mov_cuenta_fecha ON fin_movimientos (cuenta_id, fecha);
CREATE TABLE IF NOT EXISTS fin_reglas (
  id           SERIAL PRIMARY KEY,
  texto        VARCHAR(120) NOT NULL,
  cuenta_id    INT REFERENCES fin_cuentas(id) ON DELETE CASCADE,
  signo        SMALLINT NOT NULL DEFAULT 0 CHECK (signo IN (-1, 0, 1)),
  categoria_id INT REFERENCES fin_categorias(id) ON DELETE CASCADE,
  sucursal_id  INT REFERENCES sucursales(id) ON DELETE SET NULL,
  orden        INT NOT NULL DEFAULT 100,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Informe semanal (agente analista: contable, logístico, económico, comercial y marketing) =====
CREATE TABLE IF NOT EXISTS informes_semanales (
  id           SERIAL PRIMARY KEY,
  desde        DATE NOT NULL,                 -- lunes
  hasta        DATE NOT NULL,                 -- domingo
  estado       VARCHAR(10) NOT NULL DEFAULT 'GENERANDO' CHECK (estado IN ('GENERANDO','LISTO','ERROR')),
  datos        JSONB,                         -- números que juntó la app (lo que leyó el agente)
  informe      JSONB,                         -- lo que escribió el agente
  modelo       VARCHAR(60),
  tokens       JSONB,
  error        VARCHAR(500),
  origen       VARCHAR(8) NOT NULL DEFAULT 'MANUAL',
  usuario_id   INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  terminado_en TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS informes_semanales_desde ON informes_semanales (desde DESC);
CREATE TABLE IF NOT EXISTS informe_propuestas (
  id             SERIAL PRIMARY KEY,
  informe_id     INT NOT NULL REFERENCES informes_semanales(id) ON DELETE CASCADE,
  orden          INT NOT NULL DEFAULT 0,
  local          VARCHAR(40) NOT NULL,
  area           VARCHAR(20) NOT NULL,
  titulo         VARCHAR(200) NOT NULL,
  datos          JSONB NOT NULL,              -- la propuesta completa (por qué, pasos, impacto…)
  impacto_mensual NUMERIC(14,2),
  estado         VARCHAR(10) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','EN_CURSO','HECHA','DESCARTADA')),
  nota           VARCHAR(500),
  actualizado_por INT REFERENCES usuarios(id) ON DELETE SET NULL,
  actualizado_en TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS informe_propuestas_inf ON informe_propuestas (informe_id);

-- ===== WhatsApp: agente de atención (un número por local) =====
CREATE TABLE IF NOT EXISTS wa_numeros (
  id              SERIAL PRIMARY KEY,
  sucursal_id     INT NOT NULL UNIQUE REFERENCES sucursales(id) ON DELETE CASCADE,
  phone_number_id VARCHAR(40),                 -- identificador del número en la API de WhatsApp (Meta)
  numero          VARCHAR(30),                 -- el número como lo ve la gente
  activo          BOOLEAN NOT NULL DEFAULT TRUE,   -- recibir y guardar mensajes
  agente_activo   BOOLEAN NOT NULL DEFAULT TRUE,   -- que el agente conteste
  pausa_horas     NUMERIC(5,2) NOT NULL DEFAULT 3, -- si alguien contesta a mano, el agente se calla este tiempo en ese chat
  info            TEXT,                        -- lo que el agente tiene que saber del local (horarios, dirección, promos, reglas)
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wa_conversaciones (
  id                SERIAL PRIMARY KEY,
  sucursal_id       INT REFERENCES sucursales(id) ON DELETE SET NULL,
  phone_number_id   VARCHAR(40),
  cliente_wa        VARCHAR(40) NOT NULL,      -- número del cliente (formato de WhatsApp, sin +)
  cliente_nombre    VARCHAR(120),
  modo              VARCHAR(8) NOT NULL DEFAULT 'BOT' CHECK (modo IN ('BOT','PERSONA')),
  persona_hasta     TIMESTAMPTZ,
  derivada          BOOLEAN NOT NULL DEFAULT FALSE,
  derivada_motivo   VARCHAR(300),
  prueba            BOOLEAN NOT NULL DEFAULT FALSE,
  no_leidos         INT NOT NULL DEFAULT 0,
  ultimo_en         TIMESTAMPTZ NOT NULL DEFAULT now(),
  ultimo_cliente_en TIMESTAMPTZ,
  creado_en         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (phone_number_id, cliente_wa)
);
CREATE INDEX IF NOT EXISTS wa_conv_ultimo ON wa_conversaciones (ultimo_en DESC);
CREATE TABLE IF NOT EXISTS wa_mensajes (
  id              BIGSERIAL PRIMARY KEY,
  conversacion_id INT NOT NULL REFERENCES wa_conversaciones(id) ON DELETE CASCADE,
  autor           VARCHAR(10) NOT NULL CHECK (autor IN ('CLIENTE','AGENTE','PERSONA','CELULAR','SISTEMA')),
  tipo            VARCHAR(20) NOT NULL DEFAULT 'text',
  texto           TEXT,
  wa_id           VARCHAR(120) UNIQUE,
  estado          VARCHAR(12),                 -- sent / delivered / read / failed
  error           VARCHAR(300),
  datos           JSONB,
  usuario_id      INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wa_msj_conv ON wa_mensajes (conversacion_id, id);

-- ===== Legajo del personal (cada empleado completa sus datos; RR. HH. completa los laborales) =====
CREATE TABLE IF NOT EXISTS personal_legajos (
  usuario_id        INT PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  -- datos personales (los completa el empleado)
  apellido          VARCHAR(80),
  nombres           VARCHAR(80),
  dni               VARCHAR(15),
  cuil              VARCHAR(15),
  nacimiento        DATE,
  nacionalidad      VARCHAR(40),
  estado_civil      VARCHAR(20),
  domicilio         VARCHAR(160),
  localidad         VARCHAR(80),
  telefono          VARCHAR(30),
  email             VARCHAR(120),
  emergencia_nombre VARCHAR(100),
  emergencia_vinculo VARCHAR(40),
  emergencia_tel    VARCHAR(30),
  obra_social       VARCHAR(80),
  afiliado          VARCHAR(40),
  salud_notas       VARCHAR(300),             -- alergias o algo que haya que saber en una emergencia (opcional)
  cbu_alias         VARCHAR(60),
  banco             VARCHAR(60),
  estudios          VARCHAR(60),
  talle_remera      VARCHAR(10),
  talle_pantalon    VARCHAR(10),
  calzado           VARCHAR(10),
  manipulador_vence DATE,                     -- carnet de manipulador de alimentos
  hijos             SMALLINT,
  -- datos laborales (solo quien gestiona legajos)
  ingreso           DATE,
  puesto            VARCHAR(60),
  sucursal_id       INT REFERENCES sucursales(id) ON DELETE SET NULL,
  contratacion      VARCHAR(20),              -- Relación de dependencia, Monotributo, Eventual, Pasantía
  categoria         VARCHAR(60),              -- categoría del convenio
  egreso            DATE,
  egreso_motivo     VARCHAR(120),
  notas_rrhh        TEXT,
  confirmado_en     TIMESTAMPTZ,              -- el empleado confirmó que sus datos están bien
  actualizado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_por   INT REFERENCES usuarios(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS personal_documentos (
  id          SERIAL PRIMARY KEY,
  usuario_id  INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo        VARCHAR(30) NOT NULL,            -- DNI_FRENTE, DNI_DORSO, CUIL, MANIPULADOR, CV, CERTIFICADO, CONTRATO, OTRO
  nombre      VARCHAR(160),
  mime        VARCHAR(80) NOT NULL,
  archivo     BYTEA NOT NULL,
  vence       DATE,
  subido_por  INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS personal_documentos_usuario ON personal_documentos (usuario_id);

-- ===== Trabajá con nosotros: búsquedas y postulaciones (página pública /trabaja) =====
CREATE TABLE IF NOT EXISTS empleo_puestos (
  id          SERIAL PRIMARY KEY,
  nombre      VARCHAR(60) NOT NULL,
  descripcion VARCHAR(400),
  sucursal_id INT REFERENCES sucursales(id) ON DELETE SET NULL,   -- vacío = cualquiera de los locales
  activo      BOOLEAN NOT NULL DEFAULT TRUE,
  orden       INT NOT NULL DEFAULT 100,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS postulaciones (
  id             SERIAL PRIMARY KEY,
  nombre         VARCHAR(80) NOT NULL,
  apellido       VARCHAR(80) NOT NULL,
  dni            VARCHAR(15),
  nacimiento     DATE,
  celular        VARCHAR(30) NOT NULL,
  email          VARCHAR(120),
  localidad      VARCHAR(80),
  instagram      VARCHAR(60),
  locales        JSONB NOT NULL DEFAULT '[]',
  puestos        JSONB NOT NULL DEFAULT '[]',
  disponibilidad JSONB NOT NULL DEFAULT '{}',
  experiencia    TEXT,
  mensaje        TEXT,
  cv_nombre      VARCHAR(160),
  cv_mime        VARCHAR(120),
  cv             BYTEA,
  foto_mime      VARCHAR(40),
  foto           BYTEA,
  estado         VARCHAR(12) NOT NULL DEFAULT 'NUEVA' CHECK (estado IN ('NUEVA','VISTA','ENTREVISTA','CONTRATADA','DESCARTADA')),
  estrellas      SMALLINT,
  notas          TEXT,
  resumen_ia     TEXT,
  ip             VARCHAR(60),
  visto_por      INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS postulaciones_creado ON postulaciones (creado_en DESC);
-- video de presentación (30 segundos), se sube aparte después de la postulación con un token de un solo uso
ALTER TABLE postulaciones ADD COLUMN IF NOT EXISTS video_mime VARCHAR(60);
ALTER TABLE postulaciones ADD COLUMN IF NOT EXISTS video BYTEA;
ALTER TABLE postulaciones ADD COLUMN IF NOT EXISTS video_seg SMALLINT;
ALTER TABLE postulaciones ADD COLUMN IF NOT EXISTS video_token VARCHAR(40);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM empleo_puestos) THEN
    INSERT INTO empleo_puestos (nombre, descripcion, orden) VALUES
      ('Mozo/a', 'Atención en el salón', 1), ('Barra / bartender', 'Tragos, cervezas y canillas', 2), ('Cocina', 'Cocinero/a y ayudante de cocina', 3),
      ('Bachero/a', 'Lavado y orden de cocina', 4), ('Cajero/a', 'Caja y atención en mostrador', 5), ('Delivery', 'Reparto con moto propia', 6);
  END IF;
END $$;


-- ===== App sin Fudo: todo sale de las ventas propias =====
-- Cliente del punto de venta que corresponde a un empleado: lo que va a su cuenta corriente es su consumo
ALTER TABLE pos_clientes ADD COLUMN IF NOT EXISTS usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_cli_usuario ON pos_clientes (usuario_id) WHERE usuario_id IS NOT NULL;
CREATE OR REPLACE VIEW consumos_equipo AS
  WITH cc AS (
    SELECT p.venta_id, SUM(p.monto - p.vuelto) AS monto FROM pos_pagos p JOIN pos_medios m ON m.id = p.medio_id
     WHERE NOT p.anulado AND p.tipo = 'VENTA' AND m.tipo = 'CUENTA_CORRIENTE' GROUP BY p.venta_id),
  it AS (
    SELECT i.*, CASE WHEN i.cortesia THEN 0 ELSE i.cantidad * i.precio END AS lista, SUM(CASE WHEN i.cortesia THEN 0 ELSE i.cantidad * i.precio END) OVER (PARTITION BY i.venta_id) AS lista_venta
      FROM pos_venta_items i WHERE i.estado <> 'ANULADO')
  SELECT it.id, c.usuario_id, v.sucursal_id, s.nombre AS sucursal, v.numero AS venta_id, v.cerrada_en AS fecha, it.nombre, it.cantidad,
         CASE WHEN it.lista_venta > 0 THEN it.lista * cc.monto / it.lista_venta ELSE 0 END AS importe, it.lista AS importe_lista
    FROM pos_ventas v JOIN cc ON cc.venta_id = v.id JOIN pos_clientes c ON c.id = v.cliente_id AND c.usuario_id IS NOT NULL
    JOIN sucursales s ON s.id = v.sucursal_id JOIN it ON it.venta_id = v.id
   WHERE v.estado = 'CERRADA';
-- Ventas por jornada (corte 6 h): las de la app y, en los días que no tienen, las que se carguen por archivo
CREATE OR REPLACE VIEW ventas_dias AS
  WITH app AS (SELECT ((cerrada_en AT TIME ZONE 'America/Argentina/Buenos_Aires') - interval '6 hours')::date AS fecha, sucursal_id, COUNT(*)::int AS tickets, SUM(total)::numeric AS total FROM pos_ventas WHERE estado = 'CERRADA' GROUP BY 1, 2)
  SELECT fecha, sucursal_id, tickets, total FROM app
  UNION ALL SELECT i.fecha, i.sucursal_id, i.tickets, i.total::numeric FROM ventas_imp_dias i WHERE NOT EXISTS (SELECT 1 FROM app a WHERE a.fecha = i.fecha AND a.sucursal_id = i.sucursal_id);
CREATE OR REPLACE VIEW ventas_cobros AS
  WITH app AS (SELECT ((p.creado_en AT TIME ZONE 'America/Argentina/Buenos_Aires') - interval '6 hours')::date AS fecha, p.sucursal_id, m.tipo::varchar AS tipo, SUM(p.monto - p.vuelto)::numeric AS monto, COUNT(*)::int AS cobros
                 FROM pos_pagos p JOIN pos_medios m ON m.id = p.medio_id WHERE NOT p.anulado AND p.tipo = 'VENTA' GROUP BY 1, 2, 3)
  SELECT fecha, sucursal_id, tipo, monto, cobros FROM app
  UNION ALL SELECT i.fecha, i.sucursal_id, i.tipo::varchar, i.monto::numeric, i.cobros FROM ventas_imp_cobros i WHERE NOT EXISTS (SELECT 1 FROM app a WHERE a.fecha = i.fecha AND a.sucursal_id = i.sucursal_id);
-- Consumos del personal descontados del sueldo: saldan la cuenta corriente del empleado
ALTER TABLE pos_cc_movs ADD COLUMN IF NOT EXISTS liquidacion_id INT REFERENCES liquidaciones(id) ON DELETE CASCADE;

-- Productos: SUCURSAL (Bar, Galpón o ambos) > CATEGORÍA > SUBCATEGORÍA > producto. Ingredientes: SUCURSAL > CATEGORÍA > ingrediente.
-- Una sola vez: las categorías de antes pasan a subcategoría de Entrantes, Principal, Postre, Bebidas, Eventos, Envios u Otros.
ALTER TABLE categorias DROP COLUMN IF EXISTS grupo;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'mig_categorias_niveles') AND EXISTS (SELECT 1 FROM productos WHERE tipo = 'PRODUCTO') THEN
    CREATE TEMP TABLE mapa_cat ON COMMIT DROP AS
      SELECT de, CASE
        WHEN de = 'Entrantes' THEN 'ENTRANTES / Entrantes'
        WHEN split_part(de, ' / ', 1) IN ('Picoteo', 'Papas', 'Empanadas', 'Ensaladas') THEN 'ENTRANTES / ' || hoja
        WHEN split_part(de, ' / ', 1) IN ('Platos Principales', 'Pizzas', 'Hamburguesas', 'Crispys', 'Sandwiches', 'Panchos') THEN 'PRINCIPAL / ' || hoja
        WHEN de = 'Postres' THEN 'POSTRE / Postres'
        WHEN split_part(de, ' / ', 1) IN ('Bebidas', 'Bebidas sin Alcohol', 'CAFÉ', 'Cervezas en Canilla', 'Tragos', 'Vinos', 'Vinos Seleccionados - Cava de Vinilo') THEN 'BEBIDAS / ' || hoja
        WHEN de = 'Eventos' THEN 'EVENTOS / Eventos'
        WHEN de = 'DIA JUNIN' THEN 'EVENTOS / DIA JUNIN'
        WHEN de IN ('Pedidos Ya', 'Pedidos Ya / Productos', 'Otros / 1PEDIDOS YA') THEN 'ENVIOS / Pedidos Ya'
        WHEN de = 'Pedidos Ya / Opciones' THEN 'ENVIOS / Opciones Pedidos Ya'
        WHEN de = 'Otros / Envios' THEN 'ENVIOS / Envios'
        ELSE 'OTROS / ' || hoja END AS a
      FROM (SELECT DISTINCT categoria AS de, CASE WHEN strpos(categoria, ' / ') > 0 THEN substr(categoria, strpos(categoria, ' / ') + 3) ELSE categoria END AS hoja
            FROM productos WHERE tipo = 'PRODUCTO' AND categoria <> '') t
      WHERE split_part(de, ' / ', 1) NOT IN ('ENTRANTES', 'PRINCIPAL', 'POSTRE', 'BEBIDAS', 'EVENTOS', 'ENVIOS', 'OTROS');
    UPDATE productos p SET categoria = m.a, actualizado_en = now() FROM mapa_cat m WHERE p.tipo = 'PRODUCTO' AND p.categoria = m.de;
    -- El árbol se arma de nuevo con lo que usan los productos
    DELETE FROM categorias WHERE tipo = 'PRODUCTO';
    INSERT INTO categorias (tipo, nombre, orden) SELECT 'PRODUCTO', n, o FROM unnest(ARRAY['ENTRANTES', 'PRINCIPAL', 'POSTRE', 'BEBIDAS', 'EVENTOS', 'ENVIOS', 'OTROS']) WITH ORDINALITY AS t(n, o);
    INSERT INTO categorias (tipo, nombre, padre_id)
      SELECT DISTINCT 'PRODUCTO', substr(p.categoria, strpos(p.categoria, ' / ') + 3), c.id FROM productos p JOIN categorias c ON c.tipo = 'PRODUCTO' AND c.padre_id IS NULL AND c.nombre = split_part(p.categoria, ' / ', 1)
      WHERE p.tipo = 'PRODUCTO' AND strpos(p.categoria, ' / ') > 0 ON CONFLICT DO NOTHING;
    -- Sin sucursal = de los dos locales: queda explícito
    INSERT INTO producto_sucursales (producto_id, sucursal_id) SELECT p.id, s.id FROM productos p CROSS JOIN sucursales s
      WHERE s.activo AND NOT EXISTS (SELECT 1 FROM producto_sucursales x WHERE x.producto_id = p.id) ON CONFLICT DO NOTHING;
    DELETE FROM app_config WHERE clave = 'mig_categorias_grupo';
    INSERT INTO app_config (clave, valor) VALUES ('mig_categorias_niveles', '1');
  END IF;
END $$;

-- Stock con decimales (ml de una botella, gramos): una sola vez
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT table_name t, column_name c FROM information_schema.columns WHERE table_schema = 'public' AND data_type = 'integer' AND (table_name, column_name) IN
    (('stock','cantidad'),('stock_minimos','minimo'),('movimiento_items','cantidad'),('pedido_items','cantidad'),('pedido_items','cantidad_entregada'),('oc_items','cantidad'),('oc_items','cantidad_recibida'),('receta_insumos','cantidad'),('conteo_items','cantidad'),('gasto_items','cantidad'))
  LOOP EXECUTE format('ALTER TABLE %I ALTER COLUMN %I TYPE NUMERIC(12,3)', r.t, r.c); END LOOP;
END $$;
-- Variantes: productos con el mismo grupo se muestran como uno solo con opciones (BURGER BACON: SIMPLE / DOBLE). Cada opción conserva su precio, ficha y stock.
ALTER TABLE productos ADD COLUMN IF NOT EXISTS variante_grupo VARCHAR(120);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS variante VARCHAR(40);
-- Ingredientes que se compran por envase: costo por unidad = costo_envase / contenido
ALTER TABLE productos ADD COLUMN IF NOT EXISTS contenido NUMERIC(10,3);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS costo_envase NUMERIC(14,2);

-- Productos, ingredientes y categorías: nombre, descripción y notas siempre en MAYÚSCULA, vengan de donde vengan
CREATE OR REPLACE FUNCTION productos_mayuscula() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  NEW.nombre := upper(NEW.nombre); NEW.categoria := upper(NEW.categoria); NEW.descripcion := upper(NEW.descripcion); NEW.nota_alerta := upper(NEW.nota_alerta);
  NEW.variante_grupo := upper(NEW.variante_grupo); NEW.variante := upper(NEW.variante);
  RETURN NEW; END $$;
ALTER TABLE proveedores ADD COLUMN IF NOT EXISTS rubro VARCHAR(60);
-- Proveedores: nombre siempre en mayúscula y sin espacios de más
CREATE OR REPLACE FUNCTION proveedores_mayuscula() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.nombre := upper(btrim(regexp_replace(NEW.nombre, '\s+', ' ', 'g'))); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_proveedores_mayuscula ON proveedores;
CREATE TRIGGER trg_proveedores_mayuscula BEFORE INSERT OR UPDATE ON proveedores FOR EACH ROW EXECUTE FUNCTION proveedores_mayuscula();
CREATE OR REPLACE FUNCTION categorias_mayuscula() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.nombre := upper(NEW.nombre); RETURN NEW; END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'tr_productos_mayuscula') THEN
    CREATE TRIGGER tr_productos_mayuscula BEFORE INSERT OR UPDATE ON productos FOR EACH ROW EXECUTE FUNCTION productos_mayuscula();
    CREATE TRIGGER tr_categorias_mayuscula BEFORE INSERT OR UPDATE ON categorias FOR EACH ROW EXECUTE FUNCTION categorias_mayuscula();
  END IF;
  UPDATE categorias SET nombre = nombre WHERE nombre <> upper(nombre);
  UPDATE productos SET nombre = nombre WHERE nombre <> upper(nombre) OR categoria <> upper(categoria) OR descripcion <> upper(descripcion) OR nota_alerta <> upper(nota_alerta);
END $$;
-- Secciones de las cartas, también en mayúscula (una sola vez)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_config WHERE clave = 'mig_cartas_mayuscula') THEN
    UPDATE pos_carta_items SET seccion = upper(seccion) WHERE seccion <> upper(seccion);
    UPDATE pos_cartas SET secciones = upper(secciones) WHERE secciones IS NOT NULL;
    INSERT INTO app_config (clave, valor) VALUES ('mig_cartas_mayuscula', '1');
  END IF;
END $$;

-- Cartas: diseño de la hoja (posición de las secciones, colores), fondo propio y código para el QR público
ALTER TABLE pos_cartas ADD COLUMN IF NOT EXISTS diseno TEXT;
ALTER TABLE pos_cartas ADD COLUMN IF NOT EXISTS codigo VARCHAR(24);
CREATE UNIQUE INDEX IF NOT EXISTS ux_pos_cartas_codigo ON pos_cartas (codigo) WHERE codigo IS NOT NULL;
CREATE TABLE IF NOT EXISTS pos_carta_fondos (
  carta_id INT PRIMARY KEY REFERENCES pos_cartas(id) ON DELETE CASCADE,
  mime     VARCHAR(20) NOT NULL,
  b64      TEXT NOT NULL,
  version  VARCHAR(16) NOT NULL
);

-- Cartas: nombre y descripción propios de la carta (vacío = los del producto)
ALTER TABLE pos_carta_items ADD COLUMN IF NOT EXISTS nombre VARCHAR(120);
ALTER TABLE pos_carta_items ADD COLUMN IF NOT EXISTS descripcion TEXT;

-- Cartas: un fondo por hoja, y nombre propio de varios renglones (cada renglón se muestra como un producto con el mismo precio)
ALTER TABLE pos_carta_items ALTER COLUMN nombre TYPE TEXT;
ALTER TABLE pos_carta_fondos ADD COLUMN IF NOT EXISTS pagina INT NOT NULL DEFAULT 0;
DO $$ BEGIN
  IF (SELECT array_length(conkey, 1) FROM pg_constraint WHERE conrelid = 'pos_carta_fondos'::regclass AND contype = 'p') = 1 THEN
    ALTER TABLE pos_carta_fondos DROP CONSTRAINT pos_carta_fondos_pkey;
    ALTER TABLE pos_carta_fondos ADD PRIMARY KEY (carta_id, pagina);
  END IF;
END $$;

-- Cada canilla es un producto: sus tamaños (pinta, jarra…) son productos propios que siguen al barril conectado
ALTER TABLE canillas ADD COLUMN IF NOT EXISTS en_venta BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE canilla_productos ADD COLUMN IF NOT EXISTS propio BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE canilla_productos ADD COLUMN IF NOT EXISTS tamano VARCHAR(30);
ALTER TABLE canilla_productos ADD COLUMN IF NOT EXISTS quitado BOOLEAN NOT NULL DEFAULT FALSE;

-- ===== Cazador de ofertas (parte de VINILOS): ofertas escondidas en el mapa que el cliente atrapa al acercarse =====
CREATE TABLE IF NOT EXISTS caza_ofertas (
  id          SERIAL PRIMARY KEY,
  sucursal_id INT REFERENCES sucursales(id) ON DELETE CASCADE,   -- vacío = se puede usar en los dos locales
  titulo      VARCHAR(80) NOT NULL,
  descuento   VARCHAR(20),                                      -- lo que se lee grande: 2x1, 30% OFF, REGALO
  descripcion VARCHAR(250),
  lat         NUMERIC(10,7) NOT NULL,
  lng         NUMERIC(10,7) NOT NULL,
  radio_m     INT NOT NULL DEFAULT 60 CHECK (radio_m BETWEEN 15 AND 500),
  desde       TIMESTAMPTZ NOT NULL,
  hasta       TIMESTAMPTZ NOT NULL,
  cupo        INT CHECK (cupo > 0),                             -- vacío = sin límite
  rareza      VARCHAR(10) NOT NULL DEFAULT 'COMUN' CHECK (rareza IN ('COMUN','RARA','LEGENDARIA')),
  coins       INT NOT NULL DEFAULT 0 CHECK (coins >= 0),        -- coins de regalo al usarla en caja
  dias_uso    INT NOT NULL DEFAULT 7 CHECK (dias_uso BETWEEN 1 AND 90),
  activa      BOOLEAN NOT NULL DEFAULT TRUE,
  borrada     BOOLEAN NOT NULL DEFAULT FALSE,
  creado_por  INT REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE caza_ofertas ADD COLUMN IF NOT EXISTS ver_m INT CHECK (ver_m BETWEEN 15 AND 5000); -- a cuántos metros aparece en el mapa (vacío = se ve siempre)
ALTER TABLE caza_ofertas ADD COLUMN IF NOT EXISTS usar_hasta TIMESTAMPTZ; -- fecha fija para usarla en el local (vacío = dias_uso desde que la cazan)
CREATE TABLE IF NOT EXISTS caza_capturas (
  id          SERIAL PRIMARY KEY,
  oferta_id   INT NOT NULL REFERENCES caza_ofertas(id) ON DELETE CASCADE,
  cliente_id  INT NOT NULL REFERENCES coins_clientes(id) ON DELETE CASCADE,
  codigo      VARCHAR(10) NOT NULL UNIQUE,
  vence       TIMESTAMPTZ NOT NULL,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  usado_en    TIMESTAMPTZ,
  usado_por   INT REFERENCES usuarios(id) ON DELETE SET NULL,
  sucursal_id INT REFERENCES sucursales(id) ON DELETE SET NULL, -- dónde la usó
  UNIQUE (oferta_id, cliente_id)
);
-- Tiro al trago: juego con la cámara dentro del local. Cada premio de cada noche usa una fila de caza_ofertas (juego = 'TIRO', borrada, fuera del mapa),
-- así el premio usa los mismos códigos, la misma mochila y la misma validación en caja.
ALTER TABLE caza_ofertas ADD COLUMN IF NOT EXISTS juego TEXT;
ALTER TABLE caza_ofertas ADD COLUMN IF NOT EXISTS noche DATE;
CREATE INDEX IF NOT EXISTS caza_ofertas_tiro ON caza_ofertas (sucursal_id, noche) WHERE juego = 'TIRO';
CREATE TABLE IF NOT EXISTS tiro_config (
  sucursal_id INT PRIMARY KEY REFERENCES sucursales(id),
  activo BOOLEAN NOT NULL DEFAULT FALSE,
  premio TEXT NOT NULL DEFAULT 'TRAGO DE LA CASA',
  condiciones TEXT,
  por_noche INT NOT NULL DEFAULT 5 CHECK (por_noche BETWEEN 1 AND 200),
  intentos INT NOT NULL DEFAULT 1 CHECK (intentos BETWEEN 1 AND 10),
  tiros INT NOT NULL DEFAULT 3 CHECK (tiros BETWEEN 1 AND 12),
  dificultad INT NOT NULL DEFAULT 2 CHECK (dificultad BETWEEN 1 AND 3),
  dias_uso INT NOT NULL DEFAULT 1 CHECK (dias_uso BETWEEN 1 AND 60),
  radio_m INT NOT NULL DEFAULT 150 CHECK (radio_m BETWEEN 30 AND 1000)
);
CREATE TABLE IF NOT EXISTS tiro_partidas (
  id BIGSERIAL PRIMARY KEY,
  sucursal_id INT NOT NULL REFERENCES sucursales(id),
  cliente_id BIGINT NOT NULL REFERENCES coins_clientes(id) ON DELETE CASCADE,
  noche DATE NOT NULL,
  vuelos JSONB NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  terminada_en TIMESTAMPTZ,
  gano BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS tiro_partidas_noche ON tiro_partidas (sucursal_id, noche);
CREATE INDEX IF NOT EXISTS idx_caza_capt_cli ON caza_capturas (cliente_id, creado_en);
