// cámara y brújula simuladas para probar
(()=>{const im=new Image();im.src='/fotos/vereda.jpg';const c=document.createElement('canvas');c.width=480;c.height=940;const x=c.getContext('2d');setInterval(()=>{if(im.complete&&im.width){const h=940,w=h*im.width/im.height;x.drawImage(im,(480-w)/2+Math.sin(Date.now()/1500)*6,0,w,h)}},60);
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{if(window.__sincam)throw Object.assign(new Error('x'),{name:'NotAllowedError'});return c.captureStream(15)}},configurable:true});
window.__h=0;setInterval(()=>{const e=new Event('deviceorientationabsolute');Object.assign(e,{alpha:(360-window.__h)%360,beta:90,gamma:0});Object.defineProperty(e,'absolute',{value:true});window.dispatchEvent(e)},50);})();
