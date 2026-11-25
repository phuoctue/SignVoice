import assert from "node:assert/strict";
import { test } from "node:test";
import { shortSourceLabel } from "../lib/sign-source.ts";
import {
	clearSpeechToSignState,
	readSpeechToSignState,
	speechToSignStateTtlMs,
	writeSpeechToSignState,
} from "./(app)/app/giao-tiep/giong-noi-thanh-ky-hieu/speech-to-sign-state.ts";
import {
	decodeSignSequence,
	segmentAttribution,
} from "./(app)/app/giao-tiep/sign-sequence-data.ts";

const sha = "a".repeat(64);

function createMemoryStorage(options?: { failFirstSet?: boolean }) {
	const map = new Map<string, string>();
	let setCount = 0;
	return {
		map,
		getItem(key: string) {
			return map.get(key) ?? null;
		},
		setItem(key: string, value: string) {
			setCount++;
			if (options?.failFirstSet && setCount === 1) {
				throw new Error("QuotaExceededError");
			}
			map.set(key, value);
		},
		removeItem(key: string) {
			map.delete(key);
		},
	};
}

test("shortSourceLabel maps known datasets to a single short line without forbidden metadata", () => {
	const qipedcRaw =
		"Nguồn: Từ điển trong dataset do người vận hành cung cấp (Dataset.tgz). Archive không kèm văn bản giấy phép riêng. Video bỏ âm thanh, chuyển H.264; 5 ảnh theo thứ tự thời gian. Nhãn theo nguồn; chưa xác nhận chuyên gia về nghĩa và phương ngữ. SHA256 gốc: 046b2724de530b8a7e6dfc4ee631b73ea300e7f65c8734fe1b8469815bb0a025.";
	const khangRaw =
		"Nguồn: KhangCN/Video_VSL (https://huggingface.co/datasets/KhangCN/Video_VSL); giấy phép apache-2.0. Văn bản giấy phép: http://localhost:3000/sign-media/license/apache-2.0. Video bỏ âm thanh, chuyển H.264; 5 ảnh theo thứ tự thời gian. Nhãn theo nguồn; chưa xác nhận chuyên gia. SHA256 gốc: f4f98b2220836c9ea99c5b07563b91732a15f98411f0cf781f0fa92cdfa2dc51.";
	const namwuRaw =
		"Nguồn: namwu/ViSignLanguage-Video (https://huggingface.co/datasets/namwu/ViSignLanguage-Video); giấy phép cc-by-4.0. SHA256 gốc: 902ecd5257cdb293f94f200b62888af599dbdb33e755d514e9154413db076fed.";

	assert.equal(shortSourceLabel(qipedcRaw), "Nguồn: QIPEDC");
	assert.equal(shortSourceLabel("Nguồn: QIPEDC."), "Nguồn: QIPEDC");
	assert.equal(shortSourceLabel(khangRaw), "Nguồn: KhangCN/Video_VSL");
	assert.equal(shortSourceLabel(namwuRaw), "Nguồn: namwu/ViSignLanguage");

	// Multi-source deduplication & ordering
	const merged = shortSourceLabel(`${qipedcRaw}\n\n${khangRaw}\n\n${khangRaw}\n${namwuRaw}\nQIPEDC`);
	assert.equal(
		merged,
		"Nguồn: QIPEDC\nNguồn: KhangCN/Video_VSL\nNguồn: namwu/ViSignLanguage",
	);
	assert.doesNotMatch(merged, /SHA256|https?:\/\/|giấy phép|H\.264|Nhãn theo nguồn/i);
});

test("shortSourceLabel strips metadata from unknown sources and returns empty for guidance/technical-only text", () => {
	assert.equal(shortSourceLabel(""), "");
	assert.equal(shortSourceLabel(null), "");
	assert.equal(shortSourceLabel(undefined), "");
	assert.equal(shortSourceLabel("Đưa bàn tay phải lên ngang mặt, vẫy nhẹ."), "");
	assert.equal(
		shortSourceLabel(`Video bỏ âm thanh, chuyển H.264. Nhãn theo nguồn. SHA256 gốc: ${sha}.`),
		"",
	);
	assert.equal(
		shortSourceLabel(
			"Đưa bàn tay lên.\nNguồn: KhangCN/Video_VSL (https://huggingface.co/datasets/KhangCN/Video_VSL); giấy phép apache-2.0.",
		),
		"Nguồn: KhangCN/Video_VSL",
	);
	assert.equal(
		shortSourceLabel(
			"Nguồn: Bộ dữ liệu cộng đồng (https://example.invalid/ds); giấy phép MIT. Video bỏ âm thanh, chuyển H.264.",
		),
		"Nguồn: Bộ dữ liệu cộng đồng",
	);
});

test("segmentAttribution formats fingerspelling and sign sources via shortSourceLabel while raw data stays on decoded item", () => {
	const rawQipedc =
		"Nguồn: Từ điển trong dataset do người vận hành cung cấp (Dataset.tgz). SHA256 gốc: " +
		sha;
	const rawKhang =
		"Nguồn: KhangCN/Video_VSL (https://huggingface.co/datasets/KhangCN/Video_VSL); giấy phép apache-2.0.";
	const decoded = decodeSignSequence({
		text: "rất",
		segments: [
			{
				type: "fingerspelling",
				text: "rất",
				hasTone: true,
				letters: [
					{
						type: "sign",
						text: "r",
						word: "r",
						imageUrls: [`/sign-media/${sha}-1.jpg`],
						attribution: rawQipedc,
					},
					{
						type: "sign",
						text: "ấ",
						word: "â",
						imageUrls: [`/sign-media/${sha}-2.jpg`],
						attribution: rawKhang,
					},
					{
						type: "sign",
						text: "t",
						word: "t",
						imageUrls: [`/sign-media/${sha}-3.jpg`],
						attribution: rawKhang,
					},
				],
			},
		],
	});
	assert.ok(decoded);
	assert.equal(decoded.segments[0].letters[0].attribution, rawQipedc);
	assert.equal(
		segmentAttribution(decoded.segments[0]),
		"Nguồn: QIPEDC\nNguồn: KhangCN/Video_VSL",
	);
});

test("speech-to-sign sessionStorage state roundtrips, expires after 30m, isolates by path/account, sanitizes URLs, and handles quota fallback", () => {
	const storage = createMemoryStorage();
	const path = "/app/giao-tiep/giong-noi-thanh-ky-hieu";
	const now = 1_700_000_000_000;
	const decoded = decodeSignSequence({
		text: "Xin chào",
		segments: [
			{
				type: "sign",
				text: "Xin chào",
				word: "Xin chào",
				videoUrl: `/sign-media/${sha}.mp4`,
				thumbnailUrl: `/sign-media/${sha}-1.jpg`,
				imageUrls: [`/sign-media/${sha}-1.jpg`, `/sign-media/${sha}-2.jpg`],
				attribution: "Nguồn: KhangCN/Video_VSL",
			},
		],
	});
	assert.ok(decoded);

	writeSpeechToSignState(
		path,
		"acc-1",
		{
			typed: "Đang gõ",
			text: "Xin chào",
			lookedUp: "Xin chào",
			segments: decoded.segments,
			openMore: decoded.segments[0].id,
			scrollY: 340,
			heardSpeech: false,
		},
		{ now, storage },
	);

	// Different pathname does not collide
	assert.equal(readSpeechToSignState("/app/other", "acc-1", { now, storage }), null);

	// Roundtrip within 30 minutes
	const restored = readSpeechToSignState(path, "acc-1", {
		now: now + speechToSignStateTtlMs - 1000,
		storage,
	});
	assert.ok(restored);
	assert.equal(restored.typed, "Đang gõ");
	assert.equal(restored.text, "Xin chào");
	assert.equal(restored.lookedUp, "Xin chào");
	assert.equal(restored.openMore, decoded.segments[0].id);
	assert.equal(restored.scrollY, 340);
	assert.equal(restored.segments?.length, 1);

	// Tampered non-/sign-media URL is stripped on read
	const key = `signvoice.speech-to-sign:${path}`;
	const tampered = JSON.parse(storage.getItem(key) ?? "{}");
	tampered.segments[0].imagePaths = [`/sign-media/${sha}-1.jpg`, "https://evil.invalid/x.jpg"];
	tampered.segments[0].videoPath = "javascript:alert(1)";
	storage.setItem(key, JSON.stringify(tampered));
	const sanitized = readSpeechToSignState(path, "acc-1", { now, storage });
	assert.deepEqual(sanitized?.segments?.[0].imagePaths, [`/sign-media/${sha}-1.jpg`]);
	assert.equal(sanitized?.segments?.[0].videoPath, undefined);

	// Expired after 30 minutes -> cleared
	assert.equal(
		readSpeechToSignState(path, "acc-1", {
			now: now + speechToSignStateTtlMs + 1,
			storage,
		}),
		null,
	);
	assert.equal(storage.getItem(key), null);

	// Account mismatch -> cleared
	writeSpeechToSignState(
		path,
		"acc-1",
		{
			typed: "",
			text: "Xin chào",
			lookedUp: "Xin chào",
			segments: decoded.segments,
			openMore: null,
			scrollY: 120,
			heardSpeech: false,
		},
		{ now, storage },
	);
	assert.equal(readSpeechToSignState(path, "acc-2", { now, storage }), null);
	assert.equal(storage.getItem(key), null);

	// Quota fallback saves text/lookedUp/openMore/scrollY without segments
	const tightStorage = createMemoryStorage({ failFirstSet: true });
	writeSpeechToSignState(
		path,
		"acc-1",
		{
			typed: "",
			text: "Xin chào",
			lookedUp: "Xin chào",
			segments: decoded.segments,
			openMore: decoded.segments[0].id,
			scrollY: 200,
			heardSpeech: true,
		},
		{ now, storage: tightStorage },
	);
	const fallback = readSpeechToSignState(path, "acc-1", { now, storage: tightStorage });
	assert.ok(fallback);
	assert.equal(fallback.segments, null);
	assert.equal(fallback.lookedUp, "Xin chào");
	assert.equal(fallback.openMore, decoded.segments[0].id);
	assert.equal(fallback.scrollY, 200);

	// Clear removes stored snapshot
	clearSpeechToSignState(path, { storage: tightStorage });
	assert.equal(readSpeechToSignState(path, "acc-1", { now, storage: tightStorage }), null);
});
