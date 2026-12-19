import assert from "node:assert/strict";
import { test } from "node:test";
import {
  onboardingEvent,
  onboardingKey,
  markNewAccount,
  needsOnboarding,
  finishOnboarding,
  pickStarterTopic,
  requestOpenOnboarding,
  resolveFirstRunNextAction,
  resolveHomeReviewMode,
} from "../lib/first-run.ts";
import { requestAuth } from "../lib/auth-api.ts";
import {
  avatarAssetUrl,
  badgeAssetUrl,
  DAILY_GOAL_OPTIONS,
  FIRST_RUN_STEPS,
  frameAssetUrl,
  REWARD_LADDER,
} from "../components/first-run-data.ts";
const memory = () => { const values = new Map<string, string>(); return { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v); } }; };
test("V82B: only confirmed new accounts opt in; returning and other accounts stay untouched", () => {
  const store = memory();
  assert.equal(needsOnboarding(store, "returning"), false);
  markNewAccount(store, { _id: "new", isGuest: false });
  assert.equal(needsOnboarding(store, "new"), true);
  assert.equal(needsOnboarding(store, "other"), false);
  markNewAccount(store, { _id: "guest", isGuest: true });
  assert.equal(needsOnboarding(store, "guest"), false);
});
test("V82B: skip/completion persists per account; explicit reset is possible", () => {
  const store = memory();
  markNewAccount(store, { id: "new" });
  finishOnboarding(store, "new");
  assert.equal(needsOnboarding(store, "new"), false);
  markNewAccount(store, { id: "new" });
  assert.equal(needsOnboarding(store, "new"), false);
  store.setItem(onboardingKey("new"), "pending");
  assert.equal(needsOnboarding(store, "new"), true);
});
test("V82B: registration response opts in, login never opts returning accounts in", async () => {
  const store = memory();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousFetch = globalThis.fetch;
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: store } });
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: { loginRequired: true, user: { id: "registered", isGuest: false } } }), { status: 200 });
    await requestAuth("register", {});
    assert.equal(needsOnboarding(store, "registered"), true);
    globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: { user: { id: "returning", isGuest: false } } }), { status: 200 });
    await requestAuth("login", {});
    assert.equal(needsOnboarding(store, "returning"), false);
    globalThis.fetch = async () => new Response(JSON.stringify({ success: false, data: { user: { id: "failed" } } }), { status: 400 });
    await assert.rejects(requestAuth("register", {}));
    assert.equal(needsOnboarding(store, "failed"), false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
test("A3: daily goal presets keep saved values, estimates and middle recommended tag", () => {
  assert.deepEqual(
    FIRST_RUN_STEPS.map((item) => item.id),
    ["goal", "camera", "sign", "roadmap"],
  );
  assert.deepEqual(
    DAILY_GOAL_OPTIONS.map((item) => [item.newWords, item.reviewWords]),
    [[3, 5], [5, 10], [10, 20]],
  );
  assert.equal(DAILY_GOAL_OPTIONS[0].estimate, "Khoảng 5 phút/ngày");
  assert.equal(DAILY_GOAL_OPTIONS[1].estimate, "Khoảng 10 phút/ngày");
  assert.equal(DAILY_GOAL_OPTIONS[2].estimate, "Khoảng 20 phút/ngày");
  assert.equal(DAILY_GOAL_OPTIONS[0].recommended, false);
  assert.equal(DAILY_GOAL_OPTIONS[1].recommended, true);
  assert.equal(DAILY_GOAL_OPTIONS[2].recommended, false);
});
test("A3: rewards ladder spans 3 days to 1 year using S0 asset paths without hardcoded names", () => {
  assert.ok(REWARD_LADDER.length >= 4);
  assert.equal(REWARD_LADDER[0].days, 3);
  assert.equal(REWARD_LADDER[REWARD_LADDER.length - 1].days, 365);
  for (const item of REWARD_LADDER) {
    assert.match(badgeAssetUrl(item.badgeIcon), /^\/rewards\/badges\/badge-\d{2}\.svg$/);
    assert.match(frameAssetUrl(item.frameStyle), /^\/rewards\/frames\/[a-z]+\.svg$/);
    assert.match(avatarAssetUrl(item.avatarKey), /^\/avatars\/avatar-\d{2}\.svg$/);
    assert.ok(item.milestone.length > 0 && item.kinds.length > 0 && item.copy.length > 0);
    assert.doesNotMatch(`${item.milestone} ${item.kinds} ${item.copy}`, /Mầm xanh|Tuần 1|Huyền thoại một năm/);
  }
});

test("N1: OAuth sign-in never forces returning accounts into the pending tour", async () => {
  const store = memory();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousFetch = globalThis.fetch;
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: store } });
  try {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: { user: { id: "oauth-user", accountType: "GOOGLE", isGuest: false } },
        }),
        { status: 200 },
      );
    await requestAuth("oauth", {});
    assert.equal(needsOnboarding(store, "oauth-user"), false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("N1: pickStarterTopic selects first published topic with words and prefers unenrolled", () => {
  assert.equal(pickStarterTopic([]), null);
  assert.equal(pickStarterTopic([{ id: "empty", name: "Trống", wordCount: 0 }]), null);
  assert.deepEqual(
    pickStarterTopic([
      { id: "t0", name: "Trống", wordCount: 0, enrolled: false },
      { id: "t1", name: "Đã học", wordCount: 12, enrolled: true },
      { id: "t2", name: "Chào hỏi", wordCount: 10, enrolled: false },
    ]),
    { id: "t2", name: "Chào hỏi", wordCount: 10 },
  );
  assert.deepEqual(
    pickStarterTopic([{ id: "t1", name: "Giao tiếp", wordCount: 20, enrolled: true }]),
    { id: "t1", name: "Giao tiếp", wordCount: 20 },
  );
});

test("N1: resolveHomeReviewMode preserves new_learner when review queue returns caught_up", () => {
  assert.equal(resolveHomeReviewMode("new_learner", "caught_up", false), "new_learner");
  assert.equal(resolveHomeReviewMode("new_learner", "due", false), "due");
  assert.equal(resolveHomeReviewMode("new_learner", "caught_up", true), "unknown");
  assert.equal(resolveHomeReviewMode("new_learner", "degraded", true), "unknown");
  assert.equal(resolveHomeReviewMode("caught_up", "caught_up", false), "caught_up");
  assert.equal(resolveHomeReviewMode("caught_up", "limit_reached", false), "caught_up");
});

test("N1: resolveFirstRunNextAction navigates from Home on complete and offers banner on skip or other routes", () => {
  assert.equal(resolveFirstRunNextAction("complete", "/app"), "navigate");
  assert.equal(resolveFirstRunNextAction("skip", "/app"), "banner");
  assert.equal(resolveFirstRunNextAction("complete", "/app/ho-so"), "banner");
  assert.equal(resolveFirstRunNextAction("skip", "/app/ho-so"), "banner");
  assert.equal(resolveFirstRunNextAction("complete", "/app/tu-dien"), "none");
  assert.equal(resolveFirstRunNextAction("skip", "/app/tu-dien/chu-de/507f1f77bcf86cd799439011"), "none");
});

test("N1: requestOpenOnboarding dispatches force event even when localStorage throws", () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const dispatched: Event[] = [];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        setItem() {
          throw new Error("QuotaExceededError");
        },
      },
      dispatchEvent(event: Event) {
        dispatched.push(event);
        return true;
      },
    },
  });
  try {
    requestOpenOnboarding("oauth-new");
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].type, onboardingEvent);
    const detail = (dispatched[0] as CustomEvent).detail as { id: string; force: boolean };
    assert.deepEqual(detail, { id: "oauth-new", force: true });
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
