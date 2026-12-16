import { decodeCollection } from "../app/(app)/app/tu-dien/bo-suu-tap/collection-data.ts";
import { isObjectId } from "../app/(app)/app/tu-dien/library.ts";
import type { createAppSession } from "./app-session.ts";
import { record } from "./auth-session.ts";
import { presentationWord, type PresentationResult, type PresentationWord } from "./presentation-data.ts";
import { decodeTeachingLesson } from "./collection-teaching.ts";

const MAX_PAGES = 20;
const BATCH_SIZE = 3;

type TeachingLessonPage = NonNullable<ReturnType<typeof decodeTeachingLesson>>;
export type TeachingLessonMeta = Pick<TeachingLessonPage, "collection" | "attribution" | "readOnly" | "shareCode">;
export type OwnerPresentationResult = PresentationResult & { teaching?: TeachingLessonMeta };

function isTeachingPage(value: unknown): value is TeachingLessonPage {
  const row = record(value);
  return typeof row?.readOnly === "boolean" && typeof row?.attribution === "string";
}

export async function readOwnerPresentation(
  id: string,
  request: ReturnType<typeof createAppSession>["request"],
  signal: AbortSignal,
  teaching = false,
): Promise<OwnerPresentationResult> {
  if (!isObjectId(id)) return { problem: "gone" };
  let firstError: unknown;
  let hasError = false;
  const batchAbort = new AbortController();
  const combined = AbortSignal.any([signal, batchAbort.signal]);
  const fail = (error: unknown): never => {
    if (!hasError) {
      hasError = true;
      firstError = error;
    }
    batchAbort.abort();
    throw error;
  };
  const readPage = async (page: number) => {
    signal.throwIfAborted();
    try {
      return teaching
        ? await request(`/api/v1/collection-teaching/${id}/lesson?page=${page}`, decodeTeachingLesson, { signal: combined })
        : await request(`/api/v1/sign-collections/${id}?page=${page}`, decodeCollection, { signal: combined });
    } catch (error) {
      return fail(error);
    }
  };
  try {
    const first = await readPage(1);
    if (first.page !== 1 || first.pages < 1 || first.pages > MAX_PAGES) return { problem: "failed" };

    const totalPages = first.pages;
    const pages = [first];
    // Collections hold at most 200 words (20 pages). Read remaining pages in bounded batches of 3, preserving page order before filtering personal words.
    for (let start = 2; start <= totalPages; start += BATCH_SIZE) {
      signal.throwIfAborted();
      const batch: number[] = [];
      for (let page = start; page < start + BATCH_SIZE && page <= totalPages; page++) batch.push(page);
      const loaded = await Promise.all(batch.map(async (page) => {
        const data = await readPage(page);
        if (data.page !== page || data.pages !== totalPages || data.pages > MAX_PAGES) fail(new Error("invalid page"));
        return data;
      }));
      pages.push(...loaded);
    }

    signal.throwIfAborted();
    const items: PresentationWord[] = [];
    let title = first.collection.name;
    for (const data of pages) {
      title = data.collection.name;
      items.push(...data.items.filter(item => !item.personal).map(presentationWord));
    }
    const teachingMeta: TeachingLessonMeta | undefined = isTeachingPage(first)
      ? { collection: first.collection, attribution: first.attribution, readOnly: first.readOnly, shareCode: first.shareCode }
      : undefined;
    return {
      data: {
        title,
        items,
        total: items.length,
        pages: 1,
        page: 1,
        ...(teachingMeta ? { attribution: teachingMeta.attribution } : {}),
      },
      ...(teachingMeta ? { teaching: teachingMeta } : {}),
    };
  } catch (error) {
    if (signal.aborted) return { problem: "failed" };
    const cause = hasError ? firstError : error;
    const status = record(cause)?.status;
    return { problem: status === 401 || status === 403 || status === 404 ? "gone" : status === 429 ? "busy" : "failed" };
  }
}
