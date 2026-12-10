// E2E verification for V3-HOME-WEB: Trang chủ (/app) — thẻ "Ôn tập hôm nay" và chuỗi ngày học.
// Uses intercepted API fixtures only; never writes to any real database.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const home = os.homedir();
const npxDir = path.join(home, "AppData/Local/npm-cache/_npx");
function findNpxModule(subpath) {
	if (!fs.existsSync(npxDir)) return undefined;
	for (const entry of fs.readdirSync(npxDir)) {
		const candidate = path.join(npxDir, entry, "node_modules", subpath);
		if (fs.existsSync(candidate)) return candidate;
	}
	return undefined;
}

const playwrightPath = process.env.W3_PLAYWRIGHT || findNpxModule("playwright") || "playwright";
const axePath = process.env.W3_AXE || findNpxModule("axe-core/axe.min.js");
const chromePath =
	process.env.W3_CHROME ||
	["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome"].find((p) => fs.existsSync(p));
const { chromium } = require(playwrightPath);

const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3199";
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname), "Use a loopback Next.js listener");
const screenshotDir = process.env.V4_HOME_SCREENSHOTS || process.env.V3_HOME_SCREENSHOTS || "";
const screenshotPrefix = process.env.HOME_SCREENSHOT_PREFIX || "V4-HOME";

const userId = "2123456789abcdef01234567";
const topicGiaoTiep = "51a110ca1d1c700000000001";
const topicGiaDinh = "51a110ca1d1c700000000002";
const wordId = "61a110ca1d1c700000000001";
const convId = "71a110ca1d1c700000000001";
const fixturesDir = path.join(__dirname, "fixtures");

const user = {
	_id: userId,
	id: userId,
	displayName: "Minh Anh",
	email: "v3-home-fixture@example.invalid",
	role: "USER",
	accountType: "LOCAL",
	isGuest: false,
	status: "ACTIVE",
};

function makeDays(activeOffsets) {
	const set = new Set(activeOffsets);
	const base = Date.parse("2026-11-29T00:00:00.000Z");
	return Array.from({ length: 7 }, (_, idx) => {
		const offset = 6 - idx;
		const date = new Date(base - offset * 86_400_000).toISOString().slice(0, 10);
		const active = set.has(offset);
		return {
			date,
			learned: active ? 2 : 0,
			newWords: active ? 2 : 0,
			reviewed: active && offset === 0 ? 3 : active ? 1 : 0,
		};
	});
}

const SCENARIOS = {
	due: {
		insights: {
			timeZone: "Asia/Ho_Chi_Minh",
			days: 7,
			today: { date: "2026-11-29", learned: 3, newWords: 3, reviewed: 2 },
			goals: { newWords: 5, reviewWords: 10 },
			activity: makeDays([0, 1, 2, 3]),
			lastQuizAt: "2026-11-29T09:00:00.000Z",
			weakWords: { items: [], pagination: { page: 1, pages: 1, total: 0 } },
		},
		progress: {
			summary: { total: 30, learning: 14, remembered: 10, review: 6, sentenceReview: 0 },
			items: [
				{
					topic: { _id: topicGiaDinh, name: "Gia đình" },
					summary: { total: 10, learning: 4, remembered: 4, review: 2 },
				},
				{
					topic: { _id: topicGiaoTiep, name: "Giao tiếp" },
					summary: { total: 20, learning: 10, remembered: 6, review: 4 },
				},
			],
			pagination: { page: 1, pageSize: 10, pages: 1, total: 2 },
		},
	},
	caught_up: {
		insights: {
			timeZone: "Asia/Ho_Chi_Minh",
			days: 7,
			today: { date: "2026-11-29", learned: 0, newWords: 0, reviewed: 0 },
			goals: { newWords: 5, reviewWords: 10 },
			activity: makeDays([1, 2, 3]),
			lastQuizAt: null,
			weakWords: { items: [], pagination: { page: 1, pages: 1, total: 0 } },
		},
		progress: {
			summary: { total: 20, learning: 14, remembered: 6, review: 0, sentenceReview: 0 },
			items: [
				{
					topic: { _id: topicGiaoTiep, name: "Giao tiếp" },
					summary: { total: 20, learning: 14, remembered: 6, review: 0 },
				},
			],
			pagination: { page: 1, pageSize: 10, pages: 1, total: 1 },
		},
	},
	new_learner: {
		insights: {
			timeZone: "Asia/Ho_Chi_Minh",
			days: 7,
			today: { date: "2026-11-29", learned: 0, newWords: 0, reviewed: 0 },
			goals: { newWords: 5, reviewWords: 10 },
			activity: makeDays([]),
			lastQuizAt: null,
			weakWords: { items: [], pagination: { page: 1, pages: 1, total: 0 } },
		},
		progress: {
			summary: { total: 0, learning: 0, remembered: 0, review: 0, sentenceReview: 0 },
			items: [],
			pagination: { page: 1, pageSize: 10, pages: 1, total: 0 },
		},
	},
};

async function runAxe(page, label) {
	if (!axePath || !fs.existsSync(axePath)) {
		throw new Error(`axe-core not found at ${axePath}`);
	}
	await page.evaluate(fs.readFileSync(axePath, "utf8"));
	const results = await page.evaluate(async () =>
		window.axe.run(document, {
			runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
		}),
	);
	if (results.violations.length > 0) {
		const summary = results.violations
			.map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`)
			.join("\n");
		throw new Error(`Axe violations on [${label}]:\n${summary}`);
	}
}

async function setTheme(page, theme) {
	await page.emulateMedia({ colorScheme: theme });
	await page.evaluate((mode) => {
		document.documentElement.dataset.theme = mode;
		document.documentElement.style.colorScheme = mode;
	}, theme);
	await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(() => Promise.all(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => {}))));
}

async function assertNoHorizontalOverflow(page, label) {
	const overflow = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth,
	}));
	assert.ok(
		overflow.scrollWidth <= overflow.clientWidth + 1,
		`Horizontal overflow on [${label}]: scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth}`,
	);
}

async function shot(page, name) {
	if (!screenshotDir) return;
	fs.mkdirSync(screenshotDir, { recursive: true });
	await page.screenshot({ path: path.join(screenshotDir, `${name}.png`), fullPage: false });
}

async function createMockContext(browser, initialMode, { viewport = { width: 1440, height: 960 }, reducedMotion = "no-preference" } = {}) {
	const context = await browser.newContext({
		viewport,
		colorScheme: "light",
		locale: "vi-VN",
		timezoneId: "Asia/Ho_Chi_Minh",
		reducedMotion,
	});
	const state = {
		mode: initialMode,
		learningCalls: 0,
		pendingInsights: null,
		pageErrors: [],
	};
	await context.addInitScript((uid) => {
		if (location.origin === "null") return;
		if (!sessionStorage.getItem("v3-home-e2e")) {
			localStorage.setItem("flutter.user_id", JSON.stringify(uid));
			localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
			sessionStorage.setItem("v3-home-e2e", "1");
		}
	}, userId);
	await context.route("**/sign-media/*", (route) =>
		route.fulfill({ path: path.join(fixturesDir, "sign.jpg") }),
	);
	await context.route("**/api/v1/**", async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const api = url.pathname.slice(7);
		const reply = (data, status = 200) => route.fulfill({ status, json: { success: true, data } });
		const fail = (status, code) => route.fulfill({ status, json: { success: false, error: { code } } });

		if (api === "/auth/refresh") return reply({ accessToken: "fixture-bearer" });
		if (api === "/auth/me" || api === "/users/profile") return reply(user);
		if (api === "/users/settings") return reply({ notificationsEnabled: true, avatarColor: 0 });
		if (api === "/users/me/deletion-request") return reply({ status: "NONE" });
		if (api === "/users/notifications") return reply({ items: [], unread: 0 });
		if (api === "/dictionary/popular") {
			return reply([
				{ _id: wordId, word: "Xin chào", thumbnailUrl: `/sign-media/${"1".repeat(64)}-1.jpg` },
				{ _id: "61a110ca1d1c700000000002", word: "Cảm ơn" },
			]);
		}
		if (api === "/conversations") {
			return reply({
				items: [
					{
						_id: convId,
						direction: "SIGN_TO_SPEECH",
						content: "Xin chào, rất vui được gặp bạn",
						createdAt: "2026-11-29T10:00:00.000Z",
					},
				],
				pagination: { page: 1, pages: 1, total: 1 },
			});
		}
		if (api === "/learning/topics") {
			return reply({
				items: [{ _id: topicGiaoTiep, name: "Giao tiếp", wordCount: 20, learnerCount: 15, enrolled: true }],
				pagination: { page: 1, pages: 1, total: 1 },
			});
		}
		if (api === "/learning/insights") {
			state.learningCalls += 1;
			if (state.pendingInsights) await state.pendingInsights;
			if (state.mode === "error") return fail(503, "SERVICE_UNAVAILABLE");
			return reply(SCENARIOS[state.mode].insights);
		}
		if (api === "/learning/review/queue") {
			if (state.pendingInsights) await state.pendingInsights;
			if (state.mode === "error") return fail(503, "SERVICE_UNAVAILABLE");
			const s = SCENARIOS[state.mode];
			const words = s.progress.summary.review;
			const reviewedToday = s.insights.today.reviewed;
			return reply({
				items: [], counts: { words, sentences: 0, total: words, reviewedToday, remaining: 10 - reviewedToday },
				dailyLimit: 10, timeZone: s.insights.timeZone, date: s.insights.today.date,
				estimatedMinutes: words > 0 ? 3 : 0, degraded: false, message: "",
			});
		}
		if (api === "/learning/progress") {
			if (state.mode === "error") return fail(503, "SERVICE_UNAVAILABLE");
			return reply(SCENARIOS[state.mode].progress);
		}
		if (api === "/learning/today") {
			if (state.mode === "error") return fail(503, "SERVICE_UNAVAILABLE");
			const s = SCENARIOS[state.mode].insights;
			return reply({ timeZone: s.timeZone, today: s.today, goals: s.goals, lastQuizAt: s.lastQuizAt });
		}
		return reply({ items: [], pagination: { page: 1, pages: 1, total: 0 } });
	});

	const page = await context.newPage();
	page.on("pageerror", (err) => state.pageErrors.push(err.message));
	return { context, page, state };
}

async function run() {
	const browser = await chromium.launch({
		executablePath: chromePath,
		headless: true,
	});
	try {
		// 1. DUE state: desktop 1440 (light + dark), mobile 390 (light + dark), axe, session cache
		{
			const { context, page, state } = await createMockContext(browser, "due");
			await page.goto(`${site}/app`);
			const card = page.getByTestId("home-review-card");
			await card.waitFor();
			assert.equal(await card.getAttribute("data-mode"), "due");
			assert.equal(await page.getByTestId("home-review-due-count").textContent(), "6");
			const topTopicText = await page.getByTestId("home-review-top-topic").textContent();
			assert.match(topTopicText ?? "", /Giao tiếp \(4 từ\)/);
			assert.match(topTopicText ?? "", /1 chủ đề khác/);
			const cta = page.getByTestId("home-review-cta");
			assert.equal(await cta.getAttribute("href"), "/app/tu-dien/on-tap/hom-nay");
			assert.equal(((await cta.textContent()) ?? "").trim(), "Ôn hôm nay");
			const streakText = await page.getByTestId("home-review-streak").textContent();
			assert.match(streakText ?? "", /4 ngày liên tiếp/);
			assert.match(streakText ?? "", /Đã giữ nhịp hôm nay/);
			const goalsText = await page.getByTestId("home-review-goals").textContent();
			assert.match(goalsText ?? "", /3\/5/);
			assert.match(goalsText ?? "", /2\/10/);
			assert.doesNotMatch(goalsText ?? "", /Mục tiêu hôm nay/, "Review card should not repeat the detailed DailyGoals heading");
			assert.equal(await card.locator(".home-review-goal-track").count(), 0, "Review card should not repeat detailed goal progress bars");
			await page.getByTestId("home-goals").waitFor();
			assert.match((await page.getByTestId("home-goals").textContent()) ?? "", /Đã học 3\/5 từ mới/);
			const activityButtons = page.getByTestId("home-activity").locator(".home-chart-columns button");
			assert.equal(await activityButtons.count(), 7);
			const chartCheck = await activityButtons.evaluateAll((buttons) =>
				buttons.map((btn) => ({
					ariaLabel: btn.getAttribute("aria-label"),
					visibleDate: btn.querySelector(":scope > span:last-child")?.firstChild?.textContent?.trim() ?? "",
					text: btn.querySelector(":scope > span:last-child")?.textContent?.trim() ?? "",
				})),
			);
			for (const entry of chartCheck) {
				assert.equal(entry.ariaLabel, null, "Activity column button should rely on content + sr-only instead of aria-label");
				assert.ok(entry.visibleDate.length > 0 && entry.text.startsWith(entry.visibleDate), `Accessible text "${entry.text}" must start with visible date "${entry.visibleDate}"`);
			}
			const liveText = await page.getByTestId("home-review-live").textContent();
			assert.match(liveText ?? "", /6 mục đến hạn, ước tính 3 phút/);

			await setTheme(page, "light");
			await assertNoHorizontalOverflow(page, "due-desktop-light");
			await runAxe(page, "due-desktop-light");
			await shot(page, `${screenshotPrefix}-due-desktop-light`);

			await setTheme(page, "dark");
			await runAxe(page, "due-desktop-dark");
			await shot(page, `${screenshotPrefix}-due-desktop-dark`);

			// Session cache check: navigate to /app/tu-dien then back to /app via sidebar nav -> no extra API call
			const callsBeforeNav = state.learningCalls;
			await page.getByRole("navigation").locator('a[href="/app/tu-dien"]').click();
			await page.waitForURL(`${site}/app/tu-dien`);
			await page.getByRole("navigation").getByRole("link", { name: "Trang chủ" }).click();
			await page.waitForURL(`${site}/app`);
			await page.getByTestId("home-review-card").waitFor();
			assert.equal(state.learningCalls, callsBeforeNav, "Session cache should avoid redundant insights fetch on return");

			// Mobile 390 light + dark
			await page.setViewportSize({ width: 390, height: 844 });
			await page.getByTestId("home-review-card").waitFor();
			await setTheme(page, "light");
			await assertNoHorizontalOverflow(page, "due-mobile-light");
			await runAxe(page, "due-mobile-light");
			await shot(page, `${screenshotPrefix}-due-mobile-light`);

			await setTheme(page, "dark");
			await runAxe(page, "due-mobile-dark");
			await shot(page, `${screenshotPrefix}-due-mobile-dark`);

			assert.deepEqual(state.pageErrors, []);
			await context.close();
			console.log("PASS scenario 1: due (desktop 1440 + mobile 390, light/dark, axe 0, session cache)");
		}

		// 2. CAUGHT UP state: 0 due, positive copy, continue lesson suggestion, yesterday streak preserved
		{
			const { context, page, state } = await createMockContext(browser, "caught_up", { reducedMotion: "reduce" });
			await page.goto(`${site}/app`);
			const card = page.getByTestId("home-review-card");
			await card.waitFor();
			assert.equal(await card.getAttribute("data-mode"), "caught_up");
			assert.match((await card.textContent()) ?? "", /Bạn đã ôn xong hôm nay/);
			const continueContext = page.getByTestId("home-review-continue-context");
			assert.match((await continueContext.textContent()) ?? "", /Giao tiếp/);
			assert.match((await continueContext.textContent()) ?? "", /Bài 7/);
			const cta = page.getByTestId("home-review-cta");
			assert.equal(((await cta.textContent()) ?? "").trim(), "Học tiếp");
			assert.match((await cta.getAttribute("aria-label")) ?? "", /Học tiếp: Giao tiếp, bài 7/);
			assert.equal(await cta.getAttribute("href"), `/app/tu-dien/chu-de/${topicGiaoTiep}?study=1`);
			const streakText = await page.getByTestId("home-review-streak").textContent();
			assert.match(streakText ?? "", /3 ngày liên tiếp/);
			assert.match(streakText ?? "", /Học 1 bài hôm nay để nối tiếp/);

			// Verify reduced motion disables transitions on review card
			const transition = await card.evaluate((el) => getComputedStyle(el).transitionDuration);
			assert.ok(transition === "0s" || transition === "0ms", `Expected no transition under reduced motion, got ${transition}`);

			await setTheme(page, "light");
			await assertNoHorizontalOverflow(page, "caught-up-desktop-light");
			await runAxe(page, "caught-up-desktop-light");
			await shot(page, `${screenshotPrefix}-caught-up-desktop-light`);

			await page.setViewportSize({ width: 390, height: 844 });
			await page.getByTestId("home-review-card").waitFor();
			await assertNoHorizontalOverflow(page, "caught-up-mobile-light");
			await runAxe(page, "caught-up-mobile-light");
			await shot(page, `${screenshotPrefix}-caught-up-mobile-light`);

			assert.deepEqual(state.pageErrors, []);
			await context.close();
			console.log("PASS scenario 2: caught_up (continue lesson link, gentle streak, reduced-motion, axe 0)");
		}

		// 3. NEW LEARNER state: nothing studied yet, non-punitive 0-streak copy
		{
			const { context, page, state } = await createMockContext(browser, "new_learner");
			await page.goto(`${site}/app`);
			const card = page.getByTestId("home-review-card");
			await card.locator('[data-mode="new_learner"]').waitFor();
			assert.equal(await card.getAttribute("data-mode"), "new_learner");
			const cta = page.getByTestId("home-review-cta");
			assert.match((await cta.textContent()) ?? "", /Bắt đầu học chủ đề đầu tiên/);
			assert.equal(await cta.getAttribute("href"), "/app/tu-dien");
			const cardText = (await card.textContent()) ?? "";
			assert.doesNotMatch(cardText, /mất chuỗi|thất bại|bỏ lỡ/i, "0-streak copy must never be negative");

			await setTheme(page, "light");
			await assertNoHorizontalOverflow(page, "new-learner-desktop-light");
			await runAxe(page, "new-learner-desktop-light");
			await shot(page, `${screenshotPrefix}-new-learner-desktop-light`);

			await page.setViewportSize({ width: 390, height: 844 });
			await assertNoHorizontalOverflow(page, "new-learner-mobile-light");
			await runAxe(page, "new-learner-mobile-light");

			assert.deepEqual(state.pageErrors, []);
			await context.close();
			console.log("PASS scenario 3: new_learner (first topic CTA, non-negative 0-streak, axe 0)");
		}

		// 4. LOADING (non-blocking), ERROR + RETRY, and OFFLINE fallback
		{
			const { context, page, state } = await createMockContext(browser, "due");
			let releasePending;
			state.pendingInsights = new Promise((resolve) => {
				releasePending = resolve;
			});
			await page.goto(`${site}/app`);
			await page.getByTestId("home-review-skeleton").waitFor();
			// Dictionary & history must render unblocked while learning card is loading
			await page.getByTestId("home-dictionary").getByRole("link", { name: "Xin chào", exact: true }).waitFor();
			await page.getByText("Xin chào, rất vui được gặp bạn", { exact: true }).waitFor();
			state.mode = "error";
			releasePending();
			state.pendingInsights = null;

			const errorCard = page.getByTestId("home-review-error");
			await errorCard.waitFor();
			await setTheme(page, "light");
			await runAxe(page, "error-desktop-light");
			await shot(page, `${screenshotPrefix}-error-desktop-light`);

			// Retry recovers cleanly
			state.mode = "due";
			await errorCard.getByRole("button", { name: "Thử lại" }).click();
			await page.getByTestId("home-review-card").waitFor();

			// Simulate going offline with cached data already loaded -> shows subtle offline banner
			await context.setOffline(true);
			await page.evaluate(() => window.dispatchEvent(new Event("offline")));
			await page.getByTestId("home-review-stale").waitFor();
			assert.match((await page.getByTestId("home-review-stale").textContent()) ?? "", /Đang ngoại tuyến/);
			await runAxe(page, "offline-cached-desktop-light");

			await context.setOffline(false);
			assert.deepEqual(state.pageErrors, []);
			await context.close();
			console.log("PASS scenario 4: non-blocking loading, error + retry recovery, offline fallback, axe 0");
		}
	} finally {
		await browser.close();
	}
}

module.exports = {createMockContext, runAxe, assertNoHorizontalOverflow, shot, chromium, chromePath, site, SCENARIOS};

if (require.main === module) run().catch((err) => {
	console.error(err);
	process.exit(1);
});
