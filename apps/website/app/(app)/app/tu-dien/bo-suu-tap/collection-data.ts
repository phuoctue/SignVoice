import { managedMedia, picture } from "@signvoice/api-client/featured";
import { record } from "../../../../../lib/auth-session.ts";
import { count, pagination, text } from "../learn-data.ts";
import { decodeLibraryEntry, isObjectId } from "../library.ts";

const avatarPattern = /^data:image\/(?:jpeg|png|webp);base64,(?:[a-zA-Z\d+/]{4}){3,24576}(?:[a-zA-Z\d+/]{2}==|[a-zA-Z\d+/]{3}=)?$/;
const codePattern = /^[a-f\d]{32}$/;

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
      id, name: item.name,
      avatar: collectionAvatar(item.avatarImage),
      thumbnail: managedMedia(item.thumbnailUrl, picture),
      total: count(item.wordCount), review: count(item.reviewCount), personal: count(item.personalWordCount),
      sharing: item.discoverable === true ? "Công khai trong khám phá" : item.shared === true ? "Chia sẻ bằng liên kết" : "",
    }];
  });
  if (data.items.length && !items.length) return;
  return { items, ...pagination(data.pagination) };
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
  };
}

export function decodePrivatePhoto(value: unknown) {
  const source = text(record(value)?.imageUrl);
  if (source.length > 1_500_000) return { image: undefined };
  const data = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+)(={0,2})$/.exec(source);
  return { image: source === data?.[0] && (data[1].length + data[2].length) % 4 === 0 ? source : undefined };
}

function decodeCollectionItem(value: unknown) {
  const row = record(value);
  const entry = decodeLibraryEntry(row);
  if (!row || !entry) return;
  return {
    ...entry, inCollection: row.inCollection === true, personal: row.isPersonal === true,
    stage: row.stage === "REMEMBERED" || row.stage === "REVIEW" ? row.stage : "LEARNING",
    personalNote: text(row.personalNote),
    personalImage: row.isPersonal === true ? decodePrivatePhoto(row).image : undefined,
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

export function sharedCode(input: string) {
  const value = input.trim();
  if (value.length === 32 && codePattern.test(value)) return value;
  if (value.length > 4096 || !URL.canParse(value, "https://signvoice.invalid")) return;
  const url = new URL(value, "https://signvoice.invalid");
  if (url.protocol !== "https:" && url.protocol !== "http:") return;
  const path = url.hash.startsWith("#/") ? url.hash.slice(1).split("?")[0] : url.pathname;
  const code = /^\/collections\/shared\/([a-f\d]{32})$/.exec(path);
  if (code?.[0] === path) return code[1];
}
