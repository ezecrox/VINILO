/* VINILO APP — SPA sin dependencias */
(() => {
  'use strict';

  // ---------- Estado y utilidades ----------
  const S = { token: localStorage.getItem('vinilo_token'), user: null, permisos: [], almacenes: [] };
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtN = (n) => Number(n || 0).toLocaleString('es-AR');
  const fmtFecha = (d) => (d ? new Date(d).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '');
  const fmtDia = (d) => (d ? d.split('-').reverse().join('/') : '');
  const puede = (p) => S.permisos.includes(p);
  const hoyISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const TIPO_LBL = { RECEPCION: 'Recepción', TRANSFERENCIA: 'Transferencia', CONSUMO: 'Consumo', AJUSTE: 'Ajuste', PRODUCCION: 'Producción' };
  const ROL_LBL = { ADMIN: 'Administrador', RECEPTOR: 'Receptor', ENCARGADO: 'Encargado', REQUIRENTE: 'Requirente', PROVEEDOR: 'Proveedor', EMPLEADO: 'Empleado' };
  const OC_EST = { BORRADOR: 'Borrador', CONFIRMADA: 'Confirmada', PARCIAL: 'Recepción parcial', RECIBIDA: 'Recibida', CERRADA: 'Cerrada', ANULADA: 'Anulada' };

  async function api(path, opts = {}) {
    const res = await fetch(path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch (_) { /* sin cuerpo */ }
    if (res.status === 401 && path !== '/api/login') { logout(); throw new Error('Sesión vencida'); }
    if (!res.ok) throw new Error((data && data.error) || `Error ${res.status}`);
    return data;
  }

  let toastTimer;
  function toast(msg, error = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (error ? ' error' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), error ? 6000 : 3000);
  }

  function modal(html, { wide = false } = {}) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-bg"><div class="modal ${wide ? 'wide' : ''}">${html}</div></div>`;
    const bg = $('.modal-bg', root);
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) closeModal(); });
    $$('[data-close]', root).forEach((b) => b.addEventListener('click', closeModal));
    return $('.modal', root);
  }
  const closeModal = () => { $('#modal-root').innerHTML = ''; };

  function badgesAlerta(p) {
    let h = '';
    if (p.alerta_vencimiento) {
      const urg = p.dias_venc !== null && p.dias_venc <= 7;
      let txt = 'Vence pronto';
      if (p.fecha_vencimiento) txt = p.dias_venc < 0 ? `Vencido ${fmtDia(p.fecha_vencimiento)}` : `Vence ${fmtDia(p.fecha_vencimiento)}`;
      h += `<span class="badge b-venc ${urg ? 'urg' : ''}" title="Vencimiento próximo">⏳ ${esc(txt)}</span>`;
    }
    if (p.alerta_cuidado) h += '<span class="badge b-cuid" title="Producto de cuidado">⚠ Cuidado</span>';
    if (p.alerta_frio) h += '<span class="badge b-frio" title="Cadena de frío">❄ Frío</span>';
    return h;
  }
  const tieneAlerta = (p) => p.alerta_vencimiento || p.alerta_cuidado || p.alerta_frio;

  function descargarCSV(nombre, filas) {
    const csv = filas.map((r) => r.map((c) => {
      const s = String(c ?? '');
      return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(';')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- Excel (.xlsx) sin librerías: hojas con encabezado en negrita, filtros, columnas con formato ----------
  // hojas: [{ nombre, filas: [[...encabezado], [...], ...], formatos: { col: 'pesos'|'num'|'entero'|'fecha'|'fechahora' }, anchos: [..], totales: true }]
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u) => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zipStore(archivos) { // [{ nombre, datos: Uint8Array }] → Blob (zip sin comprimir)
    const enc = new TextEncoder(), partes = [], central = []; let off = 0;
    const u16 = (v) => [v & 255, (v >>> 8) & 255], u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    for (const f of archivos) {
      const n = enc.encode(f.nombre), crc = crc32(f.datos), sz = f.datos.length;
      const loc = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(n.length), ...u16(0)]);
      partes.push(loc, n, f.datos);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), n);
      off += loc.length + n.length + sz;
    }
    const tamC = central.reduce((t, x) => t + x.length, 0);
    const fin = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(archivos.length), ...u16(archivos.length), ...u32(tamC), ...u32(off), ...u16(0)]);
    return new Blob([...partes, ...central, fin], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function bajarXlsx(nombre, hojas) {
    hojas = hojas.filter((h) => !h.soloPdf);
    const xe = (v) => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const col = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
    // estilos: 0 normal · 1 encabezado · 2 pesos · 3 número · 4 entero · 5 fecha · 6 fecha y hora · 7 total texto · 8 total pesos · 9 total número
    const EST = { pesos: 2, num: 3, entero: 4, fecha: 5, fechahora: 6 }, TOT = { pesos: 8, num: 9, entero: 9 };
    const serial = (d) => (d.getTime() - d.getTimezoneOffset() * 60000) / 86400000 + 25569;
    const usados = new Set();
    const hs = hojas.map((h, k) => {
      let nom = String(h.nombre || `Hoja ${k + 1}`).replace(/[\[\]:*?/\\]/g, ' ').trim().slice(0, 31) || `Hoja ${k + 1}`;
      for (let i = 2; usados.has(nom.toLowerCase()); i++) nom = `${nom.slice(0, 27)} (${i})`;
      usados.add(nom.toLowerCase());
      const filas = h.filas.slice(), fmt = h.formatos || {}, nCols = Math.max(1, ...filas.map((r) => r.length));
      if (h.totales && filas.length > 1) {
        const t = Array(nCols).fill(''); t[0] = 'Total';
        for (const [c, f] of Object.entries(fmt)) if (TOT[f] && Number(c) > 0) t[c] = { f: `SUBTOTAL(9,${col(Number(c))}2:${col(Number(c))}${filas.length})`, v: filas.slice(1).reduce((s, r) => s + (Number(r[c]) || 0), 0) };
        filas.push(t);
      }
      const anchos = Array.from({ length: nCols }, (_, c) => (h.anchos && h.anchos[c]) || Math.min(60, Math.max(8, ...filas.slice(0, 500).map((r) => { const v = r[c]; return v == null ? 0 : v instanceof Date ? 16 : typeof v === 'object' ? 14 : String(v).length + 2; }))));
      const filasXml = filas.map((r, i) => {
        const esTot = h.totales && i === filas.length - 1 && i > 0;
        return `<row r="${i + 1}">${r.map((v, c) => {
          const ref = `${col(c)}${i + 1}`; const f = fmt[c];
          let st = i === 0 ? 1 : esTot ? (TOT[f] ? TOT[f] : 7) : f ? EST[f] || 0 : 0;
          if (v == null || v === '') return esTot || i === 0 ? `<c r="${ref}" s="${st}"/>` : '';
          if (v && typeof v === 'object' && !(v instanceof Date)) return `<c r="${ref}" s="${st}"><f>${xe(v.f)}</f><v>${Number(v.v) || 0}</v></c>`;
          if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : `<c r="${ref}" s="${i === 0 ? 1 : EST[f] || 6}"><v>${serial(v)}</v></c>`;
          if (typeof v === 'number' && Number.isFinite(v) && i > 0) return `<c r="${ref}" s="${st}"><v>${v}</v></c>`;
          if (i > 0 && !f) st = esTot ? 7 : 0;
          return `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
        }).join('')}</row>`;
      }).join('');
      const ult = `${col(nCols - 1)}${Math.max(1, h.totales && filas.length > 1 ? filas.length - 1 : filas.length)}`;
      const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"${k === 0 ? ' tabSelected="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${anchos.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${filasXml}</sheetData>${filas.length > 1 ? `<autoFilter ref="A1:${ult}"/>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="${nCols > 6 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
      return { nom, xml, filtro: filas.length > 1 ? `'${nom.replace(/'/g, "''")}'!$A$1:$${col(nCols - 1)}$${ult.replace(/^[A-Z]+/, '')}` : null };
    });
    const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="164" formatCode="&quot;$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="#,##0.##"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy"/><numFmt numFmtId="167" formatCode="dd/mm/yyyy hh:mm"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F3557"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF4EEE3"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF0F3557"/></top><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="165" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    const enc = new TextEncoder(), A = (n, t) => ({ nombre: n, datos: enc.encode(t) });
    const blob = zipStore([
      A('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hs.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
      A('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
      A('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${hs.map((h, i) => `<sheet name="${xe(h.nom)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${hs.some((h) => h.filtro) ? `<definedNames>${hs.map((h, i) => (h.filtro ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${xe(h.filtro)}</definedName>` : '')).join('')}</definedNames>` : ''}</workbook>`),
      A('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hs.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hs.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
      A('xl/styles.xml', estilos),
      ...hs.map((h, i) => A(`xl/worksheets/sheet${i + 1}.xml`, h.xml)),
    ]);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '').replace(/[\\/:*?"<>|]/g, '-'); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  window.bajarXlsx = bajarXlsx;

  // ---------- PDF sin librerías: las mismas hojas que el Excel, como tablas paginadas (Helvetica, A4) ----------
  const PDF_W = {
    n: '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500',
    b: '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556',
  };
  const PDF_WN = { n: PDF_W.n.split(',').map(Number), b: PDF_W.b.split(',').map(Number) };
  const CP1252 = { 0x20ac: 128, 0x201a: 130, 0x192: 131, 0x201e: 132, 0x2026: 133, 0x2020: 134, 0x2021: 135, 0x2c6: 136, 0x2030: 137, 0x160: 138, 0x2039: 139, 0x152: 140, 0x17d: 142, 0x2018: 145, 0x2019: 146, 0x201c: 147, 0x201d: 148, 0x2022: 149, 0x2013: 150, 0x2014: 151, 0x2dc: 152, 0x2122: 153, 0x161: 154, 0x203a: 155, 0x153: 156, 0x17e: 158, 0x178: 159 };
  const pdfBytes = (t) => { const out = []; for (const ch of String(t)) { const c = ch.codePointAt(0); if (c >= 32 && c < 127) out.push(c); else if (c >= 160 && c <= 255) out.push(c); else if (CP1252[c]) out.push(CP1252[c]); else if (c === 9 || c === 10) out.push(32); else if (c > 0xffff || (c >= 0x2600 && c <= 0x27bf) || c === 0xfe0f || c === 0x200d) continue; else out.push(63); } return out; };
  const pdfAncho = (t, tam, neg) => pdfBytes(t).reduce((s, c) => s + (PDF_WN[neg ? 'b' : 'n'][c - 32] || 556), 0) * tam / 1000;
  const pdfStr = (t) => '(' + pdfBytes(t).map((c) => (c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c > 126 ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c))).join('') + ')';
  const recortar = (t, max, tam, neg) => { t = String(t); if (pdfAncho(t, tam, neg) <= max) return t; while (t.length > 1 && pdfAncho(t + '…', tam, neg) > max) t = t.slice(0, -1); return t + '…'; };
  function bajarPdf(nombre, hojas, titulo) {
    hojas = hojas.filter((h) => !h.soloExcel);
    const TAM = 8.5, FILA = 14, ENC = 17, M = 34;
    const fmtV = (v, f) => {
      if (v == null || v === '') return '';
      if (v && typeof v === 'object' && !(v instanceof Date)) v = v.v;
      if (v instanceof Date) { if (Number.isNaN(v.getTime())) return ''; const d = v.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: f === 'fecha' ? 'numeric' : '2-digit' }); return f === 'fecha' ? d : `${d} ${v.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })}`; }
      if (typeof v === 'number') { if (f === 'pesos') return '$ ' + v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); if (f === 'entero') return Math.round(v).toLocaleString('es-AR'); return v.toLocaleString('es-AR', { maximumFractionDigits: 2 }); }
      return String(v);
    };
    const ahora = new Date(), generado = `Generado el ${ahora.toLocaleDateString('es-AR')} a las ${ahora.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
    const paginas = []; // { w, h, ops: [] , hoja }
    for (const h of hojas) {
      const fmt = h.formatos || {}, cab = h.filas[0] || [], datos = h.filas.slice(1), nC = Math.max(1, cab.length, ...datos.map((r) => r.length));
      const tot = h.totales && datos.length ? Array.from({ length: nC }, (_, c) => (c === 0 ? 'Total' : ['pesos', 'num', 'entero'].includes(fmt[c]) ? datos.reduce((t, r) => t + (Number(r[c] && typeof r[c] === 'object' && !(r[c] instanceof Date) ? r[c].v : r[c]) || 0), 0) : '')) : null;
      const txt = datos.map((r) => Array.from({ length: nC }, (_, c) => fmtV(r[c], fmt[c])));
      const txtTot = tot ? tot.map((v, c) => fmtV(v, fmt[c])) : null;
      const der = Array.from({ length: nC }, (_, c) => !!fmt[c] && fmt[c] !== 'fecha' && fmt[c] !== 'fechahora' || datos.some((r) => typeof r[c] === 'number'));
      const nat = Array.from({ length: nC }, (_, c) => Math.max(pdfAncho(cab[c] || '', TAM, true), ...txt.slice(0, 800).map((r) => pdfAncho(r[c], TAM)), txtTot ? pdfAncho(txtTot[c], TAM, true) : 0) + 10);
      const suma = nat.reduce((a, b) => a + b, 0);
      const apaisada = suma > 595 - 2 * M + 40;
      const PW = apaisada ? 842 : 595, PH = apaisada ? 595 : 842, disp = PW - 2 * M;
      let anchos = nat.slice();
      if (suma > disp) { // achica las columnas de texto más anchas hasta que entre
        const fijo = anchos.map((w, c) => (der[c] ? w : 0)).reduce((a, b) => a + b, 0);
        const resto = Math.max(disp - fijo, 40 * anchos.filter((_, c) => !der[c]).length);
        const textoTot = anchos.filter((_, c) => !der[c]).reduce((a, b) => a + b, 0) || 1;
        anchos = anchos.map((w, c) => (der[c] ? w : Math.max(40, (w / textoTot) * resto)));
        const k = Math.min(1, disp / anchos.reduce((a, b) => a + b, 0)); anchos = anchos.map((w) => w * k);
      } else { const extra = (disp - suma) / nC; anchos = anchos.map((w, c) => w + (der[c] ? 0 : extra * 1.5)); const k = disp / anchos.reduce((a, b) => a + b, 0); anchos = anchos.map((w) => w * k); }
      let pag = null, y = 0;
      const nueva = () => {
        pag = { w: PW, h: PH, ops: [], hoja: h.nombre }; paginas.push(pag);
        const o = pag.ops;
        o.push(`0.059 0.208 0.341 rg BT /F2 15 Tf ${M} ${PH - M - 12} Td ${pdfStr(titulo)} Tj ET`);
        o.push(`0.4 0.43 0.47 rg BT /F1 9 Tf ${M} ${PH - M - 28} Td ${pdfStr(`VINILO · ${h.nombre}`)} Tj ET`);
        o.push(`BT /F1 8 Tf ${PW - M - pdfAncho(generado, 8)} ${PH - M - 12} Td ${pdfStr(generado)} Tj ET`);
        o.push(`0.784 0.157 0.118 RG 1.2 w ${M} ${PH - M - 36} m ${PW - M} ${PH - M - 36} l S`);
        y = PH - M - 52;
        // encabezado de la tabla
        o.push(`0.059 0.208 0.341 rg ${M} ${y - ENC + 4} ${disp} ${ENC} re f`);
        let x = M; for (let c = 0; c < nC; c++) { const t = recortar(cab[c] || '', anchos[c] - 8, TAM, true); const tx = der[c] ? x + anchos[c] - 4 - pdfAncho(t, TAM, true) : x + 4; o.push(`1 1 1 rg BT /F2 ${TAM} Tf ${tx.toFixed(2)} ${(y - ENC + 9).toFixed(2)} Td ${pdfStr(t)} Tj ET`); x += anchos[c]; }
        y -= ENC;
      };
      const fila = (vals, i, esTot) => {
        if (!pag || y - FILA < M + 18) nueva();
        const o = pag.ops;
        if (esTot) { o.push(`0.957 0.933 0.89 rg ${M} ${y - FILA + 4} ${disp} ${FILA} re f`); o.push(`0.059 0.208 0.341 RG 0.8 w ${M} ${y + 4} m ${M + disp} ${y + 4} l S`); }
        else if (i % 2) o.push(`0.985 0.975 0.955 rg ${M} ${y - FILA + 4} ${disp} ${FILA} re f`);
        let x = M; for (let c = 0; c < nC; c++) { const t = recortar(vals[c] || '', anchos[c] - 8, TAM, esTot); if (t) { const tx = der[c] ? x + anchos[c] - 4 - pdfAncho(t, TAM, esTot) : x + 4; o.push(`0.12 0.16 0.2 rg BT /${esTot ? 'F2' : 'F1'} ${TAM} Tf ${tx.toFixed(2)} ${(y - FILA + 8).toFixed(2)} Td ${pdfStr(t)} Tj ET`); } x += anchos[c]; }
        y -= FILA;
      };
      if (!txt.length) { nueva(); pag.ops.push(`0.4 0.43 0.47 rg BT /F1 9 Tf ${M} ${y - 12} Td ${pdfStr('Sin datos')} Tj ET`); }
      txt.forEach((r, i) => fila(r, i, false));
      if (txtTot) fila(txtTot, 0, true);
    }
    if (!paginas.length) return toast('No hay datos para el PDF', true);
    paginas.forEach((p, i) => { const t = `Página ${i + 1} de ${paginas.length}`; p.ops.push(`0.4 0.43 0.47 rg BT /F1 8 Tf ${p.w - M - pdfAncho(t, 8)} ${M - 14} Td ${pdfStr(t)} Tj ET`); });
    pdfArchivo(nombre, paginas, titulo, ahora);
  }
  window.bajarPdf = bajarPdf;
  // Arma el archivo PDF (Helvetica, WinAnsi) a partir de páginas { w, h, ops } y lo descarga
  function pdfArchivo(nombre, paginas, titulo, ahora = new Date()) {
    const objs = []; const add = (t) => { objs.push(t); return objs.length; };
    const cat = add(''), pages = add(''), f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'), f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids = paginas.map((p) => { const cont = p.ops.join('\n'); const c = add(`<< /Length ${cont.length} >>\nstream\n${cont}\nendstream`); return add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`); });
    objs[cat - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`;
    objs[pages - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    const info = add(`<< /Title ${pdfStr(titulo)} /Producer (VINILO APP) /CreationDate (D:${ahora.toISOString().replace(/[-:T]/g, '').slice(0, 14)}) >>`);
    let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const offs = [];
    objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const u8 = new Uint8Array(pdf.length); for (let i = 0; i < pdf.length; i++) u8[i] = pdf.charCodeAt(i) & 255;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: 'application/pdf' }));
    a.download = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '').replace(/[\\/:*?"<>|]/g, '-');
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // Descargar un reporte: pregunta Excel o PDF junto al botón que se tocó
  function descargarExcel(nombre, hojas) {
    const base = String(nombre).replace(/\.xlsx$/i, ''), boton = document.activeElement && document.activeElement.tagName === 'BUTTON' ? document.activeElement : null;
    document.querySelectorAll('.dl-pop').forEach((x) => x.remove());
    const pop = document.createElement('div'); pop.className = 'dl-pop';
    pop.innerHTML = `<b>Descargar</b><button data-f="xlsx"><span>📊</span>Excel<small>para filtrar y sumar</small></button><button data-f="pdf"><span>📄</span>PDF<small>para imprimir o mandar</small></button>`;
    document.body.appendChild(pop);
    const r = boton ? boton.getBoundingClientRect() : { left: innerWidth / 2 - 100, bottom: innerHeight / 3, right: innerWidth / 2 + 100 };
    const w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`;
    pop.style.top = `${r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
    const cerrar = () => { pop.remove(); document.removeEventListener('mousedown', fuera, true); document.removeEventListener('keydown', esc1); };
    const fuera = (e) => { if (!pop.contains(e.target)) cerrar(); };
    const esc1 = (e) => { if (e.key === 'Escape') cerrar(); };
    setTimeout(() => { document.addEventListener('mousedown', fuera, true); document.addEventListener('keydown', esc1); }, 0);
    pop.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { cerrar(); try { if (b.dataset.f === 'pdf') bajarPdf(`${base}.pdf`, hojas, base); else bajarXlsx(`${base}.xlsx`, hojas); } catch (e) { toast('No se pudo armar el archivo: ' + e.message, true); } }));
  }
  window.descargarExcel = descargarExcel;

  // Parser CSV simple (separador ; o , autodetectado, soporta comillas)
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const primera = text.split(/\r?\n/)[0] || '';
    const sep = (primera.match(/;/g) || []).length >= (primera.match(/,/g) || []).length ? ';' : ',';
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') q = false;
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim() !== ''));
  }

  // ---------- Sesión ----------
  // ---------- Ver como otro usuario (solo ADMIN, solo lectura) ----------
  async function verComo(u) {
    try {
      const r = await api(`/api/usuarios/${u.id}/ver-como`, { method: 'POST' });
      localStorage.setItem('vinilo_token_admin', S.token);
      localStorage.setItem('vinilo_token', r.token);
      try { sessionStorage.removeItem('vinilito_hist'); } catch (_) { /* sin storage */ }
      location.hash = '#/inicio'; location.reload();
    } catch (err) { toast(err.message, true); }
  }
  function volverDeVerComo() {
    const t = localStorage.getItem('vinilo_token_admin');
    localStorage.removeItem('vinilo_token_admin');
    if (t) localStorage.setItem('vinilo_token', t); else localStorage.removeItem('vinilo_token');
    try { sessionStorage.removeItem('vinilito_hist'); } catch (_) { /* sin storage */ }
    location.hash = '#/usuarios'; location.reload();
  }
  function barraVerComo() {
    let b = document.getElementById('vc-bar');
    if (!S.user || !S.user.ver_como) { if (b) b.remove(); document.body.classList.remove('ver-como'); return; }
    if (!b) { b = document.createElement('div'); b.id = 'vc-bar'; document.body.prepend(b); }
    document.body.classList.add('ver-como');
    b.innerHTML = `<span class="vc-l">👁 Estás viendo la aplicación como <b>${esc(S.user.nombre)}</b> · ${esc(S.user.rol_nombre || S.user.rol)} · <em>solo lectura</em></span><span class="vc-c">👁 <b>${esc(S.user.nombre)}</b> <em>solo lectura</em></span><button id="vc-volver"><span class="vc-l">Volver a mi usuario</span><span class="vc-c">Volver</span></button>`;
    $('#vc-volver').onclick = volverDeVerComo;
  }

  function logout() {
    if (localStorage.getItem('vinilo_token_admin')) return volverDeVerComo();
    S.token = null; S.user = null;
    localStorage.removeItem('vinilo_token');
    try { sessionStorage.removeItem('vinilito_hist'); } catch (_) { /* sin storage */ }
    document.querySelectorAll('#vn-fab, #vn-panel').forEach((e) => e.parentElement.remove());
    if (typeof VN !== 'undefined') { VN.historial = []; VN.abierto = false; }
    renderLogin();
  }

  function renderLogin() {
    $('#app').innerHTML = `
      <div class="login">
        <form id="login-form">
          <div class="logo"><div class="logos"><img src="/logo.png" alt="El Galpón"><img src="/gato.png" alt="Vinilo Bar" class="gato"></div><b>VINILO APP</b></div>
          <div class="f"><label for="u">Usuario</label><input id="u" autocomplete="username" required autofocus></div>
          <div class="f"><label for="p">Contraseña</label><input id="p" type="password" autocomplete="current-password" required></div>
          <div class="err" id="login-err"></div>
          <button class="btn" type="submit">Ingresar</button>
        </form>
      </div>`;
    $('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#login-form button');
      btn.disabled = true;
      try {
        const r = await api('/api/login', { method: 'POST', body: { username: $('#u').value, password: $('#p').value } });
        S.token = r.token;
        localStorage.setItem('vinilo_token', r.token);
        await boot();
      } catch (err) {
        $('#login-err').textContent = err.message;
        btn.disabled = false;
      }
    });
  }

  async function cargarAlmacenes() {
    const [vis, todos] = await Promise.all([api('/api/almacenes'), api('/api/almacenes?todos=1')]);
    S.almacenes = vis.filter((a) => a.visible !== false);
    S.todosAlmacenes = todos;
  }

  async function boot() {
    if (!S.token) return renderLogin();
    try {
      const me = await api('/api/me');
      S.user = me.user; S.permisos = me.permisos;
      await cargarAlmacenes();
    } catch (_) { return renderLogin(); }
    renderShell(); Navidad.montar();
    barraVerComo();
    if (!S.user.ver_como) montarVinilito();
    router();
    registrarSW();
  }

  // Si el administrador cambia el rol o sus permisos, se toma al volver a la app (sin recargar)
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !S.token || !S.user) return;
    try {
      const me = await api('/api/me');
      if (JSON.stringify(me.permisos) === JSON.stringify(S.permisos)) return;
      S.user = me.user; S.permisos = me.permisos;
      await cargarAlmacenes(); renderShell(); Navidad.montar(); barraVerComo(); router();
    } catch (_) { /* sin conexión: se reintenta la próxima vez */ }
  });

  // ---------- Navegación ----------
  const ICON_PATHS = {
    panel: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    fichar: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM18 18h3v3M14 21h3M21 14v2"/>',
    kanban: '<rect x="3" y="3" width="5" height="18" rx="1.5"/><rect x="9.5" y="3" width="5" height="12" rx="1.5"/><rect x="16" y="3" width="5" height="8" rx="1.5"/>',
    stock: '<path d="M12 3 3 7.5l9 4.5 9-4.5L12 3Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>',
    pedidos: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h6M9 18h3"/>',
    compras: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3h2.6l2.3 11.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 7H6"/>',
    proveedores: '<path d="M2 6h11v10H2z"/><path d="M13 9h4.5L21 12.5V16h-8z"/><circle cx="6" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
    recepcion: '<path d="M12 3v11"/><path d="m7.5 9.5 4.5 4.5 4.5-4.5"/><path d="M3 14v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
    transferencia: '<path d="M4 8h14"/><path d="m14 4 4 4-4 4"/><path d="M20 16H6"/><path d="m10 12-4 4 4 4"/>',
    consumo: '<path d="M6 3h12l-1.2 7.2A4.9 4.9 0 0 1 12 14.5a4.9 4.9 0 0 1-4.8-4.3L6 3Z"/><path d="M12 14.5V20"/><path d="M8 21h8"/><path d="M6.6 7h10.8"/>',
    coins: '<circle cx="12" cy="12" r="9"/><path d="M9 8l3 8 3-8"/>',
    karts: '<path d="M5 15h14l-1.5-5h-11z"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9 10l1-3h4l1 3"/>',
    laberinto: '<path d="M3 3h18v18H3z"/><path d="M7 3v10h4M15 7v14M7 17h4M11 7h4M19 11h-4"/>',
    hornos: '<path d="M3 20V12a9 8 0 0 1 18 0v8z"/><path d="M8 20v-4a4 4 0 0 1 8 0v4"/><path d="M12 4V2"/>',
    pong: '<rect x="2" y="6" width="3" height="9" rx="1"/><rect x="19" y="9" width="3" height="9" rx="1"/><circle cx="12" cy="12" r="3"/>',
    pizzaiolo: '<path d="M12 2 2 21h20z"/><circle cx="10" cy="14" r="1.4" fill="currentColor"/><circle cx="14" cy="16" r="1.4" fill="currentColor"/><circle cx="12" cy="10" r="1.2" fill="currentColor"/>',
    bolsa: '<path d="M3 17l5-5 4 4 8-8"/><path d="M15 8h5v5"/><path d="M3 21h18"/>',
    avisos: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
    tablero: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/><circle cx="19" cy="5" r="2" fill="currentColor"/>',
    manuales: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/><path d="M9 7h7M9 11h5"/>',
    checklist: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 8 1.5 1.5L12 7M8 14l1.5 1.5L12 13"/><path d="M14 8h3M14 14h3"/>',
    notificaciones: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    conteo: '<path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z"/><path d="M8 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2"/><path d="m9 13 2 2 4-4"/>',
    'stock-texto': '<path d="M4 5h16M4 10h10M4 15h7"/><circle cx="17" cy="16" r="3"/><path d="M19.2 18.2 21 20"/>',
    ajuste: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    movimientos: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4"/><path d="M12 7.5V12l3 2"/>',
    productos: '<path d="M3 12.6V4.5A1.5 1.5 0 0 1 4.5 3h8.1a1.5 1.5 0 0 1 1 .4l7 7a1.5 1.5 0 0 1 0 2.1l-8.1 8.1a1.5 1.5 0 0 1-2.1 0l-7-7a1.5 1.5 0 0 1-.4-1Z"/><circle cx="8" cy="8" r="1.5"/>',
    whatsapp: '<path d="M3 21l1.7-5A8.5 8.5 0 1 1 8 19.3z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1c-1 0-2.5-1.5-2.5-2.5l1-1-1-2z"/>',
    reservas: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 16 2 2 4-4"/>',
    cartas: '<path d="M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3Z"/><path d="M8 8h6M8 12h6M8 16h3"/><path d="M18 7h2v13a0 0 0 0 1 0 0h-2"/>',
    canillas: '<path d="M9 3h6"/><path d="M12 3v4"/><path d="M7 7h10v3a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2Z"/><path d="M12 12v2"/><path d="M8 16h8l-1 5H9Z"/>',
    costos: '<line x1="12" y1="2" x2="12" y2="22"/><path d="M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    almacenes: '<path d="M3 21V9l9-5 9 5v12"/><path d="M7 21v-8h10v8"/><path d="M7 17h10"/>',
    usuarios: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18.5 14.5a6.5 6.5 0 0 1 3 5.5"/>',
    'consumos-fudo': '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2V2Z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
    produccion: '<path d="M6 13h12v6a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-6Z"/><path d="M4 13h16"/><path d="M8 9c0-2 1.5-2 1.5-4M12 9c0-2 1.5-2 1.5-4M16 9c0-2 1.5-2 1.5-4"/>',
    'mis-solicitudes': '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/><path d="m9 15 2 2 4-4"/>',
    solicitudes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="m16 11 2 2 4-4"/>',
    'mis-horas': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    sueldos: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>',
    'mi-legajo': '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M7.5 18c.8-2.2 2.5-3.3 4.5-3.3s3.7 1.1 4.5 3.3"/>',
    postulaciones: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><circle cx="11" cy="13" r="2.2"/><path d="M7.5 18c.6-1.6 1.9-2.4 3.5-2.4s2.9.8 3.5 2.4"/>',
    legajos: '<path d="M3 7h6l2 2h10v10H3z"/><circle cx="12" cy="13" r="2"/><path d="M9 18c.5-1.5 1.6-2.2 3-2.2s2.5.7 3 2.2"/>',
    'mis-recibos': '<path d="M6 3h12v18H6z"/><path d="M9 7h6M9 11h6M9 15h3"/><circle cx="15.5" cy="16" r="1.5"/>',
    'mis-consumos': '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    'consumos-personal': '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><path d="M16 4h5v9l-1.5-1-1 1-1-1-1.5 1z"/>',
    programacion: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/><path d="M7 13h3v3H7zM14 13h3v3h-3z"/>',
    sucursales: '<path d="M3 10 5 4h14l2 6"/><path d="M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v9h14v-9"/><path d="M10 21v-5h4v5"/>',
    horas: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6M12 2v3"/>',
    salir: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 16l-4-4 4-4"/><path d="M6 12h10"/>',
    clave: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9"/><path d="m17 6 3 3"/>',
    salon: '<circle cx="12" cy="11" r="4"/><path d="M12 15v6M8 21h8"/><path d="M4 8v13M20 8v13M4 13h3M17 13h3"/>',
    mostrador: '<path d="M3 10h18v4H3z"/><path d="M5 14v7M19 14v7"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>',
    presupuestos: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M9 14h6M9 17h4"/><path d="M12 10.5v-1"/>',
    integraciones: '<rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/><circle cx="12" cy="16" r="1.5"/>',
    reseteo: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M10 9l4 4M14 9l-4 4"/>',
    online: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 18h4"/><path d="M9 8h6l-1 5h-4z"/>',
    delivery: '<path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>',
    cocina: '<path d="M6 13.9A4 4 0 0 1 7 6.1a5 5 0 0 1 10 0 4 4 0 0 1 1 7.8V21H6z"/><path d="M6 17h12"/>',
    caja: '<rect x="3" y="9" width="18" height="12" rx="2"/><path d="M7 9V5h10v4"/><path d="M3 15h18"/><circle cx="12" cy="18" r="1"/>',
    cuentas: '<path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/><circle cx="17" cy="17" r="3" fill="currentColor" stroke="none" opacity=".25"/>',
    ventas: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    gastos: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h3"/><circle cx="17.5" cy="16.5" r="4" fill="var(--bg,#fff)"/><path d="M17.5 14.5v4M15.5 16.5h4"/>',
    'ventas-producto': '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/><circle cx="16" cy="7" r="2"/>',
    informes: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 17v-3M12 17v-6M16 17v-2"/>',
    finanzas: '<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>',
    'ventas-semana': '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/><path d="M7 18v-3M11 18v-5M15 18v-2M19 18v-4" stroke-width="2.2"/>',
    'pos-config': '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  };
  const icono = (k) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[k] || ''}</svg>`;

  const NAV = [
    { sec: 'General' },
    { id: 'tablero', lbl: 'Tablero en vivo', ok: () => puede('tablero') },
    { id: 'avisos', lbl: 'Avisos en el panel', ok: () => puede('avisos') },
    { id: 'panel', lbl: 'Panel', ok: () => true },
    { id: 'stock', lbl: 'Stock por almacén', ok: () => puede('verStock') },
    { sec: 'Ventas (POS)', ok: () => ['posVender', 'posCobrar', 'posCaja', 'posCocina', 'posCuentas', 'posReportes', 'posConfig', 'presupuestos'].some(puede) },
    { id: 'salon', lbl: 'Salón', ok: () => puede('posVender') || puede('posCobrar') },
    { id: 'mostrador', lbl: 'Mostrador', ok: () => puede('posVender') },
    { id: 'delivery', lbl: 'Delivery', ok: () => puede('posVender') },
    { id: 'online', lbl: 'Pedidos online', ok: () => puede('posVender') },
    { id: 'cocina', lbl: 'Cocina / Barra', ok: () => puede('posCocina') },
    { id: 'caja', lbl: 'Caja', ok: () => puede('posCaja') },
    { id: 'cuentas', lbl: 'Cuentas corrientes', ok: () => puede('posCuentas') },
    { id: 'ventas', lbl: 'Ventas y reportes', ok: () => puede('posReportes') },
    { id: 'ventas-semana', lbl: 'Tablero semanal de ventas', ok: () => puede('ventasSemana') },
    { id: 'ventas-producto', lbl: 'Ventas por producto', ok: () => puede('tablero') },
    { id: 'informes', lbl: 'Informe semanal', ok: () => puede('informes') },
    { id: 'finanzas', lbl: 'Bancos y billeteras', ok: () => puede('finanzas') },
    { id: 'whatsapp', lbl: 'WhatsApp', ok: () => puede('whatsapp') },
    { id: 'reservas', lbl: 'Reservas', ok: () => puede('reservas') },
    { id: 'cartas', lbl: 'Cartas', ok: () => puede('posConfig') },
    { id: 'canillas', lbl: 'Canillas', ok: () => puede('canillas') },
    { id: 'presupuestos', lbl: 'Presupuestos de eventos', ok: () => puede('presupuestos') },
    { id: 'pos-config', lbl: 'Configuración del POS', ok: () => puede('posConfig') },
    { id: 'pedidos', lbl: 'Notas de pedido', ok: () => puede('verPedidos'), pill: true },
    { id: 'compras', lbl: 'Mis pedidos', ok: () => puede('portalProveedor'), pillOc: true },
    { sec: 'Compras', ok: () => puede('compras') || puede('verCompras') || puede('proveedores') },
    { id: 'kanban', lbl: 'Tablero de logística', ok: () => ['verPedidos', 'compras', 'verCompras'].some(puede) },
    { id: 'compras', lbl: 'Pedidos a proveedores', ok: () => puede('compras') || puede('verCompras'), pillOc: true },
    { id: 'gastos', lbl: 'Gastos', ok: () => puede('gastos') || puede('gastosBorrador'), pillGs: true },
    { id: 'proveedores', lbl: 'Proveedores', ok: () => puede('proveedores') },
    { sec: 'Operaciones', ok: () => ['recibir', 'transferir', 'consumir', 'ajustar', 'contar', 'checklist', 'checklistConfig', 'producir', 'verMovimientos'].some(puede) },
    { id: 'recepcion', lbl: 'Recepción', ok: () => puede('recibir') },
    { id: 'transferencia', lbl: 'Transferencia', ok: () => puede('transferir') },
    { id: 'consumo', lbl: 'Consumo', ok: () => puede('consumir') },
    { id: 'consumos-fudo', lbl: 'Consumos desde Fudo', ok: () => puede('consumir') || puede('verMovimientos'), pillCf: true },
    { id: 'produccion', lbl: 'Producción', ok: () => puede('producir') },
    { id: 'checklist', lbl: 'Checklist apertura / cierre', ok: () => puede('checklist') || puede('checklistConfig') },
    { id: 'conteo', lbl: 'Conteo de inventario', ok: () => puede('contar') || puede('ajustar') },
    { id: 'ajuste', lbl: 'Ajuste de inventario', ok: () => puede('ajustar') },
    { id: 'stock-texto', lbl: 'Stock desde texto', ok: () => puede('ajustar') || puede('recibir') || puede('consumir') },
    { id: 'movimientos', lbl: 'Movimientos', ok: () => puede('verMovimientos') },
    { sec: 'Personal', ok: () => S.user.rol !== 'PROVEEDOR' },
    { id: 'mis-solicitudes', lbl: 'Mis solicitudes', ok: () => puede('solicitudes'), pillSol: true },
    { id: 'mis-horas', lbl: 'Mis horas', ok: () => puede('misHoras') },
    { id: 'fichar', lbl: 'Fichar', ok: () => S.user.rol !== 'PROVEEDOR' && !puede('portalProveedor') },
    { id: 'mis-consumos', lbl: 'Mis consumos', ok: () => S.user.rol !== 'PROVEEDOR' },
    { id: 'mi-legajo', lbl: 'Mi legajo', ok: () => S.user.rol !== 'PROVEEDOR' },
    { id: 'mis-recibos', lbl: 'Mis recibos de sueldo', ok: () => S.user.rol !== 'PROVEEDOR' && (puede('misHoras') || puede('solicitudes') || puede('sueldos')) },
    { id: 'sueldos', lbl: 'Liquidación de sueldos', ok: () => puede('sueldos') },
    { id: 'legajos', lbl: 'Legajos del personal', ok: () => puede('legajos') },
    { id: 'postulaciones', lbl: 'Postulaciones', ok: () => puede('postulaciones') },
    { id: 'consumos-personal', lbl: 'Consumo del personal', ok: () => S.user.rol === 'ADMIN' || puede('verHoras') || puede('usuarios') },
    { id: 'solicitudes', lbl: 'Solicitudes del personal', ok: () => puede('gestionarSolicitudes'), pillSolG: true },
    { id: 'programacion', lbl: 'Programación', ok: () => puede('programacion') },
    { id: 'horas', lbl: 'Horas del personal', ok: () => puede('verHoras') },
    { sec: 'Parametrización', ok: () => puede('productos') || puede('almacenes') || puede('sucursales') || puede('notificaciones') || puede('usuarios') },
    { id: 'productos', lbl: 'Productos e ingredientes', ok: () => puede('productos') },
    { id: 'costos', lbl: 'Costos', ok: () => puede('costos') },
    { id: 'almacenes', lbl: 'Almacenes', ok: () => puede('almacenes') },
    { id: 'sucursales', lbl: 'Sucursales', ok: () => puede('sucursales') },
    { id: 'notificaciones', lbl: 'Notificaciones push', ok: () => puede('notificaciones') },
    { id: 'usuarios', lbl: 'Usuarios y roles', ok: () => puede('usuarios') },
    { id: 'integraciones', lbl: 'Integraciones y claves', ok: () => S.user.rol === 'ADMIN' },
    { id: 'reseteo', lbl: 'Reseteo de datos', ok: () => S.user.rol === 'ADMIN' },
    { sec: 'Clientes' },
    { id: 'coins', lbl: 'Vinilo Coins', ok: () => puede('coins') },
    { sec: 'Juegos' },
    { id: 'bolsa', lbl: 'Bolsa de tragos', ok: () => puede('juegos') },
    { id: 'pizzaiolo', lbl: 'Pizzaiolo (juego QR)', ok: () => puede('juegos') },
    { id: 'pong', lbl: 'Pong Pizza', ok: () => puede('juegos') },
    { id: 'hornos', lbl: 'Guerra de Hornos', ok: () => puede('juegos') },
    { id: 'laberinto', lbl: 'Laberinto', ok: () => puede('juegos') },
    { id: 'karts', lbl: 'Gran Premio Delivery', ok: () => puede('juegos') },
    { sec: 'Ayuda' },
    { id: 'manuales', lbl: 'Manuales', ok: () => true },
  ];

  // Descripción corta de cada módulo para el panel de inicio
  const DESC = {
    tablero: 'Ventas, mesas y comensales del día en vivo', avisos: 'Mensajes para el equipo en el panel', panel: 'Tus tareas y pendientes del día', stock: 'Cuánto hay de cada producto en cada almacén',
    salon: 'Plano de mesas y toma de pedidos', mostrador: 'Ventas rápidas en la barra', delivery: 'Pedidos para enviar y su recorrido', online: 'Pedidos que hacen los clientes desde la web',
    cocina: 'Comandas para cocina y barra', caja: 'Apertura, movimientos y cierre de caja', cuentas: 'Clientes y saldos en cuenta corriente', ventas: 'Historial, reportes y comprobantes', 'ventas-semana': 'Los dos locales por día y tipo de cobro, semana a semana', 'ventas-producto': 'Unidades vendidas y promedio por día de cada producto y categoría', whatsapp: 'El agente contesta a los clientes: carta, reservas y pedidos', informes: 'El agente analiza la semana de los dos locales y propone mejoras', finanzas: 'Movimientos de bancos y Mercado Pago, saldos y en qué se fue la plata',
    reservas: 'Agenda de reservas y eventos, y la página web', cartas: 'Agrupá productos por local: salón, delivery, mediodía…', canillas: 'Barriles, litros que quedan y rendimiento', presupuestos: 'Menús por persona para eventos', 'pos-config': 'Mesas, precios, impresoras y facturación', pedidos: 'Pedidos internos entre almacenes', compras: 'Órdenes de compra a proveedores',
    gastos: 'Foto del ticket: se carga en Fudo o queda como borrador', kanban: 'Kanban: notas de pedido, compras y tareas por columnas', fichar: 'Entrada y salida con el QR del local', proveedores: 'Datos y contactos de proveedores', recepcion: 'Ingreso de mercadería', transferencia: 'Pasar mercadería entre almacenes', consumo: 'Registrar lo que se usa', 'consumos-fudo': 'Descontar stock con las ventas de Fudo',
    produccion: 'Elaborar productos con su receta', checklist: 'Controles de apertura y cierre', conteo: 'Contar el inventario', ajuste: 'Corregir el stock', 'stock-texto': 'Actualizar stock pegando una lista',
    movimientos: 'Todo lo que entró y salió', 'mis-solicitudes': 'Adelantos, vacaciones y licencias', 'mis-horas': 'Tus fichadas y horas', 'mis-consumos': 'Lo que consumiste en el local', 'mis-recibos': 'Tus liquidaciones de sueldo', 'mi-legajo': 'Tus datos, contacto de emergencia y documentos', legajos: 'Datos y documentos de todo el personal', postulaciones: 'CV que llegan desde «Trabajá con nosotros»', sueldos: 'Horas, sueldos, adelantos y consumos: liquidar y pagar',
    'consumos-personal': 'Consumos del equipo', solicitudes: 'Pedidos del personal para aprobar', programacion: 'Turnos y calendario del equipo', horas: 'Fichadas y horas del equipo',
    productos: 'Maestro, categorías y subcategorías', costos: 'Costo de ingredientes, fichas y costo %', almacenes: 'Depósitos y barras', sucursales: 'Los locales', notificaciones: 'Avisos programados al celular', usuarios: 'Accesos y permisos',
    integraciones: 'Claves de Fudo, reloj, Mercado Pago, WhatsApp, ARCA e IA', reseteo: 'Borrar datos con respaldo', coins: 'Programa de puntos de clientes', bolsa: 'Precios de tragos que suben y bajan', pizzaiolo: 'Juego con QR en las mesas', pong: 'Juego para la pantalla',
    hornos: 'Juego para la pantalla', laberinto: 'Juego para la pantalla', karts: 'Carreras con el celular', manuales: 'Cómo se usa cada parte',
  };
  const pillHtml = (n) => `${n.pill ? '<span class="pill pill-ped" hidden></span>' : ''}${n.pillOc ? '<span class="pill pill-oc" hidden></span>' : ''}${n.pillCf ? '<span class="pill pill-cf" hidden></span>' : ''}${n.pillSolG ? '<span class="pill pill-solg" hidden></span>' : ''}${n.pillGs ? '<span class="pill pill-gs" hidden></span>' : ''}`;
  function navVisible() { return NAV.filter((n) => !n.ok || n.ok()).filter((n, i, arr) => !n.sec || (arr[i + 1] && !arr[i + 1].sec)); }
  const salir = async () => { try { await api('/api/logout', { method: 'POST' }); } catch (_) { /* igual salimos */ } logout(); };

  // ---------- Modo Navidad: nieve, guirnalda de luces, gorro de Papá Noel y saludo en el inicio ----------
  // Se prende solo del 1 de diciembre al 6 de enero; cada uno lo puede apagar o prender con el 🎄 del encabezado.
  const Navidad = (() => {
    const CLAVE = 'vinilo_navidad', JUEGOS = ['pizzaiolo', 'pong', 'hornos', 'laberinto', 'karts', 'bolsa'];
    const temporada = () => { const d = new Date(), m = d.getMonth(), dia = d.getDate(); return (m === 11) || (m === 0 && dia <= 6); };
    const activo = () => { let v = null; try { v = localStorage.getItem(CLAVE); } catch (_) { /* nada */ } return v === '1' || (v !== '0' && temporada()); };
    const quieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let cv = null, raf = 0, copos = [], vistaActual = 'inicio';
    function nieve() {
      if (cv) return;
      cv = document.createElement('canvas'); cv.className = 'xmas-nieve'; cv.setAttribute('aria-hidden', 'true'); document.body.appendChild(cv);
      const g = cv.getContext('2d');
      const medir = () => { cv.width = innerWidth; cv.height = innerHeight; const n = Math.round(Math.min(90, innerWidth / 16)); copos = Array.from({ length: n }, () => nuevo(true)); };
      const nuevo = (cualquiera) => ({ x: Math.random() * innerWidth, y: cualquiera ? Math.random() * innerHeight : -10, r: 1 + Math.random() * 2.6, v: 0.35 + Math.random() * 0.9, f: Math.random() * 6.28, a: 0.45 + Math.random() * 0.45 });
      medir(); window.addEventListener('resize', medir);
      const paso = () => {
        raf = requestAnimationFrame(paso);
        if (document.hidden || cv.hidden) return;
        g.clearRect(0, 0, cv.width, cv.height);
        for (const c of copos) { c.y += c.v; c.f += 0.012; c.x += Math.sin(c.f) * 0.35; if (c.y > cv.height + 6) Object.assign(c, nuevo(false));
          g.globalAlpha = c.a; g.fillStyle = '#b9cde6'; g.beginPath(); g.arc(c.x, c.y, c.r + 0.8, 0, 6.29); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(c.x, c.y, c.r, 0, 6.29); g.fill(); }
        g.globalAlpha = 1;
      };
      if (quieto()) { cv.hidden = true; return; }
      paso();
    }
    function sacarNieve() { if (!cv) return; cancelAnimationFrame(raf); cv.remove(); cv = null; }
    function guirnalda() {
      const hd = $('.hd'); if (!hd || $('.xmas-luces', hd)) return;
      const n = Math.ceil(innerWidth / 34) + 2;
      hd.insertAdjacentHTML('beforeend', `<div class="xmas-luces" aria-hidden="true"><svg preserveAspectRatio="none" viewBox="0 0 100 10"><path d="M0 2 Q 2.5 7 5 2 T 10 2 T 15 2 T 20 2 T 25 2 T 30 2 T 35 2 T 40 2 T 45 2 T 50 2 T 55 2 T 60 2 T 65 2 T 70 2 T 75 2 T 80 2 T 85 2 T 90 2 T 95 2 T 100 2" fill="none" stroke="#2b5d34" stroke-width=".5" vector-effect="non-scaling-stroke"/></svg>${Array.from({ length: n }, (_, i) => `<i style="left:${(i + 0.5) * 34}px;animation-delay:${(i % 5) * 0.37}s" class="c${i % 4}"></i>`).join('')}</div>`);
      const gato = $('.hd-brand .logo-gato'); if (gato && !$('.xmas-gorro', gato)) gato.insertAdjacentHTML('beforeend', '<svg class="xmas-gorro" viewBox="0 0 40 34" aria-hidden="true"><path d="M5 26 C 9 10, 20 3, 31 6 C 27 9, 26 14, 33 22 Z" fill="#d42a26"/><path d="M31 6 C 29 8 28 12 33 22" fill="#b31d1a"/><rect x="2" y="23" width="32" height="8" rx="4" fill="#fff"/><circle cx="33" cy="6" r="4.5" fill="#fff"/></svg>');
    }
    function sacarGuirnalda() { $$('.xmas-luces, .xmas-gorro').forEach((x) => x.remove()); }
    const faltan = (mes, dia) => { const h = new Date(); h.setHours(0, 0, 0, 0); let f = new Date(h.getFullYear(), mes, dia); if (f < h) f = new Date(h.getFullYear() + 1, mes, dia); return Math.round((f - h) / 864e5); };
    // Carga la animación del Galpón (solo cuando se muestra el saludo)
    function conAnim(fn) {
      if (window.GalponAnim) return fn();
      let sc = document.getElementById('galpon-anim-js');
      if (!sc) { sc = document.createElement('script'); sc.id = 'galpon-anim-js'; sc.src = '/navidad-anim.js?v=4'; document.head.appendChild(sc); }
      sc.addEventListener('load', () => fn(), { once: true });
    }
    function saludo(main) {
      if (!main || $('.xmas-banner', main)) return;
      const cab = $('.ini-cab', main); if (!cab) return;
      const nav = faltan(11, 24), anio = faltan(0, 1);
      const linea = nav === 0 ? '¡Hoy es Nochebuena! Que sea una gran noche en los dos locales.' : nav <= 31 && nav < anio ? `Faltan <b>${nav}</b> ${nav === 1 ? 'día' : 'días'} para Nochebuena y <b>${anio}</b> para Año Nuevo.` : anio === 0 ? '¡Feliz Año Nuevo!' : `Faltan <b>${anio}</b> ${anio === 1 ? 'día' : 'días'} para Año Nuevo.`;
      cab.insertAdjacentHTML('afterend', `<div class="xmas-banner xmas-anim"><canvas class="xa-cv" width="1280" height="788" role="img" aria-label="Ilustraciones animadas de Galpón Vinilo y Vinilo Bar en Navidad, que se van alternando: luces que titilan, gente brindando y el clima que cambia"></canvas>
        <div class="xa-txt"><b>¡Felices fiestas, ${esc(String(S.user.nombre || '').split(' ')[0])}!</b><p>${linea} Gracias por todo este año 🍕🍺</p></div>
        <button class="xa-ver" title="Ver la animación en grande">⤢ Ver en grande</button><button class="xmas-x" aria-label="Ocultar el saludo" title="Ocultar">✕</button></div>`);
      const ban = $('.xmas-banner', main);
      $('.xmas-x', ban).onclick = () => { ban.remove(); try { sessionStorage.setItem('vinilo_navidad_saludo', '0'); } catch (_) { /* nada */ } };
      conAnim(() => window.GalponAnim.montar($('.xa-cv', ban)));
      $('.xa-ver', ban).onclick = () => {
        const m = modal(`<div class="xa-grande"><canvas class="xa-cv2" width="1280" height="788" role="img" aria-label="Ilustraciones animadas de los locales en Navidad"></canvas>
          <div class="xa-clima" role="group" aria-label="Local">${[['alternar', 'Los dos (alternando)'], ['0', 'Galpón Vinilo'], ['1', 'Vinilo Bar']].map(([k, t], i) => `<button class="vp-cat ${i ? '' : 'on'}" data-e="${k}" aria-pressed="${!i}">${t}</button>`).join('')}</div>
          <div class="xa-clima" role="group" aria-label="Clima">${[['auto', 'Automático'], ['calma', 'Despejado'], ['viento', 'Viento'], ['lluvia', 'Lluvia']].map(([k, t], i) => `<button class="vp-cat ${i ? '' : 'on'}" data-m="${k}" aria-pressed="${!i}">${t}</button>`).join('')}<span class="spacer"></span><button class="btn sec sm" data-close>Cerrar</button></div></div>`, { wide: true });
        conAnim(() => { const an = window.GalponAnim.montar($('.xa-cv2', m), { etiqueta: true });
          $$('.xa-clima [data-m]', m).forEach((bt) => (bt.onclick = () => { an.modo(bt.dataset.m); $$('.xa-clima [data-m]', m).forEach((x) => { x.classList.toggle('on', x === bt); x.setAttribute('aria-pressed', String(x === bt)); }); }));
          $$('.xa-clima [data-e]', m).forEach((bt) => (bt.onclick = () => { an.escena(bt.dataset.e === 'alternar' ? 'alternar' : Number(bt.dataset.e)); $$('.xa-clima [data-e]', m).forEach((x) => { x.classList.toggle('on', x === bt); x.setAttribute('aria-pressed', String(x === bt)); }); })); });
      };
    }
    function aplicar() {
      const on = activo();
      document.body.classList.toggle('navidad', on);
      const b = $('#hd-xmas'); if (b) { b.setAttribute('aria-pressed', String(on)); b.title = on ? 'Apagar el modo Navidad' : 'Prender el modo Navidad'; b.classList.toggle('on', on); }
      if (on) { guirnalda(); nieve(); if (cv) cv.hidden = quieto() || JUEGOS.includes(vistaActual); } else { sacarNieve(); sacarGuirnalda(); $$('.xmas-banner').forEach((x) => x.remove()); }
    }
    return {
      montar() { const b = $('#hd-xmas'); if (b) b.onclick = () => { const on = !activo(); try { localStorage.setItem(CLAVE, on ? '1' : '0'); } catch (_) { /* nada */ } aplicar(); if (on && vistaActual === 'inicio') saludo($('#main')); toast(on ? '🎄 Modo Navidad prendido' : 'Modo Navidad apagado'); }; aplicar(); },
      vista(view, main) { vistaActual = view; if (cv) cv.hidden = quieto() || JUEGOS.includes(view); let oculto = false; try { oculto = sessionStorage.getItem('vinilo_navidad_saludo') === '0'; } catch (_) { /* nada */ } if (activo() && view === 'inicio' && !oculto) saludo(main); },
    };
  })();

  function renderShell() {
    const iniciales = String(S.user.nombre || '?').split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
    $('#app').innerHTML = `
      <header class="hd">
        <a class="hd-brand" href="#/inicio" title="Inicio"><span class="logo-tile sm"><img src="/logo.png" alt="El Galpón"></span><span class="logo-gato sm"><img src="/gato.png" alt="Vinilo Bar"></span><b>VINILO</b></a>
        <nav class="hd-mod" id="hd-mod" aria-live="polite"></nav>
        <span class="hd-esp"></span>
        <button class="hd-xmas" id="hd-xmas" title="Modo Navidad" aria-label="Modo Navidad" aria-pressed="false">🎄</button>
        <a class="hd-home" id="hd-home" href="#/inicio">${icono('panel')}<span>Inicio</span></a>
        <button class="hd-user" id="user-btn" aria-label="Mi cuenta"><i>${esc(iniciales)}</i><span><b>${esc(S.user.nombre)}</b><small>${esc(S.user.rol_nombre || ROL_LBL[S.user.rol] || S.user.rol)}${S.user.proveedor ? ' · ' + esc(S.user.proveedor) : ''}</small></span></button>
      </header>
      <main id="main"></main>`;
    document.body.classList.remove('arbol-fijo'); const ar0 = $('#arbol-raiz'); if (ar0) ar0.remove();
    $('#user-btn').onclick = () => {
      const m = modal(`<h2>${esc(S.user.nombre)}</h2><p class="sub" style="margin-top:-6px">${esc(S.user.rol_nombre || S.user.rol)} · usuario <b>${esc(S.user.username)}</b></p>
        <div class="form-actions" style="justify-content:stretch;flex-direction:column;gap:10px">
          <button class="btn" id="um-pwd" style="width:100%">Cambiar contraseña</button>
          <button class="btn sec" id="um-push" style="width:100%">🔔 Notificaciones en este dispositivo</button>
          <button class="btn sec" id="um-wa" style="width:100%">📱 Mi WhatsApp para avisos</button>
          <button class="btn sec" id="um-out" style="width:100%">Salir</button>
          <button class="btn ghost" data-close style="width:100%">Cerrar</button></div>`);
      $('#um-pwd', m).onclick = () => { closeModal(); cambiarPassword(); };
      $('#um-wa', m).onclick = () => { closeModal(); miWhatsapp(); };
      $('#um-push', m).onclick = () => { closeModal(); misNotificaciones(); };
      $('#um-out', m).onclick = salir;
    };
  }
  // ---------- Panel de inicio: todos los módulos como tarjetas ----------


  async function actualizarPill() {
    const hay = (k) => !!document.querySelector('.pill-' + k);
    const poner = (k, n) => document.querySelectorAll('.pill-' + k).forEach((p) => { p.textContent = n; p.hidden = !n; });
    try {
      if (hay('ped') && puede('verPedidos')) poner('ped', (await api('/api/pedidos?estado=PENDIENTE')).length);
      if (hay('solg')) { const r = await api('/api/solicitudes?todas=1&estado=PENDIENTE'); poner('solg', r.solicitudes.filter((x) => x.usuario_id !== S.user.id).length); }
      if (hay('cf') && puede('consumir')) { const cf = await api('/api/consumos-fudo'); poner('cf', cf.importaciones.filter((i) => i.estado === 'BORRADOR').length); }
      if (hay('gs') && puede('gastos')) poner('gs', (await api('/api/gastos/pendientes')).borradores);
      if (hay('oc')) {
        // Proveedor: pedidos confirmados por entregar · Receptor: por recibir · Compras: borradores por confirmar
        const ocs = await api('/api/oc?estado=ABIERTAS');
        poner('oc', ocs.filter((o) => (puede('compras') ? o.estado === 'BORRADOR' : ['CONFIRMADA', 'PARCIAL'].includes(o.estado))).length);
      }
    } catch (_) { /* ignore */ }
  }

  const VIEWS = {};
  // Áreas del inicio: agrupan los módulos para no mostrar todo junto
  // Áreas → grupos → módulos (el menú en cascada sale de acá)
  const AREAS = [
    { id: 'ventas', lbl: 'Ventas', ico: 'salon', desc: 'Atención, reservas, caja y cartas', grupos: [
      ['Atender', ['salon', 'mostrador', 'delivery', 'online', 'cocina']],
      ['Clientes por WhatsApp', ['whatsapp']],
      ['Reservas y eventos', ['reservas', 'presupuestos']],
      ['Caja y cobros', ['caja', 'cuentas']],
      ['Carta y canillas', ['cartas', 'canillas']],
      ['Reportes y ajustes', ['ventas', 'pos-config']]] },
    { id: 'logistica', lbl: 'Logística', ico: 'stock', desc: 'Tablero, stock, movimientos y productos', grupos: [
      ['Tablero', ['kanban']],
      ['Stock', ['stock', 'movimientos', 'conteo', 'ajuste', 'stock-texto']],
      ['Mover mercadería', ['pedidos', 'transferencia', 'recepcion', 'consumo', 'produccion', 'consumos-fudo']],
      ['Productos y almacenes', ['productos', 'costos', 'almacenes']]] },
    { id: 'compras', lbl: 'Compras', ico: 'compras', desc: 'Proveedores, pedidos y gastos', grupos: [
      ['Proveedores', ['compras', 'proveedores']],
      ['Gastos', ['gastos']]] },
    { id: 'personal', lbl: 'Personal', ico: 'programacion', desc: 'Lo tuyo, el local y el equipo', grupos: [
      ['Lo mío', ['mis-horas', 'fichar', 'mis-solicitudes', 'mis-consumos', 'mis-recibos', 'mi-legajo']],
      ['En el local', ['checklist', 'programacion']],
      ['El equipo', ['horas', 'solicitudes', 'consumos-personal', 'sueldos', 'legajos', 'postulaciones']]] },
    { id: 'gestion', lbl: 'Gestión', ico: 'tablero', desc: 'Informe semanal, tableros, ventas, bancos y avisos', grupos: [
      ['Informe del agente', ['informes']],
      ['Tableros', ['tablero', 'ventas-semana', 'ventas-producto']],
      ['Finanzas', ['finanzas']],
      ['Comunicación', ['avisos']]] },
    { id: 'clientes', lbl: 'Clientes y juegos', ico: 'coins', desc: 'Vinilo Coins y juegos para las pantallas', grupos: [
      ['Vinilo Coins', ['coins', 'bolsa']],
      ['Juegos', ['pizzaiolo', 'pong', 'hornos', 'laberinto', 'karts']]] },
    { id: 'config', lbl: 'Configuración', ico: 'usuarios', desc: 'Usuarios, locales, avisos y ayuda', grupos: [
      ['La empresa', ['sucursales', 'usuarios', 'notificaciones', 'integraciones', 'reseteo']],
      ['Ayuda', ['manuales']]] },
  ].map((x) => ({ ...x, mods: x.grupos.flatMap(([, m]) => m) }));
  const areaDe = (id) => AREAS.find((x) => x.mods.includes(id));
  function areasVisibles() {
    const vis = NAV.filter((n) => n.id && (!n.ok || n.ok()));
    const de = (ids) => ids.map((m) => vis.find((n) => n.id === m)).filter(Boolean);
    return AREAS.map((x) => ({ ...x, items: de(x.mods), grupos: x.grupos.map(([lbl, ids]) => ({ lbl, items: de(ids) })).filter((g) => g.items.length) })).filter((x) => x.items.length);
  }
  const sinAcento = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const tarjetaMod = (n, area) => `<a class="ini-mod" href="#/${n.id}" data-t="${esc(sinAcento(n.lbl + ' ' + (DESC[n.id] || '') + ' ' + (area ? area.lbl : '')))}"><span class="ini-ico">${icono(n.id)}</span><span class="ini-txt"><b>${esc(n.lbl)}</b>${DESC[n.id] ? `<small>${esc(DESC[n.id])}</small>` : ''}</span>${pillHtml(n)}</a>`;
  // Menú en cascada: área → grupo → módulo
  const CAS_K = 'vinilo_cascada';
  const casAbiertas = () => { try { return new Set(JSON.parse(localStorage.getItem(CAS_K) || '[]')); } catch (_) { return new Set(); } };
  const casGuardar = (set) => { try { localStorage.setItem(CAS_K, JSON.stringify([...set])); } catch (_) { /* nada */ } };
  const casMod = (n) => `<a class="cas-m" href="#/${n.id}"><span class="cas-mi">${icono(n.id)}</span><span class="cas-mt"><b>${esc(n.lbl)}</b>${DESC[n.id] ? `<small>${esc(DESC[n.id])}</small>` : ''}</span>${pillHtml(n)}</a>`;
  function cascadaHTML(areas, abiertas, { compacta = false } = {}) {
    return areas.map((x) => `<section class="cas-a ${abiertas.has(x.id) ? 'open' : ''}" data-area="${x.id}">
      <button class="cas-h" aria-expanded="${abiertas.has(x.id)}"><span class="ini-ico">${icono(x.ico)}</span><span class="cas-ht"><b>${esc(x.lbl)}</b>${compacta ? '' : `<small>${esc(x.desc)}</small>`}</span>
        <span class="cas-n">${x.items.length}</span>${x.items.map(pillHtml).join('')}<span class="cas-chev" aria-hidden="true">›</span></button>
      <div class="cas-b">${x.grupos.map((g) => `<div class="cas-g">${x.grupos.length > 1 ? `<h4>${esc(g.lbl)}</h4>` : ''}<div class="cas-l">${g.items.map(casMod).join('')}</div></div>`).join('')}</div>
    </section>`).join('');
  }
  function activarCascada(raiz, { unaSola = false, guardar = true } = {}) {
    $$('.cas-h', raiz).forEach((b) => (b.onclick = () => {
      const sec = b.closest('.cas-a'), abrir = !sec.classList.contains('open');
      if (unaSola) $$('.cas-a.open', raiz).forEach((o) => { if (o !== sec) { o.classList.remove('open'); $('.cas-h', o).setAttribute('aria-expanded', 'false'); } });
      sec.classList.toggle('open', abrir); b.setAttribute('aria-expanded', String(abrir));
      if (guardar) { const set = new Set($$('.cas-a.open', raiz).map((o) => o.dataset.area)); casGuardar(set); }
      if (abrir && unaSola) setTimeout(() => sec.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
    }));
  }
  // Menú en árbol a la derecha: área → grupo → módulo. En la compu se puede dejar fijo (📌).
  const ARB_K = 'vinilo_arbol', ARB_FIJO = 'vinilo_arbol_fijo2';
  const arbAbiertos = () => { try { return new Set(JSON.parse(localStorage.getItem(ARB_K) || '[]')); } catch (_) { return new Set(); } };
  const arbFijoPref = () => { try { const v = localStorage.getItem(ARB_FIJO); return v === null ? true : v === '1'; } catch (_) { return true; } };
  const arbAncho = () => window.matchMedia('(min-width: 900px)').matches;
  const moduloActual = () => (location.hash.replace(/^#\/?/, '') || 'inicio').split('?')[0];
  function arbolHTML(areas, abiertos, act) {
    const nodo = (k, cls, titulo, hijos, extra = '') => `<li class="arb-${cls} ${abiertos.has(k) ? 'open' : ''}" data-k="${esc(k)}"><button class="arb-n" aria-expanded="${abiertos.has(k)}"><span class="arb-fl" aria-hidden="true"></span>${titulo}${extra}</button><ul>${hijos}</ul></li>`;
    return `<ul class="arb">${areas.map((x) => nodo(x.id, 'a', `<span class="arb-ico">${icono(x.ico)}</span><b>${esc(x.lbl)}</b>`,
      x.grupos.map((g) => {
        const hojas = g.items.map((n) => `<li class="arb-h"><a href="#/${n.id}" class="${n.id === act ? 'on' : ''}" data-t="${esc(sinAcento(n.lbl + ' ' + g.lbl + ' ' + x.lbl + ' ' + (DESC[n.id] || '')))}"><span class="arb-ico sm">${icono(n.id)}</span><span>${esc(n.lbl)}</span>${pillHtml(n)}</a></li>`).join('');
        return x.grupos.length > 1 ? nodo(`${x.id}/${g.lbl}`, 'g', `<span>${esc(g.lbl)}</span>`, hojas) : hojas;
      }).join(''), x.items.map(pillHtml).join(''))).join('')}</ul>`;
  }
  function pintarArbol() {
    const el = $('#arbol'); if (!el) return;
    const areas = areasVisibles(), act = moduloActual(), abiertos = arbAbiertos();
    // abre el camino hasta el módulo actual
    areas.forEach((x) => x.grupos.forEach((g) => { if (g.items.some((n) => n.id === act)) { abiertos.add(x.id); abiertos.add(`${x.id}/${g.lbl}`); } }));
    $('#arb-l', el).innerHTML = arbolHTML(areas, abiertos, act);
    activarRamas(el);
    $$('.arb-h a', el).forEach((a) => (a.onclick = () => { if (!el.classList.contains('fijo')) setTimeout(cerrarMenuCascada, 0); }));
    const q = $('#arb-q', el); if (q.value) filtrarArbol(q.value);
    actualizarPill();
  }
  // Abrir y cerrar ramas (se recuerda cuáles quedaron abiertas)
  function activarRamas(el) {
    $$('.arb-n', el).forEach((b) => (b.onclick = () => {
      const li = b.parentElement, abrir = !li.classList.contains('open');
      li.classList.toggle('open', abrir); b.setAttribute('aria-expanded', String(abrir));
      const set = arbAbiertos(); if (abrir) set.add(li.dataset.k); else set.delete(li.dataset.k);
      try { localStorage.setItem(ARB_K, JSON.stringify([...set])); } catch (_) { /* nada */ }
    }));
  }
  function filtrarArbol(txt) {
    const el = $('#arbol'), t = sinAcento(String(txt || '').trim());
    el.classList.toggle('buscando', !!t);
    $$('.arb-h', el).forEach((li) => { li.hidden = !!t && !$('a', li).dataset.t.includes(t); });
    $$('.arb-g, .arb-a', el).forEach((li) => { const hay = !t || $$('.arb-h', li).some((h) => !h.hidden); li.hidden = !hay; li.classList.toggle('busq', !!t && hay); });
  }
  function abrirMenuCascada(fijo = false) {
    if ($('#arbol')) { if (!$('#arbol').classList.contains('fijo')) cerrarMenuCascada(); else $('#arb-q').focus(); return; }
    if (!areasVisibles().length) return;
    const el = document.createElement('div'); el.id = 'arbol-raiz';
    el.innerHTML = `<div class="arb-fondo" id="arb-fondo"></div><aside class="arbol ${fijo ? 'fijo' : ''}" id="arbol" aria-label="Menú">
      <div class="arb-cab"><b>Menú</b><span class="arb-esp"></span>
        <button class="arb-btn arb-pin" id="arb-pin" title="Dejar el menú fijo a la derecha" aria-pressed="${fijo}">📌</button>
        <button class="arb-btn" id="arb-x" title="Cerrar" aria-label="Cerrar">✕</button></div>
      <div class="arb-busca"><input id="arb-q" placeholder="Buscar en el menú…" autocomplete="off" aria-label="Buscar en el menú"></div>
      <nav id="arb-l" class="arb-l"></nav>
      <div class="arb-pie"><a href="#/inicio">${icono('panel')}Inicio</a><button class="arb-btn arb-todo" id="arb-col" title="Cerrar todas las ramas">⊟ Contraer</button></div>
    </aside>`;
    document.body.appendChild(el);
    document.body.classList.toggle('arbol-fijo', fijo);
    pintarArbol();
    const a = $('#arbol');
    $('#arb-fondo').onclick = cerrarMenuCascada;
    $('#arb-x').onclick = () => cerrarMenuCascada(true);
    $('#arb-pin').onclick = () => {
      const f = !a.classList.contains('fijo'); a.classList.toggle('fijo', f); document.body.classList.toggle('arbol-fijo', f);
      $('#arb-pin').setAttribute('aria-pressed', String(f)); try { localStorage.setItem(ARB_FIJO, f ? '1' : '0'); } catch (_) { /* nada */ }
      toast(f ? '📌 El menú queda fijo a la derecha' : 'El menú se cierra al elegir un módulo');
    };
    $('#arb-col').onclick = () => { try { localStorage.setItem(ARB_K, '[]'); } catch (_) { /* nada */ } $$('.arb .open', a).forEach((li) => li.classList.remove('open')); };
    $('#arb-q').oninput = (e) => filtrarArbol(e.target.value);
    $('#arb-q').onkeydown = (e) => { if (e.key === 'Enter') { const h = $$('.arb-h', a).find((li) => !li.hidden); if (h) location.hash = $('a', h).getAttribute('href'); } };
    if (!fijo) { requestAnimationFrame(() => a.classList.add('vis')); setTimeout(() => $('#arb-q').focus({ preventScroll: true }), 120); document.addEventListener('keydown', escMenuCascada); }
    else a.classList.add('vis');
    const b = $('#hd-menu'); if (b) b.setAttribute('aria-expanded', 'true');
  }
  function escMenuCascada(e) { if (e.key === 'Escape') cerrarMenuCascada(); }
  function cerrarMenuCascada(forzar = false) {
    const r = $('#arbol-raiz'); if (!r) return;
    if ($('#arbol').classList.contains('fijo') && forzar !== true) return;
    document.body.classList.remove('arbol-fijo');
    r.remove(); document.removeEventListener('keydown', escMenuCascada);
    const b = $('#hd-menu'); if (b) b.setAttribute('aria-expanded', 'false');
  }
  // al navegar: si está fijo se actualiza la rama marcada; si no, se cierra
  window.addEventListener('hashchange', () => { const a = $('#arbol'); if (a && a.classList.contains('fijo')) pintarArbol(); else cerrarMenuCascada(); });
  window.addEventListener('resize', () => { const a = $('#arbol'); if (a && a.classList.contains('fijo') && !arbAncho()) cerrarMenuCascada(true); });
  // en la compu, si el usuario lo dejó fijo, aparece solo al entrar
  function montarArbolFijo() { if (S.user && arbAncho() && arbFijoPref() && !$('#arbol') && areasVisibles().length) abrirMenuCascada(true); }

  VIEWS.inicio = async (main) => {
    const areas = areasVisibles();
    const aid = (location.hash.match(/[?&]a=([\w-]+)/) || [])[1];
    const area = areas.find((x) => x.id === aid);
    if (area) {
      main.innerHTML = `<div class="ini"><div class="ini-cab"><div><a class="ini-volver" href="#/inicio">← Inicio</a><h1>${esc(area.lbl)}</h1><p class="sub">${esc(area.desc)}</p></div></div>
        ${area.grupos.map((g) => `<div class="ini-sec">${area.grupos.length > 1 ? `<h2>${esc(g.lbl)}</h2>` : ''}<div class="ini-grid" data-area="${area.id}">${g.items.map((n) => tarjetaMod(n, area)).join('')}</div></div>`).join('')}</div>`;
      return;
    }
    // Un área con un solo módulo abre el módulo directo
    const hora = new Date().getHours(), saludo = hora < 13 ? 'Buen día' : hora < 20 ? 'Buenas tardes' : 'Buenas noches';
    const hoy = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    const todos = areas.flatMap((x) => x.items.map((n) => ({ n, x })));
    main.innerHTML = `<div class="ini">
      <div class="ini-cab"><div><h1>${saludo}, ${esc(String(S.user.nombre || '').split(' ')[0])}</h1><p class="sub">${hoy.charAt(0).toUpperCase() + hoy.slice(1)} · ¿Qué querés hacer?</p></div>
        <div class="ini-busca"><input id="ini-q" placeholder="Buscar módulo…" autocomplete="off" aria-label="Buscar módulo"></div></div>
      <div class="ini-areas" id="ini-areas">${areas.map((x) => `<a class="ini-area" data-area="${x.id}" href="${x.items.length === 1 ? `#/${x.items[0].id}` : x.id === 'logistica' && x.items.some((n) => n.id === 'kanban') ? '#/kanban' : `#/inicio?a=${x.id}`}">
        <span class="ini-ico">${icono(x.ico)}</span><span class="ini-txt"><b>${esc(x.lbl)}</b><small>${esc(x.desc)}</small></span>
        ${x.items.map(pillHtml).join('')}</a>`).join('')}</div>
      <div class="ini-grid" id="ini-res" hidden>${todos.map(({ n, x }) => tarjetaMod(n, x)).join('')}</div>
      <p class="muted ini-vacio" id="ini-vacio" hidden>No hay módulos con ese nombre.</p>
      <div class="ini-panel" id="ini-panel"><p class="muted">Cargando pendientes…</p></div></div>`;
    VIEWS.panel($('#ini-panel'), true).catch((e) => { const el = $('#ini-panel'); if (el) el.innerHTML = `<p class="muted">No se pudieron cargar los pendientes: ${esc(e.message)}</p>`; });
    const q = $('#ini-q');
    q.oninput = () => {
      const t = sinAcento(q.value.trim());
      $('#ini-areas').hidden = !!t; $('#ini-res').hidden = !t; $('#ini-panel').hidden = !!t;
      let vis = 0;
      $$('#ini-res .ini-mod').forEach((a) => { const ok = !!t && a.dataset.t.includes(t); a.hidden = !ok; if (ok) vis++; });
      $('#ini-vacio').hidden = !t || !!vis;
    };
    q.onkeydown = (e) => { if (e.key === 'Enter') { const a = $$('#ini-res .ini-mod').find((x) => !x.hidden); if (a) location.hash = a.getAttribute('href'); } };
    if (window.matchMedia('(min-width: 900px)').matches) setTimeout(() => q.focus({ preventScroll: true }), 50);
  };
 async function router() {
    if (!S.user) return;
    closeModal();
    const id = (location.hash.replace(/^#\/?/, '') || 'inicio').split('?')[0];
    const nav = NAV.find((n) => n.id === id && (!n.ok || n.ok()));
    const view = nav ? id : 'inicio';
    document.body.classList.toggle('contando', (view === 'conteo' && /[?&]id=/.test(location.hash)) || (view === 'checklist' && /[?&]r=/.test(location.hash)));
    const hm = $('#hd-mod');
    if (hm) {
      const ar = view === 'inicio' ? AREAS.find((x) => x.id === (location.hash.match(/[?&]a=([\w-]+)/) || [])[1]) : areaDe(view);
      const multi = ar && areasVisibles().some((x) => x.id === ar.id && x.items.length > 1);
      hm.innerHTML = view === 'inicio'
        ? (ar ? `<a href="#/inicio">Inicio</a><span>›</span><b>${icono(ar.ico)}${esc(ar.lbl)}</b>` : '')
        : `<a href="#/inicio">Inicio</a><span>›</span>${multi ? `<a href="#/inicio?a=${ar.id}">${esc(ar.lbl)}</a><span>›</span>` : ''}<b>${icono(view)}${esc(nav ? nav.lbl : '')}</b>`;
    }
    document.body.classList.toggle('en-inicio', view === 'inicio' && !/[?&]a=/.test(location.hash));
    window.scrollTo(0, 0);
    const main = $('#main');
    main.innerHTML = '<p class="muted">Cargando…</p>';
    try { await VIEWS[view](main); }
    catch (err) { main.innerHTML = `<div class="card"><b>Error:</b> ${esc(err.message)}</div>`; }
    Navidad.vista(view, main);
    actualizarPill();
  }
  window.addEventListener('hashchange', router);

  // ---------- Notificaciones push (este dispositivo) ----------
  const esIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const esInstalada = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const pushSoportado = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  async function registrarSW() {
    if (!('serviceWorker' in navigator)) return null;
    try { return await navigator.serviceWorker.register('/sw.js'); } catch (_) { return null; }
  }
  async function pushEstado() {
    const e = { soportado: pushSoportado(), ios: esIOS(), instalada: esInstalada(), permiso: 'Notification' in window ? Notification.permission : 'no', suscripto: false };
    if (e.soportado) { try { const reg = await navigator.serviceWorker.getRegistration('/'); const s = reg && await reg.pushManager.getSubscription(); e.suscripto = !!s; } catch (_) { /* nada */ } }
    return e;
  }
  const b64ToU8 = (b) => { const s = atob((b + '='.repeat((4 - (b.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...s].map((c) => c.charCodeAt(0))); };
  async function activarPush() {
    if (!pushSoportado()) throw new Error(esIOS() ? 'En iPhone primero agregá la app a la pantalla de inicio y abrila desde ese ícono.' : 'Este navegador no admite notificaciones.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Las notificaciones están bloqueadas para esta app. Habilitalas en los ajustes del navegador o del teléfono.' : 'No se dieron los permisos.');
    const reg = (await registrarSW()) || await navigator.serviceWorker.ready;
    await navigator.serviceWorker.ready;
    const { publicKey } = await api('/api/push/clave');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(publicKey) });
    const j = sub.toJSON();
    await api('/api/push/suscribir', { method: 'POST', body: { endpoint: j.endpoint, keys: j.keys, dispositivo: navigator.userAgent.slice(0, 200) } });
    try { localStorage.removeItem('push_no'); } catch (_) { /* sin storage */ }
    return true;
  }
  async function desactivarPush() {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg && await reg.pushManager.getSubscription();
    if (sub) { await api('/api/push/desuscribir', { method: 'POST', body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
  }
  const pasosIOS = `<ol class="ios-pasos"><li>Abrí la app en <b>Safari</b>.</li><li>Tocá <b>Compartir</b> <span class="ios-ico">⬆︎</span> (abajo en el centro).</li><li>Elegí <b>Agregar a pantalla de inicio</b> y confirmá.</li><li>Abrí <b>Vinilo</b> desde el ícono nuevo y tocá <b>Activar notificaciones</b>.</li></ol>`;
  async function misNotificaciones() {
    const e = await pushEstado();
    const estado = !e.soportado ? (e.ios && !e.instalada ? 'ios' : 'no') : e.permiso === 'denied' ? 'bloq' : e.suscripto && e.permiso === 'granted' ? 'on' : 'off';
    const m = modal(`<h2>🔔 Notificaciones</h2>
      ${estado === 'on' ? '<div class="card" style="background:#e9f5ee;border-color:#b9dcc6">✅ <b>Activadas en este dispositivo.</b> Te van a llegar los avisos de Vinilo aunque la app esté cerrada.</div>'
        : estado === 'ios' ? `<p>En iPhone las notificaciones funcionan con la app agregada a la pantalla de inicio (iOS 16.4 o más nuevo):</p>${pasosIOS}`
        : estado === 'bloq' ? '<div class="card" style="background:#fff6e5;border-color:#f3d9a4">⚠️ Las notificaciones están <b>bloqueadas</b> para esta app. Habilitalas en los ajustes del navegador (ícono del candado junto a la dirección) o del teléfono, y volvé a intentar.</div>'
        : estado === 'no' ? '<p>Este navegador no admite notificaciones. Probá con Chrome en Android o con la app agregada a la pantalla de inicio en iPhone.</p>'
        : '<p>Activalas para recibir avisos de Vinilo en este celular aunque la app esté cerrada (recordatorios, turnos, conteos).</p>'}
      <div class="form-actions" style="flex-wrap:wrap">${estado === 'on' ? '<button class="btn ghost" id="pu-off" style="margin-right:auto">Desactivar</button><button class="btn sec" id="pu-test">Mandarme una prueba</button>' : ''}
        ${estado === 'off' ? '<button class="btn" id="pu-on">Activar notificaciones</button>' : ''}<button class="btn sec" data-close>Cerrar</button></div>`);
    if ($('#pu-on', m)) $('#pu-on', m).onclick = async () => { try { await activarPush(); closeModal(); toast('Notificaciones activadas 🔔'); try { await api('/api/push/prueba', { method: 'POST' }); } catch (_) { /* sin prueba */ } router(); } catch (err) { toast(err.message, true); } };
    if ($('#pu-off', m)) $('#pu-off', m).onclick = async () => { try { await desactivarPush(); closeModal(); toast('Notificaciones desactivadas en este dispositivo'); } catch (err) { toast(err.message, true); } };
    if ($('#pu-test', m)) $('#pu-test', m).onclick = async () => { try { const r = await api('/api/push/prueba', { method: 'POST' }); toast(r.enviados ? 'Prueba enviada: debería llegarte en unos segundos' : 'No se pudo entregar la prueba', !r.enviados); } catch (err) { toast(err.message, true); } };
  }
  // Aviso en el panel para activar las notificaciones
  async function bannerPush(cont) {
    if (!cont || S.user.ver_como) return;
    try { if (localStorage.getItem('push_no') && Date.now() - Number(localStorage.getItem('push_no')) < 14 * 86400e3) return; } catch (_) { /* sin storage */ }
    const e = await pushEstado();
    let html = '';
    if (e.soportado && e.permiso !== 'denied' && !(e.suscripto && e.permiso === 'granted')) html = `<div class="push-ban"><span>🔔</span><div><b>Recibí los avisos de Vinilo en tu celular</b><small>Recordatorios, turnos y conteos, aunque la app esté cerrada.</small></div><button class="btn sm" id="pb-on">Activar</button><button class="pb-x" id="pb-no" title="Ahora no">✕</button></div>`;
    else if (!e.soportado && e.ios && !e.instalada) html = `<div class="push-ban"><span>📲</span><div><b>Instalá Vinilo en tu iPhone para recibir avisos</b><small>Compartir ⬆︎ → Agregar a pantalla de inicio, y abrila desde el ícono.</small></div><button class="btn sm sec" id="pb-ios">Cómo</button><button class="pb-x" id="pb-no" title="Ahora no">✕</button></div>`;
    cont.innerHTML = html;
    if ($('#pb-on')) $('#pb-on').onclick = async () => { try { await activarPush(); cont.innerHTML = ''; toast('Notificaciones activadas 🔔'); api('/api/push/prueba', { method: 'POST' }).catch(() => {}); } catch (err) { toast(err.message, true); } };
    if ($('#pb-ios')) $('#pb-ios').onclick = () => misNotificaciones();
    if ($('#pb-no')) $('#pb-no').onclick = () => { cont.innerHTML = ''; try { localStorage.setItem('push_no', String(Date.now())); } catch (_) { /* sin storage */ } };
  }

  async function miWhatsapp() {
    let d; try { d = await api('/api/me/whatsapp'); } catch (err) { return toast(err.message, true); }
    const m = modal(`<h2>📱 Mi WhatsApp</h2><p class="sub" style="margin-top:-6px">Te avisamos por WhatsApp cuando respondan tus solicitudes${puede('gestionarSolicitudes') ? ' y cuando llegue una solicitud para aprobar' : ''}${puede('portalProveedor') ? ' y cuando Vinilo te confirme un pedido' : ''}.</p>
      <form id="f-wa"><div class="f"><label>Celular</label><input name="telefono" value="${esc(d.telefono || '')}" maxlength="30" placeholder="Ej.: 236 4123456" inputmode="tel" autofocus>
        <div class="stock-hint">Con código de área, sin 0 ni 15.</div></div>
        <label class="check mt"><input type="checkbox" name="ok" ${d.whatsapp_ok ? 'checked' : ''}> Quiero recibir avisos por WhatsApp</label>
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`);
    $('#f-wa', m).addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('/api/me/whatsapp', { method: 'PUT', body: { telefono: e.target.telefono.value, whatsapp_ok: e.target.ok.checked } }); closeModal(); toast('Listo, guardamos tu WhatsApp'); }
      catch (err) { toast(err.message, true); }
    });
  }

  function cambiarPassword() {
    const m = modal(`
      <h2>Cambiar contraseña</h2>
      <form id="f-pwd">
        <div class="f mt"><label>Contraseña actual</label><input type="password" name="actual" required></div>
        <div class="f mt"><label>Nueva contraseña (mín. 6)</label><input type="password" name="nueva" minlength="6" required></div>
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div>
      </form>`);
    $('#f-pwd', m).addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/me/password', { method: 'POST', body: Object.fromEntries(fd) });
        closeModal(); toast('Contraseña actualizada');
      } catch (err) { toast(err.message, true); }
    });
  }

  const optAlmacenes = (sel, { soloActivos = true, vacio = '', todos = false } = {}) =>
    (vacio ? `<option value="">${vacio}</option>` : '') +
    (todos ? S.todosAlmacenes : S.almacenes).filter((a) => !soloActivos || a.activo).map((a) => `<option value="${a.id}" ${String(sel) === String(a.id) ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('');

  // ---------- Panel: tareas pendientes ----------
  // ---------- Avisos del administrador ----------
  const AV_TIPO = { INFO: { ic: '📢', lbl: 'Aviso' }, IMPORTANTE: { ic: '⚠️', lbl: 'Importante' }, URGENTE: { ic: '🚨', lbl: 'Urgente' } };
  const textoAviso = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>').replace(/\n/g, '<br>');
  async function avisosPanel(cont) {
    if (!cont) return;
    let lista = [];
    try { lista = await api('/api/avisos/mios'); } catch (_) { return; }
    let verLeidos = false;
    const pintar = () => {
      const nuevos = lista.filter((a) => !a.leido), leidos = lista.filter((a) => a.leido);
      const tarjeta = (a) => `<div class="av av-${a.tipo.toLowerCase()} ${a.leido ? 'leido' : ''}">
        <div class="av-ic">${AV_TIPO[a.tipo].ic}</div>
        <div class="av-c"><div class="av-top"><span class="av-tipo">${AV_TIPO[a.tipo].lbl}</span><span class="av-de">${esc(a.autor || 'Administración')} · ${fmtFecha(a.creado_en)}</span></div>
          <h3>${esc(a.titulo)}</h3><p>${textoAviso(a.mensaje)}</p></div>
        ${a.leido ? '' : `<button class="btn sm av-ok" data-av="${a.id}">✓ Entendido</button>`}</div>`;
      cont.innerHTML = (nuevos.length ? `<div class="av-lista">${nuevos.map(tarjeta).join('')}</div>` : '')
        + (leidos.length ? `<div class="av-ant"><a href="#" id="av-toggle">${verLeidos ? '▾ Ocultar' : '▸ Ver'} avisos leídos (${leidos.length})</a>${verLeidos ? `<div class="av-lista">${leidos.map(tarjeta).join('')}</div>` : ''}</div>` : '');
      cont.querySelectorAll('[data-av]').forEach((b) => (b.onclick = async () => {
        const a = lista.find((x) => x.id == b.dataset.av); const card = b.closest('.av');
        try { await api(`/api/avisos/${a.id}/leido`, { method: 'POST' }); } catch (err) { toast(err.message, true); return; }
        a.leido = true; card.classList.add('saliendo'); setTimeout(pintar, 300);
      }));
      const t = $('#av-toggle', cont); if (t) t.onclick = (e) => { e.preventDefault(); verLeidos = !verLeidos; pintar(); };
    };
    pintar();
  }

  VIEWS.avisos = async (main) => {
    const [avisos, roles, sucs] = await Promise.all([api('/api/avisos'), api('/api/roles'), api('/api/sucursales').catch(() => [])]);
    const rolesV = roles.filter((r) => r.codigo !== 'PROVEEDOR');
    const nomRol = (c) => (roles.find((r) => r.codigo === c) || { nombre: c }).nombre;
    const nomSuc = (id) => (sucs.find((s) => s.id === id) || { nombre: '#' + id }).nombre;
    const paraTxt = (a) => [a.roles.length ? a.roles.map(nomRol).join(', ') : 'Todos los roles', a.sucursales.length ? a.sucursales.map(nomSuc).join(', ') : ''].filter(Boolean).join(' · ');
    const estado = (a) => (!a.activo ? '<span class="badge">Pausado</span>' : a.vigente ? '<span class="badge ok">Visible</span>' : '<span class="badge">Vencido</span>');
    main.innerHTML = `<div class="toolbar"><div><h1>Avisos en el panel</h1><p class="sub">Lo que publiques aparece arriba de todo en el Panel de cada usuario hasta que lo marque como <b>Entendido</b>. Podés elegir roles o sucursales y enviarlo también al celular.</p></div><div class="spacer"></div><button class="btn" id="av-nuevo">+ Nuevo aviso</button></div>
      ${avisos.length ? `<div class="av-admin">${avisos.map((a) => { const pct = a.destinatarios ? Math.round((a.leyeron / a.destinatarios) * 100) : 0; return `
        <div class="card av-fila ${a.vigente ? '' : 'inactive'}"><div class="av-ic">${AV_TIPO[a.tipo].ic}</div>
          <div class="av-c"><div class="av-top">${estado(a)} <span class="av-de">${esc(a.autor || '')} · ${fmtFecha(a.creado_en)}${a.hasta ? ` · hasta el ${fmtDia(String(a.hasta).slice(0, 10))}` : ' · sin vencimiento'}${a.push ? ' · 🔔 enviado al celular' : ''}</span></div>
            <h3>${esc(a.titulo)}</h3><p>${textoAviso(a.mensaje)}</p>
            <div class="av-meta">👥 ${esc(paraTxt(a))}</div>
            <div class="av-leido"><div class="tb-meter"><i style="width:${pct}%"></i></div><a href="#" data-lec="${a.id}"><b>${a.leyeron}</b> de ${a.destinatarios} lo leyeron</a></div></div>
          <div class="av-acc"><button class="btn ghost sm" data-ed="${a.id}">Editar</button><button class="btn ghost sm" data-pu="${a.id}" title="Mandarlo como notificación al celular">🔔 Al celular</button>
            <button class="btn ghost sm" data-act="${a.id}">${a.activo ? 'Pausar' : 'Activar'}</button><button class="btn ghost sm" data-del="${a.id}" style="color:var(--accent)">Borrar</button></div></div>`; }).join('')}</div>`
        : '<div class="card empty" style="padding:40px"><div style="font-size:2rem">📢</div>Todavía no publicaste avisos.<br>Por ejemplo: “El sábado hay evento privado, todo el personal a las 19 h”.</div>'}`;
    const form = (a) => {
      const hoy = hoyISO(); const sum = (n) => { const d = new Date(hoy + 'T12:00:00'); d.setDate(d.getDate() + n); return isoLocal(d); };
      a = a || { titulo: '', mensaje: '', tipo: 'INFO', roles: [], sucursales: [], hasta: sum(6), push: false };
      const hasta = a.hasta ? String(a.hasta).slice(0, 10) : '';
      const m = modal(`<h2>${a.id ? 'Editar aviso' : 'Nuevo aviso'}</h2><form id="f-av">
        <div class="f"><label>Tipo</label><div class="bv-opc av-tipos">${Object.entries(AV_TIPO).map(([k, t]) => `<button type="button" data-t="${k}" class="${a.tipo === k ? 'on' : ''} t-${k.toLowerCase()}">${t.ic} ${t.lbl}</button>`).join('')}</div></div>
        <div class="f mt"><label>Título *</label><input name="titulo" maxlength="120" required value="${esc(a.titulo)}" placeholder="Ej.: Evento privado el sábado"></div>
        <div class="f mt"><label>Mensaje *</label><textarea name="mensaje" rows="4" maxlength="2000" required placeholder="Ej.: El sábado cerramos al público. Todo el personal a las 19 h.">${esc(a.mensaje)}</textarea></div>
        <div class="f mt"><label>Para qué roles <span class="muted" style="font-weight:400">(sin marcar = todos)</span></label><div class="chk-grupo">${rolesV.map((r) => `<label class="check"><input type="checkbox" name="rol" value="${esc(r.codigo)}" ${a.roles.includes(r.codigo) ? 'checked' : ''}> ${esc(r.nombre)}</label>`).join('')}</div></div>
        ${sucs.length ? `<div class="f mt"><label>Qué sucursales <span class="muted" style="font-weight:400">(sin marcar = todas)</span></label><div class="chk-grupo">${sucs.filter((s) => s.activo).map((s) => `<label class="check"><input type="checkbox" name="suc" value="${s.id}" ${a.sucursales.includes(s.id) ? 'checked' : ''}> ${esc(s.nombre)}</label>`).join('')}</div></div>` : ''}
        <div class="f mt"><label>Se muestra hasta</label><div class="bv-opc" id="av-hasta">${[['1 día', sum(0)], ['3 días', sum(2)], ['1 semana', sum(6)], ['1 mes', sum(29)], ['Sin vencimiento', '']].map(([l, v]) => `<button type="button" data-v="${v}" class="${v === hasta ? 'on' : ''}">${l}</button>`).join('')}</div>
          <input type="date" name="hasta" value="${hasta}" min="${hoy}" style="margin-top:8px;max-width:200px"></div>
        ${a.id ? `<label class="check mt"><input type="checkbox" name="volver"> Volver a mostrarlo a todos (aunque ya lo hayan marcado como leído)</label>` : `<label class="check mt"><input type="checkbox" name="push" ${a.push ? 'checked' : ''}> 🔔 Enviarlo también como notificación al celular</label>`}
        <div class="av-prev-t mt">Vista previa</div><div id="av-prev"></div>
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn" type="submit">${a.id ? 'Guardar' : 'Publicar'}</button></div></form>`, { wide: true });
      const f = $('#f-av', m); let tipo = a.tipo;
      const prev = () => { $('#av-prev', m).innerHTML = `<div class="av av-${tipo.toLowerCase()}"><div class="av-ic">${AV_TIPO[tipo].ic}</div><div class="av-c"><div class="av-top"><span class="av-tipo">${AV_TIPO[tipo].lbl}</span><span class="av-de">${esc(S.user.nombre)} · ahora</span></div><h3>${esc(f.titulo.value || 'Título del aviso')}</h3><p>${textoAviso(f.mensaje.value || 'El mensaje aparece acá.')}</p></div><button type="button" class="btn sm av-ok">✓ Entendido</button></div>`; };
      m.querySelectorAll('.av-tipos button').forEach((b) => (b.onclick = () => { m.querySelectorAll('.av-tipos button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); tipo = b.dataset.t; prev(); }));
      m.querySelectorAll('#av-hasta button').forEach((b) => (b.onclick = () => { m.querySelectorAll('#av-hasta button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); f.hasta.value = b.dataset.v; }));
      f.hasta.oninput = () => m.querySelectorAll('#av-hasta button').forEach((x) => x.classList.toggle('on', x.dataset.v === f.hasta.value));
      f.titulo.oninput = prev; f.mensaje.oninput = prev; prev();
      f.onsubmit = async (e) => {
        e.preventDefault();
        const body = { titulo: f.titulo.value, mensaje: f.mensaje.value, tipo, hasta: f.hasta.value || null,
          roles: [...f.querySelectorAll('[name=rol]:checked')].map((x) => x.value), sucursales: [...f.querySelectorAll('[name=suc]:checked')].map((x) => Number(x.value)),
          push: !!(f.push && f.push.checked), volver_a_mostrar: !!(f.volver && f.volver.checked) };
        try {
          const r = await api(a.id ? `/api/avisos/${a.id}` : '/api/avisos', { method: a.id ? 'PUT' : 'POST', body });
          closeModal(); toast(a.id ? 'Aviso actualizado' : r.push && !r.push.error ? `Aviso publicado · llegó a ${r.push.enviados} celular${r.push.enviados === 1 ? '' : 'es'}` : 'Aviso publicado'); VIEWS.avisos(main);
        } catch (err) { toast(err.message, true); }
      };
    };
    $('#av-nuevo').onclick = () => form();
    $$('[data-ed]').forEach((b) => (b.onclick = () => form(avisos.find((x) => x.id == b.dataset.ed))));
    $$('[data-act]').forEach((b) => (b.onclick = async () => { const a = avisos.find((x) => x.id == b.dataset.act); try { await api(`/api/avisos/${a.id}`, { method: 'PUT', body: { activo: !a.activo } }); VIEWS.avisos(main); } catch (err) { toast(err.message, true); } }));
    $$('[data-del]').forEach((b) => (b.onclick = () => { const a = avisos.find((x) => x.id == b.dataset.del);
      const m = modal(`<h2>Borrar aviso</h2><p>¿Borrar <b>${esc(a.titulo)}</b>? Deja de verse en todos los paneles.</p><div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="av-del-ok">Borrar</button></div>`);
      $('#av-del-ok', m).onclick = async () => { try { await api(`/api/avisos/${a.id}`, { method: 'DELETE' }); closeModal(); VIEWS.avisos(main); } catch (err) { toast(err.message, true); } }; }));
    $$('[data-pu]').forEach((b) => (b.onclick = async () => { b.disabled = true; try { const r = await api(`/api/avisos/${b.dataset.pu}/push`, { method: 'POST' }); toast(`Enviado: llegó a ${r.enviados} celular${r.enviados === 1 ? '' : 'es'}${r.sin_activar ? ` · ${r.sin_activar} sin notificaciones activadas` : ''}`); } catch (err) { toast(err.message, true); } b.disabled = false; }));
    $$('[data-lec]').forEach((b) => (b.onclick = async (e) => { e.preventDefault(); const a = avisos.find((x) => x.id == b.dataset.lec); const l = await api(`/api/avisos/${a.id}/lecturas`);
      modal(`<h2>¿Quién lo leyó?</h2><p class="muted">${esc(a.titulo)}</p><div class="av-lec">${l.map((u) => `<div class="${u.leido_en ? 'si' : 'no'}"><span>${u.leido_en ? '✅' : '⏳'} ${esc(u.nombre)}</span><small>${esc(nomRol(u.rol))}${u.leido_en ? ' · ' + fmtFecha(u.leido_en) : ' · todavía no'}</small></div>`).join('') || '<p class="muted">Nadie corresponde a este aviso.</p>'}</div>
        <div class="form-actions"><button class="btn" data-close>Cerrar</button></div>`); }));
  };

  // ---------- Panel: reservas de hoy (de la app y de Fudo) ----------
  const RV_EST = { PENDIENTE: 'Por confirmar', CONFIRMADA: 'Confirmada', CANCELADA: 'Cancelada', LLEGO: 'Llegó', NO_VINO: 'No vino' };
  async function reservasHoyPanel(el, conFudo = true) {
    let D; try { D = await api('/api/reservas/hoy'); } catch (_) { el.innerHTML = ''; return; }
    if (!el.isConnected) return;
    const lindo = (n) => String(n || '').replace(/^VINILO\s+GALP[OÓ]N$/i, 'El Galpón').replace(/^VINILO BAR$/i, 'Vinilo Bar');
    const nomSuc = new Map(D.sucursales.map((x) => [x.id, lindo(x.nombre)]));
    const varios = new Set(D.reservas.map((r) => r.sucursal_id)).size > 1 || D.sucursales.length > 1;
    const act = D.reservas.filter((r) => ['PENDIENTE', 'CONFIRMADA', 'LLEGO'].includes(r.estado));
    const pers = act.reduce((a, r) => a + r.personas, 0), llegaron = D.reservas.filter((r) => r.estado === 'LLEGO').length;
    const ahora = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
    const prox = D.reservas.find((r) => ['PENDIENTE', 'CONFIRMADA'].includes(r.estado) && r.hora >= ahora);
    const porLocal = D.sucursales.map((x) => ({ n: nomSuc.get(x.id), r: act.filter((r) => r.sucursal_id === x.id) })).filter((x) => x.r.length);
    const conFudoAlguno = D.sucursales.some((x) => x.fudo && x.fudo.conectada);
    el.innerHTML = `<section class="card ph-res">
      <div class="ph-res-cab"><div><h2>📅 Reservas de hoy</h2>
        <p class="muted">${act.length ? `<b>${act.length}</b> reserva${act.length === 1 ? '' : 's'} · <b>${pers}</b> personas${llegaron ? ` · ${llegaron} ya llegaron` : ''}${varios && porLocal.length ? ` · ${porLocal.map((x) => `${esc(x.n)}: ${x.r.reduce((a, r) => a + r.personas, 0)}`).join(' · ')}` : ''}` : 'No hay reservas para hoy.'}${conFudoAlguno ? ' · <span title="Incluye las reservas cargadas en Fudo">🔗 con Fudo</span>' : ''}</p></div>
        <div class="ph-res-acc">${D.pendientes ? `<a class="rv-e PENDIENTE" href="#/reservas">${D.pendientes} por confirmar</a>` : ''}<a class="btn sm" href="#/reservas">Ver agenda →</a></div></div>
      ${D.reservas.length ? `<div class="ph-res-l">${D.reservas.map((r) => `<div class="ph-rv ${r.estado} ${prox && prox.id === r.id ? 'prox' : ''}" data-rv="${r.id}">
          <b class="ph-rv-h">${esc(r.hora)}</b>
          <div class="ph-rv-c"><b>${esc(r.nombre)}</b> <span class="muted">· ${r.personas} pers.${r.mesa ? ` · 🪑 ${esc(r.mesa)}` : ''}${r.ocasion ? ` · 🎉 ${esc(r.ocasion)}` : ''}</span>
            <div class="ph-rv-s">${varios ? `<span>${esc(nomSuc.get(r.sucursal_id) || '')}</span>` : ''}<span class="rv-e ${r.estado}">${RV_EST[r.estado] || r.estado}</span>${r.origen === 'FUDO' ? '<span class="rv-fudo">vía Fudo</span>' : r.fudo && r.fudo.error ? `<span class="rv-fudo err" title="${esc(r.fudo.error)}">⚠️ Fudo</span>` : r.fudo && r.fudo.id ? '<span class="rv-fudo" title="También en Fudo">🔗 Fudo</span>' : ''}${prox && prox.id === r.id ? '<span class="ph-rv-prox">Próxima</span>' : ''}</div></div>
          <div class="ph-rv-acc">${r.estado === 'CONFIRMADA' ? '<button class="btn sm" data-e="LLEGO">Llegó</button><button class="btn ghost sm" data-e="NO_VINO">No vino</button>' : r.estado === 'PENDIENTE' ? '<button class="btn sm" data-e="CONFIRMADA">✓ Confirmar</button>' : ''}</div>
        </div>`).join('')}</div>` : ''}
    </section>`;
    $$('.ph-rv [data-e]', el).forEach((b) => (b.onclick = async () => {
      const id = Number(b.closest('[data-rv]').dataset.rv), r = D.reservas.find((x) => x.id === id);
      b.disabled = true;
      try {
        const res = await api(`/api/reservas/${id}`, { method: 'PUT', body: { estado: b.dataset.e } });
        toast(`${r.nombre}: ${RV_EST[b.dataset.e].toLowerCase()}`);
        if (res && res.fudo && res.fudo.error) toast(`Guardado, pero Fudo no lo tomó: ${res.fudo.error}`, true);
        reservasHoyPanel(el, false);
      } catch (err) { toast(err.message, true); b.disabled = false; }
    }));
    // trae lo nuevo de Fudo en segundo plano y vuelve a pintar si hubo cambios
    if (conFudo && conFudoAlguno) api('/api/reservas/fudo', { method: 'POST', body: {} }).then(({ resultado }) => { if (resultado.some((x) => x.nuevas || x.actualizadas || x.enviadas) && el.isConnected) reservasHoyPanel(el, false); }).catch(() => {});
  }
  VIEWS.panel = async (main, emb = false) => {
    const d = await api('/api/dashboard');
    const tareas = d.tareas || [];
    const total = tareas.filter((t) => t.prioridad !== 'baja').length;
    const PRI = { alta: 'Urgente', media: 'Pendiente', baja: 'Sugerencia' };
    let html = `${emb ? '<h2 class="ini-h2">Tus pendientes</h2>' : `<h1>Hola, ${esc(S.user.nombre.split(' ')[0])}</h1>`}
      <p class="sub">${esc(S.user.rol_nombre || ROL_LBL[S.user.rol] || S.user.rol)}${S.user.proveedor ? ' · ' + esc(S.user.proveedor) : ''} · ${new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}
      · ${total ? `<b>${total} ${total === 1 ? 'tarea pendiente' : 'tareas pendientes'}</b>` : 'sin tareas pendientes'}</p>`;
    html += `<div id="panel-avisos"></div><div id="panel-push"></div><div id="panel-clima"></div>${puede('reservas') ? '<div id="panel-res"></div>' : ''}`;
    if (puede('programacion')) html += `<div id="panel-cal"></div>`;
    html += tareas.length ? `<div class="tareas">${tareas.map((t) => `
      <section class="tarea pri-${t.prioridad}">
        <header><span class="tarea-n">${t.cantidad > 1 || t.items.length ? fmtN(t.cantidad) : '!'}</span>
          <div><span class="tarea-pri">${PRI[t.prioridad]}</span><h3>${esc(t.titulo)}</h3></div></header>
        <p class="tarea-det">${esc(t.detalle)}</p>
        ${t.items.length ? `<ul>${t.items.map((i) => `<li><a href="${i.link || t.link}" class="${i.alerta ? 'al' : ''}"><b>${esc(i.texto)}</b>${i.sub ? `<span>${esc(i.sub)}</span>` : ''}</a></li>`).join('')}
          ${t.cantidad > t.items.length ? `<li class="mas">y ${fmtN(t.cantidad - t.items.length)} más…</li>` : ''}</ul>` : ''}
        <a class="btn sm" href="${t.link}">${esc(t.accion)} →</a>
      </section>`).join('')}</div>`
      : `<div class="card empty" style="padding:40px"><div style="font-size:2rem">✅</div><b>Todo al día.</b><br>No hay tareas pendientes para tu usuario.</div>`;
    if (d.almacenes) {
      html += `<h2 class="mt" style="margin-top:28px">Resumen de stock</h2><div class="resumen">${d.almacenes.filter((a) => a.activo).map((a) => `
        <a href="#/stock?alm=${a.id}"><span>${esc(a.nombre)}</span><b>${fmtN(a.unidades)}</b><small>${fmtN(a.productos)} productos</small></a>`).join('')}</div>`;
    }
    if (puede('solicitudes') && !puede('verStock')) {
      html += `<h2 class="mt" style="margin-top:28px">¿Qué necesitás pedir?</h2><div class="sol-tipos">
        <a href="#/mis-solicitudes?nueva=ADELANTO" class="sol-tipo"><span>💵</span>Adelanto de sueldo</a>
        <a href="#/mis-solicitudes?nueva=VACACIONES" class="sol-tipo"><span>🏖️</span>Vacaciones</a>
        <a href="#/mis-solicitudes?nueva=EXAMEN" class="sol-tipo"><span>📚</span>Día por examen</a>
        <a href="#/mis-solicitudes?nueva=ENFERMEDAD" class="sol-tipo"><span>🤒</span>Enfermedad</a>
        <a href="#/mis-solicitudes?nueva=OTRAS" class="sol-tipo"><span>📝</span>Otra licencia</a></div>`;
    }
    if (puede('misHoras') && !puede('verStock')) html += `<div id="panel-horas"></div>`;
    if (!puede('portalProveedor')) html += `<div id="panel-prog"></div>`;
    if (S.user.rol === 'REQUIRENTE') {
      html += `<div class="form-actions" style="justify-content:flex-start"><a class="btn" href="#/pedidos?nuevo=1" style="text-decoration:none">+ Nueva nota de pedido</a></div>`;
    }
    if (emb && !main.isConnected) return;
    main.innerHTML = html;
    avisosPanel($('#panel-avisos'));
    climaNoche($('#panel-clima'));
    bannerPush($('#panel-push'));
    if ($('#panel-res')) reservasHoyPanel($('#panel-res'));
    if ($('#panel-cal')) calendarioHoyManiana($('#panel-cal'));
    if ($('#panel-prog')) misProximosDias($('#panel-prog'), { titulo: 'Tus próximos días de trabajo', dias: 7 });
    if ($('#panel-horas')) api('/api/horas/mias').then((h) => {
      if (!h.vinculado || !$('#panel-horas')) return;
      $('#panel-horas').innerHTML = `<h2 class="mt" style="margin-top:28px">Mis horas de este mes</h2><div class="resumen">
        <a href="#/mis-horas"><span>Horas trabajadas</span><b>${hm(h.minutos)}</b><small>${h.dias_trabajados} ${h.dias_trabajados === 1 ? 'día' : 'días'} · ver detalle →</small></a>
        ${h.incompletas ? `<a href="#/mis-horas"><span>Fichadas incompletas</span><b style="color:var(--accent)">${h.incompletas}</b><small>avisá a tu encargado</small></a>` : ''}</div>`;
    }).catch(() => {});
  };

  // ---------- Stock ----------
  VIEWS.stock = async (main) => {
    const data = await api('/api/stock');
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const alms = data.almacenes.filter((a) => a.activo);
    const cats = [...new Set(data.productos.map((p) => p.categoria).filter(Boolean))].sort();
    main.innerHTML = `
      <h1>Stock por almacén</h1><p class="sub">Cantidades en unidades. Las alertas las define el administrador en cada producto.</p>
      <div class="toolbar">
        <div class="grow"><label>Buscar</label><input id="s-q" placeholder="Código o nombre…"></div>
        <div class="f"><label>Almacén</label><select id="s-alm"><option value="">Todos</option>${alms.map((a) => `<option value="${a.id}" ${params.get('alm') == a.id ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select></div>
        <div class="f"><label>Categoría</label><select id="s-cat"><option value="">Todas</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
        <div class="f"><label>Alerta</label><select id="s-al"><option value="">Todas</option><option value="any">Cualquier alerta</option><option value="venc">Vencimiento próximo</option><option value="cuid">De cuidado</option><option value="frio">Cadena de frío</option></select></div>
        <label class="check" style="margin-bottom:10px"><input type="checkbox" id="s-cero"> Mostrar sin stock</label>
        <label class="check" style="margin-bottom:10px"><input type="checkbox" id="s-bajo" ${params.get('bajo') ? 'checked' : ''}> Solo bajo mínimo</label>
        <div class="spacer"></div>
        <button class="btn sec" id="s-csv">⬇ Descargar</button>
      </div>
      <div id="s-tbl"></div>`;
    const filtrar = () => {
      const q = $('#s-q').value.trim().toLowerCase();
      const almId = $('#s-alm').value;
      const cat = $('#s-cat').value;
      const al = $('#s-al').value;
      const cero = $('#s-cero').checked;
      const bajo = $('#s-bajo').checked;
      const cols = almId ? alms.filter((a) => String(a.id) === almId) : alms;
      const rows = data.productos.filter((p) => {
        if (q && !(`${p.codigo} ${p.nombre}`.toLowerCase().includes(q))) return false;
        if (cat && p.categoria !== cat) return false;
        if (al === 'any' && !tieneAlerta(p)) return false;
        if (al === 'venc' && !p.alerta_vencimiento) return false;
        if (al === 'cuid' && !p.alerta_cuidado) return false;
        if (al === 'frio' && !p.alerta_frio) return false;
        const cant = almId ? (p.stock[almId] || 0) : p.total;
        const bajoMin = (almId ? [Number(almId)] : alms.map((a) => a.id)).some((aid) => p.minimos[aid] && (p.stock[aid] || 0) < p.minimos[aid]);
        if (bajo) return bajoMin;
        if (!cero && cant === 0) return false;
        if (!p.activo && cant === 0) return false;
        return true;
      });
      return { cols, rows, almId };
    };
    const pintar = () => {
      const { cols, rows, almId } = filtrar();
      const totCols = cols.map((a) => rows.reduce((s, p) => s + (p.stock[a.id] || 0), 0));
      $('#s-tbl').innerHTML = rows.length ? `<div class="tbl-wrap"><table>
        <thead><tr><th>Código</th><th>Producto</th><th>Alertas</th>${cols.map((a) => `<th class="num">${esc(a.nombre)}</th>`).join('')}${almId ? '' : '<th class="num">Total</th>'}${puede('minimos') ? '<th></th>' : ''}</tr></thead>
        <tbody>${rows.map((p) => `<tr class="${p.activo ? '' : 'inactive'}"><td class="code">${esc(p.codigo)}</td><td>${esc(p.nombre)}${p.categoria ? ` <span class="muted">· ${esc(p.categoria)}</span>` : ''}${p.activo ? '' : ' <span class="muted">(inactivo)</span>'}</td>
          <td>${badgesAlerta(p)}</td>${cols.map((a) => { const v = p.stock[a.id] || 0; const mn = p.minimos[a.id]; const b = mn && v < mn;
            return `<td class="num ${v ? '' : 'zero'} ${b ? 'bajo-min' : ''}" title="${mn ? `Mínimo ${mn}` : ''}">${fmtN(v)}${mn ? `<small class="min">mín ${fmtN(mn)}</small>` : ''}</td>`; }).join('')}${almId ? '' : `<td class="num tot">${fmtN(p.total)}</td>`}
          ${puede('minimos') ? `<td class="num"><button class="btn ghost sm" data-min="${p.id}" title="Stock mínimo por almacén">✎</button></td>` : ''}</tr>`).join('')}</tbody>
        <tfoot><tr><td></td><td><b>${rows.length} productos</b></td><td></td>${totCols.map((t) => `<td class="num tot">${fmtN(t)}</td>`).join('')}${almId ? '' : `<td class="num tot">${fmtN(totCols.reduce((a, b) => a + b, 0))}</td>`}${puede('minimos') ? '<td></td>' : ''}</tr></tfoot>
        </table></div>` : `<div class="card empty">${bajoSel() ? 'Ningún producto está por debajo de su mínimo.' : 'No hay productos que coincidan con el filtro.'}</div>`;
      $$('#s-tbl [data-min]').forEach((b) => b.addEventListener('click', () => editarMinimos(data.productos.find((x) => x.id == b.dataset.min))));
    };
    const bajoSel = () => $('#s-bajo').checked;
    const editarMinimos = (p) => {
      const m = modal(`<h2>Stock mínimo · ${esc(p.nombre)}</h2>
        <p class="muted">Cuando el stock de un almacén quede por debajo de su mínimo, el producto aparece en el panel como <b>para reponer</b>. Dejá vacío o 0 para no controlar ese almacén.</p>
        <div class="tbl-wrap"><table><thead><tr><th>Almacén</th><th class="num">Stock actual</th><th class="num" style="width:140px">Mínimo</th></tr></thead><tbody>
        ${alms.map((a) => `<tr><td>${esc(a.nombre)}</td><td class="num">${fmtN(p.stock[a.id] || 0)}</td>
          <td class="num"><input type="number" min="0" step="1" data-alm="${a.id}" value="${p.minimos[a.id] || ''}" style="width:110px;text-align:right"></td></tr>`).join('')}
        </tbody></table></div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="mn-ok">Guardar</button></div>`);
      $('#mn-ok', m).onclick = async () => {
        const minimos = Object.fromEntries($$('[data-alm]', m).map((i) => [i.dataset.alm, i.value === '' ? 0 : parseInt(i.value, 10)]));
        try {
          await api(`/api/productos/${p.id}/minimos`, { method: 'PUT', body: { minimos } });
          p.minimos = Object.fromEntries(Object.entries(minimos).filter(([, v]) => v > 0).map(([k, v]) => [Number(k), v]));
          closeModal(); toast('Mínimos guardados'); pintar();
        } catch (err) { toast(err.message, true); }
      };
    };
    ['#s-q', '#s-alm', '#s-cat', '#s-al', '#s-cero', '#s-bajo'].forEach((s) => $(s).addEventListener('input', pintar));
    $('#s-csv').onclick = () => {
      const { cols, rows } = filtrar();
      descargarExcel(`Stock ${hoyISO()}.xlsx`, [{ nombre: 'Stock', totales: true, formatos: Object.fromEntries(Array.from({ length: cols.length + 1 }, (_, i) => [7 + i, 'num'])), filas: [
        ['Codigo', 'Producto', 'Categoria', 'Vencimiento proximo', 'Fecha vencimiento', 'Cuidado', 'Cadena de frio', ...cols.map((a) => a.nombre), 'Total'],
        ...rows.map((p) => [p.codigo, p.nombre, p.categoria || '', p.alerta_vencimiento ? 'SI' : '', p.fecha_vencimiento || '', p.alerta_cuidado ? 'SI' : '', p.alerta_frio ? 'SI' : '',
          ...cols.map((a) => Number(p.stock[a.id]) || 0), cols.reduce((s, a) => s + (Number(p.stock[a.id]) || 0), 0)]),
      ] }]);
    };
    pintar();
  };

  // ---------- Formulario de movimientos (recepción / transferencia / consumo / ajuste) ----------
  function movimientoView(tipo) {
    return async (main) => {
      const conStock = tipo !== 'RECEPCION';
      const stockData = puede('verStock') ? await api('/api/stock') : { productos: await api('/api/productos') };
      const productos = stockData.productos.filter((p) => p.activo);
      const pMap = new Map(productos.map((p) => [p.id, p]));
      const provs = tipo === 'RECEPCION' ? (await api('/api/proveedores').catch(() => [])).filter((p) => p.activo) : [];
      const cfg = {
        RECEPCION: { t: 'Recepción de mercadería', s: 'Ingreso de productos a un almacén (compra, remito de proveedor, devolución).', origen: false, destino: true, ref: 'Remito / proveedor', btn: 'Registrar recepción' },
        TRANSFERENCIA: { t: 'Transferencia entre almacenes', s: 'Mueve unidades de un almacén a otro. Se valida el stock disponible en el origen.', origen: true, destino: true, ref: 'Referencia', btn: 'Registrar transferencia' },
        CONSUMO: { t: 'Consumo', s: 'Baja de stock por uso, venta en barra, merma o rotura.', origen: true, destino: false, ref: 'Motivo / referencia', btn: 'Registrar consumo' },
        AJUSTE: { t: 'Ajuste de inventario', s: 'Cargá la cantidad contada físicamente. El sistema registra la diferencia contra el stock actual.', origen: true, destino: false, ref: 'Referencia del conteo', btn: 'Registrar ajuste' },
      }[tipo];
      const lineas = [];
      main.innerHTML = `
        <h1>${cfg.t}</h1><p class="sub">${cfg.s}</p>
        <div class="card">
          ${tipo === 'RECEPCION' ? `
          <div class="rec-grid">
            <div class="f"><label>Almacén que recibe *</label><select id="m-destino">${optAlmacenes(S.almacenes.length === 1 ? S.almacenes[0].id : '', { vacio: 'Seleccionar…' })}</select></div>
            <div>
              <div class="f"><label>Proveedor</label><input id="m-prov" list="m-prov-list" autocomplete="off" placeholder="Escribí para buscar el proveedor…">
                <datalist id="m-prov-list">${provs.map((p) => `<option value="${esc(p.nombre)}"></option>`).join('')}</datalist>
                <div class="stock-hint" id="m-prov-hint">Dejalo vacío si es una devolución u otro ingreso sin proveedor.</div></div>
              <div class="f mt"><label>N° de remito</label><input id="m-ref" maxlength="60" placeholder="Ej.: 0001-00001234" inputmode="text"></div>
            </div>
          </div>` : `
          <div class="row">
            ${cfg.origen ? `<div class="f"><label>${tipo === 'TRANSFERENCIA' ? 'Desde (origen)' : 'Almacén'}</label><select id="m-origen">${optAlmacenes('', { vacio: 'Seleccionar…' })}</select></div>` : ''}
            ${cfg.destino ? `<div class="f"><label>${tipo === 'TRANSFERENCIA' ? 'Hacia (destino)' : 'Almacén que recibe'}</label><select id="m-destino">${optAlmacenes('', { vacio: 'Seleccionar…', todos: tipo === 'TRANSFERENCIA' })}</select></div>` : ''}
            <div class="f"><label>${cfg.ref}</label><input id="m-ref" maxlength="120"></div>
          </div>`}
        </div>
        <div class="card">
          <h2>Productos</h2>
          <div class="row">
            <div class="f w"><label>Producto (buscá por código o nombre)</label><input id="m-prod" list="m-prod-list" autocomplete="off" placeholder="Escribí para buscar…">
              <datalist id="m-prod-list">${productos.map((p) => `<option value="${esc(p.codigo)} — ${esc(p.nombre)}"></option>`).join('')}</datalist></div>
            <div class="f s"><label>${tipo === 'AJUSTE' ? 'Cant. contada' : 'Cantidad'}</label><input id="m-cant" type="number" min="${tipo === 'AJUSTE' ? 0 : 1}" step="1" inputmode="numeric"></div>
            <div><button class="btn sec" id="m-add" type="button">Agregar</button></div>
          </div>
          <div id="m-hint" class="stock-hint mt"></div>
          <div id="m-lines" class="mt"></div>
          <div class="f mt"><label>Observaciones</label><textarea id="m-obs" maxlength="1000"></textarea></div>
          <div class="form-actions"><button class="btn sec" id="m-clear" type="button">Limpiar</button><button class="btn" id="m-save" type="button">${cfg.btn}</button></div>
        </div>`;

      const origenId = () => (cfg.origen ? Number($('#m-origen').value) || null : null);
      const disponible = (pid) => {
        const p = pMap.get(pid);
        const o = origenId();
        return p && p.stock && o ? (p.stock[o] || 0) : null;
      };
      const buscarProducto = (txt) => {
        const codigo = txt.split(' — ')[0].trim().toUpperCase();
        return productos.find((p) => p.codigo.toUpperCase() === codigo) ||
          productos.find((p) => p.nombre.toLowerCase() === txt.trim().toLowerCase());
      };
      const hint = () => {
        const p = buscarProducto($('#m-prod').value);
        const h = $('#m-hint');
        if (!p) { h.innerHTML = ''; return; }
        const d = disponible(p.id);
        h.innerHTML = `${badgesAlerta(p)} ${p.nota_alerta ? esc(p.nota_alerta) + ' · ' : ''}${conStock && d !== null ? `Stock en origen: <b>${fmtN(d)}</b> ${esc(p.unidad)}` : ''}`;
      };
      const pintar = () => {
        if (!lineas.length) { $('#m-lines').innerHTML = '<div class="empty" style="border:1px dashed var(--line);border-radius:10px">Todavía no agregaste productos.</div>'; return; }
        $('#m-lines').innerHTML = `<div class="tbl-wrap lines"><table><thead><tr><th>Código</th><th>Producto</th><th>Alertas</th>${conStock ? `<th class="num">${tipo === 'AJUSTE' ? 'Stock sistema' : 'Disponible'}</th>` : ''}<th class="num" style="width:130px">${tipo === 'AJUSTE' ? 'Contado' : 'Cantidad'}</th>${tipo === 'AJUSTE' ? '<th class="num">Diferencia</th>' : ''}<th></th></tr></thead><tbody>
          ${lineas.map((l, i) => {
            const p = pMap.get(l.producto_id);
            const d = disponible(l.producto_id);
            const bad = (tipo === 'TRANSFERENCIA' || tipo === 'CONSUMO') && d !== null && l.cantidad > d;
            return `<tr><td class="code">${esc(p.codigo)}</td><td>${esc(p.nombre)}</td><td>${badgesAlerta(p)}</td>
              ${conStock ? `<td class="num">${d === null ? '—' : fmtN(d)}</td>` : ''}
              <td class="num"><input type="number" min="${tipo === 'AJUSTE' ? 0 : 1}" step="1" value="${l.cantidad}" data-i="${i}" style="width:110px;text-align:right"></td>
              ${tipo === 'AJUSTE' ? `<td class="num">${d === null ? '—' : ((l.cantidad - d) > 0 ? '+' : '') + fmtN(l.cantidad - d)}</td>` : ''}
              <td class="num">${bad ? '<span class="stock-hint bad">Supera stock</span> ' : ''}<button class="btn ghost sm" data-del="${i}" title="Quitar">✕</button></td></tr>`;
          }).join('')}</tbody></table></div>`;
        $$('#m-lines input[data-i]').forEach((inp) => inp.addEventListener('change', () => { lineas[inp.dataset.i].cantidad = parseInt(inp.value, 10) || 0; pintar(); }));
        $$('#m-lines [data-del]').forEach((b) => b.addEventListener('click', () => { lineas.splice(Number(b.dataset.del), 1); pintar(); }));
      };
      const agregar = () => {
        const p = buscarProducto($('#m-prod').value);
        const cant = parseInt($('#m-cant').value, 10);
        if (!p) return toast('Elegí un producto de la lista', true);
        if (!Number.isInteger(cant) || cant < (tipo === 'AJUSTE' ? 0 : 1)) return toast('Ingresá una cantidad válida', true);
        const ex = lineas.find((l) => l.producto_id === p.id);
        if (ex) ex.cantidad = tipo === 'AJUSTE' ? cant : ex.cantidad + cant;
        else lineas.push({ producto_id: p.id, cantidad: cant });
        $('#m-prod').value = ''; $('#m-cant').value = ''; $('#m-hint').innerHTML = '';
        $('#m-prod').focus();
        pintar();
      };
      $('#m-prod').addEventListener('input', hint);
      $('#m-prod').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#m-cant').focus(); } });
      $('#m-cant').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } });
      $('#m-add').onclick = agregar;
      if (cfg.origen) $('#m-origen').addEventListener('change', () => { hint(); pintar(); });
      const provSel = () => {
        const v = ($('#m-prov') && $('#m-prov').value.trim().toLowerCase()) || '';
        return v ? provs.find((p) => p.nombre.toLowerCase() === v) || null : null;
      };
      if ($('#m-prov')) $('#m-prov').addEventListener('input', () => {
        const v = $('#m-prov').value.trim();
        const ok = !v || provSel();
        $('#m-prov-hint').className = 'stock-hint' + (ok ? '' : ' bad');
        $('#m-prov-hint').textContent = !v ? 'Dejalo vacío si es una devolución u otro ingreso sin proveedor.' : ok ? '✓ Proveedor seleccionado' : 'Elegí un proveedor de la lista';
      });
      $('#m-clear').onclick = () => { lineas.length = 0; $('#m-obs').value = ''; $('#m-ref').value = ''; if ($('#m-prov')) $('#m-prov').value = ''; pintar(); };
      $('#m-save').onclick = async () => {
        if (!lineas.length) return toast('Agregá al menos un producto', true);
        if (tipo === 'RECEPCION' && $('#m-prov').value.trim() && !provSel()) return toast('El proveedor no está en la lista: elegilo de las opciones', true);
        const btn = $('#m-save');
        btn.disabled = true;
        try {
          const r = await api('/api/movimientos', { method: 'POST', body: {
            tipo, origen_id: cfg.origen ? $('#m-origen').value : null, destino_id: cfg.destino ? $('#m-destino').value : null,
            referencia: tipo === 'RECEPCION' ? ($('#m-ref').value.trim() ? `Remito ${$('#m-ref').value.trim()}` : '') : $('#m-ref').value,
            proveedor_id: tipo === 'RECEPCION' && provSel() ? provSel().id : null,
            observacion: $('#m-obs').value, items: lineas,
          } });
          toast(`${TIPO_LBL[tipo]} #${r.id} registrada`);
          router();
        } catch (err) { toast(err.message, true); btn.disabled = false; }
      };
      pintar();
    };
  }
  VIEWS.recepcion = movimientoView('RECEPCION');
  VIEWS.transferencia = movimientoView('TRANSFERENCIA');
  VIEWS.consumo = movimientoView('CONSUMO');
  VIEWS.ajuste = movimientoView('AJUSTE');
  // ---------- Stock desde texto: pegás una lista y la app propone producto/ingrediente y cantidad ----------
  VIEWS['stock-texto'] = async (main) => {
    const OPS = [['AJUSTE', 'Fijar stock', 'lo que conté', 'ajustar'], ['RECEPCION', 'Sumar', 'entró mercadería', 'recibir'], ['CONSUMO', 'Restar', 'se usó o se tiró', 'consumir']].filter((o) => puede(o[3]));
    let op = OPS[0][0], L = [], todos = null;
    const guardado = (() => { try { return JSON.parse(localStorage.getItem('vinilo_st_txt') || '{}'); } catch (_) { return {}; } })();
    if (guardado.op && OPS.some((o) => o[0] === guardado.op)) op = guardado.op;
    main.innerHTML = `<h1>Stock desde texto</h1><p class="sub">Pegá o escribí una lista con productos y cantidades (y, si querés, la descripción): la app busca el producto o ingrediente más parecido de cada renglón y te propone cómo queda el stock. Nada se guarda hasta que confirmás.</p>
      <div class="card">
        <div class="row">
          <div class="f"><label>Almacén *</label><select id="st-alm">${optAlmacenes(guardado.alm || (S.almacenes.length === 1 ? S.almacenes[0].id : ''), { vacio: 'Seleccionar…' })}</select></div>
          <div class="f"><label>¿Qué querés hacer?</label><div class="st-ops" role="radiogroup">${OPS.map((o) => `<button type="button" role="radio" class="st-op ${o[0] === op ? 'on' : ''}" data-op="${o[0]}" aria-checked="${o[0] === op}"><b>${o[1]}</b><small>${o[2]}</small></button>`).join('')}</div></div>
        </div>
        <div class="f mt"><div class="st-lbl"><label for="st-txt">Lista (un producto por renglón)</label><button type="button" class="btn sec sm st-mic" id="st-mic" aria-pressed="false">🎤 Dictar</button></div>
          <div class="st-oye" id="st-oye" hidden><span class="st-pulso"></span><span id="st-oye-t">Escuchando… decí un producto y su cantidad, y «siguiente» para pasar al otro.</span></div>
          <textarea id="st-txt" rows="8" placeholder="harina 25 kg&#10;muzza x 10&#10;3 kg de cebolla&#10;fernet branca 6 | Fernet Branca 750 ml&#10;margherita: tomate, muzzarella y albahaca fresca">${esc(guardado.txt || '')}</textarea>
          <div class="stock-hint">🎤 <b>Dictando:</b> tocá <b>Dictar</b> y decí un producto por vez con su cantidad ("tres kilos de harina", "muzza diez", "media docena de huevos"); entre uno y otro hacé una pausa o decí "siguiente". Al terminar busca los productos solo.<br>Sirve cualquier formato: "harina 25 kg", "muzza x 10", "3 kg de cebolla", "500 g azúcar". Si escribís gramos o mililitros se pasan a la unidad del producto. También podés separar con comas.${puede('productos') ? '<br>📝 <b>Descripción:</b> agregala después de <span class="code">|</span>, <span class="code">:</span> o <span class="code">-</span> (por ejemplo, "margherita: tomate, muzzarella y albahaca"). Se actualiza en el producto y en Fudo (GALPON y BAR). Si el renglón no tiene cantidad, solo se cambia la descripción.' : ''}</div></div>
        <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" id="st-go">🔎 Buscar productos</button></div>
      </div>
      <div id="st-res"></div>`;
    $$('.st-op').forEach((b) => b.addEventListener('click', () => { op = b.dataset.op; $$('.st-op').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); if (L.length) pintar(); }));
    // ---- Dictado por micrófono (Web Speech API): cada frase dicha queda en un renglón ----
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let rec = null, escuchando = false;
    const SEP = /\s*\b(?:siguiente|pr[oó]ximo|otro rengl[oó]n|nueva l[ií]nea|punto y aparte|enter)\b[.,]?\s*/gi;
    const agregarDictado = (t) => {
      const partes = t.replace(SEP, '\n').split('\n').map((x) => x.replace(/[.]+$/, '').trim()).filter(Boolean);
      if (!partes.length) return; const ta = $('#st-txt');
      ta.value = (ta.value.replace(/\s+$/, '') ? ta.value.replace(/\s+$/, '') + '\n' : '') + partes.join('\n'); ta.scrollTop = ta.scrollHeight; recordar();
    };
    const pararDictado = (buscar) => {
      escuchando = false; if (rec) try { rec.stop(); } catch (_) { /* ya parado */ }
      const b = $('#st-mic'); if (b) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); b.textContent = '🎤 Dictar'; }
      const o = $('#st-oye'); if (o) o.hidden = true;
      if (buscar && $('#st-txt') && $('#st-txt').value.trim() && $('#st-alm').value) $('#st-go').click();
    };
    $('#st-mic').onclick = () => {
      if (!SR) return toast('Este navegador no deja dictar acá. Tocá la lista y usá el micrófono del teclado del celular 🎤', true);
      if (escuchando) return pararDictado(true);
      rec = new SR(); rec.lang = 'es-AR'; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
      rec.onresult = (e) => { let parcial = '';
        for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) agregarDictado(r[0].transcript); else parcial += r[0].transcript; }
        $('#st-oye-t').textContent = parcial ? `«${parcial}»` : 'Escuchando… decí «siguiente» para pasar al otro producto.'; };
      rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast('Permití el uso del micrófono para dictar', true); pararDictado(false); } else if (e.error === 'audio-capture') { toast('No encontré un micrófono', true); pararDictado(false); } };
      rec.onend = () => { if (escuchando) try { rec.start(); } catch (_) { pararDictado(false); } };   // el navegador corta solo después de un silencio
      try { rec.start(); } catch (err) { return toast(err.message, true); }
      escuchando = true; const b = $('#st-mic'); b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); b.textContent = '⏹ Terminar'; $('#st-oye').hidden = false;
      $('#st-oye-t').textContent = 'Escuchando… decí un producto y su cantidad («tres kilos de harina»), y «siguiente» para pasar al otro.';
    };
    window.addEventListener('hashchange', () => { if (escuchando) pararDictado(false); }, { once: true });
    const recordar = () => { try { localStorage.setItem('vinilo_st_txt', JSON.stringify({ op, alm: $('#st-alm').value, txt: $('#st-txt').value })); } catch (_) { /* sin storage */ } };
    const CONF = { alta: ['Seguro', 'cf-alta'], media: ['Revisar', 'cf-media'], baja: ['Dudoso', 'cf-baja'], nada: ['Sin coincidencia', 'cf-nada'], manual: ['Elegido a mano', 'cf-alta'], nuevo: ['Nuevo', 'cf-nuevo'] };
    const puedeCrear = puede('productos');
    // producto nuevo (todavía no existe): se arma con lo escrito en el renglón
    const cand = (l) => (l.crear ? { id: null, unidad: l.nUnidad, stock: 0, gestion_stock: true, descripcion: null, tipo: l.nTipo } : l.candidatos.find((c) => c.id === l.producto_id));
    let FC = null; // { cuentas: [{ id, nombre, sucursal_id, categorias }] }
    const cargarFudo = async () => { if (FC || !puedeCrear) return; try { FC = await api('/api/fudo/categorias'); } catch (_) { FC = { cuentas: [] }; } };
    const ctasFudo = () => (FC ? FC.cuentas.filter((c) => c.categorias && c.categorias.length) : []);
    // en qué Fudo se crea por defecto: el de la sucursal del almacén (o los dos si el almacén no tiene sucursal)
    const fudoPorDefecto = () => { const a = S.almacenes.find((x) => String(x.id) === String($('#st-alm').value)); const suc = a && a.sucursal_id; return Object.fromEntries(ctasFudo().map((c) => [c.id, !suc || c.sucursal_id === suc])); };
    const fudoMarcado = (l) => l.nTipo === 'PRODUCTO' && l.fudo && Object.values(l.fudo).some(Boolean);
    const fudoListo = (l) => !fudoMarcado(l) || (Number(l.precio) > 0 && (l.nNombre || '').trim().length <= 45 && Object.entries(l.fudo).every(([k, v]) => !v || (l.cat && l.cat[k])));
    const okCrear = (l) => puedeCrear && l.incluir && l.crear && (l.nNombre || '').trim().length >= 2 && fudoListo(l);
    const queda = (l) => { const c = cand(l); if (!c || c.stock == null || c.gestion_stock === false || l.cantidad === '' || l.cantidad == null) return null; const n = Number(l.cantidad); return op === 'AJUSTE' ? n : op === 'RECEPCION' ? c.stock + n : c.stock - n; };
    const conDesc = puede('productos');
    const tieneCant = (l) => l.cantidad !== '' && l.cantidad != null;
    const okStock = (l) => { const c = cand(l); return l.incluir && (l.producto_id || okCrear(l)) && c && c.gestion_stock !== false && tieneCant(l) && Number.isInteger(Number(l.cantidad)) && (op === 'AJUSTE' ? Number(l.cantidad) >= 0 && !(c.stock != null && Number(l.cantidad) === c.stock) : Number(l.cantidad) > 0); };
    const okDesc = (l) => conDesc && l.incluir && !l.crear && l.producto_id && l.actDesc && (l.descripcion || '').trim() && ((cand(l) || {}).descripcion || '') !== l.descripcion.trim();
    function resumen() {
      const ok = L.filter(okStock), okD = L.filter(okDesc), okN = L.filter(okCrear);
      const igual = (l) => { const c = cand(l) || {}; const descOk = !l.descripcion || (c.descripcion || '') === l.descripcion.trim() || !l.actDesc; const stockOk = !tieneCant(l) || c.gestion_stock === false || (op === 'AJUSTE' && Number(l.cantidad) === c.stock); return descOk && stockOk; };
      const faltan = L.filter((l) => l.incluir && (l.crear ? !okCrear(l) : (!l.producto_id || (!okStock(l) && !okDesc(l) && !igual(l))))).length;
      const btn = [okN.length ? `Crear ${okN.length} ${okN.length === 1 ? 'nuevo' : 'nuevos'},` : '', ok.length ? `${{ AJUSTE: 'Registrar ajuste', RECEPCION: 'Registrar ingreso', CONSUMO: 'Registrar consumo' }[op]} (${ok.length})` : '', okD.length ? `${ok.length ? 'y a' : 'A'}ctualizar ${okD.length} ${okD.length === 1 ? 'descripción' : 'descripciones'}` : ''].filter(Boolean).join(' ').replace(/,$/, '') || 'Registrar';
      return { ok, okD, okN, faltan, btn };
    }
    // actualiza solo el botón (mientras se escribe, sin redibujar la tabla)
    const pie = () => { const r = resumen(), b = $('#st-ok'); if (b) { b.disabled = !((r.ok.length || r.okD.length || r.okN.length) && !r.faltan); b.textContent = r.btn; } };
    function pintar() {
      const ok = L.filter(okStock), okD = L.filter(okDesc), okN = L.filter(okCrear);
      const igual = (l) => { const c = cand(l) || {}; const descOk = !l.descripcion || (c.descripcion || '') === l.descripcion.trim() || !l.actDesc; const stockOk = !tieneCant(l) || c.gestion_stock === false || (op === 'AJUSTE' && Number(l.cantidad) === c.stock); return descOk && stockOk; };
      const faltan = L.filter((l) => l.incluir && (l.crear ? !okCrear(l) : (!l.producto_id || (!okStock(l) && !okDesc(l) && !igual(l))))).length;
      const verDesc = conDesc && L.some((l) => l.descripcion);
      const btn = [okN.length ? `Crear ${okN.length} ${okN.length === 1 ? 'nuevo' : 'nuevos'},` : '', ok.length ? `${{ AJUSTE: 'Registrar ajuste', RECEPCION: 'Registrar ingreso', CONSUMO: 'Registrar consumo' }[op]} (${ok.length})` : '', okD.length ? `${ok.length ? 'y a' : 'A'}ctualizar ${okD.length} ${okD.length === 1 ? 'descripción' : 'descripciones'}` : ''].filter(Boolean).join(' ').replace(/,$/, '') || 'Registrar';
      $('#st-res').innerHTML = `<div class="card"><h2>Propuesta</h2>
        <div class="tbl-wrap"><table class="st-tbl"><thead><tr><th>Escribiste</th><th>Producto o ingrediente</th><th class="num">Cantidad</th><th class="num">Stock actual</th><th class="num">Queda</th>${verDesc ? '<th>Descripción</th>' : ''}<th></th></tr></thead><tbody>
        ${L.map((l, i) => { const c = cand(l), q = queda(l), cf = CONF[l.crear ? 'nuevo' : l.manual ? 'manual' : l.confianza] || CONF.nada;
          return `<tr class="${l.incluir ? '' : 'inactive'}">
            <td><span class="code">${esc(l.original)}</span>${l.aviso ? `<div class="stock-hint st-av">⚠ ${esc(l.aviso)}</div>` : ''}</td>
            <td><div class="st-prod"><span class="st-cf ${cf[1]}">${cf[0]}</span><select data-p="${i}" aria-label="Producto para ${esc(l.original)}">
              ${l.producto_id || l.crear ? '' : '<option value="">— Elegí un producto —</option>'}${l.candidatos.map((x) => `<option value="${x.id}" ${x.id === l.producto_id ? 'selected' : ''}>${x.tipo === 'INGREDIENTE' ? '🥫 ' : ''}${esc(x.nombre)} · ${esc(x.unidad)}${x.puntaje != null ? ` (${x.puntaje}%)` : ''}</option>`).join('')}
              <option value="buscar">🔎 Buscar otro…</option>${puedeCrear ? `<option value="nuevo" ${l.crear ? 'selected' : ''}>➕ Crear nuevo${l.nuevo && l.nuevo.nombre ? `: ${esc(l.nuevo.nombre)}` : ''}</option>` : ''}</select></div>
              ${l.crear ? `<div class="st-nuevo"><input data-nn="${i}" value="${esc(l.nNombre || '')}" maxlength="200" placeholder="Nombre del producto nuevo" aria-label="Nombre del producto nuevo">
                <select data-nt="${i}" aria-label="Tipo"><option value="INGREDIENTE" ${l.nTipo === 'INGREDIENTE' ? 'selected' : ''}>🥫 Ingrediente</option><option value="PRODUCTO" ${l.nTipo === 'PRODUCTO' ? 'selected' : ''}>🍕 Producto</option></select>
                <select data-nu="${i}" aria-label="Unidad">${['UN', 'KG', 'G', 'LT', 'ML'].map((u) => `<option ${l.nUnidad === u ? 'selected' : ''}>${u}</option>`).join('')}</select>
                ${l.nTipo === 'PRODUCTO' && ctasFudo().length ? `<div class="st-fudo">
                  <div class="st-fudo-ctas">${ctasFudo().map((c) => `<label class="check"><input type="checkbox" data-nf="${i}" data-cta="${c.id}" ${l.fudo && l.fudo[c.id] ? 'checked' : ''}> Crear en Fudo ${esc(c.nombre.replace(/^VINILO\s*/i, ''))}</label>`).join('')}</div>
                  ${fudoMarcado(l) ? `<input data-np="${i}" type="number" min="0" step="1" inputmode="numeric" value="${l.precio == null ? '' : esc(l.precio)}" placeholder="Precio de venta en Fudo *" aria-label="Precio de venta en Fudo">
                    ${ctasFudo().filter((c) => l.fudo[c.id]).map((c) => `<label class="st-cat"><span>Categoría ${esc(c.nombre.replace(/^VINILO\s*/i, ''))}</span><select data-nc="${i}" data-cta="${c.id}" aria-label="Categoría en Fudo ${esc(c.nombre)}"><option value="">Categoría en ${esc(c.nombre.replace(/^VINILO\s*/i, ''))} *</option>${c.categorias.map((k) => `<option value="${k.id}" ${l.cat && l.cat[c.id] === k.id ? 'selected' : ''}>${esc(k.nombre)}</option>`).join('')}</select></label>`).join('')}
                    ${(l.nNombre || '').length > 45 ? `<div class="stock-hint bad">En Fudo el nombre puede tener hasta 45 caracteres (tiene ${(l.nNombre || '').length}).</div>` : ''}
                    ${!fudoListo(l) ? '<div class="stock-hint bad">Falta el precio o la categoría para crearlo en Fudo.</div>' : '<div class="stock-hint">Se crea también en Fudo, con la descripción del texto (hasta 255 caracteres).</div>'}` : '<div class="stock-hint">Sin tildar: se crea solo en esta app.</div>'}
                  </div>` : `<div class="stock-hint">${l.nTipo === 'INGREDIENTE' ? 'Fudo no permite crear ingredientes desde otra app: se crea solo en esta app (en Fudo, darlo de alta a mano).' : 'Se crea en esta app, en la sucursal del almacén.'}</div>`}</div>` : ''}
              ${l.buscando ? `<input class="st-busca" data-b="${i}" list="st-todos" placeholder="Escribí para buscar…" autocomplete="off">` : ''}</td>
            <td class="num"><input class="st-cant" data-c="${i}" type="number" step="1" min="0" inputmode="numeric" value="${l.cantidad == null ? '' : esc(l.cantidad)}" aria-label="Cantidad" placeholder="${l.descripcion ? 'sin stock' : ''}"> <span class="muted">${c ? esc(c.unidad) : ''}</span></td>
            <td class="num">${c && c.stock != null ? fmtN(c.stock) : '<span class="muted">—</span>'}</td>
            <td class="num" data-q="${i}">${q == null ? '<span class="muted">—</span>' : `<b class="${q < 0 ? 'bad' : ''}">${fmtN(q)}</b>`}</td>
            ${verDesc ? `<td class="st-desc">${l.descripcion != null ? `<textarea data-d="${i}" rows="2" maxlength="2000" aria-label="Descripción nueva">${esc(l.descripcion)}</textarea>
              ${l.crear ? '<div class="stock-hint">Se guarda al crearlo.</div>' : `<label class="check"><input type="checkbox" data-ad="${i}" ${l.actDesc ? 'checked' : ''}> Actualizar${c && c.fudo ? ' (también en Fudo)' : ''}</label>`}
              ${c && !l.crear ? `<div class="stock-hint">${c.descripcion ? `Actual: ${esc(c.descripcion.length > 90 ? c.descripcion.slice(0, 90) + '…' : c.descripcion)}` : 'Hoy no tiene descripción'}${c.descripcion && c.descripcion === (l.descripcion || '').trim() ? ' · <b>sin cambios</b>' : ''}</div>` : ''}` : '<span class="muted">—</span>'}</td>` : ''}
            <td class="num"><label class="check" title="Incluir este renglón"><input type="checkbox" data-i="${i}" ${l.incluir ? 'checked' : ''}> Cargar</label></td></tr>`; }).join('')}
        </tbody></table></div>
        <datalist id="st-todos">${(todos || []).map((p) => `<option value="${esc(p.codigo)} — ${esc(p.nombre)}"></option>`).join('')}</datalist>
        <div class="row mt" style="align-items:flex-end"><div class="f grow"><label>Observación</label><input id="st-obs" maxlength="200" value="Cargado desde texto"></div>
          <div class="stock-hint" style="flex:1">${ok.length} con stock${okD.length ? ` · ${okD.length} con descripción` : ''} · ${L.length} renglones${faltan ? ` · <b class="bad">${faltan} sin producto o sin cantidad</b> (elegilos o destildalos)` : ''}</div>
          <button class="btn" id="st-ok" ${(ok.length || okD.length) && !faltan ? '' : 'disabled'}>${btn}</button></div></div>`;
      $$('[data-p]').forEach((s) => s.addEventListener('change', async () => {
        const l = L[s.dataset.p];
        if (s.value === 'buscar') { l.buscando = true; if (!todos) todos = (await api('/api/productos').catch(() => [])).filter((p) => p.activo); pintar(); const inp = $(`[data-b="${s.dataset.p}"]`); if (inp) inp.focus(); return; }
        if (s.value === 'nuevo') { l.crear = true; l.producto_id = null; if (l.nTipo === 'PRODUCTO') { await cargarFudo(); if (!l.fudo) l.fudo = fudoPorDefecto(); } if (l.nuevo && l.nuevo.cantidad != null && (l.cantidad === '' || l.cantidad == null || l.cantidad !== l.nuevo.cantidad)) l.cantidad = l.nuevo.cantidad; pintar(); return; }
        l.crear = false; l.producto_id = Number(s.value) || null; l.manual = true; pintar();
      }));
      $$('[data-b]').forEach((inp) => inp.addEventListener('change', () => {
        const l = L[inp.dataset.b], cod = inp.value.split(' — ')[0].trim(), p = (todos || []).find((x) => x.codigo === cod);
        if (!p) { toast('Elegí un producto de la lista', true); return; }
        if (!l.candidatos.some((x) => x.id === p.id)) l.candidatos.unshift({ id: p.id, codigo: p.codigo, nombre: p.nombre, unidad: p.unidad, tipo: p.tipo, stock: null, puntaje: null });
        l.producto_id = p.id; l.manual = true; l.buscando = false; pintar();
      }));
      $$('[data-c]').forEach((inp) => inp.addEventListener('input', () => { const i = inp.dataset.c; L[i].cantidad = inp.value === '' ? '' : Number(inp.value); const q = queda(L[i]); const td = $(`[data-q="${i}"]`); if (td) td.innerHTML = q == null ? '<span class="muted">—</span>' : `<b class="${q < 0 ? 'bad' : ''}">${fmtN(q)}</b>`; pie(); }));
      $$('[data-i]').forEach((ch) => ch.addEventListener('change', () => { L[ch.dataset.i].incluir = ch.checked; pintar(); }));
      $$('[data-nn]').forEach((x) => x.addEventListener('input', () => { L[x.dataset.nn].nNombre = x.value.trim(); pie(); }));
      $$('[data-nt]').forEach((x) => x.addEventListener('change', async () => { const l = L[x.dataset.nt]; l.nTipo = x.value; if (l.nTipo === 'PRODUCTO') { await cargarFudo(); if (!l.fudo) l.fudo = fudoPorDefecto(); } pintar(); }));
      $$('[data-nf]').forEach((x) => x.addEventListener('change', () => { const l = L[x.dataset.nf]; l.fudo = { ...(l.fudo || {}), [x.dataset.cta]: x.checked }; pintar(); }));
      $$('[data-np]').forEach((x) => x.addEventListener('input', () => { L[x.dataset.np].precio = x.value === '' ? null : Number(x.value); pie(); }));
      $$('[data-nc]').forEach((x) => x.addEventListener('change', () => { const l = L[x.dataset.nc]; l.cat = { ...(l.cat || {}), [x.dataset.cta]: x.value }; pintar(); }));
      $$('[data-nu]').forEach((x) => x.addEventListener('change', () => { L[x.dataset.nu].nUnidad = x.value; pintar(); }));
      $$('[data-ad]').forEach((ch) => ch.addEventListener('change', () => { L[ch.dataset.ad].actDesc = ch.checked; pintar(); }));
      $$('[data-d]').forEach((t) => t.addEventListener('input', () => { L[t.dataset.d].descripcion = t.value; pie(); }));
      $('#st-ok').onclick = async () => {
        // mismo producto en varios renglones: se suman
        const nuevos = okN;
        const porId = new Map();
        for (const l of ok) if (!l.crear) porId.set(l.producto_id, (porId.get(l.producto_id) || 0) + Number(l.cantidad));
        const conStockNuevo = ok.filter((l) => l.crear).length;
        const descs = new Map(); for (const l of okD) descs.set(l.producto_id, l.descripcion.trim());
        const alm = Number($('#st-alm').value);
        const negativos = op === 'CONSUMO' ? ok.filter((l) => (queda(l) ?? 0) < 0).length : 0;
        const verbo = { AJUSTE: 'Fijar el stock contado de', RECEPCION: 'Sumar stock a', CONSUMO: 'Restar stock a' }[op];
        const partes = [nuevos.length ? `Crear ${nuevos.length} ${nuevos.length === 1 ? 'producto nuevo' : 'productos nuevos'}: ${nuevos.map((l) => `${l.nNombre} (${l.nTipo === 'INGREDIENTE' ? 'ingrediente' : 'producto'}, ${l.nUnidad}${fudoMarcado(l) ? `, también en Fudo ${Object.entries(l.fudo).filter(([, v]) => v).map(([k]) => (k === 'bar' ? 'BAR' : 'GALPON')).join(' y ')} a $ ${l.precio}` : ''})`).join(', ')}` : '', porId.size + conStockNuevo ? `${verbo} ${porId.size + conStockNuevo} ${porId.size + conStockNuevo === 1 ? 'producto' : 'productos'} en ${(S.almacenes.find((a) => a.id === alm) || {}).nombre || 'el almacén'}` : '', descs.size ? `Actualizar ${descs.size} ${descs.size === 1 ? 'descripción' : 'descripciones'} (también en Fudo, GALPON y BAR)` : ''].filter(Boolean);
        if (!confirm(`${partes.join('\n')}?${porId.size + conStockNuevo < ok.length ? '\n\nLos renglones del mismo producto se suman.' : ''}${negativos ? `\n\n⚠ ${negativos} quedarían en negativo: el sistema no lo va a permitir.` : ''}`)) return;
        const b = $('#st-ok'); b.disabled = true; b.textContent = 'Guardando…';
        const hecho = [];
        try {
          if (nuevos.length) {
            let creados = 0, existentes = 0; const fudoOk = [], fudoMal = [];
            for (const l of nuevos) {
              const r = await api('/api/productos/rapido', { method: 'POST', body: { nombre: l.nNombre, tipo: l.nTipo, unidad: l.nUnidad, descripcion: (l.descripcion || '').trim() || null, almacen_id: alm, gestion_stock: l.nTipo === 'INGREDIENTE' || okStock(l),
                ...(fudoMarcado(l) ? { precio: l.precio, fudo: Object.fromEntries(Object.entries(l.fudo).filter(([, v]) => v).map(([k]) => [k, { categoria_id: l.cat[k] }])) } : {}) } });
              if (r.fudo) for (const [k, f] of Object.entries(r.fudo)) (f.ok ? fudoOk : fudoMal).push(`${l.nNombre} → ${k === 'bar' ? 'BAR' : 'GALPON'}${f.ok ? ` (ID ${f.id})` : `: ${f.error}`}`);
              l.crear = false; l.producto_id = r.id; l.candidatos.unshift({ id: r.id, nombre: l.nNombre, unidad: l.nUnidad, tipo: l.nTipo, stock: 0, gestion_stock: true });
              if (r.existente) existentes++; else creados++;
              if (okStock(l)) porId.set(r.id, (porId.get(r.id) || 0) + Number(l.cantidad));
            }
            hecho.push(`➕ ${creados ? `Se ${creados === 1 ? 'creó 1 producto nuevo' : `crearon ${creados} productos nuevos`}` : ''}${existentes ? `${creados ? ' y ' : ''}${existentes} ya existía${existentes === 1 ? '' : 'n'} con ese nombre (se usó el existente)` : ''}. Los encontrás en <a href="#/productos">Productos</a>.`
              + (fudoOk.length ? `<br>🔄 Creado${fudoOk.length === 1 ? '' : 's'} en Fudo: ${fudoOk.map(esc).join(' · ')}` : '')
              + (fudoMal.length ? `<br><b class="bad">⚠ No se pudo crear en Fudo:</b> ${fudoMal.map(esc).join(' · ')}<br><span class="muted">El producto quedó en la app; en Fudo se puede dar de alta a mano y la sincronización no lo vincula sola (se puede fusionar desde Productos).</span>` : ''));
          }
          if (porId.size) {
            const body = { tipo: op, items: [...porId].map(([producto_id, cantidad]) => ({ producto_id, cantidad })), observacion: $('#st-obs').value, referencia: 'Desde texto' };
            if (op === 'RECEPCION') body.destino_id = alm; else body.origen_id = alm;
            const r = await api('/api/movimientos', { method: 'POST', body });
            hecho.push(`✅ Se registró el movimiento <b>#${r.id}</b> (${porId.size} ${porId.size === 1 ? 'producto' : 'productos'}). Lo podés ver en <a href="#/movimientos">Movimientos</a>.`);
          }
          if (descs.size) {
            const r = await api('/api/productos/descripciones', { method: 'POST', body: { items: [...descs].map(([producto_id, descripcion]) => ({ producto_id, descripcion })) } });
            const res = r.resultados || [];
            const mal = res.filter((x) => x.error || (x.fudo && Object.values(x.fudo).some((f) => !f.ok)));
            const enFudo = res.filter((x) => x.cambiada && x.fudo && Object.keys(x.fudo).length && Object.values(x.fudo).every((f) => f.ok)).length;
            hecho.push(`📝 Se ${res.filter((x) => x.cambiada).length === 1 ? 'actualizó 1 descripción' : `actualizaron ${res.filter((x) => x.cambiada).length} descripciones`}${enFudo ? ` (${enFudo} publicadas en Fudo)` : ''}.`
              + (mal.length ? `<br><b class="bad">⚠ ${mal.length} sin publicar en Fudo:</b> ${mal.map((x) => `${esc(x.nombre || '#' + x.id)} — ${esc(x.error || Object.entries(x.fudo).filter(([, f]) => !f.ok).map(([k, f]) => `${k === 'bar' ? 'BAR' : 'GALPON'}: ${f.error}`).join(' · '))}`).join('<br>')}<br><span class="muted">Se reintenta solo en cada sincronización.</span>` : ''));
          }
          toast('Listo');
          L = []; $('#st-txt').value = ''; recordar();
          $('#st-res').innerHTML = `<div class="card">${hecho.join('<br>')}</div>`;
        } catch (err) {
          toast(err.message, true);
          if (hecho.length) $('#st-res').insertAdjacentHTML('afterbegin', `<div class="card">${hecho.join('<br>')}</div>`);
          b.disabled = false; b.textContent = 'Reintentar';
        }
      };
    }
    $('#st-go').onclick = async () => {
      const alm = $('#st-alm').value, texto = $('#st-txt').value;
      if (!alm) { toast('Elegí el almacén', true); return; }
      if (!texto.trim()) { toast('Pegá o escribí la lista', true); return; }
      recordar();
      const b = $('#st-go'); b.disabled = true; b.textContent = 'Buscando…';
      try {
        const r = await api('/api/stock/interpretar', { method: 'POST', body: { texto, almacen_id: Number(alm) } });
        // La descripción propuesta es la del texto: la escrita después del separador o, si no hay, el nombre tal como se escribió.
        // Si no se encontró el producto, se propone crearlo (ingrediente o producto) con lo escrito.
        L = r.lineas.map((l) => {
          const x = { ...l, incluir: true, manual: false, actDesc: !!l.descripcion_explicita, descripcion: l.descripcion || (l.nuevo && l.nuevo.nombre) || null,
            nNombre: l.nuevo ? l.nuevo.nombre : '', nTipo: l.nuevo ? l.nuevo.tipo : 'INGREDIENTE', nUnidad: l.nuevo ? l.nuevo.unidad : 'UN' };
          if (!x.producto_id && puede('productos') && x.nNombre) { x.crear = true; if (l.nuevo.cantidad != null) x.cantidad = l.nuevo.cantidad; }
          return x;
        });
        if (L.some((l) => l.crear && l.nTipo === 'PRODUCTO')) { await cargarFudo(); L.forEach((l) => { if (l.crear && l.nTipo === 'PRODUCTO' && !l.fudo) l.fudo = fudoPorDefecto(); }); }
        pintar(); $('#st-res').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (err) { toast(err.message, true); }
      b.disabled = false; b.textContent = '🔎 Buscar productos';
    };
    $('#st-alm').addEventListener('change', () => { recordar(); if (L.length) $('#st-go').click(); });
  };



  // ---------- Consumos desde ventas de Fudo ----------
  const aInputLocal = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
  const CF_EST = { BORRADOR: 'Borrador', CONFIRMADA: 'Confirmada', ANULADA: 'Anulada' };

  // Eliminar (solo ADMIN): si ya cambió el stock, permite revertirlo
  function modalEliminar({ titulo, detalle, aplicado, que, url, alTerminar }) {
    const m = modal(`<h2>🗑 Eliminar ${esc(titulo)}</h2><p>${detalle}</p>
      ${aplicado ? `<div class="f mt elim-op"><label>Este ${esc(que)} ya cambió el stock. ¿Qué hacemos con el stock?</label>
        <label class="check"><input type="radio" name="rev" value="1" checked> <span><b>Revertir el stock</b>: vuelve a como estaba antes de aplicarlo y se borra el movimiento</span></label>
        <label class="check"><input type="radio" name="rev" value="0"> <span><b>Dejar el stock como está</b>: se borra solo el registro; el movimiento queda en el historial</span></label></div>` : ''}
      <p class="stock-hint mt">No se puede deshacer.</p>
      <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn danger" id="el-ok">Eliminar</button></div>`);
    $('#el-ok', m).onclick = async () => {
      const rev = $('input[name=rev]:checked', m); const r1 = rev && rev.value === '1';
      try {
        const r = await api(url + (r1 ? '?revertir=1' : ''), { method: 'DELETE' }); closeModal();
        toast(`${titulo.charAt(0).toUpperCase() + titulo.slice(1)} eliminado${r.revertido ? ' y stock revertido' : ''}`);
        if (r.avisos && r.avisos.length) modal(`<h2>Stock revertido con avisos</h2><p>Algunos productos ya no tenían stock suficiente para revertir y quedaron en 0:</p><ul>${r.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul><div class="form-actions"><button class="btn" data-close>Entendido</button></div>`);
        alTerminar && alTerminar();
      } catch (err) { toast(err.message, true); }
    };
  }

  VIEWS['consumos-fudo'] = async (main) => {
    const d = await api('/api/consumos-fudo');
    const puedeImp = puede('consumir');
    const ctas = d.cuentas && d.cuentas.length ? d.cuentas : [{ id: 'galpon', nombre: 'VINILO GALPON' }];
    let cta = (() => { try { return localStorage.getItem('vinilo_cf_cuenta') || 'galpon'; } catch (_) { return 'galpon'; } })();
    if (!ctas.some((c) => c.id === cta)) cta = ctas[0].id;
    const ult = (d.ultimos || {})[cta] || (cta === 'galpon' ? d.ultimo : null);
    const nomCta = (id) => (ctas.find((c) => c.id === id) || { nombre: id }).nombre;
    const ahora = new Date(); ahora.setSeconds(0, 0);
    const desdeDef = ult ? new Date(ult.hasta) : (() => { const x = new Date(); x.setDate(x.getDate() - 1); x.setHours(6, 0, 0, 0); return x; })();
    main.innerHTML = `
      <h1>Consumos desde Fudo</h1>
      <p class="sub">Trae las unidades vendidas en Fudo en un período y las deja en <b>borrador</b> para elegir el almacén, revisar y confirmar. Al confirmar se registra un <b>Consumo</b> y se descuenta el stock.</p>
      ${!d.configurado ? '<div class="card" style="background:#faf8f5">🔌 La integración con Fudo no está configurada (FUDO_API_KEY / FUDO_API_SECRET en Render).</div>' : ''}
      ${puedeImp && d.configurado ? `<div class="card">
        <h2>Importar ventas</h2>
        ${ctas.length > 1 ? `<div class="bv-opc cf-ctas" style="margin:-4px 0 12px">${ctas.map((c) => `<button type="button" data-cta="${c.id}" class="${c.id === cta ? 'on' : ''}">${esc(c.nombre)}</button>`).join('')}</div>` : ''}
        <p class="stock-hint" style="margin:-6px 0 12px">${ult ? `Último período importado: <b>${fmtFecha(ult.desde)} → ${fmtFecha(ult.hasta)}</b> (#${ult.id}, ${CF_EST[ult.estado].toLowerCase()}). Para no superponer, el nuevo período empieza ahí.` : 'Todavía no se importó ningún período.'}</p>
        <div class="row">
          <div class="f"><label>Desde</label><input type="datetime-local" id="cf-desde" value="${aInputLocal(desdeDef)}"></div>
          <div class="f"><label>Hasta</label><input type="datetime-local" id="cf-hasta" value="${aInputLocal(ahora)}"></div>
          <div><button class="btn" id="cf-imp">Importar</button></div>
        </div>
        <div class="row mt" style="gap:8px">
          <span class="stock-hint">Atajos:</span>
          ${ult ? '<button class="btn ghost sm" data-pre="ult">Desde el último hasta ahora</button>' : ''}
          <button class="btn ghost sm" data-pre="jornada">Jornada de ayer (06:00 a 06:00)</button>
          <button class="btn ghost sm" data-pre="semana">Últimos 7 días</button>
        </div>
      </div>` : ''}
      <h2 class="mt">Importaciones</h2>
      ${d.importaciones.length ? `<div class="tbl-wrap"><table><thead><tr><th>#</th>${ctas.length > 1 ? '<th>Sucursal</th>' : ''}<th>Período</th><th>Estado</th><th>Almacén</th><th class="num">Productos</th><th class="num">Unidades</th><th class="num">Sin vincular</th><th>Importó</th><th></th></tr></thead><tbody>
        ${d.importaciones.map((i) => `<tr class="${i.estado === 'ANULADA' ? 'inactive' : ''}"><td><b>#${i.id}</b></td>${ctas.length > 1 ? `<td><span class="badge suc-chip ${i.cuenta === 'bar' ? 'bar' : 'gal'}">${esc(nomCta(i.cuenta).replace(/^VINILO\s*/i, ''))}</span></td>` : ''}<td>${fmtFecha(i.desde)} → ${fmtFecha(i.hasta)}</td>
          <td><span class="badge cf-${i.estado}">${CF_EST[i.estado]}</span></td><td>${esc(i.almacen || (i.estado === 'BORRADOR' ? '— a definir —' : ''))}</td>
          <td class="num">${i.lineas}</td><td class="num">${fmtN(i.unidades)}</td><td class="num ${i.sin_vincular ? 'stock-hint bad' : ''}">${i.sin_vincular || ''}</td>
          <td>${esc(i.creado_por)}</td><td class="num nowrap"><button class="btn ghost sm" data-ver="${i.id}">${i.estado === 'BORRADOR' && puedeImp ? 'Revisar' : 'Ver'}</button>${S.user.rol === 'ADMIN' ? `<button class="btn ghost sm el-x" data-elcf="${i.id}" title="Eliminar importación">🗑</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="card empty">Todavía no hay importaciones.</div>'}`;
    $$('[data-ver]').forEach((b) => b.addEventListener('click', () => verConsumoFudo(Number(b.dataset.ver))));
    $$('.cf-ctas [data-cta]').forEach((b) => (b.onclick = () => { try { localStorage.setItem('vinilo_cf_cuenta', b.dataset.cta); } catch (_) { /* nada */ } router(); }));
    $$('[data-elcf]').forEach((b) => (b.onclick = () => { const i = d.importaciones.find((x) => x.id == b.dataset.elcf);
      modalEliminar({ titulo: `la importación #${i.id}`, que: 'consumo', aplicado: i.estado === 'CONFIRMADA', url: '/api/consumos-fudo/' + i.id, alTerminar: () => router(),
        detalle: `Ventas de Fudo del ${fmtFecha(i.desde)} al ${fmtFecha(i.hasta)} · ${CF_EST[i.estado]}${i.almacen ? ' en ' + esc(i.almacen) : ''} · ${i.lineas} productos, ${fmtN(i.unidades)} unidades. Al eliminarla, ese período se puede volver a importar.` }); }));
    $$('[data-pre]').forEach((b) => b.addEventListener('click', () => {
      const h = new Date(); h.setSeconds(0, 0);
      let de = new Date(h);
      if (b.dataset.pre === 'ult') de = new Date(ult.hasta);
      if (b.dataset.pre === 'jornada') { de.setDate(de.getDate() - 1); de.setHours(6, 0, 0, 0); h.setTime(de.getTime() + 24 * 3600 * 1000); }
      if (b.dataset.pre === 'semana') de.setDate(de.getDate() - 7);
      $('#cf-desde').value = aInputLocal(de); $('#cf-hasta').value = aInputLocal(h);
    }));
    if ($('#cf-imp')) $('#cf-imp').onclick = async () => {
      const desde = $('#cf-desde').value, hasta = $('#cf-hasta').value;
      if (!desde || !hasta) return toast('Completá desde y hasta', true);
      const btn = $('#cf-imp'); btn.disabled = true; btn.textContent = 'Leyendo ventas de Fudo…';
      try {
        const r = await api('/api/consumos-fudo/importar', { method: 'POST', body: { cuenta: cta, desde: new Date(desde).toISOString(), hasta: new Date(hasta).toISOString() } });
        toast(`Importación #${r.id}: ${r.productos} productos vendidos${r.sin_vincular ? ` (${r.sin_vincular} sin vincular)` : ''}`);
        await router(); actualizarPill();
        verConsumoFudo(r.id);
      } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = 'Importar'; }
    };
  };

  async function verConsumoFudo(id) {
    let imp;
    try { imp = await api('/api/consumos-fudo/' + id); } catch (err) { return toast(err.message, true); }
    const editable = imp.estado === 'BORRADOR' && puede('consumir');
    const lineas = imp.items.map((i) => ({ ...i }));
    const cats = [...new Set(lineas.filter((l) => l.producto_id).map((l) => l.categoria || 'Sin categoría'))].sort();
    const m = modal(`
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2 style="margin:0">Consumo desde Fudo #${imp.id}</h2><span class="badge cf-${imp.estado}">${CF_EST[imp.estado]}</span></div>
      <p class="muted" style="margin-top:8px">Ventas del <b>${fmtFecha(imp.desde)}</b> al <b>${fmtFecha(imp.hasta)}</b> · ${fmtN(imp.items_leidos)} ítems leídos${imp.items_cancelados ? `, ${imp.items_cancelados} cancelados descartados` : ''}<br>
        Importó ${esc(imp.creado_por_nombre)} ${fmtFecha(imp.creado_en)}${imp.confirmado_en ? ` · Confirmó ${esc(imp.confirmado_por_nombre)} ${fmtFecha(imp.confirmado_en)} · Movimiento #${imp.movimiento_id}` : ''}</p>
      <div class="row">
        <div class="f"><label>Almacén donde se consumió *</label><select id="cf-alm" ${editable ? '' : 'disabled'}>${optAlmacenes(imp.almacen_id || '', { vacio: 'Seleccionar…' })}</select></div>
        ${editable ? `<div class="f"><label>Excluir una categoría completa</label><div style="display:flex;gap:6px"><select id="cf-cat"><option value="">Elegir…</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select><button class="btn sec sm" id="cf-excl" type="button">Excluir</button></div></div>` : ''}
      </div>
      <p class="stock-hint" id="cf-res" style="margin:12px 0 6px"></p>
      ${lineas.some((l) => l.usuario_id) ? `<div class="bv-opc cf-ctas" id="cf-vista" style="margin:4px 0 8px">
        <button type="button" data-v="ventas" class="on">Ventas (${lineas.filter((l) => !l.usuario_id).length})</button>
        <button type="button" data-v="personal">🧾 Consumo del personal (${lineas.filter((l) => l.usuario_id).length})</button>
        <button type="button" data-v="todo">Todo</button></div>` : ''}
      <div class="tbl-wrap" style="max-height:48vh;overflow:auto"><table><thead><tr><th>${editable ? '<input type="checkbox" id="cf-all" title="Todos">' : ''}</th><th>Producto</th><th>Categoría</th><th class="num">Vendido</th><th class="num">A consumir</th><th class="num">Stock en almacén</th><th></th></tr></thead><tbody id="cf-body"></tbody></table></div>
      ${editable ? `<label class="check mt"><input type="checkbox" id="cf-lim"> Si falta stock, consumir solo lo disponible (la diferencia queda anotada en el movimiento)</label>` : ''}
      <div class="f mt"><label>Observaciones</label><input id="cf-obs" maxlength="600" value="${esc(imp.observacion || '')}" ${editable ? '' : 'disabled'}></div>
      <div class="form-actions"><button class="btn sec" data-close>Cerrar</button>
        ${editable ? '<button class="btn danger" id="cf-anular">Anular</button><button class="btn sec" id="cf-save">Guardar borrador</button><button class="btn ok" id="cf-conf">Confirmar consumo</button>' : ''}</div>`, { wide: true });
    const almSel = () => Number($('#cf-alm', m).value) || null;
    let vista = 'ventas';
    if ($('#cf-vista', m)) $$('#cf-vista [data-v]', m).forEach((b) => (b.onclick = () => { vista = b.dataset.v; $$('#cf-vista [data-v]', m).forEach((x) => x.classList.toggle('on', x === b)); pintar(); }));
    const pintar = () => {
      const a = almSel();
      let unidades = 0, faltan = 0, incl = 0;
      // Totales sobre todas las líneas; la tabla muestra la opción elegida (ventas / consumo del personal / todo)
      lineas.forEach((l) => { const vinc = !!l.producto_id && l.gestion_stock !== false; const disp = a && vinc ? (l.stock[a] || 0) : null;
        if (vinc && l.incluir) { unidades += l.cantidad; incl++; if (disp !== null && l.cantidad > disp) faltan++; } });
      const hayPers = lineas.some((l) => l.usuario_id);
      let empPrev = null;
      $('#cf-body', m).innerHTML = lineas.map((l, i) => {
        if (hayPers && ((vista === 'ventas' && l.usuario_id) || (vista === 'personal' && !l.usuario_id))) return '';
        let cab = '';
        if (l.usuario_id && l.usuario_id !== empPrev) { empPrev = l.usuario_id; const n = lineas.filter((x) => x.usuario_id === l.usuario_id).reduce((t, x) => t + x.cantidad_vendida, 0);
          cab = `<tr><td colspan="7" style="background:#f3efe8"><b>🧾 Consumo del personal · ${esc(l.empleado || 'Empleado')}</b> <span class="muted">· ${fmtN(n)} unidades</span></td></tr>`; }
        return cab + linea(l, i, a);
      }).join('') || '<tr><td colspan="7" class="muted">Sin líneas en esta opción.</td></tr>';
      const nSinG = lineas.filter((l) => l.producto_id && l.gestion_stock === false).length;
      const nPers = new Set(lineas.filter((l) => l.usuario_id).map((l) => l.usuario_id)).size;
      $('#cf-res', m).innerHTML = `${incl} productos incluidos${nSinG ? ` · ${nSinG} sin gestión de stock (no se consumen)` : ''} · <b>${fmtN(unidades)} unidades</b> a consumir${nPers ? ` (incluye consumo de ${nPers} ${nPers === 1 ? 'empleado' : 'empleados'})` : ''}${a ? '' : ' · <b class="bad">elegí el almacén</b>'}${faltan ? ` · <b class="bad">${faltan} con stock insuficiente</b>` : ''}${lineas.some((l) => !l.producto_id) ? ` · ${lineas.filter((l) => !l.producto_id).length} productos de Fudo no están en la app (sincronizá productos)` : ''}`;
      $$('[data-inc]', m).forEach((c) => c.addEventListener('change', () => { lineas[c.dataset.inc].incluir = c.checked; pintar(); }));
      $$('[data-cant]', m).forEach((c) => c.addEventListener('change', () => { lineas[c.dataset.cant].cantidad = Math.max(0, parseInt(c.value, 10) || 0); pintar(); }));
    };
    const linea = (l, i, a) => {{
        const vinc = !!l.producto_id && l.gestion_stock !== false;
        const sinGestion = !!l.producto_id && l.gestion_stock === false;
        const disp = a && vinc ? (l.stock[a] || 0) : null;
        const falta = vinc && l.incluir && disp !== null && l.cantidad > disp;
        return `<tr class="${!vinc || !l.incluir ? 'inactive' : ''}">
          <td>${editable && vinc ? `<input type="checkbox" data-inc="${i}" ${l.incluir ? 'checked' : ''}>` : ''}</td>
          <td>${vinc ? `<span class="code">${esc(l.codigo)}</span> ${esc(l.nombre)} ${badgesAlerta(l)}` : sinGestion ? `<span class="code">${esc(l.codigo)}</span> ${esc(l.nombre)} <span class="badge b-CANCELADO" title="El producto no tiene gestión de stock">Sin gestión de stock</span>` : `${esc(l.nombre_fudo)} <span class="badge b-RECHAZADO" title="Producto de Fudo ${esc(l.fudo_product_id)} que no está en la app">No está en la app</span>`}</td>
          <td class="muted">${esc(l.categoria || '')}</td><td class="num">${fmtN(l.cantidad_vendida)}</td>
          <td class="num">${editable && vinc ? `<input type="number" min="0" step="1" data-cant="${i}" value="${l.cantidad}" style="width:90px;text-align:right">` : fmtN(vinc && l.incluir ? l.cantidad : 0)}</td>
          <td class="num">${disp === null ? '—' : fmtN(disp)}</td><td>${falta ? `<span class="badge b-PENDIENTE">Faltan ${fmtN(l.cantidad - disp)}</span>` : ''}</td></tr>`;
    }};
    $('#cf-alm', m).addEventListener('change', pintar);
    if (editable) {
      const operables = () => lineas.filter((l) => l.producto_id && l.gestion_stock !== false);
      $('#cf-all', m).checked = operables().every((l) => l.incluir);
      $('#cf-all', m).addEventListener('change', (e) => { operables().forEach((l) => { l.incluir = e.target.checked; }); pintar(); });
      $('#cf-excl', m).onclick = () => {
        const c = $('#cf-cat', m).value; if (!c) return;
        operables().forEach((l) => { if ((l.categoria || 'Sin categoría') === c) l.incluir = false; }); pintar();
      };
      const guardar = () => api('/api/consumos-fudo/' + id, { method: 'PUT', body: {
        almacen_id: almSel(), observacion: $('#cf-obs', m).value, items: operables().map((l) => ({ id: l.id, cantidad: l.cantidad, incluir: l.incluir })) } });
      $('#cf-save', m).onclick = async () => { try { await guardar(); toast('Borrador guardado'); closeModal(); router(); } catch (err) { toast(err.message, true); } };
      $('#cf-anular', m).onclick = async () => {
        if (!confirm('¿Anular esta importación? El período queda libre para volver a importarlo.')) return;
        try { await api(`/api/consumos-fudo/${id}/anular`, { method: 'POST' }); toast('Importación anulada'); closeModal(); router(); actualizarPill(); } catch (err) { toast(err.message, true); }
      };
      $('#cf-conf', m).onclick = async () => {
        if (!almSel()) return toast('Elegí el almacén donde se consumió', true);
        const nombre = S.almacenes.find((a) => a.id === almSel()).nombre;
        if (!confirm(`Se descontarán del stock de ${nombre} las cantidades incluidas. ¿Confirmar?`)) return;
        try {
          await guardar();
          const r = await api(`/api/consumos-fudo/${id}/confirmar`, { method: 'POST', body: { almacen_id: almSel(), limitar_a_stock: $('#cf-lim', m).checked } });
          toast(`Consumo registrado (movimiento #${r.movimiento_id})${r.faltantes.length ? ` · ${r.faltantes.length} productos sin stock suficiente` : ''}`);
          closeModal(); router(); actualizarPill();
        } catch (err) { toast(err.message, true); }
      };
    }
    pintar();
  }


  // ---------- Receta (insumos por tanda) ----------
  async function editarReceta(prod, productos, nuevo = false) {
    const rec = await api('/api/recetas/' + prod.id);
    const insumosPosibles = productos.filter((x) => x.gestion_stock && x.activo && x.id !== prod.id);
    const lineas = rec.insumos.map((i) => ({ insumo_id: i.insumo_id, cantidad: i.cantidad, nombre: i.nombre, codigo: i.codigo, unidad: i.unidad }));
    const m = modal(`<h2>Receta · ${esc(prod.nombre)}</h2>
      ${nuevo ? '<p class="obs" style="margin-top:-6px">Activaste la gestión de producción: cargá la receta para poder producirlo.</p>' : ''}
      <div class="row"><div class="f s" style="flex-basis:200px"><label>Rinde por tanda (unidades de ${esc(prod.nombre)}) *</label><input type="number" id="rc-rend" min="1" step="1" value="${rec.rendimiento || 1}"></div></div>
      <h2 class="mt" style="font-size:1rem">Insumos por tanda</h2>
      <div class="row"><div class="f w"><label>Insumo (productos con gestión de stock)</label><input id="rc-prod" list="rc-list" autocomplete="off" placeholder="Buscá el insumo…">
        <datalist id="rc-list">${insumosPosibles.map((x) => `<option value="${esc(x.codigo)} — ${esc(x.nombre)}"></option>`).join('')}</datalist></div>
        <div class="f s"><label>Cantidad</label><input id="rc-cant" type="number" min="1" step="1"></div>
        <div><button class="btn sec" id="rc-add" type="button">Agregar</button></div></div>
      <div id="rc-lines" class="mt"></div>
      <div class="f mt"><label>Instrucciones (opcional)</label><textarea id="rc-ins" maxlength="2000" placeholder="Pasos, tiempos, temperatura…">${esc(rec.instrucciones || '')}</textarea></div>
      <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="rc-ok">Guardar receta</button></div>`, { wide: true });
    const buscar = (t) => { const c = t.split(' — ')[0].trim().toUpperCase(); return insumosPosibles.find((x) => x.codigo.toUpperCase() === c); };
    const pintar = () => {
      $('#rc-lines', m).innerHTML = lineas.length ? `<div class="tbl-wrap"><table><thead><tr><th>Insumo</th><th class="num" style="width:140px">Por tanda</th><th></th></tr></thead><tbody>
        ${lineas.map((l, i) => `<tr><td><span class="code">${esc(l.codigo)}</span> ${esc(l.nombre)}</td><td class="num"><input type="number" min="1" step="1" value="${l.cantidad}" data-i="${i}" style="width:100px;text-align:right"></td>
          <td class="num"><button class="btn ghost sm" data-del="${i}">✕</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Agregá los insumos que lleva una tanda.</p>';
      $$('#rc-lines [data-i]', m).forEach((inp) => inp.addEventListener('change', () => { lineas[inp.dataset.i].cantidad = Math.max(1, parseInt(inp.value, 10) || 1); }));
      $$('#rc-lines [data-del]', m).forEach((b) => b.addEventListener('click', () => { lineas.splice(Number(b.dataset.del), 1); pintar(); }));
    };
    const agregar = () => {
      const x = buscar($('#rc-prod', m).value); const c = parseInt($('#rc-cant', m).value, 10);
      if (!x) return toast('Elegí un insumo de la lista', true);
      if (!Number.isInteger(c) || c < 1) return toast('Ingresá una cantidad válida', true);
      const ex = lineas.find((l) => l.insumo_id === x.id);
      if (ex) ex.cantidad += c; else lineas.push({ insumo_id: x.id, cantidad: c, nombre: x.nombre, codigo: x.codigo, unidad: x.unidad });
      $('#rc-prod', m).value = ''; $('#rc-cant', m).value = ''; $('#rc-prod', m).focus(); pintar();
    };
    $('#rc-add', m).onclick = agregar;
    $('#rc-prod', m).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#rc-cant', m).focus(); } });
    $('#rc-cant', m).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } });
    $('#rc-ok', m).onclick = async () => {
      try {
        await api('/api/recetas/' + prod.id, { method: 'PUT', body: { rendimiento: parseInt($('#rc-rend', m).value, 10), instrucciones: $('#rc-ins', m).value,
          insumos: lineas.map((l) => ({ insumo_id: l.insumo_id, cantidad: l.cantidad })) } });
        closeModal(); toast('Receta guardada'); router();
      } catch (err) { toast(err.message, true); }
    };
    pintar();
  }

  // ---------- Producción ----------
  VIEWS.produccion = async (main) => {
    const d = await api('/api/produccion');
    const listos = d.productos.filter((p) => p.receta && p.receta.insumos.length);
    const sinReceta = d.productos.filter((p) => !p.receta || !p.receta.insumos.length);
    main.innerHTML = `<h1>Producción</h1>
      <p class="sub">Elaborá productos a partir de su receta: se descuentan los insumos y se suma lo producido en el mismo almacén.</p>
      ${!d.productos.length ? `<div class="card empty">No hay productos con <b>Gestión de producción</b>.${puede('productos') ? ' Activala en Productos (ficha del producto) y cargale la receta.' : ''}</div>` : `
      <div class="card">
        <div class="row">
          <div class="f w"><label>Producto a producir *</label><select id="pd-prod"><option value="">Seleccionar…</option>${listos.map((p) => `<option value="${p.id}">${esc(p.nombre)} — rinde ${fmtN(p.receta.rendimiento)} por tanda</option>`).join('')}</select></div>
          <div class="f"><label>Almacén *</label><select id="pd-alm">${optAlmacenes(S.almacenes.length === 1 ? S.almacenes[0].id : '', { vacio: 'Seleccionar…' })}</select></div>
          <div class="f s"><label>Tandas *</label><input type="number" id="pd-tandas" min="1" step="1" value="1"></div>
        </div>
        ${sinReceta.length ? `<p class="stock-hint mt">Sin receta (no se pueden producir todavía): ${sinReceta.map((p) => esc(p.nombre)).join(', ')}.</p>` : ''}
        <div id="pd-det" class="mt"></div>
      </div>`}
      ${d.ultimas.length ? `<h2 class="mt">Últimas producciones</h2><div class="tbl-wrap"><table><thead><tr><th>Fecha</th><th>Producto</th><th class="num">Producido</th><th>Almacén</th><th>Usuario</th><th></th></tr></thead><tbody>
        ${d.ultimas.map((u) => `<tr><td>${fmtFecha(u.fecha)}</td><td>${esc(u.producto || '')}</td><td class="num">+${fmtN(u.producido)}</td><td>${esc(u.almacen)}</td><td>${esc(u.usuario)}</td>
          <td class="num"><button class="btn ghost sm" data-ver="${u.id}">Ver</button></td></tr>`).join('')}</tbody></table></div>` : ''}`;
    $$('[data-ver]').forEach((b) => b.addEventListener('click', () => verMovimiento(b.dataset.ver)));
    if (!listos.length) return;
    let reales = {};
    const pintar = () => {
      const p = listos.find((x) => String(x.id) === $('#pd-prod').value);
      const alm = Number($('#pd-alm').value) || null;
      const tandas = Math.max(0, parseInt($('#pd-tandas').value, 10) || 0);
      if (!p) { $('#pd-det').innerHTML = '<p class="muted">Elegí qué producir.</p>'; return; }
      let falta = false;
      const filas = p.receta.insumos.map((i) => {
        const teorico = i.cantidad * tandas;
        const real = reales[i.insumo_id] ?? teorico;
        const disp = alm ? ((d.stock[i.insumo_id] || {})[alm] || 0) : null;
        const f = disp !== null && real > disp; if (f) falta = true;
        return `<tr><td><span class="code">${esc(i.codigo)}</span> ${esc(i.nombre)}</td><td class="num">${fmtN(i.cantidad)}</td><td class="num">${fmtN(teorico)}</td>
          <td class="num"><input type="number" min="0" step="1" data-real="${i.insumo_id}" value="${real}" style="width:100px;text-align:right"></td>
          <td class="num ${f ? 'stock-hint bad' : ''}">${disp === null ? '—' : fmtN(disp)}</td><td>${f ? `<span class="badge b-RECHAZADO">Faltan ${fmtN(real - disp)}</span>` : disp !== null ? '<span class="badge b-COMPLETADO">OK</span>' : ''}</td></tr>`;
      }).join('');
      const producir = tandas * p.receta.rendimiento;
      $('#pd-det').innerHTML = `
        <div class="pd-res"><span>Vas a producir</span><b>${fmtN(producir)}</b><span>${esc(p.unidad)} de ${esc(p.nombre)}</span>
          <label style="margin-left:auto">Cantidad real obtenida <input type="number" id="pd-real" min="1" step="1" value="${producir}" style="width:110px;display:inline-block;margin-left:6px"></label></div>
        <div class="tbl-wrap mt"><table><thead><tr><th>Insumo</th><th class="num">Por tanda</th><th class="num">Según receta</th><th class="num">Consumo real</th><th class="num">Stock ${alm ? 'en almacén' : ''}</th><th></th></tr></thead><tbody>${filas}</tbody></table></div>
        ${p.receta.instrucciones ? `<p class="obs mt">📋 ${esc(p.receta.instrucciones)}</p>` : ''}
        <div class="f mt"><label>Observaciones</label><input id="pd-obs" maxlength="1000" placeholder="Ej.: lote de la mañana, merma por…"></div>
        <div class="form-actions"><button class="btn ok" id="pd-ok" ${!alm || !tandas || falta ? 'disabled' : ''}>Producir</button></div>
        ${!alm ? '<p class="stock-hint" style="text-align:right">Elegí el almacén.</p>' : falta ? '<p class="stock-hint bad" style="text-align:right">No alcanzan los insumos en ese almacén.</p>' : ''}`;
      $$('[data-real]').forEach((inp) => inp.addEventListener('change', () => { reales[inp.dataset.real] = Math.max(0, parseInt(inp.value, 10) || 0); pintar(); }));
      $('#pd-ok').onclick = async () => {
        const cant = parseInt($('#pd-real').value, 10);
        if (!confirm(`Producir ${fmtN(cant)} ${p.unidad} de ${p.nombre} en ${S.almacenes.find((a) => a.id === alm).nombre}?`)) return;
        $('#pd-ok').disabled = true;
        try {
          const r = await api('/api/produccion', { method: 'POST', body: { producto_id: p.id, almacen_id: alm, tandas, cantidad_producida: cant, observacion: $('#pd-obs').value,
            insumos: p.receta.insumos.map((i) => ({ insumo_id: i.insumo_id, cantidad: reales[i.insumo_id] ?? i.cantidad * tandas })) } });
          toast(`Producción registrada: +${fmtN(r.producido)} ${p.nombre}`); router();
        } catch (err) { toast(err.message, true); $('#pd-ok').disabled = false; }
      };
    };
    $('#pd-prod').addEventListener('change', () => { reales = {}; pintar(); });
    $('#pd-tandas').addEventListener('input', () => { reales = {}; pintar(); });
    $('#pd-alm').addEventListener('change', pintar);
    pintar();
  };


  // ---------- Personal: solicitudes ----------
  const SOL_ICO = { ADELANTO: '💵', VACACIONES: '🏖️', EXAMEN: '📚', ENFERMEDAD: '🤒', MATRIMONIO: '💍', NACIMIENTO: '👶', FALLECIMIENTO: '🕊️', MUDANZA: '📦', TRAMITE: '🗂️', OTRO: '📝' };
  const SOL_EST = { PENDIENTE: 'Pendiente', APROBADA: 'Aprobada', RECHAZADA: 'Rechazada', CANCELADA: 'Cancelada' };
  const fmt$ = (n) => (n === null || n === undefined ? '' : '$ ' + Number(n).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }));
  const periodoSol = (x) => (x.tipo === 'ADELANTO' ? (x.monto === null ? 'Monto a definir' : fmt$(x.monto)) + (x.monto_aprobado !== null && x.monto_aprobado !== x.monto ? ` (aprobado ${fmt$(x.monto_aprobado)})` : '')
    : `${fmtDia(x.desde)}${x.hasta && x.hasta !== x.desde ? ' al ' + fmtDia(x.hasta) : ''} · ${x.dias} ${x.dias === 1 ? 'día' : 'días'}`);

  async function descargarAdjSol(solId, a) {
    try {
      const res = await fetch(`/api/solicitudes/${solId}/archivos/${a.id}`, { headers: { Authorization: 'Bearer ' + S.token } });
      if (!res.ok) throw new Error('No se pudo descargar');
      const url = URL.createObjectURL(await res.blob());
      const l = document.createElement('a'); l.href = url; l.download = a.nombre_archivo; l.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) { toast(err.message, true); }
  }

  function nuevaSolicitud(tipoIni, tipos, onDone) {
    const otras = tipos.filter((t) => !['ADELANTO', 'VACACIONES', 'EXAMEN', 'ENFERMEDAD'].includes(t.codigo));
    const tipo0 = tipoIni === 'OTRAS' ? otras[0].codigo : tipoIni;
    const hoy = hoyISO();
    const m = modal(`<h2 id="ns-tit"></h2><form id="f-ns">
      <div class="f" id="ns-tipo-wrap"><label>Tipo de licencia</label><select name="tipo">${(tipoIni === 'OTRAS' ? otras : tipos).map((t) => `<option value="${t.codigo}" ${t.codigo === tipo0 ? 'selected' : ''}>${SOL_ICO[t.codigo] || ''} ${esc(t.nombre)}</option>`).join('')}</select></div>
      <div id="ns-fechas" class="row mt"><div class="f"><label>Desde *</label><input type="date" name="desde" value="${hoy}"></div><div class="f"><label>Hasta *</label><input type="date" name="hasta" value="${hoy}"></div>
        <div class="f s" style="flex-basis:120px"><label>Días</label><div class="ns-dias" id="ns-dias">1</div></div></div>
      <div id="ns-monto" class="f mt"><label>Monto que necesitás (opcional)</label><input type="text" name="monto" inputmode="decimal" placeholder="Ej.: 50000"></div>
      <div class="f mt"><label id="ns-mot-lbl">Comentario</label><textarea name="motivo" maxlength="1000"></textarea></div>
      <div class="f mt" id="ns-adj"><label id="ns-adj-lbl">Adjuntar certificado (opcional)</label><input type="file" name="archivo" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic"></div>
      <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Enviar solicitud</button></div></form>`);
    const f = $('#f-ns', m);
    const sync = () => {
      const t = f.tipo.value;
      const def = tipos.find((x) => x.codigo === t);
      $('#ns-tit', m).textContent = `${SOL_ICO[t] || ''} ${def.nombre}`;
      $('#ns-tipo-wrap', m).hidden = tipoIni !== 'OTRAS';
      $('#ns-fechas', m).hidden = !def.fechas;
      $('#ns-monto', m).hidden = !def.monto;
      $('#ns-adj', m).hidden = def.monto;
      $('#ns-adj-lbl', m).textContent = t === 'ENFERMEDAD' ? 'Certificado médico (podés subirlo ahora o después)' : t === 'EXAMEN' ? 'Constancia de examen (podés subirla ahora o después)' : 'Adjunto (opcional)';
      $('#ns-mot-lbl', m).textContent = t === 'ADELANTO' || t === 'OTRO' ? 'Motivo *' : t === 'EXAMEN' ? 'Materia / institución' : 'Comentario';
      const d = Date.parse(f.hasta.value) - Date.parse(f.desde.value);
      $('#ns-dias', m).textContent = Number.isNaN(d) || d < 0 ? '—' : String(Math.round(d / 86400e3) + 1);
    };
    f.tipo.addEventListener('change', sync);
    f.desde.addEventListener('change', () => { if (f.hasta.value < f.desde.value) f.hasta.value = f.desde.value; sync(); });
    f.hasta.addEventListener('change', sync);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const t = f.tipo.value;
      const file = f.archivo.files[0];
      if (file && file.size > 8 * 1024 * 1024) return toast('El archivo supera los 8 MB', true);
      try {
        const r = await api('/api/solicitudes', { method: 'POST', body: { tipo: t, desde: f.desde.value, hasta: f.hasta.value, monto: f.monto.value, motivo: f.motivo.value } });
        if (file && t !== 'ADELANTO') await api(`/api/solicitudes/${r.id}/archivos`, { method: 'POST', body: { nombre: file.name, data: await leerArchivo(file) } });
        closeModal(); toast('Solicitud enviada ✅'); history.replaceState(null, '', '#/mis-solicitudes'); onDone(); actualizarPill();
      } catch (err) { toast(err.message, true); }
    });
    sync();
  }

  VIEWS['mis-solicitudes'] = async (main) => {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const [tipos, d] = await Promise.all([api('/api/solicitudes/tipos'), api('/api/solicitudes')]);
    const r = d.resumen;
    main.innerHTML = `<h1>Mis solicitudes</h1><p class="sub">Pedí adelantos de sueldo, vacaciones y licencias. Te avisamos en el panel cuando te respondan.</p>
      <div class="sol-tipos">
        <button class="sol-tipo" data-nueva="ADELANTO"><span>💵</span>Adelanto de sueldo</button>
        <button class="sol-tipo" data-nueva="VACACIONES"><span>🏖️</span>Vacaciones</button>
        <button class="sol-tipo" data-nueva="EXAMEN"><span>📚</span>Día por examen</button>
        <button class="sol-tipo" data-nueva="ENFERMEDAD"><span>🤒</span>Enfermedad</button>
        <button class="sol-tipo" data-nueva="OTRAS"><span>📝</span>Otra licencia<small>matrimonio, mudanza, trámite…</small></button>
      </div>
      <div class="resumen mt" style="margin-top:18px">
        <a><span>Vacaciones ${new Date().getFullYear()}</span><b>${r.vacaciones}</b><small>días aprobados</small></a>
        <a><span>Licencias ${new Date().getFullYear()}</span><b>${r.licencias}</b><small>días aprobados</small></a>
        <a><span>Adelantos del mes</span><b>${fmt$(r.adelantos_mes)}</b><small>aprobados</small></a>
        <a><span>En espera</span><b>${r.pendientes}</b><small>sin respuesta</small></a></div>
      <h2 class="mt" style="margin-top:24px">Historial</h2>
      ${d.solicitudes.length ? `<div class="sol-lista">${d.solicitudes.map((x) => `
        <div class="sol-card est-${x.estado}"><div class="sol-ico">${SOL_ICO[x.tipo] || '📝'}</div>
          <div class="sol-body"><div><b>${esc(x.tipo_nombre)}</b> <span class="badge sol-${x.estado}">${SOL_EST[x.estado]}</span></div>
            <div class="muted">${periodoSol(x)} · pedida ${fmtFecha(x.creado_en)}</div>
            ${x.motivo ? `<div class="sol-mot">${esc(x.motivo)}</div>` : ''}
            ${x.respuesta ? `<div class="sol-resp">💬 ${esc(x.respuesta)}${x.resuelto_por_nombre ? ` — ${esc(x.resuelto_por_nombre)}` : ''}</div>` : ''}</div>
          <div class="sol-acc">${x.archivos ? `<span class="muted" title="Adjuntos">📎 ${x.archivos}</span>` : ''}
            ${x.tipo !== 'ADELANTO' && x.estado !== 'CANCELADA' ? `<label class="btn ghost sm" title="Adjuntar certificado">Adjuntar<input type="file" data-adj="${x.id}" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" hidden></label>` : ''}
            ${x.estado === 'PENDIENTE' ? `<button class="btn ghost sm" data-cancel="${x.id}">Cancelar</button>` : ''}</div></div>`).join('')}</div>`
        : '<div class="card empty">Todavía no hiciste ninguna solicitud.</div>'}`;
    const recargar = () => router();
    $$('[data-nueva]').forEach((b) => b.addEventListener('click', () => nuevaSolicitud(b.dataset.nueva, tipos, recargar)));
    $$('[data-cancel]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('¿Cancelar esta solicitud?')) return;
      try { await api(`/api/solicitudes/${b.dataset.cancel}/cancelar`, { method: 'POST' }); toast('Solicitud cancelada'); recargar(); } catch (err) { toast(err.message, true); }
    }));
    $$('[data-adj]').forEach((inp) => inp.addEventListener('change', async () => {
      const file = inp.files[0]; if (!file) return;
      if (file.size > 8 * 1024 * 1024) return toast('El archivo supera los 8 MB', true);
      try { await api(`/api/solicitudes/${inp.dataset.adj}/archivos`, { method: 'POST', body: { nombre: file.name, data: await leerArchivo(file) } }); toast('Adjunto subido'); recargar(); }
      catch (err) { toast(err.message, true); }
    }));
    if (params.get('nueva')) nuevaSolicitud(params.get('nueva'), tipos, recargar);
  };

  VIEWS.solicitudes = async (main) => {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const [tipos, usuarios, aus] = await Promise.all([api('/api/solicitudes/tipos'), puede('usuarios') ? api('/api/usuarios') : Promise.resolve([]), api('/api/solicitudes-ausencias')]);
    main.innerHTML = `<h1>Solicitudes del personal</h1><p class="sub">Adelantos de sueldo, vacaciones y licencias pedidas por los empleados.</p>
      ${aus.length ? `<div class="card" style="background:#eaf2fa;border-color:#c9d6e3"><b>🗓️ Ausencias aprobadas (próximos 60 días)</b>
        <div class="aus-lista">${aus.map((a) => `<span class="aus"><b>${esc(a.empleado)}</b> ${SOL_ICO[a.tipo] || ''} ${esc(a.tipo_nombre)} · ${fmtDia(a.desde)}${a.hasta !== a.desde ? '–' + fmtDia(a.hasta) : ''}</span>`).join('')}</div></div>` : ''}
      <div class="toolbar">
        <div class="f"><label>Estado</label><select id="sg-e"><option value="PENDIENTE">Pendientes</option><option value="">Todas</option>${Object.entries(SOL_EST).filter(([k]) => k !== 'PENDIENTE').map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="f"><label>Tipo</label><select id="sg-t"><option value="">Todos</option>${tipos.map((t) => `<option value="${t.codigo}">${esc(t.nombre)}</option>`).join('')}</select></div>
        ${usuarios.length ? `<div class="f"><label>Empleado</label><select id="sg-u"><option value="">Todos</option>${usuarios.filter((u) => u.rol !== 'PROVEEDOR').map((u) => `<option value="${u.id}">${esc(u.nombre)}</option>`).join('')}</select></div>` : ''}
        <div class="spacer"></div><button class="btn sec" id="sg-csv">⬇ Descargar</button>
      </div><div id="sg-res" class="resumen" style="margin-bottom:12px"></div><div id="sg-tbl"></div>`;
    let lista = [];
    const cargar = async () => {
      const qs = new URLSearchParams({ todas: '1' });
      if ($('#sg-e').value) qs.set('estado', $('#sg-e').value);
      if ($('#sg-t').value) qs.set('tipo', $('#sg-t').value);
      if ($('#sg-u') && $('#sg-u').value) qs.set('usuario_id', $('#sg-u').value);
      const d = await api('/api/solicitudes?' + qs);
      lista = d.solicitudes;
      $('#sg-res').innerHTML = d.resumen ? `<a><span>Vacaciones ${new Date().getFullYear()}</span><b>${d.resumen.vacaciones}</b><small>días aprobados</small></a>
        <a><span>Licencias ${new Date().getFullYear()}</span><b>${d.resumen.licencias}</b><small>días aprobados</small></a><a><span>Adelantos del mes</span><b>${fmt$(d.resumen.adelantos_mes)}</b><small>aprobados</small></a>` : '';
      $('#sg-tbl').innerHTML = lista.length ? `<div class="tbl-wrap"><table><thead><tr><th>#</th><th>Empleado</th><th>Tipo</th><th>Período / monto</th><th>Estado</th><th>Pedida</th><th class="num">📎</th><th></th></tr></thead><tbody>
        ${lista.map((x) => `<tr><td>${x.id}</td><td><b>${esc(x.empleado)}</b></td><td>${SOL_ICO[x.tipo] || ''} ${esc(x.tipo_nombre)}</td><td>${periodoSol(x)}</td>
          <td><span class="badge sol-${x.estado}">${SOL_EST[x.estado]}</span></td><td class="muted">${fmtFecha(x.creado_en)}</td><td class="num">${x.archivos || ''}</td>
          <td class="num"><button class="btn ${x.estado === 'PENDIENTE' && x.usuario_id !== S.user.id ? '' : 'ghost'} sm" data-ver="${x.id}">${x.estado === 'PENDIENTE' && x.usuario_id !== S.user.id ? 'Responder' : 'Ver'}</button></td></tr>`).join('')}
        </tbody></table></div>` : '<div class="card empty">No hay solicitudes para el filtro.</div>';
      $$('#sg-tbl [data-ver]').forEach((b) => b.addEventListener('click', () => verSolicitud(Number(b.dataset.ver), cargar)));
    };
    ['#sg-e', '#sg-t', '#sg-u'].forEach((sel) => { if ($(sel)) $(sel).addEventListener('change', () => cargar().catch((e) => toast(e.message, true))); });
    $('#sg-csv').onclick = () => descargarExcel(`Solicitudes ${hoyISO()}.xlsx`, [{ nombre: 'Solicitudes', formatos: { 5: 'num', 6: 'pesos', 7: 'pesos' }, filas: [
      ['Id', 'Empleado', 'Tipo', 'Desde', 'Hasta', 'Dias', 'Monto', 'Monto aprobado', 'Estado', 'Motivo', 'Respuesta', 'Pedida', 'Resuelta por'],
      ...lista.map((x) => [x.id, x.empleado, x.tipo_nombre, x.desde || '', x.hasta || '', x.dias == null ? '' : Number(x.dias), x.monto == null ? '' : Number(x.monto), x.monto_aprobado == null ? '' : Number(x.monto_aprobado), SOL_EST[x.estado], x.motivo || '', x.respuesta || '', fmtFecha(x.creado_en), x.resuelto_por_nombre || '']),
    ] }]);
    await cargar();
    if (params.get('id')) verSolicitud(Number(params.get('id')), cargar);
  };

  async function verSolicitud(id, onDone) {
    let x;
    try { x = await api('/api/solicitudes/' + id); } catch (err) { return toast(err.message, true); }
    const responder = x.estado === 'PENDIENTE' && x.usuario_id !== S.user.id && puede('gestionarSolicitudes');
    const m = modal(`<h2>${SOL_ICO[x.tipo] || ''} ${esc(x.tipo_nombre)} · ${esc(x.empleado)}</h2>
      <p><span class="badge sol-${x.estado}">${SOL_EST[x.estado]}</span> <b>${periodoSol(x)}</b></p>
      <p class="muted">Pedida ${fmtFecha(x.creado_en)}${x.resuelto_en && x.estado !== 'CANCELADA' ? ` · Resuelta por ${esc(x.resuelto_por_nombre || '')} ${fmtFecha(x.resuelto_en)}` : ''}</p>
      ${x.motivo ? `<p class="obs">📝 ${esc(x.motivo)}</p>` : ''}${x.respuesta ? `<p class="obs">💬 ${esc(x.respuesta)}</p>` : ''}
      ${x.adjuntos.length ? `<p><b>Adjuntos:</b> ${x.adjuntos.map((a) => `<button class="btn ghost sm" data-dl="${a.id}">📎 ${esc(a.nombre_archivo)}</button>`).join(' ')}</p>`
        : (['ENFERMEDAD', 'EXAMEN'].includes(x.tipo) ? '<p class="stock-hint">Todavía no adjuntó el certificado.</p>' : '')}
      ${x.superpuestas && x.superpuestas.length ? `<div class="card" style="background:#fdf3e1;border-color:#f2d9a6"><b>⚠️ Se superpone con:</b><ul style="margin:6px 0 0 18px;padding:0">
        ${x.superpuestas.map((o) => `<li>${esc(o.empleado)} · ${esc(o.tipo_nombre)} ${fmtDia(o.desde)}–${fmtDia(o.hasta)} (${SOL_EST[o.estado].toLowerCase()})</li>`).join('')}</ul></div>` : ''}
      ${responder ? `<div class="card mt" style="margin-bottom:0">
        ${x.tipo === 'ADELANTO' ? `<div class="f"><label>Monto a aprobar${x.monto !== null ? ` (pedido ${fmt$(x.monto)})` : ''}</label><input type="text" inputmode="decimal" id="rs-monto" value="${x.monto ?? ''}"></div>` : ''}
        <div class="f mt"><label>Respuesta para el empleado (obligatoria si rechazás)</label><textarea id="rs-resp" maxlength="1000"></textarea></div></div>` : ''}
      <div class="form-actions"><button class="btn sec" data-close>Cerrar</button>
        ${responder ? '<button class="btn danger" id="rs-no">Rechazar</button><button class="btn ok" id="rs-si">Aprobar</button>' : ''}</div>`, { wide: true });
    $$('[data-dl]', m).forEach((b) => b.addEventListener('click', () => descargarAdjSol(x.id, x.adjuntos.find((a) => a.id == b.dataset.dl))));
    const resolver = async (decision) => {
      try {
        const r = await api(`/api/solicitudes/${id}/resolver`, { method: 'POST', body: { decision, respuesta: $('#rs-resp', m).value, monto_aprobado: $('#rs-monto', m) ? $('#rs-monto', m).value : undefined } });
        closeModal(); toast(decision === 'APROBAR' ? `Solicitud aprobada${r.programacion_quitada ? ` · se ${r.programacion_quitada === 1 ? 'quitó 1 día' : `quitaron ${r.programacion_quitada} días`} de la programación` : ''}` : 'Solicitud rechazada'); onDone(); actualizarPill();
      } catch (err) { toast(err.message, true); }
    };
    if ($('#rs-si', m)) $('#rs-si', m).onclick = () => resolver('APROBAR');
    if ($('#rs-no', m)) $('#rs-no', m).onclick = () => resolver('RECHAZAR');
  }


  // ---------- Horas del personal (CrossChex) ----------
  const hm = (min) => `${Math.floor((min || 0) / 60)}:${String((min || 0) % 60).padStart(2, '0')}`;
  const DIAS_SEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const diaSem = (f) => DIAS_SEM[new Date(f + 'T12:00:00').getDay()];
  const isoLocal = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
  function presetsPeriodo() {
    const hoy = new Date(); const y = hoy.getFullYear(), m = hoy.getMonth(), d = hoy.getDate();
    const lunes = new Date(hoy); lunes.setDate(d - ((hoy.getDay() + 6) % 7));
    return {
      semana: [isoLocal(lunes), isoLocal(hoy)],
      quincena: d <= 15 ? [isoLocal(new Date(y, m, 1)), isoLocal(hoy)] : [isoLocal(new Date(y, m, 16)), isoLocal(hoy)],
      mes: [isoLocal(new Date(y, m, 1)), isoLocal(hoy)],
      mesAnt: [isoLocal(new Date(y, m - 1, 1)), isoLocal(new Date(y, m, 0))],
    };
  }
  function tablaDias(dias, nomSuc) {
    return `<table class="dias-tbl"><thead><tr><th>Jornada</th><th>Fichadas</th><th>Tramos</th><th class="num">Horas</th></tr></thead><tbody>
      ${dias.map((d) => `<tr class="${d.incompleta ? 'inc' : ''}"><td><b>${diaSem(d.fecha)}</b> ${fmtDia(d.fecha)}</td><td class="code">${d.marcas.join(' · ')}</td>
        <td>${d.tramos.map((t) => `${t.entrada}–${t.salida || '<b class="bad">sin salida</b>'}${nomSuc ? ` <span class="hs-loc ${t.suc ? '' : 'sin'}">${esc(nomSuc(t.suc))}</span>` : ''}`).join(', ')}</td>
        <td class="num">${hm(d.minutos)}${d.incompleta ? ' <span class="badge b-PENDIENTE">incompleta</span>' : ''}</td></tr>`).join('')}</tbody></table>`;
  }

  // ---------- Programación de días de trabajo ----------
  const addDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoLocal(d); };
  const lunesDe = (iso) => { const d = new Date(iso + 'T12:00:00'); return addDias(iso, -((d.getDay() + 6) % 7)); };
  const DIAS_LV = [['1', 'Lun'], ['2', 'Mar'], ['3', 'Mié'], ['4', 'Jue'], ['5', 'Vie'], ['6', 'Sáb'], ['0', 'Dom']];
  const horario = (t) => (t.hora_desde ? `${t.hora_desde}–${t.hora_hasta}` : 'Sin horario');
  const minTurno = (t) => { if (!t.hora_desde) return 0; const [a, b] = t.hora_desde.split(':').map(Number); const [c, d] = t.hora_hasta.split(':').map(Number); let m = c * 60 + d - (a * 60 + b); if (m <= 0) m += 1440; return m; };
  const fechasEntre = (d, h, dias) => { const out = []; for (let f = d; f <= h && out.length < 400; f = addDias(f, 1)) if (dias.includes(String(new Date(f + 'T12:00:00').getDay()))) out.push(f); return out; };

  VIEWS.programacion = async (main) => {
    const hoy = hoyISO();
    const sucs = (await api('/api/sucursales'));
    const activas = sucs.filter((s) => s.activo);
    const st = VIEWS.programacion._st || (VIEWS.programacion._st = { lunes: lunesDe(hoy), suc: '' });
    const ultHorario = VIEWS.programacion._h || (VIEWS.programacion._h = {});
    main.innerHTML = `<h1>Programación</h1><p class="sub">Días y horarios que trabaja cada empleado en cada sucursal. Tocá un día para programarlo o cambiarlo.</p>
      <div class="toolbar">
        <div class="f"><label>Sucursal</label><select id="pg-suc"><option value="">Todas</option>${activas.map((s) => `<option value="${s.id}" ${String(s.id) === String(st.suc) ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>
        <div style="display:flex;gap:6px;align-items:center;margin-bottom:2px"><button class="btn ghost sm" id="pg-prev" title="Semana anterior">◀</button>
          <b id="pg-tit" style="min-width:190px;text-align:center"></b><button class="btn ghost sm" id="pg-next" title="Semana siguiente">▶</button>
          <button class="btn ghost sm" id="pg-hoy">Hoy</button></div>
        <div class="spacer"></div>
        <button class="btn sec" id="pg-copiar" title="Copia lo programado la semana anterior a esta semana (sin eventos)">Copiar semana ant.</button>
        <button class="btn sec" id="pg-evento">🎉 Nuevo evento</button>
        <button class="btn" id="pg-varios">Programar varios días</button>
      </div>
      <div class="pg-leyenda">${activas.map((s) => `<span><i style="background:${sucColor(s.id, sucs)}"></i>${esc(s.nombre)}</span>`).join('')}<span><i class="lg-lic"></i>Vacaciones / licencia aprobada</span><span><i class="lg-pend"></i>Pedida, sin aprobar</span></div>
      <div id="pg-tbl"><p class="muted">Cargando…</p></div>`;
    let data = null;
    const cargar = async () => {
      const dias = [...Array(7)].map((_, i) => addDias(st.lunes, i));
      $('#pg-tit').textContent = `${fmtDia(dias[0]).slice(0, 5)} al ${fmtDia(dias[6])}`;
      data = await api(`/api/programacion?desde=${dias[0]}&hasta=${dias[6]}${st.suc ? '&sucursal_id=' + st.suc : ''}`);
      if (!data.empleados.length) {
        $('#pg-tbl').innerHTML = `<div class="card empty" style="padding:32px"><div style="font-size:2rem">🗓️</div><b>No hay empleados asignados${st.suc ? ' a esta sucursal' : ' a sucursales'}.</b><br>
          Asignalos en ${puede('sucursales') ? '<a href="#/sucursales">Sucursales</a>' : 'Sucursales'}${puede('usuarios') ? ' o en <a href="#/usuarios">Usuarios</a>' : ''}.</div>`;
        return;
      }
      const porCelda = new Map();
      for (const t of data.turnos) { const k = t.usuario_id + '|' + t.fecha; if (!porCelda.has(k)) porCelda.set(k, []); porCelda.get(k).push(t); }
      const licDe = (u, f) => { const ls = data.licencias.filter((l) => l.usuario_id === u && l.desde <= f && l.hasta >= f); return ls.find((l) => l.estado === 'APROBADA') || ls[0]; };
      const sucsEmp = (e) => e.sucursales.filter((id) => activas.some((s) => s.id === id) && (!st.suc || String(id) === String(st.suc)));
      const filas = data.empleados.map((e) => {
        let dTot = 0, mTot = 0, dLic = 0;
        const celdas = dias.map((f) => {
          const ts = porCelda.get(e.id + '|' + f) || [];
          if (ts.length) dTot++; ts.forEach((t) => { mTot += minTurno(t); });
          const lic = licDe(e.id, f);
          if (lic && lic.estado === 'APROBADA') dLic++;
          const libres = lic && lic.estado === 'APROBADA' ? [] : sucsEmp(e).filter((id) => !ts.some((t) => t.sucursal_id === id));
          return `<td class="pg-cel ${f === hoy ? 'hoy' : ''} ${f < hoy ? 'pasado' : ''} ${lic && lic.estado === 'APROBADA' ? 'lic' : ''}">${lic ? `<div class="pg-lic ${lic.estado === 'APROBADA' ? '' : 'pend'}" title="${esc(lic.tipo_nombre)} del ${fmtDia(lic.desde)} al ${fmtDia(lic.hasta)}${lic.estado === 'APROBADA' ? '' : ' · pendiente de aprobación'}">${SOL_ICO[lic.tipo] || '📝'} ${esc(lic.tipo_nombre)}${lic.estado === 'APROBADA' ? '' : '<small>pendiente</small>'}</div>` : ''}${ts.map((t) => `<button class="pg-chip" style="--c:${sucColor(t.sucursal_id, sucs)}" data-t="${t.id}" title="${esc(t.sucursal)}${t.evento ? ' · Evento: ' + esc(t.evento) : ''}${t.nota ? ' · ' + esc(t.nota) : ''}"><b>${esc(sucCorto(t.sucursal))}</b><span>${horario(t)}</span>${t.evento ? `<em>🎉 ${esc(t.evento)}</em>` : ''}</button>`).join('')}
            ${libres.length ? `<button class="pg-add" data-u="${e.id}" data-f="${f}" title="Programar">${ts.length ? '+' : '<span>+</span>'}</button>` : ''}</td>`;
        }).join('');
        return `<tr><th class="pg-emp"><b>${esc(e.nombre)}</b><small>${esc(e.rol_nombre)} · ${e.sucursales.map((id) => esc(sucCorto((sucs.find((s) => s.id === id) || {}).nombre))).join(', ') || 'sin sucursal'}</small></th>${celdas}
          <td class="num pg-tot"><b>${dTot}</b> ${dTot === 1 ? 'día' : 'días'}${mTot ? `<small>${hm(mTot)} h</small>` : ''}${dLic ? `<small class="pg-tot-lic">${dLic} de licencia</small>` : ''}</td></tr>`;
      }).join('');
      const pie = dias.map((f) => {
        const ts = data.turnos.filter((t) => t.fecha === f);
        const cnt = activas.map((s) => [s, ts.filter((t) => t.sucursal_id === s.id).length]).filter(([, n]) => n);
        const nl = new Set(data.licencias.filter((l) => l.estado === 'APROBADA' && l.desde <= f && l.hasta >= f && data.empleados.some((e) => e.id === l.usuario_id)).map((l) => l.usuario_id)).size;
        return `<td class="pg-pie">${cnt.map(([s, n]) => `<span style="color:${sucColor(s.id, sucs)}">${esc(sucCorto(s.nombre))} <b>${n}</b></span>`).join('') || '<span class="muted">—</span>'}${nl ? `<span class="pg-pie-lic">🏖️ ${nl} de licencia</span>` : ''}</td>`;
      }).join('');
      const filaEv = `<tr class="pg-evrow"><th class="pg-emp"><b>🎉 Eventos</b><small>Tocá + para crear uno</small></th>${dias.map((f) => `<td class="pg-cel ${f === hoy ? 'hoy' : ''}">
        ${data.eventos.filter((e) => e.fecha === f).map((e) => `<button class="pg-ev" style="--c:${sucColor(e.sucursal_id, sucs)}" data-ev="${e.id}" title="${esc(e.sucursal)}${e.descripcion ? ' · ' + esc(e.descripcion) : ''}">
          <b>${esc(e.nombre)}</b><span>${esc(sucCorto(e.sucursal))}${e.hora_desde ? ' · ' + horario(e) : ''}</span><small>👥 ${e.personal.length} ${e.personal.length === 1 ? 'persona' : 'personas'}</small></button>`).join('')}
        ${f >= hoy ? `<button class="pg-add pg-add-ev" data-evf="${f}" title="Nuevo evento">+</button>` : ''}</td>`).join('')}<td></td></tr>`;
      $('#pg-tbl').innerHTML = `<div class="tbl-wrap"><table class="pg-tabla"><thead><tr><th>Empleado</th>${dias.map((f) => `<th class="${f === hoy ? 'hoy' : ''}">${diaSem(f)}<small>${fmtDia(f).slice(0, 5)}</small></th>`).join('')}<th class="num">Semana</th></tr></thead>
        <tbody>${filaEv}${filas}</tbody><tfoot><tr><th>Personas por día</th>${pie}<td></td></tr></tfoot></table></div>
        <p class="stock-hint mt">Un día sin programar es franco. Los turnos que pasan la medianoche (ej. 20:00–04:00) se cargan en el día en que empiezan.</p>`;
      $$('.pg-ev').forEach((b) => b.addEventListener('click', () => editarEvento(data.eventos.find((e) => e.id == b.dataset.ev))));
      $$('.pg-add-ev').forEach((b) => b.addEventListener('click', () => editarEvento(null, b.dataset.evf)));
      $$('.pg-add:not(.pg-add-ev)').forEach((b) => b.addEventListener('click', () => editarDia(data.empleados.find((e) => e.id == b.dataset.u), b.dataset.f, null)));
      $$('.pg-chip').forEach((b) => b.addEventListener('click', () => { const t = data.turnos.find((x) => x.id == b.dataset.t); editarDia(data.empleados.find((e) => e.id === t.usuario_id), t.fecha, t); }));
    };
    const opcSuc = (ids, sel) => ids.map((id) => sucs.find((s) => s.id === id)).filter((s) => s && (s.activo || s.id === sel))
      .map((s) => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('');
    const editarDia = (e, f, t) => {
      const ocupadas = data.turnos.filter((x) => x.usuario_id === e.id && x.fecha === f && (!t || x.id !== t.id)).map((x) => x.sucursal_id);
      const ids = e.sucursales.filter((id) => !ocupadas.includes(id) && (!st.suc || !t ? (!st.suc || String(id) === String(st.suc)) : true));
      const sel = t ? t.sucursal_id : ids[0];
      const h = t || ultHorario[sel] || {};
      const lp = data.licencias.find((l) => l.usuario_id === e.id && l.desde <= f && l.hasta >= f);
      const m = modal(`<h2>${esc(e.nombre)}</h2><p class="sub" style="margin-top:-6px">${diaSem(f)} ${fmtDia(f)}</p>
        ${lp ? `<div class="tip-lic">${SOL_ICO[lp.tipo] || '📝'} Pidió <b>${esc(lp.tipo_nombre.toLowerCase())}</b> del ${fmtDia(lp.desde)} al ${fmtDia(lp.hasta)}${lp.estado === 'APROBADA' ? ' (aprobada)' : ', todavía sin aprobar'}. Si se aprueba, este día se quita de la programación.</div>` : ''}<form id="f-pg">
        <div class="f"><label>Sucursal</label><select name="sucursal_id">${opcSuc(t ? [...new Set([t.sucursal_id, ...e.sucursales.filter((id) => !ocupadas.includes(id))])] : ids, sel)}</select></div>
        <div class="row mt"><div class="f"><label>Entra</label><input type="time" name="hora_desde" value="${esc(h.hora_desde || '')}"></div>
          <div class="f"><label>Sale</label><input type="time" name="hora_hasta" value="${esc(h.hora_hasta || '')}"></div></div>
        <div class="stock-hint">Podés dejar el horario vacío si todavía no está definido.</div>
        <div class="f mt"><label>Nota</label><input name="nota" maxlength="200" value="${esc(t && t.nota ? t.nota : '')}" placeholder="Ej.: apertura, evento, cubre a…"></div>
        <div class="form-actions">${t ? '<button type="button" class="btn ghost" id="pg-del" style="margin-right:auto;color:var(--accent)">Quitar este día</button>' : ''}
          <button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`);
      const fm = $('#f-pg', m);
      fm.sucursal_id.addEventListener('change', () => { if (!t) { const u = ultHorario[fm.sucursal_id.value]; if (u) { fm.hora_desde.value = u.hora_desde || ''; fm.hora_hasta.value = u.hora_hasta || ''; } } });
      fm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const body = { sucursal_id: Number(fm.sucursal_id.value), hora_desde: fm.hora_desde.value, hora_hasta: fm.hora_hasta.value, nota: fm.nota.value };
        try {
          if (t) await api('/api/programacion/' + t.id, { method: 'PUT', body });
          else await api('/api/programacion', { method: 'POST', body: { ...body, usuario_ids: [e.id], fechas: [f] } });
          ultHorario[body.sucursal_id] = { hora_desde: body.hora_desde, hora_hasta: body.hora_hasta };
          closeModal(); toast('Día programado'); cargar();
        } catch (err) { toast(err.message, true); }
      });
      if (t) $('#pg-del', m).addEventListener('click', async () => {
        try { await api('/api/programacion/' + t.id, { method: 'DELETE' }); closeModal(); toast('Día quitado'); cargar(); } catch (err) { toast(err.message, true); }
      });
    };
    const editarEvento = (ev, fecha) => {
      const sucIni = ev ? ev.sucursal_id : (st.suc ? Number(st.suc) : (activas[0] || {}).id);
      const marcados = new Set(ev ? ev.personal : []);
      const m = modal(`<h2>${ev ? 'Editar evento' : '🎉 Nuevo evento'}</h2><form id="f-ev">
        <div class="row"><div class="f" style="flex:2"><label>Nombre del evento *</label><input name="nombre" required maxlength="120" value="${esc(ev ? ev.nombre : '')}" placeholder="Ej.: Fiesta de fin de año, show en vivo, cumpleaños privado"></div>
          <div class="f"><label>Fecha *</label><input type="date" name="fecha" required value="${ev ? ev.fecha : fecha || st.lunes}"></div></div>
        <div class="row mt"><div class="f"><label>Sucursal *</label><select name="sucursal_id">${sucs.filter((s) => s.activo || (ev && s.id === ev.sucursal_id)).map((s) => `<option value="${s.id}" ${s.id === sucIni ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>
          <div class="f"><label>Empieza</label><input type="time" name="hora_desde" value="${esc(ev && ev.hora_desde ? ev.hora_desde : '')}"></div>
          <div class="f"><label>Termina</label><input type="time" name="hora_hasta" value="${esc(ev && ev.hora_hasta ? ev.hora_hasta : '')}"></div></div>
        <div class="row mt"><div class="f"><label>Entrada del personal</label><input type="time" name="personal_desde" value="${esc(ev && ev.personal_desde && ev.personal_desde !== ev.hora_desde ? ev.personal_desde : '')}"></div>
          <div class="f"><label>Salida del personal</label><input type="time" name="personal_hasta" value="${esc(ev && ev.personal_hasta && ev.personal_hasta !== ev.hora_hasta ? ev.personal_hasta : '')}"></div>
          <div class="f" style="flex:2"><p class="stock-hint" style="margin:24px 0 0">Si el personal entra antes o sale después del evento. Vacío = mismo horario que el evento.</p></div></div>
        <div class="f mt"><label>Descripción</label><textarea name="descripcion" maxlength="500" rows="2" placeholder="Cantidad de invitados, menú, contacto…">${esc(ev && ev.descripcion ? ev.descripcion : '')}</textarea></div>
        <div class="f mt"><label>Personal del evento <a href="#" id="ev-todos" style="font-weight:400">(marcar todos)</a></label><div class="chk-grupo chk-lista" id="ev-emp"></div>
          <div class="stock-hint">Quedan programados ese día en la sucursal del evento. Si ya tenían un turno ahí, se reemplaza por el del evento.</div></div>
        <div class="form-actions">${ev ? '<button type="button" class="btn ghost" id="ev-del" style="margin-right:auto;color:var(--accent)">Eliminar evento</button>' : ''}
          <button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar evento</button></div></form>`, { wide: true });
      const fm = $('#f-ev', m);
      const pintar = async () => {
        $$('input[name=emp]:checked', fm).forEach((c) => marcados.add(Number(c.value)));
        $$('input[name=emp]:not(:checked)', fm).forEach((c) => marcados.delete(Number(c.value)));
        const s = Number(fm.sucursal_id.value), f = fm.fecha.value;
        let ocup = data.turnos, licsF = data.licencias;
        if (f && (f < data.desde || f > data.hasta)) { try { const r = await api(`/api/programacion?desde=${f}&hasta=${f}`); ocup = r.turnos; licsF = r.licencias; } catch (_) { ocup = []; licsF = []; } }
        const lista = data.empleados.filter((e) => e.sucursales.includes(s));
        $('#ev-emp', m).innerHTML = lista.map((e) => {
          const otros = ocup.filter((t) => t.usuario_id === e.id && t.fecha === f && (!ev || t.evento_id !== ev.id));
          const lic = licsF.find((l) => l.usuario_id === e.id && l.estado === 'APROBADA' && l.desde <= f && l.hasta >= f);
          if (lic) return `<label class="check" style="opacity:.6"><input type="checkbox" disabled> ${esc(e.nombre)} <span class="muted" style="font-size:.8rem">· ${SOL_ICO[lic.tipo] || ''} ${esc(lic.tipo_nombre.toLowerCase())}</span></label>`;
          return `<label class="check"><input type="checkbox" name="emp" value="${e.id}" ${marcados.has(e.id) ? 'checked' : ''}> ${esc(e.nombre)}
            ${otros.length ? `<span class="muted" style="font-size:.8rem">· ya programado: ${otros.map((t) => `${esc(sucCorto(t.sucursal))} ${horario(t)}`).join(', ')}</span>` : ''}</label>`;
        }).join('') || '<span class="muted">Nadie asignado a esta sucursal.</span>';
      };
      fm.sucursal_id.addEventListener('change', pintar); fm.fecha.addEventListener('change', pintar);
      $('#ev-todos', m).addEventListener('click', (e) => { e.preventDefault(); const cs = $$('input[name=emp]', fm); const all = cs.every((c) => c.checked); cs.forEach((c) => { c.checked = !all; }); });
      pintar();
      fm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = { nombre: fm.nombre.value, fecha: fm.fecha.value, sucursal_id: Number(fm.sucursal_id.value), hora_desde: fm.hora_desde.value, hora_hasta: fm.hora_hasta.value,
          personal_desde: fm.personal_desde.value, personal_hasta: fm.personal_hasta.value, descripcion: fm.descripcion.value,
          empleados: $$('input[name=emp]:checked', fm).map((c) => Number(c.value)) };
        try {
          const r = await api(ev ? '/api/eventos/' + ev.id : '/api/eventos', { method: ev ? 'PUT' : 'POST', body });
          closeModal(); toast(`Evento guardado · ${r.personal} ${r.personal === 1 ? 'persona programada' : 'personas programadas'}`);
          if (body.fecha < st.lunes || body.fecha > addDias(st.lunes, 6)) st.lunes = lunesDe(body.fecha);
          cargar();
        } catch (err) { toast(err.message, true); }
      });
      if (ev) $('#ev-del', m).addEventListener('click', async () => {
        if (!confirm(`¿Eliminar el evento "${ev.nombre}"? También se quitan los días programados de su personal.`)) return;
        try { await api('/api/eventos/' + ev.id, { method: 'DELETE' }); closeModal(); toast('Evento eliminado'); cargar(); } catch (err) { toast(err.message, true); }
      });
    };
    const varios = () => {
      const sucIni = st.suc ? Number(st.suc) : (activas[0] || {}).id;
      const m = modal(`<h2>Programar varios días</h2><form id="f-pv">
        <div class="seg" id="pv-acc"><label><input type="radio" name="acc" value="prog" checked> Programar</label><label><input type="radio" name="acc" value="quitar"> Quitar días</label></div>
        <div class="row mt"><div class="f" id="pv-suc-w"><label>Sucursal</label><select name="sucursal_id">${activas.map((s) => `<option value="${s.id}" ${s.id === sucIni ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>
          <div class="f"><label>Desde</label><input type="date" name="desde" value="${st.lunes}"></div><div class="f"><label>Hasta</label><input type="date" name="hasta" value="${addDias(st.lunes, 6)}"></div></div>
        <div class="f mt"><label>Días de la semana</label><div class="dias-sel">${DIAS_LV.map(([v, n]) => `<label><input type="checkbox" name="dia" value="${v}" checked><span>${n}</span></label>`).join('')}</div></div>
        <div class="row mt" id="pv-hor"><div class="f"><label>Entra</label><input type="time" name="hora_desde"></div><div class="f"><label>Sale</label><input type="time" name="hora_hasta"></div>
          <div class="f" style="flex:2"><label>Nota</label><input name="nota" maxlength="200"></div></div>
        <div class="f mt"><label>Empleados <a href="#" id="pv-todos" style="font-weight:400">(marcar todos)</a></label><div class="chk-grupo chk-lista" id="pv-emp"></div></div>
        <label class="check mt" id="pv-reem"><input type="checkbox" name="reemplazar"> Si ese día ya estaba programado en otra sucursal, reemplazarlo</label>
        <div class="card mt" id="pv-res" style="background:#eaf2fa;border-color:#c9d6e3"></div>
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn" id="pv-ok">Programar</button></div></form>`, { wide: true });
      const fm = $('#f-pv', m);
      const acc = () => fm.acc.value;
      const pintarEmp = () => {
        const s = Number(fm.sucursal_id.value);
        const lista = data.empleados.filter((e) => e.sucursales.includes(s));
        const marcados = new Set($$('input[name=emp]:checked', fm).map((c) => Number(c.value)));
        $('#pv-emp', m).innerHTML = lista.map((e) => `<label class="check"><input type="checkbox" name="emp" value="${e.id}" ${marcados.has(e.id) ? 'checked' : ''}> ${esc(e.nombre)}</label>`).join('') || '<span class="muted">Nadie asignado a esta sucursal.</span>';
        $$('input[name=emp]', fm).forEach((c) => c.addEventListener('change', resumen));
      };
      const fechas = () => fechasEntre(fm.desde.value, fm.hasta.value, $$('input[name=dia]:checked', fm).map((c) => c.value));
      const resumen = () => {
        const n = fechas().length, e = $$('input[name=emp]:checked', fm).length;
        const q = acc() === 'quitar';
        $('#pv-hor', m).hidden = q; $('#pv-reem', m).hidden = q;
        $('#pv-ok', m).textContent = q ? 'Quitar días' : 'Programar';
        $('#pv-res', m).innerHTML = !fm.desde.value || !fm.hasta.value || fm.hasta.value < fm.desde.value ? 'Revisá las fechas.'
          : `${q ? 'Se quitan' : 'Se programan'} <b>${n}</b> ${n === 1 ? 'día' : 'días'} para <b>${e}</b> ${e === 1 ? 'empleado' : 'empleados'}${q ? ' en la sucursal elegida' : ''}${n && e ? ` (${n * e} en total)` : ''}.`;
      };
      fm.sucursal_id.addEventListener('change', () => { pintarEmp(); resumen(); });
      [fm.desde, fm.hasta].forEach((i) => i.addEventListener('change', resumen));
      $$('input[name=dia], input[name=acc]', fm).forEach((c) => c.addEventListener('change', resumen));
      $('#pv-todos', m).addEventListener('click', (ev) => { ev.preventDefault(); const cs = $$('input[name=emp]', fm); const all = cs.every((c) => c.checked); cs.forEach((c) => { c.checked = !all; }); resumen(); });
      pintarEmp(); resumen();
      fm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const fs = fechas(); const emp = $$('input[name=emp]:checked', fm).map((c) => Number(c.value));
        if (!emp.length) return toast('Elegí al menos un empleado', true);
        if (!fs.length) return toast('No hay días en ese rango con los días de la semana elegidos', true);
        try {
          if (acc() === 'quitar') {
            const r = await api('/api/programacion/quitar', { method: 'POST', body: { usuario_ids: emp, fechas: fs, sucursal_id: Number(fm.sucursal_id.value) } });
            toast(`${r.quitados} ${r.quitados === 1 ? 'día quitado' : 'días quitados'}`);
          } else {
            const r = await api('/api/programacion', { method: 'POST', body: { usuario_ids: emp, fechas: fs, sucursal_id: Number(fm.sucursal_id.value),
              hora_desde: fm.hora_desde.value, hora_hasta: fm.hora_hasta.value, nota: fm.nota.value, reemplazar: fm.reemplazar.checked } });
            toast(`Listo: ${r.creados} nuevos${r.actualizados ? `, ${r.actualizados} actualizados` : ''}${r.quitados ? `, ${r.quitados} reemplazados` : ''}${r.omitidos ? ` · ${r.omitidos} ${r.omitidos === 1 ? 'día salteado' : 'días salteados'} por vacaciones o licencia` : ''}`);
          }
          closeModal(); cargar();
        } catch (err) { toast(err.message, true); }
      });
    };
    $('#pg-suc').addEventListener('change', (e) => { st.suc = e.target.value; cargar(); });
    $('#pg-prev').addEventListener('click', () => { st.lunes = addDias(st.lunes, -7); cargar(); });
    $('#pg-next').addEventListener('click', () => { st.lunes = addDias(st.lunes, 7); cargar(); });
    $('#pg-hoy').addEventListener('click', () => { st.lunes = lunesDe(hoy); cargar(); });
    $('#pg-evento').addEventListener('click', () => { if (!activas.length) return toast('Primero cargá una sucursal', true); editarEvento(null, hoy > st.lunes && hoy <= addDias(st.lunes, 6) ? hoy : st.lunes); });
    $('#pg-varios').addEventListener('click', () => { if (!activas.length) return toast('Primero cargá una sucursal', true); varios(); });
    $('#pg-copiar').addEventListener('click', async () => {
      if (!confirm(`¿Copiar lo programado la semana anterior a la semana del ${fmtDia(st.lunes)}${st.suc ? ' (solo esta sucursal)' : ''}? Los días que ya estén programados no se tocan.`)) return;
      try { const r = await api('/api/programacion/copiar-semana', { method: 'POST', body: { desde: st.lunes, sucursal_id: st.suc ? Number(st.suc) : null } }); toast(r.copiados ? `${r.copiados} días copiados` : 'No había nada nuevo para copiar'); cargar(); }
      catch (err) { toast(err.message, true); }
    });
    await cargar();
  };

  // Pronóstico de la noche (18 a 3 h) en el panel
  async function climaNoche(cont) {
    if (!cont) return;
    try {
      const c = await api('/api/clima');
      if (!document.body.contains(cont)) return;
      if (c.error_clima) { cont.innerHTML = `<div class="clima clima-err">🌡️ ${esc(c.error_clima)}</div>`; return; }
      const r = c.resumen;
      const hoyN = c.noche === hoyISO();
      cont.innerHTML = `<section class="clima">
        <div class="clima-res">
          <div class="clima-ico">${r.icono}</div>
          <div><small>${esc(c.ciudad)} · ${hoyN ? 'Esta noche' : 'Noche del ' + fmtDia(c.noche).slice(0, 5)} · ${c.desde} a ${c.hasta} h</small>
            <b>${r.temp_min}° a ${r.temp_max}°</b><span>${esc(r.texto)} · 💧 ${r.lluvia_prob_max ?? 0}%${r.lluvia_mm ? ` (${String(r.lluvia_mm).replace('.', ',')} mm)` : ''} · 💨 ${r.viento_max} km/h${r.rafagas_max >= 35 ? `, ráfagas ${r.rafagas_max}` : ''}</span>
            ${c.avisos.length ? `<div class="clima-av">${c.avisos.map((a) => `<em>⚠️ ${esc(a)}</em>`).join('')}</div>` : ''}</div></div>
        <div class="clima-horas">${c.horas.map((h) => `<div class="${(h.lluvia_prob || 0) >= 50 ? 'llueve' : ''}" title="${esc(h.texto)} · sensación ${h.sensacion}° · viento ${h.viento} km/h"><span>${h.hora.slice(0, 2)} h</span><i>${h.icono}</i><b>${h.temp}°</b><small>💧${h.lluvia_prob ?? 0}%</small></div>`).join('')}</div>
        <p class="clima-src">Pronóstico ${esc(c.fuente)}${c.desactualizado ? ' (sin conexión, último dato disponible)' : ''}</p></section>`;
    } catch (_) { cont.innerHTML = ''; }
  }

  // Calendario de hoy y mañana (panel de quien programa): eventos y personal por sucursal
  async function calendarioHoyManiana(cont) {
    try {
      const hoy = hoyISO(), man = addDias(hoy, 1);
      const [d, sucs] = await Promise.all([api(`/api/programacion?desde=${hoy}&hasta=${man}`), api('/api/sucursales')]);
      if (!document.body.contains(cont)) return;
      const nom = new Map(d.empleados.map((e) => [e.id, e.nombre]));
      const dia = (f, titulo) => {
        const evs = d.eventos.filter((e) => e.fecha === f);
        const ts = d.turnos.filter((t) => t.fecha === f);
        const porSuc = sucs.map((s) => [s, ts.filter((t) => t.sucursal_id === s.id).sort((a, b) => String(a.hora_desde || '99').localeCompare(String(b.hora_desde || '99')))]).filter(([, l]) => l.length);
        const lics = [...new Map(d.licencias.filter((l) => l.estado === 'APROBADA' && l.desde <= f && l.hasta >= f).map((l) => [l.usuario_id, l])).values()];
        const licHtml = lics.length ? `<div class="cal-lic">🏖️ <b>De licencia:</b> ${lics.map((l) => `${esc(nom.get(l.usuario_id) || 'Empleado')} <span class="muted">(${esc(l.tipo_nombre.toLowerCase())})</span>`).join(', ')}</div>` : '';
        return `<div class="cal-dia ${f === hoy ? 'hoy' : ''}"><header><b>${titulo}</b><span>${diaSem(f)} ${fmtDia(f)}</span><em>${ts.length} ${ts.length === 1 ? 'persona' : 'personas'}</em></header>
          ${evs.map((e) => `<div class="cal-ev" style="--c:${sucColor(e.sucursal_id, sucs)}">🎉 <b>${esc(e.nombre)}</b> · ${esc(sucCorto(e.sucursal))}${e.hora_desde ? ' · ' + horario(e) : ''} · 👥 ${e.personal.length}</div>`).join('')}
          ${porSuc.length ? porSuc.map(([s, l]) => `<div class="cal-suc" style="--c:${sucColor(s.id, sucs)}"><h4>${esc(s.nombre)} <small>${l.length}</small></h4>
            <ul>${l.map((t) => `<li><span>${esc(nom.get(t.usuario_id) || '')}</span><b>${horario(t)}</b>${t.evento ? '<i title="Evento">🎉</i>' : ''}</li>`).join('')}</ul></div>`).join('')
            : '<p class="muted" style="margin:6px 0">Nadie programado.</p>'}${licHtml}</div>`;
      };
      cont.innerHTML = `<div class="cal-head"><h2>Calendario del personal</h2><a href="#/programacion" style="white-space:nowrap">Ver programación →</a></div>
        <div class="cal-grid">${dia(hoy, 'Hoy')}${dia(man, 'Mañana')}</div>`;
    } catch (_) { cont.innerHTML = ''; }
  }

  // Próximos días programados del propio usuario (Mis horas y panel)
  async function misProximosDias(cont, { titulo = 'Mis próximos días de trabajo', dias = 14 } = {}) {
    try {
      const hoy = hoyISO();
      const r = await api(`/api/programacion/mia?desde=${hoy}&hasta=${addDias(hoy, dias - 1)}`);
      if (!cont || !document.body.contains(cont)) return;
      const licDia = new Map();
      (r.licencias || []).forEach((l) => { for (let f = l.desde < hoy ? hoy : l.desde; f <= l.hasta && f <= r.hasta; f = addDias(f, 1)) if (!licDia.has(f) || l.estado === 'APROBADA') licDia.set(f, l); });
      if (!r.turnos.length && !licDia.size) { cont.innerHTML = ''; return; }
      const porDia = new Map(); r.turnos.forEach((t) => { if (!porDia.has(t.fecha)) porDia.set(t.fecha, []); porDia.get(t.fecha).push(t); });
      [...licDia.keys()].forEach((f) => { if (!porDia.has(f)) porDia.set(f, []); });
      const ordenados = [...porDia].sort(([a], [b]) => a.localeCompare(b));
      cont.innerHTML = `<h2 class="mt" style="margin-top:22px">${titulo}</h2><div class="mis-dias">${ordenados.map(([f, ts]) => `
        <div class="mis-dia ${f === hoy ? 'hoy' : ''}"><div class="md-f"><span>${f === hoy ? 'Hoy' : f === addDias(hoy, 1) ? 'Mañana' : diaSem(f)}</span><b>${fmtDia(f).slice(0, 5)}</b></div>
          <div>${licDia.has(f) ? `<div class="md-t md-lic">${SOL_ICO[licDia.get(f).tipo] || '📝'} <b>${esc(licDia.get(f).tipo_nombre)}</b>${licDia.get(f).estado === 'APROBADA' ? '' : '<small>Pedida, sin aprobar</small>'}</div>` : ''}${ts.map((t) => `<div class="md-t"><b>${esc(t.sucursal)}</b> ${horario(t)}${t.evento ? `<small class="md-ev">🎉 Evento: ${esc(t.evento)}</small>` : ''}${t.nota ? `<small>${esc(t.nota)}</small>` : ''}</div>`).join('')}</div></div>`).join('')}</div>
        <p class="stock-hint">Los días que no aparecen son franco.</p>`;
    } catch (_) { /* sin datos */ }
  }

  // ---------- Tablero en vivo (Fudo) ----------
  const pesos = (n) => '$ ' + Math.round(n || 0).toLocaleString('es-AR');
  const pesosK = (n) => (Math.abs(n) >= 1e6 ? '$ ' + (n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' M' : Math.abs(n) >= 1e3 ? '$ ' + Math.round(n / 1e3).toLocaleString('es-AR') + ' k' : pesos(n));
  const horaAR = (iso) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
  const durTxt = (m) => (m == null ? '—' : m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`);

  // Gráfico de líneas/áreas en SVG con cruz y tooltip (una sola escala)
  function graficoLinea(cont, { series, formato = (v) => v, alto = 200, yMin = 0, yMax = null }) {
    const W = Math.max(280, cont.clientWidth || 600), H = alto, ml = 36, mr = 12, mt = 10, mb = 24;
    const todos = series.flatMap((s) => s.puntos);
    if (!todos.length) { cont.innerHTML = '<div class="tb-vacio">Sin datos todavía</div>'; return; }
    const t0 = Math.min(...todos.map((p) => p.x)), t1 = Math.max(...todos.map((p) => p.x));
    const vmax = yMax != null ? yMax - yMin : Math.max(1, ...todos.map((p) => p.y)); const paso = vmax <= 5 ? 1 : vmax <= 20 ? 5 : vmax <= 60 ? 10 : vmax <= 150 ? 25 : 50; const ymax = yMax != null ? yMax : Math.ceil(vmax / paso) * paso;
    const X = (x) => ml + ((x - t0) / Math.max(1, t1 - t0)) * (W - ml - mr), Y = (y) => mt + (1 - (y - yMin) / Math.max(1, ymax - yMin)) * (H - mt - mb);
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" class="tb-svg" role="img">`;
    for (let v = Math.ceil(yMin / paso) * paso; v <= ymax; v += paso) svg += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" class="tb-grid"/><text x="${ml - 6}" y="${Y(v) + 4}" class="tb-ax" text-anchor="end">${v}</text>`;
    const h0 = new Date(t0); h0.setMinutes(0, 0, 0);
    for (let h = h0.getTime() + 3600e3; h <= t1; h += 3600e3) { const hh = new Date(h).getHours(); if ((t1 - t0) > 10 * 3600e3 && hh % 2) continue; svg += `<text x="${X(h)}" y="${H - 6}" class="tb-ax" text-anchor="middle">${String(hh).padStart(2, '0')}h</text>`; }
    for (const s of series) {
      if (!s.puntos.length) continue;
      const d = s.puntos.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
      if (s.area) svg += `<path d="${d}L${X(s.puntos.at(-1).x).toFixed(1)},${Y(yMin)}L${X(s.puntos[0].x).toFixed(1)},${Y(yMin)}Z" fill="${s.color}" opacity=".12"/>`;
      svg += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${s.punteada ? 'stroke-dasharray="5 4"' : ''}/>`;
    }
    const ult = series[0].puntos.at(-1); if (ult) svg += `<circle cx="${X(ult.x)}" cy="${Y(ult.y)}" r="4.5" fill="${series[0].color}" stroke="#fff" stroke-width="2"/>`;
    svg += `<line class="tb-cruz" visibility="hidden" y1="${mt}" y2="${H - mb}" x1="-10" x2="-10"/><rect x="${ml}" y="${mt}" width="${W - ml - mr}" height="${H - mt - mb}" fill="transparent" class="tb-hit"/></svg><div class="tb-tip" hidden></div>`;
    cont.innerHTML = svg;
    const hit = cont.querySelector('.tb-hit'), cruz = cont.querySelector('.tb-cruz'), tip = cont.querySelector('.tb-tip'), svgEl = cont.querySelector('svg');
    const mover = (ev) => {
      const r = svgEl.getBoundingClientRect(); const cx = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) * (W / r.width);
      const x = t0 + ((cx - ml) / (W - ml - mr)) * (t1 - t0);
      const filas = series.map((s) => { if (!s.puntos.length) return null; const p = s.puntos.reduce((b, q) => (Math.abs(q.x - x) < Math.abs(b.x - x) ? q : b)); return { s, p }; }).filter(Boolean);
      if (!filas.length) return;
      const px = X(filas[0].p.x); cruz.setAttribute('visibility', 'visible'); cruz.setAttribute('x1', px); cruz.setAttribute('x2', px);
      tip.hidden = false; tip.innerHTML = `<b>${horaAR(filas[0].p.x)}</b>${filas.map(({ s, p }) => `<div><i style="background:${s.color}${s.punteada ? ';opacity:.6' : ''}"></i>${esc(s.nombre)}: <b>${formato(p.y)}</b></div>`).join('')}`;
      const left = (px / W) * r.width; tip.style.left = Math.min(r.width - 150, Math.max(0, left + 12)) + 'px';
    };
    hit.addEventListener('mousemove', mover); hit.addEventListener('touchmove', mover, { passive: true }); hit.addEventListener('touchstart', mover, { passive: true });
    hit.addEventListener('mouseleave', () => { tip.hidden = true; cruz.setAttribute('visibility', 'hidden'); cruz.setAttribute('x1', -10); cruz.setAttribute('x2', -10); });
  }
  function graficoBarras(cont, datos, { formato = pesos, color = '#165f96', alto = 180 }) {
    const W = Math.max(280, cont.clientWidth || 500), H = alto, ml = 44, mr = 8, mt = 10, mb = 24;
    if (!datos.length) { cont.innerHTML = '<div class="tb-vacio">Sin ventas todavía</div>'; return; }
    const vmax = Math.max(1, ...datos.map((d) => d.v)); const ex = Math.pow(10, Math.floor(Math.log10(vmax))); const paso = [1, 2, 2.5, 5, 10].map((k) => k * ex).find((p) => vmax / p <= 4); const ymax = Math.ceil(vmax / paso) * paso;
    const bw = (W - ml - mr) / datos.length, Y = (v) => mt + (1 - v / ymax) * (H - mt - mb);
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" class="tb-svg">`;
    for (let v = 0; v <= ymax; v += paso) svg += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" class="tb-grid"/><text x="${ml - 6}" y="${Y(v) + 4}" class="tb-ax" text-anchor="end">${pesosK(v).replace('$ ', '')}</text>`;
    datos.forEach((d, i) => {
      const x = ml + i * bw + Math.min(6, bw * 0.15), w = Math.max(3, bw - 2 * Math.min(6, bw * 0.15)), y = Y(d.v), h = Math.max(0, Y(0) - y);
      svg += `<g class="tb-bar" data-i="${i}"><rect x="${ml + i * bw}" y="${mt}" width="${bw}" height="${H - mt - mb}" fill="transparent"/>${h ? `<path d="M${x},${Y(0)}V${y + Math.min(4, h)}Q${x},${y} ${x + Math.min(4, w / 2)},${y}H${x + w - Math.min(4, w / 2)}Q${x + w},${y} ${x + w},${y + Math.min(4, h)}V${Y(0)}Z" fill="${d.actual ? color : color}" opacity="${d.actual ? 0.55 : 1}"/>` : ''}
        <text x="${ml + i * bw + bw / 2}" y="${H - 6}" class="tb-ax" text-anchor="middle">${esc(d.etq)}</text></g>`;
    });
    svg += '</svg><div class="tb-tip" hidden></div>';
    cont.innerHTML = svg;
    const tip = cont.querySelector('.tb-tip'), svgEl = cont.querySelector('svg');
    cont.querySelectorAll('.tb-bar').forEach((g) => {
      const d = datos[g.dataset.i];
      const show = () => { const r = svgEl.getBoundingClientRect(); tip.hidden = false; tip.innerHTML = `<b>${esc(d.etq)}</b><div>${formato(d.v)}</div>${d.extra ? `<div class="muted">${d.extra}</div>` : ''}`;
        tip.style.left = Math.min(r.width - 150, ((ml + g.dataset.i * bw) / W) * r.width) + 'px'; };
      g.addEventListener('mouseenter', show); g.addEventListener('touchstart', show, { passive: true }); g.addEventListener('mouseleave', () => { tip.hidden = true; });
    });
  }

  VIEWS.tablero = async (main) => {
    clearInterval(VIEWS.tablero._t);
    main.innerHTML = `<div class="tb-head"><div><h1>Tablero en vivo</h1><p class="sub" id="tb-sub">Cargando datos de Fudo…</p></div>
      <div class="tb-acc"><span class="tb-live" id="tb-live"><i></i>En vivo</span><button class="btn ghost sm" id="tb-ref">🔄 Actualizar</button><button class="btn sec sm" id="tb-tv">📺 Modo TV</button></div></div>
      <div class="tb-tabs" id="tb-tabs" hidden></div>
      <div id="tb-body"><div class="card empty">Leyendo mesas y ventas de Fudo…</div></div>`;
    let comp = null, compT = 0, ultimo = null, cuentas = [];
    let cuenta = (() => { try { return localStorage.getItem('vinilo_tb_cuenta') || ''; } catch (_) { return ''; } })();
    try { cuentas = await api('/api/tablero/cuentas'); } catch (_) { cuentas = []; }
    if (!cuentas.some((c) => c.id === cuenta)) cuenta = cuentas[0] ? cuentas[0].id : '';
    const pintarTabs = () => { const t = $('#tb-tabs'); t.hidden = cuentas.length < 2;
      t.innerHTML = cuentas.map((c) => `<button class="${c.id === cuenta ? 'on' : ''}" data-c="${esc(c.id)}">${esc(c.nombre)}</button>`).join('');
      t.querySelectorAll('button').forEach((b) => (b.onclick = () => { if (b.dataset.c === cuenta) return; cuenta = b.dataset.c; try { localStorage.setItem('vinilo_tb_cuenta', cuenta); } catch (_) { /* sin storage */ }
        comp = null; compT = 0; ultimo = null; pintarTabs(); $('#tb-body').innerHTML = '<div class="card empty">Leyendo mesas y ventas de Fudo…</div>'; cargar(); })); };
    pintarTabs();
    const qc = () => (cuenta ? 'cuenta=' + encodeURIComponent(cuenta) : '');
    const pintar = (d) => {
      const k = d.kpi, pct = k.mesas_total ? Math.round((k.mesas_ocupadas / k.mesas_total) * 100) : 0;
      const ventasHoy = k.ventas_cerradas + k.ventas_abiertas;
      const dif = comp && comp.ventas_a_esta_hora ? Math.round(((ventasHoy - comp.ventas_a_esta_hora) / comp.ventas_a_esta_hora) * 100) : null;
      $('#tb-sub').innerHTML = `${d.sucursal ? `<b>${esc(d.sucursal)}</b> · ` : ''}Jornada del ${new Date(d.jornada + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })} · datos de Fudo${d.desactualizado ? ' · <b style="color:var(--accent)">sin conexión con Fudo, últimos datos</b>' : ''}`;
      $('#tb-body').innerHTML = `
        <div class="tb-kpis">
          <div class="tb-kpi"><span>Mesas ocupadas</span><b>${k.mesas_ocupadas}<small> / ${k.mesas_total}</small></b><div class="tb-meter"><i style="width:${pct}%"></i></div><small>${pct}% del salón</small></div>
          <div class="tb-kpi"><span>Comensales ahora</span><b>${d.personas_informadas ? k.comensales : '—'}</b><small>${k.pico_comensales ? `pico ${k.pico_comensales} a las ${horaAR(k.pico_hora)}` : d.personas_informadas ? 'sin pico todavía' : 'Fudo no informa personas'}</small></div>
          <div class="tb-kpi"><span>Ventas de la jornada</span><b>${pesosK(ventasHoy)}</b><small>${pesos(k.ventas_cerradas)} cobrado · ${pesos(k.ventas_abiertas)} en mesas</small>
            ${dif !== null ? `<em class="${dif >= 0 ? 'up' : 'down'}">${dif >= 0 ? '▲' : '▼'} ${Math.abs(dif)}% vs. ${diaSem(comp.fecha).toLowerCase()} pasado a esta hora</em>` : ''}</div>
          <div class="tb-kpi"><span>Ticket promedio</span><b>${pesosK(k.ticket_promedio)}</b><small>${k.tickets_cerrados} cerrados · ${k.tickets_abiertos} abiertos</small></div>
          <div class="tb-kpi"><span>Gasto por comensal</span><b>${k.por_comensal ? pesosK(k.por_comensal) : '—'}</b><small>${k.comensales_jornada} comensales en la jornada</small></div>
          <div class="tb-kpi"><span>Permanencia promedio</span><b>${durTxt(k.permanencia_min)}</b><small>mesas ya cerradas</small></div>
        </div>
        <div class="tb-fila2">
          <div class="card tb-card"><div class="tb-ct"><h3>Comensales en el salón</h3><div class="tb-ley"><span><i style="background:#165f96"></i>Hoy</span>${comp ? `<span><i class="pt"></i>${esc(diaSem(comp.fecha))} pasado</span>` : ''}</div></div><div id="tb-g1" class="tb-graf"></div></div>
          <div class="card tb-card"><div class="tb-ct"><h3>Mesas ocupadas</h3><div class="tb-ley"><span><i style="background:#165f96"></i>Hoy</span>${comp ? `<span><i class="pt"></i>${esc(diaSem(comp.fecha))} pasado</span>` : ''}</div></div><div id="tb-g2" class="tb-graf"></div></div>
        </div>
        <div class="tb-fila3">
          <div class="card tb-card"><div class="tb-ct"><h3>Ventas por hora</h3><small class="muted">según la hora en que se abrió la mesa</small></div><div id="tb-g3" class="tb-graf"></div></div>
          <div class="card tb-card"><h3>Lo más vendido hoy</h3>${d.top.length ? `<div class="tb-top">${d.top.map((t) => `<div><span>${esc(t.producto)}</span><b>${t.cantidad.toLocaleString('es-AR')}</b><i style="width:${Math.round((t.cantidad / d.top[0].cantidad) * 100)}%"></i></div>`).join('')}</div>` : '<div class="tb-vacio">Sin ítems todavía</div>'}</div>
          <div class="card tb-card"><h3>Cómo se vende</h3>${d.mix.length ? `<div class="tb-mix">${d.mix.map((m) => { const p = ventasHoy ? Math.round((m.total / ventasHoy) * 100) : 0; return `<div><span>${esc(m.tipo)}</span><b>${p}%</b><div class="tb-meter"><i style="width:${p}%"></i></div><small>${pesos(m.total)} · ${m.tickets} tickets</small></div>`; }).join('')}</div>` : '<div class="tb-vacio">Sin ventas todavía</div>'}</div>
        </div>
        ${(() => { const salaN = new Map(d.salas.map((x) => [x.id, x.nombre])); const ls = d.mapa.filter((m) => m.ocupada && m.minutos >= 90).sort((x, y) => y.minutos - x.minutos);
          return `<div class="card tb-card"><div class="tb-ct"><h3>Mesas con más de 1 h 30</h3><small class="muted">${ls.length ? `${ls.length} de ${k.mesas_ocupadas} ocupadas` : ''}</small></div>
          ${ls.length ? `<div class="tb-largas">${ls.map((m) => `<div class="${m.minutos >= 150 ? 'muy' : ''}"><b>Mesa ${esc(m.numero)}</b><span>${esc(salaN.get(m.sala_id) || '')}</span><span>${m.personas ? `👥 ${m.personas}` : ''}</span><span class="t">⏱ ${durTxt(m.minutos)}</span><span class="m">${pesos(m.total)}</span></div>`).join('')}</div>`
            : '<div class="tb-vacio">Ninguna mesa lleva más de 1 h 30 abierta</div>'}</div>`; })()}`;
      const pts = (arr, k) => arr.map((p) => ({ x: new Date(p.t).getTime(), y: p[k] }));
      const ahoraMs = Date.now();
      const compPts = (k) => (comp ? pts(comp.serie, k).filter((p) => p.x >= new Date(d.serie[0] ? d.serie[0].t : d.desde).getTime() && p.x <= Math.max(ahoraMs + 2 * 3600e3, ahoraMs)) : []);
      graficoLinea($('#tb-g1'), { series: [{ nombre: 'Hoy', color: '#165f96', puntos: pts(d.serie, 'comensales'), area: true }, ...(comp ? [{ nombre: `${diaSem(comp.fecha)} pasado`, color: '#7b8794', punteada: true, puntos: compPts('comensales') }] : [])], formato: (v) => `${v} comensales` });
      graficoLinea($('#tb-g2'), { series: [{ nombre: 'Hoy', color: '#165f96', puntos: pts(d.serie, 'mesas'), area: true }, ...(comp ? [{ nombre: `${diaSem(comp.fecha)} pasado`, color: '#7b8794', punteada: true, puntos: compPts('mesas') }] : [])], formato: (v) => `${v} mesas` });
      const hActual = new Date().getHours();
      graficoBarras($('#tb-g3'), d.por_hora.map((h) => ({ etq: `${String(h.hora).padStart(2, '0')}h`, v: h.ventas, actual: h.hora === hActual, extra: `${h.tickets} tickets${h.comensales ? ` · ${h.comensales} comensales` : ''}${h.hora === hActual ? ' · hora en curso' : ''}` })), {});
    };
    const cargar = async (forzar) => {
      try {
        if (!comp || Date.now() - compT > 10 * 60e3) { const pedida = cuenta; api('/api/tablero/comparacion?' + qc()).then((c) => { if (pedida !== cuenta) return; comp = c; compT = Date.now(); if (ultimo) pintar(ultimo); }).catch(() => {}); compT = Date.now(); }
        const pedida = cuenta; const d = await api('/api/tablero?' + qc() + (forzar ? '&t=' + Date.now() : ''));
        if (pedida !== cuenta) return; ultimo = d; d._recibido = Date.now(); pintar(d);
      } catch (err) { $('#tb-body').innerHTML = `<div class="card empty">⚠️ ${esc(err.message)}</div>`; $('#tb-sub').textContent = 'Sin datos'; }
    };
    $('#tb-ref').onclick = () => cargar(true);
    $('#tb-tv').onclick = () => { document.body.classList.toggle('tv'); $('#tb-tv').textContent = document.body.classList.contains('tv') ? '✕ Salir de modo TV' : '📺 Modo TV';
      try { if (document.body.classList.contains('tv')) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); else document.fullscreenElement && document.exitFullscreen(); } catch (_) { /* sin pantalla completa */ } };
    await cargar();
    VIEWS.tablero._t = setInterval(() => {
      if (!location.hash.startsWith('#/tablero')) { clearInterval(VIEWS.tablero._t); document.body.classList.remove('tv'); return; }
      if (!document.hidden) cargar();
    }, 60000);
    let rz; window.onresize = () => { clearTimeout(rz); rz = setTimeout(() => { if (ultimo && location.hash.startsWith('#/tablero')) pintar(ultimo); }, 250); };
  };

  // ---------- Juegos: Bolsa de tragos ----------
  function sparkBolsa(serie, sube, w = 120, h = 34) {
    if (!serie || serie.length < 2) return `<svg width="${w}" height="${h}"></svg>`;
    const mn = Math.min(...serie, 1), mx = Math.max(...serie, 1), rg = Math.max(0.02, mx - mn);
    const X = (i) => (i / (serie.length - 1)) * w, Y = (v) => h - 2 - ((v - mn) / rg) * (h - 4);
    const d = serie.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="bv-spark ${sube ? 'up' : 'down'}"><line x1="0" x2="${w}" y1="${Y(1)}" y2="${Y(1)}" class="bv-base"/><path d="${d}L${w},${h}L0,${h}Z" class="bv-area"/><path d="${d}" class="bv-line"/></svg>`;
  }
  const flecha = (v) => (v > 0.05 ? '▲' : v < -0.05 ? '▼' : '■');
  const clsVar = (v) => (v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'eq');
  const pctTxt = (v) => `${v > 0 ? '+' : ''}${v.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

  // Animaciones de ventas: una pizza volando o dos tragos brindando, con variantes al azar
  const azar = (a) => a[Math.floor(Math.random() * a.length)];
  const rnd = (a, b) => a + Math.random() * (b - a);
  function capaAnim() { let c = document.getElementById('bv-anim'); if (!c) { c = document.createElement('div'); c.id = 'bv-anim'; document.body.appendChild(c); } return c; }
  function etiquetaAnim(capa, txt, x, y, dur) {
    const e = document.createElement('div'); e.className = 'bv-an-etq'; e.textContent = txt; e.style.left = x + 'px'; e.style.top = y + 'px'; capa.appendChild(e);
    e.animate([{ opacity: 0, transform: 'translate(-50%, 10px) scale(.8)' }, { opacity: 1, transform: 'translate(-50%, 0) scale(1)', offset: 0.15 }, { opacity: 1, offset: 0.75 }, { opacity: 0, transform: 'translate(-50%, -20px)' }], { duration: dur, easing: 'ease-out' }).onfinish = () => e.remove();
  }
  function emoji(capa, ch, size) { const e = document.createElement('div'); e.className = 'bv-an'; e.textContent = ch; e.style.fontSize = size + 'px'; capa.appendChild(e); return e; }
  function animPizza(v) {
    const capa = capaAnim(), W = innerWidth, H = innerHeight, txt = `🍕 ${v.nombre}${v.cantidad > 1 ? ' ×' + v.cantidad : ''}`;
    const tipo = azar(['cruza', 'sube', 'lluvia', 'zoom', 'boomerang']);
    if (tipo === 'lluvia') {
      for (let i = 0; i < 5 + Math.min(4, v.cantidad); i++) { const e = emoji(capa, '🍕', rnd(50, 90)); const x = rnd(0.05, 0.9) * W;
        e.animate([{ transform: `translate(${x}px, -120px) rotate(0deg)` }, { transform: `translate(${x + rnd(-80, 80)}px, ${H + 60}px) rotate(${rnd(360, 900)}deg)` }], { duration: rnd(1800, 2800), delay: i * 140, easing: 'cubic-bezier(.4,0,.8,1)', fill: 'backwards' }).onfinish = () => e.remove(); }
      etiquetaAnim(capa, txt, W / 2, H * 0.4, 2600); return;
    }
    const e = emoji(capa, '🍕', tipo === 'zoom' ? 120 : rnd(90, 130)); let kf, dur = 2400, ex = W / 2, ey = H * 0.4;
    if (tipo === 'cruza') { const izq = Math.random() < 0.5, y0 = rnd(0.2, 0.7) * H; ey = y0 - 60; kf = [0, 0.5, 1].map((p, i) => ({ transform: `translate(${izq ? -150 + p * (W + 300) : W + 150 - p * (W + 300)}px, ${y0 - Math.sin(p * Math.PI) * rnd(80, 200)}px) rotate(${(izq ? 1 : -1) * p * 720}deg)` })); }
    else if (tipo === 'sube') { const x = rnd(0.15, 0.8) * W; ex = x + 50; ey = H * 0.25; kf = [{ transform: `translate(${x}px, ${H + 50}px) rotate(0deg) scale(.6)` }, { transform: `translate(${x + rnd(-60, 60)}px, ${H * 0.25}px) rotate(360deg) scale(1.1)`, offset: 0.5 }, { transform: `translate(${x + rnd(-120, 120)}px, ${H + 80}px) rotate(720deg) scale(.7)` }]; dur = 2600; }
    else if (tipo === 'boomerang') { const y0 = rnd(0.25, 0.6) * H; ey = y0 - 40; kf = [{ transform: `translate(-150px, ${y0}px) rotate(0deg)` }, { transform: `translate(${W * 0.7}px, ${y0 - 120}px) rotate(540deg)`, offset: 0.5 }, { transform: `translate(-150px, ${y0}px) rotate(1080deg)` }]; dur = 2800; }
    else { kf = [{ transform: `translate(${W / 2 - 60}px, ${H / 2 - 60}px) scale(0) rotate(-90deg)` }, { transform: `translate(${W / 2 - 60}px, ${H / 2 - 60}px) scale(2.2) rotate(20deg)`, offset: 0.35 }, { transform: `translate(${W / 2 - 60}px, ${H / 2 - 60}px) scale(2) rotate(0deg)`, offset: 0.65 }, { transform: `translate(${W + 100}px, ${-150}px) scale(.5) rotate(540deg)` }]; ey = H / 2 + 140; }
    e.animate(kf, { duration: dur, easing: 'ease-in-out' }).onfinish = () => e.remove();
    etiquetaAnim(capa, txt, ex, ey, dur);
  }
  function animBrindis(v) {
    const capa = capaAnim(), W = innerWidth, H = innerHeight;
    const vaso = azar(['🍸', '🍹', '🥃', '🍷', '🍺', '🍸']);
    const tipo = azar(['centro', 'lugar', 'lados', 'doble']);
    const brindar = (cx, cy, tam, dur, retraso = 0) => {
      const iz = emoji(capa, vaso, tam), de = emoji(capa, vaso, tam), d = tam * 0.62, desde = tipo === 'lados' ? W * 0.6 : tam * 1.3;
      const k = (lado) => [{ transform: `translate(${cx - tam / 2 + lado * desde}px, ${cy}px) rotate(${lado * 0}deg) scaleX(${lado})`, opacity: 0 },
        { transform: `translate(${cx - tam / 2 + lado * d}px, ${cy}px) rotate(${-lado * 25}deg) scaleX(${lado})`, opacity: 1, offset: 0.3 },
        { transform: `translate(${cx - tam / 2 + lado * d * 0.6}px, ${cy - 10}px) rotate(${-lado * 35}deg) scaleX(${lado})`, opacity: 1, offset: 0.4 },
        { transform: `translate(${cx - tam / 2 + lado * d}px, ${cy}px) rotate(${-lado * 15}deg) scaleX(${lado})`, opacity: 1, offset: 0.55 },
        { transform: `translate(${cx - tam / 2 + lado * d * 0.6}px, ${cy - 14}px) rotate(${-lado * 35}deg) scaleX(${lado})`, opacity: 1, offset: 0.65 },
        { transform: `translate(${cx - tam / 2 + lado * d}px, ${cy - 40}px) rotate(${-lado * 10}deg) scaleX(${lado})`, opacity: 0 }];
      iz.animate(k(-1), { duration: dur, delay: retraso, easing: 'ease-in-out', fill: 'backwards' }).onfinish = () => iz.remove();
      de.animate(k(1), { duration: dur, delay: retraso, easing: 'ease-in-out', fill: 'backwards' }).onfinish = () => de.remove();
      for (const off of [0.4, 0.65]) for (let i = 0; i < 7; i++) {
        const ch = emoji(capa, azar(['✨', '✨', '💫', '⭐', '🎉']), tam * rnd(0.2, 0.35)); const ang = rnd(0, Math.PI * 2), r = tam * rnd(0.7, 1.4);
        ch.animate([{ transform: `translate(${cx - tam * 0.12}px, ${cy - tam * 0.25}px) scale(.2)`, opacity: 1 }, { transform: `translate(${cx - tam * 0.12 + Math.cos(ang) * r}px, ${cy - tam * 0.25 + Math.sin(ang) * r}px) scale(1)`, opacity: 0 }],
          { duration: 700, delay: retraso + dur * off, easing: 'ease-out', fill: 'backwards' }).onfinish = () => ch.remove(); }
    };
    const txt = `🥂 ${v.nombre}${v.cantidad > 1 ? ' ×' + v.cantidad : ''}`;
    if (tipo === 'centro' || tipo === 'lados') { brindar(W / 2, H * 0.32, 130, 2600); etiquetaAnim(capa, txt, W / 2, H * 0.32 + 160, 2600); }
    else if (tipo === 'lugar') { const cx = rnd(0.2, 0.8) * W, cy = rnd(0.2, 0.6) * H; brindar(cx, cy, 90, 2300); etiquetaAnim(capa, txt, cx, cy + 115, 2300); }
    else { brindar(W * 0.3, H * 0.35, 90, 2400); brindar(W * 0.7, H * 0.45, 90, 2400, 350); etiquetaAnim(capa, txt, W / 2, H * 0.62, 2600); }
  }
  function animCrash(c) {
    const capa = capaAnim(); const e = document.createElement('div'); e.className = 'bv-crash-fx';
    e.innerHTML = `<b>💥 CRASH 💥</b><span>Todo −${c.caida}% por ${c.minutos} minutos</span>`; capa.appendChild(e);
    e.animate([{ opacity: 0, transform: 'scale(3)' }, { opacity: 1, transform: 'scale(1)', offset: 0.12 }, { transform: 'translate(-12px, 4px)', offset: 0.18 }, { transform: 'translate(12px, -4px)', offset: 0.24 }, { transform: 'translate(-8px, 2px)', offset: 0.3 }, { transform: 'translate(0, 0)', opacity: 1, offset: 0.8 }, { opacity: 0, transform: 'translateY(40px)' }], { duration: 4200, easing: 'ease-out' }).onfinish = () => e.remove();
    const bv = document.querySelector('.bv'); if (bv) bv.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-10px,6px)' }, { transform: 'translate(9px,-5px)' }, { transform: 'translate(-6px,3px)' }, { transform: 'translate(0,0)' }], { duration: 600, delay: 400 });
    for (let i = 0; i < 14; i++) { const f = emoji(capa, azar(['📉', '📉', '💸', '🔻']), rnd(40, 80)); const x = rnd(0, innerWidth);
      f.animate([{ transform: `translate(${x}px, -100px) rotate(0deg)` }, { transform: `translate(${x + rnd(-60, 60)}px, ${innerHeight + 80}px) rotate(${rnd(-180, 180)}deg)` }], { duration: rnd(1600, 2600), delay: rnd(200, 1600), easing: 'ease-in', fill: 'backwards' }).onfinish = () => f.remove(); }
  }

  VIEWS.bolsa = async (main) => {
    clearInterval(VIEWS.bolsa._t);
    document.body.classList.add('bolsa-on');
    main.innerHTML = `<div class="bv">
      <div class="bv-top"><div class="bv-marca"><img class="bv-logo-img" src="/vinilo-club-blanco.png" alt="Vinilo Bar Club"><div><h1 id="bv-tit">Bolsa de tragos</h1><p id="bv-sub">Abriendo el mercado…</p></div></div>
        <div class="bv-acc"><span class="bv-reloj" id="bv-reloj"></span>${puede('juegosCrash') ? '<button class="bv-btn bv-crash-btn" id="bv-crash">💥 Crash</button>' : ''}<button class="bv-btn" id="bv-demo">🎬 Demo</button>${S.user.rol === 'ADMIN' ? '<button class="bv-btn" id="bv-conf">⚙️ Productos</button>' : ''}<button class="bv-btn" id="bv-tv">📺 Modo TV</button></div></div>
      <div class="bv-demo-bar" id="bv-demobar" hidden>🎬 <b>MODO DEMO</b> · ventas simuladas sobre los productos y precios reales de Fudo · <a href="#" id="bv-demo-salir">volver a las ventas reales</a></div>
      <div class="bv-sel"><div class="bv-merc" id="bv-merc"></div><div class="bv-tabs" id="bv-tabs" hidden></div></div>
      <div class="bv-crash-bar" id="bv-crashbar" hidden></div>
      <div class="bv-cinta"><div class="bv-cinta-in" id="bv-cinta"></div></div>
      <div id="bv-body"><div class="bv-vacio">Leyendo las ventas de Fudo…</div></div></div>`;
    let cuentas = [], cuenta = (() => { try { return localStorage.getItem('vinilo_bv_cuenta') || ''; } catch (_) { return ''; } })(), previo = new Map();
    let mercado = (() => { try { return localStorage.getItem('vinilo_bv_mercado') || 'tragos'; } catch (_) { return 'tragos'; } })();
    let vistos = null, crashVisto = null, crashAct = null, cola = [];
    let demo = /[?&]demo=1/.test(location.hash);
    const qs = () => `?mercado=${encodeURIComponent(mercado)}${cuenta ? '&cuenta=' + encodeURIComponent(cuenta) : ''}${demo ? '&demo=1' : ''}`;
    const pintarMerc = (ms) => { $('#bv-merc').innerHTML = (ms || [{ id: 'tragos', nombre: 'Tragos' }, { id: 'pizzas', nombre: 'Pizzas' }]).map((m) => `<button class="${m.id === mercado ? 'on' : ''}" data-m="${m.id}">${m.id === 'pizzas' ? '🍕' : '🍸'} ${esc(m.nombre)}</button>`).join('');
      $$('#bv-merc button').forEach((b) => (b.onclick = () => { if (b.dataset.m === mercado) return; mercado = b.dataset.m; try { localStorage.setItem('vinilo_bv_mercado', mercado); } catch (_) { /* sin storage */ } previo = new Map(); pintarMerc(ms); $('#bv-body').innerHTML = '<div class="bv-vacio">Abriendo el mercado…</div>'; cargar(); })); };
    pintarMerc();
    try { cuentas = await api('/api/bolsa/cuentas'); } catch (_) { cuentas = []; }
    if (!cuentas.some((c) => c.id === cuenta)) cuenta = cuentas[0] ? cuentas[0].id : '';
    const tabs = () => { const t = $('#bv-tabs'); t.hidden = cuentas.length < 2; t.innerHTML = cuentas.map((c) => `<button class="${c.id === cuenta ? 'on' : ''}" data-c="${esc(c.id)}">${esc(c.nombre)}</button>`).join('');
      t.querySelectorAll('button').forEach((b) => (b.onclick = () => { cuenta = b.dataset.c; try { localStorage.setItem('vinilo_bv_cuenta', cuenta); } catch (_) { /* sin storage */ } previo = new Map(); vistos = null; tabs(); cargar(); })); };
    tabs();
    const reloj = () => { const e = $('#bv-reloj'); if (e) e.textContent = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
      const cb = $('#bv-crashbar'); if (!cb) return;
      const resta = crashAct ? new Date(crashAct.hasta).getTime() - Date.now() : 0;
      if (resta > 0) { cb.hidden = false; const mm = Math.floor(resta / 60000), ss = Math.floor((resta % 60000) / 1000);
        cb.innerHTML = `<b>💥 CRASH EN CURSO</b><span>Todo −${crashAct.caida}%</span><span class="bv-cd">termina en ${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}</span>`; }
      else cb.hidden = true;
      const bt = $('#bv-crash'); if (bt) bt.textContent = resta > 0 ? '⏹ Terminar crash' : '💥 Crash';
    };
    // Cola de animaciones: de a una, con pausa entre cada una
    const animar = () => { if (!cola.length || document.hidden) return; if (document.querySelector('#modal-root .modal-bg')) { setTimeout(animar, 1500); return; } const v = cola.shift(); (v.mercado === 'pizzas' ? animPizza : animBrindis)(v); if (cola.length) setTimeout(animar, rnd(1400, 2200)); };
    reloj();

    const pintar = (d) => {
      const ts = d.tragos.slice(); const pz = d.mercado === 'pizzas', unidad = pz ? 'pizzas' : 'tragos';
      if (d.mercados) pintarMerc(d.mercados);
      $('#bv-tit').textContent = `Bolsa de ${d.mercado_nombre.toLowerCase()}`;
      $('#bv-sub').innerHTML = `${esc(d.sucursal)} · ${d.abierto ? `mercado abierto desde las ${horaAR(d.apertura)} · ${d.unidades} ${unidad} operad${pz ? 'as' : 'os'}` : `mercado cerrado: abre con ${pz ? 'la primera pizza' : 'el primer trago'} de la noche`}${d.desactualizado ? ' · <b>sin conexión con Fudo</b>' : ''}`;
      $('#bv-demobar').hidden = !d.demo; $('#bv-demo').textContent = d.demo ? '📡 Ventas reales' : '🎬 Demo'; $('#bv-demo').classList.toggle('on', !!d.demo);
      crashAct = d.crash; if (d.crash && d.crash.desde !== crashVisto) { if (crashVisto !== null || Date.now() - new Date(d.crash.desde).getTime() < 60e3) animCrash(d.crash); crashVisto = d.crash.desde; } else if (!d.crash && crashVisto === null) crashVisto = '';
      reloj();
      const rec = d.ventas_recientes || [];
      if (vistos === null) vistos = new Set(rec.map((v) => v.id));
      else { const nuevas = rec.filter((v) => !vistos.has(v.id)); nuevas.forEach((v) => vistos.add(v.id)); if (nuevas.length) { const vacia = !cola.length; cola.push(...nuevas.slice(-8)); if (vacia) animar(); } }
      // Cinta
      const enCinta = (d.abierto ? ts.filter((t) => t.vendidos > 0).sort((a, b) => b.ultima_hora - a.ultima_hora || b.vendidos - a.vendidos) : ts.sort((a, b) => a.nombre.localeCompare(b.nombre))).slice(0, 30);
      const items = enCinta.map((t) => `<span class="bv-tk ${clsVar(t.var_dia)}"><b>${esc(t.nombre.toUpperCase())}</b> ${pesos(t.precio)} <i>${flecha(t.var_dia)} ${pctTxt(t.var_dia)}</i></span>`).join('');
      $('#bv-cinta').innerHTML = items + items;
      $('#bv-cinta').style.animationDuration = Math.max(25, enCinta.length * 4) + 's';
      if (!d.abierto) {
        $('#bv-body').innerHTML = `<div class="bv-cerrado"><div class="bv-campana">🔔</div><h2>El mercado todavía no abrió</h2><p>La rueda empieza con ${pz ? 'la primera pizza vendida' : 'el primer trago vendido'} en Fudo (o a las 18 h). Estos son los precios de apertura:</p>
          <div class="bv-grid">${ts.slice(0, 24).map((t) => `<div class="bv-tile eq"><div class="bv-tn">${esc(t.nombre)}</div><div class="bv-tp">${pesos(t.precio)}</div><div class="bv-tv">■ 0,0%</div></div>`).join('')}</div></div>`;
        return;
      }
      const op = ts.filter((t) => t.vendidos > 0).sort((a, b) => b.vendidos - a.vendidos);
      const quietos = ts.filter((t) => !t.vendidos).sort((a, b) => a.var_dia - b.var_dia);
      const subas = [...op].sort((a, b) => b.var_30 - a.var_30).filter((t) => t.var_30 > 0.05).slice(0, 5);
      const bajas = [...ts].sort((a, b) => a.var_30 - b.var_30).filter((t) => t.var_30 < -0.05).slice(0, 5);
      const ix = d.indice;
      const fila = (t, k) => `<div class="bv-mv"><span>${esc(t.nombre)}</span><b>${pesos(t.precio)}</b><i class="${clsVar(t[k])}">${flecha(t[k])} ${pctTxt(t[k])}</i></div>`;
      $('#bv-body').innerHTML = `
        <div class="bv-head">
          <div class="bv-idx"><span>ÍNDICE VINILO</span><b class="${clsVar(ix.var_dia)}">${ix.valor.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b>
            <i class="${clsVar(ix.var_dia)}">${flecha(ix.var_dia)} ${pctTxt(ix.var_dia)} hoy</i><i class="${clsVar(ix.var_30)}">${flecha(ix.var_30)} ${pctTxt(ix.var_30)} últ. 30 min</i></div>
          <div class="bv-idxg" id="bv-idxg"></div>
          <div class="bv-mov"><h3>🚀 Suben (30 min)</h3>${subas.map((t) => fila(t, 'var_30')).join('') || '<p class="bv-nada">Nada en alza</p>'}</div>
          <div class="bv-mov"><h3>📉 Bajan (30 min)</h3>${bajas.map((t) => fila(t, 'var_30')).join('') || '<p class="bv-nada">Nada en baja</p>'}</div>
        </div>
        <div class="bv-grid">${op.map((t) => { const p0 = previo.get(t.id); const fl = p0 == null || p0 === t.precio ? '' : p0 < t.precio ? 'fl-up' : 'fl-down';
          return `<div class="bv-tile ${clsVar(t.var_dia)} ${fl}" title="Precio de carta ${pesos(t.base)} · máx ${pesos(t.maximo)} · mín ${pesos(t.minimo)}">
            <div class="bv-tn">${esc(t.nombre)}</div><div class="bv-tp">${pesos(t.precio)}</div>
            <div class="bv-tv">${flecha(t.var_dia)} ${pctTxt(t.var_dia)}</div>${sparkBolsa(t.serie, t.var_dia >= 0)}
            <div class="bv-tf"><span>Vol. ${t.vendidos}</span><span>máx ${pesosK(t.maximo)}</span><span>mín ${pesosK(t.minimo)}</span></div></div>`; }).join('')}</div>
        ${quietos.length ? `<div class="bv-quietos"><h3>Sin operar hoy <small>${quietos.length} ${unidad}</small></h3><div>${quietos.map((t) => `<span class="${clsVar(t.var_dia)}">${esc(t.nombre)} <b>${pesos(t.precio)}</b> <i>${flecha(t.var_dia)} ${pctTxt(t.var_dia)}</i></span>`).join('')}</div></div>` : ''}
        <p class="bv-nota">Juego de pantalla: cada ${pz ? 'pizza' : 'trago'} sube cuando se pide y baja cuando no sale, y siempre tiende a volver a su precio de carta. Los precios de Fudo no cambian.</p>`;
      const g = $('#bv-idxg');
      if (g) { const pts = ix.serie.map((p) => ({ x: new Date(p.t).getTime(), y: p.v })); const mn = Math.min(...pts.map((p) => p.y), 1000), mx = Math.max(...pts.map((p) => p.y), 1000);
        graficoLinea(g, { series: [{ nombre: 'Índice', color: ix.var_dia >= 0 ? '#22c55e' : '#ef4444', puntos: pts, area: true }], formato: (v) => v.toLocaleString('es-AR', { maximumFractionDigits: 1 }), alto: 150, yMin: Math.floor((mn - 10) / 10) * 10, yMax: Math.ceil((mx + 10) / 10) * 10 }); }
      previo = new Map(ts.map((t) => [t.id, t.precio]));
    };
    const cargar = async () => {
      const pedida = cuenta;
      const pedidoM = mercado;
      try { const d = await api('/api/bolsa' + qs()); if (pedida === cuenta && pedidoM === mercado) pintar(d); }
      catch (err) { $('#bv-body').innerHTML = `<div class="bv-vacio">⚠️ ${esc(err.message)}</div>`; }
    };
    $('#bv-tv').onclick = () => { document.body.classList.toggle('tv'); $('#bv-tv').textContent = document.body.classList.contains('tv') ? '✕ Salir' : '📺 Modo TV';
      try { if (document.body.classList.contains('tv')) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); else document.fullscreenElement && document.exitFullscreen(); } catch (_) { /* sin pantalla completa */ } };
    if ($('#bv-conf')) $('#bv-conf').onclick = async () => {
      const lista = await api('/api/bolsa/config' + qs()); const nm = mercado === 'pizzas' ? 'Pizzas' : 'Tragos';
      const m = modal(`<h2>${nm} de la bolsa</h2><p class="stock-hint">Son los productos de Fudo de la categoría <b>${nm}</b>. Destildá los que no querés mostrar en la pantalla${mercado === 'pizzas' ? ' (por ejemplo, porciones)' : ' (por ejemplo, "fuera de carta" o medidas)'}.</p>
        <input id="bc-q" placeholder="Buscar…" style="margin-bottom:8px"><div class="chk-grupo chk-lista" id="bc-l" style="max-height:50vh">${lista.map((p) => `<label class="check" data-n="${esc(p.nombre.toLowerCase())}"><input type="checkbox" value="${esc(p.id)}" ${p.oculto ? '' : 'checked'}> ${esc(p.nombre)} <span class="muted">· ${pesos(p.base)}${p.activo ? '' : ' · inactivo en Fudo'}</span></label>`).join('')}</div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="bc-ok">Guardar</button></div>`);
      $('#bc-q', m).oninput = (e) => { const q = e.target.value.toLowerCase(); m.querySelectorAll('#bc-l label').forEach((l) => (l.style.display = l.dataset.n.includes(q) ? '' : 'none')); };
      $('#bc-ok', m).onclick = async () => { const ocultos = [...m.querySelectorAll('#bc-l input')].filter((i) => !i.checked).map((i) => i.value);
        try { await api('/api/bolsa/config' + qs(), { method: 'PUT', body: { ocultos } }); closeModal(); toast('Listo'); cargar(); } catch (err) { toast(err.message, true); } };
    };
    const cambiarDemo = (e) => { if (e) e.preventDefault(); demo = !demo; history.replaceState(null, '', '#/bolsa' + (demo ? '?demo=1' : '')); previo = new Map(); vistos = null; crashVisto = null; cola = []; $('#bv-body').innerHTML = '<div class="bv-vacio">Abriendo el mercado…</div>'; cargar(); };
    $('#bv-demo').onclick = () => cambiarDemo(); $('#bv-demo-salir').onclick = cambiarDemo;
    if ($('#bv-crash')) $('#bv-crash').onclick = async () => {
      if (crashAct && new Date(crashAct.hasta) > new Date()) { try { await api('/api/bolsa/crash' + qs(), { method: 'DELETE' }); crashAct = null; toast('Crash terminado: los precios se recuperan en 10 minutos'); cargar(); } catch (err) { toast(err.message, true); } return; }
      const m = modal(`<h2>💥 Lanzar un CRASH</h2><p>Todos los precios de la bolsa de esta sucursal (tragos y pizzas) se desploman durante unos minutos. Al terminar se recuperan de a poco en 10 minutos. Los precios de Fudo no cambian.</p>
        <div class="f"><label>Cuánto bajan</label><div class="bv-opc" id="cr-caida">${[20, 30, 40, 50].map((v) => `<button type="button" data-v="${v}" class="${v === 30 ? 'on' : ''}">−${v}%</button>`).join('')}</div></div>
        <div class="f mt"><label>Durante</label><div class="bv-opc" id="cr-min">${[5, 10, 15, 20, 30].map((v) => `<button type="button" data-v="${v}" class="${v === 10 ? 'on' : ''}">${v} min</button>`).join('')}</div></div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="cr-ok">💥 ¡Crash!</button></div>`);
      m.querySelectorAll('.bv-opc').forEach((g) => g.querySelectorAll('button').forEach((b) => (b.onclick = () => { g.querySelectorAll('button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); })));
      $('#cr-ok', m).onclick = async () => { const caida = Number(m.querySelector('#cr-caida .on').dataset.v), minutos = Number(m.querySelector('#cr-min .on').dataset.v);
        try { await api('/api/bolsa/crash' + qs(), { method: 'POST', body: { caida, minutos } }); closeModal(); cargar(); } catch (err) { toast(err.message, true); } };
    };
    await cargar();
    let n = 0;
    VIEWS.bolsa._t = setInterval(() => {
      if (!location.hash.startsWith('#/bolsa')) { clearInterval(VIEWS.bolsa._t); document.body.classList.remove('tv', 'bolsa-on'); cola = []; const c = document.getElementById('bv-anim'); if (c) c.remove(); return; }
      reloj(); if (++n % (demo ? 8 : 20) === 0 && !document.hidden) cargar();
    }, 1000);
  };

  // ---------- Juegos: Pizzaiolo de la Noche (QR) ----------
  // ---------- Pantalla de entrada de los juegos: minimalista, con los logos de los dos locales y un emblema por juego ----------
  const JUEGOS_EMB = {
    pizzaiolo: { nombre: 'Pizzaiolo de la Noche', color: '#c8281e', etiqueta: '#c8281e',
      icono: '<circle cx="105" cy="108" r="14"/><circle cx="120" cy="99" r="17"/><circle cx="135" cy="108" r="14"/><rect x="100" y="108" width="40" height="24" rx="3"/><rect x="100" y="126" width="40" height="6" fill="#e2d6c4"/>' },
    guerra: { nombre: 'Guerra de Hornos', color: '#d8501f', etiqueta: 'url(#emb-mitad)',
      icono: '<g transform="rotate(40 120 120)"><rect x="117" y="104" width="6" height="40" rx="3"/><ellipse cx="120" cy="100" rx="13" ry="16"/></g><g transform="rotate(-40 120 120)"><rect x="117" y="104" width="6" height="40" rx="3"/><ellipse cx="120" cy="100" rx="13" ry="16"/></g>' },
    laberinto: { nombre: 'Laberinto del Pizzaiolo', color: '#f5c232', etiqueta: '#f5c232',
      icono: '<g fill="none" stroke="#141010" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M96 92h48v56H96V104"/><path d="M108 104h24v32h-24v-12"/><path d="M120 116v8"/></g><circle cx="120" cy="124" r="4" fill="#c8281e"/>' },
    karts: { nombre: 'Gran Premio Delivery', color: '#e23a2a', etiqueta: '#c8281e',
      icono: `<rect x="100" y="94" width="4" height="46" rx="2"/>${Array.from({ length: 12 }, (_, k) => { const c = k % 4, f = Math.floor(k / 4); return `<rect x="${104 + c * 9}" y="${96 + f * 8}" width="9" height="8" fill="${(c + f) % 2 ? '#141010' : '#fdf6ec'}"/>`; }).join('')}` },
    pong: { nombre: 'Pong Pizza', color: '#2f8f3c', etiqueta: '#2f8f3c',
      icono: '<rect x="95" y="98" width="7" height="28" rx="3"/><rect x="138" y="114" width="7" height="28" rx="3"/><circle cx="121" cy="117" r="9" fill="#f5c232" stroke="#c8281e" stroke-width="3"/>' },
  };
  function emblemaJuego(k) {
    const j = JUEGOS_EMB[k] || JUEGOS_EMB.pizzaiolo;
    return `<svg class="escm-emb" viewBox="0 0 240 240" role="img" aria-label="${esc(j.nombre)}">
      <defs><linearGradient id="emb-mitad" x1="0" y1="0" x2="1" y2="0"><stop offset=".5" stop-color="#c8281e"/><stop offset=".5" stop-color="#2f8f3c"/></linearGradient>
        <path id="emb-aro-${k}" d="M120 120m-90 0a90 90 0 1 1 180 0a90 90 0 1 1-180 0"/></defs>
      <circle cx="120" cy="120" r="118" fill="#0b0909"/>
      ${[64, 70, 76, 82, 100, 106, 112].map((r) => `<circle cx="120" cy="120" r="${r}" fill="none" stroke="#fff" stroke-opacity=".07"/>`).join('')}
      <g class="escm-brillo"><path d="M120 120L120 2A118 118 0 0 1 184 21Z" fill="#fff" opacity=".07"/><path d="M120 120L120 238A118 118 0 0 1 56 219Z" fill="#fff" opacity=".05"/></g>
      <text font-family="Lilita One, Nunito, sans-serif" font-size="14" letter-spacing="3" fill="#f5c232"><textPath href="#emb-aro-${k}" startOffset="0" textLength="556" lengthAdjust="spacing">${esc(j.nombre.toUpperCase())} · VINILO BAR · EL GALPÓN ·</textPath></text>
      <circle cx="120" cy="120" r="56" fill="${j.etiqueta}"/>
      <g fill="#fdf6ec">${j.icono}</g>
    </svg>`;
  }
  function escenaPrevia({ juego = 'pizzaiolo', texto, qr = '', extra = '' }) {
    const j = JUEGOS_EMB[juego] || JUEGOS_EMB.pizzaiolo;
    return `<div class="esc esc-min" style="--ac:${j.color}">
      <div class="escm-marcas"><span><img src="/gato.png" alt="Vinilo Bar"></span><span><img src="/logo.png" alt="El Galpón"></span><em>Vinilo Bar · El Galpón</em></div>
      <div class="escm-centro">${emblemaJuego(juego)}<div class="escm-tit"><small>Juego de la casa</small><h2>${esc(j.nombre)}</h2><p>${esc(texto)}</p></div></div>
      <div class="escm-qr">${qr ? `<div class="esc-qr">${qr}</div>` : ''}<b>Escaneá y anotate</b><small>Tu celular es el control</small>${extra}</div>
    </div>`;
  }
  // Conteo de 10 a 0 a pantalla completa (sincronizado con la hora en que arranca)
  function conteoDiez(arranca, { titulo = '¡Arranca el juego!', alTerminar } = {}) {
    document.querySelectorAll('.cd10').forEach((x) => x.remove());
    const el = document.createElement('div'); el.className = 'cd10';
    el.innerHTML = `<svg class="cd10-aro" viewBox="0 0 200 200"><circle cx="100" cy="100" r="88" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="10"/><circle id="cd10-p" cx="100" cy="100" r="88" fill="none" stroke="#ffcf3f" stroke-width="10" stroke-linecap="round" transform="rotate(-90 100 100)" stroke-dasharray="553" stroke-dashoffset="0"/></svg>
      <div class="cd10-c"><small>${esc(titulo)}</small><b id="cd10-n">10</b><span>🍕 Preparen los celulares</span></div>`;
    document.body.appendChild(el);
    let ultimo = null, fin = false;
    const paso = () => {
      if (fin || !el.isConnected) return;
      const resta = arranca - Date.now(), n = Math.max(0, Math.ceil(resta / 1000));
      $('#cd10-p', el).setAttribute('stroke-dashoffset', String(553 * (1 - Math.max(0, resta) / 10000)));
      if (n !== ultimo) { ultimo = n; const b = $('#cd10-n', el); b.textContent = n > 0 ? n : '¡A jugar!'; b.classList.toggle('ya', n === 0); b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; }
      if (resta <= -1200) { fin = true; el.classList.add('saliendo'); setTimeout(() => el.remove(), 400); alTerminar && alTerminar(); return; }
      requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
    return () => { fin = true; el.remove(); };
  }

  // Festejo: podio del 3.º al 1.º con confeti, a pantalla completa
  function podioGanador(d) {
    const top = d.top.slice(0, 3); const orden = [top[1], top[0], top[2]]; // 2.º, 1.º, 3.º
    const alto = [62, 100, 44], med = ['🥈', '🥇', '🥉'], puesto = [2, 1, 3], cls = ['p2', 'p1', 'p3'];
    const cap = document.createElement('div'); cap.className = 'pod'; cap.setAttribute('role', 'dialog'); cap.setAttribute('aria-label', 'Ganador del Pizzaiolo');
    cap.innerHTML = `<canvas class="pod-conf"></canvas>
      <div class="pod-in"><div class="pod-tit"><img src="/gato.png" alt=""><div><small>${esc(d.sucursal.nombre)}</small><h2>¡Pizzaiolo de la noche!</h2></div></div>
        <div class="pod-esc">${orden.map((t, i) => (t ? `<div class="pod-col ${cls[i]}" style="--h:${alto[i]}%;--d:${[1.6, 3.4, 0.4][i]}s">
          <div class="pod-quien">${i === 1 ? '<div class="pod-corona">👑</div>' : ''}<b>${esc(t.nombre)}</b><span>${t.puntos} pts</span></div>
          <div class="pod-bloque"><span class="pod-med">${med[i]}</span><span class="pod-n">${puesto[i]}</span></div></div>` : '<div class="pod-col vacio"></div>')).join('')}</div>
        ${d.premio ? `<div class="pod-premio">🏆 ${esc(d.premio)}</div>` : ''}
        <button class="pod-x" id="pod-x">Cerrar</button></div>`;
    document.body.appendChild(cap);
    // Confeti
    const cv = cap.querySelector('canvas'), ctx = cv.getContext('2d'); let W = 0, H = 0, piezas = [], fin = false;
    const tam = () => { W = cv.width = innerWidth * devicePixelRatio; H = cv.height = innerHeight * devicePixelRatio; };
    tam(); addEventListener('resize', tam);
    const COL = ['#c8281e', '#ffcf3f', '#2f8f3c', '#fff', '#ff8a1f', '#165f96'];
    const lanzar = (n, x) => { for (let i = 0; i < n; i++) piezas.push({ x: x != null ? x : Math.random() * W, y: x != null ? H * 0.75 : -20 * devicePixelRatio, vx: (Math.random() - 0.5) * (x != null ? 14 : 3) * devicePixelRatio,
      vy: (x != null ? -(10 + Math.random() * 12) : 2 + Math.random() * 3) * devicePixelRatio, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3, w: (6 + Math.random() * 8) * devicePixelRatio, h: (4 + Math.random() * 6) * devicePixelRatio, c: COL[i % COL.length], pizza: Math.random() < 0.06 }); };
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const paso = () => {
      if (fin) return; ctx.clearRect(0, 0, W, H);
      piezas.forEach((p) => { p.vy += 0.25 * devicePixelRatio; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        if (p.pizza) { ctx.font = `${28 * devicePixelRatio}px serif`; ctx.fillText('🍕', -14 * devicePixelRatio, 10 * devicePixelRatio); } else { ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); }
        ctx.restore(); });
      piezas = piezas.filter((p) => p.y < H + 60);
      requestAnimationFrame(paso);
    };
    if (!reduce) {
      requestAnimationFrame(paso); lanzar(60);
      setTimeout(() => { lanzar(120, W * 0.3); lanzar(120, W * 0.7); }, 3600);
      const lluvia = setInterval(() => { if (fin) return clearInterval(lluvia); lanzar(14); }, 400);
      setTimeout(() => { lanzar(100, W * 0.5); }, 6000);
    }
    const cerrar = () => { fin = true; removeEventListener('resize', tam); removeEventListener('keydown', tecla); cap.classList.add('saliendo'); setTimeout(() => cap.remove(), 400); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    addEventListener('keydown', tecla); cap.querySelector('#pod-x').onclick = cerrar;
  }

  VIEWS.pizzaiolo = async (main) => {
    clearInterval(VIEWS.pizzaiolo._t);
    const sucs = (await api('/api/sucursales').catch(() => [])).filter((s) => s.activo);
    if (!sucs.length) { main.innerHTML = '<h1>Pizzaiolo de la Noche</h1><div class="card empty">Primero cargá las sucursales en Parametrización → Sucursales.</div>'; return; }
    let suc = Number((() => { try { return localStorage.getItem('vinilo_pz_suc'); } catch (_) { return ''; } })()) || 0;
    if (!sucs.some((s) => s.id === suc)) suc = sucs[0].id;
    let previos = null;
    main.innerHTML = `<div class="pz">
      <div class="pz-top"><div class="pz-marca"><img src="/gato.png" alt=""><div><h1>Pizzaiolo de la Noche</h1><p id="pz-sub">Juego por QR para los comensales</p></div></div>
        <div class="pz-acc">${puede('juegosControl') ? '<button class="bv-btn pz-ini" id="pz-ini" hidden>▶ Iniciar juego</button><button class="bv-btn" id="pz-fin" hidden>⏹ Terminar juego</button><button class="bv-btn pz-gana" id="pz-ganador">🏆 Mostrar ganador</button><button class="bv-btn" id="pz-reset">🔄 Reiniciar</button>' : ''}${S.user.rol === 'ADMIN' ? '<button class="bv-btn" id="pz-conf">⚙️ Configurar</button>' : ''}<button class="bv-btn" id="pz-qrs">🖨️ Imprimir QR</button><button class="bv-btn" id="pz-tv">📺 Modo TV</button></div></div>
      <div class="bv-tabs" id="pz-tabs" ${sucs.length < 2 ? 'hidden' : ''}>${sucs.map((s) => `<button data-s="${s.id}" class="${s.id === suc ? 'on' : ''}">${esc(s.nombre)}</button>`).join('')}</div>
      <div id="pz-body"><div class="bv-vacio">Cargando…</div></div></div>`;
    let conteoVisto = null;
    const pintar = (d) => {
      d.partidas = Number(d.partidas) || 0; d.jugando = Number(d.jugando) || 0; d.mesas = Number(d.mesas) || 0;
      const offset = (d.ahora || Date.now()) - Date.now(), cerrado = d.estado !== 'ABIERTO';
      $('#pz-sub').textContent = `${d.sucursal.nombre} · jornada del ${fmtDia(d.fecha)}${d.activo ? '' : ' · ⏸ juego pausado'}${cerrado ? ' · esperando que lo inicies' : ''}`;
      if ($('#pz-ini')) { $('#pz-ini').hidden = !cerrado; $('#pz-fin').hidden = cerrado; }
      if (cerrado) {
        $('#pz-body').innerHTML = `<div class="pz-esc">${escenaPrevia({ juego: 'pizzaiolo', texto: 'Poné tu nombre en el celular. El juego arranca cuando el Sr. Pizzaiolo dé la orden.', qr: d.qr,
          extra: d.premio ? `<div class="pz-premio" style="margin-top:10px">🏆 ${esc(d.premio)}</div>` : '' })}</div>`;
        return;
      }
      if (d.inicia_en && d.inicia_en !== conteoVisto && new Date(d.inicia_en).getTime() - offset > Date.now() - 1000) { conteoVisto = d.inicia_en; conteoDiez(new Date(d.inicia_en).getTime() - offset, { titulo: '¡Arranca el Pizzaiolo!' }); }
      const ids = new Set(d.top.map((t) => t.id)); const nuevos = previos ? d.top.filter((t) => !previos.has(t.id)).map((t) => t.id) : []; previos = ids;
      $('#pz-body').innerHTML = `<div class="pz-grid">
        <div><h2 class="pz-h">Ranking de la noche</h2>
          ${d.top.length ? `<div class="pz-rk">${d.top.slice(0, 10).map((t, i) => `<div class="${nuevos.includes(t.id) ? 'nuevo' : ''}"><span class="n">${i + 1}</span><span class="q">${esc(t.nombre)}</span><span class="p">${t.puntos}</span>${S.user.rol === 'ADMIN' ? `<button class="pz-x" data-del="${t.id}" title="Borrar esta partida">✕</button>` : ''}</div>`).join('')}</div>`
            : '<div class="pz-vacio">Todavía nadie jugó esta noche.<br>¡Escaneá el QR y estrená el ranking!</div>'}</div>
        <div class="pz-lado"><div class="pz-qr">${d.qr}</div><div class="pz-esc">Escaneá y jugá</div>
          <div class="pz-vivo"><span><b>${d.jugando}</b> jugando ahora</span><span><b>${d.partidas}</b> ${d.partidas === 1 ? 'partida' : 'partidas'} esta noche</span>${d.ultimo ? `<span>Último: <b>${esc(d.ultimo.nombre)}</b> · ${d.ultimo.puntos} pts</span>` : ''}</div>
          ${d.premio ? `<div class="pz-premio">🏆 ${esc(d.premio)}</div>` : ''}<a class="pz-link" href="${esc(d.link)}" target="_blank" rel="noopener">Abrir el juego ↗</a></div></div>`;
      $$('#pz-body [data-del]').forEach((b) => (b.onclick = () => { const t = d.top.find((x) => x.id == b.dataset.del);
        const m = modal(`<h2>Borrar partida</h2><p>¿Sacar a <b>${esc(t.nombre)}</b> (${t.puntos} pts) del ranking? Sirve para nombres inapropiados.</p><div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="pz-del-ok">Borrar</button></div>`);
        $('#pz-del-ok', m).onclick = async () => { try { await api('/api/juego/partidas/' + t.id, { method: 'DELETE' }); closeModal(); cargar(); } catch (err) { toast(err.message, true); } }; }));
    };
    let ultimoDato = null;
    const cargar = async () => { try { ultimoDato = await api(`/api/juego/tablero?s=${suc}`); pintar(ultimoDato); } catch (err) { $('#pz-body').innerHTML = `<div class="bv-vacio">⚠️ ${esc(err.message)}</div>`; } };
    $$('#pz-tabs button').forEach((b) => (b.onclick = () => { suc = Number(b.dataset.s); try { localStorage.setItem('vinilo_pz_suc', suc); } catch (_) { /* sin storage */ } previos = null; $$('#pz-tabs button').forEach((x) => x.classList.toggle('on', x === b)); cargar(); }));
    $('#pz-tv').onclick = () => { document.body.classList.toggle('tv'); $('#pz-tv').textContent = document.body.classList.contains('tv') ? '✕ Salir' : '📺 Modo TV';
      try { if (document.body.classList.contains('tv')) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); else document.fullscreenElement && document.exitFullscreen(); } catch (_) { /* sin pantalla completa */ } };
    $('#pz-qrs').onclick = async () => {
      let d; try { d = await api(`/api/juego/tablero?s=${suc}`); } catch (err) { toast(err.message, true); return; }
      const w = window.open('', '_blank'); if (!w) { toast('Permití las ventanas emergentes para imprimir', true); return; }
      w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>QR Pizzaiolo · ${esc(d.sucursal.nombre)}</title><link href="https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@700;800&display=swap" rel="stylesheet">
        <style>@page{size:A4;margin:12mm}body{margin:0;font-family:Nunito,sans-serif;text-align:center;color:#20130f}.c{border:3px solid #c8281e;border-radius:10mm;padding:12mm 10mm}
        h1{font-family:'Lilita One';color:#c8281e;font-size:38pt;margin:4mm 0 0}p{font-size:16pt;font-weight:800;margin:3mm 0 8mm}.q{width:120mm;height:120mm;margin:0 auto}.q svg{width:100%;height:100%}
        img{width:30mm;height:30mm;border-radius:50%}.s{font-size:13pt;color:#7a6760;margin-top:6mm}${d.premio ? '.pr{background:#2f8f3c;color:#fff;border-radius:6mm;padding:4mm;font-size:15pt;font-weight:800;margin-top:6mm}' : ''}</style></head>
        <body><div class="c"><img src="${location.origin}/gato.png"><h1>Pizzaiolo de la Noche</h1><p>Escaneá con tu celular, poné tu nombre y entrá al ranking</p><div class="q">${d.qr}</div>
        ${d.premio ? `<div class="pr">🏆 ${esc(d.premio)}</div>` : ''}<div class="s">${esc(d.sucursal.nombre)}</div></div><script>setTimeout(()=>print(),800)<\/script></body></html>`);
      w.document.close();
    };
    if ($('#pz-ini')) $('#pz-ini').onclick = async () => {
      try { const r = await api('/api/juego/abrir', { method: 'POST', body: { s: suc } }); conteoVisto = r.inicia_en; conteoDiez(new Date(r.inicia_en).getTime() - (r.ahora - Date.now()), { titulo: '¡Arranca el Pizzaiolo!' }); cargar(); } catch (err) { toast(err.message, true); }
    };
    if ($('#pz-fin')) $('#pz-fin').onclick = () => {
      const m = modal(`<h2>⏹ Terminar juego</h2><p>La pantalla vuelve a la espera y nadie más puede empezar una partida hasta que lo inicies de nuevo. El ranking se mantiene (para limpiarlo usá 🔄 Reiniciar).</p>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="pz-fin-ok">Terminar</button></div>`);
      $('#pz-fin-ok', m).onclick = async () => { try { await api('/api/juego/cerrar', { method: 'POST', body: { s: suc } }); closeModal(); cargar(); } catch (err) { toast(err.message, true); } };
    };
    if ($('#pz-reset')) $('#pz-reset').onclick = () => {
      const nom = sucs.find((s) => s.id === suc).nombre;
      const m = modal(`<h2>🔄 Reiniciar el juego</h2><p>El ranking de <b>${esc(nom)}</b> vuelve a cero para arrancar una ronda nueva. Las partidas anteriores quedan archivadas (no se borran). Quien esté jugando ahora entra al ranking nuevo.</p>
        <p class="stock-hint">Tip: antes de reiniciar, tocá <b>🏆 Mostrar ganador</b> para festejar al ganador de esta ronda.</p>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="pz-reset-ok">Reiniciar ranking</button></div>`);
      $('#pz-reset-ok', m).onclick = async () => { try { const r = await api('/api/juego/reiniciar', { method: 'POST', body: { s: suc } }); closeModal(); previos = null; toast(`Ranking reiniciado · ${r.archivadas} ${r.archivadas === 1 ? 'partida archivada' : 'partidas archivadas'}`); cargar(); } catch (err) { toast(err.message, true); } };
    };
    if ($('#pz-ganador')) $('#pz-ganador').onclick = async () => {
      try { ultimoDato = await api(`/api/juego/tablero?s=${suc}`); } catch (err) { toast(err.message, true); return; }
      if (!ultimoDato.top.length) { toast('Todavía nadie jugó en esta ronda', true); return; }
      podioGanador(ultimoDato);
    };
    if ($('#pz-conf')) $('#pz-conf').onclick = async () => {
      const c = await api('/api/juego/config');
      const fila = (q, i) => `<div class="pz-q" data-i="${i}"><input class="q-p" placeholder="Pregunta" value="${esc(q.p)}" maxlength="140"><input class="q-ok" placeholder="Respuesta correcta" value="${esc(q.ok)}" maxlength="60">
        ${[0, 1, 2].map((k) => `<input class="q-m" placeholder="Incorrecta ${k + 1}" value="${esc((q.mal || [])[k] || '')}" maxlength="60">`).join('')}<button type="button" class="btn ghost sm q-del">Quitar</button></div>`;
      const m = modal(`<h2>⚙️ Configurar el juego</h2>
        <label class="check"><input type="checkbox" id="pc-act" ${c.activo ? 'checked' : ''}> Juego activo (si lo pausás, el QR muestra "en pausa")</label>
        <div class="f mt"><label>Premio de la noche</label><input id="pc-pre" maxlength="120" value="${esc(c.premio || '')}" placeholder="Ej.: El mejor de la noche gana un trago de la casa"></div>
        <div class="f mt"><label>Preguntas de la trivia <span class="muted" style="font-weight:400">(en cada partida salen 4 al azar; mínimo 4)</span></label><div class="pz-q pz-qh"><span>Pregunta</span><span>✓ Correcta</span><span>✗ Incorrecta</span><span>✗ Incorrecta</span><span>✗ Incorrecta</span><span></span></div><div id="pc-qs">${c.preguntas.map(fila).join('')}</div>
          <button type="button" class="btn sec sm mt" id="pc-add">+ Agregar pregunta</button></div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="pc-ok">Guardar</button></div>`, { wide: true });
      const bind = () => m.querySelectorAll('.q-del').forEach((b) => (b.onclick = () => b.closest('.pz-q').remove()));
      bind(); $('#pc-add', m).onclick = () => { $('#pc-qs', m).insertAdjacentHTML('beforeend', fila({ p: '', ok: '', mal: [] }, Date.now())); bind(); };
      $('#pc-ok', m).onclick = async () => {
        const preguntas = [...m.querySelectorAll('.pz-q')].map((r) => ({ p: r.querySelector('.q-p').value, ok: r.querySelector('.q-ok').value, mal: [...r.querySelectorAll('.q-m')].map((x) => x.value) }));
        try { await api('/api/juego/config', { method: 'PUT', body: { activo: $('#pc-act', m).checked, premio: $('#pc-pre', m).value, preguntas } }); closeModal(); toast('Juego configurado'); cargar(); } catch (err) { toast(err.message, true); }
      };
    };
    await cargar();
    VIEWS.pizzaiolo._t = setInterval(() => { if (!location.hash.startsWith('#/pizzaiolo')) { clearInterval(VIEWS.pizzaiolo._t); document.body.classList.remove('tv'); return; } if (!document.hidden) cargar(); }, 10000);
  };

  // ---------- Juegos: Pong Pizza (cancha en la pantalla, control en el celular) ----------
  // ---------- Vinilo Coins (fidelidad) ----------
  const VC = '<span class="vc-coin">V</span>';
  const vcPesos = (n) => '$ ' + Math.round(n || 0).toLocaleString('es-AR');
  const VC_DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const tabsVc = (act) => `<div class="tabs"><a href="#/coins" class="${act === 'caja' ? 'on' : ''}">Caja</a><a href="#/coins?tab=clientes" class="${act === 'clientes' ? 'on' : ''}">Clientes</a>
    <a href="#/coins?tab=premios" class="${act === 'premios' ? 'on' : ''}">Premios</a>${puede('coinsConfig') ? `<a href="#/coins?tab=reglas" class="${act === 'reglas' ? 'on' : ''}">Reglas</a>` : ''}<a href="#/coins?tab=resumen" class="${act === 'resumen' ? 'on' : ''}">Resumen</a></div>`;
  VIEWS.coins = async (main) => {
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const t = q.get('tab');
    if (t === 'clientes') return vcClientes(main);
    if (t === 'premios') return vcPremios(main);
    if (t === 'reglas' && puede('coinsConfig')) return vcReglas(main);
    if (t === 'resumen') return vcResumen(main);
    return vcCaja(main, q.get('cli'));
  };

  // Lector de QR con la cámara (Chrome/Android); si no hay soporte se escribe el código
  async function vcEscanear() {
    if (!('BarcodeDetector' in window) || !navigator.mediaDevices) { toast('Este navegador no puede leer QR con la cámara: escribí el código o el celular del cliente', true); return null; }
    return new Promise(async (resolve) => {
      let stream, fin = false;
      const m = modal(`<h2>📷 Escaneá el QR del cliente</h2><video id="vc-vid" playsinline muted style="width:100%;border-radius:12px;background:#000"></video><p class="muted">Apuntá al QR que muestra el cliente en su celular.</p><div class="form-actions"><button class="btn sec" data-close>Cancelar</button></div>`);
      const cerrar = (v) => { if (fin) return; fin = true; try { stream && stream.getTracks().forEach((x) => x.stop()); } catch (_) { /* nada */ } closeModal(); resolve(v); };
      m.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) cerrar(null); });
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch (_) { toast('No se pudo abrir la cámara', true); return cerrar(null); }
      const v = $('#vc-vid', m); v.srcObject = stream; await v.play().catch(() => {});
      const det = new BarcodeDetector({ formats: ['qr_code'] });
      const paso = async () => { if (fin) return; try { const r = await det.detect(v); if (r[0]) return cerrar(r[0].rawValue); } catch (_) { /* sigue */ } setTimeout(paso, 250); };
      paso();
    });
  }

  async function vcCaja(main, cliId) {
    const sucs = await api('/api/sucursales').catch(() => []);
    const misSucs = S.user.sucursales ? sucs.filter((s) => S.user.sucursales.includes(s.id)) : sucs;
    let sucSel = (() => { try { return Number(localStorage.getItem('vc_suc')) || null; } catch (_) { return null; } })();
    if (!misSucs.some((s) => s.id === sucSel)) sucSel = misSucs[0] ? misSucs[0].id : null;
    main.innerHTML = `${tabsVc('caja')}<h1>🪙 Vinilo Coins · Caja</h1><p class="sub">Escaneá el QR del cliente para sumarle coins o validá un cupón.</p>
      <div class="vc-grid"><div>
        <div class="card"><h3 style="margin-top:0">Cliente</h3><div class="row"><button class="btn" id="vc-scan">📷 Escanear QR</button>
          <div class="f w"><input id="vc-q" placeholder="…o buscá por código, celular o nombre"></div></div><div id="vc-res"></div></div>
        <div id="vc-cli" class="mt"></div></div>
        <div><div class="card"><h3 style="margin-top:0">🎟️ Validar cupón</h3><div class="row"><div class="f w"><input id="vc-cup" placeholder="Código del cupón" style="text-transform:uppercase;letter-spacing:.15em;font-weight:800"></div><button class="btn sec" id="vc-cupb">Buscar</button></div><div id="vc-cupr"></div></div>
          ${misSucs.length > 1 ? `<div class="card mt"><label>Sucursal de esta caja</label><select id="vc-suc">${misSucs.map((s) => `<option value="${s.id}" ${s.id === sucSel ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>` : ''}</div></div>`;
    if ($('#vc-suc')) $('#vc-suc').onchange = (e) => { sucSel = Number(e.target.value); try { localStorage.setItem('vc_suc', sucSel); } catch (_) { /* nada */ } if (cliId) abrir(cliId); };
    let tBus = 0;
    const buscar = async (txt) => {
      const r = await api('/api/coins/buscar?q=' + encodeURIComponent(txt)).catch((e) => { toast(e.message, true); return []; });
      if (r.length === 1 && (/^VC/i.test(txt) || /c=/.test(txt))) return abrir(r[0].id);
      $('#vc-res').innerHTML = r.length ? `<div class="vc-lista">${r.map((c) => `<button class="vc-item" data-cli="${c.id}"><b>${esc(c.nombre)}</b><span>${esc(c.codigo)} · ${esc(c.celular)}</span><em>${c.saldo} ${VC}</em></button>`).join('')}</div>` : (txt.length >= 2 ? '<p class="muted">Sin resultados.</p>' : '');
      $$('[data-cli]').forEach((b) => (b.onclick = () => abrir(b.dataset.cli)));
    };
    $('#vc-q').oninput = (e) => { clearTimeout(tBus); tBus = setTimeout(() => buscar(e.target.value.trim()), 300); };
    $('#vc-q').onkeydown = (e) => { if (e.key === 'Enter') buscar(e.target.value.trim()); };
    $('#vc-scan').onclick = async () => { const v = await vcEscanear(); if (v) { $('#vc-q').value = v; buscar(v); } };
    const abrir = async (id) => {
      cliId = id; $('#vc-res').innerHTML = ''; history.replaceState(null, '', '#/coins?cli=' + id);
      let c; try { c = await api('/api/coins/clientes/' + id); } catch (e) { return toast(e.message, true); }
      const vig = c.cupones.filter((x) => x.estado === 'VIGENTE');
      const sucNom = (sucs.find((s) => s.id === sucSel) || {}).nombre || '';
      const ctaDef = /BAR/i.test(sucNom) ? 'bar' : 'galpon';
      $('#vc-cli').innerHTML = `<div class="card vc-ficha"><div class="vc-cab"><div><h2>${esc(c.nombre)}</h2><span class="muted">${esc(c.codigo)} · ${esc(c.celular)}${c.activo ? '' : ' · <b class="bad">deshabilitado</b>'}</span></div>
          <div class="vc-saldo">${c.saldo.toLocaleString('es-AR')} ${VC}</div></div>
        <div class="vc-nivel">${c.nivel.emoji} Nivel <b>${esc(c.nivel.nombre)}</b>${c.nivel.descuento ? ` · <b class="vc-desc">aplicale ${c.nivel.descuento}% de descuento</b>` : ''}${c.nivel.mult !== 1 ? ` · suma x${c.nivel.mult}` : ''}
          <span class="muted"> · consumió ${vcPesos(c.nivel.gasto)} en los últimos días${c.nivel.siguiente ? ` (le faltan ${vcPesos(c.nivel.siguiente.falta)} para ${esc(c.nivel.siguiente.nombre)})` : ''}</span></div>
        ${vig.length ? `<div class="vc-cups">${vig.map((x) => `<span>🎟️ <b>${esc(x.codigo)}</b> ${esc(x.premio)} <button class="btn ghost sm" data-usar="${esc(x.codigo)}">Usar</button></span>`).join('')}</div>` : ''}
        <h3>Sumar coins por consumo</h3>
        <div class="ct-chips"><button class="ct-chip on" data-modo="venta">Venta de Fudo</button><button class="ct-chip" data-modo="monto">Monto a mano</button></div>
        <div class="row mt"><div class="f" id="vc-fcta"><label>Fudo</label><select id="vc-cta"><option value="galpon" ${ctaDef === 'galpon' ? 'selected' : ''}>VINILO GALPON</option><option value="bar" ${ctaDef === 'bar' ? 'selected' : ''}>VINILO BAR</option></select></div>
          <div class="f w" id="vc-fven"><label>N° de venta en Fudo</label><input id="vc-ven" inputmode="numeric" placeholder="Ej.: 13840"></div>
          <div class="f w" id="vc-fmon" hidden><label>Monto del consumo</label><input id="vc-mon" type="number" min="0" step="1" placeholder="$"></div>
          <button class="btn sec" id="vc-calc" style="align-self:flex-end">Calcular</button></div>
        <div id="vc-prev"></div>
        <details class="mt"><summary class="muted">Movimientos y cupones</summary>${vcMovs(c)}</details></div>`;
      let modo = 'venta';
      $$('[data-modo]').forEach((b) => (b.onclick = () => { modo = b.dataset.modo; $$('[data-modo]').forEach((x) => x.classList.toggle('on', x === b)); $('#vc-fcta').hidden = $('#vc-fven').hidden = modo !== 'venta'; $('#vc-fmon').hidden = modo !== 'monto'; $('#vc-prev').innerHTML = ''; }));
      const cuerpo = () => (modo === 'venta' ? { cuenta: $('#vc-cta').value, venta: $('#vc-ven').value.trim(), sucursal_id: sucSel } : { monto: Number($('#vc-mon').value), sucursal_id: sucSel });
      $('#vc-calc').onclick = async () => {
        const b = cuerpo(); if (modo === 'venta' && !b.venta) return toast('Ingresá el número de venta', true); if (modo === 'monto' && !(b.monto > 0)) return toast('Ingresá el monto', true);
        let p; try { p = await api(`/api/coins/clientes/${id}/previa`, { method: 'POST', body: b }); } catch (e) { return toast(e.message, true); }
        $('#vc-prev').innerHTML = `<div class="vc-prev"><div>${p.venta ? `Venta ${esc(b.venta)} · ${esc(p.venta.cuenta_nombre)} · ${p.venta.fecha ? fmtFecha(p.venta.fecha) : ''}<br>` : ''}Consumo <b>${vcPesos(p.monto)}</b> → <b class="vc-gana">+${p.coins} ${VC}</b>
            <div class="muted" style="font-size:.85rem">${p.base} base${p.promo ? ` · ⚡ ${esc(p.promo.nombre)} x${p.promo.mult}` : ''}${p.nivel.mult !== 1 ? ` · ${p.nivel.emoji} ${esc(p.nivel.nombre)} x${p.nivel.mult}` : ''}</div>
            ${p.venta && p.venta.usada_por ? `<div class="bad"><b>Esta venta ya sumó coins a ${esc(p.venta.usada_por)}</b></div>` : ''}</div>
          <button class="btn" id="vc-ok" ${p.venta && p.venta.usada_por ? 'disabled' : ''}>Sumar ${p.coins} coins</button></div>`;
        $('#vc-ok').onclick = async () => {
          $('#vc-ok').disabled = true;
          try { const r = await api(`/api/coins/clientes/${id}/consumo`, { method: 'POST', body: b });
            toast(`+${r.coins} coins${r.bonos.length ? ' · ' + r.bonos.map((x) => `🎁 ${x.detalle} +${x.coins}`).join(' · ') : ''} · saldo ${r.saldo}`); abrir(id);
          } catch (e) { toast(e.message, true); $('#vc-ok').disabled = false; }
        };
      };
      $$('[data-usar]').forEach((b) => (b.onclick = () => { $('#vc-cup').value = b.dataset.usar; $('#vc-cupb').click(); }));
      vcAccionesMovs(c, () => abrir(id));
    };
    $('#vc-cupb').onclick = async () => {
      const cod = $('#vc-cup').value.trim().toUpperCase(); if (!cod) return;
      let c; try { c = await api('/api/coins/cupones/' + encodeURIComponent(cod)); } catch (e) { $('#vc-cupr').innerHTML = `<p class="bad">${esc(e.message)}</p>`; return; }
      const ok = c.estado === 'VIGENTE';
      $('#vc-cupr').innerHTML = `<div class="vc-cupon ${ok ? '' : 'no'}"><div style="font-size:2rem">${esc(c.emoji || '🎁')}</div><div><b>${esc(c.premio)}</b>
          <div class="muted">${c.tipo === 'PORCENTAJE' ? `${c.valor}% de descuento` : c.tipo === 'MONTO' ? `${vcPesos(c.valor)} de descuento` : 'Producto de regalo'} · ${esc(c.cliente)}</div>
          <div>${ok ? `Vence ${fmtFecha(c.vence)}` : c.estado === 'USADO' ? `<b class="bad">Ya usado</b> el ${fmtFecha(c.usado_en)}${c.sucursal_uso ? ` en ${esc(c.sucursal_uso)}` : ''}${c.usado_por_nombre ? ` por ${esc(c.usado_por_nombre)}` : ''}` : `<b class="bad">${esc(c.estado.toLowerCase())}</b>`}</div></div>
        ${ok ? '<button class="btn" id="vc-usar">Usar cupón</button>' : ''}</div>${ok ? '<p class="stock-hint">Al usarlo, aplicá el descuento o el producto en Fudo.</p>' : ''}`;
      if ($('#vc-usar')) $('#vc-usar').onclick = async () => { try { await api(`/api/coins/cupones/${encodeURIComponent(cod)}/usar`, { method: 'POST', body: { sucursal_id: sucSel } }); toast('Cupón usado ✓'); $('#vc-cupb').click(); if (cliId) abrir(cliId); } catch (e) { toast(e.message, true); } };
    };
    $('#vc-cup').onkeydown = (e) => { if (e.key === 'Enter') $('#vc-cupb').click(); };
    if (cliId) abrir(cliId); else $('#vc-q').focus();
  }

  const vcMovs = (c) => `<div class="tbl-wrap mt"><table><thead><tr><th>Fecha</th><th>Detalle</th><th>Sucursal</th><th class="num">Monto</th><th class="num">Coins</th><th></th></tr></thead><tbody>
    ${c.movimientos.map((m) => `<tr class="${m.anulado ? 'vc-anul' : ''}"><td style="white-space:nowrap">${fmtFecha(m.creado_en)}</td><td>${esc(m.detalle || m.tipo)}${m.usuario ? `<div class="muted" style="font-size:.78rem">${esc(m.usuario)}</div>` : ''}</td><td>${esc(m.sucursal || '')}</td>
      <td class="num">${m.monto ? vcPesos(m.monto) : ''}</td><td class="num"><b style="color:${m.coins >= 0 ? '#127a2e' : '#c8281e'}">${m.coins >= 0 ? '+' : ''}${m.coins}</b></td>
      <td>${puede('coinsConfig') && !m.anulado && ['CONSUMO', 'BONO', 'AJUSTE'].includes(m.tipo) ? `<button class="btn ghost sm" data-anmov="${m.id}">Anular</button>` : m.anulado ? '<span class="muted">anulado</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Sin movimientos</td></tr>'}</tbody></table></div>
    ${c.cupones.length ? `<h4>Cupones</h4><div class="tbl-wrap"><table><tbody>${c.cupones.map((x) => `<tr><td><b>${esc(x.codigo)}</b></td><td>${esc(x.premio)}</td><td class="num">${x.costo}</td><td>${esc(x.estado)}</td><td class="muted">${x.estado === 'VIGENTE' ? `vence ${fmtFecha(x.vence)}` : x.usado_en ? fmtFecha(x.usado_en) : ''}</td>
      <td>${puede('coinsConfig') && x.estado === 'VIGENTE' ? `<button class="btn ghost sm" data-ancup="${x.id}">Anular</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${puede('coinsConfig') ? '<div class="row mt"><button class="btn sec sm" id="vc-aj">± Ajustar coins</button><button class="btn sec sm" id="vc-ed">✏️ Datos / PIN</button></div>' : ''}`;
  function vcAccionesMovs(c, recargar) {
    $$('[data-anmov]').forEach((b) => (b.onclick = async () => { if (!confirm('¿Anular este movimiento? Los coins se descuentan del saldo.')) return; try { await api(`/api/coins/movimientos/${b.dataset.anmov}/anular`, { method: 'POST' }); toast('Anulado'); recargar(); } catch (e) { toast(e.message, true); } }));
    $$('[data-ancup]').forEach((b) => (b.onclick = async () => { if (!confirm('¿Anular el cupón y devolverle los coins al cliente?')) return; try { await api(`/api/coins/cupones/${b.dataset.ancup}/anular`, { method: 'POST' }); toast('Cupón anulado'); recargar(); } catch (e) { toast(e.message, true); } }));
    if ($('#vc-aj')) $('#vc-aj').onclick = () => {
      modal(`<h2>Ajustar coins · ${esc(c.nombre)}</h2><form id="f-aj"><div class="row"><div class="f"><label>Coins (+ suma, − resta)</label><input name="coins" type="number" step="1" required></div><div class="f w"><label>Motivo</label><input name="detalle" maxlength="180" required placeholder="Ej.: regalo por cumpleaños del bar"></div></div>
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`);
      $('#f-aj').onsubmit = async (e) => { e.preventDefault(); try { await api(`/api/coins/clientes/${c.id}/ajuste`, { method: 'POST', body: { coins: Number(e.target.coins.value), detalle: e.target.detalle.value } }); closeModal(); toast('Ajuste guardado'); recargar(); } catch (err) { toast(err.message, true); } };
    };
    if ($('#vc-ed')) $('#vc-ed').onclick = () => {
      modal(`<h2>Datos de ${esc(c.nombre)}</h2><form id="f-ed"><div class="row"><div class="f w"><label>Nombre</label><input name="nombre" value="${esc(c.nombre)}"></div><div class="f"><label>Celular</label><input name="celular" value="${esc(c.celular)}"></div></div>
        <div class="row"><div class="f"><label>DNI</label><input name="dni" value="${esc(c.dni || '')}"></div><div class="f"><label>Nacimiento</label><input name="nacimiento" type="date" value="${c.nacimiento || ''}"></div><div class="f"><label>Nuevo PIN</label><input name="pin" inputmode="numeric" maxlength="6" placeholder="Dejar vacío"></div></div>
        <label class="check mt"><input type="checkbox" name="activo" ${c.activo ? 'checked' : ''}> Cuenta activa</label>
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`);
      $('#f-ed').onsubmit = async (e) => { e.preventDefault(); const f = e.target; try { await api('/api/coins/clientes/' + c.id, { method: 'PUT', body: { nombre: f.nombre.value, celular: f.celular.value, dni: f.dni.value, nacimiento: f.nacimiento.value, pin: f.pin.value || undefined, activo: f.activo.checked } }); closeModal(); toast('Guardado'); recargar(); } catch (err) { toast(err.message, true); } };
    };
  }

  async function vcClientes(main) {
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const lista = await api('/api/coins/clientes?q=' + encodeURIComponent(q.get('q') || ''));
    main.innerHTML = `${tabsVc('clientes')}<h1>Clientes de Vinilo Coins</h1><p class="sub">${lista.length} clientes${lista.length >= 300 ? ' (se muestran los 300 más recientes)' : ''}.</p>
      <div class="toolbar"><div class="f w"><input id="vcl-q" placeholder="Buscar por nombre, celular o código" value="${esc(q.get('q') || '')}"></div><button class="btn sec" id="vcl-b">Buscar</button></div>
      <div class="tbl-wrap"><table><thead><tr><th>Cliente</th><th>Nivel</th><th class="num">Coins</th><th class="num">Consumo reciente</th><th>Última visita</th><th></th></tr></thead><tbody>
      ${lista.map((c) => `<tr class="${c.activo ? '' : 'inactive'}"><td><b>${esc(c.nombre)}</b><div class="muted" style="font-size:.8rem">${esc(c.codigo)} · ${esc(c.celular)}</div></td><td>${c.nivel.emoji} ${esc(c.nivel.nombre)}</td>
        <td class="num"><b>${c.saldo.toLocaleString('es-AR')}</b></td><td class="num">${vcPesos(c.gasto)}</td><td>${c.ultima ? fmtFecha(c.ultima) : '<span class="muted">—</span>'}</td><td><a class="btn ghost sm" href="#/coins?cli=${c.id}">Abrir</a></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Todavía no hay clientes. Compartí el QR de la pestaña Resumen.</td></tr>'}</tbody></table></div>`;
    const ir = () => { location.hash = '#/coins?tab=clientes&q=' + encodeURIComponent($('#vcl-q').value.trim()); };
    $('#vcl-b').onclick = ir; $('#vcl-q').onkeydown = (e) => { if (e.key === 'Enter') ir(); };
  }

  async function vcPremios(main) {
    const [ps, cfg, sucs] = await Promise.all([api('/api/coins/premios'), api('/api/coins/config'), api('/api/sucursales').catch(() => [])]);
    const edit = puede('coinsConfig');
    main.innerHTML = `${tabsVc('premios')}<h1>Premios</h1><p class="sub">Lo que los clientes pueden canjear con sus coins. Cada canje genera un cupón que se valida en caja.</p>
      ${edit ? '<div class="toolbar"><div class="spacer"></div><button class="btn" id="vp-new">+ Nuevo premio</button></div>' : ''}
      <div class="vc-premios">${ps.map((p) => `<div class="card vc-premio ${p.activo ? '' : 'inactive'}"><div class="vc-pe">${esc(p.emoji || '🎁')}</div><div class="w"><b>${esc(p.nombre)}</b>
          <div class="muted" style="font-size:.85rem">${esc(p.descripcion || '')}</div><div style="font-size:.85rem">${p.tipo === 'PORCENTAJE' ? `${p.valor}% off` : p.tipo === 'MONTO' ? `${vcPesos(p.valor)} off` : 'Producto'}${p.nivel_min && cfg.niveles[p.nivel_min] ? ` · ${cfg.niveles[p.nivel_min].emoji} desde ${esc(cfg.niveles[p.nivel_min].nombre)}` : ''}${p.sucursal ? ` · solo ${esc(p.sucursal)}` : ''}${p.activo ? '' : ' · <b>inactivo</b>'}</div>
          <div class="muted" style="font-size:.8rem">${p.canjes} canjes · ${p.usados} usados</div></div><div class="vc-pc">${p.costo.toLocaleString('es-AR')} ${VC}</div>${edit ? `<button class="btn ghost sm" data-ep="${p.id}">Editar</button>` : ''}</div>`).join('') || '<div class="card empty">No hay premios.</div>'}</div>`;
    const editar = (p) => {
      p = p || { nombre: '', descripcion: '', emoji: '🎁', costo: 100, tipo: 'PRODUCTO', valor: null, nivel_min: 0, sucursal_id: null, activo: true, orden: 0 };
      modal(`<h2>${p.id ? 'Editar premio' : 'Nuevo premio'}</h2><form id="f-vp"><div class="row"><div class="f" style="max-width:90px"><label>Emoji</label><input name="emoji" maxlength="8" value="${esc(p.emoji || '')}"></div><div class="f w"><label>Nombre *</label><input name="nombre" maxlength="80" required value="${esc(p.nombre)}"></div></div>
        <div class="f"><label>Descripción</label><input name="descripcion" maxlength="250" value="${esc(p.descripcion || '')}"></div>
        <div class="row"><div class="f"><label>Costo en coins *</label><input name="costo" type="number" min="1" required value="${p.costo}"></div>
          <div class="f"><label>Tipo</label><select name="tipo"><option value="PRODUCTO">Producto de regalo</option><option value="PORCENTAJE">% de descuento</option><option value="MONTO">$ de descuento</option></select></div>
          <div class="f"><label>Valor (% o $)</label><input name="valor" type="number" min="0" step="any" value="${p.valor ?? ''}"></div></div>
        <div class="row"><div class="f"><label>Nivel mínimo</label><select name="nivel_min">${cfg.niveles.map((n, i) => `<option value="${i}" ${p.nivel_min === i ? 'selected' : ''}>${n.emoji} ${esc(n.nombre)}</option>`).join('')}</select></div>
          <div class="f"><label>Sucursal</label><select name="sucursal_id"><option value="">Ambas</option>${sucs.map((s) => `<option value="${s.id}" ${p.sucursal_id === s.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>
          <div class="f" style="max-width:100px"><label>Orden</label><input name="orden" type="number" value="${p.orden || 0}"></div></div>
        <label class="check mt"><input type="checkbox" name="activo" ${p.activo ? 'checked' : ''}> Activo (visible para canjear)</label>
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`);
      $('#f-vp').tipo.value = p.tipo;
      $('#f-vp').onsubmit = async (e) => { e.preventDefault(); const f = e.target;
        try { await api(p.id ? '/api/coins/premios/' + p.id : '/api/coins/premios', { method: p.id ? 'PUT' : 'POST', body: { emoji: f.emoji.value, nombre: f.nombre.value, descripcion: f.descripcion.value, costo: Number(f.costo.value), tipo: f.tipo.value, valor: f.valor.value === '' ? null : Number(f.valor.value), nivel_min: Number(f.nivel_min.value), sucursal_id: f.sucursal_id.value || null, orden: Number(f.orden.value) || 0, activo: f.activo.checked } });
          closeModal(); toast('Premio guardado'); router(); } catch (err) { toast(err.message, true); } };
    };
    if ($('#vp-new')) $('#vp-new').onclick = () => editar(null);
    $$('[data-ep]').forEach((b) => (b.onclick = () => editar(ps.find((x) => x.id === Number(b.dataset.ep)))));
  }

  async function vcReglas(main) {
    const [cfg, sucs] = await Promise.all([api('/api/coins/config'), api('/api/sucursales').catch(() => [])]);
    let niveles = cfg.niveles.map((x) => ({ ...x })), mults = cfg.multiplicadores.map((x) => ({ ...x, dias: [...(x.dias || [])] }));
    const pintarNiv = () => { $('#vr-niv').innerHTML = niveles.map((n, i) => `<tr><td><input data-n="${i}" data-k="emoji" value="${esc(n.emoji)}" style="width:56px"></td><td><input data-n="${i}" data-k="nombre" value="${esc(n.nombre)}"></td>
        <td><input data-n="${i}" data-k="desde" type="number" min="0" value="${n.desde}" ${i === 0 ? 'disabled' : ''}></td><td><input data-n="${i}" data-k="mult" type="number" step="0.05" min="0.1" value="${n.mult}" style="width:90px"></td>
        <td><input data-n="${i}" data-k="descuento" type="number" min="0" max="100" value="${n.descuento}" style="width:80px"></td><td>${i > 0 ? `<button type="button" class="btn ghost sm" data-deln="${i}">✕</button>` : ''}</td></tr>`).join('');
      $$('[data-n]').forEach((x) => (x.oninput = () => { const v = x.type === 'number' ? Number(x.value) : x.value; niveles[x.dataset.n][x.dataset.k] = v; }));
      $$('[data-deln]').forEach((b) => (b.onclick = () => { niveles.splice(Number(b.dataset.deln), 1); pintarNiv(); })); };
    const pintarMul = () => { $('#vr-mul').innerHTML = mults.map((m, i) => `<div class="card vc-mul"><div class="row"><div class="f w"><label>Nombre</label><input data-m="${i}" data-k="nombre" value="${esc(m.nombre)}"></div>
          <div class="f" style="max-width:110px"><label>Multiplica x</label><input data-m="${i}" data-k="mult" type="number" step="0.1" min="0.1" value="${m.mult}"></div>
          <div class="f"><label>Sucursal</label><select data-m="${i}" data-k="sucursal_id"><option value="">Ambas</option>${sucs.map((s) => `<option value="${s.id}" ${Number(m.sucursal_id) === s.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>
          <label class="check" style="align-self:flex-end"><input type="checkbox" data-m="${i}" data-k="activo" ${m.activo ? 'checked' : ''}> Activa</label><button type="button" class="btn ghost sm" data-delm="${i}" style="align-self:flex-end">✕</button></div>
        <div class="row"><div class="f"><label>Días (vacío = todos)</label><div class="vc-dias">${VC_DIAS.map((d, k) => `<label><input type="checkbox" data-md="${i}" value="${k}" ${m.dias.includes(k) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>
          <div class="f"><label>Desde (hora)</label><input data-m="${i}" data-k="desde" type="time" value="${esc(m.desde || '')}"></div><div class="f"><label>Hasta (hora)</label><input data-m="${i}" data-k="hasta" type="time" value="${esc(m.hasta || '')}"></div>
          <div class="f"><label>Vigente desde</label><input data-m="${i}" data-k="vigencia_desde" type="date" value="${esc(m.vigencia_desde || '')}"></div><div class="f"><label>hasta</label><input data-m="${i}" data-k="vigencia_hasta" type="date" value="${esc(m.vigencia_hasta || '')}"></div></div></div>`).join('') || '<p class="muted">Sin promociones.</p>';
      $$('[data-m]').forEach((x) => (x.oninput = x.onchange = () => { const m = mults[x.dataset.m]; m[x.dataset.k] = x.type === 'checkbox' ? x.checked : x.type === 'number' ? Number(x.value) : x.dataset.k === 'sucursal_id' ? (Number(x.value) || null) : x.value; }));
      $$('[data-md]').forEach((x) => (x.onchange = () => { const m = mults[x.dataset.md]; m.dias = $$(`[data-md="${x.dataset.md}"]`).filter((c) => c.checked).map((c) => Number(c.value)); }));
      $$('[data-delm]').forEach((b) => (b.onclick = () => { mults.splice(Number(b.dataset.delm), 1); pintarMul(); })); };
    main.innerHTML = `${tabsVc('reglas')}<h1>Reglas de Vinilo Coins</h1><p class="sub">Valen para las dos sucursales. Los cambios aplican desde el próximo consumo.</p>
      <form id="f-vr">
      <div class="card"><h3 style="margin-top:0">General</h3><label class="check"><input type="checkbox" name="activo" ${cfg.activo ? 'checked' : ''}> Programa activo</label>
        <div class="row mt"><div class="f"><label>Nombre del programa</label><input name="nombre" value="${esc(cfg.nombre)}"></div>
          <div class="f"><label>Coins que se ganan…</label><input name="coins_base" type="number" min="0" step="any" value="${cfg.coins_base}"></div>
          <div class="f"><label>…cada $ de consumo</label><input name="monto_base" type="number" min="1" value="${cfg.monto_base}"></div>
          <div class="f"><label>Compra mínima ($)</label><input name="minimo_compra" type="number" min="0" value="${cfg.minimo_compra}"></div>
          <div class="f"><label>Validez del cupón (días)</label><input name="cupon_dias" type="number" min="1" value="${cfg.cupon_dias}"></div></div></div>
      <div class="card mt"><h3 style="margin-top:0">Niveles</h3><p class="stock-hint" style="margin-top:-4px">Según lo que consumió el cliente en los últimos <input name="dias_nivel" type="number" min="7" value="${cfg.dias_nivel}" style="width:80px"> días. El multiplicador suma más coins y el descuento es fijo en cada visita (se le avisa al cajero).</p>
        <div class="tbl-wrap"><table><thead><tr><th>Emoji</th><th>Nombre</th><th>Desde ($ consumidos)</th><th>Multiplicador</th><th>% descuento</th><th></th></tr></thead><tbody id="vr-niv"></tbody></table></div>
        <button type="button" class="btn sec sm mt" id="vr-addn">+ Nivel</button></div>
      <div class="card mt"><h3 style="margin-top:0">Bonos</h3><div class="row">
        <div class="f"><label>🎁 Bienvenida</label><input name="b_bienvenida" type="number" min="0" value="${cfg.bonos.bienvenida}"></div>
        <div class="f"><label>🎂 Cumpleaños (±3 días)</label><input name="b_cumple" type="number" min="0" value="${cfg.bonos.cumple}"></div>
        <div class="f"><label>📍 1ª visita a la otra sucursal</label><input name="b_otra" type="number" min="0" value="${cfg.bonos.otra_sucursal}"></div>
        <div class="f"><label>🔁 Cada N visitas</label><input name="b_vcada" type="number" min="0" value="${cfg.bonos.visitas_cada}"></div>
        <div class="f"><label>…regalar coins</label><input name="b_vcoins" type="number" min="0" value="${cfg.bonos.visitas_coins}"></div></div>
        <p class="stock-hint">Una visita es un día con consumo. Poné 0 para desactivar un bono.</p></div>
      <div class="card mt"><h3 style="margin-top:0">Promociones (multiplicadores)</h3><p class="stock-hint" style="margin-top:-4px">Ej.: martes doble, happy hour x3 de 19 a 21, x2 en el Galpón. Si aplican varias, se usa la mayor; se combina con el multiplicador del nivel.</p>
        <div id="vr-mul"></div><button type="button" class="btn sec sm mt" id="vr-addm">+ Promoción</button></div>
      <div class="form-actions" style="position:sticky;bottom:0;background:var(--bg);padding:10px 0"><button class="btn">Guardar reglas</button></div></form>`;
    pintarNiv(); pintarMul();
    $('#vr-addn').onclick = () => { const u = niveles[niveles.length - 1]; niveles.push({ nombre: 'Nuevo', emoji: '⭐', desde: (u ? u.desde : 0) + 100000, mult: 1, descuento: 0 }); pintarNiv(); };
    $('#vr-addm').onclick = () => { mults.push({ id: Math.random().toString(36).slice(2, 8), nombre: 'Nueva promo', dias: [], desde: '', hasta: '', sucursal_id: null, mult: 2, activo: true, vigencia_desde: '', vigencia_hasta: '' }); pintarMul(); };
    $('#f-vr').onsubmit = async (e) => { e.preventDefault(); const f = e.target;
      try { await api('/api/coins/config', { method: 'PUT', body: { activo: f.activo.checked, nombre: f.nombre.value, coins_base: Number(f.coins_base.value), monto_base: Number(f.monto_base.value), minimo_compra: Number(f.minimo_compra.value), cupon_dias: Number(f.cupon_dias.value), dias_nivel: Number(f.dias_nivel.value),
        niveles, multiplicadores: mults, bonos: { bienvenida: Number(f.b_bienvenida.value), cumple: Number(f.b_cumple.value), otra_sucursal: Number(f.b_otra.value), visitas_cada: Number(f.b_vcada.value), visitas_coins: Number(f.b_vcoins.value) } } });
        toast('Reglas guardadas'); router(); } catch (err) { toast(err.message, true); } };
  }

  async function vcResumen(main) {
    const [r, sucs] = await Promise.all([api('/api/coins/resumen'), api('/api/sucursales').catch(() => [])]);
    const k = (lbl, v, sub = '') => `<div class="card cke-kpi"><small>${lbl}</small><b>${v}</b><span>${sub}</span></div>`;
    main.innerHTML = `${tabsVc('resumen')}<h1>Resumen de Vinilo Coins</h1><p class="sub">Últimos 30 días, las dos sucursales juntas.</p>
      <div class="cke-kpis vc-kpis">${k('Clientes', r.clientes.toLocaleString('es-AR'), `${r.nuevos30} nuevos · ${r.activos30} con consumo`)}${k('Consumo con QR', vcPesos(r.gasto30), 'de clientes del programa')}
        ${k('Coins emitidos', r.emitidos30.toLocaleString('es-AR'), 'consumos, bonos y ajustes')}${k('Coins canjeados', r.canjeados30.toLocaleString('es-AR'), `${r.cupones_usados30} cupones usados`)}${k('En circulación', r.circulacion.toLocaleString('es-AR'), `${r.cupones_vigentes} cupones vigentes`)}</div>
      <div class="vc-grid mt"><div class="card"><h3 style="margin-top:0">Por sucursal</h3>${r.por_sucursal.length ? `<table><thead><tr><th>Sucursal</th><th class="num">Consumos</th><th class="num">Monto</th><th class="num">Coins</th></tr></thead><tbody>${r.por_sucursal.map((s) => `<tr><td>${esc(s.nombre)}</td><td class="num">${s.consumos}</td><td class="num">${vcPesos(s.monto)}</td><td class="num">${s.coins}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin consumos todavía.</p>'}
          <h3>Promos activas ahora</h3>${r.promo_ahora.map((p) => `<div>${esc((sucs.find((s) => s.id === p.sucursal_id) || {}).nombre || '')}: ${p.promo ? `⚡ <b>${esc(p.promo.nombre)}</b> x${p.promo.mult}` : '<span class="muted">ninguna</span>'}</div>`).join('')}</div>
        <div class="card vc-qr"><h3 style="margin-top:0">QR para que los clientes se sumen</h3><div class="vc-qrimg">${r.qr}</div><p><a href="${esc(r.link)}" target="_blank" rel="noopener">${esc(r.link)}</a></p><p class="stock-hint">Imprimilo para las mesas, la barra o la caja. Al escanearlo se registran y obtienen su QR personal.</p>
          <button class="btn sec sm" id="vc-print">🖨️ Imprimir cartel</button></div></div>`;
    $('#vc-print').onclick = () => { const w = window.open('', '_blank'); if (!w) return; w.document.write(`<html><head><title>Vinilo Coins</title><style>body{font-family:sans-serif;text-align:center;padding:40px}h1{font-size:54px;margin:0}p{font-size:22px}svg{width:360px;height:360px}</style></head><body><h1>🪙 Vinilo Coins</h1><p>Escaneá, registrate y sumá coins en Vinilo Bar y el Galpón</p>${r.qr}<p>${esc(r.link)}</p><script>setTimeout(()=>print(),300)<\/script></body></html>`); w.document.close(); };
  }

  // ---------- Juegos: Guerra de Hornos (equipos Tomate vs Albahaca; los celulares son el control) ----------
  const GH_EQ = { tomate: { nom: 'Tomate', emo: '🍅', col: '#d8301f' }, albahaca: { nom: 'Albahaca', emo: '🌿', col: '#2f8f3c' } };
  const GH_RONDAS = [
    { id: 'amasado', nom: 'Amasado', emo: '🫓', dur: 30, pts: 1, ayuda: '¡Agitá el celular o tocá sin parar para amasar! Gana el equipo que primero tenga la masa lista.' },
    { id: 'armado', nom: 'Armado', emo: '🍕', dur: 40, pts: 1, ayuda: 'Tocá SOLO el ingrediente que sigue en el pedido. Si tocás uno equivocado (¡ananá!), resta.' },
    { id: 'horneado', nom: 'Horneado', emo: '🔥', dur: 45, pts: 1, ayuda: 'Tocá para avivar el fuego. Mantengan el horno en la zona justa: frío queda cruda, de más se quema.' },
    { id: 'pala', nom: 'La Pala', emo: '🥖', dur: 25, pts: 2, ayuda: '¡Final! Tocá lo más rápido que puedas para llevar la pizza a tu horno. Vale doble.' },
  ];
  const GH_RECETAS = [['salsa', 'mozzarella', 'albahaca'], ['salsa', 'mozzarella', 'jamon', 'morron'], ['salsa', 'mozzarella', 'cebolla', 'aceitunas'], ['salsa', 'mozzarella', 'rucula', 'crudo']];
  const GH_ING = { salsa: '🥫', mozzarella: '🧀', albahaca: '🌿', jamon: '🍖', morron: '🫑', cebolla: '🧅', aceitunas: '🫒', rucula: '🥬', crudo: '🥓', anana: '🍍', chocolate: '🍫', pescado: '🐟' };
  const GH_ZONA = [380, 460], GH_QUEMA = 520;
  const hornoSVG = (eq) => `<svg viewBox="0 0 400 300" class="gh-hsvg" aria-hidden="true">
      <path d="M30 290V190Q30 40 200 40T370 190V290Z" fill="url(#gh-mos)"/><path d="M30 190Q30 40 200 40T370 190" fill="none" stroke="#6e2a17" stroke-width="8"/>
      <rect x="168" y="0" width="64" height="48" fill="#8f3a22"/><g class="gh-humo">${[0, 1, 2].map((i) => `<circle cx="200" cy="-6" r="${12 + i * 5}" fill="#9a8a84" style="animation-delay:${i * 0.9}s"/>`).join('')}</g>
      <ellipse class="gh-brillo" cx="200" cy="290" rx="190" ry="90" fill="url(#gh-fuego)"/>
      <path d="M110 290V225Q110 160 200 160T290 225V290Z" fill="#1c0a05" stroke="#e7d2b8" stroke-width="9"/>
      <g class="gh-llamas">${[[150, 1], [178, 1.3], [206, 0.9], [234, 1.2]].map(([x, s], i) => `<path d="M${x} 288c-16-26 3-44 10-70 9 26 29 46 13 70z" fill="${i % 2 ? '#ffb13b' : '#ff7a1f'}" style="transform-origin:${x + 7}px 288px;animation-delay:-${i * 0.2}s;--s:${s}"/>`).join('')}</g>
      <g class="gh-pz" transform="translate(200 262) scale(.95 .32)"><circle r="42" class="gh-pz-masa"/><circle r="33" fill="#d8301f" class="gh-pz-salsa"/><circle cx="-12" cy="-8" r="8" fill="#fbf3df"/><circle cx="12" cy="-10" r="7" fill="#fbf3df"/><circle cx="3" cy="12" r="8" fill="#fbf3df"/></g>
      <rect x="140" y="64" width="120" height="30" rx="7" fill="#e7d2b8"/><text x="200" y="86" text-anchor="middle" font-family="Lilita One, Nunito, sans-serif" font-size="20" fill="${GH_EQ[eq].col}">${GH_EQ[eq].nom.toUpperCase()}</text>
    </svg>`;

  VIEWS.hornos = async (main) => {
    if (VIEWS.hornos._fin) VIEWS.hornos._fin();
    const control = puede('juegosControl');
    main.innerHTML = `<div class="pz gh">
      <div class="pz-top"><div class="pz-marca"><img src="/gato.png" alt=""><div><h1>Guerra de Hornos</h1><p id="gh-sub">Conectando…</p></div></div>
        <div class="pz-acc"><label class="pg-obj">Jugadores por lado <select id="gh-max">${[1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30].map((n) => `<option ${n === 10 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          ${control ? '<button class="bv-btn pz-ini" id="gh-ini">▶ Iniciar juego</button><button class="bv-btn pz-ini" id="gh-go" hidden>🔥 Comenzar partida</button><button class="bv-btn" id="gh-fin" hidden>⏹ Terminar</button>' : ''}
          <button class="bv-btn" id="gh-mez">🔀 Mezclar equipos</button><button class="bv-btn" id="gh-lib">🔓 Liberar</button><button class="bv-btn" id="gh-tv">📺 Modo TV</button></div></div>
      <div class="gh-wrap" id="gh-wrap"></div>
      <p class="pg-ayuda">Probalo sin celulares: tecla <b>Q</b> toca por Tomate y <b>P</b> por Albahaca (cuando no hay jugadores en ese equipo).</p></div>`;
    let sala = null, qrSvg = '', ws = null, vivo = true, max = 10, arranca = 0;
    let J = []; // [{id, nombre, equipo, conectado}]
    const G = { fase: 'previa', ronda: -1, t0: 0, pts: { tomate: 0, albahaca: 0 }, gana: null, ganador: null, receta: null };
    const R = {}; // estado de la ronda por equipo
    const stats = new Map(); // id → total de acciones (MVP)
    const enviar = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
    const equipoDe = new Map();
    const delEq = (e) => J.filter((j) => j.equipo === e);
    const nEq = (e) => Math.max(1, R[e] && R[e].n ? R[e].n : delEq(e).length);
    const ronda = () => GH_RONDAS[G.ronda];
    const restante = () => (G.fase === 'ronda' ? Math.max(0, G.t0 + ronda().dur * 1000 - Date.now()) : G.fase === 'intro' ? Math.max(0, G.t0 - Date.now()) : 0);

    // ---- estado hacia los celulares ----
    let ultEstado = 0;
    const estado = () => {
      ultEstado = Date.now();
      const r = ronda();
      enviar({ t: 'estado', fase: G.fase, ronda: r ? r.id : null, rondaNom: r ? r.nom : null, n: G.ronda + 1, total: GH_RONDAS.length, restante: G.fase === 'conteo10' ? Math.max(0, arranca - Date.now()) : restante(),
        ayuda: r ? r.ayuda : '', receta: G.receta, pts: G.pts, gana: G.gana, ganador: G.ganador, zona: GH_ZONA, quema: GH_QUEMA,
        temp: R.tomate && R.tomate.temp !== undefined ? { tomate: Math.round(R.tomate.temp), albahaca: Math.round(R.albahaca.temp) } : null,
        prog: r && R.tomate ? { tomate: progreso('tomate'), albahaca: progreso('albahaca') } : null, pala: R.pala || 0 });
    };

    // ---- conexión ----
    const conectar = () => {
      let guardada = ''; try { guardada = sessionStorage.getItem('gh_sala') || ''; } catch (_) { /* nada */ }
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/hornos?rol=tv&token=${encodeURIComponent(S.token)}&sala=${guardada}`);
      ws.onopen = () => enviar({ t: 'config', max });
      ws.onmessage = async (e) => {
        let m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (m.t === 'sala') { sala = m.codigo; try { sessionStorage.setItem('gh_sala', sala); } catch (_) { /* nada */ }
          try { const q = await api('/api/hornos/qr?sala=' + sala); qrSvg = q.qr; } catch (_) { /* nada */ } $('#gh-sub').textContent = `Sala ${sala} · escaneá el QR con el celular`; pintar(); estado(); }
        else if (m.t === 'jugadores') { J = m.lista; equipoDe.clear(); J.forEach((j) => equipoDe.set(j.id, j.equipo)); pintarJugadores(); if (['previa', 'lobby', 'conteo10'].includes(G.fase)) pintar(); botones(); }
        else if (m.t === 'in') for (const [id, [n, ok, bad]] of Object.entries(m.d)) entrada(equipoDe.get(id), id, n, ok, bad);
      };
      ws.onclose = () => { if (vivo) { $('#gh-sub').textContent = 'Reconectando…'; setTimeout(conectar, 1500); } };
    };

    // ---- reglas de cada ronda ----
    const nuevoR = () => { for (const e of ['tomate', 'albahaca']) R[e] = { n: Math.max(1, delEq(e).length), taps: 0, ok: 0, bad: 0, temp: 250, enZona: 0, tick: 0, ema: 0 }; R.pala = 0; };
    const entrada = (e, id, n, ok, bad) => {
      if (G.fase !== 'ronda' || !e || !R[e]) return;
      R[e].taps += n; R[e].tick += n; R[e].ok += ok; R[e].bad += bad;
      if (id) stats.set(id, (stats.get(id) || 0) + n + ok * 8);
    };
    const progreso = (e) => {
      const r = ronda(), x = R[e]; if (!r || !x) return 0;
      if (r.id === 'amasado') return Math.min(1, x.taps / x.n / 100);
      if (r.id === 'armado') return Math.round(((x.ok - x.bad) / x.n) * 10) / 10;
      if (r.id === 'horneado') return Math.round(x.enZona * 10) / 10;
      return 0;
    };
    const iniciarRonda = (i) => {
      G.ronda = i; G.gana = null; nuevoR();
      document.querySelectorAll('.gh-lado').forEach((l) => { l.classList.remove('enzona', 'quema', 'frio'); l.style.removeProperty('--coc'); });
      if (GH_RONDAS[i].id === 'armado') G.receta = GH_RECETAS[Math.floor(Math.random() * GH_RECETAS.length)];
      G.fase = 'intro'; G.t0 = Date.now() + 6000; pintar(); estado();
    };
    const terminarRonda = (gana) => {
      const r = ronda();
      if (!gana) {
        const a = progreso('tomate'), b = progreso('albahaca');
        if (r.id === 'pala') gana = R.pala < 0 ? 'tomate' : R.pala > 0 ? 'albahaca' : (R.tomate.taps / R.tomate.n >= R.albahaca.taps / R.albahaca.n ? 'tomate' : 'albahaca');
        else gana = a === b ? (R.tomate.taps / R.tomate.n >= R.albahaca.taps / R.albahaca.n ? 'tomate' : 'albahaca') : a > b ? 'tomate' : 'albahaca';
      }
      G.gana = gana; G.pts[gana] += r.pts; G.fase = 'resultado'; G.t0 = Date.now();
      enviar({ t: 'vibrar', equipo: gana, ms: 300 });
      pintar(); estado();
      setTimeout(() => { if (!vivo || G.fase !== 'resultado') return; if (G.ronda + 1 < GH_RONDAS.length) iniciarRonda(G.ronda + 1); else finPartida(); }, 5000);
    };
    const finPartida = () => { G.fase = 'fin'; G.ganador = G.pts.tomate > G.pts.albahaca ? 'tomate' : 'albahaca'; enviar({ t: 'vibrar', equipo: G.ganador, ms: 400 }); pintar(); estado(); confeti(); };
    const nuevaPartida = () => { G.pts = { tomate: 0, albahaca: 0 }; G.ganador = null; stats.clear(); iniciarRonda(0); botones(); };

    // ---- bucle ----
    let tPrev = performance.now(), raf = 0, teclas = { q: 0, p: 0 };
    const tick = (t) => {
      if (!vivo) return; const dt = Math.min(0.1, (t - tPrev) / 1000); tPrev = t;
      // teclado: solo para equipos sin jugadores (prueba)
      for (const [k, e] of [['q', 'tomate'], ['p', 'albahaca']]) if (teclas[k]) { if (!delEq(e).length) entrada(e, null, teclas[k], 0, 0); teclas[k] = 0; }
      if (G.fase === 'intro' && Date.now() >= G.t0) { G.fase = 'ronda'; G.t0 = Date.now(); for (const e of ['tomate', 'albahaca']) { R[e].n = Math.max(1, delEq(e).length); R[e].taps = 0; R[e].tick = 0; } pintar(); estado(); }
      if (G.fase === 'ronda') {
        const r = ronda();
        for (const e of ['tomate', 'albahaca']) {
          const x = R[e], porJug = x.tick / x.n; x.tick = 0;
          x.ema += ((dt > 0 ? porJug / dt : 0) - x.ema) * Math.min(1, dt * 2.5); // toques por jugador por segundo (suavizado)
          if (r.id === 'horneado') { x.temp += porJug * 65 - 0.6 * (x.temp - 150) * dt; x.temp = Math.max(100, Math.min(720, x.temp)); if (x.temp >= GH_ZONA[0] && x.temp <= GH_ZONA[1]) x.enZona += dt; }
        }
        if (r.id === 'pala') { R.pala += (R.albahaca.ema - R.tomate.ema) * 0.06 * dt; if (Math.abs(R.pala) >= 1) { R.pala = Math.sign(R.pala); terminarRonda(R.pala < 0 ? 'tomate' : 'albahaca'); } }
        if (G.fase === 'ronda' && r.id === 'amasado') { const a = progreso('tomate') >= 1, b = progreso('albahaca') >= 1; if (a || b) terminarRonda(a && b ? null : a ? 'tomate' : 'albahaca'); }
        if (G.fase === 'ronda' && restante() <= 0) terminarRonda(null);
        if (Date.now() - ultEstado > 200) estado();
      } else if (G.fase === 'intro' && Date.now() - ultEstado > 1000) estado();
      dibujar(); raf = requestAnimationFrame(tick);
    };

    // ---- pantalla ----
    const lado = (e) => `<div class="gh-lado ${e}">
        <div class="gh-cab"><b>${GH_EQ[e].emo} Equipo ${GH_EQ[e].nom}</b><span id="gh-n-${e}"></span></div>
        <div class="gh-escena"><div class="gh-horno">${hornoSVG(e)}</div>
          <div class="gh-termo" id="gh-termo-${e}"><div class="gh-zona" style="bottom:${(GH_ZONA[0] - 100) / 6.2}%;height:${(GH_ZONA[1] - GH_ZONA[0]) / 6.2}%"></div><div class="gh-merc" id="gh-merc-${e}"></div><span id="gh-temp-${e}">250°</span></div>
          <div class="gh-masa" id="gh-masa-${e}"></div><div class="gh-arm" id="gh-arm-${e}"></div></div>
        <div class="gh-bar"><i id="gh-bar-${e}"></i><span id="gh-val-${e}"></span></div>
        <div class="gh-jug" id="gh-jug-${e}"></div></div>`;
    const arena = () => `<div class="gh-arena" id="gh-arena">
        <svg width="0" height="0" style="position:absolute"><defs>
          <pattern id="gh-mos" width="26" height="22" patternUnits="userSpaceOnUse"><rect width="26" height="22" fill="#b4482b"/><rect x="2" y="2" width="22" height="8" rx="3" fill="#c9603a"/><rect x="-11" y="13" width="22" height="8" rx="3" fill="#9c3a22"/><rect x="15" y="13" width="22" height="8" rx="3" fill="#a94025"/></pattern>
          <radialGradient id="gh-fuego" cx="50%" cy="85%" r="70%"><stop offset="0" stop-color="#ffe07a"/><stop offset=".4" stop-color="#ff8a1f"/><stop offset="1" stop-color="#7a1f0a" stop-opacity="0"/></radialGradient></defs></svg>
        <div class="gh-top"><div class="gh-score tomate"><span>🍅 Tomate</span><b id="gh-p-tomate">0</b></div>
          <div class="gh-centro"><div class="gh-ronda" id="gh-ronda"></div><div class="gh-reloj" id="gh-reloj"></div><div class="gh-dots" id="gh-dots"></div></div>
          <div class="gh-score albahaca"><b id="gh-p-albahaca">0</b><span>Albahaca 🌿</span></div></div>
        <div class="gh-receta" id="gh-receta"></div>
        <div class="gh-lados">${lado('tomate')}<div class="gh-vs">VS</div>${lado('albahaca')}</div>
        <div class="gh-pista" id="gh-pista"><span>🍅</span><div class="gh-riel"><div class="gh-mitad"></div><div class="gh-pal" id="gh-pal">🍕</div></div><span>🌿</span></div>
        <div class="gh-over" id="gh-over"></div></div>`;
    let montada = false;
    const pintar = () => {
      const w = $('#gh-wrap'); if (!w) return;
      if (G.fase === 'previa' || G.fase === 'conteo10') { montada = false; w.innerHTML = `<div class="pz-esc">${escenaPrevia({ juego: 'guerra', texto: `Dos equipos, ${max} por lado. Escaneá el QR, poné tu nombre y te toca Tomate 🍅 o Albahaca 🌿. ¡Amasado, armado, horneado y la pala final!`, qr: qrSvg,
        extra: `<p class="pg-cod">🍅 ${delEq('tomate').length}/${max} · 🌿 ${delEq('albahaca').length}/${max} · Sala <b>${esc(sala || '…')}</b></p>` })}</div>`; return; }
      if (!montada) { w.innerHTML = arena(); montada = true; pintarJugadores(); }
      const arenaEl = $('#gh-arena'); arenaEl.dataset.ronda = ronda() ? ronda().id : ''; arenaEl.dataset.fase = G.fase;
      $('#gh-dots').innerHTML = GH_RONDAS.map((r, i) => `<i class="${i < G.ronda || (i === G.ronda && ['resultado', 'fin'].includes(G.fase)) ? 'ok' : i === G.ronda ? 'act' : ''}" title="${r.nom}">${r.emo}</i>`).join('');
      $('#gh-ronda').textContent = ronda() ? `Ronda ${G.ronda + 1} · ${ronda().nom}${ronda().pts > 1 ? ' (vale doble)' : ''}` : 'Preparados';
      $('#gh-receta').innerHTML = ronda() && ronda().id === 'armado' && G.receta ? `Pedido: ${G.receta.map((i) => `<span>${GH_ING[i]} ${i}</span>`).join('<em>→</em>')}` : '';
      ['tomate', 'albahaca'].forEach((e) => { $('#gh-p-' + e).textContent = G.pts[e]; });
      const o = $('#gh-over'); let h = '';
      if (G.fase === 'lobby') h = `<div class="gh-lobby"><div class="gh-lobby-qr">${qrSvg}</div><div><h2>¡Armen los equipos!</h2><p>Escaneá el QR y poné tu nombre. ${max} jugadores por lado.</p>
          <div class="gh-lobby-eq">${['tomate', 'albahaca'].map((e) => `<div class="${e}"><b>${GH_EQ[e].emo} ${GH_EQ[e].nom} · ${delEq(e).length}/${max}</b><div>${delEq(e).map((j) => `<span class="${j.conectado ? '' : 'off'}">${esc(j.nombre)}</span>`).join('') || '<em>Esperando jugadores…</em>'}</div></div>`).join('')}</div>
          <p class="pg-cod">Sala <b>${esc(sala || '…')}</b>${control ? ' · cuando estén, tocá <b>🔥 Comenzar partida</b>' : ''}</p></div></div>`;
      else if (G.fase === 'intro') h = `<div class="gh-intro"><div class="gh-intro-emo">${ronda().emo}</div><small>Ronda ${G.ronda + 1} de ${GH_RONDAS.length}${ronda().pts > 1 ? ' · ¡vale doble!' : ''}</small><h2>${ronda().nom}</h2><p>${esc(ronda().ayuda)}</p>
          ${ronda().id === 'armado' ? `<div class="gh-receta big">${G.receta.map((i) => `<span>${GH_ING[i]} ${i}</span>`).join('<em>→</em>')}</div>` : ''}<b class="gh-intro-n" id="gh-intro-n"></b></div>`;
      else if (G.fase === 'resultado') h = `<div class="gh-res ${G.gana}"><small>${ronda().emo} ${ronda().nom}</small><h2>¡Punto para ${GH_EQ[G.gana].emo} ${GH_EQ[G.gana].nom}!</h2><p>${resumenRonda()}</p><div class="gh-marcador">${G.pts.tomate} <span>–</span> ${G.pts.albahaca}</div></div>`;
      else if (G.fase === 'fin') {
        const mvp = (e) => delEq(e).map((j) => ({ ...j, v: stats.get(j.id) || 0 })).sort((a, b) => b.v - a.v).slice(0, 3);
        h = `<div class="gh-fin ${G.ganador}"><div class="gh-trofeo">🏆</div><h2>¡Ganó el equipo ${GH_EQ[G.ganador].nom} ${GH_EQ[G.ganador].emo}!</h2><div class="gh-marcador">${G.pts.tomate} <span>–</span> ${G.pts.albahaca}</div>
          <div class="gh-mvp">${['tomate', 'albahaca'].map((e) => `<div class="${e}"><b>Figuras ${GH_EQ[e].emo}</b>${mvp(e).map((j, i) => `<span>${['🥇', '🥈', '🥉'][i]} ${esc(j.nombre)}</span>`).join('') || '<em>—</em>'}</div>`).join('')}</div>
          <div class="pg-fin-acc"><button class="bv-btn" id="gh-rev">🔁 Revancha</button><button class="bv-btn" id="gh-mez2">🔀 Mezclar y jugar</button><button class="bv-btn" id="gh-otros">👥 Que jueguen otros</button></div></div>`;
      }
      o.innerHTML = h; o.className = 'gh-over' + (h ? ' on' : '');
      if ($('#gh-rev')) $('#gh-rev').onclick = nuevaPartida;
      if ($('#gh-mez2')) $('#gh-mez2').onclick = () => { enviar({ t: 'mezclar' }); setTimeout(nuevaPartida, 400); };
      if ($('#gh-otros')) $('#gh-otros').onclick = () => { enviar({ t: 'liberar' }); G.fase = 'lobby'; G.ronda = -1; G.pts = { tomate: 0, albahaca: 0 }; pintar(); estado(); botones(); };
      botones();
    };
    const resumenRonda = () => {
      const r = ronda(), f = (e) => progreso(e);
      if (r.id === 'amasado') return `Masa lista: 🍅 ${Math.round(f('tomate') * 100)}% · 🌿 ${Math.round(f('albahaca') * 100)}%`;
      if (r.id === 'armado') return `Puntos por jugador: 🍅 ${f('tomate')} · 🌿 ${f('albahaca')}`;
      if (r.id === 'horneado') return `Segundos en el punto justo: 🍅 ${f('tomate')} s · 🌿 ${f('albahaca')} s`;
      return 'La pizza entró al horno ganador 🍕🔥';
    };
    const pintarJugadores = () => {
      for (const e of ['tomate', 'albahaca']) {
        const el = $('#gh-jug-' + e); if (!el) continue;
        const js = delEq(e); $('#gh-n-' + e).textContent = `${js.length} jugador${js.length === 1 ? '' : 'es'}`;
        el.innerHTML = js.map((j) => `<span class="${j.conectado ? '' : 'off'}">${esc(j.nombre)}</span>`).join('');
      }
    };
    const dibujar = () => {
      if (!montada) return;
      const r = ronda();
      const rest = restante();
      $('#gh-reloj').textContent = G.fase === 'ronda' ? Math.ceil(rest / 1000) : '';
      if (G.fase === 'intro') { const n = $('#gh-intro-n'); if (n) n.textContent = Math.ceil(rest / 1000) || '¡YA!'; }
      if (!r || !R.tomate) return;
      for (const e of ['tomate', 'albahaca']) {
        const x = R[e], lado = $('.gh-lado.' + e);
        let fuego = 0.6, bar = 0, val = '';
        if (r.id === 'amasado') { bar = progreso(e); val = `Masa ${Math.round(bar * 100)}%`; $('#gh-masa-' + e).style.setProperty('--m', (0.35 + bar * 0.9).toFixed(3)); fuego = 0.5 + Math.min(1, x.ema / 6) * 0.6; }
        else if (r.id === 'armado') { const p = progreso(e); bar = Math.max(0, Math.min(1, p / 25)); val = `${p} pts por jugador`; const n = Math.max(0, Math.min(30, Math.round(p)));
          const arm = $('#gh-arm-' + e); if (arm.dataset.n !== String(n)) { arm.dataset.n = n; arm.innerHTML = `<div class="gh-pzg">${Array.from({ length: n }, (_, i) => { const a = i * 2.4, rr = 12 + (i % 5) * 7; return `<i style="left:${50 + Math.cos(a) * rr}%;top:${50 + Math.sin(a) * rr}%">${GH_ING[G.receta[(i % (G.receta.length - 1)) + 1]] || '🧀'}</i>`; }).join('')}</div>`; } }
        else if (r.id === 'horneado') { const t = x.temp; bar = Math.min(1, x.enZona / 30); val = `En el punto ${x.enZona.toFixed(1)} s`; fuego = 0.3 + (t - 100) / 450;
          $('#gh-merc-' + e).style.height = Math.max(0, Math.min(100, (t - 100) / 6.2)) + '%'; $('#gh-temp-' + e).textContent = Math.round(t) + '°';
          const zona = t >= GH_ZONA[0] && t <= GH_ZONA[1]; lado.classList.toggle('enzona', zona); lado.classList.toggle('quema', t > GH_QUEMA); lado.classList.toggle('frio', t < GH_ZONA[0] - 60);
          lado.style.setProperty('--coc', t < GH_ZONA[0] ? '#f0d9a8' : t <= GH_QUEMA ? '#d99a45' : '#4a2a14'); }
        else if (r.id === 'pala') { fuego = 0.5 + Math.min(1, x.ema / 6) * 0.7; bar = Math.min(1, x.ema / 8); val = `${x.ema.toFixed(1)} toques/s por jugador`; }
        lado.style.setProperty('--f', Math.max(0.2, Math.min(1.8, fuego)).toFixed(2));
        $('#gh-bar-' + e).style.width = Math.round(bar * 100) + '%'; $('#gh-val-' + e).textContent = val;
      }
      if (r.id === 'pala') $('#gh-pal').style.left = (50 + R.pala * 46) + '%';
    };
    const confeti = () => { const o = $('#gh-over'); if (!o) return; for (let i = 0; i < 90; i++) { const p = document.createElement('i'); p.className = 'pg-cf'; p.style.left = Math.random() * 100 + '%'; p.style.background = ['#c8281e', '#ffcf3f', '#2f8f3c', '#fff', '#ff8a1f'][i % 5];
      p.style.animationDelay = Math.random() * 1.2 + 's'; p.style.animationDuration = 2 + Math.random() * 1.8 + 's'; o.appendChild(p); setTimeout(() => p.remove(), 4500); } };

    // ---- botones ----
    const botones = () => {
      if (!$('#gh-ini')) return;
      const enJuego = !['previa', 'conteo10'].includes(G.fase);
      $('#gh-ini').hidden = enJuego || G.fase === 'conteo10';
      $('#gh-go').hidden = G.fase !== 'lobby'; $('#gh-go').disabled = !(delEq('tomate').length || delEq('albahaca').length);
      $('#gh-fin').hidden = !enJuego;
    };
    if ($('#gh-ini')) {
      $('#gh-ini').onclick = () => { arranca = Date.now() + 10000; G.fase = 'conteo10'; botones(); pintar(); estado();
        const aviso = setInterval(() => { if (G.fase !== 'conteo10') return clearInterval(aviso); estado(); }, 2000);
        conteoDiez(arranca, { titulo: '¡Arranca la Guerra de Hornos!', alTerminar: () => { clearInterval(aviso); if (!vivo) return; G.fase = 'lobby'; pintar(); estado(); } }); };
      $('#gh-go').onclick = nuevaPartida;
      $('#gh-fin').onclick = () => { G.fase = 'previa'; G.ronda = -1; G.pts = { tomate: 0, albahaca: 0 }; pintar(); estado(); };
    }
    $('#gh-max').onchange = (e) => { max = Number(e.target.value); enviar({ t: 'config', max }); pintar(); };
    $('#gh-mez').onclick = () => enviar({ t: 'mezclar' });
    $('#gh-lib').onclick = () => { if (confirm('¿Sacar a todos los jugadores de la sala?')) enviar({ t: 'liberar' }); };
    $('#gh-tv').onclick = () => { document.body.classList.toggle('tv'); $('#gh-tv').textContent = document.body.classList.contains('tv') ? '✕ Salir' : '📺 Modo TV';
      try { if (document.body.classList.contains('tv')) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); else document.fullscreenElement && document.exitFullscreen(); } catch (_) { /* nada */ } };
    const kd = (e) => { const k = e.key.toLowerCase(); if (k === 'q' || k === 'p') { if (e.target.closest && e.target.closest('input,select,textarea')) return; teclas[k]++; } };
    addEventListener('keydown', kd);
    pintar(); botones(); conectar(); raf = requestAnimationFrame(tick);
    const vigia = setInterval(() => { if (!location.hash.startsWith('#/hornos')) VIEWS.hornos._fin(); }, 500);
    VIEWS.hornos._fin = () => { vivo = false; document.querySelectorAll('.cd10').forEach((x) => x.remove()); clearInterval(vigia); cancelAnimationFrame(raf); removeEventListener('keydown', kd); document.body.classList.remove('tv'); try { ws && ws.close(); } catch (_) { /* nada */ } VIEWS.hornos._fin = null; };
  };

  // ---------- Juegos: Laberinto del Pizzaiolo (primera persona en el celu, mapa anónimo en la TV) ----------
  VIEWS.laberinto = async (main) => {
    if (VIEWS.laberinto._fin) VIEWS.laberinto._fin();
    const control = puede('juegosControl');
    main.innerHTML = `<div class="pz lb">
      <div class="pz-top"><div class="pz-marca"><img src="/gato.png" alt=""><div><h1>Laberinto del Pizzaiolo</h1><p id="lb-sub">Conectando…</p></div></div>
        <div class="pz-acc">${control ? `<label class="pg-obj">Mapa <select id="lb-nivel"><option value="1">1 · Fácil</option><option value="2">2 · Medio</option><option value="3">3 · Difícil</option><option value="4">4 · Experto</option></select></label>
          <label class="pg-obj">Premios <select id="lb-np">${Array.from({ length: 11 }, (_, i) => `<option>${i}</option>`).join('')}</select></label>
          <label class="pg-obj">Premio <input id="lb-premio" maxlength="30" size="14"></label>` : ''}
          ${control ? '<button class="bv-btn pz-ini" id="lb-ini">▶ Iniciar juego</button><button class="bv-btn pz-ini" id="lb-go" hidden>🍕 Largar carrera</button><button class="bv-btn" id="lb-fin" hidden>⏹ Terminar</button>' : ''}
          <button class="bv-btn" id="lb-nuevo">🔀 Otro laberinto</button><button class="bv-btn" id="lb-lib">🔓 Liberar</button><button class="bv-btn" id="lb-tv">📺 Modo TV</button></div></div>
      <div class="lb-wrap" id="lb-wrap"></div>
      <p class="pg-ayuda">Cada uno juega en primera persona desde el celular. En la pantalla se ve el laberinto entero con cada pizzaiolo y su nombre. Los premios escondidos aparecen en el mapa recién cuando alguien los encuentra. También andan perdidos el guardacárcel, un perrito, el pizzaiolo, el DJ, la moza y un ratón.</p></div>`;
    let sala = null, qrSvg = '', ws = null, vivo = true, previa = true, arranca = 0, contando = false;
    let mapa = null, E = { fase: 'lobby', llegaron: [] }, relojOff = 0, J = [], P = [], N = [], pafs = [];
    const enviar = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
    let cfg = { nivel: 4, premios: 5, premio: 'Cerveza gratis' }; try { cfg = { ...cfg, ...JSON.parse(localStorage.getItem('lb_cfg') || '{}') }; } catch (_) { /* nada */ }
    const mandarCfg = () => { try { localStorage.setItem('lb_cfg', JSON.stringify(cfg)); } catch (_) { /* nada */ } enviar({ t: 'config', ...cfg }); };
    const verCfg = () => { if (!$('#lb-nivel')) return; if (document.activeElement !== $('#lb-nivel')) $('#lb-nivel').value = String(cfg.nivel); if (document.activeElement !== $('#lb-np')) $('#lb-np').value = String(cfg.premios); if (document.activeElement !== $('#lb-premio')) $('#lb-premio').value = cfg.premio; };
    if ($('#lb-nivel')) {
      verCfg();
      $('#lb-nivel').onchange = (e) => { if (E.fase === 'carrera' && !confirm('Hay una carrera en curso. El mapa nuevo se usa en la próxima. ¿Seguir?')) { verCfg(); return; } cfg.nivel = Number(e.target.value); mandarCfg(); };
      $('#lb-np').onchange = (e) => { cfg.premios = Number(e.target.value); mandarCfg(); };
      $('#lb-premio').onchange = (e) => { cfg.premio = e.target.value.trim() || 'Cerveza gratis'; mandarCfg(); };
    }
    const conectar = () => {
      let guardada = ''; try { guardada = sessionStorage.getItem('lb_sala') || ''; } catch (_) { /* nada */ }
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/laberinto?rol=tv&token=${encodeURIComponent(S.token)}&sala=${guardada}`);
      ws.onopen = () => { if (control) mandarCfg(); };
      ws.onmessage = async (e) => {
        let m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (m.t === 'sala') { sala = m.codigo; try { sessionStorage.setItem('lb_sala', sala); } catch (_) { /* nada */ }
          try { const q = await api('/api/laberinto/qr?sala=' + sala); qrSvg = q.qr; } catch (_) { /* nada */ } $('#lb-sub').textContent = `Sala ${sala} · escaneá el QR con el celular`; pintar(); }
        else if (m.t === 'mapa') { mapa = m; fondo = null; }
        else if (m.t === 'estado') { const antes = E.fase; E = m; if (m.cfg) { cfg = m.cfg; verCfg(); } relojOff = m.ahora - Date.now(); E._fin = m.fin != null ? Date.now() + m.fin : null; E._cuenta = Date.now() + (m.cuenta || 0);
          if (m.fase !== 'lobby' && previa) previa = false; if (antes !== m.fase || m.fase !== 'carrera') pintar(); else pintarLlegadas(); if (m.fase === 'fin' && antes !== 'fin') confeti(); }
        else if (m.t === 'jug') { J = m.lista; contar(); if (E.fase === 'lobby' && !previa) pintarLobby(); else if (previa) pintar(); botones(); }
        else if (m.t === 'pos') { P = m.j; N = m.n || []; }
        else if (m.t === 'caido') { if (mapa) (mapa.caidos = mapa.caidos || []).push(m.c); }
        else if (m.t === 'paf') pafs.push({ x: m.x, y: m.y, t: performance.now() });
        else if (m.t === 'premio') { if (mapa && mapa.premios[m.i]) mapa.premios[m.i][2] = 1; pafs.push({ x: m.x, y: m.y, t: performance.now(), txt: '🍺 ' + m.nombre }); }
      };
      ws.onclose = () => { if (vivo) { $('#lb-sub').textContent = 'Reconectando…'; setTimeout(conectar, 1500); } };
    };
    const filasFinal = () => {
      const ll = E.llegaron || [], g = (E.premios && E.premios.ganadores) || [];
      const f = ll.map((x) => ({ puesto: ['🥇', '🥈', '🥉'][x.puesto - 1] || x.puesto + '.º', nombre: x.nombre, tiempo: fmt(x.ms), n: x.premios || 0 }));
      for (const x of g) if (!ll.some((l) => l.id === x.id)) f.push({ puesto: '—', nombre: x.nombre, tiempo: 'no llegó', n: x.n });
      return f;
    };
    const fmt = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const contar = () => { const el = $('#lb-n'); if (el) el.textContent = J.filter((j) => j.conectado).length; };
    const pintar = () => {
      const w = $('#lb-wrap'); if (!w) return;
      if (previa) { w.innerHTML = `<div class="pz-esc">${escenaPrevia({ juego: 'laberinto', texto: 'Sos un pizzaiolo con la pizza en la pala, en primera persona. Encontrá el horno antes que nadie. Si te cruzás a otro en un pasillo… ¡palazo!', qr: qrSvg,
        extra: `<p class="pg-cod">👥 ${J.length} en la salida · Sala <b>${esc(sala || '…')}</b></p>` })}</div>`; botones(); return; }
      w.innerHTML = `<div class="lb-arena" id="lb-arena">
          <div class="lb-lado">
            <div class="lb-dato"><small>Jugando</small><b id="lb-n">0</b></div>
            <div class="lb-dato"><small>Tiempo</small><b id="lb-reloj">0:00</b></div>
            <div class="lb-dato"><small>Llegaron al horno</small><b id="lb-ll">0</b></div>
            <div class="lb-dato" id="lb-pd"><small id="lb-pt">Premios escondidos</small><b id="lb-pq">0</b></div>
            <div id="lb-podio" class="lb-podio"></div>
          </div>
          <div class="lb-mapa"><canvas id="lb-cv" width="900" height="900" aria-label="Mapa del laberinto con los jugadores"></canvas><div class="lb-over" id="lb-over"></div></div>
        </div>`;
      contar(); pintarLlegadas(); pintarOver(); botones();
    };
    const pintarLlegadas = () => {
      const ll = E.llegaron || []; const n = $('#lb-ll'); if (n) n.textContent = ll.length;
      const pr = E.premios || { total: 0, quedan: 0, ganadores: [] };
      if ($('#lb-pd')) { $('#lb-pd').hidden = !pr.total; $('#lb-pt').textContent = `🍺 ${(mapa && mapa.premio) || 'Premios'} · quedan`; $('#lb-pq').textContent = `${pr.quedan} de ${pr.total}`; }
      const p = $('#lb-podio'); if (p) p.innerHTML = (ll.length ? ll.slice(0, 5).map((x, i) => `<div><span>${['🥇', '🥈', '🥉', '4.º', '5.º'][i]}</span><b>${esc(x.nombre)}</b><em>${fmt(x.ms)}${x.premios ? ' · ' + '🍺'.repeat(Math.min(5, x.premios)) : ''}</em></div>`).join('') : '<p>El primero que llegue al horno 🔥 gana.</p>')
        + (pr.ganadores.length ? `<p class="lb-pg">🍺 Encontraron premio: ${pr.ganadores.map((g) => `${esc(g.nombre)}${g.n > 1 ? ' ×' + g.n : ''}`).join(', ')}</p>` : '');
    };
    const pintarLobby = () => { const o = $('#lb-over'); if (o && E.fase === 'lobby') pintarOver(); };
    const pintarOver = () => {
      const o = $('#lb-over'); if (!o) return; let h = '';
      if (E.fase === 'lobby') h = `<div class="lb-lobby"><div class="lb-qr">${qrSvg}</div><h2>¡A la salida!</h2><p>Escaneá el QR, poné tu nombre y esperá la largada.</p>
          <div class="lb-nombres">${J.map((j) => `<span class="${j.conectado ? '' : 'off'}">${esc(j.nombre)}</span>`).join('') || '<em>Esperando pizzaiolos…</em>'}</div>
          <p class="pg-cod">Sala <b>${esc(sala || '…')}</b>${control ? ' · cuando estén, tocá <b>🍕 Largar carrera</b>' : ''}</p></div>`;
      else if (E.fase === 'cuenta') h = '<div class="lb-cuenta" id="lb-cnt">3</div>';
      else if (E.fase === 'fin') { const ll = E.llegaron || [];
        h = `<div class="lb-res"><div class="gh-trofeo">🏆</div><h2>${ll[0] ? `¡Ganó ${esc(ll[0].nombre)}!` : 'Nadie llegó al horno'}</h2>
          ${filasFinal().length ? `<div class="lb-tabla"><table><thead><tr><th>Puesto</th><th>Jugador</th><th>Tiempo</th><th>${esc((mapa && mapa.premio) || 'Premios')}</th></tr></thead><tbody>${filasFinal().map((f) => `<tr><td>${f.puesto}</td><td>${esc(f.nombre)}</td><td>${f.tiempo}</td><td>${f.n ? '🍺'.repeat(Math.min(f.n, 5)) + (f.n > 1 ? ' ×' + f.n : '') : '—'}</td></tr>`).join('')}</tbody></table></div>` : ''}
          ${control ? '<div class="pg-fin-acc"><button class="bv-btn" id="lb-rev">🔁 Revancha (otro laberinto)</button><button class="bv-btn" id="lb-otros">👥 Que jueguen otros</button></div>' : ''}</div>`; }
      o.innerHTML = h; o.className = 'lb-over' + (h ? ' on' : '');
      if ($('#lb-rev')) $('#lb-rev').onclick = () => enviar({ t: 'largar' });
      if ($('#lb-otros')) $('#lb-otros').onclick = () => enviar({ t: 'liberar' });
    };
    // ---- mapa ----
    let fondo = null, raf = 0;
    const armarFondo = (L) => {
      const c = document.createElement('canvas'); c.width = c.height = 900; const g = c.getContext('2d'), k = 900 / L.n;
      g.fillStyle = '#2b1a12'; g.fillRect(0, 0, 900, 900);
      for (let y = 0; y < L.n; y++) for (let x = 0; x < L.n; x++) if (L.filas[y][x] === '#') { g.fillStyle = (x + y) % 2 ? '#b4482b' : '#a94025'; g.fillRect(x * k, y * k, k + .5, k + .5); }
      g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < L.n; y++) for (let x = 0; x < L.n; x++) if (L.filas[y][x] === '#' && y + 1 < L.n && L.filas[y + 1][x] !== '#') g.fillRect(x * k, (y + 1) * k, k, k * .25);
      g.fillStyle = '#2f8f3c'; g.fillRect(k, k, k, k); g.fillStyle = '#fff'; g.font = `bold ${k * .6}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('S', k * 1.5, k * 1.55);
      return c;
    };
    const dibujar = (t) => {
      if (!vivo) return; raf = requestAnimationFrame(dibujar);
      const cv = $('#lb-cv'); if (!cv || !mapa) return;
      if (!fondo) fondo = armarFondo(mapa);
      const g = cv.getContext('2d'), k = 900 / mapa.n; g.drawImage(fondo, 0, 0);
      // horno con brillo
      const hx = mapa.horno.x * k, hy = mapa.horno.y * k, pul = 1 + Math.sin(t / 250) * .15;
      const gr = g.createRadialGradient(hx, hy, 2, hx, hy, k * 2.6 * pul); gr.addColorStop(0, 'rgba(255,200,80,.85)'); gr.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = gr; g.fillRect(hx - k * 3, hy - k * 3, k * 6, k * 6);
      g.font = `${k * 1.5}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🔥', hx, hy);
      // premios: se ven en el mapa recién cuando alguien los encontró (al final, todos)
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const [x, y, tom] of mapa.premios || []) { if (!tom && E.fase !== 'fin') continue; g.globalAlpha = tom ? 1 : .55; g.font = `${Math.min(k * 1.1, 30)}px sans-serif`; g.fillText('🍺', x * k, y * k); g.globalAlpha = 1; }
      // personajes perdidos y lo que se les cayó
      g.font = `${Math.min(k * .5, 12)}px sans-serif`;
      for (const [x, y, tipo] of mapa.caidos || []) g.fillText({ botella: '🍾', vinilo: '💿', bandeja: '🍽️' }[tipo] || '•', x * k, y * k);
      g.font = `${Math.min(k * .9, 22)}px sans-serif`;
      for (const [tipo, x, y, , f] of N) { g.globalAlpha = f & 1 ? .5 : 1; g.fillText(['👮', '🐶', '👨‍🍳', '🎧', '💁', '🐭'][tipo] || '•', x * k, y * k); g.globalAlpha = 1; }
      // jugadores: punto con su color y su nombre
      const rad = Math.min(k * .42, 11), quien = new Map(J.map((j) => [j.id, j]));
      for (const [id, x, y, , st, ll] of P) { if (ll) continue; const j = quien.get(id) || { nombre: '', c: '#f6ede3' };
        g.beginPath(); g.arc(x * k, y * k, rad, 0, 7); g.fillStyle = j.c; g.fill(); g.lineWidth = st ? 4 : 2; g.strokeStyle = st ? '#ffcf3f' : '#fff'; g.stroke();
        if (j.nombre) { g.font = '800 15px Nunito, sans-serif'; const tw = g.measureText(j.nombre).width, ty = y * k - rad - 11; g.fillStyle = 'rgba(13,9,9,.78)'; g.fillRect(x * k - tw / 2 - 5, ty - 9, tw + 10, 18); g.fillStyle = '#fff'; g.fillText(j.nombre, x * k, ty + 1); } }
      pafs = pafs.filter((p) => t - p.t < (p.txt ? 2200 : 900));
      for (const p of pafs) { if (p.txt) { const a = (t - p.t) / 2200; g.globalAlpha = 1 - a * a; g.font = '900 22px Nunito, sans-serif'; g.lineWidth = 4; g.strokeStyle = '#141010'; g.fillStyle = '#f5c232'; g.strokeText(p.txt, p.x * k, p.y * k - k - a * 30); g.fillText(p.txt, p.x * k, p.y * k - k - a * 30); g.globalAlpha = 1; continue; }
        const a = (t - p.t) / 900; g.globalAlpha = 1 - a; g.font = `bold ${k * (1.2 + a)}px "Lilita One", sans-serif`; g.fillStyle = '#ffcf3f'; g.strokeStyle = '#8e1a13'; g.lineWidth = 3; g.strokeText('¡PAF!', p.x * k, p.y * k - k * (1 + a * 1.5)); g.fillText('¡PAF!', p.x * k, p.y * k - k * (1 + a * 1.5)); g.globalAlpha = 1; }
      const r = $('#lb-reloj'); if (r) r.textContent = E.fase === 'carrera' && E.inicio ? fmt(Date.now() + relojOff - E.inicio) + (E._fin ? ` · cierra en ${Math.ceil(Math.max(0, E._fin - Date.now()) / 1000)} s` : '') : E.fase === 'fin' && E.llegaron && E.llegaron[0] ? fmt(E.llegaron[0].ms) : '0:00';
      if (E.fase === 'cuenta') { const c = $('#lb-cnt'); if (c) { const n = Math.ceil(Math.max(0, E._cuenta - Date.now() - 500) / 1000); c.textContent = n || '¡YA!'; } }
    };
    const confeti = () => { const o = $('#lb-over'); if (!o) return; for (let i = 0; i < 90; i++) { const p = document.createElement('i'); p.className = 'pg-cf'; p.style.left = Math.random() * 100 + '%'; p.style.background = ['#c8281e', '#ffcf3f', '#2f8f3c', '#fff', '#ff8a1f'][i % 5];
      p.style.animationDelay = Math.random() * 1.2 + 's'; p.style.animationDuration = 2 + Math.random() * 1.8 + 's'; o.appendChild(p); setTimeout(() => p.remove(), 4500); } };
    // ---- botones ----
    const botones = () => {
      if (!$('#lb-ini')) return;
      $('#lb-ini').hidden = !previa || contando;
      $('#lb-go').hidden = previa || E.fase !== 'lobby'; $('#lb-go').disabled = !J.length;
      $('#lb-fin').hidden = E.fase !== 'carrera' && E.fase !== 'cuenta';
    };
    if ($('#lb-ini')) {
      $('#lb-ini').onclick = () => { arranca = Date.now() + 10000; contando = true; botones();
        conteoDiez(arranca, { titulo: '¡Arranca el Laberinto del Pizzaiolo!', alTerminar: () => { contando = false; if (!vivo) return; previa = false; pintar(); } }); };
      $('#lb-go').onclick = () => enviar({ t: 'largar' });
      $('#lb-fin').onclick = () => enviar({ t: 'terminar' });
    }
    $('#lb-nuevo').onclick = () => { if (E.fase === 'carrera' && !confirm('Hay una carrera en curso. ¿Cambiar de laberinto igual?')) return; enviar({ t: 'nuevo' }); };
    $('#lb-lib').onclick = () => { if (confirm('¿Sacar a todos los jugadores de la sala?')) enviar({ t: 'liberar' }); };
    $('#lb-tv').onclick = () => { document.body.classList.toggle('tv'); $('#lb-tv').textContent = document.body.classList.contains('tv') ? '✕ Salir' : '📺 Modo TV';
      try { if (document.body.classList.contains('tv')) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); else document.fullscreenElement && document.exitFullscreen(); } catch (_) { /* nada */ } };
    pintar(); conectar(); raf = requestAnimationFrame(dibujar);
    const vigia = setInterval(() => { if (!location.hash.startsWith('#/laberinto')) VIEWS.laberinto._fin(); }, 500);
    VIEWS.laberinto._fin = () => { vivo = false; document.querySelectorAll('.cd10').forEach((x) => x.remove()); clearInterval(vigia); cancelAnimationFrame(raf); document.body.classList.remove('tv'); try { ws && ws.close(); } catch (_) { /* nada */ } VIEWS.laberinto._fin = null; };
  };

  // ---------- Juegos: Gran Premio Delivery (carrera F1 de delivery; cada uno maneja en su celu, la TV muestra pista, tiempos y cámara EN VIVO) ----------
  const cargarScript = (src) => new Promise((ok, mal) => { if (document.querySelector(`script[data-src="${src}"]`)) return ok(); const sc = document.createElement('script'); sc.src = src; sc.dataset.src = src; sc.onload = ok; sc.onerror = () => mal(new Error('No se pudo cargar ' + src)); document.head.appendChild(sc); });
  // ---------- POS propio (public/pos.js se carga al entrar) ----------
  for (const v of ['reservas', 'cartas', 'canillas', 'presupuestos', 'reseteo', 'salon', 'mostrador', 'delivery', 'online', 'cocina', 'caja', 'cuentas', 'ventas', 'pos-config']) {
    VIEWS[v] = async (main) => {
      await cargarScript('/pos.js?v=18');
      window.POS.init({ api, $, $$, esc, toast, modal, closeModal, puede, S, fmtFecha, descargarCSV, hoyISO });
      return window.POS.vistas[v](main);
    };
  }
  VIEWS.karts = async (main) => {
    if (VIEWS.karts._fin) VIEWS.karts._fin();
    await cargarScript('/kart-pistas.js?v=5'); await cargarScript('/kart-motor.js?v=6');
    const KP = window.KartPistas, control = puede('juegosControl');
    main.innerHTML = `<div class="pz gp">
      <div class="pz-top"><div class="pz-marca"><img src="/gato.png" alt=""><div><h1>Gran Premio Delivery</h1><p id="gp-sub">Conectando…</p></div></div>
        <div class="pz-acc">${control ? `<label class="pg-obj">Pista <select id="gp-pista">${KP.listar().map((p) => `<option value="${p.id}">${p.id} · ${esc(p.nombre)} (${p.dificultad})</option>`).join('')}</select></label>
          <label class="pg-obj">Vueltas <select id="gp-vueltas">${[1, 2, 3, 4, 5, 6].map((n) => `<option>${n}</option>`).join('')}</select></label>
          <label class="pg-obj">🍺 en pista <select id="gp-np">${Array.from({ length: 11 }, (_, i) => `<option>${i}</option>`).join('')}</select></label>
          <label class="pg-obj">Premio <input id="gp-premio" maxlength="30" size="12"></label>
          <label class="pg-obj"><input type="checkbox" id="gp-gan"> También al ganador</label>
          <label class="pg-obj" title="Premio a la vuelta más rápida"><input type="checkbox" id="gp-ms"> ⚡ Max Speed</label>
          <label class="pg-obj" title="Premio al que estuvo más tiempo fuera de pista"><input type="checkbox" id="gp-fp"> 🌾 Fuera de Pista</label>
          <label class="pg-obj" title="Cada auto tiene que parar una vez en boxes para poder terminar"><input type="checkbox" id="gp-box"> 🔧 Boxes obligatorio</label>
          <button class="bv-btn pz-ini" id="gp-ini">▶ Iniciar juego</button><button class="bv-btn pz-ini" id="gp-go" hidden>🚦 Largar carrera</button><button class="bv-btn" id="gp-fin" hidden>⏹ Terminar</button>` : ''}
          <button class="bv-btn" id="gp-lib">🔓 Liberar</button><button class="bv-btn" id="gp-tv">📺 Modo TV</button></div></div>
      <div id="gp-wrap"></div></div>`;
    let sala = null, qrSvg = '', ws = null, vivo = true, previa = true, contando = false;
    let P = null, pistaId = 0, cajas = [], cajasOff = new Set(), cervezas = [], peligros = [], E = { fase: 'lobby', ranking: [] }, J = [], relojOff = 0, premioTxt = 'Cerveza gratis', vueltas = 3;
    const autos = new Map();   // id → interpolación
    const eventos = [];        // últimas jugadas
    let camId = null, camDesde = 0, camTexto = '', camTipo = '', camTextoHasta = 0, R = null, flashEsp = null;
    let cfg = { pista: 1, vueltas: 3, premios: 3, premio: 'Cerveza gratis', ganador: true, maxSpeed: true, fueraPista: true }; try { cfg = { ...cfg, ...JSON.parse(localStorage.getItem('gp_cfg') || '{}') }; } catch (_) { /* nada */ }
    const enviar = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
    const mandarCfg = () => { try { localStorage.setItem('gp_cfg', JSON.stringify(cfg)); } catch (_) { /* nada */ } enviar({ t: 'config', ...cfg }); };
    const verCfg = () => { if (!$('#gp-pista')) return; const f = (id, v) => { const el = $(id); if (el && document.activeElement !== el) { if (el.type === 'checkbox') el.checked = !!v; else el.value = String(v); } };
      f('#gp-pista', cfg.pista); f('#gp-vueltas', cfg.vueltas); f('#gp-np', cfg.premios); f('#gp-premio', cfg.premio); f('#gp-gan', cfg.ganador); f('#gp-ms', cfg.maxSpeed !== false); f('#gp-fp', cfg.fueraPista !== false); f('#gp-box', cfg.boxes !== false); };
    if ($('#gp-pista')) {
      verCfg();
      $('#gp-pista').onchange = (e) => { cfg.pista = Number(e.target.value); mandarCfg(); };
      $('#gp-vueltas').onchange = (e) => { cfg.vueltas = Number(e.target.value); mandarCfg(); };
      $('#gp-np').onchange = (e) => { cfg.premios = Number(e.target.value); mandarCfg(); };
      $('#gp-premio').onchange = (e) => { cfg.premio = e.target.value.trim() || 'Cerveza gratis'; mandarCfg(); };
      $('#gp-gan').onchange = (e) => { cfg.ganador = e.target.checked; mandarCfg(); };
      $('#gp-ms').onchange = (e) => { cfg.maxSpeed = e.target.checked; mandarCfg(); };
      $('#gp-fp').onchange = (e) => { cfg.fueraPista = e.target.checked; mandarCfg(); };
      $('#gp-box').onchange = (e) => { cfg.boxes = e.target.checked; mandarCfg(); };
    }
    const fmt = (ms) => { const t = Math.max(0, ms) / 1000; return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`; };
    const delta = (a, b) => { const L = P.largo; let d = (b - a) % L; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; };
    const conectar = () => {
      let guardada = ''; try { guardada = sessionStorage.getItem('gp_sala') || ''; } catch (_) { /* nada */ }
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/karts?rol=tv&token=${encodeURIComponent(S.token)}&sala=${guardada}`);
      ws.onopen = () => { if (control) mandarCfg(); };
      ws.onmessage = async (e) => {
        let m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (m.t === 'sala') { sala = m.codigo; try { sessionStorage.setItem('gp_sala', sala); } catch (_) { /* nada */ }
          try { const q = await api('/api/karts/qr?sala=' + sala); qrSvg = q.qr; } catch (_) { /* nada */ } $('#gp-sub').textContent = `Sala ${sala} · escaneá el QR con el celular`; pintar(); }
        else if (m.t === 'pista') { if (m.id !== pistaId) { pistaId = m.id; P = KP.construir(m.id); R = KartMotor.crear(P); fondo = null; } cajas = m.cajas; cervezas = m.cervezas; premioTxt = m.premio; vueltas = m.vueltas; if (!previa) pintar(); }
        else if (m.t === 'cajas') cajasOff = new Set(m.off);
        else if (m.t === 'estado') { const antes = E.fase; E = m; E._recibido = Date.now(); relojOff = m.ahora - Date.now(); E._cuenta = Date.now() + (m.cuenta || 0); if (m.cfg) { cfg = m.cfg; verCfg(); }
          if (m.fase !== 'lobby' && previa) previa = false;
          if (antes !== m.fase) { pintar(); if (m.fase === 'fin') confeti(); } else { torre(); botones(); } }
        else if (m.t === 'jug') { J = m.lista; if (previa) pintar(); else if (E.fase === 'lobby') over(); botones(); }
        else if (m.t === 'pos') { const ahora = performance.now();
          for (const [id, ps, px, pv, pg, fl, pl] of m.a) { const o = autos.get(id) || { s1: ps, x1: px, t1: ahora }; autos.set(id, { s0: o.s1, x0: o.x1, t0: o.t1, s1: ps, x1: px, t1: ahora, v: pv, giro: pg, flags: fl, lap: pl }); }
          for (const id of [...autos.keys()]) if (!m.a.some((a) => a[0] === id)) autos.delete(id);
          peligros = m.o; }
        else if (m.t === 'cerveza') { if (cervezas[m.i]) cervezas[m.i][2] = 1; }
        else if (m.t === 'evento') {
          eventos.unshift({ txt: m.txt, t: Date.now() }); eventos.length = Math.min(eventos.length, 6); jugadas();
          // la cámara EN VIVO salta a la jugada (si no acaba de cambiar)
          if (m.id && autos.has(m.id) && (Date.now() - camDesde > 2200 || m.tipo === 'llegada' || m.tipo === 'final' || m.tipo === 'record')) { camId = m.id; camDesde = Date.now(); }
          if (m.id && camId === m.id) { camTexto = m.txt; camTipo = m.tipo; camTextoHasta = Date.now() + 4000; }
          if (m.tipo === 'record' || m.tipo === 'pasto') { flashEsp = { tipo: m.tipo === 'record' ? 'ms' : 'fp', hasta: Date.now() + 3500 }; especialesTv(); }
        }
      };
      ws.onclose = () => { if (vivo) { $('#gp-sub').textContent = 'Reconectando…'; setTimeout(conectar, 1500); } };
    };
    const nombreDe = (id) => (J.find((j) => j.id === id) || {}).nombre || '';
    const colorDe = (id) => (J.find((j) => j.id === id) || {}).c || '#888';
    const modeloDe = (id) => (J.find((j) => j.id === id) || {}).m || 'f1';
    const pintar = () => {
      const w = $('#gp-wrap'); if (!w) return;
      if (previa) { w.innerHTML = `<div class="pz-esc">${escenaPrevia({ juego: 'karts', texto: 'Carrera de autos de delivery al estilo Fórmula 1. Cada uno maneja desde su celular: agarrá cajas de pizza para tener turbo, aceite de oliva, bolas de muzza y escudo. ¡El primero en llevar la pizza a la meta gana!', qr: qrSvg,
        extra: `<p class="pg-cod">🏎️ ${J.length} en la grilla · Sala <b>${esc(sala || '…')}</b></p>` })}</div>`; botones(); return; }
      w.innerHTML = `<div class="gp-arena">
          <div class="gp-pantalla">
            <div class="gp-vivo"><canvas id="gp-cam" width="1280" height="720" aria-label="Cámara en vivo de un jugador"></canvas><div class="gp-vivo-tag">● EN VIVO</div><div class="gp-cam-nom" id="gp-cam-nom"></div><div class="gp-cam-txt" id="gp-cam-txt"></div></div>
            <div class="gp-torre" id="gp-torre"></div>
            <div class="lb-over" id="gp-over"></div>
          </div>
          <div class="gp-lado">
            <div class="gp-mapa"><canvas id="gp-cv" width="1000" height="640" aria-label="Plano de la pista con los autos"></canvas></div>
            <div class="gp-datos"><div><small>Pista</small><b id="gp-pn">${esc(P ? P.nombre : '')}</b></div><div><small>Tiempo</small><b id="gp-reloj">0:00.0</b></div><div><small>🍺 en pista</small><b id="gp-cerv">0</b></div></div>
            <div class="gp-esp" id="gp-esp"></div>
            <div class="gp-jug" id="gp-jug"></div>
          </div></div>`;
      torre(); over(); jugadas(); botones();
    };
    const torre = () => {
      const el = $('#gp-torre'); if (!el) return; const rk = E.ranking || [], esp = E.especiales || {};
      el.innerHTML = `<div class="gp-torre-tit">${E.fase === 'fin' ? 'RESULTADO' : `VUELTA ${Math.max(1, Math.min(vueltas, (rk[0] || {}).vuelta || 1))}/${vueltas}`}</div>` + (rk.length ? rk.map((r) => {
        const a = autos.get(r.id), fl = a ? a.flags : 0;
        return `<div class="gp-fila ${r.puesto === 1 ? 'p1' : ''}"><span class="gp-p">${r.puesto}</span><i style="background:${esc(r.c)}"></i><b>${esc(r.nombre)}</b>
          <em>${r.llego != null ? fmt(r.llego) : r.puesto === 1 ? 'LÍDER' : r.dif != null ? `+${r.dif.toFixed(1)}s` : `V${r.vuelta}`}</em><span class="gp-ic">${esp.maxSpeed && esp.maxSpeed.id === r.id ? '<u class="gp-vr" title="Vuelta más rápida">⚡</u>' : ''}${esp.fueraPista && esp.fueraPista.id === r.id ? '<u title="Más tiempo fuera de pista">🌾</u>' : ''}${(E.cfg || cfg).boxes !== false ? (r.pit ? '<u title="Ya paró en boxes">🔧</u>' : '') : ''}${fl & 4 ? '🔥' : ''}${fl & 1 ? '🛡️' : ''}${fl & 2 ? '💫' : ''}${r.llego != null ? '🏁' : ''}${'🍺'.repeat(r.cervezas || 0)}</span></div>`; }).join('') : '<p class="muted" style="padding:10px">Esperando pilotos…</p>');
      const c = $('#gp-cerv'); if (c) c.textContent = E.cervezas ? `${E.cervezas.quedan} de ${E.cervezas.total}` : '0';
      especialesTv();
    };
    // premios especiales en vivo: vuelta más rápida (Max Speed) y más tiempo fuera de pista
    const especialesTv = () => {
      const el = $('#gp-esp'); if (!el) return; const e = E.especiales || {}, c = E.cfg || cfg, fl = flashEsp && Date.now() < flashEsp.hasta ? flashEsp.tipo : '';
      const tarjeta = (k, ico, tit, d, val, vacio) => `<div class="gp-esp-c ${k} ${fl === k ? 'flash' : ''}"><small>${ico} ${tit}${c[k === 'ms' ? 'maxSpeed' : 'fueraPista'] === false ? '' : ` · ${esc(premioTxt)}`}</small>${d ? `<b><i style="background:${esc(d.c)}"></i>${esc(d.nombre)}</b><em>${val}</em>` : `<span>${vacio}</span>`}</div>`;
      el.innerHTML = tarjeta('ms', '⚡', 'MAX SPEED', e.maxSpeed, e.maxSpeed ? `${fmt(e.maxSpeed.ms)} · vuelta ${e.maxSpeed.vuelta}` : '', 'Nadie cerró una vuelta todavía')
        + tarjeta('fp', '🌾', 'FUERA DE PISTA', e.fueraPista, e.fueraPista ? `${(e.fueraPista.ms / 1000).toFixed(1)} s en el pasto` : '', 'Todos en la pista… por ahora');
      if (fl) setTimeout(() => { if (flashEsp && Date.now() >= flashEsp.hasta) { flashEsp = null; especialesTv(); } }, 3600);
    };
    const jugadas = () => { const el = $('#gp-jug'); if (el) el.innerHTML = eventos.map((e) => `<div>${esc(e.txt)}</div>`).join('') || '<div class="muted">Acá aparecen las jugadas de la carrera.</div>'; };
    const over = () => {
      const o = $('#gp-over'); if (!o) return; let h = '';
      if (E.fase === 'lobby') h = `<div class="lb-lobby"><div class="lb-qr">${qrSvg}</div><h2>¡A la grilla!</h2><p>Escaneá el QR, poné tu nombre y esperá la largada. ${esc(P ? P.nombre : '')} · ${vueltas} ${vueltas === 1 ? 'vuelta' : 'vueltas'}.</p>
          <div class="lb-nombres">${J.map((j) => `<span class="${j.conectado ? '' : 'off'}" style="border-left:6px solid ${esc(j.c)}">${esc(j.nombre)}</span>`).join('') || '<em>Esperando pilotos…</em>'}</div>
          <p class="pg-cod">Sala <b>${esc(sala || '…')}</b>${control ? ' · cuando estén, tocá <b>🚦 Largar carrera</b>' : ''}</p></div>`;
      else if (E.fase === 'cuenta') h = '<div class="semaforo-tv"><i></i><i></i><i></i><i></i><i></i></div>';
      else if (E.fase === 'fin') { const rk = E.ranking || [], g = rk[0];
        h = `<div class="lb-res"><div class="gh-trofeo">🏆</div><h2>${g && g.llego != null ? `¡Ganó ${esc(g.nombre)}!` : 'Carrera terminada'}</h2>
          ${(() => { const ms = rk.find((x) => x.ms), fp = rk.find((x) => x.fp); return ms || fp ? `<div class="gp-esp-fin">${ms ? `<span class="ms">⚡ Max Speed: <b>${esc(ms.nombre)}</b> ${fmt(ms.mejor)} → ${esc(premioTxt)}</span>` : ''}${fp ? `<span class="fp">🌾 Fuera de Pista: <b>${esc(fp.nombre)}</b> ${(fp.fuera / 1000).toFixed(1)} s → ${esc(premioTxt)}</span>` : ''}</div>` : ''; })()}
          <div class="lb-top">${rk.slice(0, 3).map((x, i) => `<div class="p${i + 1}"><span>${['🥇', '🥈', '🥉'][i]}</span><b>${esc(x.nombre)}</b><em>${x.llego != null ? fmt(x.llego) : `vuelta ${x.vuelta}`}</em></div>`).join('')}</div>
          <div class="lb-tabla"><table><thead><tr><th>Puesto</th><th>Piloto</th><th>Tiempo</th><th>Mejor vuelta</th><th>Fuera de pista</th><th>${esc(premioTxt)}</th></tr></thead><tbody>${rk.map((x) => `<tr><td>${x.puesto}.º</td><td>${esc(x.nombre)}</td><td>${x.llego != null ? fmt(x.llego) : `no llegó (vuelta ${x.vuelta})`}</td><td class="${x.ms ? 'gp-mor' : ''}">${x.mejor ? fmt(x.mejor) : '—'}</td><td>${x.fuera >= 100 ? (x.fuera / 1000).toFixed(1) + ' s' : '—'}</td><td>${x.gana ? '🏆 ' : ''}${x.ms ? '⚡ ' : ''}${x.fp ? '🌾 ' : ''}${'🍺'.repeat(x.cervezas || 0)}${!x.gana && !x.cervezas && !x.ms && !x.fp ? '—' : ''}</td></tr>`).join('')}</tbody></table></div>
          ${control ? '<div class="pg-fin-acc"><button class="bv-btn" id="gp-rev">🔁 Revancha</button><button class="bv-btn" id="gp-otros">👥 Que corran otros</button></div>' : ''}</div>`; }
      o.innerHTML = h; o.className = 'lb-over' + (h ? ' on' : '');
      if ($('#gp-rev')) $('#gp-rev').onclick = () => enviar({ t: 'largar' });
      if ($('#gp-otros')) $('#gp-otros').onclick = () => enviar({ t: 'liberar' });
    };
    // ---- plano ----
    let fondo = null, raf = 0, area = null;
    const armarFondo = () => {
      const c = document.createElement('canvas'); c.width = 1000; c.height = 640; const g = c.getContext('2d');
      g.fillStyle = '#3f8a3a'; g.fillRect(0, 0, 1000, 640); for (let k = 0; k < 900; k++) { g.fillStyle = k % 2 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.04)'; g.fillRect(Math.random() * 1000, Math.random() * 640, 6, 6); }
      const esc2 = Math.min(940 / P.ancho_plano, 580 / P.alto_plano), ox = (1000 - P.ancho_plano * esc2) / 2, oy = (640 - P.alto_plano * esc2) / 2;
      area = { esc: esc2, ox, oy };
      const pts = P.plano.map(([a, b]) => [ox + a * esc2, oy + b * esc2]);
      const camino = () => { g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); };
      g.lineJoin = 'round'; g.lineCap = 'round';
      camino(); g.strokeStyle = '#d9c9a0'; g.lineWidth = 46; g.stroke();
      camino(); g.setLineDash([10, 10]); g.strokeStyle = '#d8301f'; g.lineWidth = 34; g.stroke(); g.setLineDash([10, 10]); g.lineDashOffset = 10; g.strokeStyle = '#f6ede3'; g.stroke(); g.setLineDash([]);
      camino(); g.strokeStyle = '#4b4d53'; g.lineWidth = 28; g.stroke();
      // largada a cuadros
      const [a0, b0] = pts[0], [a1, b1] = pts[3], ang = Math.atan2(b1 - b0, a1 - a0);
      g.save(); g.translate(a0, b0); g.rotate(ang); for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#141010'; g.fillRect(j * 5 - 5, -15 + i * 5, 5, 5); } g.restore();
      g.font = '900 18px Nunito, sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 4; g.strokeText('LARGADA', a0 + 24, b0 + 6); g.fillText('LARGADA', a0 + 24, b0 + 6);
      return c;
    };
    const enPlano = (ps, px = 0) => { const L = P.largo, i = Math.floor(((ps % L) + L) % L / KP.SEG) % P.n, a = P.plano[i], b = P.plano[(i + 3) % P.n];
      const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1; return [area.ox + a[0] * area.esc - dy / n * px * 11, area.oy + a[1] * area.esc + dx / n * px * 11]; };
    const posAuto = (id, t) => { const o = autos.get(id); if (!o) return null; const k = Math.max(0, Math.min(1.2, (t - o.t0) / Math.max(1, o.t1 - o.t0))); return { s: o.s0 + delta(o.s0, o.s1) * k, x: o.x0 + (o.x1 - o.x0) * k, v: o.v, giro: o.giro, flags: o.flags }; };
    const elegirCamara = () => {
      const ids = [...autos.keys()].filter((id) => !((autos.get(id).flags || 0) & 8)); if (!ids.length) { camId = [...autos.keys()][0] || null; return; }
      // preferir a alguien con otro auto cerca (pelea), si no, al azar
      const peleas = ids.filter((id) => ids.some((o) => o !== id && Math.abs(delta(autos.get(id).s1, autos.get(o).s1)) < 1500));
      const pool = peleas.length && Math.random() < 0.7 ? peleas : ids;
      let nuevo = pool[Math.floor(Math.random() * pool.length)]; if (nuevo === camId && pool.length > 1) nuevo = pool[(pool.indexOf(nuevo) + 1) % pool.length];
      camId = nuevo; camDesde = Date.now();
    };
    const dibujar = () => {
      if (!vivo) return; raf = requestAnimationFrame(dibujar);
      if (!P) return; const t = performance.now() - 110;
      const cv = $('#gp-cv');
      if (cv) {
        if (!fondo) fondo = armarFondo();
        const g = cv.getContext('2d'); g.drawImage(fondo, 0, 0);
        g.font = '15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        for (const [id, cs, cx] of cajas) if (!cajasOff.has(id)) { const [a, b] = enPlano(cs, cx); g.fillStyle = '#f5c232'; g.fillRect(a - 3, b - 3, 6, 6); }
        for (const [cs, cx, tom] of cervezas) if (!tom) { const [a, b] = enPlano(cs, cx); g.fillText('🍺', a, b); }
        for (const [tipo, ps, px] of peligros) { const [a, b] = enPlano(ps, px); g.fillText(tipo === 'bola' ? '🧀' : '🫒', a, b); }
        const orden = (E.ranking || []).map((r) => r.id).reverse(), esp2 = E.especiales || {};
        for (const id of [...autos.keys()].sort((a, b) => orden.indexOf(a) - orden.indexOf(b))) {
          const p = posAuto(id, t); if (!p) continue; const [a, b] = enPlano(p.s, p.x), lider = (E.ranking || [])[0] && E.ranking[0].id === id;
          if (Math.abs(p.x) > 1.08 && E.fase === 'carrera') { g.beginPath(); g.arc(a, b, 15 + Math.sin(performance.now() / 120) * 3, 0, 7); g.fillStyle = 'rgba(255,170,60,.45)'; g.fill(); }
          if (esp2.maxSpeed && esp2.maxSpeed.id === id) { g.beginPath(); g.arc(a, b, 14, 0, 7); g.strokeStyle = '#b06cff'; g.lineWidth = 3; g.stroke(); }
          g.beginPath(); g.arc(a, b, id === camId ? 11 : 9, 0, 7); g.fillStyle = colorDe(id); g.fill(); g.lineWidth = id === camId ? 4 : 2; g.strokeStyle = id === camId ? '#ff2b1c' : '#fff'; g.stroke();
          const nom = (lider ? '👑 ' : '') + nombreDe(id); g.font = '800 15px Nunito, sans-serif'; const tw = g.measureText(nom).width;
          g.fillStyle = 'rgba(13,9,9,.78)'; g.fillRect(a - tw / 2 - 5, b - 30, tw + 10, 18); g.fillStyle = '#fff'; g.fillText(nom, a, b - 21); g.font = '15px sans-serif';
        }
      }
      // cámara EN VIVO
      const cam = $('#gp-cam');
      if (cam && R) {
        if (!camId || !autos.has(camId) || Date.now() - camDesde > 8000) elegirCamara();
        const g = cam.getContext('2d');
        if (camId) {
          const yo = posAuto(camId, t), otros = [];
          for (const id of autos.keys()) { if (id === camId) continue; const p = posAuto(id, t); otros.push({ ...p, color: colorDe(id), modelo: modeloDe(id), nombre: nombreDe(id) }); }
          const objs = [];
          for (const [id, cs, cx] of cajas) if (!cajasOff.has(id)) objs.push({ s: cs, x: cx, tipo: 'caja' });
          for (const [cs, cx, tom] of cervezas) if (!tom) objs.push({ s: cs, x: cx, tipo: 'cerveza' });
          for (const [tipo, ps, px] of peligros) objs.push({ s: ps, x: px, tipo });
          R.dibujar(g, cam.width, cam.height, { ...yo, color: colorDe(camId), modelo: modeloDe(camId), fx: { fuera: Math.abs(yo.x) > 1.08 && E.fase === 'carrera' } }, otros, objs);
          const r = (E.ranking || []).find((x) => x.id === camId);
          const nm = $('#gp-cam-nom'); const txt = `${r ? r.puesto + '.º · ' : ''}${nombreDe(camId)} · ${Math.round((yo.v || 0) * KP.KMH)} km/h`; if (nm.textContent !== txt) nm.textContent = txt;
          const ct = $('#gp-cam-txt'), mostrarTxt = Date.now() < camTextoHasta ? camTexto : ''; if (ct.textContent !== mostrarTxt) { ct.textContent = mostrarTxt; ct.style.display = mostrarTxt ? 'block' : 'none'; ct.classList.toggle('rec', camTipo === 'record'); }
        } else { g.fillStyle = '#141010'; g.fillRect(0, 0, cam.width, cam.height); g.fillStyle = '#f5c232'; g.font = '52px sans-serif'; g.textAlign = 'center'; g.fillText('Esperando pilotos…', cam.width / 2, cam.height / 2 + 18); }
      }
      const rel = $('#gp-reloj'); if (rel) rel.textContent = E.fase === 'carrera' && E.inicio ? fmt(Date.now() + relojOff - E.inicio) + (E.fin != null ? ` · cierra en ${Math.ceil(Math.max(0, E.fin - (Date.now() - (E._recibido || Date.now()))) / 1000)} s` : '') : '0:00.0';
      if (E.fase === 'cuenta') { const n = Math.ceil(Math.max(0, E._cuenta - Date.now()) / 1000), luces = 5 - n; document.querySelectorAll('.semaforo-tv i').forEach((el, i) => el.classList.toggle('on', i < luces)); }
    };
    const confeti = () => { const o = $('#gp-over'); if (!o) return; for (let i = 0; i < 90; i++) { const p = document.createElement('i'); p.className = 'pg-cf'; p.style.left = Math.random() * 100 + '%'; p.style.background = ['#c8281e', '#ffcf3f', '#2f8f3c', '#fff', '#141010'][i % 5];
      p.style.animationDelay = Math.random() * 1.2 + 's'; p.style.animationDuration = 2 + Math.random() * 1.8 + 's'; o.appendChild(p); setTimeout(() => p.remove(), 4500); } };
    const botones = () => {
      if (!$('#gp-ini')) return;
      $('#gp-ini').hidden = !previa || contando;
      $('#gp-go').hidden = previa || E.fase !== 'lobby'; $('#gp-go').disabled = !J.length;
      $('#gp-fin').hidden = E.fase !== 'carrera' && E.fase !== 'cuenta';
    };
    if ($('#gp-ini')) {
      $('#gp-ini').onclick = () => { contando = true; botones();
        conteoDiez(Date.now() + 10000, { titulo: '¡Arranca el Gran Premio Delivery!', alTerminar: () => { contando = false; if (!vivo) return; previa = false; pintar(); } }); };
      $('#gp-go').onclick = () => enviar({ t: 'largar' });
      $('#gp-fin').onclick = () => enviar({ t: 'terminar' });
    }
    $('#gp-lib').onclick = () => { if (confirm('¿Sacar a todos los pilotos de la sala?')) enviar({ t: 'liberar' }); };
    $('#gp-tv').onclick = () => { document.body.classList.toggle('tv'); $('#gp-tv').textContent = document.body.classList.contains('tv') ? '✕ Salir' : '📺 Modo TV';
      try { if (document.body.classList.contains('tv')) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); else document.fullscreenElement && document.exitFullscreen(); } catch (_) { /* nada */ } };
    pintar(); conectar(); raf = requestAnimationFrame(dibujar);
    const vigia = setInterval(() => { if (!location.hash.startsWith('#/karts')) VIEWS.karts._fin(); }, 500);
    VIEWS.karts._fin = () => { vivo = false; document.querySelectorAll('.cd10').forEach((x) => x.remove()); clearInterval(vigia); cancelAnimationFrame(raf); document.body.classList.remove('tv'); try { ws && ws.close(); } catch (_) { /* nada */ } VIEWS.karts._fin = null; };
  };

  VIEWS.pong = async (main) => {
    if (VIEWS.pong._fin) VIEWS.pong._fin();
    main.innerHTML = `<div class="pz pg">
      <div class="pz-top"><div class="pz-marca"><img src="/gato.png" alt=""><div><h1>Pong Pizza</h1><p id="pg-sub">Conectando la cancha…</p></div></div>
        <div class="pz-acc"><label class="pg-obj">A <select id="pg-obj"><option>3</option><option selected>5</option><option>7</option><option>10</option></select> puntos</label>
          ${puede('juegosControl') ? '<button class="bv-btn pz-ini" id="pg-ini">▶ Iniciar juego</button><button class="bv-btn" id="pg-fin" hidden>⏹ Terminar juego</button>' : ''}<button class="bv-btn" id="pg-lib">🔓 Liberar cancha</button><button class="bv-btn" id="pg-tv">📺 Modo TV</button></div></div>
      <div class="pg-cancha" id="pg-wrap"><canvas id="pg-c"></canvas><div class="pg-over" id="pg-over"></div></div>
      <p class="pg-ayuda">Probalo sin celulares: W / S mueven la pala roja y ↑ / ↓ la verde.</p></div>`;
    const cv = $('#pg-c'), ctx = cv.getContext('2d'), over = $('#pg-over');
    const W = 1600, H = 900, PW = 26, PH = 170, PX = 70, R = 30;
    let sala = null, qrSvg = '', link = '', ws = null, vivo = true;
    const J = { izq: null, der: null };
    let sesion = false, arranca = 0;
    const G = { fase: 'previa', izq: 0, der: 0, objetivo: 5, cuenta: 0, ultimoPunto: null, ganador: null, listos: { izq: false, der: false }, t: 0 };
    const pal = { izq: { y: H / 2, obj: H / 2 }, der: { y: H / 2, obj: H / 2 } };
    const bola = { x: W / 2, y: H / 2, vx: 0, vy: 0, rot: 0, vel: 0 };
    const teclas = {};
    const ambos = () => J.izq && J.izq.conectado && J.der && J.der.conectado;
    const nombre = (l) => (J[l] ? J[l].nombre : l === 'izq' ? 'Rojo' : 'Verde');
    const enviar = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
    const estado = () => enviar({ t: 'estado', restante: G.fase === 'conteo10' ? Math.max(0, arranca - Date.now()) : 0, fase: G.fase, izq: G.izq, der: G.der, objetivo: G.objetivo, cuenta: G.cuenta, ultimoPunto: G.ultimoPunto, ganador: G.ganador, listos: G.listos, nombres: { izq: J.izq && J.izq.nombre, der: J.der && J.der.nombre } });
    const vibrar = (lado, ms) => enviar({ t: 'vibrar', lado, ms });

    // ---- conexión ----
    const conectar = () => {
      let guardada = ''; try { guardada = sessionStorage.getItem('pong_sala') || ''; } catch (_) { /* nada */ }
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/pong?rol=tv&token=${encodeURIComponent(S.token)}&sala=${guardada}`);
      ws.onmessage = async (e) => {
        let m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (m.t === 'sala') { sala = m.codigo; try { sessionStorage.setItem('pong_sala', sala); } catch (_) { /* nada */ }
          try { const q = await api('/api/pong/qr?sala=' + sala); qrSvg = q.qr; link = q.link; } catch (_) { /* nada */ } $('#pg-sub').textContent = `Sala ${sala} · escaneá el QR con el celular`; pintarOver(); estado(); }
        else if (m.t === 'jugadores') { J.izq = m.izq; J.der = m.der; revisar(); pintarOver(); estado(); }
        else if (m.t === 'y') { pal[m.lado].obj = PH / 2 + m.v * (H - PH); }
        else if (m.t === 'listo' && G.fase === 'fin') { G.listos[m.lado] = true; estado(); if (G.listos.izq && G.listos.der) nuevoPartido(); else pintarOver(); }
      };
      ws.onclose = () => { if (vivo) { $('#pg-sub').textContent = 'Reconectando la cancha…'; setTimeout(conectar, 1500); } };
    };

    // ---- reglas ----
    const saque = (haciaDer) => { const ang = (Math.random() * 0.7 - 0.35); bola.vel = 760; bola.x = W / 2; bola.y = H / 2; bola.vx = Math.cos(ang) * bola.vel * (haciaDer ? 1 : -1); bola.vy = Math.sin(ang) * bola.vel; };
    const cuentaAtras = (luego) => { G.fase = 'cuenta'; G.cuenta = 3; estado(); pintarOver();
      const paso = () => { if (!vivo) return; G.cuenta--; if (G.cuenta <= 0) { G.fase = 'jugando'; luego(); estado(); pintarOver(); } else { estado(); pintarOver(); setTimeout(paso, 800); } }; setTimeout(paso, 800); };
    const nuevoPartido = () => { G.izq = 0; G.der = 0; G.ganador = null; G.listos = { izq: false, der: false }; G.ultimoPunto = null; cuentaAtras(() => saque(Math.random() < 0.5)); };
    const revisar = () => {
      if (!sesion) { estado(); return; }
      if (G.fase === 'esperando' && ambos()) nuevoPartido();
      else if (['jugando', 'cuenta', 'gol'].includes(G.fase) && !ambos()) { G.fase = 'pausa'; estado(); }
      else if (G.fase === 'pausa' && ambos()) cuentaAtras(() => saque(G.ultimoPunto !== 'izq'));
      else if (!J.izq && !J.der) { G.fase = 'esperando'; G.izq = 0; G.der = 0; estado(); }
    };
    const punto = (lado) => {
      G[lado]++; G.ultimoPunto = lado; vibrar(lado === 'izq' ? 'der' : 'izq', 250); vibrar(lado, 60);
      if (G[lado] >= G.objetivo) { G.fase = 'fin'; G.ganador = lado; bola.vx = bola.vy = 0; estado(); pintarOver(); confetiPong(); return; }
      G.fase = 'gol'; G.t = performance.now(); bola.vx = bola.vy = 0; estado(); pintarOver();
      setTimeout(() => { if (G.fase === 'gol') { G.fase = 'jugando'; saque(lado === 'izq'); estado(); pintarOver(); } }, 1400);
    };

    // ---- física ----
    let tPrev = performance.now(), raf = 0;
    const tick = (t) => {
      if (!vivo) return; const dt = Math.min(0.033, (t - tPrev) / 1000); tPrev = t;
      if (teclas.w) pal.izq.obj -= 900 * dt; if (teclas.s) pal.izq.obj += 900 * dt; if (teclas.ArrowUp) pal.der.obj -= 900 * dt; if (teclas.ArrowDown) pal.der.obj += 900 * dt;
      for (const l of ['izq', 'der']) { const p = pal[l]; p.obj = Math.max(PH / 2, Math.min(H - PH / 2, p.obj)); p.y += (p.obj - p.y) * Math.min(1, dt * 60); }
      if (G.fase === 'jugando') {
        bola.x += bola.vx * dt; bola.y += bola.vy * dt; bola.rot += (bola.vx > 0 ? 1 : -1) * dt * 6;
        if (bola.y < R) { bola.y = R; bola.vy = Math.abs(bola.vy); } if (bola.y > H - R) { bola.y = H - R; bola.vy = -Math.abs(bola.vy); }
        const golpe = (l, px, dir) => { const p = pal[l];
          if ((dir > 0 ? bola.vx < 0 : bola.vx > 0) && Math.abs(bola.x - px) < R + PW / 2 && Math.abs(bola.y - p.y) < PH / 2 + R * 0.7) {
            const off = Math.max(-1, Math.min(1, (bola.y - p.y) / (PH / 2))), ang = off * 0.95; bola.vel = Math.min(1900, bola.vel * 1.07);
            bola.vx = Math.cos(ang) * bola.vel * dir; bola.vy = Math.sin(ang) * bola.vel; bola.x = px + dir * (R + PW / 2 + 1); vibrar(l, 40); } };
        golpe('izq', PX, 1); golpe('der', W - PX, -1);
        if (bola.x < -R) punto('der'); else if (bola.x > W + R) punto('izq');
      }
      dibujar(); raf = requestAnimationFrame(tick);
    };

    // ---- dibujo ----
    const fondo = (() => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#2a1a15'); gr.addColorStop(1, '#1a0f0c'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.globalAlpha = 0.06; for (let y = 0; y < H; y += 46) { g.fillStyle = y % 92 ? '#000' : '#fff'; g.fillRect(0, y, W, 23); } g.globalAlpha = 1;
      g.fillStyle = 'rgba(200,40,30,.10)'; g.fillRect(0, 0, W / 2, H); g.fillStyle = 'rgba(47,143,60,.10)'; g.fillRect(W / 2, 0, W / 2, H);
      g.fillStyle = '#d8301f'; for (let y = 24; y < H; y += 48) { g.beginPath(); g.arc(W / 2, y, 7, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 4; g.beginPath(); g.arc(W / 2, H / 2, 120, 0, Math.PI * 2); g.stroke();
      return c; })();
    const pala = (x, y, color, dir) => {
      ctx.save(); ctx.translate(x, y);
      ctx.fillStyle = '#7a4b2a'; ctx.fillRect(dir > 0 ? -PW / 2 - 46 : PW / 2, -7, 46, 14); // mango
      const g = ctx.createLinearGradient(-PW / 2, 0, PW / 2, 0); g.addColorStop(0, '#e8c48a'); g.addColorStop(1, '#c79a5c');
      ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(-PW / 2, -PH / 2, PW, PH, 10); ctx.fill();
      ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(dir > 0 ? -PW / 2 : PW / 2 - 8, -PH / 2 + 6, 8, PH - 12, 4); ctx.fill();
      ctx.restore(); };
    const pizza = () => {
      ctx.save(); ctx.translate(bola.x, bola.y); ctx.rotate(bola.rot);
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(6, 10, R, R * 0.9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e0a24a'; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d8301f'; ctx.beginPath(); ctx.arc(0, 0, R * 0.78, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fbf3df'; [[-9, -6, 7], [8, -9, 6], [3, 9, 7], [-10, 9, 4]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); });
      ctx.fillStyle = '#2f8f3c'; ctx.beginPath(); ctx.ellipse(10, 4, 6, 3, 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2b1308'; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.92, Math.sin(a) * R * 0.92, 2.4, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore(); };
    const dibujar = () => {
      ctx.drawImage(fondo, 0, 0);
      ctx.textAlign = 'center'; ctx.font = '900 150px Nunito, system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.14)';
      ctx.fillText(G.izq, W / 2 - 200, 170); ctx.fillText(G.der, W / 2 + 200, 170);
      ctx.font = '800 38px Nunito, system-ui, sans-serif'; ctx.fillStyle = '#ff8a7e'; ctx.fillText(nombre('izq'), W / 4, H - 34); ctx.fillStyle = '#86d692'; ctx.fillText(nombre('der'), W * 3 / 4, H - 34);
      pala(PX, pal.izq.y, '#d8301f', 1); pala(W - PX, pal.der.y, '#2f8f3c', -1);
      if (G.fase !== 'esperando' && G.fase !== 'fin') pizza();
    };
    const ajustar = () => { const r = $('#pg-wrap').getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio || 1); cv.width = W; cv.height = H; cv.style.width = '100%'; cv.style.height = 'auto'; void r; void dpr; };

    // ---- carteles sobre la cancha ----
    const slot = (l) => `<div class="pg-slot ${l} ${J[l] ? (J[l].conectado ? 'ok' : 'off') : ''}"><span>${l === 'izq' ? 'Pala roja' : 'Pala verde'}</span><b>${J[l] ? esc(J[l].nombre) + (J[l].conectado ? '' : ' (desconectado)') : 'Esperando jugador…'}</b></div>`;
    const pintarOver = () => {
      let h = '';
      if (G.fase === 'previa' || G.fase === 'conteo10') h = escenaPrevia({ juego: 'pong', texto: 'Escaneá el QR, poné tu nombre y tu celular es el control. Se juega de a dos.', qr: qrSvg,
        extra: `${slot('izq')}${slot('der')}<p class="pg-cod">Sala <b>${esc(sala || '…')}</b></p>` });
      else if (G.fase === 'esperando' || G.fase === 'pausa') h = `<div class="pg-espera"><div class="pg-qr">${qrSvg}</div><div><h2>${G.fase === 'pausa' ? 'Partido en pausa' : '¡Escaneá y jugá!'}</h2>
        <p>${G.fase === 'pausa' ? 'Se desconectó un jugador. Si vuelve a entrar, el partido sigue.' : 'Escaneá el QR con el celular, poné tu nombre y tu celular se vuelve el control. Se juega de a dos.'}</p>${slot('izq')}${slot('der')}<p class="pg-cod">Sala <b>${esc(sala || '…')}</b></p></div></div>`;
      else if (G.fase === 'cuenta') h = `<div class="pg-cuenta">${G.cuenta}</div>`;
      else if (G.fase === 'gol') h = `<div class="pg-gol ${G.ultimoPunto}">¡Punto de ${esc(nombre(G.ultimoPunto))}! 🍕</div>`;
      else if (G.fase === 'fin') h = `<div class="pg-fin"><div class="pg-trofeo">🏆</div><h2 class="${G.ganador}">¡Ganó ${esc(nombre(G.ganador))}!</h2><p class="pg-res">${G.izq} a ${G.der}</p>
        <p>${G.listos.izq || G.listos.der ? `${esc(nombre(G.listos.izq ? 'izq' : 'der'))} quiere la revancha…` : 'Para la revancha, los dos tocan 🔁 en el celular.'}</p>
        <div class="pg-fin-acc"><button class="bv-btn" id="pg-rev">🔁 Revancha ya</button><button class="bv-btn" id="pg-otros">👥 Que jueguen otros</button></div></div>`;
      over.innerHTML = h; over.className = 'pg-over' + (h ? ' on' : '');
      const rev = $('#pg-rev'); if (rev) rev.onclick = nuevoPartido;
      const otros = $('#pg-otros'); if (otros) otros.onclick = liberar;
    };
    const confetiPong = () => { const n = 70; for (let i = 0; i < n; i++) { const p = document.createElement('i'); p.className = 'pg-cf'; p.style.left = Math.random() * 100 + '%'; p.style.background = ['#c8281e', '#ffcf3f', '#2f8f3c', '#fff', '#ff8a1f'][i % 5];
      p.style.animationDelay = Math.random() * 1.2 + 's'; p.style.animationDuration = 2 + Math.random() * 1.8 + 's'; over.appendChild(p); setTimeout(() => p.remove(), 4500); } };
    const liberar = () => { enviar({ t: 'liberar' }); J.izq = J.der = null; G.fase = sesion ? 'esperando' : 'previa'; G.izq = G.der = 0; G.ganador = null; pintarOver(); };
    const botones = () => { if ($('#pg-ini')) { $('#pg-ini').hidden = sesion || G.fase === 'conteo10'; $('#pg-fin').hidden = !sesion; } };
    if ($('#pg-ini')) $('#pg-ini').onclick = () => {
      arranca = Date.now() + 10000; G.fase = 'conteo10'; botones(); pintarOver(); estado();
      const aviso = setInterval(() => { if (G.fase !== 'conteo10') return clearInterval(aviso); estado(); }, 2000);
      conteoDiez(arranca, { titulo: '¡Arranca el Pong Pizza!', alTerminar: () => { clearInterval(aviso); if (!vivo) return; sesion = true; G.fase = 'esperando'; botones(); revisar(); pintarOver(); estado(); } });
    };
    if ($('#pg-fin')) $('#pg-fin').onclick = () => { sesion = false; liberar(); G.fase = 'previa'; botones(); pintarOver(); estado(); };

    // ---- controles de la pantalla ----
    $('#pg-obj').onchange = (e) => { G.objetivo = Number(e.target.value); estado(); };
    $('#pg-lib').onclick = liberar;
    $('#pg-tv').onclick = () => { document.body.classList.toggle('tv'); $('#pg-tv').textContent = document.body.classList.contains('tv') ? '✕ Salir' : '📺 Modo TV';
      try { if (document.body.classList.contains('tv')) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); else document.fullscreenElement && document.exitFullscreen(); } catch (_) { /* nada */ } };
    const kd = (e) => { if (['w', 's', 'ArrowUp', 'ArrowDown'].includes(e.key)) { teclas[e.key] = true; if (e.key.startsWith('Arrow')) e.preventDefault(); } };
    const ku = (e) => { teclas[e.key] = false; };
    addEventListener('keydown', kd); addEventListener('keyup', ku);
    ajustar(); botones(); pintarOver(); conectar(); raf = requestAnimationFrame(tick);
    const vigia = setInterval(() => { if (!location.hash.startsWith('#/pong')) VIEWS.pong._fin(); }, 500);
    VIEWS.pong._fin = () => { vivo = false; document.querySelectorAll('.cd10').forEach((x) => x.remove()); clearInterval(vigia); cancelAnimationFrame(raf); removeEventListener('keydown', kd); removeEventListener('keyup', ku); document.body.classList.remove('tv'); try { ws && ws.close(); } catch (_) { /* nada */ } VIEWS.pong._fin = null; };
  };

  // ---------- Manuales ----------
  const MANUALES = [
    { id: 'fichar', titulo: 'Fichar con QR', para: 'Todo el personal y encargados', desc: 'Fichar la entrada y la salida escaneando el QR del local, ver tus horas, qué hacer si no se registra y cómo poner la pantalla o el QR impreso.', paginas: 8, video: { src: '/manuales/video-fichar.mp4', poster: '/manuales/video-fichar.jpg', dur: '55 s' }, ok: () => true },
    { id: 'empleado', titulo: 'Manual del Empleado', para: 'Todo el personal', desc: 'Ingresar a la app, pedir adelantos, vacaciones y licencias, seguir las solicitudes y ver las horas trabajadas.', paginas: 7, ok: () => true },
    { id: 'programador', titulo: 'Manual del Programador de días', para: 'Quien arma la programación', desc: 'Sucursales, asignación de empleados, grilla semanal, programar uno o varios días y copiar la semana.', paginas: 9, ok: () => puede('programacion') || puede('sucursales') },
    { id: 'conteo', titulo: 'Manual de Conteo de Inventario', para: 'Quien cuenta y quien aplica', desc: 'Crear un conteo, contar desde el celular entre varios, sumar, escanear códigos y revisar y aplicar las diferencias.', paginas: 7, ok: () => puede('contar') || puede('ajustar') },
    { id: 'checklist', titulo: 'Manual de Checklist de Apertura y Cierre', para: 'Personal del local y encargados', desc: 'Completar la apertura y el cierre desde el celular, anotar temperaturas y caja, finalizar, historial y plantillas.', paginas: 8, ok: () => true },
    { id: 'coins-admin', titulo: 'Manual de Vinilo Coins: administración y caja', para: 'Cajeros, encargados y administración', desc: 'Escanear el QR del cliente, sumar coins con la venta de Fudo, validar cupones, clientes, premios, reglas, niveles, bonos y promociones.', paginas: 10, ok: () => true },
    { id: 'coins-clientes', titulo: 'Vinilo Coins: guía para clientes', para: 'Clientes de Vinilo Bar y el Galpón', desc: 'Registrarse, mostrar el QR para sumar coins, niveles, canjear premios y usar los cupones. Para compartir con los clientes.', paginas: 5, ok: () => true },
  ];
  VIEWS.manuales = async (main) => {
    const lista = MANUALES; // todos los manuales son públicos para todos los usuarios
    main.innerHTML = `<h1>Manuales</h1><p class="sub">Guías paso a paso de la app, con capturas de las pantallas. Se pueden ver en el celular, descargar o imprimir.</p>
      <div class="man-grid">${lista.map((m) => `<div class="card man-card">
        <a class="man-tapa" href="/manuales/manual-${m.id}.pdf" target="_blank" rel="noopener"><img src="/manuales/tapa-${m.id}.png" alt="Tapa del ${esc(m.titulo)}" loading="lazy"></a>
        <div class="man-info"><b>${esc(m.titulo)}</b><span class="badge">${esc(m.para)}</span><p>${esc(m.desc)}</p><small class="muted">PDF · ${m.paginas} páginas</small>
          <div class="man-acc">${m.video ? `<button class="btn sm" data-video="${m.id}">▶ Video · ${esc(m.video.dur)}</button>` : ''}<a class="btn sm ${m.video ? 'sec' : ''}" href="/manuales/manual-${m.id}.pdf" target="_blank" rel="noopener">${m.video ? 'Manual' : 'Ver'}</a><a class="btn sm sec" href="/manuales/manual-${m.id}.pdf" download="Vinilo - ${esc(m.titulo)}.pdf">Descargar</a></div></div></div>`).join('')}</div>`;
    $$('[data-video]').forEach((b) => (b.onclick = () => verVideoManual(MANUALES.find((m) => m.id === b.dataset.video))));
    const q = new URLSearchParams(location.hash.split('?')[1] || ''); const m = MANUALES.find((x) => x.id === q.get('m'));
    if (m && m.video && q.get('video')) verVideoManual(m);
    else if (m) { const el = $(`[data-video="${m.id}"]`) || $(`a[href="/manuales/manual-${m.id}.pdf"]`); if (el) { const c = el.closest('.man-card'); c.classList.add('man-dest'); c.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }
  };
  function verVideoManual(m) {
    modal(`<h2>▶ ${esc(m.titulo)}</h2><video class="man-video" src="${m.video.src}" poster="${m.video.poster}" controls autoplay playsinline preload="metadata"></video>
      <div class="form-actions"><a class="btn sec" href="/manuales/manual-${m.id}.pdf" target="_blank" rel="noopener">📖 Abrir el manual</a><button class="btn" data-close>Cerrar</button></div>`, { wide: true });
  }

  // ---------- Checklist de apertura y cierre ----------
  const CK_ICO = { APERTURA: '🌅', CIERRE: '🌙', OTRO: '📋' };
  const tabsCk = (act) => (puede('checklistConfig') ? `<div class="tabs"><a href="#/checklist" class="${act === 'hoy' ? 'on' : ''}">Hoy</a><a href="#/checklist?tab=historial" class="${act === 'historial' ? 'on' : ''}">Historial</a><a href="#/checklist?tab=estadisticas" class="${act === 'estadisticas' ? 'on' : ''}">Estadísticas</a><a href="#/checklist?tab=plantillas" class="${act === 'plantillas' ? 'on' : ''}">Plantillas</a></div>` : '');
  VIEWS.checklist = async (main) => {
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    if (q.get('r')) return vistaRegistroCk(main, Number(q.get('r')));
    if (q.get('tab') === 'historial' && puede('checklistConfig')) return historialCk(main);
    if (q.get('tab') === 'estadisticas' && puede('checklistConfig')) return estadisticasCk(main);
    if (q.get('tab') === 'plantillas' && puede('checklistConfig')) return plantillasCk(main);
    let sel = q.get('s') || (() => { try { return localStorage.getItem('ck_suc'); } catch (_) { return null; } })();
    const d = await api('/api/checklist/hoy' + (sel ? '?sucursal_id=' + sel : ''));
    try { if (d.sucursal) localStorage.setItem('ck_suc', d.sucursal.id); } catch (_) { /* sin storage */ }
    const fechaLarga = (f) => new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    main.innerHTML = `${tabsCk('hoy')}<h1>Checklist del local</h1><p class="sub">Jornada del <b>${fechaLarga(d.jornada)}</b>${d.jornada !== hoyISO() ? ' (el cierre de la madrugada cuenta para el día en que abrió)' : ''}.</p>
      ${d.sucursales.length > 1 ? `<div class="ct-chips" style="margin-bottom:12px">${d.sucursales.map((s) => `<button class="ct-chip ${s.id === d.sucursal.id ? 'on' : ''}" data-s="${s.id}">${esc(s.nombre)}</button>`).join('')}</div>` : ''}
      ${!d.sucursales.length ? '<div class="card empty">No hay sucursales cargadas.</div>' : d.checklists.length ? `<div class="ck-cards">${d.checklists.map((c) => {
        const r = c.registro, pct = r ? Math.round((r.hechos / Math.max(1, c.items)) * 100) : 0, ok = r && r.estado === 'COMPLETO';
        return `<div class="card ck-card ${ok ? 'ok' : c.vencida ? 'venc' : ''}"><div class="ck-ico">${CK_ICO[c.tipo]}</div>
          <div class="ck-body"><div class="ck-tit"><b>${esc(c.nombre)}</b>${ok ? '<span class="badge b-COMPLETADO">Completo</span>' : c.vencida ? '<span class="badge b-RECHAZADO">Atrasado</span>' : r ? '<span class="badge b-PENDIENTE">En curso</span>' : ''}</div>
            <div class="ct-bar"><i style="width:${pct}%"></i></div>
            <small>${ok ? `✓ Finalizado por ${esc(r.completado_por || '')} · ${fmtFecha(r.completado_en)}` : r ? `${r.hechos} de ${c.items} tareas · empezado por ${esc(r.iniciado_por || '')}` : `${c.items} tareas${c.hora_limite ? ` · hasta las ${esc(c.hora_limite)}` : ''}`}</small></div>
          <button class="btn ${ok ? 'sec' : ''}" data-ck="${c.plantilla_id}">${ok ? 'Ver' : r ? 'Continuar' : 'Empezar'}</button></div>`; }).join('')}</div>`
        : '<div class="card empty">No hay checklists para esta sucursal.</div>'}`;
    $$('[data-s]').forEach((b) => b.onclick = () => { location.hash = '#/checklist?s=' + b.dataset.s; });
    $$('[data-ck]').forEach((b) => b.onclick = async () => {
      const c = d.checklists.find((x) => x.plantilla_id == b.dataset.ck);
      if (c.registro) { location.hash = '#/checklist?r=' + c.registro.id; return; }
      try { const r = await api('/api/checklist/abrir', { method: 'POST', body: { plantilla_id: c.plantilla_id, sucursal_id: d.sucursal.id, jornada: d.jornada } }); location.hash = '#/checklist?r=' + r.id; }
      catch (err) { toast(err.message, true); }
    });
  };

  async function vistaRegistroCk(main, id) {
    let d = await api('/api/checklist/registros/' + id);
    const pend = new Map();
    const pintar = () => {
      const oblig = d.items.filter((i) => i.obligatorio), hechos = d.items.filter((i) => i.hecho).length, faltan = oblig.filter((i) => !i.hecho).length;
      const secciones = [...new Set(d.items.map((i) => i.seccion || ''))];
      main.innerHTML = `<div class="ct-top"><div class="ct-titulo"><a href="#/checklist${d.estado === 'COMPLETO' || !d.editable ? '' : ''}" class="ct-back">←</a>
          <div><b>${CK_ICO[d.tipo]} ${esc(d.nombre)} · ${esc(d.sucursal)}</b><small>Jornada ${fmtDia(d.jornada)}${d.estado === 'COMPLETO' ? ` · ✓ Finalizado por ${esc(d.completado_por || '')}, ${fmtFecha(d.completado_en)}` : d.vencida ? ' · <b style="color:var(--accent)">atrasado</b>' : ''}</small></div>
          ${d.estado !== 'COMPLETO' ? '<button class="btn ghost sm" id="ck-ref" title="Actualizar">🔄</button>' : ''}</div>
        <div class="ct-bar"><i style="width:${Math.round((hechos / Math.max(1, d.items.length)) * 100)}%"></i></div>
        <div class="ct-prog"><b>${hechos}</b> de ${d.items.length} tareas${faltan && d.estado !== 'COMPLETO' ? ` · faltan <b>${faltan}</b> obligatorias` : ''}</div></div>
        ${secciones.map((sec) => `${sec ? `<h3 class="ck-sec">${esc(sec)}</h3>` : ''}<div class="ck-lista">${d.items.filter((i) => (i.seccion || '') === sec).map((i) => `
          <div class="ck-item ${i.hecho ? 'hecho' : ''}" data-i="${i.id}">
            <button class="ck-box" ${d.editable ? '' : 'disabled'} aria-label="Marcar">${i.hecho ? '✓' : ''}</button>
            <div class="ck-txt"><span>${esc(i.texto)}${i.obligatorio ? '' : ' <em>(opcional)</em>'}</span>
              ${i.tipo_valor ? `<div class="ck-val"><input ${i.tipo_valor === 'NUMERO' ? 'inputmode="decimal"' : ''} value="${esc(i.valor || '')}" placeholder="${i.tipo_valor === 'NUMERO' ? 'Valor' : 'Escribí acá'}" ${d.editable ? '' : 'disabled'}>${i.unidad ? `<b>${esc(i.unidad)}</b>` : ''}</div>` : ''}
              ${i.nota ? `<div class="ck-nota">📝 ${esc(i.nota)}</div>` : ''}
              <small>${i.hecho_por ? `${i.hecho ? '✓' : '↺'} ${esc(i.hecho_por)} · ${new Date(i.hecho_en).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}` : ''}${d.editable ? ` <a href="#" data-nota>${i.nota ? 'editar nota' : '+ nota'}</a>` : ''}</small></div></div>`).join('')}</div>`).join('')}
        ${d.observacion ? `<div class="card mt"><b>Observaciones:</b> ${esc(d.observacion)}</div>` : ''}
        <div style="height:90px"></div>
        <div class="ct-pie">${d.estado === 'COMPLETO' ? `<a class="btn sec" href="#/checklist">Volver</a>${puede('checklistConfig') ? '<button class="btn ghost sm" id="ck-reabrir">Reabrir</button>' : ''}`
          : d.editable ? `<button class="btn" id="ck-fin" ${faltan ? 'disabled' : ''}>${faltan ? `Faltan ${faltan} obligatorias` : 'Finalizar checklist'}</button>` : '<a class="btn sec" href="#/checklist">Volver</a>'}</div>`;
      enlazar();
    };
    const guardar = (i, body, inmediato) => {
      clearTimeout(pend.get(i.id));
      pend.set(i.id, setTimeout(async () => {
        try { const r = await api(`/api/checklist/registros/${id}/items/${i.id}`, { method: 'PUT', body }); pend.delete(i.id);
          Object.assign(i, { hecho: r.hecho, valor: r.valor, hecho_por: r.hecho_por, hecho_en: new Date().toISOString() }); if (body.nota !== undefined) i.nota = body.nota || null;
          const y = window.scrollY; pintar(); window.scrollTo(0, y); }
        catch (err) { pend.delete(i.id); toast(err.message, true); const y = window.scrollY; pintar(); window.scrollTo(0, y); }
      }, inmediato ? 0 : 700));
    };
    const enlazar = () => {
      $$('.ck-item').forEach((row) => {
        const i = d.items.find((x) => x.id == row.dataset.i); const inp = $('.ck-val input', row);
        $('.ck-box', row).onclick = () => {
          if (!i.hecho && i.tipo_valor && i.obligatorio && !(inp && inp.value.trim())) { toast(`Anotá ${i.unidad ? 'el valor en ' + i.unidad : 'el dato'} primero`, true); if (inp) inp.focus(); return; }
          if (navigator.vibrate) navigator.vibrate(30);
          row.classList.toggle('hecho', !i.hecho); $('.ck-box', row).textContent = i.hecho ? '' : '✓';
          guardar(i, { hecho: !i.hecho, valor: inp ? inp.value : i.valor }, true);
        };
        if (inp) inp.addEventListener('input', () => guardar(i, { hecho: !!inp.value.trim() || (!i.tipo_valor && i.hecho), valor: inp.value }));
        const n = $('[data-nota]', row);
        if (n) n.onclick = (e) => { e.preventDefault();
          const m = modal(`<h2>Nota</h2><p class="sub" style="margin-top:-6px">${esc(i.texto)}</p><form id="f-nt2"><textarea name="t" maxlength="300" rows="3" autofocus placeholder="Ej.: falta reponer jabón, heladera 2 hace ruido…">${esc(i.nota || '')}</textarea>
            <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`);
          $('#f-nt2', m).addEventListener('submit', (ev) => { ev.preventDefault(); closeModal(); guardar(i, { hecho: i.hecho, valor: i.valor, nota: ev.target.t.value }, true); }); };
      });
      if ($('#ck-ref')) $('#ck-ref').onclick = async () => { d = await api('/api/checklist/registros/' + id); pintar(); toast('Actualizado'); };
      if ($('#ck-fin')) $('#ck-fin').onclick = () => {
        const m = modal(`<h2>Finalizar ${esc(d.nombre.toLowerCase())}</h2><p class="sub" style="margin-top:-6px">${esc(d.sucursal)} · jornada ${fmtDia(d.jornada)}</p>
          <form id="f-fin"><div class="f"><label>Observaciones (opcional)</label><textarea name="o" maxlength="1000" rows="3" placeholder="Novedades, faltantes, algo para avisar…"></textarea></div>
          <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Finalizar</button></div></form>`);
        $('#f-fin', m).addEventListener('submit', async (e) => { e.preventDefault();
          try { await api(`/api/checklist/registros/${id}/completar`, { method: 'POST', body: { observacion: e.target.o.value } }); closeModal(); toast('Checklist finalizado ✅'); location.hash = '#/checklist'; }
          catch (err) { toast(err.message, true); } });
      };
      if ($('#ck-reabrir')) $('#ck-reabrir').onclick = async () => { try { await api(`/api/checklist/registros/${id}/reabrir`, { method: 'POST' }); d = await api('/api/checklist/registros/' + id); pintar(); toast('Checklist reabierto'); } catch (err) { toast(err.message, true); } };
    };
    pintar();
    clearInterval(VIEWS.checklist._t);
    if (d.estado !== 'COMPLETO') VIEWS.checklist._t = setInterval(async () => {
      if (!location.hash.startsWith('#/checklist?r=' + id)) return clearInterval(VIEWS.checklist._t);
      if (pend.size || (document.activeElement && document.activeElement.closest && document.activeElement.closest('.ck-item, .modal'))) return;
      try { const y = window.scrollY; d = await api('/api/checklist/registros/' + id); pintar(); window.scrollTo(0, y); } catch (_) { /* sin conexión */ }
    }, 20000);
  }

  // Estadísticas de checklists: realizados / no realizados
  const CK_EST = [
    { k: 'a_tiempo', lbl: 'A tiempo', ico: '✓', col: '#0aac23' },
    { k: 'tarde', lbl: 'Completo tarde', ico: '⏰', col: '#fbb315' },
    { k: 'incompletas', lbl: 'Empezado sin terminar', ico: '⏳', col: '#f18a59' },
    { k: 'no_realizadas', lbl: 'No realizado', ico: '✕', col: '#dc3c3d' },
  ];
  async function estadisticasCk(main) {
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const dias = Number(q.get('dias')) || (q.get('desde') ? 0 : 30);
    const hasta = q.get('hasta') || '', desde = q.get('desde') || (dias ? new Date(Date.now() - (dias - 1) * 86400e3 - 3 * 3600e3).toISOString().slice(0, 10) : '');
    const d = await api('/api/checklist/estadisticas?' + new URLSearchParams({ desde, hasta, sucursal_id: q.get('s') || '' }));
    const t = d.total, pctTxt = (v) => (v === null ? '—' : `${String(v).replace('.', ',')}%`);
    const maxDia = Math.max(1, ...d.dias.map((x) => x.esperadas));
    const barra = (v, col) => `<div class="cke-bar"><i style="width:${Math.max(0, Math.min(100, v || 0))}%;background:${col}"></i></div>`;
    const colPct = (v) => (v === null ? '#c2c2c2' : v >= 90 ? '#0aac23' : v >= 70 ? '#fbb315' : '#dc3c3d');
    const tareas = d.tareas.filter((x) => x.registros).sort((a, b) => a.pct - b.pct || b.registros - a.registros);
    const ir = (o) => { const p = new URLSearchParams({ tab: 'estadisticas', ...o }); location.hash = '#/checklist?' + p; };
    main.innerHTML = `${tabsCk('estadisticas')}<h1>Estadísticas de checklists</h1><p class="sub">Del ${fmtDia(d.desde)} al ${fmtDia(d.hasta)}${d.hasta >= d.hoy ? ' (hoy se cuenta solo lo que ya venció)' : ''}.</p>
      <div class="toolbar">
        <div class="ct-chips">${[7, 30, 90].map((n) => `<button class="ct-chip ${dias === n ? 'on' : ''}" data-dias="${n}">Últimos ${n} días</button>`).join('')}</div>
        <div class="f"><label>Desde</label><input type="date" id="ce-d" value="${d.desde}"></div><div class="f"><label>Hasta</label><input type="date" id="ce-h" value="${d.hasta}"></div>
        ${d.sucursales.length > 1 ? `<div class="f"><label>Sucursal</label><select id="ce-s"><option value="">Todas</option>${d.sucursales.map((x) => `<option value="${x.id}" ${d.sucursal_id === x.id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></div>` : ''}
        <button class="btn sec" id="ce-ok">Ver</button></div>
      ${!t.esperadas ? '<div class="card empty">No hay checklists para medir en ese período.</div>' : `
      <div class="cke-kpis">
        <div class="card cke-kpi cke-main"><small>Cumplimiento</small><b style="color:${colPct(t.cumplimiento)}">${pctTxt(t.cumplimiento)}</b><span>${t.a_tiempo + t.tarde} de ${t.esperadas} checklists hechos</span></div>
        ${CK_EST.map((e) => `<div class="card cke-kpi"><small><i style="background:${e.col}"></i>${e.ico} ${e.lbl}</small><b>${t[e.k]}</b><span>${t.esperadas ? Math.round((t[e.k] / t.esperadas) * 100) : 0}% del total</span></div>`).join('')}
      </div>
      <div class="card mt"><div class="cke-cab"><b>Por día</b><div class="cke-ley">${CK_EST.map((e) => `<span><i style="background:${e.col}"></i>${e.ico} ${e.lbl}</span>`).join('')}</div></div>
        <div class="cke-graf" id="ce-graf">${d.dias.map((x) => `<button class="cke-col" data-dia="${x.jornada}" aria-label="${fmtDia(x.jornada)}">
            <div class="cke-pila" style="height:${(x.esperadas / maxDia) * 100}%">${CK_EST.filter((e) => x[e.k]).map((e) => `<i style="flex:${x[e.k]};background:${e.col}"></i>`).join('')}</div>
            <small>${d.dias.length <= 31 || Number(x.jornada.slice(8)) % 5 === 1 ? x.jornada.slice(8) : ''}</small></button>`).join('')}</div>
        <div class="cke-tip" id="ce-tip" hidden></div>
        <p class="stock-hint" style="margin:6px 0 0">Tocá un día para ver el detalle en el historial.${t.pendientes_hoy ? ` Hoy hay ${t.pendientes_hoy} checklist(s) que todavía están a tiempo y no se cuentan.` : ''}</p></div>
      <h3 class="mt">Por checklist</h3>
      <div class="tbl-wrap"><table><thead><tr><th>Checklist</th><th>Sucursal</th><th class="num">Días</th>${CK_EST.map((e) => `<th class="num" title="${e.lbl}">${e.ico} ${e.lbl}</th>`).join('')}<th style="min-width:150px">Cumplimiento</th><th class="num">Hora prom.</th></tr></thead><tbody>
        ${d.checklists.map((c) => `<tr><td>${CK_ICO[c.tipo]} <b>${esc(c.nombre)}</b>${c.hora_limite ? `<div class="muted" style="font-size:.78rem">hasta las ${esc(c.hora_limite)}</div>` : ''}</td><td>${esc(c.sucursal)}</td><td class="num">${c.esperadas}</td>
          ${CK_EST.map((e) => `<td class="num">${c[e.k] || '<span class="muted">0</span>'}</td>`).join('')}
          <td><div class="cke-pct">${barra(c.cumplimiento, colPct(c.cumplimiento))}<b>${pctTxt(c.cumplimiento)}</b></div></td><td class="num">${c.hora_promedio || '—'}</td></tr>`).join('')}</tbody></table></div>
      <div class="cke-2 mt">
        <div><h3>Tareas que más se saltean</h3><p class="stock-hint" style="margin:-4px 0 8px">De los checklists empezados, en qué porcentaje se marcó cada tarea.</p>
          ${tareas.length ? `<div class="tbl-wrap"><table><thead><tr><th>Tarea</th><th style="min-width:140px">Realizada</th><th class="num">Veces</th></tr></thead><tbody>
            ${tareas.map((x, i) => `<tr class="${i >= 12 ? 'cke-mas' : ''}" ${i >= 12 ? 'hidden' : ''}><td>${esc(x.texto)}<div class="muted" style="font-size:.76rem">${CK_ICO[x.tipo]} ${esc(x.checklist)}${x.seccion ? ` · ${esc(x.seccion)}` : ''}${x.obligatorio ? '' : ' · opcional'}</div></td>
              <td><div class="cke-pct">${barra(x.pct, colPct(x.pct))}<b>${pctTxt(x.pct)}</b></div></td><td class="num">${x.hechas}/${x.registros}</td></tr>`).join('')}</tbody></table></div>
            ${tareas.length > 12 ? `<button class="btn ghost sm mt" id="ce-mas">Ver las ${tareas.length} tareas</button>` : ''}` : '<div class="card empty">Sin checklists empezados en el período.</div>'}</div>
        <div><h3>Quién los hace</h3><p class="stock-hint" style="margin:-4px 0 8px">Checklists que finalizó y tareas que marcó cada persona.</p>
          ${d.personas.length ? `<div class="tbl-wrap"><table><thead><tr><th>Persona</th><th class="num">Finalizados</th><th class="num">Tareas marcadas</th></tr></thead><tbody>
            ${d.personas.map((x) => `<tr><td>${esc(x.nombre)}</td><td class="num">${x.finalizados}</td><td class="num">${x.tareas}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card empty">Nadie marcó tareas en el período.</div>'}</div>
      </div>`}`;
    $$('[data-dias]').forEach((b) => (b.onclick = () => ir({ dias: b.dataset.dias, ...(q.get('s') ? { s: q.get('s') } : {}) })));
    $('#ce-ok').onclick = () => ir({ desde: $('#ce-d').value, hasta: $('#ce-h').value, ...($('#ce-s') && $('#ce-s').value ? { s: $('#ce-s').value } : {}) });
    if ($('#ce-s')) $('#ce-s').onchange = () => $('#ce-ok').click();
    if ($('#ce-mas')) $('#ce-mas').onclick = (e) => { $$('.cke-mas').forEach((r) => (r.hidden = false)); e.target.remove(); };
    const tip = $('#ce-tip');
    $$('.cke-col').forEach((b) => {
      const x = d.dias.find((y) => y.jornada === b.dataset.dia);
      b.onmouseenter = b.onfocus = () => { if (!tip) return; tip.hidden = false;
        tip.innerHTML = `<b>${diaSem(x.jornada)} ${fmtDia(x.jornada)}</b>${CK_EST.map((e) => `<div><i style="background:${e.col}"></i>${e.ico} ${e.lbl}<span>${x[e.k]}</span></div>`).join('')}<div class="cke-tip-t">Hechos ${x.a_tiempo + x.tarde} de ${x.esperadas}</div>`;
        const r = b.getBoundingClientRect(), g = $('#ce-graf').getBoundingClientRect(); tip.style.left = Math.min(g.width - 190, Math.max(0, r.left - g.left + r.width / 2 - 95)) + 'px'; };
      b.onmouseleave = b.onblur = () => { if (tip) tip.hidden = true; };
      b.onclick = () => { location.hash = `#/checklist?tab=historial&desde=${x.jornada}&hasta=${x.jornada}`; };
    });
  }

  async function historialCk(main) {
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const d = await api('/api/checklist/historial?' + new URLSearchParams({ desde: q.get('desde') || '', hasta: q.get('hasta') || '' }));
    main.innerHTML = `${tabsCk('historial')}<h1>Historial de checklists</h1><p class="sub">Del ${fmtDia(d.desde)} al ${fmtDia(d.hasta)}.</p>
      <div class="toolbar"><div class="f"><label>Desde</label><input type="date" id="hc-d" value="${d.desde}"></div><div class="f"><label>Hasta</label><input type="date" id="hc-h" value="${d.hasta}"></div><button class="btn sec" id="hc-ok">Ver</button></div>
      ${d.faltantes.length ? `<div class="card" style="background:#fdeceb;border-color:#f3c5c2"><b>⚠️ ${d.faltantes.length} ${d.faltantes.length === 1 ? 'checklist sin hacer' : 'checklists sin hacer'}</b><div class="stock-hint" style="margin-top:4px">${d.faltantes.slice(0, 12).map((f) => `${fmtDia(f.jornada).slice(0, 5)} ${esc(f.nombre)} ${esc(f.sucursal)}`).join(' · ')}${d.faltantes.length > 12 ? '…' : ''}</div></div>` : ''}
      ${d.registros.length ? `<div class="tbl-wrap mt"><table><thead><tr><th>Jornada</th><th>Sucursal</th><th>Checklist</th><th>Estado</th><th class="num">Hechas</th><th>Finalizado</th><th>Valores</th><th></th></tr></thead><tbody>
        ${d.registros.map((r) => `<tr><td style="white-space:nowrap">${diaSem(r.jornada)} ${fmtDia(r.jornada)}</td><td>${esc(r.sucursal)}</td><td>${CK_ICO[r.tipo]} ${esc(r.nombre)}</td>
          <td><span class="badge ${r.estado === 'COMPLETO' ? 'b-COMPLETADO' : 'b-PENDIENTE'}">${r.estado === 'COMPLETO' ? 'Completo' : 'Incompleto'}</span></td><td class="num">${r.hechos}/${r.items}</td>
          <td class="muted">${r.completado_en ? `${esc(r.completado_por || '')} · ${new Date(r.completado_en).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}` : ''}</td>
          <td style="font-size:.8rem;max-width:300px">${esc(r.valores || '')}${r.observacion ? `<div class="muted">📝 ${esc(r.observacion)}</div>` : ''}</td><td><a class="btn ghost sm" href="#/checklist?r=${r.id}">Ver</a></td></tr>`).join('')}</tbody></table></div>`
        : '<div class="card empty mt">No hay checklists en ese período.</div>'}`;
    $('#hc-ok').onclick = () => { location.hash = `#/checklist?tab=historial&desde=${$('#hc-d').value}&hasta=${$('#hc-h').value}`; };
  }

  async function plantillasCk(main) {
    const [pls, sucs] = await Promise.all([api('/api/checklist/plantillas'), api('/api/sucursales')]);
    main.innerHTML = `${tabsCk('plantillas')}<h1>Plantillas de checklist</h1><p class="sub">Qué tareas tiene cada checklist. Los cambios se aplican desde el próximo checklist que se empiece.</p>
      <div class="toolbar"><div class="spacer"></div><button class="btn" id="pl-new">+ Nueva plantilla</button></div>
      <div class="ck-cards">${pls.map((p) => `<div class="card ck-card ${p.activo ? '' : 'inactive'}"><div class="ck-ico">${CK_ICO[p.tipo]}</div>
        <div class="ck-body"><div class="ck-tit"><b>${esc(p.nombre)}</b>${p.activo ? '' : '<span class="badge">Inactiva</span>'}</div>
          <small>${p.items.length} tareas · ${esc(p.sucursal || 'Todas las sucursales')}${p.hora_limite ? ` · hasta las ${esc(p.hora_limite)}` : ''}</small></div>
        <button class="btn sec" data-pl="${p.id}">Editar</button></div>`).join('')}</div>`;
    const editar = (p) => {
      p = p || { nombre: '', tipo: 'OTRO', sucursal_id: null, hora_limite: '', activo: true, items: [{ seccion: '', texto: '', tipo_valor: null, unidad: '', obligatorio: true }] };
      let items = p.items.map((x) => ({ ...x }));
      const m = modal(`<h2>${p.id ? 'Editar plantilla' : 'Nueva plantilla'}</h2><form id="f-pl">
        <div class="row"><div class="f"><label>Nombre *</label><input name="nombre" maxlength="80" required value="${esc(p.nombre)}"></div>
          <div class="f s"><label>Tipo</label><select name="tipo">${['APERTURA', 'CIERRE', 'OTRO'].map((t) => `<option value="${t}" ${p.tipo === t ? 'selected' : ''}>${CK_ICO[t]} ${t === 'OTRO' ? 'Otro' : t[0] + t.slice(1).toLowerCase()}</option>`).join('')}</select></div>
          <div class="f"><label>Sucursal</label><select name="sucursal_id"><option value="">Todas</option>${sucs.filter((s) => s.activo).map((s) => `<option value="${s.id}" ${p.sucursal_id === s.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>
          <div class="f s"><label>Hora límite</label><input type="time" name="hora_limite" value="${esc(p.hora_limite || '')}"></div></div>
        <h3 class="mt" style="margin-bottom:6px">Tareas</h3><div id="pl-items" class="pl-items"></div><button type="button" class="btn ghost sm" id="pl-add">+ Agregar tarea</button>
        ${p.id ? `<label class="check mt"><input type="checkbox" name="activo" ${p.activo ? 'checked' : ''}> Activa</label>` : ''}
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`, { wide: true });
      const leer = () => { $$('.pl-it', m).forEach((r, n) => { Object.assign(items[n], { seccion: $('[data-k=seccion]', r).value, texto: $('[data-k=texto]', r).value, tipo_valor: $('[data-k=tipo]', r).value || null, unidad: $('[data-k=unidad]', r).value, obligatorio: $('[data-k=obl]', r).checked }); }); };
      const pintarIt = () => {
        $('#pl-items', m).innerHTML = items.map((x, n) => `<div class="pl-it"><input data-k="seccion" placeholder="Sección" value="${esc(x.seccion || '')}" maxlength="60" list="pl-secs">
          <input data-k="texto" placeholder="Tarea" value="${esc(x.texto || '')}" maxlength="200" class="pl-txt">
          <select data-k="tipo"><option value="">Tildar</option><option value="NUMERO" ${x.tipo_valor === 'NUMERO' ? 'selected' : ''}>Número</option><option value="TEXTO" ${x.tipo_valor === 'TEXTO' ? 'selected' : ''}>Texto</option></select>
          <input data-k="unidad" placeholder="°C, $…" value="${esc(x.unidad || '')}" maxlength="20" class="pl-un">
          <label class="check" title="Obligatoria"><input type="checkbox" data-k="obl" ${x.obligatorio ? 'checked' : ''}> Oblig.</label>
          <span class="pl-bt"><button type="button" data-up="${n}" title="Subir">↑</button><button type="button" data-dn="${n}" title="Bajar">↓</button><button type="button" data-rm="${n}" title="Quitar">✕</button></span></div>`).join('')
          + `<datalist id="pl-secs">${[...new Set(items.map((x) => x.seccion).filter(Boolean))].map((s) => `<option value="${esc(s)}">`).join('')}</datalist>`;
        $$('[data-up]', m).forEach((b) => b.onclick = () => { leer(); const n = +b.dataset.up; if (n > 0) [items[n - 1], items[n]] = [items[n], items[n - 1]]; pintarIt(); });
        $$('[data-dn]', m).forEach((b) => b.onclick = () => { leer(); const n = +b.dataset.dn; if (n < items.length - 1) [items[n + 1], items[n]] = [items[n], items[n + 1]]; pintarIt(); });
        $$('[data-rm]', m).forEach((b) => b.onclick = () => { leer(); items.splice(+b.dataset.rm, 1); pintarIt(); });
      };
      pintarIt();
      $('#pl-add', m).onclick = () => { leer(); items.push({ seccion: items.length ? items[items.length - 1].seccion : '', texto: '', tipo_valor: null, unidad: '', obligatorio: true }); pintarIt(); $$('[data-k=texto]', m).at(-1).focus(); };
      $('#f-pl', m).addEventListener('submit', async (e) => { e.preventDefault(); leer(); const f = e.target;
        try { await api(p.id ? '/api/checklist/plantillas/' + p.id : '/api/checklist/plantillas', { method: p.id ? 'PUT' : 'POST', body: { nombre: f.nombre.value, tipo: f.tipo.value, sucursal_id: f.sucursal_id.value || null,
          hora_limite: f.hora_limite.value, activo: f.activo ? f.activo.checked : true, orden: p.orden || 0, items } }); closeModal(); toast('Plantilla guardada'); router(); }
        catch (err) { toast(err.message, true); } });
    };
    $('#pl-new').onclick = () => editar(null);
    $$('[data-pl]').forEach((b) => b.onclick = () => editar(pls.find((p) => p.id == b.dataset.pl)));
  }

  // ---------- Notificaciones push programadas ----------
  const DIAS_C = [[1, 'Lun'], [2, 'Mar'], [3, 'Mié'], [4, 'Jue'], [5, 'Vie'], [6, 'Sáb'], [0, 'Dom']];
  const PANTALLAS = [['', 'Inicio (panel)'], ['#/conteo', 'Conteo de inventario'], ['#/checklist', 'Checklist'], ['#/stock', 'Stock por almacén'], ['#/pedidos', 'Notas de pedido'],
    ['#/programacion', 'Programación'], ['#/mis-horas', 'Mis horas'], ['#/mis-solicitudes', 'Mis solicitudes'], ['#/solicitudes', 'Solicitudes del personal'], ['#/consumos-fudo', 'Consumos desde Fudo']];
  const diasTxt = (ds) => { const s = [...ds].sort().join(','); if (s === '0,1,2,3,4,5,6') return 'Todos los días'; if (s === '1,2,3,4,5') return 'Lunes a viernes'; if (s === '0,3,4,5,6') return 'Miércoles a domingo'; if (s === '0,4,5,6') return 'Jueves a domingo'; if (s === '0,6') return 'Fines de semana';
    return DIAS_C.filter(([n]) => ds.includes(n)).map(([, l]) => l).join(', '); };
  VIEWS.notificaciones = async (main) => {
    const [d, roles] = await Promise.all([api('/api/push/programadas'), api('/api/roles')]);
    const nomRol = (c) => (roles.find((r) => r.codigo === c) || { nombre: c }).nombre;
    const rolesTxt = (rs) => (rs.length ? rs.map(nomRol).join(', ') : 'Todos los usuarios');
    main.innerHTML = `<h1>Notificaciones push</h1><p class="sub">Avisos que llegan al celular de cada usuario, aunque la app esté cerrada. Se programan por rol, días y hora.</p>
      <div class="card" style="background:#eaf2fa;border-color:#c9d6e3"><b>¿Quiénes las reciben?</b> Solo quienes las activaron en su celular (botón <b>🔔 Activar</b> del panel).
        <div class="push-roles">${d.por_rol.map((r) => `<span><b>${esc(nomRol(r.rol))}</b> ${r.activados}/${r.usuarios}</span>`).join('')}</div></div>
      <div class="toolbar mt"><button class="btn sec" id="nt-ya">Enviar ahora…</button><div class="spacer"></div><button class="btn" id="nt-new">+ Nueva programada</button></div>
      ${d.programadas.length ? `<div class="nt-lista">${d.programadas.map((p) => `<div class="card nt-card ${p.activo ? '' : 'inactive'}">
        <div class="nt-hora"><b>${esc(p.hora)}</b><small>${esc(diasTxt(p.dias))}</small></div>
        <div class="nt-cuerpo"><div class="nt-prev"><img src="/icon-192.png" alt=""><div><b>${esc(p.titulo)}</b><span>${esc(p.mensaje)}</span></div></div>
          <div class="muted" style="font-size:.82rem;margin-top:6px">👥 ${esc(rolesTxt(p.roles))}${p.link ? ` · abre ${esc((PANTALLAS.find(([v]) => v === p.link) || ['', p.link])[1])}` : ''}${p.ultimo_envio ? ` · último envío ${fmtFecha(p.ultimo_envio)}` : ''}</div></div>
        <div class="nt-acc"><label class="switch" title="${p.activo ? 'Activa' : 'Pausada'}"><input type="checkbox" data-act="${p.id}" ${p.activo ? 'checked' : ''}><i></i></label>
          <button class="btn ghost sm" data-send="${p.id}">Enviar ahora</button><button class="btn ghost sm" data-ed="${p.id}">Editar</button></div></div>`).join('')}</div>`
        : '<div class="card empty">Todavía no hay notificaciones programadas. Creá la primera, por ejemplo: “Recordar realizar conteo” de miércoles a domingo a la 1:00.</div>'}
      <div class="tip-lic mt" style="background:#eef2f6;border-left-color:#165f96">ℹ️ Se envían a la hora de Argentina. Si el servidor estaba en reposo, la notificación sale apenas se activa, hasta 20 minutos después de la hora programada.</div>
      ${d.envios.length ? `<h2 class="mt" style="margin-top:20px">Últimos envíos</h2><div class="tbl-wrap"><table><thead><tr><th>Fecha</th><th>Notificación</th><th>Para</th><th class="num">Recibidas</th><th class="num">Sin activar</th></tr></thead><tbody>
        ${d.envios.map((e) => `<tr><td class="muted" style="white-space:nowrap">${fmtFecha(e.creado_en)}</td><td><b>${esc(e.titulo || '')}</b> <span class="badge">${e.origen === 'PROGRAMADA' ? 'Programada' : e.origen === 'MANUAL' ? 'Manual' : 'Prueba'}</span><div class="muted" style="font-size:.82rem">${esc(e.mensaje || '')}</div></td>
          <td>${e.origen === 'PRUEBA' ? esc(e.enviado_por_nombre || '') : esc(rolesTxt(String(e.roles || '').split(',').filter(Boolean)))}</td><td class="num"><b>${e.enviados}</b>${Number(e.fallidos) ? ` <span style="color:var(--accent)">(${e.fallidos} fallidas)</span>` : ''}</td><td class="num">${e.sin_activar}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
    const form = (p, soloEnviar = false) => {
      p = p || { titulo: '', mensaje: '', link: '', roles: [], dias: [0, 3, 4, 5, 6], hora: '01:00', activo: true };
      const m = modal(`<h2>${soloEnviar ? 'Enviar ahora' : p.id ? 'Editar notificación' : 'Nueva notificación programada'}</h2><form id="f-nt">
        <div class="row"><div class="f"><label>Título *</label><input name="titulo" maxlength="80" required value="${esc(p.titulo)}" placeholder="Ej.: Conteo"></div>
          <div class="f"><label>Al tocarla abre</label><select name="link">${PANTALLAS.map(([v, l]) => `<option value="${v}" ${p.link === v || (!p.link && !v) ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
        <div class="f mt"><label>Mensaje *</label><textarea name="mensaje" maxlength="300" rows="2" required placeholder="Ej.: Recordar realizar conteo">${esc(p.mensaje)}</textarea></div>
        ${soloEnviar ? '' : `<div class="f mt"><label>Días</label><div class="dias-sel">${DIAS_C.map(([n, l]) => `<label><input type="checkbox" name="dia" value="${n}" ${p.dias.includes(n) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
          <div class="nt-rap"><a href="#" data-r="0,1,2,3,4,5,6">Todos</a><a href="#" data-r="1,2,3,4,5">Lun a vie</a><a href="#" data-r="0,3,4,5,6">Mié a dom</a><a href="#" data-r="0,4,5,6">Jue a dom</a><a href="#" data-r="0,6">Fin de semana</a></div></div>
          <div class="row mt"><div class="f s"><label>Hora</label><input type="time" name="hora" value="${esc(p.hora)}" required></div>
          <div class="f"><p class="stock-hint" style="margin:24px 0 0">La 1:00 del miércoles es la madrugada del martes al miércoles.</p></div></div>`}
        <div class="f mt"><label>Para los roles <span class="muted" style="font-weight:400">(sin marcar = todos)</span></label><div class="chk-grupo">${roles.filter((r) => r.codigo !== 'PROVEEDOR').map((r) => `<label class="check"><input type="checkbox" name="rol" value="${esc(r.codigo)}" ${p.roles.includes(r.codigo) ? 'checked' : ''}> ${esc(r.nombre)}</label>`).join('')}</div></div>
        <div class="nt-prev mt" id="nt-prev"></div>
        ${!soloEnviar && p.id ? `<label class="check mt"><input type="checkbox" name="activo" ${p.activo ? 'checked' : ''}> Activa</label>` : ''}
        <div class="form-actions">${!soloEnviar && p.id ? '<button type="button" class="btn ghost" id="nt-del" style="margin-right:auto;color:var(--accent)">Eliminar</button>' : ''}
          <button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">${soloEnviar ? 'Enviar' : 'Guardar'}</button></div></form>`, { wide: true });
      const f = $('#f-nt', m);
      const prev = () => { $('#nt-prev', m).innerHTML = `<img src="/icon-192.png" alt=""><div><b>${esc(f.titulo.value || 'Título')}</b><span>${esc(f.mensaje.value || 'Mensaje')}</span></div>`; };
      [f.titulo, f.mensaje].forEach((i) => i.addEventListener('input', prev)); prev();
      $$('[data-r]', m).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); const set = a.dataset.r.split(','); $$('input[name=dia]', f).forEach((c) => { c.checked = set.includes(c.value); }); }));
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = { titulo: f.titulo.value, mensaje: f.mensaje.value, link: f.link.value, roles: $$('input[name=rol]:checked', f).map((c) => c.value) };
        try {
          if (soloEnviar) { const r = await api('/api/push/enviar', { method: 'POST', body }); closeModal(); toast(`Enviada a ${r.enviados} ${r.enviados === 1 ? 'dispositivo' : 'dispositivos'}${r.sin_activar ? ` · ${r.sin_activar} sin activar` : ''}`); return router(); }
          Object.assign(body, { dias: $$('input[name=dia]:checked', f).map((c) => Number(c.value)), hora: f.hora.value, activo: f.activo ? f.activo.checked : true });
          await api(p.id ? '/api/push/programadas/' + p.id : '/api/push/programadas', { method: p.id ? 'PUT' : 'POST', body });
          closeModal(); toast('Notificación guardada'); router();
        } catch (err) { toast(err.message, true); }
      });
      if ($('#nt-del', m)) $('#nt-del', m).onclick = async () => { if (!confirm('¿Eliminar esta notificación programada?')) return; try { await api('/api/push/programadas/' + p.id, { method: 'DELETE' }); closeModal(); toast('Eliminada'); router(); } catch (err) { toast(err.message, true); } };
    };
    $('#nt-new').onclick = () => form(null);
    $('#nt-ya').onclick = () => form(null, true);
    $$('[data-ed]').forEach((b) => b.addEventListener('click', () => form(d.programadas.find((p) => p.id == b.dataset.ed))));
    $$('[data-send]').forEach((b) => b.addEventListener('click', async () => {
      try { const r = await api(`/api/push/programadas/${b.dataset.send}/enviar`, { method: 'POST' }); toast(`Enviada a ${r.enviados} ${r.enviados === 1 ? 'dispositivo' : 'dispositivos'}${r.sin_activar ? ` · ${r.sin_activar} sin activar` : ''}`); router(); }
      catch (err) { toast(err.message, true); }
    }));
    $$('[data-act]').forEach((c) => c.addEventListener('change', async () => {
      const p = d.programadas.find((x) => x.id == c.dataset.act);
      try { await api('/api/push/programadas/' + p.id, { method: 'PUT', body: { ...p, activo: c.checked } }); toast(c.checked ? 'Activada' : 'Pausada'); router(); } catch (err) { toast(err.message, true); c.checked = !c.checked; }
    }));
  };

  // ---------- Conteo de inventario (celular) ----------
  VIEWS.conteo = async (main) => {
    const id = new URLSearchParams(location.hash.split('?')[1] || '').get('id');
    if (id) return vistaContar(main, Number(id));
    const lista = await api('/api/conteos');
    const enCurso = lista.filter((c) => c.estado === 'EN_CURSO'), hist = lista.filter((c) => c.estado !== 'EN_CURSO');
    const pct = (c) => (c.total ? Math.min(100, Math.round((c.contados / c.total) * 100)) : 0);
    main.innerHTML = `<h1>Conteo de inventario</h1><p class="sub">Contá el stock desde el celular. Pueden contar varias personas a la vez, aunque el conteo lo haya abierto otro: cada producto se guarda al instante.${puede('cerrarConteo') || puede('ajustar') ? ' Al terminar, revisás las diferencias y cerrás el conteo (los productos sin contar se pueden omitir).' : ''}</p>
      ${puede('contar') ? '<div class="toolbar"><div class="spacer"></div><button class="btn" id="ct-new">+ Nuevo conteo</button></div>' : ''}
      ${enCurso.length ? `<div class="ct-cards">${enCurso.map((c) => `<a class="card ct-card" href="#/conteo?id=${c.id}">
          <div class="ct-card-top"><b class="ct-rubro">${esc(c.categoria || 'Todos los rubros')}</b><span class="badge b-PENDIENTE">En curso</span></div>
          <div class="muted" style="font-size:.85rem">📍 ${esc(c.almacen)} · ${c.ciego ? 'ciego' : 'con stock visible'} · por ${esc(c.creado_por)}, ${fmtFecha(c.creado_en)}</div>
          <div class="ct-bar"><i style="width:${pct(c)}%"></i></div><div class="ct-card-foot"><span><b>${c.contados}</b> de ${c.total} contados${c.personas ? ` · ${c.personas} ${c.personas === 1 ? 'persona' : 'personas'}` : ''}</span><span class="btn sm">Contar →</span></div></a>`).join('')}</div>`
        : '<div class="card empty">No hay conteos en curso.</div>'}
      ${hist.length ? `<div class="toolbar" style="margin-top:22px"><h2 style="margin:0">Historial</h2><div class="spacer"></div><select id="ct-filtro" aria-label="Filtrar por rubro"><option value="">Todos los rubros</option>${[...new Set(hist.map((c) => c.categoria || '(todos)'))].sort().map((r) => `<option>${esc(r)}</option>`).join('')}</select></div>
        <div class="tbl-wrap"><table><thead><tr><th>#</th><th>Rubro</th><th>Almacén</th><th>Estado</th><th class="num">Contados</th><th>Cerrado</th><th></th></tr></thead><tbody id="ct-hist">
        ${hist.map((c) => `<tr data-rubro="${esc(c.categoria || '(todos)')}"><td>${c.id}</td><td><b>${esc(c.categoria || 'Todos los rubros')}</b></td><td>${esc(c.almacen)}</td><td><span class="badge ${c.estado === 'APLICADO' ? 'b-COMPLETADO' : ''}">${c.estado === 'APLICADO' ? 'Aplicado' : 'Anulado'}</span></td>
          <td class="num">${c.contados}</td><td class="muted">${c.cerrado_en ? fmtFecha(c.cerrado_en) : ''}${c.cerrado_por ? ' · ' + esc(c.cerrado_por) : ''}</td>
          <td class="num nowrap"><a class="btn ghost sm" href="#/conteo?id=${c.id}">Ver</a>${S.user.rol === 'ADMIN' ? `<button class="btn ghost sm el-x" data-elct="${c.id}" title="Eliminar conteo">🗑</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
    $$('[data-elct]').forEach((b) => (b.onclick = () => { const c = lista.find((x) => x.id == b.dataset.elct);
      modalEliminar({ titulo: `el conteo #${c.id}`, que: 'conteo', aplicado: c.estado === 'APLICADO' && !!c.movimiento_id, url: '/api/conteos/' + c.id, alTerminar: () => router(),
        detalle: `${esc(c.categoria || 'Todos los rubros')} · ${esc(c.almacen)} · ${c.estado === 'APLICADO' ? 'aplicado' : c.estado === 'ANULADO' ? 'anulado' : 'en curso'} · ${c.contados} contados.` }); }));
    if ($('#ct-filtro')) $('#ct-filtro').onchange = (e) => $$('#ct-hist tr').forEach((tr) => { tr.hidden = !!e.target.value && tr.dataset.rubro !== e.target.value; });
    if ($('#ct-new')) $('#ct-new').onclick = async () => {
      const prods = await api('/api/productos');
      const cats = [...new Set(prods.filter((p) => p.gestion_stock !== false && p.activo !== false).map((p) => p.categoria).filter(Boolean))].sort();
      const alms = S.almacenes.filter((a) => a.activo);
      const m = modal(`<h2>Nuevo conteo</h2><form id="f-ct">
        <div class="f"><label>Almacén</label><select name="almacen_id">${alms.map((a) => `<option value="${a.id}">${esc(a.nombre)}</option>`).join('')}</select></div>
        <div class="f mt"><label>Rubro a contar</label><select name="categoria" id="ct-rub"></select>
          <p class="stock-hint" id="ct-ocup" style="margin-top:6px"></p></div>
        ${puede('ajustar') ? '<label class="check mt"><input type="checkbox" name="ciego" checked> Conteo ciego: quien cuenta no ve el stock del sistema (recomendado)</label>' : ''}
        <div class="f mt"><label>Observación</label><input name="observacion" maxlength="500" placeholder="Ej.: conteo mensual, cierre de noviembre"></div>
        <p class="stock-hint mt">Conviene contar con el local cerrado o sin movimientos: al aplicar, el stock pasa a ser lo contado.</p>
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Empezar a contar</button></div></form>`);
      // Rubros ocupados en el almacén elegido: se pueden abrir varios conteos a la vez si son de rubros distintos
      const opciones = () => {
        const alm = Number(m.querySelector('[name=almacen_id]').value), abiertos = enCurso.filter((c) => c.almacen_id === alm), ocup = new Set(abiertos.map((c) => c.categoria || ''));
        const hayTodos = ocup.has(''), hayAlguno = abiertos.length > 0;
        $('#ct-rub', m).innerHTML = cats.map((c) => `<option value="${esc(c)}" ${ocup.has(c) || hayTodos ? 'disabled' : ''}>${esc(c)}${ocup.has(c) ? ' · ya en curso' : ''}</option>`).join('')
          + `<option value="" ${hayAlguno ? 'disabled' : ''}>Todos los rubros${hayTodos ? ' · ya en curso' : hayAlguno ? ' · no disponible: hay conteos por rubro en curso' : ''}</option>`;
        const libre = [...$('#ct-rub', m).options].find((o) => !o.disabled); if (libre) libre.selected = true;
        $('#ct-ocup', m).textContent = abiertos.length ? `En curso en este almacén: ${abiertos.map((c) => c.categoria || 'todos los rubros').join(', ')}. Podés abrir otro de un rubro distinto.` : 'Podés abrir varios conteos a la vez en este almacén, uno por rubro.';
        m.querySelector('button.btn:not(.sec)').disabled = !libre;
      };
      m.querySelector('[name=almacen_id]').onchange = opciones; opciones();
      $('#f-ct', m).addEventListener('submit', async (e) => {
        e.preventDefault(); const f = e.target;
        try {
          const r = await api('/api/conteos', { method: 'POST', body: { almacen_id: Number(f.almacen_id.value), categoria: f.categoria.value, ciego: f.ciego ? f.ciego.checked : true, observacion: f.observacion.value } });
          closeModal(); location.hash = '#/conteo?id=' + r.id;
        } catch (err) { toast(err.message, true); }
      });
    };
  };

  async function vistaContar(main, id) {
    let d = await api('/api/conteos/' + id);
    const abierto = d.estado === 'EN_CURSO';
    const st = { filtro: abierto ? 'pend' : 'todos', q: '', cat: '' };
    const pend = new Map(); // producto_id → timeout de guardado
    const prodPorId = () => new Map(d.productos.map((p) => [p.id, p]));
    const cats = [...new Set(d.productos.map((p) => p.categoria).filter(Boolean))];
    const scan = 'BarcodeDetector' in window;
    main.innerHTML = `<div class="ct-top">
        <div class="ct-titulo"><a href="#/conteo" class="ct-back">←</a><div><b>${esc(d.almacen)}</b><small>Conteo #${d.id}${d.categoria ? ' · ' + esc(d.categoria) : ''}${abierto ? (d.ciego && !d.ve_sistema ? ' · ciego' : '') : ` · ${d.estado === 'APLICADO' ? 'Aplicado' : 'Anulado'}`}</small></div>
          ${abierto ? '<button class="btn ghost sm" id="ct-ref" title="Actualizar">🔄</button>' : ''}</div>
        <div class="ct-bar"><i id="ct-bar"></i></div><div class="ct-prog" id="ct-prog"></div>
        ${abierto ? `<div class="ct-busca"><input id="ct-q" type="search" placeholder="Buscar o escanear código…" autocomplete="off" enterkeyhint="search">${scan ? '<button class="btn" id="ct-scan" title="Escanear con la cámara">📷</button>' : ''}</div>` : ''}
        <div class="ct-chips" id="ct-chips"></div>
        ${cats.length > 1 ? `<select id="ct-cat" class="ct-cat"><option value="">Todas las categorías</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select>` : ''}
      </div>
      <div id="ct-list" class="ct-list"></div>
      ${abierto ? `<div class="ct-pie">${d.puede_aplicar ? '<button class="btn" id="ct-aplicar">Revisar y cerrar</button>' : '<a class="btn" href="#/conteo">Terminé de contar</a>'}
        ${d.puede_anular ? '<button class="btn ghost sm" id="ct-anular">Anular</button>' : ''}${S.user.rol === 'ADMIN' ? '<button class="btn ghost sm" id="ct-elim">🗑 Eliminar</button>' : ''}</div>` : S.user.rol === 'ADMIN' ? '<div class="ct-pie"><button class="btn ghost sm" id="ct-elim">🗑 Eliminar conteo</button></div>' : ''}`;
    const conDif = (p) => p.contado !== null && p.sistema !== null && p.contado !== p.sistema;
    const chips = () => {
      const c = d.productos.filter((p) => p.contado !== null).length, tot = d.productos.length;
      const dif = d.productos.filter(conDif).length;
      const opts = [['pend', `Pendientes ${tot - c}`], ['cont', `Contados ${c}`], ['todos', 'Todos']];
      if (d.ve_sistema) opts.push(['dif', `Con diferencia ${dif}`]);
      $('#ct-chips').innerHTML = opts.map(([k, l]) => `<button class="ct-chip ${st.filtro === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('');
      $$('[data-f]').forEach((b) => b.onclick = () => { st.filtro = b.dataset.f; pintar(); });
      const enAl = d.productos.filter((p) => p.en_alcance), cc = enAl.filter((p) => p.contado !== null).length;
      $('#ct-bar').style.width = (enAl.length ? Math.round((cc / enAl.length) * 100) : 0) + '%';
      $('#ct-prog').innerHTML = `<b>${cc}</b> de ${enAl.length} productos contados${dif && d.ve_sistema ? ` · <span style="color:var(--accent)">${dif} con diferencia</span>` : ''}`;
    };
    const fila = (p) => {
      const dif = conDif(p) ? p.contado - p.sistema : 0;
      return `<div class="ct-row ${p.contado !== null ? 'ok' : ''} ${dif ? 'dif' : ''}" data-p="${p.id}">
        <div class="ct-info"><b>${esc(p.nombre)}</b><small>${esc(p.codigo)}${p.categoria ? ' · ' + esc(p.categoria) : ''}${p.sistema !== null ? ` · sistema <b>${p.sistema}</b>` : ''}</small>
          <small class="ct-est">${p.contado !== null ? `✓ ${esc(p.contado_por || '')}${dif ? ` · <b>${dif > 0 ? '+' : ''}${dif}</b>` : ''}` : ''}</small></div>
        ${abierto ? `<div class="ct-qty"><button class="ct-b" data-a="-1" aria-label="Restar">−</button><input type="number" inputmode="numeric" min="0" step="1" value="${p.contado ?? ''}" placeholder="—" aria-label="Cantidad contada de ${esc(p.nombre)}"><button class="ct-b" data-a="1" aria-label="Sumar">+</button>
          <button class="ct-mas" data-sum title="Sumar lo encontrado en otro lugar">＋ sumar</button></div>`
          : `<div class="ct-final"><b>${p.contado ?? '—'}</b>${dif ? `<small style="color:var(--accent)">${dif > 0 ? '+' : ''}${dif}</small>` : ''}</div>`}</div>`;
    };
    const visibles = () => {
      const q = st.q.toLowerCase();
      return d.productos.filter((p) => (!st.cat || p.categoria === st.cat)
        && (!q || p.nombre.toLowerCase().includes(q) || p.codigo.toLowerCase().includes(q) || (p.codigo_barras || '').includes(q))
        && (st.filtro === 'todos' || (st.filtro === 'pend' && p.contado === null) || (st.filtro === 'cont' && p.contado !== null) || (st.filtro === 'dif' && conDif(p))));
    };
    const pintar = () => {
      chips();
      const v = visibles();
      $('#ct-list').innerHTML = v.length ? v.slice(0, 300).map(fila).join('') + (v.length > 300 ? `<p class="muted">Y ${v.length - 300} más: buscá para encontrarlos.</p>` : '')
        : `<div class="card empty">${st.filtro === 'pend' && !st.q ? '🎉 No quedan productos pendientes.' : 'Nada para mostrar con este filtro.'}</div>`;
      if (abierto) enlazar();
    };
    const guardar = (p, valor, sumar = false) => {
      const row = $(`.ct-row[data-p="${p.id}"]`);
      clearTimeout(pend.get(p.id));
      pend.set(p.id, setTimeout(async () => {
        if (row) row.classList.add('guardando');
        try {
          if (valor === null) { await api(`/api/conteos/${id}/items/${p.id}`, { method: 'DELETE' }); p.contado = null; p.contado_por = null; }
          else { const r = await api(`/api/conteos/${id}/items`, { method: 'PUT', body: { producto_id: p.id, cantidad: valor, sumar } }); p.contado = r.cantidad; p.contado_por = S.user.nombre; }
          pend.delete(p.id);
          const nr = $(`.ct-row[data-p="${p.id}"]`);
          if (nr) { const foco = document.activeElement && nr.contains(document.activeElement); nr.outerHTML = fila(p); if (abierto) enlazar(); if (foco) { const i = $(`.ct-row[data-p="${p.id}"] input`); if (i) i.focus(); } }
          chips();
        } catch (err) { toast(err.message, true); if (row) row.classList.remove('guardando'); }
      }, sumar ? 0 : 600));
    };
    const enlazar = () => {
      const pm = prodPorId();
      $$('.ct-row').forEach((row) => {
        if (row.dataset.ok) return; row.dataset.ok = 1;
        const p = pm.get(Number(row.dataset.p)); const inp = $('input', row);
        inp.addEventListener('input', () => { const v = inp.value === '' ? null : Math.max(0, Math.floor(Number(inp.value))); if (v === null || Number.isFinite(v)) guardar(p, v); });
        inp.addEventListener('focus', () => inp.select());
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const sig = row.nextElementSibling && $('input', row.nextElementSibling); if (sig) sig.focus(); else inp.blur(); } });
        $$('.ct-b', row).forEach((b) => b.addEventListener('click', () => { const v = Math.max(0, (Number(inp.value) || 0) + Number(b.dataset.a)); inp.value = v; guardar(p, v); }));
        $('[data-sum]', row).addEventListener('click', () => sumarModal(p));
      });
    };
    const sumarModal = (p) => {
      const m = modal(`<h2>Sumar a ${esc(p.nombre)}</h2><p class="sub" style="margin-top:-6px">Ya contados: <b>${p.contado ?? 0}</b>. ¿Cuántos más encontraste (otra heladera, estante, depósito)?</p>
        <form id="f-sum"><input name="n" type="number" inputmode="numeric" min="1" step="1" required autofocus style="font-size:1.4rem;text-align:center">
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Sumar</button></div></form>`);
      setTimeout(() => $('input', m).focus(), 50);
      $('#f-sum', m).addEventListener('submit', (e) => { e.preventDefault(); const n = Math.floor(Number(e.target.n.value)); if (n > 0) { closeModal(); guardar(p, n, true); toast(`+${n} ${p.nombre}`); } });
    };
    const irA = (p) => {
      st.q = ''; if ($('#ct-q')) $('#ct-q').value = ''; st.cat = ''; if ($('#ct-cat')) $('#ct-cat').value = '';
      if (!visibles().includes(p)) st.filtro = 'todos';
      pintar();
      const row = $(`.ct-row[data-p="${p.id}"]`);
      if (row) { row.scrollIntoView({ block: 'center' }); row.classList.add('resaltar'); setTimeout(() => row.classList.remove('resaltar'), 1600); const i = $('input', row); if (i) setTimeout(() => i.focus(), 250); }
    };
    const porCodigo = async (cod) => {
      cod = String(cod || '').trim(); if (!cod) return;
      const local = d.productos.find((p) => p.codigo_barras === cod || p.codigo.toUpperCase() === cod.toUpperCase());
      if (local) return irA(local);
      const r = await api('/api/productos/barras/' + encodeURIComponent(cod));
      if (r.encontrado) {
        const p = prodPorId().get(r.producto.id);
        if (p) return irA(p);
        return toast(`${r.producto.nombre} no tiene gestión de stock`, true);
      }
      if (!/^\d{6,}$/.test(cod)) return; // no parece un código de barras: queda como búsqueda
      const m = modal(`<h2>Código ${esc(cod)}</h2><p class="sub" style="margin-top:-6px">No está asociado a ningún producto. Elegí cuál es y queda guardado para la próxima.</p>
        <input id="as-q" type="search" placeholder="Buscar producto…" autofocus><div id="as-l" class="as-lista"></div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button></div>`);
      const pintarL = () => { const q = $('#as-q', m).value.toLowerCase(); $('#as-l', m).innerHTML = d.productos.filter((p) => !q || p.nombre.toLowerCase().includes(q) || p.codigo.toLowerCase().includes(q)).slice(0, 40)
        .map((p) => `<button class="as-it" data-id="${p.id}"><b>${esc(p.nombre)}</b><small>${esc(p.codigo)}${p.codigo_barras ? ' · ya tiene ' + esc(p.codigo_barras) : ''}</small></button>`).join('');
        $$('.as-it', m).forEach((b) => b.onclick = async () => { try { await api(`/api/productos/${b.dataset.id}/barras`, { method: 'PUT', body: { codigo_barras: cod } }); const p = prodPorId().get(Number(b.dataset.id)); p.codigo_barras = cod; closeModal(); toast('Código asociado'); irA(p); } catch (err) { toast(err.message, true); } }); };
      $('#as-q', m).addEventListener('input', pintarL); pintarL();
    };
    const escanear = async () => {
      let stream, activo = true;
      const m = modal(`<h2>Escanear código</h2><div class="scan-box"><video id="sc-v" playsinline muted></video><i></i></div><p class="stock-hint" style="text-align:center">Apuntá al código de barras del producto.</p>
        <div class="form-actions"><button class="btn sec" data-close id="sc-x">Cerrar</button></div>`);
      const parar = () => { activo = false; if (stream) stream.getTracks().forEach((t) => t.stop()); };
      $$('[data-close]', m).forEach((b) => b.addEventListener('click', parar));
      $('.modal-bg').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-bg')) parar(); });
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        const v = $('#sc-v', m); v.srcObject = stream; await v.play();
        const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'] });
        const loop = async () => {
          if (!activo) return;
          try { const r = await det.detect(v); if (r.length) { parar(); closeModal(); if (navigator.vibrate) navigator.vibrate(80); return porCodigo(r[0].rawValue); } } catch (_) { /* cuadro sin leer */ }
          setTimeout(loop, 250);
        };
        loop();
      } catch (err) { parar(); closeModal(); toast('No se pudo abrir la cámara: ' + err.message, true); }
    };
    const recargar = async () => {
      if (pend.size || (document.activeElement && document.activeElement.closest && document.activeElement.closest('.ct-row'))) return;
      const y = window.scrollY; d = await api('/api/conteos/' + id); pintar(); window.scrollTo(0, y);
    };
    if (abierto) {
      $('#ct-q').addEventListener('input', (e) => { st.q = e.target.value.trim(); if (st.q && st.filtro === 'pend') st.filtro = 'todos'; pintar(); });
      $('#ct-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const v = visibles(); if (v.length === 1) irA(v[0]); else porCodigo(e.target.value).catch((err) => toast(err.message, true)); } });
      if ($('#ct-scan')) $('#ct-scan').onclick = escanear;
      $('#ct-ref').onclick = () => recargar().then(() => toast('Actualizado'));
      clearInterval(VIEWS.conteo._t); VIEWS.conteo._t = setInterval(() => { if (!location.hash.startsWith('#/conteo?id=' + id)) return clearInterval(VIEWS.conteo._t); recargar().catch(() => {}); }, 20000);
      if ($('#ct-anular')) $('#ct-anular').onclick = async () => {
        if (!confirm('¿Anular este conteo? Se descarta lo contado y el stock no cambia.')) return;
        try { await api(`/api/conteos/${id}/anular`, { method: 'POST' }); toast('Conteo anulado'); location.hash = '#/conteo'; } catch (err) { toast(err.message, true); }
      };
      if ($('#ct-aplicar')) $('#ct-aplicar').onclick = async () => {
        await recargar();
        const contados = d.productos.filter((p) => p.contado !== null);
        const difs = contados.filter(conDif).sort((a, b) => Math.abs(b.contado - b.sistema) - Math.abs(a.contado - a.sistema));
        const pendientes = d.productos.filter((p) => p.en_alcance && p.contado === null);
        const sinContar = pendientes.filter((p) => p.sistema > 0);
        const neto = difs.reduce((a, p) => a + (p.contado - p.sistema), 0);
        if (!contados.length) { toast('Todavía no se contó ningún producto: contá al menos uno o anulá el conteo', true); return; }
        const m = modal(`<h2>Revisar y cerrar el conteo</h2>
          <p class="muted" style="margin-top:-4px">${esc(d.categoria || 'Todos los rubros')} · ${esc(d.almacen)} · abierto por ${esc(d.creado_por)}</p>
          <div class="resumen" style="margin-bottom:12px"><a><span>Contados</span><b>${contados.length}</b><small>de ${contados.length + pendientes.length}</small></a><a><span>Con diferencia</span><b style="${difs.length ? 'color:var(--accent)' : ''}">${difs.length}</b></a>
            <a><span>Diferencia neta</span><b>${neto > 0 ? '+' : ''}${neto}</b><small>unidades</small></a><a><span>Sin contar</span><b>${pendientes.length}</b><small>${sinContar.length} con stock</small></a></div>
          ${difs.length ? `<div class="tbl-wrap" style="max-height:300px;overflow:auto"><table><thead><tr><th>Producto</th><th class="num">Sistema</th><th class="num">Contado</th><th class="num">Diferencia</th></tr></thead><tbody>
            ${difs.map((p) => `<tr><td>${esc(p.nombre)}</td><td class="num">${p.sistema}</td><td class="num"><b>${p.contado}</b></td><td class="num" style="color:${p.contado < p.sistema ? 'var(--accent)' : 'var(--ok)'}"><b>${p.contado > p.sistema ? '+' : ''}${p.contado - p.sistema}</b></td></tr>`).join('')}</tbody></table></div>`
            : '<div class="card" style="background:#e9f5ee;border-color:#b9dcc6">✅ Lo contado coincide con el sistema.</div>'}
          ${pendientes.length ? `<div class="f mt ct-omit"><label>Hay ${pendientes.length} ${pendientes.length === 1 ? 'producto sin contar' : 'productos sin contar'}: ¿qué hacemos con ${pendientes.length === 1 ? 'él' : 'ellos'}?</label>
            <label class="check"><input type="radio" name="nc" value="MANTENER" checked> <span><b>Omitirlos</b>: se cierra igual y su stock queda como está</span></label>
            ${sinContar.length ? `<label class="check"><input type="radio" name="nc" value="CERO"> <span><b>Ponerlos en 0</b>: no hay ninguno (${sinContar.length} tienen stock en el sistema)</span></label>` : ''}
            <details class="stock-hint"><summary>Ver los productos sin contar</summary>${pendientes.map((p) => esc(p.nombre) + (p.sistema ? ' (' + p.sistema + ')' : '')).join(', ')}</details></div>` : ''}
          <p class="stock-hint mt">Al cerrar, el stock de ${esc(d.almacen)} pasa a ser lo contado y queda un movimiento de <b>Ajuste</b>. El stock del sistema se toma en este momento.</p>
          <div class="form-actions"><button class="btn sec" data-close>Seguir contando</button><button class="btn" id="ap-ok">Cerrar y aplicar</button></div>`, { wide: true });
        $('#ap-ok', m).onclick = async () => {
          const nc = $('input[name=nc]:checked', m);
          try {
            const r = await api(`/api/conteos/${id}/aplicar`, { method: 'POST', body: { no_contados: nc ? nc.value : 'MANTENER' } });
            closeModal(); toast((r.movimiento_id ? `Conteo cerrado: ${r.productos_ajustados} productos ajustados` : 'Conteo cerrado: no había diferencias') + (pendientes.length && (!nc || nc.value === 'MANTENER') ? ` · ${pendientes.length} omitidos` : '')); location.hash = '#/conteo';
          } catch (err) { toast(err.message, true); }
        };
      };
    }
    if ($('#ct-cat')) $('#ct-cat').addEventListener('change', (e) => { st.cat = e.target.value; pintar(); });
    if ($('#ct-elim')) $('#ct-elim').onclick = () => modalEliminar({ titulo: `el conteo #${d.id}`, que: 'conteo', aplicado: d.estado === 'APLICADO' && !!d.movimiento_id, url: '/api/conteos/' + d.id,
      alTerminar: () => { location.hash = '#/conteo'; }, detalle: `${esc(d.categoria || 'Todos los rubros')} · ${esc(d.almacen)} · ${d.contados} contados${d.estado === 'EN_CURSO' ? ' (en curso: se descarta lo contado)' : ''}.` });
    pintar();
  }

  // ---------- Mis horas (empleado) ----------
  // ---------- Consumo del personal (cuenta corriente en Fudo) ----------
  const fmtPesos = (n) => '$ ' + Math.round(n || 0).toLocaleString('es-AR');
  const mesActual = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const selMes = (id, val) => { const ops = []; const d = new Date(); d.setDate(1);
    for (let i = 0; i < 12; i++) { const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; ops.push(`<option value="${v}" ${v === val ? 'selected' : ''}>${d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })}</option>`); d.setMonth(d.getMonth() - 1); }
    return `<select id="${id}">${ops.join('')}</select>`; };
  const hayDesc = (items) => items.some((x) => x.importe != null && x.importe_lista != null && Math.abs(x.importe_lista - x.importe) >= 0.01);
  const tablaConsumos = (items, conEmpleado = false) => { const dsc = hayDesc(items); return `<div class="tbl-wrap"><table><thead><tr><th>Fecha</th>${conEmpleado ? '<th>Empleado</th>' : ''}<th>Sucursal</th><th>Producto</th><th class="num">Cant.</th>${dsc ? '<th class="num">Precio</th><th class="num">Descuento</th>' : ''}<th class="num">Importe</th><th></th></tr></thead><tbody>
    ${items.map((x) => `<tr><td>${fmtFecha(x.fecha)}</td>${conEmpleado ? `<td>${esc(x.empleado)}</td>` : ''}<td><span class="badge suc-chip ${x.cuenta === 'bar' ? 'bar' : 'gal'}">${esc(String(x.sucursal).replace(/^VINILO\s*/i, ''))}</span></td>
      <td>${esc(x.nombre)}</td><td class="num">${fmtN(x.cantidad)}</td>${dsc ? `<td class="num muted">${x.importe_lista == null ? '—' : fmtPesos(x.importe_lista)}</td><td class="num">${x.importe != null && x.importe_lista != null && x.importe_lista - x.importe >= 0.01 ? `<span class="cp-desc">−${fmtPesos(x.importe_lista - x.importe)}</span>` : ''}</td>` : ''}<td class="num">${x.importe === null ? '<span class="muted">—</span>' : fmtPesos(x.importe)}</td>
      <td>${x.estado === 'BORRADOR' ? '<span class="badge b-PENDIENTE" title="La importación todavía no se confirmó">Pendiente</span>' : x.estado === 'CARGA_INICIAL' ? '<span class="muted" title="Traído de Fudo como carga inicial (no movió stock)">carga inicial</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`; };

  // Excel de consumos del personal: resumen, por producto, detalle y una hoja por empleado
  const sucCorta = (x) => String(x.sucursal || '').replace(/^VINILO\s*/i, '');
  const estConsumo = (x) => (x.estado === 'BORRADOR' ? 'Pendiente de confirmar' : x.estado === 'CARGA_INICIAL' ? 'Carga inicial' : 'Confirmado');
  const filasDetalle = (items, conEmp) => [[ 'Fecha', ...(conEmp ? ['Empleado'] : []), 'Local', 'Producto', 'Cantidad', 'Precio', 'Descuento', 'A pagar', 'Estado'],
    ...[...items].sort((a, b) => new Date(a.fecha) - new Date(b.fecha)).map((x) => [new Date(x.fecha), ...(conEmp ? [x.empleado] : []), sucCorta(x), x.nombre, Number(x.cantidad) || 0,
      x.importe_lista == null ? '' : Number(x.importe_lista), x.importe == null || x.importe_lista == null ? '' : Math.round((x.importe_lista - x.importe) * 100) / 100, x.importe === null ? '' : Number(x.importe) || 0, estConsumo(x)])];
  const fmtDet = (conEmp) => (conEmp ? { 0: 'fechahora', 4: 'num', 5: 'pesos', 6: 'pesos', 7: 'pesos' } : { 0: 'fechahora', 3: 'num', 4: 'pesos', 5: 'pesos', 6: 'pesos' });
  function excelConsumos(mes, empleados, nombreArchivo) {
    const todos = empleados.flatMap((e) => e.items);
    const porProd = new Map(); for (const x of todos) { const k = x.nombre; const p = porProd.get(k) || [k, 0, 0, new Set()]; p[1] += Number(x.cantidad) || 0; p[2] += Number(x.importe) || 0; p[3].add(x.empleado || ''); porProd.set(k, p); }
    const hojas = [];
    if (empleados.length > 1) {
      hojas.push({ nombre: 'Resumen', totales: true, formatos: { 1: 'num', 2: 'pesos', 3: 'pesos', 4: 'pesos' },
        filas: [['Empleado', 'Productos', 'Precio', 'Descuento', 'A pagar'], ...empleados.map((e) => { const l = e.items.reduce((t, x) => t + (Number(x.importe_lista) || 0), 0); return [e.empleado, Number(e.unidades) || 0, l, Math.round((l - (Number(e.total) || 0)) * 100) / 100, Number(e.total) || 0]; })] });
      hojas.push({ nombre: 'Por producto', totales: true, formatos: { 1: 'num', 2: 'pesos', 3: 'entero' },
        filas: [['Producto', 'Cantidad', 'Importe', 'Empleados'], ...[...porProd.values()].sort((a, b) => b[2] - a[2]).map((p) => [p[0], p[1], p[2], p[3].size])] });
      hojas.push({ nombre: 'Detalle', soloExcel: true, totales: true, formatos: fmtDet(true), filas: filasDetalle(todos, true) });
    }
    for (const e of empleados) hojas.push({ nombre: e.empleado, totales: true, formatos: fmtDet(false), filas: filasDetalle(e.items, false) });
    descargarExcel(nombreArchivo || `Consumo personal ${mes}.xlsx`, hojas);
  }

  // ---------- Liquidación de sueldos ----------
  const hhmm = (h) => { const m = Math.round((Number(h) || 0) * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
  const LIQ_EST = { BORRADOR: ['Borrador', 'b-PENDIENTE'], CERRADA: ['Cerrada', 'b-APROBADA'], ANULADA: ['Anulada', 'b-CANCELADO'] };
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const diaISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const perLbl = (d1, d2) => `${fmtDia(d1)} al ${fmtDia(d2)}`;
  // Hojas del recibo (para Excel/PDF): conceptos, haberes, descuentos y neto
  const hojaRecibo = (it, liq) => ({ nombre: it.nombre, formatos: { 2: 'pesos', 3: 'pesos' }, filas: [
    ['Concepto', 'Detalle', 'Haberes', 'Descuentos'],
    ...it.lineas.map((l) => [l.concepto, l.detalle || '', l.tipo === 'H' ? l.importe : '', l.tipo === 'D' ? l.importe : '']),
    ['', '', '', ''],
    ['Total haberes', '', it.haberes, ''], ['Total descuentos', '', '', it.descuentos],
    ['NETO A COBRAR', `${liq.nombre || 'Liquidación'} · ${perLbl(liq.desde, liq.hasta)}`, it.neto, ''],
    ['', '', '', ''],
    ['Horas trabajadas', `${hhmm(it.datos.horas)} h · ${it.datos.dias || 0} días · nocturnas ${hhmm(it.datos.horas_nocturnas)} · feriado ${hhmm(it.datos.horas_feriado)}${it.datos.horas_extra ? ` · extra ${hhmm(it.datos.horas_extra)}` : ''}`, '', ''],
    ...(it.pagado ? [['Pagado', `${fmtFecha(it.pagado_en)}${it.medio_pago ? ' · ' + it.medio_pago : ''}`, '', '']] : []),
    ['Firma del empleado', '', '', ''],
  ] });
  const hojaResumen = (liq) => ({ nombre: 'Resumen', totales: true, formatos: { 2: 'num', 3: 'pesos', 4: 'pesos', 5: 'pesos', 6: 'pesos', 7: 'pesos' }, filas: [
    ['Empleado', 'Forma de pago', 'Horas', 'Haberes', 'Adelantos', 'Consumos', 'Otros descuentos', 'Neto', 'Pagado'],
    ...liq.items.map((it) => { const dsc = (c) => it.lineas.filter((l) => l.tipo === 'D' && l.concepto === c).reduce((t, l) => t + l.importe, 0); const ad = dsc('Adelanto de sueldo'), co = dsc('Consumos del personal');
      return [it.nombre, liq.modalidades[it.datos.modalidad] || 'Sin configurar', Number(it.datos.horas) || 0, it.haberes, ad, co, Math.round((it.descuentos - ad - co) * 100) / 100, it.neto, it.pagado ? `Sí${it.medio_pago ? ' (' + it.medio_pago + ')' : ''}` : 'No']; }),
  ] });

  VIEWS.sueldos = async (main) => {
    const qs = new URLSearchParams(location.hash.split('?')[1] || '');
    const liqId = Number(qs.get('id')) || null;
    const tab = qs.get('t') || 'liq';
    if (liqId) return verLiquidacion(main, liqId);
    main.innerHTML = `<h1>Liquidación de sueldos</h1><p class="sub">Liquidación interna: horas fichadas, sueldos, recargos, adelantos, consumos y ajustes. Elegís el período que quieras.</p>
      <div class="tabs gf-tabs"><a class="${tab === 'liq' ? 'on' : ''}" href="#/sueldos">Liquidaciones</a><a class="${tab === 'cfg' ? 'on' : ''}" href="#/sueldos?t=cfg">Cómo cobra cada uno</a><a class="${tab === 'fer' ? 'on' : ''}" href="#/sueldos?t=fer">Feriados y recargos</a></div>
      <div id="su-body"><p class="muted">Cargando…</p></div>`;
    const body = $('#su-body');
    if (tab === 'cfg') return configSueldos(body);
    if (tab === 'fer') return feriadosSueldos(body);
    const lista = await api('/api/sueldos/liquidaciones');
    body.innerHTML = `<div class="toolbar"><button class="btn" id="su-nueva">+ Nueva liquidación</button></div>
      ${lista.length ? `<div class="tbl-wrap"><table><thead><tr><th>Liquidación</th><th>Período</th><th>Estado</th><th class="num">Empleados</th><th class="num">Neto</th><th class="num">Pagado</th><th></th></tr></thead><tbody>
      ${lista.map((l) => `<tr class="${l.estado === 'ANULADA' ? 'muted' : ''}"><td><b>${esc(l.nombre || `Liquidación #${l.id}`)}</b></td><td>${perLbl(l.desde, l.hasta)}</td><td><span class="badge ${LIQ_EST[l.estado][1]}">${LIQ_EST[l.estado][0]}</span></td>
        <td class="num">${l.empleados}</td><td class="num"><b>${pesos2(l.neto)}</b></td><td class="num">${l.estado === 'CERRADA' ? `${l.pagados}/${l.empleados}` : '—'}</td><td class="num"><a class="btn ghost sm" href="#/sueldos?id=${l.id}">Abrir</a></td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card empty">Todavía no hay liquidaciones. Primero configurá <a href="#/sueldos?t=cfg">cómo cobra cada uno</a> y después armá la primera.</div>`}`;
    $('#su-nueva').onclick = nuevaLiquidacion;
  };

  function nuevaLiquidacion() {
    const h = new Date(), y = h.getFullYear(), m = h.getMonth();
    const ult = (yy, mm) => new Date(yy, mm + 1, 0);
    const mp = new Date(y, m - 1, 1);
    const lunes = new Date(h); lunes.setDate(h.getDate() - ((h.getDay() + 6) % 7) - 7); const dom = new Date(lunes); dom.setDate(lunes.getDate() + 6);
    const mesN = (d) => MESES[d.getMonth()].replace(/^./, (c) => c.toUpperCase());
    const PRE = [
      ['mes', `Este mes (${MESES[m]})`, diaISO(new Date(y, m, 1)), diaISO(ult(y, m)), `${mesN(h)} ${y}`],
      ['mesant', `Mes pasado (${MESES[mp.getMonth()]})`, diaISO(mp), diaISO(ult(mp.getFullYear(), mp.getMonth())), `${mesN(mp)} ${mp.getFullYear()}`],
      ['q1', `1ª quincena de ${MESES[m]}`, diaISO(new Date(y, m, 1)), diaISO(new Date(y, m, 15)), `1ª quincena ${MESES[m]} ${y}`],
      ['q2', `2ª quincena de ${MESES[m]}`, diaISO(new Date(y, m, 16)), diaISO(ult(y, m)), `2ª quincena ${MESES[m]} ${y}`],
      ['q2ant', `2ª quincena de ${MESES[mp.getMonth()]}`, diaISO(new Date(mp.getFullYear(), mp.getMonth(), 16)), diaISO(ult(mp.getFullYear(), mp.getMonth())), `2ª quincena ${MESES[mp.getMonth()]} ${mp.getFullYear()}`],
      ['sem', 'Semana pasada (lunes a domingo)', diaISO(lunes), diaISO(dom), `Semana ${fmtDia(diaISO(lunes)).slice(0, 5)} al ${fmtDia(diaISO(dom)).slice(0, 5)}`],
    ];
    const m0 = modal(`<h2>Nueva liquidación</h2><p class="muted">Elegí el período. Se calcula con las fichadas, los adelantos aprobados y los consumos de esas fechas; después podés sumar premios o descuentos a mano.</p>
      <div class="su-pres">${PRE.map(([k, t]) => `<button class="vp-cat" data-p="${k}">${esc(t)}</button>`).join('')}</div>
      <div class="row"><div class="f"><label>Desde</label><input type="date" id="nl-d"></div><div class="f"><label>Hasta</label><input type="date" id="nl-h"></div></div>
      <div class="f"><label>Nombre</label><input id="nl-n" placeholder="Ej.: Diciembre 2026"></div>
      <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="nl-ok">Calcular</button></div>`);
    const poner = (k) => { const p = PRE.find((x) => x[0] === k); $('#nl-d').value = p[2]; $('#nl-h').value = p[3]; $('#nl-n').value = p[4]; $$('.su-pres [data-p]', m0).forEach((b) => b.classList.toggle('on', b.dataset.p === k)); };
    $$('.su-pres [data-p]', m0).forEach((b) => (b.onclick = () => poner(b.dataset.p)));
    poner('mesant');
    ['#nl-d', '#nl-h'].forEach((s) => ($(s).oninput = () => { $$('.su-pres [data-p]', m0).forEach((b) => b.classList.remove('on')); if ($('#nl-d').value && $('#nl-h').value) $('#nl-n').value = `Del ${fmtDia($('#nl-d').value)} al ${fmtDia($('#nl-h').value)}`; }));
    $('#nl-ok').onclick = async () => {
      const b = $('#nl-ok'); b.disabled = true; b.textContent = 'Calculando…';
      try { const r = await api('/api/sueldos/liquidaciones', { method: 'POST', body: { desde: $('#nl-d').value, hasta: $('#nl-h').value, nombre: $('#nl-n').value } }); closeModal(); location.hash = `#/sueldos?id=${r.id}`; }
      catch (e) { toast(e.message, true); b.disabled = false; b.textContent = 'Calcular'; }
    };
  }

  async function verLiquidacion(main, id, dato) {
    const L = dato || await api(`/api/sueldos/liquidaciones/${id}`);
    const bor = L.estado === 'BORRADOR', cer = L.estado === 'CERRADA';
    const desc = (it, c) => it.lineas.filter((l) => l.tipo === 'D' && l.concepto === c).reduce((t, l) => t + l.importe, 0);
    const conAviso = L.items.filter((it) => (it.datos.avisos || []).length);
    main.innerHTML = `<a class="ini-volver" href="#/sueldos">← Liquidaciones</a>
      <div class="su-cab"><div><h1>${esc(L.nombre || `Liquidación #${L.id}`)} <span class="badge ${LIQ_EST[L.estado][1]}">${LIQ_EST[L.estado][0]}</span></h1>
        <p class="sub">${perLbl(L.desde, L.hasta)} · ${L.items.length} empleados${L.calculado_en ? ` · calculada ${fmtFecha(L.calculado_en)}` : ''}${L.cerrado_en ? ` · cerrada ${fmtFecha(L.cerrado_en)}${L.cerrado_por ? ' por ' + esc(L.cerrado_por) : ''}` : ''}</p></div>
        <div class="su-acc">${bor ? '<button class="btn sec" id="su-rec">↻ Recalcular</button><button class="btn" id="su-cer">✔ Cerrar liquidación</button>' : ''}${cer ? '<button class="btn sec" id="su-reab">Reabrir</button>' : ''}
          <button class="btn sec" id="su-dl">⬇ Descargar</button>${L.estado !== 'ANULADA' ? '<button class="btn ghost" id="su-anu">Anular</button>' : ''}</div></div>
      <div class="co-tiles"><div class="co-tile"><small>Haberes</small><b>${pesos2(L.total.haberes)}</b></div><div class="co-tile"><small>Descuentos</small><b>${pesos2(L.total.descuentos)}</b></div>
        <div class="co-tile vp-hero"><small>Neto a pagar</small><b>${pesos2(L.total.neto)}</b></div><div class="co-tile"><small>Pagado</small><b>${pesos2(L.total.pagado)}</b><span class="muted">${L.items.filter((x) => x.pagado).length} de ${L.items.length}</span></div></div>
      ${bor ? `<p class="stock-hint">Borrador: si cambian fichadas, adelantos, consumos o la forma de pago, tocá <b>↻ Recalcular</b>. Los premios y descuentos cargados a mano se conservan. Al <b>cerrar</b> queda fija y cada empleado la ve en «Mis recibos».</p>` : ''}
      ${conAviso.length ? `<div class="card hs-aviso">⚠️ ${conAviso.length} ${conAviso.length === 1 ? 'empleado tiene' : 'empleados tienen'} avisos para revisar (marcados con ⚠️).</div>` : ''}
      <div class="tbl-wrap"><table class="su-tbl"><thead><tr><th>Empleado</th><th>Forma de pago</th><th class="num">Horas</th><th class="num">Haberes</th><th class="num">Adelantos</th><th class="num">Consumos</th><th class="num">Otros</th><th class="num">Neto</th>${cer ? '<th>Pagado</th>' : ''}<th></th></tr></thead><tbody>
      ${L.items.map((it, i) => { const ad = desc(it, 'Adelanto de sueldo'), co = desc(it, 'Consumos del personal'), aj = it.ajustes.reduce((t, a) => t + Number(a.importe), 0); const av = (it.datos.avisos || []).length;
        return `<tr><td><b>${esc(it.nombre)}</b>${av ? ` <span title="${esc(it.datos.avisos.join(' · '))}">⚠️</span>` : ''}</td><td class="muted">${esc(L.modalidades[it.datos.modalidad] || 'Sin configurar')}</td>
          <td class="num">${hhmm(it.datos.horas)}${it.datos.horas_nocturnas ? `<br><small class="muted">🌙 ${hhmm(it.datos.horas_nocturnas)}</small>` : ''}${it.datos.horas_feriado ? `<br><small class="muted">🎌 ${hhmm(it.datos.horas_feriado)}</small>` : ''}</td>
          <td class="num">${pesos2(it.haberes)}</td><td class="num">${ad ? `<span class="cp-neg">−${pesos2(ad)}</span>` : '—'}</td><td class="num">${co ? `<span class="cp-neg">−${pesos2(co)}</span>` : '—'}</td>
          <td class="num">${aj ? `<span class="${aj > 0 ? 'cp-desc' : 'cp-neg'}">${aj > 0 ? '+' : '−'}${pesos2(Math.abs(aj))}</span>` : '—'}</td><td class="num"><b>${pesos2(it.neto)}</b></td>
          ${cer ? `<td><label class="su-pag"><input type="checkbox" data-pag="${i}" ${it.pagado ? 'checked' : ''}> ${it.pagado ? `<small class="muted">${esc(it.medio_pago || '')}</small>` : ''}</label></td>` : ''}
          <td class="num"><button class="btn ghost sm" data-ver="${i}">${bor ? 'Ver / ajustar' : 'Ver recibo'}</button></td></tr>`; }).join('') || `<tr><td colspan="10" class="muted">No hay empleados con forma de pago ni horas en el período. <a href="#/sueldos?t=cfg">Configurá cómo cobra cada uno</a>.</td></tr>`}
      </tbody></table></div>
      <div class="card mt"><div class="f"><label>Notas de la liquidación</label><textarea id="su-notas" rows="2" placeholder="Opcional">${esc(L.notas || '')}</textarea></div><button class="btn sec sm" id="su-gn">Guardar nombre y notas</button></div>`;
    const recargar = (d) => verLiquidacion(main, id, d);
    const act = async (fn, btn) => { if (btn) btn.disabled = true; try { const d = await fn(); recargar(d && d.items ? d : null); } catch (e) { toast(e.message, true); if (btn) btn.disabled = false; } };
    if ($('#su-rec')) $('#su-rec').onclick = (e) => act(() => api(`/api/sueldos/liquidaciones/${id}/recalcular`, { method: 'POST' }), e.currentTarget);
    if ($('#su-cer')) $('#su-cer').onclick = (e) => { const b = e.currentTarget; confirmar(`¿Cerrar «${L.nombre || 'la liquidación'}»? Se recalcula por última vez y queda fija; cada empleado va a ver su recibo.`, () => act(() => api(`/api/sueldos/liquidaciones/${id}/estado`, { method: 'POST', body: { estado: 'CERRADA' } }), b)); };
    if ($('#su-reab')) $('#su-reab').onclick = (e) => act(() => api(`/api/sueldos/liquidaciones/${id}/estado`, { method: 'POST', body: { estado: 'BORRADOR' } }), e.currentTarget);
    if ($('#su-anu')) $('#su-anu').onclick = (e) => { const b = e.currentTarget; confirmar('¿Anular esta liquidación? Queda en la lista como anulada y no se puede volver a usar.', () => act(() => api(`/api/sueldos/liquidaciones/${id}/estado`, { method: 'POST', body: { estado: 'ANULADA' } }), b)); };
    $('#su-gn').onclick = async () => { try { await api(`/api/sueldos/liquidaciones/${id}/datos`, { method: 'POST', body: { nombre: L.nombre, notas: $('#su-notas').value } }); toast('Guardado'); } catch (e) { toast(e.message, true); } };
    $('#su-dl').onclick = () => descargarExcel(`Sueldos ${L.nombre || L.id} (${L.desde} al ${L.hasta}).xlsx`, [hojaResumen(L), ...L.items.map((it) => hojaRecibo(it, L))]);
    $$('[data-pag]').forEach((c) => (c.onchange = async () => {
      const it = L.items[c.dataset.pag];
      let medio = null;
      if (c.checked) { medio = prompt2 ? await prompt2(`¿Cómo se le pagó a ${it.nombre}?`) : ''; if (medio === null) { c.checked = false; return; } }
      try { await api(`/api/sueldos/liquidaciones/${id}/pago`, { method: 'POST', body: { usuario_id: it.usuario_id, pagado: c.checked, medio_pago: medio } }); recargar(); } catch (e) { toast(e.message, true); c.checked = !c.checked; }
    }));
    $$('[data-ver]').forEach((b) => (b.onclick = () => reciboModal(L, L.items[b.dataset.ver], recargar)));
  }
  // Pregunta el medio de pago (efectivo / transferencia / otro)
  const prompt2 = (titulo) => new Promise((ok) => {
    const m = modal(`<h2>${esc(titulo)}</h2><div class="su-pres">${['Efectivo', 'Transferencia', 'Mercado Pago'].map((x) => `<button class="vp-cat" data-m="${x}">${x}</button>`).join('')}</div>
      <div class="f"><label>Otro</label><input id="pm-o" placeholder="Opcional"></div><div class="form-actions"><button class="btn sec" id="pm-c">Cancelar</button><button class="btn" id="pm-ok">Marcar pagado</button></div>`);
    let elegido = 'Efectivo'; const marcar = () => $$('[data-m]', m).forEach((b) => b.classList.toggle('on', b.dataset.m === elegido)); marcar();
    $$('[data-m]', m).forEach((b) => (b.onclick = () => { elegido = b.dataset.m; marcar(); }));
    $('#pm-c').onclick = () => { closeModal(); ok(null); };
    $('#pm-ok').onclick = () => { const o = $('#pm-o').value.trim(); closeModal(); ok(o || elegido); };
  });
  const confirmar = (txt, si) => { modal(`<h2>Confirmar</h2><p>${esc(txt)}</p><div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="cf-si">Sí</button></div>`); $('#cf-si').onclick = () => { closeModal(); si(); }; };

  function reciboModal(L, it, recargar) {
    const bor = L.estado === 'BORRADOR';
    let aj = it.ajustes.map((a) => ({ ...a }));
    const m = modal(`<h2>${esc(it.nombre)}</h2><p class="muted">${esc(L.nombre || '')} · ${perLbl(L.desde, L.hasta)} · ${esc(L.modalidades[it.datos.modalidad] || 'Sin forma de pago')}</p>
      ${(it.datos.avisos || []).map((a) => `<div class="card hs-aviso">⚠️ ${esc(a)}</div>`).join('')}
      <p class="muted su-hs">Horas: <b>${hhmm(it.datos.horas)}</b> en ${it.datos.dias || 0} días${it.datos.horas_nocturnas ? ` · nocturnas ${hhmm(it.datos.horas_nocturnas)}` : ''}${it.datos.horas_feriado ? ` · en feriado ${hhmm(it.datos.horas_feriado)}` : ''}${it.datos.horas_extra ? ` · extra ${hhmm(it.datos.horas_extra)}` : ''}${Object.keys(it.datos.por_sucursal || {}).length > 1 ? ` · ${Object.entries(it.datos.por_sucursal).map(([s, mn]) => `${esc(((L.sucursales.find((x) => x.id === Number(s)) || {}).nombre || 'Sin local').replace(/^VINILO\s*/i, ''))} ${hhmm(mn / 60)}`).join(' / ')}` : ''}</p>
      <div class="tbl-wrap"><table class="su-rec"><thead><tr><th>Concepto</th><th>Detalle</th><th class="num">Haberes</th><th class="num">Descuentos</th></tr></thead><tbody>
      ${it.lineas.map((l) => `<tr><td>${esc(l.concepto)}</td><td class="muted">${esc(l.detalle || '')}</td><td class="num">${l.tipo === 'H' ? pesos2(l.importe) : ''}</td><td class="num">${l.tipo === 'D' ? pesos2(l.importe) : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Sin conceptos</td></tr>'}
      </tbody><tfoot><tr><th colspan="2">Totales</th><th class="num">${pesos2(it.haberes)}</th><th class="num">${pesos2(it.descuentos)}</th></tr><tr class="su-neto"><th colspan="2">Neto a cobrar</th><th class="num" colspan="2">${pesos2(it.neto)}</th></tr></tfoot></table></div>
      ${bor ? `<h3 class="mt">Premios y descuentos a mano</h3><div id="ra-l"></div><div class="su-pres"><button class="btn sec sm" id="ra-p">+ Premio / suma</button><button class="btn sec sm" id="ra-d">+ Descuento</button></div>` : ''}
      <div class="form-actions"><button class="btn sec" id="ra-dl">⬇ Recibo</button>${bor ? '<button class="btn sec" data-close>Cancelar</button><button class="btn" id="ra-ok">Guardar y recalcular</button>' : '<button class="btn" data-close>Cerrar</button>'}</div>`, { wide: true });
    $('#ra-dl', m).onclick = () => descargarExcel(`Recibo ${it.nombre} ${L.nombre || ''}.xlsx`, [hojaRecibo(it, L)]);
    if (!bor) return;
    const pintar = () => {
      $('#ra-l', m).innerHTML = aj.length ? aj.map((a, i) => `<div class="su-aj"><select data-t="${i}"><option value="1" ${a.importe >= 0 ? 'selected' : ''}>Suma</option><option value="-1" ${a.importe < 0 ? 'selected' : ''}>Descuento</option></select>
        <input data-c="${i}" value="${esc(a.concepto)}" placeholder="Concepto (ej.: Presentismo)" list="ra-sug"><input data-i="${i}" type="number" min="0" step="0.01" value="${Math.abs(a.importe) || ''}" placeholder="Importe"><button class="btn ghost sm" data-x="${i}">✕</button></div>`).join('')
        + '<datalist id="ra-sug"><option>Presentismo</option><option>Premio</option><option>Propinas</option><option>Faltante de caja</option><option>Rotura</option><option>Aguinaldo (SAC)</option><option>Vacaciones</option></datalist>' : '<p class="muted">No hay ajustes.</p>';
      $$('[data-x]', m).forEach((b) => (b.onclick = () => { leer(); aj.splice(b.dataset.x, 1); pintar(); }));
    };
    const leer = () => { aj = aj.map((a, i) => { const sg = Number(($(`[data-t="${i}"]`, m) || {}).value || 1); const v = Number(($(`[data-i="${i}"]`, m) || {}).value) || 0; return { ...a, concepto: ($(`[data-c="${i}"]`, m) || {}).value || '', importe: sg * Math.abs(v) }; }); };
    $('#ra-p', m).onclick = () => { leer(); aj.push({ concepto: '', importe: 0 }); pintar(); };
    $('#ra-d', m).onclick = () => { leer(); aj.push({ concepto: '', importe: -0.0001 }); pintar(); };
    pintar();
    $('#ra-ok', m).onclick = async () => {
      leer();
      if (aj.some((a) => !a.concepto.trim() || !Math.abs(Math.round(a.importe * 100)))) return toast('Completá concepto e importe de cada ajuste (o borralo)', true);
      try { const d = await api(`/api/sueldos/liquidaciones/${L.id}/ajustes`, { method: 'POST', body: { usuario_id: it.usuario_id, ajustes: aj } }); closeModal(); toast('Guardado'); recargar(d); }
      catch (e) { toast(e.message, true); }
    };
  }

  async function configSueldos(body) {
    const d = await api('/api/sueldos/config');
    const MODS = d.modalidades;
    const valores = (c) => !c ? '<span class="muted">Sin configurar</span>' : c.modalidad === 'HORA' ? `${pesos2(c.valor_hora)} la hora`
      : c.modalidad === 'JORNADA' ? `${pesos2(c.valor_jornada)} la jornada`
      : `${pesos2(c.sueldo_mensual)} por mes${c.modalidad === 'FIJO_EXTRA' ? ` · extras después de ${fmtN(c.horas_mes)} h${c.valor_hora_extra ? ` a ${pesos2(c.valor_hora_extra)}` : ` (+${d.params.extra_pct} %)`}` : ''}`;
    const conf = d.empleados.filter((e) => e.config), sin = d.empleados.filter((e) => !e.config && e.activo);
    body.innerHTML = `<p class="muted">Cargá cómo cobra cada empleado. Las horas salen de las fichadas (el usuario tiene que tener su N° de reloj cargado).</p>
      <div class="tbl-wrap"><table><thead><tr><th>Empleado</th><th>N° reloj</th><th>Forma de pago</th><th>Valores</th><th>Consumos</th><th></th></tr></thead><tbody>
      ${[...conf, ...sin].map((e) => `<tr class="${e.activo ? '' : 'muted'}"><td><b>${esc(e.nombre)}</b>${e.activo ? '' : ' <small>(inactivo)</small>'}${e.rol ? `<br><small class="muted">${esc(e.rol)}</small>` : ''}</td><td class="code">${esc(e.legajo || '—')}</td>
        <td>${e.config ? esc(MODS[e.config.modalidad]) : '<span class="muted">—</span>'}</td><td>${valores(e.config)}</td><td>${e.config ? (e.config.descontar_consumos ? 'Se descuentan' : '<span class="muted">No se descuentan</span>') : ''}</td>
        <td class="num"><button class="btn ${e.config ? 'ghost' : 'sec'} sm" data-e="${e.id}">${e.config ? 'Editar' : 'Configurar'}</button></td></tr>`).join('')}
      </tbody></table></div>`;
    $$('[data-e]', body).forEach((b) => (b.onclick = () => editarSueldo(d, d.empleados.find((x) => x.id === Number(b.dataset.e)), () => configSueldos(body))));
  }
  function editarSueldo(d, e, listo) {
    const c = e.config || { modalidad: 'HORA', horas_mes: 200, descontar_consumos: true };
    const m = modal(`<h2>${esc(e.nombre)}</h2><p class="muted">${e.legajo ? `N° de reloj ${esc(e.legajo)}` : '⚠️ No tiene N° de reloj: sus horas no se van a poder calcular. Cargalo en Usuarios.'}</p>
      <div class="f"><label>¿Cómo cobra?</label><div class="su-pres" id="es-m">${Object.entries(d.modalidades).map(([k, t]) => `<button class="vp-cat ${k === c.modalidad ? 'on' : ''}" data-m="${k}">${esc(t)}</button>`).join('')}</div></div>
      <div class="row">
        <div class="f es-f" data-para="HORA FIJO FIJO_EXTRA JORNADA"><label>Valor hora <small class="muted" id="es-vh-n"></small></label><input type="number" min="0" step="0.01" id="es-vh" value="${c.valor_hora ?? ''}"></div>
        <div class="f es-f" data-para="FIJO FIJO_EXTRA"><label>Sueldo mensual</label><input type="number" min="0" step="0.01" id="es-sm" value="${c.sueldo_mensual ?? ''}"></div>
        <div class="f es-f" data-para="FIJO FIJO_EXTRA"><label>Horas del mes <small class="muted">(incluidas en el fijo)</small></label><input type="number" min="1" step="1" id="es-hm" value="${c.horas_mes ?? 200}"></div>
        <div class="f es-f" data-para="FIJO_EXTRA"><label>Valor hora extra <small class="muted">(vacío = valor hora +${d.params.extra_pct} %)</small></label><input type="number" min="0" step="0.01" id="es-vx" value="${c.valor_hora_extra ?? ''}"></div>
        <div class="f es-f" data-para="JORNADA"><label>Valor por jornada</label><input type="number" min="0" step="0.01" id="es-vj" value="${c.valor_jornada ?? ''}"></div>
      </div>
      <label class="check"><input type="checkbox" id="es-dc" ${c.descontar_consumos !== false ? 'checked' : ''}> Descontar sus consumos del local (cuenta corriente de Fudo)</label>
      <div class="f"><label>Notas</label><input id="es-no" value="${esc(c.notas || '')}" placeholder="Opcional"></div>
      <p class="stock-hint" id="es-ay"></p>
      <div class="form-actions">${e.config ? '<button class="btn ghost" id="es-q">Quitar</button>' : ''}<button class="btn sec" data-close>Cancelar</button><button class="btn" id="es-ok">Guardar</button></div>`);
    let mod = c.modalidad;
    const AY = { HORA: 'Cobra las horas fichadas × valor hora, más los recargos nocturno y de feriado.', FIJO: 'Cobra el sueldo mensual (proporcional si el período no es un mes entero). El valor hora se usa para los recargos; si lo dejás vacío se calcula sueldo ÷ horas del mes.',
      FIJO_EXTRA: 'Cobra el sueldo mensual y, aparte, las horas que pasen de las «horas del mes» (proporcionales al período).', JORNADA: 'Cobra cada día que fichó × valor de la jornada. El valor hora (opcional) se usa para los recargos; si no, jornada ÷ 8.' };
    const pintar = () => { $$('#es-m [data-m]', m).forEach((b) => b.classList.toggle('on', b.dataset.m === mod)); $$('.es-f', m).forEach((f) => (f.hidden = !f.dataset.para.split(' ').includes(mod))); $('#es-vh-n', m).textContent = mod === 'HORA' ? '' : '(opcional, para recargos)'; $('#es-ay', m).textContent = AY[mod]; };
    $$('#es-m [data-m]', m).forEach((b) => (b.onclick = () => { mod = b.dataset.m; pintar(); }));
    pintar();
    if ($('#es-q', m)) $('#es-q', m).onclick = async () => { try { await api(`/api/sueldos/config/${e.id}`, { method: 'POST', body: { quitar: true } }); closeModal(); listo(); } catch (er) { toast(er.message, true); } };
    $('#es-ok', m).onclick = async () => {
      try { await api(`/api/sueldos/config/${e.id}`, { method: 'POST', body: { modalidad: mod, valor_hora: $('#es-vh', m).value, sueldo_mensual: $('#es-sm', m).value, horas_mes: $('#es-hm', m).value, valor_hora_extra: $('#es-vx', m).value, valor_jornada: $('#es-vj', m).value, descontar_consumos: $('#es-dc', m).checked, notas: $('#es-no', m).value } });
        closeModal(); toast('Guardado'); listo(); } catch (er) { toast(er.message, true); }
    };
  }

  async function feriadosSueldos(body) {
    const d = await api('/api/sueldos/config'), P = d.params;
    const hoy = diaISO(new Date());
    body.innerHTML = `<div class="vs-2"><div class="card"><h3>Recargos</h3>
        <div class="row"><div class="f"><label>Recargo feriado (%)</label><input type="number" min="0" step="0.01" id="pf-f" value="${P.recargo_feriado_pct}"></div><div class="f"><label>Recargo hora extra (%)</label><input type="number" min="0" step="0.01" id="pf-x" value="${P.extra_pct}"></div></div>
        <div class="row"><div class="f"><label>Recargo nocturno (%)</label><input type="number" min="0" step="0.01" id="pf-n" value="${P.recargo_nocturno_pct}"></div><div class="f"><label>Nocturno desde (h)</label><input type="number" min="0" max="23" id="pf-nd" value="${P.nocturno_desde}"></div><div class="f"><label>hasta (h)</label><input type="number" min="0" max="23" id="pf-nh" value="${P.nocturno_hasta}"></div></div>
        <p class="stock-hint">El recargo se suma sobre el valor hora de cada empleado. Nocturno: las horas entre esos horarios (14,29 % equivale a pagar 8 horas por cada 7 nocturnas). Feriado: las horas de las jornadas que caen en feriado. Poné 0 para no pagar recargo.</p>
        <button class="btn" id="pf-ok">Guardar recargos</button></div>
      <div class="card"><h3>Feriados</h3><p class="muted">Vienen cargados los de fecha fija, Carnaval y Viernes Santo. Los trasladables y los puentes cargalos a mano.</p>
        <div class="row"><div class="f"><label>Fecha</label><input type="date" id="fe-f"></div><div class="f"><label>Nombre</label><input id="fe-n" placeholder="Ej.: Paso a la Inmortalidad de San Martín"></div><button class="btn sec" id="fe-ok" style="align-self:flex-end">Agregar</button></div>
        <div class="tbl-wrap"><table><tbody>${d.feriados.map((f) => `<tr class="${f.fecha < hoy ? 'muted' : ''}"><td>${diaSem(f.fecha)} ${fmtDia(f.fecha)}</td><td>${esc(f.nombre)}</td><td class="num"><button class="btn ghost sm" data-fx="${f.fecha}">✕</button></td></tr>`).join('')}</tbody></table></div></div></div>`;
    $('#pf-ok').onclick = async () => { try { await api('/api/sueldos/params', { method: 'POST', body: { recargo_feriado_pct: $('#pf-f').value, extra_pct: $('#pf-x').value, recargo_nocturno_pct: $('#pf-n').value, nocturno_desde: $('#pf-nd').value, nocturno_hasta: $('#pf-nh').value } }); toast('Recargos guardados'); } catch (e) { toast(e.message, true); } };
    $('#fe-ok').onclick = async () => { try { await api('/api/sueldos/feriados', { method: 'POST', body: { fecha: $('#fe-f').value, nombre: $('#fe-n').value } }); feriadosSueldos(body); } catch (e) { toast(e.message, true); } };
    $$('[data-fx]', body).forEach((b) => (b.onclick = async () => { try { await api(`/api/sueldos/feriados/${b.dataset.fx}`, { method: 'DELETE' }); feriadosSueldos(body); } catch (e) { toast(e.message, true); } }));
  }

  VIEWS['mis-recibos'] = async (main) => {
    const lista = await api('/api/sueldos/mios');
    main.innerHTML = `<h1>Mis recibos de sueldo</h1><p class="sub">Tus liquidaciones cerradas: qué cobraste, las horas y los descuentos.</p>
      ${lista.length ? `<div class="tbl-wrap"><table><thead><tr><th>Liquidación</th><th>Período</th><th class="num">Neto</th><th>Pagado</th><th></th></tr></thead><tbody>
      ${lista.map((l, i) => `<tr><td><b>${esc(l.nombre || `Liquidación #${l.id}`)}</b></td><td>${perLbl(l.desde, l.hasta)}</td><td class="num"><b>${pesos2(l.item.neto)}</b></td><td>${l.item.pagado ? `✅ ${esc(l.item.medio_pago || '')}` : '<span class="muted">Pendiente</span>'}</td>
        <td class="num"><button class="btn ghost sm" data-r="${i}">Ver recibo</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="card empty">Todavía no tenés liquidaciones cerradas.</div>'}`;
    $$('[data-r]').forEach((b) => (b.onclick = () => { const l = lista[b.dataset.r]; reciboModal({ ...l, estado: 'CERRADA', sucursales: [], items: [l.item] }, l.item, () => {}); }));
  };

  // ---------- Integraciones y claves (solo ADMIN) ----------
  VIEWS.integraciones = async (main) => {
    if (S.user.rol !== 'ADMIN') { main.innerHTML = '<div class="card empty">Solo los administradores pueden ver esta pantalla.</div>'; return; }
    const d = await api('/api/parametros');
    const ORIG = { app: ['En la app', 'b-APROBADA'], render: ['En Render', 'b-BORRADOR'], falta: ['Falta', 'b-CANCELADO'] };
    main.innerHTML = `<h1>Integraciones y claves</h1>
      <p class="sub">Las claves de conexión con Fudo, el reloj, Mercado Pago, WhatsApp, ARCA y la IA. Lo que cargues acá reemplaza lo que está en Render; si quitás un valor, la app vuelve a usar el de Render. Solo los administradores ven esta pantalla.</p>
      ${d.llave !== 'propia' ? `<div class="card hs-aviso">🔐 ${d.llave === 'sesion' ? 'Las claves se cifran con el secreto de sesión. Para más seguridad, cargá en Render una variable <b>CONFIG_SECRET</b> (una frase larga al azar) <b>antes</b> de guardar claves acá: si la agregás después, las claves guardadas dejan de poder leerse y hay que volver a cargarlas.' : 'Falta <b>CONFIG_SECRET</b> en Render: sin eso no se pueden guardar claves.'}</div>` : ''}
      <div class="ig-grid">${d.grupos.map((g) => `<section class="card ig-card" data-g="${g.id}">
        <div class="ig-cab"><div><h3>${esc(g.nombre)}</h3><p class="muted">${esc(g.desc)}</p></div><button class="btn sec sm" data-probar="${g.id}">Probar conexión</button></div>
        <p class="ig-res" id="ig-res-${g.id}" hidden></p>
        <div class="ig-campos">${g.campos.map((c, i) => `<div class="ig-campo">
          <div class="ig-nom"><b>${esc(c.nombre)}</b>${c.ayuda ? `<small class="muted">${esc(c.ayuda)}</small>` : ''}${c.reinicio ? '<small class="muted">Se aplica la próxima vez que se reinicie la app</small>' : ''}</div>
          <div class="ig-val"><span class="badge ${c.ilegible ? 'b-CANCELADO' : ORIG[c.origen][1]}">${c.ilegible ? 'No se puede leer' : ORIG[c.origen][0]}</span>
            <span class="code">${c.secreto ? (c.fin ? `•••• ${esc(c.fin)}` : '') : esc(c.valor || '')}</span>
            ${c.origen === 'app' && c.por ? `<small class="muted">${esc(c.por)} · ${fmtFecha(c.en)}</small>` : ''}</div>
          <div class="ig-acc">${c.secreto && c.origen !== 'falta' ? `<button class="btn ghost sm" data-ver="${g.id}:${i}" title="Ver la clave completa">👁 Ver</button>` : ''}<button class="btn ghost sm" data-cambiar="${g.id}:${i}">${c.origen === 'falta' ? 'Cargar' : 'Cambiar'}</button>${c.origen === 'app' ? `<button class="btn ghost sm" data-quitar="${g.id}:${i}" title="${c.hay_render ? 'Vuelve a usar el valor de Render' : 'Queda sin cargar'}">Quitar</button>` : ''}</div>
        </div>`).join('')}</div></section>`).join('')}</div>
      <details class="card mt" id="ig-hist"><summary><b>Historial de cambios</b></summary><div id="ig-hl"><p class="muted">Cargando…</p></div></details>`;
    const campo = (k) => { const [g, i] = k.split(':'); const gr = d.grupos.find((x) => x.id === g); return { g: gr, c: gr.campos[Number(i)] }; };
    $$('[data-probar]').forEach((b) => (b.onclick = async () => {
      const res = $(`#ig-res-${b.dataset.probar}`); b.disabled = true; res.hidden = false; res.className = 'ig-res'; res.textContent = 'Probando…';
      try { const r = await api('/api/parametros/probar', { method: 'POST', body: { grupo: b.dataset.probar } }); res.className = `ig-res ${r.ok ? 'ok' : 'mal'}`; res.textContent = `${r.ok ? '✔' : '✖'} ${r.mensaje}`; }
      catch (e) { res.className = 'ig-res mal'; res.textContent = '✖ ' + e.message; }
      b.disabled = false;
    }));
    const guardar = async (body, m) => {
      try { const r = await api('/api/parametros', { method: 'POST', body }); closeModal(); toast(r.reinicio ? 'Guardado. Se aplica cuando se reinicie la app.' : 'Guardado y aplicado'); VIEWS.integraciones(main); }
      catch (e) { toast(e.message, true); const b = m && $('#ig-ok', m); if (b) b.disabled = false; }
    };
    $$('[data-cambiar]').forEach((b) => (b.onclick = () => {
      const { g, c } = campo(b.dataset.cambiar);
      const m = modal(`<h2>${esc(c.nombre)}</h2><p class="muted">${esc(g.nombre)}${c.ayuda ? ' · ' + esc(c.ayuda) : ''}</p>
        ${c.tipo === 'archivo' ? `<div class="f"><label>Archivo</label><input type="file" id="ig-arch" accept=".crt,.pem,.key,.txt"></div><div class="f"><label>…o pegá el contenido</label><textarea id="ig-v" rows="6" class="code" placeholder="-----BEGIN …" spellcheck="false" autocomplete="off"></textarea></div>`
          : `<div class="f"><label>${c.secreto ? 'Nuevo valor' : 'Valor'}</label><input id="ig-v" ${c.secreto ? 'type="password" autocomplete="new-password"' : c.tipo === 'numero' ? 'type="number" step="any"' : ''} value="${c.secreto ? '' : esc(c.valor || '')}" spellcheck="false">${c.secreto ? '<label class="check"><input type="checkbox" id="ig-ver"> Mostrar mientras escribo</label>' : ''}</div>`}
        ${c.secreto ? '<p class="stock-hint">Se guarda cifrado. Después solo se van a ver los últimos 4 caracteres.</p>' : ''}
        <div class="f"><label>Tu contraseña de la app <small class="muted">(para confirmar)</small></label><input type="password" id="ig-pw" autocomplete="current-password"></div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="ig-ok">Guardar</button></div>`);
      if ($('#ig-ver', m)) $('#ig-ver', m).onchange = (e) => { $('#ig-v', m).type = e.target.checked ? 'text' : 'password'; };
      if ($('#ig-arch', m)) $('#ig-arch', m).onchange = async (e) => { const f = e.target.files[0]; if (f) $('#ig-v', m).value = await f.text(); };
      $('#ig-v', m).focus();
      $('#ig-ok', m).onclick = (e) => { e.currentTarget.disabled = true; guardar({ clave: c.clave, valor: $('#ig-v', m).value, password: $('#ig-pw', m).value }, m); };
    }));
    $$('[data-ver]').forEach((b) => (b.onclick = () => {
      const { g, c } = campo(b.dataset.ver);
      const m = modal(`<h2>Ver «${esc(c.nombre)}»</h2><p class="muted">${esc(g.nombre)} · Queda anotado en el historial que la miraste.</p>
        <div id="iv-paso1"><div class="f"><label>Tu contraseña de la app</label><input type="password" id="ig-pw" autocomplete="current-password"></div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="ig-ok">Mostrar</button></div></div>
        <div id="iv-paso2" hidden><div class="f"><label>Valor <small class="muted" id="iv-or"></small></label><textarea id="iv-v" class="code" rows="3" readonly spellcheck="false"></textarea></div>
        <p class="stock-hint" id="iv-t">Se oculta en 30 segundos.</p><div class="form-actions"><button class="btn sec" id="iv-cp">Copiar</button><button class="btn" data-close>Listo</button></div></div>`);
      const pedir = async (e) => {
        if (e) e.currentTarget.disabled = true;
        try {
          const r = await api('/api/parametros/ver', { method: 'POST', body: { clave: c.clave, password: $('#ig-pw', m).value } });
          $('#iv-paso1', m).hidden = true; $('#iv-paso2', m).hidden = false;
          const ta = $('#iv-v', m); ta.value = r.valor; ta.rows = Math.min(14, Math.max(2, r.valor.split('\n').length + 1)); ta.focus(); ta.select();
          $('#iv-or', m).textContent = r.origen === 'app' ? '(cargado en la app)' : '(de Render)';
          $('#iv-cp', m).onclick = async () => { try { await navigator.clipboard.writeText(r.valor); toast('Copiado'); } catch (_) { ta.select(); document.execCommand('copy'); toast('Copiado'); } };
          let seg = 30; const tm = setInterval(() => { seg--; if (!document.body.contains(ta)) return clearInterval(tm); $('#iv-t', m).textContent = `Se oculta en ${seg} segundos.`; if (seg <= 0) { clearInterval(tm); ta.value = ''; closeModal(); } }, 1000);
        } catch (er) { toast(er.message, true); const bt = $('#ig-ok', m); if (bt) bt.disabled = false; }
      };
      $('#ig-ok', m).onclick = pedir;
      $('#ig-pw', m).onkeydown = (e) => { if (e.key === 'Enter') pedir(); };
      $('#ig-pw', m).focus();
    }));
    $$('[data-quitar]').forEach((b) => (b.onclick = () => {
      const { c } = campo(b.dataset.quitar);
      const m = modal(`<h2>Quitar «${esc(c.nombre)}»</h2><p>${c.hay_render ? 'La app vuelve a usar el valor que está cargado en Render.' : 'Queda sin cargar: lo que dependa de este valor deja de funcionar.'}</p>
        <div class="f"><label>Tu contraseña de la app</label><input type="password" id="ig-pw" autocomplete="current-password"></div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="ig-ok">Quitar</button></div>`);
      $('#ig-ok', m).onclick = (e) => { e.currentTarget.disabled = true; guardar({ clave: c.clave, quitar: true, password: $('#ig-pw', m).value }, m); };
    }));
    $('#ig-hist').addEventListener('toggle', async (e) => {
      if (!e.target.open) return;
      const h = await api('/api/parametros/historial');
      $('#ig-hl').innerHTML = h.length ? `<div class="tbl-wrap"><table><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Detalle</th></tr></thead><tbody>${h.map((x) => `<tr><td>${fmtFecha(x.en)}</td><td>${esc(x.por || '—')}</td><td>${esc(x.grupo)} · ${esc(x.nombre)} <span class="badge ${x.accion === 'QUITADO' ? 'b-CANCELADO' : x.accion === 'VISTO' ? 'b-BORRADOR' : 'b-APROBADA'}">${x.accion === 'QUITADO' ? 'Quitado' : x.accion === 'VISTO' ? 'Vista' : 'Cambiado'}</span></td><td class="muted">${esc(x.detalle || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Todavía no hubo cambios.</p>';
    });
  };

  VIEWS['mis-consumos'] = async (main) => {
    let mes = mesActual();
    main.innerHTML = `<h1>Mis consumos</h1><p class="sub">Lo que consumiste con tu cuenta corriente en Fudo (VINILO BAR y VINILO GALPON).</p>
      <div class="toolbar"><div class="f"><label>Mes</label>${selMes('mc-mes', mes)}</div><div class="spacer"></div><button class="btn sec" id="mc-xls" disabled>⬇ Descargar</button></div><div id="mc-body"><div class="card empty">Cargando…</div></div>`;
    const cargar = async () => {
      let d; try { d = await api('/api/mis-consumos?mes=' + mes); } catch (err) { $('#mc-body').innerHTML = `<div class="card empty bad">${esc(err.message)}</div>`; return; }
      $('#mc-xls').disabled = !d.items.length;
      $('#mc-xls').onclick = () => excelConsumos(mes, [{ empleado: String(S.user.nombre || 'Mis consumos'), items: d.items }], `Mis consumos ${mes}.xlsx`);
      $('#mc-body').innerHTML = !d.vinculado && !d.items.length
        ? '<div class="card empty">Todavía no tenés un cliente de Fudo asignado. Pedile al administrador que lo cargue en tu ficha de usuario.</div>'
        : `<div class="kpis" style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:12px">
            <div class="card" style="flex:1;min-width:180px"><div class="muted">Total del mes</div><div style="font-size:1.8rem;font-weight:700">${fmtPesos(d.total)}</div>${d.descuento >= 0.01 ? `<div class="muted">con <span class="cp-desc">${fmtPesos(d.descuento)}</span> de descuentos</div>` : ''}</div>
            <div class="card" style="flex:1;min-width:180px"><div class="muted">Productos</div><div style="font-size:1.8rem;font-weight:700">${fmtN(d.unidades)}</div></div></div>
          ${d.items.length ? tablaConsumos(d.items) : '<div class="card empty">No hay consumos registrados en este mes.</div>'}
          <p class="stock-hint mt">Se actualiza cada vez que se importan los consumos desde Fudo.</p>`;
    };
    $('#mc-mes').onchange = (e) => { mes = e.target.value; cargar(); };
    cargar();
  };

  VIEWS['consumos-personal'] = async (main) => {
    let mes = mesActual();
    main.innerHTML = `<h1>Consumo del personal</h1><p class="sub">Consumos con cuenta corriente en Fudo de cada empleado (se asigna el cliente de Fudo en Usuarios → Editar).</p>
      <div class="toolbar"><div class="f"><label>Mes</label>${selMes('cp-mes', mes)}</div><div class="spacer"></div>
        <button class="btn sec" id="cp-xls" title="Resumen, por producto, detalle y una hoja por empleado" disabled>⬇ Descargar el mes</button>
        ${S.user.rol === 'ADMIN' ? '<button class="btn sec" id="cp-traer" title="Trae de Fudo lo vendido a las cuentas corrientes de los empleados en el mes elegido, sin mover stock">⬇ Traer cuentas corrientes del mes desde Fudo</button>' : ''}</div><div id="cp-body"><div class="card empty">Cargando…</div></div>`;
    if ($('#cp-traer')) $('#cp-traer').onclick = async () => {
      const b = $('#cp-traer'); const [y, mm] = mes.split('-').map(Number);
      const desde = new Date(y, mm - 1, 1), hasta = new Date(Math.min(Date.now(), new Date(y, mm, 1).getTime()));
      if (!confirm(`¿Traer de Fudo los consumos de las cuentas corrientes del personal de ${mes}?\n\nNo mueve stock. Reemplaza la carga anterior del mismo mes (lo que vino con una importación de consumos no se toca).`)) return;
      b.disabled = true; b.textContent = 'Leyendo Fudo…';
      try { const r = await api('/api/consumos-personal/carga-inicial', { method: 'POST', body: { desde: desde.toISOString(), hasta: hasta.toISOString() } });
        toast(r.cuentas.map((c) => `${c.nombre}: ${c.items} ítems de ${c.empleados} empleados`).join(' · ')); cargar();
      } catch (err) { toast(err.message, true); }
      b.disabled = false; b.textContent = '⬇ Traer cuentas corrientes del mes desde Fudo';
    };
    const cargar = async () => {
      $('#cp-xls').disabled = true;
      let d; try { d = await api('/api/consumos-personal?mes=' + mes); } catch (err) { $('#cp-body').innerHTML = `<div class="card empty bad">${esc(err.message)}</div>`; return; }
      d.empleados.sort((a, b) => b.total - a.total);
      $('#cp-xls').disabled = !d.empleados.length;
      $('#cp-xls').onclick = () => excelConsumos(mes, d.empleados);
      $('#cp-body').innerHTML = !d.empleados.length ? '<div class="card empty">No hay consumos del personal en este mes.</div>'
        : `<div class="tbl-wrap"><table><thead><tr><th>Empleado</th><th class="num">Productos</th><th class="num">Descuentos</th><th class="num">A pagar</th><th></th></tr></thead><tbody>
          ${d.empleados.map((e, i) => `<tr><td><b>${esc(e.empleado)}</b></td><td class="num">${fmtN(e.unidades)}</td><td class="num">${e.lista - e.total >= 0.01 ? `<span class="cp-desc">−${fmtPesos(e.lista - e.total)}</span>` : '<span class="muted">—</span>'}</td><td class="num"><b>${fmtPesos(e.total)}</b>${e.sin_precio ? ` <span class="muted" title="Ítems sin precio en Fudo">(+${e.sin_precio} s/precio)</span>` : ''}</td>
            <td class="num"><button class="btn ghost sm" data-cp="${i}">Ver detalle</button> <button class="btn ghost sm" data-cpx="${i}" title="Descargar el detalle de ${esc(e.empleado)} (Excel o PDF)">⬇</button></td></tr>`).join('')}
          <tr><td><b>Total</b></td><td></td><td class="num">${(() => { const l = d.empleados.reduce((t, e) => t + e.lista, 0); return l - d.total >= 0.01 ? `<span class="cp-desc">−${fmtPesos(l - d.total)}</span>` : ''; })()}</td><td class="num"><b>${fmtPesos(d.total)}</b></td><td></td></tr></tbody></table></div>
          <p class="stock-hint mt">«A pagar» ya tiene aplicados los descuentos que se hicieron en Fudo a cada venta (repartidos entre los productos de esa venta).</p>`;
      const xlsEmp = (e) => excelConsumos(mes, [e], `Consumo ${e.empleado} ${mes}.xlsx`);
      $$('[data-cpx]').forEach((b) => (b.onclick = () => xlsEmp(d.empleados[b.dataset.cpx])));
      $$('[data-cp]').forEach((b) => (b.onclick = () => { const e = d.empleados[b.dataset.cp];
        const m = modal(`<h2>${esc(e.empleado)} · ${esc(mes)}</h2><p class="muted">${fmtN(e.unidades)} productos · ${e.lista - e.total >= 0.01 ? `${fmtPesos(e.lista)} − descuentos ${fmtPesos(e.lista - e.total)} = ` : ''}<b>${fmtPesos(e.total)}</b></p>${tablaConsumos(e.items)}<div class="form-actions"><button class="btn sec" id="cp-xe">⬇ Descargar</button><button class="btn sec" data-close>Cerrar</button></div>`, { wide: true });
        (m && m.querySelector ? m.querySelector('#cp-xe') : $('#cp-xe')).onclick = () => xlsEmp(e); }));
    };
    $('#cp-mes').onchange = (e) => { mes = e.target.value; cargar(); };
    cargar();
  };

  VIEWS['mis-horas'] = async (main) => {
    const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const hoy = new Date();
    let y = hoy.getFullYear(), m = hoy.getMonth(), vista = 'mes';
    main.innerHTML = `<h1>Mis horas</h1><p class="sub">Tus días programados, tus fichadas (del reloj o del QR del local) y las horas trabajadas en cada jornada. <a href="#/manuales?m=fichar&video=1">📱 ¿Cómo fichar con QR?</a></p>
      <div id="mh-prog"></div><h2 class="mt" style="margin-top:18px">Horas trabajadas</h2>
      <div class="toolbar">
        <div style="display:flex;gap:6px;align-items:center">
          <button class="btn ghost sm" id="mh-prev" title="Mes anterior">◀</button>
          <b id="mh-tit" style="min-width:150px;text-align:center;text-transform:capitalize"></b>
          <button class="btn ghost sm" id="mh-next" title="Mes siguiente">▶</button></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn ghost sm" data-v="semana">Esta semana</button><button class="btn ghost sm" data-v="q1">1ª quincena</button>
          <button class="btn ghost sm" data-v="q2">2ª quincena</button><button class="btn ghost sm" data-v="mes">Mes completo</button></div>
      </div><div id="mh-res"><p class="muted">Cargando…</p></div>`;
    const rangoVista = () => {
      const fin = new Date(y, m + 1, 0); const lim = (d) => isoLocal(d > hoy ? hoy : d);
      if (vista === 'semana') { const l = new Date(hoy); l.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7)); return [isoLocal(l), isoLocal(hoy), 'Esta semana']; }
      if (vista === 'q1') return [isoLocal(new Date(y, m, 1)), lim(new Date(y, m, 15)), `1ª quincena de ${MESES[m]}`];
      if (vista === 'q2') return [isoLocal(new Date(y, m, 16)), lim(fin), `2ª quincena de ${MESES[m]}`];
      return [isoLocal(new Date(y, m, 1)), lim(fin), `${MESES[m]} ${y}`];
    };
    const cargar = async () => {
      const futuro = new Date(y, m, vista === 'q2' ? 16 : 1) > hoy;
      $('#mh-tit').textContent = `${MESES[m]} ${y}`;
      $('#mh-next').disabled = y === hoy.getFullYear() && m === hoy.getMonth();
      $$('[data-v]').forEach((b) => b.classList.toggle('sec', b.dataset.v === vista));
      if (futuro) { $('#mh-res').innerHTML = '<div class="card empty">Ese período todavía no empezó.</div>'; return; }
      const [desde, hasta, nombre] = rangoVista();
      $('#mh-res').innerHTML = '<p class="muted">Cargando…</p>';
      let h;
      try { h = await api(`/api/horas/mias?desde=${desde}&hasta=${hasta}`); } catch (err) { $('#mh-res').innerHTML = `<div class="card empty">${esc(err.message)}</div>`; return; }
      const act = h.actualizado ? `Datos del reloj actualizados ${fmtFecha(h.actualizado)}.` : '';
      if (!h.vinculado) {
        $('#mh-res').innerHTML = `<div class="card empty" style="padding:32px"><div style="font-size:2rem">⏱️</div>
          <b>Todavía no tenés tu número del reloj vinculado.</b><br>Pedile al administrador que cargue tu N° en el reloj en tu usuario y vas a ver acá tus horas.</div>`;
        return;
      }
      const prom = h.dias_trabajados ? Math.round(h.minutos / h.dias_trabajados) : 0;
      $('#mh-res').innerHTML = `<div class="resumen" style="margin-bottom:14px">
          <a><span>Horas trabajadas</span><b>${hm(h.minutos)}</b><small>${esc(nombre)} · del ${fmtDia(h.desde)} al ${fmtDia(h.hasta)}</small></a>
          <a><span>Días trabajados</span><b>${h.dias_trabajados}</b><small>con fichadas</small></a>
          <a><span>Promedio por día</span><b>${prom ? hm(prom) : '—'}</b><small>jornadas completas</small></a>
          ${h.incompletas ? `<a><span>Jornadas incompletas</span><b style="color:var(--accent)">${h.incompletas}</b><small>falta una fichada</small></a>` : ''}</div>
        ${h.incompletas ? `<div class="card" style="background:#fff6e5;border-color:#f3d9a4">⚠️ Hay ${h.incompletas === 1 ? 'una jornada' : h.incompletas + ' jornadas'} con una fichada de menos (entrada sin salida o al revés). Esas horas no se cuentan: avisale a tu encargado para que la corrija.</div>` : ''}
        ${h.dias.length ? `<div class="tbl-wrap">${tablaDias([...h.dias].reverse())}</div>` : '<div class="card empty">No hay fichadas en este período.</div>'}
        <p class="stock-hint mt">N° en el reloj: <b>${esc(h.legajo)}</b>${h.ultima_fichada ? ` · tu última fichada: ${fmtFecha(h.ultima_fichada)}` : ''}. ${act}
          Los turnos que pasan la medianoche cuentan para el día en que empezaron.</p>`;
    };
    $('#mh-prev').addEventListener('click', () => { if (--m < 0) { m = 11; y--; } if (vista === 'semana') vista = 'mes'; cargar(); });
    $('#mh-next').addEventListener('click', () => { if (++m > 11) { m = 0; y++; } if (vista === 'semana') vista = 'mes'; cargar(); });
    $$('[data-v]').forEach((b) => b.addEventListener('click', () => {
      vista = b.dataset.v; if (vista === 'semana') { y = hoy.getFullYear(); m = hoy.getMonth(); } cargar();
    }));
    misProximosDias($('#mh-prog'));
    cargar();
  };

  // ---------- Fichar con QR (el empleado escaneó el código del local) ----------
  const ubicacion = () => new Promise((ok) => {
    if (!navigator.geolocation) return ok(null);
    navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy || 0) }), () => ok(null), { enableHighAccuracy: true, timeout: 9000, maximumAge: 30000 });
  });
  VIEWS.fichar = async (main) => {
    const q = new URLSearchParams(location.hash.split('?')[1] || '');
    const s = q.get('s'), t = q.get('t'), h = q.get('h');
    const ayuda = `<div class="card fq-ayuda"><div class="fq-ico">📱</div><h2>Fichá con el QR del local</h2>
      <p>Abrí la cámara del celular y apuntá al código de la <b>pantalla de fichaje</b> (o al QR pegado en el local). Tocá el link y queda registrada tu entrada o salida.</p>
      <div class="fq-acc"><a class="btn" href="#/manuales?m=fichar&video=1">▶ Ver el video (1 min)</a>${puede('misHoras') ? '<a class="btn sec" href="#/mis-horas">Ver mis horas</a>' : ''}</div><p class="muted gf-chico" style="margin-top:12px"><a href="/manuales/manual-fichar.pdf" target="_blank" rel="noopener">📖 Manual completo (PDF)</a></p></div>`;
    if (!s || !t || !h) { main.innerHTML = ayuda; return; }
    // que recargar la página no vuelva a fichar
    try { history.replaceState(null, '', '#/fichar'); } catch (_) { /* nada */ }
    main.innerHTML = `<div class="card fq-res fq-cargando"><div class="gf-spin"></div><b>Registrando tu fichada…</b>${t === 'F' ? '<p class="muted">Permití la ubicación del celular si te la pide.</p>' : ''}</div>`;
    const enviar = async (pos) => api('/api/fichar', { method: 'POST', body: { s, t, h, ...(pos || {}) } });
    let r;
    try {
      r = await enviar(t === 'F' ? await ubicacion() : null);
    } catch (err) {
      if (/ubicaci/i.test(err.message) && t !== 'F') {
        main.innerHTML = '<div class="card fq-res fq-cargando"><div class="gf-spin"></div><b>Este local pide la ubicación…</b><p class="muted">Permití la ubicación del celular.</p></div>';
        try { r = await enviar(await ubicacion()); } catch (e2) { err = e2; }
      }
      if (!r) {
        main.innerHTML = `<div class="card fq-res fq-mal"><div class="fq-ico">⚠️</div><h2>No se registró</h2><p>${esc(err.message)}</p>${/venci|válido/i.test(err.message) ? '<p class="muted">Volvé a escanear el código que está en la pantalla ahora.</p>' : ''}<a class="btn sec" href="#/inicio">Ir al inicio</a></div>`;
        return;
      }
    }
    const ent = r.tipo === 'ENTRADA', j = r.jornada;
    const local = String(r.local).replace(/^VINILO\s+GALP[OÓ]N$/i, 'El Galpón').replace(/^VINILO BAR$/i, 'Vinilo Bar');
    main.innerHTML = `<div class="card fq-res ${ent ? 'fq-ent' : 'fq-sal'}">
        <div class="fq-ico">${ent ? '✅' : '👋'}</div>
        <h2>${r.registrada ? (ent ? '¡Entrada registrada!' : '¡Salida registrada!') : 'Ya habías fichado'}</h2>
        <div class="fq-hora">${esc(r.hora)}</div>
        <p class="fq-loc">${esc(local)} · ${esc(S.user.nombre)}</p>
        ${!r.registrada ? '<p class="muted">Fichaste hace menos de 2 minutos: no se registró de nuevo.</p>' : ent ? '<p>¡Buen turno! 🍕</p>' : '<p>¡Gracias por el turno! Que descanses.</p>'}
        ${j && j.tramos.length ? `<div class="fq-jor"><b>Hoy</b>${j.tramos.map((x) => `<span>${esc(x.entrada)} → ${x.salida ? esc(x.salida) : '<i>en curso</i>'}</span>`).join('')}${j.minutos ? `<span class="fq-tot">${hm(j.minutos)} trabajadas</span>` : ''}</div>` : ''}
        ${r.nuevo_legajo ? `<p class="muted gf-chico">Se te asignó el legajo ${esc(r.nuevo_legajo)} para calcular tus horas.</p>` : ''}
        <div class="fq-acc">${puede('misHoras') ? '<a class="btn sec" href="#/mis-horas">Mis horas</a>' : ''}<a class="btn" href="#/inicio">Listo</a></div>
      </div>`;
    if (navigator.vibrate) navigator.vibrate(r.registrada ? [80, 60, 80] : 40);
  };

  // Configuración del fichaje con QR (desde Horas del personal)
  async function configFicharQR() {
    const md = modal('<h2>📱 Fichar con QR</h2><p class="muted">Cargando…</p>', { wide: true });
    let C; try { C = await api('/api/fichar/config'); } catch (err) { md.innerHTML = `<p>⚠️ ${esc(err.message)}</p><div class="form-actions"><button class="btn sec" data-close>Cerrar</button></div>`; $$('[data-close]', md).forEach((b) => (b.onclick = closeModal)); return; }
    const svgDe = async (t) => { const r = await fetch(`/api/fichar/qr.svg?t=${encodeURIComponent(t)}`, { headers: { Authorization: 'Bearer ' + S.token } }); return r.ok ? r.text() : ''; };
    const lindo = (n) => String(n || '').replace(/^VINILO\s+GALP[OÓ]N$/i, 'El Galpón').replace(/^VINILO BAR$/i, 'Vinilo Bar');
    md.innerHTML = `<h2>📱 Fichar con QR</h2>
      <p class="muted">El personal ficha escaneando un código con su celular (con su usuario de la app). Las fichadas se suman a las del reloj y se ven en esta misma pantalla. <a href="#/manuales?m=fichar&video=1">▶ Video</a> · <a href="/manuales/manual-fichar.pdf" target="_blank" rel="noopener">📖 Manual</a> para compartir con el equipo.</p>
      <div class="fq-modos"><div><b>🖥️ Pantalla de fichaje</b> <span class="kb-tag ped">Recomendada</span><p class="muted gf-chico">Una tablet o compu del local muestra un QR que cambia cada 30 segundos: una foto del código no sirve para fichar desde otro lado.</p></div>
        <div><b>🖨️ QR impreso</b><p class="muted gf-chico">Para pegar en la pared. Con la ubicación del local cargada, solo se puede fichar estando ahí (GPS del celular).</p></div></div>
      ${C.sin_legajo ? `<p class="gf-aviso suave">ℹ️ ${C.sin_legajo} usuario${C.sin_legajo === 1 ? '' : 's'} no tiene${C.sin_legajo === 1 ? '' : 'n'} legajo: al fichar por primera vez se les asigna uno de la app (A + número).</p>` : ''}
      ${C.locales.map((L) => `<section class="fq-loc-cfg" data-suc="${L.sucursal_id}">
        <div class="gf-cab"><h3>${esc(lindo(L.nombre))}</h3><label class="check"><input type="checkbox" class="fq-act" ${L.activo ? 'checked' : ''}> Fichaje con QR activo</label></div>
        <div class="fq-cfg-g">
          <div><b>Pantalla de fichaje</b><p class="muted gf-chico">Abrí este link en la tablet del local y dejala prendida.</p>
            <div class="fq-link"><input readonly value="${esc(L.pantalla)}"><button class="btn sec sm" data-cop="${esc(L.pantalla)}">Copiar</button><a class="btn sm" href="${esc(L.pantalla)}" target="_blank" rel="noopener">Abrir</a></div></div>
          <div><b>QR impreso</b><p class="muted gf-chico">${L.lat != null ? `Exige estar a menos de ${L.radio_m} m del local.` : '<span class="kb-tarde">Sin ubicación cargada: se podría fichar desde cualquier lado.</span>'}</p>
            <button class="btn sec sm" data-imp="${L.sucursal_id}">🖨️ Imprimir QR</button></div>
          <div class="fq-ubic"><b>Ubicación del local</b>
            <div class="row"><div class="f"><label>Latitud</label><input class="fq-lat" inputmode="decimal" value="${L.lat ?? ''}"></div><div class="f"><label>Longitud</label><input class="fq-lng" inputmode="decimal" value="${L.lng ?? ''}"></div><div class="f s"><label>Radio (m)</label><input class="fq-rad" type="number" min="30" max="2000" value="${L.radio_m}"></div></div>
            <div class="fq-ubic-acc"><button class="btn ghost sm fq-aqui">📍 Estoy en el local: usar mi ubicación</button><label class="check"><input type="checkbox" class="fq-exi" ${L.exigir_ubicacion ? 'checked' : ''}> Pedir ubicación también con la pantalla</label></div></div>
        </div>
        <div class="fq-pie"><span class="muted gf-chico">${L.fichadas_24h} fichada${L.fichadas_24h === 1 ? '' : 's'} con QR en las últimas 24 h</span><span class="gf-flex"></span><button class="btn ghost sm fq-regen">Cambiar códigos</button><button class="btn sm fq-guardar">Guardar</button></div>
      </section>`).join('')}
      <div class="form-actions"><button class="btn sec" data-close>Cerrar</button></div>`;
    $$('[data-close]', md).forEach((b) => (b.onclick = closeModal));
    $$('[data-cop]', md).forEach((b) => (b.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(b.dataset.cop); toast('Link copiado'); }));
    $$('.fq-loc-cfg', md).forEach((sec) => {
      const suc = Number(sec.dataset.suc), L = C.locales.find((x) => x.sucursal_id === suc);
      $('[data-imp]', sec).onclick = async () => {
        const svg = await svgDe(L.fijo);
        const w = window.open('', '_blank'); if (!w) { toast('Permití las ventanas emergentes para imprimir', true); return; }
        w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Fichar · ${esc(lindo(L.nombre))}</title><style>body{font-family:Arial,sans-serif;text-align:center;padding:14mm;color:#1d3b53}svg{width:120mm;height:120mm}h1{font-size:34px;margin:0 0 4mm}h2{font-size:22px;margin:0 0 8mm;color:#555;font-weight:normal}p{font-size:18px}</style></head><body>
          <h1>⏱️ Fichá tu entrada y salida</h1><h2>${esc(lindo(L.nombre))}</h2>${svg}<p>Abrí la cámara del celular, apuntá al código y tocá el link.<br>Tenés que estar logueado en la app${L.lat != null ? ' y en el local' : ''}.</p><script>setTimeout(()=>print(),300)<\/script></body></html>`);
        w.document.close();
      };
      $('.fq-aqui', sec).onclick = async (e) => {
        e.target.disabled = true; e.target.textContent = 'Buscando ubicación…';
        const p = await ubicacion(); e.target.disabled = false; e.target.textContent = '📍 Estoy en el local: usar mi ubicación';
        if (!p) { toast('No se pudo obtener la ubicación: permitila en el navegador', true); return; }
        $('.fq-lat', sec).value = p.lat.toFixed(6); $('.fq-lng', sec).value = p.lng.toFixed(6);
        toast(`Ubicación tomada (precisión ${p.precision} m). Tocá Guardar.`);
      };
      const guardar = async (regenerar) => {
        try {
          await api(`/api/fichar/config/${suc}`, { method: 'PUT', body: { lat: $('.fq-lat', sec).value.trim() || null, lng: $('.fq-lng', sec).value.trim() || null, radio_m: Number($('.fq-rad', sec).value) || 150,
            exigir_ubicacion: $('.fq-exi', sec).checked, activo: $('.fq-act', sec).checked, regenerar } });
          toast(regenerar ? 'Códigos nuevos: volvé a abrir la pantalla y a imprimir el QR' : 'Guardado'); closeModal(); configFicharQR();
        } catch (err) { toast(err.message, true); }
      };
      $('.fq-guardar', sec).onclick = () => guardar(false);
      $('.fq-regen', sec).onclick = () => { if (confirm('Se invalidan el QR impreso y el link de la pantalla de este local. ¿Seguro?')) guardar(true); };
    });
  }

  VIEWS.horas = async (main) => {
    const pre = presetsPeriodo();
    main.innerHTML = `<h1>Horas del personal</h1><p class="sub">Fichadas del reloj (CrossChex Cloud) y del QR de cada local, y horas trabajadas por empleado.</p>
      <div id="hs-sync"></div>
      <div class="toolbar">
        <div class="f"><label>Desde</label><input type="date" id="hs-d" value="${pre.mes[0]}"></div>
        <div class="f"><label>Hasta</label><input type="date" id="hs-h" value="${pre.mes[1]}"></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px">
          <button class="btn ghost sm" data-pre="semana">Esta semana</button><button class="btn ghost sm" data-pre="quincena">Quincena</button>
          <button class="btn ghost sm" data-pre="mes">Este mes</button><button class="btn ghost sm" data-pre="mesAnt">Mes anterior</button></div>
        <div class="f"><label>Local</label><select id="hs-suc"><option value="">Todos</option></select></div>
        <div class="spacer"></div><button class="btn sec" id="hs-rel">🏠 Relojes y locales</button><button class="btn sec" id="hs-qr">📱 Fichar con QR</button><button class="btn sec" id="hs-csv">⬇ Descargar</button>
      </div><div id="hs-avisos"></div><div id="hs-tbl"><p class="muted">Cargando…</p></div>`;
    $('#hs-qr').onclick = configFicharQR;
    let datos = null, sucSel = localStorage.getItem('hs_suc') || '';
    const nomSuc = (id) => { if (!id) return 'Sin local'; const x = (datos.sucursales || []).find((s) => s.id === Number(id)); return x ? x.nombre.replace(/^VINILO\s*/i, '') : `Local ${id}`; };
    // Empleados con solo los tramos del local elegido (las horas cuentan para el local donde se fichó la entrada)
    const filtrar = (emps) => !sucSel ? emps : emps.map((e) => {
      const dias = e.dias.map((d) => { const tr = d.tramos.filter((t) => String(t.suc || 0) === sucSel); return tr.length ? { ...d, tramos: tr, minutos: tr.reduce((a, t) => a + t.minutos, 0), incompleta: tr.some((t) => !t.salida) } : null; }).filter(Boolean);
      return { ...e, dias, minutos: dias.reduce((a, d) => a + d.minutos, 0), dias_trabajados: dias.filter((d) => d.minutos > 0).length, incompletas: dias.filter((d) => d.incompleta).length };
    }).filter((e) => e.dias.length);
    const sucsConHoras = () => { const set = new Set(); for (const e of datos.empleados) for (const k of Object.keys(e.por_sucursal || {})) set.add(Number(k)); return [...set].sort((a, b) => (a || 999) - (b || 999)); };
    function relojes() {
      const rs = datos.relojes || [];
      const m = modal(`<h2>Relojes y locales</h2><p class="muted">Elegí en qué local está cada reloj. Las horas de cada turno cuentan para el local donde se fichó la entrada. Los QR ya saben su local.</p>
        ${rs.length ? `<div class="tbl-wrap"><table><thead><tr><th>Reloj</th><th class="num">Fichadas</th><th>Última</th><th>Local</th></tr></thead><tbody>
        ${rs.map((r) => `<tr><td><b>${esc(r.device_name || r.device_sn)}</b><br><span class="code muted">${esc(r.device_sn)}</span></td><td class="num">${fmtN(r.fichadas)}</td><td>${r.ultima ? fmtFecha(r.ultima) : '—'}</td>
          <td>${r.es_qr ? `<span class="badge">${esc(nomSuc(r.sucursal_id))}</span> <span class="muted">(QR)</span>` : `<select data-rel="${esc(r.device_sn)}"><option value="">— Elegir local —</option>${datos.sucursales.map((s) => `<option value="${s.id}" ${s.id === r.sucursal_id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select>`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card empty">Todavía no hay fichadas.</div>'}
        <div class="form-actions"><button class="btn" data-close>Listo</button></div>`, { wide: true });
      $$('[data-rel]', m).forEach((sel) => (sel.onchange = async () => {
        try { await api('/api/horas/relojes', { method: 'POST', body: { device_sn: sel.dataset.rel, sucursal_id: sel.value ? Number(sel.value) : null } }); toast('Local del reloj guardado'); await cargar(); }
        catch (err) { toast(err.message, true); }
      }));
    }
    $('#hs-rel').onclick = relojes;
    $('#hs-suc').onchange = () => { sucSel = $('#hs-suc').value; try { localStorage.setItem('hs_suc', sucSel); } catch (_) { /* nada */ } pintarTabla(); };
    const pintarSync = () => {
      const u = datos.ultimo;
      $('#hs-sync').innerHTML = !datos.configurado
        ? `<div class="card" style="background:#faf8f5">🔌 <b>CrossChex:</b> no configurado. Cargá <span class="code">CROSSCHEX_API_KEY</span> y <span class="code">CROSSCHEX_API_SECRET</span> en Render (Environment) para traer las fichadas del reloj.</div>`
        : `<div class="card" style="background:#faf8f5;display:flex;gap:14px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:260px">⏱️ <b>Reloj conectado</b> · ${fmtN(datos.fichadas_total)} fichadas${datos.ultima_fichada ? ` · última ${fmtFecha(datos.ultima_fichada)}` : ''}<br>
          <span class="stock-hint">${u ? `Última sincronización: ${fmtFecha(u.fin || u.inicio)} · ${u.ok === false ? `<b class="bad">Error: ${esc(u.detalle || '')}</b>` : u.ok ? `${fmtN(u.leidos)} leídas, ${fmtN(u.creados)} nuevas` : 'en curso…'}` : 'Todavía no se sincronizó.'}
          · Los turnos que pasan la medianoche cuentan para el día en que empezaron (corte ${datos.corte}:00 h).</span></div>
          <button class="btn sec" id="hs-sync-btn">Sincronizar</button><button class="btn ghost sm" id="hs-sync-31">Traer últimos 31 días</button></div>`;
      const sync = async (dias) => {
        try {
          await api('/api/horas/sincronizar', { method: 'POST', body: dias ? { dias } : {} });
          toast('Sincronizando con el reloj… puede tardar un minuto (CrossChex permite una consulta cada 15 segundos).');
          await cargar();
        } catch (err) { toast(err.message, true); }
      };
      if (datos.sincronizando) {
        const b = $('#hs-sync-btn'); if (b) { b.disabled = true; b.textContent = 'Sincronizando…'; }
        if ($('#hs-sync-31')) $('#hs-sync-31').hidden = true;
        clearTimeout(VIEWS.horas._t);
        VIEWS.horas._t = setTimeout(async () => {
          if (!location.hash.startsWith('#/horas')) return;
          const antes = datos.ultimo && datos.ultimo.id;
          await cargar().catch(() => {});
          if (!datos.sincronizando && datos.ultimo) toast(datos.ultimo.ok === false ? `Reloj: ${datos.ultimo.detalle}` : `Reloj sincronizado: ${datos.ultimo.creados} fichadas nuevas`, datos.ultimo.ok === false);
        }, 5000);
      }
      if ($('#hs-sync-btn') && !datos.sincronizando) { $('#hs-sync-btn').onclick = () => sync(); $('#hs-sync-31').onclick = () => sync(31); }
    };
    const pintarTabla = () => {
      const locs = sucsConHoras();
      // Selector de local: los que tienen horas en el período (y «Sin local» si hay relojes sin asignar)
      const sel = $('#hs-suc');
      const opciones = [...new Set([...datos.sucursales.map((x) => x.id), ...locs])].filter((id) => id === 0 ? locs.includes(0) : true);
      sel.innerHTML = '<option value="">Todos</option>' + opciones.map((id) => `<option value="${id}">${esc(nomSuc(id))}</option>`).join('');
      if (sucSel && !opciones.map(String).includes(sucSel)) sucSel = '';
      sel.value = sucSel;
      const sinLocal = (datos.relojes || []).filter((r) => !r.sucursal_id);
      $('#hs-avisos').innerHTML = sinLocal.length ? `<div class="card hs-aviso">🏠 ${sinLocal.length === 1 ? `El reloj <b>${esc(sinLocal[0].device_name || sinLocal[0].device_sn)}</b> no tiene` : `${sinLocal.length} relojes no tienen`} local asignado: sus horas aparecen como «Sin local». <button class="btn sm" id="hs-asig">Asignar local</button></div>` : '';
      if ($('#hs-asig')) $('#hs-asig').onclick = relojes;
      const emps = filtrar(datos.empleados);
      const total = emps.reduce((a, e) => a + e.minutos, 0);
      const cols = !sucSel && locs.length > 1 ? locs : [];
      const totLoc = (id) => emps.reduce((a, e) => a + ((e.por_sucursal || {})[id] || 0), 0);
      $('#hs-tbl').innerHTML = emps.length ? `<p class="muted">${emps.length} empleados · ${hm(total)} h en el período${sucSel ? ` en <b>${esc(nomSuc(Number(sucSel)))}</b>` : cols.length ? ` (${cols.map((id) => `${esc(nomSuc(id))} ${hm(totLoc(id))} h`).join(' · ')})` : ''}. Tocá un empleado para ver el detalle por día.</p>
        <div class="tbl-wrap"><table><thead><tr><th>Empleado</th><th>N° reloj</th><th class="num">Días</th>${cols.map((id) => `<th class="num">${esc(nomSuc(id))}</th>`).join('')}<th class="num">Horas${cols.length ? ' total' : ''}</th><th class="num">Promedio/día</th><th class="num">Incompletas</th></tr></thead><tbody>
        ${emps.map((e, i) => `<tr class="hs-row" data-i="${i}" style="cursor:pointer"><td><b>${esc(e.usuario || e.nombre || '—')}</b>${e.usuario && e.nombre && e.usuario !== e.nombre ? ` <span class="muted">(${esc(e.nombre)})</span>` : ''}${e.usuario_id ? '' : ' <span class="badge b-CANCELADO" title="Cargá este N° en el usuario">sin usuario</span>'}</td>
          <td class="code">${esc(e.workno)}</td><td class="num">${e.dias_trabajados}</td>${cols.map((id) => { const m = (e.por_sucursal || {})[id] || 0; return `<td class="num ${m ? '' : 'muted'}">${m ? hm(m) : '—'}</td>`; }).join('')}<td class="num"><b>${hm(e.minutos)}</b></td>
          <td class="num">${e.dias_trabajados ? hm(Math.round(e.minutos / e.dias_trabajados)) : '—'}</td><td class="num ${e.incompletas ? 'stock-hint bad' : ''}">${e.incompletas || ''}</td></tr>
          <tr class="hs-det" data-det="${i}" hidden><td colspan="${6 + cols.length}">${tablaDias(e.dias, locs.length > 1 || sucSel ? nomSuc : null)}</td></tr>`).join('')}
        ${cols.length ? `<tr class="hs-tot"><td><b>Total</b></td><td></td><td></td>${cols.map((id) => `<td class="num"><b>${hm(totLoc(id))}</b></td>`).join('')}<td class="num"><b>${hm(total)}</b></td><td></td><td></td></tr>` : ''}
        </tbody></table></div>` : `<div class="card empty">${datos.configurado ? `No hay fichadas en el período${sucSel ? ' para ese local' : ''}.` : 'Sin datos del reloj todavía.'}</div>`;
      $$('.hs-row').forEach((r) => r.addEventListener('click', () => { const d = $(`[data-det="${r.dataset.i}"]`); d.hidden = !d.hidden; }));
    };
    const cargar = async () => {
      datos = await api(`/api/horas?desde=${$('#hs-d').value}&hasta=${$('#hs-h').value}`);
      pintarSync();
      pintarTabla();
    };
    $$('[data-pre]').forEach((b) => b.addEventListener('click', () => { const [d, h] = pre[b.dataset.pre]; $('#hs-d').value = d; $('#hs-h').value = h; cargar().catch((e) => toast(e.message, true)); }));
    ['#hs-d', '#hs-h'].forEach((sel) => $(sel).addEventListener('change', () => cargar().catch((e) => toast(e.message, true))));
    $('#hs-csv').onclick = () => {
      const emps = filtrar(datos.empleados), locs = sucsConHoras(), cols = !sucSel && locs.length > 1 ? locs : [];
      const h = (m) => Math.round((m || 0) / 6) / 10;
      const fmtR = { 3: 'entero' }; cols.forEach((_, i) => { fmtR[4 + i] = 'num'; }); fmtR[4 + cols.length] = 'num'; fmtR[5 + cols.length] = 'entero';
      const loc = sucSel ? ` ${nomSuc(Number(sucSel))}` : '';
      descargarExcel(`Horas${loc} ${$('#hs-d').value} al ${$('#hs-h').value}.xlsx`, [{ nombre: 'Resumen', totales: true, formatos: fmtR, filas: [
        ['Empleado', 'Nombre en reloj', 'N reloj', 'Días trabajados', ...cols.map((id) => `Horas ${nomSuc(id)}`), cols.length ? 'Horas total' : 'Horas', 'Jornadas incompletas'],
        ...emps.map((e) => [e.usuario || '', e.nombre || '', e.workno, e.dias_trabajados, ...cols.map((id) => h((e.por_sucursal || {})[id])), h(e.minutos), e.incompletas]),
      ] }, { nombre: 'Detalle por día', totales: true, formatos: { 9: 'num' }, filas: [
        ['Empleado', 'N reloj', 'Jornada', 'Día', 'Local', 'Entrada', 'Salida', 'Fichadas', 'Horas (h:mm)', 'Horas', 'Incompleta'],
        ...emps.flatMap((e) => e.dias.flatMap((d) => d.tramos.map((t) => [e.usuario || e.nombre || '', e.workno, d.fecha, diaSem(d.fecha), nomSuc(t.suc), t.entrada, t.salida || 'sin salida', d.marcas.join(' '), hm(t.minutos), h(t.minutos), t.salida ? '' : 'SI']))),
      ] }]);
    };
    await cargar();
  };

  // ---------- Movimientos ----------
  VIEWS.movimientos = async (main) => {
    main.innerHTML = `
      <h1>Movimientos</h1><p class="sub">Historial de recepciones, transferencias, consumos y ajustes (últimos 500 según filtro).</p>
      <div class="toolbar">
        <div class="f"><label>Tipo</label><select id="v-tipo"><option value="">Todos</option>${Object.entries(TIPO_LBL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="f"><label>Almacén</label><select id="v-alm">${optAlmacenes('', { soloActivos: false, vacio: 'Todos' })}</select></div>
        <div class="f"><label>Desde</label><input type="date" id="v-desde"></div>
        <div class="f"><label>Hasta</label><input type="date" id="v-hasta"></div>
        <div class="spacer"></div><button class="btn sec" id="v-csv">⬇ Descargar</button>
      </div><div id="v-tbl"></div>`;
    let rows = [];
    const cargar = async () => {
      const qs = new URLSearchParams();
      [['tipo', '#v-tipo'], ['almacen_id', '#v-alm'], ['desde', '#v-desde'], ['hasta', '#v-hasta']].forEach(([k, s]) => { if ($(s).value) qs.set(k, $(s).value); });
      rows = await api('/api/movimientos?' + qs);
      $('#v-tbl').innerHTML = rows.length ? `<div class="tbl-wrap"><table><thead><tr><th>#</th><th>Fecha</th><th>Tipo</th><th>Desde</th><th>Hacia</th><th>Proveedor / referencia</th><th class="num">Ítems</th><th class="num">Unidades</th><th>Usuario</th><th></th></tr></thead><tbody>
        ${rows.map((m) => `<tr><td>${m.id}</td><td>${fmtFecha(m.fecha)}</td><td><span class="badge b-${m.tipo}">${TIPO_LBL[m.tipo]}</span></td><td>${esc(m.origen || '—')}</td><td>${esc(m.destino || (m.tipo === 'AJUSTE' ? '' : '—'))}</td>
          <td>${m.proveedor ? `<b>${esc(m.proveedor)}</b>${m.referencia ? '<br>' : ''}` : ''}<span class="${m.proveedor ? 'muted' : ''}">${esc(m.referencia || '')}</span></td><td class="num">${m.items}</td><td class="num">${(m.tipo === 'AJUSTE' || m.tipo === 'PRODUCCION') && m.unidades > 0 ? '+' : ''}${fmtN(m.unidades)}</td><td>${esc(m.usuario)}</td>
          <td><button class="btn ghost sm" data-ver="${m.id}">Ver</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="card empty">Sin movimientos para el filtro.</div>';
      $$('[data-ver]').forEach((b) => b.addEventListener('click', () => verMovimiento(b.dataset.ver)));
    };
    ['#v-tipo', '#v-alm', '#v-desde', '#v-hasta'].forEach((s) => $(s).addEventListener('change', () => cargar().catch((e) => toast(e.message, true))));
    $('#v-csv').onclick = () => descargarExcel(`Movimientos ${hoyISO()}.xlsx`, [{ nombre: 'Movimientos', formatos: { 7: 'entero', 8: 'num' }, filas: [
      ['Id', 'Fecha', 'Tipo', 'Desde', 'Hacia', 'Proveedor', 'Referencia', 'Items', 'Unidades', 'Usuario', 'Observacion'],
      ...rows.map((m) => [m.id, fmtFecha(m.fecha), TIPO_LBL[m.tipo], m.origen || '', m.destino || '', m.proveedor || '', m.referencia || '', Number(m.items) || 0, Number(m.unidades) || 0, m.usuario, m.observacion || '']),
    ] }]);
    await cargar();
  };

  async function verMovimiento(id) {
    try {
      const m = await api('/api/movimientos/' + id);
      modal(`<h2>${TIPO_LBL[m.tipo]} #${m.id}</h2>
        <p class="muted">${fmtFecha(m.fecha)} · ${esc(m.usuario)}${m.origen ? ` · Desde <b>${esc(m.origen)}</b>` : ''}${m.destino ? ` · Hacia <b>${esc(m.destino)}</b>` : ''}</p>
        ${m.proveedor ? `<p><b>Proveedor:</b> ${esc(m.proveedor)}</p>` : ''}${m.referencia ? `<p><b>Referencia:</b> ${esc(m.referencia)}</p>` : ''}${m.pedido_id ? `<p><b>Nota de pedido:</b> #${m.pedido_id}</p>` : ''}
        <div class="tbl-wrap"><table><thead><tr><th>Código</th><th>Producto</th><th class="num">Cantidad</th></tr></thead><tbody>
        ${m.items.map((i) => `<tr><td class="code">${esc(i.codigo)}</td><td>${esc(i.nombre)}</td><td class="num ${m.tipo === 'PRODUCCION' && i.cantidad < 0 ? 'muted' : ''}">${(m.tipo === 'AJUSTE' || m.tipo === 'PRODUCCION') && i.cantidad > 0 ? '+' : ''}${fmtN(i.cantidad)} ${esc(i.unidad)}${m.tipo === 'PRODUCCION' ? (i.cantidad > 0 ? ' · producido' : ' · insumo') : ''}</td></tr>`).join('')}
        </tbody></table></div>${m.observacion ? `<p class="obs mt">${esc(m.observacion)}</p>` : ''}
        <div class="form-actions"><button class="btn sec" data-close>Cerrar</button></div>`, { wide: true });
    } catch (err) { toast(err.message, true); }
  }

  // ---------- Notas de pedido ----------
  VIEWS.pedidos = async (main) => {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    main.innerHTML = `
      <h1>Notas de pedido</h1><p class="sub">${S.user.rol === 'REQUIRENTE' ? 'Solicitá transferencias de mercadería entre almacenes y seguí su estado.' : 'Solicitudes de transferencia entre almacenes.'}</p>
      <div class="toolbar">
        <div class="f"><label>Estado</label><select id="p-est"><option value="PENDIENTE">Pendientes</option><option value="">Todos</option><option value="COMPLETADO">Completados</option><option value="RECHAZADO">Rechazados</option><option value="CANCELADO">Cancelados</option></select></div>
        <div class="spacer"></div>${puede('crearPedido') ? '<button class="btn" id="p-new">+ Nueva nota de pedido</button>' : ''}
      </div><div id="p-list"></div>`;
    const cargar = async () => {
      const est = $('#p-est').value;
      const list = await api('/api/pedidos' + (est ? '?estado=' + est : ''));
      $('#p-list').innerHTML = list.length ? list.map((p) => `
        <div class="pedido"><header>
          <span class="t">#${p.id}</span><span class="badge b-${p.estado}">${p.estado}</span>
          <span><b>${esc(p.origen)}</b> → <b>${esc(p.destino)}</b></span><span class="sp"></span>
          <span class="r">${esc(p.solicitante)} · ${fmtFecha(p.creado_en)}</span>
        </header><div class="body">
          <div class="tbl-wrap"><table><thead><tr><th>Código</th><th>Producto</th><th class="num">Pedido</th>${p.estado === 'PENDIENTE' && puede('atenderPedido') ? `<th class="num">Disp. en ${esc(p.origen)}</th>` : ''}${p.estado === 'COMPLETADO' ? '<th class="num">Entregado</th>' : ''}</tr></thead><tbody>
          ${p.items.map((i) => `<tr><td class="code">${esc(i.codigo)}</td><td>${esc(i.nombre)}</td><td class="num">${fmtN(i.cantidad)}</td>
            ${p.estado === 'PENDIENTE' && puede('atenderPedido') ? `<td class="num ${i.disponible_origen < i.cantidad ? 'stock-hint bad' : ''}">${fmtN(i.disponible_origen)}</td>` : ''}
            ${p.estado === 'COMPLETADO' ? `<td class="num">${fmtN(i.cantidad_entregada)}</td>` : ''}</tr>`).join('')}</tbody></table></div>
          ${p.observacion ? `<p class="obs">📝 ${esc(p.observacion)}</p>` : ''}
          ${p.motivo_rechazo ? `<p class="obs">Motivo de rechazo: ${esc(p.motivo_rechazo)}</p>` : ''}
          ${p.atendido_por ? `<p class="obs">Atendido por ${esc(p.atendido_por)} · ${fmtFecha(p.atendido_en)}</p>` : ''}
          ${p.estado === 'PENDIENTE' ? `<div class="form-actions">
            ${(p.solicitante_id === S.user.id || S.user.rol === 'ADMIN') ? `<button class="btn sec sm" data-cancel="${p.id}">Cancelar pedido</button>` : ''}
            ${puede('atenderPedido') ? `<button class="btn danger sm" data-rech="${p.id}">Rechazar</button><button class="btn ok sm" data-aten="${p.id}">Atender y transferir</button>` : ''}
          </div>` : ''}
        </div></div>`).join('') : '<div class="card empty">No hay notas de pedido para este filtro.</div>';
      $$('[data-aten]').forEach((b) => b.addEventListener('click', () => atenderPedido(list.find((x) => x.id == b.dataset.aten), cargar)));
      $$('[data-rech]').forEach((b) => b.addEventListener('click', () => rechazarPedido(b.dataset.rech, cargar)));
      $$('[data-cancel]').forEach((b) => b.addEventListener('click', async () => {
        if (!confirm('¿Cancelar esta nota de pedido?')) return;
        try { await api(`/api/pedidos/${b.dataset.cancel}/cancelar`, { method: 'POST' }); toast('Pedido cancelado'); cargar(); actualizarPill(); }
        catch (err) { toast(err.message, true); }
      }));
    };
    $('#p-est').addEventListener('change', () => cargar().catch((e) => toast(e.message, true)));
    if ($('#p-new')) $('#p-new').onclick = () => nuevoPedido(cargar);
    await cargar();
    if (params.get('nuevo') && puede('crearPedido')) nuevoPedido(cargar);
  };

  async function nuevoPedido(onDone) {
    const productos = (await api('/api/productos')).filter((p) => p.activo);
    const lineas = [];
    const m = modal(`<h2>Nueva nota de pedido</h2>
      <div class="row"><div class="f"><label>Pedir desde (origen)</label><select id="n-orig">${optAlmacenes('', { vacio: 'Seleccionar…', todos: true })}</select></div>
        <div class="f"><label>Para (destino)</label><select id="n-dest">${optAlmacenes('', { vacio: 'Seleccionar…' })}</select></div></div>
      <div class="row mt"><div class="f w"><label>Producto</label><input id="n-prod" list="n-prod-list" autocomplete="off" placeholder="Código o nombre…">
        <datalist id="n-prod-list">${productos.map((p) => `<option value="${esc(p.codigo)} — ${esc(p.nombre)}"></option>`).join('')}</datalist></div>
        <div class="f s"><label>Cantidad</label><input id="n-cant" type="number" min="1" step="1" inputmode="numeric"></div>
        <div><button class="btn sec" id="n-add" type="button">Agregar</button></div></div>
      <div id="n-lines" class="mt"></div>
      <div class="f mt"><label>Observaciones</label><textarea id="n-obs" maxlength="1000" placeholder="Ej.: para el evento del sábado"></textarea></div>
      <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="n-save">Enviar pedido</button></div>`, { wide: true });
    const buscar = (txt) => { const c = txt.split(' — ')[0].trim().toUpperCase(); return productos.find((p) => p.codigo.toUpperCase() === c); };
    const pintar = () => {
      $('#n-lines', m).innerHTML = lineas.length ? `<div class="tbl-wrap"><table><thead><tr><th>Código</th><th>Producto</th><th class="num">Cantidad</th><th></th></tr></thead><tbody>
        ${lineas.map((l, i) => `<tr><td class="code">${esc(l.p.codigo)}</td><td>${esc(l.p.nombre)} ${badgesAlerta(l.p)}</td><td class="num">${fmtN(l.cantidad)}</td><td class="num"><button class="btn ghost sm" data-del="${i}">✕</button></td></tr>`).join('')}
        </tbody></table></div>` : '<p class="muted">Agregá los productos que necesitás.</p>';
      $$('[data-del]', m).forEach((b) => b.addEventListener('click', () => { lineas.splice(Number(b.dataset.del), 1); pintar(); }));
    };
    const agregar = () => {
      const p = buscar($('#n-prod', m).value);
      const c = parseInt($('#n-cant', m).value, 10);
      if (!p) return toast('Elegí un producto de la lista', true);
      if (!Number.isInteger(c) || c < 1) return toast('Ingresá una cantidad válida', true);
      const ex = lineas.find((l) => l.p.id === p.id);
      if (ex) ex.cantidad += c; else lineas.push({ p, cantidad: c });
      $('#n-prod', m).value = ''; $('#n-cant', m).value = ''; $('#n-prod', m).focus();
      pintar();
    };
    $('#n-add', m).onclick = agregar;
    $('#n-prod', m).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#n-cant', m).focus(); } });
    $('#n-cant', m).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } });
    $('#n-save', m).onclick = async () => {
      if (!lineas.length) return toast('Agregá al menos un producto', true);
      try {
        const r = await api('/api/pedidos', { method: 'POST', body: {
          origen_id: $('#n-orig', m).value, destino_id: $('#n-dest', m).value, observacion: $('#n-obs', m).value,
          items: lineas.map((l) => ({ producto_id: l.p.id, cantidad: l.cantidad })),
        } });
        closeModal(); toast(`Nota de pedido #${r.id} enviada`);
        history.replaceState(null, '', '#/pedidos');
        onDone(); actualizarPill();
      } catch (err) { toast(err.message, true); }
    };
    pintar();
  }

  function atenderPedido(p, onDone) {
    const m = modal(`<h2>Atender nota de pedido #${p.id}</h2>
      <p class="muted">Se registrará una transferencia de <b>${esc(p.origen)}</b> a <b>${esc(p.destino)}</b>. Podés ajustar las cantidades para entregas parciales (0 = no se entrega).</p>
      <div class="tbl-wrap"><table><thead><tr><th>Producto</th><th class="num">Pedido</th><th class="num">Disponible</th><th class="num">A entregar</th></tr></thead><tbody>
      ${p.items.map((i) => `<tr><td>${esc(i.nombre)} <span class="code">${esc(i.codigo)}</span></td><td class="num">${fmtN(i.cantidad)}</td>
        <td class="num ${i.disponible_origen < i.cantidad ? 'stock-hint bad' : ''}">${fmtN(i.disponible_origen)}</td>
        <td class="num"><input type="number" min="0" step="1" data-item="${i.id}" value="${Math.min(i.cantidad, i.disponible_origen)}" style="width:100px;text-align:right"></td></tr>`).join('')}
      </tbody></table></div>
      <div class="f mt"><label>Observaciones de la entrega</label><textarea id="a-obs"></textarea></div>
      <div class="form-actions"><button class="btn sec" data-close>Volver</button><button class="btn ok" id="a-ok">Confirmar transferencia</button></div>`, { wide: true });
    $('#a-ok', m).onclick = async () => {
      const items = $$('[data-item]', m).map((inp) => ({ item_id: Number(inp.dataset.item), cantidad: parseInt(inp.value, 10) || 0 }));
      try {
        const r = await api(`/api/pedidos/${p.id}/atender`, { method: 'POST', body: { items, observacion: $('#a-obs', m).value } });
        closeModal(); toast(`Pedido #${p.id} completado · Transferencia #${r.movimiento_id}`);
        onDone(); actualizarPill();
      } catch (err) { toast(err.message, true); }
    };
  }

  function rechazarPedido(id, onDone) {
    const m = modal(`<h2>Rechazar nota de pedido #${id}</h2>
      <div class="f"><label>Motivo</label><textarea id="r-mot" placeholder="Ej.: sin stock en origen"></textarea></div>
      <div class="form-actions"><button class="btn sec" data-close>Volver</button><button class="btn danger" id="r-ok">Rechazar</button></div>`);
    $('#r-ok', m).onclick = async () => {
      try {
        await api(`/api/pedidos/${id}/rechazar`, { method: 'POST', body: { motivo: $('#r-mot', m).value } });
        closeModal(); toast('Pedido rechazado'); onDone(); actualizarPill();
      } catch (err) { toast(err.message, true); }
    };
  }

  // ---------- Productos (ADMIN) ----------
  let SUCS_CACHE = null;
  const sucursalesLista = async () => (SUCS_CACHE = SUCS_CACHE || (await api('/api/sucursales').catch(() => [])).filter((s) => s.activo));
  const chipsSuc = (p, sucs) => (p.sucursales || []).map((id) => { const s = sucs.find((x) => x.id === id); return s ? `<span class="badge suc-chip ${/BAR/i.test(s.nombre) ? 'bar' : 'gal'}">${esc(s.nombre.replace(/^VINILO\s*/i, ''))}</span>` : ''; }).join(' ');
  VIEWS.productos = async (main) => {
    const [productos, fe, sucs] = await Promise.all([api('/api/productos?todos=1'), api('/api/fudo/estado').catch(() => null), sucursalesLista()]);
    const u = fe && fe.ultimo_productos, ub = fe && fe.ultimo_productos_bar, ui = fe && fe.ultimo_ingredientes, uib = fe && fe.ultimo_ingredientes_bar;
    const sucsVis = S.user.sucursales ? sucs.filter((x) => S.user.sucursales.includes(x.id)) : sucs;
    const lineaSync = (x) => (x ? `Última: ${fmtFecha(x.fin || x.inicio)} · ${x.ok === false ? `<b class="bad">Error: ${esc(x.detalle || '')}</b>` : x.ok ? `${x.leidos} leídos, ${x.creados} nuevos, ${x.actualizados} actualizados, ${x.desactivados} desactivados` : 'en curso…'}` : 'Todavía no se sincronizó.');
    const fudoHtml = !fe ? '' : !fe.configurado
      ? `<div class="card" style="background:#faf8f5">🔌 <b>Fudo:</b> sincronización no configurada. Cargá <span class="code">FUDO_API_KEY</span> y <span class="code">FUDO_API_SECRET</span> en Render para traer los productos automáticamente.</div>`
      : `<div class="card" style="background:#faf8f5;display:flex;gap:14px;align-items:center;flex-wrap:wrap">
          <div style="flex:1;min-width:260px">🔄 <b>Sincronizado con Fudo</b>${fe.minutos ? ` cada ${fe.minutos} min` : ''} · <b>GALPON</b>: ${fe.vinculados_productos} productos${fe.bar_configurado ? ` · <b>BAR</b>: ${fe.vinculados_productos_bar} productos` : ''}<br>
          ${fe.bar_configurado ? `<span class="stock-hint"><b>BAR</b> · ${lineaSync(ub)}${ub && ub.ok && ub.detalle ? ' · ' + esc(ub.detalle.split('\n')[0]) : ''}</span><br><span class="stock-hint"><b>GALPON</b> · </span>` : ''}
          <span class="stock-hint">${u ? `Última: ${fmtFecha(u.fin || u.inicio)} · ${u.ok === false ? `<b class="bad">Error: ${esc(u.detalle || '')}</b>` : u.ok ? `${u.leidos} leídos, ${u.creados} nuevos, ${u.actualizados} actualizados, ${u.desactivados} desactivados` : 'en curso…'}` : 'Todavía no se sincronizó.'}
          ${u && u.ok && u.detalle ? `<br>⚠ ${esc(u.detalle).replace(/\n/g, '<br>⚠ ')}` : ''}</span><br>
          <span class="stock-hint">🥫 <b>Ingredientes</b> · GALPON: ${fe.vinculados_ingredientes || 0}${fe.bar_configurado ? ` · BAR: ${fe.vinculados_ingredientes_bar || 0}` : ''} · ${lineaSync(ui)}${fe.bar_configurado && uib ? ` · BAR: ${uib.ok === false ? `<b class="bad">Error: ${esc(uib.detalle || '')}</b>` : uib.ok ? `${uib.leidos} leídos` : 'en curso…'}` : ''}</span><br>
          <span class="stock-hint">De los productos de Fudo se toman nombre, categoría y estado; de los ingredientes, además, la unidad y el costo. El stock y las alertas se manejan solo en esta app.</span></div>
          <button class="btn sec" id="pr-sync">Sincronizar con Fudo</button></div>`;
    main.innerHTML = `
      <h1>Productos e ingredientes</h1><p class="sub">Maestro de productos e ingredientes, categorías y alertas (vencimiento próximo, producto de cuidado, cadena de frío).</p>
      ${fudoHtml}
      <div class="pr-tabs" role="tablist"><button data-tipo="PRODUCTO" role="tab">🍕 Productos <span id="pr-nt-P"></span></button><button data-tipo="INGREDIENTE" role="tab">🥫 Ingredientes <span id="pr-nt-I"></span></button>
        <span class="spacer"></span>${puede('productos') ? '<button class="btn sec sm" id="pr-cats">🗂 Categorías y subcategorías</button>' : ''}${puede('costos') ? '<a class="btn sec sm" href="#/costos" style="text-decoration:none">💲 Costos</a>' : ''}</div>
      <div class="toolbar">
        <div class="grow"><label>Buscar</label><input id="pr-q" placeholder="Código, nombre o categoría…"></div>
        ${sucs.length ? `<div class="f"><label>Sucursal *</label><select id="pr-suc"><option value="">Elegí sucursal…</option>${sucsVis.map((s) => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('')}<option value="ninguna">Sin sucursal (compartidos)</option><option value="todas">${S.user.sucursales ? 'Todas mis sucursales' : 'Todas las sucursales'}</option></select></div>` : ''}
        <div class="f"><label>Categoría *</label><select id="pr-cat"></select></div>
        <select id="pr-tipo" hidden><option value="PRODUCTO">Productos</option><option value="INGREDIENTE">Ingredientes</option></select>
        <div class="f"><label>Gestión de stock</label><select id="pr-gs"><option value="">Todos</option><option value="si">Con gestión de stock</option><option value="no">Solo maestro (sin gestión)</option><option value="prod">Con gestión de producción</option></select></div>
        <div class="f"><label>Alerta</label><select id="pr-al"><option value="">Todas</option><option value="any">Con alguna alerta</option><option value="venc">Vencimiento próximo</option><option value="cuid">De cuidado</option><option value="frio">Cadena de frío</option></select></div>
        <label class="check" style="margin-bottom:10px"><input type="checkbox" id="pr-inac"> Ver inactivos</label>
        <div class="spacer"></div>
        ${S.user.rol === 'ADMIN' && sucs.length > 1 ? '<button class="btn sec" id="pr-fus" title="Unir un producto del Fudo del GALPON con su equivalente del Fudo del BAR">🔗 Fusionar productos</button>' : ''}<button class="btn sec" id="pr-tpl">Plantilla CSV</button><button class="btn sec" id="pr-imp">Importar maestro</button><button class="btn" id="pr-new">+ Nuevo</button>
      </div><div id="pr-tbl"></div>`;
    // Sucursal → Categoría: no se lista nada hasta elegir ambas; las categorías dependen de la sucursal.
    const FKEY = 'vinilo_pr_filtro';
    const enSuc = (p, sf) => !sucs.length || sf === 'todas' || (sf === 'ninguna' ? !(p.sucursales || []).length : (p.sucursales || []).includes(Number(sf)));
    const SIN_CAT = '__sin__';
    const topCat = (c) => (c ? c.split(' / ')[0] : SIN_CAT);
    const subCat = (c) => (c && c.includes(' / ') ? c.slice(c.indexOf(' / ') + 3) : null);
    const tipoDe = (p) => p.tipo || 'PRODUCTO';
    let subSel = '';
    const pintarTabs = () => {
      const t = $('#pr-tipo').value, sf = $('#pr-suc') ? $('#pr-suc').value : 'todas', inac = $('#pr-inac').checked;
      $$('.pr-tabs [data-tipo]').forEach((b) => b.classList.toggle('on', b.dataset.tipo === t));
      const cu = (x) => productos.filter((p) => (inac || p.activo) && tipoDe(p) === x && (!sf || enSuc(p, sf))).length;
      $('#pr-nt-P').textContent = cu('PRODUCTO'); $('#pr-nt-I').textContent = cu('INGREDIENTE');
      $('#pr-new').textContent = t === 'INGREDIENTE' ? '+ Nuevo ingrediente' : '+ Nuevo producto';
    };
    const armarCategorias = (keep) => {
      const sel = $('#pr-cat');
      const sf = $('#pr-suc') ? $('#pr-suc').value : 'todas';
      if (!sf) { sel.innerHTML = '<option value="">Primero elegí la sucursal</option>'; sel.disabled = true; return; }
      const inac = $('#pr-inac').checked;
      const cuenta = new Map();
      productos.filter((p) => (inac || p.activo) && enSuc(p, sf) && tipoDe(p) === $('#pr-tipo').value).forEach((p) => { const c = topCat(p.categoria); cuenta.set(c, (cuenta.get(c) || 0) + 1); });
      const cats = [...cuenta.keys()].sort((a, b) => (a === SIN_CAT) - (b === SIN_CAT) || a.localeCompare(b, 'es'));
      const total = [...cuenta.values()].reduce((a, b) => a + b, 0);
      sel.disabled = false;
      sel.innerHTML = `<option value="">Elegí categoría… (${cats.length})</option><option value="*">Todas las categorías (${total})</option>`
        + cats.map((c) => `<option value="${esc(c)}">${c === SIN_CAT ? 'Sin categoría' : esc(c)} (${cuenta.get(c)})</option>`).join('');
      if (keep && (keep === '*' || cuenta.has(keep))) sel.value = keep;
    };
    try { const f = JSON.parse(localStorage.getItem(FKEY) || 'null'); $('#pr-tipo').value = /[?&]tipo=INGREDIENTE/.test(location.hash) || (f && f.tipo === 'INGREDIENTE' && !/[?&]tipo=/.test(location.hash)) ? 'INGREDIENTE' : 'PRODUCTO'; if (f && $('#pr-suc') && [...$('#pr-suc').options].some((o) => o.value === f.suc)) $('#pr-suc').value = f.suc; if (!(f && f.suc) && sucsVis.length === 1 && $('#pr-suc')) $('#pr-suc').value = String(sucsVis[0].id); armarCategorias(/[?&]cat=/.test(location.hash) ? decodeURIComponent(location.hash.split("cat=")[1].split("&")[0]) : ""); } catch (_) { armarCategorias(); }
    const guardarFiltro = () => { try { localStorage.setItem(FKEY, JSON.stringify({ suc: $('#pr-suc') ? $('#pr-suc').value : '', cat: $('#pr-cat').value, tipo: $('#pr-tipo').value })); } catch (_) { /* sin storage */ } };
    const pintar = () => {
      guardarFiltro(); pintarTabs();
      const sfSel = $('#pr-suc') ? $('#pr-suc').value : 'todas';
      const q = $('#pr-q').value.trim().toLowerCase();
      const al = $('#pr-al').value;
      const inac = $('#pr-inac').checked;
      const gs0 = $('#pr-gs').value, tipo0 = $('#pr-tipo').value;
      // Tarjetas: primero la sucursal, después la categoría (con lo que se busque, se lista directo)
      if (!sfSel) {
        const opts = [...$('#pr-suc').options].filter((o) => o.value);
        $('#pr-tbl').innerHTML = `<h2 class="pr-tit">Elegí la sucursal</h2><div class="pr-cards">${opts.map((o) => {
          const n = productos.filter((p) => (inac || p.activo) && enSuc(p, o.value) && tipoDe(p) === tipo0).length;
          const lg = o.value === 'ninguna' || o.value === 'todas' ? `<span class="pr-ini">${o.value === 'todas' ? '∑' : '◎'}</span>` : `<img class="pr-logo" src="${/galp/i.test(o.textContent) ? '/logo.png' : '/gato.png'}" alt="">`;
          return `<button class="pr-card" data-suc="${esc(o.value)}">${lg}<span><b>${esc(o.textContent)}</b><small>${fmtN(n)} ${tipo0 === 'INGREDIENTE' ? 'ingredientes' : 'productos'}</small></span></button>`; }).join('')}</div>`;
        $$('[data-suc]').forEach((b) => (b.onclick = () => { $('#pr-suc').value = b.dataset.suc; armarCategorias(''); pintar(); }));
        return;
      }
      if (!$('#pr-cat').value && !q) {
        const base = productos.filter((p) => (inac || p.activo) && enSuc(p, sfSel) && (!tipo0 || (p.tipo || 'PRODUCTO') === tipo0)
          && (!gs0 || (gs0 === 'prod' ? p.gestion_produccion : gs0 === 'si' ? p.gestion_stock : !p.gestion_stock))
          && (!al || (al === 'any' && tieneAlerta(p)) || (al === 'venc' && p.alerta_vencimiento) || (al === 'cuid' && p.alerta_cuidado) || (al === 'frio' && p.alerta_frio)));
        const grupos = new Map();
        base.forEach((p) => { const c = topCat(p.categoria); if (!grupos.has(c)) grupos.set(c, []); grupos.get(c).push(p); });
        const cats = [...grupos.keys()].sort((a, b) => (a === SIN_CAT) - (b === SIN_CAT) || a.localeCompare(b, 'es'));
        const nomSuc = ($('#pr-suc').selectedOptions[0] || {}).textContent || '';
        const tarjeta = (c, lista) => {
          const nom = c === '*' ? 'Todas las categorías' : c === SIN_CAT ? 'Sin categoría' : c;
          const gst = lista.filter((p) => p.gestion_stock).length, ale = lista.filter(tieneAlerta).length;
          const subs = [...new Set(lista.map((p) => subCat(p.categoria)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
          const muestra = subs.length ? subs.slice(0, 4).map(esc).join(' · ') + (subs.length > 4 ? '…' : '') : lista.slice(0, 3).map((p) => esc(p.nombre)).join(' · ') + (lista.length > 3 ? '…' : '');
          const pal = tipo0 === 'INGREDIENTE' ? ['ingrediente', 'ingredientes'] : ['producto', 'productos'];
          return `<button class="pr-card pr-cat ${c === '*' ? 'todas' : ''}" data-cat="${esc(c)}"><span class="pr-ini">${c === '*' ? '∑' : esc((nom.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ0-9]/) || ['?'])[0].toUpperCase())}</span>
            <span class="pr-cuerpo"><b>${esc(nom)}</b><small>${fmtN(lista.length)} ${pal[lista.length === 1 ? 0 : 1]}${c !== '*' && subs.length ? ` · ${subs.length} ${subs.length === 1 ? 'subcategoría' : 'subcategorías'}` : ''}</small>
            ${c !== '*' && muestra ? `<em>${muestra}</em>` : ''}
            <span class="pr-chips">${gst ? `<i>📦 ${fmtN(gst)} con stock</i>` : ''}${ale ? `<i class="al">⚠ ${fmtN(ale)}</i>` : ''}</span></span></button>`;
        };
        $('#pr-tbl').innerHTML = `<div class="pr-cab"><h2 class="pr-tit">${esc(nomSuc)} · ${fmtN(cats.length)} categorías</h2><button class="btn ghost sm" id="pr-otra-suc">Cambiar sucursal</button></div>
          ${cats.length ? `<div class="pr-cards">${tarjeta('*', base)}${cats.map((c) => tarjeta(c, grupos.get(c))).join('')}</div>` : '<div class="card empty">No hay productos con esos filtros.</div>'}`;
        $$('[data-cat]').forEach((b) => (b.onclick = () => { $('#pr-cat').value = b.dataset.cat; subSel = ''; pintar(); window.scrollTo({ top: $('#pr-tbl').offsetTop - 80, behavior: 'smooth' }); }));
        $('#pr-otra-suc').onclick = () => { $('#pr-suc').value = ''; armarCategorias(''); pintar(); };
        return;
      }
      const cat = $('#pr-cat').value || '*';
      const gs = $('#pr-gs').value, tipo = $('#pr-tipo').value;
      const enCat = productos.filter((p) => (inac || p.activo) && enSuc(p, sfSel) && (q && !$('#pr-cat').value ? true : tipoDe(p) === tipo)
        && (cat === '*' || topCat(p.categoria) === cat));
      const subsCat = cat !== '*' && cat !== SIN_CAT ? [...new Set(enCat.map((p) => subCat(p.categoria) || SIN_CAT))].sort((a, b) => (a === SIN_CAT) - (b === SIN_CAT) || a.localeCompare(b, 'es')) : [];
      if (subSel && !subsCat.includes(subSel)) subSel = '';
      const rows = enCat.filter((p) => (!subSel || (subCat(p.categoria) || SIN_CAT) === subSel) && (!gs || (gs === 'prod' ? p.gestion_produccion : gs === 'si' ? p.gestion_stock : !p.gestion_stock))
        && (!q || `${p.codigo} ${p.nombre} ${p.categoria || ''} ${p.descripcion || ''}`.toLowerCase().includes(q))
        && (!al || (al === 'any' && tieneAlerta(p)) || (al === 'venc' && p.alerta_vencimiento) || (al === 'cuid' && p.alerta_cuidado) || (al === 'frio' && p.alerta_frio)));
      const nomCat = cat === '*' ? (q && !$('#pr-cat').value ? `Resultados de “${esc($('#pr-q').value.trim())}”` : 'Todas las categorías') : cat === SIN_CAT ? 'Sin categoría' : esc(cat);
      const chipsSub = subsCat.length > 1 || (subsCat.length === 1 && subsCat[0] !== SIN_CAT) ? `<div class="pr-subs"><button data-sub="" class="${subSel ? '' : 'on'}">Todas <i>${enCat.length}</i></button>${subsCat.map((x) => `<button data-sub="${esc(x)}" class="${subSel === x ? 'on' : ''}">${x === SIN_CAT ? 'Sin subcategoría' : esc(x)} <i>${enCat.filter((p) => (subCat(p.categoria) || SIN_CAT) === x).length}</i></button>`).join('')}</div>` : '';
      const volverCat = `<div class="pr-cab"><button class="btn ghost sm" id="pr-volver">← Categorías</button><h2 class="pr-tit">${nomCat}</h2></div>${chipsSub}`;
      $('#pr-tbl').innerHTML = volverCat + (rows.length ? `<div class="tbl-wrap"><table><thead><tr><th>Código</th><th>Nombre</th><th>Categoría</th><th>Unidad</th><th>Stock</th><th>Alertas</th><th>Nota</th><th></th></tr></thead><tbody>
        ${rows.map((p) => `<tr class="${p.activo ? '' : 'inactive'}"><td class="code">${esc(p.codigo)}</td><td>${esc(p.nombre)}${p.tipo === 'INGREDIENTE' ? ' <span class="badge b-ing" title="Ingrediente (insumo) de Fudo">🥫 Ingrediente</span>' : ''}${p.fudo_id || p.fudo_bar_id || p.fudo_ing_id || p.fudo_bar_ing_id ? ' <span class="badge b-rol" title="Sincronizado desde Fudo">Fudo</span>' : ''}${p.descripcion_pendiente ? ' <span class="badge b-ing" title="La descripción no se pudo publicar en Fudo todavía">⚠ Descripción sin publicar</span>' : ''}${p.descripcion ? `<div class="stock-hint" style="max-width:420px">${esc(p.descripcion.length > 110 ? p.descripcion.slice(0, 110) + '…' : p.descripcion)}</div>` : ''}${p.costo != null ? ` <span class="muted" title="Costo en Fudo">· costo $ ${Number(p.costo).toLocaleString('es-AR', { maximumFractionDigits: 2 })}</span>` : ''}${p.activo ? '' : ' (inactivo)'} ${chipsSuc(p, sucs)}</td><td>${esc(p.categoria || '')}</td><td>${esc(p.unidad)}</td>
          <td>${p.gestion_produccion ? `<button class="gs-tog prod" data-receta="${p.id}" title="Producto que se produce: tocá para ver o editar la receta">🍳 Receta</button> ` : ''}<button class="gs-tog ${p.gestion_stock ? 'on' : ''}" data-gs="${p.id}" title="${p.gestion_stock ? 'Se opera en la app (recepción, consumo, transferencias…). Tocá para pasarlo a solo maestro.' : 'Solo maestro: no se opera. Tocá para activar la gestión de stock.'}">${p.gestion_stock ? '✓ Gestiona' : 'Solo maestro'}</button></td>
          <td>${badgesAlerta(p)}</td><td class="muted">${esc(p.nota_alerta || '')}</td><td class="num"><button class="btn ghost sm" data-ed="${p.id}">Editar</button></td></tr>`).join('')}
        </tbody></table></div><div class="row" style="justify-content:space-between;align-items:center;margin-top:10px"><p class="muted" style="margin:0">${rows.length} de ${productos.length} productos · ${productos.filter((p) => p.gestion_stock).length} con gestión de stock</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec sm" id="pr-gs-on">Activar gestión a los ${rows.length} filtrados</button><button class="btn sec sm" id="pr-gs-off">Pasar los ${rows.length} filtrados a solo maestro</button></div></div>` : `<div class="card empty">${productos.length ? 'Sin resultados.' : 'Todavía no hay productos. Cargalos uno a uno o importá el maestro en CSV.'}</div>`);
      $('#pr-volver').onclick = () => { $('#pr-cat').value = ''; $('#pr-q').value = ''; subSel = ''; pintar(); };
      $$('[data-sub]').forEach((b) => (b.onclick = () => { subSel = b.dataset.sub; pintar(); }));
      const cambiarGestion = async (ids, valor, desc) => {
        if (!ids.length) return;
        if (ids.length > 1 && !confirm(`${valor ? 'Activar la gestión de stock' : 'Pasar a solo maestro'} ${desc}?${valor ? '' : '\n\nDejarán de aparecer en stock, recepción, consumos, transferencias y pedidos. El stock que tengan queda guardado y vuelve a verse si reactivás la gestión.'}`)) return;
        try {
          const r = await api('/api/productos/gestion-stock', { method: 'POST', body: { ids, valor } });
          productos.forEach((p) => { if (ids.includes(p.id)) p.gestion_stock = valor; });
          toast(`${r.cambiados} ${r.cambiados === 1 ? 'producto actualizado' : 'productos actualizados'}`); pintar();
        } catch (err) { toast(err.message, true); }
      };
      $$('[data-receta]').forEach((b) => b.addEventListener('click', () => editarReceta(productos.find((x) => x.id == b.dataset.receta), productos)));
      $$('[data-gs]').forEach((b) => b.addEventListener('click', () => { const p = productos.find((x) => x.id == b.dataset.gs); cambiarGestion([p.id], !p.gestion_stock, ''); }));
      if ($('#pr-gs-on')) $('#pr-gs-on').onclick = () => cambiarGestion(rows.filter((p) => !p.gestion_stock).map((p) => p.id), true, `a ${rows.filter((p) => !p.gestion_stock).length} productos filtrados`);
      if ($('#pr-gs-off')) $('#pr-gs-off').onclick = () => cambiarGestion(rows.filter((p) => p.gestion_stock).map((p) => p.id), false, `${rows.filter((p) => p.gestion_stock).length} productos filtrados`);
      $$('[data-ed]').forEach((b) => b.addEventListener('click', () => editarProducto(productos.find((p) => p.id == b.dataset.ed))));
    };
    ['#pr-q', '#pr-al', '#pr-cat', '#pr-gs', '#pr-tipo'].forEach((s) => $(s) && $(s).addEventListener('input', pintar));
    ['#pr-suc', '#pr-inac'].forEach((s) => $(s) && $(s).addEventListener('input', () => { armarCategorias($('#pr-cat').value); pintar(); }));
    $$('.pr-tabs [data-tipo]').forEach((b) => (b.onclick = () => { $('#pr-tipo').value = b.dataset.tipo; subSel = ''; armarCategorias(''); pintar(); }));
    if ($('#pr-cats')) $('#pr-cats').onclick = () => gestorCategorias($('#pr-tipo').value, () => router());
    $('#pr-new').onclick = () => editarProducto(null, { tipo: $('#pr-tipo').value, categoria: $('#pr-cat').value && $('#pr-cat').value !== '*' && $('#pr-cat').value !== SIN_CAT ? $('#pr-cat').value + (subSel && subSel !== SIN_CAT ? ' / ' + subSel : '') : '' });
    if ($('#pr-sync')) $('#pr-sync').onclick = async () => {
      const b = $('#pr-sync'); b.disabled = true; b.textContent = 'Sincronizando…';
      try {
        const r = await api('/api/fudo/sincronizar?entidad=productos', { method: 'POST' });
        const ing = (x, n) => (x ? (x.error ? ` · Ingredientes ${n}: error ${x.error}` : ` · Ingredientes ${n}: ${x.creados} nuevos, ${x.actualizados} actualizados${x.vinculados ? `, ${x.vinculados} vinculados` : ''}`) : '');
        toast(`Fudo GALPON: ${r.creados} nuevos, ${r.actualizados} actualizados${r.bar ? (r.bar.error ? ` · BAR: error ${r.bar.error}` : ` · BAR: ${r.bar.vinculados} vinculados, ${r.bar.creados} nuevos`) : ''}${ing(r.ingredientes, 'GALPON')}${ing(r.ingredientes_bar, 'BAR')}`);
        router();
      } catch (err) { toast(err.message, true); b.disabled = false; b.textContent = 'Sincronizar con Fudo'; }
    };
    $('#pr-imp').onclick = importarMaestro;
    if ($('#pr-fus')) $('#pr-fus').onclick = () => fusionarProductos(productos);
    $('#pr-tpl').onclick = () => descargarCSV('plantilla_productos.csv', [
      ['codigo', 'nombre', 'categoria', 'unidad', 'vencimiento_proximo', 'fecha_vencimiento', 'cuidado', 'cadena_frio', 'nota_alerta', 'activo', 'gestion_stock'],
      ['BEB001', 'Cerveza rubia lata 473ml', 'Bebidas', 'UN', '', '', '', 'SI', 'Mantener refrigerada', 'SI', 'SI'],
      ['ALI010', 'Queso cheddar feteado 1kg', 'Alimentos', 'UN', 'SI', '2026-12-15', '', 'SI', '', 'SI', 'SI'],
      ['TRA001', 'Negroni (trago de carta)', 'Tragos', 'UN', '', '', '', '', '', 'SI', 'NO'],
    ]);
    pintar();
  };

  // Fusión GALPON + BAR: queda un producto con los dos IDs de Fudo; cada consumo se identifica por el ID de su sucursal
  async function fusionarProductos(productos) {
    const m = modal(`<h2>🔗 Fusionar productos GALPON + BAR</h2>
      <p class="muted" style="margin-top:-4px">Une un producto del Fudo del <b>GALPON</b> con su equivalente del Fudo del <b>BAR</b>. Queda <b>un solo producto</b> con los dos IDs de Fudo:
      los consumos de cada sucursal se siguen reconociendo por su propio ID. El stock por almacén, mínimos, movimientos, conteos y recetas pasan al producto que queda.
      Los que tienen exactamente el mismo nombre ya se unieron solos al sincronizar.</p>
      <h3 style="margin:14px 0 6px">Sugeridos por nombre parecido</h3><div id="fu-sug"><div class="card empty">Buscando parecidos…</div></div>
      <h3 style="margin:18px 0 6px">Elegir a mano</h3>
      <div class="row"><div class="f w"><label>Producto del GALPON (queda este)</label><select id="fu-g"><option value="">—</option>${productos.filter((p) => p.fudo_id && !p.fudo_bar_id).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p) => `<option value="${p.id}">${esc(p.nombre)} · Fudo ${esc(p.fudo_id)}</option>`).join('')}</select></div>
        <div class="f w"><label>Producto del BAR (se une al anterior)</label><select id="fu-b"><option value="">—</option>${productos.filter((p) => p.fudo_bar_id && !p.fudo_id).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p) => `<option value="${p.id}">${esc(p.nombre)} · Fudo BAR ${esc(p.fudo_bar_id)}</option>`).join('')}</select></div>
        <button class="btn" id="fu-man" style="align-self:flex-end">Fusionar</button></div>
      <div class="form-actions"><button class="btn sec" data-close>Cerrar</button></div>`, { wide: true });
    let hubo = false;
    m.addEventListener('click', (e) => { if (hubo && e.target.closest('[data-close]')) router(); });
    const fusionar = async (g, b, nomG, nomB) => {
      if (!confirm(`¿Fusionar "${nomB}" (BAR) dentro de "${nomG}" (GALPON)?\n\nQueda un solo producto con los dos IDs de Fudo y se suma su stock por almacén. No se puede deshacer.`)) return false;
      try {
        const r = await api('/api/productos/fusionar', { method: 'POST', body: { principal_id: g, otro_id: b } });
        hubo = true; toast(`Fusionado: ${r.nombre} · Fudo GALPON ${r.fudo_id} · BAR ${r.fudo_bar_id}`); return true;
      } catch (err) { toast(err.message, true); return false; }
    };
    $('#fu-man', m).onclick = async () => {
      const g = $('#fu-g', m), b = $('#fu-b', m);
      if (!g.value || !b.value) return toast('Elegí un producto del GALPON y uno del BAR', true);
      if (await fusionar(Number(g.value), Number(b.value), g.selectedOptions[0].textContent, b.selectedOptions[0].textContent)) {
        $$(`option[value="${g.value}"]`, m).forEach((o) => o.remove()); $$(`option[value="${b.value}"]`, m).forEach((o) => o.remove()); cargarSug();
      }
    };
    const cargarSug = async () => {
      let pares = [];
      try { pares = await api('/api/productos/fusion/sugerencias'); } catch (err) { $('#fu-sug', m).innerHTML = `<p class="bad">${esc(err.message)}</p>`; return; }
      $('#fu-sug', m).innerHTML = !pares.length ? '<div class="card empty">No hay productos con nombre parecido para fusionar.</div>'
        : `<div class="tbl-wrap"><table><thead><tr><th>GALPON (queda)</th><th>BAR</th><th class="num">Parecido</th><th></th></tr></thead><tbody>
          ${pares.map((x, i) => `<tr><td><b>${esc(x.galpon.nombre)}</b><div class="muted">${esc(x.galpon.categoria || '')} · Fudo ${esc(x.galpon.fudo_id)}</div></td>
            <td>${esc(x.bar.nombre)}<div class="muted">${esc(x.bar.categoria || '')} · Fudo BAR ${esc(x.bar.fudo_bar_id)}</div></td>
            <td class="num">${x.similitud}%</td><td class="num"><button class="btn sm" data-fu="${i}">Fusionar</button></td></tr>`).join('')}</tbody></table></div>`;
      $$('[data-fu]', m).forEach((btn) => (btn.onclick = async () => { const x = pares[btn.dataset.fu];
        if (await fusionar(x.galpon.id, x.bar.id, x.galpon.nombre, x.bar.nombre)) { $$(`#fu-g option[value="${x.galpon.id}"], #fu-b option[value="${x.bar.id}"]`, m).forEach((o) => o.remove()); cargarSug(); } }));
    };
    cargarSug();
  }

  // ---------- Costos: ingredientes, fichas de costo y costo % contra el precio de venta ----------
  const pesosC = (v) => (v == null ? '—' : '$ ' + Number(v).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }));
  const pctCo = (v) => (v == null ? '—' : `${Number(v).toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`);
  const semaforo = (pct, obj) => (pct == null ? '' : pct <= obj ? 'ok' : pct <= obj * 1.15 ? 'med' : 'mal');
  const ORIGEN_LBL = { FICHA: 'Ficha', RECETA: 'Receta', FIJO: 'Fijo', CANILLA: 'Barril', INGREDIENTE: '' };

  // ---------- Tablero semanal de ventas: los dos locales por día y tipo de cobro ----------
  // Colores por tipo de cobro: orden fijo (el color sigue al tipo aunque falten otros)
  const VS_COL = { EFECTIVO: '#257de0', DEBITO: '#f47230', CREDITO: '#00b894', QR: '#f2a600', TRANSFERENCIA: '#ee7fac', APPS: '#008a17', CUENTA_CORRIENTE: '#6a4ce2', OTRO: '#ec4647' };
  const VS_DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const VS_MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const vsDia = (f) => `${Number(f.slice(8))} ${VS_MES[Number(f.slice(5, 7)) - 1]}`;
  const vsSumar = (f, n) => new Date(Date.parse(f + 'T12:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
  // ---------- Logística: tablero Kanban (notas de pedido, compras y tareas) ----------
  const KB_COLS = [['PENDIENTE', 'Pendiente', '#8a8f98'], ['PREPARANDO', 'En preparación', '#f2a600'], ['EN_CAMINO', 'En camino', '#257de0'], ['HECHO', 'Listo', '#1f9d55']];
  const KB_COL_NOM = Object.fromEntries(KB_COLS.map(([k, n]) => [k, n]));
  VIEWS.kanban = async (main) => {
    const verPed = puede('verPedidos'), verOc = puede('compras') || puede('verCompras');
    const F = (() => { try { return JSON.parse(localStorage.getItem('vinilo_kb') || '{}'); } catch (_) { return {}; } })();
    F.tipo = F.tipo || 'TODO'; F.alm = F.alm || ''; F.q = '';
    const guardarF = () => { try { localStorage.setItem('vinilo_kb', JSON.stringify({ tipo: F.tipo, alm: F.alm, mias: F.mias })); } catch (_) { /* nada */ } };
    const otros = (areasVisibles().find((x) => x.id === 'logistica') || { items: [] }).items.filter((n) => n.id !== 'kanban');
    main.innerHTML = `<div class="kb-cab"><div><h1>Logística</h1><p class="sub">Arrastrá las tarjetas entre columnas (en el celular, con <b>Pasar a…</b>). Notas de pedido, compras a proveedores y tareas, todo junto.</p></div>
        <div class="kb-nuevo">${puede('crearPedido') ? '<a class="btn sec sm" href="#/pedidos">+ Nota de pedido</a>' : ''}${puede('compras') ? '<a class="btn sec sm" href="#/compras">+ Compra</a>' : ''}<button class="btn sm" id="kb-nt">+ Tarea</button></div></div>
      ${otros.length ? `<div class="kb-mods">${otros.map((n) => `<a href="#/${n.id}" class="kb-mod">${icono(n.id)}<span>${esc(n.lbl)}</span>${pillHtml(n)}</a>`).join('')}</div>` : ''}
      <div class="kb-filtros">
        <div class="vs-loc kb-tipos">${[['TODO', 'Todo'], verPed && ['PED', '📦 Notas de pedido'], verOc && ['OC', '🚚 Compras'], ['TAR', '📝 Tareas']].filter(Boolean).map(([k, l]) => `<button class="chip ${F.tipo === k ? 'on' : ''}" data-tipo="${k}">${l}</button>`).join('')}</div>
        <select id="kb-alm" aria-label="Almacén"><option value="">Todos los almacenes</option></select>
        <label class="check kb-mias"><input type="checkbox" id="kb-mias" ${F.mias ? 'checked' : ''}> Solo lo mío</label>
        <input id="kb-q" placeholder="Buscar…" aria-label="Buscar">
      </div>
      <div class="kb-tablero" id="kb-tab"><div class="card"><p class="muted">Cargando…</p></div></div>`;
    let D = { pedidos: [], ocs: [], tareas: [] }, aux = null, arrastrando = null;
    const yo = Number(S.user.id);
    const hace = (t) => { const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 60 ? `hace ${Math.max(1, m)} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
    const hoy = new Date().toISOString().slice(0, 10);
    const reciente = (t) => t && Date.now() - new Date(t) < 7 * 864e5;
    const colPed = (p) => (p.estado === 'COMPLETADO' ? 'HECHO' : p.etapa || 'PENDIENTE');
    const colOc = (o) => (o.estado === 'BORRADOR' ? 'PENDIENTE' : ['CONFIRMADA', 'PARCIAL'].includes(o.estado) ? 'EN_CAMINO' : 'HECHO');

    async function cargarDatos() {
      const [pe, oc, ta] = await Promise.all([
        verPed ? api('/api/pedidos').catch(() => []) : [],
        verOc ? api('/api/oc').catch(() => []) : [],
        api('/api/kanban/tareas').catch(() => []),
      ]);
      D = { pedidos: pe.filter((p) => p.estado === 'PENDIENTE' || (p.estado === 'COMPLETADO' && reciente(p.atendido_en))),
        ocs: oc.filter((o) => ['BORRADOR', 'CONFIRMADA', 'PARCIAL'].includes(o.estado) || (['RECIBIDA', 'CERRADA'].includes(o.estado) && reciente(o.cerrado_en))), tareas: ta };
      if (!aux) { try { aux = await api('/api/kanban/datos'); } catch (_) { aux = { usuarios: [], almacenes: [] }; }
        $('#kb-alm').innerHTML = '<option value="">Todos los almacenes</option>' + aux.almacenes.map((a) => `<option value="${a.id}">${esc(a.nombre)}</option>`).join('');
        $('#kb-alm').value = F.alm || ''; }
    }
    function tarjetas() {
      const q = sinAcento(F.q || ''), alm = Number(F.alm) || null, T = [];
      const ok = (txt) => !q || sinAcento(txt).includes(q);
      if (F.tipo === 'TODO' || F.tipo === 'PED') D.pedidos.forEach((p) => {
        if (alm && p.origen_id !== alm && p.destino_id !== alm) return;
        if (F.mias && p.solicitante_id !== yo) return;
        if (!ok(`${p.id} ${p.origen} ${p.destino} ${p.solicitante} ${p.observacion || ''} ${p.items.map((i) => i.nombre).join(' ')}`)) return;
        T.push({ tipo: 'PED', id: p.id, col: colPed(p), fecha: p.creado_en, x: p });
      });
      if (F.tipo === 'TODO' || F.tipo === 'OC') D.ocs.forEach((o) => {
        if (alm && aux && aux.almacenes.find((a) => a.id === alm) && o.almacen !== aux.almacenes.find((a) => a.id === alm).nombre) return;
        if (F.mias) return;
        if (!ok(`${o.id} ${o.proveedor} ${o.almacen}`)) return;
        T.push({ tipo: 'OC', id: o.id, col: colOc(o), fecha: o.fecha_entrega || o.creado_en, x: o });
      });
      if (F.tipo === 'TODO' || F.tipo === 'TAR') D.tareas.forEach((t) => {
        if (alm && t.almacen_id !== alm) return;
        if (F.mias && t.responsable_id !== yo) return;
        if (!ok(`${t.titulo} ${t.detalle || ''} ${t.responsable || ''} ${t.almacen || ''}`)) return;
        T.push({ tipo: 'TAR', id: t.id, col: t.columna, fecha: t.vence || t.creado_en, x: t });
      });
      const peso = (c) => (c.tipo === 'TAR' && c.x.urgente ? 0 : 1);
      return T.sort((a, b) => peso(a) - peso(b) || String(a.fecha).localeCompare(String(b.fecha)));
    }
    function htmlTarjeta(c) {
      const x = c.x, k = `${c.tipo}-${c.id}`;
      let cab = '', cuerpo = '', pie = '';
      if (c.tipo === 'PED') {
        const its = x.items.slice(0, 3).map((i) => `${fmtN(i.cantidad)} ${esc(i.nombre)}`).join(' · ') + (x.items.length > 3 ? ` · +${x.items.length - 3}` : '');
        const falta = x.estado === 'PENDIENTE' && x.items.some((i) => i.disponible_origen < i.cantidad);
        cab = `<span class="kb-tag ped">📦 Nota de pedido #${x.id}</span>${falta ? '<span class="kb-tag mal" title="Falta stock en el origen">sin stock</span>' : ''}`;
        cuerpo = `<b>${esc(x.origen)} → ${esc(x.destino)}</b><span class="kb-its">${its}</span>`;
        pie = `<span>${esc(x.solicitante)} · ${hace(x.creado_en)}</span>${x.etapa_por && x.estado === 'PENDIENTE' && x.etapa ? `<span title="Movió">${esc(x.etapa_por)}</span>` : x.atendido_por ? `<span>✓ ${esc(x.atendido_por)}</span>` : ''}`;
      } else if (c.tipo === 'OC') {
        const tarde = x.fecha_entrega && x.fecha_entrega < hoy && ['CONFIRMADA', 'PARCIAL'].includes(x.estado);
        cab = `<span class="kb-tag oc">🚚 Compra #${x.id}</span><span class="kb-tag ${x.estado === 'PARCIAL' ? 'av' : ''}">${esc(OC_EST[x.estado] || x.estado)}</span>`;
        cuerpo = `<b>${esc(x.proveedor)}</b><span class="kb-its">Entregar en ${esc(x.almacen)} · ${x.items} producto${x.items === 1 ? '' : 's'}${x.estado === 'PARCIAL' ? ` · faltan ${fmtN(x.pendiente)} u.` : ''}</span>`;
        pie = `<span class="${tarde ? 'kb-tarde' : ''}">${x.fecha_entrega ? `${tarde ? '⚠️ ' : '📅 '}Entrega ${fmtDia(x.fecha_entrega)}` : 'Sin fecha de entrega'}</span>${x.archivos ? `<span>📎 ${x.archivos}</span>` : ''}`;
      } else {
        const tarde = x.vence && x.vence < hoy && x.columna !== 'HECHO';
        cab = `<span class="kb-tag tar">📝 Tarea</span>${x.urgente ? '<span class="kb-tag mal">Urgente</span>' : ''}`;
        cuerpo = `<b>${esc(x.titulo)}</b>${x.detalle ? `<span class="kb-its">${esc(x.detalle)}</span>` : ''}`;
        pie = `<span>${x.responsable ? `👤 ${esc(x.responsable)}` : '<span class="muted">Sin asignar</span>'}${x.almacen ? ` · ${esc(x.almacen)}` : ''}</span>${x.vence ? `<span class="${tarde ? 'kb-tarde' : ''}">${tarde ? '⚠️ ' : '📅 '}${fmtDia(x.vence)}</span>` : ''}`;
      }
      return `<div class="kb-card kb-${c.tipo.toLowerCase()} ${c.col === 'HECHO' ? 'listo' : ''}" draggable="true" data-k="${k}" tabindex="0">
        <div class="kb-card-cab">${cab}<button class="kb-mover" data-mover="${k}" title="Pasar a…" aria-label="Pasar a otra columna">⇄</button></div>
        <div class="kb-card-c">${cuerpo}</div><div class="kb-card-pie">${pie}</div></div>`;
    }
    function pintar() {
      const T = tarjetas();
      $('#kb-tab').innerHTML = KB_COLS.map(([col, nom, color]) => { const cs = T.filter((c) => c.col === col);
        return `<section class="kb-col" data-col="${col}" style="--kb-c:${color}"><header><b>${nom}${col === 'HECHO' ? ' <small>(últimos 7 días)</small>' : ''}</b><span class="kb-n">${cs.length}</span></header>
          <div class="kb-lista">${cs.map(htmlTarjeta).join('') || `<div class="kb-vacio">${col === 'PENDIENTE' ? 'Nada pendiente 🎉' : 'Soltá acá una tarjeta'}</div>`}</div>
          ${col === 'PENDIENTE' ? '<button class="kb-add" data-add="PENDIENTE">+ Tarea</button>' : ''}</section>`; }).join('');
      const porK = new Map(T.map((c) => [`${c.tipo}-${c.id}`, c]));
      $$('#kb-tab .kb-card').forEach((el) => {
        const c = porK.get(el.dataset.k);
        el.ondragstart = (e) => { arrastrando = c; el.classList.add('arr'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', el.dataset.k); } catch (_) { /* nada */ } };
        el.ondragend = () => { arrastrando = null; el.classList.remove('arr'); $$('.kb-col').forEach((x) => x.classList.remove('sobre', 'no')); };
        el.onclick = (e) => { if (e.target.closest('[data-mover]')) return; abrir(c); };
        el.onkeydown = (e) => { if (e.key === 'Enter') abrir(c); };
      });
      $$('#kb-tab [data-mover]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); menuMover(porK.get(b.dataset.mover)); }));
      $$('#kb-tab .kb-col').forEach((colEl) => {
        const col = colEl.dataset.col;
        colEl.ondragover = (e) => { if (!arrastrando) return; e.preventDefault(); const v = destinoValido(arrastrando, col); colEl.classList.toggle('sobre', v === true); colEl.classList.toggle('no', v !== true); };
        colEl.ondragleave = (e) => { if (!colEl.contains(e.relatedTarget)) colEl.classList.remove('sobre', 'no'); };
        colEl.ondrop = (e) => { e.preventDefault(); colEl.classList.remove('sobre', 'no'); const c = arrastrando; arrastrando = null; if (c) mover(c, col); };
      });
      $$('#kb-tab [data-add]').forEach((b) => (b.onclick = () => editarTarea(null, b.dataset.add)));
    }
    // true = se puede; texto = por qué no
    function destinoValido(c, col) {
      if (c.col === col) return 'Ya está en esa columna';
      if (c.tipo === 'TAR') return true;
      if (c.tipo === 'PED') {
        if (c.col === 'HECHO') return 'Esta nota de pedido ya se entregó';
        if (!puede('atenderPedido')) return 'No tenés permiso para atender notas de pedido';
        return true;
      }
      if (!puede('compras')) return 'No tenés permiso de compras';
      if (c.col === 'HECHO') return 'Esta compra ya se recibió';
      if (col === 'PREPARANDO') return 'Las compras pasan de Pendiente a En camino cuando se confirman';
      if (col === 'PENDIENTE') return 'Una compra confirmada no vuelve a borrador';
      if (col === 'EN_CAMINO' && c.x.estado !== 'BORRADOR') return 'Ya está en camino';
      return true;
    }
    async function mover(c, col) {
      const v = destinoValido(c, col); if (v !== true) { if (c.col !== col) toast(v, true); return; }
      try {
        if (c.tipo === 'TAR') {
          c.x.columna = col; c.col = col; pintar();
          await api(`/api/kanban/tareas/${c.id}`, { method: 'PUT', body: { columna: col } });
          if (col === 'HECHO') toast(`✅ ${c.x.titulo}`);
        } else if (c.tipo === 'PED') {
          if (col === 'HECHO') { atenderPedido(c.x, recargar); return; }
          c.x.etapa = col === 'PENDIENTE' ? null : col; c.x.etapa_por = S.user.nombre; pintar();
          await api(`/api/pedidos/${c.id}/etapa`, { method: 'POST', body: { etapa: c.x.etapa } });
          toast(`Nota de pedido #${c.id} → ${KB_COL_NOM[col]}`);
        } else {
          if (col === 'HECHO') { toast(`Registrá lo que llegó de la compra #${c.id}`); verOC(c.id, recargar); return; }
          const md = modal(`<h2>Confirmar compra #${c.id}</h2><p>Se confirma el pedido a <b>${esc(c.x.proveedor)}</b> y queda <b>en camino</b>${c.x.fecha_entrega ? ` (entrega ${fmtDia(c.x.fecha_entrega)})` : ''}. El proveedor lo va a ver en su portal.</p><div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="kb-conf">Confirmar</button></div>`);
          $('#kb-conf', md).onclick = async () => { try { await api(`/api/oc/${c.id}/confirmar`, { method: 'POST' }); closeModal(); toast(`Compra #${c.id} confirmada`); recargar(); } catch (err) { toast(err.message, true); } };
          return;
        }
      } catch (err) { toast(err.message, true); }
      recargar();
    }
    function menuMover(c) {
      const md = modal(`<h2>Pasar a…</h2><p class="muted">${c.tipo === 'PED' ? `Nota de pedido #${c.id}` : c.tipo === 'OC' ? `Compra #${c.id}` : esc(c.x.titulo)}</p>
        <div class="kb-menu">${KB_COLS.map(([col, nom, color]) => { const v = destinoValido(c, col);
          return `<button class="kb-menu-op" data-col="${col}" style="--kb-c:${color}" ${v === true ? '' : 'disabled'}><b>${nom}</b>${v === true ? (c.tipo === 'PED' && col === 'HECHO' ? '<small>Se registra la transferencia</small>' : c.tipo === 'OC' && col === 'HECHO' ? '<small>Registrar lo recibido</small>' : c.tipo === 'OC' && col === 'EN_CAMINO' ? '<small>Confirmar la compra</small>' : '') : `<small>${esc(v)}</small>`}</button>`; }).join('')}</div>
        <div class="form-actions"><button class="btn sec" data-close>Cerrar</button></div>`);
      $$('[data-col]', md).forEach((b) => (b.onclick = () => { closeModal(); mover(c, b.dataset.col); }));
    }
    function abrir(c) {
      if (c.tipo === 'OC') return verOC(c.id, recargar);
      if (c.tipo === 'TAR') return editarTarea(c.x);
      const p = c.x;
      const md = modal(`<h2>📦 Nota de pedido #${p.id}</h2><p><b>${esc(p.origen)} → ${esc(p.destino)}</b> · pidió ${esc(p.solicitante)} ${hace(p.creado_en)} · <span class="kb-tag">${KB_COL_NOM[colPed(p)]}</span></p>
        ${p.observacion ? `<p class="kb-obs">“${esc(p.observacion)}”</p>` : ''}
        <div class="tbl-wrap"><table><thead><tr><th>Producto</th><th class="num">Pedido</th><th class="num">${p.estado === 'COMPLETADO' ? 'Entregado' : 'Disponible en origen'}</th></tr></thead><tbody>
        ${p.items.map((i) => `<tr><td>${esc(i.nombre)}</td><td class="num">${fmtN(i.cantidad)} ${esc(i.unidad || '')}</td><td class="num ${p.estado !== 'COMPLETADO' && i.disponible_origen < i.cantidad ? 'stock-hint bad' : ''}">${fmtN(p.estado === 'COMPLETADO' ? i.cantidad_entregada : i.disponible_origen)}</td></tr>`).join('')}</tbody></table></div>
        <div class="form-actions">${p.estado === 'PENDIENTE' && puede('atenderPedido') ? '<button class="btn sec" id="kb-rech">Rechazar</button><span style="flex:1"></span><button class="btn sec" id="kb-mv">Pasar a…</button><button class="btn ok" id="kb-at">Entregar (transferencia)</button>' : '<button class="btn sec" data-close>Cerrar</button>'}</div>`, { wide: true });
      if ($('#kb-at', md)) {
        $('#kb-at', md).onclick = () => { closeModal(); atenderPedido(p, recargar); };
        $('#kb-mv', md).onclick = () => { closeModal(); menuMover(c); };
        $('#kb-rech', md).onclick = () => { closeModal(); rechazarPedido(p.id, recargar); };
      }
    }
    function editarTarea(t, columna) {
      const nueva = !t; t = t || { titulo: '', detalle: '', columna: columna || 'PENDIENTE', urgente: false, responsable_id: null, almacen_id: Number(F.alm) || null, vence: '' };
      const md = modal(`<h2>${nueva ? 'Nueva tarea' : 'Tarea'}</h2>
        <div class="f"><label>Qué hay que hacer</label><input id="kt-t" maxlength="140" value="${esc(t.titulo)}" placeholder="Ej.: Retirar barriles vacíos del Galpón"></div>
        <div class="f mt"><label>Detalle <span class="muted">(opcional)</span></label><textarea id="kt-d" rows="3">${esc(t.detalle || '')}</textarea></div>
        <div class="row mt"><div class="f"><label>Responsable</label><select id="kt-r"><option value="">Sin asignar</option>${(aux ? aux.usuarios : []).map((u) => `<option value="${u.id}" ${u.id === t.responsable_id ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('')}</select></div>
          <div class="f"><label>Para cuándo</label><input type="date" id="kt-v" value="${esc(t.vence || '')}"></div></div>
        <div class="row mt"><div class="f"><label>Almacén / lugar</label><select id="kt-a"><option value="">—</option>${(aux ? aux.almacenes : []).map((a) => `<option value="${a.id}" ${a.id === t.almacen_id ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select></div>
          <div class="f"><label>Columna</label><select id="kt-c">${KB_COLS.map(([k, n]) => `<option value="${k}" ${k === t.columna ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
        <label class="check mt"><input type="checkbox" id="kt-u" ${t.urgente ? 'checked' : ''}> Urgente (va arriba de todo)</label>
        ${nueva ? '' : `<p class="muted gf-chico">Creada por ${esc(t.creado_por || '')} · ${fmtFecha(t.creado_en)}</p>`}
        <div class="form-actions">${nueva ? '' : '<button class="btn sec" id="kt-x">🗑 Eliminar</button><span style="flex:1"></span>'}<button class="btn sec" data-close>Cancelar</button><button class="btn" id="kt-ok">${nueva ? 'Crear tarea' : 'Guardar'}</button></div>`);
      setTimeout(() => $('#kt-t', md).focus(), 30);
      $('#kt-ok', md).onclick = async () => {
        const body = { titulo: $('#kt-t', md).value.trim(), detalle: $('#kt-d', md).value.trim(), responsable_id: $('#kt-r', md).value || null, vence: $('#kt-v', md).value || null,
          almacen_id: $('#kt-a', md).value || null, columna: $('#kt-c', md).value, urgente: $('#kt-u', md).checked };
        if (!body.titulo) { toast('Escribí qué hay que hacer', true); return; }
        try { await api(nueva ? '/api/kanban/tareas' : `/api/kanban/tareas/${t.id}`, { method: nueva ? 'POST' : 'PUT', body }); closeModal(); toast(nueva ? '📝 Tarea creada' : 'Tarea guardada'); recargar(); }
        catch (err) { toast(err.message, true); }
      };
      $('#kt-t', md).onkeydown = (e) => { if (e.key === 'Enter') $('#kt-ok', md).click(); };
      if ($('#kt-x', md)) $('#kt-x', md).onclick = async () => { if (!confirm('¿Eliminar la tarea?')) return; try { await api(`/api/kanban/tareas/${t.id}`, { method: 'DELETE' }); closeModal(); recargar(); } catch (err) { toast(err.message, true); } };
    }
    async function recargar() { try { await cargarDatos(); } catch (err) { toast(err.message, true); } if ($('#kb-tab')) pintar(); }

    $$('[data-tipo]').forEach((b) => (b.onclick = () => { F.tipo = b.dataset.tipo; $$('[data-tipo]').forEach((x) => x.classList.toggle('on', x === b)); guardarF(); pintar(); }));
    $('#kb-alm').onchange = (e) => { F.alm = e.target.value; guardarF(); pintar(); };
    $('#kb-mias').onchange = (e) => { F.mias = e.target.checked; guardarF(); pintar(); };
    let tq; $('#kb-q').oninput = (e) => { clearTimeout(tq); tq = setTimeout(() => { F.q = e.target.value.trim(); pintar(); }, 200); };
    $('#kb-nt').onclick = () => editarTarea(null);
    await recargar();
    // se actualiza solo cada minuto mientras está abierto (si no se está arrastrando ni hay un modal abierto)
    const iv = setInterval(() => { if (!document.getElementById('kb-tab')) return clearInterval(iv); if (!arrastrando && !document.querySelector('.modal-bg, .modal.open') && document.visibilityState === 'visible') recargar(); }, 60000);
  };

  // ---------- Cargar gastos con foto (van a Fudo) ----------
  async function prepararFoto(file, { ocr = true } = {}) {
    let bmp = null;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) {
      bmp = await new Promise((ok, mal) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => mal(new Error('No se pudo abrir la foto')); im.src = URL.createObjectURL(file); });
    }
    let qr = null;
    if ('BarcodeDetector' in window) {
      try { const det = new window.BarcodeDetector({ formats: ['qr_code'] }); const r = await det.detect(bmp); const x = r.find((c) => /afip|arca/i.test(c.rawValue)); qr = x ? x.rawValue : null; } catch (_) { /* sin QR */ }
    }
    const W = bmp.width, H = bmp.height, k = Math.min(1, 1600 / Math.max(W, H));
    const cv = document.createElement('canvas'); cv.width = Math.round(W * k); cv.height = Math.round(H * k);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
    const k3 = Math.min(1, 240 / Math.max(W, H)), cv3 = document.createElement('canvas'); cv3.width = Math.round(W * k3); cv3.height = Math.round(H * k3);
    const c3 = cv3.getContext('2d'); c3.fillStyle = '#fff'; c3.fillRect(0, 0, cv3.width, cv3.height); c3.drawImage(bmp, 0, 0, cv3.width, cv3.height);
    const mini = cv3.toDataURL('image/jpeg', 0.72);
    if (!ocr) return { imagen: cv.toDataURL('image/jpeg', 0.85), mini, qr };
    // copia para el lector de texto: más resolución, en gris y con más contraste
    const k2 = Math.min(1, 2200 / Math.max(W, H)), cv2 = document.createElement('canvas'); cv2.width = Math.round(W * k2); cv2.height = Math.round(H * k2);
    const c2 = cv2.getContext('2d'); c2.filter = 'grayscale(1) contrast(1.35) brightness(1.05)'; c2.fillStyle = '#fff'; c2.fillRect(0, 0, cv2.width, cv2.height); c2.drawImage(bmp, 0, 0, cv2.width, cv2.height);
    return { imagen: cv.toDataURL('image/jpeg', 0.85), mini, ocr: cv2, qr };
  }
  // Lector de texto en el celular (Tesseract, en español): se carga la primera vez que se usa
  let tessWorker = null, tessCargando = null;
  function lectorTexto() {
    if (tessWorker) return Promise.resolve(tessWorker);
    if (tessCargando) return tessCargando;
    tessCargando = (async () => {
      if (!window.Tesseract) await new Promise((ok, mal) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'; sc.onload = ok; sc.onerror = () => mal(new Error('No se pudo cargar el lector de texto (¿hay internet?)')); document.head.appendChild(sc); });
      const w = await window.Tesseract.createWorker('spa', 1, { logger: (m) => { if (lectorTexto.progreso) lectorTexto.progreso(m); } });
      await w.setParameters({ preserve_interword_spaces: '1' });
      tessWorker = w; return w;
    })().finally(() => { tessCargando = null; });
    return tessCargando;
  }
  async function leerTexto(imgParaOcr, progreso) {
    lectorTexto.progreso = progreso;
    const w = await lectorTexto();
    const { data } = await w.recognize(imgParaOcr);
    return data.text || '';
  }
  const pesos2 = (n) => '$ ' + Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const fechaHora = (t) => { const d = new Date(t); return isNaN(d) ? '' : d.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  const fotoModal = (src) => modal(`<img src="${src}" alt="Foto del comprobante" class="gf-foto-big"><div class="form-actions"><button class="btn sec" data-close>Cerrar</button></div>`, { wide: true });
  async function verFotoGasto(id) { try { const r = await api(`/api/gastos/${id}/foto`); fotoModal(r.imagen); } catch (err) { toast(err.message, true); } }

  VIEWS.gastos = async (main, params) => {
    const CK = 'vinilo_gastos';
    let cuenta = null; try { cuenta = localStorage.getItem(CK); } catch (_) { /* nada */ }
    let O = null, tab = (params && params.tab) || 'nuevo';
    const completo = puede('gastos');
    main.innerHTML = `<h1>Gastos</h1>
      <p class="sub">${completo ? 'Sacale una foto al ticket o a la factura y la app lo carga en Fudo. Si no hay tiempo, guardá solo la foto como borrador y completalo después.' : 'Sacale una foto al ticket o a la factura: queda como borrador y la administración lo completa y lo carga en Fudo.'}</p>
      <div class="toolbar gf-top"><div class="vs-loc" id="gf-loc"></div></div>
      <div class="tabs gf-tabs" id="gf-tabs"></div>
      <div id="gf-body"></div>`;

    let nbUlt = 0;
    function pintarTabs(nb) {
      if (nb == null) nb = nbUlt; else nbUlt = nb;
      const T = completo ? [['nuevo', '📷 Nuevo'], ['borradores', `📥 Borradores${nb ? ` <span class="pill">${nb}</span>` : ''}`], ['cargados', '✅ Cargados'], ['cc', '🧾 Cuentas corrientes'], ['resumen', '📊 Resumen del mes']]
        : [['nuevo', '📷 Subir foto'], ['borradores', `📥 Mis fotos${nb ? ` <span class="pill">${nb}</span>` : ''}`]];
      $('#gf-tabs').innerHTML = T.map(([k, l]) => `<a href="#" class="${tab === k ? 'on' : ''}" data-tab="${k}">${l}</a>`).join('');
      $$('#gf-tabs [data-tab]').forEach((b) => (b.onclick = (e) => { e.preventDefault(); tab = b.dataset.tab; mostrar(); }));
    }
    async function contarBorradores() {
      try { const L = await api('/api/gastos?estado=BORRADOR&limite=300'); pintarTabs(L.length); return L; } catch (_) { pintarTabs(0); return []; }
    }
    async function cargarOpciones() {
      try { O = await api('/api/gastos/opciones' + (cuenta ? `?cuenta=${encodeURIComponent(cuenta)}` : '')); }
      catch (err) { $('#gf-body').innerHTML = `<div class="card"><p>⚠️ ${esc(err.message)}</p></div>`; return false; }
      cuenta = O.cuenta;
      $('#gf-loc').innerHTML = O.cuentas.length > 1 ? O.cuentas.map((c) => `<button class="chip ${c.id === cuenta ? 'on' : ''}" data-cta="${c.id}">${esc(c.nombre)}</button>`).join('') : `<b>${esc(O.cuentas[0].nombre)}</b>`;
      $$('[data-cta]').forEach((b) => (b.onclick = async () => { cuenta = b.dataset.cta; try { localStorage.setItem(CK, cuenta); } catch (_) { /* nada */ } if (await cargarOpciones()) mostrar(); }));
      return true;
    }
    const nomCuenta = (id) => ((O.cuentas.find((c) => c.id === id) || {}).nombre || id);

    // ---------- Nuevo ----------
    function vistaNuevo() {
      $('#gf-body').innerHTML = `<div class="card gf-cap">
        ${completo ? `<div class="gf-btns">
            <label class="btn gf-big"><span>📷 Sacar foto y cargar</span><input type="file" accept="image/*" capture="environment" id="gf-cam" hidden></label>
            <label class="btn sec"><span>🖼 Elegir de la galería</span><input type="file" accept="image/*" id="gf-gal" hidden></label>
            <button class="btn sec" id="gf-man">✍ Cargar sin foto</button>
          </div>
          <p class="muted gf-ayuda">${O.ia ? 'La app lee cualquier ticket, factura o remito con IA.' : 'La app lee lo que dice el ticket (comercio, CUIT, fecha, número, total, forma de pago y lo que se compró) y el QR de ARCA de las facturas electrónicas.'} Sacá la foto derecha, con buena luz y el ticket entero.</p>
          <div class="gf-sep"><span>¿Sin tiempo ahora?</span></div>` : ''}
        <div class="gf-rapido">
          <div class="gf-btns">
            <label class="btn ${completo ? 'sec' : 'gf-big'}"><span>📥 ${completo ? 'Guardar solo la foto (borrador)' : 'Sacar foto del ticket'}</span><input type="file" accept="image/*" capture="environment" id="gf-bcam" hidden></label>
            <label class="btn sec"><span>🖼 Varias fotos de la galería</span><input type="file" accept="image/*" multiple id="gf-bgal" hidden></label>
          </div>
          <div class="f gf-nota"><label>Nota para quien lo complete <span class="muted">(opcional)</span></label><input id="gf-bnota" maxlength="200" placeholder="Ej.: pagado con la caja de la barra · falta pagar · hielo del viernes"></div>
          <div id="gf-bres"></div>
        </div>
      </div>
      <div id="gf-form"></div>`;
      if (completo) {
        $('#gf-cam').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; abrirConArchivo(f); };
        $('#gf-gal').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; abrirConArchivo(f); };
        $('#gf-man').onclick = () => formulario({ foto: null, r: null, borr: null });
      }
      const subir = async (files) => {
        files = [...files].filter(Boolean); if (!files.length) return;
        const res = $('#gf-bres'); const nota = $('#gf-bnota').value.trim(); let ok = 0;
        for (const [i, f] of files.entries()) {
          res.innerHTML = `<div class="gf-subiendo"><div class="gf-spin chico"></div>Guardando ${files.length > 1 ? `foto ${i + 1} de ${files.length}` : 'la foto'}…</div>`;
          try { const ph = await prepararFoto(f, { ocr: false }); await api('/api/gastos/borradores', { method: 'POST', body: { cuenta, imagen: ph.imagen, miniatura: ph.mini, nota } }); ok++; }
          catch (err) { toast(err.message, true); }
        }
        res.innerHTML = ok ? `<div class="gf-listo">✅ ${ok === 1 ? 'Foto guardada' : `${ok} fotos guardadas`} como borrador en ${esc(nomCuenta(cuenta))}. ${completo ? '<a href="#" id="gf-ir-b">Ver borradores →</a>' : 'La administración lo completa y lo carga en Fudo.'}</div>` : '';
        if (ok) { $('#gf-bnota').value = ''; toast(ok === 1 ? '📥 Foto guardada como borrador' : `📥 ${ok} fotos guardadas`); }
        const ir = $('#gf-ir-b'); if (ir) ir.onclick = (e) => { e.preventDefault(); tab = 'borradores'; mostrar(); };
        contarBorradores(); actualizarPill();
      };
      $('#gf-bcam').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; subir(fs); };
      $('#gf-bgal').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; subir(fs); };
    }

    // lee la foto (QR + texto o IA) y abre el formulario
    async function leer(ph) {
      let texto = null;
      if (!O.ia) {
        const est = $('#gf-form .gf-leyendo b'), sub = $('#gf-form .gf-leyendo p');
        try {
          texto = await leerTexto(ph.ocr, (m) => {
            if (!est) return;
            if (m.status === 'recognizing text') { est.textContent = `Leyendo el ticket… ${Math.round((m.progress || 0) * 100)}%`; sub.textContent = 'Interpretando lo que dice.'; }
            else if (/load|download|initializ/i.test(m.status || '')) { est.textContent = 'Preparando el lector…'; sub.textContent = 'La primera vez descarga el idioma español (unos segundos).'; }
          });
        } catch (e) { toast(e.message, true); }
      }
      return api('/api/gastos/leer', { method: 'POST', body: { cuenta, imagen: O.ia ? ph.imagen : null, qr: ph.qr, texto } });
    }
    const leyendo = () => { $('#gf-form').innerHTML = '<div class="card mt gf-leyendo"><div class="gf-spin"></div><b>Leyendo el comprobante…</b><p class="muted">Puede tardar unos segundos.</p></div>'; $('#gf-form').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    async function abrirConArchivo(file) {
      if (!file) return; leyendo();
      let ph = null, r = null;
      try { ph = await prepararFoto(file); r = await leer(ph); } catch (err) { toast(err.message, true); }
      formulario({ foto: ph, r, borr: null });
    }
    // completar un borrador
    async function abrirBorrador(b) {
      if (tab !== 'nuevo') { tab = 'nuevo'; pintarTabs(null); vistaNuevo(); }
      if (b.cuenta !== cuenta) { cuenta = b.cuenta; await cargarOpciones(); vistaNuevo(); }
      leyendo();
      let ph = null, r = null;
      try {
        if (b.con_foto) { const { imagen } = await api(`/api/gastos/${b.id}/foto`); const blob = await (await fetch(imagen)).blob(); ph = await prepararFoto(blob); ph.guardada = true; }
        if (!b.form && ph) r = await leer(ph);
      } catch (err) { toast(err.message, true); }
      formulario({ foto: ph, r, borr: b });
    }

    function formulario({ foto, r, borr }) {
      const F = (borr && borr.form) || null;
      const d = (r && r.datos) || {}, sg = (r && r.sugerido) || {};
      const efectivo = O.medios.find((m) => m.kind === 'CASH' || /^efectivo$/i.test(m.nombre));
      const val = { proveedor_id: F ? F.proveedor_id : sg.proveedor_id, fecha: F ? F.fecha : d.fecha, monto: F ? F.monto : d.total, numero: F ? F.numero : d.numero,
        categoria_id: F ? F.categoria_id : sg.categoria_id, medio_id: F ? F.medio_id : (sg.medio_id || (efectivo && efectivo.id)), pagado: F ? F.pagado !== false : null,
        vence: F ? F.vence : d.vencimiento, caja_id: F ? F.caja_id : undefined, descripcion: F ? F.descripcion : d.descripcion,
        proveedor_texto: F ? F.proveedor_texto : (d.proveedor && !sg.proveedor_id ? d.proveedor : null), cuit: F ? F.cuit : d.cuit };
      const provLeido = val.proveedor_texto && !val.proveedor_id;
      const fuente = F ? 'Borrador guardado' : r && r.fuente && r.fuente.length ? `Leído ${r.fuente.map((f) => (f === 'QR' ? 'del QR de ARCA' : f === 'TEXTO' ? 'del ticket' : 'con IA')).join(' y ')}${d.confianza ? ` · confianza ${esc(d.confianza)}` : ''}` : (foto ? 'Sin datos leídos: completalos a mano' : 'Carga manual');
      const opt = (lista, sel, vacio) => `${vacio ? `<option value="">${vacio}</option>` : ''}${lista.map((x) => `<option value="${x.id}" ${String(sel) === x.id ? 'selected' : ''}>${esc(x.nombre)}${x.cuit ? ' · ' + x.cuit : ''}</option>`).join('')}`;
      const catOpts = () => { const g = { 'GOODS-PURCHASES': 'Mercadería y compras', 'OPERATIONAL-EXPENSES': 'Gastos operativos', 'ADMINISTRATIVE-EXPENSES': 'Gastos administrativos' };
        const grupos = {}; O.categorias.forEach((c) => { const k = g[c.financiera] || 'Otras'; (grupos[k] = grupos[k] || []).push(c); });
        return '<option value="">Elegí la categoría…</option>' + Object.entries(grupos).map(([k, cs]) => `<optgroup label="${esc(k)}">${cs.map((c) => `<option value="${c.id}" ${val.categoria_id === c.id ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</optgroup>`).join(''); };
      $('#gf-form').innerHTML = `<div class="card mt gf-card">
        ${foto ? `<div class="gf-prev"><img src="${foto.imagen}" alt="Foto del comprobante" id="gf-img"><span class="muted gf-chico">Tocá la foto para verla grande</span></div>` : ''}
        <div class="gf-campos">
          <div class="gf-cab"><h3>${borr ? 'Completar borrador' : 'Nuevo gasto'} · ${esc(nomCuenta(cuenta))}</h3><span class="gf-fuente ${r && r.fuente && r.fuente.length ? 'ok' : ''}">${fuente}</span></div>
          ${borr ? `<div class="gf-aviso suave">📥 Foto subida por <b>${esc(borr.creado_por || '')}</b> el ${fechaHora(borr.creado_en)}${borr.nota ? ` · “${esc(borr.nota)}”` : ''}</div>` : ''}
          ${r && r.aviso ? `<div class="gf-aviso">⚠️ ${esc(r.aviso)}</div>` : ''}
          ${d.notas ? `<div class="gf-aviso suave">📝 ${esc(d.notas)}</div>` : ''}
          <div class="gf-grid">
            <div class="f gf-ancho"><label>Proveedor</label><select id="gf-prov">${opt(O.proveedores, val.proveedor_id, provLeido ? `— No está en Fudo: ${esc(val.proveedor_texto)} —` : '— Sin proveedor —')}</select>
              ${provLeido ? `<span class="muted gf-chico">Leído: <b>${esc(val.proveedor_texto)}</b>${val.cuit ? ' · CUIT ' + esc(val.cuit) : ''}. No coincide con ningún proveedor de Fudo: queda en la descripción.</span>` : ''}</div>
            <div class="f"><label>Fecha</label><input type="date" id="gf-fecha" value="${esc(val.fecha || O.hoy)}" max="${O.hoy}"></div>
            <div class="f"><label>Total</label><input type="number" id="gf-monto" min="0" step="0.01" inputmode="decimal" value="${val.monto || ''}" placeholder="0,00"></div>
            <div class="f"><label>N° de comprobante</label><input id="gf-nro" maxlength="45" value="${esc(val.numero || '')}" placeholder="${esc(d.tipo || 'Opcional')}"></div>
            <div class="f gf-ancho"><label>Categoría</label><select id="gf-cat">${catOpts()}</select>
              ${!F && sg.categoria_de === 'historial' ? '<span class="muted gf-chico">La misma del último gasto de este proveedor en Fudo</span>' : !F && sg.categoria_de === 'ia' ? '<span class="muted gf-chico">Sugerida por la IA según lo que se compró</span>' : !F && sg.categoria_de === 'texto' ? '<span class="muted gf-chico">Sugerida según lo que dice el ticket</span>' : ''}</div>
            <div class="f gf-ancho"><label>Estado</label><div class="gf-seg"><button type="button" class="on" data-pag="1">✅ Pagado</button><button type="button" data-pag="0">🕓 A pagar</button></div></div>
            <div class="f" id="gf-medio-f"><label>Pagado con</label><select id="gf-medio">${opt(O.medios, val.medio_id, 'Elegí…')}</select></div>
            <div class="f" id="gf-vence-f" hidden><label>Vence</label><input type="date" id="gf-vence" value="${esc(val.vence || '')}"></div>
            ${O.cajas.length ? `<div class="f" id="gf-caja-f"><label>¿Sale de una caja?</label><select id="gf-caja"><option value="">No sale de caja</option>${O.cajas.map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select></div>` : ''}
            <div class="f gf-ancho"><label>Descripción</label><input id="gf-desc" maxlength="200" value="${esc(val.descripcion || '')}" placeholder="Qué se compró"></div>
          </div>
          ${d.items && d.items.length ? `<details class="gf-items"><summary>${d.items.length} ítem${d.items.length > 1 ? 's' : ''} leído${d.items.length > 1 ? 's' : ''}</summary><table class="vs-tbl"><tbody>${d.items.map((it) => `<tr><td>${esc(it.detalle || '')}</td><td class="num">${it.importe != null ? pesos2(it.importe) : ''}</td></tr>`).join('')}</tbody></table></details>` : ''}
          <div class="form-actions gf-acc">
            ${borr ? '<button class="btn sec" id="gf-del">🗑 Eliminar</button>' : '<button class="btn sec" id="gf-cancel">Cancelar</button>'}
            <span class="gf-flex"></span>
            <button class="btn sec" id="gf-guardar">💾 Guardar borrador</button>
            <button class="btn" id="gf-ok">Crear gasto en Fudo</button>
          </div>
        </div></div>`;
      let pagado = true;
      $$('[data-pag]').forEach((b) => (b.onclick = () => { pagado = b.dataset.pag === '1'; $$('[data-pag]').forEach((x) => x.classList.toggle('on', x === b));
        $('#gf-medio-f').hidden = !pagado; $('#gf-vence-f').hidden = pagado; if ($('#gf-caja-f')) $('#gf-caja-f').hidden = !pagado; }));
      const aPagar = val.pagado === false || (val.pagado == null && ((val.vence && val.vence > (val.fecha || O.hoy)) || /cuenta corriente|cta\.? ?cte/i.test(d.medio_pago || '')));
      if (aPagar) $('[data-pag="0"]').click();
      const cajaSegunMedio = () => { if (!$('#gf-caja')) return; const m = O.medios.find((x) => x.id === $('#gf-medio').value); $('#gf-caja').value = m && (m.kind === 'CASH' || /efectivo/i.test(m.nombre)) ? O.cajas[0].id : ''; };
      $('#gf-medio').onchange = cajaSegunMedio;
      if (val.caja_id !== undefined && $('#gf-caja')) $('#gf-caja').value = val.caja_id || ''; else cajaSegunMedio();
      if ($('#gf-img')) $('#gf-img').onclick = () => fotoModal(foto.imagen);
      const cerrar = () => { $('#gf-form').innerHTML = ''; };
      if ($('#gf-cancel')) $('#gf-cancel').onclick = cerrar;
      if ($('#gf-del')) $('#gf-del').onclick = () => borrarBorrador(borr, () => { cerrar(); contarBorradores(); actualizarPill(); });
      const valores = () => {
        const pv = $('#gf-prov').value, prov = O.proveedores.find((p) => p.id === pv);
        return { cuenta, fecha: $('#gf-fecha').value, monto: Number($('#gf-monto').value) || null, numero: $('#gf-nro').value.trim(), categoria_id: $('#gf-cat').value,
          proveedor_id: pv || null, proveedor_texto: provLeido && !pv ? val.proveedor_texto : null, proveedor_nombre: prov ? prov.nombre : (provLeido && !pv ? val.proveedor_texto : null), cuit: val.cuit || null,
          pagado, medio_id: pagado ? $('#gf-medio').value || null : null, vence: pagado ? null : $('#gf-vence').value || null,
          caja_id: pagado && $('#gf-caja') ? $('#gf-caja').value || null : null, descripcion: $('#gf-desc').value.trim() };
      };
      const fotoNueva = foto && !foto.guardada ? { imagen: foto.imagen, miniatura: foto.mini } : {};
      $('#gf-guardar').onclick = async () => {
        const b = $('#gf-guardar'); b.disabled = true;
        try {
          if (borr) await api(`/api/gastos/${borr.id}/borrador`, { method: 'PUT', body: { form: valores(), cuenta, ...fotoNueva } });
          else await api('/api/gastos/borradores', { method: 'POST', body: { cuenta, form: valores(), ...fotoNueva } });
          toast('💾 Borrador guardado'); cerrar(); contarBorradores(); actualizarPill();
        } catch (err) { toast(err.message, true); b.disabled = false; }
      };
      const crear = async (forzar) => {
        const b = $('#gf-ok'); const cuerpo = { ...valores(), ...fotoNueva, leido: r ? r.datos : null, forzar: !!forzar, borrador_id: borr ? borr.id : null };
        if (!(cuerpo.monto > 0)) { toast('Falta el total', true); $('#gf-monto').focus(); return; }
        if (!cuerpo.categoria_id) { toast('Elegí la categoría', true); $('#gf-cat').focus(); return; }
        if (pagado && !cuerpo.medio_id) { toast('Elegí con qué se pagó', true); return; }
        b.disabled = true; b.textContent = 'Creando en Fudo…';
        try {
          const res = await api('/api/gastos', { method: 'POST', body: cuerpo });
          toast(`✅ Gasto #${res.fudo_id} creado en Fudo (${res.cuenta})`);
          cerrar(); contarBorradores(); actualizarPill();
          if (borr) { tab = 'borradores'; mostrar(); }
        } catch (err) {
          b.disabled = false; b.textContent = 'Crear gasto en Fudo';
          if (/¿Lo cargás igual\?/.test(err.message)) {
            const md = modal(`<h2>¿Gasto repetido?</h2><p>${esc(err.message)}</p><div class="form-actions"><button class="btn sec" data-close>No, cancelar</button><button class="btn" id="gf-igual">Cargarlo igual</button></div>`);
            $('#gf-igual', md).onclick = () => { closeModal(); crear(true); };
          } else toast(err.message, true);
        }
      };
      $('#gf-ok').onclick = () => crear(false);
    }

    function borrarBorrador(b, despues) {
      const md = modal(`<h2>🗑 Eliminar borrador</h2><p>Se borra la foto${b.nota ? ` (“${esc(b.nota)}”)` : ''} subida por ${esc(b.creado_por || '')}. No se puede deshacer.</p><div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn danger" id="gf-sidel">Eliminar</button></div>`);
      $('#gf-sidel', md).onclick = async () => { try { await api(`/api/gastos/${b.id}`, { method: 'DELETE' }); closeModal(); toast('Borrador eliminado'); despues(); } catch (err) { toast(err.message, true); } };
    }

    // ---------- Borradores ----------
    async function vistaBorradores() {
      $('#gf-body').innerHTML = '<div class="card"><p class="muted">Cargando…</p></div>';
      const L = await contarBorradores();
      const datos = (b) => [b.proveedor, b.monto ? pesos2(b.monto) : null, b.fecha ? fmtDia(b.fecha) : null].filter(Boolean).join(' · ');
      $('#gf-body').innerHTML = `<div class="card">
        <div class="gf-cab"><h3>${completo ? 'Fotos por completar' : 'Las fotos que subiste'}</h3><span class="muted">${L.length ? `${L.length} borrador${L.length > 1 ? 'es' : ''}` : ''}</span></div>
        <p class="muted gf-ayuda">${completo ? 'Tickets que se guardaron solo con la foto o a medio cargar. Abrí uno, revisá los datos y mandalo a Fudo.' : 'Cuando la administración los carga en Fudo, dejan de aparecer acá.'}</p>
        ${L.length ? `<div class="gf-borrs">${L.map((b) => `<div class="gf-borr" data-b="${b.id}">
            <button class="gf-mini" data-ver="${b.id}" ${b.mini ? '' : 'disabled'}>${b.mini ? `<img src="${b.mini}" alt="">` : '<span>Sin foto</span>'}</button>
            <div class="gf-borr-txt">
              <b>${esc(datos(b) || 'Solo la foto')}</b>
              ${b.nota ? `<span class="gf-borr-nota">“${esc(b.nota)}”</span>` : ''}
              <span class="muted gf-chico">${esc(b.cuenta_nombre)} · ${esc(b.creado_por || '')} · ${fechaHora(b.creado_en)}</span>
              <div class="gf-borr-acc">${completo ? `<button class="btn sm" data-abrir="${b.id}">Completar y cargar →</button>` : ''}<button class="btn sec sm" data-del="${b.id}">🗑</button></div>
            </div></div>`).join('')}</div>`
          : `<div class="gf-vacio">📭 No hay borradores pendientes.${completo ? '' : ' <a href="#" id="gf-a-nuevo">Subir una foto</a>'}</div>`}
      </div>`;
      const porId = (id) => L.find((x) => x.id === Number(id));
      $$('[data-ver]').forEach((x) => (x.onclick = () => verFotoGasto(x.dataset.ver)));
      $$('[data-abrir]').forEach((x) => (x.onclick = () => abrirBorrador(porId(x.dataset.abrir))));
      $$('[data-del]').forEach((x) => (x.onclick = () => borrarBorrador(porId(x.dataset.del), () => { vistaBorradores(); actualizarPill(); })));
      if ($('#gf-a-nuevo')) $('#gf-a-nuevo').onclick = (e) => { e.preventDefault(); tab = 'nuevo'; mostrar(); };
    }

    // ---------- Cargados ----------
    const filtros = { desde: '', hasta: '', q: '', estado: 'CREADO' };
    async function vistaCargados() {
      $('#gf-body').innerHTML = `<div class="card">
        <div class="gf-filtros">
          <div class="f"><label>Desde</label><input type="date" id="gf-fd" value="${filtros.desde}"></div>
          <div class="f"><label>Hasta</label><input type="date" id="gf-fh" value="${filtros.hasta}"></div>
          <div class="f gf-q"><label>Buscar</label><input id="gf-fq" value="${esc(filtros.q)}" placeholder="Proveedor, categoría, comprobante…"></div>
          <div class="f"><label>Estado</label><select id="gf-fe"><option value="CREADO">Cargados en Fudo</option><option value="ANULADO">Anulados</option><option value="">Todos</option></select></div>
        </div>
        <div id="gf-cl"><p class="muted">Cargando…</p></div></div>`;
      $('#gf-fe').value = filtros.estado;
      const pedir = async () => {
        const qs = new URLSearchParams({ limite: 300, cuenta }); if (filtros.estado) qs.set('estado', filtros.estado); else qs.set('estado', 'CREADO');
        ['desde', 'hasta', 'q'].forEach((k) => filtros[k] && qs.set(k, filtros[k]));
        let L; try { L = await api('/api/gastos?' + qs); if (!filtros.estado) { qs.set('estado', 'ANULADO'); L = L.concat(await api('/api/gastos?' + qs)).sort((a, b) => b.id - a.id); } }
        catch (err) { $('#gf-cl').innerHTML = `<p>⚠️ ${esc(err.message)}</p>`; return; }
        const tot = L.filter((g) => g.estado === 'CREADO').reduce((t, g) => t + (g.monto || 0), 0);
        $('#gf-cl').innerHTML = L.length ? `<div class="gf-tot"><span>${L.length} gasto${L.length > 1 ? 's' : ''} de ${esc(nomCuenta(cuenta))}</span><b>${pesos2(tot)}</b></div>
          <div class="tbl-wrap"><table class="vs-tbl gf-tbl"><thead><tr><th></th><th>Fecha</th><th>Proveedor</th><th class="gf-oc">Categoría</th><th class="num">Monto</th><th class="gf-oc">Fudo</th><th class="gf-oc">Cargó</th><th></th></tr></thead><tbody>${L.map((g) => `<tr class="${g.estado === 'ANULADO' ? 'gf-anulado' : ''}">
            <td>${g.mini ? `<button class="gf-mini sm" data-ver="${g.id}"><img src="${g.mini}" alt=""></button>` : g.con_foto ? `<button class="btn sec sm" data-ver="${g.id}">📷</button>` : ''}</td>
            <td>${fmtDia(g.fecha)}</td><td>${esc(g.proveedor || '—')}${g.comprobante ? `<div class="muted gf-chico">${esc(g.comprobante)}</div>` : ''}${g.descripcion ? `<div class="muted gf-chico gf-corta">${esc(g.descripcion)}</div>` : ''}<div class="muted gf-chico gf-solo-cel">${esc(g.categoria || '')}</div></td><td class="gf-oc">${esc(g.categoria || '')}</td>
            <td class="num"><b>${pesos2(g.monto)}</b><div class="muted gf-chico">${g.estado === 'ANULADO' ? 'Anulado' : g.pagado ? esc(g.medio || 'Pagado') : 'A pagar'}</div></td><td class="gf-oc">#${esc(g.fudo_id || '')}</td>
            <td class="muted gf-chico gf-oc">${esc(g.enviado_por || g.creado_por || '')}${g.enviado_por && g.creado_por && g.enviado_por !== g.creado_por ? `<br>📷 ${esc(g.creado_por)}` : ''}</td>
            <td>${g.estado === 'CREADO' ? `<button class="btn sec sm" data-anular="${g.id}">Anular</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
          : '<div class="gf-vacio">No hay gastos cargados desde la app con estos filtros.</div>';
        $$('#gf-cl [data-ver]').forEach((x) => (x.onclick = () => verFotoGasto(x.dataset.ver)));
        $$('#gf-cl [data-anular]').forEach((x) => (x.onclick = () => {
          const g = L.find((y) => y.id === Number(x.dataset.anular));
          const md = modal(`<h2>Anular gasto en Fudo</h2><p>Se anula en Fudo el gasto #${esc(g.fudo_id)} de <b>${esc(g.proveedor || 'sin proveedor')}</b> por <b>${pesos2(g.monto)}</b> del ${fmtDia(g.fecha)}. La foto queda guardada.</p><div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn danger" id="gf-sian">Anular</button></div>`);
          $('#gf-sian', md).onclick = async () => { try { await api(`/api/gastos/${g.id}/anular`, { method: 'POST' }); closeModal(); toast('Gasto anulado en Fudo'); pedir(); } catch (err) { toast(err.message, true); } };
        }));
      };
      let tq = null;
      $('#gf-fd').onchange = (e) => { filtros.desde = e.target.value; pedir(); };
      $('#gf-fh').onchange = (e) => { filtros.hasta = e.target.value; pedir(); };
      $('#gf-fe').onchange = (e) => { filtros.estado = e.target.value; pedir(); };
      $('#gf-fq').oninput = (e) => { clearTimeout(tq); tq = setTimeout(() => { filtros.q = e.target.value.trim(); pedir(); }, 300); };
      pedir();
    }

    // ---------- Cuentas corrientes de proveedores ----------
    async function vistaCC() {
      $('#gf-body').innerHTML = '<div class="card"><p class="muted">Leyendo las cuentas corrientes en Fudo…</p></div>';
      let R; try { R = await api(`/api/gastos/proveedores?cuenta=${encodeURIComponent(cuenta)}`); } catch (err) { $('#gf-body').innerHTML = `<div class="card"><p>⚠️ ${esc(err.message)}</p></div>`; return; }
      const TR = ['0 a 30 días', '31 a 60', '61 a 90', 'Más de 90'];
      const tramosTot = R.tramos.reduce((t, x) => t + x, 0) || 1;
      $('#gf-body').innerHTML = `<div class="gf-tiles">
          <div class="gf-tile"><span>Le debemos a proveedores</span><b>${pesos(R.total)}</b><small>${R.proveedores.length} proveedor${R.proveedores.length === 1 ? '' : 'es'} con saldo</small></div>
          <div class="gf-tile ${R.vencido ? 'gf-t-mal' : ''}"><span>Vencido</span><b>${pesos(R.vencido)}</b><small>${R.total ? Math.round((R.vencido / R.total) * 100) : 0}% de la deuda</small></div>
          <div class="gf-tile"><span>Vence en 7 días</span><b>${pesos(R.vence_7)}</b><small>hasta el ${fmtDia(new Date(Date.parse(R.hoy) + 7 * 864e5).toISOString().slice(0, 10))}</small></div>
          <div class="gf-tile"><span>Antigüedad de la deuda</span><div class="gf-antig" title="${TR.map((t, i) => `${t}: ${pesos(R.tramos[i])}`).join(' · ')}">${R.tramos.map((v, i) => `<i class="t${i}" style="flex:${v / tramosTot}"></i>`).join('')}</div>
            <small class="gf-antig-ley">${TR.map((t, i) => `<span><i class="t${i}"></i>${t} ${Math.round((R.tramos[i] / tramosTot) * 100)}%</span>`).join('')}</small></div>
        </div>
        <div class="card mt"><div class="gf-cab"><h3>Saldo por proveedor · ${esc(R.cuenta_nombre)}</h3><div class="gf-cc-acc"><input id="gf-ccq" class="gf-rq" placeholder="Buscar proveedor…"><button class="btn sec sm" id="gf-cccsv">⬇ Descargar</button></div></div>
          ${R.proveedores.length ? `<div class="tbl-wrap"><table class="vs-tbl gf-tbl gf-cc"><thead><tr><th>Proveedor</th><th class="num">Saldo</th><th class="num">Vencido</th><th class="num gf-oc">0–30</th><th class="num gf-oc">31–60</th><th class="num gf-oc">61–90</th><th class="num gf-oc">+90</th><th class="gf-oc">Próx. vto.</th><th class="num gf-oc">Compras 90 d</th></tr></thead><tbody id="gf-ccb"></tbody>
            <tfoot><tr><td><b>Total</b></td><td class="num"><b>${pesos(R.total)}</b></td><td class="num"><b>${pesos(R.vencido)}</b></td>${R.tramos.map((v) => `<td class="num gf-oc">${pesos(v)}</td>`).join('')}<td class="gf-oc"></td><td class="gf-oc"></td></tr></tfoot></table></div>`
            : '<div class="gf-vacio">🎉 No hay deudas con proveedores en Fudo.</div>'}
          <p class="muted gf-chico">Saldo = <b>todo lo comprado − todo lo pagado</b> a cada proveedor${R.desde ? ` desde el ${fmtDia(R.desde)}` : ''}, sin importar el estado de cada gasto ni a qué factura se imputó el pago. Los pagos cargados en Fudo como «pago a proveedor / a cuenta» descuentan del saldo. Lo vencido y la antigüedad aplican los pagos a las compras más viejas.</p></div>`;
      const filas = (q) => {
        const L = R.proveedores.filter((o) => !q || String(o.proveedor).toLowerCase().includes(q) || String(o.cuit || '').includes(q));
        $('#gf-ccb').innerHTML = L.map((o) => `<tr class="gf-cc-f" data-pv="${esc(o.proveedor_id || '')}">
          <td><b>${esc(o.proveedor)}</b>${o.proveedor_id ? ' <span class="gf-ir">›</span>' : ''}<div class="muted gf-chico">${o.comprobantes} comp.<span class="gf-oc"> · el más viejo de hace ${o.dias} día${o.dias === 1 ? '' : 's'}</span></div></td>
          <td class="num ${o.saldo < 0 ? 'gf-verde' : ''}"><b>${o.saldo < 0 ? pesos(-o.saldo) + ' a favor' : pesos(o.saldo)}</b></td><td class="num ${o.vencido ? 'gf-rojo' : 'muted'}">${o.vencido ? pesos(o.vencido) : '—'}</td>
          ${o.tramos.map((v) => `<td class="num gf-oc ${v ? '' : 'muted'}">${v ? pesos(v) : '—'}</td>`).join('')}
          <td class="gf-oc">${o.proximo_vto ? fmtDia(o.proximo_vto) : '—'}</td><td class="num gf-oc muted">${pesos(o.compras_90)}</td></tr>`).join('') || '<tr><td colspan="10" class="muted">Sin resultados</td></tr>';
        $$('#gf-ccb [data-pv]').forEach((tr) => { if (tr.dataset.pv) tr.onclick = () => cuentaProveedor(tr.dataset.pv); });
      };
      if (R.proveedores.length) {
        filas(''); $('#gf-ccq').oninput = (e) => filas(e.target.value.trim().toLowerCase());
        $('#gf-cccsv').onclick = () => descargarExcel(`Cuentas corrientes ${R.cuenta_nombre} ${R.hoy}.xlsx`, [{ nombre: 'Saldos', totales: true,
          formatos: { 2: 'pesos', 3: 'pesos', 4: 'pesos', 5: 'pesos', 6: 'pesos', 7: 'pesos', 8: 'entero', 10: 'pesos' },
          filas: [['Proveedor', 'CUIT', 'Saldo', 'Vencido', '0-30', '31-60', '61-90', '+90', 'Comprobantes', 'Próximo vencimiento', 'Compras 90 días'],
            ...R.proveedores.map((o) => [o.proveedor, o.cuit || '', Number(o.saldo) || 0, Number(o.vencido) || 0, ...o.tramos.map((x) => Number(x) || 0), Number(o.comprobantes) || 0, o.proximo_vto ? fmtDia(o.proximo_vto) : '', Number(o.compras_90) || 0])] }]);
      } else $('#gf-cccsv').hidden = true;
    }
    async function cuentaProveedor(pid, meses = 12) {
      const md = modal('<p class="muted">Leyendo la cuenta corriente…</p>', { wide: true });
      let C; try { C = await api(`/api/gastos/proveedores/${encodeURIComponent(pid)}?cuenta=${encodeURIComponent(cuenta)}&meses=${meses}`); } catch (err) { md.innerHTML = `<p>⚠️ ${esc(err.message)}</p><div class="form-actions"><button class="btn sec" data-close>Cerrar</button></div>`; $$('[data-close]', md).forEach((b) => (b.onclick = closeModal)); return; }
      md.innerHTML = `<div class="gf-cab gf-cc-cab"><h2>🧾 ${esc(C.proveedor.nombre)}</h2><span class="muted">${C.proveedor.cuit ? 'CUIT ' + esc(C.proveedor.cuit) + ' · ' : ''}${esc(nomCuenta(cuenta))}</span></div>
        <div class="gf-tiles gf-tiles-3">
          <div class="gf-tile"><span>${C.saldo < 0 ? 'Saldo a favor' : 'Saldo a pagar'}</span><b>${pesos(Math.abs(C.saldo))}</b><small>compras − pagos · ${C.impagos.length} comprobante${C.impagos.length === 1 ? '' : 's'} abierto${C.impagos.length === 1 ? '' : 's'}</small></div>
          <div class="gf-tile ${C.vencido ? 'gf-t-mal' : ''}"><span>Vencido</span><b>${pesos(C.vencido)}</b><small>${C.impagos.filter((g) => g.vencido).length} vencido${C.impagos.filter((g) => g.vencido).length === 1 ? '' : 's'}</small></div>
          <div class="gf-tile"><span>Compras ${C.meses} meses</span><b>${pesos(C.compras)}</b><small>pagado ${pesos(C.pagos)}</small></div>
        </div>
        <h3 class="mt">Compras sin cubrir <small class="muted">(los pagos se aplican a lo más viejo)</small></h3>
        ${C.impagos.length ? `<div class="tbl-wrap"><table class="vs-tbl gf-tbl"><thead><tr><th>Fecha</th><th class="gf-oc">Detalle</th><th class="num gf-oc">Monto</th><th class="num gf-oc">Pagado</th><th class="num">Saldo</th><th>Vence</th><th></th></tr></thead><tbody>${C.impagos.map((g) => `<tr>
          <td>${fmtDia(g.fecha)}<div class="muted gf-chico">${esc(g.comprobante || '')} · hace ${g.dias} d</div></td><td class="gf-oc"><div class="gf-corta">${esc([g.categoria, g.descripcion].filter(Boolean).join(' · ') || '—')}</div></td>
          <td class="num gf-oc">${pesos2(g.monto)}</td><td class="num gf-oc muted">${g.pagado ? pesos2(g.pagado) : '—'}</td><td class="num"><b>${pesos2(g.saldo)}</b></td>
          <td class="${g.vencido ? 'gf-rojo' : ''}">${g.vence ? fmtDia(g.vence) : '—'}</td>
          <td>${g.app_id ? `<button class="btn sec sm" data-ver="${g.app_id}">📷</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="gf-vacio">No se le debe nada.</div>'}
        <div class="gf-cab mt"><h3>Movimientos</h3><select id="gf-ccm" class="gf-ccm">${[3, 6, 12, 24].map((m) => `<option value="${m}" ${m === C.meses ? 'selected' : ''}>Últimos ${m} meses</option>`).join('')}</select></div>
        <div class="tbl-wrap gf-movs"><table class="vs-tbl gf-tbl"><thead><tr><th>Fecha</th><th>Movimiento</th><th class="num">Compra</th><th class="num">Pago</th><th class="num">Saldo</th></tr></thead><tbody>
          ${C.movimientos.map((m) => `<tr><td>${fmtDia(m.fecha)}</td><td>${m.tipo === 'COMPRA' ? '🧾 Compra' : '💸 Pago'}<div class="muted gf-chico gf-corta">${esc(m.detalle || '')}</div></td>
            <td class="num">${m.debe ? pesos2(m.debe) : ''}</td><td class="num gf-verde">${m.haber ? pesos2(m.haber) : ''}</td><td class="num"><b>${pesos2(m.saldo)}</b></td></tr>`).join('')}
          <tr class="muted"><td>${fmtDia(C.desde)}</td><td>Saldo anterior</td><td></td><td></td><td class="num">${pesos2(C.saldo_inicial)}</td></tr></tbody></table></div>
        <div class="form-actions"><button class="btn sec" data-close>Cerrar</button></div>`;
      $$('[data-close]', md).forEach((b) => (b.onclick = closeModal));
      $$('[data-ver]', md).forEach((x) => (x.onclick = () => verFotoGasto(x.dataset.ver)));
      $('#gf-ccm', md).onchange = (e) => cuentaProveedor(pid, Number(e.target.value));
    }

    // ---------- Resumen del mes (todos los gastos de Fudo) ----------
    let mesR = (O && O.hoy ? O.hoy : new Date().toISOString()).slice(0, 7);
    async function vistaResumen() {
      const nombreMes = (m) => { const s = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };
      const mover = (n) => { const d = new Date(Number(mesR.slice(0, 4)), Number(mesR.slice(5, 7)) - 1 + n, 1); mesR = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; vistaResumen(); };
      $('#gf-body').innerHTML = `<div class="card gf-res-cab"><div class="gf-mes"><button class="btn sec sm" id="gf-mp">‹</button><b>${nombreMes(mesR)}</b><button class="btn sec sm" id="gf-mn" ${mesR >= O.hoy.slice(0, 7) ? 'disabled' : ''}>›</button></div>
        <span class="muted gf-chico">Todos los gastos de Fudo de ${esc(nomCuenta(cuenta))}, cargados desde la app o desde Fudo</span></div><div id="gf-res"><div class="card mt"><p class="muted">Leyendo los gastos de Fudo…</p></div></div>`;
      $('#gf-mp').onclick = () => mover(-1); $('#gf-mn').onclick = () => mover(1);
      let R; try { R = await api(`/api/gastos/resumen?cuenta=${encodeURIComponent(cuenta)}&mes=${mesR}`); } catch (err) { $('#gf-res').innerHTML = `<div class="card mt"><p>⚠️ ${esc(err.message)}</p></div>`; return; }
      const barras = (lista, max) => { const tope = Math.max(...lista.map((x) => x.monto), 1); return `<div class="gf-barras">${lista.slice(0, max).map((x) => `<div class="gf-barra" title="${esc(x.nombre)}: ${pesos2(x.monto)} (${x.gastos} gasto${x.gastos > 1 ? 's' : ''})">
          <span class="gf-barra-n">${esc(String(x.nombre).split('›').pop().trim())}</span><span class="gf-barra-t"><i style="width:${Math.max(1.5, (x.monto / tope) * 100).toFixed(1)}%"></i></span><span class="gf-barra-v">${pesos(x.monto)}</span><span class="gf-barra-p muted">${R.total ? Math.round((x.monto / R.total) * 100) : 0}%</span></div>`).join('')}</div>`; };
      $('#gf-res').innerHTML = `<div class="gf-tiles mt">
          <div class="gf-tile"><span>Total del mes</span><b>${pesos(R.total)}</b><small>${R.cantidad} gasto${R.cantidad === 1 ? '' : 's'}</small></div>
          <div class="gf-tile"><span>Mercadería</span><b>${pesos(R.mercaderia)}</b><small>${R.total ? Math.round((R.mercaderia / R.total) * 100) : 0}% del total</small></div>
          <div class="gf-tile"><span>A pagar</span><b>${pesos(R.a_pagar)}</b><small>sin pagar todavía</small></div>
          <div class="gf-tile"><span>Desde la app</span><b>${R.desde_app}</b><small>de ${R.cantidad} gastos</small></div>
        </div>
        ${R.cantidad ? `<div class="gf-res-2 mt">
          <div class="card"><h3>Por categoría</h3>${barras(R.por_categoria, 12)}</div>
          <div class="card"><h3>Por proveedor</h3>${barras(R.por_proveedor, 10)}<h3 class="mt">Por medio de pago</h3>${barras(R.por_medio, 8)}</div>
        </div>
        <div class="card mt"><div class="gf-cab"><h3>Todos los gastos</h3><input id="gf-rq" class="gf-rq" placeholder="Buscar…"></div>
          <div class="tbl-wrap"><table class="vs-tbl gf-tbl"><thead><tr><th>Fecha</th><th>Proveedor</th><th class="gf-oc">Categoría</th><th class="gf-oc">Medio</th><th class="num">Monto</th><th></th></tr></thead><tbody id="gf-rb"></tbody></table></div></div>`
          : '<div class="card mt"><div class="gf-vacio">No hay gastos en Fudo este mes.</div></div>'}`;
      const filas = (q) => { const n = (s) => String(s || '').toLowerCase(); const L = R.gastos.filter((g) => !q || [g.proveedor, g.categoria, g.descripcion, g.medio, g.comprobante].some((x) => n(x).includes(q)));
        $('#gf-rb').innerHTML = L.map((g) => `<tr><td>${fmtDia(g.fecha)}</td><td>${esc(g.proveedor || '—')}${g.descripcion ? `<div class="muted gf-chico gf-corta">${esc(g.descripcion)}</div>` : ''}<div class="muted gf-chico gf-solo-cel">${esc(g.categoria)}</div></td><td class="gf-oc">${esc(g.categoria)}</td>
          <td class="gf-oc">${g.estado === 'UNPAID' ? `<span class="gf-apagar">A pagar${g.vence ? ' · ' + fmtDia(g.vence) : ''}</span>` : esc(g.medio || '')}</td><td class="num"><b>${pesos2(g.monto)}</b></td>
          <td>${g.app_id ? `<button class="btn sec sm" data-ver="${g.app_id}" title="Cargado desde la app: ver foto">📷</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Sin resultados</td></tr>';
        $$('#gf-rb [data-ver]').forEach((x) => (x.onclick = () => verFotoGasto(x.dataset.ver))); };
      if (R.cantidad) { filas(''); $('#gf-rq').oninput = (e) => filas(e.target.value.trim().toLowerCase()); }
    }

    function mostrar() {
      pintarTabs(null);
      if (tab === 'borradores') vistaBorradores(); else if (tab === 'cargados' && completo) vistaCargados(); else if (tab === 'resumen' && completo) vistaResumen(); else if (tab === 'cc' && completo) vistaCC(); else { tab = 'nuevo'; vistaNuevo(); }
    }
    if (!(await cargarOpciones())) return;
    mesR = O.hoy.slice(0, 7);
    mostrar(); contarBorradores();
  };
  // Ventas por producto (Fudo): unidades y promedio por día, por categoría y producto
  VIEWS['ventas-producto'] = async (main) => {
    const hoyISO = () => new Date(Date.now() - 6 * 3600e3).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
    const masDias = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
    const masMeses = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
    const ayer = masDias(hoyISO(), -1);
    const PRE = [['7d', 'Últimos 7 días', () => masDias(ayer, -6)], ['30d', 'Últimos 30 días', () => masDias(ayer, -29)], ['3m', 'Últimos 3 meses', () => masDias(masMeses(ayer, -3), 1)], ['6m', 'Últimos 6 meses', () => masDias(masMeses(ayer, -6), 1)]];
    let cuentas = []; try { cuentas = await api('/api/tablero/cuentas'); } catch (_) { /* sin Fudo */ }
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    let D = null, cat = qs.get('cat') || '', buscar = '';
    main.innerHTML = `<h1>Ventas por producto</h1>
      <p class="sub">Unidades vendidas en Fudo y el promedio por día, por categoría y por producto. La jornada arranca a las 6 h. No cuenta lo cancelado.</p>
      <div class="toolbar vp-top">
        <div class="f"><label>Período</label><select id="vp-pre">${PRE.map(([k, t]) => `<option value="${k}" ${k === '3m' ? 'selected' : ''}>${t}</option>`).join('')}<option value="otro">Elegir fechas…</option></select></div>
        <div class="f"><label>Desde</label><input type="date" id="vp-d1"></div><div class="f"><label>Hasta</label><input type="date" id="vp-d2" max="${hoyISO()}"></div>
        <div class="f"><label>Local</label><select id="vp-cta">${cuentas.length > 1 ? '<option value="todas">Los dos</option>' : ''}${cuentas.map((c) => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}</select></div>
        <button class="btn" id="vp-ver">Ver</button>
      </div>
      <div id="vp-out"></div>`;
    const pre = $('#vp-pre'), d1 = $('#vp-d1'), d2 = $('#vp-d2');
    const ponerPre = () => { const p = PRE.find((x) => x[0] === pre.value); if (p) { d1.value = p[2](); d2.value = ayer; } };
    ponerPre(); pre.onchange = () => { ponerPre(); if (pre.value !== 'otro') ver(); };
    d1.onchange = d2.onchange = () => { pre.value = 'otro'; };
    $('#vp-ver').onclick = () => ver(true);
    const n1 = (x) => x.toLocaleString('es-AR', { maximumFractionDigits: 1, minimumFractionDigits: x < 100 && x % 1 ? 1 : 0 });
    const fCorta = (d) => d.split('-').reverse().slice(0, 2).join('/') + '/' + d.slice(2, 4);
    async function ver(refrescar = false) {
      const out = $('#vp-out');
      if (!d1.value || !d2.value || d1.value > d2.value) return toast('Elegí un período válido', true);
      out.innerHTML = `<div class="card mt vp-carga"><span class="spin"></span> <span id="vp-av">Pidiendo los datos a Fudo…</span><p class="muted">Para varios meses puede tardar uno o dos minutos: Fudo entrega las ventas de a 500 ítems.</p></div>`;
      try {
        const { clave } = await api('/api/ventas/productos', { method: 'POST', body: { desde: d1.value, hasta: d2.value, cuenta: $('#vp-cta').value, refrescar } });
        for (;;) {
          const r = await api(`/api/ventas/productos?clave=${encodeURIComponent(clave)}`);
          if (r.estado === 'listo') { D = r; break; }
          if (!document.body.contains(out)) return;
          const av = $('#vp-av'); if (av) av.textContent = r.avance;
          await new Promise((ok) => setTimeout(ok, 1500));
        }
        pintar();
      } catch (e) { out.innerHTML = `<div class="card mt"><p class="err">${esc(e.message)}</p></div>`; }
    }
    function pintar() {
      const out = $('#vp-out'); if (!out) return;
      const dias = D.dias;
      const cats = new Map();
      for (const p of D.productos) { const c = cats.get(p.categoria) || { nombre: p.categoria, cantidad: 0, productos: 0, por_dia: {} }; c.cantidad += p.cantidad; c.productos++; for (const [d, n] of Object.entries(p.por_dia)) c.por_dia[d] = (c.por_dia[d] || 0) + n; cats.set(p.categoria, c); }
      const lc = [...cats.values()].sort((a, b) => b.cantidad - a.cantidad);
      if (cat && !cats.has(cat)) { const m = lc.find((c) => c.nombre.toLowerCase().includes(cat.toLowerCase())); cat = m ? m.nombre : ''; }
      const dosLocales = D.cuentas.length > 1;
      const lista = D.productos.filter((p) => (!cat || p.categoria === cat) && (!buscar || p.producto.toLowerCase().includes(buscar)));
      const tot = lista.reduce((t, p) => t + p.cantidad, 0);
      // Unidades por día de lo filtrado (para el gráfico)
      const serie = []; for (let d = D.desde; d <= D.hasta; d = masDias(d, 1)) serie.push([d, lista.reduce((t, p) => t + (p.por_dia[d] || 0), 0)]);
      const max = Math.max(1, ...serie.map((x) => x[1]));
      const abiertos = serie.filter((x) => x[1] > 0).length;
      const mejor = serie.reduce((a, b) => (b[1] > a[1] ? b : a), serie[0] || ['', 0]);
      const dsem = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], porDs = Array(7).fill(0), cntDs = Array(7).fill(0);
      for (const [d, n] of serie) { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); porDs[w] += n; cntDs[w]++; }
      const ordenDs = [1, 2, 3, 4, 5, 6, 0];
      const maxDs = Math.max(1, ...ordenDs.map((w) => (cntDs[w] ? porDs[w] / cntDs[w] : 0)));
      out.innerHTML = `<p class="muted vp-per">${fCorta(D.desde)} al ${fCorta(D.hasta)} · ${dias} días · ${D.cuentas.map((c) => esc(c.nombre)).join(' + ')} · <button class="linkbtn" id="vp-ref">↻ Actualizar</button></p>
        <div class="vp-cats" id="vp-cats"><button class="vp-cat ${!cat ? 'on' : ''}" data-c="">Todas</button>${lc.map((c) => `<button class="vp-cat ${c.nombre === cat ? 'on' : ''}" data-c="${esc(c.nombre)}">${esc(c.nombre)} <small>${n1(c.cantidad / dias)}/día</small></button>`).join('')}</div>
        <div class="co-tiles vp-tiles">
          <div class="co-tile vp-hero"><small>Promedio por día${cat ? ` · ${esc(cat)}` : ''}</small><b>${n1(tot / dias)}</b><span class="muted">unidades por día (${dias} días)</span></div>
          <div class="co-tile"><small>Total vendido</small><b>${tot.toLocaleString('es-AR')}</b><span class="muted">unidades</span></div>
          <div class="co-tile"><small>Por día con ventas</small><b>${n1(abiertos ? tot / abiertos : 0)}</b><span class="muted">${abiertos} días con ventas</span></div>
          <div class="co-tile"><small>Mejor día</small><b>${mejor[1].toLocaleString('es-AR')}</b><span class="muted">${mejor[0] ? fCorta(mejor[0]) : '-'}</span></div>
        </div>
        <div class="vs-2">
          <div class="card mt"><h3>Unidades por día</h3><div class="vp-barras" title="Unidades por día">${serie.map(([d, n]) => `<i style="--h:${(n / max) * 100}%" title="${fCorta(d)}: ${n} u."></i>`).join('')}</div><div class="vp-eje"><span>${fCorta(D.desde)}</span><span>${fCorta(D.hasta)}</span></div></div>
          <div class="card mt"><h3>Promedio por día de la semana</h3><div class="vp-ds">${ordenDs.map((w) => { const v = cntDs[w] ? porDs[w] / cntDs[w] : 0; return `<div><span>${dsem[w]}</span><i style="--w:${(v / maxDs) * 100}%"></i><b>${n1(v)}</b></div>`; }).join('')}</div></div>
        </div>
        <div class="card mt"><div class="vp-tcab"><h3>${cat ? esc(cat) : 'Todos los productos'} <small class="muted">${lista.length}</small></h3><div class="vp-acc"><input id="vp-q" placeholder="Buscar producto…" value="${esc(buscar)}"><button class="btn sec sm" id="vp-xls">⬇ Descargar</button></div></div>
          <div class="tabla-scroll"><table class="tabla"><thead><tr><th>Producto</th>${cat ? '' : '<th>Categoría</th>'}${dosLocales ? '<th>Local</th>' : ''}<th class="num">Unidades</th><th class="num">Por día</th><th class="num">% del total</th></tr></thead>
          <tbody>${lista.slice(0, 400).map((p) => `<tr><td>${esc(p.producto)}</td>${cat ? '' : `<td class="muted">${esc(p.categoria)}</td>`}${dosLocales ? `<td class="muted">${esc(p.cuenta_nombre)}</td>` : ''}<td class="num">${p.cantidad.toLocaleString('es-AR')}</td><td class="num"><b>${n1(p.cantidad / dias)}</b></td><td class="num muted">${tot ? n1((p.cantidad / tot) * 100) : 0}%</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Sin ventas</td></tr>'}</tbody>
          <tfoot><tr><th>Total</th>${cat ? '' : '<th></th>'}${dosLocales ? '<th></th>' : ''}<th class="num">${tot.toLocaleString('es-AR')}</th><th class="num">${n1(tot / dias)}</th><th></th></tr></tfoot></table></div></div>`;
      $$('#vp-cats [data-c]').forEach((b) => (b.onclick = () => { cat = b.dataset.c; pintar(); }));
      $('#vp-ref').onclick = () => ver(true);
      $('#vp-xls').onclick = () => {
        const tit = `${cat || 'Todos'}${buscar ? ` (${buscar})` : ''}`;
        descargarExcel(`Ventas por producto ${tit} ${D.desde} al ${D.hasta}.xlsx`, [
          { nombre: 'Productos', totales: true, formatos: { 3: 'num', 4: 'num' }, filas: [['Producto', 'Categoría', 'Local', 'Unidades', 'Por día'], ...lista.map((p) => [p.producto, p.categoria, p.cuenta_nombre, p.cantidad, Math.round((p.cantidad / dias) * 10) / 10])] },
          { nombre: 'Por día', totales: true, formatos: { 0: 'fecha', 2: 'num' }, filas: [['Fecha', 'Día', 'Unidades'], ...serie.map(([d, n]) => [new Date(`${d}T12:00:00`), dsem[new Date(`${d}T12:00:00Z`).getUTCDay()], n])] },
          { nombre: 'Categorías', totales: true, formatos: { 1: 'entero', 2: 'num', 3: 'num' }, filas: [['Categoría', 'Productos', 'Unidades', 'Por día'], ...lc.map((c) => [c.nombre, c.productos, c.cantidad, Math.round((c.cantidad / dias) * 10) / 10])] },
        ]);
      };
      const q = $('#vp-q'); q.oninput = () => { buscar = q.value.trim().toLowerCase(); const pos = q.selectionStart; pintar(); const n = $('#vp-q'); n.focus(); n.setSelectionRange(pos, pos); };
    }
    if (cuentas.length) ver(); else $('#vp-out').innerHTML = '<div class="card mt"><p class="muted">Fudo no está configurado para tu sucursal.</p></div>';
  };

  VIEWS['ventas-semana'] = async (main) => {
    const CK = 'vinilo_vsem';
    let pref = {}; try { pref = JSON.parse(localStorage.getItem(CK) || '{}') || {}; } catch (_) { /* nada */ }
    let lunes = null, local = pref.local || 'todos', D = null;
    main.innerHTML = `<h1>Tablero semanal de ventas</h1>
      <p class="sub">Lo cobrado en los dos locales por día y por tipo de cobro, de lunes a domingo. La jornada arranca a las 6 h: lo de la madrugada cuenta para el día anterior.</p>
      <div class="toolbar vs-top">
        <div class="vs-sem"><button class="btn sec sm" id="vs-ant" aria-label="Semana anterior">◀</button><b id="vs-lbl">…</b><button class="btn sec sm" id="vs-sig" aria-label="Semana siguiente">▶</button><button class="btn sec sm" id="vs-hoy">Esta semana</button></div>
        <div class="vs-loc" id="vs-loc"></div>
        <span class="spacer"></span><button class="btn sec sm" id="vs-med">⚙ Medios de pago</button><button class="btn sm" id="vs-imp">⬇ Importar ventas</button>
      </div>
      <p class="muted vs-ult" id="vs-ult"></p>
      <div class="co-tiles vs-tiles" id="vs-tiles"></div>
      <div class="card mt vs-card"><div class="vs-cab"><h3>Por día y tipo de cobro</h3><div class="vs-ley" id="vs-ley"></div></div><div id="vs-graf" class="vs-graf"></div></div>
      <div class="card mt vs-card"><div class="vs-cab"><div><h3>Índice Vinilo</h3><p class="muted vs-nota" id="vs-ix-nota">Como un índice de bolsa: cada semana vale sus ventas contra el promedio de las últimas 26 semanas (base 100).</p></div><div class="vs-ley" id="vs-ix-ley"></div></div><div id="vs-ix"></div></div>
      <div class="card mt vs-card"><div class="vs-cab"><div><h3>Punto de equilibrio</h3><p class="muted vs-nota">Cuánto hay que vender por mes para cubrir los gastos, con los últimos 6 meses de ventas y gastos de Fudo.</p></div><button class="btn sec sm" id="vs-pe-cfg">⚙ Gastos</button></div><div id="vs-pe"></div></div>
      <div class="vs-2">
        <div class="card mt vs-card"><h3>Participación de cada tipo de cobro</h3><div id="vs-part"></div></div>
        <div class="card mt vs-card"><h3>Últimas 8 semanas</h3><div id="vs-tend"></div></div>
      </div>
      <div class="card mt vs-card"><h3>Detalle por día</h3><div id="vs-tabla"></div></div>
      <div class="card mt vs-card" id="vs-loc-card"><h3>Por local</h3><div id="vs-tabla-loc"></div></div>
      <div class="vs-tip" id="vs-tip" role="tooltip" hidden></div>`;
    const guardarPref = () => { try { localStorage.setItem(CK, JSON.stringify({ local })); } catch (_) { /* nada */ } };
    const tip = $('#vs-tip');
    const verTip = (e, html) => { tip.innerHTML = html; tip.hidden = false; const r = tip.getBoundingClientRect(); let x = e.clientX + 14, y = e.clientY + 14; if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14; if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14; tip.style.left = x + 'px'; tip.style.top = y + 'px'; };
    const ocultarTip = () => { tip.hidden = true; };

    async function cargar() {
      try { D = await api('/api/ventas-semana' + (lunes ? `?semana=${lunes}` : '')); } catch (err) { $('#vs-graf').innerHTML = `<div class="bv-vacio">⚠️ ${esc(err.message)}</div>`; return; }
      lunes = D.lunes;
      if (local !== 'todos' && !D.sucursales.some((x) => x.id === Number(local))) local = 'todos';
      pintar();
    }
    const sucsSel = () => (local === 'todos' ? D.sucursales : D.sucursales.filter((x) => x.id === Number(local)));
    // suma de los locales elegidos para un día
    function diaDe(d) { const o = { tipos: {}, total: 0, tickets: 0, fuentes: new Set() }; for (const sx of sucsSel()) { const c = d.porSuc[sx.id]; if (!c) continue; o.total += c.total; o.tickets += c.tickets; o.fuentes.add(c.fuente); for (const [k, v] of Object.entries(c.tipos)) o.tipos[k] = (o.tipos[k] || 0) + v; } return o; }

    function pintar() {
      const logo = (n) => `<img src="${/galp/i.test(n) ? '/logo.png' : '/gato.png'}" alt="">`;
      $('#vs-lbl').textContent = `${vsDia(D.lunes)} al ${vsDia(D.domingo)} ${D.domingo.slice(0, 4)}`;
      $('#vs-sig').disabled = D.lunes >= vsSumar(D.hoy, -((new Date(D.hoy + 'T12:00:00Z').getUTCDay() + 6) % 7));
      $('#vs-loc').innerHTML = (D.sucursales.length > 1 ? [`<button data-l="todos" class="${local === 'todos' ? 'on' : ''}">Los dos locales</button>`] : []).concat(D.sucursales.map((x) => `<button data-l="${x.id}" class="${String(local) === String(x.id) || D.sucursales.length === 1 ? 'on' : ''}">${logo(x.nombre)}${esc(x.nombre)}</button>`)).join('');
      $$('#vs-loc button').forEach((b) => (b.onclick = () => { local = b.dataset.l; guardarPref(); pintar(); }));
      const u = D.ultima; $('#vs-ult').innerHTML = u ? `Última importación: ${new Date(u.creado_en).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })} · ${u.origen === 'AUTO' ? 'automática' : u.origen === 'CSV' ? 'desde archivo' : 'manual' + (u.usuario ? ' de ' + esc(u.usuario) : '')} (${vsDia(u.desde)} al ${vsDia(u.hasta)})${(u.resultado || []).some((r) => r.error) ? ' · <span class="vs-err">⚠️ ' + esc((u.resultado.find((r) => r.error) || {}).cuenta || '') + ': ' + esc((u.resultado.find((r) => r.error) || {}).error || '') + '</span>' : ''}` : 'Todavía no se importaron ventas de Fudo: tocá <b>Importar ventas</b>. Mientras tanto se ve lo cobrado en la app.';
      const dias = D.dias.map((d) => ({ ...d, x: diaDe(d) }));
      const total = dias.reduce((a, d) => a + d.x.total, 0), tickets = dias.reduce((a, d) => a + d.x.tickets, 0);
      const totalConTk = dias.reduce((a, d) => a + (d.x.tickets ? d.x.total : 0), 0);
      // semana anterior: de la tendencia
      const tendLocal = D.tendencia.map((w) => ({ lunes: w.lunes, total: sucsSel().reduce((a, sx) => a + ((w.porSuc[sx.id] || {}).total || 0), 0), tickets: sucsSel().reduce((a, sx) => a + ((w.porSuc[sx.id] || {}).tickets || 0), 0) }));
      const ant = tendLocal[tendLocal.length - 2] || { total: 0 };
      const varP = ant.total ? (total - ant.total) / ant.total * 100 : null;
      const mejor = dias.reduce((b, d) => (d.x.total > b.x.total ? d : b), dias[0]);
      const delta = (v) => (v == null ? '' : `<em class="${v >= 0 ? 'sube' : 'baja'}">${v >= 0 ? '▲' : '▼'} ${Math.abs(v).toLocaleString('es-AR', { maximumFractionDigits: 1 })}% vs semana anterior</em>`);
      $('#vs-tiles').innerHTML = `<div class="co-tile"><small>Total de la semana</small><b>${pesos(total)}</b>${delta(varP)}</div>
        <div class="co-tile"><small>Tickets</small><b>${fmtN(tickets)}</b>${ant.tickets ? `<em class="neutro">${fmtN(ant.tickets)} la semana anterior</em>` : ''}</div>
        <div class="co-tile"><small>Ticket promedio</small><b>${tickets ? pesos(totalConTk / tickets) : '—'}</b>${tickets && totalConTk < total * 0.98 ? '<em class="neutro">de los días con tickets</em>' : ''}</div>
        <div class="co-tile"><small>Mejor día</small><b>${mejor && mejor.x.total ? `${VS_DIAS[dias.indexOf(mejor)]} ${vsDia(mejor.fecha)}` : '—'}</b>${mejor && mejor.x.total ? `<em class="neutro">${pesos(mejor.x.total)}</em>` : ''}</div>
        ${local === 'todos' && D.sucursales.length > 1 ? D.sucursales.map((sx) => { const t = dias.reduce((a, d) => a + ((d.porSuc[sx.id] || {}).total || 0), 0); return `<div class="co-tile vs-tl">${logo(sx.nombre)}<div><small>${esc(sx.nombre)}</small><b>${pesos(t)}</b><em class="neutro">${total ? Math.round(t / total * 100) : 0}% del total</em></div></div>`; }).join('') : ''}`;
      // tipos con datos en la semana, en el orden fijo
      const porTipo = {}; for (const d of dias) for (const [k, v] of Object.entries(d.x.tipos)) porTipo[k] = (porTipo[k] || 0) + v;
      const tipos = D.tipos.filter((t) => porTipo[t.k] > 0);
      const lblT = (k) => (D.tipos.find((t) => t.k === k) || { lbl: k }).lbl;
      $('#vs-ley').innerHTML = tipos.map((t) => `<span><i style="background:${VS_COL[t.k]}"></i>${esc(t.lbl)}</span>`).join('');
      // gráfico de barras apiladas
      const angosto = ($('#vs-graf').clientWidth || 760) < 560, W = angosto ? Math.max(320, $('#vs-graf').clientWidth) : 760, H = angosto ? 280 : 300, m = { l: angosto ? 44 : 64, r: 6, t: 26, b: 42 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
      const max = Math.max(1, ...dias.map((d) => d.x.total));
      const paso = (() => { const crudo = max / 4, p10 = 10 ** Math.floor(Math.log10(crudo)); return [1, 2, 2.5, 5, 10].map((k) => k * p10).find((k) => k >= crudo); })();
      const tope = Math.ceil(max / paso) * paso, Y = (v) => m.t + ph - v / tope * ph, bw = pw / 7 * 0.56;
      let svg = `<svg viewBox="0 0 ${W} ${H}" class="vs-svg" role="img" aria-label="Ventas por día y tipo de cobro">`;
      for (let v = 0; v <= tope + 1; v += paso) svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="${v ? 'vs-grid' : 'vs-base'}"/><text x="${m.l - 8}" y="${Y(v) + 4}" class="vs-ax" text-anchor="end">${angosto ? pesosK(v).replace('$ ', '') : pesosK(v)}</text>`;
      dias.forEach((d, i) => {
        const cx = m.l + pw / 7 * (i + 0.5), x0 = cx - bw / 2; let y = Y(0);
        const segs = tipos.filter((t) => d.x.tipos[t.k] > 0);
        segs.forEach((t, j) => { const v = d.x.tipos[t.k], h = v / tope * ph, ultimo = j === segs.length - 1, hh = Math.max(0, h - (ultimo ? 0 : 2));
          const yy = y - h; const r = ultimo ? Math.min(4, hh / 2) : 0;
          const path = r ? `M${x0},${yy + hh} V${yy + r} Q${x0},${yy} ${x0 + r},${yy} H${x0 + bw - r} Q${x0 + bw},${yy} ${x0 + bw},${yy + r} V${yy + hh} Z` : `M${x0},${yy + hh} V${yy} H${x0 + bw} V${yy + hh} Z`;
          svg += `<path d="${path}" fill="${VS_COL[t.k]}" data-i="${i}" data-k="${t.k}" class="vs-seg"/>`; y = yy; });
        if (d.x.total) svg += `<text x="${cx}" y="${Y(d.x.total) - 7}" text-anchor="middle" class="vs-tot">${angosto ? pesosK(d.x.total).replace('$ ', '') : pesosK(d.x.total)}</text>`;
        svg += `<text x="${cx}" y="${H - m.b + 18}" text-anchor="middle" class="vs-ax vs-dia ${d.fecha === D.hoy ? 'hoy' : ''}">${angosto ? VS_DIAS[i] : VS_DIAS[i] + ' ' + Number(d.fecha.slice(8))}</text>`;
        if (d.x.fuentes.size && !angosto) svg += `<text x="${cx}" y="${H - m.b + 33}" text-anchor="middle" class="vs-fte">${[...d.x.fuentes].map((f) => (f === 'FUDO' ? 'Fudo' : f === 'CSV' ? 'archivo' : 'app')).join(' + ')}</text>`;
        svg += `<rect x="${cx - pw / 14}" y="${m.t}" width="${pw / 7}" height="${ph}" fill="transparent" data-i="${i}" class="vs-hit"/>`;
      });
      svg += '</svg>';
      $('#vs-graf').innerHTML = total ? svg : '<div class="bv-vacio">No hay ventas en esta semana. Si es una semana pasada, importala de Fudo con <b>Importar ventas</b>.</div>';
      $$('#vs-graf .vs-hit, #vs-graf .vs-seg').forEach((el) => {
        el.addEventListener('mousemove', (e) => { const d = dias[Number(el.dataset.i)]; if (!d.x.total) return ocultarTip();
          $$('#vs-graf .vs-seg').forEach((s2) => s2.classList.toggle('apagado', s2.dataset.i !== el.dataset.i));
          verTip(e, `<b>${VS_DIAS[Number(el.dataset.i)]} ${vsDia(d.fecha)}</b>${tipos.filter((t) => d.x.tipos[t.k]).reverse().map((t) => `<div class="${el.dataset.k === t.k ? 'sel' : ''}"><i style="background:${VS_COL[t.k]}"></i>${esc(t.lbl)}<span>${pesos(d.x.tipos[t.k])} · ${Math.round(d.x.tipos[t.k] / d.x.total * 100)}%</span></div>`).join('')}<div class="tt"><i></i>Total<span>${pesos(d.x.total)} · ${fmtN(d.x.tickets)} tickets</span></div>`); });
        el.addEventListener('mouseleave', () => { ocultarTip(); $$('#vs-graf .vs-seg').forEach((s2) => s2.classList.remove('apagado')); });
      });
      // participación por tipo
      const orden = tipos.slice().sort((a, b) => porTipo[b.k] - porTipo[a.k]), maxT = Math.max(1, ...orden.map((t) => porTipo[t.k]));
      $('#vs-part').innerHTML = orden.length ? `<div class="vs-hb">${orden.map((t) => `<div class="vs-hbf"><span class="n">${esc(t.lbl)}</span><span class="b"><i style="width:${porTipo[t.k] / maxT * 100}%;background:${VS_COL[t.k]}"></i></span><span class="v">${pesos(porTipo[t.k])} <small>${(porTipo[t.k] / total * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%</small></span></div>`).join('')}</div>` : '<p class="muted">Sin datos.</p>';
      // últimas 8 semanas (una serie por local elegido, en tinta: el color queda para los tipos de cobro)
      const maxW = Math.max(1, ...tendLocal.map((w) => w.total));
      $('#vs-tend').innerHTML = `<div class="vs-sem8">${tendLocal.map((w) => `<button class="vs-w ${w.lunes === D.lunes ? 'act' : ''}" data-l="${w.lunes}" title="Semana del ${vsDia(w.lunes)}: ${pesos(w.total)} · ${fmtN(w.tickets)} tickets"><span class="v">${w.total ? pesosK(w.total) : ''}</span><span class="b"><i style="height:${w.total / maxW * 100}%"></i></span><span class="l">${Number(w.lunes.slice(8))}/${Number(w.lunes.slice(5, 7))}</span></button>`).join('')}</div><p class="muted" style="margin:6px 0 0;font-size:.8rem">Tocá una semana para verla.</p>`;
      $$('#vs-tend .vs-w').forEach((b) => (b.onclick = () => { lunes = b.dataset.l; cargar(); }));
      // tabla por día
      const fila = (nombre, x, cls = '') => `<tr class="${cls}"><td>${nombre}</td>${tipos.map((t) => `<td class="num">${x.tipos[t.k] ? pesos(x.tipos[t.k]) : '—'}</td>`).join('')}<td class="num"><b>${pesos(x.total)}</b></td><td class="num">${fmtN(x.tickets)}</td><td class="num">${x.tickets ? pesos(x.total / x.tickets) : '—'}</td></tr>`;
      const tot = { tipos: porTipo, total, tickets };
      $('#vs-tabla').innerHTML = `<div class="tbl-wrap"><table class="vs-tbl"><thead><tr><th>Día</th>${tipos.map((t) => `<th class="num"><i class="vs-sw" style="background:${VS_COL[t.k]}"></i>${esc(t.lbl)}</th>`).join('')}<th class="num">Total</th><th class="num">Tickets</th><th class="num">Ticket prom.</th></tr></thead>
        <tbody>${dias.map((d, i) => fila(`${VS_DIAS[i]} ${vsDia(d.fecha)}`, d.x, d.fecha === D.hoy ? 'hoy' : '')).join('')}</tbody><tfoot>${fila('Semana', tot, 'tot')}</tfoot></table></div>`;
      // por local
      pintarIndice(); pintarEquilibrio();
      $('#vs-loc-card').hidden = !(local === 'todos' && D.sucursales.length > 1);
      if (local === 'todos' && D.sucursales.length > 1) {
        const tl = D.sucursales.map((sx) => dias.reduce((a, d) => a + ((d.porSuc[sx.id] || {}).total || 0), 0));
        $('#vs-tabla-loc').innerHTML = `<div class="tbl-wrap"><table class="vs-tbl"><thead><tr><th>Día</th>${D.sucursales.map((sx) => `<th class="num">${esc(sx.nombre)}</th><th class="num">Tickets</th>`).join('')}<th class="num">Total</th></tr></thead>
          <tbody>${dias.map((d, i) => `<tr class="${d.fecha === D.hoy ? 'hoy' : ''}"><td>${VS_DIAS[i]} ${vsDia(d.fecha)}</td>${D.sucursales.map((sx) => { const c = d.porSuc[sx.id]; return `<td class="num">${c ? pesos(c.total) : '—'}</td><td class="num">${c ? fmtN(c.tickets) : '—'}</td>`; }).join('')}<td class="num"><b>${pesos(d.x.total)}</b></td></tr>`).join('')}</tbody>
          <tfoot><tr class="tot"><td>Semana</td>${D.sucursales.map((sx, k) => `<td class="num"><b>${pesos(tl[k])}</b></td><td class="num">${fmtN(dias.reduce((a, d) => a + ((d.porSuc[sx.id] || {}).tickets || 0), 0))}</td>`).join('')}<td class="num"><b>${pesos(total)}</b></td></tr></tfoot></table></div>`;
      }
    }

    // ---------- Índice Vinilo (tipo bolsa) ----------
    const fmtIx = (v) => v.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    function pintarIndice() {
      const el = $('#vs-ix'); if (!D.indice) { el.innerHTML = ''; return; }
      // inflación: nivel de precios por fecha a partir del IPC mensual (cada mes se ubica a mitad de mes y se interpola)
      const ipc = (D.ipc || []).slice().sort((a, b) => a.mes.localeCompare(b.mes));
      let ajustar = true; try { ajustar = localStorage.getItem('vs_ix_real') !== '0'; } catch (_) { /* sin storage */ }
      if (!ipc.length) ajustar = false;
      const DIA = 864e5, MES = 30.44 * DIA;
      const ipcPts = []; { let L = 1; for (const m of ipc) { L *= 1 + m.var_pct / 100; ipcPts.push({ t: Date.UTC(Number(m.mes.slice(0, 4)), Number(m.mes.slice(5, 7)) - 1, 15), L, r: m.var_pct / 100 }); } }
      const nivel = (f) => { const t = Date.parse(f + 'T12:00:00Z');
        if (t <= ipcPts[0].t) return ipcPts[0].L * Math.pow(1 + ipcPts[0].r, (t - ipcPts[0].t) / MES);
        const u = ipcPts[ipcPts.length - 1]; if (t >= u.t) return u.L * Math.pow(1 + u.r, (t - u.t) / MES);
        const i = ipcPts.findIndex((x) => x.t >= t), a = ipcPts[i - 1], b = ipcPts[i]; return a.L * Math.pow(b.L / a.L, (t - a.t) / (b.t - a.t)); };
      const ultMes = ipc.length ? ipc[ipc.length - 1] : null;
      const mesesEstimados = ultMes ? (() => { const out = []; const d = new Date(Date.UTC(Number(ultMes.mes.slice(0, 4)), Number(ultMes.mes.slice(5, 7)), 1)); while (d.toISOString().slice(0, 7) <= D.hoy.slice(0, 7)) { out.push(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() + 1); } return out; })() : [];
      const factor = (w) => (ajustar ? nivel(D.hoy) / nivel(sumarDiasF(w.lunes, 3)) : 1);
      const serie = D.indice.map((w) => {
        const sel = sucsSel(), t = sel.reduce((a, sx) => a + (w.porSuc[sx.id] || 0), 0);
        let ventas7 = t, frac = null;
        if (w.en_curso) { const pr = sel.map((sx) => (w.proy ? w.proy[sx.id] : t / w.dias * 7)); ventas7 = pr.some((x) => x == null) ? 0 : pr.reduce((a, x) => a + x, 0);
          frac = w.fraccion && t > 0 ? sel.reduce((a, sx) => a + (w.porSuc[sx.id] || 0), 0) / Math.max(1, ventas7) : null; }
        const k = factor(w);
        return { ...w, total: t, ventas7, frac, k, real: ventas7 * k };
      });
      const completas = serie.filter((w) => !w.en_curso), conDatos = completas.filter((w) => w.total > 0);
      if (conDatos.length < 3) { el.innerHTML = '<div class="bv-vacio">Hacen falta al menos 3 semanas con ventas importadas. Los últimos 6 meses se traen solos de Fudo; si recién se actualizó la app, volvé en unos minutos.</div>'; $('#vs-ix-ley').innerHTML = ''; return; }
      const primera = serie.findIndex((w) => w.total > 0), vis = serie.slice(primera);
      const base = conDatos.reduce((a, w) => a + w.real, 0) / conDatos.length;
      vis.forEach((w) => { w.ix = w.real / base * 100; });
      vis.forEach((w, i) => { const v = vis.slice(Math.max(0, i - 3), i + 1).filter((x) => !x.en_curso); w.mm = v.length === 4 ? v.reduce((a, x) => a + x.ix, 0) / 4 : null; });
      if (vis[vis.length - 1].en_curso && !(vis[vis.length - 1].total > 0 && vis[vis.length - 1].ventas7 > 0)) vis.pop();
      const ult = [...vis].reverse().find((w) => !w.en_curso), ant = vis[vis.indexOf(ult) - 1], cur = vis[vis.length - 1].en_curso ? vis[vis.length - 1] : null;
      const var1 = ant ? (ult.ix - ant.ix) / ant.ix * 100 : null;
      const cIx = vis.filter((w) => !w.en_curso), mx = cIx.reduce((a, w) => (w.ix > a.ix ? w : a)), mn = cIx.reduce((a, w) => (w.ix < a.ix ? w : a));
      const sube = var1 == null || var1 >= 0;
      $('#vs-ix-ley').innerHTML = `<div class="vs-ix-modo"><button data-ixm="1" class="${ajustar ? 'on' : ''}" ${ipc.length ? '' : 'disabled'}>Ajustado por inflación</button><button data-ixm="0" class="${ajustar ? '' : 'on'}">Pesos corrientes</button></div><span><i style="background:#1d3b53"></i>Índice semanal</span><span><i class="vs-ley-dash"></i>Promedio móvil 4 semanas</span>`;
      $$('[data-ixm]').forEach((b) => (b.onclick = () => { try { localStorage.setItem('vs_ix_real', b.dataset.ixm); } catch (_) { /* nada */ } pintarIndice(); }));
      const acum = ajustar ? (nivel(D.hoy) / nivel(sumarDiasF(vis[0].lunes, 3)) - 1) * 100 : 0;
      $('#vs-ix-nota').innerHTML = ajustar
        ? `Cada semana vale sus ventas contra el promedio de las últimas 26 semanas (base 100), <b>descontando la inflación</b>: todo se lleva a precios de hoy con el IPC del INDEC (los precios subieron ${fmtIx(acum)}% en el período). ${mesesEstimados.length ? `<span class="vs-ipc-est">${(() => { const t = mesesEstimados.map((m) => mesNom(m)).join(' y '); return t[0].toUpperCase() + t.slice(1); })()} ${mesesEstimados.length > 1 ? 'estimados' : 'estimado'} con ${fmtIx(ultMes.var_pct)}% (último dato: ${mesNom(ultMes.mes)}).</span> ` : ''}<a href="#" id="vs-ipc-ed">Ver o cargar inflación</a>`
        : `Cada semana vale sus ventas en pesos corrientes contra el promedio de las últimas 26 semanas (base 100). Sin descontar inflación: las semanas recientes salen más altas sólo por precios. ${ipc.length ? '' : '<a href="#" id="vs-ipc-ed">Cargar inflación</a>'}`;
      if ($('#vs-ipc-ed')) $('#vs-ipc-ed').onclick = (e) => { e.preventDefault(); editarIpc(ipc); };
      const angosto = (el.clientWidth || 760) < 560, W = angosto ? Math.max(320, el.clientWidth) : 760, H = 250, m = { l: angosto ? 34 : 44, r: angosto ? 40 : 58, t: 16, b: 30 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
      const vals = vis.map((w) => w.ix).concat(vis.map((w) => w.mm).filter((x) => x != null)), lo = Math.floor(Math.min(90, ...vals) / 10) * 10, hi = Math.ceil(Math.max(110, ...vals) / 10) * 10;
      const X = (i) => m.l + (vis.length === 1 ? pw / 2 : i / (vis.length - 1) * pw), Y = (v) => m.t + ph - (v - lo) / (hi - lo) * ph;
      const paso = hi - lo > 80 ? 20 : 10;
      let g = `<svg viewBox="0 0 ${W} ${H}" class="vs-svg" role="img" aria-label="Índice Vinilo semanal">`;
      for (let v = lo; v <= hi; v += paso) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 100 ? 'vs-base100' : 'vs-grid'}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" class="vs-ax">${v}</text>`;
      g += `<text x="${W - m.r + 4}" y="${Y(100) + 4}" class="vs-ax vs-b100">base</text>`;
      const nComp = vis.filter((w) => !w.en_curso).length;
      const pts = vis.slice(0, nComp).map((w, i) => `${X(i)},${Y(w.ix)}`);
      g += `<path d="M${X(0)},${Y(lo)} L${pts.join(' L')} L${X(nComp - 1)},${Y(lo)} Z" class="vs-ix-area"/>`;
      g += `<path d="M${pts.join(' L')}" class="vs-ix-linea"/>`;
      if (cur) g += `<path d="M${X(nComp - 1)},${Y(ult.ix)} L${X(vis.length - 1)},${Y(cur.ix)}" class="vs-ix-linea vs-ix-proy"/><circle cx="${X(vis.length - 1)}" cy="${Y(cur.ix)}" r="4" class="vs-ix-proyp"/>`;
      const mmPts = vis.map((w, i) => (w.mm == null ? null : `${X(i)},${Y(w.mm)}`)).filter(Boolean);
      if (mmPts.length > 1) g += `<path d="M${mmPts.join(' L')}" class="vs-ix-mm"/>`;
      // máximo, mínimo y último
      const iMx = vis.indexOf(mx), iMn = vis.indexOf(mn), iU = vis.indexOf(ult);
      g += `<circle cx="${X(iMx)}" cy="${Y(mx.ix)}" r="3.5" class="vs-ix-pt"/><text x="${X(iMx)}" y="${Y(mx.ix) - 9}" text-anchor="middle" class="vs-ax">máx ${fmtIx(mx.ix)}</text>`;
      g += `<circle cx="${X(iMn)}" cy="${Y(mn.ix)}" r="3.5" class="vs-ix-pt"/><text x="${X(iMn)}" y="${Y(mn.ix) + 17}" text-anchor="middle" class="vs-ax">mín ${fmtIx(mn.ix)}</text>`;
      g += `<circle cx="${X(iU)}" cy="${Y(ult.ix)}" r="5" class="vs-ix-ult"/>`;
      const cadaN = angosto ? 6 : 4; vis.forEach((w, i) => { if (i % cadaN === 0 || (i === vis.length - 1 && i % cadaN >= cadaN / 2)) g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" class="vs-ax">${Number(w.lunes.slice(8))}/${Number(w.lunes.slice(5, 7))}</text>`; if (w.lunes === D.lunes) g += `<line x1="${X(i)}" x2="${X(i)}" y1="${m.t}" y2="${m.t + ph}" class="vs-ix-sel"/>`; });
      vis.forEach((w, i) => { g += `<rect x="${X(i) - pw / vis.length / 2}" y="${m.t}" width="${pw / vis.length}" height="${ph}" fill="transparent" data-w="${i}" class="vs-ix-hit"/>`; });
      g += '</svg>';
      el.innerHTML = `<div class="vs-tick"><div class="vs-tick-v"><small>ÍNDICE VINILO · semana del ${vsDia(ult.lunes)}</small><b>${fmtIx(ult.ix)}</b><em class="${sube ? 'sube' : 'baja'}">${var1 == null ? '' : `${sube ? '▲' : '▼'} ${fmtIx(Math.abs(var1))}% vs semana anterior`}</em></div>
        <div class="vs-tick-d"><span>Máx. 6 meses <b>${fmtIx(mx.ix)}</b></span><span>Mín. 6 meses <b>${fmtIx(mn.ix)}</b></span><span>Prom. móvil 4 sem. <b>${ult.mm != null ? fmtIx(ult.mm) : '—'}</b></span>${cur ? `<span>Semana en curso <b>${fmtIx(cur.ix)}</b> <small>(proyectada con ${cur.dias} ${cur.dias === 1 ? 'día' : 'días'}${cur.frac ? `, que suelen ser el ${Math.round(cur.frac * 100)}% de la semana` : ''})</small></span>` : ''}<span>Base 100 = <b>${pesos(base)}</b>${ajustar ? ' a precios de hoy' : ''} por semana</span></div></div>${g}`;
      $$('#vs-ix .vs-ix-hit').forEach((r) => { r.addEventListener('mousemove', (e) => { const w = vis[Number(r.dataset.w)], prev = vis[Number(r.dataset.w) - 1];
        verTip(e, `<b>Semana del ${vsDia(w.lunes)}${w.en_curso ? ' (en curso)' : ''}</b><div>Índice<span>${fmtIx(w.ix)}</span></div><div>Ventas<span>${pesos(w.total)}${w.en_curso ? ` en ${w.dias} ${w.dias === 1 ? 'día' : 'días'}` : ''}</span></div>${w.en_curso ? `<div>Proyección de la semana<span>${pesos(w.ventas7)}</span></div>` : ''}${ajustar && Math.abs(w.k - 1) > 0.002 ? `<div>A precios de hoy<span>${pesos(w.real)}</span></div>` : ''}${prev ? `<div>Vs. semana anterior<span>${w.ix >= prev.ix ? '▲' : '▼'} ${fmtIx(Math.abs((w.ix - prev.ix) / prev.ix * 100))}%</span></div>` : ''}${w.mm != null ? `<div>Prom. móvil 4 sem.<span>${fmtIx(w.mm)}</span></div>` : ''}`); });
        r.addEventListener('mouseleave', ocultarTip); r.addEventListener('click', () => { lunes = vis[Number(r.dataset.w)].lunes; cargar(); }); });
    }

    function sumarDiasF(f, n) { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    function editarIpc(ipc) {
      const meses = []; { const d = new Date(D.hoy.slice(0, 7) + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 12); for (let k = 0; k < 13; k++) { meses.push(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() + 1); } }
      const de = (m) => ipc.find((x) => x.mes === m);
      const md = modal(`<h2>Inflación mensual (IPC INDEC)</h2><p class="muted">El índice se ajusta con la variación mensual del IPC nacional. El INDEC publica cada mes cerca del día 15; cuando salga, cargalo acá. Los meses sin dato se estiman con el último publicado.</p>
        <div class="tbl-wrap"><table><thead><tr><th>Mes</th><th class="num">Inflación %</th><th>Origen</th></tr></thead><tbody>${meses.reverse().map((m) => { const x = de(m); return `<tr><td>${mesNom(m)} ${m.slice(0, 4)}</td><td class="num"><input data-ipc="${m}" inputmode="decimal" style="width:90px;text-align:right" value="${x ? String(x.var_pct).replace('.', ',') : ''}" placeholder="—"></td><td><small class="muted">${x ? (x.fuente === 'MANUAL' ? 'cargado a mano' : 'INDEC') : 'sin dato'}</small></td></tr>`; }).join('')}</tbody></table></div>
        <div class="form-actions"><button class="btn sec" data-close>Cerrar</button></div>`);
      $$('[data-ipc]', md).forEach((inp) => (inp.onchange = async () => {
        try { await api('/api/ventas-semana/ipc', { method: 'PUT', body: { mes: inp.dataset.ipc, var_pct: inp.value.trim() === '' ? null : inp.value.trim() } });
          const v = inp.value.trim() === '' ? null : Number(inp.value.replace(',', '.')); const i = D.ipc.findIndex((x) => x.mes === inp.dataset.ipc);
          if (v == null) { if (i >= 0) D.ipc.splice(i, 1); } else if (i >= 0) Object.assign(D.ipc[i], { var_pct: v, fuente: 'MANUAL' }); else D.ipc.push({ mes: inp.dataset.ipc, var_pct: v, fuente: 'MANUAL' });
          toast('Guardado'); pintarIndice(); ipc = D.ipc; } catch (e) { toast(e.message, true); } }));
    }

    // ---------- Punto de equilibrio (6 meses) ----------
    const VS_MESL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    const mesNom = (m, corto) => { const n = VS_MESL[Number(m.slice(5, 7)) - 1]; return corto ? n.slice(0, 3) : n; };
    function pintarEquilibrio() {
      const el = $('#vs-pe'), E = D.equilibrio; if (!E) { el.innerHTML = ''; return; }
      const sel = sucsSel();
      const meses = E.meses.map((mm) => { const o = { ...mm, ventas: 0, variable: 0, fijo: 0, dias_con_ventas: 0 }; for (const sx of sel) { const p = mm.porSuc[sx.id]; if (p) { o.ventas += p.ventas; o.variable += p.variable; o.fijo += p.fijo; o.dias_con_ventas += p.dias_con_ventas; } } return o; });
      const extra = sel.reduce((a, sx) => a + (E.fijos_extra[sx.id] || 0), 0);
      const comp = meses.filter((mm) => !mm.en_curso && mm.ventas > 0), conGastos = comp.filter((mm) => mm.variable + mm.fijo > 0);
      if (!comp.length) { el.innerHTML = '<div class="bv-vacio">Todavía no hay un mes completo con ventas importadas. Los últimos 6 meses se traen solos de Fudo al actualizar la app.</div>'; return; }
      if (!conGastos.length) { el.innerHTML = '<div class="bv-vacio">Todavía no hay gastos de Fudo importados para calcular el punto de equilibrio. Se traen solos junto con las ventas (también con ⬇ Importar ventas).</div>'; return; }
      const ventas6 = conGastos.reduce((a, mm) => a + mm.ventas, 0), var6 = conGastos.reduce((a, mm) => a + mm.variable, 0);
      const ratio = ventas6 ? var6 / ventas6 : 0, fijosMes = conGastos.reduce((a, mm) => a + mm.fijo, 0) / conGastos.length + extra;
      const margen = 1 - ratio, pe = margen > 0 ? fijosMes / margen : null;
      const promVentas = comp.reduce((a, mm) => a + mm.ventas, 0) / comp.length;
      const cur = meses.find((mm) => mm.en_curso); if (cur) cur.proy = cur.ventas / cur.dias_corridos * cur.dias_mes;
      const filas = meses.filter((mm) => mm.ventas > 0 || mm.en_curso);
      el.innerHTML = `<div class="co-tiles vs-tiles vs-pe-t">
          <div class="co-tile"><small>Punto de equilibrio</small><b>${pe ? pesos(pe) : '—'}</b><em class="neutro">${pe ? `por mes · ${pesos(pe / 30)} por día` : 'el costo variable supera las ventas'}</em></div>
          <div class="co-tile"><small>Venta promedio por mes</small><b>${pesos(promVentas)}</b>${pe ? `<em class="${promVentas >= pe ? 'sube' : 'baja'}">${promVentas >= pe ? '▲' : '▼'} ${Math.abs(Math.round((promVentas - pe) / pe * 100))}% ${promVentas >= pe ? 'arriba' : 'abajo'} del equilibrio</em>` : ''}</div>
          <div class="co-tile"><small>Gastos fijos por mes</small><b>${pesos(fijosMes)}</b>${extra ? `<em class="neutro">incluye ${pesos(extra)} fuera de Fudo</em>` : '<em class="neutro">según Fudo</em>'}</div>
          <div class="co-tile"><small>Mercadería (costo variable)</small><b>${Math.round(ratio * 100)}%</b><em class="neutro">de las ventas · margen ${Math.round(margen * 100)}%</em></div></div>
        <div id="vs-pe-g" class="mt"></div>
        <div class="tbl-wrap mt"><table class="vs-tbl"><thead><tr><th>Mes</th><th class="num">Ventas</th><th class="num">Mercadería</th><th class="num">Gastos fijos</th><th class="num">Resultado</th><th class="num">Vs. equilibrio</th></tr></thead><tbody>
        ${filas.map((mm) => { const v = mm.en_curso ? mm.proy : mm.ventas, fij = mm.en_curso ? fijosMes : mm.fijo + extra, vari = mm.en_curso ? v * ratio : mm.variable, res = v - vari - fij;
          return `<tr class="${mm.en_curso ? 'hoy' : ''}"><td>${mesNom(mm.mes)} ${mm.mes.slice(0, 4)}${mm.en_curso ? ` <small class="muted">(en curso, proyectado con ${mm.dias_corridos} días)</small>` : ''}</td><td class="num">${pesos(v)}</td><td class="num">${pesos(vari)}</td><td class="num">${pesos(fij)}</td>
            <td class="num ${res >= 0 ? 'vs-pos' : 'vs-neg'}"><b>${res >= 0 ? '' : '−'}${pesos(Math.abs(res))}</b></td><td class="num">${pe ? `${v >= pe ? '✅ +' : '⚠️ −'}${Math.abs(Math.round((v - pe) / pe * 100))}%` : '—'}</td></tr>`; }).join('')}</tbody></table></div>
        <p class="muted vs-nota">Mercadería = gastos de Fudo de compras (categoría financiera de compras); gastos fijos = el resto (sueldos, servicios, alquiler…) más lo que cargues en ⚙ Gastos. El mes en curso se proyecta con los días que van.</p>`;
      // gráfico: ventas por mes contra la línea de equilibrio
      const g = $('#vs-pe-g'), angosto = (g.clientWidth || 760) < 560, W = angosto ? Math.max(320, g.clientWidth) : 760, H = 230, m = { l: angosto ? 44 : 64, r: 10, t: 22, b: 30 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
      const vals = filas.map((mm) => (mm.en_curso ? mm.proy : mm.ventas)); const max = Math.max(pe || 0, ...vals) * 1.1;
      const paso = (() => { const crudo = max / 4, p10 = 10 ** Math.floor(Math.log10(crudo)); return [1, 2, 2.5, 5, 10].map((k) => k * p10).find((k) => k >= crudo); })();
      const tope = Math.ceil(max / paso) * paso, Y = (v) => m.t + ph - v / tope * ph, bw = Math.min(64, pw / filas.length * 0.56);
      let svg = `<svg viewBox="0 0 ${W} ${H}" class="vs-svg" role="img" aria-label="Ventas por mes y punto de equilibrio">`;
      for (let v = 0; v <= tope + 1; v += paso) svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="${v ? 'vs-grid' : 'vs-base'}"/><text x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end" class="vs-ax">${angosto ? pesosK(v).replace('$ ', '') : pesosK(v)}</text>`;
      filas.forEach((mm, i) => { const cx = m.l + pw / filas.length * (i + 0.5), v = mm.en_curso ? mm.proy : mm.ventas, y = Y(v), h = Y(0) - y, r = Math.min(4, h / 2);
        svg += `<path d="M${cx - bw / 2},${Y(0)} V${y + r} Q${cx - bw / 2},${y} ${cx - bw / 2 + r},${y} H${cx + bw / 2 - r} Q${cx + bw / 2},${y} ${cx + bw / 2},${y + r} V${Y(0)} Z" class="vs-pe-bar ${mm.en_curso ? 'proy' : ''}"/>`;
        if (pe) svg += `<text x="${cx}" y="${y - 6}" text-anchor="middle" class="vs-tot">${v >= pe ? '+' : '−'}${Math.abs(Math.round((v - pe) / pe * 100))}%</text>`;
        svg += `<text x="${cx}" y="${H - 9}" text-anchor="middle" class="vs-ax">${mesNom(mm.mes, true)}${mm.en_curso ? '*' : ''}</text>`; });
      if (pe) svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(pe)}" y2="${Y(pe)}" class="vs-pe-linea"/><text x="${m.l + 6}" y="${Y(pe) - 7}" class="vs-pe-lbl">Equilibrio ${pesosK(pe)}</text>`;
      g.innerHTML = svg + '</svg>';
    }
    async function configGastos() {
      const E = D.equilibrio; const TIPOS_G = [['VARIABLE', 'Mercadería (variable)'], ['FIJO', 'Gasto fijo'], ['NO', 'No cuenta']];
      const md = modal(`<h2>⚙ Gastos para el punto de equilibrio</h2>
        <p class="sub" style="margin-top:-6px">Las categorías de gastos de Fudo de los últimos 6 meses. La mercadería cuenta como costo variable y el resto como gasto fijo; las inversiones y retiros no cuentan. Cambiá las que no correspondan.</p>
        <h4 style="margin:4px 0 6px">Gastos fijos que no se cargan en Fudo (por mes)</h4>
        <div class="row">${D.sucursales.map((sx) => `<div class="f"><label>${esc(sx.nombre)}</label><input type="number" min="0" step="1000" data-fx="${sx.id}" value="${Math.round(E.fijos_extra[sx.id] || 0)}" placeholder="Alquiler, contador, impuestos…"></div>`).join('')}<div class="f" style="align-self:flex-end"><button class="btn sec" id="pe-fx">Guardar</button></div></div>
        <h4 style="margin:16px 0 6px">Categorías de Fudo</h4>
        ${E.categorias.length ? `<div class="tbl-wrap"><table class="vs-tbl"><thead><tr><th>Categoría</th><th class="num">6 meses</th><th>Cuenta como</th></tr></thead><tbody>${E.categorias.map((c, i) => `<tr><td>${esc(c.categoria)}</td><td class="num">${pesos(c.monto)}</td><td><select data-gc="${i}">${TIPOS_G.map(([k, l]) => `<option value="${k}" ${(c.fijo || c.auto) === k ? 'selected' : ''}>${l}${!c.fijo && c.auto === k ? ' (automático)' : ''}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Todavía no hay gastos importados.</p>'}
        <div class="form-actions"><button class="btn sec" data-close>Listo</button></div>`, { wide: true });
      $$('select[data-gc]', md).forEach((sel) => (sel.onchange = async () => { const c = E.categorias[Number(sel.dataset.gc)];
        try { await api('/api/ventas-semana/equilibrio', { method: 'PUT', body: { categoria: c.categoria, tipo: sel.value } }); toast('Guardado'); cargar(); } catch (err) { toast(err.message, true); } }));
      $('#pe-fx', md).onclick = async () => { try { for (const inp of $$('[data-fx]', md)) await api('/api/ventas-semana/equilibrio', { method: 'PUT', body: { sucursal_id: Number(inp.dataset.fx), fijos_extra: Number(inp.value) || 0 } }); toast('Gastos fijos guardados'); cargar(); } catch (err) { toast(err.message, true); } };
    }
    function importar() {
      const hoy = D ? D.hoy : new Date().toISOString().slice(0, 10);
      const m = modal(`<h2>⬇ Importar ventas</h2>
        <div>
          <h4 style="margin:0 0 6px">Desde Fudo (los dos locales)</h4>
          <p class="muted" style="margin:0 0 10px">Trae los cobros de cada cuenta de Fudo${D && D.fudo.length ? ` (${D.fudo.map(esc).join(' y ')})` : ''} con su medio de pago, y los tickets de cada día. Si un día ya estaba importado, se reemplaza. Además se actualiza solo cada 6 horas con los últimos 3 días.</p>
          <div class="row"><div class="f"><label>Desde</label><input type="date" id="vi-d" value="${vsSumar(D ? D.lunes : hoy, -21)}" max="${hoy}"></div><div class="f"><label>Hasta</label><input type="date" id="vi-h" value="${hoy}" max="${hoy}"></div>
            <div class="f" style="align-self:flex-end"><button class="btn" id="vi-ok">Importar de Fudo</button></div></div>
          <div id="vi-res" class="mt"></div>
          <hr style="margin:18px 0;border:0;border-top:1px solid var(--line)">
          <h4 style="margin:0 0 6px">Desde un archivo CSV</h4>
          <p class="muted" style="margin:0 0 10px">Por ejemplo el reporte de cobros exportado de Fudo, guardado como CSV. Tiene que tener columnas de fecha, medio de pago y monto (una fila por cobro).</p>
          <div class="row"><div class="f"><label>Local</label><select id="vi-suc">${(D ? D.sucursales : []).map((sx) => `<option value="${sx.id}">${esc(sx.nombre)}</option>`).join('')}</select></div>
            <div class="f grow"><label>Archivo</label><input type="file" id="vi-f" accept=".csv,text/csv"></div></div>
          <div id="vi-res2" class="mt"></div>
        </div><div class="form-actions"><button class="btn sec" data-close>Cerrar</button></div>`, { wide: true });
      $('#vi-ok', m).onclick = async () => {
        const b = $('#vi-ok', m); b.disabled = true; b.textContent = 'Importando…'; $('#vi-res', m).innerHTML = '<p class="muted">Leyendo los cobros de Fudo… puede tardar un minuto.</p>';
        try {
          const r = await api('/api/ventas-semana/importar', { method: 'POST', body: { desde: $('#vi-d', m).value, hasta: $('#vi-h', m).value } });
          $('#vi-res', m).innerHTML = `<div class="vs-impres">${r.cuentas.map((c) => c.error ? `<p class="vs-err">⚠️ <b>${esc(c.cuenta)}</b>: ${esc(c.error)}</p>` : `<p>✅ <b>${esc(c.cuenta)}</b>: ${fmtN(c.cobros)} cobros en ${c.dias} días · ${pesos(c.total)}${c.sin_detalle ? ' <span class="muted">(Fudo no dejó leer los medios de pago: se cargó el total por día)</span>' : ''}</p>`).join('')}</div>`;
          toast('Ventas importadas'); cargar();
        } catch (err) { $('#vi-res', m).innerHTML = `<p class="vs-err">⚠️ ${esc(err.message)}</p>`; }
        b.disabled = false; b.textContent = 'Importar de Fudo';
      };
      $('#vi-f', m).onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return; $('#vi-res2', m).innerHTML = '<p class="muted">Leyendo el archivo…</p>';
        try { const texto = await f.text(); const r = await api('/api/ventas-semana/csv', { method: 'POST', body: { sucursal_id: Number($('#vi-suc', m).value), texto } });
          $('#vi-res2', m).innerHTML = `<p>✅ ${fmtN(r.filas)} cobros del ${vsDia(r.desde)} al ${vsDia(r.hasta)} · ${pesos(r.total)}${r.descartadas ? ` <span class="muted">(${r.descartadas} filas sin fecha o monto quedaron afuera)</span>` : ''}</p>`; toast('Archivo importado'); cargar(); }
        catch (err) { $('#vi-res2', m).innerHTML = `<p class="vs-err">⚠️ ${esc(err.message)}</p>`; }
        e.target.value = '';
      };
    }

    async function medios() {
      let M; try { M = await api('/api/ventas-semana/medios'); } catch (err) { return toast(err.message, true); }
      const m = modal(`<h2>⚙ Medios de pago y tipo de cobro</h2>
        <p class="sub" style="margin-top:-6px">Cada medio de pago de Fudo se agrupa solo en un tipo de cobro según su nombre. Si alguno quedó mal (por ejemplo un posnet o un nombre con error de tipeo), elegí acá su tipo: se aplica a todas las semanas.</p>
        ${M.medios.length ? `<div class="tbl-wrap"><table class="vs-tbl"><thead><tr><th>Medio de pago</th><th class="num">Importado</th><th>Tipo de cobro</th></tr></thead><tbody>${M.medios.map((x, i) => `<tr><td>${esc(x.medio)}</td><td class="num">${pesos(x.monto)}</td>
          <td><select data-i="${i}">${M.tipos.map((t) => `<option value="${t.k}" ${(x.fijo || x.auto) === t.k ? 'selected' : ''}>${esc(t.lbl)}${!x.fijo && x.auto === t.k ? ' (automático)' : ''}</option>`).join('')}</select>${x.fijo ? ' <button class="btn ghost sm" data-r="' + i + '" title="Volver al automático">↺</button>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Todavía no hay ventas importadas.</p>'}
        <div class="form-actions"><button class="btn sec" data-close>Listo</button></div>`, { wide: true });
      $$('select[data-i]', m).forEach((sel) => (sel.onchange = async () => { const x = M.medios[Number(sel.dataset.i)];
        try { await api('/api/ventas-semana/medios', { method: 'PUT', body: { medio: x.medio, tipo: sel.value } }); toast(`${x.medio}: ${sel.selectedOptions[0].textContent.replace(' (automático)', '')}`); cargar(); } catch (err) { toast(err.message, true); } }));
      $$('button[data-r]', m).forEach((b) => (b.onclick = async () => { const x = M.medios[Number(b.dataset.r)]; try { await api('/api/ventas-semana/medios', { method: 'PUT', body: { medio: x.medio, tipo: null } }); await cargar(); closeModal(); medios(); } catch (err) { toast(err.message, true); } }));
    }
    $('#vs-med').onclick = medios;
    $('#vs-pe-cfg').onclick = () => { if (D) configGastos(); };
    $('#vs-ant').onclick = () => { lunes = vsSumar(lunes, -7); cargar(); };
    $('#vs-sig').onclick = () => { lunes = vsSumar(lunes, 7); cargar(); };
    $('#vs-hoy').onclick = () => { lunes = null; cargar(); };
    $('#vs-imp').onclick = importar;
    let rzT; window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { if (D && location.hash.startsWith('#/ventas-semana') && $('#vs-graf')) pintar(); }, 200); });
    await cargar();
  };

  VIEWS.costos = async (main) => {
    const sucs = await sucursalesLista();
    const sucsVis = S.user.sucursales ? sucs.filter((x) => S.user.sucursales.includes(x.id)) : sucs;
    const CK = 'vinilo_costos';
    let pref = {}; try { pref = JSON.parse(localStorage.getItem(CK) || '{}') || {}; } catch (_) { /* nada */ }
    let suc = sucsVis.some((x) => x.id === pref.suc) ? pref.suc : (sucsVis[0] || {}).id || null;
    let tab = pref.tab === 'ING' ? 'ING' : 'PROD', datos = null;
    const logoS = (nombre) => `<img class="ps-suc-logo" src="${/galp/i.test(nombre || '') ? '/logo.png' : '/gato.png'}" alt="">`;
    main.innerHTML = `<h1>Costos</h1>
      <p class="sub">El costo de cada ingrediente (con su merma) arma la ficha de cada producto; contra el precio de venta de cada local da el costo % y el margen.</p>
      <div class="toolbar co-top">
        ${sucsVis.length ? `<div class="f"><label>Precios de</label><div class="co-suc"><span id="co-logo"></span><select id="co-suc">${sucsVis.map((x) => `<option value="${x.id}" ${x.id === suc ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></div></div>` : ''}
        <div class="f s"><label>Costo objetivo general</label><div class="co-obj"><input id="co-obj" type="number" min="1" max="99" step="0.5"> <span>%</span></div></div>
        <div class="spacer"></div>${puede('productos') ? '<button class="btn sec sm" id="co-cats">🎯 Objetivo por categoría</button>' : ''}
      </div>
      <div class="co-tiles" id="co-tiles"></div>
      <div class="pr-tabs"><button data-t="PROD">🍕 Productos <span id="co-nP"></span></button><button data-t="ING">🥫 Ingredientes <span id="co-nI"></span></button></div>
      <div class="toolbar"><div class="grow"><label>Buscar</label><input id="co-q" placeholder="Nombre o categoría…"></div>
        <div class="f"><label>Categoría</label><select id="co-cat"></select></div>
        <div class="f"><label>Mostrar</label><select id="co-est"></select></div></div>
      <div id="co-tbl"><p class="muted">Cargando…</p></div>`;
    const guardarPref = () => { try { localStorage.setItem(CK, JSON.stringify({ suc, tab })); } catch (_) { /* sin storage */ } };
    async function cargar() {
      datos = await api(`/api/costos${suc ? `?suc=${suc}` : ''}`);
      $('#co-obj').value = datos.objetivo;
      if ($('#co-logo')) $('#co-logo').innerHTML = logoS((sucsVis.find((x) => x.id === suc) || {}).nombre);
      armarFiltros(); pintar();
    }
    function armarFiltros() {
      const lista = tab === 'PROD' ? datos.productos : datos.ingredientes;
      const cats = [...new Set(lista.map((x) => (x.categoria ? x.categoria.split(' / ')[0] : '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
      const sel = $('#co-cat'), v = sel.value;
      sel.innerHTML = '<option value="">Todas</option>' + cats.map((c) => `<option ${c === v ? 'selected' : ''}>${esc(c)}</option>`).join('');
      const e = $('#co-est'), ev = e.value;
      e.innerHTML = tab === 'PROD'
        ? '<option value="">Todos</option><option value="sin">Sin costo</option><option value="sobre">Sobre el objetivo</option><option value="inc">Ficha incompleta</option><option value="sinp">Sin precio en este local</option>'
        : '<option value="">Todos</option><option value="sin">Sin costo</option><option value="uso">Usados en fichas</option><option value="manual">Cargados a mano</option>';
      if ([...e.options].some((o) => o.value === ev)) e.value = ev;
    }
    function tiles() {
      const P = datos.productos, I = datos.ingredientes;
      const con = P.filter((p) => p.costo != null), conP = con.filter((p) => p.pct != null);
      const sobre = conP.filter((p) => p.pct > p.objetivo).length;
      const med = conP.length ? conP.map((p) => p.pct).sort((a, b) => a - b)[Math.floor(conP.length / 2)] : null;
      $('#co-tiles').innerHTML = `
        <div class="co-tile"><small>Productos con costo</small><b>${fmtN(con.length)} <span>de ${fmtN(P.length)}</span></b></div>
        <div class="co-tile ${sobre ? 'mal' : ''}"><small>Sobre el objetivo</small><b>${fmtN(sobre)}</b></div>
        <div class="co-tile"><small>Costo % típico</small><b>${pctCo(med)}</b></div>
        <div class="co-tile ${I.some((i) => i.costo == null) ? 'med' : ''}"><small>Ingredientes sin costo</small><b>${fmtN(I.filter((i) => i.costo == null).length)} <span>de ${fmtN(I.length)}</span></b></div>`;
      $('#co-nP').textContent = P.length; $('#co-nI').textContent = I.length;
      $$('.pr-tabs [data-t]', main).forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    }
    function pintar() {
      tiles();
      const q = $('#co-q').value.trim().toLowerCase(), cat = $('#co-cat').value, est = $('#co-est').value;
      const filtro = (x) => (!q || `${x.nombre} ${x.categoria || ''} ${x.codigo}`.toLowerCase().includes(q)) && (!cat || (x.categoria || '').split(' / ')[0] === cat);
      if (tab === 'PROD') {
        const rows = datos.productos.filter(filtro).filter((p) => !est || (est === 'sin' && p.costo == null) || (est === 'sobre' && p.pct != null && p.pct > p.objetivo)
          || (est === 'inc' && p.faltan && p.faltan.length) || (est === 'sinp' && p.precio == null));
        $('#co-tbl').innerHTML = rows.length ? `<div class="tbl-wrap"><table class="co-t"><thead><tr><th>Producto</th><th class="num">Costo</th><th class="num">Precio</th><th>Costo %</th><th class="num">Margen</th><th class="num" title="Precio para llegar al costo objetivo">Sugerido</th><th></th></tr></thead><tbody>
          ${rows.map((p) => { const sem = semaforo(p.pct, p.objetivo); return `<tr data-p="${p.id}" class="co-fila">
            <td><b>${esc(p.nombre)}</b><small class="co-cat">${esc(p.categoria || 'Sin categoría')}</small></td>
            <td class="num">${p.costo == null ? '<span class="co-sin">Sin costo</span>' : `${pesosC(p.costo)} <span class="co-or">${ORIGEN_LBL[p.origen] || ''}</span>`}${p.faltan && p.faltan.length ? `<small class="co-falta" title="${esc(p.faltan.join(', '))}">⚠ falta costo de ${p.faltan.length}</small>` : ''}</td>
            <td class="num">${p.precio == null ? '<span class="muted">—</span>' : pesosC(p.precio)}</td>
            <td>${p.pct == null ? '<span class="muted">—</span>' : `<span class="co-pct ${sem}"><i style="width:${Math.min(100, (p.pct / Math.max(p.objetivo * 2, 1)) * 100)}%"></i><b>${pctCo(p.pct)}</b></span><small class="co-cat">objetivo ${pctCo(p.objetivo)}</small>`}</td>
            <td class="num">${p.margen == null ? '—' : pesosC(Math.round(p.margen))}</td>
            <td class="num">${p.sugerido == null ? '—' : `<span class="${p.precio != null && p.sugerido > p.precio ? 'co-sube' : 'muted'}">${pesosC(p.sugerido)}</span>`}</td>
            <td class="num"><button class="btn ghost sm" data-ficha="${p.id}">${p.origen === 'FICHA' ? 'Ficha' : p.costo == null ? 'Cargar costo' : 'Ver'}</button></td></tr>`; }).join('')}
          </tbody></table></div><p class="stock-hint">Precio de venta con IVA del local elegido; el costo % se calcula sobre el precio sin IVA. 🟢 hasta el objetivo · 🟡 hasta 15 % arriba · 🔴 más arriba.</p>`
          : '<div class="card empty">No hay productos con esos filtros.</div>';
        $$('.co-fila', main).forEach((tr) => (tr.onclick = (e) => { if (e.target.closest('a')) return; fichaCosto(Number(tr.dataset.p), suc, cargar); }));
      } else {
        const rows = datos.ingredientes.filter(filtro).filter((i) => !est || (est === 'sin' && i.costo == null) || (est === 'uso' && i.usado_en) || (est === 'manual' && i.costo_manual));
        $('#co-tbl').innerHTML = rows.length ? `<div class="tbl-wrap"><table class="co-t"><thead><tr><th>Ingrediente</th><th>Unidad</th><th>Costo por unidad</th><th>Merma</th><th class="num">Costo real</th><th class="num">En fichas</th><th>Último cambio</th></tr></thead><tbody>
          ${rows.map((i) => `<tr data-i="${i.id}">
            <td><b>${esc(i.nombre)}</b><small class="co-cat">${esc(i.categoria || 'Sin categoría')}${i.fudo ? ` · ${i.costo_manual ? 'cargado a mano' : 'de Fudo'}` : ''}</small></td>
            <td>${esc(i.unidad || '')}</td>
            <td><div class="co-in"><span>$</span><input data-k="costo" type="number" min="0" step="0.01" value="${i.costo ?? ''}" placeholder="Sin costo" aria-label="Costo de ${esc(i.nombre)}"></div></td>
            <td><div class="co-in s"><input data-k="merma_pct" type="number" min="0" max="94" step="0.5" value="${i.merma_pct || 0}" aria-label="Merma de ${esc(i.nombre)}"><span>%</span></div></td>
            <td class="num">${pesosC(i.costo_efectivo)}</td>
            <td class="num">${i.usado_en ? fmtN(i.usado_en) : '<span class="muted">—</span>'}</td>
            <td>${i.cambio_en ? `<small>${fmtFecha(i.cambio_en)}</small>` : '<span class="muted">—</span>'}${i.variacion ? ` <span class="co-var ${i.variacion > 0 ? 'sube' : 'baja'}">${i.variacion > 0 ? '▲' : '▼'} ${pctCo(Math.abs(i.variacion))}</span>` : ''}
              ${i.fudo && i.costo_manual ? `<button class="btn ghost sm" data-fudo="${i.id}" title="Volver a tomar el costo de Fudo en la próxima sincronización">↺ Fudo</button>` : ''}</td></tr>`).join('')}
          </tbody></table></div><p class="stock-hint">Se guarda al salir de cada casillero. El costo real (costo ÷ (1 − merma)) es el que usan las fichas de los productos.</p>`
          : '<div class="card empty">No hay ingredientes con esos filtros.</div>';
        $$('#co-tbl input[data-k]', main).forEach((inp) => (inp.onchange = async () => {
          const tr = inp.closest('tr'), id = Number(tr.dataset.i);
          const body = {}; body[inp.dataset.k] = inp.value === '' && inp.dataset.k === 'costo' ? null : inp.value;
          try { await api(`/api/costos/ingrediente/${id}`, { method: 'PUT', body }); toast('Guardado'); const y = window.scrollY; await cargar(); window.scrollTo(0, y); } catch (err) { toast(err.message, true); }
        }));
        $$('[data-fudo]', main).forEach((b) => (b.onclick = async () => { try { await api(`/api/costos/ingrediente/${b.dataset.fudo}/fudo`, { method: 'POST' }); toast('En la próxima sincronización se toma el costo de Fudo'); cargar(); } catch (err) { toast(err.message, true); } }));
      }
    }
    if ($('#co-suc')) $('#co-suc').onchange = () => { suc = Number($('#co-suc').value); guardarPref(); cargar(); };
    $('#co-obj').onchange = async () => { try { await api('/api/costos/objetivo', { method: 'PUT', body: { objetivo: $('#co-obj').value } }); toast('Objetivo guardado'); cargar(); } catch (err) { toast(err.message, true); } };
    if ($('#co-cats')) $('#co-cats').onclick = () => gestorCategorias('PRODUCTO', cargar);
    $$('.pr-tabs [data-t]', main).forEach((b) => (b.onclick = () => { tab = b.dataset.t; guardarPref(); $('#co-cat').value = ''; $('#co-est').value = ''; armarFiltros(); pintar(); }));
    ['#co-q', '#co-cat', '#co-est'].forEach((x) => $(x).addEventListener('input', pintar));
    await cargar();
    const pid = Number((location.hash.match(/[?&]p=(\d+)/) || [])[1]);
    if (pid) fichaCosto(pid, suc, cargar);
  };

  // Ficha de costo de un producto (ingredientes y cantidades) o costo fijo
  async function fichaCosto(id, suc, alGuardar) {
    const d = await api(`/api/costos/producto/${id}`);
    const pr = d.producto;
    if (pr.tipo === 'INGREDIENTE') return toast('Es un ingrediente: su costo se carga en la pestaña Ingredientes', true);
    let modo = pr.modo === 'FIJO' || (!d.ficha && !d.receta && pr.costo_fijo != null) ? 'FIJO' : 'FICHA';
    let items = (d.ficha ? d.ficha.items : []).map((x) => ({ ...x }));
    const insPor = new Map(d.insumos.map((x) => [x.id, x]));
    const etiqueta = (x) => `${x.nombre}${x.tipo === 'INGREDIENTE' ? '' : ' (producto)'} · ${x.unidad || 'UN'}`;
    const m = modal(`<h2>Costo · ${esc(pr.nombre)}</h2><p class="sub" style="margin-top:-6px">${esc(pr.categoria || 'Sin categoría')} · IVA ${fmtN(pr.iva)} % · objetivo ${pctCo(d.objetivo)}</p>
      <div class="co-modo"><label><input type="radio" name="modo" value="FICHA" ${modo === 'FICHA' ? 'checked' : ''}> <b>Por ficha</b><small>Se arma con ingredientes y cantidades</small></label>
        <label><input type="radio" name="modo" value="FIJO" ${modo === 'FIJO' ? 'checked' : ''}> <b>Costo fijo</b><small>Lo comprás hecho (cerveza, vino, gaseosa…)</small></label></div>
      <div class="co-ficha-cuerpo">
        <div id="co-f-ficha">
          <div class="row"><div class="f s"><label>Rinde (unidades o porciones)</label><input id="cf-rinde" type="number" min="0.01" step="0.01" value="${d.ficha ? d.ficha.rinde : 1}"></div>
            <div class="f s"><label>Otros costos por unidad ($)</label><input id="cf-extra" type="number" min="0" step="0.01" value="${d.ficha ? d.ficha.extra : 0}" title="Packaging, caja de delivery, gas…"></div></div>
          <div class="tbl-wrap mt"><table class="co-t"><thead><tr><th>Insumo</th><th>Cantidad</th><th class="num">Costo unit.</th><th class="num">Subtotal</th><th></th></tr></thead><tbody id="cf-items"></tbody></table></div>
          <div class="co-add"><input id="cf-ins" list="cf-lista" placeholder="Agregar ingrediente o producto…" autocomplete="off"><input id="cf-cant" type="number" min="0" step="0.001" placeholder="Cantidad"><button class="btn sec sm" id="cf-agregar" type="button">Agregar</button>
            <datalist id="cf-lista">${d.insumos.map((x) => `<option value="${esc(etiqueta(x))}">`).join('')}</datalist></div>
          <p class="stock-hint">La cantidad va en la unidad del insumo (p. ej. 0,25 KG) y es para toda la ficha; el costo por unidad es el total ÷ lo que rinde, más otros costos.</p>
          ${d.receta && !items.length ? '<button class="btn ghost sm" id="cf-copiar" type="button">📋 Copiar los insumos de la receta de producción</button>' : ''}
        </div>
        <div id="co-f-fijo"><div class="f s"><label>Costo por unidad ($, sin IVA)</label><input id="cf-fijo" type="number" min="0" step="0.01" value="${pr.costo_fijo ?? ''}"></div>
          ${d.historial.length ? `<p class="stock-hint mt">Cambios: ${d.historial.slice(0, 4).map((h) => `${fmtFecha(h.fecha)} ${pesosC(h.costo_antes)} → ${pesosC(h.costo)}${h.usuario ? ` (${esc(h.usuario)})` : h.origen === 'FUDO' ? ' (Fudo)' : ''}`).join(' · ')}</p>` : ''}</div>
        <div class="co-res" id="cf-res"></div>
      </div>
      <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="cf-guardar">Guardar</button></div>`, { wide: true });
    const costoActual = () => {
      if (modo === 'FIJO') { const v = $('#cf-fijo', m).value; return v === '' ? null : Number(v); }
      if (!items.length) return null;
      const rinde = Number($('#cf-rinde', m).value) || 1, extra = Number($('#cf-extra', m).value) || 0;
      return Math.round((items.reduce((a, x) => a + (x.costo_unit || 0) * x.cantidad, 0) / rinde + extra) * 100) / 100;
    };
    const pintar = () => {
      $('#co-f-ficha', m).hidden = modo !== 'FICHA'; $('#co-f-fijo', m).hidden = modo !== 'FIJO';
      $('#cf-items', m).innerHTML = items.length ? items.map((x, k) => `<tr><td>${esc(x.nombre)} <small class="co-cat">${x.tipo === 'INGREDIENTE' ? '' : 'producto'}</small></td>
        <td><div class="co-in s"><input data-k="${k}" type="number" min="0" step="0.001" value="${x.cantidad}"><span>${esc(x.unidad || 'UN')}</span></div></td>
        <td class="num">${x.costo_unit == null ? '<span class="co-sin">sin costo</span>' : pesosC(x.costo_unit)}</td><td class="num">${x.costo_unit == null ? '—' : pesosC(Math.round(x.costo_unit * x.cantidad * 100) / 100)}</td>
        <td class="num"><button class="btn ghost sm" data-q="${k}" type="button" title="Quitar">✕</button></td></tr>`).join('') : '<tr><td colspan="5" class="muted" style="text-align:center;padding:14px">Agregá los ingredientes de la receta.</td></tr>';
      $$('#cf-items [data-k]', m).forEach((i) => (i.oninput = () => { items[Number(i.dataset.k)].cantidad = Number(i.value) || 0; resumen(); }));
      $$('#cf-items [data-q]', m).forEach((b) => (b.onclick = () => { items.splice(Number(b.dataset.q), 1); pintar(); }));
      resumen();
    };
    const resumen = () => {
      const c = costoActual(), faltan = modo === 'FICHA' ? items.filter((x) => x.costo_unit == null).map((x) => x.nombre) : [];
      $('#cf-res', m).innerHTML = `<div class="co-total"><small>Costo por unidad</small><b>${pesosC(c)}</b>${faltan.length ? `<span class="co-falta">⚠ sin costo: ${esc(faltan.join(', '))}</span>` : ''}</div>
        ${d.precios.length ? `<table class="co-t co-precios"><thead><tr><th>Local</th><th class="num">Precio</th><th>Costo %</th><th class="num">Margen</th><th class="num">Sugerido</th></tr></thead><tbody>${d.precios.map((x) => {
          const pct = c != null && x.neto ? Math.round((c / x.neto) * 1000) / 10 : null, sem = semaforo(pct, d.objetivo);
          const sug = c != null ? Math.ceil((c / (d.objetivo / 100)) * (1 + pr.iva / 100) / 100) * 100 : null;
          return `<tr class="${x.sucursal_id === suc ? 'act' : ''}"><td>${esc(x.sucursal)}</td><td class="num">${x.precio == null ? '<span class="muted">sin precio</span>' : pesosC(x.precio)}</td>
            <td>${pct == null ? '—' : `<span class="co-pct ${sem}"><i style="width:${Math.min(100, (pct / Math.max(d.objetivo * 2, 1)) * 100)}%"></i><b>${pctCo(pct)}</b></span>`}</td>
            <td class="num">${pct == null ? '—' : pesosC(Math.round(x.neto - c))}</td><td class="num">${sug == null ? '—' : pesosC(sug)}</td></tr>`; }).join('')}</tbody></table>` : '<p class="muted">Este producto no tiene precio de venta cargado.</p>'}`;
    };
    $$('[name=modo]', m).forEach((r) => (r.onchange = () => { modo = r.value; pintar(); }));
    ['#cf-rinde', '#cf-extra', '#cf-fijo'].forEach((x) => ($(x, m).oninput = resumen));
    const agregar = () => {
      const txt = $('#cf-ins', m).value.trim(), cant = Number($('#cf-cant', m).value);
      const ins = d.insumos.find((x) => etiqueta(x) === txt) || d.insumos.find((x) => x.nombre.toLowerCase() === txt.toLowerCase());
      if (!ins) return toast('Elegí un insumo de la lista', true);
      if (!(cant > 0)) return toast('Poné la cantidad', true);
      if (items.some((x) => x.insumo_id === ins.id)) return toast('Ese insumo ya está en la ficha', true);
      items.push({ insumo_id: ins.id, nombre: ins.nombre, unidad: ins.unidad, tipo: ins.tipo, cantidad: cant, costo_unit: ins.costo_unit });
      $('#cf-ins', m).value = ''; $('#cf-cant', m).value = ''; $('#cf-ins', m).focus(); pintar();
    };
    $('#cf-agregar', m).onclick = agregar;
    $('#cf-cant', m).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } };
    $('#cf-ins', m).onchange = () => { if ($('#cf-ins', m).value) $('#cf-cant', m).focus(); };
    if ($('#cf-copiar', m)) $('#cf-copiar', m).onclick = () => {
      items = d.receta.items.map((x) => ({ ...x, costo_unit: (insPor.get(x.insumo_id) || {}).costo_unit ?? x.costo_unit }));
      $('#cf-rinde', m).value = d.receta.rinde; $('#cf-copiar', m).remove(); pintar();
    };
    $('#cf-guardar', m).onclick = async () => {
      const body = modo === 'FIJO' ? { modo: 'FIJO', costo: $('#cf-fijo', m).value } : { modo: 'AUTO', rinde: $('#cf-rinde', m).value, extra: $('#cf-extra', m).value, items: items.map((x) => ({ insumo_id: x.insumo_id, cantidad: x.cantidad })) };
      if (modo === 'FIJO' && body.costo === '') return toast('Poné el costo por unidad', true);
      try { await api(`/api/costos/producto/${id}`, { method: 'PUT', body }); closeModal(); toast('Costo guardado'); if (alGuardar) { const y = window.scrollY; await alGuardar(); window.scrollTo(0, y); } } catch (err) { toast(err.message, true); }
    };
    pintar();
  }

  // ---------- Categorías y subcategorías (por tipo: productos o ingredientes) ----------
  async function gestorCategorias(tipo, alCerrar) {
    let abierto = null, cambio = false;
    const m = modal('<p class="muted">Cargando…</p>', { wide: true });
    const cerrar = () => { closeModal(); if (cambio && alCerrar) alCerrar(); };
    async function pintar() {
      const { categorias: cs } = await api(`/api/categorias?tipo=${tipo}`);
      const pal = tipo === 'INGREDIENTE' ? 'ingredientes' : 'productos';
      const fila = (c, padre) => {
        const ed = abierto === c.id;
        const objetivo = tipo === 'PRODUCTO' ? `<span class="gc-obj" title="Costo objetivo">${c.objetivo_costo != null ? `🎯 ${fmtN(c.objetivo_costo)} %` : ''}</span>` : '';
        if (ed) {
          return `<form class="gc-fila gc-ed ${padre ? 'sub' : ''}" data-id="${c.id}">
            <input name="nombre" value="${esc(c.nombre)}" maxlength="60" required aria-label="Nombre">
            ${padre ? `<select name="padre_id" aria-label="Categoría">${cs.map((x) => `<option value="${x.id}" ${x.id === padre.id ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}<option value="">— Pasar a categoría principal —</option></select>` : ''}
            ${tipo === 'PRODUCTO' ? `<label class="gc-o">Costo objetivo <input name="objetivo_costo" type="number" min="1" max="99" step="0.5" value="${c.objetivo_costo ?? ''}" placeholder="${padre ? 'el de la categoría' : 'el general'}"> %</label>` : ''}
            <span class="spacer"></span><button type="button" class="btn ghost sm" data-cancel>Cancelar</button><button class="btn sm">Guardar</button></form>`;
        }
        return `<div class="gc-fila ${padre ? 'sub' : ''}"><span class="gc-nom">${padre ? '↳ ' : ''}<b>${esc(c.nombre)}</b> <span class="muted">${fmtN(padre ? c.productos : c.total)} ${pal}</span></span>${objetivo}
          <span class="spacer"></span>${!padre ? `<button class="btn ghost sm" data-addsub="${c.id}">+ Subcategoría</button>` : ''}<button class="btn ghost sm" data-ed="${c.id}">Editar</button><button class="btn ghost sm" data-del="${c.id}" title="Borrar">🗑</button></div>`;
      };
      m.innerHTML = `<h2>Categorías de ${pal}</h2>
        <p class="sub" style="margin-top:-4px">Dos niveles: categoría y subcategoría. Al renombrar o mover, los ${pal} pasan solos.${tipo === 'PRODUCTO' ? ' El costo objetivo se usa en Costos (si una subcategoría no tiene, toma el de su categoría y si no, el general).' : ''}</p>
        <form class="gc-nueva" id="gc-nueva"><input name="nombre" placeholder="Nueva categoría…" maxlength="60" required><button class="btn sm">+ Agregar</button></form>
        <div class="gc-lista">${cs.length ? cs.map((c) => `<div class="gc-grupo">${fila(c)}${c.subs.map((x) => fila(x, c)).join('')}
          ${abierto === `n${c.id}` ? `<form class="gc-fila gc-ed sub" data-nuevasub="${c.id}"><input name="nombre" placeholder="Nombre de la subcategoría" maxlength="60" required autofocus><span class="spacer"></span><button type="button" class="btn ghost sm" data-cancel>Cancelar</button><button class="btn sm">Agregar</button></form>` : ''}</div>`).join('') : '<p class="muted">Todavía no hay categorías.</p>'}</div>
        <p class="stock-hint" style="margin-top:12px">Los ${pal} vinculados a Fudo toman la categoría que tienen en Fudo en cada sincronización; si renombrás una categoría acá, lo que llegue de Fudo con el nombre viejo se guarda con el nuevo.</p>
        <div class="form-actions"><button class="btn" id="gc-listo">Listo</button></div>`;
      $('#gc-listo', m).onclick = cerrar;
      $('#gc-nueva', m).onsubmit = async (e) => { e.preventDefault(); try { await api('/api/categorias', { method: 'POST', body: { tipo, nombre: e.target.nombre.value } }); cambio = true; toast('Categoría creada'); pintar(); } catch (err) { toast(err.message, true); } };
      $$('[data-ed]', m).forEach((b) => (b.onclick = () => { abierto = Number(b.dataset.ed); pintar(); }));
      $$('[data-addsub]', m).forEach((b) => (b.onclick = () => { abierto = `n${b.dataset.addsub}`; pintar(); }));
      $$('[data-cancel]', m).forEach((b) => (b.onclick = () => { abierto = null; pintar(); }));
      $$('form[data-id]', m).forEach((f) => (f.onsubmit = async (e) => {
        e.preventDefault();
        const body = { nombre: f.nombre.value };
        if (f.padre_id) body.padre_id = f.padre_id.value ? Number(f.padre_id.value) : null;
        if (f.objetivo_costo) body.objetivo_costo = f.objetivo_costo.value;
        try { const r = await api(`/api/categorias/${f.dataset.id}`, { method: 'PUT', body }); cambio = true; abierto = null; toast(r.productos ? `Guardado · ${r.productos} ${pal} actualizados` : 'Guardado'); pintar(); } catch (err) { toast(err.message, true); }
      }));
      $$('form[data-nuevasub]', m).forEach((f) => (f.onsubmit = async (e) => {
        e.preventDefault();
        try { await api('/api/categorias', { method: 'POST', body: { tipo, nombre: f.nombre.value, padre_id: Number(f.dataset.nuevasub) } }); cambio = true; abierto = null; toast('Subcategoría creada'); pintar(); } catch (err) { toast(err.message, true); }
      }));
      $$('[data-del]', m).forEach((b) => (b.onclick = async () => {
        const id = Number(b.dataset.del);
        const padre = cs.find((c) => c.id === id), hija = !padre && cs.map((c) => [c, c.subs.find((x) => x.id === id)]).find(([, x]) => x);
        if (padre && padre.subs.length) return toast('Primero borrá o mové sus subcategorías', true);
        const c = padre || hija[1], cant = padre ? padre.total : c.productos;
        let mover = null;
        if (cant) {
          const opciones = cs.flatMap((x) => [x.id !== id ? `<option value="${x.id}">${esc(x.nombre)}</option>` : '', ...x.subs.filter((y) => y.id !== id).map((y) => `<option value="${y.id}">${esc(x.nombre)} / ${esc(y.nombre)}</option>`)]).join('');
          const r = await new Promise((res) => {
            m.innerHTML = `<h2>Borrar “${esc(c.nombre)}”</h2><p>Tiene <b>${fmtN(cant)} ${cant === 1 ? pal.slice(0, -1) : pal}</b>. ¿A qué categoría los pasamos?</p>
              <select id="gc-dest">${hija ? `<option value="">${esc(hija[0].nombre)} (la categoría de arriba)</option>` : '<option value="">Sin categoría</option>'}${opciones}</select>
              <div class="form-actions"><button class="btn sec" id="gc-no">Cancelar</button><button class="btn danger" id="gc-si">Borrar y pasarlos</button></div>`;
            $('#gc-no', m).onclick = () => res(false); $('#gc-si', m).onclick = () => res({ destino: $('#gc-dest', m).value });
          });
          if (!r) return pintar();
          mover = r.destino ? Number(r.destino) : null;
        } else if (!confirm(`¿Borrar “${c.nombre}”?`)) return;
        try { await api(`/api/categorias/${id}${mover ? `?mover_a=${mover}` : ''}`, { method: 'DELETE' }); cambio = true; toast('Categoría borrada'); pintar(); } catch (err) { toast(err.message, true); pintar(); }
      }));
      const af = $('[autofocus]', m); if (af) af.focus();
    }
    // Cerrar con el fondo también recarga la lista
    $('.modal-bg').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-bg') && cambio && alCerrar) setTimeout(alCerrar, 0); });
    pintar();
  }

  async function editarProducto(p, def = {}) {
    const sucs = await sucursalesLista();
    const n = !p;
    p = p || { codigo: '', nombre: '', categoria: def.categoria || '', tipo: def.tipo || 'PRODUCTO', unidad: def.tipo === 'INGREDIENTE' ? 'KG' : 'UN', alerta_vencimiento: false, fecha_vencimiento: '', alerta_cuidado: false, alerta_frio: false, nota_alerta: '', activo: true, gestion_stock: true, gestion_produccion: false };
    const arboles = {};
    const arbol = async (t) => (arboles[t] = arboles[t] || (await api(`/api/categorias?tipo=${t}`)).categorias);
    await arbol(p.tipo || 'PRODUCTO');
    const esIng = (p.tipo || 'PRODUCTO') === 'INGREDIENTE';
    const m = modal(`<h2>${n ? (esIng ? 'Nuevo ingrediente' : 'Nuevo producto') : (esIng ? 'Editar ingrediente' : 'Editar producto')}</h2>
      ${p.fudo_id || p.fudo_bar_id ? `<p class="obs" style="margin-top:-6px">🔄 Vinculado a Fudo${p.fudo_id ? ` GALPON (ID ${esc(p.fudo_id)})` : ''}${p.fudo_bar_id ? ` BAR (ID ${esc(p.fudo_bar_id)})` : ''}: nombre, categoría y estado se actualizan desde Fudo. La descripción se edita acá y se publica en Fudo. Unidad y alertas son solo de esta app.</p>` : ''}
      <form id="f-prod">
        <div class="row"><div class="f s"><label>Código *</label><input name="codigo" value="${esc(p.codigo)}" required maxlength="40"></div>
          <div class="f w"><label>Nombre *</label><input name="nombre" value="${esc(p.nombre)}" required maxlength="200"></div></div>
        <div class="row mt"><div class="f s"><label>Tipo</label><select name="tipo"><option value="PRODUCTO" ${esIng ? '' : 'selected'}>Producto</option><option value="INGREDIENTE" ${esIng ? 'selected' : ''}>Ingrediente</option></select></div>
          <div class="f"><label>Categoría</label><select name="cat"></select></div>
          <div class="f"><label>Subcategoría</label><select name="sub"></select></div></div>
        <div class="row mt">
          <div class="f s"><label>Unidad</label><input name="unidad" value="${esc(p.unidad)}" maxlength="20"></div>
          <div class="f"><label>Código de barras</label><input name="codigo_barras" value="${esc(p.codigo_barras || '')}" maxlength="40" inputmode="numeric" placeholder="EAN, opcional"></div></div>
        ${p.tipo !== 'INGREDIENTE' ? `<div class="f mt"><label for="pr-desc">Descripción${p.fudo_id || p.fudo_bar_id ? ` <span class="muted" style="font-weight:400">(se publica en Fudo${p.fudo_id && p.fudo_bar_id ? ': GALPON y BAR' : p.fudo_id ? ': GALPON' : ': BAR'})</span>` : ''}</label>
          <textarea id="pr-desc" name="descripcion" rows="3" maxlength="2000" placeholder="Ej.: Muzzarella, salsa de tomate de la casa, orégano y aceitunas verdes.">${esc(p.descripcion || '')}</textarea>
          ${p.descripcion_pendiente ? `<div class="stock-hint bad" id="pr-desc-err">⚠ No se pudo publicar en Fudo${p.descripcion_error ? ': ' + esc(p.descripcion_error) : ''}. Se reintenta en cada sincronización. <a href="#" id="pr-desc-re">Reintentar ahora</a></div>` : ''}</div>` : ''}
        ${sucs.length ? `<div class="f mt"><label>Sucursales <span class="muted" style="font-weight:400">(quién lo ve; sin marcar = todas)</span></label><div class="chk-grupo">${sucs.map((s) => `<label class="check"><input type="checkbox" name="suc" value="${s.id}" ${(p.sucursales || []).includes(s.id) ? 'checked' : ''}> ${esc(s.nombre)}</label>`).join('')}</div></div>` : ''}
        <div class="card mt" style="background:#faf8f5">
          <h2 style="font-size:1rem">Alertas</h2>
          <div class="row"><label class="check"><input type="checkbox" name="alerta_vencimiento" ${p.alerta_vencimiento ? 'checked' : ''}> ⏳ Vencimiento próximo</label>
            <div class="f"><label>Fecha de vencimiento (opcional)</label><input type="date" name="fecha_vencimiento" value="${esc(p.fecha_vencimiento || '')}"></div></div>
          <div class="row mt"><label class="check"><input type="checkbox" name="alerta_cuidado" ${p.alerta_cuidado ? 'checked' : ''}> ⚠ Producto de cuidado</label>
            <label class="check"><input type="checkbox" name="alerta_frio" ${p.alerta_frio ? 'checked' : ''}> ❄ Cadena de frío</label></div>
          <div class="f mt"><label>Nota de la alerta</label><input name="nota_alerta" value="${esc(p.nota_alerta || '')}" maxlength="500" placeholder="Ej.: conservar entre 2 °C y 8 °C"></div>
        </div>
        <div class="card mt" style="background:#eaf2fa;border-color:#c9d6e3">
          <label class="check"><input type="checkbox" name="gestion_stock" ${p.gestion_stock ? 'checked' : ''}> <b>Gestión de stock</b></label>
          <p class="stock-hint" style="margin:6px 0 0 26px">Tildado: se opera en la app (recepción, transferencias, consumos, pedidos) y aparece en Stock, el panel y Vinilito. Destildado: solo figura en este maestro (p. ej. tragos o platos de la carta).</p>
          <label class="check mt"><input type="checkbox" name="gestion_produccion" ${p.gestion_produccion ? 'checked' : ''}> <b>Gestión de producción</b></label>
          <p class="stock-hint" style="margin:6px 0 0 26px">Se elabora en el local a partir de insumos (p. ej. masa, salsa, empanadas). Requiere una receta y activa la gestión de stock. ${p.id && p.gestion_produccion ? '<a href="#" id="pr-ir-receta">Ver / editar receta →</a>' : ''}</p>
        </div>
        ${puede('costos') ? `<div class="card mt pr-costo" id="pr-costo" style="background:#faf8f5">
          <div class="row pr-c-ing" ${esIng ? '' : 'hidden'}><div class="f"><label>Costo por unidad ($)</label><input name="costo" type="number" min="0" step="0.01" value="${p.costo ?? ''}" placeholder="Sin costo"></div>
            <div class="f s"><label>Merma %</label><input name="merma_pct" type="number" min="0" max="94" step="0.5" value="${p.merma_pct ?? 0}"></div>
            <p class="stock-hint" style="flex:1 1 220px;margin:0">Lo que se pierde al limpiar o porcionar. El costo que se usa en las fichas es costo ÷ (1 − merma).${p.fudo_ing_id || p.fudo_bar_ing_id ? ' Si lo cambiás acá, Fudo deja de pisarlo.' : ''}</p></div>
          <p class="pr-c-prod" ${esIng ? 'hidden' : ''} style="margin:0">💲 El costo de este producto (por ficha o costo fijo) se carga en <a href="#/costos${p.id ? '?p=' + p.id : ''}">Costos</a>.</p></div>` : ''}
        <label class="check mt"><input type="checkbox" name="activo" ${p.activo ? 'checked' : ''}> Activo</label>
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div>
      </form>`);
    const fp = $('#f-prod', m);
    // Categoría y subcategoría según el tipo
    const SEPC = ' / ';
    const llenarCats = async (texto) => {
      const t = fp.tipo.value, cs = await arbol(t);
      const cat = texto ? texto.split(SEPC)[0] : '', sub = texto && texto.includes(SEPC) ? texto.slice(texto.indexOf(SEPC) + 3) : '';
      const nombres = cs.map((c) => c.nombre);
      fp.cat.innerHTML = '<option value="">Sin categoría</option>' + nombres.map((x) => `<option ${x === cat ? 'selected' : ''}>${esc(x)}</option>`).join('') + (cat && !nombres.includes(cat) ? `<option selected>${esc(cat)}</option>` : '');
      const llenarSubs = (sv) => {
        const c = cs.find((x) => x.nombre === fp.cat.value), subs = c ? c.subs.map((x) => x.nombre) : [];
        fp.sub.innerHTML = `<option value="">${subs.length ? 'Sin subcategoría' : '—'}</option>` + subs.map((x) => `<option ${x === sv ? 'selected' : ''}>${esc(x)}</option>`).join('') + (sv && !subs.includes(sv) ? `<option selected>${esc(sv)}</option>` : '');
        fp.sub.disabled = !subs.length && !sv;
      };
      llenarSubs(sub);
      fp.cat.onchange = () => llenarSubs('');
    };
    await llenarCats(p.categoria || '');
    fp.tipo.onchange = async () => {
      await llenarCats('');
      const ing = fp.tipo.value === 'INGREDIENTE';
      $$('.pr-c-ing', m).forEach((x) => (x.hidden = !ing)); $$('.pr-c-prod', m).forEach((x) => (x.hidden = ing));
      if (fp.descripcion) fp.descripcion.closest('.f').hidden = ing;
    };
    fp.gestion_produccion.addEventListener('change', () => { if (fp.gestion_produccion.checked) fp.gestion_stock.checked = true; });
    fp.gestion_stock.addEventListener('change', () => { if (!fp.gestion_stock.checked) fp.gestion_produccion.checked = false; });
    if ($('#pr-desc-re', m)) $('#pr-desc-re', m).onclick = async (e) => {
      e.preventDefault(); const a = e.target; a.textContent = 'Publicando…';
      try { const r = await api(`/api/productos/${p.id}/descripcion-fudo`, { method: 'POST' }); const mal = Object.entries(r.fudo || {}).filter(([, x]) => !x.ok);
        if (mal.length) { a.textContent = 'Reintentar ahora'; toast(mal.map(([k, x]) => `${k === 'bar' ? 'BAR' : 'GALPON'}: ${x.error}`).join(' · '), true); } else { $('#pr-desc-err', m).innerHTML = '✅ Publicada en Fudo'; p.descripcion_pendiente = false; }
      } catch (err) { a.textContent = 'Reintentar ahora'; toast(err.message, true); }
    };
    if ($('#pr-ir-receta', m)) $('#pr-ir-receta', m).onclick = async (e) => { e.preventDefault(); editarReceta(p, await api('/api/productos?todos=1')); };
    $('#f-prod', m).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const body = {
        codigo: f.codigo.value, nombre: f.nombre.value, categoria: f.cat.value ? f.cat.value + (f.sub.value ? ' / ' + f.sub.value : '') : '', tipo: f.tipo.value, unidad: f.unidad.value,
        alerta_vencimiento: f.alerta_vencimiento.checked, fecha_vencimiento: f.fecha_vencimiento.value || null,
        alerta_cuidado: f.alerta_cuidado.checked, alerta_frio: f.alerta_frio.checked, nota_alerta: f.nota_alerta.value, activo: f.activo.checked,
        ...(f.descripcion ? { descripcion: f.descripcion.value } : {}),
        gestion_stock: f.gestion_stock.checked || f.gestion_produccion.checked, gestion_produccion: f.gestion_produccion.checked,
        ...(sucs.length ? { sucursales: [...f.querySelectorAll('[name=suc]:checked')].map((x) => Number(x.value)) } : {}),
      };
      try {
        const r = await api(n ? '/api/productos' : '/api/productos/' + p.id, { method: n ? 'POST' : 'PUT', body });
        if ((f.codigo_barras.value || '') !== (p.codigo_barras || '')) await api(`/api/productos/${n ? r.id : p.id}/barras`, { method: 'PUT', body: { codigo_barras: f.codigo_barras.value } });
        if (f.costo && f.tipo.value === 'INGREDIENTE' && (String(f.costo.value) !== String(p.costo ?? '') || Number(f.merma_pct.value || 0) !== Number(p.merma_pct || 0)))
          await api(`/api/costos/ingrediente/${n ? r.id : p.id}`, { method: 'PUT', body: { costo: f.costo.value === '' ? null : f.costo.value, merma_pct: f.merma_pct.value || 0 } });
        closeModal();
        const fr = r && r.fudo ? Object.entries(r.fudo) : [];
        if (fr.length) { const mal = fr.filter(([, x]) => !x.ok); toast(mal.length ? `Producto guardado, pero no se pudo publicar la descripción en Fudo ${mal.map(([k, x]) => `${k === 'bar' ? 'BAR' : 'GALPON'} (${x.error})`).join(' · ')}. Se reintenta en la próxima sincronización.` : `Producto guardado y descripción publicada en Fudo ${fr.map(([k]) => (k === 'bar' ? 'BAR' : 'GALPON')).join(' y ')}`, mal.length > 0); }
        else toast('Producto guardado');
        if (body.gestion_produccion && !p.gestion_produccion) {
          const todos = await api('/api/productos?todos=1');
          const prod = todos.find((x) => x.id === (n ? r.id : p.id));
          if (prod) return editarReceta(prod, todos, true);
        }
        router();
      } catch (err) { toast(err.message, true); }
    });
  }

  function importarMaestro() {
    const m = modal(`<h2>Importar maestro de productos</h2>
      <p class="muted">Archivo CSV (separado por <b>;</b> o <b>,</b>) con encabezado. Columnas: <span class="code">codigo, nombre</span> (obligatorias) y opcionales
      <span class="code">categoria, unidad, vencimiento_proximo, fecha_vencimiento, cuidado, cadena_frio, nota_alerta, activo</span>.
      Las alertas se marcan con SI / X / 1. Si el código ya existe, se actualiza. Fecha en formato AAAA-MM-DD o DD/MM/AAAA.</p>
      <input type="file" id="imp-file" accept=".csv,text/csv">
      <div id="imp-prev" class="mt"></div>
      <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="imp-ok" disabled>Importar</button></div>`, { wide: true });
    let filas = [];
    const ALIAS = { id: 'id', codigo: 'codigo', cod: 'codigo', sku: 'codigo', nombre: 'nombre', descripcion: 'nombre', producto: 'nombre', categoria: 'categoria', rubro: 'categoria', subcategoria: 'subcategoria', unidad: 'unidad',
      vencimiento_proximo: 'alerta_vencimiento', vencimiento: 'alerta_vencimiento', alerta_vencimiento: 'alerta_vencimiento', fecha_vencimiento: 'fecha_vencimiento', vence: 'fecha_vencimiento',
      cuidado: 'alerta_cuidado', alerta_cuidado: 'alerta_cuidado', cadena_frio: 'alerta_frio', frio: 'alerta_frio', alerta_frio: 'alerta_frio', nota_alerta: 'nota_alerta', nota: 'nota_alerta', activo: 'activo', gestion_stock: 'gestion_stock', gestiona_stock: 'gestion_stock', stock: 'gestion_stock' };
    const norm = (h) => h.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s-]+/g, '_');
    const fecha = (v) => { v = (v || '').trim(); const d = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return d ? `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` : v; };
    $('#imp-file', m).addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const rows = parseCSV(await file.text());
      if (rows.length < 2) { $('#imp-prev', m).innerHTML = '<p class="stock-hint bad">El archivo no tiene filas de datos.</p>'; return; }
      const head = rows[0].map((h) => ALIAS[norm(h)] || null);
      // Si una columna destino aparece dos veces (ej. Nombre y Descripción), vale la primera
      head.forEach((k, i) => { if (k && head.indexOf(k) !== i) head[i] = null; });
      if (head.includes('id')) { const ic = head.indexOf('codigo'); if (ic >= 0) head[ic] = null; head[head.indexOf('id')] = 'codigo'; }
      if (!head.includes('codigo') || !head.includes('nombre')) { $('#imp-prev', m).innerHTML = '<p class="stock-hint bad">Faltan las columnas "codigo" y/o "nombre".</p>'; return; }
      filas = rows.slice(1).map((r) => {
        const o = {};
        head.forEach((k, i) => { if (k) o[k] = (r[i] || '').trim(); });
        if (o.subcategoria) o.categoria = o.categoria ? `${o.categoria} / ${o.subcategoria}` : o.subcategoria;
        delete o.subcategoria;
        if (o.nombre) o.nombre = o.nombre.replace(/\s+/g, ' ');
        o.alerta_vencimiento = (o.alerta_vencimiento || '').toUpperCase();
        o.alerta_cuidado = (o.alerta_cuidado || '').toUpperCase();
        o.alerta_frio = (o.alerta_frio || '').toUpperCase();
        o.activo = o.activo === undefined || o.activo === '' ? true : ['SI', 'S', 'X', '1', 'TRUE', 'SÍ'].includes(o.activo.trim().toUpperCase());
        o.fecha_vencimiento = fecha(o.fecha_vencimiento) || null;
        if (o.gestion_stock !== undefined) o.gestion_stock = o.gestion_stock === '' ? null : ['SI', 'S', 'X', '1', 'TRUE', 'SÍ'].includes(String(o.gestion_stock).trim().toUpperCase());
        if (o.fecha_vencimiento && !o.alerta_vencimiento) o.alerta_vencimiento = '';
        ['alerta_vencimiento', 'alerta_cuidado', 'alerta_frio'].forEach((k) => { o[k] = ['SI', 'S', 'X', '1', 'TRUE', 'SÍ'].includes(o[k]); });
        return o;
      });
      $('#imp-prev', m).innerHTML = `<p><b>${filas.length}</b> filas detectadas. Vista previa:</p><div class="tbl-wrap"><table><thead><tr><th>Código</th><th>Nombre</th><th>Categoría</th><th>Alertas</th></tr></thead><tbody>
        ${filas.slice(0, 8).map((f) => `<tr><td class="code">${esc(f.codigo)}</td><td>${esc(f.nombre)}</td><td>${esc(f.categoria || '')}</td><td>${badgesAlerta({ ...f, dias_venc: null })}</td></tr>`).join('')}</tbody></table></div>`;
      $('#imp-ok', m).disabled = false;
    });
    $('#imp-ok', m).onclick = async () => {
      $('#imp-ok', m).disabled = true;
      try {
        const r = await api('/api/productos/importar', { method: 'POST', body: { productos: filas } });
        closeModal();
        toast(`Importación: ${r.creados} creados, ${r.actualizados} actualizados${r.errores.length ? `, ${r.errores.length} con error` : ''}`, r.errores.length > 0);
        if (r.errores.length) console.warn(r.errores);
        router();
      } catch (err) { toast(err.message, true); $('#imp-ok', m).disabled = false; }
    };
  }

  // ---------- Almacenes (ADMIN) ----------
  VIEWS.almacenes = async (main) => {
    const [alms, dash, sucs] = await Promise.all([api('/api/almacenes'), api('/api/dashboard'), sucursalesLista()]);
    const info = new Map((dash.almacenes || []).map((a) => [a.id, a]));
    main.innerHTML = `<h1>Almacenes</h1><p class="sub">Depósitos donde se guarda mercadería.</p>
      <div class="toolbar"><div class="spacer"></div><button class="btn" id="al-new">+ Nuevo almacén</button></div>
      <div class="tbl-wrap"><table><thead><tr><th>#</th><th>Nombre</th><th>Sucursal</th><th class="num">Productos con stock</th><th class="num">Unidades</th><th>Estado</th><th></th></tr></thead><tbody>
      ${alms.map((a) => `<tr class="${a.activo ? '' : 'inactive'}"><td>${a.id}</td><td><b>${esc(a.nombre)}</b></td><td>${a.sucursal_id ? chipsSuc({ sucursales: [a.sucursal_id] }, sucs) : '<span class="muted">Compartido</span>'}</td><td class="num">${fmtN(info.get(a.id)?.productos)}</td><td class="num">${fmtN(info.get(a.id)?.unidades)}</td>
        <td>${a.activo ? 'Activo' : 'Inactivo'}</td><td class="num"><button class="btn ghost sm" data-ed="${a.id}">Editar</button></td></tr>`).join('')}
      </tbody></table></div>`;
    const editar = (a) => {
      const m = modal(`<h2>${a ? 'Editar' : 'Nuevo'} almacén</h2><form id="f-al">
        <div class="f"><label>Nombre</label><input name="nombre" value="${esc(a ? a.nombre : '')}" required maxlength="80"></div>
        ${sucs.length ? `<div class="f mt"><label>Sucursal</label><select name="sucursal_id"><option value="">Compartido (lo ven todas las sucursales)</option>${sucs.map((s) => `<option value="${s.id}" ${a && a.sucursal_id === s.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select>
          <p class="stock-hint" style="margin:4px 0 0">Los usuarios con sucursal asignada solo ven los almacenes de su sucursal y los compartidos.</p></div>` : ''}
        ${a ? `<label class="check mt"><input type="checkbox" name="activo" ${a.activo ? 'checked' : ''}> Activo</label>` : ''}
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`);
      $('#f-al', m).addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api(a ? '/api/almacenes/' + a.id : '/api/almacenes', { method: a ? 'PUT' : 'POST', body: { nombre: e.target.nombre.value, activo: a ? e.target.activo.checked : true, ...(e.target.sucursal_id ? { sucursal_id: e.target.sucursal_id.value || null } : {}) } });
          await cargarAlmacenes();
          closeModal(); toast('Almacén guardado'); router();
        } catch (err) { toast(err.message, true); }
      });
    };
    $('#al-new').onclick = () => editar(null);
    $$('[data-ed]').forEach((b) => b.addEventListener('click', () => editar(alms.find((a) => a.id == b.dataset.ed))));
  };

  // ---------- Sucursales ----------
  const SUC_COL = ['#165f96', '#c0221f', '#2f7d4f', '#8e44ad', '#b7791f', '#0f766e'];
  const sucColor = (id, sucs) => SUC_COL[Math.max(0, sucs.findIndex((s) => s.id === id)) % SUC_COL.length];
  const sucCorto = (n) => String(n || '').replace(/^VINILO\s+/i, '');

  VIEWS.sucursales = async (main) => {
    const [sucs, us] = await Promise.all([api('/api/sucursales'), puede('usuarios') || puede('sucursales') ? api('/api/programacion/empleados').catch(() => []) : Promise.resolve([])]);
    main.innerHTML = `<h1>Sucursales</h1><p class="sub">Locales donde trabaja el personal. Un empleado puede estar en una o en varias sucursales a la vez.</p>
      <div class="toolbar"><div class="spacer"></div><button class="btn" id="su-new">+ Nueva sucursal</button></div>
      ${sucs.length ? `<div class="suc-grid">${sucs.map((s) => `<div class="card suc-card ${s.activo ? '' : 'inactive'}" style="--c:${sucColor(s.id, sucs)}">
        <div class="suc-top"><div><h3>${esc(s.nombre)}</h3>${s.direccion ? `<div class="muted">${esc(s.direccion)}</div>` : ''}</div>
          <span class="badge ${s.activo ? 'b-COMPLETADO' : ''}">${s.activo ? 'Activa' : 'Inactiva'}</span></div>
        <div class="suc-emp"><b>${s.empleados.length}</b> ${s.empleados.length === 1 ? 'empleado' : 'empleados'}
          <div>${s.empleados.map((e) => `<span class="emp-chip">${esc(e.nombre)}</span>`).join('') || '<span class="muted">Sin empleados asignados</span>'}</div></div>
        <div class="form-actions" style="margin-top:10px"><button class="btn ghost sm" data-ed="${s.id}">Editar</button></div></div>`).join('')}</div>`
        : '<div class="card empty">Todavía no hay sucursales.</div>'}`;
    const editar = (s) => {
      const asign = new Set(s ? s.empleados.map((e) => e.id) : []);
      const m = modal(`<h2>${s ? 'Editar' : 'Nueva'} sucursal</h2><form id="f-su">
        <div class="row"><div class="f"><label>Nombre *</label><input name="nombre" value="${esc(s ? s.nombre : '')}" required maxlength="80"></div>
          <div class="f"><label>Dirección</label><input name="direccion" value="${esc(s ? s.direccion || '' : '')}" maxlength="200"></div></div>
        ${us.length ? `<div class="f mt"><label>Empleados que trabajan en esta sucursal</label>
          <input type="search" id="su-q" placeholder="Buscar empleado…" style="margin-bottom:6px">
          <div class="chk-grupo chk-lista">${us.map((u) => `<label class="check" data-n="${esc(u.nombre.toLowerCase())}"><input type="checkbox" name="emp" value="${u.id}" ${asign.has(u.id) ? 'checked' : ''}> ${esc(u.nombre)} <span class="muted">· ${esc(u.rol_nombre)}</span></label>`).join('')}</div></div>` : ''}
        ${s ? `<label class="check mt"><input type="checkbox" name="activo" ${s.activo ? 'checked' : ''}> Activa</label>` : ''}
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`, { wide: true });
      const f = $('#f-su', m);
      if ($('#su-q', m)) $('#su-q', m).addEventListener('input', (e) => { const q = e.target.value.toLowerCase(); $$('.chk-lista label', m).forEach((l) => { l.hidden = q && !l.dataset.n.includes(q); }); });
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = { nombre: f.nombre.value, direccion: f.direccion.value, activo: s ? f.activo.checked : true };
        if (us.length) body.empleados = $$('input[name=emp]:checked', f).map((c) => Number(c.value));
        try { await api(s ? '/api/sucursales/' + s.id : '/api/sucursales', { method: s ? 'PUT' : 'POST', body }); closeModal(); toast('Sucursal guardada'); router(); }
        catch (err) { toast(err.message, true); }
      });
    };
    $('#su-new').onclick = () => editar(null);
    $$('[data-ed]').forEach((b) => b.addEventListener('click', () => editar(sucs.find((x) => x.id == b.dataset.ed))));
  };

  // ---------- Usuarios (ADMIN) ----------
  VIEWS.usuarios = async (main) => {
    const tab = new URLSearchParams(location.hash.split('?')[1] || '').get('tab');
    if (tab === 'roles') return vistaRoles(main);
    if (tab === 'accesos' && S.user.rol === 'ADMIN') return vistaAccesos(main);
    if (tab === 'whatsapp') return vistaWhatsapp(main);
    const [us, provs, roles, sucs] = await Promise.all([api('/api/usuarios'), api('/api/proveedores'), api('/api/roles'), api('/api/sucursales')]);
    const nomSuc = (ids) => (ids || []).map((i) => (sucs.find((s) => s.id === i) || {}).nombre).filter(Boolean).map((n) => n.replace(/^VINILO\s+/i, '')).join(', ');
    main.innerHTML = `${tabsUsuarios('usuarios')}<h1>Usuarios</h1><p class="sub">Cada usuario tiene un <b>rol</b>, que define qué opciones del menú y qué almacenes ve (se configuran en la pestaña <a href="#/usuarios?tab=roles">Roles</a>). El permiso <b>Compras</b> se puede sumar a cualquier usuario.</p>
      <div class="toolbar"><div class="spacer"></div><button class="btn" id="us-new">+ Nuevo usuario</button></div>
      <div class="tbl-wrap"><table><thead><tr><th>Usuario</th><th>Nombre</th><th>Rol</th><th>Compras</th><th>Proveedor</th><th>N° reloj</th><th>WhatsApp</th><th>Sucursales</th><th>Último ingreso</th><th>Estado</th><th></th></tr></thead><tbody>
      ${us.map((u) => `<tr class="${u.activo ? '' : 'inactive'}"><td class="code">${esc(u.username)}</td><td>${esc(u.nombre)}</td><td><span class="badge b-rol">${esc(u.rol_nombre || u.rol)}</span></td>
        <td>${u.rol === 'ADMIN' || u.permiso_compras ? '<span class="badge b-COMPLETADO">Sí</span>' : ''}</td><td>${esc(u.proveedor || '')}</td><td class="code">${esc(u.legajo || '')}</td><td>${u.telefono ? `<span title="${esc(u.telefono)}${u.whatsapp_ok ? '' : ' · avisos desactivados'}">${u.whatsapp_ok ? '📱' : '🔕'}</span>` : ''}</td><td>${esc(nomSuc(u.sucursales))}</td>
        <td class="muted">${u.ultimo_ingreso ? fmtFecha(u.ultimo_ingreso) : 'Nunca'}</td>
        <td>${u.activo ? 'Activo' : 'Inactivo'}</td><td class="num">${S.user.rol === 'ADMIN' && u.activo && u.id !== S.user.id && !S.user.ver_como ? `<button class="btn ghost sm" data-vc="${u.id}" title="Ver la aplicación como este usuario (solo lectura)">👁 Ver como</button>` : ''}<button class="btn ghost sm" data-ed="${u.id}">Editar</button></td></tr>`).join('')}
      </tbody></table></div>`;
    const editar = (u) => {
      const m = modal(`<h2>${u ? 'Editar' : 'Nuevo'} usuario</h2><form id="f-us">
        <div class="row"><div class="f"><label>Usuario (login)</label><input name="username" value="${esc(u ? u.username : '')}" ${u ? 'disabled' : 'required'} maxlength="60" autocomplete="off"></div>
          <div class="f"><label>Nombre y apellido</label><input name="nombre" value="${esc(u ? u.nombre : '')}" required maxlength="120"></div></div>
        <div class="row mt"><div class="f"><label>Rol</label><select name="rol">${roles.map((r) => `<option value="${esc(r.codigo)}" ${u && u.rol === r.codigo ? 'selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select></div>
          <div class="f"><label>${u ? 'Nueva contraseña (dejar vacío para no cambiar)' : 'Contraseña (mín. 6)'}</label><input type="password" name="password" ${u ? '' : 'required'} minlength="6" autocomplete="new-password"></div></div>
        <div class="row mt"><div class="f"><label>N° en el reloj (CrossChex)</label><input name="legajo" value="${esc(u ? u.legajo || '' : '')}" maxlength="30" placeholder="Ej.: 12"></div>
          <div class="f"><p class="stock-hint" style="margin:24px 0 0">Vincula al usuario con sus fichadas para ver sus horas.</p></div></div>
        <div class="row mt"><div class="f"><label>Celular para WhatsApp</label><input name="telefono" value="${esc(u ? u.telefono || '' : '')}" maxlength="30" placeholder="Ej.: 236 4123456" inputmode="tel"></div>
          <div class="f"><label class="check" style="margin-top:26px"><input type="checkbox" name="whatsapp_ok" ${!u || u.whatsapp_ok !== false ? 'checked' : ''}> Recibir avisos por WhatsApp</label></div></div>
        <div class="f mt" id="us-suc"><label>Sucursales donde trabaja</label><div class="chk-grupo">${sucs.filter((s) => s.activo || (u && (u.sucursales || []).includes(s.id))).map((s) => `<label class="check"><input type="checkbox" name="suc" value="${s.id}" ${u && (u.sucursales || []).includes(s.id) ? 'checked' : ''}> ${esc(s.nombre)}</label>`).join('') || '<span class="muted">No hay sucursales cargadas.</span>'}</div></div>
        <div class="row mt" id="us-prov"><div class="f"><label>Proveedor vinculado *</label><select name="proveedor_id"><option value="">Seleccionar…</option>
          ${provs.filter((p) => p.activo || (u && u.proveedor_id === p.id)).map((p) => `<option value="${p.id}" ${u && u.proveedor_id === p.id ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select>
          <div class="stock-hint">El usuario solo verá los pedidos confirmados de este proveedor.</div></div></div>
        <label class="check mt" id="us-comp"><input type="checkbox" name="permiso_compras" ${u && u.permiso_compras ? 'checked' : ''}> Permiso de <b>&nbsp;Compras</b>&nbsp;(crear y confirmar pedidos a proveedores)</label>
        <div class="card mt" id="us-fudo" style="background:#faf8f5"><b>🧾 Consumo del personal</b> <span class="muted">· cliente de Fudo (cuenta corriente) de este empleado</span>
          <div id="us-fudo-ctas" class="mt"><span class="muted">Cargando…</span></div>
          <p class="stock-hint" style="margin:6px 0 0">Lo que se le venda a ese cliente en Fudo aparece como <b>Consumo del personal</b> al importar consumos, y el empleado lo ve en <b>Mis consumos</b>.</p></div>
        ${u ? `<label class="check mt"><input type="checkbox" name="activo" ${u.activo ? 'checked' : ''}> Activo</label>` : ''}
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`);
      const f = $('#f-us', m);
      // Cliente de Fudo por cuenta (GALPON / BAR): buscador con lista de clientes
      const fudoSel = {};
      (async () => {
        const box = $('#us-fudo-ctas', m);
        let info;
        try { info = await api(u ? `/api/usuarios/${u.id}/fudo-clientes` : '/api/usuarios/0/fudo-clientes'); } catch (err) { box.innerHTML = `<span class="bad">${esc(err.message)}</span>`; return; }
        if (!info.cuentas.length) { $('#us-fudo', m).hidden = true; return; }
        box.innerHTML = info.cuentas.map((c) => { const act = info.clientes.find((x) => x.cuenta === c.id);
          if (act) fudoSel[c.id] = { cliente_id: act.cliente_id, cliente_nombre: act.cliente_nombre };
          return `<div class="f" style="margin-bottom:8px"><label>Cliente en Fudo ${esc(c.nombre)}</label>
            <div style="display:flex;gap:6px"><input data-fcta="${c.id}" list="dl-fudo-${c.id}" placeholder="Escribí para buscar el cliente…" value="${act ? esc(`${act.cliente_nombre || ''} · #${act.cliente_id}`) : ''}" autocomplete="off" style="flex:1">
            <button type="button" class="btn ghost sm" data-fclr="${c.id}" title="Quitar">✕</button></div><datalist id="dl-fudo-${c.id}"></datalist>
            <div class="stock-hint" data-fmsg="${c.id}"></div></div>`; }).join('');
        for (const c of info.cuentas) {
          const inp = $(`[data-fcta="${c.id}"]`, m), msg = $(`[data-fmsg="${c.id}"]`, m);
          $(`[data-fclr="${c.id}"]`, m).onclick = () => { inp.value = ''; delete fudoSel[c.id]; msg.textContent = ''; };
          api('/api/fudo/clientes?cuenta=' + c.id).then((r) => {
            $(`#dl-fudo-${c.id}`, m).innerHTML = r.clientes.map((x) => `<option value="${esc(`${x.nombre} · #${x.id}`)}">${esc(x.detalle || '')}</option>`).join('');
            msg.textContent = `${r.clientes.length} clientes en Fudo`;
            inp.addEventListener('change', () => {
              const id = (inp.value.match(/#(\w+)\s*$/) || [])[1]; const cl = id && r.clientes.find((x) => x.id === id);
              if (cl) { fudoSel[c.id] = { cliente_id: cl.id, cliente_nombre: cl.nombre }; msg.textContent = '✓ ' + cl.nombre; }
              else if (!inp.value.trim()) delete fudoSel[c.id];
              else { delete fudoSel[c.id]; msg.innerHTML = '<span class="bad">Elegí un cliente de la lista</span>'; }
            });
          }).catch((err) => { msg.innerHTML = `<span class="bad">${esc(err.message)}</span>`; });
        }
      })();
      const sync = () => {
        const r = f.rol.value;
        $('#us-prov', m).hidden = r !== 'PROVEEDOR';
        $('#us-comp', m).hidden = r === 'PROVEEDOR' || r === 'ADMIN';
        $('#us-suc', m).hidden = r === 'PROVEEDOR';
      };
      f.rol.addEventListener('change', sync); sync();
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = { nombre: f.nombre.value, rol: f.rol.value, password: f.password.value || undefined, legajo: f.legajo.value,
          proveedor_id: f.rol.value === 'PROVEEDOR' ? f.proveedor_id.value : null, permiso_compras: f.permiso_compras.checked,
          sucursales: $$('input[name=suc]:checked', f).map((c) => Number(c.value)), telefono: f.telefono.value, whatsapp_ok: f.whatsapp_ok.checked };
        if (u) body.activo = f.activo.checked; else body.username = f.username.value;
        try {
          const r = await api(u ? '/api/usuarios/' + u.id : '/api/usuarios', { method: u ? 'PUT' : 'POST', body });
          const uid = u ? u.id : r && r.id;
          if (uid && !$('#us-fudo', m).hidden && $('[data-fcta]', m)) await api(`/api/usuarios/${uid}/fudo-clientes`, { method: 'PUT', body: { clientes: Object.entries(fudoSel).map(([cuenta, v]) => ({ cuenta, ...v })) } });
          closeModal(); toast('Usuario guardado'); router();
        } catch (err) { toast(err.message, true); }
      });
    };
    $('#us-new').onclick = () => editar(null);
    $$('[data-ed]').forEach((b) => b.addEventListener('click', () => editar(us.find((x) => x.id == b.dataset.ed))));
    $$('[data-vc]').forEach((b) => b.addEventListener('click', async () => { const u = us.find((x) => x.id == b.dataset.vc);
      const m = modal(`<h2>Ver como ${esc(u.nombre)}</h2><p>Vas a ver la aplicación exactamente como la ve <b>${esc(u.nombre)}</b> (rol ${esc(u.rol_nombre || u.rol)}): su menú, sus permisos, sus almacenes y sus datos.</p>
        <p class="stock-hint">Es <b>solo lectura</b>: no se puede guardar ni cambiar nada en su nombre. Dura hasta 2 horas y queda registrado en el registro de accesos. Para salir, tocá <b>Volver a mi usuario</b> en la barra de arriba.</p>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="vc-ok">👁 Ver como ${esc(u.nombre.split(' ')[0])}</button></div>`);
      $('#vc-ok', m).onclick = () => verComo(u); }));
  };


  // ---------- WhatsApp ----------
  async function vistaWhatsapp(main) {
    const est = new URLSearchParams(location.hash.split('?')[1] || '').get('estado') || '';
    const d = await api('/api/whatsapp' + (est ? '?estado=' + est : ''));
    const EST = { ENVIADA: ['Enviado', 'b-COMPLETADO'], ERROR: ['Error', 'b-RECHAZADO'], OMITIDA: ['No enviado', ''], PENDIENTE: ['Enviando…', 'b-PENDIENTE'] };
    const EVT = { SOLICITUD_NUEVA: 'Nueva solicitud', SOLICITUD_RESUELTA: 'Solicitud respondida', PEDIDO_CONFIRMADO: 'Pedido a proveedor', PRUEBA: 'Prueba' };
    const c = d.contadores;
    main.innerHTML = `${tabsUsuarios('whatsapp')}<h1>Avisos por WhatsApp</h1><p class="sub">Se mandan solos: al empleado cuando le responden una solicitud, a quien aprueba cuando llega una nueva y al proveedor cuando se le confirma un pedido.</p>
      <div class="card" style="${d.configurado ? 'background:#e9f5ee;border-color:#b9dcc6' : 'background:#fff6e5;border-color:#f3d9a4'}">
        ${d.configurado ? `✅ <b>Conectado</b> a WhatsApp Cloud API (número ${esc(d.phone_id)}, idioma ${esc(d.idioma)}).`
          : `⚠️ <b>Falta conectar WhatsApp.</b> Cargá <span class="code">WHATSAPP_TOKEN</span> y <span class="code">WHATSAPP_PHONE_ID</span> en Render → Environment. Mientras tanto los avisos quedan registrados como “No enviado”.`}
        ${d.usuarios_sin_telefono ? `<div class="stock-hint" style="margin-top:6px">${d.usuarios_sin_telefono} usuarios activos no tienen celular cargado: no van a recibir avisos. Se carga en Usuarios → Editar, o cada uno desde 📱 WhatsApp en su menú.</div>` : ''}</div>
      <div class="resumen" style="margin:14px 0"><a href="#/usuarios?tab=whatsapp&estado=ENVIADA"><span>Enviados (30 días)</span><b>${c.ENVIADA || 0}</b></a>
        <a href="#/usuarios?tab=whatsapp&estado=ERROR"><span>Con error</span><b style="${c.ERROR ? 'color:var(--accent)' : ''}">${c.ERROR || 0}</b></a>
        <a href="#/usuarios?tab=whatsapp&estado=OMITIDA"><span>No enviados</span><b>${c.OMITIDA || 0}</b></a><a href="#/usuarios?tab=whatsapp"><span>Todos</span><b>→</b></a></div>
      <div class="toolbar"><div class="f"><label>Mandar un mensaje de prueba a</label><input id="wa-tel" placeholder="Celular, ej.: 236 4123456" inputmode="tel"></div>
        <div class="f"><label>Plantilla</label><select id="wa-pl"><option value="">hello_world (prueba de Meta)</option>${Object.entries({ solicitud_nueva: 'vinilo_solicitud_nueva', solicitud_resuelta: 'vinilo_solicitud_resuelta', pedido_proveedor: 'vinilo_pedido_proveedor' }).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <button class="btn" id="wa-test" ${d.configurado ? '' : 'disabled'}>Enviar prueba</button></div>
      <details class="card mt" ${d.configurado ? '' : 'open'}><summary style="cursor:pointer;font-weight:700;color:var(--side)">Plantillas que hay que crear en WhatsApp Manager</summary>
        <p class="stock-hint">Creá cada una con <b>categoría Utilidad</b>, idioma <b>Español (ARG)</b>, el <b>mismo nombre</b> y el texto tal cual (las variables {{1}}, {{2}}… las completa la app). Meta tiene que aprobarlas antes de usarlas.</p>
        ${d.plantillas.map((p) => `<div class="wa-pl"><div><b class="code">${esc(p.nombre)}</b> <span class="muted">· para ${esc(p.para.toLowerCase())}</span></div>
          <pre>${esc(p.texto)}</pre><div class="stock-hint">Ejemplo: ${esc(p.ejemplo_texto)}</div><button class="btn ghost sm" data-copy="${esc(p.texto)}">Copiar texto</button></div>`).join('')}</details>
      <h2 class="mt" style="margin-top:20px">Últimos avisos${est ? ` · ${EST[est] ? EST[est][0] : est}` : ''}</h2>
      ${d.notificaciones.length ? `<div class="tbl-wrap"><table><thead><tr><th>Fecha</th><th>Aviso</th><th>Para</th><th>Mensaje</th><th>Estado</th><th></th></tr></thead><tbody>
        ${d.notificaciones.map((n) => `<tr><td class="muted" style="white-space:nowrap">${fmtFecha(n.creado_en)}</td><td>${esc(EVT[n.evento] || n.evento)}</td>
          <td><b>${esc(n.destinatario || '')}</b><div class="code">${esc(n.telefono || '—')}</div></td><td style="max-width:420px;font-size:.85rem">${esc(n.texto || '')}</td>
          <td><span class="badge ${EST[n.estado][1]}">${EST[n.estado][0]}</span>${n.detalle ? `<div class="stock-hint" style="max-width:240px">${esc(n.detalle)}</div>` : ''}</td>
          <td>${['ERROR', 'OMITIDA'].includes(n.estado) && d.configurado && /^\d{10,15}$/.test(n.telefono || '') ? `<button class="btn ghost sm" data-re="${n.id}">Reintentar</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
        : '<div class="card empty">Todavía no se mandó ningún aviso.</div>'}`;
    $('#wa-test').addEventListener('click', async () => {
      try { const r = await api('/api/whatsapp/prueba', { method: 'POST', body: { telefono: $('#wa-tel').value, plantilla: $('#wa-pl').value } }); toast(`Mensaje enviado a +${r.telefono}`); router(); }
      catch (err) { toast(err.message, true); }
    });
    $$('[data-copy]').forEach((b) => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Texto copiado'); } catch (_) { toast('No se pudo copiar', true); } }));
    $$('[data-re]').forEach((b) => b.addEventListener('click', async () => {
      try { const r = await api(`/api/whatsapp/${b.dataset.re}/reintentar`, { method: 'POST' }); toast(r.estado === 'ENVIADA' ? 'Enviado' : `No se pudo: ${r.detalle || ''}`, r.estado !== 'ENVIADA'); router(); }
      catch (err) { toast(err.message, true); }
    }));
  }

  // ---------- Roles ----------
  const tabsUsuarios = (act) => `<div class="tabs"><a href="#/usuarios" class="${act === 'usuarios' ? 'on' : ''}">Usuarios</a><a href="#/usuarios?tab=roles" class="${act === 'roles' ? 'on' : ''}">Roles</a>${S.user.rol === 'ADMIN' ? `<a href="#/usuarios?tab=accesos" class="${act === 'accesos' ? 'on' : ''}">Accesos</a>` : ''}<a href="#/usuarios?tab=whatsapp" class="${act === 'whatsapp' ? 'on' : ''}">WhatsApp</a></div>`;

  async function vistaRoles(main) {
    const [roles, cat] = await Promise.all([api('/api/roles'), api('/api/roles/catalogo')]);
    const nomAlm = (ids) => (ids ? ids.map((id) => (S.todosAlmacenes.find((a) => a.id === id) || { nombre: `#${id}` }).nombre).join(', ') : 'Todos');
    const menus = (r) => [...new Set(cat.filter((c) => r.permisos.includes(c.clave)).map((c) => c.menu))];
    main.innerHTML = `${tabsUsuarios('roles')}<h1>Roles</h1>
      <p class="sub">Elegí, para cada rol, a qué opciones del menú accede y qué almacenes ve. El Administrador tiene acceso total y el Proveedor solo a su portal.</p>
      <div class="toolbar"><div class="spacer"></div><button class="btn" id="rl-new">+ Nuevo rol</button></div>
      <div class="tbl-wrap"><table><thead><tr><th>Rol</th><th>Menú habilitado</th><th>Almacenes</th><th class="num">Usuarios</th><th></th></tr></thead><tbody>
      ${roles.map((r) => `<tr><td><b>${esc(r.nombre)}</b><br><span class="muted" style="font-size:.85rem">${esc(r.descripcion || '')}</span></td>
        <td>${r.codigo === 'PROVEEDOR' ? '<span class="muted">Portal: sus pedidos y documentos</span>' : r.codigo === 'ADMIN' ? '<span class="muted">Todo</span>' : menus(r).map((m) => `<span class="badge b-rol">${esc(m)}</span>`).join(' ')}</td>
        <td>${r.codigo === 'PROVEEDOR' ? '—' : esc(nomAlm(r.almacenes))}</td><td class="num">${r.usuarios}</td>
        <td class="num">${r.fijo ? '<span class="muted" style="font-size:.85rem">fijo</span>' : `<button class="btn ghost sm" data-ed="${esc(r.codigo)}">Editar</button>`}</td></tr>`).join('')}
      </tbody></table></div>`;
    const editar = (r) => {
      const grupos = [...new Set(cat.map((c) => c.grupo))];
      const todos = !r || !r.almacenes;
      const m = modal(`<h2>${r ? 'Editar rol' : 'Nuevo rol'}</h2><form id="f-rl">
        <div class="row"><div class="f"><label>Nombre *</label><input name="nombre" value="${esc(r ? r.nombre : '')}" maxlength="80" required></div>
          <div class="f w"><label>Descripción</label><input name="descripcion" value="${esc(r ? r.descripcion || '' : '')}" maxlength="300"></div></div>
        <h2 class="mt" style="font-size:1rem">Opciones del menú y acciones</h2>
        <div class="perm-grid">${grupos.map((g) => `<fieldset><legend>${esc(g)}</legend>
          ${cat.filter((c) => c.grupo === g).map((c) => `<label class="check perm"><input type="checkbox" name="perm" value="${c.clave}" data-req="${c.requiere || ''}" ${r && r.permisos.includes(c.clave) ? 'checked' : ''}>
            <span><b>${esc(c.menu)}</b>${c.requiere ? ' · acción' : ''}<small>${esc(c.desc)}</small></span></label>`).join('')}</fieldset>`).join('')}</div>
        <h2 class="mt" style="font-size:1rem">Almacenes que ve</h2>
        <label class="check"><input type="radio" name="almmodo" value="todos" ${todos ? 'checked' : ''}> Todos los almacenes (incluye los que se creen después)</label>
        <label class="check mt"><input type="radio" name="almmodo" value="solo" ${todos ? '' : 'checked'}> Solo estos:</label>
        <div class="alm-list">${S.todosAlmacenes.map((a) => `<label class="check"><input type="checkbox" name="alm" value="${a.id}" ${r && r.almacenes && r.almacenes.includes(a.id) ? 'checked' : ''}> ${esc(a.nombre)}${a.activo ? '' : ' (inactivo)'}</label>`).join('')}</div>
        <p class="stock-hint">Un usuario solo ve el stock, los movimientos y las operaciones de sus almacenes. Para transferir o pedir mercadería puede elegir cualquier almacén como contraparte.</p>
        <div class="form-actions">${r && !r.sistema ? '<button type="button" class="btn danger" id="rl-del">Eliminar rol</button>' : ''}<span style="flex:1"></span>
          <button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`, { wide: true });
      const f = $('#f-rl', m);
      // marcar una acción marca su menú; desmarcar el menú desmarca sus acciones
      $$('input[name=perm]', m).forEach((c) => c.addEventListener('change', () => {
        if (c.checked && c.dataset.req) { const base = $(`input[name=perm][value="${c.dataset.req}"]`, m); if (base) base.checked = true; }
        if (!c.checked) $$(`input[name=perm][data-req="${c.value}"]`, m).forEach((x) => { x.checked = false; });
      }));
      const syncAlm = () => { const solo = f.almmodo.value === 'solo'; $$('input[name=alm]', m).forEach((x) => { x.disabled = !solo; }); };
      $$('input[name=almmodo]', m).forEach((x) => x.addEventListener('change', syncAlm)); syncAlm();
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const body = { nombre: f.nombre.value, descripcion: f.descripcion.value,
          permisos: $$('input[name=perm]:checked', m).map((x) => x.value),
          almacenes: f.almmodo.value === 'todos' ? null : $$('input[name=alm]:checked', m).map((x) => Number(x.value)) };
        try {
          await api(r ? '/api/roles/' + encodeURIComponent(r.codigo) : '/api/roles', { method: r ? 'PUT' : 'POST', body });
          closeModal(); toast('Rol guardado. Los usuarios lo ven al recargar la página.'); router();
        } catch (err) { toast(err.message, true); }
      });
      if ($('#rl-del', m)) $('#rl-del', m).onclick = async () => {
        if (!confirm(`¿Eliminar el rol ${r.nombre}?`)) return;
        try { await api('/api/roles/' + encodeURIComponent(r.codigo), { method: 'DELETE' }); closeModal(); toast('Rol eliminado'); router(); } catch (err) { toast(err.message, true); }
      };
    };
    $('#rl-new').onclick = () => editar(null);
    $$('[data-ed]').forEach((b) => b.addEventListener('click', () => editar(roles.find((x) => x.codigo === b.dataset.ed))));
  }


  // ---------- Registro de accesos (solo ADMIN) ----------
  function dispositivo(ua) {
    ua = String(ua || '');
    if (!ua) return '—';
    const nav = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Otro';
    const so = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    return `${nav}${so ? ' · ' + so : ''}${/Mobile|Android|iPhone/.test(ua) ? ' 📱' : ''}`;
  }
  async function vistaAccesos(main) {
    const usuarios = await api('/api/usuarios');
    const EV = { INGRESO: 'Ingreso', FALLIDO: 'Intento fallido', SALIDA: 'Salida', VER_COMO: 'Ver como' };
    main.innerHTML = `${tabsUsuarios('accesos')}<h1>Registro de accesos</h1>
      <p class="sub">Ingresos, intentos fallidos y salidas de los usuarios. Solo lo ve el administrador. Se guardan los últimos 400 días.</p>
      <div class="resumen" id="ac-res" style="margin-bottom:16px"></div>
      <div class="toolbar">
        <div class="f"><label>Usuario</label><select id="ac-u"><option value="">Todos</option>${usuarios.map((u) => `<option value="${u.id}">${esc(u.nombre)} (${esc(u.username)})</option>`).join('')}</select></div>
        <div class="f"><label>Evento</label><select id="ac-e"><option value="">Todos</option>${Object.entries(EV).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="f"><label>Desde</label><input type="date" id="ac-d"></div>
        <div class="f"><label>Hasta</label><input type="date" id="ac-h"></div>
        <div class="spacer"></div><button class="btn sec" id="ac-csv">Exportar CSV</button>
      </div><div id="ac-tbl"></div>`;
    let regs = [];
    const cargar = async () => {
      const qs = new URLSearchParams();
      [['usuario_id', '#ac-u'], ['evento', '#ac-e'], ['desde', '#ac-d'], ['hasta', '#ac-h']].forEach(([k, sel]) => { if ($(sel).value) qs.set(k, $(sel).value); });
      const r = await api('/api/accesos?' + qs);
      regs = r.registros;
      const h = r.ultimas24h;
      $('#ac-res').innerHTML = `<a><span>Ingresos (24 h)</span><b>${fmtN(h.ingresos)}</b><small>${fmtN(h.usuarios)} usuarios distintos</small></a>
        <a style="${h.fallidos ? 'border-color:#f3b8b1;background:#fff6f5' : ''}"><span>Intentos fallidos (24 h)</span><b style="${h.fallidos ? 'color:var(--accent)' : ''}">${fmtN(h.fallidos)}</b><small>contraseña o usuario incorrecto</small></a>`;
      $('#ac-tbl').innerHTML = regs.length ? `<div class="tbl-wrap"><table><thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Evento</th><th>Detalle</th><th>IP</th><th>Dispositivo</th></tr></thead><tbody>
        ${regs.map((x) => `<tr><td>${fmtFecha(x.fecha)}</td><td>${x.nombre ? `<b>${esc(x.nombre)}</b> <span class="code">${esc(x.username)}</span>` : `<span class="code">${esc(x.username || '—')}</span>`}</td>
          <td><span class="badge ac-${x.evento}">${EV[x.evento] || x.evento}</span></td><td class="muted">${esc(x.motivo || '')}</td>
          <td class="code">${esc(x.ip || '')}</td><td title="${esc(x.user_agent || '')}">${esc(dispositivo(x.user_agent))}</td></tr>`).join('')}
        </tbody></table></div><p class="muted">${regs.length === 500 ? 'Se muestran los últimos 500 registros; usá los filtros para acotar.' : `${regs.length} registros`}</p>`
        : '<div class="card empty">No hay accesos para el filtro.</div>';
    };
    ['#ac-u', '#ac-e', '#ac-d', '#ac-h'].forEach((sel) => $(sel).addEventListener('change', () => cargar().catch((e) => toast(e.message, true))));
    $('#ac-csv').onclick = () => descargarCSV(`accesos_${hoyISO()}.csv`, [
      ['Fecha', 'Usuario', 'Nombre', 'Evento', 'Detalle', 'IP', 'Dispositivo'],
      ...regs.map((x) => [fmtFecha(x.fecha), x.username || '', x.nombre || '', EV[x.evento] || x.evento, x.motivo || '', x.ip || '', dispositivo(x.user_agent)]),
    ]);
    await cargar();
  }

  // ---------- Proveedores ----------
  VIEWS.proveedores = async (main) => {
    const provs = await api('/api/proveedores');
    const fe = await api('/api/fudo/estado').catch(() => null);
    const u = fe && fe.ultimo;
    const fudoHtml = !fe ? '' : !fe.configurado
      ? `<div class="card" style="background:#faf8f5">🔌 <b>Fudo:</b> sincronización no configurada. Cargá <span class="code">FUDO_API_KEY</span> y <span class="code">FUDO_API_SECRET</span> en Render (Environment) para traer los proveedores automáticamente.</div>`
      : `<div class="card" style="background:#faf8f5;display:flex;gap:14px;align-items:center;flex-wrap:wrap">
          <div style="flex:1;min-width:260px">🔄 <b>Sincronizado con Fudo</b>${fe.minutos ? ` cada ${fe.minutos} min` : ''} · ${fe.vinculados} proveedores vinculados<br>
          <span class="stock-hint">${u ? `Última: ${fmtFecha(u.fin || u.inicio)} · ${u.ok === false ? `<b class="bad">Error: ${esc(u.detalle || '')}</b>` : u.ok ? `${u.leidos} leídos, ${u.creados} nuevos, ${u.actualizados} actualizados, ${u.desactivados} desactivados` : 'en curso…'}` : 'Todavía no se sincronizó.'}
          ${u && u.ok && u.detalle ? `<br>⚠ ${esc(u.detalle).replace(/\n/g, '<br>⚠ ')}` : ''}</span></div>
          <button class="btn sec" id="pv-sync">Sincronizar con Fudo</button></div>`;
    main.innerHTML = `<h1>Proveedores</h1><p class="sub">Para que un proveedor entre al sistema, creá un usuario con rol <b>Proveedor</b> vinculado acá${puede('usuarios') ? ' (en Usuarios)' : ' (lo hace el administrador)'}.</p>
      ${fudoHtml}
      <div class="toolbar"><div class="grow"><label>Buscar</label><input id="pv-q" placeholder="Nombre, CUIT, comentario…"></div>
        <label class="check" style="margin-bottom:10px"><input type="checkbox" id="pv-inac"> Ver inactivos</label>
        <div class="spacer"></div><button class="btn" id="pv-new">+ Nuevo proveedor</button></div>
      <div id="pv-tbl"></div>`;
    const pintarProv = () => {
      const q = $('#pv-q').value.trim().toLowerCase();
      const rows = provs.filter((p) => ($('#pv-inac').checked || p.activo) && (!q || [p.nombre, p.cuit, p.comentario, p.contacto, p.email].join(' ').toLowerCase().includes(q)));
      $('#pv-tbl').innerHTML = `<div class="tbl-wrap"><table><thead><tr><th>Nombre</th><th>CUIT</th><th>Contacto</th><th>Teléfono / Email</th><th>Dirección</th><th>Comentario</th><th class="num">Usuarios</th><th></th></tr></thead><tbody>
      ${rows.length ? rows.map((p) => `<tr class="${p.activo ? '' : 'inactive'}"><td><b>${esc(p.nombre)}</b>${p.fudo_id ? ' <span class="badge b-rol" title="Sincronizado desde Fudo">Fudo</span>' : ''}${p.activo ? '' : ' (inactivo)'}</td><td>${esc(p.cuit || '')}</td><td>${esc(p.contacto || '')}</td>
        <td>${esc(p.telefono || '')}${p.telefono && p.email ? '<br>' : ''}${esc(p.email || '')}</td><td>${esc(p.direccion || '')}</td><td class="muted">${esc(p.comentario || '')}</td>
        <td class="num">${p.usuarios}</td><td class="num"><button class="btn ghost sm" data-ed="${p.id}">Editar</button></td></tr>`).join('') : '<tr><td colspan="8" class="empty">Sin proveedores para el filtro.</td></tr>'}
      </tbody></table></div><p class="muted">${rows.length} de ${provs.length} proveedores</p>`;
      $$('#pv-tbl [data-ed]').forEach((b) => b.addEventListener('click', () => editar(provs.find((x) => x.id == b.dataset.ed))));
    };
    const editar = (p) => {
      const m = modal(`<h2>${p ? 'Editar' : 'Nuevo'} proveedor</h2>${p && p.fudo_id ? `<p class="obs" style="margin-top:-6px">🔄 Vinculado a Fudo (Id ${esc(p.fudo_id)}): nombre, email, teléfono, dirección, CUIT, comentario y estado se actualizan desde Fudo; los cambios hechos acá se pisan en la próxima sincronización. El campo <b>Contacto</b> es solo de esta app.</p>` : ''}<form id="f-pv">
        <div class="f"><label>Razón social / nombre *</label><input name="nombre" value="${esc(p ? p.nombre : '')}" required maxlength="150"></div>
        <div class="row mt"><div class="f"><label>CUIT</label><input name="cuit" value="${esc(p ? p.cuit || '' : '')}" maxlength="20"></div>
          <div class="f"><label>Contacto</label><input name="contacto" value="${esc(p ? p.contacto || '' : '')}" maxlength="120"></div></div>
        <div class="row mt"><div class="f"><label>Email</label><input type="email" name="email" value="${esc(p ? p.email || '' : '')}" maxlength="150"></div>
          <div class="f"><label>Teléfono / WhatsApp</label><input name="telefono" value="${esc(p ? p.telefono || '' : '')}" maxlength="50" placeholder="Celular con código de área: 236 4123456"></div></div>
        <div class="f mt"><label>Dirección</label><input name="direccion" value="${esc(p ? p.direccion || '' : '')}" maxlength="200"></div>
        <div class="f mt"><label>Comentario</label><input name="comentario" value="${esc(p ? p.comentario || '' : '')}" maxlength="1000" placeholder="Ej.: vinos y espumantes"></div>
        ${p ? `<label class="check mt"><input type="checkbox" name="activo" ${p.activo ? 'checked' : ''}> Activo</label>` : ''}
        <div class="form-actions"><button type="button" class="btn sec" data-close>Cancelar</button><button class="btn">Guardar</button></div></form>`);
      $('#f-pv', m).addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.target;
        const body = { nombre: f.nombre.value, cuit: f.cuit.value, contacto: f.contacto.value, email: f.email.value, telefono: f.telefono.value,
          direccion: f.direccion.value, comentario: f.comentario.value, activo: p ? f.activo.checked : true };
        try {
          await api(p ? '/api/proveedores/' + p.id : '/api/proveedores', { method: p ? 'PUT' : 'POST', body });
          closeModal(); toast('Proveedor guardado'); router();
        } catch (err) { toast(err.message, true); }
      });
    };
    $('#pv-new').onclick = () => editar(null);
    ['#pv-q', '#pv-inac'].forEach((sel) => $(sel).addEventListener('input', pintarProv));
    if ($('#pv-sync')) $('#pv-sync').onclick = async () => {
      const b = $('#pv-sync'); b.disabled = true; b.textContent = 'Sincronizando…';
      try {
        const r = await api('/api/fudo/sincronizar', { method: 'POST' });
        toast(`Fudo: ${r.creados} nuevos, ${r.actualizados} actualizados, ${r.desactivados} desactivados`);
        router();
      } catch (err) { toast(err.message, true); b.disabled = false; b.textContent = 'Sincronizar con Fudo'; }
    };
    pintarProv();
  };

  // ---------- Pedidos a proveedores ----------
  const ocAbierta = (o) => o.estado === 'CONFIRMADA' || o.estado === 'PARCIAL';
  function estadoItem(i) {
    if (i.excedente > 0) return `<span class="badge b-RECHAZADO">Excede ${fmtN(i.excedente)}</span>`;
    if (i.pendiente === 0) return '<span class="badge b-COMPLETADO">Completo</span>';
    if (i.cantidad_recibida === 0) return '<span class="badge b-CANCELADO">Sin recibir</span>';
    return `<span class="badge b-PENDIENTE">Faltan ${fmtN(i.pendiente)}</span>`;
  }
  const fmtTam = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

  VIEWS.compras = async (main) => {
    const esProv = S.user.rol === 'PROVEEDOR';
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const provs = esProv ? [] : await api('/api/proveedores');
    main.innerHTML = `
      <h1>${esProv ? 'Mis pedidos' : 'Pedidos a proveedores'}</h1>
      <p class="sub">${esProv ? `Notas de pedido de Vinilo a ${esc(S.user.proveedor)}. Subí el remito o la factura de cada entrega.` : 'Notas de pedido a proveedores: se crean y confirman con el permiso de Compras; al recibir se valida lo entregado contra lo pedido.'}</p>
      <div class="toolbar">
        <div class="f"><label>Estado</label><select id="oc-est"><option value="ABIERTAS">Abiertos</option><option value="">Todos</option>
          ${Object.entries(OC_EST).filter(([k]) => !(esProv && k === 'BORRADOR')).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        ${esProv ? '' : `<div class="f"><label>Proveedor</label><select id="oc-prov"><option value="">Todos</option>${provs.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select></div>`}
        <div class="spacer"></div>${puede('compras') ? '<button class="btn" id="oc-new">+ Nuevo pedido a proveedor</button>' : ''}
      </div><div id="oc-list"></div>`;
    const cargar = async () => {
      const qs = new URLSearchParams();
      if ($('#oc-est').value) qs.set('estado', $('#oc-est').value);
      if (!esProv && $('#oc-prov').value) qs.set('proveedor_id', $('#oc-prov').value);
      const list = await api('/api/oc?' + qs);
      $('#oc-list').innerHTML = list.length ? `<div class="tbl-wrap"><table><thead><tr><th>N°</th><th>Fecha</th>${esProv ? '' : '<th>Proveedor</th>'}<th>Entregar en</th><th>Entrega prevista</th><th>Estado</th>
        <th class="num">Pedido</th><th class="num">Recibido</th><th class="num">Pendiente</th><th class="num">📎</th><th></th></tr></thead><tbody>
        ${list.map((o) => `<tr><td><b>#${o.id}</b></td><td>${fmtFecha(o.creado_en)}</td>${esProv ? '' : `<td>${esc(o.proveedor)}</td>`}<td>${esc(o.almacen)}</td><td>${fmtDia(o.fecha_entrega)}</td>
          <td><span class="badge oc-${o.estado}">${OC_EST[o.estado]}</span></td><td class="num">${fmtN(o.pedido)}</td><td class="num">${fmtN(o.recibido)}</td>
          <td class="num ${o.pendiente && ocAbierta(o) ? 'stock-hint bad' : ''}">${fmtN(o.pendiente)}</td><td class="num">${o.archivos || ''}</td>
          <td class="num"><button class="btn ghost sm" data-ver="${o.id}">Ver</button></td></tr>`).join('')}</tbody></table></div>`
        : '<div class="card empty">No hay pedidos para este filtro.</div>';
      $$('[data-ver]').forEach((b) => b.addEventListener('click', () => verOC(Number(b.dataset.ver), cargar)));
    };
    $('#oc-est').addEventListener('change', () => cargar().catch((e) => toast(e.message, true)));
    if (!esProv) $('#oc-prov').addEventListener('change', () => cargar().catch((e) => toast(e.message, true)));
    if ($('#oc-new')) $('#oc-new').onclick = () => formOC(null, cargar);
    await cargar();
    if (params.get('id')) verOC(Number(params.get('id')), cargar);
  };

  async function formOC(oc, onDone) {
    const [provs, productos] = await Promise.all([api('/api/proveedores'), api('/api/productos')]);
    const activos = productos.filter((p) => p.activo);
    const pMap = new Map(productos.map((p) => [p.id, p]));
    const lineas = oc ? oc.items.map((i) => ({ producto_id: i.producto_id, cantidad: i.cantidad })) : [];
    const m = modal(`<h2>${oc ? `Editar pedido #${oc.id}` : 'Nuevo pedido a proveedor'}</h2>
      <div class="row"><div class="f w"><label>Proveedor *</label><select id="o-prov"><option value="">Seleccionar…</option>
        ${provs.filter((p) => p.activo).map((p) => `<option value="${p.id}" ${oc && oc.proveedor_id === p.id ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></div>
        <div class="f"><label>Entregar en *</label><select id="o-alm">${optAlmacenes(oc ? oc.almacen_id : '', { vacio: 'Seleccionar…' })}</select></div>
        <div class="f s" style="flex-basis:160px"><label>Entrega prevista</label><input type="date" id="o-fecha" value="${oc && oc.fecha_entrega ? oc.fecha_entrega : ''}"></div></div>
      <div class="row mt"><div class="f w"><label>Producto</label><input id="o-prod" list="o-prod-list" autocomplete="off" placeholder="Código o nombre…">
        <datalist id="o-prod-list">${activos.map((p) => `<option value="${esc(p.codigo)} — ${esc(p.nombre)}"></option>`).join('')}</datalist></div>
        <div class="f s"><label>Cantidad</label><input id="o-cant" type="number" min="1" step="1" inputmode="numeric"></div>
        <div><button class="btn sec" id="o-add" type="button">Agregar</button></div></div>
      <div id="o-lines" class="mt"></div>
      <div class="f mt"><label>Observaciones para el proveedor</label><textarea id="o-obs" maxlength="2000">${esc(oc ? oc.observacion || '' : '')}</textarea></div>
      <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn sec" id="o-save">Guardar borrador</button><button class="btn" id="o-conf">Guardar y confirmar</button></div>`, { wide: true });
    const buscar = (txt) => { const c = txt.split(' — ')[0].trim().toUpperCase(); return activos.find((p) => p.codigo.toUpperCase() === c); };
    const pintar = () => {
      $('#o-lines', m).innerHTML = lineas.length ? `<div class="tbl-wrap"><table><thead><tr><th>Código</th><th>Producto</th><th class="num">Cantidad</th><th></th></tr></thead><tbody>
        ${lineas.map((l, i) => { const p = pMap.get(l.producto_id); return `<tr><td class="code">${esc(p.codigo)}</td><td>${esc(p.nombre)} ${badgesAlerta(p)}</td>
          <td class="num"><input type="number" min="1" step="1" value="${l.cantidad}" data-i="${i}" style="width:100px;text-align:right"></td><td class="num"><button class="btn ghost sm" data-del="${i}">✕</button></td></tr>`; }).join('')}
        </tbody><tfoot><tr><td></td><td><b>${lineas.length} productos</b></td><td class="num tot">${fmtN(lineas.reduce((a, l) => a + l.cantidad, 0))}</td><td></td></tr></tfoot></table></div>` : '<p class="muted">Agregá los productos a pedir.</p>';
      $$('#o-lines input[data-i]', m).forEach((inp) => inp.addEventListener('change', () => { lineas[inp.dataset.i].cantidad = Math.max(1, parseInt(inp.value, 10) || 1); pintar(); }));
      $$('#o-lines [data-del]', m).forEach((b) => b.addEventListener('click', () => { lineas.splice(Number(b.dataset.del), 1); pintar(); }));
    };
    const agregar = () => {
      const p = buscar($('#o-prod', m).value);
      const c = parseInt($('#o-cant', m).value, 10);
      if (!p) return toast('Elegí un producto de la lista', true);
      if (!Number.isInteger(c) || c < 1) return toast('Ingresá una cantidad válida', true);
      const ex = lineas.find((l) => l.producto_id === p.id);
      if (ex) ex.cantidad += c; else lineas.push({ producto_id: p.id, cantidad: c });
      $('#o-prod', m).value = ''; $('#o-cant', m).value = ''; $('#o-prod', m).focus();
      pintar();
    };
    $('#o-add', m).onclick = agregar;
    $('#o-prod', m).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#o-cant', m).focus(); } });
    $('#o-cant', m).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } });
    const guardar = async (confirmar) => {
      if (!lineas.length) return toast('Agregá al menos un producto', true);
      if (confirmar && !confirm('Al confirmar, el pedido queda visible para el proveedor y ya no se puede editar. ¿Confirmar?')) return;
      const body = { proveedor_id: $('#o-prov', m).value, almacen_id: $('#o-alm', m).value, fecha_entrega: $('#o-fecha', m).value || null, observacion: $('#o-obs', m).value, items: lineas };
      try {
        let id = oc && oc.id;
        if (oc) {
          await api('/api/oc/' + oc.id, { method: 'PUT', body });
          if (confirmar) await api(`/api/oc/${oc.id}/confirmar`, { method: 'POST' });
        } else {
          id = (await api('/api/oc', { method: 'POST', body: { ...body, confirmar } })).id;
        }
        closeModal(); toast(confirmar ? `Pedido #${id} confirmado y enviado al proveedor` : `Borrador #${id} guardado`);
        await onDone(); actualizarPill();
        verOC(id, onDone);
      } catch (err) { toast(err.message, true); }
    };
    $('#o-save', m).onclick = () => guardar(false);
    $('#o-conf', m).onclick = () => guardar(true);
    pintar();
  }

  async function descargarArchivo(ocId, a) {
    try {
      const res = await fetch(`/api/oc/${ocId}/archivos/${a.id}`, { headers: { Authorization: 'Bearer ' + S.token } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'No se pudo descargar');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = a.nombre_archivo; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) { toast(err.message, true); }
  }

  function leerArchivo(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(new Error('No se pudo leer el archivo'));
      r.readAsDataURL(file);
    });
  }

  function imprimirOC(oc) {
    const w = window.open('', '_blank');
    if (!w) return toast('Habilitá las ventanas emergentes para imprimir', true);
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Nota de pedido #${oc.id}</title>
      <style>body{font-family:Arial,sans-serif;margin:32px;color:#111}h1{margin:0 0 4px;font-size:22px}table{width:100%;border-collapse:collapse;margin-top:18px}
      th,td{border-bottom:1px solid #ccc;padding:7px;text-align:left;font-size:13px}th{background:#f3f3f3}.n{text-align:right}.m{color:#555;font-size:13px}.g{display:flex;justify-content:space-between;gap:20px;margin-top:14px}</style></head><body>
      <h1>VINILO · Nota de pedido N° ${oc.id}</h1><div class="m">Estado: ${OC_EST[oc.estado]} · Emitida ${fmtFecha(oc.confirmado_en || oc.creado_en)}</div>
      <div class="g"><div><b>Proveedor</b><br>${esc(oc.proveedor)}${oc.proveedor_cuit ? '<br>CUIT ' + esc(oc.proveedor_cuit) : ''}${oc.proveedor_email ? '<br>' + esc(oc.proveedor_email) : ''}</div>
      <div><b>Entregar en</b><br>${esc(oc.almacen)}${oc.fecha_entrega ? '<br>Fecha prevista: ' + fmtDia(oc.fecha_entrega) : ''}</div></div>
      <table><thead><tr><th>Código</th><th>Producto</th><th class="n">Cantidad</th><th class="n">Recibido</th></tr></thead><tbody>
      ${oc.items.map((i) => `<tr><td>${esc(i.codigo)}</td><td>${esc(i.nombre)}</td><td class="n">${fmtN(i.cantidad)} ${esc(i.unidad)}</td><td class="n">${fmtN(i.cantidad_recibida)}</td></tr>`).join('')}
      </tbody></table>${oc.observacion ? `<p class="m"><b>Observaciones:</b> ${esc(oc.observacion)}</p>` : ''}
      <script>window.onload=()=>window.print()<\/script></body></html>`);
    w.document.close();
  }

  async function verOC(id, onDone) {
    let oc;
    try { oc = await api('/api/oc/' + id); } catch (err) { return toast(err.message, true); }
    const esProv = S.user.rol === 'PROVEEDOR';
    const compras = puede('compras');
    const r = oc.resumen;
    const puedeSubir = ['CONFIRMADA', 'PARCIAL', 'RECIBIDA', 'CERRADA'].includes(oc.estado) && (esProv || compras || puede('recibir'));
    const pct = r.pedido ? Math.min(100, Math.round(((r.recibido - r.excedente) / r.pedido) * 100)) : 0;
    const m = modal(`
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2 style="margin:0">Pedido a proveedor #${oc.id}</h2><span class="badge oc-${oc.estado}">${OC_EST[oc.estado]}</span>
        <span style="flex:1"></span><button class="btn sec sm" id="v-print">Imprimir</button></div>
      <p class="muted" style="margin-top:8px"><b>${esc(oc.proveedor)}</b> → entregar en <b>${esc(oc.almacen)}</b>${oc.fecha_entrega ? ` · entrega prevista ${fmtDia(oc.fecha_entrega)}` : ''}<br>
        Creado por ${esc(oc.creado_por_nombre)} ${fmtFecha(oc.creado_en)}${oc.confirmado_en ? ` · Confirmado por ${esc(oc.confirmado_por_nombre)} ${fmtFecha(oc.confirmado_en)}` : ''}
        ${oc.cerrado_en ? `<br>${oc.estado === 'ANULADA' ? 'Anulado' : oc.estado === 'RECIBIDA' ? 'Completado' : 'Cerrado'} por ${esc(oc.cerrado_por_nombre || '')} ${fmtFecha(oc.cerrado_en)}${oc.motivo_cierre ? ' · ' + esc(oc.motivo_cierre) : ''}` : ''}</p>
      ${oc.observacion ? `<p class="obs">📝 ${esc(oc.observacion)}</p>` : ''}

      <h2 class="mt" style="font-size:1rem">Validación: pedido vs. recibido</h2>
      ${oc.estado !== 'BORRADOR' ? `<div class="valbar"><div style="width:${pct}%"></div></div>
        <p class="stock-hint" style="margin:4px 0 10px">${r.items_completos} de ${r.items_total} productos completos · Pedido ${fmtN(r.pedido)} · Recibido ${fmtN(r.recibido)} · <b class="${r.pendiente ? 'bad' : ''}">Pendiente ${fmtN(r.pendiente)}</b>${r.excedente ? ` · <b class="bad">Excedente ${fmtN(r.excedente)}</b>` : ''}</p>` : ''}
      <div class="tbl-wrap"><table><thead><tr><th>Código</th><th>Producto</th><th class="num">Pedido</th><th class="num">Recibido</th><th class="num">Pendiente</th><th>Control</th></tr></thead><tbody>
      ${oc.items.map((i) => `<tr><td class="code">${esc(i.codigo)}</td><td>${esc(i.nombre)} ${badgesAlerta(i)}</td><td class="num">${fmtN(i.cantidad)}</td><td class="num">${fmtN(i.cantidad_recibida)}</td>
        <td class="num">${fmtN(i.pendiente)}</td><td>${oc.estado === 'BORRADOR' ? '' : estadoItem(i)}</td></tr>`).join('')}
      </tbody></table></div>

      ${oc.estado === 'BORRADOR' ? '' : `<h2 class="mt" style="font-size:1rem">Remitos y facturas</h2>
      ${oc.archivos.length ? `<div class="tbl-wrap"><table><tbody>${oc.archivos.map((a) => `<tr><td><span class="badge b-rol">${a.tipo}</span> ${esc(a.numero || '')}</td>
        <td>${esc(a.nombre_archivo)} <span class="muted">· ${fmtTam(a.tamano)}</span></td><td class="muted">${esc(a.subido_por_nombre)} · ${fmtFecha(a.subido_en)}</td>
        <td class="num"><button class="btn ghost sm" data-dl="${a.id}">Descargar</button>${ocAbierta(oc) && (a.subido_por === S.user.id || compras) ? `<button class="btn ghost sm" data-rm="${a.id}" title="Eliminar">✕</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="muted">Todavía no se subieron documentos.</p>'}
      ${puedeSubir ? `<div class="card mt" style="background:#faf8f5;margin-bottom:0"><div class="row">
        <div class="f s" style="flex-basis:140px"><label>Tipo</label><select id="u-tipo"><option value="REMITO">Remito</option><option value="FACTURA">Factura</option><option value="OTRO">Otro</option></select></div>
        <div class="f"><label>Número</label><input id="u-num" maxlength="60" placeholder="0001-00001234"></div>
        <div class="f w"><label>Archivo (PDF, foto, Excel… máx. 8 MB)</label><input type="file" id="u-file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.xls,.xlsx,.doc,.docx,.csv,.txt"></div>
        <div><button class="btn" id="u-up">Subir</button></div></div></div>` : ''}`}

      ${oc.recepciones.length ? `<h2 class="mt" style="font-size:1rem">Recepciones</h2>${oc.recepciones.map((rc) => `<p class="obs" style="margin:4px 0"><b>${fmtFecha(rc.fecha)}</b> · ${esc(rc.usuario)} · ${esc(rc.referencia || '')}
        <br>${rc.items.map((x) => `${esc(x.nombre)}: <b>${fmtN(x.cantidad)}</b>`).join(' · ')}${rc.observacion ? `<br>📝 ${esc(rc.observacion)}` : ''}</p>`).join('')}` : ''}

      <div class="form-actions">
        <button class="btn sec" data-close>Cerrar ventana</button>
        ${compras && oc.estado === 'BORRADOR' ? '<button class="btn sec" id="a-edit">Editar</button>' : ''}
        ${compras && (oc.estado === 'BORRADOR' || (oc.estado === 'CONFIRMADA' && r.recibido === 0)) ? '<button class="btn danger" id="a-anular">Anular</button>' : ''}
        ${compras && ocAbierta(oc) ? '<button class="btn danger" id="a-cerrar">Cerrar con faltante</button>' : ''}
        ${compras && oc.estado === 'BORRADOR' ? '<button class="btn" id="a-conf">Confirmar pedido</button>' : ''}
        ${puede('recibir') && ocAbierta(oc) ? '<button class="btn ok" id="a-recibir">Recibir mercadería</button>' : ''}
      </div>`, { wide: true });
    const reabrir = async () => { await onDone(); actualizarPill(); verOC(id, onDone); };
    const accion = async (path, body, msg) => {
      try { await api(`/api/oc/${id}/${path}`, { method: 'POST', body }); toast(msg); await reabrir(); } catch (err) { toast(err.message, true); }
    };
    $('#v-print', m).onclick = () => imprimirOC(oc);
    $$('[data-dl]', m).forEach((b) => b.addEventListener('click', () => descargarArchivo(id, oc.archivos.find((a) => a.id == b.dataset.dl))));
    $$('[data-rm]', m).forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('¿Eliminar este archivo?')) return;
      try { await api(`/api/oc/${id}/archivos/${b.dataset.rm}`, { method: 'DELETE' }); toast('Archivo eliminado'); await reabrir(); } catch (err) { toast(err.message, true); }
    }));
    if ($('#u-up', m)) $('#u-up', m).onclick = async () => {
      const file = $('#u-file', m).files[0];
      if (!file) return toast('Elegí un archivo', true);
      if (file.size > 8 * 1024 * 1024) return toast('El archivo supera los 8 MB', true);
      const btn = $('#u-up', m); btn.disabled = true; btn.textContent = 'Subiendo…';
      try {
        await api(`/api/oc/${id}/archivos`, { method: 'POST', body: { tipo: $('#u-tipo', m).value, numero: $('#u-num', m).value, nombre: file.name, data: await leerArchivo(file) } });
        toast('Documento subido'); await reabrir();
      } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = 'Subir'; }
    };
    if ($('#a-edit', m)) $('#a-edit', m).onclick = () => formOC(oc, onDone);
    if ($('#a-conf', m)) $('#a-conf', m).onclick = () => { if (confirm('Al confirmar, el pedido queda visible para el proveedor y ya no se puede editar. ¿Confirmar?')) accion('confirmar', {}, 'Pedido confirmado'); };
    if ($('#a-anular', m)) $('#a-anular', m).onclick = () => { const mot = prompt('Motivo de la anulación (opcional):'); if (mot !== null) accion('anular', { motivo: mot }, 'Pedido anulado'); };
    if ($('#a-cerrar', m)) $('#a-cerrar', m).onclick = () => { const mot = prompt(`Quedan ${r.pendiente} unidades pendientes. Motivo del cierre:`); if (mot) accion('cerrar', { motivo: mot }, 'Pedido cerrado'); };
    if ($('#a-recibir', m)) $('#a-recibir', m).onclick = () => recibirOC(oc, reabrir);
  }

  function recibirOC(oc, onDone) {
    const remitos = oc.archivos.filter((a) => a.tipo === 'REMITO' && a.numero);
    const m = modal(`<h2>Recibir pedido #${oc.id} · ${esc(oc.proveedor)}</h2>
      <p class="muted">Ingresa a <b>${esc(oc.almacen)}</b>. Cargá lo que llegó físicamente; el sistema lo compara con lo pedido. Si algo no vino, dejalo en 0 y queda pendiente.</p>
      <div class="row"><div class="f"><label>Remito del proveedor</label><input id="r-ref" maxlength="90" value="${esc(remitos.length ? 'Remito ' + remitos[remitos.length - 1].numero : '')}" placeholder="N° de remito"></div></div>
      <div class="tbl-wrap mt"><table><thead><tr><th>Producto</th><th class="num">Pedido</th><th class="num">Ya recibido</th><th class="num">Pendiente</th><th class="num">Recibido ahora</th><th>Resultado</th></tr></thead><tbody>
      ${oc.items.map((i) => `<tr><td>${esc(i.nombre)} ${badgesAlerta(i)}</td><td class="num">${fmtN(i.cantidad)}</td><td class="num">${fmtN(i.cantidad_recibida)}</td><td class="num">${fmtN(i.pendiente)}</td>
        <td class="num"><input type="number" min="0" step="1" data-item="${i.id}" value="${i.pendiente}" style="width:100px;text-align:right"></td><td data-res="${i.id}"></td></tr>`).join('')}
      </tbody></table></div>
      <div class="f mt"><label>Observaciones (estado de la mercadería, cadena de frío, etc.)</label><textarea id="r-obs"></textarea></div>
      <div class="form-actions"><button class="btn sec" data-close>Volver</button><button class="btn sec" id="r-cero">Poner todo en 0</button><button class="btn ok" id="r-ok">Confirmar recepción</button></div>`, { wide: true });
    const calc = () => {
      for (const i of oc.items) {
        const v = parseInt($(`[data-item="${i.id}"]`, m).value, 10) || 0;
        const total = i.cantidad_recibida + v;
        $(`[data-res="${i.id}"]`, m).innerHTML = total > i.cantidad ? `<span class="badge b-RECHAZADO">Excede ${fmtN(total - i.cantidad)}</span>`
          : total === i.cantidad ? '<span class="badge b-COMPLETADO">Completo</span>'
            : `<span class="badge b-PENDIENTE">Quedan ${fmtN(i.cantidad - total)}</span>`;
      }
    };
    $$('[data-item]', m).forEach((inp) => inp.addEventListener('input', calc));
    $('#r-cero', m).onclick = () => { $$('[data-item]', m).forEach((inp) => { inp.value = 0; }); calc(); };
    const enviar = async (aceptar) => {
      const items = $$('[data-item]', m).map((inp) => ({ item_id: Number(inp.dataset.item), cantidad: parseInt(inp.value, 10) || 0 }));
      try {
        const res = await api(`/api/oc/${oc.id}/recibir`, { method: 'POST', body: { items, referencia: $('#r-ref', m).value, observacion: $('#r-obs', m).value, aceptar_excedente: aceptar } });
        closeModal();
        toast(res.estado === 'RECIBIDA' ? `Pedido #${oc.id} recibido completo` : `Recepción registrada · quedan productos pendientes`);
        onDone();
      } catch (err) {
        if (!aceptar && /más de lo pedido/.test(err.message)) {
          if (confirm(err.message + '\n\n¿Aceptar el excedente e ingresarlo al stock?')) enviar(true);
        } else toast(err.message, true);
      }
    };
    $('#r-ok', m).onclick = () => enviar(false);
    calc();
  }


  // ---------- Vinilito (asistente) ----------
  const VN = { abierto: false, historial: [], modo: 'reglas', ejemplos: [], admin: false };
  try { VN.historial = JSON.parse(sessionStorage.getItem('vinilito_hist') || '[]'); } catch (_) { VN.historial = []; }
  const guardarHist = () => { try { sessionStorage.setItem('vinilito_hist', JSON.stringify(VN.historial.slice(-30))); } catch (_) { /* sin storage */ } };
  // Markdown mínimo y seguro: **negrita** y listas con "- "
  function mdLite(txt) {
    const lineas = esc(txt).split('\n');
    let html = '', enLista = false;
    for (const l of lineas) {
      const li = l.match(/^\s*[-•]\s+(.*)$/);
      if (li) { if (!enLista) { html += '<ul>'; enLista = true; } html += `<li>${li[1]}</li>`; continue; }
      if (enLista) { html += '</ul>'; enLista = false; }
      html += l.trim() ? `<p>${l}</p>` : '';
    }
    if (enLista) html += '</ul>';
    return html.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  }

  function montarVinilito() {
    if (S.user.rol === 'PROVEEDOR' || $('#vn-fab')) return;
    if (!['verStock', 'verPedidos', 'verCompras', 'consumir', 'recibir', 'verMovimientos', 'compras'].some(puede)) return;
    const root = document.createElement('div');
    root.innerHTML = `
      <button id="vn-fab" class="vn-fab" aria-label="Preguntale a Vinilito" title="Preguntale a Vinilito"><img src="/vinilito-cara.svg" alt=""><span class="vn-fab-txt">Preguntale a Vinilito</span></button>
      <section id="vn-panel" class="vn-panel" hidden role="dialog" aria-label="Vinilito">
        <header><img src="/vinilito.svg" alt=""><div><b>Vinilito</b><small id="vn-modo">Tu mozo de almacén</small></div>
          <button class="vn-x" id="vn-limpiar" title="Nueva conversación">↺</button><button class="vn-x" id="vn-cerrar" aria-label="Cerrar">✕</button></header>
        <div class="vn-msgs" id="vn-msgs" aria-live="polite"></div>
        <div class="vn-chips" id="vn-chips"></div>
        <form id="vn-form" class="vn-form"><input id="vn-in" autocomplete="off" maxlength="1000" placeholder="Ej.: ¿Cuántas Coca-Cola hay en el Galpón?"><button class="btn" aria-label="Enviar">➤</button></form>
      </section>`;
    document.body.appendChild(root);
    $('#vn-fab').onclick = () => abrirVinilito(!VN.abierto);
    $('#vn-cerrar').onclick = () => abrirVinilito(false);
    $('#vn-limpiar').onclick = () => { VN.historial = []; guardarHist(); pintarVinilito(); };
    $('#vn-form').addEventListener('submit', (e) => { e.preventDefault(); preguntarVinilito($('#vn-in').value); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && VN.abierto) abrirVinilito(false); });
    api('/api/vinilito').then((r) => { VN.modo = r.modo; VN.ejemplos = r.ejemplos; VN.admin = !!r.admin; if (VN.admin) $('#vn-in').placeholder = 'Preguntame o pedime cualquier cosa de la app…'; pintarVinilito(); }).catch(() => {});
  }
  function abrirVinilito(si) {
    VN.abierto = si;
    $('#vn-panel').hidden = !si;
    $('#vn-fab').classList.toggle('on', si);
    if (si) { pintarVinilito(); setTimeout(() => $('#vn-in').focus(), 50); }
  }
  function pintarVinilito(pensando = false) {
    const box = $('#vn-msgs');
    if (!box) return;
    const saludo = { rol: 'vinilito', texto: VN.admin ? `¡Hola ${S.user.nombre.split(' ')[0]}! Soy **Vinilito** 🍕, en modo administrador: puedo consultar **todo** lo de la app (ventas, gastos, sueldos, fichadas, reservas, bancos, stock…) y hacer cosas por vos. Lo que cambie datos te lo dejo con un botón para que lo confirmes.` : `¡Hola ${S.user.nombre.split(' ')[0]}! Soy **Vinilito** 🍕. ¿Qué te traigo? Preguntame por stock, reposición, vencimientos, pedidos o consumos.` };
    box.innerHTML = [saludo, ...VN.historial].map((m) => `<div class="vn-m ${m.rol === 'yo' ? 'yo' : 'vn'}">${m.rol === 'yo' ? '' : '<img src="/vinilito-cara.svg" alt="">'}
      <div class="vn-b">${m.rol === 'yo' ? `<p>${esc(m.texto)}</p>` : mdLite(m.texto)}${(m.acciones || []).map((a) => `<a class="vn-acc" href="${esc(a.link)}">${esc(a.texto)} →</a>`).join('')}
      ${(m.confirmar || []).map((c) => `<div class="vn-conf ${c.estado ? 'hecha' : ''}" data-conf="${esc(c.id)}"><span>⚠️ ${esc(c.resumen)}</span>${c.estado ? `<b>${c.estado === 'ok' ? '✔ Hecho' : c.estado === 'no' ? 'Descartado' : '✕ ' + esc(c.estado)}</b>` : '<div><button type="button" class="btn sm" data-si>Confirmar</button><button type="button" class="btn ghost sm" data-no>Descartar</button></div>'}</div>`).join('')}</div></div>`).join('')
      + (pensando ? '<div class="vn-m vn"><img src="/vinilito-cara.svg" alt=""><div class="vn-b vn-typing"><span></span><span></span><span></span></div></div>' : '');
    box.scrollTop = box.scrollHeight;
    $('#vn-chips').innerHTML = VN.historial.length ? '' : (VN.ejemplos || []).slice(0, 4).map((e) => `<button type="button" class="vn-chip">${esc(e)}</button>`).join('');
    $$('#vn-chips .vn-chip').forEach((c) => c.addEventListener('click', () => preguntarVinilito(c.textContent)));
    $$('#vn-msgs .vn-acc').forEach((a) => a.addEventListener('click', () => { if (window.innerWidth < 860) abrirVinilito(false); }));
    $$('#vn-msgs [data-conf]').forEach((d) => {
      const c = VN.historial.flatMap((m) => m.confirmar || []).find((x) => x.id === d.dataset.conf); if (!c || c.estado) return;
      const si = d.querySelector('[data-si]'), no = d.querySelector('[data-no]');
      si.onclick = async () => { si.disabled = no.disabled = true; si.textContent = 'Haciendo…';
        try { const r = await api(`/api/vinilito/confirmar/${c.id}`, { method: 'POST' }); c.estado = r.ok ? 'ok' : (r.error || 'error');
          VN.historial.push({ rol: 'vinilito', texto: r.ok ? `Listo ✅ ${c.resumen}` : `No se pudo 😬: ${r.error}` }); }
        catch (e) { c.estado = e.message; VN.historial.push({ rol: 'vinilito', texto: `No se pudo 😬: ${e.message}` }); }
        guardarHist(); pintarVinilito(); };
      no.onclick = () => { c.estado = 'no'; api(`/api/vinilito/descartar/${c.id}`, { method: 'POST' }).catch(() => {}); guardarHist(); pintarVinilito(); };
    });
    $('#vn-modo').textContent = VN.modo === 'claude' ? 'Tu mozo de almacén · con IA' : 'Tu mozo de almacén';
  }
  async function preguntarVinilito(txt) {
    txt = String(txt || '').trim();
    if (!txt) return;
    $('#vn-in').value = '';
    const previo = VN.historial.slice(-8).map((m) => ({ rol: m.rol, texto: m.texto }));
    VN.historial.push({ rol: 'yo', texto: txt });
    pintarVinilito(true);
    try {
      const r = await api('/api/vinilito', { method: 'POST', body: { mensaje: txt, historial: previo } });
      VN.historial.push({ rol: 'vinilito', texto: r.texto, acciones: r.acciones || [], confirmar: r.confirmar || [] });
    } catch (err) {
      VN.historial.push({ rol: 'vinilito', texto: `Uy, se me cayó la bandeja 😬: ${err.message}` });
    }
    guardarHist();
    pintarVinilito();
  }

  // ===== Bancos y billeteras: cuentas, movimientos, importación de extractos, Mercado Pago, reglas y resumen =====
  const FZ = { cfg: null };
  const fzHoy = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const fzMas = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const fzImp = (n) => `<span class="${n < 0 ? 'cp-neg' : 'cp-desc'}">${n < 0 ? '−' : '+'}${pesos2(Math.abs(n))}</span>`;
  const FZ_TIPO = { BANCO: '🏦 Banco', BILLETERA: '📱 Billetera', EFECTIVO: '💵 Efectivo', OTRA: 'Otra' };
  const fzOpts = (lista, sel, vacio) => `${vacio != null ? `<option value="">${esc(vacio)}</option>` : ''}${lista.map((x) => `<option value="${x.id}" ${String(sel) === String(x.id) ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}`;
  async function fzCfg(forzar) { if (forzar || !FZ.cfg) FZ.cfg = await api('/api/fin/config'); return FZ.cfg; }

  VIEWS.finanzas = async (main) => {
    const qs = new URLSearchParams(location.hash.split('?')[1] || '');
    const tab = qs.get('t') || 'res';
    const T = [['res', 'Resumen'], ['mov', 'Movimientos'], ['imp', 'Importar extracto'], ['cta', 'Cuentas'], ['reg', 'Reglas']];
    main.innerHTML = `<h1>Bancos y billeteras</h1><p class="sub">Los movimientos de cada banco y de Mercado Pago en un solo lugar: de qué local es cada uno, en qué categoría va y cuánto hay en cada cuenta.</p>
      <div class="tabs gf-tabs">${T.map(([k, t]) => `<a class="${tab === k ? 'on' : ''}" href="#/finanzas?t=${k}">${t}</a>`).join('')}</div><div id="fz-body"><p class="muted">Cargando…</p></div>`;
    const body = $('#fz-body');
    const C = await fzCfg(true);
    if (!C.cuentas.length && tab !== 'cta') {
      body.innerHTML = `<div class="card empty"><b>Empezá cargando tus cuentas.</b><br>Por ejemplo «Banco Provincia · Cuenta corriente» (los movimientos se importan del archivo que bajás del banco) y «Mercado Pago · Galpón» (se trae solo con la API).<br><br><a class="btn" href="#/finanzas?t=cta">+ Cargar cuentas</a></div>`;
      return;
    }
    if (tab === 'mov') return fzMovimientos(body, C, qs);
    if (tab === 'imp') return fzImportar(body, C, qs);
    if (tab === 'cta') return fzCuentas(body, C);
    if (tab === 'reg') return fzReglas(body, C);
    return fzResumen(body, C);
  };

  // ----- Resumen -----
  async function fzResumen(body, C) {
    const h = fzHoy(), mes1 = h.slice(0, 8) + '01';
    const PRE = [['mes', 'Este mes', mes1, h], ['30', 'Últimos 30 días', fzMas(h, -29), h], ['90', 'Últimos 3 meses', fzMas(h, -89), h], ['ant', 'Mes pasado', fzMas(mes1, -1).slice(0, 8) + '01', fzMas(mes1, -1)], ['año', 'Este año', h.slice(0, 4) + '-01-01', h]];
    const activas = C.cuentas.filter((c) => c.activa);
    body.innerHTML = `<div class="fz-ctas">${activas.map((c) => `<a class="card fz-cta" href="#/finanzas?t=mov&cuenta=${c.id}"><small>${FZ_TIPO[c.tipo]}${c.sucursal ? ' · ' + esc(c.sucursal) : ''}</small><b>${esc(c.nombre)}</b>
        <span class="fz-saldo ${c.saldo < 0 ? 'cp-neg' : ''}">${pesos2(c.saldo)}</span>
        <small class="muted">${c.saldo_banco != null && Math.abs(c.saldo_banco - c.saldo) >= 1 ? `Según el banco: ${pesos2(c.saldo_banco)} · ` : ''}${c.ultimo ? 'Último mov. ' + fmtDia(c.ultimo) : 'Sin movimientos'}</small>
        ${c.origen === 'MP' ? `<small class="${c.sync_error ? 'cp-neg' : 'muted'}">${c.sync_error ? '⚠️ ' + esc(c.sync_error) : c.sync_en ? '↻ Sincronizado ' + fmtFecha(c.sync_en) : c.token_ok ? '↻ Se sincroniza sola cada 30 min' : '⚠️ Falta cargar el token'}</small>` : ''}</a>`).join('')}</div>
      <p class="stock-hint">El saldo se calcula con el saldo inicial de cada cuenta más los movimientos cargados. Si importás el extracto completo, «según el banco» te muestra el último saldo que figura en el archivo para que los compares.</p>
      <div class="toolbar"><div class="su-pres">${PRE.map(([k, t]) => `<button class="vp-cat" data-p="${k}">${t}</button>`).join('')}</div>
        <div class="f"><label>Desde</label><input type="date" id="fr-d"></div><div class="f"><label>Hasta</label><input type="date" id="fr-h"></div>
        <div class="f"><label>Local</label><select id="fr-s"><option value="">Todos</option>${fzOpts(C.sucursales, '')}<option value="0">Sin local</option></select></div>
        <div class="f"><label>Cuenta</label><select id="fr-c">${fzOpts(C.cuentas, '', 'Todas')}</select></div></div>
      <div id="fr-out"></div>`;
    const ver = async () => {
      const p = new URLSearchParams({ desde: $('#fr-d').value, hasta: $('#fr-h').value, suc: $('#fr-s').value, cuenta: $('#fr-c').value });
      const out = $('#fr-out'); out.innerHTML = '<p class="muted">Calculando…</p>';
      const R = await api('/api/fin/resumen?' + p);
      const ing = R.por_cuenta.reduce((t, x) => t + x.ing, 0), egr = R.por_cuenta.reduce((t, x) => t + x.egr, 0);
      const sinCat = R.por_categoria.find((x) => x.k === 'Sin categoría');
      const link = (extra) => `#/finanzas?t=mov&${new URLSearchParams({ desde: $('#fr-d').value, hasta: $('#fr-h').value, ...extra })}`;
      const tabla = (tit, lista, clave) => { const mx = Math.max(1, ...lista.map((x) => Math.max(x.ing, x.egr)));
        return `<div class="card fz-res"><h3>${tit}</h3><table><thead><tr><th></th><th class="num">Ingresos</th><th class="num">Egresos</th><th class="num">Neto</th></tr></thead><tbody>
        ${lista.map((x) => `<tr><td>${clave ? `<a href="${link(clave(x))}">${esc(x.k)}</a>` : esc(x.k)}<div class="fz-bar"><i class="in" style="width:${(x.ing / mx) * 100}%"></i><i class="out" style="width:${(x.egr / mx) * 100}%"></i></div></td>
          <td class="num">${x.ing ? pesos2(x.ing) : '—'}</td><td class="num">${x.egr ? pesos2(x.egr) : '—'}</td><td class="num">${fzImp(x.ing - x.egr)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Sin movimientos en el período</td></tr>'}</tbody></table></div>`; };
      const catId = (n) => { const c = C.categorias.find((x) => x.nombre === n); return c ? { cat: c.id } : { cat: 0 }; };
      out.innerHTML = `<div class="co-tiles"><div class="co-tile"><small>Ingresos</small><b class="cp-desc">${pesos2(ing)}</b></div><div class="co-tile"><small>Egresos</small><b class="cp-neg">${pesos2(egr)}</b></div>
          <div class="co-tile vp-hero fz-hero"><small>Neto del período</small><b>${(ing - egr < 0 ? '−' : '') + pesos2(Math.abs(ing - egr))}</b></div></div>
        ${sinCat ? `<div class="card hs-aviso">🏷️ Hay <b>${sinCat.n}</b> movimientos sin categoría. <a href="${link({ cat: 0 })}">Clasificalos</a> o armá <a href="#/finanzas?t=reg">reglas</a> para que se clasifiquen solos.</div>` : ''}
        <div class="vs-2">${tabla('Por categoría', R.por_categoria, (x) => catId(x.k))}${tabla('Por local', R.por_local, (x) => { const s = C.sucursales.find((y) => y.nombre === x.k); return { suc: s ? s.id : 0 }; })}</div>
        <div class="vs-2">${tabla('Por cuenta', R.por_cuenta, (x) => { const c = C.cuentas.find((y) => y.nombre === x.k); return c ? { cuenta: c.id } : {}; })}${tabla('Por mes', R.por_mes.map((x) => ({ ...x, k: `${MESES[Number(x.k.slice(5)) - 1]} ${x.k.slice(0, 4)}` })))}</div>`;
    };
    const poner = (k) => { const p = PRE.find((x) => x[0] === k); $('#fr-d').value = p[2]; $('#fr-h').value = p[3]; $$('[data-p]', body).forEach((b) => b.classList.toggle('on', b.dataset.p === k)); ver(); };
    $$('[data-p]', body).forEach((b) => (b.onclick = () => poner(b.dataset.p)));
    ['#fr-d', '#fr-h'].forEach((s) => ($(s).onchange = () => { $$('[data-p]', body).forEach((b) => b.classList.remove('on')); ver(); }));
    ['#fr-s', '#fr-c'].forEach((s) => ($(s).onchange = ver));
    poner('mes');
  }

  // ----- Movimientos -----
  async function fzMovimientos(body, C, qs) {
    const h = fzHoy();
    const F = { desde: qs.get('desde') || fzMas(h, -60), hasta: qs.get('hasta') || h, cuenta: qs.get('cuenta') || '', suc: qs.get('suc') || '', cat: qs.get('cat') || '', tipo: qs.get('tipo') || '', q: qs.get('q') || '' };
    body.innerHTML = `<div class="toolbar fz-fil">
        <div class="f"><label>Desde</label><input type="date" id="fm-d" value="${F.desde}"></div><div class="f"><label>Hasta</label><input type="date" id="fm-h" value="${F.hasta}"></div>
        <div class="f"><label>Cuenta</label><select id="fm-c">${fzOpts(C.cuentas, F.cuenta, 'Todas')}</select></div>
        <div class="f"><label>Local</label><select id="fm-s"><option value="">Todos</option>${fzOpts(C.sucursales, F.suc)}<option value="0" ${F.suc === '0' ? 'selected' : ''}>Sin local</option></select></div>
        <div class="f"><label>Categoría</label><select id="fm-k"><option value="">Todas</option><option value="0" ${F.cat === '0' ? 'selected' : ''}>🏷️ Sin categoría</option>${fzOpts(C.categorias, F.cat)}</select></div>
        <div class="f"><label>Tipo</label><select id="fm-t"><option value="">Todos</option><option value="in" ${F.tipo === 'in' ? 'selected' : ''}>Ingresos</option><option value="out" ${F.tipo === 'out' ? 'selected' : ''}>Egresos</option></select></div>
        <div class="f fz-q"><label>Buscar</label><input id="fm-q" value="${esc(F.q)}" placeholder="Texto, CUIT, nombre, referencia…"></div>
      </div>
      <div class="toolbar"><button class="btn sec" id="fm-man">+ Movimiento a mano</button><button class="btn sec" id="fm-dl">⬇ Descargar</button><a class="btn ghost" href="#/finanzas?t=imp">⇪ Importar extracto</a></div>
      <div id="fm-out"><p class="muted">Cargando…</p></div>`;
    let D = null; const sel = new Set();
    const leer = () => ({ desde: $('#fm-d').value, hasta: $('#fm-h').value, cuenta: $('#fm-c').value, suc: $('#fm-s').value, cat: $('#fm-k').value, tipo: $('#fm-t').value, q: $('#fm-q').value.trim() });
    const cargar = async () => {
      const f = leer(); const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== ''));
      history.replaceState(null, '', `#/finanzas?t=mov&${p}`);
      D = await api('/api/fin/movimientos?' + p); sel.clear(); pintar();
    };
    const barra = () => {
      const b = $('#fm-bulk'); if (!b) return;
      b.hidden = !sel.size; $('#fm-n').textContent = `${sel.size} seleccionado${sel.size === 1 ? '' : 's'}`;
      const tot = D.movimientos.filter((m) => sel.has(m.id)).reduce((t, m) => t + m.importe, 0); $('#fm-st').innerHTML = fzImp(tot);
    };
    const pintar = () => {
      const t = D.total, out = $('#fm-out');
      out.innerHTML = `<div class="co-tiles"><div class="co-tile"><small>Ingresos</small><b class="cp-desc">${pesos2(t.ingresos)}</b></div><div class="co-tile"><small>Egresos</small><b class="cp-neg">${pesos2(Math.abs(t.egresos))}</b></div>
          <div class="co-tile"><small>Neto</small><b class="${t.ingresos + t.egresos < 0 ? 'cp-neg' : 'cp-desc'}">${(t.ingresos + t.egresos < 0 ? '−' : '+') + pesos2(Math.abs(t.ingresos + t.egresos))}</b><span class="muted">${t.n} movimientos</span></div>
          <div class="co-tile"><small>Para revisar</small><b>${t.sin_cat}</b><span class="muted">sin categoría · ${t.sin_suc} sin local</span></div></div>
        ${t.n > D.movimientos.length ? `<p class="stock-hint">Se muestran los ${D.movimientos.length} más recientes de ${t.n}. Acotá las fechas o los filtros para ver el resto (los totales sí son de todo).</p>` : ''}
        <div class="card fz-bulk" id="fm-bulk" hidden><b id="fm-n"></b> <span id="fm-st"></span>
          <select id="fb-cat"><option value="">Poner categoría…</option>${fzOpts(C.categorias, '')}<option value="-">(Quitar categoría)</option></select>
          <select id="fb-suc"><option value="">Poner local…</option>${fzOpts(C.sucursales, '')}<option value="-">(Sin local)</option></select>
          <button class="btn ghost sm" id="fb-x">Deseleccionar</button></div>
        ${D.movimientos.length ? `<div class="tbl-wrap"><table class="fz-tbl"><thead><tr><th><input type="checkbox" id="fm-all"></th><th>Fecha</th><th>Detalle</th><th>Cuenta</th><th>Categoría</th><th>Local</th><th class="num">Importe</th></tr></thead><tbody>
        ${D.movimientos.map((m) => `<tr data-id="${m.id}" class="${sel.has(m.id) ? 'sel' : ''}"><td><input type="checkbox" data-ck="${m.id}" ${sel.has(m.id) ? 'checked' : ''}></td><td class="nw">${fmtDia(m.fecha)}</td>
          <td class="fz-det"><b>${esc(m.descripcion || '—')}</b>${m.contraparte ? `<small>${esc(m.contraparte)}</small>` : ''}${m.referencia && !/^0+$/.test(m.referencia) ? `<small class="muted">Ref. ${esc(m.referencia)}</small>` : ''}${m.notas ? `<small>📝 ${esc(m.notas)}</small>` : ''}</td>
          <td><small>${esc(m.cuenta)}</small>${m.origen === 'MP' ? ' <span class="badge b-PENDIENTE">MP</span>' : m.origen === 'MANUAL' ? ' <span class="badge b-BORRADOR">a mano</span>' : ''}</td>
          <td>${m.categoria ? `${esc(m.categoria)}${m.clasificado === 'REGLA' ? ' <small class="muted" title="Clasificado por una regla">⚙</small>' : ''}` : '<span class="muted">🏷️ Sin categoría</span>'}</td>
          <td>${m.sucursal ? esc(m.sucursal) : '<span class="muted">—</span>'}</td><td class="num nw">${fzImp(m.importe)}${m.saldo != null ? `<small class="muted">Saldo ${pesos2(m.saldo)}</small>` : ''}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="card empty">No hay movimientos con esos filtros.</div>'}`;
      $$('[data-ck]', out).forEach((c) => (c.onclick = (e) => { e.stopPropagation(); const id = Number(c.dataset.ck); c.checked ? sel.add(id) : sel.delete(id); c.closest('tr').classList.toggle('sel', c.checked); barra(); }));
      const all = $('#fm-all'); if (all) all.onclick = () => { D.movimientos.forEach((m) => (all.checked ? sel.add(m.id) : sel.delete(m.id))); $$('[data-ck]', out).forEach((c) => { c.checked = all.checked; c.closest('tr').classList.toggle('sel', all.checked); }); barra(); };
      $$('tr[data-id]', out).forEach((tr) => (tr.onclick = (e) => { if (e.target.closest('input')) return; editar(D.movimientos.find((m) => m.id === Number(tr.dataset.id))); }));
      const masivo = async (campo, v) => { if (!v) return; const r = await api('/api/fin/movimientos/editar', { method: 'POST', body: { ids: [...sel], [campo]: v === '-' ? null : Number(v) } }); toast(`Listo: ${r.cambiados} movimientos`); cargar(); };
      if ($('#fb-cat')) { $('#fb-cat').onchange = (e) => masivo('categoria_id', e.target.value).catch((x) => toast(x.message, true)); $('#fb-suc').onchange = (e) => masivo('sucursal_id', e.target.value).catch((x) => toast(x.message, true)); $('#fb-x').onclick = () => { sel.clear(); pintar(); }; }
      barra();
    };
    const editar = (m) => {
      const cats = C.categorias.filter((c) => c.tipo === 'AMBOS' || (m.importe > 0) === (c.tipo === 'INGRESO'));
      const suger = String(m.contraparte || m.descripcion || '').replace(/\s+\d[\d\s./-]*$/, '').trim().slice(0, 40);
      const d = m.datos || {};
      modal(`<h2>${fzImp(m.importe)} <small class="muted">${fmtDia(m.fecha)}</small></h2>
        <p><b>${esc(m.descripcion)}</b>${m.contraparte ? `<br>${esc(m.contraparte)}` : ''}<br><small class="muted">${esc(m.cuenta)}${m.referencia ? ' · Ref. ' + esc(m.referencia) : ''}${d.mp_id ? ` · Pago MP ${esc(d.mp_id)}` : ''}${d.store_id ? ` · Tienda ${esc(d.store_id)}${d.pos_id ? ' / caja ' + esc(d.pos_id) : ''}` : ''}</small></p>
        <div class="row"><div class="f"><label>Categoría</label><select id="me-c"><option value="">Sin categoría</option>${fzOpts(cats, m.categoria_id)}</select></div>
          <div class="f"><label>Local</label><select id="me-s"><option value="">Sin local</option>${fzOpts(C.sucursales, m.sucursal_id)}</select></div></div>
        <div class="f"><label>Notas</label><input id="me-n" value="${esc(m.notas || '')}" placeholder="Ej.: factura 0003-1234 de la distribuidora"></div>
        <label class="check"><input type="checkbox" id="me-r"> Crear una regla: los movimientos que digan <input id="me-rt" value="${esc(suger)}" class="fz-in"> van siempre a esta categoría y local</label>
        <div class="form-actions">${m.origen === 'MANUAL' ? '<button class="btn ghost" id="me-del">Borrar</button>' : ''}<button class="btn sec" data-close>Cancelar</button><button class="btn" id="me-ok">Guardar</button></div>`);
      $('#me-rt').oninput = () => ($('#me-r').checked = true);
      $('#me-ok').onclick = async () => {
        try {
          const cat = $('#me-c').value, suc = $('#me-s').value;
          await api('/api/fin/movimientos/editar', { method: 'POST', body: { ids: [m.id], categoria_id: cat ? Number(cat) : null, sucursal_id: suc ? Number(suc) : null, notas: $('#me-n').value } });
          if ($('#me-r').checked) {
            await api('/api/fin/reglas', { method: 'POST', body: { texto: $('#me-rt').value, categoria_id: cat || null, sucursal_id: suc || null, signo: m.importe < 0 ? -1 : 1 } });
            const r = await api('/api/fin/reglas/aplicar', { method: 'POST' }); toast(`Regla creada · se aplicó a ${r.cambiados} movimientos más`);
          } else toast('Guardado');
          closeModal(); FZ.cfg = null; cargar();
        } catch (e) { toast(e.message, true); }
      };
      if ($('#me-del')) $('#me-del').onclick = async () => { try { await api(`/api/fin/movimientos/${m.id}`, { method: 'DELETE' }); closeModal(); cargar(); } catch (e) { toast(e.message, true); } };
    };
    $('#fm-man').onclick = () => {
      modal(`<h2>Movimiento a mano</h2><p class="muted">Para lo que no viene en ningún extracto, por ejemplo la caja de efectivo.</p>
        <div class="row"><div class="f"><label>Cuenta</label><select id="mm-c">${fzOpts(C.cuentas.filter((c) => c.activa), F.cuenta)}</select></div><div class="f"><label>Fecha</label><input type="date" id="mm-f" value="${fzHoy()}"></div></div>
        <div class="row"><div class="f"><label>Tipo</label><select id="mm-t"><option value="-1">Egreso (sale plata)</option><option value="1">Ingreso (entra plata)</option></select></div><div class="f"><label>Importe</label><input type="number" step="0.01" min="0" id="mm-i"></div></div>
        <div class="f"><label>Descripción</label><input id="mm-d" placeholder="Ej.: Pago en efectivo al verdulero"></div>
        <div class="row"><div class="f"><label>Categoría</label><select id="mm-k"><option value="">Sin categoría</option>${fzOpts(C.categorias, '')}</select></div><div class="f"><label>Local</label><select id="mm-s"><option value="">Sin local</option>${fzOpts(C.sucursales, '')}</select></div></div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="mm-ok">Guardar</button></div>`);
      $('#mm-ok').onclick = async () => {
        try { await api('/api/fin/movimientos', { method: 'POST', body: { cuenta_id: $('#mm-c').value, fecha: $('#mm-f').value, importe: Number($('#mm-t').value) * Math.abs(Number($('#mm-i').value)), descripcion: $('#mm-d').value, categoria_id: $('#mm-k').value || null, sucursal_id: $('#mm-s').value || null } }); closeModal(); toast('Movimiento cargado'); cargar(); }
        catch (e) { toast(e.message, true); }
      };
    };
    $('#fm-dl').onclick = () => descargarExcel(`Movimientos ${$('#fm-d').value} a ${$('#fm-h').value}.xlsx`, [{ nombre: 'Movimientos', totales: true, formatos: { 6: 'pesos', 7: 'pesos' }, filas: [
      ['Fecha', 'Cuenta', 'Descripción', 'Contraparte', 'Categoría', 'Local', 'Importe', 'Saldo', 'Referencia', 'Notas', 'Origen'],
      ...D.movimientos.map((m) => [fmtDia(m.fecha), m.cuenta, m.descripcion, m.contraparte || '', m.categoria || '', m.sucursal || '', m.importe, m.saldo == null ? '' : m.saldo, m.referencia || '', m.notas || '', m.origen])] }]);
    let tq; $('#fm-q').oninput = () => { clearTimeout(tq); tq = setTimeout(() => cargar().catch((e) => toast(e.message, true)), 350); };
    ['#fm-d', '#fm-h', '#fm-c', '#fm-s', '#fm-k', '#fm-t'].forEach((s) => ($(s).onchange = () => cargar().catch((e) => toast(e.message, true))));
    await cargar();
  }

  // ----- Lectura de archivos del banco (en el navegador) -----
  const fzNum = (v) => {
    if (typeof v === 'number') return v;
    let s = String(v == null ? '' : v).trim(); if (!s) return null;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/-\s*$/.test(s)) { neg = true; s = s.replace(/-\s*$/, ''); }
    s = s.replace(/ARS|U\$S|USD|\$|\s/gi, '');
    if (s.startsWith('-')) { neg = !neg; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
    if (!/^[\d.,]+$/.test(s)) return null;
    const uc = s.lastIndexOf(','), up = s.lastIndexOf('.');
    if (uc >= 0 && up >= 0) s = uc > up ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (uc >= 0) s = (s.match(/,/g).length > 1 ? s.replace(/,/g, '') : s.replace(',', '.'));
    else if (up >= 0 && (s.match(/\./g).length > 1 || /^\d{1,3}\.\d{3}$/.test(s))) s = s.replace(/\./g, '');
    const n = Number(s); return Number.isFinite(n) ? (neg ? -n : n) : null;
  };
  const FZ_MES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, jan: 1, apr: 4, aug: 8, dec: 12 };
  const fzFecha = (v) => {
    if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400e3)).toISOString().slice(0, 10);
    const s = String(v == null ? '' : v).trim(); let m;
    const arm = (y, mo, d) => { y = Number(y); if (y < 100) y += 2000; mo = Number(mo); d = Number(d); if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y > 1990 && y < 2100)) return null; return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
    if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return arm(m[1], m[2], m[3]);
    if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/))) return arm(m[3], m[2], m[1]);
    if ((m = s.match(/^(\d{1,2})[-/ .]([a-záé]{3})[a-z.]*[-/ .](\d{2,4})/i)) && FZ_MES[m[2].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')]) return arm(m[3], FZ_MES[m[2].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')], m[1]);
    if ((m = s.match(/^(\d{2})(\d{2})(\d{4})$/))) return arm(m[3], m[2], m[1]);
    return null;
  };
  function fzCsv(txt) {
    const lineas = txt.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
    const muestra = lineas.slice(0, 40);
    const sep = ['\t', ';', '|', ','].map((c) => [c, muestra.reduce((t, l) => t + (l.split(c).length - 1), 0)]).sort((a, b) => b[1] - a[1])[0][0];
    return lineas.map((l) => { const out = []; let cur = '', q = false;
      for (let i = 0; i < l.length; i++) { const ch = l[i];
        if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
        else if (ch === '"' && !cur.trim()) q = true; else if (ch === sep) { out.push(cur.trim()); cur = ''; } else cur += ch; }
      out.push(cur.trim()); return out; });
  }
  async function fzUnzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf), files = {};
    let e = buf.byteLength - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('El archivo no es un Excel válido');
    let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true);
    for (let i = 0; i < n; i++) {
      const met = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), fl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const nom = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + fl));
      files[nom] = { met, csz, off }; p += 46 + fl + xl + cl;
    }
    return async (nom) => { const f = files[nom]; if (!f) return null;
      const ini = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), raw = u8.subarray(ini, ini + f.csz);
      if (f.met === 0) return new TextDecoder().decode(raw);
      const ds = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(ds).text(); };
  }
  async function fzXlsx(buf) {
    const leer = await fzUnzip(buf), X = (t) => new DOMParser().parseFromString(t, 'application/xml');
    const ss = []; const sst = await leer('xl/sharedStrings.xml');
    if (sst) X(sst).querySelectorAll('si').forEach((si) => ss.push([...si.getElementsByTagName('t')].map((t) => t.textContent).join('')));
    let hoja = 'xl/worksheets/sheet1.xml';
    const wb = await leer('xl/workbook.xml'), rels = await leer('xl/_rels/workbook.xml.rels');
    if (wb && rels) { const s1 = X(wb).getElementsByTagName('sheet')[0]; const rid = s1 && (s1.getAttribute('r:id') || s1.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
      const r = [...X(rels).getElementsByTagName('Relationship')].find((x) => x.getAttribute('Id') === rid); if (r) hoja = 'xl/' + r.getAttribute('Target').replace(/^\/?xl\//, '').replace(/^\//, ''); }
    const xml = await leer(hoja); if (!xml) throw new Error('No encontré la hoja del Excel');
    const col = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
    return [...X(xml).getElementsByTagName('row')].map((row) => { const out = [];
      [...row.getElementsByTagName('c')].forEach((c) => { const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], i = col(c.getAttribute('r') || 'A');
        let val = '';
        if (t === 's') val = ss[Number(v && v.textContent)] || ''; else if (t === 'inlineStr') val = [...c.getElementsByTagName('t')].map((x) => x.textContent).join(''); else if (v) val = t === 'str' || t === 'b' ? v.textContent : Number(v.textContent);
        out[i] = val; });
      return Array.from(out, (x) => (x == null ? '' : x)); });
  }
  function fzHtml(txt) {
    const d = new DOMParser().parseFromString(txt, 'text/html');
    const tablas = [...d.querySelectorAll('table')].sort((a, b) => b.rows.length - a.rows.length);
    if (!tablas.length) throw new Error('No encontré una tabla en el archivo');
    return [...tablas[0].rows].map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()));
  }
  async function fzLeerArchivo(file) {
    const buf = await file.arrayBuffer(), u8 = new Uint8Array(buf);
    if (u8[0] === 0x50 && u8[1] === 0x4b) return fzXlsx(buf);
    if (u8[0] === 0xd0 && u8[1] === 0xcf) throw new Error('Es un Excel viejo (.xls). Abrilo y guardalo como .xlsx o .csv, o copiá la tabla y pegala abajo.');
    if (u8[0] === 0x25 && u8[1] === 0x50) throw new Error('Es un PDF. Bajá el extracto en Excel/CSV/TXT, o copiá los movimientos de la página del banco y pegalos abajo.');
    let txt = new TextDecoder('utf-8').decode(buf); if (txt.includes('\uFFFD')) txt = new TextDecoder('windows-1252').decode(buf);
    if (/^\s*</.test(txt) && /<table/i.test(txt)) return fzHtml(txt);
    return fzCsv(txt);
  }
  const FZ_CAMPOS = [['', '— no usar —'], ['fecha', 'Fecha'], ['descripcion', 'Descripción / concepto'], ['descripcion2', 'Detalle extra'], ['referencia', 'Referencia / comprobante'], ['debito', 'Débito (sale)'], ['credito', 'Crédito (entra)'], ['importe', 'Importe (con signo)'], ['saldo', 'Saldo']];
  const fzNorm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  function fzAdivinar(filas) {
    let hi = 0, mejor = -1;
    filas.slice(0, 40).forEach((f, i) => { const n = f.filter((c) => /fecha|concepto|descrip|detalle|debito|credito|importe|monto|saldo|referencia|comprobante/.test(fzNorm(c))).length; if (n > mejor) { mejor = n; hi = i; } });
    if (mejor < 2) hi = -1;
    const cab = hi >= 0 ? filas[hi].map(fzNorm) : [];
    const map = cab.map((c) => {
      if (/^fecha( (de )?(operacion|mov|movimiento))?$|^fecha$/.test(c) || (c.startsWith('fecha') && !/valor|acredit/.test(c))) return 'fecha';
      if (/debito|debe|egreso|retiro/.test(c)) return 'debito';
      if (/credito|haber|ingreso|deposito/.test(c)) return 'credito';
      if (/saldo/.test(c)) return 'saldo';
      if (/importe|monto|valor/.test(c) && !/fecha/.test(c)) return 'importe';
      if (/concepto|descrip|detalle|movimiento/.test(c)) return 'descripcion';
      if (/referencia|comprobante|numero|nro|operacion/.test(c)) return 'referencia';
      return '';
    });
    const vistos = new Set(); map.forEach((m, i) => { if (!m) return; if (vistos.has(m)) map[i] = m === 'descripcion' ? 'descripcion2' : ''; vistos.add(m); });
    if (hi < 0) { // sin encabezado: adivinar por contenido
      const datos = filas.slice(0, 30), nc = Math.max(...datos.map((f) => f.length));
      for (let c = 0; c < nc; c++) {
        const vals = datos.map((f) => f[c]).filter((v) => v !== '' && v != null);
        if (!vals.length) { map[c] = ''; continue; }
        if (!map.includes('fecha') && vals.filter((v) => fzFecha(v)).length > vals.length * 0.7) map[c] = 'fecha';
        else if (vals.filter((v) => fzNum(v) != null).length > vals.length * 0.7) map[c] = !map.includes('importe') ? 'importe' : !map.includes('saldo') ? 'saldo' : '';
        else map[c] = !map.includes('descripcion') ? 'descripcion' : '';
      }
    }
    return { hi, map, cab: hi >= 0 ? filas[hi] : [] };
  }
  function fzConvertir(filas, desde, map, invertir) {
    const ix = (k) => map.indexOf(k), out = [];
    for (const f of filas.slice(desde)) {
      const fecha = fzFecha(f[ix('fecha')]); if (!fecha) continue;
      let imp = null;
      if (ix('importe') >= 0) imp = fzNum(f[ix('importe')]);
      if (ix('debito') >= 0 || ix('credito') >= 0) { const d = Math.abs(fzNum(f[ix('debito')]) || 0), c = Math.abs(fzNum(f[ix('credito')]) || 0); if (d || c) imp = c - d; }
      if (!imp) continue;
      if (invertir) imp = -imp;
      const desc = [f[ix('descripcion')], ix('descripcion2') >= 0 ? f[ix('descripcion2')] : ''].filter((x) => x !== '' && x != null).join(' · ');
      out.push({ fecha, descripcion: String(desc).slice(0, 300), referencia: ix('referencia') >= 0 ? String(f[ix('referencia')] ?? '').replace(/^0+$/, '').slice(0, 120) : '', importe: Math.round(imp * 100) / 100, saldo: ix('saldo') >= 0 ? fzNum(f[ix('saldo')]) : null });
    }
    return out;
  }

  // ----- Importar -----
  async function fzImportar(body, C, qs) {
    const ctas = C.cuentas.filter((c) => c.activa);
    const imps = await api('/api/fin/importaciones');
    body.innerHTML = `<div class="card fz-imp">
        <div class="row"><div class="f"><label>¿A qué cuenta?</label><select id="fi-c">${fzOpts(ctas, qs.get('cuenta') || (ctas.find((c) => c.origen !== 'MP') || ctas[0] || {}).id)}</select></div></div>
        <div class="fz-drop" id="fi-drop"><b>Arrastrá acá el archivo que bajaste del banco</b><br><span class="muted">Excel (.xlsx), CSV o TXT · o</span> <label class="btn sec sm">Elegir archivo<input type="file" id="fi-f" accept=".xlsx,.csv,.txt,.tsv,.xls,.html" hidden></label></div>
        <details class="fz-pegar"><summary>…o copiá la tabla de movimientos del home banking y pegala</summary><textarea id="fi-p" rows="6" placeholder="Seleccioná la tabla en la página del banco, Ctrl+C, y pegá acá"></textarea><button class="btn sec sm" id="fi-pok">Leer lo pegado</button></details>
        <p class="stock-hint">💡 <b>Banco Provincia (BIP Empresas):</b> Cuentas → Movimientos → elegí la cuenta y las fechas → 🔎 → botón de descarga. Si importás dos veces el mismo período, los repetidos se saltean solos.<br>💡 <b>Mercado Pago:</b> los cobros se traen solos con la API. Para retiros y transferencias que hiciste, bajá desde Mercado Pago «Tu dinero → Reportes → Dinero disponible» y subilo acá a la cuenta de MP.</p>
      </div>
      <div id="fi-prev"></div>
      <h3>Últimas importaciones</h3>
      ${imps.length ? `<div class="tbl-wrap"><table><thead><tr><th>Cuándo</th><th>Cuenta</th><th>Archivo</th><th>Período</th><th class="num">Nuevos</th><th class="num">Repetidos</th><th></th></tr></thead><tbody>
        ${imps.map((i) => `<tr><td>${fmtFecha(i.creado_en)}<small class="muted"> ${esc(i.usuario || '')}</small></td><td>${esc(i.cuenta)}</td><td>${esc(i.archivo || '—')}</td><td>${i.desde ? fmtDia(i.desde) + ' al ' + fmtDia(i.hasta) : ''}</td><td class="num">${i.nuevos}</td><td class="num">${i.repetidos}</td>
          <td class="num"><button class="btn ghost sm" data-undo="${i.id}">Deshacer</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Todavía no importaste nada.</p>'}`;
    $$('[data-undo]', body).forEach((b) => (b.onclick = async () => {
      if (!confirm('¿Borrar todos los movimientos que entraron con esta importación?')) return;
      try { await api(`/api/fin/importaciones/${b.dataset.undo}`, { method: 'DELETE' }); toast('Importación deshecha'); fzImportar(body, await fzCfg(true), qs); } catch (e) { toast(e.message, true); }
    }));
    const preparar = (filas, archivo) => {
      filas = filas.filter((f) => f.some((c) => c !== '' && c != null));
      if (!filas.length) return toast('El archivo está vacío', true);
      const cta = C.cuentas.find((c) => c.id === Number($('#fi-c').value)) || {};
      const adiv = fzAdivinar(filas);
      let { hi, map } = adiv; let invertir = false;
      const fmt = cta.formato;
      if (fmt && fmt.cab && hi >= 0 && fmt.cab.join('|') === filas[hi].map(fzNorm).join('|')) { map = fmt.map.slice(); invertir = !!fmt.invertir; }
      const nc = Math.max(...filas.slice(Math.max(0, hi), Math.max(0, hi) + 50).map((f) => f.length));
      while (map.length < nc) map.push('');
      const prev = $('#fi-prev');
      const pintar = () => {
        const movs = fzConvertir(filas, hi + 1, map, invertir);
        const ing = movs.filter((m) => m.importe > 0).reduce((t, m) => t + m.importe, 0), egr = movs.filter((m) => m.importe < 0).reduce((t, m) => t + m.importe, 0);
        const fs = movs.map((m) => m.fecha).sort();
        const muestra = filas.slice(hi + 1, hi + 13);
        prev.innerHTML = `<div class="card"><h3>📄 ${esc(archivo)}</h3>
          <p class="muted">Decime qué es cada columna (ya traté de adivinarlo). ${hi >= 0 ? `Los títulos están en la fila ${hi + 1}.` : 'No encontré títulos: miré los datos.'}</p>
          <div class="tbl-wrap"><table class="fz-map"><thead><tr>${map.map((m, i) => `<th><select data-col="${i}">${FZ_CAMPOS.map(([k, t]) => `<option value="${k}" ${m === k ? 'selected' : ''}>${t}</option>`).join('')}</select>${hi >= 0 ? `<small>${esc(filas[hi][i] ?? '')}</small>` : ''}</th>`).join('')}</tr></thead>
          <tbody>${muestra.map((f) => `<tr>${map.map((m, i) => `<td class="${m ? 'on' : 'muted'}">${esc(f[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
          <label class="check"><input type="checkbox" id="fi-inv" ${invertir ? 'checked' : ''}> Invertir el signo (si los egresos te aparecen como ingresos)</label>
          ${!map.includes('fecha') ? '<div class="card hs-aviso">Falta elegir la columna de <b>fecha</b>.</div>' : !(map.includes('importe') || map.includes('debito') || map.includes('credito')) ? '<div class="card hs-aviso">Falta elegir el <b>importe</b> o las columnas de <b>débito/crédito</b>.</div>' : ''}
          <div class="co-tiles"><div class="co-tile"><small>Movimientos</small><b>${movs.length}</b><span class="muted">${fs.length ? fmtDia(fs[0]) + ' al ' + fmtDia(fs[fs.length - 1]) : ''}</span></div>
            <div class="co-tile"><small>Ingresos</small><b class="cp-desc">${pesos2(ing)}</b></div><div class="co-tile"><small>Egresos</small><b class="cp-neg">${pesos2(Math.abs(egr))}</b></div></div>
          ${movs.length ? `<details><summary>Ver cómo van a quedar (${movs.length})</summary><div class="tbl-wrap"><table><tbody>${movs.slice(0, 40).map((m) => `<tr><td class="nw">${fmtDia(m.fecha)}</td><td>${esc(m.descripcion)}</td><td class="num">${fzImp(m.importe)}</td><td class="num muted">${m.saldo != null ? pesos2(m.saldo) : ''}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
          <div class="form-actions"><button class="btn sec" id="fi-cancel">Cancelar</button><button class="btn" id="fi-ok" ${movs.length ? '' : 'disabled'}>Importar ${movs.length} movimientos a «${esc(cta.nombre || '')}»</button></div></div>`;
        $$('[data-col]', prev).forEach((s) => (s.onchange = () => { const k = s.value; if (k) map.forEach((m, i) => { if (m === k) map[i] = ''; }); map[Number(s.dataset.col)] = k; pintar(); }));
        $('#fi-inv').onchange = (e) => { invertir = e.target.checked; pintar(); };
        $('#fi-cancel').onclick = () => (prev.innerHTML = '');
        $('#fi-ok').onclick = async () => {
          const b = $('#fi-ok'); b.disabled = true; b.textContent = 'Importando…';
          try {
            const r = await api('/api/fin/importar', { method: 'POST', body: { cuenta_id: cta.id, archivo, filas: movs, formato: hi >= 0 ? { cab: filas[hi].map(fzNorm), map, invertir } : null } });
            toast(`Listo: ${r.nuevos} nuevos${r.repetidos ? `, ${r.repetidos} ya estaban` : ''}`);
            location.hash = `#/finanzas?t=mov&cuenta=${cta.id}&desde=${fs[0]}&hasta=${fs[fs.length - 1]}`;
          } catch (e) { toast(e.message, true); b.disabled = false; b.textContent = 'Importar'; }
        };
      };
      $('#fi-c').onchange = () => preparar(filas, archivo);
      pintar(); prev.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const abrir = async (file) => { try { preparar(await fzLeerArchivo(file), file.name); } catch (e) { toast(e.message, true); } };
    $('#fi-f').onchange = (e) => e.target.files[0] && abrir(e.target.files[0]);
    const dz = $('#fi-drop');
    dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('on'); }; dz.ondragleave = () => dz.classList.remove('on');
    dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('on'); if (e.dataTransfer.files[0]) abrir(e.dataTransfer.files[0]); };
    $('#fi-pok').onclick = () => { const t = $('#fi-p').value; if (!t.trim()) return; preparar(fzCsv(t), 'Pegado ' + fmtFecha(new Date().toISOString())); };
  }

  // ----- Cuentas -----
  function fzCuentas(body, C) {
    body.innerHTML = `<div class="toolbar"><button class="btn" id="fc-new">+ Nueva cuenta</button></div>
      ${C.cuentas.length ? `<div class="tbl-wrap"><table><thead><tr><th>Cuenta</th><th>Tipo</th><th>Local</th><th>Cómo se cargan</th><th class="num">Movs.</th><th class="num">Saldo</th><th></th></tr></thead><tbody>
      ${C.cuentas.map((c) => `<tr class="${c.activa ? '' : 'muted'}"><td><b>${esc(c.nombre)}</b>${c.entidad || c.numero ? `<small class="muted"><br>${esc([c.entidad, c.numero].filter(Boolean).join(' · '))}</small>` : ''}${c.activa ? '' : ' <span class="badge b-CANCELADO">inactiva</span>'}</td>
        <td>${FZ_TIPO[c.tipo]}</td><td>${esc(c.sucursal || '—')}</td>
        <td>${c.origen === 'MP' ? `🔗 API de Mercado Pago${c.token_ok ? '' : ' <span class="cp-neg">(falta el token)</span>'}${c.sync_error ? `<br><small class="cp-neg">⚠️ ${esc(c.sync_error)}</small>` : c.sync_en ? `<br><small class="muted">Última: ${fmtFecha(c.sync_en)}</small>` : ''}` : '📄 Archivo del banco'}</td>
        <td class="num">${c.cantidad}</td><td class="num"><b>${pesos2(c.saldo)}</b></td>
        <td class="num nw">${c.origen === 'MP' ? `<button class="btn sec sm" data-sync="${c.id}">↻ Traer</button> ` : `<a class="btn sec sm" href="#/finanzas?t=imp&cuenta=${c.id}">⇪ Importar</a> `}<button class="btn ghost sm" data-ed="${c.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="card fz-ayuda"><h3>¿Cómo se cargan los movimientos?</h3>
        <p><b>📄 Bancos (Banco Provincia, Galicia, Nación…):</b> no tienen una API abierta para cuentas de empresa, así que bajás el extracto desde el home banking y lo subís en «Importar extracto». La app recuerda las columnas de cada banco y saltea lo repetido.</p>
        <p><b>🔗 Mercado Pago:</b> con el token cargado en <a href="#/integraciones">Integraciones y claves</a>, trae solos los cobros (QR, Point, link, transferencias recibidas), la comisión de cada cobro y las devoluciones, cada 30 minutos. Si usás tiendas/cajas de MP, cada cobro va a su local.</p></div>`;
    $('#fc-new').onclick = () => fzCuentaForm(C, null, body);
    $$('[data-ed]', body).forEach((b) => (b.onclick = () => fzCuentaForm(C, C.cuentas.find((c) => c.id === Number(b.dataset.ed)), body)));
    $$('[data-sync]', body).forEach((b) => (b.onclick = () => {
      const m0 = modal(`<h2>Traer de Mercado Pago</h2><p class="muted">Se sincroniza sola cada 30 minutos con los últimos 3 días. Acá podés traer más para atrás.</p>
        <div class="su-pres">${[[3, '3 días'], [30, '30 días'], [90, '3 meses'], [365, '1 año']].map(([d, t]) => `<button class="vp-cat" data-d="${d}">${t}</button>`).join('')}</div><p id="fs-st" class="muted"></p>`);
      $$('[data-d]', m0).forEach((x) => (x.onclick = async () => {
        $('#fs-st').textContent = 'Trayendo… puede tardar un poco'; $$('[data-d]', m0).forEach((y) => (y.disabled = true));
        try { const r = await api('/api/fin/mp/sincronizar', { method: 'POST', body: { cuenta_id: Number(b.dataset.sync), dias: Number(x.dataset.d) } }); closeModal(); toast(`Listo: ${r.leidos} pagos revisados, ${r.nuevos} movimientos nuevos`); fzCuentas(body, await fzCfg(true)); }
        catch (e) { $('#fs-st').innerHTML = `<span class="cp-neg">${esc(e.message)}</span>`; $$('[data-d]', m0).forEach((y) => (y.disabled = false)); }
      }));
    }));
  }
  function fzCuentaForm(C, c, body) {
    c = c || { tipo: 'BANCO', origen: 'ARCHIVO', moneda: 'ARS', activa: true, mp_tiendas: {}, tiendas_vistas: [], saldo_inicial: 0 };
    const tiendas = [...new Set([...Object.keys(c.mp_tiendas || {}), ...(c.tiendas_vistas || [])])];
    const m0 = modal(`<h2>${c.id ? 'Editar cuenta' : 'Nueva cuenta'}</h2>
      <div class="f"><label>Nombre</label><input id="cf-n" value="${esc(c.nombre || '')}" placeholder="Ej.: Banco Provincia · Cta. Cte. Galpón"></div>
      <div class="row"><div class="f"><label>Tipo</label><select id="cf-t">${Object.entries(FZ_TIPO).map(([k, t]) => `<option value="${k}" ${c.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="f"><label>Entidad</label><input id="cf-e" value="${esc(c.entidad || '')}" placeholder="Banco Provincia, Mercado Pago…"></div></div>
      <div class="row"><div class="f"><label>Número / CBU / alias</label><input id="cf-num" value="${esc(c.numero || '')}"></div>
        <div class="f"><label>Local (si la cuenta es de uno solo)</label><select id="cf-s"><option value="">Varios / ninguno</option>${fzOpts(C.sucursales, c.sucursal_id)}</select></div></div>
      <div class="f"><label>¿Cómo se cargan los movimientos?</label><select id="cf-o"><option value="ARCHIVO">Importando el archivo del banco</option>${C.tokens_mp.map((t) => `<option value="MP:${t.clave}" ${c.origen === 'MP' && c.mp_token === t.clave ? 'selected' : ''}>Automático con la API de ${esc(t.nombre)}${t.cargado ? '' : ' (token sin cargar)'}</option>`).join('')}</select></div>
      <div id="cf-mp" ${c.origen === 'MP' ? '' : 'hidden'}><p class="muted">Si cobrás con QR o Point en tiendas/cajas de Mercado Pago, elegí el local de cada tienda (el número aparece cuando entran los primeros cobros).</p>
        <div id="cf-tiendas">${tiendas.map((t) => `<div class="row fz-tienda"><div class="f"><label>Tienda</label><input value="${esc(t)}" data-tid></div><div class="f"><label>Local</label><select data-tsuc><option value="">—</option>${fzOpts(C.sucursales, c.mp_tiendas[t])}</select></div></div>`).join('')}</div>
        <button class="btn ghost sm" id="cf-addt">+ Agregar tienda</button></div>
      <div class="row"><div class="f"><label>Saldo inicial</label><input type="number" step="0.01" id="cf-si" value="${c.saldo_inicial || 0}"></div><div class="f"><label>…al día</label><input type="date" id="cf-sf" value="${c.saldo_fecha || ''}"></div></div>
      <p class="stock-hint">El saldo de la cuenta = saldo inicial a esa fecha + los movimientos posteriores. Ponelo igual al saldo del banco el día anterior al primer extracto que importes.</p>
      <label class="check"><input type="checkbox" id="cf-a" ${c.activa ? 'checked' : ''}> Cuenta activa</label>
      <div class="form-actions">${c.id && !c.cantidad ? '<button class="btn ghost" id="cf-del">Borrar</button>' : ''}<button class="btn sec" data-close>Cancelar</button><button class="btn" id="cf-ok">Guardar</button></div>`);
    $('#cf-o').onchange = () => { const mp = $('#cf-o').value.startsWith('MP'); $('#cf-mp').hidden = !mp; if (mp) { $('#cf-t').value = 'BILLETERA'; if (!$('#cf-e').value) $('#cf-e').value = 'Mercado Pago'; } };
    $('#cf-addt').onclick = () => $('#cf-tiendas').insertAdjacentHTML('beforeend', `<div class="row fz-tienda"><div class="f"><label>Tienda</label><input data-tid placeholder="store_id"></div><div class="f"><label>Local</label><select data-tsuc><option value="">—</option>${fzOpts(C.sucursales, '')}</select></div></div>`);
    $('#cf-ok').onclick = async () => {
      const o = $('#cf-o').value, mp_tiendas = {};
      $$('.fz-tienda', m0).forEach((r) => { const k = $('[data-tid]', r).value.trim(), v = $('[data-tsuc]', r).value; if (k && v) mp_tiendas[k] = Number(v); });
      try {
        await api('/api/fin/cuentas', { method: 'POST', body: { id: c.id, nombre: $('#cf-n').value, tipo: $('#cf-t').value, entidad: $('#cf-e').value, numero: $('#cf-num').value, sucursal_id: $('#cf-s').value || null,
          origen: o.startsWith('MP') ? 'MP' : 'ARCHIVO', mp_token: o.startsWith('MP') ? o.slice(3) : null, mp_tiendas, saldo_inicial: Number($('#cf-si').value) || 0, saldo_fecha: $('#cf-sf').value || null, activa: $('#cf-a').checked } });
        closeModal(); toast('Cuenta guardada'); fzCuentas(body, await fzCfg(true));
      } catch (e) { toast(e.message, true); }
    };
    if ($('#cf-del')) $('#cf-del').onclick = async () => { try { await api(`/api/fin/cuentas/${c.id}`, { method: 'DELETE' }); closeModal(); fzCuentas(body, await fzCfg(true)); } catch (e) { toast(e.message, true); } };
  }

  // ----- Reglas -----
  function fzReglas(body, C) {
    const nom = (l, id) => (l.find((x) => x.id === id) || {}).nombre;
    body.innerHTML = `<p class="muted">Si el texto del movimiento contiene lo que pongas, se clasifica solo al importarlo. Ej.: «AFIP» → Impuestos y tasas · «EDEN» → Servicios · «TRANSF» de tal CUIT → Proveedores. Se aplica la primera que coincide.</p>
      <div class="toolbar"><button class="btn" id="fr-new">+ Nueva regla</button><button class="btn sec" id="fr-ap">Aplicar a lo ya cargado</button></div>
      ${C.reglas.length ? `<div class="tbl-wrap"><table><thead><tr><th>Si el texto contiene</th><th>Cuenta</th><th>Solo</th><th>→ Categoría</th><th>→ Local</th><th></th></tr></thead><tbody>
      ${C.reglas.map((r) => `<tr><td><b>${esc(r.texto)}</b></td><td>${esc(nom(C.cuentas, r.cuenta_id) || 'Todas')}</td><td>${r.signo > 0 ? 'Ingresos' : r.signo < 0 ? 'Egresos' : 'Todos'}</td><td>${esc(nom(C.categorias, r.categoria_id) || '—')}</td><td>${esc(nom(C.sucursales, r.sucursal_id) || '—')}</td>
        <td class="num nw"><button class="btn ghost sm" data-ed="${r.id}">Editar</button><button class="btn ghost sm" data-del="${r.id}">✕</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="card empty">Todavía no hay reglas. También podés crearlas desde un movimiento: abrilo y tildá «Crear una regla».</div>'}`;
    const form = (r) => {
      r = r || { signo: 0 };
      modal(`<h2>${r.id ? 'Editar regla' : 'Nueva regla'}</h2>
        <div class="f"><label>Si la descripción, el nombre o la referencia contiene</label><input id="rf-t" value="${esc(r.texto || '')}" placeholder="Ej.: AFIP"></div>
        <div class="row"><div class="f"><label>En la cuenta</label><select id="rf-c">${fzOpts(C.cuentas, r.cuenta_id, 'Todas')}</select></div>
          <div class="f"><label>Solo</label><select id="rf-sg"><option value="0">Ingresos y egresos</option><option value="1" ${r.signo > 0 ? 'selected' : ''}>Ingresos</option><option value="-1" ${r.signo < 0 ? 'selected' : ''}>Egresos</option></select></div></div>
        <div class="row"><div class="f"><label>→ Categoría</label><select id="rf-k">${fzOpts(C.categorias, r.categoria_id, '—')}</select></div><div class="f"><label>→ Local</label><select id="rf-s">${fzOpts(C.sucursales, r.sucursal_id, '—')}</select></div></div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="rf-ok">Guardar</button></div>`);
      $('#rf-ok').onclick = async () => {
        try { await api('/api/fin/reglas', { method: 'POST', body: { id: r.id, texto: $('#rf-t').value, cuenta_id: $('#rf-c').value || null, signo: Number($('#rf-sg').value), categoria_id: $('#rf-k').value || null, sucursal_id: $('#rf-s').value || null } });
          const a = await api('/api/fin/reglas/aplicar', { method: 'POST' }); closeModal(); toast(`Regla guardada · ${a.cambiados} movimientos clasificados`); fzReglas(body, await fzCfg(true)); }
        catch (e) { toast(e.message, true); }
      };
    };
    $('#fr-new').onclick = () => form();
    $('#fr-ap').onclick = async () => { try { const a = await api('/api/fin/reglas/aplicar', { method: 'POST' }); toast(`${a.cambiados} movimientos clasificados`); } catch (e) { toast(e.message, true); } };
    $$('[data-ed]', body).forEach((b) => (b.onclick = () => form(C.reglas.find((r) => r.id === Number(b.dataset.ed)))));
    $$('[data-del]', body).forEach((b) => (b.onclick = async () => { try { await api(`/api/fin/reglas/${b.dataset.del}`, { method: 'DELETE' }); fzReglas(body, await fzCfg(true)); } catch (e) { toast(e.message, true); } }));
  }


  // ===== Informe semanal del agente =====
  const IF_AREA = { contable: ['📒', 'Contable'], logistica: ['🚚', 'Logística'], economica: ['📈', 'Económica'], comercial: ['🛒', 'Comercial'], marketing: ['📣', 'Marketing'] };
  const IF_SEM = { verde: ['🟢', 'Bien'], amarillo: ['🟡', 'Atento'], rojo: ['🔴', 'Complicado'] };
  const IF_EST = { PENDIENTE: 'Pendiente', EN_CURSO: 'En curso', HECHA: 'Hecha', DESCARTADA: 'Descartada' };
  const ifRango = (d, h) => `${fmtDia(d).slice(0, 5)} al ${fmtDia(h)}`;
  const ifPct = (v) => (v == null ? '—' : `<span class="${v < 0 ? 'cp-neg' : 'cp-desc'}">${v > 0 ? '+' : ''}${String(v).replace('.', ',')} %</span>`);
  const ifMon = (v) => (v == null ? '—' : `<span class="${v < 0 ? 'cp-neg' : ''}">${v < 0 ? '−' : ''}${pesos2(Math.abs(v))}</span>`);
  let ifPoll = null;

  VIEWS.informes = async (main) => {
    clearTimeout(ifPoll);
    const qs = new URLSearchParams(location.hash.split('?')[1] || '');
    const L = await api('/api/informes');
    const id = Number(qs.get('id')) || (L.informes[0] && L.informes[0].id) || null;
    const semanas = []; for (let i = 0; i < 10; i++) { const d = new Date(`${L.ultima_semana}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 7 * i); const x = d.toISOString().slice(0, 10); const h = new Date(d); h.setUTCDate(h.getUTCDate() + 6); semanas.push([x, h.toISOString().slice(0, 10)]); }
    main.innerHTML = `<div class="if-cab"><div><h1>Informe semanal</h1><p class="sub">Un agente analiza la semana de los dos locales con cinco miradas (contable, logística, económica, comercial y marketing) y propone mejoras con su resultado en plata. Sale solo cada lunes a la mañana.</p></div>
        <div class="if-acc"><select id="if-sel">${L.informes.map((i) => `<option value="${i.id}" ${i.id === id ? 'selected' : ''}>${i.semaforo ? IF_SEM[i.semaforo][0] + ' ' : ''}Semana ${ifRango(i.desde, i.hasta)}${i.estado === 'GENERANDO' ? ' (generando…)' : i.estado === 'ERROR' ? ' (error)' : ''}</option>`).join('') || '<option>Todavía no hay informes</option>'}</select>
        <button class="btn" id="if-gen">✦ Generar informe</button></div></div>
      ${L.clave_claude ? '' : '<div class="card hs-aviso">Para que el agente funcione falta cargar la clave de Claude en <a href="#/integraciones">Integraciones y claves</a>.</div>'}
      <div id="if-body">${id ? '<p class="muted">Cargando…</p>' : '<div class="card empty"><b>Todavía no hay informes.</b><br>Tocá «Generar informe» para que el agente analice la última semana. Tarda un par de minutos.</div>'}</div>`;
    $('#if-sel').onchange = (e) => { location.hash = `#/informes?id=${e.target.value}`; };
    $('#if-gen').onclick = () => {
      modal(`<h2>Generar informe</h2><p class="muted">El agente lee las ventas, gastos, productos, personal, reservas y bancos de la semana y escribe el informe. Tarda entre 1 y 3 minutos; te avisamos cuando esté.</p>
        <div class="f"><label>Semana (lunes a domingo)</label><select id="ig-s">${semanas.map(([d, h]) => `<option value="${d}">${ifRango(d, h)}${L.informes.some((i) => i.desde === d && i.estado === 'LISTO') ? ' · ya tiene informe (se rehace)' : ''}</option>`).join('')}</select></div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="ig-ok">Generar</button></div>`);
      $('#ig-ok').onclick = async () => { try { const r = await api('/api/informes', { method: 'POST', body: { desde: $('#ig-s').value } }); closeModal(); location.hash = `#/informes?id=${r.id}`; } catch (e) { toast(e.message, true); } };
    };
    if (id) ifVer($('#if-body'), id);
  };

  async function ifVer(body, id) {
    const I = await api(`/api/informes/${id}`);
    if (I.estado === 'GENERANDO') {
      body.innerHTML = `<div class="card if-gen"><div class="if-spin"></div><b>El agente está analizando la semana del ${ifRango(I.desde, I.hasta)}…</b><p class="muted">Lee ventas, gastos, productos, personal y reservas de los dos locales. Tarda entre 1 y 3 minutos.</p></div>`;
      ifPoll = setTimeout(() => { if (location.hash.startsWith('#/informes')) ifVer(body, id).then(() => { const o = $(`#if-sel option[value="${id}"]`); if (o) o.textContent = o.textContent.replace(' (generando…)', ''); }); }, 5000);
      return;
    }
    if (I.estado === 'ERROR') { body.innerHTML = `<div class="card hs-aviso"><b>No se pudo generar el informe.</b><br>${esc(I.error || '')}<br><br><button class="btn sec" id="if-re">Volver a intentar</button> <button class="btn ghost" id="if-del">Borrar</button></div>`;
      $('#if-re').onclick = async () => { const r = await api('/api/informes', { method: 'POST', body: { desde: I.desde } }); location.hash = `#/informes?id=${r.id}`; };
      $('#if-del').onclick = async () => { await api(`/api/informes/${id}`, { method: 'DELETE' }); location.hash = '#/informes'; }; return; }
    const R = I.informe || {}, D = I.datos || { locales: [], conjunto: {} };
    const secs = R.secciones || [];
    const locs = ['Conjunto', ...D.locales.map((l) => l.nombre)];
    const ifNorm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/vinilo|[^a-z]/g, '');
    const secDe = (nom) => nom === 'Conjunto' ? (secs.find((s) => /conjunto|dos|total|ambos/.test(ifNorm(s.local))) || secs[0]) : secs.find((s) => ifNorm(s.local) && (ifNorm(s.local).includes(ifNorm(nom)) || ifNorm(nom).includes(ifNorm(s.local))));
    const impTot = I.propuestas.filter((p) => p.estado !== 'DESCARTADA').reduce((t, p) => t + (p.impacto_mensual || 0), 0);
    const sem = IF_SEM[R.semaforo] || IF_SEM.amarillo;
    const C = D.conjunto;
    const cols = [{ nom: 'Los dos', v: { ventas: C.ventas, var1: C.var_semana_anterior_pct, var4: C.var_promedio_4s_pct, tickets: C.tickets, ticket: C.ticket_promedio, merc: C.mercaderia, otros: C.otros_gastos, caja: C.resultado_caja, cmv: C.costo_mercaderia_pct_4s, est: C.resultado_estimado, margen: C.margen_pct, pe: C.punto_equilibrio_semanal, horas: C.horas_fichadas, vxh: C.horas_fichadas ? Math.round(C.ventas / C.horas_fichadas) : null } },
      ...D.locales.map((l) => ({ nom: l.nombre, v: { ventas: l.ventas.semana, var1: l.ventas.var_semana_anterior_pct, var4: l.ventas.var_promedio_4s_pct, tickets: l.ventas.tickets, ticket: l.ventas.ticket_promedio, merc: l.economia.mercaderia, otros: l.economia.otros_gastos, caja: l.economia.resultado_caja, cmv: l.economia.costo_mercaderia_pct_4s, est: l.economia.resultado_estimado, margen: l.economia.margen_pct, pe: l.economia.punto_equilibrio_semanal, horas: l.personal.horas_fichadas, vxh: l.personal.ventas_por_hora_trabajada } }))];
    const FIL = [['Ventas', 'ventas', ifMon, true], ['vs. semana anterior', 'var1', ifPct], ['vs. promedio 4 semanas', 'var4', ifPct], ['Tickets', 'tickets', (v) => fmtN(v)], ['Ticket promedio', 'ticket', ifMon],
      ['Compras de mercadería', 'merc', ifMon], ['Otros gastos (fijos)', 'otros', ifMon], ['Resultado de caja de la semana', 'caja', ifMon, true], ['Costo de mercadería (4 sem.)', 'cmv', (v) => (v == null ? '—' : String(v).replace('.', ',') + ' %')],
      ['Resultado estimado', 'est', ifMon, true], ['Margen', 'margen', (v) => (v == null ? '—' : String(v).replace('.', ',') + ' %')], ['Punto de equilibrio semanal', 'pe', ifMon], ['Horas fichadas', 'horas', (v) => (v == null ? '—' : fmtN(v))], ['Ventas por hora trabajada', 'vxh', ifMon]];
    const tend = (l) => { const t = l.ventas.tendencia_8_semanas || []; const mx = Math.max(1, ...t.map((x) => x.ventas));
      return `<div class="if-tend" title="Ventas de las últimas 8 semanas">${t.map((x, i) => `<i style="height:${Math.max(3, (x.ventas / mx) * 100)}%" class="${i === t.length - 1 ? 'on' : ''}" title="Semana del ${fmtDia(x.semana_del)}: ${pesos2(x.ventas)}"></i>`).join('')}</div>`; };
    body.innerHTML = `<div class="card if-res if-${R.semaforo || 'amarillo'}"><div class="if-res-top"><span class="if-sem">${sem[0]} ${sem[1]}</span><small>Semana del ${ifRango(I.desde, I.hasta)} · ${I.origen === 'AUTO' ? 'automático' : 'pedido a mano'} · ${fmtFecha(I.terminado_en)}</small>
        <button class="btn sec sm" id="if-pdf">⬇ Bajar PDF</button></div><p class="if-resumen">${esc(R.resumen_ejecutivo || '')}</p></div>
      <h2 class="if-h">💰 Resultados económicos</h2>
      <div class="if-tends">${D.locales.map((l) => `<div class="card"><small>${esc(l.nombre)} · últimas 8 semanas</small>${tend(l)}</div>`).join('')}</div>
      <div class="tbl-wrap"><table class="if-tbl"><thead><tr><th></th>${cols.map((c) => `<th class="num">${esc(c.nom)}</th>`).join('')}</tr></thead><tbody>
        ${FIL.map(([t, k, f, fuerte]) => `<tr class="${fuerte ? 'fu' : ''}"><td>${t}</td>${cols.map((c) => `<td class="num">${f(c.v[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="stock-hint">Calculado por la app con lo cargado en Fudo. «Resultado estimado» usa el costo de mercadería y los gastos fijos promedio de 4 semanas (para que una compra grande no distorsione la semana). Lo que no se carga en Fudo (por ejemplo, el alquiler pagado por banco) no está.</p>
      <h2 class="if-h">🔎 Diagnóstico</h2>
      <div class="tabs gf-tabs if-tabs">${locs.map((l, i) => `<a href="javascript:void 0" data-loc="${i}" class="${i ? '' : 'on'}">${l === 'Conjunto' ? 'Los dos juntos' : esc(l)}</a>`).join('')}</div>
      <div id="if-sec"></div>
      <h2 class="if-h">🚀 Propuestas <small class="muted">· mejora potencial ${pesos2(impTot)} por mes</small></h2>
      <div class="su-pres" id="if-pf"><button class="vp-cat on" data-f="">Todas</button>${locs.map((l) => `<button class="vp-cat" data-f="${esc(l)}">${l === 'Conjunto' ? 'Los dos' : esc(l)}</button>`).join('')}</div>
      <div id="if-props"></div>
      ${(R.seguimiento || []).length ? `<h2 class="if-h">🔁 Seguimiento de la semana anterior</h2><div class="card"><ul class="if-ul">${R.seguimiento.map((s) => `<li><b>${esc(s.titulo || '')}</b> — ${esc(s.comentario || '')}</li>`).join('')}</ul></div>` : ''}
      ${(R.datos_faltantes || []).length ? `<h2 class="if-h">🧩 Datos que faltan para un mejor análisis</h2><div class="card"><ul class="if-ul">${R.datos_faltantes.map((d) => `<li><b>${esc(d.que || '')}</b>${d.para_que ? ` — ${esc(d.para_que)}` : ''}${d.como ? `<br><small class="muted">Cómo: ${esc(d.como)}</small>` : ''}</li>`).join('')}</ul></div>` : ''}
      <p class="muted if-pie">Informe generado por el agente (${esc(I.modelo || '')}) con los datos de la app. Las estimaciones de impacto son aproximadas: revisá los supuestos antes de decidir.</p>`;
    const pintarSec = (i) => {
      $$('[data-loc]', body).forEach((a) => a.classList.toggle('on', Number(a.dataset.loc) === i));
      const s = secDe(locs[i]);
      if (!s) { $('#if-sec').innerHTML = '<p class="muted">El agente no escribió esta sección.</p>'; return; }
      $('#if-sec').innerHTML = `<div class="card"><p class="if-sit">${s.semaforo ? IF_SEM[s.semaforo][0] + ' ' : ''}${esc(s.situacion || '')}</p>
        ${(s.indicadores || []).length ? `<div class="if-inds">${s.indicadores.map((x) => `<div class="if-ind if-${x.estado || 'atento'}"><small>${esc(x.nombre)}</small><b>${esc(x.valor)}</b>${x.comparacion ? `<span>${esc(x.comparacion)}</span>` : ''}${x.lectura ? `<em>${esc(x.lectura)}</em>` : ''}</div>`).join('')}</div>` : ''}
        ${(s.alertas || []).length ? `<div class="card hs-aviso">${s.alertas.map((a) => '⚠️ ' + esc(a)).join('<br>')}</div>` : ''}</div>
        <div class="if-miradas">${Object.entries(IF_AREA).map(([k, [ic, t]]) => (s.miradas && (s.miradas[k] || []).length ? `<div class="card"><h4>${ic} ${t}</h4><ul class="if-ul">${s.miradas[k].map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '')).join('')}</div>`;
    };
    $$('[data-loc]', body).forEach((a) => (a.onclick = () => pintarSec(Number(a.dataset.loc))));
    pintarSec(0);
    let filtro = '';
    const coincideLoc = (p, f) => !f || p.local === f || (f === 'Conjunto' ? /conjunto|dos|total|ambos/.test(ifNorm(p.local)) : ifNorm(p.local).includes(ifNorm(f)) || ifNorm(f).includes(ifNorm(p.local)));
    const pintarProps = () => {
      const lista = I.propuestas.filter((p) => coincideLoc(p, filtro));
      $('#if-props').innerHTML = lista.map((p) => `<div class="card if-prop if-p-${p.prioridad || 'media'} ${p.estado === 'HECHA' || p.estado === 'DESCARTADA' ? 'off' : ''}" data-pid="${p.id}">
        <div class="if-prop-top"><span class="badge if-pr">${p.prioridad === 'alta' ? '⬆ Alta' : p.prioridad === 'baja' ? 'Baja' : 'Media'}</span><span class="if-tag">${(IF_AREA[p.area] || ['', p.area])[0]} ${(IF_AREA[p.area] || ['', p.area])[1]}</span><span class="if-tag">📍 ${esc(p.local)}</span>
          <select data-est>${Object.entries(IF_EST).map(([k, t]) => `<option value="${k}" ${p.estado === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <h3>${p.n || p.orden}. ${esc(p.titulo)}</h3>
        <div class="if-prop-g"><div><p><b>Por qué:</b> ${esc(p.por_que || '')}</p>
          <b>Cómo aplicarla:</b><ol>${(p.como || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
          <p class="if-meta">${p.responsable ? `👤 ${esc(p.responsable)}` : ''}${p.plazo ? ` · ⏱ ${esc(p.plazo)}` : ''}${p.costo_estimado_pesos ? ` · Costo: ${pesos2(p.costo_estimado_pesos)}` : ' · Sin costo'}${p.indicador_seguimiento ? ` · 📏 ${esc(p.indicador_seguimiento)}` : ''}</p></div>
          <div class="if-imp"><small>Resultado esperado</small><b>${p.impacto_mensual ? '+' + pesos2(p.impacto_mensual) : '—'}</b><small>por mes</small><em>${esc(p.calculo_impacto || '')}</em></div></div>
        <input class="if-nota" data-nota placeholder="Nota (qué se hizo, quién, cuándo…)" value="${esc(p.nota || '')}">${p.actualizado_nombre ? `<small class="muted"> · ${esc(p.actualizado_nombre)}, ${fmtFecha(p.actualizado_en)}</small>` : ''}</div>`).join('') || '<p class="muted">No hay propuestas para este local.</p>';
      $$('[data-pid]', body).forEach((c) => {
        const pid = Number(c.dataset.pid), p = I.propuestas.find((x) => x.id === pid);
        $('[data-est]', c).onchange = async (e) => { try { await api(`/api/informes/propuestas/${pid}`, { method: 'POST', body: { estado: e.target.value } }); p.estado = e.target.value; c.classList.toggle('off', p.estado === 'HECHA' || p.estado === 'DESCARTADA'); toast(`Propuesta: ${IF_EST[p.estado].toLowerCase()}`); } catch (x) { toast(x.message, true); } };
        $('[data-nota]', c).onchange = async (e) => { try { await api(`/api/informes/propuestas/${pid}`, { method: 'POST', body: { nota: e.target.value } }); p.nota = e.target.value; toast('Nota guardada'); } catch (x) { toast(x.message, true); } };
      });
    };
    $$('#if-pf [data-f]', body).forEach((b) => (b.onclick = () => { filtro = b.dataset.f; $$('#if-pf [data-f]', body).forEach((x) => x.classList.toggle('on', x === b)); pintarProps(); }));
    pintarProps();
    $('#if-pdf').onclick = () => ifPdf(I, cols, FIL, locs, secDe, impTot);
  }

  // PDF del informe (archivo descargable, armado en el navegador)
  function ifPdf(I, cols, FIL, locs, secDe, impTot) {
    const R = I.informe || {};
    const W = 595, H = 842, M = 44, AN = W - 2 * M;
    const AZ = '0.075 0.208 0.353', GR = '0.42 0.45 0.5', TX = '0.12 0.15 0.2', VE = '0.10 0.48 0.30', RO = '0.72 0.20 0.17';
    const SEMC = { verde: '0.18 0.62 0.42', amarillo: '0.88 0.69 0', rojo: '0.82 0.35 0.29' };
    const limpio = (t) => String(t == null ? '' : t).replace(/→/g, '->').replace(/[−–]/g, '-').replace(/≈/g, '~').replace(/[\u2190-\u2BFF]/g, '').replace(/\s+/g, ' ').trim();
    const pags = []; let o = null, y = 0;
    const nueva = () => { o = []; pags.push({ w: W, h: H, ops: o }); y = H - M;
      o.push(`${GR} rg BT /F1 8 Tf ${M} ${H - 28} Td ${pdfStr(`VINILO · Informe semanal · ${fmtDia(I.desde)} al ${fmtDia(I.hasta)}`)} Tj ET`);
      o.push(`0.85 0.87 0.9 RG 0.5 w ${M} ${H - 33} m ${W - M} ${H - 33} l S`); y = H - M - 6; };
    const lugar = (h) => { if (!o || y - h < M + 10) nueva(); };
    const lineas = (t, tam, neg, ancho) => { const pal = limpio(t).split(' '); const out = []; let cur = '';
      for (const p of pal) { const prueba = cur ? cur + ' ' + p : p; if (pdfAncho(prueba, tam, neg) > ancho && cur) { out.push(cur); cur = p; } else cur = prueba; } if (cur) out.push(cur); return out; };
    const texto = (t, { tam = 10, neg = false, color = TX, x = M, ancho = AN, interl = 1.38, antes = 0, despues = 4 } = {}) => {
      if (!limpio(t)) return; y -= antes;
      for (const l of lineas(t, tam, neg, ancho)) { lugar(tam * interl); y -= tam * interl; o.push(`${color} rg BT /${neg ? 'F2' : 'F1'} ${tam} Tf ${x.toFixed(1)} ${(y + tam * 0.28).toFixed(1)} Td ${pdfStr(l)} Tj ET`); }
      y -= despues; };
    const titulo2 = (t) => { lugar(150); y -= 14; texto(t, { tam: 13.5, neg: true, color: AZ, despues: 2 }); o.push(`0.784 0.157 0.118 RG 1.2 w ${M} ${y} m ${M + AN} ${y} l S`); y -= 10; };
    const vineta = (t, { x = M + 4, tam = 9.5, marca = '•' } = {}) => { const ls = lineas(t, tam, false, AN - (x - M) - 12); ls.forEach((l, i) => { lugar(tam * 1.38); y -= tam * 1.38; if (i === 0) o.push(`${TX} rg BT /F1 ${tam} Tf ${x} ${(y + tam * 0.28).toFixed(1)} Td ${pdfStr(marca)} Tj ET`); o.push(`${TX} rg BT /F1 ${tam} Tf ${x + 12} ${(y + tam * 0.28).toFixed(1)} Td ${pdfStr(l)} Tj ET`); }); y -= 2; };
    const sinTags = (h) => String(h).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');

    // portada / encabezado
    nueva();
    o.push(`${AZ} rg BT /F2 20 Tf ${M} ${y - 18} Td ${pdfStr('Informe semanal')} Tj ET`); y -= 26;
    texto(`Vinilo Bar y Vinilo Galpón · semana del ${fmtDia(I.desde)} al ${fmtDia(I.hasta)}`, { tam: 10.5, color: GR, despues: 8 });
    const sem = R.semaforo || 'amarillo';
    lugar(20); o.push(`${SEMC[sem]} rg ${M} ${y - 11} 10 10 re f`); o.push(`${TX} rg BT /F2 10.5 Tf ${M + 16} ${y - 10} Td ${pdfStr((IF_SEM[sem] || IF_SEM.amarillo)[1])} Tj ET`); y -= 20;
    // resumen en caja
    const rl = lineas(R.resumen_ejecutivo || '', 10.5, false, AN - 24); const hcaja = rl.length * 14.5 + 18;
    lugar(hcaja); o.push(`0.953 0.961 0.976 rg ${M} ${y - hcaja} ${AN} ${hcaja} re f`); o.push(`${SEMC[sem]} rg ${M} ${y - hcaja} 4 ${hcaja} re f`);
    let yy = y - 18; for (const l of rl) { o.push(`${TX} rg BT /F1 10.5 Tf ${M + 14} ${yy.toFixed(1)} Td ${pdfStr(l)} Tj ET`); yy -= 14.5; } y -= hcaja + 6;

    // resultados económicos
    titulo2('Resultados económicos');
    const c0 = 190, cw = (AN - c0) / cols.length, FH = 15;
    lugar(FH * 2); o.push(`${AZ} rg ${M} ${y - FH} ${AN} ${FH} re f`);
    cols.forEach((c, i) => { const t = limpio(c.nom); o.push(`1 1 1 rg BT /F2 8.5 Tf ${(M + c0 + cw * (i + 1) - 6 - pdfAncho(t, 8.5, true)).toFixed(1)} ${y - FH + 5} Td ${pdfStr(t)} Tj ET`); }); y -= FH;
    FIL.forEach(([t, k, f, fuerte], idx) => { lugar(FH); if (idx % 2) o.push(`0.975 0.975 0.97 rg ${M} ${y - FH} ${AN} ${FH} re f`);
      o.push(`${fuerte ? TX : GR} rg BT /${fuerte ? 'F2' : 'F1'} 9 Tf ${M + 6} ${y - FH + 5} Td ${pdfStr(t)} Tj ET`);
      cols.forEach((c, i) => { const v = limpio(sinTags(f(c.v[k]))); const neg = /^-|^−/.test(sinTags(f(c.v[k])).trim()); o.push(`${neg ? RO : TX} rg BT /${fuerte ? 'F2' : 'F1'} 9 Tf ${(M + c0 + cw * (i + 1) - 6 - pdfAncho(v, 9, fuerte)).toFixed(1)} ${y - FH + 5} Td ${pdfStr(v)} Tj ET`); }); y -= FH; });
    y -= 6; texto('Calculado por la app con lo cargado en Fudo. El resultado estimado usa el costo de mercadería y los gastos fijos promedio de 4 semanas. Lo que no se carga en Fudo no está incluido.', { tam: 8, color: GR, despues: 6 });

    // diagnóstico
    titulo2('Diagnóstico');
    for (const l of locs) { const s = secDe(l); if (!s) continue;
      lugar(80); texto(l === 'Conjunto' ? 'Los dos juntos' : l, { tam: 12, neg: true, color: AZ, antes: 6, despues: 3 });
      texto(s.situacion, { tam: 10, despues: 6 });
      for (const x of s.indicadores || []) vineta(`${limpio(x.nombre)}: ${limpio(x.valor)}${x.comparacion ? ` (${limpio(x.comparacion)})` : ''}${x.lectura ? ` — ${limpio(x.lectura)}` : ''}`, { marca: '•' });
      for (const [k, [, t]] of Object.entries(IF_AREA)) { const xs = (s.miradas || {})[k] || []; if (!xs.length) continue; lugar(40); texto(t, { tam: 9.5, neg: true, antes: 4, despues: 1 }); xs.forEach((x) => vineta(x)); }
      if ((s.alertas || []).length) { lugar(30); texto('Alertas', { tam: 9.5, neg: true, color: RO, antes: 4, despues: 1 }); s.alertas.forEach((x) => vineta(x)); }
      y -= 6; }

    // propuestas
    titulo2(`Propuestas · mejora potencial ${limpio(pesos2(impTot))} por mes`);
    for (const p of I.propuestas) {
      lugar(110); y -= 6;
      o.push(`0.85 0.87 0.9 RG 0.5 w ${M} ${y} m ${M + AN} ${y} l S`); y -= 4;
      const imp = p.impacto_mensual ? `+${limpio(pesos2(p.impacto_mensual))}/mes` : '';
      const tl = lineas(`${p.n || p.orden}. ${p.titulo}`, 11, true, AN - (imp ? pdfAncho(imp, 11, true) + 14 : 0));
      tl.forEach((l, i) => { lugar(15); y -= 15; o.push(`${TX} rg BT /F2 11 Tf ${M} ${(y + 3).toFixed(1)} Td ${pdfStr(l)} Tj ET`); if (i === 0 && imp) o.push(`${VE} rg BT /F2 11 Tf ${(M + AN - pdfAncho(imp, 11, true)).toFixed(1)} ${(y + 3).toFixed(1)} Td ${pdfStr(imp)} Tj ET`); });
      texto(`${p.local} · ${(IF_AREA[p.area] || ['', p.area])[1]} · prioridad ${p.prioridad || 'media'} · ${IF_EST[p.estado]}${p.nota ? ' · Nota: ' + p.nota : ''}`, { tam: 8.5, color: GR, despues: 4 });
      texto(`Por qué: ${p.por_que || ''}`, { tam: 9.5, despues: 2 });
      if ((p.como || []).length) { texto('Cómo aplicarla:', { tam: 9.5, neg: true, despues: 0 }); p.como.forEach((x, i) => vineta(x, { marca: `${i + 1}.` })); }
      const meta = [p.responsable && `Responsable: ${p.responsable}`, p.plazo && `Plazo: ${p.plazo}`, p.costo_estimado_pesos ? `Costo: ${pesos2(p.costo_estimado_pesos)}` : 'Sin costo', p.indicador_seguimiento && `Se mide con: ${p.indicador_seguimiento}`].filter(Boolean).join(' · ');
      texto(meta, { tam: 8.5, color: GR, despues: 2 });
      if (p.calculo_impacto) texto(`Cálculo del impacto: ${p.calculo_impacto}`, { tam: 8.5, color: VE, despues: 4 });
    }
    if ((R.seguimiento || []).length) { titulo2('Seguimiento de la semana anterior'); R.seguimiento.forEach((s) => vineta(`${limpio(s.titulo || '')}: ${limpio(s.comentario || '')}`)); }
    if ((R.datos_faltantes || []).length) { titulo2('Datos que faltan para un mejor análisis'); R.datos_faltantes.forEach((d) => vineta(`${limpio(d.que || '')}${d.para_que ? ' — ' + limpio(d.para_que) : ''}${d.como ? ' (Cómo: ' + limpio(d.como) + ')' : ''}`)); }
    y -= 8; texto(`Informe generado por el agente (${I.modelo || ''}) con los datos de la app el ${fmtFecha(I.terminado_en)}. Las estimaciones de impacto son aproximadas: revisá los supuestos antes de decidir.`, { tam: 8, color: GR });
    pags.forEach((p, i) => { const t = `Página ${i + 1} de ${pags.length}`; p.ops.push(`${GR} rg BT /F1 8 Tf ${W - M - pdfAncho(t, 8)} 26 Td ${pdfStr(t)} Tj ET`); });
    pdfArchivo(`Informe semanal ${I.desde} al ${I.hasta}.pdf`, pags, `Informe semanal ${fmtDia(I.desde)} al ${fmtDia(I.hasta)}`);
    toast('PDF descargado');
  }



  // ===== WhatsApp: agente de atención =====
  let waPoll = null;
  const WA_AUT = { CLIENTE: '', AGENTE: '🤖 Agente', PERSONA: '👤', CELULAR: '📱 Desde el celular', SISTEMA: '⚠️' };
  const waHora = (t) => { const d = new Date(t); const hoy = new Date().toDateString() === d.toDateString(); return hoy ? d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }) : d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }); };
  const waTxt = (t) => esc(t || '').replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>').replace(/\n/g, '<br>');
  const waTel = (w) => (/^\d+$/.test(w || '') ? '+' + w : w || '');
  function waBurbuja(m) {
    const sale = m.autor !== 'CLIENTE';
    if (m.autor === 'SISTEMA') return `<div class="wa-sis">${esc(m.texto || '')}</div>`;
    const acc = m.datos && m.datos.acciones ? `<div class="wa-acc">${m.datos.acciones.map((a) => `⚙ ${esc({ ver_carta: 'Miró la carta', ver_turnos: 'Consultó turnos', crear_reserva: 'Cargó la reserva', mis_reservas: 'Buscó sus reservas', cancelar_reserva: 'Canceló la reserva', crear_pedido: 'Cargó el pedido', mis_pedidos: 'Buscó sus pedidos', derivar_al_dueno: 'Te lo derivó' }[a.herramienta] || a.herramienta)}${a.resultado && a.resultado.error ? ` <span class="cp-neg">(${esc(a.resultado.error)})</span>` : a.resultado && a.resultado.prueba ? ' <i>(prueba: no se guardó)</i>' : a.resultado && a.resultado.numero ? ` n.º ${a.resultado.numero}` : a.resultado && a.resultado.id ? ` n.º ${a.resultado.id}` : ''}`).join('<br>')}</div>` : '';
    return `<div class="wa-msg ${sale ? 'sale' : 'entra'} wa-${m.autor.toLowerCase()}">${acc}<div class="wa-bub">${m.tipo && m.tipo !== 'text' ? `<i>[${esc(m.tipo)}]</i> ` : ''}${waTxt(m.texto)}
      <small>${sale ? `${WA_AUT[m.autor]}${m.autor === 'PERSONA' && m.usuario ? ' ' + esc(m.usuario) : ''} · ` : ''}${waHora(m.creado_en)}${m.estado === 'read' ? ' ✓✓' : m.estado === 'delivered' ? ' ✓✓' : m.estado === 'sent' ? ' ✓' : ''}${m.error ? ` <span class="cp-neg" title="${esc(m.error)}">✕ no se envió</span>` : ''}</small></div></div>`;
  }

  VIEWS.whatsapp = async (main) => {
    clearTimeout(waPoll);
    const qs = new URLSearchParams(location.hash.split('?')[1] || '');
    const tab = qs.get('t') || (qs.get('c') ? 'chats' : null);
    const C = await api('/api/wa/config');
    const conectado = C.locales.some((l) => l.phone_number_id) && C.token;
    const t = tab || (conectado ? 'chats' : 'probar');
    main.innerHTML = `<h1>WhatsApp</h1><p class="sub">El agente contesta a los clientes en el número de cada local: horarios, carta y precios, reservas y pedidos. Si alguien del local contesta desde el celular o desde acá, el agente se calla en ese chat.</p>
      <div class="tabs gf-tabs">${[['chats', 'Conversaciones'], ['probar', 'Probar el agente'], ['config', 'Configuración']].map(([k, x]) => `<a class="${t === k ? 'on' : ''}" href="#/whatsapp?t=${k}">${x}</a>`).join('')}</div><div id="wa-body"></div>`;
    const body = $('#wa-body');
    if (!C.claude) body.insertAdjacentHTML('beforebegin', '<div class="card hs-aviso">Falta la clave de Claude en <a href="#/integraciones">Integraciones y claves</a>: sin eso el agente no contesta.</div>');
    if (t === 'probar') return waProbar(body, C);
    if (t === 'config') return waConfig(body, C);
    return waChats(body, C, Number(qs.get('c')) || null);
  };

  async function waChats(body, C, abrir) {
    const conectado = C.locales.some((l) => l.phone_number_id) && C.token;
    body.innerHTML = `${conectado ? '' : '<div class="card hs-aviso">Todavía no hay ningún número conectado. Mirá la guía en <a href="#/whatsapp?t=config">Configuración</a>; mientras tanto podés <a href="#/whatsapp?t=probar">probar el agente</a>.</div>'}
      <div class="wa-chats"><div class="wa-lista card"><div class="wa-fil"><select id="wc-s"><option value="">Los dos locales</option>${C.locales.map((l) => `<option value="${l.sucursal_id}">${esc(l.local)}</option>`).join('')}</select>
        <select id="wc-f"><option value="">Todas</option><option value="derivadas">Te necesitan</option><option value="persona">Atiende una persona</option></select><input id="wc-q" placeholder="Buscar…"></div><div id="wc-l"><p class="muted">Cargando…</p></div></div>
        <div class="wa-panel card" id="wc-p"><div class="wa-vacio muted">Elegí una conversación</div></div></div>`;
    let actual = abrir, L = [];
    const lista = async () => {
      const p = new URLSearchParams({ suc: $('#wc-s').value, f: $('#wc-f').value, q: $('#wc-q').value.trim() });
      const r = await api('/api/wa/conversaciones?' + p); L = r.conversaciones;
      $('#wc-l').innerHTML = L.map((c) => `<div class="wa-it ${c.id === actual ? 'on' : ''}" data-c="${c.id}"><div class="wa-av">${esc((c.cliente_nombre || '?').trim()[0] || '?').toUpperCase()}</div>
        <div class="wa-it-t"><b>${esc(c.cliente_nombre || waTel(c.cliente_wa))}</b><small>${c.ultimo_autor && c.ultimo_autor !== 'CLIENTE' ? (c.ultimo_autor === 'AGENTE' ? '🤖 ' : '👤 ') : ''}${esc((c.ultimo_texto || '').slice(0, 70))}</small>
          <span class="wa-tags">${C.locales.length > 1 ? `<i>${esc(c.local || '')}</i>` : ''}${c.derivada ? '<i class="wa-der">🔔 te necesitan</i>' : c.modo === 'PERSONA' ? '<i>👤 persona</i>' : ''}</span></div>
        <div class="wa-it-d"><small>${waHora(c.ultimo_en)}</small>${c.no_leidos ? `<span class="wa-nl">${c.no_leidos}</span>` : ''}</div></div>`).join('') || '<p class="muted wa-vacio">No hay conversaciones todavía.</p>';
      $$('[data-c]', body).forEach((x) => (x.onclick = () => { actual = Number(x.dataset.c); history.replaceState(null, '', `#/whatsapp?c=${actual}`); $$('[data-c]', body).forEach((y) => y.classList.toggle('on', y === x)); ver(); }));
    };
    const ver = async (suave) => {
      if (!actual) return;
      const c = await api(`/api/wa/conversaciones/${actual}`); const P = $('#wc-p');
      const bot = c.modo === 'BOT' || (c.persona_hasta && new Date(c.persona_hasta) < new Date());
      const fuera = c.ultimo_cliente_en && Date.now() - new Date(c.ultimo_cliente_en) > 24 * 3600e3;
      const abajo = !suave || (P.querySelector('.wa-msgs') && P.querySelector('.wa-msgs').scrollHeight - P.querySelector('.wa-msgs').scrollTop - P.querySelector('.wa-msgs').clientHeight < 60);
      const borrador = $('#wc-t') ? $('#wc-t').value : '';
      P.innerHTML = `<div class="wa-cab"><button class="btn ghost sm wa-volver" id="wc-x">←</button><div><b>${esc(c.cliente_nombre || waTel(c.cliente_wa))}</b><small>${esc(waTel(c.cliente_wa))} · ${esc(c.local || '')}</small></div>
          <div class="wa-modo ${bot ? 'bot' : 'per'}">${bot ? '🤖 Contesta el agente' : `👤 Atiende una persona${c.persona_hasta ? ` hasta las ${waHora(c.persona_hasta)}` : ''}`}<button class="btn sm ${bot ? 'sec' : ''}" id="wc-m">${bot ? 'Lo atiendo yo' : 'Devolver al agente'}</button></div></div>
        ${c.derivada ? `<div class="wa-derb">🔔 <b>El agente te lo derivó:</b> ${esc(c.derivada_motivo || '')} <button class="btn ghost sm" id="wc-ok">Resuelto</button></div>` : ''}
        <div class="wa-msgs">${c.mensajes.map(waBurbuja).join('')}</div>
        ${fuera ? '<div class="wa-sis">Pasaron más de 24 h desde el último mensaje del cliente: WhatsApp no deja escribirle hasta que vuelva a escribir.</div>' : `<div class="wa-env"><textarea id="wc-t" rows="1" placeholder="Escribí como el local… (el agente se pausa en este chat)">${esc(borrador)}</textarea><button class="btn" id="wc-e">Enviar</button></div>`}`;
      const ms = P.querySelector('.wa-msgs'); if (abajo) ms.scrollTop = ms.scrollHeight;
      $('#wc-x').onclick = () => { actual = null; P.innerHTML = '<div class="wa-vacio muted">Elegí una conversación</div>'; body.querySelector('.wa-chats').classList.remove('abierto'); };
      body.querySelector('.wa-chats').classList.add('abierto');
      $('#wc-m').onclick = async () => { await api(`/api/wa/conversaciones/${c.id}/modo`, { method: 'POST', body: { modo: bot ? 'PERSONA' : 'BOT' } }); toast(bot ? 'El agente no va a contestar en este chat por 24 h' : 'El agente vuelve a contestar'); ver(); lista(); };
      if ($('#wc-ok')) $('#wc-ok').onclick = async () => { await api(`/api/wa/conversaciones/${c.id}/resuelta`, { method: 'POST' }); ver(); lista(); };
      const ta = $('#wc-t');
      if (ta) { const enviar = async () => { const tx = ta.value.trim(); if (!tx) return; $('#wc-e').disabled = true; try { await api(`/api/wa/conversaciones/${c.id}/enviar`, { method: 'POST', body: { texto: tx } }); ta.value = ''; ver(); lista(); } catch (e) { toast(e.message, true); $('#wc-e').disabled = false; } };
        $('#wc-e').onclick = enviar; ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer:coarse)').matches) { e.preventDefault(); enviar(); } }; }
    };
    ['#wc-s', '#wc-f'].forEach((s) => ($(s).onchange = lista)); let tq; $('#wc-q').oninput = () => { clearTimeout(tq); tq = setTimeout(lista, 300); };
    await lista(); if (actual) await ver();
    const ciclo = async () => { if (!location.hash.startsWith('#/whatsapp') || !$('#wc-l')) return; try { await lista(); if (actual && !(document.activeElement && document.activeElement.id === 'wc-t' && $('#wc-t').value)) await ver(true); } catch (_) { /* reintenta */ } waPoll = setTimeout(ciclo, 6000); };
    waPoll = setTimeout(ciclo, 6000);
  }

  async function waProbar(body, C) {
    body.innerHTML = `<div class="card wa-prueba"><div class="wa-cab"><div><b>Probá el agente como si fueras un cliente</b><small>No se manda nada por WhatsApp ni se guardan reservas o pedidos.</small></div>
        <div class="wa-modo"><select id="wp-s">${C.locales.map((l) => `<option value="${l.sucursal_id}">${esc(l.local)}</option>`).join('')}</select><button class="btn ghost sm" id="wp-r">Empezar de nuevo</button></div></div>
      <div class="wa-msgs" id="wp-m"></div>
      <div class="wa-sug">${['¿Hasta qué hora abren hoy?', 'Quiero reservar para 4 el sábado a las 21', '¿Qué cervezas tienen y a cuánto?', 'Quiero pedir 2 pizzas para retirar', 'Tengo un reclamo con mi pedido'].map((x) => `<button class="vp-cat" data-sug="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <div class="wa-env"><textarea id="wp-t" rows="1" placeholder="Escribí como un cliente…"></textarea><button class="btn" id="wp-e">Enviar</button></div></div>
      <p class="stock-hint">El agente usa la carta y los precios de la app, las reservas y los pedidos online de cada local, y lo que cargues en <a href="#/whatsapp?t=config">Configuración → Lo que el agente tiene que saber</a>.</p>`;
    const pintar = (ms) => { const box = $('#wp-m'); box.innerHTML = ms.length ? ms.map(waBurbuja).join('') : '<div class="wa-vacio muted">Escribile algo al agente, por ejemplo una de las sugerencias de abajo.</div>'; box.scrollTop = box.scrollHeight; };
    const mandar = async (tx, reiniciar) => {
      const box = $('#wp-m'); if (tx) { box.insertAdjacentHTML('beforeend', waBurbuja({ autor: 'CLIENTE', texto: tx, creado_en: new Date() }) + '<div class="wa-msg sale"><div class="wa-bub wa-escribe"><i></i><i></i><i></i></div></div>'); box.scrollTop = box.scrollHeight; }
      $('#wp-e').disabled = true;
      try { const r = await api('/api/wa/probar', { method: 'POST', body: { sucursal_id: Number($('#wp-s').value), texto: tx, reiniciar } }); pintar(r.mensajes); } catch (e) { toast(e.message, true); $$('.wa-escribe', box).forEach((x) => x.closest('.wa-msg').remove()); }
      $('#wp-e').disabled = false; $('#wp-t').focus();
    };
    $('#wp-e').onclick = () => { const tx = $('#wp-t').value.trim(); if (!tx) return; $('#wp-t').value = ''; mandar(tx); };
    $('#wp-t').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#wp-e').click(); } };
    $$('[data-sug]', body).forEach((b) => (b.onclick = () => mandar(b.dataset.sug)));
    $('#wp-r').onclick = () => mandar('', true);
    $('#wp-s').onchange = () => mandar('', false);
    mandar('', false);
  }

  function waConfig(body, C) {
    const ok = (b) => (b ? '<span class="cp-desc">✔</span>' : '<span class="cp-neg">✕</span>');
    const PLANT = 'Horarios: …\nDirección: …\nQué somos: (ej. bar de cervezas artesanales con pizzas a la piedra y música en vivo los viernes)\nPromos: (ej. happy hour 2x1 de 19 a 21 de martes a jueves)\nDelivery: zona y costo de envío\nEventos: cumpleaños y grupos grandes → se derivan al dueño\nSin TACC / vegetarianos: …\nEstacionamiento, mascotas, accesibilidad: …';
    body.innerHTML = `<div class="card"><h3>Estado</h3><ul class="wa-est">
        <li>${ok(C.claude)} Clave de Claude <small class="muted">(modelo ${esc(C.modelo)})</small></li>
        <li>${ok(C.token)} Token de WhatsApp (Integraciones y claves → WhatsApp Business)</li>
        <li>${ok(C.secreto)} App Secret (para comprobar que los mensajes vienen de Meta)</li>
        <li>${ok(C.verify)} Token de verificación del webhook${C.verify ? `: <code>${esc(C.verify)}</code>` : ''}</li>
        <li>URL del webhook para Meta: <code id="wcf-url">${esc(C.webhook)}</code> <button class="btn ghost sm" id="wcf-cp">Copiar</button></li></ul>
        <p class="muted">Las claves se cargan en <a href="#/integraciones">Integraciones y claves → WhatsApp Business</a>.</p></div>
      ${C.locales.map((l) => `<div class="card wa-loc" data-suc="${l.sucursal_id}"><h3>${esc(l.local)} ${l.phone_number_id && C.token ? '<span class="badge b-APROBADA">conectado</span>' : '<span class="badge b-BORRADOR">sin conectar</span>'}</h3>
        <div class="row"><div class="f"><label>Número (como lo ve la gente)</label><input data-k="numero" value="${esc(l.numero)}" placeholder="+54 9 236 …"></div>
          <div class="f"><label>Phone number ID (de Meta)</label><input data-k="phone_number_id" value="${esc(l.phone_number_id)}" placeholder="Ej.: 123456789012345"></div></div>
        <div class="row"><label class="check"><input type="checkbox" data-k="agente_activo" ${l.agente_activo ? 'checked' : ''}> El agente contesta en este número</label>
          <div class="f"><label>Si alguien contesta a mano, el agente se calla en ese chat por</label><select data-k="pausa_horas">${[[0.5, '30 minutos'], [1, '1 hora'], [3, '3 horas'], [8, '8 horas'], [24, '1 día']].map(([v, x]) => `<option value="${v}" ${Number(l.pausa_horas) === v ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
        <div class="f"><label>Lo que el agente tiene que saber de ${esc(l.local)}</label><textarea data-k="info" rows="9" placeholder="${esc(PLANT)}">${esc(l.info)}</textarea></div>
        <p class="stock-hint">La carta y los precios, las reservas y los pedidos los saca de la app. Acá poné todo lo demás: horarios, dirección, qué tipo de lugar es, promos, zona de delivery, reglas. Si no lo sabe, deriva.</p>
        <div class="form-actions"><button class="btn" data-g="${l.sucursal_id}">Guardar</button></div></div>`).join('')}
      <div class="card wa-guia"><h3>Cómo conectar los números (una sola vez)</h3><ol>
        <li>Entrá a <b>developers.facebook.com</b> → <b>Mis apps</b> → <b>Crear app</b> → tipo <b>Empresa</b> → agregá el producto <b>WhatsApp</b> y elegí tu cuenta de Meta Business.</li>
        <li>En <b>WhatsApp → Configuración de la API</b> agregá el número de cada local. Si ya lo usás en la app WhatsApp Business del celular, elegí conectarlo <b>manteniendo la app</b> (coexistencia): vas a escanear un QR desde el celular y seguís usándolo igual. Abrí la app del celular al menos cada 13 días.</li>
        <li>Copiá el <b>Phone number ID</b> de cada número y pegalo arriba, en su local.</li>
        <li>En <b>Meta Business → Usuarios del sistema</b> creá un usuario administrador, dale acceso a la app y a la cuenta de WhatsApp, y generá un <b>token permanente</b> con los permisos <i>whatsapp_business_messaging</i> y <i>whatsapp_business_management</i>. Cargalo en Integraciones → WhatsApp Business → Token.</li>
        <li>En la app de Meta → <b>Configuración → Básica</b> copiá el <b>App Secret</b> y cargalo en Integraciones. Inventá una palabra para el <b>token de verificación</b> y cargala también.</li>
        <li>En <b>WhatsApp → Configuración → Webhook</b> pegá la URL de arriba y el token de verificación, y suscribite a <b>messages</b> y <b>smb_message_echoes</b> (para que el agente sepa cuando contestás desde el celular).</li>
        <li>Mandale un WhatsApp al número desde otro teléfono: tiene que aparecer en <b>Conversaciones</b> y el agente te contesta.</li></ol>
        <p class="muted">Costos de Meta: las respuestas del agente son mensajes de servicio; cada número tiene 1.000 gratis por mes y después se cobran por mensaje. Lo que contestás desde la app del celular sigue siendo gratis.</p></div>`;
    $('#wcf-cp').onclick = () => { navigator.clipboard.writeText(C.webhook).then(() => toast('URL copiada')); };
    $$('[data-g]', body).forEach((b) => (b.onclick = async () => {
      const card = b.closest('.wa-loc'), g = (k) => card.querySelector(`[data-k="${k}"]`);
      try { await api(`/api/wa/config/${b.dataset.g}`, { method: 'PUT', body: { numero: g('numero').value, phone_number_id: g('phone_number_id').value, agente_activo: g('agente_activo').checked, pausa_horas: Number(g('pausa_horas').value), info: g('info').value } }); toast('Guardado'); }
      catch (e) { toast(e.message, true); }
    }));
  }


  // ===== Legajo del personal =====
  const LG_GRUPOS = [
    ['Datos personales', [['apellido', 'Apellido'], ['nombres', 'Nombres'], ['dni', 'DNI', 'numeric'], ['cuil', 'CUIL', 'numeric', 'XX-XXXXXXXX-X'], ['nacimiento', 'Fecha de nacimiento', 'date'],
      ['nacionalidad', 'Nacionalidad'], ['estado_civil', 'Estado civil', ['', 'Soltero/a', 'En pareja', 'Casado/a', 'Divorciado/a', 'Viudo/a']], ['hijos', 'Hijos a cargo', 'number']]],
    ['Contacto', [['domicilio', 'Domicilio (calle, número, piso)'], ['localidad', 'Localidad'], ['telefono', 'Celular', 'tel'], ['email', 'Email', 'email']]],
    ['Contacto de emergencia', [['emergencia_nombre', 'Nombre'], ['emergencia_vinculo', 'Vínculo', ['', 'Madre', 'Padre', 'Pareja', 'Hermano/a', 'Hijo/a', 'Amigo/a', 'Otro']], ['emergencia_tel', 'Teléfono', 'tel']]],
    ['Salud', [['obra_social', 'Obra social / prepaga'], ['afiliado', 'N.º de afiliado'], ['salud_notas', 'Alergias o algo importante en una emergencia (opcional)']]],
    ['Otros', [['estudios', 'Estudios', ['', 'Primario', 'Secundario incompleto', 'Secundario completo', 'Terciario / universitario en curso', 'Terciario / universitario completo']], ['talle_remera', 'Talle de remera', ['', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']],
      ['talle_pantalon', 'Talle de pantalón'], ['calzado', 'Calzado (n.º)'], ['manipulador_vence', 'Vence el carnet de manipulador', 'date']]],
  ];
  const LG_LAB = [['ingreso', 'Fecha de ingreso', 'date'], ['puesto', 'Puesto', ['', 'Mozo/a', 'Barra / bartender', 'Cocina', 'Ayudante de cocina', 'Bachero/a', 'Cajero/a', 'Encargado/a', 'Delivery', 'Limpieza', 'Administración', 'Otro']],
    ['sucursal_id', 'Local', 'suc'], ['contratacion', 'Contratación', ['', 'Relación de dependencia', 'Monotributo', 'Eventual', 'Pasantía', 'Informal']], ['categoria', 'Categoría del convenio'],
    ['egreso', 'Fecha de egreso', 'date'], ['egreso_motivo', 'Motivo del egreso'], ['notas_rrhh', 'Notas internas', 'area']];
  const lgCampo = (k, t, tipo, ph, v, sucs, obl) => {
    const val = v == null ? '' : v;
    const req = obl && obl.includes(k) ? ' <i class="lg-ob" title="Obligatorio">*</i>' : '';
    if (Array.isArray(tipo)) return `<div class="f"><label>${t}${req}</label><select data-lg="${k}">${(tipo.includes(val) ? tipo : [...tipo, val]).map((o) => `<option value="${esc(o)}" ${String(o) === String(val) ? 'selected' : ''}>${esc(o || '—')}</option>`).join('')}</select></div>`;
    if (tipo === 'suc') return `<div class="f"><label>${t}</label><select data-lg="${k}"><option value="">—</option>${(sucs || []).map((s) => `<option value="${s.id}" ${Number(val) === s.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>`;
    if (tipo === 'area') return `<div class="f lg-ancho"><label>${t}</label><textarea data-lg="${k}" rows="3">${esc(val)}</textarea></div>`;
    const it = tipo === 'numeric' ? 'text" inputmode="numeric' : tipo || 'text';
    return `<div class="f"><label>${t}${req}</label><input type="${it}" data-lg="${k}" value="${esc(val)}" ${ph ? `placeholder="${esc(ph)}"` : ''} autocomplete="off"></div>`;
  };
  const lgLeer = (box) => { const o = {}; $$('[data-lg]', box).forEach((x) => { o[x.dataset.lg] = x.value.trim(); }); return o; };
  async function lgComprimir(file) {
    if (file.type === 'application/pdf') { if (file.size > 8 * 1024 * 1024) throw new Error('El PDF pesa más de 8 MB'); return new Promise((ok, mal) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => mal(new Error('No se pudo leer el archivo')); fr.readAsDataURL(file); }); }
    let bmp; try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (_) { bmp = await new Promise((ok, mal) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => mal(new Error('No se pudo abrir la foto')); im.src = URL.createObjectURL(file); }); }
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.85);
  }
  const lgBarra = (p) => `<div class="lg-barra"><i style="width:${p}%" class="${p === 100 ? 'ok' : ''}"></i></div>`;

  // Pantalla del legajo (sirve para "Mi legajo" y para el de otra persona)
  function lgPantalla(box, L, { gestion = false, sucursales = [], alGuardar } = {}) {
    const uid = L.usuario_id, obl = L.obligatorios || ['apellido', 'nombres', 'dni', 'cuil', 'nacimiento', 'domicilio', 'localidad', 'telefono', 'emergencia_nombre', 'emergencia_tel'];
    const docsObl = ['DNI_FRENTE', 'DNI_DORSO'];
    const NOMB = {}; LG_GRUPOS.forEach(([, cs]) => cs.forEach(([k, t]) => { NOMB[k] = t; })); NOMB.emergencia_nombre = 'Contacto de emergencia'; NOMB.emergencia_tel = 'Teléfono de emergencia'; NOMB.telefono = 'Celular';
    box.innerHTML = `<div class="card lg-cab"><div><b>${esc(L.nombre)}</b><small>${L.nro_legajo ? `Legajo n.º ${esc(L.nro_legajo)} · ` : ''}${esc(L.sucursal || '')}${L.confirmado_en ? ` · confirmado el ${fmtDia(String(L.confirmado_en).slice(0, 10))}` : ''}</small></div>
        <div class="lg-prog"><b>${L.completo}%</b> completo ${lgBarra(L.completo)}</div></div>
      ${L.faltan.length || L.faltan_docs.length ? `<div class="card hs-aviso">Falta: ${[...L.faltan.map((k) => NOMB[k] || k), ...L.faltan_docs.map((t) => (L.tipos_doc || {})[t] || t)].map(esc).join(', ')}.</div>` : ''}
      <div class="card lg-auto"><div><b>✨ Autocompletar con tu DNI</b><p class="muted">Sacale una foto al frente y al dorso del DNI: la app lee los datos y los completa. Revisalos antes de guardar. Las fotos quedan en el legajo.</p></div>
        <div class="lg-auto-b"><label class="btn sec">📷 Frente<input type="file" accept="image/*" capture="environment" data-dni="DNI_FRENTE" hidden></label><label class="btn sec">📷 Dorso<input type="file" accept="image/*" capture="environment" data-dni="DNI_DORSO" hidden></label><span id="lg-auto-st" class="muted"></span></div></div>
      <form id="lg-form" autocomplete="on">${LG_GRUPOS.map(([g, cs]) => `<div class="card"><h3>${g}</h3><div class="lg-grid">${cs.map(([k, t, tipo, ph]) => lgCampo(k, t, tipo, ph, L.datos[k], sucursales, obl)).join('')}</div></div>`).join('')}
        ${gestion ? `<div class="card lg-lab"><h3>🔒 Datos laborales <small class="muted">(solo los ve quien gestiona legajos)</small></h3><div class="lg-grid">${LG_LAB.map(([k, t, tipo]) => lgCampo(k, t, tipo, '', L.datos[k], sucursales)).join('')}</div></div>`
          : (L.datos.ingreso || L.datos.puesto) ? `<div class="card"><h3>Datos laborales</h3><p>${[L.datos.puesto, L.sucursal, L.datos.ingreso ? 'desde el ' + fmtDia(L.datos.ingreso) : null, L.datos.contratacion].filter(Boolean).map(esc).join(' · ')}</p></div>` : ''}
      </form>
      <div class="card"><h3>Documentos</h3>
        <div class="lg-docs">${L.documentos.map((d) => `<div class="lg-doc"><span>${d.mime === 'application/pdf' ? '📄' : '🖼️'}</span><div><b>${esc(d.tipo_nombre)}</b><small>${esc(d.nombre || '')}${d.vence ? ` · vence ${fmtDia(d.vence)}` : ''} · ${fmtDia(String(d.creado_en).slice(0, 10))}</small></div>
          <button class="btn ghost sm" data-dv="${d.id}">Ver</button><button class="btn ghost sm" data-dx="${d.id}">✕</button></div>`).join('') || '<p class="muted">Todavía no hay documentos.</p>'}</div>
        <div class="row lg-subir"><div class="f"><label>Subir</label><select id="lg-dt">${Object.entries(L.tipos_doc || {}).map(([k, t]) => `<option value="${k}">${esc(t)}${docsObl.includes(k) ? ' *' : ''}</option>`).join('')}</select></div>
          <div class="f" id="lg-dv-w" hidden><label>Vence</label><input type="date" id="lg-dv"></div>
          <label class="btn sec">📎 Elegir foto o PDF<input type="file" id="lg-df" accept="image/*,application/pdf" hidden></label></div></div>
      <div class="lg-pie"><button class="btn" id="lg-ok">Guardar</button>${gestion ? '' : '<label class="check"><input type="checkbox" id="lg-conf"> Confirmo que mis datos son correctos</label>'}</div>`;
    const subir = async (tipo, file, vence) => {
      const archivo = await lgComprimir(file);
      await api(`/api/legajos/${uid}/documentos`, { method: 'POST', body: { tipo, nombre: file.name, archivo, vence } });
      return archivo;
    };
    const fotosDni = {};
    $$('[data-dni]', box).forEach((inp) => (inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return; const st = $('#lg-auto-st');
      try {
        st.textContent = 'Subiendo la foto…'; fotosDni[inp.dataset.dni] = await subir(inp.dataset.dni, f);
        st.textContent = 'Leyendo el DNI…';
        const r = await api('/api/legajo/leer-dni', { method: 'POST', body: { imagenes: Object.values(fotosDni) } });
        let n = 0; for (const [k, v] of Object.entries(r.datos || {})) { const el = $(`[data-lg="${k}"]`, box); if (el && v && el.value !== String(v)) { el.value = v; el.classList.add('lg-auto-ok'); n++; } }
        st.innerHTML = n ? `✔ Completé ${n} dato${n === 1 ? '' : 's'} (en verde). Revisalos y tocá <b>Guardar</b>.` : 'Guardé la foto, pero no pude leer datos nuevos. Completalos a mano.';
        if (!fotosDni.DNI_DORSO && inp.dataset.dni === 'DNI_FRENTE') st.innerHTML += ' Sacale también al dorso (trae el domicilio y el CUIL).';
      } catch (e) { st.innerHTML = `<span class="cp-neg">${esc(e.message)}</span>`; }
    }));
    $('#lg-dt').onchange = (e) => { $('#lg-dv-w').hidden = !['MANIPULADOR', 'CERTIFICADO', 'CONTRATO'].includes(e.target.value); };
    $('#lg-df').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { toast('Subiendo…'); await subir($('#lg-dt').value, f, $('#lg-dv').value || null); toast('Documento guardado'); alGuardar(); } catch (x) { toast(x.message, true); } };
    $$('[data-dv]', box).forEach((b) => (b.onclick = async () => { const d = await api(`/api/legajos/documentos/${b.dataset.dv}`);
      modal(d.mime === 'application/pdf' ? `<h2>${esc(d.nombre || '')}</h2><iframe src="${d.archivo}" class="lg-pdf"></iframe><div class="form-actions"><a class="btn sec" download="${esc(d.nombre || 'documento.pdf')}" href="${d.archivo}">Descargar</a><button class="btn" data-close>Cerrar</button></div>`
        : `<img src="${d.archivo}" class="lg-img"><div class="form-actions"><a class="btn sec" download="${esc(d.nombre || 'documento.jpg')}" href="${d.archivo}">Descargar</a><button class="btn" data-close>Cerrar</button></div>`, { wide: true }); }));
    $$('[data-dx]', box).forEach((b) => (b.onclick = async () => { if (!confirm('¿Borrar este documento?')) return; await api(`/api/legajos/documentos/${b.dataset.dx}`, { method: 'DELETE' }); alGuardar(); }));
    $('#lg-ok').onclick = async () => {
      const datos = lgLeer($('#lg-form', box)); if ($('#lg-conf') && $('#lg-conf').checked) datos.confirmar = true;
      try { await api(gestion ? `/api/legajos/${uid}` : '/api/legajo', { method: 'PUT', body: datos }); toast('Legajo guardado'); alGuardar(); } catch (e) { toast(e.message, true); }
    };
  }

  VIEWS['mi-legajo'] = async (main) => {
    main.innerHTML = '<h1>Mi legajo</h1><p class="sub">Tus datos para la empresa: completalos una vez y mantenelos al día. Los obligatorios tienen <i class="lg-ob">*</i>.</p><div id="lg-b"><p class="muted">Cargando…</p></div>';
    const cargar = async () => { const L = await api('/api/legajo'); lgPantalla($('#lg-b'), L, { alGuardar: cargar }); };
    await cargar();
  };

  VIEWS.legajos = async (main) => {
    const qs = new URLSearchParams(location.hash.split('?')[1] || '');
    const uid = Number(qs.get('u'));
    if (uid) {
      main.innerHTML = '<p><a href="#/legajos">← Todos los legajos</a></p><h1>Legajo</h1><div id="lg-b"><p class="muted">Cargando…</p></div>';
      const R = await api('/api/legajos');
      const cargar = async () => { const L = await api(`/api/legajos/${uid}`); lgPantalla($('#lg-b'), { ...L, obligatorios: R.obligatorios }, { gestion: true, sucursales: R.sucursales, alGuardar: cargar }); };
      return cargar();
    }
    main.innerHTML = '<h1>Legajos del personal</h1><p class="sub">Cada persona completa su legajo desde «Mi legajo» (con el DNI se autocompleta). Acá ves cómo vienen, completás los datos laborales y les pedís que terminen.</p><div id="lg-l"><p class="muted">Cargando…</p></div>';
    const R = await api('/api/legajos');
    const hoy = new Date().toISOString().slice(0, 10), en30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const activos = R.legajos.filter((l) => l.activo);
    const incompletos = activos.filter((l) => l.completo < 100 && l.rol !== 'ADMIN');
    const venc = activos.filter((l) => l.datos.manipulador_vence && l.datos.manipulador_vence <= en30);
    let filtro = 'activos', q = '';
    const pintar = () => {
      const lista = R.legajos.filter((l) => (filtro === 'todos' || (filtro === 'activos' ? l.activo : filtro === 'incompletos' ? l.activo && l.completo < 100 : !l.activo)) && (!q || `${l.nombre} ${l.datos.dni || ''} ${l.nro_legajo || ''}`.toLowerCase().includes(q)));
      $('#lg-tb').innerHTML = lista.map((l) => `<tr data-u="${l.usuario_id}" class="${l.activo ? '' : 'muted'}"><td><b>${esc(l.nombre)}</b><small class="muted"> ${l.nro_legajo ? 'n.º ' + esc(l.nro_legajo) : ''}</small>${l.activo ? '' : ' <span class="badge b-CANCELADO">inactivo</span>'}</td>
        <td>${esc(l.datos.dni || '—')}</td><td class="lg-oc">${esc(l.datos.puesto || '—')}${l.sucursal ? ` · ${esc(l.sucursal)}` : ''}</td><td class="lg-oc">${l.datos.ingreso ? fmtDia(l.datos.ingreso) : '—'}</td>
        <td class="lg-oc">${l.datos.manipulador_vence ? `<span class="${l.datos.manipulador_vence < hoy ? 'cp-neg' : l.datos.manipulador_vence <= en30 ? 'lg-am' : ''}">${fmtDia(l.datos.manipulador_vence)}</span>` : '—'}</td>
        <td><div class="lg-mini">${lgBarra(l.completo)}<small>${l.completo}%</small></div></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nadie con ese filtro</td></tr>';
      $$('#lg-tb [data-u]').forEach((tr) => (tr.onclick = () => { location.hash = `#/legajos?u=${tr.dataset.u}`; }));
    };
    $('#lg-l').innerHTML = `<div class="co-tiles"><div class="co-tile"><small>Personal activo</small><b>${activos.length}</b></div><div class="co-tile"><small>Legajos completos</small><b>${activos.filter((l) => l.completo === 100).length}</b><span class="muted">de ${activos.length}</span></div>
        <div class="co-tile"><small>Para completar</small><b class="${incompletos.length ? 'cp-neg' : ''}">${incompletos.length}</b></div><div class="co-tile"><small>Carnet de manipulador vencido o por vencer</small><b class="${venc.length ? 'cp-neg' : ''}">${venc.length}</b></div></div>
      <div class="toolbar"><div class="su-pres">${[['activos', 'Activos'], ['incompletos', 'Para completar'], ['inactivos', 'Inactivos'], ['todos', 'Todos']].map(([k, t]) => `<button class="vp-cat ${k === filtro ? 'on' : ''}" data-fl="${k}">${t}</button>`).join('')}</div>
        <input id="lg-q" placeholder="Buscar nombre, DNI o n.º…"><button class="btn sec" id="lg-pedir" ${incompletos.length ? '' : 'disabled'}>🔔 Pedir que completen (${incompletos.length})</button><button class="btn ghost" id="lg-xls">⬇ Descargar</button></div>
      <div class="tbl-wrap"><table class="lg-tbl"><thead><tr><th>Persona</th><th>DNI</th><th class="lg-oc">Puesto · local</th><th class="lg-oc">Ingreso</th><th class="lg-oc">Manipulador</th><th>Completo</th></tr></thead><tbody id="lg-tb"></tbody></table></div>`;
    $$('[data-fl]').forEach((b) => (b.onclick = () => { filtro = b.dataset.fl; $$('[data-fl]').forEach((x) => x.classList.toggle('on', x === b)); pintar(); }));
    $('#lg-q').oninput = (e) => { q = e.target.value.trim().toLowerCase(); pintar(); };
    $('#lg-pedir').onclick = async () => { try { const r = await api('/api/legajos/pedir', { method: 'POST', body: {} }); toast(r.avisados ? `Avisamos a ${r.avisados} persona${r.avisados === 1 ? '' : 's'} en el celular` : 'Nadie para avisar (o no tienen las notificaciones activadas)'); } catch (e) { toast(e.message, true); } };
    $('#lg-xls').onclick = () => { const C = [...LG_GRUPOS.flatMap(([, cs]) => cs), ...LG_LAB.filter(([k]) => k !== 'notas_rrhh')];
      descargarExcel(`Legajos del personal ${new Date().toISOString().slice(0, 10)}.xlsx`, [{ nombre: 'Legajos', filas: [['Nombre', 'N.º legajo', 'Activo', 'Completo %', ...C.map(([, t]) => t)],
        ...R.legajos.map((l) => [l.nombre, l.nro_legajo || '', l.activo ? 'Sí' : 'No', l.completo, ...C.map(([k, , tipo]) => { const v = l.datos[k]; return v == null ? '' : tipo === 'date' ? fmtDia(v) : k === 'sucursal_id' ? (R.sucursales.find((s) => s.id === v) || {}).nombre || '' : v; })])] }]); };
    pintar();
  };


  // ===== Postulaciones (Trabajá con nosotros) =====
  const PO_EST = { NUEVA: ['🆕', 'Nueva'], VISTA: ['👀', 'Vista'], ENTREVISTA: ['🗓️', 'Entrevista'], CONTRATADA: ['✅', 'Contratada'], DESCARTADA: ['✕', 'Descartada'] };
  const PO_DIAS = [['lun', 'Lu'], ['mar', 'Ma'], ['mie', 'Mi'], ['jue', 'Ju'], ['vie', 'Vi'], ['sab', 'Sá'], ['dom', 'Do']];
  const PO_TUR = { manana: 'M', tarde: 'T', noche: 'N' };
  const poEstr = (n) => '★★★★★'.slice(0, n || 0) + '☆☆☆☆☆'.slice(0, 5 - (n || 0));
  const poDisp = (d) => PO_DIAS.filter(([k]) => d[k]).map(([k, t]) => `${t} ${d[k].map((x) => PO_TUR[x]).join('')}`).join(' · ') || 'Sin indicar';
  VIEWS.postulaciones = async (main) => {
    const qs = new URLSearchParams(location.hash.split('?')[1] || '');
    const tab = qs.get('t') || 'lista';
    const url = `${location.origin}/trabaja`;
    main.innerHTML = `<h1>Postulaciones</h1><p class="sub">Lo que llega desde la página <b>Trabajá con nosotros</b>: <a href="${url}" target="_blank" rel="noopener">${url.replace(/^https?:\/\//, '')}</a> <button class="btn ghost sm" id="po-cp">Copiar link</button></p>
      <div class="tabs gf-tabs">${[['lista', 'Postulaciones'], ['busquedas', 'Búsquedas y página']].map(([k, t]) => `<a class="${tab === k ? 'on' : ''}" href="#/postulaciones?t=${k}">${t}</a>`).join('')}</div><div id="po-b"><p class="muted">Cargando…</p></div>`;
    $('#po-cp').onclick = () => navigator.clipboard.writeText(url).then(() => toast('Link copiado: compartilo en Instagram o por WhatsApp'));
    const R = await api('/api/postulaciones');
    const body = $('#po-b');
    if (tab === 'busquedas') return poBusquedas(body, R);
    let f = { est: 'activas', puesto: '', local: '', q: '' };
    const pintar = () => {
      const L = R.postulaciones.filter((p) => (f.est === 'activas' ? !['DESCARTADA', 'CONTRATADA'].includes(p.estado) : !f.est || p.estado === f.est) && (!f.puesto || p.puestos.includes(f.puesto))
        && (!f.local || p.locales.includes(Number(f.local))) && (!f.q || `${p.nombre} ${p.apellido} ${p.celular} ${p.localidad || ''} ${p.experiencia || ''}`.toLowerCase().includes(f.q)));
      $('#po-l').innerHTML = L.map((p) => `<div class="card po-it ${p.estado === 'NUEVA' ? 'nueva' : ''}" data-p="${p.id}">
          <div class="po-av">${p.tiene_foto ? `<img data-foto="${p.id}" alt="">` : esc((p.nombre[0] || '?').toUpperCase())}</div>
          <div class="po-t"><span class="po-n"><b>${esc(p.nombre)} ${esc(p.apellido)}</b>${p.edad ? `<small class="muted">${p.edad} años</small>` : ''}${p.tiene_video ? '<span class="po-vbadge" title="Mandó video de presentación">🎥 video</span>' : ''}${poCompl(p)}</span>
            <small>${esc(p.puestos.join(', ') || 'Sin puesto elegido')}${p.localidad ? ' · ' + esc(p.localidad) : ''}</small>
            <small class="muted">${esc(poDisp(p.disponibilidad))}</small></div>
          <div class="po-d"><span class="badge po-${p.estado.toLowerCase()}">${PO_EST[p.estado][0]} ${PO_EST[p.estado][1]}</span>${p.estrellas ? `<span class="po-es">${poEstr(p.estrellas)}</span>` : ''}<small class="muted">${fmtFecha(p.creado_en)}</small></div></div>`).join('') || '<div class="card empty">No hay postulaciones con ese filtro.</div>';
      $$('[data-p]', body).forEach((c) => (c.onclick = () => poVer(R.postulaciones.find((x) => x.id === Number(c.dataset.p)), R, pintar)));
      $$('[data-foto]', body).forEach(async (im) => { try { const a = await api(`/api/postulaciones/${im.dataset.foto}/archivo?que=foto`); im.src = a.archivo; } catch (_) { /* sin foto */ } });
    };
    const cuenta = (e) => R.postulaciones.filter((p) => p.estado === e).length;
    body.innerHTML = `<div class="co-tiles"><div class="co-tile"><small>Nuevas</small><b class="${cuenta('NUEVA') ? 'cp-neg' : ''}">${cuenta('NUEVA')}</b></div><div class="co-tile"><small>Para entrevistar</small><b>${cuenta('ENTREVISTA')}</b></div>
        <div class="co-tile"><small>Contratadas</small><b>${cuenta('CONTRATADA')}</b></div><div class="co-tile"><small>Total recibidas</small><b>${R.postulaciones.length}</b></div></div>
      ${R.config.activo ? '' : '<div class="card hs-aviso">La página está <b>cerrada</b>: no se reciben postulaciones. Abrila en «Búsquedas y página».</div>'}
      <div class="toolbar"><select id="po-e"><option value="activas">Abiertas</option>${Object.entries(PO_EST).map(([k, [, t]]) => `<option value="${k}">${t}</option>`).join('')}<option value="">Todas</option></select>
        <select id="po-pu"><option value="">Todos los puestos</option>${R.puestos.map((p) => `<option>${esc(p.nombre)}</option>`).join('')}</select>
        ${R.sucursales.length > 1 ? `<select id="po-lo"><option value="">Los dos locales</option>${R.sucursales.map((s) => `<option value="${s.id}">${esc(s.nombre)}</option>`).join('')}</select>` : ''}
        <input id="po-q" placeholder="Buscar nombre, celular, experiencia…"><button class="btn ghost" id="po-xls">⬇ Descargar</button></div>
      <div id="po-l"></div>`;
    $('#po-e').onchange = (e) => { f.est = e.target.value; pintar(); }; $('#po-pu').onchange = (e) => { f.puesto = e.target.value; pintar(); };
    if ($('#po-lo')) $('#po-lo').onchange = (e) => { f.local = e.target.value; pintar(); };
    $('#po-q').oninput = (e) => { f.q = e.target.value.trim().toLowerCase(); pintar(); };
    $('#po-xls').onclick = () => descargarExcel(`Postulaciones ${new Date().toISOString().slice(0, 10)}.xlsx`, [{ nombre: 'Postulaciones', filas: [['Fecha', 'Nombre', 'Apellido', 'Edad', 'Celular', 'Email', 'Localidad', 'Puestos', 'Locales', 'Disponibilidad', 'Experiencia', 'Video', 'Completa %', 'Estado', 'Estrellas', 'Notas'],
      ...R.postulaciones.map((p) => [fmtFecha(p.creado_en), p.nombre, p.apellido, p.edad || '', p.celular, p.email || '', p.localidad || '', p.puestos.join(', '), p.locales.map((id) => (R.sucursales.find((s) => s.id === id) || {}).nombre).filter(Boolean).join(', '), poDisp(p.disponibilidad), p.experiencia || '', p.tiene_video ? 'Sí' : '', p.completitud, PO_EST[p.estado][1], p.estrellas || '', p.notas || ''])] }]);
    pintar();
    if (qs.get('id')) { const p = R.postulaciones.find((x) => x.id === Number(qs.get('id'))); if (p) poVer(p, R, pintar); }
  };

  // cuán completa vino la postulación (mismas estrellas que ve el postulante); no confundir con la calificación del encargado
  function poCompl(p, largo) {
    if (p.completitud == null) return '';
    const w = Math.max(0, Math.min(100, p.completitud));
    return ` <span class="po-compl" title="Postulación completa al ${w}% (datos, CV, video, foto…)"><span class="po-compl-e">★★★★★<i style="width:${w}%">★★★★★</i></span>${largo ? ` Postulación completa al ${w}%` : ` ${w}%`}</span>`;
  }
  async function poVer(p, R, repintar) {
    const wa = `https://wa.me/${String(p.celular).replace(/\D/g, '').replace(/^0/, '').replace(/^(?!54)/, '549')}?text=${encodeURIComponent(`¡Hola ${p.nombre}! Te escribimos de Vinilo por tu postulación${p.puestos.length ? ' para ' + p.puestos.join(' / ') : ''}. ¿Podés venir a una entrevista?`)}`;
    const md = modal(`<div class="po-cab"><div class="po-av grande" id="pv-av">${esc((p.nombre[0] || '?').toUpperCase())}</div><div><h2>${esc(p.nombre)} ${esc(p.apellido)}</h2>
        <small class="muted">${[p.edad && `${p.edad} años`, p.localidad, p.dni && `DNI ${p.dni}`].filter(Boolean).map(esc).join(' · ')} · se postuló el ${fmtFecha(p.creado_en)}</small><div style="margin-top:4px">${poCompl(p, true)}</div></div></div>
      <div class="po-acc"><a class="btn" href="${wa}" target="_blank" rel="noopener">💬 WhatsApp</a>${p.email ? `<a class="btn sec" href="mailto:${esc(p.email)}">✉️ Email</a>` : ''}<a class="btn sec" href="tel:${esc(p.celular)}">📞 ${esc(p.celular)}</a>${p.instagram ? `<a class="btn ghost" target="_blank" rel="noopener" href="https://instagram.com/${esc(p.instagram.replace(/^@/, ''))}">${esc(p.instagram)}</a>` : ''}</div>
      <div class="po-g"><div>
        <p><b>Puestos:</b> ${esc(p.puestos.join(', ') || '—')}<br><b>Locales:</b> ${esc(p.locales.map((id) => (R.sucursales.find((s) => s.id === id) || {}).nombre).filter(Boolean).join(', ') || '—')}</p>
        <div class="po-disp">${PO_DIAS.map(([k, t]) => `<div><small>${t}</small>${['manana', 'tarde', 'noche'].map((x) => `<i class="${(p.disponibilidad[k] || []).includes(x) ? 'on' : ''}" title="${x}">${PO_TUR[x]}</i>`).join('')}</div>`).join('')}</div>
        ${p.tiene_video ? `<h4>🎥 Video de presentación${p.video_seg ? ` <small class="muted">${p.video_seg} s</small>` : ''}</h4><div class="po-video" id="pv-vid"><button class="btn sec sm" id="pv-vb">▶ Ver video</button></div>` : ''}
        ${p.experiencia ? `<h4>Experiencia</h4><p class="po-tx">${esc(p.experiencia)}</p>` : ''}${p.mensaje ? `<h4>Mensaje</h4><p class="po-tx">${esc(p.mensaje)}</p>` : ''}
        <h4>CV <small class="muted">${esc(p.cv_nombre || '')}</small></h4><div class="po-cvb"><button class="btn sec sm" id="pv-cv">📄 Ver CV</button>${/pdf|image/.test(p.cv_mime || '') ? `<button class="btn ghost sm" id="pv-ia" ${R.clave_claude ? '' : 'disabled title="Falta la clave de Claude"'}>✨ Resumir con IA</button>` : ''}</div>
        <div id="pv-res" class="po-res">${p.resumen_ia ? mdLite(p.resumen_ia) : ''}</div>
      </div><div class="po-lat">
        <label>Estado</label><div class="po-ests">${Object.entries(PO_EST).map(([k, [i, t]]) => `<button class="vp-cat ${p.estado === k ? 'on' : ''}" data-est="${k}">${i} ${t}</button>`).join('')}</div>
        <label>Calificación</label><div class="po-star">${[1, 2, 3, 4, 5].map((n) => `<button data-st="${n}" class="${(p.estrellas || 0) >= n ? 'on' : ''}">★</button>`).join('')}</div>
        <label>Notas</label><textarea id="pv-n" rows="5" placeholder="Cómo fue la entrevista, referencias…">${esc(p.notas || '')}</textarea>
        <button class="btn ghost sm" id="pv-del">Borrar postulación</button></div></div>
      <div class="form-actions"><button class="btn" data-close>Cerrar</button></div>`, { wide: true });
    const guardar = async (b, msg) => { try { await api(`/api/postulaciones/${p.id}`, { method: 'PUT', body: b }); Object.assign(p, b); if (msg) toast(msg); repintar(); } catch (e) { toast(e.message, true); } };
    if (p.estado === 'NUEVA') guardar({ estado: 'VISTA' });
    if (p.tiene_foto) api(`/api/postulaciones/${p.id}/archivo?que=foto`).then((a) => { $('#pv-av', md).innerHTML = `<img src="${a.archivo}" alt="">`; }).catch(() => {});
    $$('[data-est]', md).forEach((b) => (b.onclick = () => { $$('[data-est]', md).forEach((x) => x.classList.toggle('on', x === b)); guardar({ estado: b.dataset.est }, `Marcada como ${PO_EST[b.dataset.est][1].toLowerCase()}`); }));
    $$('[data-st]', md).forEach((b) => (b.onclick = () => { const n = Number(b.dataset.st) === p.estrellas ? null : Number(b.dataset.st); $$('[data-st]', md).forEach((x) => x.classList.toggle('on', n && Number(x.dataset.st) <= n)); guardar({ estrellas: n }); }));
    $('#pv-n', md).onchange = (e) => guardar({ notas: e.target.value }, 'Notas guardadas');
    $('#pv-del', md).onclick = async () => { if (!confirm(`¿Borrar la postulación de ${p.nombre} ${p.apellido} con su CV?`)) return; await api(`/api/postulaciones/${p.id}`, { method: 'DELETE' }); R.postulaciones.splice(R.postulaciones.indexOf(p), 1); closeModal(); repintar(); };
    if ($('#pv-vb', md)) $('#pv-vb', md).onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = 'Cargando video…';
      try {
        const a = await api(`/api/postulaciones/${p.id}/archivo?que=video`);
        const blob = await (await fetch(a.archivo)).blob();
        $('#pv-vid', md).innerHTML = `<video src="${URL.createObjectURL(blob)}" controls autoplay playsinline></video>`;
      } catch (x) { toast(x.message, true); e.target.disabled = false; e.target.textContent = '▶ Ver video'; }
    };
    $('#pv-cv', md).onclick = async () => {
      const a = await api(`/api/postulaciones/${p.id}/archivo`);
      if (/pdf/.test(a.mime)) { const w = window.open(); if (w) { w.document.write(`<title>${esc(a.nombre)}</title><iframe src="${a.archivo}" style="border:0;position:fixed;inset:0;width:100%;height:100%"></iframe>`); w.document.close(); } else { const l = document.createElement('a'); l.href = a.archivo; l.download = a.nombre || 'cv.pdf'; l.click(); } }
      else if (/^image\//.test(a.mime)) { const w = window.open(); if (w) { w.document.write(`<title>${esc(a.nombre)}</title><img src="${a.archivo}" style="max-width:100%">`); w.document.close(); } }
      else { const l = document.createElement('a'); l.href = a.archivo; l.download = a.nombre || 'cv.docx'; l.click(); toast('CV descargado (Word)'); }
    };
    if ($('#pv-ia', md)) $('#pv-ia', md).onclick = async (e) => { e.target.disabled = true; e.target.textContent = 'Leyendo el CV…'; try { const r = await api(`/api/postulaciones/${p.id}/resumir`, { method: 'POST' }); p.resumen_ia = r.resumen; $('#pv-res', md).innerHTML = mdLite(r.resumen); } catch (x) { toast(x.message, true); } e.target.disabled = false; e.target.textContent = '✨ Resumir con IA'; };
  }

  function poBusquedas(body, R) {
    body.innerHTML = `<div class="card"><h3>Página «Trabajá con nosotros»</h3>
        <label class="check"><input type="checkbox" id="pc-a" ${R.config.activo ? 'checked' : ''}> Recibiendo postulaciones</label>
        <div class="f"><label>Texto de presentación (arriba de la página)</label><textarea id="pc-t" rows="3" placeholder="Buscamos gente con buena onda, ganas de aprender y de laburar en equipo…">${esc(R.config.texto)}</textarea></div>
        <div class="form-actions"><a class="btn ghost" href="/trabaja" target="_blank" rel="noopener">Ver la página</a><button class="btn" id="pc-ok">Guardar</button></div></div>
      <div class="card"><div class="gf-cab"><h3>Puestos que se muestran</h3><button class="btn sec sm" id="pp-n">+ Agregar puesto</button></div>
        <div class="tbl-wrap"><table><thead><tr><th>Puesto</th><th>Local</th><th class="num">Postulados</th><th>Visible</th><th></th></tr></thead><tbody>
        ${R.puestos.map((p) => `<tr class="${p.activo ? '' : 'muted'}"><td><b>${esc(p.nombre)}</b>${p.descripcion ? `<br><small class="muted">${esc(p.descripcion)}</small>` : ''}</td><td>${esc(p.local || 'Cualquiera')}</td><td class="num">${p.n}</td>
          <td><label class="check"><input type="checkbox" data-vis="${p.id}" ${p.activo ? 'checked' : ''}></label></td><td class="num nw"><button class="btn ghost sm" data-ed="${p.id}">Editar</button><button class="btn ghost sm" data-del="${p.id}">✕</button></td></tr>`).join('')}</tbody></table></div>
        <p class="stock-hint">Destildá «Visible» para sacar un puesto de la página sin borrarlo.</p></div>`;
    $('#pc-ok').onclick = async () => { try { await api('/api/empleo/config', { method: 'PUT', body: { activo: $('#pc-a').checked, texto: $('#pc-t').value } }); toast('Guardado'); } catch (e) { toast(e.message, true); } };
    const form = (p) => {
      p = p || { activo: true };
      modal(`<h2>${p.id ? 'Editar puesto' : 'Nuevo puesto'}</h2><div class="f"><label>Puesto</label><input id="pp-nom" value="${esc(p.nombre || '')}" placeholder="Ej.: Mozo/a de fin de semana"></div>
        <div class="f"><label>Descripción corta</label><input id="pp-des" value="${esc(p.descripcion || '')}" placeholder="Ej.: viernes y sábados de 20 a 3"></div>
        <div class="f"><label>Local</label><select id="pp-suc"><option value="">Cualquiera</option>${R.sucursales.map((s) => `<option value="${s.id}" ${p.sucursal_id === s.id ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></div>
        <div class="form-actions"><button class="btn sec" data-close>Cancelar</button><button class="btn" id="pp-ok">Guardar</button></div>`);
      $('#pp-ok').onclick = async () => { try { await api('/api/empleo/puestos', { method: 'POST', body: { id: p.id, nombre: $('#pp-nom').value, descripcion: $('#pp-des').value, sucursal_id: $('#pp-suc').value || null, activo: p.activo !== false } }); closeModal(); VIEWS.postulaciones($('#main')); } catch (e) { toast(e.message, true); } };
    };
    $('#pp-n').onclick = () => form();
    $$('[data-ed]', body).forEach((b) => (b.onclick = () => form(R.puestos.find((x) => x.id === Number(b.dataset.ed)))));
    $$('[data-vis]', body).forEach((c) => (c.onchange = async () => { const p = R.puestos.find((x) => x.id === Number(c.dataset.vis)); await api('/api/empleo/puestos', { method: 'POST', body: { ...p, activo: c.checked } }); p.activo = c.checked; c.closest('tr').classList.toggle('muted', !c.checked); }));
    $$('[data-del]', body).forEach((b) => (b.onclick = async () => { if (!confirm('¿Borrar este puesto?')) return; await api(`/api/empleo/puestos/${b.dataset.del}`, { method: 'DELETE' }); VIEWS.postulaciones($('#main')); }));
  }


  boot();
})();
