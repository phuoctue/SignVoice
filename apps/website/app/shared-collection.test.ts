import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { authUrl, safeReturn } from "../lib/auth-rules.ts";
import { collectionSharedHref } from "../lib/app-routes.ts";
import { readSharedCollection } from "./bo-suu-tap/chia-se/[code]/shared-data.ts";

const code = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const id = "0123456789abcdef01234567";
const media = `/sign-media/${"b".repeat(64)}.jpg`;
const browserFetch = globalThis.fetch;
const calls: { url: string; init: RequestInit }[] = [];

function answer(status: number, body: unknown) {
  calls.length = 0;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
}

const read = (value = code, page = 1) => readSharedCollection(value, page, new AbortController().signal);
const payload = (collection: object, items: unknown[] = []) => ({ success: true, data: {
  collection: { _id: id, name: "Gia đình", description: "Mô tả", ...collection }, items, pagination: { page: 1, pages: 1, total: items.length },
} });

afterEach(() => { globalThis.fetch = browserFetch; });

test("reads the public endpoint without credentials", async () => {
  answer(200, payload({}));
  const result = await read(code, 2);
  assert.equal(result.data?.collection.name, "Gia đình");
  assert.equal(calls[0].url, `/api/v1/shared-collections/${code}?page=2`);
  assert.equal(calls[0].init.credentials, "omit");
  assert.equal(calls[0].init.redirect, "error");
  assert.equal(new Headers(calls[0].init.headers).has("authorization"), false);
});

test("never calls the API for a value that is not a share code", async () => {
  answer(200, payload({}));
  for (const value of ["", code.toUpperCase(), `${code}0`, code.slice(1), `${code}\n`, `../${code.slice(3)}`, `${"%61".repeat(10)}aa`, id]) {
    assert.deepEqual(await read(value), { problem: "gone" }, value);
  }
  assert.equal(calls.length, 0);
});

test("keeps only managed media and text from the answer", async () => {
  answer(200, payload({ avatarImage: "https://external.invalid/a.png", userId: "owner", shareCode: code }, [
    { _id: id, word: "Mẹ", definition: "Người sinh ra mình.", thumbnailUrl: "https://external.invalid/x.jpg", videoUrl: "javascript:alert(1)",
      imageUrls: [media, "data:image/png;base64,AAAA", "//external.invalid/y.jpg"], ownerEmail: "owner@example.invalid" },
    { _id: "not-an-id", word: "Bỏ qua" },
  ]));
  const { data } = await read();
  assert.ok(data);
  assert.equal(data.collection.avatar, undefined);
  assert.equal(data.items.length, 1);
  assert.deepEqual(data.items[0].imagePaths, [media]);
  assert.equal(data.items[0].videoPath, undefined);
  assert.equal(data.items[0].posterPath, undefined);
  assert.ok(!JSON.stringify(data).includes("external.invalid"));
  assert.equal(Object.hasOwn(data.collection, 'userId'), false);
  assert.equal(Object.hasOwn(data.collection, 'ownerId'), false);
  assert.equal(Object.hasOwn(data.items[0], 'ownerEmail'), false);
});

test("separates a withdrawn link, a limited client and a failed read", async () => {
  for (const [status, body, problem] of [
    [404, { success: false }, "gone"], [429, { success: false }, "busy"], [500, { success: false }, "failed"],
    [200, "<html>", "failed"], [200, { success: false, data: payload({}).data }, "failed"], [200, payload({ name: 1 }), "failed"],
  ] as const) {
    answer(status, body);
    assert.deepEqual(await read(), { problem }, String(status));
  }
  globalThis.fetch = (async () => { throw new TypeError("offline"); }) as typeof fetch;
  assert.deepEqual(await read(), { problem: "failed" });
});

test("sign-in returns to the same collection inside the app", () => {
  const target = collectionSharedHref(code);
  assert.equal(safeReturn(target), target);
  assert.equal(authUrl("login", target), `/dang-nhap?${new URLSearchParams({ returnTo: target })}`);
  for (const value of [collectionSharedHref(`${code}0`), collectionSharedHref(code.toUpperCase()), `/bo-suu-tap/chia-se/${code}`, `${target}/x`, `${target}?x=1`]) {
    assert.equal(safeReturn(value), undefined, value);
  }
});
