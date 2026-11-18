import type { MetadataRoute } from "next";
import { publicDictionary } from "../lib/public-dictionary";
import { canonicalOrigin } from "../lib/site-metadata";
import { cacheSitemap } from "../lib/sitemap-cache";

export const dynamic = "force-dynamic";

async function generateSitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = canonicalOrigin();
  const urls = new Set(["/", "/tu-dien"]);
  const client = publicDictionary(undefined, undefined, AbortSignal.timeout(5_500));
  const limit = 100;
  const first = await client.list({ limit });
  const addEntries = ({ entries }: typeof first) => {
    for (const { id } of entries) {
      if (urls.size === 50_000) break;
      urls.add(`/tu-dien/${id}`);
    }
  };
  addEntries(first);
  const pageCount = Math.ceil(Math.min(first.pagination.total, 49_998) / limit);
  for (let page = 1; page < pageCount; page += 4) {
    const requests = Array.from({ length: Math.min(4, pageCount - page) }, (_, index) =>
      client.list({ limit, skip: (page + index) * limit }));
    for (const result of await Promise.all(requests)) addEntries(result);
  }
  return Array.from(urls, (path) => ({ url: new URL(path, origin).href }));
}

export default cacheSitemap(generateSitemap);
