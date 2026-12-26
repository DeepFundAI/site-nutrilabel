// Pure client-side export & strict whitelist JSON import helpers (zero network calls, CSP connect-src 'none' safe)
import { createBlankState, FIELD_LIMITS, VALID_FORMATS } from './fda-engine.mjs';

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadSvgFile(svgString, filename) {
  triggerBlobDownload(new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }), filename);
}

export function downloadPdfBytes(pdfBytes, filename) {
  triggerBlobDownload(new Blob([pdfBytes], { type: 'application/pdf' }), filename);
}

export function downloadCsvText(csvString, filename) {
  triggerBlobDownload(new Blob([csvString], { type: 'text/csv;charset=utf-8' }), filename);
}

export function downloadJsonFile(dataObj, filename) {
  triggerBlobDownload(new Blob([JSON.stringify(dataObj, null, 2) + '\n'], { type: 'application/json;charset=utf-8' }), filename);
}

export function downloadPng300Dpi(svgString, widthPt, heightPt, filename) {
  return new Promise((resolve, reject) => {
    const pxPerPt = 300 / 72;
    const targetW = Math.max(480, Math.round(widthPt * pxPerPt));
    const targetH = Math.max(300, Math.round(heightPt * pxPerPt));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);

    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error('PNG_ENCODE_FAILED'));
        triggerBlobDownload(blob, filename);
        resolve({ width: targetW, height: targetH, dpi: 300 });
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('SVG_IMAGE_DECODE_FAILED'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);
  });
}

export function sanitizeFilename(name, fallback = 'nutrilabel') {
  const cleaned = String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 44);
  return cleaned || fallback;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function parseImportedNutriJson(text, allergenDict, templatesDict) {
  if (typeof text !== 'string' || text.length > 200000) {
    throw new Error('File exceeds 200 KB limit or is invalid. Current label preserved.');
  }
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('Malformed JSON syntax. Current label preserved.');
  }
  if (!isPlainObject(obj) || obj.format !== 'nutrilabel-local-v1' || !isPlainObject(obj.state)) {
    throw new Error('Unrecognized file format. Import a JSON backup exported by NutriLabel Local.');
  }

  const s = obj.state;
  const blank = createBlankState();
  const validTemplates = new Set(templatesDict.templates.map((t) => t.id));
  const validAllergens = new Set(allergenDict.allergens.map((a) => a.id));

  if (typeof s.productName !== 'string') throw new Error('Import rejected: productName must be a string.');
  const fieldSpecs = [
    ['productName', FIELD_LIMITS.productName],
    ['netWeight', FIELD_LIMITS.netWeight],
    ['servingSize', FIELD_LIMITS.servingSize],
    ['ingredients', FIELD_LIMITS.ingredients],
    ['distributorName', FIELD_LIMITS.distributorName],
    ['distributorAddress', FIELD_LIMITS.distributorAddress]
  ];
  const cleanedFields = {};
  for (const [field, maxLen] of fieldSpecs) {
    if (s[field] !== undefined && typeof s[field] !== 'string') {
      throw new Error(`Import rejected: ${field} must be a string.`);
    }
    const val = (s[field] || '').trim();
    if (val.length > maxLen) {
      throw new Error(`Import rejected: ${field} exceeds maximum ${maxLen} characters (got ${val.length}).`);
    }
    cleanedFields[field] = val;
  }
  const format = s.format === undefined ? 'standard-vertical' : s.format;
  if (!VALID_FORMATS.includes(format)) throw new Error('Import rejected: invalid FDA label format.');
  const templateId = s.templateId === undefined ? 'avery-5164' : s.templateId;
  if (!validTemplates.has(templateId)) throw new Error('Import rejected: invalid US templateId.');

  const spc = Number(s.servingsPerContainer ?? 1);
  if (!Number.isFinite(spc) || spc <= 0 || spc > 999) {
    throw new Error('Import rejected: servingsPerContainer must be between 0.1 and 999.');
  }

  if (!isPlainObject(s.nutrients)) throw new Error('Import rejected: nutrients object is required.');
  const nutrients = { ...blank.nutrients };
  for (const key of Object.keys(blank.nutrients)) {
    if (s.nutrients[key] !== undefined) {
      const v = Number(s.nutrients[key]);
      if (!Number.isFinite(v) || v < 0 || v > 100000) {
        throw new Error(`Import rejected: nutrient "${key}" out of valid range.`);
      }
      nutrients[key] = v;
    }
  }

  const manualAllergens = [];
  if (s.manualAllergens !== undefined) {
    if (!Array.isArray(s.manualAllergens) || s.manualAllergens.length > 9) {
      throw new Error('Import rejected: manualAllergens must be an array of at most 9 IDs.');
    }
    for (const aid of s.manualAllergens) {
      if (typeof aid !== 'string' || !validAllergens.has(aid)) {
        throw new Error(`Import rejected: unknown allergen ID "${aid}".`);
      }
      if (!manualAllergens.includes(aid)) manualAllergens.push(aid);
    }
  }

  if (obj.exportedAt !== undefined && (typeof obj.exportedAt !== 'string' || obj.exportedAt.length > 40)) {
    throw new Error('Import rejected: invalid exportedAt timestamp.');
  }

  return {
    format: obj.format,
    exportedAt: obj.exportedAt || '',
    state: {
      ...blank,
      productName: cleanedFields.productName,
      netWeight: cleanedFields.netWeight,
      format,
      templateId,
      servingsPerContainer: Number(spc.toFixed(2)),
      servingsPrefixAbout: Boolean(s.servingsPrefixAbout),
      servingSize: cleanedFields.servingSize,
      showProteinDv: Boolean(s.showProteinDv),
      nutrients,
      ingredients: cleanedFields.ingredients,
      manualAllergens,
      distributorName: cleanedFields.distributorName,
      distributorAddress: cleanedFields.distributorAddress
    }
  };
}
