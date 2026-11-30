// Cálculo de distancias y de la ruta más corta. Funciona en el navegador y en Node.
// Solo usa distancias: la ruta más corta es la que menos combustible cuántico gasta
// con cualquier nave y motor.
(function () {
  const MAX_STOPS = 15; // Held-Karp es exacto pero crece como 2^n

  const sq = (v) => v * v;
  const straight = (a, b) => Math.sqrt(sq(a.x - b.x) + sq(a.y - b.y) + sq(a.z - b.z));

  function makeRouter(D) {
    // Sistema -> lista de { gw: índice del gateway en este sistema, to: sistema destino, exit: índice del gateway de llegada }
    const links = {};
    for (const [a, b] of D.jumps) {
      const la = D.locations[a], lb = D.locations[b];
      (links[la.s] ||= []).push({ gw: a, to: lb.s, exit: b });
      (links[lb.s] ||= []).push({ gw: b, to: la.s, exit: a });
    }

    // Distancia dentro del mismo sistema (km). Entre dos puntos de la superficie del mismo
    // cuerpo se usa el arco sobre la superficie en lugar de la línea recta que lo atraviesa.
    function localKm(i, j) {
      const a = D.locations[i], b = D.locations[j];
      const d = straight(a, b);
      if (a.sf && b.sf && a.b === b.b) {
        const body = D.bodies[a.b];
        const ra = straight(a, body), rb = straight(b, body);
        const r = (ra + rb) / 2;
        const cos = Math.min(1, Math.max(-1, (ra * ra + rb * rb - d * d) / (2 * ra * rb)));
        return r * Math.acos(cos) + Math.abs(ra - rb);
      }
      return d;
    }

    // Tramos de viaje cuántico entre dos ubicaciones, cruzando sistemas si hace falta (BFS por saltos).
    function segments(i, j) {
      const A = D.locations[i], B = D.locations[j];
      if (A.s === B.s) return [{ from: i, to: j, km: localKm(i, j) }];
      let best = null;
      // Hay pocos sistemas: probar todas las cadenas de saltos sin repetir sistema.
      (function walk(sys, at, segs, visited) {
        if (sys === B.s) {
          const all = [...segs, { from: at, to: j, km: localKm(at, j) }];
          const km = all.reduce((t, s) => t + s.km, 0);
          if (!best || all.length - 1 < best.jumps || (all.length - 1 === best.jumps && km < best.km)) {
            best = { segs: all, km, jumps: all.length - 1 };
          }
          return;
        }
        for (const l of links[sys] || []) {
          if (visited.has(l.to)) continue;
          visited.add(l.to);
          walk(l.to, l.exit, [...segs, { from: at, to: l.gw, km: localKm(at, l.gw), jump: true }], visited);
          visited.delete(l.to);
        }
      })(A.s, i, [], new Set([A.s]));
      return best ? best.segs : null;
    }

    return { localKm, segments };
  }

  // Información completa de un tramo de la ruta.
  function leg(router, i, j) {
    const segs = router.segments(i, j);
    if (!segs) return null;
    const km = segs.reduce((t, s) => t + s.km, 0);
    const jumps = segs.filter((s) => s.jump).length;
    return { from: i, to: j, km, jumps, segs };
  }

  // Held-Karp: camino de coste mínimo que empieza en el nodo 0, termina en el nodo n-1
  // y pasa una vez por todos los nodos intermedios. cost[i][j] es una matriz n x n.
  function bestPath(cost) {
    const n = cost.length;
    const k = n - 2; // paradas intermedias
    if (k <= 0) return { order: [...Array(n).keys()], cost: n === 2 ? cost[0][1] : 0 };
    const full = 1 << k;
    const dp = new Float64Array(full * k).fill(Infinity);
    const parent = new Int32Array(full * k).fill(-1);
    for (let s = 0; s < k; s++) dp[(1 << s) * k + s] = cost[0][s + 1];
    for (let mask = 1; mask < full; mask++) {
      for (let last = 0; last < k; last++) {
        const cur = dp[mask * k + last];
        if (!(mask & (1 << last)) || cur === Infinity) continue;
        for (let nx = 0; nx < k; nx++) {
          if (mask & (1 << nx)) continue;
          const m2 = mask | (1 << nx);
          const c = cur + cost[last + 1][nx + 1];
          if (c < dp[m2 * k + nx]) { dp[m2 * k + nx] = c; parent[m2 * k + nx] = last; }
        }
      }
    }
    let bestLast = -1, best = Infinity;
    for (let last = 0; last < k; last++) {
      const c = dp[(full - 1) * k + last] + cost[last + 1][n - 1];
      if (c < best) { best = c; bestLast = last; }
    }
    const order = [n - 1];
    let mask = full - 1, last = bestLast;
    while (last !== -1) {
      order.push(last + 1);
      const p = parent[mask * k + last];
      mask &= ~(1 << last);
      last = p;
    }
    order.push(0);
    return { order: order.reverse(), cost: best };
  }

  // Calcula la ruta más corta.
  //   start, end: índices de ubicación; stops: índices de las paradas intermedias
  function plan(D, { start, end, stops }) {
    const uniq = [...new Set(stops)].filter((s) => s !== start && s !== end);
    if (uniq.length > MAX_STOPS) throw new Error(`Máximo ${MAX_STOPS} paradas intermedias.`);
    const router = makeRouter(D);
    const nodes = [start, ...uniq, end];
    const n = nodes.length;
    const zero = (a) => ({ from: a, to: a, km: 0, jumps: 0, segs: [] });
    const legs = nodes.map((a) => nodes.map((b) => (a === b ? zero(a) : leg(router, a, b))));
    const cost = legs.map((row, i) => row.map((l, j) => (i === j ? 0 : l ? l.km : Infinity)));
    const { order, cost: c } = bestPath(cost);
    if (!isFinite(c)) throw new Error('No hay forma de unir alguna de las ubicaciones.');

    const summarize = (ord) => {
      const ls = [];
      for (let i = 0; i + 1 < ord.length; i++) ls.push(legs[ord[i]][ord[i + 1]]);
      const tot = ls.reduce((t, l) => ({ km: t.km + l.km, jumps: t.jumps + l.jumps }), { km: 0, jumps: 0 });
      return { stops: ord.map((x) => nodes[x]), legs: ls, total: tot };
    };
    return {
      best: summarize(order),
      asEntered: summarize([...Array(n).keys()]),
    };
  }

  globalThis.SCRoute = { plan, bestPath, makeRouter, MAX_STOPS };
})();
