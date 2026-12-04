// Publica una versión nueva de Hauling SC en GitHub (hsarri11/hauling-sc: código y descargas).
//
// Antes de ejecutarlo:
//   1. Sube "version" en package.json (por ejemplo 1.3.0 -> 1.3.1). Las apps instaladas solo se
//      actualizan si la versión publicada es mayor que la suya.
//   2. Escribe las novedades en NOTAS-VERSION.md (es el texto de la página de descarga).
//   3. Haz commit de todo: el script sube el código y crea la versión sobre ese commit.
//   4. Sesión iniciada en GitHub con gh (gh auth login), con la cuenta administradora.
//
// Uso: npm run publicar
// Compila la web, el APK y los .exe, y sube todo a GitHub. El instalador sube también latest.yml,
// que es lo que leen las apps instaladas para actualizarse solas.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'hsarri11/hauling-sc';
const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const tag = `v${version}`;
const LOCAL = process.env.LOCALAPPDATA || '';
const ghLocal = path.join(LOCAL, 'Programs', 'gh', 'bin', 'gh.exe');
const GH = fs.existsSync(ghLocal) ? ghLocal : 'gh';

const run = (cmd, args, opts = {}) => {
  console.log(`\n> ${path.basename(cmd)} ${args.join(' ')}`);
  // En Windows, npx y los .bat necesitan la consola; el resto se lanza directo para que los
  // argumentos con espacios (como el título de la versión) no se partan.
  const shell = process.platform === 'win32' && /(^npx$|\.(bat|cmd)$)/i.test(cmd);
  execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', shell, ...opts });
};
const quiet = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

// 0. No volver a publicar una versión que ya existe
let exists = true;
try { quiet(GH, ['release', 'view', tag, '--repo', REPO]); } catch { exists = false; }
if (exists) {
  console.error(`La versión ${tag} ya está publicada. Sube "version" en package.json antes de publicar.`);
  process.exit(1);
}
// La versión se crea sobre el commit exacto del código: hace falta tenerlo todo guardado y subido
if (quiet('git', ['status', '--porcelain'])) {
  console.error('Hay cambios sin guardar. Haz commit de todo antes de publicar (la versión se crea sobre ese commit).');
  process.exit(1);
}
const token = quiet(GH, ['auth', 'token']);
run('git', ['push', 'origin', 'HEAD:main']);
const commit = quiet('git', ['rev-parse', 'HEAD']);
console.log(`Publicando Hauling SC ${tag} en https://github.com/${REPO}`);

// 1. Pruebas y web
run('node', ['--test', 'test/solver.test.mjs', 'test/gamelog.test.mjs']);
run('node', ['tools/bundle.mjs']);

// 2. APK
run('npx', ['cap', 'sync', 'android']);
const javaHome = path.join(LOCAL, 'Android', 'jdk-21');
run(path.join(ROOT, 'android', 'gradlew.bat'), ['assembleDebug', '--no-daemon', '-q'], {
  cwd: path.join(ROOT, 'android'),
  env: { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: path.join(LOCAL, 'Android', 'Sdk'), PATH: `${path.join(javaHome, 'bin')};${process.env.PATH}` },
});
fs.copyFileSync(path.join(ROOT, 'android/app/build/outputs/apk/debug/app-debug.apk'), path.join(ROOT, 'dist/hauling-sc.apk'));

// 3. Crea la versión en GitHub antes de subir nada. Si la creara electron-builder, el instalador y el
//    portable intentarían crearla a la vez y uno de los dos fallaría.
const notes = fs.existsSync(path.join(ROOT, 'NOTAS-VERSION.md')) ? ['--notes-file', 'NOTAS-VERSION.md'] : ['--notes', ''];
run(GH, ['release', 'create', tag, '--repo', REPO, '--target', commit, '--title', `Hauling SC ${version}`, ...notes]);

// 4. Windows: compila y sube el instalador, el portable y latest.yml (lo que leen las apps para actualizarse)
run('npx', ['electron-builder', '--win', '--publish', 'always'], { env: { ...process.env, GH_TOKEN: token } });

// 5. Añade el APK y la web
run(GH, ['release', 'upload', tag, 'dist/hauling-sc.apk', 'dist/hauling-sc.html', '--repo', REPO, '--clobber']);

console.log(`\nPublicada: https://github.com/${REPO}/releases/tag/${tag}`);
