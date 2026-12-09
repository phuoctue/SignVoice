import type { DictionaryListQuery, PublicDictionaryEntry } from "@signvoice/api-client";
import { normalizePreviewMediaUrl } from "./preview-media-url.ts";

export const boilerplateDefinition = /^Mẫu ký hiệu tham khảo cho\s+[“"].+[”"],\s*theo nhãn trong dataset nguồn\.?$/iu;
const difficultyLabels = { BEGINNER: "Cơ bản", INTERMEDIATE: "Trung cấp", ADVANCED: "Nâng cao" } as const;
const localOriginUrl = /https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(\/[^\s.;)]*)?/gi;
const internalTags = new Set(["mau-tham-khao"]);

function sanitizeLocalUrls(text: string): string {
  return text.replace(localOriginUrl, (match, path?: string) => (path?.startsWith("/sign-media/") ? normalizePreviewMediaUrl(match) : ""));
}

function visibleTags(tags: readonly string[]): string[] {
  return tags.map((tag) => tag.trim()).filter((tag) => tag && !tag.startsWith("svlib:") && !internalTags.has(tag));
}

/**
 * Derive a truthful context line for a dictionary entry from dataset fields,
 * skipping the source-label boilerplate and avoiding repeated generic filler.
 */
export function entryDescription(
  entry: Pick<PublicDictionaryEntry, "definition" | "category"> &
    Partial<Pick<PublicDictionaryEntry, "usageExample" | "notes" | "tags" | "difficulty" | "videoPath" | "imagePaths">>,
): string {
  const definition = entry.definition.trim();
  if (definition && !boilerplateDefinition.test(definition)) return definition;

  const usage = entry.usageExample?.trim();
  if (usage) return usage;

  const sharedSample = entry.notes?.match(/Cụm hiển thị dùng chung mẫu\s+“([^”]+)”/u)?.[1];
  if (sharedSample) return `${entry.category.name} · Dùng chung mẫu “${sharedSample}”`;

  const aliases = entry.tags ? visibleTags(entry.tags) : [];
  if (aliases.length) return `${entry.category.name} · Cách gọi khác: ${aliases.slice(0, 2).join(", ")}`;

  if (entry.difficulty) return `${entry.category.name} · Mức độ ${difficultyLabels[entry.difficulty]}`;

  const imageCount = entry.imagePaths?.length ?? 0;
  if (entry.videoPath && imageCount > 0) return `${entry.category.name} · Video mẫu và ${imageCount} ảnh`;
  if (entry.videoPath) return `${entry.category.name} · Có video ký hiệu`;
  return entry.category.name;
}

const technicalSentence = /^(?:Nguồn:|Archive không kèm|Văn bản giấy phép:|Video bỏ âm thanh|Nhãn theo nguồn|SHA256 gốc:|Giấy phép:)/iu;

export type SplitEntryNotes = {
  guidance?: string;
  technical?: string;
  licensePaths: string[];
};

/**
 * Separate learner-facing movement guidance from dataset/license/SHA256 metadata
 * and strip local/loopback origins so `localhost` is never shown to users.
 */
export function splitEntryNotes(notes?: string): SplitEntryNotes {
  if (!notes?.trim()) return { licensePaths: [] };

  const licensePaths = [...notes.matchAll(/\/sign-media\/license\/[a-z0-9]+(?:[.-][a-z0-9]+)*/gi)]
    .map((match) => match[0].toLowerCase())
    .filter((value, index, list) => list.indexOf(value) === index);

  const sanitized = sanitizeLocalUrls(notes);
  const guidanceLines: string[] = [];
  const technicalLines: string[] = [];

  for (const rawLine of sanitized.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line) continue;
    // Split inline metadata sentences while preserving URLs inside parentheses.
    const parts = line
      .split(/(?<=\.)\s+(?=(?:Nguồn:|Archive không kèm|Văn bản giấy phép:|Video bỏ âm thanh|Nhãn theo nguồn|Cụm hiển thị dùng chung mẫu|SHA256 gốc:|Giấy phép:))/u)
      .map((part) => part.trim())
      .filter(Boolean);

    for (const part of parts) {
      const cleaned = part
        .replace(/Văn bản giấy phép:\s*\/sign-media\/license\/[a-z0-9.-]+\.?/gi, "")
        .replace(/Văn bản giấy phép:\s*\.?/gi, "")
        .trim();
      if (!cleaned) continue;
      if (technicalSentence.test(part)) technicalLines.push(cleaned);
      else guidanceLines.push(cleaned);
    }
  }

  return {
    ...(guidanceLines.length ? { guidance: guidanceLines.join("\n") } : {}),
    ...(technicalLines.length ? { technical: technicalLines.join(" ") } : {}),
    licensePaths,
  };
}

export const pageSize = 20;
export const maxPage = 100_000 / pageSize + 1;
export const dictionaryPath = "/tu-dien";
export type SearchParams = Record<string, string | string[] | undefined>;
export type CatalogQuery = Pick<DictionaryListQuery, "search" | "categoryId" | "sort"> & { page: number };

export function dictionaryId(value: string | string[] | undefined) {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value) ? value.toLowerCase() : undefined;
}

export function readDictionaryQuery(params: SearchParams): CatalogQuery {
  const search = typeof params.search === "string" ? params.search.trim().slice(0, 200).toWellFormed().trimEnd() : "";
  const categoryId = dictionaryId(params.categoryId);
  const sort = params.sort === "word_asc" || params.sort === "word_desc" ? params.sort : undefined;
  const page = typeof params.page === "string" && /^\d+$/.test(params.page)
    ? Math.min(maxPage + 1, Math.max(1, Number(params.page))) : 1;
  return { ...(search && { search }), ...(categoryId && { categoryId }), ...(sort && { sort }), page };
}

export function dictionaryHref(query: CatalogQuery, page = query.page) {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.categoryId) params.set("categoryId", query.categoryId);
  if (query.sort) params.set("sort", query.sort);
  if (page > 1) params.set("page", String(page));
  return params.size ? `${dictionaryPath}?${params}` : dictionaryPath;
}

export function readPageCount({ total, limit }: { total: number; limit: number; skip: number }) {
  return Math.min(maxPage, Math.ceil(total / limit));
}
