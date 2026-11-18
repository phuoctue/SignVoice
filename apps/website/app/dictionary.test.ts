import assert from "node:assert/strict";
import { test } from "node:test";
import { dictionaryHref, readDictionaryQuery, readPageCount } from "../lib/dictionary-query.ts";
import { publicDictionary } from "../lib/public-dictionary.ts";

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
