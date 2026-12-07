import assert from "node:assert/strict";
import { test } from "node:test";
import {
  avatarImageFailed, avatarImageOnline, avatarImageRetried, avatarRetryDelay, avatarRetryDelays, forAvatarSrc, freshAvatarImage,
} from "../lib/avatar-image-state.ts";
import { createEquipmentStore, equipmentRetryDelays, type EquippedItem } from "../lib/reward-equipment-store.ts";

const picture = (avatarKey: string): EquippedItem => ({ kind: "AVATAR_PICTURE", name: "Ảnh", icon: "", frameStyle: "", avatarKey });
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("a failed avatar image is a temporary state: it retries by itself and ends with a new src", () => {
  let state = avatarImageFailed(freshAvatarImage("/avatars/avatar-03.svg"));
  assert.equal(state.failed, true);
  assert.equal(avatarRetryDelay(state), avatarRetryDelays[0]);
  state = avatarImageRetried(state);
  assert.equal(state.failed, false, "the image is shown again for the retry");
  assert.equal(state.attempt, 1);
  for (let try_ = 1; try_ < avatarRetryDelays.length; try_++) state = avatarImageRetried(avatarImageFailed(state));
  state = avatarImageFailed(state);
  state = avatarImageRetried(state);
  state = avatarImageFailed(state);
  assert.equal(avatarRetryDelay(state), undefined, "the budget ends, the fallback stays only for this src");
  assert.equal(forAvatarSrc(state, "/avatars/avatar-04.svg").failed, false, "another src starts clean");
  assert.deepEqual(forAvatarSrc(state, "/avatars/avatar-04.svg"), freshAvatarImage("/avatars/avatar-04.svg"));
  assert.equal(avatarImageOnline(state).failed, false, "coming back online gives the picture another chance");
  assert.equal(avatarImageOnline(state).attempt, 0);
});

test("a src that did not fail is untouched by a stale failure of another src", () => {
  const failed = avatarImageFailed(freshAvatarImage("/user-media/avatars/a/x.png"));
  assert.equal(forAvatarSrc(failed, "/user-media/avatars/a/y.png").failed, false);
  assert.equal(forAvatarSrc(failed, "/user-media/avatars/a/x.png").failed, true);
});

test("a failed equipment read keeps the picture instead of falling back to the initial", async () => {
  const store = createEquipmentStore();
  const reads: Array<() => Promise<EquippedItem[]>> = [async () => [picture("avatar-05")], async () => { throw new Error("cold start"); }];
  const load = () => (reads.shift() as () => Promise<EquippedItem[]>)();
  store.refresh("u1", load);
  await settle();
  assert.equal(store.read("u1").data?.[0].avatarKey, "avatar-05");
  store.refresh("u1", load, true);
  await settle();
  assert.equal(store.read("u1").failed, true);
  assert.equal(store.read("u1").data?.[0].avatarKey, "avatar-05", "the last good answer survives the failure");
});

test("a new mount paints the cached picture at once and shares the read", async () => {
  const store = createEquipmentStore();
  let calls = 0;
  const load = async () => { calls++; return [picture("avatar-07")]; };
  store.refresh("u1", load);
  store.refresh("u1", load);
  await settle();
  assert.equal(calls, 1, "header and profile share one read");
  assert.equal(store.read("u1").data?.[0].avatarKey, "avatar-07", "a later mount starts with data, not undefined");
  store.refresh("u1", load);
  assert.equal(calls, 1, "a fresh answer is not read again on every mount");
  assert.equal(store.read("u2").data, undefined, "another account never sees this picture");
});

test("equipping while a read runs re-reads once so the old answer cannot win", async () => {
  const store = createEquipmentStore();
  let release!: () => void;
  const answers = [() => new Promise<EquippedItem[]>((resolve) => { release = () => resolve([picture("avatar-01")]); }), async () => [picture("avatar-02")]];
  const load = () => (answers.shift() as () => Promise<EquippedItem[]>)();
  store.refresh("u1", load);
  store.refresh("u1", load, true);
  release();
  await settle();
  await settle();
  assert.equal(store.read("u1").data?.[0].avatarKey, "avatar-02");
});

test("retries after a failure are bounded and need a subscriber", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const store = createEquipmentStore();
  let calls = 0;
  const load = async (): Promise<EquippedItem[]> => { calls++; throw new Error("429"); };
  const stop = store.subscribe("u1", () => {});
  store.refresh("u1", load);
  await settle();
  for (const delay of equipmentRetryDelays) { t.mock.timers.tick(delay); await settle(); }
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(calls, 1 + equipmentRetryDelays.length);
  stop();
  const quiet = createEquipmentStore();
  let quietCalls = 0;
  quiet.refresh("u1", async () => { quietCalls++; throw new Error("x"); });
  await settle();
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(quietCalls, 1, "nobody is watching, so no retry timer runs");
});
