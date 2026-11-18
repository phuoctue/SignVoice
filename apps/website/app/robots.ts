import type { MetadataRoute } from "next";
import { canonicalOrigin, siteIsIndexable } from "../lib/site-metadata";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/$", "/tu-dien", "/website-assets/", "/_next/static/"], disallow: "/" },
    ...(siteIsIndexable() && { sitemap: new URL("/sitemap.xml", canonicalOrigin()).href }),
  };
}
