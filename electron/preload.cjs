// Puente entre la página y la app de escritorio. Solo expone lo necesario para las actualizaciones
// y la ventana superpuesta; la página no tiene acceso a Node ni al sistema.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('haulingDesktop', {
  onUpdate(callback) {
    ipcRenderer.on('update', (_event, state) => callback(state));
    ipcRenderer.invoke('update:get').then((state) => { if (state) callback(state); });
  },
  installUpdate() {
    ipcRenderer.send('update:install');
  },
  overlay: {
    getConfig: () => ipcRenderer.invoke('overlay:get-config'),
    setConfig: (change) => ipcRenderer.invoke('overlay:set-config', change),
    sendInfo: (info, flash) => ipcRenderer.send('overlay:info', { info, flash }),
    onAdvance(callback) { ipcRenderer.on('overlay:advance', () => callback()); },
    recordKey: () => ipcRenderer.invoke('overlay:record-key'),
    move: (on) => ipcRenderer.invoke('overlay:move', on),
    onConfig(callback) { ipcRenderer.on('overlay:config', (_event, config) => callback(config)); },
  },
});
