// Pure vector SVG renderer consuming the exact same layout primitives as PDF 1.4

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function f(n) {
  return Number(n).toFixed(2);
}

export function renderLayoutToSvg(layout, { ariaLabel = 'FDA Nutrition Facts Label' } = {}) {
  const { box, rects, lines, texts } = layout;
  const parts = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(box.w)} ${f(box.h)}" width="${f(box.w)}pt" height="${f(box.h)}pt" role="img" aria-label="${escXml(ariaLabel)}">`,
    `<rect x="0" y="0" width="${f(box.w)}" height="${f(box.h)}" fill="#FFFFFF"/>`,
    `<rect x="${f(box.x + box.border / 2)}" y="${f(box.y + box.border / 2)}" width="${f(box.w - box.border)}" height="${f(box.h - box.border)}" fill="#FFFFFF" stroke="#000000" stroke-width="${f(box.border)}"/>`
  ];

  for (const r of rects) {
    const fillAttr = r.fill ? ` fill="${r.fill}"` : ' fill="none"';
    const strokeAttr = r.stroke ? ` stroke="${r.stroke}" stroke-width="${f(r.strokeWidth || 0.5)}"` : '';
    parts.push(`<rect x="${f(r.x)}" y="${f(r.y)}" width="${f(r.w)}" height="${f(r.h)}"${fillAttr}${strokeAttr}/>`);
  }

  for (const ln of lines) {
    parts.push(`<line x1="${f(ln.x1)}" y1="${f(ln.y1)}" x2="${f(ln.x2)}" y2="${f(ln.y2)}" stroke="${ln.color || '#000000'}" stroke-width="${f(ln.width || 0.5)}"/>`);
  }

  for (const t of texts) {
    const anchor = t.align === 'center' ? 'middle' : t.align === 'right' ? 'end' : 'start';
    if (Array.isArray(t.spans) && t.spans.length > 0) {
      const inner = t.spans.map((sp) => {
        const attrs = [];
        if (sp.italic) attrs.push('font-style="italic"');
        if (sp.bold) attrs.push('font-weight="700"');
        return attrs.length > 0
          ? `<tspan ${attrs.join(' ')}>${escXml(sp.text)}</tspan>`
          : escXml(sp.text);
      }).join('');
      parts.push(
        `<text x="${f(t.x)}" y="${f(t.y)}" font-family="Helvetica, Arial, sans-serif" font-size="${f(t.fs)}" font-weight="400" fill="${t.color || '#000000'}" text-anchor="${anchor}">${inner}</text>`
      );
    } else {
      const weight = t.bold ? '700' : '400';
      const styleAttr = t.italic ? ' font-style="italic"' : '';
      parts.push(
        `<text x="${f(t.x)}" y="${f(t.y)}" font-family="Helvetica, Arial, sans-serif" font-size="${f(t.fs)}" font-weight="${weight}"${styleAttr} fill="${t.color || '#000000'}" text-anchor="${anchor}">${escXml(t.text)}</text>`
      );
    }
  }

  parts.push('</svg>');
  return parts.join('\n');
}
