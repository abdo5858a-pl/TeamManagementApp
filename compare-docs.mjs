/* Compare page: files that are read as content (Excel, Word, PowerPoint, text). Reading and comparing only; no page code. */

export const oops = (why, m) => Object.assign(new Error(m || why), { why });

/* ---------- which kind of file ---------- */
const EXT = { pdf: 'pdf', png: 'img', jpg: 'img', jpeg: 'img', jfif: 'img', webp: 'img', gif: 'img', bmp: 'img', svg: 'img', avif: 'img', dxf: 'dxf', xlsx: 'table', xlsm: 'table', xlsb: 'table', xls: 'table', xltx: 'table', ods: 'table', csv: 'table', tsv: 'table', docx: 'text', docm: 'text', dotx: 'text', pptx: 'text', pptm: 'text' };
/* read elsewhere: what to save them as so that they can be compared here */
const NATIVE = { cad2: ['dwg', 'slddrw', 'idw', 'drw', 'catdrawing', 'dgn', 'dft'], cad3: ['sldprt', 'sldasm', 'ipt', 'iam', 'catpart', 'catproduct', 'prt', 'asm', 'par', 'psm', 'x_t', 'x_b', 'sat', '3dm', 'f3d', 'fcstd', 'skp', 'stl', '3mf', 'jt', 'edrw', 'eprt', 'easm'], step: ['stp', 'step', 'igs', 'iges'], doc: ['doc', 'ppt', 'rtf', 'odt', 'odp', 'pages', 'msg'], pic: ['tif', 'tiff', 'heic', 'heif', 'psd', 'ai', 'eps', 'cdr'] };
export const extOf = n => /\.([a-z0-9_]+)$/i.exec(n)?.[1].toLowerCase() || '';
export function kindOf(name, d) {
  if (d[0] === 0x25 && d[1] === 0x50 && d[2] === 0x44 && d[3] === 0x46) return 'pdf'; const x = extOf(name); if (EXT[x]) return EXT[x];
  for (const k in NATIVE) if (NATIVE[k].includes(x)) return 'other'; return isText(d) ? 'text' : 'other';
}
export const nativeOf = name => { const x = extOf(name); for (const k in NATIVE) if (NATIVE[k].includes(x)) return k; return ''; };
function isText(d) { if (d[0] === 0xFF && d[1] === 0xFE || d[0] === 0xFE && d[1] === 0xFF) return true; const n = Math.min(d.length, 8000); let odd = 0; for (let i = 0; i < n; i++) { if (d[i] === 0) return false; if (d[i] < 9 || d[i] > 13 && d[i] < 32) odd++; } return odd <= n*.01; }
export function toText(d) { if (d[0] === 0xFF && d[1] === 0xFE) return new TextDecoder('utf-16le').decode(d); if (d[0] === 0xFE && d[1] === 0xFF) return new TextDecoder('utf-16be').decode(d); try { return new TextDecoder('utf-8', { fatal: true }).decode(d); } catch (e) { return new TextDecoder('windows-1256').decode(d); } }
export const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
/* STEP files carry a new date in the header every time they are saved; the model itself is in the DATA part */
export function sameStep(a, b) { const f = d => { const s = toText(d), i = s.search(/\bDATA\s*[;(]/); return i < 0 ? null : s.slice(i).replace(/\s+/g, ''); }, x = f(a); return x !== null && x === f(b); }

/* ---------- zip (docx, pptx) ---------- */
async function unzip(d, want) {
  if (d[0] === 0xD0 && d[1] === 0xCF) throw oops('locked'); const v = new DataView(d.buffer, d.byteOffset, d.byteLength); let e = d.length-22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw oops('bad');
  const out = new Map(), td = new TextDecoder(); let p = v.getUint32(e+16, true), total = 0;
  for (let n = v.getUint16(e+10, true); n > 0 && v.getUint32(p, true) === 0x02014b50; n--) { const m = v.getUint16(p+10, true), cs = v.getUint32(p+20, true), us = v.getUint32(p+24, true), nl = v.getUint16(p+28, true), at = v.getUint32(p+42, true), name = td.decode(d.subarray(p+46, p+46+nl)); p += 46+nl+v.getUint16(p+30, true)+v.getUint16(p+32, true); if (!want(name)) continue; if ((total += us) > 3e8) throw oops('big');
    const s = at+30+v.getUint16(at+26, true)+v.getUint16(at+28, true), raw = d.subarray(s, s+cs); out.set(name, m === 0 ? td.decode(raw) : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()); }
  return out;
}
const xml = s => { const x = new DOMParser().parseFromString(s, 'application/xml'); if (x.querySelector('parsererror')) throw oops('bad'); return x; };
function words(p) { let s = ''; const go = n => { for (const c of n.children) { const t = c.localName; if (t === 'Fallback' || t === 'del' || t === 'moveFrom' || t === 'instrText' || t === 'p') continue; if (t === 't') s += c.textContent; else if (t === 'tab') s += '\t'; else if (t === 'br' || t === 'cr') s += ' '; else if (t === 'noBreakHyphen') s += '-'; else go(c); } }; go(p); return s.replace(/\s+/g, ' ').trim(); }
/* text boxes sit inside a paragraph, so paragraphs inside a paragraph are read after it */
function paras(root, out) { const go = n => { for (const c of n.children) { const t = c.localName; if (t === 'Fallback' || t === 'del' || t === 'moveFrom') continue; if (t === 'tr') { const cells = [...c.children].filter(x => x.localName === 'tc').map(x => { const o = []; paras(x, o); return o.join(' '); }); if (cells.some(Boolean)) out.push(cells.join(' | ')); } else if (t === 'p') { const s = words(c); if (s) out.push(s); go(c); } else go(c); } }; go(root); return out; }
export async function readLines(name, d) {
  const x = extOf(name);
  if (/^do[ct]/.test(x)) { const z = await unzip(d, n => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(n)); if (!z.has('word/document.xml')) throw oops('bad'); const seen = new Set(), o = []; for (const n of [...z.keys()].filter(n => /header/.test(n)).sort().concat('word/document.xml', [...z.keys()].filter(n => /foot|endn/.test(n)).sort())) { const L = paras(xml(z.get(n)).documentElement, []); if (n !== 'word/document.xml') { const k = L.join('\n'); if (seen.has(k)) continue; seen.add(k); } o.push(...L); } return o; }
  if (/^pp/.test(x)) { const z = await unzip(d, n => /^ppt\/(slides\/slide\d+\.xml|presentation\.xml|_rels\/presentation\.xml\.rels)$/.test(n)); if (!z.has('ppt/presentation.xml')) throw oops('bad'); const rel = {}; for (const r of xml(z.get('ppt/_rels/presentation.xml.rels')).getElementsByTagName('Relationship')) rel[r.getAttribute('Id')] = 'ppt/'+r.getAttribute('Target').replace(/^\/?(ppt\/)?/, ''); const o = []; let i = 0; for (const s of xml(z.get('ppt/presentation.xml')).getElementsByTagNameNS('*', 'sldId')) { const t = z.get(rel[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')]); i++; if (t) { o.push('— Slide '+i+' —', ...paras(xml(t).documentElement, [])); } } return o; }
  const L = toText(d).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/); if (L.at(-1) === '') L.pop(); if (L.length > 200000) throw oops('big'); return L;
}

/* ---------- lining two lists up ---------- */
/* returns [i, j] pairs; -1 where one side has nothing. a, b = keys; sim(i, j) = 0…1 for items that are not equal */
export function lineUp(a, b, sim, th = .5) {
  const out = [];
  const gap = (a0, a1, b0, b1) => { const m = a1-a0, n = b1-b0; if (!m || !n) { for (let i = a0; i < a1; i++) out.push([i, -1]); for (let j = b0; j < b1; j++) out.push([-1, j]); return; }
    if (m === n && m*n > 40000 || m*n > 40000) { const k = Math.min(m, n); for (let i = 0; i < k; i++) if (sim(a0+i, b0+i) >= th) out.push([a0+i, b0+i]); else out.push([a0+i, -1], [-1, b0+i]); for (let i = a0+k; i < a1; i++) out.push([i, -1]); for (let j = b0+k; j < b1; j++) out.push([-1, j]); return; }
    const S = new Float32Array((m+1)*(n+1)), W = n+1, s = new Float32Array(m*n), alone = m === 1 && n === 1; for (let i = m-1; i >= 0; i--) for (let j = n-1; j >= 0; j--) { const v = sim(a0+i, b0+j), q = v >= th || alone && v > 0 ? v+.01 : 0; s[i*n+j] = q; S[i*W+j] = Math.max(S[(i+1)*W+j], S[i*W+j+1], q ? q+S[(i+1)*W+j+1] : 0); }
    let i = 0, j = 0; const wait = []; while (i < m || j < n) { if (i < m && j < n && s[i*n+j] && Math.abs(S[i*W+j]-s[i*n+j]-S[(i+1)*W+j+1]) < 1e-5) { out.push(...wait.splice(0)); out.push([a0+i++, b0+j++]); } else if (i < m && (j >= n || S[(i+1)*W+j] >= S[i*W+j+1])) out.push([a0+i++, -1]); else wait.push([-1, b0+j++]); } out.push(...wait); };
  const go = (a0, a1, b0, b1) => { while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) out.push([a0++, b0++]); const tail = []; while (a0 < a1 && b0 < b1 && a[a1-1] === b[b1-1]) tail.push([--a1, --b1]);
    const m = a1-a0, n = b1-b0;
    if (!m || !n) gap(a0, a1, b0, b1);
    else if (m*n <= 1e6) { const W = n+1, T = new Uint16Array((m+1)*W); for (let i = m-1; i >= 0; i--) for (let j = n-1; j >= 0; j--) T[i*W+j] = a[a0+i] === b[b0+j] ? T[(i+1)*W+j+1]+1 : Math.max(T[(i+1)*W+j], T[i*W+j+1]); let i = 0, j = 0, pi = 0, pj = 0; while (i < m && j < n) { if (a[a0+i] === b[b0+j]) { gap(a0+pi, a0+i, b0+pj, b0+j); out.push([a0+i, b0+j]); i++; j++; pi = i; pj = j; } else if (T[(i+1)*W+j] >= T[i*W+j+1]) i++; else j++; } gap(a0+pi, a1, b0+pj, b1); }
    else { const ca = new Map(), cb = new Map(); for (let i = a0; i < a1; i++) ca.set(a[i], ca.has(a[i]) ? -1 : i); for (let j = b0; j < b1; j++) cb.set(b[j], cb.has(b[j]) ? -1 : j); const U = []; for (const [k, i] of ca) { const j = cb.get(k); if (i >= 0 && j >= 0) U.push([i, j]); } U.sort((p, q) => p[0]-q[0]);
      const top = [], prev = new Int32Array(U.length); U.forEach((u, x) => { let lo = 0, hi = top.length; while (lo < hi) { const q = lo+hi >> 1; if (U[top[q]][1] < u[1]) lo = q+1; else hi = q; } prev[x] = lo ? top[lo-1] : -1; top[lo] = x; }); const chain = []; for (let x = top.length ? top.at(-1) : -1; x >= 0; x = prev[x]) chain.push(U[x]);
      if (!chain.length) gap(a0, a1, b0, b1); else { let p = a0, q = b0; for (const [i, j] of chain.reverse()) { go(p, i, q, j); out.push([i, j]); p = i+1; q = j+1; } go(p, a1, q, b1); } }
    out.push(...tail.reverse()); };
  go(0, a.length, 0, b.length); return out;
}

/* ---------- text ---------- */
const cutWords = s => s.match(/\s+|[\p{L}\p{M}\p{N}_]+(?:[.,][\p{N}]+)*|[^\s]/gu) || [], bag = l => { const m = new Map(); for (const w of l) if (w.trim()) m.set(w, (m.get(w) || 0)+1); return m; };
function overlap(p, q) { let c = 0, n = 0, k = 0; for (const [w, v] of p) { n += v; c += Math.min(v, q.get(w) || 0); } for (const v of q.values()) k += v; return n+k ? 2*c/(n+k) : 1; }
/* pieces of one changed line: [kind, text], kind = '' | 'del' | 'ins' */
export function wordDiff(a, b) { const A = cutWords(a), B = cutWords(b), o = []; const put = (k, t) => { const l = o.at(-1); if (l && l[0] === k) l[1] += t; else o.push([k, t]); }; const L = lineUp(A, B, () => 0); let d = '', i = ''; const flush = () => { if (d) put('del', d); if (i) put('ins', i); d = i = ''; }; for (const [x, y] of L) { if (x >= 0 && y >= 0) { flush(); put('', A[x]); } else if (x >= 0) d += A[x]; else i += B[y]; } flush(); return o; }
export function textChanges(a, b) {
  const key = s => s.replace(/\s+/g, ' ').trim(), ka = a.map(key), kb = b.map(key), ba = new Map(), bb = new Map(), g = (m, l, i) => m.get(i) || m.set(i, bag(cutWords(l[i]))).get(i);
  const rows = lineUp(ka, kb, (i, j) => ka[i] && kb[j] ? overlap(g(ba, ka, i), g(bb, kb, j)) : 0, .45).map(([i, j]) => { const same = i >= 0 && j >= 0 && ka[i] === kb[j]; return { i, j, kind: same ? '' : i < 0 ? 'add' : j < 0 ? 'rem' : 'mod', a: i >= 0 ? a[i] : '', b: j >= 0 ? b[j] : '' }; });
  /* an empty line that came or went is spacing, not a change */
  const found = []; rows.forEach((r, at) => { r.at = at; if (r.kind && !(r.a+r.b).trim()) r.kind = ''; if (!r.kind) return; const l = found.at(-1), prev = l?.rows.at(-1); if (l && r.kind !== 'mod' && l.kind === r.kind && rows[prev.at+1] === r) l.rows.push(r); else found.push({ kind: r.kind, rows: [r] }); r.n = found.length-1; });
  return { rows, found };
}

/* ---------- tables ---------- */
export function readBook(X, name, d) {
  let wb; try { wb = /^(csv|tsv)$/.test(extOf(name)) ? X.read(toText(d).replace(/^\uFEFF/, ''), { type: 'string', raw: true }) : X.read(d, { type: 'array', cellFormula: true, cellDates: false, cellNF: true, sheetStubs: true }); } catch (e) { throw oops(/password|encrypt/i.test(e.message) ? 'locked' : 'bad', e.message); }
  const hid = wb.Workbook?.Sheets || []; return wb.SheetNames.map((n, k) => { const s = wb.Sheets[n], cells = [], rf = s && s['!ref']; if (rf) { const R = X.utils.decode_range(rf); for (const a in s) { if (a[0] === '!') continue; const c = s[a]; if (c.v === undefined && !c.f) continue; const q = X.utils.decode_cell(a), w = c.t === 'e' ? c.w || '#ERR' : (c.w ?? String(c.v ?? '')).trim(); if (w === '' && !c.f) continue; (cells[q.r] ||= [])[q.c] = { w, v: c.t === 'n' ? c.v : null, f: c.f || '' }; } for (let i = 0; i < cells.length; i++) cells[i] ||= []; } return { name: n, hidden: !!hid[k]?.Hidden, rows: cells, cols: cells.reduce((m, r) => Math.max(m, r.length), 0) }; });
}
export const colName = c => { let s = ''; for (c++; c > 0; c = (c-1)/26 | 0) s = String.fromCharCode(65+(c-1)%26)+s; return s; };
const cellKey = c => c ? (c.v !== null ? 'n'+(+c.v.toPrecision(12)) : 's'+c.w) : '';
const num0 = c => c && c.v === null && /^-?\d+(\.\d+)?$/.test(c.w) ? 'n'+(+c.w) : cellKey(c); /* 12 written as text is still 12 */
export function sheetChanges(A, B) {
  const row = (S, i, C) => C.map(c => num0(S.rows[i][c])), all = n => Array.from({ length: n }, (_, i) => i);
  /* columns first: the same number of columns means the same columns, unless their headings say otherwise */
  let cols; { const col = (S, c) => { const l = []; for (let i = 0; i < Math.min(S.rows.length, 3000); i++) { const k = num0(S.rows[i][c]); if (k) l.push(k); } return l; }, ca = all(A.cols).map(c => col(A, c)), cb = all(B.cols).map(c => col(B, c)), pa = ca.map(bag), pb = cb.map(bag), sim = (i, j) => Math.max(overlap(pa[i], pb[j]), ca[i].length && ca[i][0] === cb[j][0] ? .6 : 0);
    const kept = all(Math.min(A.cols, B.cols)).filter(c => sim(c, c) >= .3 || !ca[c].length || !cb[c].length).length; cols = A.cols === B.cols && kept >= A.cols*.6 ? all(A.cols).map(c => [c, c]) : lineUp(ca.map((l, i) => l.length ? JSON.stringify(l) : 'a'+i), cb.map((l, i) => l.length ? JSON.stringify(l) : 'b'+i), sim, .3); }
  const both = cols.filter(c => c[0] >= 0 && c[1] >= 0), ra = A.rows.map((_, i) => row(A, i, both.map(c => c[0]))), rb = B.rows.map((_, i) => row(B, i, both.map(c => c[1])));
  const sim = (i, j) => { let s = 0, n = 0; const p = ra[i], q = rb[j]; for (let c = 0; c < p.length; c++) if (p[c] || q[c]) { n++; if (p[c] === q[c]) s++; else if (p[c] && q[c]) s += .12; } return n ? s/n : 0; };
  const pairs = lineUp(ra.map(r => r.join('\u0001')), rb.map(r => r.join('\u0001')), sim, .34), moved = pairs.some(p => p[0] !== p[1]) || cols.some(c => c[0] !== c[1]), found = [], rows = [];
  for (const [i, j] of pairs) { const r = { i, j, kind: '', cells: null }; rows.push(r); const full = S => S?.some(c => c);
    if (i < 0 || j < 0) { if (!full(i < 0 ? B.rows[j] : A.rows[i])) continue; r.kind = i < 0 ? 'add' : 'rem'; const l = found.at(-1), k = i < 0 ? 'j' : 'i'; if (l && l.what === 'row' && l.kind === r.kind && l.last[k] === r[k]-1) { l.last = r; } else found.push({ what: 'row', kind: r.kind, row: r, last: r }); r.n = found.length-1; continue; }
    cols.forEach(([p, q], c) => { if (p < 0 || q < 0) return; const x = A.rows[i][p], y = B.rows[j][q]; let k = ''; if (num0(x) !== num0(y)) k = !x || x.w === '' && !x.f ? 'add' : !y || y.w === '' && !y.f ? 'rem' : 'mod'; else if (x && y && !moved && x.f !== y.f) k = 'formula'; if (k) { (r.cells ||= {})[c] = found.length; found.push({ what: 'cell', kind: k === 'formula' ? 'mod' : k, formula: k === 'formula', row: r, col: c, at: (q >= 0 ? colName(q) : colName(p))+(j+1), from: k === 'formula' ? '='+x.f || x.w : x?.w || '', to: k === 'formula' ? '='+y.f || y.w : y?.w || '' }); } }); }
  const lone = cols.map(([p, q], c) => ({ p, q, c })).filter(x => (x.p < 0 || x.q < 0) && (x.p < 0 ? B : A).rows.some(r => r[x.p < 0 ? x.q : x.p])), extra = lone.map(x => { const S = x.p < 0 ? B : A, k = x.p < 0 ? x.q : x.p; return { what: 'col', kind: x.p < 0 ? 'add' : 'rem', col: x.c, name: colName(k), head: S.rows.find(r => r[k])?.[k].w || '' }; });
  const n = extra.length; if (n) for (const r of rows) { if (r.n !== undefined) r.n += n; if (r.cells) for (const c in r.cells) r.cells[c] += n; }
  return { rows, cols, found: [...extra, ...found] };
}
export function bookChanges(a, b) {
  const left = new Set(b), out = a.map(s => { const t = b.find(x => left.has(x) && x.name === s.name); if (t) left.delete(t); return { a: s, b: t }; });
  /* a sheet that was only renamed keeps its place and most of its content */
  if (left.size) for (const o of out) if (!o.b && left.size) { const fp = s => bag(s.rows.slice(0, 500).flatMap(r => r.filter(Boolean).map(num0))); const p = fp(o.a); let best = null, v = .6; for (const t of left) { const q = overlap(p, fp(t)); if (q > v) { v = q; best = t; } } if (best) { o.b = best; left.delete(best); } }
  if (a.length === 1 && b.length === 1 && !out[0].b) { out[0].b = b[0]; left.clear(); }
  for (const t of left) out.splice(Math.min(b.indexOf(t), out.length), 0, { a: null, b: t });
  return out.map(o => ({ ...o, name: o.b?.name || o.a.name, was: o.a && o.b && o.a.name !== o.b.name ? o.a.name : '', ...(o.a && o.b ? sheetChanges(o.a, o.b) : { rows: [], cols: [], found: [], one: o.a ? 'rem' : 'add' }) }));
}
