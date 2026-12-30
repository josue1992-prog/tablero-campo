#!/usr/bin/env python3
"""Comprueba que preparar_planos.py y la pestaña «Cargar data» (planos/cargar_excel.js) dan el mismo resultado.

Uso:
    python3 herramientas/probar_planos.py                  # con varios Excel ficticios, creados al momento
    python3 herramientas/probar_planos.py RUTA.xlsx        # con un Excel propio
    python3 herramientas/probar_planos.py --crear RUTA.xlsx  # solo guarda un Excel ficticio

Compara todos los campos menos la fecha y hora de proceso. No modifica planos/index.html ni guarda la data.
Requiere pandas, openpyxl y Node.js 18+.
"""
import contextlib
import io
import json
import random
import subprocess
import sys
import tempfile
from datetime import datetime, time, timedelta
from pathlib import Path

from openpyxl import Workbook

import preparar_planos as pp

MAPA = 'https://www.google.com/maps/d/viewer?mid=MAPA_ficticio-123&usp=sharing'
NODO = """
const fs = require('fs'), { construir } = require(process.argv[1]);
const b = fs.readFileSync(process.argv[2]);
construir(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { mymaps: process.argv[3] })
  .then(r => fs.writeFileSync(process.argv[4], JSON.stringify(r.ds)), e => { console.error(e.message); process.exit(1); });
"""


def crear_excel(ruta, semilla=1, ventas=3000, planos=120, raro=True):
    """Excel con la misma forma que DASHBOARD_ZONAS_DATA y datos inventados. Con raro=True mezcla celdas difíciles."""
    R = random.Random(semilla)
    wb = Workbook()
    z = wb.active
    z.title = 'DASHBOARD_ZONAS_DATA_FICTICIO'
    meses = [f'2026-{m:02d}' for m in range(1, 13)]
    z.append(['CÓDIGO', 'GERENCIA', 'REGION', 'PROVINCIA', 'DISTRITO', 'ZONA', 'TIPO PLANO', 'FECHA ENTREGA', 'CASAS PASADAS',
              'BORNES', 'OCUPADOS', 'LIBRES', '% PENETRACIÓN', 'FLX', 'NAP', *meses, 'NOTA'])
    lugares = [('LIMA', 'LIMA', 'ATE', -12.03, -76.92), ('LIMA', 'LIMA', 'Breña', -12.06, -77.05),
               ('AREQUIPA', 'AREQUIPA', 'CERRO COLORADO', -16.37, -71.56), ('ICA', 'ICA', 'ICA & ALREDEDORES', -14.07, -75.73)]
    codigos = []

    def quiza(v, *otros, p=.12):
        return R.choice(otros) if raro and R.random() < p else v

    for i in range(planos):
        reg, prov, dist, *_ = R.choice(lugares)
        cod = f'{dist[:3].upper()}{i:03d}' if i % 3 else f'LI.{dist.split()[0].upper()}.{i:03d}'
        codigos.append((cod, reg, prov, dist))
        casas = R.choice([0, 64, 128, 320, R.randint(50, 900)])
        ocu = R.randint(0, max(1, casas // 3))
        pen = ocu / casas if casas else 0
        z.append([quiza(cod, f' {cod} ', None, p=.05), 'GERENCIA ' + reg.title(), reg, prov, dist,
                  R.randint(1, 40) if semilla % 2 else quiza(f'Zona {i % 7}', 7, 7.5, None, '-'), quiza('HORIZONTAL', 'vertical', None),
                  quiza(datetime(2025, 1, 1) + timedelta(days=R.randint(0, 600)), None, '15/03/2026', '#N/A', time(0, 0)),
                  quiza(casas, str(casas), casas + .5, None), quiza(casas // 2 * 2, None, 'NA'), ocu, quiza(max(0, casas - ocu), '-', None),
                  quiza(pen, f'{pen * 100:.2f}%', f'{pen:.4f}'.replace('.', ','), None, '#DIV/0!'), R.randint(0, 9), quiza(R.randint(0, 9), None),
                  *[quiza(R.randint(0, 25), None, 'n/a', p=.05) for _ in meses], None])
    if raro:
        z.append([None] * 5)
        z.append(['ZZZ999', *[None] * 26])

    d = wb.create_sheet('data')
    d.append(['Abonado', 'Cliente', 'DNI', 'Telefono', 'Direccion', 'Filial', 'Provincia', 'Distrito', 'Fecha_Venta', 'Hora_Venta', 'Fecha_Activacion',
              'Canal Atencion', 'Supervisores', 'Plano', 'Plano.DESCRIPCIÓN', 'Latitud MAPS', 'Longitud MAPS', 'Considerar_Venta', 'Estado Servicio',
              'Origen Venta', 'Tarifa Servicio', 'Plan_Precio Lista', 'Tipo Vivienda', 'Nombre_Vendedor', 'Equipo Comercial', 'Jefatura_Data'])
    por_lugar = {x[2]: x for x in lugares}
    for i in range(ventas):
        cod, reg, prov, dist = R.choice(codigos)
        _, _, _, la, lo = por_lugar[dist]
        la, lo = la + R.uniform(-.03, .03), lo + R.uniform(-.03, .03)
        f = datetime(2026, 1, 1) + timedelta(days=R.randint(0, 345))
        fa = f + timedelta(days=R.randint(0, 12))
        serie = (f - datetime(1899, 12, 30)).days
        d.append([700000 + i, f'CLIENTE SECRETO {i}', 40000000 + i, 999000000 + i, f'CALLE SECRETA {i}',
                  quiza(reg, reg.lower(), 'Total', None, p=.03), prov, quiza(dist, dist.lower() + ' ', None),
                  quiza(f, f.strftime('%d/%m/%Y'), f.strftime('%Y-%m-%d %H:%M:%S'), f.strftime('%d-%m-%y'), f.strftime('%m/%d/%Y'), serie,
                        f'{f.day} mar 2026', None, 'sin fecha', p=.08),
                  quiza(time(R.randint(0, 23), R.randint(0, 59), R.randint(0, 59)), None, '10:30', f + timedelta(hours=15), timedelta(hours=30)),
                  quiza(fa, None, None, '#N/A', time(0, 0), fa.strftime('%d/%m/%Y'), p=.3),
                  quiza(R.choice(['CAMPO', 'CALL CENTER', 'Vertical', 'CCI', 'DEALER']), None, '-', ' campo '),
                  quiza(f'Supervisor Ñandú {R.randint(1, 9)}', None, '-'), quiza(cod, None, '-', 101, 'SIN<PLANO>&"X"', p=.05),
                  R.choice(['Zona liberada', 'Zona observada', 'Red Pangea', 'PANGEA', None, 'En subsanación']),
                  quiza(la, str(la).replace('.', ','), str(la), None, 0, -12.0625, -45.1), quiza(lo, str(lo), None, 'x', -77.0625, p=.06),
                  quiza(R.choice([1, 1, 1, 0]), '1', True, None, '1,0', 'no'), R.choice(['Activo', 'POR INSTALAR', 'ANULADO', 'Retirado', 'CORTADO', None]),
                  R.choice(['Venta  directa', 'REFERIDO', None]), R.choice(['100', '200', '0300']) if semilla % 2 else R.choice(['Plan 100 MB', 200, 59.9, 'N/A']),
                  quiza(R.choice([59, 79.9, 99]), '69,90', None, 'gratis'), R.choice(['Casa', 'EDIFICIO', None]),
                  f'Vendedor Ficticio {R.randint(1, 60)}', quiza('Equipo\u00a0 Norte  A', 'EQUIPO\tSUR', 'Equipo\nCentro', None, p=.4), R.choice(['Jefatura 1', 'ß jefatura', None])])
    wb.save(ruta)


def comparar(ruta):
    with contextlib.redirect_stdout(io.StringIO()):
        a = json.loads(json.dumps(pp.transformar(ruta, MAPA)))
    with tempfile.TemporaryDirectory() as t:
        sal = Path(t) / 'js.json'
        subprocess.run(['node', '-e', NODO, str(pp.RAIZ / 'planos' / 'cargar_excel.js'), str(Path(ruta).resolve()), MAPA, str(sal)], check=True)
        b = json.loads(sal.read_text(encoding='utf8'))
    a.pop('generado'), b.pop('generado')
    difs = []

    def ver(x, y, donde):
        if isinstance(x, dict) and isinstance(y, dict):
            for k in x.keys() | y.keys():
                ver(x.get(k, '(falta)'), y.get(k, '(falta)'), f'{donde}.{k}')
        elif isinstance(x, list) and isinstance(y, list):
            if len(x) != len(y):
                difs.append(f'{donde}: {len(x)} elementos en Python y {len(y)} en el navegador')
            for i, (p, q) in enumerate(zip(x, y)):
                ver(p, q, f'{donde}[{i}]')
        elif x != y:
            difs.append(f'{donde}: Python {x!r}, navegador {y!r}')

    ver(a, b, 'ds')
    privado = [p for p in ('SECRET', '"DNI"') if p in json.dumps(b).upper()] if 'ficticio' in str(ruta) else []
    print(f'{"IGUAL" if not difs else "DISTINTO"}: {Path(ruta).name}, {len(a["planos"])} planos, {len(a["ventas"]["fv"])} ventas, corte {a["corte"]}')
    for x in difs[:15]:
        print('  ', x)
    if privado:
        print('   La data incluye datos personales de clientes.')
    return not difs and not privado


if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == '--crear':
        crear_excel(a[1])
    elif len(a) == 1 and not a[0].startswith('-'):
        sys.exit(0 if comparar(a[0]) else 1)
    elif a:
        sys.exit(__doc__)
    else:
        with tempfile.TemporaryDirectory() as t:
            bien = True
            for s in range(6):
                r = str(Path(t) / f'ficticio_{s}.xlsx')
                crear_excel(r, s, raro=s > 0)
                bien = comparar(r) and bien
        sys.exit(0 if bien else 1)
