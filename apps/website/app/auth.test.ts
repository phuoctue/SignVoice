import assert from "node:assert/strict";
import { test } from "node:test";
import { authMessage, authNotice, authUrl, safeReturn, signedInDestination, validateAuth } from "../lib/auth-rules.ts";
import { clearSessionHint, publishSession } from "../lib/auth-session.ts";

const form = { email: " A+b@Example.COM ", password: "longpass1", displayName: " Tên ", confirmation: "longpass1", accepted: true };
const memory = () => {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
};

test("validates each backend operation and keeps the password untrimmed", () => {
  assert.deepEqual(validateAuth("register", { ...form, password: " longpass1 ", confirmation: " longpass1 " }), {
    body: { email: "a+b@example.com", password: " longpass1 ", displayName: "Tên", requireLogin: true },
  });
  assert.deepEqual(validateAuth("login", { ...form, password: " " }), { body: { email: "a+b@example.com", password: " " } });
  assert.deepEqual(validateAuth("forgot", form), { body: { email: "a+b@example.com" } });
  for (const email of [".a@example.com", "a..b@example.com", "a@example.c", "a@example", "a@K.example"]) {
    assert.ok("errors" in validateAuth("forgot", { ...form, email }));
  }
  for (const password of ["12345678", "password", "p1", `${"A".repeat(128)}1`]) {
    assert.ok("errors" in validateAuth("register", { ...form, password, confirmation: password }));
  }
  assert.ok("errors" in validateAuth("register", { ...form, displayName: "x", accepted: false, confirmation: "" }));
});

test("maps known Flutter returns to Next and replaces invalid ones with Home", () => {
  const code = "a".repeat(32);
  for (const [input, path] of [
    [`/collections/shared/${code}`, `/app/tu-dien/bo-suu-tap/chia-se/${code}`], ["/profile", "/app/ho-so"], ["/dictionary", "/app/tu-dien"],
    ["/learn", "/app/tu-dien"], ["/collections", "/app/tu-dien/bo-suu-tap"], ["/dashboard", "/app"], ["/app", "/app"],
  ]) {
    assert.equal(safeReturn(input), path);
    assert.equal(signedInDestination(input), path);
    assert.equal(authUrl("login", input), `/dang-nhap?${new URLSearchParams({ returnTo: path })}`);
  }
  assert.equal(authUrl("register", "/profile"), "/dang-ky?returnTo=%2Fapp%2Fho-so");
  for (const input of ["//external.invalid", "/\\external.invalid", "/%2f%2fexternal.invalid", "/profile?r=//external.invalid",
    "javascript:alert(1)", "https://local.invalid/profile", ["/profile", "/dashboard"], "/profile\n", "/admin/unknown", "/oauth-complete",
    "/app/", "/app/unknown", "/app?returnTo=/profile", "/app#fragment", "/home", "/legacy-web", undefined]) {
    assert.equal(safeReturn(input), undefined);
    assert.equal(authUrl("login", input), "/dang-nhap");
    assert.equal(signedInDestination(input), "/app");
  }
});

test("allowlists /app/tu-dien and /app/tu-dien/<24-hex> in safeReturn while rejecting invalid variants", () => {
  const lowerId = "51a110ca1d1c700000000001";
  const upperId = "51A110CA1D1C7000000000FF";
  assert.equal(safeReturn("/app"), "/app");
  assert.equal(safeReturn("/app/tu-dien"), "/app/tu-dien");
  assert.equal(signedInDestination("/app/tu-dien"), "/app/tu-dien");
  assert.equal(authUrl("login", "/app/tu-dien"), "/dang-nhap?returnTo=%2Fapp%2Ftu-dien");
  assert.equal(safeReturn("/app/tu-dien/kham-pha"), "/app/tu-dien/kham-pha");
  assert.equal(signedInDestination("/app/tu-dien/kham-pha"), "/app/tu-dien/kham-pha");

  for (const detail of [`/app/tu-dien/${lowerId}`, `/app/tu-dien/${upperId}`]) {
    assert.equal(safeReturn(detail), detail);
    assert.equal(signedInDestination(detail), detail);
    assert.equal(authUrl("login", detail), `/dang-nhap?returnTo=${encodeURIComponent(detail)}`);
  }

  for (const invalid of [
    "/app/tu-dien/",
    "/app/tu-dien/kham-pha/",
    "/app/tu-dien/kham-pha/extra",
    "/app/tu-dien/kham-pha?x=1",
    "/app/tu-dien/kham-pha#x",
    "/app/tu-dien/kham-pha-other",
    "/app/tu-dien/%6bham-pha",
    `/app/tu-dien/${lowerId}/`,
    `/app/tu-dien/${lowerId}/extra`,
    `/app/tu-dien/${"a".repeat(23)}`,
    `/app/tu-dien/${"a".repeat(25)}`,
    `/app/tu-dien/${"g".repeat(24)}`,
    `/app/tu-dien/${lowerId}?x=1`,
    `/app/tu-dien/${lowerId}#frag`,
    `/app/tu-dien/${lowerId}\n`,
    `/app/tu-dien//${lowerId}`,
    `//app/tu-dien/${lowerId}`,
    `/\\app/tu-dien/${lowerId}`,
    `/app/tu-dien/%351a110ca1d1c700000000001`,
    `https://example.invalid/app/tu-dien/${lowerId}`,
  ]) {
    assert.equal(safeReturn(invalid), undefined);
    assert.equal(signedInDestination(invalid), "/app");
  }
});

test("allowlists studying and topic returns and preserves only the Flutter study query", () => {
  const id = "51A110CA1D1C7000000000FF";
  const studying = "/app/tu-dien/dang-hoc";
  const topic = `/app/tu-dien/chu-de/${id}`;
  const history = "/app/tu-dien/lich-su-hoc-tap";
  for (const [route, flutter] of [
    [studying, "/learn?tab=1"],
    [topic, `/learn/topic/${id}`],
    [`${topic}?study=1`, `/learn/topic/${id}?study=1`],
    [history, "/learn/history"],
    [`${history}?entryId=${id}`, `/learn/history?entryId=${id}`],
    ["/app/tu-dien/tien-do", "/learn/insights"],
  ]) {
    assert.equal(safeReturn(route), route);
    assert.equal(safeReturn(flutter), route);
    assert.equal(signedInDestination(route), route);
  }
  for (const invalid of [
    `${studying}/`, `${studying}-extra`, `${studying}?tab=1`, `${topic}/`, `${topic}/extra`, `${topic}#study=1`,
    `${topic}?study=0`, `${topic}?study=1&study=1`, `${topic}?study=1\n`, `${topic}\n`,
    `/app/tu-dien/chu-de/%35${id.slice(1)}`, `/app/tu-dien/chu-de/${id.slice(1)}`,
    `${history}/`, `${history}?entryId=${id}&entryId=${id}`, `${history}?entryId=${id}\n`,
    `${history}?entryId=${id}#extra`, `${history}?entryId=${id.slice(1)}`, "/app/tu-dien/tien-do/extra",
  ]) {
    assert.equal(safeReturn(invalid), undefined);
    assert.equal(signedInDestination(invalid), "/app");
  }
});

test("returns to the collection list, detail, or picker without arbitrary paths", () => {
  const list = "/app/tu-dien/bo-suu-tap";
  const id = "51A110CA1D1C7000000000FF";
  const save = `${list}/them/${id}`;
  assert.equal(safeReturn(list), list);
  assert.equal(signedInDestination(save), save);
  assert.equal(signedInDestination(`${list}/${id}`), `${list}/${id}`);
  assert.equal(signedInDestination(`${list}/${id}/tu-rieng`), `${list}/${id}/tu-rieng`);
  assert.equal(signedInDestination(`${list}/kham-pha`), `${list}/kham-pha`);
  const code = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
  assert.equal(signedInDestination(`${list}/chia-se/${code}`), `${list}/chia-se/${code}`);
  for (const variant of [
    `${list}/`, `${list}/${id}/other`, `${list}/${id}/tu-rieng/`, `${list}/kham-pha/`,
    `${list}/chia-se/${code.toUpperCase()}`, `${list}/chia-se/${code}0`, `${list}/chia-se/${code}/extra`,
    `${save}/`, `${save}0`, `${save}?x=1`,
    `${save}\n`, `${list}/them/%35${id.slice(1)}`, `${list}/them/${id.slice(1)}g`,
  ]) assert.equal(safeReturn(variant), undefined);
});

test("allows only the migrated account and favorites return paths", () => {
  for (const path of ["/app/ho-so", "/app/ho-so/chinh-sua", "/app/ho-so/mat-khau", "/app/ho-so/quyen-rieng-tu",
    "/app/thong-bao", "/app/tu-dien/yeu-thich"]) {
    assert.equal(signedInDestination(path), path);
    assert.equal(safeReturn(`${path}?returnTo=//example.invalid`), undefined);
  }
});

test("returns to communication and conversation routes with exact paths", () => {
  const list = "/app/hoi-thoai";
  const id = "51a110ca1d1c700000000001";
  for (const [path, flutter] of [
    ["/app/giao-tiep", "/communicate"],
    ["/app/giao-tiep/ky-hieu-thanh-giong-noi", "/sign-to-speech"],
    ["/app/giao-tiep/giong-noi-thanh-ky-hieu", "/speech-to-sign"],
    ["/app/quan-tri", "/admin"],
    ["/app/quan-tri/noi-dung", "/staff/content"],
    ["/app/quan-tri/nguoi-dung", "/staff/users"],
    [`/app/quan-tri/noi-dung/${id}`, `/staff/content/${id}`],
    [`/app/quan-tri/nguoi-dung/${id.toUpperCase()}`, `/staff/users/${id.toUpperCase()}`],
    [list, "/history"],
    [`${list}/${id}`, `/conversations/${id}`],
    [`${list}/${id.toUpperCase()}`, `/conversations/${id.toUpperCase()}`],
  ]) {
    assert.equal(safeReturn(path), path);
    assert.equal(safeReturn(flutter), path);
    assert.equal(signedInDestination(path), path);
    assert.equal(authUrl("login", path), `/dang-nhap?returnTo=${encodeURIComponent(path)}`);
  }
  for (const path of [
    "/app/GIAO-TIEP", "/app/giao-tiep/extra", "/app/giao-tiep%2f",
    "/app/giao-tiep/ky-hieu-thanh-giong-noi/", "/app/giao-tiep/giong-noi-thanh-ky-hieu/extra",
    "/app/QUAN-TRI", "/app/quan-tri/", "/app/quan-tri/extra",
    "/app/quan-tri/noi-dung/", `/app/quan-tri/noi-dung/${id}/extra`, `/app/quan-tri/nguoi-dung/${id.slice(1)}`,
    "/app/Hoi-Thoai", `/app/HOI-THOAI/${id}`, `${list}/${id}/extra`,
    `${list}/${id}/`, `${list}/${id}\n`, `${list}/${id}?x=1`, `${list}/${id}#extra`,
    `${list}/${id.slice(1)}`, `${list}/${id}a`, `${list}/${id.slice(1)}g`,
    `${list}%2f${id}`, `${list}/%2F${id}`, `${list}//${id}`, `/${list}/${id}`,
  ]) {
    assert.equal(safeReturn(path), undefined);
    assert.equal(authUrl("login", path), "/dang-nhap");
    assert.equal(signedInDestination(path), "/app");
  }
});

test("maps rate limiting, lockout and invalid credentials without exposing upstream messages", () => {
  assert.match(authMessage("login", 429, "UNRECOGNIZED", "43"), /43 giây/);
  assert.match(authMessage("login", 423), /khóa/);
  assert.match(authMessage("login", 401, "AUTH_INVALID_CREDENTIALS"), /không đúng/);
  assert.match(authMessage("register", 409, "AUTH_EMAIL_ALREADY_EXISTS"), /đã được sử dụng/);
  assert.equal(authMessage("forgot", 500, "upstream private detail"), authMessage("forgot", 500));
  assert.doesNotMatch(authMessage("login", 429, undefined, "<script>"), /script/);
});

test("returns localized English validation, notices, and auth error messages without leaking details", () => {
  const invalid = validateAuth("register", { email: "bad", password: "short", displayName: "a", confirmation: "diff", accepted: false }, "en");
  assert.ok("errors" in invalid && invalid.errors);
  assert.match(invalid.errors.email ?? "", /valid email/i);
  assert.match(invalid.errors.password ?? "", /8–128 characters/i);
  assert.match(invalid.errors.displayName ?? "", /2–50 characters/i);
  assert.match(invalid.errors.confirmation ?? "", /don't match/i);
  assert.match(invalid.errors.accepted ?? "", /agree to the terms/i);

  assert.match(authNotice("registered", "en") ?? "", /Account created/i);
  assert.match(authNotice("expired", "en") ?? "", /session has expired/i);
  assert.match(authNotice("account-deleted", "en") ?? "", /closed.*retained/i);
  assert.equal(authNotice("unknown", "en"), undefined);

  assert.match(authMessage("login", 429, "TOO_MANY_REQUESTS", "43", "en"), /43s/);
  assert.match(authMessage("login", 423, "AUTH_ACCOUNT_LOCKED", undefined, "en"), /locked/i);
  assert.match(authMessage("login", 401, "AUTH_INVALID_CREDENTIALS", undefined, "en"), /Incorrect email or password/i);
  assert.match(authMessage("register", 409, "AUTH_EMAIL_ALREADY_EXISTS", undefined, "en"), /already in use/i);
  assert.match(authMessage("login", 403, "USER_DISABLED", undefined, "en"), /can't sign in/i);
  assert.match(authMessage("login", 400, "BAD_REQUEST", undefined, "en"), /doesn't have a password/i);
  assert.match(authMessage("oauth", 0, "OAUTH_CANCELLED", undefined, "en"), /canceled/i);
  assert.match(authMessage("oauth", 0, "OAUTH_ACCOUNT_COLLISION", undefined, "en"), /already exists/i);
  assert.match(authMessage("oauth", 0, "OAUTH_STATE_INVALID", undefined, "en"), /expired or is invalid/i);
  assert.match(authMessage("oauth", 0, "OAUTH_IDENTITY_INVALID", undefined, "en"), /Google account/i);
  assert.match(authMessage("oauth", 0, "OAUTH_DISABLED", undefined, "en"), /unavailable/i);
  assert.equal(authMessage("forgot", 500, "upstream private detail", undefined, "en"), authMessage("forgot", 500, "", undefined, "en"));
  assert.doesNotMatch(authMessage("login", 429, undefined, "<script>", "en"), /script/);
});

test("publishes only the Flutter JSON hints after validating server metadata", () => {
  const store = memory();
  assert.equal(publishSession(store, { id: "a".repeat(24), role: "staff", tokens: { accessToken: "test-value" } }), true);
  assert.deepEqual([...store.entries], [["flutter.user_id", JSON.stringify("a".repeat(24))], ["flutter.user_role", '"STAFF"']]);
  assert.equal(publishSession(store, { id: "broken", role: "admin" }), false);
  assert.equal(store.entries.size, 0);
  publishSession(store, { id: "a".repeat(24), role: "staff" });
  clearSessionHint(store);
  assert.equal(store.entries.size, 0);
});

test("removes partial restoration hints when writing the role fails", () => {
  const store = memory();
  assert.equal(publishSession({ ...store, setItem: (key, value) => {
    if (key === "flutter.user_role") throw new Error("storage blocked");
    store.setItem(key, value);
  } }, { id: "a".repeat(24), role: "USER" }), false);
  assert.equal(store.entries.size, 0);
});

test("session hint removal and account publication purge previous learning snapshots", () => {
  const local = memory();
  const tab = memory();
  const sessionStorage = {
    ...tab,
    get length() { return tab.entries.size; },
    key: (index: number) => [...tab.entries.keys()][index] ?? null,
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { sessionStorage } });
  try {
    for (const operation of [() => clearSessionHint(local), () => publishSession(local, { id: "b".repeat(24), role: "USER" })]) {
      local.setItem("flutter.user_id", JSON.stringify("a".repeat(24)));
      tab.setItem(`signvoice.home.learning.v1:${"a".repeat(24)}`, "private progress");
      tab.setItem("unrelated", "keep");
      operation();
      assert.deepEqual([...tab.entries], [["unrelated", "keep"]]);
    }
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
