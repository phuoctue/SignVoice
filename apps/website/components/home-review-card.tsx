"use client";

import {
	AlertCircle,
	ArrowRight,
	BookOpen,
	CalendarDays,
	CheckCircle2,
	Flame,
	Play,
	RefreshCw,
	RotateCcw,
	WifiOff,
} from "lucide-react";
import { sentenceReviewHref } from "../lib/sentence-api";
import { reviewPlaceholderRoute } from "../lib/app-routes";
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
};

function liveSummaryText({
	model,
	busy,
	error,
	offline,
}: Pick<HomeReviewCardProps, "model" | "busy" | "error" | "offline">): string {
	if (busy && !model) return "Đang tải lịch ôn tập hôm nay.";
	if (!model && offline) return "Bạn đang ngoại tuyến. Kết nối lại mạng để cập nhật lịch ôn tập.";
	if (!model && error) return "Chưa tải được lịch ôn tập hôm nay.";
	if (!model) return "";
	if (model.mode === "due") {
		const sentenceDue = model.sentenceDue ?? 0;
		if (model.dueTotal > 0 && sentenceDue > 0) {
			return `Ôn tập hôm nay: có ${model.dueTotal} từ và ${sentenceDue} câu đến hạn.`;
		}
		if (model.dueTotal > 0) {
			return `Ôn tập hôm nay: có ${model.dueTotal} từ đến hạn.`;
		}
		return `Ôn tập hôm nay: có ${sentenceDue} câu đến hạn.`;
	}
	if (model.mode === "caught_up") {
		return "Ôn tập hôm nay: hôm nay bạn đã ôn xong.";
	}
	return "Ôn tập hôm nay: sẵn sàng bắt đầu học chủ đề đầu tiên.";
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
						Ôn{" "}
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
}: HomeReviewCardProps) {
	const liveText = liveSummaryText({ model, busy, error, offline });

	if (busy && !model) {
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

	if (!model && offline) {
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

	if (!model && error) {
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

	if (!model) return null;

	const suggestion = model.continueSuggestion;
	const continueLabel = suggestion
		? suggestion.topicName
			? `Học tiếp: ${suggestion.topicName}, bài ${suggestion.lessonNumber}`
			: `Học tiếp: bài ${suggestion.lessonNumber}`
		: "Khám phá chủ đề mới";

	return (
		<section
			className="home-review-card"
			data-mode={model.mode}
			aria-labelledby="home-review-heading"
			data-testid="home-review-card"
		>
			<p className="sr-only" aria-live="polite" aria-atomic="true" data-testid="home-review-live">
				{liveText}
			</p>

			<div className="home-review-grid">
				<div className="home-review-main">
					<div className="home-review-eyebrow-row">
						<span className="home-review-eyebrow" data-mode={model.mode}>
							{model.mode === "due" ? (
								<RotateCcw size={15} aria-hidden="true" />
							) : model.mode === "caught_up" ? (
								<CheckCircle2 size={15} aria-hidden="true" />
							) : (
								<BookOpen size={15} aria-hidden="true" />
							)}
							Ôn tập hôm nay
						</span>
						{model.mode === "due" && (
							<span className="home-review-cadence">Lịch 1 · 3 · 7 · 14 · 30 ngày</span>
						)}
						{model.mode === "caught_up" && (
							<span className="home-review-done-pill">Đã hoàn tất hôm nay</span>
						)}
					</div>

					{model.mode === "due" && (() => {
						const sentenceDue = model.sentenceDue ?? 0;
						const hasWords = model.dueTotal > 0;
						const hasSentences = sentenceDue > 0;
						return (
							<>
								<h2 id="home-review-heading" className="home-review-heading">
									{hasWords ? (
										<>
											<span className="home-review-count" data-testid="home-review-due-count">
												{model.dueTotal}
											</span>{" "}
											từ đến hạn ôn hôm nay
											{hasSentences && (
												<span className="home-review-sentence-sep">
													{" "}
													· <strong>{sentenceDue}</strong> câu cần ôn
												</span>
											)}
										</>
									) : (
										<>
											<span className="home-review-count" data-testid="home-review-due-count">
												{sentenceDue}
											</span>{" "}
											câu đến hạn ôn hôm nay
										</>
									)}
								</h2>
								{hasWords ? (
									<DueBreakdown model={model} />
								) : (
									<p className="home-review-desc">
										Xem lại video người ký thật và chọn nghĩa đúng để giữ nhịp ghi nhớ câu dài hạn.
									</p>
								)}
								<div className="home-review-actions">
									<Button asChild className="home-review-cta">
										<AppLink
											href={hasWords ? model.reviewHref : sentenceReviewHref}
											data-testid="home-review-cta"
										>
											<Play size={16} aria-hidden="true" />
											{hasWords ? `Ôn ${model.dueTotal} từ` : `Ôn ${sentenceDue} câu`}
										</AppLink>
									</Button>
									{hasWords && hasSentences && (
										<Button asChild variant="outline" className="home-review-secondary-cta">
											<AppLink href={sentenceReviewHref} data-testid="home-review-sentence-cta">
												<RotateCcw size={15} aria-hidden="true" />
												Ôn {sentenceDue} câu đến hạn
											</AppLink>
										</Button>
									)}
								</div>
							</>
						);
					})()}

					{model.mode === "caught_up" && (
						<>
							<h2 id="home-review-heading" className="home-review-heading">
								Hôm nay bạn đã ôn xong
							</h2>
							<p className="home-review-desc">
								{suggestion
									? suggestion.totalCount > 0
										? `Không còn từ đến hạn. Tiếp tục chủ đề đang học (${suggestion.rememberedCount}/${suggestion.totalCount} từ đã nhớ).`
										: "Không còn từ đến hạn. Bạn có thể tiếp tục bài học tiếp theo ngay."
									: "Không còn từ đến hạn và bạn đã học hết các bài trong chủ đề đang theo dõi."}
							</p>
							<div className="home-review-actions">
								<Button asChild className="home-review-cta">
									<AppLink
										href={suggestion ? suggestion.href : "/app/tu-dien"}
										data-testid="home-review-cta"
									>
										<BookOpen size={16} aria-hidden="true" />
										<span>{continueLabel}</span>
										<ArrowRight size={16} aria-hidden="true" />
									</AppLink>
								</Button>
							</div>
						</>
					)}

					{model.mode === "new_learner" && (
						<>
							<h2 id="home-review-heading" className="home-review-heading">
								Bắt đầu học chủ đề đầu tiên
							</h2>
							<p className="home-review-desc">
								Học từng nhóm 10 ký hiệu ngắn gọn. Sau khi ghi nhớ, hệ thống tự nhắc ôn lại vào ngày 1, 3, 7, 14 và 30.
							</p>
							<div className="home-review-actions">
								<Button asChild className="home-review-cta">
									<AppLink href="/app/tu-dien" data-testid="home-review-cta">
										<BookOpen size={16} aria-hidden="true" />
										Bắt đầu học chủ đề đầu tiên
										<ArrowRight size={16} aria-hidden="true" />
									</AppLink>
								</Button>
							</div>
						</>
					)}
				</div>

				<StreakAndGoalsAside model={model} />
			</div>

			{(offline || error || staleFromCache) && (
				<div className="home-review-stale" data-testid="home-review-stale" role="status">
					<span className="home-review-stale-msg">
						{offline ? (
							<WifiOff size={15} aria-hidden="true" />
						) : (
							<RefreshCw size={15} aria-hidden="true" />
						)}
						{offline
							? "Đang ngoại tuyến · Hiển thị dữ liệu đã lưu trong phiên."
							: "Chưa cập nhật được dữ liệu mới · Đang giữ số liệu gần nhất."}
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
