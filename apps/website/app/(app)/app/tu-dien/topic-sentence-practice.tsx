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
	getCameraPolicy,
	submitCameraAttempt,
} from "../../../../lib/camera-practice-api";
import { useT } from "../../../../lib/i18n/client";
import { usableDefinition } from "../../../../lib/learning-text";
import type { PracticeCompletionResult } from "../../../../lib/practice-session-api";
import {
	fetchTopicSentences,
	startSentenceExercise,
} from "../../../../lib/sentence-api";
import { CameraRecallCard, type CameraRecallScoredInfo } from "./on-tap/camera-recall-card";
import {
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
	request: RequestFn;
	back: () => void;
	skip: () => void;
	done: () => void;
	onUnavailable: () => void;
	onCompleted: (result: PracticeCompletionResult) => void;
}) {
	const t = useT("learningStudy");
	const [mode, setMode] = useState<PracticeMode>("loading");
	const [policy, setPolicy] = useState<CameraPolicy>(DEFAULT_CAMERA_POLICY);
	const [sentenceStates, setSentenceStates] = useState<SentenceSequenceState[]>([]);
	const [sentenceIndex, setSentenceIndex] = useState(0);
	const [wordEntries, setWordEntries] = useState<WordRecallEntry[]>([]);
	const [wordIndex, setWordIndex] = useState(0);
	const [retryEntries, setRetryEntries] = useState<WordRecallEntry[]>([]);
	const [retryIndex, setRetryIndex] = useState(0);
	const [usedWordFallback, setUsedWordFallback] = useState(false);

	const headingRef = useRef<HTMLHeadingElement>(null);
	const promotedRef = useRef<Set<string>>(new Set());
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
						body: { stage: "REMEMBERED" },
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
		[request],
	);

	const loadPractice = useCallback(
		async (signal: AbortSignal) => {
			setMode("loading");
			setSentenceIndex(0);
			setWordIndex(0);
			setRetryIndex(0);
			setUsedWordFallback(false);

			const loadedPolicy = await getCameraPolicy(request, signal).catch(() => DEFAULT_CAMERA_POLICY);
			if (signal.aborted) return;
			setPolicy(loadedPolicy);

			let builtSentences: SentenceReviewItem[] = [];
			try {
				const sentenceData = await fetchTopicSentences(request, topicId, signal);
				if (signal.aborted) return;
				const unlocked = sentenceData.units.filter((u) => !u.locked).slice(0, MAX_TOPIC_SENTENCES);
				for (const unit of unlocked) {
					let words: SentenceWordTarget[] = [];
					if (unit.availableExerciseTypes.includes("ARRANGE_SIGNS")) {
						try {
							const ex = await startSentenceExercise(request, unit.id, "ARRANGE_SIGNS", signal);
							if (signal.aborted) return;
							words = ex.options.map((opt) => {
								const known = wordLookupRef.current.get(opt.id);
								return known
									? wordToTarget(topicId, known)
									: { entryId: opt.id, topicId, word: opt.text };
							});
						} catch {
							// Fall back to whole-sentence self-check if ARRANGE_SIGNS cannot be started.
						}
					}
					const sentenceText =
						words.length > 0 ? words.map((w) => w.word).join(" ") : unit.title;
					builtSentences.push({
						unitId: unit.id,
						topicId,
						title: unit.title,
						sentenceText,
						videoUrl: unit.videoUrl,
						words,
					});
				}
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
		[request, topicId],
	);

	useEffect(() => {
		const controller = new AbortController();
		void loadPractice(controller.signal);
		return () => controller.abort();
	}, [loadPractice]);

	const persistCameraAttempt = useCallback(
		(info: CameraRecallScoredInfo) => {
			if (!info.payload) return;
			void submitCameraAttempt(request, topicId, info.payload).catch(() => {
				// Best-effort attempt telemetry; never blocks the learner from advancing.
			});
		},
		[request, topicId],
	);

	const handleSentenceWordScored = useCallback(
		(wordEntryId: string, info: CameraRecallScoredInfo) => {
			persistCameraAttempt(info);
			if (info.outcome.passed) {
				void promotePassedWords([wordEntryId]);
			}
			setSentenceStates((prev) =>
				prev.map((state, idx) =>
					idx === sentenceIndex ? recordSentenceWordOutcome(state, info.outcome) : state,
				),
			);
		},
		[persistCameraAttempt, promotePassedWords, sentenceIndex],
	);

	const handleSelectSentenceWordRetry = useCallback(
		(chipIndex: number) => {
			setSentenceStates((prev) =>
				prev.map((state, idx) =>
					idx === sentenceIndex ? retrySentenceWordAt(state, chipIndex) : state,
				),
			);
		},
		[sentenceIndex],
	);

	const handleAdvanceSentence = useCallback(() => {
		if (sentenceIndex + 1 < sentenceStates.length) {
			setSentenceIndex((prev) => prev + 1);
		} else {
			setMode("summary");
			window.requestAnimationFrame(() => headingRef.current?.focus());
		}
	}, [sentenceIndex, sentenceStates.length]);

	const handleWordFallbackResult = useCallback(
		(info: CameraRecallScoredInfo) => {
			persistCameraAttempt(info);
			const active = wordEntries[wordIndex];
			if (active && info.outcome.passed) {
				void promotePassedWords([active.target.entryId]);
			}
			setWordEntries((prev) =>
				prev.map((entry, idx) => (idx === wordIndex ? { ...entry, outcome: info.outcome } : entry)),
			);
		},
		[persistCameraAttempt, promotePassedWords, wordEntries, wordIndex],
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
			persistCameraAttempt(info);
			const active = retryEntries[retryIndex];
			if (active && info.outcome.passed) {
				void promotePassedWords([active.target.entryId]);
			}
			setRetryEntries((prev) =>
				prev.map((entry, idx) => (idx === retryIndex ? { ...entry, outcome: info.outcome } : entry)),
			);
		},
		[persistCameraAttempt, promotePassedWords, retryEntries, retryIndex],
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
			const known = wordLookupRef.current.get(item.entryId);
			return {
				target: known
					? wordToTarget(topicId, known)
					: { entryId: item.entryId, topicId, word: item.word },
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
