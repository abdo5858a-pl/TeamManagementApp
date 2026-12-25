/* A small made-up drawing (electrical enclosure, 1:20, first angle), written as a real PDF so that it goes through the same steps as any file. */
export function makePDF(items, w = 842, h = 595) {
  /* items: ['l',x1,y1,x2,y2,width,dash] ['r',x,y,w,h,width] ['c',x,y,r,width] ['t',x,y,size,text,vertical] ['a',x,y,dir] — y points down */
  const n = v => (+v).toFixed(3), c = [];
  for (const [k, ...a] of items) {
    if (k === 'l') c.push(`${n(a[4] || .7)} w [${a[5] ? '6 3' : ''}] 0 d ${n(a[0])} ${n(h-a[1])} m ${n(a[2])} ${n(h-a[3])} l S`);
    else if (k === 'r') c.push(`${n(a[4] || .7)} w [] 0 d ${n(a[0])} ${n(h-a[1]-a[3])} ${n(a[2])} ${n(a[3])} re S`);
    else if (k === 'c') { const [x, y0, r, lw] = a, y = h-y0, q = r*.5523; c.push(`${n(lw || .7)} w [] 0 d ${n(x+r)} ${n(y)} m ${n(x+r)} ${n(y+q)} ${n(x+q)} ${n(y+r)} ${n(x)} ${n(y+r)} c ${n(x-q)} ${n(y+r)} ${n(x-r)} ${n(y+q)} ${n(x-r)} ${n(y)} c ${n(x-r)} ${n(y-q)} ${n(x-q)} ${n(y-r)} ${n(x)} ${n(y-r)} c ${n(x+q)} ${n(y-r)} ${n(x+r)} ${n(y-q)} ${n(x+r)} ${n(y)} c h S`); }
    else if (k === 't') c.push(`BT /F1 ${a[2]} Tf ${a[4] ? '0 1 -1 0' : '1 0 0 1'} ${n(a[0])} ${n(h-a[1])} Tm (${String(a[3]).replace(/[()\\]/g, '\\$&')}) Tj ET`);
    else if (k === 'a') { const [x, y, d] = a, s = 5, p = { l: [[s, 1], [s, -1]], r: [[-s, 1], [-s, -1]], u: [[1, s], [-1, s]], d: [[1, -s], [-1, -s]] }[d]; c.push(`${n(x)} ${n(h-y)} m ${p.map(([i, j]) => `${n(x+i)} ${n(h-y-j)} l`).join(' ')} f`); }
  }
  const s = c.join('\n'), o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>`, `<</Length ${s.length}>>\nstream\n${s}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let out = '%PDF-1.4\n'; const off = o.map((b, i) => { const p = out.length; out += `${i+1} 0 obj\n${b}\nendobj\n`; return p; }), x = out.length;
  out += `xref\n0 ${o.length+1}\n0000000000 65535 f \n${off.map(p => String(p).padStart(10, '0')+' 00000 n \n').join('')}trailer\n<</Size ${o.length+1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return new TextEncoder().encode(out);
}
const textW = (s, z) => String(s).length*z*.556;
/* dimension along x (y fixed) or along y (x fixed); from = where the object edge is */
export function dimX(x1, x2, y, from, txt) { const s = Math.sign(y-from), z = 8; return [['l', x1, from+s*3, x1, y+s*3, .25], ['l', x2, from+s*3, x2, y+s*3, .25], ['l', x1, y, x2, y, .25], ['a', x1, y, 'l'], ['a', x2, y, 'r'], ['t', (x1+x2)/2-textW(txt, z)/2, y-3, z, txt]]; }
export function dimY(y1, y2, x, from, txt) { const s = Math.sign(x-from), z = 8; return [['l', from+s*3, y1, x+s*3, y1, .25], ['l', from+s*3, y2, x+s*3, y2, .25], ['l', x, y1, x, y2, .25], ['a', x, y1, 'u'], ['a', x, y2, 'd'], ['t', x-3, (y1+y2)/2+textW(txt, z)/2, z, txt, true]]; }

export function samplePDF() {
  const k = 72/25.4/15, S = []; /* 1:15 */
  const fx = 130, fy = 70, sx = 420, H = 2000*k, Wd = 800*k, D = 420*k, d20 = 20*k, pl = 100*k;
  S.push(['r', 20, 20, 802, 555, 1], ['r', 560, 505, 262, 70, .7], ['l', 560, 540, 822, 540, .7], ['l', 690, 505, 690, 575, .7], ['t', 568, 525, 8, 'ENCLOSURE - SAMPLE'], ['t', 698, 525, 8, 'SCALE 1:15'], ['t', 568, 560, 8, 'FIRST ANGLE'], ['t', 698, 560, 8, 'DIMENSIONS IN mm']);
  /* front: body, plinth, door, handle, meter window, three lamps, name plate */
  S.push(['r', fx, fy, Wd, H-pl], ['r', fx, fy+H-pl, Wd, pl], ['r', fx+20*k, fy+20*k, 760*k, 1860*k]);
  S.push(['r', fx+700*k, fy+850*k, 40*k, 220*k], ['r', fx+250*k, fy+250*k, 300*k, 200*k]);
  for (const i of [250, 400, 550]) S.push(['c', fx+i*k, fy+580*k, 25*k]);
  /* left side view on the right of the front view (first angle): the front of the enclosure is on its right */
  const e = sx+D;
  S.push(['r', sx, fy, 400*k, H-pl], ['r', sx, fy+H-pl, 400*k, pl], ['r', sx+400*k, fy+20*k, d20, 1860*k], ['r', e, fy+850*k, 45*k, 220*k]);
  for (const _ of [0]) S.push(['r', e, fy+555*k, 25*k, 50*k]);
  /* top view under the front view */
  const ty = fy+H+45; S.push(['r', fx, ty, Wd, 400*k], ['r', fx+20*k, ty+400*k, 760*k, d20], ['r', fx+700*k, ty+D, 40*k, 45*k]);
  for (const i of [250, 400, 550]) S.push(['r', fx+(i-25)*k, ty+D, 50*k, 25*k]);
  S.push(...dimX(fx, fx+Wd, fy-22, fy, '800'), ...dimY(fy, fy+H, fx-40, fx, '2000'), ...dimY(fy+H-pl, fy+H, fx-18, fx, '100'), ...dimX(sx, sx+400*k, fy-22, fy, '400'), ...dimY(fy+20*k, fy+1880*k, sx-20, sx, '1860'), ...dimX(fx+20*k, fx+780*k, fy-8, fy+20*k, '760'));
  return makePDF(S);
}
