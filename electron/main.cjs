// Proceso principal de la versión de escritorio (Electron).
// Abre la misma página que usan la web y el APK (www/index.html, generada por tools/bundle.mjs)
// y, al arrancar, busca versiones nuevas en el repo público de descargas (hsarri11/hauling-sc).
const { app, BrowserWindow, Menu, shell, ipcMain, net } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('node:path');
const { setupOverlay } = require('./overlay.cjs');
const { setupGameLog } = require('./gamelog.cjs');
const { log, logPath, watchBlocks } = require('./log.cjs');

// Para pruebas y desarrollo: carpeta de datos alternativa, sin tocar la de la app instalada.
if (process.env.HAULING_USER_DATA) app.setPath('userData', process.env.HAULING_USER_DATA);

const RELEASES_API = 'https://api.github.com/repos/hsarri11/hauling-sc/releases/latest';
// electron-builder define esta variable al lanzar el .exe portable, que no puede actualizarse a sí mismo.
const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_DIR);

// Una sola ventana: si se abre otra vez, se trae al frente la que ya está abierta.
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let overlay = null; // ventana superpuesta sobre el juego (electron/overlay.cjs)
let gamelog = null; // contratos leídos del Game.log (electron/gamelog.cjs)
let updateState = null; // último estado, por si la página lo pide después de que ocurra
const isWeb = (url) => /^https?:\/\//i.test(url);

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 340,
    minHeight: 520,
    title: 'Hauling SC',
    backgroundColor: '#0e141a',
    icon: path.join(__dirname, '..', 'icons', 'icon-512.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false, // responde a la tecla de la superposición aunque esté minimizada
    },
  });
  // HAULING_START_HIDDEN: solo para pruebas automáticas, sin que aparezca ninguna ventana en pantalla
  win.once('ready-to-show', () => { if (!process.env.HAULING_START_HIDDEN) win.show(); });

  // Los enlaces externos se abren en el navegador del sistema; la ventana nunca sale de la app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isWeb(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith('file:')) return;
    e.preventDefault();
    if (isWeb(url)) shell.openExternal(url);
  });

  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
  // Al cerrar la app se cierra también la superposición (si no, quedaría abierta sin nada detrás).
  win.on('closed', () => {
    win = null;
    if (overlay) overlay.destroy();
    if (gamelog) gamelog.stop();
    app.quit();
  });
}

// ---------- Actualizaciones ----------
function setUpdate(state) {
  updateState = state;
  if (win) win.webContents.send('update', state);
}

const newer = (a, b) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

// Versión instalada: descarga en segundo plano solo lo que cambia y se instala al cerrar
// (o al pulsar «Reiniciar y actualizar»).
function startAutoUpdate() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  let version = '';
  autoUpdater.on('update-available', (info) => { version = info.version; setUpdate({ state: 'downloading', version, percent: 0 }); });
  autoUpdater.on('download-progress', (p) => setUpdate({ state: 'downloading', version, percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (info) => setUpdate({ state: 'ready', version: info.version }));
  autoUpdater.on('error', (err) => {
    log('actualizaciones: error', err && err.message);
    if (updateState && updateState.state === 'downloading') setUpdate(null); // sin conexión o fallo: se reintenta al próximo arranque
  });
  autoUpdater.checkForUpdates().catch(() => {});
}

// Portable: solo avisa y enlaza a la página de descargas.
async function checkPortable() {
  try {
    const res = await net.fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Hauling-SC' } });
    if (!res.ok) return;
    const rel = await res.json();
    const version = String(rel.tag_name || '').replace(/^v/, '');
    if (version && newer(version, app.getVersion())) setUpdate({ state: 'manual', version, url: rel.html_url });
  } catch (e) { /* sin conexión: se comprobará la próxima vez */ }
}

ipcMain.handle('update:get', () => updateState);
ipcMain.on('app:open-log', () => { log('registro abierto desde los ajustes'); shell.showItemInFolder(logPath()); });
ipcMain.on('update:install', () => {
  if (updateState && updateState.state === 'ready') autoUpdater.quitAndInstall(true, true); // instala sin preguntas y vuelve a abrir
});

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null); // sin barra de menús: la app es una sola pantalla
  log(`arranque: Hauling SC ${app.getVersion()} · ${isPortable ? 'portable' : app.isPackaged ? 'instalada' : 'desarrollo'} · Windows ${process.getSystemVersion()}`);
  setTimeout(watchBlocks, 5000); // tras el arranque: abrir las ventanas siempre tarda un poco
  createWindow();
  overlay = setupOverlay(() => win);
  overlay.start();
  gamelog = setupGameLog(() => win);
  gamelog.start();
  if (app.isPackaged) {
    if (isPortable) checkPortable();
    else startAutoUpdate();
  }
});

app.on('window-all-closed', () => app.quit());
