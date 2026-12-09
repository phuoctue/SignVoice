import assert from "node:assert/strict";
import { test } from "node:test";
import { appTitle, guestConvertPath } from "../lib/app-routes.ts";
import { ApiError, createAppSession } from "../lib/app-session.ts";
import { authNotice, authUrl, safeReturn, sessionExpired, signedInDestination } from "../lib/auth-rules.ts";
import {
  allowGuestLogin, clearGuestLogin, guestLoginAllowed, publishSession,
} from "../lib/auth-session.ts";
import { conversionDeadline, decodeGuestTrial, guestAccess } from "../lib/guest.ts";

const id = "0123456789abcdef01234567";
const memory = () => {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
};
const active = {
  state: "active", dataState: "trial_active", serverNow: "2026-11-23T10:05:00.000Z", startedAt: "2026-11-23T10:00:00.000Z",
  expiresAt: "2026-11-23T10:10:00.000Z", dataRetainedUntil: "2026-11-30T10:00:00.000Z", nextTrialAvailableAt: "2026-11-24T10:00:00.000Z",
  dataVersion: 3, allowedActions: ["status", "convert", "discard", 7],
};

test("reads the server retention state needed for legacy conversion", () => {
  const trial = decodeGuestTrial(active);
  assert.equal(trial?.serverNow, Date.parse("2026-11-23T10:05:00.000Z"));
  assert.equal(trial?.dataRetainedUntil, "2026-11-30T10:00:00.000Z");
  assert.deepEqual(trial?.actions, ["status", "convert", "discard"]);
  assert.equal(decodeGuestTrial({ ...active, dataState: "legacy_unknown", dataRetainedUntil: null })?.dataRetainedUntil, null);
  for (const broken of [null, {}, { state: "unlimited" }, { ...active, dataState: "unlimited" }, { ...active, serverNow: "soon" },
    { ...active, dataRetainedUntil: 5 }, { ...active, allowedActions: "convert" }]) {
    assert.equal(decodeGuestTrial(broken), undefined);
  }
});

test("uses the earlier of the data deadline and the legacy session cutoff", () => {
  const trial = decodeGuestTrial(active);
  assert.equal(conversionDeadline(trial, null), active.dataRetainedUntil);
  assert.equal(conversionDeadline(trial, "2026-11-25T00:00:00.000Z"), "2026-11-25T00:00:00.000Z");
  assert.equal(conversionDeadline(trial, "2026-12-25T00:00:00.000Z"), active.dataRetainedUntil);
  assert.equal(conversionDeadline(undefined, null), null);
});

test("guest paths are denied unless listed", () => {
  for (const path of [guestConvertPath, "/app/tu-dien", "/app/tu-dien/kham-pha", `/app/tu-dien/${id}`, `/app/tu-dien/chu-de/${id}`,
    "/app/tu-dien/bo-suu-tap/kham-pha", `/app/tu-dien/bo-suu-tap/chia-se/${"a".repeat(32)}`]) {
    assert.equal(guestAccess(path, false), "public", path);
  }
  for (const path of ["/app", "/app/giao-tiep", "/app/giao-tiep/ky-hieu-thanh-giong-noi", "/app/giao-tiep/giong-noi-thanh-ky-hieu",
    "/app/ho-so/giong-doc", "/app/ho-so/giao-dien", "/app/tu-dien/dang-hoc", "/app/tu-dien/lich-su-hoc-tap", "/app/tu-dien/tien-do",
    "/app/tu-dien/on-tap", `/app/tu-dien/on-tap/${id}`]) {
    assert.equal(guestAccess(path, false), "account", path);
  }
  assert.equal(guestAccess(`/app/tu-dien/chu-de/${id}`, true), "account");
  assert.equal(guestAccess("/app/ho-so", false), "account");
  for (const path of ["/app/hoi-thoai", `/app/hoi-thoai/${id}`, "/app/tu-dien/yeu-thich", "/app/tu-dien/bo-suu-tap", `/app/tu-dien/bo-suu-tap/${id}`,
    `/app/tu-dien/bo-suu-tap/them/${id}`, "/app/thong-bao", "/app/ho-so/chinh-sua", "/app/ho-so/mat-khau", "/app/ho-so/quyen-rieng-tu",
    "/app/ho-so/dong-bo", "/app/ho-so/lich-hoc", "/app/ho-so/thong-tin", "/app/quan-tri", "/app/quan-tri/tai-khoan", "/app/unknown",
    "/app/ho-so/", "/app/ho-so/chuyen-tai-khoan/extra", "/app/tu-dien/kham-pha/extra", `/app/tu-dien/${id}/extra`, "/xapp/ho-so", "/app/ho-so\n", "/"]) {
    assert.equal(guestAccess(path, false), "account", path);
  }
});

test("the conversion screen is an anchored return and login notices come from a fixed list", () => {
  assert.equal(safeReturn(guestConvertPath), guestConvertPath);
  assert.equal(signedInDestination(guestConvertPath), guestConvertPath);
  assert.equal(appTitle(guestConvertPath, true), "Chuyển thành tài khoản");
  for (const path of [`${guestConvertPath}/`, `${guestConvertPath}/x`, `${guestConvertPath}?x=1`, `${guestConvertPath}#x`, `${guestConvertPath}\n`,
    "/app/ho-so/%63huyen-tai-khoan", `https://external.invalid${guestConvertPath}`, `//external.invalid${guestConvertPath}`]) {
    assert.equal(safeReturn(path), undefined);
  }
  assert.equal(authNotice("expired"), sessionExpired);
  assert.equal(authUrl("login", undefined, "guest-converted"), "/dang-nhap?reason=guest-converted");
  assert.equal(authUrl("register", undefined, "guest-converted"), "/dang-ky");
  for (const reason of ["<script>", "toString", "__proto__", "constructor", ["expired"], undefined]) assert.equal(authNotice(reason), undefined);
});

test("a tab may open login over its own guest session only", () => {
  const store = memory();
  const tab = memory();
  allowGuestLogin(store, tab);
  assert.equal(guestLoginAllowed(store, tab), false);
  publishSession(store, { id, role: "USER" });
  assert.equal(guestLoginAllowed(store, tab), false);
  allowGuestLogin(store, tab);
  assert.equal(guestLoginAllowed(store, tab), true);
  publishSession(store, { id: "f".repeat(24), role: "USER" });
  assert.equal(guestLoginAllowed(store, tab), false);
  clearGuestLogin(tab);
  assert.equal(tab.entries.size, 0);
});

test("guest sessions restore as verified guests, report trial denials and expose conflict data", async () => {
  let denied = 0;
  const success = (data: unknown) => Response.json({ success: true, data });
  const session = createAppSession(() => assert.fail("a trial denial is not an expired session"), (input) => {
    const path = String(input);
    if (path.endsWith("/refresh")) return Promise.resolve(success({ accessToken: "fixture" }));
    if (path.endsWith("/me")) return Promise.resolve(success({ id, displayName: "Guest_fixture", isGuest: true, legacyGuestSessionCutoffAt: "2026-11-25T00:00:00.000Z" }));
    const code = path.endsWith("/grant") ? "GUEST_TRIAL_COOLDOWN" : path.endsWith("/restricted") ? "AUTH_GUEST_RESTRICTED" : "GUEST_TRIAL_EXPIRED";
    return Promise.resolve(Response.json({ success: false, error: { code }, data: { nextTrialAvailableAt: "next" } }, { status: code === "GUEST_TRIAL_COOLDOWN" ? 409 : 403 }));
  }, () => { denied++; });
  assert.deepEqual(await session.restore(true), {
    status: "ready", id, displayName: "Guest_fixture", email: "", isGuest: true, sessionCutoffAt: "2026-11-25T00:00:00.000Z", permissions: [],
  });
  await assert.rejects(session.request("/api/v1/learning/today", (value) => value), { status: 403 });
  assert.equal(denied, 1);
  await assert.rejects(session.request("/api/v1/restricted", (value) => value), { status: 403 });
  await assert.rejects(session.request("/api/v1/grant", (value) => value), (error) =>
    error instanceof ApiError && error.status === 409 && error.data?.nextTrialAvailableAt === "next");
  assert.equal(denied, 1);
});

test("a guest without an identity is never admitted", async () => {
  const session = createAppSession(() => assert.fail("unexpected expiry"), (input) => Promise.resolve(Response.json({
    success: true, data: String(input).endsWith("/refresh") ? { accessToken: "fixture" } : { displayName: "Guest", isGuest: true },
  })));
  assert.deepEqual(await session.restore(true), { status: "unavailable" });
});
