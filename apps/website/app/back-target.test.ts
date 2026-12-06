import assert from "node:assert/strict";
import { test } from "node:test";
import {
	backLabelForPath,
	isSameOriginUrl,
	safeFromPath,
} from "../lib/back-target.ts";

test("safeFromPath accepts valid internal /app/ paths with optional query and hash", () => {
	assert.equal(safeFromPath("/app/giao-tiep"), "/app/giao-tiep");
	assert.equal(
		safeFromPath("/app/giao-tiep/giong-noi-thanh-ky-hieu"),
		"/app/giao-tiep/giong-noi-thanh-ky-hieu",
	);
	assert.equal(
		safeFromPath("/app/tu-dien/kham-pha?search=xin+ch%C3%A0o&page=2"),
		"/app/tu-dien/kham-pha?search=xin+ch%C3%A0o&page=2",
	);
	assert.equal(safeFromPath("/app/hoi-thoai/51a110ca1d1c700000000001"), "/app/hoi-thoai/51a110ca1d1c700000000001");
	assert.equal(safeFromPath("/app/tu-dien#top"), "/app/tu-dien#top");
});

test("safeFromPath rejects empty, non-/app/, protocol-relative, scheme, backslash, traversal, and control chars", () => {
	const invalid: Array<string | null | undefined> = [
		null,
		undefined,
		"",
		"/",
		"/app",
		"/app-evil",
		"/tu-dien",
		"/dang-nhap",
		"//evil.example/app/giao-tiep",
		"/app//evil.example",
		"https://evil.example/app/giao-tiep",
		"http://localhost:3000/app/giao-tiep",
		"javascript:alert(1)",
		"/app/giao-tiep?next=https://evil.example",
		"/app/giao-tiep?next=javascript:alert(1)",
		"/app/\\evil.example",
		"/app/giao-tiep\\foo",
		"/app/../dang-nhap",
		"/app/giao-tiep/../../tu-dien",
		"/app/giao-tiep\r\nSet-Cookie: a=1",
		" /app/giao-tiep",
		"/app/giao-tiep\t",
	];
	for (const input of invalid) {
		assert.equal(safeFromPath(input), null, `Expected null for: ${JSON.stringify(input)}`);
	}
});

test("backLabelForPath derives readable Vietnamese breadcrumb labels", () => {
	assert.equal(backLabelForPath(null), "Học tập");
	assert.equal(backLabelForPath("/app/tu-dien"), "Học tập");
	assert.equal(backLabelForPath("/app/tu-dien/dang-hoc"), "Học tập");
	assert.equal(backLabelForPath("/app/tu-dien/kham-pha?search=xin#top"), "Từ điển");
	assert.equal(backLabelForPath("/app/giao-tiep"), "Giao tiếp");
	assert.equal(backLabelForPath("/app/giao-tiep/giong-noi-thanh-ky-hieu"), "Giao tiếp");
	assert.equal(backLabelForPath("/app/hoi-thoai/123"), "Hội thoại");
	assert.equal(backLabelForPath("/app/tu-dien/yeu-thich"), "Yêu thích");
	assert.equal(backLabelForPath("/app/tu-dien/bo-suu-tap/123"), "Bộ sưu tập");
	assert.equal(backLabelForPath("/app/tu-dien/kham-pha"), "Từ điển");
});

test("isSameOriginUrl matches only exact origins", () => {
	assert.equal(isSameOriginUrl("https://signvoice.vn/app/giao-tiep", "https://signvoice.vn"), true);
	assert.equal(isSameOriginUrl("https://evil.example/app/giao-tiep", "https://signvoice.vn"), false);
	assert.equal(isSameOriginUrl("about:blank", "http://127.0.0.1:3000"), false);
	assert.equal(isSameOriginUrl("", "http://127.0.0.1:3000"), false);
});
