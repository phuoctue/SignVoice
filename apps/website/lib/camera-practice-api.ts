import { isObjectId } from "../app/(app)/app/tu-dien/library.ts";
import { ApiError, type createAppSession } from "./app-session.ts";
import { sessionExpired } from "./auth-rules.ts";
import { record } from "./auth-session.ts";
import type { MatchQuality } from "./sign-practice/types.ts";

export type SessionRequest = ReturnType<typeof createAppSession>["request"];

export const CAMERA_BYPASS_REASONS = [
	"NO_CAMERA",
	"PERMISSION_DENIED",
	"ACCESSIBILITY",
	"NO_TEMPLATE",
	"DEVICE_UNSUPPORTED",
] as const;
export type CameraBypassReason = (typeof CAMERA_BYPASS_REASONS)[number];

export const CAMERA_TEMPLATE_STATUSES = ["READY", "NEEDS_REVIEW"] as const;
export type CameraTemplateStatus = (typeof CAMERA_TEMPLATE_STATUSES)[number];

export const CAMERA_REASONS = [
	"NO_HANDS",
	"NO_POSE",
	"OUT_OF_FRAME",
	"LOW_LIGHT",
	"UNSTABLE_TRACKING",
	"TOO_SHORT",
	"TOO_LONG",
	"INSUFFICIENT_MOTION",
	"WRONG_SIGN",
	"SCORE_TOO_LOW",
	"QUALITY_TOO_LOW",
	"INVALID_POLICY",
	"INVALID_INPUT",
	"INVALID_TEMPLATE",
	"INVALID_DISTANCE",
	"TEMPLATE_UNUSABLE",
	"DOMINANT_HAND_NOT_ALLOWED",
	"REFERENCE_FRAME_MISMATCH",
	"LOW_FPS",
	"POSE_COVERAGE",
	"HAND_GAP",
	"TEMPLATE_MISSING_HANDS",
	"HAND_COVERAGE",
	"FACE_COVERAGE",
	"FROZEN_INPUT",
	"TEMPLATE_MOTION",
	"REVERSED_PHASE",
	"MISSING_PHASE",
] as const;
export type CameraReason = (typeof CAMERA_REASONS)[number];

export type CameraStatus = "PASSED" | "BYPASSED" | "NOT_APPLICABLE" | "NONE";
export type CameraOutcome = "PASS" | "FAIL" | "BYPASS";

export type SignTemplateRef = {
	hash?: string;
	status: CameraTemplateStatus;
	url: string;
	version: string;
};

export type CameraPolicy = {
	enabled: boolean;
	thresholds: {
		score: number;
		quality: number;
	};
	scorerVersion: string;
	requiredForProgress: boolean;
	bypassReasons: CameraBypassReason[];
	allowedTemplateStatuses: CameraTemplateStatus[];
};

export type CameraAttemptPayload = {
	attemptId: string;
	entryId: string;
	score: number;
	quality: number;
	reasons: CameraReason[];
	templateVersion: string;
	scorerVersion: string;
	durationMs: number;
	outcome: CameraOutcome;
	bypassReason?: CameraBypassReason;
	assignmentId?: string;
	collectionId?: string;
};

export type CameraAttemptVerdict = {
	attemptId?: string;
	bypassReason?: CameraBypassReason;
	passed: boolean;
	bypass: boolean;
	bestScore: number | null;
	unlocked: boolean;
};

export function cameraUnavailableReason(phase: string, policy: Pick<CameraPolicy, 'bypassReasons'>): CameraBypassReason | undefined {
	const reason = phase === 'denied' ? 'PERMISSION_DENIED' : phase === 'no_camera' ? 'NO_CAMERA' : undefined;
	return reason && policy.bypassReasons.includes(reason) ? reason : undefined;
}

export type CameraErrorKind =
	| "rate_limited"
	| "attempt_conflict"
	| "lesson_locked"
	| "scorer_mismatch"
	| "template_stale"
	| "camera_required"
	| "not_enrolled"
	| "invalid_input"
	| "not_found"
	| "guest_expired"
	| "auth_expired"
	| "network";

export type CameraErrorInfo = {
	kind: CameraErrorKind;
	message: string;
	retryable: boolean;
	status?: number;
	code?: string;
};

/**
 * The matcher this bundle was built with. Submissions carry THIS value, never the server policy's: the server compares it with its own
 * scorerVersion and answers 409 CAMERA_SCORER_MISMATCH ("reload") to a client whose scorer is out of date. Bump it with the matcher and with CAMERA_SCORER_VERSION.
 */
export const CAMERA_SCORER_VERSION = "landmark-dtw-v3";

export const DEFAULT_CAMERA_POLICY: Readonly<CameraPolicy> = Object.freeze({
	enabled: false,
	thresholds: { score: 0.5, quality: 0.7 },
	scorerVersion: CAMERA_SCORER_VERSION,
	requiredForProgress: false,
	bypassReasons: [...CAMERA_BYPASS_REASONS],
	allowedTemplateStatuses: ["READY"] as CameraTemplateStatus[],
});

export const SIGN_TEMPLATE_URL_PATTERN = /^\/sign-media\/tpl\/[a-f0-9]{64}\.json$/;
const VERSION_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;
const ATTEMPT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const VALID_REASON_SET = new Set<string>(CAMERA_REASONS);
const VALID_BYPASS_SET = new Set<string>(CAMERA_BYPASS_REASONS);
const VALID_TEMPLATE_STATUS_SET = new Set<string>(CAMERA_TEMPLATE_STATUSES);

function isUnitNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

export function isValidVersionToken(value: unknown): value is string {
	return typeof value === "string" && VERSION_PATTERN.test(value);
}

export function isValidAttemptId(value: unknown): value is string {
	return typeof value === "string" && ATTEMPT_ID_PATTERN.test(value);
}

export function decodeSignTemplate(value: unknown): SignTemplateRef | null {
	const raw = record(value);
	if (!raw) return null;
	if (typeof raw.status !== "string" || !VALID_TEMPLATE_STATUS_SET.has(raw.status)) return null;
	if (typeof raw.url !== "string" || !SIGN_TEMPLATE_URL_PATTERN.test(raw.url)) return null;
	if (!isValidVersionToken(raw.version)) return null;
	return {
		status: raw.status as CameraTemplateStatus,
		url: raw.url,
		version: raw.version,
		...(typeof raw.hash === 'string' && /^[a-f0-9]{64}$/.test(raw.hash) ? {hash:raw.hash} : {}),
	};
}

export function isSignTemplateAvailable(
	template: SignTemplateRef | null | undefined,
	allowedStatuses: readonly CameraTemplateStatus[] = DEFAULT_CAMERA_POLICY.allowedTemplateStatuses,
): template is SignTemplateRef {
	return Boolean(template && allowedStatuses.includes(template.status));
}

export function decodeCameraPolicy(value: unknown): CameraPolicy | undefined {
	const data = record(value);
	const thresholds = record(data?.thresholds);
	if (!data || !thresholds) return undefined;
	if (typeof data.enabled !== "boolean" || typeof data.requiredForProgress !== "boolean") return undefined;
	if (!isUnitNumber(thresholds.score) || !isUnitNumber(thresholds.quality)) return undefined;
	if (!isValidVersionToken(data.scorerVersion)) return undefined;
	if (!Array.isArray(data.bypassReasons)) return undefined;
	const bypassReasons = [
		...new Set(
			data.bypassReasons.filter(
				(item): item is CameraBypassReason => typeof item === "string" && VALID_BYPASS_SET.has(item),
			),
		),
	];
	let allowedTemplateStatuses: CameraTemplateStatus[] = ["READY"];
	if (data.allowedTemplateStatuses !== undefined) {
		if (!Array.isArray(data.allowedTemplateStatuses)) return undefined;
		allowedTemplateStatuses = [
			...new Set(
				data.allowedTemplateStatuses.filter(
					(item): item is CameraTemplateStatus => typeof item === "string" && VALID_TEMPLATE_STATUS_SET.has(item),
				),
			),
		];
	}
	return {
		enabled: data.enabled,
		thresholds: {
			score: thresholds.score,
			quality: thresholds.quality,
		},
		scorerVersion: data.scorerVersion,
		requiredForProgress: data.requiredForProgress,
		bypassReasons,
		allowedTemplateStatuses,
	};
}

export function decodeCameraAttemptVerdict(value: unknown): CameraAttemptVerdict | undefined {
	const data = record(value);
	if (!data) return undefined;
	if (typeof data.passed !== "boolean" || typeof data.bypass !== "boolean" || typeof data.unlocked !== "boolean") {
		return undefined;
	}
	if (data.bestScore !== null && !isUnitNumber(data.bestScore)) return undefined;
	return {
		passed: data.passed,
		bypass: data.bypass,
		...(typeof data.bypassReason === 'string' && VALID_BYPASS_SET.has(data.bypassReason) ? {bypassReason: data.bypassReason as CameraBypassReason} : {}),
		bestScore: data.bestScore,
		unlocked: data.unlocked,
	};
}

export function generateAttemptId(): string {
	if (typeof globalThis.crypto?.randomUUID === "function") {
		return `cam-${globalThis.crypto.randomUUID()}`;
	}
	const rand = Math.random().toString(36).slice(2, 12);
	const time = Date.now().toString(36);
	return `cam_${time}_${rand}`.slice(0, 64);
}

/** Maps capture/extractor reason codes onto backend's strict CAMERA_REASONS enum. */
export function normalizeCameraReasons(rawReasons: readonly string[]): CameraReason[] {
	const mapped: CameraReason[] = [];
	const seen = new Set<string>();
	for (const raw of rawReasons) {
		let code = raw;
		if (code === "NO_USABLE_POSE") code = "NO_POSE";
		else if (code === "NO_USABLE_HANDS") code = "NO_HANDS";
		if (VALID_REASON_SET.has(code) && !seen.has(code)) {
			seen.add(code);
			mapped.push(code as CameraReason);
			if (mapped.length >= 20) break;
		}
	}
	return mapped;
}

function clampUnit(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.max(0, Math.min(1, value));
}

/**
 * Converts structured MatchQuality into a 0..1 scalar matching backend's threshold contract.
 * Unusable captures are capped below threshold so server never treats an unscorable clip as passed.
 */
export function computeQualityScalar(quality: MatchQuality, reasons: readonly string[] = []): number {
	const base = clampUnit(quality.coverage);
	if (!quality.usable) {
		if (
			reasons.includes("NO_HANDS") ||
			reasons.includes("NO_USABLE_HANDS") ||
			reasons.includes("NO_POSE") ||
			reasons.includes("NO_USABLE_POSE")
		) {
			return 0;
		}
		return Math.round(Math.min(base, 0.35) * 1000) / 1000;
	}
	return Math.round(base * 1000) / 1000;
}

export function buildScoredAttemptPayload(params: {
	attemptId: string;
	entryId: string;
	score: number;
	quality: MatchQuality;
	reasons: readonly string[];
	durationMs: number;
	templateVersion: string;
	policy: CameraPolicy;
}): CameraAttemptPayload {
	const score = Math.round(clampUnit(params.score) * 10000) / 10000;
	const qualityScalar = computeQualityScalar(params.quality, params.reasons);
	const reasons = normalizeCameraReasons(params.reasons);
	const durationMs = Math.max(0, Math.min(120_000, Math.round(Number.isFinite(params.durationMs) ? params.durationMs : 0)));
	const templateVersion = isValidVersionToken(params.templateVersion) ? params.templateVersion : "1";
	const passesLocally =
		params.quality.usable &&
		score >= params.policy.thresholds.score &&
		qualityScalar >= params.policy.thresholds.quality;
	return {
		attemptId: params.attemptId,
		entryId: params.entryId.toLowerCase(),
		score,
		quality: qualityScalar,
		reasons,
		templateVersion,
		scorerVersion: CAMERA_SCORER_VERSION,
		durationMs,
		outcome: passesLocally ? "PASS" : "FAIL",
	};
}

export function buildBypassAttemptPayload(params: {
	attemptId: string;
	entryId: string;
	bypassReason: CameraBypassReason;
	templateVersion?: string;
	policy: CameraPolicy;
}): CameraAttemptPayload {
	const templateVersion = isValidVersionToken(params.templateVersion) ? params.templateVersion : "none";
	return {
		attemptId: params.attemptId,
		entryId: params.entryId.toLowerCase(),
		score: 0,
		quality: 0,
		reasons: [],
		templateVersion,
		scorerVersion: CAMERA_SCORER_VERSION,
		durationMs: 0,
		outcome: "BYPASS",
		bypassReason: params.bypassReason,
	};
}

export function getCameraPolicy(request: SessionRequest, signal?: AbortSignal): Promise<CameraPolicy> {
	return request("/api/v1/learning/camera-policy", decodeCameraPolicy, { signal });
}

export function submitCameraAttempt(
	request: SessionRequest,
	topicId: string,
	payload: CameraAttemptPayload,
	signal?: AbortSignal,
): Promise<CameraAttemptVerdict> {
	if (!isObjectId(topicId) || !isObjectId(payload.entryId) || !isValidAttemptId(payload.attemptId)) {
		return Promise.reject(new ApiError(400, "INVALID_LEARNING_INPUT"));
	}
	const assignmentId = payload.assignmentId && isObjectId(payload.assignmentId) ? payload.assignmentId.toLowerCase() : undefined;
	const collectionId = payload.collectionId && isObjectId(payload.collectionId) ? payload.collectionId.toLowerCase() : undefined;
	const body: Record<string, unknown> = {
		attemptId: payload.attemptId,
		entryId: payload.entryId.toLowerCase(),
		score: payload.score,
		quality: payload.quality,
		reasons: payload.reasons,
		templateVersion: payload.templateVersion,
		scorerVersion: payload.scorerVersion,
		durationMs: payload.durationMs,
		outcome: payload.outcome,
		...(payload.outcome === "BYPASS" && payload.bypassReason ? { bypassReason: payload.bypassReason } : {}),
		...(assignmentId ? { assignmentId } : {}),
		...(collectionId ? { collectionId } : {}),
	};
	return request(`/api/v1/learning/topics/${topicId.toLowerCase()}/camera-attempts`, decodeCameraAttemptVerdict, {
		method: "POST",
		body,
		signal,
	});
}

export function classifyCameraError(error: unknown): CameraErrorInfo {
	if (error instanceof ApiError) {
		const code = typeof error.code === "string" ? error.code : undefined;
		if (error.status === 403 && (code === "GUEST_TRIAL_EXPIRED" || code === "GUEST_DATA_EXPIRED")) {
			return {
				kind: "guest_expired",
				message: "Phiên dùng thử đã hết hạn. Hãy đăng ký hoặc đăng nhập để lưu kết quả thực hành.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 429 || code === "TOO_MANY_REQUESTS") {
			return {
				kind: "rate_limited",
				message: "Bạn gửi kết quả hơi nhanh. Hãy chờ vài giây rồi thử gửi lại.",
				retryable: true,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "CAMERA_ATTEMPT_CONFLICT") {
			return {
				kind: "attempt_conflict",
				message: "Mã lượt thực hành bị xung đột dữ liệu. Hãy quay lại một lượt mới.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "CAMERA_LESSON_LOCKED") {
			return {
				kind: "lesson_locked",
				message: "Hãy hoàn thành thực hành camera ở các bài trước để mở bài này.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && (code === "CAMERA_TEMPLATE_UNAVAILABLE" || code === "CAMERA_TEMPLATE_MISMATCH")) {
			return {
				kind: "template_stale",
				message: "Mẫu đối chiếu đã thay đổi hoặc không còn khả dụng. Hãy tải lại bài học.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "CAMERA_SCORER_MISMATCH") {
			return {
				kind: "scorer_mismatch",
				message: "Phiên bản chấm camera đã được cập nhật. Hãy tải lại bài học rồi thử lại.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "CAMERA_REQUIRED") {
			return {
				kind: "camera_required",
				message: "Cần hoàn thành thực hành camera cho các từ đang học trước.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "NOT_ENROLLED") {
			return {
				kind: "not_enrolled",
				message: "Bạn chưa ghi danh chủ đề này. Hãy tải lại bài học để bắt đầu.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 404 && code === "TOPIC_NOT_FOUND") {
			return {
				kind: "not_found",
				message: "Chủ đề hiện không còn khả dụng.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 400 && (code === "INVALID_LEARNING_INPUT" || code === "INVALID_CAMERA_ENTRY" || code === "INVALID_ID")) {
			return {
				kind: "invalid_input",
				message: "Dữ liệu lượt thực hành chưa hợp lệ. Hãy thử thực hành lại.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		return {
			kind: "network",
			message: "Không gửi được kết quả lên máy chủ. Kết quả của bạn vẫn được giữ nguyên; hãy thử gửi lại.",
			retryable: true,
			status: error.status,
			code,
		};
	}
	if (error instanceof Error && error.message === sessionExpired) {
		return {
			kind: "auth_expired",
			message: "Phiên đăng nhập đã hết hạn. Đang chuyển về trang đăng nhập…",
			retryable: false,
		};
	}
	return {
		kind: "network",
		message: "Mất kết nối mạng hoặc máy chủ tạm bận. Kết quả của bạn vẫn được giữ nguyên; hãy thử gửi lại.",
		retryable: true,
	};
}

const REASON_MESSAGES: Readonly<Record<string, string>> = {
	NO_HANDS: "Chưa thấy tay trong khung hình. Hãy đưa tay vào vùng khung hướng dẫn.",
	NO_USABLE_HANDS: "Chưa thấy tay trong khung hình. Hãy đưa tay vào vùng khung hướng dẫn.",
	NO_POSE: "Chưa thấy rõ đầu và hai vai. Hãy lùi lại một chút để khung hình thấy trọn phần thân trên.",
	NO_USABLE_POSE: "Chưa thấy rõ đầu và hai vai. Hãy lùi lại một chút để khung hình thấy trọn phần thân trên.",
	OUT_OF_FRAME: "Tay hoặc vai đang sát mép hoặc ra ngoài khung hình. Hãy điều chỉnh lại vị trí.",
	LOW_LIGHT: "Ánh sáng hơi tối. Hãy thêm nguồn sáng phía trước để camera nhận diện rõ hơn.",
	UNSTABLE_TRACKING: "Hình ảnh bị rung hoặc mờ. Hãy giữ máy ổn định rồi thử lại.",
	TOO_SHORT: "Đoạn ký hiệu quá ngắn hoặc làm quá nhanh. Hãy thực hiện chậm rãi, rõ từng động tác.",
	TOO_LONG: "Đoạn ký hiệu quá dài (tối đa 8 giây). Hãy thực hiện gọn động tác rồi hạ tay.",
	INSUFFICIENT_MOTION: "Chuyển động tay quá ít so với mẫu. Hãy thể hiện rõ biên độ động tác.",
	FROZEN_INPUT: "Khung hình đang đứng yên. Hãy thực hiện động tác tự nhiên theo video mẫu.",
	WRONG_SIGN: "Động tác chưa khớp với video mẫu. Hãy xem lại mẫu ở tốc độ chậm rồi thử lại.",
	SCORE_TOO_LOW: "Mức giống mẫu chưa đạt ngưỡng yêu cầu. Hãy xem lại mẫu và thử lại.",
	QUALITY_TOO_LOW: "Chất lượng ghi hình chưa đủ để chấm. Hãy kiểm tra ánh sáng và khung hình.",
	LOW_FPS: "Tốc độ khung hình hơi thấp. Hãy đóng bớt tab nặng hoặc chọn nơi đủ sáng.",
	POSE_COVERAGE: "Phần vai bị mất trong một số khung hình. Hãy giữ thân trên ổn định trong khung.",
	HAND_COVERAGE: "Thiếu tay trong khung hình ở một số nhịp. Hãy giữ tay trong vùng hướng dẫn suốt động tác.",
	HAND_GAP: "Tay bị khuất hoặc rời khung giữa chừng. Hãy tránh che khuất tay khi thực hiện.",
	FACE_COVERAGE: "Chưa thấy rõ khuôn mặt trong khung hình. Hãy đặt camera ngang tầm mắt.",
	REVERSED_PHASE: "Chiều chuyển động đang ngược với video mẫu. Hãy xem kỹ hướng di chuyển của tay.",
	MISSING_PHASE: "Thiếu nhịp hoặc chưa kết thúc trọn động tác. Hãy làm đủ từ đầu đến cuối như mẫu.",
	DOMINANT_HAND_NOT_ALLOWED: "Từ này cần thực hiện đúng tay như trong video mẫu.",
	REFERENCE_FRAME_MISMATCH: "Góc máy hoặc hướng tay chưa khớp mẫu chuẩn. Hãy ngồi trực diện camera.",
	TEMPLATE_UNUSABLE: "Dữ liệu đối chiếu của từ này tạm chưa sử dụng được. Hãy tải lại bài học.",
	INVALID_TEMPLATE: "Dữ liệu đối chiếu của từ này tạm chưa sử dụng được. Hãy tải lại bài học.",
	TEMPLATE_MISSING_HANDS: "Dữ liệu đối chiếu của từ này chưa đủ thông tin bàn tay.",
	TEMPLATE_MOTION: "Dữ liệu đối chiếu của từ này chưa đủ chuyển động chuẩn.",
	INVALID_POLICY: "Cấu hình đối chiếu tạm gặp lỗi. Hãy tải lại trang rồi thử lại.",
	INVALID_INPUT: "Dữ liệu khung hình chưa hợp lệ. Hãy thử quay lại một lượt mới.",
	INVALID_DISTANCE: "Không thể tính mức giống mẫu cho lượt này. Hãy thử quay lại.",
	CAMERA_ORIENTATION_CHANGED: "Hướng màn hình vừa thay đổi khi đang quay. Hãy giữ cố định thiết bị và thử lại.",
};

export function mapCameraReasonToVi(reason: string): string {
	return REASON_MESSAGES[reason] ?? "Hãy giữ tay và vai trong khung hình, đủ sáng rồi thực hiện lại theo mẫu.";
}

export function mapCameraReasonsToVi(reasons: readonly string[], limit = 3): string[] {
	const out: string[] = [];
	const seen = new Set<string>();
	for (const code of reasons) {
		const text = mapCameraReasonToVi(code);
		if (!seen.has(text)) {
			seen.add(text);
			out.push(text);
			if (out.length >= limit) break;
		}
	}
	return out;
}

export const BYPASS_REASON_COPY: Readonly<
	Record<CameraBypassReason, { label: string; buttonLabel: string; description: string }>
> = {
	PERMISSION_DENIED: {
		label: "Không cấp quyền camera",
		buttonLabel: "Tiếp tục không dùng camera",
		description: "Bạn đã từ chối quyền camera. Lối thay thế mở bài tiếp theo nhưng không đánh dấu đã nhớ từ.",
	},
	NO_CAMERA: {
		label: "Không có camera",
		buttonLabel: "Tiếp tục không có camera",
		description: "Thiết bị chưa có camera khả dụng. Lối thay thế mở bài tiếp theo nhưng không đánh dấu đã nhớ từ.",
	},
	DEVICE_UNSUPPORTED: {
		label: "Thiết bị chưa hỗ trợ",
		buttonLabel: "Tiếp tục bằng lối thay thế",
		description: "Trình duyệt hoặc thiết bị chưa hỗ trợ xử lý camera trên máy. Lối thay thế không đánh dấu đã nhớ từ.",
	},
	ACCESSIBILITY: {
		label: "Lối học trợ năng",
		buttonLabel: "Học bằng lối thay thế (không dùng camera)",
		description: "Tiếp tục học qua video mẫu và luyện tập trắc nghiệm mà không cần bật camera. Không tự đánh dấu đã nhớ.",
	},
	NO_TEMPLATE: {
		label: "Chưa có dữ liệu đối chiếu",
		buttonLabel: "Tiếp tục không cần đối chiếu",
		description: "Từ này chưa có dữ liệu mẫu để đối chiếu camera. Bạn vẫn cần làm luyện tập để xác nhận đã nhớ.",
	},
};

export function qualityLevelLabel(quality: number, usable: boolean): { label: string; tone: "good" | "warn" | "bad" } {
	if (!usable) return { label: "Chưa đủ điều kiện chấm", tone: "bad" };
	if (quality >= 0.85) return { label: "Tốt", tone: "good" };
	if (quality >= 0.7) return { label: "Khá", tone: "warn" };
	return { label: "Thấp", tone: "bad" };
}

/** Decides whether the camera panel is needed before any capture hook mounts. */
export function cameraPracticeMode(
  template: SignTemplateRef | null | undefined,
  policy: CameraPolicy,
  cameraExempt = false,
): "exempt" | "optional" | "no_template" | "idle" {
  if (cameraExempt) return "exempt";
  if (isSignTemplateAvailable(template, policy.allowedTemplateStatuses)) return "idle";
  return policy.requiredForProgress ? "no_template" : "optional";
}

/** Keep the same attempt only when the server may not have accepted it yet. */
export function recoverCameraSubmission<T>(error: unknown, pending: T, onLessonStale: () => void) {
	const info = classifyCameraError(error);
	if (info.kind === "template_stale" || info.kind === "scorer_mismatch") onLessonStale();
	return { error: info, pending: info.retryable ? pending : null };
}
