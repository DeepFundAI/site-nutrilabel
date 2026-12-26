// US FDA 21 CFR 101.9(c) Nutrition Facts exact rounding, %DV & Dual-Column engine
import { scanIngredientsForAllergens } from './allergen-scanner.mjs';

export const MANDATORY_DISCLAIMER =
  'Client-side prepress formatting tool only. Does not replace laboratory nutrient analysis or FDA regulatory review.';

export const VALID_FORMATS = ['standard-vertical', 'tabular-horizontal', 'linear-string', 'dual-column'];

export const FIELD_LIMITS = {
  productName: 120,
  netWeight: 50,
  servingSize: 60,
  ingredients: 1600,
  distributorName: 90,
  distributorAddress: 140,
  brandName: 60
};

export function createBlankState() {
  return {
    productName: '',
    netWeight: '',
    format: 'standard-vertical',
    templateId: 'avery-5164',
    servingsPerContainer: 1,
    servingsPrefixAbout: false,
    servingSize: '',
    showProteinDv: false,
    nutrients: {
      calories: 0, totalFat: 0, satFat: 0, transFat: 0,
      cholesterol: 0, sodium: 0, totalCarb: 0, dietaryFiber: 0,
      totalSugars: 0, addedSugars: 0, protein: 0,
      vitaminD: 0, calcium: 0, iron: 0, potassium: 0
    },
    ingredients: '',
    manualAllergens: [],
    distributorName: '',
    distributorAddress: ''
  };
}

function fmtNum(n) {
  const rounded = Number(Number(n).toFixed(2));
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function roundStep(val, step) {
  return Math.round(Number((val / step).toPrecision(12))) * step;
}

export function roundFdaAmount(rawValue, tier, unit) {
  const v = Number(Math.max(0, Number(rawValue) || 0).toPrecision(12));
  if (tier === 'calories') {
    if (v < 5) return { numeric: 0, display: '0', declaredZero: true, rule: '<5 -> 0' };
    if (v <= 50) {
      const r = roundStep(v, 5);
      return { numeric: r, display: String(r), declaredZero: r === 0, rule: '5-50 -> nearest 5' };
    }
    const r = roundStep(v, 10);
    return { numeric: r, display: String(r), declaredZero: r === 0, rule: '>50 -> nearest 10' };
  }
  if (tier === 'fat') {
    if (v < 0.5) return { numeric: 0, display: `0${unit}`, declaredZero: true, rule: '<0.5g -> 0g' };
    if (v < 5) {
      const r = roundStep(v, 0.5);
      return { numeric: r, display: `${fmtNum(r)}${unit}`, declaredZero: false, rule: '0.5 to <5g -> nearest 0.5g' };
    }
    const r = roundStep(v, 1);
    return { numeric: r, display: `${r}${unit}`, declaredZero: false, rule: '>=5g -> nearest 1g' };
  }
  if (tier === 'cholesterol') {
    if (v < 2) return { numeric: 0, display: `0${unit}`, declaredZero: true, rule: '<2mg -> 0mg' };
    if (v <= 5) return { numeric: v, display: 'less than 5mg', declaredZero: false, isLessThan: true, rule: '2-5mg -> less than 5mg' };
    const r = roundStep(v, 5);
    return { numeric: r, display: `${r}${unit}`, declaredZero: false, rule: '>5mg -> nearest 5mg' };
  }
  if (tier === 'sodium' || tier === 'sodiumPotassium') {
    if (v < 5) return { numeric: 0, display: `0${unit}`, declaredZero: true, rule: '<5mg -> 0mg' };
    if (v <= 140) {
      const r = roundStep(v, 5);
      return { numeric: r, display: `${r}${unit}`, declaredZero: r === 0, rule: '5-140mg -> nearest 5mg' };
    }
    const r = roundStep(v, 10);
    return { numeric: r, display: `${r}${unit}`, declaredZero: false, rule: '>140mg -> nearest 10mg' };
  }
  if (tier === 'potassium' || tier === 'calcium') {
    if (v < 5) return { numeric: 0, display: `0${unit}`, declaredZero: true, rule: '<5mg -> 0mg' };
    const r = roundStep(v, 10);
    return { numeric: r, display: `${r}${unit}`, declaredZero: r === 0, rule: 'nearest 10mg' };
  }
  if (tier === 'carbProtein') {
    if (v < 0.5) return { numeric: 0, display: `0${unit}`, declaredZero: true, rule: '<0.5g -> 0g' };
    if (v < 1) return { numeric: v, display: 'less than 1g', declaredZero: false, isLessThan: true, rule: '0.5 to <1g -> less than 1g' };
    const r = roundStep(v, 1);
    return { numeric: r, display: `${r}${unit}`, declaredZero: false, rule: '>=1g -> nearest 1g' };
  }
  if (tier === 'vitD' || tier === 'iron') {
    if (v < 0.05) return { numeric: 0, display: `0${unit}`, declaredZero: true, rule: '<0.05 -> 0' };
    const r = Number(roundStep(v, 0.1).toFixed(1));
    return { numeric: r, display: `${fmtNum(r)}${unit}`, declaredZero: r === 0, rule: 'nearest 0.1' };
  }
  return { numeric: roundStep(v, 1), display: `${roundStep(v, 1)}${unit}`, declaredZero: roundStep(v, 1) === 0, rule: 'default' };
}

export function computeFdaDv(rawValue, dv, category, declaredZero) {
  if (dv == null || dv <= 0) return null;
  if (declaredZero) return 0;
  const rawPct = Number(((Math.max(0, Number(rawValue) || 0) / dv) * 100).toPrecision(12));
  if (category === 'macro') return roundStep(rawPct, 1); // Never capped at 100%
  if (category === 'micro') {
    if (rawPct < 2) return 0;
    if (rawPct <= 10) return roundStep(rawPct, 2);
    if (rawPct <= 50) return roundStep(rawPct, 5);
    return roundStep(rawPct, 10);
  }
  return roundStep(rawPct, 1);
}

export function validateNutritionState(state, { allowMergedBrand = false } = {}) {
  const errors = [];
  const warnings = [];
  const n = state.nutrients || {};
  const maxNameLen = allowMergedBrand
    ? FIELD_LIMITS.productName + FIELD_LIMITS.brandName + 3
    : FIELD_LIMITS.productName;
  const textChecks = [
    ['productName', 'Product Name', maxNameLen],
    ['netWeight', 'Net Weight', FIELD_LIMITS.netWeight],
    ['servingSize', 'Serving Size', FIELD_LIMITS.servingSize],
    ['ingredients', 'Ingredients', FIELD_LIMITS.ingredients],
    ['distributorName', 'Distributor Name', FIELD_LIMITS.distributorName],
    ['distributorAddress', 'Distributor Address', FIELD_LIMITS.distributorAddress]
  ];
  for (const [key, label, maxLen] of textChecks) {
    const val = String(state[key] ?? '');
    if (val.length > maxLen) {
      errors.push(`${label} exceeds maximum ${maxLen} characters (got ${val.length}). Shorten text instead of silent truncation.`);
    }
  }
  if (!String(state.productName ?? '').trim()) {
    errors.push('Product Name is required and cannot be empty.');
  }
  if (!String(state.servingSize ?? '').trim()) {
    errors.push('Serving Size is required and cannot be empty.');
  }
  const spc = Number(state.servingsPerContainer);
  if (!Number.isFinite(spc) || spc <= 0 || spc > 999) {
    errors.push('Servings per container must be a positive number between 0.1 and 999.');
  }
  for (const [k, val] of Object.entries(n)) {
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0 || num > 100000) {
      errors.push(`Nutrient "${k}" must be a non-negative number (0 to 100000).`);
    }
  }
  const totalFat = Number(n.totalFat);
  const satFat = Number(n.satFat);
  const transFat = Number(n.transFat);
  const totalCarb = Number(n.totalCarb);
  const dietaryFiber = Number(n.dietaryFiber);
  const totalSugars = Number(n.totalSugars);
  const addedSugars = Number(n.addedSugars);
  if (Number.isFinite(satFat) && Number.isFinite(totalFat) && satFat > totalFat + 1e-6) {
    errors.push('Saturated Fat cannot exceed Total Fat.');
  }
  if (Number.isFinite(transFat) && Number.isFinite(totalFat) && transFat > totalFat + 1e-6) {
    errors.push('Trans Fat cannot exceed Total Fat.');
  }
  if (Number.isFinite(satFat) && Number.isFinite(transFat) && Number.isFinite(totalFat) && satFat + transFat > totalFat + 1e-6) {
    errors.push('Saturated Fat + Trans Fat cannot exceed Total Fat.');
  }
  if (Number.isFinite(addedSugars) && Number.isFinite(totalSugars) && addedSugars > totalSugars + 1e-6) {
    errors.push('Added Sugars cannot exceed Total Sugars.');
  }
  if (Number.isFinite(dietaryFiber) && Number.isFinite(totalCarb) && dietaryFiber > totalCarb + 1e-6) {
    errors.push('Dietary Fiber cannot exceed Total Carbohydrate.');
  }
  if (Number.isFinite(totalSugars) && Number.isFinite(totalCarb) && totalSugars > totalCarb + 1e-6) {
    errors.push('Total Sugars cannot exceed Total Carbohydrate.');
  }
  if (Number.isFinite(dietaryFiber) && Number.isFinite(totalSugars) && Number.isFinite(totalCarb) && dietaryFiber + totalSugars > totalCarb + 1e-6) {
    errors.push('Dietary Fiber + Total Sugars cannot exceed Total Carbohydrate.');
  }
  if (state.format === 'dual-column' && (spc <= 1 || spc > 4)) {
    warnings.push('Dual-Column labeling (21 CFR 101.9(b)(12)) typically applies to packages containing 200%-300% RACC (2 to 3 servings).');
  }
  return { valid: errors.length === 0, errors, warnings };
}

function evaluateColumn(rawNutrients, scale, dvDict, showProteinDv) {
  const out = {};
  const auditRows = [];
  for (const def of dvDict.nutrients) {
    const unrounded = Math.max(0, Number(rawNutrients[def.key]) || 0) * scale;
    const rounded = roundFdaAmount(unrounded, def.tier, def.unit);
    const showDv = def.dv != null && (!def.omitDvByDefault || showProteinDv);
    const dvPct = showDv ? computeFdaDv(unrounded, def.dv, def.category, rounded.declaredZero) : null;
    const entry = {
      key: def.key,
      label: def.label,
      unit: def.unit,
      unrounded: Number(unrounded.toFixed(4)),
      display: rounded.display,
      numeric: rounded.numeric,
      declaredZero: rounded.declaredZero,
      dv: def.dv,
      dvPct,
      dvDisplay: dvPct === null ? '' : `${dvPct}%`,
      rule: rounded.rule
    };
    out[def.key] = entry;
    auditRows.push(entry);
  }
  return { map: out, rows: auditRows };
}

export function formatServingsLine(servingsPerContainer, prefixAbout = false) {
  const n = Number(servingsPerContainer) || 1;
  const numStr = Number.isInteger(n) ? String(n) : String(Number(n.toFixed(1)));
  const prefix = prefixAbout ? 'about ' : '';
  return `${prefix}${numStr} ${n === 1 && !prefixAbout ? 'serving' : 'servings'} per container`;
}

export function evaluateNutritionLabel(state, dvDict, allergenDict, opts = {}) {
  const validation = validateNutritionState(state, opts);
  const spc = Math.max(0.1, Number(state.servingsPerContainer) || 1);
  const perServing = evaluateColumn(state.nutrients || {}, 1, dvDict, Boolean(state.showProteinDv));
  // Dual-Column strictly scales UNROUNDED per-serving inputs before independent FDA rounding
  const perContainer = evaluateColumn(state.nutrients || {}, spc, dvDict, Boolean(state.showProteinDv));
  const allergens = scanIngredientsForAllergens(state.ingredients, allergenDict, state.manualAllergens || []);

  return {
    format: VALID_FORMATS.includes(state.format) ? state.format : 'standard-vertical',
    servingsLine: formatServingsLine(spc, Boolean(state.servingsPrefixAbout)),
    servingsPerContainer: spc,
    servingSize: (state.servingSize || '1 serving').trim(),
    perServing,
    perContainer,
    allergens,
    validation,
    footnote: dvDict.footnote,
    disclaimer: MANDATORY_DISCLAIMER
  };
}
