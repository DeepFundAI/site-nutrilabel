// Batch CSV Studio controller for /batch-csv/ (#1305 Header Isolation + Fatal BLOCKED Gate + Dirty-State Lock)
import { FDA_DV, FDA_ALLERGENS, US_TEMPLATES, CSV_SAMPLES } from './data-bundle.mjs';
import { MANDATORY_DISCLAIMER } from './fda-engine.mjs';
import { parseBatchCsv, mergeSharedHeaderItems, buildSafeCsvTemplate, validateSharedHeader } from './csv-batch.mjs';
import { computePackagedLabelLayout, checkTemplateCompatibility } from './label-layout.mjs';
import { renderLayoutToSvg } from './label-svg-renderer.mjs';
import { buildAveryBatchPdf, buildThermal4x6BatchPdf } from './pdf-generator.mjs';
import { downloadCsvText, downloadPdfBytes } from './export-utils.mjs';

const $ = (id) => document.getElementById(id);

let parsedResult = { status: 'BLOCKED', fatalErrors: [], rows: [], totalCopies: 0 };
let isDirty = false;
let currentSampleId = CSV_SAMPLES.samples[0].id;
let templateAudit = { 'avery-5163': [], 'avery-5164': [], 'thermal-4x6': [] };

function getSharedHeader() {
  return {
    brandName: $('inp-shared-brand').value,
    distributorName: $('inp-shared-dist').value,
    distributorAddress: $('inp-shared-addr').value
  };
}

function setExportButtonsDisabled(disabled) {
  $('btn-batch-5163').disabled = disabled;
  $('btn-batch-5164').disabled = disabled;
  $('btn-batch-4x6').disabled = disabled;
}

function setBanner(msg, cls = '') {
  const b = $('batch-state-banner');
  b.textContent = msg;
  b.className = `status-line mt-10${cls ? ` ${cls}` : ''}`;
}

function setExportStatus(msg, cls = '') {
  const el = $('batch-export-status');
  el.textContent = msg;
  el.className = `status-line mt-10${cls ? ` ${cls}` : ''}`;
}

function clearRenderedOutputs(
  blockedMsg = 'No valid parsed labels to preview.',
  heading = 'BLOCKED — Preview Cleared & Exports Hard-Locked',
  badgeText = '0 labels'
) {
  $('batch-table-body').textContent = '';
  const box = $('batch-first-preview');
  box.textContent = '';
  const blockCard = document.createElement('div');
  blockCard.className = 'blocked-stage';
  const title = document.createElement('strong');
  title.textContent = heading;
  blockCard.appendChild(title);
  const p = document.createElement('p');
  p.textContent = blockedMsg;
  blockCard.appendChild(p);
  box.appendChild(blockCard);
  $('batch-count-badge').textContent = badgeText;
}

function auditAllTemplates(rows, shared) {
  const report = { 'avery-5163': [], 'avery-5164': [], 'thermal-4x6': [] };
  const specs = {
    'avery-5163': US_TEMPLATES.templates.find((t) => t.id === 'avery-5163'),
    'avery-5164': US_TEMPLATES.templates.find((t) => t.id === 'avery-5164'),
    'thermal-4x6': US_TEMPLATES.templates.find((t) => t.id === 'thermal-4x6')
  };
  for (const row of rows) {
    const item = mergeSharedHeaderItems([row], shared, FDA_DV, FDA_ALLERGENS)[0];
    for (const [tplId, spec] of Object.entries(specs)) {
      const compat = checkTemplateCompatibility(item.evalRes.format, tplId);
      if (!compat.compatible) {
        report[tplId].push(`Row ${row.rowNum} (${item.state.productName}): ${compat.reason}`);
        continue;
      }
      const layout = computePackagedLabelLayout(item.state, item.evalRes, {
        widthPt: spec.labelWidthPt,
        heightPt: spec.labelHeightPt,
        includeDisclaimer: tplId === 'thermal-4x6'
      });
      if (layout.overflowWarnings.length > 0) {
        report[tplId].push(`Row ${row.rowNum} (${item.state.productName}): ${layout.overflowWarnings[0]}`);
      }
    }
  }
  return report;
}

// Live-merges shared header onto parsedResult.rows WITHOUT clearing or re-parsing CSV rows (#1305)
function refreshMergedView() {
  if (isDirty) {
    setExportButtonsDisabled(true);
    return;
  }
  if (parsedResult.status !== 'READY' || parsedResult.rows.length === 0) {
    templateAudit = { 'avery-5163': [], 'avery-5164': [], 'thermal-4x6': [] };
    clearRenderedOutputs(parsedResult.fatalErrors[0] || 'Resolve fatal CSV errors and re-parse.');
    setExportButtonsDisabled(true);
    return;
  }

  const shared = getSharedHeader();
  const hdrCheck = validateSharedHeader(shared);
  const errList = $('batch-error-list');
  errList.textContent = '';

  if (!hdrCheck.valid) {
    templateAudit = { 'avery-5163': [], 'avery-5164': [], 'thermal-4x6': [] };
    setBanner(`BLOCKED: Shared Header exceeds field limit (${hdrCheck.errors.length} error${hdrCheck.errors.length === 1 ? '' : 's'}). Shorten Brand/Distributor/Address to unlock exports.`, 'danger-banner');
    for (const err of hdrCheck.errors) {
      const li = document.createElement('li');
      li.className = 'alert-danger';
      li.textContent = err;
      errList.appendChild(li);
    }
    clearRenderedOutputs(hdrCheck.errors[0]);
    setExportButtonsDisabled(true);
    setExportStatus('Exports hard-locked (BLOCKED). Shorten over-limit shared header fields.', 'danger-banner');
    return;
  }

  const mergedItems = mergeSharedHeaderItems(parsedResult.rows, shared, FDA_DV, FDA_ALLERGENS);
  $('batch-count-badge').textContent = `${parsedResult.rows.length} SKUs / ${mergedItems.length} labels`;

  const tbody = $('batch-table-body');
  tbody.textContent = '';

  for (const row of parsedResult.rows) {
    const sampleMerged = mergeSharedHeaderItems([row], shared, FDA_DV, FDA_ALLERGENS)[0];
    const tr = document.createElement('tr');
    const algNames = sampleMerged.evalRes.allergens.detected.map((d) => d.displayLabel).join(', ') || 'None';
    const dist = [sampleMerged.state.distributorName, sampleMerged.state.distributorAddress].filter(Boolean).join(' · ') || '-';
    const cols = [
      String(row.rowNum),
      sampleMerged.state.productName,
      sampleMerged.state.format,
      `${sampleMerged.evalRes.perServing.map.calories.display} kcal`,
      algNames,
      String(row.copies),
      dist
    ];
    for (const c of cols) {
      const td = document.createElement('td');
      td.textContent = c;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }

  // Per-template real physical dimension compatibility & overflow audit (5163, 5164, 4x6)
  templateAudit = auditAllTemplates(parsedResult.rows, shared);
  const lock5163 = templateAudit['avery-5163'].length > 0;
  const lock5164 = templateAudit['avery-5164'].length > 0;
  const lock4x6 = templateAudit['thermal-4x6'].length > 0;

  $('btn-batch-5163').disabled = isDirty || lock5163;
  $('btn-batch-5164').disabled = isDirty || lock5164;
  $('btn-batch-4x6').disabled = isDirty || lock4x6;

  // Render first merged label SVG preview using the smallest compatible template size
  const first = mergedItems[0];
  const previewDims = !lock5163
    ? { widthPt: 288, heightPt: 144, includeDisclaimer: false }
    : !lock5164
      ? { widthPt: 288, heightPt: 240, includeDisclaimer: false }
      : { widthPt: 270, heightPt: 414, includeDisclaimer: true };
  const layout = computePackagedLabelLayout(first.state, first.evalRes, previewDims);
  $('batch-first-preview').innerHTML = renderLayoutToSvg(layout, { ariaLabel: `Preview ${first.state.productName}` });

  const tplMeta = [
    { id: 'avery-5163', label: 'Avery 5163 (4" x 2")', hint: 'Switch to Avery 5164 (4" x 3.33") or 4" x 6" Thermal Roll.' },
    { id: 'avery-5164', label: 'Avery 5164 (4" x 3.33")', hint: 'Switch to 4" x 6" Thermal Roll or shorten ingredients copy.' },
    { id: 'thermal-4x6', label: '4" x 6" Thermal Roll', hint: 'Shorten ingredients/address copy to fit 4" x 6" printable height.' }
  ];
  const lockedNames = [];
  for (const tm of tplMeta) {
    const issues = templateAudit[tm.id];
    if (issues.length > 0) {
      lockedNames.push(tm.label);
      const summaryLi = document.createElement('li');
      summaryLi.className = 'alert-danger';
      summaryLi.textContent = `${tm.label} Export LOCKED (${issues.length} row${issues.length === 1 ? '' : 's'}): ${tm.hint}`;
      errList.appendChild(summaryLi);
      for (const detail of issues.slice(0, 6)) {
        const dLi = document.createElement('li');
        dLi.className = 'alert-warn';
        dLi.textContent = detail;
        errList.appendChild(dLi);
      }
    }
  }

  const readyTemplates = tplMeta.filter((tm) => templateAudit[tm.id].length === 0).map((tm) => tm.label);
  if (lockedNames.length === 0) {
    setBanner(`READY: Validated ${parsedResult.rows.length} SKU row${parsedResult.rows.length === 1 ? '' : 's'} (${parsedResult.totalCopies} total labels). Shared Brand/Address edits merge live without resetting queue.`);
    setExportStatus('Ready for instant client-side Avery 5163, Avery 5164 & 4"x6" Thermal Roll PDF export.');
  } else if (readyTemplates.length > 0) {
    setBanner(`READY WITH TEMPLATE GUARD: ${lockedNames.join(', ')} locked due to physical size/format limits. Use ${readyTemplates.join(' or ')}.`, 'warn-banner');
    setExportStatus(`Available templates: ${readyTemplates.join(', ')}. Locked: ${lockedNames.join(', ')}.`, 'warn-banner');
  } else {
    setBanner('BLOCKED: All 3 label templates overflow at minimum readable font size. Shorten ingredients/copy and re-parse.', 'danger-banner');
    setExportStatus('All 3 PDF exports locked due to physical label overflow.', 'danger-banner');
  }
}

function runParseCsv() {
  isDirty = false;
  const errList = $('batch-error-list');
  errList.textContent = '';

  const res = parseBatchCsv($('csv-textarea').value, FDA_DV, FDA_ALLERGENS);
  parsedResult = res;

  if (res.status !== 'READY') {
    setBanner(`BLOCKED: Validation failed (${res.fatalErrors.length} fatal error${res.fatalErrors.length === 1 ? '' : 's'}). Fix CSV and re-parse to unlock PDF export.`, 'danger-banner');
    for (const err of res.fatalErrors.slice(0, 20)) {
      const li = document.createElement('li');
      li.className = 'alert-danger';
      li.textContent = err;
      errList.appendChild(li);
    }
    clearRenderedOutputs();
    setExportButtonsDisabled(true);
    setExportStatus('Exports hard-locked (BLOCKED). Resolve all fatal CSV errors first.', 'danger-banner');
    return;
  }

  setBanner(`READY: Validated ${res.rows.length} SKU row${res.rows.length === 1 ? '' : 's'} (${res.totalCopies} total labels). Shared Brand/Address edits merge live without resetting queue.`);
  setExportStatus('Ready for instant client-side Avery 5163, Avery 5164 & 4"x6" Thermal Roll PDF export.');
  refreshMergedView();
}

function loadSample(sample) {
  currentSampleId = sample.id;
  document.querySelectorAll('#csv-sample-chips button').forEach((b) => {
    b.classList.toggle('active', b.dataset.sample === sample.id);
  });
  $('csv-textarea').value = sample.csv;
  runParseCsv();
}

function init() {
  const chipsBox = $('csv-sample-chips');
  CSV_SAMPLES.samples.forEach((s) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.sample = s.id;
    b.textContent = s.name;
    b.addEventListener('click', () => loadSample(s));
    chipsBox.appendChild(b);
  });

  // #1305 Public Header Isolation: editing Brand/Distributor/Address updates live preview & export ONLY
  for (const id of ['inp-shared-brand', 'inp-shared-dist', 'inp-shared-addr']) {
    $(id).addEventListener('input', () => {
      refreshMergedView();
    });
  }

  // #1305 Dirty-State Lock + P2-4 Stale Preview Clear: editing CSV textarea immediately locks all 3 PDF exports & clears stale preview
  $('csv-textarea').addEventListener('input', () => {
    isDirty = true;
    setExportButtonsDisabled(true);
    clearRenderedOutputs(
      'CSV text has unsaved edits — click "Validate & Parse CSV" to re-verify rows and unlock PDF export.',
      'UNVERIFIED CSV — Stale Preview Cleared & Exports Locked',
      'Unsaved CSV'
    );
    setBanner('CSV edited (unsaved changes) — stale preview cleared. Click "Validate & Parse CSV" to re-verify before exporting PDF.', 'warn-banner');
    setExportStatus('Exports locked while CSV has unsaved edits. Click "Validate & Parse CSV".', 'warn-banner');
  });

  $('btn-parse-csv').addEventListener('click', runParseCsv);

  $('btn-download-template').addEventListener('click', () => {
    const sample = CSV_SAMPLES.samples.find((s) => s.id === currentSampleId) || CSV_SAMPLES.samples[0];
    const safeCsv = buildSafeCsvTemplate(sample.csv);
    downloadCsvText(safeCsv, `nutrilabel-template-${sample.id}.csv`);
    setExportStatus(`Downloaded formula-safe CSV template: nutrilabel-template-${sample.id}.csv`);
  });

  $('inp-upload-csv').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    $('csv-textarea').value = await file.text();
    runParseCsv();
  });

  const exportWithTemplate = (tplId, filename) => {
    const shared = getSharedHeader();
    if (isDirty || parsedResult.status !== 'READY' || parsedResult.rows.length === 0 || !validateSharedHeader(shared).valid || (templateAudit[tplId] && templateAudit[tplId].length > 0)) {
      refreshMergedView();
      return;
    }
    const items = mergeSharedHeaderItems(parsedResult.rows, shared, FDA_DV, FDA_ALLERGENS);
    const tpl = US_TEMPLATES.templates.find((t) => t.id === tplId);
    const bytes = tplId === 'thermal-4x6'
      ? buildThermal4x6BatchPdf(items, tpl)
      : buildAveryBatchPdf(items, tpl, MANDATORY_DISCLAIMER);
    downloadPdfBytes(bytes, filename);
    setExportStatus(`Exported ${tpl.name} PDF (${items.length} labels): ${filename}`);
  };

  $('btn-batch-5163').addEventListener('click', () => exportWithTemplate('avery-5163', 'nutrilabel-avery-5163-10up.pdf'));
  $('btn-batch-5164').addEventListener('click', () => exportWithTemplate('avery-5164', 'nutrilabel-avery-5164-6up.pdf'));
  $('btn-batch-4x6').addEventListener('click', () => exportWithTemplate('thermal-4x6', 'nutrilabel-thermal-4x6-roll.pdf'));

  loadSample(CSV_SAMPLES.samples[0]);
}

init();
