// 16 Ornate TikTok-Live Avatar Frames (512x512 viewBox).
// Transparent centre: avatar circle = centre 70% (radius 179 at 256,256).
// Every glow halo has 0 opacity inside r < 172 so the avatar face is 100% unobstructed.

import { f, polar, starPoints, sparkle, facetedGem, linearGrad, radialGrad, wrapSvg, mirrorX } from './common.mjs';

export const FRAME_SPECS = [
  { key: 'bronze', tier: 'COMMON', name: 'Viền Đồng Cổ Điển' },
  { key: 'silver', tier: 'COMMON', name: 'Viền Bạc Ánh Trăng' },
  { key: 'gold', tier: 'RARE', name: 'Viền Hoàng Kim' },
  { key: 'emerald', tier: 'RARE', name: 'Viền Ngọc Lục Bảo' },
  { key: 'sapphire', tier: 'RARE', name: 'Viền Lam Ngọc' },
  { key: 'ruby', tier: 'RARE', name: 'Viền Hồng Ngọc' },
  { key: 'laurel', tier: 'RARE', name: 'Vòng Nguyệt Quế' },
  { key: 'crystal', tier: 'EPIC', name: 'Pha Lê Băng Giá' },
  { key: 'flame', tier: 'EPIC', name: 'Liệt Hỏa Rực Cháy' },
  { key: 'aurora', tier: 'EPIC', name: 'Cực Quang Phương Bắc' },
  { key: 'wings', tier: 'EPIC', name: 'Đôi Cánh Thiên Thần' },
  { key: 'galaxy', tier: 'EPIC', name: 'Tinh Vân Ngân Hà' },
  { key: 'rainbow', tier: 'LEGEND', name: 'Hào Quang Cầu Vồng' },
  { key: 'dragon', tier: 'LEGEND', name: 'Long Vương Huyền Thoại' },
  { key: 'phoenix', tier: 'LEGEND', name: 'Phượng Hoàng Tái Sinh' },
  { key: 'legend', tier: 'LEGEND', name: 'Vương Miện Huyền Thoại' },
];

// Annular radial glow (strictly transparent inside r <= 170, peaks on the frame ring, fades to 0 before edge 256)
function ringAuraGrad(id, c1, op1, c2 = c1, op2 = op1 * 0.45) {
  return radialGrad(id, [
    [0, c1, 0],
    [66, c1, 0],
    [74, c1, op1],
    [84, c2, op2],
    [98, c2, 0],
    [100, c2, 0],
  ]);
}

// Reusable double-bevelled metallic ring sitting right around avatar radius 179 (inner edge 175, outer edge 205)
function baseMetallicRing(metalId, darkStroke, hiStroke, innerAccent = '#ffffff', width = 26) {
  const r = 190;
  const rIn = r - width / 2;
  const rOut = r + width / 2;
  return [
    // Subtle dark outer shadow ring so bright metals stay crisp on white backgrounds
    `<circle cx="256" cy="256" r="${f(rOut + 2)}" fill="none" stroke="${darkStroke}" stroke-width="5" opacity="0.72"/>`,
    // Main bevelled metallic band
    `<circle cx="256" cy="256" r="${f(r)}" fill="none" stroke="url(#${metalId})" stroke-width="${f(width)}"/>`,
    // Recessed inner track
    `<circle cx="256" cy="256" r="${f(r)}" fill="none" stroke="${darkStroke}" stroke-width="3.2" opacity="0.45"/>`,
    // Crisp specular inner & outer bevel edges
    `<circle cx="256" cy="256" r="${f(rOut - 2.5)}" fill="none" stroke="${hiStroke}" stroke-width="2.4" opacity="0.88"/>`,
    `<circle cx="256" cy="256" r="${f(rIn + 2.5)}" fill="none" stroke="${innerAccent}" stroke-width="2.2" opacity="0.82"/>`,
    // Inner dark keyline sealing the avatar circle edge at r=175..178
    `<circle cx="256" cy="256" r="${f(rIn)}" fill="none" stroke="${darkStroke}" stroke-width="3.2" opacity="0.92"/>`,
  ].join('');
}

// Ring of tiny metallic beads / studs
function ringStuds(count, r, studR, fill, stroke, startDeg = 0, skipAngles = []) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const deg = (startDeg + (i * 360) / count) % 360;
    if (skipAngles.some((a) => Math.min(Math.abs(deg - a), 360 - Math.abs(deg - a)) < 14)) continue;
    const [x, y] = polar(256, 256, r, deg);
    out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(studR)}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`);
  }
  return out.join('');
}

// Royal sculpted crown sitting atop the frame (y: 12..86)
function topCrown(metalId, dark, gemColors, scale = 1, yOffset = 0) {
  const g = [
    `<path d="M188 78 L174 34 L214 54 L234 22 L256 46 L278 22 L298 54 L338 34 L324 78 C302 68 279 64 256 64 C233 64 210 68 188 78 Z" fill="url(#${metalId})" stroke="${dark}" stroke-width="4.2" stroke-linejoin="round"/>`,
    `<path d="M196 74 L186 44 L216 59 L235 31 L256 52 L277 31 L296 59 L326 44 L316 74" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.65"/>`,
    `<circle cx="174" cy="31" r="6" fill="#fffbe6" stroke="${dark}" stroke-width="2.4"/>`,
    `<circle cx="234" cy="19" r="7" fill="#fffbe6" stroke="${dark}" stroke-width="2.4"/>`,
    `<circle cx="278" cy="19" r="7" fill="#fffbe6" stroke="${dark}" stroke-width="2.4"/>`,
    `<circle cx="338" cy="31" r="6" fill="#fffbe6" stroke="${dark}" stroke-width="2.4"/>`,
    facetedGem(256, 56, 13, 15, gemColors, dark, 2.5),
    facetedGem(215, 64, 7.5, 9, gemColors, dark, 2),
    facetedGem(297, 64, 7.5, 9, gemColors, dark, 2),
  ].join('');
  if (scale === 1 && yOffset === 0) return g;
  return `<g transform="translate(256,${f(68 + yOffset)}) scale(${f(scale)}) translate(-256,-68)">${g}</g>`;
}

// Bottom ornate heraldic ribbon + gem clasp (y: 422..498)
function bottomRibbon(metalId, ribbonId, dark, gemColors) {
  const halfRibbon = [
    `<path d="M256 436 C224 436 196 446 172 464 L190 474 L182 492 C206 479 231 471 256 471 Z" fill="url(#${ribbonId})" stroke="${dark}" stroke-width="3.6" stroke-linejoin="round"/>`,
    `<path d="M250 444 C226 446 205 453 185 465" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity="0.5"/>`,
  ].join('');
  return [
    mirrorX(256, halfRibbon),
    `<path d="M222 440 C236 429 276 429 290 440 L278 470 C268 477 244 477 234 470 Z" fill="url(#${metalId})" stroke="${dark}" stroke-width="3.6" stroke-linejoin="round"/>`,
    facetedGem(256, 452, 12, 14, gemColors, dark, 2.4),
  ].join('');
}

// Sweeping baroque side flourish curling outward along left edge (mirrored to right)
function sideScrollwork(metalId, dark, reach = 1) {
  const half = [
    `<path d="M70 198 C44 176 26 198 36 220 C44 234 58 232 62 222 C49 224 44 212 52 204 C60 198 68 206 68 216" fill="none" stroke="${dark}" stroke-width="11" stroke-linecap="round"/>`,
    `<path d="M70 198 C44 176 26 198 36 220 C44 234 58 232 62 222 C49 224 44 212 52 204 C60 198 68 206 68 216" fill="none" stroke="url(#${metalId})" stroke-width="6.5" stroke-linecap="round"/>`,
    `<path d="M70 314 C44 336 26 314 36 292 C44 278 58 280 62 290 C49 288 44 300 52 308 C60 314 68 306 68 296" fill="none" stroke="${dark}" stroke-width="11" stroke-linecap="round"/>`,
    `<path d="M70 314 C44 336 26 314 36 292 C44 278 58 280 62 290 C49 288 44 300 52 308 C60 314 68 306 68 296" fill="none" stroke="url(#${metalId})" stroke-width="6.5" stroke-linecap="round"/>`,
    `<path d="M66 238 L34 256 L66 274 Z" fill="url(#${metalId})" stroke="${dark}" stroke-width="3.4" stroke-linejoin="round"/>`,
  ].join('');
  if (reach === 1) return mirrorX(256, half);
  return mirrorX(256, `<g transform="translate(66,256) scale(${f(reach)}) translate(-66,-256)">${half}</g>`);
}

// Layered feathered wing for left side (extends out to x~10), mirrored to right
function featheredWing(wingId, innerId, dark, yShift = 0) {
  const half = [
    // Primary upper dramatic feathers sweeping out & up
    `<path d="M76 218 C46 154 20 112 10 122 C8 148 24 182 54 218 C22 184 8 188 12 208 C22 224 42 238 66 248 C30 236 16 244 22 262 C34 274 52 280 72 282 C38 282 28 294 38 310 C50 318 66 316 80 308 C54 322 50 338 66 346 C80 346 92 336 98 322 Z" fill="url(#${wingId})" stroke="${dark}" stroke-width="4" stroke-linejoin="round"/>`,
    // Secondary inner layered feather coverts
    `<path d="M84 228 C62 184 42 156 32 162 C36 184 52 208 72 232 C46 210 34 214 38 228 C48 242 64 250 80 256 C52 252 44 260 50 272 C60 280 74 282 86 280 C64 288 60 300 72 308 C82 308 92 300 96 290 Z" fill="url(#${innerId})" stroke="${dark}" stroke-width="2.6" stroke-linejoin="round" opacity="0.92"/>`,
    // Luminous specular feather spines
    `<path d="M70 214 C48 176 28 146 18 134" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" opacity="0.72"/>`,
    `<path d="M66 244 C44 228 28 214 19 204" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity="0.65"/>`,
    `<path d="M68 274 C48 266 34 260 28 256" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity="0.58"/>`,
  ].join('');
  const wrapped = yShift ? `<g transform="translate(0,${f(yShift)})">${half}</g>` : half;
  return mirrorX(256, wrapped);
}

const FRAME_BUILDERS = {
  bronze() {
    const dark = '#3d1c09';
    const gem = ['#ffe7c2', '#e08b46', '#7d3a12', '#fff9ed'];
    const defs = [
      ringAuraGrad('aura', '#e69553', 0.34, '#a65522', 0.14),
      linearGrad('metal', [[0, '#fce0be'], [24, '#d99357'], [54, '#a65c29'], [82, '#6b3512'], [100, '#e3a56b']], '10%', '0%', '90%', '100%'),
      linearGrad('rib', [[0, '#b5632c'], [50, '#783913'], [100, '#4f2209']], '0%', '0%', '100%', '100%'),
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="252" fill="url(#aura)"/>`,
      sideScrollwork('metal', dark, 0.92),
      baseMetallicRing('metal', dark, '#ffe8cb', '#f7c58f', 26),
      ringStuds(16, 190, 4.4, '#ffebd1', dark, 0, [0, 90, 180, 270]),
      // Top forged bronze heraldic shield clasp
      `<path d="M222 68 L256 32 L290 68 L278 88 L256 80 L234 88 Z" fill="url(#metal)" stroke="${dark}" stroke-width="4" stroke-linejoin="round"/>`,
      facetedGem(256, 62, 11, 13, gem, dark, 2.2),
      // Side bronze diamond clasps
      facetedGem(66, 256, 10, 12, gem, dark, 2.2),
      facetedGem(446, 256, 10, 12, gem, dark, 2.2),
      bottomRibbon('metal', 'rib', dark, gem),
      sparkle(114, 106, 9, '#fff0d6', 0.85),
      sparkle(402, 110, 8, '#ffe0b3', 0.8),
    ].join('');
    return { defs, body };
  },

  silver() {
    const dark = '#1f2c47';
    const gem = ['#e0f6ff', '#7ec8f5', '#2a5699', '#ffffff'];
    const defs = [
      ringAuraGrad('aura', '#a5d8ff', 0.42, '#4c78bd', 0.18),
      linearGrad('metal', [[0, '#ffffff'], [22, '#dbeafe'], [50, '#9ab5d9'], [78, '#55719c'], [100, '#e5f0ff']], '12%', '0%', '88%', '100%'),
      linearGrad('rib', [[0, '#6285bd'], [50, '#365082'], [100, '#1e3054']], '0%', '0%', '100%', '100%'),
    ].join('');
    // Twin lunar crescent side filigree
    const sideCrescent = [
      `<path d="M62 210 C22 222 18 290 62 302 C38 282 40 230 62 210 Z" fill="url(#metal)" stroke="${dark}" stroke-width="3.6" stroke-linejoin="round"/>`,
      sparkle(28, 256, 10, '#ffffff', 0.94),
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="252" fill="url(#aura)"/>`,
      mirrorX(256, sideCrescent),
      baseMetallicRing('metal', dark, '#ffffff', '#dbeafe', 24),
      `<circle cx="256" cy="256" r="190" fill="none" stroke="#ffffff" stroke-width="2" stroke-dasharray="10 10" opacity="0.72"/>`,
      ringStuds(12, 190, 4, '#ffffff', dark, 15, [0, 180]),
      // Delicate lunar tiara at top
      `<path d="M204 74 C220 46 238 30 256 20 C274 30 292 46 308 74 C288 64 272 60 256 60 C240 60 224 64 204 74 Z" fill="url(#metal)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      `<path d="M236 46 A22 22 0 1 0 276 46 A16 16 0 1 1 236 46 Z" fill="#ffffff" stroke="${dark}" stroke-width="2"/>`,
      facetedGem(256, 62, 11, 14, gem, dark, 2.2),
      bottomRibbon('metal', 'rib', dark, gem),
      sparkle(108, 102, 11, '#ffffff', 0.95),
      sparkle(406, 108, 9, '#bae6fd', 0.9),
      sparkle(414, 396, 8, '#ffffff', 0.85),
    ].join('');
    return { defs, body };
  },

  gold() {
    const dark = '#4a2304';
    const gem = ['#fecdd3', '#f43f5e', '#881337', '#fff1f2'];
    const defs = [
      ringAuraGrad('aura', '#ffd747', 0.52, '#f59e0b', 0.24),
      linearGrad('metal', [[0, '#fff9c4'], [20, '#ffda47'], [50, '#e39a12'], [78, '#965207'], [100, '#ffe878']], '10%', '0%', '90%', '100%'),
      linearGrad('rib', [[0, '#dc2626'], [50, '#991b1b'], [100, '#5c0e0e']], '0%', '0%', '100%', '100%'),
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="254" fill="url(#aura)"/>`,
      sideScrollwork('metal', dark, 1.05),
      baseMetallicRing('metal', dark, '#fffbe0', '#fde68a', 28),
      ringStuds(16, 190, 4.8, '#fff7cc', dark, 0, [0, 90, 180, 270]),
      topCrown('metal', dark, gem, 1.04, -4),
      facetedGem(62, 256, 12, 15, gem, dark, 2.4),
      facetedGem(450, 256, 12, 15, gem, dark, 2.4),
      bottomRibbon('metal', 'rib', dark, gem),
      sparkle(104, 96, 12, '#fffbe6', 0.96),
      sparkle(412, 102, 10, '#fde047', 0.92),
      sparkle(96, 404, 9, '#fef08a', 0.88),
      sparkle(416, 400, 10, '#ffffff', 0.92),
    ].join('');
    return { defs, body };
  },

  emerald() {
    const dark = '#063326';
    const gem = ['#a7f3d0', '#10b981', '#047857', '#ecfdf5'];
    const defs = [
      ringAuraGrad('aura', '#34d399', 0.52, '#059669', 0.22),
      linearGrad('metal', [[0, '#fff4b8'], [25, '#e8b948'], [55, '#10b981'], [82, '#046c4e'], [100, '#fde68a']], '0%', '0%', '100%', '100%'),
      linearGrad('leaf', [[0, '#a7f3d0'], [45, '#10b981'], [100, '#065f46']], '0%', '0%', '100%', '100%'),
      linearGrad('gold', [[0, '#fff7cc'], [45, '#f5c038'], [100, '#9c5a0a']], '0%', '0%', '100%', '100%'),
    ].join('');
    // Lush emerald vine tendrils wrapping left & right
    const vine = [
      `<path d="M74 176 C36 164 26 196 48 214 C24 220 18 250 48 262 C22 276 26 306 54 312 C34 328 46 356 80 342" fill="none" stroke="url(#gold)" stroke-width="5" stroke-linecap="round"/>`,
      `<path d="M56 184 C26 166 20 144 40 144 C56 146 64 166 64 184 Z" fill="url(#leaf)" stroke="${dark}" stroke-width="3"/>`,
      `<path d="M46 234 C14 224 10 202 32 204 C48 208 56 222 58 238 Z" fill="url(#leaf)" stroke="${dark}" stroke-width="3"/>`,
      `<path d="M48 286 C16 292 14 314 36 314 C50 312 58 298 62 284 Z" fill="url(#leaf)" stroke="${dark}" stroke-width="3"/>`,
      `<path d="M68 338 C42 356 44 378 64 372 C76 368 82 352 80 338 Z" fill="url(#leaf)" stroke="${dark}" stroke-width="3"/>`,
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="254" fill="url(#aura)"/>`,
      mirrorX(256, vine),
      baseMetallicRing('metal', dark, '#d1fae5', '#fde68a', 26),
      // Top emerald crest
      `<path d="M210 74 L232 34 L256 18 L280 34 L302 74 C282 64 230 64 210 74 Z" fill="url(#gold)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      facetedGem(256, 52, 15, 20, gem, dark, 2.6),
      facetedGem(66, 256, 13, 17, gem, dark, 2.4),
      facetedGem(446, 256, 13, 17, gem, dark, 2.4),
      // Bottom emerald pendant
      `<path d="M222 440 L256 488 L290 440 C272 448 240 448 222 440 Z" fill="url(#gold)" stroke="${dark}" stroke-width="3.6" stroke-linejoin="round"/>`,
      facetedGem(256, 454, 14, 18, gem, dark, 2.5),
      sparkle(114, 96, 11, '#ecfdf5', 0.95),
      sparkle(400, 102, 10, '#6ee7b7', 0.92),
      sparkle(398, 408, 9, '#fef08a', 0.9),
    ].join('');
    return { defs, body };
  },

  sapphire() {
    const dark = '#0d1d4a';
    const gem = ['#bae6fd', '#2563eb', '#1e3a8a', '#ffffff'];
    const defs = [
      ringAuraGrad('aura', '#38bdf8', 0.55, '#1d4ed8', 0.24),
      linearGrad('metal', [[0, '#ffffff'], [22, '#bfdbfe'], [52, '#3b82f6'], [80, '#1e3a8a'], [100, '#93c5fd']], '10%', '0%', '90%', '100%'),
      linearGrad('plat', [[0, '#ffffff'], [45, '#cbd5e1'], [100, '#64748b']], '0%', '0%', '100%', '100%'),
      linearGrad('rib', [[0, '#3b82f6'], [50, '#1d4ed8'], [100, '#172554']], '0%', '0%', '100%', '100%'),
    ].join('');
    const waveFin = [
      `<path d="M74 190 C38 178 18 206 32 232 C16 246 18 270 36 280 C20 306 40 334 74 322 C58 302 58 210 74 190 Z" fill="url(#plat)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      `<path d="M62 214 C40 226 40 286 62 298" fill="none" stroke="#38bdf8" stroke-width="3.5" stroke-linecap="round"/>`,
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="254" fill="url(#aura)"/>`,
      mirrorX(256, waveFin),
      baseMetallicRing('metal', dark, '#e0f2fe', '#93c5fd', 26),
      ringStuds(16, 190, 4.4, '#e0f2fe', dark, 0, [0, 90, 180, 270]),
      topCrown('plat', dark, gem, 0.96, -2),
      facetedGem(54, 256, 13, 18, gem, dark, 2.4),
      facetedGem(458, 256, 13, 18, gem, dark, 2.4),
      bottomRibbon('plat', 'rib', dark, gem),
      sparkle(104, 100, 12, '#ffffff', 0.96),
      sparkle(414, 112, 10, '#7dd3fc', 0.92),
      sparkle(102, 412, 9, '#bae6fd', 0.9),
    ].join('');
    return { defs, body };
  },

  ruby() {
    const dark = '#450a1e';
    const gem = ['#fecdd3', '#e11d48', '#881337', '#ffffff'];
    const defs = [
      ringAuraGrad('aura', '#fb7185', 0.56, '#be123c', 0.24),
      linearGrad('metal', [[0, '#ffe4e6'], [22, '#fda4af'], [48, '#e11d48'], [78, '#881337'], [100, '#fecdd3']], '10%', '0%', '90%', '100%'),
      linearGrad('rose', [[0, '#fff1f2'], [35, '#f9a8d4'], [70, '#c06c84'], [100, '#fde2e4']], '0%', '0%', '100%', '100%'),
      linearGrad('rib', [[0, '#f43f5e'], [50, '#9f1239'], [100, '#4c0519']], '0%', '0%', '100%', '100%'),
    ].join('');
    const baroqueFlare = [
      `<path d="M72 204 L26 226 L44 256 L26 286 L72 308 C60 278 60 234 72 204 Z" fill="url(#rose)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      `<path d="M68 188 C42 162 24 176 34 200" fill="none" stroke="url(#rose)" stroke-width="6" stroke-linecap="round"/>`,
      `<path d="M68 324 C42 350 24 336 34 312" fill="none" stroke="url(#rose)" stroke-width="6" stroke-linecap="round"/>`,
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="254" fill="url(#aura)"/>`,
      mirrorX(256, baroqueFlare),
      baseMetallicRing('metal', dark, '#ffe4e6', '#fda4af', 26),
      ringStuds(16, 190, 4.4, '#ffe4e6', dark, 0, [0, 90, 180, 270]),
      // Heart-crowned top ruby crest
      `<path d="M206 76 L228 32 L256 16 L284 32 L306 76 C284 64 228 64 206 76 Z" fill="url(#rose)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      facetedGem(256, 52, 15, 19, gem, dark, 2.5),
      facetedGem(54, 256, 13, 17, gem, dark, 2.4),
      facetedGem(458, 256, 13, 17, gem, dark, 2.4),
      bottomRibbon('rose', 'rib', dark, gem),
      sparkle(110, 98, 12, '#ffffff', 0.96),
      sparkle(408, 100, 10, '#fda4af', 0.95),
      sparkle(412, 404, 10, '#ffe4e6', 0.92),
    ].join('');
    return { defs, body };
  },

  laurel() {
    const dark = '#1b3818';
    const gem = ['#fef08a', '#f59e0b', '#92400e', '#ffffff'];
    const defs = [
      ringAuraGrad('aura', '#86efac', 0.45, '#facc15', 0.2),
      linearGrad('gold', [[0, '#fff9c4'], [30, '#facc15'], [70, '#ca8a04'], [100, '#fef08a']], '0%', '0%', '100%', '100%'),
      linearGrad('leaf', [[0, '#bef264'], [45, '#22c55e'], [100, '#15803d']], '0%', '0%', '100%', '100%'),
      linearGrad('rib', [[0, '#fbbf24'], [50, '#d97706'], [100, '#78350f']], '0%', '0%', '100%', '100%'),
    ].join('');
    // Generate symmetric sweeping laurel leaf pairs along left & right arcs (8 lush pairs, well under 12 KB)
    const leaves = [];
    for (let i = 0; i < 8; i++) {
      const deg = 158 - i * 18;
      for (const side of [-1, 1]) {
        const a = side === -1 ? 360 - deg : deg;
        const [bx, by] = polar(256, 256, 203, a);
        const rotOut = a + side * 44;
        const rotIn = a - side * 24;
        const leafFill = i % 2 === 0 ? 'url(#leaf)' : 'url(#gold)';
        leaves.push(
          `<g transform="translate(${f(bx)},${f(by)}) rotate(${f(rotOut)})">` +
            `<path d="M0 0 C-11 -16 -10 -38 0 -48 C10 -38 11 -16 0 0 Z" fill="${leafFill}" stroke="${dark}" stroke-width="2.6" stroke-linejoin="round"/>` +
          `</g>` +
          `<g transform="translate(${f(bx)},${f(by)}) rotate(${f(rotIn)})">` +
            `<path d="M0 0 C-8 -12 -7 -26 0 -35 C7 -26 8 -12 0 0 Z" fill="url(#gold)" stroke="${dark}" stroke-width="2.2" stroke-linejoin="round"/>` +
          `</g>`,
        );
      }
    }
    const body = [
      `<circle cx="256" cy="256" r="254" fill="url(#aura)"/>`,
      baseMetallicRing('gold', dark, '#fffbe6', '#bef264', 22),
      `<circle cx="256" cy="256" r="204" fill="none" stroke="url(#gold)" stroke-width="5.5"/>`,
      leaves.join(''),
      // Radiant 8-point laurel crest star at top
      `<polygon points="${starPoints(256, 48, 30, 13, 8, 0)}" fill="url(#gold)" stroke="${dark}" stroke-width="3.4" stroke-linejoin="round"/>`,
      `<polygon points="${starPoints(256, 48, 17, 7, 4, 0)}" fill="#ffffff" opacity="0.92"/>`,
      bottomRibbon('gold', 'rib', dark, gem),
      sparkle(102, 92, 10, '#fef08a', 0.95),
      sparkle(410, 92, 10, '#fef08a', 0.95),
    ].join('');
    return { defs, body };
  },

  crystal() {
    const dark = '#162d54';
    const gem = ['#ffffff', '#67e8f9', '#0284c7', '#e0f2fe'];
    const defs = [
      ringAuraGrad('aura', '#67e8f9', 0.62, '#38bdf8', 0.28),
      linearGrad('metal', [[0, '#ffffff'], [25, '#cffafe'], [55, '#38bdf8'], [82, '#1d4ed8'], [100, '#e0f2fe']], '12%', '0%', '88%', '100%'),
      linearGrad('ice1', [[0, '#ffffff'], [38, '#a5f3fc'], [100, '#0284c7']], '0%', '0%', '100%', '100%'),
      linearGrad('ice2', [[0, '#e0f2fe'], [45, '#7dd3fc'], [100, '#312e81']], '0%', '0%', '100%', '100%'),
    ].join('');
    // Sharp translucent crystal clusters jutting symmetrically
    const shardCluster = [
      `<polygon points="74,230 14,202 38,248 12,262 46,274 20,312 74,284" fill="url(#ice2)" stroke="${dark}" stroke-width="3.6" stroke-linejoin="round"/>`,
      `<polygon points="72,238 24,214 52,256 26,298 72,276" fill="url(#ice1)" stroke="${dark}" stroke-width="2.4" stroke-linejoin="round"/>`,
      `<polygon points="70,248 34,256 70,264" fill="#ffffff" opacity="0.82"/>`,
      // Diagonal upper-left & lower-left crystal spikes
      `<polygon points="108,116 66,64 114,92 98,54 132,102" fill="url(#ice1)" stroke="${dark}" stroke-width="3.2" stroke-linejoin="round"/>`,
      `<polygon points="106,396 64,448 112,420 96,458 130,410" fill="url(#ice2)" stroke="${dark}" stroke-width="3.2" stroke-linejoin="round"/>`,
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="254" fill="url(#aura)"/>`,
      mirrorX(256, shardCluster),
      baseMetallicRing('metal', dark, '#ffffff', '#a5f3fc', 25),
      // Top cathedral ice crystal spire crown
      `<polygon points="214,74 226,28 242,56 256,10 270,56 286,28 298,74 256,64" fill="url(#ice1)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      `<polygon points="242,56 256,10 256,64" fill="#ffffff" opacity="0.65"/>`,
      facetedGem(256, 56, 13, 18, gem, dark, 2.3),
      // Bottom inverted icicle pendant
      `<polygon points="222,438 256,498 290,438 256,448" fill="url(#ice1)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      `<polygon points="222,438 256,498 256,448" fill="#ffffff" opacity="0.55"/>`,
      facetedGem(256, 452, 11, 15, gem, dark, 2.2),
      sparkle(96, 128, 13, '#ffffff', 0.98),
      sparkle(420, 128, 13, '#ffffff', 0.98),
      sparkle(418, 386, 11, '#a5f3fc', 0.95),
      sparkle(94, 386, 11, '#a5f3fc', 0.95),
    ].join('');
    return { defs, body };
  },

  flame() {
    const dark = '#450a0a';
    const gem = ['#fef08a', '#f97316', '#991b1b', '#ffffff'];
    const defs = [
      ringAuraGrad('aura', '#fb923c', 0.65, '#dc2626', 0.3),
      linearGrad('metal', [[0, '#fef08a'], [28, '#f97316'], [62, '#dc2626'], [88, '#450a0a'], [100, '#fbbf24']], '15%', '0%', '85%', '100%'),
      linearGrad('fireOut', [[0, '#fef08a'], [35, '#f97316'], [78, '#dc2626'], [100, '#7f1d1d']], '50%', '0%', '50%', '100%'),
      linearGrad('fireIn', [[0, '#ffffff'], [40, '#fde047'], [100, '#f97316']], '50%', '0%', '50%', '100%'),
    ].join('');
    // Dynamic curling flame tongues rising symmetrically around left & right
    const sideFlames = [
      `<path d="M84 352 C42 326 24 278 32 232 C16 254 12 214 34 176 C46 154 62 140 78 122 C66 146 72 162 84 174 C60 198 56 238 66 276 C50 262 46 286 64 316 C70 328 78 340 84 352 Z" fill="url(#fireOut)" stroke="${dark}" stroke-width="3.6" stroke-linejoin="round"/>`,
      `<path d="M74 328 C48 304 40 266 50 232 C38 242 38 212 56 184 C62 172 70 162 76 152 C68 176 70 196 76 218 C62 240 62 276 74 304 Z" fill="url(#fireIn)" opacity="0.9"/>`,
      // Rising embers
      `<circle cx="42" cy="128" r="5" fill="#fde047"/>`,
      `<circle cx="62" cy="96" r="3.5" fill="#fb923c"/>`,
      `<circle cx="24" cy="168" r="3.5" fill="#fef08a"/>`,
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="255" fill="url(#aura)"/>`,
      mirrorX(256, sideFlames),
      baseMetallicRing('metal', dark, '#fef08a', '#fb923c', 26),
      // Blazing top flame crown with sharp licking flame tongues
      `<path d="M180 92 C172 56 184 26 208 46 C210 22 224 12 238 36 C244 16 252 6 256 6 C260 6 268 16 274 36 C288 12 302 22 304 46 C328 26 340 56 332 92 C304 72 280 66 256 66 C232 66 208 72 180 92 Z" fill="url(#fireOut)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      `<path d="M210 76 C210 52 222 42 236 54 C242 34 252 20 256 20 C260 20 270 34 276 54 C290 42 302 52 302 76 C284 66 228 66 210 76 Z" fill="url(#fireIn)" opacity="0.95"/>`,
      // Bottom molten blaze clasp
      `<path d="M210 436 C230 456 244 480 256 496 C268 480 282 456 302 436 C282 446 230 446 210 436 Z" fill="url(#fireOut)" stroke="${dark}" stroke-width="3.6" stroke-linejoin="round"/>`,
      facetedGem(256, 452, 12, 15, gem, dark, 2.3),
      sparkle(256, 36, 9, '#ffffff', 0.95),
    ].join('');
    return { defs, body };
  },

  aurora() {
    const dark = '#131838';
    const gem = ['#a7f3d0', '#2dd4bf', '#7c3aed', '#ffffff'];
    const defs = [
      ringAuraGrad('aura', '#2dd4bf', 0.56, '#a855f7', 0.28),
      linearGrad('metal', [[0, '#a7f3d0'], [25, '#2dd4bf'], [52, '#38bdf8'], [78, '#a855f7'], [100, '#f472b6']], '0%', '0%', '100%', '100%'),
      linearGrad('ribbon1', [[0, '#5eead4', 0.95], [45, '#34d399', 0.88], [80, '#818cf8', 0.85], [100, '#f472b6', 0.78]], '0%', '0%', '100%', '100%'),
      linearGrad('ribbon2', [[0, '#f472b6', 0.9], [45, '#a855f7', 0.88], [100, '#2dd4bf', 0.9]], '100%', '0%', '0%', '100%'),
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="254" fill="url(#aura)"/>`,
      // Sweeping northern-lights silk ribbons curling around top-left and bottom-right
      `<path d="M58 294 C16 226 36 122 118 68 C176 30 252 24 328 50 C258 46 184 56 130 96 C70 140 50 218 76 286 Z" fill="url(#ribbon1)" stroke="${dark}" stroke-width="3.2" stroke-linejoin="round"/>`,
      `<path d="M454 218 C496 286 476 390 394 444 C336 482 260 488 184 462 C254 466 328 456 382 416 C442 372 462 294 436 226 Z" fill="url(#ribbon2)" stroke="${dark}" stroke-width="3.2" stroke-linejoin="round"/>`,
      // Secondary luminous aurora highlights
      `<path d="M46 246 C38 172 78 102 152 64 C198 40 252 36 298 46" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity="0.65"/>`,
      `<path d="M466 266 C474 340 434 410 360 448 C314 472 260 476 214 466" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity="0.65"/>`,
      baseMetallicRing('metal', dark, '#e0f2fe', '#99f6e4', 24),
      // Polar crescent + north star crown at top
      `<path d="M232 58 A28 28 0 1 0 280 58 A21 21 0 1 1 232 58 Z" fill="#ecfdf5" stroke="${dark}" stroke-width="3"/>`,
      `<polygon points="${starPoints(256, 36, 20, 7, 4, 0)}" fill="#ffffff" stroke="${dark}" stroke-width="2.4" stroke-linejoin="round"/>`,
      facetedGem(256, 446, 12, 16, gem, dark, 2.3),
      sparkle(96, 108, 12, '#ffffff', 0.98),
      sparkle(424, 134, 11, '#5eead4', 0.94),
      sparkle(414, 404, 13, '#ffffff', 0.98),
      sparkle(94, 386, 10, '#f472b6', 0.92),
    ].join('');
    return { defs, body };
  },

  wings() {
    const dark = '#243052';
    const gem = ['#ffffff', '#93c5fd', '#2563eb', '#fef9c3'];
    const defs = [
      ringAuraGrad('aura', '#fef08a', 0.56, '#93c5fd', 0.25),
      linearGrad('metal', [[0, '#fffbe6'], [28, '#fde047'], [58, '#e2e8f0'], [82, '#64748b'], [100, '#fef08a']], '10%', '0%', '90%', '100%'),
      linearGrad('wingOut', [[0, '#ffffff'], [45, '#e0f2fe'], [85, '#93c5fd'], [100, '#60a5fa']], '0%', '0%', '100%', '100%'),
      linearGrad('wingIn', [[0, '#fffdf0'], [50, '#fef08a'], [100, '#f59e0b']], '0%', '0%', '100%', '100%'),
      linearGrad('halo', [[0, '#fffbe6'], [50, '#facc15'], [100, '#ea580c']], '0%', '0%', '100%', '0%'),
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="254" fill="url(#aura)"/>`,
      // Sweeping angelic double wings protruding cleanly to edges
      featheredWing('wingOut', 'wingIn', dark, 0),
      baseMetallicRing('metal', dark, '#ffffff', '#fef08a', 25),
      // Floating golden angel halo hovering above top rim
      `<ellipse cx="256" cy="34" rx="68" ry="16" fill="none" stroke="${dark}" stroke-width="11"/>`,
      `<ellipse cx="256" cy="34" rx="68" ry="16" fill="none" stroke="url(#halo)" stroke-width="6.5"/>`,
      `<ellipse cx="256" cy="32" rx="64" ry="13" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.8"/>`,
      // Top winged jewel clasp
      facetedGem(256, 66, 13, 16, gem, dark, 2.4),
      // Bottom mini-wing gem clasp
      `<path d="M214 446 C228 468 242 478 256 488 C270 478 284 468 298 446 C280 452 232 452 214 446 Z" fill="url(#wingIn)" stroke="${dark}" stroke-width="3.4" stroke-linejoin="round"/>`,
      facetedGem(256, 452, 11, 14, gem, dark, 2.2),
      sparkle(136, 78, 12, '#ffffff', 0.96),
      sparkle(376, 78, 12, '#ffffff', 0.96),
      sparkle(116, 408, 9, '#fef08a', 0.92),
      sparkle(396, 408, 9, '#fef08a', 0.92),
    ].join('');
    return { defs, body };
  },

  galaxy() {
    const dark = '#120a2e';
    const gem = ['#f5d0fe', '#a855f7', '#4338ca', '#ffffff'];
    const defs = [
      ringAuraGrad('aura', '#a855f7', 0.6, '#38bdf8', 0.28),
      linearGrad('metal', [[0, '#fde68a'], [22, '#c084fc'], [50, '#4f46e5'], [78, '#1e1b4b'], [100, '#38bdf8']], '0%', '0%', '100%', '100%'),
      linearGrad('orbit', [[0, '#fef08a'], [50, '#f472b6'], [100, '#38bdf8']], '0%', '0%', '100%', '100%'),
      linearGrad('planet', [[0, '#fde68a'], [45, '#f472b6'], [100, '#6d28d9']], '0%', '0%', '100%', '100%'),
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="254" fill="url(#aura)"/>`,
      // Outer cosmic nebula spiral arms hugging ONLY the exterior rim (never crossing r < 185!)
      `<path d="M74 374 C22 308 18 200 66 124 C98 72 156 36 226 30 C166 48 112 86 84 140 C48 208 48 298 86 366 Z" fill="url(#orbit)" opacity="0.72" stroke="${dark}" stroke-width="2.6" stroke-linejoin="round"/>`,
      `<path d="M438 138 C490 204 494 312 446 388 C414 440 356 476 286 482 C346 464 400 426 428 372 C464 304 464 214 426 146 Z" fill="url(#orbit)" opacity="0.72" stroke="${dark}" stroke-width="2.6" stroke-linejoin="round"/>`,
      // Outer starry golden orbital halo strictly outside the ring (r = 222)
      `<circle cx="256" cy="256" r="222" fill="none" stroke="url(#orbit)" stroke-width="3.4" stroke-dasharray="16 14" opacity="0.82"/>`,
      baseMetallicRing('metal', dark, '#e9d5ff', '#7dd3fc', 27),
      // Constellation dotted track on the ring
      `<circle cx="256" cy="256" r="190" fill="none" stroke="#fef08a" stroke-width="2.4" stroke-dasharray="3 18" stroke-linecap="round" opacity="0.9"/>`,
      // Ringed Saturn planet at top-right (398, 92)
      `<g transform="translate(402,96) rotate(-22)">` +
        `<ellipse cx="0" cy="0" rx="48" ry="13" fill="none" stroke="${dark}" stroke-width="8"/>` +
        `<ellipse cx="0" cy="0" rx="48" ry="13" fill="none" stroke="#fde68a" stroke-width="4.5"/>` +
        `<circle cx="0" cy="0" r="24" fill="url(#planet)" stroke="${dark}" stroke-width="3.4"/>` +
        `<path d="M-44 4 A48 13 0 0 0 44 4" fill="none" stroke="#fef08a" stroke-width="4.5" stroke-linecap="round"/>` +
        `<circle cx="-8" cy="-8" r="5" fill="#ffffff" opacity="0.55"/>` +
      `</g>`,
      // Glowing golden crescent moon at top-left (106, 98)
      `<g transform="translate(106,98) rotate(-18)">` +
        `<path d="M12 -26 A28 28 0 1 0 12 26 A21 21 0 1 1 12 -26 Z" fill="#fef08a" stroke="${dark}" stroke-width="3.4" stroke-linejoin="round"/>` +
      `</g>`,
      // Bottom cosmic nebula jewel + star
      facetedGem(256, 448, 15, 18, gem, dark, 2.6),
      sparkle(256, 48, 18, '#fef08a', 0.98),
      sparkle(56, 268, 13, '#7dd3fc', 0.95),
      sparkle(458, 250, 14, '#f472b6', 0.95),
      sparkle(120, 412, 12, '#ffffff', 0.94),
      sparkle(398, 412, 11, '#fde68a', 0.94),
      `<circle cx="76" cy="186" r="4" fill="#ffffff"/>`,
      `<circle cx="436" cy="336" r="4.5" fill="#7dd3fc"/>`,
    ].join('');
    return { defs, body };
  },

  rainbow() {
    const dark = '#24144a';
    const gemTop = ['#fef08a', '#f472b6', '#4f46e5', '#a5f3fc'];
    const gemSide = ['#a7f3d0', '#38bdf8', '#7c3aed', '#ffffff'];
    const defs = [
      ringAuraGrad('aura', '#ff77b7', 0.62, '#38f2d8', 0.34),
      linearGrad('metal', [[0, '#ff5f9e'], [18, '#ffbe3d'], [38, '#4ade80'], [58, '#38bdf8'], [78, '#a855f7'], [100, '#ff5f9e']], '0%', '0%', '100%', '100%'),
      linearGrad('prism2', [[0, '#fffbe6'], [25, '#38f2d8'], [55, '#818cf8'], [82, '#ff66a8'], [100, '#ffe066']], '100%', '0%', '0%', '100%'),
    ].join('');
    // Floating iridescent diamond prisms & winged flares around outer perimeter
    const prismWing = [
      `<polygon points="74,218 24,200 44,244 12,256 44,268 24,312 74,294 64,256" fill="url(#prism2)" stroke="${dark}" stroke-width="3.6" stroke-linejoin="round"/>`,
      `<polygon points="66,236 30,256 66,276" fill="#ffffff" opacity="0.65"/>`,
      `<polygon points="94,132 56,96 106,108 114,72 130,114" fill="url(#metal)" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>`,
      `<polygon points="94,380 56,416 106,404 114,440 130,398" fill="url(#prism2)" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>`,
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="255" fill="url(#aura)"/>`,
      // Holographic dashed outer orbit halo
      `<circle cx="256" cy="256" r="222" fill="none" stroke="url(#metal)" stroke-width="3.5" stroke-dasharray="14 12" opacity="0.82"/>`,
      mirrorX(256, prismWing),
      baseMetallicRing('metal', dark, '#ffffff', '#fef08a', 28),
      ringStuds(16, 190, 4.6, '#ffffff', dark, 11.25, [0, 90, 180, 270]),
      topCrown('prism2', dark, gemTop, 1.04, -4),
      facetedGem(52, 256, 14, 18, gemSide, dark, 2.5),
      facetedGem(460, 256, 14, 18, gemSide, dark, 2.5),
      bottomRibbon('metal', 'prism2', dark, gemTop),
      sparkle(84, 84, 14, '#ffffff', 0.98),
      sparkle(428, 84, 14, '#fef08a', 0.98),
      sparkle(428, 428, 13, '#a5f3fc', 0.96),
      sparkle(84, 428, 13, '#fbcfe8', 0.96),
    ].join('');
    return { defs, body };
  },

  dragon() {
    const dark = '#2b0a0a';
    const gem = ['#fde047', '#ef4444', '#7f1d1d', '#ffffff'];
    const jade = ['#a7f3d0', '#10b981', '#064e3b', '#ffffff'];
    const defs = [
      ringAuraGrad('aura', '#f59e0b', 0.62, '#dc2626', 0.3),
      linearGrad('gold', [[0, '#fff9c4'], [25, '#fbbf24'], [55, '#d97706'], [82, '#78350f'], [100, '#fde047']], '0%', '0%', '100%', '100%'),
      linearGrad('scale', [[0, '#ef4444'], [45, '#b91c1c'], [100, '#450a0a']], '0%', '0%', '100%', '100%'),
      linearGrad('horn', [[0, '#fffbe6'], [40, '#f59e0b'], [100, '#92400e']], '50%', '0%', '50%', '100%'),
    ].join('');
    // Overlapping dragon scale ridges around the outer perimeter
    const scales = [];
    for (let i = 0; i < 24; i++) {
      const deg = i * 15;
      if (deg <= 25 || deg >= 335 || (deg >= 160 && deg <= 200)) continue;
      const [x, y] = polar(256, 256, 206, deg);
      scales.push(
        `<g transform="translate(${f(x)},${f(y)}) rotate(${f(deg)})">` +
          `<path d="M-12 6 L0 -16 L12 6 Z" fill="${i % 2 === 0 ? 'url(#gold)' : 'url(#scale)'}" stroke="${dark}" stroke-width="2.6" stroke-linejoin="round"/>` +
        `</g>`,
      );
    }
    // Sweeping imperial dragon horns + curling whiskers + cloud aura on left (mirrored)
    const dragonSide = [
      // Antler-like sweeping golden dragon horn rising from top-left
      `<path d="M214 68 C186 42 154 22 124 22 C142 36 154 48 164 62 C146 56 132 58 122 68 C148 70 172 78 194 90 Z" fill="url(#horn)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      // Fierce side dragon fin & swirling golden whisker
      `<path d="M68 188 C26 174 14 202 36 226 C12 238 14 274 42 282 C20 302 28 332 68 326 C52 294 52 220 68 188 Z" fill="url(#scale)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      `<path d="M60 208 C38 220 38 292 60 304" fill="none" stroke="url(#gold)" stroke-width="4.5" stroke-linecap="round"/>`,
      `<path d="M46 334 C22 362 32 400 66 392 C82 388 86 372 74 366" fill="none" stroke="${dark}" stroke-width="10" stroke-linecap="round"/>`,
      `<path d="M46 334 C22 362 32 400 66 392 C82 388 86 372 74 366" fill="none" stroke="url(#gold)" stroke-width="5.5" stroke-linecap="round"/>`,
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="255" fill="url(#aura)"/>`,
      scales.join(''),
      mirrorX(256, dragonSide),
      baseMetallicRing('gold', dark, '#fffbe6', '#f87171', 27),
      // Top sculpted Imperial Dragon crest
      `<path d="M198 76 L216 32 L240 48 L256 12 L272 48 L296 32 L314 76 C288 64 224 64 198 76 Z" fill="url(#gold)" stroke="${dark}" stroke-width="4" stroke-linejoin="round"/>`,
      facetedGem(256, 54, 15, 19, jade, dark, 2.6),
      // Bottom Dragon Pearl / Flaming Orb clasped by golden claws
      `<path d="M206 436 C214 466 232 484 256 492 C280 484 298 466 306 436 L282 448 L256 436 L230 448 Z" fill="url(#gold)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      `<circle cx="256" cy="458" r="20" fill="url(#scale)" stroke="${dark}" stroke-width="3.5"/>`,
      facetedGem(256, 458, 12, 13, gem, dark, 2),
      sparkle(102, 74, 12, '#fef08a', 0.96),
      sparkle(410, 74, 12, '#fef08a', 0.96),
      sparkle(256, 458, 9, '#ffffff', 0.85),
    ].join('');
    return { defs, body };
  },

  phoenix() {
    const dark = '#3d0924';
    const gem = ['#fef08a', '#f97316', '#be185d', '#ffffff'];
    const defs = [
      ringAuraGrad('aura', '#fb923c', 0.65, '#ec4899', 0.34),
      linearGrad('metal', [[0, '#fff7cc'], [22, '#facc15'], [50, '#f97316'], [78, '#db2777'], [100, '#fde047']], '10%', '0%', '90%', '100%'),
      linearGrad('phxOut', [[0, '#fef08a'], [32, '#f97316'], [68, '#e11d48'], [100, '#9d174d']], '0%', '0%', '100%', '100%'),
      linearGrad('phxIn', [[0, '#ffffff'], [38, '#fde047'], [78, '#fb923c'], [100, '#ec4899']], '0%', '0%', '100%', '100%'),
    ].join('');
    // Graceful cascading phoenix tail feathers curving below
    const tailHalf = [
      `<path d="M236 442 C202 458 176 488 142 486 C168 470 184 446 212 434 Z" fill="url(#phxOut)" stroke="${dark}" stroke-width="3.4" stroke-linejoin="round"/>`,
      `<path d="M250 448 C230 474 214 498 188 502 C204 484 216 462 232 444 Z" fill="url(#phxIn)" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>`,
      `<circle cx="158" cy="476" r="5" fill="#fef08a" stroke="${dark}" stroke-width="1.8"/>`,
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="255" fill="url(#aura)"/>`,
      mirrorX(256, tailHalf),
      // Dramatic blazing phoenix wings flaring to edges
      featheredWing('phxOut', 'phxIn', dark, -4),
      baseMetallicRing('metal', dark, '#fffbe6', '#fda4af', 26),
      // Radiant 3-plume phoenix head crest at top
      `<path d="M204 76 C192 44 198 22 214 34 C222 40 230 50 238 58 C238 28 248 10 256 8 C264 10 274 28 274 58 C282 50 290 40 298 34 C314 22 320 44 308 76 C284 64 228 64 204 76 Z" fill="url(#phxOut)" stroke="${dark}" stroke-width="3.8" stroke-linejoin="round"/>`,
      `<path d="M226 68 C224 48 232 42 242 52 C246 32 256 18 256 18 C256 18 266 32 270 52 C280 42 288 48 286 68 C272 62 240 62 226 68 Z" fill="url(#phxIn)"/>`,
      facetedGem(256, 56, 13, 17, gem, dark, 2.4),
      facetedGem(256, 452, 13, 16, gem, dark, 2.4),
      sparkle(120, 74, 13, '#fef08a', 0.98),
      sparkle(392, 74, 13, '#fef08a', 0.98),
      sparkle(82, 392, 11, '#fda4af', 0.94),
      sparkle(430, 392, 11, '#fda4af', 0.94),
    ].join('');
    return { defs, body };
  },

  legend() {
    const dark = '#1e1040';
    const gemMain = ['#fef08a', '#f472b6', '#4f46e5', '#a5f3fc'];
    const gemSide = ['#a7f3d0', '#38bdf8', '#7c3aed', '#ffffff'];
    const defs = [
      ringAuraGrad('aura', '#ffe45e', 0.68, '#ec4899', 0.36),
      linearGrad('metal', [[0, '#fffbe6'], [16, '#ffd84d'], [36, '#ff69b4'], [56, '#38f2d8'], [78, '#7c83ff'], [100, '#ffe875']], '0%', '0%', '100%', '100%'),
      linearGrad('gold', [[0, '#fffbe6'], [26, '#ffe055'], [58, '#e69b12'], [86, '#8f4c08'], [100, '#fff199']], '10%', '0%', '90%', '100%'),
      linearGrad('wingOut', [[0, '#fffbe6'], [35, '#ff85c0'], [70, '#54f0db'], [100, '#7c7dff']], '0%', '0%', '100%', '100%'),
      linearGrad('wingIn', [[0, '#ffffff'], [45, '#fef08a'], [100, '#f59e0b']], '0%', '0%', '100%', '100%'),
      linearGrad('rib', [[0, '#a855f7'], [50, '#4f46e5'], [100, '#1e1b4b']], '0%', '0%', '100%', '100%'),
    ].join('');
    const body = [
      `<circle cx="256" cy="256" r="255" fill="url(#aura)"/>`,
      // Celestial dotted starlight halo
      `<circle cx="256" cy="256" r="224" fill="none" stroke="url(#metal)" stroke-width="3.6" stroke-dasharray="10 12" opacity="0.86"/>`,
      // Grand iridescent seraphic side wings
      featheredWing('wingOut', 'wingIn', dark, 6),
      // Double jeweled prismatic gold ring
      baseMetallicRing('gold', dark, '#ffffff', '#a5f3fc', 29),
      `<circle cx="256" cy="256" r="190" fill="none" stroke="url(#metal)" stroke-width="9" opacity="0.9"/>`,
      `<circle cx="256" cy="256" r="190" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-dasharray="6 14" opacity="0.9"/>`,
      // Grand Sovereign VIP Crown at top (reaches y=10!)
      `<path d="M174 82 L158 30 L204 54 L228 14 L256 44 L284 14 L308 54 L354 30 L338 82 C312 68 284 64 256 64 C228 64 200 68 174 82 Z" fill="url(#gold)" stroke="${dark}" stroke-width="4.4" stroke-linejoin="round"/>`,
      `<path d="M186 76 L174 42 L208 60 L230 26 L256 52 L282 26 L304 60 L338 42 L326 76" fill="none" stroke="#ffffff" stroke-width="2.2" opacity="0.72"/>`,
      `<circle cx="158" cy="26" r="7" fill="#ffffff" stroke="${dark}" stroke-width="2.4"/>`,
      `<circle cx="228" cy="12" r="8" fill="#fef08a" stroke="${dark}" stroke-width="2.4"/>`,
      `<circle cx="284" cy="12" r="8" fill="#fef08a" stroke="${dark}" stroke-width="2.4"/>`,
      `<circle cx="354" cy="26" r="7" fill="#ffffff" stroke="${dark}" stroke-width="2.4"/>`,
      facetedGem(256, 52, 17, 21, gemMain, dark, 2.8),
      facetedGem(206, 66, 9, 11, gemSide, dark, 2.2),
      facetedGem(306, 66, 9, 11, gemSide, dark, 2.2),
      // Side prism gems embedded at ring-wing junction
      facetedGem(66, 256, 13, 17, gemSide, dark, 2.5),
      facetedGem(446, 256, 13, 17, gemSide, dark, 2.5),
      // Grand bottom VIP medallion & royal ribbon
      bottomRibbon('gold', 'rib', dark, gemMain),
      sparkle(96, 66, 15, '#ffffff', 0.98),
      sparkle(416, 66, 15, '#ffffff', 0.98),
      sparkle(426, 404, 13, '#fef08a', 0.96),
      sparkle(86, 404, 13, '#a5f3fc', 0.96),
      sparkle(256, 26, 11, '#ffffff', 0.95),
    ].join('');
    return { defs, body };
  },
};

export function generateFrameSvg(spec) {
  const builder = FRAME_BUILDERS[spec.key];
  if (!builder) throw new Error(`Unknown frame style: ${spec.key}`);
  const { defs, body } = builder();
  return wrapSvg('0 0 512 512', `${spec.name} (${spec.key})`, defs, body);
}
