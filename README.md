# Tablero Campo · Zaaz

Tablero gerencial web de la fuerza de venta de campo (ventas y producción).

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

Se filtra por mes, jefatura, equipo, supervisor y vendedor.

## Data actual

Reporte campo de diciembre 2026, con ventas e instalaciones al 14/12/2026 (25.423 registros,
272 vendedores y 13 equipos con meta).

## Cómo funciona

- Todo está en `index.html` (HTML, CSS y JavaScript, sin dependencias externas).
- Al abrir la página, la data se toma en este orden:
  1. `data.json` publicado junto a la web, si existe;
  2. si no, la data de ejemplo incluida en `index.html`;
  3. si en el navegador se cargó un Excel más reciente, ese tiene prioridad.
- En la pestaña **Cargar data** se arrastra el Excel «Reporte campo» (.xlsx). Se leen las hojas
  **data**, **Fuerza Venta**, **Panel Metas** y **Control Comisiones**, y todo se procesa en el
  navegador (el archivo no se envía a ningún servidor).
- Para publicar la data a todo el equipo: botón **Descargar data.json** y subir ese archivo a este
  repositorio. La web revisa cada 2 minutos si hay un `data.json` nuevo.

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
