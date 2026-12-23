// Animación navideña de los locales Vinilo: la ilustración con autos que pasan, gente que entra y sale, mozo, brindis,
// abrazos, perro, bici, fuegos artificiales, viento y lluvia. Cada local dura 72 s; la película une presentación con los logos + Galpón + Bar + despedida.
// GalponAnim.montar(canvas, {etiqueta, escena}) → { modo(m), escena(e), parar() }. Se pausa sola si no está a la vista.
(function () {
const ESC=window.GALPON_ESC||[{"nombre":"Galpón Vinilo","src":"/galpon-navidad-fondo.jpg?v=1","atlas":"/galpon-navidad-atlas.webp?v=1","luces":[[639,122],[251,128],[368,210],[370,209],[275,237],[286,237],[274,239],[202,249],[217,252],[250,251],[233,253],[272,260],[391,260],[401,266],[386,268],[401,268],[288,271],[386,270],[308,276],[177,277],[326,280],[1062,278],[371,281],[1062,280],[342,283],[138,283],[357,286],[191,288],[1056,292],[552,292],[548,293],[344,299],[295,303],[1045,304],[485,307],[280,309],[320,310],[488,308],[278,309],[1008,311],[1025,311],[487,310],[173,311],[187,311],[245,313],[278,311],[180,312],[262,314],[302,314],[472,315],[151,316],[179,317],[876,316],[378,318],[177,320],[182,318],[456,320],[876,318],[993,320],[708,319],[392,322],[440,322],[408,324],[424,324],[860,325],[973,325],[973,328],[174,328],[918,330],[190,331],[956,331],[935,333],[203,333],[363,335],[887,342],[978,346],[994,352],[1009,358],[763,359],[1021,364],[774,369],[1039,369],[1101,367],[1100,369],[1058,372],[747,374],[1075,375],[789,378],[1061,390],[937,400],[972,400],[1032,399],[887,401],[1032,401],[872,404],[899,404],[1000,404],[982,404],[969,411],[914,414],[1104,417],[955,417],[930,420],[944,420],[712,426],[708,427],[576,428],[577,429],[610,429],[675,430],[1080,431],[1081,432],[626,432],[696,433],[702,435],[653,436],[1058,438],[1039,439],[996,440],[743,476],[742,477],[739,484],[749,485],[746,486],[734,489],[736,499],[732,500],[734,502],[724,521],[748,523],[758,524],[726,524],[730,526],[733,526],[743,531],[744,532],[749,534],[717,543],[723,549],[726,550],[751,550],[729,553],[737,553],[743,553],[720,568],[712,571],[738,576],[709,584],[737,594]],"pos":{"TR":[0,0,147,263,909,439],"cit_q":[149,0,191,110,140,530],"cit":[342,0,191,110,140,530],"cit_ro":[535,0,191,110,140,530],"cit_ve":[728,0,191,110,140,530],"fiat_q":[0,265,232,105,695,647],"fiat":[234,265,232,105,695,647],"fiat_ce":[468,265,232,105,695,647],"fiat_ro":[702,265,232,105,695,647],"fiat_mo":[0,372,232,105,695,647],"CAT":[234,372,75,103,607,42],"PK":[311,372,133,102,517,606],"P1":[446,372,34,98,419,496],"C2":[482,372,31,97,876,559],"P3":[515,372,28,95,470,503],"R1":[545,372,35,95,597,534],"R3":[582,372,26,94,659,537],"G":[610,372,38,92,519,480],"R2":[650,372,33,92,631,529],"P2":[685,372,30,91,450,491],"C1":[717,372,32,91,838,564],"T1":[751,372,95,85,349,567],"TT":[848,372,97,65,734,597],"TXT":[0,479,524,62,38,688],"K":[526,479,25,55,329,482],"H2b":[553,479,29,39,237,421],"H2":[584,479,28,39,194,413],"W":[614,479,25,38,350,519],"H1b":[641,479,27,38,88,394],"H1":[670,479,26,37,39,393]},"i":0},{"nombre":"Vinilo Bar","src":"/vinilo-bar-navidad-fondo.jpg?v=1","atlas":"/vinilo-bar-navidad-atlas.webp?v=1","luces":[[639,122],[401,161],[410,166],[492,173],[420,176],[484,181],[472,183],[368,211],[357,214],[356,215],[357,216],[787,231],[274,237],[274,239],[866,240],[798,241],[812,246],[202,248],[492,248],[250,251],[217,253],[233,252],[530,252],[232,254],[234,254],[484,255],[538,254],[233,255],[421,258],[272,260],[544,260],[470,261],[430,264],[552,263],[461,264],[603,265],[641,265],[400,268],[386,268],[406,267],[588,268],[288,271],[578,270],[386,270],[646,271],[308,276],[508,275],[177,277],[326,278],[1062,279],[175,280],[325,279],[327,280],[371,281],[176,281],[326,281],[342,283],[658,282],[659,283],[357,286],[724,285],[509,287],[190,288],[671,288],[1056,292],[763,293],[498,297],[344,299],[294,303],[1045,304],[484,304],[320,310],[1007,311],[1025,311],[279,310],[472,311],[245,313],[261,314],[302,314],[182,315],[784,315],[179,316],[457,318],[876,316],[378,319],[875,318],[816,318],[993,320],[176,320],[182,319],[393,321],[436,320],[407,322],[440,322],[796,322],[424,324],[861,325],[860,327],[973,328],[917,330],[191,330],[956,331],[189,332],[934,333],[362,335],[363,336],[977,346],[994,352],[1009,358],[1021,364],[592,366],[600,367],[1039,369],[1100,367],[605,368],[1101,368],[1057,372],[1075,376],[1061,390],[460,391],[458,392],[460,393],[972,400],[937,400],[1032,401],[1000,404],[982,405],[969,412],[1104,416],[955,417],[944,421],[538,426],[539,428],[602,428],[536,429],[538,432],[1081,431],[576,432],[1080,432],[1081,433],[1058,438],[436,438],[1039,439],[996,440],[736,482],[739,484],[743,485],[748,495],[743,497],[737,499],[732,500],[726,517],[723,521],[726,524],[729,526],[744,532],[741,542],[723,549],[727,551],[719,554],[737,568],[737,576],[710,583],[707,585]],"pos":{"TR":[0,0,147,263,909,439],"cit":[149,0,191,110,140,530],"cit_ro":[342,0,191,110,140,530],"cit_ve":[535,0,191,110,140,530],"cit_q":[728,0,191,107,141,530],"fiat_q":[0,265,233,105,695,647],"fiat":[235,265,232,105,695,647],"fiat_ce":[469,265,232,105,695,647],"fiat_ro":[703,265,232,105,695,647],"fiat_mo":[0,372,232,105,695,647],"CAT":[234,372,75,103,607,42],"PK":[311,372,133,102,517,606],"C2":[446,372,31,98,876,559],"P1":[479,372,33,97,420,497],"P3":[514,372,30,95,470,503],"R3":[546,372,27,94,659,537],"R1":[575,372,37,93,596,536],"R2":[614,372,31,92,631,529],"P2":[647,372,32,91,451,491],"C1":[681,372,35,91,837,564],"G":[718,372,36,90,521,482],"T1":[756,372,95,85,349,567],"TT":[853,372,97,65,734,597],"TXT":[0,479,524,62,38,688],"K":[526,479,25,52,329,485],"H2b":[553,479,29,39,237,421],"H2":[584,479,28,39,194,413],"W":[614,479,25,38,350,519],"H1b":[641,479,27,38,88,394],"H1":[670,479,26,37,39,393]},"i":1}];
const W=1280,H=788,T=72,Q=2*Math.PI/T;
let cargadas=0;const esperan=[],NIMG=ESC.length*2+1;
const lista=()=>{if(++cargadas===NIMG)esperan.splice(0).forEach((f)=>f());};
const SEL=window.GALPON_SELLOS||{"src":"/navidad-sellos.webp?v=1","pos":{"G":[0,0,448,448],"B":[452,0,448,448],"T1":[0,452,673,131],"T2":[0,587,606,41],"N1":[610,587,216,46],"N2":[0,637,166,37]}},sel=new Image();sel.onload=()=>lista();sel.src=SEL.src;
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
const DOCE=64;
// Lo que se escribió para las 33+ va al cierre; del 33 al 57 van las escenas propias de cada local
ACTORES.forEach((a)=>{if(a.k[0][0]<33)return;const m=(L)=>L.forEach((x)=>{x[0]+=24;});m(a.k);for(const p of['mirar','salta','baila'])if(a[p])a[p]=a[p].map((x)=>x+24);if(a.brinda)a.brinda=a.brinda.map((b)=>[b[0]+24,b[1]+24,b[2],b[3]]);});
AUTOS[4][1]=33.4;AUTOS[5][1]+=24;
const MESAS=[ // [recortes que tapan, hombro A, color A, hombro B, color B, punto de choque, arranques]
 [[51,411],'#a5402f',[101,414],'#3d4d5a',[76,394],[3,18.5,50,DOCE+.1]],
 [[205,430],'#6fa09c',[250,440],'#8a7a3e',[229,416],[8.3,28,43,DOCE+.25]],
 [[374,589],'#5f98a6',[424,599],'#a8532f',[398,571],[24.2,37,DOCE+.15]],
 [[572,631],'#b58a34',[624,637],'#5a4d62',[600,611],[6.2,21,46.5,DOCE+.2]],
 [[753,612],'#7a5a40',[805,618],'#33383b',[779,594],[11,29.6,39,DOCE+.05]],
];
const RONDA=[4.6,19.4,35.2,DOCE],PAR=[7.4,30.2,41,DOCE+.1],CHARLA=[13.2,DOCE+.05];
const BURB=[[640,512,'¡Salud!',4.9,1.9],[76,378,'¡Chin chin!',3.3,1.8],[866,545,'¡Salud!',7.8,1.8],[229,400,'¡Brindemos!',8.6,1.9],[600,594,'¡Otra ronda!',6.6,1.7],
 [562,490,'¡Llegaron!',12.1,1.9],[1040,585,'¡Vamos, Firulais!',9,1.9],[1130,590,'¡Felices fiestas!',12.4,2],[461,515,'¡Marchen las birras!',21.9,1.9],[398,552,'¡Salud!',24.6,1.8],
 [470,482,'¡Qué viento!',16.6,1.8],[779,574,'¡Qué rico!',29.9,1.7]];
const FUEGOS=[[64.3,150,90,0],[64.9,470,75,1],[65.5,980,150,2],[66.0,300,80,3],[66.6,420,130,4],[67.1,880,170,0],[67.6,560,85,2],[68.1,200,100,4],[68.7,980,110,1],[69.2,420,95,3],[69.8,640,60,2]];
const COLF=['#ffd36e','#ff7d6b','#9fe0ff','#b9f28d','#f4a8ff'];
const envB=(t,t0)=>{const q=t-t0;return q<0||q>2.1?0:sm(0,.45,q)*(1-sm(1.55,2.1,q));};
const maxB=(t,L)=>Math.max(...L.map((x)=>envB(t,x)));

function crear(cv,st,E){
const cx=cv.getContext('2d'),img=E.img,atl=E.atl,POS=E.pos,LUCES=[];
E.luces.forEach((p)=>{if(!LUCES.some((q)=>Math.hypot(p[0]-q[0],p[1]-q[1])<7))LUCES.push(p);}); // una por lamparita
let copas=[],rt=0;const CUAL=E.i||0;
// cada local viste distinto a los que pasan
const GENTE=!CUAL?ACTORES:ACTORES.map((a,i)=>({...a,r:{...a.r,c:a.r.mozo?a.r.c:ACTORES[(i+4)%ACTORES.length].r.mozo?'#6a4d78':ACTORES[(i+4)%ACTORES.length].r.c,p:ACTORES[(i+3)%ACTORES.length].r.p,h:ACTORES[(i+6)%ACTORES.length].r.h,h2:ACTORES[(i+6)%ACTORES.length].r.h2}}));
const COCHES=!CUAL?AUTOS:AUTOS.map((a)=>[({fiat_ce:'fiat_ro',fiat_ro:'fiat_mo',fiat_mo:'fiat_ce'})[a[0]]||a[0],...a.slice(1)]);
function clima(t){
  const m=st.modo;if(m==='calma')return{v:0,l:0};if(m==='viento')return{v:1,l:0};if(m==='lluvia')return{v:.35,l:1};
  return{n:pulso(t,41.5,54.5,2),v:pulso(t,13,20.5,1.5)+.35*pulso(t,23.4,33,1.5),l:pulso(t,23.6,33,1.5)};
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
function gorro(x,y,f,s){cx.save();cx.lineJoin='round';cx.translate(x,y);cx.scale(f*s,s);cx.beginPath();cx.moveTo(-6.4,0);cx.quadraticCurveTo(-4,-11,2,-11);cx.quadraticCurveTo(-7,-13,-10,-3);cx.moveTo(-6.4,0);cx.quadraticCurveTo(-5,-12,-1,-12);cx.quadraticCurveTo(6,-9,6.4,0);cx.closePath();cx.fillStyle='#c22a2a';cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=1;cx.stroke();cx.beginPath();cx.roundRect(-7.2,-2,14.4,4,2);cx.fillStyle='#f7f1e4';cx.fill();cx.stroke();cx.beginPath();cx.arc(-10,-2.6,2.5,0,6.29);cx.fill();cx.stroke();cx.restore();}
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
  const b=(f,p)=>Math.sin(rt*Q*Math.round(f*1.5)+p);
  const R=maxB(t,RONDA),C=maxB(t,PAR),P=maxB(t,CHARLA),j=R>.9?Math.sin(t*30)*.6:0;
  cola.push([593,()=>cuerpo('P1',593,.012*b(19,0)+.05*P,.004*b(16,1),0,{arriba(){const g=b(44,0)*b(13,1);brazo(440,519,mix(452+g*3,459,P),mix(521-Math.max(0,g)*9,502,P),'#7d9f8c',-1,{corta:1,a:13,b:13,w:6,vaso:P>.02?'copa':null});}})],
    [584,()=>cuerpo('P2',584,.014*b(23,2),.005*b(14,0),0,{antes(){if(P>.02)brazo(457,515,mix(458,464,P),mix(515,500,P),'#a55b4a',1,{a:12,b:12,w:5.6,vaso:'copa'});}})],
    [597,()=>cuerpo('P3',597,-.012*b(17,1)-.04*P,.004*b(18,2),0,{antes(){if(P>.02)brazo(483,522,mix(480,470,P),mix(526,502,P),'#55522f',-1,{a:13,b:13,w:6,vaso:'copa'});}})]);
  // guitarrista: marca el ritmo
  cola.push([570,()=>cuerpo('G',567,.018*b(48,0),.006*b(96,0))]);
  // nene que salta
  const fin=t>DOCE&&t<DOCE+5.4,sk=fin?1:.35;cola.push([535,()=>{const h=Math.max(0,Math.sin(t*Q*(fin?56:32)))*(fin?11:3.5);sombraPie(341,533,11-h*.3);cuerpo('K',535,.03*b(28,0)*sk,0,-h);if(fin)bengala(357,508-h,t);}]);
  // ronda de tres en la puerta
  cola.push([626,()=>cuerpo('R1',626,.012*b(14,0)-.045*R,.004*b(20,0),0,{arriba(){brazo(615,554,mix(628,641,R),mix(560+b(22,0),551+j,R),'#93482f',mix(1,1,R),{a:15,b:14.5,w:7,vaso:!CUAL&&t>50.6&&t<56.6?null:'birra',ang:.18*R});}})],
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
function gato(t){const K=pulso(t,DOCE-.2,DOCE+5,.5)+pulso(t,14.4,17.4,.4),b=Math.sin(rt*Q*24);
  const k=.012*b+.02*K*Math.sin(t*4);cx.save();cx.transform(1,0,-k,1,k*136,0);
  if(K>.02)brazo(671,116,mix(674,694,K)+Math.sin(t*6)*2*K,mix(118,84,K),'#c0282a',1,{a:19,b:19,w:11,mano:6,piel:'#f8f4ec',vaso:K>.4?'copa':null,vx:3,ang:.15});
  spr('CAT');cx.restore();
  const q=(rt%8)/.7;if(q<1){cx.save();cx.globalAlpha=Math.sin(q*Math.PI);cx.strokeStyle='#fff';cx.lineWidth=1.6;cx.beginPath();const x=652,y=74;cx.moveTo(x-8,y);cx.lineTo(x+8,y);cx.moveTo(x,y-8);cx.lineTo(x,y+8);cx.stroke();cx.restore();}}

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
function luces(l,noche,abajo){const t=rt;
  for(let i=0;i<LUCES.length;i++){const [x,y]=LUCES[i];if((y>430)!==!!abajo)continue;const ph=rnd(i)*6.28,sp=Q*Math.round(13+rnd(i+99)*28);let b=.45+.55*(.5+.5*Math.sin(t*sp+ph));const ola=.5+.5*Math.sin(t*25*Q-x*.02);b=b*.75+ola*.35;if(rnd(Math.floor(t*3)+i*7)>.97)b*=.25;b*=1+.5*Math.max(l,noche);const s=14+10*b;cx.globalAlpha=Math.min(1,.25+.6*b);cx.drawImage(glow,x-s/2,y-s/2,s,s);}
}
function frame(real){
  rt=real;const t=CUAL?(real<24?real+33:real<57?real-24:real):real; // el Bar cuenta su propia escena primero
  const c=clima(t),{v,l}=c;cx.globalAlpha=1;cx.drawImage(img,0,0);
  for(const k of copas){const amp=.004+.022*v,a=Math.sin(rt*24*Q+k.x)*amp+Math.sin(rt*42*Q+k.y)*amp*.35+v*.012;cx.save();cx.translate(k.px,k.py);cx.rotate(a);cx.translate(-k.px,-k.py);cx.drawImage(k.c,k.x,k.y);cx.restore();}
  {const x0=548,y0=143,w=170,h=92,amp=.5+2.6*v;for(let x=0;x<w;x+=2){const dy=Math.sin(x*.07-rt*46*Q)*amp*Math.sin(Math.PI*x/w);cx.drawImage(img,x0+x,y0,2,h,x0+x,y0+dy,2,h);}}
  gato(t);
  cx.save();cx.beginPath();cx.rect(25.5,25.5,1229,737);cx.clip();
  const noche=pulso(t,DOCE-1.2,70.9,1.2);
  cx.save();cx.globalCompositeOperation='lighter';luces(l,noche,1);cx.globalAlpha=.5+.25*Math.sin(rt*30*Q);cx.drawImage(glow,743-34,458-34,68,68);cx.restore();
  // escena ordenada por profundidad
  const cola=[];gente(t,c,cola);
  for(const a of GENTE){const s=actor(a,t,c);if(s)cola.push([s.y<540?540:s.y,()=>dibActor(s,t,c)]);}
  for(const a of COCHES)cola.push([760+a[1]*.01,()=>auto(a,t,c)]);
  cola.push([765,()=>bici(t)]);
  extras(t,c,cola);
  cola.sort((p,q)=>p[0]-q[0]);for(const q of cola)q[1]();
  spr('TXT');
  if(l>0){cx.fillStyle=`rgba(18,28,48,${.34*l})`;cx.fillRect(0,0,W,H);}
  if(st.modo!=='calma'&&st.modo!=='viento'){const tl=st.modo==='lluvia'?(t%12):t-28.6,f=Math.max(0,1-Math.abs(tl)/.07)+Math.max(0,1-Math.abs(tl-.28)/.06)*.7;if(f>0&&l>.5){cx.fillStyle=`rgba(235,240,255,${.36*f})`;cx.fillRect(0,0,W,H);}}
  // las doce: baja un poco la luz para que se luzcan los fuegos
  if(noche>0){cx.fillStyle=`rgba(14,18,44,${.3*noche})`;cx.fillRect(0,0,W,H);fuegos(t);}
  cx.save();cx.globalCompositeOperation='lighter';
  luces(l,noche,0);cx.restore();
  PARAG.forEach(([x,y],k)=>paraguas(x,y,sm(.15+k*.06,.45+k*.06,l),k));
  if(l>0){cx.save();cx.strokeStyle=`rgba(205,220,240,${.45*l})`;cx.lineWidth=1.2;cx.beginPath();for(let i=0;i<520;i++){const sp=620+rnd(i)*260,x=(rnd(i+1)*(W+200)+t*130*1.35)%(W+200)-100,y=(rnd(i+2)*H+t*sp)%(H+60)-30;cx.moveTo(x,y);cx.lineTo(x-6-6*v,y+18);}cx.stroke();
    cx.strokeStyle=`rgba(220,230,245,${.5*l})`;cx.lineWidth=1;for(let i=0;i<70;i++){const per=.6+rnd(i+300)*.5,k=Math.floor(t/per),q=t/per-k,x=40+rnd(i*13+k)*1200,y=520+rnd(i*17+k*3)*230;cx.globalAlpha=(1-q)*l;cx.beginPath();cx.ellipse(x,y,2+9*q,1+3*q,0,0,6.28);cx.stroke();}cx.restore();}
  if(v>0){cx.save();for(let i=0;i<46;i++){const sp=180+rnd(i)*220,x=(rnd(i+5)*(W+300)+t*sp)%(W+300)-150,y=rnd(i+7)*H*.8+60+Math.sin(t*3+i)*18;cx.save();cx.globalAlpha=v*.95;cx.translate(x,y);cx.rotate(t*4+i);cx.fillStyle=i%3?'#6d8a3a':'#a8853a';cx.beginPath();cx.ellipse(0,0,6,2.6,0,0,6.28);cx.fill();cx.restore();}
    cx.strokeStyle='rgba(240,240,230,.35)';cx.lineWidth=1.4;cx.globalAlpha=v;for(let i=0;i<14;i++){const x=(rnd(i+40)*(W+400)+t*520)%(W+400)-200,y=80+rnd(i+41)*600;cx.beginPath();cx.moveTo(x,y);cx.bezierCurveTo(x+40,y-8,x+80,y+8,x+130,y);cx.stroke();}cx.restore();}
  // papelitos
  if(t>DOCE&&t<71.2){cx.save();for(let i=0;i<120;i++){const q=t-DOCE-rnd(i)*2.4,d=3.6+rnd(i+9);if(q<0||q>d)continue;const x=200+rnd(i+50)*780+Math.sin(q*3+i)*16,y=300+rnd(i+80)*120+q*62;cx.save();cx.globalAlpha=1-sm(d-.6,d,q);cx.translate(x,y);cx.rotate(q*5+i);cx.scale(1,Math.cos(q*7+i));cx.fillStyle=['#d8362f','#f4ecd8','#e0b23c','#3f8a57','#5b9dc0'][i%5];cx.fillRect(-3,-2,6,4);cx.restore();}cx.restore();}
  aire(t,c);
  // choques, corazones, música y charlas
  MESAS.forEach(([,,,,p,tt])=>tt.forEach((x)=>chispa(p[0],p[1]-5,1-(t-x-.45)/.6)));RONDA.forEach((x)=>chispa(646,543,1-(t-x-.45)/.6));PAR.forEach((x)=>chispa(872,570,1-(t-x-.45)/.6));CHARLA.forEach((x)=>chispa(464,494,1-(t-x-.45)/.6));chispa(549,522,1-(t-DOCE-.3)/.6);
  for(let i=0;i<5;i++){const q=(t-12.3-i*.28)/1.5;if(q>0&&q<1)corazon(561+Math.sin(q*6+i*2)*9+(i-2)*5,505-q*42,1+.3*(i%2),Math.sin(q*Math.PI));}
  for(let i=0;i<8;i++){const per=4,q=((rt+i*per/8)%per)/per,s=i%2?[530,482]:[640,455];nota(s[0]+Math.sin(q*9+i)*10+q*18,s[1]-q*66,Math.sin(Math.PI*q)*.95,i);}
  for(const [x,y,s,t0,d] of BURB){const q=t-t0;if(q>0&&q<d)burbuja(x,y,s,Math.min(1,q/.22,(d-q)/.3));}
  if(c.l>.4){const s=actor(GENTE[7],t,c);if(s&&t<28.6)burbuja(s.x-10,s.y-134,'¡Corré que llueve!',Math.min(1,(t-26)/.25,(28.6-t)/.3));}
  ['3','2','1'].forEach((n,i)=>{const q=t-(DOCE-3+i);if(q>0&&q<1)gatoDice(`¡${n}!`,Math.min(1,q/.12,(1-q)/.25),1.9);});
  {const q=t-DOCE-.1;if(q>0&&q<5){gatoDice('¡Feliz Navidad!',Math.min(1,q/.2,(5-q)/.5),1.75+.04*Math.sin(t*7));}}
  {const q=t-14.6;if(q>0&&q<2.6)gatoDice('¡Miau, felices fiestas!',Math.min(1,q/.25,(2.6-q)/.3),1.15);}
  {const [x]=DESC(COCHES[5],t);if(t>65.6&&t<69)burbuja(x-34,780+(x-810)*.205-72,'¡Jo, jo, jo!',Math.min(1,(t-65.6)/.2,(69-t)/.3));}
  cx.restore();
  if(st.etiqueta){const lbl=c.n>.4?'¡Nieve!':l>.5?'Lluvia':v>.5?'Viento':'Despejado';cx.save();cx.font='600 14px system-ui';const w=cx.measureText(lbl).width+40;cx.fillStyle='rgba(20,24,22,.62)';cx.beginPath();cx.roundRect(40,40,w,28,14);cx.fill();cx.fillStyle='#f4ecd8';cx.textBaseline='middle';cx.fillText(lbl,64,54.5);cx.beginPath();cx.arc(52,54,5,0,6.28);cx.fillStyle=l>.5?'#8fb7ff':v>.5?'#cfe0a0':'#ffd36e';cx.fill();cx.restore();}
}
function copa(x,y,w,h,px,py){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.drawImage(img,x,y,w,h,0,0,w,h);g.globalCompositeOperation='destination-in';const r=g.createRadialGradient(w/2,h/2,Math.min(w,h)*.28,w/2,h/2,Math.max(w,h)*.55);r.addColorStop(0,'#000');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,w,h);return{c,x,y,px,py};}
// ---------- Personajes de la temporada ----------
const forma=(c,f,w=1.1)=>{cx.beginPath();f();cx.closePath();cx.fillStyle=c;cx.fill();cx.strokeStyle=TINTA;cx.lineWidth=w;cx.stroke();};
const elip=(c,x,y,a,b,g=0,w=1.1)=>{cx.beginPath();cx.ellipse(x,y,a,b,g,0,6.29);cx.fillStyle=c;cx.fill();if(w){cx.strokeStyle=TINTA;cx.lineWidth=w;cx.stroke();}};
const GORRAS=['#b8322d','#3c6f4a','#3f6a8a','#b98a34','#7d4a72'];
// gnomo: gorro hasta los ojos, narizota y barba. o:{fase,anda,s,t,k,arriba (manos en alto),saluda,mano:[x,y]}
function gnomo(x,y,f,o){
  const s=o.s||1,k=o.k||0,h=o.anda?-Math.abs(Math.sin(o.fase*6.283))*2.4:0,bal=o.anda?Math.sin(o.fase*6.283)*.07:Math.sin(o.t*2.4+k)*.025;
  if(!o.sinSombra)sombraPie(x,y,10*s);cx.save();cx.translate(x,y);cx.scale(f*s,s);
  for(const l of[-1,1]){const d=o.anda?Math.sin(o.fase*6.283+(l>0?0:Math.PI))*4:0;elip('#3a2820',l*4+d+1.5,-1.8-Math.max(0,o.anda?Math.cos(o.fase*6.283+(l>0?0:Math.PI)):0)*3,4.6,2.8);}
  cx.translate(0,h);cx.rotate(bal);
  const M=o.arriba?[[-10,-33],[10,-33]]:o.saluda?[[-9.5,-9],[12,-26+Math.sin(o.t*13)*3]]:o.empuja?[[12,-17],[13,-13]]:[[-9.5,-9],[9.5,-9]];
  tramo([-6,-17,M[0][0],M[0][1]],4,['#7d3b33','#4a5c3a','#39506a','#7a5a30','#54405f'][k%5]);
  forma(['#8f463b','#57704a','#456080','#94703c','#67507a'][k%5],()=>{cx.moveTo(-7,-20);cx.quadraticCurveTo(-11,-8,-9,-3);cx.lineTo(9,-3);cx.quadraticCurveTo(11,-8,7,-20);});
  cx.fillStyle='#2b211c';cx.fillRect(-9.4,-8,18.8,2.4);cx.fillStyle='#e0b23c';cx.fillRect(1,-8.6,3.6,3.6);
  forma(k%3===1?'#d8b98c':'#f3ecdf',()=>{cx.moveTo(-7,-21);cx.quadraticCurveTo(-7,-9,2.5,-5);cx.quadraticCurveTo(9.5,-10,8.4,-21);});
  cx.strokeStyle='rgba(60,45,35,.35)';cx.lineWidth=.8;cx.beginPath();cx.moveTo(-1,-17);cx.lineTo(1,-9);cx.moveTo(4,-17);cx.lineTo(3.4,-9);cx.stroke();
  tramo([6,-17,M[1][0],M[1][1]],4,['#7d3b33','#4a5c3a','#39506a','#7a5a30','#54405f'][k%5]);
  for(const m of M)elip(PIEL,m[0],m[1],2.4,2.4,0,.9);
  const v=Math.sin((o.t||0)*3+k)*2+(o.anda?-4:0);
  forma(GORRAS[k%5],()=>{cx.moveTo(-9.5,-20);cx.quadraticCurveTo(-7,-36,-3+v,-47);cx.quadraticCurveTo(1+v,-51,3+v*.8,-45);cx.quadraticCurveTo(7,-33,10.5,-20);cx.quadraticCurveTo(0,-15.6,-9.5,-20);});
  cx.strokeStyle='rgba(20,10,8,.35)';cx.beginPath();cx.moveTo(-3,-33);cx.quadraticCurveTo(1,-31,5,-34);cx.moveTo(-5,-26);cx.quadraticCurveTo(0,-24,4,-26);cx.stroke();
  elip('#e2a07c',3.2,-18.4,3.4,3);cx.restore();
}
function reno(x,y,f,o){ // o:{fase,anda,t,vuela,agacha}
  if(!o.vuela)sombraPie(x,y,22);cx.save();cx.translate(x,y);cx.scale(f*(o.s||1),o.s||1);const c='#8d5f3c',b=o.anda?-Math.abs(Math.sin(o.fase*6.283))*1.6:0;
  const P=(px,q,osc)=>{const a=o.vuela?Math.sin(o.t*8+q*6.283)*9:o.anda?Math.sin((o.fase+q)*6.283)*8:0,l=o.vuela?5:o.anda?Math.max(0,Math.cos((o.fase+q)*6.283))*5:0;tramo([px,-30+b,px+a*.3-(o.vuela?3:0),-15,px+a-(o.vuela?6:0),-2-l],4,osc?'#6e482c':c);elip('#2f211a',px+a+.8-(o.vuela?6:0),-1.2-l,2.8,1.9,0,.8);};
  P(-14,.5,1);P(13,.02,1);
  elip(c,0,-37+b,20,10,-.05,1.3);elip('#c8a27a',4,-33+b,11,4.6,0,0);elip('#efe2cc',-20,-41+b,4,3,-.6,1);
  P(-11,0);P(16,.52);
  const g=o.agacha||0,nx=mix(28,32,g),ny=mix(-62,-26,g)+b;tramo([15,-41+b,nx-3,ny+4],9,c);
  tramo([13,-43+b,mix(20,23,g),mix(-49,-37,g)+b],10.4,'#b8322d');
  const ast=(d,co)=>{tramo([nx-3+d,ny-6,nx-7+d,ny-17,nx-3+d,ny-24],2,co);tramo([nx-6+d,ny-15,nx-13+d,ny-19],1.8,co);tramo([nx-6+d,ny-18,nx+1+d,ny-21],1.6,co);};ast(4,'#a78a5e');ast(-1,'#c9ab7a');
  elip(c,nx-9,ny-2,5.4,2.6,-.4);elip(c,nx,ny,8.6,6.6,.12,1.2);elip('#c8a27a',nx+7,ny+2.4,5.6,4.2,.15);
  cx.fillStyle=TINTA;cx.beginPath();cx.arc(nx+1.4,ny-1.6,1.2,0,6.29);cx.fill();elip('#d8302a',nx+12,ny+.6,3.1,2.8,0,1);
  cx.save();cx.globalCompositeOperation='lighter';cx.globalAlpha=.55+.25*Math.sin((o.t||0)*6);const q=cx.createRadialGradient(nx+12,ny,0,nx+12,ny,17);q.addColorStop(0,'rgba(255,70,50,.8)');q.addColorStop(1,'rgba(255,40,30,0)');cx.fillStyle=q;cx.fillRect(nx-5,ny-17,34,34);cx.restore();
  cx.restore();return[x+f*nx*(o.s||1),y+ny*(o.s||1)];
}
function trineo(x,y,t,s=1){ // vuela hacia la derecha con dos renos
  cx.save();cx.translate(x,y);cx.scale(s,s);cx.rotate(-.05+Math.sin(t*1.6)*.03);
  cx.save();cx.globalCompositeOperation='lighter';for(let i=0;i<46;i++){const q=rnd(i+4),d=((q*300+t*170)%300);cx.globalAlpha=(1-d/300)*(.4+.6*Math.abs(Math.sin(t*9+i)));cx.fillStyle=i%3?'#ffe49a':'#fff';cx.beginPath();cx.arc(-52-d,4+Math.sin(d*.03+i)*12+rnd(i+9)*12,1.2+rnd(i)*1.7,0,6.29);cx.fill();}cx.restore();
  cx.strokeStyle='#6a3a22';cx.lineWidth=2;cx.beginPath();cx.moveTo(38,-8);cx.quadraticCurveTo(110,-2,214,-22);cx.stroke();
  reno(108,24+Math.sin(t*4)*2,1,{t,vuela:1,s:.92});reno(178,20+Math.sin(t*4+1)*2,1,{t:t+.3,vuela:1,s:.92});
  // bolsa, Papá Noel y trineo
  elip('#a8763e',-24,-24,19,18,0,1.3);regalo(-34,-36,12,11,'#3c6f4a','#f4e2a4');regalo(-17,-39,11,10,'#3f6a8a','#f4e2a4');
  tramo([6,-8,7,-27],17,'#b8322d');elip(PIEL,9,-42,6.4,6.6);elip('#fbf6ea',11,-36.4,7.4,6.4);cx.fillStyle=TINTA;cx.beginPath();cx.arc(12,-43,1,0,6.29);cx.fill();gorro(8.6,-46,1,.98);brazo(9,-28,30+Math.sin(t*5)*2,-14,'#b8322d',1,{a:13,b:12,w:6.6,mano:3.2,piel:'#f7f1e4'});
  forma('#97251f',()=>{cx.moveTo(-46,-28);cx.quadraticCurveTo(-44,2,-26,6);cx.lineTo(26,6);cx.quadraticCurveTo(42,2,42,-15);cx.quadraticCurveTo(36,-8,24,-12);cx.quadraticCurveTo(-14,-15,-34,-30);},1.5);
  cx.strokeStyle='#e0b23c';cx.lineWidth=2;cx.beginPath();cx.moveTo(-38,-18);cx.quadraticCurveTo(-32,-1,-18,0);cx.lineTo(24,0);cx.stroke();cx.strokeStyle='#e0b23c';cx.lineWidth=2.6;cx.beginPath();cx.moveTo(-42,16);cx.lineTo(36,16);cx.quadraticCurveTo(52,14,48,2);cx.moveTo(-22,6);cx.lineTo(-22,16);cx.moveTo(20,6);cx.lineTo(20,16);cx.stroke();
  cx.restore();
}
function camello(x,y,t,k,fase){ // rey mago; camina hacia la izquierda
  const c=['#c79a5e','#b98a52','#d2aa72'][k],man=['#7b2f3f','#2f5a6e','#5c3f77'][k],piel=['#e3ab86','#c98d66','#6f4630'][k];
  cx.save();cx.translate(x,y);cx.fillStyle='rgba(16,20,24,.3)';cx.beginPath();cx.ellipse(8,2,46,8,.18,0,6.29);cx.fill();cx.scale(-1,1);const b=-Math.abs(Math.sin(fase*6.283))*2;
  const P=(px,q,o)=>{const a=Math.sin((fase+q)*6.283)*9,l=Math.max(0,Math.cos((fase+q)*6.283))*5;tramo([px,-44+b,px+a*.3+1.5,-24,px+a,-3-l],5.4,o?'#94703f':c);elip('#6d5230',px+a+1.5,-1.8-l,4.4,2.4,0,1);};
  P(-17,.5,1);P(17,.03,1);tramo([-26,-54+b,-32,-42+b,-31+Math.sin(t*4)*2,-32+b],2.4,c);
  forma(c,()=>{cx.moveTo(-27,-52+b);cx.quadraticCurveTo(-24,-64+b,-9,-65+b);cx.quadraticCurveTo(0,-80+b,10,-65+b);cx.quadraticCurveTo(26,-64+b,28,-52+b);cx.quadraticCurveTo(22,-38+b,0,-38+b);cx.quadraticCurveTo(-24,-38+b,-27,-52+b);},1.4);
  P(-13,0);P(21,.53);
  const hb=b+Math.sin(fase*12.566)*1.6;tramo([24,-54+b,37,-52+hb,42,-76+hb],8.4,c);elip(c,46,-83+hb,10,5.8,.12,1.3);elip('#e2c69a',53,-80.6+hb,4.6,3.8,.1);elip(c,39,-89+hb,2.6,4,-.4);cx.fillStyle=TINTA;cx.beginPath();cx.arc(46.5,-85+hb,1.2,0,6.29);cx.fill();cx.strokeStyle='#a8322d';cx.lineWidth=1.8;cx.beginPath();cx.moveTo(49,-88+hb);cx.lineTo(50.4,-78+hb);cx.moveTo(49.6,-83+hb);cx.quadraticCurveTo(34,-62+hb,14,-78+b);cx.stroke();
  // manta y rey
  forma(man,()=>{cx.moveTo(-15,-70+b);cx.lineTo(16,-70+b);cx.lineTo(19,-46+b);cx.lineTo(-17,-46+b);},1.3);cx.strokeStyle='#e0b23c';cx.lineWidth=2.2;cx.beginPath();cx.moveTo(-15.6,-50+b);cx.lineTo(17.6,-50+b);cx.stroke();
  const cap=['#a8322d','#3f7a55','#c79a34'][k];forma(cap,()=>{cx.moveTo(-7,-103+b);cx.quadraticCurveTo(-20,-84+b,-21,-58+b+Math.sin(t*3+k)*2);cx.lineTo(9,-66+b);cx.lineTo(9,-101+b);},1.3);
  tramo([2,-99+b,4,-73+b],13,['#d9c49a','#8f4a5c','#456080'][k]);brazo(5,-96+b,19,-84+b,['#d9c49a','#8f4a5c','#456080'][k],1,{a:12,b:11,w:6,piel});
  const co=['#e0b23c','#6fb3a0','#b86a8a'][k];cx.fillStyle=co;cx.fillRect(15,-95+b,9,9);cx.strokeStyle=TINTA;cx.lineWidth=1.1;cx.strokeRect(15,-95+b,9,9);
  elip(piel,3.4,-109+b,6.6,7.4);if(k<2)forma(k?'#6a4128':'#efe9dc',()=>{cx.moveTo(-3,-108+b);cx.quadraticCurveTo(-1,-97+b,6,-97+b);cx.quadraticCurveTo(10.6,-101+b,9.6,-106+b);cx.quadraticCurveTo(4,-104+b,-3,-108+b);});cx.fillStyle=TINTA;for(const d of[4.4,7.8]){cx.beginPath();cx.arc(d,-110+b,.95,0,6.29);cx.fill();}
  forma(['#efe9dc','#6a4128','#efe6d0'][k],()=>{cx.moveTo(9,-112+b);cx.quadraticCurveTo(4,-119+b,-3,-114+b);cx.lineTo(-5,-106+b);cx.lineTo(-2.6,-110+b);});
  forma('#e8b93c',()=>{cx.moveTo(-3.6,-113+b);cx.lineTo(-5,-123+b);cx.lineTo(-1,-118.6+b);cx.lineTo(3,-125+b);cx.lineTo(6.6,-118.6+b);cx.lineTo(11,-123+b);cx.lineTo(10,-113+b);});
  cx.restore();
}
function muneco(x,y,t){ // muñeco de nieve en patineta, hacia la izquierda
  const a=Math.sin(t*5)*.09;cx.save();cx.translate(x,y);cx.fillStyle='rgba(16,20,24,.3)';cx.beginPath();cx.ellipse(8,2,34,7,.18,0,6.29);cx.fill();cx.rotate(.16);
  tramo([-27,-9,-20,-6,20,-6,27,-9],3.4,'#c79a34');for(const d of[-15,15]){elip('#2b2522',d,-1.6,3.8,3.8);elip('#e8dfcc',d,-1.6,1.3,1.3,0,0);}
  cx.rotate(a);const N='#f4f3ee';elip(N,0,-24,19,17,0,1.4);elip(N,-1,-49,14,13,0,1.4);
  brazo(10,-52,32,-66+Math.sin(t*9)*4,'#6a4a30',-1,{a:13,b:13,w:2.6,mano:2.2,piel:'#6a4a30'});brazo(-12,-52,-33,-58-Math.sin(t*9)*4,'#6a4a30',1,{a:13,b:13,w:2.6,mano:2.2,piel:'#6a4a30'});
  elip(N,-2,-70,11,10.4,0,1.4);cx.fillStyle='rgba(70,95,125,.16)';cx.beginPath();cx.ellipse(8,-24,9,15,0,0,6.29);cx.ellipse(6,-49,6.6,11,0,0,6.29);cx.fill();
  cx.fillStyle=TINTA;for(const [px,py] of[[-7,-72],[-.4,-72],[-4,-52],[-4,-45],[-5,-28]]){cx.beginPath();cx.arc(px,py,1.6,0,6.29);cx.fill();}
  forma('#dd7a2c',()=>{cx.moveTo(-4,-70);cx.lineTo(-17,-67);cx.lineTo(-4,-66.6);});cx.strokeStyle=TINTA;cx.lineWidth=1.1;cx.beginPath();cx.arc(-4,-66.4,4.4,.3,2.2);cx.stroke();
  tramo([-12,-61,-2,-58,9,-61],5,'#b8322d');tramo([8,-60,24,-57+Math.sin(t*12)*4,34,-60+Math.sin(t*12+1)*5],4.4,'#b8322d');
  cx.save();cx.translate(-2,-79);cx.rotate(.08);forma('#2d2a2c',()=>{cx.rect(-14,-2.6,28,4);});forma('#2d2a2c',()=>{cx.rect(-8.6,-18,17.2,16);});cx.fillStyle='#b8322d';cx.fillRect(-8.6,-6.6,17.2,3.6);cx.restore();cx.restore();
}
function galletita(x,y,f,fase,t){
  const b=-Math.abs(Math.sin(fase*6.283))*5;sombraPie(x,y,8);cx.save();cx.translate(x,y+b);cx.scale(f,1);cx.rotate(.12);const c='#b5753c',S=Math.sin(fase*6.283);
  tramo([-3,-15,-4-S*7,-3],7,c);tramo([3,-15,4+S*7,-3],7,c);tramo([0,-27,-11,-31+S*5],6.4,c);tramo([0,-27,11,-31-S*5],6.4,c);elip(c,0,-21,8,9.6);elip(c,1,-38,9.4,9);
  cx.strokeStyle='#fbf3e2';cx.lineWidth=1.3;cx.beginPath();cx.arc(3,-36,4.4,.3,2.6);cx.moveTo(-12,-28+S*5);cx.lineTo(-10,-34+S*5);cx.moveTo(12,-28-S*5);cx.lineTo(10,-34-S*5);cx.stroke();cx.fillStyle='#fbf3e2';for(const d of[-.4,5.6]){cx.beginPath();cx.arc(d,-39.6,1.5,0,6.29);cx.fill();}for(const [d,q] of[[-24,'#c22a2a'],[-18,'#3c8a55']]){cx.beginPath();cx.arc(1,d,1.7,0,6.29);cx.fillStyle=q;cx.fill();}cx.restore();
}
const ruta=(k,t,vel)=>actor({k,r:{},corre:vel},t);
const PARA=[[36.6,300,612],[38,515,606],[39.5,842,628]]; // regalos en paracaídas
function extras(t,c,cola){
  const alf=(s,fn)=>{cx.save();cx.globalAlpha=s.alfa;fn();cx.restore();};
  // en los dos locales: gnomos que espían detrás de los autos estacionados
  for(const [a,b,x,y,z,f,k] of[[5.6,8.6,246,544,644,1,1],[18.6,22,812,663,751,-1,0],[28.6,31.6,812,663,751,-1,3]]){const q=pulso(t,a,b,.45);if(q>0)cola.push([z,()=>gnomo(x,y+34*(1-q),f,{t,k,saluda:1,sinSombra:1})]);}
  if(t>59.4&&t<71.4)[[59.6,452,625,0],[60,476,628,1],[60.4,500,631,2]].forEach(([t0,gx,gy,k])=>{ // salen a festejar las doce
    const s=ruta([[t0,645,532],[t0+1,640,553],[t0+1.9,602,568],[t0+4,gx,gy],[69,gx,gy],[70,602,568],[70.8,640,553],[71.3,645,532]],t);if(s)cola.push([s.y,()=>alf(s,()=>gnomo(s.x,s.y-(t>DOCE&&t<69?Math.abs(Math.sin(t*7+k*2))*9:0),s.dx>=0?1:-1,{t,k,fase:s.fase*2,anda:s.anda,arriba:t>DOCE&&t<69}))]);});
  if(!CUAL){
    // Galpón: tres gnomos se llevan un regalo del arbolito
    const K=[[35.4,716,606],[36.6,716,616],[39.2,800,619],[41,872,626],[42.7,936,650],[45.6,1062,682],[50.4,1272,734]];
    [0,1,2].forEach((i)=>{const s=ruta(K.map((p)=>[p[0]+i*.62,p[1],p[2]]),t);if(s)cola.push([s.y,()=>{gnomo(s.x,s.y,1,{t,k:i,fase:s.fase*2.2,anda:s.anda,arriba:1});if(i===1)regalo(s.x,s.y-43,58,24,'#b32a2a','#f4e2a4');}]);});
    // regalos que tira el trineo
    PARA.forEach(([t0,x,y],i)=>{const q=(t-t0)/7;if(q<0||t>54)return;const u=Math.min(1,q),py=mix(120,y,u),px=x+Math.sin(t*1.8+i)*16*(1-u),al=1-sm(53,54,t);cola.push([u<1?800:y,()=>{cx.save();cx.globalAlpha=al*sm(0,.05,q);if(u<1){cx.strokeStyle='#4a3a30';cx.lineWidth=.9;cx.beginPath();for(const d of[-18,-6,6,18]){cx.moveTo(px+d,py-46);cx.lineTo(px,py-18);}cx.stroke();cx.save();cx.translate(px,py-46);for(let j=0;j<4;j++){forma(j%2?'#f4ecd8':['#b8322d','#3c6f4a','#3f6a8a'][i],()=>{cx.moveTo(-20+j*10,0);cx.quadraticCurveTo(-13+j*9,-20,0,-21);cx.quadraticCurveTo(-4+j*9,-18,-10+j*10,0);cx.quadraticCurveTo(-15+j*10,-3,-20+j*10,0);});}cx.restore();}else sombraPie(px,y,10);regalo(px,py,20,17,['#3c6f4a','#b8322d','#b98a34'][i],'#f4e2a4');cx.restore();}]);});
    // Reyes Magos por la calle
    [0,1,2].forEach((k)=>{const x=900-(t-43.6)*92+k*118;if(t>43.4&&x>-80&&x<1000)cola.push([770+k*.1,()=>camello(x,792+(x-810)*.205,t,k,(900-x)/62+k*.3)]);});
    // gnomo pescador en el toldo
    const g=pulso(t,46.6,56.6,.6);if(g>0)cola.push([900,()=>{const bx=512,by=396,h=t<48?0:t<50.6?sm(48,50.4,t):1-sm(50.8,52.8,t),hy=mix(388,549,h),hx=626,trae=t>50.6;
      cx.save();cx.globalAlpha=g;gnomo(bx,by,1,{t,k:3,sinSombra:1,empuja:t<53,saluda:0,arriba:t>55});if(t<53.2){tramo([bx+11,by-15,hx,by-34],2,'#7a5430');cx.strokeStyle='#efe6d0';cx.lineWidth=1;cx.beginPath();cx.moveTo(hx,by-34);cx.lineTo(hx,hy);cx.stroke();cx.strokeStyle='#555';cx.lineWidth=1.5;cx.beginPath();cx.arc(hx-2.4,hy+1,2.6,0,3.6);cx.stroke();if(trae)vaso(hx-2,hy+11,'birra',Math.sin(t*6)*.12);}else if(t<55)vaso(bx+9,by-15,'birra',-.9);cx.restore();}]);
  }else{
    // Bar: la conga de los gnomos
    const K=[[34,645,532],[35,640,553],[36.2,602,570],[38.6,512,606],[40.2,456,618],[41.2,470,628],[43.4,545,606],[45,602,574],[46,640,553],[46.6,645,532]];
    for(let i=0;i<5;i++){const s=ruta(K.map((p)=>[p[0]+i*.52,p[1],p[2]]),t);if(s)cola.push([s.y,()=>alf(s,()=>gnomo(s.x,s.y-Math.abs(Math.sin(t*6.6+i*.8))*3.5,s.dx>=0?1:-1,{t,k:i,fase:s.fase*2.2,anda:1,empuja:i>0,arriba:!i}))]);}
    // un reno que viene a ver
    {const s=ruta([[34.6,1282,734],[39.2,1060,680],[41.6,944,650],[46.4,944,650],[52.8,1284,736]],t);if(s){const f=s.anda?(s.dx>=0?1:-1):-1;cola.push([s.y,()=>reno(s.x,s.y,f,{t,fase:s.fase*.62,anda:s.anda,agacha:s.anda?0:pulso(t,42.2,45.6,.6)})]);}}
    // muñeco de nieve en patineta
    if(t>43.6){const x=930-(t-43.6)*165;if(x>-70)cola.push([768,()=>muneco(x,790+(x-810)*.205,t)]);}
    // la galletita que se escapa
    {const D=[[0,645,532],[.5,652,553],[1.1,692,592],[1.6,716,622],[2.8,820,622],[3.9,936,652],[5.1,1062,684],[7,1276,736]];
      const s=ruta(D.map((p)=>[p[0]+47.6,p[1],p[2]]),t,1);if(s)cola.push([s.y,()=>alf(s,()=>galletita(s.x,s.y,1,s.fase*2,t))]);
      [0,1].forEach((i)=>{const g=ruta(D.map((p)=>[p[0]*1.08+48.5+i*.45,p[1],p[2]]),t,1);if(g)cola.push([g.y,()=>alf(g,()=>gnomo(g.x,g.y,1,{t,k:i*3,fase:g.fase*3,anda:1,arriba:1}))]);});}
    // duende en la cornisa que tira nieve con una pala... y saluda
    const g=pulso(t,49,55.6,.5);if(g>0)cola.push([900,()=>{cx.save();cx.globalAlpha=g;gnomo(600,372,1,{t,k:4,sinSombra:1,saluda:1});cx.restore();}]);
  }
}
function aire(t,c){
  // nieve en pleno verano
  if(c.n>0){cx.save();cx.fillStyle=`rgba(214,228,244,${.1*c.n})`;cx.fillRect(0,0,W,H);cx.fillStyle='#fff';for(let i=0;i<260;i++){const v=38+rnd(i)*46,x=(rnd(i+3)*(W+80)+Math.sin(t*1.1+i)*22+t*12)%(W+80)-40,y=(rnd(i+8)*H+t*v)%(H+20)-10;cx.globalAlpha=c.n*(.55+.4*rnd(i+5));cx.beginPath();cx.arc(x,y,1+rnd(i+6)*2,0,6.29);cx.fill();}cx.restore();}
  const B=(x,y,s,a,d,g)=>{const q=t-a;if(q>0&&q<d)burbuja(x,y,s,Math.min(1,q/.22,(d-q)/.3),g||1);};
  B(246,494,'¡Psst!',6.2,1.8);B(812,612,'¡Buenas!',19.2,1.9);B(812,612,'¡Je, je!',29.2,1.8);B(476,570,'¡Llegamos justo!',62,1.6);
  if(!CUAL){
    if(t>35&&t<43.6){const x=-300+(t-35)*225;trineo(x,118-Math.sin((t-35)/8.6*Math.PI)*36,t);}
    B(800,565,'¡Shhh… es una sorpresa!',37.6,2.3);B(520,506,'¿¡Nieve en Junín!?',43.6,2.1);B(626,512,'¡Eh, mi birra!',51.2,2);B(512,338,'¡Hip! ¡Salud!',53.6,1.9);
    {const x=900-(t-43.6)*92;if(t>45.6&&t<48.4)burbuja(x+60,792+(x-750)*.205-128,'¿Falta mucho para el 6?',Math.min(1,(t-45.6)/.25,(48.4-t)/.3));}
  }else{
    B(512,556,'¡Conga, conga!',38,2.2);B(890,548,'¿Y este reno?',42.2,2.1);B(470,482,'¿¡Nieve en Junín!?',44.8,2);
    {const x=930-(t-43.6)*165;if(t>44.8&&t<47)burbuja(x,790+(x-810)*.205-104,'¡Wiiiii!',Math.min(1,(t-44.8)/.2,(47-t)/.3));}
    {const s=ruta([[47.6,645,532],[48.1,652,553],[48.7,692,592],[49.2,716,622],[50.4,820,622],[51.5,936,652],[52.7,1062,684],[54.6,1276,736]],t);if(s&&t>49.2&&t<51.9)burbuja(s.x,s.y-56,'¡No me agarran!',Math.min(1,(t-49.2)/.2,(51.9-t)/.3));}
  }
}
return{preparar(){copas=[copa(130,105,300,260,290,520),copa(820,180,340,300,975,690)];},frame,U:{gnomo,trineo,gorro,reno}};
}
// ---------- Presentación, paso entre locales y despedida ----------
const INTRO=8,FIN=9,PELI=INTRO+2*T+FIN,LUG=[1148,130.5];
const eR=(x)=>{x=cl(x);const n=7.5625,d=2.75;return x<1/d?n*x*x:x<2/d?n*(x-=1.5/d)*x+.75:x<2.5/d?n*(x-=2.25/d)*x+.9375:n*(x-=2.625/d)*x+.984375;};
const ela=(x)=>x<=0?0:x>=1?1:1-Math.pow(2,-9*x)*Math.cos(x*13);
function presentador(cx,U){ // U: dibujos del motor (gnomo, trineo…) sobre este mismo canvas
  const P=SEL.pos,im=(n,x,y,k=1)=>{const p=P[n];cx.drawImage(sel,p[0],p[1],p[2],p[3],x-p[2]*k/2,y-p[3]*k/2,p[2]*k,p[3]*k);};
  const disco=(n,x,y,r,a=0,sx=1,sy=1)=>{const p=P[n],k=r/220;cx.save();cx.translate(x,y);cx.rotate(a);cx.scale(sx,sy);cx.shadowColor='rgba(0,0,0,.45)';cx.shadowBlur=18*r/170;cx.shadowOffsetY=6*r/170;cx.drawImage(sel,p[0],p[1],p[2],p[3],-p[2]*k/2,-p[3]*k/2,p[2]*k,p[3]*k);cx.restore();};
  function fondo(t){
    const g=cx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#0f2430');g.addColorStop(.62,'#1f4a45');g.addColorStop(1,'#2d5d4c');cx.globalAlpha=1;cx.fillStyle='#f6ecd8';cx.fillRect(0,0,W,H);cx.fillStyle=g;cx.fillRect(25,25,1230,738);
    cx.save();cx.beginPath();cx.rect(25,25,1230,738);cx.clip();
    cx.fillStyle='#fff';for(let i=0;i<70;i++){cx.globalAlpha=.25+.45*Math.abs(Math.sin(t*1.3+i));cx.beginPath();cx.arc(rnd(i)*W,30+rnd(i+50)*330,.8+rnd(i+20)*1.1,0,6.29);cx.fill();}cx.globalAlpha=1;
    // silueta de casas y pinos
    cx.fillStyle='#16343a';cx.beginPath();cx.moveTo(0,H);let x=0;for(let i=0;x<W;i++){const w=60+rnd(i+70)*70,h=470+rnd(i+90)*70;cx.lineTo(x,h);if(rnd(i+33)>.5)cx.lineTo(x+w/2,h-26);cx.lineTo(x+w,h);x+=w;}cx.lineTo(W,H);cx.fill();
    cx.fillStyle='#f3c766';x=0;for(let i=0;x<W;i++){const w=60+rnd(i+70)*70,h=470+rnd(i+90)*70;for(let j=0;j<3;j++)if(rnd(i*5+j)>.45){cx.globalAlpha=.55+.2*Math.sin(t+i+j);cx.fillRect(x+12+j*18,h+14+(j%2)*20,8,10);}x+=w;}cx.globalAlpha=1;
    for(const [px,s] of[[70,1.15],[1206,1.25],[1130,.8],[158,.75]]){cx.fillStyle='#123b2f';for(let k=0;k<4;k++){cx.beginPath();cx.moveTo(px,470-60*s+k*34*s);cx.lineTo(px-(26+k*13)*s,560-60*s+k*34*s);cx.lineTo(px+(26+k*13)*s,560-60*s+k*34*s);cx.fill();}}
    // nieve en el piso
    cx.fillStyle='#dfe9ec';cx.beginPath();cx.moveTo(0,H);cx.lineTo(0,612);cx.quadraticCurveTo(320,570,640,600);cx.quadraticCurveTo(960,628,W,590);cx.lineTo(W,H);cx.fill();cx.fillStyle='#f3f7f7';cx.beginPath();cx.moveTo(0,H);cx.lineTo(0,650);cx.quadraticCurveTo(360,612,700,640);cx.quadraticCurveTo(1010,660,W,634);cx.lineTo(W,H);cx.fill();
    // guirnalda de luces
    cx.strokeStyle='#0c1a1d';cx.lineWidth=2.4;cx.beginPath();for(let k=0;k<5;k++){cx.moveTo(k*256,26);cx.quadraticCurveTo(k*256+128,112,k*256+256,26);}cx.stroke();
    for(let k=0;k<5;k++)for(let j=1;j<8;j++){const u=j/8,lx=k*256+256*u,ly=26+172*u*(1-u),q=.5+.5*Math.sin(t*5+(k*8+j)*1.7),co=['#e8473c','#f2c14a','#58b26c','#6fb4e6'][(k*7+j)%4];cx.save();cx.globalCompositeOperation='lighter';cx.globalAlpha=.25+.6*q;cx.drawImage(glow,lx-18,ly-12,36,36);cx.restore();cx.globalAlpha=.55+.45*q;cx.beginPath();cx.ellipse(lx,ly+6,4.4,6.6,0,0,6.29);cx.fillStyle=co;cx.fill();cx.globalAlpha=1;}
    cx.restore();
  }
  function copos(t){cx.save();cx.beginPath();cx.rect(25,25,1230,738);cx.clip();cx.fillStyle='#fff';for(let i=0;i<190;i++){const v=34+rnd(i)*52,x=(rnd(i+3)*(W+80)+Math.sin(t*1.1+i)*24+t*9)%(W+80)-40,y=(rnd(i+8)*H+t*v)%(H+20)-10;cx.globalAlpha=.4+.5*rnd(i+5);cx.beginPath();cx.arc(x,y,1.1+rnd(i+6)*2.4,0,6.29);cx.fill();}cx.restore();}
  function brillo(x,y,q,R=150){if(q<=0||q>=1)return;cx.save();cx.translate(x,y);cx.globalAlpha=1-q;cx.strokeStyle='#ffe9a8';cx.lineWidth=5*(1-q)+1;for(let i=0;i<16;i++){const a=i*Math.PI/8,r1=R*.25+R*q*.8,r2=r1+R*.32*(1-q*.5)*(i%2?.6:1);cx.beginPath();cx.moveTo(Math.cos(a)*r1,Math.sin(a)*r1);cx.lineTo(Math.cos(a)*r2,Math.sin(a)*r2);cx.stroke();}
    for(let i=0;i<40;i++){const a=rnd(i)*6.28,r=R*1.7*q*(.4+rnd(i+7));cx.fillStyle=['#d8362f','#f4ecd8','#e0b23c','#3f8a57','#5b9dc0'][i%5];cx.save();cx.translate(Math.cos(a)*r,Math.sin(a)*r+90*q*q);cx.rotate(q*9+i);cx.fillRect(-4,-2.5,8,5);cx.restore();}cx.restore();}
  const R0=150,YB=640-R0,XA=430,XB=850;
  // t: 0..INTRO. Los gnomos traen rodando los dos logos, chocan como vasos y se ponen el gorro
  function logos(t,fin){
    cx.save();cx.beginPath();cx.rect(25,25,1230,738);cx.clip();
    if(t>2.9&&t<8.4)U.trineo(-260+(t-2.9)*320,190-Math.sin((t-2.9)/4.6*Math.PI)*60,t,.95);
    const u=1-Math.pow(1-cl(t/2.2),2.2),xa=mix(-200,639-R0,u),xb=mix(W+200,641+R0,u),gol=cl((t-2.2)/.7),sep=t<2.2?0:1-Math.pow(1-gol,3);
    const ax=t<2.2?xa:mix(639-R0,XA,sep),bx=t<2.2?xb:mix(641+R0,XB,sep),sal=t<2.2?0:Math.abs(Math.sin(cl((t-2.2)/1.1)*Math.PI*2))*22*(1-cl((t-2.2)/1.1)),mov=t<2.2||t<2.9;
    const giro=(x,x1,o)=>(x-x1)/R0*o;const kk=(w)=>.035*Math.sin(t*2.2+w)*sm(3.2,4,t);
    disco('G',ax,YB-sal,R0,giro(ax,XA,1)+kk(0));disco('B',bx,YB-sal,R0,giro(bx,XB,1)+kk(2));
    for(const [x,d] of[[ax,-1],[bx,1]]){const llega=t<2.2,gx=x+d*(R0+18);cx.save();
      if(t>2.6){const g2=x+d*(R0+46);U.gnomo(g2,656-Math.abs(Math.sin(t*6+d))*12*sm(2.8,3.2,t),-d,{t,k:d<0?0:2,s:2.1,arriba:1});}else U.gnomo(mix(gx,x+d*(R0+46),sm(2.2,2.6,t)),656,-d,{t,k:d<0?0:2,s:2.1,anda:llega,fase:x/46,empuja:1});cx.restore();}
    // gorros que caen
    for(const [x,q0,d] of[[ax,3,-1],[bx,3.25,1]]){const q=(t-q0)/.75;if(q>0){const y=mix(-60,YB-R0+8,eR(q));U.gorro(x+d*8,y-sal,-d,7.4);}}
    brillo(640,YB,(t-2.2)/.9,190);
    // cartel
    const p=SEL.pos.T1,w=sm(3.7,4.8,t);if(w>0){const k=.98+.05*(1-ela((t-3.7)/1.2));cx.save();cx.translate(640,fin?188:196);cx.rotate(-.03);cx.scale(k,k);cx.drawImage(sel,p[0],p[1],p[2]*w,p[3],-p[2]/2,-p[3]/2,p[2]*w,p[3]);cx.restore();}
    if(!fin)for(const [n,x,a] of[['N1',ax,4.4],['N2',bx,4.6]]){const q=ela((t-a)/.8);if(q>0){cx.save();cx.globalAlpha=cl((t-a)/.2);cx.translate(x,fin?690:697);cx.scale(q,q);im(n,0,0,.95);cx.restore();}}
    if(fin){const q=sm(5,5.6,t);cx.globalAlpha=q;im('T2',640,706+8*(1-q));cx.globalAlpha=1;}
    cx.restore();
  }
  // sello en vuelo: de (x0,y0,r0) a su lugar en la ilustración
  const enLugar=(n,x0,y0,r0,k)=>{const q=k*k*(3-2*k);disco(n,mix(x0,LUG[0],q),mix(y0,LUG[1],q)-Math.sin(q*Math.PI)*60,mix(r0,77,q),(1-q)*0+Math.sin(q*Math.PI)*.5,1,mix(1,1.14,q));};
  return{fondo,copos,logos,disco,enLugar,brillo};
}
window.GalponAnim={escenas:ESC.map((e)=>e.nombre),duracion:PELI,montar(cv,opc){
  // escena: 'alternar' = la película completa (logos, Galpón, Bar, despedida) o el número de local
  const st={modo:'auto',etiqueta:!!(opc&&opc.etiqueta)};let escena=(opc&&opc.escena!=null)?opc.escena:'alternar';
  const off=document.createElement('canvas');off.width=cv.width;off.height=cv.height;
  let as=[],bs=[],pa,pb;let raf=0,vivo=true,visible=true,ult=0,t0=performance.now(),pausa=0,pausadoEn=0;
  const quieto=matchMedia('(prefers-reduced-motion: reduce)');
  const io='IntersectionObserver' in window?new IntersectionObserver((es)=>{visible=es[0].isIntersecting;}):null;
  const cx=cv.getContext('2d'),ox=off.getContext('2d');
  // tapa la escena con lo que hay en `off`, menos un círculo que crece desde el sello
  const iris=(x,y,r)=>{cx.save();cx.beginPath();cx.rect(0,0,W,H);cx.arc(x,y,Math.max(0,r),0,Math.PI*2,true);cx.clip('evenodd');cx.drawImage(off,0,0);cx.restore();if(r>0&&r<1300){cx.save();cx.strokeStyle='#f6ecd8';cx.lineWidth=7;cx.beginPath();cx.arc(x,y,r,0,6.29);cx.stroke();cx.restore();}};
  function pelicula(s){
    s%=PELI;const A=INTRO,B=INTRO+T,C=B+T;
    if(s<A-1.5){pa.fondo(s);pa.logos(s);pa.copos(s);return;}
    if(s<A){ // el logo del Galpón vuela a su lugar y se abre la escena
      const k=(s-(A-1.5))/1.5;as[0].frame(0);pb.fondo(s);pb.logos(s);pb.copos(s);const q=k*k*(3-2*k);iris(mix(430,LUG[0],q),mix(490,LUG[1],q)-Math.sin(q*Math.PI)*60,sm(.12,1,k)*1420);pa.enLugar('G',430,490,150,k);return;}
    if(s<B-1.1){as[0].frame(s-A);return;}
    if(s<B+1.4){ // la moneda: el sello del Galpón gira y se vuelve el del Bar
      const q=s-(B-1.1),u=sm(0,1,q);
      if(q<1.3){as[0].frame(Math.min(T-.001,s-A));cx.fillStyle=`rgba(12,24,28,${.5*u})`;cx.fillRect(25,25,1230,738);}
      else{bs[0].frame(T-.001);ox.fillStyle='rgba(12,24,28,.5)';ox.fillRect(25,25,1230,738);as[1].frame(Math.max(0,s-B));iris(mix(640,LUG[0],sm(1.3,2.5,q)),mix(394,LUG[1],sm(1.3,2.5,q)),sm(1.3,2.5,q)*1420);}
      const g=Math.cos(sm(.35,1.5,q)*Math.PI*3),n=g>=0&&q<1.0||(q<.72)?'G':'B';
      if(q<1.3){const y=mix(LUG[1],394,u)-Math.sin(u*Math.PI)*40;pa.disco(Math.cos(sm(.35,1.5,q)*Math.PI*3)>0?'G':'B',mix(LUG[0],640,u),y,mix(77,200,u),0,Math.max(.04,Math.abs(g)),mix(1.14,1,u));}
      else{const v=sm(1.3,2.5,q);pa.disco('B',mix(640,LUG[0],v),mix(394,LUG[1],v),mix(200,77,v),0,Math.max(.04,Math.abs(g)),mix(1,1.14,v));}
      return;}
    if(s<C-.7){as[1].frame(s-B);return;}
    if(s<C+.5){const q=sm(C-.7,C+.5,s);if(s<C)as[1].frame(s-B);else as[1].frame(T-.001);pb.fondo(s-C);pb.copos(s);cx.save();cx.beginPath();cx.arc(LUG[0],LUG[1],q*1420,0,6.29);cx.clip();cx.drawImage(off,0,0);cx.restore();return;}
    pa.fondo(s-C);pa.logos(s-C-.5,true);pa.copos(s);
    const f=sm(PELI-.6,PELI,s);if(f>0){cx.save();cx.globalAlpha=f;ox.globalAlpha=1;pb.fondo(0);pb.copos(0);cx.drawImage(off,0,0);cx.restore();}
  }
  function dibujar(seg){seg=Math.max(0,seg||0);if(escena==='alternar'&&as.length>1)pelicula(seg);else as[escena==='alternar'?0:escena].frame(seg%T);}
  const loop=(now)=>{if(!vivo)return;if(!document.body.contains(cv)){parar();return;}
    raf=requestAnimationFrame(loop);
    const corre=visible&&!document.hidden;
    if(!corre){if(!pausadoEn)pausadoEn=now;return;} if(pausadoEn){pausa+=now-pausadoEn;pausadoEn=0;}
    if(now-ult<33)return;ult=now;
    if(quieto.matches&&st.modo==='auto'){const k=escena==='alternar'?Math.floor((now-t0)/12000)%as.length:escena;as[k].frame(k?29:4.9);return;}
    dibujar((now-t0-pausa)/1000);};
  const arrancar=()=>{as=ESC.map((e)=>crear(cv,st,e));bs=ESC.map((e)=>crear(off,st,e));as.forEach((a)=>a.preparar());bs.forEach((b)=>b.preparar());pa=presentador(cx,as[0].U);pb=presentador(ox,bs[0].U);if(io)io.observe(cv);raf=requestAnimationFrame(loop);};
  if(cargadas===NIMG)arrancar();else esperan.push(arrancar);
  function parar(){vivo=false;cancelAnimationFrame(raf);if(io)io.disconnect();}
  return {modo(m){st.modo=m;},escena(e){escena=e;t0=performance.now();pausa=0;},parar,dibujar,listo:()=>as.length>0};
}};
})();
