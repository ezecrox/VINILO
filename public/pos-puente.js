#!/usr/bin/env node
/*
 * VINILO · Puente de impresión del POS
 * ------------------------------------
 * Corre en una PC del local que esté en la misma red que las comanderas (impresoras térmicas en red, puerto 9100).
 * Cada 2 segundos le pregunta al sistema si hay comandas o tickets para imprimir y se los manda a cada impresora.
 *
 * Uso:   node pos-puente.js https://TU-APP.onrender.com CODIGO
 *   - El CODIGO se genera en la app: Configuración del POS → Impresoras → "Generar código" (uno por sucursal).
 *   - Necesita Node.js 18 o más nuevo (https://nodejs.org). No hace falta instalar nada más.
 *
 * Para que arranque solo al prender la PC (Windows):
 *   1. Creá un archivo "vinilo-puente.bat" en la misma carpeta con:
 *        @echo off
 *        cd /d %~dp0
 *        node pos-puente.js https://TU-APP.onrender.com CODIGO
 *   2. Apretá Win+R, escribí  shell:startup  y copiá ahí un acceso directo a ese .bat.
 *
 * También se pueden pasar por variables de entorno: VINILO_URL y VINILO_CODIGO.
 */
'use strict';
const net = require('net');
const VERSION = '1.0';
const URL_APP = (process.argv[2] || process.env.VINILO_URL || '').replace(/\/+$/, '');
const CODIGO = process.argv[3] || process.env.VINILO_CODIGO || '';
if (!/^https?:\/\//.test(URL_APP) || CODIGO.length < 20) {
  console.log('Uso: node pos-puente.js https://TU-APP.onrender.com CODIGO\n(el código se genera en Configuración del POS → Impresoras)');
  process.exit(1);
}
const hora = () => new Date().toLocaleTimeString('es-AR');
const log = (...a) => console.log(`[${hora()}]`, ...a);

function imprimir(ip, puerto, datos) {
  return new Promise((ok, mal) => {
    const s = net.createConnection({ host: ip, port: puerto, timeout: 8000 }, () => s.end(datos));
    s.on('close', (huboError) => { if (!huboError) ok(); });
    s.on('timeout', () => { s.destroy(); mal(new Error(`la impresora ${ip}:${puerto} no responde`)); });
    s.on('error', (e) => mal(new Error(`${ip}:${puerto} ${e.code || e.message}`)));
  });
}
async function informar(id, ok, error, intentos) {
  try {
    await fetch(`${URL_APP}/api/pos/impresion/${id}/resultado?token=${encodeURIComponent(CODIGO)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok, error, intentos }), signal: AbortSignal.timeout(15000),
    });
  } catch (_) { /* se reintenta en la próxima vuelta */ }
}
let fallas = 0;
async function vuelta() {
  try {
    const r = await fetch(`${URL_APP}/api/pos/impresion/pendientes?token=${encodeURIComponent(CODIGO)}&v=${VERSION}`, { signal: AbortSignal.timeout(15000) });
    if (r.status === 401) { log('❌ El código no es válido: generá uno nuevo en la app y volvé a ejecutar el puente.'); process.exit(2); }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const trabajos = await r.json();
    if (fallas) log('✅ Conexión recuperada');
    fallas = 0;
    for (const t of trabajos) {
      try { await imprimir(t.ip, t.puerto, Buffer.from(t.datos, 'base64')); log(`🖨️  ${t.nombre}: ${t.titulo}`); await informar(t.id, true); }
      catch (e) { log(`⚠️  ${t.nombre}: ${e.message} (se reintenta)`); await informar(t.id, false, e.message, t.intentos); }
    }
  } catch (e) {
    fallas++;
    if (fallas === 1 || fallas % 30 === 0) log(`⚠️  Sin conexión con ${URL_APP}: ${e.message}`);
  }
  setTimeout(vuelta, fallas ? 5000 : 2000);
}
log(`Puente de impresión VINILO v${VERSION} · ${URL_APP}`);
log('Dejá esta ventana abierta. Cada comanda que se imprima aparece acá.');
vuelta();
