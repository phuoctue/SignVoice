"use client";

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
import { topicHref } from "../../../../../../../lib/app-routes";
import {
	classifySentenceError,
	fetchTopicSentences,
	fetchSentenceReviewDue,
	findNextUnlockedUnitId,
	isCompleteArrangement,
	isExerciseExpired,
	isFirstTryCorrectVerdict,
	moveArrangedItem,
	pickInitialSentenceUnitId,
	remainingWordsToUnlock,
	SENTENCE_EXERCISE_TYPE_LABELS,
	SENTENCE_UNIT_TYPE_LABELS,
	type SentenceAnswerPayload,
	type SentenceAnswerVerdict,
	type SentenceErrorInfo,
	type SentenceExerciseData,
	type SentenceExerciseType,
	type SentenceUnitItem,
	sentencePublicationLabels,
	startSentenceExercise,
	submitSentenceAnswer,
	type TopicSentencesData,
} from "../../../../../../../lib/sentence-api";
import {
	classifyVideoMediaError,
	classifyVideoPlayRejection,
	reloadAndPlayVideo,
	type VideoPlaybackError,
} from "../../../../../../../lib/video-playback";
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
		setStatusText(`Tốc độ phát ${nextRate}×.`);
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
			shouldReload ? "Đang tải lại video ký hiệu…" : "Đang phát lại video ký hiệu…",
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
				shouldReload ? "Đã tải lại video ký hiệu." : "Đang phát lại video ký hiệu.",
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
		<section className="sentence-media" aria-label={`Video ký hiệu: ${title}`}>
			<div className={`sentence-video-stage${showMediaErrorState ? " is-error" : ""}`}>
				<span className="sentence-media-tag">Video người ký thật</span>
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
							Không phát được video ký hiệu
						</span>
					</div>
				)}
			</div>

			<div className="sentence-video-controls">
				<fieldset className="sentence-speed-group">
					<legend className="sr-only">Tốc độ phát video</legend>
					<span className="sentence-speed-label" aria-hidden="true">
						Tốc độ:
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
								setStatusText(next ? "Đã bật lặp lại video." : "Đã tắt lặp lại video.");
								return next;
							})
						}
					>
						<Repeat size={14} aria-hidden="true" />
						<span>Lặp lại</span>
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
						<span>{retrying ? "Đang tải…" : "Xem lại"}</span>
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
						<span>{error.message}</span>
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
						<span>{retrying ? "Đang tải lại…" : "Thử tải lại"}</span>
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
							? "Bài học câu tạm thời chưa khả dụng"
							: "Chưa mở khóa bài học câu này"}
					</h2>
					<p>
						{unit.lockReason === "CONTENT_UNAVAILABLE"
							? "Một số ký hiệu thành phần của câu này hiện chưa xuất bản đầy đủ nên hệ thống chưa thể mở khóa."
							: `Cần ghi nhớ ít nhất ${unit.unlock.threshold}/${unit.unlock.required} từ thành phần (≥ 80%) để mở khóa ${unit.title}.`}
					</p>
				</div>
			</div>

			{unit.lockReason === "WORDS_REQUIRED" && (
				<>
					<div className="sentence-unlock-meter-wrap">
						<div className="sentence-unlock-stats">
							<span>
								Đã nhớ{" "}
								<strong>
									{unit.unlock.remembered}/{unit.unlock.required}
								</strong>{" "}
								từ thành phần
							</span>
							<span>
								{missingCount > 0 ? (
									<>
										Còn thiếu <strong>{missingCount} từ</strong> để đạt mốc {unit.unlock.threshold} từ
									</>
								) : (
									<>Đã đạt mốc {unit.unlock.threshold} từ</>
								)}
							</span>
						</div>
						<div
							className="sentence-unlock-bar-box"
							role="progressbar"
							aria-valuenow={unit.unlock.remembered}
							aria-valuemin={0}
							aria-valuemax={unit.unlock.required || 1}
							aria-label={`Đã nhớ ${unit.unlock.remembered} trên ${unit.unlock.required} từ thành phần, cần tối thiểu ${unit.unlock.threshold} từ để mở khóa`}
						>
							<span className="sentence-unlock-bar-fill" style={{ width: `${fillPct}%` }} />
							<span
								className="sentence-unlock-marker"
								style={{ left: `${thresholdPct}%` }}
								title={`Mốc mở khóa: ${unit.unlock.threshold}/${unit.unlock.required} từ (80%)`}
								aria-hidden="true"
							/>
						</div>
					</div>

					{topicContext && topicContext.learningWords.length > 0 && (
						<div className="sentence-missing-words" data-testid="sentence-missing-words">
							<h3>
								Các từ chưa nhớ trong chủ đề
								{topicContext.learningTotal > topicContext.learningWords.length
									? ` (hiển thị ${topicContext.learningWords.length}/${topicContext.learningTotal})`
									: ` (${topicContext.learningWords.length})`}
							</h3>
							<p className="sentence-missing-note">
								Chọn một từ bên dưới để học và hoàn thành luyện tập (trả lời đúng ngay lần đầu để chuyển sang “Đã nhớ”).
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
							{unit.lockReason === "WORDS_REQUIRED" ? "Luyện từ để mở khóa" : "Quay lại chủ đề"}
						</span>
					</AppLink>
				</Button>
				{unit.lockReason === "WORDS_REQUIRED" && topicContext?.enrolled && (
					<Button variant="outline" className="sentence-action-btn" asChild>
						<AppLink href={topicHref(topicId)}>Xem danh sách từ</AppLink>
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
	onRestart,
	onSelectUnit,
}: {
	topicId: string;
	topicName: string;
	data: TopicSentencesData;
	tally: SessionTally;
	onRestart: () => void;
	onSelectUnit: (unitId: string) => void;
}) {
	const headingRef = useRef<HTMLHeadingElement>(null);
	const lockedCount = data.summary.total - data.summary.unlocked;
	const allUnderstood = data.summary.total > 0 && data.summary.meaningCorrect >= data.summary.total;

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
					{allUnderstood ? "Hoàn thành phần học câu!" : "Hoàn thành các câu đã mở khóa!"}
				</h1>
				<p>
					{topicName ? `Chủ đề: ${topicName}. ` : ""}
					{lockedCount > 0
						? `Bạn đã luyện xong các câu hiện mở khóa. Còn ${lockedCount} câu đang khóa chờ bạn ghi nhớ thêm từ trong chủ đề.`
						: "Bạn đã hoàn tất toàn bộ bài học câu trong chủ đề này. Lịch ôn tập ngắt quãng cho câu được theo dõi độc lập với tiến độ từng từ."}
				</p>
			</div>

			<dl className="sentence-completion-stats" aria-label="Thống kê bài học câu">
				<div className="sentence-stat-box is-accent">
					<dt>Câu đã hiểu</dt>
					<dd>
						{data.summary.meaningCorrect}/{data.summary.total}
					</dd>
				</div>
				<div className="sentence-stat-box">
					<dt>Đúng ngay lần đầu (phiên này)</dt>
					<dd>
						{tally.firstTryCorrect}/{tally.answered}
					</dd>
				</div>
				<div className="sentence-stat-box">
					<dt>Câu đã mở khóa</dt>
					<dd>
						{data.summary.unlocked}/{data.summary.total}
					</dd>
				</div>
			</dl>

			<ul className="sentence-completion-list" aria-label="Trạng thái từng bài học câu">
				{data.units.map((unit) => (
					<li key={unit.id} className="sentence-completion-item">
						<span>
							<strong>{unit.title}</strong> · {SENTENCE_UNIT_TYPE_LABELS[unit.type]}
						</span>
						{unit.locked ? (
							<button
								type="button"
								className="sentence-ctrl-btn"
								onClick={() => onSelectUnit(unit.id)}
							>
								<LockKeyhole size={13} aria-hidden="true" />
								<span>Xem điều kiện mở</span>
							</button>
						) : unit.progress?.meaningCorrect ? (
							<span className="sentence-pill tone-done">
								<CheckCircle2 size={13} aria-hidden="true" />
								Đã hiểu
							</span>
						) : (
							<button
								type="button"
								className="sentence-ctrl-btn"
								onClick={() => onSelectUnit(unit.id)}
							>
								<span>Luyện tiếp</span>
							</button>
						)}
					</li>
				))}
			</ul>

			<div className="sentence-completion-actions">
				{lockedCount > 0 ? (
					<Button className="sentence-action-btn" asChild>
						<AppLink href={topicHref(topicId)}>
							<BookOpen size={16} aria-hidden="true" />
							<span>Học thêm từ để mở khóa câu còn lại</span>
						</AppLink>
					</Button>
				) : (
					<Button className="sentence-action-btn" asChild>
						<AppLink href={topicHref(topicId)}>Quay lại chủ đề</AppLink>
					</Button>
				)}
				{data.summary.unlocked > 0 && (
					<Button variant="outline" className="sentence-action-btn" onClick={onRestart}>
						<RotateCcw size={16} aria-hidden="true" />
						<span>Luyện lại từ đầu</span>
					</Button>
				)}
				<Button variant="outline" className="sentence-action-btn" asChild>
					<AppLink href="/app/tu-dien">Khám phá từ điển</AppLink>
				</Button>
			</div>
		</section>
	);
}

function SentenceUnitScreen({
	topicId: requestedTopicId = "",
	reviewOnly = false,
}: {
	topicId?: string;
	reviewOnly?: boolean;
}) {
	const { request } = useAppAccount();

	const [data, setData] = useState<TopicSentencesData>();
	const completedReviews = useRef(new Map<string, SentenceAnswerVerdict>());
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

	const exerciseControllerRef = useRef<AbortController | null>(null);
	const submitControllerRef = useRef<AbortController | null>(null);
	const feedbackRef = useRef<HTMLDivElement>(null);
	const unitHeadingRef = useRef<HTMLHeadingElement>(null);
	const arrangeSlotsRef = useRef<HTMLElement>(null);
	const sidebarId = useId();

	const loadUnits = useCallback(
		async (signal?: AbortSignal, silent = false) => {
			if (!silent) {
				exerciseControllerRef.current?.abort();
				setExerciseCache({});
				setVerdict(undefined);
				setSubmitError(undefined);
				setExerciseError(undefined);
				setShowCompletion(false);
				setLoading(true);
				setLoadError(undefined);
			}
			try {
				if (reviewOnly && silent) return;
				const result = reviewOnly
					? await fetchSentenceReviewDue(
							request,
							requestedTopicId || undefined,
							signal,
						)
					: await fetchTopicSentences(request, requestedTopicId, signal);
				completedReviews.current.clear();
				if (signal?.aborted) return;
				setData(result);
				setActiveUnitId((prev) =>
					prev && result.units.some((u) => u.id === prev) ? prev : pickInitialSentenceUnitId(result.units),
				);
			} catch (error: unknown) {
				if (signal?.aborted) return;
				if (!silent) setLoadError(classifySentenceError(error));
			} finally {
				if (!signal?.aborted && !silent) setLoading(false);
			}
		},
		[request, requestedTopicId, reviewOnly],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: reloadSeq triggers explicit user retry/refresh.
	useEffect(() => {
		const controller = new AbortController();
		void loadUnits(controller.signal, false);
		return () => controller.abort();
	}, [loadUnits, reloadSeq]);

	// Non-blocking topic read: gives us the topic title and unremembered words list for locked units.
	useEffect(() => {
		const controller = new AbortController();
		setTopicContext(undefined);
		if (!topicId) return;
		void request(topicPageUrl(topicId, 1, "LEARNING"), decodeTopic, {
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
	}, [request, topicId]);

	useEffect(() => {
		return () => {
			exerciseControllerRef.current?.abort();
			submitControllerRef.current?.abort();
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
				);
				if (controller.signal.aborted) return;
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
						units: updatedUnits,
						summary: {
							...prev.summary,
							seen: updatedUnits.filter((u) => u.progress?.seen).length,
						},
					};
				});
			} catch (error: unknown) {
				if (controller.signal.aborted) return;
				const info = classifySentenceError(error);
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
		[loadUnits, request, reviewOnly],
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
			setVerdict(reviewOnly ? completedReviews.current.get(unitId) : undefined);
			setSelectedChoiceId("");
			setArrangedIds([]);
			setArrangeAnnouncement("");
			const target = data?.units.find((u) => u.id === unitId);
			if (target && !target.locked && target.availableExerciseTypes.length > 0) {
				setActiveMode(target.availableExerciseTypes[0]);
			}
			window.requestAnimationFrame(() => unitHeadingRef.current?.focus());
		},
		[cacheKey, data?.units, verdict, reviewOnly],
	);

	const executeSubmit = useCallback(
		async (unit: SentenceUnitItem, exercise: SentenceExerciseData, payload: SentenceAnswerPayload) => {
			if (submitControllerRef.current) return;
			const controller = new AbortController();
			submitControllerRef.current = controller;
			setSubmitting(true);
			setSubmitError(undefined);
			const key = `${unit.id}:${exercise.type}`;
			try {
				const result = await submitSentenceAnswer(request, unit.id, payload, controller.signal);
				if (controller.signal.aborted) return;
				setVerdict(result);
				if (reviewOnly && result.correct)
					completedReviews.current.set(unit.id, result);
				setPendingSubmission(undefined);
				// Only count newly processed submissions (not idempotent replays) in session tally.
				if (!result.replayed) {
					setTally((prev) => ({
						answered: prev.answered + 1,
						correct: prev.correct + (result.correct ? 1 : 0),
						firstTryCorrect: prev.firstTryCorrect + (isFirstTryCorrectVerdict(result) ? 1 : 0),
					}));
				}
				// Refresh unit progress & summary from server in background so SRS/counts stay authoritative.
				void loadUnits(undefined, true);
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
		[loadUnits, request, reviewOnly],
	);

	const handleSubmitWatch = useCallback(() => {
		if (!activeUnit || !activeExercise || activeExercise.type !== "WATCH_AND_PICK_MEANING") return;
		if (!selectedChoiceId || submitting || verdict) return;
		if (isExerciseExpired(activeExercise)) {
			setSubmitError({
				kind: "expired",
				message: "Lượt câu hỏi đã quá hạn 30 phút. Hãy tạo lượt mới để tiếp tục.",
				retryable: true,
				restartExercise: true,
			});
			return;
		}
		void executeSubmit(activeUnit, activeExercise, {
			exerciseId: activeExercise.exerciseId,
			choiceId: selectedChoiceId,
		});
	}, [activeExercise, activeUnit, executeSubmit, selectedChoiceId, submitting, verdict]);

	const handleSubmitArrange = useCallback(() => {
		if (!activeUnit || !activeExercise || activeExercise.type !== "ARRANGE_SIGNS") return;
		if (!isCompleteArrangement(arrangedIds, activeExercise.options) || submitting || verdict) return;
		if (isExerciseExpired(activeExercise)) {
			setSubmitError({
				kind: "expired",
				message: "Lượt câu hỏi đã quá hạn 30 phút. Hãy tạo lượt mới để tiếp tục.",
				retryable: true,
				restartExercise: true,
			});
			return;
		}
		void executeSubmit(activeUnit, activeExercise, {
			exerciseId: activeExercise.exerciseId,
			entryIds: arrangedIds,
		});
	}, [activeExercise, activeUnit, arrangedIds, executeSubmit, submitting, verdict]);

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

	const topicName = topicContext?.name ?? "Chủ đề ký hiệu";
	const summary = data?.summary;
	const videoSrc = activeExercise?.videoUrl ?? activeUnit?.videoUrl;

	return (
		<div className="sentence-page" data-testid="sentence-unit-page">
			<LearningRefresh
				title={reviewOnly ? "Ôn tập câu" : "Câu của chủ đề"}
				refresh={() => setReloadSeq((n) => n + 1)}
				busy={loading || exerciseBusy || submitting}
				toolbar={false}
			/>

			<div className="sentence-topbar">
				<AppLink
					href={topicId ? topicHref(topicId) : "/app/tu-dien"}
					className="sentence-back"
					data-testid="sentence-back-link"
				>
					<ArrowLeft size={18} aria-hidden="true" />
					<span className="sentence-back-name">{topicName}</span>
				</AppLink>
				{summary && summary.total > 0 && (
					<div className="sentence-top-stats" data-testid="sentence-top-stats">
						<span>
							Đã hiểu{" "}
							<strong>
								{summary.meaningCorrect}/{summary.total}
							</strong>{" "}
							câu
						</span>
						<span aria-hidden="true">·</span>
						<span>
							Mở khóa{" "}
							<strong>
								{summary.unlocked}/{summary.total}
							</strong>
						</span>
					</div>
				)}
			</div>

			{summary && summary.total > 0 && (
				<progress
					className="sentence-top-track"
					value={summary.meaningCorrect}
					max={summary.total}
					aria-label={`Đã hiểu ${summary.meaningCorrect} trên ${summary.total} bài học câu`}
				/>
			)}

			{loading && !data && (
				<div className="sentence-panel" role="status" aria-label="Đang tải bài học câu" data-testid="sentence-loading">
					<span className="app-skeleton-line app-skeleton-title" />
					<span className="app-skeleton-line app-skeleton-mid" />
				</div>
			)}

			{loadError && !data && !loading && (
				<LearningError message={loadError.message} retry={() => setReloadSeq((n) => n + 1)} />
			)}

			{data && data.units.length === 0 && !loading && (
				<section className="sentence-panel sentence-empty" role="status" data-testid="sentence-empty">
					<span className="sentence-empty-icon" aria-hidden="true">
						<MessageSquareText size={26} />
					</span>
					<h1>
						{reviewOnly
							? "Chưa có câu đến hạn ôn"
							: "Chủ đề này chưa có bài học câu đã xuất bản"}
					</h1>
					<p>
						Các bài học câu chỉ xuất hiện khi đã có video người ký thật và được duyệt đầy đủ. Hãy tiếp tục học và ôn các
						từ trong chủ đề này trước nhé.
					</p>
					<Button className="sentence-action-btn" asChild>
						<AppLink href={topicId ? topicHref(topicId) : "/app/tu-dien"}>
							Quay lại danh sách từ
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
					onRestart={() => {
						if (reviewOnly) {
							setShowCompletion(false);
							setVerdict(undefined);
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
									{SENTENCE_UNIT_TYPE_LABELS[activeUnit.type]}
								</span>
								{activeUnit.locked ? (
									<span className="sentence-pill tone-locked" data-testid="sentence-status-badge">
										<LockKeyhole size={12} aria-hidden="true" />
										Chưa mở khóa
									</span>
								) : activeUnit.progress?.meaningCorrect ? (
									<span className="sentence-pill tone-done" data-testid="sentence-status-badge">
										<CheckCircle2 size={12} aria-hidden="true" />
										Đã hiểu
									</span>
								) : activeUnit.progress?.seen ? (
									<span className="sentence-pill tone-neutral" data-testid="sentence-status-badge">
										Đang học
									</span>
								) : (
									<span className="sentence-pill tone-neutral" data-testid="sentence-status-badge">
										Chưa học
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
										<legend className="sr-only">Chọn dạng bài tập câu</legend>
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
												{SENTENCE_EXERCISE_TYPE_LABELS[type]}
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
										<h2>Chưa thể tạo câu hỏi trắc nghiệm cho câu này</h2>
										<p>
											Chủ đề hiện chưa đủ 4 câu đã xuất bản có nghĩa khác nhau để tạo 4 lựa chọn hợp lệ. Bạn vẫn có thể xem
											video người ký mẫu ở trên.
										</p>
									</section>
								)}

								{exerciseBusy && (
									<section className="sentence-panel" role="status" aria-label="Đang tạo câu hỏi">
										<span className="app-skeleton-line app-skeleton-title" />
										<span className="app-skeleton-line app-skeleton-mid" />
									</section>
								)}

								{exerciseError && !exerciseBusy && (
									<div className="sentence-alert" role="alert" data-testid="sentence-exercise-error">
										<p>{exerciseError.message}</p>
										{exerciseError.retryable && (
											<div className="sentence-alert-actions">
												<Button
													type="button"
													variant="outline"
													className="sentence-action-btn"
													onClick={() => void startFreshExercise(activeUnit, activeMode)}
												>
													Thử tạo lại câu hỏi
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
											<h2 id="sentence-question-heading">Chọn nghĩa đúng của câu bạn vừa xem</h2>
											<span className="sentence-kbd-hint" aria-hidden="true">
												Phím 1–4 · Enter
											</span>
										</div>

										<fieldset className="sentence-options-fieldset" disabled={submitting || !!verdict || !!pendingSubmission}>
											<legend className="sr-only">Bốn lựa chọn nghĩa của câu ký hiệu</legend>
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
													Mỗi lượt chỉ nộp một lần. Bạn có thể xem lại video chậm trước khi nộp.
												</span>
												<Button
													type="button"
													className="sentence-action-btn"
													disabled={!selectedChoiceId || submitting}
													onClick={handleSubmitWatch}
													data-testid="sentence-submit-btn"
												>
													{submitting ? "Đang chấm đáp án…" : "Kiểm tra đáp án"}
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
											<h2 id="sentence-arrange-heading">Sắp xếp các ký hiệu theo đúng thứ tự</h2>
											<span className="sentence-helper-note">
												Đã xếp {arrangedIds.length}/{activeExercise.options.length} thẻ
											</span>
										</div>

										<div className="sentence-arrange-zone">
											<section
												ref={arrangeSlotsRef}
												tabIndex={-1}
												className="sentence-arrange-slots"
												aria-label="Thứ tự ký hiệu bạn đã chọn"
											>
												{arrangedIds.length === 0 ? (
													<p className="sentence-arrange-placeholder">
														Chọn các thẻ ký hiệu bên dưới để xếp thành câu hoàn chỉnh. Dùng nút mũi tên lên/xuống để đổi thứ tự.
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
																		aria-label={`Di chuyển “${label}” lên trước`}
																		onClick={() => {
																			setArrangedIds((prev) => moveArrangedItem(prev, idx, -1));
																			setArrangeAnnouncement(`Đã chuyển “${label}” lên vị trí ${idx}.`);
																		}}
																	>
																		<ChevronUp size={16} aria-hidden="true" />
																	</button>
																	<button
																		type="button"
																		className="sentence-icon-btn"
																		disabled={lockedControls || idx === arrangedIds.length - 1}
																		aria-label={`Di chuyển “${label}” xuống sau`}
																		onClick={() => {
																			setArrangedIds((prev) => moveArrangedItem(prev, idx, 1));
																			setArrangeAnnouncement(`Đã chuyển “${label}” xuống vị trí ${idx + 2}.`);
																		}}
																	>
																		<ChevronDown size={16} aria-hidden="true" />
																	</button>
																	<button
																		type="button"
																		className="sentence-icon-btn"
																		disabled={lockedControls}
																		aria-label={`Bỏ “${label}” khỏi thứ tự`}
																		onClick={() => {
																			setArrangedIds((prev) => prev.filter((item) => item !== entryId));
																			setArrangeAnnouncement(`Đã bỏ “${label}” khỏi thứ tự.`);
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
												<legend className="sr-only">Các thẻ ký hiệu chưa xếp</legend>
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
																setArrangeAnnouncement(`Đã thêm “${opt.text}” vào vị trí ${nextCount}.`);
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
														setArrangeAnnouncement("Đã xóa toàn bộ thứ tự để xếp lại.");
														window.requestAnimationFrame(() => arrangeSlotsRef.current?.focus());
													}}
												>
													Xếp lại
												</Button>
												<Button
													type="button"
													className="sentence-action-btn"
													disabled={!isCompleteArrangement(arrangedIds, activeExercise.options) || submitting}
													onClick={handleSubmitArrange}
													data-testid="sentence-arrange-submit-btn"
												>
													{submitting ? "Đang chấm thứ tự…" : "Kiểm tra thứ tự"}
												</Button>
											</div>
										)}
									</section>
								)}

								{submitError && (
									<div className="sentence-alert" role="alert" data-testid="sentence-submit-error">
										<p>{submitError.message}</p>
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
													Gửi lại đáp án vừa chọn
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
													Tạo lượt câu hỏi mới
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
														Chính xác!
													</>
												) : (
													<>
														<AlertTriangle size={20} aria-hidden="true" />
														Chưa đúng
													</>
												)}
											</span>

											{isFirstTryCorrectVerdict(verdict) ? (
												<span className="sentence-pill tone-done" data-testid="sentence-first-try-chip">
													<Sparkles size={13} aria-hidden="true" />
													Đúng ngay lần đầu
												</span>
											) : (
												<span className="sentence-pill tone-wrong" data-testid="sentence-first-try-chip">
													Lần thử đầu chưa đạt
												</span>
											)}
										</div>

										{(verdict.vietnameseMeaning || verdict.signGloss) && (
											<div className="sentence-feedback-reveal" data-testid="sentence-feedback-reveal">
												{verdict.vietnameseMeaning && (
													<div className="sentence-reveal-row">
														<span className="sentence-reveal-label">
															{verdict.correct ? "Nghĩa tiếng Việt" : "Nghĩa đúng"}
														</span>
														<span className="sentence-reveal-value">{verdict.vietnameseMeaning}</span>
													</div>
												)}
												{verdict.signGloss && (
													<div className="sentence-reveal-row">
														<span className="sentence-reveal-label">Mô tả ký hiệu</span>
														<span className="sentence-reveal-value">{verdict.signGloss}</span>
													</div>
												)}
											</div>
										)}

										{verdict.replayed && (
											<p className="sentence-feedback-note" data-testid="sentence-replayed-note">
												Kết quả này đã được máy chủ ghi nhận từ lần gửi trước (không tính lặp lại).
											</p>
										)}

										{!verdict.correct && (
											<p className="sentence-feedback-note">
												Mỗi lượt câu hỏi chỉ nộp một lần. Xem lại video rồi tạo lượt mới để thử lại với thứ tự đáp án mới.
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
															<span>Câu tiếp theo</span>
															<ArrowRight size={16} aria-hidden="true" />
														</Button>
													) : (
														<Button
															type="button"
															className="sentence-action-btn"
															onClick={() => setShowCompletion(true)}
															data-testid="sentence-finish-btn"
														>
															<span>Xem tổng kết</span>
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
														onClick={() =>
															void startFreshExercise(activeUnit, activeMode)
														}
														data-testid="sentence-retry-new-btn"
													>
														<RotateCcw size={15} aria-hidden="true" />
														<span>Luyện lại câu này</span>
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
														onClick={() =>
															void startFreshExercise(activeUnit, activeMode)
														}
														data-testid="sentence-retry-new-btn"
													>
														<RotateCcw size={15} aria-hidden="true" />
														<span>Thử lại với lượt mới</span>
													</Button>
													{nextUnlockedId ? (
														<Button
															type="button"
															variant="outline"
															className="sentence-action-btn"
															onClick={() => selectUnit(nextUnlockedId)}
															data-testid="sentence-next-unit-btn"
														>
															<span>Sang câu tiếp theo</span>
															<ArrowRight size={16} aria-hidden="true" />
														</Button>
													) : (
														<Button
															type="button"
															variant="outline"
															className="sentence-action-btn"
															onClick={() => setShowCompletion(true)}
															data-testid="sentence-finish-btn"
														>
															<span>Xem tổng kết</span>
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
								sourceLine ?? "",
								includeLicense ? `Giấy phép: ${rawLicense}` : "",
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
											<span>{reviewNotice}</span>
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
						aria-label="Danh sách bài học câu"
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
									Danh sách câu ({data.summary.meaningCorrect}/{data.summary.total} đã hiểu)
								</span>
							</span>
							<ChevronDown size={18} aria-hidden="true" />
						</button>

						<div id={sidebarId} className="sentence-sidebar-body">
							<div className="sentence-sidebar-head">
								<h2>Câu của chủ đề</h2>
								<div className="sentence-sidebar-progress">
									<span>
										{data.summary.meaningCorrect}/{data.summary.total} câu đã hiểu
									</span>
									<strong>
										{data.summary.total > 0
											? Math.round((data.summary.meaningCorrect / data.summary.total) * 100)
											: 0}
										%
									</strong>
								</div>
							</div>

							<nav className="sentence-sidebar-nav" aria-label="Chọn bài học câu">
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
												<span className="sentence-unit-state is-locked">Khóa</span>
											) : unit.progress?.meaningCorrect ? (
												<span className="sentence-unit-state is-done">Đã hiểu</span>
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
									<span>Xem tổng kết</span>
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
