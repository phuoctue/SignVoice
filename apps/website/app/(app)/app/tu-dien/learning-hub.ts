import { managedMedia, picture } from "@signvoice/api-client/featured";
import { record } from "../../../../lib/auth-session.ts";
import { dictionaryId } from "../../../../lib/dictionary-query.ts";

function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function topicId(value: unknown) {
  return typeof value === "string" ? dictionaryId(value) : undefined;
}

export function topicSearch(value: string) {
  // The topics endpoint validates a stricter limit than the general search ceiling.
  return value.trim().slice(0, 80).toWellFormed().trimEnd();
}

export function decodeTopicPage(value: unknown) {
  const data = record(value);
  if (!Array.isArray(data?.items)) return;
  const pagination = record(data.pagination);
  const items = data.items.flatMap((item: unknown) => {
    const row = record(item);
    const id = topicId(row?._id);
    if (!id || typeof row?.name !== "string" || !row.name.trim()) return [];
    return [{
      id,
      name: row.name,
      wordCount: count(row.wordCount),
      learnerCount: count(row.learnerCount),
      enrolled: row.enrolled === true,
      imagePath: managedMedia(row.imageUrl, picture),
    }];
  });
  if (data.items.length && !items.length) return;
  return {
    items,
    page: Math.max(1, count(pagination?.page)),
    pages: Math.max(1, count(pagination?.pages)),
    total: count(pagination?.total),
  };
}

export function decodeTopicProgress(value: unknown) {
  const items = record(value)?.items;
  if (!Array.isArray(items)) return;
  return new Map(items.flatMap((item: unknown) => {
    const row = record(item);
    const id = topicId(record(row?.topic)?._id);
    const summary = record(row?.summary);
    if (!id || !summary) return [];
    const remembered = count(summary.remembered);
    const total = count(summary.total);
    return [[id, { remembered, total, fraction: total ? Math.min(1, remembered / total) : 0 }] as const];
  }));
}

export function topicColumns(count: number) {
  return count > 3 && count % 3 === 1 ? 2 : 3;
}
