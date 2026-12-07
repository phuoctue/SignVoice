// 24 Rich 256x256 Avatar Illustrations (animals, space, sign-language, mascots)
// Unified cohesive vector illustration style: clean cel-shaded chibi & emblem art,
// crisp outlines, twin-catchlight eyes, atmospheric circular backdrops, subtle glossy rim.

import { f, starPoints, sparkle, linearGrad, radialGrad, wrapSvg } from './common.mjs';

export const AVATAR_SPECS = [
  // 01-06: Fresh / Warm palette
  { key: 'avatar-01', theme: 'sign-language', title: 'Bàn Tay Xin Chào' },
  { key: 'avatar-02', theme: 'animals', title: 'Cún Shiba Vui Vẻ' },
  { key: 'avatar-03', theme: 'mascots', title: 'Robot SignVoice' },
  { key: 'avatar-04', theme: 'space', title: 'Trăng Khuyết Mơ Màng' },
  { key: 'avatar-05', theme: 'animals', title: 'Mèo Tam Thể Đáng Yêu' },
  { key: 'avatar-06', theme: 'sign-language', title: 'Ký Hiệu Yêu Thương' },
  // 07-12: Cool / Azure palette
  { key: 'avatar-07', theme: 'animals', title: 'Cú Mèo Tri Thức' },
  { key: 'avatar-08', theme: 'space', title: 'Tên Lửa Khám Phá' },
  { key: 'avatar-09', theme: 'mascots', title: 'Tinh Linh Mây Âm Nhạc' },
  { key: 'avatar-10', theme: 'sign-language', title: 'Ký Hiệu Tuyệt Vời' },
  { key: 'avatar-11', theme: 'animals', title: 'Cáo Đỏ Bắc Cực Quang' },
  { key: 'avatar-12', theme: 'space', title: 'Sao Thổ Mộng Mơ' },
  // 13-18: Royal / Vibrant Epic palette
  { key: 'avatar-13', theme: 'mascots', title: 'Phù Thủy Ngôi Sao' },
  { key: 'avatar-14', theme: 'animals', title: 'Gấu Trúc Ánh Trăng' },
  { key: 'avatar-15', theme: 'sign-language', title: 'Ký Hiệu Chiến Thắng' },
  { key: 'avatar-16', theme: 'space', title: 'Phi Hành Gia Nhí' },
  { key: 'avatar-17', theme: 'animals', title: 'Sói Tuyết Pha Lê' },
  { key: 'avatar-18', theme: 'mascots', title: 'Cáo Ninja Ánh Sáng' },
  // 19-24: Celestial / Prismatic Legend palette
  { key: 'avatar-19', theme: 'animals', title: 'Rồng Con Hoàng Kim' },
  { key: 'avatar-20', theme: 'space', title: 'Mặt Trời Siêu Tân Tinh' },
  { key: 'avatar-21', theme: 'sign-language', title: 'Đôi Tay Trái Tim' },
  { key: 'avatar-22', theme: 'mascots', title: 'Phượng Hoàng Nhí' },
  { key: 'avatar-23', theme: 'animals', title: 'Kỳ Lân Cầu Vồng' },
  { key: 'avatar-24', theme: 'mascots', title: 'Thần Hộ Mệnh Ngân Hà' },
];

const INK = '#1e1938';

function avatarShell(title, bgStops, glowColor, extraDefs, fgBody, backdropExtra = '') {
  const defs = [
    `<clipPath id="cp"><circle cx="128" cy="128" r="122"/></clipPath>`,
    linearGrad('bg', bgStops, '15%', '5%', '85%', '95%'),
    radialGrad('glow', [[0, glowColor, 0.55], [60, glowColor, 0.18], [100, glowColor, 0]], '50%', '44%', '52%'),
    linearGrad('rim', [[0, '#ffffff', 0.65], [45, '#ffffff', 0.15], [100, '#000000', 0.25]], '15%', '0%', '85%', '100%'),
    extraDefs,
  ].join('');

  const body = [
    `<g clip-path="url(#cp)">`,
    `<rect width="256" height="256" fill="url(#bg)"/>`,
    `<circle cx="128" cy="116" r="118" fill="url(#glow)"/>`,
    // Soft decorative atmosphere bokeh
    `<circle cx="48" cy="54" r="24" fill="#ffffff" opacity="0.1"/>`,
    `<circle cx="212" cy="196" r="34" fill="#ffffff" opacity="0.08"/>`,
    backdropExtra,
    fgBody,
    `</g>`,
    // Crisp glossy inner & outer framing rim
    `<circle cx="128" cy="128" r="122" fill="none" stroke="${INK}" stroke-width="4" opacity="0.55"/>`,
    `<circle cx="128" cy="128" r="119" fill="none" stroke="url(#rim)" stroke-width="4"/>`,
  ].join('');

  return wrapSvg('0 0 256 256', title, defs, body);
}

// Reusable glossy chibi eye pair
function chibiEyes(lx, rx, y, r = 10, iris = '#1e1938', hi = '#ffffff') {
  const one = (cx) => [
    `<circle cx="${f(cx)}" cy="${f(y)}" r="${f(r)}" fill="${iris}"/>`,
    `<circle cx="${f(cx - r * 0.3)}" cy="${f(y - r * 0.3)}" r="${f(r * 0.36)}" fill="${hi}"/>`,
    `<circle cx="${f(cx + r * 0.26)}" cy="${f(y + r * 0.28)}" r="${f(r * 0.16)}" fill="${hi}" opacity="0.85"/>`,
  ].join('');
  return one(lx) + one(rx);
}

function cheeks(lx, rx, y, rxSize = 13, rySize = 7.5, color = '#ff85a1') {
  return (
    `<ellipse cx="${f(lx)}" cy="${f(y)}" rx="${f(rxSize)}" ry="${f(rySize)}" fill="${color}" opacity="0.55"/>` +
    `<ellipse cx="${f(rx)}" cy="${f(y)}" rx="${f(rxSize)}" ry="${f(rySize)}" fill="${color}" opacity="0.55"/>`
  );
}

function starfield(coords, color = '#ffffff') {
  return coords
    .map(([x, y, r]) =>
      r >= 6 ? sparkle(x, y, r, color, 0.9) : `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${color}" opacity="0.82"/>`,
    )
    .join('');
}

const BUILDERS = {
  // 01: Sign-language waving greeting hand ("Xin chào")
  'avatar-01'(s) {
    const extraDefs = [
      linearGrad('skin', [[0, '#ffe8d1'], [65, '#f7c59f'], [100, '#e39d72']], '20%', '0%', '80%', '100%'),
      linearGrad('cuff', [[0, '#34d399'], [100, '#0f766e']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<circle cx="128" cy="128" r="88" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-dasharray="10 10" opacity="0.28"/>`,
      `<path d="M46 72 C56 54 72 44 88 42" fill="none" stroke="#fef08a" stroke-width="5" stroke-linecap="round" opacity="0.85"/>`,
      `<path d="M36 90 C44 74 54 64 68 58" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity="0.72"/>`,
      `<path d="M210 72 C200 54 184 44 168 42" fill="none" stroke="#fef08a" stroke-width="5" stroke-linecap="round" opacity="0.85"/>`,
      sparkle(202, 56, 11, '#fef08a', 0.95),
      sparkle(52, 174, 8, '#ffffff', 0.85),
    ].join('');
    const fg = [
      // Sleeve cuff
      `<path d="M90 202 L166 202 L176 254 L80 254 Z" fill="url(#cuff)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<rect x="86" y="194" width="84" height="18" rx="9" fill="#fef08a" stroke="${INK}" stroke-width="4.5"/>`,
      // Expressive waving hand
      `<path d="M84 156 L66 106 C62 94 78 88 83 100 L96 130 L94 74 C94 61 112 61 112 74 L114 124 L122 64 C124 51 142 52 141 65 L138 124 L152 76 C155 64 172 68 168 81 L156 136 L176 118 C186 109 199 121 189 133 L165 170 C156 186 144 196 126 196 C102 196 90 180 84 156 Z" fill="url(#skin)" stroke="${INK}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
      // Palm expression lines
      `<path d="M104 158 C114 146 138 146 148 160" fill="none" stroke="#d4895e" stroke-width="4" stroke-linecap="round"/>`,
      `<circle cx="126" cy="144" r="5" fill="#fff7ed" opacity="0.7"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#4ee2c0'], [55, '#19949c'], [100, '#0f4c6c']], '#a7f3d0', extraDefs, fg, bgExtra);
  },

  // 02: Smiling Shiba Inu Puppy
  'avatar-02'(s) {
    const extraDefs = [
      linearGrad('fur', [[0, '#ffd08a'], [55, '#f29f4b'], [100, '#cc6f24']], '20%', '0%', '80%', '100%'),
      linearGrad('scarf', [[0, '#ff5c7c'], [100, '#c81d4e']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<circle cx="128" cy="108" r="78" fill="#fff4d6" opacity="0.22"/>`,
      sparkle(54, 60, 10, '#fff7cc', 0.9),
      sparkle(204, 68, 8, '#ffffff', 0.85),
    ].join('');
    const fg = [
      // Shoulders & red bandana
      `<path d="M62 254 C68 206 94 188 128 188 C162 188 188 206 194 254 Z" fill="url(#fur)" stroke="${INK}" stroke-width="5"/>`,
      `<path d="M84 192 Q128 228 172 192 L152 238 L128 222 L104 238 Z" fill="url(#scarf)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      // Perked triangular ears
      `<path d="M66 116 L54 48 L104 76 Z" fill="url(#fur)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M72 104 L64 62 L94 80 Z" fill="#fff1d6"/>`,
      `<path d="M190 116 L202 48 L152 76 Z" fill="url(#fur)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M184 104 L192 62 L162 80 Z" fill="#fff1d6"/>`,
      // Fluffy Shiba head
      `<ellipse cx="128" cy="134" rx="70" ry="62" fill="url(#fur)" stroke="${INK}" stroke-width="5"/>`,
      // Cream cheeks & snout mask
      `<path d="M62 142 C66 118 94 126 108 134 C118 126 138 126 148 134 C162 126 190 118 194 142 C192 178 164 194 128 194 C92 194 64 178 62 142 Z" fill="#fff6e6"/>`,
      // Cute cream eyebrows
      `<ellipse cx="100" cy="108" rx="9" ry="5" fill="#fff6e6"/>`,
      `<ellipse cx="156" cy="108" rx="9" ry="5" fill="#fff6e6"/>`,
      chibiEyes(98, 158, 130, 10.5),
      cheeks(78, 178, 148, 12, 7),
      // Nose & happy smile
      `<ellipse cx="128" cy="144" rx="10" ry="7" fill="${INK}"/>`,
      `<circle cx="125" cy="142" r="2.5" fill="#ffffff" opacity="0.7"/>`,
      `<path d="M114 156 Q128 170 142 156" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>`,
      `<path d="M122 162 Q128 176 134 162 Z" fill="#ff6b8b" stroke="${INK}" stroke-width="2.5"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#ffd479'], [55, '#f97352'], [100, '#9d2c52']], '#fef08a', extraDefs, fg, bgExtra);
  },

  // 03: SignVoice Buddy Bot Mascot
  'avatar-03'(s) {
    const extraDefs = [
      linearGrad('body', [[0, '#ffffff'], [55, '#d9f2ff'], [100, '#90c7eb']], '15%', '0%', '85%', '100%'),
      linearGrad('screen', [[0, '#1e2959'], [100, '#0b1026']], '0%', '0%', '100%', '100%'),
      linearGrad('teal', [[0, '#5ef2d6'], [100, '#0ea5e9']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<circle cx="128" cy="128" r="94" fill="none" stroke="#5ef2d6" stroke-width="2.5" stroke-dasharray="12 10" opacity="0.35"/>`,
      sparkle(48, 62, 10, '#5ef2d6', 0.92),
      sparkle(208, 72, 9, '#fef08a', 0.92),
    ].join('');
    const fg = [
      // Antenna + glowing heart tip
      `<line x1="128" y1="68" x2="128" y2="42" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`,
      `<circle cx="128" cy="36" r="11" fill="url(#teal)" stroke="${INK}" stroke-width="4"/>`,
      `<circle cx="124" cy="32" r="3.5" fill="#ffffff"/>`,
      // Shoulders
      `<path d="M74 252 C78 210 98 196 128 196 C158 196 178 210 182 252 Z" fill="url(#body)" stroke="${INK}" stroke-width="5"/>`,
      `<rect x="106" y="212" width="44" height="22" rx="11" fill="url(#teal)" stroke="${INK}" stroke-width="4"/>`,
      // Side ear headphones
      `<rect x="44" y="108" width="18" height="46" rx="9" fill="url(#teal)" stroke="${INK}" stroke-width="4.5"/>`,
      `<rect x="194" y="108" width="18" height="46" rx="9" fill="url(#teal)" stroke="${INK}" stroke-width="4.5"/>`,
      // Rounded robot head
      `<rect x="56" y="68" width="144" height="122" rx="46" fill="url(#body)" stroke="${INK}" stroke-width="5"/>`,
      // Glossy visor screen
      `<rect x="72" y="88" width="112" height="82" rx="28" fill="url(#screen)" stroke="${INK}" stroke-width="4"/>`,
      // Happy glowing neon cyan eyes
      `<path d="M90 128 Q103 112 116 128" fill="none" stroke="#5ef2d6" stroke-width="7" stroke-linecap="round"/>`,
      `<path d="M140 128 Q153 112 166 128" fill="none" stroke="#5ef2d6" stroke-width="7" stroke-linecap="round"/>`,
      // Cute rosy LED cheeks & smile
      `<ellipse cx="92" cy="144" rx="9" ry="5" fill="#ff7eb6" opacity="0.8"/>`,
      `<ellipse cx="164" cy="144" rx="9" ry="5" fill="#ff7eb6" opacity="0.8"/>`,
      `<path d="M116 144 Q128 156 140 144" fill="none" stroke="#fef08a" stroke-width="5" stroke-linecap="round"/>`,
      // Glass visor reflection
      `<path d="M84 102 Q100 94 120 96" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round" opacity="0.45"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#38bdf8'], [55, '#1e40af'], [100, '#0f172a']], '#5ef2d6', extraDefs, fg, bgExtra);
  },

  // 04: Dreamy Crescent Moon & Star Clouds
  'avatar-04'(s) {
    const extraDefs = [
      linearGrad('moon', [[0, '#fffbe6'], [48, '#fde047'], [100, '#f59e0b']], '20%', '10%', '85%', '90%'),
      linearGrad('cloud', [[0, '#ffffff'], [65, '#dbeafe'], [100, '#93c5fd']], '0%', '0%', '0%', '100%'),
    ].join('');
    const bgExtra = starfield([[52, 62, 10], [202, 56, 9], [194, 126, 3.5], [64, 134, 3], [164, 44, 3.5], [88, 46, 3]], '#fef9c3');
    const fg = [
      // Big radiant crescent moon
      `<path d="M158 52 A76 76 0 1 0 198 176 A58 58 0 1 1 158 52 Z" fill="url(#moon)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      // Sleeping happy moon face
      `<path d="M86 124 Q94 132 102 124" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>`,
      `<path d="M114 130 Q122 138 130 130" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>`,
      `<ellipse cx="86" cy="138" rx="8" ry="5" fill="#fb7185" opacity="0.5"/>`,
      `<path d="M100 142 Q107 148 114 142" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`,
      // Hanging golden star charm
      `<line x1="168" y1="68" x2="168" y2="108" stroke="#fef08a" stroke-width="3" stroke-dasharray="4 4"/>`,
      `<polygon points="${starPoints(168, 122, 20, 8.5, 5, 0)}" fill="#fff7cc" stroke="${INK}" stroke-width="3.8" stroke-linejoin="round"/>`,
      // Soft pillowy clouds below
      `<path d="M36 218 C36 196 58 184 78 192 C90 174 124 174 136 192 C154 182 182 188 188 206 C206 204 224 214 224 234 L224 256 L36 256 Z" fill="url(#cloud)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#3b2f8f'], [55, '#1e205e'], [100, '#0b1026']], '#fde047', extraDefs, fg, bgExtra);
  },

  // 05: Adorable Calico Cat
  'avatar-05'(s) {
    const extraDefs = [
      linearGrad('cat', [[0, '#ffffff'], [70, '#fff4e6'], [100, '#f3d9bf']], '0%', '0%', '0%', '100%'),
      linearGrad('patch', [[0, '#ffb56b'], [100, '#e07a38']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<circle cx="128" cy="130" r="88" fill="#ffffff" opacity="0.14"/>`,
      sparkle(50, 68, 9, '#ffffff', 0.9),
      sparkle(206, 62, 10, '#fef08a', 0.92),
    ].join('');
    const fg = [
      // Body & cute bow collar
      `<path d="M68 254 C74 208 98 192 128 192 C158 192 182 208 188 254 Z" fill="url(#cat)" stroke="${INK}" stroke-width="5"/>`,
      `<path d="M98 202 L128 214 L158 202 L152 222 L128 214 L104 222 Z" fill="#ff6b9d" stroke="${INK}" stroke-width="3.6" stroke-linejoin="round"/>`,
      `<circle cx="128" cy="214" r="7" fill="#fde047" stroke="${INK}" stroke-width="3"/>`,
      // Ears
      `<path d="M64 114 L56 48 L108 78 Z" fill="url(#patch)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M70 102 L65 64 L96 82 Z" fill="#ffb8cc"/>`,
      `<path d="M192 114 L200 48 L148 78 Z" fill="#473c5e" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M186 102 L191 64 L160 82 Z" fill="#ffb8cc"/>`,
      // Round cat face
      `<ellipse cx="128" cy="136" rx="70" ry="60" fill="url(#cat)" stroke="${INK}" stroke-width="5"/>`,
      // Calico patches
      `<path d="M62 120 C70 86 100 76 116 80 C106 102 90 120 62 124 Z" fill="url(#patch)"/>`,
      `<path d="M194 120 C186 88 158 76 144 80 C156 100 172 116 194 122 Z" fill="#473c5e"/>`,
      // Re-stroke face outline cleanly
      `<ellipse cx="128" cy="136" rx="70" ry="60" fill="none" stroke="${INK}" stroke-width="5"/>`,
      chibiEyes(98, 158, 134, 11),
      cheeks(76, 180, 150, 12, 7),
      // Pink triangle nose & cat ":3" mouth
      `<polygon points="122,144 134,144 128,151" fill="#ff6b9d"/>`,
      `<path d="M112 156 Q120 165 128 154 Q136 165 144 156" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
      // Whiskers
      `<path d="M46 136 L70 140 M46 150 L70 149 M210 136 L186 140 M210 150 L186 149" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#fbcfe8'], [52, '#f472b6'], [100, '#9d174d']], '#fde68a', extraDefs, fg, bgExtra);
  },

  // 06: Sign-language "I Love You" Hand Sign
  'avatar-06'(s) {
    const extraDefs = [
      linearGrad('skin', [[0, '#ffebd6'], [60, '#f7c59f'], [100, '#de966a']], '20%', '0%', '80%', '100%'),
      linearGrad('heart', [[0, '#ff8fab'], [50, '#f43f5e'], [100, '#be123c']], '20%', '0%', '80%', '100%'),
    ].join('');
    const bgExtra = [
      // Floating glowing heart behind hand
      `<path d="M128 194 C78 158 50 124 50 92 C50 66 72 48 96 48 C112 48 122 58 128 68 C134 58 144 48 160 48 C184 48 206 66 206 92 C206 124 178 158 128 194 Z" fill="url(#heart)" opacity="0.28"/>`,
      sparkle(54, 62, 10, '#fef08a', 0.95),
      sparkle(204, 64, 9, '#ffffff', 0.92),
    ].join('');
    const fg = [
      // Small floating hearts
      `<path d="M128 76 C116 64 106 54 106 44 C106 36 112 31 119 31 C124 31 127 34 128 38 C129 34 132 31 137 31 C144 31 150 36 150 44 C150 54 140 64 128 76 Z" fill="url(#heart)" stroke="${INK}" stroke-width="3.8" stroke-linejoin="round"/>`,
      // Wrist
      `<rect x="98" y="198" width="60" height="58" rx="14" fill="#fef08a" stroke="${INK}" stroke-width="5"/>`,
      // ILY Hand: outstretched thumb (left), index finger (left-up), pinky (right-up), curled middle+ring fingers
      `<path d="M88 172 L56 144 C46 135 58 120 70 129 L92 146 L88 80 C88 66 106 66 106 80 L108 134 L148 134 L152 84 C153 70 171 71 170 85 L164 166 C162 192 148 206 126 206 C104 206 92 192 88 172 Z" fill="url(#skin)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      // Two neatly folded center fingers
      `<rect x="108" y="124" width="21" height="32" rx="10" fill="url(#skin)" stroke="${INK}" stroke-width="4.5"/>`,
      `<rect x="129" y="126" width="21" height="30" rx="10" fill="url(#skin)" stroke="${INK}" stroke-width="4.5"/>`,
      `<path d="M104 176 Q128 186 148 174" fill="none" stroke="#d4845a" stroke-width="4" stroke-linecap="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#fda4af'], [50, '#fb7185'], [100, '#881337']], '#fef08a', extraDefs, fg, bgExtra);
  },

  // 07: Wise Teal Owl with Golden Spectacles
  'avatar-07'(s) {
    const extraDefs = [
      linearGrad('owl', [[0, '#5eead4'], [55, '#0d9488'], [100, '#134e4a']], '20%', '0%', '80%', '100%'),
      linearGrad('belly', [[0, '#fffbe6'], [100, '#fde68a']], '0%', '0%', '0%', '100%'),
    ].join('');
    const bgExtra = starfield([[52, 58, 9], [204, 54, 10], [66, 106, 3], [198, 118, 3.5]], '#fef08a');
    const fg = [
      // Round feathered owl body
      `<path d="M62 248 C58 190 70 120 74 96 L58 64 L96 80 C114 72 142 72 160 80 L198 64 L182 96 C186 120 198 190 194 248 Z" fill="url(#owl)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      // Warm scalloped belly
      `<ellipse cx="128" cy="216" rx="48" ry="44" fill="url(#belly)" stroke="${INK}" stroke-width="4.2"/>`,
      `<path d="M104 206 Q112 214 120 206 M136 206 Q144 214 152 206 M120 222 Q128 230 136 222" fill="none" stroke="#d97706" stroke-width="3.5" stroke-linecap="round"/>`,
      // Facial eye discs
      `<circle cx="96" cy="134" r="32" fill="#ecfdf5" stroke="${INK}" stroke-width="4.5"/>`,
      `<circle cx="160" cy="134" r="32" fill="#ecfdf5" stroke="${INK}" stroke-width="4.5"/>`,
      chibiEyes(96, 160, 134, 13, '#1e293b'),
      // Round golden scholarly spectacles
      `<circle cx="96" cy="134" r="24" fill="none" stroke="#facc15" stroke-width="5.5"/>`,
      `<circle cx="160" cy="134" r="24" fill="none" stroke="#facc15" stroke-width="5.5"/>`,
      `<line x1="120" y1="134" x2="136" y2="134" stroke="#facc15" stroke-width="5.5"/>`,
      // Golden beak
      `<polygon points="118,148 138,148 128,168" fill="#f59e0b" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#0ea5e9'], [55, '#1e3a8a'], [100, '#0b1026']], '#5eead4', extraDefs, fg, bgExtra);
  },

  // 08: Retro Rocket Ship in Space
  'avatar-08'(s) {
    const extraDefs = [
      linearGrad('hull', [[0, '#ffffff'], [60, '#e2e8f0'], [100, '#94a3b8']], '0%', '0%', '100%', '100%'),
      linearGrad('nose', [[0, '#ff7eb6'], [50, '#f43f5e'], [100, '#be123c']], '0%', '0%', '100%', '100%'),
      linearGrad('jet', [[0, '#ffffff'], [38, '#fde047'], [100, '#f97316']], '50%', '0%', '50%', '100%'),
    ].join('');
    const bgExtra = starfield([[50, 62, 10], [202, 66, 9], [198, 174, 8], [58, 168, 3.5], [164, 46, 3.5], [96, 44, 3]], '#ffffff');
    const fg = [
      `<g transform="rotate(34 128 128)">`,
      // Blazing exhaust flame
      `<path d="M106 184 C102 214 114 236 128 248 C142 236 154 214 150 184 Z" fill="url(#jet)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      // Side tail fins
      `<path d="M92 146 L62 184 L96 182 Z" fill="url(#nose)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      `<path d="M164 146 L194 184 L160 182 Z" fill="url(#nose)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      // Main fuselage
      `<path d="M128 36 C160 66 168 124 158 184 L98 184 C88 124 96 66 128 36 Z" fill="url(#hull)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      // Red nose cone
      `<path d="M128 36 C144 50 153 70 157 90 L99 90 C103 70 112 50 128 36 Z" fill="url(#nose)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      // Glowing cyan porthole window
      `<circle cx="128" cy="126" r="22" fill="#38bdf8" stroke="${INK}" stroke-width="4.5"/>`,
      `<circle cx="128" cy="126" r="15" fill="#7dd3fc"/>`,
      `<circle cx="122" cy="119" r="5" fill="#ffffff" opacity="0.9"/>`,
      `</g>`,
    ].join('');
    return avatarShell(s.title, [[0, '#38bdf8'], [50, '#1d4ed8'], [100, '#0f172a']], '#7dd3fc', extraDefs, fg, bgExtra);
  },

  // 09: Cheerful Cloud Spirit Mascot with Headphones
  'avatar-09'(s) {
    const extraDefs = [
      linearGrad('cld', [[0, '#ffffff'], [65, '#e0f2fe'], [100, '#bae6fd']], '20%', '0%', '80%', '100%'),
      linearGrad('hp', [[0, '#67e8f9'], [100, '#2563eb']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<path d="M46 184 Q72 170 98 184 T150 184 T208 184" fill="none" stroke="#ffffff" stroke-width="3.5" opacity="0.35"/>`,
      sparkle(56, 62, 10, '#ffffff', 0.94),
      sparkle(202, 70, 9, '#fef08a', 0.92),
    ].join('');
    const fg = [
      // Headphone arch
      `<path d="M56 138 A72 72 0 0 1 200 138" fill="none" stroke="${INK}" stroke-width="15" stroke-linecap="round"/>`,
      `<path d="M56 138 A72 72 0 0 1 200 138" fill="none" stroke="url(#hp)" stroke-width="8" stroke-linecap="round"/>`,
      // Earcups
      `<rect x="40" y="122" width="24" height="46" rx="12" fill="url(#hp)" stroke="${INK}" stroke-width="4.5"/>`,
      `<rect x="192" y="122" width="24" height="46" rx="12" fill="url(#hp)" stroke="${INK}" stroke-width="4.5"/>`,
      // Fluffy cloud spirit body
      `<path d="M62 178 C48 158 56 126 80 120 C84 94 108 78 132 82 C156 76 182 94 184 120 C206 128 210 160 194 178 C184 196 158 202 128 200 C98 202 72 196 62 178 Z" fill="url(#cld)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      chibiEyes(102, 154, 142, 10),
      cheeks(82, 174, 156, 12, 7, '#f472b6'),
      `<path d="M116 156 Q128 169 140 156" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#7dd3fc'], [52, '#0284c7'], [100, '#1e3a8a']], '#e0f2fe', extraDefs, fg, bgExtra);
  },

  // 10: Sign-language "OK / Tuyệt vời" Hand Gesture
  'avatar-10'(s) {
    const extraDefs = [
      linearGrad('skin', [[0, '#ffebd6'], [60, '#f7c59f'], [100, '#de966a']], '20%', '0%', '80%', '100%'),
      linearGrad('cuff', [[0, '#60a5fa'], [100, '#1d4ed8']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<circle cx="128" cy="126" r="82" fill="none" stroke="#99f0ff" stroke-width="3" opacity="0.4"/>`,
      `<circle cx="128" cy="126" r="64" fill="none" stroke="#ffffff" stroke-width="2" stroke-dasharray="8 8" opacity="0.45"/>`,
      sparkle(56, 62, 11, '#ffffff', 0.96),
      sparkle(202, 74, 10, '#fef08a', 0.94),
    ].join('');
    const fg = [
      `<path d="M92 204 L164 204 L172 254 L84 254 Z" fill="url(#cuff)" stroke="${INK}" stroke-width="5"/>`,
      `<rect x="88" y="194" width="80" height="16" rx="8" fill="#a5f3fc" stroke="${INK}" stroke-width="4.2"/>`,
      // Three fanned upright fingers (middle, ring, pinky) + palm
      `<path d="M84 166 C76 140 82 114 98 106 L112 72 C116 60 132 64 129 77 L122 112 L138 66 C142 54 159 59 155 72 L144 118 L164 80 C170 69 186 76 179 88 L158 148 C166 178 152 198 126 198 C100 198 88 184 84 166 Z" fill="url(#skin)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      // Thumb + Index forming crisp OK circle
      `<path d="M84 148 C70 132 76 106 96 104 C114 102 126 116 122 136 C118 152 100 160 84 148 Z" fill="url(#skin)" stroke="${INK}" stroke-width="5"/>`,
      `<circle cx="98" cy="130" r="11" fill="#0ea5e9" stroke="${INK}" stroke-width="4"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#38bdf8'], [52, '#2563eb'], [100, '#1e1b4b']], '#99f0ff', extraDefs, fg, bgExtra);
  },

  // 11: Playful Red Fox under Aurora Night
  'avatar-11'(s) {
    const extraDefs = [
      linearGrad('fox', [[0, '#ff9f43'], [55, '#ea580c'], [100, '#9a3412']], '20%', '0%', '80%', '100%'),
      linearGrad('aur', [[0, '#5eead4', 0.65], [50, '#38bdf8', 0.4], [100, '#a855f7', 0]], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<path d="M16 96 Q94 42 152 78 T248 56 L248 118 Q170 144 108 114 T16 142 Z" fill="url(#aur)"/>`,
      starfield([[56, 52, 8], [202, 56, 9], [168, 42, 3]], '#ecfdf5'),
    ].join('');
    const fg = [
      // Body & fluffy white chest tuft
      `<path d="M68 254 C74 208 98 192 128 192 C158 192 182 208 188 254 Z" fill="url(#fox)" stroke="${INK}" stroke-width="5"/>`,
      `<path d="M104 196 L128 242 L152 196 Z" fill="#fff8eb" stroke="${INK}" stroke-width="3.6" stroke-linejoin="round"/>`,
      // Tall pointed fox ears with dark tips
      `<path d="M68 118 L48 44 L112 78 Z" fill="url(#fox)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M62 84 L48 44 L78 62 Z" fill="#2c1e38"/>`,
      `<path d="M74 106 L64 66 L98 84 Z" fill="#fff5e6"/>`,
      `<path d="M188 118 L208 44 L144 78 Z" fill="url(#fox)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M194 84 L208 44 L178 62 Z" fill="#2c1e38"/>`,
      `<path d="M182 106 L192 66 L158 84 Z" fill="#fff5e6"/>`,
      // Sleek diamond-fluffy fox face
      `<path d="M52 142 C60 94 94 76 128 76 C162 76 196 94 204 142 C188 178 158 196 128 198 C98 196 68 178 52 142 Z" fill="url(#fox)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      // White cheek flares
      `<path d="M54 144 C78 134 106 146 128 196 C96 194 68 176 54 144 Z" fill="#fff8eb"/>`,
      `<path d="M202 144 C178 134 150 146 128 196 C160 194 188 176 202 144 Z" fill="#fff8eb"/>`,
      `<path d="M52 142 C60 94 94 76 128 76 C162 76 196 94 204 142 C188 178 158 196 128 198 C98 196 68 178 52 142 Z" fill="none" stroke="${INK}" stroke-width="5"/>`,
      chibiEyes(98, 158, 132, 10.5),
      cheeks(78, 178, 150, 11, 6),
      `<ellipse cx="128" cy="154" rx="9" ry="6.5" fill="${INK}"/>`,
      `<path d="M116 166 Q128 176 140 166" fill="none" stroke="${INK}" stroke-width="3.8" stroke-linecap="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#0f766e'], [52, '#1e3a8a'], [100, '#0b1026']], '#5eead4', extraDefs, fg, bgExtra);
  },

  // 12: Pastel Ringed Saturn & Moonlets
  'avatar-12'(s) {
    const extraDefs = [
      linearGrad('sat', [[0, '#fef08a'], [35, '#f9a8d4'], [70, '#818cf8'], [100, '#312e81']], '15%', '10%', '85%', '90%'),
      linearGrad('ring', [[0, '#a5f3fc'], [50, '#fef08a'], [100, '#f472b6']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = starfield([[52, 58, 10], [202, 60, 9], [192, 194, 9], [64, 186, 4], [128, 38, 3.5]], '#ffffff');
    const fg = [
      // Back ring arc
      `<g transform="rotate(-24 128 128)">`,
      `<path d="M22 128 A106 34 0 0 1 234 128" fill="none" stroke="${INK}" stroke-width="20"/>`,
      `<path d="M22 128 A106 34 0 0 1 234 128" fill="none" stroke="url(#ring)" stroke-width="12"/>`,
      `</g>`,
      // Main planet sphere
      `<circle cx="128" cy="128" r="62" fill="url(#sat)" stroke="${INK}" stroke-width="5"/>`,
      // Cloud bands
      `<path d="M74 106 Q128 124 182 104" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" opacity="0.38"/>`,
      `<path d="M72 146 Q128 164 184 142" fill="none" stroke="#fef08a" stroke-width="5" stroke-linecap="round" opacity="0.35"/>`,
      // Cute kawaii planet face
      chibiEyes(108, 148, 122, 8.5),
      cheeks(92, 164, 134, 9, 5),
      `<path d="M120 134 Q128 142 136 134" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`,
      // Front ring arc passing over planet
      `<g transform="rotate(-24 128 128)">`,
      `<path d="M22 128 A106 34 0 0 0 234 128" fill="none" stroke="${INK}" stroke-width="20" stroke-linecap="round"/>`,
      `<path d="M22 128 A106 34 0 0 0 234 128" fill="none" stroke="url(#ring)" stroke-width="12" stroke-linecap="round"/>`,
      `</g>`,
      // Orbiting mini moon
      `<circle cx="194" cy="76" r="14" fill="#fef08a" stroke="${INK}" stroke-width="4"/>`,
      `<circle cx="190" cy="72" r="4" fill="#ffffff" opacity="0.7"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#38bdf8'], [50, '#3730a3'], [100, '#0f0c2e']], '#f472b6', extraDefs, fg, bgExtra);
  },

  // 13: Chibi Star Wizard Mascot
  'avatar-13'(s) {
    const extraDefs = [
      linearGrad('hat', [[0, '#a855f7'], [55, '#5b21b6'], [100, '#2e1065']], '20%', '0%', '80%', '100%'),
      linearGrad('gold', [[0, '#fffbe6'], [50, '#facc15'], [100, '#d97706']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = starfield([[48, 72, 10], [208, 66, 11], [198, 164, 8], [52, 174, 4]], '#fef08a');
    const fg = [
      // Wizard cloak
      `<path d="M62 254 C70 202 96 188 128 188 C160 188 186 202 194 254 Z" fill="url(#hat)" stroke="${INK}" stroke-width="5"/>`,
      `<path d="M98 192 L128 220 L158 192" fill="none" stroke="url(#gold)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`,
      // Cute mysterious glowing face under hat
      `<ellipse cx="128" cy="152" rx="54" ry="46" fill="#23164a" stroke="${INK}" stroke-width="5"/>`,
      // Glowing golden wizard eyes
      `<ellipse cx="106" cy="154" rx="10" ry="13" fill="#fef08a"/>`,
      `<ellipse cx="150" cy="154" rx="10" ry="13" fill="#fef08a"/>`,
      `<circle cx="103" cy="150" r="3.5" fill="#ffffff"/>`,
      `<circle cx="147" cy="150" r="3.5" fill="#ffffff"/>`,
      // Wide wizard hat brim & crooked starry cone
      `<ellipse cx="128" cy="116" rx="88" ry="22" fill="url(#hat)" stroke="${INK}" stroke-width="5"/>`,
      `<path d="M74 114 C84 74 106 38 144 30 C166 26 184 42 174 58 C164 52 152 58 156 76 C164 92 174 104 182 114 Z" fill="url(#hat)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      // Golden hatband & star emblem
      `<path d="M76 112 Q128 128 180 112" fill="none" stroke="url(#gold)" stroke-width="9" stroke-linecap="round"/>`,
      `<polygon points="${starPoints(128, 84, 15, 6.5, 5, 0)}" fill="url(#gold)" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#c084fc'], [52, '#581c87'], [100, '#140833']], '#fde047', extraDefs, fg, bgExtra);
  },

  // 14: Cute Baby Panda under Amethyst Moon
  'avatar-14'(s) {
    const extraDefs = [
      linearGrad('fur', [[0, '#ffffff'], [75, '#f1f5f9'], [100, '#cbd5e1']], '0%', '0%', '0%', '100%'),
      linearGrad('bam', [[0, '#86efac'], [100, '#15803d']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<circle cx="182" cy="72" r="34" fill="#fef08a" opacity="0.28"/>`,
      sparkle(56, 60, 10, '#f5d0fe', 0.94),
      sparkle(204, 68, 9, '#fef08a', 0.92),
    ].join('');
    const fg = [
      // Shoulders
      `<path d="M62 254 C68 206 94 190 128 190 C162 190 188 206 194 254 Z" fill="#231f3a" stroke="${INK}" stroke-width="5"/>`,
      `<ellipse cx="128" cy="232" rx="34" ry="26" fill="url(#fur)"/>`,
      // Round black panda ears
      `<circle cx="72" cy="78" r="26" fill="#231f3a" stroke="${INK}" stroke-width="5"/>`,
      `<circle cx="184" cy="78" r="26" fill="#231f3a" stroke="${INK}" stroke-width="5"/>`,
      // Chubby white panda head
      `<ellipse cx="128" cy="134" rx="70" ry="60" fill="url(#fur)" stroke="${INK}" stroke-width="5"/>`,
      // Iconic tilted dark eye patches
      `<ellipse cx="94" cy="132" rx="22" ry="18" transform="rotate(-18 94 132)" fill="#231f3a"/>`,
      `<ellipse cx="162" cy="132" rx="22" ry="18" transform="rotate(18 162 132)" fill="#231f3a"/>`,
      chibiEyes(96, 160, 132, 9.5, '#0b0a18', '#ffffff'),
      cheeks(74, 182, 152, 12, 7),
      `<ellipse cx="128" cy="146" rx="9" ry="6.5" fill="${INK}"/>`,
      `<path d="M114 158 Q128 170 142 158" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
      // Little glowing bamboo leaf sprig
      `<path d="M174 236 L208 174" stroke="url(#bam)" stroke-width="8" stroke-linecap="round"/>`,
      `<path d="M196 194 C216 184 226 192 214 206 C204 212 194 204 196 194 Z" fill="#4ade80" stroke="${INK}" stroke-width="3"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#a855f7'], [52, '#4c1d95'], [100, '#160b36']], '#e879f9', extraDefs, fg, bgExtra);
  },

  // 15: Sign-language Peace / Victory Hand ("Chiến thắng")
  'avatar-15'(s) {
    const extraDefs = [
      linearGrad('skin', [[0, '#ffebd6'], [60, '#f7c59f'], [100, '#de966a']], '20%', '0%', '80%', '100%'),
      linearGrad('cuff', [[0, '#c084fc'], [100, '#6d28d9']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<polygon points="${starPoints(128, 126, 98, 42, 8, 0)}" fill="#fde047" opacity="0.14"/>`,
      sparkle(54, 62, 12, '#fef08a', 0.96),
      sparkle(204, 68, 11, '#f5d0fe', 0.95),
    ].join('');
    const fg = [
      `<path d="M92 204 L164 204 L172 254 L84 254 Z" fill="url(#cuff)" stroke="${INK}" stroke-width="5"/>`,
      `<rect x="88" y="194" width="80" height="16" rx="8" fill="#fde047" stroke="${INK}" stroke-width="4.2"/>`,
      // Palm + V-sign index & middle fingers
      `<path d="M90 168 L78 72 C76 58 95 55 98 69 L114 126 L132 66 C136 52 155 57 151 71 L142 128 L168 134 C178 150 170 198 128 198 C100 198 92 184 90 168 Z" fill="url(#skin)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      // Curled ring + pinky + thumb across
      `<rect x="136" y="128" width="20" height="30" rx="9" fill="url(#skin)" stroke="${INK}" stroke-width="4.5"/>`,
      `<rect x="152" y="136" width="18" height="26" rx="8" fill="url(#skin)" stroke="${INK}" stroke-width="4.5"/>`,
      `<path d="M90 144 C106 132 132 136 138 152 C142 162 124 170 104 164 Z" fill="url(#skin)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#e879f9'], [50, '#7c3aed'], [100, '#1e1045']], '#fde047', extraDefs, fg, bgExtra);
  },

  // 16: Cute Helmeted Astronaut
  'avatar-16'(s) {
    const extraDefs = [
      linearGrad('suit', [[0, '#ffffff'], [65, '#e2e8f0'], [100, '#94a3b8']], '15%', '0%', '85%', '100%'),
      linearGrad('visor', [[0, '#38bdf8'], [35, '#4f46e5'], [75, '#1e1b4b'], [100, '#09071a']], '15%', '10%', '85%', '90%'),
    ].join('');
    const bgExtra = starfield([[48, 56, 10], [204, 62, 11], [198, 174, 8], [52, 178, 4], [128, 36, 3.5]], '#ffffff');
    const fg = [
      // Spacesuit torso
      `<path d="M62 254 C68 206 94 190 128 190 C162 190 188 206 194 254 Z" fill="url(#suit)" stroke="${INK}" stroke-width="5"/>`,
      `<rect x="102" y="210" width="52" height="28" rx="8" fill="#334155" stroke="${INK}" stroke-width="4"/>`,
      `<circle cx="116" cy="224" r="5" fill="#f43f5e"/>`,
      `<circle cx="132" cy="224" r="5" fill="#fde047"/>`,
      `<circle cx="144" cy="224" r="4" fill="#34d399"/>`,
      // Gold collar ring
      `<ellipse cx="128" cy="196" rx="46" ry="12" fill="#facc15" stroke="${INK}" stroke-width="4.5"/>`,
      // Round astronaut helmet
      `<circle cx="128" cy="126" r="70" fill="url(#suit)" stroke="${INK}" stroke-width="5"/>`,
      // Side comms pods
      `<rect x="48" y="110" width="14" height="32" rx="7" fill="#facc15" stroke="${INK}" stroke-width="4"/>`,
      `<rect x="194" y="110" width="14" height="32" rx="7" fill="#facc15" stroke="${INK}" stroke-width="4"/>`,
      // Dark galaxy visor reflection
      `<ellipse cx="128" cy="128" rx="52" ry="44" fill="url(#visor)" stroke="${INK}" stroke-width="4.5"/>`,
      // Reflected stars & cute eyes inside visor
      sparkle(154, 112, 8, '#fef08a', 0.95),
      `<circle cx="100" cy="108" r="10" fill="#ffffff" opacity="0.28"/>`,
      `<path d="M100 134 Q110 124 120 134" fill="none" stroke="#7dd3fc" stroke-width="5.5" stroke-linecap="round"/>`,
      `<path d="M136 134 Q146 124 156 134" fill="none" stroke="#7dd3fc" stroke-width="5.5" stroke-linecap="round"/>`,
      `<path d="M118 148 Q128 156 138 148" fill="none" stroke="#fef08a" stroke-width="4" stroke-linecap="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#818cf8'], [52, '#312e81'], [100, '#0b1020']], '#38bdf8', extraDefs, fg, bgExtra);
  },

  // 17: Majestic Arctic Crystal Wolf Pup
  'avatar-17'(s) {
    const extraDefs = [
      linearGrad('wolf', [[0, '#ffffff'], [55, '#dbeafe'], [100, '#7ea8d9']], '20%', '0%', '80%', '100%'),
      linearGrad('mane', [[0, '#e0f2fe'], [60, '#93c5fd'], [100, '#3b82f6']], '0%', '0%', '0%', '100%'),
    ].join('');
    const bgExtra = starfield([[52, 62, 11], [204, 62, 10], [60, 178, 7], [198, 176, 8]], '#e0f2fe');
    const fg = [
      // Fluffy arctic ruff & shoulders
      `<path d="M60 254 C66 204 94 188 128 188 C162 188 190 204 196 254 Z" fill="url(#mane)" stroke="${INK}" stroke-width="5"/>`,
      `<polygon points="104,196 128,236 152,196 128,210" fill="#ffffff" stroke="${INK}" stroke-width="3.6" stroke-linejoin="round"/>`,
      // Pointed wolf ears
      `<path d="M68 118 L54 44 L112 76 Z" fill="url(#wolf)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M74 106 L66 64 L98 82 Z" fill="#93c5fd"/>`,
      `<path d="M188 118 L202 44 L144 76 Z" fill="url(#wolf)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M182 106 L190 64 L158 82 Z" fill="#93c5fd"/>`,
      // Wolf head with side cheek tufts
      `<path d="M54 136 L68 92 C86 76 170 76 188 92 L202 136 L184 156 L194 166 L156 192 L128 198 L100 192 L62 166 L72 156 Z" fill="url(#wolf)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      // Blue forehead diamond mark
      `<polygon points="128,86 138,104 128,118 118,104" fill="#38bdf8" stroke="${INK}" stroke-width="3"/>`,
      // Radiant sapphire eyes
      chibiEyes(98, 158, 134, 11, '#1d4ed8', '#ffffff'),
      `<ellipse cx="128" cy="154" rx="10" ry="7" fill="${INK}"/>`,
      `<path d="M116 168 Q128 176 140 168" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#67e8f9'], [50, '#2563eb'], [100, '#172554']], '#a5f3fc', extraDefs, fg, bgExtra);
  },

  // 18: Cyber Ninja Fox Mascot
  'avatar-18'(s) {
    const extraDefs = [
      linearGrad('hood', [[0, '#4c1d95'], [60, '#1e1b4b'], [100, '#09071a']], '20%', '0%', '80%', '100%'),
      linearGrad('neon', [[0, '#f472b6'], [50, '#a855f7'], [100, '#38bdf8']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<path d="M24 176 L232 94" stroke="#f472b6" stroke-width="5" opacity="0.28"/>`,
      `<path d="M24 198 L232 116" stroke="#38bdf8" stroke-width="4" opacity="0.28"/>`,
      sparkle(56, 60, 10, '#5ef2d6', 0.95),
      sparkle(202, 66, 10, '#f472b6', 0.95),
    ].join('');
    const fg = [
      // Ninja shoulders + energy scarf
      `<path d="M62 254 C68 206 94 190 128 190 C162 190 188 206 194 254 Z" fill="url(#hood)" stroke="${INK}" stroke-width="5"/>`,
      `<path d="M74 194 Q128 220 182 194 L188 214 Q128 242 68 214 Z" fill="url(#neon)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      // Cyber fox ears
      `<path d="M66 116 L50 42 L112 76 Z" fill="url(#hood)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M74 102 L64 62 L98 80 Z" fill="url(#neon)"/>`,
      `<path d="M190 116 L206 42 L144 76 Z" fill="url(#hood)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M182 102 L192 62 L158 80 Z" fill="url(#neon)"/>`,
      // Head & mask
      `<ellipse cx="128" cy="134" rx="68" ry="60" fill="url(#hood)" stroke="${INK}" stroke-width="5"/>`,
      // Neon cyber visor band
      `<path d="M66 122 Q128 108 190 122 L184 156 Q128 168 72 156 Z" fill="#0f0a24" stroke="url(#neon)" stroke-width="4.5"/>`,
      // Glowing cyber eyes
      `<polygon points="88,136 116,130 112,146 92,146" fill="#5ef2d6"/>`,
      `<polygon points="168,136 140,130 144,146 164,146" fill="#5ef2d6"/>`,
      // Forehead headband plate
      `<rect x="100" y="88" width="56" height="16" rx="8" fill="url(#neon)" stroke="${INK}" stroke-width="3.5"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#a855f7'], [52, '#312e81'], [100, '#09071a']], '#f472b6', extraDefs, fg, bgExtra);
  },

  // 19: Golden Baby Dragon (Legend)
  'avatar-19'(s) {
    const extraDefs = [
      linearGrad('drg', [[0, '#fff7b8'], [45, '#fbbf24'], [100, '#d97706']], '20%', '0%', '80%', '100%'),
      linearGrad('horn', [[0, '#a7f3d0'], [50, '#10b981'], [100, '#047857']], '0%', '0%', '100%', '100%'),
      linearGrad('wing', [[0, '#fda4af'], [50, '#f43f5e'], [100, '#9f1239']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<circle cx="128" cy="126" r="88" fill="none" stroke="#fef08a" stroke-width="3" stroke-dasharray="12 10" opacity="0.5"/>`,
      sparkle(50, 58, 12, '#fef08a', 0.96),
      sparkle(206, 62, 11, '#a7f3d0', 0.95),
    ].join('');
    const fg = [
      // Little dragon wings peeking out
      `<path d="M68 186 L26 148 L44 196 L32 214 L76 218 Z" fill="url(#wing)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      `<path d="M188 186 L230 148 L212 196 L224 214 L180 218 Z" fill="url(#wing)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      // Body & cream ribbed belly
      `<path d="M72 254 C76 208 98 192 128 192 C158 192 180 208 184 254 Z" fill="url(#drg)" stroke="${INK}" stroke-width="5"/>`,
      `<ellipse cx="128" cy="228" rx="28" ry="26" fill="#fffbeb"/>`,
      // Curved pointed dragon horns + side dragon fin-ears (unmistakably dragon, not bunny!)
      `<path d="M84 94 C64 76 50 50 56 30 C72 42 88 54 102 82 Z" fill="url(#horn)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      `<path d="M172 94 C192 76 206 50 200 30 C184 42 168 54 154 82 Z" fill="url(#horn)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      `<path d="M64 114 L42 104 L52 126 L44 136 L68 138 Z" fill="url(#wing)" stroke="${INK}" stroke-width="3.8" stroke-linejoin="round"/>`,
      `<path d="M192 114 L214 104 L204 126 L212 136 L188 138 Z" fill="url(#wing)" stroke="${INK}" stroke-width="3.8" stroke-linejoin="round"/>`,
      // Cute fierce dragon head
      `<ellipse cx="128" cy="136" rx="64" ry="56" fill="url(#drg)" stroke="${INK}" stroke-width="5"/>`,
      // Forehead emerald scale crest + tiny fierce-cute dragon brows
      `<polygon points="128,84 140,104 128,118 116,104" fill="url(#horn)" stroke="${INK}" stroke-width="3.2"/>`,
      `<path d="M84 116 L108 122 M172 116 L148 122" stroke="#92400e" stroke-width="4" stroke-linecap="round"/>`,
      chibiEyes(98, 158, 136, 11, '#1e1938', '#ffffff'),
      cheeks(76, 180, 154, 11, 6.5, '#fb7185'),
      // Cute dragon snout, tiny fang & happy smile
      `<circle cx="118" cy="149" r="3.2" fill="${INK}"/>`,
      `<circle cx="138" cy="149" r="3.2" fill="${INK}"/>`,
      `<path d="M110 162 Q128 175 146 162" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>`,
      `<polygon points="116,165 121,174 125,167" fill="#ffffff" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#f59e0b'], [50, '#be123c'], [100, '#2e0824']], '#fde047', extraDefs, fg, bgExtra);
  },

  // 20: Radiant Supernova Sun & Solar Corona (Legend)
  'avatar-20'(s) {
    const extraDefs = [
      radialGrad('sun', [[0, '#ffffff'], [32, '#fef08a'], [68, '#f97316'], [100, '#e11d48']]),
      linearGrad('ray', [[0, '#fffbe6'], [50, '#facc15'], [100, '#f43f5e']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = starfield([[48, 54, 11], [206, 56, 10], [204, 202, 10], [50, 202, 9]], '#fffbe6');
    const fg = [
      // Prismatic tilted solar corona rings
      `<ellipse cx="128" cy="128" rx="102" ry="34" transform="rotate(-28 128 128)" fill="none" stroke="#a5f3fc" stroke-width="5" opacity="0.8"/>`,
      `<ellipse cx="128" cy="128" rx="102" ry="34" transform="rotate(28 128 128)" fill="none" stroke="#f472b6" stroke-width="5" opacity="0.8"/>`,
      // 12-point blazing sun corona
      `<polygon points="${starPoints(128, 128, 92, 62, 12, 0)}" fill="url(#ray)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      // Luminous sun core
      `<circle cx="128" cy="128" r="56" fill="url(#sun)" stroke="${INK}" stroke-width="4.5"/>`,
      chibiEyes(108, 148, 124, 9.5),
      cheeks(90, 166, 138, 10, 6, '#fb7185'),
      `<path d="M116 140 Q128 152 140 140" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#fb923c'], [48, '#7c3aed'], [100, '#0f0c2e']], '#fef08a', extraDefs, fg, bgExtra);
  },

  // 21: Sign-language Twin Hands Forming a Radiant Heart (Legend)
  'avatar-21'(s) {
    const extraDefs = [
      linearGrad('skin', [[0, '#ffebd6'], [60, '#f7c59f'], [100, '#de966a']], '20%', '0%', '80%', '100%'),
      linearGrad('prism', [[0, '#fef08a'], [35, '#ff69b4'], [70, '#38f2d8'], [100, '#818cf8']], '0%', '0%', '100%', '100%'),
    ].join('');
    const bgExtra = [
      `<circle cx="128" cy="128" r="94" fill="none" stroke="url(#prism)" stroke-width="3.5" stroke-dasharray="10 10" opacity="0.7"/>`,
      sparkle(52, 58, 12, '#ffffff', 0.98),
      sparkle(204, 60, 11, '#fef08a', 0.96),
      sparkle(128, 42, 10, '#a5f3fc', 0.95),
    ].join('');
    const fg = [
      // Glowing prismatic heart shining right between the hands
      `<path d="M128 184 C92 156 72 132 72 106 C72 86 88 72 106 72 C117 72 124 79 128 86 C132 79 139 72 150 72 C168 72 184 86 184 106 C184 132 164 156 128 184 Z" fill="url(#prism)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      // Left curving hand forming left half of heart
      `<path d="M24 198 L68 158 C54 136 52 106 66 86 C80 66 108 62 124 80 C128 84 122 96 112 94 C100 90 88 94 84 108 C80 124 94 146 120 164 C128 170 122 186 110 184 C88 180 72 192 52 224 Z" fill="url(#skin)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      // Right curving hand forming right half of heart
      `<path d="M232 198 L188 158 C202 136 204 106 190 86 C176 66 148 62 132 80 C128 84 134 96 144 94 C156 90 168 94 172 108 C176 124 162 146 136 164 C128 170 134 186 146 184 C168 180 184 192 204 224 Z" fill="url(#skin)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      sparkle(128, 120, 14, '#ffffff', 0.96),
    ].join('');
    return avatarShell(s.title, [[0, '#f472b6'], [50, '#6d28d9'], [100, '#0f172a']], '#fef08a', extraDefs, fg, bgExtra);
  },

  // 22: SignVoice Crowned Phoenix Chick Mascot (Legend)
  'avatar-22'(s) {
    const extraDefs = [
      linearGrad('phx', [[0, '#fef08a'], [45, '#fb923c'], [100, '#e11d48']], '20%', '0%', '80%', '100%'),
      linearGrad('crest', [[0, '#ffffff'], [40, '#fde047'], [100, '#f43f5e']], '50%', '0%', '50%', '100%'),
    ].join('');
    const bgExtra = [
      `<polygon points="${starPoints(128, 128, 100, 56, 10, 0)}" fill="#fde047" opacity="0.16"/>`,
      sparkle(52, 62, 12, '#fef08a', 0.98),
      sparkle(204, 62, 11, '#ffffff', 0.95),
    ].join('');
    const fg = [
      // Spreading mini fiery wings
      `<path d="M68 178 C32 150 22 126 36 122 C48 124 62 142 74 160 Z" fill="url(#phx)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      `<path d="M188 178 C224 150 234 126 220 122 C208 124 194 142 182 160 Z" fill="url(#phx)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      // Plump golden-flame phoenix chick body & head
      `<path d="M66 252 C68 202 80 166 76 138 C76 96 98 76 128 76 C158 76 180 96 180 138 C176 166 188 202 190 252 Z" fill="url(#phx)" stroke="${INK}" stroke-width="5"/>`,
      `<ellipse cx="128" cy="216" rx="38" ry="34" fill="#fff9db"/>`,
      // 3-plume fiery crown crest on head
      `<path d="M98 84 C92 52 104 44 114 64 C118 36 128 24 128 24 C128 24 138 36 142 64 C152 44 164 52 158 84 Z" fill="url(#crest)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      chibiEyes(100, 156, 134, 11),
      cheeks(78, 178, 150, 12, 7, '#f43f5e'),
      `<polygon points="118,144 138,144 128,162" fill="#fde047" stroke="${INK}" stroke-width="3.8" stroke-linejoin="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#fb7185'], [52, '#be185d'], [100, '#2a0826']], '#fef08a', extraDefs, fg, bgExtra);
  },

  // 23: Celestial White Unicorn with Rainbow Mane (Legend)
  'avatar-23'(s) {
    const extraDefs = [
      linearGrad('uni', [[0, '#ffffff'], [75, '#f5f3ff'], [100, '#ddd6fe']], '20%', '0%', '80%', '100%'),
      linearGrad('mane', [[0, '#ff69b4'], [35, '#fde047'], [70, '#38f2d8'], [100, '#818cf8']], '0%', '0%', '100%', '100%'),
      linearGrad('horn', [[0, '#fffbe6'], [50, '#facc15'], [100, '#f472b6']], '50%', '0%', '50%', '100%'),
    ].join('');
    const bgExtra = starfield([[50, 62, 11], [204, 60, 11], [198, 178, 9], [54, 178, 8]], '#ffffff');
    const fg = [
      // Flowing rainbow mane behind neck
      `<path d="M156 96 C204 106 218 158 202 224 L156 220 Z" fill="url(#mane)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      // Neck & shoulders
      `<path d="M74 254 C80 206 100 188 128 188 C156 188 176 206 182 254 Z" fill="url(#uni)" stroke="${INK}" stroke-width="5"/>`,
      // Cute unicorn ears
      `<path d="M74 110 L62 58 L104 82 Z" fill="url(#uni)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M78 98 L72 72 L96 86 Z" fill="#fbcfe8"/>`,
      `<path d="M182 110 L194 58 L152 82 Z" fill="url(#uni)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`,
      `<path d="M178 98 L184 72 L160 86 Z" fill="#fbcfe8"/>`,
      // Spiral golden-rainbow unicorn horn
      `<polygon points="116,86 128,22 140,86" fill="url(#horn)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      `<path d="M120 66 L136 60 M123 48 L133 44" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>`,
      // Unicorn face
      `<ellipse cx="128" cy="142" rx="64" ry="56" fill="url(#uni)" stroke="${INK}" stroke-width="5"/>`,
      // Sweeping rainbow bangs
      `<path d="M84 96 C106 72 152 74 176 102 C158 112 134 114 114 104 C104 112 92 112 84 96 Z" fill="url(#mane)" stroke="${INK}" stroke-width="4.2" stroke-linejoin="round"/>`,
      chibiEyes(100, 156, 140, 10.5, '#4f46e5', '#ffffff'),
      cheeks(78, 178, 156, 12, 7, '#f472b6'),
      `<path d="M116 164 Q128 175 140 164" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#f472b6'], [48, '#818cf8'], [100, '#1e1b4b']], '#fef08a', extraDefs, fg, bgExtra);
  },

  // 24: Luminous Galaxy Guardian Spirit (Legend)
  'avatar-24'(s) {
    const extraDefs = [
      linearGrad('spirit', [[0, '#ffffff'], [45, '#e0f2fe'], [100, '#a5b4fc']], '20%', '0%', '80%', '100%'),
      linearGrad('prism', [[0, '#fef08a'], [35, '#ff69b4'], [70, '#38f2d8'], [100, '#818cf8']], '0%', '0%', '100%', '100%'),
      linearGrad('halo', [[0, '#fffbe6'], [50, '#fde047'], [100, '#f472b6']], '0%', '0%', '100%', '0%'),
    ].join('');
    const bgExtra = [
      `<circle cx="128" cy="128" r="96" fill="none" stroke="url(#prism)" stroke-width="3.5" stroke-dasharray="14 10" opacity="0.7"/>`,
      starfield([[48, 56, 12], [208, 58, 12], [202, 188, 10], [54, 188, 10]], '#ffffff'),
    ].join('');
    const fg = [
      // Floating celestial angel halo
      `<ellipse cx="128" cy="48" rx="48" ry="12" fill="none" stroke="${INK}" stroke-width="10"/>`,
      `<ellipse cx="128" cy="48" rx="48" ry="12" fill="none" stroke="url(#halo)" stroke-width="5.5"/>`,
      // Ethereal prismatic cape/wings
      `<path d="M46 196 C32 152 44 122 72 132 L84 188 Z" fill="url(#prism)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      `<path d="M210 196 C224 152 212 122 184 132 L172 188 Z" fill="url(#prism)" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>`,
      // Guardian robe & diamond star core
      `<path d="M68 254 C74 204 96 188 128 188 C160 188 182 204 188 254 Z" fill="url(#spirit)" stroke="${INK}" stroke-width="5"/>`,
      `<polygon points="${starPoints(128, 224, 20, 8, 4, 0)}" fill="url(#prism)" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round"/>`,
      // Radiant celestial spirit head
      `<circle cx="128" cy="134" r="58" fill="url(#spirit)" stroke="${INK}" stroke-width="5"/>`,
      // Cosmic star crown tiara
      `<path d="M88 94 L100 66 L116 84 L128 58 L140 84 L156 66 L168 94 Z" fill="url(#halo)" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`,
      // Starry glowing eyes
      chibiEyes(104, 152, 138, 11, '#312e81', '#fef08a'),
      cheeks(84, 172, 154, 11, 6, '#f472b6'),
      `<path d="M116 156 Q128 167 140 156" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`,
    ].join('');
    return avatarShell(s.title, [[0, '#38bdf8'], [45, '#6d28d9'], [100, '#0b1020']], '#fef08a', extraDefs, fg, bgExtra);
  },
};

export function generateAvatarSvg(spec) {
  const builder = BUILDERS[spec.key];
  if (!builder) throw new Error(`Unknown avatar key: ${spec.key}`);
  return builder(spec);
}
