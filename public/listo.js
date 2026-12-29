/* VINILO — Aviso emergente "pedido listo": le aparece a quien cargó el pedido, en cualquier pantalla,
   cuando la cocina o la barra lo marcan como listo. Lo usan la app (/) y la app de ventas (/vender). */
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'vinilo_listos_vistos';
  let C = null, lista = [], ocupado = false, ctx = null, sonados = new Set();
  const vistos = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
  const verYa = (k) => { try { localStorage.setItem(KEY, JSON.stringify([...vistos().filter((x) => x !== k), k].slice(-80))); } catch (_) { /* sin storage */ } };
  const audio = () => { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch (_) { /* sin audio */ } };
  document.addEventListener('pointerdown', () => { if (C && C.activo()) audio(); }, { passive: true }); // el celular solo deja sonar después de un toque
  function sonar() {
    try { navigator.vibrate && navigator.vibrate([200, 90, 200, 90, 300]); } catch (_) { /* nada */ }
    try { audio(); [880, 1175, 1568].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.17; o.frequency.value = f; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.start(t); o.stop(t + 0.32); }); } catch (_) { /* sin audio */ }
  }
  const cant = (n) => Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2 });
  let firma = '';
  function pintar() {
    let caja = document.getElementById('aviso-listo');
    const f = lista.map((x) => x.clave).join('|'); if (caja && f === firma) return; firma = f;
    if (!lista.length) { if (caja) caja.remove(); return; }
    if (!caja) { caja = document.createElement('div'); caja.id = 'aviso-listo'; caja.setAttribute('role', 'alertdialog'); caja.setAttribute('aria-label', 'Pedido listo'); document.body.appendChild(caja); }
    const x = lista[0], mas = lista.length - 1;
    caja.innerHTML = `<div class="al-c"><header>${window.VIC ? window.VIC.svg('campana', 58) : ''}<div><small>${x.estacion === 'BARRA' ? 'En la barra' : 'En la cocina'}</small><h2>${esc(x.lugar)}: pedido listo</h2>${x.cliente ? `<small>${esc(x.cliente)}</small>` : ''}</div></header>
      <ul>${x.items.map((i) => `<li><b>${cant(i.cantidad)}</b><span>${esc(i.nombre)}</span></li>`).join('')}</ul>
      <button type="button" class="al-ok" data-al="llevo">Ya lo entregué</button><div class="al-2"><button type="button" data-al="ver">Ver el pedido</button><button type="button" data-al="ok">Entendido</button></div>
      ${mas ? `<p>${mas === 1 ? 'Hay otro pedido listo' : `Hay otros ${mas} pedidos listos`}</p>` : ''}</div>`;
    const cerrar = () => { verYa(x.clave); lista = lista.filter((y) => y.clave !== x.clave); pintar(); };
    caja.querySelectorAll('[data-al]').forEach((b) => (b.onclick = async () => {
      if (b.dataset.al === 'llevo') {
        b.disabled = true;
        try { await C.api(`/api/pos/ventas/${x.venta_id}/entregados`, { method: 'POST', body: { ids: x.items.map((i) => i.id) } }); } catch (e) { C.toast(e.message, true); b.disabled = false; return; }
      }
      cerrar(); if (b.dataset.al === 'ver') C.abrir(x);
    }));
  }
  async function mirar() {
    if (!C || ocupado || document.hidden) return;
    if (!C.activo()) { if (lista.length) { lista = []; pintar(); } return; }
    ocupado = true;
    try {
      const r = await C.api('/api/pos/listos'), ya = new Set(vistos());
      lista = C.activo() ? r.listos.filter((x) => !ya.has(x.clave)) : [];
      const nuevo = lista.some((x) => !sonados.has(x.clave)); sonados = new Set(lista.map((x) => x.clave));
      pintar(); if (nuevo) sonar();
    } catch (_) { /* sin conexión: se reintenta */ } finally { ocupado = false; }
  }
  window.AVISO_LISTO = { iniciar(c) { if (C) return; C = c; setInterval(mirar, 4000); document.addEventListener('visibilitychange', mirar); mirar(); } };
  const st = document.createElement('style');
  st.textContent = `#aviso-listo{position:fixed;inset:0;z-index:90;display:grid;place-items:center;padding:16px;background:rgba(11,42,69,.55);font-family:Inter,system-ui,sans-serif}
#aviso-listo .al-c{width:min(440px,100%);max-height:calc(100dvh - 32px);overflow:auto;box-sizing:border-box;background:#c3e3cd;color:#0f3557;border-radius:28px;padding:22px;animation:al-in .25s ease-out}
#aviso-listo header{display:flex;align-items:center;gap:14px}#aviso-listo header svg{flex:none}#aviso-listo small{font-size:15px}
#aviso-listo h2{margin:2px 0;font:700 32px/1.02 "Barlow Condensed",sans-serif;color:#0f3557}
#aviso-listo ul{list-style:none;margin:16px 0;padding:12px 16px;background:#fff;border-radius:18px;display:grid;gap:8px;font-size:17px}#aviso-listo li{display:flex;gap:12px}#aviso-listo li b{min-width:26px;text-align:right}
#aviso-listo button{min-height:52px;border-radius:16px;border:0;background:#fff;color:#0f3557;font:600 16px Inter,system-ui,sans-serif;cursor:pointer;width:100%}#aviso-listo .al-ok{background:#c5221f;color:#fff;font-size:18px;min-height:58px}#aviso-listo button:disabled{opacity:.6}
#aviso-listo .al-2{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}#aviso-listo p{margin:14px 0 0;text-align:center;font-weight:600}
@keyframes al-in{from{transform:translateY(24px);opacity:0}}@media(prefers-reduced-motion:reduce){#aviso-listo .al-c{animation:none}}`;
  document.head.appendChild(st);
})();
