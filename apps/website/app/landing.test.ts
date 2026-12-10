import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const websiteDir = path.resolve(import.meta.dirname, "..");

test("landing header CSS avoids fixed nav width wrap cap and collapses below 1024px", () => {
  const globalsCss = fs.readFileSync(path.join(websiteDir, "app/globals.css"), "utf8");
  assert.equal(globalsCss.includes("--mast-nav-w"), false, "fixed --mast-nav-w cap caused multi-row nav wrapping");
  assert.match(globalsCss, /@media \(max-width:\s*1023px\)/, "header should collapse to mobile menu below 1024px");
  assert.match(globalsCss, /\.desktop-navigation\s*\{[^}]*width:\s*100%/s, "desktop nav should fill center grid track");
  assert.match(globalsCss, /scroll-padding-top:\s*calc\(var\(--mast-size\)\s*\+\s*16px\)/, "sticky header anchor offset must remain");
  assert.match(globalsCss, /container-name:\s*site-header/, "public header should query its own inline size in em for 200% text reflow");
  assert.match(globalsCss, /@container site-header \(max-width:\s*[\d.]+em\)/, "compact brand rule should respond to both narrow width and 200% text");
  assert.match(globalsCss, /\.site-header:not\(\.auth-header\) \.brand span\s*\{[^}]*clip-path:\s*inset\(50%\)/s, "visually hidden wordmark must remain accessible to screen readers");
});

test("landing copy reflects 2026-12-09 live features without misleading claims in both VI and EN", () => {
  const landingSrc = fs.readFileSync(path.join(websiteDir, "app/landing.tsx"), "utf8");
  const viLandingSrc = fs.readFileSync(path.join(websiteDir, "messages/vi/landing.ts"), "utf8");
  const enLandingSrc = fs.readFileSync(path.join(websiteDir, "messages/en/landing.ts"), "utf8");
  // No false claim about live server AI recognition or misleading 96% score
  for (const src of [landingSrc, viLandingSrc, enLandingSrc]) {
    assert.equal(src.includes("đọc khung hình qua máy chủ AI"), false);
    assert.equal(src.includes("96%"), false);
  }
  // VI copy accurately notes on-device camera practice, disabled server AI, and live features
  assert.match(viLandingSrc, /21 khớp (?:bàn )?tay/);
  assert.match(viLandingSrc, /AI[^.\n]*đang tắt/i);
  assert.match(viLandingSrc, /3\.800/);
  assert.match(viLandingSrc, /VSL400/);
  assert.match(viLandingSrc, /Ôn hôm nay/);
  assert.match(viLandingSrc, /Sổ lỗi/);
  assert.match(viLandingSrc, /Phần thưởng/);
  assert.match(viLandingSrc, /xuyên thiết bị|giữa web và ứng dụng Android/);
  assert.match(viLandingSrc, /không còn chế độ dùng thử cho khách/i);
  assert.match(viLandingSrc, /không hỗ trợ đăng nhập Facebook/i);
  assert.match(viLandingSrc, /7 ngày chờ/);
  // EN copy reflects the same factual truths concisely
  assert.match(enLandingSrc, /21[- ]landmark|21 hand landmarks/i);
  assert.match(enLandingSrc, /AI[^.\n]*disabled/i);
  assert.match(enLandingSrc, /3,800/);
  assert.match(enLandingSrc, /VSL400/);
  assert.match(enLandingSrc, /Today's Review/);
  assert.match(enLandingSrc, /Mistake Notebook/);
  assert.match(enLandingSrc, /Rewards/);
  assert.match(enLandingSrc, /between web and Android|across devices/);
  assert.match(enLandingSrc, /no longer offers a guest trial/i);
  assert.match(enLandingSrc, /Facebook sign-in is not supported/i);
  assert.match(enLandingSrc, /7-day grace period/i);
  // Legal links remain wired on the landing page
  assert.match(landingSrc, /href="\/data-deletion"/);
  assert.match(landingSrc, /href="\/privacy"/);
});

test("hand demo defers animation startup, throttles frames, and respects reduced motion & visibility", () => {
  const handDemoSrc = fs.readFileSync(path.join(websiteDir, "app/hand-demo.tsx"), "utf8");
  assert.match(handDemoSrc, /visible:\s*false/, "subscribers should not animate before IntersectionObserver reports visibility");
  assert.match(handDemoSrc, /requestIdleCallback/, "animation startup should defer past initial paint/hydration");
  assert.match(handDemoSrc, /FRAME_INTERVAL_MS/, "SVG path mutations should be frame-throttled");
  assert.match(handDemoSrc, /visibilitychange/, "animation should pause in hidden tabs");
  assert.match(handDemoSrc, /prefers-reduced-motion:\s*reduce/);
});

test("landing CSS removes decorative animations under prefers-reduced-motion: reduce", () => {
  const landingCss = fs.readFileSync(path.join(websiteDir, "app/landing.css"), "utf8");
  assert.match(landingCss, /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*animation:\s*none/s);
});
