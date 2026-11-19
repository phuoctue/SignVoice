import { createPublicDictionaryClient, type PublicDictionaryEntry } from "@signvoice/api-client";

const primarySampleWords = ["xin chào", "cảm ơn", "tạm biệt"] as const;
const fallbackSampleWords = ["gia đình"] as const;
const landingSuccessTtlMs = 10_000;
const landingFailureTtlMs = 2_000;

export type LandingDictionary = {
  samples: PublicDictionaryEntry[] | null;
  total?: number;
  topics?: number;
  greeting?: PublicDictionaryEntry;
};

let cachedLanding: { data: LandingDictionary; expiresAt: number } | undefined;
let inflightLanding: Promise<LandingDictionary> | undefined;

async function fetchLandingDictionary(client: ReturnType<typeof pageDictionary>): Promise<LandingDictionary> {
  const [totalResult, topicsResult, ...searchResults] = await Promise.allSettled([
    client.list({ limit: 1 }),
    client.categories(),
    ...primarySampleWords.map((word) => client.list({ search: word, limit: 5 })),
  ]);

  const total = totalResult.status === "fulfilled" ? totalResult.value.pagination.total : undefined;
  const topics = topicsResult.status === "fulfilled" ? topicsResult.value.length : undefined;
  let anySearchSucceeded = searchResults.some((result) => result.status === "fulfilled");

  const pinned: PublicDictionaryEntry[] = [];
  const seen = new Set<string>();
  const collectExact = (word: string, entries: PublicDictionaryEntry[]) => {
    const match = entries.find((entry) => entry.word.toLocaleLowerCase("vi") === word);
    if (match && !seen.has(match.id)) {
      seen.add(match.id);
      pinned.push(match);
    }
  };
  primarySampleWords.forEach((word, index) => {
    const result = searchResults[index];
    if (result?.status === "fulfilled") collectExact(word, result.value.entries);
  });

  if (anySearchSucceeded && pinned.length < 3) {
    const extraResults = await Promise.allSettled(
      fallbackSampleWords.map((word) => client.list({ search: word, limit: 5 })),
    );
    anySearchSucceeded = anySearchSucceeded || extraResults.some((result) => result.status === "fulfilled");
    fallbackSampleWords.forEach((word, index) => {
      const result = extraResults[index];
      if (result?.status === "fulfilled") collectExact(word, result.value.entries);
    });
  }

  let popularFallbackFailed = false;
  if (anySearchSucceeded && pinned.length < 3) {
    try {
      for (const entry of await client.popular(3)) {
        if (!seen.has(entry.id)) {
          seen.add(entry.id);
          pinned.push(entry);
        }
        if (pinned.length === 3) break;
      }
    } catch {
      popularFallbackFailed = true;
    }
  }

  const samples = pinned.length > 0
    ? pinned.slice(0, 3)
    : anySearchSucceeded && !popularFallbackFailed
      ? []
      : null;
  const greeting = pinned.find((entry) => entry.word.toLocaleLowerCase("vi") === "xin chào");

  return { samples, total, topics, greeting };
}

export async function loadLandingDictionary(client?: ReturnType<typeof pageDictionary>): Promise<LandingDictionary> {
  if (client) return fetchLandingDictionary(client);
  const now = Date.now();
  if (cachedLanding && now < cachedLanding.expiresAt) return cachedLanding.data;
  if (!inflightLanding) {
    const deadline = AbortSignal.timeout(5_000);
    inflightLanding = fetchLandingDictionary(pageDictionary(deadline))
      .then((data) => {
        const ttl = data.samples?.length ? landingSuccessTtlMs : landingFailureTtlMs;
        cachedLanding = { data, expiresAt: Date.now() + ttl };
        return data;
      })
      .finally(() => {
        inflightLanding = undefined;
      });
  }
  return inflightLanding;
}

export function publicDictionary(origin = process.env.API_INTERNAL_ORIGIN ?? "", request: typeof fetch = fetch,
  { timeoutMs = 1_000, deadline }: { timeoutMs?: number; deadline?: AbortSignal } = {}) {
  const loopback = /^http:\/\/(?:127\.0\.0\.1|\[::1\]):\d+\/?$/.test(origin);
  if (!loopback && !origin.startsWith("https://")) {
    throw new Error("API_INTERNAL_ORIGIN must be an HTTP loopback origin with a port or an HTTPS origin");
  }
  return createPublicDictionaryClient(origin, (url, init) => {
    const headers = new Headers(init?.headers);
    if (loopback) headers.set("X-SignVoice-Prefetch", "1");
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = deadline ? AbortSignal.any([timeout, deadline]) : timeout;
    return request(url, { ...init, headers, signal });
  });
}

export function pageDictionary(deadline?: AbortSignal) {
  return publicDictionary(undefined, undefined, { timeoutMs: 5_000, deadline });
}
