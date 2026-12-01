# Hauling SC

Planificador de rutas de hauling para Star Citizen (antes «Ruta de Carga»). Indicas origen, paradas de recogida
y destino, y calcula el orden de paradas más corto. No depende de la nave ni del motor cuántico: la ruta más corta
es la que menos combustible gasta con cualquier configuración. Cubre Stanton, Pyro y Nyx, incluidos los
saltos entre sistemas.

## Descargas

Los programas listos para usar están en el repo público de descargas:
**[hsarri11/hauling-sc → Releases](https://github.com/hsarri11/hauling-sc/releases/latest)**.
Este repo (privado) es solo el código.

| Archivo | Para qué |
|---|---|
| `Hauling-SC-Instalador-<versión>.exe` | Windows. Se instala para tu usuario y **se actualiza sola** al abrirla. |
| `Hauling-SC-Portable-<versión>.exe` | Windows sin instalar. Avisa cuando hay versión nueva. |
| `hauling-sc.apk` | Android. Avisa cuando hay versión nueva. |
| `hauling-sc.html` | Cualquier navegador, en PC o móvil. |

Windows avisará con «Windows protegió su PC» porque los .exe no están firmados: «Más información» → «Ejecutar de todas formas».

## Para empezar a trabajar en el proyecto

Necesitas [Node.js](https://nodejs.org) 22 o superior y acceso a este repo privado. Para descargar el código:

```powershell
git clone https://github.com/hsarri11/hauling-sc-private.git
```

Luego, en la carpeta del proyecto:

```powershell
npm install          # descarga las dependencias (Electron y Capacitor, ~300 MB)
npm test             # pruebas del cálculo de rutas
npm run escritorio   # abre la app de escritorio (la primera vez descarga Electron)
```

Para la web basta con abrir `index.html` desde un servidor local (`python -m http.server 8874`).
Para el APK hacen falta además JDK 21 y el SDK de Android (ver «Generar el APK»).

Mapa del proyecto:

| Archivo / carpeta | Qué es |
|---|---|
| `index.html` | La página: estructura y estilos |
| `app.js` | Interfaz: buscador, itinerario, checks, mapa, contratos y reparto, y aviso de actualizaciones |
| `solver.js` | Cálculo: distancias, saltos entre sistemas y orden óptimo (Held-Karp) |
| `data.js` | Ubicaciones y coordenadas del juego. Se genera con `npm run datos`; no se edita a mano |
| `electron/main.cjs` | App de escritorio: ventana y actualizaciones automáticas |
| `electron/preload.cjs` | Puente seguro entre la página y la app de escritorio |
| `android/` | Proyecto Android (Capacitor) |
| `tools/` | Generar datos, empaquetar (`bundle.mjs`), publicar (`publicar.mjs`) e iconos |
| `test/` | Pruebas del cálculo |
| `NOTAS-VERSION.md` | Novedades de la próxima versión (texto de la página de descarga) |

Las carpetas `www/`, `dist/` y `dist-desktop/` se generan solas con `npm run build`, `npm run exe` o `npm run android`.

## Publicar una versión nueva

1. Sube `version` en `package.json` (por ejemplo `1.3.0` → `1.3.1`). Las apps solo se actualizan a versiones mayores.
2. Escribe las novedades en `NOTAS-VERSION.md`.
3. Ejecuta:

```powershell
npm run publicar
```

Pasa las pruebas, compila la web, el APK y los dos .exe, y lo sube todo a
[hsarri11/hauling-sc](https://github.com/hsarri11/hauling-sc/releases). Necesita sesión iniciada en GitHub con `gh`.
La versión del APK se toma de `package.json` automáticamente.

Cómo se actualiza cada versión:

- **Windows instalado:** al abrirse busca versiones nuevas, descarga en segundo plano solo lo que cambia y se instala
  al cerrar (o al pulsar «Reiniciar y actualizar»). Usa `electron-updater` y el `latest.yml` que sube `npm run publicar`.
- **Portable y APK:** no pueden reemplazarse a sí mismos; muestran «Hay una versión nueva» con enlace de descarga.
- **Web:** siempre carga la última versión.

## Versión de escritorio (Windows)

Hecha con Electron: la misma página en una ventana propia, sin navegador.

```powershell
npm run escritorio   # abrir la app de escritorio sin empaquetar (para probar)
npm run exe          # generar los dos .exe en dist-desktop/ sin publicarlos
```

Código de escritorio:

| Archivo | Qué hace |
|---|---|
| `electron/main.cjs` | Ventana principal, enlaces externos al navegador, una sola instancia y actualizaciones |
| `electron/overlay.cjs` | Ventana sobre el juego: transparente, siempre encima, sin foco; posición, modo mover y configuración (`overlay.json` en la carpeta de datos) |
| `electron/overlay.html` | Lo que se ve en esa ventana (próxima parada, destello verde, modo mover) |
| `electron/keyboard.cjs` | Lee las teclas con Raw Input en modo «sink» (vía `koffi`): funciona con el juego en primer plano, donde los atajos globales de Windows no llegan. También graba teclas y combinaciones nuevas |
| `electron/focus.cjs` | «Ir y volver al juego»: trae la app al frente y devuelve el foco a la ventana anterior, sin enviar teclas. Las llamadas que esperan al juego van en un hilo aparte (`koffi` `.async`) para que la app no se congele |
| `electron/preload.cjs`, `overlay-preload.cjs` | Puentes seguros entre las páginas y el proceso principal |
| `electron/gamelog.cjs` | Contratos: lee del `Game.log` del juego los contratos aceptados y cómo terminan (cada segundo, solo lo nuevo, en modo compartido). Configuración en `gamelog.json` |
| `electron/gamelog-parse.cjs` | Reconoce las líneas de contrato aceptado y terminado (sin dependencias; lo prueba `test/gamelog.test.mjs`) |
| `electron/log.cjs` | Registro de diagnóstico (`diagnostico.log` en la carpeta de datos): arranque, cada cambio de ventana con cuánto estuvo parada la app, bloqueos del proceso principal y errores |

Variables para pruebas:
- `HAULING_USER_DATA`: otra carpeta de datos, sin tocar la de la app instalada.
- `HAULING_START_HIDDEN=1`: la ventana principal no se muestra (pruebas automáticas sin que aparezca nada en pantalla).

`$env:HAULING_USER_DATA = "$env:TEMP\hauling-pruebas"; npx electron .`

## Compartir y guardar rutas

- **Código de ruta** `HSC1:…` (app.js, `encodeRoute`/`decodeRoute`): JSON en base64url con `nombre|sistema` de cada parada,
  así sigue valiendo aunque se regeneren los datos del juego. «Copiar ruta» lo añade al final del texto para Discord y
  «Mis rutas → Cargar una ruta compartida» acepta el código solo o el mensaje entero.
- **Mis rutas**: se guardan en `localStorage` (`hauling-sc-rutas-v1`) de cada dispositivo, hasta 200.

## Contratos y reparto (escritorio)

- `electron/gamelog.cjs` busca `Game.log` en `C:\RSI\StarCitizen\LIVE` (u otras carpetas típicas, o la que elija el usuario) y envía a la página
  los contratos aceptados (`Contract Accepted`, con su `MissionId`) y su final (`<EndMission> … CompletionType[Complete|Abandon|Fail]`).
  No lee la recompensa: el juego no la escribe en el log (comprobado en 137 sesiones).
- La página (app.js, `initContracts`) guarda la lista en `localStorage` (`hauling-sc-contratos-v1`) con la recompensa que escribe
  el jugador, y calcula el total y el reparto. Los abandonados y fallidos no cuentan.
- Tras un parche que cambie el formato del log, revisa `gamelog-parse.cjs` y sus pruebas.

## Generar el APK

Requisitos: JDK 21 en `%LOCALAPPDATA%\Android\jdk-21` y el SDK de Android en `%LOCALAPPDATA%\Android\Sdk`.

```powershell
npm run android
$env:JAVA_HOME = "$env:LOCALAPPDATA\Android\jdk-21"; cd android; .\gradlew.bat assembleDebug --no-daemon; cd ..
Copy-Item android\app\build\outputs\apk\debug\app-debug.apk dist\hauling-sc.apk
```

`npm run android` regenera `www/index.html` y lo copia al proyecto Android (Capacitor). Los iconos salen de
`python tools/make-icons.py android/app/src/main/res`.

## Otras formas de usar la web

- **En local:** sirve la carpeta (`python -m http.server 8874`) y entra en http://localhost:8874.
- **GitHub Pages:** alojada en https es instalable como app (PWA) desde Chrome o Edge y funciona sin conexión.

Se adapta a PC, tablet y móvil, incluidos los plegables: una columna en la pantalla exterior,
dos columnas al desplegar (desde 640 px) y, si el dispositivo informa de una bisagra vertical, cada columna en una mitad.

## Actualizar los datos tras un parche del juego

```powershell
npm run datos
npm run build
```

`build-data.mjs` descarga de [scunpacked-data](https://github.com/StarCitizenWiki/scunpacked-data) las coordenadas
de las ubicaciones y genera `data.js`.

## Pruebas

```powershell
npm test
```

## Cómo calcula

- Distancia: línea recta entre coordenadas del juego (en la misma superficie, el arco sobre el cuerpo).
- Orden: Held-Karp, exacto, hasta 15 paradas intermedias.
- No modela: planetas que bloquean el salto, vuelo atmosférico hasta puestos de superficie ni paradas para repostar.
