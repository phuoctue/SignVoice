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
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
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
							Chưa có video hoặc ảnh mẫu khả dụng.
						</div>
					)}
				</div>
			)}

			{masked && showMaskBadge && (
				<p className="quiz-mask-badge">
					<Eye size={14} aria-hidden="true" />
					Đã che chữ đáp án trong lúc ôn tập.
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
						{showFrames ? "Ẩn chuỗi ảnh động tác" : `Xem chuỗi ${imagePaths.length} ảnh động tác`}
					</Button>
					{showFrames && (
						<section className="quiz-frames-strip" aria-label="Chuỗi ảnh mẫu của ký hiệu">
							{imagePaths.map((src, idx) => (
								<div className="quiz-frame-item" key={src}>
									<QuizFrame src={src} label={`Khung hình ${idx + 1} của ký hiệu đang ôn`} mask={masked} />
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
	const [open, setOpen] = useState(false);
	return (
		<details
			className="review-result-details"
			onToggle={(event) => setOpen(event.currentTarget.open)}
		>
			<summary>Xem lại video mẫu (đã mở nhãn)</summary>
			{open && (
				<div className="review-result-media">
					<QuizMedia
						videoPath={question.videoPath}
						posterPath={question.posterPath}
						imagePaths={question.imagePaths}
						label={`Video mẫu ${word}`}
						masked={false}
					/>
				</div>
			)}
		</details>
	);
}

export function ReviewHub() {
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
				setLoadError(quizErrorMessage(error, "Chưa tải được danh sách từ cần ôn. Hãy kiểm tra mạng và thử lại."));
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [page, revision, request]);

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
			setStartError(quizErrorMessage(error, "Chưa tạo được lượt ôn tập. Hãy kiểm tra mạng và thử lại."));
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
	const backLabel = highlightedTopicId ? "Về chủ đề" : "Về Đang học";

	return (
		<div className="app-learning-hub review-quiz-page" data-testid="review-hub">
			<LearningRefresh
				title="Ôn tập"
				refresh={() => setRevision((v) => v + 1)}
				busy={loading || !!startingTopicId}
				toolbar={false}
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
							Ôn hôm nay
						</AppLink>
					</Button>
					<Button variant="ghost" size="sm" asChild>
						<AppLink href={mistakesNotebookRoute.next}>
							<BookOpen size={15} aria-hidden="true" />
							Sổ lỗi
						</AppLink>
					</Button>
				</div>
			</div>

			<section className="review-hero" aria-labelledby="review-hub-heading">
				<div className="review-hero-head">
					<div className="review-hero-title">
						<h1 id="review-hub-heading" ref={headingRef} tabIndex={-1}>
							Ôn tập ký hiệu
						</h1>
						<p>
							Mỗi lượt ôn tối đa {MAX_QUIZ_QUESTIONS} từ đến hạn theo bậc giãn cách {REVIEW_LADDER_DAYS.join(" / ")} ngày.
						</p>
					</div>
					{!loading && overview && (
						<span className="review-due-pill" data-empty={dueTotal === 0} data-testid="review-due-summary">
							<RotateCcw size={16} aria-hidden="true" />
							{dueTotal > 0 ? `${dueTotal} từ đến hạn hôm nay` : "Hôm nay không có từ cần ôn"}
						</span>
					)}
				</div>

				{dueTotal > 0 && (
					<fieldset className="review-mode-fieldset" disabled={!!startingTopicId}>
						<legend>Chọn kiểu kiểm tra cho lượt ôn</legend>
						<div className="review-mode-grid">
							<button
								type="button"
								className="review-mode-card"
								aria-pressed={format === "VIDEO_CHOICE"}
								onClick={() => setFormat("VIDEO_CHOICE")}
							>
								<strong>
									<ListChecks size={17} aria-hidden="true" />
									Chọn trong 4 nghĩa
								</strong>
								<span>Xem video đã che nhãn và chọn đáp án đúng trong 4 lựa chọn.</span>
							</button>
							<button
								type="button"
								className="review-mode-card"
								aria-pressed={format === "VIDEO_RECALL"}
								onClick={() => setFormat("VIDEO_RECALL")}
							>
								<strong>
									<Keyboard size={17} aria-hidden="true" />
									Gõ lại nghĩa
								</strong>
								<span>Tự nhớ và gõ nghĩa của ký hiệu; có gợi ý khi cần (tính vào kết quả).</span>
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
								{conflictKind === "QUIZ_UPDATED" ? "Tiếp tục lượt Gõ lại nghĩa đang dở" : "Chuyển sang Gõ lại nghĩa"}
							</Button>
						</div>
					)}
				</div>
			)}

			{loading && !overview && (
				<div className="review-skeleton-grid" role="status" aria-label="Đang tải danh sách ôn tập">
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
					<h2>Hôm nay không có từ cần ôn</h2>
					<p>
						Bạn đã hoàn tất các từ đến hạn ôn tập. Hãy tiếp tục học từ mới để mở rộng vốn ký hiệu của bạn.
					</p>
					<div className="review-empty-actions">
						<Button asChild>
							<AppLink href={studyingRoute.next}>
								<BookOpen size={16} aria-hidden="true" />
								Về Đang học
							</AppLink>
						</Button>
						<Button variant="outline" asChild>
							<AppLink href="/app/tu-dien">Khám phá chủ đề</AppLink>
						</Button>
					</div>
				</section>
			)}

			{!loading && !loadError && overview && sortedTopics.length > 0 && (
				<section aria-label="Chủ đề có từ đến hạn hôm nay">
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
										<h2>{topic.name}</h2>
										<span className="review-topic-count">{topic.review} từ đến hạn</span>
									</div>
									<div className="review-topic-meta">
										<span>
											Đã nhớ {topic.remembered}/{topic.total} từ ({percent}%) · Đang học {topic.learning}
										</span>
										<progress
											className="review-progress-bar"
											value={topic.remembered}
											max={topic.total || 1}
											aria-label={`Tiến độ ${topic.name}: ${topic.remembered} trên ${topic.total} từ`}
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
												? "Đang tạo lượt ôn…"
												: `Bắt đầu ôn (${Math.min(topic.review, MAX_QUIZ_QUESTIONS)} từ)`}
										</Button>
										<Button variant="outline" asChild>
											<AppLink href={topicHref(topic.id)}>Xem chủ đề</AppLink>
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
	const params = useParams<{ id: string }>();
	if (!isObjectId(params.id) || params.id.length !== 24) {
		return (
			<div className="app-learning-hub review-quiz-page">
				<AppHeaderContent title="Ôn tập" />
				<section className="review-empty-card" role="alert">
					<ShieldAlert size={40} aria-hidden="true" />
					<h1>Không tìm thấy bài ôn tập</h1>
					<p>Đường dẫn lượt ôn không hợp lệ hoặc đã hết hạn.</p>
					<Button asChild>
						<AppLink href={reviewPlaceholderRoute.next}>Về trang Ôn tập</AppLink>
					</Button>
				</section>
			</div>
		);
	}
	return <ReviewQuizAttempt key={params.id.toLowerCase()} id={params.id.toLowerCase()} />;
}

function ReviewQuizAttempt({ id }: { id: string }) {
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
				setLoadError(quizErrorMessage(error, "Chưa tải được bài ôn tập. Hãy kiểm tra mạng và thử lại."));
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [id, loadRevision, request, applyQuiz, refreshTodayQueueAfter, sourceTodayParam]);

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
					setActionError(quizErrorMessage(error, fallback));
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
		[],
	);

	const persistAnswers = useCallback(
		async (nextAnswers: string[], signal?: AbortSignal) => {
			const updated = await saveReviewQuizAnswers(request, id, nextAnswers, signal);
			if (signal?.aborted) return;
			applyQuiz(updated, false);
			setSaveStatus("Đã lưu đáp án");
		},
		[applyQuiz, id, request],
	);

	const handleSelectChoice = useCallback(
		(optionValue: string) => {
			if (quiz?.status !== "DRAFT" || quiz.kind !== "VIDEO_CHOICE" || busy) return;
			const nextAnswers = answers.map((val, idx) => (idx === index ? optionValue : val));
			setAnswers(nextAnswers);
			setSaveStatus("Đang lưu…");
			void runOp("save", "Chưa lưu được lựa chọn. Bạn vẫn có thể bấm Thử lưu lại.", async (signal) => {
				await persistAnswers(nextAnswers, signal);
			});
		},
		[answers, busy, index, persistAnswers, quiz, runOp],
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
			await runOp("save", "Chưa lưu được nội dung đang nhập. Hãy thử lại.", async (signal) => {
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
		void runOp("hint", "Chưa lấy được gợi ý. Hãy thử lại.", async (signal) => {
			const updated = await requestRecallHint(request, id, question.entryId, signal);
			if (!signal.aborted) applyQuiz(updated, true);
		});
	}

	function handleCheckRecall(skip = false) {
		if (!quiz || !question || question.response || busy) return;
		const value = answers[index] ?? "";
		if (!skip && !value.trim()) {
			setActionError("Hãy nhập nghĩa bạn nhớ hoặc chọn “Chưa nhớ”.");
			return;
		}
		void runOp(skip ? "skip" : "check", "Chưa kiểm tra được câu trả lời. Nội dung bạn nhập vẫn được giữ.", async (signal) => {
			const updated = await checkRecallAnswer(request, id, question.entryId, skip ? "" : value, skip, signal);
			if (!signal.aborted) {
				applyQuiz(updated, false);
				window.requestAnimationFrame(() => feedbackRef.current?.focus());
			}
		});
	}

	function handleAssessRecall(assessment: RecallAssessment) {
		if (!quiz || !question?.response || busy) return;
		void runOp(`assess:${assessment}`, "Chưa lưu được phần tự đối chiếu. Hãy thử lại.", async (signal) => {
			const updated = await assessRecallAnswer(request, id, question.entryId, assessment, signal);
			if (!signal.aborted) applyQuiz(updated, false);
		});
	}

	function handleSubmit() {
		if (!quiz || busy) return;
		if (quiz.status !== "DRAFT") return;
		if (!isQuizComplete(quiz)) {
			const missing = firstUnansweredIndex(quiz);
			setActionError(`Vui lòng hoàn thành câu ${missing + 1} trước khi nộp bài.`);
			void moveTo(missing);
			return;
		}
		void runOp("submit", "Chưa nộp được bài ôn tập. Các câu đã trả lời vẫn được giữ lại.", async (signal) => {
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
		void runOp("next-batch", "Chưa tạo được lượt ôn tiếp theo. Hãy thử lại.", async (signal) => {
			const nextQuiz = await startTopicReviewQuiz(request, targetTopicId, nextFormat, signal);
			if (!signal.aborted) {
				router.push(`${reviewPlaceholderRoute.next}/${nextQuiz.id}`);
			}
		});
	}

	if (loading) {
		return (
			<div className="app-learning-hub review-quiz-page" data-testid="review-quiz-loading">
				<AppHeaderContent title="Ôn tập" />
				<div className="review-card" role="status" aria-label="Đang tải bài ôn tập">
					<span className="app-skeleton-line app-skeleton-title" />
					<span className="app-skeleton-line app-skeleton-mid" />
				</div>
			</div>
		);
	}

	if (loadError || !quiz) {
		return (
			<div className="app-learning-hub review-quiz-page" data-testid="review-quiz-error">
				<AppHeaderContent title="Ôn tập" />
				<div className="review-topbar">
					<AppLink href={reviewPlaceholderRoute.next} className="review-back-link">
						<ArrowLeft size={18} aria-hidden="true" />
						Về danh sách ôn tập
					</AppLink>
				</div>
				<LearningError
					message={loadError || "Không tìm thấy bài ôn tập."}
					retry={() => setLoadRevision((v) => v + 1)}
				/>
			</div>
		);
	}

	if (quiz.kind === "CAMERA") {
		return (
			<div className="app-learning-hub review-quiz-page">
				<AppHeaderContent title="Ôn tập" />
				<section className="review-empty-card" role="status">
					<ShieldAlert size={40} aria-hidden="true" />
					<h1>Lượt ôn này dùng chế độ camera</h1>
					<p>Bạn có thể mở ứng dụng SignVoice trên điện thoại hoặc bắt đầu lượt ôn mới ngay trên web.</p>
					<Button asChild>
						<AppLink href={reviewPlaceholderRoute.next}>Về trang Ôn tập</AppLink>
					</Button>
				</section>
			</div>
		);
	}

	if (quiz.status === "ABANDONED") {
		return (
			<div className="app-learning-hub review-quiz-page">
				<AppHeaderContent title="Ôn tập" />
				<section className="review-empty-card" role="status">
					<History size={40} aria-hidden="true" />
					<h1>Lượt ôn này đã đóng</h1>
					<p>Một lượt ôn mới hơn đã được tạo. Bạn có thể quay về trang Ôn tập để bắt đầu lượt hiện tại.</p>
					<Button asChild>
						<AppLink href={reviewPlaceholderRoute.next}>Về trang Ôn tập</AppLink>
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
				? `Ôn tiếp câu đến hạn (${todayAfterPlan.sentenceBatchCount} câu)`
				: canContinueWords && todayAfterSummary
					? `Ôn tiếp từ hôm nay (${todayAfterSummary.wordItemCount} từ)`
					: "Về Ôn hôm nay";

		return (
			<div className="app-learning-hub review-quiz-page" data-testid="review-quiz-result">
				<AppHeaderContent title="Kết quả ôn tập" />
				<div className="review-topbar">
					<AppLink
						href={isTodaySession ? todayReviewRoute.next : reviewPlaceholderRoute.next}
						className="review-back-link"
					>
						<ArrowLeft size={18} aria-hidden="true" />
						{isTodaySession ? "Về Ôn hôm nay" : "Về danh sách ôn tập"}
					</AppLink>
				</div>

				<section className="review-result-hero" aria-labelledby="review-result-heading">
					<div className="review-hero-head">
						<div className="review-hero-title">
							<h1 id="review-result-heading" ref={resultHeadingRef} tabIndex={-1}>
								Hoàn tất lượt ôn tập
							</h1>
							<p>
								{topicName ? `Chủ đề: ${topicName} · ` : ""}
								Điểm lượt này: <strong>{quiz.result.score} / 10</strong> ({buckets.solid}/{quiz.result.total} từ vững).
							</p>
						</div>
					</div>

					<dl className="review-result-stats" aria-label="Tổng hợp kết quả lượt ôn">
						<div data-tone="solid">
							<dt>{isRecall ? "Tự nhớ vững" : "Trả lời đúng"}</dt>
							<dd>{buckets.solid}</dd>
						</div>
						{isRecall ? (
							<div>
								<dt>Có hỗ trợ</dt>
								<dd>{buckets.assisted}</dd>
							</div>
						) : (
							<div>
								<dt>Tổng số từ</dt>
								<dd>{quiz.result.total}</dd>
							</div>
						)}
						<div data-tone="review">
							<dt>Cần ôn lại</dt>
							<dd>{buckets.review}</dd>
						</div>
					</dl>

					<div className="review-ladder-note">
						<RotateCcw size={17} aria-hidden="true" />
						<span>
							Lịch ôn giãn cách <strong>{REVIEW_LADDER_DAYS.join(" → ")} ngày</strong>: từ vững được tăng bậc lịch ôn; từ
							chưa đúng hoặc dùng gợi ý sẽ lùi bậc và giữ ở <strong>Cần ôn</strong>.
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
									<strong>Đang cập nhật hàng đợi Ôn hôm nay…</strong>
								) : todayAfterSummary ? (
									<>
										<strong>
											{todayAfterSummary.mode === "limit_reached"
												? `Bạn đã đạt mục tiêu hôm nay (${todayAfterSummary.reviewedToday ?? 0}/${todayAfterSummary.dailyLimit ?? 0})`
												: todayAfterSummary.reviewedToday !== null && todayAfterSummary.dailyLimit !== null
													? `Tiến độ hôm nay: ${todayAfterSummary.reviewedToday}/${todayAfterSummary.dailyLimit} · Còn ${todayAfterSummary.remaining ?? 0} lượt`
													: "Hàng đợi Ôn hôm nay tạm thời chưa đầy đủ"}
										</strong>
										<span className="review-today-queue-sub">
											{canContinueSentences && todayAfterPlan
												? `Bước tiếp theo trong Ôn hôm nay: còn ${todayAfterPlan.sentenceBatchCount} câu đến hạn${todayAfterPlan.totalDueSentences > todayAfterPlan.sentenceBatchCount ? ` (tổng ${todayAfterPlan.totalDueSentences} câu)` : ""}${canContinueWords ? ` và ${todayAfterSummary.wordItemCount} từ` : ""}.`
												: canContinueWords
													? `Còn ${todayAfterSummary.wordItemCount} từ đến hạn trong mục tiêu hôm nay.`
													: todayQueueAfter?.message || "Bạn đã hoàn tất hàng đợi ôn hôm nay."}
										</span>
									</>
								) : (
									<>
										<strong>Kết quả lượt ôn đã được lưu.</strong>
										<span className="review-today-queue-sub">
											{todayQueueError
												? "Chưa cập nhật được phần còn lại của hàng đợi hôm nay. Bạn có thể thử lại hoặc mở Ôn hôm nay."
												: "Quay về Ôn hôm nay để xem phần còn lại và mục tiêu ngày mới nhất."}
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
									Cập nhật hàng đợi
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
										<AppLink href={todayReviewRoute.next}>Về Ôn hôm nay</AppLink>
									</Button>
								)}
								{buckets.review > 0 && todayNextHref !== mistakesNotebookRoute.next && (
									<Button variant="outline" asChild>
										<AppLink href={mistakesNotebookRoute.next}>Luyện từ sai trong Sổ lỗi</AppLink>
									</Button>
								)}
								{buckets.review === 0 && !canContinueSentences && !canContinueWords && (
									<Button variant="outline" asChild>
										<AppLink href={studyingRoute.next}>Tiếp tục học</AppLink>
									</Button>
								)}
								<Button variant="ghost" asChild>
									<AppLink href="/app">Về trang chủ</AppLink>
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
											? "Đang mở lượt tiếp…"
											: `Ôn tiếp (${remainingDue} từ đến hạn)`}
									</Button>
								)}
								<Button variant={canContinue ? "outline" : "default"} asChild>
									<AppLink href={reviewPlaceholderRoute.next}>Về danh sách ôn tập</AppLink>
								</Button>
								{quiz.topicId && (
									<Button variant="outline" asChild>
										<AppLink href={topicHref(quiz.topicId)}>Về chủ đề</AppLink>
									</Button>
								)}
							</>
						)}
					</div>
				</section>

				<section aria-labelledby="review-items-heading">
					<h2 id="review-items-heading" className="review-section-title">
						Chi tiết từng từ ({quiz.result.items.length})
					</h2>
					<div className="review-result-list" data-testid="review-result-list">
						{quiz.result.items.map((item, idx) => {
							const outcome = classifyResultItem(item);
							const q = quiz.questions.find((question) => question.entryId === item.entryId) ?? quiz.questions[idx];
							const meaning = cleanQuizDefinition(item.definition);
							const recoveryHref = cameraRecoveryHref(quiz, item, q);
							return (
								<article className="review-result-item" key={item.entryId} data-outcome={outcome}>
									<div className="review-result-item-head">
										<h3>{item.word}</h3>
										<span className="review-outcome-pill" data-outcome={outcome}>
											{outcome === "solid" ? (
												<CheckCircle2 size={14} aria-hidden="true" />
											) : (
												<RotateCcw size={14} aria-hidden="true" />
											)}
											{ladderStatusLabel(item)}
										</span>
									</div>
									<p>
										Bạn trả lời: <strong>{item.selectedAnswer || "Chưa nhớ"}</strong>
										{item.correctAnswer && item.selectedAnswer !== item.correctAnswer && (
											<>
												{" "}
												· Đáp án: <strong>{item.correctAnswer}</strong>
											</>
										)}
									</p>
									{item.feedback && <p className="review-prompt-hint">{item.feedback}</p>}
									{meaning && <p>Nghĩa: {meaning}</p>}
									{item.usageExample && <p className="review-prompt-hint">Ví dụ: {item.usageExample}</p>}
									{itemNeedsCameraPractice(item) && (
										<div className="review-camera-note" data-testid="review-camera-required-note">
											<span className="review-camera-note-copy">
												<Camera size={15} aria-hidden="true" />
												<span>Thực hành camera từ này để cập nhật tiến độ</span>
											</span>
											{recoveryHref && (
												<AppLink
													href={recoveryHref}
													className="review-camera-link"
													data-testid="review-camera-required-link"
												>
													<Camera size={14} aria-hidden="true" />
													Thực hành camera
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
				<AppHeaderContent title="Ôn tập" />
				<section className="review-empty-card" role="status">
					<h1>Lượt ôn không có câu hỏi</h1>
					<Button asChild>
						<AppLink href={reviewPlaceholderRoute.next}>Về trang Ôn tập</AppLink>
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
			? "Bạn đã tự nhớ vững"
			: response.match === "EXACT"
				? "Đúng nghĩa (đã dùng gợi ý)"
				: response.match === "SKIPPED"
					? "Cùng học lại từ này"
					: response.match === "CLOSE"
						? "Khá gần đáp án — hãy đối chiếu"
						: "Cùng đối chiếu với đáp án"
		: "";

	const isTodayDraft = sourceTodayParam || (!quiz.topicId && !quiz.collectionId);

	return (
		<div className="app-learning-hub review-quiz-page" data-testid="review-quiz-attempt" data-kind={quiz.kind}>
			<AppHeaderContent title={topicName ? `Ôn tập · ${topicName}` : isTodayDraft ? "Ôn hôm nay" : "Ôn tập"} />

			<div className="review-topbar">
				<AppLink
					href={isTodayDraft ? todayReviewRoute.next : reviewPlaceholderRoute.next}
					className="review-back-link"
				>
					<ArrowLeft size={18} aria-hidden="true" />
					{isTodayDraft ? "Về Ôn hôm nay" : "Danh sách ôn tập"}
				</AppLink>
				<span className="review-step-badge">
					{isChoice ? "Chọn trong 4 nghĩa" : "Gõ lại nghĩa"} · {answered}/{total} đã xong
				</span>
			</div>

			<header className="review-attempt-header">
				<div className="review-attempt-row">
					<h1 ref={questionHeadingRef} tabIndex={-1}>
						Câu {index + 1} / {total}
						{topicName ? ` — ${topicName}` : ""}
					</h1>
					<span className="review-prompt-hint">
						Đã hoàn thành {answered}/{total} câu
					</span>
				</div>
				<progress
					className="review-progress-bar"
					value={answered}
					max={total || 1}
					aria-label={`Đã hoàn thành ${answered} trên ${total} câu`}
				/>
				<nav className="review-dot-nav" aria-label="Chuyển nhanh giữa các câu hỏi">
					{quiz.questions.map((q, idx) => (
						<button
							key={q.entryId}
							type="button"
							className="review-dot-btn"
							disabled={busy}
							data-done={isQuestionDone(quiz, idx) ? "true" : "false"}
							aria-current={idx === index ? "step" : undefined}
							aria-label={`Câu ${idx + 1}${isQuestionDone(quiz, idx) ? " (đã trả lời)" : ""}`}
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
					<p>Nội dung thư viện vừa được cập nhật. Bạn vẫn có thể hoàn tất lượt ôn hiện tại.</p>
				</div>
			)}

			{actionError && (
				<div className="review-alert" role="alert" data-testid="review-action-error">
					<p>{actionError}</p>
					{failedOp === "submit" ? (
						<div className="review-alert-actions">
							{actionErrorCode === "REVIEW_DAILY_LIMIT" ? (
								<Button variant="outline" asChild data-testid="review-reopen-today">
									<AppLink href={todayReviewRoute.next}>Mở lại Ôn hôm nay</AppLink>
								</Button>
							) : (
								<Button
									type="button"
									variant="outline"
									disabled={busy}
									onClick={handleSubmit}
									data-testid="review-retry-submit"
								>
									Thử lại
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
										void runOp("save", "Chưa lưu được lựa chọn. Hãy thử lại.", (signal) =>
											persistAnswers(answers, signal),
										)
									}
								>
									Thử lưu lại
								</Button>
							</div>
						)
					)}
				</div>
			)}

			<div className="review-stage-grid">
				<section className="review-card" aria-label="Video ký hiệu câu hỏi">
					<h2>{question.prompt}</h2>
					<QuizMedia
						videoPath={question.videoPath}
						posterPath={question.posterPath}
						imagePaths={question.imagePaths}
						label={`Video ký hiệu câu ${index + 1}`}
						masked={masked}
						showFramesToggle
					/>
				</section>

				<section className="review-card" aria-label="Khu vực trả lời">
					{isChoice && question.options && (
						<>
							<div>
								<h2>Chọn nghĩa đúng</h2>
								<p className="review-prompt-hint">
									Nhấn phím 1–4 hoặc chọn trực tiếp. Máy chủ sẽ chấm điểm khi bạn nộp bài.
								</p>
							</div>
							<fieldset className="quiz-options-list">
								<legend className="sr-only">Các lựa chọn nghĩa của ký hiệu</legend>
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
											<span>{option.label}</span>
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
												label={`Video lựa chọn ${optionKey}`}
												masked={optionMasked}
												showMaskBadge={false}
											/>
											{optionButton}
										</div>
									);
								})}
							</fieldset>
							<p className="quiz-save-state" role="status" aria-live="polite">
								{saveStatus || (answers[index] ? "Đã chọn đáp án cho câu này." : "Chưa chọn đáp án.")}
							</p>
						</>
					)}

					{isRecall && (
						<>
							<div>
								<h2>Tự nhớ và nhập nghĩa</h2>
								<p className="review-prompt-hint">
									Gõ từ hoặc cụm từ thể hiện ký hiệu trong video. Dùng gợi ý sẽ giữ từ ở Cần ôn để củng cố.
								</p>
							</div>

							{question.hint && (
								<div className="quiz-hint-box" role="status" data-testid="review-recall-hint">
									<Lightbulb size={18} aria-hidden="true" />
									<div>
										<strong>Gợi ý: </strong>
										{question.hint}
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
										Nghĩa của ký hiệu
										<input
											id={`recall-input-${question.entryId}`}
											className="quiz-recall-input"
											type="text"
											maxLength={200}
											autoComplete="off"
											disabled={busy}
											placeholder="Nhập nghĩa bạn nhớ…"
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
											{pending === "check" ? "Đang kiểm tra…" : "Kiểm tra"}
										</Button>
										{!question.hint && (
											<Button type="button" variant="outline" disabled={busy} onClick={handleHint}>
												<Lightbulb size={16} aria-hidden="true" />
												{pending === "hint" ? "Đang lấy gợi ý…" : "Xem gợi ý"}
											</Button>
										)}
										<Button
											type="button"
											variant="ghost"
											disabled={busy}
											onClick={() => handleCheckRecall(true)}
										>
											<HelpCircle size={16} aria-hidden="true" />
											Chưa nhớ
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
									{response.answer && <p>Bạn nhập: {response.answer}</p>}
									<p className="quiz-feedback-answer">Đáp án: {response.correctAnswer}</p>
									{cleanQuizDefinition(response.definition) && (
										<p>Nghĩa: {cleanQuizDefinition(response.definition)}</p>
									)}
									{response.usageExample && <p>Ví dụ: {response.usageExample}</p>}
									<p>
										{response.match === "EXACT" && !response.usedHint
											? "Chính xác! Từ này sẽ tăng bậc ôn sau khi bạn hoàn tất lượt."
											: response.match === "EXACT"
												? "Bạn đã dùng gợi ý nên từ này vẫn giữ ở Cần ôn để củng cố."
												: response.match === "SKIPPED"
													? "Không sao, hãy xem lại ký hiệu rồi ôn lại ở lượt sau."
													: response.match === "CLOSE"
														? "Câu nhập gần đúng. Hãy kiểm tra chính tả/dấu và tự đối chiếu bên dưới."
														: "Cách diễn đạt chưa trùng khớp đáp án chuẩn. Hãy tự đối chiếu bên dưới."}
									</p>

									{response.match !== "EXACT" && response.match !== "SKIPPED" && (
										<div className="quiz-assess-group">
											<strong>Bạn tự đối chiếu thế nào?</strong>
											<div className="quiz-assess-actions">
												<Button
													type="button"
													variant={response.assessment === "SAME_MEANING" ? "default" : "outline"}
													disabled={busy}
													aria-pressed={response.assessment === "SAME_MEANING"}
													onClick={() => handleAssessRecall("SAME_MEANING")}
												>
													<Check size={16} aria-hidden="true" />
													Tôi diễn đạt cùng nghĩa
												</Button>
												<Button
													type="button"
													variant={response.assessment === "REVIEW" ? "default" : "outline"}
													disabled={busy}
													aria-pressed={response.assessment === "REVIEW"}
													onClick={() => handleAssessRecall("REVIEW")}
												>
													<RotateCcw size={16} aria-hidden="true" />
													Tôi cần ôn thêm
												</Button>
											</div>
											<p className="review-prompt-hint">
												Tự đối chiếu không cộng điểm tự nhớ; từ vẫn ở Cần ôn cho tới khi bạn tự nhớ chính xác.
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
							Câu trước
						</Button>

						{index < total - 1 ? (
							<Button type="button" disabled={busy} onClick={() => void moveTo(index + 1)}>
								Câu tiếp theo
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
									? "Đang chấm điểm…"
									: isChoice
										? "Nộp bài & chấm điểm"
										: "Hoàn tất lượt ôn"}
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
							{pending === "submit" ? "Đang chấm điểm…" : "Hoàn tất & nộp bài ngay"}
						</Button>
					)}
				</section>
			</div>
		</div>
	);
}
