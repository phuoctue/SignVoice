import { i18nResolve } from "./i18n-stubs.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { loadBindings, transformSync } from "next/dist/build/swc/index.js";

// Production TSX + video-playback helper; only React scheduling and leaf HTMLVideoElement are mocked.
let context;
let effects = [];
let dirty = false;
let tree;
const contexts = new Map();
const changed = (a, b) =>
	!a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));

const hooks = {
	useId() {
		return hooks.useRef("n5-fixture-id").current;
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

globalThis.__n5Hooks = hooks;
const data = (s) => `data:text/javascript,${encodeURIComponent(s)}`;
const react = data(
	"export const {useState,useRef,useCallback,useMemo,useEffect,useId}=globalThis.__n5Hooks;",
);
const jsx = data(
	"export const Fragment='fragment';export const jsx=(type,props,key)=>({type,props,key});export const jsxs=jsx;",
);

const sentenceTarget = new URL(
	"../../app/(app)/app/tu-dien/chu-de/[id]/cau/sentence-unit-screen.tsx",
	import.meta.url,
);
const signVideoTarget = new URL(
	"../../components/ui/sign-video.tsx",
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
	[
		decodeURIComponent(sentenceTarget.href).toLowerCase(),
		compile(sentenceTarget, "\nexport { SentenceUnitScreen };"),
	],
	[
		decodeURIComponent(signVideoTarget.href).toLowerCase(),
		compile(signVideoTarget),
	],
]);

const stubs = {
	"lucide-react":
		"AlertTriangle ArrowLeft ArrowRight BookOpen CheckCircle2 ChevronDown ChevronUp ListChecks LockKeyhole MessageSquareText Play Repeat RotateCcw ShieldAlert Sparkles Trophy X XCircle",
	"app-link": "AppLink",
	button: "Button",
	"learn-controls": "LearningError LearningRefresh",
	"next/navigation": "useParams",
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
						"export const useAppAccount=()=>({request:globalThis.__request});",
					),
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

const { SentenceUnitScreen } = await import(sentenceTarget.href);
const { SignVideo } = await import(signVideoTarget.href);

const focused = [];
globalThis.window = {
	addEventListener() {},
	removeEventListener() {},
	getComputedStyle: () => ({ objectFit: "contain" }),
	requestAnimationFrame(fn) {
		fn();
	},
};
globalThis.document = {
	querySelector() {
		return null;
	},
};

function createFakeVideo(initial = {}) {
	const video = {
		src: "",
		playbackRate: 1,
		loop: false,
		currentTime: 0,
		duration: 4,
		paused: true,
		readyState: 0,
		error: null,
		clientWidth: 320,
		clientHeight: 180,
		offsetLeft: 0,
		offsetTop: 0,
		videoWidth: 1280,
		videoHeight: 720,
		loadCalls: 0,
		playCalls: 0,
		focus() {
			focused.push("video");
		},
		load() {
			video.loadCalls++;
			if (video.onLoad) video.onLoad(video);
		},
		pause() {
			video.paused = true;
		},
		play() {
			video.playCalls++;
			if (video.nextPlay) return video.nextPlay(video);
			video.paused = false;
			return Promise.resolve();
		},
		...initial,
	};
	return video;
}

const activeVideo = createFakeVideo();

function attachRefs(node) {
	if (node == null || typeof node !== "object") return;
	if (Array.isArray(node)) {
		for (const item of node) attachRefs(item);
		return;
	}
	if (node.type === "video" && node.props?.ref) {
		node.props.ref.current = activeVideo;
	}
	if (
		node.type === "button" &&
		node.props?.ref &&
		node.props?.["data-testid"]
	) {
		const id = node.props["data-testid"];
		node.props.ref.current = {
			focus() {
				focused.push(id);
			},
		};
	}
	if (node.type === "h1" && node.props?.ref) {
		node.props.ref.current = {
			focus() {
				focused.push("unit-heading");
			},
		};
	}
	attachRefs(node.props?.children);
}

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

let rootRender = () => null;
function flush() {
	for (let i = 0; i < 30; i++) {
		dirty = false;
		tree = mount(rootRender());
		attachRefs(tree);
		const pending = effects;
		effects = [];
		for (const effect of pending) effect();
		if (!dirty) return;
	}
	throw new Error("render did not settle");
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
function textOf(n) {
	if (n == null) return "";
	if (typeof n === "string" || typeof n === "number") return String(n);
	if (Array.isArray(n)) return n.map(textOf).join("");
	if (typeof n === "object") return textOf(n.props?.children);
	return "";
}
const byId = (id) => nodes(tree).find((n) => n.props?.["data-testid"] === id);
const findVideo = () => nodes(tree).find((n) => n.type === "video");

const mode = process.argv[2];
const topicId = "1123456789abcdef01234567";
const oid = (n) => n.toString(16).padStart(24, "0");
const SECRET_MEANING = "SECRET_MEANING_DO_NOT_LEAK";
const SECRET_GLOSS = "SECRET_GLOSS_DO_NOT_LEAK";

globalThis.__request = async (url, decode) => {
	let value;
	if (url.endsWith("/sentences")) {
		value = {
			units: [
				{
					id: oid(1),
					topicId,
					order: 1,
					title: "Bài học câu 1",
					type: "SENTENCE",
					contentVersion: 1,
					locked: false,
					lockReason: null,
					unlock: { required: 5, remembered: 5, threshold: 4 },
					availableExerciseTypes: ["WATCH_AND_PICK_MEANING", "ARRANGE_SIGNS"],
					progress: null,
					videoUrl: `/sign-media/${"a".repeat(64)}.mp4`,
				},
			],
			summary: { total: 1, unlocked: 1, seen: 0, meaningCorrect: 0 },
		};
	} else if (url.endsWith("/exercises")) {
		const isArrange = url.includes("arrange");
		value = {
			exerciseId: oid(201),
			unitId: oid(1),
			contentVersion: 1,
			type: mode === "arrange-a11y" || isArrange ? "ARRANGE_SIGNS" : "WATCH_AND_PICK_MEANING",
			videoUrl: `/sign-media/${"a".repeat(64)}.mp4`,
			options:
				mode === "arrange-a11y"
					? [
							{ id: oid(301), text: "Xin chào" },
							{ id: oid(302), text: "Bạn khỏe không" },
						]
					: [1, 2, 3, 4].map((n) => ({
							id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
							text: `Lựa chọn ${n}`,
						})),
			expiresAt: "2030-01-01T00:00:00Z",
		};
	} else {
		throw new Error("optional topic context unavailable");
	}
	return decode(value);
};

if (mode === "sentence-network-retry") {
	rootRender = () => ({ type: SentenceUnitScreen, props: { topicId } });
	flush();
	await settle();

	const videoNode = findVideo();
	assert.ok(videoNode, "sentence video element rendered");
	assert.ok(!textOf(tree).includes(SECRET_MEANING));
	assert.ok(!textOf(tree).includes(SECRET_GLOSS));

	// Simulate MEDIA_ERR_NETWORK (code 2)
	activeVideo.error = { code: 2 };
	activeVideo.readyState = 0;
	videoNode.props.onError({ currentTarget: activeVideo });
	flush();

	const errBox = byId("sentence-video-error");
	assert.ok(errBox, "network error alert shown");
	assert.equal(errBox.props.role, "alert");
	assert.equal(errBox.props["data-error-kind"], "network");
	assert.ok(textOf(errBox).includes("kết nối mạng"));
	assert.ok(byId("sentence-video-retry-btn"), "retry button rendered");
	assert.equal(findVideo().props.controls, false, "native controls hidden during error state");
	assert.ok(byId("sentence-video-fallback"), "static error stage shown instead of dead spinner");

	// Retry while network is STILL down -> play rejects -> error MUST remain visible!
	activeVideo.nextPlay = () =>
		Promise.reject(Object.assign(new Error("Network offline"), { name: "NotSupportedError" }));
	byId("sentence-video-retry-btn").props.onClick();
	await settle();

	assert.equal(activeVideo.loadCalls, 1, "retry called video.load()");
	assert.ok(byId("sentence-video-error"), "error stays visible after rejected retry");
	assert.equal(byId("sentence-video-error").props["data-error-kind"], "network");

	// Clicking Xem lại while still failing also keeps error visible
	byId("sentence-video-replay-btn").props.onClick();
	await settle();
	assert.equal(activeVideo.loadCalls, 2, "Xem lại reloads failed video");
	assert.ok(byId("sentence-video-error"), "error stays visible when Xem lại fails");

	// Network recovers -> load clears video.error and play resolves
	activeVideo.onLoad = (v) => {
		v.error = null;
		v.readyState = 4;
	};
	activeVideo.nextPlay = () => Promise.resolve();
	byId("sentence-video-retry-btn").props.onClick();
	await settle();

	assert.equal(activeVideo.loadCalls, 3);
	assert.equal(byId("sentence-video-error"), undefined, "error cleared after recovery");
	assert.equal(findVideo().props.controls, true, "native controls restored after recovery");
	assert.equal(byId("sentence-video-fallback"), undefined, "error fallback removed after recovery");
	assert.ok(textOf(byId("sentence-video-status")).includes("Đã tải lại"));
	assert.equal(focused.at(-1), "video", "focus returned to video after recovery");
} else if (mode === "sentence-decode-and-play-reject") {
	rootRender = () => ({ type: SentenceUnitScreen, props: { topicId } });
	flush();
	await settle();

	// 1) Pure play() rejection without onError (the original E4 bug!)
	activeVideo.readyState = 4;
	activeVideo.error = null;
	activeVideo.nextPlay = () =>
		Promise.reject(Object.assign(new Error("Blocked"), { name: "NotAllowedError" }));
	byId("sentence-video-replay-btn").props.onClick();
	await settle();

	assert.ok(byId("sentence-video-error"), "play() rejection surfaces visible alert");
	assert.equal(byId("sentence-video-error").props["data-error-kind"], "play_rejected");
	assert.ok(textOf(byId("sentence-video-error")).includes("chặn phát video"));

	// 2) MEDIA_ERR_DECODE (code 3)
	activeVideo.error = { code: 3 };
	activeVideo.readyState = 0;
	findVideo().props.onError({ currentTarget: activeVideo });
	flush();
	assert.equal(byId("sentence-video-error").props["data-error-kind"], "decode");
	assert.ok(textOf(byId("sentence-video-error")).includes("giải mã"));

	// Retry still fails decode -> decode error preserved
	activeVideo.nextPlay = () => Promise.reject(new Error("decode failed"));
	byId("sentence-video-retry-btn").props.onClick();
	await settle();
	assert.equal(byId("sentence-video-error").props["data-error-kind"], "decode");
} else if (mode === "sign-video-masked-retry") {
	let currentSrc = `/sign-media/${"b".repeat(64)}.mp4`;
	rootRender = () => ({
		type: SignVideo,
		props: {
			src: currentSrc,
			label: "Video ký hiệu câu hỏi",
			maskAnswer: "VIESIGN_BOTTOM_RIGHT",
		},
	});
	flush();
	await settle();

	assert.ok(byId("sign-video-answer-mask"), "answer mask rendered");
	assert.equal(byId("sign-video-error"), undefined);

	// Network failure on SignVideo
	activeVideo.error = { code: 2 };
	activeVideo.readyState = 0;
	findVideo().props.onError({ currentTarget: activeVideo });
	flush();

	const err = byId("sign-video-error");
	assert.ok(err, "SignVideo shows alert on network error");
	assert.equal(err.props.role, "alert");
	assert.equal(err.props["data-error-kind"], "network");
	assert.ok(byId("sign-video-retry-btn"), "SignVideo renders retry button");
	assert.ok(byId("sign-video-answer-mask"), "answer mask stays intact during error");

	// Retry while still offline keeps error visible
	activeVideo.nextPlay = () => Promise.reject(new Error("offline"));
	byId("sign-video-retry-btn").props.onClick();
	await settle();
	assert.equal(activeVideo.loadCalls, 1);
	assert.ok(byId("sign-video-error"), "SignVideo keeps error after rejected retry");

	// Network recovers -> retry succeeds
	activeVideo.onLoad = (v) => {
		v.error = null;
		v.readyState = 4;
	};
	activeVideo.nextPlay = () => Promise.resolve();
	byId("sign-video-retry-btn").props.onClick();
	await settle();
	assert.equal(activeVideo.loadCalls, 2);
	assert.equal(byId("sign-video-error"), undefined, "SignVideo clears error on recovery");
	assert.ok(textOf(byId("sign-video-status")).includes("Đã tải lại"));

	// Error then src prop changes -> error resets cleanly
	activeVideo.error = { code: 3 };
	findVideo().props.onError({ currentTarget: activeVideo });
	flush();
	assert.ok(byId("sign-video-error"));
	currentSrc = `/sign-media/${"c".repeat(64)}.mp4`;
	flush();
	await settle();
	assert.equal(byId("sign-video-error"), undefined, "changing src resets prior error");
} else if (mode === "arrange-a11y") {
	rootRender = () => ({ type: SentenceUnitScreen, props: { topicId } });
	flush();
	await settle();

	byId("sentence-mode-ARRANGE_SIGNS").props.onClick();
	await settle();
	assert.ok(byId("sentence-arrange-question"));

	byId(`sentence-bank-${oid(301)}`).props.onClick();
	flush();
	assert.ok(
		textOf(byId("sentence-arrange-status")).includes("vị trí 1"),
		"adding card announces position",
	);
	byId(`sentence-bank-${oid(302)}`).props.onClick();
	flush();
	assert.ok(
		textOf(byId("sentence-arrange-status")).includes("vị trí 2"),
		"adding second card announces position",
	);
	const arranged1 = byId("sentence-arranged-1");
	const upBtn = nodes(arranged1).find(
		(n) =>
			n.type === "button" &&
			String(n.props?.["aria-label"] ?? "").includes("lên trước"),
	);
	upBtn.props.onClick();
	flush();
	assert.ok(
		textOf(byId("sentence-arrange-status")).includes("lên vị trí 1"),
		"moving card up announces new position",
	);
} else {
	throw new Error(`Unknown mode: ${mode}`);
}

console.log(JSON.stringify({ mode, ok: true }));
