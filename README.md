# Ruta de Carga

Planificador de rutas de hauling para Star Citizen. Indicas origen, paradas de recogida y destino,
y calcula el orden de paradas más corto. No depende de la nave ni del motor cuántico: la ruta más corta
es la que menos combustible gasta con cualquier configuración. Cubre Stanton, Pyro y Nyx, incluidos los
saltos entre sistemas.

## Descargas

Los programas listos para usar (Windows .exe, Android .apk y la web en un solo .html) están en
**[Releases](https://github.com/hsarri11/ruta-de-carga/releases/latest)**, no en el código.

## Para empezar a trabajar en el proyecto

Necesitas [Node.js](https://nodejs.org) 22 o superior. Luego, en la carpeta del proyecto:

```powershell
npm install          # descarga las dependencias (Electron y Capacitor, ~300 MB)
npm test             # pruebas del cálculo de rutas
npm run escritorio   # abre la app de escritorio
```

Para la web basta con abrir `index.html` desde un servidor local (`python -m http.server 8874`).
Para el APK hacen falta además JDK 21 y el SDK de Android (ver «Generar el APK»).

Mapa del proyecto:

| Archivo / carpeta | Qué es |
|---|---|
| `index.html` | La página: estructura y estilos |
| `app.js` | Interfaz: buscador, itinerario, checks, mapa |
| `solver.js` | Cálculo: distancias, saltos entre sistemas y orden óptimo (Held-Karp) |
| `data.js` | Ubicaciones y coordenadas del juego. Se genera con `npm run datos`; no se edita a mano |
| `electron/main.cjs` | Ventana de la app de escritorio (Windows) |
| `android/` | Proyecto Android (Capacitor) |
| `tools/` | Generar datos, empaquetar (`bundle.mjs`) e iconos |
| `test/` | Pruebas del cálculo |

Las carpetas `www/`, `dist/` y `dist-desktop/` se generan solas con `npm run build`, `npm run exe` o `npm run android`.

## Usarla

Todo se descarga desde [Releases](https://github.com/hsarri11/ruta-de-carga/releases/latest).
Al compilar en local, los mismos archivos salen en `dist/` (web y APK) y `dist-desktop/` (Windows).

- **Windows:** `Ruta-de-Carga-Portable-<versión>.exe` (sin instalar) o `Ruta-de-Carga-Instalador-<versión>.exe`.
- **Android:** `ruta-de-carga.apk` (ábrelo en el móvil; Android pedirá permitir instalar apps de ese origen). Funciona sin conexión.
- **Cualquier navegador (PC o móvil):** `ruta-de-carga.html`, sin instalar nada.
- **En local:** sirve la carpeta (`python -m http.server 8874`) y entra en http://localhost:8874.
- **Colgarla en internet gratis:** sube la carpeta a un repositorio de GitHub y activa GitHub Pages (sirve `index.html`).
  Alojada en https es instalable como app (PWA) desde Chrome o Edge, en PC y en móvil, y funciona sin conexión.

Se adapta a PC, tablet y móvil, incluidos los plegables: una columna en la pantalla exterior,
dos columnas al desplegar (desde 640 px) y, si el dispositivo informa de una bisagra vertical, cada columna en una mitad.

## Versión de escritorio (Windows)

Hecha con Electron: la misma página en una ventana propia, sin navegador.

- `dist-desktop/Ruta-de-Carga-Portable-<versión>.exe`: un solo archivo, se abre con doble clic sin instalar. Lo más cómodo para pasarlo.
- `dist-desktop/Ruta-de-Carga-Instalador-<versión>.exe`: instala para tu usuario (sin permisos de administrador)
  y crea accesos directos en el escritorio y el menú Inicio.

Windows avisará con «Windows protegió su PC» porque el .exe no está firmado: pulsa «Más información» y «Ejecutar de todas formas».

```powershell
npm run escritorio   # abrir la app de escritorio sin empaquetar (para probar)
npm run exe          # generar los dos .exe en dist-desktop/
```

El código de escritorio está en `electron/main.cjs` (ventana, enlaces externos al navegador, una sola instancia).
Ahí se añadirán las funciones propias del PC (ventana encima del juego, atajos globales, lectura de `Game.log`...).

## Generar el APK

Requisitos (ya instalados en este PC): JDK 21 en `%LOCALAPPDATA%\Android\jdk-21` y el SDK de Android en
`%LOCALAPPDATA%\Android\Sdk`.

```powershell
npm run android
$env:JAVA_HOME = "$env:LOCALAPPDATA\Android\jdk-21"; cd android; .\gradlew.bat assembleDebug --no-daemon; cd ..
Copy-Item android\app\build\outputs\apk\debug\app-debug.apk dist\ruta-de-carga.apk
```

`npm run android` regenera `www/index.html` y lo copia al proyecto Android (Capacitor). Los iconos salen de
`python tools/make-icons.py android/app/src/main/res`.

## Actualizar los datos tras un parche del juego

```powershell
node tools/build-data.mjs
node tools/bundle.mjs
```

`build-data.mjs` descarga de [scunpacked-data](https://github.com/StarCitizenWiki/scunpacked-data) las coordenadas
de las ubicaciones y genera `data.js`. `bundle.mjs` regenera la carpeta `dist/`.

## Pruebas

```powershell
node --test test/solver.test.mjs
```

## Cómo calcula

- Distancia: línea recta entre coordenadas del juego (en la misma superficie, el arco sobre el cuerpo).
- Orden: Held-Karp, exacto, hasta 15 paradas intermedias.
- No modela: planetas que bloquean el salto, vuelo atmosférico hasta puestos de superficie ni paradas para repostar.

Archivos: `index.html` (página), `app.js` (interfaz), `solver.js` (cálculo), `data.js` (datos generados).
