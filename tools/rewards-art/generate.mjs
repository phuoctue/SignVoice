#!/usr/bin/env node
// Deterministic generator for SignVoice Rewards v2 SVG artwork (Task A1).
// Generates:
//   - apps/website/public/rewards/badges/badge-01.svg .. badge-24.svg
//   - apps/website/public/rewards/frames/<frameStyle>.svg (16 styles)
//   - apps/website/public/avatars/avatar-01.svg .. avatar-24.svg
//   - apps/website/public/rewards/manifest.json
//   - tools/rewards-art/preview.html
// And mirrors the 3 SVG folders into Flutter bundle assets/:
//   - assets/rewards/badges/
//   - assets/rewards/frames/
//   - assets/avatars/

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BADGE_SPECS, generateBadgeSvg } from './lib/badges.mjs';
import { FRAME_SPECS, generateFrameSvg } from './lib/frames.mjs';
import { AVATAR_SPECS, generateAvatarSvg } from './lib/avatars.mjs';
import { generatePreviewHtml } from './lib/preview.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

const webBadgesDir = path.join(repoRoot, 'apps', 'website', 'public', 'rewards', 'badges');
const webFramesDir = path.join(repoRoot, 'apps', 'website', 'public', 'rewards', 'frames');
const webAvatarsDir = path.join(repoRoot, 'apps', 'website', 'public', 'avatars');
const manifestPath = path.join(repoRoot, 'apps', 'website', 'public', 'rewards', 'manifest.json');
const previewPath = path.join(__dirname, 'preview.html');

const flutterBadgesDir = path.join(repoRoot, 'assets', 'rewards', 'badges');
const flutterFramesDir = path.join(repoRoot, 'assets', 'rewards', 'frames');
const flutterAvatarsDir = path.join(repoRoot, 'assets', 'avatars');

for (const dir of [
  webBadgesDir,
  webFramesDir,
  webAvatarsDir,
  flutterBadgesDir,
  flutterFramesDir,
  flutterAvatarsDir,
]) {
  fs.mkdirSync(dir, { recursive: true });
}

let totalPrimaryBytes = 0;
let maxFileBytes = 0;
let maxFileName = '';

function writeDual(webDir, flutterDir, fileName, svgText) {
  const bytes = Buffer.byteLength(svgText, 'utf8');
  totalPrimaryBytes += bytes;
  if (bytes > maxFileBytes) {
    maxFileBytes = bytes;
    maxFileName = fileName;
  }
  fs.writeFileSync(path.join(webDir, fileName), svgText, 'utf8');
  fs.writeFileSync(path.join(flutterDir, fileName), svgText, 'utf8');
}

for (const spec of BADGE_SPECS) {
  writeDual(webBadgesDir, flutterBadgesDir, `${spec.key}.svg`, generateBadgeSvg(spec));
}

for (const spec of FRAME_SPECS) {
  writeDual(webFramesDir, flutterFramesDir, `${spec.key}.svg`, generateFrameSvg(spec));
}

for (const spec of AVATAR_SPECS) {
  writeDual(webAvatarsDir, flutterAvatarsDir, `${spec.key}.svg`, generateAvatarSvg(spec));
}

const manifest = {
  badges: BADGE_SPECS.map(({ key, tier, motif }) => ({ key, tier, motif })),
  frames: FRAME_SPECS.map(({ key, tier, name }) => ({ key, tier, name })),
  avatars: AVATAR_SPECS.map(({ key, theme }) => ({ key, theme })),
};

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
fs.writeFileSync(previewPath, generatePreviewHtml(manifest), 'utf8');

console.log(
  `Generated ${BADGE_SPECS.length} badges, ${FRAME_SPECS.length} frames, ${AVATAR_SPECS.length} avatars.`,
);
console.log(
  `Primary SVG total: ${(totalPrimaryBytes / 1024).toFixed(1)} KB | Dual (web+Flutter) SVG total: ${((totalPrimaryBytes * 2) / 1024).toFixed(1)} KB | Max single SVG: ${maxFileName} (${(maxFileBytes / 1024).toFixed(2)} KB)`,
);
