#!/usr/bin/env python3
"""Prepara la data del tablero «Planos y Ventas» a partir del Excel DASHBOARD_ZONAS_DATA.

Uso:
    python3 herramientas/preparar_planos.py RUTA_DEL_EXCEL.xlsx [--mymaps ENLACE_DE_GOOGLE_MY_MAPS]

Con --mymaps (el enlace del mapa de planos en Google My Maps), cada plano del tablero tiene un
botón 📍 que abre ese mapa centrado en el plano. El enlace queda dentro de la data cifrada.

Lee dos hojas del Excel:
  - la hoja de planos (DASHBOARD_ZONAS_DATA_…): un plano por fila, con casas pasadas, bornes,
    ocupados, libres, % de penetración e instalaciones por mes (columnas AAAA-MM);
  - la hoja «data»: una fila por venta.

Aplica las mismas reglas que las hojas de cálculo del Excel:
  - Canal = «Canal Atencion» normalizado (VERTICAL pasa a VERTICALES, vacío a (SIN CANAL)).
  - Supervisor = columna «Supervisores».  Región = «Filial».
  - Red = PANGEA si «Plano.DESCRIPCIÓN» dice Pangea; todo lo demás FIBERLUX.
  - Mes de instalación = mes de «Fecha_Activacion».

Escribe la data (sin nombres, DNI, teléfonos ni direcciones de clientes; coordenadas redondeadas a
~100 m) dentro de planos/index.html, en <script id="seed">, SIN cifrar. Después hay que cifrarla:

    node herramientas/cifrar.mjs --archivo planos/index.html --id ID --clave CLAVE --id-actual ID --clave-actual CLAVE

La pestaña «Cargar data» del tablero hace esta misma transformación en el navegador (planos/cargar_excel.js).
Si cambias una regla aquí, cámbiala también allá y ejecuta herramientas/probar_planos.py.

Requiere pandas y openpyxl (pip install pandas openpyxl).
"""
import json
import re
import sys
from datetime import date, datetime, time
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
HTML = RAIZ / 'planos' / 'index.html'
BASE = date(2026, 1, 1)  # día 0 de los índices de fecha
MES = {'ene': 1, 'jan': 1, 'feb': 2, 'mar': 3, 'abr': 4, 'apr': 4, 'may': 5, 'jun': 6, 'jul': 7, 'ago': 8, 'aug': 8,
       'sep': 9, 'set': 9, 'oct': 10, 'nov': 11, 'dic': 12, 'dec': 12}


def txt(v, vacio=''):
    if v is None or (isinstance(v, float) and pd.isna(v)) or v is pd.NaT:
        return vacio
    s = str(v).strip()
    return s if s and s != '-' else vacio


def num(v):
    try:
        f = float(str(v).replace('%', '').replace(',', '.')) if isinstance(v, str) else float(v)
        return None if pd.isna(f) else f
    except (TypeError, ValueError):
        return None


def pct(v):
    if isinstance(v, str):
        n = num(v)
        return None if n is None else (n / 100 if v.strip().endswith('%') else n)
    return num(v)


def dia(v):
    if v is None or v is pd.NaT or (isinstance(v, float) and pd.isna(v)):
        return -1
    if isinstance(v, (pd.Timestamp, datetime)):
        v = v.date()
    if isinstance(v, date):
        return (v - BASE).days
    if not isinstance(v, str):  # número de serie de Excel en una celda sin formato de fecha
        n = num(v)
        return int(n) - (BASE - date(1899, 12, 30)).days if n is not None and 20000 <= n < 80000 else -1
    s = v.strip().lower()
    if m := re.match(r'(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)', s, re.A):  # AAAA-MM-DD
        a, me, d = map(int, m.groups())
    elif m := re.match(r'(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)', s, re.A):  # DD/MM/AAAA
        d, me, a = map(int, m.groups())
        if me > 12:
            d, me = me, d
    elif m := re.match(r'(\d{1,2})[-/. ]+(?:de )?([a-z]{3})[a-z]*[-/. ]+(?:de )?(\d{4}|\d{2})(?!\d)', s, re.A):  # 5-mar-26
        d, me, a = int(m[1]), MES.get(m[2], 0), int(m[3])
    else:
        return -1
    a += 2000 if a < 100 else 0
    try:
        return (date(a, me, d) - BASE).days if a >= 1000 else -1
    except ValueError:
        return -1


class Dic:
    """Codifica textos repetidos como índices (la data queda mucho más liviana)."""

    def __init__(self):
        self.lista, self.idx = [], {}

    def __call__(self, s):
        if s not in self.idx:
            self.idx[s] = len(self.lista)
            self.lista.append(s)
        return self.idx[s]


def coord(lat, lon):
    la, lo = num(lat), num(lon)
    if la is None or lo is None or not (-19.5 < la < -2.5 and -82 < lo < -68):
        return None
    return round(la * 1000), round(lo * 1000)


def transformar(ruta, mymaps=''):
    """Lee el Excel y devuelve la data del tablero (sin escribir ningún archivo)."""
    hojas = pd.ExcelFile(ruta).sheet_names
    h_planos = next((h for h in hojas if h.upper().startswith('DASHBOARD_ZONAS')), None)
    if not h_planos or 'data' not in hojas:
        sys.exit('El Excel debe tener la hoja DASHBOARD_ZONAS_DATA_… y la hoja «data».')
    print('Leyendo hojas', h_planos, 'y data…')
    z = pd.read_excel(ruta, sheet_name=h_planos)
    d = pd.read_excel(ruta, sheet_name='data')
    d = d[d['Filial'].notna() & d['Fecha_Venta'].notna() & (d['Filial'].astype(str).str.upper() != 'TOTAL')]

    # ---------------- ventas ----------------
    D = {k: Dic() for k in ['can', 'sup', 'pl', 'reg', 'prov', 'dist', 'est', 'ori', 'tar', 'viv', 'vend', 'eq', 'cal', 'jef']}
    cols = {k: [] for k in ['fv', 'fa', 'can', 'sup', 'pl', 'reg', 'prov', 'dist', 'ok', 'red', 'est', 'ori', 'tar',
                            'pre', 'viv', 'hr', 'vend', 'eq', 'cal', 'jef', 'lat', 'lon']}
    nombres = list(d.columns)
    pos = {c: i for i, c in enumerate(nombres)}

    def col(fila, nombre):
        return fila[pos[nombre]] if nombre in pos else None

    for fila in d.itertuples(index=False, name=None):
        canal = txt(col(fila, 'Canal Atencion')).upper()
        canal = {'VERTICAL': 'VERTICALES', '': '(SIN CANAL)'}.get(canal, canal)
        desc = txt(col(fila, 'Plano.DESCRIPCIÓN'))
        hora = col(fila, 'Hora_Venta')
        c = coord(col(fila, 'Latitud MAPS'), col(fila, 'Longitud MAPS'))
        cols['fv'].append(dia(col(fila, 'Fecha_Venta')))
        cols['fa'].append(dia(col(fila, 'Fecha_Activacion')))
        cols['can'].append(D['can'](canal))
        cols['sup'].append(D['sup'](txt(col(fila, 'Supervisores'), '(sin supervisor)').upper()))
        cols['pl'].append(D['pl'](txt(col(fila, 'Plano'), '(sin plano)')))
        cols['reg'].append(D['reg'](txt(col(fila, 'Filial'), '(sin dato)').upper()))
        cols['prov'].append(D['prov'](txt(col(fila, 'Provincia'), '(sin dato)').upper()))
        cols['dist'].append(D['dist'](txt(col(fila, 'Distrito'), '(sin dato)').upper()))
        cols['ok'].append(1 if num(col(fila, 'Considerar_Venta')) == 1 else 0)
        cols['red'].append(1 if 'PANGEA' in desc.upper() else 0)
        cols['est'].append(D['est'](txt(col(fila, 'Estado Servicio'), '(sin dato)').upper()))
        cols['ori'].append(D['ori'](txt(col(fila, 'Origen Venta'), '(sin dato)').upper()))
        cols['tar'].append(D['tar'](txt(col(fila, 'Tarifa Servicio'), '(sin dato)')))
        p = num(col(fila, 'Plan_Precio Lista'))
        cols['pre'].append(int(p) if p is not None else 0)
        cols['viv'].append(D['viv'](txt(col(fila, 'Tipo Vivienda'), '(sin dato)').upper()))
        cols['hr'].append(hora.hour if hasattr(hora, 'hour') else -1)
        cols['vend'].append(D['vend'](txt(col(fila, 'Nombre_Vendedor'), '(sin vendedor)').upper()))
        cols['eq'].append(D['eq'](re.sub(r'\s+', ' ', txt(col(fila, 'Equipo Comercial'), '(sin equipo)')).upper()))
        cols['cal'].append(D['cal'](desc or '(sin dato)'))
        cols['jef'].append(D['jef'](txt(col(fila, 'Jefatura_Data'), '(sin jefatura)').upper()))
        cols['lat'].append(c[0] if c else 0)
        cols['lon'].append(c[1] if c else 0)

    # centroide de cada plano = mediana de las coordenadas de sus ventas
    pts = {}
    for i, pl in enumerate(cols['pl']):
        if cols['lat'][i]:
            pts.setdefault(pl, []).append((cols['lat'][i], cols['lon'][i]))

    def med(a):
        a = sorted(a)
        return a[len(a) // 2]

    centro = {D['pl'].lista[k]: (med([p[0] for p in v]), med([p[1] for p in v])) for k, v in pts.items()}

    # ---------------- planos ----------------
    meses = sorted(c for c in z.columns if re.fullmatch(r'\d{4}-\d{2}', str(c)))
    planos = []
    for _, r in z.iterrows():
        cod = txt(r.get('CÓDIGO', r.get('CODIGO')))
        if not cod:
            continue
        casas, ocu = num(r.get('CASAS PASADAS')) or 0, num(r.get('OCUPADOS')) or 0
        pen = pct(r.get('% PENETRACIÓN'))
        if pen is None and casas > 0:
            pen = ocu / casas
        if casas <= 0:
            pen = None  # sin casas pasadas no hay penetración válida
        fe = r.get('FECHA ENTREGA')
        ce = centro.get(cod)
        planos.append([
            cod, txt(r.get('GERENCIA'), '(sin dato)'), txt(r.get('REGION'), '(sin dato)').upper(),
            txt(r.get('PROVINCIA'), '(sin dato)').upper(), txt(r.get('DISTRITO'), '(sin dato)').upper(),
            txt(r.get('ZONA')), txt(r.get('TIPO PLANO'), '(sin dato)').upper(),
            '' if pd.isna(fe) or isinstance(fe, time) else fe.strftime('%Y-%m-%d') if hasattr(fe, 'strftime') else txt(fe),
            int(casas), int(num(r.get('BORNES')) or 0), int(ocu), int(num(r.get('LIBRES')) or 0),
            None if pen is None else round(pen, 5), int(num(r.get('FLX')) or 0), int(num(r.get('NAP')) or 0),
            [int(num(r.get(m)) or 0) for m in meses], ce[0] if ce else 0, ce[1] if ce else 0,
        ])

    # centro de cada distrito (mediana de las ventas), para ubicar planos sin coordenadas propias
    dpts = {}
    for i in range(len(cols['dist'])):
        if cols['lat'][i]:
            dpts.setdefault(D['dist'].lista[cols['dist'][i]], []).append((cols['lat'][i], cols['lon'][i]))
    dist_centro = {k: [med([p[0] for p in v]), med([p[1] for p in v])] for k, v in dpts.items()}
    mid = ''
    if mymaps:
        m = re.search(r'mid=([\w-]+)', mymaps)
        mid = m.group(1) if m else (mymaps if re.fullmatch(r'[\w-]{10,}', mymaps) else '')
        if not mid:
            sys.exit('No se reconoce el enlace de Google My Maps (debe tener mid=...).')

    corte = max(x for x in cols['fv'] + cols['fa'] if x >= 0)
    return {
        'version': 1,
        'generado': datetime.now().strftime('%Y-%m-%d %H:%M'),
        'base': BASE.isoformat(),
        'corte': date.fromordinal(BASE.toordinal() + corte).isoformat(),
        'meses': meses,
        'mymaps': mid,
        'dist_centro': dist_centro,
        'campos_planos': ['cod', 'ger', 'reg', 'prov', 'dist', 'zona', 'tipo', 'entrega', 'casas', 'bornes', 'ocu',
                          'libres', 'pen', 'flx', 'nap', 'm', 'lat', 'lon'],
        'planos': planos,
        'dic': {k: v.lista for k, v in D.items()},
        'ventas': cols,
    }


def main(ruta, mymaps=''):
    ds = transformar(ruta, mymaps)
    js = json.dumps(ds, ensure_ascii=False, separators=(',', ':'))
    html = HTML.read_text(encoding='utf8')
    nuevo, n = re.subn(r'(<script id="seed" type="application/json">)[\s\S]*?(</script>)',
                       lambda m: m.group(1) + js.replace('</', '<\\/') + m.group(2), html, count=1)
    if not n:
        sys.exit('No se encontró <script id="seed"> en planos/index.html')
    HTML.write_text(nuevo, encoding='utf8')
    print(f'Listo: {len(ds["planos"])} planos, {len(ds["ventas"]["fv"])} ventas, corte {ds["corte"]}, {len(js) / 1e6:.2f} MB sin cifrar.')
    print('Ahora cifra la data: node herramientas/cifrar.mjs --archivo planos/index.html --id ID --clave CLAVE --id-actual ID --clave-actual CLAVE')


if __name__ == '__main__':
    a = sys.argv[1:]
    mm = ''
    if '--mymaps' in a:
        k = a.index('--mymaps')
        if k + 1 >= len(a):
            sys.exit(__doc__)
        mm = a[k + 1]
        del a[k:k + 2]
    if len(a) != 1:
        sys.exit(__doc__)
    main(a[0], mm)
