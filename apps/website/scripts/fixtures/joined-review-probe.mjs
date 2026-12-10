import { i18nResolve } from "./i18n-stubs.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { loadBindings, transformSync } from "next/dist/build/swc/index.js";

// Production TSX for TodayReviewScreen, ReviewQuizPage, and SentenceUnitScreen.
// Only React scheduling, Next router/searchParams, and leaf UI primitives are stubbed.
let context;
let effects = [];
let dirty = false;
let tree;
const contexts = new Map();
const changed = (a, b) =>
	!a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));

const hooks = {
	useId() {
		return hooks.useRef("n4-fixture-id").current;
	},
	useState(init) {
		const c = context;
		const i = c.cursor++;
		c.cells[i] ??= { value: typeof init === "function" ? init() : init };
		return [
			c.cells[i].value,
			(v) => {
				const n = typeof v === "function" ? v(c.cells[i].value) : v;
				if (!Object.is(n, c.cells[i].value)) {
					c.cells[i].value = n;
					dirty = true;
				}
			},
		];
	},
	useRef(init) {
		const c = context;
		const i = c.cursor++;
		c.cells[i] ??= { current: init };
		return c.cells[i];
	},
	useCallback(fn, deps) {
		const c = context;
		const i = c.cursor++;
		if (!c.cells[i] || changed(c.cells[i].deps, deps))
			c.cells[i] = { fn, deps };
		return c.cells[i].fn;
	},
	useMemo(fn, deps) {
		return hooks.useCallback(fn, deps)();
	},
	useEffect(fn, deps) {
		const c = context;
		const i = c.cursor++;
		if (!c.cells[i] || changed(c.cells[i].deps, deps)) {
			const old = c.cells[i];
			c.cells[i] = { deps };
			effects.push(() => {
				old?.cleanup?.();
				c.cells[i].cleanup = fn();
			});
		}
	},
};

globalThis.__n4Hooks = hooks;
const data = (s) => `data:text/javascript,${encodeURIComponent(s)}`;
const react = data(
	"export const {useState,useRef,useCallback,useMemo,useEffect,useId}=globalThis.__n4Hooks;",
);
const jsx = data(
	"export const Fragment='fragment';export const jsx=(type,props,key)=>({type,props,key});export const jsxs=jsx;",
);

const todayTarget = new URL(
	"../../app/(app)/app/tu-dien/on-tap/hom-nay/today-review.tsx",
	import.meta.url,
);
const quizTarget = new URL(
	"../../app/(app)/app/tu-dien/on-tap/review-quiz.tsx",
	import.meta.url,
);
const sentenceTarget = new URL(
	"../../app/(app)/app/tu-dien/chu-de/[id]/cau/sentence-unit-screen.tsx",
	import.meta.url,
);

await loadBindings();
const compile = (url, extra = "") =>
	transformSync(`${readFileSync(url, "utf8")}${extra}`, {
		filename: fileURLToPath(url),
		jsc: {
			parser: { syntax: "typescript", tsx: true },
			transform: { react: { runtime: "automatic" } },
		},
		module: { type: "es6" },
	}).code;

const compiled = new Map([
	[decodeURIComponent(todayTarget.href).toLowerCase(), compile(todayTarget)],
	[decodeURIComponent(quizTarget.href).toLowerCase(), compile(quizTarget)],
	[
		decodeURIComponent(sentenceTarget.href).toLowerCase(),
		compile(sentenceTarget, "\nexport { SentenceUnitScreen };"),
	],
]);

const reviewCopyUrl = new URL("../../lib/i18n/learning-review.ts", import.meta.url).href;
// The probe renders Vietnamese copy; the real client hook needs a next-intl provider.
const reviewClientStub = `import {viCopy} from ${JSON.stringify(reviewCopyUrl)};export const useReviewCopy=()=>viCopy;export const usePagerLabels=()=>undefined;export const useTabLabels=()=>undefined;export const viTag=(c)=>c;export const strongTag=(c)=>c;`;

const stubs = {
	"dictionary-meaning": "VslDisclaimer",
	"lucide-react":
		"AlertCircle AlertTriangle ArrowLeft ArrowRight BookMarked BookOpen Camera Check CheckCircle2 ChevronDown ChevronUp Clock Eye HelpCircle History Keyboard Layers Lightbulb ListChecks LockKeyhole MessageSquareText Play RefreshCw Repeat RotateCcw ShieldAlert Sparkles Trophy X XCircle",
	"app-link": "AppLink",
	"app-shell": "AppHeaderContent",
	"sign-video": "SignVideo",
	button: "Button",
	"learn-controls": "LearningError LearningPager LearningRefresh",
};

const pushedRoutes = [];
globalThis.__n4Nav = {
	params: { id: "444444444444444444444444" },
	search: new URLSearchParams("source=today"),
	push: (href) => pushedRoutes.push(href),
};

registerHooks({
	resolve(s, c, next) {
		const intl = i18nResolve(s);
		if (intl) return intl;
		const parent = decodeURIComponent(c.parentURL ?? "").toLowerCase();
		if (compiled.has(parent)) {
			if (s.endsWith("/app-session-guard"))
				return {
					url: data(
						"export const useAppAccount=()=>({id:'user-n4',request:globalThis.__request});",
					),
					shortCircuit: true,
				};
			if (s === "next/navigation" || s.endsWith("/i18n/app-navigation"))
				return {
					url: data(
						"export const useRouter=()=>({push:globalThis.__n4Nav.push});export const useParams=()=>globalThis.__n4Nav.params;export const useSearchParams=()=>globalThis.__n4Nav.search;",
					),
					shortCircuit: true,
				};
			if (s.endsWith("/learning-review-client"))
				return {
					url: data(reviewClientStub),
					shortCircuit: true,
				};
			if (s === "react") return { url: react, shortCircuit: true };
			if (s === "react/jsx-runtime") return { url: jsx, shortCircuit: true };
			for (const [name, fields] of Object.entries(stubs))
				if (s === name || s.endsWith(`/${name}`))
					return {
						url: data(
							fields
								.split(" ")
								.map((n) => `export const ${n}=${JSON.stringify(n)};`)
								.join(""),
						),
						shortCircuit: true,
					};
		}
		if (s.endsWith(".css"))
			return { url: data("export {};"), shortCircuit: true };
		if (s.startsWith(".") && c.parentURL?.startsWith("file:")) {
			const base = new URL(s, c.parentURL);
			for (const ext of [".ts", "/index.ts"]) {
				const url = new URL(base.href + ext);
				if (existsSync(url)) return next(url.href, c);
			}
		}
		return next(s, c);
	},
	load(url, c, next) {
		const key = decodeURIComponent(url).toLowerCase();
		return compiled.has(key)
			? { format: "module", source: compiled.get(key), shortCircuit: true }
			: next(url, c);
	},
});

const { TodayReviewScreen } = await import(todayTarget.href);
const { ReviewQuizPage } = await import(quizTarget.href);
const { SentenceUnitScreen } = await import(sentenceTarget.href);

function createMemoryStorage() {
	const map = new Map();
	return {
		getItem: (k) => (map.has(k) ? map.get(k) : null),
		setItem: (k, v) => map.set(k, String(v)),
		removeItem: (k) => map.delete(k),
		clear: () => map.clear(),
	};
}

const localStorageMock = createMemoryStorage();
const sessionStorageMock = createMemoryStorage();

globalThis.window = {
	localStorage: localStorageMock,
	sessionStorage: sessionStorageMock,
	addEventListener() {},
	removeEventListener() {},
	requestAnimationFrame(fn) {
		fn();
	},
};

function renderNode(node, path) {
	if (!node || typeof node !== "object") return node;
	if (Array.isArray(node))
		return node.map((child, idx) => renderNode(child, `${path}.${idx}`));
	if (typeof node.type === "function") {
		const key = `${path}:${node.type.name}:${node.key ?? ""}`;
		const prev = context;
		context = contexts.get(key) ?? { cells: [] };
		contexts.set(key, context);
		context.cursor = 0;
		const out = renderNode(node.type(node.props ?? {}), key);
		context = prev;
		return out;
	}
	return node.props?.children === undefined
		? node
		: {
				...node,
				props: {
					...node.props,
					children: renderNode(node.props.children, `${path}.c`),
				},
			};
}

let activeRoot = null;
function flush() {
	for (let i = 0; i < 40; i++) {
		dirty = false;
		tree = renderNode(activeRoot(), "root");
		const queued = effects.splice(0);
		for (const fn of queued) fn();
		if (!dirty && !effects.length) return;
	}
	throw new Error("render did not settle");
}

const settle = async () => {
	for (let i = 0; i < 8; i++) {
		await new Promise((r) => setImmediate(r));
		flush();
	}
};

function mount(factory) {
	contexts.clear();
	effects = [];
	activeRoot = factory;
	flush();
}

function find(node, predicate) {
	if (!node || typeof node !== "object") return;
	if (Array.isArray(node)) {
		for (const child of node) {
			const hit = find(child, predicate);
			if (hit) return hit;
		}
		return;
	}
	if (predicate(node)) return node;
	return find(node.props?.children, predicate);
}

function text(node) {
	if (node == null || typeof node === "boolean") return "";
	if (typeof node === "string" || typeof node === "number") return String(node);
	if (Array.isArray(node)) return node.map(text).join("");
	return text(node.props?.children);
}

const byTestId = (id) => find(tree, (n) => n.props?.["data-testid"] === id);

const TOPIC = "111111111111111111111111";
const ENTRY = "222222222222222222222222";
const UNIT_1 = "333333333333333333333331";
const UNIT_2 = "333333333333333333333332";
const EX_1 = "555555555555555555555551";
const EX_2 = "555555555555555555555552";
const OPT_1 = "00000000-0000-4000-8000-000000000001";
const OPT_2 = "00000000-0000-4000-8000-000000000002";
const OPT_3 = "00000000-0000-4000-8000-000000000003";
const OPT_4 = "00000000-0000-4000-8000-000000000004";
const VIDEO = `/sign-media/${"a".repeat(64)}.mp4`;

function makeUnit(id, order) {
	return {
		id,
		topicId: TOPIC,
		order,
		title: `Bài học câu ${order}`,
		type: "SENTENCE",
		contentVersion: 1,
		locked: false,
		lockReason: null,
		unlock: { required: 5, remembered: 5, threshold: 4 },
		availableExerciseTypes: ["WATCH_AND_PICK_MEANING"],
		progress: {
			seen: true,
			meaningCorrect: true,
			orderCorrect: false,
			attempts: 1,
			firstTryCorrect: 1,
			nextReviewAt: "2026-12-09T00:00:00.000Z",
		},
		videoUrl: VIDEO,
	};
}

const scenario = process.argv[2];

if (scenario === "words-only-format-memory") {
	globalThis.__request = async (path, decode) => {
		assert.equal(path, "/api/v1/learning/review/queue");
		return decode({
			items: [
				{
					type: "WORD",
					entryId: ENTRY,
					topicId: TOPIC,
					topicTitle: "Gia đình",
					word: "Mẹ",
					stage: "REVIEW",
					dueAt: null,
					stubborn: true,
				},
			],
			counts: { words: 1, sentences: 0, total: 1, reviewedToday: 2, remaining: 8 },
			dailyLimit: 10,
			timeZone: "Asia/Ho_Chi_Minh",
			date: "2026-12-10",
			estimatedMinutes: 1,
			degraded: false,
			message: "Chọn thời lượng để ôn.",
		});
	};
	mount(() => ({ type: TodayReviewScreen, props: {} }));
	await settle();
	assert.equal(byTestId("today-review-plan")?.props?.["data-flow"], "words_only");
	assert.equal(text(byTestId("today-review-daily-progress")), "2/10");
	assert.equal(text(byTestId("today-review-remaining")), "8 lượt");
	assert.equal(byTestId("today-format-choice")?.props?.["aria-pressed"], true);
	assert.match(text(byTestId("today-review-format-note")), /Mặc định trên web/);

	// Switch to RECALL and verify persistence across remount
	byTestId("today-format-recall").props.onClick();
	await settle();
	assert.equal(byTestId("today-format-recall")?.props?.["aria-pressed"], true);

	mount(() => ({ type: TodayReviewScreen, props: {} }));
	await settle();
	assert.equal(byTestId("today-format-recall")?.props?.["aria-pressed"], true);
	assert.match(text(byTestId("today-review-format-note")), /đã chọn trước đó/);
	console.log(JSON.stringify({ ok: true }));
} else if (scenario === "sentences-only") {
	globalThis.__request = async (path, decode) => {
		assert.equal(path, "/api/v1/learning/review/queue");
		return decode({
			items: [
				{
					type: "SENTENCE",
					entryId: null,
					unitId: UNIT_1,
					topicId: TOPIC,
					topicTitle: "Gia đình",
					word: "Bài học câu 1",
					stage: "REVIEW",
					dueAt: null,
					stubborn: false,
				},
			],
			counts: { words: 0, sentences: 1, total: 1, reviewedToday: 3, remaining: 7 },
			dailyLimit: 10,
			timeZone: "Asia/Ho_Chi_Minh",
			date: "2026-12-10",
			estimatedMinutes: 1,
			degraded: false,
			message: "Hôm nay có câu cần ôn.",
		});
	};
	mount(() => ({ type: TodayReviewScreen, props: {} }));
	await settle();
	assert.equal(byTestId("today-review-plan")?.props?.["data-flow"], "sentences_only");
	assert.ok(byTestId("today-review-sentence-primary"));
	assert.equal(
		byTestId("today-review-sentences-cta")?.props?.href,
		"/app/tu-dien/on-tap/cau?source=today",
	);
	console.log(JSON.stringify({ ok: true }));
} else if (scenario === "mixed-over-30") {
	globalThis.__request = async (path, decode) => {
		assert.equal(path, "/api/v1/learning/review/queue");
		return decode({
			items: [
				{
					type: "WORD",
					entryId: ENTRY,
					topicId: TOPIC,
					topicTitle: "Gia đình",
					word: "Mẹ",
					stage: "REVIEW",
					dueAt: null,
					stubborn: false,
				},
				...Array.from({ length: 32 }, (_, idx) => ({
					type: "SENTENCE",
					entryId: null,
					unitId: `33333333333333333333${String(idx + 1).padStart(4, "0")}`,
					topicId: TOPIC,
					topicTitle: "Gia đình",
					word: `Bài học câu ${idx + 1}`,
					stage: "REVIEW",
					dueAt: null,
					stubborn: false,
				})),
			],
			counts: { words: 1, sentences: 42, total: 43, reviewedToday: 5, remaining: 45 },
			dailyLimit: 50,
			timeZone: "Asia/Ho_Chi_Minh",
			date: "2026-12-10",
			estimatedMinutes: 17,
			degraded: false,
			message: "Chọn thời lượng để ôn.",
		});
	};
	mount(() => ({ type: TodayReviewScreen, props: {} }));
	await settle();
	assert.equal(byTestId("today-review-plan")?.props?.["data-flow"], "mixed");
	assert.match(text(byTestId("today-review-sentence-cap-note")), /42 câu/);
	assert.match(text(byTestId("today-review-sentence-cap-note")), /30 câu/);
	console.log(JSON.stringify({ ok: true }));
} else if (scenario === "word-completion-to-sentences") {
	globalThis.__request = async (path, decode) => {
		if (path === "/api/v1/learning/quizzes/444444444444444444444444") {
			return decode({
				_id: "444444444444444444444444",
				status: "COMPLETED",
				kind: "VIDEO_CHOICE",
				answers: ["opt-1"],
				questions: [
					{
						entryId: ENTRY,
						topicId: TOPIC,
						prompt: "Ký hiệu này có nghĩa là gì?",
						videoUrl: VIDEO,
						thumbnailUrl: "",
						imageUrls: [],
						answerMasked: true,
						options: [
							{ value: "opt-1", label: "Mẹ", answerMasked: false },
							{ value: "opt-2", label: "Bố", answerMasked: false },
							{ value: "opt-3", label: "Anh", answerMasked: false },
							{ value: "opt-4", label: "Em", answerMasked: false },
						],
					},
				],
				result: {
					source: "video-choice",
					score: 10,
					total: 1,
					feedback: "",
					items: [
						{
							entryId: ENTRY,
							topicId: TOPIC,
							word: "Mẹ",
							selectedAnswer: "Mẹ",
							correctAnswer: "Mẹ",
							definition: "",
							usageExample: "",
							score: 10,
							feedback: "",
							stage: "REMEMBERED",
							applied: true,
						},
					],
				},
				libraryChanged: false,
				grading: false,
				createdAt: "2026-12-10T01:00:00.000Z",
			});
		}
		if (path === "/api/v1/learning/review/queue") {
			return decode({
				items: [
					{
						type: "SENTENCE",
						entryId: null,
						unitId: UNIT_1,
						topicId: TOPIC,
						topicTitle: "Gia đình",
						word: "Bài học câu 1",
						stage: "REVIEW",
						dueAt: null,
						stubborn: false,
					},
				],
				counts: { words: 0, sentences: 2, total: 2, reviewedToday: 5, remaining: 5 },
				dailyLimit: 10,
				timeZone: "Asia/Ho_Chi_Minh",
				date: "2026-12-10",
				estimatedMinutes: 1,
				degraded: false,
				message: "Còn câu đến hạn.",
			});
		}
		throw new Error(`Unexpected path: ${path}`);
	};
	mount(() => ({ type: ReviewQuizPage, props: {} }));
	await settle();
	const status = text(byTestId("review-today-queue-status"));
	assert.match(status, /5\/10/);
	assert.match(status, /Còn 5 lượt/);
	const nextBtn = byTestId("review-today-next-step");
	const link = find(nextBtn, (n) => n.type === "AppLink");
	assert.equal(link?.props?.href, "/app/tu-dien/on-tap/cau?source=today");
	assert.match(text(link), /Ôn tiếp câu đến hạn/);
	console.log(JSON.stringify({ ok: true }));
} else if (["sentence-reload-no-double-submit-and-cap", "sentence-wrong-soft-goal"].includes(scenario)) {
	let answerCalls = 0;
	let remaining = 2;
	let reviewedToday = 8;
	let dueUnits = [makeUnit(UNIT_1, 1), makeUnit(UNIT_2, 2)];

	globalThis.__request = async (path, decode, options) => {
		if (path.startsWith("/api/v1/learning/sentences/review-due")) {
			return decode({ units: dueUnits, summary: { due: 42 }, limit: 30 });
		}
		if (path === "/api/v1/learning/review/queue") {
			return decode({
				items: remaining > 0
					? dueUnits.slice(0, remaining).map((u) => ({
							type: "SENTENCE",
							entryId: null,
							unitId: u.id,
							topicId: TOPIC,
							topicTitle: "Gia đình",
							word: u.title,
							stage: "REVIEW",
							dueAt: null,
							stubborn: false,
						}))
					: [],
				counts: {
					words: 0,
					sentences: 42 - (reviewedToday - 8),
					total: 42 - (reviewedToday - 8),
					reviewedToday,
					remaining,
				},
				dailyLimit: 10,
				timeZone: "Asia/Ho_Chi_Minh",
				date: "2026-12-10",
				estimatedMinutes: 1,
				degraded: false,
				message: remaining === 0 ? "Bạn đã đạt mục tiêu hôm nay." : "Ôn câu đến hạn.",
			});
		}
		if (path.startsWith("/api/v1/learning/topics/")) {
			return decode({
				topic: { _id: TOPIC, name: "Gia đình" },
				enrolled: true,
				items: [],
				summary: { learning: 0, total: 10, remembered: 10, review: 0 },
				pagination: { page: 1, pages: 1, total: 0 },
			});
		}
		if (path.endsWith("/exercises")) {
			const unitId = path.includes(UNIT_1) ? UNIT_1 : UNIT_2;
			return decode({
				exerciseId: unitId === UNIT_1 ? EX_1 : EX_2,
				unitId,
				contentVersion: 1,
				type: "WATCH_AND_PICK_MEANING",
				videoUrl: VIDEO,
				options: [
					{ id: OPT_1, text: "Xin chào" },
					{ id: OPT_2, text: "Cảm ơn" },
					{ id: OPT_3, text: "Xin lỗi" },
					{ id: OPT_4, text: "Tạm biệt" },
				],
				expiresAt: "2099-01-01T00:00:00.000Z",
			});
		}
		if (path.endsWith("/answer")) {
			answerCalls += 1;
			reviewedToday += 1;
			remaining = Math.max(0, remaining - 1);
			if (path.includes(UNIT_1)) {
				dueUnits = [makeUnit(UNIT_2, 2)];
			} else {
				dueUnits = [];
			}
			assert.equal(options?.method, "POST");
			return decode({
				correct: scenario !== "sentence-wrong-soft-goal" || path.includes(UNIT_1),
				firstTry: true,
				replayed: false,
				vietnameseMeaning: "Xin chào, bạn khỏe không?",
				signGloss: "XIN-CHÀO · BẠN-KHỎE-KHÔNG",
			});
		}
		throw new Error(`Unexpected path: ${path}`);
	};

	mount(() => ({
		type: SentenceUnitScreen,
		props: { reviewOnly: true, fromTodayReview: true },
	}));
	await settle();
	assert.equal(byTestId("sentence-back-link")?.props?.href, "/app/tu-dien/on-tap/hom-nay");
	assert.match(text(byTestId("sentence-batch-overflow-note")), /2\/42/);
	assert.match(text(byTestId("sentence-today-context")), /8\/10 · Còn 2 lượt/);

	// Pick and submit unit 1 twice rapidly -> only 1 POST /answer!
	byTestId("sentence-option-0").props.onClick();
	await settle();
	const submitBtn = byTestId("sentence-submit-btn");
	submitBtn.props.onClick();
	submitBtn.props.onClick();
	await settle();
	assert.equal(answerCalls, 1);
	assert.match(text(byTestId("sentence-feedback")), /Xin chào, bạn khỏe không\?/);
	assert.match(text(byTestId("sentence-today-context")), /9\/10 · Còn 1 lượt/);

	// Simulate page RELOAD after submitting unit 1 (unit 1 is no longer in review-due!)
	mount(() => ({
		type: SentenceUnitScreen,
		props: { reviewOnly: true, fromTodayReview: true },
	}));
	await settle();
	assert.equal(answerCalls, 1, "reload must not double submit");
	assert.match(
		text(byTestId("sentence-restored-feedback")),
		/Xin chào, bạn khỏe không\?/,
		"feedback from before reload must remain visible",
	);

	// Submit unit 2 -> hits daily cap (10/10, remaining 0)
	byTestId("sentence-option-0").props.onClick();
	await settle();
	byTestId("sentence-submit-btn").props.onClick();
	await settle();
	assert.equal(answerCalls, 2);
	assert.match(text(byTestId("sentence-today-context")), /Đã đạt mục tiêu \(10\/10\)/);
	if (scenario === "sentence-wrong-soft-goal") {
		assert.equal(byTestId("sentence-retry-new-btn")?.props?.disabled, false, "a wrong sentence stays retryable after the soft goal");
	}
	assert.ok(byTestId("sentence-finish-btn"));
	byTestId("sentence-finish-btn").props.onClick();
	await settle();
	assert.ok(byTestId("sentence-completion"));
	assert.ok(byTestId("sentence-next-batch-btn"), "a soft daily goal keeps the next batch available");
	const backToday = find(byTestId("sentence-return-today-btn"), (n) => n.type === "AppLink");
	assert.equal(backToday?.props?.href, "/app/tu-dien/on-tap/hom-nay");
	byTestId("sentence-next-batch-btn").props.onClick();
	await settle();
	assert.equal(byTestId("sentence-completion"), undefined, "remaining zero must not force completion on reload");
	assert.equal(answerCalls, 2, "continuing a batch must not submit an answer");
	console.log(JSON.stringify({ ok: true }));
} else {
	throw new Error(`Unknown scenario: ${scenario}`);
}
