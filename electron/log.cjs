// Registro de diagnóstico: guarda en userData/diagnostico.log lo que ayuda a investigar fallos
// (arranque, cambios de ventana con su duración, errores de teclado o de actualización).
// Ocupa como mucho ~512 KB: al llenarse, el anterior pasa a diagnostico.old.log.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const MAX = 256 * 1024;
let file = null;

function log(...parts) {
  try {
    if (!file) file = path.join(app.getPath('userData'), 'diagnostico.log');
    const line = `${new Date().toISOString()} ${parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ')}\n`;
    try {
      if (fs.statSync(file).size > MAX) fs.renameSync(file, file.replace(/\.log$/, '.old.log'));
    } catch { /* aún no existe */ }
    fs.appendFileSync(file, line);
  } catch { /* el registro nunca debe romper la app */ }
}

const logPath = () => file || path.join(app.getPath('userData'), 'diagnostico.log');

module.exports = { log, logPath };
