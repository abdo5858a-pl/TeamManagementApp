/* Drawing check: finds the drawing number, revision, material and thickness in the text of a PDF page.
   Reading only; no page code. Coordinates are points on the paper, y down. */

export const FIELDS = ['no', 'rev', 'mat', 'thk'];

/* pdf.js text of one page -> phrases {s, x0, x1, y, h, up}. y = the line the letters stand on; up = written along the page */
export function phrases(T, viewport, mul) {
  const seen = new Set(), P = [];
  for (const i of T.items) {
    const s = (i.str || '').replace(/\s+/g, ' ').trim(); if (!s) continue;
    const m = mul(viewport.transform, i.transform), l = Math.hypot(m[0], m[1]) || 1, h = Math.hypot(m[2], m[3]) || i.height || 1, flat = m[0]/l > .98;
    const k = s+'|'+Math.round(m[4])+'|'+Math.round(m[5]); if (seen.has(k)) continue; seen.add(k); /* some programs write the same text twice */
    P.push({ s, x0: m[4], x1: m[4]+(flat ? i.width : h), y: m[5], h, up: !flat });
  }
  P.sort((a, b) => a.up-b.up || (Math.abs(a.y-b.y) > 2 ? a.y-b.y : a.x0-b.x0));
  const out = []; for (const p of P) { const q = out.at(-1), g = q ? p.x0-q.x1 : 0; if (q && !p.up && !q.up && Math.abs(q.y-p.y) < 2 && g > -p.h*.3 && g < p.h*.38) { q.s += (g > p.h*.12 ? ' ' : '')+p.s; q.x1 = p.x1; q.h = Math.max(q.h, p.h); } else out.push({ ...p }); }
  return out;
}

export const plain = s => String(s ?? '').normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u0640\u064B-\u0652]/g, '').replace(/[٠-٩]/g, d => d.charCodeAt(0)-0x660).replace(/٫/g, '.').replace(/\s+/g, ' ').trim();
const up = s => plain(s).toUpperCase().replace(/[أإآ]/g, 'ا').replace(/ة(?=\s|$|:)/g, 'ه');
const E = '\\s*[:#.=\\-–]*\\s*', NO = '(?:NO|NR|NUM|NUMBER|CODE|#|N°|Nº)(?![A-Z])\\.?';
/* a label at the start of a phrase; what is left after it is its value when it is written in the same phrase */
const LABEL = [
  ['thk', new RegExp('^(?:(?:SHEET|PLATE|MATERIAL|MAT\\.?) )?(?:THICKNESS|THICK|THKN|THK|GAUGE)(?![A-Z])(?: ?\\(?MM\\)?)?'+E)], ['thk', new RegExp('^(?:السمك|سمك|التخانه|تخانه)(?: (?:الصاج|الخامه))?'+E)], ['thk', /^T\s*[=:]\s*(?=\d)/],
  ['other', /^(?:PART|DRAWING|DWG\.?) (?:NAME|TITLE|BY|DATE|SCALE|SIZE)(?![A-Z])/], ['other', /^MATERIAL (?:CODE|NO|LIST|SPEC)(?![A-Z])/],
  ['no', new RegExp('^(?:DWG|DRG|DRAWING|DRAW|PART|DOC|DOCUMENT)\\.? ?'+NO+E)], ['no', /^(?:DWG|DRG|DRAWING|PART)\.?(?:\s*:\s*|$)/], ['no', new RegExp('^(?:رقم )(?:الرسمه|اللوحه|الرسم|القطعه)'+E)],
  ['rev', new RegExp('^(?:REV|REVISION|ISSUE)(?![A-Z])\\.?(?: ?'+NO+')?'+E)], ['rev', new RegExp('^(?:رقم )?(?:المراجعه|الاصدار|التعديل)'+E)],
  ['mat', new RegExp("^(?:RAW )?(?:MATERIAL|MAT['’`]?L|MAT)(?![A-Z'’])"+E)], ['mat', new RegExp('^(?:نوع )?(?:الخامه|خامه|الماده)(?:\\s|:|$)'+E)],
  ['other', /^(?:REVISIONS|REVISED|DATE|NAME|SCALE|FINISH|SURFACE|COATING|SIZE|SHEET|WEIGHT|MASS|LENGTH|WIDTH|HEIGHT|DEPTH|TITLE|DESCRIPTION|DESC|DRAWN|CHECKED|CHK|APPROVED|APPV|DESIGNER|DESIGNED|PROJECT|CUSTOMER|CLIENT|QTY|QUANTITY|ITEM|UNITS?|TOLERANCES?|COLOU?R|SIGNATURE|SIGN|MFG|FIRST ANGLE|THIRD ANGLE|NOTES?|ZONE|ECN|ECO|BY)(?![A-Z])/], ['other', /^(?:التاريخ|الاسم|المقياس|التشطيب|الوصف|العميل|المشروع|الكميه|الوزن|رسم|راجع|اعتمد)(?=\s|:|$)/]];
function labelOf(p) { const s = up(p.s).replace(/^\d{1,2}[.)\-]\s*(?=[A-Z\u0600-\u06FF])/, ''); for (const [k, re] of LABEL) { const m = re.exec(s); if (m) return { k, rest: s.slice(m[0].length).trim() }; } return null; }

const DATE = /^\d{1,4}[/.\-]\d{1,2}[/.\-]\d{1,4}$/, NONE = /^["'“”<>\s.\-–—_]*$|NOT SPECIFIED|^N\/?A$|^X{2,}$|^\?+$/, REV = /^(?:REV\.? ?)?([A-Z]{1,2}\d{0,2}|\d{1,3}(?:\.\d{1,2})?|[A-Z]{1,2}[-.]\d{1,2})$/;
const METAL = /GALV|STAINLESS|\bINOX\b|\bSS ?-?\d{3}|\bAISI\b|\bALUMIN|\bAL ?\d{4}|\bSTEEL\b|\bS ?(?:235|275|355)|\bST ?-?(?:12|13|14|37|44|52)\b|\bDC ?0\d|\bDX ?5\d|\bCOPPER\b|\bCU-?ETP|\bBRASS\b|\bBRONZE\b|\bCRCA\b|\bHRS\b|\bCRS\b|\bPOLYCARB|\bACRYLIC\b|\bNYLON\b|\bGPO-?3\b|\bEPOXY GLASS|\bRUBBER\b|\bEPDM\b|\bPVC\b|\bABS\b|\b1\.\d{4}\b|صاج|ستانلس|استانلس|المونيوم|الومنيوم|نحاس|حديد|مجلفن/;
/* what a phrase says as the value of a field: {v} fine, {none} written but says nothing, null not a value for it */
function valueOf(k, s) {
  s = up(s); if (!s) return null; if (k !== 'rev' && NONE.test(s)) return { none: true };
  if (k === 'no') return s.length < 3 || s.length > 60 || DATE.test(s) || /^\d+ ?[:/] ?\d+$/.test(s) || /^\d+(?:\.\d+)? ?MM$/.test(s) ? null : { v: s };
  if (k === 'rev') { const m = REV.exec(s); return m ? { v: m[1] } : /^[-–—_]+$/.test(s) ? { none: true } : null; }
  if (k === 'mat') return s.length > 80 || DATE.test(s) || !(/[A-Z\u0600-\u06FF]{2}/.test(s) || METAL.test(s)) || /^\d+(?:\.\d+)? ?MM$/.test(s) ? null : { v: s };
  const m = /^(\d+(?:[.,]\d+)?) ?(MM|GA(?:UGE)?|مم)?\b/.exec(s); if (!m) return null; const n = parseFloat(m[1].replace(',', '.')); return n > 0 && n < 300 ? { v: n+(m[2]?.startsWith('G') ? ' GA' : ' mm') } : { none: true };
}
const THK = [/(?:THICKNESS|THICK|THK|سمك|تخانه)\s*[=:.]?\s*(\d+(?:[.,]\d+)?)/, /(\d+(?:[.,]\d+)?)\s*(?:MM|مم)?\s*(?:THICKNESS|THICK|THK)(?![A-Z])/, /(?:^|[\s(,])T\s*=\s*(\d+(?:[.,]\d+)?)/], MM = /(\d+(?:[.,]\d+)?)\s*(?:MM(?![A-Z²2])|مم)/;
const mm = m => { const n = m && parseFloat(m[1].replace(',', '.')); return n > 0 && n < 300 ? n+' mm' : ''; };
export const code = s => up(s).replace(/[^A-Z0-9\u0600-\u06FF]/g, '');
/* "LVM330-12_RevB.pdf" -> {no: "LVM330-12", rev: "B"} */
export function fromName(name) { let s = plain(name).replace(/\.[a-z0-9]{2,5}$/i, ''), rev = ''; const m = /[\s_\-.(]+(?:rev(?:ision)?|r)[\s_\-.]*([a-z]\d?|\d{1,2})\)?$/i.exec(s); if (m) { rev = m[1].toUpperCase(); s = s.slice(0, m.index); } return { no: s.replace(/_+/g, ' ').trim(), rev }; }

/* P = phrases of a page. Each field: {k, st, v, how}; st: ok | none (its place is there but empty) | miss; how: label | notes | name | material */
export function readTitle(P, size, name = '') {
  const flat = P.filter(p => !p.up), W = size.width, H = size.height;
  /* letters and numbers along the frame of the sheet repeat on the opposite side */
  const zone = p => p.s.length < 3 && flat.some(q => q !== p && q.s === p.s && (Math.abs(q.y-p.y) < 4 && Math.abs(q.x0-p.x0) > W*.6 || Math.abs(q.x0-p.x0) < 4 && Math.abs(q.y-p.y) > H*.6));
  const labels = [], vals = []; for (const p of flat) { if (zone(p)) continue; const l = labelOf(p); if (l && !(l.k === 'rev' && l.rest && !valueOf('rev', l.rest))) labels.push({ ...l, p, own: [] }); else vals.push(p); }
  /* every value goes to the label nearest to it: on its right, or under it */
  for (const v of vals) { let best = null, bc = 1e9; for (const l of labels) { if (l.rest && l.k !== 'other') continue; const a = l.p, dy = v.y-a.y, gap = v.x0-a.x1; let c = 1e9; if (Math.abs(dy) < Math.max(a.h, v.h)*.6 && gap > -2 && gap < 150) c = gap; else if (dy > a.h*.4 && dy <= a.h*1.2+v.h*1.6+4 && v.x0 > a.x0-14 && gap < 130) c = 12+dy*1.2+Math.max(0, gap)*.7; if (c < bc) { bc = c; best = l; } } if (best) best.own.push({ v, c: bc }); }
  const corner = l => Math.hypot(W-l.p.x1, H-l.p.y), out = {};
  for (const k of FIELDS) {
    const L = labels.filter(l => l.k === k).sort((a, b) => corner(a)-corner(b)); let hit = null, empty = false;
    for (const l of L) { let r = l.rest ? valueOf(k, l.rest) : null; if (!r) for (const o of l.own.sort((a, b) => a.c-b.c)) { r = valueOf(k, o.v.s); if (r) break; } if (r?.v) { hit = { k, st: 'ok', v: r.v, how: 'label' }; break; } if (!l.rest || r?.none) empty = true; if (k === 'rev' && empty) break; }
    out[k] = hit || { k, st: empty ? 'none' : 'miss', v: '', how: '' };
  }
  const all = P.map(p => up(p.s)), nm = fromName(name);
  if (out.no.st !== 'ok') { const n = code(nm.no); if (n.length >= 5 && /\d/.test(n)) { const p = P.find(q => code(q.s) === n); if (p) out.no = { k: 'no', st: 'ok', v: plain(p.s), how: 'name' }; } }
  if (out.mat.st !== 'ok') { const s = all.find(t => t.length < 120 && METAL.test(t)); if (s) out.mat = { k: 'mat', st: 'ok', v: s.replace(/^\d{1,2}[.)]\s*/, ''), how: 'notes' }; }
  if (out.thk.st !== 'ok') { let v = ''; for (const t of all) { for (const re of THK) if ((v = mm(re.exec(t)))) break; if (v) break; } if (v) out.thk = { k: 'thk', st: 'ok', v, how: 'notes' }; else if (out.mat.st === 'ok' && (v = mm(MM.exec(out.mat.v)))) out.thk = { k: 'thk', st: 'ok', v, how: 'material' }; }
  const warn = [], a = code(nm.no), b = code(out.no.v);
  if (b && (a.match(/\d/g) || []).length >= 4 && !a.includes(b) && !b.includes(a)) warn.push('no'); if (nm.rev && out.rev.st === 'ok' && nm.rev !== out.rev.v) warn.push('rev');
  return { fields: FIELDS.map(k => out[k]), warn, name: nm, text: all.join('').replace(/[^A-Z0-9\u0600-\u06FF]/g, '').length >= 12 };
}
