// Ventana superpuesta sobre Star Citizen: muestra la próxima parada y la distancia hasta ella.
//
// Es una ventana aparte (no se inyecta nada en el juego): transparente, siempre encima, sin foco y
// sin capturar el ratón. Se ve con el juego en «Ventana sin bordes»; en pantalla completa exclusiva no.
// La tecla solo se escucha mientras la ventana se muestra (ver electron/keyboard.cjs).
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createKeyboard } = require('./keyboard.cjs');

const W = 440;
const H = 118;
const MARGIN = 24;

// Teclas que Star Citizen no usa en su configuración por defecto.
const HOTKEYS = [
  { id: 'Scrolllock', label: 'Bloq Despl (Scroll Lock)', short: 'Bloq Despl' },
  { id: 'F13', label: 'F13 (tecla macro o Stream Deck)', short: 'F13' },
  { id: 'F14', label: 'F14 (tecla macro o Stream Deck)', short: 'F14' },
  { id: 'Control+Alt+Shift+N', label: 'Ctrl + Alt + Mayús + N', short: 'Ctrl+Alt+Mayús+N' },
];
const POSITIONS = [
  { id: 'top-center', label: 'Arriba, centro' },
  { id: 'top-left', label: 'Arriba, izquierda' },
  { id: 'top-right', label: 'Arriba, derecha' },
  { id: 'bottom-center', label: 'Abajo, centro' },
  { id: 'bottom-left', label: 'Abajo, izquierda' },
  { id: 'bottom-right', label: 'Abajo, derecha' },
];

function setupOverlay(getMainWindow) {
  const file = path.join(app.getPath('userData'), 'overlay.json');
  const cfg = { visible: false, hotkey: HOTKEYS[0].id, position: POSITIONS[0].id, display: null };
  try { Object.assign(cfg, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { /* primera vez */ }

  let win = null;
  let info = null; // lo último que ha mandado la app: próxima parada, ruta completada o nada
  let keyboard = null; // se crea al mostrar la ventana por primera vez
  let error = '';
  let keepOnTop = null;

  const save = () => { try { fs.writeFileSync(file, JSON.stringify(cfg)); } catch { /* sin permisos: no pasa nada */ } };
  const hotkey = () => HOTKEYS.find((h) => h.id === cfg.hotkey) || HOTKEYS[0];
  const display = () => screen.getAllDisplays().find((d) => d.id === cfg.display) || screen.getPrimaryDisplay();

  function bounds() {
    const b = display().bounds; // pantalla entera: el juego en ventana sin bordes también tapa la barra de tareas
    const [v, h] = (POSITIONS.some((p) => p.id === cfg.position) ? cfg.position : POSITIONS[0].id).split('-');
    const x = h === 'left' ? b.x + MARGIN : h === 'right' ? b.x + b.width - W - MARGIN : b.x + Math.round((b.width - W) / 2);
    const y = v === 'top' ? b.y + MARGIN : b.y + b.height - H - MARGIN;
    return { x, y, width: W, height: H };
  }

  function create() {
    win = new BrowserWindow({
      ...bounds(),
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false, // nunca quita el foco al juego
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'overlay-preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    win.setAlwaysOnTop(true, 'screen-saver'); // por encima de juegos en ventana sin bordes
    win.setIgnoreMouseEvents(true); // los clics pasan al juego
    win.loadFile(path.join(__dirname, 'overlay.html'));
    win.on('closed', () => { win = null; });
  }

  function push(flash = false) {
    if (win) win.webContents.send('overlay:show', { info, flash, key: hotkey().short });
  }

  function registerKey() {
    const main = getMainWindow();
    let ok = false;
    try {
      if (main && !keyboard) keyboard = createKeyboard(main);
      ok = Boolean(keyboard) && keyboard.listen(hotkey().id, () => {
        const m = getMainWindow();
        if (m) m.webContents.send('overlay:advance');
      });
    } catch (e) {
      console.error('[teclado]', e && e.message);
    }
    error = ok ? '' : `No se ha podido activar la tecla «${hotkey().short}». Cierra y vuelve a abrir la app.`;
  }
  function unregisterKey() {
    if (keyboard) keyboard.stop();
  }

  function apply() {
    if (cfg.visible) {
      if (!win) create();
      win.setBounds(bounds());
      registerKey();
      win.showInactive();
      win.setAlwaysOnTop(true, 'screen-saver');
      // Algunos juegos se colocan encima al recuperar el foco: la ventana vuelve arriba cada pocos segundos.
      if (!keepOnTop) keepOnTop = setInterval(() => { if (win && win.isVisible()) win.moveTop(); }, 3000);
      push();
    } else {
      unregisterKey();
      error = '';
      clearInterval(keepOnTop);
      keepOnTop = null;
      if (win) win.hide();
    }
  }

  const publicConfig = () => ({
    visible: cfg.visible,
    hotkey: hotkey().id,
    position: cfg.position,
    display: display().id,
    error,
    hotkeys: HOTKEYS.map(({ id, label }) => ({ id, label })),
    positions: POSITIONS,
    displays: screen.getAllDisplays().map((d, i) => ({
      id: d.id,
      label: `Pantalla ${i + 1}${d.id === screen.getPrimaryDisplay().id ? ' (principal)' : ''} · ${d.size.width}×${d.size.height}`,
    })),
  });

  ipcMain.handle('overlay:get-config', () => publicConfig());
  ipcMain.handle('overlay:set-config', (_e, change) => {
    if (change && typeof change.visible === 'boolean') cfg.visible = change.visible;
    if (change && HOTKEYS.some((h) => h.id === change.hotkey)) cfg.hotkey = change.hotkey;
    if (change && POSITIONS.some((p) => p.id === change.position)) cfg.position = change.position;
    if (change && screen.getAllDisplays().some((d) => d.id === change.display)) cfg.display = change.display;
    apply();
    save();
    return publicConfig();
  });
  ipcMain.on('overlay:info', (_e, data) => {
    info = data && data.info ? data.info : null;
    push(Boolean(data && data.flash));
  });
  ipcMain.on('overlay:ready', () => push());
  screen.on('display-removed', () => { if (cfg.visible && win) win.setBounds(bounds()); });
  screen.on('display-metrics-changed', () => { if (cfg.visible && win) win.setBounds(bounds()); });

  return {
    start() { if (cfg.visible) apply(); },
    destroy() {
      unregisterKey();
      clearInterval(keepOnTop);
      if (win) win.destroy();
    },
  };
}

module.exports = { setupOverlay };
