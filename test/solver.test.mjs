// node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../data.js';
import '../solver.js';

const D = globalThis.SC_DATA;
const R = globalThis.SCRoute;
const idx = (name, sys = 'Stanton') => {
  const i = D.locations.findIndex((l) => l.n === name && l.s === sys);
  assert.ok(i >= 0, `no existe ${name}`);
  return i;
};

function brute(cost) {
  const n = cost.length, mid = [...Array(n - 2).keys()].map((x) => x + 1);
  let best = Infinity;
  const perm = (arr, l) => {
    if (l === arr.length) {
      const o = [0, ...arr, n - 1];
      let c = 0;
      for (let i = 0; i + 1 < o.length; i++) c += cost[o[i]][o[i + 1]];
      best = Math.min(best, c);
      return;
    }
    for (let i = l; i < arr.length; i++) {
      [arr[l], arr[i]] = [arr[i], arr[l]];
      perm(arr, l + 1);
      [arr[l], arr[i]] = [arr[i], arr[l]];
    }
  };
  perm(mid, 0);
  return best;
}

test('Held-Karp coincide con fuerza bruta (matrices aleatorias asimétricas)', () => {
  for (let t = 0; t < 40; t++) {
    const n = 2 + (t % 8);
    const cost = [...Array(n)].map((_, i) => [...Array(n)].map((_, j) => (i === j ? 0 : Math.random() * 100)));
    const r = R.bestPath(cost);
    assert.ok(Math.abs(r.cost - brute(cost)) < 1e-9);
    assert.equal(r.order[0], 0);
    assert.equal(r.order.at(-1), n - 1);
    assert.equal(new Set(r.order).size, n);
  }
});

test('distancias coinciden con UEX (Gm redondeados)', () => {
  const router = R.makeRouter(D);
  const gm = (a, b) => router.localKm(idx(a), idx(b)) / 1e6;
  assert.equal(Math.round(gm('Everus Harbor', 'Port Tressler')), 38);
  assert.equal(Math.round(gm('Baijini Point', 'Port Tressler')), 59);
});

test('en la misma superficie se usa el arco, no la recta', () => {
  const router = R.makeRouter(D);
  const surf = D.locations.map((l, i) => ({ l, i })).filter((o) => o.l.sf && D.bodies[o.l.b].n === 'Hurston');
  const [a, b] = [surf[0].i, surf.at(-1).i];
  const la = D.locations[a], lb = D.locations[b];
  const recta = Math.hypot(la.x - lb.x, la.y - lb.y, la.z - lb.z);
  assert.ok(router.localKm(a, b) >= recta);
});

test('ruta entre sistemas pasa por los gateways', () => {
  const r = R.plan(D, { start: idx('Everus Harbor'), end: idx('Ruin Station', 'Pyro'), stops: [] });
  const l = r.best.legs[0];
  assert.equal(l.jumps, 1);
  assert.equal(D.locations[l.segs[0].to].n, 'Pyro Gateway');
  assert.ok(Math.abs(l.km - l.segs.reduce((t, s) => t + s.km, 0)) < 1e-6);
});

test('plan devuelve una ruta no peor que el orden introducido', () => {
  const stops = ['ARC-L1 Wide Forest Station', 'HUR-L1 Green Glade Station', 'MIC-L1 Shallow Frontier Station', 'CRU-L1 Ambitious Dream Station'].map((n) => idx(n));
  const r = R.plan(D, { start: idx('Everus Harbor'), end: idx('Port Tressler'), stops });
  assert.equal(r.best.stops.length, 6);
  assert.ok(r.best.total.km <= r.asEntered.total.km + 1e-6);
});

test('ida y vuelta al mismo sitio', () => {
  const s = idx('Everus Harbor');
  const r = R.plan(D, { start: s, end: s, stops: [idx('Port Tressler')] });
  assert.equal(r.best.legs.length, 2);
  assert.ok(Math.abs(r.best.legs[0].km - r.best.legs[1].km) < 1);
});
