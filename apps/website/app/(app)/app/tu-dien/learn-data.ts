import { record } from "../../../../lib/auth-session.ts";
import { decodeLibraryEntry, isObjectId } from "./library.ts";

export function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

export function pagination(value: unknown) {
  const page = record(value);
  return { page: count(page?.page) || 1, pages: count(page?.pages) || 1, total: count(page?.total) };
}

export function summary(value: unknown) {
  const data = record(value);
  return { learning: count(data?.learning), remembered: count(data?.remembered), review: count(data?.review), total: count(data?.total) };
}

export function decodeStudying(value: unknown) {
  const data = record(value);
  if (!Array.isArray(data?.items)) return;
  const items = data.items.flatMap((item: unknown) => {
    const row = record(item);
    const topic = record(row?.topic);
    if (!isObjectId(topic?._id) || typeof topic.name !== "string") return [];
    return [{ id: topic._id, name: topic.name, summary: summary(row?.summary) }];
  });
  if (data.items.length && !items.length) return;
  return { items, summary: summary(data.summary), ...pagination(data.pagination) };
}

export const stageLabels = { ALL: "Tất cả", LEARNING: "Đang học", REMEMBERED: "Đã nhớ", REVIEW: "Ôn tập" } as const;
export type Stage = keyof typeof stageLabels;

export function decodeTopic(value: unknown) {
  const data = record(value);
  const topic = record(data?.topic);
  if (!isObjectId(topic?._id) || typeof topic.name !== "string" || !Array.isArray(data?.items)) return;
  const items = data.items.flatMap((item: unknown) => {
    const entry = decodeLibraryEntry(item, topic.name as string);
    if (!entry) return [];
    const stage = record(item)?.stage;
    return [{ ...entry, stage: stage === "REMEMBERED" || stage === "REVIEW" ? stage : "LEARNING" } as const];
  });
  if (data.items.length && !items.length) return;
  return {
    items, name: topic.name, learners: count(topic.learnerCount),
    enrolled: data.enrolled === true, summary: summary(data.summary), ...pagination(data.pagination),
  };
}
