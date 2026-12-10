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

test("landing copy reflects 2026-12-09 live features without misleading claims", () => {
  const landingSrc = fs.readFileSync(path.join(websiteDir, "app/landing.tsx"), "utf8");
  // No false claim about live server AI recognition or misleading 96% score
  assert.equal(landingSrc.includes("đọc khung hình qua máy chủ AI"), false);
  assert.equal(landingSrc.includes("96%"), false);
  // Accurately notes on-device camera practice and disabled server AI
  assert.match(landingSrc, /21 khớp (?:bàn )?tay/);
  assert.match(landingSrc, /AI[^.\n]*đang tắt/i);
  // Reflects live features: ~3.8k VSL400 dictionary, Ôn hôm nay, Sổ lỗi, Phần thưởng, cross-device resume
  assert.match(landingSrc, /3\.800/);
  assert.match(landingSrc, /VSL400/);
  assert.match(landingSrc, /Ôn hôm nay/);
  assert.match(landingSrc, /Sổ lỗi/);
  assert.match(landingSrc, /Phần thưởng/);
  assert.match(landingSrc, /xuyên thiết bị|giữa web và ứng dụng Android/);
  // Reflects auth & privacy truths: no guest trial, no Facebook login, 7-day permanent deletion
  assert.match(landingSrc, /không còn chế độ dùng thử cho khách/i);
  assert.match(landingSrc, /không hỗ trợ đăng nhập Facebook/i);
  assert.match(landingSrc, /7 ngày chờ/);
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
