// Offline editorial report only; no runtime imports this script.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { confusionMatrix } from "./camera-lookalike.mjs";
import { loadCorpus } from "./V115-speed-benchmark.mjs";

const normalize = (word) =>
	word.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("vi");
const limitNote =
	"Giống landmark ≠ người học nhầm; cần chuyên gia xem video trước khi viết ghi chú.";
const compare = (a, b) =>
	b.score - a.score ||
	a.topic.localeCompare(b.topic, "vi") ||
	a.leftId.localeCompare(b.leftId, "en") ||
	a.rightId.localeCompare(b.rightId, "en");

export function rankPairs(topic, items, matrix) {
	if (!topic.trim()) return [];
	const columns = new Map(matrix.targets.map((x, i) => [x.id, i]));
	const rows = new Map(
		matrix.rows
			.filter((x) => x.variant === "normal")
			.map((x) => [x.source, x.scores]),
	);
	const pairs = [];
	for (let i = 0; i < items.length; i++)
		for (let j = i + 1; j < items.length; j++) {
			const [a, b] = [items[i], items[j]].sort((x, y) =>
				x.id.localeCompare(y.id, "en"),
			);
			if (
				!a.words.length ||
				!b.words.length ||
				a.words.some((w) =>
					b.words.some((v) => normalize(w) === normalize(v)),
				) ||
				JSON.stringify(a.template) === JSON.stringify(b.template)
			)
				continue;
			const forward = rows.get(a.id)?.[columns.get(b.id)];
			const reverse = rows.get(b.id)?.[columns.get(a.id)];
			if (!Number.isFinite(forward) || !Number.isFinite(reverse))
				throw new Error("Incomplete/nonfinite matrix pair");
			pairs.push({
				topic,
				leftId: a.id,
				leftWords: a.words.join(" | "),
				rightId: b.id,
				rightWords: b.words.join(" | "),
				forward,
				reverse,
				score: (forward + reverse) / 2,
			});
		}
	return pairs.sort(compare);
}

export function csv(rows) {
	const fields = [
		"rank",
		"topic",
		"leftId",
		"leftWords",
		"rightId",
		"rightWords",
		"score",
		"forward",
		"reverse",
		"limit",
	];
	const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
	return (
		"\uFEFF" +
		[
			fields,
			...rows.map((r, i) =>
				fields.map((k) =>
					k === "rank" ? i + 1 : k === "limit" ? limitNote : r[k],
				),
			),
		]
			.map((row) => row.map(quote).join(","))
			.join("\r\n") +
		"\r\n"
	);
}

if (
	process.argv[1] &&
	pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
	const { values } = parseArgs({
		options: {
			manifest: { type: "string" },
			output: { type: "string" },
			count: { type: "string", default: "300" },
			top: { type: "string", default: "50" },
		},
	});
	if (!values.manifest || !values.output)
		throw new Error(
			"Required: --manifest DIRECTORY --output DIRECTORY [--count 300 --top 50]",
		);
	const count = Number(values.count),
		top = Number(values.top);
	if (![count, top].every((x) => Number.isSafeInteger(x) && x > 0))
		throw new Error("count/top must be positive integers");
	const loaded = await loadCorpus(resolve(values.manifest), count);
	const groups = new Map();
	for (const item of loaded.corpus) {
		const words = [
			...new Set(
				item.entries
					.map((e) => e.word)
					.filter((w) => typeof w === "string" && w.trim()),
			),
		];
		for (const topic of new Set(
			item.entries
				.map((e) => e.categoryName)
				.filter((t) => typeof t === "string" && t.trim()),
		)) {
			const list = groups.get(topic) ?? [];
			list.push({ id: item.id, words, template: item.template });
			groups.set(topic, list);
		}
	}
	const all = [],
		coverage = [];
	for (const [topic, items] of [...groups].sort(([a], [b]) =>
		a.localeCompare(b, "vi"),
	)) {
		const pairs =
			items.length < 2 ? [] : rankPairs(topic, items, confusionMatrix(items));
		all.push(...pairs);
		coverage.push({
			topic,
			templates: items.length,
			eligiblePairs: pairs.length,
		});
		process.stderr.write(
			`${topic}: ${items.length} templates, ${pairs.length} pairs\n`,
		);
	}
	all.sort(compare);
	const selected = all.slice(0, top);
	const metadata = {
		sourceCommit: execFileSync("git", ["rev-parse", "HEAD"], {
			cwd: new URL("../../../", import.meta.url),
			encoding: "utf8",
		}).trim(),
		manifestSha256: loaded.manifestSha256,
		ready: loaded.ready,
		selected: loaded.corpus.length,
		selection:
			"X2/V115 evenly spaced READY media sorted by localeCompare; normal template replay",
		selectedIds: loaded.corpus.map((x) => x.id),
		requestedTop: top,
		eligiblePairs: all.length,
		exportedPairs: selected.length,
		coverage,
		ranking:
			"mean of forward and reverse scores descending; ties by topic then media ids; scores are not pass decisions",
	};
	const output = resolve(values.output);
	mkdirSync(output, { recursive: true });
	writeFileSync(join(output, "pairs.csv"), csv(selected));
	writeFileSync(
		join(output, "manifest.json"),
		`${JSON.stringify(metadata, null, 2)}\n`,
	);
	const markdownCell = (s) =>
		s.replaceAll("|", "\\|").replaceAll(/\r?\n/g, " ");
	writeFileSync(
		join(output, "review.md"),
		[
			"# Cặp ký hiệu để biên tập xem xét (Y12)",
			"",
			`Top ${selected.length} / ${all.length} cặp đủ điều kiện trong panel ${loaded.corpus.length} / ${loaded.ready} template READY. **Không phải top toàn từ điển.**`,
			"",
			`Manifest SHA-256: \`${loaded.manifestSha256}\`. Matcher/source: \`${metadata.sourceCommit}\`.`,
			"",
			"Dùng lại ma trận X2, replay normal theo từng chủ đề; mỗi cặp không thứ tự chỉ xuất một lần trong mỗi chủ đề. Loại cùng từ (NFC, chữ thường, khoảng trắng), chung bất kỳ alias nào hoặc template giống hệt. Alias ngữ nghĩa không có nhãn chung vẫn cần chuyên gia kiểm tra.",
			"",
			"Điểm 0–1 là trung bình hai chiều; CSV giữ cả hai chiều. Điểm cao không đồng nghĩa matcher chấp nhận; điểm có trần/tie nên thứ hạng bằng điểm chỉ sắp theo chủ đề/id. Chưa đo tỷ lệ nhầm ở người học (BLOCKED_DATA).",
			"",
			limitNote,
			"Không tự suy ra tư thế tay hay viết nháp khác biệt từ điểm số; biên tập xem hai video và chuyên gia VSL xác nhận trước. Không đổi quiz, UI, scoring hay DB.",
			"",
			"| Hạng | Chủ đề | Từ A | Từ B | Điểm |",
			"| --- | --- | --- | --- | --- |",
			...selected.map(
				(r, i) =>
					`| ${i + 1} | ${markdownCell(r.topic)} | ${markdownCell(r.leftWords)} | ${markdownCell(r.rightWords)} | ${r.score.toFixed(4)} |`,
			),
			"",
			"## Phạm vi theo chủ đề",
			"",
			"| Chủ đề | Template panel | Cặp đủ điều kiện |",
			"| --- | --- | --- |",
			...coverage.map(
				(r) =>
					`| ${markdownCell(r.topic)} | ${r.templates} | ${r.eligiblePairs} |`,
			),
			"",
			"Tái lập từ repo root (Node 24):",
			"",
			"```powershell",
			`node apps/website/scripts/confusable-pairs.mjs --manifest "${resolve(values.manifest)}" --output "${output}" --count ${count} --top ${top}`,
			"```",
			"Có thể tăng --count tới số READY để đánh giá đầy đủ; chi phí ma trận tăng bậc hai. manifest.json kèm theo lưu IDs và độ phủ, không lưu landmarks/pixel.",
			"",
		].join("\n"),
	);
	console.log(JSON.stringify({ output, ...metadata, selectedIds: undefined }));
}
