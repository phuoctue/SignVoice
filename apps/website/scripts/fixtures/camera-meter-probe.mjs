import assert from "node:assert/strict";
import { i18nResolve } from "./i18n-stubs.mjs";
import { registerHooks } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadBindings, transformSync } from "next/dist/build/swc/index.js";
// Run the real meter renderer; device hooks are unused in this focused probe.
const data = (s) => `data:text/javascript,${encodeURIComponent(s)}`;
const react = data(
	"export const memo=(fn)=>fn; export const useEffect=()=>{}; export const useRef=()=>({current:null}); export const useState=(v)=>[typeof v==='function'?v():v,()=>{}];",
);
const jsx = data(
	"export const Fragment='fragment';export const jsx=(type,props,key)=>({type,props,key});export const jsxs=jsx;",
);
const target = new URL(
	"../../app/(app)/app/tu-dien/camera-practice/camera-practice-panel.tsx",
	import.meta.url,
);
await loadBindings();
const code = transformSync(
	`${readFileSync(target, "utf8")}\nexport { ScoreThresholdMeter };`,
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
	"learning-support": "AttemptAdvice",
	"scoring-report-button": "ScoringReportButton",
	"lucide-react":
		"AlertCircle Camera CameraOff CheckCircle2 ChevronDown Eye Gauge Info Loader2 Maximize RefreshCw ShieldCheck Sparkles Square TriangleAlert Video X",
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
			if (s.endsWith("/use-camera-practice"))
				return {
					url: data(
						"export const MAX_RECORDING_MS=4000; export const useCameraPractice=()=>globalThis.__mockPractice;",
					),
					shortCircuit: true,
				};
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

const { ScoreThresholdMeter, CameraPracticePanel } = await import(target.href);
function nodes(n) {
	if (!n || typeof n !== "object") return [];
	if (Array.isArray(n)) return n.flatMap(nodes);
	return [n, ...nodes(n.props?.children)];
}
function text(n) {
	if (n == null || typeof n === "boolean") return "";
	if (typeof n !== "object") return String(n);
	if (Array.isArray(n)) return n.map(text).join("");
	return text(n.props?.children);
}
for (const [threshold, score, gap] of [
	[0, 0, 0],
	[50, 47, 3],
	[100, 97, 3],
]) {
	const tree = ScoreThresholdMeter({
		thresholdPercent: threshold,
		scorePercent: score,
	});
	const all = nodes(tree),
		bar = all.find((n) => n.props?.role === "progressbar");
	assert.ok(bar.props["aria-valuetext"].endsWith(`${threshold}%`));
	assert.ok(text(tree).includes(`${threshold}%`));
	assert.equal(
		all.find((n) => n.props?.className === "cam-meter-pass-zone").props.style
			.left,
		`${threshold}%`,
	);
	assert.equal(
		all.find((n) => n.props?.["data-testid"] === "camera-threshold-marker")
			.props.style.left,
		`${threshold}%`,
	);
	if (gap) assert.ok(text(tree).includes(`${gap}%`));
}

// Verify CameraPracticePanel removes all alternative-lane UI and renders calm copy
const FORBIDDEN_ALT_PATTERNS = [
	/lối học trợ năng/i,
	/lối thay thế/i,
	/lối học thay thế/i,
	/tùy chọn/i,
	/bắt buộc để qua bài/i,
];
const FORBIDDEN_TESTIDS = new Set([
	"camera-bypass-trigger",
	"camera-bypass-list",
	"camera-policy-badge",
	"camera-bypassed-badge",
]);

function basePractice(overrides = {}) {
	return {
		phase: "idle",
		videoRef: { current: null },
		privacyNotice: null,
		cpuFallbackNotice: false,
		showSampleSideBySide: false,
		countdownValue: null,
		recordingMs: 0,
		liveHud: null,
		completed: null,
		error: null,
		pendingAttempt: null,
		statusAnnouncement: "",
		templateAvailable: true,
		cameraSupported: true,
		startCamera: () => {},
		stopCamera: () => {},
		beginCapture: () => {},
		stopCaptureEarly: () => {},
		retryCapture: () => {},
		retrySubmit: () => {},
		toggleSideBySide: () => {},
		...overrides,
	};
}

const policy = {
	enabled: true,
	thresholds: { score: 0.5, quality: 0.8 },
	scorerVersion: "landmark-dtw-v1",
	requiredForProgress: true,
	bypassReasons: ["NO_CAMERA", "PERMISSION_DENIED", "ACCESSIBILITY", "NO_TEMPLATE"],
	allowedTemplateStatuses: ["READY"],
};
const template = {
	status: "READY",
	url: `/sign-media/tpl/${"a".repeat(64)}.json`,
	version: "1",
};
const commonProps = {
	topicId: "0123456789abcdef01234569",
	entryId: "0123456789abcdef01234568",
	wordLabel: "Xin chào",
	wordStage: "LEARNING",
	cameraStatus: "NONE",
	policy,
	request: async () => undefined,
	onAttemptConfirmed: () => {},
	onReviewSample: () => {},
};

function expand(n) {
	if (!n || typeof n !== "object") return n;
	if (Array.isArray(n)) return n.map(expand);
	if (typeof n.type === "function") return expand(n.type(n.props ?? {}));
	return {
		...n,
		props: { ...n.props, children: expand(n.props?.children) },
	};
}
for (const [label, practiceOverrides, propOverrides] of [
	["idle-ready", {}, { signTemplate: template }],
	[
		"retry-failed",
		{
			phase: "result",
			completed: {
				payload: { score: 0.38, quality: 0.85, outcome: "RETRY", reasons: [] },
				verdict: { passed: false, bypass: false, bestScore: 0.38, unlocked: false },
				tips: ["Giữ tay rõ trong khung hình."],
			},
		},
		{ signTemplate: template },
	],
	["no-template", { templateAvailable: false }, { signTemplate: null }],
	["exempt", { templateAvailable: false }, { signTemplate: null, cameraExempt: true }],
]) {
	globalThis.__mockPractice = basePractice(practiceOverrides);
	const tree = expand(CameraPracticePanel({ ...commonProps, ...propOverrides }));
	const fullText = text(tree);
	const all = nodes(tree);
	for (const re of FORBIDDEN_ALT_PATTERNS) {
		assert.doesNotMatch(fullText, re, `${label}: must not render ${re}`);
	}
	for (const node of all) {
		const tid = node.props?.["data-testid"];
		assert.ok(!FORBIDDEN_TESTIDS.has(tid), `${label}: forbidden testid ${tid}`);
	}
	if (label === "idle-ready") {
		assert.match(fullText, /Video chỉ xử lý trên máy bạn/);
		assert.match(fullText, /Đạt từ 50%/);
	}
	if (label === "no-template") {
		assert.ok(
			all.some((n) => n.props?.["data-testid"] === "camera-skip-note"),
			`${label}: must show single calm skip line`,
		);
	}
	if (label === "exempt") {
		assert.ok(
			all.some((n) => n.props?.["data-testid"] === "camera-exempt-card"),
			`${label}: must show single calm exempt line`,
		);
	}
}

// CAMEASY-FIX1: scored low-FPS results retain the meter and independent device advice.
for (const passed of [true, false]) {
	globalThis.__mockPractice = basePractice({
		phase: "result",
		bestLocalScore: null,
		completed: {
			payload: {score: passed ? .94 : .4, quality: .85, reasons: []},
			verdict: {passed, bypass: false, bestScore: null, unlocked: passed},
			rawAttempt: {quality: {fps: 6.1}, reasons: [], components: {missingHand: passed ? undefined : "left"}},
			tips: ["Giữ tay rõ trong khung hình."],
			slowDeviceMessage: "Máy xử lý ~6.1 khung/giây · chế độ CPU",
			unscorable: false,
		},
	});
	const tree = expand(CameraPracticePanel({...commonProps, signTemplate: template}));
	const card = nodes(tree).find(n => n.props?.["data-testid"] === "camera-result-card");
	assert.ok(card, "scored result card is visible");
	assert.equal(card.props["data-verdict"], passed ? "passed" : "failed");
	const score = nodes(card).find(n => n.props?.["data-testid"] === "camera-score-value");
	assert.ok(score, "low FPS must not hide the score");
	assert.match(text(score), passed ? /94/ : /40/);
	const fpsLines = nodes(card).filter(n => n.props?.["data-testid"] === "camera-result-fps");
	assert.equal(fpsLines.length, 1, "exactly one FPS line on the result card");
	assert.match(text(fpsLines[0]), /6\.1 khung\/giây.*CPU/);
	assert.equal(fpsLines[0].props.role, "status");
	const tips = nodes(card).filter(n => n.props?.className === "cam-result-tip");
	assert.equal(tips.length, passed ? 1 : 2, "only the hand tip and FPS line may appear");
	if (!passed) assert.match(text(card), /Tay trái chưa vào đủ khung camera/);
	assert.doesNotMatch(text(tree), /Giữ tay rõ trong khung hình|đóng bớt|tăng tốc đồ họa/i);
}

// U1: pre-click denied permission shows calm neutral guide; prompt shows nothing extra; busy/no_camera/denied use neutral info panel; real error uses alert box.
globalThis.__mockPractice = basePractice({ phase: "idle", permissionState: "denied" });
const deniedPreTree = expand(CameraPracticePanel({ ...commonProps, signTemplate: template }));
assert.ok(
	nodes(deniedPreTree).some(
		(n) => n.props?.["data-testid"] === "camera-permission-guide" && n.props?.className === "cam-info-panel",
	),
	"pre-click denied must render calm neutral info panel",
);
assert.match(text(deniedPreTree), /Settings > Privacy > Camera/);
assert.match(text(deniedPreTree), /Xem lại video mẫu/);

globalThis.__mockPractice = basePractice({ phase: "idle", permissionState: "prompt" });
const promptTree = expand(CameraPracticePanel({ ...commonProps, signTemplate: template }));
assert.ok(
	!nodes(promptTree).some((n) => n.props?.["data-testid"] === "camera-permission-guide"),
	"prompt state must show nothing extra",
);

for (const calmPhase of ["denied", "no_camera", "camera_busy", "unsupported"]) {
	globalThis.__mockPractice = basePractice({ phase: calmPhase, captureError: "Hint" });
	const tree = expand(CameraPracticePanel({ ...commonProps, signTemplate: template }));
	assert.ok(
		nodes(tree).some(
			(n) => n.props?.["data-testid"] === "camera-capture-error" && n.props?.className === "cam-info-panel",
		),
		`${calmPhase} must use calm neutral cam-info-panel`,
	);
	assert.match(text(tree), /Xem lại video mẫu/);
}

globalThis.__mockPractice = basePractice({ phase: "error", captureError: "Real failure" });
const errTree = expand(CameraPracticePanel({ ...commonProps, signTemplate: template }));
assert.ok(
	nodes(errTree).some(
		(n) => n.props?.["data-testid"] === "camera-capture-error" && n.props?.className === "cam-alert-box",
	),
	"real capture error must keep cam-alert-box",
);

let customMs;
globalThis.__mockPractice = basePractice({
	phase: "preview", durationPreference: "custom", recordingCapMs: 4500, customDurationMs: 4500,
	changeCustomDuration: value => { customMs = value; },
});
const durationTree = expand(CameraPracticePanel({ ...commonProps, signTemplate: template }));
const durationRadios = nodes(durationTree).filter(n => n.type === "input" && n.props.type === "radio");
assert.equal(durationRadios.length, 0, "W1 retains only custom duration input");
const customInput = nodes(durationTree).find(n => n.props?.["data-testid"] === "camera-custom-duration");
assert.equal(customInput.props.value, 4.5);
customInput.props.onChange({ target: { valueAsNumber: 5.5 } });
assert.equal(customMs, 5500, "inline seconds convert to the existing millisecond handler");
customInput.props.onChange({ target: { valueAsNumber: NaN } });
assert.equal(customMs, 5500, "empty input must not overwrite the saved duration");
const stepButtons = nodes(durationTree).filter(n => n.type === "button" && n.props?.className === "cam-duration-step");
assert.equal(stepButtons.length, 2, "compact duration stepper exposes decrease and increase buttons");
assert.equal(stepButtons[0].props.disabled, false);
assert.equal(stepButtons[1].props.disabled, false);
stepButtons[0].props.onClick();
assert.equal(customMs, 4000, "decrease button steps duration down by 0.5s");
stepButtons[1].props.onClick();
assert.equal(customMs, 5000, "increase button steps duration up by 0.5s");
customInput.props.onChange({ target: { valueAsNumber: 1.5 } });
assert.equal(customMs, 5000, "below-min input must not overwrite saved duration");
customInput.props.onChange({ target: { valueAsNumber: 8.5 } });
assert.equal(customMs, 5000, "above-max input must not overwrite saved duration");

for (const [edgeMs, decDisabled, incDisabled] of [
	[2000, true, false],
	[8000, false, true],
]) {
	globalThis.__mockPractice = basePractice({
		phase: "preview", durationPreference: "custom", recordingCapMs: edgeMs, customDurationMs: edgeMs,
		changeCustomDuration: value => { customMs = value; },
	});
	const edgeTree = expand(CameraPracticePanel({ ...commonProps, signTemplate: template }));
	const edgeBtns = nodes(edgeTree).filter(n => n.type === "button" && n.props?.className === "cam-duration-step");
	assert.equal(edgeBtns[0].props.disabled, decDisabled, `decrease disabled at ${edgeMs}ms`);
	assert.equal(edgeBtns[1].props.disabled, incDisabled, `increase disabled at ${edgeMs}ms`);
}

assert.equal(
	nodes(durationTree).some(n => n.props?.className === "cam-guide-label"),
	false,
	"camera frame omits framing instruction hint",
);

const previewVideo = nodes(durationTree).find(n => n.props?.className === "cam-video-mirrored");
let aspect;
previewVideo.props.onLoadedMetadata({ currentTarget: {
	videoWidth: 1280, videoHeight: 720,
	parentElement: { style: { setProperty: (key, value) => { aspect = [key, value]; } } },
} });
assert.deepEqual(aspect, ["--cam-aspect", "1280 / 720"]);
const fullscreen = nodes(durationTree).find(n => n.props?.className === "cam-fullscreen");
assert.equal(fullscreen.props["aria-label"], "Phóng to camera toàn màn hình");
let fullscreenRequested = false;
globalThis.document = { fullscreenElement: null };
fullscreen.props.onClick({ currentTarget: { closest: () => ({ requestFullscreen: async () => { fullscreenRequested = true; } }) } });
assert.equal(fullscreenRequested, true);
