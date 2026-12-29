exec(open('api.py').read())
import re,os,glob,datetime
V='/home/claude/vinilo/'; rd=lambda f:open(V+f).read()
# --- API ---
DESC={}
for f in sorted(glob.glob(V+'src/*.js')):
    L=open(f).read().split('\n'); d=''
    for l in L[:12]:
        if l.startswith('//'): d+=(' ' if d else '')+l[2:].strip()
        elif d: break
    DESC['src/'+os.path.basename(f)]=(re.split(r'(?<=\.) ',d+' ')[0].rstrip(':., ')+'.' if d else '')
DESC.update({'src/auth.js':'Contraseñas (scrypt) y tokens de sesión (HMAC-SHA256).','src/db.js':'Conexión a Postgres, transacciones y arranque de la base.','server.js':'Servidor HTTP, ruteo, archivos estáticos, usuarios, productos, stock, movimientos y notas de pedido.','src/canillas.js':'Canillas y barriles de cerveza, con el consumo calculado desde las ventas.','src/costos.js':'Costos de ingredientes, fichas de costo y objetivos.','src/cartas.js':'Cartas por local: secciones, precios propios, diseño y versión pública.','src/reservas.js':'Página web para clientes y reservas.','src/tablero.js':'Tablero en vivo de cada local.'})
rutas=[]
def permiso(b):
    p=re.findall(r"permitir(?:Alguno)?\(user, ([^)]*)\)",b[:900]); q=[]
    for x in p[:1]: q+=re.findall(r"'(\w+)'",x)
    if 'soloAdmin(' in b[:500] or re.search(r"rol !== 'ADMIN'",b[:400]): q=['ADMIN']
    if not q and 'algunoPos(' in b[:400]: q=['alguno del POS']
    return ' o '.join(dict.fromkeys(q))
for f in ['server.js']+sorted(DESC):
    if f=='server.js' and any(r[0]=='server.js' for r in rutas): continue
    s=rd(f); ms=list(re.finditer(r"(?<![\w.])route\('(\w+)', '([^']+)'",s))
    for i,m in enumerate(ms):
        fin=ms[i+1].start() if i+1<len(ms) else len(s); b=s[m.start():fin]; pub='auth: false' in b.split("\n  route(")[0][-600:] or 'auth: false' in b
        rutas.append((f,m[1],m[2],'pública' if pub else permiso(b) or 'sesión iniciada'))
# --- base ---
cols=[l.split('|') for l in sql("select c.table_name,c.column_name,case when c.data_type='character varying' then 'varchar'||coalesce('('||c.character_maximum_length||')','') when c.data_type like 'timestamp%' then 'timestamptz' when c.data_type='numeric' then 'numeric('||c.numeric_precision||','||c.numeric_scale||')' when c.data_type='ARRAY' then c.udt_name else c.data_type end,c.is_nullable from information_schema.columns c join information_schema.tables t on t.table_name=c.table_name and t.table_schema=c.table_schema and t.table_type='BASE TABLE' where c.table_schema='public' order by c.table_name,c.ordinal_position").split('\n')]
vistas=sql("select table_name from information_schema.views where table_schema='public'").split()
fk={}
for l in sql("select conrelid::regclass,a.attname,confrelid::regclass from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] where contype='f' and connamespace='public'::regnamespace").split('\n'): t,c,r=l.split('|'); fk[(t,c)]=r
pk={}
for l in sql("select conrelid::regclass,string_agg(a.attname,',') from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey) where contype='p' and connamespace='public'::regnamespace group by 1").split('\n'): t,c=l.split('|'); pk[t]=c.split(',')
T={}
for t,c,ty,nu in cols: T.setdefault(t,[]).append((c,ty,nu))
GR=[('Usuarios y accesos',['usuarios','roles','usuario_sucursales','login_log','sucursales']),('Productos y categorías',['productos','producto_','categorias','categoria_','recetas','receta_','cp_']),('Costos',['costo_','costo']),('Stock y movimientos',['almacenes','stock','movimiento','pedido_items','pedidos','conteo','logistica_']),('Compras, proveedores y gastos',['proveedores','ordenes_','oc_','gasto','gastos']),('Punto de venta',['pos_','canilla','barril','presupuestos','reservas','web_']),('Ventas y reportes',['ventas_','ipc_','informe']),('Bancos',['fin_']),('Personal',['fichadas','fichar_','relojes','programacion','eventos','solicitud','sueldo_','feriados','liquidacion','personal_','postulaciones','empleo_','consumo','usuario_fudo','consumos']),('Clientes y juegos',['coins_','juego_','wa_']),('Checklist, avisos y sistema',[''])]
def grupo(t):
    for g,ps in GR:
        if any(t==p or (p.endswith('_') and t.startswith(p)) or (p and not p.endswith('_') and t.startswith(p)) or p=='' for p in ps): return g
# --- permisos, entorno ---
perms=re.findall(r"grupo: '([^']+)', clave: '([^']+)', menu: '([^']+)', desc: '([^']+)'(?:, requiere: '([^']+)')?",rd('src/permisos.js'))
envs={}
for f in ['server.js']+list(DESC):
    for e in re.findall(r'process\.env\.([A-Z_]+)',rd(f)): envs.setdefault(e,set()).add(f.replace('src/',''))
for e in re.findall(r"clave: '([A-Z_]+)'",rd('src/parametros.js')): envs.setdefault(e,set()).add('parametros.js')
ED={'DATABASE_URL':'Conexión a Postgres. Obligatoria.','SESSION_SECRET':'Firma de las sesiones. Si falta, se generan al azar y se cierran en cada reinicio.','CONFIG_SECRET':'Llave para cifrar las claves cargadas en la app. Si falta se usa SESSION_SECRET. Si cambia, hay que volver a cargarlas.','ADMIN_USER':'Usuario del primer administrador (por defecto admin).','ADMIN_PASSWORD':'Contraseña del primer administrador. Solo se usa si no hay ninguno.','PORT':'Puerto HTTP. Lo pone Render (local: 3000).','PGSSL':'true para forzar SSL en la base.','PUBLIC_URL':'Dirección pública, para armar links y QR.','RENDER_EXTERNAL_URL':'La pone Render; reemplaza a PUBLIC_URL si falta.','APP_URL':'Alternativa a PUBLIC_URL.','ORIGEN_DATABASE_URL':'Base de la app anterior, solo lectura. Se usó una vez para copiar los maestros; se puede quitar.','VAPID_PUBLIC_KEY':'Clave pública de notificaciones push. Si falta, se genera y se guarda en la base.','VAPID_PRIVATE_KEY':'Clave privada de notificaciones push.','VAPID_SUBJECT':'Contacto para el servicio push.','CROSSCHEX_API_KEY':'Reloj CrossChex.','CROSSCHEX_API_SECRET':'Reloj CrossChex.','CROSSCHEX_CORTE_HORA':'Hora de corte de la jornada.','CROSSCHEX_SYNC_MINUTES':'Cada cuánto se traen las fichadas.','CROSSCHEX_ESPERA_MS':'Espera entre consultas al reloj.','ANTHROPIC_API_KEY':'Claude: lectura de facturas y DNI, asistente, informe semanal, WhatsApp y CV.','GASTOS_MODEL':'Modelo para leer facturas.','VINILITO_MODEL':'Modelo del asistente interno.','VINILITO_ADMIN_MODEL':'Modelo del asistente para administradores.','INFORME_MODEL':'Modelo del informe semanal.','INFORME_AUTO':'Informe automático de los lunes. Se apaga con 0.','LEGAJO_MODEL':'Modelo para leer el DNI.','EMPLEO_MODEL':'Modelo para resumir CV.','WA_MODEL':'Modelo del asistente de WhatsApp.','WHATSAPP_TOKEN':'Token de la Cloud API de Meta.','WHATSAPP_PHONE_ID':'Número que manda los avisos.','WHATSAPP_LANG':'Idioma de las plantillas.','WA_APP_SECRET':'Verifica la firma de los mensajes entrantes.','WA_VERIFY_TOKEN':'Verificación del webhook de Meta.','WA_ESPERA_MS':'Espera antes de contestar, para juntar mensajes.','ARCA_CERT':'Certificado de ARCA (PEM o base64). También ARCA_CERT_<CUIT>.','ARCA_KEY':'Clave privada de ARCA. También ARCA_KEY_<CUIT>.','MP_ACCESS_TOKEN':'Mercado Pago, cuenta del Galpón.','MP_ACCESS_TOKEN_BAR':'Mercado Pago, cuenta del Bar.','FIN_SYNC_MINUTES':'Cada cuánto se traen movimientos de Mercado Pago.','CLIMA_CIUDAD':'Ciudad del pronóstico.','CLIMA_LAT':'Latitud.','CLIMA_LON':'Longitud.'}
# --- archivos front ---
FR={'app.js':'Aplicación principal: ingreso, menú, ruteo por hash y la mayoría de las pantallas','pos.js':'Pantallas del punto de venta (se carga al entrar)','logistica.js':'Pantallas de Logística (se carga al entrar)','rrhh.js':'Pantallas de Recursos Humanos (se carga al entrar)','gastos.js':'Pantallas de gastos y pagos (se carga al entrar)','listo.js':'Cartel «pedido listo» para el camarero','vender.js':'App de ventas para camareros y terminales (/vender)','iconos.js':'Dibujos propios en SVG y su relación con módulos y categorías','estilo.js':'Capa que viste cada pantalla: títulos con ícono, logos y tablas como fichas en el celular','carta-diseno.js':'Editor del diseño de cartas','carta-hoja.js':'Dibujo de la hoja de la carta y su PDF','sw.js':'Service worker: recibe notificaciones push','pos-puente.js':'Puente de impresión que corre en una PC del local','navidad-anim.js':'Animación navideña','kart-motor.js':'Motor del juego de karts','kart-pistas.js':'Pistas del juego de karts'}
lin=lambda f:len(rd(f).split('\n'))
esc=lambda s:s.replace('|','\\|')
def tb(h,rs): return '| '+' | '.join(h)+' |\n|'+'---|'*len(h)+'\n'+'\n'.join('| '+' | '.join(esc(str(x)) for x in r)+' |' for r in rs)+'\n'
npub=sum(r[3]=='pública' for r in rutas)
commit=subprocess.run(['git','-C',V,'rev-parse','--short','HEAD'],capture_output=True,text=True).stdout.strip()
roles=[('ADMIN','Administrador',''),('ENCARGADO','Encargado','verStock,minimos,verPedidos,crearPedido,reservas,verCompras,compras,gastos,gastosBorrador,proveedores,recibir,contar,cerrarConteo,checklist,solicitudes,misHoras,programacion,verHoras,productos,checklistConfig'),('EMPLEADO','Empleado','verStock,minimos,reservas,contar,cerrarConteo,checklist,solicitudes,misHoras'),('CAJERO','Cajero','posVender,posCobrar,posCaja,posCuentas,posReportes'),('MOZO','Mozo','posVender'),('COCINA','Cocina / Barra','posCocina'),('RECEPTOR','Receptor','verStock,verPedidos,atenderPedido,verCompras,recibir,transferir,consumir,verMovimientos'),('REQUIRENTE','Requirente','verPedidos,crearPedido'),('PROVEEDOR','Proveedor','portalProveedor')]; uso={'ADMIN':3,'ENCARGADO':4,'EMPLEADO':11}
M=f'''# VINILO APP · Especificación técnica

Versión del 29 de diciembre de 2026 · rama `sin-fudo` · código `{commit}`

Este documento describe cómo está construida la app: componentes, datos, seguridad, integraciones, despliegue y mantenimiento. Las listas de rutas, tablas, permisos y variables salen del propio código y de la base, no de memoria. No contiene claves ni contraseñas.

## 1. Resumen

VINILO APP maneja los dos locales, **Vinilo Bar** y **El Galpón**: ventas, stock, compras, personal, clientes y reportes. Es una sola aplicación web, para celular y computadora.

{tb(['Aspecto','Valor'],[['Servidor','Node.js 18 o más nuevo (Render usa 20), sin framework'],['Dependencias','Una: `pg` (cliente de PostgreSQL)'],['Base de datos','PostgreSQL'],['Pantallas','HTML, CSS y JavaScript sin framework ni compilación'],['Alojamiento','Render, región Oregon: un servicio web y una base'],['Código',f'{sum(lin(f) for f in DESC):,} líneas de servidor, {sum(lin("public/"+f) for f in FR):,} de pantallas'.replace(',','.')],['API',f'{len(rutas)} rutas, {npub} públicas'],['Datos',f'{len(T)} tablas y {len(vistas)} vistas']])}
### Direcciones

{tb(['Qué','Dirección o identificador'],[['App nueva','https://vinilo-nueva-qvnk.onrender.com'],['Servicio en Render','`vinilo-nueva` · srv-dcp98nkipgvc73a1eqt0'],['Base en Render','`vinilo-nueva-db` · dpg-dcp98asipgvc73a1dgug-a'],['Repositorio','github.com/ezecrox/VINILO, rama `sin-fudo`'],['App anterior','https://vinilo-almacen.onrender.com, rama `main`. Funciona aparte y no comparte datos.']])}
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
- **Respuestas.** JSON. Los errores vuelven como `{{"error": "mensaje"}}` con su código HTTP: 400 datos inválidos, 401 sin sesión, 403 sin permiso, 404 no existe, 409 conflicto, 500 interno.
- **Límite de carga:** 15 MB por pedido.
- **Una sola instancia.** Las salas de los juegos, los límites de intentos y el contador de cambios del POS viven en memoria. Para correr más de una instancia habría que llevarlos a la base o a un servicio compartido.

### Actualización en vivo

El POS no usa WebSocket. Cada pantalla consulta `/api/pos/version` cada 2 a 4 segundos: es un número por local que sube con cada cambio. Solo si cambió se vuelven a pedir los datos. El cartel de pedido listo consulta `/api/pos/listos` cada 4 segundos.

## 3. Código

### Servidor

{tb(['Archivo','Líneas','Qué hace'],[[f'`{f}`',lin(f),DESC[f]] for f in ['server.js']+[x for x in sorted(DESC) if x!='server.js']])}
### Pantallas (`public/`)

{tb(['Archivo','Líneas','Qué hace'],[[f'`{f}`',lin('public/'+f),d] for f,d in FR.items()])}
Los estilos están en `styles.css` (base), `calma.css` (diseño actual), `estilo.css` (última capa, manda sobre las demás), `gastos.css` y `vender.css`.

**Caché.** El navegador revalida siempre (ETag). Además, los archivos se piden con un número de versión (`app.js?v=…`): al cambiar uno hay que subir ese número en `index.html`, `vender.html` o en la función que lo carga.

### Páginas

{tb(['Dirección','Para quién','Qué es'],[['/','Equipo','App principal'],['/vender','Equipo','App de ventas'],['/web, /reserva, /carta','Clientes','Página de los locales, reservas y carta'],['/menu','Clientes','Carta del QR'],['/pedir','Clientes','Pedido online'],['/coins','Clientes','Vinilo Coins'],['/presupuesto','Clientes','Presupuesto de un evento, con link secreto'],['/trabaja','Público','Postulaciones'],['/jugar, /pong, /hornos, /laberinto, /karts','Clientes','Juegos'],['/fichar-qr','Tablet del local','QR para fichar'],['/canillas-tv','Tele del local','Pizarra de canillas'],['/healthz','Render','Control de que la app responde']])}
## 4. Seguridad

- **Contraseñas:** scrypt con sal propia de 16 bytes. Nunca se guardan en texto.
- **Sesión:** token firmado con HMAC-SHA256, válido 12 horas, enviado en `Authorization: Bearer`. Se guarda en el navegador. En cada pedido se vuelve a leer el usuario, así que desactivarlo o cambiarle el rol tiene efecto enseguida.
- **Permisos:** se controlan en el servidor, ruta por ruta. La pantalla solo oculta lo que no corresponde.
- **Alcance por local:** el rol limita los almacenes y las sucursales asignadas limitan ventas, productos y personal.
- **Ver como:** un administrador puede mirar la app como otra persona, en modo de solo lectura.
- **Claves de servicios:** cifradas en la base con AES-256-GCM. La app muestra solo los últimos 4 caracteres.
- **SQL:** consultas con parámetros.
- **Webhook de WhatsApp:** se verifica la firma de Meta.
- **Páginas públicas:** usan identificadores al azar para reservas, pedidos y presupuestos, y límite de intentos en los pedidos online y en Vinilo Coins.
- **Archivos públicos:** todo lo que está en `public/`, incluidos los manuales, se puede abrir sin usuario. No hay que poner ahí nada reservado.

### Roles

{tb(['Rol','Personas','Permisos'],[[f'{n} (`{c}`)',uso.get(c,0),'Todos' if c=='ADMIN' else 'Solo sus pedidos' if c=='PROVEEDOR' else ', '.join(p.split(','))] for c,n,p in roles])}
Se cambian en Sistema → Usuarios y roles. La tabla muestra cómo estaban en la app real el 29 de diciembre de 2026.

### Permisos

{tb(['Permiso','Grupo','Permite','Necesita'],[[f'`{c}`',g,d,f'`{r}`' if r else ''] for g,c,m,d,r in perms])}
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

'''
for g,_ in GR:
    ts=[t for t in T if grupo(t)==g]
    if not ts: continue
    M+=f'#### {g}\n\n'
    M+=tb(['Tabla','Columnas'],[[f'`{t}`',', '.join(f"{'**PK** ' if c in pk.get(t,[]) else ''}{c}{chr(92)+'*' if nu=='NO' and c not in pk.get(t,[]) else ''} <em>{ty}</em>{' → '+fk[(t,c)] if (t,c) in fk else ''}" for c,ty,nu in T[t])] for t in ts])+'\n'
M+=f'''**Vistas:** {', '.join(f'`{v}`' for v in vistas)}. Las vistas de ventas juntan lo vendido en la app con lo cargado por archivo.

## 6. API

Todas las rutas empiezan con `/api/`, salvo `/healthz`. La columna Acceso es el permiso que se controla al entrar a la ruta. «Sesión iniciada» quiere decir que alcanza con estar identificado, o que el control depende de los datos pedidos.

'''
for f in ['server.js']+[x for x in sorted(DESC) if x!='server.js']:
    rs=[r for r in rutas if r[0]==f]
    if rs: M+=f'#### `{f}`\n\n'+tb(['Método','Ruta','Acceso'],[[r[1],f'`{r[2]}`',r[3]] for r in rs])+'\n'
M+=f'''## 7. Integraciones

{tb(['Servicio','Para qué','Cómo se conecta'],[['ARCA','Factura electrónica A, B, C y notas de crédito','WSAA con certificado y WSFEv1. Homologación o producción según la configuración de cada local.'],['Mercado Pago','Movimientos y saldos de la billetera','API con token de cada cuenta. Se actualiza solo.'],['WhatsApp Cloud API (Meta)','Avisos al equipo y a proveedores, y asistente para clientes','Token, un número por local y webhook en `/api/wa/webhook`'],['CrossChex Cloud','Fichadas del reloj','API con clave y secreto. Una consulta cada 15 segundos.'],['Anthropic (Claude)','Leer facturas y DNI, resumir CV, asistente Vinilito, informe semanal y WhatsApp','API de mensajes. Tiene costo por uso.'],['Open-Meteo','Pronóstico de la noche','Sin clave'],['Web Push','Notificaciones al celular','VAPID, sin intermediarios'],['Comanderas','Imprimir comandas y tickets','`pos-puente.js` en una PC del local consulta cada 2 segundos y manda ESC/POS al puerto 9100']])}
Si falta la clave de un servicio, esa función queda apagada y el resto de la app sigue andando.

## 8. Tareas automáticas

{tb(['Tarea','Cada cuánto','Archivo'],[['Notificaciones programadas','30 segundos. Si el servidor estuvo dormido, manda las de los últimos 20 minutos.','push.js'],['Fichadas del reloj','Según CROSSCHEX_SYNC_MINUTES, y al arrancar','crosschex.js'],['Movimientos de Mercado Pago','Según FIN_SYNC_MINUTES','finanzas.js'],['Informe semanal','Revisa cada 20 minutos y lo genera los lunes a la mañana','informes.js'],['Vencimiento de cupones','30 minutos','coins.js'],['Limpieza de salas de juegos','5 minutos','pong, hornos, laberinto, karts']])}
Corren dentro del servidor. En el plan gratuito de Render el servicio se duerme si nadie lo usa, y mientras duerme no corren.

## 9. Configuración

Las variables se cargan en Render → Environment. Las de servicios también se pueden cargar en Sistema → Integraciones y claves: **lo cargado en la app tiene prioridad**.

{tb(['Variable','Para qué','La usa'],[[f'`{e}`',ED.get(e,'Ajuste interno o para pruebas.'),', '.join(sorted(envs[e]))] for e in sorted(envs,key=lambda e:(e not in ED,e))])}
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

{tb(['Síntoma','Dónde mirar'],[['La app no abre','Render → Logs. Si dice que falta DATABASE_URL o que no conecta, revisar la base.'],['Tarda en abrir la primera vez','Es normal en el plan gratuito: el servicio estaba dormido.'],['Se cierran las sesiones con cada cambio','Falta SESSION_SECRET'],['Las claves cargadas dejaron de leerse','Cambió CONFIG_SECRET o SESSION_SECRET. Volver a cargarlas.'],['No salen comandas en papel','La PC del puente apagada, el código cambiado o la impresora sin red'],['No llegan notificaciones','La persona no las activó en ese teléfono'],['No se ve un cambio recién publicado','Cerrar y abrir la app. Si sigue, falta subir el número de versión del archivo.']])}
## 11. Pendientes técnicos

{tb(['Tema','Por qué importa'],[['Pasar la base a un plan pago antes del 27/1/2027','Se pierden los datos'],['Pasar el servicio web a un plan pago','Evita que se duerma y que se corten las tareas automáticas'],['Copias de seguridad automáticas','Hoy no hay'],['Permisos de los camareros','En la app real, el rol Empleado no puede vender y nadie tiene el rol Mozo'],['Revisar claves de fábrica','Si se instala sin ADMIN_PASSWORD, el primer administrador queda con una clave conocida. Hay que cargarla siempre.'],['Límite de intentos al ingresar','Los ingresos fallidos se registran, pero no se bloquean después de varios intentos'],['Pruebas automáticas','Hoy se prueba a mano y con guiones propios; el repositorio no tiene una batería que corra con cada cambio'],['Quitar ORIGEN_DATABASE_URL','Ya se usó y da acceso a la base anterior'],['Tabla `logistica_tareas`','Quedó sin uso al sacar el tablero']])}'''
os.makedirs(V+'docs',exist_ok=True); open(V+'docs/ESPECIFICACION-TECNICA.md','w').write(M)
import markdown; h=markdown.markdown(M,extensions=['tables','fenced_code','toc'])
CSS='''@page{size:A4;margin:16mm 15mm 17mm}body{font:400 10pt/1.5 Inter,sans-serif;color:#1d2b36;margin:0}h1{font-size:28pt;color:#0f3557;line-height:1.1;margin:0 0 4mm}h2{font-size:18pt;color:#0f3557;margin:11mm 0 3mm;padding-top:3mm;border-top:1mm solid #c5221f;break-after:avoid}h3{font-size:13pt;color:#0f3557;margin:7mm 0 2mm;break-after:avoid}h4{font-size:11pt;color:#0f3557;margin:6mm 0 2mm;break-after:avoid}table{border-collapse:collapse;width:100%;font-size:8.8pt;line-height:1.4;margin:2mm 0 4mm}th{background:#0f3557;color:#fff;text-align:left;padding:1.6mm 2.4mm}td{padding:1.5mm 2.4mm;border-bottom:.2mm solid #d9d3c7;vertical-align:top;overflow-wrap:break-word}td code{white-space:nowrap}tr{break-inside:avoid}code{font:400 8.6pt "DejaVu Sans Mono",monospace;background:#f3ede2;padding:.2mm 1mm;border-radius:1mm}pre{background:#f3ede2;padding:4mm;border-radius:2mm;break-inside:avoid;white-space:pre-wrap}pre code{background:none;padding:0;line-height:1.45}blockquote{margin:4mm 0;background:#fdf0d8;padding:3mm 5mm;border-radius:2mm}blockquote p{margin:0}em{color:#5d6b76;font-style:normal}.ix{columns:2;font-size:10.5pt}.ix a{display:block;color:#0f3557;text-decoration:none;padding:1mm 0}'''
ix='<div class=ix>'+''.join(f'<a href="#{i}">{t}</a>' for i,t in re.findall(r'<h2 id="([^"]+)">(.*?)</h2>',h))+'</div>'
h=h.replace('<h2 ',ix+'<h2 ',1)
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(); g=b.new_page(); g.set_content(f'<meta charset=utf-8><style>{CSS}</style>{h}'); g.wait_for_timeout(400); os.makedirs('sal',exist_ok=True)
    g.pdf(path='sal/especificacion-tecnica.pdf',prefer_css_page_size=True,print_background=True,display_header_footer=True,header_template='<span></span>',footer_template='<div style="font:8px Inter;color:#5d6b76;width:100%;padding:0 15mm;display:flex;justify-content:space-between"><span>VINILO APP · Especificación técnica</span><span class="pageNumber"></span></div>')
print(len(rutas),'rutas',npub,'públicas',len(T),'tablas',len(vistas),'vistas',len(perms),'permisos',len(envs),'variables'); print([e for e in envs if e not in ED]); print([r for r in rutas if r[3]=='pública'][:60])
