import { managedMedia, picture } from "@signvoice/api-client/featured";
import { record } from "../../../../lib/auth-session.ts";
import { ApiError, type createAppSession } from "../../../../lib/app-session.ts";
import { dictionaryId } from "../../../../lib/dictionary-query.ts";
import { type CategoryTreeNode, decodeCategoryTreeNodes, normalizeViSearch, parseTopicHierarchy } from "./library.ts";

const CATEGORY_TREE_TTL_MS = 60_000;
type CategoryRequest = ReturnType<typeof createAppSession>["request"];
type CategoryRead = {
  nodes?: CategoryTreeNode[];
  fetchedAt: number;
  pending?: Promise<CategoryTreeNode[] | undefined>;
};
// Session request identities keep even public reads from surviving an account switch.
let categoryReads = new WeakMap<CategoryRequest, CategoryRead>();

export function clearCategoryTreeCache() {
  categoryReads = new WeakMap();
}

export async function loadCategoryTreeCached(
  request: CategoryRequest,
  options: { signal?: AbortSignal; force?: boolean } = {},
): Promise<CategoryTreeNode[] | undefined> {
  options.signal?.throwIfAborted();
  let read = categoryReads.get(request);
  if (options.force || !read) {
    read = { fetchedAt: 0 };
    categoryReads.set(request, read);
  }
  if (read.nodes && Date.now() - read.fetchedAt < CATEGORY_TREE_TTL_MS) return read.nodes;
  const entry = read;
  // The session owns cancellation; leaving one route must not cancel another route's read.
  entry.pending ??= request("/api/v1/categories", decodeCategoryTreeNodes).then((nodes) => {
    entry.nodes = nodes;
    entry.fetchedAt = Date.now();
    return nodes;
  }).finally(() => { entry.pending = undefined; });
  const nodes = await entry.pending;
  options.signal?.throwIfAborted();
  return nodes;
}

export function topicInitials(title: string): string {
  const words = title
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => /\p{L}/u.test(token));
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toLocaleUpperCase("vi-VN");
  if (words.length === 1) return words[0].slice(0, 2).toLocaleUpperCase("vi-VN");
  return "KH";
}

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

export type TopicOverviewItem = {
  id: string;
  name: string;
  wordCount: number;
  learnerCount: number;
  enrolled: boolean;
  imagePath: string | undefined;
  sortOrder?: number;
  description?: string;
};

export function decodeTopicPage(value: unknown) {
  const data = record(value);
  if (!Array.isArray(data?.items)) return;
  const pagination = record(data.pagination);
  const items: TopicOverviewItem[] = data.items.flatMap((item: unknown) => {
    const row = record(item);
    const id = topicId(row?._id);
    if (!id || typeof row?.name !== "string" || !row.name.trim()) return [];
    const sortOrder = typeof row.sortOrder === "number" && Number.isFinite(row.sortOrder) ? row.sortOrder : undefined;
    const description = typeof row.description === "string" && row.description.trim() ? row.description.trim() : undefined;
    return [{
      id,
      name: row.name,
      wordCount: count(row.wordCount),
      learnerCount: count(row.learnerCount),
      enrolled: row.enrolled === true,
      imagePath: managedMedia(row.imageUrl, picture),
      ...(sortOrder !== undefined ? { sortOrder } : {}),
      ...(description ? { description } : {}),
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

export type TopicProgressEntry = {
  remembered: number;
  total: number;
  fraction: number;
  unseen?: number;
  learning?: number;
  review?: number;
  enrolled?: boolean;
  completed?: boolean;
};

export function decodeTopicProgress(value: unknown) {
  const items = record(value)?.items;
  if (!Array.isArray(items)) return;
  return new Map<string, TopicProgressEntry>(items.flatMap((item: unknown) => {
    const row = record(item);
    const id = topicId(record(row?.topic)?._id);
    const summary = record(row?.summary);
    if (!id || !summary) return [];
    const remembered = count(summary.remembered);
    const total = count(summary.total);
    return [[id, { remembered, total, fraction: total ? Math.min(1, remembered / total) : 0,
      ...(typeof summary.unseen === "number" ? { unseen: count(summary.unseen) } : {}),
      ...(typeof summary.learning === "number" ? { learning: count(summary.learning) } : {}),
      ...(typeof summary.review === "number" ? { review: count(summary.review) } : {}),
      ...(typeof row?.enrolled === "boolean" ? { enrolled: row.enrolled } : {}),
      ...(typeof row?.completed === "boolean" ? { completed: row.completed } : {}),
    }] as const];
  }));
}

export function decodeTopicProgressPage(value: unknown) {
  const map = decodeTopicProgress(value);
  if (!map) return;
  const pagination = record(record(value)?.pagination);
  return {
    map,
    page: Math.max(1, count(pagination?.page)),
    pages: Math.max(1, count(pagination?.pages)),
  };
}

export async function loadTopicProgress(
  request: ReturnType<typeof createAppSession>["request"],
  options: { parentId?: string; signal?: AbortSignal } = {},
) {
  const merged = new Map<string, TopicProgressEntry>();
  let legacy = false;
  for (let page = 1; page <= 10000; page++) {
    if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const path: `/api/v1/${string}` = legacy
      ? `/api/v1/learning/progress?page=${page}&stage=ALL`
      : `/api/v1/learning/progress/summary?${options.parentId ? `parentId=${options.parentId}&` : ""}page=${page}`;
    let result: ReturnType<typeof decodeTopicProgressPage>;
    try {
      result = await request(path, decodeTopicProgressPage, { signal: options.signal });
    } catch (error) {
      if (!legacy && page === 1 && error instanceof ApiError && error.status === 404 && error.code !== "TOPIC_NOT_FOUND") {
        legacy = true;
        page = 0;
        continue;
      }
      throw error;
    }
    if (!result) throw new Error("Chưa tải được tiến độ chủ đề.");
    for (const [id, entry] of result.map) merged.set(id, entry);
    if (page >= result.pages) return merged;
  }
  throw new Error("Danh sách tiến độ vượt giới hạn phân trang.");
}

export function topicColumns(count: number) {
  return count > 3 && count % 3 === 1 ? 2 : 3;
}

export type TopicDifficulty = "Cơ bản" | "Trung cấp" | "Nâng cao";

const advancedHintPattern = /\b(nang cao|chuyen sau|mo rong nang cao|phuc tap)\b/;
const intermediateHintPattern = /\b(trung cap|mo rong|van dung)\b/;
const basicHintPattern = /\b(co ban|nhap mon|lam quen|chao hoi|so dem)\b/;

export function deriveTopicDifficulty(
  orderIndex: number,
  groupSize: number,
  wordCount: number,
  name: string,
): TopicDifficulty {
  const normalized = normalizeViSearch(name);
  if (advancedHintPattern.test(normalized)) return "Nâng cao";
  if (intermediateHintPattern.test(normalized)) return "Trung cấp";
  if (basicHintPattern.test(normalized)) return "Cơ bản";
  if (groupSize >= 3) {
    const ratio = orderIndex / groupSize;
    if (ratio <= 0.34) return "Cơ bản";
    if (ratio <= 0.67) return "Trung cấp";
    return "Nâng cao";
  }
  if (wordCount <= 15) return "Cơ bản";
  if (wordCount <= 40) return "Trung cấp";
  return "Nâng cao";
}

export type GroupedTopicCard = {
  topic: TopicOverviewItem;
  shortTitle: string;
  orderIndex: number;
  groupSize: number;
  difficulty: TopicDifficulty;
};

export type TopicGroup = {
  key: string;
  label: string;
  parentId?: string;
  description?: string;
  imagePath?: string;
  isGrouped: boolean;
  items: GroupedTopicCard[];
  totalWords: number;
  rememberedWords: number;
  enrolledCount: number;
  completedCount?: number;
};

export function topicGroupImage(group: TopicGroup): string | undefined {
  return group.items.find(card => card.topic.imagePath?.trim())?.topic.imagePath
    ?? (group.imagePath?.trim() ? group.imagePath : undefined);
}

/**
 * Groups small sub-topics by parent prefix (e.g. "Giao tiếp — Chào hỏi", "Giao tiếp — Hỏi thăm").
 * Preserves server sortOrder. Standalone topics without a shared prefix remain ungrouped.
 */
export function groupTopicsByParent(
  items: readonly TopicOverviewItem[],
  progress?: ReadonlyMap<string, TopicProgressEntry>,
): TopicGroup[] {
  if (!items.length) return [];

  const parsed = items.map((topic) => ({ topic, hierarchy: parseTopicHierarchy(topic.name) }));
  const prefixCounts = new Map<string, number>();
  for (const { hierarchy } of parsed) {
    if (!hierarchy.group) continue;
    const key = normalizeViSearch(hierarchy.group);
    prefixCounts.set(key, (prefixCounts.get(key) ?? 0) + 1);
  }

  const buckets = new Map<string, { label: string; isGrouped: boolean; entries: typeof parsed }>();
  const standalone: typeof parsed = [];

  for (const entry of parsed) {
    const groupName = entry.hierarchy.group;
    const key = groupName ? normalizeViSearch(groupName) : "";
    const countInPrefix = key ? (prefixCounts.get(key) ?? 0) : 0;
    if (groupName && (countInPrefix >= 2 || entry.hierarchy.explicitTotal !== undefined)) {
      const existing = buckets.get(key);
      if (existing) {
        existing.entries.push(entry);
      } else {
        buckets.set(key, { label: groupName, isGrouped: true, entries: [entry] });
      }
    } else {
      standalone.push(entry);
    }
  }

  const hasNamedGroups = buckets.size > 0;
  const groups: TopicGroup[] = [];

  for (const [key, bucket] of buckets) {
    const groupSize = bucket.entries.length;
    let totalWords = 0;
    let rememberedWords = 0;
    let enrolledCount = 0;
    const cards: GroupedTopicCard[] = bucket.entries.map((entry, idx) => {
      const orderIndex = entry.hierarchy.explicitIndex ?? idx + 1;
      const effectiveSize = entry.hierarchy.explicitTotal ?? groupSize;
      totalWords += entry.topic.wordCount;
      rememberedWords += progress?.get(entry.topic.id)?.remembered ?? 0;
      if (entry.topic.enrolled) enrolledCount++;
      return {
        topic: entry.topic,
        shortTitle: entry.hierarchy.shortTitle || entry.topic.name,
        orderIndex,
        groupSize: effectiveSize,
        difficulty: deriveTopicDifficulty(orderIndex, effectiveSize, entry.topic.wordCount, entry.topic.name),
      };
    });
    groups.push({
      key,
      label: bucket.label,
      isGrouped: true,
      items: cards,
      totalWords,
      rememberedWords,
      enrolledCount,
    });
  }

  if (standalone.length) {
    let totalWords = 0;
    let rememberedWords = 0;
    let enrolledCount = 0;
    const cards: GroupedTopicCard[] = standalone.map((entry, idx) => {
      totalWords += entry.topic.wordCount;
      rememberedWords += progress?.get(entry.topic.id)?.remembered ?? 0;
      if (entry.topic.enrolled) enrolledCount++;
      return {
        topic: entry.topic,
        shortTitle: entry.topic.name,
        orderIndex: idx + 1,
        groupSize: standalone.length,
        difficulty: deriveTopicDifficulty(idx + 1, 1, entry.topic.wordCount, entry.topic.name),
      };
    });
    groups.push({
      key: "__other__",
      label: hasNamedGroups ? "Chủ đề khác" : "Tất cả chủ đề",
      isGrouped: hasNamedGroups,
      items: cards,
      totalWords,
      rememberedWords,
      enrolledCount,
    });
  }

  return groups;
}

export type CategoryTopicContext =
  | {
      kind: "parent";
      parent: CategoryTreeNode;
      children: Array<CategoryTreeNode & { shortTitle: string; orderIndex: number; difficulty: TopicDifficulty }>;
    }
  | {
      kind: "child";
      current: CategoryTreeNode;
      parent: CategoryTreeNode;
      shortTitle: string;
      index: number;
      total: number;
      prev?: CategoryTreeNode;
      next?: CategoryTreeNode;
    };

/**
 * Builds true parent/child collapsible groups from GET /api/v1/categories (parentId + sortOrder).
 * Enriches children with optional progress and learning-topics metadata.
 */
export function buildCategoryTree(
  nodes: readonly CategoryTreeNode[],
  progress?: ReadonlyMap<string, TopicProgressEntry>,
  metaById?: ReadonlyMap<string, Pick<TopicOverviewItem, "imagePath" | "learnerCount" | "enrolled">>,
): TopicGroup[] {
  if (!nodes.length) return [];

  const byId = new Map<string, CategoryTreeNode>();
  const childrenByParent = new Map<string, CategoryTreeNode[]>();
  for (const node of nodes) {
    byId.set(node.id, node);
    if (node.parentId) {
      const list = childrenByParent.get(node.parentId);
      if (list) list.push(node);
      else childrenByParent.set(node.parentId, [node]);
    }
  }

  const groups: TopicGroup[] = [];
  const standalone: CategoryTreeNode[] = [];

  for (const node of nodes) {
    if (node.parentId && byId.has(node.parentId)) continue;
    const rawChildren = (childrenByParent.get(node.id) ?? []).filter((c) => c.wordCount > 0);
    if (rawChildren.length > 0) {
      rawChildren.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "vi"));
      let totalWords = 0;
      let rememberedWords = 0;
      let enrolledCount = 0;
      let completedCount = 0;
      const cards: GroupedTopicCard[] = rawChildren.map((child, idx) => {
        const orderIndex = idx + 1;
        const meta = metaById?.get(child.id);
        const prog = progress?.get(child.id);
        const enrolled = prog?.enrolled ?? (meta?.enrolled === true || !!prog);
        const effectiveTotal = prog?.total ?? child.wordCount;
        const remembered = prog?.remembered ?? 0;
        totalWords += effectiveTotal;
        rememberedWords += remembered;
        if (enrolled) enrolledCount++;
        if (prog?.completed ?? (effectiveTotal > 0 && remembered >= effectiveTotal)) completedCount++;
        const parsed = parseTopicHierarchy(child.name);
        return {
          topic: {
            id: child.id,
            name: child.name,
            wordCount: child.wordCount,
            learnerCount: meta?.learnerCount ?? 0,
            enrolled,
            imagePath: meta?.imagePath ?? child.imagePath,
            sortOrder: child.sortOrder,
            ...(child.description ? { description: child.description } : {}),
          },
          shortTitle: parsed.shortTitle || child.name,
          orderIndex,
          groupSize: rawChildren.length,
          difficulty: deriveTopicDifficulty(orderIndex, rawChildren.length, child.wordCount, child.name),
        };
      });
      groups.push({
        key: node.id,
        parentId: node.id,
        label: node.name,
        ...(node.description ? { description: node.description } : {}),
        ...(node.imagePath ? { imagePath: node.imagePath } : {}),
        isGrouped: true,
        items: cards,
        totalWords,
        rememberedWords,
        enrolledCount,
        completedCount,
      });
    } else if (node.wordCount > 0) {
      standalone.push(node);
    }
  }

  if (standalone.length > 0) {
    let totalWords = 0;
    let rememberedWords = 0;
    let enrolledCount = 0;
    let completedCount = 0;
    const cards: GroupedTopicCard[] = standalone.map((node, idx) => {
      const meta = metaById?.get(node.id);
      const prog = progress?.get(node.id);
      const enrolled = prog?.enrolled ?? (meta?.enrolled === true || !!prog);
      const effectiveTotal = prog?.total ?? node.wordCount;
      const remembered = prog?.remembered ?? 0;
      totalWords += effectiveTotal;
      rememberedWords += remembered;
      if (enrolled) enrolledCount++;
      if (prog?.completed ?? (effectiveTotal > 0 && remembered >= effectiveTotal)) completedCount++;
      return {
        topic: {
          id: node.id,
          name: node.name,
          wordCount: node.wordCount,
          learnerCount: meta?.learnerCount ?? 0,
          enrolled,
          imagePath: meta?.imagePath ?? node.imagePath,
          sortOrder: node.sortOrder,
          ...(node.description ? { description: node.description } : {}),
        },
        shortTitle: node.name,
        orderIndex: idx + 1,
        groupSize: standalone.length,
        difficulty: deriveTopicDifficulty(idx + 1, 1, node.wordCount, node.name),
      };
    });
    groups.push({
      key: "__other__",
      label: groups.length > 0 ? "Chủ đề độc lập" : "Tất cả chủ đề",
      isGrouped: groups.length > 0,
      items: cards,
      totalWords,
      rememberedWords,
      enrolledCount,
      completedCount,
    });
  }

  return groups;
}

/**
 * Resolves whether a topicId is a parent category (with child sub-topics) or a child sub-topic (with parent + sibling position).
 */
export function resolveCategoryContext(
  topicIdValue: string,
  nodes: readonly CategoryTreeNode[],
): CategoryTopicContext | undefined {
  if (!nodes.length) return undefined;
  const normalizedId = topicIdValue.toLowerCase();
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const current = byId.get(normalizedId);
  if (!current) return undefined;

  const directChildren = nodes
    .filter((node) => node.parentId === normalizedId && node.wordCount > 0)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "vi"));

  if (directChildren.length > 0) {
    return {
      kind: "parent",
      parent: current,
      children: directChildren.map((child, idx) => {
        const orderIndex = idx + 1;
        return {
          ...child,
          shortTitle: parseTopicHierarchy(child.name).shortTitle || child.name,
          orderIndex,
          difficulty: deriveTopicDifficulty(orderIndex, directChildren.length, child.wordCount, child.name),
        };
      }),
    };
  }

  if (current.parentId) {
    const parent = byId.get(current.parentId);
    if (!parent) return undefined;
    const siblings = nodes
      .filter((node) => node.parentId === parent.id && node.wordCount > 0)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "vi"));
    const idx = siblings.findIndex((s) => s.id === normalizedId);
    if (idx >= 0) {
      return {
        kind: "child",
        current,
        parent,
        shortTitle: parseTopicHierarchy(current.name).shortTitle || current.name,
        index: idx + 1,
        total: siblings.length,
        ...(idx > 0 ? { prev: siblings[idx - 1] } : {}),
        ...(idx < siblings.length - 1 ? { next: siblings[idx + 1] } : {}),
      };
    }
  }

  return undefined;
}

export type TopicPosition = {
  index: number;
  total: number;
  groupName: string;
  parentId?: string;
  shortTitle?: string;
  prev?: { id: string; name: string };
  next?: { id: string; name: string };
};

/**
 * Resolves a topic's 1-based position inside its parent prefix group (e.g. "Chủ đề 3/12 trong Giao tiếp").
 */
export function resolveTopicPosition(
  topicIdValue: string,
  topicName: string,
  siblings: readonly Pick<TopicOverviewItem, "id" | "name">[],
): TopicPosition | undefined {
  const parsed = parseTopicHierarchy(topicName);
  if (!parsed.group) return undefined;
  const targetGroupKey = normalizeViSearch(parsed.group);
  const matching = siblings.filter((item) => {
    const h = parseTopicHierarchy(item.name);
    return h.group !== null && normalizeViSearch(h.group) === targetGroupKey;
  });
  const normalizedId = topicIdValue.toLowerCase();
  const idx = matching.findIndex((item) => item.id.toLowerCase() === normalizedId);
  if (idx >= 0 && matching.length >= 2) {
    return {
      index: idx + 1,
      total: matching.length,
      groupName: parsed.group,
      ...(idx > 0 ? { prev: { id: matching[idx - 1].id, name: matching[idx - 1].name } } : {}),
      ...(idx < matching.length - 1 ? { next: { id: matching[idx + 1].id, name: matching[idx + 1].name } } : {}),
    };
  }
  if (parsed.explicitIndex !== undefined && parsed.explicitTotal !== undefined && parsed.explicitTotal >= 2) {
    return {
      index: parsed.explicitIndex,
      total: parsed.explicitTotal,
      groupName: parsed.group,
    };
  }
  return undefined;
}

const TOPIC_POSITION_CACHE_KEY = "signvoice.topic.positions.v1";

export function writeTopicPositionCache(groups: readonly TopicGroup[]) {
  if (typeof window === "undefined") return;
  try {
    const existingRaw = window.sessionStorage.getItem(TOPIC_POSITION_CACHE_KEY);
    const cache: Record<string, TopicPosition> = existingRaw ? (JSON.parse(existingRaw) as Record<string, TopicPosition>) : {};
    for (const group of groups) {
      if (!group.isGrouped || group.key === "__other__" || group.items.length < 2) continue;
      for (let i = 0; i < group.items.length; i++) {
        const entry = group.items[i];
        cache[entry.topic.id.toLowerCase()] = {
          index: entry.orderIndex,
          total: entry.groupSize,
          groupName: group.label,
          ...(group.parentId ? { parentId: group.parentId } : {}),
          ...(entry.shortTitle ? { shortTitle: entry.shortTitle } : {}),
          ...(i > 0 ? { prev: { id: group.items[i - 1].topic.id, name: group.items[i - 1].topic.name } } : {}),
          ...(i < group.items.length - 1 ? { next: { id: group.items[i + 1].topic.id, name: group.items[i + 1].topic.name } } : {}),
        };
      }
    }
    window.sessionStorage.setItem(TOPIC_POSITION_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Best-effort session cache only.
  }
}

export function readTopicPositionCache(topicIdValue: string): TopicPosition | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.sessionStorage.getItem(TOPIC_POSITION_CACHE_KEY);
    if (!raw) return undefined;
    const parsed = record(JSON.parse(raw));
    const entry = record(parsed?.[topicIdValue.toLowerCase()]);
    if (
      !entry ||
      typeof entry.index !== "number" ||
      typeof entry.total !== "number" ||
      typeof entry.groupName !== "string" ||
      entry.index < 1 ||
      entry.total < entry.index
    ) {
      return undefined;
    }
    const prev = record(entry.prev);
    const next = record(entry.next);
    return {
      index: entry.index,
      total: entry.total,
      groupName: entry.groupName,
      ...(typeof entry.parentId === "string" ? { parentId: entry.parentId } : {}),
      ...(typeof entry.shortTitle === "string" ? { shortTitle: entry.shortTitle } : {}),
      ...(typeof prev?.id === "string" && typeof prev?.name === "string"
        ? { prev: { id: prev.id, name: prev.name } }
        : {}),
      ...(typeof next?.id === "string" && typeof next?.name === "string"
        ? { next: { id: next.id, name: next.name } }
        : {}),
    };
  } catch {
    return undefined;
  }
}
