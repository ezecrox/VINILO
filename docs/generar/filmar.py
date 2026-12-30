exec(open('api.py').read())
import sys,os,shutil,json,re
from playwright.sync_api import sync_playwright
import defs
U='http://127.0.0.1:3200'; CSS="[class*=xmas],#cinta-nueva,#vn-fab,#vn-panel{display:none!important}*{caret-color:transparent!important;scroll-behavior:auto!important}"
def tok(u):
    r=op.open(urllib.request.Request(U+'/api/login',json.dumps({'username':u,'password':'Prueba123'}).encode(),{'content-type':'application/json'})); return json.loads(r.read())['token']
def calle(rt):
    # plano de ejemplo: manzanas y calles (acá no hay acceso al mapa real)
    z,x,y=map(int,re.findall(r'/(\d+)/(\d+)/(\d+)\.png',rt.request.url)[0]); q=64
    o=['<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#fff"/>']
    for i in range(4):
        for j in range(4):
            v=(x*4+i)*31+(y*4+j)*17; o.append(f'<rect x="{i*q+5}" y="{j*q+5}" width="{q-10}" height="{q-10}" rx="3" fill="{"#cfe6c4" if v%23==0 else ["#ece5d8","#e8e0d1","#f0eade"][v%3]}"/>')
    rt.fulfill(status=200,content_type='image/svg+xml',body=''.join(o)+'</svg>')
sel=sys.argv[1:]
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--no-proxy-server'])
    for G in defs.G:
        if sel and G['id'] not in sel: continue
        D=f"film/{G['id']}"; shutil.rmtree(D,ignore_errors=True); os.makedirs(D); shots=[]
        c=b.new_context(viewport={'width':390,'height':760},device_scale_factor=2,has_touch=True,is_mobile=True,locale='es-AR',timezone_id='America/Argentina/Buenos_Aires',geolocation={'latitude':-34.5880,'longitude':-60.9487,'accuracy':8},permissions=['geolocation'])
        if G['id']=='vinilos': c.add_init_script(path='cam.js')
        c.add_init_script("document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent="+json.dumps(CSS)+";document.head.appendChild(s)});delete Element.prototype.requestFullscreen;try{Object.defineProperty(Notification,'permission',{get:()=>'default'})}catch(e){}")
        c.set_default_timeout(4000); c.route('**/tile.openstreetmap.org/**',calle); p=c.new_page(); p.on('pageerror',lambda e:print('ERR',G['id'],str(e)[:150])); p.goto(U+'/manifest.webmanifest'); p.evaluate("t=>{localStorage.setItem('vinilo_token',t);localStorage.setItem('pos_suc','1');localStorage.setItem('push_no','1')}",T); p.goto(U); p.wait_for_timeout(900)
        for ti,t in enumerate(G['temas']):
            for a in t['film']:
                try:
                    k=a[0]
                    if k=='ir': p.evaluate("h=>{location.hash='#/'+h}",'fichar' if a[1]!='fichar' and False else a[1]); p.evaluate("window.scrollTo(0,0)"); p.wait_for_timeout(300); p.reload(); p.wait_for_timeout(1500); p.wait_for_load_state('networkidle')
                    elif k=='url': p.goto(U+a[1]); p.wait_for_timeout(1300)
                    elif k=='salir': p.evaluate("localStorage.removeItem('vinilo_token')"); p.goto(U+'/#/inicio'); p.reload(); p.wait_for_timeout(900)
                    elif k=='user': p.evaluate("t=>localStorage.setItem('vinilo_token',t)",tok(a[1])); p.reload(); p.wait_for_timeout(900)
                    elif k=='esp': p.wait_for_timeout(a[1])
                    elif k=='js': p.evaluate(a[1])
                    elif k=='sql': sql(a[1])
                    elif k=='baja': p.evaluate("y=>window.scrollBy(0,y)",a[1]); p.wait_for_timeout(250)
                    elif k=='bajamodal': p.evaluate("y=>document.querySelectorAll('.modal,.modal-bg').forEach(e=>e.scrollBy(0,y))",a[1]); p.wait_for_timeout(200)
                    elif k=='ver': p.locator(a[1]).first.evaluate("(e,b)=>{e.scrollIntoView({block:b});if(b=='start')window.scrollBy(0,-70)}",a[2]); p.wait_for_timeout(250)
                    elif k=='clic': p.locator(a[1]).first.click(timeout=3500); p.wait_for_timeout(350)
                    elif k=='llena': p.locator(a[1]).first.fill(a[2],timeout=3500); p.wait_for_timeout(350)
                    elif k=='fecha':
                        import datetime as dt; d=(dt.date.today()+dt.timedelta(int(a[1]))).isoformat(); e=p.locator('main input[type=date]').first; e.fill(d); e.dispatch_event('change')
                    elif k=='foto':
                        xy=None; e=None
                        if a[1]:
                            e=p.locator(a[1]).first; e.wait_for(state='visible',timeout=3500); e.scroll_into_view_if_needed(); p.wait_for_timeout(150); bb=e.bounding_box(); xy=[bb['x']+bb['width']/2,bb['y']+bb['height']/2]
                            if not(0<xy[1]<755): e.evaluate("e=>e.scrollIntoView({block:'center'})"); p.wait_for_timeout(200); bb=e.bounding_box(); xy=[bb['x']+bb['width']/2,bb['y']+bb['height']/2]
                        f=f'{D}/{len(shots):03d}.png'; p.screenshot(path=f); shots.append({'img':f,'t':ti,'dur':a[2],'tap':xy,'fig':a[3]})
                        if e: e.click(timeout=3500); p.wait_for_timeout(450)
                except Exception as x: print('FALLA',G['id'],ti+1,t['tit'],a[:2],str(x).split('\n')[0][:110])
            if not any(s['t']==ti for s in shots): print('SIN FOTOS',G['id'],t['tit'])
            if not any(s['t']==ti and s['fig'] for s in shots): print('SIN FIGURA',G['id'],t['tit'])
        json.dump(shots,open(f'{D}/shots.json','w')); c.close(); print(G['id'],len(shots),flush=True)
