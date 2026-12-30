import json,sys,os,subprocess,base64,numpy as np,cv2
from playwright.sync_api import sync_playwright
import defs
W,H=1080,1920; SW,SH=700,1364; SX,SY=(W-SW)//2,490; FPS=30
b=lambda f:'data:image/png;base64,'+base64.b64encode(open(f,'rb').read()).decode(); V='/home/claude/vinilo/public/'; logo=b(V+'logo.png'); gato=b(V+'gato.png')
css='<style>*{box-sizing:border-box}body{margin:0;width:1080px;height:1920px;font-family:Inter;background:#fbf3e6;color:#0f3557;position:relative}'
def paso(i,n,t,s): return css+f'''.n{{position:absolute;left:70px;top:66px;width:96px;height:96px;border-radius:50%;background:#c5221f;color:#fff;font:800 52px/96px Inter;text-align:center}}h1{{position:absolute;left:196px;top:66px;right:50px;height:96px;display:flex;align-items:center;margin:0;font-size:{60 if len(t)<24 else 52}px;line-height:1.05;font-weight:800;letter-spacing:-.02em}}p{{position:absolute;left:70px;right:60px;top:212px;margin:0;font-size:44px;line-height:1.35;color:#2c4356}}.pr{{position:absolute;left:70px;right:70px;top:420px;height:8px;border-radius:4px;background:#e6dac5}}.pr i{{display:block;height:100%;border-radius:4px;background:#c5221f;width:{100*i/n}%}}.b{{position:absolute;left:{SX-18}px;top:{SY-18}px;width:{SW+36}px;height:{SH+36}px;border-radius:70px;background:#10202d}}</style><div class=n>{i}</div><h1>{t}</h1><p>{s}</p><div class=pr><i></i></div><div class=b></div>'''
def tapa(t,s): return css+f'''body{{background:radial-gradient(circle at 30% 25%,#1c5583,#0f3557 60%);color:#fff;text-align:center}}.l{{position:absolute;top:470px;left:0;right:0}}.l img{{width:230px;height:230px;object-fit:contain;background:#fffaf0;border-radius:50px;padding:20px;margin:0 18px}}h1{{position:absolute;top:810px;left:60px;right:60px;margin:0;font-size:104px;line-height:1.05;font-weight:800}}p{{position:absolute;top:1110px;left:90px;right:90px;font-size:50px;line-height:1.4;color:#dfe9f1}}</style><div class=l><img src="{logo}"><img src="{gato}"></div><h1>{t}</h1><p>{s}</p>'''
m=np.zeros((SH,SW),np.uint8); r=52; cv2.rectangle(m,(r,0),(SW-r,SH),255,-1); cv2.rectangle(m,(0,r),(SW,SH-r),255,-1)
for c in((r,r),(SW-r-1,r),(r,SH-r-1),(SW-r-1,SH-r-1)): cv2.circle(m,c,r,255,-1,cv2.LINE_AA)
MI=cv2.bitwise_not(m)
for G in defs.G:
    if sys.argv[1:] and G['id'] not in sys.argv[1:]: continue
    D=f"film/{G['id']}"; S=json.load(open(D+'/shots.json')); n=len(G['temas']); F={}
    with sync_playwright() as pw:
        br=pw.chromium.launch(); g=br.new_page(viewport={'width':W,'height':H})
        for k,h in [(i,paso(i+1,n,t['tit'],t['cap'])) for i,t in enumerate(G['temas'])]+[('a',tapa(G['tapa'],G['baj'])),('z',tapa('¡Listo!','Te esperamos en Vinilo Bar y El Galpón' if G.get('cliente') else 'El manual completo está en la app: <b>Sistema → Manuales</b>'))]:
            g.set_content(h); g.wait_for_timeout(120); g.screenshot(path=f'{D}/f{k}.png'); F[k]=cv2.imread(f'{D}/f{k}.png')
            if k not in('a','z'):
                al=g.evaluate("document.querySelector('p').getBoundingClientRect().bottom");
                if al>405: print('LARGO',G['id'],k,al)
        br.close()
    os.makedirs('sal',exist_ok=True); o=f"sal/video-{G['id']}.mp4"; tmp=o.replace('.mp4','.tmp.mp4')
    ff=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-crf','26','-preset','veryfast','-g','90','-pix_fmt','yuv420p','-movflags','+faststart',tmp],stdin=subprocess.PIPE); N=0; last=None
    def out(f,v=1):
        global N,last; b_=f.tobytes()
        for _ in range(v): ff.stdin.write(b_)
        N+=v; last=f
    def funde(a,b2,k):
        for i in range(1,k+1): out(cv2.addWeighted(a,1-i/(k+1),b2,i/(k+1),0))
    out(F['a'],75); ant=None
    for s in S:
        k=s['t']; q=F[k].copy(); z=q[SY:SY+SH,SX:SX+SW]; im=cv2.resize(cv2.imread(s['img']),(SW,SH),interpolation=cv2.INTER_AREA); z[:]=cv2.add(cv2.bitwise_and(z,z,mask=MI),cv2.bitwise_and(im,im,mask=m))
        nuevo=k!=ant; funde(last,q,9 if nuevo else 5); nn=int((s['dur']+(1.4 if nuevo else 0))*FPS); quieto=nn-30 if s['tap'] else nn
        out(q,max(quieto,0))
        if s['tap']:
            x,y=int(SX+s['tap'][0]*SW/390),int(SY+s['tap'][1]*SH/760)
            for i in range(30):
                e=i/30; ov=q.copy()
                if e<.55: cv2.circle(ov,(x,y),int(62-34*e/.55),(38,34,197),-1,cv2.LINE_AA); al=.45*min(1,e/.2)
                else: cv2.circle(ov,(x,y),int(28+70*(e-.55)/.45),(38,34,197),-1,cv2.LINE_AA); al=.45*(1-(e-.55)/.45)
                out(cv2.addWeighted(ov,al,q,1-al,0))
            last=q
        ant=k
    funde(last,F['z'],12); out(F['z'],90); ff.stdin.close()
    if ff.wait()==0: os.replace(tmp,o)
    cv2.imwrite(f"sal/video-{G['id']}.jpg",cv2.resize(F['a'],(540,960),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_JPEG_QUALITY,80]); print(G['id'],round(N/FPS),'s',os.path.getsize(o)//1024,'KB',flush=True)
