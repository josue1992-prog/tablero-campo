#!/usr/bin/env python3
"""Convierte el mapa de planos de Google My Maps (KMZ o KML) en los polígonos del tablero «Planos y Ventas».

Uso:
    python3 herramientas/preparar_poligonos.py RUTA/Planos_Zaaz.kmz

Cómo exportar desde Google My Maps: menú ⋮ del mapa → Exportar a KML/KMZ → Mapa completo, y
DESMARCAR «Mantener los datos actualizados con un vínculo de red» (si no, el archivo sale vacío).

Escribe planos/poligonos.js SIN cifrar. Después hay que cifrarlo (junto con la data del tablero):

    node herramientas/cifrar.mjs --archivo planos/index.html --id ID --clave CLAVE

Cada figura del KML se clasifica como:
  - plano: su código (campo «codigo» o el nombre antes de « - ») es como LI.BARRANCO.010,
    VERT.IM.2025.069 o BAG301;
  - restricción: cualquier otro nombre (VERTICAL NO HABILITADO, ZONA SIN ACCESO, FALTA DE POSTES…).
Los polígonos se simplifican (tolerancia ~2 m) y las coordenadas se guardan como enteros (1e-5 grados).
Solo usa la librería estándar de Python.
"""
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / 'planos' / 'poligonos.js'
NS = {'k': 'http://www.opengis.net/kml/2.2'}
TOL = 0.00002  # grados (~2 m)
ESC = 100000   # 1e-5 grados (~1 m)


def leer_kml(ruta):
    p = Path(ruta)
    if p.suffix.lower() == '.kmz':
        with zipfile.ZipFile(p) as z:
            nombre = next((n for n in z.namelist() if n.lower().endswith('.kml')), None)
            if not nombre:
                sys.exit('El KMZ no contiene ningún .kml')
            return ET.fromstring(z.read(nombre))
    return ET.parse(p).getroot()


def simplificar(pts, tol):
    """Douglas-Peucker iterativo."""
    if len(pts) < 5:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    pila = [(0, len(pts) - 1)]
    while pila:
        a, b = pila.pop()
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        lng = (dx * dx + dy * dy) ** .5
        imax, dmax = -1, 0.0
        for i in range(a + 1, b):
            px, py = pts[i]
            d = abs(dy * px - dx * py + bx * ay - by * ax) / lng if lng else ((px - ax) ** 2 + (py - ay) ** 2) ** .5
            if d > dmax:
                imax, dmax = i, d
        if dmax > tol:
            keep[imax] = True
            pila += [(a, imax), (imax, b)]
    return [p for p, k in zip(pts, keep) if k]


def codificar(pts):
    """[x0, y0, dx1, dy1, …] en enteros de 1e-5 grados."""
    out, px, py = [], 0, 0
    for k, (x, y) in enumerate(pts):
        ix, iy = round(x * ESC), round(y * ESC)
        out += [ix, iy] if k == 0 else [ix - px, iy - py]
        px, py = ix, iy
    return out


def es_codigo(k):
    return bool(re.fullmatch(r'[A-Z]{2,4}\d{2,5}', k) or (re.fullmatch(r'[A-ZÑÁÉÍÓÚÜ]+(\.[A-ZÑÁÉÍÓÚÜ0-9]+)+', k) and re.search(r'\d', k)))


def main(ruta):
    raiz = leer_kml(ruta)
    feats, n_pl, n_rs, n_sin = [], 0, 0, 0
    for pm in raiz.iter('{%s}Placemark' % NS['k']):
        nombre = (pm.findtext('k:name', default='', namespaces=NS) or '').strip()
        datos = {d.get('name'): (d.findtext('k:value', default='', namespaces=NS) or '').strip()
                 for d in pm.findall('.//k:Data', NS)}
        anillos = []
        for c in pm.findall('.//k:Polygon/k:outerBoundaryIs/k:LinearRing/k:coordinates', NS):
            pts = []
            for t in (c.text or '').split():
                try:
                    x, y = map(float, t.split(',')[:2])
                    pts.append((x, y))
                except ValueError:
                    pass
            pts = simplificar(pts, TOL)
            if len(pts) >= 3:
                anillos.append(codificar(pts))
        if not anillos:
            n_sin += 1
            continue
        clave = re.split(r'\s+-\s+', (datos.get('codigo') or nombre).strip())[0].strip().upper()
        tipo = 0 if es_codigo(clave) else 1
        if tipo:
            clave = re.sub(r'\s+', ' ', nombre.upper()) or 'RESTRICCIÓN'
            n_rs += 1
        else:
            n_pl += 1
        activo = datos.get('activo')
        cono = (datos.get('CONO') or '').replace('_', ' ').strip()
        feats.append([clave, nombre, cono, (datos.get('DISTRITO') or '').upper(),
                      1 if activo == '1' else (0 if activo == '0' else None), tipo, anillos])
    titulo = raiz.findtext('.//k:Document/k:name', default='', namespaces=NS)
    ds = {'fuente': titulo, 'generado': datetime.now().strftime('%Y-%m-%d %H:%M'), 'esc': ESC, 'f': feats}
    js = json.dumps(ds, ensure_ascii=False, separators=(',', ':'))
    SALIDA.write_text('window.PLANOS_POLIGONOS=' + js + ';\n', encoding='utf8')
    print(f'Listo: {n_pl} planos y {n_rs} zonas con restricción ({n_sin} figuras sin polígono omitidas), '
          f'{len(js) / 1e6:.2f} MB sin cifrar en {SALIDA.relative_to(RAIZ)}.')
    print('Ahora cifra: node herramientas/cifrar.mjs --archivo planos/index.html --id ID --clave CLAVE')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
