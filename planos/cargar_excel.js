/* Convierte el Excel DASHBOARD_ZONAS_DATA en la data del tablero «Planos y Ventas», sin enviar el archivo a
   ningún servidor. Es la misma transformación que herramientas/preparar_planos.py: si cambia una regla en un
   archivo hay que cambiarla en el otro (herramientas/probar_planos.py compara los dos con un Excel ficticio).
   No incluye nombres, DNI, teléfonos ni direcciones de clientes; las coordenadas se redondean a ~100 m. */
(function (raiz) {
  'use strict';

  // ---------- utilidades con el mismo comportamiento que Python ----------
  const ESP = '[\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
  const RE_BORDES = new RegExp('^' + ESP + '+|' + ESP + '+$', 'g'), RE_ESPACIOS = new RegExp(ESP + '+', 'g');
  const strip = s => s.replace(RE_BORDES, '');
  const p2 = n => String(n).padStart(2, '0');
  const DIA = 864e5;
  // celdas con formato de fecha: {f:'fecha'|'hora'|'dur', ms}. «fecha» en milisegundos UTC, «hora» desde medianoche
  const esF = v => v !== null && typeof v === 'object' && !!v.f;
  const isoDia = ms => { const d = new Date(ms); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); };
  const reloj = ms => { const s = Math.floor(ms / 1000), u = ms % 1000; return p2(Math.floor(s / 3600) % 24) + ':' + p2(Math.floor(s / 60) % 60) + ':' + p2(s % 60) + (u ? '.' + String(u).padStart(3, '0') + '000' : ''); };
  function texto(v) { // str(v)
    if (typeof v === 'string') return v;
    if (typeof v === 'boolean') return v ? 'True' : 'False';
    if (esF(v)) return v.f === 'fecha' ? isoDia(v.ms) + ' ' + reloj(((v.ms % DIA) + DIA) % DIA) : reloj(v.ms);
    return v.flotante && Number.isInteger(v.n) ? v.n + '.0' : String(v);
  }
  const mitadPar = x => { const f = Math.floor(x), d = x - f; return d > .5 || (d === .5 && f % 2 !== 0) ? f + 1 : f; }; // round(x)
  function redondear5(x) { // round(x, 5): un empate exacto solo es posible en múltiplos impares de 1/64
    const k = x * 64;
    return Number.isInteger(k) && k % 2 !== 0 ? mitadPar(x * 1e5) / 1e5 : Number(x.toFixed(5));
  }

  // ---------- lector de .xlsx (zip + XML), sin librerías ----------
  const td = new TextDecoder('utf-8');
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const unesc = s => s.replace(/\r\n?/g, '\n').replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e]);
  const attr = (tag, n) => { const m = new RegExp('\\s' + n + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')').exec(tag); return m ? unesc(m[1] ?? m[2]) : null; };

  function leerZip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf), malo = () => new Error('El archivo no es un .xlsx válido.');
    let fin = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0) throw malo();
    const n = dv.getUint16(fin + 10, true), arch = {};
    let p = dv.getUint32(fin + 16, true);
    for (let k = 0; k < n; k++) {
      if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) throw malo();
      const ln = dv.getUint16(p + 28, true);
      arch[td.decode(u8.subarray(p + 46, p + 46 + ln))] = { met: dv.getUint16(p + 10, true), tam: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true) };
      p += 46 + ln + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    return async nombre => {
      const f = arch[nombre]; if (!f) return null;
      const ini = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), raw = u8.subarray(ini, ini + f.tam);
      if (f.met === 0) return td.decode(raw);
      return td.decode(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    };
  }
  function textoRico(xml) { // une los <t> de un texto con formato
    if (xml.indexOf('<rPh') >= 0) xml = xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '');
    let s = '', m; const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    while ((m = re.exec(xml))) s += m[1];
    return unesc(s);
  }
  function textosComunes(xml) {
    const out = []; if (!xml) return out;
    const re = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g; let m;
    while ((m = re.exec(xml))) out.push(m[1] ? textoRico(m[1]).replace(/x005F_/g, '') : '');
    return out;
  }
  // formatos de fecha: mismas reglas que openpyxl
  const FMT = { 14: 'mm-dd-yy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm', 19: 'h:mm:ss', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yy h:mm', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0' };
  function tipoFormato(f) {
    if (!f) return '';
    f = f.split(';')[0];
    if (/\[hh?\]|\[mm?\]|\[ss?\]/i.test(f)) return 'dur';
    return /(?:^|[^_\\])[dmhys]/i.test(f.replace(/".*?"|\[(?!hh?\]|mm?\]|ss?\])[^\]]*\]/g, '')) ? 'fecha' : '';
  }
  function estilos(xml) {
    if (!xml) return [];
    const propios = {};
    for (const t of xml.match(/<numFmt\b[^>]*>/g) || []) propios[attr(t, 'numFmtId')] = attr(t, 'formatCode');
    const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);
    return ((xfs && xfs[1].match(/<xf\b[^>]*>/g)) || []).map(t => { const id = attr(t, 'numFmtId'); return tipoFormato(propios[id] ?? FMT[id]); });
  }
  function deSerie(v, tipo, base) { // número de serie de Excel → fecha, hora o duración
    if (tipo === 'dur') return { f: 'dur', ms: Math.round(v * DIA) };
    let d = Math.floor(v); const ms = mitadPar((v - d) * DIA);
    if (v >= 0 && v < 1 && ms < DIA) return { f: 'hora', ms };
    if (v > 0 && v < 60 && base === BASE_1900) d++;
    const t = base + d * DIA + ms;
    return t > Date.UTC(9999, 11, 31, 23, 59, 59, 999) ? null : { f: 'fecha', ms: t };
  }
  const BASE_1900 = Date.UTC(1899, 11, 30), BASE_1904 = Date.UTC(1904, 0, 1);
  // valores que pandas toma como celda vacía
  const NULOS = new Set(['', '#N/A', '#N/A N/A', '#NA', '-1.#IND', '-1.#QNAN', '-NaN', '-nan', '1.#IND', '1.#QNAN', '<NA>', 'N/A', 'NA', 'NULL', 'NaN', 'None', 'n/a', 'nan', 'null']);
  const colNum = c => { let n = 0; for (let i = 0; i < c.length; i++) n = n * 26 + c.charCodeAt(i) - 64; return n - 1; };

  async function abrirLibro(buf) {
    const leer = leerZip(buf), wb = await leer('xl/workbook.xml'), rels = await leer('xl/_rels/workbook.xml.rels');
    if (!wb || !rels) throw new Error('El archivo no es un .xlsx válido.');
    const destino = {}, hojas = {};
    for (const t of rels.match(/<Relationship\b[^>]*>/g) || []) destino[attr(t, 'Id')] = attr(t, 'Target');
    for (const t of wb.match(/<sheet\b[^>]*>/g) || []) { const d = destino[attr(t, 'r:id')]; if (d) hojas[attr(t, 'name')] = d[0] === '/' ? d.slice(1) : 'xl/' + d; }
    const ss = textosComunes(await leer('xl/sharedStrings.xml')), est = estilos(await leer('xl/styles.xml'));
    const pr = /<workbookPr\b[^>]*>/.exec(wb), base = pr && /^(1|true)$/.test(attr(pr[0], 'date1904') || '') ? BASE_1904 : BASE_1900;

    // Lee una hoja con encabezado en la primera fila; devuelve solo las columnas pedidas: {n, nombres, col: {nombre: [valores]}}
    async function hoja(nombre, quiere) {
      const xml = await leer(hojas[nombre]); if (!xml) throw new Error('No se pudo leer la hoja «' + nombre + '».');
      const nombres = [], pos = new Map(), col = {};
      const elegir = () => nombres.forEach((h, i) => { if (h !== undefined && !(h in col) && quiere(h)) { pos.set(i, h); col[h] = []; } });
      const re = /<c\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let m, ultima = 0;
      while ((m = re.exec(xml))) {
        const dentro = m[2]; if (!dentro) continue;
        const at = m[1], ref = /(?:^|\s)r="([A-Z]+)(\d+)"/.exec(at); if (!ref) continue;
        const f = +ref[2] - 1, tm = /(?:^|\s)t="(\w+)"/.exec(at), t = tm ? tm[1] : 'n';
        let v;
        if (t === 'inlineStr') v = textoRico(dentro);
        else {
          const x = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(dentro); if (!x || x[1] === '') continue;
          if (t === 's') v = ss[+x[1]];
          else if (t === 'str') v = unesc(x[1]);
          else if (t === 'b') v = x[1].trim() === '1';
          else if (t === 'e') v = null;
          else if (t === 'd') { const ms = Date.parse(x[1].length > 10 ? x[1].replace(/Z?$/, 'Z') : x[1]); v = isNaN(ms) ? null : { f: 'fecha', ms }; }
          else { v = +x[1]; const s = /(?:^|\s)s="(\d+)"/.exec(at), tf = s ? est[+s[1]] : ''; if (tf) v = deSerie(v, tf, base); }
        }
        if (v === '' || v === undefined) continue;
        if (f > ultima) ultima = f;
        const c = colNum(ref[1]);
        if (f === 0) { if (v !== null) nombres[c] = texto(v); continue; }
        if (!pos.size) elegir();
        const h = pos.get(c); if (h !== undefined) col[h][f - 1] = typeof v === 'string' && NULOS.has(v) ? null : v;
      }
      if (!pos.size) elegir();
      for (const h in col) { const a = col[h]; for (let i = 0; i < ultima; i++) if (a[i] === undefined) a[i] = null; col[h] = inferir(a); }
      return { n: ultima, nombres: nombres.filter(h => h !== undefined), col };
    }
    return { nombres: Object.keys(hojas), hoja };
  }

  // pandas convierte una columna completa a número (o a verdadero/falso) si todos sus valores lo permiten.
  // Importa para los textos: «007» pasa a «7», y con alguna celda vacía a «7.0».
  const RE_NUM = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
  function inferir(a) {
    let nulos = false, flot = false, num = false, txt = false;
    for (const v of a) {
      if (v === null) nulos = true;
      else if (typeof v === 'number') { num = true; if (!Number.isInteger(v)) flot = true; }
      else if (typeof v === 'boolean') continue;
      else if (typeof v === 'string') { txt = true; if (RE_NUM.test(strip(v))) { if (/[.e]/i.test(v)) flot = true; } else return soloBool(a); }
      else return a;
    }
    if (!num && !txt) return a;
    return a.map(v => v === null ? null : new Numero(typeof v === 'string' ? +strip(v) : +v, nulos || flot));
  }
  const VF = { True: true, TRUE: true, true: true, False: false, FALSE: false, false: false };
  const soloBool = a => a.every(v => v === null || typeof v === 'boolean' || (typeof v === 'string' && v in VF)) ? a.map(v => typeof v === 'string' ? VF[v] : v) : a;
  // número de una columna numérica; recuerda si la columna es decimal para escribirlo igual que Python («7» o «7.0»)
  function Numero(n, flotante) { this.n = n; this.flotante = flotante; }
  Numero.prototype.toString = function () { return String(this.n); };

  // ---------- reglas de preparar_planos.py ----------
  const BASE = Date.UTC(2026, 0, 1); // día 0 de los índices de fecha
  function txt(v, vacio = '') { if (v == null) return vacio; const s = strip(texto(v)); return s && s !== '-' ? s : vacio; }
  function num(v) {
    if (v == null) return null;
    if (v instanceof Numero) return v.n;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v !== 'string') return null;
    const s = strip(v.replace(/%/g, '').replace(/,/g, '.'));
    return RE_NUM.test(s) ? +s : null;
  }
  function pct(v) { const n = num(v); return n !== null && typeof v === 'string' && strip(v).endsWith('%') ? n / 100 : n; }
  const MES = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
  function dia(v) { // días desde BASE; -1 si no hay fecha
    if (v == null) return -1;
    if (v.f) return v.f === 'fecha' ? Math.floor((v.ms - BASE) / DIA) : -1;
    if (typeof v !== 'string') { const n = num(v); return n >= 20000 && n < 80000 ? Math.floor(n) - (BASE - BASE_1900) / DIA : -1; }
    const s = strip(v).toLowerCase(); let m, a, me, d;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(s))) [a, me, d] = [+m[1], +m[2], +m[3]];
    else if ((m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)/.exec(s))) { [d, me, a] = [+m[1], +m[2], +m[3]]; if (me > 12) [d, me] = [me, d]; }
    else if ((m = /^(\d{1,2})[-/. ]+(?:de )?([a-z]{3})[a-z]*[-/. ]+(?:de )?(\d{4}|\d{2})(?!\d)/.exec(s))) [d, me, a] = [+m[1], MES[m[2]] || 0, +m[3]];
    else return -1;
    if (a < 100) a += 2000;
    if (a < 1000) return -1;
    const t = new Date(Date.UTC(a, me - 1, d));
    return me >= 1 && me <= 12 && d >= 1 && t.getUTCDate() === d ? (t - BASE) / DIA : -1;
  }
  function coord(lat, lon) {
    const la = num(lat), lo = num(lon);
    return la === null || lo === null || !(la > -19.5 && la < -2.5 && lo > -82 && lo < -68) ? null : [mitadPar(la * 1000), mitadPar(lo * 1000)];
  }
  function Dic() { // codifica textos repetidos como índices
    const lista = [], idx = new Map();
    const f = s => { let i = idx.get(s); if (i === undefined) { i = lista.length; idx.set(s, i); lista.push(s); } return i; };
    f.lista = lista; return f;
  }
  const med = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const ent = v => Math.trunc(num(v) || 0) + 0;

  function idMyMaps(enlace) { // acepta el enlace (mid=…) o solo el identificador
    const s = strip(enlace || ''); if (!s) return '';
    const m = /mid=([\w-]+)/.exec(s), mid = m ? m[1] : /^[\w-]{10,}$/.test(s) ? s : '';
    if (!mid) throw new Error('No se reconoce el enlace de Google My Maps (debe tener mid=…).');
    return mid;
  }

  const COL_VENTAS = ['Filial', 'Fecha_Venta', 'Fecha_Activacion', 'Canal Atencion', 'Plano.DESCRIPCIÓN', 'Hora_Venta', 'Latitud MAPS', 'Longitud MAPS', 'Supervisores', 'Plano', 'Provincia', 'Distrito',
    'Considerar_Venta', 'Estado Servicio', 'Origen Venta', 'Tarifa Servicio', 'Plan_Precio Lista', 'Tipo Vivienda', 'Nombre_Vendedor', 'Equipo Comercial', 'Jefatura_Data'];
  const COL_PLANOS = ['GERENCIA', 'REGION', 'PROVINCIA', 'DISTRITO', 'ZONA', 'TIPO PLANO', 'FECHA ENTREGA', 'CASAS PASADAS', 'BORNES', 'OCUPADOS', 'LIBRES', '% PENETRACIÓN', 'FLX', 'NAP'];

  /* buf: ArrayBuffer del .xlsx. op.mymaps: enlace o id del mapa de planos. op.paso(texto): avance (puede ser async).
     Devuelve {ds, avisos}: ds es idéntico al que escribe preparar_planos.py. */
  async function construir(buf, op = {}) {
    const paso = op.paso || (() => { }), avisos = [], mid = idMyMaps(op.mymaps);
    await paso('Abriendo el archivo…');
    const libro = await abrirLibro(buf);
    const hPlanos = libro.nombres.find(h => h.toUpperCase().startsWith('DASHBOARD_ZONAS'));
    if (!hPlanos || !libro.nombres.includes('data')) throw new Error('El Excel debe tener la hoja DASHBOARD_ZONAS_DATA_… y la hoja «data».');
    await paso('Leyendo la hoja «' + hPlanos + '»…');
    const reMes = /^\d{4}-\d{2}$/;
    const Z = await libro.hoja(hPlanos, h => COL_PLANOS.includes(h) || h === 'CÓDIGO' || h === 'CODIGO' || reMes.test(h));
    const cCod = Z.col['CÓDIGO'] || Z.col['CODIGO'];
    if (!cCod) throw new Error('La hoja «' + hPlanos + '» no tiene la columna CÓDIGO.');
    await paso('Leyendo la hoja «data» (puede tardar unos segundos)…');
    const V = await libro.hoja('data', h => COL_VENTAS.includes(h));
    for (const h of ['Filial', 'Fecha_Venta']) if (!V.col[h]) throw new Error('La hoja «data» no tiene la columna ' + h + '.');
    const faltan = [...COL_VENTAS.filter(h => !V.col[h]), ...COL_PLANOS.filter(h => !Z.col[h])];
    if (faltan.length) avisos.push('El Excel no tiene estas columnas y quedarán sin dato: ' + faltan.join(', ') + '.');
    await paso('Procesando ' + V.n.toLocaleString('es-PE') + ' ventas y ' + Z.n.toLocaleString('es-PE') + ' planos…');

    // ---- ventas ----
    const D = {}; for (const k of ['can', 'sup', 'pl', 'reg', 'prov', 'dist', 'est', 'ori', 'tar', 'viv', 'vend', 'eq', 'cal', 'jef']) D[k] = Dic();
    const cols = {}; for (const k of ['fv', 'fa', 'can', 'sup', 'pl', 'reg', 'prov', 'dist', 'ok', 'red', 'est', 'ori', 'tar', 'pre', 'viv', 'hr', 'vend', 'eq', 'cal', 'jef', 'lat', 'lon']) cols[k] = [];
    let malas = 0;
    for (let i = 0; i < V.n; i++) {
      const c = h => V.col[h] ? V.col[h][i] : null, may = (h, vacio) => txt(c(h), vacio).toUpperCase();
      if (c('Filial') === null || c('Fecha_Venta') === null || texto(c('Filial')).toUpperCase() === 'TOTAL') continue;
      const canal = may('Canal Atencion'), desc = txt(c('Plano.DESCRIPCIÓN')), hora = c('Hora_Venta'), p = num(c('Plan_Precio Lista'));
      const xy = coord(c('Latitud MAPS'), c('Longitud MAPS')), fv = dia(c('Fecha_Venta'));
      if (fv === -1 && !c('Fecha_Venta').f) malas++;
      cols.fv.push(fv);
      cols.fa.push(dia(c('Fecha_Activacion')));
      cols.can.push(D.can(canal === 'VERTICAL' ? 'VERTICALES' : canal || '(SIN CANAL)'));
      cols.sup.push(D.sup(may('Supervisores', '(sin supervisor)')));
      cols.pl.push(D.pl(txt(c('Plano'), '(sin plano)')));
      cols.reg.push(D.reg(may('Filial', '(sin dato)')));
      cols.prov.push(D.prov(may('Provincia', '(sin dato)')));
      cols.dist.push(D.dist(may('Distrito', '(sin dato)')));
      cols.ok.push(num(c('Considerar_Venta')) === 1 ? 1 : 0);
      cols.red.push(desc.toUpperCase().includes('PANGEA') ? 1 : 0);
      cols.est.push(D.est(may('Estado Servicio', '(sin dato)')));
      cols.ori.push(D.ori(may('Origen Venta', '(sin dato)')));
      cols.tar.push(D.tar(txt(c('Tarifa Servicio'), '(sin dato)')));
      cols.pre.push(p === null ? 0 : Math.trunc(p) + 0);
      cols.viv.push(D.viv(may('Tipo Vivienda', '(sin dato)')));
      cols.hr.push(hora && (hora.f === 'hora' || hora.f === 'fecha') ? new Date(hora.ms).getUTCHours() : -1);
      cols.vend.push(D.vend(may('Nombre_Vendedor', '(sin vendedor)')));
      cols.eq.push(D.eq(txt(c('Equipo Comercial'), '(sin equipo)').replace(RE_ESPACIOS, ' ').toUpperCase()));
      cols.cal.push(D.cal(desc || '(sin dato)'));
      cols.jef.push(D.jef(may('Jefatura_Data', '(sin jefatura)')));
      cols.lat.push(xy ? xy[0] : 0);
      cols.lon.push(xy ? xy[1] : 0);
    }
    if (malas) avisos.push(malas.toLocaleString('es-PE') + ' ventas tienen una fecha de venta que no se pudo leer.');
    // centro = mediana de las coordenadas de las ventas (por plano y por distrito)
    const centros = k => {
      const pts = new Map();
      cols[k].forEach((x, i) => { if (cols.lat[i]) { let g = pts.get(x); if (!g) pts.set(x, g = [[], []]); g[0].push(cols.lat[i]); g[1].push(cols.lon[i]); } });
      return new Map([...pts].map(([x, g]) => [D[k].lista[x], [med(g[0]), med(g[1])]]));
    };
    const cPlano = centros('pl'), cDist = centros('dist');

    // ---- planos ----
    const meses = Object.keys(Z.col).filter(h => reMes.test(h)).sort(), planos = [];
    for (let i = 0; i < Z.n; i++) {
      const c = h => Z.col[h] ? Z.col[h][i] : null, may = h => txt(c(h), '(sin dato)').toUpperCase();
      const cod = txt(cCod[i]); if (!cod) continue;
      const casas = num(c('CASAS PASADAS')) || 0, ocu = num(c('OCUPADOS')) || 0, fe = c('FECHA ENTREGA'), ce = cPlano.get(cod);
      let pen = pct(c('% PENETRACIÓN'));
      if (pen === null && casas > 0) pen = ocu / casas;
      if (casas <= 0) pen = null; // sin casas pasadas no hay penetración válida
      planos.push([cod, txt(c('GERENCIA'), '(sin dato)'), may('REGION'), may('PROVINCIA'), may('DISTRITO'), txt(c('ZONA')), may('TIPO PLANO'),
        fe && fe.f === 'fecha' ? isoDia(fe.ms) : fe && fe.f === 'hora' ? '' : txt(fe),
        Math.trunc(casas) + 0, ent(c('BORNES')), Math.trunc(ocu) + 0, ent(c('LIBRES')), pen === null ? null : redondear5(pen) + 0, ent(c('FLX')), ent(c('NAP')),
        meses.map(m => ent(c(m))), ce ? ce[0] : 0, ce ? ce[1] : 0]);
    }
    let corte = -1;
    for (const k of ['fv', 'fa']) for (const x of cols[k]) if (x > corte) corte = x;
    if (corte < 0) throw new Error('No hay ventas con fecha de 2026 en adelante en la hoja «data».');
    const h = op.ahora || new Date(), dic = {}; for (const k in D) dic[k] = D[k].lista;
    return {
      avisos,
      ds: {
        version: 1, generado: h.getFullYear() + '-' + p2(h.getMonth() + 1) + '-' + p2(h.getDate()) + ' ' + p2(h.getHours()) + ':' + p2(h.getMinutes()),
        base: isoDia(BASE), corte: isoDia(BASE + corte * DIA), meses, mymaps: mid, dist_centro: Object.fromEntries(cDist),
        campos_planos: ['cod', 'ger', 'reg', 'prov', 'dist', 'zona', 'tipo', 'entrega', 'casas', 'bornes', 'ocu', 'libres', 'pen', 'flx', 'nap', 'm', 'lat', 'lon'],
        planos, dic, ventas: cols
      }
    };
  }

  const api = { construir, idMyMaps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.PLANOS_EXCEL = api;
})(typeof window !== 'undefined' ? window : globalThis);
