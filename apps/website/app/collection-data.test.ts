import assert from "node:assert/strict";
import test from "node:test";
import {
  collectionDiscoverPath,
  collectionPersonalHref,
  collectionSharedHref,
  appTitle,
} from "../lib/app-routes.ts";
import {
  collectionAvatar,
  decodeAvailablePersonalWords,
  decodeCollection,
  decodeCollections,
  decodeImportedCollection,
  decodePersonalWordDetail,
  decodePublicCollections,
  decodeSharedCollection,
  isShareCode,
  sharedCode,
  validatePersonalWord,
  validateReportForm,
} from "./(app)/app/tu-dien/bo-suu-tap/collection-data.ts";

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

test("decodes public discovery, shared preview, import, and personal word records", () => {
  const id = "51a110ca1d1c7000000000ff";
  const code = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
  assert.equal(isShareCode(code), true);
  assert.equal(isShareCode(code.toUpperCase()), false);
  assert.equal(sharedCode(`https://example.invalid${collectionSharedHref(code)}`), code);
  assert.equal(appTitle(collectionDiscoverPath, true), "Bộ sưu tập công khai");
  assert.equal(appTitle(collectionSharedHref(code), true), "Bộ được chia sẻ");
  assert.equal(appTitle(collectionPersonalHref(id), false), "Từ riêng đã có");

  const discovered = decodePublicCollections({
    items: [{ _id: id, name: "Giao tiếp", description: "Mô tả", shareCode: code, wordCount: 5 }],
    pagination: { page: 1, pages: 2, total: 12 },
  });
  assert.equal(discovered?.items[0]?.shareCode, code);
  assert.equal(discovered?.items[0]?.total, 5);
  assert.equal(discovered?.pages, 2);

  const shared = decodeSharedCollection({
    collection: { _id: id, name: "Giao tiếp", description: "Mô tả", wordCount: 1 },
    items: [{ _id: "51a110ca1d1c700000000001", word: "xin chào", definition: "Lời chào" }],
    pagination: { page: 1, pages: 1, total: 1 },
  });
  assert.equal(shared?.collection.name, "Giao tiếp");
  assert.equal(shared?.items[0]?.word, "xin chào");

  assert.deepEqual(decodeImportedCollection({ _id: id, alreadySaved: true }), { id, alreadySaved: true });

  const available = decodeAvailablePersonalWords({
    items: [{ _id: id, word: "sổ khám", definition: "Sổ ghi chú", usageExample: "Mang theo sổ" }],
    pagination: { page: 1, pages: 1, total: 1 },
  });
  assert.equal(available?.items[0]?.word, "sổ khám");

  const detail = decodePersonalWordDetail({
    _id: id,
    word: "quầy thuốc",
    definition: "Nơi mua thuốc",
    usageExample: "Ở tầng 1",
    notes: "Ghi nhớ",
    imageUrl: "data:image/png;base64,iVBORw0KGgoAAA==",
    videoUrl: "https://example.invalid/video.mp4",
  });
  assert.equal(detail?.videoUrl, "https://example.invalid/video.mp4");
  assert.equal(detail?.imageUrl, "data:image/png;base64,iVBORw0KGgoAAA==");
});

test("validates personal word and collection report forms strictly", () => {
  const emptyWord = validatePersonalWord({
    word: " ", definition: "", usageExample: "", notes: "", imageUrl: "", videoUrl: "http://insecure.invalid/v.mp4",
  });
  assert.equal(emptyWord.errors.word, "Nhập từ bạn muốn học.");
  assert.equal(emptyWord.errors.definition, "Thêm ý nghĩa để dễ ôn tập.");
  assert.equal(emptyWord.errors.videoUrl, "Nhập link bắt đầu bằng https://");

  const validWord = validatePersonalWord({
    word: " Xin chào ", definition: " Lời chào ", usageExample: " ", notes: "", imageUrl: "", videoUrl: "https://example.invalid/v.mp4",
  });
  assert.deepEqual(validWord.body, {
    word: "Xin chào", definition: "Lời chào", usageExample: "", notes: "", imageUrl: "", videoUrl: "https://example.invalid/v.mp4",
  });

  assert.equal(validateReportForm("", "").errors.category, "Chọn vấn đề cần kiểm tra.");
  assert.equal(validateReportForm("OTHER", "ngắn").errors.details, "Mô tả vấn đề bằng ít nhất 5 ký tự.");
  assert.deepEqual(validateReportForm("SPAM", " Quảng cáo ").body, { category: "SPAM", details: "Quảng cáo" });
});
