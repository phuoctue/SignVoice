import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";
import { SessionLearningReconciler } from "../components/session-learning-reconciler";

// The Express ingress supplies a different script nonce for each HTML response.
export const dynamic = "force-dynamic";

const bodyFont = new URL("../public/website-assets/be-vietnam-pro-400.woff2", import.meta.url);
const headingFont = new URL("../public/website-assets/be-vietnam-pro-600.woff2", import.meta.url);

export const metadata: Metadata = {
  title: "SignVoice",
  description: "Tra cứu từ điển, xem video mẫu và luyện giao tiếp ngôn ngữ ký hiệu Việt Nam cùng SignVoice.",
  icons: "/website-assets/signvoice-mark.svg",
};

const themeScript = `try {
  const root = document.documentElement;
  const theme = localStorage.getItem("signvoice-theme");
  if (theme === "light" || theme === "dark") root.dataset.theme = theme;
  const rawSize = localStorage.getItem("signvoice-font-size");
  if (rawSize && /^\\d+(?:\\.\\d+)?$/.test(rawSize.trim())) {
    const size = Number(rawSize);
    if (Number.isFinite(size) && size >= 12 && size <= 24) root.style.setProperty("--app-font-scale", String(size / 16));
  }
  if (localStorage.getItem("signvoice-contrast") === "high") root.dataset.contrast = "high";
} catch {}`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <html lang="vi" suppressHydrationWarning>
    <head>
      <meta name="color-scheme" content="light dark" />
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Fixed, nonce-bearing script applies the stored scheme before first paint. */}
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
      <link rel="preload" href={bodyFont.pathname} as="font" type="font/woff2" crossOrigin="anonymous" />
      <link rel="preload" href={headingFont.pathname} as="font" type="font/woff2" crossOrigin="anonymous" />
    </head>
    <body><SessionLearningReconciler />{children}</body>
  </html>;
}
