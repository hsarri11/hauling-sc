// Puente entre la página y la app de escritorio. Solo expone lo necesario para las actualizaciones;
// la página no tiene acceso a Node ni al sistema.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('haulingDesktop', {
  onUpdate(callback) {
    ipcRenderer.on('update', (_event, state) => callback(state));
    ipcRenderer.invoke('update:get').then((state) => { if (state) callback(state); });
  },
  installUpdate() {
    ipcRenderer.send('update:install');
  },
});
