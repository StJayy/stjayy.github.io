// Small demos: the Detour screenshots, the lying car, the ageing queue.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.addEventListener('motion', (e) => { paused = e.detail; });
  const press = (group, b) => group.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  // Calls fn every ms while el is on screen and motion is allowed.
  const ticking = (el, ms, fn) => {
    let on = false;
    new IntersectionObserver((e) => { on = e[0].isIntersecting; }).observe(el);
    setInterval(() => { if (on && !paused && !document.hidden) fn(ms / 1000); }, ms);
  };
  const span = (cls, text) => { const s = document.createElement('span'); s.className = cls; s.textContent = text; return s; };

  // ---- Projects slide open and close faster. Without motion they just toggle.
  document.querySelectorAll('.files details').forEach((d) => {
    const head = d.querySelector('summary');
    let run = null, opening = false;
    head.addEventListener('click', (e) => {
      if (paused && !run) return;
      e.preventDefault();
      const from = d.offsetHeight;
      opening = run ? !opening : !d.open;
      if (run) run.cancel();
      d.open = true;
      d.classList.add('moving'); d.classList.toggle('closing', !opening);
      const to = opening ? d.offsetHeight : head.offsetHeight + 1; // 1: the rule under each project
      run = d.animate({ height: [`${from}px`, `${to}px`] }, { duration: opening ? 340 : 200, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)', fill: 'forwards' });
      run.onfinish = () => { d.open = opening; d.classList.remove('moving', 'closing'); run.cancel(); run = null; };
    });
  });

  // ---- Detour screenshots
  const shots = $('shots'), shot = $('shot');
  shots.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) { press(shots, b); shot.src = b.dataset.src; shot.alt = b.dataset.alt; }
  });

  // ---- V2X: a simplified illustration of misbehaviour detection.
  // Each car broadcasts position and speed. The tracker smooths the gap between the speed a car declares
  // and the speed its positions imply; when the gap stays large, the car is flagged.
  const pre = $('roadpre'), say = $('roadsay');
  const cars = [{ n: 'A', x: 8, v: 21 }, { n: 'B', x: 52, v: 24 }, { n: 'C', x: 96, v: 18 }].map((c) => ({ ...c, seen: c.x, err: 0 }));
  const LIMIT = 5, ROAD = 132; // m/s, metres
  let liar = 1, t = 0, cols = 80, flagged;
  const measure = () => {
    const probe = document.createElement('span');
    probe.textContent = '0'.repeat(20); pre.append(probe);
    const w = probe.getBoundingClientRect().width / 20; probe.remove();
    if (w) cols = Math.max(30, Math.floor(pre.clientWidth / w));
  };
  const paintRoad = () => {
    const wide = cols > 62, out = [], edge = '='.repeat(cols) + '\n';
    out.push(span('dim', edge));
    cars.forEach((c, i) => {
      const cells = Array(cols).fill(' '), kind = Array(cols).fill('');
      const stamp = (x, s, k) => { const p = Math.floor(((((x % ROAD) + ROAD) % ROAD) / ROAD) * cols); [...s].forEach((g, j) => { cells[(p + j) % cols] = g; kind[(p + j) % cols] = k; }); };
      if (i === liar) stamp(c.seen, `[${c.n}?>`, 'bad');
      stamp(c.x, `[${c.n}=>`, 'hot');
      for (let a = 0; a < cols;) { let b = a; while (b < cols && kind[b] === kind[a]) b++; out.push(span(kind[a], cells.slice(a, b).join(''))); a = b; }
      out.push('\n');
      if (i < 2) out.push(span('dim', Array.from({ length: cols }, (_, k) => ((k + Math.floor(t * 14)) % 8 < 4 ? '-' : ' ')).join('') + '\n'));
    });
    out.push(span('dim', edge + '\n'));
    out.push(span('dim', wide ? 'car   says it does   moves like   gap, smoothed\n' : 'car  says   moves  gap\n'));
    for (const c of cars) {
      const bad = c.err > LIMIT, a = `${c.v} m/s`, b = `${Math.round(c.implied ?? c.v)} m/s`;
      const bar = '#'.repeat(Math.min(12, Math.round(c.err)));
      out.push(span(bad ? 'bad' : '', wide ? ` ${c.n}    ${a.padEnd(15)}${b.padEnd(13)}${bar.padEnd(13)}${bad ? 'lying' : 'ok'}\n` : ` ${c.n}   ${a.padEnd(7)}${b.padEnd(7)}${bar.slice(0, 6).padEnd(7)}${bad ? 'lying' : 'ok'}\n`));
    }
    pre.replaceChildren(...out);
    const now = cars.filter((c) => c.err > LIMIT).map((c) => c.n).join('');
    if (now !== flagged) { flagged = now; say.textContent = (now ? `Car ${now} flagged: its positions do not match its speed.` : 'No car flagged.') + ' A simplified illustration, not the thesis code.'; }
  };
  const drive = (dt) => {
    t += dt;
    cars.forEach((c, i) => {
      c.x += c.v * dt * 0.5;
      const lie = i === liar ? 15 * Math.sin(t * 1.1) : 0;
      const next = c.x + lie + (Math.random() - 0.5) * 0.06;
      const raw = c.v + (next - c.seen - c.v * dt * 0.5) / dt;
      c.implied = (c.implied ?? c.v) * 0.7 + raw * 0.3;
      c.seen = next;
      c.err = c.err * 0.95 + Math.min(30, Math.abs(c.implied - c.v)) * 0.05;
    });
    paintRoad();
  };
  const jump = () => { for (let i = 0; i < 50; i++) { drive(0.08); } };
  new ResizeObserver(() => { measure(); paintRoad(); }).observe(pre.parentElement);
  measure(); jump();
  ticking($('road'), 80, drive);
  $('liars').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    press($('liars'), b); liar = Number(b.dataset.liar);
    cars.forEach((c) => { c.seen = c.x; });
    if (paused) jump();
  });

  // ---- LibraryF: same rules as the C code, slowed down so you can watch.
  // Age grows by 1 each cycle; at 10 it resets and the priority goes up by 1, to a maximum of 10.
  const box = $('qpre'), MAX = 7;
  let policy = 'PRIORITY', id = 0, gone = '';
  let items = [2, 7, 4, 9, 1].map((prio) => ({ id: ++id, prio, age: 0 }));
  const next = () => {
    if (!items.length) return -1;
    if (policy === 'FIFO') return 0;
    if (policy === 'LIFO') return items.length - 1;
    return items.reduce((best, it, i) => (it.prio > items[best].prio ? i : best), 0);
  };
  const paintQueue = () => {
    const n = next(), aged = policy === 'PRIORITY';
    const out = [span('dim', aged ? 'item  priority         age\n' : 'item\n')];
    items.forEach((it, i) => {
      const bar = '#'.repeat(it.prio) + '.'.repeat(10 - it.prio);
      out.push(span(i === n ? 'hot' : '', ` ${String(it.id).padEnd(5)}${aged ? `${bar} ${String(it.prio).padStart(2)}    ${it.age}` : '[data]'}${i === n ? '  <- next' : ''}\n`));
    });
    if (!items.length) out.push('empty: queue_pull returns NULL\n');
    if (gone) out.push(span('dim', gone));
    box.replaceChildren(...out);
    $('push').disabled = items.length >= MAX;
    $('pull').disabled = !items.length;
  };
  ticking($('queue'), 260, () => {
    if (policy !== 'PRIORITY') return;
    for (const it of items) if (++it.age >= 10) { it.age = 0; it.prio = Math.min(10, it.prio + 1); }
    paintQueue();
  });
  $('policy').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) { press($('policy'), b); policy = b.dataset.policy; paintQueue(); }
  });
  $('push').addEventListener('click', () => { if (items.length < MAX) { items.push({ id: ++id, prio: 1 + Math.floor(Math.random() * 9), age: 0 }); paintQueue(); } });
  $('pull').addEventListener('click', () => { const n = next(); if (n >= 0) { gone = `item ${items.splice(n, 1)[0].id} is out`; paintQueue(); } });
  paintQueue();
})();
