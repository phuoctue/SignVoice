import assert from "node:assert/strict";
import { test } from "node:test";
import { dictionaryHref, entryDescription, readDictionaryQuery, readPageCount } from "../lib/dictionary-query.ts";
import { loadLandingDictionary, publicDictionary } from "../lib/public-dictionary.ts";

test("normalizes public query values and preserves filters across pages", () => {
  const query = readDictionaryQuery({ search: "  xin chào  ", sort: "word_desc",
    categoryId: "0123456789ABCDEF01234567", page: "2" });
  assert.deepEqual(query, { search: "xin chào", sort: "word_desc",
    categoryId: "0123456789abcdef01234567", page: 2 });
  assert.equal(dictionaryHref(query), "/tu-dien?search=xin+ch%C3%A0o&categoryId=0123456789abcdef01234567&sort=word_desc&page=2");
  assert.deepEqual(readDictionaryQuery({ search: ["a", "b"], categoryId: "!", sort: "unknown", page: "1e99" }), { page: 1 });
  assert.equal(readDictionaryQuery({ search: "a".repeat(201) }).search?.length, 200);
  assert.equal(dictionaryHref(readDictionaryQuery({ search: " ", page: "1" })), "/tu-dien");
  assert.equal(readPageCount({ total: 100_021, limit: 20, skip: 0 }), 5001);
});

test("uses the shared client with anonymous, no-store loopback prefetch", async () => {
  const id = "0123456789abcdef01234567";
  const client = publicDictionary("http://127.0.0.1:3001", async (input, init) => {
    assert.equal(String(input), `http://127.0.0.1:3001/api/v1/dictionary/${id}`);
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "error");
    assert.deepEqual([...new Headers(init.headers)], [
      ["accept", "application/json"], ["x-signvoice-prefetch", "1"],
    ]);
    return Response.json({ success: true, data: {
      _id: id, word: "Xin chào", definition: "Lời chào", notes: "Hướng bàn tay ra ngoài.",
      categoryId: { _id: id, name: "Giao tiếp", slug: "giao-tiep" }, videoUrl: "https://elsewhere.test/video.mp4",
    } });
  });
  const entry = await client.detail(id);
  assert.equal(entry.notes, "Hướng bàn tay ra ngoài.");
  assert.equal(entry.videoPath, undefined);
  assert.throws(() => publicDictionary("http://elsewhere.test"), /loopback/);
});

test("uses an HTTPS upstream without forwarding credentials or loopback prefetch", async () => {
  const client = publicDictionary("https://backend.test", async (input, init) => {
    assert.equal(String(input), "https://backend.test/api/v1/dictionary/popular");
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "error");
    assert.deepEqual([...new Headers(init.headers)], [["accept", "application/json"]]);
    return Response.json({ success: true, data: [] });
  });
  assert.deepEqual(await client.popular(), []);
  assert.throws(() => publicDictionary("https://admin:secret@backend.test"), /credentials/);
});

test("replaces dataset boilerplate definitions with a neutral public description", () => {
  const category = { id: "1123456789abcdef01234567", name: "Giao tiếp và câu hỏi", slug: "giao-tiep" };
  assert.equal(
    entryDescription({ definition: "Mẫu ký hiệu tham khảo cho “xin chào”, theo nhãn trong dataset nguồn.", category, videoPath: "/sign-media/a.mp4" }),
    "Xem video ký hiệu",
  );
  assert.equal(
    entryDescription({ definition: "Mẫu ký hiệu tham khảo cho \"cảm ơn\", theo nhãn trong dataset nguồn.", category }),
    "Giao tiếp và câu hỏi",
  );
  assert.equal(
    entryDescription({ definition: "  Lời chào khi gặp nhau.  ", category, videoPath: "/sign-media/a.mp4" }),
    "Lời chào khi gặp nhau.",
  );
});

test("pins friendly landing samples, falls back to popular, and preserves outage null", async () => {
  const category = { id: "1123456789abcdef01234567", name: "Giao tiếp", slug: "giao-tiep" };
  const makeEntry = (id: string, word: string) => ({
    id, word, definition: `Mẫu ký hiệu tham khảo cho “${word}”, theo nhãn trong dataset nguồn.`,
    category, tags: [], imagePaths: [], videoPath: `/sign-media/${id}.mp4`,
  });
  const bySearch: Record<string, ReturnType<typeof makeEntry>[]> = {
    "xin chào": [makeEntry("01", "bra-xin"), makeEntry("02", "xin chào")],
    "cảm ơn": [makeEntry("03", "cảm ơn")],
    "tạm biệt": [],
    "gia đình": [makeEntry("04", "ngày gia đình")],
  };
  const fakeClient = {
    async list({ search }: { search?: string } = {}) {
      const entries = search ? (bySearch[search] ?? []) : [];
      return { entries, pagination: { total: 3424, limit: 5, skip: 0 } };
    },
    async categories() {
      return Array.from({ length: 19 }, (_, index) => ({ ...category, id: String(index) }));
    },
    async popular() {
      return [makeEntry("02", "xin chào"), makeEntry("05", "học tập"), makeEntry("06", "bạn bè")];
    },
  } as unknown as ReturnType<typeof publicDictionary>;

  const result = await loadLandingDictionary(fakeClient);
  assert.equal(result.total, 3424);
  assert.equal(result.topics, 19);
  assert.equal(result.greeting?.word, "xin chào");
  assert.deepEqual(result.samples?.map((entry) => entry.word), ["xin chào", "cảm ơn", "học tập"]);

  let outagePopularCalled = false;
  const outageClient = {
    list: async () => { throw new Error("down"); },
    categories: async () => { throw new Error("down"); },
    popular: async () => { outagePopularCalled = true; throw new Error("down"); },
  } as unknown as ReturnType<typeof publicDictionary>;
  const outage = await loadLandingDictionary(outageClient);
  assert.equal(outage.samples, null);
  assert.equal(outage.total, undefined);
  assert.equal(outage.topics, undefined);
  assert.equal(outagePopularCalled, false, "Outage should not start secondary fallback phases");
});
