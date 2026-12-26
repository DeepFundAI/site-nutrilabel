// 100-Row Offline CSV Batch Parser, #1305 Header-Isolation Merger, Fatal BLOCKED Gate & Formula Sanitizer
import { createBlankState, evaluateNutritionLabel, FIELD_LIMITS, VALID_FORMATS } from './fda-engine.mjs';

export const FREE_ROW_LIMIT = 100;

export const REQUIRED_COLUMNS = [
  'product_name', 'net_weight', 'format', 'servings_per_container', 'serving_size',
  'calories', 'total_fat_g', 'sat_fat_g', 'trans_fat_g', 'cholesterol_mg', 'sodium_mg',
  'total_carb_g', 'fiber_g', 'total_sugars_g', 'added_sugars_g', 'protein_g',
  'vit_d_mcg', 'calcium_mg', 'iron_mg', 'potassium_mg', 'ingredients', 'copies'
];

const NUTRIENT_COL_MAP = [
  ['calories', 'calories'], ['total_fat_g', 'totalFat'], ['sat_fat_g', 'satFat'],
  ['trans_fat_g', 'transFat'], ['cholesterol_mg', 'cholesterol'], ['sodium_mg', 'sodium'],
  ['total_carb_g', 'totalCarb'], ['fiber_g', 'dietaryFiber'], ['total_sugars_g', 'totalSugars'],
  ['added_sugars_g', 'addedSugars'], ['protein_g', 'protein'], ['vit_d_mcg', 'vitaminD'],
  ['calcium_mg', 'calcium'], ['iron_mg', 'iron'], ['potassium_mg', 'potassium']
];

export function sanitizeCsvFormulaCell(value) {
  const s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s) || /^\s+[=+\-@]/.test(s) || /^[\t\r ]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

export function buildSafeCsvTemplate(sampleCsvText) {
  const rows = parseRawCsvRows(sampleCsvText);
  return rows.map((cols) => cols.map((c) => {
    const safe = sanitizeCsvFormulaCell(c);
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }).join(',')).join('\n') + '\n';
}

export function parseRawCsvRows(csvText) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const text = String(csvText || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

function parseStrictNumber(raw, label, rowNum, errors) {
  const trimmed = String(raw ?? '').trim();
  if (trimmed === '' || !/^-?\d+(\.\d+)?$/.test(trimmed)) {
    errors.push(`Row ${rowNum}: "${label}" must be a valid number (got "${trimmed || 'empty'}").`);
    return NaN;
  }
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) {
    errors.push(`Row ${rowNum}: "${label}" cannot be negative (${trimmed}).`);
    return NaN;
  }
  return n;
}

export function parseBatchCsv(csvText, dvDict, allergenDict) {
  const rawRows = parseRawCsvRows(csvText);
  if (rawRows.length < 2) {
    return { status: 'BLOCKED', fatalErrors: ['CSV must include a header row and at least 1 product row.'], rows: [], totalCopies: 0 };
  }

  const header = rawRows[0].map((h) => h.trim().toLowerCase());
  const colIdx = {};
  header.forEach((h, i) => { colIdx[h] = i; });
  const missingCols = REQUIRED_COLUMNS.filter((c) => colIdx[c] === undefined);
  if (missingCols.length > 0) {
    return { status: 'BLOCKED', fatalErrors: [`Missing required CSV columns: ${missingCols.join(', ')}`], rows: [], totalCopies: 0 };
  }

  const dataRows = rawRows.slice(1);
  if (dataRows.length > FREE_ROW_LIMIT) {
    return {
      status: 'BLOCKED',
      fatalErrors: [`Row limit exceeded: ${dataRows.length} rows provided (maximum ${FREE_ROW_LIMIT} rows per batch).`],
      rows: [],
      totalCopies: 0
    };
  }

  const fatalErrors = [];
  const parsedRows = [];
  let totalCopies = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const r = dataRows[i];
    const rowNum = i + 2;
    const get = (col) => (r[colIdx[col]] ?? '').trim();
    const rowErrs = [];

    const productName = get('product_name');
    if (!productName) rowErrs.push(`Row ${rowNum}: missing product_name.`);
    if (productName.length > FIELD_LIMITS.productName) {
      rowErrs.push(`Row ${rowNum}: product_name exceeds maximum ${FIELD_LIMITS.productName} characters (got ${productName.length}).`);
    }

    const netWeight = get('net_weight');
    if (netWeight.length > FIELD_LIMITS.netWeight) {
      rowErrs.push(`Row ${rowNum}: net_weight exceeds maximum ${FIELD_LIMITS.netWeight} characters (got ${netWeight.length}).`);
    }

    const rawServingSize = get('serving_size');
    if (!rawServingSize) rowErrs.push(`Row ${rowNum}: missing serving_size.`);
    if (rawServingSize.length > FIELD_LIMITS.servingSize) {
      rowErrs.push(`Row ${rowNum}: serving_size exceeds maximum ${FIELD_LIMITS.servingSize} characters (got ${rawServingSize.length}).`);
    }

    const ingredients = get('ingredients');
    if (ingredients.length > FIELD_LIMITS.ingredients) {
      rowErrs.push(`Row ${rowNum}: ingredients exceeds maximum ${FIELD_LIMITS.ingredients} characters (got ${ingredients.length}).`);
    }

    const format = get('format').toLowerCase() || 'standard-vertical';
    if (!VALID_FORMATS.includes(format)) {
      rowErrs.push(`Row ${rowNum}: invalid format "${format}" (use ${VALID_FORMATS.join(' | ')}).`);
    }

    const spc = parseStrictNumber(get('servings_per_container'), 'servings_per_container', rowNum, rowErrs);
    if (Number.isFinite(spc) && (spc <= 0 || spc > 999)) {
      rowErrs.push(`Row ${rowNum}: servings_per_container must be between 0.1 and 999.`);
    }

    const copiesRaw = get('copies') || '1';
    const copies = Number(copiesRaw);
    if (!/^\d+$/.test(copiesRaw) || copies < 1 || copies > 100) {
      rowErrs.push(`Row ${rowNum}: copies must be an integer between 1 and 100.`);
    }

    const nutrients = {};
    for (const [csvCol, key] of NUTRIENT_COL_MAP) {
      const val = parseStrictNumber(get(csvCol), csvCol, rowNum, rowErrs);
      if (Number.isFinite(val) && val > 100000) {
        rowErrs.push(`Row ${rowNum}: "${csvCol}" exceeds maximum 100000 (${val}).`);
      }
      nutrients[key] = val;
    }

    if (rowErrs.length === 0) {
      if (nutrients.satFat > nutrients.totalFat + 1e-6) rowErrs.push(`Row ${rowNum}: sat_fat_g (${nutrients.satFat}) exceeds total_fat_g (${nutrients.totalFat}).`);
      if (nutrients.transFat > nutrients.totalFat + 1e-6) rowErrs.push(`Row ${rowNum}: trans_fat_g (${nutrients.transFat}) exceeds total_fat_g (${nutrients.totalFat}).`);
      if (nutrients.satFat + nutrients.transFat > nutrients.totalFat + 1e-6) rowErrs.push(`Row ${rowNum}: sat_fat_g + trans_fat_g exceeds total_fat_g (${nutrients.totalFat}).`);
      if (nutrients.addedSugars > nutrients.totalSugars + 1e-6) rowErrs.push(`Row ${rowNum}: added_sugars_g (${nutrients.addedSugars}) exceeds total_sugars_g (${nutrients.totalSugars}).`);
      if (nutrients.dietaryFiber > nutrients.totalCarb + 1e-6) rowErrs.push(`Row ${rowNum}: fiber_g (${nutrients.dietaryFiber}) exceeds total_carb_g (${nutrients.totalCarb}).`);
      if (nutrients.totalSugars > nutrients.totalCarb + 1e-6) rowErrs.push(`Row ${rowNum}: total_sugars_g (${nutrients.totalSugars}) exceeds total_carb_g (${nutrients.totalCarb}).`);
      if (nutrients.dietaryFiber + nutrients.totalSugars > nutrients.totalCarb + 1e-6) rowErrs.push(`Row ${rowNum}: fiber_g + total_sugars_g exceeds total_carb_g (${nutrients.totalCarb}).`);
    }

    if (rowErrs.length > 0) {
      fatalErrors.push(...rowErrs);
      continue;
    }

    const baseState = {
      ...createBlankState(),
      productName,
      netWeight,
      format,
      servingsPerContainer: spc,
      servingSize: rawServingSize,
      nutrients,
      ingredients
    };
    const evalRes = evaluateNutritionLabel(baseState, dvDict, allergenDict);
    parsedRows.push({ rowNum, copies, baseState, evalRes });
    totalCopies += copies;
  }

  if (fatalErrors.length > 0) {
    // #1305 Fatal Error Hard-Lock: BLOCKED and clear stale output completely
    return { status: 'BLOCKED', fatalErrors, rows: [], totalCopies: 0 };
  }

  return { status: 'READY', fatalErrors: [], rows: parsedRows, totalCopies };
}

export function validateSharedHeader(sharedHeader) {
  const errors = [];
  const brand = String(sharedHeader?.brandName ?? '').trim();
  const distName = String(sharedHeader?.distributorName ?? '').trim();
  const distAddr = String(sharedHeader?.distributorAddress ?? '').trim();
  if (brand.length > FIELD_LIMITS.brandName) {
    errors.push(`Shared Brand Prefix exceeds maximum ${FIELD_LIMITS.brandName} characters (got ${brand.length}).`);
  }
  if (distName.length > FIELD_LIMITS.distributorName) {
    errors.push(`Shared Manufacturer / Distributor exceeds maximum ${FIELD_LIMITS.distributorName} characters (got ${distName.length}).`);
  }
  if (distAddr.length > FIELD_LIMITS.distributorAddress) {
    errors.push(`Shared US Address exceeds maximum ${FIELD_LIMITS.distributorAddress} characters (got ${distAddr.length}).`);
  }
  return { valid: errors.length === 0, errors };
}

// #1305 Public Header Isolation: live-merge shared Brand/Distributor/Address on render/export without altering parsedRows
export function mergeSharedHeaderItems(parsedRows, sharedHeader, dvDict, allergenDict) {
  const brand = String(sharedHeader?.brandName || '').trim();
  const distName = String(sharedHeader?.distributorName || '').trim();
  const distAddr = String(sharedHeader?.distributorAddress || '').trim();
  const expanded = [];

  for (const row of parsedRows) {
    const productName = brand && !row.baseState.productName.toLowerCase().startsWith(brand.toLowerCase())
      ? `${brand} - ${row.baseState.productName}`
      : row.baseState.productName;
    const mergedState = {
      ...row.baseState,
      productName,
      distributorName: distName || row.baseState.distributorName,
      distributorAddress: distAddr || row.baseState.distributorAddress
    };
    const evalRes = evaluateNutritionLabel(mergedState, dvDict, allergenDict, { allowMergedBrand: true });
    for (let c = 0; c < row.copies; c += 1) {
      expanded.push({ rowNum: row.rowNum, copyIndex: c + 1, state: mergedState, evalRes });
    }
  }
  return expanded;
}
