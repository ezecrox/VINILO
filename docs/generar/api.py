import json,urllib.request,base64,uuid,subprocess
op=urllib.request.build_opener(urllib.request.ProxyHandler({}))
T=None
def R(m,u,b=None,tok=True,err=False):
    h={'Content-Type':'application/json'}
    if T and tok: h['Authorization']='Bearer '+T
    q=urllib.request.Request('http://127.0.0.1:3200'+u,method=m,headers=h,data=json.dumps(b).encode() if b is not None else None)
    try: r=op.open(q); return json.loads(r.read())
    except urllib.error.HTTPError as e:
        d=json.loads(e.read()); 
        if err: return (e.code,d.get('error'))
        raise SystemExit((m,u,e.code,d))
def sql(s): return subprocess.run(['psql','-h','/tmp','-p','5544','-U','postgres','demo','-Atc',s],capture_output=True,text=True).stdout.strip()
r=R('POST','/api/login',{'username':'admin','password':'Prueba123'}); T=r.get('token'); 

