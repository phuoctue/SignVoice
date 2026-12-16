import { i18nResolve } from "./i18n-stubs.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { loadBindings, transformSync } from "next/dist/build/swc/index.js";

// Production ReviewQuizPage TSX; only React scheduling and leaf UI/router surfaces are stubbed.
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
		if (!c.cells[i] || changed(c.cells[i].deps, deps)) c.cells[i] = { fn, deps };
		return c.cells[i].fn;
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
globalThis.__reviewQuizHooks = hooks;

const QUIZ_ID = "2123456789abcdef01234567";
const COLLECTION_ID = "c123456789abcdef01234567";
const TOPIC_A = "a123456789abcdef01234567";
const TOPIC_B = "b123456789abcdef01234567";
const ENTRY_A = "000000000000000000000001";
const ENTRY_B = "000000000000000000000002";
const SHA = "a".repeat(64);

const request = async (_url, decode) =>
	decode({
		_id: QUIZ_ID,
		collectionId: COLLECTION_ID,
		collectionName: "Bộ ôn giao tiếp",
		status: "COMPLETED",
		kind: "VIDEO_RECALL",
		answers: ["xin chào", "cảm ơn"],
		questions: [
			{
				entryId: ENTRY_A,
				topicId: TOPIC_A,
				prompt: "Ký hiệu này có nghĩa là gì?",
				videoUrl: `/sign-media/${SHA}.mp4`,
				imageUrls: [],
				hint: null,
				response: null,
			},
			{
				entryId: ENTRY_B,
				topicId: TOPIC_B,
				prompt: "Ký hiệu này có nghĩa là gì?",
				videoUrl: `/sign-media/${SHA}.mp4`,
				imageUrls: [],
				hint: null,
				response: null,
			},
		],
		result: {
			source: "video-recall",
			score: 5,
			total: 2,
			feedback: "",
			items: [
				{
					entryId: ENTRY_A,
					topicId: TOPIC_A,
					word: "Xin chào",
					selectedAnswer: "Xin chào",
					correctAnswer: "Xin chào",
					definition: "",
					usageExample: "",
					score: 10,
					feedback: "",
					stage: "REVIEW",
					applied: false,
					cameraRequired: true,
				},
				{
					entryId: ENTRY_B,
					word: "Cảm ơn",
					selectedAnswer: "Cảm ơn",
					correctAnswer: "Cảm ơn",
					definition: "",
					usageExample: "",
					score: 10,
					feedback: "",
					stage: "REVIEW",
					applied: false,
					cameraRequired: true,
				},
			],
		},
		libraryChanged: false,
		grading: false,
		createdAt: "2026-12-01T00:00:00.000Z",
	});
globalThis.__reviewQuizRequest = request;

const data = (s) => `data:text/javascript,${encodeURIComponent(s)}`;
const react = data(
	"export const {useState,useRef,useCallback,useEffect}=globalThis.__reviewQuizHooks;",
);
const jsx = data(
	"export const Fragment='fragment';export const jsx=(type,props,key)=>({type,props,key});export const jsxs=jsx;",
);
const target = new URL(
	"../../app/(app)/app/tu-dien/on-tap/review-quiz.tsx",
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

const reviewCopyUrl = new URL("../../lib/i18n/learning-review.ts", import.meta.url).href;
// The probe renders Vietnamese copy; the real client hook needs a next-intl provider.
const reviewClientStub = `import {viCopy} from ${JSON.stringify(reviewCopyUrl)};export const useReviewCopy=()=>viCopy;export const viTag=(c)=>c;export const strongTag=(c)=>c;`;

const stubs = {
	"dictionary-meaning": "VslDisclaimer",
	"lucide-react":
		"ArrowLeft ArrowRight BookOpen Camera Check CheckCircle2 Eye HelpCircle History Keyboard Layers Lightbulb ListChecks Play RotateCcw ShieldAlert ShieldCheck",
	"app-link": "AppLink",
	"app-shell": "AppHeaderContent",
	"sign-video": "SignVideo",
	button: "Button",
	"learn-controls": "LearningError LearningPager LearningRefresh",
	"camera-recall-card": "CameraRecallCard",
	"sentence-camera-stage": "SentenceCameraStage",
};

registerHooks({
	resolve(s, c, next) {
		const intl = i18nResolve(s);
		if (intl) return intl;
		if (c.parentURL === target.href) {
			if (s.endsWith("/learning-review-client"))
				return {
					url: data(reviewClientStub),
					shortCircuit: true,
				};
			if (s === "react") return { url: react, shortCircuit: true };
			if (s === "react/jsx-runtime") return { url: jsx, shortCircuit: true };
			if (s === "next/navigation" || s.endsWith("/i18n/app-navigation")) {
				return {
					url: data(
						`export const useParams=()=>({id:${JSON.stringify(QUIZ_ID)}});export const useRouter=()=>({push(){},replace(){}});export const useSearchParams=()=>new URLSearchParams();`,
					),
					shortCircuit: true,
				};
			}
			if (s.endsWith("/app-session-guard")) {
				return {
					url: data(
						"export const useAppAccount=()=>({id:'user-1',request:globalThis.__reviewQuizRequest});",
					),
					shortCircuit: true,
				};
			}
			for (const [name, fields] of Object.entries(stubs)) {
				if (s === name || s.endsWith(`/${name}`)) {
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
			}
		}
		if (s.endsWith(".css")) return { url: data("export {};"), shortCircuit: true };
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

const { ReviewQuizPage } = await import(target.href);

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
		tree = mount({ type: ReviewQuizPage, props: {} });
		const pending = effects;
		effects = [];
		for (const effect of pending) effect();
		if (!dirty) return;
	}
	throw Error("render did not settle");
}
async function settle() {
	for (let i = 0; i < 10; i++) {
		await new Promise((r) => setImmediate(r));
		flush();
	}
}
function nodes(n) {
	if (n == null || typeof n !== "object") return [];
	if (Array.isArray(n)) return n.flatMap(nodes);
	return [n, ...nodes(n.props?.children)];
}

flush();
await settle();

const links = nodes(tree).filter(
	(n) => n.props?.["data-testid"] === "review-camera-required-link",
);
assert.equal(links.length, 2, "collection quiz without quiz.topicId must render per-item recovery links");
assert.deepEqual(
	links.map((n) => n.props.href),
	[
		`/app/tu-dien/dang-hoc?topic=${TOPIC_A}&word=${ENTRY_A}&step=camera`,
		`/app/tu-dien/dang-hoc?topic=${TOPIC_B}&word=${ENTRY_B}&step=camera`,
	],
);
process.stdout.write(JSON.stringify({ ok: true, hrefs: links.map((n) => n.props.href) }));
