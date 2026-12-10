import type { Locale } from "./i18n/types.ts";

const knownSources: ReadonlyArray<{ pattern: RegExp; name: string }> = [
	{
		pattern: /\bQIPEDC\b|Từ điển trong dataset do người vận hành cung cấp/giu,
		name: "QIPEDC",
	},
	{
		pattern: /namwu\/ViSignLanguage(?:-[a-z0-9_-]+)?/gi,
		name: "namwu/ViSignLanguage",
	},
	{
		pattern: /KhangCN\/Video_VSL/gi,
		name: "KhangCN/Video_VSL",
	},
];

const metadataBoundary =
	/(?:;|\bgiấy phép\b|\bvăn bản giấy phép\b|\barchive không kèm\b|\bvideo bỏ âm thanh\b|\bchuyển\s+h\.?264\b|\bh\.?264\b|\bnhãn theo nguồn\b|\bsha256\b|\b5 ảnh theo thứ tự\b)/iu;

const forbiddenOutput =
	/sha256|https?:\/\/|\/sign-media\/|giấy phép|h\.?264|nhãn theo nguồn|[a-f\d]{32,}/iu;

function cleanFallbackSource(raw: string, prefix: string): string | undefined {
	const match = /\bNguồn:\s*(.+)/iu.exec(raw);
	if (!match?.[1]) return undefined;
	let value = match[1]
		.replace(/\(\s*(?:https?:\/\/|\/sign-media\/)[^)]*\)/gi, "")
		.replace(/(?:https?:\/\/|\/sign-media\/)\S+/gi, "");
	const cut = metadataBoundary.exec(value);
	if (cut) value = value.slice(0, cut.index);
	value = value
		.replace(/\(\s*\)/g, "")
		.replace(/^[\s.,;:\-–—]+|[\s.,;:\-–—]+$/g, "")
		.replace(/\s+/g, " ");
	if (!value || forbiddenOutput.test(value)) return undefined;
	return `${prefix}: ${value}`;
}

/**
 * Collapses verbose dataset/license/SHA256 attribution strings into short,
 * deduplicated "Nguồn: ..." / "Source: ..." lines safe for learner-facing display.
 */
export function shortSourceLabel(raw?: string | null, locale: Locale = "vi"): string {
	if (typeof raw !== "string" || !raw.trim()) return "";
	const prefix = locale === "en" ? "Source" : "Nguồn";

	const labels = new Set<string>();
	for (const line of raw.split(/\r?\n+/u)) {
		const trimmed = line.trim();
		if (!trimmed) continue;

		const hits: Array<{ index: number; label: string }> = [];
		for (const { pattern, name } of knownSources) {
			pattern.lastIndex = 0;
			const match = pattern.exec(trimmed);
			if (match) hits.push({ index: match.index, label: `${prefix}: ${name}` });
		}

		if (hits.length > 0) {
			hits.sort((a, b) => a.index - b.index);
			for (const hit of hits) labels.add(hit.label);
			continue;
		}

		const fallback = cleanFallbackSource(trimmed, prefix);
		if (fallback) labels.add(fallback);
	}

	return [...labels].join("\n");
}
