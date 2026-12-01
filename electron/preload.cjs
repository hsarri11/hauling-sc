// Puente entre la página y la app de escritorio. Solo expone lo necesario para las actualizaciones,
// la ventana superpuesta y los contratos; la página no tiene acceso a Node ni al sistema.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('haulingDesktop', {
  onUpdate(callback) {
    ipcRenderer.on('update', (_event, state) => callback(state));
    ipcRenderer.invoke('update:get').then((state) => { if (state) callback(state); });
  },
  installUpdate() {
    ipcRenderer.send('update:install');
  },
  openLog() {
    ipcRenderer.send('app:open-log');
  },
  overlay: {
    getConfig: () => ipcRenderer.invoke('overlay:get-config'),
    setConfig: (change) => ipcRenderer.invoke('overlay:set-config', change),
    sendInfo: (info, flash) => ipcRenderer.send('overlay:info', { info, flash }),
    onAction(callback) { ipcRenderer.on('overlay:action', (_event, id) => callback(id)); },
    recordKey: (id) => ipcRenderer.invoke('overlay:record-key', id),
    move: (on) => ipcRenderer.invoke('overlay:move', on),
    onConfig(callback) { ipcRenderer.on('overlay:config', (_event, config) => callback(config)); },
  },
  // Contratos aceptados en el juego, leídos del Game.log
  gamelog: {
    get: () => ipcRenderer.invoke('gamelog:get'),
    set: (change) => ipcRenderer.invoke('gamelog:set', change),
    pickDir: () => ipcRenderer.invoke('gamelog:pick-dir'),
    onEvents(callback) { ipcRenderer.on('gamelog:events', (_event, list) => callback(list)); },
    onStatus(callback) { ipcRenderer.on('gamelog:status', (_event, snap) => callback(snap)); },
  },
});
