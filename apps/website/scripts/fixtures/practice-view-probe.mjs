import { i18nResolve } from "./i18n-stubs.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadBindings, transformSync } from "next/dist/build/swc/index.js";
// Production TSX + API decoders; only React scheduling, JSX tree and leaf device/UI surfaces are replaced.
// shortcut: no DOM/concurrent React; browser QA is still needed for focus/layout and hardware.
let context,
	effects = [],
	dirty = false,
	tree;
const contexts = new Map(),
	changed = (a, b) =>
		!a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
const hooks = {
	useState(init) {
		const c = context,
			i = c.cursor++;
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
		const c = context,
			i = c.cursor++;
		c.cells[i] ??= { current: init };
		return c.cells[i];
	},
	useCallback(fn, deps) {
		const c = context,
			i = c.cursor++;
		if (!c.cells[i] || changed(c.cells[i].deps, deps))
			c.cells[i] = { fn, deps };
		return c.cells[i].fn;
	},
	useMemo(fn, deps) {
		return hooks.useCallback(fn, deps)();
	},
	useEffect(fn, deps) {
		const c = context,
			i = c.cursor++;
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
globalThis.__practiceViewHooks = hooks;
const data = (s) => `data:text/javascript,${encodeURIComponent(s)}`;
const react = data(
	"export const {useState,useRef,useCallback,useMemo,useEffect}=globalThis.__practiceViewHooks;",
);
const jsx = data(
	"export const Fragment='fragment';export const jsx=(type,props,key)=>({type,props,key});export const jsxs=jsx;",
);
const target = new URL(
	"../../app/(app)/app/tu-dien/video-practice.tsx",
	import.meta.url,
);
await loadBindings();
const code = transformSync(
	`${readFileSync(target, "utf8")}\nexport { VideoPractice };`,
	{
		filename: fileURLToPath(target),
		jsc: {
			parser: { syntax: "typescript", tsx: true },
			transform: { react: { runtime: "automatic" } },
		},
		module: { type: "es6" },
	},
).code;
const stubs = {
	"lucide-react":
		"AlertCircle ArrowLeft ArrowRight BookOpen Camera Check CheckCircle2 ChevronDown Eye GripVertical Info Lightbulb ListChecks LockKeyhole Maximize2 Play Puzzle RefreshCw RotateCcw",
	"app-link": "AppLink",
	"app-session-guard": "useAppAccount",
	"app-shell": "AppHeaderContent",
	"image-lightbox": "ImageLightbox safeLightboxImageSrc",
	"sign-video": "SignVideo",
	"camera-practice-panel": "CameraPracticePanel",
	"learn-controls": "LearningError LearningPager",
	"learn-preview": "LearningPhoto",
};
registerHooks({
	resolve(s, c, next) {
		const intl = i18nResolve(s);
		if (intl) return intl;
		if (c.parentURL === target.href) {
			if (s === "react") return { url: react, shortCircuit: true };
			if (s === "react/jsx-runtime") return { url: jsx, shortCircuit: true };
			if (s === "next/dynamic") {
				return {
					url: data("export default function dynamic(){return 'CameraPracticePanel';}"),
					shortCircuit: true,
				};
			}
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
		return url === target.href
			? { format: "module", source: code, shortCircuit: true }
			: next(url, c);
	},
});
const { VideoPractice } = await import(target.href);
const { ApiError } = await import("../../lib/app-session.ts");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const media = {
	videoUrl: `/sign-media/${"a".repeat(64)}.mp4`,
	posterUrl: "",
	answerMaskKind: null,
	answerMasked: true,
};
const quiz = {
	questionId: id(1),
	direction: "VIDEO_TO_MEANING",
	prompt: media,
	options: [1, 2, 3, 4].map((n) => ({
		optionId: id(n + 10),
		label: `Nghĩa ${n}`,
	})),
	attempts: 5,
	lastCorrect: false,
	solved: false,
	exhausted: true,
	correctOptionId: id(11),
};
const camera = {
	questionId: id(2),
	type: "camera",
	direction: "CAMERA",
	entryId: "0123456789abcdef01234568",
	required: false,
	signTemplate: null,
	prompt: { label: "Xin chào" },
	options: [],
	attempts: 0,
	lastCorrect: null,
	solved: false,
	exhausted: false,
};
const mode = process.argv[2];
let session = {
	sessionId: "0123456789abcdef01234567",
	status: "OPEN",
	page: 1,
	expiresAt: "2030-01-01T00:00:00Z",
	remaining: 1,
	questions: [quiz, camera],
};
if (mode === "legacy")
	session = { ...session, status: "COMPLETED", questions: [quiz] };
if (mode === "gate-off")
	session = { ...session, status: "COMPLETED", cameraRequired: false };
if (
	mode === "skip-empty" ||
	mode === "sentence-stage2" ||
	mode === "sentence-stage2-replay" ||
	mode === "sentence-stage2-all-replayed"
)
	session = {
		...session,
		remaining: 0,
		questions: [{ ...quiz, solved: true, lastCorrect: true }, camera],
	};
if (mode === "composite")
	session = {
		...session,
		cameraRequired: true,
		status: "COMPLETED",
		questions: [
			{
				...quiz,
				attempts: 1,
				lastCorrect: true,
				solved: true,
				exhausted: false,
			},
			{ ...camera, required: true },
		],
	};
if (mode === "unlock")
	session = {
		...session,
		cameraRequired: true,
		remaining: 2,
		questions: [
			{
				...quiz,
				attempts: 0,
				lastCorrect: null,
				exhausted: false,
				correctOptionId: undefined,
			},
			{
				questionId: camera.questionId,
				type: "camera",
				direction: "CAMERA",
				locked: true,
			},
		],
	};
if (mode === "skip-then-quiz")
	session = {
		...session,
		questions: [
			{
				...quiz,
				questionId: id(3),
				attempts: 1,
				solved: true,
				exhausted: false,
				lastCorrect: true,
			},
			camera,
			{
				...quiz,
				attempts: 0,
				lastCorrect: null,
				exhausted: false,
				correctOptionId: undefined,
			},
		],
	};
if (mode.startsWith("skip-receipt") || mode === "skip-new-session")
	session = {
		...session,
		remaining:
			mode.endsWith("exhausted") || mode === "skip-new-session" ? 1 : 0,
		questions: [
			{ ...quiz, solved: !mode.endsWith("exhausted") },
			camera,
			{
				...camera,
				questionId: id(4),
				entryId: "0123456789abcdef01234570",
				prompt: { label: "Camera B" },
			},
		],
	};
const completions = [];
const sentenceExerciseStarts = [];
const sentenceAnswerCalls = [];
const committedSentenceAnswers = new Map();
let dropFirstSentenceAnswerResponse =
	mode === "sentence-stage2-replay" || mode === "sentence-stage2-all-replayed";
let saved;
const request = async (url, decode, options = {}) => {
	if (url.endsWith("/complete")) {
		completions.push(options.body);
		if (
			session.status !== "COMPLETED" &&
			session.remaining &&
			!options.body.skipRemaining
		)
			throw new ApiError(409, "PRACTICE_INCOMPLETE");
		return decode({
			summary: { score: 0, total: 1 },
			updated: [
				{
					entryId: camera.entryId,
					stage: "LEARNING",
					nextReviewAt: null,
					promoted: false,
				},
			],
		});
	}
	if (url.endsWith("/camera-results")) {
		assert.equal(options.body.questionId, id(4));
		session = {
			...session,
			questions: session.questions.map((q) =>
				q.questionId === id(4)
					? { ...q, solved: true, attempts: 1, lastCorrect: true }
					: q,
			),
		};
		return decode({
			correct: true,
			attempts: 1,
			remaining: session.remaining,
			requeue: false,
		});
	}
	if (url.endsWith("/answers")) {
		if (mode === "skip-then-quiz") {
			session = {
				...session,
				remaining: 0,
				questions: session.questions.map((q) =>
					q.questionId === quiz.questionId
						? { ...q, attempts: 1, solved: true, lastCorrect: true }
						: q,
				),
			};
			return decode({
				correct: true,
				attempts: 1,
				remaining: 0,
				requeue: false,
				correctOptionId: id(11),
			});
		}
		session = {
			...session,
			remaining: 1,
			questions: [
				{
					...session.questions[0],
					attempts: 1,
					lastCorrect: true,
					solved: true,
				},
				{ ...camera, required: true, locked: false },
			],
		};
		return decode({
			correct: true,
			attempts: 1,
			remaining: 1,
			requeue: false,
			correctOptionId: id(11),
		});
	}
	if (url.endsWith("/sentences")) {
		if (
			mode === "sentence-stage2" ||
			mode === "sentence-stage2-replay" ||
			mode === "sentence-stage2-all-replayed"
		) {
			const unit1 = {
				id: "0123456789abcdef01234581",
				topicId: "0123456789abcdef01234569",
				order: 1,
				title: "Chào hỏi buổi sáng",
				type: "SENTENCE",
				contentVersion: 1,
				locked: false,
				lockReason: null,
				unlock: { required: 2, remembered: 2, threshold: 2 },
				availableExerciseTypes: ["WATCH_AND_PICK_MEANING"],
				progress: null,
				videoUrl: media.videoUrl,
			};
			const unit2 = {
				...unit1,
				id: "0123456789abcdef01234582",
				order: 2,
				title: "Cảm ơn bạn nhiều",
			};
			const units =
				mode === "sentence-stage2-replay" ? [unit1, unit2] : [unit1];
			return decode({
				units,
				summary: {
					total: units.length,
					unlocked: units.length,
					seen: 0,
					meaningCorrect: 0,
				},
			});
		}
		return decode({
			units: [],
			summary: { total: 0, unlocked: 0, seen: 0, meaningCorrect: 0 },
		});
	}
	if (url.endsWith("/exercises")) {
		const isUnit2 = url.includes("0123456789abcdef01234582");
		const unitId = isUnit2
			? "0123456789abcdef01234582"
			: "0123456789abcdef01234581";
		const exerciseId = isUnit2
			? "2123456789abcdef01234582"
			: "2123456789abcdef01234581";
		sentenceExerciseStarts.push({ unitId, exerciseId });
		return decode({
			exerciseId,
			unitId,
			contentVersion: 1,
			type: "WATCH_AND_PICK_MEANING",
			videoUrl: media.videoUrl,
			options: [
				{ id: id(21), text: "Chào buổi sáng" },
				{ id: id(22), text: "Tạm biệt bạn" },
				{ id: id(23), text: "Cảm ơn nhiều" },
				{ id: id(24), text: "Hẹn gặp lại" },
			],
			expiresAt: "2030-01-01T00:00:00Z",
		});
	}
	if (url.endsWith("/answer")) {
		sentenceAnswerCalls.push({ url, body: options.body });
		const { exerciseId, choiceId } = options.body;
		const existing = committedSentenceAnswers.get(exerciseId);
		if (existing) {
			if (existing.choiceId !== choiceId) {
				throw new ApiError(409, "ANSWER_ALREADY_SUBMITTED");
			}
			return decode({ ...existing.verdict, replayed: true });
		}
		const isUnit2 = url.includes("0123456789abcdef01234582");
		const correct = isUnit2 ? choiceId === id(23) : choiceId === id(21);
		const verdict = {
			correct,
			firstTry: true,
			replayed: false,
			vietnameseMeaning: isUnit2 ? "Cảm ơn nhiều" : "Chào buổi sáng",
			signGloss: isUnit2 ? "CẢM-ƠN" : "CHÀO · BUỔI-SÁNG",
		};
		committedSentenceAnswers.set(exerciseId, { choiceId, verdict });
		if (dropFirstSentenceAnswerResponse) {
			dropFirstSentenceAnswerResponse = false;
			throw new TypeError("Failed to fetch");
		}
		return decode(verdict);
	}
	if (url.endsWith("camera-policy"))
		return decode({
			enabled: false,
			requiredForProgress: false,
			thresholds: { score: 0.5, quality: 0.8 },
			scorerVersion: "landmark-dtw-v1",
			bypassReasons: ["NO_TEMPLATE"],
			allowedTemplateStatuses: ["READY"],
		});
	const value = decode(structuredClone(session));
	assert.ok(value, "GET/start session decoder rejected fixture");
	return value;
};
const props = {
	topicId: "0123456789abcdef01234569",
	accountId: "account",
	page: 1,
	pages: 1,
	wordLookup: new Map(),
	initialSessionId: session.sessionId,
	request,
	back() {},
	skip() {},
	done() {},
	onUnavailable() {},
	onCompleted(v) {
		saved = v;
	},
};
function mount(n, path = "root") {
	if (n == null || typeof n !== "object") return n;
	if (Array.isArray(n)) return n.map((v, i) => mount(v, `${path}/${i}`));
	if (typeof n.type === "function") {
		const key = `${path}/${n.type.name}/${n.key ?? ""}`;
		context = contexts.get(key) ?? { cells: [], cursor: 0 };
		contexts.set(key, context);
		context.cursor = 0;
		return mount(n.type(n.props), key);
	}
	return {
		...n,
		props: {
			...n.props,
			children: mount(n.props?.children, `${path}/children`),
		},
	};
}
function flush() {
	for (let i = 0; i < 30; i++) {
		dirty = false;
		tree = mount({ type: VideoPractice, props });
		const pending = effects;
		effects = [];
		for (const effect of pending) effect();
		if (!dirty) return;
	}
	throw Error("render did not settle");
}
async function settle() {
	for (let i = 0; i < 12; i++) {
		await new Promise((r) => setImmediate(r));
		flush();
	}
}
function nodes(n) {
	if (n == null || typeof n !== "object") return [];
	if (Array.isArray(n)) return n.flatMap(nodes);
	return [n, ...nodes(n.props?.children)];
}
function text(n) {
	if (n == null || typeof n === "boolean") return "";
	if (typeof n !== "object") return String(n);
	if (Array.isArray(n)) return n.map(text).join("");
	return text(n.props?.children);
}
async function click(label) {
	const n = nodes(tree).find(
		(n) => n.type === "button" && text(n).includes(label),
	);
	assert.ok(n, `Missing button ${label}: ${text(tree)}`);
	assert.ok(!n.props.disabled);
	n.props.onClick();
	flush();
	await settle();
}
flush();
await settle();
if (mode === "skip-new-session") {
	await click("Bỏ qua camera tùy chọn");
	session = { ...session, sessionId: "0123456789abcdef01234572" };
	nodes(tree)
		.find((n) => n.type === "CameraPracticePanel")
		.props.onPolicyStale();
	await settle();
	await click("Bỏ qua camera tùy chọn");
	assert.ok(
		nodes(tree).some(
			(n) =>
				n.type === "CameraPracticePanel" && n.props.entryId === camera.entryId,
		),
		"new session retained the previous session's skips",
	);
	assert.equal(completions.length, 0);
} else if (mode.startsWith("skip-receipt")) {
	await click("Bỏ qua camera tùy chọn");
	assert.match(text(tree), /Camera B/);
	// Policy reload uses another GET before the receipt GET; both must retain A's skip.
	let panel = nodes(tree).find((n) => n.type === "CameraPracticePanel");
	panel.props.onPolicyStale();
	await settle();
	assert.match(text(tree), /Camera B/);
	panel = nodes(tree).find((n) => n.type === "CameraPracticePanel");
	panel.props.onAttemptConfirmed(null, {
		attemptId: "0123456789abcdef01234571",
	});
	await settle();
	assert.ok(
		!nodes(tree).some((n) => n.type === "CameraPracticePanel"),
		"GET replayed skipped camera A",
	);
	if (mode.endsWith("exhausted")) {
		assert.equal(completions.length, 0);
		assert.ok(
			nodes(tree).some(
				(n) => n.props?.["data-testid"] === "practice-exhausted-finish",
			),
		);
		await click("Lưu kết quả");
	}
	assert.deepEqual(completions, [
		mode.endsWith("exhausted") ? { skipRemaining: true } : {},
	]);
	assert.deepEqual(saved.summary, { score: 0, total: 1 });
	assert.ok(
		nodes(tree).some((n) => n.props?.["data-testid"] === "practice-results"),
	);
} else if (mode === "skip") {
	await click("Bỏ qua camera tùy chọn");
	assert.equal(
		completions.length,
		0,
		"Skip optional camera with exhausted quiz must await explicit skip confirmation",
	);
	assert.ok(
		nodes(tree).some(
			(n) => n.props?.["data-testid"] === "practice-exhausted-finish",
		),
	);
	await click("Lưu kết quả");
	assert.deepEqual(completions, [{ skipRemaining: true }]);
	assert.equal(saved.summary.score, 0);
	assert.ok(
		nodes(tree).some((n) => n.props?.["data-testid"] === "practice-results"),
	);
	assert.match(text(tree), /Bạn trả lời đúng ngay lần đầu/);
	assert.doesNotMatch(text(tree), /camera bắt buộc/);
} else if (mode === "skip-empty") {
	await click("Bỏ qua camera tùy chọn");
	assert.deepEqual(completions, [{}]);
	assert.ok(saved);
	assert.ok(
		nodes(tree).some((n) => n.props?.["data-testid"] === "practice-results"),
		"no unlocked sentences silently skips Stage 2 straight to results",
	);
} else if (mode === "sentence-stage2") {
	await click("Bỏ qua camera tùy chọn");
	assert.deepEqual(completions, [{}]);
	assert.ok(
		nodes(tree).some((n) => n.props?.["data-testid"] === "practice-sentence-stage"),
		"unlocked topic sentences enter Stage 2 Ký hiệu trong câu",
	);
	assert.match(text(tree), /Ký hiệu trong câu/);
	const sentenceOpt = nodes(tree).find(
		(n) => n.props?.["data-testid"] === "practice-sentence-option-0",
	);
	assert.ok(sentenceOpt, "missing sentence option 0");
	sentenceOpt.props.onClick();
	flush();
	await click("Kiểm tra");
	assert.match(text(tree), /Chính xác/);
	await click("Xem tổng kết");
	assert.ok(
		nodes(tree).some((n) => n.props?.["data-testid"] === "practice-results"),
		"finishes on session summary after Stage 2",
	);
	assert.match(text(tree), /Ký hiệu trong câu.*Đúng 1\/1 câu/);
	assert.match(text(tree), /Luyện thêm câu/);
} else if (
	mode === "sentence-stage2-replay" ||
	mode === "sentence-stage2-all-replayed"
) {
	await click("Bỏ qua camera tùy chọn");
	assert.equal(sentenceExerciseStarts.length, 1);
	const opt0 = nodes(tree).find(
		(n) => n.props?.["data-testid"] === "practice-sentence-option-0",
	);
	assert.ok(opt0, "missing sentence option 0");
	opt0.props.onClick();
	flush();
	// First submit commits on server then loses response -> error alert with Thử lại.
	await click("Kiểm tra");
	assert.equal(sentenceAnswerCalls.length, 1);
	assert.equal(sentenceExerciseStarts.length, 1);
	const lockedOpt = nodes(tree).find(
		(n) => n.props?.["data-testid"] === "practice-sentence-option-1",
	);
	assert.equal(
		lockedOpt?.props?.disabled,
		true,
		"options must stay locked while pending sentence receipt awaits retry",
	);
	const retryBtn = nodes(tree).find(
		(n) => n.props?.["data-testid"] === "practice-sentence-retry-btn",
	);
	assert.ok(retryBtn, "missing retry button after lost sentence answer response");
	retryBtn.props.onClick();
	flush();
	await settle();
	// Retry must replay the exact committed exerciseId/choiceId without reloading a fresh exercise.
	assert.equal(
		sentenceExerciseStarts.length,
		1,
		"retry must preserve committed exercise instead of calling /exercises again",
	);
	assert.equal(sentenceAnswerCalls.length, 2);
	assert.deepEqual(sentenceAnswerCalls[1].body, sentenceAnswerCalls[0].body);
	assert.match(text(tree), /Chính xác/);

	if (mode === "sentence-stage2-replay") {
		await click("Câu tiếp theo");
		assert.equal(sentenceExerciseStarts.length, 2);
		const wrongOpt = nodes(tree).find(
			(n) => n.props?.["data-testid"] === "practice-sentence-option-0",
		);
		wrongOpt.props.onClick();
		flush();
		await click("Kiểm tra");
		assert.match(text(tree), /Chưa đúng/);
	}

	await click("Xem tổng kết");
	assert.ok(
		nodes(tree).some((n) => n.props?.["data-testid"] === "practice-results"),
	);
	assert.ok(
		nodes(tree).some(
			(n) => n.props?.["data-testid"] === "practice-sentence-summary",
		),
		"replayed sentence receipt must still appear in session summary",
	);
	const expected =
		mode === "sentence-stage2-replay" ? /Đúng 1\/2 câu/ : /Đúng 1\/1 câu/;
	assert.match(text(tree), expected);
} else if (mode === "legacy" || mode === "gate-off") {
	assert.match(text(tree), /Bạn trả lời đúng ngay lần đầu/);
	assert.doesNotMatch(text(tree), /camera bắt buộc/);
} else if (mode === "composite") {
	assert.match(text(tree), /đạt điều kiện trong phiên/);
	assert.match(text(tree), /camera bắt buộc/);
	assert.equal(saved.summary.score, 0);
} else if (mode === "skip-then-quiz") {
	await click("Bỏ qua camera tùy chọn");
	const option = nodes(tree).find(
		(n) => n.props?.["data-option-id"] === id(11),
	);
	option.props.onClick();
	flush();
	await click("Kiểm tra");
	await click("Xem kết quả");
	assert.deepEqual(completions, [{}]);
} else if (mode === "unlock") {
	assert.match(text(tree), /Câu 1 \/ 2/);
	assert.ok(
		nodes(tree).some((n) => n.props?.["data-testid"] === "practice-question"),
	);
	const option = nodes(tree).find(
		(n) => n.props?.["data-option-id"] === id(11),
	);
	option.props.onClick();
	flush();
	await click("Kiểm tra");
	await click("Câu tiếp theo");
	assert.match(text(tree), /Thực hành camera/);
	assert.equal(completions.length, 0);
}
process.stdout.write(
	JSON.stringify({ mode, completions, score: saved?.summary.score }),
);
