"use client";

import {
	AlertCircle,
	ArrowLeft,
	BookMarked,
	BookOpen,
	Camera,
	CheckCircle2,
	Clock,
	Layers,
	MessageSquareText,
	Play,
	RefreshCw,
	RotateCcw,
	ShieldCheck,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AppLink } from "../../../../../../components/app-link";
import { useAppAccount } from "../../../../../../components/app-session-guard";
import { ReviewWordMeaning } from "../../../../../../components/review-word-meaning";
import { VslDisclaimer } from "../../../../../../components/ui/dictionary-meaning";
import { Button } from "../../../../../../components/ui-app/button";
import {
	mistakesNotebookRoute,
	reviewPlaceholderRoute,
	studyingRoute,
} from "../../../../../../lib/app-routes";
import { serverText } from "../../../../../../lib/i18n/learning-review";
import { useReviewCopy } from "../../../../../../lib/i18n/learning-review-client";
import {
	buildTodayReviewPlan,
	estimateSessionQuestions,
	fetchReviewQueue,
	mapReviewQueueError,
	REVIEW_DURATION_OPTIONS,
	type ReviewQueueData,
	type ReviewStartMinutes,
} from "../../../../../../lib/learning-review-queue";
import { LearningError, LearningRefresh } from "../../learn-controls";
import "../camera-review.css";
import "../review-quiz.css";
import { type CombinedReviewMode, CombinedReviewSession } from "./combined-review-session";
import "./today-review.css";

const SKELETON_ROWS = ["tr-sk-1", "tr-sk-2", "tr-sk-3"] as const;

export function TodayReviewScreen({
	initialMode,
	autoStart = false,
}: {
	initialMode?: CombinedReviewMode;
	autoStart?: boolean;
} = {}) {
	const copy = useReviewCopy();
	const { t } = copy;
	const { request } = useAppAccount();
	const searchParams = useSearchParams();
	const modeParam = searchParams?.get("mode");
	const resolvedInitialMode: CombinedReviewMode =
		initialMode ??
		(modeParam === "sentences"
			? "sentences_only"
			: modeParam === "words"
				? "words_only"
				: "combined");

	const [queue, setQueue] = useState<ReviewQueueData>();
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState("");
	const [revision, setRevision] = useState(0);

	const [minutes, setMinutes] = useState<ReviewStartMinutes>(5);
	const [reviewMode, setReviewMode] = useState<CombinedReviewMode>(resolvedInitialMode);
	const [sessionActive, setSessionActive] = useState(autoStart);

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
				setLoadError(mapReviewQueueError(error, t("trLoadFailed"), copy));
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [request, revision, copy, t]);

	const plan = queue ? buildTodayReviewPlan(queue, minutes) : null;
	const summary = plan?.summary ?? null;
	const wordItems = queue?.items.filter((item) => item.type === "WORD") ?? [];
	const sentenceItems = queue?.items.filter((item) => item.type === "SENTENCE") ?? [];
	const canStartAnything = Boolean(plan && (plan.canStartWordSession || plan.canStartSentenceSession));
	const effectiveMode: CombinedReviewMode =
		plan && !plan.canStartWordSession && plan.canStartSentenceSession
			? "sentences_only"
			: plan?.canStartWordSession && !plan.canStartSentenceSession
				? "words_only"
				: reviewMode;

	const estimatedCombinedCount = plan
		? effectiveMode === "words_only"
			? plan.wordStepCount
			: effectiveMode === "sentences_only"
				? Math.min(10, plan.sentenceBatchCount)
				: Math.min(
						Math.min(20, minutes * 2),
						plan.wordStepCount + Math.min(5, plan.sentenceBatchCount),
					)
		: 0;

	const remainingCopy =
		summary && summary.reviewedToday !== null && summary.dailyLimit !== null
			? summary.remaining === 0
				? t("trCapReached", { done: summary.reviewedToday, limit: summary.dailyLimit })
				: t("trCapProgress", {
						done: summary.reviewedToday,
						limit: summary.dailyLimit,
						remaining: summary.remaining ?? 0,
					})
			: null;

	if (sessionActive && queue) {
		return (
			<div className="app-learning-hub review-quiz-page today-review-page" data-testid="today-review-page">
				<LearningRefresh
					title={t("reviewToday")}
					refresh={() => setRevision((v) => v + 1)}
					busy={loading}
					toolbar={false}
				/>
				<CombinedReviewSession
					queue={queue}
					mode={effectiveMode}
					minutes={minutes}
					onExit={(didComplete) => {
						setSessionActive(false);
						if (didComplete) setRevision((v) => v + 1);
					}}
				/>
			</div>
		);
	}

	return (
		<div className="app-learning-hub review-quiz-page today-review-page" data-testid="today-review-page">
			<LearningRefresh
				title={t("reviewToday")}
				refresh={() => setRevision((v) => v + 1)}
				busy={loading}
				toolbar={false}
			/>

			<div className="today-review-topbar">
				<AppLink href="/app" className="review-back-link">
					<ArrowLeft size={18} aria-hidden="true" />
					{t("qHome")}
				</AppLink>
				<div className="today-review-topbar-links">
					<Button variant="outline" size="sm" asChild>
						<AppLink href={mistakesNotebookRoute.next} data-testid="today-review-mistakes-link">
							<BookMarked size={15} aria-hidden="true" />
							{t("mistakesNotebook")}
						</AppLink>
					</Button>
					<Button variant="ghost" size="sm" asChild>
						<AppLink href={reviewPlaceholderRoute.next}>{t("trTopicsLink")}</AppLink>
					</Button>
				</div>
			</div>

			<section className="review-hero" aria-labelledby="today-review-heading">
				<div className="review-hero-head">
					<div className="review-hero-title">
						<h1 id="today-review-heading">
							{t("trCombinedTitle")}
						</h1>
						<p>{t("trCombinedDesc")}</p>
					</div>
					<Button
						type="button"
						variant="outline"
						disabled={loading}
						onClick={() => setRevision((v) => v + 1)}
						data-testid="today-review-refresh"
					>
						<RefreshCw size={15} aria-hidden="true" />
						{t("refresh")}
					</Button>
				</div>

				<p className="cr-privacy-pill" data-testid="today-review-privacy">
					<ShieldCheck size={16} aria-hidden="true" />
					<span>{t("rhPrivacyLine")}</span>
				</p>

				{summary && summary.stubbornWordCount > 0 && (
					<div className="today-review-badges">
						<span className="today-review-stubborn-pill" data-testid="today-review-stubborn-badge">
							{t("trStubbornPill", { count: summary.stubbornWordCount })}
						</span>
					</div>
				)}

				{queue && summary && (
					<dl className="today-review-summary-strip" aria-label={t("trSummaryAria")}>
						<div className="today-review-stat">
							<dt>{t("trDueWords")}</dt>
							<dd data-testid="today-review-due-words">
								{summary.dueWords === null ? "—" : summary.dueWords}
							</dd>
						</div>
						<div className="today-review-stat">
							<dt>{t("trDueSentences")}</dt>
							<dd data-testid="today-review-due-sentences">
								{summary.dueSentences === null ? "—" : summary.dueSentences}
							</dd>
						</div>
						<div className="today-review-stat" data-tone={summary.remaining === 0 ? "warn" : undefined}>
							<dt>{t("trDailyProgress")}</dt>
							<dd data-testid="today-review-daily-progress">
								{summary.reviewedToday === null || summary.dailyLimit === null
									? "—"
									: `${summary.reviewedToday}/${summary.dailyLimit}`}
							</dd>
						</div>
						<div className="today-review-stat" data-tone={summary.remaining === 0 ? "warn" : undefined}>
							<dt>{t("trRemaining")}</dt>
							<dd data-testid="today-review-remaining">
								{summary.remaining === null ? "—" : t("trRemainingValue", { count: summary.remaining })}
							</dd>
						</div>
					</dl>
				)}
			</section>

			{loading && !queue && (
				<div className="review-skeleton-grid" role="status" aria-label={t("trLoadingAria")}>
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
						<span>{serverText(copy, queue.message) || t("trDegraded")}</span>
					</span>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={loading}
						onClick={() => setRevision((v) => v + 1)}
					>
						{t("retry")}
					</Button>
				</div>
			)}

			{!loading && !loadError && queue && summary && (summary.mode === "caught_up" || summary.mode === "limit_reached") && (
				<section className="review-empty-card" role="status" data-testid="today-review-empty">
					<CheckCircle2 size={44} aria-hidden="true" />
					<h2>{summary.mode === "limit_reached" ? t("trEmptyCap") : t("trEmptyDone")}</h2>
					<p>{serverText(copy, queue.message) || t("trEmptyBody")}</p>
					{remainingCopy && (
						<p className="today-review-plan-note" data-testid="today-review-empty-cap">
							{remainingCopy}
						</p>
					)}
					<div className="review-empty-actions">
						<Button asChild>
							<AppLink href={studyingRoute.next}>
								<BookOpen size={16} aria-hidden="true" />
								{t("qKeepLearning")}
							</AppLink>
						</Button>
						<Button variant="outline" asChild>
							<AppLink href={mistakesNotebookRoute.next}>
								<BookMarked size={16} aria-hidden="true" />
								{t("trOpenMistakes")}
							</AppLink>
						</Button>
						<Button variant="ghost" asChild>
							<AppLink href={reviewPlaceholderRoute.next}>{t("trTopicsLink")}</AppLink>
						</Button>
					</div>
				</section>
			)}

			{!loading && !loadError && queue && plan && summary && canStartAnything && (
				<section className="today-review-card-section" aria-labelledby="today-review-config-heading">
					<div className="today-review-card-head">
						<h2 id="today-review-config-heading">{t("trCombinedTitle")}</h2>
						{summary.remaining !== null && (
							<span className="today-review-chip">{t("trLeftToGoal", { count: summary.remaining })}</span>
						)}
					</div>

					<fieldset className="review-mode-fieldset">
						<legend>{t("trDurationLegend")}</legend>
						<div className="today-review-duration-grid" data-testid="today-review-duration-picker">
							{REVIEW_DURATION_OPTIONS.map((option) => {
								const countForDuration = estimateSessionQuestions(
									option,
									summary.remaining,
									plan.availableWordsForSession + plan.sentenceBatchCount,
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
											{t("trMinutes", { minutes: option })}
										</strong>
										<span>{t("trUpTo", { count: countForDuration })}</span>
									</button>
								);
							})}
						</div>
					</fieldset>

					{plan.canStartWordSession && plan.canStartSentenceSession && (
						<fieldset className="review-mode-fieldset">
							<legend>{t("trFormatLegend")}</legend>
							<div className="cr-mode-grid-3" data-testid="today-review-mode-picker">
								<button
									type="button"
									className="review-mode-card"
									aria-pressed={effectiveMode === "combined"}
									data-testid="today-mode-combined"
									onClick={() => setReviewMode("combined")}
								>
									<strong>
										<Layers size={17} aria-hidden="true" />
										{t("trModeCombined")}
									</strong>
									<span>{t("trModeCombinedDesc")}</span>
								</button>
								<button
									type="button"
									className="review-mode-card"
									aria-pressed={effectiveMode === "words_only"}
									data-testid="today-mode-words"
									onClick={() => setReviewMode("words_only")}
								>
									<strong>
										<Camera size={17} aria-hidden="true" />
										{t("trModeWordsCamera")}
									</strong>
									<span>{t("trModeWordsCameraDesc")}</span>
								</button>
								<button
									type="button"
									className="review-mode-card"
									aria-pressed={effectiveMode === "sentences_only"}
									data-testid="today-mode-sentences"
									onClick={() => setReviewMode("sentences_only")}
								>
									<strong>
										<MessageSquareText size={17} aria-hidden="true" />
										{t("trModeSentencesCamera")}
									</strong>
									<span>{t("trModeSentencesCameraDesc")}</span>
								</button>
							</div>
						</fieldset>
					)}

					<div className="today-review-start-row">
						<p className="review-prompt-hint">{t("trHintWords")}</p>
						<Button
							type="button"
							className="today-review-start-btn"
							disabled={estimatedCombinedCount === 0}
							onClick={() => setSessionActive(true)}
							data-testid="today-review-start-btn"
						>
							<Play size={17} aria-hidden="true" />
							{effectiveMode === "combined"
								? t("trStartCombined", { count: estimatedCombinedCount })
								: effectiveMode === "words_only"
									? t("trStartWordsCamera", { count: estimatedCombinedCount })
									: t("trStartSentencesCamera", { count: estimatedCombinedCount })}
						</Button>
					</div>
				</section>
			)}

			{!loading && !loadError && sentenceItems.length > 0 && (
				<section className="today-review-card-section" aria-labelledby="today-sentences-heading">
					<div className="today-review-card-head">
						<h2 id="today-sentences-heading">
							{t("trSentencesToday", { count: sentenceItems.length })}
						</h2>
						<span className="today-review-chip" data-tone="sentence">
							{t("trSentenceNeedsReview")}
						</span>
					</div>
					<ul className="today-review-queue-list" data-testid="today-review-sentence-list">
						{sentenceItems.map((item) => (
							<li key={item.unitId} className="today-review-queue-item">
								<div className="today-review-queue-copy">
									<strong lang="vi">{item.word}</strong>
									<span lang="vi">{item.topicTitle}</span>
								</div>
								<div className="today-review-item-chips">
									<span className="today-review-chip" data-tone="sentence">
										{t("trSentenceNeedsReview")}
									</span>
								</div>
							</li>
						))}
					</ul>
				</section>
			)}

			{!loading && !loadError && wordItems.length > 0 && (
				<section className="today-review-card-section" aria-labelledby="today-words-heading">
					<div className="today-review-card-head">
						<h2 id="today-words-heading">{t("trQueueHeading", { count: wordItems.length })}</h2>
						<span className="today-review-chip">
							<RotateCcw size={13} aria-hidden="true" />
							{t("trPriority")}
						</span>
					</div>
					{copy.locale === "en" && <VslDisclaimer locale="en" variant="app" />}
					<ul className="today-review-queue-list" data-testid="today-review-word-list">
						{wordItems.map((item) => (
							<li key={item.entryId} className="today-review-queue-item">
								<div className="today-review-queue-copy">
									<strong lang="vi">{item.word}</strong>
									<ReviewWordMeaning meaning={item.meaningEn} />
									<span lang="vi">{item.topicTitle}</span>
								</div>
								<div className="today-review-item-chips">
									{item.stubborn && (
										<span className="today-review-chip" data-tone="stubborn">
											{t("trTricky")}
										</span>
									)}
									<span className="today-review-chip">
										{item.stage === "REMEMBERED" ? t("trDueSchedule") : t("stageReview")}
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
