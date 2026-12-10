"use client";

import {
	AlertCircle,
	ArrowLeft,
	ArrowRight,
	BookMarked,
	BookOpen,
	CheckCircle2,
	Clock,
	Keyboard,
	ListChecks,
	MessageSquareText,
	Play,
	RefreshCw,
	RotateCcw,
} from "lucide-react";
import { useRouter } from "../../../../../../lib/i18n/app-navigation";
import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../../components/app-link";
import { useAppAccount } from "../../../../../../components/app-session-guard";
import { Button } from "../../../../../../components/ui-app/button";
import { ApiError } from "../../../../../../lib/app-session";
import {
	mistakesNotebookRoute,
	reviewPlaceholderRoute,
	studyingRoute,
} from "../../../../../../lib/app-routes";
import {
	buildTodayReviewPlan,
	estimateSessionQuestions,
	fetchReviewQueue,
	mapReviewQueueError,
	readPreferredReviewFormat,
	REVIEW_DURATION_OPTIONS,
	REVIEW_SENTENCE_BATCH_LIMIT,
	type ReviewQueueData,
	type ReviewStartFormat,
	type ReviewStartMinutes,
	SENTENCE_REVIEW_TODAY_HREF,
	startTodayReview,
	WEB_DEFAULT_REVIEW_FORMAT,
	writePreferredReviewFormat,
} from "../../../../../../lib/learning-review-queue";
import { LearningError, LearningRefresh } from "../../learn-controls";
import "../review-quiz.css";
import "./today-review.css";

const SKELETON_ROWS = ["tr-sk-1", "tr-sk-2", "tr-sk-3"] as const;

export function TodayReviewScreen() {
	const { request, id: accountId } = useAppAccount();
	const accountKey = accountId ?? "default";
	const router = useRouter();

	const [queue, setQueue] = useState<ReviewQueueData>();
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState("");
	const [revision, setRevision] = useState(0);

	const [minutes, setMinutes] = useState<ReviewStartMinutes>(5);
	const [format, setFormat] = useState<ReviewStartFormat>(WEB_DEFAULT_REVIEW_FORMAT);
	const [formatRemembered, setFormatRemembered] = useState(false);
	const [starting, setStarting] = useState(false);
	const [startError, setStartError] = useState("");
	const [startErrorCode, setStartErrorCode] = useState("");

	const startAbort = useRef<AbortController | null>(null);
	const headingRef = useRef<HTMLHeadingElement>(null);

	useEffect(() => {
		const frame = window.requestAnimationFrame(() => headingRef.current?.focus());
		return () => window.cancelAnimationFrame(frame);
	}, []);

	useEffect(() => {
		const pref = readPreferredReviewFormat(accountKey);
		setFormat(pref.format);
		setFormatRemembered(pref.remembered);
	}, [accountKey]);

	function selectFormat(nextFormat: ReviewStartFormat) {
		setFormat(nextFormat);
		setFormatRemembered(true);
		writePreferredReviewFormat(nextFormat, accountKey);
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: revision explicitly triggers reload.
	useEffect(() => {
		const controller = new AbortController();
		setLoading(true);
		setLoadError("");
		void fetchReviewQueue(request, controller.signal)
			.then((data) => {
				if (controller.signal.aborted) return;
				setQueue(data);
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				setLoadError(
					mapReviewQueueError(
						error,
						"Chưa tải được hàng đợi ôn hôm nay. Hãy kiểm tra mạng và thử lại.",
					),
				);
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [request, revision]);

	useEffect(() => () => startAbort.current?.abort(), []);

	async function handleStart(chosenFormat: ReviewStartFormat = format) {
		if (startAbort.current) return;
		const controller = new AbortController();
		startAbort.current = controller;
		setStarting(true);
		setStartError("");
		setStartErrorCode("");
		try {
			const quiz = await startTodayReview(
				request,
				{ format: chosenFormat, minutes },
				controller.signal,
			);
			if (!controller.signal.aborted) {
				router.push(`${reviewPlaceholderRoute.next}/${quiz.id}?source=today`);
			}
		} catch (error: unknown) {
			if (controller.signal.aborted) return;
			if (error instanceof ApiError && typeof error.code === "string") {
				setStartErrorCode(error.code);
			}
			setStartError(
				mapReviewQueueError(
					error,
					"Chưa tạo được lượt ôn hôm nay. Hãy kiểm tra mạng và thử lại.",
				),
			);
		} finally {
			if (!controller.signal.aborted) {
				startAbort.current = null;
				setStarting(false);
			}
		}
	}

	const plan = queue ? buildTodayReviewPlan(queue, minutes) : null;
	const summary = plan?.summary ?? null;
	const wordItems = queue?.items.filter((item) => item.type === "WORD") ?? [];
	const sentenceItems = queue?.items.filter((item) => item.type === "SENTENCE") ?? [];
	const estimatedCount = plan?.wordStepCount ?? 0;
	const remainingCopy =
		summary && summary.reviewedToday !== null && summary.dailyLimit !== null
			? summary.remaining === 0
				? `Đã đạt mục tiêu hôm nay (${summary.reviewedToday}/${summary.dailyLimit})`
				: `Đã ôn ${summary.reviewedToday}/${summary.dailyLimit} · Còn ${summary.remaining} lượt để đạt mục tiêu`
			: null;

	return (
		<div className="app-learning-hub review-quiz-page today-review-page" data-testid="today-review-page">
			<LearningRefresh
				title="Ôn hôm nay"
				refresh={() => setRevision((v) => v + 1)}
				busy={loading || starting}
				toolbar={false}
			/>

			<div className="today-review-topbar">
				<AppLink href="/app" className="review-back-link">
					<ArrowLeft size={18} aria-hidden="true" />
					Về trang chủ
				</AppLink>
				<div className="today-review-topbar-links">
					<Button variant="outline" size="sm" asChild>
						<AppLink href={mistakesNotebookRoute.next} data-testid="today-review-mistakes-link">
							<BookMarked size={15} aria-hidden="true" />
							Sổ lỗi
						</AppLink>
					</Button>
					<Button variant="ghost" size="sm" asChild>
						<AppLink href={reviewPlaceholderRoute.next}>Ôn theo chủ đề</AppLink>
					</Button>
				</div>
			</div>

			<section className="review-hero" aria-labelledby="today-review-heading">
				<div className="review-hero-head">
					<div className="review-hero-title">
						<h1 id="today-review-heading" ref={headingRef} tabIndex={-1}>
							Ôn hôm nay
						</h1>
						<p>
							{queue?.message ||
								"Gộp từ và câu đến hạn trong cùng mục tiêu ngày; hoàn tất mỗi lượt sẽ cập nhật ngay hàng đợi mới nhất."}
						</p>
					</div>
					<Button
						type="button"
						variant="outline"
						disabled={loading || starting}
						onClick={() => setRevision((v) => v + 1)}
						data-testid="today-review-refresh"
					>
						<RefreshCw size={15} aria-hidden="true" />
						Làm mới
					</Button>
				</div>

				{summary && summary.stubbornWordCount > 0 && (
					<div className="today-review-badges">
						<span className="today-review-stubborn-pill" data-testid="today-review-stubborn-badge">
							{summary.stubbornWordCount} từ hay sai được ưu tiên ôn trước
						</span>
					</div>
				)}

				{queue && summary && (
					<dl className="today-review-summary-strip" aria-label="Tổng quan hàng đợi ôn hôm nay">
						<div className="today-review-stat">
							<dt>Từ đến hạn</dt>
							<dd data-testid="today-review-due-words">
								{summary.dueWords === null ? "—" : summary.dueWords}
							</dd>
						</div>
						<div className="today-review-stat">
							<dt>Câu đến hạn</dt>
							<dd data-testid="today-review-due-sentences">
								{summary.dueSentences === null ? "—" : summary.dueSentences}
							</dd>
						</div>
						<div className="today-review-stat" data-tone={summary.remaining === 0 ? "warn" : undefined}>
							<dt>Tiến độ ngày</dt>
							<dd data-testid="today-review-daily-progress">
								{summary.reviewedToday === null || summary.dailyLimit === null
									? "—"
									: `${summary.reviewedToday}/${summary.dailyLimit}`}
							</dd>
						</div>
						<div className="today-review-stat" data-tone={summary.remaining === 0 ? "warn" : undefined}>
							<dt>Còn lại hôm nay</dt>
							<dd data-testid="today-review-remaining">
								{summary.remaining === null ? "—" : `${summary.remaining} lượt`}
							</dd>
						</div>
					</dl>
				)}

				{plan &&
					summary &&
					(plan.flowKind === "mixed" ||
						plan.flowKind === "words_only" ||
						plan.flowKind === "sentences_only") && (
						<div
							className="today-review-plan"
							data-testid="today-review-plan"
							data-flow={plan.flowKind}
						>
							<div className="today-review-plan-head">
								<span className="today-review-plan-title">
									{plan.flowKind === "mixed"
										? "Lộ trình ôn gộp hôm nay (từ → câu)"
										: plan.flowKind === "words_only"
											? "Lộ trình hôm nay: Ôn từ đến hạn"
											: "Lộ trình hôm nay: Ôn câu đến hạn"}
								</span>
								{summary.estimatedMinutes > 0 && (
									<span className="today-review-chip" data-testid="today-review-est-minutes">
										Ước tính {summary.estimatedMinutes} phút
									</span>
								)}
							</div>
							<ol className="today-review-plan-steps">
								{plan.canStartWordSession && (
									<li className="today-review-plan-step" data-active="true">
										<span className="today-review-step-num" aria-hidden="true">
											1
										</span>
										<span>
											Ôn từ ({plan.wordStepCount} từ
											{plan.availableWordsForSession > plan.wordStepCount
												? ` / ${plan.availableWordsForSession} từ đến hạn`
												: ""}
											)
										</span>
									</li>
								)}
								{plan.canStartSentenceSession && (
									<li
										className="today-review-plan-step"
										data-active={plan.flowKind === "sentences_only" ? "true" : "false"}
									>
										<span className="today-review-step-num" aria-hidden="true">
											{plan.canStartWordSession ? 2 : 1}
										</span>
										<span>
											{plan.flowKind === "mixed" && plan.sentenceStepCount === 0
												? `Ôn câu (0 lượt còn sau bước 1 · hoặc ôn ngay ${plan.sentenceBatchCount} câu)`
												: `Ôn câu (${plan.sentenceStepCount} câu đợt này${
														plan.totalDueSentences > plan.sentenceStepCount
															? ` / ${plan.totalDueSentences} câu đến hạn`
															: ""
													})`}
										</span>
									</li>
								)}
							</ol>
							<p className="today-review-plan-note">
								{plan.flowKind === "mixed"
									? "Từ và câu dùng chung mục tiêu ngày. Với câu, đây là mục tiêu mềm; bạn có thể tiếp tục ôn sau khi đạt. Hoàn tất lượt ôn từ sẽ hiện nút chuyển thẳng sang ôn câu hoặc quay lại hàng đợi mới nhất."
									: plan.flowKind === "sentences_only"
										? "Hôm nay chỉ còn bài học câu đến hạn. Hoàn tất đợt ôn sẽ quay về hàng đợi mới nhất theo mục tiêu ngày."
										: "Hôm nay chỉ có từ đến hạn. Hoàn tất lượt ôn sẽ cập nhật ngay phần còn lại trong mục tiêu ngày."}
								{plan.hasSentenceOverflowBeyondBatch &&
									` Mỗi đợt câu tối đa ${REVIEW_SENTENCE_BATCH_LIMIT} câu; các câu còn lại tiếp tục ở đợt sau.`}
							</p>
						</div>
					)}
			</section>

			{loading && !queue && (
				<div className="review-skeleton-grid" role="status" aria-label="Đang tải hàng đợi ôn hôm nay">
					{SKELETON_ROWS.map((key) => (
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

			{queue?.degraded && (
				<div className="today-review-notice" role="status" data-testid="today-review-degraded">
					<span className="today-review-notice-copy">
						<AlertCircle size={18} aria-hidden="true" />
						<span>
							{queue.message || "Một phần dữ liệu hàng đợi tạm thời không khả dụng."}
						</span>
					</span>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={loading || starting}
						onClick={() => setRevision((v) => v + 1)}
					>
						Thử lại
					</Button>
				</div>
			)}

			{startError && (
				<div className="review-alert" role="alert" data-testid="today-review-start-error">
					<p>{startError}</p>
					<div className="review-alert-actions">
						{startErrorCode === "QUIZ_MEDIA_UNAVAILABLE" && format !== "RECALL" && (
							<Button
								type="button"
								variant="outline"
								disabled={starting}
								onClick={() => {
									selectFormat("RECALL");
									void handleStart("RECALL");
								}}
							>
								Chuyển sang Nhớ lại
							</Button>
						)}
						{(startErrorCode === "EMPTY_REVIEW" || startErrorCode === "REVIEW_DAILY_LIMIT") && (
							<Button
								type="button"
								variant="outline"
								disabled={loading || starting}
								onClick={() => setRevision((v) => v + 1)}
							>
								Tải lại hàng đợi
							</Button>
						)}
					</div>
				</div>
			)}

			{!loading && !loadError && queue && summary && (summary.mode === "caught_up" || summary.mode === "limit_reached") && (
				<section className="review-empty-card" role="status" data-testid="today-review-empty">
					<CheckCircle2 size={44} aria-hidden="true" />
					<h2>
						{summary.mode === "limit_reached"
							? "Bạn đã đạt mục tiêu ôn hôm nay"
							: "Bạn đã ôn xong hôm nay"}
					</h2>
					<p>
						{queue.message ||
							"Không còn ký hiệu nào đến hạn trong mục tiêu hôm nay. Bạn có thể học bài mới hoặc luyện lại các từ hay sai."}
					</p>
					{remainingCopy && (
						<p className="today-review-plan-note" data-testid="today-review-empty-cap">
							{remainingCopy}
						</p>
					)}
					<div className="review-empty-actions">
						{(summary.dueSentences ?? 0) > 0 && <Button variant="outline" asChild>
							<AppLink href={SENTENCE_REVIEW_TODAY_HREF}>Tiếp tục ôn câu (mục tiêu mềm)</AppLink>
						</Button>}
						<Button asChild>
							<AppLink href={studyingRoute.next}>
								<BookOpen size={16} aria-hidden="true" />
								Tiếp tục học
							</AppLink>
						</Button>
						<Button variant="outline" asChild>
							<AppLink href={mistakesNotebookRoute.next}>
								<BookMarked size={16} aria-hidden="true" />
								Mở Sổ lỗi
							</AppLink>
						</Button>
						<Button variant="ghost" asChild>
							<AppLink href={reviewPlaceholderRoute.next}>Ôn theo chủ đề</AppLink>
						</Button>
					</div>
				</section>
			)}

			{!loading && !loadError && queue && plan && summary?.canStartWordSession && (
				<section className="today-review-card-section" aria-labelledby="today-review-config-heading">
					<div className="today-review-card-head">
						<h2 id="today-review-config-heading">
							{plan.flowKind === "mixed" ? "Bước 1 · Ôn từ đến hạn" : "Thiết lập lượt ôn từ"}
						</h2>
						{summary.remaining !== null && (
							<span className="today-review-chip">Còn {summary.remaining} lượt để đạt mục tiêu</span>
						)}
					</div>

					<fieldset className="review-mode-fieldset" disabled={starting}>
						<legend>Chọn thời lượng ôn</legend>
						<div className="today-review-duration-grid" data-testid="today-review-duration-picker">
							{REVIEW_DURATION_OPTIONS.map((option) => {
								const countForDuration = estimateSessionQuestions(
									option,
									summary.remaining,
									plan.availableWordsForSession,
								);
								return (
									<button
										key={option}
										type="button"
										className="today-review-duration-btn"
										aria-pressed={minutes === option}
										data-testid={`today-duration-${option}`}
										onClick={() => setMinutes(option)}
									>
										<strong>
											<Clock size={16} aria-hidden="true" />
											{option} phút
										</strong>
										<span>Tối đa {countForDuration} từ</span>
									</button>
								);
							})}
						</div>
					</fieldset>

					<fieldset className="review-mode-fieldset" disabled={starting}>
						<legend>Chọn hình thức ôn</legend>
						<div className="review-mode-grid" data-testid="today-review-format-picker">
							<button
								type="button"
								className="review-mode-card"
								aria-pressed={format === "VIDEO_CHOICE"}
								data-testid="today-format-choice"
								onClick={() => selectFormat("VIDEO_CHOICE")}
							>
								<strong>
									<ListChecks size={17} aria-hidden="true" />
									Chọn video
								</strong>
								<span>Xem video ký hiệu đã che đáp án và chọn nghĩa đúng trong 4 lựa chọn.</span>
							</button>
							<button
								type="button"
								className="review-mode-card"
								aria-pressed={format === "RECALL"}
								data-testid="today-format-recall"
								onClick={() => selectFormat("RECALL")}
							>
								<strong>
									<Keyboard size={17} aria-hidden="true" />
									Nhớ lại
								</strong>
								<span>Tự nhớ và gõ nghĩa của ký hiệu; có thể mở gợi ý khi cần.</span>
							</button>
						</div>
						<p className="today-review-format-note" data-testid="today-review-format-note">
							{formatRemembered
								? `Đang dùng hình thức bạn đã chọn trước đó (${format === "RECALL" ? "Nhớ lại" : "Chọn video"}). Lựa chọn mới sẽ được tự động nhớ trên thiết bị này.`
								: "Mặc định trên web là Chọn video (hỗ trợ phím tắt 1–4 nhanh). Bạn có thể chuyển sang Nhớ lại và lựa chọn sẽ được nhớ cho lần ôn sau."}
						</p>
					</fieldset>

					<div className="today-review-start-row">
						<p className="review-prompt-hint">
							{plan.flowKind === "mixed"
								? plan.sentenceStepCount > 0
									? `Ưu tiên từ hay sai trước. Sau khi nộp bài, bạn có thể tiếp tục ngay ${plan.sentenceStepCount} câu đến hạn trong cùng mục tiêu hôm nay.`
									: `Ưu tiên từ hay sai trước. Bước 1 đã đủ mục tiêu còn lại hôm nay; bạn vẫn có thể chọn ôn ngay ${plan.sentenceBatchCount} câu ở bước 2.`
								: "Phiên ôn gồm các từ đến hạn (ưu tiên từ hay sai trước) trong mục tiêu còn lại hôm nay."}
						</p>
						<Button
							type="button"
							className="today-review-start-btn"
							disabled={starting || estimatedCount === 0}
							onClick={() => void handleStart()}
							data-testid="today-review-start-btn"
						>
							<Play size={17} aria-hidden="true" />
							{starting
								? "Đang tạo lượt ôn…"
								: `Bắt đầu ôn (${estimatedCount} từ)`}
						</Button>
					</div>
				</section>
			)}

			{!loading && !loadError && plan?.canStartSentenceSession && (
				<section
					className="today-review-card-section"
					aria-labelledby="today-sentences-heading"
					data-testid={
						plan.flowKind === "sentences_only"
							? "today-review-sentence-primary"
							: "today-review-sentence-section"
					}
				>
					<div className="today-review-card-head">
						<h2 id="today-sentences-heading">
							{plan.flowKind === "mixed"
								? `Bước 2 · Ôn câu đến hạn (${plan.sentenceStepCount})`
								: `Ôn câu hôm nay (${plan.sentenceBatchCount} câu)`}
						</h2>
						<Button
							variant={plan.flowKind === "sentences_only" ? "default" : "outline"}
							className="today-review-sentence-cta"
							asChild
						>
							<AppLink href={SENTENCE_REVIEW_TODAY_HREF} data-testid="today-review-sentences-cta">
								<MessageSquareText size={16} aria-hidden="true" />
								{plan.flowKind === "sentences_only"
									? `Bắt đầu ôn câu (${plan.sentenceBatchCount} câu)`
									: `Ôn ngay ${plan.sentenceBatchCount} câu`}
								<ArrowRight size={15} aria-hidden="true" />
							</AppLink>
						</Button>
					</div>
					{(plan.hasSentenceOverflowBeyondBatch || plan.sentenceCappedByDailyGoal) && (
						<p className="today-review-plan-note" data-testid="today-review-sentence-cap-note">
							Hiện có <strong>{plan.totalDueSentences} câu</strong> đến hạn.{" "}
							{plan.sentenceCappedByDailyGoal && summary?.remaining !== null
								? `Hôm nay còn ${summary?.remaining} lượt trong mục tiêu ngày`
								: `Mỗi đợt ôn tối đa ${REVIEW_SENTENCE_BATCH_LIMIT} câu`}
							; các câu còn lại sẽ tiếp tục ở đợt sau mà không thay đổi lịch SRS.
						</p>
					)}
					<ul className="today-review-queue-list" data-testid="today-review-sentence-list">
						{sentenceItems.map((item) => (
							<li key={item.unitId} className="today-review-queue-item">
								<div className="today-review-queue-copy">
									<strong>{item.word}</strong>
									<span>{item.topicTitle}</span>
								</div>
								<div className="today-review-item-chips">
									<span className="today-review-chip" data-tone="sentence">Câu cần ôn</span>
								</div>
							</li>
						))}
					</ul>
				</section>
			)}

			{!loading && !loadError && wordItems.length > 0 && (
				<section className="today-review-card-section" aria-labelledby="today-words-heading">
					<div className="today-review-card-head">
						<h2 id="today-words-heading">Hàng đợi từ hôm nay ({wordItems.length})</h2>
						<span className="today-review-chip">
							<RotateCcw size={13} aria-hidden="true" />
							Xếp ưu tiên từ hay sai
						</span>
					</div>
					<ul className="today-review-queue-list" data-testid="today-review-word-list">
						{wordItems.map((item) => (
							<li key={item.entryId} className="today-review-queue-item">
								<div className="today-review-queue-copy">
									<strong>{item.word}</strong>
									<span>{item.topicTitle}</span>
								</div>
								<div className="today-review-item-chips">
									{item.stubborn && (
										<span className="today-review-chip" data-tone="stubborn">Hay sai</span>
									)}
									<span className="today-review-chip">
										{item.stage === "REMEMBERED" ? "Đến lịch ôn" : "Cần ôn"}
									</span>
								</div>
							</li>
						))}
					</ul>
				</section>
			)}
		</div>
	);
}
