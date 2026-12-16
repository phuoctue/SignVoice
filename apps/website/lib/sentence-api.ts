import { managedMedia, picture } from "@signvoice/api-client/featured";
import { isObjectId, videoMediaPattern } from "../app/(app)/app/tu-dien/library.ts";
import { ApiError, type createAppSession } from "./app-session.ts";
import { sessionExpired } from "./auth-rules.ts";
import { record } from "./auth-session.ts";
import {
	decodeSignTemplate,
	isValidAttemptId,
	type SignTemplateRef,
} from "./camera-practice-api.ts";
import { isUuid } from "./practice-session-api.ts";

export type SessionRequest = ReturnType<typeof createAppSession>["request"];

export type SentenceUnitType = "PHRASE" | "SENTENCE" | "DIALOGUE";
export type SentenceLockReason = "WORDS_REQUIRED" | "CONTENT_UNAVAILABLE";
export type SentenceExerciseType = "WATCH_AND_PICK_MEANING" | "ARRANGE_SIGNS";

export type SentenceUnlockInfo = {
	required: number;
	remembered: number;
	threshold: number;
};

export type SentenceProgressInfo = {
	seen: boolean;
	meaningCorrect: boolean;
	orderCorrect: boolean;
	attempts: number;
	firstTryCorrect: number;
	nextReviewAt: string | null;
};

export type SentenceUnitSummary = {
	due?: number;
	total: number;
	unlocked: number;
	seen: number;
	meaningCorrect: number;
};

export type SentenceUnitItem = {
	id: string;
	topicId: string;
	order: number;
	title: string;
	type: SentenceUnitType;
	contentVersion: number;
	locked: boolean;
	lockReason: SentenceLockReason | null;
	unlock: SentenceUnlockInfo;
	availableExerciseTypes: SentenceExerciseType[];
	progress: SentenceProgressInfo | null;
	videoUrl?: string;
	attribution?: string;
	source?: string;
	reviewStatus?: "OWNER_APPROVED" | "NEEDS_EXPERT_REVIEW";
	license?: string;
};

export function sentencePublicationLabels(unit: Pick<SentenceUnitItem, "reviewStatus" | "attribution" | "source">): string[] {
	const credits = [unit.attribution, unit.source].filter(Boolean).join(" · ");
	return [
		...(unit.reviewStatus === "NEEDS_EXPERT_REVIEW" ? ["Nghĩa tham khảo, đang chờ biên tập"] : []),
		...(credits ? [`Nguồn: ${credits}`] : []),
	];
}

export type TopicSentencesData = {
	units: SentenceUnitItem[];
	summary: SentenceUnitSummary;
	/** Authoritative total due sentences before server batch limit (e.g. >30). */
	totalDue?: number;
	/** Server batch size limit returned by /sentences/review-due (default 30). */
	batchLimit?: number;
};

export type SentenceExerciseOption = {
	id: string;
	text: string;
};

export type SentenceExerciseData = {
	exerciseId: string;
	unitId: string;
	contentVersion: number;
	type: SentenceExerciseType;
	videoUrl: string;
	options: SentenceExerciseOption[];
	expiresAt: string;
};

export type SentenceAnswerPayload =
	| { exerciseId: string; choiceId: string }
	| { exerciseId: string; entryIds: string[] };

export type SentenceAnswerVerdict = {
	correct: boolean;
	firstTry: boolean;
	replayed: boolean;
	vietnameseMeaning?: string;
	signGloss?: string;
};

export const SENTENCE_SELF_CHECK_REASONS = [
	"NO_CAMERA",
	"PERMISSION_DENIED",
	"NO_TEMPLATE",
	"CAMERA_DISABLED",
] as const;
export type SentenceCameraBypassReason = (typeof SENTENCE_SELF_CHECK_REASONS)[number];

export type CameraSentenceWord = {
	entryId: string;
	topicId?: string;
	word: string;
	cameraExempt?: boolean;
	videoPath?: string;
	posterPath?: string;
	signTemplate: SignTemplateRef | null;
};

export type CameraSentenceUnitItem = SentenceUnitItem & {
	orderReviewStatus?: string;
	orderApproved: boolean;
	vietnameseMeaning?: string;
	progressAttempts: number;
	words: CameraSentenceWord[];
};

export type CameraTopicSentencesData = {
	units: CameraSentenceUnitItem[];
	summary: SentenceUnitSummary;
	totalDue?: number;
	batchLimit?: number;
};

export type SentenceCameraWordInput =
	| {
			entryId: string;
			source: "CAMERA";
			outcome: "PASS" | "FAIL";
			cameraAttemptId: string;
	  }
	| {
			entryId: string;
			source: "SELF_CHECK";
			outcome: "PASS" | "FAIL";
			bypassReason: SentenceCameraBypassReason;
	  };

export type SentenceCameraReviewPayload = {
	attemptId: string;
	contentVersion: number;
	progressAttempts: number;
	mode: "LEARN" | "REVIEW";
	quizId?: string;
	assignmentId?: string;
	words: SentenceCameraWordInput[];
};

export type SentenceCameraReviewResult = {
	unitId: string;
	contentVersion: number;
	correct: boolean;
	cameraPass: boolean;
	score: number;
	selfCheck: boolean;
	stage: string;
	reviewStep?: number;
	nextReviewAt: string | null;
	progressAttempts: number;
	replayed: boolean;
	applied: boolean;
};

export type SentenceErrorKind =
	| "locked_words"
	| "content_unavailable"
	| "insufficient_distractors"
	| "order_not_approved"
	| "content_changed"
	| "expired"
	| "already_submitted"
	| "invalid_input"
	| "not_found"
	| "rate_limited"
	| "guest_expired"
	| "auth_expired"
	| "network";

export type SentenceErrorInfo = {
	kind: SentenceErrorKind;
	message: string;
	retryable: boolean;
	reloadUnits?: boolean;
	restartExercise?: boolean;
	status?: number;
	code?: string;
};

function isNonNegativeInt(value: unknown): value is number {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveInt(value: unknown): value is number {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function isIsoDate(value: unknown): value is string {
	return (
		typeof value === "string" &&
		value.length > 0 &&
		Number.isFinite(Date.parse(value))
	);
}

function decodeNonEmptyString(value: unknown): string | undefined {
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function isUnitType(value: unknown): value is SentenceUnitType {
	return value === "PHRASE" || value === "SENTENCE" || value === "DIALOGUE";
}

function isLockReason(value: unknown): value is SentenceLockReason {
	return value === "WORDS_REQUIRED" || value === "CONTENT_UNAVAILABLE";
}

function isExerciseType(value: unknown): value is SentenceExerciseType {
	return value === "WATCH_AND_PICK_MEANING" || value === "ARRANGE_SIGNS";
}

export function decodeSentenceSummary(value: unknown): SentenceUnitSummary | undefined {
	const raw = record(value);
	if (!raw) return undefined;
	if (
		!isNonNegativeInt(raw.total) ||
		!isNonNegativeInt(raw.unlocked) ||
		!isNonNegativeInt(raw.seen) ||
		!isNonNegativeInt(raw.meaningCorrect)
	) {
		return undefined;
	}
	if (raw.unlocked > raw.total || raw.seen > raw.total || raw.meaningCorrect > raw.total) {
		return undefined;
	}
	if (
		raw.due !== undefined &&
		(!isNonNegativeInt(raw.due) || raw.due > raw.total)
	)
		return undefined;
	return {
		...(raw.due === undefined ? {} : { due: raw.due }),
		total: raw.total,
		unlocked: raw.unlocked,
		seen: raw.seen,
		meaningCorrect: raw.meaningCorrect,
	};
}

function decodeUnlockInfo(value: unknown): SentenceUnlockInfo | undefined {
	const raw = record(value);
	if (!raw) return undefined;
	if (!isNonNegativeInt(raw.required) || !isNonNegativeInt(raw.remembered) || !isNonNegativeInt(raw.threshold)) {
		return undefined;
	}
	return {
		required: raw.required,
		remembered: raw.remembered,
		threshold: raw.threshold,
	};
}

function decodeProgressInfo(value: unknown): SentenceProgressInfo | null | undefined {
	if (value === null) return null;
	const raw = record(value);
	if (!raw) return undefined;
	if (
		typeof raw.seen !== "boolean" ||
		typeof raw.meaningCorrect !== "boolean" ||
		typeof raw.orderCorrect !== "boolean" ||
		!isNonNegativeInt(raw.attempts) ||
		!isNonNegativeInt(raw.firstTryCorrect) ||
		raw.firstTryCorrect > raw.attempts
	) {
		return undefined;
	}
	if (raw.nextReviewAt !== null && raw.nextReviewAt !== undefined && !isIsoDate(raw.nextReviewAt)) {
		return undefined;
	}
	return {
		seen: raw.seen,
		meaningCorrect: raw.meaningCorrect,
		orderCorrect: raw.orderCorrect,
		attempts: raw.attempts,
		firstTryCorrect: raw.firstTryCorrect,
		nextReviewAt: typeof raw.nextReviewAt === "string" ? raw.nextReviewAt : null,
	};
}

function decodeSentenceUnit(value: unknown): SentenceUnitItem | undefined {
	const raw = record(value);
	if (!raw) return undefined;
	if (!isObjectId(raw.id) || !isObjectId(raw.topicId)) return undefined;
	const title = decodeNonEmptyString(raw.title);
	if (!title || !isPositiveInt(raw.order) || !isUnitType(raw.type) || !isPositiveInt(raw.contentVersion)) {
		return undefined;
	}
	if (typeof raw.locked !== "boolean") return undefined;
	let lockReason: SentenceLockReason | null;
	if (raw.lockReason === null) {
		lockReason = null;
	} else if (isLockReason(raw.lockReason)) {
		lockReason = raw.lockReason;
	} else {
		return undefined;
	}
	if (raw.locked && lockReason === null) return undefined;
	if (!raw.locked && lockReason !== null) return undefined;

	const unlock = decodeUnlockInfo(raw.unlock);
	if (!unlock) return undefined;

	if (!Array.isArray(raw.availableExerciseTypes)) return undefined;
	const availableExerciseTypes: SentenceExerciseType[] = [];
	const seenTypes = new Set<SentenceExerciseType>();
	for (const item of raw.availableExerciseTypes) {
		if (!isExerciseType(item)) return undefined;
		if (!seenTypes.has(item)) {
			seenTypes.add(item);
			availableExerciseTypes.push(item);
		}
	}
	if (raw.locked && availableExerciseTypes.length > 0) return undefined;

	const progress = decodeProgressInfo(raw.progress);
	if (progress === undefined) return undefined;

	// Only accept managed video media for unlocked units; never surface hidden meaning/gloss/answer fields.
	let videoUrl: string | undefined;
	const attribution = decodeNonEmptyString(raw.attribution);
	const source = decodeNonEmptyString(raw.source);
	const reviewStatus = raw.reviewStatus;
	if (reviewStatus !== undefined && reviewStatus !== "OWNER_APPROVED" && reviewStatus !== "NEEDS_EXPERT_REVIEW") return undefined;
	let license: string | undefined;
	if (!raw.locked) {
		if (raw.videoUrl !== undefined) {
			videoUrl = managedMedia(raw.videoUrl, videoMediaPattern);
			if (!videoUrl) return undefined;
		}
		if (typeof raw.license === "string" && raw.license.trim()) {
			license = raw.license.trim();
		}
	}

	return {
		id: raw.id.toLowerCase(),
		topicId: raw.topicId.toLowerCase(),
		order: raw.order,
		title,
		type: raw.type,
		contentVersion: raw.contentVersion,
		locked: raw.locked,
		lockReason,
		unlock,
		availableExerciseTypes,
		progress,
		...(videoUrl ? { videoUrl } : {}),
		...(attribution ? { attribution } : {}),
		...(source ? { source } : {}),
		...(reviewStatus ? { reviewStatus } : {}),
		...(license ? { license } : {}),
	};
}

export function decodeTopicSentences(value: unknown): TopicSentencesData | undefined {
	const raw = record(value);
	if (!raw || !Array.isArray(raw.units)) return undefined;
	const summary = decodeSentenceSummary(raw.summary);
	if (!summary) return undefined;
	const units: SentenceUnitItem[] = [];
	const seenIds = new Set<string>();
	for (const entry of raw.units) {
		const decoded = decodeSentenceUnit(entry);
		if (!decoded || seenIds.has(decoded.id)) return undefined;
		seenIds.add(decoded.id);
		units.push(decoded);
	}
	if (summary.total !== units.length) return undefined;
	return { units, summary };
}

export function decodeSentenceExercise(value: unknown): SentenceExerciseData | undefined {
	const raw = record(value);
	if (!raw) return undefined;
	if (
		!isObjectId(raw.exerciseId) ||
		!isObjectId(raw.unitId) ||
		!isPositiveInt(raw.contentVersion) ||
		!isExerciseType(raw.type) ||
		!isIsoDate(raw.expiresAt)
	) {
		return undefined;
	}
	const videoUrl = managedMedia(raw.videoUrl, videoMediaPattern);
	if (!videoUrl) return undefined;
	if (!Array.isArray(raw.options)) return undefined;
	if (raw.type === "WATCH_AND_PICK_MEANING" && raw.options.length !== 4) return undefined;
	if (raw.type === "ARRANGE_SIGNS" && (raw.options.length < 1 || raw.options.length > 50)) return undefined;

	const options: SentenceExerciseOption[] = [];
	const seenIds = new Set<string>();
	for (const entry of raw.options) {
		const opt = record(entry);
		const text = decodeNonEmptyString(opt?.text);
		if (!opt || !text) return undefined;
		if (raw.type === "WATCH_AND_PICK_MEANING") {
			if (!isUuid(opt.id) || seenIds.has(opt.id)) return undefined;
			seenIds.add(opt.id);
			options.push({ id: opt.id, text });
		} else {
			if (!isObjectId(opt.id)) return undefined;
			const normalized = opt.id.toLowerCase();
			if (seenIds.has(normalized)) return undefined;
			seenIds.add(normalized);
			options.push({ id: normalized, text });
		}
	}

	return {
		exerciseId: raw.exerciseId.toLowerCase(),
		unitId: raw.unitId.toLowerCase(),
		contentVersion: raw.contentVersion,
		type: raw.type,
		videoUrl,
		options,
		expiresAt: raw.expiresAt,
	};
}

export function decodeSentenceAnswerVerdict(value: unknown): SentenceAnswerVerdict | undefined {
	const raw = record(value);
	if (!raw) return undefined;
	if (typeof raw.correct !== "boolean" || typeof raw.firstTry !== "boolean" || typeof raw.replayed !== "boolean") {
		return undefined;
	}
	const vietnameseMeaning = decodeNonEmptyString(raw.vietnameseMeaning);
	const signGloss = decodeNonEmptyString(raw.signGloss);
	if (raw.vietnameseMeaning !== undefined && !vietnameseMeaning) return undefined;
	if (raw.signGloss != null && typeof raw.signGloss !== "string") return undefined;
	return {
		correct: raw.correct,
		firstTry: raw.firstTry,
		replayed: raw.replayed,
		...(vietnameseMeaning ? { vietnameseMeaning } : {}),
		...(signGloss ? { signGloss } : {}),
	};
}

export function classifySentenceError(error: unknown): SentenceErrorInfo {
	if (error instanceof ApiError) {
		if (error.code === "SENTENCE_NOT_DUE")
			return {
				kind: "content_changed",
				message: "Câu này đã được ôn hoặc chưa đến hạn. Hãy làm mới danh sách.",
				retryable: true,
				reloadUnits: true,
			};
		const code = typeof error.code === "string" ? error.code : undefined;
		if (error.status === 403 && (code === "GUEST_TRIAL_EXPIRED" || code === "GUEST_DATA_EXPIRED")) {
			return {
				kind: "guest_expired",
				message: "Phiên dùng thử đã hết hạn. Hãy đăng ký hoặc đăng nhập để tiếp tục học câu.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "WORDS_REQUIRED") {
			return {
				kind: "locked_words",
				message: "Bài câu này chưa mở khóa. Bạn cần ghi nhớ ít nhất 80% số từ thành phần trong chủ đề.",
				retryable: false,
				reloadUnits: true,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "CONTENT_UNAVAILABLE") {
			return {
				kind: "content_unavailable",
				message: "Một số ký hiệu thành phần của bài câu này hiện tạm chưa khả dụng.",
				retryable: false,
				reloadUnits: true,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "INSUFFICIENT_DISTRACTORS") {
			return {
				kind: "insufficient_distractors",
				message: "Chủ đề hiện chưa đủ 4 câu khác nghĩa để tạo câu hỏi 4 lựa chọn.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "ORDER_NOT_APPROVED") {
			return {
				kind: "order_not_approved",
				message: "Bài sắp xếp ký hiệu chưa được duyệt cho câu này.",
				retryable: false,
				reloadUnits: true,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "CONTENT_CHANGED") {
			return {
				kind: "content_changed",
				message: "Nội dung bài câu vừa được cập nhật phiên bản mới. Đang tải lại danh sách mới nhất.",
				retryable: true,
				reloadUnits: true,
				restartExercise: true,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "EXERCISE_EXPIRED") {
			return {
				kind: "expired",
				message: "Lượt câu hỏi đã quá hạn 30 phút. Hãy tạo lượt mới để tiếp tục.",
				retryable: true,
				restartExercise: true,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "ANSWER_ALREADY_SUBMITTED") {
			return {
				kind: "already_submitted",
				message: "Lượt câu hỏi này đã được nộp trước đó. Hãy tạo lượt mới nếu bạn muốn làm lại.",
				retryable: false,
				restartExercise: true,
				status: error.status,
				code,
			};
		}
		if (error.status === 400 && (code === "INVALID_ID" || code === "INVALID_SENTENCE_INPUT" || code === "INVALID_SENTENCE_ANSWER")) {
			return {
				kind: "invalid_input",
				message: "Dữ liệu gửi lên không hợp lệ. Hãy kiểm tra lại lựa chọn và thử lại.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 404 && (code === "TOPIC_NOT_FOUND" || code === "SENTENCE_NOT_FOUND" || code === "EXERCISE_NOT_FOUND")) {
			return {
				kind: "not_found",
				message:
					code === "EXERCISE_NOT_FOUND"
						? "Không tìm thấy lượt câu hỏi này. Hãy tạo lượt mới để tiếp tục."
						: "Không tìm thấy chủ đề hoặc bài học câu này.",
				retryable: false,
				restartExercise: code === "EXERCISE_NOT_FOUND",
				status: error.status,
				code,
			};
		}
		if (error.status === 429 || code === "TOO_MANY_REQUESTS") {
			return {
				kind: "rate_limited",
				message: "Bạn thao tác hơi nhanh (giới hạn 30 lượt/phút). Hãy chờ vài giây rồi thử lại.",
				retryable: true,
				status: error.status,
				code,
			};
		}
		return {
			kind: "network",
			message: "Không kết nối được máy chủ bài học câu. Bạn có thể thử lại ngay.",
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
		message: "Mất kết nối mạng hoặc máy chủ tạm bận. Hãy thử lại.",
		retryable: true,
	};
}

export function topicSentencesHref(topicId: string): `/app/tu-dien/chu-de/${string}/cau` {
	return `/app/tu-dien/chu-de/${topicId.toLowerCase()}/cau`;
}

export function decodeSentenceReviewDue(
	value: unknown,
): TopicSentencesData | undefined {
	const raw = record(value);
	const summary = record(raw?.summary);
	if (
		!raw ||
		!Array.isArray(raw.units) ||
		raw.units.length > 100 ||
		!isNonNegativeInt(summary?.due) ||
		summary.due < raw.units.length
	)
		return undefined;
	const units = raw.units.map(decodeSentenceUnit);
	if (units.some((u) => !u || u.locked)) return undefined;
	const decoded = decodeTopicSentences({
		units: raw.units,
		summary: {
			total: units.length,
			unlocked: units.length,
			due: units.length,
			seen: units.filter((u) => u?.progress?.seen).length,
			meaningCorrect: units.filter((u) => u?.progress?.meaningCorrect).length,
		},
	});
	if (!decoded) return undefined;
	return {
		...decoded,
		totalDue: summary.due,
		...(isPositiveInt(raw.limit) ? { batchLimit: raw.limit } : {}),
	};
}
export function fetchSentenceReviewDue(
	request: SessionRequest,
	topicId?: string,
	signal?: AbortSignal,
): Promise<TopicSentencesData> {
	return request(
		`/api/v1/learning/sentences/review-due${topicId ? `?topicId=${topicId}` : ""}`,
		decodeSentenceReviewDue,
		{ signal },
	);
}
export const sentenceReviewHref = "/app/tu-dien/on-tap/cau";

function validAssignmentId(value?: string): string | undefined {
	return value && isObjectId(value) ? value.toLowerCase() : undefined;
}

export function fetchTopicSentences(
	request: SessionRequest,
	topicId: string,
	signal?: AbortSignal,
	assignmentId?: string,
): Promise<TopicSentencesData> {
	const aid = validAssignmentId(assignmentId);
	const qs = aid ? `?assignmentId=${aid}` : "";
	return request(`/api/v1/learning/topics/${topicId}/sentences${qs}`, decodeTopicSentences, { signal });
}

function decodeCameraSentenceWord(value: unknown): CameraSentenceWord | undefined {
	const raw = record(value);
	if (!raw || !isObjectId(raw.entryId)) return undefined;
	const word = decodeNonEmptyString(raw.word);
	if (!word) return undefined;
	const topicId = isObjectId(raw.topicId) ? raw.topicId.toLowerCase() : undefined;
	const videoPath = managedMedia(raw.videoUrl, videoMediaPattern);
	const posterPath = managedMedia(raw.thumbnailUrl, picture);
	const signTemplate = raw.signTemplate != null ? decodeSignTemplate(raw.signTemplate) : null;
	return {
		entryId: raw.entryId.toLowerCase(),
		...(topicId ? { topicId } : {}),
		word,
		...(typeof raw.cameraExempt === "boolean" ? { cameraExempt: raw.cameraExempt } : {}),
		...(videoPath ? { videoPath } : {}),
		...(posterPath ? { posterPath } : {}),
		signTemplate,
	};
}

export function decodeCameraSentenceUnit(
	value: unknown,
	options?: { allowCompact?: boolean; fallbackTopicId?: string },
): CameraSentenceUnitItem | undefined {
	const raw = record(value);
	if (!raw) return undefined;
	const fullBase = decodeSentenceUnit(raw);
	let base: SentenceUnitItem | undefined = fullBase;
	if (!base) {
		if (!options?.allowCompact) return undefined;
		if (!isObjectId(raw.id) || !isPositiveInt(raw.contentVersion)) return undefined;
		const resolvedTopicId = isObjectId(raw.topicId)
			? raw.topicId.toLowerCase()
			: options.fallbackTopicId && isObjectId(options.fallbackTopicId)
				? options.fallbackTopicId.toLowerCase()
				: undefined;
		if (!resolvedTopicId) return undefined;
		const meaning = decodeNonEmptyString(raw.vietnameseMeaning);
		const title = decodeNonEmptyString(raw.title) ?? meaning;
		if (!title) return undefined;
		const videoUrl = raw.videoUrl !== undefined ? managedMedia(raw.videoUrl, videoMediaPattern) : undefined;
		base = {
			id: raw.id.toLowerCase(),
			topicId: resolvedTopicId,
			order: isPositiveInt(raw.order) ? raw.order : 1,
			title,
			type: isUnitType(raw.type) ? raw.type : "SENTENCE",
			contentVersion: raw.contentVersion,
			locked: raw.locked === true,
			lockReason: raw.locked === true && isLockReason(raw.lockReason) ? raw.lockReason : null,
			unlock: decodeUnlockInfo(raw.unlock) ?? { required: 0, remembered: 0, threshold: 0 },
			availableExerciseTypes: [],
			progress: decodeProgressInfo(raw.progress) ?? null,
			...(videoUrl ? { videoUrl } : {}),
			...(raw.reviewStatus === "OWNER_APPROVED" || raw.reviewStatus === "NEEDS_EXPERT_REVIEW"
				? { reviewStatus: raw.reviewStatus }
				: {}),
		};
	}

	const orderApproved = typeof raw.orderApproved === "boolean" ? raw.orderApproved : true;
	const orderReviewStatus = decodeNonEmptyString(raw.orderReviewStatus);
	if (base.locked) {
		return {
			...base,
			...(orderReviewStatus ? { orderReviewStatus } : {}),
			orderApproved,
			progressAttempts: 0,
			words: [],
		};
	}

	const vietnameseMeaning = decodeNonEmptyString(raw.vietnameseMeaning);
	const progressAttempts = isNonNegativeInt(raw.progressAttempts)
		? raw.progressAttempts
		: (base.progress?.attempts ?? 0);
	if (!Array.isArray(raw.words)) return undefined;
	const words: CameraSentenceWord[] = [];
	for (const entry of raw.words) {
		const decoded = decodeCameraSentenceWord(entry);
		if (!decoded) return undefined;
		words.push(decoded);
	}
	return {
		...base,
		...(orderReviewStatus ? { orderReviewStatus } : {}),
		orderApproved,
		...(vietnameseMeaning ? { vietnameseMeaning } : {}),
		progressAttempts,
		words,
	};
}

export function decodeCameraTopicSentences(value: unknown): CameraTopicSentencesData | undefined {
	const raw = record(value);
	if (!raw || !Array.isArray(raw.units)) return undefined;
	const summary = decodeSentenceSummary(raw.summary);
	if (!summary) return undefined;
	const units: CameraSentenceUnitItem[] = [];
	const seenIds = new Set<string>();
	for (const entry of raw.units) {
		const decoded = decodeCameraSentenceUnit(entry);
		if (!decoded || seenIds.has(decoded.id)) return undefined;
		seenIds.add(decoded.id);
		units.push(decoded);
	}
	if (summary.total !== units.length) return undefined;
	return { units, summary };
}

export function decodeCameraSentenceReviewDue(value: unknown): CameraTopicSentencesData | undefined {
	const raw = record(value);
	const summary = record(raw?.summary);
	if (
		!raw ||
		!Array.isArray(raw.units) ||
		raw.units.length > 100 ||
		!isNonNegativeInt(summary?.due) ||
		summary.due < raw.units.length
	) {
		return undefined;
	}
	const units: CameraSentenceUnitItem[] = [];
	const seenIds = new Set<string>();
	for (const entry of raw.units) {
		const decoded = decodeCameraSentenceUnit(entry);
		if (!decoded || decoded.locked || seenIds.has(decoded.id)) return undefined;
		seenIds.add(decoded.id);
		units.push(decoded);
	}
	return {
		units,
		summary: {
			total: units.length,
			unlocked: units.length,
			due: units.length,
			seen: units.filter((u) => u.progress?.seen).length,
			meaningCorrect: units.filter((u) => u.progress?.meaningCorrect).length,
		},
		totalDue: summary.due,
		...(isPositiveInt(raw.limit) ? { batchLimit: raw.limit } : {}),
	};
}

export function decodeSentenceCameraReviewResult(value: unknown): SentenceCameraReviewResult | undefined {
	const raw = record(value);
	if (!raw || !isObjectId(raw.unitId) || !isPositiveInt(raw.contentVersion)) return undefined;
	if (
		typeof raw.correct !== "boolean" ||
		typeof raw.cameraPass !== "boolean" ||
		typeof raw.score !== "number" ||
		!Number.isFinite(raw.score) ||
		typeof raw.selfCheck !== "boolean" ||
		typeof raw.stage !== "string" ||
		!isNonNegativeInt(raw.progressAttempts)
	) {
		return undefined;
	}
	if (raw.nextReviewAt !== null && raw.nextReviewAt !== undefined && !isIsoDate(raw.nextReviewAt)) {
		return undefined;
	}
	return {
		unitId: raw.unitId.toLowerCase(),
		contentVersion: raw.contentVersion,
		correct: raw.correct,
		cameraPass: raw.cameraPass,
		score: raw.score,
		selfCheck: raw.selfCheck,
		stage: raw.stage,
		...(isNonNegativeInt(raw.reviewStep) ? { reviewStep: raw.reviewStep } : {}),
		nextReviewAt: typeof raw.nextReviewAt === "string" ? raw.nextReviewAt : null,
		progressAttempts: raw.progressAttempts,
		replayed: raw.replayed === true,
		applied: raw.applied !== false,
	};
}

export function fetchTopicCameraSentences(
	request: SessionRequest,
	topicId: string,
	signal?: AbortSignal,
	assignmentId?: string,
): Promise<CameraTopicSentencesData> {
	const aid = validAssignmentId(assignmentId);
	const qs = aid ? `?assignmentId=${aid}` : "";
	return request(`/api/v1/learning/topics/${topicId.toLowerCase()}/sentences/camera${qs}`, decodeCameraTopicSentences, {
		signal,
	});
}

export function fetchCameraSentenceReviewDue(
	request: SessionRequest,
	topicId?: string,
	signal?: AbortSignal,
	limit = 30,
): Promise<CameraTopicSentencesData> {
	const params = new URLSearchParams({ limit: String(Math.max(1, Math.min(100, Math.trunc(limit)))) });
	if (topicId && isObjectId(topicId)) params.set("topicId", topicId.toLowerCase());
	return request(`/api/v1/learning/sentences/camera-review-due?${params.toString()}`, decodeCameraSentenceReviewDue, {
		signal,
	});
}

export function submitSentenceCameraReview(
	request: SessionRequest,
	unitId: string,
	payload: SentenceCameraReviewPayload,
	signal?: AbortSignal,
): Promise<SentenceCameraReviewResult> {
	if (!isObjectId(unitId) || !isValidAttemptId(payload.attemptId) || payload.words.length === 0) {
		return Promise.reject(new ApiError(400, "INVALID_SENTENCE_INPUT"));
	}
	const quizId = payload.quizId && isObjectId(payload.quizId) ? payload.quizId.toLowerCase() : undefined;
	const assignmentId = validAssignmentId(payload.assignmentId);
	const body: Record<string, unknown> = {
		attemptId: payload.attemptId,
		contentVersion: payload.contentVersion,
		progressAttempts: payload.progressAttempts,
		mode: payload.mode,
		...(quizId ? { quizId } : {}),
		...(assignmentId ? { assignmentId } : {}),
		words: payload.words.map((word) =>
			word.source === "CAMERA"
				? {
						entryId: word.entryId.toLowerCase(),
						source: "CAMERA",
						outcome: word.outcome,
						cameraAttemptId: word.cameraAttemptId,
					}
				: {
						entryId: word.entryId.toLowerCase(),
						source: "SELF_CHECK",
						outcome: word.outcome,
						bypassReason: word.bypassReason,
					},
		),
	};
	return request(`/api/v1/learning/sentences/${unitId.toLowerCase()}/camera-review`, decodeSentenceCameraReviewResult, {
		method: "POST",
		body,
		signal,
	});
}

export function fetchTopicSentenceSummary(
	request: SessionRequest,
	topicId: string,
	signal?: AbortSignal,
): Promise<SentenceUnitSummary> {
	return request(`/api/v1/learning/topics/${topicId}/sentences/summary`, decodeSentenceSummary, { signal });
}

export function startSentenceExercise(
	request: SessionRequest,
	unitId: string,
	type: SentenceExerciseType,
	signal?: AbortSignal,
	review = false,
	assignmentId?: string,
): Promise<SentenceExerciseData> {
	const aid = validAssignmentId(assignmentId);
	return request(
		`/api/v1/learning/sentences/${unitId}/exercises`,
		decodeSentenceExercise,
		{
			method: "POST",
			body: {
				type,
				...(review ? { mode: "REVIEW" } : {}),
				...(aid ? { assignmentId: aid } : {}),
			},
			signal,
		},
	);
}

export function submitSentenceAnswer(
	request: SessionRequest,
	unitId: string,
	payload: SentenceAnswerPayload,
	signal?: AbortSignal,
	assignmentId?: string,
): Promise<SentenceAnswerVerdict> {
	const aid = validAssignmentId(assignmentId);
	const body =
		"choiceId" in payload
			? { exerciseId: payload.exerciseId, choiceId: payload.choiceId, ...(aid ? { assignmentId: aid } : {}) }
			: { exerciseId: payload.exerciseId, entryIds: [...payload.entryIds], ...(aid ? { assignmentId: aid } : {}) };
	return request(`/api/v1/learning/sentences/${unitId}/answer`, decodeSentenceAnswerVerdict, {
		method: "POST",
		body,
		signal,
	});
}

/** Pure helpers for UI state and keyboard/accessibility interactions. */

export function remainingWordsToUnlock(unlock: SentenceUnlockInfo): number {
	return Math.max(0, unlock.threshold - unlock.remembered);
}

export function isFirstTryCorrectVerdict(verdict: Pick<SentenceAnswerVerdict, "correct" | "firstTry">): boolean {
	return verdict.correct && verdict.firstTry;
}

export function pickInitialSentenceUnitId(units: readonly SentenceUnitItem[]): string | undefined {
	if (units.length === 0) return undefined;
	const firstTodo = units.find((u) => !u.locked && !u.progress?.meaningCorrect);
	if (firstTodo) return firstTodo.id;
	const firstUnlocked = units.find((u) => !u.locked);
	if (firstUnlocked) return firstUnlocked.id;
	return units[0].id;
}

export function findNextUnlockedUnitId(
	units: readonly SentenceUnitItem[],
	currentId: string,
): string | undefined {
	const idx = units.findIndex((u) => u.id === currentId);
	if (idx < 0) return undefined;
	for (let i = idx + 1; i < units.length; i++) {
		if (!units[i].locked) return units[i].id;
	}
	return undefined;
}

/** Selects up to `maxCount` unlocked sentence units supporting WATCH_AND_PICK_MEANING, prioritizing unmastered sentences first. */
export function pickPracticeSentenceUnits(
	units: readonly SentenceUnitItem[],
	maxCount = 5,
): SentenceUnitItem[] {
	const eligible = units.filter(
		(u) => !u.locked && u.availableExerciseTypes.includes("WATCH_AND_PICK_MEANING"),
	);
	if (eligible.length === 0 || maxCount <= 0) return [];
	const unmastered = eligible.filter((u) => !u.progress?.meaningCorrect);
	const mastered = eligible.filter((u) => u.progress?.meaningCorrect);
	return [...unmastered, ...mastered].slice(0, maxCount);
}

export function isExerciseExpired(exercise: Pick<SentenceExerciseData, "expiresAt">, nowMs = Date.now()): boolean {
	const expiry = Date.parse(exercise.expiresAt);
	return !Number.isFinite(expiry) || expiry <= nowMs;
}

export function moveArrangedItem(items: readonly string[], index: number, delta: -1 | 1): string[] {
	const target = index + delta;
	if (index < 0 || index >= items.length || target < 0 || target >= items.length) {
		return [...items];
	}
	const copy = [...items];
	const [moved] = copy.splice(index, 1);
	copy.splice(target, 0, moved);
	return copy;
}

export function isCompleteArrangement(
	selectedIds: readonly string[],
	options: readonly SentenceExerciseOption[],
): boolean {
	if (selectedIds.length !== options.length || options.length === 0) return false;
	const expected = new Set(options.map((opt) => opt.id));
	const seen = new Set<string>();
	for (const id of selectedIds) {
		if (!expected.has(id) || seen.has(id)) return false;
		seen.add(id);
	}
	return seen.size === expected.size;
}

export const SENTENCE_UNIT_TYPE_LABELS: Record<SentenceUnitType, string> = {
	PHRASE: "Cụm ký hiệu",
	SENTENCE: "Câu",
	DIALOGUE: "Hội thoại",
};

export const SENTENCE_EXERCISE_TYPE_LABELS: Record<SentenceExerciseType, string> = {
	WATCH_AND_PICK_MEANING: "Xem video · Chọn nghĩa",
	ARRANGE_SIGNS: "Sắp xếp ký hiệu",
};

const SENTENCE_SESSION_TTL_MS = 30 * 60 * 1000;
const SENTENCE_SESSION_PREFIX = "signvoice:sentence-review-session:";

export type SentenceSessionVerdictEntry = {
	exerciseId: string;
	verdict: SentenceAnswerVerdict;
};

export type SentenceReviewSessionSnapshot = {
	savedAt: number;
	activeUnitId?: string;
	showCompletion?: boolean;
	tally: { answered: number; correct: number; firstTryCorrect: number };
	verdictsByUnit: Record<string, SentenceSessionVerdictEntry>;
	submittedExerciseIds: string[];
};

export function sentenceSessionStorageKey(scope: {
	accountKey?: string;
	topicId?: string;
	reviewOnly: boolean;
	fromTodayReview?: boolean;
}): string {
	return `${SENTENCE_SESSION_PREFIX}${scope.accountKey || "default"}:${scope.reviewOnly ? "review" : "learn"}:${scope.fromTodayReview ? "today" : "direct"}:${scope.topicId || "all"}`;
}

/** Preserves previously revealed meaning/gloss when a retry returns an idempotent replay receipt. */
export function mergeReplayedVerdict(
	incoming: SentenceAnswerVerdict,
	previous?: SentenceAnswerVerdict,
): SentenceAnswerVerdict {
	if (!incoming.replayed || !previous) return incoming;
	return {
		...incoming,
		...(incoming.vietnameseMeaning
			? {}
			: previous.vietnameseMeaning
				? { vietnameseMeaning: previous.vietnameseMeaning }
				: {}),
		...(incoming.signGloss
			? {}
			: previous.signGloss
				? { signGloss: previous.signGloss }
				: {}),
	};
}

export function readSentenceSessionSnapshot(
	key: string,
	nowMs = Date.now(),
	storage?: Pick<Storage, "getItem" | "removeItem">,
): SentenceReviewSessionSnapshot | undefined {
	try {
		const target = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
		const rawText = target?.getItem(key);
		if (!rawText) return undefined;
		const parsed = record(JSON.parse(rawText));
		if (!parsed || typeof parsed.savedAt !== "number" || nowMs - parsed.savedAt > SENTENCE_SESSION_TTL_MS) {
			target?.removeItem(key);
			return undefined;
		}
		const rawTally = record(parsed.tally);
		if (
			!rawTally ||
			!isNonNegativeInt(rawTally.answered) ||
			!isNonNegativeInt(rawTally.correct) ||
			!isNonNegativeInt(rawTally.firstTryCorrect)
		) {
			return undefined;
		}
		const verdictsByUnit: Record<string, SentenceSessionVerdictEntry> = {};
		const rawVerdicts = record(parsed.verdictsByUnit);
		if (rawVerdicts) {
			for (const [unitId, entry] of Object.entries(rawVerdicts)) {
				const rawEntry = record(entry);
				const decodedVerdict = decodeSentenceAnswerVerdict(rawEntry?.verdict);
				if (isObjectId(unitId) && isObjectId(rawEntry?.exerciseId) && decodedVerdict) {
					verdictsByUnit[unitId.toLowerCase()] = {
						exerciseId: rawEntry.exerciseId.toLowerCase(),
						verdict: decodedVerdict,
					};
				}
			}
		}
		const submittedExerciseIds = Array.isArray(parsed.submittedExerciseIds)
			? parsed.submittedExerciseIds
					.filter((id): id is string => isObjectId(id))
					.map((id) => id.toLowerCase())
			: [];
		return {
			savedAt: parsed.savedAt,
			...(isObjectId(parsed.activeUnitId) ? { activeUnitId: parsed.activeUnitId.toLowerCase() } : {}),
			...(typeof parsed.showCompletion === "boolean" ? { showCompletion: parsed.showCompletion } : {}),
			tally: {
				answered: rawTally.answered,
				correct: rawTally.correct,
				firstTryCorrect: rawTally.firstTryCorrect,
			},
			verdictsByUnit,
			submittedExerciseIds: [...new Set(submittedExerciseIds)],
		};
	} catch {
		return undefined;
	}
}

export function writeSentenceSessionSnapshot(
	key: string,
	snapshot: SentenceReviewSessionSnapshot,
	storage?: Pick<Storage, "setItem">,
): void {
	try {
		const target = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
		target?.setItem(key, JSON.stringify(snapshot));
	} catch {
		// Ignore unavailable/full sessionStorage.
	}
}

export function clearSentenceSessionSnapshot(
	key: string,
	storage?: Pick<Storage, "removeItem">,
): void {
	try {
		const target = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
		target?.removeItem(key);
	} catch {
		// Ignore unavailable sessionStorage.
	}
}
