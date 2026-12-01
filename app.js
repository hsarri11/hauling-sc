(function () {
  const D = globalThis.SC_DATA, R = globalThis.SCRoute;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const KEY = 'ruta-de-carga-v1';

  // ---------- Etiquetas y búsqueda ----------
  const where = (l) => {
    if (l.b === undefined) return l.s;
    const b = D.bodies[l.b];
    return `${b.n}${b.of ? ' (' + b.of + ')' : ''} · ${l.s}`;
  };
  const labels = D.locations.map((l) => `${l.n} — ${where(l)}`);
  const byLabel = new Map(labels.map((t, i) => [t.toLowerCase(), i]));
  function findLoc(text) {
    const t = text.trim().toLowerCase();
    if (!t) return null;
    if (byLabel.has(t)) return byLabel.get(t);
    const exact = D.locations.map((l, i) => [l.n.toLowerCase(), i]).filter(([n]) => n === t);
    if (exact.length) return (exact.find(([, i]) => D.locations[i].s === 'Stanton') || exact[0])[1];
    const part = labels.map((x, i) => [x.toLowerCase(), i]).filter(([x]) => x.includes(t));
    return part.length === 1 ? part[0][1] : -1;
  }
  // Búsqueda tolerante: sin tildes, palabras en cualquier orden, prioriza coincidencias al inicio del nombre.
  const CAT = { estacion: 'Estación', lagrange: 'Estación Lagrange', ciudad: 'Ciudad', puesto: 'Puesto', gateway: 'Gateway' };
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const hay = D.locations.map((l, i) => norm(`${labels[i]} ${CAT[l.c]}`));
  const nameN = D.locations.map((l) => norm(l.n));
  function search(text, limit = 40) {
    const words = norm(text).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const res = [];
    for (let i = 0; i < hay.length; i++) {
      if (!words.every((w) => hay[i].includes(w))) continue;
      const n = nameN[i], w = words[0];
      const score = n.startsWith(w) ? 0 : n.split(/[\s-]+/).some((p) => p.startsWith(w)) ? 1 : n.includes(w) ? 2 : 3;
      res.push([score, i]);
    }
    res.sort((a, b) => a[0] - b[0] || D.locations[a[1]].n.localeCompare(D.locations[b[1]].n));
    return res.slice(0, limit).map((r) => r[1]);
  }

  // ---------- Formato ----------
  const fmtDist = (km) => (km >= 1e6 ? (km / 1e6).toFixed(2) + ' Gm' : km >= 1e3 ? (km / 1e3).toFixed(1) + ' Mm' : Math.round(km) + ' km');
  const name = (i) => D.locations[i].n;

  // ---------- Estado ----------
  const state = { start: null, end: null, stops: [], done: new Set() };
  // Ventana superpuesta (solo app de escritorio)
  const desk = window.haulingDesktop || null;
  let routeDone = false; // entrega marcada con la tecla de la superposición
  let pendingFlash = false; // el próximo envío a la superposición lleva el destello verde
  let lastCompleted = ''; // nombre de la parada que se acaba de marcar
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        start: state.start === null ? null : labels[state.start],
        end: state.end === null ? null : labels[state.end],
        stops: state.stops.map((i) => labels[i]),
        done: [...state.done].map((i) => labels[i]),
      }));
    } catch (e) { /* sin almacenamiento: no pasa nada */ }
  }
  function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    const pick = (v) => { const i = v ? findLoc(v) : null; return i === null || i < 0 ? null : i; };
    if (!s) return; // primera vez: planificador vacío
    state.start = pick(s.start);
    state.end = pick(s.end);
    state.stops = (s.stops || []).map(pick).filter((i) => i !== null);
    state.done = new Set((s.done || []).map(pick).filter((i) => i !== null && state.stops.includes(i)));
  }

  // ---------- Formulario ----------
  function fillLists() {
    const ver = globalThis.APP_VERSION ? `Hauling SC ${esc(globalThis.APP_VERSION)}<br>` : '';
    $('src').innerHTML = `${ver}Datos del juego: ${esc(D.source)}<br>${D.locations.length} ubicaciones · ${esc(D.generated)}`;
  }
  function showErr(id, msg) { const el = $(id); el.hidden = !msg; el.textContent = msg || ''; }

  // Desplegable de sugerencias propio: el <datalist> nativo funciona mal en móviles y en la app Android.
  function combo(input, onPick) {
    const list = document.createElement('ul');
    list.className = 'menu';
    list.id = input.id + '-menu';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    input.after(list);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'false');
    let items = [], active = -1;
    const close = () => {
      list.hidden = true; active = -1;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    };
    const setActive = (n) => {
      active = n;
      [...list.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === n)));
      if (n >= 0) { input.setAttribute('aria-activedescendant', list.children[n].id); list.children[n].scrollIntoView({ block: 'nearest' }); }
    };
    const open = () => {
      if (!input.value.trim()) { close(); return; }
      items = search(input.value);
      list.innerHTML = items.length
        ? items.map((i, k) => `<li role="option" id="${list.id}-${k}" data-i="${i}" aria-selected="false"><b>${esc(name(i))}</b><small>${esc(where(D.locations[i]))} · ${CAT[D.locations[i].c]}</small></li>`).join('')
        : '<li class="none" aria-disabled="true">Sin resultados. Prueba con otra palabra del nombre.</li>';
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      setActive(items.length ? 0 : -1);
    };
    const pick = (i) => { close(); onPick(i); };
    input.addEventListener('input', open);
    input.addEventListener('focus', () => { if (!byLabel.has(input.value.trim().toLowerCase())) open(); });
    input.addEventListener('blur', () => setTimeout(close, 150));
    input.addEventListener('keydown', (e) => {
      if (list.hidden) { if (e.key === 'ArrowDown') { open(); e.preventDefault(); } return; }
      if (e.key === 'ArrowDown') { setActive(Math.min(items.length - 1, active + 1)); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { setActive(Math.max(0, active - 1)); e.preventDefault(); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(items[active]); }
      else if (e.key === 'Escape') close();
    });
    list.addEventListener('pointerdown', (e) => e.preventDefault()); // el campo no pierde el foco al tocar
    list.addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (li) pick(+li.dataset.i); });
  }

  function bindLoc(inputId, key) {
    const input = $(inputId);
    combo(input, (i) => {
      input.value = labels[i];
      input.classList.remove('bad');
      showErr(inputId + '-err', '');
      state[key] = i;
      changed();
    });
    input.addEventListener('change', () => {
      const i = findLoc(input.value);
      input.classList.toggle('bad', i === -1);
      showErr(inputId + '-err', i === -1 ? `No encuentro «${input.value.trim()}». Elige una ubicación de la lista.` : '');
      state[key] = i === null || i === -1 ? null : i;
      if (i !== null && i >= 0) input.value = labels[i];
      changed();
    });
  }

  function addStop() {
    const input = $('stop-in');
    const i = findLoc(input.value);
    if (i === null) return;
    if (i === -1) { input.classList.add('bad'); showErr('stop-err', `No encuentro «${input.value.trim()}». Elige una ubicación de la lista.`); return; }
    addStopIdx(i);
  }
  function addStopIdx(i) {
    const input = $('stop-in');
    input.classList.remove('bad');
    if (state.stops.includes(i)) { showErr('stop-err', `${name(i)} ya está en la lista.`); return; }
    if (state.stops.length >= R.MAX_STOPS) { showErr('stop-err', `Máximo ${R.MAX_STOPS} paradas.`); return; }
    showErr('stop-err', '');
    state.stops.push(i);
    input.value = '';
    changed();
  }

  function renderForm() {
    for (const k of ['start', 'end']) if (document.activeElement !== $(k)) $(k).value = state[k] === null ? '' : labels[state[k]];
    $('stops').innerHTML = state.stops.map((i, n) => `<li><span>${esc(name(i))} <small>${esc(where(D.locations[i]))}</small></span><button type="button" data-rm="${n}" aria-label="Quitar ${esc(name(i))}">×</button></li>`).join('');
    $('stops-hint').textContent = state.stops.length ? `${state.stops.length} de ${R.MAX_STOPS} paradas. El orden en que las añades da igual.` : 'Sin paradas: ruta directa de origen a destino.';
    $('stop-add').disabled = state.stops.length >= R.MAX_STOPS;
  }

  // ---------- Resultado ----------
  let lastPlan = null;
  function renderResult() {
    const out = $('result');
    lastPlan = null;
    $('maps-panel').hidden = true;
    updateBar();
    if (state.start === null || state.end === null) {
      out.innerHTML = `<p class="empty">Escribe el origen, añade las paradas de recogida y elige el destino. La ruta más corta aparecerá aquí.</p>`;
      syncOverlay();
      return;
    }
    let plan;
    try {
      plan = R.plan(D, { start: state.start, end: state.end, stops: state.stops });
    } catch (e) {
      out.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
      syncOverlay();
      return;
    }
    lastPlan = plan;
    const b = plan.best, a = plan.asEntered;
    for (const i of state.done) if (!b.stops.slice(1, -1).includes(i)) state.done.delete(i);
    const saved = a.total.km - b.total.km;
    const savedTxt = saved > 1000 ? fmtDist(saved) : '0';
    const savedSub = saved > 1000
      ? `${((saved / a.total.km) * 100).toFixed(0)} % menos que en el orden en que las añadiste`
      : state.stops.length > 1 ? 'Tu orden ya era el óptimo' : 'Sin paradas que reordenar';
    const longest = Math.max(...b.legs.map((l) => l.km));

    const tiles = `
      <div class="tiles">
        <div class="tile"><div class="k">Distancia total</div><div class="v">${fmtDist(b.total.km)}</div><div class="s">${b.legs.length} tramo${b.legs.length > 1 ? 's' : ''}${b.total.jumps ? ` · ${b.total.jumps} salto${b.total.jumps > 1 ? 's' : ''} de sistema` : ''}</div></div>
        <div class="tile"><div class="k">Tramo más largo</div><div class="v">${fmtDist(longest)}</div><div class="s">Comprueba que te llega el combustible</div></div>
        <div class="tile save"><div class="k">Ahorro</div><div class="v">${savedTxt}</div><div class="s">${savedSub}</div></div>
      </div>`;

    // Itinerario: paradas numeradas y, entre ellas, la distancia de cada tramo.
    const rows = [];
    b.stops.forEach((loc, n) => {
      const first = n === 0, last = n === b.stops.length - 1;
      const pickup = !first && !last, done = pickup && state.done.has(loc);
      const role = first ? '<span class="chip">Origen</span>'
        : last ? '<span class="chip drop">Entrega</span>'
        : `<button type="button" class="tick" data-done="${loc}" aria-pressed="${done}" aria-label="Recogida en ${esc(name(loc))}: marcar como hecha"><span class="box" aria-hidden="true"></span>Recogida</button>`;
      rows.push(`<li class="stop${first ? ' first' : ''}${last ? ' last' : ''}${done ? ' done' : ''}"><span class="num">${n + 1}</span><div><div class="nm">${esc(name(loc))}</div><div class="wh">${esc(where(D.locations[loc]))}</div></div>${role}</li>`);
      if (last) return;
      const l = b.legs[n];
      let note = '';
      if (l.jumps) {
        const via = l.segs.filter((s) => s.jump).map((s) => `${name(s.to)} (${D.locations[s.to].s})`).join(', ');
        note = `<span class="note">Salto entre sistemas vía ${esc(via)}.</span>`;
      }
      rows.push(`<li class="leg"><span class="rail" aria-hidden="true"></span><div class="data"><span><b>${fmtDist(l.km)}</b></span>${note}</div></li>`);
    });

    out.innerHTML = `${tiles}
      <p class="progress" id="progress" aria-live="polite" hidden></p>
      <ol class="itin" aria-label="Itinerario">${rows.join('')}</ol>
      <div class="actions"><button type="button" class="primary" id="copy">Copiar ruta</button><button type="button" id="save-route">Guardar</button><span class="hint" id="copy-msg" style="margin:0">Para Discord o para cargarla en otra app.</span></div>
      <textarea id="copy-txt" readonly hidden style="width:100%;min-height:140px;font:13px/1.4 var(--mono)"></textarea>`;
    $('copy').addEventListener('click', copyRoute);
    $('save-route').addEventListener('click', () => openRoutes(true));
    renderProgress();
    updateBar();
    renderMaps(b);
  }

  // Progreso de recogidas (línea sobre el itinerario y barra inferior del móvil).
  function renderProgress() {
    if (!lastPlan) return;
    const b = lastPlan.best;
    const pickups = b.stops.slice(1, -1);
    const done = pickups.filter((i) => state.done.has(i)).length;
    const p = $('progress');
    p.hidden = !pickups.length;
    p.classList.toggle('all', pickups.length > 0 && done === pickups.length);
    p.innerHTML = done === pickups.length
      ? `<span><b>Todas las recogidas hechas.</b> Rumbo a la entrega.</span><button type="button" class="link" id="undone">Desmarcar todas</button>`
      : `<span><b>${done} de ${pickups.length}</b> recogidas hechas</span>${done ? '<button type="button" class="link" id="undone">Desmarcar todas</button>' : ''}`;
    $('mbar-txt').textContent = pickups.length
      ? `${fmtDist(b.total.km)} · ${done}/${pickups.length} recogidas`
      : `${fmtDist(b.total.km)} · directa`;
    syncOverlay();
  }

  // Marca o desmarca una recogida en el sitio, sin recalcular ni mover la página.
  function setDone(i, on) {
    if (on) state.done.add(i); else { state.done.delete(i); routeDone = false; }
    const t = $('result').querySelector(`[data-done="${i}"]`);
    if (t) {
      t.setAttribute('aria-pressed', String(on));
      t.closest('.stop').classList.toggle('done', on);
    }
    save();
    renderProgress();
  }

  // Próxima parada según el orden de la ruta: la primera recogida sin marcar o, si están todas, la entrega.
  function nextStop() {
    if (!lastPlan) return null;
    const b = lastPlan.best, n = b.stops.length;
    const pickups = b.stops.slice(1, -1);
    const pickupsDone = pickups.filter((i) => state.done.has(i)).length;
    for (let k = 1; k < n; k++) {
      const loc = b.stops[k], isEnd = k === n - 1;
      if (!isEnd && state.done.has(loc)) continue;
      if (isEnd && routeDone) return { kind: 'complete', loc, name: name(loc), where: where(D.locations[loc]) };
      return {
        kind: 'next', loc, role: isEnd ? 'Entrega' : 'Recogida',
        name: name(loc), where: where(D.locations[loc]), dist: fmtDist(b.legs[k - 1].km),
        pickupsDone, pickups: pickups.length,
      };
    }
    return null;
  }

  // Lista de paradas para la vista «ruta completa» de la superposición.
  function routeList(next) {
    const b = lastPlan.best, n = b.stops.length;
    return b.stops.map((loc, k) => {
      const isEnd = k === n - 1;
      return {
        name: name(loc),
        role: k === 0 ? 'Origen' : isEnd ? 'Entrega' : 'Recogida',
        dist: k ? fmtDist(b.legs[k - 1].km) : '',
        done: k === 0 || (isEnd ? routeDone : state.done.has(loc)),
        current: Boolean(k > 0 && next && next.kind === 'next' && next.loc === loc),
      };
    });
  }

  // Envía a la superposición la próxima parada (y la ruta completa). pendingFlash: 'done', 'undo' o false.
  function syncOverlay() {
    if (!desk || !desk.overlay) return;
    const info = nextStop();
    if (info) {
      const b = lastPlan.best;
      const pickups = b.stops.slice(1, -1);
      const doneCount = pickups.filter((i) => state.done.has(i)).length;
      info.route = routeList(info);
      info.total = `${fmtDist(b.total.km)} · ${info.kind === 'complete' ? 'completada' : `${doneCount} de ${pickups.length} recogidas`}`;
      if (pendingFlash) info.completed = lastCompleted;
    }
    desk.overlay.sendInfo(info, pendingFlash);
    pendingFlash = false;
  }

  // Tecla «marcar»: la próxima parada queda hecha (destello verde).
  function markNext() {
    const next = nextStop();
    if (!next || next.kind !== 'next') return;
    lastCompleted = next.name;
    pendingFlash = 'done';
    if (next.role === 'Recogida') setDone(next.loc, true); // también envía la próxima parada
    else { routeDone = true; syncOverlay(); }
  }

  // Tecla «deshacer»: desmarca la entrega o, si no, la última recogida hecha según el orden de la ruta (destello ámbar).
  function undoLast() {
    if (!lastPlan) return;
    const b = lastPlan.best;
    if (routeDone) {
      routeDone = false;
      lastCompleted = name(b.stops[b.stops.length - 1]);
      pendingFlash = 'undo';
      syncOverlay();
      return;
    }
    const pickups = b.stops.slice(1, -1);
    for (let k = pickups.length - 1; k >= 0; k--) {
      if (state.done.has(pickups[k])) {
        lastCompleted = name(pickups[k]);
        pendingFlash = 'undo';
        setDone(pickups[k], false);
        return;
      }
    }
  }

  function routeText() {
    const b = lastPlan.best;
    const lines = ['Hauling SC · ruta más corta'];
    b.stops.forEach((loc, n) => {
      const role = n === 0 ? 'Origen' : n === b.stops.length - 1 ? 'Entrega' : state.done.has(loc) ? 'Recogida ✓' : 'Recogida';
      lines.push(`${n + 1}. ${name(loc)} (${where(D.locations[loc])}) · ${role}`);
      if (n < b.legs.length) lines.push(`   ↓ ${fmtDist(b.legs[n].km)}`);
    });
    lines.push(`Total: ${fmtDist(b.total.km)}`);
    // Al pegar este mensaje en «Mis rutas» de otra app (Windows, móvil o web), la ruta se carga sola
    lines.push('', `Para cargarla en Hauling SC: ${encodeRoute()}`);
    return lines.join('\n');
  }
  function copyRoute() {
    const txt = routeText();
    const box = $('copy-txt');
    const msg = $('copy-msg');
    const fallback = () => { box.hidden = false; box.value = txt; box.focus(); box.select(); msg.textContent = 'Selecciónalo y cópialo con Ctrl+C.'; };
    try {
      navigator.clipboard.writeText(txt).then(() => { msg.textContent = 'Ruta copiada.'; }, fallback);
    } catch (e) { fallback(); }
  }

  // Mapa cenital de cada sistema que toca la ruta.
  function renderMaps(best) {
    const paths = {};
    let cur = null, curSys = null;
    for (const leg of best.legs) {
      for (const seg of leg.segs) {
        const sys = D.locations[seg.from].s;
        if (sys !== curSys) { curSys = sys; cur = [seg.from]; (paths[sys] ||= []).push(cur); }
        if (cur[cur.length - 1] !== seg.from) cur.push(seg.from);
        cur.push(seg.to);
        if (seg.jump) curSys = null;
      }
    }
    const systems = Object.keys(paths);
    if (!systems.length) return;
    const S = 400, C = S / 2;
    const html = systems.map((sys) => {
      const planets = D.bodies.filter((b) => b.s === sys && b.k === 'planeta');
      const pts = paths[sys].flat().map((i) => D.locations[i]);
      const maxR = Math.max(...planets.map((p) => Math.hypot(p.x, p.y)), ...pts.map((p) => Math.hypot(p.x, p.y)), 1);
      const k = (C - 34) / maxR;
      const X = (p) => (C + p.x * k).toFixed(1), Y = (p) => (C - p.y * k).toFixed(1);
      const orbits = planets.map((p) => `<circle cx="${C}" cy="${C}" r="${(Math.hypot(p.x, p.y) * k).toFixed(1)}" fill="none" stroke="var(--line)" stroke-width="1"/>`).join('');
      const bodies = planets.map((p) => `<circle cx="${X(p)}" cy="${Y(p)}" r="4" fill="var(--muted)"/><text x="${X(p)}" y="${(Y(p) - 8)}" fill="var(--muted)" font-size="11" text-anchor="middle" font-family="var(--body)">${esc(p.n)}</text>`).join('');
      const lines = paths[sys].map((path) => `<polyline points="${path.map((i) => X(D.locations[i]) + ',' + Y(D.locations[i])).join(' ')}" fill="none" stroke="var(--cyan)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
      const gws = [...new Set(paths[sys].flat())].filter((i) => D.locations[i].c === 'gateway' && !best.stops.includes(i))
        .map((i) => { const g = D.locations[i]; return `<rect x="${X(g) - 5}" y="${Y(g) - 5}" width="10" height="10" transform="rotate(45 ${X(g)} ${Y(g)})" fill="var(--panel)" stroke="var(--cyan)" stroke-width="2"/><text x="${X(g)}" y="${Y(g) + 20}" fill="var(--cyan)" font-size="11" text-anchor="middle" font-family="var(--body)">${esc(g.n)}</text>`; }).join('');
      const marks = best.stops.map((i, n) => [i, n]).filter(([i]) => D.locations[i].s === sys).reverse()
        .map(([i, n]) => {
          const l = D.locations[i], last = n === best.stops.length - 1;
          const fill = last ? 'var(--amber)' : n === 0 ? 'var(--cyan)' : 'var(--panel)';
          const ink = last ? 'var(--amber-ink)' : n === 0 ? 'var(--panel)' : 'var(--cyan)';
          const shape = last
            ? `<rect x="${X(l) - 9}" y="${Y(l) - 9}" width="18" height="18" rx="3" fill="${fill}" stroke="var(--amber)" stroke-width="2"/>`
            : `<circle cx="${X(l)}" cy="${Y(l)}" r="9" fill="${fill}" stroke="var(--cyan)" stroke-width="2"/>`;
          return `${shape}<text x="${X(l)}" y="${(+Y(l) + 4).toFixed(1)}" fill="${ink}" font-size="11" font-weight="600" text-anchor="middle" font-family="var(--mono)">${n + 1}</text>`;
        }).join('');
      return `<figure class="map" style="margin:0"><p class="cap">${esc(sys)}</p><svg viewBox="0 0 ${S} ${S}" role="img" aria-label="Mapa de la ruta en ${esc(sys)}"><rect width="${S}" height="${S}" fill="var(--bg)"/>${orbits}<circle cx="${C}" cy="${C}" r="7" fill="var(--amber)"/>${bodies}${lines}${gws}${marks}</svg></figure>`;
    }).join('');
    $('maps').innerHTML = html;
    $('maps-panel').hidden = false;
  }

  // Barra inferior (solo móvil): visible si hay ruta y el bloque de resultado no está en pantalla.
  let routeVisible = false;
  function updateBar() { $('mbar').hidden = !lastPlan || routeVisible; }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { routeVisible = e.isIntersecting; updateBar(); }).observe($('result'));
  }
  $('mbar-go').addEventListener('click', () => {
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('result').closest('.panel').scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  });

  function changed() {
    routeDone = false;
    save();
    renderForm();
    renderResult();
  }

  // ---------- Arranque ----------
  fillLists();
  load();
  bindLoc('start', 'start');
  bindLoc('end', 'end');
  combo($('stop-in'), addStopIdx);
  $('stop-add').addEventListener('click', addStop);
  $('stop-in').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.defaultPrevented) { e.preventDefault(); addStop(); } });
  $('stops').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    state.stops.splice(+b.dataset.rm, 1);
    changed();
  });
  $('roundtrip').addEventListener('click', () => { if (state.start !== null) { state.end = state.start; showErr('end-err', ''); $('end').classList.remove('bad'); changed(); } });
  // Checks de recogida: se actualizan en el sitio, sin recalcular ni mover la página.
  $('result').addEventListener('click', (e) => {
    const t = e.target.closest('[data-done]');
    if (t) {
      const i = +t.dataset.done;
      setDone(i, !state.done.has(i));
    } else if (e.target.closest('#undone')) {
      state.done.clear();
      routeDone = false;
      save();
      renderResult();
    }
  });
  $('reset').addEventListener('click', () => {
    Object.assign(state, { start: null, end: null, stops: [], done: new Set() });
    ['start', 'end', 'stop-in'].forEach((id) => { $(id).value = ''; $(id).classList.remove('bad'); });
    ['start-err', 'end-err', 'stop-err'].forEach((id) => showErr(id, ''));
    changed();
  });
  renderForm();
  renderResult();

  // ---------- Actualizaciones ----------
  // Escritorio instalado: se descarga sola (electron-updater, en electron/main.cjs) y aquí solo se muestra el estado.
  // Portable y APK: no pueden reemplazarse a sí mismos, así que se avisa con un enlace de descarga.
  // En la web no hace falta: siempre se carga la última versión.
  const RELEASES = 'https://api.github.com/repos/hsarri11/hauling-sc/releases/latest';
  const newer = (a, b) => {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  };
  function showUpdate(u) {
    const bar = $('update');
    const v = u && esc(u.version);
    if (u && u.state === 'downloading') {
      bar.innerHTML = `<span>Descargando la versión <b>${v}</b>… ${u.percent || 0} %</span>`;
    } else if (u && u.state === 'ready') {
      bar.innerHTML = `<span>La versión <b>${v}</b> está lista. Si no reinicias ahora, se instalará al cerrar la app.</span><span class="acts"><button type="button" id="upd-install">Reiniciar y actualizar</button></span>`;
      $('upd-install').addEventListener('click', (e) => { e.target.disabled = true; e.target.textContent = 'Reiniciando…'; window.haulingDesktop.installUpdate(); });
    } else if (u && u.state === 'manual') {
      bar.innerHTML = `<span>Hay una versión nueva: <b>${v}</b>.</span><span class="acts"><a class="btn" href="${esc(u.url)}" target="_blank" rel="noopener">Descargar</a></span>`;
    } else {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
  }
  async function checkApk() {
    try {
      const r = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) return;
      const rel = await r.json();
      const v = String(rel.tag_name || '').replace(/^v/, '');
      const apk = (rel.assets || []).find((a) => a.name.endsWith('.apk'));
      if (v && newer(v, globalThis.APP_VERSION || '0.0.0')) {
        showUpdate({ state: 'manual', version: v, url: apk ? apk.browser_download_url : rel.html_url });
      }
    } catch (e) { /* sin conexión: se comprobará la próxima vez */ }
  }
  if (window.haulingDesktop) window.haulingDesktop.onUpdate(showUpdate);
  else if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) checkApk();

  // ---------- Compartir y guardar rutas ----------
  // Código de ruta: «HSC1:» + JSON en base64url con nombre|sistema de cada parada. Usa nombres y no índices
  // para que siga valiendo cuando se actualizan los datos del juego. Funciona igual en Windows, móvil y web.
  const SAVED_KEY = 'hauling-sc-rutas-v1';
  const locKey = (i) => `${D.locations[i].n}|${D.locations[i].s}`;
  const byKey = new Map(D.locations.map((l, i) => [`${l.n}|${l.s}`.toLowerCase(), i]));
  const b64enc = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
  const routeData = () => (state.start === null || state.end === null ? null
    : { o: locKey(state.start), s: state.stops.map(locKey), d: locKey(state.end) });
  function encodeRoute(r = routeData()) { return r ? `HSC1:${b64enc(JSON.stringify(r))}` : ''; }
  function decodeRoute(text) {
    const m = /HSC1:([A-Za-z0-9_-]+)/.exec(text || '');
    if (!m) return { error: 'No encuentro ningún código de ruta. Pega el código (empieza por HSC1:) o el mensaje de Discord entero.' };
    let r;
    try { r = JSON.parse(b64dec(m[1])); } catch { return { error: 'El código está incompleto o dañado. Cópialo otra vez entero.' }; }
    const find = (k) => byKey.get(String(k || '').toLowerCase());
    const start = find(r.o), end = find(r.d);
    if (start === undefined || end === undefined) return { error: 'El origen o el destino de esa ruta no existen en esta versión de los datos.' };
    const stops = [], missing = [];
    for (const k of r.s || []) { const i = find(k); if (i === undefined) missing.push(String(k).split('|')[0]); else stops.push(i); }
    return { start, end, stops: [...new Set(stops)].filter((i) => i !== start && i !== end).slice(0, R.MAX_STOPS), missing };
  }
  function applyRoute(r) {
    Object.assign(state, { start: r.start, end: r.end, stops: r.stops, done: new Set() });
    ['start', 'end', 'stop-in'].forEach((id) => $(id).classList.remove('bad'));
    ['start-err', 'end-err', 'stop-err'].forEach((id) => showErr(id, ''));
    changed();
  }
  const summary = (r) => {
    const n = (k) => String(k).split('|')[0];
    const c = (r.s || []).length;
    return `${n(r.o)} → ${n(r.d)} · ${c ? `${c} recogida${c > 1 ? 's' : ''}` : 'directa'}`;
  };
  const loadSaved = () => { try { const a = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
  const storeSaved = (a) => { try { localStorage.setItem(SAVED_KEY, JSON.stringify(a)); return true; } catch { return false; } };
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  }

  const routesDlg = $('routes');
  function renderSaved() {
    const list = loadSaved();
    $('saved-list').innerHTML = list.length
      ? list.map((s) => `<li data-id="${esc(s.id)}"><div class="sv-name">${esc(s.name)}</div><div class="sv-sum">${esc(summary(s.route))}</div>
          <div class="sv-acts"><button type="button" data-load="${esc(s.id)}">Cargar</button><button type="button" data-code="${esc(s.id)}">Copiar código</button><button type="button" class="ghost" data-del="${esc(s.id)}">Borrar</button></div>
          <p class="hint sv-msg" hidden></p></li>`).join('')
      : '<li class="sv-empty">Aún no tienes rutas guardadas. Planifica una y pulsa «Guardar».</li>';
    const r = routeData();
    $('save-box').hidden = !r;
    $('save-none').hidden = Boolean(r);
  }
  function openRoutes(focusSave) {
    renderSaved();
    $('save-msg').textContent = '';
    $('import-msg').textContent = '';
    const r = routeData();
    if (r) $('save-name').value = `${D.locations[state.start].n} → ${D.locations[state.end].n}`;
    if (!routesDlg.open) routesDlg.showModal();
    if (focusSave && r) { $('save-name').focus(); $('save-name').select(); }
  }
  $('open-routes').addEventListener('click', () => openRoutes(false));
  $('close-routes').addEventListener('click', () => routesDlg.close());
  routesDlg.addEventListener('click', (e) => {
    if (e.target === routesDlg) {
      const b = routesDlg.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) routesDlg.close();
      return;
    }
    const id = (a) => e.target.closest(`[${a}]`)?.getAttribute(a);
    const li = e.target.closest('li[data-id]');
    const msg = (t) => { const m = li && li.querySelector('.sv-msg'); if (m) { m.hidden = false; m.textContent = t; } };
    const list = loadSaved();
    const find = (x) => list.find((s) => s.id === x);
    if (id('data-load')) {
      const s = find(id('data-load'));
      const r = s && decodeRoute(encodeRoute(s.route));
      if (!r || r.error) { msg(r ? r.error : 'No se encuentra esa ruta.'); return; }
      applyRoute(r);
      if (r.missing.length) msg(`Cargada sin: ${r.missing.join(', ')} (ya no existen en los datos).`);
      else routesDlg.close();
    } else if (id('data-code')) {
      const s = find(id('data-code'));
      const code = s ? encodeRoute(s.route) : '';
      copyText(code).then((ok) => msg(ok ? 'Código copiado. Pégalo en «Mis rutas» de otra app.' : `Copia este código: ${code}`));
    } else if (id('data-del')) {
      const x = id('data-del');
      const acts = li.querySelector('.sv-acts');
      acts.innerHTML = `<span class="hint" style="margin:0">¿Borrar esta ruta?</span><button type="button" class="danger" data-del-yes="${esc(x)}">Sí, borrar</button><button type="button" data-del-no="1">No</button>`;
    } else if (id('data-del-yes')) {
      storeSaved(list.filter((s) => s.id !== id('data-del-yes')));
      renderSaved();
    } else if (id('data-del-no')) {
      renderSaved();
    }
  });
  $('save-do').addEventListener('click', () => {
    const r = routeData();
    const nameTxt = $('save-name').value.trim().slice(0, 60);
    if (!r) return;
    if (!nameTxt) { $('save-msg').textContent = 'Ponle un nombre a la ruta.'; $('save-name').focus(); return; }
    const list = loadSaved();
    const same = list.find((s) => s.name.toLowerCase() === nameTxt.toLowerCase());
    if (same) Object.assign(same, { route: r, saved: new Date().toISOString() });
    else list.unshift({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: nameTxt, saved: new Date().toISOString(), route: r });
    const ok = storeSaved(list.slice(0, 200));
    $('save-msg').textContent = !ok ? 'No se ha podido guardar en este dispositivo.' : same ? `Actualizada «${nameTxt}».` : `Guardada «${nameTxt}».`;
    renderSaved();
  });
  $('save-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('save-do').click(); } });
  $('import-do').addEventListener('click', () => {
    const r = decodeRoute($('import-txt').value);
    if (r.error) { $('import-msg').textContent = r.error; return; }
    applyRoute(r);
    $('import-txt').value = '';
    if (r.missing.length) $('import-msg').textContent = `Ruta cargada sin: ${r.missing.join(', ')} (no existen en esta versión de los datos).`;
    else { $('import-msg').textContent = ''; routesDlg.close(); }
  });
  routesDlg.addEventListener('close', () => $('open-routes').focus());

  // ---------- Menú de ajustes (engranaje) ----------
  const settings = $('settings');
  $('open-settings').addEventListener('click', () => { if (!settings.open) settings.showModal(); });
  $('close-settings').addEventListener('click', () => settings.close());
  // Clic fuera del panel (en el fondo oscuro) lo cierra
  settings.addEventListener('click', (e) => {
    if (e.target !== settings) return;
    const r = settings.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) settings.close();
  });
  settings.addEventListener('close', () => $('open-settings').focus());

  // ---------- Ventana sobre el juego (solo escritorio) ----------
  // ---------- Contratos (solo escritorio): los aceptados en el juego y el reparto del dinero ----------
  // La app de escritorio lee los contratos del Game.log (electron/gamelog.cjs). Aquí se guardan en este
  // dispositivo con la recompensa que escribe el jugador (el juego no la apunta) y se suman y reparten.
  const CONTRACTS_KEY = 'hauling-sc-contratos-v1';
  if (desk && desk.gamelog) initContracts();
  function initContracts() {
    const dlg = $('contracts');
    const RESULT = { complete: ['Completado', 'ok'], abandon: ['Abandonado', 'off'], fail: ['Fallido', 'off'] };
    const counts = (c) => !c.result || c.result === 'complete'; // abandonados y fallidos no cuentan
    const fmt = (n) => Number(n || 0).toLocaleString('es-ES');
    const digits = (v) => Number(String(v).replace(/\D/g, '').slice(0, 12)) || 0;
    let book = (() => {
      try {
        const b = JSON.parse(localStorage.getItem(CONTRACTS_KEY) || '{}');
        return {
          list: Array.isArray(b.list) ? b.list.filter((c) => c && c.id) : [],
          hidden: Array.isArray(b.hidden) ? b.hidden : [],
          people: Math.min(99, Math.max(1, b.people | 0 || 1)),
        };
      } catch { return { list: [], hidden: [], people: 1 }; }
    })();
    let snap = null;
    const store = () => { try { localStorage.setItem(CONTRACTS_KEY, JSON.stringify(book)); } catch { /* sin espacio: se pierde solo lo último */ } };
    const when = (iso) => {
      const d = new Date(iso);
      if (!iso || Number.isNaN(d.getTime())) return '';
      const hm = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
      return d.toDateString() === new Date().toDateString() ? hm : `${d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })} ${hm}`;
    };

    // Añade los contratos nuevos y actualiza cómo terminan los que ya están. Los quitados a mano no vuelven.
    function merge(items) {
      let changed = false;
      for (const m of items || []) {
        if (!m || !m.id || book.hidden.includes(m.id)) continue;
        const cur = book.list.find((c) => c.id === m.id);
        if (!cur) { book.list.push({ id: m.id, title: m.title, time: m.time, result: m.result || null, reward: 0 }); changed = true; }
        else if (m.result && cur.result !== m.result) { cur.result = m.result; changed = true; }
      }
      if (!changed) return;
      book.list.sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
      if (book.list.length > 300) book.list = book.list.slice(-300);
      store();
      renderList();
    }

    function renderTotals() {
      const counted = book.list.filter(counts);
      const total = counted.reduce((s, c) => s + (c.reward || 0), 0);
      const n = book.people;
      const each = Math.floor(total / n);
      $('ct-total').textContent = `${fmt(total)} aUEC`;
      $('ct-each').textContent = `${fmt(each)} aUEC`;
      $('ct-people-txt').textContent = n === 1 ? 'persona' : 'personas';
      const missing = counted.filter((c) => !c.reward).length;
      const notes = [];
      if (missing) notes.push(`Falta${missing > 1 ? 'n' : ''} ${missing} recompensa${missing > 1 ? 's' : ''} por escribir.`);
      if (total - each * n) notes.push(`Sobran ${fmt(total - each * n)} aUEC al repartir.`);
      $('ct-note').textContent = notes.join(' ');
      $('ct-note').hidden = !notes.length;
      const active = book.list.filter((c) => !c.result).length;
      $('ct-badge').textContent = active;
      $('ct-badge').hidden = !active;
      $('open-contracts').setAttribute('aria-label', `Contratos${active ? `: ${active} en curso` : ''}`);
    }

    function renderList() {
      // Si se está escribiendo una recompensa, se conserva el foco al redibujar (llegan contratos nuevos)
      const a = document.activeElement;
      const focusId = a && a.dataset && a.dataset.reward;
      const caret = focusId ? a.selectionStart : null;
      $('ct-list').innerHTML = book.list.length
        ? book.list.map((c) => {
          const [label, cls] = RESULT[c.result] || (c.result ? [c.result, 'off'] : ['En curso', '']);
          return `<li data-id="${esc(c.id)}" class="${counts(c) ? '' : 'is-off'}">
            <div class="ct-top"><span class="ct-title">${esc(c.title)}</span><span class="ct-state ${cls}">${esc(label)}</span></div>
            <div class="ct-bottom"><span class="ct-time">${esc(when(c.time))}</span>
              <label class="ct-reward"><input type="text" inputmode="numeric" autocomplete="off" data-reward="${esc(c.id)}" value="${c.reward ? fmt(c.reward) : ''}" placeholder="Recompensa" aria-label="Recompensa de ${esc(c.title)} en aUEC"><span>aUEC</span></label>
              <button type="button" class="ghost ct-del" data-del="${esc(c.id)}" aria-label="Quitar ${esc(c.title)} de la lista" title="Quitar de la lista">✕</button></div>
          </li>`;
        }).join('')
        : '<li class="ct-empty">Aún no hay contratos. Acepta uno en el juego y aparecerá aquí.</li>';
      if (focusId) {
        const el = $('ct-list').querySelector(`[data-reward="${CSS.escape(focusId)}"]`);
        if (el) { el.focus(); el.value = String(book.list.find((c) => c.id === focusId)?.reward || ''); try { el.setSelectionRange(caret, caret); } catch { /* */ } }
      }
      renderClear(false);
      renderTotals();
    }

    function renderClear(confirming) {
      const box = $('ct-clear-box');
      box.hidden = !book.list.length;
      box.innerHTML = confirming
        ? `<p class="hint" style="margin:0 0 8px">¿Quitar los ${book.list.length} contratos de la lista? Las recompensas escritas se pierden.</p>
           <div class="row wrap"><button type="button" class="danger" data-clear="yes">Quitar todos</button><button type="button" data-clear="no">Cancelar</button></div>`
        : '<button type="button" class="link" data-clear="ask">Empezar de cero</button>';
    }

    function renderStatus() {
      if (!snap) return;
      const st = $('ct-status');
      st.className = `hint ct-status ${snap.status === 'reading' ? 'ok' : snap.status === 'missing' ? 'bad' : ''}`;
      st.textContent = snap.status === 'reading' ? `Leyendo los contratos de ${snap.dir}\\Game.log`
        : snap.status === 'missing' ? `No encuentro Game.log en ${snap.dir}. Si Star Citizen está en otra carpeta, elige su carpeta LIVE.`
        : 'Lectura del Game.log desactivada: no se añaden contratos nuevos.';
      const t = $('ct-toggle');
      t.setAttribute('aria-pressed', String(snap.enabled));
      t.textContent = snap.enabled ? 'Dejar de leer' : 'Leer contratos del juego';
      t.classList.toggle('primary', !snap.enabled);
    }
    const onSnap = (s) => { if (!s) return; snap = s; renderStatus(); merge(s.missions); };

    $('open-contracts').hidden = false;
    $('ct-people').value = book.people;
    renderList();
    desk.gamelog.get().then(onSnap);
    desk.gamelog.onStatus(onSnap);
    desk.gamelog.onEvents(merge);

    $('open-contracts').addEventListener('click', () => { if (!dlg.open) dlg.showModal(); });
    $('close-contracts').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) {
        const b = dlg.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dlg.close();
      }
    });
    dlg.addEventListener('close', () => { renderClear(false); $('open-contracts').focus(); });

    $('ct-people').addEventListener('input', (e) => {
      book.people = Math.min(99, Math.max(1, digits(e.target.value) || 1));
      store();
      renderTotals();
    });
    $('ct-people').addEventListener('blur', (e) => { e.target.value = book.people; });
    const list = $('ct-list');
    list.addEventListener('focusin', (e) => { // al editar, solo cifras (sin puntos de miles)
      const id = e.target.dataset.reward;
      if (id) { const c = book.list.find((x) => x.id === id); e.target.value = c && c.reward ? String(c.reward) : ''; }
    });
    list.addEventListener('input', (e) => {
      const id = e.target.dataset.reward;
      const c = id && book.list.find((x) => x.id === id);
      if (!c) return;
      c.reward = digits(e.target.value);
      store();
      renderTotals();
    });
    list.addEventListener('focusout', (e) => {
      const id = e.target.dataset.reward;
      const c = id && book.list.find((x) => x.id === id);
      if (c) e.target.value = c.reward ? fmt(c.reward) : '';
    });
    list.addEventListener('click', (e) => {
      const id = e.target.closest('[data-del]')?.dataset.del;
      if (!id) return;
      book.list = book.list.filter((c) => c.id !== id);
      book.hidden = [...book.hidden, id].slice(-2000);
      store();
      renderList();
    });
    $('ct-clear-box').addEventListener('click', (e) => {
      const act = e.target.closest('[data-clear]')?.dataset.clear;
      if (act === 'ask') { renderClear(true); $('ct-clear-box').querySelector('[data-clear="no"]').focus(); }
      else if (act === 'no') { renderClear(false); $('ct-clear-box').querySelector('[data-clear]').focus(); }
      else if (act === 'yes') {
        book.hidden = [...book.hidden, ...book.list.map((c) => c.id)].slice(-2000); // los de esta sesión no vuelven
        book.list = [];
        store();
        renderList();
      }
    });
    $('ct-toggle').addEventListener('click', async () => onSnap(await desk.gamelog.set({ enabled: !(snap && snap.enabled) })));
    $('ct-dir').addEventListener('click', async () => onSnap(await desk.gamelog.pickDir()));
  }

  if (desk && desk.overlay) initOverlay();
  async function initOverlay() {
    $('ov-panel').hidden = false;
    let cfg = await desk.overlay.getConfig();
    const fill = (sel, items, value) => {
      sel.innerHTML = items.map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join('');
      sel.value = String(value);
    };
    const KEY_HINT = $('ov-key-hint').textContent;
    let recording = false; // id de la función cuya tecla se está grabando
    const renderKeys = () => {
      $('ov-keys').innerHTML = cfg.keys.map((k) => {
        const rec = recording === k.id;
        const cap = rec ? 'Pulsa la tecla o combinación…' : esc(k.key || 'Sin asignar');
        const clear = !k.required && k.key
          ? `<button type="button" class="ghost" data-clear="${k.id}" aria-label="Quitar la tecla de ${esc(k.label)}"${recording ? ' disabled' : ''}>×</button>` : '';
        return `<div class="keyitem"><span class="keyname">${esc(k.label)}</span>
          <div class="row keyrow"><kbd class="keycap${rec ? ' rec' : ''}${k.key ? '' : ' none'}">${cap}</kbd>
          <button type="button" data-rec="${k.id}"${recording ? ' disabled' : ''}>${k.key ? 'Cambiar' : 'Asignar'}</button>${clear}</div></div>`;
      }).join('');
      $('ov-key-reset').disabled = Boolean(recording);
      $('ov-key-hint').textContent = recording ? 'Pulsa ahora la tecla o combinación que quieras usar. Esc cancela.' : KEY_HINT;
    };
    const render = () => {
      renderKeys();
      const custom = cfg.position === 'custom';
      fill($('ov-pos'), custom ? [...cfg.positions, { id: 'custom', label: 'Personalizada' }] : cfg.positions, cfg.position);
      if (document.activeElement !== $('ov-x')) $('ov-x').value = cfg.x;
      if (document.activeElement !== $('ov-y')) $('ov-y').value = cfg.y;
      $('ov-move').textContent = cfg.moving ? 'Listo' : 'Mover con el ratón';
      $('ov-move').setAttribute('aria-pressed', String(cfg.moving));
      fill($('ov-disp'), cfg.displays, cfg.display);
      $('ov-disp-wrap').hidden = cfg.displays.length < 2 || custom;
      for (const id of ['ov-toggle', 'ov-quick']) {
        $(id).textContent = cfg.visible ? 'Ocultar del juego' : 'Mostrar en el juego';
        $(id).setAttribute('aria-pressed', String(cfg.visible));
      }
      showErr('ov-err', cfg.error);
    };
    const set = async (change) => { cfg = await desk.overlay.setConfig(change); render(); syncOverlay(); };
    $('ov-quick').hidden = false; // atajo en la cabecera: lo que más se usa, fuera del menú
    for (const id of ['ov-toggle', 'ov-quick']) $(id).addEventListener('click', () => set({ visible: !cfg.visible }));
    // Esc cancela la grabación de una tecla, no cierra el menú
    $('settings').addEventListener('cancel', (e) => { if (recording) e.preventDefault(); });
    // Al cerrar el menú se sale del modo mover: si no, la ventana sobre el juego seguiría capturando el ratón
    $('settings').addEventListener('close', async () => { if (cfg.moving) { cfg = await desk.overlay.move(false); render(); } });
    $('open-log').hidden = false;
    $('open-log').addEventListener('click', () => desk.openLog());
    $('ov-pos').addEventListener('change', (e) => { if (e.target.value !== 'custom') set({ position: e.target.value }); });
    $('ov-disp').addEventListener('change', (e) => set({ display: Number(e.target.value) }));
    const setXY = () => {
      const x = $('ov-x').value, y = $('ov-y').value;
      if (x !== '' && y !== '') set({ x: Math.round(Number(x)), y: Math.round(Number(y)) });
    };
    $('ov-x').addEventListener('change', setXY);
    $('ov-y').addEventListener('change', setXY);
    $('ov-move').addEventListener('click', async () => { cfg = await desk.overlay.move(!cfg.moving); render(); });
    desk.overlay.onConfig((c) => { cfg = c; render(); }); // al arrastrar la ventana se actualizan X e Y

    // Grabar tecla: la captura la app con el mismo lector que la detecta en el juego.
    $('ov-keys').addEventListener('click', async (e) => {
      const rec = e.target.closest('[data-rec]');
      const clear = e.target.closest('[data-clear]');
      if (clear && !recording) { set({ clearKey: clear.dataset.clear }); return; }
      if (!rec || recording) return;
      recording = rec.dataset.rec;
      document.activeElement.blur(); // que Espacio o Intro no vuelvan a pulsar el botón
      render();
      cfg = await desk.overlay.recordKey(recording);
      recording = false;
      render();
    });
    $('ov-key-reset').addEventListener('click', () => set({ resetKeys: true }));
    // Mientras se graba, las teclas no hacen nada en la página
    for (const type of ['keydown', 'keyup']) {
      document.addEventListener(type, (e) => { if (recording) { e.preventDefault(); e.stopPropagation(); } }, true);
    }

    // Teclas pulsadas en el juego (la de ir y volver y la de ruta completa las gestiona la app de escritorio)
    desk.overlay.onAction((id) => {
      if (id === 'mark') markNext();
      else if (id === 'undo') undoLast();
    });
    render();
    syncOverlay();
  }

  // Web instalable y sin conexión (PWA). No aplica dentro de la app Android ni sin manifiesto.
  const canSW = location.protocol === 'https:' || location.hostname === 'localhost';
  if ('serviceWorker' in navigator && canSW && !window.Capacitor && document.querySelector('link[rel="manifest"]')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
