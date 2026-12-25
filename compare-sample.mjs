/* Two revisions of a small made-up drawing (a sheet metal mounting plate), so the page can be tried without files */
import { makePDF, dimX, dimY } from './draw3d-sample.mjs';
export function sampleRev(rev) {
  const B = rev === 'B', S = [], x = 150, y = 110, k = .8, W = 500*k, H = 400*k, sx = 640;
  S.push(['r', 20, 20, 802, 555, 1], ['r', 560, 505, 262, 70, .7], ['l', 560, 540, 822, 540, .7], ['l', 690, 505, 690, 575, .7], ['t', 568, 525, 8, 'MOUNTING PLATE - SAMPLE'], ['t', 698, 525, 8, 'SCALE 1:3.5'], ['t', 568, 560, 8, 'REV '+rev], ['t', 698, 560, 8, B ? '20/12/2026' : '02/11/2026']);
  S.push(['r', x, y, W, H], ['r', x+100*k, y+80*k, (B ? 300 : 260)*k, 150*k]);
  for (const [i, j] of [[25, 25], [475, 25], [25, 375], [475, 375]]) S.push(['c', x+i*k, y+j*k, 6*k]);
  for (const i of [150, 250, 350]) if (!(B && i === 250)) S.push(['c', x+i*k, y+300*k, 11*k]);
  if (B) S.push(['r', x+430*k, y+280*k, 30*k, 60*k]);
  S.push(['r', sx, y, 40*k, H], ['l', sx+3, y, sx+3, y+H, .5, true]);
  S.push(...dimX(x, x+W, y-34, y, '500'), ...dimY(y, y+H, x-50, x, '400'), ...dimX(x+100*k, x+(B ? 400 : 360)*k, y-12, y+80*k, B ? '300' : '260'), ...dimY(y+80*k, y+230*k, x-20, x+100*k, '150'), ...dimX(sx, sx+40*k, y-16, y, '40'));
  S.push(['t', 40, 500, 9, 'NOTES'], ['t', 40, 516, 8, B ? '1. MATERIAL: GALVANIZED STEEL 2.0 mm' : '1. MATERIAL: GALVANIZED STEEL 1.5 mm'], ['t', 40, 530, 8, '2. BREAK ALL SHARP EDGES'], ['t', 40, 544, 8, B ? '3. HOLES 2 x D22' : '3. HOLES 3 x D22']);
  return makePDF(S);
}
