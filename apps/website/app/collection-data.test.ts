import assert from "node:assert/strict";
import test from "node:test";
import { collectionAvatar, decodeCollection, decodeCollections, sharedCode } from "./(app)/app/tu-dien/bo-suu-tap/collection-data.ts";

test("collection rows keep valid IDs and managed raster shapes only", () => {
  const id = "51a110ca1d1c7000000000ff";
  const avatar = "data:image/png;base64,iVBORw0KGgoAAA==";
  assert.equal(collectionAvatar(avatar), avatar);
  for (const value of [`${avatar}\n`, `${avatar}A`, "data:image/png;base64,AAAAAAAAAAAAA", "data:image/svg+xml;base64,AAAAAAAAAAAAAAAA"]) {
    assert.equal(collectionAvatar(value), undefined);
  }
  const result = decodeCollections({ items: [
    { _id: id, name: "<b>Bộ học</b>", wordCount: 3, avatarImage: avatar, thumbnailUrl: "https://external.invalid/remote.jpg" },
    { _id: `${id}\n`, name: "Invalid" },
  ] });
  assert.deepEqual(result?.items, [{
    id, name: "<b>Bộ học</b>", avatar, thumbnail: undefined, total: 3, review: 0, personal: 0, sharing: "",
  }]);
});

test("share links yield only the validated code", () => {
  const code = "a".repeat(32);
  assert.equal(sharedCode(code), code);
  assert.equal(sharedCode(`https://example.invalid/legacy-web#/collections/shared/${code}?source=share`), code);
  assert.equal(sharedCode(`/collections/shared/${code}`), code);
  for (const value of [`javascript:/collections/shared/${code}`, `/collections/shared/${code}/extra`, `/collections/shared/${code}0`]) {
    assert.equal(sharedCode(value), undefined);
  }
});

test("collection detail distinguishes personal words and preserves API pagination", () => {
  const id = "51a110ca1d1c7000000000ff";
  const item = "51a110ca1d1c7000000000fe";
  const page = decodeCollection({
    collection: { _id: id, name: "Bộ học", wordCount: 3, personalWordCount: 1 },
    items: [{ _id: item, word: "Từ riêng", isPersonal: true, inCollection: true, personalNote: "Của tôi" }],
    summary: { review: 2 },
    pagination: { page: 2, pages: 3, total: 27 },
  });
  assert.equal(page?.collection.libraryCount, 2);
  assert.equal(page?.collection.review, 2);
  assert.equal(page?.page, 2);
  assert.equal(page?.items[0]?.personal, true);
  assert.equal(page?.items[0]?.inCollection, true);
  assert.equal(page?.items[0]?.personalNote, "Của tôi");
  assert.equal(decodeCollection({ collection: { _id: id, name: "Bộ học" }, items: [{ _id: "invalid" }] }), undefined);
});
