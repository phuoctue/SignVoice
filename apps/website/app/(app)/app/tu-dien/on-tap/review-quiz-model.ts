import {decodeLearningMeaningEn, type MeaningEn} from "@signvoice/api-client/dictionary-meaning";
import { managedMedia, picture } from "@signvoice/api-client/featured";
import { ApiError } from "../../../../../lib/app-session.ts";
import { sessionExpired } from "../../../../../lib/auth-rules.ts";
import { type ReviewCopy, serverText, viCopy } from "../../../../../lib/i18n/learning-review.ts";
import { record } from "../../../../../lib/auth-session.ts";
import { type AnswerMask, type AnswerMaskKind, usableDefinition } from "../../../../../lib/learning-text.ts";
import { decodeSignTemplate, type SignTemplateRef } from "../../../../../lib/camera-practice-api.ts";
import {
	type CameraSentenceUnitItem,
	decodeCameraSentenceUnit,
	decodeSentenceCameraReviewResult,
	type SentenceCameraReviewResult,
} from "../../../../../lib/sentence-api.ts";
import { isObjectId, videoMediaPattern } from "../library.ts";

export type QuizFormat = "CAMERA" | "VIDEO_CHOICE" | "VIDEO_RECALL";
export type QuizKind = QuizFormat;
export type QuizStatus = "DRAFT" | "COMPLETED" | "ABANDONED";
export type RecallMatch = "EXACT" | "CLOSE" | "DIFFERENT" | "SKIPPED";
export type RecallAssessment = "SAME_MEANING" | "REVIEW";

export const REVIEW_LADDER_DAYS = [1, 3, 7, 14, 30] as const;
export const MAX_QUIZ_QUESTIONS = 20;

export type QuizOption = {
	value: string;
	label: string;
	answerMasked: boolean;
	answerMaskKind: AnswerMaskKind | null;
	videoPath?: string;
	posterPath?: string;
};

export type QuizRecallResponse = {
	entryId: string;
	answer: string;
	usedHint: boolean;
	match: RecallMatch;
	assessment: RecallAssessment | null;
	correctAnswer: string;
	definition: string;
	meaningEn?: MeaningEn;
	usageExample: string;
};

export type QuizQuestion = {
	type?: "WORD" | "SENTENCE";
	entryId: string;
	unitId?: string;
	topicId?: string;
	studyPage?: number;
	word?: string;
	aliases?: string[];
	meaningEn?: MeaningEn;
	definition?: string;
	recognizedLabel?: string;
	signTemplate?: SignTemplateRef | null;
	cameraExempt?: boolean;
	captured?: boolean;
	capturedAt?: string | null;
	selfCheck?: boolean;
	correct?: boolean | null;
	bypassReason?: string | null;
	sentence?: CameraSentenceUnitItem;
	sentenceResult?: SentenceCameraReviewResult | null;
	prompt: string;
	videoPath?: string;
	posterPath?: string;
	imagePaths: string[];
	answerMasked: boolean;
	answerMaskKind: AnswerMaskKind | null;
	options?: QuizOption[];
	hint: string | null;
	response: QuizRecallResponse | null;
	mediaUnavailable?: boolean;
};

export type QuizResultItem = {
	type?: "WORD" | "SENTENCE";
	entryId: string;
	unitId?: string;
	topicId?: string;
	studyPage?: number;
	word: string;
	selectedAnswer: string;
	correctAnswer: string;
	matchStatus?: RecallMatch;
	usedHint?: boolean;
	selfAssessment?: RecallAssessment | null;
	definition: string;
	meaningEn?: MeaningEn;
	usageExample: string;
	score: number;
	feedback: string;
	stage: "REMEMBERED" | "REVIEW";
	applied: boolean;
	cameraRequired?: boolean;
	cameraPass?: boolean;
	selfCheck?: boolean;
	correct?: boolean;
	sentenceResult?: SentenceCameraReviewResult | null;
	reviewStep?: number;
	nextReviewAt?: string | null;
};

export type QuizResultSummary = {
	independent: number;
	assisted: number;
	review: number;
};

export type QuizResult = {
	source: string;
	score: number;
	total: number;
	feedback: string;
	summary?: QuizResultSummary;
	items: QuizResultItem[];
};

export type ReviewQuizData = {
	id: string;
	topicId?: string;
	collectionId?: string;
	collectionName?: string;
	status: QuizStatus;
	kind: QuizKind;
	answers: string[];
	questions: QuizQuestion[];
	result: QuizResult | null;
	libraryChanged: boolean;
	grading: boolean;
	createdAt: string;
};

export type DueTopicSummary = {
	id: string;
	name: string;
	total: number;
	learning: number;
	remembered: number;
	review: number;
};

export type DueOverview = {
	items: DueTopicSummary[];
	summary: {
		total: number;
		learning: number;
		remembered: number;
		review: number;
	};
	page: number;
	pages: number;
	total: number;
};

function safeCount(value: unknown): number {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function safeNumber(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function safeText(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function decodeRecallMatch(value: unknown): RecallMatch | undefined {
	if (value === "EXACT" || value === "CLOSE" || value === "DIFFERENT" || value === "SKIPPED") {
		return value;
	}
	return undefined;
}

function decodeRecallAssessment(value: unknown): RecallAssessment | null {
	if (value === "SAME_MEANING" || value === "REVIEW") return value;
	return null;
}

function decodeOption(value: unknown): QuizOption | undefined {
	const item = record(value);
	if (!item || typeof item.value !== "string" || !item.value || typeof item.label !== "string" || !item.label) {
		return undefined;
	}
	const videoPath = managedMedia(item.videoUrl, videoMediaPattern);
	const posterPath = managedMedia(item.thumbnailUrl, picture);
	return {
		value: item.value,
		label: item.label,
		...decodeMask(item),
		...(videoPath ? { videoPath } : {}),
		...(posterPath ? { posterPath } : {}),
	};
}

function decodeRecallResponse(value: unknown): QuizRecallResponse | null {
	const item = record(value);
	if (!item) return null;
	const match = decodeRecallMatch(item.match);
	if (!match || typeof item.entryId !== "string" || !item.entryId) return null;
	return {
		entryId: item.entryId.toLowerCase(),
		answer: safeText(item.answer),
		usedHint: item.usedHint === true,
		match,
		assessment: decodeRecallAssessment(item.assessment),
		correctAnswer: safeText(item.correctAnswer),
		definition: safeText(item.definition),
		meaningEn: decodeLearningMeaningEn(item.meaningEn),
		usageExample: safeText(item.usageExample),
	};
}

function decodeQuestion(value: unknown): QuizQuestion | undefined {
	const item = record(value);
	if (!item) return undefined;
	if (item.type === "SENTENCE") {
		if (!isObjectId(item.unitId)) return undefined;
		const topicId = isObjectId(item.topicId) ? item.topicId.toLowerCase() : undefined;
		const sentence = decodeCameraSentenceUnit(item.sentence, {
			allowCompact: true,
			fallbackTopicId: topicId,
		});
		if (!sentence) return undefined;
		const unitId = item.unitId.toLowerCase();
		const sentenceResult = item.result ? (decodeSentenceCameraReviewResult(item.result) ?? null) : null;
		return {
			type: "SENTENCE",
			entryId: unitId,
			unitId,
			topicId: topicId ?? sentence.topicId,
			word: sentence.vietnameseMeaning || sentence.title,
			sentence,
			captured: item.captured === true,
			capturedAt: typeof item.capturedAt === "string" ? item.capturedAt : null,
			sentenceResult,
			prompt: sentence.vietnameseMeaning || sentence.title,
			imagePaths: [],
			answerMasked: false,
			answerMaskKind: null,
			hint: null,
			response: null,
		};
	}
	if (!isObjectId(item.entryId)) return undefined;
	const videoPath = managedMedia(item.videoUrl, videoMediaPattern);
	const posterPath = managedMedia(item.thumbnailUrl, picture);
	const imagePaths = Array.isArray(item.imageUrls)
		? item.imageUrls.flatMap((img: unknown) => managedMedia(img, picture) ?? [])
		: [];
	let options: QuizOption[] | undefined;
	if (Array.isArray(item.options)) {
		options = [];
		for (const rawOption of item.options) {
			const decoded = decodeOption(rawOption);
			if (!decoded) return undefined;
			options.push(decoded);
		}
	}
	const studyPage =
		typeof item.studyPage === "number" && Number.isSafeInteger(item.studyPage) && item.studyPage >= 1
			? item.studyPage
			: undefined;
	const word = typeof item.word === "string" && item.word.trim() ? item.word.trim() : undefined;
	const aliases = Array.isArray(item.aliases)
		? item.aliases.filter((a): a is string => typeof a === "string" && a.trim().length > 0)
		: undefined;
	const definition = typeof item.definition === "string" && item.definition.trim() ? item.definition.trim() : undefined;
	const recognizedLabel = typeof item.recognizedLabel === "string" ? item.recognizedLabel : undefined;
	const signTemplate = item.signTemplate !== undefined ? decodeSignTemplate(item.signTemplate) : undefined;
	const captured = typeof item.captured === "boolean" ? item.captured : undefined;
	const capturedAt =
		typeof item.capturedAt === "string" ? item.capturedAt : item.capturedAt === null ? null : undefined;
	const selfCheck = typeof item.selfCheck === "boolean" ? item.selfCheck : undefined;
	const correct = typeof item.correct === "boolean" ? item.correct : item.correct === null ? null : undefined;
	const bypassReason =
		typeof item.bypassReason === "string" ? item.bypassReason : item.bypassReason === null ? null : undefined;
	return {
		...(item.type === "WORD" ? { type: "WORD" as const } : {}),
		entryId: item.entryId.toLowerCase(),
		...(isObjectId(item.topicId) ? { topicId: item.topicId.toLowerCase() } : {}),
		...(studyPage ? { studyPage } : {}),
		...(word ? { word } : {}),
		...(aliases?.length ? { aliases } : {}),
		...(item.meaningEn ? { meaningEn: decodeLearningMeaningEn(item.meaningEn) } : {}),
		...(definition ? { definition } : {}),
		...(recognizedLabel !== undefined ? { recognizedLabel } : {}),
		...(signTemplate !== undefined ? { signTemplate } : {}),
		...(typeof item.cameraExempt === "boolean" ? { cameraExempt: item.cameraExempt } : {}),
		...(captured !== undefined ? { captured } : {}),
		...(capturedAt !== undefined ? { capturedAt } : {}),
		...(selfCheck !== undefined ? { selfCheck } : {}),
		...(correct !== undefined ? { correct } : {}),
		...(bypassReason !== undefined ? { bypassReason } : {}),
		prompt: safeText(item.prompt) || "Ký hiệu này có nghĩa là gì?",
		...(videoPath ? { videoPath } : {}),
		...(posterPath ? { posterPath } : {}),
		imagePaths,
		...decodeMask(item),
		...(options ? { options } : {}),
		hint: typeof item.hint === "string" && item.hint.trim() ? item.hint.trim() : null,
		response: decodeRecallResponse(item.response),
		...(item.mediaUnavailable === true ? { mediaUnavailable: true } : {}),
	};
}

function decodeResultItem(value: unknown): QuizResultItem | undefined {
	const item = record(value);
	if (!item) return undefined;
	const isSentence = item.type === "SENTENCE" && isObjectId(item.unitId);
	const resolvedEntryId = isSentence
		? (item.unitId as string).toLowerCase()
		: isObjectId(item.entryId)
			? item.entryId.toLowerCase()
			: undefined;
	if (!resolvedEntryId) return undefined;
	if (!isSentence && typeof item.word !== "string") return undefined;
	const matchStatus = decodeRecallMatch(item.matchStatus);
	const studyPage =
		typeof item.studyPage === "number" && Number.isSafeInteger(item.studyPage) && item.studyPage >= 1
			? item.studyPage
			: undefined;
	const sentenceResult = item.sentenceResult ? (decodeSentenceCameraReviewResult(item.sentenceResult) ?? null) : null;
	const word = typeof item.word === "string" ? item.word : "";
	return {
		...(isSentence ? { type: "SENTENCE" as const, unitId: resolvedEntryId } : {}),
		entryId: resolvedEntryId,
		...(isObjectId(item.topicId) ? { topicId: item.topicId.toLowerCase() } : {}),
		...(studyPage ? { studyPage } : {}),
		word,
		selectedAnswer: safeText(item.selectedAnswer || item.recognizedLabel),
		correctAnswer: safeText(item.correctAnswer) || word,
		...(matchStatus ? { matchStatus } : {}),
		...(typeof item.usedHint === "boolean" ? { usedHint: item.usedHint } : {}),
		...(item.selfAssessment !== undefined ? { selfAssessment: decodeRecallAssessment(item.selfAssessment) } : {}),
		definition: safeText(item.definition),
		meaningEn: decodeLearningMeaningEn(item.meaningEn),
		usageExample: safeText(item.usageExample),
		score: safeNumber(item.score),
		feedback: safeText(item.feedback),
		stage: item.stage === "REMEMBERED" ? "REMEMBERED" : "REVIEW",
		applied: item.applied !== false,
		...(item.cameraRequired === true ? { cameraRequired: true } : {}),
		...(typeof item.cameraPass === "boolean" ? { cameraPass: item.cameraPass } : {}),
		...(typeof item.selfCheck === "boolean" ? { selfCheck: item.selfCheck } : {}),
		...(typeof item.correct === "boolean" ? { correct: item.correct } : {}),
		...(sentenceResult ? { sentenceResult } : {}),
		...(typeof item.reviewStep === "number" && Number.isFinite(item.reviewStep) ? { reviewStep: item.reviewStep } : {}),
		...(item.nextReviewAt !== undefined
			? { nextReviewAt: typeof item.nextReviewAt === "string" ? item.nextReviewAt : null }
			: {}),
	};
}

function decodeResult(value: unknown): QuizResult | null {
	const item = record(value);
	if (!item || !Array.isArray(item.items)) return null;
	const items: QuizResultItem[] = [];
	for (const raw of item.items) {
		const decoded = decodeResultItem(raw);
		if (!decoded) return null;
		items.push(decoded);
	}
	const rawSummary = record(item.summary);
	const summary = rawSummary
		? {
				independent: safeCount(rawSummary.independent),
				assisted: safeCount(rawSummary.assisted),
				review: safeCount(rawSummary.review),
			}
		: undefined;
	return {
		source: safeText(item.source),
		score: safeNumber(item.score),
		total: safeCount(item.total) || items.length,
		feedback: safeText(item.feedback),
		...(summary ? { summary } : {}),
		items,
	};
}

export function decodeReviewQuiz(value: unknown): ReviewQuizData | undefined {
	const data = record(value);
	if (!data || !isObjectId(data._id) || !Array.isArray(data.questions)) return undefined;
	const status =
		data.status === "DRAFT" || data.status === "COMPLETED" || data.status === "ABANDONED" ? data.status : undefined;
	const kind =
		data.kind === "VIDEO_CHOICE" || data.kind === "VIDEO_RECALL" || data.kind === "CAMERA" ? data.kind : undefined;
	if (!status || !kind) return undefined;
	const questions: QuizQuestion[] = [];
	for (const raw of data.questions) {
		const decoded = decodeQuestion(raw);
		if (!decoded) return undefined;
		questions.push(decoded);
	}
	const rawAnswers = Array.isArray(data.answers) ? data.answers : [];
	const answers = questions.map((_, index) => safeText(rawAnswers[index]));
	const result = data.result ? decodeResult(data.result) : null;
	if (status === "COMPLETED" && !result) return undefined;
	return {
		id: data._id.toLowerCase(),
		...(isObjectId(data.topicId) ? { topicId: data.topicId.toLowerCase() } : {}),
		...(isObjectId(data.collectionId) ? { collectionId: data.collectionId.toLowerCase() } : {}),
		...(typeof data.collectionName === "string" ? { collectionName: data.collectionName } : {}),
		status,
		kind,
		answers,
		questions,
		result,
		libraryChanged: data.libraryChanged === true,
		grading: data.grading === true,
		createdAt: safeText(data.createdAt),
	};
}

export function decodeDueOverview(value: unknown): DueOverview | undefined {
	const data = record(value);
	if (!data || !Array.isArray(data.items)) return undefined;
	const items: DueTopicSummary[] = [];
	for (const raw of data.items) {
		const row = record(raw);
		const topic = record(row?.topic);
		const summary = record(row?.summary);
		if (!topic || !isObjectId(topic._id) || typeof topic.name !== "string") continue;
		items.push({
			id: topic._id.toLowerCase(),
			name: topic.name,
			total: safeCount(summary?.total),
			learning: safeCount(summary?.learning),
			remembered: safeCount(summary?.remembered),
			review: safeCount(summary?.review),
		});
	}
	if (data.items.length > 0 && items.length === 0) return undefined;
	const rootSummary = record(data.summary);
	const page = record(data.pagination);
	return {
		items,
		summary: {
			total: safeCount(rootSummary?.total),
			learning: safeCount(rootSummary?.learning),
			remembered: safeCount(rootSummary?.remembered),
			review: safeCount(rootSummary?.review),
		},
		page: safeCount(page?.page) || 1,
		pages: safeCount(page?.pages) || 1,
		total: safeCount(page?.total),
	};
}

export function decodeTopicReviewSummary(value: unknown): {
	reviewCount: number;
	topicName: string;
} | undefined {
	const data = record(value);
	const topic = record(data?.topic);
	const summary = record(data?.summary);
	if (!data || !summary) return undefined;
	return {
		reviewCount: safeCount(summary.review),
		topicName: safeText(topic?.name),
	};
}

function decodeMask(item: Record<string, unknown>): Pick<QuizQuestion, "answerMaskKind" | "answerMasked"> {
	const kind = item.answerMaskKind;
	if (kind === "QIPEDC_TOP_RIGHT" || kind === "VIESIGN_BOTTOM_RIGHT") {
		return { answerMaskKind: kind, answerMasked: true };
	}
	// Older boolean-only payloads did not recognize VieSign. Without a kind, cover both locations.
	return { answerMaskKind: null, answerMasked: kind !== null || item.answerMasked !== false };
}

export function quizAnswerMask(media: Pick<QuizQuestion, "answerMaskKind" | "answerMasked">): AnswerMask {
	return media.answerMaskKind ?? media.answerMasked;
}

export function isQuestionDone(
	quiz: ReviewQuizData,
	index: number,
	recordedEntryIds?: ReadonlySet<string>,
): boolean {
	const question = quiz.questions[index];
	if (!question) return false;
	if (quiz.kind === "CAMERA") {
		return Boolean(
			question.captured === true ||
				recordedEntryIds?.has(question.entryId) ||
				(typeof question.recognizedLabel === "string" && question.recognizedLabel.trim().length > 0),
		);
	}
	if (quiz.kind === "VIDEO_CHOICE") {
		const answer = quiz.answers[index] ?? "";
		return Boolean(answer && question.options?.some((option) => option.value === answer));
	}
	if (quiz.kind === "VIDEO_RECALL") {
		const response = question.response;
		return Boolean(
			response && (response.match === "EXACT" || response.match === "SKIPPED" || response.assessment !== null),
		);
	}
	return false;
}

export function countAnsweredQuestions(
	quiz: ReviewQuizData,
	recordedEntryIds?: ReadonlySet<string>,
): number {
	let done = 0;
	for (let index = 0; index < quiz.questions.length; index += 1) {
		if (isQuestionDone(quiz, index, recordedEntryIds)) done += 1;
	}
	return done;
}

export function firstUnansweredIndex(
	quiz: ReviewQuizData,
	recordedEntryIds?: ReadonlySet<string>,
): number {
	for (let index = 0; index < quiz.questions.length; index += 1) {
		if (!isQuestionDone(quiz, index, recordedEntryIds)) return index;
	}
	return 0;
}

export function isQuizComplete(
	quiz: ReviewQuizData,
	recordedEntryIds?: ReadonlySet<string>,
): boolean {
	return quiz.questions.length > 0 && countAnsweredQuestions(quiz, recordedEntryIds) === quiz.questions.length;
}

export type ResultOutcome = "solid" | "assisted" | "review";

export function classifyResultItem(item: QuizResultItem): ResultOutcome {
	if (item.score >= 10 && item.stage === "REMEMBERED") return "solid";
	if (item.selfCheck && item.correct) return "assisted";
	if (item.matchStatus === "EXACT" || item.selfAssessment === "SAME_MEANING") return "assisted";
	return "review";
}

export function summarizeResultBuckets(result: QuizResult): {
	solid: number;
	assisted: number;
	review: number;
} {
	if (result.summary) {
		return {
			solid: result.summary.independent,
			assisted: result.summary.assisted,
			review: result.summary.review,
		};
	}
	let solid = 0;
	let assisted = 0;
	let review = 0;
	for (const item of result.items) {
		const outcome = classifyResultItem(item);
		if (outcome === "solid") solid += 1;
		else if (outcome === "assisted") assisted += 1;
		else review += 1;
	}
	return { solid, assisted, review };
}

export function ladderStatusLabel(item: QuizResultItem, nowMs = Date.now(), copy: ReviewCopy = viCopy): string {
	const outcome = classifyResultItem(item);
	if (outcome === "solid") {
		if (item.nextReviewAt) {
			const targetMs = Date.parse(item.nextReviewAt);
			if (Number.isFinite(targetMs)) {
				const days = Math.max(1, Math.round((targetMs - nowMs) / 86_400_000));
				return copy.t("qLadderSolidDays", { days });
			}
		}
		if (item.reviewStep !== undefined) {
			const clamped = Math.min(REVIEW_LADDER_DAYS.length - 1, Math.max(0, Math.trunc(item.reviewStep)));
			return copy.t("qLadderSolidDays", { days: REVIEW_LADDER_DAYS[clamped] });
		}
		return copy.t("qLadderSolid");
	}
	if (outcome === "assisted") {
		return copy.t("qLadderAssisted");
	}
	return copy.t("qLadderReview");
}

export function itemNeedsCameraPractice(item: QuizResultItem): boolean {
	return item.cameraRequired === true || !item.applied;
}

export function cameraRecoveryTopicId(
	quiz: Pick<ReviewQuizData, "topicId">,
	item: Pick<QuizResultItem, "topicId">,
	question?: Pick<QuizQuestion, "topicId">,
): string | undefined {
	return item.topicId ?? question?.topicId ?? quiz.topicId;
}

export function cameraRecoveryHref(
	quiz: Pick<ReviewQuizData, "topicId">,
	item: Pick<QuizResultItem, "entryId" | "topicId" | "studyPage">,
	question?: Pick<QuizQuestion, "topicId" | "studyPage">,
): string | undefined {
	const targetTopicId = cameraRecoveryTopicId(quiz, item, question);
	if (!targetTopicId) return undefined;
	const params = new URLSearchParams({
		topic: targetTopicId,
		word: item.entryId,
		step: "camera",
	});
	const studyPage = item.studyPage ?? question?.studyPage;
	if (studyPage && Number.isSafeInteger(studyPage) && studyPage >= 1) {
		params.set("page", String(studyPage));
	}
	return `/app/tu-dien/dang-hoc?${params.toString()}`;
}

export function cleanQuizDefinition(definition: string): string {
	return usableDefinition(definition);
}

export function isSessionExpiredError(error: unknown): boolean {
	if (error instanceof ApiError) return error.status === 401;
	return error instanceof Error && error.message === sessionExpired;
}

function safeApiMessage(value: string | undefined): string | undefined {
	if (!value) return undefined;
	const trimmed = value.replace(/\s+/g, " ").trim();
	if (!trimmed || trimmed.length > 240 || /<[a-z!/]/i.test(trimmed)) return undefined;
	return trimmed;
}

const quizErrorKeys = {
	EMPTY_REVIEW: "qErrEmptyReview",
	REVIEW_DAILY_LIMIT: "qErrDailyLimit",
	REVIEW_QUEUE_UNAVAILABLE: "qErrQueueUnavailable",
	NOT_ENROLLED: "qErrNotEnrolled",
	QUIZ_MEDIA_UNAVAILABLE: "qErrMediaUnavailable",
	QUIZ_UPDATED: "qErrUpdated",
	QUIZ_NOT_FOUND: "qErrNotFound",
	QUIZ_COMPLETED: "qErrCompleted",
	QUIZ_GRADING: "qErrGrading",
	QUIZ_INCOMPLETE: "qErrIncomplete",
	QUIZ_ANSWER_CHECKED: "qErrAnswerChecked",
	QUIZ_EMPTY_ANSWER: "qErrEmptyAnswer",
	QUIZ_NOT_CHECKED: "qErrNotChecked",
	QUIZ_UNAVAILABLE: "qErrUnavailable",
	CAMERA_REQUIRED: "qErrCameraRequired",
	GUEST_TRIAL_EXPIRED: "qErrGuestExpired",
	GUEST_DATA_EXPIRED: "qErrGuestExpired",
} as const;

export function quizErrorMessage(error: unknown, fallback: string, copy: ReviewCopy = viCopy): string {
	if (isSessionExpiredError(error)) return copy.locale === "vi" ? sessionExpired : copy.t("errSessionExpired");
	if (error instanceof ApiError) {
		if (error.status === 429) return copy.t("errRateLimit");
		const key = typeof error.code === "string" && Object.hasOwn(quizErrorKeys, error.code)
			? quizErrorKeys[error.code as keyof typeof quizErrorKeys] : undefined;
		if (key) return copy.t(key);
		const apiMessage = serverText(copy, safeApiMessage(error.serverMessage));
		if (apiMessage) return apiMessage;
		if (error.status >= 500) return copy.t("errServerBusy");
		if (typeof error.code === "string" && error.code.trim()) {
			return copy.t("errWithCode", { fallback, code: error.code.trim() });
		}
	}
	return fallback;
}

const serverPrompts = { "Ký hiệu này có nghĩa là gì?": "qPromptMeaning", "Ký hiệu trong video hoặc chuỗi ảnh có nghĩa là gì?": "qPromptMeaningVideo" } as const;
const serverFeedback: Record<string, Parameters<ReviewCopy["t"]>[0]> = {
	"Bạn tự nhớ đúng nghĩa ký hiệu.": "qFbRecallGood",
	"Từ đã dùng gợi ý hoặc đối chiếu được giữ ở Ôn tập để củng cố.": "qFbRecallAssisted",
	"Bạn đã chọn đúng nghĩa của ký hiệu.": "qFbChoiceGood",
	"Chưa đúng. Hãy xem lại mẫu ký hiệu và đáp án.": "qFbChoiceBad",
	[viCopy.t("qFbSelfCheck")]: "qFbSelfCheck",
};

/** The server writes fixed Vietnamese prompts; known ones are translated and unknown ones keep lang="vi". */
export function localizedServerText(text: string, kind: "prompt" | "feedback", copy: ReviewCopy = viCopy): { text: string; lang?: "vi" } {
	if (copy.locale === "vi") return { text };
	const keys: Record<string, Parameters<ReviewCopy["t"]>[0]> = kind === "prompt" ? serverPrompts : serverFeedback;
	const key = Object.hasOwn(keys, text) ? keys[text] : undefined;
	return key ? { text: copy.t(key) } : { text, lang: "vi" };
}
