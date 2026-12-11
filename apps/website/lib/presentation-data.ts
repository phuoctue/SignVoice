import { readSharedCollection, type SharedProblem } from "../app/bo-suu-tap/chia-se/[code]/shared-data.ts";
import { isShareCode } from "../app/(app)/app/tu-dien/bo-suu-tap/collection-data.ts";
import { decodeLibraryPage, isObjectId, libraryPageSize, type LibraryEntry } from "../app/(app)/app/tu-dien/library.ts";

export type PresentationSource = { kind: "shared" | "topic" | "owner"; id: string };
export type PresentationWord = Pick<LibraryEntry, "id" | "word" | "definition" | "meaningEn" | "videoPath" | "posterPath" | "imagePaths" | "instructionText" | "contentSource" | "reviewStatus">;
export type PresentationData = { title: string; items: PresentationWord[]; total: number; pages: number; page: number };
export type PresentationResult = { data: PresentationData; problem?: undefined } | { data?: undefined; problem: SharedProblem };

export function needsPresentationReview(status: PresentationWord["reviewStatus"]) {
  return status === "UNREVIEWED" || status === "CHANGES_REQUESTED" || status === "NEEDS_EXPERT_REVIEW";
}

export function presentationWord({ id, word, definition, meaningEn, videoPath, posterPath, imagePaths, instructionText, contentSource, reviewStatus }: LibraryEntry): PresentationWord {
  const meaning = meaningEn ? { text: meaningEn.text, source: meaningEn.source, status: meaningEn.status, updatedAt: meaningEn.updatedAt } : undefined;
  return { id, word, definition, meaningEn: meaning, videoPath, posterPath, imagePaths, instructionText, contentSource, reviewStatus };
}

export async function readPresentation(source: PresentationSource, page: number, signal: AbortSignal): Promise<PresentationResult> {
  if (source.kind === "owner") return { problem: "gone" };
  if (!Number.isSafeInteger(page) || page < 1 || page > 5001) return { problem: "gone" };
  if (source.kind === "shared") {
    if (!isShareCode(source.id)) return { problem: "gone" };
    const result = await readSharedCollection(source.id, page, signal);
    if (!result.data) return { problem: result.problem };
    const data = result.data;
    return { data: { title: data.collection.name, items: data.items.map(presentationWord), total: data.total, pages: data.pages, page: data.page } };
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
    return data ? { data: { title: data.items[0]?.categoryName ?? "", items: data.items.map(presentationWord), total: data.total, pages: data.pages, page } } : { problem: "failed" };
  } catch {
    return { problem: "failed" };
  }
}

export function slideTarget(page: number, index: number, count: number, pages: number, direction: number) {
  if (direction > 0) return index + 1 < count ? { page, index: index + 1 } : page < pages ? { page: page + 1, index: 0 } : { page, index };
  return index > 0 ? { page, index: index - 1 } : page > 1 ? { page: page - 1, index: -1 } : { page, index };
}

export type PresentationLoader = (page: number, signal: AbortSignal) => Promise<PresentationResult>;

export function createPresentationCache(load: PresentationLoader) {
  const pages = new Map<number, { value: PresentationResult; time: number }>();
  const pending = new Map<number, { request: Promise<PresentationResult>; signal: AbortSignal }>();
  let generation = 0;
  const peek = (page: number) => {
    const entry = pages.get(page);
    return entry && Date.now() - entry.time < 60_000 ? entry.value : undefined;
  };
  const refresh: PresentationLoader = (page, signal) => {
    const active = pending.get(page);
    if (active && !active.signal.aborted) return active.request;
    const started = generation;
    const request = load(page, signal).then(value => {
      if (signal.aborted || started !== generation) return { problem: "failed" } as PresentationResult;
      if (value.problem === "gone") { generation++; pages.clear(); }
      else if (value.data) pages.set(page, { value, time: Date.now() });
      return value;
    }).finally(() => { if (pending.get(page)?.request === request) pending.delete(page); });
    pending.set(page, { request, signal });
    return request;
  };
  return { peek, refresh, read: (page: number, signal: AbortSignal) => Promise.resolve(peek(page) ?? refresh(page, signal)) };
}

export function watchPresentation(source: PresentationSource, page: number, update: (result: PresentationResult, stale: boolean) => void, load?: PresentationLoader, initial?: PresentationResult) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  let result: PresentationResult | undefined = initial;
  let pending = false;
  let stopped = false;
  let retryAt = 0;
  let failures = 0;
  const refresh = async () => {
    if (stopped || pending || Date.now() < retryAt) return;
    pending = true;
    clearTimeout(timer);
    const value = await (load ? load(page, controller.signal) : readPresentation(source, page, controller.signal));
    pending = false;
    if (stopped) return;
    const transient = value.problem === "busy" || value.problem === "failed";
    result = transient && result?.data ? result : value;
    update(result, transient && Boolean(result.data));
    if (value.problem === "gone") { stopped = true; return; }
    failures = transient ? failures + 1 : 0;
    const delay = transient ? Math.min(60_000 * 2 ** Math.min(failures - 1, 3), 300_000) : 60_000;
    // Focus/visibility events cannot bypass a failed request's backoff or duplicate a recent success.
    retryAt = Date.now() + (transient ? delay : 5_000);
    timer = setTimeout(() => void refresh(), delay);
  };
  void refresh();
  return { refresh, stop: () => { stopped = true; clearTimeout(timer); controller.abort(); } };
}
