import { createPublicDictionaryClient, type DictionaryPage, type PublicDictionaryEntry } from "@signvoice/api-client";

const primarySampleWords = ["xin chào", "cảm ơn", "tạm biệt"] as const;
const fallbackSampleWords = ["gia đình"] as const;
const observeSampleWord = "chào mừng";

/**
 * Curated everyday vocabulary shown first on `/tu-dien` when no search or
 * explicit sort is chosen, so default browsing opens with familiar words
 * instead of reverse-import entries ("ức chế", "ủy quyền").
 */
export const starterEverydayWords = [
  "xin chào",
  "cảm ơn",
  "tạm biệt",
  "xin lỗi",
  "bạn khỏe không",
  "chúc mừng",
  "giúp đỡ",
  "bố mẹ",
  "anh em",
  "bạn thân",
  "ăn",
  "uống",
  "nhà",
  "hỏi",
  "trả lời",
  "học tập",
  "trường học",
  "vui vẻ",
  "thích",
  "hôm nay",
] as const;

const landingSuccessTtlMs = 60_000;
const landingFailureTtlMs = 2_000;
const starterCacheTtlMs = 5 * 60_000;
const starterConcurrency = 4;
const viCollator = new Intl.Collator("vi", { sensitivity: "variant", numeric: true });

export type LandingDictionary = {
  samples: PublicDictionaryEntry[] | null;
  total?: number;
  topics?: number;
  greeting?: PublicDictionaryEntry;
  observe?: PublicDictionaryEntry;
};

let cachedLanding: { data: LandingDictionary; expiresAt: number } | undefined;
let inflightLanding: Promise<LandingDictionary> | undefined;
let cachedStarters: { entries: PublicDictionaryEntry[]; expiresAt: number } | undefined;
let inflightStarters: Promise<PublicDictionaryEntry[]> | undefined;

async function fetchLandingDictionary(client: ReturnType<typeof pageDictionary>): Promise<LandingDictionary> {
  const [totalResult, topicsResult, observeResult, ...searchResults] = await Promise.allSettled([
    client.list({ limit: 1 }),
    client.categories(),
    client.list({ search: observeSampleWord, limit: 5 }),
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
  const greeting = pinned.find((entry) => entry.word.toLocaleLowerCase("vi") === "xin chào") ?? pinned[0];
  const observeCandidate = observeResult.status === "fulfilled"
    ? observeResult.value.entries.find((entry) => entry.word.toLocaleLowerCase("vi") === observeSampleWord)
    : undefined;
  const observe = (observeCandidate?.videoPath && (observeCandidate.posterPath || observeCandidate.imagePaths[0]))
    ? observeCandidate
    : pinned.find((entry) =>
      entry.word.toLocaleLowerCase("vi") !== "xin chào"
      && Boolean(entry.videoPath && (entry.posterPath || entry.imagePaths[0])),
    ) ?? greeting;

  return { samples, total, topics, greeting, observe };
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

async function fetchGlobalStarters(client: ReturnType<typeof pageDictionary>): Promise<{
  entries: PublicDictionaryEntry[];
  anySucceeded: boolean;
}> {
  const matched: (PublicDictionaryEntry | undefined)[] = Array(starterEverydayWords.length).fill(undefined);
  let anySucceeded = false;
  let cursor = 0;

  const workers = Array.from({ length: Math.min(starterConcurrency, starterEverydayWords.length) }, async () => {
    while (cursor < starterEverydayWords.length) {
      const index = cursor++;
      const word = starterEverydayWords[index];
      try {
        const { entries } = await client.list({ search: word, limit: 5 });
        anySucceeded = true;
        matched[index] = entries.find((entry) => entry.word.toLocaleLowerCase("vi") === word);
      } catch {
        // Partial search failure leaves this slot empty without blocking other starters.
      }
    }
  });
  await Promise.all(workers);

  const entries: PublicDictionaryEntry[] = [];
  const seen = new Set<string>();
  for (const entry of matched) {
    if (entry && !seen.has(entry.id)) {
      seen.add(entry.id);
      entries.push(entry);
    }
  }
  return { entries, anySucceeded };
}

async function resolveStarterEntries(
  client: ReturnType<typeof pageDictionary>,
  categoryId?: string,
  useCache = true,
): Promise<PublicDictionaryEntry[]> {
  let globalStarters: PublicDictionaryEntry[];

  if (!useCache) {
    globalStarters = (await fetchGlobalStarters(client)).entries;
  } else if (cachedStarters && Date.now() < cachedStarters.expiresAt) {
    globalStarters = cachedStarters.entries;
  } else {
    if (!inflightStarters) {
      inflightStarters = fetchGlobalStarters(client)
        .then(({ entries, anySucceeded }) => {
          if (anySucceeded) {
            cachedStarters = { entries, expiresAt: Date.now() + starterCacheTtlMs };
          }
          return entries;
        })
        .finally(() => {
          inflightStarters = undefined;
        });
    }
    globalStarters = await inflightStarters;
  }

  return categoryId ? globalStarters.filter((entry) => entry.category.id === categoryId) : globalStarters;
}

/**
 * Friendly basic-first default catalog ordering (used when `search` and `sort`
 * are both unset): resolves curated everyday words first (single global cache
 * with 5-minute TTL, in-flight dedupe, and bounded concurrency), then appends
 * remaining entries in deterministic alphabetical (`word_asc`) order without
 * duplicates or gaps across pages and without changing backend contracts.
 */
export async function loadCatalogDefaultPage(
  client: ReturnType<typeof pageDictionary>,
  { categoryId, page, pageSize, useCache = true }: {
    categoryId?: string;
    page: number;
    pageSize: number;
    useCache?: boolean;
  },
): Promise<DictionaryPage> {
  const starters = await resolveStarterEntries(client, categoryId, useCache).catch(() => []);
  const starterIds = new Set(starters.map((entry) => entry.id));
  const offset = Math.max(0, (page - 1) * pageSize);

  // Page lies wholly inside the curated starter prefix.
  if (offset + pageSize <= starters.length) {
    const head = await client.list({ ...(categoryId && { categoryId }), sort: "word_asc", limit: 1, skip: 0 });
    return {
      entries: starters.slice(offset, offset + pageSize),
      pagination: { total: head.pagination.total, limit: pageSize, skip: offset },
    };
  }

  // Transition page: emit remaining starters then fill from start of non-starter alpha list.
  if (offset < starters.length) {
    const starterSlice = starters.slice(offset);
    const needAlpha = pageSize - starterSlice.length;
    const alpha = await client.list({
      ...(categoryId && { categoryId }),
      sort: "word_asc",
      limit: Math.min(100, needAlpha + starters.length),
      skip: 0,
    });
    const nonStarter = alpha.entries.filter((entry) => !starterIds.has(entry.id));
    return {
      entries: [...starterSlice, ...nonStarter.slice(0, needAlpha)],
      pagination: { total: alpha.pagination.total, limit: pageSize, skip: offset },
    };
  }

  // Pure alphabetical tail after all starters: k is exact index in non-starter list.
  const k = offset - starters.length;
  if (k + pageSize + starters.length <= 100) {
    const alpha = await client.list({
      ...(categoryId && { categoryId }),
      sort: "word_asc",
      limit: Math.min(100, k + pageSize + starters.length),
      skip: 0,
    });
    const nonStarter = alpha.entries.filter((entry) => !starterIds.has(entry.id));
    return {
      entries: nonStarter.slice(k, k + pageSize),
      pagination: { total: alpha.pagination.total, limit: pageSize, skip: offset },
    };
  }

  const alpha = await client.list({
    ...(categoryId && { categoryId }),
    sort: "word_asc",
    limit: Math.min(100, pageSize + starters.length * 2),
    skip: k,
  });
  if (!alpha.entries.length) {
    return { entries: [], pagination: { total: alpha.pagination.total, limit: pageSize, skip: offset } };
  }
  const firstWord = alpha.entries[0].word;
  const precedingStarters = starters.filter((entry) => viCollator.compare(entry.word, firstWord) < 0).length;
  const nonStarter = alpha.entries.filter((entry) => !starterIds.has(entry.id));
  return {
    entries: nonStarter.slice(precedingStarters, precedingStarters + pageSize),
    pagination: { total: alpha.pagination.total, limit: pageSize, skip: offset },
  };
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
