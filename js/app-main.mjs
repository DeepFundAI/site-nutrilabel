// Main Workbench controller for / (NutriLabel Local v1.0.1)
import { FDA_DV, FDA_ALLERGENS, US_TEMPLATES, US_PRESETS } from './data-bundle.mjs';
import { createBlankState, evaluateNutritionLabel } from './fda-engine.mjs';
import { computePackagedLabelLayout, checkTemplateCompatibility } from './label-layout.mjs';
import { renderLayoutToSvg } from './label-svg-renderer.mjs';
import { buildUsLetterProofPdf, buildThermal4x6BatchPdf } from './pdf-generator.mjs';
import { downloadSvgFile, downloadPng300Dpi, downloadPdfBytes, downloadJsonFile, parseImportedNutriJson, sanitizeFilename } from './export-utils.mjs';

const TRANSFER_KEY = 'nutrilabel_guide_transfer_v1';
const FORMAT_LABELS = {
  'standard-vertical': 'Standard Vertical',
  'dual-column': 'Dual-Column',
  'tabular-horizontal': 'Tabular Horizontal',
  'linear-string': 'Linear (String)'
};

let state = createBlankState();
let lastLayout = null;
let lastSvg = '';
let lastEval = null;
let wasBlocked = false;

const $ = (id) => document.getElementById(id);

function loadPreset(preset) {
  state = {
    ...createBlankState(),
    productName: preset.name,
    netWeight: preset.netWeight || '',
    format: preset.format || 'standard-vertical',
    servingsPerContainer: preset.servingsPerContainer ?? 1,
    servingsPrefixAbout: Boolean(preset.servingsPrefixAbout),
    servingSize: preset.servingSize || '1 serving',
    showProteinDv: Boolean(preset.showProteinDv),
    nutrients: { ...createBlankState().nutrients, ...(preset.nutrients || {}) },
    ingredients: preset.ingredients || '',
    manualAllergens: [...(preset.manualAllergens || [])],
    distributorName: preset.distributorName || '',
    distributorAddress: preset.distributorAddress || ''
  };
  syncControlsFromState();
  renderAll();
}

function buildStaticControls() {
  const SHORT_NAMES = {
    'sourdough-boule': 'Sourdough Boule',
    'choc-chip-cookie': 'Choc Chip Cookie',
    'sesame-tahini-granola': 'Sesame Tahini Granola',
    'cold-brew-latte': 'Cold-Brew Latte (Dual)',
    'pb-protein-bar': 'PB Protein Bar',
    'almond-biscotti': 'Almond Biscotti',
    'honey-pecans': 'Honey Pecans',
    'spicy-dill-pickles': 'Spicy Dill Pickles',
    'maple-oat-granola': 'Maple Granola (Dual)',
    'cheddar-crackers': 'Cheddar Crackers',
    'shrimp-dumplings': 'Shrimp Dumplings',
    'wild-salmon-jerky': 'Wild Salmon Jerky'
  };
  const presetBox = $('preset-chips');
  US_PRESETS.presets.forEach((p, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.preset = p.id;
    b.textContent = SHORT_NAMES[p.id] || p.name;
    b.title = p.name;
    b.addEventListener('click', () => {
      loadPreset(p);
      highlightActivePreset(p.id);
      setStatus(`Loaded preset: ${p.name} (full state reset).`);
    });
    if (idx === 0) b.classList.add('active');
    presetBox.appendChild(b);
  });

  const nutBox = $('nutrient-inputs');
  for (const def of FDA_DV.nutrients) {
    const lbl = document.createElement('label');
    lbl.className = 'field';
    lbl.textContent = def.unit ? `${def.label} (${def.unit})` : def.label;
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.step = def.tier === 'fat' || def.tier === 'vitD' || def.tier === 'iron' || def.tier === 'carbProtein' ? '0.1' : '1';
    inp.min = '0';
    inp.id = `nut-${def.key}`;
    inp.addEventListener('input', () => {
      if (inp.validity && inp.validity.badInput) {
        state.nutrients[def.key] = NaN;
      } else {
        state.nutrients[def.key] = inp.value === '' ? 0 : Number(inp.value);
      }
      renderAll();
    });
    lbl.appendChild(inp);
    nutBox.appendChild(lbl);
  }

  const algBox = $('manual-allergen-chips');
  for (const alg of FDA_ALLERGENS.allergens) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.alg = alg.id;
    b.textContent = alg.name;
    b.addEventListener('click', () => {
      const idx = state.manualAllergens.indexOf(alg.id);
      if (idx >= 0) state.manualAllergens.splice(idx, 1);
      else state.manualAllergens.push(alg.id);
      renderAll();
    });
    algBox.appendChild(b);
  }
}

function highlightActivePreset(pid) {
  document.querySelectorAll('#preset-chips button').forEach((b) => {
    b.classList.toggle('active', b.dataset.preset === pid);
  });
}

function syncControlsFromState() {
  $('inp-name').value = state.productName;
  $('inp-netweight').value = state.netWeight;
  $('inp-servingsize').value = state.servingSize;
  $('inp-servings').value = state.servingsPerContainer;
  $('inp-dist-name').value = state.distributorName;
  $('inp-dist-addr').value = state.distributorAddress;
  $('chk-about').checked = Boolean(state.servingsPrefixAbout);
  $('chk-protein-dv').checked = Boolean(state.showProteinDv);
  $('inp-ingredients').value = state.ingredients;

  document.querySelectorAll('#format-chips button').forEach((b) => {
    b.classList.toggle('active', b.dataset.format === state.format);
  });
  for (const def of FDA_DV.nutrients) {
    const inp = $(`nut-${def.key}`);
    if (inp) inp.value = state.nutrients[def.key] ?? 0;
  }
}

function renderIngredientsHighlight(ingredients, highlights) {
  const box = $('allergen-highlight-box');
  box.textContent = '';
  const prefix = document.createElement('strong');
  prefix.textContent = 'Scanned Ingredients: ';
  box.appendChild(prefix);

  const text = String(ingredients || '');
  if (!text.trim()) {
    box.appendChild(document.createTextNode('Enter ingredients above to scan all 9 FASTER Act allergens.'));
    return;
  }
  let pos = 0;
  for (const h of highlights) {
    if (h.start > pos) box.appendChild(document.createTextNode(text.slice(pos, h.start)));
    const mk = document.createElement('mark');
    mk.className = 'alg-mark';
    mk.title = h.allergenName;
    mk.textContent = text.slice(h.start, h.end);
    box.appendChild(mk);
    pos = h.end;
  }
  if (pos < text.length) box.appendChild(document.createTextNode(text.slice(pos)));
}

function renderAuditTable(evalRes) {
  const isDual = evalRes.format === 'dual-column';
  const head = $('audit-head');
  head.innerHTML = isDual
    ? '<th>Nutrient</th><th>Raw / Serv</th><th>Per Serving</th><th>Raw x Serv</th><th>Per Container</th>'
    : '<th>Nutrient</th><th>Unrounded</th><th>FDA Declared</th><th>%DV</th><th>Rule</th>';

  const body = $('audit-rows');
  body.textContent = '';
  const rows1 = evalRes.perServing.rows;
  const rows2 = evalRes.perContainer.rows;

  rows1.forEach((r1, i) => {
    const r2 = rows2[i];
    const tr = document.createElement('tr');
    const cells = isDual
      ? [r1.label, `${r1.unrounded}${r1.unit}`, `${r1.display}${r1.dvDisplay ? ` (${r1.dvDisplay})` : ''}`, `${r2.unrounded}${r2.unit}`, `${r2.display}${r2.dvDisplay ? ` (${r2.dvDisplay})` : ''}`]
      : [r1.label, `${r1.unrounded}${r1.unit}`, r1.display, r1.dvDisplay || '-', r1.rule];
    for (const c of cells) {
      const td = document.createElement('td');
      td.textContent = c;
      tr.appendChild(td);
    }
    body.appendChild(tr);
  });
}

function setStatus(msg, cls = '') {
  const el = $('export-status');
  el.textContent = msg;
  el.className = `status-line mt-10${cls ? ` ${cls}` : ''}`;
}

function renderAll() {
  lastEval = evaluateNutritionLabel(state, FDA_DV, FDA_ALLERGENS);

  // Manual allergen chips
  document.querySelectorAll('#manual-allergen-chips button').forEach((b) => {
    const aid = b.dataset.alg;
    const active = state.manualAllergens.includes(aid) || lastEval.allergens.detectedIds.includes(aid);
    b.classList.toggle('active', active);
  });

  renderIngredientsHighlight(state.ingredients, lastEval.allergens.highlights);
  $('contains-preview').textContent = lastEval.allergens.containsStatement;

  const noticesBox = $('allergen-notices');
  noticesBox.textContent = '';
  if (lastEval.allergens.notices.length > 0) {
    const ul = document.createElement('ul');
    ul.className = 'alert-list';
    for (const n of lastEval.allergens.notices) {
      const li = document.createElement('li');
      li.className = n.level === 'warn' ? 'alert-warn' : 'alert-info';
      li.textContent = n.text;
      ul.appendChild(li);
    }
    noticesBox.appendChild(ul);
  }

  // Validation box + BLOCKED hard-lock (clear stale preview & lock all exports on invalid or over-limit fields)
  const invalid = !lastEval.validation.valid;
  for (const id of ['btn-export-pdf', 'btn-export-thermal', 'btn-export-svg', 'btn-export-png', 'btn-export-json']) {
    $(id).disabled = invalid;
  }

  const previewBox = $('svg-preview-box');
  const badgeEl = $('preview-badge');
  let layoutWarnings = [];
  let templateInfoNotes = [];
  let thermalOverflow = false;
  let previewOverflow = false;

  if (invalid) {
    lastLayout = null;
    lastSvg = '';
    previewBox.textContent = '';
    const blockCard = document.createElement('div');
    blockCard.className = 'blocked-stage';
    const title = document.createElement('strong');
    title.textContent = 'BLOCKED — Preview Cleared & Exports Hard-Locked';
    blockCard.appendChild(title);
    const desc = document.createElement('p');
    desc.textContent = lastEval.validation.errors[0] || 'Resolve validation errors to unlock preview and exports.';
    blockCard.appendChild(desc);
    previewBox.appendChild(blockCard);
    badgeEl.textContent = 'BLOCKED';
    badgeEl.className = 'badge danger';
    setStatus(`BLOCKED: ${lastEval.validation.errors.length} validation error${lastEval.validation.errors.length === 1 ? '' : 's'}. Stale preview cleared and all exports hard-locked.`, 'danger-banner');
    wasBlocked = true;
  } else {
    const dims = lastEval.format === 'tabular-horizontal'
      ? { widthPt: 360, heightPt: 230 }
      : lastEval.format === 'linear-string'
        ? { widthPt: 340, heightPt: 205 }
        : { widthPt: 270, heightPt: 414 };
    lastLayout = computePackagedLabelLayout(state, lastEval, { ...dims, includeDisclaimer: true });
    const thermalSpec = US_TEMPLATES.templates.find((t) => t.id === 'thermal-4x6');
    const thermalLayout = computePackagedLabelLayout(state, lastEval, {
      widthPt: thermalSpec.labelWidthPt,
      heightPt: thermalSpec.labelHeightPt,
      includeDisclaimer: true
    });
    previewOverflow = lastLayout.overflowWarnings.length > 0;
    thermalOverflow = thermalLayout.overflowWarnings.length > 0;

    $('btn-export-svg').disabled = previewOverflow;
    $('btn-export-png').disabled = previewOverflow;
    $('btn-export-thermal').disabled = thermalOverflow;

    lastSvg = renderLayoutToSvg(lastLayout, { ariaLabel: `${state.productName || 'Food'} FDA Nutrition Facts Label` });
    previewBox.innerHTML = lastSvg;
    badgeEl.textContent = previewOverflow
      ? `${FORMAT_LABELS[lastEval.format] || lastEval.format} · OVERFLOW`
      : (FORMAT_LABELS[lastEval.format] || lastEval.format);
    badgeEl.className = previewOverflow ? 'badge warn' : 'badge';

    const compat5163 = checkTemplateCompatibility(lastEval.format, 'avery-5163');
    if (!compat5163.compatible) {
      templateInfoNotes.push(`Template Compatibility: ${compat5163.reason}`);
    }
    if (previewOverflow) {
      layoutWarnings.push(...lastLayout.overflowWarnings.map((w) => `Workbench Preview / SVG / PNG locked: ${w}`));
    }
    if (thermalOverflow) {
      layoutWarnings.push(`4" x 6" Thermal Roll PDF locked: ${thermalLayout.overflowWarnings[0]} Use US Letter Calibration Proof PDF or shorten copy.`);
    }

    if (previewOverflow || thermalOverflow) {
      setStatus('Layout overflow detected on compact label size: overflowing export buttons are locked. Use US Letter Calibration Proof PDF or shorten copy.', 'warn-banner');
      wasBlocked = true;
    } else if (wasBlocked) {
      setStatus('Ready. Validation restored — preview and local exports unlocked.');
      wasBlocked = false;
    }
  }

  const vBox = $('validation-box');
  vBox.textContent = '';
  const allMsgs = [
    ...lastEval.validation.errors.map((t) => ({ cls: 'alert-danger', t })),
    ...lastEval.validation.warnings.map((t) => ({ cls: 'alert-warn', t })),
    ...layoutWarnings.map((t) => ({ cls: 'alert-danger', t })),
    ...templateInfoNotes.map((t) => ({ cls: 'alert-info', t }))
  ];
  if (allMsgs.length > 0) {
    const ul = document.createElement('ul');
    ul.className = 'alert-list';
    for (const m of allMsgs) {
      const li = document.createElement('li');
      li.className = m.cls;
      li.textContent = m.t;
      ul.appendChild(li);
    }
    vBox.appendChild(ul);
  }

  renderAuditTable(lastEval);
}

function bindEvents() {
  document.querySelectorAll('#format-chips button').forEach((b) => {
    b.addEventListener('click', () => {
      state.format = b.dataset.format;
      document.querySelectorAll('#format-chips button').forEach((x) => x.classList.toggle('active', x === b));
      renderAll();
    });
  });

  const bindText = (id, key) => $(id).addEventListener('input', (e) => { state[key] = e.target.value; renderAll(); });
  bindText('inp-name', 'productName');
  bindText('inp-netweight', 'netWeight');
  bindText('inp-servingsize', 'servingSize');
  bindText('inp-dist-name', 'distributorName');
  bindText('inp-dist-addr', 'distributorAddress');
  bindText('inp-ingredients', 'ingredients');

  $('inp-servings').addEventListener('input', (e) => {
    if (e.target.validity && e.target.validity.badInput) {
      state.servingsPerContainer = NaN;
    } else {
      state.servingsPerContainer = e.target.value === '' ? NaN : Number(e.target.value);
    }
    renderAll();
  });
  $('chk-about').addEventListener('change', (e) => { state.servingsPrefixAbout = e.target.checked; renderAll(); });
  $('chk-protein-dv').addEventListener('change', (e) => { state.showProteinDv = e.target.checked; renderAll(); });

  $('btn-export-svg').addEventListener('click', () => {
    const fn = `${sanitizeFilename(state.productName)}-${state.format}.svg`;
    downloadSvgFile(lastSvg, fn);
    setStatus(`Exported Vector SVG: ${fn}`);
  });

  $('btn-export-png').addEventListener('click', async () => {
    try {
      const fn = `${sanitizeFilename(state.productName)}-${state.format}-300dpi.png`;
      const res = await downloadPng300Dpi(lastSvg, lastLayout.box.w, lastLayout.box.h, fn);
      setStatus(`Exported 300 DPI PNG (${res.width}x${res.height}px): ${fn}`);
    } catch (err) {
      setStatus(`PNG export failed: ${err.message}`, 'danger-banner');
    }
  });

  $('btn-export-pdf').addEventListener('click', () => {
    const bytes = buildUsLetterProofPdf(state, lastEval, US_TEMPLATES.usLetterProof);
    const fn = `${sanitizeFilename(state.productName)}-us-letter-proof.pdf`;
    downloadPdfBytes(bytes, fn);
    setStatus(`Exported US Letter Calibration Proof PDF (612x792 pt, 0-6 in ruler): ${fn}`);
  });

  $('btn-export-thermal').addEventListener('click', () => {
    const thermal = US_TEMPLATES.templates.find((t) => t.id === 'thermal-4x6');
    const bytes = buildThermal4x6BatchPdf([{ state, evalRes: lastEval }], thermal);
    const fn = `${sanitizeFilename(state.productName)}-thermal-4x6.pdf`;
    downloadPdfBytes(bytes, fn);
    setStatus(`Exported 4" x 6" Thermal Roll PDF (288x432 pt): ${fn}`);
  });

  $('btn-export-json').addEventListener('click', () => {
    const fn = `${sanitizeFilename(state.productName)}-nutrilabel-backup.json`;
    downloadJsonFile({ format: 'nutrilabel-local-v1', exportedAt: new Date().toISOString(), state }, fn);
    setStatus(`Exported local JSON backup: ${fn}`);
  });

  $('inp-import-json').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = parseImportedNutriJson(await file.text(), FDA_ALLERGENS, US_TEMPLATES);
      state = parsed.state;
      highlightActivePreset('');
      syncControlsFromState();
      renderAll();
      setStatus(`Imported local NutriLabel backup: ${state.productName || 'Untitled'} (full state reset).`);
    } catch (err) {
      setStatus(err.message, 'danger-banner');
    }
  });
}

buildStaticControls();
bindEvents();

// Check cross-page transfer from /fda-2020-guide/ (full state reset)
let transferred = false;
try {
  const raw = sessionStorage.getItem(TRANSFER_KEY);
  if (raw) {
    sessionStorage.removeItem(TRANSFER_KEY);
    const parsed = parseImportedNutriJson(raw, FDA_ALLERGENS, US_TEMPLATES);
    state = parsed.state;
    highlightActivePreset('');
    syncControlsFromState();
    renderAll();
    setStatus(`Loaded Dual-Column simulator state from FDA 2020 Guide (full state reset).`);
    transferred = true;
  }
} catch { /* ignore invalid transfer */ }

if (!transferred) {
  loadPreset(US_PRESETS.presets[0]);
}
