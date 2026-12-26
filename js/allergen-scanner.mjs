// FASTER Act 9 Major Food Allergens scanner (FD&C Act Sec. 403(w) + FDA Jan 6, 2025 Edition 5 Guidance)

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripExclusions(lowerText, exclusions) {
  let cleaned = lowerText;
  const sorted = [...(exclusions || [])].sort((a, b) => b.length - a.length);
  for (const ex of sorted) {
    const rx = new RegExp(`\\b${escapeRegExp(ex.toLowerCase())}\\b`, 'gi');
    cleaned = cleaned.replace(rx, (m) => ' '.repeat(m.length));
  }
  return cleaned;
}

export function scanIngredientsForAllergens(ingredientsText, allergenDict, manualIds = []) {
  const raw = String(ingredientsText || '');
  const lower = raw.toLowerCase();
  const detected = [];
  const highlights = [];
  const notices = [];

  // Explicit FDA Jan 6, 2025 Edition 5 tree-nut exclusion notices (coconut, chestnut, hickory nut)
  const hasCoconut = /\bcoconut\b/i.test(raw);
  const hasEd5Chestnut = /\b(?<!water\s)chestnuts?\b/i.test(raw);
  const hasHickory = /\bhickory\s+nuts?\b/i.test(raw);
  const edition5ExcludedTerms = [];
  if (hasCoconut) edition5ExcludedTerms.push('Coconut');
  if (hasEd5Chestnut) edition5ExcludedTerms.push('Chestnut');
  if (hasHickory) edition5ExcludedTerms.push('Hickory nut');
  if (edition5ExcludedTerms.length > 0) {
    const labelList = edition5ExcludedTerms.join(', ');
    notices.push({
      level: 'info',
      code: 'TREE_NUT_EXCLUDED_EDITION5_2025',
      text: `${labelList} detected: excluded from Tree Nuts per FDA January 6, 2025 Final Guidance (Food Allergen Q&A, Edition 5).`
    });
  }

  for (const alg of allergenDict.allergens) {
    const cleaned = stripExclusions(lower, alg.exclusions);
    const matchedTerms = [];
    const speciesSet = new Set();

    const sortedKw = [...alg.keywords].sort((a, b) => b.length - a.length);
    for (const kw of sortedKw) {
      const rx = new RegExp(`\\b${escapeRegExp(kw.toLowerCase())}\\b`, 'gi');
      let m;
      while ((m = rx.exec(cleaned)) !== null) {
        const term = raw.slice(m.index, m.index + m[0].length);
        if (!matchedTerms.includes(term.toLowerCase())) {
          matchedTerms.push(term.toLowerCase());
        }
        highlights.push({
          start: m.index,
          end: m.index + m[0].length,
          allergenId: alg.id,
          allergenName: alg.name,
          term
        });
        if (alg.speciesMap && alg.speciesMap[kw.toLowerCase()]) {
          speciesSet.add(alg.speciesMap[kw.toLowerCase()]);
        }
      }
    }

    const isManual = Array.isArray(manualIds) && manualIds.includes(alg.id);
    if (matchedTerms.length > 0 || isManual) {
      const species = Array.from(speciesSet);
      const displayLabel = alg.requiresSpecies && species.length > 0
        ? `${alg.name} (${species.join(', ')})`
        : alg.name;

      detected.push({
        id: alg.id,
        name: alg.name,
        displayLabel,
        species,
        matchedTerms,
        source: matchedTerms.length > 0 ? (isManual ? 'auto+manual' : 'auto') : 'manual',
        requiresSpecies: Boolean(alg.requiresSpecies),
        effectiveNote: alg.effectiveNote
      });

      if (alg.requiresSpecies && species.length === 0) {
        notices.push({
          level: 'warn',
          code: `MISSING_SPECIES_${alg.id.toUpperCase()}`,
          text: `${alg.name} detected without specific species/type (FD&C Act 403(w) requires naming the exact species/nut type, e.g., Salmon, Shrimp, Almonds).`
        });
      }
    }
  }

  // Merge non-overlapping highlight spans for UI rendering
  highlights.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const mergedHighlights = [];
  for (const h of highlights) {
    const prev = mergedHighlights[mergedHighlights.length - 1];
    if (!prev || h.start >= prev.end) {
      mergedHighlights.push(h);
    }
  }

  const containsStatement = detected.length > 0
    ? `Contains: ${detected.map((d) => d.displayLabel).join(', ')}.`
    : 'Contains: None of the 9 US major food allergens detected.';

  const shortContains = detected.length > 0
    ? `Contains: ${detected.map((d) => d.displayLabel).join(', ')}.`
    : '';

  return {
    detected,
    detectedIds: detected.map((d) => d.id),
    highlights: mergedHighlights,
    notices,
    hasCoconutExcluded: hasCoconut,
    edition5ExcludedTerms,
    containsStatement,
    shortContains
  };
}
