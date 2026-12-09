// Fixture-only regression: run against an isolated loopback Next server.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

const origin = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3517";
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname));
const output = process.env.W3_OUTPUT_DIR || path.join(__dirname, "../../../output/playwright");
const id = "51a110ca1d1c700000000001";
const userId = "51a110ca1d1c700000000099";
const video = fs.readFileSync(path.join(__dirname, "fixtures/sign.mp4"));
const image = fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg"));

(async () => {
	fs.mkdirSync(output, { recursive: true });
	const browser = await chromium.launch({
		headless: true,
		executablePath: process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe",
	});
	try {
		const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
		const errors = [];
		const mediaRequests = [];
		let mediaOrigin = "http://localhost:3003";
		await context.addInitScript(({ userId }) => {
			localStorage.setItem("flutter.user_id", JSON.stringify(userId));
			localStorage.setItem("flutter.user_role", JSON.stringify("ADMIN"));
			localStorage.setItem("signvoice.member", JSON.stringify(userId));
			localStorage.setItem(`signvoice.first_run.v1:${userId}`, "seen");
		}, { userId });
		await context.route("**/*", async (route) => {
			const url = new URL(route.request().url());
			assert.equal(url.origin, origin, "all browser requests stay on the fixture origin");
			if (url.pathname.startsWith("/sign-media/")) {
				mediaRequests.push(url.href);
				return route.fulfill({ contentType: url.pathname.endsWith(".mp4") ? "video/mp4" : "image/jpeg", body: url.pathname.endsWith(".mp4") ? video : image });
			}
			if (!url.pathname.startsWith("/api/v1/")) return route.continue();
			const respond = (data) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ success: true, data }) });
			if (url.pathname.endsWith("/auth/refresh")) return respond({ accessToken: "fixture-token" });
			if (url.pathname.endsWith("/auth/me")) return respond({ id: userId, displayName: "Quản trị viên QA", role: "ADMIN", permissions: ["admin:access", "dictionary:read", "dictionary:write", "content:publish"], isGuest: false, accountType: "LOCAL" });
			if (url.pathname.endsWith("/users/me/deletion-request")) return respond({ pending: false, status: "NONE" });
			if (url.pathname.endsWith("/categories")) return respond([]);
			if (url.pathname.endsWith("/content-review")) return respond({
				items: [{ _id: id, word: "Xin chào", definition: "Lời chào thân thiện khi gặp mặt.", usageExample: "Xin chào bạn.", status: "PUBLISHED", videoUrl: `${mediaOrigin}/sign-media/REVFIX-sign.mp4`, thumbnailUrl: `${mediaOrigin}/sign-media/REVFIX-sign.jpg`, contentSource: "HUMAN", priority: 2, priorityReason: "UNREVIEWED", editorialReview: { status: "UNREVIEWED", version: 1 }, mediaRights: { state: "UNKNOWN" } }],
				nextCursor: null,
				pagination: { page: 1, pages: 1, total: 1, limit: 20 },
			});
			return respond({ items: [], unread: 0 });
		});
		const page = await context.newPage();
		page.on("pageerror", (error) => errors.push(error.message));
		page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
		for (const storedOrigin of ["http://localhost:3003", "http://localhost:3000", "https://signvoice.id.vn", ""]) {
			mediaOrigin = storedOrigin;
			await page.goto(`${origin}/app/quan-tri/duyet-noi-dung`);
			await page.getByTestId(`review-row-${id}`).waitFor();
			const player = page.locator("video");
			assert.equal(await player.getAttribute("src"), "/sign-media/REVFIX-sign.mp4");
			assert.equal(await player.getAttribute("poster"), "/sign-media/REVFIX-sign.jpg");
			assert.equal(await page.getByTestId(`review-row-${id}`).getByText("Chưa duyệt", { exact: true }).count(), 1);
			assert.equal(await page.locator(".cr-detail-header").getByText("Chưa duyệt", { exact: true }).count(), 1);
			assert.equal(await page.locator(".cr-detail-header").getByText("Ưu tiên: Chưa duyệt", { exact: true }).count(), 0);
			await player.evaluate((el) => { el.muted = true; return el.play(); });
			await page.waitForFunction(() => { const el = document.querySelector("video"); return el && !el.paused && el.currentTime > 0.1 && el.readyState >= 2 && !el.error; });
			console.log(JSON.stringify({ storedOrigin, playback: await player.evaluate((el) => ({ src: el.currentSrc, currentTime: el.currentTime, paused: el.paused, readyState: el.readyState })) }));
			await page.screenshot({ path: path.join(output, `REVFIX-playing-${storedOrigin.includes("3000") ? "3000" : storedOrigin.includes("3003") ? "3003" : storedOrigin ? "https" : "relative"}.png`), fullPage: true });
		}
		assert.equal(errors.length, 0, errors.join("\n"));
		assert.ok(mediaRequests.length >= 4);
		console.log("REVFIX: four origins play; video/poster same-origin; duplicate badges absent; zero browser errors.");
	} finally {
		await browser.close();
	}
})().catch((error) => { console.error(error); process.exitCode = 1; });
