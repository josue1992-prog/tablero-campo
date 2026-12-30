# Tablero Campo · Zaaz

Tablero gerencial web de la fuerza de venta de campo (ventas y producción).

## Links: ver y editar

| Tablero | Para compartir (solo ver y filtrar) | Para actualizar la data |
| --- | --- | --- |
| Tablero Campo | `…/tablero-campo/` | `…/tablero-campo/?editar` |
| Planos y Ventas | `…/tablero-campo/planos/` | `…/tablero-campo/planos/?editar` |

Sin `?editar` no aparece la pestaña **Cargar data** y siempre se muestra la data publicada, no un Excel cargado en ese
navegador. Ambas vistas usan el mismo ID y contraseña.

`?editar` no es un permiso: quien agregue ese texto al link verá la pestaña, pero lo que cargue solo cambia su propio
navegador. La data de todos cambia únicamente al publicar `data.json`, y eso requiere una clave o una cuenta de GitHub con
permiso de escritura en este repositorio.

### Botón «Publicar para todos»

En **Cargar data**, sube la data cifrada a `data.json` (Tablero Campo) o `planos/data.json` (Planos y Ventas) en la rama
principal. El código está en `publicar.js`, compartido por los dos tableros.

- La primera vez pide una clave de GitHub (*fine-grained token*) limitada a este repositorio, con permiso **Contents: Read
  and write**. La misma clave sirve para los dos tableros.
- La clave se guarda sin cifrar en el `localStorage` de ese navegador y solo se envía a `api.github.com`. No usar en equipos
  compartidos ni escribirla en el repositorio. La leería cualquier otra página publicada en `josue1992-prog.github.io`.
- Vence a los 90 días si no se cambia al crearla. Al vencer, el tablero pide una nueva.
- **Borrar la clave de este navegador** no la anula: para eso hay que borrarla en GitHub.
- Antes de subir se comprueba que la data esté cifrada con la clave del tablero. El Excel nunca se sube.

## Paneles

1. Ventas
2. Instalaciones
3. Metas
4. Control semanal
5. Comisiones
6. Clientes cortados
7. Comparativo diario
8. Resumen gerencial
9. Equipos y supervisores (avance, ritmo, proyección y producción diaria por equipo)
10. Cobranza (avance estimado, clientes por gestionar y ranking por equipo, supervisor y vendedor)

Se filtra por mes, tipo de canal, jefatura, equipo, supervisor y vendedor.

**Tipo de canal** sale de la columna `Canal` de la hoja data. La lista muestra solo los canales con ventas que tienen
jefatura, porque el tablero mide la fuerza de venta de campo; los demás canales se ven en Planos y Ventas. Las metas y
cuotas no están separadas por canal en el Excel, así que se comparan completas. En Comisiones, el % del tramo se calcula
con todas las ventas del vendedor. «Mi día» no usa este filtro.

### Panel de Cobranza

El tablero no lee pagos, deuda ni vencimientos del Excel, así que el panel se basa en el **estado del servicio**
(`Estado Servicio` de la hoja data):

- **Avance estimado** = activos ÷ (activos + cortados). Los retirados y otros estados se muestran aparte.
  Un cliente activo puede tener un recibo pendiente, y un corte puede tener otro motivo.
- **Clientes por gestionar** = clientes cortados con fecha de instalación, con su N° de abonado.
- **Renta mensual** = precio del plan de los cortados (promoción o, si falta, precio de lista). No es la deuda.
- **Cartera**: toda la instalada hasta el mes de análisis, los últimos 6 o 3 meses, o solo el mes. El estado
  es siempre el actual, no el que tenía el cliente en ese mes.
- **Ranking**: se asigna puesto desde 10 clientes (activos + cortados). Colores referenciales: verde desde 85 %,
  ámbar desde 70 % y rojo por debajo.

Para medir la cobranza real, el tablero necesita leer por cliente: fecha de vencimiento, monto facturado,
fecha de pago y monto pagado. La fecha de corte permitiría además medir los días de atraso.

## Data actual

Reporte campo de diciembre 2026, con ventas e instalaciones al 14/12/2026 (25.423 registros,
272 vendedores y 13 equipos con meta).

## Cómo funciona

- Todo está en `index.html` (HTML, CSS y JavaScript, sin dependencias externas).
- Al abrir la página, la data se toma en este orden:
  1. `data.json` publicado junto a la web, si existe;
  2. si no, la data de ejemplo incluida en `index.html`;
  3. en la vista de edición, si en el navegador se cargó un Excel más reciente, ese tiene prioridad.
- En la pestaña **Cargar data** (solo en el link con `?editar`) se arrastra el Excel «Reporte campo» (.xlsx). Se leen las hojas
  **data**, **Fuerza Venta**, **Panel Metas** y **Control Comisiones**, y todo se procesa en el
  navegador (el archivo no se envía a ningún servidor).
- El Excel puede venir **reducido**. De la hoja **data** se necesitan estas columnas: `Fecha_Venta`, `Fecha_Activacion`,
  `Estado Servicio`, `Nombre_Vendedor`, `Canal`, `Plan_Precio Lista`, `Plan_Precio_Promocion`, `Jefatura` y `Supervisores`.
  Conviene conservar `Considerar_Venta`, `Plano.DESCRIPCIÓN` (red Pangea) y `Abonado` (cortados).
  Si faltan `Jefatura_Data`, `Equipo Comercial` o `Supervisor`, el equipo de cada venta se obtiene como en los paneles del
  Excel: el equipo actual del vendedor en **Fuerza Venta** (si está repetido, la fila «Activo»); si no figura, la asignación
  manual o el supervisor estándar de la hoja **Homologación**. Un supervisor que ya no está en Fuerza Venta queda en
  «SIN EQUIPO ACTUAL». Las ventas anteriores al primer registro con `Jefatura` no entran en los paneles.
- Para publicar la data a todo el equipo: botón **Publicar para todos** o, como alternativa, **Descargar data.json** y subir ese
  archivo a este repositorio. La web revisa cada 2 minutos si hay un `data.json` nuevo.

## Mi día (vista del comercial)

Pestaña personal para el vendedor, pensada para celular; se abre directo con `index.html#midia`. Al elegir un vendedor muestra:

- **Ventas e instalaciones del mes**: las mismas cifras de los paneles Ventas e Instalaciones.
- **Comisión estimada** e **instalaciones que faltan para subir de porcentaje**: el cálculo del panel Comisiones para
  el mes elegido. Ese panel abre por defecto en el mes anterior: para comparar, elige allí el mismo mes.
- **Meta**: el Excel solo trae meta de instalaciones por equipo, así que se muestra como meta del equipo, con el aporte
  del vendedor. A nivel individual se muestra la cuota de ventas Fiberlux según su categoría.
- **Ventas pendientes de instalar**: registros con estado de servicio `POR INSTALAR`, de cualquier mes (el mismo criterio
  de Planos y Ventas), con los días transcurridos hasta la última fecha con ventas en la data. No incluye datos del cliente.

## Ver localmente

Abrir `index.html` en el navegador, o servir la carpeta:

```bash
python3 -m http.server 8000
```

## Ingreso con ID y contraseña

La página pide un **ID** y una **contraseña** (uno solo, compartido por todos los usuarios).
La data incluida en `index.html` y el `data.json` publicado están **cifrados** (AES-GCM 256, con la
clave derivada del ID y la contraseña mediante PBKDF2-SHA256). Sin la contraseña no se pueden leer,
aunque alguien abra el código o el repositorio.

- El ID no distingue mayúsculas; la contraseña sí.
- La sesión dura mientras la pestaña esté abierta; el botón **Salir** la cierra.
- El `data.json` que se descarga desde **Cargar data** ya sale cifrado con la misma contraseña.

### Cambiar el ID o la contraseña

Requiere Node.js 18 o superior:

```bash
node herramientas/cifrar.mjs --id NUEVO_ID --clave NUEVA_CLAVE --id-actual ID_ACTUAL --clave-actual CLAVE_ACTUAL
```

Vuelve a cifrar `index.html` y `data.json` (si existe). Luego hay que subir ambos archivos al
repositorio. La contraseña nunca se guarda en el repositorio: si se pierde, no hay forma de recuperar
la data cifrada (habría que volver a cargar el Excel en una copia sin cifrar).

---

# Planos y Ventas (`planos/`)

Segundo tablero, en `planos/index.html` (en línea: `…/tablero-campo/planos/`). Replica y amplía los dos
paneles del Excel **DASHBOARD_ZONAS_DATA** («Planos Penetración» y «Ventas por Canal») y suma
inteligencia comercial para el día a día del supervisor.

## Pestañas

1. **Resumen**: KPIs del período vs. el anterior, proyección de cierre del mes, «Qué hacer hoy»
   (planos para barrer, planos que se enfriaron, supervisor a acompañar, ventas por instalar) y hallazgos.
2. **Mapa comercial**: mapa real (Leaflet) con fondo de calles (OpenStreetMap), claro o satélite (Esri),
   todos sin clave de API, y los límites distritales del Perú (INEI). Capas: distritos coloreados por
   ventas o penetración (clic en un distrito lo filtra), planos por penetración, oportunidad o ventas,
   ventas por canal y mapa de calor. Clic en un plano abre su ficha.
3. **Penetración de planos**: el panel del Excel (umbral, criterio, rangos de penetración, provincias,
   top 10, matriz penetración vs. instalaciones, detalle descargable en CSV).
4. **Ventas por canal**: el panel del Excel (canal, red, planos bajo/sobre umbral, distritos, top planos
   y supervisores, origen, planes, detalle y supervisor × mes).
5. **Supervisores**: ranking con % instaladas, % caídas, ticket, vendedores, proyección del mes y ficha.
6. **Día a día**: ventas diarias, calendario, día × hora, proyección por supervisor y tiempos de instalación.
7. **Oportunidades**: puntaje 0–100 por plano, categorías (Atacar ya, Reactivar, Acelerar, Cuidar calidad,
   Mantener, Saturado), potencial a una meta de penetración y plan de trabajo para copiar a WhatsApp.
8. **Cargar data** (solo en el link con `?editar`): actualiza el tablero arrastrando el Excel y descarga la data cifrada para publicarla.

Filtros globales: período (desde/hasta), región, provincia, distrito, supervisor, tipo de canal, red, fecha base
(venta o instalación), plano/zona y «solo ventas a considerar».

## Actualizar la data

### Desde el navegador (recomendado)

1. Entra al link con `?editar`, con el ID y la contraseña, y abre la pestaña **Cargar data**.
2. Arrastra el Excel **DASHBOARD_ZONAS_DATA** (.xlsx). Se procesa en el navegador y no se envía a ningún
   servidor. Queda guardado, cifrado, solo en ese navegador.
3. Pulsa **Publicar para todos**. Como alternativa, pulsa **Descargar data.json cifrado** y sube ese
   archivo a la carpeta **`planos/`** de este repositorio, con el nombre `data.json`. No lo subas a la carpeta principal: ese `data.json` es el del Tablero Campo.

El tablero muestra la data más reciente entre la incluida en `planos/index.html`, el `planos/data.json`
publicado y, en la vista de edición, el Excel cargado en ese navegador. La web abierta revisa cada 2 minutos si hay un `data.json` nuevo.
El enlace a Google My Maps y los polígonos se conservan; el enlace se puede cambiar en la misma pestaña.

### Con los scripts

Requiere Python 3.8+ con pandas y openpyxl, y Node.js 18+:

```bash
python3 herramientas/preparar_planos.py RUTA/DASHBOARD_ZONAS_DATA.xlsx --mymaps "ENLACE_DEL_MAPA_DE_PLANOS_EN_GOOGLE_MY_MAPS"
node herramientas/cifrar.mjs --archivo planos/index.html --id ID --clave CLAVE --id-actual ID --clave-actual CLAVE
```

El primer paso deja la data **sin cifrar** dentro de `planos/index.html`; el segundo la cifra. No subas el
archivo al repositorio entre los dos pasos. `--id-actual` y `--clave-actual` hacen falta porque los polígonos (y
`planos/data.json`, si existe) ya están cifrados.

`--mymaps` es el enlace del mapa de planos en Google My Maps (el que tiene `mid=...`). Con él, cada
plano del tablero (detalle de ventas, penetración, oportunidades y mapa) tiene un botón 📍 que abre
ese mapa centrado en el plano. El enlace queda dentro de la data cifrada; si se omite, los botones no aparecen.

### Polígonos de los planos (Google My Maps)

El Mapa comercial dibuja cada plano con su polígono, tomado del mapa de planos de Google My Maps, junto con
las zonas con restricción (vertical no habilitado, zona sin acceso, falta de postes…). Para actualizarlos,
exporta el mapa desde My Maps (menú ⋮ → *Exportar a KML/KMZ* → mapa completo, **desmarcando** «Mantener los
datos actualizados con un vínculo de red») y ejecuta:

```bash
python3 herramientas/preparar_poligonos.py RUTA/Planos_Zaaz.kmz
node herramientas/cifrar.mjs --archivo planos/index.html --id ID --clave CLAVE --id-actual ID --clave-actual CLAVE
```

El script genera `planos/poligonos.js` y `cifrar.mjs` lo cifra con la misma clave que la data del tablero.
Cada plano se une a la data por su código (campo `codigo` o el nombre antes de « - », por ejemplo `BAG301`
o `LI.BARRANCO.010`). Los planos que no están en la hoja de planos se muestran en gris, con sus ventas del
período. Tampoco subas `planos/poligonos.js` antes de cifrarlo.

### Reglas y pruebas

La data no incluye nombres, DNI, teléfonos ni direcciones de clientes; las coordenadas se redondean a ~100 m.
Las reglas están en dos archivos que deben cambiar juntos: `planos/cargar_excel.js` (navegador) y
`herramientas/preparar_planos.py` (script). Para comprobar que dan el mismo resultado con Excel ficticios:

```bash
python3 herramientas/probar_planos.py
```

También acepta la ruta de un Excel propio. No guarda su data; si hay diferencias, muestra hasta 15 para ubicarlas.

### Cambiar el ID o la contraseña de este tablero

Por ejemplo, para usar los mismos del Tablero Campo. Si existe `planos/data.json`, también se vuelve a cifrar:

```bash
node herramientas/cifrar.mjs --archivo planos/index.html --id NUEVO_ID --clave NUEVA_CLAVE --id-actual ID_ACTUAL --clave-actual CLAVE_ACTUAL
```

Los límites distritales (`planos/vendor/peru_distritos.js`) vienen de
[peru-geojson](https://github.com/juaneladio/peru-geojson) (INEI), bajo licencia Mozilla Public License 2.0.
