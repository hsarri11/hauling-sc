// «Ir y volver al juego»: una tecla trae Hauling SC al frente y, pulsada otra vez, devuelve el foco
// a la ventana que estaba delante (el juego).
//
// Windows no deja que un programa en segundo plano se ponga delante por su cuenta. Para hacerlo, la app
// une un instante su cola de entrada a la de la ventana activa (AttachThreadInput), igual que hacen los
// lanzadores y gestores de ventanas. No envía teclas ni clics a ningún sitio; para el juego es como Alt+Tab.
const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const GetForegroundWindow = user32.func('uintptr_t __stdcall GetForegroundWindow()');
const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(uintptr_t hwnd, _Out_ uint32 *pid)');
const AttachThreadInput = user32.func('bool __stdcall AttachThreadInput(uint32 idAttach, uint32 idAttachTo, bool attach)');
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(uintptr_t hwnd)');
const BringWindowToTop = user32.func('bool __stdcall BringWindowToTop(uintptr_t hwnd)');
const ShowWindow = user32.func('bool __stdcall ShowWindow(uintptr_t hwnd, int cmd)');
const IsIconic = user32.func('bool __stdcall IsIconic(uintptr_t hwnd)');
const IsWindow = user32.func('bool __stdcall IsWindow(uintptr_t hwnd)');
const GetCurrentThreadId = kernel32.func('uint32 __stdcall GetCurrentThreadId()');
const SW_RESTORE = 9;

const num = (v) => Number(v); // los identificadores de ventana se manejan como números

function forceForeground(hwnd) {
  if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE); // p. ej. el juego en pantalla completa se minimiza al perder el foco
  const fg = num(GetForegroundWindow());
  const fgThread = fg ? GetWindowThreadProcessId(fg, [0]) : 0;
  const me = GetCurrentThreadId();
  const attached = fgThread && fgThread !== me ? AttachThreadInput(me, fgThread, true) : false;
  BringWindowToTop(hwnd);
  SetForegroundWindow(hwnd);
  if (attached) AttachThreadInput(me, fgThread, false);
  return num(GetForegroundWindow()) === hwnd;
}

function createFocusToggle(win) {
  const appHwnd = num(win.getNativeWindowHandle().readBigUInt64LE(0));
  let previous = 0; // ventana a la que volver (normalmente el juego)

  return function toggle() {
    const fg = num(GetForegroundWindow());
    const pid = [0];
    if (fg) GetWindowThreadProcessId(fg, pid);
    if (pid[0] !== process.pid) {
      // Estás en el juego (u otro programa): trae Hauling SC al frente y recuerda a dónde volver.
      previous = fg;
      if (win.isMinimized()) win.restore();
      win.show();
      forceForeground(appHwnd);
      win.focus();
    } else if (previous && IsWindow(previous)) {
      // Estás en Hauling SC: vuelve a la ventana de antes.
      forceForeground(previous);
    } else {
      win.minimize();
    }
  };
}

module.exports = { createFocusToggle };
