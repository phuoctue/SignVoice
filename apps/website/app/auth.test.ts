import assert from "node:assert/strict";
import { test } from "node:test";
import { authMessage, authUrl, legacyAuth, legacyDestination, safeReturn, signedInDestination, validateAuth } from "../lib/auth-rules.ts";
import { clearSessionHint, finishGuestOperation, guestOperation, publishSession } from "../lib/auth-session.ts";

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

test("allowlists known Flutter destinations and replaces invalid ones with dashboard", () => {
  const shared = `/collections/shared/${"a".repeat(32)}`;
  assert.equal(legacyDestination(shared), `/legacy-web#${shared}`);
  assert.equal(authUrl("register", "/profile"), "/dang-ky?returnTo=%2Fprofile");
  assert.equal(authUrl("login", "/app"), "/dang-nhap?returnTo=%2Fapp");
  assert.equal(legacyDestination("/app"), "/legacy-web#/dashboard");
  for (const input of ["//external.invalid", "/\\external.invalid", "/%2f%2fexternal.invalid", "/profile?r=//external.invalid",
    "javascript:alert(1)", "https://local.invalid/profile", ["/profile", "/dashboard"], "/profile\n", "/admin/users", "/oauth-complete",
    "/app/", "/app/unknown", "/app?returnTo=/profile", "/app#fragment"]) {
    assert.equal(legacyDestination(input), "/legacy-web#/dashboard");
    assert.equal(authUrl("login", input), "/dang-nhap");
    assert.equal(signedInDestination(input), "/app");
  }
});

test("sends signed-in users to Next Home or an allowlisted Flutter screen", () => {
  for (const input of [undefined, "/app", "/dashboard", "/home"]) {
    assert.equal(signedInDestination(input), "/app");
  }
  for (const path of ["/dictionary", "/learn", "/profile", "/collections", `/collections/shared/${"a".repeat(32)}`]) {
    assert.equal(signedInDestination(path), `/legacy-web#${path}`);
  }
  assert.equal(authUrl("login", "/home"), "/dang-nhap");
});

test("allowlists /app/tu-dien and /app/tu-dien/<24-hex> in safeReturn while rejecting invalid variants", () => {
  const lowerId = "51a110ca1d1c700000000001";
  const upperId = "51A110CA1D1C7000000000FF";
  assert.equal(safeReturn("/app"), "/app");
  assert.equal(safeReturn("/app/tu-dien"), "/app/tu-dien");
  assert.equal(signedInDestination("/app/tu-dien"), "/app/tu-dien");
  assert.equal(legacyDestination("/app/tu-dien"), "/legacy-web#/dictionary");
  assert.equal(authUrl("login", "/app/tu-dien"), "/dang-nhap?returnTo=%2Fapp%2Ftu-dien");
  assert.equal(safeReturn("/app/tu-dien/kham-pha"), "/app/tu-dien/kham-pha");
  assert.equal(signedInDestination("/app/tu-dien/kham-pha"), "/app/tu-dien/kham-pha");
  assert.equal(legacyDestination("/app/tu-dien/kham-pha"), "/legacy-web#/dictionary/browse");
  assert.equal(legacyAuth("login", "/app/tu-dien/kham-pha"), "/legacy-web#/login?returnTo=%2Fdictionary%2Fbrowse");

  for (const detail of [`/app/tu-dien/${lowerId}`, `/app/tu-dien/${upperId}`]) {
    assert.equal(safeReturn(detail), detail);
    assert.equal(signedInDestination(detail), detail);
    assert.equal(legacyDestination(detail), `/legacy-web#/dictionary/${detail.slice(13)}`);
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
    assert.equal(legacyDestination(invalid), "/legacy-web#/dashboard");
  }
});

test("sends Flutter auth back to the same dictionary entry", () => {
  const id = "51A110CA1D1C7000000000FF";
  for (const mode of ["login", "register"] as const) {
    assert.equal(legacyAuth(mode, `/app/tu-dien/${id}`), `/legacy-web#/${mode}?returnTo=%2Fdictionary%2F${id}`);
    assert.equal(legacyAuth(mode, "/app/tu-dien"), `/legacy-web#/${mode}?returnTo=%2Fdictionary`);
    assert.equal(legacyAuth(mode, "/profile"), `/legacy-web#/${mode}?returnTo=%2Fprofile`);
    assert.equal(legacyAuth(mode), `/legacy-web#/${mode}`);
  }
});

test("allowlists studying and topic returns and preserves only the Flutter study query", () => {
  const id = "51A110CA1D1C7000000000FF";
  const studying = "/app/tu-dien/dang-hoc";
  const topic = `/app/tu-dien/chu-de/${id}`;
  const history = "/app/tu-dien/lich-su-hoc-tap";
  for (const [route, legacy] of [
    [studying, "/learn?tab=1"],
    [topic, `/learn/topic/${id}`],
    [`${topic}?study=1`, `/learn/topic/${id}?study=1`],
    [history, "/learn/history"],
    [`${history}?entryId=${id}`, `/learn/history?entryId=${id}`],
    ["/app/tu-dien/tien-do", "/learn/insights"],
  ]) {
    assert.equal(safeReturn(route), route);
    assert.equal(signedInDestination(route), route);
    assert.equal(legacyDestination(route), `/legacy-web#${legacy}`);
    assert.equal(legacyAuth("login", route), `/legacy-web#/login?returnTo=${encodeURIComponent(legacy)}`);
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
  assert.equal(legacyDestination(list), "/legacy-web#/learn?tab=2");
  assert.equal(legacyDestination(save), `/legacy-web#/collections/save/${id}`);
  assert.equal(signedInDestination(`${list}/${id}`), `${list}/${id}`);
  assert.equal(legacyDestination(`${list}/${id}/them`), `/legacy-web#/collections/${id}/add`);
  assert.equal(signedInDestination(`${list}/${id}/tu-rieng`), `${list}/${id}/tu-rieng`);
  assert.equal(legacyDestination(`${list}/${id}/tu-rieng`), `/legacy-web#/collections/${id}/personal`);
  assert.equal(signedInDestination(`${list}/kham-pha`), `${list}/kham-pha`);
  assert.equal(legacyDestination(`${list}/kham-pha`), "/legacy-web#/collections/discover");
  const code = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
  assert.equal(signedInDestination(`${list}/chia-se/${code}`), `${list}/chia-se/${code}`);
  assert.equal(legacyDestination(`${list}/chia-se/${code}`), `/legacy-web#/collections/shared/${code}`);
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
  for (const [path, legacy] of [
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
    assert.equal(signedInDestination(path), path);
    assert.equal(authUrl("login", path), `/dang-nhap?returnTo=${encodeURIComponent(path)}`);
    assert.equal(legacyDestination(path), `/legacy-web#${legacy}`);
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

test("reuses the Flutter grant operation and records a confirmed conflict observation", () => {
  const store = memory();
  const first = guestOperation(store);
  assert.match(first.deviceKey, /^[a-f0-9]{64}$/);
  assert.match(first.requestKey, /^[a-f0-9]{64}$/);
  assert.equal(first.expectedLastGrantAt, null);
  assert.deepEqual(guestOperation(store), first);
  finishGuestOperation(store, first.requestKey, "2026-11-21T09:30:00.000Z");
  const next = guestOperation(store);
  assert.equal(next.deviceKey, first.deviceKey);
  assert.notEqual(next.requestKey, first.requestKey);
  assert.equal(next.expectedLastGrantAt, "2026-11-20T09:30:00.000Z");
  store.setItem("flutter.signvoice_guest_grant_pending", JSON.stringify(JSON.stringify({ confirmDiscard: true })));
  assert.throws(() => guestOperation(store));
});
