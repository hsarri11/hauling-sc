// Genera data.js a partir de los datos extraídos del juego por scunpacked-data
// (https://github.com/StarCitizenWiki/scunpacked-data).
//
// Uso:
//   node tools/build-data.mjs              -> descarga los datos de GitHub
//   node tools/build-data.mjs <carpeta>    -> usa starmap_positions.json de esa carpeta
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/';
const cacheDir = process.argv[2];

async function load(name) {
  if (cacheDir) return JSON.parse(fs.readFileSync(path.join(cacheDir, name), 'utf8'));
  console.log('Descargando', name, '...');
  const r = await fetch(BASE + name);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r.json();
}

const SYSTEMS = { stanton: 'Stanton', pyro: 'Pyro', nyx: 'Nyx' };
const KM = 1000;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const median = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

// ---------- Ubicaciones ----------
const pos = await load('starmap_positions.json');
const ents = pos.entities.filter((e) => SYSTEMS[e.system]);
const byUuid = new Map(ents.map((e) => [e.uuid, e]));

// Planetas y lunas. El radio se estima con la distancia mediana de sus puestos en superficie.
const bodyList = ents.filter((e) => (e.type === 'Planet' || e.type === 'Moon') && !e.hidden);
const bodyIdx = new Map();
const bodies = bodyList.map((b, i) => {
  bodyIdx.set(b.uuid, i);
  const surf = ents
    .filter((c) => c.parent_uuid === b.uuid && (c.type === 'Outpost' || c.type === 'LandingZone'))
    .map((c) => dist(c, b));
  const parent = byUuid.get(b.parent_uuid);
  return {
    n: b.name,
    s: SYSTEMS[b.system],
    k: b.type === 'Planet' ? 'planeta' : 'luna',
    of: b.type === 'Moon' && parent ? parent.name : undefined,
    x: Math.round(b.x / KM), y: Math.round(b.y / KM), z: Math.round(b.z / KM),
    r: surf.length ? Math.round(median(surf) / KM) : 0,
  };
});

const CATEGORY = {
  Manmade: 'estacion',
  Manmade_VisibleOnInteraction: 'estacion',
  LandingZone: 'ciudad',
  Outpost: 'puesto',
};
const SKIP = /^(Comm Array|jumppoint|UGF_)/i;

const locations = [];
for (const e of ents) {
  let cat = CATEGORY[e.type];
  if (!cat || e.hidden || SKIP.test(e.name)) continue;
  if (/Gateway$/.test(e.name)) cat = 'gateway';
  else if (/-L\d/.test(e.name)) cat = 'lagrange';
  const parent = byUuid.get(e.parent_uuid);
  const bi = parent ? bodyIdx.get(parent.uuid) : undefined;
  const loc = {
    n: e.name,
    s: SYSTEMS[e.system],
    c: cat,
    x: Math.round(e.x / KM), y: Math.round(e.y / KM), z: Math.round(e.z / KM),
  };
  if (bi !== undefined) {
    loc.b = bi; // cuerpo al que pertenece
    const body = bodies[bi];
    // En superficie si está a la altura del radio estimado (con margen por el relieve)
    if (body.r && dist(e, parent) / KM <= body.r * 1.03 + 5) loc.sf = 1;
  }
  locations.push(loc);
}
// Quitar duplicados exactos (mismo nombre y misma posición)
const seen = new Set();
const uniqueLocs = locations.filter((l) => {
  const key = `${l.n}|${l.x}|${l.y}|${l.z}`;
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}).sort((a, b) => a.s.localeCompare(b.s) || a.n.localeCompare(b.n));

// Saltos entre sistemas: el gateway "<Y> Gateway" del sistema X conecta con "<X> Gateway" del sistema Y.
const gw = (sys, other) => uniqueLocs.findIndex((l) => l.s === sys && l.n === `${other} Gateway`);
const jumps = [];
const names = Object.values(SYSTEMS);
for (let i = 0; i < names.length; i++) {
  for (let j = i + 1; j < names.length; j++) {
    const a = gw(names[i], names[j]);
    const b = gw(names[j], names[i]);
    if (a >= 0 && b >= 0) jumps.push([a, b]);
  }
}

const out = {
  generated: new Date().toISOString().slice(0, 10),
  source: 'scunpacked-data (StarCitizenWiki)',
  bodies,
  locations: uniqueLocs,
  jumps,
};
const file = path.join(ROOT, 'data.js');
fs.writeFileSync(
  file,
  '// Generado por tools/build-data.mjs - no editar a mano\nglobalThis.SC_DATA = ' + JSON.stringify(out) + ';\n',
);
const bySys = {};
uniqueLocs.forEach((l) => (bySys[l.s] = (bySys[l.s] || 0) + 1));
console.log(`OK ${file}: ${uniqueLocs.length} ubicaciones`, bySys, `| ${bodies.length} cuerpos | ${jumps.length} saltos`);
