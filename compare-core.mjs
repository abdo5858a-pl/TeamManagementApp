/* Drawing compare: the picture maths. No page or PDF code here.
   ink = how dark a pixel is (0 white … 255). Coordinates outside this file are in points of the old page. */

export function inkOf(img) { const d = img.data, n = d.length >> 2, o = new Uint8Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) o[i] = 255-Math.min(d[j], d[j+1], d[j+2]); return o; }

/* 1 wherever there is ink above t within r pixels (square) */
export function near(ink, w, h, r, t = 45) {
  const a = new Uint8Array(w*h), o = new Uint8Array(w*h);
  for (let y = 0; y < h; y++) { let last = -1e9; const s = y*w; for (let x = 0; x < w+r; x++) { if (x < w && ink[s+x] > t) last = x; if (x >= r && x-last <= 2*r) a[s+x-r] = 1; } }
  if (!r) return a;
  const last = new Int32Array(w).fill(-1e9);
  for (let y = 0; y < h+r; y++) for (let x = 0, s = y*w, q = (y-r)*w; x < w; x++) { if (y < h && a[s+x]) last[x] = y; if (y >= r && y-last[x] <= 2*r) o[q+x] = 1; }
  return o;
}

/* boxes: places where the written text changed, so every pixel counts there. Returns ink only in old, and only in new */
export function split(A, B, w, h, r, boxes = []) {
  const nA = near(A, w, h, r), nB = near(B, w, h, r);
  for (const b of boxes) for (let y = Math.max(0, Math.floor(b[1])); y < Math.min(h, b[3]); y++) for (let x = Math.max(0, Math.floor(b[0])); x < Math.min(w, b[2]); x++) { const i = y*w+x; nA[i] = A[i] > 90 ? 1 : 0; nB[i] = B[i] > 90 ? 1 : 0; }
  const rem = new Uint8Array(w*h), add = new Uint8Array(w*h);
  for (let i = 0; i < rem.length; i++) { if (A[i] && !nB[i]) rem[i] = A[i]; if (B[i] && !nA[i]) add[i] = B[i]; }
  return { rem, add };
}

export const RED = [214, 40, 24], GREEN = [0, 140, 62], GREY = [120, 126, 138];
export function paint(img, A, B, rem, add) {
  const d = img.data;
  for (let i = 0, j = 0; i < A.length; i++, j += 4) {
    const c = rem[i] > 20 ? RED : add[i] > 20 ? GREEN : GREY, k = Math.max(A[i], B[i])/255;
    d[j] = 255-(255-c[0])*k; d[j+1] = 255-(255-c[1])*k; d[j+2] = 255-(255-c[2])*k; d[j+3] = 255;
  }
}

/* groups changed pixels that sit close together. s = pixels per point; texts = [{side:'a'|'b', s, box}] (points) */
export function regions(rem, add, w, h, s, texts = []) {
  const C = 3*s, cw = Math.ceil(w/C)+1, ch = Math.ceil(h/C)+1, nr = new Uint32Array(cw*ch), na = new Uint32Array(cw*ch), tx = new Uint8Array(cw*ch);
  const cx = new Int32Array(w); for (let x = 0; x < w; x++) cx[x] = x/C | 0;
  for (let y = 0; y < h; y++) { const q = (y/C | 0)*cw, r0 = y*w; for (let x = 0; x < w; x++) { if (rem[r0+x] > 110) nr[q+cx[x]]++; if (add[r0+x] > 110) na[q+cx[x]]++; } }
  const clamp = (v, m) => Math.max(0, Math.min(m-1, v)), cell = (x, y) => clamp(y/3 | 0, ch)*cw+clamp(x/3 | 0, cw);
  for (const t of texts) for (let y = t.box[1]; y <= t.box[3]+2.9; y += 3) for (let x = t.box[0]; x <= t.box[2]+2.9; x += 3) tx[cell(Math.min(x, t.box[2]), Math.min(y, t.box[3]))] = 1;
  const on = i => nr[i]+na[i] > 0 || tx[i], lab = new Int32Array(cw*ch), out = [], G = 2;
  for (let i0 = 0; i0 < lab.length; i0++) { if (lab[i0] || !on(i0)) continue;
    const id = out.length+1, g = { rem: 0, add: 0, text: false, x0: 1e9, y0: 1e9, x1: -1, y1: -1, a: [], b: [] }, st = [i0]; lab[i0] = id; out.push(g);
    while (st.length) { const i = st.pop(), x = i%cw, y = i/cw | 0; g.rem += nr[i]; g.add += na[i]; if (tx[i]) g.text = true;
      g.x0 = Math.min(g.x0, x); g.x1 = Math.max(g.x1, x); g.y0 = Math.min(g.y0, y); g.y1 = Math.max(g.y1, y);
      for (let v = Math.max(0, y-G); v <= Math.min(ch-1, y+G); v++) for (let u = Math.max(0, x-G); u <= Math.min(cw-1, x+G); u++) { const j = v*cw+u; if (!lab[j] && on(j)) { lab[j] = id; st.push(j); } } } }
  for (const t of texts) out[lab[cell((t.box[0]+t.box[2])/2, (t.box[1]+t.box[3])/2)]-1]?.[t.side].push(t);
  const least = .8*s*s; /* specks smaller than this are drawing noise */
  return out.filter(g => g.text || g.rem+g.add >= least).map(g => {
    /* the same words on both sides only moved, so they are not listed as a change of text */
    const words = l => l.sort((p, q) => Math.abs(p.box[1]-q.box[1]) > 4 ? p.box[1]-q.box[1] : p.box[0]-q.box[0]).map(t => t.s), a = words(g.a), b = words(g.b);
    for (let i = a.length-1; i >= 0; i--) { const j = b.indexOf(a[i]); if (j >= 0) { a.splice(i, 1); b.splice(j, 1); } }
    const n = g.rem+g.add || 1, kind = (g.rem/n < .06 && !a.length) ? 'add' : (g.add/n < .06 && !b.length) ? 'rem' : 'mod';
    return { box: [g.x0*3, g.y0*3, (g.x1+1)*3, (g.y1+1)*3], kind, from: a.join(' '), to: b.join(' '), size: g.rem+g.add };
  }).sort((p, q) => { const d = p.box[1]-q.box[1]; return Math.abs(d) > 40 ? d : p.box[0]-q.box[0]; });
}

/* texts of the two pages that have no twin at the same place. tol in points */
export function textDiff(a, b, tol = 3) {
  const used = new Set(), out = [], mid = t => [(t.box[0]+t.box[2])/2, (t.box[1]+t.box[3])/2];
  for (const t of a) { const p = mid(t); let best = -1, bd = tol; b.forEach((u, i) => { if (used.has(i) || u.s !== t.s) return; const q = mid(u), d = Math.hypot(p[0]-q[0], p[1]-q[1]); if (d <= bd) { bd = d; best = i; } }); if (best < 0) out.push({ ...t, side: 'a' }); else used.add(best); }
  b.forEach((u, i) => { if (!used.has(i)) out.push({ ...u, side: 'b' }); }); return out;
}

/* ---------- lining the two pages up ---------- */
function pool(ink, w, h, f) { const pw = Math.ceil(w/f), ph = Math.ceil(h/f), o = new Uint8Array(pw*ph); for (let y = 0; y < h; y++) { const q = (y/f | 0)*pw, r = y*w; for (let x = 0; x < w; x++) if (ink[r+x] > 90) o[q+(x/f | 0)] = 1; } return { o, w: pw, h: ph }; }
/* returns how far (pixels) the new page must move to sit on the old one. zone = [x0,y0,x1,y1] limits which old lines are used */
export function align(A, B, w, h, zone, reach = .1) {
  const level = (f, seeds, R, max) => { const a = pool(A, w, h, f), b = pool(B, w, h, f), z = zone ? zone.map(v => v/f) : [0, 0, a.w, a.h], P = [];
    for (let y = Math.max(0, z[1] | 0); y < Math.min(a.h, z[3]); y++) for (let x = Math.max(0, z[0] | 0); x < Math.min(a.w, z[2]); x++) if (a.o[y*a.w+x]) P.push(x, y);
    const n = P.length/2, k = Math.max(1, n/max), best = []; if (n < 12) return null;
    const score = (dx, dy) => { let c = 0, m = 0; for (let i = 0; i < n; i += k) { const j = (i | 0)*2, x = P[j]-dx, y = P[j+1]-dy; m++; if (x >= 0 && y >= 0 && x < b.w && y < b.h && b.o[y*b.w+x]) c++; } return c/m; };
    for (const [sx, sy] of seeds) for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const X = Math.round(sx/f)+dx, Y = Math.round(sy/f)+dy; best.push([score(X, Y)-1e-5*Math.hypot(X, Y), X*f, Y*f]); }
    return best.sort((p, q) => q[0]-p[0]); };
  const c = level(8, [[0, 0]], Math.ceil(Math.max(w, h)*reach/8), 1500); if (!c) return null;
  const top = [[0, 0]]; for (const [, x, y] of c) { if (top.length > 5) break; if (top.every(t => Math.hypot(t[0]-x, t[1]-y) > 12)) top.push([x, y]); }
  const m = level(2, top, 5, 2500), f = level(1, [[0, 0], ...m.slice(0, 2).map(v => [v[1], v[2]])], 2, 6000), zero = f.find(v => v[1] === 0 && v[2] === 0);
  const r = zero && f[0][0] < zero[0]+.02 ? zero : f[0]; return { score: r[0], dx: r[1], dy: r[2] };
}

/* ---------- pictures: every colour counts, not only dark on white ---------- */
/* lines and edges of any picture, for lining up */
export function edges(img) { const { data: d, width: w, height: h } = img, o = new Uint8Array(w*h), g = i => d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11; for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) { const i = y*w+x, v = g(i); if (Math.abs(v-g(i-1))+Math.abs(v-g(i-w)) > 40) o[i] = 255; } return o; }
function reach(c, w, h, r, pick) { let a = c; for (const step of [1, w]) { const o = a.slice(); for (let k = 1; k <= r; k++) { const s = k*step; if (step === 1) for (let y = 0; y < h; y++) { const e = (y+1)*w; for (let i = y*w; i < e; i++) { if (i+s < e) o[i] = pick(o[i], a[i+s]); if (i-s >= y*w) o[i] = pick(o[i], a[i-s]); } } else for (let i = 0; i < o.length; i++) { if (i+s < o.length) o[i] = pick(o[i], a[i+s]); if (i-s >= 0) o[i] = pick(o[i], a[i-s]); } } a = o; } return a; }
const lower = (p, q) => p < q ? p : q, upper = (p, q) => p > q ? p : q;
/* a pixel changed when its colour is outside everything the other picture has within r pixels */
export function splitColour(IA, IB, r, t = 60) {
  const w = IA.width, h = IA.height, n = w*h, rem = new Uint8Array(n), add = new Uint8Array(n);
  for (let c = 0; c < 3; c++) { const A = new Uint8Array(n), B = new Uint8Array(n); for (let i = 0, j = c; i < n; i++, j += 4) { A[i] = IA.data[j]; B[i] = IB.data[j]; }
    const out = (P, Q, o) => { const lo = reach(Q, w, h, r, lower), hi = reach(Q, w, h, r, upper); for (let i = 0; i < n; i++) { const d = P[i] < lo[i] ? lo[i]-P[i] : P[i] > hi[i] ? P[i]-hi[i] : 0; if (d > o[i]) o[i] = d; } }; out(A, B, rem); out(B, A, add); }
  for (let i = 0; i < n; i++) { rem[i] = rem[i] > t ? 255 : 0; add[i] = add[i] > t ? 255 : 0; } return { rem, add };
}
export function paintColour(img, IA, IB, rem, add) { const d = img.data, a = IA.data, b = IB.data; for (let i = 0, j = 0; i < rem.length; i++, j += 4) { const s = rem[i] && !add[i] ? a : b, l = s[j]*.3+s[j+1]*.59+s[j+2]*.11; if (rem[i] || add[i]) { const c = rem[i] && add[i] ? [201, 122, 0] : rem[i] ? RED : GREEN, k = .35*l; d[j] = c[0]*.65+k; d[j+1] = c[1]*.65+k; d[j+2] = c[2]*.65+k; } else d[j] = d[j+1] = d[j+2] = 255-(255-l)*.45; d[j+3] = 255; } }
