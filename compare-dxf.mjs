/* Drawing compare: DXF files. Reads the lines, arcs, circles, curves and texts of model space and finds which of them
   are not in the other file, by their real coordinates. Nothing here touches the page. */

/* ---------- reading ---------- */
function decode(data) {
  if (new TextDecoder('latin1').decode(data.subarray(0, 22)).startsWith('AutoCAD Binary DXF')) throw Object.assign(new Error('binary'), { why: 'dxfbin' });
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data); } catch (e) { const cp = /ANSI_(\d+)/.exec(new TextDecoder('latin1').decode(data.subarray(0, 4000)))?.[1] || '1252'; try { return new TextDecoder('windows-'+cp).decode(data); } catch (e2) { return new TextDecoder('windows-1252').decode(data); } }
}
const TOMM = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 };
const mul = (m, n) => [m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1], m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3], m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]], at = (m, x, y) => [m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]], RAD = Math.PI/180;
const plain = s => s.replace(/%%c/gi, 'Ø').replace(/%%d/gi, '°').replace(/%%p/gi, '±').replace(/%%[uok]/gi, '').replace(/\\U\+([0-9a-f]{4})/gi, (m, h) => String.fromCharCode(parseInt(h, 16)));
const mtext = s => plain(s.replace(/\\\\/g, '\u0001').replace(/\\P/g, '\n').replace(/\\~/g, ' ').replace(/\\S([^;]*);/g, (m, t) => t.replace(/[#^]/g, '/')).replace(/\\[ACcFfHhTQWp][^;\\{}]*;/g, '').replace(/\\[LlOoKk]/g, '').replace(/\\([{}])/g, (m, c) => c === '{' ? '\u0002' : '\u0003').replace(/[{}]/g, '').replace(/\u0002/g, '{').replace(/\u0003/g, '}').replace(/\u0001/g, '\\'));

export function readDXF(data) {
  const L = decode(data).split(/\r\n|\r|\n/), G = []; for (let i = 0; i+1 < L.length; i += 2) G.push([parseInt(L[i], 10), L[i+1]]);
  if (!G.some(g => g[0] === 0 && g[1].trim() === 'SECTION')) throw Object.assign(new Error('not dxf'), { why: 'bad' });
  const blocks = new Map(), hidden = new Set(), ents = []; let sec = '', unit = 0, blk = null, cur = null;
  const val = (g, c, d = 0) => { for (const x of g) if (x[0] === c) { const v = parseFloat(x[1]); return Number.isFinite(v) ? v : d; } return d; }, str = (g, c, d = '') => (g.find(x => x[0] === c)?.[1] ?? d);
  const done = () => { if (!cur) return; const { t, g } = cur; cur = null; if (t === 'LAYER' && sec === 'TABLES') { if (val(g, 70) & 1 || val(g, 62, 7) < 0) hidden.add(str(g, 2).trim()); } else if (sec === 'BLOCKS') { if (t === 'BLOCK') { blk = { x: val(g, 10), y: val(g, 20), e: [] }; blocks.set(str(g, 2).trim(), blk); } else if (t === 'ENDBLK') blk = null; else blk?.e.push({ t, g }); } else if (sec === 'ENTITIES') ents.push({ t, g }); };
  for (let i = 0; i < G.length; i++) { const [c, v] = G[i]; if (c === 0) { done(); const t = v.trim(); if (t === 'SECTION') { sec = (G[i+1]?.[1] || '').trim(); i++; } else if (t === 'ENDSEC') sec = ''; else if (sec === 'TABLES' || sec === 'BLOCKS' || sec === 'ENTITIES') cur = { t, g: [] }; } else if (c === 9 && v.trim() === '$INSUNITS') unit = parseInt(G[i+1]?.[1], 10) || 0; else cur?.g.push(G[i]); }
  done();

  const out = [], skipped = {}, k0 = TOMM[unit] || 1;
  const seg = (p, q) => { if (Math.hypot(p[0]-q[0], p[1]-q[1]) > 1e-9) out.push({ t: 's', v: [p[0], p[1], q[0], q[1]], n: [] }); };
  const curve = P => { if (P.length === 2) seg(P[0], P[1]); else if (P.length > 2) out.push({ t: 'p', v: P.flat(), n: [] }); };
  const arc = (m, x, y, r, a0, a1) => { /* angles in radians, counter-clockwise */
    if (!(r > 0)) return; while (a1 <= a0+1e-9) a1 += 2*Math.PI; const full = a1-a0 > 2*Math.PI-1e-6, sx = Math.hypot(m[0], m[1]), sy = Math.hypot(m[2], m[3]), det = m[0]*m[3]-m[1]*m[2];
    if (Math.abs(sx-sy) > 1e-6*sx || Math.abs(m[0]*m[2]+m[1]*m[3]) > 1e-6*sx*sy) { curve(Array.from({ length: 65 }, (_, i) => { const a = a0+(a1-a0)*i/64; return at(m, x+r*Math.cos(a), y+r*Math.sin(a)); })); return; }
    const c = at(m, x, y); if (full) { out.push({ t: 'c', v: c, n: [r*sx] }); return; }
    let p = at(m, x+r*Math.cos(a0), y+r*Math.sin(a0)), q = at(m, x+r*Math.cos(a1), y+r*Math.sin(a1)); if (det < 0) [p, q] = [q, p]; out.push({ t: 'a', v: [...c, ...p, ...q], n: [r*sx] }); };
  const bulge = (m, p, q, b) => { if (Math.abs(b) < 1e-9) { seg(at(m, p[0], p[1]), at(m, q[0], q[1])); return; } const d = Math.hypot(q[0]-p[0], q[1]-p[1]); if (d < 1e-9) return; const r = d*(1+b*b)/(4*Math.abs(b)), h = (1-b*b)/(4*b), cx = (p[0]+q[0])/2-(q[1]-p[1])*h, cy = (p[1]+q[1])/2+(q[0]-p[0])*h, A = Math.atan2(p[1]-cy, p[0]-cx), B = Math.atan2(q[1]-cy, q[0]-cx); b > 0 ? arc(m, cx, cy, r, A, B) : arc(m, cx, cy, r, B, A); };
  const poly = (m, V, closed) => { for (let i = 0; i+1 < V.length; i++) bulge(m, V[i], V[i+1], V[i][2]); if (closed && V.length > 1) bulge(m, V.at(-1), V[0], V.at(-1)[2]); };
  const text = (m, s, x, y, h, a, ax, ay, w = 0) => { s = s.replace(/[ \t]+/g, ' ').trim(); if (!s || !(h > 0)) return; const p = at(m, x, y), d = [m[0]*Math.cos(a)+m[2]*Math.sin(a), m[1]*Math.cos(a)+m[3]*Math.sin(a)], k = Math.hypot(m[2], m[3]) || 1; out.push({ t: 't', v: p, n: [h*k, Math.atan2(d[1], d[0]), ax, ay], s, w: w*k }); };
  const pairs = (g, cx, cy) => { const P = []; for (const [c, v] of g) if (c === cx) P.push([parseFloat(v), 0, 0]); else if (c === cy && P.length) P.at(-1)[1] = parseFloat(v); return P; };
  let budget = 600000;
  const run = (list, m, depth) => { for (let i = 0; i < list.length; i++) { const { t, g } = list[i]; if (--budget < 0) return; if (val(g, 60) === 1 || hidden.has(str(g, 8).trim())) continue;
    const M = val(g, 230, 1) < 0 ? mul(m, [-1, 0, 0, 1, 0, 0]) : m, x = val(g, 10), y = val(g, 20);
    if (t === 'LINE') seg(at(m, x, y), at(m, val(g, 11), val(g, 21)));
    else if (t === 'CIRCLE') arc(M, x, y, val(g, 40), 0, 2*Math.PI); else if (t === 'ARC') arc(M, x, y, val(g, 40), val(g, 50)*RAD, val(g, 51)*RAD);
    else if (t === 'LWPOLYLINE') { const V = []; for (const [c, v] of g) { const f = parseFloat(v); if (c === 10) V.push([f, 0, 0]); else if (c === 20 && V.length) V.at(-1)[1] = f; else if (c === 42 && V.length) V.at(-1)[2] = f; } poly(M, V, val(g, 70) & 1); }
    else if (t === 'POLYLINE') { const V = [], fl = val(g, 70); while (list[i+1]?.t === 'VERTEX') { const q = list[++i].g; if (!(val(q, 70) & 16)) V.push([val(q, 10), val(q, 20), val(q, 42)]); } if (fl & 80) skipped.MESH = (skipped.MESH || 0)+1; else poly(M, V, fl & 1); }
    else if (t === 'ELLIPSE') { const mx = val(g, 11), my = val(g, 21), r = val(g, 40, 1)*(val(g, 230, 1) < 0 ? -1 : 1), a0 = val(g, 41), a1 = val(g, 42, 2*Math.PI); curve(Array.from({ length: 73 }, (_, j) => { const a = a0+((a1 <= a0 ? a1+2*Math.PI : a1)-a0)*j/72, c = Math.cos(a), s = Math.sin(a)*r; return at(m, x+mx*c-my*s, y+my*c+mx*s); })); }
    else if (t === 'SPLINE') { const P = pairs(g, 10, 20), F = pairs(g, 11, 21), K = g.filter(c => c[0] === 40).map(c => parseFloat(c[1])), W = g.filter(c => c[0] === 41).map(c => parseFloat(c[1])), d = val(g, 71, 3); curve((P.length > d && K.length >= P.length+d+1 ? nurbs(P, K, W, d) : F.length ? through(F) : P).map(p => at(m, p[0], p[1]))); }
    else if (t === 'SOLID' || t === 'TRACE' || t === '3DFACE') { const q = [10, 11, t === '3DFACE' ? 12 : 13, t === '3DFACE' ? 13 : 12].map(c => at(t === '3DFACE' ? m : M, val(g, c), val(g, c+10))); q.forEach((p, j) => seg(p, q[(j+1)%4])); }
    else if (t === 'LEADER') { const P = pairs(g, 10, 20); for (let j = 0; j+1 < P.length; j++) seg(at(m, P[j][0], P[j][1]), at(m, P[j+1][0], P[j+1][1])); }
    else if (t === 'TEXT' || t === 'ATTRIB') { if (t === 'ATTRIB' && val(g, 70) & 1) continue; const h = val(g, 72), v = val(g, t === 'TEXT' ? 73 : 74), al = (h || v) && g.some(c => c[0] === 11); text(M, plain(str(g, 1)), al && h !== 3 && h !== 5 ? val(g, 11) : x, al && h !== 3 && h !== 5 ? val(g, 21) : y, val(g, 40), val(g, 50)*RAD, h === 1 || h === 4 ? .5 : h === 2 ? 1 : 0, h === 4 || v === 2 ? .5 : v === 3 ? 1 : 0); }
    else if (t === 'MTEXT') { const s = mtext(g.filter(c => c[0] === 3 || c[0] === 1).map(c => c[1]).join('')), a = g.some(c => c[0] === 11) ? Math.atan2(val(g, 21), val(g, 11)) : val(g, 50)*RAD, k = val(g, 71, 1)-1; text(M, s, x, y, val(g, 40), a, (k%3)/2, 1-Math.floor(k/3)/2); }
    else if (t === 'DIMENSION') { const b = blocks.get(str(g, 2).trim()); if (b && depth < 12) run(b.e, m, depth+1); }
    else if (t === 'INSERT') { const b = blocks.get(str(g, 2).trim()); if (b && depth < 12) { const a = val(g, 50)*RAD, sx = val(g, 41, 1), sy = val(g, 42, 1), c = Math.cos(a), s = Math.sin(a), nc = Math.max(1, val(g, 70, 1)), nr = Math.max(1, val(g, 71, 1)); if (nc*nr > 10000) continue; for (let p = 0; p < nc; p++) for (let q = 0; q < nr; q++) { const ox = p*val(g, 44), oy = q*val(g, 45); run(b.e, mul(mul(M, [c, s, -s, c, x+c*ox-s*oy, y+s*ox+c*oy]), [sx, 0, 0, sy, -b.x*sx, -b.y*sy]), depth+1); } } }
    else if (!['ATTDEF', 'VIEWPORT', 'POINT', 'SEQEND', 'VERTEX'].includes(t)) skipped[t] = (skipped[t] || 0)+1; } };
  const paper = e => val(e.g, 67) === 1, one = [k0, 0, 0, k0, 0, 0], main = []; { let on = true; for (const e of ents) { if (!['VERTEX', 'SEQEND', 'ATTRIB'].includes(e.t)) on = !paper(e); if (on) main.push(e); } }
  run(main, one, 0); let sheet = false; if (!out.length) { sheet = true; run(ents, one, 0); }
  if (!out.length) throw Object.assign(new Error('empty'), { why: Object.keys(skipped).length ? 'dxf3d' : 'dxfempty' });
  for (const p of out) { p.b = bounds(p); }
  return { prims: out, skipped, unit, sheet, cut: budget < 0 };
}
/* a smooth curve through the points, for splines that only store those */
function through(F) { if (F.length < 3) return F; const o = [F[0]], g = i => F[Math.max(0, Math.min(F.length-1, i))]; for (let i = 0; i+1 < F.length; i++) { const [a, b, c, d] = [g(i-1), g(i), g(i+1), g(i+2)]; for (let k = 1; k <= 12; k++) { const t = k/12; o.push([0, 1].map(z => .5*(2*b[z]+(c[z]-a[z])*t+(2*a[z]-5*b[z]+4*c[z]-d[z])*t*t+(3*b[z]-a[z]-3*c[z]+d[z])*t*t*t))); } } return o; }
function nurbs(P, K, W, d) { const n = P.length, lo = K[d], hi = K[n], N = Math.min(400, Math.max(24, n*8)), o = []; for (let i = 0; i <= N; i++) { const u = lo+(hi-lo)*i/N; let k = d; while (k < n-1 && u >= K[k+1]) k++; const D = []; for (let j = 0; j <= d; j++) { const q = P[j+k-d], w = W[j+k-d] || 1; D.push([q[0]*w, q[1]*w, w]); } for (let r = 1; r <= d; r++) for (let j = d; j >= r; j--) { const den = K[j+1+k-r]-K[j+k-d], a = den ? (u-K[j+k-d])/den : 0; D[j] = D[j].map((v, z) => (1-a)*D[j-1][z]+a*v); } o.push([D[d][0]/D[d][2], D[d][1]/D[d][2]]); } return o; }
function bounds(p) {
  if (p.t === 'c') return [p.v[0]-p.n[0], p.v[1]-p.n[0], p.v[0]+p.n[0], p.v[1]+p.n[0]];
  if (p.t === 't') { const ls = p.s.split('\n'), h = p.n[0], w = Math.max(...ls.map(l => l.length))*h*.85, H = h*(1+(ls.length-1)*1.6), c = Math.cos(p.n[1]), s = Math.sin(p.n[1]), X = [], Y = []; for (const u of [-p.n[2]*w, (1-p.n[2])*w]) for (const v of [-p.n[3]*H, (1-p.n[3])*H]) { X.push(p.v[0]+u*c-v*s); Y.push(p.v[1]+u*s+v*c); } return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; }
  let P = p.v; if (p.t === 'a') { P = p.v.slice(2); const a0 = Math.atan2(p.v[3]-p.v[1], p.v[2]-p.v[0]); let a1 = Math.atan2(p.v[5]-p.v[1], p.v[4]-p.v[0]); if (a1 < a0) a1 += 2*Math.PI; for (let q = Math.ceil(a0/(Math.PI/2)); q*Math.PI/2 < a1; q++) P.push(p.v[0]+p.n[0]*Math.cos(q*Math.PI/2), p.v[1]+p.n[0]*Math.sin(q*Math.PI/2)); }
  const b = [1/0, 1/0, -1/0, -1/0]; for (let i = 0; i < P.length; i += 2) { b[0] = Math.min(b[0], P[i]); b[2] = Math.max(b[2], P[i]); b[1] = Math.min(b[1], P[i+1]); b[3] = Math.max(b[3], P[i+1]); } return b;
}

/* ---------- comparing ---------- */
const TOLU = .011, anchor = p => p.t === 's' ? [(p.v[0]+p.v[2])/2, (p.v[1]+p.v[3])/2] : [p.v[0], p.v[1]], CELL = .1, key = (t, x, y) => t+Math.round(x/CELL)+','+Math.round(y/CELL);
function twin(p, q, ox, oy) { if (p.t !== q.t || p.s !== q.s || p.v.length !== q.v.length) return false; for (let i = 0; i < Math.min(1, p.n.length); i++) if (Math.abs(p.n[i]-q.n[i]) > TOLU) return false; const eq = f => { for (let i = 0; i < p.v.length; i += 2) { const j = f ? p.v.length-2-i : i; if (Math.abs(p.v[i]-q.v[j]-ox) > TOLU || Math.abs(p.v[i+1]-q.v[j+1]-oy) > TOLU) return false; } return true; }; return eq(false) || (p.t === 's' || p.t === 'p') && eq(true); }
function index(L) { const m = new Map(); for (const p of L) { const ks = [anchor(p)]; if (p.t === 'p') ks.push(p.v.slice(-2)); for (const a of ks) { const k = key(p.t, a[0], a[1]); (m.get(k) || m.set(k, []).get(k)).push(p); } } return m; }
function has(I, p, sx, sy, test) { const [x, y] = anchor(p), X = x+sx, Y = y+sy; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = I.get(key(p.t, X+i*CELL, Y+j*CELL)); if (l) for (const q of l) if (test(q)) return true; } return false; }
/* off = how far B's drawing must move (real units) to sit on A */
export function matchDXF(A, B, off) { const ia = index(A), ib = index(B), [ox, oy] = off; return { rem: A.filter(p => !has(ib, p, -ox, -oy, q => twin(p, q, ox, oy))), add: B.filter(q => !has(ia, q, ox, oy, p => twin(p, q, ox, oy))) }; }
export function offsetDXF(A, B, zone) {
  if (zone) A = A.filter(p => p.b[0] < zone[2] && p.b[2] > zone[0] && p.b[1] < zone[3] && p.b[3] > zone[1]);
  const f = v => Math.round(v*20), shape = p => { if (p.t === 's') { let x = p.v[2]-p.v[0], y = p.v[3]-p.v[1]; if (x < -.02 || Math.abs(x) <= .02 && y < 0) { x = -x; y = -y; } return 's'+f(x)+','+f(y); } return p.t+(p.s || '')+(p.n.length ? f(p.n[0]) : '')+(p.t === 'p' ? p.v.length+','+f(p.v.at(-2)-p.v[0]) : p.t === 'a' ? f(p.v[4]-p.v[2])+','+f(p.v[5]-p.v[3]) : ''); };
  const by = L => { const m = new Map(); for (const p of L) { const k = shape(p); (m.get(k) || m.set(k, []).get(k)).push(anchor(p)); } return m; }, a = by(A), b = by(B), votes = new Map(); let n = 0;
  for (const [k, P] of a) { const Q = b.get(k); if (!Q || P.length*Q.length > 400) continue; for (const p of P) for (const q of Q) { const x = p[0]-q[0], y = p[1]-q[1], h = Math.round(x/.05)+','+Math.round(y/.05), v = votes.get(h) || votes.set(h, [0, 0, 0]).get(h); v[0] += 1/(P.length*Q.length); v[1] += x/(P.length*Q.length); v[2] += y/(P.length*Q.length); } if (++n > 60000) break; }
  const ib = index(B), score = (x, y) => A.reduce((c, p) => c+(has(ib, p, -x, -y, q => twin(p, q, x, y)) ? 1 : 0), 0); let best = [0, 0], s0 = score(0, 0), top = s0+Math.max(2, A.length*.05);
  for (const v of [...votes.values()].sort((p, q) => q[0]-p[0]).slice(0, 6)) { const x = v[1]/v[0], y = v[2]/v[0], s = score(x, y); if (s > top) { top = s; best = [x, y]; } }
  return { off: best, hits: Math.max(s0, best[0] || best[1] ? top : 0) };
}

/* ---------- drawing ---------- */
/* one picture frame for both files: returns pages that the compare page can draw like PDF pages */
export function framePair(A, B, off) {
  const box = L => { const b = [1/0, 1/0, -1/0, -1/0]; for (const p of L) { b[0] = Math.min(b[0], p.b[0]); b[1] = Math.min(b[1], p.b[1]); b[2] = Math.max(b[2], p.b[2]); b[3] = Math.max(b[3], p.b[3]); } return b; }, a = box(A), b = box(B), u = [Math.min(a[0], b[0]+off[0]), Math.min(a[1], b[1]+off[1]), Math.max(a[2], b[2]+off[0]), Math.max(a[3], b[3]+off[1])];
  const w = u[2]-u[0], h = u[3]-u[1], sc = 1150/Math.max(w, h, 1e-6), P = 20, size = { width: w*sc+2*P, height: Math.max(60, h*sc+2*P) }, fr = { sc, X: x => (x-u[0])*sc+P, Y: y => (u[3]-y)*sc+P };
  const page = L => ({ size, fr, prims: L, paint: (g, s, ox, oy, only) => drawPrims(g, only || L, fr, s, ox, oy) }); return [page(A), page(B)];
}
export const boxOf = (p, fr, dx = 0, dy = 0) => [fr.X(p.b[0])+dx, fr.Y(p.b[3])+dy, fr.X(p.b[2])+dx, fr.Y(p.b[1])+dy];
export const nameOfPrim = p => p.t === 't' ? p.s.replace(/\n/g, ' ') : p.t === 'c' ? 'Ø'+(+(p.n[0]*2).toFixed(2)) : p.t === 'a' ? 'R'+(+p.n[0].toFixed(2)) : '';
function drawPrims(g, L, fr, s, ox, oy) {
  const X = v => fr.X(v)*s+ox, Y = v => fr.Y(v)*s+oy, k = fr.sc*s, W = g.canvas.width, H = g.canvas.height; g.strokeStyle = g.fillStyle = '#000'; g.lineWidth = Math.min(2.2, Math.max(1.1, .45*s)); g.lineCap = 'round'; g.beginPath(); const T = [];
  for (const p of L) { if (X(p.b[2]) < -3 || X(p.b[0]) > W+3 || Y(p.b[1]) < -3 || Y(p.b[3]) > H+3) continue; const v = p.v;
    if (p.t === 's' || p.t === 'p') { g.moveTo(X(v[0]), Y(v[1])); for (let i = 2; i < v.length; i += 2) g.lineTo(X(v[i]), Y(v[i+1])); }
    else if (p.t === 'c') { const r = p.n[0]*k; g.moveTo(X(v[0])+r, Y(v[1])); g.arc(X(v[0]), Y(v[1]), r, 0, 2*Math.PI); }
    else if (p.t === 'a') { g.moveTo(X(v[2]), Y(v[3])); g.arc(X(v[0]), Y(v[1]), p.n[0]*k, -Math.atan2(v[3]-v[1], v[2]-v[0]), -Math.atan2(v[5]-v[1], v[4]-v[0]), true); } else T.push(p); }
  g.stroke();
  for (const p of T) { const h = p.n[0]*k; if (h < 1.2) continue; const ls = p.s.split('\n'), all = h*(1+(ls.length-1)*1.6); g.save(); g.translate(X(p.v[0]), Y(p.v[1])); g.rotate(-p.n[1]); g.font = `${h/.72}px Arial,sans-serif`; g.textAlign = ['left', 'center', 'right'][p.n[2]*2]; g.direction = 'ltr'; g.textBaseline = 'alphabetic'; ls.forEach((l, i) => g.fillText(l, 0, all*p.n[3]-all+h+i*h*1.6)); g.restore(); }
}
