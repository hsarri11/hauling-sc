// Contratos del juego: lee los contratos aceptados (y cómo terminan) del Game.log de Star Citizen.
//
// Solo lee el archivo de texto que el juego ya escribe en disco; no toca el proceso del juego ni su memoria.
// Cada segundo mira si el archivo ha crecido y lee solo lo nuevo; lo abre en modo compartido (así lo hace
// Node en Windows) y lo cierra enseguida, de modo que el juego puede seguir escribiéndolo y rotándolo.
// Al abrir el juego, Game.log empieza de cero (el anterior pasa a logbackups): se detecta y se vuelve a leer.
// Configuración en userData/gamelog.json: { enabled, dir } (dir null = buscar la carpeta LIVE sola).
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const { app, ipcMain, dialog } = require('electron');
const { log } = require('./log.cjs');
const { parseLine } = require('./gamelog-parse.cjs');

const POLL_MS = 1000;
const CHUNK = 4 * 1024 * 1024; // lectura por trozos: un Game.log largo no bloquea la app
const MAX_PARTIAL = 1024 * 1024; // una línea sin terminar nunca debería ser tan larga
const CANDIDATES = [
  'C:\\RSI\\StarCitizen\\LIVE',
  'C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE',
  'D:\\RSI\\StarCitizen\\LIVE',
  'D:\\Roberts Space Industries\\StarCitizen\\LIVE',
  'E:\\RSI\\StarCitizen\\LIVE',
];
const hasLog = (dir) => { try { return fs.statSync(path.join(dir, 'Game.log')).isFile(); } catch { return false; } };

function setupGameLog(getWin) {
  const cfgFile = path.join(app.getPath('userData'), 'gamelog.json');
  let cfg = { enabled: true, dir: null };
  try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(cfgFile, 'utf8')) }; } catch { /* primera vez */ }
  const saveCfg = () => {
    try {
      fs.writeFileSync(`${cfgFile}.tmp`, JSON.stringify(cfg, null, 2));
      fs.renameSync(`${cfgFile}.tmp`, cfgFile);
    } catch (e) { log('game.log: no se pudo guardar la configuración', e && e.message); }
  };
  const liveDir = () => cfg.dir || CANDIDATES.find(hasLog) || CANDIDATES[0];

  const missions = new Map(); // id → { id, title, time, result } de la sesión actual del juego
  let timer = null;
  let busy = false;
  let offset = 0;
  let ident = ''; // identifica el archivo: cambia cuando el juego empieza un Game.log nuevo
  let partial = Buffer.alloc(0);
  let status = 'off'; // 'off' | 'missing' | 'reading'

  const send = (channel, data) => {
    const w = getWin();
    if (w && !w.isDestroyed()) w.webContents.send(channel, data);
  };
  const snapshot = () => ({ enabled: cfg.enabled, dir: liveDir(), custom: Boolean(cfg.dir), status, missions: [...missions.values()] });
  const setStatus = (s) => {
    if (s === status) return;
    status = s;
    log(`game.log: ${s === 'reading' ? 'leyendo' : s === 'missing' ? 'no encontrado' : 'desactivado'} (${liveDir()})`);
    send('gamelog:status', snapshot());
  };
  const resetFile = () => { offset = 0; ident = ''; partial = Buffer.alloc(0); missions.clear(); };

  function apply(ev, out) {
    if (ev.type === 'accepted') {
      if (missions.has(ev.id)) return;
      const m = { id: ev.id, title: ev.title, time: ev.time, result: null };
      missions.set(ev.id, m);
      out.push(m);
    } else {
      const m = missions.get(ev.id);
      if (m && m.result !== ev.result) { m.result = ev.result; out.push({ ...m }); }
    }
  }

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const file = path.join(liveDir(), 'Game.log');
      let st;
      try { st = await fsp.stat(file); } catch { setStatus('missing'); return; }
      const id = `${st.ino}:${st.birthtimeMs}`;
      if (id !== ident || st.size < offset) { resetFile(); ident = id; } // sesión nueva del juego
      setStatus('reading');
      if (st.size === offset) return;
      const out = [];
      const fh = await fsp.open(file, 'r');
      try {
        while (offset < st.size) {
          const len = Math.min(CHUNK, st.size - offset);
          const buf = Buffer.alloc(len);
          const { bytesRead } = await fh.read(buf, 0, len, offset);
          if (!bytesRead) break;
          offset += bytesRead;
          const data = partial.length ? Buffer.concat([partial, buf.subarray(0, bytesRead)]) : buf.subarray(0, bytesRead);
          const cut = data.lastIndexOf(10); // solo líneas completas; el resto espera al siguiente trozo
          if (cut < 0) { partial = data.length > MAX_PARTIAL ? Buffer.alloc(0) : Buffer.from(data); continue; }
          partial = Buffer.from(data.subarray(cut + 1));
          for (const line of data.subarray(0, cut).toString('utf8').split('\n')) {
            const ev = parseLine(line);
            if (ev) apply(ev, out);
          }
        }
      } finally {
        await fh.close();
      }
      if (out.length) send('gamelog:events', out);
    } catch (e) {
      log('game.log: error al leer', e && e.message);
    } finally {
      busy = false;
    }
  }

  // Devuelve la primera lectura, para que quien la llame reciba ya el estado real
  function start() {
    stop();
    resetFile();
    if (!cfg.enabled) { setStatus('off'); return Promise.resolve(); }
    timer = setInterval(tick, POLL_MS);
    return tick();
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  ipcMain.handle('gamelog:get', () => snapshot());
  ipcMain.handle('gamelog:set', async (_e, change) => {
    if (change && typeof change.enabled === 'boolean' && change.enabled !== cfg.enabled) {
      cfg.enabled = change.enabled;
      saveCfg();
      await start();
    }
    return snapshot();
  });
  // Elegir la carpeta LIVE (la que contiene Game.log). Si eligen la de StarCitizen, se busca LIVE dentro.
  ipcMain.handle('gamelog:pick-dir', async () => {
    const win = getWin();
    const res = await dialog.showOpenDialog(win, {
      title: 'Carpeta LIVE de Star Citizen (la que contiene Game.log)',
      defaultPath: liveDir(),
      properties: ['openDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return snapshot();
    let dir = res.filePaths[0];
    if (!hasLog(dir) && hasLog(path.join(dir, 'LIVE'))) dir = path.join(dir, 'LIVE');
    cfg.dir = dir;
    saveCfg();
    await start();
    return snapshot();
  });

  return { start, stop };
}

module.exports = { setupGameLog };
