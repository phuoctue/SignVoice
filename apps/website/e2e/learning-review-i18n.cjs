// P2B2: English/Vietnamese learningReview screens against intercepted API fixtures (never a real database).
// Usage: W3_LOCAL_ORIGIN=http://127.0.0.1:3217 P2B2_SCREENSHOTS=E:/WorkSpace/SignVoice/Image node e2e/learning-review-i18n.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const npxDir = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
function findNpxModule(subpath) {
	if (!fs.existsSync(npxDir)) return undefined;
	for (const entry of fs.readdirSync(npxDir)) {
		const candidate = path.join(npxDir, entry, "node_modules", subpath);
		if (fs.existsSync(candidate)) return candidate;
	}
	return undefined;
}
const { chromium } = require(process.env.W3_PLAYWRIGHT || findNpxModule("playwright") || "playwright");
const chromePath =
	process.env.W3_CHROME ||
	["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome"].find((p) => fs.existsSync(p));
const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3199";
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname), "Use a loopback Next.js listener");
const shotDir = process.env.P2B2_SCREENSHOTS || "";
const fixturesDir = path.join(__dirname, "fixtures");

const userId = "2123456789abcdef01234567";
const topicA = "51a110ca1d1c700000000001";
const topicB = "51a110ca1d1c700000000002";
const wordA = "61a110ca1d1c700000000001";
const wordB = "61a110ca1d1c700000000002";
const unitId = "81a110ca1d1c700000000001";
const quizOpen = "91a110ca1d1c700000000001";
const quizRecall = "91a110ca1d1c700000000003";
const quizDone = "91a110ca1d1c700000000002";
const poster = `/sign-media/${"1".repeat(64)}-1.jpg`;
const user = { _id: userId, id: userId, displayName: "Minh Anh", email: "p2b2@example.invalid", role: "USER", accountType: "LOCAL", isGuest: false, status: "ACTIVE" };

const days = Array.from({ length: 7 }, (_, index) => ({
	date: new Date(Date.parse("2026-12-04T00:00:00.000Z") + index * 86_400_000).toISOString().slice(0, 10),
	learned: index % 3 === 0 ? 0 : 2 + index, newWords: index % 3 === 0 ? 0 : 2, reviewed: index % 2 ? 4 : 1,
}));
const weak = {
	items: [
		{ entryId: wordA, _id: wordA, word: "Xin chào", topicId: topicA, topicName: "Giao tiếp", attempts: 5, misses: 3, missRate: 60, latestMatched: false, definition: "Lời chào khi gặp nhau", thumbnailUrl: poster, categoryName: "Giao tiếp" },
		{ entryId: wordB, _id: wordB, word: "Cảm ơn", topicId: topicB, topicName: "Gia đình", attempts: 4, misses: 1, missRate: 25, latestMatched: true, definition: "Lời cảm ơn", thumbnailUrl: poster, categoryName: "Gia đình" },
	],
	pagination: { page: 1, pages: 1, total: 2, pageSize: 10 },
};
const insights = {
	timeZone: "Asia/Ho_Chi_Minh", days: 7, today: { date: "2026-12-10", learned: 3, newWords: 3, reviewed: 2 },
	goals: { newWords: 5, reviewWords: 10 }, activity: days, lastQuizAt: "2026-12-10T02:00:00.000Z", weakWords: weak,
	retention: { weekly: { unit: "words", target: 30, done: 12 }, streak: { days: 4, milestone: null } },
};
const progress = {
	summary: { total: 30, learning: 14, remembered: 10, review: 6 },
	items: [
		{ topic: { _id: topicB, name: "Gia đình" }, summary: { total: 10, learning: 4, remembered: 4, review: 2 } },
		{ topic: { _id: topicA, name: "Giao tiếp" }, summary: { total: 20, learning: 10, remembered: 6, review: 4 } },
	],
	pagination: { page: 1, pageSize: 10, pages: 1, total: 2 },
};
const queue = {
	items: [
		{ type: "WORD", entryId: wordA, topicId: topicA, topicTitle: "Giao tiếp", word: "Xin chào", stage: "REVIEW", dueAt: null, stubborn: true },
		{ type: "WORD", entryId: wordB, topicId: topicB, topicTitle: "Gia đình", word: "Cảm ơn", stage: "REMEMBERED", dueAt: null, stubborn: false },
		{ type: "SENTENCE", entryId: null, unitId, topicId: topicA, topicTitle: "Giao tiếp", word: "Bạn khỏe không?", stage: "REVIEW", dueAt: null, stubborn: false },
	],
	counts: { words: 2, sentences: 1, total: 3, reviewedToday: 4, remaining: 16 },
	dailyLimit: 20, timeZone: "Asia/Ho_Chi_Minh", date: "2026-12-10", estimatedMinutes: 3, degraded: false, message: "",
};
const media = { videoUrl: null, thumbnailUrl: poster, imageUrls: [] };
const mistake = (entryId, word, topicId, topicName, resolved) => ({
	entryId, word, topicId, topicName, attempts: 5, misses: resolved ? 1 : 3, missRate: resolved ? 20 : 60, resolved, latestMatched: resolved,
	lastWrongAt: "2026-12-09T05:00:00.000Z", lastReviewedAt: "2026-12-10T05:00:00.000Z", definition: "Lời chào", usageExample: "", notes: "", ...media,
});
const mistakes = {
	items: [mistake(wordA, "Xin chào", topicA, "Giao tiếp", false), mistake(wordB, "Cảm ơn", topicB, "Gia đình", true)],
	windowDays: 90, counts: { total: 2, unresolved: 1, resolved: 1 }, pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
};
const sentenceMistakes = {
	items: [{ unitId, topicId: topicA, title: "Bạn khỏe không?", topicName: "Giao tiếp", exerciseTypes: ["WATCH_AND_PICK_MEANING", "ARRANGE_SIGNS"], contentVersion: 2, available: true, unavailableReason: null, resolved: false, attempts: 3, misses: 2, lastWrongAt: "2026-12-09T05:00:00.000Z", lastReviewedAt: "2026-12-10T05:00:00.000Z" }],
	windowDays: 7, counts: { total: 1, unresolved: 1, resolved: 0, unavailable: 0 }, pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
};
const history = {
	items: [
		{ _id: "a1a110ca1d1c700000000001", kind: "QUIZ_REVIEWED", word: "Xin chào", topicName: "Giao tiếp", stage: "REVIEW", entryId: wordA, score: 0, applied: true, createdAt: "2026-12-10T05:20:00.000Z" },
		{ _id: "a1a110ca1d1c700000000002", kind: "PRACTICE", word: "Cảm ơn", topicName: "Gia đình", stage: "REMEMBERED", entryId: wordB, score: 10, applied: true, createdAt: "2026-12-09T03:10:00.000Z" },
		{ _id: "a1a110ca1d1c700000000003", kind: "TOPIC_STARTED", word: "", topicName: "Giao tiếp", stage: "LEARNING", entryId: null, score: 0, applied: true, createdAt: "2026-12-08T03:10:00.000Z" },
	],
	pagination: { page: 1, pageSize: 10, pages: 1, total: 3 },
};
const question = (entryId, index) => ({
	entryId, prompt: "Ký hiệu này có nghĩa là gì?", ...media, hint: null, response: null,
	options: [{ value: "a", label: "Xin chào" }, { value: "b", label: "Cảm ơn" }, { value: "c", label: "Tạm biệt" }, { value: "d", label: "Xin lỗi" }],
	...(index ? {} : {}),
});
const quizBase = { topicId: topicA, libraryChanged: false, grading: false, createdAt: "2026-12-10T05:00:00.000Z" };
const quizzes = {
	[quizOpen]: { ...quizBase, _id: quizOpen, status: "DRAFT", kind: "VIDEO_CHOICE", answers: ["a", ""], questions: [question(wordA), question(wordB)], result: null },
	[quizRecall]: { ...quizBase, _id: quizRecall, status: "DRAFT", kind: "VIDEO_RECALL", answers: ["Xin chao", ""], questions: [{ ...question(wordA), options: undefined, hint: "Bắt đầu bằng chữ X", response: { entryId: wordA, answer: "Xin chao", usedHint: false, match: "CLOSE", assessment: null, correctAnswer: "Xin chào", definition: "Lời chào khi gặp nhau", usageExample: "Xin chào các bạn" } }, { ...question(wordB), options: undefined }], result: null },
	[quizDone]: {
		...quizBase, _id: quizDone, status: "COMPLETED", kind: "VIDEO_CHOICE", answers: ["a", "c"], questions: [question(wordA), question(wordB)],
		result: {
			source: "VIDEO_CHOICE", score: 5, total: 2, feedback: "", summary: { independent: 1, assisted: 0, review: 1 },
			items: [
				{ entryId: wordA, word: "Xin chào", selectedAnswer: "Xin chào", correctAnswer: "Xin chào", definition: "Lời chào khi gặp nhau", usageExample: "Xin chào các bạn", score: 10, feedback: "Bạn đã chọn đúng nghĩa của ký hiệu.", stage: "REMEMBERED", applied: true, reviewStep: 2 },
				{ entryId: wordB, word: "Cảm ơn", selectedAnswer: "Tạm biệt", correctAnswer: "Cảm ơn", definition: "Lời cảm ơn", usageExample: "", score: 0, feedback: "Chưa đúng. Hãy xem lại mẫu ký hiệu và đáp án.", stage: "REVIEW", applied: true },
			],
		},
	},
};

// X5: exercise approved/draft meanings without touching a live backend.
const approvedMeaning = {text: "A greeting used when meeting someone", source: "EDITOR", status: "APPROVED", updatedAt: "2026-12-10T00:00:00Z", updatedBy: userId};
const draftMeaning = {...approvedMeaning, text: "Unapproved translation must stay hidden", status: "DRAFT"};
for (const items of [queue.items, mistakes.items, weak.items, quizzes[quizDone].result.items]) {
	for (const item of items) {
		if (item.entryId === wordA) item.meaningEn = approvedMeaning;
		if (item.entryId === wordB) item.meaningEn = draftMeaning;
	}
}
quizzes[quizRecall].questions[0].response.meaningEn = approvedMeaning;

const screens = [
	{ name: "home", path: "/app", ready: async (page) => { await page.getByTestId("home-review-card").waitFor(); await page.getByTestId("home-goals").waitFor({ timeout: 4000 }).catch(() => undefined); }, en: [/Review today/i, /day streak/i, /Mistakes notebook/] },
	{ name: "review-hub", path: "/app/tu-dien/on-tap", ready: (page) => page.getByTestId("review-topic-list").waitFor(), en: [/Review signs/, /words due/, /Start review/] },
	{ name: "today-review", path: "/app/tu-dien/on-tap/hom-nay", ready: (page) => page.getByTestId("today-review-plan").waitFor(), en: [/Today's combined plan/, /Words due/, /Choose how long to review/] },
	{ name: "quiz-choice", path: `/app/tu-dien/on-tap/${quizOpen}`, ready: (page) => page.getByTestId("review-quiz-attempt").waitFor(), en: [/Question \d \/ 2/, /Pick the correct meaning/, /What does this sign mean\?/] },
	{ name: "quiz-recall", path: `/app/tu-dien/on-tap/${quizRecall}`, ready: (page) => page.getByTestId("review-recall-feedback").waitFor(), en: [/Recall and type the meaning/, /Close to the answer/, /How do you rate your answer\?/] },
	{ name: "quiz-result", path: `/app/tu-dien/on-tap/${quizDone}`, ready: (page) => page.getByTestId("review-quiz-result").waitFor(), en: [/Review complete/, /Answered correctly/, /VSL/i, /Vietnamese meaning/] },
	{ name: "mistakes", path: "/app/tu-dien/so-loi", ready: (page) => page.getByTestId("mistakes-list").waitFor(), en: [/Mistakes notebook/, /Unresolved: 1/, /Sentence mistakes · 7 days/] },
	{ name: "insights", path: "/app/tu-dien/tien-do", ready: (page) => page.getByTestId("home-goals").waitFor(), en: [/Insights & goals/, /Words to strengthen/, /Learning and review activity/] },
	{ name: "history", path: "/app/tu-dien/lich-su-hoc-tap", ready: (page) => page.getByTestId("learn-history-table").waitFor().catch(() => page.getByTestId("learn-history-cards").waitFor()), en: [/Learning history/, /Not rated|Remembered|Needs review/] },
];

async function mockContext(browser, { width, height, theme, language }) {
	const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, timezoneId: "Asia/Ho_Chi_Minh", reducedMotion: "reduce" });
	await context.addInitScript((uid) => {
		if (location.origin === "null") return;
		localStorage.setItem("flutter.user_id", JSON.stringify(uid));
		localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
	}, userId);
	await context.route("**/sign-media/*", (route) => route.fulfill({ path: path.join(fixturesDir, "sign.jpg") }));
	await context.route("**/api/v1/**", (route) => {
		const url = new URL(route.request().url());
		const api = url.pathname.slice(7);
		const reply = (data) => route.fulfill({ json: { success: true, data } });
		if (api === "/auth/refresh") return reply({ accessToken: "fixture-bearer" });
		if (api === "/auth/me" || api === "/users/profile") return reply(user);
		if (api === "/users/settings") return reply({ notificationsEnabled: true, avatarColor: 0, language });
		if (api === "/users/notifications") return reply({ items: [], unread: 0 });
		if (api === "/users/me/deletion-request") return reply({ status: "NONE" });
		if (api === "/learning/insights") return reply(insights);
		if (api === "/learning/progress") return reply(progress);
		if (api === "/learning/today") return reply({ timeZone: insights.timeZone, today: insights.today, goals: insights.goals, lastQuizAt: insights.lastQuizAt });
		if (api === "/learning/review/queue") return reply(queue);
		if (api === "/learning/mistakes") return reply(mistakes);
		if (api === "/learning/mistakes/sentences") return reply(sentenceMistakes);
		if (api === "/learning/history") return reply(history);
		if (api.startsWith("/learning/quizzes/")) return reply(quizzes[api.split("/").pop()]);
		if (api.startsWith("/learning/topics/") && api !== "/learning/topics/") return reply({ topic: { _id: topicA, name: "Giao tiếp" }, summary: { total: 20, learning: 10, remembered: 6, review: 4 }, items: [], pagination: { page: 1, pages: 1, total: 0, pageSize: 20 }, enrolled: true });
		if (api === "/learning/topics") return reply({ items: [{ _id: topicA, name: "Giao tiếp", wordCount: 20, learnerCount: 15, enrolled: true }], pagination: { page: 1, pages: 1, total: 1 } });
		if (api === "/dictionary/popular") return reply([{ _id: wordA, word: "Xin chào", thumbnailUrl: poster }]);
		return reply({ items: [], pagination: { page: 1, pages: 1, total: 0 } });
	});
	return context;
}

async function setTheme(page, theme) {
	await page.emulateMedia({ colorScheme: theme });
	await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; document.documentElement.style.colorScheme = mode; }, theme);
	await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function run() {
	const browser = await chromium.launch({ executablePath: chromePath, headless: true });
	const failures = [];
	try {
		for (const [locale, prefix] of [["EN", "/en"], ["VI", ""]]) {
			for (const [width, height] of [[390, 844], [1440, 900]]) {
				for (const theme of ["light", "dark"]) {
					const context = await mockContext(browser, { width, height, theme, language: locale === "EN" ? "en" : "vi" });
					const page = await context.newPage();
					page.setDefaultTimeout(15000);
					const errors = [];
					page.on("pageerror", (error) => errors.push(error.message));
					page.on("console", (message) => { if (message.type() === "error" && /MISSING_MESSAGE|FORMATTING_ERROR/.test(message.text())) errors.push(message.text()); });
					for (const screen of screens.filter((item) => !process.env.P2B2_ONLY || process.env.P2B2_ONLY.split(",").includes(item.name))) {
						const label = `${screen.name}-${locale}-${width}-${theme}`;
						try {
							await page.goto(`${site}${prefix}${screen.path}`);
							await screen.ready(page);
							await setTheme(page, theme);
							const lang = await page.evaluate(() => document.documentElement.lang); assert.equal(lang, locale === "EN" ? "en" : "vi", `html lang ${lang} [${label}]`);
							const body = await page.locator("body").innerText();
							if (locale === "EN") {
								for (const pattern of screen.en) assert.match(body, pattern, `English copy ${pattern} on [${label}]`);
								assert.doesNotMatch(body, /Ôn hôm nay|Sổ lỗi|Đã học|Thử lại|Làm mới/, `Vietnamese UI copy leaked on [${label}]`);
								if (["today-review", "quiz-result", "quiz-recall", "mistakes", "insights"].includes(screen.name)) {
									assert.match(body, /English meaning: A greeting used when meeting someone/, `Approved meaning [${label}]`);
									assert.doesNotMatch(body, /Unapproved translation must stay hidden/, `Draft meaning [${label}]`);
									assert.match(body, /Vietnamese Sign Language/, `VSL disclaimer [${label}]`);
									if (["today-review", "quiz-result"].includes(screen.name)) assert.match(body, /English meaning unavailable/, `Draft fallback [${label}]`);
								}
							}
							const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
							assert.ok(overflow <= 1, `Horizontal overflow ${overflow}px on [${label}]`);
							if (shotDir) {
								fs.mkdirSync(shotDir, { recursive: true });
								await page.screenshot({ path: path.join(shotDir, `X5-${screen.name}-${locale}-${width}-${theme}.png`), fullPage: width === 390 });
							}
							console.log("ok", label);
						} catch (error) {
							failures.push(`${label}: ${error.message.split("\n").slice(0, 3).join(" ")}`);
							console.log("FAIL", label, error.message.split("\n")[0]);
						}
					}
					if (errors.length) failures.push(`${locale}-${width}-${theme} page errors: ${[...new Set(errors)].slice(0, 3).join(" | ")}`);
					await context.close();
				}
			}
		}
	} finally {
		await browser.close();
	}
	if (failures.length) {
		console.error(failures.join("\n"));
		process.exitCode = 1;
	} else console.log("P2B2 learningReview EN/VI checks passed");
}

run().catch((error) => { console.error(error); process.exit(1); });
