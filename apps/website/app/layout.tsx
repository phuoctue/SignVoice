import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

// The Express ingress supplies a different script nonce for each HTML response.
export const dynamic = "force-dynamic";

const headingFont = new URL("../public/website-assets/be-vietnam-pro-800.woff2", import.meta.url);

export const metadata: Metadata = {
  title: "SignVoice",
  icons: "/website-assets/signvoice-mark.svg",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="vi">
    <head>
      <meta name="color-scheme" content="light dark" />
      <link rel="preload" href={headingFont.pathname} as="font" type="font/woff2" crossOrigin="anonymous" />
    </head>
    <body>{children}</body>
  </html>;
}
