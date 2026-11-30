// Proceso principal de la versión de escritorio (Electron).
// Abre la misma página que usan la web y el APK (www/index.html, generada por tools/bundle.mjs).
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('node:path');

// Una sola ventana: si se abre otra vez, se trae al frente la que ya está abierta.
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
const isWeb = (url) => /^https?:\/\//i.test(url);

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 860,
    minWidth: 340,
    minHeight: 520,
    title: 'Ruta de Carga',
    backgroundColor: '#0e141a',
    icon: path.join(__dirname, '..', 'icons', 'icon-512.png'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());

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
  win.on('closed', () => { win = null; });
}

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null); // sin barra de menús: la app es una sola pantalla
  createWindow();
});

app.on('window-all-closed', () => app.quit());
