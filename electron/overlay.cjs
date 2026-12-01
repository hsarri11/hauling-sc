// Ventana superpuesta sobre Star Citizen: muestra la próxima parada y la distancia hasta ella,
// y con una tecla se despliega la ruta completa.
//
// Es una ventana aparte (no se inyecta nada en el juego): transparente, siempre encima, sin foco y
// sin capturar el ratón. Se ve con el juego en «Ventana sin bordes»; en pantalla completa exclusiva no.
// Las teclas se leen con Raw Input (electron/keyboard.cjs) y funcionan con el juego en primer plano.
//
// Configuración (userData/overlay.json), se conserva entre arranques y actualizaciones:
//   visible, keys { mark, toggle, undo, route }, position (preajuste o 'custom'), x, y, display
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createKeyboard } = require('./keyboard.cjs');
const { createFocusToggle } = require('./focus.cjs');

const W = 440;
const H = 118;
const MARGIN = 24;
const BLOQ_DESPL = { key: 0x91, mods: [], label: 'Bloq Despl' };
// Funciones con tecla. «always»: funciona aunque la ventana superpuesta esté oculta.
const KEY_FUNCS = [
  { id: 'mark', label: 'Marcar la parada como hecha', default: BLOQ_DESPL, required: true },
  { id: 'toggle', label: 'Ir a Hauling SC y volver al juego', default: { key: 0x13, mods: [], label: 'Pausa' }, always: true },
  { id: 'undo', label: 'Deshacer la última marca', default: null },
  { id: 'route', label: 'Mostrar u ocultar la ruta completa', default: null },
];
// Teclas de las versiones 1.4.0 y 1.4.1, para convertir configuraciones antiguas.
const OLD_KEYS = {
  Scrolllock: BLOQ_DESPL,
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
const sameKey = (a, b) => a && b && a.key === b.key && a.mods.length === b.mods.length && a.mods.every((m) => b.mods.includes(m));
const defaultKeys = () => Object.fromEntries(KEY_FUNCS.map((f) => [f.id, f.default]));

function setupOverlay(getMainWindow) {
  const file = path.join(app.getPath('userData'), 'overlay.json');
  const cfg = { visible: false, keys: defaultKeys(), position: POSITIONS[0].id, x: null, y: null, display: null };
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const k of ['visible', 'position', 'x', 'y', 'display']) if (k in saved) cfg[k] = saved[k];
    if (saved.keys && typeof saved.keys === 'object') {
      for (const f of KEY_FUNCS) if (f.id in saved.keys) cfg.keys[f.id] = validKey(saved.keys[f.id]) ? saved.keys[f.id] : null;
    } else if (saved.hotkey) {
      // Versiones 1.4.0–1.4.2: una sola tecla (la de marcar)
      cfg.keys.mark = typeof saved.hotkey === 'string' ? OLD_KEYS[saved.hotkey] || BLOQ_DESPL : saved.hotkey;
    }
    if (!validKey(cfg.keys.mark)) cfg.keys.mark = BLOQ_DESPL;
  } catch { /* primera vez o archivo dañado: valores por defecto */ }

  let win = null;
  let info = null; // lo último que ha mandado la app: próxima parada, ruta completa, etc.
  let keyboard = null;
  let focusToggle = null;
  let error = '';
  let keepOnTop = null;
  let moving = false;
  let expanded = false; // ruta completa desplegada
  let expandedHeight = H;

  // Guardado a prueba de cortes: se escribe en un archivo aparte y luego se sustituye de golpe.
  const save = () => {
    try {
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(cfg, null, 2));
      fs.renameSync(`${file}.tmp`, file);
    } catch (e) { console.error('[overlay] no se pudo guardar la configuración:', e && e.message); }
  };
  const main = () => getMainWindow();
  const kb = () => {
    if (!keyboard && main()) keyboard = createKeyboard(main());
    return keyboard;
  };
  const notifyMain = () => { if (main()) main().webContents.send('overlay:config', publicConfig()); };

  const presetDisplay = () => screen.getAllDisplays().find((d) => d.id === cfg.display) || screen.getPrimaryDisplay();
  const onSomeDisplay = (x, y) => screen.getAllDisplays().some((d) => {
    const b = d.bounds;
    return x + W / 2 >= b.x && x + W / 2 < b.x + b.width && y + H / 2 >= b.y && y + H / 2 < b.y + b.height;
  });

  // Posición de la ventana plegada
  function bounds() {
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
  // Con la ruta completa desplegada crece hacia abajo; si no cabe, hacia arriba.
  function currentBounds() {
    const b = bounds();
    if (!expanded) return b;
    const d = screen.getDisplayMatching(b).bounds;
    const h = Math.min(expandedHeight, d.height - 2 * MARGIN);
    const y = b.y + h > d.y + d.height - MARGIN ? Math.max(d.y + MARGIN, b.y + H - h) : b.y;
    return { x: b.x, y, width: W, height: h };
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

  const keyLabels = () => Object.fromEntries(KEY_FUNCS.map((f) => [f.id, cfg.keys[f.id] ? cfg.keys[f.id].label : null]));
  function push(flash = false) {
    if (win) win.webContents.send('overlay:show', { info, flash, keys: keyLabels(), expanded });
  }

  function setExpanded(on) {
    expanded = Boolean(on) && Boolean(win) && cfg.visible && !moving;
    if (win) { win.setBounds(currentBounds()); push(); }
  }

  function onKey(id) {
    if (id === 'toggle') {
      if (!focusToggle && main()) focusToggle = createFocusToggle(main());
      if (focusToggle) focusToggle();
    } else if (id === 'route') {
      setExpanded(!expanded);
    } else if (main()) {
      main().webContents.send('overlay:action', id); // mark / undo: los aplica la app y avisa a la ventana
    }
  }

  // Escucha las teclas que tocan: «Ir y volver» siempre; las demás, solo con la ventana visible.
  function updateKeys() {
    const list = KEY_FUNCS
      .filter((f) => cfg.keys[f.id] && (f.always || cfg.visible))
      .map((f) => ({ id: f.id, ...cfg.keys[f.id] }));
    let ok = false;
    try { ok = Boolean(kb()) && kb().setKeys(list, onKey); } catch (e) { console.error('[teclado]', e && e.message); }
    error = ok ? '' : 'No se han podido activar las teclas. Cierra y vuelve a abrir la app.';
  }

  function setMoving(on) {
    moving = Boolean(on) && Boolean(win);
    if (moving && expanded) setExpanded(false);
    if (!win) return;
    win.setIgnoreMouseEvents(!moving);
    win.setFocusable(moving); // hace falta para poder arrastrarla
    win.webContents.send('overlay:move-mode', moving);
  }

  function apply() {
    if (cfg.visible) {
      if (!win) create();
      win.setBounds(currentBounds());
      win.showInactive();
      win.setAlwaysOnTop(true, 'screen-saver');
      // Algunos juegos se colocan encima al recuperar el foco: la ventana vuelve arriba cada pocos segundos.
      if (!keepOnTop) keepOnTop = setInterval(() => { if (win && win.isVisible()) win.moveTop(); }, 3000);
      push();
    } else {
      setMoving(false);
      expanded = false;
      clearInterval(keepOnTop);
      keepOnTop = null;
      if (win) win.hide();
    }
    updateKeys();
  }

  function publicConfig() {
    const b = bounds();
    return {
      visible: cfg.visible,
      keys: KEY_FUNCS.map((f) => ({ id: f.id, label: f.label, key: cfg.keys[f.id] ? cfg.keys[f.id].label : null, required: Boolean(f.required) })),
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
    const f = KEY_FUNCS.find((k) => k.id === c.clearKey);
    if (f && !f.required) cfg.keys[f.id] = null;
    if (c.resetKeys) cfg.keys = defaultKeys();
    apply();
    save();
    return publicConfig();
  });
  // Graba la tecla de una función. Mientras tanto, ninguna tecla hace nada.
  ipcMain.handle('overlay:record-key', async (_e, id) => {
    const func = KEY_FUNCS.find((f) => f.id === id);
    const k = kb();
    if (!func || !k) return publicConfig();
    k.stop();
    const timeout = setTimeout(() => k.cancelRecord(), 20000);
    const recorded = await k.record();
    clearTimeout(timeout);
    let conflict = '';
    if (recorded) {
      const other = KEY_FUNCS.find((f) => f.id !== id && sameKey(cfg.keys[f.id], recorded));
      if (other) conflict = `«${recorded.label}» ya se usa para «${other.label}». Elige otra tecla.`;
      else { cfg.keys[id] = recorded; save(); }
    }
    updateKeys();
    if (conflict) error = conflict;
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
    push(data && data.flash ? data.flash : false);
  });
  ipcMain.on('overlay:ready', () => { push(); if (win) win.webContents.send('overlay:move-mode', moving); });
  // La ventana superpuesta mide lo que ocupa la ruta completa y pide ese alto.
  ipcMain.on('overlay:height', (_e, h) => {
    if (!Number.isFinite(h)) return;
    expandedHeight = Math.max(H, Math.min(900, Math.round(h)));
    if (expanded && win) win.setBounds(currentBounds());
  });
  const reposition = () => { if (cfg.visible && win) { win.setBounds(currentBounds()); notifyMain(); } };
  screen.on('display-removed', reposition);
  screen.on('display-added', reposition);
  screen.on('display-metrics-changed', reposition);

  return {
    start() { apply(); }, // muestra la ventana si estaba visible y activa la tecla de ir y volver
    destroy() {
      if (keyboard) { keyboard.cancelRecord(); keyboard.stop(); }
      clearInterval(keepOnTop);
      if (win) win.destroy();
    },
  };
}

module.exports = { setupOverlay };
