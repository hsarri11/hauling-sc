// Puente de la ventana superpuesta: solo recibe lo que tiene que mostrar.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayApi', {
  onShow(callback) {
    ipcRenderer.on('overlay:show', (_event, data) => callback(data));
    ipcRenderer.send('overlay:ready');
  },
});
