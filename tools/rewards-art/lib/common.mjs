// Shared deterministic SVG helper utilities for SignVoice reward artwork.
// Zero external dependencies, pure SVG 1.1 compatible with browsers and flutter_svg.

export const f = (n) => {
  const s = Number(n).toFixed(1);
  return s.endsWith('.0') ? s.slice(0, -2) : s;
};

export function polar(cx, cy, r, deg) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

export function starPoints(cx, cy, outerR, innerR, points = 4, rotDeg = 0) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const deg = rotDeg + (i * 180) / points;
    const [x, y] = polar(cx, cy, r, deg);
    pts.push(`${f(x)},${f(y)}`);
  }
  return pts.join(' ');
}

export function sparkle(cx, cy, r, fill = '#ffffff', opacity = 0.95) {
  const ir = r * 0.24;
  return `<polygon points="${starPoints(cx, cy, r, ir, 4, 0)}" fill="${fill}" opacity="${f(opacity)}"/>`;
}

export function diamond(cx, cy, rx, ry, fill, stroke = '', sw = 0) {
  const pts = `${f(cx)},${f(cy - ry)} ${f(cx + rx)},${f(cy)} ${f(cx)},${f(cy + ry)} ${f(cx - rx)},${f(cy)}`;
  const st = stroke ? ` stroke="${stroke}" stroke-width="${f(sw)}" stroke-linejoin="round"` : '';
  return `<polygon points="${pts}" fill="${fill}"${st}/>`;
}

export function facetedGem(cx, cy, rx, ry, colors, stroke = '#1e1b3a', sw = 1.8) {
  const [light, mid, dark, shine] = colors;
  const ix = rx * 0.52;
  const iy = ry * 0.52;
  return [
    `<polygon points="${f(cx)},${f(cy - ry)} ${f(cx + rx)},${f(cy)} ${f(cx)},${f(cy + ry)} ${f(cx - rx)},${f(cy)}" fill="${mid}" stroke="${stroke}" stroke-width="${f(sw)}" stroke-linejoin="round"/>`,
    `<polygon points="${f(cx)},${f(cy - ry)} ${f(cx + rx)},${f(cy)} ${f(cx + ix)},${f(cy)} ${f(cx)},${f(cy - iy)}" fill="${light}" opacity="0.85"/>`,
    `<polygon points="${f(cx)},${f(cy - ry)} ${f(cx)},${f(cy - iy)} ${f(cx - ix)},${f(cy)} ${f(cx - rx)},${f(cy)}" fill="${shine}" opacity="0.92"/>`,
    `<polygon points="${f(cx + rx)},${f(cy)} ${f(cx)},${f(cy + ry)} ${f(cx)},${f(cy + iy)} ${f(cx + ix)},${f(cy)}" fill="${dark}" opacity="0.78"/>`,
    `<polygon points="${f(cx)},${f(cy - iy)} ${f(cx + ix)},${f(cy)} ${f(cx)},${f(cy + iy)} ${f(cx - ix)},${f(cy)}" fill="${light}" opacity="0.55"/>`,
    `<circle cx="${f(cx - rx * 0.24)}" cy="${f(cy - ry * 0.28)}" r="${f(Math.min(rx, ry) * 0.16)}" fill="#ffffff" opacity="0.95"/>`,
  ].join('');
}

export function linearGrad(id, stops, x1 = '0%', y1 = '0%', x2 = '100%', y2 = '100%') {
  const body = stops
    .map(([off, color, op]) =>
      op !== undefined
        ? `<stop offset="${off}%" stop-color="${color}" stop-opacity="${op}"/>`
        : `<stop offset="${off}%" stop-color="${color}"/>`,
    )
    .join('');
  return `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${body}</linearGradient>`;
}

export function radialGrad(id, stops, cx = '50%', cy = '50%', r = '50%', fx, fy) {
  const fAttr = fx !== undefined && fy !== undefined ? ` fx="${fx}" fy="${fy}"` : '';
  const body = stops
    .map(([off, color, op]) =>
      op !== undefined
        ? `<stop offset="${off}%" stop-color="${color}" stop-opacity="${op}"/>`
        : `<stop offset="${off}%" stop-color="${color}"/>`,
    )
    .join('');
  return `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}"${fAttr}>${body}</radialGradient>`;
}

export function wrapSvg(viewBox, title, defs, body) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">` +
    `<title>${escapeXml(title)}</title>` +
    `<defs>${defs}</defs>` +
    body +
    `</svg>`
  );
}

export function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Mirror a fragment horizontally around cx using a group transform
export function mirrorX(cx, content) {
  return `${content}<g transform="translate(${f(cx * 2)},0) scale(-1,1)">${content}</g>`;
}
