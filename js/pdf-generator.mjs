// Zero-dependency ISO 32000-1 Vector PDF 1.4 generator (exact US Letter 612x792 pt & 4x6 Thermal 288x432 pt)
import { fitWrappedText, measureTextPt } from './text-metrics.mjs';
import { renderSelectedFdaPanel } from './panel-tabular-linear.mjs';
import { computePackagedLabelLayout } from './label-layout.mjs';

function f(n) { return Number(n).toFixed(2); }

function hexToRgbOps(hex) {
  const clean = String(hex || '#000000').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

const WINANSI_MAP = {
  '\u03BC': 0xB5, // greek small mu μ -> WinAnsi micro µ
  '\u2122': 0x99, // trademark ™
  '\u2022': 0x95, // bullet •
  '\u2013': 0x96, // en dash –
  '\u2014': 0x97, // em dash —
  '\u2018': 0x91, // left single quote
  '\u2019': 0x92, // right single quote
  '\u201C': 0x93, // left double quote
  '\u201D': 0x94  // right double quote
};

export function normalizePdfText(str) {
  return String(str ?? '')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/…/g, '...');
}

export function encodePdfWinAnsi(str) {
  const norm = normalizePdfText(str);
  let out = '';
  for (const ch of norm) {
    const code = ch.charCodeAt(0);
    if (ch === '\\') out += '\\\\';
    else if (ch === '(') out += '\\(';
    else if (ch === ')') out += '\\)';
    else if (code >= 0x20 && code <= 0x7E) out += ch;
    else if (code >= 0xA0 && code <= 0xFF) out += String.fromCharCode(code);
    else if (Object.prototype.hasOwnProperty.call(WINANSI_MAP, ch)) {
      out += String.fromCharCode(WINANSI_MAP[ch]);
    } else {
      out += ' ';
    }
  }
  return out;
}

function pdfFontTag(bold, italic) {
  if (bold && italic) return 'F4';
  if (bold) return 'F2';
  if (italic) return 'F3';
  return 'F1';
}

function drawTextPdf(ops, x, topY, text, fs, bold, color, pageH, align = 'left', italic = false) {
  const display = normalizePdfText(text);
  const encoded = encodePdfWinAnsi(display);
  let tx = x;
  if (align === 'center') tx = x - measureTextPt(display, fs, bold) / 2;
  else if (align === 'right') tx = x - measureTextPt(display, fs, bold);
  ops.push(`BT /${pdfFontTag(bold, italic)} ${f(fs)} Tf ${hexToRgbOps(color)} rg ${f(tx)} ${f(pageH - topY)} Td (${encoded}) Tj ET`);
}

function drawRichTextPdf(ops, x, topY, spans, fs, color, pageH, align = 'left') {
  let totalW = 0;
  for (const sp of spans) totalW += measureTextPt(normalizePdfText(sp.text), fs, Boolean(sp.bold));
  let tx = x;
  if (align === 'center') tx = x - totalW / 2;
  else if (align === 'right') tx = x - totalW;
  const segs = [`BT ${hexToRgbOps(color)} rg ${f(tx)} ${f(pageH - topY)} Td`];
  for (const sp of spans) {
    const encoded = encodePdfWinAnsi(sp.text);
    segs.push(`/${pdfFontTag(Boolean(sp.bold), Boolean(sp.italic))} ${f(fs)} Tf (${encoded}) Tj`);
  }
  segs.push('ET');
  ops.push(segs.join(' '));
}

function drawLinePdf(ops, x1, topY1, x2, topY2, width, color, pageH) {
  ops.push(`q ${hexToRgbOps(color)} RG ${f(width)} w ${f(x1)} ${f(pageH - topY1)} m ${f(x2)} ${f(pageH - topY2)} l S Q`);
}

function drawRectPdf(ops, x, topY, w, h, { fill = '', stroke = '', strokeWidth = 0.8 } = {}, pageH) {
  const py = pageH - topY - h;
  ops.push('q');
  if (fill) ops.push(`${hexToRgbOps(fill)} rg`);
  if (stroke) ops.push(`${hexToRgbOps(stroke)} RG ${f(strokeWidth)} w`);
  ops.push(`${f(x)} ${f(py)} ${f(w)} ${f(h)} re ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`);
  ops.push('Q');
}

function drawCropMarks(ops, x, topY, w, h, pageH, len = 6, off = 2) {
  const corners = [
    [x - off - len, topY, x - off, topY], [x, topY - off - len, x, topY - off],
    [x + w + off, topY, x + w + off + len, topY], [x + w, topY - off - len, x + w, topY - off],
    [x - off - len, topY + h, x - off, topY + h], [x, topY + h + off, x, topY + h + off + len],
    [x + w + off, topY + h, x + w + off + len, topY + h], [x + w, topY + h + off, x + w, topY + h + off + len]
  ];
  for (const [x1, y1, x2, y2] of corners) drawLinePdf(ops, x1, y1, x2, y2, 0.35, '#9CA3AF', pageH);
}

function renderPrimitivesAt(ops, layout, ox, oy, pageH, drawOuterBox = true) {
  if (drawOuterBox && layout.box) {
    drawRectPdf(ops, ox + layout.box.x, oy + layout.box.y, layout.box.w, layout.box.h, { fill: '#FFFFFF', stroke: '#000000', strokeWidth: layout.box.border }, pageH);
  }
  for (const r of layout.rects) {
    drawRectPdf(ops, ox + r.x, oy + r.y, r.w, r.h, { fill: r.fill, stroke: r.stroke, strokeWidth: r.strokeWidth }, pageH);
  }
  for (const ln of layout.lines) {
    drawLinePdf(ops, ox + ln.x1, oy + ln.y1, ox + ln.x2, oy + ln.y2, ln.width, ln.color || '#000000', pageH);
  }
  for (const t of layout.texts) {
    if (Array.isArray(t.spans) && t.spans.length > 0) {
      drawRichTextPdf(ops, ox + t.x, oy + t.y, t.spans, t.fs, t.color || '#000000', pageH, t.align || 'left');
    } else {
      drawTextPdf(ops, ox + t.x, oy + t.y, t.text, t.fs, t.bold, t.color || '#000000', pageH, t.align || 'left', Boolean(t.italic));
    }
  }
}

function drawCalibrationRuler(ops, x, topY, pageH) {
  // Exact 6.000 inch = 432.00 pt bar with inch top ticks and 0-150 mm bottom ticks
  const rulerW = 432.0;
  const barY = topY + 12;
  drawLinePdf(ops, x, barY, x + rulerW, barY, 0.9, '#000000', pageH);
  for (let q = 0; q <= 24; q += 1) {
    const tx = x + q * 18;
    const h = q % 4 === 0 ? 9 : q % 2 === 0 ? 6 : 3.5;
    drawLinePdf(ops, tx, barY - h, tx, barY, q % 4 === 0 ? 0.8 : 0.45, '#000000', pageH);
    if (q % 4 === 0) drawTextPdf(ops, tx, barY - 10.5, `${q / 4} in`, 6.4, true, '#000000', pageH, 'center');
  }
  const ptPerMm = 72 / 25.4;
  for (let mm = 0; mm <= 150; mm += 5) {
    const tx = x + mm * ptPerMm;
    const h = mm % 10 === 0 ? 6.5 : 3.5;
    drawLinePdf(ops, tx, barY, tx, barY + h, mm % 10 === 0 ? 0.65 : 0.35, '#4B5563', pageH);
    if (mm % 20 === 0 || mm === 150) {
      drawTextPdf(ops, tx, barY + 13, `${mm}${mm === 150 ? ' mm' : ''}`, 5.5, false, '#4B5563', pageH, 'center');
    }
  }
}

function assemblePdfDocument(pages) {
  const objects = [];
  const addObj = (body) => { objects.push(body); return objects.length; };
  const catalogId = addObj('');
  const pagesId = addObj('');
  const f1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const f3Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
  const f4Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique /Encoding /WinAnsiEncoding >>');

  const pageIds = [];
  for (const pg of pages) {
    const stream = pg.ops.join('\n') + '\n';
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
    const pid = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pg.w} ${pg.h}] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R /F3 ${f3Id} 0 R /F4 ${f4Id} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pid);
  }
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks = ['%PDF-1.4\n'];
  const offsets = [0];
  let byteLen = chunks[0].length;
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(byteLen);
    const block = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    chunks.push(block);
    byteLen += block.length;
  }
  const xrefPos = byteLen;
  chunks.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= objects.length; i += 1) {
    chunks.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const text = chunks.join('');
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}

export function buildUsLetterProofPdf(state, evalRes, proofSpec) {
  const W = proofSpec.pageWidthPt;
  const H = proofSpec.pageHeightPt;
  const ops = [];
  const fmtLabels = {
    'standard-vertical': 'Standard Vertical (21 CFR 101.9)',
    'dual-column': 'Dual-Column Per Serving & Per Container',
    'tabular-horizontal': 'Tabular Horizontal (21 CFR 101.9(j)(13))',
    'linear-string': 'Linear String Small Package Format'
  };

  drawTextPdf(ops, 36, 30, `NutriLabel Local - US FDA Nutrition Facts Calibration Proof`, 10.2, true, '#000000', H);
  const subTxt = `${state.productName || 'Untitled Product'}${state.netWeight ? ` (${state.netWeight})` : ''} | Print at 100% Actual Size`;
  const subFit = fitWrappedText(subTxt, 390, 20, 7.4, 5.2, false, 1.15);
  subFit.lines.forEach((ln, i) => drawTextPdf(ops, 36, 42 + i * subFit.lh, ln, subFit.fs, false, '#374151', H));

  drawTextPdf(ops, W - 36, 30, fmtLabels[evalRes.format] || evalRes.format, 7.6, true, '#14532D', H, 'right');
  drawTextPdf(ops, W - 36, 42, 'US Letter (612 x 792 pt)', 7.0, false, '#4B5563', H, 'right');
  drawLinePdf(ops, 36, 56, W - 36, 56, 0.8, '#000000', H);

  drawTextPdf(ops, 36, 67, 'Calibration Check: Verify the 0-6 in (152.4 mm) ruler below against a physical ruler before production printing.', 6.6, false, '#374151', H);
  drawCalibrationRuler(ops, 90, 74, H);

  // Full-size FDA Nutrition Facts panel centered with crop marks
  const slot = proofSpec.panelSlots[evalRes.format] || proofSpec.panelSlots['standard-vertical'];
  const panelX = (W - slot.widthPt) / 2;
  const panelY = 126;
  const panelLayout = { rects: [], lines: [], texts: [] };
  renderSelectedFdaPanel(panelLayout, evalRes, evalRes.format, 0, 0, slot.widthPt, slot.heightPt);
  renderPrimitivesAt(ops, panelLayout, panelX, panelY, H, false);
  drawCropMarks(ops, panelX, panelY, slot.widthPt, slot.heightPt, H, 7, 3);

  // Ingredients & FASTER Act 9-Allergen Proof Block underneath panel
  const blockY = panelY + slot.heightPt + 24;
  const blockW = W - 72;
  const blockH = Math.min(186, H - 52 - blockY);
  drawRectPdf(ops, 36, blockY, blockW, blockH, { fill: '#FFFFFF', stroke: '#000000', strokeWidth: 0.75 }, H);

  let cy = blockY + 14;
  drawTextPdf(ops, 46, cy, 'INGREDIENTS & FASTER ACT 9-ALLERGEN DECLARATION PROOF', 7.6, true, '#14532D', H);
  cy += 5;
  drawLinePdf(ops, 46, cy, W - 46, cy, 0.45, '#9CA3AF', H);
  cy += 6;

  const ingMaxH = Math.max(36, blockH - 68);
  const ingFit = fitWrappedText(`INGREDIENTS: ${(state.ingredients || 'Not specified.').trim()}`, blockW - 20, ingMaxH, 7.6, 4.2, false, 1.18);
  const maxIngLines = ingFit.overflowed ? Math.max(0, Math.floor((ingMaxH + 0.25) / ingFit.lh)) : ingFit.lines.length;
  for (let i = 0; i < Math.min(maxIngLines, ingFit.lines.length); i += 1) {
    drawTextPdf(ops, 46, cy + ingFit.fs + i * ingFit.lh, ingFit.lines[i], ingFit.fs, false, '#000000', H);
  }
  cy += Math.min(ingMaxH, ingFit.totalH) + 8;

  const containsStr = evalRes.allergens.detected.length > 0
    ? evalRes.allergens.containsStatement.toUpperCase()
    : 'CONTAINS: NONE OF THE 9 US MAJOR FOOD ALLERGENS DETECTED.';
  const algFit = fitWrappedText(containsStr, blockW - 32, 32, 8.2, 5.2, true, 1.2);
  const algBoxH = Math.min(34, algFit.totalH + 10);
  drawRectPdf(ops, 46, cy, blockW - 20, algBoxH, { fill: '#F8FAFC', stroke: '#000000', strokeWidth: 0.9 }, H);
  algFit.lines.forEach((ln, i) => drawTextPdf(ops, 52, cy + 5 + algFit.fs + i * algFit.lh, ln, algFit.fs, true, '#000000', H));
  cy += algBoxH + 8;

  const ed5Terms = evalRes.allergens.edition5ExcludedTerms || (evalRes.allergens.hasCoconutExcluded ? ['Coconut'] : []);
  if (ed5Terms.length > 0) {
    drawTextPdf(ops, 46, cy + 6, `Note: ${ed5Terms.join(', ')} excluded from Tree Nuts per FDA January 6, 2025 Final Guidance (Edition 5).`, 6.4, false, '#374151', H);
    cy += 11;
  }

  const distLine = [state.distributorName, state.distributorAddress].filter(Boolean).join(' | ');
  if (distLine) {
    const dFit = fitWrappedText(`Manufactured / Distributed by: ${distLine}`, blockW - 20, 22, 7.2, 4.8, false, 1.15);
    dFit.lines.forEach((ln, i) => drawTextPdf(ops, 46, cy + dFit.fs + i * dFit.lh, ln, dFit.fs, false, '#111827', H));
  }

  // Footer disclaimer safely inside bottom margin
  drawLinePdf(ops, 36, H - 36, W - 36, H - 36, 0.5, '#9CA3AF', H);
  drawTextPdf(ops, W / 2, H - 23, evalRes.disclaimer, 6.8, false, '#374151', H, 'center');
  return assemblePdfDocument([{ w: W, h: H, ops }]);
}

export function buildAveryBatchPdf(items, templateSpec, disclaimer) {
  const W = templateSpec.pageWidthPt;
  const H = templateSpec.pageHeightPt;
  const perPage = templateSpec.perPage;
  const totalPages = Math.max(1, Math.ceil(items.length / perPage));
  const pages = [];

  for (let p = 0; p < totalPages; p += 1) {
    const ops = [];
    const slice = items.slice(p * perPage, (p + 1) * perPage);
    drawTextPdf(ops, templateSpec.marginLeftPt, 20, `NutriLabel Local - ${templateSpec.name} | Print 100% Actual Size | Page ${p + 1}/${totalPages}`, 7.0, true, '#374151', H);
    drawTextPdf(ops, W - templateSpec.marginLeftPt, 20, `Labels ${p * perPage + 1}-${p * perPage + slice.length} of ${items.length}`, 6.8, false, '#4B5563', H, 'right');

    slice.forEach((item, idx) => {
      const col = idx % templateSpec.cols;
      const row = Math.floor(idx / templateSpec.cols);
      const x = templateSpec.marginLeftPt + col * templateSpec.hPitchPt;
      const y = templateSpec.marginTopPt + row * templateSpec.vPitchPt;
      const layout = computePackagedLabelLayout(item.state, item.evalRes, {
        widthPt: templateSpec.labelWidthPt,
        heightPt: templateSpec.labelHeightPt,
        includeDisclaimer: false
      });
      renderPrimitivesAt(ops, layout, x, y, H, true);
    });

    drawTextPdf(ops, W / 2, H - 14, disclaimer, 6.2, false, '#374151', H, 'center');
    pages.push({ w: W, h: H, ops });
  }
  return assemblePdfDocument(pages);
}

export function buildThermal4x6BatchPdf(items, thermalSpec) {
  const W = thermalSpec.pageWidthPt;
  const H = thermalSpec.pageHeightPt;
  const m = thermalSpec.quietMarginPt;
  const pages = items.map((item) => {
    const ops = [];
    const layout = computePackagedLabelLayout(item.state, item.evalRes, {
      widthPt: thermalSpec.labelWidthPt,
      heightPt: thermalSpec.labelHeightPt,
      includeDisclaimer: true
    });
    renderPrimitivesAt(ops, layout, m, m, H, true);
    return { w: W, h: H, ops };
  });
  return assemblePdfDocument(pages);
}
