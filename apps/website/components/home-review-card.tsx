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
import { type ReviewCopyUI, useReviewCopy, viTag } from "../lib/i18n/learning-review-client";
import { serverText } from "../lib/i18n/learning-review";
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
	copy: { t },
}: Pick<HomeReviewCardProps, "model" | "busy" | "error" | "offline" | "reviewQueue"> & { copy: ReviewCopyUI }): string {
	if (reviewQueue) {
		const summary = summarizeReviewQueue(reviewQueue);
		if (summary.mode === "degraded") {
			return t("hrLiveDegraded");
		}
		if (summary.mode === "limit_reached") {
			return t("hrLiveDone");
		}
		if (summary.mode === "caught_up") {
			if (model?.mode === "new_learner") {
				return t("hrLiveStart");
			}
			return t("hrLiveDone");
		}
		const total = summary.dueTotal ?? summary.wordItemCount + summary.sentenceItemCount;
		return t("hrLiveDue", { total, minutes: summary.estimatedMinutes });
	}
	if (busy && !model) return t("hrLiveLoading");
	if (!model && offline) return t("hrLiveOffline");
	if (!model && error) return t("hrLiveError");
	if (!model) return "";
	if (model.mode === "unknown") return t("hrLiveUnknown");
	if (model.mode === "due") {
		const sentenceDue = model.sentenceDue ?? 0;
		if (model.dueTotal > 0 && sentenceDue > 0) {
			return t("hrLiveWordsSentences", { words: model.dueTotal, sentences: sentenceDue });
		}
		if (model.dueTotal > 0) {
			return t("hrLiveWords", { count: model.dueTotal });
		}
		return t("hrLiveSentences", { count: sentenceDue });
	}
	if (model.mode === "caught_up") {
		return t("hrLiveDone");
	}
	return t("hrLiveReadyFirst");
}

function DueBreakdown({ model, copy }: { model: HomeReviewViewModel; copy: ReviewCopyUI }) {
	const { t } = copy;
	const top = model.largestDueTopic;
	if (!top?.name) {
		return (
			<p className="home-review-desc">
				{t("hrDescSpaced")}
			</p>
		);
	}
	const otherCount = Math.max(0, model.dueTopicCount - 1);
	return (
		<>
			<p className="home-review-topic-line" data-testid="home-review-top-topic">
				<span className="home-review-topic-badge">
					{t.rich("hrTopBadge", { label: otherCount > 0 ? t("hrMostDue") : t("hrTopic"), name: top.name, count: top.dueCount, vi: viTag })}
				</span>
				{otherCount > 0 && (
					<span className="home-review-topic-extra">{t("hrOtherTopics", { count: otherCount })}</span>
				)}
			</p>
			<p className="home-review-desc">
				{t("hrDescLongTerm")}
			</p>
		</>
	);
}

function StreakAndGoalsAside({ model, copy }: { model: HomeReviewViewModel; copy: ReviewCopyUI }) {
	const { t } = copy;
	const { streak, goals } = model;

	const streakHeading =
		streak.days > 0
			? streak.capped && streak.windowDays >= 30 ? t("hrStreakCapped", { days: streak.days }) : t("hrStreakDays", { days: streak.days })
			: t("hrStreakRhythm");

	const streakNote =
		streak.days > 0
			? streak.studiedToday
				? t("hrStreakKept")
				: t("hrStreakContinue")
			: streak.activeDaysInWindow > 0
				? t("hrStreakWindow", { days: streak.activeDaysInWindow })
				: t("hrStreakStart");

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
						<span className="home-review-aside-kicker">{t("hrStreakKicker")}</span>
						<strong className="home-review-streak-value">{streakHeading}</strong>
					</div>
				</div>
				<p className="home-review-streak-note">{streakNote}</p>
				{streak.recentDays.length > 0 && (
					<div className="home-review-rhythm">
						<span className="sr-only">
							{t("hrWeekSr", { count: recentActiveCount })}
						</span>
						<div className="home-review-dots" aria-hidden="true">
							{streak.recentDays.map((day) => (
								<span
									key={day.date}
									className="home-review-dot"
									data-active={day.active ? "true" : "false"}
									data-today={day.isToday ? "true" : "false"}
									title={t("hrDayTitle", { date: day.date, status: day.active ? t("hrDayActive") : t("hrDayInactive") })}
								/>
							))}
						</div>
						<span className="home-review-rhythm-caption" aria-hidden="true">
							{t("hrLast7")}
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
					<span className="home-review-goals-label">{t("hrGoals")}</span>
					<span>
						{t("hrGoalNew")}{" "}
						<strong>
							{goals.newWordsDone}/{goals.newWordsTarget}
						</strong>
					</span>
					<span className="home-review-goals-sep" aria-hidden="true">
						·
					</span>
					<span>
						{t("hrGoalReview")}{" "}
						<strong>
							{goals.reviewedDone}/{goals.reviewedTarget}
						</strong>
					</span>
				</span>
				{goals.allCompleted && (
					<span className="home-review-goals-badge">{t("hrGoalDone")}</span>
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
	const copy = useReviewCopy();
	const { t } = copy;
	const queueSummary = reviewQueue ? summarizeReviewQueue(reviewQueue) : null;
	const queueUnknown = queueSummary && (reviewQueue?.degraded === true ||
		queueSummary.dueWords === null || queueSummary.dueSentences === null || queueSummary.dueTotal === null);
	const reviewUnknown = Boolean(
		queueSummary
			? queueUnknown || queueSummary.mode === "degraded" || !!reviewQueueError || offline
			: model?.reviewUnknown || model?.mode === "unknown" || !!reviewQueueError || !!error || offline || staleFromCache,
	);
	const liveText = reviewUnknown ? t("hrLiveUnknown") : liveSummaryText({ model, busy, error, offline, reviewQueue, copy });

	if (busy && !model && !reviewQueue) {
		return (
			<section
				className="home-review-card home-review-skeleton-card"
				aria-label={t("hrTodayAria")}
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
						<h2 id="home-review-heading">{t("hrTodayTitle")}</h2>
						<p>
							{t("hrOfflineBody")}
						</p>
					</div>
				</div>
				<div className="home-review-status-actions">
					<Button type="button" variant="outline" className="home-review-retry-btn" onClick={onRetry}>
						<RefreshCw size={16} aria-hidden="true" />
						{t("retry")}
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
						<h2 id="home-review-heading">{t("hrTodayTitle")}</h2>
						<p>
							{t("hrErrorBody")}
						</p>
					</div>
				</div>
				<div className="home-review-status-actions">
					<Button type="button" variant="outline" className="home-review-retry-btn" onClick={onRetry}>
						<RefreshCw size={16} aria-hidden="true" />
						{t("retry")}
					</Button>
					<Button asChild variant="ghost" className="home-review-secondary-link">
						<AppLink href={reviewPlaceholderRoute.next}>
							{t("hrOpenReview")}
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
			? t("hrContinueLessonWithWord", { lesson: suggestion.lessonNumber, word: suggestion.word })
			: t("hrContinueLessonMeta", { lesson: suggestion.lessonNumber })
		: "";
	const continueAccessibleSuffix = suggestion
		? `: ${
				suggestion.topicName
					? suggestion.word
						? t("hrContinueAccessibleTopicLessonWord", {
								topic: suggestion.topicName,
								lesson: suggestion.lessonNumber,
								word: suggestion.word,
							})
						: t("hrContinueAccessibleTopicLesson", {
								topic: suggestion.topicName,
								lesson: suggestion.lessonNumber,
							})
					: suggestion.word
						? t("hrContinueAccessibleLessonWord", {
								lesson: suggestion.lessonNumber,
								word: suggestion.word,
							})
						: t("hrContinueAccessibleLesson", { lesson: suggestion.lessonNumber })
			}`
		: "";
	const continueAccessibleName = suggestion
		? `${t("hrContinue")}${continueAccessibleSuffix}`
		: t("hrExploreNew");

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
	const queueMessage = serverText(copy, reviewQueue?.message);
	const queueDoneCopy =
		queueSummary?.mode === "limit_reached" && queueMessage
			? queueMessage
			: suggestion
				? suggestion.totalCount > 0
					? t("hrDoneProgress", { remembered: suggestion.rememberedCount, total: suggestion.totalCount })
					: t("hrDoneNext")
				: queueMessage || t("hrDoneAll");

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
							{effectiveMode === "new_learner" ? t("hrStartLearning") : t("reviewToday")}
						</span>
						{effectiveMode === "due" && estimatedMinutes > 0 && (
							<span className="home-review-meta-pill" data-testid="home-review-minutes">
								<Clock size={13} aria-hidden="true" />
								{t("hrEstimate", { minutes: estimatedMinutes })}
							</span>
						)}
						{stubbornWordCount > 0 && (
							<span className="home-review-stubborn-badge" data-testid="home-review-stubborn">
								{t("hrStubborn", { count: stubbornWordCount })}
							</span>
						)}
						{effectiveMode === "due" && estimatedMinutes === 0 && (
							<span className="home-review-cadence">{t("hrCadence")}</span>
						)}
						{effectiveMode === "caught_up" && (
							<span className="home-review-done-pill">{t("hrDonePill")}</span>
						)}
					</div>

					{effectiveMode === "unknown" && (
						<>
							<h2 id="home-review-heading" className="home-review-heading">{t("hrUnknownTitle")}</h2>
							<p className="home-review-desc">{t("hrUnknownDesc")}</p>
							<Button onClick={() => {onRetry(); onRetryReviewQueue?.();}} disabled={busy || reviewQueueBusy}>{t("hrRetrySchedule")}</Button>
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
											{t("hrDueWordsSuffix", { count: wordLabelCount })}
											{hasSentences && (
												<span className="home-review-sentence-sep">
													{" "}
													· <strong>{displaySentenceDue}</strong> {t("hrSentencesToReview", { count: displaySentenceDue })}
												</span>
											)}
										</>
									) : (
										<>
											<span className="home-review-count" data-testid="home-review-due-count">
												{displaySentenceDue}
											</span>{" "}
											{t("hrDueSentencesSuffix", { count: displaySentenceDue })}
										</>
									)}
								</h2>
								{hasWords ? (
									model ? (
										<DueBreakdown model={model} copy={copy} />
									) : (
										<p className="home-review-desc">
											{queueMessage || t("hrPickDuration")}
										</p>
									)
								) : (
									<p className="home-review-desc">
										{t("hrSentenceDesc")}
									</p>
								)}
								{queueSummary &&
									queueSummary.reviewedToday !== null &&
									queueSummary.dailyLimit !== null && (
										<p className="home-review-budget-note" data-testid="home-review-budget">
											{t("hrBudgetLabel")} <strong>{queueSummary.reviewedToday}/{queueSummary.dailyLimit}</strong>
											{queueSummary.remaining !== null && t("hrBudgetRemaining", { remaining: queueSummary.remaining })}
										</p>
									)}
								<div className="home-review-actions">
									<Button asChild className="home-review-cta">
										<AppLink href={primaryHref} data-testid="home-review-cta">
											<Play size={16} aria-hidden="true" />
											{hasWords ? t("reviewToday") : t("hrReviewSentences", { count: displaySentenceDue })}
										</AppLink>
									</Button>
									{hasWords && hasSentences && (
										<Button asChild variant="outline" className="home-review-secondary-cta">
											<AppLink href={sentenceReviewHref} data-testid="home-review-sentence-cta">
												<RotateCcw size={15} aria-hidden="true" />
												{t("hrReviewSentences", { count: displaySentenceDue })}
											</AppLink>
										</Button>
									)}
									<Button asChild variant="outline" className="home-review-secondary-cta">
										<AppLink href={mistakesNotebookRoute.next} data-testid="home-review-mistakes-link">
											<BookMarked size={15} aria-hidden="true" />
											{t("mistakesNotebook")}
										</AppLink>
									</Button>
								</div>
							</>
						);
					})()}

					{effectiveMode === "caught_up" && (
						<>
							<h2 id="home-review-heading" className="home-review-heading">
								{t("hrAllDoneTitle")}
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
												className="home-review-continue-topic" lang="vi"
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
											<span>{t("hrContinue")}</span>
										) : (
											<>
												<BookOpen size={16} aria-hidden="true" />
												<span>{t("hrExploreNew")}</span>
											</>
										)}
										<ArrowRight size={16} aria-hidden="true" />
									</AppLink>
								</Button>
								<Button asChild variant="outline" className="home-review-secondary-cta">
									<AppLink href={mistakesNotebookRoute.next} data-testid="home-review-mistakes-link">
										<BookMarked size={15} aria-hidden="true" />
										{t("mistakesNotebook")}
									</AppLink>
								</Button>
							</div>
						</>
					)}

					{effectiveMode === "new_learner" && (
						<>
							<h2 id="home-review-heading" className="home-review-heading">
								{t("hrFirstTopicTitle")}
							</h2>
							<p className="home-review-desc">
								{t("hrFirstTopicDesc")}
							</p>
							<div className="home-review-actions">
								<Button asChild className="home-review-cta">
									<AppLink href="/app/tu-dien" data-testid="home-review-cta">
										<BookOpen size={16} aria-hidden="true" />
										{t("hrStartFirstTopic")}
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
											{t.rich("hrLearnNow", { name: starterTopic.name, count: starterTopic.wordCount, vi: viTag })}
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
										{t("hrQuickGuide")}
									</Button>
								)}
							</div>
						</>
					)}
				</div>

				{model && <StreakAndGoalsAside model={model} copy={copy} />}
			</div>

			{(reviewQueueError || queueUnknown || queueSummary?.mode === "degraded") && onRetryReviewQueue && (
				<div className="home-review-stale" data-testid="home-review-queue-soft-error" role="status">
					<span className="home-review-stale-msg">
						<AlertCircle size={15} aria-hidden="true" />
						{queueUnknown && queueMessage
							? queueMessage
							: reviewQueueError || t("hrQueueSoftError")}
					</span>
					<Button
						type="button"
						variant="ghost"
						className="home-review-stale-retry"
						disabled={reviewQueueBusy}
						onClick={onRetryReviewQueue}
					>
						{t("retry")}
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
							? t("hrOfflineStale")
							: model?.reviewUnknown ? t("hrUnknownStale") : t("hrKeepingLatest")}
					</span>
					<Button
						type="button"
						variant="ghost"
						className="home-review-stale-retry"
						disabled={busy}
						onClick={onRetry}
					>
						{t("retry")}
					</Button>
				</div>
			)}
		</section>
	);
}
