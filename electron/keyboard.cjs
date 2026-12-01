// Lectura de la tecla de la ventana superpuesta con Raw Input en modo «sink».
//
// Por qué no globalShortcut (RegisterHotKey): Star Citizen desactiva los atajos globales de Windows
// mientras tiene el foco, así que la tecla nunca llegaba a la app. Raw Input con RIDEV_INPUTSINK hace que
// Windows entregue a esta app una copia de las pulsaciones aunque esté en segundo plano. No usa ganchos,
// no toca el juego y no depende del modo de pantalla (ventana, sin bordes o pantalla completa).
// La tecla no se «consume»: el juego también la recibe.
//
// Una tecla se guarda como { key, mods, label }: código virtual de Windows de la tecla principal,
// modificadores que tienen que estar pulsados (exactamente esos) y el nombre para mostrar.
const koffi = require('koffi');
const { log } = require('./log.cjs');

const user32 = koffi.load('user32.dll');
const RAWINPUTDEVICE = koffi.struct('RAWINPUTDEVICE', {
  usUsagePage: 'uint16',
  usUsage: 'uint16',
  dwFlags: 'uint32',
  hwndTarget: 'uintptr_t',
});
const RegisterRawInputDevices = user32.func('bool __stdcall RegisterRawInputDevices(const RAWINPUTDEVICE *devices, uint32 count, uint32 size)');
const GetRawInputData = user32.func('uint32 __stdcall GetRawInputData(uintptr_t hRawInput, uint32 command, _Out_ uint8_t *data, _Inout_ uint32 *size, uint32 headerSize)');
const GetKeyNameTextW = user32.func('int __stdcall GetKeyNameTextW(int32 lParam, _Out_ uint16_t *buffer, int size)');

const WM_INPUT = 0x00ff;
const RID_INPUT = 0x10000003;
const RIM_TYPEKEYBOARD = 1;
const RIDEV_REMOVE = 0x1;
const RIDEV_INPUTSINK = 0x100;
const RI_KEY_BREAK = 0x1; // tecla soltada
const RI_KEY_E0 = 0x2; // tecla extendida (flechas, Insert, Ctrl derecho…)
const RI_KEY_E1 = 0x4; // prefijo E1: solo lo usa la tecla Pausa
const VK_PAUSE = 0x13;
const HEADER = 24; // RAWINPUTHEADER en Windows de 64 bits
const VK_ESCAPE = 0x1b;

// Modificadores: se unifican izquierda y derecha. Valor = nombre para mostrar.
const MODS = { 0x11: 'Ctrl', 0x12: 'Alt', 0x10: 'Mayús', 0x5b: 'Win' };
const MOD_ALIAS = { 0xa0: 0x10, 0xa1: 0x10, 0xa2: 0x11, 0xa3: 0x11, 0xa4: 0x12, 0xa5: 0x12, 0x5c: 0x5b };
const normalize = (vk) => MOD_ALIAS[vk] || vk;
const isMod = (vk) => vk in MODS;
const MOD_ORDER = [0x11, 0x12, 0x10, 0x5b]; // Ctrl + Alt + Mayús + Win + tecla

// Nombres fijos para las teclas habituales (Windows no nombra algunas, como F13–F24, en todos los teclados).
const NAMES = {
  0x08: 'Retroceso', 0x09: 'Tab', 0x0d: 'Intro', 0x13: 'Pausa', 0x14: 'Bloq Mayús', 0x1b: 'Esc', 0x20: 'Espacio',
  0x21: 'Re Pág', 0x22: 'Av Pág', 0x23: 'Fin', 0x24: 'Inicio', 0x25: 'Flecha izquierda', 0x26: 'Flecha arriba',
  0x27: 'Flecha derecha', 0x28: 'Flecha abajo', 0x2c: 'Impr Pant', 0x2d: 'Insert', 0x2e: 'Supr',
  0x6a: 'Num *', 0x6b: 'Num +', 0x6d: 'Num -', 0x6e: 'Num .', 0x6f: 'Num /', 0x90: 'Bloq Num', 0x91: 'Bloq Despl',
};
for (let i = 0; i < 24; i++) NAMES[0x70 + i] = `F${i + 1}`;
for (let i = 0; i < 10; i++) { NAMES[0x60 + i] = `Num ${i}`; NAMES[0x30 + i] = String(i); }
for (let i = 0; i < 26; i++) NAMES[0x41 + i] = String.fromCharCode(65 + i);

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());
function keyName(makeCode, extended, vk) {
  if (NAMES[vk]) return NAMES[vk];
  const buf = Buffer.alloc(128);
  const n = GetKeyNameTextW((makeCode << 16) | (extended ? 1 << 24 : 0), buf, 64);
  const name = n > 0 ? buf.toString('utf16le', 0, n * 2) : '';
  return name ? titleCase(name) : `Tecla ${vk}`;
}
const label = (key, keyLabel, mods) => [...MOD_ORDER.filter((m) => mods.includes(m)).map((m) => MODS[m]), keyLabel].join(' + ');

// Crea el lector sobre una ventana de la app (recibe los mensajes WM_INPUT).
function createKeyboard(win) {
  const hwnd = win.getNativeWindowHandle().readBigUInt64LE(0);
  const down = new Set();
  let targets = []; // [{ id, key, mods }]
  let onPress = null; // recibe el id de la tecla pulsada
  let recorder = null; // función que recibe la tecla grabada (o null si se cancela)
  let registered = false;

  const register = (flags, hwndTarget) =>
    RegisterRawInputDevices({ usUsagePage: 1, usUsage: 6, dwFlags: flags, hwndTarget }, 1, koffi.sizeof(RAWINPUTDEVICE));
  // Si una tecla se suelta justo durante un cambio de ventana, que no se quede «pulsada» para siempre
  // (se ignoraría como repetición y parecería que la app no responde).
  win.on('focus', () => down.clear());
  win.on('blur', () => down.clear());

  const sync = () => {
    const need = Boolean(targets.length || recorder);
    if (need && !registered) {
      registered = register(RIDEV_INPUTSINK, hwnd);
      if (!registered) log('teclado: Windows no ha permitido registrar el teclado (Raw Input)');
    }
    if (!need && registered) { register(RIDEV_REMOVE, 0n); registered = false; down.clear(); }
    return registered;
  };

  win.hookWindowMessage(WM_INPUT, (_wParam, lParam) => {
    if (!targets.length && !recorder) return;
    const handle = lParam.readBigUInt64LE(0);
    const size = [0];
    GetRawInputData(handle, RID_INPUT, null, size, HEADER);
    if (!size[0]) return;
    const buf = Buffer.alloc(size[0]);
    if (GetRawInputData(handle, RID_INPUT, buf, size, HEADER) !== size[0]) return;
    if (buf.readUInt32LE(0) !== RIM_TYPEKEYBOARD) return;
    const makeCode = buf.readUInt16LE(HEADER);
    const flags = buf.readUInt16LE(HEADER + 2);
    let vk = normalize(buf.readUInt16LE(HEADER + 6));
    if (flags & RI_KEY_E1) vk = VK_PAUSE; // Pausa llega con un prefijo especial
    if (vk === 0xff) return; // parte de una secuencia especial del teclado, sin tecla propia
    if (flags & RI_KEY_BREAK) { down.delete(vk); return; }
    if (down.has(vk)) return; // repetición automática al mantener la tecla
    down.add(vk);
    if (isMod(vk)) return;
    const mods = [...down].filter(isMod).sort();

    if (recorder) {
      const done = recorder;
      recorder = null;
      if (vk === VK_ESCAPE && !mods.length) done(null);
      else done({ key: vk, mods, label: label(vk, keyName(makeCode, flags & RI_KEY_E0, vk), mods) });
      sync();
      return;
    }
    // Coincidencia exacta: la tecla y solo los modificadores elegidos.
    const hit = targets.find((t) => vk === t.key && mods.length === t.mods.length && t.mods.every((m) => mods.includes(m)));
    if (hit && onPress) onPress(hit.id);
  });

  return {
    // Escucha a la vez varias teclas guardadas: [{ id, key, mods }]. Devuelve false si Windows no lo permite.
    setKeys(list, callback) {
      targets = (list || []).filter((t) => t && t.key).map((t) => ({ id: t.id, key: t.key, mods: [...(t.mods || [])] }));
      onPress = callback;
      return targets.length ? sync() : (sync(), true);
    },
    stop() {
      targets = [];
      sync();
    },
    // Graba la siguiente tecla o combinación que se pulse. Esc cancela.
    record() {
      return new Promise((resolve) => {
        if (recorder) recorder(null);
        recorder = resolve;
        down.clear();
        if (!sync()) { recorder = null; resolve(null); }
      });
    },
    cancelRecord() {
      if (recorder) { const r = recorder; recorder = null; r(null); sync(); }
    },
  };
}

module.exports = { createKeyboard };
