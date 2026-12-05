import type { SessionRequest } from "./camera-practice-api.ts";
export type SupportAnswer = { text: string; source: "ai" | "rules" };
export const tutorQuestions = [
	{ id: "difference", label: "Khác từ cùng chủ đề chỗ nào?" },
	{ id: "example", label: "Cho ví dụ câu dùng từ này" },
	{ id: "memory", label: "Mẹo nhớ ký hiệu này" },
	{ id: "usage", label: "Từ này dùng khi nào?" },
] as const;
export function decodeSupport(value: unknown): SupportAnswer | undefined {
	if (!value || typeof value !== "object") return;
	const v = value as Record<string, unknown>;
	if (
		typeof v.text !== "string" ||
		!v.text.trim() ||
		v.text.length > 540 ||
		!["ai", "rules"].includes(String(v.source))
	)
		return;
	return { text: v.text, source: v.source as "ai" | "rules" };
}
export function supportFallback(reasons: readonly string[]): SupportAnswer {
	const text = reasons.includes("LOW_FPS")
		? "Tốc độ khung hình thấp; hãy đóng bớt ứng dụng và tăng ánh sáng phía trước."
		: reasons.some((r) =>
					["HAND_GAP", "OUT_OF_FRAME", "HAND_COVERAGE", "NO_HANDS"].includes(r),
				)
			? "Hãy giữ tay trong khung hình suốt động tác rồi thử lại."
			: reasons.includes("MISSING_PHASE")
				? "Hãy xem lại nhịp đầu và cuối trong video mẫu rồi thực hiện trọn động tác."
				: "Hãy xem lại video mẫu ở tốc độ chậm rồi thử lại.";
	return { text, source: "rules" };
}
export function requestSupport(
	request: SessionRequest,
	path: string,
	body: Record<string, unknown>,
	signal: AbortSignal,
) {
	return request(`/api/v1/learning/support/${path}`, decodeSupport, {
		method: "POST",
		body,
		signal,
	});
}

export function tutorFallback(
	suggested: unknown,
	definition = "",
	example = "",
): SupportAnswer {
	const unknown = "Mình chưa có thông tin về phần này, bạn hãy xem video mẫu.";
	const text =
		suggested === "example"
			? example
			: suggested === "usage"
				? definition
				: suggested === "memory"
					? "Hãy liên hệ nghĩa của từ với tình huống sử dụng rồi xem lại video mẫu."
					: unknown;
	const bounded = (text.trim().match(/[^.!?…]+[.!?…]*/gu) || [])
		.map((sentence) => sentence.trim())
		.filter((sentence) => sentence.length <= 180)
		.slice(0, 3)
		.join(" ");
	return { text: bounded || unknown, source: "rules" };
}
