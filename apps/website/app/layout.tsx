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
  root.dataset.theme = "default";
  const reduceMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.dataset.bgMotion = reduceMotion ? "off" : "on";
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
