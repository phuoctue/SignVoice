import assert from "node:assert/strict";
import { test } from "node:test";
import { answerMaskKindForWord, answerMaskRects, isQipedcSource, splitSource, usableDefinition } from "../lib/learning-text.ts";

const sha = "a".repeat(64);

test("usableDefinition filters dataset boilerplate and preserves real definitions", () => {
	assert.equal(
		usableDefinition("Mẫu ký hiệu tham khảo cho “Xin chào”, theo nhãn trong dataset nguồn."),
		"",
	);
	assert.equal(
		usableDefinition('  Mẫu ký hiệu tham khảo cho "Công an", theo nhãn trong dataset nguồn  '),
		"",
	);
	assert.equal(usableDefinition(""), "");
	assert.equal(usableDefinition("   "), "");
	assert.equal(usableDefinition(null), "");
	assert.equal(usableDefinition(undefined), "");
	assert.equal(
		usableDefinition("  Lời chào thân thiện khi gặp mặt.  "),
		"Lời chào thân thiện khi gặp mặt.",
	);
	assert.equal(
		usableDefinition("Mẫu ký hiệu dùng khi hỏi đường ở nơi công cộng."),
		"Mẫu ký hiệu dùng khi hỏi đường ở nơi công cộng.",
	);
});

test("splitSource separates learner note from short source label without raw URLs or hashes", () => {
	const khangNotes =
		`Nguồn: KhangCN/Video_VSL (https://huggingface.co/datasets/KhangCN/Video_VSL); giấy phép apache-2.0. Văn bản giấy phép: http://localhost:3000/sign-media/license/apache-2.0. Video bỏ âm thanh, chuyển H.264; 5 ảnh theo thứ tự thời gian. Nhãn theo nguồn; chưa xác nhận chuyên gia. SHA256 gốc: ${sha}.`;
	assert.deepEqual(splitSource(khangNotes), {
		note: "",
		source: "Nguồn: KhangCN/Video_VSL",
	});

	const qipedcWithGuidance =
		"Đưa tay phải ngang vai, vẫy nhẹ hai lần.\nNguồn: Từ điển trong dataset do người vận hành cung cấp (Dataset.tgz). Archive không kèm văn bản giấy phép riêng. SHA256 gốc: " +
		sha;
	const split = splitSource(qipedcWithGuidance);
	assert.equal(split.note, "Đưa tay phải ngang vai, vẫy nhẹ hai lần.");
	assert.equal(split.source, "Nguồn: QIPEDC");
	assert.doesNotMatch(split.source, /https?:\/\/|SHA256|giấy phép|localhost/i);

	assert.deepEqual(splitSource("Giữ bàn tay mở hướng về phía trước."), {
		note: "Giữ bàn tay mở hướng về phía trước.",
		source: "",
	});
	assert.deepEqual(splitSource(""), { note: "", source: "" });
	assert.deepEqual(splitSource(undefined), { note: "", source: "" });
	assert.deepEqual(splitSource(null), { note: "", source: "" });
});

test("isQipedcSource identifies QIPEDC entries for quiz answer masking", () => {
	assert.equal(
		isQipedcSource({
			notes:
				"Nguồn: Từ điển trong dataset do người vận hành cung cấp (Dataset.tgz). Archive không kèm văn bản giấy phép riêng.",
		}),
		true,
	);
	assert.equal(isQipedcSource({ notes: "Nguồn: QIPEDC." }), true);
	assert.equal(isQipedcSource({ attribution: "Nguồn: QIPEDC" }), true);
	assert.equal(isQipedcSource({ source: "QIPEDC" }), true);
	assert.equal(isQipedcSource("Nguồn: QIPEDC"), true);

	assert.equal(
		isQipedcSource({
			notes: "Nguồn: KhangCN/Video_VSL (https://huggingface.co/datasets/KhangCN/Video_VSL); giấy phép apache-2.0.",
		}),
		false,
	);
	assert.equal(
		isQipedcSource({
			notes: "Nguồn: namwu/ViSignLanguage-Video (https://huggingface.co/datasets/namwu/ViSignLanguage-Video).",
		}),
		false,
	);
	assert.equal(isQipedcSource({ notes: "" }), false);
	assert.equal(isQipedcSource({}), false);
	assert.equal(isQipedcSource(null), false);
	assert.equal(isQipedcSource(undefined), false);
});

test("answer masks cover the measured caption bounds with source-specific colors", () => {
	const vieSign = { notes: "Nguồn: VieSign-10K" };
	assert.equal(answerMaskKindForWord(vieSign), "VIESIGN_BOTTOM_RIGHT");
	const rects = answerMaskRects(vieSign);
	assert.equal(rects.length, 2);
	assert.ok(rects.every((rect) => rect.color === "rgb(25, 73, 157)"));
	for (const [x, y] of [[311 / 640, 292 / 360], [614 / 640, 323 / 360]]) {
		assert.ok(rects.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h));
	}
	const qipedc = answerMaskRects("QIPEDC");
	assert.ok(qipedc.some((r) => r.x <= 238 / 640 && r.y <= 29 / 360 && r.y + r.h >= 47 / 360));
	assert.ok(qipedc.some((r) => r.x <= 0.70 && r.y + r.h >= 0.169));
	assert.deepEqual(answerMaskRects({}), [...qipedc, ...rects]);
	assert.deepEqual(answerMaskRects("Nguồn: KhangCN/Video_VSL"), []);
});
