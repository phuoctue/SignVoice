import "server-only";
import type { Metadata } from "next";

export function canonicalOrigin() {
  const raw = process.env.WEBSITE_CANONICAL_ORIGIN ?? "https://signvoice.id.vn";
  const url = URL.parse(raw);
  if (!/^https?:\/\/[^/?#\\\s]+\/?$/i.test(raw) || !url || url.username || url.password) {
    throw new Error("WEBSITE_CANONICAL_ORIGIN must be a bare HTTP(S) origin");
  }
  return url.origin;
}

export function siteIsIndexable() {
  return process.env.WEBSITE_INDEXABLE === "true";
}

export function pageMetadata(path: string, title: string, description: string, filtered = false): Metadata {
  const origin = canonicalOrigin();
  const url = new URL(path, origin);
  return {
    title,
    description,
    ...(filtered ? {} : { alternates: { canonical: url } }),
    robots: { index: !filtered && siteIsIndexable(), follow: true },
    openGraph: {
      type: "website",
      siteName: "SignVoice",
      locale: "vi_VN",
      url,
      title,
      description,
      images: [{
        url: new URL("/website-assets/share.png", origin),
        width: 1200,
        height: 630,
        alt: "Biểu tượng bàn tay và tên SignVoice",
      }],
    },
  };
}
