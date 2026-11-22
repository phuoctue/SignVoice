export const picture = /^\/sign-media\/[a-f\d]{64}(?:-[1-5])?\.jpg$/;

export function managedMedia(value: unknown, pattern: RegExp): string | undefined {
  if (typeof value !== "string") return;
  if (pattern.test(value)) return value;
  // Validate the stored path as written, before URL parsing can normalize it.
  const path = /^https?:\/\/[^/?#@\\\s]+(\/.*)$/i.exec(value)?.[1];
  if (path && pattern.test(path) && URL.canParse(value)) return path;
}

export type FeaturedEntry = { id: string; word: string; posterPath?: string };

export function featuredEntries(value: unknown): FeaturedEntry[] | undefined {
  if (!Array.isArray(value)) return;
  const entries: FeaturedEntry[] = [];
  for (const entry of value.slice(0, 6)) {
    if (typeof entry?._id !== "string" || !/^[a-f\d]{24}$/i.test(entry._id) || typeof entry.word !== "string") return;
    entries.push({ id: entry._id.toLowerCase(), word: entry.word, posterPath: managedMedia(entry.thumbnailUrl, picture) });
  }
  return entries;
}
