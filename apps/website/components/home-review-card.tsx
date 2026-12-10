"use client";

import {
	AlertCircle,
	ArrowRight,
	BookMarked,
	BookOpen,
	CalendarDays,
	CheckCircle2,
	Clock,
	Compass,
	Flame,
	Play,
	RefreshCw,
	RotateCcw,
	WifiOff,
} from "lucide-react";
import { useT } from "../lib/i18n/client";
import { sentenceReviewHref } from "../lib/sentence-api";
import {
	mistakesNotebookRoute,
	reviewPlaceholderRoute,
	todayReviewRoute,
	topicHref,
} from "../lib/app-routes";
import {
	resolveHomeReviewMode,
	type StarterTopicOption,
} from "../lib/first-run";
import {
	type ReviewQueueData,
	summarizeReviewQueue,
} from "../lib/learning-review-queue";
import type { HomeReviewViewModel } from "../lib/learning-today";
import { AppLink } from "./app-link";
import { Button } from "./ui-app/button";
import "./home-review-card.css";

export type HomeReviewCardProps = {
	model?: HomeReviewViewModel;
	busy: boolean;
	error?: string;
	offline: boolean;
	staleFromCache?: boolean;
	onRetry: () => void;
	reviewQueue?: ReviewQueueData;
	reviewQueueBusy?: boolean;
	reviewQueueError?: string;
	onRetryReviewQueue?: () => void;
	starterTopic?: StarterTopicOption | null;
	onOpenGuide?: () => void;
};

function liveSummaryText({
	model,
	busy,
	error,
	offline,
	reviewQueue,
}: Pick<HomeReviewCardProps, "model" | "busy" | "error" | "offline" | "reviewQueue">): string {
	if (reviewQueue) {
		const summary = summarizeReviewQueue(reviewQueue);
		if (summary.mode === "degraded") {
			return "Ôn hôm nay: tạm thời chưa tải đủ hàng đợi ôn tập.";
		}
		if (summary.mode === "limit_reached") {
			return "Ôn hôm nay: Bạn đã ôn xong hôm nay.";
		}
		if (summary.mode === "caught_up") {
			if (model?.mode === "new_learner") {
				return "Bắt đầu học: sẵn sàng chọn chủ đề đầu tiên.";
			}
			return "Ôn hôm nay: Bạn đã ôn xong hôm nay.";
		}
		const total = summary.dueTotal ?? summary.wordItemCount + summary.sentenceItemCount;
		return `Ôn hôm nay: có ${total} mục đến hạn, ước tính ${summary.estimatedMinutes} phút.`;
	}
	if (busy && !model) return "Đang tải lịch ôn tập hôm nay.";
	if (!model && offline) return "Bạn đang ngoại tuyến. Kết nối lại mạng để cập nhật lịch ôn tập.";
	if (!model && error) return "Chưa tải được lịch ôn tập hôm nay.";
	if (!model) return "";
	if (model.mode === "unknown") return "Ôn hôm nay: chưa tải đủ lịch ôn tập.";
	if (model.mode === "due") {
		const sentenceDue = model.sentenceDue ?? 0;
		if (model.dueTotal > 0 && sentenceDue > 0) {
			return `Ôn hôm nay: có ${model.dueTotal} từ và ${sentenceDue} câu đến hạn.`;
		}
		if (model.dueTotal > 0) {
			return `Ôn hôm nay: có ${model.dueTotal} từ đến hạn.`;
		}
		return `Ôn hôm nay: có ${sentenceDue} câu đến hạn.`;
	}
	if (model.mode === "caught_up") {
		return "Ôn hôm nay: Bạn đã ôn xong hôm nay.";
	}
	return "Ôn hôm nay: sẵn sàng bắt đầu học chủ đề đầu tiên.";
}

function DueBreakdown({ model }: { model: HomeReviewViewModel }) {
	const top = model.largestDueTopic;
	if (!top?.name) {
		return (
			<p className="home-review-desc">
				Ôn đúng lúc giúp ghi nhớ ký hiệu lâu hơn theo lịch giãn cách 1 / 3 / 7 / 14 / 30 ngày.
			</p>
		);
	}
	const otherCount = Math.max(0, model.dueTopicCount - 1);
	return (
		<>
			<p className="home-review-topic-line" data-testid="home-review-top-topic">
				<span className="home-review-topic-badge">
					{otherCount > 0 ? "Nhiều nhất" : "Chủ đề"}: {top.name} ({top.dueCount} từ)
				</span>
				{otherCount > 0 && (
					<span className="home-review-topic-extra">và {otherCount} chủ đề khác</span>
				)}
			</p>
			<p className="home-review-desc">
				Ôn đúng lúc giúp giữ ký hiệu trong trí nhớ dài hạn theo lịch 1 / 3 / 7 / 14 / 30 ngày.
			</p>
		</>
	);
}

function StreakAndGoalsAside({ model }: { model: HomeReviewViewModel }) {
	const { streak, goals } = model;

	const streakHeading =
		streak.days > 0
			? `${streak.capped && streak.windowDays >= 30 ? `${streak.days}+` : streak.days} ngày liên tiếp`
			: "Nhịp học hôm nay";

	const streakNote =
		streak.days > 0
			? streak.studiedToday
				? "Đã giữ nhịp hôm nay"
				: "Học 1 bài hôm nay để nối tiếp"
			: streak.activeDaysInWindow > 0
				? `Học theo nhịp của bạn · ${streak.activeDaysInWindow} ngày gần đây`
				: "Chỉ vài phút mỗi ngày để bắt đầu thói quen";

	const recentActiveCount = streak.recentDays.filter((day) => day.active).length;

	return (
		<div className="home-review-aside">
			<div className="home-review-streak" data-testid="home-review-streak">
				<div className="home-review-streak-head">
					<span
						className="home-review-streak-icon"
						data-active={streak.days > 0 ? "true" : "false"}
						aria-hidden="true"
					>
						{streak.days > 0 ? <Flame size={18} /> : <CalendarDays size={18} />}
					</span>
					<div className="home-review-streak-copy">
						<span className="home-review-aside-kicker">Chuỗi ngày học</span>
						<strong className="home-review-streak-value">{streakHeading}</strong>
					</div>
				</div>
				<p className="home-review-streak-note">{streakNote}</p>
				{streak.recentDays.length > 0 && (
					<div className="home-review-rhythm">
						<span className="sr-only">
							7 ngày gần nhất: có hoạt động học hoặc ôn trong {recentActiveCount} ngày.
						</span>
						<div className="home-review-dots" aria-hidden="true">
							{streak.recentDays.map((day) => (
								<span
									key={day.date}
									className="home-review-dot"
									data-active={day.active ? "true" : "false"}
									data-today={day.isToday ? "true" : "false"}
									title={`${day.date}: ${day.active ? "Đã học" : "Chưa có hoạt động"}`}
								/>
							))}
						</div>
						<span className="home-review-rhythm-caption" aria-hidden="true">
							7 ngày gần nhất
						</span>
					</div>
				)}
			</div>

			<div
				className="home-review-goals"
				data-testid="home-review-goals"
				data-complete={goals.allCompleted ? "true" : "false"}
			>
				<span className="home-review-goals-line">
					<span className="home-review-goals-label">Mục tiêu:</span>
					<span>
						Từ mới{" "}
						<strong>
							{goals.newWordsDone}/{goals.newWordsTarget}
						</strong>
					</span>
					<span className="home-review-goals-sep" aria-hidden="true">
						·
					</span>
					<span>
						Ôn từ/câu{" "}
						<strong>
							{goals.reviewedDone}/{goals.reviewedTarget}
						</strong>
					</span>
				</span>
				{goals.allCompleted && (
					<span className="home-review-goals-badge">Hoàn thành</span>
				)}
			</div>
		</div>
	);
}

export function HomeReviewCard({
	model,
	busy,
	error,
	offline,
	staleFromCache = false,
	onRetry,
	reviewQueue,
	reviewQueueBusy = false,
	reviewQueueError,
	onRetryReviewQueue,
	starterTopic,
	onOpenGuide,
}: HomeReviewCardProps) {
	const t = useT("app");
	const queueSummary = reviewQueue ? summarizeReviewQueue(reviewQueue) : null;
	const queueUnknown = queueSummary && (reviewQueue?.degraded === true ||
		queueSummary.dueWords === null || queueSummary.dueSentences === null || queueSummary.dueTotal === null);
	const reviewUnknown = Boolean(
		queueSummary
			? queueUnknown || queueSummary.mode === "degraded" || !!reviewQueueError || offline
			: model?.reviewUnknown || model?.mode === "unknown" || !!reviewQueueError || !!error || offline || staleFromCache,
	);
	const liveText = reviewUnknown ? "Ôn hôm nay: chưa tải đủ lịch ôn tập." : liveSummaryText({ model, busy, error, offline, reviewQueue });

	if (busy && !model && !reviewQueue) {
		return (
			<section
				className="home-review-card home-review-skeleton-card"
				aria-label="Ôn tập hôm nay"
				aria-busy="true"
				data-testid="home-review-skeleton"
			>
				<p className="sr-only" aria-live="polite" aria-atomic="true" data-testid="home-review-live">
					{liveText}
				</p>
				<div className="home-review-grid" aria-hidden="true">
					<div className="home-review-main">
						<span className="app-skeleton-line home-review-sk-pill" />
						<span className="app-skeleton-line home-review-sk-title" />
						<span className="app-skeleton-line home-review-sk-desc" />
						<span className="app-skeleton-line home-review-sk-btn" />
					</div>
					<div className="home-review-aside">
						<span className="app-skeleton-line home-review-sk-aside-title" />
						<span className="app-skeleton-line home-review-sk-aside-bar" />
						<span className="app-skeleton-line home-review-sk-aside-bar" />
					</div>
				</div>
			</section>
		);
	}

	if (!model && !reviewQueue && offline) {
		return (
			<section
				className="home-review-card home-review-status-card"
				aria-labelledby="home-review-heading"
				data-testid="home-review-offline"
			>
				<p className="sr-only" aria-live="polite" aria-atomic="true" data-testid="home-review-live">
					{liveText}
				</p>
				<div className="home-review-status-body">
					<span className="home-review-status-icon" aria-hidden="true">
						<WifiOff size={22} />
					</span>
					<div className="home-review-status-copy">
						<h2 id="home-review-heading">Ôn tập hôm nay</h2>
						<p>
							Bạn đang ngoại tuyến. Kết nối lại mạng để cập nhật số từ đến hạn và chuỗi ngày học.
						</p>
					</div>
				</div>
				<div className="home-review-status-actions">
					<Button type="button" variant="outline" className="home-review-retry-btn" onClick={onRetry}>
						<RefreshCw size={16} aria-hidden="true" />
						Thử lại
					</Button>
				</div>
			</section>
		);
	}

	if (!model && !reviewQueue && error) {
		return (
			<section
				className="home-review-card home-review-status-card"
				aria-labelledby="home-review-heading"
				data-testid="home-review-error"
			>
				<p className="sr-only" aria-live="polite" aria-atomic="true" data-testid="home-review-live">
					{liveText}
				</p>
				<div className="home-review-status-body">
					<span className="home-review-status-icon" aria-hidden="true">
						<AlertCircle size={22} />
					</span>
					<div className="home-review-status-copy">
						<h2 id="home-review-heading">Ôn tập hôm nay</h2>
						<p>
							Chưa tải được lịch ôn tập hôm nay. Bạn vẫn có thể mở trang Ôn tập hoặc thử tải lại.
						</p>
					</div>
				</div>
				<div className="home-review-status-actions">
					<Button type="button" variant="outline" className="home-review-retry-btn" onClick={onRetry}>
						<RefreshCw size={16} aria-hidden="true" />
						Thử lại
					</Button>
					<Button asChild variant="ghost" className="home-review-secondary-link">
						<AppLink href={reviewPlaceholderRoute.next}>
							Mở trang Ôn tập
							<ArrowRight size={16} aria-hidden="true" />
						</AppLink>
					</Button>
				</div>
			</section>
		);
	}

	if (!model && !reviewQueue) return null;

	const suggestion = model?.continueSuggestion ?? null;
	const continueMeta = suggestion
		? suggestion.word
			? t("continueLessonWithWord", { lesson: suggestion.lessonNumber, word: suggestion.word })
			: t("continueLessonMeta", { lesson: suggestion.lessonNumber })
		: "";
	const continueAccessibleSuffix = suggestion
		? `: ${
				suggestion.topicName
					? suggestion.word
						? t("continueAccessibleTopicLessonWord", {
								topic: suggestion.topicName,
								lesson: suggestion.lessonNumber,
								word: suggestion.word,
							})
						: t("continueAccessibleTopicLesson", {
								topic: suggestion.topicName,
								lesson: suggestion.lessonNumber,
							})
					: suggestion.word
						? t("continueAccessibleLessonWord", {
								lesson: suggestion.lessonNumber,
								word: suggestion.word,
							})
						: t("continueAccessibleLesson", { lesson: suggestion.lessonNumber })
			}`
		: "";
	const continueAccessibleName = suggestion
		? `${t("continueLearning")}${continueAccessibleSuffix}`
		: t("exploreNewTopics");

	const effectiveMode = resolveHomeReviewMode(model?.mode, queueSummary?.mode, reviewUnknown);

	const displayDueWords =
		queueSummary && queueSummary.dueWords !== null
			? queueSummary.dueWords
			: (model?.dueTotal ?? 0);
	const displaySentenceDue =
		queueSummary && queueSummary.dueSentences !== null
			? queueSummary.dueSentences
			: (model?.sentenceDue ?? 0);
	const estimatedMinutes = queueSummary?.estimatedMinutes ?? 0;
	const stubbornWordCount = queueSummary?.stubbornWordCount ?? 0;
	const queueDoneCopy =
		queueSummary?.mode === "limit_reached" && reviewQueue?.message
			? reviewQueue.message
			: suggestion
				? suggestion.totalCount > 0
					? t("reviewDoneContinueProgress", {
							remembered: suggestion.rememberedCount,
							total: suggestion.totalCount,
						})
					: t("reviewDoneContinueNext")
				: reviewQueue?.message || t("reviewDoneAllCaughtUp");

	return (
		<section
			className="home-review-card"
			data-mode={effectiveMode}
			aria-labelledby="home-review-heading"
			data-testid="home-review-card"
		>
			<p className="sr-only" aria-live="polite" aria-atomic="true" data-testid="home-review-live">
				{liveText}
			</p>

			<div className={model ? "home-review-grid" : "home-review-grid home-review-grid-single"}>
				<div className="home-review-main">
					<div className="home-review-eyebrow-row">
						<span className="home-review-eyebrow" data-mode={effectiveMode}>
							{effectiveMode === "due" ? (
								<RotateCcw size={15} aria-hidden="true" />
							) : effectiveMode === "caught_up" ? (
								<CheckCircle2 size={15} aria-hidden="true" />
							) : (
								<BookOpen size={15} aria-hidden="true" />
							)}
							{effectiveMode === "new_learner" ? "Bắt đầu học" : t("reviewToday")}
						</span>
						{effectiveMode === "due" && estimatedMinutes > 0 && (
							<span className="home-review-meta-pill" data-testid="home-review-minutes">
								<Clock size={13} aria-hidden="true" />
								Ước tính {estimatedMinutes} phút
							</span>
						)}
						{stubbornWordCount > 0 && (
							<span className="home-review-stubborn-badge" data-testid="home-review-stubborn">
								{stubbornWordCount} từ hay sai
							</span>
						)}
						{effectiveMode === "due" && estimatedMinutes === 0 && (
							<span className="home-review-cadence">Lịch 1 · 3 · 7 · 14 · 30 ngày</span>
						)}
						{effectiveMode === "caught_up" && (
							<span className="home-review-done-pill">{t("reviewDoneBadge")}</span>
						)}
					</div>

					{effectiveMode === "unknown" && (
						<>
							<h2 id="home-review-heading" className="home-review-heading">Chưa tải đủ lịch ôn tập</h2>
							<p className="home-review-desc">Số mục đến hạn chưa xác định. Vui lòng thử lại.</p>
							<Button onClick={() => {onRetry(); onRetryReviewQueue?.();}} disabled={busy || reviewQueueBusy}>Thử lại lịch ôn</Button>
						</>
					)}
					{effectiveMode === "due" && (() => {
						const hasWords = displayDueWords > 0 || (queueSummary?.wordItemCount ?? 0) > 0;
						const hasSentences = displaySentenceDue > 0 || (queueSummary?.sentenceItemCount ?? 0) > 0;
						const primaryHref = hasWords ? todayReviewRoute.next : sentenceReviewHref;
						const wordLabelCount = displayDueWords > 0 ? displayDueWords : (queueSummary?.wordItemCount ?? 0);
						return (
							<>
								<h2 id="home-review-heading" className="home-review-heading">
									{hasWords ? (
										<>
											<span className="home-review-count" data-testid="home-review-due-count">
												{wordLabelCount}
											</span>{" "}
											từ đến hạn ôn hôm nay
											{hasSentences && (
												<span className="home-review-sentence-sep">
													{" "}
													· <strong>{displaySentenceDue}</strong> câu cần ôn
												</span>
											)}
										</>
									) : (
										<>
											<span className="home-review-count" data-testid="home-review-due-count">
												{displaySentenceDue}
											</span>{" "}
											câu đến hạn ôn hôm nay
										</>
									)}
								</h2>
								{hasWords ? (
									model ? (
										<DueBreakdown model={model} />
									) : (
										<p className="home-review-desc">
											{reviewQueue?.message ||
												"Chọn thời lượng 5, 10 hoặc 15 phút để ôn tập các ký hiệu đến hạn."}
										</p>
									)
								) : (
									<p className="home-review-desc">
										Xem lại video người ký thật và chọn nghĩa đúng để giữ nhịp ghi nhớ câu dài hạn.
									</p>
								)}
								{queueSummary &&
									queueSummary.reviewedToday !== null &&
									queueSummary.dailyLimit !== null && (
										<p className="home-review-budget-note" data-testid="home-review-budget">
											Tiến độ hàng đợi hôm nay: <strong>{queueSummary.reviewedToday}/{queueSummary.dailyLimit}</strong>
											{queueSummary.remaining !== null && ` · Còn ${queueSummary.remaining} lượt`}
										</p>
									)}
								<div className="home-review-actions">
									<Button asChild className="home-review-cta">
										<AppLink href={primaryHref} data-testid="home-review-cta">
											<Play size={16} aria-hidden="true" />
											{hasWords ? "Ôn hôm nay" : `Ôn ${displaySentenceDue} câu`}
										</AppLink>
									</Button>
									{hasWords && hasSentences && (
										<Button asChild variant="outline" className="home-review-secondary-cta">
											<AppLink href={sentenceReviewHref} data-testid="home-review-sentence-cta">
												<RotateCcw size={15} aria-hidden="true" />
												Ôn {displaySentenceDue} câu
											</AppLink>
										</Button>
									)}
									<Button asChild variant="outline" className="home-review-secondary-cta">
										<AppLink href={mistakesNotebookRoute.next} data-testid="home-review-mistakes-link">
											<BookMarked size={15} aria-hidden="true" />
											Sổ lỗi
										</AppLink>
									</Button>
								</div>
							</>
						);
					})()}

					{effectiveMode === "caught_up" && (
						<>
							<h2 id="home-review-heading" className="home-review-heading">
								{t("reviewDoneHeading")}
							</h2>
							<p className="home-review-desc">{queueDoneCopy}</p>
							{suggestion && (
								<div
									className="home-review-continue"
									data-testid="home-review-continue-context"
								>
									<span className="home-review-continue-icon" aria-hidden="true">
										<BookOpen size={16} />
									</span>
									<div className="home-review-continue-copy">
										{suggestion.topicName && (
											<span
												className="home-review-continue-topic"
												title={suggestion.topicName}
											>
												{suggestion.topicName}
											</span>
										)}
										<span className="home-review-continue-meta" title={continueMeta}>
											{continueMeta}
										</span>
									</div>
								</div>
							)}
							<div className="home-review-actions">
								<Button asChild className="home-review-cta">
									<AppLink
										href={suggestion ? suggestion.href : "/app/tu-dien"}
										data-testid="home-review-cta"
										aria-label={suggestion ? continueAccessibleName : undefined}
										title={suggestion ? continueAccessibleName : undefined}
									>
										{suggestion ? (
											<span>{t("continueLearning")}</span>
										) : (
											<>
												<BookOpen size={16} aria-hidden="true" />
												<span>{t("exploreNewTopics")}</span>
											</>
										)}
										<ArrowRight size={16} aria-hidden="true" />
									</AppLink>
								</Button>
								<Button asChild variant="outline" className="home-review-secondary-cta">
									<AppLink href={mistakesNotebookRoute.next} data-testid="home-review-mistakes-link">
										<BookMarked size={15} aria-hidden="true" />
										{t("mistakes")}
									</AppLink>
								</Button>
							</div>
						</>
					)}

					{effectiveMode === "new_learner" && (
						<>
							<h2 id="home-review-heading" className="home-review-heading">
								Bắt đầu học chủ đề đầu tiên
							</h2>
							<p className="home-review-desc">
								Chọn một chủ đề đang xuất bản để xem video mẫu và luyện ký hiệu đầu tiên — có thể học không cần camera.
							</p>
							<div className="home-review-actions">
								<Button asChild className="home-review-cta">
									<AppLink href="/app/tu-dien" data-testid="home-review-cta">
										<BookOpen size={16} aria-hidden="true" />
										Bắt đầu học chủ đề đầu tiên
										<ArrowRight size={16} aria-hidden="true" />
									</AppLink>
								</Button>
								{starterTopic && (
									<Button asChild variant="outline" className="home-review-secondary-cta">
										<AppLink
											href={topicHref(starterTopic.id)}
											data-testid="home-first-lesson-direct"
										>
											<Play size={15} aria-hidden="true" />
											Học ngay: {starterTopic.name} ({starterTopic.wordCount} từ)
										</AppLink>
									</Button>
								)}
								{onOpenGuide && (
									<Button
										type="button"
										variant="ghost"
										className="home-review-secondary-cta"
										data-testid="home-open-guide"
										onClick={onOpenGuide}
									>
										<Compass size={15} aria-hidden="true" />
										Xem hướng dẫn nhanh
									</Button>
								)}
							</div>
						</>
					)}
				</div>

				{model && <StreakAndGoalsAside model={model} />}
			</div>

			{(reviewQueueError || queueUnknown || queueSummary?.mode === "degraded") && onRetryReviewQueue && (
				<div className="home-review-stale" data-testid="home-review-queue-soft-error" role="status">
					<span className="home-review-stale-msg">
						<AlertCircle size={15} aria-hidden="true" />
						{queueUnknown && reviewQueue?.message
							? reviewQueue.message
							: reviewQueueError || "Tạm thời chưa tải được hàng đợi ôn hôm nay."}
					</span>
					<Button
						type="button"
						variant="ghost"
						className="home-review-stale-retry"
						disabled={reviewQueueBusy}
						onClick={onRetryReviewQueue}
					>
						Thử lại
					</Button>
				</div>
			)}

			{(offline || error || staleFromCache || model?.reviewUnknown) && (
				<div className="home-review-stale" data-testid="home-review-stale" role="status">
					<span className="home-review-stale-msg">
						{offline ? (
							<WifiOff size={15} aria-hidden="true" />
						) : (
							<RefreshCw size={15} aria-hidden="true" />
						)}
						{offline
							? "Đang ngoại tuyến · Hiển thị dữ liệu đã lưu trong phiên."
							: model?.reviewUnknown ? "Chưa tải đủ lịch ôn tập. Số câu đến hạn chưa xác định." : "Chưa cập nhật được dữ liệu mới · Đang giữ số liệu gần nhất."}
					</span>
					<Button
						type="button"
						variant="ghost"
						className="home-review-stale-retry"
						disabled={busy}
						onClick={onRetry}
					>
						Thử lại
					</Button>
				</div>
			)}
		</section>
	);
}
