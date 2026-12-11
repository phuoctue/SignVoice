import { readSharedCollection, type SharedProblem } from "../app/bo-suu-tap/chia-se/[code]/shared-data.ts";
import { isShareCode } from "../app/(app)/app/tu-dien/bo-suu-tap/collection-data.ts";
import { decodeLibraryPage, isObjectId, libraryPageSize, type LibraryEntry } from "../app/(app)/app/tu-dien/library.ts";

export type PresentationSource = { kind: "shared" | "topic"; id: string };
export type PresentationWord = Pick<LibraryEntry, "id" | "word" | "definition" | "meaningEn" | "videoPath" | "posterPath" | "imagePaths" | "instructionText">;
export type PresentationData = { title: string; items: PresentationWord[]; total: number; pages: number; page: number };
export type PresentationResult = { data: PresentationData; problem?: undefined } | { data?: undefined; problem: SharedProblem };

function word({ id, word, definition, meaningEn, videoPath, posterPath, imagePaths, instructionText }: LibraryEntry): PresentationWord {
  const meaning = meaningEn ? { text: meaningEn.text, source: meaningEn.source, status: meaningEn.status, updatedAt: meaningEn.updatedAt } : undefined;
  return { id, word, definition, meaningEn: meaning, videoPath, posterPath, imagePaths, instructionText };
}

export async function readPresentation(source: PresentationSource, page: number, signal: AbortSignal): Promise<PresentationResult> {
  if (!Number.isSafeInteger(page) || page < 1 || page > 5001) return { problem: "gone" };
  if (source.kind === "shared") {
    if (!isShareCode(source.id)) return { problem: "gone" };
    const result = await readSharedCollection(source.id, page, signal);
    if (!result.data) return { problem: result.problem };
    const data = result.data;
    return { data: { title: data.collection.name, items: data.items.map(word), total: data.total, pages: data.pages, page: data.page } };
  }
  if (!isObjectId(source.id)) return { problem: "gone" };
  try {
    const query = new URLSearchParams({ categoryId: source.id, limit: String(libraryPageSize), skip: String((page - 1) * libraryPageSize), sort: "word_asc" });
    const response = await fetch(`/api/v1/dictionary?${query}`, {
      credentials: "omit", cache: "no-store", redirect: "error", headers: { Accept: "application/json" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    if (response.status === 404) return { problem: "gone" };
    if (response.status === 429) return { problem: "busy" };
    if (!response.ok) return { problem: "failed" };
    const data = decodeLibraryPage(await response.json(), "");
    return data ? { data: { title: data.items[0]?.categoryName ?? "", items: data.items.map(word), total: data.total, pages: data.pages, page } } : { problem: "failed" };
  } catch {
    return { problem: "failed" };
  }
}

export function slideTarget(page: number, index: number, count: number, pages: number, direction: number) {
  if (direction > 0) return index + 1 < count ? { page, index: index + 1 } : page < pages ? { page: page + 1, index: 0 } : { page, index };
  return index > 0 ? { page, index: index - 1 } : page > 1 ? { page: page - 1, index: -1 } : { page, index };
}
