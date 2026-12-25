/* Drawing PDF → 3D parts. Pure geometry: no page elements here, so it can run in a browser or in Node.
   Page units are PDF points with y pointing down. Model units are millimetres: X right, Y away from the viewer, Z up. */

const hyp = Math.hypot, abs = Math.abs, min = Math.min, max = Math.max;
const mul = (a, b) => [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
const app = (m, x, y) => [m[0]*x+m[2]*y+m[4], m[1]*x+m[3]*y+m[5]];
export const bboxOf = P => { let a = 1/0, b = 1/0, c = -1/0, d = -1/0; for (const [x, y] of P) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
const uni = (a, b) => [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])];
const W = b => b[2]-b[0], H = b => b[3]-b[1];
export const area = P => { let s = 0; for (let i = 0, j = P.length-1; i < P.length; j = i++) s += P[j][0]*P[i][1]-P[i][0]*P[j][1]; return s/2; };
export const inside = (p, P) => { let c = false; for (let i = 0, j = P.length-1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) c = !c; } return c; };

/* ------------------------------------------------------------ 1. read the page */
/* Returns {w,h,segs:[{a,b,w,dash}],circles:[{c,r,w,dash}],fills:[bbox],texts:[{s,x,y,h,w,ang}],images,layers} */
export async function readPage(pdfjs, doc, n) {
  const page = await doc.getPage(n), vp = page.getViewport({ scale: 1 }), O = pdfjs.OPS;
  const [ops, tc, occ] = await Promise.all([page.getOperatorList(), page.getTextContent(), doc.getOptionalContentConfig().catch(() => null)]);
  const segs = [], circles = [], arrows = []; let images = 0, imgArea = 0;
  let m = vp.transform.slice(), lw = 1, dash = false; const st = [], mc = [];
  const hidden = () => mc.some(x => x === 1);
  const skipLayer = /(^|[-_ |$])(dims?|dimensions?|text|annot\w*|hatch\w*|title\w*|border|frame|cent(er|re)\w*|defpoints|notes?|balloon\w*)([-_ |$\d]|$)/i;
  const flush = (sub, how) => {
    if (hidden()) return;
    const k = Math.sqrt(abs(m[0]*m[3]-m[1]*m[2])) || 1, w = lw*k;
    for (const s of sub) {
      const P = s.p.map(q => app(m, q[0], q[1])); if (P.length < 2) continue;
      const b = bboxOf(P), size = max(W(b), H(b));
      if (how === 'fill') {
        /* small filled triangles are arrowheads; long thin filled shapes are lines drawn as shapes */
        if (P.length <= 6 && size < 16 && size > .6) arrows.push([(b[0]+b[2])/2, (b[1]+b[3])/2, size]);
        if (P.length >= 4 && P.length <= 5 && size > 6) { const l1 = hyp(P[1][0]-P[0][0], P[1][1]-P[0][1]), l2 = hyp(P[2][0]-P[1][0], P[2][1]-P[1][1]);
          if (min(l1, l2) < 1.6 && min(l1, l2)*8 < max(l1, l2)) { const mid = (p, q) => [(p[0]+q[0])/2, (p[1]+q[1])/2];
            segs.push(l1 < l2 ? { a: mid(P[0], P[1]), b: mid(P[2], P[3]), w: l1, dash: false } : { a: mid(P[1], P[2]), b: mid(P[3], P[0]), w: l2, dash: false }); } }
        continue;
      }
      if (size < .05) continue;
      const closed = s.closed || hyp(P[0][0]-P.at(-1)[0], P[0][1]-P.at(-1)[1]) < .12;
      if (closed && P.length >= 9) { const c = [(b[0]+b[2])/2, (b[1]+b[3])/2], r = (W(b)+H(b))/4;
        if (abs(W(b)-H(b)) < max(.12, r*.02) && P.every(q => abs(hyp(q[0]-c[0], q[1]-c[1])-r) < max(.1, r*.02))) { circles.push({ c, r, w, dash }); continue; } }
      for (let i = 1; i < P.length; i++) segs.push({ a: P[i-1], b: P[i], w, dash, curve: s.curve });
      if (s.closed) segs.push({ a: P.at(-1), b: P[0], w, dash, curve: s.curve });
    }
  };
  let pend = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const f = ops.fnArray[i], A = ops.argsArray[i];
    switch (f) {
      case O.save: st.push([m, lw, dash]); break;
      case O.restore: if (st.length) [m, lw, dash] = st.pop(); break;
      case O.transform: m = mul(m, A); break;
      case O.paintFormXObjectBegin: st.push([m, lw, dash]); if (A[0]) m = mul(m, A[0]); break;
      case O.paintFormXObjectEnd: if (st.length) [m, lw, dash] = st.pop(); break;
      case O.beginGroup: case O.endGroup: break;
      case O.beginAnnotation: st.push([m, lw, dash]); if (A[2]) m = mul(vp.transform, mul(A[2], A[3] || [1, 0, 0, 1, 0, 0])); break;
      case O.endAnnotation: if (st.length) [m, lw, dash] = st.pop(); break;
      case O.setLineWidth: lw = A[0]; break;
      case O.setDash: dash = isDash(A[0]); break;
      case O.setGState: for (const [k, v] of A[0] || []) { if (k === 'LW') lw = v; if (k === 'D') dash = isDash(v[0]); } break;
      case O.beginMarkedContentProps: { let h = 0; if (A[0] === 'OC' && A[1]?.id && occ) { try { const g = occ.getGroup(A[1].id); h = (g && skipLayer.test(g.name || '')) || !occ.isVisible(A[1]) ? 1 : 0; } catch (e) {} } mc.push(h); break; }
      case O.beginMarkedContent: mc.push(0); break;
      case O.endMarkedContent: mc.pop(); break;
      case O.paintImageXObject: case O.paintInlineImageXObject: case O.paintImageMaskXObject: images++; imgArea = max(imgArea, abs(m[0]*m[3]-m[1]*m[2])/(vp.width*vp.height)); break;
      case O.constructPath: pend.push(...subpaths(O, A[0], A[1])); break;
      case O.stroke: case O.closeStroke: case O.fillStroke: case O.eoFillStroke: case O.closeFillStroke: case O.closeEOFillStroke:
        if (f === O.closeStroke || f === O.closeFillStroke || f === O.closeEOFillStroke) pend.forEach(s => s.closed = true); flush(pend, 'stroke'); pend = []; break;
      case O.fill: case O.eoFill: flush(pend, 'fill'); pend = []; break;
      case O.endPath: pend = []; break;
    }
  }
  const texts = tc.items.filter(t => t.str && t.str.trim()).map(t => { const q = mul(vp.transform, t.transform), ang = Math.atan2(q[1], q[0]), h = hyp(q[2], q[3]) || t.height;
    const c = Math.cos(ang), s = Math.sin(ang);
    return { s: t.str.trim(), x: q[4]+c*t.width/2+s*h*.35, y: q[5]+s*t.width/2-c*h*.35, h, w: t.width, ang }; });
  return { n, w: vp.width, h: vp.height, segs, circles, arrows, texts: joinText(texts), images, imgArea };
}
const isDash = a => !!(a && a.length && a.some(x => x > 0));
function subpaths(O, codes, c) {
  const out = []; let s = null, k = 0, x = 0, y = 0;
  const bez = (x1, y1, x2, y2, x3, y3) => { if (!s) { s = { p: [[x, y]] }; out.push(s); } s.curve = true; const N = 10;
    for (let i = 1; i <= N; i++) { const t = i/N, u = 1-t; s.p.push([u*u*u*x+3*u*u*t*x1+3*u*t*t*x2+t*t*t*x3, u*u*u*y+3*u*u*t*y1+3*u*t*t*y2+t*t*t*y3]); } x = x3; y = y3; };
  for (const op of codes) {
    if (op === O.moveTo) { x = c[k++]; y = c[k++]; s = { p: [[x, y]] }; out.push(s); }
    else if (op === O.lineTo) { x = c[k++]; y = c[k++]; if (!s) { s = { p: [] }; out.push(s); } s.p.push([x, y]); }
    else if (op === O.curveTo) { bez(c[k], c[k+1], c[k+2], c[k+3], c[k+4], c[k+5]); k += 6; }
    else if (op === O.curveTo2) { bez(x, y, c[k], c[k+1], c[k+2], c[k+3]); k += 4; }
    else if (op === O.curveTo3) { bez(c[k], c[k+1], c[k+2], c[k+3], c[k+2], c[k+3]); k += 4; }
    else if (op === O.rectangle) { const [a, b, w, h] = [c[k], c[k+1], c[k+2], c[k+3]]; k += 4; out.push({ p: [[a, b], [a+w, b], [a+w, b+h], [a, b+h]], closed: true }); x = a; y = b; s = null; }
    else if (op === O.closePath) { if (s) { s.closed = true; [x, y] = s.p[0]; s = null; } }
  }
  return out;
}
/* letters and digits of one number are sometimes separate items */
function joinText(T) {
  const out = [];
  for (const t of T) { const p = out.at(-1);
    if (p && abs(p.ang-t.ang) < .02 && abs(p.h-t.h) < p.h*.15) { const c = Math.cos(t.ang), s = Math.sin(t.ang), dx = t.x-p.x, dy = t.y-p.y, al = dx*c+dy*s, pe = abs(-dx*s+dy*c), gap = al-(p.w+t.w)/2;
      if (pe < p.h*.2 && gap > -p.h*.4 && gap < p.h*.18) { const L = p.w+gap+t.w; p.s += t.s; p.x += c*(L-p.w)/2; p.y += s*(L-p.w)/2; p.w = L; continue; } }
    out.push({ ...t }); }
  return out;
}

/* ------------------------------------------------------------ 2. sort out what each line is */
const NUM = /^[([]?\s*(\d{1,3}(?:,\d{3})+|\d{1,5}(?:[.,]\d{1,3})?)\s*(?:mm)?\s*(?:±\s*[\d.,]+)?\s*[)\]]?$/i;
export const numOf = s => { const m = s.replace(/[٠-٩]/g, d => d.charCodeAt(0)-0x660).match(NUM); if (!m) return null; const v = /^\d{1,3}(,\d{3})+$/.test(m[1]) ? +m[1].replace(/,/g, '') : +m[1].replace(',', '.'); return v > 0 ? v : null; };

/* joins pieces of one straight line, and finds rows of short pieces that are really a dashed line */
function mergeLines(segs) {
  const G = new Map(), curves = [], out = [];
  for (const s of segs) {
    let dx = s.b[0]-s.a[0], dy = s.b[1]-s.a[1]; const L = hyp(dx, dy); if (L < .02) continue;
    if (s.curve) { curves.push(s); continue; }
    if (dx < -1e-6 || (abs(dx) <= 1e-6 && dy < 0)) { dx = -dx; dy = -dy; }
    dx /= L; dy /= L; if (abs(dx) < 2e-3) { dx = 0; dy = 1; } if (abs(dy) < 2e-3) { dy = 0; dx = 1; }
    const off = -s.a[0]*dy+s.a[1]*dx, pre = Math.round(Math.atan2(dy, dx)*400)+'|'+Math.round(s.w*20)+'|', key = pre+Math.round(off/.06);
    const t0 = s.a[0]*dx+s.a[1]*dy, t1 = s.b[0]*dx+s.b[1]*dy;
    let g = G.get(key); if (!g) for (const d of [-1, 1]) { const z = G.get(pre+(Math.round(off/.06)+d)); if (z && abs(z.off-off) < .05) { g = z; break; } }
    if (!g) G.set(key, g = { dx, dy, off, i: [] });
    g.i.push([min(t0, t1), max(t0, t1), s.w, s.dash]);
  }
  for (const g of G.values()) {
    const P = (t, d, wd) => out.push({ a: [t[0]*g.dx-g.off*g.dy, t[0]*g.dy+g.off*g.dx], b: [t[1]*g.dx-g.off*g.dy, t[1]*g.dy+g.off*g.dx], w: wd, dash: d });
    for (const dashed of [true, false]) {
      const I = g.i.filter(x => !!x[3] === dashed).sort((a, b) => a[0]-b[0]), M = [];
      for (const x of I) { const l = M.at(-1); if (l && x[0] <= l[1]+(dashed ? 4 : .15)) { l[1] = max(l[1], x[1]); l[2] = max(l[2], x[2]); } else M.push(x.slice()); }
      if (dashed) { M.forEach(x => P(x, true, x[2])); continue; }
      for (let i = 0; i < M.length;) { let j = i;
        while (j+1 < M.length && M[j+1][0]-M[j][1] < 7 && M[j+1][0]-M[j][1] > .3 && min(M[j][1]-M[j][0], M[j+1][1]-M[j+1][0]) < 14 && abs(M[j][2]-M[j+1][2]) < .05) j++;
        const run = M.slice(i, j+1), gaps = run.slice(1).map((x, k) => x[0]-run[k][1]), lens = run.map(x => x[1]-x[0]).sort((a, b) => a-b);
        if (run.length >= 4 && max(...gaps) < min(...gaps)*2.2+.4 && lens[lens.length >> 1] < 22) { P([run[0][0], run.at(-1)[1]], 'run', run[0][2]); out.at(-1).parts = run.map(x => { P(x, false, x[2]); return out.pop(); }); }
        else run.forEach(x => P(x, false, x[2]));
        i = j+1; }
    }
  }
  /* a "run" whose pieces are touched by other lines is a row of shapes, not a dashed line */
  const grid = new Map(), K = p => Math.round(p[0])+','+Math.round(p[1]);
  for (const s of out) if (s.dash !== 'run') for (const p of [s.a, s.b]) (grid.get(K(p)) || grid.set(K(p), []).get(K(p))).push(p);
  for (const s of out) if (s.dash === 'run') for (const q of s.parts) for (const p of [q.a, q.b]) (grid.get(K(p)) || grid.set(K(p), []).get(K(p))).push(p);
  const near = p => { let n = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get((Math.round(p[0])+i)+','+(Math.round(p[1])+j)) || []) if (hyp(p[0]-q[0], p[1]-q[1]) < .4) n++; return n; };
  const res = [];
  for (const s of out) { if (s.dash !== 'run') { res.push(s); continue; }
    const touched = s.parts.reduce((k, q) => k+(near(q.a) > 1)+(near(q.b) > 1), 0);
    if (touched > s.parts.length*.6) res.push(...s.parts); else res.push({ a: s.a, b: s.b, w: s.w, dash: true }); }
  return res.concat(curves);
}
const len = s => hyp(s.b[0]-s.a[0], s.b[1]-s.a[1]);

/* section hatching: many parallel slanted lines at one spacing */
function dropHatch(S) {
  const B = new Map();
  for (const s of S) { if (s.curve || s.dash) continue; const dx = s.b[0]-s.a[0], dy = s.b[1]-s.a[1], L = hyp(dx, dy); if (L < 3 || abs(dx) < L*.05 || abs(dy) < L*.05) continue;
    let a = Math.atan2(dy, dx); if (a < 0) a += Math.PI; const k = Math.round(a*60); (B.get(k) || B.set(k, []).get(k)).push({ s, o: (-s.a[0]*Math.sin(a)+s.a[1]*Math.cos(a)), m: [(s.a[0]+s.b[0])/2, (s.a[1]+s.b[1])/2] }); }
  const bad = new Set();
  for (const L of B.values()) { if (L.length < 10) continue; L.sort((a, b) => a.o-b.o);
    for (let i = 0; i < L.length;) { let j = i; while (j+1 < L.length && L[j+1].o-L[j].o < 12 && hyp(L[j+1].m[0]-L[j].m[0], L[j+1].m[1]-L[j].m[1]) < 90) j++; if (j-i >= 9) for (let k = i; k <= j; k++) bad.add(L[k].s); i = j+1; } }
  return bad.size ? S.filter(s => !bad.has(s)) : S;
}

/* dimensions: a number beside a line whose two ends are stopped by other lines. They give the scale, and are then taken out. */
function dimensions(S, texts, arrows) {
  const lines = S.filter(s => !s.curve && !s.dash && len(s) > 5), nums = texts.map(t => ({ t, v: numOf(t.s) })).filter(x => x.v);
  const hits = [];
  for (const { t, v } of nums) {
    const c = Math.cos(t.ang), s = Math.sin(t.ang), cand = [];
    const par = lines.map(l => { const dx = l.b[0]-l.a[0], dy = l.b[1]-l.a[1], L = hyp(dx, dy); if (abs(dx*s-dy*c) > L*.03) return null;
      const u0 = (l.a[0]-t.x)*c+(l.a[1]-t.y)*s, u1 = (l.b[0]-t.x)*c+(l.b[1]-t.y)*s, p = -(l.a[0]-t.x)*s+(l.a[1]-t.y)*c; if (abs(p) > t.h*1.9) return null; return { l: [l], u0: min(u0, u1), u1: max(u0, u1), p }; }).filter(Boolean);
    /* the number may sit in a break of the line */
    for (const a of par) for (const b of par) if (a !== b && abs(a.p-b.p) < .3 && abs(a.p) < t.h*.8 && a.u1 <= 0 && b.u0 >= 0 && a.u1 > -t.w/2-t.h*2.5 && b.u0 < t.w/2+t.h*2.5) cand.push({ l: [...a.l, ...b.l], u0: a.u0, u1: b.u1, p: a.p });
    for (const a of par) if (a.u0 < t.w*.3 && a.u1 > -t.w*.3) cand.push(a);
    for (const k of cand) { const at = u => [t.x+u*c-k.p*s, t.y+u*s+k.p*c]; k.e = [at(k.u0), at(k.u1)]; k.L = k.u1-k.u0;
      k.ext = k.e.map(e => S.filter(l => { if (k.l.includes(l) || l.curve) return false; const dx = l.b[0]-l.a[0], dy = l.b[1]-l.a[1], L = hyp(dx, dy); if (L < 2 || abs(dx*c+dy*s) > L*.05) return false;
        const w = ((e[0]-l.a[0])*dx+(e[1]-l.a[1])*dy)/L, q = abs((e[0]-l.a[0])*dy-(e[1]-l.a[1])*dx)/L; return q < .8 && w > -1.5 && w < L+1.5; }));
      k.arr = k.e.filter(e => arrows.some(a => hyp(a[0]-e[0], a[1]-e[1]) < a[2]+1)).length;
      k.ok = k.ext.every(x => x.length) || k.arr === 2; if (k.ok) hits.push({ t, v, k, r: v/k.L, near: abs(k.p) }); }
  }
  /* the ratio that most dimensions agree on */
  let best = null; for (const h of hits) { const G = hits.filter(x => abs(x.r/h.r-1) < .012), n = new Set(G.map(x => x.t)).size, sp = new Set(G.map(x => Math.round(x.v))).size, sc = n+sp*1.5; if (!best || sc > best.sc) best = { sc, n, sp, G }; }
  const drop = new Set(); let ratio = null, votes = 0;
  if (best) { const G = best.G.slice().sort((a, b) => b.k.L-a.k.L); votes = best.n; ratio = G[0].r; if (best.sp > 1) { const top = G.slice(0, 3); ratio = top.reduce((a, x) => a+x.r*x.k.L, 0)/top.reduce((a, x) => a+x.k.L, 0); }
    const done = new Map(); for (const h of best.G) { const p = done.get(h.t); if (!p || h.near < p.near) done.set(h.t, h); }
    for (const h of done.values()) { h.k.l.forEach(l => drop.add(l)); h.k.ext.forEach((E, i) => { const e = h.k.e[i]; for (const l of E) if (min(hyp(l.a[0]-e[0], l.a[1]-e[1]), hyp(l.b[0]-e[0], l.b[1]-e[1])) < 7 && len(l) > 0 && !(l.w > h.k.l[0].w*1.3)) drop.add(l); }); } }
  /* many programs draw dimensions thinner than the object: then thin lines are not used for shapes */
  let thin = 0; const dw = (best ? best.G : hits).flatMap(h => h.k.l.map(l => l.w)).sort((a, b) => a-b);
  if (dw.length) { const w = dw[dw.length >> 1]*1.15; let a = 0, b = 0; for (const s of S) { if (s.dash) continue; s.w > w ? a += len(s) : b += len(s); } if (a > (a+b)*.3) thin = w; }
  return { ratio, votes, drop, thin };
}
const BEND = /(UP|DOWN|لأعلى|لأسفل)\s*(\d+(?:\.\d+)?)\s*(?:°|º|deg|˚)?\s*(?:R\s*=?\s*(\d+(?:\.\d+)?))?/i;
/* the number that belongs to a label: in the same text, or the nearest one after it on the same row */
function labelled(texts, re) {
  for (const t of texts) { const m = t.s.match(re); if (!m) continue; const own = t.s.slice(m.index+m[0].length).match(/^[\s.:=]*(\d+(?:[.,]\d+)?)/); if (own) return +own[1].replace(',', '.');
    let b = null; for (const q of texts) { if (q === t || abs(q.y-t.y) > t.h || q.x < t.x) continue; const v = numOf(q.s); if (v && q.x-t.x < t.h*20 && (!b || q.x < b.x)) b = { x: q.x, v }; } if (b) return b.v; }
  return null;
}

/* everything that does not depend on where the views are */
export function digest(pg) {
  let S = mergeLines(pg.segs); const raw = S.length;
  S = dropHatch(S);
  /* page frame: long lines close to the page edges, or as long as the page */
  S = S.filter(s => { const L = len(s), v = abs(s.a[0]-s.b[0]) < .5, h = abs(s.a[1]-s.b[1]) < .5; return !((v && L > pg.h*.86) || (h && L > pg.w*.86)); });
  const D = dimensions(S, pg.texts, pg.arrows); S = S.filter(s => !D.drop.has(s));
  /* centre lines through circles */
  S = S.filter(s => { if (s.curve || !pg.circles.length) return true; const m = [(s.a[0]+s.b[0])/2, (s.a[1]+s.b[1])/2], L = len(s); return !pg.circles.some(c => hyp(c.c[0]-m[0], c.c[1]-m[1]) < .8 && L > c.r*1.1 && L < c.r*3.2+8); });
  const all = pg.texts.map(t => t.s).join(' ');
  const sm = all.match(/(?:scale|مقياس)[^\d]{0,14}1\s*[:/]\s*(\d+(?:\.\d+)?)/i) || all.match(/(?:^|\s)1\s*:\s*(\d+(?:\.\d+)?)(?:\s|$)/);
  const paper = sm ? +sm[1]*25.4/72 : null;
  let mmPerPt = D.ratio, from = 'dims';
  if (!mmPerPt || (D.votes < 2 && paper && abs(paper/mmPerPt-1) > .02)) { mmPerPt = paper || mmPerPt; from = paper ? 'scale' : mmPerPt ? 'dims' : null; }
  const th = labelled(pg.texts, /(?:\bthk|\bthick(?:ness)?|سمك|تخانة)\b/i) || +(all.match(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*(?:thk|thick)\b/i) || all.match(/(?:^|\s)t\s*=\s*(\d+(?:\.\d+)?)/i) || [])[1] || null;
  const notes = pg.texts.map(t => { const m = t.s.match(BEND); return m ? { t, up: /up|لأعلى/i.test(m[1]), deg: +m[2], r: m[3] ? +m[3] : null } : null; }).filter(Boolean);
  const angle = /first\s*angle/i.test(all) ? 'first' : /third\s*angle/i.test(all) ? 'third' : null;
  const asm = /door|panel|enclosure|cabinet|assembl|bill of|\bbom\b|item\s*no|\bqty\b|لوحة|باب|تجميع/i.test(all);
  return { ...pg, S: S.filter(s => !s.dash), hid: S.filter(s => s.dash && !s.curve), C: pg.circles.filter(c => !c.dash), raw, mmPerPt, from, votes: D.votes, thick: th, angle, asm, bends: notes, thin: D.thin, widths: [...new Set(S.filter(s => !s.dash).map(s => +s.w.toFixed(2)))].sort((a, b) => a-b) };
}

/* ------------------------------------------------------------ 3. closed shapes from loose lines */
/* returns components: [{outer:[pts], faces:[[pts]], box}] */
function faces(S, eps = .2) {
  const cell = 24, G = new Map(), seg = S.map(s => [s.a[0], s.a[1], s.b[0], s.b[1]]), cuts = seg.map(() => []);
  seg.forEach((s, i) => { const x0 = Math.floor((min(s[0], s[2])-1)/cell), x1 = Math.floor((max(s[0], s[2])+1)/cell), y0 = Math.floor((min(s[1], s[3])-1)/cell), y1 = Math.floor((max(s[1], s[3])+1)/cell);
    const slant = x1 > x0 && y1 > y0, dx = s[2]-s[0], dy = s[3]-s[1], L = hyp(dx, dy);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { if (slant && abs((x*cell+cell/2-s[0])*dy-(y*cell+cell/2-s[1])*dx)/L > cell) continue; const k = x*100003+y; (G.get(k) || G.set(k, []).get(k)).push(i); } });
  const seen = new Set(), N = seg.length;
  for (const L of G.values()) for (let p = 0; p < L.length; p++) for (let q = p+1; q < L.length; q++) {
    const i = L[p], j = L[q], a = seg[i], b = seg[j];
    if (max(a[0], a[2])+eps < min(b[0], b[2]) || max(b[0], b[2])+eps < min(a[0], a[2]) || max(a[1], a[3])+eps < min(b[1], b[3]) || max(b[1], b[3])+eps < min(a[1], a[3])) continue;
    const id = i*N+j; if (seen.has(id)) continue; seen.add(id);
    const ax = a[2]-a[0], ay = a[3]-a[1], bx = b[2]-b[0], by = b[3]-b[1], la = hyp(ax, ay), lb = hyp(bx, by), den = ax*by-ay*bx;
    if (abs(den) > la*lb*.01) { const t = ((b[0]-a[0])*by-(b[1]-a[1])*bx)/den, u = ((b[0]-a[0])*ay-(b[1]-a[1])*ax)/den; if (t > -eps/la && t < 1+eps/la && u > -eps/lb && u < 1+eps/lb) { cuts[i].push(t); cuts[j].push(u); } }
    else for (const [m, n, k, l] of [[a, b, i, la], [b, a, j, lb]]) for (const e of [0, 2]) { const dx = m[2]-m[0], dy = m[3]-m[1], t = ((n[e]-m[0])*dx+(n[e+1]-m[1])*dy)/(l*l), d = abs((n[e]-m[0])*dy-(n[e+1]-m[1])*dx)/l; if (d < eps && t > 0 && t < 1) cuts[k].push(t); }
  }
  /* shared corner points */
  const V = [], VG = new Map(), vid = (x, y) => { const cx = Math.floor(x/eps), cy = Math.floor(y/eps); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const v of VG.get((cx+i)*1000003+cy+j) || []) if (hyp(V[v][0]-x, V[v][1]-y) < eps) return v;
    const k = cx*1000003+cy; V.push([x, y]); (VG.get(k) || VG.set(k, []).get(k)).push(V.length-1); return V.length-1; };
  const E = new Map(), adj = [];
  /* real ends first, so a crossing snaps to an end and not the other way round */
  seg.forEach(s => { vid(s[0], s[1]); vid(s[2], s[3]); });
  seg.forEach((s, i) => { const T = cuts[i].concat([0, 1]).map(t => min(1, max(0, t))).sort((a, b) => a-b); let p = null; for (const t of T) { const v = vid(s[0]+(s[2]-s[0])*t, s[1]+(s[3]-s[1])*t); if (p !== null && v !== p) { const k = min(p, v)*1e7+max(p, v); if (!E.has(k)) { E.set(k, 1); (adj[p] ||= new Set()).add(v); (adj[v] ||= new Set()).add(p); } } p = v; } });
  /* take off loose ends (dimension lines, leaders, centre marks) */
  const Q = []; V.forEach((_, v) => { if (adj[v]?.size === 1) Q.push(v); });
  while (Q.length) { const v = Q.pop(); if (adj[v]?.size !== 1) continue; const [u] = adj[v]; adj[v].clear(); adj[u].delete(v); if (adj[u].size === 1) Q.push(u); }
  const ord = V.map((p, v) => adj[v]?.size ? [...adj[v]].sort((a, b) => Math.atan2(V[a][1]-p[1], V[a][0]-p[0])-Math.atan2(V[b][1]-p[1], V[b][0]-p[0])) : []);
  const comp = new Int32Array(V.length).fill(-1); let nc = 0;
  V.forEach((_, v) => { if (!ord[v].length || comp[v] >= 0) return; const st = [v]; comp[v] = nc; while (st.length) { const x = st.pop(); for (const y of ord[x]) if (comp[y] < 0) { comp[y] = nc; st.push(y); } } nc++; });
  const out = Array.from({ length: nc }, () => ({ outer: null, faces: [], A: 0 })), used = new Set();
  V.forEach((_, v) => { for (const w of ord[v]) { if (used.has(v*1e7+w)) continue; const L = []; let a = v, b = w, g = 0;
    while (!used.has(a*1e7+b) && g++ < 1e6) { used.add(a*1e7+b); L.push(V[a]); const o = ord[b], k = o.indexOf(a); const n = o[(k-1+o.length)%o.length]; a = b; b = n; }
    const A = area(L), c = out[comp[v]]; if (abs(A) < .05) continue;
    if (A < 0) { if (-A > c.A) { c.A = -A; c.outer = L; } } else c.faces.push(L); } });
  return out.filter(c => c.outer && c.faces.length).map(c => ({ outer: tidy(c.outer), faces: c.faces.map(tidy).filter(f => f.length > 2), box: bboxOf(c.outer) })).filter(c => c.outer.length > 2);
}
/* removes points in the middle of straight edges, and spikes */
function tidy(P) {
  let Q = P.slice(), ch = true;
  while (ch && Q.length > 3) { ch = false; for (let i = 0; i < Q.length && Q.length > 3; i++) { const a = Q[(i-1+Q.length)%Q.length], b = Q[i], c = Q[(i+1)%Q.length], l = hyp(c[0]-a[0], c[1]-a[1]), d = l < 1e-6 ? 0 : abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/l; if (d < .015) { Q.splice(i, 1); i--; ch = true; } } }
  return Q;
}
export const circlePts = (c, r, n = 64) => Array.from({ length: n }, (_, i) => [c[0]+r*Math.cos(i*2*Math.PI/n), c[1]+r*Math.sin(i*2*Math.PI/n)]);
function asCircle(P) { if (P.length < 9) return null; const b = bboxOf(P), r = (W(b)+H(b))/4, c = [(b[0]+b[2])/2, (b[1]+b[3])/2]; return abs(W(b)-H(b)) < r*.05 && P.every(q => abs(hyp(q[0]-c[0], q[1]-c[1])-r) < r*.04) ? { c, r } : null; }

/* closed shapes of the lines inside a box, as components */
function shapes(dg, box, minW) {
  const pad = 1.2, inB = p => p[0] > box[0]-pad && p[0] < box[2]+pad && p[1] > box[1]-pad && p[1] < box[3]+pad, ok = s => !(minW && s.w < minW);
  const F = faces(dg.S.filter(s => inB(s.a) && inB(s.b) && ok(s)));
  for (const c of F) { const k = asCircle(c.outer); if (k && c.faces.length === 1) c.circ = k; }
  const seen = []; for (const c of dg.C) { if (!ok(c) || !inB([c.c[0]-c.r, c.c[1]-c.r]) || !inB([c.c[0]+c.r, c.c[1]+c.r]) || seen.some(z => hyp(z.c[0]-c.c[0], z.c[1]-c.c[1]) < .25 && abs(z.r-c.r) < .25)) continue; seen.push(c);
    const P = circlePts(c.c, c.r); F.push({ outer: P, faces: [P], box: [c.c[0]-c.r, c.c[1]-c.r, c.c[0]+c.r, c.c[1]+c.r], circ: { c: c.c, r: c.r } }); }
  return F;
}

/* ------------------------------------------------------------ 4. where the views are, and which is which */
export function findViews(dg, minW = dg.thin) {
  const pageBox = [0, 0, dg.w, dg.h], F = shapes(dg, pageBox, minW).filter(c => max(W(c.box), H(c.box)) > 5);
  const nonNum = dg.texts, inn = (t, b) => t.x > b[0] && t.x < b[2] && t.y > b[1] && t.y < b[3];
  /* tables and the title block: most cells hold text */
  const isTable = c => { if (c.circ || c.faces.length < 4) return false; let n = 0; for (const f of c.faces) { if (f.length > 6) continue; const b = bboxOf(f); if (nonNum.some(t => inn(t, b))) n++; } return n >= 4 && n > c.faces.length*.4; };
  const tables = F.filter(isTable), tb = tables.map(c => c.box), D = F.filter(c => !tables.includes(c) && !tb.some(b => c.box[0] > b[0]-1 && c.box[1] > b[1]-1 && c.box[2] < b[2]+1 && c.box[3] < b[3]+1) && !(W(c.box) > dg.w*.85 && H(c.box) > dg.h*.8));
  let B = D.map(c => ({ b: c.box.slice(), n: c.faces.length })); const g = max(3, hyp(dg.w, dg.h)*.0055);
  for (let ch = true; ch;) { ch = false; for (let i = 0; i < B.length; i++) for (let j = B.length-1; j > i; j--) { const a = B[i].b, b = B[j].b; if (a[0]-g < b[2] && b[0]-g < a[2] && a[1]-g < b[3] && b[1]-g < a[3]) { B[i] = { b: uni(a, b), n: B[i].n+B[j].n }; B.splice(j, 1); ch = true; } } }
  const big = max(0, ...B.map(v => max(W(v.b), H(v.b))));
  B = B.filter(v => max(W(v.b), H(v.b)) > max(14, big*.1) && !(v.n < 3 && nonNum.some(t => inn(t, v.b) && t.w > W(v.b)*.45))).sort((a, b) => W(b.b)*H(b.b)-W(a.b)*H(a.b)).slice(0, 12);
  const all = B.map((v, i) => ({ id: i+1, box: v.b, role: 'none' }));
  /* a flat pattern carries its bend notes */
  const flats = all.map(v => [v, dg.bends.filter(b => inn(b.t, v.box)).length]).filter(x => x[1]).sort((a, b) => b[1]-a[1]), flat = flats[0]?.[0]; if (flat) flat.role = 'flat';
  const V = all.filter(v => v !== flat);
  const eq = (a, b, L) => abs(a-b) < max(1, L*.012);
  const hz = (a, b) => eq(a.box[1], b.box[1], H(a.box)) && eq(a.box[3], b.box[3], H(a.box)), vt = (a, b) => eq(a.box[0], b.box[0], W(a.box)) && eq(a.box[2], b.box[2], W(a.box));
  let best = null;
  for (const f of V) { const s = V.filter(v => v !== f && hz(f, v)), t = V.filter(v => v !== f && vt(f, v)), sc = (s.length ? 2 : 0)+(t.length ? 2 : 0)+W(f.box)*H(f.box)/(big*big)*.9+(s.length+t.length)*.05; if (!best || sc > best.sc) best = { f, s, t, sc }; }
  let angle = dg.angle, guess = !angle;
  if (best) { const { f, s, t } = best, near = (L, k) => L.sort((a, b) => abs(a.box[k]-f.box[k])-abs(b.box[k]-f.box[k])); f.role = 'front';
    const R = near(s.filter(v => v.box[0] > f.box[2]), 0)[0], Lf = near(s.filter(v => v.box[2] < f.box[0]), 0)[0], U = near(t.filter(v => v.box[3] < f.box[1]), 1)[0], Dn = near(t.filter(v => v.box[1] > f.box[3]), 1)[0];
    if (!angle) angle = U && !Dn ? 'third' : 'first';
    f.R = R; f.L = Lf; f.U = U; f.D = Dn; setAngle(V, angle); }
  return { views: all, angle: angle || 'first', angleGuess: guess, tables: tables.length };
}
/* first angle: the view on the right is what you see from the left, and the view below is what you see from above */
export function setAngle(V, angle) {
  const f = V.find(v => v.role === 'front'); if (!f) return; const third = angle === 'third';
  const { R, L, U, D } = f; if (R) R.role = third ? 'right' : 'left'; if (L) L.role = third ? 'left' : 'right'; if (U) U.role = third ? 'top' : 'bottom'; if (D) D.role = third ? 'bottom' : 'top';
}

/* ------------------------------------------------------------ 5. views → parts */
/* Each view gets its own flat axes (u,v) in mm:  front u=X v=Z,  left/right u=Y v=Z,  top/bottom u=X v=Y.  Y=0 is the front of the object. */
const AX = { front: ['X', 'Z'], left: ['Y', 'Z'], right: ['Y', 'Z'], top: ['X', 'Y'], bottom: ['X', 'Y'] };
const FLIP = { front: [1, -1], right: [1, -1], left: [-1, -1], top: [1, -1], bottom: [1, 1] };

export function build(dg, views, o = {}) {
  o = { minW: dg.thin, ...o };
  const fl = views.find(v => v.role === 'flat'); if (fl) return unfold(dg, fl, views, o);
  /* o: mmPerPt, mode 'auto'|'part'|'asm', depth (mm, when no view shows it), minW */
  const use = views.filter(v => v.role !== 'none'), k = o.mmPerPt || dg.mmPerPt || 25.4/72, notes = [], R = {};
  for (const v of use) { if (R[v.role]) continue; const cs = shapes(dg, v.box, o.minW); if (!cs.length) { notes.push({ k: 'empty', role: v.role }); continue; }
    R[v.role] = { role: v.role, cs, box: cs.reduce((b, c) => uni(b, c.box), [1/0, 1/0, -1/0, -1/0]), hid: dg.hid.filter(s => [s.a, s.b].every(p => p[0] > v.box[0]-1 && p[0] < v.box[2]+1 && p[1] > v.box[1]-1 && p[1] < v.box[3]+1)) }; }
  if (!R.front) { const other = Object.values(R)[0]; if (!other) return { parts: [], notes, dims: null }; if (!Object.keys(R).some(r => r !== other.role)) { R.front = { ...other, role: 'front' }; delete R[other.role]; } else return { parts: [], notes: [{ k: 'nofront' }], dims: null }; }
  const f = R.front, dim = { X: W(f.box)*k, Z: H(f.box)*k, Y: null }, side = R.right || R.left, plan = R.top || R.bottom;
  const est = { depth: false };
  if (side) dim.Y = W(side.box)*k*(H(f.box)/H(side.box)); else if (plan) dim.Y = H(plan.box)*k*(W(f.box)/W(plan.box));
  else { dim.Y = o.depth || dg.thick || max(1, Math.round(min(dim.X, dim.Z)*.1)); est.depth = !o.depth && !dg.thick; }
  if (side && plan && abs(W(side.box)*H(f.box)/H(side.box)/(H(plan.box)*W(f.box)/W(plan.box))-1) > .03) notes.push({ k: 'mismatch' });
  /* page → mm for each view; a view drawn at another size is stretched to fit the front view */
  for (const v of Object.values(R)) { const [u, w] = AX[v.role], [fu, fw] = FLIP[v.role], b = v.box, su = dim[u]/W(b), sw = dim[w]/H(b);
    if (v !== f && abs((v === side ? H(b)/H(f.box) : W(b)/W(f.box))-1) > .03) notes.push({ k: 'resized', role: v.role });
    v.at = p => [fu > 0 ? (p[0]-b[0])*su : (b[2]-p[0])*su, fw > 0 ? (p[1]-b[1])*sw : (b[3]-p[1])*sw]; }
  /* shape tree of a view: loops in mm with their parents */
  for (const v of Object.values(R)) { const L = [];
    v.cs.forEach((c, ci) => { const P = c.outer.map(v.at); L.push({ P, box: bboxOf(P), A: abs(area(P)), circ: !!c.circ, comp: ci, kind: 'outer', multi: c.faces.length > 1 });
      if (c.faces.length > 1) for (const q of c.faces) { const Q = q.map(v.at); L.push({ P: Q, box: bboxOf(Q), A: abs(area(Q)), circ: !!asCircle(q), comp: ci, kind: 'cell' }); } });
    const outer = L.filter(l => l.kind === 'outer').sort((a, b) => b.A-a.A);
    for (const l of outer) l.root = !outer.some(m => m !== l && m.A > l.A && inside(l.P[0], m.P) && inside(l.P[l.P.length >> 1], m.P));
    const total = dim[AX[v.role][0]]*dim[AX[v.role][1]], lim = max(...Object.values(dim));
    v.L = L.filter(l => l.root || l.circ ? W(l.box) > 0 : max(W(l.box), H(l.box)) > lim*.006 && l.A > total*1.5e-5);
    v.roots = v.L.filter(l => l.root && l.A > total*.004 || l.root && l.A > (outer[0]?.A || 0)*.02); if (!v.roots.length) v.roots = outer.slice(0, 1);
    v.hidMM = v.hid.map(s => [v.at(s.a), v.at(s.b)]); }
  const tol = a => max(.3, a*.006, k*.7);
  const same = (a0, a1, b0, b1) => { const t = tol(a1-a0); return abs(a0-b0) < t && abs(a1-b1) < t; };

  /* a round part: a circle in one view and a mirror-symmetric outline in another */
  const revolve = turned(R, dim, tol); 
  const parts = [], id = () => parts.length+1;
  const rangeIn = (v, ax, l) => { const i = AX[v.role].indexOf(ax); return i < 0 ? null : [l.box[i], l.box[i+2]]; };
  const views3 = Object.values(R);
  /* for a shape seen in view v, look for its other side: a shape in another view with the same extent along the shared axis */
  const NEAR = { front: ['Y', 0], left: ['X', 0], right: ['X', 1], top: ['Z', 1], bottom: ['Z', 0] };
  const allCells = v => v.L.filter(l => l.kind === 'cell' || (!l.multi && !l.root) || (l.root && !l.multi && v.roots.length > 1));
  const taken = new Map();
  function depthOf(v, l) {
    const [d, far] = NEAR[v.role]; let best = null;
    for (const w of views3) { if (w === v || w.role === ({ left: 'right', right: 'left', top: 'bottom', bottom: 'top' })[v.role]) continue; const sh = AX[v.role].find(a => AX[w.role].includes(a)), a = rangeIn(v, sh, l); if (!AX[w.role].includes(d)) continue;
      for (const c of allCells(w)) { const r = rangeIn(w, sh, c); if (!same(...a, ...r)) continue; const q = rangeIn(w, d, c), full = q[1]-q[0] > dim[d]*.995; const key = far ? -q[1] : q[0];
        if (!fits(v, l, d, q)) continue;
        if (!best || key < best.key-tol(1) || (abs(key-best.key) <= tol(1) && q[1]-q[0] < best.q[1]-best.q[0])) best = { key, q, c, w, full }; } }
    if (!best) return null;
    /* the same piece in the remaining views, so that it is not built twice */
    best.also = []; for (const w of views3) { if (w === v || w === best.w || !AX[w.role].includes(d)) continue; const sh = AX[v.role].find(a => AX[w.role].includes(a)); if (!sh) continue; const a = rangeIn(v, sh, l), c = allCells(w).filter(c => same(...a, ...rangeIn(w, sh, c)) && same(...best.q, ...rangeIn(w, d, c))); if (c.length) best.also.push(...c.map(x => [w, x])); else if (l.kind === 'cell') return null; }
    return best; }
  /* a piece must lie inside the outline of every other view */
  function fits(v, l, d, q) { for (const w of views3) { if (w === v || !AX[w.role].includes(d)) continue; const sh = AX[v.role].find(a => AX[w.role].includes(a)); if (!sh) continue; const a = rangeIn(v, sh, l), i = AX[w.role].indexOf(sh);
      for (const s of [.08, .5, .92]) for (const t of [.08, .5, .92]) { const p = []; p[i] = a[0]+(a[1]-a[0])*s; p[1-i] = q[0]+(q[1]-q[0])*t; if (!w.roots.some(r => inside(p, r.P))) return false; } }
    return true; }
  /* hidden (dashed) edges at both sides of a hole tell how deep it goes */
  function hiddenOf(v, l) { const [d] = NEAR[v.role];
    for (const w of views3) { if (w === v || !AX[w.role].includes(d)) continue; const sh = AX[v.role].find(a => AX[w.role].includes(a)); if (!sh) continue; const i = AX[w.role].indexOf(sh), j = 1-i, a = rangeIn(v, sh, l), t = max(tol(a[1]-a[0]), k);
      const at = x => w.hidMM.filter(s => abs(s[0][i]-x) < t && abs(s[1][i]-x) < t).map(s => [min(s[0][j], s[1][j]), max(s[0][j], s[1][j])]), A = at(a[0]), B = at(a[1]);
      for (const p of A) for (const q of B) if (abs(p[0]-q[0]) < t*2 && abs(p[1]-q[1]) < t*2) return p; }
    return null; }
  const kids = []; 
  for (const v of views3) for (const l of v.L) { if (l.root && !(l.kind === 'cell')) continue; if (l.kind === 'outer' && l.multi) continue; kids.push({ v, l }); }
  /* cells of a body that nothing else explains are only edges of that body */
  let matched = 0;
  for (const x of kids) { if (revolve) break; x.m = depthOf(x.v, x.l); if (x.m && x.m.full && x.m.c.kind !== 'cell' && x.l.kind !== 'cell') x.m = null; if (x.m && !x.l.circ) matched++; }
  const mode = o.mode && o.mode !== 'auto' ? o.mode : (matched >= 1 && !revolve) || (dg.asm && kids.filter(x => !x.l.circ).length) ? 'asm' : 'part';
  const order = { front: 0, right: 1, left: 1, top: 2, bottom: 2 }; kids.sort((a, b) => order[a.v.role]-order[b.v.role] || b.l.A-a.l.A);
  const small = max(1.5, min(dim.X, dim.Z, dim.Y)*.02);
  const usedC = new Set();
  for (const { v, l, m } of kids) { if (usedC.has(l)) continue; const [d, far] = NEAR[v.role]; const base = { view: v.role, poly: l.P, circ: l.circ, on: true };
    if (l.circ && (mode === 'part' || hiddenOf(v, l)) && !(m && !m.full)) { if (revolve && stepEdge(revolve, v, l, tol)) continue; const h = hiddenOf(v, l);
      parts.push({ ...base, id: id(), kind: 'hole', from: h ? h[0] : 0, to: h ? h[1] : dim[d], sure: !!h || views3.length === 1 }); continue; }
    if (m) { for (const [w, c] of [[m.w, m.c], ...m.also]) { usedC.add(c); (taken.get(w) || taken.set(w, new Set()).get(w)).add(c); } parts.push({ ...base, id: id(), kind: 'solid', from: m.q[0], to: m.q[1], sure: true }); l.done = true; continue; }
    if (mode === 'part') { if (l.kind === 'cell' || revolve) continue; const h = hiddenOf(v, l); if (views3.length === 1 || h) parts.push({ ...base, id: id(), kind: 'hole', from: h ? h[0] : 0, to: h ? h[1] : dim[d], sure: !!h || views3.length === 1 }); continue; }
    if (l.kind === 'cell' && l.A > l.rootA*.6) continue;
    /* a detail on the surface: thickness is not in the drawing, so it is a small guess */
    parts.push({ ...base, id: id(), kind: 'solid', from: null, to: null, thin: small, sure: false }); }
  /* thin details sit on the nearest solid behind them */
  const solids = () => parts.filter(p => p.kind === 'solid' && p.from !== null);
  for (const p of parts) if (p.from === null) { const [d, far] = NEAR[p.view], b = bboxOf(p.poly), c = [(b[0]+b[2])/2, (b[1]+b[3])/2]; let s = null;
    for (const q of solids()) if (q.view === p.view && inside(c, q.poly) && (s === null || (far ? q.to > s : q.from < s))) s = far ? q.to : q.from;
    if (s === null) { const w = views3.find(w => w !== R[p.view] && AX[w.role].includes(d)); const rest = w ? bodyCells(w) : null; if (rest?.length) { const i = AX[w.role].indexOf(d); s = far ? max(...rest.map(r => r.box[i+2])) : min(...rest.map(r => r.box[i])); } else s = far ? dim[d] : 0; }
    [p.from, p.to] = far ? [s, s+p.thin] : [s-p.thin, s]; delete p.thin; }
  /* the body: what the outlines of all views leave when they are cut out of one block */
  function bodyCells(w) { const T = taken.get(w), out = []; for (const r of w.roots) { if (!r.multi) { if (!T?.has(r)) out.push(r); continue; } const cells = w.L.filter(l => l.kind === 'cell' && l.comp === r.comp), left = cells.filter(c => !T?.has(c)); out.push(...(left.length === cells.length || !left.length && w === f ? [r] : left)); } return out; }
  /* front shapes that became parts of their own stay in the front outline: the body is behind them */
  const body = { id: 0, kind: 'body', on: true, sure: !est.depth, outlines: views3.map(v => ({ view: v.role, polys: (v === f || !taken.get(v) ? v.roots : bodyCells(v)).map(r => r.P) })), revolve };
  const clip = views3.map(v => ({ view: v.role, polys: v.roots.map(r => r.P) }));
  return { parts: [body, ...parts.slice(0, 600)], clip, dims: dim, mode, est, notes, mmPerPt: k, scaled: !!(o.mmPerPt || dg.mmPerPt), views: views3.length };
}
function turned(R, dim, tol) {
  for (const v of Object.values(R)) { const r = v.roots; if (r.length !== 1 || !r[0].circ) continue; const D = W(r[0].box);
    for (const w of Object.values(R)) { if (w === v || w.role === v.role) continue; const sh = AX[v.role].find(a => AX[w.role].includes(a)), ax = AX[w.role].find(a => a !== sh); if (AX[v.role].includes(ax) || w.roots.length !== 1) continue; const i = AX[w.role].indexOf(sh), o = w.roots[0], c = D/2, t = tol(D);
      const P = o.P.map(p => i ? [p[1]-c, p[0]] : [p[0]-c, p[1]]); if (abs(o.box[i+2]-o.box[i]-D) > t) continue;
      if (!P.every(p => P.some(q => abs(q[0]+p[0]) < t*1.5 && abs(q[1]-p[1]) < t*1.5) || onEdge([-p[0], p[1]], P, t*1.5))) continue;
      const cv = AX[v.role].map(a => dim[a]/2); return { axis: ax, center: Object.fromEntries(AX[v.role].map((a, n) => [a, cv[n]])), profile: P, view: v.role }; } }
  return null;
}
const onEdge = (p, P, t) => P.some((b, i) => { const a = P[(i-1+P.length)%P.length], dx = b[0]-a[0], dy = b[1]-a[1], L = dx*dx+dy*dy || 1, u = max(0, min(1, ((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L)); return hyp(p[0]-a[0]-u*dx, p[1]-a[1]-u*dy) < t; });
/* a circle that is only the edge of a step in a turned part, not a bore */
function stepEdge(rv, v, l, tol) { if (v.role !== rv.view) return false; const c = [(l.box[0]+l.box[2])/2, (l.box[1]+l.box[3])/2], a = AX[v.role], r = W(l.box)/2; if (hyp(c[0]-rv.center[a[0]], c[1]-rv.center[a[1]]) > tol(r*2)) return false; return rv.profile.some(p => abs(abs(p[0])-r) < tol(r*2)); }

/* ------------------------------------------------------------ 6. solids (Manifold) */
/* prism of polygons seen in a view, between two depths, turned into model axes */
const TURN = { X: [0, 1, 0, 0, 0, 1, 1, 0, 0], Y: [1, 0, 0, 0, 0, 1, 0, 1, 0], Z: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
export function solids(M, model, onStep) {
  const { Manifold, CrossSection } = M, D = model.dims, axisOf = { front: 'Y', left: 'X', right: 'X', top: 'Z', bottom: 'Z' }, big = max(D.X, D.Y, D.Z)*2+10;
  const place = (m, ax) => { const t = TURN[ax]; return m.transform([t[0], t[1], t[2], 0, t[3], t[4], t[5], 0, t[6], t[7], t[8], 0, 0, 0, 0, 1]); };
  const cs = polys => CrossSection.union(polys.map(p => new CrossSection([p], 'NonZero').add(new CrossSection([p.slice().reverse()], 'NonZero'))));
  const prism = (polys, view, a, b, shrink) => { let s = cs(polys); if (shrink) s = s.offset(-shrink, 'Miter'); return place(Manifold.extrude(s, max(b-a, .01)).translate([0, 0, a]), axisOf[view]); };
  const hull = L => { let m = null; for (const o of L) { if (!o.polys.length) return null; const p = prism(o.polys, o.view, -big/4, big); m = m ? m.intersect(p) : p; } return m; };
  const block = box => Manifold.cube([box[1]-box[0], box[3]-box[2], box[5]-box[4]]).translate([box[0], box[2], box[4]]);
  const whole = block([0, D.X, 0, D.Y, 0, D.Z]), clip = hull(model.clip);
  const holes = model.parts.filter(p => p.kind === 'hole' && p.on).map(p => { const e = max(.05, (p.to-p.from)*.002); return { v: prism([p.poly], p.view, p.from-e, p.to+e) }; }), out = [];
  for (const p of model.parts) { if (p.kind === 'hole' || p.kind === 'off') continue; let m;
    if (p.kind === 'body') {
      if (p.revolve) { const r = p.revolve, half = CrossSection.ofPolygons([r.profile], 'EvenOdd').intersect(CrossSection.square([big, big*2]).translate([0, -big/2])); m = Manifold.revolve(half, 96); const c = r.center;
        m = r.axis === 'Z' ? m.translate([c.X, c.Y, 0]) : place(m, r.axis).translate(r.axis === 'Y' ? [c.X, 0, c.Z] : [0, c.Y, c.Z]); }
      else m = hull(p.outlines)?.intersect(whole);
      if (!m) { p.empty = true; continue; }
      /* sheet-metal box, open at the front */
      if (p.wall > 0) { const b = m.boundingBox(), t = p.wall; m = m.subtract(prism(p.outlines[0].polys, 'front', b.min[1]-1, b.max[1]-t, t)); }
    } else { m = prism([p.poly], p.view, p.from, p.to); if (clip && p.sure && !p.edited) { const c = clip.intersect(m); if (c.volume() > m.volume()*.2 && c.volume() < m.volume()*.995) m = c; }
      if (p.wall > 0) { const t = p.wall, far = p.view === 'right' || p.view === 'top'; m = m.subtract(prism([p.poly], p.view, far ? p.from+t : p.from-1, far ? p.to+1 : p.to-t, t)); } }
    for (const h of holes) m = m.subtract(h.v);
    if (m.isEmpty() || m.volume() < 1e-4) { p.empty = true; continue; } p.empty = false;
    const g = m.getMesh(), b = m.boundingBox(); out.push({ id: p.id, pos: strip(g), idx: g.triVerts, box: b, vol: m.volume() }); onStep && onStep(out.length); }
  return out;
}
const strip = g => { if (g.numProp === 3) return g.vertProperties; const n = g.vertProperties.length/g.numProp, o = new Float32Array(n*3); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) o[i*3+j] = g.vertProperties[i*g.numProp+j]; return o; };

/* ------------------------------------------------------------ 7. sheet metal: flat pattern + bend notes */
function unfold(dg, view, views, o) {
  const k = o.mmPerPt || dg.mmPerPt || 25.4/72, cs = shapes(dg, view.box, o.minW), notes = []; if (!cs.length) return { parts: [], notes: [{ k: 'empty', role: 'flat' }], dims: null };
  const outer = cs.reduce((a, c) => abs(area(c.outer)) > abs(area(a.outer)) ? c : a), b = outer.box, at = p => [(p[0]-b[0])*k, (b[3]-p[1])*k];
  const holes = cs.filter(c => c !== outer && inside(c.outer[0], outer.outer)).filter((c, _, A) => !A.some(d => d !== c && (c.circ && !d.circ && d.outer.some(p => inside(p, c.outer)) || d.box[0] < c.box[0]-.05 && d.box[1] < c.box[1]-.05 && d.box[2] > c.box[2]+.05 && d.box[3] > c.box[3]+.05 && inside(c.outer[0], d.outer) && !(d.circ && !c.circ))));
  /* the bend line of a note is parallel to it and close by */
  const inB = p => p[0] > view.box[0]-2 && p[0] < view.box[2]+2 && p[1] > view.box[1]-2 && p[1] < view.box[3]+2;
  const cand = dg.S.concat(dg.hid).filter(s => !s.curve && len(s) > 6 && inB(s.a) && inB(s.b) && !(o.minW && !s.dash && s.w >= o.minW)), pairs = [];
  const on = dg.bends.filter(n => inB([n.t.x, n.t.y]));
  for (const n of on) for (const l of cand) { const c = Math.cos(n.t.ang), s = Math.sin(n.t.ang), dx = l.b[0]-l.a[0], dy = l.b[1]-l.a[1], L = len(l); if (abs(dx*s-dy*c) > L*.05) continue;
    const u0 = (l.a[0]-n.t.x)*c+(l.a[1]-n.t.y)*s, u1 = (l.b[0]-n.t.x)*c+(l.b[1]-n.t.y)*s, p = abs(-(l.a[0]-n.t.x)*s+(l.a[1]-n.t.y)*c); if (p > n.t.h*4 || min(u0, u1) > 0 || max(u0, u1) < 0) continue;
    pairs.push({ n, l, p: p+abs(u0+u1)/L*n.t.h*2 }); }
  pairs.sort((x, y) => x.p-y.p); const nd = new Set(), ld = new Set(), bends = [];
  for (const { n, l } of pairs) { if (nd.has(n) || ld.has(l)) continue; nd.add(n); ld.add(l); bends.push({ a: at(l.a), b: at(l.b), up: n.up, deg: n.deg, r: n.r, on: true }); }
  if (bends.length < on.length) notes.push({ k: 'bendmiss', n: on.length-bends.length });
  const t = o.thick || dg.thick || 2; if (!o.thick && !dg.thick) notes.push({ k: 'nothick' });
  bends.forEach((x, i) => { x.id = i+1; if (x.r === null) x.r = t; });
  /* sizes of the folded part in the other views, to check against */
  const vs = views.filter(v => v.role !== 'flat' && v.role !== 'none'), sz = r => { const v = vs.find(v => r.includes(v.role)); if (!v) return null; const c = shapes(dg, v.box, o.minW); if (!c.length) return null; const q = c.reduce((a, x) => uni(a, x.box), [1/0, 1/0, -1/0, -1/0]); return [W(q)*k, H(q)*k]; };
  const F = sz(['front']), S = sz(['left', 'right']), P = sz(['top', 'bottom']);
  const target = F || S || P ? { X: F?.[0] ?? P?.[0] ?? null, Y: S?.[0] ?? P?.[1] ?? null, Z: F?.[1] ?? S?.[1] ?? null } : null;
  return { flat: { outer: outer.outer.map(at), holes: holes.map(c => ({ P: c.outer.map(at), circ: !!c.circ })), bends, t, size: [W(b)*k, H(b)*k] }, target, parts: [], notes, mode: 'flat', dims: null, est: { depth: false }, mmPerPt: k, scaled: !!(o.mmPerPt || dg.mmPerPt), views: 1 };
}

const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; /* column-major */
const m4 = (a, b) => { const o = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let i = 0; i < 4; i++) s += a[i*4+r]*b[c*4+i]; o.push(s); } return o; };
const p4 = (m, p) => [0, 1, 2].map(r => m[r]*p[0]+m[4+r]*p[1]+m[8+r]*p[2]+m[12+r]);
export function foldSolids(M, model) {
  const { Manifold, CrossSection } = M, { outer, holes, bends, t } = model.flat, X = P => CrossSection.ofPolygons([P], 'NonZero').add(CrossSection.ofPolygons([P.slice().reverse()], 'NonZero'));
  let mat = X(outer); if (holes.length) mat = mat.subtract(CrossSection.union(holes.map(h => X(h.P))));
  const run = K => {
    const B = bends.filter(x => x.on !== false && x.deg > 0).map(x => { const d = [x.b[0]-x.a[0], x.b[1]-x.a[1]], L = hyp(...d), e = [d[0]/L, d[1]/L], n = [-e[1], e[0]], th = x.deg*Math.PI/180; return { x, L, e, n, th, BA: th*(x.r+K*t) }; });
    const rect = (q, c0, c1, ext) => { const f = (s, c) => [q.x.a[0]+q.e[0]*s+q.n[0]*c, q.x.a[1]+q.e[1]*s+q.n[1]*c]; return X([f(-ext, c0), f(q.L+ext, c0), f(q.L+ext, c1), f(-ext, c1)]); };
    /* cut the sheet along every bend; reach a little past the line if its two sides still touch */
    let rest = mat, n = rest.decompose().length; for (const q of B) { for (q.ext of [.3, 1, 2, 4, 7]) { const c = rest.subtract(rect(q, -q.BA/2, q.BA/2, q.ext)), m = c.decompose().filter(p => p.area() > .5).length; if (m > n || q.ext === 7) { q.cut = m > n; if (q.cut) { rest = c; n = m; } break; } } }
    const G = rest.decompose().filter(p => p.area() > .5).map(cs => { const P = cs.toPolygons(); return { cs, P, A: cs.area() }; }).sort((a, b) => b.A-a.A);
    const has = (g, p) => g.P.reduce((c, q) => c !== inside(p, q), false), links = [];
    for (const q of B) { if (!q.cut) continue; const strip = mat.intersect(rect(q, -q.BA/2, q.BA/2, q.ext)); for (const pc of strip.decompose()) { const P = pc.toPolygons(); if (pc.area() < .3) continue; const ss = P.flat().map(p => (p[0]-q.x.a[0])*q.e[0]+(p[1]-q.x.a[1])*q.e[1]), s0 = min(...ss), s1 = max(...ss); let A = -1, C = -1;
      for (const f of [.5, .3, .7, .15, .85, .05, .95]) { const s = s0+(s1-s0)*f, pt = c => [q.x.a[0]+q.e[0]*s+q.n[0]*c, q.x.a[1]+q.e[1]*s+q.n[1]*c], i = G.findIndex(g => has(g, pt(-q.BA/2-.2))), j = G.findIndex(g => has(g, pt(q.BA/2+.2))); if (i >= 0 && A < 0) A = i; if (j >= 0 && C < 0) C = j; }
      if (A >= 0 && C >= 0 && A !== C) links.push({ q, pc, A, C }); } }
    return { B, G, links };
  };
  const pose = ({ G, links }) => { G[0].m = I4; const seen = new Set([0]), que = [0]; 
    while (que.length) { const g = que.shift(); for (const l of links) { if (l.done || (l.A !== g && l.C !== g)) continue; const far = l.A === g ? l.C : l.A; l.done = true; if (seen.has(far)) { l.loop = true; continue; } seen.add(far); que.push(far);
      const q = l.q, sg = l.A === g ? 1 : -1, e = q.e, n = [q.n[0]*sg, q.n[1]*sg], o = [q.x.a[0]-n[0]*q.BA/2, q.x.a[1]-n[1]*q.BA/2], up = q.x.up, r = q.x.r, h = up ? t+r : -r, th = up ? q.th : -q.th;
      /* local frame: s along the bend, c across it, w through the thickness */
      l.f = { e, n, o, h, up, r, th: q.th, BA: q.BA, base: G[g].m }; l.child = far;
      const F = [e[0], e[1], 0, 0, n[0], n[1], 0, 0, 0, 0, 1, 0, o[0], o[1], 0, 1], Fi = [e[0], n[0], 0, 0, e[1], n[1], 0, 0, 0, 0, 1, 0, -(e[0]*o[0]+e[1]*o[1]), -(n[0]*o[0]+n[1]*o[1]), 0, 1], c = Math.cos(th), s = Math.sin(th);
      const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], R = [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
      G[far].m = m4(G[g].m, m4(F, m4(T(0, 0, h), m4(R, m4(T(0, -q.BA, -h), Fi))))); G[far].bend = q.x; G[far].from = g; } } };
  const size = ({ G }) => { let a = [1/0, 1/0, 1/0], b = [-1/0, -1/0, -1/0]; for (const g of G) if (g.m) for (const P of g.P) for (const p of P) for (const w of [0, t]) { const q = p4(g.m, [...p, w]); for (let i = 0; i < 3; i++) { a[i] = min(a[i], q[i]); b[i] = max(b[i], q[i]); } } return [b[0]-a[0], b[2]-a[2], b[1]-a[1]]; };
  /* bend allowance: the K factor that makes the folded size agree with the other views, else 0.44 */
  let K = model.K, T = model.target, tries = K != null ? [K] : T ? [.3, .33, .36, .4, .44, .47, .5, .27, .24] : [.44], best = null;
  for (const c of tries) { const r = run(c); pose(r); const s = size(r), e = T ? [T.X && abs(s[0]-T.X), T.Z && abs(s[2]-T.Z)].filter(x => x !== null && x !== undefined && !Number.isNaN(x)) : [0], E = e.reduce((a, x) => a+x, 0); if (!best || E < best.E-.02) best = { r, s, E, c }; }
  const { r, s } = best, out = [], fin = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
  const parts = [], sheets = r.G.filter(g => g.m);
  sheets.forEach((g, i) => { let m = Manifold.extrude(g.cs, t).transform(g.m); const L = r.links.filter(l => l.child === r.G.indexOf(g) && l.f);
    for (const l of L) { const f = l.f, N = max(3, Math.ceil(l.q.x.deg/12)), Rn = (c0, c1) => X([[-1e4, c0], [1e4, c0], [1e4, c1], [-1e4, c1]].map(([a, c]) => [f.o[0]+f.e[0]*a+f.n[0]*c, f.o[1]+f.e[1]*a+f.n[1]*c]));
      for (let j = 0; j < N; j++) { const cs = l.pc.intersect(Rn(f.BA*j/N, f.BA*(j+1)/N)); if (cs.isEmpty()) continue;
        const w = Manifold.extrude(cs, t).warp(v => { const a = (v[0]-f.o[0])*f.e[0]+(v[1]-f.o[1])*f.e[1], c = (v[0]-f.o[0])*f.n[0]+(v[1]-f.o[1])*f.n[1], ph = c/f.BA*f.th, rho = f.up ? f.r+t-v[2] : f.r+v[2], ac = rho*Math.sin(ph), hi = f.up ? t+f.r-rho*Math.cos(ph) : -f.r+rho*Math.cos(ph); v[0] = f.o[0]+f.e[0]*a+f.n[0]*ac; v[1] = f.o[1]+f.e[1]*a+f.n[1]*ac; v[2] = hi; }).transform(f.base); m = m.add(w); } }
    m = m.transform(fin); if (m.isEmpty()) return; const id = i; parts.push({ id, kind: i ? 'flange' : 'plate', bend: g.bend, sure: true, on: true, from: 0, to: 0 }); const me = m.getMesh(); out.push({ id, pos: strip(me), idx: me.triVerts, box: m.boundingBox(), vol: m.volume() }); });
  model.parts = parts; model.dims = { X: s[0], Y: s[1], Z: s[2] }; model.kUsed = best.c; model.unbent = r.B.filter(q => !r.links.some(l => l.q === q && l.f)).map(q => q.x.id); model.loose = r.G.length-sheets.length;
  return out;
}
