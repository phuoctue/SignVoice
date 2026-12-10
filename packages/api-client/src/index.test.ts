import assert from "node:assert/strict";
import { test } from "node:test";
import { createPublicDictionaryClient, DictionaryApiError } from "./index.ts";

const origin = "https://api.signvoice.example";
const id = "0123456789abcdef01234567";
const managedVideo = `/sign-media/${"a".repeat(64)}-2.mp4`;
const managedPoster = `/sign-media/${"a".repeat(64)}.jpg`;
const category = {
  _id: id,
  name: "Chào hỏi",
  slug: "chao-hoi",
  icon: "👋",
  status: "ACTIVE",
  mutationVersion: 1,
};
const entry = {
  _id: id,
  word: "Xin chào",
  definition: "Lời chào thông dụng",
  usageExample: "Xin chào bạn",
  difficulty: "BEGINNER",
  tags: ["giao tiếp"],
  categoryId: category,
  videoUrl: origin + managedVideo,
  thumbnailUrl: managedPoster,
  imageUrls: [managedPoster, "https://private.example/other.jpg", "/user-media/avatars/file.jpg"],
  thumbnailDataUrl: "data:image/jpeg;base64,private",
  createdBy: { displayName: "Private" },
  notes: "Giữ lòng bàn tay hướng ra ngoài.",
  internal: true,
};
const publicCategory = { id, name: category.name, slug: category.slug };
test("projects optional English meanings and rejects malformed metadata", async () => {
  const meaningEn = {text: "Hello", source: "EDITOR", status: "APPROVED", updatedAt: "2026-12-10T00:00:00.000Z"};
  for (const raw of [meaningEn, {...meaningEn, text: "<script>bad</script>"}, {...meaningEn, status: "INVALID"}, null]) {
    const client = createPublicDictionaryClient(origin, async () => Response.json({success: true, data: {...entry, meaningEn: raw}}));
    assert.deepEqual((await client.detail(id)).meaningEn, raw === meaningEn ? meaningEn : undefined);
  }
});
const publicEntry = {
  id,
  word: entry.word,
  definition: entry.definition,
  usageExample: entry.usageExample,
  notes: entry.notes,
  difficulty: "BEGINNER",
  tags: entry.tags,
  category: publicCategory,
  videoPath: managedVideo,
  posterPath: managedPoster,
  imagePaths: [managedPoster],
};

test("uses exactly the six anonymous GET contracts and projects only approved fields", async () => {
  const routes = new Map<string, unknown>([
    ["/dictionary", { data: [entry], pagination: { total: 1, limit: 20, skip: 0, internal: true } }],
    ["/dictionary/popular", { data: [entry] }],
    [`/dictionary/${id}`, { data: entry }],
    ["/categories", { data: [category] }],
    ["/categories/chao-hoi", { data: category }],
    ["/library/version", { data: { revision: "initial", updatedAt: null, internal: true } }],
  ]);
  const seen: string[] = [];
  const client = createPublicDictionaryClient(origin, async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, origin);
    assert.equal(init?.method, "GET");
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal instanceof AbortSignal);
    assert.deepEqual(new Headers(init.headers), new Headers({ accept: "application/json" }));
    const route = url.pathname.slice("/api/v1".length);
    assert.ok(routes.has(route));
    assert.ok(url.pathname.startsWith("/api/v1/"));
    seen.push(route + url.search);
    return Response.json({ success: true, ...(routes.get(route) as object) });
  });

  assert.deepEqual(await client.list({
    categoryId: id.toUpperCase(), search: "  Xin chào  ", sort: "word_asc",
    difficulty: "BEGINNER", limit: 100, skip: 100000,
  }), { entries: [publicEntry], pagination: { total: 1, limit: 20, skip: 0 } });
  assert.deepEqual(await client.popular(), [publicEntry]);
  assert.deepEqual(await client.detail(id.toUpperCase()), publicEntry);
  assert.deepEqual(await client.categories(), [publicCategory]);
  assert.deepEqual(await client.category("chao-hoi"), publicCategory);
  assert.deepEqual(await client.libraryVersion(), { revision: "initial", updatedAt: null });
  assert.deepEqual(seen, [
    `/dictionary?categoryId=${id}&search=Xin+ch%C3%A0o&difficulty=BEGINNER&sort=word_asc&limit=100&skip=100000`,
    "/dictionary/popular", `/dictionary/${id}`, "/categories", "/categories/chao-hoi", "/library/version",
  ]);
});

test("drops unreviewed media, accepts optional display fields, and preserves an empty page", async () => {
  const responses = [
    { success: true, data: { _id: id, word: "Chào", definition: "Lời chào", categoryId: category, videoUrl: "//external.example/video.mp4" } },
    { success: true, data: [], pagination: { total: 0, limit: 20, skip: 0 } },
  ];
  const client = createPublicDictionaryClient(origin, async () => Response.json(responses.shift()));
  assert.deepEqual(await client.detail(id), {
    id, word: "Chào", definition: "Lời chào", category: publicCategory, imagePaths: [], tags: [],
  });
  assert.deepEqual(await client.list(), { entries: [], pagination: { total: 0, limit: 20, skip: 0 } });
});

test("rewrites managed video, poster, and images from stored HTTP origins to same-origin paths", async () => {
  for (const storedOrigin of ["http://localhost:3002", "http://127.0.0.1:3002", "https://signvoice.id.vn", ""]) {
    const client = createPublicDictionaryClient(origin, async () => Response.json({
      success: true,
      data: { ...entry, videoUrl: storedOrigin + managedVideo, thumbnailUrl: storedOrigin + managedPoster,
        imageUrls: [storedOrigin + managedPoster] },
    }));
    assert.deepEqual(await client.detail(id), publicEntry, storedOrigin);
  }
});

test("rejects media outside the exact managed path and unsafe URL syntax", async () => {
  for (const value of [
    "javascript:alert(1)", `javascript:${managedVideo}`, "https://external.example/video.mp4",
    `http://[bad-host]${managedVideo}`, `https://external.example/other/..${managedVideo}`,
    `https://external.example${managedVideo}?`, `${managedVideo}#`,
  ]) {
    const client = createPublicDictionaryClient(origin, async () => Response.json({
      success: true, data: { ...entry, videoUrl: value },
    }));
    assert.equal((await client.detail(id)).videoPath, undefined, value);
  }
});

test("validates inputs and reports typed failures without including raw upstream data", async () => {
  let calls = 0;
  const client = createPublicDictionaryClient(origin, async () => {
    calls++;
    if (calls === 1) return Response.json({ success: false, error: { code: "DICT_ENTRY_NOT_FOUND", message: "private payload" } }, { status: 404 });
    if (calls === 2) return Response.json({ success: true, data: { _id: id, word: 1 } });
    throw new Error("private origin details");
  });
  for (const input of ["", "https://name:password@example.com", "https://example.com/api/v1", "ftp://example.com", "https://example.com/?"]) {
    assert.throws(() => createPublicDictionaryClient(input), /API_INTERNAL_ORIGIN/);
  }
  await assert.rejects(client.detail("../categories"), { code: "INVALID_INPUT" });
  await assert.rejects(client.category(".."), { code: "INVALID_INPUT" });
  await assert.rejects(client.popular(101), { code: "INVALID_INPUT" });
  await assert.rejects(client.list({ skip: 100001 }), { code: "INVALID_INPUT" });
  assert.equal(calls, 0);
  await assert.rejects(client.detail(id), (error) => error instanceof DictionaryApiError &&
    error.status === 404 && error.code === "DICT_ENTRY_NOT_FOUND" && !error.message.includes("private"));
  await assert.rejects(client.detail(id), { code: "INVALID_RESPONSE" });
  await assert.rejects(client.detail(id), { code: "UNAVAILABLE" });
});
