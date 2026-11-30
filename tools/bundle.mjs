// Empaqueta la web en un solo archivo HTML (scripts incrustados).
//   dist/ruta-de-carga.html -> documento completo: se abre con doble clic, ideal para pasarlo a amigos
//   dist/artifact.html      -> la misma página sin <html>/<head>/<body>, para publicarla como Artifact de Claude
//   www/index.html          -> la página que empaqueta la app Android (Capacitor)
// Las tres quitan el manifiesto PWA y los iconos: solo tienen sentido en la web alojada (index.html).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.writeFileSync(path.join(ROOT, f), s); };

const full = read('index.html')
  .replace(/<script src="([^"]+)"><\/script>/g, (_, src) => `<script>\n${read(src).replace(/<\/script/gi, '<\\/script')}\n</script>`)
  .replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\s*/g, '');

const fragment = full
  .replace(/<!doctype html>\s*/i, '')
  .replace(/<\/?html[^>]*>\s*/gi, '')
  .replace(/<\/?head>\s*/gi, '')
  .replace(/<\/?body>\s*/gi, '')
  .replace(/<meta charset="utf-8">\s*/i, '')
  .replace(/<meta name="viewport"[^>]*>\s*/i, '')
  .replace(/<meta name="theme-color"[^>]*>\s*/i, '');

write('dist/ruta-de-carga.html', full);
write('dist/artifact.html', fragment);
write('www/index.html', full);
console.log('OK dist/ruta-de-carga.html, dist/artifact.html y www/index.html', Math.round(full.length / 1024), 'KB');
