import assert from "node:assert/strict";
import { i18nResolve } from "./i18n-stubs.mjs";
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
	useId() {
		return hooks.useRef("fixture-id").current;
	},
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
	"export const {useState,useRef,useCallback,useMemo,useEffect,useId}=globalThis.__practiceViewHooks;",
);
const jsx = data(
	"export const Fragment='fragment';export const jsx=(type,props,key)=>({type,props,key});export const jsxs=jsx;",
);
const target = new URL(
	"../../app/(app)/app/tu-dien/chu-de/[id]/cau/sentence-unit-screen.tsx",
	import.meta.url,
);
await loadBindings();
const code = transformSync(
	`${readFileSync(target, "utf8")}\nexport { SentenceUnitScreen };`,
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
		if (
			decodeURIComponent(c.parentURL ?? "").toLowerCase() ===
			decodeURIComponent(target.href).toLowerCase()
		) {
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
		return decodeURIComponent(url).toLowerCase() ===
			decodeURIComponent(target.href).toLowerCase()
			? { format: "module", source: code, shortCircuit: true }
			: next(url, c);
	},
});

const { SentenceUnitScreen } = await import(target.href);
const listeners = new Map();
globalThis.window = {
	addEventListener(k, fn) {
		listeners.set(k, fn);
	},
	removeEventListener(k) {
		listeners.delete(k);
	},
	requestAnimationFrame(fn) {
		fn();
	},
};
let starts = 0,
	answers = 0;
const releases = [];
const startedUnits = [];
let modalOpen = false;
globalThis.document = {
	querySelector() {
		return modalOpen ? {} : null;
	},
};
const mode = process.argv[2];
const topicId = "1123456789abcdef01234567";
const oid = (n) => n.toString(16).padStart(24, "0");
const opts = [1, 2, 3, 4].map((n) => ({
	id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
	text: `Meaning ${n}`,
}));
const base = {
	topicId,
	type: "SENTENCE",
	contentVersion: 1,
	locked: false,
	lockReason: null,
	unlock: { required: 5, remembered: 5, threshold: 4 },
	availableExerciseTypes: ["WATCH_AND_PICK_MEANING"],
	progress: null,
	videoUrl: `/sign-media/${"a".repeat(64)}.mp4`,
};
const units = [1, 2].map((n) => ({
	...base,
	topicId: mode === "review-context" && n === 2 ? oid(22) : topicId,
	id: oid(n),
	order: n,
	title: `Sentence ${n}`,
}));
globalThis.__request = async (url, decode, options) => {
	let value;
	if (url.includes("/review-due"))
		value = { units, summary: { due: 2 }, limit: 30 };
	else if (url.endsWith("/sentences"))
		value = {
			units,
			summary: { total: 2, unlocked: 2, seen: 0, meaningCorrect: 0 },
		};
	else if (url.endsWith("/exercises")) {
		starts++;
		startedUnits.push(url.split('/').at(-2));
		if (mode === "review") assert.equal(options.body.mode, "REVIEW");
		value = {
			exerciseId: oid(100 + starts),
			unitId: url.split("/").at(-2),
			contentVersion: mode === 'notebook-race' ? 2 : 1,
			type: "WATCH_AND_PICK_MEANING",
			videoUrl: base.videoUrl,
			options: opts,
			expiresAt: "2030-01-01T00:00:00Z",
		};
		if (mode.endsWith("start")) await new Promise((r) => releases.push(r));
	} else if (url.endsWith("/answer")) {
		answers++;
		value = {
			correct: true,
			firstTry: true,
			replayed: false,
			meaningVi: "Fixture meaning",
			gloss: "Fixture gloss",
			explanation: null,
			progress: {
				seen: true,
				meaningCorrect: true,
				orderCorrect: false,
				attempts: 1,
				firstTryCorrect: 1,
				nextReviewAt: null,
			},
		};
		await new Promise((r) => releases.push(r));
	} else if (mode === "review-context" && url.includes("/learning/topics/")) {
		const id = url.split("/topics/")[1].split("?")[0];
		value = { topic: { _id: id, name: id === topicId ? "Topic A" : "Topic B" },
			items: [], enrolled: true, summary: { total: 0, learning: 0, remembered: 0, review: 0 } };
	} else throw new Error("optional topic context fixture unavailable");
	return decode(value);
};
const props = mode.startsWith("review") ? { reviewOnly: true } : { topicId };
if (mode.startsWith('notebook')) {
 props.initialUnitId = mode === 'notebook-removed' ? oid(3) : oid(2);
 props.initialContentVersion = mode === 'notebook-stale' ? 99 : 1;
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
function flush() {
	for (let i = 0; i < 30; i++) {
		dirty = false;
		tree = mount({ type: SentenceUnitScreen, props });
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

const byId = (id) => nodes(tree).find((n) => n.props?.["data-testid"] === id);
flush();
await settle();

if (mode.startsWith('notebook')) {
 if (mode === 'notebook-exact') {
  assert.deepEqual(startedUnits, [oid(2)], 'opens selected unit instead of first unit');
  assert.ok(byId('sentence-watch-question'));
 } else {
  assert.equal(starts, mode === 'notebook-race' ? 1 : 0);
  assert.equal(byId('sentence-watch-question'), undefined);
  assert.ok(JSON.stringify(tree).includes('Không còn khả dụng'));
 }
 process.exit(0);
} else if (mode.startsWith("review")) {
	assert.equal(starts, 1);
	byId("sentence-option-0").props.onClick();
	flush();
	byId("sentence-submit-btn").props.onClick();
	await settle();
	releases.shift()();
	await settle();
	assert.ok(byId("sentence-feedback"));
	assert.equal(byId("sentence-retry-new-btn").props.disabled, true);
	assert.equal(starts, 1);
	byId("sentence-next-unit-btn").props.onClick();
	await settle();
	assert.equal(starts, 2);
	if (mode === "review-context") {
		const back = nodes(tree).find(n => n.type === "AppLink");
		assert.equal(back.props.href, `/app/tu-dien/chu-de/${oid(22)}`);
		assert.ok(JSON.stringify(back).includes("Topic B"));
		assert.ok(!JSON.stringify(back).includes("Topic A"));
	}
	process.exit(0);
}
if (mode === "keyboard") {
	const question = () => byId("sentence-watch-question");

	const target = (extra = {}) => ({
		tagName: "DIV",
		closest(selector) {
			return selector.includes("sentence-watch-question") ? question() : null;
		},
		...extra,
	});
	function key(key, extra = {}) {
		let prevented = false;
		listeners.get("keydown")?.({
			key,
			target: target(),
			preventDefault() {
				prevented = true;
			},
			...extra,
		});
		flush();
		return prevented;
	}
	for (const extra of [
		{ target: target({ isContentEditable: true }) },
		{
			target: target({
				closest(selector) {
					return selector.includes("dialog") ? {} : question();
				},
			}),
		},
		{ defaultPrevented: true },
		{ shiftKey: true },
		{ ctrlKey: true },
		{ altKey: true },
		{ metaKey: true },
		{ target: target({ tagName: "AUDIO" }) },
		{
			target: target({
				closest() {
					return null;
				},
			}),
		},
	]) {
		assert.equal(key("1", extra), false);
		assert.equal(byId("sentence-option-0").props["aria-pressed"], false);
	}
	modalOpen = true;
	assert.equal(key("1"), false);
	modalOpen = false;
	assert.equal(key("1"), true);
	assert.equal(byId("sentence-option-0").props["aria-pressed"], true);
	modalOpen = true;
	assert.equal(key("Enter"), false);
	assert.equal(answers, 0);
	modalOpen = false;
	assert.equal(key("Enter"), true);
	await settle();
	assert.equal(answers, 1);
} else {
	const submit = mode.endsWith("submit");
	if (submit) {
		byId("sentence-option-0").props.onClick();
		flush();
		byId("sentence-submit-btn").props.onClick();
		flush();
		await settle();
	}
	byId(
		mode.startsWith("same") ? "sentence-unit-row-1" : "sentence-unit-row-2",
	).props.onClick();
	flush();
	await settle();
	if (!submit) {
		assert.equal(starts, 2, "switching while starting creates a new request");
		releases.shift()();
		await settle();
		assert.equal(
			byId("sentence-watch-question"),
			undefined,
			"old finally must not clear new request busy state",
		);
		releases.shift()();
		await settle();
	} else {
		assert.ok(
			byId("sentence-watch-question"),
			"new exercise loads while old answer is pending",
		);
		byId("sentence-option-0").props.onClick();
		flush();
		assert.equal(
			byId("sentence-submit-btn").props.disabled,
			false,
			"new answer can be submitted",
		);
		byId("sentence-submit-btn").props.onClick();
		flush();
		await settle();
		assert.equal(answers, 2, "old controller must not block new submit");
		releases.shift()();
		await settle();
		assert.equal(
			byId("sentence-submit-btn").props.disabled,
			true,
			"old finally must not clear new submission busy state",
		);
		releases.shift()();
		await settle();
		assert.ok(byId("sentence-feedback"), "new answer completes");
	}
}
console.log(JSON.stringify({ mode, starts, answers }));
