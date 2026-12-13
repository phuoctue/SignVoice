import { record } from "../../../../lib/auth-session.ts";
import { decodeSharedCollection, isShareCode } from "../../../(app)/app/tu-dien/bo-suu-tap/collection-data.ts";

export type SharedCollectionData = NonNullable<ReturnType<typeof decodeSharedCollection>>;
export type SharedProblem = "gone" | "busy" | "failed";
export type SharedResult = { data: SharedCollectionData; problem?: undefined } | { data?: undefined; problem: SharedProblem };

/** Anonymous read. It runs in the browser because the API limits each client address. */
export async function readSharedCollection(code: string, page: number, signal: AbortSignal, search = ''): Promise<SharedResult> {
  if (!isShareCode(code)) return { problem: "gone" };
  try {
    const params = new URLSearchParams({page: String(page)});
    if (search) params.set('search', search);
    const response = await fetch(`/api/v1/shared-collections/${code}?${params}`, {
      cache: "no-store", credentials: "omit", redirect: "error", headers: { Accept: "application/json" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    if (response.status === 404) return { problem: "gone" };
    if (response.status === 429) return { problem: "busy" };
    if (!response.ok) return { problem: "failed" };
    const body = record(await response.json());
    const data = body?.success === true ? decodeSharedCollection(body.data) : undefined;
    return data ? { data } : { problem: "failed" };
  } catch {
    return { problem: "failed" };
  }
}
