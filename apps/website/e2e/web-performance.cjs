// Production fixture audit: browser LCP/CLS and lab long-task blocking time (not field INP).
// No real API or database is contacted. Compare both builds with the same 4x CPU/idle window.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const os = require("node:os");
const root = path.resolve(__dirname, "../../..");
const output =
	process.env.PERF_OUTPUT_DIR ||
	path.join(root, "output/playwright/performance");
const screenshots = process.env.PERF_SCREENSHOT_DIR || output;
fs.mkdirSync(output, { recursive: true });
fs.mkdirSync(screenshots, { recursive: true });
function findModule(name) {
	const cache = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
	for (const entry of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
		const candidate = path.join(cache, entry, "node_modules", name);
		if (fs.existsSync(candidate)) return candidate;
	}
	return name;
}
const { chromium } = require(
	process.env.W3_PLAYWRIGHT || findModule("playwright"),
);
const axe = fs.readFileSync(
	process.env.W3_AXE || findModule("axe-core/axe.min.js"),
	"utf8",
);
const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3477";
assert.ok(
	["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname),
	"Only loopback origins are allowed",
);
const id = (n) => n.toString(16).padStart(24, "0");
const parent = id(1000),
	topic = id(2000),
	user = id(9999),
	quizId = id(8888);
const hash = "a".repeat(64),
	videoUrl = `/sign-media/${hash}.mp4`,
	thumbnailUrl = `/sign-media/${hash}-3.jpg`;
const groups = [
	"Giao tiếp",
	"Gia đình",
	"Trường học",
	"Công việc",
	"Ăn uống",
	"Sức khỏe",
	"Du lịch",
	"Thời gian",
	"Thiên nhiên",
	"Cảm xúc",
	"Trang phục",
	"Thể thao",
	"Xã hội",
	"Mua sắm",
];
const categories = groups.flatMap((name, g) => [
	{ _id: id(1000 + g), name, wordCount: 0, sortOrder: g },
	...Array.from({ length: 22 }, (_, i) => ({
		_id: id(2000 + g * 22 + i),
		name: `${name}: Chào hỏi và sinh hoạt hằng ngày ${i + 1}`,
		parentId: id(1000 + g),
		wordCount: 34,
		sortOrder: i,
		imageUrl: thumbnailUrl,
	})),
]);
const topics = categories
	.filter((x) => x.parentId)
	.map((x) => ({ ...x, enrolled: true, learnerCount: 5 }));
const words = Array.from({ length: 34 }, (_, i) => ({
	_id: id(i + 1),
	word: i === 0 ? "Xin chào" : `Ký hiệu ${i + 1}`,
	definition: "Lời chào thân thiện khi gặp mặt.",
	usageExample: "Xin chào bạn.",
	notes: "Nguồn: SignVoice.",
	stage: i < 2 ? "REMEMBERED" : "LEARNING",
	unlocked: true,
	videoUrl,
	thumbnailUrl,
	imageUrls: [thumbnailUrl],
	cameraExempt: false,
	signTemplate: {
		status: "READY",
		url: `/sign-media/tpl/${hash}.json`,
		version: "1",
	},
}));
const summary = { total: 34, remembered: 2, learning: 32, review: 0 };
const pag = { page: 1, pages: 1, total: topics.length };
const units = Array.from({ length: 73 }, (_, i) => ({
	id: id(5000 + i),
	topicId: topic,
	order: i + 1,
	title: `Câu giao tiếp ${i + 1}`,
	type: "SENTENCE",
	contentVersion: 1,
	locked: false,
	lockReason: null,
	unlock: { required: 0, remembered: 2, threshold: 0 },
	availableExerciseTypes: ["WATCH_AND_PICK_MEANING"],
	progress: null,
	videoUrl,
	source: "Kho mẫu câu SignVoice",
	reviewStatus: "NEEDS_EXPERT_REVIEW",
	license: "MIT",
}));
const sentenceSummary = {
	total: 73,
	unlocked: 73,
	seen: 0,
	meaningCorrect: 0,
	due: 0,
};
const quiz = {
	_id: quizId,
	topicId: topic,
	status: "DRAFT",
	kind: "VIDEO_CHOICE",
	answers: [""],
	questions: [
		{
			entryId: words[0]._id,
			prompt: "Ký hiệu này có nghĩa là gì?",
			videoUrl,
			thumbnailUrl,
			imageUrls: [],
			answerMasked: false,
			answerMaskKind: null,
			options: ["Xin chào", "Cảm ơn", "Xin lỗi", "Tạm biệt"].map(
				(label, i) => ({
					value: `opt-${i}`,
					label,
					answerMasked: false,
					answerMaskKind: null,
				}),
			),
		},
	],
	result: null,
	libraryChanged: false,
	grading: false,
	createdAt: new Date().toISOString(),
};
async function fixtures(context, delay = 0, scenario = "") {
	if (scenario.startsWith("practice-"))
		await context.addInitScript(
			({ user, topic, sessionId }) => {
				sessionStorage.setItem(
					`signvoice.study.practice.session.v1:${user}:${topic}:1`,
					JSON.stringify({
						accountId: user,
						topicId: topic,
						page: 1,
						sessionId,
					}),
				);
			},
			{ user, topic, sessionId: id(7770) },
		);
	await context.addInitScript(
		({ user }) => {
			localStorage.setItem("flutter.user_id", JSON.stringify(user));
			localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
			localStorage.setItem("signvoice.member", JSON.stringify(user));
		},
		{ user },
	);
	await context.route("**/sign-media/**", (route) =>
		route.fulfill({
			contentType: route.request().url().endsWith(".mp4")
				? "video/mp4"
				: "image/jpeg",
			body: fs.readFileSync(
				path.join(
					root,
					"apps/website/e2e/fixtures",
					route.request().url().endsWith(".mp4") ? "sign.mp4" : "sign.jpg",
				),
			),
		}),
	);
	await context.route("**/api/v1/**", async (route) => {
		const url = new URL(route.request().url()),
			p = url.pathname;
		let data = {};
		if (delay) await new Promise((r) => setTimeout(r, delay));
		if (p.endsWith("/users/me/deletion-request")) return route.fulfill({ json: { success: true, data: { status: "NONE" } } });
		if (p.endsWith("/learning/review/queue")) return route.fulfill({ json: { success: true, data: {
			items: [], counts: { words: summary.review, sentences: 0, total: summary.review, reviewedToday: 2, remaining: 8 },
			dailyLimit: 10, timeZone: "Asia/Ho_Chi_Minh", date: "2026-12-03", estimatedMinutes: 0, degraded: false, message: "",
		} } });
		if (p.endsWith("/auth/refresh")) data = { accessToken: "fixture-only" };
		else if (p.endsWith("/auth/me"))
			data = {
				id: user,
				displayName: "Người học",
				isGuest: false,
				role: "USER",
			};
		else if (p.endsWith("/notifications")) data = { items: [], unread: 0 };
		else if (p.endsWith("/categories")) data = categories;
		else if (p.endsWith("/learning/topics"))
			data = { items: topics, pagination: pag };
		else if (p.includes("/progress/summary"))
			data = {
				items: topics.map((t) => ({ topic: t, summary, enrolled: true })),
				pagination: pag,
			};
		else if (p.endsWith("/progress"))
			data = {
				items: [{ topic: topics[0], summary }],
				summary,
				pagination: { page: 1, pages: 1, total: 1 },
			};
		else if (p.endsWith("/camera-policy"))
			data = {
				enabled: true,
				requiredForProgress: true,
				thresholds: { score: 0.82, quality: 0.8 },
				scorerVersion: "landmark-dtw-v1",
				allowedTemplateStatuses: ["READY"],
				bypassReasons: ["NO_TEMPLATE"],
			};
		else if (p.endsWith("/sentences/summary")) data = sentenceSummary;
		else if (p.endsWith("/sentences") || p.endsWith("/sentences/review-due"))
			data = {
				units,
				summary: p.endsWith("/review-due")
					? { ...sentenceSummary, due: 73 }
					: sentenceSummary,
			};
		else if (p.endsWith("/exercises"))
			data = {
				exerciseId: id(7777),
				unitId: units[0].id,
				contentVersion: 1,
				type: "WATCH_AND_PICK_MEANING",
				videoUrl,
				options: ["Xin chào", "Cảm ơn", "Xin lỗi", "Tạm biệt"].map(
					(text, i) => ({
						id: `12345678-1234-4123-8123-123456789ab${i}`,
						text,
					}),
				),
				expiresAt: new Date(Date.now() + 600000).toISOString(),
			};
		else if (p.includes("/quizzes/")) data = quiz;
		else if (p.endsWith("/complete"))
			data = { summary: { score: 1, total: 1 }, updated: [] };
		else if (p.includes("/practice-sessions/")) {
			const solved = scenario === "practice-sentence";
			data = {
				sessionId: id(7770),
				status: "OPEN",
				page: 1,
				expiresAt: new Date(Date.now() + 600000).toISOString(),
				remaining: solved ? 0 : 1,
				completion: null,
				questions: [
					{
						questionId: "12345678-1234-4123-8123-123456789abc",
						direction: "WORD_TO_VIDEO",
						prompt: { label: "Xin chao" },
						options: Array.from({ length: 4 }, (_, i) => ({
							optionId: `12345678-1234-4123-8123-123456789ab${i}`,
							videoUrl,
							posterUrl: thumbnailUrl,
							answerMaskKind: null,
							answerMasked: false,
						})),
						attempts: solved ? 1 : 0,
						lastCorrect: solved ? true : null,
						solved,
						exhausted: false,
						...(solved
							? { correctOptionId: "12345678-1234-4123-8123-123456789ab0" }
							: {}),
					},
				],
			};
		} else if (p.includes("/topics/") && !p.includes("/practice-")) {
			const t = categories.find((x) => p.endsWith(x._id)) || topics[0];
			data = {
				topic: t,
				enrolled: true,
				summary: p.endsWith(parent)
					? { total: 0, remembered: 0, learning: 0, review: 0 }
					: summary,
				items: p.endsWith(parent)
					? []
					: words
							.slice(0, 10)
							.map((w) =>
								scenario.startsWith("practice-")
									? { ...w, stage: "REMEMBERED", cameraStatus: "PASSED" }
									: w,
							),
				pagination: { page: 1, pages: 4, total: 34 },
				resumePage: 1,
			};
		} else if (p.endsWith("/insights"))
			data = {
				today: { newWords: 3, reviewedWords: 2 },
				goals: { newWords: 5, reviewWords: 5 },
				streak: { current: 3 },
				totals: summary,
				daily: [],
				items: [],
				pagination: pag,
			};
		else if (p.includes("/dictionary/popular")) data = words.slice(0, 6);
		else if (p.includes("/conversations"))
			data = { items: [], pagination: pag };
		await route.fulfill({ json: { success: true, data } });
	});
}
const routes = [
	["home", "/app", '[data-testid="app-home"]'],
	["explore", "/app/tu-dien", '[data-testid="hub-tree-child"]'],
	["parent", `/app/tu-dien/chu-de/${parent}`, ".learn-child-card"],
	["subtopic", `/app/tu-dien/chu-de/${topic}`, '[data-testid="learn-topic"]'],
	["dang-hoc", "/app/tu-dien/dang-hoc", '[data-testid="learn-studying"]'],
	[
		"lesson",
		`/app/tu-dien/dang-hoc?topic=${topic}&word=${id(1)}`,
		".study-panel",
	],
	[
		"camera",
		`/app/tu-dien/dang-hoc?topic=${topic}&word=${id(3)}&step=camera`,
		'[data-testid="camera-practice-panel"]',
	],
	[
		"practice-word",
		`/app/tu-dien/dang-hoc?topic=${topic}`,
		'[data-testid="practice-question"]',
	],
	[
		"practice-sentence",
		`/app/tu-dien/dang-hoc?topic=${topic}`,
		'[data-testid="practice-sentence-stage"]',
	],
	["review", "/app/tu-dien/on-tap", '[data-testid="review-hub"]'],
	["review-quiz", `/app/tu-dien/on-tap/${quizId}`, ".review-quiz-page"],
	["progress", "/app/tu-dien/tien-do", '[data-testid="learn-insights"]'],
	["sentence", `/app/tu-dien/chu-de/${topic}/cau`, ".sentence-panel"],
	["sentence-review", "/app/tu-dien/on-tap/cau", ".sentence-panel"],
];
if (require.main === module)
	(async () => {
		const mode = process.argv[2] || "before",
			matrix = process.argv.includes("--matrix");
		const browser = await chromium.launch({
			headless: true,
			executablePath:
				process.env.W3_CHROME ||
				[
					"C:/Program Files/Google/Chrome/Application/chrome.exe",
					"/usr/bin/google-chrome",
				].find((p) => fs.existsSync(p)),
		});
		const results = [];
		try {
			for (const width of matrix ? [390, 1440] : [1440])
				for (const theme of matrix ? ["light", "dark"] : ["light"])
					for (const [name, url, ready] of routes.filter(
						(r) =>
							!process.env.PERF_ROUTES ||
							process.env.PERF_ROUTES.split(",").includes(r[0]),
					)) {
						const context = await browser.newContext({
							viewport: { width, height: 900 },
							colorScheme: theme,
							reducedMotion: "reduce",
						});
						await fixtures(context, 0, name);
						const page = await context.newPage(),
							errors = [];
						page.on("pageerror", (e) => errors.push(e.message));
						const cdp = await context.newCDPSession(page);
						await cdp.send("Network.enable");
						await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
						let bytes = 0,
							requests = 0;
						const types = new Map();
						cdp.on("Network.responseReceived", (e) => {
							types.set(e.requestId, e.type);
							requests++;
						});
						cdp.on("Network.loadingFinished", (e) => {
							if (types.get(e.requestId) === "Script")
								bytes += e.encodedDataLength;
						});
						await page.addInitScript(() => {
							window.__perf = { lcp: 0, cls: 0, tbt: 0, shifts: [] };
							new PerformanceObserver((l) => {
								for (const e of l.getEntries()) window.__perf.lcp = e.startTime;
							}).observe({ type: "largest-contentful-paint", buffered: true });
							new PerformanceObserver((l) => {
								for (const e of l.getEntries())
									if (!e.hadRecentInput) {
										window.__perf.cls += e.value;
										window.__perf.shifts.push({
											value: e.value,
											sources: e.sources?.map((s) => ({
												html: s.node?.outerHTML?.slice(0, 180),
												previous: s.previousRect,
												current: s.currentRect,
											})),
										});
									}
							}).observe({ type: "layout-shift", buffered: true });
							new PerformanceObserver((l) => {
								for (const e of l.getEntries())
									window.__perf.tbt += Math.max(0, e.duration - 50);
							}).observe({ type: "longtask", buffered: true });
						});
						await page.goto(site + url);
						await page.getByTestId("app-main").waitFor();
						await page.locator(ready).first().waitFor({ timeout: 20000 });
						await page.waitForTimeout(4000);
						const actualReady = await page.locator(ready).count();
						const p = await page.evaluate(() => ({
							...window.__perf,
							overflow: document.documentElement.scrollWidth > innerWidth,
							heading: document.querySelector("main h1,main h2")?.textContent,
							body: document.querySelector("main")?.innerText.slice(0, 200),
						}));
						let violations = [];
						await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
						if (matrix) {
							await page.evaluate(axe);
							violations = await page.evaluate(async () =>
								(
									await axe.run(document, {
										runOnly: {
											type: "tag",
											values: [
												"wcag2a",
												"wcag2aa",
												"wcag21aa",
												"best-practice",
											],
										},
									})
								).violations.map((v) => ({
									id: v.id,
									nodes: v.nodes.map((n) => n.target),
								})),
							);
							await page.screenshot({
								path: path.join(
									screenshots,
									`${process.env.PERF_PREFIX || "performance"}-${mode}-${name}-${width}-${theme}.png`,
								),
							});
						}
						const result = {
							name,
							width,
							theme,
							...p,
							jsKB: Math.round((bytes / 1024) * 10) / 10,
							requests,
							actualReady,
							errors,
							violations,
						};
						results.push(result);
						console.log(JSON.stringify(result));
						fs.writeFileSync(
							path.join(
								output,
								`${process.env.PERF_PREFIX || "performance"}-${mode}.json`,
							),
							JSON.stringify(results, null, 2),
						);
						if (matrix) {
							try {
								assert.deepEqual(errors, [], `${name}: page errors`);
								assert.equal(
									p.overflow,
									false,
									`${name}: horizontal overflow at ${width}`,
								);
								assert.deepEqual(
									violations,
									[],
									`${name}: axe violations at ${width}/${theme}`,
								);
								assert.ok(
									p.cls < 0.1,
									`${name}: CLS ${p.cls} must stay below .1`,
								);
								if (name === "explore") {
									assert.ok(
										p.cls < 0.02,
										`Explore CLS ${p.cls} must stay below .02`,
									);
									await page.getByRole("searchbox").fill("Chao");
									await page.waitForTimeout(400);
									const cards = page.getByTestId("hub-tree-child");
									assert.equal(
										await cards.count(),
										84,
										"Broad search keeps each of 14 groups to six cards",
									);
									await page.locator(".hub-tree-more-btn").first().click();
									assert.equal(
										await cards.count(),
										96,
										"Reveal exposes the next 12 matching topics",
									);
								}
							} catch (error) {
								result.validationError = error.message;
								process.exitCode = 1;
							}
						}
						await context.close();
						fs.writeFileSync(
							path.join(
								output,
								`${process.env.PERF_PREFIX || "performance"}-${mode}.json`,
							),
							JSON.stringify(results, null, 2),
						);
					}
		} finally {
			await browser.close();
		}
	})().catch((e) => {
		console.error(e);
		process.exitCode = 1;
	});

module.exports = { fixtures, routes };
