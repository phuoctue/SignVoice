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
	generateAttemptId,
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
	fetchReviewQuiz,
	saveReviewQuizCapture,
	submitReviewQuiz,
} from "../../../../../../lib/review-quiz-api";
import {
	classifySentenceError,
	fetchCameraSentenceReviewDue,
	submitSentenceCameraReview,
} from "../../../../../../lib/sentence-api";
import { CameraRecallCard, type CameraRecallScoredInfo } from "../camera-recall-card";
import {
	buildSentenceCameraReviewWords,
	cameraSentenceUnitToReviewItem,
	type CombinedReviewItem,
	type CombinedSentenceReviewItem,
	type CombinedWordReviewItem,
	createSentenceSequenceState,
	isSentenceSequencePassed,
	mapFallbackToSelfCheckReason,
	recordSentenceWordOutcome,
	retrySentenceWordAt,
	type SentenceSequenceState,
	summarizeSentenceStates,
	type WordRecallOutcome,
} from "../camera-review-model";
import { firstUnansweredIndex, type ReviewQuizData } from "../review-quiz-model";
import { SentenceCameraStage } from "../sentence-camera-stage";
import "../camera-review.css";

export type CombinedReviewMode = "combined" | "words_only" | "sentences_only";

type Props = {
	queue?: ReviewQueueData;
	mode: CombinedReviewMode;
	minutes: ReviewStartMinutes;
	onExit: (didComplete: boolean) => void;
};

type SessionPhase = "loading" | "active" | "retry" | "summary";

const TODAY_CAMERA_QUIZ_STORAGE_PREFIX = "signvoice:today-camera-quiz:";

function draftQuizStorageKey(accountId: string | null, mode: CombinedReviewMode): string {
	return `${TODAY_CAMERA_QUIZ_STORAGE_PREFIX}${accountId || "default"}:${mode}`;
}

function readSavedDraftQuizId(key: string): string | null {
	try {
		return typeof window !== "undefined" ? window.sessionStorage.getItem(key) : null;
	} catch {
		return null;
	}
}

function writeSavedDraftQuizId(key: string, quizId: string | null): void {
	try {
		if (typeof window === "undefined") return;
		if (quizId) window.sessionStorage.setItem(key, quizId);
		else window.sessionStorage.removeItem(key);
	} catch {
		// Ignore blocked browser storage.
	}
}

function quizQuestionsToCombinedItems(quiz: ReviewQuizData): {
	items: CombinedReviewItem[];
	wordOutcomes: Record<string, WordRecallOutcome>;
	sentenceStates: Record<string, SentenceSequenceState>;
	recordedIds: Set<string>;
} {
	const items: CombinedReviewItem[] = [];
	const wordOutcomes: Record<string, WordRecallOutcome> = {};
	const sentenceStates: Record<string, SentenceSequenceState> = {};
	const recordedIds = new Set<string>();

	for (const q of quiz.questions) {
		if (q.type === "SENTENCE" && q.sentence) {
			const key = `s:${q.entryId}`;
			const sentenceItem = cameraSentenceUnitToReviewItem(q.sentence);
			items.push({ kind: "sentence", key, sentence: sentenceItem });
			const initial = createSentenceSequenceState(sentenceItem);
			if (q.captured) {
				recordedIds.add(q.entryId);
				sentenceStates[key] = {
					...initial,
					completed: true,
					submitted: true,
					chips: initial.chips.map((c) => ({
						...c,
						status: q.sentenceResult?.correct ? ("passed" as const) : ("failed" as const),
					})),
				};
			} else {
				sentenceStates[key] = initial;
			}
			continue;
		}
		const key = `w:${q.entryId}`;
		items.push({
			kind: "word",
			key,
			entryId: q.entryId,
			topicId: q.topicId ?? quiz.topicId ?? "",
			word: q.word ?? q.prompt,
			definition: usableDefinition(q.definition ?? "") || undefined,
			videoPath: q.videoPath,
			posterPath: q.posterPath,
			signTemplate: q.signTemplate ?? null,
			cameraExempt: q.cameraExempt,
		});
		if (q.captured || (typeof q.recognizedLabel === "string" && q.recognizedLabel.trim().length > 0)) {
			recordedIds.add(q.entryId);
			wordOutcomes[key] = {
				passed: q.correct === true || Boolean(q.recognizedLabel?.trim()),
				mode: q.selfCheck ? "self_check" : "camera",
			};
		}
	}
	return { items, wordOutcomes, sentenceStates, recordedIds };
}

export function CombinedReviewSession({ mode, minutes, onExit }: Props) {
	const { t } = useReviewCopy();
	const { id: accountId, request } = useAppAccount();

	const [phase, setPhase] = useState<SessionPhase>("loading");
	const [policy, setPolicy] = useState<CameraPolicy>(DEFAULT_CAMERA_POLICY);
	const [items, setItems] = useState<CombinedReviewItem[]>([]);
	const [itemIndex, setItemIndex] = useState(0);
	const [wordOutcomes, setWordOutcomes] = useState<Record<string, WordRecallOutcome>>({});
	const [sentenceStates, setSentenceStates] = useState<Record<string, SentenceSequenceState>>({});
	const [sentenceSaving, setSentenceSaving] = useState(false);
	const [sentenceSaveError, setSentenceSaveError] = useState("");
	const [retryItems, setRetryItems] = useState<CombinedWordReviewItem[]>([]);
	const [retryIndex, setRetryIndex] = useState(0);
	const [srsSaving, setSrsSaving] = useState(false);
	const [srsSaved, setSrsSaved] = useState(false);
	const [srsError, setSrsError] = useState("");

	const backingQuizRef = useRef<ReviewQuizData | null>(null);
	const sentenceStatesRef = useRef<Record<string, SentenceSequenceState>>({});
	sentenceStatesRef.current = sentenceStates;
	const recordedQuizEntriesRef = useRef<Set<string>>(new Set());
	const attemptPromisesRef = useRef<Map<string, Promise<boolean>>>(new Map());
	const consumedAttemptIdsRef = useRef<Set<string>>(new Set());
	const pendingWritesRef = useRef<Set<Promise<unknown>>>(new Set());
	const pendingSentenceSaveRef = useRef<{
		key: string;
		attemptId: string;
		state: SentenceSequenceState;
	} | null>(null);
	const headingRef = useRef<HTMLHeadingElement>(null);

	const trackWrite = useCallback(<T,>(promise: Promise<T>): Promise<T> => {
		pendingWritesRef.current.add(promise);
		void promise.finally(() => {
			pendingWritesRef.current.delete(promise);
		});
		return promise;
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		setPhase("loading");
		setSentenceSaving(false);
		setSentenceSaveError("");
		setSrsSaved(false);
		setSrsError("");
		pendingSentenceSaveRef.current = null;

		void (async () => {
			const loadedPolicy = await getCameraPolicy(request, controller.signal).catch(
				() => DEFAULT_CAMERA_POLICY,
			);
			if (controller.signal.aborted) return;
			setPolicy(loadedPolicy);

			const maxBudget = Math.min(20, minutes * 2);

			if (mode === "sentences_only") {
				backingQuizRef.current = null;
				recordedQuizEntriesRef.current = new Set();
				const dueSentenceRes = await fetchCameraSentenceReviewDue(
					request,
					undefined,
					controller.signal,
					Math.min(30, maxBudget),
				).catch(() => null);
				if (controller.signal.aborted) return;
				const sentenceItems: CombinedSentenceReviewItem[] = (dueSentenceRes?.units ?? [])
					.filter((u) => !u.locked)
					.slice(0, maxBudget)
					.map((unit) => ({
						kind: "sentence",
						key: `s:${unit.id}`,
						sentence: cameraSentenceUnitToReviewItem(unit),
					}));
				const initialSentences: Record<string, SentenceSequenceState> = {};
				for (const entry of sentenceItems) {
					initialSentences[entry.key] = createSentenceSequenceState(entry.sentence);
				}
				sentenceStatesRef.current = initialSentences;
				setItems(sentenceItems);
				setWordOutcomes({});
				setSentenceStates(initialSentences);
				setItemIndex(0);
				setPhase(sentenceItems.length > 0 ? "active" : "summary");
				return;
			}

			// Combined or words_only: create or resume a server CAMERA ReviewQuiz so every question matches server budget.
			const storageKey = draftQuizStorageKey(accountId, mode);
			const savedId = readSavedDraftQuizId(storageKey);
			let quiz: ReviewQuizData | null = null;
			if (savedId) {
				const resumed = await fetchReviewQuiz(request, savedId, controller.signal).catch(() => null);
				if (controller.signal.aborted) return;
				if (resumed && resumed.status === "DRAFT" && resumed.kind === "CAMERA") {
					quiz = resumed;
				} else {
					writeSavedDraftQuizId(storageKey, null);
				}
			}
			if (!quiz) {
				quiz = await startTodayReview(
					request,
					{
						format: "CAMERA",
						minutes,
						includeSentences: mode === "combined",
					},
					controller.signal,
				).catch(() => null);
				if (controller.signal.aborted) return;
				if (quiz && quiz.status === "DRAFT") {
					writeSavedDraftQuizId(storageKey, quiz.id);
				}
			}

			if (!quiz || quiz.questions.length === 0) {
				backingQuizRef.current = null;
				setItems([]);
				setPhase("summary");
				return;
			}

			backingQuizRef.current = quiz;
			const built = quizQuestionsToCombinedItems(quiz);
			recordedQuizEntriesRef.current = built.recordedIds;
			sentenceStatesRef.current = built.sentenceStates;
			setItems(built.items);
			setWordOutcomes(built.wordOutcomes);
			setSentenceStates(built.sentenceStates);
			setItemIndex(firstUnansweredIndex(quiz, built.recordedIds));
			setPhase("active");
		})();
		return () => controller.abort();
	}, [accountId, minutes, mode, request]);

	const persistWordOutcome = useCallback(
		(item: { entryId: string; topicId: string }, info: CameraRecallScoredInfo) => {
			const quiz = backingQuizRef.current;
			const op = (async () => {
				if (info.outcome.mode === "camera" && info.payload && item.topicId) {
					// Sequential: record camera receipt first, then attach via cameraAttemptId (no 429 cooldown collision).
					await submitCameraAttempt(request, item.topicId, info.payload);
					if (quiz) {
						await saveReviewQuizCapture(request, quiz.id, {
							entryId: item.entryId,
							recognizedLabel: "",
							cameraAttemptId: info.payload.attemptId,
						});
						consumedAttemptIdsRef.current.add(info.payload.attemptId);
						recordedQuizEntriesRef.current.add(item.entryId);
					}
					return;
				}
				// Honest self-check: never send a camera label or spoof VIDEO_RECALL.
				if (quiz) {
					await saveReviewQuizCapture(request, quiz.id, {
						entryId: item.entryId,
						recognizedLabel: "",
						selfCheck: true,
						correct: info.outcome.passed,
						bypassReason: mapFallbackToSelfCheckReason(info.outcome.fallbackReason),
					});
					recordedQuizEntriesRef.current.add(item.entryId);
				}
			})().catch(() => {
				// Errors surface on finish retry if capture failed to persist.
			});
			void trackWrite(op);
		},
		[request, trackWrite],
	);

	const saveCompletedSentence = useCallback(
		async (key: string, completedState: SentenceSequenceState, attemptId: string) => {
			if (completedState.chips.length === 0) return;
			pendingSentenceSaveRef.current = { key, attemptId, state: completedState };
			setSentenceSaving(true);
			setSentenceSaveError("");
			const quiz = backingQuizRef.current;
			const op = (async () => {
				const resolvedChips = await Promise.all(
					completedState.chips.map(async (chip) => {
						const attId = chip.outcome?.attemptId;
						if (chip.outcome?.mode === "camera" && attId) {
							const pending = attemptPromisesRef.current.get(attId);
							const saved = pending ? await pending : chip.outcome.cameraAttemptSaved !== false;
							return { ...chip, outcome: { ...chip.outcome, cameraAttemptSaved: saved } };
						}
						return chip;
					}),
				);
				const resolvedState: SentenceSequenceState = { ...completedState, chips: resolvedChips };
				pendingSentenceSaveRef.current = { key, attemptId, state: resolvedState };
				const words = buildSentenceCameraReviewWords(resolvedState, consumedAttemptIdsRef.current);
				const result = await submitSentenceCameraReview(request, resolvedState.unitId, {
					attemptId,
					contentVersion: resolvedState.contentVersion,
					progressAttempts: resolvedState.progressAttempts,
					mode: "REVIEW",
					...(quiz ? { quizId: quiz.id } : {}),
					words,
				});
				for (const w of words) {
					if (w.source === "CAMERA") consumedAttemptIdsRef.current.add(w.cameraAttemptId);
				}
				pendingSentenceSaveRef.current = null;
				recordedQuizEntriesRef.current.add(resolvedState.unitId);
				const nextMap = {
					...sentenceStatesRef.current,
					[key]: { ...resolvedState, progressAttempts: result.progressAttempts, submitted: true },
				};
				sentenceStatesRef.current = nextMap;
				setSentenceStates(nextMap);
			})();
			try {
				await trackWrite(op);
			} catch (err) {
				const classified = classifySentenceError(err);
				setSentenceSaveError(classified.message);
			} finally {
				setSentenceSaving(false);
			}
		},
		[request, trackWrite],
	);

	const submitBackingQuiz = useCallback(async () => {
		const quiz = backingQuizRef.current;
		if (!quiz) {
			setSrsSaved(true);
			return;
		}
		setSrsSaving(true);
		setSrsError("");
		try {
			await Promise.all([...pendingWritesRef.current]);
			await submitReviewQuiz(request, quiz.id);
			writeSavedDraftQuizId(draftQuizStorageKey(accountId, mode), null);
			setSrsSaved(true);
		} catch {
			setSrsError(t("trCombinedSrsNote"));
		} finally {
			setSrsSaving(false);
		}
	}, [accountId, mode, request, t]);

	const finishSession = useCallback(async () => {
		setPhase("summary");
		window.requestAnimationFrame(() => headingRef.current?.focus());
		await submitBackingQuiz();
	}, [submitBackingQuiz]);

	const advanceItem = useCallback(() => {
		setSentenceSaveError("");
		pendingSentenceSaveRef.current = null;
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
						cameraExempt={current.cameraExempt}
						policy={policy}
						initialOutcome={wordOutcomes[current.key]}
						continueLabel={itemIndex + 1 < total ? t("qNext") : t("qFinishRecall")}
						onResult={(info) => {
							setWordOutcomes((prev) => ({ ...prev, [current.key]: info.outcome }));
							persistWordOutcome(current, info);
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
							saving={sentenceSaving}
							saveError={sentenceSaveError}
							nextLabel={itemIndex + 1 < total ? t("qNext") : t("qFinishRecall")}
							onRetrySave={() => {
								const pending = pendingSentenceSaveRef.current;
								if (pending && pending.key === current.key) {
									void saveCompletedSentence(pending.key, pending.state, pending.attemptId);
								}
							}}
							onWordScored={(_wordEntryId, info, wordTopicId) => {
								const existing = sentenceStatesRef.current[current.key];
								const targetTopicId =
									wordTopicId ||
									existing?.chips[existing.activeIndex]?.topicId ||
									current.sentence.topicId;
								if (info.outcome.mode === "camera" && info.payload && targetTopicId) {
									const promise = submitCameraAttempt(request, targetTopicId, info.payload)
										.then(() => true)
										.catch(() => false);
									attemptPromisesRef.current.set(info.payload.attemptId, promise);
									void trackWrite(promise);
								}
								if (!existing) return;
								const next = recordSentenceWordOutcome(existing, info.outcome);
								const updated = { ...sentenceStatesRef.current, [current.key]: next };
								sentenceStatesRef.current = updated;
								setSentenceStates(updated);
								if (next.completed && next.chips.length > 0) {
									void saveCompletedSentence(current.key, next, generateAttemptId());
								}
							}}
							onSelectWordForRetry={(chipIndex) => {
								setSentenceSaveError("");
								pendingSentenceSaveRef.current = null;
								const existing = sentenceStatesRef.current[current.key];
								if (!existing) return;
								const next = retrySentenceWordAt(existing, chipIndex);
								const updated = { ...sentenceStatesRef.current, [current.key]: next };
								sentenceStatesRef.current = updated;
								setSentenceStates(updated);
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
					cameraExempt={current.cameraExempt}
					policy={policy}
					onResult={(info) => {
						if (info.outcome.mode === "camera" && info.payload && current.topicId) {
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
			const chipMatch = sentenceList
				.flatMap((s) => s.chips)
				.find((c) => c.entryId === sw.entryId);
			missedById.set(sw.entryId, {
				kind: "word",
				key: `retry:${sw.entryId}`,
				entryId: sw.entryId,
				topicId: sw.topicId,
				word: sw.word,
				definition: chipMatch?.definition,
				videoPath: chipMatch?.videoPath,
				posterPath: chipMatch?.posterPath,
				signTemplate: chipMatch?.signTemplate ?? null,
				cameraExempt: chipMatch?.cameraExempt,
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
							: srsError || t("trCombinedSrsNote")}
				</p>
				{srsError && !srsSaving && (
					<div className="cr-actions" style={{ justifyContent: "center" }}>
						<Button type="button" variant="outline" onClick={() => void submitBackingQuiz()}>
							<RotateCcw size={16} aria-hidden="true" />
							{t("qSaveAgain")}
						</Button>
					</div>
				)}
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
