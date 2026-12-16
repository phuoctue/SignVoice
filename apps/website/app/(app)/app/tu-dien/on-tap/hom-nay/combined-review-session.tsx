"use client";

import {
	ArrowLeft,
	ArrowRight,
	BookOpen,
	Camera,
	CheckCircle2,
	RotateCcw,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../../components/app-session-guard";
import { Button } from "../../../../../../components/ui-app/button";
import {
	type CameraPolicy,
	DEFAULT_CAMERA_POLICY,
	getCameraPolicy,
	submitCameraAttempt,
} from "../../../../../../lib/camera-practice-api";
import { useReviewCopy } from "../../../../../../lib/i18n/learning-review-client";
import {
	type ReviewQueueData,
	type ReviewStartMinutes,
	startTodayReview,
} from "../../../../../../lib/learning-review-queue";
import { usableDefinition } from "../../../../../../lib/learning-text";
import {
	assessRecallAnswer,
	checkRecallAnswer,
	submitReviewQuiz,
} from "../../../../../../lib/review-quiz-api";
import {
	fetchSentenceReviewDue,
	startSentenceExercise,
} from "../../../../../../lib/sentence-api";
import { decodeTopic, topicPageUrl } from "../../learn-data";
import type { StudyWord } from "../../study-model";
import { CameraRecallCard, type CameraRecallScoredInfo } from "../camera-recall-card";
import {
	buildCombinedReviewItems,
	type CombinedReviewItem,
	type CombinedSentenceReviewItem,
	type CombinedWordReviewItem,
	createSentenceSequenceState,
	isSentenceSequencePassed,
	recordSentenceWordOutcome,
	retrySentenceWordAt,
	type SentenceSequenceState,
	type SentenceWordTarget,
	summarizeSentenceStates,
	type WordRecallOutcome,
} from "../camera-review-model";
import type { ReviewQuizData } from "../review-quiz-model";
import { SentenceCameraStage } from "../sentence-camera-stage";
import "../camera-review.css";

export type CombinedReviewMode = "combined" | "words_only" | "sentences_only";

type Props = {
	queue: ReviewQueueData;
	mode: CombinedReviewMode;
	minutes: ReviewStartMinutes;
	onExit: (didComplete: boolean) => void;
};

type SessionPhase = "loading" | "active" | "retry" | "summary";

export function CombinedReviewSession({ queue, mode, minutes, onExit }: Props) {
	const { t } = useReviewCopy();
	const { request } = useAppAccount();

	const [phase, setPhase] = useState<SessionPhase>("loading");
	const [policy, setPolicy] = useState<CameraPolicy>(DEFAULT_CAMERA_POLICY);
	const [items, setItems] = useState<CombinedReviewItem[]>([]);
	const [itemIndex, setItemIndex] = useState(0);
	const [wordOutcomes, setWordOutcomes] = useState<Record<string, WordRecallOutcome>>({});
	const [sentenceStates, setSentenceStates] = useState<Record<string, SentenceSequenceState>>({});
	const [retryItems, setRetryItems] = useState<CombinedWordReviewItem[]>([]);
	const [retryIndex, setRetryIndex] = useState(0);
	const [srsSaving, setSrsSaving] = useState(false);
	const [srsSaved, setSrsSaved] = useState(false);

	const backingQuizRef = useRef<ReviewQuizData | null>(null);
	const wordMapRef = useRef<Map<string, StudyWord>>(new Map());
	const recordedQuizEntriesRef = useRef<Set<string>>(new Set());
	const headingRef = useRef<HTMLHeadingElement>(null);

	useEffect(() => {
		const controller = new AbortController();
		setPhase("loading");
		void (async () => {
			const loadedPolicy = await getCameraPolicy(request, controller.signal).catch(
				() => DEFAULT_CAMERA_POLICY,
			);
			if (controller.signal.aborted) return;
			setPolicy(loadedPolicy);

			const maxBudget = Math.min(20, minutes * 2);
			const dueWords =
				mode === "sentences_only"
					? []
					: queue.items.filter((i) => i.type === "WORD").slice(0, maxBudget);
			const wantSentences = mode !== "words_only";

			// Hydrate topic words (for signTemplate, videoPath, definition) across referenced topics.
			const topicIds = [
				...new Set(
					queue.items
						.filter((i) =>
							mode === "words_only"
								? i.type === "WORD"
								: mode === "sentences_only"
									? i.type === "SENTENCE"
									: true,
						)
						.map((i) => i.topicId),
				),
			];

			const lookup = new Map<string, StudyWord>();
			const [dueSentenceRes, backingQuizRes] = await Promise.all([
				wantSentences
					? fetchSentenceReviewDue(request, undefined, controller.signal).catch(() => null)
					: Promise.resolve(null),
				dueWords.length > 0
					? startTodayReview(request, { format: "RECALL", minutes }, controller.signal).catch(
							() => null,
						)
					: Promise.resolve(null),
				...topicIds.slice(0, 6).map(async (tid) => {
					try {
						const topic = await request(topicPageUrl(tid, 1, "ALL"), decodeTopic, {
							signal: controller.signal,
						});
						if (controller.signal.aborted) return;
						for (const w of topic.items) lookup.set(w.id, w);
					} catch {
						// Best-effort template hydration; missing templates fall back to self-check.
					}
				}),
			]);

			if (controller.signal.aborted) return;
			wordMapRef.current = lookup;
			backingQuizRef.current = backingQuizRes;

			const wordReviewItems: CombinedWordReviewItem[] = dueWords.map((item) => {
				const hydrated = lookup.get(item.entryId);
				return {
					kind: "word",
					key: `w:${item.entryId}`,
					entryId: item.entryId,
					topicId: item.topicId,
					topicTitle: item.topicTitle,
					word: item.word,
					definition: hydrated ? usableDefinition(hydrated.definition) || undefined : undefined,
					videoPath: hydrated?.videoPath,
					posterPath: hydrated?.posterPath,
					signTemplate: hydrated?.signTemplate ?? null,
					stubborn: item.stubborn,
				};
			});

			const sentenceReviewItems: CombinedSentenceReviewItem[] = [];
			if (wantSentences && dueSentenceRes) {
				const maxSentences = mode === "sentences_only" ? Math.min(10, maxBudget) : Math.min(5, Math.max(1, Math.floor(maxBudget / 2)));
				for (const unit of dueSentenceRes.units.slice(0, maxSentences)) {
					let words: SentenceWordTarget[] = [];
					if (unit.availableExerciseTypes.includes("ARRANGE_SIGNS")) {
						try {
							const ex = await startSentenceExercise(
								request,
								unit.id,
								"ARRANGE_SIGNS",
								controller.signal,
								true,
							);
							if (controller.signal.aborted) return;
							words = ex.options.map((opt) => {
								const known = lookup.get(opt.id);
								return known
									? {
											entryId: known.id,
											topicId: unit.topicId,
											word: known.word,
											definition: usableDefinition(known.definition) || undefined,
											videoPath: known.videoPath,
											posterPath: known.posterPath,
											signTemplate: known.signTemplate ?? null,
										}
									: { entryId: opt.id, topicId: unit.topicId, word: opt.text };
							});
						} catch {
							// Whole-sentence self-check fallback.
						}
					}
					const sentenceText = words.length > 0 ? words.map((w) => w.word).join(" ") : unit.title;
					sentenceReviewItems.push({
						kind: "sentence",
						key: `s:${unit.id}`,
						sentence: {
							unitId: unit.id,
							topicId: unit.topicId,
							title: unit.title,
							sentenceText,
							videoUrl: unit.videoUrl,
							words,
						},
					});
				}
			}

			if (controller.signal.aborted) return;
			const combined = buildCombinedReviewItems(wordReviewItems, sentenceReviewItems, {
				wordsPerSentence: 2,
				maxItems: maxBudget,
			});
			const initialSentences: Record<string, SentenceSequenceState> = {};
			for (const entry of combined) {
				if (entry.kind === "sentence") {
					initialSentences[entry.key] = createSentenceSequenceState(entry.sentence);
				}
			}
			setItems(combined);
			setSentenceStates(initialSentences);
			setItemIndex(0);
			setPhase(combined.length > 0 ? "active" : "summary");
		})();
		return () => controller.abort();
	}, [minutes, mode, queue, request]);

	const persistWordOutcome = useCallback(
		async (item: { entryId: string; topicId: string; word: string }, info: CameraRecallScoredInfo) => {
			if (info.payload) {
				void submitCameraAttempt(request, item.topicId, info.payload).catch(() => {});
			}
			const quiz = backingQuizRef.current;
			if (!quiz || recordedQuizEntriesRef.current.has(item.entryId)) return;
			if (!quiz.questions.some((q) => q.entryId === item.entryId)) return;
			recordedQuizEntriesRef.current.add(item.entryId);
			try {
				if (info.outcome.mode === "camera" && info.outcome.passed) {
					await checkRecallAnswer(request, quiz.id, item.entryId, item.word, false);
				} else if (!info.outcome.passed) {
					await checkRecallAnswer(request, quiz.id, item.entryId, "", true);
				} else {
					await checkRecallAnswer(request, quiz.id, item.entryId, "__self_check__", false);
					await assessRecallAnswer(request, quiz.id, item.entryId, "SAME_MEANING");
				}
			} catch {
				// Non-blocking SRS persistence; keep session smooth.
			}
		},
		[request],
	);

	const finishSession = useCallback(async () => {
		setPhase("summary");
		window.requestAnimationFrame(() => headingRef.current?.focus());
		const quiz = backingQuizRef.current;
		if (!quiz) return;
		const allQuizWordsCovered = quiz.questions.every((q) =>
			recordedQuizEntriesRef.current.has(q.entryId),
		);
		if (!allQuizWordsCovered) return;
		setSrsSaving(true);
		try {
			await submitReviewQuiz(request, quiz.id);
			setSrsSaved(true);
		} catch {
			// Leave note without blocking user.
		} finally {
			setSrsSaving(false);
		}
	}, [request]);

	const advanceItem = useCallback(() => {
		if (itemIndex + 1 < items.length) {
			setItemIndex((prev) => prev + 1);
		} else {
			void finishSession();
		}
	}, [finishSession, itemIndex, items.length]);

	if (phase === "loading") {
		return (
			<section className="today-review-card-section" role="status" data-testid="combined-review-loading">
				<span className="app-skeleton-line app-skeleton-title" />
				<span className="app-skeleton-line app-skeleton-mid" />
			</section>
		);
	}

	if (phase === "active" && items[itemIndex]) {
		const current = items[itemIndex];
		const total = items.length;

		return (
			<section className="cr-shell" data-testid="combined-review-session" data-item-kind={current.kind}>
				<div className="review-topbar">
					<Button type="button" variant="outline" size="sm" onClick={() => onExit(false)}>
						<ArrowLeft size={16} aria-hidden="true" />
						{t("trCombinedExit")}
					</Button>
					<span className="review-step-badge">
						{current.kind === "word" ? (
							<Camera size={14} aria-hidden="true" />
						) : (
							<BookOpen size={14} aria-hidden="true" />
						)}
						{current.kind === "word" ? t("trCombinedBadgeWord") : t("trCombinedBadgeSentence")} ·{" "}
						{t("trCombinedItemOf", { current: itemIndex + 1, total })}
					</span>
				</div>

				<progress
					className="review-progress-bar"
					value={itemIndex}
					max={total || 1}
					aria-label={t("trCombinedItemOf", { current: itemIndex + 1, total })}
				/>

				{current.kind === "word" ? (
					<CameraRecallCard
						key={current.key}
						entryId={current.entryId}
						word={current.word}
						meaning={current.definition}
						sampleVideoUrl={current.videoPath}
						samplePosterUrl={current.posterPath}
						signTemplate={current.signTemplate}
						policy={policy}
						initialOutcome={wordOutcomes[current.key]}
						continueLabel={itemIndex + 1 < total ? t("qNext") : t("qFinishRecall")}
						onResult={(info) => {
							setWordOutcomes((prev) => ({ ...prev, [current.key]: info.outcome }));
							void persistWordOutcome(current, info);
						}}
						onContinue={advanceItem}
					/>
				) : (
					sentenceStates[current.key] && (
						<SentenceCameraStage
							key={current.key}
							state={sentenceStates[current.key]}
							sentenceIndex={itemIndex}
							totalSentences={total}
							policy={policy}
							nextLabel={itemIndex + 1 < total ? t("qNext") : t("qFinishRecall")}
							onWordScored={(wordEntryId, info) => {
								if (info.payload) {
									void submitCameraAttempt(request, current.sentence.topicId, info.payload).catch(
										() => {},
									);
								}
								setSentenceStates((prev) => ({
									...prev,
									[current.key]: recordSentenceWordOutcome(prev[current.key], info.outcome),
								}));
								void wordEntryId;
							}}
							onSelectWordForRetry={(chipIndex) => {
								setSentenceStates((prev) => ({
									...prev,
									[current.key]: retrySentenceWordAt(prev[current.key], chipIndex),
								}));
							}}
							onAdvanceSentence={advanceItem}
						/>
					)
				)}
			</section>
		);
	}

	if (phase === "retry" && retryItems[retryIndex]) {
		const current = retryItems[retryIndex];
		return (
			<section className="cr-shell" data-testid="combined-review-retry">
				<div className="review-topbar">
					<Button type="button" variant="outline" size="sm" onClick={() => setPhase("summary")}>
						<ArrowLeft size={16} aria-hidden="true" />
						{t("trCombinedExit")}
					</Button>
					<span className="review-step-badge">
						{t("trCombinedItemOf", { current: retryIndex + 1, total: retryItems.length })}
					</span>
				</div>
				<CameraRecallCard
					key={`retry-${current.entryId}`}
					entryId={current.entryId}
					word={current.word}
					meaning={current.definition}
					sampleVideoUrl={current.videoPath}
					samplePosterUrl={current.posterPath}
					signTemplate={current.signTemplate}
					policy={policy}
					onResult={(info) => {
						if (info.payload) {
							void submitCameraAttempt(request, current.topicId, info.payload).catch(() => {});
						}
					}}
					onContinue={() => {
						if (retryIndex + 1 < retryItems.length) setRetryIndex((prev) => prev + 1);
						else setPhase("summary");
					}}
				/>
			</section>
		);
	}

	// SUMMARY VIEW
	const wordList = items.filter((i): i is CombinedWordReviewItem => i.kind === "word");
	const wordsPassed = wordList.filter((w) => wordOutcomes[w.key]?.passed).length;
	const sentenceList = Object.values(sentenceStates);
	const sentencesPassed = sentenceList.filter(isSentenceSequencePassed).length;
	const sentenceSummary = summarizeSentenceStates(sentenceList);

	const missedById = new Map<string, CombinedWordReviewItem>();
	for (const w of wordList) {
		if (wordOutcomes[w.key] && !wordOutcomes[w.key].passed) {
			missedById.set(w.entryId, w);
		}
	}
	for (const sw of sentenceSummary.retryWords) {
		if (!missedById.has(sw.entryId)) {
			const hydrated = wordMapRef.current.get(sw.entryId);
			missedById.set(sw.entryId, {
				kind: "word",
				key: `retry:${sw.entryId}`,
				entryId: sw.entryId,
				topicId: sw.topicId,
				word: sw.word,
				definition: hydrated ? usableDefinition(hydrated.definition) || undefined : undefined,
				videoPath: hydrated?.videoPath,
				posterPath: hydrated?.posterPath,
				signTemplate: hydrated?.signTemplate ?? null,
			});
		}
	}
	const missedList = [...missedById.values()];

	return (
		<section className="today-review-card-section cr-shell" data-testid="combined-review-summary">
			<div className="cr-prompt-card">
				<span className="cr-launchpad-icon" aria-hidden="true" style={{ marginInline: "auto" }}>
					<CheckCircle2 size={28} />
				</span>
				<h1 ref={headingRef} tabIndex={-1}>
					{t("trCombinedSummaryTitle")}
				</h1>
				<p className="cr-prompt-meaning" role="status">
					{srsSaving
						? t("trCombinedSavingSrs")
						: srsSaved
							? t("trCombinedSrsSaved")
							: t("trCombinedSrsNote")}
				</p>
			</div>

			<dl className="sr-summary-stats">
				<div className="sr-summary-stat">
					<dt>{t("trCombinedSummaryWords")}</dt>
					<dd>
						{wordsPassed}/{wordList.length}
					</dd>
				</div>
				<div className="sr-summary-stat">
					<dt>{t("trCombinedSummarySentences")}</dt>
					<dd>
						{sentencesPassed}/{sentenceList.length}
					</dd>
				</div>
			</dl>

			{missedList.length > 0 && (
				<div className="cr-camera-card" data-testid="combined-summary-retry-list">
					<h2>{t("trCombinedSummaryRetry", { count: missedList.length })}</h2>
					<ul className="sr-retry-list">
						{missedList.map((item) => (
							<li key={item.entryId} className="sr-retry-pill" lang="vi">
								{item.word}
							</li>
						))}
					</ul>
					<div className="cr-actions">
						<Button
							type="button"
							onClick={() => {
								setRetryItems(missedList);
								setRetryIndex(0);
								setPhase("retry");
							}}
							data-testid="combined-summary-retry-btn"
						>
							<RotateCcw size={17} aria-hidden="true" />
							{t("trCombinedRetryBtn", { count: missedList.length })}
						</Button>
					</div>
				</div>
			)}

			<div className="cr-actions">
				<Button type="button" onClick={() => onExit(true)} data-testid="combined-summary-done-btn">
					{t("trCombinedBackQueue")}
					<ArrowRight size={17} aria-hidden="true" />
				</Button>
			</div>
		</section>
	);
}
