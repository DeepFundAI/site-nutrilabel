// Tabular Horizontal & Linear (String) US FDA 21 CFR 101.9(j)(13) panel renderers
import { fitSingleLineFs, fitWrappedText, measureTextPt, pushLine, pushRect, pushRichText, pushText } from './text-metrics.mjs';
import { renderStandardVerticalPanel, renderDualColumnPanel } from './panel-vertical-dual.mjs';

const LEFT_COL_MACROS = [
  { key: 'totalFat', label: 'Total Fat', bold: true, indent: 0 },
  { key: 'satFat', label: 'Sat. Fat', bold: false, indent: 1 },
  { key: 'transFat', label: 'Trans Fat', bold: false, indent: 1 },
  { key: 'cholesterol', label: 'Cholesterol', bold: true, indent: 0 },
  { key: 'sodium', label: 'Sodium', bold: true, indent: 0 }
];
const RIGHT_COL_MACROS = [
  { key: 'totalCarb', label: 'Total Carb.', bold: true, indent: 0 },
  { key: 'dietaryFiber', label: 'Fiber', bold: false, indent: 1 },
  { key: 'totalSugars', label: 'Total Sugars', bold: false, indent: 1 },
  { key: 'addedSugars', label: 'Incl. Added Sugars', bold: false, indent: 2, isAdded: true },
  { key: 'protein', label: 'Protein', bold: true, indent: 0 }
];

export function renderTabularHorizontalPanel(out, evalRes, x, y, w, h) {
  const pad = Math.max(2.5, Math.min(5, w * 0.015));
  const ix = x + pad;
  const iw = w - pad * 2;
  const rx = x + w - pad;
  pushRect(out, x, y, w, h, '#FFFFFF', '#000000', 0.9);

  const m = evalRes.perServing.map;
  const microFootH = Math.max(18, Math.min(28, h * 0.24));
  const bodyTop = y + pad;
  const bodyBottom = y + h - pad - microFootH;
  const bodyH = bodyBottom - bodyTop;

  const col1W = iw * 0.27;
  const gap = Math.max(4, iw * 0.02);
  const dataColW = (iw - col1W - gap * 2) / 2;
  const c2X = ix + col1W + gap;
  const c3X = c2X + dataColW + gap;

  // Left Column: Title + Servings + Serving Size + Calories
  let ly = bodyTop;
  const titleFs = fitSingleLineFs('Nutrition Facts', col1W, Math.min(12.5, bodyH * 0.14), 6.2, true);
  ly += titleFs * 0.92;
  pushText(out, ix, ly, 'Nutrition Facts', titleFs, true);
  ly += 2.2;
  pushLine(out, ix, ly, ix + col1W, ly, 0.5);

  const servFit = fitWrappedText(evalRes.servingsLine, col1W, bodyH * 0.17, Math.min(6.4, bodyH * 0.085), 4.0, false, 1.12);
  servFit.lines.forEach((ln, i) => pushText(out, ix, ly + servFit.fs + 1.5 + i * servFit.lh, ln, servFit.fs, false));
  ly += servFit.totalH + 2;

  const ssFit = fitWrappedText(`Serv. size ${evalRes.servingSize}`, col1W, bodyH * 0.20, Math.min(6.6, bodyH * 0.088), 4.0, true, 1.12);
  ssFit.lines.forEach((ln, i) => pushText(out, ix, ly + ssFit.fs + 1 + i * ssFit.lh, ln, ssFit.fs, true));
  ly += ssFit.totalH + 2.5;

  pushRect(out, ix, ly, col1W, Math.max(2.2, bodyH * 0.032), '#000000');
  ly += Math.max(2.2, bodyH * 0.032) + 2;

  const calLblFs = fitSingleLineFs('Calories', col1W * 0.62, Math.min(10.5, bodyH * 0.13), 5.8, true);
  const calValFs = fitSingleLineFs(m.calories.display, col1W * 0.36, Math.min(13.5, bodyH * 0.17), 6.5, true);
  const calY = Math.min(bodyBottom - 2, ly + calValFs * 0.95);
  pushText(out, ix, calY, 'Calories', calLblFs, true);
  pushText(out, ix + col1W, calY, m.calories.display, calValFs, true, '#000000', 'right');

  // Helper for Data Columns 2 & 3 (adaptive header font size prevents Amount/serving & %DV* collision)
  const drawDataCol = (cx, cw, rows) => {
    let hdrFs = Math.max(4.0, Math.min(6.2, bodyH * 0.078));
    while (hdrFs > 3.2 && measureTextPt('Amount/serving', hdrFs, true) + measureTextPt('%DV*', hdrFs, true) + 4.5 > cw) {
      hdrFs = Number((hdrFs - 0.2).toFixed(2));
    }
    const hdrY = bodyTop + hdrFs;
    pushText(out, cx, hdrY, 'Amount/serving', hdrFs, true);
    pushText(out, cx + cw, hdrY, '%DV*', hdrFs, true, '#000000', 'right');
    const barY = hdrY + 2;
    const barH = Math.max(1.8, bodyH * 0.025);
    pushRect(out, cx, barY, cw, barH, '#000000');

    let ry = barY + barH + 1;
    const step = (bodyBottom - ry) / rows.length;
    const fs = Math.max(4.0, Math.min(6.6, step * 0.64));
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const e = m[r.key];
      const ind = r.indent * Math.min(6, cw * 0.045);
      const leftStr = r.isAdded ? `Incl. ${e.display} Added Sugars` : `${r.label} ${e.display}`;
      const dvStr = e.dvDisplay;
      const dvW = dvStr ? measureTextPt(dvStr, fs, true) + 3.5 : 0;
      const useFs = fitSingleLineFs(leftStr, cw - ind - dvW, fs, 3.4, r.bold);
      const base = ry + step * 0.72;
      if (r.key === 'transFat') {
        pushRichText(out, cx + ind, base, [
          { text: 'Trans', bold: false, italic: true },
          { text: ` Fat ${e.display}`, bold: false, italic: false }
        ], useFs);
      } else {
        pushText(out, cx + ind, base, leftStr, useFs, r.bold);
      }
      if (dvStr) pushText(out, cx + cw, base, dvStr, fs, true, '#000000', 'right');
      ry += step;
      if (i < rows.length - 1) pushLine(out, cx, ry, cx + cw, ry, 0.35);
    }
  };

  drawDataCol(c2X, dataColW, LEFT_COL_MACROS);
  drawDataCol(c3X, dataColW, RIGHT_COL_MACROS);

  // Bottom strip: Micros + compact footnote
  pushLine(out, ix, bodyBottom + 1.5, rx, bodyBottom + 1.5, 0.9);
  const microStr = `Vitamin D ${m.vitaminD.display} (${m.vitaminD.dvDisplay}) | Calcium ${m.calcium.display} (${m.calcium.dvDisplay}) | Iron ${m.iron.display} (${m.iron.dvDisplay}) | Potassium ${m.potassium.display} (${m.potassium.dvDisplay})`;
  const microFit = fitWrappedText(microStr, iw, microFootH * 0.56, Math.min(6.0, h * 0.055), 3.4, false, 1.12);
  let my = bodyBottom + 3.2;
  microFit.lines.forEach((ln, i) => pushText(out, ix, my + microFit.fs + i * microFit.lh, ln, microFit.fs, false));
  my += microFit.totalH + 1.2;

  const footRem = (y + h - pad) - my;
  const footFit = fitWrappedText('* % Daily Value (DV) based on a 2,000 calorie diet.', iw, Math.max(5, footRem), Math.min(5.2, h * 0.045), 3.2, false, 1.1);
  footFit.lines.forEach((ln, i) => pushText(out, ix, my + footFit.fs + i * footFit.lh, ln, footFit.fs, false));
}

export function renderLinearStringPanel(out, evalRes, x, y, w, h) {
  const pad = Math.max(3, Math.min(6, w * 0.02));
  const ix = x + pad;
  const iw = w - pad * 2;
  pushRect(out, x, y, w, h, '#FFFFFF', '#000000', 0.9);

  const m = evalRes.perServing.map;
  const proteinPart = m.protein.dvDisplay ? `Protein ${m.protein.display} (${m.protein.dvDisplay} DV)` : `Protein ${m.protein.display}`;
  const fullStr = [
    `Servings: ${evalRes.servingsLine.replace(/ servings? per container/, '')},`,
    `Serv. size: ${evalRes.servingSize},`,
    `Amount per serving: Calories ${m.calories.display},`,
    `Total Fat ${m.totalFat.display} (${m.totalFat.dvDisplay} DV),`,
    `Sat. Fat ${m.satFat.display} (${m.satFat.dvDisplay} DV),`,
    `Trans Fat ${m.transFat.display},`,
    `Cholest. ${m.cholesterol.display} (${m.cholesterol.dvDisplay} DV),`,
    `Sodium ${m.sodium.display} (${m.sodium.dvDisplay} DV),`,
    `Total Carb. ${m.totalCarb.display} (${m.totalCarb.dvDisplay} DV),`,
    `Fiber ${m.dietaryFiber.display} (${m.dietaryFiber.dvDisplay} DV),`,
    `Total Sugars ${m.totalSugars.display} (Incl. ${m.addedSugars.display} Added Sugars, ${m.addedSugars.dvDisplay} DV),`,
    `${proteinPart},`,
    `Vit. D ${m.vitaminD.display} (${m.vitaminD.dvDisplay} DV),`,
    `Calcium ${m.calcium.display} (${m.calcium.dvDisplay} DV),`,
    `Iron ${m.iron.display} (${m.iron.dvDisplay} DV),`,
    `Potas. ${m.potassium.display} (${m.potassium.dvDisplay} DV).`
  ].join(' ');

  const hdrFs = fitSingleLineFs('Nutrition Facts (Linear Format - 21 CFR 101.9(j)(13))', iw, Math.min(10.5, h * 0.14), 5.8, true);
  let cy = y + pad + hdrFs * 0.92;
  pushText(out, ix, cy, 'Nutrition Facts', hdrFs, true);
  cy += 2.2;
  pushLine(out, ix, cy, x + w - pad, cy, 0.6);
  cy += 2.5;

  const availH = (y + h - pad) - cy;
  const bodyFit = fitWrappedText(fullStr, iw, Math.max(12, availH), Math.min(8.2, h * 0.105), 3.6, false, 1.24);
  bodyFit.lines.forEach((ln, i) => {
    const ty = cy + bodyFit.fs + i * bodyFit.lh;
    const idx = ln.indexOf('Trans');
    if (idx >= 0 && /\bTrans\b/.test(ln)) {
      pushRichText(out, ix, ty, [
        { text: ln.slice(0, idx), bold: false, italic: false },
        { text: 'Trans', bold: false, italic: true },
        { text: ln.slice(idx + 5), bold: false, italic: false }
      ], bodyFit.fs);
    } else {
      pushText(out, ix, ty, ln, bodyFit.fs, false);
    }
  });
}

export function renderSelectedFdaPanel(out, evalRes, format, x, y, w, h) {
  if (format === 'dual-column') return renderDualColumnPanel(out, evalRes, x, y, w, h);
  if (format === 'tabular-horizontal') return renderTabularHorizontalPanel(out, evalRes, x, y, w, h);
  if (format === 'linear-string') return renderLinearStringPanel(out, evalRes, x, y, w, h);
  return renderStandardVerticalPanel(out, evalRes, x, y, w, h);
}
