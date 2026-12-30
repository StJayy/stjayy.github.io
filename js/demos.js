// Small demos: the Detour screenshots, the lying car, the flaws by severity or by Foothold, the ageing queue.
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

  // How many characters fit on a line of el; 0 while it is hidden.
  const columns = (el) => {
    const probe = document.createElement('span');
    probe.textContent = '0'.repeat(20); el.append(probe);
    const w = probe.getBoundingClientRect().width / 20; probe.remove();
    return w && Math.max(30, Math.floor(el.clientWidth / w));
  };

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
  const measure = () => { cols = columns(pre) || cols; };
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

  // ---- Foothold: what it calculates for four public training machines, saved on 30 December 2026.
  // from: where the scan comes from. Lame is a scan of the machine; the others are short examples with the lab's version.
  // total: flaws in the list; at: place of the flaw that really lets you in; rows: the first ones, [program, flaw, number, verdict]
  const TARGETS = [
    {
      name: 'Lame, a retired Hack The Box machine', from: 'a scan of this machine', entry: ['Samba', 'CVE-2007-2447'],
      sev: { total: 369, at: 211, value: '6.0', rows: [['Samba', 'CVE-1999-0182', '10.0'], ['Samba', 'CVE-1999-0810', '10.0'], ['OpenSSH', 'CVE-2000-0525', '10.0']],
        say: 'The real way in scores only 6.0, so 210 flaws that sound worse come before it.' },
      fh: { total: 135, at: 2, rows: [['vsftpd', 'CVE-2011-2523', '99.4', 'go'], ['Samba', 'CVE-2007-2447', '88.2', 'go'], ['distcc', 'CVE-2004-2687', '87.3', 'hot'], ['Samba', 'CVE-2007-2446', '85.6', 'go']],
        say: 'The real way in is second: a reliable public exploit, and no login needed.' },
    }, {
      name: 'Apache 2.4.49, a Vulhub lab', from: 'a sample scan', entry: ['Apache', 'CVE-2021-41773'],
      sev: { total: 372, at: 10, value: '9.8', rows: [['Apache', 'CVE-1999-0067', '10.0'], ['Apache', 'CVE-1999-0926', '10.0'], ['Apache', 'CVE-1999-1199', '10.0']],
        say: 'Nine flaws come before the real way in, and 23 more share its score.' },
      fh: { total: 114, at: 1, rows: [['Apache', 'CVE-2021-41773', '134.9', 'go'], ['Apache', 'CVE-2021-42013', '134.9', 'go'], ['Apache', 'CVE-2024-38475', '49.5', 'hot'], ['Apache', 'CVE-2021-44790', '44.3', 'hot']],
        say: 'The real way in is first: a reliable public exploit, no login, and seen in real attacks.' },
    }, {
      name: 'Tomcat 9.0.30, a Vulhub lab', from: 'a sample scan', entry: ['Tomcat', 'CVE-2020-1938'],
      sev: { total: 276, at: 1, rows: [['Tomcat', 'CVE-2020-1938', '9.8'], ['Tomcat', 'CVE-2016-8735', '9.8'], ['Tomcat', 'CVE-2017-5651', '9.8'], ['Tomcat', 'CVE-2018-8014', '9.8']],
        say: 'Thirteen flaws share the top score. The real way in is one of them, and nothing tells them apart.' },
      fh: { total: 81, at: 2, rows: [['Tomcat', 'CVE-2025-24813', '124.9', 'go'], ['Tomcat', 'CVE-2020-1938', '69.8', 'hot'], ['Tomcat', 'CVE-2023-44487', '38.7', 'hot'], ['Tomcat', 'CVE-2023-45648', '35.0', 'hot']],
        say: 'The way in this lab was built for is second: a newer flaw with a more reliable exploit comes first.' },
    }, {
      name: 'Samba 4.5.9, a Vulhub lab', from: 'a sample scan', entry: ['Samba', 'CVE-2017-7494'],
      sev: { total: 215, at: 14, value: '9.8', rows: [['Samba', 'CVE-1999-0182', '10.0'], ['Samba', 'CVE-1999-0810', '10.0'], ['Samba', 'CVE-2001-1162', '10.0']],
        say: 'Thirteen flaws that score higher come before the real way in.' },
      fh: { total: 74, at: 1, rows: [['Samba', 'CVE-2017-7494', '104.8', 'hot'], ['Samba', 'CVE-2020-1472', '47.6', 'hot'], ['Samba', 'CVE-2021-44142', '19.1', 'bad'], ['Samba', 'CVE-2026-4408', '15.9', 'bad']],
        say: 'The real way in is first. It is marked to evaluate, not exploitable, because it needs a login.' },
    },
  ];
  const VERDICT = { go: 'exploitable', hot: 'to evaluate', bad: 'no foothold' };
  const tri = $('triagepre'), triSay = $('triagesay');
  let target = 0, order = 'sev', triCols = 80, bar = null, barRun = 0;
  const paintTriage = () => {
    const m = TARGETS[target], v = m[order], most = m.sev.total, wide = triCols > 62, out = [];
    const add = (cls, text) => out.push(span(cls, text));
    const flaw = (place, [program, id, number, grade]) => {
      const mine = id === m.entry[1];
      add(mine ? 'hot' : '', `${('#' + place).padEnd(wide ? 7 : 5)}${program.padEnd(wide ? 10 : 8)}${id.padEnd(wide ? 18 : 15)}`);
      add(grade || (mine ? 'hot' : ''), number.padStart(5) + (wide && grade ? `   ${VERDICT[grade]}` : ''));
      add('hot', mine ? (wide ? '   <- the way in\n' : ' <-\n') : '\n');
    };
    add('dim', `${m.name}\n`);
    add('', order === 'sev' ? `${v.total} known flaws, worst first\n\n` : `${v.total} left, ${most - v.total} do not fit\n\n`);
    v.rows.forEach((r, i) => flaw(i + 1, r));
    add('dim', '...\n');
    if (v.at > v.rows.length) { flaw(v.at, [...m.entry, v.value]); add('dim', '...\n'); } else add('', '\n');
    // the bar is as long as the list, to the scale of the longest one
    const room = Math.min(triCols, 72), length = Math.round((bar.total / most) * room), read = Math.round((bar.before / most) * room);
    const before = Math.round(bar.before), hash = before ? Math.max(1, read) : 0;
    add('dim', '\nflaws to read before it\n');
    add('hot', '#'.repeat(hash)); add('dim', '.'.repeat(Math.max(0, length - hash)) + '\n');
    add('hot', String(before)); add('dim', ` of ${Math.round(bar.total)}`);
    tri.replaceChildren(...out);
  };
  const showTriage = () => {
    const v = TARGETS[target][order], end = { before: v.at - 1, total: v.total }, from = bar, run = ++barRun, t0 = performance.now();
    triSay.textContent = `${v.say} Calculated ${order === 'fh' ? 'by Foothold ' : ''}from ${TARGETS[target].from} on 30 December 2026.`;
    if (paused || !from) { bar = end; paintTriage(); return; }
    paintTriage(); // rows change at once, only the bar moves
    const step = (now) => {
      if (run !== barRun) return;
      const k = Math.min(1, Math.max(0, (now - t0) / 420)), e = 1 - (1 - k) ** 3;
      bar = { before: from.before + (end.before - from.before) * e, total: from.total + (end.total - from.total) * e };
      paintTriage();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  showTriage();
  new ResizeObserver(() => { triCols = columns(tri) || triCols; paintTriage(); }).observe(tri.parentElement);
  $('order').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) { press($('order'), b); order = b.dataset.order; showTriage(); }
  });
  $('targets').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) { press($('targets'), b); target = Number(b.dataset.target); showTriage(); }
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
