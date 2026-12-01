// «Ir y volver al juego»: una tecla trae Hauling SC al frente y, pulsada otra vez, devuelve el foco
// a la ventana que estaba delante (el juego).
//
// Windows no deja que un programa en segundo plano se ponga delante por su cuenta. Se prueba primero lo
// menos intrusivo (SwitchToThisWindow, lo mismo que usa Alt+Tab) y solo si falla se une un instante la
// cola de entrada de la app a la de la ventana activa (AttachThreadInput). No se envían teclas ni clics.
// Las pulsaciones muy seguidas se ignoran para que la app y el juego no se peleen por el foco.
const koffi = require('koffi');
const { log } = require('./log.cjs');

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const GetForegroundWindow = user32.func('uintptr_t __stdcall GetForegroundWindow()');
const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(uintptr_t hwnd, _Out_ uint32 *pid)');
const AttachThreadInput = user32.func('bool __stdcall AttachThreadInput(uint32 idAttach, uint32 idAttachTo, bool attach)');
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(uintptr_t hwnd)');
const SwitchToThisWindow = user32.func('void __stdcall SwitchToThisWindow(uintptr_t hwnd, bool altTab)');
const BringWindowToTop = user32.func('bool __stdcall BringWindowToTop(uintptr_t hwnd)');
const ShowWindow = user32.func('bool __stdcall ShowWindow(uintptr_t hwnd, int cmd)');
const IsIconic = user32.func('bool __stdcall IsIconic(uintptr_t hwnd)');
const IsWindow = user32.func('bool __stdcall IsWindow(uintptr_t hwnd)');
const GetCurrentThreadId = kernel32.func('uint32 __stdcall GetCurrentThreadId()');
const SW_RESTORE = 9;
const MIN_GAP_MS = 400; // pulsaciones más seguidas que esto se ignoran

const num = (v) => Number(v); // los identificadores de ventana se manejan como números
const foreground = () => num(GetForegroundWindow());

// Pone una ventana delante. Devuelve el método que ha funcionado (para el registro).
function bringToFront(hwnd) {
  if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE); // p. ej. el juego en pantalla completa se minimiza al perder el foco
  if (foreground() === hwnd) return 'ya-delante';
  SetForegroundWindow(hwnd); // funciona si ya somos la app activa (al volver al juego)
  if (foreground() === hwnd) return 'directo';
  SwitchToThisWindow(hwnd, true);
  if (foreground() === hwnd) return 'alt-tab';
  // Último recurso: unir un instante la cola de entrada a la de la ventana activa
  const fg = foreground();
  const fgThread = fg ? GetWindowThreadProcessId(fg, [0]) : 0;
  const me = GetCurrentThreadId();
  const attached = fgThread && fgThread !== me ? AttachThreadInput(me, fgThread, true) : false;
  try {
    BringWindowToTop(hwnd);
    SetForegroundWindow(hwnd);
  } finally {
    if (attached) AttachThreadInput(me, fgThread, false);
  }
  return foreground() === hwnd ? 'enganche' : 'fallido';
}

function createFocusToggle(win) {
  const appHwnd = num(win.getNativeWindowHandle().readBigUInt64LE(0));
  let previous = 0; // ventana a la que volver (normalmente el juego)
  let last = 0;

  return function toggle() {
    const now = Date.now();
    if (now - last < MIN_GAP_MS) { log('ir-y-volver: ignorada (pulsación demasiado seguida)'); return; }
    last = now;
    const t0 = process.hrtime.bigint();
    const fg = foreground();
    const pid = [0];
    if (fg) GetWindowThreadProcessId(fg, pid);
    let action;
    let how;
    if (pid[0] !== process.pid) {
      // Estás en el juego (u otro programa): trae Hauling SC al frente y recuerda a dónde volver.
      previous = fg;
      if (win.isMinimized()) win.restore();
      if (!win.isVisible()) win.showInactive();
      how = bringToFront(appHwnd);
      action = 'a la app';
    } else if (previous && IsWindow(previous)) {
      // Estás en Hauling SC: vuelve a la ventana de antes.
      how = bringToFront(previous);
      action = 'al juego';
    } else {
      win.minimize();
      how = 'minimizada';
      action = 'sin ventana previa';
    }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    log(`ir-y-volver: ${action} · ${how} · ${ms.toFixed(1)} ms`);
  };
}

module.exports = { createFocusToggle };
