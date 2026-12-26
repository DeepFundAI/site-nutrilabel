// Reference Guide & Interactive Dual-Column Rounding Simulator for /fda-2020-guide/
import { FDA_DV, FDA_ALLERGENS } from './data-bundle.mjs';
import { createBlankState, evaluateNutritionLabel } from './fda-engine.mjs';

const TRANSFER_KEY = 'nutrilabel_guide_transfer_v1';
const $ = (id) => document.getElementById(id);

function renderDvReferenceTable() {
  const tbody = $('dv-table-body');
  const ruleMap = new Map(FDA_DV.roundingReference.map((r) => [r.tier, r.rule]));
  tbody.textContent = '';

  for (const n of FDA_DV.nutrients) {
    const tr = document.createElement('tr');
    const dvTxt = n.dv != null ? `${n.dv}${n.unit}${n.omitDvByDefault ? ' (omitted by default)' : ''}` : 'No %DV established';
    const dvRule = n.dv == null ? 'Not applicable' : n.category === 'micro'
      ? '<2%->0%; <=10% nearest 2%; >10%-50% nearest 5%; >50% nearest 10%'
      : 'Nearest 1% from unrounded input (0% if declared 0; uncapped)';
    for (const c of [n.label, dvTxt, ruleMap.get(n.tier) || '-', dvRule]) {
      const td = document.createElement('td');
      td.textContent = c;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

function renderAllergenMatrix() {
  $('coconut-note').textContent = FDA_ALLERGENS.coconutGuidanceNote;
  const grid = $('allergen-matrix');
  grid.textContent = '';

  for (const alg of FDA_ALLERGENS.allergens) {
    const card = document.createElement('div');
    card.className = 'allergen-card';

    const h3 = document.createElement('h3');
    h3.textContent = alg.name;
    card.appendChild(h3);

    const badge = document.createElement('span');
    badge.className = alg.id === 'sesame' ? 'badge warn' : 'badge neutral';
    badge.textContent = alg.effectiveNote;
    card.appendChild(badge);

    const p = document.createElement('p');
    p.textContent = `Common triggers: ${alg.keywords.slice(0, 8).join(', ')}.`;
    card.appendChild(p);

    if (alg.exclusions && alg.exclusions.length > 0) {
      const ex = document.createElement('p');
      const featured = alg.id === 'tree-nuts'
        ? ['coconut', 'chestnut', 'hickory nut', 'nutmeg', 'water chestnut', 'shea nut', 'peanut']
        : alg.exclusions.slice(0, 6);
      ex.textContent = `Excluded non-allergens / false positives: ${featured.join(', ')}.`;
      card.appendChild(ex);
    }
    grid.appendChild(card);
  }
}

function readSimNum(id, fallback) {
  const el = $(id);
  if (!el || (el.validity && el.validity.badInput)) return fallback;
  const v = Number(el.value);
  return Number.isFinite(v) ? v : fallback;
}

function buildSimState() {
  const base = createBlankState();
  const fib = Math.max(0, readSimNum('sim-fib', 0.7));
  return {
    ...base,
    productName: 'Cold-Brew Oat Latte (Guide Dual-Column Demo)',
    netWeight: '16 FL OZ (473 mL)',
    format: 'dual-column',
    servingsPerContainer: Math.max(0.5, readSimNum('sim-spc', 2.5)),
    servingSize: '2/3 cup (190 mL)',
    nutrients: {
      ...base.nutrients,
      calories: Math.max(0, readSimNum('sim-cal', 114)),
      totalFat: Math.max(0, readSimNum('sim-fat', 0.4)),
      satFat: 0,
      cholesterol: Math.max(0, readSimNum('sim-chol', 3)),
      sodium: Math.max(0, readSimNum('sim-sod', 103)),
      totalCarb: Math.max(18.6, fib + 11.4),
      dietaryFiber: fib,
      totalSugars: 11.4,
      addedSugars: 9.2,
      protein: 2.4,
      vitaminD: 2.1,
      calcium: 184,
      iron: 0.44,
      potassium: 215
    },
    ingredients: 'Cold-brewed coffee, oat milk (water, oats, sunflower oil), cane sugar, roasted sesame tahini drizzle, organic coconut oil, sea salt.',
    distributorName: 'Copper Kettle Roasters',
    distributorAddress: '205 Pike St, Seattle, WA 98101'
  };
}

function renderSimulator() {
  const simState = buildSimState();
  const res = evaluateNutritionLabel(simState, FDA_DV, FDA_ALLERGENS);
  const tbody = $('sim-results-body');
  tbody.textContent = '';

  const keys = ['calories', 'totalFat', 'cholesterol', 'sodium', 'dietaryFiber'];
  for (const k of keys) {
    const r1 = res.perServing.map[k];
    const r2 = res.perContainer.map[k];
    const tr = document.createElement('tr');
    const cols = [
      r1.label,
      `${r1.unrounded}${r1.unit}`,
      `${r1.display}${r1.dvDisplay ? ` (${r1.dvDisplay})` : ''}`,
      `${r2.unrounded}${r2.unit}`,
      `${r2.display}${r2.dvDisplay ? ` (${r2.dvDisplay})` : ''}`
    ];
    for (const c of cols) {
      const td = document.createElement('td');
      td.textContent = c;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

renderDvReferenceTable();
renderAllergenMatrix();
renderSimulator();

for (const id of ['sim-spc', 'sim-cal', 'sim-fat', 'sim-chol', 'sim-sod', 'sim-fib']) {
  $(id).addEventListener('input', renderSimulator);
}

$('btn-load-workbench').addEventListener('click', () => {
  const payload = { format: 'nutrilabel-local-v1', exportedAt: new Date().toISOString(), state: buildSimState() };
  sessionStorage.setItem(TRANSFER_KEY, JSON.stringify(payload));
  window.location.href = '../';
});
