// Factura electrónica de ARCA (ex AFIP): WSAA (login con certificado) + WSFEv1 (CAE).
// El certificado y la clave privada se cargan en Render → Environment:
//   ARCA_CERT / ARCA_KEY (PEM, o en base64) — o por CUIT: ARCA_CERT_<CUIT> / ARCA_KEY_<CUIT>
// Los datos fiscales (CUIT, punto de venta, condición) se configuran por sucursal en el POS.
const https = require('https');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const URLS = {
  wsaa: { h: 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms', p: 'https://wsaa.afip.gov.ar/ws/services/LoginCms' },
  wsfe: { h: 'https://wswhomo.afip.gov.ar/wsfev1/service.asmx', p: 'https://servicios1.afip.gov.ar/wsfev1/service.asmx' },
};
const TIPOS = { 1: 'Factura A', 6: 'Factura B', 11: 'Factura C', 3: 'Nota de crédito A', 8: 'Nota de crédito B', 13: 'Nota de crédito C' };
const LETRA = { 1: 'A', 6: 'B', 11: 'C', 3: 'A', 8: 'B', 13: 'C' };
const NC_DE = { 1: 3, 6: 8, 11: 13 };
const COND_RECEPTOR = { RI: 1, EXENTO: 4, CF: 5, MONO: 6 };
const ALIC = { 0: 3, 2.5: 9, 5: 8, 10.5: 4, 21: 5, 27: 6 };

class ArcaError extends Error {}
const si = (v) => v === true || v === 't' || v === 'true' || v === 1;
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const pem = (v) => { if (!v) return null; v = String(v).trim(); if (!/BEGIN/.test(v)) { try { v = Buffer.from(v, 'base64').toString('utf8'); } catch (_) { return null; } } return v.replace(/\\n/g, '\n'); };
function credenciales(cuit) {
  const cert = pem(process.env[`ARCA_CERT_${cuit}`] || process.env.ARCA_CERT);
  const key = pem(process.env[`ARCA_KEY_${cuit}`] || process.env.ARCA_KEY);
  return cert && key ? { cert, key } : null;
}
const configurado = (cuit) => !!credenciales(cuit);
const fechaAR = (d = new Date()) => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10);
const xmlEsc = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
const desEsc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tag = (xml, t) => { const m = new RegExp(`<(?:\\w+:)?${t}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${t}>`).exec(xml); return m ? m[1] : null; };
const tags = (xml, t) => { const out = []; const re = new RegExp(`<(?:\\w+:)?${t}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${t}>`, 'g'); let m; while ((m = re.exec(xml))) out.push(m[1]); return out; };

function soap(url, accion, cuerpo) {
  const u = new URL(url), lib = u.protocol === 'http:' ? http : https;
  const data = Buffer.from(cuerpo, 'utf8');
  return new Promise((ok, mal) => {
    const req = lib.request({ hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: accion, 'Content-Length': data.length },
      // Los servidores de ARCA usan claves DH viejas: hay que bajar el nivel de seguridad de OpenSSL para poder conectar
      ciphers: 'DEFAULT@SECLEVEL=1', timeout: 30000 }, (res) => {
      const ch = []; res.on('data', (c) => ch.push(c)); res.on('end', () => {
        const txt = Buffer.concat(ch).toString('utf8');
        const falla = tag(txt, 'faultstring');
        if (falla) return mal(new ArcaError(desEsc(falla)));
        if (res.statusCode >= 400) return mal(new ArcaError(`ARCA respondió HTTP ${res.statusCode}`));
        ok(txt);
      });
    });
    req.on('timeout', () => req.destroy(new ArcaError('ARCA no respondió a tiempo (30 s)')));
    req.on('error', (e) => mal(e instanceof ArcaError ? e : new ArcaError(`No se pudo conectar con ARCA: ${e.message}`)));
    req.end(data);
  });
}

// Firma el pedido de acceso (TRA) con el certificado (CMS/PKCS#7) usando openssl
function firmar(tra, { cert, key }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arca-'));
  const f = (n, c) => { const p = path.join(dir, n); fs.writeFileSync(p, c, { mode: 0o600 }); return p; };
  const ptra = f('tra.xml', tra), pcrt = f('c.crt', cert), pkey = f('c.key', key);
  return new Promise((ok, mal) => execFile('openssl', ['cms', '-sign', '-in', ptra, '-signer', pcrt, '-inkey', pkey, '-nodetach', '-outform', 'DER', '-binary'],
    { encoding: 'buffer', maxBuffer: 1 << 20 }, (err, out, errOut) => {
      fs.rmSync(dir, { recursive: true, force: true });
      if (err) return mal(new ArcaError(`No se pudo firmar con el certificado de ARCA: ${String(errOut || err.message).split('\n')[0]}`));
      ok(out.toString('base64'));
    }));
}

let pool = null; // se inyecta desde pos.js (para guardar el ticket de acceso)
const usarPool = (p) => { pool = p; };
const enCurso = new Map();
async function ticket(cuit, prod) {
  const k = `arca_ta_${cuit}_${prod ? 'p' : 'h'}`;
  if (pool) {
    const { rows } = await pool.query('SELECT valor FROM app_config WHERE clave = $1', [k]);
    if (rows[0]) { try { const t = JSON.parse(rows[0].valor); if (new Date(t.exp).getTime() - Date.now() > 10 * 60e3) return t; } catch (_) { /* se pide de nuevo */ } }
  }
  if (enCurso.has(k)) return enCurso.get(k);
  const p = (async () => {
    const cred = credenciales(cuit);
    if (!cred) throw new ArcaError(`Falta el certificado de ARCA para el CUIT ${cuit}: cargá ARCA_CERT y ARCA_KEY en Render → Environment.`);
    const ahora = Date.now();
    const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
    const tra = `<?xml version="1.0" encoding="UTF-8"?><loginTicketRequest version="1.0"><header><uniqueId>${Math.floor(ahora / 1000)}</uniqueId><generationTime>${iso(ahora - 10 * 60e3)}</generationTime><expirationTime>${iso(ahora + 10 * 60e3)}</expirationTime></header><service>wsfe</service></loginTicketRequest>`;
    const cms = await firmar(tra, cred);
    const url = process.env.ARCA_WSAA_URL || URLS.wsaa[prod ? 'p' : 'h'];
    let resp;
    try {
      resp = await soap(url, '', `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:wsaa="http://wsaa.view.sua.dvadac.desein.afip.gov"><soapenv:Header/><soapenv:Body><wsaa:loginCms><wsaa:in0>${cms}</wsaa:in0></wsaa:loginCms></soapenv:Body></soapenv:Envelope>`);
    } catch (e) {
      if (/TA valido/i.test(e.message)) throw new ArcaError('ARCA dice que ya hay un acceso vigente para este certificado (se pidió desde otro sistema o se perdió). Probá de nuevo en unos minutos.');
      throw e;
    }
    const ret = desEsc(tag(resp, 'loginCmsReturn') || '');
    const t = { token: tag(ret, 'token'), sign: tag(ret, 'sign'), exp: tag(ret, 'expirationTime') };
    if (!t.token || !t.sign) throw new ArcaError('ARCA no devolvió el ticket de acceso');
    if (pool) await pool.query('INSERT INTO app_config (clave, valor) VALUES ($1,$2) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor', [k, JSON.stringify(t)]);
    return t;
  })();
  enCurso.set(k, p);
  try { return await p; } finally { enCurso.delete(k); }
}

async function wsfe(cfg, metodo, interior) {
  const prod = si(cfg.arca_produccion), cuit = cfg.arca_cuit;
  const t = await ticket(cuit, prod);
  const url = process.env.ARCA_WSFE_URL || URLS.wsfe[prod ? 'p' : 'h'];
  const xml = await soap(url, `http://ar.gov.afip.dif.FEV1/${metodo}`, `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ar="http://ar.gov.afip.dif.FEV1/"><soapenv:Header/><soapenv:Body><ar:${metodo}><ar:Auth><ar:Token>${t.token}</ar:Token><ar:Sign>${t.sign}</ar:Sign><ar:Cuit>${cuit}</ar:Cuit></ar:Auth>${interior}</ar:${metodo}></soapenv:Body></soapenv:Envelope>`);
  return xml;
}
const erroresDe = (xml) => tags(tag(xml, 'Errors') || '', 'Err').map((e) => `${tag(e, 'Code')}: ${desEsc(tag(e, 'Msg') || '')}`);
const obsDe = (xml) => tags(tag(xml, 'Observaciones') || '', 'Obs').map((e) => `${tag(e, 'Code')}: ${desEsc(tag(e, 'Msg') || '')}`);

async function ultimoAutorizado(cfg, tipo) {
  const xml = await wsfe(cfg, 'FECompUltimoAutorizado', `<ar:PtoVta>${Number(cfg.arca_pv)}</ar:PtoVta><ar:CbteTipo>${tipo}</ar:CbteTipo>`);
  const err = erroresDe(xml); if (err.length) throw new ArcaError(err.join(' · '));
  return Number(tag(xml, 'CbteNro') || 0);
}

/** Tipo de comprobante según la condición del emisor y del receptor */
function tipoPara(condEmisor, condReceptor, nota = false) {
  const base = condEmisor === 'RI' ? (['RI', 'MONO'].includes(condReceptor) ? 1 : 6) : 11;
  return nota ? NC_DE[base] : base;
}
/** Neto e IVA por alícuota a partir de líneas con precio final (IVA incluido) */
function importes(tipo, lineas) {
  const total = r2(lineas.reduce((a, l) => a + Number(l.total), 0));
  if (LETRA[tipo] === 'C') return { total, neto: total, iva: 0, detalle: [] };
  const grupos = new Map();
  for (const l of lineas) { const a = Number(l.iva ?? 21); grupos.set(a, (grupos.get(a) || 0) + Number(l.total)); }
  const detalle = [];
  for (const [a, t] of grupos) {
    if (!(a in ALIC)) throw new ArcaError(`Alícuota de IVA ${a}% no admitida`);
    const tt = r2(t), base = r2(tt / (1 + a / 100));
    detalle.push({ alic: a, id: ALIC[a], base, importe: r2(tt - base) });
  }
  const neto = r2(detalle.reduce((x, d) => x + d.base, 0)), iva = r2(detalle.reduce((x, d) => x + d.importe, 0));
  return { total: r2(neto + iva), neto, iva, detalle };
}

const colas = new Map(); // serializa la numeración por CUIT + punto de venta + tipo
async function serie(k, fn) { const prev = colas.get(k) || Promise.resolve(); const p = prev.catch(() => {}).then(fn); colas.set(k, p); try { return await p; } finally { if (colas.get(k) === p) colas.delete(k); } }

/**
 * Pide el CAE. op = { tipo, docTipo, docNro, condReceptor ('CF'|'RI'|'MONO'|'EXENTO'), lineas:[{total, iva}], asociado:{tipo,pv,numero,fecha} }
 * Devuelve { numero, cae, cae_vto, fecha, neto, iva, total, detalle, obs, produccion }
 */
async function autorizar(cfg, op) {
  if (!cfg.arca_cuit || !/^\d{11}$/.test(cfg.arca_cuit) || !cfg.arca_pv) throw new ArcaError('Faltan el CUIT o el punto de venta de ARCA en la configuración del POS de esta sucursal.');
  const imp = importes(op.tipo, op.lineas);
  if (!(imp.total > 0)) throw new ArcaError('El importe a facturar tiene que ser mayor a 0');
  const fecha = fechaAR(), ymd = fecha.replace(/-/g, '');
  const docTipo = Number(op.docTipo || 99), docNro = docTipo === 99 ? '0' : String(op.docNro || '').replace(/\D/g, '');
  if (LETRA[op.tipo] === 'A' && (docTipo !== 80 || docNro.length !== 11)) throw new ArcaError('La factura A necesita el CUIT del cliente');
  return serie(`${cfg.arca_cuit}-${cfg.arca_pv}-${op.tipo}`, async () => {
    for (let intento = 0; intento < 2; intento++) {
      const nro = (await ultimoAutorizado(cfg, op.tipo)) + 1;
      const iva = imp.detalle.length ? `<ar:Iva>${imp.detalle.map((d) => `<ar:AlicIva><ar:Id>${d.id}</ar:Id><ar:BaseImp>${d.base.toFixed(2)}</ar:BaseImp><ar:Importe>${d.importe.toFixed(2)}</ar:Importe></ar:AlicIva>`).join('')}</ar:Iva>` : '';
      const asoc = op.asociado ? `<ar:CbtesAsoc><ar:CbteAsoc><ar:Tipo>${op.asociado.tipo}</ar:Tipo><ar:PtoVta>${op.asociado.pv}</ar:PtoVta><ar:Nro>${op.asociado.numero}</ar:Nro><ar:Cuit>${cfg.arca_cuit}</ar:Cuit><ar:CbteFch>${String(op.asociado.fecha).replace(/-/g, '')}</ar:CbteFch></ar:CbteAsoc></ar:CbtesAsoc>` : '';
      const det = `<ar:FECAEDetRequest><ar:Concepto>1</ar:Concepto><ar:DocTipo>${docTipo}</ar:DocTipo><ar:DocNro>${docNro}</ar:DocNro><ar:CbteDesde>${nro}</ar:CbteDesde><ar:CbteHasta>${nro}</ar:CbteHasta><ar:CbteFch>${ymd}</ar:CbteFch>`
        + `<ar:ImpTotal>${imp.total.toFixed(2)}</ar:ImpTotal><ar:ImpTotConc>0.00</ar:ImpTotConc><ar:ImpNeto>${imp.neto.toFixed(2)}</ar:ImpNeto><ar:ImpOpEx>0.00</ar:ImpOpEx><ar:ImpTrib>0.00</ar:ImpTrib><ar:ImpIVA>${imp.iva.toFixed(2)}</ar:ImpIVA>`
        + `<ar:MonId>PES</ar:MonId><ar:MonCotiz>1</ar:MonCotiz><ar:CondicionIVAReceptorId>${COND_RECEPTOR[op.condReceptor] || 5}</ar:CondicionIVAReceptorId>${asoc}${iva}</ar:FECAEDetRequest>`;
      const xml = await wsfe(cfg, 'FECAESolicitar', `<ar:FeCAEReq><ar:FeCabReq><ar:CantReg>1</ar:CantReg><ar:PtoVta>${Number(cfg.arca_pv)}</ar:PtoVta><ar:CbteTipo>${op.tipo}</ar:CbteTipo></ar:FeCabReq><ar:FeDetReq>${det}</ar:FeDetReq></ar:FeCAEReq>`);
      const errs = erroresDe(xml), obs = obsDe(xml), resultado = tag(tag(xml, 'FECAEDetResponse') || xml, 'Resultado');
      if (resultado === 'A') {
        const vto = tag(xml, 'CAEFchVto') || '';
        return { numero: nro, cae: tag(xml, 'CAE'), cae_vto: vto ? `${vto.slice(0, 4)}-${vto.slice(4, 6)}-${vto.slice(6, 8)}` : null, fecha, ...imp, obs, produccion: si(cfg.arca_produccion) };
      }
      // 10016: el número no es el siguiente (otro sistema facturó en el medio) → se reintenta una vez
      if (intento === 0 && [...errs, ...obs].some((e) => /^10016:/.test(e))) continue;
      throw new ArcaError([...errs, ...obs].join(' · ') || 'ARCA rechazó el comprobante');
    }
    throw new ArcaError('ARCA rechazó la numeración del comprobante');
  });
}

/** Texto del QR fiscal (RG 4892) para imprimir en el ticket */
function urlQR(c) {
  const d = { ver: 1, fecha: c.fecha, cuit: Number(c.cuit_emisor), ptoVta: Number(c.pto_vta), tipoCmp: Number(c.tipo_cbte), nroCmp: Number(c.numero), importe: Number(c.total), moneda: 'PES', ctz: 1, tipoDocRec: Number(c.doc_tipo), nroDocRec: Number(c.doc_nro || 0), tipoCodAut: 'E', codAut: Number(c.cae) };
  return 'https://www.afip.gob.ar/fe/qr/?p=' + Buffer.from(JSON.stringify(d)).toString('base64');
}

module.exports = { autorizar, tipoPara, importes, urlQR, configurado, usarPool, ultimoAutorizado, ArcaError, TIPOS, LETRA, NC_DE, COND_RECEPTOR, fechaAR, _hash: (s) => crypto.createHash('sha1').update(s).digest('hex') };
