import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";
import { SessionLearningReconciler } from "../components/session-learning-reconciler";
import { ThemeProvider } from "../components/theme-provider";
import { LocaleProvider } from "../lib/i18n/client";
import { getLocale, getMessages, getT } from "../lib/i18n/server";

// The Express ingress supplies a different script nonce for each HTML response.
export const dynamic = "force-dynamic";

const bodyFont = new URL("../public/website-assets/be-vietnam-pro-400.woff2", import.meta.url);
const headingFont = new URL("../public/website-assets/be-vietnam-pro-600.woff2", import.meta.url);

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("shell");
  return {
    title: "SignVoice",
    description: t("siteDescription"),
    icons: "/website-assets/signvoice-mark.svg",
  };
}

const themeScript = `try {
  const root = document.documentElement;
  delete root.dataset.motion;
  delete root.dataset.contrast;
  try { localStorage.removeItem("signvoice-motion"); } catch {}
  try { localStorage.removeItem("signvoice-contrast"); } catch {}
  const theme = localStorage.getItem("signvoice-theme");
  if (theme === "light" || theme === "dark") root.dataset.mode = theme;
  const reduceMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const rawBgMotion = localStorage.getItem("signvoice-bg-motion");
  const bgMotionOn = !reduceMotion && rawBgMotion !== "0" && rawBgMotion !== "false";
  root.dataset.bgMotion = bgMotionOn ? "on" : "off";
  const hex = /^#[0-9a-fA-F]{6}$/;
  const slug = /^[a-z0-9-]+$/;
  let appliedKey = "default";
  try {
    const rawStoredPref = localStorage.getItem("signvoice-appearance-theme");
    const storedPref = rawStoredPref ? rawStoredPref.trim() : "";
    const rawCache = localStorage.getItem("signvoice-theme-resolved");
    if (rawCache) {
      const c = JSON.parse(rawCache);
      const cacheSelected = c && typeof c.selectedKey === "string" && slug.test(c.selectedKey) ? c.selectedKey : "";
      const cacheMatches = !storedPref || !cacheSelected || cacheSelected === storedPref || c.key === storedPref;
      if (c && typeof c.key === "string" && slug.test(c.key) && cacheMatches) {
        appliedKey = c.key;
        if (typeof c.motif === "string" && slug.test(c.motif)) root.dataset.motif = c.motif;
        const p = c.palette;
        const useCustom = c.custom === true || (c.custom === undefined && c.key !== "default");
        if (useCustom && p && p.light && p.dark) {
          const l = p.light, d = p.dark;
          const ok = ["primary","primaryContrast","accent","surface","surfaceAlt","background","text","mutedText","border"].every(k => hex.test(l[k]) && hex.test(d[k]));
          if (ok) {
            const canLD = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("color", "light-dark(#000,#fff)");
            const isDark = theme === "dark" || (!theme && typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
            const pick = (a, b) => canLD ? "light-dark(" + a + "," + b + ")" : (isDark ? b : a);
            const s = root.style;
            s.setProperty("--sv-t-page", pick(l.background, d.background));
            s.setProperty("--sv-t-canvas", pick(l.surfaceAlt, d.surfaceAlt));
            s.setProperty("--sv-t-surface", pick(l.surface, d.surface));
            s.setProperty("--sv-t-surface-elevated", pick(l.surface, "color-mix(in srgb," + d.surface + " 90%,#ffffff)"));
            s.setProperty("--sv-t-surface-chip", pick(l.surfaceAlt, "color-mix(in srgb," + d.surfaceAlt + " 88%,#ffffff)"));
            s.setProperty("--sv-t-ink", pick(l.text, d.text));
            s.setProperty("--sv-t-muted", pick(l.mutedText, d.mutedText));
            s.setProperty("--sv-t-border", pick("color-mix(in srgb," + l.border + " 34%," + l.surface + ")", "color-mix(in srgb," + d.border + " 30%," + d.surface + ")"));
            s.setProperty("--sv-t-control-border", pick(l.border, d.border));
            s.setProperty("--sv-t-primary", pick(l.primary, d.primary));
            s.setProperty("--sv-t-primary-fg", pick(l.primaryContrast, d.primaryContrast));
            s.setProperty("--sv-t-primary-soft", pick("color-mix(in srgb," + l.primary + " 8%," + l.surface + ")", "color-mix(in srgb," + d.primary + " 14%," + d.surface + ")"));
            s.setProperty("--sv-t-primary-soft-fg", pick("color-mix(in srgb," + l.primary + " 76%," + l.text + ")", d.text));
            s.setProperty("--sv-t-accent", pick(l.accent, d.accent));
            s.setProperty("--sv-t-accent-soft", pick("color-mix(in srgb," + l.accent + " 10%," + l.surface + ")", "color-mix(in srgb," + d.accent + " 15%," + d.surface + ")"));
            s.setProperty("--sv-t-accent-soft-fg", pick("color-mix(in srgb," + l.accent + " 76%," + l.text + ")", d.text));
            s.setProperty("--sv-t-blue", pick(l.primary, d.accent));
            s.setProperty("--sv-t-button-hover", pick("color-mix(in srgb," + l.primary + " 86%,#000000)", "color-mix(in srgb," + d.accent + " 86%,#000000)"));
            s.setProperty("--sv-t-on-primary", pick(l.primaryContrast, d.primaryContrast));
            s.setProperty("--sv-t-hover-border", pick("color-mix(in srgb," + l.primary + " 45%," + l.border + ")", "color-mix(in srgb," + d.primary + " 48%," + d.border + ")"));
            s.setProperty("--sv-t-hero-glow", pick("color-mix(in srgb," + l.accent + " 13%,transparent)", "color-mix(in srgb," + d.accent + " 22%,transparent)"));
            s.setProperty("--sv-t-track-bg", pick("color-mix(in srgb," + l.primary + " 18%," + l.surfaceAlt + ")", "color-mix(in srgb," + d.primary + " 22%," + d.surfaceAlt + ")"));
            s.setProperty("--sv-t-tag-bg", pick("color-mix(in srgb," + l.primary + " 11%," + l.surface + ")", "color-mix(in srgb," + d.primary + " 18%," + d.surface + ")"));
            s.setProperty("--sv-t-tag-border", pick("color-mix(in srgb," + l.primary + " 24%," + l.border + ")", "color-mix(in srgb," + d.primary + " 30%," + d.border + ")"));
            const rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
            const lum = (c) => {
              const ch = c.map(v => {
                const n = Math.max(0, Math.min(255, Math.round(v))) / 255;
                return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
              });
              return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
            };
            const cr = (a, b) => {
              const la = lum(rgb(a)), lb = lum(rgb(b));
              return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
            };
            const onBg = (bg, pref) => cr("#ffffff", bg) >= 4.5 ? "#ffffff" : (pref && cr(pref, bg) >= 4.5 ? pref : (cr("#0f172a", bg) >= 4.5 ? "#0f172a" : (cr("#ffffff", bg) >= cr("#000000", bg) ? "#ffffff" : "#000000")));
            const accentTxt = (m) => cr(m.accent, m.surface) >= 4.5 && cr(m.accent, m.surfaceAlt) >= 4.5 ? m.accent : m.text;
            s.setProperty("--sv-t-accent-fg", pick(onBg(l.accent, l.primaryContrast), onBg(d.accent, d.primaryContrast)));
            s.setProperty("--sv-t-accent-text", pick(accentTxt(l), accentTxt(d)));
            const safeGrad = (m) => {
              const a = rgb(m.primary), b = rgb(m.accent), lf = lum(rgb(m.primaryContrast));
              for (let i = 0; i <= 64; i++) {
                const t = i / 64;
                const lb = lum([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
                if ((Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05) < 4.7) return false;
              }
              return true;
            };
            const lSafe = safeGrad(l), dSafe = safeGrad(d);
            const grad = !lSafe && !dSafe
              ? "none"
              : canLD
                ? "linear-gradient(135deg," + pick(l.primary, d.primary) + " 0%," + pick(lSafe ? l.accent : l.primary, dSafe ? d.accent : d.primary) + " 100%)"
                : (isDark
                    ? (dSafe ? "linear-gradient(135deg," + d.primary + " 0%," + d.accent + " 100%)" : "none")
                    : (lSafe ? "linear-gradient(135deg," + l.primary + " 0%," + l.accent + " 100%)" : "none"));
            s.setProperty("--sv-t-gradient", grad);
            root.dataset.themeCustom = "1";
          }
        }
      }
    }
  } catch {}
  root.dataset.theme = appliedKey;
  const rawSize = localStorage.getItem("signvoice-font-size");
  if (rawSize && /^\\d+(?:\\.\\d+)?$/.test(rawSize.trim())) {
    const size = Number(rawSize);
    if (Number.isFinite(size) && size >= 12 && size <= 24) root.style.setProperty("--app-font-scale", String(size / 16));
  }
  const path = (location.pathname.replace(/^\\/en(?=\\/|$)/, "").replace(/\\/+$/, "")) || "/";
  const scope = path === "/" ? "home" : path === "/dang-nhap" ? "login" : "";
  if (scope) {
    const isHandoff = scope === "login" && localStorage.getItem("flutter.user_role") !== null && !/[?&]oauth=/.test(location.search || "");
    if (isHandoff) {
      root.dataset.intro = "handoff";
      root.dataset.introStart = String(Date.now());
    } else if (!reduceMotion) {
      const key = scope === "home" ? "signvoice:intro:home" : "signvoice:intro:login";
      let seen = false;
      try { seen = sessionStorage.getItem(key) === "1"; } catch { seen = true; }
      if (!seen) {
        root.dataset.intro = scope;
        root.dataset.introStart = String(Date.now());
        try { sessionStorage.setItem(key, "1"); } catch {}
      }
    }
  }
} catch {}`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const locale = await getLocale();
  const messages = await getMessages();
  return <html lang={locale} suppressHydrationWarning>
    <head>
      <meta name="color-scheme" content="light dark" />
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Fixed, nonce-bearing script applies the stored scheme before first paint. */}
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
      <link rel="preload" href={bodyFont.pathname} as="font" type="font/woff2" crossOrigin="anonymous" />
      <link rel="preload" href={headingFont.pathname} as="font" type="font/woff2" crossOrigin="anonymous" />
    </head>
    <body><LocaleProvider locale={locale} messages={{ shell: messages.shell }}><ThemeProvider><SessionLearningReconciler />{children}</ThemeProvider></LocaleProvider></body>
  </html>;
}
