import { i18nResolve } from "./i18n-stubs.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { loadBindings, transformSync } from "next/dist/build/swc/index.js";
import {ApiError} from '../../lib/app-session.ts';

// Production TopicStudy TSX; only React scheduling and leaf UI/router surfaces are stubbed.
let context;
let effects = [];
let dirty = false;
let tree;
const contexts = new Map();
const changed = (a, b) =>
	!a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
const hooks = {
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
globalThis.__studySteppedHooks = hooks;

const data = (s) => `data:text/javascript,${encodeURIComponent(s)}`;
const react = data(
	"export const {useState,useRef,useCallback,useMemo,useEffect}=globalThis.__studySteppedHooks;",
);
const jsx = data(
	"export const Fragment='fragment';export const jsx=(type,props,key)=>({type,props,key});export const jsxs=jsx;",
);
const target = new URL(
	"../../app/(app)/app/tu-dien/topic-study.tsx",
	import.meta.url,
);
await loadBindings();
const code = transformSync(readFileSync(target, "utf8"), {
	filename: fileURLToPath(target),
	jsc: {
		parser: { syntax: "typescript", tsx: true },
		transform: { react: { runtime: "automatic" } },
	},
	module: { type: "es6" },
}).code;

const stubs = {
	"lucide-react":
		"AlertCircle ArrowLeft ArrowRight BookOpen Camera Check CheckCircle2 ChevronDown Eye GripVertical Info Lightbulb ListChecks LockKeyhole Maximize2 Play Puzzle RefreshCw RotateCcw",
	"app-link": "AppLink",
	"app-shell": "AppHeaderContent",
	"learning-support": "SignTutor",
	"image-lightbox": "ImageLightbox safeLightboxImageSrc",
	"sign-video": "SignVideo",
	"camera-practice-panel": "CameraPracticePanel",
	"learn-controls": "LearningError LearningPager",
	"learn-preview": "LearningPhoto",
};

const mode = process.argv[2] ?? "stepped";
const TOPIC_ID = "0123456789abcdef01234569";
const WORD_1 = "0123456789abcdef01234561";
const WORD_2 = "0123456789abcdef01234562";
const WORD_PAGE2 = "0123456789abcdef01234563";
const WORD_MISSING = "0123456789abcdef01234599";
const HASH = "a".repeat(64);
const postedAttempts = [];
const requestedTopicPages = [];
let word1Passed = false;
const isDeeplinkMode = mode.startsWith("deeplink-");
const isCursorMode = mode.startsWith('cursor-');
const cursorWrites = [];
let cursorRemote = {entryId: '000000000000000000000015', version: 1, page: 2, ordinal: 21, pageSize: 20};

const request = async (url, decode, options = {}) => {
	if (url.endsWith("camera-policy")) {
		return decode({
			enabled: !isCursorMode,
			requiredForProgress: !isCursorMode,
			thresholds: { score: 0.5, quality: 0.8 },
			scorerVersion: "landmark-dtw-v1",
			bypassReasons: ["NO_TEMPLATE"],
			allowedTemplateStatuses: ["READY"],
		});
	}
	if (url.endsWith("/camera-attempts")) {
		postedAttempts.push(options.body);
		return decode({ passed: false, bypass: true, bestScore: null, unlocked: true });
	}
	if (/\/cursor(?:\?|$)/.test(url)) {
		if (isCursorMode) {
			const requestedId = new URL(url, 'http://fixture.test').searchParams.get('entryId');
			if (requestedId) {
				const ordinal = parseInt(requestedId, 16);
				return decode({...cursorRemote, entryId: requestedId, ordinal, page: Math.floor((ordinal - 1) / 20) + 1});
			}
			if (options.method === 'PATCH') {
				cursorWrites.push(options.body);
				if (mode === 'cursor-offline') throw new Error('offline');
				if (options.body.expectedVersion !== cursorRemote.version) throw new ApiError(409, 'CURSOR_CONFLICT', cursorRemote);
				cursorRemote = {...cursorRemote, entryId: options.body.entryId, version: cursorRemote.version + 1};
			}
			return decode(cursorRemote);
		}
		const entryId = new URL(url, 'http://fixture.test').searchParams.get('entryId');
		let id = WORD_1, page = 1, ordinal = 1, pageSize = 10;
		if (mode.startsWith('v105-')) {
			const index = entryId ? parseInt(entryId, 16) - 1 : 0;
			id = entryId ?? '000000000000000000000001';
			ordinal = index + 1; page = Math.floor(index / 20) + 1; pageSize = 20;
		} else if (entryId === WORD_PAGE2 && mode !== 'deeplink-locked') {
			id = WORD_PAGE2; page = 2; ordinal = 12;
		}
		return decode({entryId: id, version: options.method === 'PATCH' ? 1 : 0, page, ordinal, pageSize});
	}
	const pageMatch = /[?&]page=(\d+)/.exec(url);
	const reqPage = pageMatch ? Number(pageMatch[1]) : 1;
	requestedTopicPages.push(reqPage);
	if (mode.startsWith("v105-") || isCursorMode) {
		const items = Array.from({ length: 23 }, (_, index) => ({
			_id: (index + 1).toString(16).padStart(24, "0"),
			word: `V105 word ${index + 1}`, stage: isCursorMode ? 'LEARNING' : "REVIEW", cameraExempt: true, unlocked: true,
			videoUrl: `/sign-media/${HASH}.mp4`, imageUrls: [], definition: "V105 fixture",
		}));
		return decode({
			topic: { _id: TOPIC_ID, name: "V105 topic" }, enrolled: true,
			summary: { total: 23, review: 23, learning: 0, remembered: 0 },
			items: items.slice((reqPage - 1) * 20, reqPage * 20),
			pagination: { pageSize: 20, page: reqPage, pages: 2, total: 23 }, resumePage: 1,
		});
	}
	if (isDeeplinkMode) {
		const reviewWord = (id, word, unlocked = true) => ({
			_id: id,
			word,
			stage: "REVIEW",
			cameraStatus: "NONE",
			cameraExempt: false,
			unlocked,
			signTemplate: {
				status: "READY",
				url: `/sign-media/tpl/${HASH}.json`,
				version: "1",
			},
			videoUrl: `/sign-media/${HASH}.mp4`,
			imageUrls: [],
			definition: `Nghĩa của ${word}.`,
		});
		const page1Items = Array.from({ length: 10 }, (_, idx) =>
			reviewWord(idx === 0 ? WORD_1 : `${"b".repeat(23)}${idx}`, `Từ trang 1 #${idx + 1}`, true),
		);
		const page2Items = [
			reviewWord(WORD_2, "Từ trang 2 #1", true),
			reviewWord(WORD_PAGE2, "Từ cần luyện trang 2", mode !== "deeplink-locked"),
		];
		return decode({
			topic: { _id: TOPIC_ID, name: "Giao tiếp", learnerCount: 5 },
			enrolled: true,
			summary: { total: 12, learning: 0, remembered: 0, review: 12 },
			items: reqPage === 2 ? page2Items : page1Items,
			pagination: { pageSize: 10, page: reqPage, pages: 2, total: 12 },
			resumePage: null,
		});
	}
	const isLegacyRemembered = mode === "legacy-remembered";
	return decode({
		topic: { _id: TOPIC_ID, name: "Giao tiếp", learnerCount: 5 },
		enrolled: true,
		summary: {
			total: 2,
			learning: isLegacyRemembered ? 1 : 2,
			remembered: isLegacyRemembered ? 1 : 0,
			review: 0,
		},
		items: [
			{
				_id: WORD_1,
				word: "Xin chào",
				stage: isLegacyRemembered ? "REMEMBERED" : "LEARNING",
				cameraStatus: word1Passed ? "PASSED" : "NONE",
				cameraExempt: false,
				unlocked: true,
				signTemplate: {
					status: "READY",
					url: `/sign-media/tpl/${HASH}.json`,
					version: "1",
				},
				videoUrl: `/sign-media/${HASH}.mp4`,
				imageUrls: [],
				definition: "Lời chào khi gặp nhau.",
			},
			{
				_id: WORD_2,
				word: "Tạm biệt",
				stage: isLegacyRemembered ? "REMEMBERED" : "LEARNING",
				cameraStatus: "NONE",
				cameraExempt: true,
				unlocked: word1Passed,
				signTemplate: null,
				videoUrl: `/sign-media/${HASH}.mp4`,
				imageUrls: [],
				definition: "Lời chào khi chia tay.",
			},
		],
		pagination: { pageSize: 10, page: 1, pages: 1, total: 2 },
		resumePage: 1,
	});
};
globalThis.__studyRequest = request;

registerHooks({
	resolve(s, c, next) {
		const intl = i18nResolve(s);
		if (intl) return intl;
		if (s === "react") return { url: react, shortCircuit: true };
		if (c.parentURL === target.href) {
			if (s === "react") return { url: react, shortCircuit: true };
			if (s === "react/jsx-runtime") return { url: jsx, shortCircuit: true };
			if (s === "next/dynamic") {
				return {
					url: data("export default function dynamic(){return 'CameraPracticePanel';}"),
					shortCircuit: true,
				};
			}
			if (s.endsWith("/app-session-guard")) {
				return {
					url: data(
						"export const useAppAccount=()=>({id:'user-1',request:globalThis.__studyRequest});",
					),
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

const memStore = new Map();
if (mode === 'cursor-pending') {
	memStore.set(`signvoice.study.position.v1:user-1:${TOPIC_ID}`, JSON.stringify({accountId: 'user-1', page: 2,
		wordId: '000000000000000000000016', pageSize: 20, pending: true}));
	memStore.set(`signvoice.study.seen.v1:user-1:${TOPIC_ID}`, JSON.stringify(['000000000000000000000015']));
}
if (mode === "v105-saved" || mode === "v105-saved-later") {
	memStore.set(`signvoice.study.position.v1:user-1:${TOPIC_ID}`, JSON.stringify({
		accountId: "user-1", page: mode === "v105-saved" ? 2 : 9,
		wordId: mode === "v105-saved" ? "00000000000000000000000b" : "000000000000000000000015",
	}));
}
const fakeStorage = {
	getItem: (k) => memStore.get(k) ?? null,
	setItem: (k, v) => {
		memStore.set(k, String(v));
	},
	removeItem: (k) => {
		memStore.delete(k);
	},
};
globalThis.window = {
	localStorage: fakeStorage,
	sessionStorage: fakeStorage,
	addEventListener() {},
	removeEventListener() {},
	scrollTo() {},
	matchMedia: () => ({ matches: false }),
};

const { default: TopicStudy } = await import(target.href);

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
const mountProps =
	mode === "deeplink-page2" || mode === "deeplink-locked"
		? { id: TOPIC_ID, initialWordId: WORD_PAGE2, initialStep: "CAMERA" }
		: mode === "deeplink-unresolved"
			? { id: TOPIC_ID, initialWordId: WORD_MISSING, initialStep: "CAMERA" }
			: mode === "v105-page2" ? { id: TOPIC_ID, initialPage: 2 } : { id: TOPIC_ID };
function flush() {
	for (let i = 0; i < 30; i++) {
		dirty = false;
		tree = mount({ type: TopicStudy, props: mountProps });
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

flush();
await settle();

if (isCursorMode) {
	const positionKey = `signvoice.study.position.v1:user-1:${TOPIC_ID}`;
	if (mode === 'cursor-pending') {
		assert.equal(JSON.parse(memStore.get(positionKey)).wordId, '000000000000000000000016');
		assert.ok(text(tree).includes('Vị trí đã thay đổi trên thiết bị khác'));
		assert.equal(cursorWrites.length, 0, 'pending offline cursor must survive reload until an explicit choice');
		process.stdout.write(JSON.stringify({ok: true, mode})); process.exit(0);
	}
	assert.equal(JSON.parse(memStore.get(positionKey)).wordId, cursorRemote.entryId);
	assert.deepEqual(requestedTopicPages, [1, 2]);
	assert.equal(cursorWrites.length, 0, 'restoring the server position must not write');
	assert.equal(memStore.get(`signvoice.study.seen.v1:user-1:${TOPIC_ID}`), undefined, 'restore must not mark preceding lessons seen');
	const next = nodes(tree).find(n => n.type === 'button' && text(n).includes('Bài tiếp theo'));
	assert.ok(next && !next.props.disabled, 'restored word must remain usable');
	if (mode === 'cursor-conflict') cursorRemote = {...cursorRemote, entryId: '000000000000000000000017', ordinal: 23, version: 2};
	await next.props.onClick(); flush(); await settle();
	await new Promise(resolve => setTimeout(resolve, 650)); flush(); await settle();
	assert.equal(cursorWrites.length, 1);
	assert.equal(JSON.parse(memStore.get(positionKey)).wordId, '000000000000000000000016');
	function assertVisibleCursorStatus(expectedText) {
		const sections = nodes(tree).filter(n => n.type === 'section' && n.props?.['aria-label'] === 'Vị trí học');
		assert.equal(sections.length, 1, 'must keep a single visible studyPosition section');
		assert.equal(sections[0].props['data-empty'], undefined, 'non-empty save feedback must not be marked empty');
		const statusNodes = nodes(sections[0]).filter(n => n.type === 'p' && n.props?.role === 'status');
		assert.equal(statusNodes.length, 1, 'must keep a single role=status live region inside studyPosition');
		assert.ok(!String(statusNodes[0].props?.className ?? '').includes('sr-only'), 'save feedback must stay visible, not sr-only');
		assert.ok(text(statusNodes[0]).includes(expectedText), `expected visible status "${expectedText}", got "${text(statusNodes[0])}"`);
	}
	if (mode === 'cursor-conflict') {
		assertVisibleCursorStatus('Vị trí đã thay đổi trên thiết bị khác');
		assert.ok(nodes(tree).some(n => n.type === 'button' && text(n) === 'Tiếp tục từ đây'));
		const useSaved = nodes(tree).find(n => n.type === 'button' && text(n) === 'Dùng vị trí đã lưu');
		useSaved.props.onClick(); flush(); await settle();
		assert.equal(JSON.parse(memStore.get(positionKey)).wordId, cursorRemote.entryId);
		assert.equal(cursorWrites.length, 1, 'adopting remote cursor must not overwrite it');
		assertVisibleCursorStatus('Đã dùng vị trí đã lưu');
	} else if (mode === 'cursor-offline') {
		assertVisibleCursorStatus('vị trí đang chờ đồng bộ');
	} else assertVisibleCursorStatus('Đã lưu vị trí');
	process.stdout.write(JSON.stringify({ok: true, mode})); process.exit(0);
}

if (mode.startsWith("v105-")) {
	const expectedWord = mode === "v105-saved-later" ? "000000000000000000000015" : "00000000000000000000000b";
	const saved = JSON.parse(memStore.get(`signvoice.study.position.v1:user-1:${TOPIC_ID}`));
	assert.equal(saved.wordId, expectedWord, "migration must persist the original word, never the first word of the obsolete page");
	assert.equal(saved.page, mode === "v105-saved-later" ? 2 : 1);
	assert.ok(nodes(tree).some((n) => n.type === "h1" && text(n).includes(mode === "v105-saved-later" ? "Bài 21" : "Bài 11")));
	process.stdout.write(JSON.stringify({ ok: true, saved, pages: requestedTopicPages }));
	process.exit(0);
}

if (mode === "deeplink-page2") {
	assert.deepEqual(requestedTopicPages, [1, 2], "must fetch the server-resolved target page once");
	assert.ok(
		nodes(tree).some((n) => n.props?.["data-testid"] === "study-camera-step"),
		"page 2 deeplink must open study-camera-step",
	);
	const camPanel = nodes(tree).find((n) => n.type === "CameraPracticePanel");
	assert.ok(camPanel, "CameraPracticePanel must render for page 2 target word");
	assert.equal(camPanel.props.entryId, WORD_PAGE2, "camera panel must target the requested page 2 word, never page 1");
	assert.equal(camPanel.props.wordLabel, "Từ cần luyện trang 2");
	assert.ok(
		nodes(tree).some((n) => n.type === "h1" && text(n).includes("Bài 12")),
		"page 2 target must preserve page 2 ordinal offset",
	);
	process.stdout.write(JSON.stringify({ ok: true, entryId: camPanel.props.entryId, pages: requestedTopicPages }));
	process.exit(0);
}

if (mode === "deeplink-unresolved" || mode === "deeplink-locked") {
	assert.deepEqual(requestedTopicPages, [1]);
	assert.ok(
		!nodes(tree).some((n) => n.type === "CameraPracticePanel"),
		"unresolved/locked deeplink must NEVER open another word's camera step",
	);
	assert.ok(
		!nodes(tree).some((n) => n.props?.["data-testid"] === "study-camera-step"),
		"unresolved/locked deeplink must not enter study-camera-step",
	);
	const alert = nodes(tree).find((n) => n.props?.["data-testid"] === "study-deeplink-unresolved");
	assert.ok(alert, "unresolved/locked deeplink must display a clear message");
	assert.equal(alert.props.role, "alert");
	const lessonBtn = nodes(tree).find(
		(n) => n.type === "button" && typeof n.props?.className === "string" && n.props.className.includes("study-lesson") && !n.props.disabled,
	);
	assert.ok(lessonBtn, "learner must stay on the lesson list and be able to pick an unlocked lesson");
	lessonBtn.props.onClick();
	flush();
	await settle();
	assert.ok(
		nodes(tree).some((n) => n.props?.["data-testid"] === "study-watch-step"),
		"selecting a lesson manually from the list opens its watch step",
	);
	assert.ok(
		!nodes(tree).some((n) => n.type === "CameraPracticePanel"),
		"manual selection after unresolved deeplink must not hijack into camera step",
	);
	process.stdout.write(JSON.stringify({ ok: true, mode, pages: requestedTopicPages }));
	process.exit(0);
}

// Step 1 (WATCH): shows video+meaning, primary CTA is "Thực hành camera", NO CameraPracticePanel on same screen
const listToggle = nodes(tree).find((n) => n.props?.["data-testid"] === "study-list-toggle");
assert.ok(listToggle, "lesson list must open from the header");
assert.equal(listToggle.props["aria-expanded"], false);
listToggle.props.onClick();
flush();
assert.equal(nodes(tree).find((n) => n.props?.["data-testid"] === "study-list-toggle").props["aria-expanded"], true);
const lessonDialog = nodes(tree).find((n) => n.type === "dialog");
assert.ok(lessonDialog, "mobile list uses a native modal for focus containment and Escape");
lessonDialog.props.onClose();
flush();
assert.equal(nodes(tree).find((n) => n.props?.["data-testid"] === "study-list-toggle").props["aria-expanded"], false);
assert.ok(
	nodes(tree).some((n) => n.props?.["data-testid"] === "study-watch-step"),
	"initial step must be study-watch-step",
);
assert.ok(
	!nodes(tree).some((n) => n.type === "CameraPracticePanel"),
	"camera panel must NOT appear on Step 1 watch screen",
);
const initialPhaseBadge = nodes(tree).find(
	(n) => n.props?.["data-testid"] === "study-phase-badge",
);
assert.ok(initialPhaseBadge, "missing phase badge on Step 1");
assert.match(text(initialPhaseBadge), /Bước 1\/2/);
assert.doesNotMatch(text(initialPhaseBadge), /Đã đạt camera/);
const sidebarWord2 = nodes(tree).find(
	(n) => n.type === "button" && text(n).includes("Tạm biệt"),
);
assert.ok(sidebarWord2?.props?.disabled, "word 2 must stay locked matching server unlocked=false");
const sidebarPractice = nodes(tree).find(
	(n) =>
		n.type === "button" &&
		typeof n.props?.className === "string" &&
		n.props.className.includes("study-practice-link"),
);
assert.ok(sidebarPractice?.props?.disabled, "practice must stay disabled until camera passes");
const goCamBtn = nodes(tree).find(
	(n) => n.props?.["data-testid"] === "study-next-lesson-btn",
);
assert.ok(goCamBtn, "missing primary CTA on Step 1");
assert.match(text(goCamBtn), /Thực hành camera/);

// Click "Thực hành camera" -> switches to Step 2 (CAMERA), replacing video+meaning view
goCamBtn.props.onClick();
flush();
await settle();

assert.ok(
	nodes(tree).some((n) => n.props?.["data-testid"] === "study-camera-step"),
	"clicking CTA must open study-camera-step",
);
assert.ok(
	!nodes(tree).some((n) => n.props?.["data-testid"] === "study-watch-step"),
	"video+meaning step must be replaced by camera step",
);
const camPanel = nodes(tree).find((n) => n.type === "CameraPracticePanel");
assert.ok(camPanel, "CameraPracticePanel must render inside Step 2");

// While not yet passed >= 50%, next lesson button is disabled
const blockedNextBtn = nodes(tree).find(
	(n) => n.props?.["data-testid"] === "study-next-lesson-btn",
);
assert.ok(blockedNextBtn?.props?.disabled, "next button must stay disabled until >= 50% pass");

// Back to video returns cleanly to Step 1
const backBtn = nodes(tree).find(
	(n) => n.props?.["data-testid"] === "study-back-to-video-btn",
);
assert.ok(backBtn, "Step 2 must have back-to-video button");
backBtn.props.onClick();
flush();
await settle();
assert.ok(
	nodes(tree).some((n) => n.props?.["data-testid"] === "study-watch-step"),
	"back button must return to watch step",
);

// Re-enter camera step and simulate server-confirmed pass >= 50%
nodes(tree)
	.find((n) => n.props?.["data-testid"] === "study-next-lesson-btn")
	.props.onClick();
flush();
await settle();

word1Passed = true;
nodes(tree)
	.find((n) => n.type === "CameraPracticePanel")
	.props.onAttemptConfirmed(WORD_1, {
		passed: true,
		bypass: false,
		bestScore: 0.72,
		unlocked: true,
	});
flush();
await settle();

const unlockedNextBtn = nodes(tree).find(
	(n) => n.props?.["data-testid"] === "study-next-lesson-btn",
);
assert.ok(unlockedNextBtn && !unlockedNextBtn.props.disabled, "next button must unlock after >= 50% pass");
assert.match(text(unlockedNextBtn), /Bài tiếp theo/);
const passedPhaseBadge = nodes(tree).find(
	(n) => n.props?.["data-testid"] === "study-phase-badge",
);
assert.match(text(passedPhaseBadge), /Đã đạt camera/);
const unlockedWord2 = nodes(tree).find(
	(n) => n.type === "button" && text(n).includes("Tạm biệt"),
);
assert.equal(unlockedWord2?.props?.disabled, false, "word 2 must unlock after word 1 passes camera");

// Advance to Word 2 (cameraExempt: true, no template) -> skips camera step with calm note
unlockedNextBtn.props.onClick();
flush();
await settle();

assert.ok(
	nodes(tree).some((n) => n.props?.["data-testid"] === "study-watch-step"),
	"word 2 starts on watch step",
);
assert.ok(
	nodes(tree).some((n) => n.props?.["data-testid"] === "camera-skip-note"),
	"exempt/no-template word shows one calm skip note",
);
assert.doesNotMatch(
	text(nodes(tree).find((n) => n.props?.["data-testid"] === "study-next-lesson-btn")),
	/Thực hành camera/,
	"exempt word does not route to camera step",
);
assert.equal(postedAttempts.length, 0);

process.stdout.write(JSON.stringify({ ok: true }));
