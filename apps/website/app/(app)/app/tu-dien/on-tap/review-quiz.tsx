"use client";

import {
	ArrowLeft,
	ArrowRight,
	BookOpen,
	Camera,
	Check,
	CheckCircle2,
	Eye,
	HelpCircle,
	History,
	Keyboard,
	Layers,
	Lightbulb,
	ListChecks,
	Play,
	RotateCcw,
	ShieldAlert,
} from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { useRouter } from "../../../../../lib/i18n/app-navigation";
import { strongTag, useReviewCopy, viTag } from "../../../../../lib/i18n/learning-review-client";
import { serverText } from "../../../../../lib/i18n/learning-review";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import {ReviewWordMeaning} from "../../../../../components/review-word-meaning";
import { VslDisclaimer } from "../../../../../components/ui/dictionary-meaning";
import { SignVideo } from "../../../../../components/ui/sign-video";
import { Button } from "../../../../../components/ui-app/button";
import { ApiError } from "../../../../../lib/app-session";
import {
	mistakesNotebookRoute,
	reviewPlaceholderRoute,
	studyingRoute,
	todayReviewRoute,
	topicHref,
} from "../../../../../lib/app-routes";
import {
	buildTodayReviewPlan,
	fetchReviewQueue,
	type ReviewQueueData,
	SENTENCE_REVIEW_TODAY_HREF,
} from "../../../../../lib/learning-review-queue";
import {
	assessRecallAnswer,
	checkRecallAnswer,
	fetchDueTopics,
	fetchReviewQuiz,
	fetchTopicReviewSummary,
	requestRecallHint,
	saveReviewQuizAnswers,
	startTopicReviewQuiz,
	submitReviewQuiz,
} from "../../../../../lib/review-quiz-api";
import { LearningError, LearningPager, LearningRefresh } from "../learn-controls";
import { isObjectId } from "../library";
import { type AnswerMask, answerMaskRectsForKind } from "../../../../../lib/learning-text";
import {
	cameraRecoveryHref,
	classifyResultItem,
	cleanQuizDefinition,
	countAnsweredQuestions,
	firstUnansweredIndex,
	isQuestionDone,
	isQuizComplete,
	itemNeedsCameraPractice,
	ladderStatusLabel,
	localizedServerText,
	MAX_QUIZ_QUESTIONS,
	type DueOverview,
	type QuizFormat,
	type QuizQuestion,
	type RecallAssessment,
	type ReviewQuizData,
	quizErrorMessage,
	REVIEW_LADDER_DAYS,
	quizAnswerMask,
	summarizeResultBuckets,
} from "./review-quiz-model";
import "./review-quiz.css";

const OPTION_KEYS = ["A", "B", "C", "D"] as const;
const SKELETON_IDS = ["rq-sk-1", "rq-sk-2", "rq-sk-3", "rq-sk-4"] as const;

function QuizFrame({ src, label, mask, testId }: {
	src: string;
	label: string;
	mask: AnswerMask;
	testId?: string;
}) {
	const [ratio, setRatio] = useState(16 / 9);
	const frameRatio = ratio / (16 / 9);
	return (
		<div style={{
			position: "absolute",
			left: "50%",
			top: "50%",
			transform: "translate(-50%, -50%)",
			width: `${Math.min(1, frameRatio) * 100}%`,
			height: `${Math.min(1, 1 / frameRatio) * 100}%`,
		}}>
			{/* biome-ignore lint/performance/noImgElement: Managed media frames. */}
			<img className="quiz-media-img" src={src} alt={label} loading="lazy" decoding="async" onLoad={({ currentTarget }) => {
				setRatio(currentTarget.naturalWidth / currentTarget.naturalHeight);
			}} />
			{answerMaskRectsForKind(mask).map(({ x, y, w, h, color }) => (
				<span key={`${x}:${y}`} className="quiz-answer-mask" data-testid={testId} aria-hidden="true" style={{
					left: `${x * 100}%`,
					top: `${y * 100}%`,
					width: `${w * 100}%`,
					height: `${h * 100}%`,
					backgroundColor: color,
					borderRadius: 0,
				}} />
			))}
		</div>
	);
}
function QuizMedia({
	videoPath,
	posterPath,
	imagePaths,
	label,
	masked,
	showFramesToggle = false,
	showMaskBadge = true,
}: {
	videoPath?: string;
	posterPath?: string;
	imagePaths: readonly string[];
	label: string;
	masked: AnswerMask;
	showFramesToggle?: boolean;
	showMaskBadge?: boolean;
}) {
	const { t } = useReviewCopy();
	const [showFrames, setShowFrames] = useState(false);
	const fallbackImage = posterPath ?? imagePaths[0];

	return (
		<div className="quiz-media-block" data-masked={masked ? "true" : "false"}>
			{videoPath ? (
				<SignVideo
					key={`${videoPath}-${masked ? "m" : "u"}`}
					src={videoPath}
					poster={posterPath}
					label={label}
					maskAnswer={masked}
				/>
			) : (
				<div className="quiz-media-frame">
					{fallbackImage ? (
						<QuizFrame key={fallbackImage} src={fallbackImage} label={label} mask={masked} testId="sign-video-answer-mask" />
					) : (
						<div className="quiz-media-img" role="status">
							{t("qNoMedia")}
						</div>
					)}
				</div>
			)}

			{masked && showMaskBadge && (
				<p className="quiz-mask-badge">
					<Eye size={14} aria-hidden="true" />
					{t("qMaskBadge")}
				</p>
			)}

			{showFramesToggle && imagePaths.length > 1 && (
				<>
					<Button
						type="button"
						variant="ghost"
						className="quiz-frames-toggle"
						aria-expanded={showFrames}
						onClick={() => setShowFrames((prev) => !prev)}
					>
						<Layers size={16} aria-hidden="true" />
						{showFrames ? t("qFramesHide") : t("qFramesShow", { count: imagePaths.length })}
					</Button>
					{showFrames && (
						<section className="quiz-frames-strip" aria-label={t("qFramesAria")}>
							{imagePaths.map((src, idx) => (
								<div className="quiz-frame-item" key={src}>
									<QuizFrame src={src} label={t("qFrameAlt", { index: idx + 1 })} mask={masked} />
								</div>
							))}
						</section>
					)}
				</>
			)}
		</div>
	);
}

function ReviewResultMediaDetails({ question, word }: { question: QuizQuestion; word: string }) {
	const { t } = useReviewCopy();
	const [open, setOpen] = useState(false);
	return (
		<details
			className="review-result-details"
			onToggle={(event) => setOpen(event.currentTarget.open)}
		>
			<summary>{t("qReplayDetails")}</summary>
			{open && (
				<div className="review-result-media">
					<QuizMedia
						videoPath={question.videoPath}
						posterPath={question.posterPath}
						imagePaths={question.imagePaths}
						label={t("qSampleVideo", { word })}
						masked={false}
					/>
				</div>
			)}
		</details>
	);
}

export function ReviewHub() {
	const copy = useReviewCopy();
	const { t } = copy;
	const { request } = useAppAccount();
	const router = useRouter();
	const searchParams = useSearchParams();
	const requestedTopic = searchParams.get("topic")?.toLowerCase() ?? "";
	const highlightedTopicId = isObjectId(requestedTopic) ? requestedTopic : "";

	const [page, setPage] = useState(1);
	const [revision, setRevision] = useState(0);
	const [overview, setOverview] = useState<DueOverview>();
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState("");
	const [format, setFormat] = useState<QuizFormat>("VIDEO_CHOICE");
	const [startingTopicId, setStartingTopicId] = useState("");
	const [startError, setStartError] = useState("");
	const [conflictTopicId, setConflictTopicId] = useState("");
	const [conflictKind, setConflictKind] = useState<"QUIZ_UPDATED" | "QUIZ_MEDIA_UNAVAILABLE" | "">("");

	const activeStart = useRef<AbortController | null>(null);
	const headingRef = useRef<HTMLHeadingElement>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: revision explicitly triggers reload.
	useEffect(() => {
		const controller = new AbortController();
		setLoading(true);
		setLoadError("");
		void fetchDueTopics(request, page, controller.signal)
			.then((data) => {
				if (controller.signal.aborted) return;
				setOverview(data);
				if (page > data.pages) setPage(data.pages);
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				setLoadError(quizErrorMessage(error, t("rhLoadFailed"), copy));
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [page, revision, request, copy, t]);

	useEffect(() => () => activeStart.current?.abort(), []);

	async function handleStartQuiz(topicId: string, chosenFormat: QuizFormat = format) {
		if (activeStart.current) return;
		const controller = new AbortController();
		activeStart.current = controller;
		setStartingTopicId(topicId);
		setStartError("");
		setConflictTopicId("");
		setConflictKind("");
		try {
			const quiz = await startTopicReviewQuiz(request, topicId, chosenFormat, controller.signal);
			if (!controller.signal.aborted) {
				router.push(`${reviewPlaceholderRoute.next}/${quiz.id}`);
			}
		} catch (error: unknown) {
			if (controller.signal.aborted) return;
			if (error instanceof ApiError && (error.code === "QUIZ_UPDATED" || error.code === "QUIZ_MEDIA_UNAVAILABLE")) {
				setConflictTopicId(topicId);
				setConflictKind(error.code);
			}
			setStartError(quizErrorMessage(error, t("rhStartFailed"), copy));
		} finally {
			if (!controller.signal.aborted) {
				activeStart.current = null;
				setStartingTopicId("");
			}
		}
	}

	const dueTotal = overview?.summary.review ?? 0;
	const sortedTopics = overview
		? [...overview.items].sort((a, b) => {
				if (highlightedTopicId && a.id === highlightedTopicId) return -1;
				if (highlightedTopicId && b.id === highlightedTopicId) return 1;
				return b.review - a.review;
			})
		: [];

	const backHref = highlightedTopicId ? topicHref(highlightedTopicId) : studyingRoute.next;
	const backLabel = highlightedTopicId ? t("rhBackTopic") : t("rhBackStudying");

	return (
		<div className="app-learning-hub review-quiz-page" data-testid="review-hub">
			<LearningRefresh
				title={t("rhTitle")}
				refresh={() => setRevision((v) => v + 1)}
				busy={loading || !!startingTopicId}
			/>

			<div className="review-topbar">
				<AppLink href={backHref} className="review-back-link">
					<ArrowLeft size={18} aria-hidden="true" />
					{backLabel}
				</AppLink>
				<div className="review-empty-actions">
					<Button variant="outline" size="sm" asChild>
						<AppLink href={todayReviewRoute.next}>
							<Play size={15} aria-hidden="true" />
							{t("reviewToday")}
						</AppLink>
					</Button>
					<Button variant="ghost" size="sm" asChild>
						<AppLink href={mistakesNotebookRoute.next}>
							<BookOpen size={15} aria-hidden="true" />
							{t("mistakesNotebook")}
						</AppLink>
					</Button>
				</div>
			</div>

			<section className="review-hero" aria-labelledby="review-hub-heading">
				<div className="review-hero-head">
					<div className="review-hero-title">
						<h1 id="review-hub-heading" ref={headingRef} tabIndex={-1}>
							{t("rhHeading")}
						</h1>
						<p>
							{t("rhIntro", { max: MAX_QUIZ_QUESTIONS, days: REVIEW_LADDER_DAYS.join(" / ") })}
						</p>
					</div>
					{!loading && overview && (
						<span className="review-due-pill" data-empty={dueTotal === 0} data-testid="review-due-summary">
							<RotateCcw size={16} aria-hidden="true" />
							{dueTotal > 0 ? t("rhDueSummary", { count: dueTotal }) : t("rhNoneDue")}
						</span>
					)}
				</div>

				{dueTotal > 0 && (
					<fieldset className="review-mode-fieldset" disabled={!!startingTopicId}>
						<legend>{t("rhModeLegend")}</legend>
						<div className="review-mode-grid">
							<button
								type="button"
								className="review-mode-card"
								aria-pressed={format === "VIDEO_CHOICE"}
								onClick={() => setFormat("VIDEO_CHOICE")}
							>
								<strong>
									<ListChecks size={17} aria-hidden="true" />
									{t("rhModeChoice")}
								</strong>
								<span>{t("rhModeChoiceDesc")}</span>
							</button>
							<button
								type="button"
								className="review-mode-card"
								aria-pressed={format === "VIDEO_RECALL"}
								onClick={() => setFormat("VIDEO_RECALL")}
							>
								<strong>
									<Keyboard size={17} aria-hidden="true" />
									{t("rhModeRecall")}
								</strong>
								<span>{t("rhModeRecallDesc")}</span>
							</button>
						</div>
					</fieldset>
				)}
			</section>

			{startError && (
				<div className="review-alert" role="alert" data-testid="review-start-error">
					<p>{startError}</p>
					{conflictTopicId && (
						<div className="review-alert-actions">
							<Button
								type="button"
								variant="outline"
								disabled={!!startingTopicId}
								onClick={() => void handleStartQuiz(conflictTopicId, "VIDEO_RECALL")}
							>
								{conflictKind === "QUIZ_UPDATED" ? t("rhContinueRecall") : t("rhSwitchRecall")}
							</Button>
						</div>
					)}
				</div>
			)}

			{loading && !overview && (
				<div className="review-skeleton-grid" role="status" aria-label={t("rhLoadingAria")}>
					{SKELETON_IDS.map((key) => (
						<div className="review-skeleton-card" key={key}>
							<span className="app-skeleton-line app-skeleton-title" />
							<span className="app-skeleton-line app-skeleton-mid" />
						</div>
					))}
				</div>
			)}

			{loadError && !loading && (
				<LearningError message={loadError} retry={() => setRevision((v) => v + 1)} />
			)}

			{!loading && !loadError && overview && sortedTopics.length === 0 && (
				<section className="review-empty-card" role="status" data-testid="review-hub-empty">
					<CheckCircle2 size={44} aria-hidden="true" />
					<h2>{t("rhEmptyTitle")}</h2>
					<p>
						{t("rhEmptyBody")}
					</p>
					<div className="review-empty-actions">
						<Button asChild>
							<AppLink href={studyingRoute.next}>
								<BookOpen size={16} aria-hidden="true" />
								{t("rhBackStudying")}
							</AppLink>
						</Button>
						<Button variant="outline" asChild>
							<AppLink href="/app/tu-dien">{t("rhExploreTopics")}</AppLink>
						</Button>
					</div>
				</section>
			)}

			{!loading && !loadError && overview && sortedTopics.length > 0 && (
				<section aria-label={t("rhTopicsAria")}>
					<div className="review-topic-grid" data-testid="review-topic-list">
						{sortedTopics.map((topic) => {
							const isStarting = startingTopicId === topic.id;
							const percent = topic.total > 0 ? Math.round((topic.remembered / topic.total) * 100) : 0;
							return (
								<article
									key={topic.id}
									className="review-topic-card"
									data-highlighted={topic.id === highlightedTopicId ? "true" : undefined}
									data-testid="review-topic-card"
								>
									<div className="review-topic-head">
										<h2 lang="vi">{topic.name}</h2>
										<span className="review-topic-count">{t("rhTopicDue", { count: topic.review })}</span>
									</div>
									<div className="review-topic-meta">
										<span>
											{t("rhTopicMeta", { remembered: topic.remembered, total: topic.total, percent, learning: topic.learning })}
										</span>
										<progress
											className="review-progress-bar"
											value={topic.remembered}
											max={topic.total || 1}
											aria-label={t("rhTopicProgressAria", { name: topic.name, remembered: topic.remembered, total: topic.total })}
										/>
									</div>
									<div className="review-topic-actions">
										<Button
											type="button"
											disabled={!!startingTopicId}
											onClick={() => void handleStartQuiz(topic.id)}
										>
											<Play size={16} aria-hidden="true" />
											{isStarting
												? t("rhCreating")
												: t("rhStart", { count: Math.min(topic.review, MAX_QUIZ_QUESTIONS) })}
										</Button>
										<Button variant="outline" asChild>
											<AppLink href={topicHref(topic.id)}>{t("rhViewTopic")}</AppLink>
										</Button>
									</div>
								</article>
							);
						})}
					</div>
					<LearningPager
						page={overview.page}
						pages={overview.pages}
						busy={loading || !!startingTopicId}
						change={setPage}
					/>
				</section>
			)}
		</div>
	);
}

export function ReviewQuizPage() {
	const { t } = useReviewCopy();
	const params = useParams<{ id: string }>();
	if (!isObjectId(params.id) || params.id.length !== 24) {
		return (
			<div className="app-learning-hub review-quiz-page">
				<AppHeaderContent title={t("rhTitle")} />
				<section className="review-empty-card" role="alert">
					<ShieldAlert size={40} aria-hidden="true" />
					<h1>{t("qNotFoundTitle")}</h1>
					<p>{t("qNotFoundBody")}</p>
					<Button asChild>
						<AppLink href={reviewPlaceholderRoute.next}>{t("qBackToReview")}</AppLink>
					</Button>
				</section>
			</div>
		);
	}
	return <ReviewQuizAttempt key={params.id.toLowerCase()} id={params.id.toLowerCase()} />;
}

function ReviewQuizAttempt({ id }: { id: string }) {
	const copy = useReviewCopy();
	const { t } = copy;
	const { request } = useAppAccount();
	const router = useRouter();
	const searchParams = useSearchParams();
	const sourceTodayParam = searchParams.get("source") === "today";

	const [quiz, setQuiz] = useState<ReviewQuizData>();
	const [answers, setAnswers] = useState<string[]>([]);
	const [savedAnswers, setSavedAnswers] = useState<string[]>([]);
	const [topicName, setTopicName] = useState("");
	const [remainingDue, setRemainingDue] = useState<number | null>(null);
	const [todayQueueAfter, setTodayQueueAfter] = useState<ReviewQueueData | null>(null);
	const [todayQueueLoading, setTodayQueueLoading] = useState(false);
	const [todayQueueError, setTodayQueueError] = useState(false);

	const [index, setIndex] = useState(0);
	const [loading, setLoading] = useState(true);
	const [loadRevision, setLoadRevision] = useState(0);
	const [loadError, setLoadError] = useState("");
	const [actionError, setActionError] = useState("");
	const [actionErrorCode, setActionErrorCode] = useState("");
	const [failedOp, setFailedOp] = useState("");
	const [pending, setPending] = useState("");
	const [saveStatus, setSaveStatus] = useState("");

	const activeOp = useRef<AbortController | null>(null);
	const queueOp = useRef<AbortController | null>(null);
	const questionHeadingRef = useRef<HTMLHeadingElement>(null);
	const feedbackRef = useRef<HTMLDivElement>(null);
	const resultHeadingRef = useRef<HTMLHeadingElement>(null);

	const refreshTodayQueueAfter = useCallback(
		(externalSignal?: AbortSignal) => {
			queueOp.current?.abort();
			const controller = new AbortController();
			queueOp.current = controller;
			const signal = externalSignal ?? controller.signal;
			setTodayQueueLoading(true);
			setTodayQueueError(false);
			void fetchReviewQueue(request, signal)
				.then((queue) => {
					if (!signal.aborted) setTodayQueueAfter(queue);
				})
				.catch(() => {
					if (!signal.aborted) setTodayQueueError(true);
				})
				.finally(() => {
					if (!signal.aborted) {
						if (queueOp.current === controller) queueOp.current = null;
						setTodayQueueLoading(false);
					}
				});
		},
		[request],
	);

	const applyQuiz = useCallback((next: ReviewQuizData, keepDraft = false) => {
		setQuiz(next);
		setSavedAnswers(next.answers);
		setAnswers((prev) => (keepDraft && prev.length === next.answers.length ? prev : [...next.answers]));
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: loadRevision explicitly retries initial load.
	useEffect(() => {
		const controller = new AbortController();
		setLoading(true);
		setLoadError("");
		void fetchReviewQuiz(request, id, controller.signal)
			.then((data) => {
				if (controller.signal.aborted) return;
				applyQuiz(data, false);
				setIndex(data.status === "DRAFT" ? firstUnansweredIndex(data) : 0);
				if (data.status === "COMPLETED" && data.topicId) {
					void fetchTopicReviewSummary(request, data.topicId, controller.signal).then((meta) => {
						if (controller.signal.aborted) return;
						if (meta.topicName) setTopicName(meta.topicName);
						setRemainingDue(meta.reviewCount);
					});
				} else if (data.status === "COMPLETED" && (sourceTodayParam || (!data.topicId && !data.collectionId))) {
					refreshTodayQueueAfter(controller.signal);
				}
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				setLoadError(quizErrorMessage(error, t("qLoadFailed"), copy));
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [id, loadRevision, request, applyQuiz, refreshTodayQueueAfter, sourceTodayParam, copy, t]);

	useEffect(
		() => () => {
			activeOp.current?.abort();
			queueOp.current?.abort();
		},
		[],
	);

	const isDirty = answers.length === savedAnswers.length && answers.some((val, i) => val !== savedAnswers[i]);
	const question: QuizQuestion | undefined = quiz?.questions[index];
	const busy = !!pending;

	const runOp = useCallback(
		async (tag: string, fallback: string, fn: (signal: AbortSignal) => Promise<void>) => {
			if (activeOp.current) return;
			const controller = new AbortController();
			activeOp.current = controller;
			setPending(tag);
			setActionError("");
			setActionErrorCode("");
			setFailedOp("");
			try {
				await fn(controller.signal);
			} catch (error: unknown) {
				if (!controller.signal.aborted) {
					setActionError(quizErrorMessage(error, fallback, copy));
					setActionErrorCode(error instanceof ApiError && typeof error.code === "string" ? error.code : "");
					setFailedOp(tag);
				}
			} finally {
				if (!controller.signal.aborted) {
					activeOp.current = null;
					setPending("");
				}
			}
		},
		[copy],
	);

	const persistAnswers = useCallback(
		async (nextAnswers: string[], signal?: AbortSignal) => {
			const updated = await saveReviewQuizAnswers(request, id, nextAnswers, signal);
			if (signal?.aborted) return;
			applyQuiz(updated, false);
			setSaveStatus(t("qSaved"));
		},
		[applyQuiz, id, request, t],
	);

	const handleSelectChoice = useCallback(
		(optionValue: string) => {
			if (quiz?.status !== "DRAFT" || quiz.kind !== "VIDEO_CHOICE" || busy) return;
			const nextAnswers = answers.map((val, idx) => (idx === index ? optionValue : val));
			setAnswers(nextAnswers);
			setSaveStatus(t("qSavingEllipsis"));
			void runOp("save", t("qErrSaveChoice"), async (signal) => {
				await persistAnswers(nextAnswers, signal);
			});
		},
		[answers, busy, index, persistAnswers, quiz, runOp, t],
	);

	// Keyboard shortcuts 1-4 for VIDEO_CHOICE
	useEffect(() => {
		if (quiz?.status !== "DRAFT" || quiz.kind !== "VIDEO_CHOICE" || busy) return;
		const options = quiz.questions[index]?.options;
		if (!options?.length) return;
		const currentOptions = options;
		function onKeyDown(event: KeyboardEvent) {
			if (event.altKey || event.ctrlKey || event.metaKey) return;
			const target = event.target as HTMLElement | null;
			if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
			const num = Number(event.key);
			const picked = num >= 1 ? currentOptions[num - 1] : undefined;
			if (picked) {
				event.preventDefault();
				handleSelectChoice(picked.value);
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [busy, handleSelectChoice, index, quiz]);

	function focusHeading() {
		window.requestAnimationFrame(() => questionHeadingRef.current?.focus());
	}

	async function moveTo(nextIndex: number) {
		if (!quiz || busy || nextIndex < 0 || nextIndex >= quiz.questions.length) return;
		if (quiz.kind === "VIDEO_RECALL" && isDirty) {
			// Persist only draft text for unchecked entries; checked entries must remain identical to server value.
			const safeSnapshot = answers.map((val, i) => {
				const resp = quiz.questions[i]?.response;
				return resp ? resp.answer : val;
			});
			await runOp("save", t("qErrSaveText"), async (signal) => {
				await persistAnswers(safeSnapshot, signal);
				if (!signal.aborted) {
					setIndex(nextIndex);
					setSaveStatus("");
					focusHeading();
				}
			});
			return;
		}
		setActionError("");
		setSaveStatus("");
		setIndex(nextIndex);
		focusHeading();
	}

	function handleHint() {
		if (!quiz || !question || question.response || busy) return;
		void runOp("hint", t("qErrHint"), async (signal) => {
			const updated = await requestRecallHint(request, id, question.entryId, signal);
			if (!signal.aborted) applyQuiz(updated, true);
		});
	}

	function handleCheckRecall(skip = false) {
		if (!quiz || !question || question.response || busy) return;
		const value = answers[index] ?? "";
		if (!skip && !value.trim()) {
			setActionError(t("qEnterOrSkip"));
			return;
		}
		void runOp(skip ? "skip" : "check", t("qErrCheck"), async (signal) => {
			const updated = await checkRecallAnswer(request, id, question.entryId, skip ? "" : value, skip, signal);
			if (!signal.aborted) {
				applyQuiz(updated, false);
				window.requestAnimationFrame(() => feedbackRef.current?.focus());
			}
		});
	}

	function handleAssessRecall(assessment: RecallAssessment) {
		if (!quiz || !question?.response || busy) return;
		void runOp(`assess:${assessment}`, t("qErrAssess"), async (signal) => {
			const updated = await assessRecallAnswer(request, id, question.entryId, assessment, signal);
			if (!signal.aborted) applyQuiz(updated, false);
		});
	}

	function handleSubmit() {
		if (!quiz || busy) return;
		if (quiz.status !== "DRAFT") return;
		if (!isQuizComplete(quiz)) {
			const missing = firstUnansweredIndex(quiz);
			setActionError(t("qFinishQuestion", { index: missing + 1 }));
			void moveTo(missing);
			return;
		}
		void runOp("submit", t("qErrSubmit"), async (signal) => {
			if (isDirty) {
				const safeSnapshot =
					quiz.kind === "VIDEO_RECALL"
						? answers.map((val, i) => quiz.questions[i]?.response?.answer ?? val)
						: answers;
				await persistAnswers(safeSnapshot, signal);
			}
			const completed = await submitReviewQuiz(request, id, signal);
			if (signal.aborted) return;
			applyQuiz(completed, false);
			if (completed.topicId) {
				const meta = await fetchTopicReviewSummary(request, completed.topicId, signal);
				if (!signal.aborted) {
					setRemainingDue(meta.reviewCount);
					if (meta.topicName) setTopicName(meta.topicName);
				}
			} else if (sourceTodayParam || !completed.collectionId) {
				refreshTodayQueueAfter();
			}
			window.requestAnimationFrame(() => resultHeadingRef.current?.focus());
		});
	}

	function handleContinueNextBatch() {
		const targetTopicId = quiz?.topicId;
		if (!quiz || !targetTopicId || busy) return;
		const nextFormat: QuizFormat = quiz.kind === "VIDEO_RECALL" ? "VIDEO_RECALL" : "VIDEO_CHOICE";
		void runOp("next-batch", t("qErrNextBatch"), async (signal) => {
			const nextQuiz = await startTopicReviewQuiz(request, targetTopicId, nextFormat, signal);
			if (!signal.aborted) {
				router.push(`${reviewPlaceholderRoute.next}/${nextQuiz.id}`);
			}
		});
	}

	if (loading) {
		return (
			<div className="app-learning-hub review-quiz-page" data-testid="review-quiz-loading">
				<AppHeaderContent title={t("rhTitle")} />
				<div className="review-card" role="status" aria-label={t("qLoadingAria")}>
					<span className="app-skeleton-line app-skeleton-title" />
					<span className="app-skeleton-line app-skeleton-mid" />
				</div>
			</div>
		);
	}

	if (loadError || !quiz) {
		return (
			<div className="app-learning-hub review-quiz-page" data-testid="review-quiz-error">
				<AppHeaderContent title={t("rhTitle")} />
				<div className="review-topbar">
					<AppLink href={reviewPlaceholderRoute.next} className="review-back-link">
						<ArrowLeft size={18} aria-hidden="true" />
						{t("qBackToList")}
					</AppLink>
				</div>
				<LearningError
					message={loadError || t("qNotFoundShort")}
					retry={() => setLoadRevision((v) => v + 1)}
				/>
			</div>
		);
	}

	if (quiz.kind === "CAMERA") {
		return (
			<div className="app-learning-hub review-quiz-page">
				<AppHeaderContent title={t("rhTitle")} />
				<section className="review-empty-card" role="status">
					<ShieldAlert size={40} aria-hidden="true" />
					<h1>{t("qCameraTitle")}</h1>
					<p>{t("qCameraBody")}</p>
					<Button asChild>
						<AppLink href={reviewPlaceholderRoute.next}>{t("qBackToReview")}</AppLink>
					</Button>
				</section>
			</div>
		);
	}

	if (quiz.status === "ABANDONED") {
		return (
			<div className="app-learning-hub review-quiz-page">
				<AppHeaderContent title={t("rhTitle")} />
				<section className="review-empty-card" role="status">
					<History size={40} aria-hidden="true" />
					<h1>{t("qClosedTitle")}</h1>
					<p>{t("qClosedBody")}</p>
					<Button asChild>
						<AppLink href={reviewPlaceholderRoute.next}>{t("qBackToReview")}</AppLink>
					</Button>
				</section>
			</div>
		);
	}

	// COMPLETED RESULT VIEW
	if (quiz.status === "COMPLETED" && quiz.result) {
		const buckets = summarizeResultBuckets(quiz.result);
		const isRecall = quiz.kind === "VIDEO_RECALL";
		const isTodaySession = sourceTodayParam || (!quiz.topicId && !quiz.collectionId);
		const canContinue = Boolean(quiz.topicId && remainingDue !== null && remainingDue > 0);
		const todayAfterPlan = todayQueueAfter ? buildTodayReviewPlan(todayQueueAfter) : null;
		const todayAfterSummary = todayAfterPlan?.summary ?? null;
		const canContinueSentences = Boolean(todayAfterPlan?.canStartSentenceSession);
		const canContinueWords = Boolean(todayAfterPlan?.canStartWordSession);
		const todayNextHref = canContinueSentences
			? SENTENCE_REVIEW_TODAY_HREF
			: canContinueWords
				? todayReviewRoute.next
				: todayAfterSummary
					? todayReviewRoute.next
					: buckets.review > 0
						? mistakesNotebookRoute.next
						: todayReviewRoute.next;
		const todayNextLabel =
			canContinueSentences && todayAfterPlan
				? t("qNextSentences", { count: todayAfterPlan.sentenceBatchCount })
				: canContinueWords && todayAfterSummary
					? t("qNextWords", { count: todayAfterSummary.wordItemCount })
					: t("qBackToday");

		return (
			<div className="app-learning-hub review-quiz-page" data-testid="review-quiz-result">
				<AppHeaderContent title={t("qResultTitle")} />
				<div className="review-topbar">
					<AppLink
						href={isTodaySession ? todayReviewRoute.next : reviewPlaceholderRoute.next}
						className="review-back-link"
					>
						<ArrowLeft size={18} aria-hidden="true" />
						{isTodaySession ? t("qBackToday") : t("qBackToList")}
					</AppLink>
				</div>

				<section className="review-result-hero" aria-labelledby="review-result-heading">
					<div className="review-hero-head">
						<div className="review-hero-title">
							<h1 id="review-result-heading" ref={resultHeadingRef} tabIndex={-1}>
								{t("qDoneHeading")}
							</h1>
							<p>
								{topicName ? t.rich("qTopicPrefix", { name: topicName, vi: viTag }) : ""}
								{t.rich("qScoreLine", { score: quiz.result.score, solid: buckets.solid, total: quiz.result.total })}
							</p>
						</div>
					</div>

					<dl className="review-result-stats" aria-label={t("qStatsAria")}>
						<div data-tone="solid">
							<dt>{isRecall ? t("qStatSolidRecall") : t("qStatSolidChoice")}</dt>
							<dd>{buckets.solid}</dd>
						</div>
						{isRecall ? (
							<div>
								<dt>{t("qStatAssisted")}</dt>
								<dd>{buckets.assisted}</dd>
							</div>
						) : (
							<div>
								<dt>{t("qStatTotal")}</dt>
								<dd>{quiz.result.total}</dd>
							</div>
						)}
						<div data-tone="review">
							<dt>{t("qStatReview")}</dt>
							<dd>{buckets.review}</dd>
						</div>
					</dl>

					<div className="review-ladder-note">
						<RotateCcw size={17} aria-hidden="true" />
						<span>
							{t.rich("qLadderNote", { days: REVIEW_LADDER_DAYS.join(" → "), strong: strongTag })}
						</span>
					</div>

					{isTodaySession && (
						<div
							className="review-today-queue-box"
							data-tone={todayAfterSummary?.mode === "limit_reached" ? "cap" : undefined}
							role="status"
							aria-live="polite"
							data-testid="review-today-queue-status"
						>
							<div className="review-today-queue-copy">
								{todayQueueLoading && !todayAfterSummary ? (
									<strong>{t("qQueueUpdating")}</strong>
								) : todayAfterSummary ? (
									<>
										<strong>
											{todayAfterSummary.mode === "limit_reached"
												? t("qQueueCap", { done: todayAfterSummary.reviewedToday ?? 0, limit: todayAfterSummary.dailyLimit ?? 0 })
												: todayAfterSummary.reviewedToday !== null && todayAfterSummary.dailyLimit !== null
													? t("qQueueProgress", { done: todayAfterSummary.reviewedToday, limit: todayAfterSummary.dailyLimit, remaining: todayAfterSummary.remaining ?? 0 })
													: t("qQueueIncomplete")}
										</strong>
										<span className="review-today-queue-sub">
											{canContinueSentences && todayAfterPlan
												? t(canContinueWords ? "qQueueNextBoth" : "qQueueNextSentences", {
													sentences: todayAfterPlan.sentenceBatchCount,
													total: todayAfterPlan.totalDueSentences > todayAfterPlan.sentenceBatchCount ? t("qQueueTotalSuffix", { total: todayAfterPlan.totalDueSentences }) : "",
													words: todayAfterSummary.wordItemCount,
												})
												: canContinueWords
													? t("qQueueWordsLeft", { count: todayAfterSummary.wordItemCount })
													: serverText(copy, todayQueueAfter?.message) || t("qQueueAllDone")}
										</span>
									</>
								) : (
									<>
										<strong>{t("qResultSaved")}</strong>
										<span className="review-today-queue-sub">
											{todayQueueError ? t("qQueueFailedHint") : t("qQueueBackHint")}
										</span>
									</>
								)}
							</div>
							{(todayQueueError || todayQueueAfter?.degraded) && (
								<Button
									type="button"
									variant="outline"
									size="sm"
									disabled={todayQueueLoading}
									onClick={() => refreshTodayQueueAfter()}
								>
									{t("qUpdateQueue")}
								</Button>
							)}
						</div>
					)}

					{actionError && (
						<p className="review-alert" role="alert">
							{actionError}
						</p>
					)}

					<div className="review-result-actions">
						{isTodaySession ? (
							<>
								<Button asChild data-testid="review-today-next-step">
									<AppLink href={todayNextHref}>
										<ArrowRight size={16} aria-hidden="true" />
										{todayNextLabel}
									</AppLink>
								</Button>
								{todayNextHref !== todayReviewRoute.next && (
									<Button variant="outline" asChild data-testid="review-today-back-queue">
										<AppLink href={todayReviewRoute.next}>{t("qBackToday")}</AppLink>
									</Button>
								)}
								{buckets.review > 0 && todayNextHref !== mistakesNotebookRoute.next && (
									<Button variant="outline" asChild>
										<AppLink href={mistakesNotebookRoute.next}>{t("qMistakesPractice")}</AppLink>
									</Button>
								)}
								{buckets.review === 0 && !canContinueSentences && !canContinueWords && (
									<Button variant="outline" asChild>
										<AppLink href={studyingRoute.next}>{t("qKeepLearning")}</AppLink>
									</Button>
								)}
								<Button variant="ghost" asChild>
									<AppLink href="/app">{t("qHome")}</AppLink>
								</Button>
							</>
						) : (
							<>
								{canContinue && (
									<Button
										type="button"
										disabled={busy}
										onClick={handleContinueNextBatch}
										data-testid="review-continue-btn"
									>
										<Play size={16} aria-hidden="true" />
										{pending === "next-batch"
											? t("qOpening")
											: t("qContinue", { count: remainingDue ?? 0 })}
									</Button>
								)}
								<Button variant={canContinue ? "outline" : "default"} asChild>
									<AppLink href={reviewPlaceholderRoute.next}>{t("qBackToList")}</AppLink>
								</Button>
								{quiz.topicId && (
									<Button variant="outline" asChild>
										<AppLink href={topicHref(quiz.topicId)}>{t("rhBackTopic")}</AppLink>
									</Button>
								)}
							</>
						)}
					</div>
				</section>

				<section aria-labelledby="review-items-heading">
					<h2 id="review-items-heading" className="review-section-title">
						{t("qItemsHeading", { count: quiz.result.items.length })}
					</h2>
					{copy.locale === "en" && <VslDisclaimer locale="en" variant="app" />}
					<div className="review-result-list" data-testid="review-result-list">
						{quiz.result.items.map((item, idx) => {
							const outcome = classifyResultItem(item);
							const q = quiz.questions.find((question) => question.entryId === item.entryId) ?? quiz.questions[idx];
							const meaning = cleanQuizDefinition(item.definition);
							const recoveryHref = cameraRecoveryHref(quiz, item, q);
							return (
								<article className="review-result-item" key={item.entryId} data-outcome={outcome}>
									<div className="review-result-item-head">
										<h3 lang="vi">{item.word}</h3>
										<span className="review-outcome-pill" data-outcome={outcome}>
											{outcome === "solid" ? (
												<CheckCircle2 size={14} aria-hidden="true" />
											) : (
												<RotateCcw size={14} aria-hidden="true" />
											)}
											{ladderStatusLabel(item, undefined, copy)}
										</span>
									</div>
									<p>
										{t("qYourAnswer")}<strong lang={item.selectedAnswer ? "vi" : undefined}>{item.selectedAnswer || t("qDontRemember")}</strong>
										{item.correctAnswer && item.selectedAnswer !== item.correctAnswer && (
											<>
												{" "}
												· {t("qCorrectAnswer")}<strong lang="vi">{item.correctAnswer}</strong>
											</>
										)}
									</p>
									{item.feedback && (() => {
										const feedback = localizedServerText(item.feedback, "feedback", copy);
										return <p className="review-prompt-hint" lang={feedback.lang}>{feedback.text}</p>;
									})()}
									<ReviewWordMeaning meaning={item.meaningEn} />
									{meaning && <p>{t.rich("qMeaningLine", { meaning, vi: viTag })}</p>}
									{item.usageExample && <p className="review-prompt-hint">{t.rich("qExampleLine", { example: item.usageExample, vi: viTag })}</p>}
									{itemNeedsCameraPractice(item) && (
										<div className="review-camera-note" data-testid="review-camera-required-note">
											<span className="review-camera-note-copy">
												<Camera size={15} aria-hidden="true" />
												<span>{t("qCameraNote")}</span>
											</span>
											{recoveryHref && (
												<AppLink
													href={recoveryHref}
													className="review-camera-link"
													data-testid="review-camera-required-link"
												>
													<Camera size={14} aria-hidden="true" />
													{t("qCameraLink")}
												</AppLink>
											)}
										</div>
									)}
									{q && (q.videoPath || q.posterPath || q.imagePaths.length > 0) && (
										<ReviewResultMediaDetails question={q} word={item.word} />
									)}
								</article>
							);
						})}
					</div>
				</section>
			</div>
		);
	}

	// ACTIVE DRAFT QUIZ VIEW
	if (!question) {
		return (
			<div className="app-learning-hub review-quiz-page">
				<AppHeaderContent title={t("rhTitle")} />
				<section className="review-empty-card" role="status">
					<h1>{t("qNoQuestions")}</h1>
					<Button asChild>
						<AppLink href={reviewPlaceholderRoute.next}>{t("qBackToReview")}</AppLink>
					</Button>
				</section>
			</div>
		);
	}

	const answered = countAnsweredQuestions(quiz);
	const total = quiz.questions.length;
	const readyToSubmit = isQuizComplete(quiz);
	const isChoice = quiz.kind === "VIDEO_CHOICE";
	const isRecall = quiz.kind === "VIDEO_RECALL";
	const response = question.response;
	const masked = !response && quizAnswerMask(question);

	const recallTone = response
		? response.match === "EXACT" && !response.usedHint
			? "solid"
			: "warn"
		: undefined;
	const recallTitle = response
		? response.match === "EXACT" && !response.usedHint
			? t("qRecallSolid")
			: response.match === "EXACT"
				? t("qRecallHinted")
				: response.match === "SKIPPED"
					? t("qRecallSkipped")
					: response.match === "CLOSE"
						? t("qRecallClose")
						: t("qRecallDifferent")
		: "";

	const isTodayDraft = sourceTodayParam || (!quiz.topicId && !quiz.collectionId);
	const promptText = localizedServerText(question.prompt, "prompt", copy);

	return (
		<div className="app-learning-hub review-quiz-page" data-testid="review-quiz-attempt" data-kind={quiz.kind}>
			<AppHeaderContent title={topicName ? t("qAttemptTitleTopic", { name: topicName }) : isTodayDraft ? t("reviewToday") : t("rhTitle")} />

			<div className="review-topbar">
				<AppLink
					href={isTodayDraft ? todayReviewRoute.next : reviewPlaceholderRoute.next}
					className="review-back-link"
				>
					<ArrowLeft size={18} aria-hidden="true" />
					{isTodayDraft ? t("qBackToday") : t("qBackToListShort")}
				</AppLink>
				<span className="review-step-badge">
					{t("qStepBadge", { mode: isChoice ? t("rhModeChoice") : t("rhModeRecall"), answered, total })}
				</span>
			</div>

			<header className="review-attempt-header">
				<div className="review-attempt-row">
					<h1 ref={questionHeadingRef} tabIndex={-1}>
						{t("qQuestionOf", { index: index + 1, total })}
						{topicName ? <> — <span lang="vi">{topicName}</span></> : ""}
					</h1>
					<span className="review-prompt-hint">
						{t("qDoneCount", { answered, total })}
					</span>
				</div>
				<progress
					className="review-progress-bar"
					value={answered}
					max={total || 1}
					aria-label={t("qProgressAria", { answered, total })}
				/>
				<nav className="review-dot-nav" aria-label={t("qDotNavAria")}>
					{quiz.questions.map((q, idx) => (
						<button
							key={q.entryId}
							type="button"
							className="review-dot-btn"
							disabled={busy}
							data-done={isQuestionDone(quiz, idx) ? "true" : "false"}
							aria-current={idx === index ? "step" : undefined}
							aria-label={isQuestionDone(quiz, idx) ? t("qDotLabelDone", { index: idx + 1 }) : t("qDotLabel", { index: idx + 1 })}
							onClick={() => void moveTo(idx)}
						>
							{idx + 1}
						</button>
					))}
				</nav>
			</header>

			{quiz.libraryChanged && (
				<div className="review-notice" role="status">
					<ShieldAlert size={18} aria-hidden="true" />
					<p>{t("qLibraryChanged")}</p>
				</div>
			)}

			{actionError && (
				<div className="review-alert" role="alert" data-testid="review-action-error">
					<p>{actionError}</p>
					{failedOp === "submit" ? (
						<div className="review-alert-actions">
							{actionErrorCode === "REVIEW_DAILY_LIMIT" ? (
								<Button variant="outline" asChild data-testid="review-reopen-today">
									<AppLink href={todayReviewRoute.next}>{t("qReopenToday")}</AppLink>
								</Button>
							) : (
								<Button
									type="button"
									variant="outline"
									disabled={busy}
									onClick={handleSubmit}
									data-testid="review-retry-submit"
								>
									{t("retry")}
								</Button>
							)}
						</div>
					) : (
						isChoice &&
						isDirty && (
							<div className="review-alert-actions">
								<Button
									type="button"
									variant="outline"
									disabled={busy}
									onClick={() =>
										void runOp("save", t("qErrSaveChoice2"), (signal) =>
											persistAnswers(answers, signal),
										)
									}
								>
									{t("qSaveAgain")}
								</Button>
							</div>
						)
					)}
				</div>
			)}

			<div className="review-stage-grid">
				<section className="review-card" aria-label={t("qVideoAria")}>
					<h2 lang={promptText.lang}>{promptText.text}</h2>
					<QuizMedia
						videoPath={question.videoPath}
						posterPath={question.posterPath}
						imagePaths={question.imagePaths}
						label={t("qVideoLabel", { index: index + 1 })}
						masked={masked}
						showFramesToggle
					/>
				</section>

				<section className="review-card" aria-label={t("qAnswerArea")}>
					{isChoice && question.options && (
						<>
							<div>
								<h2>{t("qChooseTitle")}</h2>
								<p className="review-prompt-hint">
									{t("qChooseHint")}
								</p>
							</div>
							<fieldset className="quiz-options-list">
								<legend className="sr-only">{t("qOptionsLegend")}</legend>
								{question.options.map((option, optIdx) => {
									const selected = answers[index] === option.value;
									const optionMasked = quizAnswerMask(option);
									const optionKey = OPTION_KEYS[optIdx] ?? optIdx + 1;
									const optionButton = (
										<button
											key={option.videoPath || option.posterPath ? undefined : option.value}
											type="button"
											className="quiz-option-btn"
											disabled={busy}
											aria-pressed={selected}
											data-answer-masked={optionMasked ? "true" : "false"}
											onClick={() => handleSelectChoice(option.value)}
										>
											<span className="quiz-option-key" aria-hidden="true">
												{optionKey}
											</span>
											<span lang="vi">{option.label}</span>
										</button>
									);
									if (!option.videoPath && !option.posterPath) return optionButton;
									return (
										<div
											key={option.value}
											className="quiz-option-media-item"
											data-testid="quiz-choice-option"
											data-answer-masked={optionMasked ? "true" : "false"}
										>
											<QuizMedia
												videoPath={option.videoPath}
												posterPath={option.posterPath}
												imagePaths={[]}
												label={t("qOptionVideo", { key: optionKey })}
												masked={optionMasked}
												showMaskBadge={false}
											/>
											{optionButton}
										</div>
									);
								})}
							</fieldset>
							<p className="quiz-save-state" role="status" aria-live="polite">
								{saveStatus || (answers[index] ? t("qChosen") : t("qNotChosen"))}
							</p>
						</>
					)}

					{isRecall && (
						<>
							<div>
								<h2>{t("qRecallTitle")}</h2>
								<p className="review-prompt-hint">
									{t("qRecallHint")}
								</p>
							</div>

							{question.hint && (
								<div className="quiz-hint-box" role="status" data-testid="review-recall-hint">
									<Lightbulb size={18} aria-hidden="true" />
									<div>
										<strong>{t("qHintLabel")}</strong>
										<span lang="vi">{question.hint}</span>
									</div>
								</div>
							)}

							{!response ? (
								<form
									className="quiz-recall-form"
									onSubmit={(event) => {
										event.preventDefault();
										handleCheckRecall(false);
									}}
								>
									<label className="quiz-recall-label" htmlFor={`recall-input-${question.entryId}`}>
										{t("qRecallLabel")}
										<input
											id={`recall-input-${question.entryId}`}
											className="quiz-recall-input"
											type="text"
											maxLength={200}
											autoComplete="off"
											disabled={busy}
											placeholder={t("qRecallPlaceholder")}
											value={answers[index] ?? ""}
											onChange={(event) => {
												const nextValue = event.currentTarget.value;
												setAnswers((prev) => prev.map((v, i) => (i === index ? nextValue : v)));
											}}
										/>
									</label>
									<div className="quiz-recall-actions">
										<Button type="submit" disabled={busy}>
											<Check size={16} aria-hidden="true" />
											{pending === "check" ? t("qChecking") : t("qCheck")}
										</Button>
										{!question.hint && (
											<Button type="button" variant="outline" disabled={busy} onClick={handleHint}>
												<Lightbulb size={16} aria-hidden="true" />
												{pending === "hint" ? t("qGettingHint") : t("qGetHint")}
											</Button>
										)}
										<Button
											type="button"
											variant="ghost"
											disabled={busy}
											onClick={() => handleCheckRecall(true)}
										>
											<HelpCircle size={16} aria-hidden="true" />
											{t("qDontRemember")}
										</Button>
									</div>
								</form>
							) : (
								<div
									ref={feedbackRef}
									tabIndex={-1}
									className="quiz-feedback-card"
									data-tone={recallTone}
									role="status"
									aria-live="polite"
									data-testid="review-recall-feedback"
								>
									<div className="quiz-feedback-title">
										{recallTone === "solid" ? (
											<CheckCircle2 size={18} aria-hidden="true" />
										) : (
											<RotateCcw size={18} aria-hidden="true" />
										)}
										<span>{recallTitle}</span>
									</div>
									{response.answer && <p>{t("qYouTyped", { answer: response.answer })}</p>}
									<p className="quiz-feedback-answer">{t.rich("qAnswerLine", { answer: response.correctAnswer, vi: viTag })}</p>
									<ReviewWordMeaning meaning={response.meaningEn} />
									{copy.locale === "en" && <VslDisclaimer locale="en" variant="app" />}
									{cleanQuizDefinition(response.definition) && (
										<p>{t.rich("qMeaningLine", { meaning: cleanQuizDefinition(response.definition), vi: viTag })}</p>
									)}
									{response.usageExample && <p>{t.rich("qExampleLine", { example: response.usageExample, vi: viTag })}</p>}
									<p>
										{response.match === "EXACT" && !response.usedHint
											? t("qRecallMsgSolid")
											: response.match === "EXACT"
												? t("qRecallMsgHinted")
												: response.match === "SKIPPED"
													? t("qRecallMsgSkipped")
													: response.match === "CLOSE"
														? t("qRecallMsgClose")
														: t("qRecallMsgDifferent")}
									</p>

									{response.match !== "EXACT" && response.match !== "SKIPPED" && (
										<div className="quiz-assess-group">
											<strong>{t("qAssessAsk")}</strong>
											<div className="quiz-assess-actions">
												<Button
													type="button"
													variant={response.assessment === "SAME_MEANING" ? "default" : "outline"}
													disabled={busy}
													aria-pressed={response.assessment === "SAME_MEANING"}
													onClick={() => handleAssessRecall("SAME_MEANING")}
												>
													<Check size={16} aria-hidden="true" />
													{t("qAssessSame")}
												</Button>
												<Button
													type="button"
													variant={response.assessment === "REVIEW" ? "default" : "outline"}
													disabled={busy}
													aria-pressed={response.assessment === "REVIEW"}
													onClick={() => handleAssessRecall("REVIEW")}
												>
													<RotateCcw size={16} aria-hidden="true" />
													{t("qAssessMore")}
												</Button>
											</div>
											<p className="review-prompt-hint">
												{t("qAssessNote")}
											</p>
										</div>
									)}
								</div>
							)}
						</>
					)}

					<footer className="review-nav-footer">
						<Button
							type="button"
							variant="outline"
							disabled={busy || index === 0}
							onClick={() => void moveTo(index - 1)}
						>
							<ArrowLeft size={16} aria-hidden="true" />
							{t("qPrev")}
						</Button>

						{index < total - 1 ? (
							<Button type="button" disabled={busy} onClick={() => void moveTo(index + 1)}>
								{t("qNext")}
								<ArrowRight size={16} aria-hidden="true" />
							</Button>
						) : (
							<Button
								type="button"
								disabled={busy || !readyToSubmit}
								onClick={handleSubmit}
								data-testid="review-submit-btn"
							>
								<CheckCircle2 size={16} aria-hidden="true" />
								{pending === "submit"
									? t("qGrading")
									: isChoice
										? t("qSubmitChoice")
										: t("qFinishRecall")}
							</Button>
						)}
					</footer>

					{readyToSubmit && index < total - 1 && (
						<Button
							type="button"
							variant="secondary"
							disabled={busy}
							onClick={handleSubmit}
							data-testid="review-submit-early-btn"
						>
							<CheckCircle2 size={16} aria-hidden="true" />
							{pending === "submit" ? t("qGrading") : t("qFinishNow")}
						</Button>
					)}
				</section>
			</div>
		</div>
	);
}
