/* "Check a drawing" page: does the PDF have its drawing number, revision, material and thickness? The files stay on the device.
   checkPDF and resultHTML are also used in the "Send for review" window. */
import { phrases, readTitle, FIELDS } from './check-core.mjs';
import { L, esc, num, val, style, dropFiles, onLang, pdfjs } from './tools-ui.mjs';
import { sampleRev } from './compare-sample.mjs';

const MAXPAGES = 60, PK = 'tma-check-fields';
const LBL = () => ({ no: L('Drawing number', 'رقم الرسمة'), rev: L('Revision (Rev)', 'الـ Rev'), mat: L('Material', 'الخامة'), thk: L('Thickness', 'التخانة') });
let need = new Set(FIELDS); try { const a = JSON.parse(localStorage.getItem(PK) || 'null'); if (Array.isArray(a)) need = new Set(a.filter(k => FIELDS.includes(k))); } catch (e) {}
let root, files = [], $ = s => root.querySelector(s);

/* one PDF -> {name, pages: [{n, text, fields, warn, name}], cut} or {name, err} */
export async function checkPDF(data, name) {
  let doc; try {
    if (!(data[0] === 0x25 && data[1] === 0x50 && data[2] === 0x44 && data[3] === 0x46)) return { name, err: 'type' };
    const P = await pdfjs(); doc = await P.getDocument({ data: data.slice(), isEvalSupported: false }).promise; const pages = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAXPAGES); n++) { const pg = await doc.getPage(n), v = pg.getViewport({ scale: 1 }); pages.push({ n, ...readTitle(phrases(await pg.getTextContent(), v, P.Util.transform), v, name) }); }
    return { name, pages, cut: doc.numPages > MAXPAGES ? doc.numPages : 0 };
  } catch (e) { console.warn('check', e); return { name, err: e?.name === 'PasswordException' ? 'locked' : 'bad' }; } finally { doc?.destroy(); }
}
export const missing = p => p.text ? p.fields.filter(f => need.has(f.k) && f.st !== 'ok').map(f => f.k) : [];
/* short words for the reviewer, kept with the task: '' = everything is there */
export function shortOf(r) { if (r.err || !r.pages.some(p => p.text)) return null; const all = new Set(); r.pages.forEach(p => missing(p).forEach(k => all.add(k))); return [...all]; }
const ERR = () => ({ type: L('This is not a PDF. Save the drawing as PDF and check that.', 'ده مش ملف PDF. احفظ الرسمة PDF وافحصها.'), locked: L('This PDF is protected with a password.', 'ملف الـ PDF ده عليه باسورد.'), bad: L('This file could not be opened. It may be damaged.', 'الملف ده مش بيفتح، ممكن يكون فيه مشكلة.') });
function pageHTML(p, many) {
  const N = LBL(), miss = missing(p), head = many ? `<b>${L('Page', 'صفحة')} ${num(p.n)}</b>` : '';
  if (!p.text) return `<div class="hd">${head}<span class="tpst w">${L('Cannot be checked', 'ماينفعش يتفحص')}</span></div><p class="tpmu">${L('There is no readable text here. It is a scanned picture, or the letters were exported as lines. Export the PDF from the CAD program with text kept as text.', 'مفيش كلام يتقري هنا. يا إما صورة سكانر، يا إما الحروف متصدّرة خطوط. صدّر الـ PDF من برنامج الرسم والكلام فيه نص.')}</p>`;
  const how = f => f.st === 'none' ? L('Its place is there, but it is empty.', 'مكانها موجود بس فاضي.') : f.st === 'miss' ? L('Not found on the drawing.', 'مش موجودة في الرسمة.') : f.how === 'notes' ? L('Found in the notes, not in the title block.', 'لقيناها في الملاحظات، مش في جدول البيانات.') : f.how === 'material' ? L('Taken from the material line.', 'متاخدة من سطر الخامة.') : '';
  const w = p.warn.map(k => `<p class="tpst w">${k === 'no' ? `${L('The file name does not match the drawing number:', 'اسم الملف مش مطابق لرقم الرسمة:')} ${val(p.name.no)}` : `${L('The file name says another Rev:', 'اسم الملف مكتوب فيه Rev تاني:')} ${val(p.name.rev)}`}</p>`).join('');
  return `<div class="hd">${head}<span class="tpst ${miss.length ? 'no' : 'ok'}">${miss.length ? `${L('Missing:', 'ناقص:')} ${miss.map(k => N[k]).join(L(', ', '، '))}` : L('Nothing is missing', 'كله موجود')}</span></div><ul class="tpf">${p.fields.map(f => { const off = !need.has(f.k); return `<li class="${off ? 'off' : f.st === 'ok' ? '' : 'no'}"><span>${N[f.k]}</span><b>${f.st === 'ok' ? val(f.v) : off ? '—' : L('Missing', 'ناقص')}</b>${how(f) && !(off && f.st !== 'ok') ? `<small>${how(f)}</small>` : ''}</li>`; }).join('')}</ul>${w}`;
}
export function resultHTML(r) { style(); if (r.err) return `<p class="tperr" role="alert">${ERR()[r.err]}</p>`; return r.pages.map(p => `<div class="tpck" style="border:0;padding:0">${pageHTML(p, r.pages.length > 1)}</div>`).join('<br>')+(r.cut ? `<p class="tpmu">${L('Only the first', 'اتفحص أول')} ${num(MAXPAGES)} ${L('pages were checked.', 'صفحة بس.')}</p>` : ''); }

async function take(list) {
  list = [...list || []].slice(0, 100); if (!list.length) return; files = list.map(f => ({ name: f.name, busy: true })); draw(); const mine = files;
  for (const [i, f] of list.entries()) { const r = f instanceof Uint8Array ? await checkPDF(f, f.label) : await checkPDF(new Uint8Array(await f.arrayBuffer()), f.name); if (files !== mine) return; files[i] = r; drawList(); }
}
function fileState(r) { if (r.busy) return ''; if (r.err) return 'err'; if (r.pages.some(p => missing(p).length)) return 'no'; return r.pages.some(p => !p.text) ? 'err' : 'ok'; }
function drawList() {
  const S = files.map(fileState), c = k => S.filter(x => x === k).length, busy = files.some(f => f.busy);
  $('#ckOut').innerHTML = files.length ? `${files.length > 1 ? `<p role="status">${busy ? `${L('Checking…', 'بنفحص…')} ` : ''}<span class="tpst ok">${num(c('ok'))} ${L('complete', 'كاملة')}</span> · <span class="tpst no">${num(c('no'))} ${L('missing something', 'فيها حاجة ناقصة')}</span>${c('err') ? ` · <span class="tpst w">${num(c('err'))} ${L('could not be checked', 'ماتفحصتش')}</span>` : ''}</p>` : ''}${files.map(r => `<section class="tpck"><h3>${val(r.name)}</h3>${r.busy ? `<p class="tpmu" role="status">${L('Checking…', 'بنفحص…')}</p>` : resultHTML(r)}</section>`).join('')}<p class="tpmu">${L('The check reads what is written on the sheet. It does not know whether a value is right, so look at the values it found.', 'الفحص بيقرا المكتوب في الرسمة. مايعرفش القيمة صح ولا غلط، فبُص على القيم اللي لقاها.')}</p>` : '';
}
function draw() {
  const N = LBL();
  root.innerHTML = `<div class="tpdrop" data-k="a"><b>${L('Drawing PDF', 'ملف الرسمة PDF')}</b><span class="tpmu">${L('Drop one drawing or several here', 'ارمي رسمة أو كذا رسمة هنا')}</span><label class="tppick">${L('Choose files', 'اختار الملفات')}<input type="file" id="ckF" accept=".pdf,application/pdf" multiple></label></div>
    <div class="tpbar"><b>${L('Tell me if this is missing:', 'نبّهني لو ناقص:')}</b>${FIELDS.map(k => `<label class="o"><input type="checkbox" data-need="${k}"${need.has(k) ? ' checked' : ''}>${N[k]}</label>`).join('')}</div>
    <div class="tpbar"><button type="button" data-a="sample">${L('Try it on a sample drawing', 'جرّب على رسمة جاهزة')}</button><span class="tpmu">${L('The files stay on this device. They are not uploaded or saved.', 'الملفات بتفضل على جهازك، مش بتترفع ولا بتتحفظ.')}</span></div><div id="ckOut"></div>`; drawList();
}
export function show(el) {
  if (root) return; root = el; el.classList.add('tp', 'xnotr'); style(); dropFiles(el, () => 'a', (k, f) => take(f)); draw(); onLang(draw);
  el.addEventListener('change', e => { const t = e.target; if (t.id === 'ckF') { take(t.files); return; } if (t.dataset.need) { t.checked ? need.add(t.dataset.need) : need.delete(t.dataset.need); try { localStorage.setItem(PK, JSON.stringify([...need])); } catch (x) {} drawList(); } });
  el.addEventListener('click', e => { if (e.target.closest('[data-a=sample]')) take([Object.assign(sampleRev('B'), { label: L('Sample drawing.pdf', 'رسمة تجربة.pdf'), name: L('Sample drawing.pdf', 'رسمة تجربة.pdf') })]); });
}
