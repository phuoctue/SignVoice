import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadBindings, transformSync } from "next/dist/build/swc/index.js";
// Run the real meter renderer; device hooks are unused in this focused probe.
const data = (s) => `data:text/javascript,${encodeURIComponent(s)}`;
const react = data(
	"export const useEffect=()=>{}; export const useRef=()=>({current:null});",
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
	"lucide-react":
		"AlertCircle Camera CameraOff CheckCircle2 Eye Gauge Info Loader2 RefreshCw ShieldCheck Sparkles Square Video X",
	"app-link": "AppLink",
	button: "Button",
	"learn-controls": "LearningError LearningRefresh",
	"next/navigation": "useParams",
};
registerHooks({
	resolve(s, c, next) {
		if (
			decodeURIComponent(c.parentURL ?? "").toLowerCase() ===
			decodeURIComponent(target.href).toLowerCase()
		) {
			if (s.endsWith("/use-camera-practice"))
				return {
					url: data(
						"export const MAX_RECORDING_MS=4000; export const useCameraPractice=()=>{};",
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

const { ScoreThresholdMeter } = await import(target.href);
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
