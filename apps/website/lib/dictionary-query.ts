import type { DictionaryListQuery, PublicDictionaryEntry } from "@signvoice/api-client";

const boilerplateDefinition = /^Mẫu ký hiệu tham khảo cho\s+[“"].+[”"],\s*theo nhãn trong dataset nguồn\.?$/iu;

export function entryDescription(entry: Pick<PublicDictionaryEntry, "definition" | "category" | "videoPath">): string {
  const definition = entry.definition.trim();
  if (definition && !boilerplateDefinition.test(definition)) return definition;
  return entry.videoPath ? "Xem video ký hiệu" : entry.category.name;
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
