import type { CameraPolicy, SignTemplateRef } from "../../../../../lib/camera-practice-api.ts";
import { isSignTemplateAvailable } from "../../../../../lib/camera-practice-api.ts";
import type {
	CameraSentenceUnitItem,
	SentenceCameraBypassReason,
	SentenceCameraWordInput,
} from "../../../../../lib/sentence-api.ts";

export type ReviewExerciseMode = "camera" | "self_check";

export type CameraFallbackReason =
	| "none"
	| "no_template"
	| "no_camera"
	| "permission_denied"
	| "unsupported"
	| "manual"
	| "order_not_approved";

export type ReviewStagePhase = "ready" | "signing" | "result";

export type WordReviewModeResolution = {
	mode: ReviewExerciseMode;
	fallbackReason: CameraFallbackReason;
};

export function mapFallbackToSelfCheckReason(reason?: CameraFallbackReason): SentenceCameraBypassReason {
	switch (reason) {
		case "no_template":
			return "NO_TEMPLATE";
		case "no_camera":
			return "NO_CAMERA";
		case "permission_denied":
			return "PERMISSION_DENIED";
		default:
			return "CAMERA_DISABLED";
	}
}

export function resolveWordReviewMode(input: {
	signTemplate?: SignTemplateRef | null;
	cameraExempt?: boolean;
	policy?: Pick<CameraPolicy, "allowedTemplateStatuses">;
	cameraAvailable: boolean;
	permissionDenied?: boolean;
	cameraUnsupported?: boolean;
	manualSelfCheck?: boolean;
	forceSelfCheckReason?: CameraFallbackReason;
}): WordReviewModeResolution {
	if (input.forceSelfCheckReason && input.forceSelfCheckReason !== "none") {
		return { mode: "self_check", fallbackReason: input.forceSelfCheckReason };
	}
	if (input.manualSelfCheck) {
		return { mode: "self_check", fallbackReason: "manual" };
	}
	if (input.cameraUnsupported) {
		return { mode: "self_check", fallbackReason: "unsupported" };
	}
	if (input.permissionDenied) {
		return { mode: "self_check", fallbackReason: "permission_denied" };
	}
	if (!input.cameraAvailable) {
		return { mode: "self_check", fallbackReason: "no_camera" };
	}
	if (input.cameraExempt) {
		return { mode: "self_check", fallbackReason: "no_template" };
	}
	const hasTemplate = isSignTemplateAvailable(
		input.signTemplate,
		input.policy?.allowedTemplateStatuses,
	);
	if (!hasTemplate) {
		return { mode: "self_check", fallbackReason: "no_template" };
	}
	return { mode: "camera", fallbackReason: "none" };
}

export type WordRecallOutcome = {
	passed: boolean;
	mode: ReviewExerciseMode;
	scorePercent?: number;
	qualityPercent?: number;
	attemptId?: string;
	fallbackReason?: CameraFallbackReason;
	cameraAttemptSaved?: boolean;
};

export type SentenceWordTarget = {
	entryId: string;
	topicId: string;
	word: string;
	cameraExempt?: boolean;
	definition?: string;
	videoPath?: string;
	posterPath?: string;
	signTemplate?: SignTemplateRef | null;
};

export type SentenceWordChipStatus = "pending" | "active" | "passed" | "failed";

export type SentenceWordChipState = SentenceWordTarget & {
	chipKey: string;
	status: SentenceWordChipStatus;
	outcome?: WordRecallOutcome;
};

export type SentenceReviewItem = {
	unitId: string;
	topicId: string;
	title: string;
	sentenceText: string;
	contentVersion: number;
	progressAttempts: number;
	orderApproved: boolean;
	reviewStatus?: "OWNER_APPROVED" | "NEEDS_EXPERT_REVIEW";
	videoUrl?: string;
	words: SentenceWordTarget[];
};

export type SentenceSequenceState = {
	unitId: string;
	topicId: string;
	title: string;
	sentenceText: string;
	contentVersion: number;
	progressAttempts: number;
	orderApproved: boolean;
	reviewStatus?: "OWNER_APPROVED" | "NEEDS_EXPERT_REVIEW";
	videoUrl?: string;
	chips: SentenceWordChipState[];
	activeIndex: number;
	wholeSentenceOutcome?: WordRecallOutcome;
	completed: boolean;
	submitted?: boolean;
};

export function cameraSentenceUnitToReviewItem(unit: CameraSentenceUnitItem): SentenceReviewItem {
	const words: SentenceWordTarget[] = unit.words.map((w) => ({
		entryId: w.entryId,
		topicId: w.topicId ?? unit.topicId,
		word: w.word,
		...(w.cameraExempt !== undefined ? { cameraExempt: w.cameraExempt } : {}),
		videoPath: w.videoPath,
		posterPath: w.posterPath,
		signTemplate: w.signTemplate,
	}));
	const sentenceText =
		unit.vietnameseMeaning || (words.length > 0 ? words.map((w) => w.word).join(" ") : unit.title);
	return {
		unitId: unit.id,
		topicId: unit.topicId,
		title: unit.title,
		sentenceText,
		contentVersion: unit.contentVersion,
		progressAttempts: unit.progressAttempts,
		orderApproved: unit.orderApproved,
		...(unit.reviewStatus ? { reviewStatus: unit.reviewStatus } : {}),
		...(unit.videoUrl ? { videoUrl: unit.videoUrl } : {}),
		words,
	};
}

export function createSentenceSequenceState(item: SentenceReviewItem): SentenceSequenceState {
	const chips: SentenceWordChipState[] = item.words.map((word, index) => ({
		...word,
		chipKey: `${item.unitId}:${word.entryId}:${index}`,
		status: index === 0 ? "active" : "pending",
	}));
	return {
		unitId: item.unitId,
		topicId: item.topicId,
		title: item.title,
		sentenceText: item.sentenceText,
		contentVersion: item.contentVersion,
		progressAttempts: item.progressAttempts,
		orderApproved: item.orderApproved,
		...(item.reviewStatus ? { reviewStatus: item.reviewStatus } : {}),
		...(item.videoUrl ? { videoUrl: item.videoUrl } : {}),
		chips,
		activeIndex: 0,
		completed: false,
		submitted: false,
	};
}

/**
 * Builds the honest per-word payload for POST /learning/sentences/:id/camera-review.
 * Preserves the exact displayed chip order; only sends source:"CAMERA" when orderApproved
 * is true AND a fresh, unconsumed camera attempt receipt was persisted on the server.
 */
export function buildSentenceCameraReviewWords(
	state: SentenceSequenceState,
	consumedAttemptIds?: ReadonlySet<string>,
): SentenceCameraWordInput[] {
	const usedAttemptIds = new Set<string>(consumedAttemptIds);
	return state.chips.map((chip) => {
		const outcome = chip.outcome;
		const passed = Boolean(outcome?.passed);
		if (
			state.orderApproved &&
			outcome?.mode === "camera" &&
			outcome.attemptId &&
			outcome.cameraAttemptSaved !== false &&
			!usedAttemptIds.has(outcome.attemptId)
		) {
			usedAttemptIds.add(outcome.attemptId);
			return {
				entryId: chip.entryId,
				source: "CAMERA" as const,
				outcome: passed ? ("PASS" as const) : ("FAIL" as const),
				cameraAttemptId: outcome.attemptId,
			};
		}
		return {
			entryId: chip.entryId,
			source: "SELF_CHECK" as const,
			outcome: passed ? ("PASS" as const) : ("FAIL" as const),
			bypassReason: mapFallbackToSelfCheckReason(
				outcome?.fallbackReason ?? (!state.orderApproved ? "order_not_approved" : undefined),
			),
		};
	});
}

export function recordSentenceWordOutcome(
	state: SentenceSequenceState,
	outcome: WordRecallOutcome,
): SentenceSequenceState {
	if (state.chips.length === 0) {
		return {
			...state,
			wholeSentenceOutcome: outcome,
			completed: true,
		};
	}
	if (state.activeIndex < 0 || state.activeIndex >= state.chips.length) {
		return { ...state, completed: true };
	}
	const nextStatus: SentenceWordChipStatus = outcome.passed ? "passed" : "failed";
	const updatedChips = state.chips.map((chip, idx) =>
		idx === state.activeIndex ? { ...chip, status: nextStatus, outcome } : chip,
	);
	// Strictly advance in order to the next pending word after activeIndex.
	let nextIndex = -1;
	for (let i = state.activeIndex + 1; i < updatedChips.length; i += 1) {
		if (updatedChips[i].status === "pending") {
			nextIndex = i;
			break;
		}
	}
	if (nextIndex === -1) {
		nextIndex = updatedChips.findIndex((chip) => chip.status === "pending");
	}
	if (nextIndex === -1) {
		return {
			...state,
			chips: updatedChips,
			activeIndex: updatedChips.length - 1,
			completed: true,
		};
	}
	const activated = updatedChips.map((chip, idx) =>
		idx === nextIndex ? { ...chip, status: "active" as const } : chip,
	);
	return {
		...state,
		chips: activated,
		activeIndex: nextIndex,
		completed: false,
	};
}

export function retrySentenceWordAt(
	state: SentenceSequenceState,
	index: number,
): SentenceSequenceState {
	// Once submitted, sibling chips hold single-use receipts already consumed on the server.
	if (state.submitted || index < 0 || index >= state.chips.length) return state;
	const chips = state.chips.map((chip, idx) => {
		if (idx === index) {
			return { ...chip, status: "active" as const, outcome: undefined };
		}
		if (chip.status === "active") {
			return { ...chip, status: chip.outcome ? (chip.outcome.passed ? "passed" as const : "failed" as const) : ("pending" as const) };
		}
		return chip;
	});
	return {
		...state,
		chips,
		activeIndex: index,
		completed: false,
	};
}

export function isSentenceSequencePassed(state: SentenceSequenceState): boolean {
	if (state.chips.length === 0) {
		return Boolean(state.wholeSentenceOutcome?.passed);
	}
	return state.completed && state.chips.every((chip) => chip.status === "passed");
}

export type RetryWordSummary = {
	entryId: string;
	topicId: string;
	word: string;
	sentenceTitle?: string;
};

export type SentenceSessionSummary = {
	totalSentences: number;
	passedSentences: number;
	totalWords: number;
	passedWords: number;
	retryWords: RetryWordSummary[];
	passedEntryIds: string[];
};

export function summarizeSentenceStates(
	states: readonly SentenceSequenceState[],
): SentenceSessionSummary {
	let passedSentences = 0;
	let totalWords = 0;
	let passedWords = 0;
	const retryByEntry = new Map<string, RetryWordSummary>();
	const passedSet = new Set<string>();
	const failedSet = new Set<string>();

	for (const sentence of states) {
		if (isSentenceSequencePassed(sentence)) passedSentences += 1;
		if (sentence.chips.length === 0) continue;
		for (const chip of sentence.chips) {
			totalWords += 1;
			if (chip.status === "passed") {
				passedWords += 1;
				passedSet.add(chip.entryId);
			} else if (chip.status === "failed") {
				failedSet.add(chip.entryId);
				if (!retryByEntry.has(chip.entryId)) {
					retryByEntry.set(chip.entryId, {
						entryId: chip.entryId,
						topicId: chip.topicId,
						word: chip.word,
						sentenceTitle: sentence.sentenceText,
					});
				}
			}
		}
	}

	const passedEntryIds = [...passedSet].filter((id) => !failedSet.has(id));
	return {
		totalSentences: states.length,
		passedSentences,
		totalWords,
		passedWords,
		retryWords: [...retryByEntry.values()],
		passedEntryIds,
	};
}

export type CombinedWordReviewItem = {
	kind: "word";
	key: string;
	entryId: string;
	topicId: string;
	topicTitle?: string;
	word: string;
	definition?: string;
	videoPath?: string;
	posterPath?: string;
	signTemplate?: SignTemplateRef | null;
	cameraExempt?: boolean;
	stubborn?: boolean;
};

export type CombinedSentenceReviewItem = {
	kind: "sentence";
	key: string;
	sentence: SentenceReviewItem;
	topicTitle?: string;
};

export type CombinedReviewItem = CombinedWordReviewItem | CombinedSentenceReviewItem;

/**
 * Interleaves single-word camera recall items with sentence review items
 * (default cadence: 2 words followed by 1 sentence) up to maxItems.
 */
export function buildCombinedReviewItems(
	words: readonly CombinedWordReviewItem[],
	sentences: readonly CombinedSentenceReviewItem[],
	options: { wordsPerSentence?: number; maxItems?: number } = {},
): CombinedReviewItem[] {
	const wordsPerSentence = Math.max(1, options.wordsPerSentence ?? 2);
	const maxItems = options.maxItems ?? words.length + sentences.length;
	const out: CombinedReviewItem[] = [];
	let wi = 0;
	let si = 0;

	while (out.length < maxItems && (wi < words.length || si < sentences.length)) {
		for (let step = 0; step < wordsPerSentence && wi < words.length && out.length < maxItems; step += 1) {
			out.push(words[wi]);
			wi += 1;
		}
		if (si < sentences.length && out.length < maxItems) {
			out.push(sentences[si]);
			si += 1;
		}
	}
	return out;
}
