/* "PDF to 3D" page: reads a drawing PDF, builds parts from its views (or folds its flat pattern), and shows them.
   Everything runs in the browser. The file is not uploaded or saved anywhere. */
import { readPage, digest, findViews, setAngle, build, solids, foldSolids } from './draw3d-core.mjs';
import { samplePDF } from './draw3d-sample.mjs';

const isAr = () => document.documentElement.lang === 'ar', L = (en, ar) => isAr() ? ar : en;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (v, d = 1) => String(+(+v).toFixed(d)), num = s => `<span class="num">${s}</span>`;
const COL = ['#9fb3c8', '#e0a458', '#7fb685', '#c88ea7', '#8f99e8', '#5fb0b7', '#d98770', '#b3a369', '#a58bc9', '#7d9d5c'];
let root, $ = s => root.querySelector(s), pdfLib, lib, V = null;
let st = { phase: 'empty' }; /* phase: empty | busy | error | ready */

const CSS = `
.d3{padding:20px max(4vw,16px) 40px;display:grid;gap:22px;grid-template-columns:minmax(0,1fr)}.d3[hidden]{display:none!important}
.d3 h2{font-size:18px;margin:0}.d3 p{margin:0}.d3 .mu{color:var(--mut);font-size:14px;line-height:1.6;max-width:80ch}
.d3 .drop{border:2px dashed var(--line);border-radius:14px;padding:clamp(24px,6vw,56px) 20px;display:grid;gap:14px;justify-items:center;text-align:center;background:var(--soft)}
.d3 .drop.over,.d3.over .vw{border-color:var(--acc);background:var(--accs)}
.d3 .drop b{font-size:20px}.d3 .pick{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:8px;background:var(--acc);color:#fff;font-weight:600;cursor:pointer}
:root[data-theme=dark] .d3 .pick{color:#0d0e18}.d3 .pick:focus-within{outline:2px solid var(--acc);outline-offset:2px}.d3 .pick input{position:absolute;opacity:0;width:1px;height:1px}
.d3 .fit{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:20px 32px}.d3 .fit h3{font-size:15px;margin:0 0 4px}
.d3 .head{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;justify-content:space-between}.d3 .head b{overflow-wrap:anywhere}
.d3 .res{display:grid;gap:6px;font-size:15px}.d3 .res .w{color:var(--mid)}.d3 .res .g{color:var(--grn);font-weight:600}
.d3 .stage{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:16px;align-items:stretch}
.d3 .vw{position:relative;border:1px solid var(--line);border-radius:14px;background:var(--soft);height:clamp(380px,68vh,720px);overflow:hidden;touch-action:none}
.d3 .vw canvas{display:block;width:100%;height:100%;outline-offset:-3px;cursor:grab}.d3 .vw canvas:active{cursor:grabbing}
.d3 .vt3{position:absolute;inset-inline:10px;top:10px;display:flex;flex-wrap:wrap;gap:6px;pointer-events:none}.d3 .vt3 button{pointer-events:auto;min-height:38px;padding:0 12px;font-size:14px}.d3 button[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.d3 .vs{position:absolute;inset-inline:10px;bottom:10px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:14px}.d3 .vs b{margin-inline-end:auto}.d3 .vs button{min-height:36px;padding:0 12px;font-size:14px}
.d3 .pl{border:1px solid var(--line);border-radius:14px;display:flex;flex-direction:column;height:clamp(380px,68vh,720px);overflow:hidden}
.d3 .pl .ph{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid var(--line)}.d3 .pl .ph button{min-height:36px;padding:0 10px;font-size:13px}
.d3 .pl ul{list-style:none;margin:0;padding:0;overflow-y:auto;flex:1}.d3 .pl li{display:flex;align-items:center;gap:8px;padding:4px 10px 4px 14px;border-bottom:1px solid var(--line)}[dir=rtl] .d3 .pl li{padding:4px 14px 4px 10px}
.d3 .pl li.sel{background:var(--accs)}.d3 .pl li.off .nm{color:var(--mut);text-decoration:line-through}.d3 .pl input[type=checkbox]{width:20px;height:20px;min-height:0;flex:none;margin:0}
.d3 .pl .sw{width:14px;height:14px;border-radius:4px;flex:none;border:1px solid #0003}.d3 .pl .nm{flex:1;border:0;background:none;text-align:start;padding:0 4px;min-height:40px;font-weight:500;font-size:14px;line-height:1.35}.d3 .pl .nm small{display:block;color:var(--mut);font-weight:400}.d3 .pl .only{min-height:34px;padding:0 8px;font-size:13px}
.d3 .ed{border-top:1px solid var(--line);padding:12px 14px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;background:var(--soft);max-height:60%;overflow-y:auto}.d3 .ed .w2{grid-column:1/-1}.d3 label.f{display:grid;gap:4px;font-size:13px;color:var(--mut)}.d3 label.f input,.d3 label.f select{width:100%;padding:7px 9px;min-height:40px}
.d3 .set{display:flex;flex-wrap:wrap;gap:12px 14px;align-items:end}.d3 .set label.f{width:190px}
.d3 .pg{position:relative;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:#fff;direction:ltr;max-width:1240px}.d3 .pg canvas{display:block;width:100%;height:auto}
.d3 .pg.draw{cursor:crosshair;touch-action:none}.d3 .pg.draw .vb{pointer-events:none}
.d3 .vb{position:absolute;border:2px solid #1d2bd8;border-radius:4px;background:#1d2bd80d}.d3 .vb.none{border:1.5px dashed #6b7280;background:none}
.d3 .vb select{position:absolute;top:-2px;left:-2px;min-height:30px;padding:2px 6px;font-size:13px;font-weight:600;background:#1d2bd8;color:#fff;border:0;border-radius:4px 0 4px 0;max-width:150px}.d3 .vb.up select{top:auto;bottom:100%;border-radius:4px 4px 0 0}.d3 .vb.none select{background:#6b7280}.d3 .vb option{background:#fff;color:#14110f}
.d3 .vb.new{border-style:dashed;pointer-events:none}
@media(max-width:600px){.d3 .vb select{min-height:24px;font-size:11px;max-width:92px;padding:0 3px}}
@media(max-width:900px){.d3 .stage{grid-template-columns:minmax(0,1fr)}.d3 .pl{height:auto;max-height:460px}.d3 .vw{height:62vh}.d3 .set label.f{width:calc(50% - 7px)}}`;

const ROLES = () => [['front', L('Front view', 'مسقط أمامي')], ['top', L('Top view', 'مسقط علوي')], ['left', L('Left side view', 'جانبي من الشمال')], ['right', L('Right side view', 'جانبي من اليمين')], ['bottom', L('Bottom view', 'مسقط من تحت')], ['flat', L('Flat pattern', 'فردة صاج')], ['none', L('Not used', 'مش مستخدم')]];
const rName = r => ROLES().find(x => x[0] === r)?.[1] || r;

async function pdfjs() { if (!pdfLib) { const m = await import(new URL('pdf.min.mjs', document.baseURI).href); m.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', document.baseURI).href; pdfLib = m; } return pdfLib; }
const lib3 = async () => lib ||= await import('./lib3d.min.mjs');

/* ---------- open a file ---------- */
async function open(data, name, sample) {
  const run = {}; st.run = run; const live = () => st.run === run;
  try { st.doc?.destroy(); } catch (e) {}
  st = { phase: 'busy', name, sample, run }; draw();
  try {
    const P = await pdfjs(), doc = await P.getDocument({ data, isEvalSupported: false }).promise; if (!live()) { doc.destroy(); return; }
    st.doc = doc; st.pages = doc.numPages;
    /* start on the first page that has a drawing */
    let pick = null; for (let n = 1; n <= Math.min(doc.numPages, 5) && !pick; n++) { const r = await scan(n); if (!live()) return; if (r.ok) pick = r; else st.first ||= r; }
    pick ? await usePage(pick) : fail(st.first.why);
  } catch (e) { console.warn('pdf to 3d', e); if (live()) fail(e?.name === 'PasswordException' ? 'locked' : 'bad'); }
}
async function scan(n) {
  const pg = await readPage(pdfLib, st.doc, n); if (pg.segs.length+pg.circles.length*4 < 12) return { n, why: pg.imgArea > .15 ? 'scan' : 'nolines' };
  const dg = digest(pg), v = findViews(dg); return { n, ok: v.views.length > 0, dg, v, why: pg.imgArea > .4 ? 'scan' : 'noviews' };
}
function fail(why) { st.phase = 'error'; st.why = why; draw(); }
async function usePage(r) { st.page = r.n; st.dg = r.dg; st.views = r.v.views; st.angle = r.v.angle; st.opt = { mode: 'auto' }; st.phase = 'ready'; st.hid = new Set(); st.sel = null; draw(); await rebuild(true); }
async function goPage(n) { try { const r = await scan(n); if (r.ok) await usePage(r); else { st.page = n; fail(r.why); } } catch (e) { fail('bad'); } }

/* ---------- build ---------- */
async function rebuild(fresh) {
  /* fresh: views or scale changed, so the parts are worked out again; otherwise only the solids are */
  const run = st.run; let first = false;
  try { const X = await lib3(), M = await X.manifold(); if (st.run !== run || st.phase !== 'ready') return;
    if (fresh || !st.model) { first = !st.model; st.model = build(st.dg, st.views, { ...st.opt }); st.hid = new Set(); st.sel = null; }
    const m = st.model; st.meshes = m.mode === 'flat' ? foldSolids(M, m) : m.dims ? solids(M, m) : [];
    if (m.mode === 'flat') m.parts.forEach(p => p.on = true);
    if (!V) V = viewer(X); if (V) V.load(st.meshes, first || fresh);
  } catch (e) { console.error('pdf to 3d', e); st.meshes = []; st.buildErr = true; }
  drawResult();
}

/* ---------- viewer ---------- */
function viewer(X) {
  let R; try { R = new X.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { st.noGL = true; return null; }
  R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); const scene = new X.Scene(), cam = new X.PerspectiveCamera(32, 1, 1, 1e5); cam.up.set(0, 0, 1);
  scene.add(new X.HemisphereLight(0xffffff, 0x8890a0, 1.9)); const sun = new X.DirectionalLight(0xffffff, 1.9); scene.add(sun, sun.target);
  const cv = R.domElement; cv.tabIndex = 0; const C = new X.OrbitControls(cam, cv); C.zoomToCursor = true;
  let G = new X.Group(), items = new Map(), box = new X.Box3(), ghost = false, due = 0; scene.add(G);
  const paint = () => { due = 0; if (!cv.isConnected || !cv.clientWidth) return; sun.position.copy(cam.position).add(new X.Vector3(0, 0, box.getSize(new X.Vector3()).length()*.4)); sun.target.position.copy(C.target); sun.target.updateMatrixWorld(); R.render(scene, cam); };
  const ask = () => { due ||= requestAnimationFrame(paint); };
  C.addEventListener('change', ask);
  const size = () => { const p = cv.parentElement; if (!p || !p.clientWidth) return; R.setSize(p.clientWidth, p.clientHeight, false); cam.aspect = p.clientWidth/p.clientHeight; cam.updateProjectionMatrix(); ask(); };
  const ro = new ResizeObserver(size);
  const look = (x, y, z) => { const b = new X.Box3(); items.forEach(o => { if (o.mesh.visible) b.expandByObject(o.mesh); }); if (b.isEmpty()) b.copy(box); const c = b.getCenter(new X.Vector3()), r = Math.max(b.getSize(new X.Vector3()).length()/2, 1), t = Math.tan(cam.fov*Math.PI/360)*Math.min(1, cam.aspect); C.target.copy(c); cam.position.set(x, y, z).normalize().multiplyScalar(r/t*1.18).add(c); cam.near = r/200; cam.far = r*60; cam.updateProjectionMatrix(); C.update(); ask(); };
  const dress = () => { items.forEach((o, id) => { const s = st.sel === id; o.mesh.visible = !st.hid?.has(id); o.mesh.material.emissive.set(s ? '#1d2bd8' : '#000'); o.mesh.material.emissiveIntensity = s ? .45 : 0; o.mesh.material.transparent = ghost; o.mesh.material.opacity = ghost ? (s ? .75 : .32) : 1; o.mesh.material.depthWrite = !ghost; o.mesh.material.needsUpdate = true; o.line.material.color.set(document.documentElement.dataset.theme === 'dark' ? '#e6e8f5' : '#1b1f2a'); }); ask(); };
  /* a press without a drag picks the part under the pointer */
  let down = null; cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  cv.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX-down[0], e.clientY-down[1]) > 5 || e.button) return; const r = cv.getBoundingClientRect(), ray = new X.Raycaster(); ray.setFromCamera(new X.Vector2((e.clientX-r.left)/r.width*2-1, 1-(e.clientY-r.top)/r.height*2), cam);
    const h = ray.intersectObjects([...items.values()].filter(o => o.mesh.visible).map(o => o.mesh), false)[0]; select(h ? h.object.userData.id : null, true); });
  cv.addEventListener('keydown', e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (k) { e.preventDefault(); const o = cam.position.clone().sub(C.target), h = Math.atan2(o.y, o.x)-k[0]*.15, r = o.length(), p = Math.min(3.1, Math.max(.05, Math.acos(o.z/r)+k[1]*.12)); cam.position.set(r*Math.sin(p)*Math.cos(h), r*Math.sin(p)*Math.sin(h), r*Math.cos(p)).add(C.target); C.update(); ask(); } else if (e.key === '+' || e.key === '=' || e.key === '-') { cam.position.sub(C.target).multiplyScalar(e.key === '-' ? 1.15 : .87).add(C.target); C.update(); ask(); } });
  return { cv, look, dress, get ghost() { return ghost; }, toggleGhost() { ghost = !ghost; dress(); },
    mount(el) { if (cv.parentElement !== el) { el.prepend(cv); ro.disconnect(); ro.observe(el); } cv.setAttribute('aria-label', L('3D model. Drag to rotate, scroll to zoom, right-drag to move.', 'المجسم. اسحب للف، والعجلة للتكبير، والزرار اليمين للتحريك.')); size(); },
    load(ms, fit) { G.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); scene.remove(G); G = new X.Group(); items = new Map(); box = new X.Box3();
      ms.forEach(m => { let g = new X.BufferGeometry(); g.setAttribute('position', new X.BufferAttribute(m.pos, 3)); g.setIndex(new X.BufferAttribute(m.idx, 1)); const f = X.toCreasedNormals(g, .6); g.dispose();
        const mesh = new X.Mesh(f, new X.MeshStandardMaterial({ color: colorOf(m.id), roughness: .55, metalness: .15, side: X.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })), line = new X.LineSegments(new X.EdgesGeometry(f, 32), new X.LineBasicMaterial({ transparent: true, opacity: .75 }));
        mesh.userData.id = m.id; mesh.add(line); G.add(mesh); items.set(m.id, { mesh, line }); box.expandByObject(mesh); });
      scene.add(G); dress(); if (fit) look(-.62, -1, .55); } };
}
const colorOf = id => { const m = st.model; if (m.mode === 'flat') return id === 0 ? COL[0] : COL[1+(id-1)%(COL.length-1)]; return COL[id%COL.length]; };
const iconView = { iso: [-.62, -1, .55], front: [0, -1, 1e-4], top: [0, -1e-4, 1], left: [-1, 0, 1e-4], right: [1, 0, 1e-4], back: [0, 1, 1e-4] };

/* ---------- parts ---------- */
function pName(p) {
  if (p.kind === 'plate') return L('Main plate', 'اللوح الأساسي'); if (p.kind === 'flange') return L('Bend ', 'ثنية ')+p.id;
  if (p.kind === 'body') return L('Body', 'الجسم الأساسي'); const same = st.model.parts.filter(q => (q.kind === 'hole') === (p.kind === 'hole') && q.kind !== 'body'); return (p.kind === 'hole' ? L('Hole ', 'فتحة ') : L('Part ', 'جزء '))+(same.indexOf(p)+1);
}
function pNote(p) {
  const me = st.meshes?.find(m => m.id === p.id), sz = me ? num([0, 2, 1].map(i => nf(me.box.max[i]-me.box.min[i], 0)).join(' × ')) : '';
  if (p.kind === 'flange') return `${num(nf(p.bend.deg)+'°')} ${p.bend.up ? L('up', 'لفوق') : L('down', 'لتحت')}`;
  if (p.kind === 'hole') { const b = p.poly.reduce((a, q) => [Math.min(a[0], q[0]), Math.min(a[1], q[1]), Math.max(a[2], q[0]), Math.max(a[3], q[1])], [1/0, 1/0, -1/0, -1/0]); return num(p.circ ? 'Ø'+nf(b[2]-b[0]) : nf(b[2]-b[0])+' × '+nf(b[3]-b[1])); }
  return sz+(p.sure || p.edited ? '' : ' · '+L('depth is a guess', 'العمق تقديري'));
}
const shown = () => st.model.parts.filter(p => p.kind === 'hole' || p.kind === 'off' || st.meshes.some(m => m.id === p.id));
function select(id, scroll) { st.sel = id; V?.dress(); drawParts(); drawSel(); if (scroll && id !== null) $(`li[data-p="${id}"]`)?.scrollIntoView({ block: 'nearest' }); }
function setHidden(f) { f(st.hid); V?.dress(); drawParts(); drawSel(); }

/* ---------- drawing the page ---------- */
const file = (id, label) => `<label class="pick">${label}<input type="file" id="${id}" accept="application/pdf,.pdf"></label>`;
function draw() {
  if (!root) return; const p = st.phase;
  if (p === 'ready') { root.innerHTML = `
    <div class="head"><b dir="auto">${esc(st.sample ? L('Sample drawing', 'رسمة تجربة') : st.name)}</b><div class="bar">${st.pages > 1 ? `<label class="bar" style="font-size:14px">${L('Page', 'الصفحة')} <select id="d3Page">${Array.from({ length: st.pages }, (_, i) => `<option${i+1 === st.page ? ' selected' : ''}>${i+1}</option>`).join('')}</select></label>` : ''}${file('d3File', L('Open another PDF', 'افتح PDF تاني'))}</div></div>
    <div class="res" id="d3Res" role="status"></div>
    <div class="stage"><div class="vw" id="d3View"><div class="vt3" id="d3Tools"></div><div class="vs" id="d3Sel" hidden></div></div>
      <div class="pl"><div class="ph"><h2>${L('Parts', 'الأجزاء')}</h2><div class="bar" style="gap:6px"><button type="button" data-a="all">${L('Show all', 'اظهر الكل')}</button><button type="button" data-a="nothing">${L('Hide all', 'اخفي الكل')}</button></div></div><ul id="d3Parts"></ul><div class="ed" id="d3Ed" hidden></div></div></div>
    <section style="display:grid;gap:12px"><h2>${L('Check the views', 'راجع المساقط')}</h2><p class="mu">${L('These are the views found on the page. If one is wrong, change its name from the list on it. If a view was missed, draw a box around it.', 'دي المساقط اللي اتعرفنا عليها في الصفحة. لو واحد غلط غيّر اسمه من القايمة اللي عليه، ولو فيه مسقط ناقص ارسم مربع حواليه.')}</p><div class="set" id="d3Set"></div><div class="pg" id="d3Pg"></div></section>`;
    V?.mount($('#d3View')); drawTools(); drawPage(); drawResult(); return; }
  root.innerHTML = p === 'busy' ? `<div class="drop" role="status"><b>${L('Reading the drawing…', 'بنقرا الرسمة…')}</b><span class="mu" dir="auto">${esc(st.sample ? '' : st.name)}</span></div>` : `
    ${p === 'error' ? `<div class="res" role="alert"><b class="w">${WHY()[st.why]}</b></div>` : ''}
    <div class="drop"><b>${L('Drop the drawing PDF here', 'ارمي ملف PDF بتاع الرسمة هنا')}</b>${file('d3File', L('Choose a PDF', 'اختار ملف PDF'))}<button type="button" data-a="sample">${L('Try it on a sample drawing', 'جرّب على رسمة جاهزة')}</button><span class="mu">${L('The file stays on this device. It is not uploaded or saved.', 'الملف بيفضل على جهازك، مش بيترفع ولا بيتحفظ.')}</span></div>
    ${p === 'error' && st.pages > 1 ? `<label class="bar">${L('Try another page', 'جرّب صفحة تانية')} <select id="d3Page">${Array.from({ length: st.pages }, (_, i) => `<option${i+1 === st.page ? ' selected' : ''}>${i+1}</option>`).join('')}</select></label>` : ''}
    <div class="fit"><div><h3>${L('Works best', 'أحسن نتيجة')}</h3><p class="mu">${L('Sheet metal with a flat pattern and bend notes such as “UP 90° R 0.6”. It is folded as written.', 'شغل الصاج اللي في رسمته الفردة ومكتوب عليها الثنيات زي «UP 90° R 0.6». بيتثني زي المكتوب.')}</p></div><div><h3>${L('Needs a quick check', 'محتاج مراجعة منك')}</h3><p class="mu">${L('Two or three views without a flat pattern: enclosures, doors, machined parts. Depths that no view shows are guessed, and you can correct them.', 'مسقطين أو تلاتة من غير فردة: لوحات وأبواب وقطع مشغولة. العمق اللي مش باين في أي مسقط بيتقدّر، وتقدر تصححه.')}</p></div><div><h3>${L('Does not work', 'مش هينفع')}</h3><p class="mu">${L('Scans and photos of drawings, and pages with only a 3D-looking (isometric) picture.', 'الرسومات المتصورة أو المعمولة سكان، والصفحات اللي فيها منظور (Isometric) بس.')}</p></div></div>`;
}
const WHY = () => ({ scan: L('This page is a scan or a picture, so it has no lines to read. Export the PDF from the CAD program itself.', 'الصفحة دي صورة أو سكان، فمفيهاش خطوط تتقري. طلّع الـ PDF من برنامج الرسم نفسه.'), nolines: L('No drawing lines were found on this page.', 'مفيش خطوط رسم في الصفحة دي.'), noviews: L('No closed shapes were found on this page, so no part can be built from it.', 'مفيش أشكال مقفولة في الصفحة دي، فمش هينفع يتبني منها مجسم.'), locked: L('This PDF is protected with a password. Save a copy without one and try again.', 'الملف ده عليه باسورد. احفظ نسخة من غير باسورد وجرّب تاني.'), bad: L('This file could not be opened. Check that it is a PDF.', 'الملف ده مش بيفتح. اتأكد إنه PDF.') });

function drawTools() { const T = $('#d3Tools'); if (!T) return; T.innerHTML = [['iso', L('3D', 'مجسم')], ['front', L('Front', 'أمامي')], ['back', L('Back', 'خلفي')], ['left', L('Left', 'شمال')], ['right', L('Right', 'يمين')], ['top', L('Top', 'علوي')]].map(([k, n]) => `<button type="button" data-look="${k}">${n}</button>`).join('')+`<button type="button" data-a="ghost" aria-pressed="${!!V?.ghost}">${L('See-through', 'شفاف')}</button>`; }

function drawResult() {
  if (st.phase !== 'ready') return; if (V) { V.mount($('#d3View')); } drawTools(); drawParts(); drawSel(); drawSet();
  const m = st.model, R = $('#d3Res'), o = []; if (!R) return; if (!m) { R.innerHTML = `<span>${L('Building the model…', 'بنبني المجسم…')}</span>`; return; }
  if (st.noGL) o.push(`<span class="w">${L('This browser cannot show 3D (WebGL is off).', 'المتصفح ده مش بيعرض 3D (الـ WebGL مقفول).')}</span>`);
  const D = m.dims, dim = D ? num([D.X, D.Z, D.Y].map(v => nf(v, 1)).join(' × ')) : '';
  if (!D || !st.meshes.length) o.push(`<span class="w">${m.notes.some(n => n.k === 'nofront') ? L('Choose which view is the front view, below.', 'حدد تحت أنهي مسقط هو الأمامي.') : L('No model could be built from these views. Check them below, or draw a box around each view.', 'ماقدرناش نبني مجسم من المساقط دي. راجعها تحت، أو ارسم مربع حوالين كل مسقط.')}</span>`);
  else {
    o.push(`<span>${L('Size (width × height × depth):', 'المقاس (عرض × ارتفاع × عمق):')} <b>${dim}</b> ${L('mm', 'مم')}</span>`);
    if (m.mode === 'flat') { const T = m.target, off = T ? ['X', 'Z'].filter(a => T[a]).map(a => Math.abs(T[a]-D[a])) : [], bad = off.length && Math.max(...off) > Math.max(1.5, D.Z*.004);
      o.push(`<span>${L('Folded from the flat pattern:', 'اتثنى من الفردة:')} ${num(m.parts.length-1)} ${L('bends', 'ثنيات')}، ${num(m.flat.holes.length)} ${L('cutouts', 'فتحة')}، ${L('thickness', 'سمك')} ${num(nf(m.flat.t))} ${L('mm', 'مم')}</span>`.replaceAll('،', isAr() ? '،' : ','));
      if (off.length) o.push(bad ? `<span class="w">${L('The folded size differs from the front view by up to', 'المقاس بعد الثني مختلف عن المسقط الأمامي بحد أقصى')} ${num(nf(Math.max(...off)))} ${L('mm. Check the bends and the thickness.', 'مم. راجع الثنيات والسمك.')}</span>` : `<span class="g">${L('Matches the front view of the drawing.', 'مطابق للمسقط الأمامي في الرسمة.')}</span>`);
      if (m.unbent?.length) o.push(`<span class="w">${L('Bends that could not be folded:', 'ثنيات ماتعملتش:')} ${num(m.unbent.length)}</span>`); if (m.loose) o.push(`<span class="w">${L('Pieces of the flat pattern that are not connected were left out:', 'حتت من الفردة مش متوصلة واتسابت:')} ${num(m.loose)}</span>`); }
    else { const g = m.parts.filter(p => !p.sure && !p.edited && p.kind === 'solid').length; if (g) o.push(`<span class="w">${L('Parts with a guessed depth:', 'أجزاء عمقها تقديري:')} ${num(g)}. ${L('Select a part to correct it.', 'اختار الجزء من القايمة عشان تصححه.')}</span>`);
      if (m.est.depth) o.push(`<span class="w">${L('Only one view was used, so the depth is a guess. Write the real one below.', 'مستخدمين مسقط واحد بس، فالعمق تقديري. اكتب العمق الحقيقي تحت.')}</span>`);
      if (m.parts[0]?.kind === 'body' && !m.est.depth && m.parts[0].on) o.push(`<span class="mu">${L('Built from the outlines of the views, so hollows and sheet bends that show only as hidden lines come out solid.', 'المجسم متبني من حدود المساقط، فالتجاويف وثنيات الصاج اللي باينة بخطوط مخفية بس بتطلع مصمتة.')}</span>`); }
    if (!m.scaled) o.push(`<span class="w">${L('The scale was not found. Write the real width below.', 'مقياس الرسم مش معروف. اكتب العرض الحقيقي تحت.')}</span>`);
  }
  for (const n of m.notes) { if (n.k === 'nothick') o.push(`<span class="w">${L('The thickness is not written on the drawing. 2 mm was used; change it below.', 'السمك مش مكتوب في الرسمة، فاستخدمنا 2 مم. غيّره من تحت.')}</span>`); if (n.k === 'bendmiss') o.push(`<span class="w">${L('Bend notes without a bend line:', 'ثنيات مكتوبة ومالهاش خط:')} ${num(n.n)}</span>`); if (n.k === 'mismatch') o.push(`<span class="w">${L('The side and top views do not agree on the depth. Check their names.', 'المسقط الجانبي والعلوي مختلفين في العمق. راجع أساميهم.')}</span>`); if (n.k === 'resized') o.push(`<span class="w">${esc(rName(n.role))}: ${L('it was drawn at another size, so it was stretched to fit.', 'مرسوم بمقاس مختلف، فاتظبط على الأمامي.')}</span>`); if (n.k === 'empty') o.push(`<span class="w">${esc(rName(n.role))}: ${L('no closed shape was found in it.', 'مفيش جواه شكل مقفول.')}</span>`); }
  R.innerHTML = o.join('');
}

function drawParts() {
  const U = $('#d3Parts'); if (!U) return; const y = U.scrollTop; U.innerHTML = st.model && st.meshes ? shown().map(p => { const h = p.kind === 'hole' || p.kind === 'off', on = p.kind === 'off' ? false : h ? p.on : !st.hid.has(p.id);
    return `<li data-p="${p.id}" class="${st.sel === p.id ? 'sel ' : ''}${on ? '' : 'off'}"><input type="checkbox" ${on ? 'checked' : ''} ${p.kind === 'off' ? 'disabled' : ''} aria-label="${esc((h ? L('Cut ', 'افتح ') : L('Show ', 'اظهر '))+pName(p))}"><span class="sw" style="background:${h ? 'transparent' : colorOf(p.id)}"></span><button type="button" class="nm">${esc(pName(p))}<small>${p.kind === 'off' ? L('left out', 'متشال') : pNote(p)}</small></button>${h ? '' : `<button type="button" class="only" title="${L('Show this part alone', 'اظهر الجزء ده لوحده')}">${L('Only', 'لوحده')}</button>`}</li>`; }).join('') : ''; U.scrollTop = y;
  const E = $('#d3Ed'), p = st.model?.parts.find(p => p.id === st.sel); E.hidden = !p || p.kind === 'plate'; if (E.hidden) { E.innerHTML = ''; return; }
  const f = (k, n, v, x = '') => `<label class="f">${n}<input type="number" data-e="${k}" value="${v}" step="any" ${x}></label>`;
  E.innerHTML = p.kind === 'flange' ? f('deg', L('Angle °', 'الزاوية °'), nf(p.bend.deg), 'min="0" max="179"')+`<label class="f">${L('Direction', 'الاتجاه')}<select data-e="up"><option value="1"${p.bend.up ? ' selected' : ''}>${L('Up', 'لفوق')}</option><option value="0"${p.bend.up ? '' : ' selected'}>${L('Down', 'لتحت')}</option></select></label>`+f('r', L('Inside radius (mm)', 'نصف القطر الداخلي (مم)'), nf(p.bend.r, 2), 'min="0"')
    : (p.kind === 'body' ? '' : `<label class="f w2">${L('This shape is', 'الشكل ده')}<select data-e="kind">${[['solid', L('A solid part', 'جزء مصمت')], ['hole', L('A hole or cutout', 'فتحة أو قطع')], ['off', L('Not part of the model', 'مش من المجسم')]].map(([k, n]) => `<option value="${k}"${p.kind === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`+(p.kind === 'off' ? '' : f('from', L('Starts at (mm)', 'يبدأ من (مم)'), nf(p.from, 2))+f('to', L('Ends at (mm)', 'ينتهي عند (مم)'), nf(p.to, 2))))
      +(p.kind === 'hole' || p.kind === 'off' ? '' : f('wall', L('Hollow, wall (mm)', 'مفرّغ بسمك (مم)'), p.wall || '', 'min="0" placeholder="'+L('solid', 'مصمت')+'"'));
}
function drawSel() { const B = $('#d3Sel'); if (!B) return; const p = st.model?.parts.find(p => p.id === st.sel), vis = p && st.meshes?.some(m => m.id === p.id); B.hidden = !vis; if (vis) B.innerHTML = `<b>${esc(pName(p))}</b><button type="button" data-a="hide">${st.hid.has(p.id) ? L('Show', 'اظهره') : L('Hide', 'اخفيه')}</button><button type="button" data-a="only">${L('Show only this', 'اظهره لوحده')}</button>${st.hid.size ? `<button type="button" data-a="all">${L('Show all', 'اظهر الكل')}</button>` : ''}`; }

function drawSet() {
  const S = $('#d3Set'), m = st.model; if (!S || !m) return; const flat = m.mode === 'flat', w = flat ? m.flat.size[0] : m.dims?.X, sel = (id, n, opts, v) => `<label class="f">${n}<select id="${id}">${opts.map(([k, t]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
  S.innerHTML = (w ? `<label class="f">${flat ? L('Real width of the flat pattern (mm)', 'عرض الفردة الحقيقي (مم)') : L('Real width (mm)', 'العرض الحقيقي (مم)')}<input type="number" id="d3W" step="any" min="0.1" value="${nf(w, 2)}"></label>` : '')
    +(flat ? `<label class="f">${L('Thickness (mm)', 'السمك (مم)')}<input type="number" id="d3T" step="any" min="0.1" value="${nf(m.flat.t, 2)}"></label>` : (m.views === 1 && m.dims ? `<label class="f">${L('Depth (mm)', 'العمق (مم)')}<input type="number" id="d3D" step="any" min="0.1" value="${nf(m.dims.Y, 2)}"></label>` : '')
      +sel('d3M', L('The drawing shows', 'الرسمة دي'), [['auto', L('Decide by itself', 'يحدد لوحده')], ['part', L('One part with holes', 'قطعة واحدة بفتحاتها')], ['asm', L('Several parts together', 'كذا جزء متجمعين')]], st.opt.mode)
      +(st.views.some(v => v.R || v.L || v.U || v.D) ? sel('d3A', L('Projection', 'نظام الإسقاط'), [['first', L('First angle', 'الزاوية الأولى')], ['third', L('Third angle', 'الزاوية التالتة')]], st.angle) : ''))
    +(st.dg.widths.length > 1 ? sel('d3L', L('Lines to use', 'الخطوط المستخدمة'), [['', L('Decide by itself', 'يحدد لوحده')], ['0', L('All lines', 'كل الخطوط')], ...st.dg.widths.slice(0, -1).map((x, i) => [((x+st.dg.widths[i+1])/2).toFixed(3), L('Thicker than ', 'أتخن من ')+nf(x*25.4/72, 2)+L(' mm', ' مم')])], st.opt.minW ?? '') : '')
    +`<button type="button" data-a="box" aria-pressed="${!!st.drawing}">${st.drawing ? L('Drag on the page around the view…', 'اسحب على الصفحة حوالين المسقط…') : L('Draw a box around a view', 'ارسم مربع حوالين مسقط')}</button>`;
  $('#d3Pg')?.classList.toggle('draw', !!st.drawing);
}
async function drawPage() {
  const P = $('#d3Pg'); if (!P) return; const w = st.dg.w, h = st.dg.h;
  if (st.shot?.page !== st.page || st.shot.doc !== st.doc) { const c = document.createElement('canvas'), s = Math.min(2.2, 2000/w); c.width = Math.round(w*s); c.height = Math.round(h*s); st.shot = { page: st.page, doc: st.doc, c }; st.doc.getPage(st.page).then(p => p.render({ canvasContext: c.getContext('2d'), viewport: p.getViewport({ scale: s }) }).promise).catch(e => console.warn('page picture', e)); }
  P.replaceChildren(st.shot.c); st.views.forEach(v => { const d = document.createElement('div'); d.className = 'vb'+(v.role === 'none' ? ' none' : '')+(v.box[1]/h > .06 ? ' up' : ''); const b = v.box, p = 4; Object.assign(d.style, { left: (b[0]-p)/w*100+'%', top: (b[1]-p)/h*100+'%', width: (b[2]-b[0]+2*p)/w*100+'%', height: (b[3]-b[1]+2*p)/h*100+'%' });
    d.innerHTML = `<select data-v="${v.id}" aria-label="${L('What this view is', 'المسقط ده إيه')}">${ROLES().map(([k, n]) => `<option value="${k}"${v.role === k ? ' selected' : ''}>${n}</option>`).join('')}</select>`; P.append(d); });
}

/* ---------- events ---------- */
function wire() {
  const take = async f => { if (!f) return; if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { fail('bad'); return; } open(new Uint8Array(await f.arrayBuffer()), f.name); };
  root.addEventListener('dragover', e => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); root.classList.add('over'); $('.drop')?.classList.add('over'); });
  root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget)) { root.classList.remove('over'); $('.drop')?.classList.remove('over'); } });
  root.addEventListener('drop', e => { e.preventDefault(); root.classList.remove('over'); take(e.dataTransfer.files[0]); });
  root.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const li = b.closest('li[data-p]'), a = b.dataset.a;
    if (b.dataset.look) { V?.look(...iconView[b.dataset.look]); return; }
    if (li) { const id = +li.dataset.p; if (b.classList.contains('only')) only(id); else select(st.sel === id ? null : id); return; }
    if (a === 'sample') open(samplePDF(), 'sample.pdf', true); else if (a === 'all') setHidden(h => h.clear()); else if (a === 'nothing') setHidden(h => st.meshes.forEach(m => h.add(m.id)));
    else if (a === 'hide') setHidden(h => h.has(st.sel) ? h.delete(st.sel) : h.add(st.sel)); else if (a === 'only') only(st.sel);
    else if (a === 'ghost') { V?.toggleGhost(); drawTools(); } else if (a === 'box') { st.drawing = !st.drawing; drawSet(); } });
  const only = id => setHidden(h => { h.clear(); st.meshes.forEach(m => { if (m.id !== id) h.add(m.id); }); });
  root.addEventListener('change', e => { const t = e.target, v = parseFloat(t.value), li = t.closest('li[data-p]');
    if (t.id === 'd3File') { take(t.files[0]); return; } if (t.id === 'd3Page') { goPage(+t.value); return; }
    if (li) { const p = st.model.parts.find(p => p.id === +li.dataset.p); if (p.kind === 'hole') { p.on = t.checked; rebuild(); } else setHidden(h => t.checked ? h.delete(p.id) : h.add(p.id)); return; }
    if (t.dataset.v) { const x = st.views.find(x => x.id === +t.dataset.v); if (t.value !== 'none') st.views.forEach(y => { if (y !== x && y.role === t.value) y.role = 'none'; }); x.role = t.value; drawPage(); rebuild(true); return; }
    if (t.id === 'd3W') { if (v > 0) { st.opt.mmPerPt = st.model.mmPerPt*v/(st.model.mode === 'flat' ? st.model.flat.size[0] : st.model.dims.X); rebuild(true); } return; }
    if (t.id === 'd3T') { if (v > 0) { st.opt.thick = v; rebuild(true); } return; } if (t.id === 'd3D') { if (v > 0) { st.opt.depth = v; rebuild(true); } return; }
    if (t.id === 'd3M') { st.opt.mode = t.value; rebuild(true); return; } if (t.id === 'd3A') { st.angle = t.value; setAngle(st.views, t.value); drawPage(); rebuild(true); return; }
    if (t.id === 'd3L') { if (t.value === '') delete st.opt.minW; else st.opt.minW = +t.value; const f = findViews(st.dg, st.opt.minW ?? st.dg.thin); st.views = f.views; st.angle = f.angle; drawPage(); rebuild(true); return; }
    const k = t.dataset.e, p = k && st.model.parts.find(p => p.id === st.sel); if (!p) return;
    if (p.kind === 'flange') { if (k === 'up') p.bend.up = t.value === '1'; else if (v >= 0) p.bend[k] = k === 'deg' ? Math.min(v, 179) : v; else return drawParts(); }
    else if (k === 'kind') { p.kind = t.value; p.on = true; p.edited = true; } else if (k === 'wall') { p.wall = v > 0 ? v : 0; }
    else { if (Number.isNaN(v)) return drawParts(); p[k] = v; if (p.to < p.from) [p.from, p.to] = [p.to, p.from]; p.edited = true; } rebuild(); });
  /* drawing a box around a view */
  let a = null, g = null; const at = e => { const r = $('#d3Pg').getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX-r.left)/r.width))*st.dg.w, Math.min(1, Math.max(0, (e.clientY-r.top)/r.height))*st.dg.h]; }, bx = (p, q) => [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
  root.addEventListener('pointerdown', e => { if (!st.drawing || !e.target.closest('#d3Pg')) return; e.preventDefault(); a = at(e); g = document.createElement('div'); g.className = 'vb new'; $('#d3Pg').append(g); });
  addEventListener('pointermove', e => { if (!a) return; const b = bx(a, at(e)); Object.assign(g.style, { left: b[0]/st.dg.w*100+'%', top: b[1]/st.dg.h*100+'%', width: (b[2]-b[0])/st.dg.w*100+'%', height: (b[3]-b[1])/st.dg.h*100+'%' }); });
  addEventListener('pointerup', e => { if (!a) return; const b = bx(a, at(e)); a = null; g.remove(); if (b[2]-b[0] < 8 || b[3]-b[1] < 8) return; st.drawing = false;
    const have = new Set(st.views.map(v => v.role)), role = ['front', 'left', 'top'].find(r => !have.has(r)) || 'none'; st.views.push({ id: Math.max(0, ...st.views.map(v => v.id))+1, box: b, role }); drawPage(); rebuild(true); });
}

export function show(el) {
  if (root) { V?.cv.isConnected && V.dress(); return; }
  root = el; el.classList.add('d3', 'xnotr'); const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); wire(); draw();
  let lang = isAr(); new MutationObserver(() => { if (isAr() !== lang) { lang = isAr(); draw(); } else V?.dress(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'data-theme'] });
}
