import { readSharedCollection, type SharedProblem } from "../app/bo-suu-tap/chia-se/[code]/shared-data.ts";
import { isShareCode } from "../app/(app)/app/tu-dien/bo-suu-tap/collection-data.ts";
import { decodeLibraryPage, isObjectId, libraryPageSize, type LibraryEntry } from "../app/(app)/app/tu-dien/library.ts";
import {sourceCaptionRegion, type CaptionRegion} from './presentation-captions.ts';

export type PresentationSource = { kind: "shared" | "topic" | "owner"; id: string };
export type PresentationWord = Pick<LibraryEntry, "id" | "word" | "definition" | "meaningEn" | "videoPath" | "posterPath" | "imagePaths" | "instructionText" | "contentSource" | "reviewStatus"> & { studentPosition?: number; captionRegion?: CaptionRegion };
export type PresentationData = { title: string; items: PresentationWord[]; total: number; pages: number; page: number; attribution?: string; quizPool?: PresentationWord[] };
export type PresentationResult = { data: PresentationData; problem?: undefined } | { data?: undefined; problem: SharedProblem };

export function presentationCursor(value: string | undefined, size: number, total = 50_000) {
  const number = value && /^\d+$/.test(value) ? Number(value) : 1;
  const position = Math.max(1, Math.min(Number.isFinite(number) ? number : 1, Math.max(1, total)));
  return { page: Math.floor((position - 1) / size) + 1, index: (position - 1) % size };
}

export function presentationStudentHref(href: string, position: number, quiz = false) {
  const url = new URL(href, "https://signvoice.invalid");
  url.searchParams.delete("present");
  url.searchParams.set("follow", "1");
  url.searchParams.set("sign", String(position));
  if (quiz) url.searchParams.set("mode", "quiz");
  else url.searchParams.delete("mode");
  return url.pathname + url.search;
}

export function presentationShareCodeGroups(code: string) {
  const clean = code.trim();
  const groups: Array<{ offset: number; text: string }> = [];
  for (let offset = 0; offset < clean.length; offset += 4) groups.push({ offset, text: clean.slice(offset, offset + 4) });
  return groups;
}

export function needsPresentationReview(status: PresentationWord["reviewStatus"]) {
  return status === "UNREVIEWED" || status === "CHANGES_REQUESTED" || status === "NEEDS_EXPERT_REVIEW";
}

export function presentationWord({ id, word, definition, meaningEn, videoPath, posterPath, imagePaths, instructionText, contentSource, reviewStatus, captionRegion, notes }: LibraryEntry): PresentationWord {
  const meaning = meaningEn ? { text: meaningEn.text, source: meaningEn.source, status: meaningEn.status, updatedAt: meaningEn.updatedAt } : undefined;
  return { id, word, definition, meaningEn: meaning, videoPath, posterPath, imagePaths, instructionText, contentSource, reviewStatus, captionRegion: captionRegion ?? sourceCaptionRegion(notes) };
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

export function presentationRetryDelay(failures: number) {
  return Math.min(60_000 * 2 ** Math.min(failures - 1, 3), 300_000) + Math.floor(Math.random() * 15_000);
}

export function createPresentationCache<R extends { data?: unknown; problem?: SharedProblem } = PresentationResult>(load: (page: number, signal: AbortSignal) => Promise<R>) {
  const pages = new Map<number, R>();
  const pending = new Map<number, { request: Promise<R | { data?: undefined; problem: SharedProblem }>; signal: AbortSignal }>();
  let generation = 0;
  let failures = 0;
  let retryAt = 0;
  let problem: SharedProblem | undefined;
  const peek = (page: number) => pages.get(page);
  const refresh = (page: number, signal: AbortSignal): Promise<R | { data?: undefined; problem: SharedProblem }> => {
    if (problem === "gone" || Date.now() < retryAt) return Promise.resolve({ problem: problem ?? "failed" });
    const active = pending.get(page);
    if (active && !active.signal.aborted) return active.request;
    const started = generation;
    const request = load(page, signal).catch(() => ({ data: undefined, problem: "failed" as const })).then(value => {
      if (signal.aborted || started !== generation) return { problem: problem === "gone" ? "gone" : "failed" } as const;
      problem = value.problem;
      if (problem === "gone") { generation++; pages.clear(); }
      else if (value.data) { pages.set(page, value as R); failures = 0; retryAt = 0; }
      else { retryAt = Date.now() + presentationRetryDelay(++failures); }
      return value;
    }).finally(() => { if (pending.get(page)?.request === request) pending.delete(page); });
    pending.set(page, { request, signal });
    return request;
  };
  return { peek, refresh, loaded: () => [...pages.values()], read: (page: number, signal: AbortSignal) => Promise.resolve(peek(page) ?? refresh(page, signal)) };
}

type PresentationRefreshOptions = { force?: boolean; passive?: boolean };
const presentationWatchers = new Map<string, Set<(options?: PresentationRefreshOptions) => Promise<void>>>();

function presentationKey(source: PresentationSource) {
  return `${source.kind}:${source.id}`;
}

export function refreshPresentation(source: PresentationSource, options?: PresentationRefreshOptions) {
  const watchers = presentationWatchers.get(presentationKey(source));
  if (!watchers) return Promise.resolve();
  return Promise.all([...watchers].map(refresh => refresh(options))).then(() => undefined);
}

export function watchPresentation(source: PresentationSource, page: number, update: (result: PresentationResult, stale: boolean) => void, load?: PresentationLoader, initial?: PresentationResult, follow = false) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let result: PresentationResult | undefined = initial;
  let inFlight: Promise<void> | undefined;
  let pendingForce = false;
  let stopped = false;
  let retryAt = 0;
  let errorRetryAt = 0;
  let failures = 0;
  const schedulePoll = (delay: number) => {
    clearTimeout(timer);
    if (!stopped && source.kind !== "shared" && !follow) timer = setTimeout(() => void refresh({ passive: true }), delay);
  };
  const refresh = (options?: PresentationRefreshOptions): Promise<void> => {
    const force = Boolean(options?.force);
    const passive = Boolean(options?.passive);
    if (stopped) return Promise.resolve();
    if (typeof document !== "undefined" && document.hidden && result?.data) {
      if (force) pendingForce = true;
      if (passive) schedulePoll(60_000);
      return Promise.resolve();
    }
    if (inFlight) {
      if (force) pendingForce = true;
      return inFlight;
    }
    const now = Date.now();
    if (now < errorRetryAt) return Promise.resolve();
    if (!force && !pendingForce && now < retryAt) return Promise.resolve();
    pendingForce = false;
    clearTimeout(timer);
    const run = (async () => {
      const value = await (load ? load(page, controller.signal) : readPresentation(source, page, controller.signal));
      if (stopped) return;
      const transient = value.problem === "busy" || value.problem === "failed";
      result = transient && result?.data ? result : value;
      update(result, transient && Boolean(result.data));
      if (value.problem === "gone") { stopped = true; return; }
      failures = transient ? failures + 1 : 0;
      const delay = transient ? presentationRetryDelay(failures) : 60_000;
      // Focus/visibility events cannot bypass a failed request's backoff or duplicate a recent success.
      errorRetryAt = transient ? Date.now() + delay : 0;
      retryAt = Date.now() + (transient ? delay : 5_000);
      schedulePoll(delay);
    })().finally(() => {
      if (inFlight === run) inFlight = undefined;
      if (pendingForce && !stopped && Date.now() >= errorRetryAt && (typeof document === "undefined" || !document.hidden)) {
        void refresh({ force: true });
      }
    });
    inFlight = run;
    return run;
  };
  const key = presentationKey(source);
  let watchers = presentationWatchers.get(key);
  if (!watchers) {
    watchers = new Set();
    presentationWatchers.set(key, watchers);
  }
  watchers.add(refresh);
  if (initial?.data) {
    update(initial, false);
    schedulePoll(60_000);
  } else void refresh();
  return {
    refresh,
    stop: () => {
      stopped = true;
      pendingForce = false;
      clearTimeout(timer);
      controller.abort();
      watchers.delete(refresh);
      if (!watchers.size) presentationWatchers.delete(key);
    },
  };
}
