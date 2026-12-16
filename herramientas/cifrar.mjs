#!/usr/bin/env node
// Cifra (o vuelve a cifrar con otra clave) la data del tablero.
//
// Uso:
//   node herramientas/cifrar.mjs --id NUEVO_ID --clave NUEVA_CLAVE [--id-actual ID --clave-actual CLAVE] [--archivo planos/index.html]
//
// - Cifra la data incluida en index.html y, si existe, data.json.
// - Con --archivo cifra solo la data de esa página (por ejemplo planos/index.html, el tablero de planos)
//   y el data.json y poligonos.js de su misma carpeta, si existen.
// - Si la data ya está cifrada, hay que dar --id-actual y --clave-actual para descifrarla primero.
// - Cifrado AES-GCM 256 con clave derivada por PBKDF2-SHA256 (igual que en el navegador).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ITER = 310000, TAG = 'zaaz-aesgcm-v1';
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const { subtle } = globalThis.crypto;
const b64 = u => Buffer.from(u).toString('base64');
const unb64 = s => new Uint8Array(Buffer.from(s, 'base64'));
const material = (id, clave) => new TextEncoder().encode(String(id).trim().toLowerCase() + '\n' + clave);

async function derivar(id, clave, salt, iter) {
  const base = await subtle.importKey('raw', material(id, clave), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function cifrar(texto, key, salt) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(texto));
  return JSON.stringify({ enc: TAG, kdf: { salt: b64(salt), iter: ITER }, iv: b64(iv), ct: b64(new Uint8Array(ct)) });
}
async function descifrar(obj, id, clave) {
  if (!id || !clave) throw new Error('La data ya está cifrada: indique --id-actual y --clave-actual.');
  const key = await derivar(id, clave, unb64(obj.kdf.salt), obj.kdf.iter);
  try { return new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(obj.iv) }, key, unb64(obj.ct))); }
  catch { throw new Error('ID o clave actual incorrectos.'); }
}

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith('--') && a.push([x.slice(2), arr[i + 1]]), a), []));
if (!args.id || !args.clave) { console.error('Uso: node herramientas/cifrar.mjs --id NUEVO_ID --clave NUEVA_CLAVE [--id-actual ID --clave-actual CLAVE]'); process.exit(1); }
if (args.clave.length < 8) { console.error('La clave debe tener al menos 8 caracteres.'); process.exit(1); }

const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await derivar(args.id, args.clave, salt, ITER);
const abrir = async txt => { const o = JSON.parse(txt); return o.enc ? descifrar(o, args['id-actual'], args['clave-actual']) : txt; };

const rutaHtml = join(raiz, args.archivo || 'index.html');
const html = readFileSync(rutaHtml, 'utf8');
const re = /(<script id="seed" type="application\/json">)([\s\S]*?)(<\/script>)/;
const m = html.match(re);
if (!m) { console.error('No se encontró la data (<script id="seed">) en ' + (args.archivo || 'index.html')); process.exit(1); }
const seed = await abrir(m[2]);
writeFileSync(rutaHtml, html.replace(re, (_, a, __, c) => a + '\u0000' + c).replace('\u0000', await cifrar(seed, key, salt)));
console.log((args.archivo || 'index.html') + ': data cifrada.');

const rutaJson = join(dirname(rutaHtml), 'data.json');
if (existsSync(rutaJson)) {
  writeFileSync(rutaJson, await cifrar(await abrir(readFileSync(rutaJson, 'utf8')), key, salt));
  console.log('data.json: data cifrada.');
}
const rutaPol = join(dirname(rutaHtml), 'poligonos.js'), PRE = 'window.PLANOS_POLIGONOS=';
if (existsSync(rutaPol)) {
  const t = readFileSync(rutaPol, 'utf8').trim();
  if (!t.startsWith(PRE)) { console.error('poligonos.js no tiene el formato esperado.'); process.exit(1); }
  writeFileSync(rutaPol, PRE + await cifrar(await abrir(t.slice(PRE.length).replace(/;$/, '')), key, salt) + ';\n');
  console.log('poligonos.js: polígonos cifrados.');
}
console.log('Listo. Nuevo ID: ' + String(args.id).trim().toLowerCase());
