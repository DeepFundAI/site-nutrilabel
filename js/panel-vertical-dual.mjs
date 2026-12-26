// Four US FDA 21 CFR 101.9 Nutrition Facts panel renderers (Vertical, Dual-Column, Tabular, Linear)
import { fitSingleLineFs, fitWrappedText, measureTextPt, pushLine, pushRect, pushRichText, pushText } from './text-metrics.mjs';

const MACRO_ROWS = [
  { key: 'totalFat', label: 'Total Fat', bold: true, indent: 0 },
  { key: 'satFat', label: 'Saturated Fat', bold: false, indent: 1 },
  { key: 'transFat', label: 'Trans Fat', bold: false, indent: 1 },
  { key: 'cholesterol', label: 'Cholesterol', bold: true, indent: 0 },
  { key: 'sodium', label: 'Sodium', bold: true, indent: 0 },
  { key: 'totalCarb', label: 'Total Carbohydrate', bold: true, indent: 0 },
  { key: 'dietaryFiber', label: 'Dietary Fiber', bold: false, indent: 1 },
  { key: 'totalSugars', label: 'Total Sugars', bold: false, indent: 1 },
  { key: 'addedSugars', label: 'Includes Added Sugars', bold: false, indent: 2, isAdded: true },
  { key: 'protein', label: 'Protein', bold: true, indent: 0 }
];
const MICRO_ROWS = [
  { key: 'vitaminD', label: 'Vitamin D' },
  { key: 'calcium', label: 'Calcium' },
  { key: 'iron', label: 'Iron' },
  { key: 'potassium', label: 'Potassium' }
];

export function renderStandardVerticalPanel(out, evalRes, x, y, w, h) {
  const pad = Math.max(3, Math.min(6, w * 0.032));
  const ix = x + pad;
  const iw = w - pad * 2;
  const rx = x + w - pad;
  pushRect(out, x, y, w, h, '#FFFFFF', '#000000', Math.max(0.8, Math.min(1.2, w * 0.005)));

  const m = evalRes.perServing.map;
  const scale = h / 370;
  let cy = y + pad * 0.6;

  // Title
  const titleFs = fitSingleLineFs('Nutrition Facts', iw, Math.min(20 * scale, w * 0.125), 7.5, true);
  cy += titleFs * 0.92;
  pushText(out, ix, cy, 'Nutrition Facts', titleFs, true);
  cy += Math.max(2, 3 * scale);
  pushLine(out, ix, cy, rx, cy, 0.5);

  // Servings & Serving Size
  const servFs = fitSingleLineFs(evalRes.servingsLine, iw, Math.max(5.5, 8.2 * scale), 4.6, false);
  cy += servFs * 1.15;
  pushText(out, ix, cy, evalRes.servingsLine, servFs, false);

  const ssLeft = 'Serving size';
  const ssRight = evalRes.servingSize || '1 serving';
  const ssFs = fitSingleLineFs(`${ssLeft}   ${ssRight}`, iw, Math.max(5.8, 9.0 * scale), 4.8, true);
  cy += ssFs * 1.22;
  pushText(out, ix, cy, ssLeft, ssFs, true);
  pushText(out, rx, cy, ssRight, ssFs, true, '#000000', 'right');
  cy += Math.max(2.5, 3.5 * scale);

  // Thick bar 1
  const thickH = Math.max(3.5, Math.min(8.5, 7.2 * scale));
  pushRect(out, ix, cy, iw, thickH, '#000000');
  cy += thickH + Math.max(1.5, 2.2 * scale);

  // Calories block
  const amtFs = Math.max(4.5, 6.4 * scale);
  cy += amtFs * 0.95;
  pushText(out, ix, cy, 'Amount per serving', amtFs, true);

  const calFs = fitSingleLineFs(`Calories  ${m.calories.display}`, iw - 2, Math.max(10.5, 17.5 * scale), 7.5, true);
  cy += calFs * 0.96;
  pushText(out, ix, cy, 'Calories', calFs * 0.88, true);
  pushText(out, rx - 1.5, cy, m.calories.display, calFs, true, '#000000', 'right');
  cy += Math.max(2.2, 3.2 * scale);

  // Medium bar
  const medH = Math.max(2.0, Math.min(4.5, 3.6 * scale));
  pushRect(out, ix, cy, iw, medH, '#000000');
  cy += medH + Math.max(1.5, 2 * scale);

  // % Daily Value* header
  const dvHdrFs = Math.max(4.5, 6.6 * scale);
  cy += dvHdrFs;
  pushText(out, rx, cy, '% Daily Value*', dvHdrFs, true, '#000000', 'right');
  cy += Math.max(1.8, 2.4 * scale);
  pushLine(out, ix, cy, rx, cy, 0.5);

  // Allocate exact remaining vertical space for 10 macros + thick bar + 4 micros + footnote
  const footReserve = Math.max(18, Math.min(34, h * 0.095));
  const availRowsH = (y + h - pad - footReserve) - cy - thickH - 3;
  const rowStep = availRowsH / 14;
  const rowFs = Math.max(4.4, Math.min(7.8, rowStep * 0.66));

  for (const row of MACRO_ROWS) {
    const e = m[row.key];
    const indPx = row.indent * Math.min(9, w * 0.045);
    const leftTxt = row.isAdded ? `Includes ${e.display} Added Sugars` : `${row.label} ${e.display}`;
    const dvTxt = e.dvDisplay;
    const dvW = dvTxt ? measureTextPt(dvTxt, rowFs, true) + 4 : 0;
    const fsUse = fitSingleLineFs(leftTxt, iw - indPx - dvW, rowFs, 3.8, row.bold);
    const baseline = cy + rowStep * 0.74;
    if (row.key === 'transFat') {
      pushRichText(out, ix + indPx, baseline, [
        { text: 'Trans', bold: false, italic: true },
        { text: ` Fat ${e.display}`, bold: false, italic: false }
      ], fsUse);
    } else {
      pushText(out, ix + indPx, baseline, leftTxt, fsUse, row.bold);
    }
    if (dvTxt) pushText(out, rx, baseline, dvTxt, rowFs, true, '#000000', 'right');
    cy += rowStep;
    if (row.key !== 'protein') {
      pushLine(out, ix + (row.indent === 2 ? indPx : 0), cy, rx, cy, 0.4);
    }
  }

  // Thick bar 2
  pushRect(out, ix, cy, iw, thickH, '#000000');
  cy += thickH + 1;

  for (let i = 0; i < MICRO_ROWS.length; i += 1) {
    const row = MICRO_ROWS[i];
    const e = m[row.key];
    const leftTxt = `${row.label} ${e.display}`;
    const dvTxt = e.dvDisplay;
    const dvW = measureTextPt(dvTxt, rowFs, false) + 4;
    const fsUse = fitSingleLineFs(leftTxt, iw - dvW, rowFs, 3.8, false);
    const baseline = cy + rowStep * 0.74;
    pushText(out, ix, baseline, leftTxt, fsUse, false);
    pushText(out, rx, baseline, dvTxt, rowFs, false, '#000000', 'right');
    cy += rowStep;
    if (i < MICRO_ROWS.length - 1) pushLine(out, ix, cy, rx, cy, 0.4);
  }

  pushLine(out, ix, cy + 0.6, rx, cy + 0.6, 0.5);
  const footTop = cy + 2.6;
  const footH = (y + h - pad) - footTop;
  const fitFoot = fitWrappedText(evalRes.footnote, iw, Math.max(10, footH), Math.max(4.4, 5.8 * scale), 3.4, false, 1.16);
  fitFoot.lines.forEach((ln, idx) => pushText(out, ix, footTop + fitFoot.fs + idx * fitFoot.lh, ln, fitFoot.fs, false));
}

export function renderDualColumnPanel(out, evalRes, x, y, w, h) {
  const pad = Math.max(3, Math.min(6, w * 0.024));
  const ix = x + pad;
  const iw = w - pad * 2;
  const rx = x + w - pad;
  pushRect(out, x, y, w, h, '#FFFFFF', '#000000', Math.max(0.8, Math.min(1.2, w * 0.0045)));

  const m1 = evalRes.perServing.map;
  const m2 = evalRes.perContainer.map;
  const scale = h / 380;
  let cy = y + pad * 0.6;

  // Column X geometry: Left nutrient col (~44%), Col 1 Per Serving (~28%), Col 2 Per Container (~28%)
  const col1X = ix + iw * 0.45;
  const col2X = ix + iw * 0.725;
  const colW = iw * 0.275;

  const titleFs = fitSingleLineFs('Nutrition Facts', iw, Math.min(19 * scale, w * 0.095), 7.5, true);
  cy += titleFs * 0.92;
  pushText(out, ix, cy, 'Nutrition Facts', titleFs, true);
  cy += Math.max(2, 2.8 * scale);
  pushLine(out, ix, cy, rx, cy, 0.5);

  const servFs = fitSingleLineFs(evalRes.servingsLine, iw, Math.max(5.2, 8.0 * scale), 4.4, false);
  cy += servFs * 1.12;
  pushText(out, ix, cy, evalRes.servingsLine, servFs, false);

  const ssFs = fitSingleLineFs(`Serving size   ${evalRes.servingSize}`, iw, Math.max(5.5, 8.6 * scale), 4.6, true);
  cy += ssFs * 1.2;
  pushText(out, ix, cy, 'Serving size', ssFs, true);
  pushText(out, rx, cy, evalRes.servingSize, ssFs, true, '#000000', 'right');
  cy += Math.max(2.2, 3.2 * scale);

  const thickH = Math.max(3.5, Math.min(7.5, 6.8 * scale));
  pushRect(out, ix, cy, iw, thickH, '#000000');
  cy += thickH + 1.5;

  // Dual-column Calories header + vertical dividers start here
  // Generous right padding on Per Serving col keeps right-aligned numerals clear of the center divider
  const vStartY = cy;
  const col1Right = col1X + colW - 8.5;
  const col2Right = rx - 3.5;
  const calHdrFs = Math.max(4.5, 6.2 * scale);
  cy += calHdrFs * 1.05;
  pushText(out, col1Right, cy, 'Per Serving', calHdrFs, true, '#000000', 'right');
  pushText(out, col2Right, cy, 'Per Container', calHdrFs, true, '#000000', 'right');

  const calFs = fitSingleLineFs(m2.calories.display, colW - 12, Math.max(9.5, 15.0 * scale), 6.8, true);
  cy += calFs * 0.96;
  pushText(out, ix, cy, 'Calories', Math.min(calFs * 0.88, fitSingleLineFs('Calories', col1X - ix - 4, calFs * 0.88, 6.5, true)), true);
  pushText(out, col1Right, cy, m1.calories.display, calFs, true, '#000000', 'right');
  pushText(out, col2Right, cy, m2.calories.display, calFs, true, '#000000', 'right');
  cy += Math.max(2.0, 2.8 * scale);

  const medH = Math.max(2.0, Math.min(4.0, 3.4 * scale));
  pushRect(out, ix, cy, iw, medH, '#000000');
  cy += medH + 1.5;

  const dvHdrFs = Math.max(4.4, 6.2 * scale);
  cy += dvHdrFs;
  pushText(out, col1Right, cy, '% DV*', dvHdrFs, true, '#000000', 'right');
  pushText(out, col2Right, cy, '% DV*', dvHdrFs, true, '#000000', 'right');
  cy += 2;
  pushLine(out, ix, cy, rx, cy, 0.5);

  const footReserve = Math.max(18, Math.min(34, h * 0.095));
  const availRowsH = (y + h - pad - footReserve) - cy - thickH - 3;
  const rowStep = availRowsH / 14;
  const rowFs = Math.max(4.1, Math.min(7.2, rowStep * 0.64));

  const drawDualCell = (cellX, cellW, valStr, dvStr, baseline, boldVal, rightPad) => {
    const innerPad = 3.5;
    const usableW = cellW - innerPad - rightPad;
    const amtMaxW = dvStr ? usableW * 0.56 : usableW;
    const amtFs = fitSingleLineFs(valStr, amtMaxW, rowFs, 3.4, boldVal);
    pushText(out, cellX + innerPad, baseline, valStr, amtFs, boldVal);
    if (dvStr) {
      const dvFs = fitSingleLineFs(dvStr, usableW * 0.40, rowFs, 3.4, true);
      pushText(out, cellX + cellW - rightPad, baseline, dvStr, dvFs, true, '#000000', 'right');
    }
  };

  for (const row of MACRO_ROWS) {
    const e1 = m1[row.key];
    const e2 = m2[row.key];
    const indPx = row.indent * Math.min(7, w * 0.025);
    const labelTxt = row.isAdded ? 'Incl. Added Sugars' : row.label;
    const lblFs = fitSingleLineFs(labelTxt, col1X - ix - indPx - 3, rowFs, 3.5, row.bold);
    const baseline = cy + rowStep * 0.74;
    if (row.key === 'transFat') {
      pushRichText(out, ix + indPx, baseline, [
        { text: 'Trans', bold: false, italic: true },
        { text: ' Fat', bold: false, italic: false }
      ], lblFs);
    } else {
      pushText(out, ix + indPx, baseline, labelTxt, lblFs, row.bold);
    }
    drawDualCell(col1X, colW, e1.display, e1.dvDisplay, baseline, false, 8.0);
    drawDualCell(col2X, colW, e2.display, e2.dvDisplay, baseline, false, 3.5);
    cy += rowStep;
    if (row.key !== 'protein') pushLine(out, ix, cy, rx, cy, 0.35);
  }

  pushRect(out, ix, cy, iw, thickH, '#000000');
  cy += thickH + 1;

  for (let i = 0; i < MICRO_ROWS.length; i += 1) {
    const row = MICRO_ROWS[i];
    const e1 = m1[row.key];
    const e2 = m2[row.key];
    const baseline = cy + rowStep * 0.74;
    const lblFs = fitSingleLineFs(row.label, col1X - ix - 3, rowFs, 3.5, false);
    pushText(out, ix, baseline, row.label, lblFs, false);
    drawDualCell(col1X, colW, e1.display, e1.dvDisplay, baseline, false, 8.0);
    drawDualCell(col2X, colW, e2.display, e2.dvDisplay, baseline, false, 3.5);
    cy += rowStep;
    if (i < MICRO_ROWS.length - 1) pushLine(out, ix, cy, rx, cy, 0.35);
  }

  // Draw crisp vertical column dividers
  pushLine(out, col1X, vStartY, col1X, cy, 0.55);
  pushLine(out, col2X, vStartY, col2X, cy, 0.55);

  pushLine(out, ix, cy + 0.6, rx, cy + 0.6, 0.5);
  const footTop = cy + 2.4;
  const footH = (y + h - pad) - footTop;
  const fitFoot = fitWrappedText(evalRes.footnote, iw, Math.max(10, footH), Math.max(4.2, 5.4 * scale), 3.3, false, 1.15);
  fitFoot.lines.forEach((ln, idx) => pushText(out, ix, footTop + fitFoot.fs + idx * fitFoot.lh, ln, fitFoot.fs, false));
}
