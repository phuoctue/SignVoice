import assert from "node:assert/strict";
import { test } from "node:test";
import { avatarSizeAllowed, isSameOriginCollectionMedia, readAvatarDimensions } from "./(app)/app/quan-tri/quan-tri-data.ts";

function png(width: number, height: number) {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
}

test("png header size decides whether an avatar may be decoded", () => {
  assert.deepEqual(readAvatarDimensions(png(168, 168)), { width: 168, height: 168 });
  assert.equal(avatarSizeAllowed(png(512, 512)), true);
  assert.equal(avatarSizeAllowed(png(60000, 60000)), false);
  assert.equal(avatarSizeAllowed(new Uint8Array(40)), false);
});

test("jpeg header size is read from the frame marker", () => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0x01, 0x00, 0x02, 0x00, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  assert.deepEqual(readAvatarDimensions(bytes), { width: 512, height: 256 });
});

test("same-origin avatar urls reject traversal", () => {
  assert.equal(isSameOriginCollectionMedia("/user-media/abc/a.png"), true);
  assert.equal(isSameOriginCollectionMedia("/user-media/../api/v1/x"), false);
  assert.equal(isSameOriginCollectionMedia("/user-media/%2e%2e/api"), false);
  assert.equal(isSameOriginCollectionMedia("/sign-media/a%5Cb"), false);
});
