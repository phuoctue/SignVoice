import type { MetadataRoute } from "next";
import { publicDictionary } from "../lib/public-dictionary";
import { canonicalOrigin } from "../lib/site-metadata";
import { cacheSitemap } from "../lib/sitemap-cache";

export const dynamic = "force-dynamic";

const basePaths = ["/", "/tu-dien"];

function sitemapLocations(paths: Iterable<string>): MetadataRoute.Sitemap {
  const origin = canonicalOrigin();
  return Array.from(paths, (path) => ({ url: new URL(path, origin).href }));
}

async function generateSitemap(): Promise<MetadataRoute.Sitemap> {
  const urls = new Set(basePaths);
  // Leave time to serialize XML before Express's 6-second header deadline.
  const client = publicDictionary(undefined, undefined, { timeoutMs: 2_000, deadline: AbortSignal.timeout(5_500) });
  const first = await client.list({ limit: 100 });
  const { limit, total } = first.pagination;
  const entryCount = Math.min(total, 50_000 - basePaths.length);
  const addEntries = ({ entries }: typeof first) => {
    for (const { id } of entries) {
      if (urls.size === 50_000) break;
      urls.add(`/tu-dien/${id}`);
    }
  };
  addEntries(first);
  const pageCount = Math.ceil(entryCount / limit);
  for (let page = 1; page < pageCount; page += 4) {
    const requests = Array.from({ length: Math.min(4, pageCount - page) }, (_, index) =>
      client.list({ limit, skip: (page + index) * limit }));
    for (const result of await Promise.all(requests)) addEntries(result);
  }
  if (urls.size !== entryCount + basePaths.length) throw new Error("Incomplete public dictionary sitemap");
  return sitemapLocations(urls);
}

export default cacheSitemap(generateSitemap, () => sitemapLocations(basePaths));
