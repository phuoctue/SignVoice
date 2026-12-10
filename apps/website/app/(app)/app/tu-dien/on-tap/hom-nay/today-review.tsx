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
import { strongTag, useReviewCopy } from "../../../../../../lib/i18n/learning-review-client";
import { serverText } from "../../../../../../lib/i18n/learning-review";
import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../../components/app-link";
import {ReviewWordMeaning} from "../../../../../../components/review-word-meaning";
import { VslDisclaimer } from "../../../../../../components/ui/dictionary-meaning";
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
	const copy = useReviewCopy();
	const { t } = copy;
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
					mapReviewQueueError(error, t("trLoadFailed"), copy),
				);
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [request, revision, copy, t]);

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
				mapReviewQueueError(error, t("trStartFailed"), copy),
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
				? t("trCapReached", { done: summary.reviewedToday, limit: summary.dailyLimit })
				: t("trCapProgress", { done: summary.reviewedToday, limit: summary.dailyLimit, remaining: summary.remaining ?? 0 })
			: null;

	return (
		<div className="app-learning-hub review-quiz-page today-review-page" data-testid="today-review-page">
			<LearningRefresh
				title={t("reviewToday")}
				refresh={() => setRevision((v) => v + 1)}
				busy={loading || starting}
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
						<h1 id="today-review-heading" ref={headingRef} tabIndex={-1}>
							{t("reviewToday")}
						</h1>
						<p>
							{serverText(copy, queue?.message) || t("trIntro")}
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
						{t("refresh")}
					</Button>
				</div>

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
										? t("trPlanMixed")
										: plan.flowKind === "words_only"
											? t("trPlanWords")
											: t("trPlanSentences")}
								</span>
								{summary.estimatedMinutes > 0 && (
									<span className="today-review-chip" data-testid="today-review-est-minutes">
										{t("trEstMinutes", { minutes: summary.estimatedMinutes })}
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
											{t("trStepWords", {
												count: plan.wordStepCount,
												of: plan.availableWordsForSession > plan.wordStepCount
													? t("trStepWordsOf", { count: plan.availableWordsForSession })
													: "",
											})}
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
												? t("trStepSentencesAfter", { count: plan.sentenceBatchCount })
												: t("trStepSentences", {
														count: plan.sentenceStepCount,
														of: plan.totalDueSentences > plan.sentenceStepCount
															? t("trStepSentencesOf", { count: plan.totalDueSentences })
															: "",
													})}
										</span>
									</li>
								)}
							</ol>
							<p className="today-review-plan-note">
								{plan.flowKind === "mixed"
									? t("trNoteMixed")
									: plan.flowKind === "sentences_only"
										? t("trNoteSentences")
										: t("trNoteWords")}
								{plan.hasSentenceOverflowBeyondBatch &&
									t("trNoteBatch", { limit: REVIEW_SENTENCE_BATCH_LIMIT })}
							</p>
						</div>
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
						<span>
							{serverText(copy, queue.message) || t("trDegraded")}
						</span>
					</span>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={loading || starting}
						onClick={() => setRevision((v) => v + 1)}
					>
						{t("retry")}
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
								{t("trSwitchRecall")}
							</Button>
						)}
						{(startErrorCode === "EMPTY_REVIEW" || startErrorCode === "REVIEW_DAILY_LIMIT") && (
							<Button
								type="button"
								variant="outline"
								disabled={loading || starting}
								onClick={() => setRevision((v) => v + 1)}
							>
								{t("trReloadQueue")}
							</Button>
						)}
					</div>
				</div>
			)}

			{!loading && !loadError && queue && summary && (summary.mode === "caught_up" || summary.mode === "limit_reached") && (
				<section className="review-empty-card" role="status" data-testid="today-review-empty">
					<CheckCircle2 size={44} aria-hidden="true" />
					<h2>
						{summary.mode === "limit_reached" ? t("trEmptyCap") : t("trEmptyDone")}
					</h2>
					<p>
						{serverText(copy, queue.message) || t("trEmptyBody")}
					</p>
					{remainingCopy && (
						<p className="today-review-plan-note" data-testid="today-review-empty-cap">
							{remainingCopy}
						</p>
					)}
					<div className="review-empty-actions">
						{(summary.dueSentences ?? 0) > 0 && <Button variant="outline" asChild>
							<AppLink href={SENTENCE_REVIEW_TODAY_HREF}>{t("trContinueSentences")}</AppLink>
						</Button>}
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

			{!loading && !loadError && queue && plan && summary?.canStartWordSession && (
				<section className="today-review-card-section" aria-labelledby="today-review-config-heading">
					<div className="today-review-card-head">
						<h2 id="today-review-config-heading">
							{plan.flowKind === "mixed" ? t("trStep1Mixed") : t("trSetupWords")}
						</h2>
						{summary.remaining !== null && (
							<span className="today-review-chip">{t("trLeftToGoal", { count: summary.remaining })}</span>
						)}
					</div>

					<fieldset className="review-mode-fieldset" disabled={starting}>
						<legend>{t("trDurationLegend")}</legend>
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
											{t("trMinutes", { minutes: option })}
										</strong>
										<span>{t("trUpTo", { count: countForDuration })}</span>
									</button>
								);
							})}
						</div>
					</fieldset>

					<fieldset className="review-mode-fieldset" disabled={starting}>
						<legend>{t("trFormatLegend")}</legend>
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
									{t("trFormatChoice")}
								</strong>
								<span>{t("trFormatChoiceDesc")}</span>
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
									{t("trFormatRecall")}
								</strong>
								<span>{t("trFormatRecallDesc")}</span>
							</button>
						</div>
						<p className="today-review-format-note" data-testid="today-review-format-note">
							{formatRemembered
								? t("trFormatRemembered", { format: format === "RECALL" ? t("trFormatRecall") : t("trFormatChoice") })
								: t("trFormatDefault")}
						</p>
					</fieldset>

					<div className="today-review-start-row">
						<p className="review-prompt-hint">
							{plan.flowKind === "mixed"
								? plan.sentenceStepCount > 0
									? t("trHintMixedMore", { count: plan.sentenceStepCount })
									: t("trHintMixedFull", { count: plan.sentenceBatchCount })
								: t("trHintWords")}
						</p>
						<Button
							type="button"
							className="today-review-start-btn"
							disabled={starting || estimatedCount === 0}
							onClick={() => void handleStart()}
							data-testid="today-review-start-btn"
						>
							<Play size={17} aria-hidden="true" />
							{starting ? t("trStartCreating") : t("trStart", { count: estimatedCount })}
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
								? t("trStep2", { count: plan.sentenceStepCount })
								: t("trSentencesToday", { count: plan.sentenceBatchCount })}
						</h2>
						<Button
							variant={plan.flowKind === "sentences_only" ? "default" : "outline"}
							className="today-review-sentence-cta"
							asChild
						>
							<AppLink href={SENTENCE_REVIEW_TODAY_HREF} data-testid="today-review-sentences-cta">
								<MessageSquareText size={16} aria-hidden="true" />
								{plan.flowKind === "sentences_only"
									? t("trStartSentences", { count: plan.sentenceBatchCount })
									: t("trReviewNowSentences", { count: plan.sentenceBatchCount })}
								<ArrowRight size={15} aria-hidden="true" />
							</AppLink>
						</Button>
					</div>
					{(plan.hasSentenceOverflowBeyondBatch || plan.sentenceCappedByDailyGoal) && (
						<p className="today-review-plan-note" data-testid="today-review-sentence-cap-note">
							{t.rich("trCapNote", {
								total: plan.totalDueSentences,
								strong: strongTag,
								reason: plan.sentenceCappedByDailyGoal && summary?.remaining !== null
									? t("trCapReasonDaily", { remaining: summary?.remaining ?? 0 })
									: t("trCapReasonBatch", { limit: REVIEW_SENTENCE_BATCH_LIMIT }),
							})}
						</p>
					)}
					<ul className="today-review-queue-list" data-testid="today-review-sentence-list">
						{sentenceItems.map((item) => (
							<li key={item.unitId} className="today-review-queue-item">
								<div className="today-review-queue-copy">
									<strong lang="vi">{item.word}</strong>
									<span lang="vi">{item.topicTitle}</span>
								</div>
								<div className="today-review-item-chips">
									<span className="today-review-chip" data-tone="sentence">{t("trSentenceNeedsReview")}</span>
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
										<span className="today-review-chip" data-tone="stubborn">{t("trTricky")}</span>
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
