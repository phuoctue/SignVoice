import assert from "node:assert/strict";
import { test } from "node:test";
import { dictionaryHref, entryDescription, readDictionaryQuery, readPageCount, splitEntryNotes } from "../lib/dictionary-query.ts";
import { loadCatalogDefaultPage, loadLandingDictionary, publicDictionary } from "../lib/public-dictionary.ts";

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

test("derives distinct real context lines and strips boilerplate definitions", () => {
  const category = { id: "1123456789abcdef01234567", name: "Giao tiếp và câu hỏi", slug: "giao-tiep" };
  assert.equal(
    entryDescription({
      definition: "Mẫu ký hiệu tham khảo cho “xin chào”, theo nhãn trong dataset nguồn.",
      category,
      notes: "Cụm hiển thị dùng chung mẫu “chào”.",
      videoPath: "/sign-media/a.mp4",
      imagePaths: ["/sign-media/a-1.jpg", "/sign-media/a-2.jpg"],
    }),
    "Giao tiếp và câu hỏi · Dùng chung mẫu “chào”",
  );
  assert.equal(
    entryDescription({
      definition: "Mẫu ký hiệu tham khảo cho \"cảm ơn\", theo nhãn trong dataset nguồn.",
      category,
      tags: ["svlib:def", "mau-tham-khao", "cám ơn"],
      videoPath: "/sign-media/b.mp4",
    }),
    "Giao tiếp và câu hỏi · Cách gọi khác: cám ơn",
  );
  assert.equal(
    entryDescription({
      definition: "Mẫu ký hiệu tham khảo cho “tạm biệt”, theo nhãn trong dataset nguồn.",
      category,
      videoPath: "/sign-media/c.mp4",
      imagePaths: ["/sign-media/c-1.jpg", "/sign-media/c-2.jpg", "/sign-media/c-3.jpg"],
    }),
    "Giao tiếp và câu hỏi · Video mẫu và 3 ảnh",
  );
  assert.equal(
    entryDescription({ definition: "  Lời chào khi gặp nhau.  ", category, videoPath: "/sign-media/a.mp4" }),
    "Lời chào khi gặp nhau.",
  );
});

test("separates technical metadata from human guidance and strips localhost origins", () => {
  const realNotes =
    "Nguồn: namwu/ViSignLanguage-Video (https://huggingface.co/datasets/namwu/ViSignLanguage-Video); giấy phép cc-by-4.0. " +
    "Văn bản giấy phép: http://localhost:3002/sign-media/license/cc-by-4.0. " +
    "Video bỏ âm thanh, chuyển H.264; 5 ảnh theo thứ tự thời gian. " +
    "Nhãn theo nguồn; chưa xác nhận chuyên gia về nghĩa và phương ngữ. " +
    "Cụm hiển thị dùng chung mẫu “chào”. " +
    "SHA256 gốc: 6690a50bdcf2c053b80271bbaaac45092777548d1dc8bfa20215bfaf4bda7c54.";

  const split = splitEntryNotes(realNotes);
  assert.equal(split.guidance, "Cụm hiển thị dùng chung mẫu “chào”.");
  assert.ok(split.technical?.includes("SHA256 gốc: 6690a50bdcf2c053b80271bbaaac45092777548d1dc8bfa20215bfaf4bda7c54."));
  assert.doesNotMatch(split.technical ?? "", /localhost|127\.0\.0\.1/);
  assert.doesNotMatch(split.guidance ?? "", /localhost|SHA256|Nguồn:/);
  assert.deepEqual(split.licensePaths, ["/sign-media/license/cc-by-4.0"]);

  const manual = splitEntryNotes("Giữ lòng bàn tay hướng ra ngoài.");
  assert.equal(manual.guidance, "Giữ lòng bàn tay hướng ra ngoài.");
  assert.equal(manual.technical, undefined);
  assert.deepEqual(manual.licensePaths, []);
});

test("pins friendly landing samples, falls back to popular, and preserves outage null", async () => {
  const category = { id: "1123456789abcdef01234567", name: "Giao tiếp", slug: "giao-tiep" };
  const makeEntry = (id: string, word: string) => ({
    id, word, definition: `Mẫu ký hiệu tham khảo cho “${word}”, theo nhãn trong dataset nguồn.`,
    category, tags: [], imagePaths: [] as string[], videoPath: `/sign-media/${id}.mp4`,
  });
  const bySearch: Record<string, ReturnType<typeof makeEntry>[]> = {
    "xin chào": [makeEntry("01", "bra-xin"), makeEntry("02", "xin chào")],
    "cảm ơn": [makeEntry("03", "cảm ơn")],
    "tạm biệt": [],
    "gia đình": [makeEntry("04", "ngày gia đình")],
    "chào mừng": [{ ...makeEntry("07", "chào mừng"), imagePaths: ["/sign-media/07-3.jpg"] }],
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
  assert.equal(result.observe?.word, "chào mừng");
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

test("default catalog order places curated everyday words before alphabetical entries with no page duplicates or gaps", async () => {
  const comm = { id: "1123456789abcdef01234567", name: "Giao tiếp", slug: "giao-tiep" };
  const food = { id: "2123456789abcdef01234567", name: "Ăn uống", slug: "an-uong" };
  const makeEntry = (id: string, word: string, category = comm) => ({
    id, word, definition: "Định nghĩa", category, tags: [], imagePaths: [],
  });
  const vi = new Intl.Collator("vi", { sensitivity: "variant", numeric: true });

  // Includes early-alphabet starter words ("ăn", "bạn thân", "cảm ơn") inside the alphabetical window.
  const dataset = [
    makeEntry("e01", "ám ảnh"),
    makeEntry("e02", "ăn", food),
    makeEntry("e03", "bạn thân"),
    makeEntry("e04", "bình yên"),
    makeEntry("e05", "cảm ơn"),
    makeEntry("e06", "dễ hiểu"),
    makeEntry("e07", "học tập"),
    makeEntry("e08", "tạm biệt"),
    makeEntry("e09", "ức chế"),
    makeEntry("e10", "xin chào"),
  ].sort((a, b) => vi.compare(a.word, b.word));

  const fakeClient = {
    async list({ categoryId, search, sort, limit = 20, skip = 0 }: {
      categoryId?: string; search?: string; sort?: string; limit?: number; skip?: number;
    } = {}) {
      const scoped = categoryId ? dataset.filter((entry) => entry.category.id === categoryId) : dataset;
      if (search) {
        const matches = scoped.filter((entry) => entry.word.toLocaleLowerCase("vi").includes(search));
        return { entries: matches.slice(0, limit), pagination: { total: matches.length, limit, skip } };
      }
      assert.equal(sort, "word_asc");
      return { entries: scoped.slice(skip, skip + limit), pagination: { total: scoped.length, limit, skip } };
    },
  } as unknown as ReturnType<typeof publicDictionary>;

  // Across all pages (pageSize = 3), every entry appears exactly once with starters first.
  const collected: string[] = [];
  for (let page = 1; page <= 5; page++) {
    const res = await loadCatalogDefaultPage(fakeClient, { page, pageSize: 3, useCache: false });
    collected.push(...res.entries.map((entry) => entry.word));
  }
  assert.deepEqual(collected, [
    "xin chào", "cảm ơn", "tạm biệt",
    "bạn thân", "ăn", "học tập",
    "ám ảnh", "bình yên", "dễ hiểu",
    "ức chế",
  ]);
  assert.equal(new Set(collected).size, dataset.length);

  // Also exercise deep paging (k + pageSize + S > 100) with early-alphabet overlapping starters.
  const largeDataset = [
    ...Array.from({ length: 120 }, (_, i) => makeEntry(`g${String(i).padStart(3, "0")}`, `mục ${String(i).padStart(3, "0")}`)),
    makeEntry("s1", "ăn", food),
    makeEntry("s2", "bạn thân"),
    makeEntry("s3", "cảm ơn"),
    makeEntry("s4", "xin chào"),
  ].sort((a, b) => vi.compare(a.word, b.word));

  const largeClient = {
    async list({ search, sort, limit = 20, skip = 0 }: {
      search?: string; sort?: string; limit?: number; skip?: number;
    } = {}) {
      if (search) {
        const matches = largeDataset.filter((entry) => entry.word.toLocaleLowerCase("vi").includes(search));
        return { entries: matches.slice(0, limit), pagination: { total: matches.length, limit, skip } };
      }
      assert.equal(sort, "word_asc");
      return { entries: largeDataset.slice(skip, skip + limit), pagination: { total: largeDataset.length, limit, skip } };
    },
  } as unknown as ReturnType<typeof publicDictionary>;

  const largeCollected: string[] = [];
  for (let page = 1; page <= 8; page++) {
    const res = await loadCatalogDefaultPage(largeClient, { page, pageSize: 20, useCache: false });
    largeCollected.push(...res.entries.map((entry) => entry.word));
  }
  assert.equal(largeCollected.length, largeDataset.length);
  assert.equal(new Set(largeCollected).size, largeDataset.length);
  assert.deepEqual(largeCollected.slice(0, 4), ["xin chào", "cảm ơn", "bạn thân", "ăn"]);

  // Global starter cache is reused across category filters (0 extra starter searches on category switch).
  let searchCalls = 0;
  const cachedClient = {
    async list({ categoryId, search, limit = 20, skip = 0 }: {
      categoryId?: string; search?: string; limit?: number; skip?: number;
    } = {}) {
      if (search) searchCalls++;
      const scoped = categoryId ? dataset.filter((entry) => entry.category.id === categoryId) : dataset;
      if (search) {
        const matches = scoped.filter((entry) => entry.word.toLocaleLowerCase("vi").includes(search));
        return { entries: matches.slice(0, limit), pagination: { total: matches.length, limit, skip } };
      }
      return { entries: scoped.slice(skip, skip + limit), pagination: { total: scoped.length, limit, skip } };
    },
  } as unknown as ReturnType<typeof publicDictionary>;

  await Promise.all([
    loadCatalogDefaultPage(cachedClient, { page: 1, pageSize: 20, useCache: true }),
    loadCatalogDefaultPage(cachedClient, { page: 1, pageSize: 20, useCache: true }),
  ]);
  const callsAfterFirstLoad = searchCalls;
  assert.equal(callsAfterFirstLoad, 20, "concurrent initial hits must deduplicate to one starter resolution");
  const foodPage = await loadCatalogDefaultPage(cachedClient, { categoryId: food.id, page: 1, pageSize: 20, useCache: true });
  assert.equal(searchCalls, callsAfterFirstLoad, "category filter must reuse cached global starters");
  assert.deepEqual(foodPage.entries.map((entry) => entry.word), ["ăn"]);

  const outageClient = {
    list: async () => { throw new Error("down"); },
  } as unknown as ReturnType<typeof publicDictionary>;
  await assert.rejects(() => loadCatalogDefaultPage(outageClient, { page: 1, pageSize: 20, useCache: false }));
});
