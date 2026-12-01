// Puente de la ventana superpuesta: recibe lo que tiene que mostrar y el modo mover,
// y avisa del alto que necesita la ruta completa.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayApi', {
  onShow(callback) {
    ipcRenderer.on('overlay:show', (_event, data) => callback(data));
    ipcRenderer.send('overlay:ready');
  },
  onMoveMode(callback) {
    ipcRenderer.on('overlay:move-mode', (_event, on) => callback(on));
  },
  reportHeight(height) {
    ipcRenderer.send('overlay:height', height);
  },
});
