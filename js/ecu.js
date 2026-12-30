// A tiny UDS server (ISO 14229) over ISO-TP (ISO 15765-2). The bytes in the log are the real encoding of each answer.
// Everything typed by the visitor is rendered with textContent, never as HTML.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const log = $('log'), form = $('prompt'), input = $('cmd');
  if (!log) return;

  const DIDS = {
    0x2001: ['who', 'telematics', 'Federico Toni, cybersecurity engineer who writes software. I live in Modena and work in Sant’Agata Bolognese. I speak Italian and English (Cambridge FCE).'],
    0x2002: ['job', 'engine', 'Automobili Lamborghini, cybersecurity testing team, since June 2026. Dozens of ECUs tested against UN R155 and ISO/SAE 21434.'],
    0x2003: ['stack', 'body', 'Python, C/C++, Java, JavaScript, HTML, CSS, Bash, Linux, Git. TLS/PKI, IDS, penetration test triage. UDS, CAN/CAN-FD, XCP, Automotive Ethernet.'],
    0x2004: ['studies', 'body', 'MSc in Computer Engineering, Cloud & Cybersecurity, University of Modena and Reggio Emilia, 2026.'],
    0x2005: ['links', 'telematics', 'linkedin.com/in/federico-toni-cybersec\ngithub.com/StJayy'],
    0x2006: ['projects', 'telematics', 'Master’s thesis: Catching connected cars that lie, to prevent cyberattacks.\nFoothold: Reads a network scan and tells you where to start.\nLibraryF: A thread-safe queue in C11 where nobody waits forever.\nDetour: Flight search across every nearby airport. Personal and ongoing.'],
    0xC0DE: ['locked', 'gateway', 'You got in by reading the source. That is the point: a secret shipped to the client is not a secret. Tell me "0xC0DE" on LinkedIn.'],
  };
  const NRC = {
    0x11: 'service not supported', 0x12: 'sub-function not supported', 0x13: 'incorrect message length',
    0x24: 'request sequence error: ask for a seed first', 0x31: 'nothing stored at that identifier',
    0x33: 'security access denied: unlock me first', 0x35: 'invalid key', 0x36: 'too many attempts',
    0x37: 'wait ten seconds before trying again', 0x7F: 'not in this session: open an extended one with 10 03',
  };
  const WORDS = {
    who: '22 20 01', whoami: '22 20 01', about: '22 20 01', job: '22 20 02', work: '22 20 02', stack: '22 20 03', skills: '22 20 03',
    studies: '22 20 04', education: '22 20 04', links: '22 20 05', contact: '22 20 05', linkedin: '22 20 05', github: '22 20 05', projects: '22 20 06', foothold: '22 20 06', detour: '22 20 06', reset: '11 01',
  };

  // ---- the "ECU"
  let session = 1, seed = null, unlocked = false, tries = 0, until = 0;
  const hex = (n, w = 2) => n.toString(16).toUpperCase().padStart(w, '0');
  const no = (sid, code) => [0x7F, sid, code];
  const be32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  // Seed and key, the way you should never do it: the whole algorithm sits in front of the attacker.
  const key = (s) => (((s << 7) | (s >>> 25)) ^ 0x4D6F6465) >>> 0;

  const serve = (q) => {
    const [sid, sub] = q;
    switch (sid) {
      case 0x10:
        if (q.length !== 2) return no(sid, 0x13);
        if (sub !== 1 && sub !== 3) return no(sid, 0x12);
        session = sub; seed = null; unlocked = false;
        return [0x50, sub, 0x00, 0x32, 0x01, 0xF4];
      case 0x11:
        if (q.length !== 2) return no(sid, 0x13);
        if (sub !== 1) return no(sid, 0x12);
        session = 1; seed = null; unlocked = false;
        return [0x51, 0x01];
      case 0x19:
        return q.length === 3 && sub === 2 ? [0x59, 0x02, 0xFF] : no(sid, 0x12);
      case 0x22: {
        if (q.length !== 3) return no(sid, 0x13);
        const did = (q[1] << 8) | q[2], hit = DIDS[did];
        if (!hit) return no(sid, 0x31);
        if (did === 0xC0DE && !unlocked) return no(sid, 0x33);
        return [0x62, q[1], q[2], ...new TextEncoder().encode(hit[2])];
      }
      case 0x27:
        if (session !== 3) return no(sid, 0x7F);
        if (Date.now() < until) return no(sid, 0x37);
        if (sub === 1) {
          if (q.length !== 2) return no(sid, 0x13);
          if (unlocked) return [0x67, 0x01, 0, 0, 0, 0];
          seed = crypto.getRandomValues(new Uint32Array(1))[0];
          return [0x67, 0x01, ...be32(seed)];
        }
        if (sub === 2) {
          if (q.length !== 6) return no(sid, 0x13);
          if (seed === null) return no(sid, 0x24);
          const got = ((q[2] << 24) | (q[3] << 16) | (q[4] << 8) | q[5]) >>> 0, ok = got === key(seed);
          seed = null;
          if (ok) { unlocked = true; tries = 0; return [0x67, 0x02]; }
          if (++tries >= 3) { tries = 0; until = Date.now() + 10000; return no(sid, 0x36); }
          return no(sid, 0x35);
        }
        return no(sid, 0x12);
      case 0x3E:
        return q.length === 2 && sub === 0 ? [0x7E, 0x00] : no(sid, 0x12);
      default: return no(sid, 0x11);
    }
  };

  const meaning = (a) => {
    if (a[0] === 0x7F) return `Refused: ${NRC[a[2]]}.`;
    switch (a[0]) {
      case 0x50: return a[1] === 3 ? 'Extended session open. Security access (27 01) is available now.' : 'Default session.';
      case 0x51: return 'Restarting.';
      case 0x59: return 'No faults stored.';
      case 0x62: return new TextDecoder().decode(new Uint8Array(a.slice(3)));
      case 0x67: return a[1] === 2 ? 'Unlocked. Now read C0 DE.' : unlocked ? 'Already unlocked.' : 'That is the seed. Send back 27 02 and the four-byte key. The algorithm is somewhere you can read it.';
      default: return 'Still here.';
    }
  };

  // ---- ISO-TP segmentation
  const row = (id, b) => `${id}  [8]  ${[...b, ...Array(8 - b.length).fill(0)].map((x) => hex(x)).join(' ')}`;
  const frames = (id, m) => {
    if (m.length <= 7) return [row(id, [m.length, ...m])];
    const out = [row(id, [0x10 | (m.length >> 8), m.length & 255, ...m.slice(0, 6)])];
    for (let i = 6, n = 1; i < m.length; i += 7, n = (n + 1) & 15) out.push(row(id, [0x20 | n, ...m.slice(i, i + 7)]));
    return out;
  };

  // ---- log
  const line = (cls, text, tag = 'pre') => {
    const e = document.createElement(tag);
    e.className = cls; e.textContent = text; log.append(e);
    while (log.childElementCount > 160) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
    return e;
  };
  const links = (e) => {
    const parts = e.textContent.split('\n');
    e.textContent = '';
    parts.forEach((t, i) => {
      const a = document.createElement('a');
      a.href = 'https://' + (t.startsWith('linkedin') ? 'www.' : '') + t; a.rel = 'noopener'; a.textContent = t;
      if (i) e.append('\n');
      e.append(a);
    });
  };
  // "Title: text" lines become separate records
  const records = (e) => {
    const rows = e.textContent.split('\n').map((t) => {
      const cut = t.indexOf(': '), r = document.createElement('span'), b = document.createElement('b');
      r.className = 'record'; b.textContent = t.slice(0, cut);
      r.append(b, t.slice(cut + 2));
      return r;
    });
    e.replaceChildren(...rows);
  };
  const exchange = (q) => {
    const did = q[0] === 0x22 && q.length === 3 ? (q[1] << 8) | q[2] : 0;
    window.car?.pulse?.(did && DIDS[did] ? DIDS[did][1] : 'engine');
    const a = serve(q), bad = a[0] === 0x7F;
    frames('7E0', q).forEach((f) => line('tx', f));
    const rx = frames('7E8', a);
    line(bad ? 'no' : 'rx', rx[0]);
    if (rx.length > 1) {
      const d = document.createElement('details'), s = document.createElement('summary'), p = document.createElement('pre');
      s.textContent = `${rx.length - 1} more frames`;
      p.className = 'rx'; p.textContent = [row('7E0', [0x30]), ...rx.slice(1)].join('\n');
      d.append(s, p); log.append(d);
    }
    const said = line(bad ? 'said no' : 'said', meaning(a), 'p');
    if (did === 0x2005) links(said);
    if (did === 0x2006) records(said);
    if (a[0] === 0x51) window.car?.reboot?.(); // without car.js, window.car is the canvas itself
    log.scrollTop = log.scrollHeight;
  };

  const HELP = [
    '22 20 01   who I am', '22 20 02   current job', '22 20 03   stack', '22 20 04   studies', '22 20 05   links', '22 20 06   projects',
    '19 02 FF   stored faults', '10 03      extended session', '27 01      security access, a small challenge', 'scan       try every identifier', 'clear      empty the log',
  ].join('\n');

  let scanning = 0;
  const scan = () => {
    const run = ++scanning, list = Object.keys(DIDS).map(Number).sort((a, b) => a - b);
    line('tx', 'reading identifiers 0000 to FFFF');
    const step = (i) => {
      if (run !== scanning) return;
      if (i === list.length) { line('said', `${list.length} of 65536 answer. Read one with 22 and its number.`, 'p'); return; }
      const did = list[i], shut = did === 0xC0DE && !unlocked;
      window.car?.pulse?.(DIDS[did][1]);
      line(shut ? 'no' : 'rx', `22 ${hex(did >> 8)} ${hex(did & 255)}   ${shut ? 'refused, locked' : DIDS[did][0]}`);
      if (window.car && window.car.paused) step(i + 1); else setTimeout(step, 220, i + 1);
    };
    step(0);
  };

  const run = (raw) => {
    const text = raw.trim();
    if (!text) return;
    line('typed', `can0 > ${text}`);
    const word = text.toLowerCase();
    if (word === 'clear') { scanning++; log.replaceChildren(); return; }
    if (word === 'help' || word === '?') { line('rx', HELP); return; }
    if (word === 'scan') { scan(); return; }
    if (word === 'sudo' || word.startsWith('sudo ')) { line('said no', 'Control units have no sudo. Try 27 01.', 'p'); return; }
    const packed = (Object.hasOwn(WORDS, word) ? WORDS[word] : text).replace(/0x/gi, '').replace(/[\s,:]/g, '');
    if (!/^([0-9a-f]{2})+$/i.test(packed)) { line('said no', 'Not hex bytes, and not a word I know. Type help.', 'p'); return; }
    exchange(packed.match(/../g).map((b) => parseInt(b, 16)));
  };

  const past = [];
  let at = 0;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (input.value.trim()) { past.push(input.value); at = past.length; }
    run(input.value); input.value = '';
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    at = Math.max(0, Math.min(past.length, at + (e.key === 'ArrowUp' ? -1 : 1)));
    input.value = past[at] || '';
  });
  // a button starts from a clean log, typed requests pile up like in a real session
  $('keys').addEventListener('click', (e) => { const b = e.target.closest('[data-cmd]'); if (b) { scanning++; log.replaceChildren(); run(b.dataset.cmd); } });

  run('22 20 01');
})();
