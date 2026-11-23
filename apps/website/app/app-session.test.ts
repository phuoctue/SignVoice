import assert from "node:assert/strict";
import { test } from "node:test";
import { accountMenuLinks } from "../lib/app-account-menu.ts";
import { appRoutes, appTitle, desktopRoutes, dictionaryBrowseRoute, mobileRoutes, screenHref } from "../lib/app-routes.ts";
import { createAppSession } from "../lib/app-session.ts";
import { legacyDestination, sessionExpired, signedInDestination } from "../lib/auth-rules.ts";

const user = { id: "a".repeat(24), displayName: "Tài khoản thử", isGuest: false, email: "private@example.invalid" };
const request = (handle: (path: string, init?: RequestInit) => Response | Promise<Response>): typeof fetch =>
  (input, init) => Promise.resolve(handle(String(input), init));
const success = (data: unknown) => Response.json({ success: true, data });
const rejected = (status: number, code: string) => Response.json({ success: false, error: { code } }, { status });
const tokens = (accessToken: string) => success({ accessToken, refreshToken: "unused-fixture" });
const readObject = (value: unknown) => value && typeof value === "object" ? value : undefined;

test("uses Flutter's routes until a single screen is cut over", () => {
  assert.deepEqual(desktopRoutes.map((route) => screenHref(route)), [
    "/app", "/app/giao-tiep", "/app/tu-dien", "/app/hoi-thoai",
  ]);
  assert.deepEqual(mobileRoutes.map((route) => screenHref(route)), [
    "/app", "/app/tu-dien", "/app/hoi-thoai", "/app/ho-so",
  ]);
  assert.equal(screenHref({ ...appRoutes[0], migrated: false }), "/legacy-web#/dashboard");
  assert.equal(screenHref({ ...desktopRoutes[2], migrated: false }), "/legacy-web#/dictionary");
  assert.ok(appRoutes.includes(dictionaryBrowseRoute));
  assert.equal(signedInDestination(dictionaryBrowseRoute.next), screenHref(dictionaryBrowseRoute));
  assert.equal(legacyDestination(dictionaryBrowseRoute.next), screenHref({ ...dictionaryBrowseRoute, migrated: false }));
});

test("uses available route labels in the app header", () => {
  assert.equal(appTitle("/app/giao-tiep", true), "Giao tiếp");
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
    status: "ready", id: user.id, displayName: user.displayName, email: user.email, isGuest: false, sessionCutoffAt: null,
  });
  assert.deepEqual(paths, ["/api/v1/auth/refresh", "/api/v1/auth/me"]);
  assert.deepEqual(await fixture(true).restore(true), {
    status: "ready", id: user.id, displayName: user.displayName, email: user.email, isGuest: true, sessionCutoffAt: null,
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
