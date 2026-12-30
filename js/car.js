// A car rasterised into characters: a small software renderer with a z-buffer, one cell = one glyph.
// In the hero it is a turning 3/4 view; scrolling to the terminal tips it into a top-down wiring map.
(() => {
  'use strict';
  const cv = document.getElementById('car');
  const ctx = cv && cv.getContext('2d');
  if (!ctx) return;

  const css = getComputedStyle(document.documentElement);
  const tok = (n) => css.getPropertyValue(n).trim();
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 60rem)');

  const NAMES = ['', '--color-car-1', '--color-car-2', '--color-car-3', '--color-car-4', '--color-car-5',
    '--color-bus', '--color-accent', '--color-error', '--color-ink', '--color-reply'];
  let PALETTE = NAMES; // the real colours are read in start()
  const BUS = 6, HOT = 7, RED = 8, INK = 9, REPLY = 10;
  const RAMP = '..::--=++*#%@@';
  const HEX = '0123456789ABCDEF';

  // ---- body: cross-sections along the length (front is -x), metres
  // x, halfwidth, sill z, widest z, shoulder halfwidth, shoulder z, roof halfwidth, roof z
  const ST = [
    [-2.25, 0.70, 0.24, 0.36, 0.62, 0.46, 0.40, 0.48],
    [-2.05, 0.88, 0.17, 0.40, 0.80, 0.55, 0.50, 0.57],
    [-1.70, 0.95, 0.14, 0.46, 0.88, 0.68, 0.50, 0.66],
    [-1.30, 0.97, 0.14, 0.50, 0.90, 0.76, 0.50, 0.72],
    [-0.85, 0.95, 0.14, 0.50, 0.88, 0.80, 0.62, 0.80],
    [-0.40, 0.94, 0.14, 0.50, 0.87, 0.82, 0.60, 1.02],
    [0.05, 0.94, 0.14, 0.50, 0.87, 0.84, 0.58, 1.15],
    [0.50, 0.95, 0.14, 0.52, 0.88, 0.86, 0.57, 1.16],
    [0.95, 0.98, 0.14, 0.55, 0.91, 0.90, 0.57, 1.09],
    [1.40, 1.00, 0.15, 0.57, 0.93, 0.93, 0.58, 0.99],
    [1.85, 0.98, 0.19, 0.58, 0.90, 0.93, 0.60, 0.93],
    [2.15, 0.92, 0.28, 0.58, 0.84, 0.88, 0.62, 0.89],
  ];
  const cat = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const ring = (u) => {
    const i = Math.min(ST.length - 2, Math.floor(u)), t = u - i;
    const p = [ST[Math.max(0, i - 1)], ST[i], ST[i + 1], ST[Math.min(ST.length - 1, i + 2)]];
    const v = ST[0].map((_, k) => cat(p[0][k], p[1][k], p[2][k], p[3][k], t));
    const [x, w, zs, zm, wb, zb, wr, zr] = v;
    return [[x, 0, zs], [x, w * 0.9, zs], [x, w, zm], [x, wb, zb], [x, wr, zr], [x, 0, zr + 0.02]];
  };
  const verts = [], tris = [], norms = []; // tri: a, b, c, material, then the normal at each corner
  const add = (p) => verts.push(p) - 1;
  const tri = (a, b, c, mat, out, soft) => {
    const A = verts[a], B = verts[b], C = verts[c];
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n);
    if (l < 1e-7) return;
    n = n.map((k) => k / l);
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map((k) => -k);
    if (!soft) { const k = norms.push(n) - 1; tris.push([a, b, c, mat, k, k, k]); return; }
    // body panels: corners share one normal with the next panel along the car, so light flows instead of breaking into triangles
    for (const k of soft) norms[k] = (norms[k] || [0, 0, 0]).map((q, j) => q + n[j] * l);
    tris.push([a, b, c, mat, ...soft]);
  };
  const quad = (a, b, c, d, mat, out, m, n) => { tri(a, b, c, mat, out, n && [m, n, n]); tri(a, c, d, mat, out, n && [m, n, m]); };
  const M = { UNDER: 0, SIDE: 1, SHOULDER: 2, GLASS: 3, TOP: 4, CAP: 5, WHEEL: 6, TYRE: 7 };
  const SEG = [M.UNDER, M.SIDE, M.SHOULDER, M.GLASS, M.TOP];

  const N = 48;
  for (const s of [-1, 1]) {
    let prev = null;
    const at = norms.length; norms.length += (N + 1) * 5; // one per section and strip
    for (let i = 0; i <= N; i++) {
      const cur = ring((i / N) * (ST.length - 1)).map(([x, y, z]) => add([x, y * s, z]));
      if (prev) {
        for (let k = 0; k < 5; k++) {
          const c = verts[prev[k]];
          const out = k === 0 ? [0, 0, -1] : k === 4 ? [0, 0, 1] : [0, s, k === 1 ? -0.1 : 0.4];
          if (c) quad(prev[k], cur[k], cur[k + 1], prev[k + 1], SEG[k], out, at + (i - 1) * 5 + k, at + i * 5 + k);
        }
      }
      if (i === 0 || i === N) for (let k = 1; k < 5; k++) tri(cur[0], cur[k], cur[k + 1], M.CAP, [i ? 1 : -1, 0, 0]);
      prev = cur;
    }
  }
  for (let i = 0; i < norms.length; i++) if (norms[i]) { const l = Math.hypot(...norms[i]) || 1; norms[i] = norms[i].map((k) => k / l); }
  const AXLES = [-1.36, 1.38], R = 0.345;
  for (const ax of AXLES) for (const s of [-1, 1]) {
    const hub = add([ax, s * 1.0, R]);
    let po = null, pi = null;
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * Math.PI * 2, x = ax + Math.cos(a) * R, z = R + Math.sin(a) * R;
      const o = add([x, s * 1.0, z]), n = add([x, s * 0.74, z]);
      if (po !== null) { tri(hub, po, o, M.WHEEL, [0, s, 0]); quad(po, o, n, pi, M.TYRE, [Math.cos(a), 0, Math.sin(a)]); }
      po = o; pi = n;
    }
  }

  // ---- the network inside: a generic layout, not any real car
  const NODES = {
    port: [-0.7, -0.4, 0.5, 'OBD port'], gateway: [-0.5, 0.1, 0.5, 'gateway'], brakes: [-1.5, -0.12, 0.5, 'brakes'],
    telematics: [0.18, -0.3, 1.02, 'telematics'], body: [0.3, 0.5, 0.55, 'body'], engine: [1.25, 0.0, 0.7, 'engine'],
  };
  const ENDS = ['brakes', 'telematics', 'body', 'engine'];
  const pulses = [];
  const pulse = (to, back) => {
    const t = ENDS.includes(to) ? to : ENDS[Math.floor(Math.random() * ENDS.length)];
    if (pulses.length < 8) pulses.push({ path: back ? [t, 'gateway', 'port'] : ['port', 'gateway', t], t: 0, back });
    if (!back) setTimeout(() => pulse(t, true), 650);
  };

  // ---- grid
  let W = 0, H = 0, cw = 7, ch = 13, cssW = 0, cssH = 0, zb, gl, co;
  const vx = new Float32Array(verts.length), vy = new Float32Array(verts.length), vd = new Float32Array(verts.length);
  const actions = document.querySelector('.actions'), hint = document.getElementById('hint'), panel = document.querySelector('.diag-panel');
  let np = 13, nw = 8, nameFont = '', carFont = '';
  let hintX = 0, hintY = 0; // cells the hint takes at the bottom left
  let beside = false, midX = 0, midY = 0, size = 1, edge = 0, trip = 1;
  const resize = () => {
    const r = cv.getBoundingClientRect(), dpr = Math.min(narrow.matches ? 3 : 2, devicePixelRatio || 1); // phones have 3 dots per pixel
    if (!r.width || !r.height) return;
    cssW = r.width; cssH = r.height;
    cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
    const px = narrow.matches ? Math.max(5, 8 / dpr, cssW / 150) : Math.max(8, cssW / 260); // small glyphs draw the car, larger ones the names
    np = narrow.matches ? 9 : Math.max(11, Math.min(15, cssW / 110));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const face = tok('--font-body');
    nameFont = `600 ${np}px ${face}`; carFont = `600 ${px}px ${face}`;
    ctx.font = nameFont; nw = ctx.measureText('M').width;
    ctx.font = carFont;
    ctx.textBaseline = 'top';
    cw = ctx.measureText('M').width; ch = px * 1.08;
    W = Math.ceil(cssW / cw); H = Math.ceil(cssH / ch);
    zb = new Float32Array(W * H); gl = new Uint16Array(W * H); co = new Uint8Array(W * H);
    // where the text leaves room: between the buttons and the hint on narrow screens, left of the terminal on wide ones
    const top = actions.getBoundingClientRect().bottom - r.top, end = hint.getBoundingClientRect().top - r.top;
    hintX = (document.getElementById('pause').getBoundingClientRect().right - r.left + 16) / cw; hintY = (end - 12) / ch;
    const fit = Math.min(cssW * 0.215, (end - top) / 1.8);
    beside = cssW > cssH && fit < cssW * 0.1;
    midX = beside ? cssW * 0.75 : cssW * 0.5;
    size = beside ? Math.min(cssW * 0.1, cssH * 0.3) : Math.max(fit, cssW * 0.12);
    midY = beside ? cssH * 0.52 : (top + end) / 2 - size * 0.24;
    trip = document.getElementById('diagnose').offsetTop || innerHeight; // scroll from the hero to the terminal
    edge = panel.offsetWidth ? panel.getBoundingClientRect().left - r.left - 16 : cssW;
  };

  const put = (x, y, c, k) => { if (x >= 0 && y >= 0 && x < W && y < H) { gl[y * W + x] = c; co[y * W + x] = k; } };
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t);
  const TURN = Math.PI * 2;
  let drag = 0, spin = 0, reveal = still.matches ? 1 : 0, clock = 0, pos = 0;
  const part = (a, b) => ease(Math.max(0, Math.min(1, (pos - a) / (b - a)))); // progress between two points of the way down

  const scene = () => {
    const p = part(0.12, 0.92), nar = narrow.matches;
    const yaw = lerp(0.45 + 0.26 * Math.sin(clock * 0.28) + drag, -Math.PI / 2, p); // nose up
    const pit = lerp(0.23, 1.42, p);
    const map = Math.min(cssH * 0.176, cssW * 0.135);
    const mx = Math.min(cssW / 2 - Math.min(cssW / 2 - 40, 600) * 0.62, edge - map * 1.05);
    const cx = nar ? midX : lerp(Math.max(cssW * 0.67, cssW / 2 + 180), mx, p);
    const cy = nar ? midY : lerp(cssH * 0.64, cssH * 0.53, p);
    const sc = nar ? size : lerp(Math.min(cssW * 0.128, cssH * 0.25, 230), map, p);
    const cy1 = Math.cos(yaw), sy1 = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
    const project = (x, y, z) => {
      z -= 0.55;
      const X = x * cy1 - y * sy1, Y = x * sy1 + y * cy1;
      const d = Y * cp - z * sp, u = Y * sp + z * cp, k = 11 / (11 + d);
      return [(cx + X * sc * k) / cw, (cy - u * sc * k) / ch, d];
    };
    // light from the upper left, in front of the car, brought into model space
    const lx = 0.35, ly = -0.72, L = [lx * cy1 + ly * sy1, -lx * sy1 + ly * cy1, 0.6];
    return { project, L, p, sp, cp };
  };

  const raster = (s) => {
    zb.fill(1e9); gl.fill(0); co.fill(0);
    // road
    const roll = (clock * 1.6) % 0.8;
    if (s.p < 0.6) for (let gx = -4.8; gx <= 4.8; gx += 0.8) for (let gy = -2.4; gy <= 2.41; gy += 1.2) {
      const x = gx + roll, k = Math.abs(x) > 4 || s.p > 0.35 ? 1 : 2; // short dashes along the way, dimmer at the ends
      walk(s.project(x, gy, 0), s.project(x + 0.42 * (1 - s.p / 0.6), gy, 0), (a, b, g) => {
        if (b < hintY || a > hintX) put(a, b, g === 45 ? 61 : g, k); // not under the hint
      });
    }
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i], q = s.project(v[0], v[1], v[2]);
      vx[i] = q[0]; vy[i] = q[1]; vd[i] = q[2];
    }
    const cut = -2.4 + reveal * 5;
    const glow = norms.map((n) => (n ? Math.max(0, n[0] * s.L[0] + n[1] * s.L[1] + n[2] * s.L[2]) : 0));
    for (const [a, b, c, mat, na, nb, nc] of tris) {
      const x0 = vx[a], y0 = vy[a], x1 = vx[b], y1 = vy[b], x2 = vx[c], y2 = vy[c];
      const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
      if (Math.abs(det) < 1e-6) continue;
      const A = verts[a], B = verts[b], C = verts[c];
      const X0 = Math.max(0, Math.floor(Math.min(x0, x1, x2))), X1 = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
      const Y0 = Math.max(0, Math.floor(Math.min(y0, y1, y2))), Y1 = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        const u = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / det;
        const v = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / det, w = 1 - u - v;
        if (u < -0.01 || v < -0.01 || w < -0.01) continue;
        const d = u * vd[a] + v * vd[b] + w * vd[c], i = y * W + x;
        if (d >= zb[i]) continue;
        const px = u * A[0] + v * B[0] + w * C[0], py = u * A[1] + v * B[1] + w * C[1], pz = u * A[2] + v * B[2] + w * C[2];
        if (px > cut) continue;
        zb[i] = d;
        shade(i, mat, u * glow[na] + v * glow[nb] + w * glow[nc], px, Math.abs(py), pz, s.p);
        if (cut - px < 0.35 && reveal < 1) { gl[i] = HEX.charCodeAt(Math.floor(Math.random() * 16)); co[i] = HOT; }
      }
    }
  };

  // brighten the cells on the outline, so the silhouette reads against the dark
  const outline = (p) => {
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, z = zb[i];
      if (z > 1e8 || co[i] > 5) continue;
      if (zb[i - 1] - z > 0.9 || zb[i + 1] - z > 0.9 || zb[i - W] - z > 0.9 || (p > 0.5 && zb[i + W] - z > 0.9)) {
        if (gl[i] < 33) gl[i] = 58;
        co[i] = Math.max(co[i], p > 0.5 ? 4 : 3);
      }
    }
  };

  const shade = (i, mat, lit, x, y, z, p) => {
    let l = 0.1 + lit * lit * 0.95, col = 0, chr = 0;
    if (mat === M.WHEEL) {
      const ax = x < 0 ? AXLES[0] : AXLES[1], dx = x - ax, dz = z - R, r = Math.hypot(dx, dz);
      if (r > 0.25) { chr = 35; col = 1; }
      else if (r < 0.06 || Math.cos(5 * (Math.atan2(dz, dx) + spin)) > 0.25) { chr = 37; col = 4; }
      else { chr = 46; col = 1; }
    } else if (mat === M.TYRE) { chr = 61; col = 1; }
    else if (mat === M.UNDER) { chr = 46; col = 1; }
    else {
      const side = mat === M.SIDE || mat === M.SHOULDER;
      if (side) {
        const ax = x < 0 ? AXLES[0] : AXLES[1];
        if (Math.hypot(x - ax, z - R) < 0.42) { gl[i] = 32; co[i] = 1; return; }
        if (x < -1.8 && x > -2.16 && mat === M.SHOULDER && z > 0.47) { gl[i] = 64; co[i] = HOT; return; }
        if (x > 0.55 && x < 1.2 && z > 0.42 && z < 0.76) { gl[i] = 47; co[i] = 1; return; }
        if ((Math.abs(x + 0.62) < 0.025 || Math.abs(x - 0.42) < 0.025) && z > 0.22) { gl[i] = 124; co[i] = 1; return; }
      }
      if (mat === M.CAP && x > 0 && z > 0.6 && z < 0.8) { gl[i] = 61; co[i] = RED; return; }
      if (mat === M.CAP && z < 0.42) { gl[i] = 35; co[i] = 1; return; }
      const glass = (mat === M.GLASS && x > -0.62 && x < 1.0) || (mat === M.TOP && x > -0.86 && x < -0.1);
      if (glass && p > 0.5) { gl[i] = 32; co[i] = 1; return; }
      if (glass) { gl[i] = lit > 0.62 ? 47 : 58; co[i] = lit > 0.62 ? 2 : 1; return; }
      if (mat === M.TOP && x > 0.85 && x < 1.75 && y < 0.5 && Math.floor(x * 9) % 2) { gl[i] = 45; co[i] = 1; return; }
      if (mat === M.GLASS) l = Math.min(l, lerp(1, 0.42, Math.max(0, Math.min(1, (x + 1.3) / 0.4)))); // pillars: too small for a highlight, it would read as a stray triangle
      if (side) l *= 1 - 0.55 * ease(Math.max(0, Math.min(1, (x - 1.1) / 0.95))); // the highlight fades out over the rear wheel
      l = Math.min(1, l);
      if (p > 0) l = l * (1 - 0.62 * p);
      chr = RAMP.charCodeAt(Math.min(RAMP.length - 1, Math.floor(l * RAMP.length)));
      col = 1 + Math.min(4, Math.floor(l * 5));
    }
    if (p > 0.5 && col > 2) col = 2;
    gl[i] = chr; co[i] = col;
  };

  const walk = (a, b, fn) => {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]))));
    const sl = Math.abs(b[1] - a[1]) / (Math.abs(b[0] - a[0]) + 1e-6);
    const g = sl < 0.35 ? 45 : sl > 2.4 ? 124 : (b[1] - a[1]) * (b[0] - a[0]) > 0 ? 92 : 47;
    for (let i = 0; i <= n; i++) fn(Math.round(lerp(a[0], b[0], i / n)), Math.round(lerp(a[1], b[1], i / n)), g, i / n);
  };
  const marks = [];
  const harness = (s) => {
    const cut = -2.4 + reveal * 5, at = {}; // grows with the body, same sweep
    const grow = (from, to) => (x, y, g, t) => {
      const left = cut - lerp(from, to, t);
      if (left < 0) return;
      if (left < 0.35 && reveal < 1) put(x, y, HEX.charCodeAt(Math.floor(Math.random() * 16)), HOT); else put(x, y, g, BUS);
    };
    for (const k in NODES) at[k] = s.project(NODES[k][0], NODES[k][1], NODES[k][2]);
    for (const k in NODES) if (k !== 'gateway') walk(at.gateway, at[k], grow(NODES.gateway[0], NODES[k][0]));
    if (reveal >= 1) for (const u of pulses) {
      const cells = [];
      for (let i = 0; i < 2; i++) walk(at[u.path[i]], at[u.path[i + 1]], (x, y) => cells.push([x, y]));
      const h = Math.floor(ease(Math.min(1, u.t)) * (cells.length + 5));
      for (let k = 0; k < 6; k++) {
        const c = cells[h - k];
        if (c) put(c[0], c[1], HEX.charCodeAt((h * 7 + k * 5) % 16), u.back ? REPLY : k < 4 ? HOT : BUS);
      }
    }
    marks.length = 0;
    for (const k in NODES) {
      const shown = (cut - NODES[k][0]) / 0.05; // letters of the name typed so far
      if (shown < 0) continue;
      const x = Math.round(at[k][0]), y = Math.round(at[k][1]);
      put(x, y, 35, HOT);
      // names are typed once the car is clear of the terminal
      const name = s.p > 0.9 ? ` ${NODES[k][3]} `.slice(0, Math.max(0, Math.floor(Math.min(shown, (s.p - 0.9) * 150)))) : '';
      marks.push({ x, y, name, left: NODES[k][1] < -0.2 ? NODES[k][3].length + 2 : 0 }); // names on the left keep off the wires
    }
  };

  // the car passes behind the words: a dark cloud around each of them swallows its characters
  const words = ['.hero h1', '.lead', '.actions', '.diag h2', '.diag-panel > p', '.keys', '.term'].map((q) => document.querySelector(q));
  const range = document.createRange();
  const cloud = (p) => {
    const r = cv.getBoundingClientRect(), soft = 14 + 110 * (1 - p);
    for (const el of words) {
      range.selectNodeContents(el);
      const b = (el.matches('.term') ? el : range).getBoundingClientRect();
      const l = b.left - r.left, t = b.top - r.top, e = b.right - r.left, d = b.bottom - r.top;
      if (!b.width || d + soft < 0 || t - soft > cssH) continue;
      const x0 = Math.max(0, Math.floor((l - soft) / cw)), x1 = Math.min(W, Math.ceil((e + soft) / cw));
      const y0 = Math.max(0, Math.floor((t - soft) / ch)), y1 = Math.min(H, Math.ceil((d + soft) / ch));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = y * W + x;
        if (!gl[i]) continue;
        const X = (x + 0.5) * cw, Y = (y + 0.5) * ch, u = (X - l) / 26, v = (Y - t) / 26;
        const far = Math.hypot(Math.max(l - X, X - e, 0), Math.max(t - Y, Y - d, 0)) / soft;
        const thin = far + 0.16 * (Math.sin(u * 0.9 + v * 0.6) + Math.sin(u * 0.4 - v * 1.3)) * Math.min(1, far * 4); // uneven edge, like smoke
        if (thin < 0.3) gl[i] = 0;
        else if (thin < 1) {
          const lit = (thin - 0.3) / 0.7;
          if (((x * 7 + y * 13) % 10) / 10 > lit * 1.6) gl[i] = 0;
          else if (co[i] < 6 || lit < 0.5) co[i] = Math.min(co[i], 1 + Math.floor(lit * 4));
        }
      }
    }
  };

  const paint = () => {
    ctx.clearRect(0, 0, cssW, cssH);
    // nodes and names sit on top in their own size: empty the cells under them, unless a cloud already took the node
    const seen = marks.filter((m) => m.x >= 0 && m.y >= 0 && m.x < W && m.y < H && gl[m.y * W + m.x] === 35 && co[m.y * W + m.x] === HOT);
    for (const m of seen) {
      m.px = (m.x + 0.5) * cw - 1.5 * nw; m.py = (m.y + 0.5) * ch - np / 2;
      m.nx = m.left ? m.px - m.left * nw : m.px + 3 * nw;
      const a = m.name && m.left ? m.nx : m.px, b = m.px + 3 * nw + (m.left ? 0 : m.name.length * nw);
      for (let y = Math.max(0, Math.floor(m.py / ch)); y < Math.min(H, (m.py + np) / ch); y++) {
        for (let x = Math.max(0, Math.floor(a / cw)); x < Math.min(W, b / cw); x++) gl[y * W + x] = 0;
      }
    }
    // one string per row and colour: far fewer draw calls than one per character
    ctx.font = carFont;
    for (let y = 0; y < H; y++) {
      const rows = [], from = [], to = [];
      for (let x = 0, i = y * W; x < W; x++, i++) {
        const k = co[i];
        if (!k || gl[i] <= 32) continue;
        if (!rows[k]) { rows[k] = ''; from[k] = to[k] = x; }
        rows[k] += ' '.repeat(x - to[k]) + String.fromCharCode(gl[i]); to[k] = x + 1;
      }
      for (let k = 1; k < PALETTE.length; k++) if (rows[k]) { ctx.fillStyle = PALETTE[k]; ctx.fillText(rows[k], from[k] * cw, y * ch); }
    }
    ctx.font = nameFont;
    for (const m of seen) {
      ctx.fillStyle = PALETTE[HOT]; ctx.fillText('[#]', m.px, m.py);
      if (m.name) { ctx.fillStyle = PALETTE[INK]; ctx.fillText(m.name, m.nx, m.py); }
    }
  };

  const target = () => (narrow.matches ? 0 : Math.min(1, scrollY / trip));
  const draw = () => {
    if (!W) return;
    const gone = narrow.matches ? 0 : part(0.01, 0.11); // the hint makes way for the car
    hint.style.opacity = 1 - gone; hint.classList.toggle('gone', gone === 1);
    const s = scene(); raster(s); outline(s.p); harness(s); if (!narrow.matches && pos > 0.01) cloud(s.p); paint();
  };

  let paused = still.matches, visible = true, last = 0, idle = 0, queued = false;
  const loop = (t) => {
    if (paused || !visible || document.hidden) { queued = false; return; }
    requestAnimationFrame(loop);
    const dt = (t - last) / 1000;
    if (dt < 0.031) return;
    last = t;
    const st = Math.min(dt, 0.1);
    clock += st; spin -= st * 3;
    if (pos < 0.12 && !from) drag -= Math.round((drag + 2) / TURN) * TURN; // forget whole turns, or scrolling would unwind them
    reveal = Math.min(1, reveal + st / 1.5);
    pos += (target() - pos) * (reveal < 0.1 ? 1 : Math.min(1, st * 9)); // on a reload halfway down, start there instead of gliding from the hero
    for (let i = pulses.length - 1; i >= 0; i--) if ((pulses[i].t += st / 0.75) > 1.15) pulses.splice(i, 1);
    if (reveal >= 1 && (idle += st) > 2.2) { idle = 0; pulse(); }
    draw();
  };
  const wake = () => {
    if (paused || !visible || document.hidden) return;
    if (!queued) { queued = true; last = performance.now(); requestAnimationFrame(loop); }
  };
  const settle = () => { if (paused) { pos = target() > 0.5 ? 1 : 0; reveal = 1; draw(); } };

  const room = new ResizeObserver(() => { resize(); draw(); });
  const start = () => {
    PALETTE = NAMES.map((n) => n && tok(n));
    resize(); pos = target(); draw(); wake();
    room.observe(cv); room.observe(panel); // the terminal appears after this script
    new IntersectionObserver((e) => { visible = e[0].isIntersecting; wake(); }).observe(cv);
    document.addEventListener('visibilitychange', wake);
    addEventListener('scroll', settle, { passive: true });
  };

  let from = null;
  cv.addEventListener('pointerdown', (e) => { from = [e.clientX, drag]; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => { if (from) { drag = from[1] + (e.clientX - from[0]) / 160; if (paused) draw(); } });
  for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { from = null; });

  const btn = document.getElementById('pause');
  const label = () => { btn.textContent = paused ? 'Play animation' : 'Pause animation'; };
  const setPaused = (v) => {
    paused = v; label();
    document.dispatchEvent(new CustomEvent('motion', { detail: paused }));
    if (paused) settle(); else wake();
  };
  btn.addEventListener('click', () => setPaused(!paused));
  still.addEventListener('change', () => setPaused(still.matches));
  label();

  window.car = {
    pulse: (to) => { if (!paused) pulse(to); },
    reboot: () => { if (!paused) { reveal = 0; pulses.length = 0; } },
    get paused() { return paused; },
  };
  // Safari can run this before the stylesheets arrive: with no colours yet, the car would be drawn in black and stay so
  if ([...document.querySelectorAll('link[rel="stylesheet"]')].every((l) => l.sheet)) start();
  else addEventListener('load', start, { once: true });
})();
