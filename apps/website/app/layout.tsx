import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

// The Express ingress supplies a different script nonce for each HTML response.
export const dynamic = "force-dynamic";

const fonts = [
  new URL("../public/website-assets/be-vietnam-pro-800.woff2", import.meta.url),
  new URL("../public/website-assets/be-vietnam-pro-400.woff2", import.meta.url),
  new URL("../public/website-assets/be-vietnam-pro-600.woff2", import.meta.url),
];

export const metadata: Metadata = {
  title: "SignVoice",
  icons: "/website-assets/signvoice-mark.svg",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="vi">
    <head>
      <meta name="color-scheme" content="light dark" />
      {fonts.map(font => <link key={font.pathname} rel="preload" href={font.pathname} as="font" type="font/woff2" crossOrigin="anonymous" />)}
    </head>
    <body>{children}</body>
  </html>;
}
