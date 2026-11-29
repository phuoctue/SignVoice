// E2E verification for V3-REVIEW-UI: Admin "Duyệt nội dung" + learner AI draft transparency labels.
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

const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3198";
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname), "Use a loopback Next.js listener");
const screenshotDir = process.env.V3_REVIEW_SCREENSHOTS || "E:/WorkSpace/SignVoice/Image";
const fixturesDir = path.join(__dirname, "fixtures");

const adminId = "51a110ca1d1c700000000001";
const userId = "51a110ca1d1c700000000003";
const catGiaoTiep = "51a110ca1d1c700000000021";
const catGiaDinh = "51a110ca1d1c700000000022";
const entry1Id = "51a110ca1d1c700000000031";
const entry2Id = "51a110ca1d1c700000000032";
const entry3Id = "51a110ca1d1c700000000033";
const entryHumanId = "51a110ca1d1c700000000034";
const mediaHash = "a".repeat(64);
const AI_LABEL = "Nghĩa tham khảo (soạn bằng AI, đang chờ biên tập)";

function makeSeedEntries() {
	return [
		{
			_id: entry1Id,
			word: "Xin chào",
			definition: "Lời chào thông dụng khi gặp gỡ người khác trong giao tiếp hàng ngày.",
			usageExample: "Xin chào, rất vui được gặp bạn hôm nay.",
			notes: "Nguồn: QIPEDC",
			status: "PUBLISHED",
			categoryId: { _id: catGiaoTiep, name: "Giao tiếp", slug: "giao-tiep" },
			videoUrl: `/sign-media/${mediaHash}.mp4`,
			thumbnailUrl: `/sign-media/${mediaHash}.jpg`,
			imageUrls: [`/sign-media/${mediaHash}-1.jpg`, `/sign-media/${mediaHash}-2.jpg`],
			contentSource: "AI_DRAFT",
			contentReview: { needsReview: true },
			createdBy: adminId,
			updatedAt: "2026-11-29T10:00:00.000Z",
		},
		{
			_id: entry2Id,
			word: "Cảm ơn",
			definition: "Lời bày tỏ sự trân trọng và biết ơn khi nhận được giúp đỡ.",
			usageExample: "Cảm ơn bạn đã hướng dẫn tôi học ký hiệu.",
			notes: "Nguồn: QIPEDC",
			status: "PUBLISHED",
			categoryId: { _id: catGiaoTiep, name: "Giao tiếp", slug: "giao-tiep" },
			videoUrl: `/sign-media/${mediaHash}.mp4`,
			thumbnailUrl: `/sign-media/${mediaHash}.jpg`,
			imageUrls: [`/sign-media/${mediaHash}-1.jpg`],
			contentSource: "AI_DRAFT",
			contentReview: { needsReview: true },
			createdBy: adminId,
			updatedAt: "2026-11-29T09:30:00.000Z",
		},
		{
			_id: entry3Id,
			word: "Gia đình",
			definition: "Tập hợp những người thân cùng chung sống và gắn bó với nhau.",
			usageExample: "Cuối tuần gia đình tôi thường sum họp ăn tối.",
			notes: "Nguồn: QIPEDC",
			status: "PUBLISHED",
			categoryId: { _id: catGiaDinh, name: "Gia đình", slug: "gia-dinh" },
			videoUrl: `/sign-media/${mediaHash}.mp4`,
			thumbnailUrl: `/sign-media/${mediaHash}.jpg`,
			imageUrls: [`/sign-media/${mediaHash}-1.jpg`],
			contentSource: "AI_DRAFT",
			contentReview: { needsReview: true },
			createdBy: adminId,
			updatedAt: "2026-11-29T09:00:00.000Z",
		},
		{
			_id: entryHumanId,
			word: "Tạm biệt",
			definition: "Lời chào lịch sự trước khi rời đi hoặc kết thúc cuộc trò chuyện.",
			usageExample: "Tạm biệt nhé, hẹn gặp lại vào ngày mai.",
			notes: "Nguồn: QIPEDC",
			status: "PUBLISHED",
			categoryId: { _id: catGiaoTiep, name: "Giao tiếp", slug: "giao-tiep" },
			videoUrl: `/sign-media/${mediaHash}.mp4`,
			thumbnailUrl: `/sign-media/${mediaHash}.jpg`,
			imageUrls: [`/sign-media/${mediaHash}-1.jpg`],
			contentSource: "HUMAN",
			contentReview: { needsReview: false, reviewedAt: "2026-11-28T14:20:00.000Z", reviewedBy: adminId },
			createdBy: adminId,
			updatedAt: "2026-11-28T14:20:00.000Z",
		},
	];
}

function computeCounts(list) {
	const counts = {
		byContentSource: { AI_DRAFT: 0, HUMAN: 0, UNKNOWN: 0 },
		byNeedsReview: { true: 0, false: 0 },
	};
	for (const item of list) {
		const src = item.contentSource || "UNKNOWN";
		counts.byContentSource[src] = (counts.byContentSource[src] || 0) + 1;
		counts.byNeedsReview[item.contentReview?.needsReview ? "true" : "false"] += 1;
	}
	return counts;
}

async function runAxe(page, label) {
	if (!axePath || !fs.existsSync(axePath)) {
		throw new Error(`axe-core not found at ${axePath}`);
	}
	const hasAxe = await page.evaluate(() => Boolean(window.axe));
	if (!hasAxe) {
		await page.evaluate(fs.readFileSync(axePath, "utf8"));
	}
	const results = await page.evaluate(async () =>
		window.axe.run(document, {
			runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "best-practice"] },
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

async function createMockContext(browser, role, { viewport = { width: 1440, height: 900 }, reducedMotion = "no-preference" } = {}) {
	const context = await browser.newContext({
		viewport,
		colorScheme: "light",
		locale: "vi-VN",
		timezoneId: "Asia/Ho_Chi_Minh",
		reducedMotion,
	});

	const account =
		role === "ADMIN"
			? {
					_id: adminId,
					id: adminId,
					displayName: "Quản trị viên",
					email: "admin-fixture@example.invalid",
					role: "ADMIN",
					accountType: "LOCAL",
					isGuest: false,
					status: "ACTIVE",
				}
			: {
					_id: userId,
					id: userId,
					displayName: "Người học",
					email: "learner-fixture@example.invalid",
					role: "USER",
					accountType: "LOCAL",
					isGuest: false,
					status: "ACTIVE",
				};

	const state = {
		entries: makeSeedEntries(),
		patchCalls: [],
		nextPatchError: null,
		pageErrors: [],
	};

	await context.addInitScript(
		({ uid, userRole }) => {
			if (location.origin === "null") return;
			if (!sessionStorage.getItem("v3-review-e2e")) {
				localStorage.setItem("flutter.user_id", JSON.stringify(uid));
				localStorage.setItem("flutter.user_role", JSON.stringify(userRole));
				sessionStorage.setItem("v3-review-e2e", "1");
			}
		},
		{ uid: account.id, userRole: account.role },
	);

	await context.route("**/sign-media/*.jpg", (route) =>
		route.fulfill({ path: path.join(fixturesDir, "sign.jpg") }),
	);
	await context.route("**/sign-media/*.mp4", (route) =>
		route.fulfill({ status: 200, contentType: "video/mp4", body: Buffer.alloc(0) }),
	);

	await context.route("**/api/v1/**", async (route) => {
		const req = route.request();
		const url = new URL(req.url());
		const apiPath = url.pathname.replace(/^\/api\/v1/, "");
		const method = req.method();
		const json = (data, status = 200) =>
			route.fulfill({
				status,
				contentType: "application/json",
				body: JSON.stringify({ success: status < 400, data }),
			});
		const fail = (status, code, message) =>
			route.fulfill({
				status,
				contentType: "application/json",
				body: JSON.stringify({ success: false, error: { code, message } }),
			});

		if (apiPath === "/auth/refresh" && method === "POST") {
			return json({ accessToken: "v3-review-fixture-token" });
		}
		if ((apiPath === "/auth/me" || apiPath === "/users/profile") && method === "GET") {
			return json(account);
		}
		if ((apiPath === "/users/settings" || apiPath === "/settings") && method === "GET") {
			return json({ notificationsEnabled: true, avatarColor: 0 });
		}
		if (apiPath === "/users/notifications" && method === "GET") {
			return json({ items: [], unread: 0 });
		}
		if (apiPath === "/notifications/unread-count" && method === "GET") {
			return json({ unreadCount: 0 });
		}
		if (apiPath === "/favorites" && method === "GET") {
			return json([]);
		}
		if (apiPath === "/admin/stats" && method === "GET") {
			return json({
				users: { total: 12 },
				content: { total: state.entries.length, published: state.entries.length, pending: 0 },
				sessions: { active: 3 },
			});
		}
		if (apiPath === "/admin/collections" && method === "GET") {
			return json({ items: [], pagination: { page: 1, pages: 1, total: 0 } });
		}
		if ((apiPath === "/admin/categories" || apiPath === "/dictionary/categories") && method === "GET") {
			return json([
				{ _id: catGiaoTiep, name: "Giao tiếp", slug: "giao-tiep", wordCount: 3 },
				{ _id: catGiaDinh, name: "Gia đình", slug: "gia-dinh", wordCount: 1 },
			]);
		}

		// Admin content review list
		if (apiPath === "/admin/dictionary/content-review" && method === "GET") {
			if (account.role !== "ADMIN") {
				return fail(403, "AUTH_FORBIDDEN", "Forbidden");
			}
			const needsReviewParam = url.searchParams.get("needsReview");
			const sourceParam = url.searchParams.get("contentSource");
			const categoryParam = url.searchParams.get("category");
			const searchParam = (url.searchParams.get("search") || "").trim().toLowerCase();
			const page = Math.max(1, Number(url.searchParams.get("page") || 1));
			const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 20)));

			const filtered = state.entries.filter((entry) => {
				if (categoryParam && entry.categoryId._id !== categoryParam) return false;
				if (searchParam && !entry.word.toLowerCase().includes(searchParam)) return false;
				if (sourceParam) {
					const src = entry.contentSource || "UNKNOWN";
					if (src !== sourceParam) return false;
				}
				if (needsReviewParam === "true" && entry.contentReview?.needsReview !== true) return false;
				if (needsReviewParam === "false" && entry.contentReview?.needsReview === true) return false;
				return true;
			});

			const counts = computeCounts(filtered);
			const total = filtered.length;
			const start = (page - 1) * limit;
			const items = filtered.slice(start, start + limit);
			return json({
				items,
				pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
				counts,
			});
		}

		// Admin content review PATCH
		const patchMatch = apiPath.match(/^\/admin\/dictionary\/([a-f0-9]{24})\/content$/i);
		if (patchMatch && method === "PATCH") {
			const id = patchMatch[1];
			const body = req.postDataJSON() || {};
			state.patchCalls.push({ id, body });
			if (state.nextPatchError) {
				const err = state.nextPatchError;
				state.nextPatchError = null;
				return fail(err.status, err.code, err.message);
			}
			const target = state.entries.find((e) => e._id === id);
			if (!target) return fail(404, "NOT_FOUND", "Not found");
			if (body.definition !== undefined) target.definition = body.definition;
			if (body.usageExample !== undefined) target.usageExample = body.usageExample;
			target.contentSource = "HUMAN";
			target.contentReview = {
				needsReview: false,
				reviewedAt: "2026-11-29T14:00:00.000Z",
				reviewedBy: adminId,
			};
			return json({ ...target, categoryId: target.categoryId._id });
		}

		// Public dictionary detail
		const detailMatch = apiPath.match(/^\/dictionary\/([a-f0-9]{24})$/i);
		if (detailMatch && method === "GET") {
			const target = state.entries.find((e) => e._id === detailMatch[1]);
			if (!target) return fail(404, "NOT_FOUND", "Not found");
			return json(target);
		}

		// Learning topic study endpoint
		const topicMatch = apiPath.match(/^\/learning\/topics\/([a-f0-9]{24})$/i);
		if (topicMatch && method === "GET") {
			const topicItems = state.entries
				.filter((e) => e.categoryId._id === topicMatch[1])
				.map((e, idx) => ({ ...e, stage: idx === 0 ? "LEARNING" : "REMEMBERED", studyPage: 1 }));
			return json({
				topic: { _id: catGiaoTiep, name: "Giao tiếp", learnerCount: 18 },
				enrolled: true,
				resumePage: 1,
				summary: {
					total: topicItems.length,
					learning: 1,
					remembered: Math.max(0, topicItems.length - 1),
					review: 0,
				},
				items: topicItems,
				pagination: { page: 1, pageSize: 10, pages: 1, total: topicItems.length },
			});
		}

		return json({});
	});

	const page = await context.newPage();
	page.on("pageerror", (err) => state.pageErrors.push(String(err)));
	return { context, page, state };
}

async function run() {
	const browser = await chromium.launch({
		headless: true,
		...(chromePath ? { executablePath: chromePath } : {}),
	});

	try {
		// 1. Admin Content Review: nav, default filter, counts, video preview (no mask), inline edit + Ctrl+Enter + confirm, quick approve, filters, 403/409, light/dark, 1440/390, axe 0
		{
			const { context, page, state } = await createMockContext(browser, "ADMIN", {
				viewport: { width: 1440, height: 900 },
				reducedMotion: "reduce",
			});

			await page.goto(`${site}/app/quan-tri`);
			const navLink = page.getByTestId("admin-nav-contentReview");
			await navLink.waitFor();
			assert.equal(await navLink.getAttribute("href"), "/app/quan-tri/duyet-noi-dung");
			await navLink.click();
			await page.waitForURL(`${site}/app/quan-tri/duyet-noi-dung`);
			await page.getByTestId("review-list").waitFor();

			// Verify default filter is needsReview=true with 3 pending items & progress 0/3
			assert.equal(await page.getByTestId("review-filter-needsReview").getAttribute("aria-pressed"), "true");
			assert.equal((await page.getByTestId("review-count-needsReview").textContent())?.trim(), "3");
			assert.equal((await page.getByTestId("review-count-aiDraft").textContent())?.trim(), "3");
			assert.equal((await page.getByTestId("review-count-human").textContent())?.trim(), "1");
			assert.match((await page.getByTestId("review-progress-text").textContent()) ?? "", /Đã duyệt 0\/3/);

			await setTheme(page, "light");
			await assertNoHorizontalOverflow(page, "admin-desktop-light");
			await runAxe(page, "admin-desktop-light");
			await shot(page, "V3-REVIEW-admin-desktop-light");

			await setTheme(page, "dark");
			await assertNoHorizontalOverflow(page, "admin-desktop-dark");
			await runAxe(page, "admin-desktop-dark");
			await shot(page, "V3-REVIEW-admin-desktop-dark");

			await setTheme(page, "light");

			// Toggle video preview on first item -> SignVideo renders WITHOUT any answer mask
			await page.getByTestId(`review-video-toggle-${entry1Id}`).click();
			await page.getByTestId(`review-video-panel-${entry1Id}`).waitFor();
			assert.equal(
				await page.getByTestId("sign-video-answer-mask").count(),
				0,
				"Admin preview must NEVER mask answer text",
			);

			// Open inline editor, test validation (short definition + URL), then edit + Ctrl+Enter + confirm
			await page.getByTestId(`review-edit-toggle-${entry1Id}`).click();
			const defInput = page.getByTestId(`review-def-input-${entry1Id}`);
			const exInput = page.getByTestId(`review-ex-input-${entry1Id}`);
			await defInput.waitFor();
			await shot(page, "V3-REVIEW-admin-editor-video-desktop-light");
			await runAxe(page, "admin-editor-video-desktop-light");

			await defInput.fill("Ngắn");
			await page.getByTestId(`review-save-approve-${entry1Id}`).click();
			await page.getByTestId(`review-def-error-${entry1Id}`).waitFor();

			await defInput.fill("Lời chào lịch sự, thân thiện khi bắt đầu cuộc gặp gỡ.");
			await exInput.fill("Xin chào cả lớp, chúng ta cùng học ký hiệu nhé.");
			await defInput.press("Control+Enter");
			await page.getByTestId("review-confirm-bar").waitFor();
			await page.getByTestId("review-confirm-submit").click();

			// First item leaves needsReview queue, auto-advances, progress becomes 1/3, light text undo appears
			await page.getByTestId(`review-row-${entry1Id}`).waitFor({ state: "detached" });
			assert.equal(state.patchCalls.length, 1);
			assert.deepEqual(state.patchCalls[0], {
				id: entry1Id,
				body: {
					definition: "Lời chào lịch sự, thân thiện khi bắt đầu cuộc gặp gỡ.",
					usageExample: "Xin chào cả lớp, chúng ta cùng học ký hiệu nhé.",
					markReviewed: true,
				},
			});
			assert.match((await page.getByTestId("review-progress-text").textContent()) ?? "", /Đã duyệt 1\/3/);
			await page.getByTestId("review-undo-text").waitFor();

			// Test 403 error handling on PATCH (keeps row intact, shows clear 403 alert)
			state.nextPatchError = { status: 403, code: "AUTH_FORBIDDEN", message: "Forbidden" };
			await page.getByTestId(`review-approve-btn-${entry2Id}`).click();
			await page.getByTestId("review-confirm-submit").click();
			const err403 = page.getByTestId(`review-row-error-${entry2Id}`);
			await err403.waitFor();
			assert.match((await err403.textContent()) ?? "", /403/);

			// Test 409 conflict error handling on PATCH
			state.nextPatchError = { status: 409, code: "CONFLICT", message: "Conflict" };
			await page.getByTestId(`review-approve-btn-${entry2Id}`).click();
			await page.getByTestId("review-confirm-submit").click();
			const err409 = page.getByTestId(`review-row-error-${entry2Id}`);
			await err409.waitFor();
			assert.match((await err409.textContent()) ?? "", /409/);

			// Quick mode approve without edits on entry2Id
			await page.getByTestId("review-quick-mode").check();
			await page.getByTestId(`review-approve-btn-${entry2Id}`).click();
			await page.getByTestId(`review-row-${entry2Id}`).waitFor({ state: "detached" });
			assert.match((await page.getByTestId("review-progress-text").textContent()) ?? "", /Đã duyệt 2\/3/);

			// Test filter by "Đã duyệt" (HUMAN) + category + search
			await page.getByTestId("review-filter-human").click();
			await page.getByTestId(`review-row-${entryHumanId}`).waitFor();
			await page.getByTestId("review-search-input").fill("Tạm biệt");
			await page.getByTestId("review-search-submit").click();
			await page.getByTestId(`review-row-${entryHumanId}`).waitFor();
			assert.equal(await page.getByTestId(`review-row-${entry1Id}`).count(), 0);

			// Reset filters back to needsReview (entry3Id remains) & check mobile 390 dark + axe
			await page.getByTestId("review-reset-filters").click();
			await page.getByTestId(`review-row-${entry3Id}`).waitFor();
			await page.setViewportSize({ width: 390, height: 844 });
			await setTheme(page, "dark");
			await assertNoHorizontalOverflow(page, "admin-mobile-dark");
			await runAxe(page, "admin-mobile-dark");
			await shot(page, "V3-REVIEW-admin-mobile-dark");

			assert.deepEqual(state.pageErrors, []);
			await context.close();
			console.log("PASS scenario 1: admin content review (queue, filters, edit+Ctrl+Enter, approve, video unmasked, 403/409, light/dark, 1440/390, axe 0)");
		}

		// 2. Non-admin guard (USER receives Access Denied on /app/quan-tri/duyet-noi-dung)
		{
			const { context, page, state } = await createMockContext(browser, "USER");
			await page.goto(`${site}/app/quan-tri/duyet-noi-dung`);
			await page.getByTestId("content-review-unauthorized").waitFor();
			await runAxe(page, "unauthorized-desktop-light");
			assert.deepEqual(state.pageErrors, []);
			await context.close();
			console.log("PASS scenario 2: non-admin access denied guard (axe 0)");
		}

		// 3. Learner transparency labels: Dictionary Detail + Topic Study (shown for AI_DRAFT, hidden for HUMAN)
		{
			const { context, page, state } = await createMockContext(browser, "USER", {
				viewport: { width: 1440, height: 900 },
				reducedMotion: "reduce",
			});

			// Dictionary detail - AI_DRAFT entry -> label visible
			await page.goto(`${site}/app/tu-dien/${entry1Id}`);
			const detailNotice = page.getByTestId("detail-ai-draft-notice");
			await detailNotice.waitFor();
			assert.equal((await detailNotice.textContent())?.trim(), AI_LABEL);
			await setTheme(page, "light");
			await assertNoHorizontalOverflow(page, "detail-ai-desktop-light");
			await runAxe(page, "detail-ai-desktop-light");
			await shot(page, "V3-REVIEW-learner-detail-ai-desktop-light");

			await setTheme(page, "dark");
			await runAxe(page, "detail-ai-desktop-dark");

			// Dictionary detail - HUMAN entry -> label hidden
			await page.goto(`${site}/app/tu-dien/${entryHumanId}`);
			await page.getByTestId("library-detail").waitFor();
			assert.equal(await page.getByTestId("detail-ai-draft-notice").count(), 0);

			// Topic study - first word is AI_DRAFT -> label visible
			await page.goto(`${site}/app/tu-dien/chu-de/${catGiaoTiep}?study=1`);
			const studyNotice = page.getByTestId("study-ai-draft-notice");
			await studyNotice.waitFor();
			assert.equal((await studyNotice.textContent())?.trim(), AI_LABEL);

			await page.setViewportSize({ width: 390, height: 844 });
			await setTheme(page, "light");
			await assertNoHorizontalOverflow(page, "study-ai-mobile-light");
			await runAxe(page, "study-ai-mobile-light");
			await shot(page, "V3-REVIEW-learner-study-ai-mobile-light");

			// Click HUMAN word ("Tạm biệt") in sidebar -> label hidden
			await page.setViewportSize({ width: 1440, height: 900 });
			await page.getByRole("button", { name: /Tạm biệt/ }).click();
			await page.getByRole("heading", { name: /Tạm biệt/ }).waitFor();
			assert.equal(await page.getByTestId("study-ai-draft-notice").count(), 0);

			assert.deepEqual(state.pageErrors, []);
			await context.close();
			console.log("PASS scenario 3: learner transparency labels (detail & study, AI_DRAFT shown / HUMAN hidden, light/dark, 1440/390, axe 0)");
		}
	} finally {
		await browser.close();
	}
}

run().catch((err) => {
	console.error(err);
	process.exit(1);
});
