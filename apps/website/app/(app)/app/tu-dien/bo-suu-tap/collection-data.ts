import { managedMedia, picture } from "@signvoice/api-client/featured";
import { record } from "../../../../../lib/auth-session.ts";
import type { Locale } from "../../../../../lib/i18n/types.ts";
import enAppDictionary from "../../../../../messages/en/appDictionary.ts";
import viAppDictionary from "../../../../../messages/vi/appDictionary.ts";
import { count, pagination, text } from "../learn-data.ts";
import { decodeLibraryEntry, isObjectId } from "../library.ts";

const appDictCopy = { vi: viAppDictionary, en: enAppDictionary } as const;

const avatarPattern = /^data:image\/(?:jpeg|png|webp);base64,(?:[a-zA-Z\d+/]{4}){3,24576}(?:[a-zA-Z\d+/]{2}==|[a-zA-Z\d+/]{3}=)?$/;
const codePattern = /^[a-f\d]{32}$/;

export const reportCategoryLabels: Record<string, string> = {
  INAPPROPRIATE: "Nội dung không phù hợp",
  MISLEADING: "Nội dung sai hoặc gây hiểu nhầm",
  SPAM: "Quảng cáo, spam",
  COPYRIGHT: "Vi phạm bản quyền",
  OTHER: "Vấn đề khác",
};

export function isShareCode(value: unknown): value is string {
  return typeof value === "string" && value.length === 32 && codePattern.test(value);
}

export function publicCollectionHref(code: string) {
  return `/bo-suu-tap/chia-se/${code}`;
}

/** Sharing returns settings only; it does not return collection metadata. */
export function decodeCollectionSharing(value: unknown) {
  const row = record(value);
  if (!row || typeof row.shareCode !== "string" || (row.shareCode !== "" && !isShareCode(row.shareCode))) return;
  const discovery = row.discoveryRequested ?? row.discoverable;
  if (typeof discovery !== "boolean") return;
  return { shareCode: row.shareCode || undefined, discovery };
}

export function safeHttpsUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.length > 2000) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function collectionId(value: unknown) {
  const id = record(value)?._id;
  return isObjectId(id) && id.length === 24 ? id : undefined;
}

export function collectionAvatar(value: unknown) {
  if (typeof value !== "string" || value.length > 98330 || value.trimEnd() !== value) return;
  return managedMedia(value, avatarPattern);
}

export function decodeCollections(value: unknown) {
  const data = record(value);
  if (!Array.isArray(data?.items)) return;
  const items = data.items.flatMap((value: unknown) => {
    const item = record(value);
    const id = collectionId(item);
    if (!item || !id || typeof item.name !== "string") return [];
    return [{
      id, name: item.name, ...(isObjectId(record(item.origin)?.collectionId) ? {originName: text(record(item.origin)?.ownerName)} : {}),
      avatar: collectionAvatar(item.avatarImage),
      thumbnail: managedMedia(item.thumbnailUrl, picture),
      total: count(item.wordCount), review: count(item.reviewCount), personal: count(item.personalWordCount),
      sharing: item.discoverable === true ? "Công khai trong khám phá" : item.shared === true ? "Chia sẻ bằng liên kết" : "",
    }];
  });
  if (data.items.length && !items.length) return;
  return { items, ...pagination(data.pagination) };
}

export function decodePublicCollections(value: unknown) {
  const data = record(value);
  if (!Array.isArray(data?.items)) return;
  const items = data.items.flatMap((rowValue: unknown) => {
    const item = record(rowValue);
    const id = collectionId(item);
    const shareCode = isShareCode(item?.shareCode) ? item.shareCode : undefined;
    if (!item || !id || !shareCode || typeof item.name !== "string") return [];
    return [{
      id,
      name: item.name,
      description: text(item.description),
      shareCode,
      avatar: collectionAvatar(item.avatarImage),
      thumbnail: managedMedia(item.thumbnailUrl, picture),
      total: count(item.wordCount),
      saves: count(item.saveCount), imports: count(item.importCount),
    }];
  });
  if (data.items.length && !items.length) return;
  const topics = Array.isArray(data.topics) ? data.topics.flatMap((value: unknown) => {
    const row = record(value);
    return isObjectId(row?._id) && typeof row?.name === "string" ? [{ id: row._id, name: row.name }] : [];
  }) : [];
  const nextCursor = typeof data.nextCursor === "string" && data.nextCursor.length <= 2048 ? data.nextCursor : undefined;
  return { items, topics, nextCursor, ...pagination(data.pagination) };
}

export function decodeCollectionMetadata(value: unknown) {
  const row = record(value);
  const id = collectionId(row);
  if (!row || !id || typeof row.name !== "string") return;
  const total = count(row.wordCount);
  const personal = count(row.personalWordCount);
  return {
    id, name: row.name, description: text(row.description),
    avatar: collectionAvatar(row.avatarImage), thumbnail: managedMedia(row.thumbnailUrl, picture),
    total, personal, libraryCount: row.libraryWordCount === undefined ? Math.max(0, total - personal) : count(row.libraryWordCount),
    review: count(row.reviewCount),
    shareCode: sharedCode(text(row.shareCode)),
    discovery: (row.discoveryRequested ?? row.discoverable) === true,
    moderation: text(row.moderationState),
    moderationReason: text(row.moderationReason),
    reviewRequested: Boolean(row.reviewRequestedAt),
    allowSaveForLearning: row.allowSaveForLearning === true, allowTeaching: row.allowTeaching === true,
    ownerName: text(row.ownerName),
    origin: isObjectId(record(row.origin)?.collectionId) ? {collectionId: String(record(row.origin)?.collectionId), ownerName: text(record(row.origin)?.ownerName)} : undefined,
  };
}

export function decodePrivatePhoto(value: unknown) {
  const source = text(record(value)?.imageUrl);
  if (source.length > 1_500_000) return { image: undefined };
  const data = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+)(={0,2})$/.exec(source);
  return { image: source === data?.[0] && (data[1].length + data[2].length) % 4 === 0 ? source : undefined };
}

export type PersonalWordRecord = {
  id: string;
  word: string;
  definition: string;
  usageExample: string;
  notes: string;
  imageUrl: string;
  videoUrl: string;
};

export function decodePersonalWordDetail(value: unknown): PersonalWordRecord | undefined {
  const row = record(value);
  const id = collectionId(row);
  if (!row || !id || typeof row.word !== "string") return;
  const rawVideo = text(row.videoUrl);
  return {
    id,
    word: row.word,
    definition: text(row.definition),
    usageExample: text(row.usageExample),
    notes: text(row.notes),
    imageUrl: decodePrivatePhoto(row).image ?? "",
    videoUrl: safeHttpsUrl(rawVideo) ? rawVideo : "",
  };
}

export function decodeAvailablePersonalWords(value: unknown) {
  const data = record(value);
  if (!Array.isArray(data?.items)) return;
  const items = data.items.flatMap((rowValue: unknown) => {
    const item = record(rowValue);
    const id = collectionId(item);
    if (!item || !id || typeof item.word !== "string") return [];
    return [{
      id,
      word: item.word,
      definition: text(item.definition),
      usageExample: text(item.usageExample),
    }];
  });
  if (data.items.length && !items.length) return;
  return { items, ...pagination(data.pagination) };
}

function decodeCollectionItem(value: unknown) {
  const row = record(value);
  const entry = decodeLibraryEntry(row);
  if (!row || !entry) return;
  const rawVideo = text(row.videoUrl);
  return {
    ...entry, inCollection: row.inCollection === true, personal: row.isPersonal === true,
    stage: row.stage === "REMEMBERED" || row.stage === "REVIEW" ? row.stage : "LEARNING",
    personalNote: text(row.personalNote),
    personalImage: row.isPersonal === true ? decodePrivatePhoto(row).image : undefined,
    personalVideoUrl: row.isPersonal === true && safeHttpsUrl(rawVideo) ? rawVideo : "",
    imageDeferred: row.isPersonal === true && row.imageDeferred === true,
  } as const;
}

export type CollectionItem = NonNullable<ReturnType<typeof decodeCollectionItem>>;

export function decodeCollection(value: unknown) {
  const data = record(value);
  const collection = decodeCollectionMetadata(data?.collection);
  if (!collection || !Array.isArray(data?.items)) return;
  const items = data.items.flatMap((row: unknown) => decodeCollectionItem(row) ?? []);
  if (data.items.length > 0 && !items.length) return;
  return { collection: { ...collection, review: count(record(data.summary)?.review) }, items, ...pagination(data.pagination) };
}

export function decodeSharedCollection(value: unknown) {
  const data = record(value);
  const collection = decodeCollectionMetadata(data?.collection);
  if (!collection || !Array.isArray(data?.items)) return;
  const items = data.items.flatMap((row: unknown) => decodeLibraryEntry(row) ?? []);
  if (data.items.length > 0 && !items.length) return;
  return { collection, items, ...pagination(data.pagination) };
}

export function decodeImportedCollection(value: unknown) {
  const row = record(value);
  const id = collectionId(row);
  if (!row || !id) return;
  return { id, alreadySaved: row.alreadySaved === true };
}

export type PersonalWordFormInput = {
  word: string;
  definition: string;
  usageExample: string;
  notes: string;
  imageUrl: string;
  videoUrl: string;
};

export function validatePersonalWord(input: PersonalWordFormInput, locale: Locale = "vi") {
  const copy = appDictCopy[locale];
  const errors: Partial<Record<keyof PersonalWordFormInput, string>> = {};
  const word = input.word.trim();
  const definition = input.definition.trim();
  const usageExample = input.usageExample.trim();
  const notes = input.notes.trim();
  const videoUrl = input.videoUrl.trim();
  if (!word) errors.word = copy.validationWordRequired;
  else if (word.length > 100) errors.word = copy.validationWordMax;
  if (!definition) errors.definition = copy.validationDefinitionRequired;
  else if (definition.length > 2000) errors.definition = copy.validationDefinitionMax;
  if (usageExample.length > 1000) errors.usageExample = copy.validationExampleMax;
  if (notes.length > 2000) errors.notes = copy.validationNotesMax;
  if (videoUrl && !safeHttpsUrl(videoUrl)) errors.videoUrl = copy.validationVideoHttps;
  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    body: {
      word,
      definition,
      usageExample,
      notes,
      imageUrl: input.imageUrl,
      videoUrl,
    },
  };
}

export function validateReportForm(category: string, details: string, locale: Locale = "vi") {
  const copy = appDictCopy[locale];
  const errors: { category?: string; details?: string } = {};
  if (!Object.hasOwn(reportCategoryLabels, category)) {
    errors.category = copy.validationReportCategory;
  }
  const trimmed = details.trim();
  if (category === "OTHER" && trimmed.length < 5) {
    errors.details = copy.validationReportDetailsMin;
  } else if (trimmed.length > 1000) {
    errors.details = copy.validationReportDetailsMax;
  }
  if (Object.keys(errors).length) return { errors };
  return { errors, body: { category, details: trimmed } };
}

export function sharedCode(input: string) {
  const value = input.trim();
  if (value.length === 32 && codePattern.test(value)) return value;
  if (value.length > 4096 || !URL.canParse(value, "https://signvoice.invalid")) return;
  const url = new URL(value, "https://signvoice.invalid");
  if (url.protocol !== "https:" && url.protocol !== "http:") return;
  const path = url.hash.startsWith("#/") ? url.hash.slice(1).split("?")[0] : url.pathname;
  const legacy = /^\/collections\/shared\/([a-f\d]{32})$/.exec(path);
  if (legacy?.[0] === path) return legacy[1];
  const next = /^(?:\/en)?(?:\/app\/tu-dien)?\/bo-suu-tap\/chia-se\/([a-f\d]{32})$/.exec(path);
  if (next?.[0] === path) return next[1];
}
