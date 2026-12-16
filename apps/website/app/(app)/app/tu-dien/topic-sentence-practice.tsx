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
import type { useAppAccount } from "../../../../components/app-session-guard";
import { LearningStudyMessages } from "../../../../components/learning-study-messages";
import { Button } from "../../../../components/ui-app/button";
import { record } from "../../../../lib/auth-session";
import {
	type CameraPolicy,
	DEFAULT_CAMERA_POLICY,
	generateAttemptId,
	getCameraPolicy,
	submitCameraAttempt,
} from "../../../../lib/camera-practice-api";
import { useT } from "../../../../lib/i18n/client";
import { usableDefinition } from "../../../../lib/learning-text";
import type { PracticeCompletionResult } from "../../../../lib/practice-session-api";
import {
	classifySentenceError,
	fetchTopicCameraSentences,
	submitSentenceCameraReview,
} from "../../../../lib/sentence-api";
import { isObjectId } from "./library";
import { CameraRecallCard, type CameraRecallScoredInfo } from "./on-tap/camera-recall-card";
import {
	buildSentenceCameraReviewWords,
	cameraSentenceUnitToReviewItem,
	createSentenceSequenceState,
	recordSentenceWordOutcome,
	retrySentenceWordAt,
	type SentenceReviewItem,
	type SentenceSequenceState,
	type SentenceWordTarget,
	summarizeSentenceStates,
	type WordRecallOutcome,
} from "./on-tap/camera-review-model";
import { SentenceCameraStage } from "./on-tap/sentence-camera-stage";
import type { StudyWord } from "./study-model";
import "./topic-study.css";
import "./on-tap/camera-review.css";

type RequestFn = ReturnType<typeof useAppAccount>["request"];

const MAX_TOPIC_SENTENCES = 5;
const MAX_FALLBACK_WORDS = 8;

type PracticeMode = "loading" | "sentences" | "word_fallback" | "retry_words" | "summary";

type WordRecallEntry = {
	target: SentenceWordTarget;
	outcome?: WordRecallOutcome;
};

function wordToTarget(topicId: string, word: StudyWord): SentenceWordTarget {
	return {
		entryId: word.id,
		topicId,
		word: word.word,
		cameraExempt: word.cameraExempt,
		definition: usableDefinition(word.definition) || undefined,
		videoPath: word.videoPath,
		posterPath: word.posterPath,
		signTemplate: word.signTemplate,
	};
}

function TopicSentencePracticeInner({
	topicId,
	page,
	pages,
	wordLookup,
	assignmentId,
	request,
	back,
	skip,
	done,
	onCompleted,
}: {
	topicId: string;
	accountId: string | null;
	page: number;
	pages: number;
	wordLookup: ReadonlyMap<string, StudyWord>;
	initialSessionId?: string;
	storageScope?: string;
	assignmentId?: string;
	request: RequestFn;
	back: () => void;
	skip: () => void;
	done: () => void;
	onUnavailable: () => void;
	onCompleted: (result: PracticeCompletionResult) => void;
}) {
	const t = useT("learningStudy");
	const validAssignmentId = assignmentId && isObjectId(assignmentId) ? assignmentId.toLowerCase() : undefined;
	const [mode, setMode] = useState<PracticeMode>("loading");
	const [policy, setPolicy] = useState<CameraPolicy>(DEFAULT_CAMERA_POLICY);
	const [sentenceStates, setSentenceStates] = useState<SentenceSequenceState[]>([]);
	const [sentenceIndex, setSentenceIndex] = useState(0);
	const [sentenceSaving, setSentenceSaving] = useState(false);
	const [sentenceSaveError, setSentenceSaveError] = useState("");
	const [wordEntries, setWordEntries] = useState<WordRecallEntry[]>([]);
	const [wordIndex, setWordIndex] = useState(0);
	const [retryEntries, setRetryEntries] = useState<WordRecallEntry[]>([]);
	const [retryIndex, setRetryIndex] = useState(0);
	const [usedWordFallback, setUsedWordFallback] = useState(false);

	const headingRef = useRef<HTMLHeadingElement>(null);
	const promotedRef = useRef<Set<string>>(new Set());
	const sentenceStatesRef = useRef<SentenceSequenceState[]>([]);
	sentenceStatesRef.current = sentenceStates;
	const attemptPromisesRef = useRef<Map<string, Promise<boolean>>>(new Map());
	const consumedAttemptIdsRef = useRef<Set<string>>(new Set());
	const pendingSentenceSaveRef = useRef<{
		index: number;
		attemptId: string;
		state: SentenceSequenceState;
	} | null>(null);
	const onCompletedRef = useRef(onCompleted);
	onCompletedRef.current = onCompleted;
	const wordLookupRef = useRef(wordLookup);
	wordLookupRef.current = wordLookup;

	const promotePassedWords = useCallback(
		async (entryIds: readonly string[]) => {
			const updated: PracticeCompletionResult["updated"] = [];
			for (const entryId of entryIds) {
				if (promotedRef.current.has(entryId)) continue;
				const item = wordLookupRef.current.get(entryId);
				if (item?.stage !== "LEARNING") continue;
				try {
					await request(`/api/v1/learning/words/${entryId}/progress`, record, {
						method: "PATCH",
						body: {
							stage: "REMEMBERED",
							...(validAssignmentId ? { assignmentId: validAssignmentId } : {}),
						},
					});
					promotedRef.current.add(entryId);
					updated.push({ entryId, stage: "REMEMBERED", nextReviewAt: null, promoted: true });
				} catch {
					// Best-effort promotion; words already in REVIEW require a ReviewQuiz.
				}
			}
			if (updated.length > 0) {
				onCompletedRef.current({
					summary: { score: updated.length, total: updated.length },
					updated,
				});
			}
		},
		[request, validAssignmentId],
	);

	const loadPractice = useCallback(
		async (signal: AbortSignal) => {
			setMode("loading");
			setSentenceIndex(0);
			setWordIndex(0);
			setRetryIndex(0);
			setUsedWordFallback(false);
			setSentenceSaving(false);
			setSentenceSaveError("");
			pendingSentenceSaveRef.current = null;

			const loadedPolicy = await getCameraPolicy(request, signal).catch(() => DEFAULT_CAMERA_POLICY);
			if (signal.aborted) return;
			setPolicy(loadedPolicy);

			let builtSentences: SentenceReviewItem[] = [];
			try {
				const sentenceData = await fetchTopicCameraSentences(request, topicId, signal, validAssignmentId);
				if (signal.aborted) return;
				const unlocked = sentenceData.units.filter((u) => !u.locked).slice(0, MAX_TOPIC_SENTENCES);
				builtSentences = unlocked.map((unit) => {
					const item = cameraSentenceUnitToReviewItem(unit);
					return {
						...item,
						words: item.words.map((w) => {
							const known = wordLookupRef.current.get(w.entryId);
							if (!known) return w;
							return {
								...w,
								...(!w.definition ? { definition: usableDefinition(known.definition) || undefined } : {}),
								...(w.cameraExempt === undefined && known.cameraExempt !== undefined
									? { cameraExempt: known.cameraExempt }
									: {}),
							};
						}),
					};
				});
			} catch {
				builtSentences = [];
			}

			if (signal.aborted) return;

			if (builtSentences.length > 0) {
				setSentenceStates(builtSentences.map(createSentenceSequenceState));
				setMode("sentences");
				return;
			}

			// Fallback when topic has no unlocked sentence units: camera recall of the topic's words (as in B).
			const fallbackTargets = [...wordLookupRef.current.values()]
				.slice(0, MAX_FALLBACK_WORDS)
				.map((w) => ({ target: wordToTarget(topicId, w) }));
			setWordEntries(fallbackTargets);
			setUsedWordFallback(true);
			setMode(fallbackTargets.length > 0 ? "word_fallback" : "summary");
		},
		[request, topicId, validAssignmentId],
	);

	useEffect(() => {
		const controller = new AbortController();
		void loadPractice(controller.signal);
		return () => controller.abort();
	}, [loadPractice]);

	const persistCameraAttempt = useCallback(
		(targetTopicId: string, info: CameraRecallScoredInfo): Promise<boolean> => {
			if (info.outcome.mode !== "camera" || !info.payload) return Promise.resolve(false);
			const payload = validAssignmentId
				? { ...info.payload, assignmentId: validAssignmentId }
				: info.payload;
			const promise = submitCameraAttempt(request, targetTopicId || topicId, payload)
				.then(() => true)
				.catch(() => false);
			attemptPromisesRef.current.set(payload.attemptId, promise);
			return promise;
		},
		[request, topicId, validAssignmentId],
	);

	const saveCompletedSentence = useCallback(
		async (idx: number, completedState: SentenceSequenceState, attemptId: string) => {
			if (completedState.chips.length === 0) return;
			pendingSentenceSaveRef.current = { index: idx, attemptId, state: completedState };
			setSentenceSaving(true);
			setSentenceSaveError("");
			try {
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
				pendingSentenceSaveRef.current = { index: idx, attemptId, state: resolvedState };
				const words = buildSentenceCameraReviewWords(resolvedState, consumedAttemptIdsRef.current);
				const result = await submitSentenceCameraReview(request, resolvedState.unitId, {
					attemptId,
					contentVersion: resolvedState.contentVersion,
					progressAttempts: resolvedState.progressAttempts,
					mode: "LEARN",
					...(validAssignmentId ? { assignmentId: validAssignmentId } : {}),
					words,
				});
				for (const w of words) {
					if (w.source === "CAMERA") consumedAttemptIdsRef.current.add(w.cameraAttemptId);
				}
				pendingSentenceSaveRef.current = null;
				setSentenceStates((prev) =>
					prev.map((s, i) =>
						i === idx ? { ...s, progressAttempts: result.progressAttempts, submitted: true } : s,
					),
				);
			} catch (err) {
				const classified = classifySentenceError(err);
				setSentenceSaveError(classified.message || t("srSaveFailed"));
				if (classified.reloadUnits) {
					const controller = new AbortController();
					void loadPractice(controller.signal);
				}
			} finally {
				setSentenceSaving(false);
			}
		},
		[loadPractice, request, t, validAssignmentId],
	);

	const handleSentenceWordScored = useCallback(
		(wordEntryId: string, info: CameraRecallScoredInfo, wordTopicId?: string) => {
			const current = sentenceStatesRef.current[sentenceIndex];
			const targetTopicId = wordTopicId || current?.chips[current.activeIndex]?.topicId || current?.topicId || topicId;
			const savedPromise = persistCameraAttempt(targetTopicId, info);
			// Only promote LEARNING words after verified server camera PASS — never on self-check.
			if (info.outcome.mode === "camera" && info.outcome.passed && info.payload) {
				void savedPromise.then((saved) => {
					if (saved) void promotePassedWords([wordEntryId]);
				});
			}
			if (!current) return;
			const next = recordSentenceWordOutcome(current, info.outcome);
			const nextStates = sentenceStatesRef.current.map((state, idx) =>
				idx === sentenceIndex ? next : state,
			);
			sentenceStatesRef.current = nextStates;
			setSentenceStates(nextStates);
			if (next.completed && next.chips.length > 0) {
				void saveCompletedSentence(sentenceIndex, next, generateAttemptId());
			}
		},
		[persistCameraAttempt, promotePassedWords, saveCompletedSentence, sentenceIndex, topicId],
	);

	const handleSelectSentenceWordRetry = useCallback(
		(chipIndex: number) => {
			setSentenceSaveError("");
			pendingSentenceSaveRef.current = null;
			const current = sentenceStatesRef.current[sentenceIndex];
			if (!current) return;
			const next = retrySentenceWordAt(current, chipIndex);
			const nextStates = sentenceStatesRef.current.map((state, idx) =>
				idx === sentenceIndex ? next : state,
			);
			sentenceStatesRef.current = nextStates;
			setSentenceStates(nextStates);
		},
		[sentenceIndex],
	);

	const handleAdvanceSentence = useCallback(() => {
		setSentenceSaveError("");
		pendingSentenceSaveRef.current = null;
		if (sentenceIndex + 1 < sentenceStates.length) {
			setSentenceIndex((prev) => prev + 1);
		} else {
			setMode("summary");
			window.requestAnimationFrame(() => headingRef.current?.focus());
		}
	}, [sentenceIndex, sentenceStates.length]);

	const handleWordFallbackResult = useCallback(
		(info: CameraRecallScoredInfo) => {
			const active = wordEntries[wordIndex];
			const savedPromise = persistCameraAttempt(active?.target.topicId || topicId, info);
			if (active && info.outcome.mode === "camera" && info.outcome.passed && info.payload) {
				void savedPromise.then((saved) => {
					if (saved) void promotePassedWords([active.target.entryId]);
				});
			}
			setWordEntries((prev) =>
				prev.map((entry, idx) => (idx === wordIndex ? { ...entry, outcome: info.outcome } : entry)),
			);
		},
		[persistCameraAttempt, promotePassedWords, topicId, wordEntries, wordIndex],
	);

	const handleAdvanceWordFallback = useCallback(() => {
		if (wordIndex + 1 < wordEntries.length) {
			setWordIndex((prev) => prev + 1);
		} else {
			setMode("summary");
			window.requestAnimationFrame(() => headingRef.current?.focus());
		}
	}, [wordEntries.length, wordIndex]);

	const handleRetryWordResult = useCallback(
		(info: CameraRecallScoredInfo) => {
			const active = retryEntries[retryIndex];
			const savedPromise = persistCameraAttempt(active?.target.topicId || topicId, info);
			if (active && info.outcome.mode === "camera" && info.outcome.passed && info.payload) {
				void savedPromise.then((saved) => {
					if (saved) void promotePassedWords([active.target.entryId]);
				});
			}
			setRetryEntries((prev) =>
				prev.map((entry, idx) => (idx === retryIndex ? { ...entry, outcome: info.outcome } : entry)),
			);
		},
		[persistCameraAttempt, promotePassedWords, retryEntries, retryIndex, topicId],
	);

	const handleAdvanceRetryWord = useCallback(() => {
		if (retryIndex + 1 < retryEntries.length) {
			setRetryIndex((prev) => prev + 1);
		} else {
			setMode("summary");
			window.requestAnimationFrame(() => headingRef.current?.focus());
		}
	}, [retryEntries.length, retryIndex]);

	const doneLabel = page < pages ? t("continueLearning") : t("finishTopic");

	if (mode === "loading") {
		return (
			<section className="study-panel" role="status" data-testid="topic-sentence-practice-loading">
				<h1 ref={headingRef} tabIndex={-1}>
					{t("preparingPractice")}
				</h1>
				<span className="app-skeleton-line app-skeleton-title" />
				<span className="app-skeleton-line app-skeleton-mid" />
			</section>
		);
	}

	if (mode === "sentences" && sentenceStates[sentenceIndex]) {
		const activeSentence = sentenceStates[sentenceIndex];
		return (
			<section className="study-panel cr-shell" data-testid="topic-sentence-practice">
				<div className="study-practice-heading">
					<span className="study-pill">
						<BookOpen size={15} aria-hidden="true" />
						{t("srEndOfTopicBadge")}
					</span>
					<span>
						{t("srSentenceCounter", { current: sentenceIndex + 1, total: sentenceStates.length })}
					</span>
				</div>

				<SentenceCameraStage
					state={activeSentence}
					sentenceIndex={sentenceIndex}
					totalSentences={sentenceStates.length}
					policy={policy}
					saving={sentenceSaving}
					saveError={sentenceSaveError}
					onRetrySave={() => {
						const pending = pendingSentenceSaveRef.current;
						if (pending) {
							void saveCompletedSentence(pending.index, pending.state, pending.attemptId);
						}
					}}
					onWordScored={handleSentenceWordScored}
					onSelectWordForRetry={handleSelectSentenceWordRetry}
					onAdvanceSentence={handleAdvanceSentence}
				/>

				<footer className="study-footer">
					<button type="button" className="study-button" onClick={back}>
						<ArrowLeft size={17} aria-hidden="true" />
						{t("backToLesson")}
					</button>
					<button type="button" className="study-button study-button-subtle" onClick={skip}>
						{t("later")}
					</button>
				</footer>
			</section>
		);
	}

	if (mode === "word_fallback" && wordEntries[wordIndex]) {
		const current = wordEntries[wordIndex];
		return (
			<section className="study-panel cr-shell" data-testid="topic-word-camera-practice">
				<div className="study-practice-heading">
					<span className="study-pill">
						<Camera size={15} aria-hidden="true" />
						{t("srEndOfTopicWordFallbackBadge")}
					</span>
					<span>
						{t("srWordCounter", { current: wordIndex + 1, total: wordEntries.length })}
					</span>
				</div>

				<p className="study-note" role="status" data-testid="topic-no-sentences-fallback">
					{t("srNoSentencesNotice")}
				</p>

				<CameraRecallCard
					key={`fb-${current.target.entryId}`}
					entryId={current.target.entryId}
					word={current.target.word}
					meaning={current.target.definition}
					sampleVideoUrl={current.target.videoPath}
					samplePosterUrl={current.target.posterPath}
					signTemplate={current.target.signTemplate}
					cameraExempt={current.target.cameraExempt}
					policy={policy}
					initialOutcome={current.outcome}
					continueLabel={
						wordIndex + 1 < wordEntries.length ? t("crContinue") : t("srSeeSummary")
					}
					onResult={handleWordFallbackResult}
					onContinue={handleAdvanceWordFallback}
				/>

				<footer className="study-footer">
					<button type="button" className="study-button" onClick={back}>
						<ArrowLeft size={17} aria-hidden="true" />
						{t("backToLesson")}
					</button>
					<button type="button" className="study-button study-button-subtle" onClick={skip}>
						{t("later")}
					</button>
				</footer>
			</section>
		);
	}

	if (mode === "retry_words" && retryEntries[retryIndex]) {
		const current = retryEntries[retryIndex];
		return (
			<section className="study-panel cr-shell" data-testid="topic-retry-words-practice">
				<div className="study-practice-heading">
					<span className="study-pill">
						<RotateCcw size={15} aria-hidden="true" />
						{t("srRetryModeBadge")}
					</span>
					<span>
						{t("srWordCounter", { current: retryIndex + 1, total: retryEntries.length })}
					</span>
				</div>

				<CameraRecallCard
					key={`retry-${current.target.entryId}`}
					entryId={current.target.entryId}
					word={current.target.word}
					meaning={current.target.definition}
					sampleVideoUrl={current.target.videoPath}
					samplePosterUrl={current.target.posterPath}
					signTemplate={current.target.signTemplate}
					cameraExempt={current.target.cameraExempt}
					policy={policy}
					initialOutcome={current.outcome}
					continueLabel={
						retryIndex + 1 < retryEntries.length ? t("crContinue") : t("srSeeSummary")
					}
					onResult={handleRetryWordResult}
					onContinue={handleAdvanceRetryWord}
				/>
			</section>
		);
	}

	// SUMMARY VIEW
	const sentenceSummary = summarizeSentenceStates(sentenceStates);
	const fallbackPassed = wordEntries.filter((e) => e.outcome?.passed).length;
	const fallbackFailed = wordEntries.filter((e) => e.outcome && !e.outcome.passed);
	const retryWords = usedWordFallback
		? fallbackFailed.map((e) => ({
				entryId: e.target.entryId,
				topicId,
				word: e.target.word,
			}))
		: sentenceSummary.retryWords;

	function startRetryMissed() {
		const targets: WordRecallEntry[] = retryWords.map((item) => {
			const chipMatch = sentenceStates
				.flatMap((s) => s.chips)
				.find((c) => c.entryId === item.entryId);
			const known = wordLookupRef.current.get(item.entryId);
			const targetTopicId = chipMatch?.topicId || item.topicId || topicId;
			return {
				target: known
					? {
							...wordToTarget(targetTopicId, known),
							...(chipMatch?.cameraExempt !== undefined ? { cameraExempt: chipMatch.cameraExempt } : {}),
						}
					: {
							entryId: item.entryId,
							topicId: targetTopicId,
							word: item.word,
							cameraExempt: chipMatch?.cameraExempt,
							definition: chipMatch?.definition,
							videoPath: chipMatch?.videoPath,
							posterPath: chipMatch?.posterPath,
							signTemplate: chipMatch?.signTemplate ?? null,
						},
			};
		});
		if (targets.length === 0) return;
		setRetryEntries(targets);
		setRetryIndex(0);
		setMode("retry_words");
	}

	return (
		<section className="study-panel cr-shell" data-testid="topic-sentence-summary">
			<div className="cr-prompt-card">
				<span className="cr-launchpad-icon" aria-hidden="true" style={{ marginInline: "auto" }}>
					<CheckCircle2 size={28} />
				</span>
				<h1 ref={headingRef} tabIndex={-1}>
					{t("srSummaryTitle")}
				</h1>
				{retryWords.length === 0 && <p className="cr-prompt-meaning">{t("srSummaryAllGood")}</p>}
			</div>

			<dl className="sr-summary-stats">
				{!usedWordFallback && (
					<div className="sr-summary-stat">
						<dt>{t("srSummarySentencesStat")}</dt>
						<dd>
							{sentenceSummary.passedSentences}/{sentenceSummary.totalSentences}
						</dd>
					</div>
				)}
				<div className="sr-summary-stat">
					<dt>{t("srSummaryWordsStat")}</dt>
					<dd>
						{usedWordFallback
							? `${fallbackPassed}/${wordEntries.length}`
							: `${sentenceSummary.passedWords}/${sentenceSummary.totalWords}`}
					</dd>
				</div>
			</dl>

			{retryWords.length > 0 && (
				<div className="cr-camera-card" data-testid="topic-summary-retry-list">
					<h2>{t("srSummaryRetryHeading", { count: retryWords.length })}</h2>
					<ul className="sr-retry-list">
						{retryWords.map((item) => (
							<li key={item.entryId} className="sr-retry-pill" lang="vi">
								{item.word}
							</li>
						))}
					</ul>
					<div className="cr-actions">
						<Button type="button" onClick={startRetryMissed} data-testid="topic-summary-retry-btn">
							<RotateCcw size={17} aria-hidden="true" />
							{t("srRetryFailedWords", { count: retryWords.length })}
						</Button>
					</div>
				</div>
			)}

			<div className="study-footer">
				<div className="study-footer-group">
					<button
						type="button"
						className="study-button"
						onClick={() => {
							const controller = new AbortController();
							void loadPractice(controller.signal);
						}}
					>
						<RotateCcw size={17} aria-hidden="true" />
						{t("srRestartPractice")}
					</button>
				</div>
				<button type="button" className="study-button primary" onClick={done}>
					{doneLabel}
					<ArrowRight size={17} aria-hidden="true" />
				</button>
			</div>
		</section>
	);
}

export default function TopicSentencePractice(
	props: Parameters<typeof TopicSentencePracticeInner>[0],
) {
	return (
		<LearningStudyMessages>
			<TopicSentencePracticeInner {...props} />
		</LearningStudyMessages>
	);
}
