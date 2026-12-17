// Animación navideña de Galpón Vinilo (ilustración + luces, gente, viento y lluvia), para el cartel del Inicio.
// GalponAnim.montar(canvas, {etiqueta}) → { modo(m), parar() }. Se pausa sola si el canvas no está a la vista o la pestaña está oculta.
(function () {
const ESC=[{nombre:"Galpón Vinilo",src:"/galpon-navidad.jpg?v=1",luces:[[639, 122], [251, 128], [368, 210], [370, 209], [275, 237], [286, 237], [274, 239], [202, 249], [217, 252], [250, 251], [233, 253], [272, 260], [391, 260], [401, 266], [386, 268], [401, 268], [288, 271], [386, 270], [308, 276], [177, 277], [326, 280], [1062, 278], [371, 281], [1062, 280], [342, 283], [138, 283], [357, 286], [191, 288], [1056, 292], [552, 292], [548, 293], [344, 299], [295, 303], [1045, 304], [485, 307], [280, 309], [320, 310], [488, 308], [278, 309], [1008, 311], [1025, 311], [487, 310], [173, 311], [187, 311], [245, 313], [278, 311], [180, 312], [262, 314], [302, 314], [472, 315], [151, 316], [179, 317], [876, 316], [378, 318], [177, 320], [182, 318], [456, 320], [876, 318], [993, 320], [708, 319], [392, 322], [440, 322], [408, 324], [424, 324], [860, 325], [973, 325], [973, 328], [174, 328], [918, 330], [190, 331], [956, 331], [935, 333], [203, 333], [363, 335], [887, 342], [978, 346], [994, 352], [1009, 358], [763, 359], [1021, 364], [774, 369], [1039, 369], [1101, 367], [1100, 369], [1058, 372], [747, 374], [1075, 375], [789, 378], [1061, 390], [937, 400], [972, 400], [1032, 399], [887, 401], [1032, 401], [872, 404], [899, 404], [1000, 404], [982, 404], [969, 411], [914, 414], [1104, 417], [955, 417], [930, 420], [944, 420], [712, 426], [708, 427], [576, 428], [577, 429], [610, 429], [675, 430], [1080, 431], [1081, 432], [626, 432], [696, 433], [702, 435], [653, 436], [1058, 438], [1039, 439], [996, 440], [743, 476], [742, 477], [739, 484], [749, 485], [746, 486], [734, 489], [736, 499], [732, 500], [734, 502], [724, 521], [748, 523], [758, 524], [726, 524], [730, 526], [733, 526], [743, 531], [744, 532], [749, 534], [717, 543], [723, 549], [726, 550], [751, 550], [729, 553], [737, 553], [743, 553], [720, 568], [712, 571], [738, 576], [709, 584], [737, 594]]},{nombre:"Vinilo Bar",src:"/vinilo-bar-navidad.jpg?v=1",luces:[[639, 122], [401, 161], [410, 166], [492, 173], [420, 176], [484, 181], [472, 183], [368, 211], [357, 214], [356, 215], [357, 216], [787, 231], [274, 237], [274, 239], [866, 240], [798, 241], [812, 246], [202, 248], [492, 248], [250, 251], [217, 253], [233, 252], [530, 252], [232, 254], [234, 254], [484, 255], [538, 254], [233, 255], [421, 258], [272, 260], [544, 260], [470, 261], [430, 264], [552, 263], [461, 264], [603, 265], [641, 265], [400, 268], [386, 268], [406, 267], [588, 268], [288, 271], [578, 270], [386, 270], [646, 271], [308, 276], [508, 275], [177, 277], [326, 278], [1062, 279], [175, 280], [325, 279], [327, 280], [371, 281], [176, 281], [326, 281], [342, 283], [658, 282], [659, 283], [357, 286], [724, 285], [509, 287], [190, 288], [671, 288], [1056, 292], [763, 293], [498, 297], [344, 299], [294, 303], [1045, 304], [484, 304], [320, 310], [1007, 311], [1025, 311], [279, 310], [472, 311], [245, 313], [261, 314], [302, 314], [182, 315], [784, 315], [179, 316], [457, 318], [876, 316], [378, 319], [875, 318], [816, 318], [993, 320], [176, 320], [182, 319], [393, 321], [436, 320], [407, 322], [440, 322], [796, 322], [424, 324], [861, 325], [860, 327], [973, 328], [917, 330], [191, 330], [956, 331], [189, 332], [934, 333], [362, 335], [363, 336], [977, 346], [994, 352], [1009, 358], [1021, 364], [592, 366], [600, 367], [1039, 369], [1100, 367], [605, 368], [1101, 368], [1057, 372], [1075, 376], [1061, 390], [460, 391], [458, 392], [460, 393], [972, 400], [937, 400], [1032, 401], [1000, 404], [982, 405], [969, 412], [1104, 416], [955, 417], [944, 421], [538, 426], [539, 428], [602, 428], [536, 429], [538, 432], [1081, 431], [576, 432], [1080, 432], [1081, 433], [1058, 438], [436, 438], [1039, 439], [996, 440], [736, 482], [739, 484], [743, 485], [748, 495], [743, 497], [737, 499], [732, 500], [726, 517], [723, 521], [726, 524], [729, 526], [744, 532], [741, 542], [723, 549], [727, 551], [719, 554], [737, 568], [737, 576], [710, 583], [707, 585]]}];
const W=1280,H=788,T=36;const Q=2*Math.PI/T;
let cargadas=0;const esperan=[];
ESC.forEach((e)=>{e.img=new Image();e.img.onload=()=>{cargadas++;if(cargadas===ESC.length)esperan.splice(0).forEach((f)=>f());};e.img.src=e.src;});
function crear(cv,st,img,LUCES){
const cx=cv.getContext('2d');
let copas=[],gente=[];
// azar determinista
function rnd(i){const x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x);}
const sm=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
// clima en el tiempo t (vuelta de 36 s)
function clima(t){
  const modo=st.modo;
  if(modo==='calma')return{v:0,l:0};
  if(modo==='viento')return{v:1,l:0};
  if(modo==='lluvia')return{v:.35,l:1};
  const v=sm(9,10.5,t)*(1-sm(17,18.5,t))+0.35*sm(18,19.5,t)*(1-sm(29,30.5,t));
  const l=sm(18.5,20,t)*(1-sm(29,30.5,t));
  return{v,l};
}
// brillo de una lamparita
const glow=document.createElement('canvas');glow.width=glow.height=48;
{const g=glow.getContext('2d');const gr=g.createRadialGradient(24,24,0,24,24,24);gr.addColorStop(0,'rgba(255,246,200,1)');gr.addColorStop(.18,'rgba(255,214,120,.9)');gr.addColorStop(.5,'rgba(255,170,60,.28)');gr.addColorStop(1,'rgba(255,150,40,0)');g.fillStyle=gr;g.fillRect(0,0,48,48);}
// copas de los árboles con borde suave (para que se mezan)
function copa(x,y,w,h){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.drawImage(img,x,y,w,h,0,0,w,h);g.globalCompositeOperation='destination-in';const gr=g.createRadialGradient(w/2,h/2,Math.min(w,h)*.28,w/2,h/2,Math.max(w,h)*.55);gr.addColorStop(0,'#000');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(0,0,w,h);return{c,x,y,w,h};}
function sprite(x,y,w,h){const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,x,y,w,h,0,0,w,h);return{c,x,y,w,h};}
function burbuja(x,y,txt,a,col){
  if(a<=0)return;cx.save();cx.globalAlpha=Math.min(1,a);
  cx.font='700 17px system-ui, sans-serif';const w=cx.measureText(txt).width+20;const s=.85+.15*Math.min(1,a);
  cx.translate(x,y);cx.scale(s,s);
  cx.fillStyle=col||'#fbf5e6';cx.strokeStyle='#2b2a26';cx.lineWidth=1.6;
  cx.beginPath();cx.roundRect(-w/2,-38,w,30,15);cx.fill();cx.stroke();
  cx.beginPath();cx.moveTo(-5,-9);cx.lineTo(0,0);cx.lineTo(5,-9);cx.fill();cx.stroke();
  cx.fillStyle='#2b2a26';cx.textAlign='center';cx.textBaseline='middle';cx.fillText(txt,0,-23);cx.restore();
}
function nota(x,y,a,k){if(a<=0)return;cx.save();cx.globalAlpha=a;cx.fillStyle='#fff3c9';cx.strokeStyle='#3a2f20';cx.lineWidth=2.5;cx.font='700 26px serif';cx.textAlign='center';cx.strokeText(k%2?'♪':'♫',x,y);cx.fillText(k%2?'♪':'♫',x,y);cx.restore();}
function chispa(x,y,a){if(a<=0)return;cx.save();cx.globalAlpha=a;cx.strokeStyle='#fff6c8';cx.lineWidth=2;for(let i=0;i<8;i++){const an=i*Math.PI/4,r1=4+6*(1-a),r2=10+10*(1-a);cx.beginPath();cx.moveTo(x+Math.cos(an)*r1,y+Math.sin(an)*r1);cx.lineTo(x+Math.cos(an)*r2,y+Math.sin(an)*r2);cx.stroke();}cx.restore();}
function paraguas(x,y,a,k){if(a<=0)return;cx.save();cx.translate(x,y);
  cx.strokeStyle='#3a2f20';cx.lineWidth=2;cx.beginPath();cx.moveTo(0,0);cx.lineTo(0,40);cx.stroke();
  cx.scale(a,a);
  const cols=k%2?['#c8312a','#f4ecd8']:['#2f6d3a','#f4ecd8'];const R=26,ry=11,hh=12;
  // cúpula vista desde arriba en perspectiva: gajos alternados
  for(let i=0;i<8;i++){const a0=i*Math.PI/4,a1=(i+1)*Math.PI/4;cx.beginPath();cx.moveTo(0,-hh);cx.lineTo(Math.cos(a0)*R,Math.sin(a0)*ry);
    cx.ellipse(0,0,R,ry,0,a0,a1);cx.closePath();cx.fillStyle=cols[i%2];cx.fill();cx.lineWidth=1.2;cx.stroke();}
  cx.fillStyle='#3a2f20';cx.beginPath();cx.arc(0,-hh,2.2,0,6.28);cx.fill();
  cx.restore();}
// ciclos de burbujas: [x,y,texto,arranque,duración,periodo]
const BURB=[[640,505,'¡Salud!',1,2.6,9],[470,470,'¡Feliz Navidad!',4,2.8,12],[205,415,'¡Brindemos!',7,2.4,12],[645,40,'¡Miau, felices fiestas!',2.5,3,18],[860,555,'¡Qué noche!',6,2.4,12],[595,605,'¡Salud!',9.5,2.4,9]];
const TOASTS=[[645,522,1,9],[600,610,9.5,9],[215,438,7,12]];
const PARAG=[[78,392],[225,410],[187,476],[380,520],[602,592],[778,596],[393,566]];
function frame(t){
  const {v,l}=clima(t);
  cx.drawImage(img,0,0);
  // árboles que se mecen
  for(const k of copas){const amp=(0.004+0.022*v);const a=Math.sin(t*12*Q+k.x)*amp+Math.sin(t*21*Q+k.y)*amp*.35+v*0.012;
    cx.save();cx.translate(k.px,k.py);cx.rotate(a);cx.translate(-k.px,-k.py);cx.drawImage(k.c,k.x,k.y);cx.restore();}
  // cartel que flamea
  {const x0=548,y0=133,w=170,h=100,amp=.5+2.6*v;for(let x=0;x<w;x+=2){const dy=Math.sin(x*.07-t*(23*Q+v*29*Q))*amp*Math.sin(Math.PI*x/w);cx.drawImage(img,x0+x,y0,2,h,x0+x,y0+dy,2,h);}}
  // gente: se mueven un poquito (tocan, brindan, saltan)
  for(const g of gente){const ph=t*g.f+g.p;const dy=g.tipo==='salta'?-Math.max(0,Math.sin(ph))*3:Math.sin(ph)*g.a;const dx=g.tipo==='brinda'?Math.max(0,Math.sin(ph))*g.a:0;
    cx.drawImage(g.c,g.x+dx,g.y+dy);}
  cx.save();cx.beginPath();cx.rect(26,26,1228,736);cx.clip();
  // lluvia: oscurece
  if(l>0){cx.fillStyle=`rgba(18,28,48,${.34*l})`;cx.fillRect(0,0,W,H);}
  // relámpago
  if(st.modo!=='calma'&&st.modo!=='viento'){const tl=st.modo==='lluvia'?(t%12):t-24;const f=Math.max(0,1-Math.abs(tl-0)/.07)+Math.max(0,1-Math.abs(tl-.28)/.06)*.7;if(f>0&&l>.5){cx.fillStyle=`rgba(235,240,255,${.36*f})`;cx.fillRect(0,0,W,H);}}
  // lamparitas que titilan
  cx.save();cx.globalCompositeOperation='lighter';
  for(let i=0;i<LUCES.length;i++){const [x,y]=LUCES[i];const ph=rnd(i)*6.28,sp=Q*Math.round(7+rnd(i+99)*14);
    let b=.45+.55*(.5+.5*Math.sin(t*sp+ph));const ola=.5+.5*Math.sin(t*13*Q-x*.02);b=b*.75+ola*.35;if(rnd(Math.floor(t*3)+i*7)>.97)b*=.25;
    b*=1+.5*l;const s=14+10*b;cx.globalAlpha=Math.min(1,.25+.6*b);cx.drawImage(glow,x-s/2,y-s/2,s,s);}
  cx.restore();
  // paraguas que se abren con la lluvia
  PARAG.forEach(([x,y],k)=>{const a=sm(.15+k*.06,.45+k*.06,l);paraguas(x,y,a,k);});
  // lluvia
  if(l>0){cx.save();cx.strokeStyle=`rgba(205,220,240,${.45*l})`;cx.lineWidth=1.2;cx.beginPath();
    for(let i=0;i<520;i++){const sp=620+rnd(i)*260;const x=(rnd(i+1)*(W+200)+t*130*(1+v))%(W+200)-100;const y=(rnd(i+2)*H+t*sp)%(H+60)-30;cx.moveTo(x,y);cx.lineTo(x-6-6*v,y+18);}
    cx.stroke();
    // salpicaduras en el piso
    cx.strokeStyle=`rgba(220,230,245,${.5*l})`;cx.lineWidth=1;
    for(let i=0;i<70;i++){const per=.6+rnd(i+300)*.5;const k=Math.floor(t/per);const q=(t/per)-k;const x=40+rnd(i*13+k)*1200;const y=520+rnd(i*17+k*3)*230;cx.globalAlpha=(1-q)*l;cx.beginPath();cx.ellipse(x,y,2+9*q,1+3*q,0,0,6.28);cx.stroke();}
    cx.restore();}
  // viento: hojas y ráfagas
  if(v>0){cx.save();for(let i=0;i<46;i++){const sp=180+rnd(i)*220;const x=((rnd(i+5)*(W+300)+t*sp))%(W+300)-150;const y=rnd(i+7)*H*.8+60+Math.sin(t*3+i)*18;const r=t*4+i;cx.globalAlpha=v*.95;cx.translate(x,y);cx.rotate(r);cx.fillStyle=i%3?'#6d8a3a':'#a8853a';cx.beginPath();cx.ellipse(0,0,6,2.6,0,0,6.28);cx.fill();cx.setTransform(1,0,0,1,0,0);}
    cx.strokeStyle='rgba(240,240,230,.35)';cx.lineWidth=1.4;cx.globalAlpha=v;for(let i=0;i<14;i++){const x=((rnd(i+40)*(W+400))+t*520)%(W+400)-200;const y=80+rnd(i+41)*600;cx.beginPath();cx.moveTo(x,y);cx.bezierCurveTo(x+40,y-8,x+80,y+8,x+130,y);cx.stroke();}
    cx.restore();}
  cx.restore();
  // charlas y brindis
  for(const [x,y,txt,t0,d,per] of BURB){const q=((t-t0)%per+per)%per;const a=q<d?Math.min(1,q/.25,(d-q)/.35):0;burbuja(x,y,txt,a);}
  for(const [x,y,t0,per] of TOASTS){const q=((t-t0)%per+per)%per;if(q<.6)chispa(x,y,1-q/.6);}
  // música que sale del local y de los guitarristas
  for(let i=0;i<8;i++){const per=3.6,q=((t+i*per/8)%per)/per;const src=i%2?[530,500]:[640,462];nota(src[0]+Math.sin(q*9+i)*10+q*18,src[1]-q*70,Math.sin(Math.PI*q)*.95,i);}
  // cartelito del clima
  if(st.etiqueta){const lbl=l>.5?'Lluvia':v>.5?'Viento':'Despejado';cx.save();cx.font='600 14px system-ui';const w=cx.measureText(lbl).width+40;cx.fillStyle='rgba(20,24,22,.62)';cx.beginPath();cx.roundRect(40,40,w,28,14);cx.fill();
  cx.fillStyle='#f4ecd8';cx.textBaseline='middle';cx.fillText(lbl,64,54.5);cx.beginPath();cx.arc(52,54,5,0,6.28);cx.fillStyle=l>.5?'#8fb7ff':v>.5?'#cfe0a0':'#ffd36e';cx.fill();cx.restore();}
}

function preparar(){
  copas=[Object.assign(copa(130,105,300,260),{px:290,py:520}),Object.assign(copa(820,180,340,300),{px:975,py:690})];
  gente=[Object.assign(sprite(510,475,46,90),{tipo:'toca',f:40*Q,p:0,a:1}),Object.assign(sprite(536,482,30,70),{tipo:'toca',f:34*Q,p:1.5,a:.8}),
         Object.assign(sprite(630,528,30,72),{tipo:'brinda',f:8*Q,p:0,a:1.5}),Object.assign(sprite(330,480,26,50),{tipo:'salta',f:26*Q,p:.4,a:3}),
         Object.assign(sprite(395,458,30,80),{tipo:'toca',f:11*Q,p:.7,a:.8}),Object.assign(sprite(838,560,26,90),{tipo:'toca',f:10*Q,p:2,a:.8})];
}
return {preparar,frame};
}
window.GalponAnim={escenas:ESC.map((e)=>e.nombre),montar(cv,opc){
  // escena: 'alternar' (una vuelta de clima de cada local, con fundido) o el número de local
  const st={modo:'auto',etiqueta:!!(opc&&opc.etiqueta)};let escena=(opc&&opc.escena!=null)?opc.escena:'alternar';
  const off=document.createElement('canvas');off.width=cv.width;off.height=cv.height;
  let as=[],bs=[];let raf=0,vivo=true,visible=true,ult=0,t0=performance.now(),pausa=0,pausadoEn=0;
  const quieto=matchMedia('(prefers-reduced-motion: reduce)');
  const io='IntersectionObserver' in window?new IntersectionObserver((es)=>{visible=es[0].isIntersecting;}):null;
  const cx=cv.getContext('2d'),FUNDE=1.4;
  function dibujar(seg){
    seg=Math.max(0,seg||0);
    if(escena!=='alternar'){as[escena].frame(seg%T);return;}
    const n=as.length,i=Math.floor(seg/T)%n,t=seg%T;
    as[i].frame(t);
    if(t>T-FUNDE){const j=(i+1)%n;bs[j].frame(0);cx.save();cx.globalAlpha=(t-(T-FUNDE))/FUNDE;cx.drawImage(off,0,0);cx.restore();}
  }
  const loop=(now)=>{if(!vivo)return;if(!document.body.contains(cv)){parar();return;}
    raf=requestAnimationFrame(loop);
    const corre=visible&&!document.hidden;
    if(!corre){if(!pausadoEn)pausadoEn=now;return;} if(pausadoEn){pausa+=now-pausadoEn;pausadoEn=0;}
    if(now-ult<33)return;ult=now;
    if(quieto.matches&&st.modo==='auto'){const k=escena==='alternar'?Math.floor((now-t0)/12000)%as.length:escena;as[k].frame(3);return;}
    dibujar((now-t0-pausa)/1000);};
  const arrancar=()=>{as=ESC.map((e)=>crear(cv,st,e.img,e.luces));bs=ESC.map((e)=>crear(off,st,e.img,e.luces));as.forEach((a)=>a.preparar());bs.forEach((b)=>b.preparar());if(io)io.observe(cv);raf=requestAnimationFrame(loop);};
  if(cargadas===ESC.length)arrancar();else esperan.push(arrancar);
  function parar(){vivo=false;cancelAnimationFrame(raf);if(io)io.disconnect();}
  return {modo(m){st.modo=m;},escena(e){escena=e;t0=performance.now();pausa=0;},parar,dibujar,listo:()=>as.length>0};
}};
})();
