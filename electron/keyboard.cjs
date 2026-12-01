// Lectura de la tecla de la ventana superpuesta con Raw Input en modo «sink».
//
// Por qué no globalShortcut (RegisterHotKey): Star Citizen desactiva los atajos globales de Windows
// mientras tiene el foco, así que la tecla nunca llegaba a la app. Raw Input con RIDEV_INPUTSINK hace que
// Windows entregue a esta app una copia de las pulsaciones aunque esté en segundo plano. No usa ganchos,
// no toca el juego y no depende del modo de pantalla (ventana, sin bordes o pantalla completa).
// La tecla no se «consume»: el juego también la recibe, por eso se usan teclas que no tiene asignadas.
const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const RAWINPUTDEVICE = koffi.struct('RAWINPUTDEVICE', {
  usUsagePage: 'uint16',
  usUsage: 'uint16',
  dwFlags: 'uint32',
  hwndTarget: 'uintptr_t',
});
const RegisterRawInputDevices = user32.func('bool __stdcall RegisterRawInputDevices(const RAWINPUTDEVICE *devices, uint32 count, uint32 size)');
const GetRawInputData = user32.func('uint32 __stdcall GetRawInputData(uintptr_t hRawInput, uint32 command, _Out_ uint8_t *data, _Inout_ uint32 *size, uint32 headerSize)');

const WM_INPUT = 0x00ff;
const RID_INPUT = 0x10000003;
const RIM_TYPEKEYBOARD = 1;
const RIDEV_REMOVE = 0x1;
const RIDEV_INPUTSINK = 0x100;
const RI_KEY_BREAK = 0x1; // tecla soltada
const HEADER = 24; // RAWINPUTHEADER en Windows de 64 bits

// Teclas: código virtual de Windows y modificadores que tienen que estar pulsados.
const VK = { Scrolllock: 0x91, F13: 0x7c, F14: 0x7d, N: 0x4e, SHIFT: 0x10, CONTROL: 0x11, ALT: 0x12 };
function parseAccelerator(accel) {
  const parts = accel.split('+');
  const key = VK[parts.pop()];
  const mods = parts.map((m) => ({ Control: VK.CONTROL, Alt: VK.ALT, Shift: VK.SHIFT })[m]);
  return { key, mods };
}

// Crea el lector sobre una ventana de la app (recibe los mensajes WM_INPUT).
function createKeyboard(win) {
  const hwnd = win.getNativeWindowHandle().readBigUInt64LE(0);
  const down = new Set();
  let target = null; // { key, mods, onPress }
  let registered = false;

  const register = (flags, hwndTarget) =>
    RegisterRawInputDevices({ usUsagePage: 1, usUsage: 6, dwFlags: flags, hwndTarget }, 1, koffi.sizeof(RAWINPUTDEVICE));

  win.hookWindowMessage(WM_INPUT, (_wParam, lParam) => {
    if (!target) return;
    const handle = lParam.readBigUInt64LE(0);
    const size = [0];
    GetRawInputData(handle, RID_INPUT, null, size, HEADER);
    if (!size[0]) return;
    const buf = Buffer.alloc(size[0]);
    if (GetRawInputData(handle, RID_INPUT, buf, size, HEADER) !== size[0]) return;
    if (buf.readUInt32LE(0) !== RIM_TYPEKEYBOARD) return;
    const flags = buf.readUInt16LE(HEADER + 2);
    const vkey = buf.readUInt16LE(HEADER + 6);
    if (flags & RI_KEY_BREAK) { down.delete(vkey); return; }
    if (down.has(vkey)) return; // repetición automática al mantener la tecla
    down.add(vkey);
    if (vkey === target.key && target.mods.every((m) => down.has(m))) target.onPress();
  });

  return {
    // Empieza a escuchar una tecla (formato de acelerador: «Scrolllock», «F13», «Control+Alt+Shift+N»).
    listen(accelerator, onPress) {
      const parsed = parseAccelerator(accelerator);
      if (!parsed.key || parsed.mods.some((m) => !m)) return false;
      target = { ...parsed, onPress };
      down.clear();
      if (!registered) registered = register(RIDEV_INPUTSINK, hwnd);
      return registered;
    },
    stop() {
      target = null;
      down.clear();
      if (registered) register(RIDEV_REMOVE, 0n);
      registered = false;
    },
  };
}

module.exports = { createKeyboard };
