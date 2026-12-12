import { decodeCollection } from "../app/(app)/app/tu-dien/bo-suu-tap/collection-data.ts";
import { isObjectId } from "../app/(app)/app/tu-dien/library.ts";
import type { createAppSession } from "./app-session.ts";
import { record } from "./auth-session.ts";
import { presentationWord, type PresentationResult, type PresentationWord } from "./presentation-data.ts";
import {decodeTeachingLesson} from './collection-teaching.ts';

export async function readOwnerPresentation(id: string, request: ReturnType<typeof createAppSession>["request"], signal: AbortSignal, teaching = false): Promise<PresentationResult> {
  if (!isObjectId(id)) return { problem: "gone" };
  try {
    const items: PresentationWord[] = [];
    let title = "";
    // Collections hold at most 200 words. Read the mixed pages before filtering so personal-only pages cannot interrupt slides.
    for (let page = 1; page <= 20; page++) {
      signal.throwIfAborted();
      const data = await request(teaching ? `/api/v1/collection-teaching/${id}/lesson?page=${page}` : `/api/v1/sign-collections/${id}?page=${page}`, teaching ? decodeTeachingLesson : decodeCollection, { signal });
      if (data.page !== page || data.pages > 20) return { problem: "failed" };
      title = data.collection.name;
      items.push(...data.items.filter(item => !item.personal).map(presentationWord));
      if (page >= data.pages) return { data: { title, items, total: items.length, pages: 1, page: 1, ...('attribution' in data ? {attribution: String(data.attribution)} : {}) } };
    }
    return { problem: "failed" };
  } catch (error) {
    const status = record(error)?.status;
    return { problem: status === 401 || status === 403 || status === 404 ? "gone" : status === 429 ? "busy" : "failed" };
  }
}
