import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { accountMenuLinks } from "../lib/app-account-menu.ts";
import { conversationsRead, earlyReads, topicsRead, progressSummaryRead } from "../lib/app-reads.ts";
import { appRoutes, appTitle, desktopRoutes, dictionaryBrowseRoute, mobileRoutes, visibleDesktopRoutes } from "../lib/app-routes.ts";
import { createAppSession } from "../lib/app-session.ts";
import { safeReturn, sessionExpired, signedInDestination } from "../lib/auth-rules.ts";
import { clearSessionHint, isMemberHint, publishSession, readSessionHints, rememberMember } from "../lib/auth-session.ts";
import { applyDisplayPrefs, loadDisplayPrefs } from "../lib/display-prefs.ts";
import { buildConversationsUrl } from "./(app)/app/hoi-thoai/conversation-data.ts";

const user = { id: "a".repeat(24), displayName: "Tài khoản thử", isGuest: false, email: "private@example.invalid" };
const request = (handle: (path: string, init?: RequestInit) => Response | Promise<Response>): typeof fetch =>
  (input, init) => Promise.resolve(handle(String(input), init));
const success = (data: unknown) => Response.json({ success: true, data });
const rejected = (status: number, code: string) => Response.json({ success: false, error: { code } }, { status });
const tokens = (accessToken: string) => success({ accessToken, refreshToken: "unused-fixture" });
const readObject = (value: unknown) => value && typeof value === "object" ? value : undefined;

test("demo upload can wait 90 seconds while other requests retain the 15 second timeout", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const signals: AbortSignal[] = [];
  const session = createAppSession(() => assert.fail(), request((path, init) => {
    if (path.endsWith("/refresh")) return tokens("fixture");
    if (path.endsWith("/me")) return success(user);
    const signal = init!.signal!;
    signals.push(signal);
    return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));
  }));
  await session.restore(true);
  const long = session.request("/api/v1/demo-recordings", readObject, { method: "POST", timeoutMs: 90_000 });
  const normal = session.request("/api/v1/demo-recordings", readObject);
  const longAborted = assert.rejects(long, { name: "AbortError" });
  const normalAborted = assert.rejects(normal, { name: "AbortError" });
  t.mock.timers.tick(15_000);
  assert.equal(signals[0].aborted, false);
  assert.equal(signals[1].aborted, true);
  await normalAborted;
  t.mock.timers.tick(74_999);
  assert.equal(signals[0].aborted, false);
  t.mock.timers.tick(1);
  await longAborted;
  session.close();
});

test("private media uses bearer auth, refreshes expired access and returns bytes with cancellation", async () => {
  let refreshes = 0;
  const session = createAppSession(() => assert.fail("unexpected expiry"), request((path, init) => {
    if (path.endsWith("/refresh")) return tokens(`fixture-${++refreshes}`);
    if (path.endsWith("/me")) return success(user);
    const auth = new Headers(init?.headers).get("Authorization");
    if (auth === "Bearer fixture-1") return rejected(401, "AUTH_TOKEN_EXPIRED");
    assert.equal(auth, "Bearer fixture-2");
    return new Response(new Uint8Array([0, 255, 42]), { headers: { "Content-Type": "video/mp4" } });
  }));
  await session.restore(true);
  const blob = await session.requestBlob("/api/v1/demo-recordings/samples/1?word=a");
  assert.equal(blob.type, "video/mp4");
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [0, 255, 42]);
  assert.equal(refreshes, 2);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(session.requestBlob("/api/v1/demo-recordings/samples/1?word=a", { signal: controller.signal }), { name: "AbortError" });
  session.close();
});

test("private media keeps JSON API errors, including missing samples", async () => {
  const session = createAppSession(() => assert.fail(), request(path => path.endsWith("/refresh")
    ? tokens("fixture") : path.endsWith("/me") ? success(user) : rejected(404, "DEMO_SAMPLE_NOT_FOUND")));
  await session.restore(true);
  await assert.rejects(session.requestBlob("/api/v1/demo-recordings/samples/1?word=a"), { status: 404, code: "DEMO_SAMPLE_NOT_FOUND" });
  session.close();
});

test("only verified member permissions control the demo navigation", async () => {
  for (const isGuest of [false, true]) {
    const session = createAppSession(() => assert.fail(), request(path => path.endsWith("/refresh")
      ? tokens("fixture") : success({ ...user, isGuest, permissions: ["demo:record", 12] })));
    const result = await session.restore(true);
    assert.equal(result.status, "ready");
    if (result.status === "ready") {
      assert.deepEqual(result.permissions, isGuest ? [] : ["demo:record"]);
      assert.equal(visibleDesktopRoutes(result.permissions).some(route => route.id === "demo"), !isGuest);
    }
    session.close();
  }
});

for (const [timeoutMs, budget] of [[undefined, 15000], [60000, 60000]] as const) {
  test(`request timeout ${timeoutMs ?? "default"} respects its own budget and still aborts`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let signal: AbortSignal | null | undefined;
    const session = createAppSession(() => assert.fail(), request((path, init) => {
      if (path.endsWith("/refresh")) return tokens("fixture");
      if (path.endsWith("/me")) return success(user);
      signal = init?.signal;
      return new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      });
    }));
    t.after(() => session.close());
    await session.restore(true);
    const pending = session.request("/api/v1/admin/rewards/grant-bulk", readObject, { method: "POST", body: {}, timeoutMs });
    const rejected = assert.rejects(pending, { name: "AbortError" });
    t.mock.timers.tick(budget - 1);
    assert.equal(signal?.aborted, false);
    t.mock.timers.tick(1);
    assert.equal(signal?.aborted, true);
    await rejected;
  });
}

test("summary re-entry shares the early in-flight read after the old page aborts", async () => {
  let complete!: (value: Response) => void;
  let reads = 0;
  let transportSignal: AbortSignal | null | undefined;
  const session = createAppSession(() => assert.fail(), request((path, init) => {
    if (path.endsWith("/refresh")) return tokens("fixture");
    if (path.endsWith("/me")) return success(user);
    reads++;
    transportSignal = init?.signal;
    return new Promise<Response>((resolve) => { complete = resolve; });
  }));
  await session.restore(true, [progressSummaryRead]);
  const old = new AbortController();
  const first = session.request(progressSummaryRead, readObject, { signal: old.signal });
  const canceled = assert.rejects(first, { name: "AbortError" });
  old.abort();
  const second = session.request(progressSummaryRead, readObject);
  assert.equal(reads, 1);
  assert.equal(transportSignal?.aborted, false);
  complete(success({ total: 4 }));
  await canceled;
  assert.deepEqual(await second, { total: 4 });
  session.close();
});

for (const retryAfter of ["2", "Thu, 01 Jan 1970 00:00:02 GMT"]) {
test(`summary busy responses share a Retry-After cooldown (${retryAfter})`, async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let reads = 0;
  const session = createAppSession(() => assert.fail(), request((path) => {
    if (path.endsWith("/refresh")) return tokens("fixture");
    if (path.endsWith("/me")) return success(user);
    reads++;
    return reads === 1
      ? Response.json({ success: false, error: { code: "PROGRESS_SUMMARY_BUSY" } }, { status: 429, headers: { "Retry-After": retryAfter } })
      : success({ total: 9 });
  }));
  await session.restore(true);
  const first = session.request(progressSummaryRead, readObject);
  const second = session.request(progressSummaryRead, readObject);
  // Drain response parsing before advancing the server's cooldown.
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.equal(reads, 1);
  t.mock.timers.tick(1999);
  await Promise.resolve();
  assert.equal(reads, 1);
  t.mock.timers.tick(1);
  assert.deepEqual(await first, { total: 9 });
  assert.deepEqual(await second, { total: 9 });
  assert.equal(reads, 2);
  session.close();
});
}

test("different summary scopes serialize, and a closed account never hands its result to a new account", async () => {
  const pending: ((response: Response) => void)[] = [];
  const paths: string[] = [];
  const fixture = (id: string) => createAppSession(() => assert.fail(), request((path) => {
    if (path.endsWith("/refresh")) return tokens("fixture");
    if (path.endsWith("/me")) return success({ ...user, id });
    paths.push(path);
    return new Promise<Response>((resolve) => { pending.push(resolve); });
  }));
  const first = fixture(user.id);
  await first.restore(true);
  const a = first.request(progressSummaryRead, readObject);
  const b = first.request("/api/v1/learning/progress/summary?parentId=abc&page=1", readObject);
  await Promise.resolve();
  assert.equal(paths.length, 1);
  pending[0](success({ total: 1 }));
  await a;
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.equal(paths.length, 2);
  const closed = assert.rejects(b);
  first.close();
  const second = fixture("b".repeat(24));
  await second.restore(true);
  const fresh = second.request(progressSummaryRead, readObject);
  await Promise.resolve();
  pending[1](success({ total: 99 }));
  pending[2](success({ total: 2 }));
  await closed;
  assert.deepEqual(await fresh, { total: 2 });
  second.close();
});

test("persistent summary throttling is bounded and session close cancels its cooldown", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let reads = 0;
  const session = createAppSession(() => assert.fail(), request((path) => {
    if (path.endsWith("/refresh")) return tokens("fixture");
    if (path.endsWith("/me")) return success(user);
    reads++;
    return rejected(429, "PROGRESS_SUMMARY_BUSY");
  }));
  await session.restore(true);
  const failed = assert.rejects(session.request(progressSummaryRead, readObject), (error: unknown) =>
    error instanceof Error && "status" in error && error.status === 429);
  for (let attempt = 1; attempt <= 3; attempt++) {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    assert.equal(reads, attempt);
    if (attempt < 3) t.mock.timers.tick(1000);
  }
  await failed;
  const canceled = assert.rejects(session.request(progressSummaryRead, readObject), { name: "AbortError" });
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.equal(reads, 3);
  session.close();
  await canceled;
  t.mock.timers.tick(1000);
  assert.equal(reads, 3);
});

// These exercise the transport boundary: bad headers must never reach native timers unchecked.
for (const [header, delay] of [
  [null, 1000], ["", 1000], ["NaN", 1000], ["Infinity", 1000], ["-Infinity", 1000],
  ["-1", 1000], ["-2000", 1000], ["nonsense", 1000], ["2seconds", 1000],
  ["1e3", 1000], ["1.5", 1000], ["0", 1000], ["1", 1000], ["30", 30000],
  ["86400", 30000], ["2147484", 30000], ["999999999999999999999", 30000],
  ["9".repeat(400), 1000], ["Thu, 01 Jan 1970 00:00:00 GMT", 1000],
  ["Thu, 01 Jan 1970 00:00:10 GMT", 10000], ["Thu, 01 Jan 2099 00:00:00 GMT", 30000],
  ["Thu, 99 Jan 2099 00:00:00 GMT", 1000],
] as const) {
  test(`summary Retry-After ${JSON.stringify(header)} stays bounded and exhausts retries`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const scheduled = t.mock.method(globalThis, "setTimeout");
    let reads = 0;
    const session = createAppSession(() => assert.fail(), request((path) => {
      if (path.endsWith("/refresh")) return tokens("fixture");
      if (path.endsWith("/me")) return success(user);
      reads++;
      return Response.json({ success: false, error: { code: "PROGRESS_SUMMARY_BUSY" } }, {
        status: 429, headers: header === null ? {} : { "Retry-After": header },
      });
    }));
    t.after(() => session.close());
    await session.restore(true);
    const failed = assert.rejects(session.request(progressSummaryRead, readObject), { status: 429 });
    for (let attempt = 1; attempt <= 3; attempt++) {
      for (let i = 0; i < 30; i++) await Promise.resolve();
      assert.equal(reads, attempt);
      if (attempt === 3) break;
      const wait = header === "Thu, 01 Jan 1970 00:00:10 GMT" && attempt === 2 ? 1000 : delay;
      t.mock.timers.tick(wait - 1);
      for (let i = 0; i < 30; i++) await Promise.resolve();
      assert.equal(reads, attempt, "must respect cooldown");
      t.mock.timers.tick(1);
    }
    await failed;
    t.mock.timers.tick(120000);
    assert.equal(reads, 3, "no fourth attempt");
    assert.ok(scheduled.mock.calls.every(({ arguments: args }) =>
      typeof args[1] === "number" && args[1] >= 1000 && args[1] <= 30000));
  });
}

for (const end of ["logout", "account switch", "unmount"] as const) {
  test(`summary timers and queued reads stop immediately on ${end}`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
    const scheduled = t.mock.method(globalThis, "setTimeout");
    const cleared = t.mock.method(globalThis, "clearTimeout");
    let reads = 0;
    let completeLogout!: (response: Response) => void;
    const session = createAppSession(() => assert.fail(), request((path) => {
      if (path.endsWith("/refresh")) return tokens("fixture");
      if (path.endsWith("/me")) return success(user);
      if (path.endsWith("/logout")) return new Promise<Response>((resolve) => { completeLogout = resolve; });
      reads++;
      return Response.json({ success: false, error: { code: "PROGRESS_SUMMARY_BUSY" } }, {
        status: 429, headers: { "Retry-After": "30" },
      });
    }));
    t.after(() => session.close());
    await session.restore(true);
    const stopped = assert.rejects(session.request(progressSummaryRead, readObject));
    const queued = assert.rejects(session.request("/api/v1/learning/progress/summary?parentId=abc", readObject));
    for (let i = 0; i < 30; i++) await Promise.resolve();
    assert.equal(reads, 1);
    const cooldown = scheduled.mock.calls.find(({ arguments: args }) => args[1] === 30000)?.result;
    assert.ok(cooldown !== undefined);
    const logout = end === "logout" ? session.logout() : undefined;
    if (!logout) session.close(); // Guard cleanup uses close for account switch and unmount.
    for (let i = 0; i < 30; i++) await Promise.resolve();
    assert.ok(cleared.mock.calls.some(({ arguments: args }) => args[0] === cooldown), "clear pending cooldown immediately");
    await Promise.all([stopped, queued]);
    t.mock.timers.tick(120000);
    assert.equal(reads, 1, "no old-session requests after cleanup");
    if (logout) {
      completeLogout(success({}));
      await logout;
    }
    if (end === "account switch") {
      const fresh = createAppSession(() => assert.fail(), request((path) =>
        path.endsWith("/refresh") ? tokens("fixture-b") : path.endsWith("/me") ? success({ ...user, id: "b".repeat(24) }) : success({ total: 7 })));
      t.after(() => fresh.close());
      await fresh.restore(true);
      assert.deepEqual(await fresh.request(progressSummaryRead, readObject), { total: 7 });
    }
  });
}

test("logout aborts in-flight summary transport and ignores a late busy response", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const scheduled = t.mock.method(globalThis, "setTimeout");
  let complete!: (response: Response) => void;
  let completeLogout!: (response: Response) => void;
  let signal: AbortSignal | null | undefined;
  let reads = 0;
  const session = createAppSession(() => assert.fail(), request((path, init) => {
    if (path.endsWith("/refresh")) return tokens("fixture");
    if (path.endsWith("/me")) return success(user);
    if (path.endsWith("/logout")) return new Promise<Response>((resolve) => { completeLogout = resolve; });
    reads++;
    signal = init?.signal;
    return new Promise<Response>((resolve) => { complete = resolve; });
  }));
  t.after(() => session.close());
  await session.restore(true);
  const stopped = assert.rejects(session.request(progressSummaryRead, readObject));
  for (let i = 0; i < 30; i++) await Promise.resolve();
  const logout = session.logout();
  assert.equal(signal?.aborted, true);
  for (let i = 0; i < 30; i++) await Promise.resolve();
  const timersBeforeResponse = scheduled.mock.calls.length;
  complete(rejected(429, "PROGRESS_SUMMARY_BUSY"));
  await stopped;
  assert.equal(scheduled.mock.calls.length, timersBeforeResponse, "late response must not schedule retries");
  t.mock.timers.tick(120000);
  assert.equal(reads, 1);
  completeLogout(success({}));
  await logout;
});

test("closing after a summary cooldown fires prevents the resumed request", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let reads = 0;
  const session = createAppSession(() => assert.fail(), request((path) => {
    if (path.endsWith("/refresh")) return tokens("fixture");
    if (path.endsWith("/me")) return success(user);
    reads++;
    return rejected(429, "PROGRESS_SUMMARY_BUSY");
  }));
  t.after(() => session.close());
  await session.restore(true);
  const stopped = assert.rejects(session.request(progressSummaryRead, readObject));
  for (let i = 0; i < 30; i++) await Promise.resolve();
  t.mock.timers.tick(1000);
  session.close();
  await stopped;
  assert.equal(reads, 1);
});

function displayFixture(t: TestContext) {
  const entries = new Map<string, string>();
  const store = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
  const styles = new Map<string, string>();
  const dataset: Record<string, string> = {};
  Object.assign(globalThis, {
    window: { localStorage: store },
    document: { documentElement: { dataset, style: {
      setProperty: (key: string, value: string) => { styles.set(key, value); },
      removeProperty: (key: string) => { styles.delete(key); },
    } } },
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "document");
  });
  return { store, styles, dataset };
}

test("navigates only to Next screens", () => {
  assert.equal(visibleDesktopRoutes().some(route => route.id === "demo"), false);
  assert.equal(visibleDesktopRoutes(["staff:access"]).some(route => route.id === "demo"), false);
  assert.equal(visibleDesktopRoutes(["demo:record"]).some(route => route.id === "demo"), true);
  assert.deepEqual(desktopRoutes.map((route) => route.next), [
    "/app", "/app/giao-tiep", "/app/tu-dien", "/app/hoi-thoai", "/app/quay-demo",
  ]);
  assert.deepEqual(mobileRoutes.map((route) => route.next), [
    "/app", "/app/tu-dien", "/app/hoi-thoai", "/app/ho-so",
  ]);
  for (const routes of [desktopRoutes, mobileRoutes]) {
    assert.equal(routes.find((route) => route.next === "/app/tu-dien")?.label, "Học tập");
  }
  for (const route of appRoutes) assert.equal(safeReturn(route.next), route.next);
  assert.ok(appRoutes.includes(dictionaryBrowseRoute));
  assert.equal(signedInDestination(dictionaryBrowseRoute.next), dictionaryBrowseRoute.next);
});

test("uses available route labels in the app header", () => {
  assert.equal(appTitle("/app/giao-tiep", true), "Giao tiếp hai chiều");
  assert.equal(appTitle("/app/hoi-thoai", true), "Hội thoại");
  assert.equal(appTitle("/app/hoi-thoai", false), "Lịch sử");
  assert.equal(appTitle("/app/ho-so", false), "Cá nhân");
  assert.equal(appTitle("/app/tu-dien/kham-pha", false), "Từ điển ký hiệu");
  assert.equal(appTitle("/app/tu-dien/51a110ca1d1c700000000001", true), "Chi tiết ký hiệu");
});

test("uses the requested account menu links for registered users and guests", () => {
  assert.deepEqual(accountMenuLinks(false), {
    profile: { label: "Hồ sơ", href: "/app/ho-so" },
    history: { label: "Lịch sử", href: "/app/hoi-thoai" },
  });
  assert.deepEqual(accountMenuLinks(true), {
    profile: { label: "Dữ liệu khách và thời hạn", href: "/app/ho-so" },
    history: null,
  });
});

test("guard only fetches with a hint and returns verified account or guest details", async () => {
  const paths: string[] = [];
  const fixture = (isGuest: boolean) => createAppSession(() => assert.fail("unexpected expiry"), request((path, init) => {
    paths.push(path);
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.credentials, "same-origin");
    assert.equal(init?.redirect, "error");
    if (path.endsWith("/refresh")) {
      assert.equal(init?.body, "{}");
      assert.equal(new Headers(init?.headers).get("Authorization"), null);
      return tokens("fixture");
    }
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer fixture");
    return success({ ...user, isGuest });
  }));
  assert.deepEqual(await fixture(false).restore(false), { status: "anonymous" });
  assert.deepEqual(paths, []);
  assert.deepEqual(await fixture(false).restore(true), {
    status: "ready", id: user.id, displayName: user.displayName, email: user.email, isGuest: false, sessionCutoffAt: null, permissions: [],
  });
  assert.deepEqual(paths, ["/api/v1/auth/refresh", "/api/v1/auth/me"]);
  assert.deepEqual(await fixture(true).restore(true), {
    status: "ready", id: user.id, displayName: user.displayName, email: user.email, isGuest: true, sessionCutoffAt: null, permissions: [],
  });
});

test("guard fails closed on temporary failures and ends rejected refreshes", async () => {
  for (const status of [400, 401, 403, 429, 503]) {
    let ended = 0;
    const session = createAppSession(() => { ended++; }, request(() => rejected(status, "FIXTURE")));
    const terminal = [400, 401, 403].includes(status);
    assert.deepEqual(await session.restore(true), { status: terminal ? "expired" : "unavailable" });
    assert.equal(ended, Number(terminal));
  }
  const session = createAppSession(() => assert.fail("unexpected expiry"), request((path) =>
    path.endsWith("/refresh") ? tokens("fixture") : success({ ...user, displayName: null })));
  assert.deepEqual(await session.restore(true), { status: "unavailable" });
});

test("restores verified account display settings in the background and ignores a settings failure", async (t) => {
  const { store, styles, dataset } = displayFixture(t);
  const pending = Promise.withResolvers<Response>();
  let reads = 0;
  const session = createAppSession(() => assert.fail("settings must not expire the session"), request((path, init) => {
    if (path === "/api/v1/auth/refresh") return tokens("fixture");
    if (path === "/api/v1/auth/me") return success(user);
    assert.equal(path, "/api/v1/users/settings");
    assert.equal(init?.method, "GET");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer fixture");
    return ++reads === 1 ? pending.promise : rejected(401, "AUTH_SESSION_INVALID");
  }));
  const result = await session.restore(true);
  assert.equal(result.status, "ready");
  assert.equal(reads, 0);
  const loading = session.restoreDisplayPrefs(result.isGuest, () => true);
  assert.equal(store.getItem("signvoice-font-size"), null);
  pending.resolve(success({ fontSize: 20, highContrast: true }));
  await loading;
  assert.equal(store.getItem("signvoice-font-size"), "20");
  assert.equal(store.getItem("signvoice-contrast"), "high");
  assert.equal(styles.get("--app-font-scale"), "1.25");
  assert.equal(dataset.contrast, "high");
  await session.restoreDisplayPrefs(result.isGuest, () => true);
  assert.equal(reads, 2);
  assert.equal(store.getItem("signvoice-font-size"), "20");
  assert.equal((await session.restore(true)).status, "ready");
});

test("does not request display settings for a verified guest", async () => {
  const paths: string[] = [];
  const session = createAppSession(() => assert.fail("unexpected expiry"), request((path) => {
    paths.push(path);
    return path.endsWith("/refresh") ? tokens("fixture") : success({ ...user, isGuest: true });
  }));
  const result = await session.restore(true);
  assert.equal(result.status, "ready");
  await session.restoreDisplayPrefs(result.isGuest, () => true);
  assert.deepEqual(paths, ["/api/v1/auth/refresh", "/api/v1/auth/me"]);
});

test("a late display settings response cannot repopulate preferences after switching accounts", async (t) => {
  const { store, styles, dataset } = displayFixture(t);
  const pending = Promise.withResolvers<Response>();
  const session = createAppSession(() => assert.fail("unexpected expiry"), request((path) => {
    if (path === "/api/v1/auth/refresh") return tokens("fixture");
    if (path === "/api/v1/auth/me") return success(user);
    return pending.promise;
  }));
  assert.equal(publishSession(store, { id: user.id, role: "USER" }), true);
  store.setItem("signvoice-font-size", "22");
  store.setItem("signvoice-contrast", "high");
  const { id } = readSessionHints(store);
  const result = await session.restore(true);
  assert.equal(result.status, "ready");
  const loading = session.restoreDisplayPrefs(result.isGuest, () => readSessionHints(store).id === id);
  assert.equal(publishSession(store, { id: "b".repeat(24), role: "USER" }), true);
  pending.resolve(success({ fontSize: 24, highContrast: true }));
  await loading;
  assert.equal(store.getItem("signvoice-font-size"), null);
  assert.equal(store.getItem("signvoice-contrast"), null);
  assert.equal(styles.get("--app-font-scale"), undefined);
  assert.equal(dataset.contrast, undefined);
});

test("a background display settings response preserves a newer local choice", async (t) => {
  const { store, styles } = displayFixture(t);
  const pending = Promise.withResolvers<unknown>();
  const loading = loadDisplayPrefs(() => pending.promise, () => true);
  applyDisplayPrefs(18, false);
  pending.resolve({ fontSize: 24, highContrast: true });
  await loading;
  assert.equal(store.getItem("signvoice-font-size"), "18");
  assert.equal(store.getItem("signvoice-contrast"), null);
  assert.equal(styles.get("--app-font-scale"), "1.125");
});

test("restores and cancels requests in browsers without newer AbortSignal methods", async (t) => {
  t.mock.method(AbortSignal, "any", () => { throw new Error("AbortSignal.any unavailable"); });
  t.mock.method(AbortSignal, "timeout", () => { throw new Error("AbortSignal.timeout unavailable"); });
  const session = createAppSession(() => assert.fail("unexpected expiry"), request((path, init) => {
    if (path.endsWith("/refresh")) return tokens("fixture");
    if (path.endsWith("/me")) return success(user);
    return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => {
      reject(new DOMException("Fixture request canceled", "AbortError"));
    }, { once: true }));
  }));
  assert.equal((await session.restore(true)).status, "ready");
  const caller = new AbortController();
  const pending = session.request("/api/v1/protected", readObject, { signal: caller.signal });
  caller.abort();
  await assert.rejects(pending, { name: "AbortError" });
});

test("concurrent expired requests refresh once and retry with the new access token", async () => {
  let refreshes = 0;
  const session = createAppSession(() => assert.fail("unexpected expiry"), request((path, init) => {
    if (path.endsWith("/refresh")) return tokens(`fixture-${++refreshes}`);
    if (path.endsWith("/me")) return success(user);
    const access = new Headers(init?.headers).get("Authorization");
    return access === "Bearer fixture-1" ? rejected(401, "AUTH_TOKEN_EXPIRED") : success({ access });
  }));
  await session.restore(true);
  const calls = await Promise.all([
    session.request("/api/v1/protected", readObject),
    session.request("/api/v1/protected", readObject),
  ]);
  assert.deepEqual(calls, [{ access: "Bearer fixture-2" }, { access: "Bearer fixture-2" }]);
  assert.equal(refreshes, 2);
});

test("terminal 401 ends the session once and exposes a fixed Vietnamese message", async () => {
  let ended = 0;
  let refreshes = 0;
  const session = createAppSession(() => { ended++; }, request((path) => {
    if (path.endsWith("/refresh")) return tokens(`fixture-${++refreshes}`);
    if (path.endsWith("/me")) return success(user);
    return rejected(401, "AUTH_SESSION_INVALID");
  }));
  await session.restore(true);
  await assert.rejects(session.request("/api/v1/protected", readObject), { message: sessionExpired });
  await assert.rejects(session.request("/api/v1/protected", readObject), { message: sessionExpired });
  assert.equal(ended, 1);
  assert.equal(refreshes, 1);
});

test("logout uses the bearer, handles expiry, and discards access even when the server fails", async () => {
  const attempts: (string | null)[] = [];
  let refreshes = 0;
  const session = createAppSession(() => assert.fail("unexpected expiry notice"), request((path, init) => {
    if (path.endsWith("/refresh")) return tokens(`fixture-${++refreshes}`);
    if (path.endsWith("/me")) return success(user);
    assert.equal(path, "/api/v1/auth/logout");
    assert.equal(init?.method, "POST");
    attempts.push(new Headers(init?.headers).get("Authorization"));
    return attempts.length === 1 ? rejected(401, "AUTH_TOKEN_EXPIRED") : rejected(503, "FIXTURE");
  }));
  await session.restore(true);
  await session.logout();
  await assert.rejects(session.request("/api/v1/protected", readObject), { message: sessionExpired });
  assert.deepEqual(attempts, ["Bearer fixture-1", "Bearer fixture-2"]);
});

test("API client rejects paths outside the API namespace before sending credentials", async () => {
  const session = createAppSession(() => assert.fail("unexpected expiry"), request((path) => {
    if (path.endsWith("/refresh")) return tokens("fixture");
    assert.equal(path, "/api/v1/auth/me");
    return success(user);
  }));
  await session.restore(true);
  await assert.rejects(session.request("/api/v1/../elsewhere", readObject));
  await assert.rejects(session.request("/api/v1/%2e%2e/elsewhere", readObject));
  await assert.rejects(session.request("/api/v1/protected#fragment", readObject));
});

test("early reads start beside /me, wait for it, and serve one request each", async () => {
  const me = Promise.withResolvers<Response>();
  const reads: string[] = [];
  const session = createAppSession(() => assert.fail("unexpected expiry"), request((path, init) => {
    if (path.endsWith("/refresh")) return tokens("fixture");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer fixture");
    if (path.endsWith("/me")) return me.promise;
    reads.push(path);
    return success({ read: reads.length });
  }));
  const restoring = session.restore(true, ["/api/v1/one", "/api/v1/two", "/api/v1/three"]);
  await new Promise((resolve) => setTimeout(resolve));
  assert.deepEqual(reads, ["/api/v1/one", "/api/v1/two", "/api/v1/three"]);
  // Nothing can take an early result before /me has verified the account.
  assert.deepEqual(await session.request("/api/v1/one", readObject), { read: 4 });
  me.resolve(success(user));
  assert.equal((await restoring).status, "ready");
  assert.deepEqual(await session.request("/api/v1/one", readObject), { read: 1 });
  assert.deepEqual(await session.request("/api/v1/one", readObject), { read: 5 });
  assert.deepEqual(await session.request("/api/v1/two", readObject, { method: "PATCH" }), { read: 6 });
  assert.deepEqual(await session.request("/api/v1/two", readObject), { read: 2 });
  const caller = new AbortController();
  caller.abort();
  await assert.rejects(session.request("/api/v1/three", readObject, { signal: caller.signal }), { name: "AbortError" });
});

test("early reads are canceled and dropped when /me does not verify the account", async () => {
  for (const reply of [() => rejected(503, "FIXTURE"), () => rejected(401, "AUTH_SESSION_INVALID"), () => success({ ...user, displayName: null })]) {
    let canceled = 0;
    let reads = 0;
    const session = createAppSession(() => {}, request((path, init) => {
      if (path.endsWith("/refresh")) return tokens("fixture");
      if (path.endsWith("/me")) return reply();
      if (++reads > 1) return success({ fresh: true });
      return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => {
        canceled++;
        reject(new DOMException("Fixture request canceled", "AbortError"));
      }, { once: true }));
    }));
    assert.notEqual((await session.restore(true, ["/api/v1/private"])).status, "ready");
    assert.equal(canceled, 1);
    const late = session.request("/api/v1/private", readObject);
    await late.then((value) => assert.deepEqual(value, { fresh: true }), () => {});
  }
});

test("a guest discards early reads, a failed one falls back, and logout ends them", async () => {
  const run = async (isGuest: boolean, fail = false) => {
    let reads = 0;
    const session = createAppSession(() => assert.fail("unexpected expiry"), request((path) => {
      if (path.endsWith("/refresh")) return tokens("fixture");
      if (path.endsWith("/me")) return success({ ...user, isGuest });
      if (path.endsWith("/logout")) return success({});
      return ++reads === 1 && fail ? rejected(401, "AUTH_SESSION_INVALID") : success({ read: reads });
    }));
    assert.equal((await session.restore(true, ["/api/v1/private"])).status, "ready");
    return session;
  };
  assert.deepEqual(await (await run(true)).request("/api/v1/private", readObject), { read: 2 });
  assert.deepEqual(await (await run(false, true)).request("/api/v1/private", readObject), { read: 2 });
  const session = await run(false);
  const pending = session.request("/api/v1/private", readObject);
  const rejection = assert.rejects(pending, { message: sessionExpired });
  const leaving = session.logout();
  await Promise.all([rejection, leaving]);
  await assert.rejects(session.request("/api/v1/private", readObject), { message: sessionExpired });
});

test("only an id the server called a full account may start early reads", () => {
  const entries = new Map<string, string>();
  const store = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
  publishSession(store, { id: user.id, role: "USER", isGuest: true });
  assert.equal(isMemberHint(store), false);
  publishSession(store, { id: user.id, role: "USER" });
  assert.equal(isMemberHint(store), false);
  rememberMember(store, "b".repeat(24));
  assert.equal(isMemberHint(store), false);
  publishSession(store, { id: user.id, role: "USER", isGuest: false });
  assert.equal(isMemberHint(store), true);
  publishSession(store, { id: "b".repeat(24), role: "USER", isGuest: true });
  assert.equal(isMemberHint(store), false);
  rememberMember(store, "b".repeat(24));
  clearSessionHint(store);
  assert.equal(entries.size, 0);
});

test("early reads match the first requests of their screens", () => {
  assert.equal(conversationsRead, buildConversationsUrl({}));
  assert.equal(topicsRead, `/api/v1/learning/topics?${new URLSearchParams({ page: "1", search: "" })}`);
  assert.deepEqual(earlyReads("/app", false), ["/api/v1/dictionary/popular?limit=6", conversationsRead]);
  assert.equal(earlyReads("/app", true).length, 4);
  assert.deepEqual(earlyReads("/app/tu-dien", true), [
    "/api/v1/categories",
    topicsRead,
    "/api/v1/learning/progress/summary?page=1",
  ]);
  assert.deepEqual(earlyReads("/app/tu-dien/on-tap", true), ["/api/v1/learning/progress?page=1&stage=REVIEW"]);
  assert.deepEqual(earlyReads("/app/tu-dien/tien-do", true), ["/api/v1/learning/insights?days=7&page=1"]);
  for (const path of ["/app/quan-tri", "/app/ho-so/mat-khau", "/app/thong-bao", "/"]) assert.deepEqual(earlyReads(path, true), []);
});

// A token fixture the tab-sharing code can read the account from.
const jwtFor = (userId: string, tag: string) =>
  `h.${Buffer.from(JSON.stringify({ userId, tag })).toString("base64url")}.s`;

test("leaving the page does not cancel a refresh the server may already have rotated", async () => {
  let refreshInit: RequestInit | undefined;
  const reply = Promise.withResolvers<Response>();
  const session = createAppSession(() => assert.fail("unexpected expiry"), request((path, init) => {
    if (path.endsWith("/refresh")) {
      refreshInit = init;
      return reply.promise;
    }
    return success(user);
  }));
  const restoring = session.restore(true);
  await new Promise((resolve) => setTimeout(resolve));
  assert.equal(refreshInit?.keepalive, true);
  session.close();
  assert.equal(refreshInit?.signal?.aborted, false);
  reply.resolve(tokens("fixture"));
  assert.equal((await restoring).status, "expired");
});

test("a network failure during refresh is retried once, a rejection is not", async () => {
  let attempts = 0;
  const flaky = createAppSession(() => assert.fail("unexpected expiry"), request((path) => {
    if (!path.endsWith("/refresh")) return success(user);
    if (++attempts === 1) throw new TypeError("network lost");
    return tokens("fixture");
  }));
  assert.equal((await flaky.restore(true)).status, "ready");
  assert.equal(attempts, 2);

  attempts = 0;
  const down = createAppSession(() => assert.fail("unexpected expiry"), request(() => {
    attempts++;
    throw new TypeError("network lost");
  }));
  assert.equal((await down.restore(true)).status, "unavailable");
  assert.equal(attempts, 2);

  attempts = 0;
  let ended = 0;
  const denied = createAppSession(() => { ended++; }, request(() => {
    attempts++;
    return rejected(401, "AUTH_SESSION_INVALID");
  }));
  assert.equal((await denied.restore(true)).status, "expired");
  assert.deepEqual([attempts, ended], [1, 1]);
});

test("tabs take turns refreshing and share one rotation", async (t) => {
  let held: Promise<unknown> = Promise.resolve();
  const locks = {
    request<T>(_name: string, job: () => Promise<T>) {
      const turn = held.then(job, job);
      held = turn.catch(() => {});
      return turn;
    },
  };
  const calls: string[] = [];
  const account = "a".repeat(24);
  const tab = (name: string) => {
    const session = createAppSession(() => assert.fail("unexpected expiry"), request(async (path, init) => {
      calls.push(`${name} ${path}`);
      if (path.endsWith("/refresh")) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        return tokens(jwtFor(account, `rotated-${calls.filter((call) => call.endsWith("/refresh")).length}`));
      }
      assert.equal(new Headers(init?.headers).get("Authorization"), `Bearer ${jwtFor(account, "rotated-1")}`);
      return success(user);
    }), undefined, { locks, channel: new BroadcastChannel("signvoice-test-tabs") });
    t.after(() => session.close());
    return session;
  };
  const results = await Promise.all([tab("A").restore(true), tab("B").restore(true)]);
  assert.deepEqual(results.map((result) => result.status), ["ready", "ready"]);
  assert.equal(calls.filter((call) => call.endsWith("/refresh")).length, 1);
});

test("a tab ignores an access token that belongs to another account", async (t) => {
  const channel = new BroadcastChannel("signvoice-test-accounts");
  const sender = new BroadcastChannel("signvoice-test-accounts");
  t.after(() => sender.close());
  const own = jwtFor("a".repeat(24), "own");
  const seen: (string | null)[] = [];
  const session = createAppSession(() => assert.fail("unexpected expiry"), request((path, init) => {
    if (path.endsWith("/refresh")) return tokens(own);
    seen.push(new Headers(init?.headers).get("Authorization"));
    return success(user);
  }), undefined, { channel });
  t.after(() => session.close());
  await session.restore(true);
  sender.postMessage({ accessToken: jwtFor("b".repeat(24), "other") });
  sender.postMessage({ accessToken: jwtFor("a".repeat(24), "shared") });
  await new Promise((resolve) => setTimeout(resolve, 30));
  await session.request("/api/v1/protected", readObject);
  assert.deepEqual(seen.at(-1), `Bearer ${jwtFor("a".repeat(24), "shared")}`);
  sender.postMessage({ accessToken: jwtFor("b".repeat(24), "other") });
  await new Promise((resolve) => setTimeout(resolve, 30));
  await session.request("/api/v1/protected", readObject);
  assert.deepEqual(seen.at(-1), `Bearer ${jwtFor("a".repeat(24), "shared")}`);
});

const mutexLocks = () => {
  let held: Promise<unknown> = Promise.resolve();
  return {
    request<T>(_name: string, job: () => Promise<T>) {
      const turn = held.then(job, job);
      held = turn.catch(() => {});
      return turn;
    },
  };
};
const within = <T>(promise: Promise<T>, label: string) => Promise.race([
  promise,
  new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${label} hung`)), 2_000).unref()),
]);

test("a tab waiting for the refresh lock is released when the holder is rejected", async (t) => {
  const locks = mutexLocks();
  let refreshCalls = 0;
  const ended: string[] = [];
  const tab = (name: string, answer: (call: number) => Response) => {
    const session = createAppSession(() => { ended.push(name); }, request((path) => {
      if (!path.endsWith("/refresh")) return success(user);
      return answer(++refreshCalls);
    }), undefined, { locks, channel: new BroadcastChannel("signvoice-test-rejected") });
    t.after(() => session.close());
    return session;
  };

  // The holder is told the session is gone; the waiter then gets its own turn, is told the same, and ends too.
  const holder = tab("holder", () => rejected(401, "AUTH_SESSION_INVALID"));
  const waiter = tab("waiter", () => rejected(401, "AUTH_SESSION_INVALID"));
  const rejectedResults = await within(Promise.all([holder.restore(true), waiter.restore(true)]), "waiting tab");
  assert.deepEqual(rejectedResults.map((result) => result.status), ["expired", "expired"]);
  assert.deepEqual(ended.sort(), ["holder", "waiter"]);
  assert.equal(refreshCalls, 2);

  // Or the holder fails and the waiter's own attempt succeeds: the rejection does not poison the queue.
  refreshCalls = 0;
  ended.length = 0;
  const failing = tab("failing", () => rejected(401, "AUTH_SESSION_INVALID"));
  const recovering = tab("recovering", () => tokens(jwtFor("a".repeat(24), "fresh")));
  const mixed = await within(Promise.all([failing.restore(true), recovering.restore(true)]), "queue after a rejection");
  assert.deepEqual(mixed.map((result) => result.status), ["expired", "ready"]);
  assert.deepEqual(ended, ["failing"]);
});

test("closing the page while a refresh is in flight never posts on the closed channel", async () => {
  let closed = false;
  const posted: unknown[] = [];
  const channel = {
    addEventListener() {},
    close() { closed = true; },
    postMessage(message: unknown) {
      if (closed) throw new DOMException("The channel is closed", "InvalidStateError");
      posted.push(message);
    },
  } as unknown as NonNullable<Parameters<typeof createAppSession>[3]>["channel"];
  const reply = Promise.withResolvers<Response>();
  const session = createAppSession(() => assert.fail("unexpected expiry"), request((path) =>
    path.endsWith("/refresh") ? reply.promise : success(user)), undefined, { locks: mutexLocks(), channel });
  const restoring = session.restore(true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  session.close();
  assert.equal(closed, true);
  reply.resolve(tokens(jwtFor("a".repeat(24), "late")));
  assert.equal((await within(restoring, "restore after close")).status, "expired");
  assert.deepEqual(posted, []);

  // Control: an open page does announce its new access token to the other tabs.
  closed = false;
  const live = createAppSession(() => assert.fail("unexpected expiry"), request((path) =>
    path.endsWith("/refresh") ? tokens(jwtFor("a".repeat(24), "live")) : success(user)), undefined, { locks: mutexLocks(), channel });
  assert.equal((await live.restore(true)).status, "ready");
  assert.deepEqual(posted, [{ accessToken: jwtFor("a".repeat(24), "live") }]);
  live.close();
});
