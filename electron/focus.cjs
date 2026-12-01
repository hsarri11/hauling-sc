// «Ir y volver al juego»: una tecla trae Hauling SC al frente y, pulsada otra vez, devuelve el foco
// a la ventana que estaba delante (el juego).
//
// Al cambiar la ventana activa, Windows avisa al juego y espera su respuesta. Star Citizen solo atiende
// esos avisos una vez por fotograma, así que hacerlo desde el hilo principal dejaba la app parada
// 100-200 ms (o más con el juego muy cargado) y las pulsaciones se acumulaban. Por eso las llamadas que
// esperan al juego se hacen en un hilo aparte (koffi .async) y, mientras dura un cambio, las pulsaciones
// nuevas se descartan en vez de quedar en cola. No se envían teclas ni clics.
const koffi = require('koffi');
const { monitorEventLoopDelay } = require('node:perf_hooks');
const { log } = require('./log.cjs');

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const GetForegroundWindow = user32.func('uintptr_t __stdcall GetForegroundWindow()');
const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(uintptr_t hwnd, _Out_ uint32 *pid)');
const AttachThreadInput = user32.func('bool __stdcall AttachThreadInput(uint32 idAttach, uint32 idAttachTo, bool attach)');
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(uintptr_t hwnd)');
const SwitchToThisWindow = user32.func('void __stdcall SwitchToThisWindow(uintptr_t hwnd, bool altTab)');
const BringWindowToTop = user32.func('bool __stdcall BringWindowToTop(uintptr_t hwnd)');
const ShowWindowAsync = user32.func('bool __stdcall ShowWindowAsync(uintptr_t hwnd, int cmd)');
const IsIconic = user32.func('bool __stdcall IsIconic(uintptr_t hwnd)');
const IsWindow = user32.func('bool __stdcall IsWindow(uintptr_t hwnd)');
const GetCurrentThreadId = kernel32.func('uint32 __stdcall GetCurrentThreadId()');
const SW_RESTORE = 9;
const COOLDOWN_MS = 150; // tras un cambio, descarta las pulsaciones que llegaron mientras se hacía

const num = (v) => Number(v); // los identificadores de ventana se manejan como números
const foreground = () => num(GetForegroundWindow());
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Ejecuta una función de Windows en un hilo aparte: si alguien tarda en responder, espera ese hilo, no la app.
const offThread = (fn, ...args) => new Promise((resolve) => fn.async(...args, (err, res) => resolve(err ? null : res)));
async function becomes(hwnd, ms) { // espera (sin bloquear) a que la ventana quede delante
  for (let t = 0; t < ms && foreground() !== hwnd; t += 15) await wait(15);
  return foreground() === hwnd;
}

// Pone una ventana delante. Devuelve el método que ha funcionado (para el registro).
async function bringToFront(hwnd) {
  if (IsIconic(hwnd)) ShowWindowAsync(hwnd, SW_RESTORE); // p. ej. el juego minimizado: sin esperar a que lo atienda
  if (foreground() === hwnd) return 'ya-delante';
  // Funciona casi siempre; Windows solo lo bloquea si la app no ha estado delante desde que se abrió.
  if (await offThread(SetForegroundWindow, hwnd) && await becomes(hwnd, 100)) return 'directo';
  await offThread(SwitchToThisWindow, hwnd, true); // lo mismo que Alt+Tab
  if (await becomes(hwnd, 50)) return 'alt-tab';
  // Último recurso (suele hacer falta solo la primera vez): unir un instante la cola de entrada a la de la
  // ventana activa. Tiene que ser en este hilo, el mismo que llama a SetForegroundWindow.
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
  return (await becomes(hwnd, 150)) ? 'enganche' : 'fallido';
}

function createFocusToggle(win) {
  const appHwnd = num(win.getNativeWindowHandle().readBigUInt64LE(0));
  let previous = 0; // ventana a la que volver (normalmente el juego)
  let busy = false;
  let readyAt = 0;
  const lag = monitorEventLoopDelay({ resolution: 10 }); // cuánto se queda parada la app durante el cambio
  lag.enable();

  return async function toggle() {
    if (busy || Date.now() < readyAt) { log('ir-y-volver: ignorada (aún cambiando de ventana)'); return; }
    busy = true;
    lag.reset();
    const t0 = process.hrtime.bigint();
    let action = '';
    let how = '';
    try {
      const fg = foreground();
      const pid = [0];
      if (fg) GetWindowThreadProcessId(fg, pid);
      if (pid[0] !== process.pid) {
        // Estás en el juego (u otro programa): trae Hauling SC al frente y recuerda a dónde volver.
        previous = fg;
        if (win.isMinimized() || !win.isVisible()) win.showInactive(); // sin activarla aquí: eso esperaría al juego
        action = 'a la app';
        how = await bringToFront(appHwnd);
      } else if (previous && IsWindow(previous)) {
        // Estás en Hauling SC: vuelve a la ventana de antes.
        action = 'al juego';
        how = await bringToFront(previous);
      } else {
        action = 'sin ventana previa';
        how = 'minimizada';
        win.minimize();
      }
    } catch (e) {
      how = `error: ${e && e.message}`;
    } finally {
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      busy = false;
      readyAt = Date.now() + COOLDOWN_MS;
      // El bloqueo se mide un poco después: Windows termina la activación en el bucle de mensajes de la app.
      setTimeout(() => {
        log(`ir-y-volver: ${action} · ${how} · ${ms.toFixed(0)} ms · app parada como mucho ${Math.round(lag.max / 1e6)} ms`);
      }, 250);
    }
  };
}

module.exports = { createFocusToggle };
