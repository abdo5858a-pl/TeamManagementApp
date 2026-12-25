/* What the drawing check and the BOM pages share: texts, styles, the file box and the PDF reader. */
export const isAr = () => document.documentElement.lang === 'ar', L = (en, ar) => isAr() ? ar : en;
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const num = s => `<span class="num">${esc(s)}</span>`, val = s => `<bdi dir="auto">${esc(s)}</bdi>`;
export const say = (t, k = 'ok') => window.__enh?.toast?.(t, k);

const CSS = `
.tp:not([hidden]){padding:20px max(4vw,16px) 40px;display:grid;gap:18px;grid-template-columns:minmax(0,1fr)}
.tp h2{font-size:18px;margin:0}.tp h3{font-size:16px;margin:0;overflow-wrap:anywhere}.tp p{margin:0}.tpmu{color:var(--mut);font-size:14px;line-height:1.6;max-width:80ch}.tperr{color:var(--bad);font-size:14px}
.tptwo{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.tpdrop{border:2px dashed var(--line);border-radius:14px;padding:clamp(22px,4vw,40px) 16px;display:grid;gap:12px;justify-items:center;align-content:center;text-align:center;background:var(--soft)}.tpdrop.has{border-style:solid}.tpdrop.over{border-color:var(--acc);background:var(--accs)}.tpdrop b{font-size:19px}.tpdrop .fn{overflow-wrap:anywhere;font-size:15px}
.tppick{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:8px;background:var(--acc);color:#fff;font-weight:600;cursor:pointer}:root[data-theme=dark] .tppick{color:#0d0e18}.tppick.q,:root[data-theme=dark] .tppick.q{background:var(--bg);color:var(--ink);border:1px solid var(--line)}.tppick:focus-within{outline:2px solid var(--acc);outline-offset:2px}.tppick input{position:absolute;opacity:0;width:1px;height:1px;min-height:0}
.tpbar{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}.tpbar label.o{display:inline-flex;gap:8px;align-items:center;font-size:14px;min-height:36px;cursor:pointer}.tpbar label.o input{width:18px;height:18px;min-height:0;margin:0}.tpbar button{min-height:40px;padding:0 14px;font-size:14px}.tpbar button[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.tpck{border-top:1px solid var(--line);padding:16px 0 4px;display:grid;gap:10px}.tpck .hd{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;justify-content:space-between}
.tpst{font-weight:700;font-size:14px}.tpst.ok{color:var(--grn)}.tpst.no{color:var(--bad)}.tpst.w{color:var(--mid)}
.tpf{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:10px}
.tpf li{border:1px solid var(--line);border-radius:12px;padding:10px 12px;display:grid;gap:2px;align-content:start}.tpf li.no{border-color:var(--bad);background:light-dark(#fdecea,#3a1612)}.tpf li.off{opacity:.6}
.tpf span{font-size:13px;color:var(--mut)}.tpf b{font-size:16px;overflow-wrap:anywhere}.tpf li.no b{color:var(--bad)}.tpf small{font-size:13px;line-height:1.5}
.tpt{font-size:14px}.tpt td{line-height:1.45;overflow-wrap:anywhere}.tpt s{color:var(--red)}.tpt i{color:var(--grn);font-style:normal;font-weight:600}
.tpk{display:inline-block;padding:2px 10px;border-radius:99px;font-weight:700;font-size:13px;white-space:nowrap}.tpk.add,.tpk.up{background:color-mix(in srgb,var(--grn) 15%,transparent);color:var(--grn)}.tpk.rem,.tpk.down{background:color-mix(in srgb,var(--bad) 15%,transparent);color:var(--bad)}.tpk.mod{background:color-mix(in srgb,var(--mid) 16%,transparent);color:var(--mid)}
@media(max-width:560px){.tptwo{grid-template-columns:minmax(0,1fr)}}`;
let styled; export function style() { if (styled) return; styled = document.createElement('style'); styled.textContent = CSS; document.head.append(styled); }

/* files dropped anywhere on the page; zone(event) says which box they are for */
export function dropFiles(root, zone, take) {
  const clear = () => root.querySelectorAll('.over').forEach(x => x.classList.remove('over'));
  root.addEventListener('dragover', e => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); clear(); root.querySelector(`.tpdrop[data-k="${zone(e)}"]`)?.classList.add('over'); });
  root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget)) clear(); });
  root.addEventListener('drop', e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); clear(); take(zone(e), e.dataTransfer.files); });
}
export function onLang(draw) { let was = isAr(); new MutationObserver(() => { if (isAr() !== was) { was = isAr(); draw(); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] }); }
let lib; export async function pdfjs() { if (!lib) { const m = await import(new URL('pdf.min.mjs', document.baseURI).href); m.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', document.baseURI).href; lib = m; } return lib; }
