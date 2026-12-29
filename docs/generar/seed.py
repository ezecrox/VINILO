exec(open('api.py').read())
import random,datetime as D,json; random.seed(7)
def X(s):
    r=subprocess.run(['psql','-h','/tmp','-p','5544','-U','postgres','demo','-Atc',s],capture_output=True,text=True)
    if r.stderr: print('SQL',s[:90],r.stderr[:200])
    return r.stdout.strip()
def Q(m,u,b=None):
    r=R(m,u,b,err=True)
    if isinstance(r,tuple): print(m,u,r)
    return r
H=D.date(2026,12,29); f=lambda n:(H+D.timedelta(n)).isoformat()
X("delete from pos_comprobantes; delete from pos_pagos; delete from pos_venta_items; delete from pos_ventas; delete from pos_caja_movs; delete from pos_turnos; delete from pos_cajas where id in(2,3); update pos_cajas set nombre='CAJA BAR' where id=1; update pos_cajas set nombre='CAJA GALPÓN' where id=4")
X("update usuarios set nombre='LUCÍA FERRO' where username='admin'; update usuarios set nombre='CAMILA ROLDÁN' where username='moza1'; delete from usuario_sucursales where usuario_id=(select id from usuarios where username='emp0'); update usuarios set activo=false where username in('emp0')")
X("update usuarios set nombre='DIEGO FARÍAS',legajo='520' where username='mozo2'; update usuarios set legajo='500x' where username='emp0'; update usuarios set legajo='500' where username='moza1'; insert into usuario_sucursales select id,1 from usuarios where username in('moza1','mozo2') on conflict do nothing; update programacion set usuario_id=(select id from usuarios where username='moza1') where usuario_id=(select id from usuarios where username='emp0'); update solicitudes set usuario_id=(select id from usuarios where username='moza1') where usuario_id=(select id from usuarios where username='emp0'); update fichadas set device_name=case device_sn when 'R0' then 'RELOJ BAR' else 'RELOJ GALPÓN' end")
X("delete from liquidacion_items; delete from liquidaciones; update relojes set sucursal_id=1 where device_sn='R0'; update relojes set sucursal_id=2 where device_sn='R1'; update usuarios set username='croldan0' where username='emp0'; delete from conteo_items; delete from conteos; update movimientos set pedido_id=null; delete from pedido_items where pedido_id not in(select max(id) from pedidos); delete from pedidos where id<>(select max(id) from pedidos where estado='PENDIENTE'); update roles set permisos=permisos||',solicitudes,misHoras,checklist' where codigo='MOZO'")
# proveedores inventados
N=['BODEGA LOS ÁLAMOS','DISTRIBUIDORA DEL CENTRO','CERVECERÍA RÍO NORTE','FRIGORÍFICO SAN JOSÉ','VERDULERÍA LA HUERTA','PANIFICADORA EL TRIGO','LÁCTEOS DON PEDRO','HIELO POLAR','ALMACÉN MAYORISTA OESTE','PAPELERA JUNÍN','ESTUDIO CONTABLE PAZ','FERRETERÍA CENTRAL','FLETES RÁPIDOS','IMPRENTA NORTE','GASEOSAS DEL SUR','HUEVOS LA GRANJA','VINOS DEL VALLE','LIMPIEZA TOTAL','ELECTRICIDAD RUIZ','GAS Y REFRIGERACIÓN SUR','ACEITES PAMPA','ESPECIAS DEL MUNDO','QUESERÍA LA VACA','PESCADERÍA MAR AZUL','DESCARTABLES UNO','MUEBLES A MEDIDA','SEGURIDAD NOCTURNA','SEGUROS CONFIANZA','CAFÉ TOSTADO SUR','HARINAS MOLINO ALTO']
ids=X('select id from proveedores order by id').split()
for i,n in zip(ids,N): X(f"update proveedores set nombre='{n}', cuit=null, telefono=null, email=null where id={i}")
cols=X("select string_agg(column_name,' ') from information_schema.columns where table_name='proveedores'"); print(cols)
# cajas abiertas
Q('POST','/api/pos/cajas/1/abrir',{'fondo':40000}); Q('POST','/api/pos/cajas/4/abrir',{'fondo':40000})
t1=X("select id from pos_turnos where caja_id=1 and estado='ABIERTO'"); t4=X("select id from pos_turnos where caja_id=4 and estado='ABIERTO'")
# ventas históricas
mesas={s:X(f"select id from pos_mesas where activa and sucursal_id={s}").split() for s in(1,2)}
prods={s:[l.split('|') for l in X(f"select p.id,p.nombre,pp.precio from productos p join producto_precios pp on pp.producto_id=p.id and pp.sucursal_id={s} where p.activo and pp.precio between 4000 and 30000 and p.categoria not like 'ENVIOS%' order by p.id").split('\n')] for s in(1,2)}
fav={s:random.sample(prods[s],28) for s in(1,2)}; mozos=X("select id from usuarios where rol='MOZO' and activo").split()
V=[];I=[];P=[];vid=1000;num={1:1,2:1}
for k in range(-70,0):
    d=H+D.timedelta(k); w=d.weekday()
    for s in(1,2):
        if w==0: continue
        base={1:3,2:4,3:6,4:9,5:11,6:6}[w]+(2 if s==2 else 0)
        for _ in range(base+random.randint(-2,2)):
            vid+=1; h=random.choice([20,21,21,22,22,23]); m=random.randint(0,59); ab=f"{d} {h}:{m:02d}-03"; ce=f"timestamptz '{ab}' + interval '{random.randint(50,120)} min'"; tot=0; com=random.randint(2,5)
            for _ in range(com+random.randint(0,2)):
                p=random.choice(fav[s]); c=random.choice([1,1,1,2]); tot+=float(p[2])*c; nn=p[1].replace("'","''")
                I.append(f"({vid},{p[0]},'{nn}',{c},{p[2]},'COCINA','ENTREGADO',1,timestamptz '{ab}',timestamptz '{ab}')")
            tp=random.choices(['SALON','MOSTRADOR','DELIVERY'],[8,1,1])[0]
            V.append(f"({vid},{s},{num[s]},'{tp}','CERRADA',{random.choice(mesas[s]) if tp=='SALON' else 'null'},{random.choice(mozos)},{com},{tot},{tot},{random.choice([0,0,2000,3000])},timestamptz '{ab}',{ce},{'$$ENTREGADO$$' if tp=='DELIVERY' else 'null'})"); num[s]+=1
            P.append(f"({s},{vid},{random.choices([1,2,3,4,5],[3,2,2,5,2])[0]},{tot},{ce})")
for a in range(0,len(V),200): X("insert into pos_ventas(id,sucursal_id,numero,tipo,estado,mesa_id,mozo_id,comensales,subtotal,total,propina,abierta_en,cerrada_en,delivery_estado) values "+','.join(V[a:a+200]))
for a in range(0,len(I),300): X("insert into pos_venta_items(venta_id,producto_id,nombre,cantidad,precio,estacion,estado,comanda,creado_en,enviado_en) values "+','.join(I[a:a+300]))
for a in range(0,len(P),300): X("insert into pos_pagos(sucursal_id,venta_id,medio_id,monto,creado_en) values "+','.join(P[a:a+300]))
X("select setval('pos_ventas_id_seq',(select max(id) from pos_ventas))"); print('ventas',X('select count(*) from pos_ventas'))
# mesas abiertas de hoy
def cat(s,q): return X(f"select p.id from productos p join producto_precios pp on pp.producto_id=p.id and pp.sucursal_id={s} where p.activo and p.nombre ilike '%{q}%' and pp.precio>0 order by length(p.nombre) limit 1")
A={q:cat(1,q) for q in('negroni','empanada','burger','papas','coca','pinta','flan','agua con gas','tabla','aperol')}; print(A)
G=[v or A['papas'] for v in A.values()]
def venta(s,tipo='SALON',mesa=None,its=(),env=True,mozo=None,min_=20,**k):
    r=Q('POST','/api/pos/ventas',dict({'sucursal_id':s,'tipo':tipo,'comensales':random.randint(2,5)},**({'mesa_id':int(mesa)} if mesa else {}),**k)); v=r['id']
    Q('POST',f'/api/pos/ventas/{v}/items',{'items':[{'producto_id':int(p),'cantidad':c} for p,c in its]}); X(f"update pos_venta_items set estacion='COCINA' where venta_id={v} and estacion='NINGUNA'")
    if env: Q('POST',f'/api/pos/ventas/{v}/enviar')
    X(f"update pos_ventas set abierta_en=now()-interval '{min_} min'{f', mozo_id={mozo}' if mozo else ''} where id={v}"); X(f"update pos_venta_items set enviado_en=now()-interval '{max(2,min_-15)} min' where venta_id={v} and enviado_en is not null"); return v
M=X("select id from pos_mesas where activa and sucursal_id=1 and sector='AFUERA' order by nombre::int").split()
moza=X("select id from usuarios where username='moza1'")
v1=venta(1,mesa=M[1],its=[(G[0],2),(G[2],1)],mozo=moza,min_=42); v2=venta(1,mesa=M[4],its=[(G[1],4),(G[4],2)],mozo=moza,min_=18); v3=venta(1,mesa=M[6],its=[(G[3],1),(G[5],3)],mozo=mozos[-1],min_=65); v4=venta(1,mesa=M[8],its=[(G[2],2)],env=False,min_=6)
Q('POST','/api/pos/kds/listo',{'ids':[int(x) for x in X(f'select id from pos_venta_items where venta_id={v1}').split()]}); Q('POST',f'/api/pos/ventas/{v3}/cuenta',{'imprimir':False})
venta(1,'MOSTRADOR',its=[(G[4],1),(G[3],1)],cliente_nombre='PAULA'); venta(1,'DELIVERY',its=[(G[2],1)],cliente_nombre='MARCOS GIL',telefono='2364000001',direccion='CALLE FALSA 123'); v5=venta(1,'DELIVERY',its=[(G[8] if len(G)>8 else G[2],2)],cliente_nombre='ANA PAZ',telefono='2364000002',direccion='AV. SIEMPRE VIVA 742')
Q('PUT',f'/api/pos/ventas/{v5}',{'delivery_estado':'EN_CAMINO','repartidor':'NICO'})
# reservas
for (d,h,p,n,o,e) in [(0,'20:30',4,'JULIETA MORALES','CUMPLEAÑOS','CONFIRMADA'),(0,'21:00',2,'PEDRO SUÁREZ','','CONFIRMADA'),(0,'21:30',6,'FAMILIA CASTRO','','PENDIENTE'),(1,'21:00',8,'LAURA GÓMEZ','ANIVERSARIO','CONFIRMADA'),(2,'21:00',10,'EQUIPO DE HOCKEY','','PENDIENTE'),(2,'22:00',2,'MATEO RÍOS','','CONFIRMADA')]: Q('POST','/api/reservas',{'sucursal_id':1,'fecha':f(d),'hora':h,'personas':p,'nombre':n,'celular':'2364000003','ocasion':o,'estado':e,'mesa_id':int(M[9]) if n.startswith('JUL') else None})
# clientes cc
for n,l,deu in [('CLUB DEL BARRIO',300000,86500),('ESTUDIO ARCE',150000,42000),('RAMIRO LÓPEZ',80000,0)]:
    c=Q('POST','/api/pos/clientes',{'nombre':n,'telefono':'2364000004','cc_habilitada':True,'limite':l})
    if deu: Q('POST',f"/api/pos/clientes/{c['id']}/ajuste",{'sucursal_id':1,'monto':deu,'importe':deu,'detalle':'SALDO ANTERIOR','motivo':'SALDO ANTERIOR','nota':'SALDO ANTERIOR'})
# coins
for i,(n,c) in enumerate([('VALERIA NÚÑEZ',340),('IGNACIO PAEZ',120),('ROCÍO MEDINA',780)]):
    X(f"insert into coins_clientes(codigo,token,nombre,celular,pin_hash) values('VN{1001+i}','tok{i}','{n}','236400001{i}','x')"); X(f"insert into coins_movimientos(cliente_id,tipo,coins,monto,sucursal_id,detalle) values((select id from coins_clientes where codigo='VN{1001+i}'),'CONSUMO',{c},{c*100},1,'CONSUMO')")
print(X("select pg_get_constraintdef(oid) from pg_constraint where conrelid='coins_movimientos'::regclass and contype='c'"))
# presupuesto
Q('POST','/api/presupuestos',{'cliente':'LAURA GÓMEZ','ocasion':'CUMPLEAÑOS DE 40','fecha_evento':f(12),'hora':'21:00','personas':30,'sucursal_id':1,'redondeo':500,'secciones':[{'titulo':'RECEPCIÓN','lineas':[{'tipo':'PRODUCTO','cantidad':2,'productos':[int(G[1])]}]},{'titulo':'PRINCIPAL','lineas':[{'tipo':'PRODUCTO','cantidad':1,'productos':[int(G[2])]}]},{'titulo':'BEBIDA','lineas':[{'tipo':'ELECCION','cantidad':2,'productos':[int(G[4]),int(G[7])]}]}]})
# compras
ing=X("select id from productos where tipo='INGREDIENTE' and activo order by id limit 10").split()
def oc(p,al,its,conf): return Q('POST','/api/oc',{'proveedor_id':int(p),'almacen_id':al,'fecha_entrega':f(2),'observacion':'','items':[{'producto_id':int(i),'cantidad':c,'precio':pr} for i,c,pr in its],'confirmar':conf})
oc(ids[4],1,[(ing[0],20,900),(ing[1],10,1500)],True); oc(ids[2],3,[(ing[2],4,60000)],True); oc(ids[8],1,[(ing[3],12,2500),(ing[4],6,4100)],False)
# avisos y push
Q('POST','/api/avisos',{'titulo':'El sábado hay evento privado','mensaje':'Todo el personal del Bar entra a las 19 h. Traer remera negra.','roles':[],'sucursales':[],'push':False})
Q('POST','/api/push/programadas',{'titulo':'Hacer el conteo','mensaje':'Acordate de contar las heladeras antes de cerrar','roles':'','dias':[3,4,5,6,0],'hora':'01:00','activo':True,'link':'#/conteo'})
# finanzas
print(Q('POST','/api/fin/cuentas',{'nombre':'BANCO DEL CENTRO · CUENTA CORRIENTE','tipo':'BANCO','entidad':'BANCO DEL CENTRO','sucursal_id':1,'saldo_inicial':1500000,'saldo_fecha':f(-60)})); print(Q('POST','/api/fin/cuentas',{'nombre':'BILLETERA · GALPÓN','tipo':'BILLETERA','entidad':'BILLETERA','sucursal_id':2,'saldo_inicial':300000,'saldo_fecha':f(-60)}))
cu=X('select id from fin_cuentas order by id').split()
for k in range(-40,0):
    for c in cu:
        for ca,de,lo,hi in [(1,'LIQUIDACIÓN TARJETAS',180000,420000)]+random.sample([(5,'PAGO PROVEEDOR',-190000,-60000),(8,'COMISIÓN',-9000,-2000),(9,'LUZ',-150000,-90000),(3,'TRANSFERENCIA RECIBIDA',20000,90000),(6,'SUELDOS',-250000,-120000)],1): X(f"insert into fin_movimientos(cuenta_id,fecha,descripcion,importe,categoria_id,sucursal_id,externo_id) values({c},'{f(k)}','{de}',{random.randint(min(lo,hi)//1000,max(lo,hi)//1000)*1000},{ca},{1 if c==cu[0] else 2},'x{c}{k}{ca}')")
# informe
Q('POST','/api/informes',{'desde':'2026-12-21'}); import time; time.sleep(3); print('informe',X('select estado,error from informes_semanales'))
# liquidación cerrada y legajos
for u in X("select id from usuarios where username in('moza1','mozo2','emp6')").split(): Q('POST',f'/api/sueldos/config/{u}',{'modalidad':'HORA','valor_hora':4500})
lq=Q('POST','/api/sueldos/liquidaciones',{'desde':'2026-12-01','hasta':'2026-12-28','nombre':'DICIEMBRE 2026'})
for i,u in enumerate(X("select id from usuarios where rol='MOZO' and activo order by id").split()): Q('PUT',f'/api/legajos/{u}',{'dni':f'3{i}00000{i}','puesto':'Mozo/a','ingreso':f'2025-0{i+1}-10','telefono':'2364000005','sucursal_id':1+i%2,**({'manipulador_vence':f(12)} if i==2 else {}),**({'apellido':'X','nombres':'X','cuil':'20-30000000-1','nacimiento':'1998-05-05','domicilio':'CALLE 1','localidad':'JUNÍN','emergencia_nombre':'X','emergencia_tel':'1'} if i%2 else {})})
X("update pos_venta_items set cargado_por=(select id from usuarios where username=\x27mozo2\x27) where estado=\x27LISTO\x27")

X("update pos_config set online_activo=true,online_abierto=true,online_delivery=true,online_retiro=true,online_mesa=true,online_auto=false where sucursal_id=1")
cat1=R('GET','/api/pos/catalogo?suc=1&canal=ONLINE')['productos']; pp=[x['id'] for x in cat1 if x['nombre'] in('NEGRONI','EMPANADAS')][:2] or [cat1[0]['id']]
Q('POST','/api/online/pedido',{'l':1,'tipo':'RETIRO','nombre':'FLOR ACUÑA','telefono':'2364000009','pago':'EFECTIVO','items':[{'id':x,'cantidad':1} for x in pp]})

print(X("select string_agg(column_name||case when is_nullable='NO' and column_default is null then '*' else '' end,' ') from information_schema.columns where table_name='postulaciones'"), X("select * from relojes"))
X("insert into relojes(device_sn,sucursal_id) values('R0',1),('R1',2) on conflict do nothing")
import base64 as b6
for n,a,e,pu,ex in [('SOL','IBARRA','NUEVA','Mozo/a','Dos años en salón'),('NAHUEL','PRIETO','NUEVA','Barra / bartender','Curso de coctelería'),('ABRIL','TORRES','ENTREVISTA','Cocina','Tres temporadas en cocina')]:
    X(f'''insert into postulaciones(nombre,apellido,celular,localidad,locales,puestos,disponibilidad,experiencia,estado) values('{n}','{a}','2364000020','JUNÍN','[1,2]','["{pu}"]','{{"vie":["noche"],"sab":["noche"]}}','{ex}','{e}')''')
print(R('GET','/api/postulaciones')['postulaciones'][:1])
