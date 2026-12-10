import "server-only";
import type { Metadata, MetadataRoute } from "next";
import type { Locale } from "./i18n/types.ts";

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

export function robotsConfig(): MetadataRoute.Robots {
  if (!siteIsIndexable()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: ["/$", "/tu-dien", "/privacy", "/data-deletion", "/website-assets/", "/_next/static/"],
      disallow: "/",
    },
    sitemap: new URL("/sitemap.xml", canonicalOrigin()).href,
  };
}

export function pageMetadata(path: string, title: string, description: string, filtered = false, locale: Locale = "vi"): Metadata {
  const origin = canonicalOrigin();
  const url = new URL(path, origin);
  const shareImage = new URL("/website-assets/share.png", origin);
  return {
    title,
    description,
    ...(filtered ? {} : { alternates: { canonical: url } }),
    robots: { index: !filtered && siteIsIndexable(), follow: true },
    openGraph: {
      type: "website",
      siteName: "SignVoice",
      locale: locale === "en" ? "en_US" : "vi_VN",
      url,
      title,
      description,
      images: [{
        url: shareImage,
        width: 1200,
        height: 630,
        alt: locale === "en" ? "SignVoice hand mark and wordmark" : "Biểu tượng bàn tay và tên SignVoice",
      }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [shareImage],
    },
  };
}

/** Escapes characters that could close a <script> tag inside embedded JSON-LD. */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function websiteJsonLd(locale: Locale = "vi"): Record<string, unknown> {
  const origin = canonicalOrigin();
  const isEn = locale === "en";
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "SignVoice",
    url: isEn ? `${origin}/en` : origin,
    inLanguage: locale,
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${origin}${isEn ? "/en" : ""}/tu-dien?search={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function definedTermJsonLd(entry: {
  id: string;
  word: string;
  description: string;
  categoryName?: string;
  imagePath?: string;
}): Record<string, unknown> {
  const origin = canonicalOrigin();
  const url = new URL(`/tu-dien/${entry.id}`, origin).href;
  return {
    "@context": "https://schema.org",
    "@type": "DefinedTerm",
    name: entry.word,
    description: entry.description,
    url,
    termCode: entry.id,
    inLanguage: "vi",
    ...(entry.imagePath ? { image: new URL(entry.imagePath, origin).href } : {}),
    inDefinedTermSet: {
      "@type": "DefinedTermSet",
      name: entry.categoryName
        ? `Từ điển ký hiệu SignVoice – ${entry.categoryName}`
        : "Từ điển ngôn ngữ ký hiệu Việt Nam – SignVoice",
      url: new URL("/tu-dien", origin).href,
    },
  };
}
