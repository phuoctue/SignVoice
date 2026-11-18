import "server-only";

const difficulties = ["BEGINNER", "INTERMEDIATE", "ADVANCED"] as const;
const sorts = ["word_asc", "word_desc"] as const;
const objectId = /^[a-f\d]{24}$/i;
const categorySlug = /^[a-z0-9-]+$/;
const video = /^\/sign-media\/[a-f\d]{64}(?:-[1-5])?\.mp4$/;
const picture = /^\/sign-media\/[a-f\d]{64}(?:-[1-5])?\.jpg$/;

export type DictionaryDifficulty = (typeof difficulties)[number];
export type DictionaryListQuery = {
  categoryId?: string;
  search?: string;
  difficulty?: DictionaryDifficulty;
  sort?: (typeof sorts)[number];
  limit?: number;
  skip?: number;
};

export type PublicCategory = { id: string; name: string; slug: string };
export type PublicDictionaryEntry = {
  id: string;
  word: string;
  definition: string;
  usageExample?: string;
  notes?: string;
  tags: string[];
  difficulty?: DictionaryDifficulty;
  category: PublicCategory;
  videoPath?: string;
  posterPath?: string;
  imagePaths: string[];
};
export type DictionaryPage = {
  entries: PublicDictionaryEntry[];
  pagination: { total: number; limit: number; skip: number };
};
export type PublicLibraryVersion = { revision: string; updatedAt: string | null };

const apiErrorCodes = [
  "BAD_REQUEST", "VALIDATION_ERROR", "DICT_ENTRY_NOT_FOUND", "DICT_NOT_PUBLISHED", "CATEGORY_NOT_FOUND",
] as const;
export type DictionaryApiErrorCode = (typeof apiErrorCodes)[number] |
  "INVALID_INPUT" | "INVALID_RESPONSE" | "HTTP_ERROR" | "UNAVAILABLE";

export class DictionaryApiError extends Error {
  readonly code: DictionaryApiErrorCode;
  readonly status?: number;

  constructor(code: DictionaryApiErrorCode, status?: number) {
    super(`Dictionary API: ${code}`);
    this.name = "DictionaryApiError";
    this.code = code;
    this.status = status;
  }
}

function readOrigin(raw: string): string {
  const url = URL.parse(raw);
  if (!url || !["http:", "https:"].includes(url.protocol) ||
    !/^https?:\/\/[^/?#\\\s]+\/?$/i.test(raw) || raw !== raw.trim() ||
    url.username || url.password || url.pathname !== "/") {
    throw new Error("API_INTERNAL_ORIGIN must be a bare HTTP(S) origin without credentials");
  }
  return url.origin;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new DictionaryApiError("INVALID_RESPONSE");
  }
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  if (typeof value !== "string") throw new DictionaryApiError("INVALID_RESPONSE");
  return value;
}

function integer(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): T | undefined {
  return options.find((option) => option === value);
}

function listOf<T>(value: unknown, project: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new DictionaryApiError("INVALID_RESPONSE");
  return value.map(project);
}

function publicId(value: unknown): string {
  if (typeof value !== "string" || !objectId.test(value)) throw new DictionaryApiError("INVALID_RESPONSE");
  return value.toLowerCase();
}

function projectCategory(value: unknown): PublicCategory {
  const category = record(value);
  return { id: publicId(category._id), name: text(category.name), slug: text(category.slug) };
}

function managedMedia(value: unknown, origins: string[], pattern: RegExp): string | undefined {
  if (typeof value !== "string") return;
  const origin = origins.find((candidate) => value.startsWith(`${candidate}/`));
  const path = origin ? value.slice(origin.length) : value;
  if (pattern.test(path)) return path;
}

function projectEntry(value: unknown, origins: string[]): PublicDictionaryEntry {
  const entry = record(value);
  const usageExample = typeof entry.usageExample === "string" ? entry.usageExample : undefined;
  const notes = typeof entry.notes === "string" ? entry.notes : undefined;
  const difficulty = oneOf(entry.difficulty, difficulties);
  const videoPath = managedMedia(entry.videoUrl, origins, video);
  const posterPath = managedMedia(entry.thumbnailUrl, origins, picture);
  const imagePaths = Array.isArray(entry.imageUrls)
    ? entry.imageUrls.flatMap((image: unknown) => managedMedia(image, origins, picture) ?? [])
    : [];
  return {
    id: publicId(entry._id),
    word: text(entry.word),
    definition: text(entry.definition),
    category: projectCategory(entry.categoryId),
    tags: Array.isArray(entry.tags) ? entry.tags.filter((tag): tag is string => typeof tag === "string") : [],
    imagePaths,
    ...(usageExample === undefined ? {} : { usageExample }),
    ...(notes === undefined ? {} : { notes }),
    ...(difficulty === undefined ? {} : { difficulty }),
    ...(videoPath === undefined ? {} : { videoPath }),
    ...(posterPath === undefined ? {} : { posterPath }),
  };
}

function makeQuery({ categoryId, search, difficulty, sort, limit, skip }: DictionaryListQuery): URLSearchParams {
  if ((categoryId !== undefined && (typeof categoryId !== "string" || !objectId.test(categoryId))) ||
    (search !== undefined && (typeof search !== "string" || search.trim().length > 200)) ||
    (difficulty !== undefined && !oneOf(difficulty, difficulties)) ||
    (sort !== undefined && !oneOf(sort, sorts)) ||
    (limit !== undefined && !integer(limit, 1, 100)) ||
    (skip !== undefined && !integer(skip, 0, 100000))) throw new DictionaryApiError("INVALID_INPUT");

  const params = new URLSearchParams();
  if (categoryId !== undefined) params.set("categoryId", categoryId.toLowerCase());
  if (search !== undefined) params.set("search", search.trim());
  if (difficulty !== undefined) params.set("difficulty", difficulty);
  if (sort !== undefined) params.set("sort", sort);
  if (limit !== undefined) params.set("limit", String(limit));
  if (skip !== undefined) params.set("skip", String(skip));
  return params;
}

export function createPublicDictionaryClient(rawOrigin: string, request: typeof fetch = fetch, publicMediaOrigin?: string) {
  const origin = readOrigin(rawOrigin);
  const mediaOrigins = publicMediaOrigin ? [origin, readOrigin(publicMediaOrigin)] : [origin];
  const entry = (value: unknown) => projectEntry(value, mediaOrigins);

  async function get(path: string, params?: URLSearchParams): Promise<Record<string, unknown>> {
    const url = new URL(`/api/v1${path}`, origin);
    if (params) url.search = params.toString();
    let response: Response;
    try {
      response = await request(url, {
        method: "GET",
        headers: { accept: "application/json" },
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(2000),
      });
    } catch {
      throw new DictionaryApiError("UNAVAILABLE");
    }

    if (!response.ok) {
      let code: DictionaryApiErrorCode = "HTTP_ERROR";
      try {
        const body = record(await response.json());
        if (body.success === false) code = oneOf(record(body.error).code, apiErrorCodes) ?? code;
      } catch {
        // Non-API errors can be returned by the hosting layer.
      }
      throw new DictionaryApiError(code, response.status);
    }

    try {
      const body = record(await response.json());
      if (body.success === true) return body;
    } catch {
      // Keep the upstream body and parser details out of application errors.
    }
    throw new DictionaryApiError("INVALID_RESPONSE", response.status);
  }

  return {
    async list(query: DictionaryListQuery = {}): Promise<DictionaryPage> {
      const body = await get("/dictionary", makeQuery(query));
      const { total, limit, skip } = record(body.pagination);
      if (!integer(total, 0, Number.MAX_SAFE_INTEGER) || !integer(limit, 1, 100) || !integer(skip, 0, 100000)) {
        throw new DictionaryApiError("INVALID_RESPONSE");
      }
      return { entries: listOf(body.data, entry), pagination: { total, limit, skip } };
    },
    async popular(limit?: number): Promise<PublicDictionaryEntry[]> {
      return listOf((await get("/dictionary/popular", makeQuery({ limit }))).data, entry);
    },
    async detail(id: string): Promise<PublicDictionaryEntry> {
      if (typeof id !== "string" || !objectId.test(id)) throw new DictionaryApiError("INVALID_INPUT");
      return entry((await get(`/dictionary/${id.toLowerCase()}`)).data);
    },
    async categories(): Promise<PublicCategory[]> {
      return listOf((await get("/categories")).data, projectCategory);
    },
    async category(slug: string): Promise<PublicCategory> {
      if (typeof slug !== "string" || !categorySlug.test(slug)) throw new DictionaryApiError("INVALID_INPUT");
      return projectCategory((await get(`/categories/${slug}`)).data);
    },
    async libraryVersion(): Promise<PublicLibraryVersion> {
      const { revision, updatedAt } = record((await get("/library/version")).data);
      return { revision: text(revision), updatedAt: updatedAt === null ? null : text(updatedAt) };
    },
  };
}
