// 24 Tiered Badges (4 tiers x 6 motifs), 128x128 viewBox.
// Aesthetic: TikTok-live luxury profile badges (metallic bevels, faceted gems, radial glow, filigree wings).

import { f, starPoints, sparkle, facetedGem, linearGrad, radialGrad, wrapSvg, mirrorX } from './common.mjs';

export const BADGE_TIERS = {
  COMMON: {
    label: 'Thường',
    metal: [[0, '#fce0c0'], [25, '#d9955e'], [55, '#b66934'], [82, '#7d401a'], [100, '#e5a973']],
    metalDark: '#47210b',
    enamel: [[0, '#804523'], [55, '#4b2511'], [100, '#2a1308']],
    core: [[0, '#fff4df'], [45, '#f2bd7c'], [100, '#b5652c']],
    aura: [[0, '#f59e56', 0.42], [55, '#c97236', 0.16], [100, '#c97236', 0]],
    gemColors: ['#ffe4b8', '#e69447', '#8c4417', '#fff8eb'],
    accent: '#ffd8a8',
    rimLight: '#fff0d6',
    wingMetal: [[0, '#f3c291'], [50, '#b86a35'], [100, '#6e3614']],
  },
  RARE: {
    label: 'Hiếm',
    metal: [[0, '#ffffff'], [22, '#cfe4ff'], [52, '#7da7db'], [80, '#3d6399'], [100, '#c2dcff']],
    metalDark: '#1b2e52',
    enamel: [[0, '#2b6cb0'], [55, '#17386e'], [100, '#0d1e42']],
    core: [[0, '#e8fbff'], [40, '#60d5ff'], [100, '#1d56b8']],
    aura: [[0, '#5ce1ff', 0.52], [52, '#2563eb', 0.22], [100, '#2563eb', 0]],
    gemColors: ['#b5f5ff', '#38bdf8', '#1d4ed8', '#ffffff'],
    accent: '#99f0ff',
    rimLight: '#eef8ff',
    wingMetal: [[0, '#ffffff'], [48, '#a6cbf5'], [100, '#4973ad']],
  },
  EPIC: {
    label: 'Sử thi',
    metal: [[0, '#fff8c9'], [22, '#ffd452'], [52, '#e39617'], [80, '#8f4c09'], [100, '#ffe37a']],
    metalDark: '#3c1b59',
    enamel: [[0, '#9333ea'], [52, '#581c87'], [100, '#280a4a']],
    core: [[0, '#fff6cc'], [38, '#f0abfc'], [75, '#a855f7'], [100, '#5b21b6']],
    aura: [[0, '#e879f9', 0.56], [48, '#a855f7', 0.28], [78, '#f59e0b', 0.12], [100, '#7c3aed', 0]],
    gemColors: ['#f5d0fe', '#c084fc', '#6b21a8', '#ffffff'],
    accent: '#fde68a',
    rimLight: '#fff7d1',
    wingMetal: [[0, '#fff4ba'], [45, '#f5b027'], [100, '#9a4d0c']],
  },
  LEGEND: {
    label: 'Huyền thoại',
    metal: [[0, '#fffbe0'], [18, '#ffd954'], [38, '#ff7eb6'], [58, '#5ef2d6'], [78, '#7aa7ff'], [100, '#ffe875']],
    metalDark: '#231247',
    enamel: [[0, '#3b1c7a'], [45, '#1d1452'], [100, '#0f0c2e']],
    core: [[0, '#ffffff'], [22, '#ffe46b'], [46, '#ff66a8'], [70, '#38f2d8'], [100, '#6c7bff']],
    aura: [[0, '#fff08a', 0.65], [32, '#ff69b4', 0.36], [62, '#38f2d8', 0.22], [84, '#818cf8', 0.1], [100, '#6366f1', 0]],
    gemColors: ['#fef08a', '#f472b6', '#4f46e5', '#a5f3fc'],
    accent: '#ffffff',
    rimLight: '#fffbe6',
    wingMetal: [[0, '#fff7cc'], [35, '#ff8fc7'], [68, '#54f0db'], [100, '#7a7cff']],
  },
};

export const BADGE_MOTIFS = [
  { motif: 'shield', vi: 'Khiên Hộ Vệ' },
  { motif: 'gem', vi: 'Ngọc Bảo Thạch' },
  { motif: 'medal', vi: 'Huân Chương Vinh Quang' },
  { motif: 'crown', vi: 'Vương Miện Hoàng Gia' },
  { motif: 'flame', vi: 'Ngọn Lửa Bền Bỉ' },
  { motif: 'hand-star', vi: 'Bàn Tay Ánh Sao' },
];

export const BADGE_SPECS = (() => {
  const tiers = ['COMMON', 'RARE', 'EPIC', 'LEGEND'];
  const list = [];
  let idx = 1;
  for (const tier of tiers) {
    for (const m of BADGE_MOTIFS) {
      list.push({
        key: `badge-${String(idx).padStart(2, '0')}`,
        index: idx,
        tier,
        motif: m.motif,
        viName: `${m.vi} · ${BADGE_TIERS[tier].label}`,
      });
      idx++;
    }
  }
  return list;
})();

function renderTierFrame(tier, t) {
  if (tier === 'COMMON') {
    // Classic bevelled octagonal bronze crest with 4 rivets + bottom point
    return [
      `<circle cx="64" cy="64" r="56" fill="url(#aura)"/>`,
      // Outer metallic crest
      `<path d="M64 14 L104 28 L112 66 C110 92 90 109 64 118 C38 109 18 92 16 66 L24 28 Z" fill="url(#metal)" stroke="${t.metalDark}" stroke-width="2.6" stroke-linejoin="round"/>`,
      // Inner bevel ring
      `<path d="M64 21 L97 33 L104 66 C102 88 86 102 64 110 C42 102 26 88 24 66 L31 33 Z" fill="url(#enamel)" stroke="${t.rimLight}" stroke-width="1.4" stroke-opacity="0.7"/>`,
      // Specular top highlight
      `<path d="M33 36 L64 25 L95 36" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" opacity="0.45"/>`,
      // 4 subtle bronze rivets
      `<circle cx="29" cy="34" r="2.6" fill="${t.rimLight}" stroke="${t.metalDark}" stroke-width="1"/>`,
      `<circle cx="99" cy="34" r="2.6" fill="${t.rimLight}" stroke="${t.metalDark}" stroke-width="1"/>`,
      `<circle cx="23" cy="67" r="2.4" fill="${t.rimLight}" stroke="${t.metalDark}" stroke-width="1"/>`,
      `<circle cx="105" cy="67" r="2.4" fill="${t.rimLight}" stroke="${t.metalDark}" stroke-width="1"/>`,
      // Bottom accent stud
      facetedGem(64, 113, 5, 6, t.gemColors, t.metalDark, 1.3),
    ].join('');
  }

  if (tier === 'RARE') {
    // Silver-sapphire winged chevron crest with glowing diamond top & side fins
    const sideWing = [
      `<path d="M22 50 L6 42 L13 58 L7 67 L22 72 Z" fill="url(#wing)" stroke="${t.metalDark}" stroke-width="2" stroke-linejoin="round"/>`,
      `<path d="M20 55 L11 50 L16 61 Z" fill="#ffffff" opacity="0.55"/>`,
    ].join('');
    return [
      `<circle cx="64" cy="64" r="59" fill="url(#aura)"/>`,
      mirrorX(64, sideWing),
      // Outer sculpted crest
      `<path d="M64 11 L106 27 L111 66 C108 93 88 109 64 119 C40 109 20 93 17 66 L22 27 Z" fill="url(#metal)" stroke="${t.metalDark}" stroke-width="2.5" stroke-linejoin="round"/>`,
      // Faceted bright rim overlay
      `<path d="M64 16 L101 30 L106 65 C103 89 85 104 64 113 C43 104 25 89 22 65 L27 30 Z" fill="none" stroke="#ffffff" stroke-width="1.3" opacity="0.65"/>`,
      // Deep sapphire inner enamel
      `<path d="M64 21 L96 33 L101 65 C98 86 83 99 64 107 C45 99 30 86 27 65 L32 33 Z" fill="url(#enamel)" stroke="${t.accent}" stroke-width="1.3" stroke-opacity="0.7"/>`,
      // Inner ice glow
      `<circle cx="64" cy="62" r="27" fill="url(#aura)" opacity="0.75"/>`,
      // Top & bottom gems
      facetedGem(64, 15, 7, 8, t.gemColors, t.metalDark, 1.4),
      facetedGem(64, 114, 5.5, 6.5, t.gemColors, t.metalDark, 1.3),
      sparkle(104, 24, 6.5, '#ffffff', 0.9),
      sparkle(22, 98, 5, '#99f0ff', 0.85),
    ].join('');
  }

  if (tier === 'EPIC') {
    // Royal gold & amethyst sweeping winged medallion with crown finial & ribbon tails
    const wing = [
      `<path d="M24 44 C11 32 5 35 4 44 C9 46 14 48 19 52 C8 50 5 55 8 62 C13 62 17 62 21 63 C12 66 11 72 17 77 C21 76 24 74 27 72 Z" fill="url(#wing)" stroke="${t.metalDark}" stroke-width="2" stroke-linejoin="round"/>`,
      `<path d="M22 48 C14 41 10 42 9 45 C14 47 17 49 21 53 Z" fill="#fff9db" opacity="0.7"/>`,
    ].join('');
    const ribbon = `<path d="M46 105 L38 122 L50 116 L58 123 L60 109 Z" fill="url(#enamel)" stroke="${t.accent}" stroke-width="1.5" stroke-linejoin="round"/>`;
    return [
      `<circle cx="64" cy="64" r="62" fill="url(#aura)"/>`,
      mirrorX(64, ribbon),
      mirrorX(64, wing),
      // Top golden crown finial
      `<path d="M48 22 L54 8 L64 16 L74 8 L80 22 Z" fill="url(#metal)" stroke="${t.metalDark}" stroke-width="2" stroke-linejoin="round"/>`,
      // Outer scalloped gold frame
      `<path d="M64 15 C84 15 102 27 106 48 C110 72 98 98 64 114 C30 98 18 72 22 48 C26 27 44 15 64 15 Z" fill="url(#metal)" stroke="${t.metalDark}" stroke-width="2.5"/>`,
      // Inner filigree bezel
      `<path d="M64 22 C80 22 95 32 98 50 C101 70 91 92 64 106 C37 92 27 70 30 50 C33 32 48 22 64 22 Z" fill="url(#enamel)" stroke="#fde68a" stroke-width="1.6"/>`,
      // Glowing inner amethyst aura
      `<circle cx="64" cy="62" r="30" fill="url(#aura)" opacity="0.9"/>`,
      // Specular crescent inside enamel
      `<path d="M37 47 C40 33 51 26 64 26 C77 26 88 33 91 47" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" opacity="0.45"/>`,
      // Crown & bottom amethyst jewels
      facetedGem(64, 17, 7.5, 8.5, t.gemColors, t.metalDark, 1.4),
      facetedGem(64, 111, 6.5, 7.5, t.gemColors, t.metalDark, 1.4),
      sparkle(20, 24, 7, '#fde68a', 0.95),
      sparkle(108, 26, 6, '#f5d0fe', 0.95),
      sparkle(106, 98, 5.5, '#ffffff', 0.9),
    ].join('');
  }

  // LEGEND: Celestial rainbow + gold seraphic wings, floating tiara crown, halo ring, sparkles
  const seraphWing = [
    `<path d="M27 38 C13 20 3 22 3 34 C9 37 15 41 21 46 C8 42 2 47 4 56 C10 57 16 58 21 60 C9 60 6 67 11 74 C16 74 21 73 25 71 C16 77 16 84 24 87 C28 84 31 80 33 76 Z" fill="url(#wing)" stroke="${t.metalDark}" stroke-width="2" stroke-linejoin="round"/>`,
    `<path d="M25 41 C15 29 9 29 8 34 C14 37 18 40 23 45 Z" fill="#ffffff" opacity="0.72"/>`,
    `<path d="M22 54 C13 50 9 52 9 55 C14 56 18 57 22 59 Z" fill="#fff7cc" opacity="0.65"/>`,
  ].join('');
  const tailRibbon = `<path d="M46 101 L33 123 L48 116 L58 124 L61 107 Z" fill="url(#wing)" stroke="${t.metalDark}" stroke-width="1.8" stroke-linejoin="round"/>`;
  return [
    // Luminous rainbow double halo behind badge
    `<circle cx="64" cy="64" r="63" fill="url(#aura)"/>`,
    `<circle cx="64" cy="64" r="53" fill="none" stroke="url(#metal)" stroke-width="2" stroke-dasharray="6 5" opacity="0.72"/>`,
    mirrorX(64, tailRibbon),
    mirrorX(64, seraphWing),
    // Floating sovereign tiara crown at top
    `<path d="M44 24 L48 8 L58 16 L64 4 L70 16 L80 8 L84 24 Z" fill="url(#metal)" stroke="${t.metalDark}" stroke-width="2" stroke-linejoin="round"/>`,
    `<circle cx="48" cy="8" r="2.4" fill="#fffbe6"/>`,
    `<circle cx="64" cy="4.5" r="3" fill="#ffffff"/>`,
    `<circle cx="80" cy="8" r="2.4" fill="#fffbe6"/>`,
    // Grand sculpted holographic crest
    `<path d="M64 16 C86 16 104 29 107 51 C110 75 96 99 64 114 C32 99 18 75 21 51 C24 29 42 16 64 16 Z" fill="url(#metal)" stroke="${t.metalDark}" stroke-width="2.6"/>`,
    // Inner dark cosmic enamel so motif & prism core pop vibrantly on light AND dark backgrounds
    `<path d="M64 23 C81 23 96 34 99 52 C101 72 90 92 64 106 C38 92 27 72 29 52 C32 34 47 23 64 23 Z" fill="url(#enamel)" stroke="#ffffff" stroke-width="1.8" stroke-opacity="0.88"/>`,
    // Inner rainbow core aura
    `<circle cx="64" cy="63" r="31" fill="url(#aura)" opacity="0.95"/>`,
    // Faceted rainbow crown & bottom jewels
    facetedGem(64, 19, 8.5, 9, t.gemColors, t.metalDark, 1.5),
    facetedGem(64, 111, 7.5, 8.5, t.gemColors, t.metalDark, 1.5),
    // Starlight glints
    sparkle(17, 17, 7.5, '#ffffff', 0.98),
    sparkle(111, 18, 7, '#fef08a', 0.96),
    sparkle(113, 94, 6.5, '#a5f3fc', 0.95),
    sparkle(15, 96, 6, '#fbcfe8', 0.95),
    `<circle cx="29" cy="112" r="2.2" fill="#fef08a"/>`,
    `<circle cx="99" cy="111" r="2.2" fill="#a5f3fc"/>`,
  ].join('');
}

function renderMotif(motif, tier, t) {
  const dark = t.metalDark;
  if (motif === 'shield') {
    return [
      `<path d="M64 36 L86 44 L84 67 C82 80 74 89 64 94 C54 89 46 80 44 67 L42 44 Z" fill="url(#core)" stroke="${dark}" stroke-width="2.4" stroke-linejoin="round"/>`,
      `<path d="M64 36 L86 44 L84 67 C82 80 74 89 64 94 Z" fill="#000000" opacity="0.16"/>`,
      `<path d="M64 41 L81 47 L79 66 C78 76 71 84 64 88 C57 84 50 76 49 66 L47 47 Z" fill="none" stroke="#ffffff" stroke-width="1.5" opacity="0.72"/>`,
      `<polygon points="${starPoints(64, 63, 13, 5.5, 5, 0)}" fill="#ffffff" stroke="${dark}" stroke-width="1.3" stroke-linejoin="round"/>`,
    ].join('');
  }

  if (motif === 'gem') {
    return [
      `<polygon points="48 42 80 42 91 58 64 92 37 58" fill="url(#core)" stroke="${dark}" stroke-width="2.4" stroke-linejoin="round"/>`,
      `<polygon points="48 42 80 42 74 58 54 58" fill="#ffffff" opacity="0.62"/>`,
      `<polygon points="48 42 54 58 37 58" fill="#ffffff" opacity="0.38"/>`,
      `<polygon points="80 42 91 58 74 58" fill="#000000" opacity="0.15"/>`,
      `<polygon points="54 58 74 58 64 92" fill="#ffffff" opacity="0.22"/>`,
      `<polygon points="74 58 91 58 64 92" fill="#000000" opacity="0.22"/>`,
      `<polyline points="37 58 91 58" fill="none" stroke="#ffffff" stroke-width="1.3" opacity="0.75"/>`,
      sparkle(52, 47, 7, '#ffffff', 0.96),
    ].join('');
  }

  if (motif === 'medal') {
    return [
      // Twin top ribbon straps
      `<polygon points="47 36 58 36 62 56 51 56" fill="${t.gemColors[1]}" stroke="${dark}" stroke-width="1.8" stroke-linejoin="round"/>`,
      `<polygon points="81 36 70 36 66 56 77 56" fill="${t.gemColors[2]}" stroke="${dark}" stroke-width="1.8" stroke-linejoin="round"/>`,
      // Medal circular body
      `<circle cx="64" cy="70" r="22" fill="url(#core)" stroke="${dark}" stroke-width="2.4"/>`,
      `<circle cx="64" cy="70" r="17" fill="none" stroke="#ffffff" stroke-width="1.4" stroke-dasharray="3 2.5" opacity="0.8"/>`,
      `<polygon points="${starPoints(64, 70, 12.5, 5.2, 5, 0)}" fill="#ffffff" stroke="${dark}" stroke-width="1.4" stroke-linejoin="round"/>`,
      sparkle(77, 56, 5.5, '#ffffff', 0.95),
    ].join('');
  }

  if (motif === 'crown') {
    return [
      // Crown body
      `<path d="M40 77 L36 49 L52 60 L64 41 L76 60 L92 49 L88 77 Z" fill="url(#core)" stroke="${dark}" stroke-width="2.4" stroke-linejoin="round"/>`,
      // Highlight facets
      `<path d="M40 77 L36 49 L52 60 L64 41 L64 77 Z" fill="#ffffff" opacity="0.22"/>`,
      // Base velvet band
      `<rect x="40" y="75" width="48" height="10" rx="4" fill="url(#metal)" stroke="${dark}" stroke-width="2.2"/>`,
      // Crown tip pearls
      `<circle cx="36" cy="47" r="3.4" fill="#ffffff" stroke="${dark}" stroke-width="1.4"/>`,
      `<circle cx="64" cy="39" r="4.2" fill="#ffffff" stroke="${dark}" stroke-width="1.5"/>`,
      `<circle cx="92" cy="47" r="3.4" fill="#ffffff" stroke="${dark}" stroke-width="1.4"/>`,
      // Center jewel on band
      facetedGem(64, 67, 5.5, 6.5, t.gemColors, dark, 1.3),
      `<circle cx="49" cy="80" r="2.2" fill="#ffffff" opacity="0.9"/>`,
      `<circle cx="64" cy="80" r="2.5" fill="${t.gemColors[0]}"/>`,
      `<circle cx="79" cy="80" r="2.2" fill="#ffffff" opacity="0.9"/>`,
    ].join('');
  }

  if (motif === 'flame') {
    return [
      // Outer flame tongue
      `<path d="M64 33 C76 47 89 55 87 72 C85 85 76 93 64 93 C51 93 41 84 41 71 C41 61 46 53 51 47 C51 54 54 57 57 58 C56 49 58 40 64 33 Z" fill="url(#core)" stroke="${dark}" stroke-width="2.4" stroke-linejoin="round"/>`,
      // Inner radiant core flame
      `<path d="M64 52 C71 60 77 67 75 77 C74 84 69 89 64 89 C58 89 53 84 53 77 C53 71 57 65 60 61 C60 65 61 67 63 68 C62 62 62 56 64 52 Z" fill="#ffffff" opacity="0.72"/>`,
      `<path d="M64 67 C68 72 70 77 69 82 C68 85 66 87 64 87 C61 87 59 84 59 81 C59 77 61 72 64 67 Z" fill="#fffbe6" opacity="0.95"/>`,
      sparkle(79, 44, 5.5, '#ffffff', 0.92),
    ].join('');
  }

  // hand-star: SignVoice iconic stylized expressive open hand holding a radiant guiding star
  return [
    // Soft light rays behind star
    `<circle cx="64" cy="45" r="14" fill="#ffffff" opacity="0.22"/>`,
    // Stylized open palm & 5 fingers in warm radiant fill
    `<path d="M47 73 L44 55 C44 51 49 51 50 55 L52 66 L53 47 C53 43 58 43 59 47 L60 63 L62 45 C62 41 67 41 68 45 L68 63 L71 49 C72 45 77 46 76 50 L74 68 L80 61 C83 58 87 61 84 65 L76 80 C73 87 68 91 61 91 C53 91 48 84 47 73 Z" fill="url(#core)" stroke="${dark}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    // Palm highlight line
    `<path d="M54 74 C57 70 66 70 70 75" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" opacity="0.7"/>`,
    // Guiding star hovering above palm
    `<polygon points="${starPoints(64, 43, 10.5, 4, 4, 0)}" fill="#ffffff" stroke="${dark}" stroke-width="1.4" stroke-linejoin="round"/>`,
    sparkle(82, 42, 4.8, '#ffffff', 0.92),
  ].join('');
}

export function generateBadgeSvg(spec) {
  const t = BADGE_TIERS[spec.tier];
  const defs = [
    radialGrad('aura', t.aura),
    linearGrad('metal', t.metal, '12%', '0%', '88%', '100%'),
    linearGrad('enamel', t.enamel, '50%', '0%', '50%', '100%'),
    linearGrad('core', t.core, '18%', '8%', '82%', '95%'),
    linearGrad('wing', t.wingMetal, '0%', '0%', '100%', '100%'),
  ].join('');

  const body = renderTierFrame(spec.tier, t) + renderMotif(spec.motif, spec.tier, t);
  return wrapSvg('0 0 128 128', `${spec.viName} (${spec.key})`, defs, body);
}
