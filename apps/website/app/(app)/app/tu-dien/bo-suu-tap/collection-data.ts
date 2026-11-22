import { managedMedia, picture } from "@signvoice/api-client/featured";
import { record } from "../../../../../lib/auth-session.ts";
import { count, pagination } from "../learn-data.ts";
import { isObjectId } from "../library.ts";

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
