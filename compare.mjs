/* "Compare files" page: an old file against a new one, with what was removed in red and what was added in green.
   PDF, pictures and DXF are laid on top of each other; Excel is compared cell by cell; Word, PowerPoint and text by their words.
   Everything runs in the browser. The files are not uploaded or saved anywhere. */
import { inkOf, split, paint, regions, textDiff, align, edges, splitColour, paintColour } from './compare-core.mjs';
import { kindOf, nativeOf, extOf, oops, sameBytes, sameStep, readLines, textChanges, wordDiff, readBook, bookChanges, colName } from './compare-docs.mjs';
import { readDXF, matchDXF, offsetDXF, framePair, boxOf, nameOfPrim } from './compare-dxf.mjs';
import { sampleRev } from './compare-sample.mjs';
import { phrases, readTitle, fromName } from './check-core.mjs';

const isAr = () => document.documentElement.lang === 'ar', L = (en, ar) => isAr() ? ar : en;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = s => `<span class="num">${esc(s)}</span>`, MAXSCAN = 40, PXCAP = 12e6;
const TOL = { fine: .3, normal: .6, loose: 1.6 }; /* points on the paper */
let root, pdfLib, $ = s => root.querySelector(s);
const side = () => ({ doc: null, name: '', pages: 0, err: '', busy: false, kind: '', bytes: null, data: null });
let F = { a: side(), b: side() }, sample = false, st = null, dc = null, view = { x: 0, y: 0, z: 1 }, ui = { mode: 'diff', marks: true, tol: 'normal', sel: -1, adj: false };

const CSS = `
.cp{padding:20px max(4vw,16px) 40px;display:grid;gap:18px;grid-template-columns:minmax(0,1fr)}.cp[hidden]{display:none!important}
.cp h2{font-size:18px;margin:0}.cp p{margin:0}.cp .mu{color:var(--mut);font-size:14px;line-height:1.6;max-width:80ch}
.cp .two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.cp .drop{border:2px dashed var(--line);border-radius:14px;padding:clamp(22px,5vw,48px) 16px;display:grid;gap:12px;justify-items:center;align-content:center;text-align:center;background:var(--soft)}.cp .drop.has{border-style:solid}
.cp .drop.over{border-color:var(--acc);background:var(--accs)}.cp .drop b{font-size:19px}.cp .drop .fn{overflow-wrap:anywhere;font-size:15px}
.cp .pick{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:8px;background:var(--acc);color:#fff;font-weight:600;cursor:pointer}.cp .pick.q{background:var(--bg);color:var(--ink);border:1px solid var(--line);min-height:36px;padding:0 12px;font-size:13px}
:root[data-theme=dark] .cp .pick:not(.q){color:#0d0e18}.cp .pick:focus-within{outline:2px solid var(--acc);outline-offset:2px}.cp .pick input{position:absolute;opacity:0;width:1px;height:1px}
.cp .w{color:var(--mid)}.cp .g{color:var(--grn);font-weight:600}.cp .err{color:var(--bad);font-size:14px}
.cp .files{display:flex;flex-wrap:wrap;gap:10px 28px;align-items:center}.cp .files>div{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.cp .files b{overflow-wrap:anywhere}
.cp .k{width:14px;height:14px;border-radius:4px;flex:none;display:inline-block}.cp .k.r{background:#d62818}.cp .k.a{background:#008c3e}.cp .k.c{background:#787e8a}
.cp .pgs{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px}.cp .pgs button{flex:none;min-height:40px;padding:0 12px;font-size:14px;display:inline-flex;gap:8px;align-items:center}.cp .pgs small{color:var(--mut);font-weight:600}.cp .pgs small.ch{color:var(--mid)}
.cp button[aria-pressed=true],.cp button[aria-current=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}.cp button[aria-current=true] small{color:inherit}
.cp .tl{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.cp .tl button,.cp .tl select{min-height:40px;padding:0 12px;font-size:14px}.cp .tl .sp{margin-inline-start:auto}
.cp .lg{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14px}.cp .lg span{display:inline-flex;gap:6px;align-items:center}
.cp .stage{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:16px}
.cp .vw{position:relative;border:1px solid var(--line);border-radius:14px;background:var(--soft);height:clamp(400px,72vh,820px);overflow:hidden;touch-action:none;direction:ltr}.cp .vw canvas{position:absolute;inset:0;width:100%;height:100%;cursor:grab;outline-offset:-3px}.cp .vw canvas:active{cursor:grabbing}
.cp .vw .st{position:absolute;inset-inline:0;top:0;padding:10px;text-align:center;background:var(--bg);border-bottom:1px solid var(--line);font-size:14px}
.cp .zm{position:absolute;right:10px;bottom:10px;display:flex;gap:6px}.cp .zm button{min-width:42px;min-height:42px;padding:0 10px}
.cp .pl{border:1px solid var(--line);border-radius:14px;display:flex;flex-direction:column;height:clamp(400px,72vh,820px);overflow:hidden}.cp .ph{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid var(--line)}.cp .ph button{min-height:36px;padding:0 10px;font-size:13px}
.cp .pl ul{list-style:none;margin:0;padding:0;overflow-y:auto;flex:1}.cp .pl li{border-bottom:1px solid var(--line)}.cp .pl li button{width:100%;border:0;border-radius:0;background:none;display:grid;grid-template-columns:28px minmax(0,1fr);gap:10px;align-items:start;text-align:start;padding:10px 14px;font-weight:500;font-size:14px;line-height:1.45}.cp .pl li button[aria-current=true]{background:var(--accs);color:var(--ink)}
.cp .pl .n{width:26px;height:26px;border-radius:99px;display:grid;place-items:center;color:#fff;font-size:12px;font-weight:700}.cp .n.add{background:#008c3e}.cp .n.rem{background:#d62818}.cp .n.mod{background:#9a5b00}
.cp .tx{display:block;overflow-wrap:anywhere;font-size:14px;margin-top:2px}.cp .tx s{color:var(--red)}.cp .tx i{color:var(--grn);font-style:normal;font-weight:600}
.cp .adj{display:grid;gap:12px;border:1px solid var(--line);border-radius:14px;padding:14px;background:var(--soft)}.cp .adj label{display:inline-flex;gap:8px;align-items:center;font-size:14px}.cp .adj input{width:90px;min-height:40px;padding:0 8px}

.cp .note{border:1px solid var(--line);border-radius:14px;padding:14px 16px;background:var(--soft);display:grid;gap:6px;font-size:15px;line-height:1.6}.cp .kinds{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:18px 32px}.cp .kinds h3{font-size:15px;margin:0 0 4px}
.cp .dv{border:1px solid var(--line);border-radius:14px;height:clamp(400px,72vh,820px);overflow:auto;background:var(--bg);position:relative}
.cp .dv del{background:#d6281826;color:var(--red);text-decoration:line-through}.cp .dv ins{background:#008c3e26;color:var(--grn);text-decoration:none;font-weight:600}
.cp .ln{display:grid;grid-template-columns:46px 46px minmax(0,1fr);font-size:14px;line-height:1.65}.cp .ln>i{font-style:normal;color:var(--mut);font-size:12px;text-align:center;padding-top:4px;border-inline-end:1px solid var(--line);user-select:none}.cp .ln>span{padding:2px 12px;white-space:pre-wrap;overflow-wrap:anywhere;unicode-bidi:plaintext;text-align:start}
.cp .ln.add,.cp tr.add td{background:#008c3e1a}.cp .ln.rem,.cp tr.rem td{background:#d628181a}.cp .ln.rem>span,.cp tr.rem td{color:var(--red);text-decoration:line-through}.cp .ln.mod{background:#9a5b0014}.cp .now{outline:2px solid var(--acc);outline-offset:-2px}
.cp .gapr{padding:6px 14px;color:var(--mut);font-size:13px;background:var(--soft);text-align:center}
.cp .dv table{border-collapse:separate;border-spacing:0;font-size:13px;width:max-content;min-width:100%}.cp .dv td,.cp .dv th{border:0;border-inline-end:1px solid var(--line);border-bottom:1px solid var(--line);padding:6px 9px;max-width:320px;overflow-wrap:anywhere;text-align:start;vertical-align:top;position:static;background:none}.cp .dv th{background:var(--soft);color:var(--mut);font-weight:600;text-align:center;font-size:12px}.cp .dv thead th{position:sticky;top:0;z-index:1}
.cp .dv td.add,.cp .dv th.add{background:#008c3e1f}.cp .dv td.rem,.cp .dv th.rem{background:#d628181f}.cp .dv td.mod{background:#9a5b0024}.cp .dv td del,.cp .dv td ins{display:block;width:fit-content}.cp .dv td.gapr{text-align:center}
@media(max-width:900px){.cp .dv{height:62vh}.cp .ln{grid-template-columns:34px 34px minmax(0,1fr)}.cp .stage{grid-template-columns:minmax(0,1fr)}.cp .vw{height:62vh}.cp .pl{height:auto;max-height:420px}}
@media(max-width:560px){.cp .two{grid-template-columns:minmax(0,1fr)}.cp .tl .sp{margin-inline-start:0}}`;

async function pdfjs() { if (!pdfLib) { const m = await import(new URL('pdf.min.mjs', document.baseURI).href); m.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', document.baseURI).href; pdfLib = m; } return pdfLib; }
const ERR = () => ({ locked: L('This file is protected with a password, or is in an old format. Save a copy without one and try again.', 'الملف ده عليه باسورد أو بصيغة قديمة. احفظ نسخة جديدة من غير باسورد وجرّب تاني.'), bad: L('This file could not be opened. It may be damaged.', 'الملف ده مش بيفتح، ممكن يكون فيه مشكلة.'), pic: L('This browser cannot open this picture. Save it as PNG or JPG.', 'المتصفح مش بيفتح الصورة دي. احفظها PNG أو JPG.'), big: L('This file is too big to compare here.', 'الملف ده كبير زيادة على المقارنة هنا.'),
  dxfbin: L('This is a binary DXF. Save it again as a normal (ASCII) DXF.', 'ده DXF من النوع الثنائي (Binary). احفظه تاني DXF عادي (ASCII).'), dxfempty: L('No lines were found in this DXF.', 'مفيش خطوط رسم في ملف الـ DXF ده.'), dxf3d: L('This DXF has no 2D lines that can be read. Export the drawing view as a 2D DXF or a PDF.', 'الـ DXF ده مفيهوش خطوط 2D تتقري. صدّر الرسمة DXF ثنائي الأبعاد أو PDF.') });
const word = k => k === 'a' ? L('Old file', 'الملف القديم') : L('New file', 'الملف الجديد');

/* ---------- files ---------- */
const group = k => k === 'img' || k === 'pdf' ? 'page' : k;
async function load(k, data, name) {
  const f = F[k] = { ...side(), name, busy: true, old: F[k].old || F[k].doc, bytes: data, kind: kindOf(name, data) }; stop(); draw();
  try { await new Promise(r => setTimeout(r, 20));
    if (f.kind === 'pdf') { const P = await pdfjs(), doc = await P.getDocument({ data: data.slice(), isEvalSupported: false }).promise; if (F[k] !== f) { doc.destroy(); return; } f.doc = doc; }
    else if (f.kind === 'img') f.doc = await picture(data, name); else if (f.kind === 'dxf') { f.data = readDXF(data); f.doc = { numPages: 1, getPage: async () => f.page, destroy() {} }; }
    else if (f.kind === 'table') { if (!window.XLSX) throw oops('bad'); f.data = readBook(window.XLSX, name, data); } else if (f.kind === 'text') f.data = await readLines(name, data);
    if (F[k] !== f) return; f.pages = f.doc?.numPages || 1; }
  catch (e) { console.warn('compare', e); if (F[k] !== f) return; f.err = e?.name === 'PasswordException' ? 'locked' : e?.why || 'bad'; }
  try { f.old?.destroy(); } catch (e) {} f.old = null; f.busy = false; if (ready('a') && ready('b')) begin(); else draw();
}
const ready = k => F[k].bytes && !F[k].busy && !F[k].err;
/* a picture as a one-page document. 1000 points along its long side; unit = points per pixel */
async function picture(data, name) {
  const u = URL.createObjectURL(new Blob([data], { type: extOf(name) === 'svg' ? 'image/svg+xml' : '' })), im = new Image(); try { im.src = u; await im.decode(); } catch (e) { throw oops('pic'); } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
  const w = im.naturalWidth || 1000, h = im.naturalHeight || 700, unit = 1000/Math.max(w, h), page = { img: true, unit, size: { width: w*unit, height: h*unit }, paint: (g, s, ox, oy) => { g.imageSmoothingEnabled = s*unit < 3; g.imageSmoothingQuality = 'high'; g.drawImage(im, ox, oy, w*unit*s, h*unit*s); } };
  return { numPages: 1, getPage: async () => page, destroy() {} };
}
async function take(k, files) {
  files = [...files || []]; if (!files.length) return; if (sample) { F = { a: side(), b: side() }; sample = false; }
  if (files.length > 1) { files = files.slice(0, 2).sort((p, q) => p.name.localeCompare(q.name, undefined, { numeric: true })); await Promise.all(files.map(async (f, i) => load(i ? 'b' : 'a', new Uint8Array(await f.arrayBuffer()), f.name))); return; }
  load(k, new Uint8Array(await files[0].arrayBuffer()), files[0].name);
}
function stop() { dc = null; if (st) { st.dead = true; st.task?.forEach(t => t.cancel()); st = null; } }

/* ---------- comparing ---------- */
function begin() {
  const ga = group(F.a.kind), gb = group(F.b.kind); if (ga !== gb || !['page', 'dxf'].includes(ga)) return beginDocs(ga === gb ? ga : 'mix');
  stop(); if (ga === 'dxf') { const o = offsetDXF(F.a.data.prims, F.b.data.prims).off; [F.a.page, F.b.page] = framePair(F.a.data.prims, F.b.data.prims, o); F.off = o; }
  const n = Math.max(F.a.pages, F.b.pages);
  st = { page: 1, list: Array.from({ length: n }, (_, i) => ({ a: i+1 <= F.a.pages ? i+1 : 0, b: i+1 <= F.b.pages ? i+1 : 0 })), base: null, tile: null };
  ui.sel = -1; ui.adj = false; draw(); openPage(1).then(() => st && scan(st));
}
const pageOf = async (k, n) => n ? F[k].doc.getPage(n) : null;
async function sizes(p) { const pa = await pageOf('a', p.a), pb = await pageOf('b', p.b), va = pa && (pa.size || pa.getViewport({ scale: 1 })), vb = pb && (pb.size || pb.getViewport({ scale: 1 })); return { pa, pb, va, vb }; }
/* B sits on A with x = p.k·xB + p.dx. Draws the area [x,y,w,h] (points) of one page at s pixels per point */
async function shot(pg, area, s, k, dx, dy, own, only) {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(area[2]*s)); c.height = Math.max(1, Math.round(area[3]*s)); const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  if (pg?.paint) pg.paint(g, s*k, (dx-area[0])*s, (dy-area[1])*s, only); else if (pg) { const t = pg.render({ canvasContext: g, viewport: pg.getViewport({ scale: s*k, offsetX: (dx-area[0])*s, offsetY: (dy-area[1])*s }) }); own?.push(t); await t.promise; }
  const px = g.getImageData(0, 0, c.width, c.height); return { c, ink: inkOf(px), px: pg?.img ? px : null };
}
async function texts(pg, k, dx, dy) {
  if (!pg || pg.paint) return []; const v = pg.getViewport({ scale: 1 }), T = await pg.getTextContent(), out = [];
  for (const i of T.items) { const s = (i.str || '').trim().replace(/\s+/g, ' '); if (!s) continue; const m = pdfLib.Util.transform(v.transform, i.transform), l = Math.hypot(m[0], m[1]) || 1, u = [m[0]/l, m[1]/l], H = Math.hypot(m[2], m[3]) || i.height, q = [m[2]/H, m[3]/H];
    const P = [[0, -.15], [i.width, -.15], [0, .8], [i.width, .8]].map(([a, b]) => [m[4]+u[0]*a+q[0]*H*b, m[5]+u[1]*a+q[1]*H*b]), X = P.map(p => p[0]*k+dx), Y = P.map(p => p[1]*k+dy); out.push({ s, box: [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)] }); }
  return out;
}
const boxesAt = (ch, area, s) => ch.map(t => [(t.box[0]-area[0])*s, (t.box[1]-area[1])*s, (t.box[2]-area[0])*s, (t.box[3]-area[1])*s]);
/* p = one entry of the page list. zone: line the pages up on this area only. Leaves the found changes on p */
/* what is only in A and only in B, for one picture of the two */
async function diffOf(p, pa, pb, A, B, area, s) {
  if (p.dxf) { const one = async (pg, L, dx, dy) => L.length ? (await shot(pg, area, s, 1, dx, dy, null, L)).ink : new Uint8Array(A.ink.length); return { rem: await one(pa, p.dxf.rem, 0, 0), add: await one(pb, p.dxf.add, p.dx, p.dy) }; }
  if (A.px && B.px) return splitColour(A.px, B.px, Math.min(6, Math.max(1, Math.round(TOL[ui.tol]*s*1.5))));
  return split(A.ink, B.ink, A.c.width, A.c.height, Math.max(1, Math.round(TOL[ui.tol]*s)), boxesAt(p.ch, area, s));
}
/* DXF: the lines themselves are compared by their coordinates, so the picture only shows the answer */
function matchPage(p, zone) {
  const A = F.a.data.prims, B = F.b.data.prims, fr = F.a.page.fr; p.k = 1; p.off ||= F.off; p.set = true; p.noalign = false;
  if (zone) { const X = x => (x-fr.X(0))/fr.sc, Y = y => (fr.Y(0)-y)/fr.sc, r = offsetDXF(A, B, [X(zone[0]), Y(zone[3]), X(zone[2]), Y(zone[1])]); if (r.hits) { p.off = r.off; p.zone = zone; } else p.noalign = true; }
  p.dx = p.off[0]*fr.sc; p.dy = -p.off[1]*fr.sc; p.dxf = matchDXF(A, B, p.off); const t = (L, side, dx, dy) => L.map(q => ({ s: nameOfPrim(q), side, box: boxOf(q, fr, dx, dy) })).filter(q => q.s); p.ch = [...t(p.dxf.rem, 'a', 0, 0), ...t(p.dxf.add, 'b', p.dx, p.dy)];
}
async function analyse(p, { zone, keep, cap = PXCAP } = {}, own) {
  const { pa, pb, va, vb } = await sizes(p), one = !pa || !pb, z = va || vb; const dxf = F.a.kind === 'dxf', pic = pa?.img && pb?.img; if (dxf) { matchPage(p, zone); zone = null; } if (pic) cap = Math.min(cap, 4e6); if (p.k === undefined) { p.k = 1; p.dx = p.dy = 0; }
  const same = one || Math.abs(va.width-vb.width) < va.width*.01 && Math.abs(va.height-vb.height) < va.height*.01, frame = () => [0, 0, z.width, z.height], area = frame(), s = Math.min(pic ? 1/Math.min(pa.unit, pb.unit) : 3, Math.sqrt(cap/(area[2]*area[3])));
  let A = await shot(pa, area, s, 1, 0, 0, own), B, moved = '';
  const w = A.c.width, h = A.c.height;
  if (!one && (!p.set || zone)) {
    const native = pic ? pa.unit/pb.unit : 1, tries = zone ? [p.k] : [...new Set([1, ...(same ? [] : [Math.min(va.width/vb.width, va.height/vb.height)]), ...(Math.abs(native-1) > .01 ? [native] : [])])], lines = P => pic ? edges(P.px) : P.ink; let best = null;
    for (const k of tries) { const x = zone ? p.dx : 0, y = zone ? p.dy : 0, b = await shot(pb, area, s, k, x, y, own), r = align(lines(A), lines(b), w, h, zone?.map(v => v*s), zone ? .25 : .1); if (r && (!best || r.score > best.score+.03)) best = { ...r, k, b, x, y }; }
    if (best) { p.k = best.k; p.dx = best.x+best.dx/s; p.dy = best.y+best.dy/s; p.set = true; if (zone) p.zone = zone; if (!best.dx && !best.dy) B = best.b; } else if (zone) moved = 'none';
  }
  B ||= await shot(pb, area, s, p.k, p.dx, p.dy, own);
  const [ta, tb] = one ? [[], []] : await Promise.all([texts(pa, 1, 0, 0), texts(pb, p.k, p.dx, p.dy)]), ch = dxf ? p.ch : textDiff(ta, tb); p.ch = ch; const d = one ? null : await diffOf(p, pa, pb, A, B, area, s);
  p.size = area; p.found = one ? [] : regions(d.rem, d.add, w, h, s, ch.filter(t => t.box[2] > 0 && t.box[3] > 0 && t.box[0] < area[2] && t.box[1] < area[3])); if (p.zone) { const q = p.zone; p.found = p.found.filter(f => f.box[0] < q[2] && f.box[2] > q[0] && f.box[1] < q[3] && f.box[3] > q[1]); }
  const gone = new Set(ch.filter(t => t.side === 'a').map(t => t.s)); p.moved = ch.filter(t => t.side === 'b' && gone.has(t.s) && !/^[ØR][\d.]+$/.test(t.s)).length; p.one = one; p.tol = ui.tol; p.noalign = moved === 'none';
  if (!one) { let ink = 0, bad = 0; for (let i = 0; i < d.rem.length; i++) { if (pic || A.ink[i] > 110 || B.ink[i] > 110) ink++; if (d.rem[i] > 110 || d.add[i] > 110) bad++; } p.share = ink ? bad/ink : 0; p.blank = !ink; }
  return keep ? { area, s, ...pics(A, B, d, one) } : null;
}
function pics(A, B, d, one) { const c = document.createElement('canvas'); c.width = A.c.width; c.height = A.c.height; const g = c.getContext('2d'), I = g.createImageData(c.width, c.height), no = new Uint8Array(A.ink.length); A.px && B.px ? paintColour(I, A.px, B.px, d ? d.rem : no, d ? d.add : no) : paint(I, A.ink, B.ink, d ? d.rem : no, d ? d.add : no); g.putImageData(I, 0, 0); return { diff: c, a: A.c, b: B.c }; }

async function openPage(n, opt = {}) {
  const me = st; if (!me) return; const tok = me.tok = {}, p = me.list[n-1], fresh = me.page !== n || !me.base; me.page = n; me.busy = true; me.bad = false; me.tile = null; if (fresh) { me.base = null; ui.sel = -1; } me.task?.forEach(t => t.cancel()); const own = me.task = [];
  status(); drawPages(); if (fresh) drawList();
  try { await new Promise(r => setTimeout(r, 20)); const b = await analyse(p, { ...opt, keep: true }, own); if (me.dead || me.tok !== tok) return; me.base = b; if (fresh) fit(); if (ui.sel >= p.found.length) ui.sel = -1; }
  catch (e) { if (me.dead || me.tok !== tok) return; console.warn('compare', e); me.bad = true; }
  me.busy = false; status(); drawPages(); drawList(); drawAdj(); ask(); later();
}
async function scan(me) { for (const p of me.list.slice(0, MAXSCAN)) { while (me.busy && !me.dead) await new Promise(r => setTimeout(r, 200)); if (me.dead) return; if (p.found) continue; try { await analyse(p, { cap: 6e6 }); } catch (e) { p.fail = true; console.warn('compare page', e); } if (me.dead) return; drawPages(); await new Promise(r => setTimeout(r, 30)); } }

/* ---------- picture: pan, zoom, sharp redraw of what is on screen ---------- */
let cv, due = 0, timer = 0;
const ask = () => { due ||= requestAnimationFrame(show1); }, W = () => cv.clientWidth, H = () => cv.clientHeight, cur = () => st?.list[st.page-1];
function fit() { const p = cur(); if (!p?.size || !cv?.clientWidth) return; const z = Math.min((W()-24)/p.size[2], (H()-24)/p.size[3]); view = { z, x: p.size[2]/2-W()/2/z, y: p.size[3]/2-H()/2/z, fit: true }; later(); ask(); }
function zoom(f, x = W()/2, y = H()/2) { const p = cur(); if (!p?.size) return; const z = Math.min(F.a.kind === 'dxf' ? 400 : 24, Math.max(Math.min(W()/p.size[2], H()/p.size[3])*.6, view.z*f)); view = { z, x: view.x+x/view.z-x/z, y: view.y+y/view.z-y/z }; later(); ask(); }
function pan(dx, dy) { view = { ...view, x: view.x-dx/view.z, y: view.y-dy/view.z, fit: false }; later(); ask(); }
function goTo(i) { const p = cur(), r = p?.found[i]; ui.sel = i; if (r) { const b = r.box, w = b[2]-b[0], h = b[3]-b[1], z = Math.min(9, W()*.5/Math.max(w, 1), H()*.5/Math.max(h, 1)); view = { z, x: (b[0]+b[2])/2-W()/2/z, y: (b[1]+b[3])/2-H()/2/z }; later(); } drawList(); ask(); }
const COLR = { add: '#008c3e', rem: '#d62818', mod: '#9a5b00' };
function marks(g, p, X, Y, k, sel) { p.found.forEach((r, i) => { r.at = null; const b = r.box, m = 4, x = X(b[0])-m, y = Y(b[1])-m, w = (b[2]-b[0])*k.z+2*m, h = (b[3]-b[1])*k.z+2*m; if (x+w < 0 || y+h < 0 || x > g.canvas.width || y > g.canvas.height) return; g.strokeStyle = g.fillStyle = COLR[r.kind]; g.lineWidth = (i === sel ? 3 : 1.5)*k.u; g.setLineDash(i === sel ? [] : [6*k.u, 4*k.u]); g.strokeRect(x, y, w, h); g.setLineDash([]);
  const q = 10*k.u, cx = Math.max(q, x), cy = Math.max(q, y); r.at = [cx, cy]; g.beginPath(); g.arc(cx, cy, q, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `700 ${11*k.u}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(i+1, cx, cy+.5*k.u); }); }
function show1() {
  due = 0; if (!cv?.isConnected || !W()) return; const D = Math.min(devicePixelRatio || 1, 2), w = Math.round(W()*D), h = Math.round(H()*D); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const g = cv.getContext('2d'); g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W(), H()); if (!st?.base) return;
  const X = v => (v-view.x)*view.z, Y = v => (v-view.y)*view.z, put = o => { g.imageSmoothingQuality = 'high'; g.drawImage(o[ui.mode], X(o.area[0]), Y(o.area[1]), o.area[2]*view.z, o.area[3]*view.z); };
  put(st.base); if (st.tile && st.tile.s > view.z*D*.6) put(st.tile);
  if (ui.marks) marks(g, cur(), X, Y, { z: view.z, u: 1 }, ui.sel);
}
function later() { clearTimeout(timer); timer = setTimeout(sharpen, 220); }
async function sharpen() {
  const me = st, D = Math.min(devicePixelRatio || 1, 2), s = view.z*D; if (!me?.base || me.busy || s < me.base.s*1.1) return; const p = cur(), v = view, x = Math.max(0, v.x), y = Math.max(0, v.y), area = [x, y, Math.min(p.size[2], v.x+W()/v.z)-x, Math.min(p.size[3], v.y+H()/v.z)-y]; if (area[2] <= 0 || area[3] <= 0) return;
  const tok = me.tt = {}, ok = () => !me.dead && me.tt === tok && !me.busy && cur() === p;
  try { const { pa, pb } = await sizes(p), A = await shot(pa, area, s, 1, 0, 0), B = await shot(pb, area, s, p.k, p.dx, p.dy); if (!ok()) return; const d = p.one ? null : await diffOf(p, pa, pb, A, B, area, s); if (!ok()) return; me.tile = { area, s, ...pics(A, B, d) }; ask(); } catch (e) { console.warn('compare detail', e); }
}
function wireView() {
  const pts = new Map(); let start = null; const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX-r.left, e.clientY-r.top]; };
  cv.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaMode ? e.deltaY*30 : e.deltaY))*.0022), ...at(e)); }, { passive: false });
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, at(e)); start = pts.size === 1 ? at(e) : null; });
  cv.addEventListener('pointermove', e => { const o = pts.get(e.pointerId); if (!o) return; const n = at(e); if (pts.size === 1) pan(n[0]-o[0], n[1]-o[1]); else { const q = [...pts].find(([id]) => id !== e.pointerId)[1], d0 = Math.hypot(o[0]-q[0], o[1]-q[1]), d1 = Math.hypot(n[0]-q[0], n[1]-q[1]); if (d0 > 5) zoom(d1/d0, q[0], q[1]); } pts.set(e.pointerId, n); });
  cv.addEventListener('pointerup', e => { const n = at(e); if (start && Math.hypot(n[0]-start[0], n[1]-start[1]) < 5 && ui.marks && st?.base) { const L0 = cur().found, i = L0.findIndex(r => r.at && Math.hypot(r.at[0]-n[0], r.at[1]-n[1]) < 14); if (i >= 0) { ui.sel = i; drawList(true); ask(); } } });
  for (const k of ['pointerup', 'pointercancel']) cv.addEventListener(k, e => { pts.delete(e.pointerId); start = null; });
  cv.addEventListener('keydown', e => { const m = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key]; if (m) { e.preventDefault(); pan(...m); } else if (e.key === '+' || e.key === '=') zoom(1.25); else if (e.key === '-') zoom(.8); else if (e.key === '0') fit(); });
}

/* ---------- drawing the page ---------- */
const file = (k, t, q) => `<label class="pick${q ? ' q' : ''}">${t}<input type="file" data-f="${k}" ${q ? '' : ' multiple'}></label>`;
const KIND = () => ({ add: L('Added', 'اتضاف'), rem: L('Removed', 'اتشال'), mod: L('Changed', 'اتعدّل') });
const nameOf = k => sample ? (k === 'a' ? 'Rev A' : 'Rev B') : F[k].name;
function head() { const f = k => `<div><i class="k ${k === 'a' ? 'r' : 'a'}"></i><span>${word(k)}:</span> <b dir="auto">${esc(nameOf(k))}</b>${file(k, L('Change', 'غيّر'), true)}</div>`; return `<div class="files">${f('a')}${f('b')}<button type="button" data-a="swap" style="min-height:36px;font-size:13px">${L('Swap old and new', 'بدّل القديم بالجديد')}</button></div>`; }
const kinds = () => `<div class="kinds"><div><h3>${L('On top of each other', 'الاتنين فوق بعض')}</h3><p class="mu">${window.__vk?.w ? L('PDF and pictures (PNG, JPG…). A PDF can also be compared with a picture.', 'PDF والصور (PNG و JPG…). وينفع كمان PDF مع صورة.') : L('PDF, DXF and pictures (PNG, JPG…). A PDF can also be compared with a picture.', 'PDF و DXF والصور (PNG و JPG…). وينفع كمان PDF مع صورة.')}</p></div><div><h3>${L('By their content', 'بالمحتوى')}</h3><p class="mu">${L('Excel and CSV cell by cell. Word, PowerPoint and text files by their words.', 'Excel و CSV خلية بخلية. و Word و PowerPoint وملفات النص بالكلام.')}</p></div>${window.__vk?.w ? '' : `<div><h3>${L('Cannot be read here', 'مابتتقريش هنا')}</h3><p class="mu">${L('SolidWorks, Inventor, CATIA, DWG and STEP. You only learn whether the two files are identical. To see what changed, export both as PDF or DXF.', 'SolidWorks و Inventor و CATIA و DWG و STEP. هتعرف بس الملفين متطابقين ولا لأ. عشان تشوف إيه اللي اتغير صدّر الاتنين PDF أو DXF.')}</p></div>`}</div>`;
function draw() {
  if (!root) return;
  if (dc) { drawDocs(); return; }
  if (!st) {
    const box = k => { const f = F[k]; return `<div class="drop${f.bytes && !f.busy && !f.err ? ' has' : ''}" data-k="${k}"><b>${word(k)}</b>${f.busy ? `<span role="status">${L('Opening…', 'بيفتح…')}</span>` : f.bytes && !f.err ? `<span class="fn" dir="auto">${esc(f.name)}</span>` : `<span class="mu">${L('Drop the file here', 'ارمي الملف هنا')}</span>`}${f.err ? `<span class="err" role="alert">${ERR()[f.err]}</span>` : ''}${file(k, f.bytes ? L('Choose another', 'اختار ملف تاني') : L('Choose a file', 'اختار ملف'))}</div>`; };
    root.innerHTML = `<div class="two">${box('a')}${box('b')}</div><div class="tl">${window.__vk?.w ? '' : `<button type="button" data-a="sample">${L('Try it on a sample drawing', 'جرّب على رسمة جاهزة')}</button>`}<span class="mu">${L('The files stay on this device. They are not uploaded or saved.', 'الملفات بتفضل على جهازك، مش بتترفع ولا بتتحفظ.')}</span></div>${kinds()}`; return;
  }
  const m = (k, t) => `<button type="button" data-m="${k}" aria-pressed="${ui.mode === k}">${t}</button>`, dxf = F.a.kind === 'dxf', skip = dxf ? [...new Set(['a', 'b'].flatMap(k => Object.keys(F[k].data.skipped)))] : [];
  root.innerHTML = `${head()}
    <div class="pgs" id="cpPg"${st.list.length < 2 ? ' hidden' : ''}></div>
    <div class="tl">${m('diff', L('Differences', 'الفرق'))}${m('a', L('Old file', 'القديم'))}${m('b', L('New file', 'الجديد'))}<button type="button" data-a="marks" aria-pressed="${ui.marks}">${L('Numbers', 'الأرقام')}</button><button type="button" class="sp" data-a="adj" aria-expanded="${ui.adj}">${L('Line up the pages', 'ظبط النسختين على بعض')}</button><button type="button" data-a="png">${L('Save as picture', 'احفظ صورة')}</button>${ecnBtn()}</div>
    <div class="adj" id="cpAdj" hidden></div>
    <div class="stage"><div class="vw" id="cpV"><div class="zm"><button type="button" data-a="in" aria-label="${L('Zoom in', 'كبّر')}">+</button><button type="button" data-a="out" aria-label="${L('Zoom out', 'صغّر')}">−</button><button type="button" data-a="fit">${L('Whole page', 'الصفحة كلها')}</button></div><div class="st" id="cpS" role="status" hidden></div></div>
      <div class="pl"><div class="ph"><h2 id="cpH"></h2><button type="button" data-a="copy">${L('Copy list', 'انسخ القايمة')}</button></div><ul id="cpL"></ul></div></div>
    <div class="lg"><span><i class="k r"></i>${L('In the old one only (removed)', 'في القديمة بس (اتشال)')}</span><span><i class="k a"></i>${L('In the new one only (added)', 'في الجديدة بس (اتضاف)')}</span><span><i class="k c"></i>${L('Same in both', 'زي ما هو')}</span></div>
    <p class="mu">${dxf ? L('Lines are compared by their real coordinates in model space, so a shift of 0.02 of a drawing unit shows. Layers that are off are left out. ', 'الخطوط بتتقارن بإحداثياتها الحقيقية في الـ model space، فأي حركة أكبر من 0.02 من وحدة الرسم بتبان. والـ layers المقفولة مش داخلة. ')+(skip.length ? L('Not compared in these files: ', 'حاجات في الملفين دول ماتقارنتش: ')+esc(skip.join(', '))+'.' : '') : F.a.kind === 'img' && F.b.kind === 'img' ? L('Pictures are compared by colour. Where the old and new pictures both have something at the same place, it is shown in orange.', 'الصور بتتقارن بالألوان. والمكان اللي فيه حاجة اتبدّلت بحاجة تانية بيبان برتقالي.') : L('The comparison is of what is drawn on the paper. A shift smaller than about 0.2 mm on the sheet may not show, so read the changed dimensions in the list as well.', 'المقارنة على المرسوم في الورقة. أي حركة أقل من حوالي 0.2 مم على الورقة ممكن ماتبانش، فراجع كمان المقاسات اللي اتغيرت في القايمة.')}</p>${sameNote()}`;
  $('#cpV').prepend(cv); ro.disconnect(); ro.observe($('#cpV')); cv.setAttribute('aria-label', L('Drawing. Drag to move, scroll to zoom.', 'الرسمة. اسحب للتحريك، والعجلة للتكبير.')); drawPages(); drawList(); drawAdj(); status(); ask();
}
const ro = new ResizeObserver(() => { if (!cv.isConnected) return; if (view.fit || !view.z) fit(); else { later(); ask(); } });
function status() { const e = $('#cpS'); if (!e || !st) return; e.hidden = !(st.busy || st.bad); e.textContent = st.busy ? L('Comparing…', 'بنقارن…') : L('This page could not be drawn. Try another page.', 'الصفحة دي ماترسمتش. جرّب صفحة تانية.'); }
function drawPages() { const e = $('#cpPg'); if (!e || !st) return; const x = e.scrollLeft; e.innerHTML = st.list.map((p, i) => `<button type="button" data-p="${i+1}" aria-current="${st.page === i+1}">${L('Page', 'صفحة')} ${num(i+1)}<small${p.found?.length || p.one ? ' class="ch"' : ''}>${!p.a ? L('new', 'جديدة') : !p.b ? L('removed', 'اتشالت') : p.fail ? '!' : !p.found ? (i < MAXSCAN ? '…' : '') : p.found.length ? L(`${p.found.length} changed`, `${p.found.length} تغيير`) : L('same', 'زي بعض')}</small></button>`).join(''); e.scrollLeft = x; }
function drawList(scroll) {
  const e = $('#cpL'); if (!e || !st) return; const p = cur(), h = $('#cpH'); if (!st.base || !p.found) { h.textContent = L('Changes', 'التغييرات'); e.innerHTML = ''; return; }
  h.textContent = L('Changes', 'التغييرات')+' ('+p.found.length+')'; const K = KIND(), top = e.scrollTop, note = t => `<li style="padding:12px 14px;font-size:14px;line-height:1.6">${t}</li>`;
  const pre = p.zone ? note(L('Lined up on one view, so only the changes around it are listed. “Line up the pages” → “Back to automatic” brings back the whole page.', 'النسختين مظبوطين على مسقط واحد، فالقايمة فيها التغييرات اللي حواليه بس. «ظبط النسختين على بعض» ثم «رجّع التلقائي» يرجّع الصفحة كلها.')) : p.one ? note(`<b>${p.a ? L('This page is only in the old revision.', 'الصفحة دي في النسخة القديمة بس.') : L('This page is only in the new revision.', 'الصفحة دي في النسخة الجديدة بس.')}</b>`) : p.blank ? note(L('This page is empty in both.', 'الصفحة دي فاضية في النسختين.')) : !p.found.length ? note(`<span class="g">${L('No difference found on this page.', 'مفيش فرق في الصفحة دي.')}</span>`) : p.share > .3 && F.a.kind !== 'dxf' && F.a.kind !== 'img' || p.moved > 3 ? note(`<span class="w">${L('A view may have moved to another place on the sheet. Zoom in on it, then use “Line up the pages” to compare it on its own.', 'غالبًا فيه مسقط اتنقل من مكانه في الورقة. كبّر عليه واستخدم «ظبط النسختين على بعض» عشان يتقارن لوحده.')}</span>`) : '';
  e.innerHTML = pre+p.found.map((r, i) => `<li><button type="button" data-r="${i}" aria-current="${ui.sel === i}"><span class="n ${r.kind}">${i+1}</span><span>${K[r.kind]}${r.from || r.to ? `<span class="tx">${r.from ? `<s dir="auto">${esc(cut(r.from))}</s>` : ''}${r.from && r.to ? (isAr() ? ' ← ' : ' → ') : ''}${r.to ? `<i dir="auto">${esc(cut(r.to))}</i>` : ''}</span>` : `<span class="tx" style="color:var(--mut)">${lineWord()}</span>`}</span></button></li>`).join(''); e.scrollTop = top;
  if (scroll) e.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
}
const lineWord = () => F.a.kind === 'img' && F.b.kind === 'img' ? L('Part of the picture', 'جزء من الصورة') : L('Lines', 'خطوط الرسم');
const cut = s => s.length > 140 ? s.slice(0, 140)+'…' : s;
function drawAdj() {
  const e = $('#cpAdj'); if (!e || !st) return; const p = cur(); e.hidden = !ui.adj; if (!ui.adj) return; const o = (v, t) => `<option value="${v}"${ui.tol === v ? ' selected' : ''}>${t}</option>`, bs = Array.from({ length: F.b.pages }, (_, i) => `<option value="${i+1}"${p.b === i+1 ? ' selected' : ''}>${i+1}</option>`).join('');
  e.innerHTML = `<p class="mu">${L('The pages are lined up on their own. If a view moved to another place on the sheet, zoom in on it until it fills the picture, then press the button: the two are lined up on that view.', 'النسختين بيتظبطوا على بعض لوحدهم. لو مسقط اتنقل من مكانه في الورقة، كبّر عليه لحد ما يملا الصورة ودوس الزرار، فيتظبطوا على المسقط ده.')}</p>
    <div class="tl"><button type="button" class="pri" data-a="zone">${L('Line up on what is shown', 'ظبط على اللي ظاهر')}</button><button type="button" data-a="auto">${L('Back to automatic', 'رجّع التلقائي')}</button><span class="tl" dir="ltr"${F.a.kind === 'dxf' ? ' hidden style="display:none"' : ''}>${[['←', -1, 0, L('Move new left', 'حرّك الجديدة شمال')], ['→', 1, 0, L('Move new right', 'حرّك الجديدة يمين')], ['↑', 0, -1, L('Move new up', 'حرّك الجديدة لفوق')], ['↓', 0, 1, L('Move new down', 'حرّك الجديدة لتحت')]].map(([t, x, y, n]) => `<button type="button" data-n="${x},${y}" aria-label="${n}" title="${n}">${t}</button>`).join('')}</span>${p.noalign ? `<span class="w" role="alert">${L('There are not enough lines in this area.', 'المكان ده مفيهوش خطوط كفاية.')}</span>` : ''}</div>
    <div class="tl"${F.a.kind === 'dxf' ? ' hidden style="display:none"' : ''}><label>${L('Size of the new one %', 'حجم الجديدة %')} <input type="number" id="cpK" min="10" max="1000" step="0.1" value="${+((p.k || 1)*100).toFixed(2)}"></label><label>${L('Small shifts', 'الحركات الصغيرة')} <select id="cpT">${o('fine', L('Show them', 'اظهرها'))}${o('normal', L('Normal', 'عادي'))}${o('loose', L('Ignore them', 'تجاهلها'))}</select></label>${p.a && F.b.pages > 1 ? `<label>${L('Compare with page', 'قارن بصفحة')} <select id="cpB">${p.b ? '' : '<option value="" selected>—</option>'}${bs}</select></label>` : ''}</div>`;
}

/* ---------- files read as content ---------- */
const sameNote = () => sameBytes(F.a.bytes, F.b.bytes) ? `<div class="note"><span class="g">${L('The two files are exactly the same, byte for byte.', 'الملفين متطابقين بالظبط.')}</span></div>` : '';
const SHOW = 3, MAXROWS = 1500, MAXLIST = 800;
function beginDocs(kind) {
  stop(); dc = { kind, page: 0, all: false, sel: -1, same: sameBytes(F.a.bytes, F.b.bytes) };
  try { if (kind === 'table') { dc.sheets = bookChanges(F.a.data, F.b.data); dc.page = Math.max(0, dc.sheets.findIndex(s => s.found.length || s.one)); } else if (kind === 'text') dc.res = textChanges(F.a.data, F.b.data); } catch (e) { console.warn('compare', e); dc.kind = 'fail'; } draw();
}
const res = () => dc.kind === 'table' ? dc.sheets[dc.page] : dc.res;
function drawDocs() {
  const k = dc.kind; if (k !== 'table' && k !== 'text') { root.innerHTML = head()+`<div class="note" role="status">${otherNote()}</div>${kinds()}`; return; }
  const R = res();
  root.innerHTML = `${head()}${k === 'table' && dc.sheets.length > 1 ? `<div class="pgs">${dc.sheets.map((s, i) => `<button type="button" data-sh="${i}" aria-current="${i === dc.page}"><span dir="auto">${esc(s.name)}</span><small${s.one || s.found.length ? ' class="ch"' : ''}>${s.one === 'add' ? L('new', 'جديد') : s.one ? L('removed', 'اتشال') : s.found.length ? L(`${s.found.length} changed`, `${s.found.length} تغيير`) : L('same', 'زي بعض')}</small></button>`).join('')}</div>` : ''}
    <div class="tl"><button type="button" data-all="0" aria-pressed="${!dc.all}">${L('Changes only', 'التغييرات بس')}</button><button type="button" data-all="1" aria-pressed="${dc.all}">${k === 'table' ? L('Whole sheet', 'الشيت كله') : L('Whole file', 'الملف كله')}</button>${ecnBtn()}</div>
    <div class="stage"><div class="dv" id="cpD" tabindex="0"${k === 'table' ? ' dir="ltr"' : ''}></div><div class="pl"><div class="ph"><h2>${L('Changes', 'التغييرات')} (${R.found.length})</h2><button type="button" data-a="copy">${L('Copy list', 'انسخ القايمة')}</button></div><ul id="cpL"></ul></div></div>
    <p class="mu">${k === 'table' ? L('Values and formulas are compared. Colours, borders, charts and pictures are not. When rows or columns were added or removed, formulas are not compared, because Excel renumbers them.', 'المقارنة على القيم والمعادلات. الألوان والحدود والرسوم البيانية والصور مش داخلة. ولو فيه صفوف أو أعمدة اتضافت أو اتشالت، المعادلات مابتتقارنش لأن Excel بيغيّر أرقامها.') : L('The words are compared. Fonts, colours, spacing and pictures are not.', 'المقارنة على الكلام. الخطوط والألوان والمسافات والصور مش داخلة.')}</p>${sameNote()}`;
  drawBody(); drawDocList();
}
function otherNote() {
  const a = F.a, b = F.b, ea = extOf(a.name), eb = extOf(b.name), n = nativeOf(a.name) || nativeOf(b.name);
  if (dc.kind === 'fail') return `<b class="w">${L('These two files could not be compared.', 'الملفين دول ماتقارنوش.')}</b>`;
  if (dc.kind === 'mix') return `<b class="w">${L('The two files are of different types', 'الملفين من نوعين مختلفين')} (${num('.'+ea)} ${L('and', 'و')} ${num('.'+eb)}).</b><span>${L('Save both in the same type, then compare them.', 'احفظ الاتنين بنفس النوع وبعدين قارنهم.')}</span>`;
  const mb = f => num((f.bytes.length/1024).toLocaleString('en', { maximumFractionDigits: 0 })+' KB'), how = { cad2: L('Export both drawings as DXF or PDF, then compare those.', 'صدّر الرسمتين DXF أو PDF، وقارنهم.'), cad3: L('Export the drawing of each one as PDF or DXF, then compare those.', 'صدّر رسمة كل واحد PDF أو DXF، وقارنهم.'), step: L('Export the drawing of each one as PDF or DXF, then compare those.', 'صدّر رسمة كل واحد PDF أو DXF، وقارنهم.'), doc: L('Save both as Word (.docx), PowerPoint (.pptx) or PDF, then compare those.', 'احفظ الاتنين Word (.docx) أو PowerPoint (.pptx) أو PDF، وقارنهم.'), pic: L('Save both as PNG, JPG or PDF, then compare those.', 'احفظ الاتنين PNG أو JPG أو PDF، وقارنهم.') }[n] || L('Export both as PDF, then compare those.', 'صدّر الاتنين PDF، وقارنهم.');
  if (dc.same) return `<span class="g">${L('The two files are exactly the same, byte for byte.', 'الملفين متطابقين بالظبط.')}</span>`;
  if (n === 'step' && ea === eb && /^ste?p$/.test(ea) && sameStep(a.bytes, b.bytes)) return `<span class="g">${L('The model is the same in both. Only the file header (date and name) differs.', 'المجسم واحد في الاتنين. الفرق في بيانات الملف بس (التاريخ والاسم).')}</span>`;
  return `<b class="w">${L('The two files are not identical, but what changed inside them cannot be shown here.', 'الملفين مش متطابقين، بس مش هينفع نعرض هنا إيه اللي اتغير جواهم.')}</b><span>${L('This type', 'النوع ده')} (${num('.'+(ea || '?'))}) ${L('cannot be read in the browser. Saving a file again can also change it without a change in the design.', 'مش بيتقري في المتصفح. وكمان مجرد حفظ الملف تاني ممكن يغيّره من غير أي تعديل في التصميم.')}</span><span>${how}</span><span class="mu">${L('Size', 'الحجم')}: ${mb(a)} ${isAr() ? '←' : '→'} ${mb(b)}</span>`;
}
/* the rows to show: every changed one with a few around it, or all of them */
function visible(rows, hit) { if (dc.all) return rows.slice(0, MAXROWS); const keep = new Uint8Array(rows.length); rows.forEach((r, i) => { if (hit(r)) for (let j = Math.max(0, i-SHOW); j <= Math.min(rows.length-1, i+SHOW); j++) keep[j] = 1; }); const o = []; let gap = 0; for (let i = 0; i < rows.length && o.length < MAXROWS; i++) { if (keep[i]) { if (gap) o.push({ gap }); gap = 0; o.push(rows[i]); } else gap++; } if (gap && o.length < MAXROWS) o.push({ gap }); return o; }
const gapText = n => `${num(n)} ${L('rows the same', 'سطر زي ما هو')}`, none = t => `<p style="padding:18px" class="g">${t}</p>`;
function drawBody() {
  const e = $('#cpD'), R = res(); if (!e) return; const cutNote = v => v.length >= MAXROWS ? `<div class="gapr">${L('Only the first part is shown here.', 'المعروض هنا أول جزء بس.')}</div>` : '';
  if (R.one) { e.innerHTML = `<p style="padding:18px" dir="auto">${R.one === 'add' ? L('This sheet is only in the new file.', 'الشيت ده في الملف الجديد بس.') : L('This sheet is only in the old file.', 'الشيت ده في الملف القديم بس.')}</p>`; return; }
  if (!R.found.length && !dc.all) { e.innerHTML = none(L('No difference found.', 'مفيش فرق.')); return; }
  if (dc.kind === 'text') { const v = visible(R.rows, r => r.kind); e.innerHTML = v.map(r => r.gap ? `<div class="gapr">${gapText(r.gap)}</div>` : `<div class="ln ${r.kind}"${r.kind ? ` data-c="${r.n}"` : ''}><i>${r.i >= 0 ? r.i+1 : ''}</i><i>${r.j >= 0 ? r.j+1 : ''}</i><span dir="auto">${r.kind === 'mod' ? wordDiff(r.a, r.b).map(([k, t]) => k ? `<${k}>${esc(t)}</${k}>` : esc(t)).join('') : esc(r.j >= 0 ? r.b : r.a) || ' '}</span></div>`).join('')+cutNote(v); return; }
  const s = R, colOf = {}; s.found.forEach((f, i) => { if (f.what === 'col') colOf[f.col] = { kind: f.kind, i }; }); const top = Object.keys(colOf).length ? new Set(s.rows.slice(0, 15)) : null, v = visible(s.rows, r => r.kind || r.cells || top?.has(r)), cols = s.cols.slice(0, 200), html = c => esc(c?.w || (c?.f ? '='+c.f : ''));
  e.innerHTML = `${s.was ? `<div class="gapr" dir="auto">${L('Sheet renamed from', 'اسم الشيت كان')} ${esc(s.was)}</div>` : ''}<table><thead><tr><th></th>${cols.map(([p, q], c) => `<th${colOf[c] ? ` class="${colOf[c].kind}" data-c="${colOf[c].i}"` : ''}>${colName(q >= 0 ? q : p)}</th>`).join('')}</tr></thead><tbody>${v.map(r => { if (r.gap) return `<tr><td class="gapr" colspan="${cols.length+1}" dir="auto">${gapText(r.gap)}</td></tr>`;
    const A = r.i >= 0 ? s.a.rows[r.i] : [], B = r.j >= 0 ? s.b.rows[r.j] : []; return `<tr${r.kind ? ` class="${r.kind}" data-c="${r.n}"` : ''}><th>${(r.j >= 0 ? r.j : r.i)+1}</th>${cols.map(([p, q], c) => { const x = p >= 0 ? A[p] : null, y = q >= 0 ? B[q] : null, i = r.cells?.[c]; if (i === undefined) return `<td${colOf[c] && !r.kind ? ` class="${colOf[c].kind}"` : ''} dir="auto">${html(r.kind === 'rem' || q < 0 ? x : y)}</td>`; const f = s.found[i]; return `<td class="${f.kind}" data-c="${i}" dir="auto">${f.from ? `<del>${esc(f.from)}</del>` : ''}${f.to ? `<ins>${esc(f.to)}</ins>` : ''}</td>`; }).join('')}</tr>`; }).join('')}</tbody></table>${cutNote(v)}`;
}
/* one change as [title, old, new] */
function tell(f) {
  const K = KIND(), rng = (a, b) => a === b ? a+1 : `${a+1}–${b+1}`;
  if (f.what === 'cell') return [`${num(f.at)} ${f.formula ? L('Formula changed', 'المعادلة اتغيرت') : K[f.kind]}`, f.from, f.to]; if (f.what === 'col') return [`${L('Column', 'عمود')} ${num(f.name)} ${K[f.kind]}`, f.kind === 'rem' ? f.head : '', f.kind === 'add' ? f.head : ''];
  if (f.what === 'row') { const add = f.kind === 'add', k = add ? 'j' : 'i', S = (add ? res0(f).b : res0(f).a).rows[f.row[k]].filter(Boolean).map(c => c.w).filter(Boolean).join(' | '); return [`${L('Row', 'صف')} ${num(rng(f.row[k], f.last[k]))} ${K[f.kind]}`, add ? '' : S, add ? S : '']; }
  const r = f.rows[0], t = l => l.map(x => x.a || x.b).join(' / '); if (f.kind === 'mod') { const w = wordDiff(r.a, r.b), pick = k => w.filter(x => x[0] === k).map(x => x[1].trim()).filter(Boolean).join(' … '); return [`${L('Line', 'سطر')} ${num(r.j+1)} ${K.mod}`, pick('del'), pick('ins')]; }
  const k = f.kind === 'add' ? 'j' : 'i'; return [`${L('Line', 'سطر')} ${num(rng(r[k], f.rows.at(-1)[k]))} ${K[f.kind]}`, f.kind === 'rem' ? t(f.rows) : '', f.kind === 'add' ? t(f.rows) : ''];
}
const res0 = f => dc.sheets.find(s => s.found.includes(f));
function drawDocList() {
  const e = $('#cpL'), R = res(); if (!e) return; const top = e.scrollTop;
  e.innerHTML = R.found.slice(0, MAXLIST).map((f, i) => { const [t, a, b] = tell(f); return `<li><button type="button" data-d="${i}" aria-current="${dc.sel === i}"><span class="n ${f.kind}">${i+1}</span><span>${t}<span class="tx">${a ? `<s dir="auto">${esc(cut(a))}</s>` : ''}${a && b ? (isAr() ? ' ← ' : ' → ') : ''}${b ? `<i dir="auto">${esc(cut(b))}</i>` : ''}</span></span></button></li>`; }).join('')+(R.found.length > MAXLIST ? `<li style="padding:12px 14px;font-size:14px">${L('Only the first', 'المعروض أول')} ${num(MAXLIST)} ${L('are listed here. “Copy list” has them all.', 'بس. «انسخ القايمة» فيها الكل.')}</li>` : ''); e.scrollTop = top;
}
function docClick(b) {
  if (b.dataset.sh) { dc.page = +b.dataset.sh; dc.sel = -1; draw(); } else if (b.dataset.all) { dc.all = b.dataset.all === '1'; draw(); }
  else if (b.dataset.d) { dc.sel = +b.dataset.d; drawDocList(); const D = $('#cpD'); D.querySelectorAll('.now').forEach(x => x.classList.remove('now')); const t = D.querySelector(`[data-c="${dc.sel}"]`); if (t) { t.classList.add('now'); const r = t.getBoundingClientRect(), q = D.getBoundingClientRect(); D.scrollTop += r.top-q.top-D.clientHeight/3; if (t.tagName === 'TD' || t.tagName === 'TH') D.scrollLeft += r.left-q.left-D.clientWidth/3; } } else return false; return true;
}
function docText() {
  const o = [`${nameOf('a')} → ${nameOf('b')}`], line = (f, i) => { const [t, a, b] = tell(f); return `${i+1}. ${t.replace(/<[^>]+>/g, '')}${a || b ? ': '+[a, b].filter(Boolean).join(' → ') : ''}`; };
  if (dc.kind === 'table') dc.sheets.forEach(s => { if (s.one) o.push('', `${s.name}: ${s.one === 'add' ? L('new sheet', 'شيت جديد') : L('sheet removed', 'شيت اتشال')}`); else if (s.found.length) o.push('', s.name, ...s.found.map(line)); }); else if (dc.res) o.push('', ...dc.res.found.map(line)); if (o.length < 3) o.push(L('No difference found.', 'مفيش فرق.')); return o.join('\n');
}

/* ---------- take it out: list and picture ---------- */
const say = t => { window.__enh?.toast ? window.__enh.toast(t, 'ok') : (() => { const e = $('#cpS'); if (!e) return; e.hidden = false; e.textContent = t; setTimeout(status, 2500); })(); };
function listText() { if (dc) return docText(); const K = KIND(), o = [`${nameOf('a')} → ${nameOf('b')}`]; st.list.forEach((p, i) => { if (!p.a || !p.b) o.push('', `${L('Page', 'صفحة')} ${i+1}: ${!p.a ? L('new page', 'صفحة جديدة') : L('page removed', 'صفحة اتشالت')}`); else if (p.found?.length) o.push('', `${L('Page', 'صفحة')} ${i+1}`, ...p.found.map((r, j) => `${j+1}. ${K[r.kind]}${r.from || r.to ? ': '+[r.from, r.to].filter(Boolean).join(' → ') : ` (${lineWord()})`}`)); }); if (o.length === 1) o.push(L('No difference found.', 'مفيش فرق.')); return o.join('\n'); }
function savePNG() { const b = st?.base, p = cur(); if (!b) return; const c = document.createElement('canvas'); c.width = b.diff.width; c.height = b.diff.height; const g = c.getContext('2d'); g.drawImage(b[ui.mode], 0, 0); const at = p.found.map(r => r.at); if (ui.marks) marks(g, p, v => v*b.s, v => v*b.s, { z: b.s, u: Math.max(1, c.width/1500) }, -1); p.found.forEach((r, i) => { r.at = at[i]; });
  c.toBlob(B => { const a = document.createElement('a'), u = URL.createObjectURL(B); a.href = u; a.download = `compare ${nameOf('a').replace(/\.\w+$/, '')} - ${nameOf('b').replace(/\.\w+$/, '')} p${st?.page || 1}.png`.replace(/[\\/:*?"<>|]/g, '_'); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }, 'image/png'); }

/* ---------- the result becomes a design change ---------- */
const iso = s => isAr() ? '\u2068'+s+'\u2069' : s; /* keeps English text in order inside an Arabic line */
const ecnBtn = () => window.__ecnNew ? `<button type="button" class="pri" data-a="ecn">${window.__vk?.w ? L('Record in the change log', 'سجّلها في سجل التعديلات') : L('Record as a design change', 'سجّلها تعديل تصميم')}</button>` : '';
async function titleOf(k) { const nm = fromName(nameOf(k)), f = F[k], o = { no: sample ? L('Sample drawing', 'رسمة تجربة') : nm.no, rev: nm.rev }; if (f.kind !== 'pdf' || !f.doc) return o;
  try { const pg = await f.doc.getPage(1), v = pg.getViewport({ scale: 1 }), t = Object.fromEntries(readTitle(phrases(await pg.getTextContent(), v, pdfLib.Util.transform), v, nameOf(k)).fields.map(x => [x.k, x.v])); return { no: t.no || o.no, rev: t.rev || o.rev }; } catch (e) { console.warn('compare title', e); return o; } }
/* changes of text one by one; changes that are only drawn lines as a number */
function ecnLines() {
  const to = isAr() ? ' ← ' : ' → '; if (dc) return docText().split('\n').slice(2).filter(Boolean).map(s => s.replaceAll(' → ', to)); const K = KIND(), o = [], many = st.list.length > 1;
  st.list.forEach((p, i) => { const pre = many ? `${L('Page', 'صفحة')} ${i+1}: ` : ''; if (!p.a || !p.b) { o.push(pre+(!p.a ? L('new page', 'صفحة جديدة') : L('page removed', 'صفحة اتشالت'))); return; } const t = (p.found || []).filter(r => r.from || r.to), n = (p.found?.length || 0)-t.length; for (const r of t) o.push(`${pre}${K[r.kind]}: ${[r.from, r.to].filter(Boolean).map(x => iso(cut(x))).join(to)}`); if (n) o.push(`${pre}${F.a.kind === 'img' ? L(`${n} places changed in the picture`, `${n} أماكن اتغيرت في الصورة`) : L(`${n} changes in the drawn lines`, `${n} تغيير في خطوط الرسم`)}`); });
  if (st.list.length > MAXSCAN) o.push(L(`Pages after ${MAXSCAN} were compared only if opened.`, `الصفحات بعد ${MAXSCAN} اتقارنت بس لو اتفتحت.`)); return o;
}
async function toEcn() {
  const none = dc ? (dc.sheets || [dc.res]).every(s => !s.one && !s.found.length) : null; if (!dc && (st.busy || st.list.slice(0, MAXSCAN).some(p => !p.found && !p.fail))) { say(L('Still comparing the pages. Try again in a moment.', 'لسه بنقارن الصفحات. جرّب كمان لحظة.')); return; }
  if (none || !dc && st.list.every(p => p.a && p.b && !p.found?.length)) { say(L('There is no difference to record.', 'مفيش فرق يتسجّل.')); return; }
  const lines = ecnLines(), [a, b] = await Promise.all([titleOf('a'), titleOf('b')]); window.__ecnNew({ from: nameOf('a'), to: nameOf('b'), item: b.no || a.no, r0: a.rev, r1: b.rev, lines });
}

/* ---------- events ---------- */
function wire() {
  const zone = e => e.target.closest?.('.drop')?.dataset.k || (F.a.bytes && !F.a.err && !st && !dc ? 'b' : 'a'), clear = () => root.querySelectorAll('.over').forEach(x => x.classList.remove('over'));
  root.addEventListener('dragover', e => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); clear(); if (!st && !dc) $(`.drop[data-k="${zone(e)}"]`)?.classList.add('over'); });
  root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget)) clear(); });
  root.addEventListener('drop', e => { e.preventDefault(); clear(); take(st || dc ? 'b' : zone(e), e.dataTransfer.files); });
  root.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a, p = cur();
    if (a === 'sample') { sample = true; load('a', sampleRev('A'), 'Rev A.pdf'); load('b', sampleRev('B'), 'Rev B.pdf'); return; }
    if (a === 'ecn') { toEcn(); return; } if (dc && docClick(b)) return; if (a === 'swap') { [F.a, F.b] = [F.b, F.a]; sample = false; begin(); return; } if (a === 'copy') { navigator.clipboard?.writeText(listText()).then(() => say(L('List copied', 'القايمة اتنسخت')), () => say(L('Copying is not allowed here.', 'النسخ مش مسموح هنا.'))); return; } if (!st) return;
    if (b.dataset.p) { openPage(+b.dataset.p); return; } if (b.dataset.r) { goTo(+b.dataset.r); return; }
    if (b.dataset.m) { ui.mode = b.dataset.m; root.querySelectorAll('[data-m]').forEach(x => x.setAttribute('aria-pressed', x === b)); ask(); return; }
    if (b.dataset.n) { const [x, y] = b.dataset.n.split(',').map(Number); if (st.busy || p.k === undefined) return; p.dx += x*.5; p.dy += y*.5; p.set = true; openPage(st.page); return; }
    if (a === 'marks') { ui.marks = !ui.marks; b.setAttribute('aria-pressed', ui.marks); ask(); }
    else if (a === 'adj') { ui.adj = !ui.adj; b.setAttribute('aria-expanded', ui.adj); drawAdj(); } else if (a === 'in') zoom(1.4); else if (a === 'out') zoom(1/1.4); else if (a === 'fit') fit();
    else if (a === 'zone') { if (st.busy || !p.size || p.one) return; openPage(st.page, { zone: [Math.max(0, view.x), Math.max(0, view.y), Math.min(p.size[2], view.x+W()/view.z), Math.min(p.size[3], view.y+H()/view.z)] }); }
    else if (a === 'auto') { delete p.k; delete p.zone; delete p.off; p.set = false; openPage(st.page); } else if (a === 'png') savePNG(); });
  root.addEventListener('change', e => { const t = e.target; if (t.dataset.f) { take(t.dataset.f, t.files); return; } if (!st) return; const p = cur();
    if (t.id === 'cpK') { const v = parseFloat(t.value)/100; if (v >= .1 && v <= 10) { p.k = v; p.dx ||= 0; p.dy ||= 0; p.set = true; openPage(st.page); } }
    else if (t.id === 'cpT') { ui.tol = t.value; st.list.forEach(q => { if (q !== p) delete q.found; }); const me = st; openPage(st.page).then(() => scan(me)); }
    else if (t.id === 'cpB' && t.value) { p.b = +t.value; delete p.k; delete p.zone; p.set = false; st.base = null; openPage(st.page); } });
}

export function show(el) {
  if (root) { ask(); return; }
  root = el; el.classList.add('cp', 'xnotr'); const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); cv = document.createElement('canvas'); cv.tabIndex = 0; wireView(); wire(); draw();
  let lang = isAr(); new MutationObserver(() => { if (isAr() !== lang) { lang = isAr(); draw(); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
}
