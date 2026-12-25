/* Two parts lists (BOM): which parts came, went, or changed quantity. The order of the rows does not matter. No page code here. */
const num = s => String(s ?? '').normalize('NFKC').replace(/[٠-٩]/g, d => d.charCodeAt(0)-0x660).replace(/٫/g, '.').replace(/[\u200B-\u200F\u0640\u064B-\u0652]/g, '').replace(/\s+/g, ' ').trim();
const ar = s => num(s).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
export const keyOf = s => ar(s).replace(/[\s_\-–—]+/g, '-').replace(/[^\p{L}\p{N}.+\/-]/gu, '').replace(/^-+|-+$/g, '');

/* ---------- which column is what ---------- */
const HEAD = {
  qty: /^(?:.*\b)?(?:q'?ty|quantity|qnty|pcs|pieces|count)\b|^(?:ال)?(?:كميه|كميات|عدد)/,
  pos: /^(?:item|item ?(?:no|num|number|#)|pos|position|no|nr|sr|s\/?n|sl ?no|#|م|مسلسل|رقم البند|بند)\.?$/,
  code: /part ?(?:no|num|number|code|#)|item ?code|material ?(?:code|no|number)|(?:^| )code\b|^p\/?n$|\bsku\b|\bsap\b|article|catalog|drawing ?(?:no|number)|dwg|^(?:ال)?كود|رقم (?:القطعه|الصنف|الجزء|الرسمه)|كود (?:القطعه|الصنف)/,
  name: /desc|^(?:part ?)?name|^part$|title|^(?:ال)?(?:وصف|اسم|بيان|صنف|قطعه)|(?:اسم|وصف) (?:القطعه|الصنف|الجزء)/ };
function headOf(row) { const m = { code: -1, name: -1, qty: -1 }; let n = 0; const used = new Set(); row.forEach((c, i) => { const s = ar(c?.w).replace(/[_:]+/g, ' ').trim(); if (!s || s.length > 40) return; for (const k of ['qty', 'pos', 'code', 'name']) if (HEAD[k].test(s) && (k === 'pos' || m[k] < 0)) { if (k !== 'pos') m[k] = i; used.add(k); n++; break; } }); return { ...m, n, used }; }
/* the best sheet and heading row; map = columns {code, name, qty}, -1 = there is none */
export function guess(sheets) {
  let best = null; sheets.forEach((s, k) => { if (s.hidden) return; for (let i = 0; i < Math.min(s.rows.length, 40); i++) { const h = headOf(s.rows[i] || []); if (h.qty < 0 || h.code < 0 && h.name < 0) continue; const v = h.n+(h.code >= 0 ? 1 : 0); if (!best || v > best.v) best = { v, sheet: k, head: i, map: { code: h.code, name: h.name, qty: h.qty } }; } });
  if (best) return { sheet: best.sheet, head: best.head, map: best.map, sure: true };
  const k = Math.max(0, sheets.findIndex(s => !s.hidden && s.rows.length)); return { sheet: k, head: Math.max(0, sheets[k]?.rows.findIndex(r => r.filter(Boolean).length > 1) ?? 0), map: { code: -1, name: -1, qty: -1 }, sure: false };
}
const qtyOf = c => { if (!c) return null; if (c.v !== null && c.v !== undefined) return c.v; const s = num(c.w).replace(/,(?=\d{3}(?:\D|$))/g, '').replace(',', '.'), m = /^(-?\d+(?:\.\d+)?)(?:\s*(?:x|pcs?|pc|ea|nos?|set|قطعه|قطعة|عدد)\.?)?$/i.exec(s); return m ? parseFloat(m[1]) : null; };

/* rows of one list, one entry per part; the quantities of a repeated code are added up */
export function readBom(sheet, head, map) {
  const parts = new Map(), bad = [], heads = (sheet.rows[head] || []).map(c => c?.w || ''), skip = new Set([map.code, map.name, map.qty]);
  heads.forEach((h, i) => { if (HEAD.pos.test(ar(h).replace(/[_:]+/g, ' ').trim())) skip.add(i); });
  for (let i = head+1; i < sheet.rows.length; i++) { const r = sheet.rows[i] || [], w = k => k >= 0 ? num(r[k]?.w) : '', code = w(map.code), name = w(map.name); if (!code && !name) continue;
    const c = map.qty >= 0 ? r[map.qty] : null, q = qtyOf(c); if (/^(?:grand )?total|^(?:ال)?(?:اجمالي|مجموع)/.test(ar(code || name)) || headOf(r).n >= 2 && q === null) continue; /* totals, and a heading that is repeated on each page */
    if (q === null) { if (!c?.w && !code) continue; bad.push({ row: i+1, code, name, qty: num(c?.w) }); }
    const key = code ? 'c'+keyOf(code) : 'n'+keyOf(name), p = parts.get(key) || parts.set(key, { key, code, name, qty: 0, rows: [], more: {} }).get(key);
    p.qty += q ?? 0; if (q === null) p.bad = true; p.rows.push(i+1); if (!p.name) p.name = name;
    const put = (h, v) => { if (v) (p.more[h] ||= new Set()).add(v); }; if (code) put('\u0000', name); r.forEach((x, k) => { if (!skip.has(k) && x && num(x.w)) put(heads[k] || '#'+(k+1), num(x.w)); }); }
  for (const p of parts.values()) p.qty = Math.round(p.qty*1e6)/1e6;
  return { parts, bad, heads };
}

/* a, b = results of readBom. kind: add | rem | up | down | mod (same quantity, something else changed) */
export function compareBom(a, b) {
  const out = [], both = new Set(a.heads.map(ar).filter(h => h && b.heads.some(x => ar(x) === h))), bh = new Map(b.heads.map(h => [ar(h), h])); let same = 0;
  /* a part that has a code on one side only is still found by its name */
  const left = new Map(b.parts), pairs = []; for (const p of a.parts.values()) { let q = left.get(p.key); if (q) left.delete(q.key); pairs.push([p, q]); }
  for (const pr of pairs) if (!pr[1] && pr[0].name) { const n = keyOf(pr[0].name), c = [...left.values()].filter(q => !(pr[0].code && q.code) && keyOf(q.name) === n); if (c.length === 1) { pr[1] = c[0]; left.delete(c[0].key); } }
  const set = s => [...(s || [])].sort().join(' / '), nk = s => [...(s || [])].map(keyOf).sort().join('|');
  for (const [p, q] of pairs) { if (!q) { out.push({ kind: 'rem', p, q: null, more: [] }); continue; }
    const more = []; if (p.more['\u0000'] && q.more['\u0000'] && nk(p.more['\u0000']) !== nk(q.more['\u0000'])) more.push({ h: '', from: set(p.more['\u0000']), to: set(q.more['\u0000']) });
    for (const h of a.heads) if (h && both.has(ar(h))) { const x = p.more[h], y = q.more[bh.get(ar(h))]; if (nk(x) !== nk(y)) more.push({ h, from: set(x), to: set(y) }); }
    const d = Math.round((q.qty-p.qty)*1e6)/1e6; if (d || more.length) out.push({ kind: d > 0 ? 'up' : d < 0 ? 'down' : 'mod', p, q, d, more }); else same++; }
  for (const q of left.values()) out.push({ kind: 'add', p: null, q, more: [] });
  const o = { add: 0, rem: 1, up: 2, down: 3, mod: 4 }; out.sort((x, y) => o[x.kind]-o[y.kind]); return { list: out, same };
}

/* a made-up list, so the page can be tried without files */
export function sampleBom(k) {
  const H = ['Item', 'Part No', 'Description', 'Material', 'Qty'], A = [['EN-101', 'Side panel', 'Galvanized 1.5 mm', 2], ['EN-102', 'Front door', 'Galvanized 2 mm', 1], ['EN-103', 'Mounting plate', 'Galvanized 2 mm', 1], ['HG-020', 'Hinge 180°', 'Zinc', 3], ['LK-007', 'Cam lock', 'Zinc', 1], ['M6X16', 'Screw M6x16', 'Steel 8.8', 24]];
  const B = [['M6X16', 'Screw M6x16', 'Steel 8.8', 32], ['EN-103', 'Mounting plate', 'Galvanized 2.5 mm', 1], ['EN-101', 'Side panel', 'Galvanized 1.5 mm', 2], ['HG-020', 'Hinge 180°', 'Zinc', 2], ['EN-102', 'Front door', 'Galvanized 2 mm', 1], ['LK-011', 'Three-point lock', 'Zinc', 1]];
  const c = v => ({ w: String(v), v: typeof v === 'number' ? v : null, f: '' }); return [{ name: 'BOM', hidden: false, cols: 5, rows: [H.map(c), ...(k === 'a' ? A : B).map((r, i) => [i+1, ...r].map(c))] }];
}
