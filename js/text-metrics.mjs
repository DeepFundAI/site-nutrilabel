// Text measurement, zero-truncation wrapping & 4 US FDA 21 CFR 101.9 panel layout primitives

const NARROW = new Set('ilI!.,;:\'|()[]fjrt ');
const WIDE = new Set('WMmw@#%QGODH');

export function measureTextPt(str, fs, bold = false) {
  let units = 0;
  let digitUnits = 0;
  for (const ch of String(str || '')) {
    if (ch >= '0' && ch <= '9') {
      // Helvetica / Helvetica-Bold tabular numerals are 556/1000 em across 0-9
      digitUnits += 0.56;
    } else if (NARROW.has(ch)) {
      units += 0.30;
    } else if (WIDE.has(ch)) {
      units += 0.82;
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.68;
    } else if (ch.charCodeAt(0) >= 0xC0 && ch.charCodeAt(0) <= 0xDE && ch.charCodeAt(0) !== 0xD7) {
      units += 0.68;
    } else if (ch === '°') {
      units += 0.40;
    } else if (ch === '±' || ch === '×' || ch === 'µ' || ch === 'μ') {
      units += 0.58;
    } else {
      units += 0.53;
    }
  }
  return (digitUnits + units * (bold ? 1.09 : 1.02)) * fs;
}

function splitLongToken(token, maxW, fs, bold) {
  if (measureTextPt(token, fs, bold) <= maxW) return [token];
  const parts = [];
  const segs = token.split(/(?<=[/\-,])/);
  let cur = '';
  for (const seg of segs) {
    if (!cur) {
      cur = seg;
    } else if (measureTextPt(cur + seg, fs, bold) <= maxW) {
      cur += seg;
    } else {
      parts.push(cur);
      cur = seg;
    }
  }
  if (cur) parts.push(cur);
  // Hard fallback if single segment without delimiter still exceeds maxW
  const out = [];
  for (const p of parts) {
    if (measureTextPt(p, fs, bold) <= maxW) {
      out.push(p);
    } else {
      let chunk = '';
      for (const ch of p) {
        if (chunk && measureTextPt(chunk + ch, fs, bold) > maxW) {
          out.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      if (chunk) out.push(chunk);
    }
  }
  return out;
}

export function wrapTextNoTruncate(text, maxW, fs, bold = false) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let cur = '';
  for (const w of words) {
    const pieces = splitLongToken(w, maxW, fs, bold);
    for (const p of pieces) {
      const cand = cur ? `${cur} ${p}` : p;
      if (!cur || measureTextPt(cand, fs, bold) <= maxW) {
        cur = cand;
      } else {
        lines.push(cur);
        cur = p;
      }
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function fitWrappedText(text, maxW, maxH, maxFs, minFs = 3.2, bold = false, lhMult = 1.2) {
  for (let fs = maxFs; fs >= minFs; fs -= 0.25) {
    const lines = wrapTextNoTruncate(text, maxW, fs, bold);
    const lh = fs * lhMult;
    if (lines.length * lh <= maxH + 0.2) {
      return { fs: Number(fs.toFixed(2)), lh, lines, totalH: lines.length * lh, overflowed: false };
    }
  }
  const lines = wrapTextNoTruncate(text, maxW, minFs, bold);
  const lh = minFs * 1.12;
  const totalH = lines.length * lh;
  return { fs: minFs, lh, lines, totalH, overflowed: totalH > maxH + 0.5 };
}

export function fitSingleLineFs(text, maxW, maxFs, minFs = 3.5, bold = false) {
  let fs = maxFs;
  while (fs > minFs && measureTextPt(text, fs, bold) > maxW) {
    fs = Number((fs - 0.25).toFixed(2));
  }
  return Math.max(minFs, fs);
}

export function pushLine(out, x1, y1, x2, y2, width = 0.5, color = '#000000') {
  out.lines.push({ x1, y1, x2, y2, width, color });
}

export function pushRect(out, x, y, w, h, fill = '#000000', stroke = '', strokeWidth = 0.5) {
  out.rects.push({ x, y, w, h, fill, stroke, strokeWidth });
}

export function pushText(out, x, y, text, fs, bold = false, color = '#000000', align = 'left', italic = false) {
  out.texts.push({ x, y, text: String(text ?? ''), fs: Number(fs.toFixed(2)), bold, italic, color, align });
}

export function pushRichText(out, x, y, spans, fs, color = '#000000', align = 'left') {
  const normSpans = spans.filter((s) => s && s.text).map((s) => ({
    text: String(s.text),
    bold: Boolean(s.bold),
    italic: Boolean(s.italic)
  }));
  out.texts.push({
    x,
    y,
    text: normSpans.map((s) => s.text).join(''),
    spans: normSpans,
    fs: Number(fs.toFixed(2)),
    bold: normSpans.some((s) => s.bold),
    italic: normSpans.some((s) => s.italic),
    color,
    align
  });
}
