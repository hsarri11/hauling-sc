// Empaqueta la web en un solo archivo HTML (scripts incrustados).
//   dist/hauling-sc.html -> documento completo: se abre con doble clic, ideal para pasarlo a amigos
//   dist/artifact.html   -> la misma página sin <html>/<head>/<body>, para publicarla como Artifact de Claude
//   www/index.html       -> la página que empaquetan la app Android (Capacitor) y la de escritorio (Electron)
// Las tres quitan el manifiesto PWA y los iconos: solo tienen sentido en la web alojada (index.html).
// También copia la versión de package.json a la página (APP_VERSION) y al APK (build.gradle).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.writeFileSync(path.join(ROOT, f), s); };
const { version } = JSON.parse(read('package.json'));

const full = read('index.html')
  .replace(/<script src="([^"]+)"><\/script>/g, (_, src) => {
    let js = read(src);
    if (src === 'app.js') js = `globalThis.APP_VERSION = ${JSON.stringify(version)};\n${js}`;
    return `<script>\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`;
  })
  .replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\s*/g, '');

const fragment = full
  .replace(/<!doctype html>\s*/i, '')
  .replace(/<\/?html[^>]*>\s*/gi, '')
  .replace(/<\/?head>\s*/gi, '')
  .replace(/<\/?body>\s*/gi, '')
  .replace(/<meta charset="utf-8">\s*/i, '')
  .replace(/<meta name="viewport"[^>]*>\s*/i, '')
  .replace(/<meta name="theme-color"[^>]*>\s*/i, '');

write('dist/hauling-sc.html', full);
write('dist/artifact.html', fragment);
write('www/index.html', full);

// Versión del APK: versionName = versión de package.json; versionCode = MAYOR*10000 + MENOR*100 + PARCHE
const gradle = 'android/app/build.gradle';
if (fs.existsSync(path.join(ROOT, gradle))) {
  const [a, b, c] = version.split('.').map(Number);
  write(gradle, read(gradle)
    .replace(/versionCode \d+/, `versionCode ${a * 10000 + b * 100 + c}`)
    .replace(/versionName "[^"]*"/, `versionName "${version}"`));
}
console.log(`OK v${version}: dist/hauling-sc.html, dist/artifact.html y www/index.html`, Math.round(full.length / 1024), 'KB');
