"use client";
import { sentenceMistakeTarget, sentenceMistakeUnavailableMessage } from "../../../../../../../lib/sentence-mistakes";

import {
	AlertTriangle,
	ArrowLeft,
	ArrowRight,
	BookOpen,
	CheckCircle2,
	ChevronDown,
	ChevronUp,
	ListChecks,
	LockKeyhole,
	MessageSquareText,
	Play,
	Repeat,
	RotateCcw,
	Sparkles,
	Trophy,
	X,
	XCircle,
} from "lucide-react";
import {
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { AppLink } from "../../../../../../../components/app-link";
import { useAppAccount } from "../../../../../../../components/app-session-guard";
import { Button } from "../../../../../../../components/ui-app/button";
import { todayReviewRoute, topicHref } from "../../../../../../../lib/app-routes";
import {
	buildTodayReviewPlan,
	fetchReviewQueue,
	REVIEW_SENTENCE_BATCH_LIMIT,
	type ReviewQueueData,
} from "../../../../../../../lib/learning-review-queue";
import {
	classifySentenceError,
	clearSentenceSessionSnapshot,
	fetchTopicSentences,
	fetchSentenceReviewDue,
	findNextUnlockedUnitId,
	isCompleteArrangement,
	isExerciseExpired,
	isFirstTryCorrectVerdict,
	mergeReplayedVerdict,
	moveArrangedItem,
	pickInitialSentenceUnitId,
	readSentenceSessionSnapshot,
	remainingWordsToUnlock,
	SENTENCE_EXERCISE_TYPE_LABELS,
	SENTENCE_UNIT_TYPE_LABELS,
	type SentenceAnswerPayload,
	type SentenceAnswerVerdict,
	type SentenceErrorInfo,
	type SentenceExerciseData,
	type SentenceExerciseType,
	type SentenceSessionVerdictEntry,
	type SentenceUnitItem,
	sentencePublicationLabels,
	sentenceSessionStorageKey,
	startSentenceExercise,
	submitSentenceAnswer,
	type TopicSentencesData,
	writeSentenceSessionSnapshot,
} from "../../../../../../../lib/sentence-api";
import {
	classifyVideoMediaError,
	classifyVideoPlayRejection,
	reloadAndPlayVideo,
	type VideoPlaybackError,
} from "../../../../../../../lib/video-playback";
import { useT } from "../../../../../../../lib/i18n/client";
import { useStudyLabel } from "../../../../../../../lib/i18n/study-label";
import { LearningError, LearningRefresh } from "../../../learn-controls";
import { decodeTopic, topicPageUrl } from "../../../learn-data";
import type { StudyWord } from "../../../study-model";
import "./sentence-unit.css";

const OPTION_KEYS = ["A", "B", "C", "D"] as const;
const PLAYBACK_RATES = [0.5, 0.75, 1] as const;

type PendingSubmission = {
	unitId: string;
	exerciseId: string;
	payload: SentenceAnswerPayload;
};

type SessionTally = {
	answered: number;
	correct: number;
	firstTryCorrect: number;
};

type TopicWordsContext = {
	name: string;
	enrolled: boolean;
	learningWords: StudyWord[];
	learningTotal: number;
};

function wordPracticeHref(topicId: string, word: StudyWord, enrolled: boolean): string {
	if (enrolled && word.studyPage) {
		const params = new URLSearchParams({
			topic: topicId,
			word: word.id,
			page: String(word.studyPage),
		});
		return `/app/tu-dien/dang-hoc?${params.toString()}`;
	}
	return topicHref(topicId);
}

function SentenceVideoPlayer({
	src,
	title,
}: {
	src: string;
	title: string;
}) {
	const t = useT("learningStudy");
	const label = useStudyLabel();
	const videoRef = useRef<HTMLVideoElement>(null);
	const replayBtnRef = useRef<HTMLButtonElement>(null);
	const retryBtnRef = useRef<HTMLButtonElement>(null);
	const attemptRef = useRef(0);
	const [rate, setRate] = useState<(typeof PLAYBACK_RATES)[number]>(1);
	const [loop, setLoop] = useState(false);
	const [error, setError] = useState<VideoPlaybackError | null>(null);
	const [retrying, setRetrying] = useState(false);
	const [statusText, setStatusText] = useState("");

	// biome-ignore lint/correctness/useExhaustiveDependencies: Reset playback error state when video source changes.
	useEffect(() => {
		attemptRef.current += 1;
		setError(null);
		setRetrying(false);
		setStatusText("");
	}, [src]);

	useEffect(() => {
		const video = videoRef.current;
		if (!video) return;
		video.playbackRate = rate;
		video.loop = loop;
	}, [rate, loop]);

	function handleRateChange(nextRate: (typeof PLAYBACK_RATES)[number]) {
		setRate(nextRate);
		if (videoRef.current) videoRef.current.playbackRate = nextRate;
		setStatusText(t("playbackSpeed", { rate: nextRate }));
	}

	async function runPlayback({
		forceReload,
		restoreFocusToPlayer,
	}: {
		forceReload: boolean;
		restoreFocusToPlayer: boolean;
	}) {
		const video = videoRef.current;
		if (!video) return;
		const attempt = ++attemptRef.current;
		const shouldReload =
			forceReload || Boolean(error) || Boolean(video.error) || video.readyState === 0;
		setRetrying(true);
		setStatusText(
			shouldReload ? t("reloadingSignVideo") : t("replayingSignVideo"),
		);
		try {
			await reloadAndPlayVideo(video, {
				forceReload: shouldReload,
				rate,
				loop,
			});
			if (attempt !== attemptRef.current) return;
			if (video.error) {
				setError(classifyVideoMediaError(video.error));
				setRetrying(false);
				setStatusText("");
				return;
			}
			setError(null);
			setRetrying(false);
			setStatusText(
				shouldReload ? t("signVideoReloaded") : t("replayingSignVideo2"),
			);
			if (restoreFocusToPlayer) {
				window.requestAnimationFrame(() => {
					(videoRef.current ?? replayBtnRef.current)?.focus();
				});
			}
		} catch (err: unknown) {
			if (attempt !== attemptRef.current) return;
			setRetrying(false);
			setStatusText("");
			setError((prev) => {
				const next = classifyVideoPlayRejection(err, video.error);
				if (
					prev &&
					!video.error &&
					next.kind === "play_rejected" &&
					(prev.kind === "network" ||
						prev.kind === "decode" ||
						prev.kind === "unsupported")
				) {
					return prev;
				}
				return next;
			});
			window.requestAnimationFrame(() => retryBtnRef.current?.focus());
		}
	}

	const showMediaErrorState = Boolean(error && !retrying);

	return (
		<section className="sentence-media" aria-label={t("signVideo", { title: title })}>
			<div className={`sentence-video-stage${showMediaErrorState ? " is-error" : ""}`}>
				<span className="sentence-media-tag">{t("videoOfARealSigner")}</span>
				{/* biome-ignore lint/a11y/useMediaCaption: Sentence clips are visual VSL recordings; meaning is deliberately withheld before submission. */}
				<video
					ref={videoRef}
					className="sentence-video"
					src={src}
					aria-label={`Video ${title}`}
					controls={!showMediaErrorState}
					playsInline
					preload="metadata"
					loop={loop}
					onLoadedMetadata={({ currentTarget }) => {
						currentTarget.playbackRate = rate;
						currentTarget.loop = loop;
					}}
					onLoadedData={({ currentTarget }) => {
						if (!currentTarget.error) {
							setError(null);
							setRetrying(false);
						}
					}}
					onPlaying={({ currentTarget }) => {
						if (!currentTarget.error) {
							setError(null);
							setRetrying(false);
						}
					}}
					onError={({ currentTarget }) => {
						setRetrying(false);
						setStatusText("");
						setError(classifyVideoMediaError(currentTarget.error));
					}}
				/>
				{showMediaErrorState && (
					<div className="sentence-video-fallback" aria-hidden="true" data-testid="sentence-video-fallback">
						<span className="sentence-video-fallback-icon">
							<AlertTriangle size={26} />
						</span>
						<span className="sentence-video-fallback-title">
							{t("couldnTPlayTheSign")}
						</span>
					</div>
				)}
			</div>

			<div className="sentence-video-controls">
				<fieldset className="sentence-speed-group">
					<legend className="sr-only">{t("videoPlaybackSpeed")}</legend>
					<span className="sentence-speed-label" aria-hidden="true">
						{t("speed")}
					</span>
					{PLAYBACK_RATES.map((value) => (
						<button
							key={value}
							type="button"
							className="sentence-ctrl-btn"
							aria-pressed={rate === value}
							onClick={() => handleRateChange(value)}
						>
							{value}×
						</button>
					))}
				</fieldset>

				<div className="sentence-speed-group">
					<button
						type="button"
						className="sentence-ctrl-btn"
						aria-pressed={loop}
						onClick={() =>
							setLoop((prev) => {
								const next = !prev;
								setStatusText(next ? t("videoLoopTurnedOn") : t("videoLoopTurnedOff"));
								return next;
							})
						}
					>
						<Repeat size={14} aria-hidden="true" />
						<span>{t("loop")}</span>
					</button>
					<button
						ref={replayBtnRef}
						type="button"
						className="sentence-ctrl-btn"
						disabled={retrying}
						onClick={() =>
							void runPlayback({
								forceReload: Boolean(error),
								restoreFocusToPlayer: false,
							})
						}
						data-testid="sentence-video-replay-btn"
					>
						<RotateCcw size={14} aria-hidden="true" />
						<span>{retrying ? t("loading") : t("watchAgain")}</span>
					</button>
				</div>
			</div>

			{error && (
				<div
					className="sentence-video-error"
					role="alert"
					data-testid="sentence-video-error"
					data-error-kind={error.kind}
				>
					<div className="sentence-video-error-copy">
						<AlertTriangle size={16} aria-hidden="true" />
						<span>{label(error.message)}</span>
					</div>
					<button
						ref={retryBtnRef}
						type="button"
						className="sentence-ctrl-btn sentence-video-retry-btn"
						disabled={retrying}
						onClick={() =>
							void runPlayback({
								forceReload: true,
								restoreFocusToPlayer: true,
							})
						}
						data-testid="sentence-video-retry-btn"
					>
						<RotateCcw size={14} aria-hidden="true" />
						<span>{retrying ? t("reloading") : t("tryReloading")}</span>
					</button>
				</div>
			)}

			<p
				className="sr-only"
				role="status"
				aria-live="polite"
				data-testid="sentence-video-status"
			>
				{statusText}
			</p>
		</section>
	);
}

function LockedSentencePanel({
	topicId,
	unit,
	topicContext,
}: {
	topicId: string;
	unit: SentenceUnitItem;
	topicContext?: TopicWordsContext;
}) {
	const t = useT("learningStudy");
	const _label = useStudyLabel();
	const missingCount = remainingWordsToUnlock(unit.unlock);
	const fillPct =
		unit.unlock.required > 0
			? Math.min(100, Math.round((unit.unlock.remembered / unit.unlock.required) * 100))
			: 0;
	const thresholdPct =
		unit.unlock.required > 0
			? Math.min(100, Math.round((unit.unlock.threshold / unit.unlock.required) * 100))
			: 80;

	const practiceTopicHref = topicContext?.enrolled
		? `/app/tu-dien/dang-hoc?topic=${topicId}`
		: topicHref(topicId);

	return (
		<section
			className="sentence-panel sentence-locked"
			aria-labelledby="sentence-locked-heading"
			data-testid="sentence-locked-panel"
		>
			<div className="sentence-locked-head">
				<span className="sentence-locked-icon" aria-hidden="true">
					<LockKeyhole size={24} />
				</span>
				<div className="sentence-locked-copy">
					<h2 id="sentence-locked-heading">
						{unit.lockReason === "CONTENT_UNAVAILABLE"
							? t("sentenceLessonTemporarilyUnavailable")
							: t("thisSentenceLessonIsnT")}
					</h2>
					<p>
						{unit.lockReason === "CONTENT_UNAVAILABLE"
							? t("someOfThisSentenceS")
							: t("rememberAtLeastComponentWords", { threshold: unit.unlock.threshold, required: unit.unlock.required, title: unit.title })}
					</p>
				</div>
			</div>

			{unit.lockReason === "WORDS_REQUIRED" && (
				<>
					<div className="sentence-unlock-meter-wrap">
						<div className="sentence-unlock-stats">
							<span>
								{t("remembered")}
								<strong>
									{unit.unlock.remembered}/{unit.unlock.required}
								</strong>{t("componentWords")}
							</span>
							<span>
								{missingCount > 0 ? (
									<>
										{t("stillNeed")} <strong>{t("other7", { count: missingCount })}</strong> {t("toReachTheWordMark", { threshold: unit.unlock.threshold })}
									</>
								) : (
									<>{t("reachedTheWordMark", { threshold: unit.unlock.threshold })}</>
								)}
							</span>
						</div>
						<div
							className="sentence-unlock-bar-box"
							role="progressbar"
							aria-valuenow={unit.unlock.remembered}
							aria-valuemin={0}
							aria-valuemax={unit.unlock.required || 1}
							aria-label={t("rememberedOfComponentWordsAt", { remembered: unit.unlock.remembered, required: unit.unlock.required, threshold: unit.unlock.threshold })}
						>
							<span className="sentence-unlock-bar-fill" style={{ width: `${fillPct}%` }} />
							<span
								className="sentence-unlock-marker"
								style={{ left: `${thresholdPct}%` }}
								title={t("unlockMarkWords80", { threshold: unit.unlock.threshold, required: unit.unlock.required })}
								aria-hidden="true"
							/>
						</div>
					</div>

					{topicContext && topicContext.learningWords.length > 0 && (
						<div className="sentence-missing-words" data-testid="sentence-missing-words">
							<h3>
								{t("wordsNotYetRememberedInTopic")}
								{topicContext.learningTotal > topicContext.learningWords.length
									? t("showing", { shown: topicContext.learningWords.length, total: topicContext.learningTotal })
									: ` (${topicContext.learningWords.length})`}
							</h3>
							<p className="sentence-missing-note">
								{t("chooseAWordBelowTo")}
							</p>
							<div className="sentence-missing-grid">
								{topicContext.learningWords.map((word) => (
									<AppLink
										key={word.id}
										href={wordPracticeHref(topicId, word, topicContext.enrolled)}
										className="sentence-missing-link"
										data-testid="sentence-missing-word-link"
									>
										<BookOpen size={14} aria-hidden="true" />
										<span>{word.word}</span>
									</AppLink>
								))}
							</div>
						</div>
					)}
				</>
			)}

			<div className="sentence-locked-actions">
				<Button className="sentence-action-btn" asChild>
					<AppLink href={practiceTopicHref} data-testid="sentence-locked-practice-cta">
						<Play size={16} aria-hidden="true" />
						<span>
							{unit.lockReason === "WORDS_REQUIRED" ? t("practiceWordsToUnlock") : t("backToTopic")}
						</span>
					</AppLink>
				</Button>
				{unit.lockReason === "WORDS_REQUIRED" && topicContext?.enrolled && (
					<Button variant="outline" className="sentence-action-btn" asChild>
						<AppLink href={topicHref(topicId)}>{t("seeWordList")}</AppLink>
					</Button>
				)}
			</div>
		</section>
	);
}

function SentenceCompletionView({
	topicId,
	topicName,
	data,
	tally,
	reviewOnly = false,
	fromTodayReview = false,
	todayQueue,
	onRestart,
	onSelectUnit,
}: {
	topicId: string;
	topicName: string;
	data: TopicSentencesData;
	tally: SessionTally;
	reviewOnly?: boolean;
	fromTodayReview?: boolean;
	todayQueue?: ReviewQueueData;
	onRestart: () => void;
	onSelectUnit: (unitId: string) => void;
}) {
	const t = useT("learningStudy");
	const label = useStudyLabel();
	const headingRef = useRef<HTMLHeadingElement>(null);
	const lockedCount = data.summary.total - data.summary.unlocked;
	const allUnderstood = data.summary.total > 0 && data.summary.meaningCorrect >= data.summary.total;
	const todayPlan = todayQueue ? buildTodayReviewPlan(todayQueue) : null;
	const todaySummary = todayPlan?.summary ?? null;
	const dailyGoalReached = Boolean(
		fromTodayReview && todaySummary && todaySummary.remaining === 0,
	);
	const batchTotalDue = data.totalDue ?? data.units.length;
	const remainingBeyondBatch = Math.max(0, batchTotalDue - data.units.length);
	const hasMoreSentences =
		(remainingBeyondBatch > 0 ||
			Boolean(todayPlan?.canStartSentenceSession) ||
			tally.answered > tally.correct);
	const returnToToday = fromTodayReview;

	useEffect(() => {
		window.requestAnimationFrame(() => headingRef.current?.focus());
	}, []);

	return (
		<section
			className="sentence-panel sentence-completion"
			aria-labelledby="sentence-completion-heading"
			data-testid="sentence-completion"
		>
			<div className="sentence-completion-hero">
				<span className="sentence-completion-icon" aria-hidden="true">
					<Trophy size={30} />
				</span>
				<h1 id="sentence-completion-heading" ref={headingRef} tabIndex={-1}>
					{reviewOnly
						? dailyGoalReached
							? t("youVeReachedTodayS")
							: t("reviewRoundComplete")
						: allUnderstood
							? t("sentenceLessonsComplete")
							: t("unlockedSentencesComplete")}
				</h1>
				<p>
					{reviewOnly ? (
						dailyGoalReached && todaySummary ? (
							t("todaySProgressReachedYou", { done: todaySummary.reviewedToday ?? 0, limit: todaySummary.dailyLimit ?? 0 })
						) : (
							<>
								{t("reviewRoundFinished", { count: data.units.length })}
								{remainingBeyondBatch > 0
									? t("totalSentencesDueInThe", { total: batchTotalDue, remaining: remainingBeyondBatch })
									: ". "}
								{todaySummary &&
								todaySummary.reviewedToday !== null &&
								todaySummary.dailyLimit !== null
									? t("todaySProgressLeft", { done: todaySummary.reviewedToday, limit: todaySummary.dailyLimit, remaining: todaySummary.remaining ?? 0 })
									: t("sentenceSpacedRepetitionReviewsAre")}
							</>
						)
					) : (
						<>
							{topicName ? t("topic2", { name: topicName }) : ""}
							{lockedCount > 0
								? t("youVeFinishedTheSentences", { count: lockedCount })
								: t("youVeFinishedEverySentence")}
						</>
					)}
				</p>
			</div>

			{reviewOnly && todaySummary && (
				<div
					className="sentence-today-context"
					data-tone={dailyGoalReached ? "cap" : undefined}
					data-testid="sentence-completion-today-status"
					role="status"
				>
					<span>
						{dailyGoalReached
							? t("todaySReviewGoalReached", { done: todaySummary.reviewedToday ?? 0, limit: todaySummary.dailyLimit ?? 0 })
							: todaySummary.reviewedToday !== null && todaySummary.dailyLimit !== null
								? t("todaySReviewLeft", { done: todaySummary.reviewedToday, limit: todaySummary.dailyLimit, remaining: todaySummary.remaining ?? 0 })
								: t("theTodaySReviewQueue")}
					</span>
					{!dailyGoalReached && todayPlan?.canStartWordSession && (
						<span>{t("otherDueInTodayS", { count: todaySummary.wordItemCount })}</span>
					)}
				</div>
			)}

			<dl className="sentence-completion-stats" aria-label={t("sentenceLessonStats")}>
				<div className="sentence-stat-box is-accent">
					<dt>{reviewOnly ? t("correctThisSession") : t("sentencesUnderstood")}</dt>
					<dd>
						{reviewOnly
							? `${tally.correct}/${tally.answered}`
							: `${data.summary.meaningCorrect}/${data.summary.total}`}
					</dd>
				</div>
				<div className="sentence-stat-box">
					<dt>{t("correctOnFirstTryThis")}</dt>
					<dd>
						{tally.firstTryCorrect}/{tally.answered}
					</dd>
				</div>
				<div className="sentence-stat-box">
					<dt>{reviewOnly ? t("sentencesThisRound") : t("sentencesUnlocked")}</dt>
					<dd>
						{reviewOnly
							? remainingBeyondBatch > 0
								? `${data.units.length}/${batchTotalDue}`
								: `${data.units.length}`
							: `${data.summary.unlocked}/${data.summary.total}`}
					</dd>
				</div>
			</dl>

			<ul className="sentence-completion-list" aria-label={t("statusOfEachSentenceLesson")}>
				{data.units.map((unit) => (
					<li key={unit.id} className="sentence-completion-item">
						<span>
							<strong>{unit.title}</strong> · {label(SENTENCE_UNIT_TYPE_LABELS[unit.type])}
						</span>
						{unit.locked ? (
							<button
								type="button"
								className="sentence-ctrl-btn"
								onClick={() => onSelectUnit(unit.id)}
							>
								<LockKeyhole size={13} aria-hidden="true" />
								<span>{t("seeUnlockRequirements")}</span>
							</button>
						) : unit.progress?.meaningCorrect ? (
							<span className="sentence-pill tone-done">
								<CheckCircle2 size={13} aria-hidden="true" />
								{t("understood")}
							</span>
						) : (
							<button
								type="button"
								className="sentence-ctrl-btn"
								onClick={() => onSelectUnit(unit.id)}
							>
								<span>{t("keepPracticing")}</span>
							</button>
						)}
					</li>
				))}
			</ul>

			<div className="sentence-completion-actions">
				{returnToToday ? (
					<>
						<Button className="sentence-action-btn" asChild data-testid="sentence-return-today-btn">
							<AppLink href={todayReviewRoute.next}>
								<ArrowLeft size={16} aria-hidden="true" />
								<span>
									{!dailyGoalReached && todayPlan?.canStartWordSession
										? t("backToTodaySReview", { count: todaySummary?.wordItemCount ?? 0 })
										: t("backToTodaySReview2")}
								</span>
							</AppLink>
						</Button>
						{hasMoreSentences && (
							<Button
								variant="outline"
								className="sentence-action-btn"
								onClick={onRestart}
								data-testid="sentence-next-batch-btn"
							>
								<RotateCcw size={16} aria-hidden="true" />
								<span>
									{remainingBeyondBatch > 0
										? t("reviewTheNextRoundOf", { count: remainingBeyondBatch })
										: t("loadTheNextRoundOf")}
								</span>
							</Button>
						)}
					</>
				) : (
					<>
						{lockedCount > 0 ? (
							<Button className="sentence-action-btn" asChild>
								<AppLink href={topicHref(topicId)}>
									<BookOpen size={16} aria-hidden="true" />
									<span>{t("learnMoreWordsToUnlock")}</span>
								</AppLink>
							</Button>
						) : (
							<Button className="sentence-action-btn" asChild>
								<AppLink href={topicHref(topicId)}>{t("backToTopic")}</AppLink>
							</Button>
						)}
						{data.summary.unlocked > 0 && (
							<Button variant="outline" className="sentence-action-btn" onClick={onRestart}>
								<RotateCcw size={16} aria-hidden="true" />
								<span>{reviewOnly ? t("reviewTheNextRoundOf2") : t("practiceAgainFromTheStart")}</span>
							</Button>
						)}
						<Button variant="outline" className="sentence-action-btn" asChild>
							<AppLink href="/app/tu-dien">{t("exploreTheDictionary")}</AppLink>
						</Button>
					</>
				)}
			</div>
		</section>
	);
}

function SentenceUnitScreen({
	topicId: requestedTopicId = "",
	reviewOnly = false,
	fromTodayReview = false,
	initialUnitId,
	initialContentVersion,
	assignmentId,
}: {
	topicId?: string;
	reviewOnly?: boolean;
	fromTodayReview?: boolean;
	initialUnitId?: string;
	initialContentVersion?: number;
	assignmentId?: string;
}) {
	const t = useT("learningStudy");
	const label = useStudyLabel();
	const account = useAppAccount();
	const request = account.request;
	const accountKey = account.id ?? "default";
	const sessionKey = useMemo(
		() =>
			sentenceSessionStorageKey({
				accountKey,
				topicId: requestedTopicId,
				reviewOnly,
				fromTodayReview,
			}),
		[accountKey, fromTodayReview, requestedTopicId, reviewOnly],
	);

	const [data, setData] = useState<TopicSentencesData>();
	const [todayQueue, setTodayQueue] = useState<ReviewQueueData>();
	const [restoredFeedback, setRestoredFeedback] = useState<SentenceAnswerVerdict>();
	const completedReviews = useRef(new Map<string, SentenceAnswerVerdict>());
	const sessionVerdicts = useRef(new Map<string, SentenceSessionVerdictEntry>());
	const submittedExercises = useRef(new Set<string>());
	const clearSessionOnNextLoad = useRef(false);
	const [topicContext, setTopicContext] = useState<TopicWordsContext>();
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState<SentenceErrorInfo>();
	const [reloadSeq, setReloadSeq] = useState(0);

	const [activeUnitId, setActiveUnitId] = useState<string>();
	const topicId = requestedTopicId || data?.units.find((unit) => unit.id === activeUnitId)?.topicId || data?.units[0]?.topicId || "";
	const [activeMode, setActiveMode] = useState<SentenceExerciseType>("WATCH_AND_PICK_MEANING");
	const [showCompletion, setShowCompletion] = useState(false);
	const [mobileListOpen, setMobileListOpen] = useState(false);

	// Cache active unanswered exercises per `${unitId}:${type}` so sidebar switching never spams POST /exercises.
	const [exerciseCache, setExerciseCache] = useState<Record<string, SentenceExerciseData>>({});
	const [exerciseBusy, setExerciseBusy] = useState(false);
	const [exerciseError, setExerciseError] = useState<SentenceErrorInfo>();

	const [selectedChoiceId, setSelectedChoiceId] = useState<string>("");
	const [arrangedIds, setArrangedIds] = useState<string[]>([]);
	const [arrangeAnnouncement, setArrangeAnnouncement] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [submitError, setSubmitError] = useState<SentenceErrorInfo>();
	const [pendingSubmission, setPendingSubmission] = useState<PendingSubmission>();
	const [verdict, setVerdict] = useState<SentenceAnswerVerdict>();
	const [tally, setTally] = useState<SessionTally>({ answered: 0, correct: 0, firstTryCorrect: 0 });
	const tallyRef = useRef<SessionTally>(tally);
	tallyRef.current = tally;

	const exerciseControllerRef = useRef<AbortController | null>(null);
	const submitControllerRef = useRef<AbortController | null>(null);
	const queueControllerRef = useRef<AbortController | null>(null);
	const feedbackRef = useRef<HTMLDivElement>(null);
	const unitHeadingRef = useRef<HTMLHeadingElement>(null);
	const arrangeSlotsRef = useRef<HTMLElement>(null);
	const sidebarId = useId();

	const persistSession = useCallback(
		(overrides?: { activeUnitId?: string; showCompletion?: boolean; tally?: SessionTally }) => {
			if (!reviewOnly) return;
			const verdictsByUnit: Record<string, SentenceSessionVerdictEntry> = {};
			for (const [uid, entry] of sessionVerdicts.current.entries()) {
				verdictsByUnit[uid] = entry;
			}
			writeSentenceSessionSnapshot(sessionKey, {
				savedAt: Date.now(),
				activeUnitId: overrides?.activeUnitId ?? activeUnitId,
				showCompletion: overrides?.showCompletion ?? showCompletion,
				tally: overrides?.tally ?? tallyRef.current,
				verdictsByUnit,
				submittedExerciseIds: [...submittedExercises.current],
			});
		},
		[activeUnitId, reviewOnly, sessionKey, showCompletion],
	);

	const refreshTodayQueue = useCallback(
		(externalSignal?: AbortSignal) => {
			if (!reviewOnly || !fromTodayReview) return Promise.resolve<ReviewQueueData | undefined>(undefined);
			queueControllerRef.current?.abort();
			const controller = new AbortController();
			queueControllerRef.current = controller;
			const signal = externalSignal ?? controller.signal;
			return fetchReviewQueue(request, signal)
				.then((queueData) => {
					if (!signal.aborted) setTodayQueue(queueData);
					return queueData;
				})
				.catch(() => undefined)
				.finally(() => {
					if (queueControllerRef.current === controller) {
						queueControllerRef.current = null;
					}
				});
		},
		[fromTodayReview, request, reviewOnly],
	);

	const loadUnits = useCallback(
		async (signal?: AbortSignal, silent = false) => {
			if (!silent) {
				exerciseControllerRef.current?.abort();
				setExerciseCache({});
				setVerdict(undefined);
				setSubmitError(undefined);
				setExerciseError(undefined);
				setShowCompletion(false);
				setRestoredFeedback(undefined);
				setLoading(true);
				setLoadError(undefined);
			}
			try {
				if (reviewOnly && silent) return;
				const [result] = await Promise.all([
					reviewOnly
						? fetchSentenceReviewDue(
								request,
								requestedTopicId || undefined,
								signal,
							)
						: fetchTopicSentences(request, requestedTopicId, signal, assignmentId),
					reviewOnly && fromTodayReview ? refreshTodayQueue(signal) : Promise.resolve(undefined),
				]);
				if (signal?.aborted) return;

				const shouldResetSession = clearSessionOnNextLoad.current || !reviewOnly;
				clearSessionOnNextLoad.current = false;
				if (shouldResetSession) {
					completedReviews.current.clear();
					sessionVerdicts.current.clear();
					submittedExercises.current.clear();
					if (reviewOnly) clearSentenceSessionSnapshot(sessionKey);
				}

				const snapshot =
					reviewOnly && !shouldResetSession ? readSentenceSessionSnapshot(sessionKey) : undefined;
				if (snapshot) {
					sessionVerdicts.current.clear();
					completedReviews.current.clear();
					submittedExercises.current.clear();
					for (const [uid, entry] of Object.entries(snapshot.verdictsByUnit)) {
						sessionVerdicts.current.set(uid, entry);
						if (entry.verdict.correct) completedReviews.current.set(uid, entry.verdict);
					}
					for (const exId of snapshot.submittedExerciseIds) {
						submittedExercises.current.add(exId);
					}
					setTally(snapshot.tally);
				}

				if (initialUnitId !== undefined || initialContentVersion !== undefined) {
					sentenceMistakeTarget(result.units, initialUnitId ?? "", initialContentVersion ?? 0);
				}
				setData(result);
				const nextUnitId =
					snapshot?.activeUnitId && result.units.some((u) => u.id === snapshot.activeUnitId)
						? snapshot.activeUnitId
						: activeUnitId && result.units.some((u) => u.id === activeUnitId)
							? activeUnitId
							: initialUnitId ?? pickInitialSentenceUnitId(result.units);
				setActiveUnitId(nextUnitId);

				if (snapshot && reviewOnly) {
					const savedForNext = nextUnitId ? sessionVerdicts.current.get(nextUnitId)?.verdict : undefined;
					if (savedForNext) {
						setVerdict(savedForNext);
					} else if (snapshot.activeUnitId && snapshot.verdictsByUnit[snapshot.activeUnitId]) {
						setRestoredFeedback(snapshot.verdictsByUnit[snapshot.activeUnitId].verdict);
					}
					if (snapshot.showCompletion && result.units.length > 0) {
						setShowCompletion(true);
					}
				}
			} catch (error: unknown) {
				if (signal?.aborted) return;
				if (!silent) setLoadError(error instanceof Error && error.message === sentenceMistakeUnavailableMessage
					? {kind: "content_changed", message: error.message, retryable: false}
					: classifySentenceError(error));
			} finally {
				if (!signal?.aborted && !silent) setLoading(false);
			}
		},
		[activeUnitId, assignmentId, fromTodayReview, refreshTodayQueue, request, requestedTopicId, reviewOnly, sessionKey, initialUnitId, initialContentVersion],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reloadSeq triggers explicit user retry/refresh; activeUnitId should not re-trigger GET.
	useEffect(() => {
		const controller = new AbortController();
		void loadUnits(controller.signal, false);
		return () => controller.abort();
	}, [request, requestedTopicId, reviewOnly, fromTodayReview, sessionKey, reloadSeq]);

	// Non-blocking topic read: gives us the topic title and unremembered words list for locked units.
	useEffect(() => {
		const controller = new AbortController();
		setTopicContext(undefined);
		if (!topicId) return;
		void request(topicPageUrl(topicId, 1, "LEARNING", assignmentId), decodeTopic, {
			signal: controller.signal,
		})
			.then((topic) => {
				if (controller.signal.aborted || !topic) return;
				setTopicContext({
					name: topic.name,
					enrolled: topic.enrolled,
					learningWords: topic.items,
					learningTotal: topic.summary.learning,
				});
			})
			.catch(() => {});
		return () => controller.abort();
	}, [assignmentId, request, topicId]);

	useEffect(() => {
		return () => {
			exerciseControllerRef.current?.abort();
			submitControllerRef.current?.abort();
			queueControllerRef.current?.abort();
		};
	}, []);

	const activeUnit = useMemo(
		() => data?.units.find((u) => u.id === activeUnitId),
		[data?.units, activeUnitId],
	);

	// Keep activeMode aligned with what the server actually approves for this unit.
	useEffect(() => {
		if (!activeUnit || activeUnit.locked) return;
		if (activeUnit.availableExerciseTypes.length === 0) return;
		if (!activeUnit.availableExerciseTypes.includes(activeMode)) {
			setActiveMode(activeUnit.availableExerciseTypes[0]);
		}
	}, [activeMode, activeUnit]);

	const cacheKey = activeUnit ? `${activeUnit.id}:${activeMode}` : "";
	const activeExercise = cacheKey ? exerciseCache[cacheKey] : undefined;

	const startFreshExercise = useCallback(
		async (unit: SentenceUnitItem, mode: SentenceExerciseType) => {
			exerciseControllerRef.current?.abort();
			const controller = new AbortController();
			exerciseControllerRef.current = controller;
			setExerciseBusy(true);
			setExerciseError(undefined);
			setSubmitError(undefined);
			setPendingSubmission(undefined);
			setVerdict(undefined);
			setSelectedChoiceId("");
			setArrangedIds([]);
			const key = `${unit.id}:${mode}`;
			try {
				const created = await startSentenceExercise(
					request,
					unit.id,
					mode,
					controller.signal,
					reviewOnly,
					assignmentId,
				);
				if (controller.signal.aborted) return;
				if (initialUnitId === created.unitId && initialContentVersion !== undefined) {
					sentenceMistakeTarget([{id: created.unitId, contentVersion: created.contentVersion}], initialUnitId, initialContentVersion);
				}
				setExerciseCache((prev) => ({ ...prev, [key]: created }));
				// Reflect server-recorded seen=true in local summary/unit state without waiting for another GET.
				setData((prev) => {
					if (!prev) return prev;
					const updatedUnits = prev.units.map((u) => {
						if (u.id !== unit.id) return u;
						const base = u.progress ?? {
							seen: false,
							meaningCorrect: false,
							orderCorrect: false,
							attempts: 0,
							firstTryCorrect: 0,
							nextReviewAt: null,
						};
						return { ...u, progress: { ...base, seen: true } };
					});
					return {
						...prev,
						units: updatedUnits,
						summary: {
							...prev.summary,
							seen: updatedUnits.filter((u) => u.progress?.seen).length,
						},
					};
				});
			} catch (error: unknown) {
				if (controller.signal.aborted) return;
				const info: SentenceErrorInfo = error instanceof Error && error.message === sentenceMistakeUnavailableMessage
					? {kind: "content_changed", message: error.message, retryable: false}
					: classifySentenceError(error);
				setExerciseError(info);
				if (info.reloadUnits) {
					void loadUnits(undefined, !reviewOnly);
				}
			} finally {
				if (exerciseControllerRef.current === controller) {
					exerciseControllerRef.current = null;
					setExerciseBusy(false);
				}
			}
		},
		[assignmentId, loadUnits, request, reviewOnly, initialUnitId, initialContentVersion],
	);

	// Auto-load an exercise for the selected unlocked unit if we don't already have an unexpired one cached.
	useEffect(() => {
		if (
			loading ||
			showCompletion ||
			!activeUnit ||
			activeUnit.locked ||
			verdict ||
			exerciseError ||
			submitError ||
			exerciseBusy
		) {
			return;
		}
		if (!activeUnit.availableExerciseTypes.includes(activeMode)) return;
		const existing = exerciseCache[`${activeUnit.id}:${activeMode}`];
		if (existing && !isExerciseExpired(existing)) return;
		void startFreshExercise(activeUnit, activeMode);
	}, [
		activeMode,
		activeUnit,
		exerciseBusy,
		exerciseCache,
		exerciseError,
		showCompletion,
		loading,
		startFreshExercise,
		submitError,
		verdict,
	]);

	const selectUnit = useCallback(
		(unitId: string) => {
			exerciseControllerRef.current?.abort();
			submitControllerRef.current?.abort();
			exerciseControllerRef.current = null;
			submitControllerRef.current = null;
			setExerciseBusy(false);
			setSubmitting(false);
			// Drop the consumed exercise for the unit we are leaving so returning later creates a fresh exerciseId.
			if (verdict && cacheKey) {
				setExerciseCache((prev) => {
					const next = { ...prev };
					delete next[cacheKey];
					return next;
				});
			}
			setShowCompletion(false);
			setMobileListOpen(false);
			setActiveUnitId(unitId);
			setExerciseError(undefined);
			setSubmitError(undefined);
			setPendingSubmission(undefined);
			setRestoredFeedback(undefined);
			setVerdict(
				reviewOnly
					? sessionVerdicts.current.get(unitId)?.verdict ??
							completedReviews.current.get(unitId)
					: undefined,
			);
			setSelectedChoiceId("");
			setArrangedIds([]);
			setArrangeAnnouncement("");
			const target = data?.units.find((u) => u.id === unitId);
			if (target && !target.locked && target.availableExerciseTypes.length > 0) {
				setActiveMode(target.availableExerciseTypes[0]);
			}
			persistSession({ activeUnitId: unitId, showCompletion: false });
			window.requestAnimationFrame(() => unitHeadingRef.current?.focus());
		},
		[cacheKey, data?.units, persistSession, verdict, reviewOnly],
	);

	const executeSubmit = useCallback(
		async (unit: SentenceUnitItem, exercise: SentenceExerciseData, payload: SentenceAnswerPayload) => {
			if (submitControllerRef.current || submittedExercises.current.has(exercise.exerciseId)) return;
			const controller = new AbortController();
			submitControllerRef.current = controller;
			setSubmitting(true);
			setSubmitError(undefined);
			const key = `${unit.id}:${exercise.type}`;
			try {
				const rawResult = await submitSentenceAnswer(request, unit.id, payload, controller.signal, assignmentId);
				if (controller.signal.aborted) return;
				const previous = sessionVerdicts.current.get(unit.id)?.verdict;
				const result = mergeReplayedVerdict(rawResult, previous);
				submittedExercises.current.add(exercise.exerciseId);
				if (reviewOnly) {
					sessionVerdicts.current.set(unit.id, {
						exerciseId: exercise.exerciseId,
						verdict: result,
					});
					if (result.correct) completedReviews.current.set(unit.id, result);
				}
				setVerdict(result);
				setRestoredFeedback(undefined);
				setPendingSubmission(undefined);
				let nextTally = tallyRef.current;
				// Only count newly processed submissions (not idempotent replays) in session tally.
				if (!result.replayed) {
					nextTally = {
						answered: tallyRef.current.answered + 1,
						correct: tallyRef.current.correct + (result.correct ? 1 : 0),
						firstTryCorrect:
							tallyRef.current.firstTryCorrect + (isFirstTryCorrectVerdict(result) ? 1 : 0),
					};
					setTally(nextTally);
				}
				persistSession({ activeUnitId: unit.id, showCompletion: false, tally: nextTally });
				// Refresh authoritative unit progress / daily cap queue in background.
				void loadUnits(undefined, true);
				if (reviewOnly && fromTodayReview) {
					void refreshTodayQueue();
				}
				window.requestAnimationFrame(() => feedbackRef.current?.focus());
			} catch (error: unknown) {
				if (controller.signal.aborted) return;
				const info = classifySentenceError(error);
				setSubmitError(info);
				if (info.retryable && !info.restartExercise) {
					// Preserve exact payload for safe idempotent retry (network/429).
					setPendingSubmission({ unitId: unit.id, exerciseId: exercise.exerciseId, payload });
				} else {
					setPendingSubmission(undefined);
					if (info.restartExercise) {
						setExerciseCache((prev) => {
							const next = { ...prev };
							delete next[key];
							return next;
						});
					}
				}
				if (info.reloadUnits) {
					void loadUnits(undefined, !reviewOnly);
				}
			} finally {
				if (submitControllerRef.current === controller) {
					submitControllerRef.current = null;
					setSubmitting(false);
				}
			}
		},
		[assignmentId, fromTodayReview, loadUnits, persistSession, refreshTodayQueue, request, reviewOnly],
	);

	const handleSubmitWatch = useCallback(() => {
		if (!activeUnit || !activeExercise || activeExercise.type !== "WATCH_AND_PICK_MEANING") return;
		if (!selectedChoiceId || submitting || verdict) return;
		if (isExerciseExpired(activeExercise)) {
			setSubmitError({
				kind: "expired",
				message: t("thisQuestionRoundExpiredAfter"),
				retryable: true,
				restartExercise: true,
			});
			return;
		}
		void executeSubmit(activeUnit, activeExercise, {
			exerciseId: activeExercise.exerciseId,
			choiceId: selectedChoiceId,
		});
	}, [activeExercise, activeUnit, executeSubmit, selectedChoiceId, submitting, verdict, t]);

	const handleSubmitArrange = useCallback(() => {
		if (!activeUnit || !activeExercise || activeExercise.type !== "ARRANGE_SIGNS") return;
		if (!isCompleteArrangement(arrangedIds, activeExercise.options) || submitting || verdict) return;
		if (isExerciseExpired(activeExercise)) {
			setSubmitError({
				kind: "expired",
				message: t("thisQuestionRoundExpiredAfter"),
				retryable: true,
				restartExercise: true,
			});
			return;
		}
		void executeSubmit(activeUnit, activeExercise, {
			exerciseId: activeExercise.exerciseId,
			entryIds: arrangedIds,
		});
	}, [activeExercise, activeUnit, arrangedIds, executeSubmit, submitting, verdict, t]);

	// Keyboard shortcuts 1–4 to pick meaning options and Enter to submit.
	useEffect(() => {
		if (
			showCompletion ||
			!activeUnit ||
			activeUnit.locked ||
			!activeExercise ||
			activeExercise.type !== "WATCH_AND_PICK_MEANING" ||
			submitting ||
			verdict ||
			pendingSubmission
		) {
			return;
		}
		const options = activeExercise.options;
		function onKeyDown(event: KeyboardEvent) {
			if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			const target = event.target as HTMLElement | null;
			if (
				!target ||
				["INPUT", "TEXTAREA", "SELECT", "VIDEO", "AUDIO"].includes(target.tagName) ||
				target.isContentEditable ||
				target.closest('dialog, [role="dialog"], [role="alertdialog"]') ||
				document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]') ||
				!target.closest('[data-testid="sentence-watch-question"]')
			) return;
			if (event.key >= "1" && event.key <= "4") {
				const picked = options[Number(event.key) - 1];
				if (picked) {
					event.preventDefault();
					setSelectedChoiceId(picked.id);
				}
				return;
			}
			if (event.key === "Enter" && selectedChoiceId && target?.tagName !== "BUTTON" && target?.tagName !== "A") {
				event.preventDefault();
				handleSubmitWatch();
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [
		activeExercise,
		activeUnit,
		handleSubmitWatch,
		pendingSubmission,
		selectedChoiceId,
		showCompletion,
		submitting,
		verdict,
	]);

	const nextUnlockedId = useMemo(
		() =>
			data && activeUnit
				? findNextUnlockedUnitId(data.units, activeUnit.id)
				: undefined,
		[activeUnit, data],
	);

	const optionMap = useMemo(() => {
		const map = new Map<string, string>();
		for (const opt of activeExercise?.options ?? []) {
			map.set(opt.id, opt.text);
		}
		return map;
	}, [activeExercise?.options]);

	const topicName = topicContext?.name ?? t("signTopic");
	const summary = data?.summary;
	const videoSrc = activeExercise?.videoUrl ?? activeUnit?.videoUrl;
	const returnToToday = fromTodayReview;
	const todaySummary = todayQueue ? buildTodayReviewPlan(todayQueue).summary : null;
	const dailyGoalReached = Boolean(
		fromTodayReview && todaySummary && todaySummary.remaining === 0,
	);
	const batchTotalDue = data?.totalDue ?? data?.units.length ?? 0;
	const hasOverflowBeyondBatch =
		reviewOnly && data != null && batchTotalDue > data.units.length;
	const batchLimit = data?.batchLimit ?? REVIEW_SENTENCE_BATCH_LIMIT;

	const openCompletion = useCallback(() => {
		setShowCompletion(true);
		persistSession({ showCompletion: true });
	}, [persistSession]);

	return (
		<div className="sentence-page" data-testid="sentence-unit-page">
			<LearningRefresh
				title={reviewOnly ? t("sentenceReview") : t("topicSentences")}
				refresh={() => {
					clearSessionOnNextLoad.current = true;
					setReloadSeq((n) => n + 1);
				}}
				busy={loading || exerciseBusy || submitting}
			/>

			<div className="sentence-topbar">
				<AppLink
					href={returnToToday ? todayReviewRoute.next : topicId ? topicHref(topicId) : "/app/tu-dien"}
					className="sentence-back"
					data-testid="sentence-back-link"
				>
					<ArrowLeft size={18} aria-hidden="true" />
					<span className="sentence-back-name">
						{returnToToday ? t("backToTodaySReview2") : topicName}
					</span>
				</AppLink>
				{summary && summary.total > 0 && (
					<div className="sentence-top-stats" data-testid="sentence-top-stats">
						{reviewOnly ? (
							<>
								<span>
									{t("thisBatch")}
									<strong>
										{summary.total}
										{hasOverflowBeyondBatch ? `/${batchTotalDue}` : ""}
									</strong>{t("sentences")}
								</span>
								<span aria-hidden="true">·</span>
								<span>
									{t("reviewedThisSession")}
									<strong>
										{tally.correct}/{tally.answered}
									</strong>
								</span>
							</>
						) : (
							<>
								<span>
									{t("understood")}
									<strong>
										{summary.meaningCorrect}/{summary.total}
									</strong>{t("sentences")}
								</span>
								<span aria-hidden="true">·</span>
								<span>
									{t("unlocked")}
									<strong>
										{summary.unlocked}/{summary.total}
									</strong>
								</span>
							</>
						)}
					</div>
				)}
			</div>

			{reviewOnly && (fromTodayReview || hasOverflowBeyondBatch) && (
				<div
					className="sentence-today-context"
					data-tone={dailyGoalReached ? "cap" : undefined}
					data-testid="sentence-today-context"
					role="status"
				>
					<span>
						{todaySummary
							? dailyGoalReached
								? t("todaySReviewGoalReached2", { done: todaySummary.reviewedToday ?? 0, limit: todaySummary.dailyLimit ?? 0 })
								: todaySummary.reviewedToday !== null && todaySummary.dailyLimit !== null
									? t("todaySReviewLeft", { done: todaySummary.reviewedToday, limit: todaySummary.dailyLimit, remaining: todaySummary.remaining ?? 0 })
									: t("todaySReviewUsingThe")
							: t("sentenceReviewOnASpaced")}
					</span>
					{hasOverflowBeyondBatch && (
						<span data-testid="sentence-batch-overflow-note">
							{t("thisBatchSentencesDueUp", { shown: data?.units.length ?? 0, total: batchTotalDue, limit: batchLimit })}
						</span>
					)}
				</div>
			)}

			{restoredFeedback && !showCompletion && (
				<div
					className="sentence-restored-feedback"
					role="status"
					data-testid="sentence-restored-feedback"
				>
					<strong>
						{restoredFeedback.correct
							? t("resultOfTheSentenceYou")
							: t("resultOfTheSentenceYou2")}
					</strong>
					{restoredFeedback.vietnameseMeaning && (
						<span>{t("correctMeaning", { meaning: restoredFeedback.vietnameseMeaning })}</span>
					)}
					{restoredFeedback.signGloss && (
						<span>{t("signDescription", { gloss: restoredFeedback.signGloss })}</span>
					)}
				</div>
			)}

			{summary && summary.total > 0 && (
				<progress
					className="sentence-top-track"
					value={reviewOnly ? Math.min(summary.total, tally.answered) : summary.meaningCorrect}
					max={summary.total}
					aria-label={
						reviewOnly
							? t("reviewedOfSentencesInThis", { answered: Math.min(summary.total, tally.answered), total: summary.total })
							: t("understoodOfSentenceLessons", { understood: summary.meaningCorrect, total: summary.total })
					}
				/>
			)}

			{loading && !data && (
				<div className="sentence-panel" role="status" aria-label={t("loadingSentenceLessons")} data-testid="sentence-loading">
					<span className="app-skeleton-line app-skeleton-title" />
					<span className="app-skeleton-line app-skeleton-mid" />
				</div>
			)}

			{loadError && !data && !loading && (
				<LearningError message={label(loadError.message)} retry={() => setReloadSeq((n) => n + 1)} />
			)}

			{data && data.units.length === 0 && !loading && (
				<section className="sentence-panel sentence-empty" role="status" data-testid="sentence-empty">
					<span className="sentence-empty-icon" aria-hidden="true">
						<MessageSquareText size={26} />
					</span>
					<h1>
						{reviewOnly
							? t("noSentencesDueForReview")
							: t("thisTopicHasNoPublished")}
					</h1>
					<p>
						{reviewOnly
							? t("noSentenceLessonsAreDue")
							: t("sentenceLessonsOnlyAppearOnce")}
					</p>
					<Button className="sentence-action-btn" asChild>
						<AppLink
							href={
								returnToToday
									? todayReviewRoute.next
									: topicId
										? topicHref(topicId)
										: "/app/tu-dien"
							}
							data-testid="sentence-empty-back-btn"
						>
							{returnToToday ? t("backToTodaySReview2") : t("backToTheWordList")}
						</AppLink>
					</Button>
				</section>
			)}

			{data && data.units.length > 0 && showCompletion && (
				<SentenceCompletionView
					topicId={topicId}
					topicName={topicName}
					data={data}
					tally={tally}
					reviewOnly={reviewOnly}
					fromTodayReview={fromTodayReview}
					todayQueue={todayQueue}
					onRestart={() => {
						if (reviewOnly) {
							clearSessionOnNextLoad.current = true;
							setShowCompletion(false);
							setVerdict(undefined);
							setRestoredFeedback(undefined);
							setTally({ answered: 0, correct: 0, firstTryCorrect: 0 });
							setExerciseCache({});
							setReloadSeq((n) => n + 1);
							return;
						}
						setShowCompletion(false);
						setTally({ answered: 0, correct: 0, firstTryCorrect: 0 });
						setExerciseCache({});
						const first = data.units.find((u) => !u.locked);
						if (first) selectUnit(first.id);
					}}
					onSelectUnit={selectUnit}
				/>
			)}

			{data && data.units.length > 0 && !showCompletion && activeUnit && (
				<div className="sentence-layout">
					<div className="sentence-main">
						<header className="sentence-unit-head">
							<h1 ref={unitHeadingRef} tabIndex={-1}>{activeUnit.title}</h1>
							<div className="sentence-badges">
								<span className="sentence-pill tone-type">
									{label(SENTENCE_UNIT_TYPE_LABELS[activeUnit.type])}
								</span>
								{activeUnit.locked ? (
									<span className="sentence-pill tone-locked" data-testid="sentence-status-badge">
										<LockKeyhole size={12} aria-hidden="true" />
										{t("locked")}
									</span>
								) : activeUnit.progress?.meaningCorrect ? (
									<span className="sentence-pill tone-done" data-testid="sentence-status-badge">
										<CheckCircle2 size={12} aria-hidden="true" />
										{t("understood")}
									</span>
								) : activeUnit.progress?.seen ? (
									<span className="sentence-pill tone-neutral" data-testid="sentence-status-badge">
										{t("learning")}
									</span>
								) : (
									<span className="sentence-pill tone-neutral" data-testid="sentence-status-badge">
										{t("notStarted")}
									</span>
								)}
							</div>
						</header>

						{activeUnit.locked ? (
							<LockedSentencePanel topicId={topicId} unit={activeUnit} topicContext={topicContext} />
						) : (
							<>
								{activeUnit.availableExerciseTypes.length > 1 && (
									<fieldset className="sentence-mode-bar">
										<legend className="sr-only">{t("chooseASentenceExerciseType")}</legend>
										{activeUnit.availableExerciseTypes.map((type) => (
											<button
												key={type}
												type="button"
												className="sentence-mode-btn"
												aria-pressed={activeMode === type}
												disabled={exerciseBusy || submitting}
												onClick={() => {
													if (type === activeMode) return;
													if (verdict && cacheKey) {
														setExerciseCache((prev) => {
															const next = { ...prev };
															delete next[cacheKey];
															return next;
														});
													}
													setActiveMode(type);
													setVerdict(
														reviewOnly
															? completedReviews.current.get(activeUnit.id)
															: undefined,
													);
													setSubmitError(undefined);
													setPendingSubmission(undefined);
													setSelectedChoiceId("");
													setArrangedIds([]);
												}}
												data-testid={`sentence-mode-${type}`}
											>
												{label(SENTENCE_EXERCISE_TYPE_LABELS[type])}
											</button>
										))}
									</fieldset>
								)}

								{videoSrc && (
									<SentenceVideoPlayer
										key={videoSrc}
										src={videoSrc}
										title={activeUnit.title}
									/>
								)}

								{activeUnit.availableExerciseTypes.length === 0 && (
									<section className="sentence-panel" role="status" data-testid="sentence-no-exercise">
										<h2>{t("canTCreateAMultiple")}</h2>
										<p>
											{t("thisTopicDoesnTHave")}
										</p>
									</section>
								)}

								{exerciseBusy && (
									<section className="sentence-panel" role="status" aria-label={t("creatingQuestion")}>
										<span className="app-skeleton-line app-skeleton-title" />
										<span className="app-skeleton-line app-skeleton-mid" />
									</section>
								)}

								{exerciseError && !exerciseBusy && (
									<div className="sentence-alert" role="alert" data-testid="sentence-exercise-error">
										<p>{label(exerciseError.message)}</p>
										{exerciseError.retryable && (
											<div className="sentence-alert-actions">
												<Button
													type="button"
													variant="outline"
													className="sentence-action-btn"
													onClick={() => void startFreshExercise(activeUnit, activeMode)}
												>
													{t("tryCreatingTheQuestionAgain")}
												</Button>
											</div>
										)}
									</div>
								)}

								{!exerciseBusy && activeExercise && activeExercise.type === "WATCH_AND_PICK_MEANING" && (
									<section
										className="sentence-panel sentence-question-card"
										aria-labelledby="sentence-question-heading"
										data-testid="sentence-watch-question"
									>
										<div className="sentence-question-head">
											<h2 id="sentence-question-heading">{t("chooseTheCorrectMeaningOf")}</h2>
											<span className="sentence-kbd-hint" aria-hidden="true">
												{t("keys14Enter")}
											</span>
										</div>

										<fieldset className="sentence-options-fieldset" disabled={submitting || !!verdict || !!pendingSubmission}>
											<legend className="sr-only">{t("fourMeaningChoicesForThe")}</legend>
											<div className="sentence-options-grid">
												{activeExercise.options.map((opt, idx) => {
													const isSelected = selectedChoiceId === opt.id;
													const showCorrect = Boolean(verdict && isSelected && verdict.correct);
													const showWrong = Boolean(verdict && isSelected && !verdict.correct);
													return (
														<button
															key={opt.id}
															type="button"
															aria-pressed={isSelected}
															className={`sentence-option${showCorrect ? " is-correct" : ""}${showWrong ? " is-wrong" : ""}`}
															onClick={() => setSelectedChoiceId(opt.id)}
															data-testid={`sentence-option-${idx}`}
														>
															<span className="sentence-option-key" aria-hidden="true">
																{OPTION_KEYS[idx] ?? idx + 1}
															</span>
															<span className="sentence-option-text">{opt.text}</span>
															{showCorrect && <CheckCircle2 size={18} aria-hidden="true" />}
															{showWrong && <XCircle size={18} aria-hidden="true" />}
														</button>
													);
												})}
											</div>
										</fieldset>

										{!verdict && !pendingSubmission && (
											<div className="sentence-question-actions">
												<span className="sentence-helper-note">
													{t("eachRoundCanOnlyBe")}
												</span>
												<Button
													type="button"
													className="sentence-action-btn"
													disabled={!selectedChoiceId || submitting}
													onClick={handleSubmitWatch}
													data-testid="sentence-submit-btn"
												>
													{submitting ? t("checkingYourAnswer") : t("checkAnswer")}
												</Button>
											</div>
										)}
									</section>
								)}

								{!exerciseBusy && activeExercise && activeExercise.type === "ARRANGE_SIGNS" && (
									<section
										className="sentence-panel sentence-question-card"
										aria-labelledby="sentence-arrange-heading"
										data-testid="sentence-arrange-question"
									>
										<div className="sentence-question-head">
											<h2 id="sentence-arrange-heading">{t("putTheSignsInThe")}</h2>
											<span className="sentence-helper-note">
												{t("arrangedCards", { done: arrangedIds.length, total: activeExercise.options.length })}
											</span>
										</div>

										<div className="sentence-arrange-zone">
											<section
												ref={arrangeSlotsRef}
												tabIndex={-1}
												className="sentence-arrange-slots"
												aria-label={t("theSignOrderYouChose")}
											>
												{arrangedIds.length === 0 ? (
													<p className="sentence-arrange-placeholder">
														{t("selectTheSignCardsBelow")}
													</p>
												) : (
													arrangedIds.map((entryId, idx) => {
														const label = optionMap.get(entryId) ?? entryId;
														const lockedControls = submitting || !!verdict || !!pendingSubmission;
														return (
															<div
																key={entryId}
																className="sentence-arrange-item"
																data-testid={`sentence-arranged-${idx}`}
															>
																<span className="sentence-arrange-item-label">
																	<span className="sentence-arrange-num" aria-hidden="true">
																		{idx + 1}
																	</span>
																	<span>{label}</span>
																</span>
																<div className="sentence-arrange-controls">
																	<button
																		type="button"
																		className="sentence-icon-btn"
																		disabled={lockedControls || idx === 0}
																		aria-label={t("moveEarlier", { label: label })}
																		onClick={() => {
																			setArrangedIds((prev) => moveArrangedItem(prev, idx, -1));
																			setArrangeAnnouncement(t("movedToPosition", { label: label, position: idx }));
																		}}
																	>
																		<ChevronUp size={16} aria-hidden="true" />
																	</button>
																	<button
																		type="button"
																		className="sentence-icon-btn"
																		disabled={lockedControls || idx === arrangedIds.length - 1}
																		aria-label={t("moveLater", { label: label })}
																		onClick={() => {
																			setArrangedIds((prev) => moveArrangedItem(prev, idx, 1));
																			setArrangeAnnouncement(t("movedToPosition2", { label: label, position: idx + 2 }));
																		}}
																	>
																		<ChevronDown size={16} aria-hidden="true" />
																	</button>
																	<button
																		type="button"
																		className="sentence-icon-btn"
																		disabled={lockedControls}
																		aria-label={t("removeFromTheOrder", { label: label })}
																		onClick={() => {
																			setArrangedIds((prev) => prev.filter((item) => item !== entryId));
																			setArrangeAnnouncement(t("removedFromTheOrder", { label: label }));
																			window.requestAnimationFrame(() => arrangeSlotsRef.current?.focus());
																		}}
																	>
																		<X size={16} aria-hidden="true" />
																	</button>
																</div>
															</div>
														);
													})
												)}
											</section>

											<fieldset className="sentence-bank">
												<legend className="sr-only">{t("signCardsNotYetArranged")}</legend>
												{activeExercise.options
													.filter((opt) => !arrangedIds.includes(opt.id))
													.map((opt) => (
														<button
															key={opt.id}
															type="button"
															className="sentence-bank-chip"
															disabled={submitting || !!verdict || !!pendingSubmission}
															onClick={() => {
																const nextCount = arrangedIds.length + 1;
																const remainingAfter = activeExercise.options.filter(
																	(item) => item.id !== opt.id && !arrangedIds.includes(item.id),
																);
																setArrangedIds((prev) => [...prev, opt.id]);
																setArrangeAnnouncement(t("addedAtPosition", { label: opt.text, position: nextCount }));
																window.requestAnimationFrame(() => {
																	if (typeof document !== "undefined" && typeof document.querySelector === "function") {
																		const nextTarget = remainingAfter.length > 0
																			? document.querySelector<HTMLButtonElement>(
																					`[data-testid="sentence-bank-${remainingAfter[0].id}"]`,
																				)
																			: document.querySelector<HTMLButtonElement>(
																					'[data-testid="sentence-arrange-submit-btn"]',
																				);
																		if (nextTarget) {
																			nextTarget.focus();
																			return;
																		}
																	}
																	arrangeSlotsRef.current?.focus();
																});
															}}
															data-testid={`sentence-bank-${opt.id}`}
														>
															{opt.text}
														</button>
													))}
											</fieldset>
											<p className="sr-only" role="status" aria-live="polite" data-testid="sentence-arrange-status">
												{arrangeAnnouncement}
											</p>
										</div>

										{!verdict && !pendingSubmission && (
											<div className="sentence-question-actions">
												<Button
													type="button"
													variant="outline"
													className="sentence-action-btn"
													disabled={arrangedIds.length === 0 || submitting}
													onClick={() => {
														setArrangedIds([]);
														setArrangeAnnouncement(t("clearedTheWholeOrderSo"));
														window.requestAnimationFrame(() => arrangeSlotsRef.current?.focus());
													}}
												>
													{t("rearrange")}
												</Button>
												<Button
													type="button"
													className="sentence-action-btn"
													disabled={!isCompleteArrangement(arrangedIds, activeExercise.options) || submitting}
													onClick={handleSubmitArrange}
													data-testid="sentence-arrange-submit-btn"
												>
													{submitting ? t("checkingTheOrder") : t("checkOrder")}
												</Button>
											</div>
										)}
									</section>
								)}

								{submitError && (
									<div className="sentence-alert" role="alert" data-testid="sentence-submit-error">
										<p>{label(submitError.message)}</p>
										<div className="sentence-alert-actions">
											{pendingSubmission && activeExercise && (
												<Button
													type="button"
													className="sentence-action-btn"
													disabled={submitting}
													onClick={() =>
														void executeSubmit(activeUnit, activeExercise, pendingSubmission.payload)
													}
													data-testid="sentence-retry-same-payload-btn"
												>
													{t("resubmitTheAnswerYouChose")}
												</Button>
											)}
											{(submitError.restartExercise || pendingSubmission) && (
												<Button
													type="button"
													variant="outline"
													className="sentence-action-btn"
													disabled={exerciseBusy || submitting}
													onClick={() => void startFreshExercise(activeUnit, activeMode)}
													data-testid="sentence-new-exercise-btn"
												>
													{t("createANewQuestionRound")}
												</Button>
											)}
										</div>
									</div>
								)}

								{verdict && (
									<section
										ref={feedbackRef}
										tabIndex={-1}
										role="status"
										aria-live="polite"
										className={`sentence-feedback ${verdict.correct ? "tone-correct" : "tone-wrong"}`}
										data-testid="sentence-feedback"
									>
										<div className="sentence-feedback-head">
											<span className="sentence-feedback-title">
												{verdict.correct ? (
													<>
														<CheckCircle2 size={20} aria-hidden="true" />
														{t("correct")}
													</>
												) : (
													<>
														<AlertTriangle size={20} aria-hidden="true" />
														{t("notQuite")}
													</>
												)}
											</span>

											{isFirstTryCorrectVerdict(verdict) ? (
												<span className="sentence-pill tone-done" data-testid="sentence-first-try-chip">
													<Sparkles size={13} aria-hidden="true" />
													{t("correctOnTheFirstTry")}
												</span>
											) : (
												<span className="sentence-pill tone-wrong" data-testid="sentence-first-try-chip">
													{t("firstTryNotPassed")}
												</span>
											)}
										</div>

										{(verdict.vietnameseMeaning || verdict.signGloss) && (
											<div className="sentence-feedback-reveal" data-testid="sentence-feedback-reveal">
												{verdict.vietnameseMeaning && (
													<div className="sentence-reveal-row">
														<span className="sentence-reveal-label">
															{verdict.correct ? t("vietnameseMeaning") : t("correctMeaning2")}
														</span>
														<span className="sentence-reveal-value">{verdict.vietnameseMeaning}</span>
													</div>
												)}
												{verdict.signGloss && (
													<div className="sentence-reveal-row">
														<span className="sentence-reveal-label">{t("signDescription2")}</span>
														<span className="sentence-reveal-value">{verdict.signGloss}</span>
													</div>
												)}
											</div>
										)}

										{verdict.replayed && (
											<p className="sentence-feedback-note" data-testid="sentence-replayed-note">
												{t("theServerAlreadyRecordedThis")}
											</p>
										)}

										{!verdict.correct && (
											<p className="sentence-feedback-note">
												{t("eachQuestionRoundCanOnly")}
											</p>
										)}

										<div className="sentence-feedback-actions">
											{verdict.correct ? (
												<>
													{nextUnlockedId ? (
														<Button
															type="button"
															className="sentence-action-btn"
															onClick={() => selectUnit(nextUnlockedId)}
															data-testid="sentence-next-unit-btn"
														>
															<span>{t("nextSentence")}</span>
															<ArrowRight size={16} aria-hidden="true" />
														</Button>
													) : (
														<Button
															type="button"
															className="sentence-action-btn"
															onClick={openCompletion}
															data-testid="sentence-finish-btn"
														>
															<span>
																{dailyGoalReached
																	? t("seeSummaryGoToToday")
																	: t("seeSummary")}
															</span>
															<ArrowRight size={16} aria-hidden="true" />
														</Button>
													)}
													<Button
														type="button"
														variant="outline"
														className="sentence-action-btn"
														disabled={
															exerciseBusy ||
															(reviewOnly &&
																completedReviews.current.has(activeUnit.id))
														}
														onClick={() => {
															sessionVerdicts.current.delete(activeUnit.id);
															void startFreshExercise(activeUnit, activeMode);
														}}
														data-testid="sentence-retry-new-btn"
													>
														<RotateCcw size={15} aria-hidden="true" />
														<span>{t("practiceThisSentenceAgain")}</span>
													</Button>
												</>
											) : (
												<>
													<Button
														type="button"
														className="sentence-action-btn"
														disabled={
															exerciseBusy ||
															(reviewOnly &&
																completedReviews.current.has(activeUnit.id))
														}
														onClick={() => {
															sessionVerdicts.current.delete(activeUnit.id);
															void startFreshExercise(activeUnit, activeMode);
														}}
														data-testid="sentence-retry-new-btn"
													>
														<RotateCcw size={15} aria-hidden="true" />
														<span>{t("tryAgainWithANew")}</span>
													</Button>
													{nextUnlockedId ? (
														<Button
															type="button"
															variant="outline"
															className="sentence-action-btn"
															onClick={() => selectUnit(nextUnlockedId)}
															data-testid="sentence-next-unit-btn"
														>
															<span>{t("goToTheNextSentence")}</span>
															<ArrowRight size={16} aria-hidden="true" />
														</Button>
													) : (
														<Button
															type="button"
															variant="outline"
															className="sentence-action-btn"
															onClick={openCompletion}
															data-testid="sentence-finish-btn"
														>
															<span>
																{dailyGoalReached
																	? t("seeSummaryGoToToday")
																	: t("seeSummary")}
															</span>
														</Button>
													)}
												</>
											)}
										</div>
									</section>
								)}
							</>
						)}
						{(() => {
							const labels = sentencePublicationLabels(activeUnit);
							const reviewNotice = labels.find(
								(label) => label === "Nghĩa tham khảo, đang chờ biên tập",
							);
							const sourceLine = labels.find((label) =>
								label.startsWith("Nguồn: "),
							);
							const rawLicense = activeUnit.license?.trim();
							const includeLicense =
								Boolean(rawLicense) &&
								(!sourceLine ||
									!` ${sourceLine.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `.includes(
										` ${rawLicense!.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `,
									));
							const creditText = [
								sourceLine ? t("sourceLine", { source: sourceLine.slice("Nguồn: ".length) }) : "",
								includeLicense ? t("licenseLine", { license: rawLicense ?? "" }) : "",
							]
								.filter(Boolean)
								.join(" · ");
							if (!reviewNotice && !creditText) return null;
							return (
								<footer
									className="sentence-publication-footer"
									data-testid="sentence-publication-notice"
								>
									{reviewNotice && (
										<span className="sentence-publication-chip">
											<AlertTriangle size={13} aria-hidden="true" />
											<span>{label(reviewNotice)}</span>
										</span>
									)}
									{creditText && (
										<p className="sentence-publication-credit">{creditText}</p>
									)}
								</footer>
							);
						})()}
					</div>

					<aside
						className={`sentence-panel sentence-sidebar${mobileListOpen ? " is-open" : ""}`}
						aria-label={t("sentenceLessonList")}
					>
						<button
							type="button"
							className="sentence-mobile-toggle"
							aria-expanded={mobileListOpen}
							aria-controls={sidebarId}
							onClick={() => setMobileListOpen((open) => !open)}
						>
							<span className="sentence-feedback-title">
								<ListChecks size={17} aria-hidden="true" />
								<span>
									{t("sentenceListUnderstood", { understood: data.summary.meaningCorrect, total: data.summary.total })}
								</span>
							</span>
							<ChevronDown size={18} aria-hidden="true" />
						</button>

						<div id={sidebarId} className="sentence-sidebar-body">
							<div className="sentence-sidebar-head">
								<h2>{t("topicSentences")}</h2>
								<div className="sentence-sidebar-progress">
									<span>
										{t("sentencesUnderstood2", { understood: data.summary.meaningCorrect, total: data.summary.total })}
									</span>
									<strong>
										{data.summary.total > 0
											? Math.round((data.summary.meaningCorrect / data.summary.total) * 100)
											: 0}
										%
									</strong>
								</div>
							</div>

							<nav className="sentence-sidebar-nav" aria-label={t("chooseASentenceLesson")}>
								{data.units.map((unit) => {
									const isCurrent = unit.id === activeUnit.id;
									return (
										<button
											key={unit.id}
											type="button"
											className={`sentence-unit-row${isCurrent ? " is-active" : ""}${unit.locked ? " is-locked" : ""}`}
											aria-current={isCurrent ? "step" : undefined}
											onClick={() => selectUnit(unit.id)}
											data-testid={`sentence-unit-row-${unit.order}`}
										>
											<span className="sentence-unit-ordinal" aria-hidden="true">
												{String(unit.order).padStart(2, "0")}
											</span>
											<span className="sentence-unit-name">{unit.title}</span>
											{unit.locked ? (
												<span className="sentence-unit-state is-locked">{t("locked2")}</span>
											) : unit.progress?.meaningCorrect ? (
												<span className="sentence-unit-state is-done">{t("understood")}</span>
											) : null}
										</button>
									);
								})}
							</nav>

							{data.summary.unlocked > 0 && data.summary.meaningCorrect >= data.summary.unlocked && (
								<Button
									type="button"
									variant="outline"
									className="sentence-action-btn"
									onClick={() => setShowCompletion(true)}
									data-testid="sentence-sidebar-summary-btn"
								>
									<Trophy size={15} aria-hidden="true" />
									<span>{t("seeSummary")}</span>
								</Button>
							)}
						</div>
					</aside>
				</div>
			)}
		</div>
	);
}

export default SentenceUnitScreen;
