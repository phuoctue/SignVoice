import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { themeBootScript } from "../lib/theme-preference";
import "./globals.css";

const headingFont = new URL("../public/website-assets/be-vietnam-pro-800.woff2", import.meta.url);

export const metadata: Metadata = {
  title: "SignVoice",
  icons: "/website-assets/signvoice-mark.svg",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <html lang="vi" suppressHydrationWarning>
    <head>
      <link rel="preload" href={headingFont.pathname} as="font" type="font/woff2" crossOrigin="anonymous" />
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Fixed pre-paint theme script with the ingress nonce. */}
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeBootScript }} />
    </head>
    <body>{children}</body>
  </html>;
}
