// Complete packaging label composer (Workbench SVG/PNG, Avery 5163 4x2, Avery 5164 4x3.33, 4x6 Thermal Roll)
import { fitSingleLineFs, fitWrappedText, measureTextPt, pushLine, pushRect, pushText } from './text-metrics.mjs';
import { renderSelectedFdaPanel } from './panel-tabular-linear.mjs';

function recordOverflow(out, section) {
  if (!out.overflowWarnings) out.overflowWarnings = [];
  const msg = `${section} exceeds available box height at minimum readable font size (no silent truncation applied — switch to a larger label format/template or shorten copy).`;
  if (!out.overflowWarnings.includes(msg)) out.overflowWarnings.push(msg);
}

export function checkTemplateCompatibility(format, templateId) {
  if (format === 'dual-column' && templateId === 'avery-5163') {
    return {
      compatible: false,
      reason: 'Dual-Column (14 rows x 2 columns) cannot fit legibly inside Avery 5163 (4" x 2"). Switch to Avery 5164 (4" x 3.33") or 4" x 6" Thermal Roll.'
    };
  }
  return { compatible: true, reason: '' };
}

function drawLinesWithinBox(out, fit, maxH, x, startY, bold, color = '#000000') {
  const maxLines = fit.overflowed ? Math.max(0, Math.floor((maxH + 0.25) / fit.lh)) : fit.lines.length;
  const count = Math.min(maxLines, fit.lines.length);
  for (let i = 0; i < count; i += 1) {
    pushText(out, x, startY + fit.fs + i * fit.lh, fit.lines[i], fit.fs, bold, color);
  }
}

function drawPackagingMetaBlock(out, state, evalRes, x, y, w, h, { compact = false, includeDisclaimer = false } = {}) {
  const rx = x + w;
  let cy = y;
  const discH = includeDisclaimer ? (compact ? 11 : 15) : 0;
  const distText = [state.distributorName, state.distributorAddress].filter(Boolean).join(' · ');
  const distH = distText ? (compact ? 12 : 16) : 0;
  const contentBottom = y + h - discH - distH;

  // Product Name (auto-fit, supports >=80 chars with zero truncation)
  const nameText = (state.productName || 'Untitled Food Product').trim();
  const maxNameH = Math.max(14, (contentBottom - cy) * (compact ? 0.30 : 0.24));
  const nameFit = fitWrappedText(nameText, w, maxNameH, compact ? 8.2 : 10.2, 4.4, true, 1.15);
  if (nameFit.overflowed) recordOverflow(out, 'Product Name');
  drawLinesWithinBox(out, nameFit, maxNameH, x, cy, true, '#000000');
  cy += Math.min(maxNameH, nameFit.totalH) + 1.5;

  if (state.netWeight) {
    const nwFs = fitSingleLineFs(state.netWeight, w, compact ? 6.2 : 7.4, 4.2, false);
    cy += nwFs;
    pushText(out, x, cy, state.netWeight, nwFs, false, '#374151');
    cy += 2;
  }
  pushLine(out, x, cy, rx, cy, 0.5, '#111827');
  cy += 3;

  // Allergen Box reserved height (high-contrast monochrome-safe)
  const containsStr = evalRes.allergens.detected.length > 0
    ? evalRes.allergens.containsStatement.toUpperCase()
    : 'CONTAINS: NO MAJOR US ALLERGENS DETECTED.';
  const algMaxH = Math.max(14, (contentBottom - cy) * 0.34);
  const algFit = fitWrappedText(containsStr, w - 8, algMaxH - 5, compact ? 6.4 : 7.4, 3.8, true, 1.15);
  if (algFit.overflowed) recordOverflow(out, 'Allergen Statement');
  const algBoxH = Math.min(algMaxH, algFit.totalH + 6);

  // Ingredients fill the space between divider and allergen box (strictly clipped so it never overwrites CONTAINS box)
  const ingAvailH = Math.max(12, contentBottom - cy - algBoxH - 4);
  const ingStr = `INGREDIENTS: ${(state.ingredients || 'Not specified.').trim()}`;
  const ingFit = fitWrappedText(ingStr, w, ingAvailH, compact ? 6.0 : 7.0, 4.0, false, 1.16);
  if (ingFit.overflowed) recordOverflow(out, 'Ingredients Statement');
  drawLinesWithinBox(out, ingFit, ingAvailH, x, cy, false, '#111827');
  cy += Math.min(ingAvailH, ingFit.totalH) + 3;

  // Allergen Statement Box
  const hasAlg = evalRes.allergens.detected.length > 0;
  pushRect(out, x, cy, w, algBoxH, hasAlg ? '#FFFFFF' : '#F8FAFC', '#000000', hasAlg ? 1.0 : 0.5);
  drawLinesWithinBox(out, algFit, algBoxH - 4, x + 4, cy + 3, true, '#000000');

  // Distributor US Address pinned cleanly near bottom
  let by = contentBottom + 2;
  if (distText) {
    const distFit = fitWrappedText(`Distributed by: ${distText}`, w, distH, compact ? 5.4 : 6.4, 3.4, false, 1.12);
    if (distFit.overflowed) recordOverflow(out, 'Distributor Address');
    drawLinesWithinBox(out, distFit, distH, x, by, false, '#1F2937');
    by += distH;
  }
  if (includeDisclaimer) {
    const discFit = fitWrappedText(evalRes.disclaimer, w, discH, compact ? 4.4 : 5.2, 3.2, false, 1.1);
    drawLinesWithinBox(out, discFit, discH, x, by, false, '#4B5563');
  }
}

export function computePackagedLabelLayout(state, evalRes, { widthPt, heightPt, includeDisclaimer = true } = {}) {
  const out = {
    box: { x: 0, y: 0, w: widthPt, h: heightPt, border: 0.9 },
    rects: [],
    lines: [],
    texts: [],
    overflowWarnings: []
  };
  const pad = Math.max(4, Math.min(8, Math.min(widthPt, heightPt) * 0.032));
  const ix = pad;
  const iy = pad;
  const iw = widthPt - pad * 2;
  const ih = heightPt - pad * 2;
  const fmt = evalRes.format;

  // Case 1: Avery 5163 (4" x 2" = 288 x 144 pt, wide & short)
  if (widthPt >= 250 && heightPt <= 160) {
    const compat = checkTemplateCompatibility(fmt, 'avery-5163');
    if (!compat.compatible) {
      out.overflowWarnings.push(compat.reason);
      pushRect(out, ix, iy, iw, ih, '#FEF2F2', '#B91C1C', 0.9);
      const noticeFit = fitWrappedText(`INCOMPATIBLE TEMPLATE (Avery 5163 4" x 2"): ${compat.reason}`, iw - 14, ih - 14, 8.0, 5.0, true, 1.25);
      drawLinesWithinBox(out, noticeFit, ih - 14, ix + 7, iy + 10, true, '#B91C1C');
      return out;
    }

    // Standard-Vertical, Tabular-Horizontal & Linear-String ALL use full-width top Nutrition panel + bottom meta strip
    const hdrMaxH = 12;
    const nameStr = state.netWeight ? `${state.productName || 'Untitled'} | ${state.netWeight}` : (state.productName || 'Untitled');
    const nameFit = fitWrappedText(nameStr, iw, hdrMaxH, 7.2, 4.4, true, 1.08);
    if (nameFit.overflowed) recordOverflow(out, 'Product Name');
    drawLinesWithinBox(out, nameFit, hdrMaxH, ix, iy, true, '#000000');

    const panelY = iy + Math.min(hdrMaxH, nameFit.totalH) + 1.5;
    const panelFmt = fmt === 'linear-string' ? 'linear-string' : 'tabular-horizontal';
    const panelH = panelFmt === 'linear-string' ? 56 : 78;
    renderSelectedFdaPanel(out, evalRes, panelFmt, ix, panelY, iw, panelH);

    const metaY = panelY + panelH + 2.5;
    const metaBottom = iy + ih;
    const distStr = [state.distributorName, state.distributorAddress].filter(Boolean).join(', ');
    const distH = distStr ? 6.2 : 0;
    const contentBottom = metaBottom - distH;

    const containsStr = evalRes.allergens.detected.length > 0
      ? evalRes.allergens.containsStatement.toUpperCase()
      : 'CONTAINS: NO MAJOR US ALLERGENS DETECTED.';
    const algMaxH = Math.max(9.5, (contentBottom - metaY) * 0.36);
    const algFit = fitWrappedText(containsStr, iw - 6, algMaxH - 3, 5.2, 4.0, true, 1.12);
    if (algFit.overflowed) recordOverflow(out, 'Allergen Statement');
    const algBoxH = Math.min(algMaxH, algFit.totalH + 3.5);

    const ingAvailH = Math.max(8, contentBottom - metaY - algBoxH - 2.0);
    const ingStr = `INGREDIENTS: ${(state.ingredients || 'Not specified.').trim()}`;
    // 21 CFR 101.2(c) minimum readable print size (4.5pt = 1/16 in) for statutory ingredient statement
    const ingFit = fitWrappedText(ingStr, iw, ingAvailH, 5.2, 4.5, false, 1.14);
    if (ingFit.overflowed) recordOverflow(out, 'Ingredients Statement');
    drawLinesWithinBox(out, ingFit, ingAvailH, ix, metaY, false, '#111827');

    const algY = metaY + Math.min(ingAvailH, ingFit.totalH) + 1.5;
    const hasAlg = evalRes.allergens.detected.length > 0;
    pushRect(out, ix, algY, iw, algBoxH, hasAlg ? '#FFFFFF' : '#F8FAFC', '#000000', hasAlg ? 0.85 : 0.45);
    drawLinesWithinBox(out, algFit, algBoxH - 2, ix + 3, algY + 1.5, true, '#000000');

    if (distStr) {
      const distLine = `Dist. by: ${distStr}`;
      const distFs = fitSingleLineFs(distLine, iw, 4.6, 3.4, false);
      if (measureTextPt(distLine, distFs, false) > iw + 1.5) recordOverflow(out, 'Distributor Address');
      pushText(out, ix, metaBottom - 1.0, distLine, distFs, false, '#1F2937');
    }
    return out;
  }

  // Case 2: Avery 5164 (4" x 3.333" = 288 x 240 pt) or wide horizontal card
  if (widthPt > heightPt) {
    if (fmt === 'tabular-horizontal' || fmt === 'linear-string') {
      const panelH = fmt === 'linear-string' ? ih * 0.44 : ih * 0.54;
      const metaH = ih - panelH - 5;
      renderSelectedFdaPanel(out, evalRes, fmt, ix, iy, iw, panelH);
      drawPackagingMetaBlock(out, state, evalRes, ix, iy + panelH + 5, iw, metaH, { compact: true, includeDisclaimer });
      return out;
    }
    const panelW = fmt === 'dual-column' ? iw * 0.58 : iw * 0.50;
    const metaX = ix + panelW + 7;
    const metaW = iw - panelW - 7;
    renderSelectedFdaPanel(out, evalRes, fmt, ix, iy, panelW, ih);
    drawPackagingMetaBlock(out, state, evalRes, metaX, iy, metaW, ih, { compact: true, includeDisclaimer });
    return out;
  }

  // Case 3: Portrait 4" x 6" Thermal Roll (270 x 414 pt) or Workbench Vertical Card
  const topTitleH = 30;
  const nameFit = fitWrappedText(state.productName || 'Untitled Food Product', iw, 22, 10.5, 5.2, true, 1.12);
  if (nameFit.overflowed) recordOverflow(out, 'Product Name');
  drawLinesWithinBox(out, nameFit, 22, ix, iy, true, '#000000');
  let cy = iy + Math.min(22, nameFit.totalH) + 1.5;
  if (state.netWeight) {
    const nwFs = fitSingleLineFs(state.netWeight, iw, 7.6, 5.0, false);
    cy += nwFs;
    pushText(out, ix, cy, state.netWeight, nwFs, false, '#374151');
    cy += 3;
  } else {
    cy = Math.max(cy, iy + topTitleH * 0.6);
  }

  const metaReserve = fmt === 'linear-string' ? ih * 0.48 : fmt === 'tabular-horizontal' ? ih * 0.44 : ih * 0.27;
  const panelH = Math.max(96, (iy + ih) - cy - metaReserve - 5);
  renderSelectedFdaPanel(out, evalRes, fmt, ix, cy, iw, panelH);

  const metaY = cy + panelH + 5;
  const metaH = (iy + ih) - metaY;
  // Draw Ingredients + Allergen + Distributor + Disclaimer cleanly underneath (strictly clipped against CONTAINS box)
  const discH = includeDisclaimer ? 13 : 0;
  const distText = [state.distributorName, state.distributorAddress].filter(Boolean).join(' · ');
  const distH = distText ? 14 : 0;
  const contentBottom = metaY + metaH - discH - distH;

  const containsStr = evalRes.allergens.detected.length > 0
    ? evalRes.allergens.containsStatement.toUpperCase()
    : 'CONTAINS: NO MAJOR US ALLERGENS DETECTED.';
  const algMaxH = Math.max(16, (contentBottom - metaY) * 0.36);
  const algFit = fitWrappedText(containsStr, iw - 8, algMaxH - 5, 7.4, 4.2, true, 1.15);
  if (algFit.overflowed) recordOverflow(out, 'Allergen Statement');
  const algBoxH = Math.min(algMaxH, algFit.totalH + 6);

  const ingAvailH = Math.max(14, contentBottom - metaY - algBoxH - 4);
  const ingFit = fitWrappedText(`INGREDIENTS: ${(state.ingredients || 'Not specified.').trim()}`, iw, ingAvailH, 7.0, 4.2, false, 1.15);
  if (ingFit.overflowed) recordOverflow(out, 'Ingredients Statement');
  drawLinesWithinBox(out, ingFit, ingAvailH, ix, metaY, false, '#000000');

  const algY = metaY + Math.min(ingAvailH, ingFit.totalH) + 3;
  pushRect(out, ix, algY, iw, algBoxH, '#FFFFFF', '#000000', evalRes.allergens.detected.length > 0 ? 1.1 : 0.5);
  drawLinesWithinBox(out, algFit, algBoxH - 4, ix + 4, algY + 3, true, '#000000');

  let by = contentBottom + 2;
  if (distText) {
    const distFit = fitWrappedText(`Distributed by: ${distText}`, iw, distH, 6.2, 3.8, false, 1.12);
    if (distFit.overflowed) recordOverflow(out, 'Distributor Address');
    drawLinesWithinBox(out, distFit, distH, ix, by, false, '#1F2937');
    by += distH;
  }
  if (includeDisclaimer) {
    const discFit = fitWrappedText(evalRes.disclaimer, iw, discH, 5.0, 3.4, false, 1.1);
    drawLinesWithinBox(out, discFit, discH, ix, by, false, '#4B5563');
  }
  return out;
}
