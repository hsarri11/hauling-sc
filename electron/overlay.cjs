// Ventana superpuesta sobre Star Citizen: muestra la próxima parada y la distancia hasta ella.
//
// Es una ventana aparte (no se inyecta nada en el juego): transparente, siempre encima, sin foco y
// sin capturar el ratón. Se ve con el juego en «Ventana sin bordes»; en pantalla completa exclusiva no.
// La tecla solo se escucha mientras la ventana se muestra (ver electron/keyboard.cjs).
//
// Configuración (userData/overlay.json), se conserva entre arranques y actualizaciones:
//   visible, hotkey { key, mods, label }, position (preajuste o 'custom'), x, y, display
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createKeyboard } = require('./keyboard.cjs');

const W = 440;
const H = 118;
const MARGIN = 24;
const DEFAULT_KEY = { key: 0x91, mods: [], label: 'Bloq Despl' };
// Teclas de las versiones 1.4.0 y 1.4.1, para convertir configuraciones antiguas.
const OLD_KEYS = {
  Scrolllock: DEFAULT_KEY,
  F13: { key: 0x7c, mods: [], label: 'F13' },
  F14: { key: 0x7d, mods: [], label: 'F14' },
  'Control+Alt+Shift+N': { key: 0x4e, mods: [0x10, 0x11, 0x12], label: 'Ctrl + Alt + Mayús + N' },
};
const POSITIONS = [
  { id: 'top-center', label: 'Arriba, centro' },
  { id: 'top-left', label: 'Arriba, izquierda' },
  { id: 'top-right', label: 'Arriba, derecha' },
  { id: 'bottom-center', label: 'Abajo, centro' },
  { id: 'bottom-left', label: 'Abajo, izquierda' },
  { id: 'bottom-right', label: 'Abajo, derecha' },
];

const validKey = (k) => k && Number.isInteger(k.key) && k.key > 0 && k.key < 256 && Array.isArray(k.mods) && typeof k.label === 'string';

function setupOverlay(getMainWindow) {
  const file = path.join(app.getPath('userData'), 'overlay.json');
  const cfg = { visible: false, hotkey: DEFAULT_KEY, position: POSITIONS[0].id, x: null, y: null, display: null };
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    Object.assign(cfg, saved);
    if (typeof saved.hotkey === 'string') cfg.hotkey = OLD_KEYS[saved.hotkey] || DEFAULT_KEY;
    if (!validKey(cfg.hotkey)) cfg.hotkey = DEFAULT_KEY;
  } catch { /* primera vez o archivo dañado: valores por defecto */ }

  let win = null;
  let info = null; // lo último que ha mandado la app: próxima parada, ruta completada o nada
  let keyboard = null; // se crea la primera vez que hace falta
  let error = '';
  let keepOnTop = null;
  let moving = false;

  // Guardado a prueba de cortes: se escribe en un archivo aparte y luego se sustituye de golpe.
  const save = () => {
    try {
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(cfg, null, 2));
      fs.renameSync(`${file}.tmp`, file);
    } catch (e) { console.error('[overlay] no se pudo guardar la configuración:', e && e.message); }
  };
  const kb = () => {
    const main = getMainWindow();
    if (!keyboard && main) keyboard = createKeyboard(main);
    return keyboard;
  };
  const notifyMain = () => {
    const main = getMainWindow();
    if (main) main.webContents.send('overlay:config', publicConfig());
  };

  const presetDisplay = () => screen.getAllDisplays().find((d) => d.id === cfg.display) || screen.getPrimaryDisplay();
  const onSomeDisplay = (x, y) => screen.getAllDisplays().some((d) => {
    const b = d.bounds;
    return x + W / 2 >= b.x && x + W / 2 < b.x + b.width && y + H / 2 >= b.y && y + H / 2 < b.y + b.height;
  });

  function bounds() {
    // Posición propia, si sigue cayendo en alguna pantalla (por si se desconectó un monitor)
    if (cfg.position === 'custom' && Number.isFinite(cfg.x) && Number.isFinite(cfg.y) && onSomeDisplay(cfg.x, cfg.y)) {
      return { x: Math.round(cfg.x), y: Math.round(cfg.y), width: W, height: H };
    }
    const b = presetDisplay().bounds; // pantalla entera: el juego sin bordes también tapa la barra de tareas
    const preset = POSITIONS.some((p) => p.id === cfg.position) ? cfg.position : POSITIONS[0].id;
    const [v, h] = preset.split('-');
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
    // Al soltarla tras arrastrarla, se guarda la posición exacta.
    win.on('moved', () => {
      if (!win || !moving) return;
      const [x, y] = win.getPosition();
      Object.assign(cfg, { position: 'custom', x, y });
      save();
      notifyMain();
    });
    win.on('closed', () => { win = null; });
  }

  function push(flash = false) {
    if (win) win.webContents.send('overlay:show', { info, flash, key: cfg.hotkey.label });
  }

  function listenKey() {
    let ok = false;
    try {
      const k = kb();
      ok = Boolean(k) && k.listen(cfg.hotkey, () => {
        const m = getMainWindow();
        if (m) m.webContents.send('overlay:advance');
      });
    } catch (e) {
      console.error('[teclado]', e && e.message);
    }
    error = ok ? '' : `No se ha podido activar la tecla «${cfg.hotkey.label}». Cierra y vuelve a abrir la app.`;
  }

  function setMoving(on) {
    moving = Boolean(on) && Boolean(win);
    if (!win) return;
    win.setIgnoreMouseEvents(!moving);
    win.setFocusable(moving); // hace falta para poder arrastrarla
    win.webContents.send('overlay:move-mode', moving);
  }

  function apply() {
    if (cfg.visible) {
      if (!win) create();
      win.setBounds(bounds());
      listenKey();
      win.showInactive();
      win.setAlwaysOnTop(true, 'screen-saver');
      // Algunos juegos se colocan encima al recuperar el foco: la ventana vuelve arriba cada pocos segundos.
      if (!keepOnTop) keepOnTop = setInterval(() => { if (win && win.isVisible()) win.moveTop(); }, 3000);
      push();
    } else {
      setMoving(false);
      if (keyboard) keyboard.stop();
      error = '';
      clearInterval(keepOnTop);
      keepOnTop = null;
      if (win) win.hide();
    }
  }

  function publicConfig() {
    const b = bounds();
    return {
      visible: cfg.visible,
      hotkey: cfg.hotkey.label,
      position: cfg.position === 'custom' && b.x === Math.round(cfg.x) && b.y === Math.round(cfg.y) ? 'custom' : (POSITIONS.some((p) => p.id === cfg.position) ? cfg.position : POSITIONS[0].id),
      x: b.x,
      y: b.y,
      display: presetDisplay().id,
      moving,
      error,
      positions: POSITIONS,
      displays: screen.getAllDisplays().map((d, i) => ({
        id: d.id,
        label: `Pantalla ${i + 1}${d.id === screen.getPrimaryDisplay().id ? ' (principal)' : ''} · ${d.size.width}×${d.size.height}`,
      })),
    };
  }

  ipcMain.handle('overlay:get-config', () => publicConfig());
  ipcMain.handle('overlay:set-config', (_e, change) => {
    const c = change || {};
    if (typeof c.visible === 'boolean') cfg.visible = c.visible;
    if (POSITIONS.some((p) => p.id === c.position)) Object.assign(cfg, { position: c.position, x: null, y: null });
    if (screen.getAllDisplays().some((d) => d.id === c.display)) cfg.display = c.display;
    if (Number.isFinite(c.x) && Number.isFinite(c.y)) {
      if (!onSomeDisplay(c.x, c.y)) { error = 'Esa posición queda fuera de tus pantallas.'; return publicConfig(); }
      Object.assign(cfg, { position: 'custom', x: Math.round(c.x), y: Math.round(c.y) });
    }
    if (c.resetKey) cfg.hotkey = DEFAULT_KEY;
    apply();
    save();
    return publicConfig();
  });
  // Graba una tecla o combinación nueva. Mientras tanto, la tecla actual no marca paradas.
  ipcMain.handle('overlay:record-key', async () => {
    const k = kb();
    if (!k) return publicConfig();
    k.stop();
    const timeout = setTimeout(() => k.cancelRecord(), 20000);
    const recorded = await k.record();
    clearTimeout(timeout);
    if (recorded) { cfg.hotkey = recorded; save(); }
    if (cfg.visible) listenKey();
    push();
    return publicConfig();
  });
  ipcMain.handle('overlay:move', (_e, on) => {
    if (on && !cfg.visible) { cfg.visible = true; apply(); save(); }
    setMoving(on);
    return publicConfig();
  });
  ipcMain.on('overlay:info', (_e, data) => {
    info = data && data.info ? data.info : null;
    push(Boolean(data && data.flash));
  });
  ipcMain.on('overlay:ready', () => { push(); if (win) win.webContents.send('overlay:move-mode', moving); });
  const reposition = () => { if (cfg.visible && win) { win.setBounds(bounds()); notifyMain(); } };
  screen.on('display-removed', reposition);
  screen.on('display-added', reposition);
  screen.on('display-metrics-changed', reposition);

  return {
    start() { if (cfg.visible) apply(); },
    destroy() {
      if (keyboard) { keyboard.cancelRecord(); keyboard.stop(); }
      clearInterval(keepOnTop);
      if (win) win.destroy();
    },
  };
}

module.exports = { setupOverlay };
