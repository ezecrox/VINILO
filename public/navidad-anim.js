// Animación navideña de los locales Vinilo: la ilustración con autos que pasan, gente que entra y sale, mozo, brindis,
// abrazos, perro, bici, fuegos artificiales, viento y lluvia. Vuelta de 48 s que empalma.
// GalponAnim.montar(canvas, {etiqueta, escena}) → { modo(m), escena(e), parar() }. Se pausa sola si no está a la vista.
(function () {
const ESC=window.GALPON_ESC||[{"nombre":"Galpón Vinilo","src":"/galpon-navidad-fondo.jpg?v=1","atlas":"/galpon-navidad-atlas.webp?v=1","luces":[[639,122],[251,128],[368,210],[370,209],[275,237],[286,237],[274,239],[202,249],[217,252],[250,251],[233,253],[272,260],[391,260],[401,266],[386,268],[401,268],[288,271],[386,270],[308,276],[177,277],[326,280],[1062,278],[371,281],[1062,280],[342,283],[138,283],[357,286],[191,288],[1056,292],[552,292],[548,293],[344,299],[295,303],[1045,304],[485,307],[280,309],[320,310],[488,308],[278,309],[1008,311],[1025,311],[487,310],[173,311],[187,311],[245,313],[278,311],[180,312],[262,314],[302,314],[472,315],[151,316],[179,317],[876,316],[378,318],[177,320],[182,318],[456,320],[876,318],[993,320],[708,319],[392,322],[440,322],[408,324],[424,324],[860,325],[973,325],[973,328],[174,328],[918,330],[190,331],[956,331],[935,333],[203,333],[363,335],[887,342],[978,346],[994,352],[1009,358],[763,359],[1021,364],[774,369],[1039,369],[1101,367],[1100,369],[1058,372],[747,374],[1075,375],[789,378],[1061,390],[937,400],[972,400],[1032,399],[887,401],[1032,401],[872,404],[899,404],[1000,404],[982,404],[969,411],[914,414],[1104,417],[955,417],[930,420],[944,420],[712,426],[708,427],[576,428],[577,429],[610,429],[675,430],[1080,431],[1081,432],[626,432],[696,433],[702,435],[653,436],[1058,438],[1039,439],[996,440],[743,476],[742,477],[739,484],[749,485],[746,486],[734,489],[736,499],[732,500],[734,502],[724,521],[748,523],[758,524],[726,524],[730,526],[733,526],[743,531],[744,532],[749,534],[717,543],[723,549],[726,550],[751,550],[729,553],[737,553],[743,553],[720,568],[712,571],[738,576],[709,584],[737,594]],"pos":{"TR":[0,0,147,263,909,439],"cit_q":[149,0,191,110,140,530],"cit":[342,0,191,110,140,530],"cit_ro":[535,0,191,110,140,530],"cit_ve":[728,0,191,110,140,530],"fiat_q":[0,265,232,105,695,647],"fiat":[234,265,232,105,695,647],"fiat_ce":[468,265,232,105,695,647],"fiat_ro":[702,265,232,105,695,647],"fiat_mo":[0,372,232,105,695,647],"CAT":[234,372,75,103,607,42],"PK":[311,372,133,102,517,606],"P1":[446,372,34,98,419,496],"C2":[482,372,31,97,876,559],"P3":[515,372,28,95,470,503],"R1":[545,372,35,95,597,534],"R3":[582,372,26,94,659,537],"G":[610,372,38,92,519,480],"R2":[650,372,33,92,631,529],"P2":[685,372,30,91,450,491],"C1":[717,372,32,91,838,564],"T1":[751,372,95,85,349,567],"TT":[848,372,97,65,734,597],"TXT":[0,479,524,62,38,688],"K":[526,479,25,55,329,482],"H2b":[553,479,29,39,237,421],"H2":[584,479,28,39,194,413],"W":[614,479,25,38,350,519],"H1b":[641,479,27,38,88,394],"H1":[670,479,26,37,39,393]}},{"nombre":"Vinilo Bar","src":"/vinilo-bar-navidad-fondo.jpg?v=1","atlas":"/vinilo-bar-navidad-atlas.webp?v=1","luces":[[639,122],[401,161],[410,166],[492,173],[420,176],[484,181],[472,183],[368,211],[357,214],[356,215],[357,216],[787,231],[274,237],[274,239],[866,240],[798,241],[812,246],[202,248],[492,248],[250,251],[217,253],[233,252],[530,252],[232,254],[234,254],[484,255],[538,254],[233,255],[421,258],[272,260],[544,260],[470,261],[430,264],[552,263],[461,264],[603,265],[641,265],[400,268],[386,268],[406,267],[588,268],[288,271],[578,270],[386,270],[646,271],[308,276],[508,275],[177,277],[326,278],[1062,279],[175,280],[325,279],[327,280],[371,281],[176,281],[326,281],[342,283],[658,282],[659,283],[357,286],[724,285],[509,287],[190,288],[671,288],[1056,292],[763,293],[498,297],[344,299],[294,303],[1045,304],[484,304],[320,310],[1007,311],[1025,311],[279,310],[472,311],[245,313],[261,314],[302,314],[182,315],[784,315],[179,316],[457,318],[876,316],[378,319],[875,318],[816,318],[993,320],[176,320],[182,319],[393,321],[436,320],[407,322],[440,322],[796,322],[424,324],[861,325],[860,327],[973,328],[917,330],[191,330],[956,331],[189,332],[934,333],[362,335],[363,336],[977,346],[994,352],[1009,358],[1021,364],[592,366],[600,367],[1039,369],[1100,367],[605,368],[1101,368],[1057,372],[1075,376],[1061,390],[460,391],[458,392],[460,393],[972,400],[937,400],[1032,401],[1000,404],[982,405],[969,412],[1104,416],[955,417],[944,421],[538,426],[539,428],[602,428],[536,429],[538,432],[1081,431],[576,432],[1080,432],[1081,433],[1058,438],[436,438],[1039,439],[996,440],[736,482],[739,484],[743,485],[748,495],[743,497],[737,499],[732,500],[726,517],[723,521],[726,524],[729,526],[744,532],[741,542],[723,549],[727,551],[719,554],[737,568],[737,576],[710,583],[707,585]],"pos":{"TR":[0,0,147,263,909,439],"cit":[149,0,191,110,140,530],"cit_ro":[342,0,191,110,140,530],"cit_ve":[535,0,191,110,140,530],"cit_q":[728,0,191,107,141,530],"fiat_q":[0,265,233,105,695,647],"fiat":[235,265,232,105,695,647],"fiat_ce":[469,265,232,105,695,647],"fiat_ro":[703,265,232,105,695,647],"fiat_mo":[0,372,232,105,695,647],"CAT":[234,372,75,103,607,42],"PK":[311,372,133,102,517,606],"C2":[446,372,31,98,876,559],"P1":[479,372,33,97,420,497],"P3":[514,372,30,95,470,503],"R3":[546,372,27,94,659,537],"R1":[575,372,37,93,596,536],"R2":[614,372,31,92,631,529],"P2":[647,372,32,91,451,491],"C1":[681,372,35,91,837,564],"G":[718,372,36,90,521,482],"T1":[756,372,95,85,349,567],"TT":[853,372,97,65,734,597],"TXT":[0,479,524,62,38,688],"K":[526,479,25,52,329,485],"H2b":[553,479,29,39,237,421],"H2":[584,479,28,39,194,413],"W":[614,479,25,38,350,519],"H1b":[641,479,27,38,88,394],"H1":[670,479,26,37,39,393]}}];
const W=1280,H=788,T=48,Q=2*Math.PI/T;
let cargadas=0;const esperan=[],NIMG=ESC.length*2;
const lista=()=>{if(++cargadas===NIMG)esperan.splice(0).forEach((f)=>f());};
ESC.forEach((e)=>{e.img=new Image();e.atl=new Image();e.img.onload=lista;e.atl.onload=lista;e.img.src=e.src;e.atl.src=e.atlas;});
const rnd=(i)=>{const x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x);};
const cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const sm=(a,b,x)=>{const t=cl((x-a)/(b-a));return t*t*(3-2*t);};
const mix=(a,b,k)=>a+(b-a)*k;
const pulso=(t,a,b,e=.35)=>sm(a,a+e,t)*(1-sm(b-e,b,t));
const TINTA='#241b17',PIEL='#e3ab86',PIEL2='#c98d66';
const glow=document.createElement('canvas');glow.width=glow.height=48;
{const g=glow.getContext('2d'),r=g.createRadialGradient(24,24,0,24,24,24);r.addColorStop(0,'rgba(255,246,200,1)');r.addColorStop(.18,'rgba(255,214,120,.9)');r.addColorStop(.5,'rgba(255,170,60,.28)');r.addColorStop(1,'rgba(255,150,40,0)');g.fillStyle=r;g.fillRect(0,0,48,48);}

// ---------- Guion ----------
// autos: [tipo, arranque, velocidad, extra]
const AUTOS=[['fiat_ce',.4,250],['fiat',5,235,{para:430,desde:14.4,remis:1}],['cit_ve',17.2,190],['fiat_mo',26.5,215],['fiat_ro',32.6,250],['cit_ro',40.6,185,{noel:1}]];
// personas: ropa y recorrido [t,x,y]; dentro del local (y<548) se desvanecen
const CENTRO=[[645,532],[640,553],[602,567]];
const ACTORES=[
 // pareja que se va caminando
 {r:{c:'#7d3b46',p:'#3d4a5c',h:'#3a2419',f:1,largo:1},k:[[.2,645,532],[.8,652,553],[1.8,692,590],[2.6,716,619],[4.6,800,618],[6.2,872,622],[7.7,936,642],[10.6,1062,673],[15,1268,717]],mano:1},
 {r:{c:'#4b6070',p:'#6a5a42',h:'#2a1d18'},k:[[.6,645,532],[1.2,650,553],[2.2,684,588],[3,703,622],[5,784,623],[6.6,856,627],[8.1,918,648],[11,1046,680],[15.3,1262,726]],mano:-1},
 // los que llegan en el remís
 {r:{c:'#c9a04a',p:'#39465a',h:'#4a2b1b',f:1,largo:1},k:[[9,470,742],[9.8,472,664],[10.3,480,640],[11.2,505,610],[12,549,597],[14.6,549,597],[15.8,602,569],[16.7,641,553],[17.3,645,532]],abraza:[12,14.1,1]},
 {r:{c:'#5b6f4d',p:'#4a4038',h:'#1f1816',regalo:1},k:[[10.2,452,738],[11,455,661],[11.6,470,632],[12.7,512,607],[15,512,607],[16.7,602,571],[17.6,641,553],[18.2,645,532]],mira:1,festeja:[12.4,14.6]},
 // el que sale a recibirlos
 {r:{c:'#a8402f',p:'#2f3b46',h:'#5d4a3c',gorro:1},k:[[9.6,645,532],[10.2,640,553],[11.1,602,567],[11.9,571,594],[14.4,571,594],[15.5,606,570],[16.2,641,554],[16.8,645,532]],mira:-1,abraza:[12,14.1,-1],saluda:[10.8,11.9]},
 // mozo con bandeja
 {r:{c:'#f0e6d2',p:'#23201f',h:'#241a16',delantal:'#7b2424',mozo:1},k:[[18,645,532],[18.6,640,553],[19.4,602,567],[20.9,522,595],[21.7,480,609],[22.2,461,622],[23.8,461,622],[24.4,484,609],[25.2,524,594],[26.7,602,567],[27.4,640,553],[28,645,532]],mira:-1,sirve:[22.3,23.6]},
 // paseador con perro
 {r:{c:'#3f6a78',p:'#8a744f',h:'#6b4a2c',f:1,rodete:1},k:[[2.5,1268,728],[7.6,1040,683],[11,1040,683],[16.6,1272,734]],mira:-1,perro:1},
 // corren bajo la lluvia con un paraguas
 {r:{c:'#8b5a8a',p:'#3c4654',h:'#2a1a14',f:1,largo:1},k:[[25.8,1268,718],[27.6,1062,674],[28.7,934,643],[29.2,872,623],[29.9,790,618],[30.6,714,619],[31,690,592],[31.5,650,555],[32,645,532]],corre:1,parag:1},
 {r:{c:'#b0793c',p:'#4c5a6b',h:'#5b3a22'},k:[[26,1272,727],[27.8,1068,683],[28.9,940,652],[29.4,878,630],[30.1,796,624],[30.8,722,624],[31.3,694,598],[31.8,652,557],[32.3,645,532]],corre:1,tapa:1},
 // familia que se va con globo
 {r:{c:'#57704e',p:'#40434c',h:'#3b2a20'},k:[[33,645,532],[33.6,652,553],[34.8,690,588],[35.7,712,611],[44.2,712,611],[45,690,588],[46,652,553],[46.6,645,532]],mira:-1,mirar:[39.8,43.8]},
 {r:{c:'#d06a4a',p:'#3f5f7c',h:'#4a2d1c',nene:1},k:[[33.5,645,532],[34.1,652,553],[35.2,686,588],[36.4,702,628],[44.4,702,628],[45.4,686,588],[46.5,652,553],[47.1,645,532]],globo:1,mira:1,salta:[39.9,43.9]},
 // amigos que salen al brindis de las doce
 {r:{c:'#b5483a',p:'#2f3d4f',h:'#2b1c16',f:1,largo:1,gorro:1},k:[[33.8,645,532],[34.4,640,553],[35.2,602,567],[36.5,522,604],[44.8,522,604],[46,602,568],[46.7,640,553],[47.3,645,532]],mira:1,copa:1,brinda:[[39.9,43.4,547,532]],baila:[36.8,44.6]},
 {r:{c:'#d9cba6',p:'#5b4a3a',h:'#6b4326'},k:[[34.5,645,532],[35.1,640,553],[35.9,602,567],[36.9,549,585],[44.5,549,585],[45.6,602,567],[46.3,640,553],[46.9,645,532]],mira:-1,copa:1,brinda:[[39.9,43.4,548,530]],baila:[37.1,44.4]},
 {r:{c:'#41657e',p:'#33302e',h:'#1d1614',barba:1},k:[[35.2,645,532],[35.8,640,553],[36.6,602,567],[37.4,575,606],[45,575,606],[46.2,606,570],[46.9,641,553],[47.5,645,532]],mira:-1,copa:1,brinda:[[39.9,43.4,550,531]],baila:[37.6,44.8]},
];
// colores apagados, para que combinen con la ilustración
const apaga=(c,k=.2)=>{const h=(s,i)=>parseInt(s.slice(i,i+2),16),B=[104,84,66];return'#'+[1,3,5].map((i,j)=>Math.round(h(c,i)*(1-k)*.97+B[j]*k).toString(16).padStart(2,'0')).join('');};
ACTORES.forEach(({r})=>{r.c=apaga(r.c,r.mozo?.12:.22);r.p=apaga(r.p,.2);r.h2=apaga(r.h,.45);});
// brindis de los que ya estaban: arranques
const DOCE=40;
const MESAS=[ // [recortes que tapan, hombro A, color A, hombro B, color B, punto de choque, arranques]
 [[51,411],'#a5402f',[101,414],'#3d4d5a',[76,394],[3,18.5,DOCE+.1]],
 [[205,430],'#6fa09c',[250,440],'#8a7a3e',[229,416],[8.3,28,DOCE+.25]],
 [[374,589],'#5f98a6',[424,599],'#a8532f',[398,571],[24.2,33.5,DOCE+.15]],
 [[572,631],'#b58a34',[624,637],'#5a4d62',[600,611],[6.2,21,DOCE+.2]],
 [[753,612],'#7a5a40',[805,618],'#33383b',[779,594],[11,29.6,DOCE+.05]],
];
const RONDA=[4.6,19.4,DOCE],PAR=[7.4,30.2,DOCE+.1],CHARLA=[13.2,DOCE+.05];
const BURB=[[640,512,'¡Salud!',4.9,1.9],[76,378,'¡Chin chin!',3.3,1.8],[866,545,'¡Salud!',7.8,1.8],[229,400,'¡Brindemos!',8.6,1.9],[600,594,'¡Otra ronda!',6.6,1.7],
 [562,490,'¡Llegaron!',12.1,1.9],[1040,585,'¡Vamos, Firulais!',9,1.9],[1130,590,'¡Felices fiestas!',12.4,2],[461,515,'¡Marchen las birras!',21.9,1.9],[398,552,'¡Salud!',24.6,1.8],
 [470,482,'¡Qué viento!',16.6,1.8],[779,574,'¡Qué rico!',29.9,1.7]];
const FUEGOS=[[40.3,150,90,0],[40.9,470,75,1],[41.5,980,150,2],[42,300,80,3],[42.6,420,130,4],[43.1,880,170,0],[43.6,560,85,2],[44.1,200,100,4],[44.7,980,110,1],[45.2,420,95,3]];
const COLF=['#ffd36e','#ff7d6b','#9fe0ff','#b9f28d','#f4a8ff'];
const envB=(t,t0)=>{const q=t-t0;return q<0||q>2.1?0:sm(0,.45,q)*(1-sm(1.55,2.1,q));};
const maxB=(t,L)=>Math.max(...L.map((x)=>envB(t,x)));

function crear(cv,st,E){
const cx=cv.getContext('2d'),img=E.img,atl=E.atl,POS=E.pos,LUCES=[];
E.luces.forEach((p)=>{if(!LUCES.some((q)=>Math.hypot(p[0]-q[0],p[1]-q[1])<7))LUCES.push(p);}); // una por lamparita
let copas=[];
function clima(t){
  const m=st.modo;if(m==='calma')return{v:0,l:0};if(m==='viento')return{v:1,l:0};if(m==='lluvia')return{v:.35,l:1};
  return{v:pulso(t,13,20.5,1.5)+.35*pulso(t,23.5,34.5,1.5),l:pulso(t,24,34.5,1.5)};
}
const spr=(n,dx=0,dy=0)=>{const p=POS[n];cx.drawImage(atl,p[0],p[1],p[2],p[3],p[4]+dx,p[5]+dy,p[2],p[3]);};
// recorte con los pies fijos: k inclina, e estira
function cuerpo(n,py,k,e,dy=0,extra){cx.save();cx.transform(1,0,-k,1+e,k*py,-e*py+dy);const p=POS[n];if(extra&&extra.antes)extra.antes();cx.drawImage(atl,p[0],p[1],p[2],p[3],p[4],p[5],p[2],p[3]);if(extra&&extra.arriba)extra.arriba();cx.restore();}
function codo(x0,y0,x1,y1,a,b,s){let dx=x1-x0,dy=y1-y0,d=Math.hypot(dx,dy)||.01;const m=Math.min(d,a+b-.05);dx/=d;dy/=d;const u=(a*a-b*b+m*m)/(2*m),h=Math.sqrt(Math.max(0,a*a-u*u));return[x0+dx*u-dy*h*s,y0+dy*u+dx*h*s,x0+dx*m,y0+dy*m];}
function tramo(P,w,c){cx.lineCap=cx.lineJoin='round';cx.beginPath();cx.moveTo(P[0],P[1]);for(let i=2;i<P.length;i+=2)cx.lineTo(P[i],P[i+1]);cx.strokeStyle=TINTA;cx.lineWidth=w+1.8;cx.stroke();cx.strokeStyle=c;cx.lineWidth=w;cx.stroke();}
function vaso(x,y,tipo,a=0){cx.save();cx.translate(x,y);cx.rotate(a);cx.lineWidth=1;cx.strokeStyle=TINTA;
  if(tipo==='copa'){cx.beginPath();cx.moveTo(-2.4,-11);cx.lineTo(2.4,-11);cx.lineTo(1,-3);cx.lineTo(-1,-3);cx.closePath();cx.fillStyle='#f3dc93';cx.fill();cx.stroke();cx.beginPath();cx.moveTo(0,-3);cx.lineTo(0,2);cx.stroke();}
  else{cx.beginPath();cx.moveTo(-3.2,-9);cx.lineTo(3.2,-9);cx.lineTo(2.5,2);cx.lineTo(-2.5,2);cx.closePath();cx.fillStyle='#dc9b35';cx.fill();cx.stroke();cx.beginPath();cx.ellipse(0,-9,3.6,2,0,0,6.29);cx.fillStyle='#fbf3dc';cx.fill();cx.stroke();}
  cx.restore();}
function brazo(x0,y0,x1,y1,c,s,o={}){const a=o.a||15,b=o.b||14,w=o.w||6;const k=codo(x0,y0,x1,y1,a,b,s);
  tramo([k[0],k[1],k[2],k[3]],w-1,o.corta?PIEL:c);if(o.corta)tramo([x0,y0,mix(x0,k[0],.8),mix(y0,k[1],.8)],w,c);else{tramo([x0,y0,k[0],k[1],k[2],k[3]],w,c);}
  if(o.vaso)vaso(k[2]+(o.vx||0),k[3]-2,o.vaso,o.ang||0);
  cx.beginPath();cx.arc(k[2],k[3],o.mano||2.7,0,6.29);cx.fillStyle=o.piel||PIEL;cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1;cx.stroke();return k;}
function sombraPie(x,y,r){cx.save();cx.fillStyle='rgba(25,18,14,.26)';cx.beginPath();cx.ellipse(x+5,y,r,r*.3,.12,0,6.29);cx.fill();cx.restore();}

// ---------- Muñeco articulado ----------
// o: {dx,dy (hacia dónde va), fase, anda, corre, manoA, manoB, ...}
function persona(x,y,r,o){
  const e=r.nene?.66:1,f=o.dx>=0?1:-1,atras=o.dy<-.36&&!o.frente;
  sombraPie(x,y,13*e);
  cx.save();cx.translate(x,y);cx.scale(e,e);
  const A=o.corre?17:11.5,bob=o.anda?-Math.abs(Math.sin(o.fase*Math.PI*2))*(o.corre?3:1.4):Math.sin(o.t*2.1+x)*.4;
  const hx=0,hy=-45+bob+(o.agacha||0),inc=(o.corre?5:o.anda?1.6:0)*f+(o.inc||0),sx=hx+inc,sy=-72+bob+(o.agacha||0);
  const pie=(q)=>{q=((q%1)+1)%1;if(!o.anda)return[0,0];if(q<.5)return[mix(A,-A,q*2),0];const u=(q-.5)*2;return[mix(-A,A,sm(0,1,u)),Math.sin(u*Math.PI)*(o.corre?11:6)];};
  const pierna=(lado,q,c)=>{const [d,l]=pie(q);const px=lado*4+d*o.dx,py=-3+d*o.dy-l;const k=codo(hx+lado*3.6,hy,px,py,21.5,21.5,f>0?-1:1);
    tramo([hx+lado*3.6,hy,k[0],k[1],k[2],k[3]],7.4,c);cx.beginPath();cx.ellipse(k[2]+f*2.2,k[3]+1.6,5,2.7,.08*f,0,6.29);cx.fillStyle=r.z||'#33251e';cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1;cx.stroke();};
  const lejos=-f,cerca=f,sw=o.anda?Math.sin(o.fase*Math.PI*2):0;
  const mano=(lado,g,s)=>g?[g[0]/e-x/e,g[1]/e-y/e]:[sx+lado*(o.anda?8.4:9.6)+s*(o.corre?13:8.5)*o.dx,sy+(o.corre?25:31.4)-Math.abs(s)*(o.corre?8:2.4)+s*6*o.dy];
  const hw=r.f?8.6:10.4;
  const brz=(lado,g,s,op)=>{const m=mano(lado,g,s);return brazo(sx+lado*(hw-1.5),sy+4,m[0],m[1],r.c,op&&op.s!=null?op.s:(g?(m[0]>sx?1:-1):(f>0?1:-1)),Object.assign({w:6.2,corta:r.corta},op));};
  if(!o.adelante)brz(lejos,o.manoL,-sw,o.opL);
  pierna(lejos*.9,o.fase+.5,r.p2||r.p);pierna(cerca*.9,o.fase,r.p);
  // torso
  const w2=r.f?7.4:8.4;cx.beginPath();cx.moveTo(sx-hw,sy+4);cx.quadraticCurveTo(sx-hw+1,sy-1,sx-3.5,sy-2);cx.lineTo(sx+3.5,sy-2);cx.quadraticCurveTo(sx+hw-1,sy-1,sx+hw,sy+4);cx.quadraticCurveTo(sx+w2-(r.f?1.6:0),sy+16,hx+w2,hy+4);cx.lineTo(hx-w2,hy+4);cx.quadraticCurveTo(sx-w2+(r.f?1.6:0),sy+16,sx-hw,sy+4);cx.closePath();
  cx.fillStyle=r.c;cx.fill();cx.save();cx.clip();{const g=cx.createLinearGradient(sx-f*11,0,sx+f*9,0);g.addColorStop(0,'rgba(30,15,10,.42)');g.addColorStop(.55,'rgba(30,15,10,.08)');g.addColorStop(1,'rgba(255,236,190,.12)');cx.fillStyle=g;cx.fillRect(sx-14,sy-4,28,50);}cx.strokeStyle='rgba(30,18,12,.45)';cx.lineWidth=.9;cx.beginPath();cx.moveTo(sx+f*2,sy+14);cx.lineTo(sx+f*6,sy+19);cx.moveTo(sx-f*3,sy+21);cx.lineTo(sx+f*2,sy+23);cx.stroke();
  if(r.delantal){cx.fillStyle=r.delantal;cx.fillRect(sx-6.5+f*1.5,sy+17,13,40);}cx.restore();cx.strokeStyle=TINTA;cx.lineWidth=1.2;cx.stroke();
  // cabeza
  const cxh=sx+f*1+(o.cab||0),cy=sy-11.5;
  tramo([sx+f*.5,sy-1,cxh,cy+5],4,r.piel||PIEL);
  if(r.largo&&!atras){cx.beginPath();cx.moveTo(cxh+f*1,cy-8.5);cx.quadraticCurveTo(cxh-f*9.5,cy-9,cxh-f*8.8,cy+4);cx.quadraticCurveTo(cxh-f*8.6,cy+11,cxh-f*9.6,cy+17);cx.quadraticCurveTo(cxh-f*5,cy+19,cxh-f*2,cy+15);cx.quadraticCurveTo(cxh-f*3,cy+8,cxh-f*2,cy);cx.closePath();cx.fillStyle=r.h;cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1.1;cx.stroke();}
  cx.beginPath();cx.ellipse(cxh,cy,6.1,7.6,0,0,6.29);cx.fillStyle=atras?r.h:(r.piel||PIEL);cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1.1;cx.stroke();
  if(!atras){
    if(r.barba){cx.beginPath();cx.moveTo(cxh-f*5.5,cy+1);cx.quadraticCurveTo(cxh-f*4,cy+9,cxh+f*2,cy+8);cx.quadraticCurveTo(cxh+f*6,cy+6,cxh+f*5.4,cy+2.4);cx.quadraticCurveTo(cxh+f*1,cy+4,cxh-f*5.5,cy+1);cx.fillStyle=r.h;cx.fill();}
    cx.fillStyle=TINTA;for(const d of[.4,4]){cx.beginPath();cx.arc(cxh+f*d,cy-.4,.85,0,6.29);cx.fill();}
    cx.strokeStyle='#8a4b36';cx.lineWidth=.9;cx.beginPath();cx.moveTo(cxh+f*2.6,cy);cx.lineTo(cxh+f*3.5,cy+1.9);cx.stroke();
    cx.strokeStyle='#7a2f28';cx.beginPath();if(o.rie){cx.arc(cxh+f*2,cy+3.4,1.9,0,Math.PI);cx.fillStyle='#fff';cx.fill();}else{cx.moveTo(cxh+f*.6,cy+4);cx.quadraticCurveTo(cxh+f*2.4,cy+5,cxh+f*3.9,cy+3.8);}cx.stroke();
    // pelo
    cx.beginPath();cx.moveTo(cxh+f*6,cy-3.8);cx.quadraticCurveTo(cxh+f*5.6,cy-9.8,cxh-f*1,cy-9.4);cx.quadraticCurveTo(cxh-f*8,cy-8.6,cxh-f*6.8,cy+(r.largo?3:2.6));cx.lineTo(cxh-f*3.8,cy+1);cx.quadraticCurveTo(cxh-f*2.6,cy-4.4,cxh+f*6,cy-3.8);cx.closePath();cx.fillStyle=r.h;cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1;cx.stroke();cx.strokeStyle=r.h2;cx.lineWidth=1.1;cx.beginPath();cx.moveTo(cxh+f*2.5,cy-7.6);cx.quadraticCurveTo(cxh-f*3.5,cy-7.6,cxh-f*5.2,cy-3);cx.stroke();cx.beginPath();cx.arc(cxh-f*2.6,cy+.8,1.3,0,6.29);cx.fillStyle=PIEL2;cx.fill();
  }else if(r.largo){cx.beginPath();cx.ellipse(cxh,cy+3,6.8,11,0,0,6.29);cx.fillStyle=r.h;cx.fill();cx.strokeStyle=TINTA;cx.stroke();}
  if(atras){cx.strokeStyle=r.h2;cx.lineWidth=1;cx.beginPath();const q=r.largo?12:4;for(const d of[-3,0,3]){cx.moveTo(cxh+d*.5,cy-6);cx.quadraticCurveTo(cxh+d*1.5,cy-1,cxh+d*1.2,cy+q-Math.abs(d)*.5);}cx.stroke();}
  if(r.rodete){cx.beginPath();cx.arc(cxh-f*3.4,cy-9.4,3.4,0,6.29);cx.fillStyle=r.h;cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1;cx.stroke();}
  if(r.gorro)gorro(cxh,cy-4.6,f,1);
  const kc=brz(cerca,o.manoC,sw,o.opC);if(o.adelante)brz(lejos,o.manoL,-sw,o.opL);
  cx.restore();
  return{cabeza:[x+cxh*e,y+cy*e],mano:[x+kc[2]*e,y+kc[3]*e]};
}
function gorro(x,y,f,s){cx.save();cx.translate(x,y);cx.scale(f*s,s);cx.beginPath();cx.moveTo(-6.4,0);cx.quadraticCurveTo(-4,-11,2,-11);cx.quadraticCurveTo(-7,-13,-10,-3);cx.moveTo(-6.4,0);cx.quadraticCurveTo(-5,-12,-1,-12);cx.quadraticCurveTo(6,-9,6.4,0);cx.closePath();cx.fillStyle='#c22a2a';cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1;cx.stroke();cx.beginPath();cx.roundRect(-7.2,-2,14.4,4,2);cx.fillStyle='#f7f1e4';cx.fill();cx.stroke();cx.beginPath();cx.arc(-10,-2.6,2.5,0,6.29);cx.fill();cx.stroke();cx.restore();}
function regalo(x,y,w,h,c,m){cx.save();cx.translate(x,y);cx.lineWidth=1;cx.strokeStyle=TINTA;cx.fillStyle=c;cx.fillRect(-w/2,-h,w,h);cx.strokeRect(-w/2,-h,w,h);cx.fillStyle=m;cx.fillRect(-1.5,-h,3,h);cx.beginPath();cx.ellipse(-3,-h-2,3,1.8,.4,0,6.29);cx.ellipse(3,-h-2,3,1.8,-.4,0,6.29);cx.fill();cx.stroke();cx.restore();}

function perro(x,y,f,fase,anda,t,pata){
  sombraPie(x,y,13);cx.save();cx.translate(x,y);cx.scale(f,1);const c='#a8703c',b=anda?-Math.abs(Math.sin(fase*6.28))*1.5:0;
  const p=(px,q,lev)=>{const s=anda?Math.sin((fase+q)*6.28)*5:0;tramo([px,-13+b,px+s*.5+(lev?-3:0),-6-(lev?5:0),px+s+(lev?-7:0),-1-(lev?8:0)],3.2,c);};
  p(-8,.5,0);p(8,0,0);
  cx.save();cx.translate(-12,-17+b);cx.rotate(-.7+Math.sin(t*14)*.45);tramo([0,0,-8,-4],2.6,c);cx.restore();
  cx.beginPath();cx.ellipse(0,-15+b,13,6.6,-.05,0,6.29);cx.fillStyle=c;cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1.2;cx.stroke();cx.beginPath();cx.ellipse(4,-12.6+b,7,3,0,0,6.29);cx.fillStyle='#e9d6b4';cx.fill();
  p(-6,0,pata);p(10,.5,0);
  const hy=-24+b+(pata?1:Math.sin(t*3)*.8);cx.beginPath();cx.ellipse(14,hy,6.4,5.4,0,0,6.29);cx.fillStyle=c;cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1.2;cx.stroke();
  cx.beginPath();cx.ellipse(19.4,hy+1.6,3.8,2.7,0,0,6.29);cx.fillStyle='#e9d6b4';cx.fill();cx.stroke();cx.beginPath();cx.arc(22.6,hy+.6,1.3,0,6.29);cx.fillStyle=TINTA;cx.fill();cx.beginPath();cx.arc(15.6,hy-1.2,.9,0,6.29);cx.fill();
  cx.beginPath();cx.ellipse(10.6,hy+.6,2.6,5,.3,0,6.29);cx.fillStyle='#6f4522';cx.fill();cx.stroke();cx.strokeStyle='#c22a2a';cx.lineWidth=2;cx.beginPath();cx.moveTo(9,-19+b);cx.lineTo(13,-18+b);cx.stroke();cx.restore();
}
function globo(x,y,mx,my,t,v){const gx=x+Math.sin(t*1.7)*3+10*v,gy=y+Math.cos(t*1.3)*2;cx.strokeStyle='#4a3a30';cx.lineWidth=.9;cx.beginPath();cx.moveTo(mx,my);cx.quadraticCurveTo(mx+4,(my+gy)/2+8,gx,gy+13);cx.stroke();cx.beginPath();cx.ellipse(gx,gy,10,12.5,.05,0,6.29);cx.fillStyle='#cf3b34';cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1.2;cx.stroke();cx.beginPath();cx.ellipse(gx-3.4,gy-4.6,2.2,3.6,.5,0,6.29);cx.fillStyle='rgba(255,255,255,.55)';cx.fill();}

// ---------- Autos ----------
const RUED={fiat:[[727,710,9.2],[848,736,9]],cit:[[161,600,9],[263,622,9]]};
const CEN={fiat:[810,700],cit:[238,583]};
const DESC=(a,t)=>{ // posición x y velocidad del auto
  const [,t0,vel,o]=a,x0=930;let x=x0-(t-t0)*vel,v=vel;
  if(o&&o.para){const D=x0-o.para,fr=1.7,ta=t0+(D-vel*fr/2)/vel; // frena en fr segundos
    if(t<ta)x=x0-(t-t0)*vel;else if(t<ta+fr){const q=(t-ta)/fr;x=x0-(ta-t0)*vel-vel*fr*(q-q*q/2);v=vel*(1-q);}else if(t<o.desde){x=o.para;v=0;}else{const q=t-o.desde,ac=95;x=o.para-ac*q*q/2;v=ac*q;}}
  return[x,v];};
function auto(a,t,cl_){
  const [tipo,t0,,o={}]=a;if(t<t0)return;const [x,v]=DESC(a,t);if(x<-170)return;
  const fam=tipo.slice(0,4).replace('_','').startsWith('fiat')?'fiat':'cit',[ox,oy]=CEN[fam],y=780+(x-810)*.205-(fam==='cit'?4:0);
  const dx=x-ox,salto=v>5?Math.sin(t*(fam==='cit'?13:19))*(fam==='cit'?1.1:.5):Math.sin(t*38)*.25,dy=y-oy;
  const dist=930-x;
  cx.save();cx.translate(dx,dy);
  // sombra
  cx.fillStyle='rgba(16,20,24,.34)';cx.beginPath();cx.ellipse(ox+14,oy+(fam==='cit'?33:36),fam==='cit'?96:112,17,.2,0,6.29);cx.fill();
  cx.translate(0,salto);
  spr(tipo);
  for(const [wx,wy,r] of RUED[fam]){const p=POS[tipo],a2=-dist/15;cx.save();cx.translate(wx,wy);cx.beginPath();cx.arc(0,0,r,0,6.29);cx.clip();cx.rotate(a2);cx.drawImage(atl,p[0]+wx-p[4]-r,p[1]+wy-p[5]-r,2*r,2*r,-r,-r,2*r,2*r);cx.strokeStyle='rgba(30,28,26,.55)';cx.lineWidth=1.3;for(let i=0;i<5;i++){cx.rotate(6.283/5);cx.beginPath();cx.moveTo(2,0);cx.lineTo(r-1,0);cx.stroke();}cx.restore();}
  if(o.remis){cx.save();cx.translate(803,652);cx.transform(1,.16,0,1,0,0);cx.beginPath();cx.roundRect(-19,-10,38,12,3);cx.fillStyle='#f7efd8';cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1.2;cx.stroke();cx.fillStyle='#b32a2a';cx.font='800 9px system-ui,sans-serif';cx.textAlign='center';cx.textBaseline='middle';cx.fillText('REMÍS',0,-3.7);cx.restore();}
  if(o.noel)noel(t);
  // luces
  cx.globalCompositeOperation='lighter';const L=fam==='fiat'?[[701,687]]:[[151,569]];
  for(const [lx,ly] of L){cx.globalAlpha=.75;cx.drawImage(glow,lx-17,ly-17,34,34);const g=cx.createLinearGradient(lx,ly,lx-150,ly-6);const al=.13+.2*cl_.l;g.addColorStop(0,`rgba(255,236,170,${al})`);g.addColorStop(1,'rgba(255,236,170,0)');cx.globalAlpha=1;cx.fillStyle=g;cx.beginPath();cx.moveTo(lx,ly-2);cx.lineTo(lx-150,ly-14);cx.lineTo(lx-150,ly+36);cx.lineTo(lx,ly+4);cx.fill();}
  const fr=o.para&&t<o.desde&&v<230?1:0;if(fr){const R=[[888,720],[916,706]];for(const [lx,ly] of R){const g=cx.createRadialGradient(lx,ly,0,lx,ly,20);g.addColorStop(0,'rgba(255,60,40,.6)');g.addColorStop(1,'rgba(255,40,20,0)');cx.fillStyle=g;cx.fillRect(lx-20,ly-20,40,40);}}
  cx.restore();
  // humo del escape al arrancar
  if(o.desde){const q=t-o.desde;if(q>0&&q<2.4){cx.save();for(let i=0;i<6;i++){const u=q-i*.18;if(u<0||u>1.4)continue;cx.globalAlpha=.3*(1-u/1.4);cx.fillStyle='#cfcac0';cx.beginPath();cx.arc(o.para+108+u*20+i*2,y+34-u*16,4+u*11,0,6.29);cx.fill();}cx.restore();}}
}
function noel(t){ // Papá Noel al volante y regalos en el techo del 3CV
  cx.save();cx.translate(0,2);regalo(246,530,20,14,'#2f7a45','#f4e2a4');regalo(270,532,18,20,'#e0b23c','#b32a2a');regalo(292,534,20,13,'#3f78a8','#f7f1e4');regalo(260,517,14,10,'#a03a6a','#f4e2a4');cx.restore();
  cx.save();cx.beginPath();cx.moveTo(200,571);cx.lineTo(211,553);cx.lineTo(223,552);cx.lineTo(222,573);cx.closePath();cx.clip();cx.fillStyle='#5f6b70';cx.fillRect(195,548,32,28);const b=Math.sin(t*9)*.6;cx.fillStyle='#c22a2a';cx.fillRect(205,570+b,20,8);cx.beginPath();cx.arc(213,563+b,5.6,0,6.29);cx.fillStyle=PIEL;cx.fill();cx.beginPath();cx.ellipse(211.5,568+b,6.2,5,0,0,6.29);cx.fillStyle='#fbf6ea';cx.fill();cx.fillStyle=TINTA;cx.beginPath();cx.arc(209.6,562+b,.9,0,6.29);cx.fill();gorro(213,559+b,-1,.85);cx.restore();
  // brazo que saluda por la ventanilla
  const s=Math.sin(t*7)*5;brazo(207,571,193+s*.5,556+s*.25,'#c22a2a',-1,{a:10,b:11,w:5.5,mano:3,piel:'#f7f1e4'});
}
function bici(t){const t0=19.6,x=1010-(t-t0)*150;if(t<t0||x<-60)return;const y=800+(x-810)*.205,g=-(t-t0)*150/15;
  cx.save();cx.translate(x,y);cx.fillStyle='rgba(16,20,24,.3)';cx.beginPath();cx.ellipse(8,0,38,6,.18,0,6.29);cx.fill();
  const R=(wx,wy)=>{cx.save();cx.translate(wx,wy);cx.scale(.86,1);cx.strokeStyle='#1c1a1a';cx.lineWidth=3;cx.beginPath();cx.arc(0,0,15,0,6.29);cx.stroke();cx.strokeStyle='rgba(210,205,195,.7)';cx.lineWidth=.8;cx.rotate(g);for(let i=0;i<6;i++){cx.beginPath();cx.moveTo(0,0);cx.lineTo(14,0);cx.stroke();cx.rotate(1.047);}cx.restore();};
  R(-24,-19);R(24,-10);const pd=[0,-15.5],ped=(q)=>[pd[0]+Math.cos(g*.6+q)*7,pd[1]+Math.sin(g*.6+q)*7];
  const pr=(q,c)=>{const p=ped(q),k=codo(7,-46,p[0],p[1]-2,21,21,1);tramo([7,-46,k[0],k[1],k[2],k[3]],6.6,c);cx.beginPath();cx.ellipse(k[2]-2,k[3]+1.5,5,2.6,0,0,6.29);cx.fillStyle='#eee4d0';cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1;cx.stroke();};
  pr(Math.PI,'#2f3947');
  tramo([24,-10,0,-15.5,6,-40,24,-10],2.4,'#2c7a78');tramo([0,-15.5,-18,-40,6,-38],2.4,'#2c7a78');tramo([-24,-19,-18,-40,-17,-49,-23,-49],2.4,'#2c7a78');tramo([2,-42,11,-41],3,'#2a211d');
  pr(0,'#3b4757');
  // mochila de reparto y torso
  cx.save();cx.translate(18,-66);cx.rotate(-.12);cx.fillStyle='#d8432e';cx.fillRect(-9,-15,23,27);cx.strokeStyle=TINTA;cx.lineWidth=1.3;cx.strokeRect(-9,-15,23,27);cx.fillStyle='#fbf3dc';cx.font='800 6.4px system-ui,sans-serif';cx.textAlign='center';cx.fillText('VINILO',2.5,1);cx.restore();
  tramo([7,-47,-1,-68],14,'#e0b23c');brazo(-4,-68,-22,-50,'#e0b23c',1,{a:14,b:13,w:5.6});
  cx.beginPath();cx.ellipse(-6,-80,6,7.4,0,0,6.29);cx.fillStyle=PIEL;cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1.1;cx.stroke();cx.fillStyle=TINTA;cx.beginPath();cx.arc(-9.6,-80,.9,0,6.29);cx.fill();cx.beginPath();cx.arc(-5.4,-83,7.6,Math.PI*.98,Math.PI*2.06);cx.closePath();cx.fillStyle='#2f6d3a';cx.fill();cx.stroke();
  cx.restore();}

// ---------- Actores ----------
function actor(a,t,c){
  const K=a.k;if(t<K[0][0]||t>K[K.length-1][0])return null;let i=0;while(i<K.length-2&&t>=K[i+1][0])i++;
  const p=K[i],q=K[i+1],u=(t-p[0])/(q[0]-p[0]);let d=0;for(let j=0;j<i;j++)d+=Math.hypot(K[j+1][1]-K[j][1],K[j+1][2]-K[j][2]);
  const D=Math.hypot(q[1]-p[1],q[2]-p[2]);const x=mix(p[1],q[1],u),y=mix(p[2],q[2],u);d+=D*u;
  const quieto=D<9&&(q[0]-p[0])>1.2||D<.5;const n=D||1;
  return{a,x,y,anda:!quieto&&D/(q[0]-p[0])>4,dx:quieto?(a.mira||1):(q[1]-p[1])/n,dy:quieto?0:(q[2]-p[2])/n,fase:d/((a.corre?68:46)*(a.r.nene?.66:1)),
    alfa:x>620&&x<672?sm(533,549,y):1};
}
function dibActor(s,t,c){
  const a=s.a,r=a.r,o={dx:s.dx,dy:s.dy,fase:s.fase,anda:s.anda,corre:a.corre,t,rie:false,frente:!s.anda};let x=s.x,y=s.y;
  const f=o.dx>=0?1:-1;cx.save();cx.globalAlpha=s.alfa;
  let post=null;
  if(a.abraza&&t>a.abraza[0]&&t<a.abraza[1]){const k=pulso(t,a.abraza[0],a.abraza[1],.35),h=a.abraza[2];x+=h*3.4*k;o.inc=h*3*k+Math.sin(t*5)*1.2*k;o.rie=true;o.adelante=h>0;
    o.manoL=[mix(x+h*12,x+h*19,k),mix(y-46,y-62,k)];o.manoC=[mix(x+h*12,x+h*17,k),mix(y-46,y-54+Math.sin(t*11)*2,k)];}
  if(a.saluda&&t>a.saluda[0]&&t<a.saluda[1]){o.manoC=[x+f*17+Math.sin(t*12)*5,y-97];o.rie=true;}
  if(a.festeja&&t>a.festeja[0]&&t<a.festeja[1]){o.rie=true;y-=Math.abs(Math.sin(t*6))*2.5;}
  if(r.regalo){const gx=x+f*11,gy=y-44;o.manoC=[gx+f*2,gy-5];o.manoL=[gx+f*4,gy-6];post=()=>regalo(gx+f*2,gy,18,15,'#b32a2a','#f4e2a4');}
  if(r.mozo){const ida=t<22.3,si=a.sirve,ks=pulso(t,si[0],si[1],.4);const tx=x+f*(ida||ks>0?13:9),ty=y-(ida||t<si[1]?82:46);
    if(t<si[1]){o.manoL=[tx-f*26*0+0,ty+2];o.manoL=[x-f*13,y-80];post=()=>{cx.save();cx.lineWidth=1.1;cx.beginPath();cx.ellipse(x-f*13,y-84,16,4.6,0,0,6.29);cx.fillStyle='#6e4a30';cx.fill();cx.strokeStyle=TINTA;cx.stroke();const n=3-Math.floor(cl((t-si[0])/(si[1]-si[0]))*2.99);for(let i=0;i<n;i++)vaso(x-f*13-8+i*8,y-87+(i%2)*2);cx.restore();};
      if(ks>0){o.manoC=[x-26*ks-4,y-46+8*ks];o.opC={vaso:'birra'};o.inc=-4*ks;}}
    else{o.manoC=[x+f*8,y-46];post=()=>{cx.save();cx.translate(x+f*10,y-50);cx.beginPath();cx.ellipse(0,0,5,14,.1,0,6.29);cx.fillStyle='#6e4a30';cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1.1;cx.stroke();cx.restore();};}}
  if(a.mirar&&t>a.mirar[0]&&t<a.mirar[1]){o.rie=true;o.dx=-1;o.manoC=[x-14,y-92+Math.sin(t*5)*3];}
  if(a.salta&&t>a.salta[0]&&t<a.salta[1])y-=Math.abs(Math.sin(t*6.5))*9;
  if(a.parag){o.manoC=[x+f*9,y-68];o.opC={s:1};}
  if(a.tapa){o.manoC=[x+f*6,y-100];}
  if(a.copa){const k0=s.anda?0:1;o.manoC=[x+f*mix(9,14,k0),y-mix(56,60,k0)+Math.sin(t*3+x)*1.2*k0];o.opC={vaso:'copa'};
    if(a.baila&&t>a.baila[0]&&t<a.baila[1]){const w=Math.sin((t-a.baila[0])*6.6+x);o.agacha=Math.abs(w)*1.8;o.inc=w*2.4;o.manoL=[x-f*(13+w*3),y-56-w*7];}
    for(const b of a.brinda){const k=pulso(t,b[0],b[1],.4);if(k>0){o.rie=true;o.agacha=0;const j=Math.sin(t*9+x)*1.4;o.manoC=[mix(o.manoC[0],b[2]+(x-b[2])*.2,k),mix(o.manoC[1],b[3]+(y-590)*.25-3+j,k)];o.inc=f*4*k;}}}
  if(a.mano&&s.anda){o.manoC=null;}
  let correa=null;
  if(a.perro){const quieta=!s.anda,px=quieta?1012:x+f*34,py=quieta?688:y+(f>0?6:-3);o.manoC=[x+f*14,y-48];correa=[px+(quieta?-1:f)*10,py-19];
    if(py<y)perro(px,py,quieta?-1:f,s.fase*1.7,s.anda,t,quieta&&t>8.7&&t<10.3);
    post=()=>{cx.strokeStyle='#b3262a';cx.lineWidth=1.3;cx.beginPath();cx.moveTo(x+f*14,y-48);cx.quadraticCurveTo((x+f*14+correa[0])/2,Math.max(y-48,correa[1])+7,correa[0],correa[1]);cx.stroke();if(py>=y)perro(px,py,f,s.fase*1.7,s.anda,t,0);};}
  if(a.globo){o.manoC=[x+f*8,y-44];}
  persona(x,y,r,o);if(post)post();
  if(a.globo)globo(x+f*24,y-92,x+f*8,y-44,t,c.v);
  if(a.parag)paraguas(x+f*9-4,y-118,1,1,48);
  else if(c.l>.3&&!a.tapa&&!a.corre&&!r.mozo&&!a.copa&&s.anda)paraguas(x,y-112,sm(.3,.6,c.l),(x|0)%2,40);
  cx.restore();
}
// ---------- La gente de la ilustración ----------
function gente(t,c,cola){
  const b=(f,p)=>Math.sin(t*Q*f+p);
  const R=maxB(t,RONDA),C=maxB(t,PAR),P=maxB(t,CHARLA),j=R>.9?Math.sin(t*30)*.6:0;
  cola.push([593,()=>cuerpo('P1',593,.012*b(19,0)+.05*P,.004*b(16,1),0,{arriba(){const g=b(44,0)*b(13,1);brazo(440,519,mix(452+g*3,459,P),mix(521-Math.max(0,g)*9,502,P),'#7d9f8c',-1,{corta:1,a:13,b:13,w:6,vaso:P>.02?'copa':null});}})],
    [584,()=>cuerpo('P2',584,.014*b(23,2),.005*b(14,0),0,{antes(){if(P>.02)brazo(457,515,mix(458,464,P),mix(515,500,P),'#a55b4a',1,{a:12,b:12,w:5.6,vaso:'copa'});}})],
    [597,()=>cuerpo('P3',597,-.012*b(17,1)-.04*P,.004*b(18,2),0,{antes(){if(P>.02)brazo(483,522,mix(480,470,P),mix(526,502,P),'#55522f',-1,{a:13,b:13,w:6,vaso:'copa'});}})]);
  // guitarrista: marca el ritmo
  cola.push([570,()=>cuerpo('G',567,.018*b(48,0),.006*b(96,0))]);
  // nene que salta
  const fin=t>DOCE&&t<DOCE+5.4,sk=fin?1:.35;cola.push([535,()=>{const h=Math.max(0,Math.sin(t*Q*(fin?56:32)))*(fin?11:3.5);sombraPie(341,533,11-h*.3);cuerpo('K',535,.03*b(28,0)*sk,0,-h);if(fin)bengala(357,508-h,t);}]);
  // ronda de tres en la puerta
  cola.push([626,()=>cuerpo('R1',626,.012*b(14,0)-.045*R,.004*b(20,0),0,{arriba(){brazo(615,554,mix(628,641,R),mix(560+b(22,0),551+j,R),'#93482f',mix(1,1,R),{a:15,b:14.5,w:7,vaso:'birra',ang:.18*R});}})],
    [619,()=>cuerpo('R2',619,.012*b(12,2),.005*b(17,1),0,{arriba(){brazo(640,552,mix(637,646,R),mix(566-Math.max(0,b(31,0))*3,549-j,R),'#38423f',-1,{a:14,b:13,w:6.6,vaso:'birra'});}})],
    [628,()=>cuerpo('R3',628,-.014*b(15,1)+.05*R,.004*b(19,2),0,{arriba(){brazo(667,561,mix(657,651,R),mix(568+b(25,2),551+j,R),'#8f7430',-1,{a:14,b:14,w:6.6,vaso:'birra',ang:-.18*R});}})]);
  // pareja de la derecha
  cola.push([651,()=>cuerpo('C1',651,.01*b(13,0)-.05*C,.004*b(18,0),0,{arriba(){brazo(857,587,mix(867,868,C),mix(589+b(20,1),577,C),'#bd6238',1,{a:13,b:12.5,w:6,vaso:'birra',ang:.15*C});}})],
    [655,()=>cuerpo('C2',655,.01*b(16,2)+.05*C,.004*b(15,1),0,{arriba(){brazo(890,586,mix(879,876,C),mix(590+b(18,0),577,C),'#4c6b4a',-1,{a:13,b:12.5,w:6.2,vaso:'birra',ang:-.15*C});}})]);
  // mesas: el brazo de atrás se levanta y chocan
  const TAP=[['H1','H1b'],['H2','H2b'],['T1'],['PK'],['TT']],YY=[470,495,648,700,652];
  MESAS.forEach(([A,ca,B,cb,p,tt],i)=>{const k=maxB(t,tt),n=k>.9?Math.sin(t*28+i)*.6:0;cola.push([YY[i],()=>{
    if(k>.01){brazo(A[0],A[1],mix(A[0]+2,p[0]-4,k),mix(A[1]+4,p[1]+n,k),ca,-1,{a:14.5,b:14,w:5.2,vaso:k>.3?'birra':null,ang:.2*k});brazo(B[0],B[1],mix(B[0]-2,p[0]+4,k),mix(B[1]+4,p[1]-n,k),cb,1,{a:14.5,b:14,w:5.2,vaso:k>.3?'birra':null,ang:-.2*k});}
    for(const s of TAP[i])spr(s);}]);});
  cola.push([645,()=>spr('cit_q')],[693,()=>spr('TR')],[752,()=>spr('fiat_q')]);
}
function bengala(x,y,t){cx.save();cx.globalCompositeOperation='lighter';cx.globalAlpha=.9;cx.drawImage(glow,x-22,y-22,44,44);cx.strokeStyle='#fff2b8';cx.lineWidth=1.2;const n=Math.floor(t*24);cx.beginPath();for(let i=0;i<14;i++){const a=rnd(n*17+i)*6.28,r=5+rnd(n*31+i)*13;cx.moveTo(x+Math.cos(a)*2,y+Math.sin(a)*2);cx.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);}cx.stroke();cx.restore();}
function gato(t){const K=pulso(t,DOCE-.2,DOCE+5,.5)+pulso(t,14.4,17.4,.4),b=Math.sin(t*Q*16);
  const k=.012*b+.02*K*Math.sin(t*4);cx.save();cx.transform(1,0,-k,1,k*136,0);
  if(K>.02)brazo(671,116,mix(674,694,K)+Math.sin(t*6)*2*K,mix(118,84,K),'#c0282a',1,{a:19,b:19,w:11,mano:6,piel:'#f8f4ec',vaso:K>.4?'copa':null,vx:3,ang:.15});
  spr('CAT');cx.restore();
  const q=(t%8)/.7;if(q<1){cx.save();cx.globalAlpha=Math.sin(q*Math.PI);cx.strokeStyle='#fff';cx.lineWidth=1.6;cx.beginPath();const x=652,y=74;cx.moveTo(x-8,y);cx.lineTo(x+8,y);cx.moveTo(x,y-8);cx.lineTo(x,y+8);cx.stroke();cx.restore();}}

function burbuja(x,y,txt,a,g=1){if(a<=0)return;cx.save();cx.globalAlpha*=Math.min(1,a);cx.font='700 17px system-ui,sans-serif';const w=cx.measureText(txt).width+20,s=g*(.8+.2*Math.min(1,a));x=cl(x,30+w*s/2,1250-w*s/2);y=Math.max(y,68);cx.translate(x,y);cx.scale(s,s);
  cx.fillStyle='#fbf5e6';cx.strokeStyle='#2b2a26';cx.lineWidth=1.6;cx.beginPath();cx.roundRect(-w/2,-38,w,30,15);cx.fill();cx.stroke();cx.beginPath();cx.moveTo(-5,-9);cx.lineTo(0,0);cx.lineTo(5,-9);cx.fill();cx.stroke();cx.fillStyle='#2b2a26';cx.textAlign='center';cx.textBaseline='middle';cx.fillText(txt,0,-23);cx.restore();}
function gatoDice(txt,a,g){if(a<=0)return;cx.save();cx.globalAlpha*=Math.min(1,a);cx.translate(708,78);cx.scale(g*(.8+.2*Math.min(1,a)),g*(.8+.2*Math.min(1,a)));cx.font='800 17px system-ui,sans-serif';const w=cx.measureText(txt).width+24;
  cx.fillStyle='#fbf5e6';cx.strokeStyle='#2b2a26';cx.lineWidth=1.4;cx.beginPath();cx.moveTo(12,-5);cx.lineTo(0,2);cx.lineTo(12,6);cx.closePath();cx.fill();cx.stroke();cx.beginPath();cx.roundRect(11,-17,w,34,17);cx.fill();cx.stroke();cx.fillRect(9.5,-3.6,4,8);cx.fillStyle='#b3262a';cx.textAlign='center';cx.textBaseline='middle';cx.fillText(txt,11+w/2,1);cx.restore();}
function nota(x,y,a,k){if(a<=0)return;cx.save();cx.globalAlpha=a;cx.fillStyle='#fff3c9';cx.strokeStyle='#3a2f20';cx.lineWidth=2.5;cx.font='700 24px serif';cx.textAlign='center';cx.strokeText(k%2?'♪':'♫',x,y);cx.fillText(k%2?'♪':'♫',x,y);cx.restore();}
function chispa(x,y,a){if(a<=0||a>=1)return;cx.save();cx.globalAlpha=a;cx.strokeStyle='#fff6c8';cx.lineWidth=2;for(let i=0;i<8;i++){const an=i*Math.PI/4,r1=4+6*(1-a),r2=9+11*(1-a);cx.beginPath();cx.moveTo(x+Math.cos(an)*r1,y+Math.sin(an)*r1);cx.lineTo(x+Math.cos(an)*r2,y+Math.sin(an)*r2);cx.stroke();}
  cx.fillStyle='#f6d98a';for(let i=0;i<7;i++){const q=1-a,vx=(rnd(i+x)-.5)*46;cx.beginPath();cx.arc(x+vx*q,y-22*q*(1+rnd(i))+44*q*q,1.6,0,6.29);cx.fill();}cx.restore();}
function corazon(x,y,s,a){cx.save();cx.globalAlpha=a;cx.translate(x,y);cx.scale(s,s);cx.beginPath();cx.moveTo(0,4);cx.bezierCurveTo(-9,-3,-4,-9,0,-4);cx.bezierCurveTo(4,-9,9,-3,0,4);cx.fillStyle='#d8362f';cx.fill();cx.strokeStyle='#fbf5e6';cx.lineWidth=1;cx.stroke();cx.restore();}
function paraguas(x,y,a,k,palo=40){if(a<=0)return;cx.save();cx.translate(x,y);cx.strokeStyle='#3a2f20';cx.lineWidth=2;cx.beginPath();cx.moveTo(0,0);cx.lineTo(0,palo);cx.stroke();cx.scale(a,a);
  const cols=k%2?['#c8312a','#f4ecd8']:['#2f6d3a','#f4ecd8'],R=27,ry=11,hh=12;for(let i=0;i<8;i++){const a0=i*Math.PI/4,a1=(i+1)*Math.PI/4;cx.beginPath();cx.moveTo(0,-hh);cx.lineTo(Math.cos(a0)*R,Math.sin(a0)*ry);cx.ellipse(0,0,R,ry,0,a0,a1);cx.closePath();cx.fillStyle=cols[i%2];cx.fill();cx.lineWidth=1.2;cx.stroke();}
  cx.fillStyle='#3a2f20';cx.beginPath();cx.arc(0,-hh,2.2,0,6.28);cx.fill();cx.restore();}
const PARAG=[[78,392],[225,410],[187,476],[380,520],[602,592],[778,596],[393,566]];
function fuegos(t){
  for(const [t0,x,y,c] of FUEGOS){const q=t-t0;if(q<-.7||q>1.7)continue;cx.save();cx.globalCompositeOperation='lighter';
    if(q<0){const u=1+q/.7,yy=mix(300,y,u);cx.strokeStyle='rgba(255,225,160,.75)';cx.lineWidth=2;cx.beginPath();cx.moveTo(x+(1-u)*14,yy+26);cx.lineTo(x+(1-u)*10,yy);cx.stroke();}
    else{const e=1-Math.pow(1-Math.min(1,q/1.1),3),al=1-sm(.7,1.7,q);const g=cx.createRadialGradient(x,y,0,x,y,210);g.addColorStop(0,COLF[c]+'66');g.addColorStop(1,COLF[c]+'00');cx.globalAlpha=al*(q<.25?1:.55);cx.fillStyle=g;cx.fillRect(x-210,y-210,420,420);
      for(let i=0;i<46;i++){const an=i*2.39996,r=(i%3===0?.55:1)*(74+rnd(i+t0)*26)*e,px=x+Math.cos(an)*r,py=y+Math.sin(an)*r+q*q*13;cx.globalAlpha=al*(q>.7&&rnd(Math.floor(t*20)+i)>.6?.3:1);cx.strokeStyle=i%4?COLF[c]:'#fff8e0';cx.lineWidth=2;cx.beginPath();cx.moveTo(px-Math.cos(an)*r*.16,py-Math.sin(an)*r*.16);cx.lineTo(px,py);cx.stroke();}}
    cx.restore();}
}
// abajo=1: las lamparitas a la altura de la gente (arbolito), que quedan por detrás de los que pasan
function luces(t,l,noche,abajo){
  for(let i=0;i<LUCES.length;i++){const [x,y]=LUCES[i];if((y>430)!==!!abajo)continue;const ph=rnd(i)*6.28,sp=Q*Math.round(9+rnd(i+99)*19);let b=.45+.55*(.5+.5*Math.sin(t*sp+ph));const ola=.5+.5*Math.sin(t*17*Q-x*.02);b=b*.75+ola*.35;if(rnd(Math.floor(t*3)+i*7)>.97)b*=.25;b*=1+.5*Math.max(l,noche);const s=14+10*b;cx.globalAlpha=Math.min(1,.25+.6*b);cx.drawImage(glow,x-s/2,y-s/2,s,s);}
}
function frame(t){
  const c=clima(t),{v,l}=c;cx.globalAlpha=1;cx.drawImage(img,0,0);
  for(const k of copas){const amp=.004+.022*v,a=Math.sin(t*16*Q+k.x)*amp+Math.sin(t*28*Q+k.y)*amp*.35+v*.012;cx.save();cx.translate(k.px,k.py);cx.rotate(a);cx.translate(-k.px,-k.py);cx.drawImage(k.c,k.x,k.y);cx.restore();}
  {const x0=548,y0=143,w=170,h=92,amp=.5+2.6*v;for(let x=0;x<w;x+=2){const dy=Math.sin(x*.07-t*(31*Q+v*0))*amp*Math.sin(Math.PI*x/w);cx.drawImage(img,x0+x,y0,2,h,x0+x,y0+dy,2,h);}}
  gato(t);
  cx.save();cx.beginPath();cx.rect(25.5,25.5,1229,737);cx.clip();
  const noche=pulso(t,DOCE-1.2,46.8,1.2);
  cx.save();cx.globalCompositeOperation='lighter';luces(t,l,noche,1);cx.globalAlpha=.5+.25*Math.sin(t*20*Q);cx.drawImage(glow,743-34,458-34,68,68);cx.restore();
  // escena ordenada por profundidad
  const cola=[];gente(t,c,cola);
  for(const a of ACTORES){const s=actor(a,t,c);if(s)cola.push([s.y<540?540:s.y,()=>dibActor(s,t,c)]);}
  for(const a of AUTOS)cola.push([760+a[1]*.01,()=>auto(a,t,c)]);
  cola.push([765,()=>bici(t)]);
  cola.sort((p,q)=>p[0]-q[0]);for(const q of cola)q[1]();
  spr('TXT');
  if(l>0){cx.fillStyle=`rgba(18,28,48,${.34*l})`;cx.fillRect(0,0,W,H);}
  if(st.modo!=='calma'&&st.modo!=='viento'){const tl=st.modo==='lluvia'?(t%12):t-28.6,f=Math.max(0,1-Math.abs(tl)/.07)+Math.max(0,1-Math.abs(tl-.28)/.06)*.7;if(f>0&&l>.5){cx.fillStyle=`rgba(235,240,255,${.36*f})`;cx.fillRect(0,0,W,H);}}
  // las doce: baja un poco la luz para que se luzcan los fuegos
  if(noche>0){cx.fillStyle=`rgba(14,18,44,${.3*noche})`;cx.fillRect(0,0,W,H);fuegos(t);}
  cx.save();cx.globalCompositeOperation='lighter';
  luces(t,l,noche,0);cx.restore();
  PARAG.forEach(([x,y],k)=>paraguas(x,y,sm(.15+k*.06,.45+k*.06,l),k));
  if(l>0){cx.save();cx.strokeStyle=`rgba(205,220,240,${.45*l})`;cx.lineWidth=1.2;cx.beginPath();for(let i=0;i<520;i++){const sp=620+rnd(i)*260,x=(rnd(i+1)*(W+200)+t*130*1.35)%(W+200)-100,y=(rnd(i+2)*H+t*sp)%(H+60)-30;cx.moveTo(x,y);cx.lineTo(x-6-6*v,y+18);}cx.stroke();
    cx.strokeStyle=`rgba(220,230,245,${.5*l})`;cx.lineWidth=1;for(let i=0;i<70;i++){const per=.6+rnd(i+300)*.5,k=Math.floor(t/per),q=t/per-k,x=40+rnd(i*13+k)*1200,y=520+rnd(i*17+k*3)*230;cx.globalAlpha=(1-q)*l;cx.beginPath();cx.ellipse(x,y,2+9*q,1+3*q,0,0,6.28);cx.stroke();}cx.restore();}
  if(v>0){cx.save();for(let i=0;i<46;i++){const sp=180+rnd(i)*220,x=(rnd(i+5)*(W+300)+t*sp)%(W+300)-150,y=rnd(i+7)*H*.8+60+Math.sin(t*3+i)*18;cx.save();cx.globalAlpha=v*.95;cx.translate(x,y);cx.rotate(t*4+i);cx.fillStyle=i%3?'#6d8a3a':'#a8853a';cx.beginPath();cx.ellipse(0,0,6,2.6,0,0,6.28);cx.fill();cx.restore();}
    cx.strokeStyle='rgba(240,240,230,.35)';cx.lineWidth=1.4;cx.globalAlpha=v;for(let i=0;i<14;i++){const x=(rnd(i+40)*(W+400)+t*520)%(W+400)-200,y=80+rnd(i+41)*600;cx.beginPath();cx.moveTo(x,y);cx.bezierCurveTo(x+40,y-8,x+80,y+8,x+130,y);cx.stroke();}cx.restore();}
  // papelitos
  if(t>DOCE&&t<47.2){cx.save();for(let i=0;i<120;i++){const q=t-DOCE-rnd(i)*2.4,d=3.6+rnd(i+9);if(q<0||q>d)continue;const x=200+rnd(i+50)*780+Math.sin(q*3+i)*16,y=300+rnd(i+80)*120+q*62;cx.save();cx.globalAlpha=1-sm(d-.6,d,q);cx.translate(x,y);cx.rotate(q*5+i);cx.scale(1,Math.cos(q*7+i));cx.fillStyle=['#d8362f','#f4ecd8','#e0b23c','#3f8a57','#5b9dc0'][i%5];cx.fillRect(-3,-2,6,4);cx.restore();}cx.restore();}
  // choques, corazones, música y charlas
  MESAS.forEach(([,,,,p,tt])=>tt.forEach((x)=>chispa(p[0],p[1]-5,1-(t-x-.45)/.6)));RONDA.forEach((x)=>chispa(646,543,1-(t-x-.45)/.6));PAR.forEach((x)=>chispa(872,570,1-(t-x-.45)/.6));CHARLA.forEach((x)=>chispa(464,494,1-(t-x-.45)/.6));chispa(549,522,1-(t-40.3)/.6);
  for(let i=0;i<5;i++){const q=(t-12.3-i*.28)/1.5;if(q>0&&q<1)corazon(561+Math.sin(q*6+i*2)*9+(i-2)*5,505-q*42,1+.3*(i%2),Math.sin(q*Math.PI));}
  for(let i=0;i<8;i++){const per=4,q=((t+i*per/8)%per)/per,s=i%2?[530,482]:[640,455];nota(s[0]+Math.sin(q*9+i)*10+q*18,s[1]-q*66,Math.sin(Math.PI*q)*.95,i);}
  for(const [x,y,s,t0,d] of BURB){const q=t-t0;if(q>0&&q<d)burbuja(x,y,s,Math.min(1,q/.22,(d-q)/.3));}
  if(c.l>.4){const s=actor(ACTORES[7],t,c);if(s&&t<28.6)burbuja(s.x-10,s.y-134,'¡Corré que llueve!',Math.min(1,(t-26)/.25,(28.6-t)/.3));}
  ['3','2','1'].forEach((n,i)=>{const q=t-(DOCE-3+i);if(q>0&&q<1)gatoDice(`¡${n}!`,Math.min(1,q/.12,(1-q)/.25),1.9);});
  {const q=t-DOCE-.1;if(q>0&&q<5){gatoDice('¡Feliz Navidad!',Math.min(1,q/.2,(5-q)/.5),1.75+.04*Math.sin(t*7));}}
  {const q=t-14.6;if(q>0&&q<2.6)gatoDice('¡Miau, felices fiestas!',Math.min(1,q/.25,(2.6-q)/.3),1.15);}
  {const [x]=DESC(AUTOS[5],t);if(t>41.6&&t<45)burbuja(x-34,780+(x-810)*.205-72,'¡Jo, jo, jo!',Math.min(1,(t-41.6)/.2,(45-t)/.3));}
  cx.restore();
  if(st.etiqueta){const lbl=l>.5?'Lluvia':v>.5?'Viento':'Despejado';cx.save();cx.font='600 14px system-ui';const w=cx.measureText(lbl).width+40;cx.fillStyle='rgba(20,24,22,.62)';cx.beginPath();cx.roundRect(40,40,w,28,14);cx.fill();cx.fillStyle='#f4ecd8';cx.textBaseline='middle';cx.fillText(lbl,64,54.5);cx.beginPath();cx.arc(52,54,5,0,6.28);cx.fillStyle=l>.5?'#8fb7ff':v>.5?'#cfe0a0':'#ffd36e';cx.fill();cx.restore();}
}
function copa(x,y,w,h,px,py){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.drawImage(img,x,y,w,h,0,0,w,h);g.globalCompositeOperation='destination-in';const r=g.createRadialGradient(w/2,h/2,Math.min(w,h)*.28,w/2,h/2,Math.max(w,h)*.55);r.addColorStop(0,'#000');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,w,h);return{c,x,y,px,py};}
return{preparar(){copas=[copa(130,105,300,260,290,520),copa(820,180,340,300,975,690)];},frame};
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
    if(quieto.matches&&st.modo==='auto'){const k=escena==='alternar'?Math.floor((now-t0)/12000)%as.length:escena;as[k].frame(4.9);return;}
    dibujar((now-t0-pausa)/1000);};
  const arrancar=()=>{as=ESC.map((e)=>crear(cv,st,e));bs=ESC.map((e)=>crear(off,st,e));as.forEach((a)=>a.preparar());bs.forEach((b)=>b.preparar());if(io)io.observe(cv);raf=requestAnimationFrame(loop);};
  if(cargadas===NIMG)arrancar();else esperan.push(arrancar);
  function parar(){vivo=false;cancelAnimationFrame(raf);if(io)io.disconnect();}
  return {modo(m){st.modo=m;},escena(e){escena=e;t0=performance.now();pausa=0;},parar,dibujar,listo:()=>as.length>0};
}};
})();
