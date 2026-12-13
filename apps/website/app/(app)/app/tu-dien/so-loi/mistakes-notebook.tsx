"use client";

import {
	ArrowLeft,
	BookOpen,
	CheckCircle2,
	Eye,
	Play,
	RefreshCw,
	RotateCcw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../../components/app-shell";
import {ReviewWordMeaning} from "../../../../../components/review-word-meaning";
import { VslDisclaimer } from "../../../../../components/ui/dictionary-meaning";
import { strongTag, useReviewCopy } from "../../../../../lib/i18n/learning-review-client";
import { Button } from "../../../../../components/ui-app/button";
import {
	learningHistoryHref,
	learningInsightsRoute,
	todayReviewRoute,
	topicHref,
} from "../../../../../lib/app-routes";
import {
	buildMistakesPracticePayload,
	fetchLearningMistakes,
	filterMistakeItems,
	formatMistakeDate,
	mapMistakesError,
	MISTAKES_DEFAULT_PAGE_SIZE,
	MISTAKES_DEFAULT_PRACTICE_LIMIT,
	MISTAKES_MAX_PRACTICE_LIMIT,
	type MistakesFilter,
	type MistakesListData,
	type MistakeWordItem,
	shouldShowMistakesPager,
	startMistakesPractice,
	toggleMistakeSelection,
} from "../../../../../lib/learning-mistakes";
import type { PracticeSession } from "../../../../../lib/practice-session-api";
import { LearningError, LearningPager, LearningRefresh } from "../learn-controls";
import { WordPreview } from "../learn-preview";
import type { LibraryEntry } from "../library";
import type { StudyWord } from "../study-model";
import VideoPractice from "../video-practice";
import "../on-tap/review-quiz.css";
import "./mistakes-notebook.css";
import { SentenceMistakes } from "./sentence-mistakes";

const SKELETON_ROWS = ["mk-sk-1", "mk-sk-2", "mk-sk-3", "mk-sk-4"] as const;

function toLibraryEntry(item: MistakeWordItem): LibraryEntry {
	return {
		id: item.entryId,
		word: item.word,
		categoryName: item.topicName,
		definition: item.definition,
		meaningEn: item.meaningEn,
		usageExample: item.usageExample,
		notes: item.notes,
		videoPath: item.videoPath,
		posterPath: item.posterPath,
		imagePaths: item.imagePaths,
		cameraExempt: item.cameraExempt,
	};
}

function toStudyWord(item: MistakeWordItem): StudyWord {
	return {
		...toLibraryEntry(item),
		stage: item.resolved ? "REMEMBERED" : "REVIEW",
	};
}

export function MistakesNotebookScreen() {
	const copy = useReviewCopy();
	const { t } = copy;
	const { id: accountId, request } = useAppAccount();

	const [page, setPage] = useState(1);
	const [revision, setRevision] = useState(0);
	const [filter, setFilter] = useState<MistakesFilter>("unresolved");
	const [data, setData] = useState<MistakesListData>();
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState("");

	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [startingPractice, setStartingPractice] = useState(false);
	const [startError, setStartError] = useState("");
	const [activeSession, setActiveSession] = useState<PracticeSession | null>(null);
	const [practiceEntryIds, setPracticeEntryIds] = useState<string[]>([]);
	const [knownWords, setKnownWords] = useState<Map<string, StudyWord>>(() => new Map());
	const [preview, setPreview] = useState<LibraryEntry>();

	const startAbort = useRef<AbortController | null>(null);
	const headingRef = useRef<HTMLHeadingElement>(null);
	const selectionHeadingRef = useRef<HTMLHeadingElement>(null);


	// biome-ignore lint/correctness/useExhaustiveDependencies: revision explicitly triggers reload.
	useEffect(() => {
		const controller = new AbortController();
		setLoading(true);
		setLoadError("");
		void fetchLearningMistakes(
			request,
			{ page, pageSize: MISTAKES_DEFAULT_PAGE_SIZE },
			controller.signal,
		)
			.then((res) => {
				if (controller.signal.aborted) return;
				setData(res);
				setKnownWords((prev) => {
					const next = new Map(prev);
					for (const item of res.items) {
						next.set(item.entryId, toStudyWord(item));
					}
					return next;
				});
				if (res.pagination.totalPages > 0 && page > res.pagination.totalPages) {
					setPage(res.pagination.totalPages);
				}
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				setLoadError(
					mapMistakesError(error, t("mkLoadFailed"), copy),
				);
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [page, request, revision, copy, t]);

	useEffect(() => () => startAbort.current?.abort(), []);

	const visibleItems = useMemo(
		() => (data ? filterMistakeItems(data.items, filter) : []),
		[data, filter],
	);

	const canStartPractice =
		selectedIds.length > 0 || (data !== undefined && data.counts.unresolved > 0);

	async function handleStartPractice() {
		if (startAbort.current || !canStartPractice) return;
		const controller = new AbortController();
		startAbort.current = controller;
		setStartingPractice(true);
		setStartError("");
		const payload = buildMistakesPracticePayload(selectedIds, MISTAKES_DEFAULT_PRACTICE_LIMIT);
		try {
			const session = await startMistakesPractice(request, payload, controller.signal);
			if (!controller.signal.aborted) {
				setPracticeEntryIds(payload.entryIds ?? []);
				setActiveSession(session);
			}
		} catch (error: unknown) {
			if (!controller.signal.aborted) {
				setStartError(
					mapMistakesError(error, t("mkStartFailed"), copy),
				);
			}
		} finally {
			if (!controller.signal.aborted) {
				startAbort.current = null;
				setStartingPractice(false);
			}
		}
	}

	const restartMistakesPractice = useCallback(
		(signal: AbortSignal) => {
			const payload = buildMistakesPracticePayload(
				practiceEntryIds,
				MISTAKES_DEFAULT_PRACTICE_LIMIT,
			);
			return startMistakesPractice(request, payload, signal);
		},
		[practiceEntryIds, request],
	);

	const exitPractice = useCallback(() => {
		setActiveSession(null);
		setSelectedIds([]);
		setRevision((v) => v + 1);
	}, []);

	if (activeSession) {
		return (
			<div className="app-learning-hub mistakes-page mistakes-practice-shell" data-testid="mistakes-practice-view">
				<AppHeaderContent title={t("mkPracticeTitle")} />
				<h1 className="sr-only">{t("mkPracticeTitle")}</h1>
				<div className="mistakes-topbar">
					<Button type="button" variant="ghost" onClick={exitPractice}>
						<ArrowLeft size={18} aria-hidden="true" />
						{t("mkBackNotebook")}
					</Button>
				</div>
				<VideoPractice
					key={activeSession.sessionId}
					topicId="mistakes"
					storageScope="mistakes"
					accountId={accountId}
					page={1}
					pages={1}
					wordLookup={knownWords}
					initialSession={activeSession}
					startSession={restartMistakesPractice}
					skipSentenceStage
					labels={{
						back: t("mkBackNotebook"),
						done: t("mkDoneBack"),
						unavailableMessage: t("mkPracticeUnavailable"),
						note: t("mkPracticeNote"),
					}}
					request={request}
					back={exitPractice}
					skip={exitPractice}
					done={exitPractice}
					onUnavailable={() => {
						// Handled inside VideoPractice unavailable view.
					}}
					onCompleted={() => {
						// Fresh status is loaded when returning to the notebook.
					}}
				/>
			</div>
		);
	}

	const totalPages = Math.max(1, data?.pagination.totalPages ?? 1);
	const selectableOnPage = visibleItems.map((item) => item.entryId);
	const allVisibleSelected =
		selectableOnPage.length > 0 &&
		selectableOnPage.every((id) => selectedIds.includes(id));

	function handleToggleSelectPage() {
		if (allVisibleSelected) {
			setSelectedIds((prev) => prev.filter((id) => !selectableOnPage.includes(id)));
			return;
		}
		setSelectedIds((prev) => {
			const next = [...prev];
			for (const id of selectableOnPage) {
				if (next.length >= MISTAKES_MAX_PRACTICE_LIMIT) break;
				if (!next.includes(id)) next.push(id);
			}
			return next;
		});
	}

	return (
		<div className="app-learning-hub mistakes-page" data-testid="mistakes-notebook-page">
			<LearningRefresh
				title={t("mkTitle")}
				refresh={() => setRevision((v) => v + 1)}
				busy={loading || startingPractice}
				toolbar={false}
			/>

			<div className="mistakes-topbar">
				<AppLink href={learningInsightsRoute.next} className="review-back-link">
					<ArrowLeft size={18} aria-hidden="true" />
					{t("mkBackProgress")}
				</AppLink>
				<div className="mistakes-topbar-actions">
					<Button variant="outline" size="sm" asChild>
						<AppLink href={todayReviewRoute.next}>
							<RotateCcw size={15} aria-hidden="true" />
							{t("reviewToday")}
						</AppLink>
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={loading || startingPractice}
						onClick={() => setRevision((v) => v + 1)}
						data-testid="mistakes-refresh-btn"
					>
						<RefreshCw size={15} aria-hidden="true" />
						{t("refresh")}
					</Button>
				</div>
			</div>

			<section className="mistakes-hero" aria-labelledby="mistakes-heading">
				<div className="mistakes-hero-head">
					<div className="mistakes-hero-copy">
						<h1 id="mistakes-heading" ref={headingRef} tabIndex={-1}>
							{t("mkTitle")}
						</h1>
						<p>
							{t("mkIntro", { days: data?.windowDays ?? 90 })}
						</p>
					</div>
				</div>
				{data && (
					<div className="mistakes-counts-row" data-testid="mistakes-counts">
						<span className="mistakes-count-pill" data-tone="warn">
							{t("mkCountUnresolved", { count: data.counts.unresolved })}
						</span>
						<span className="mistakes-count-pill" data-tone="done">
							{t("mkCountResolved", { count: data.counts.resolved })}
						</span>
						<span className="mistakes-count-pill">
							{t("mkCountTotal", { count: data.counts.total })}
						</span>
					</div>
				)}
			</section>

			{data && data.counts.total > 0 && (
				<div className="mistakes-toolbar">
					<fieldset className="mistakes-filters" aria-label={t("mkFilterAria")}>
						<button
							type="button"
							className="mistakes-filter-btn"
							aria-pressed={filter === "unresolved"}
							data-testid="mistakes-filter-unresolved"
							onClick={() => {
								setFilter("unresolved");
								if (page !== 1) setPage(1);
							}}
						>
							{t("mkFilterUnresolved")}
							{` (${data.counts.unresolved})`}
						</button>
						<button
							type="button"
							className="mistakes-filter-btn"
							aria-pressed={filter === "all"}
							data-testid="mistakes-filter-all"
							onClick={() => setFilter("all")}
						>
							{t("mkFilterAll")}
							{` (${data.counts.total})`}
						</button>
					</fieldset>

					<div className="mistakes-practice-controls">
						{visibleItems.length > 0 && (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={startingPractice}
								onClick={handleToggleSelectPage}
							>
								{allVisibleSelected ? t("mkUnselectPage") : t("mkSelectPage")}
							</Button>
						)}
						{selectedIds.length > 0 && (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={startingPractice}
								onClick={() => setSelectedIds([])}
							>
								{t("mkUnselect", { count: selectedIds.length })}
							</Button>
						)}
						<Button
							type="button"
							className="mistakes-practice-btn"
							disabled={startingPractice || loading || !canStartPractice}
							onClick={() => void handleStartPractice()}
							data-testid="mistakes-practice-btn"
						>
							<Play size={16} aria-hidden="true" />
							{startingPractice
								? t("mkCreating")
								: selectedIds.length > 0
									? t("mkPracticeSelected", { count: selectedIds.length })
									: t("mkPractice")}
						</Button>
					</div>
				</div>
			)}

			{selectedIds.length > 0 && (
				<p className="mistakes-selection-hint" role="status">
					{t("mkSelectionHint", { count: selectedIds.length, max: MISTAKES_MAX_PRACTICE_LIMIT })}
				</p>
			)}
			{selectedIds.length > 0 && (
				<section className="mistakes-selection" aria-labelledby="mistakes-selection-heading">
					<h2 id="mistakes-selection-heading" ref={selectionHeadingRef} tabIndex={-1}>
						{t("mkSelectedHeading", { count: selectedIds.length })}
					</h2>
					<ul className="mistakes-selected-list" data-testid="mistakes-selected-list">
						{selectedIds.map((id) => {
							const word = knownWords.get(id);
							return (
								<li key={id} data-entry-id={id}>
									<span className="mistakes-selected-word">
										<strong>{word?.word ?? id}</strong>
										<span>{word?.categoryName || t("mkDefaultTopic")}</span>
									</span>
									<Button
										type="button"
										variant="outline"
										size="sm"
										disabled={startingPractice}
										aria-label={t("mkRemoveSelectedAria", {
											word: word?.word ?? id,
											topic: word?.categoryName || t("mkDefaultTopic"),
										})}
										onClick={() => {
											setSelectedIds((prev) => prev.filter((selected) => selected !== id));
											requestAnimationFrame(() => (selectionHeadingRef.current ?? headingRef.current)?.focus());
										}}
									>
										{t("mkRemoveSelected")}
									</Button>
								</li>
							);
						})}
					</ul>
				</section>
			)}

			{startError && (
				<div className="review-alert" role="alert" data-testid="mistakes-start-error">
					<p>{startError}</p>
					<div className="review-alert-actions">
						<Button
							type="button"
							variant="outline"
							disabled={loading || startingPractice}
							onClick={() => {
								setStartError("");
								setRevision((v) => v + 1);
							}}
						>
							{t("mkReload")}
						</Button>
					</div>
				</div>
			)}

			{loading && !data && (
				<div className="review-skeleton-grid" role="status" aria-label={t("mkLoadingAria")}>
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

			{!loading && !loadError && data && data.counts.total === 0 && (
				<section className="review-empty-card" role="status" data-testid="mistakes-empty">
					<span className="mistakes-empty-icon" aria-hidden="true">
						<CheckCircle2 size={26} />
					</span>
					<h2>{t("mkEmptyTitle")}</h2>
					<p>
						{t("mkEmptyBody", { days: data.windowDays })}
					</p>
					<div className="review-empty-actions">
						<Button asChild>
							<AppLink href={todayReviewRoute.next}>
								<RotateCcw size={16} aria-hidden="true" />
								{t("mkOpenToday")}
							</AppLink>
						</Button>
						<Button variant="outline" asChild>
							<AppLink href="/app/tu-dien">
								<BookOpen size={16} aria-hidden="true" />
								{t("rhExploreTopics")}
							</AppLink>
						</Button>
					</div>
				</section>
			)}

			{!loading && !loadError && data && data.counts.total > 0 && visibleItems.length === 0 && (
				<section className="review-empty-card" role="status" data-testid="mistakes-filter-empty">
					<span className="mistakes-empty-icon" aria-hidden="true">
						<CheckCircle2 size={24} />
					</span>
					<h2>
						{data.counts.unresolved === 0 ? t("mkAllResolvedTitle") : t("mkNoneOnPageTitle")}
					</h2>
					<p>
						{data.counts.unresolved === 0 ? t("mkAllResolvedBody") : t("mkNoneOnPageBody")}
					</p>
					<div className="review-empty-actions">
						{data.counts.unresolved > 0 && page > 1 && (
							<Button type="button" onClick={() => setPage(1)}>
								{t("mkToPage1")}
							</Button>
						)}
						<Button type="button" variant="outline" onClick={() => setFilter("all")}>
							{t("mkViewAll", { count: data.counts.total })}
						</Button>
					</div>
				</section>
			)}

			{!loading && !loadError && data && visibleItems.length > 0 && (
				<>
					{copy.locale === "en" && <VslDisclaimer locale="en" variant="app" />}
					<div className="mistakes-list" data-testid="mistakes-list">
						{visibleItems.map((item) => {
							const checked = selectedIds.includes(item.entryId);
							const selectionDisabled =
								!checked && selectedIds.length >= MISTAKES_MAX_PRACTICE_LIMIT;
							return (
								<article
									key={item.entryId}
									className="mistakes-card"
									data-selected={checked ? "true" : "false"}
									data-testid="mistake-item"
								>
									<label className="mistakes-check-label">
										<input
											type="checkbox"
											checked={checked}
											disabled={startingPractice || selectionDisabled}
											aria-label={t("mkSelectWordAria", { word: item.word })}
											onChange={() =>
												setSelectedIds((prev) =>
													toggleMistakeSelection(prev, item.entryId),
												)
											}
										/>
									</label>

									<div className="mistakes-card-body">
										<div className="mistakes-card-head">
											<div className="mistakes-word-block">
												<h2 lang="vi">{item.word}</h2>
												<ReviewWordMeaning meaning={item.meaningEn} />
												<span className="mistakes-topic-name" lang={item.topicName ? "vi" : undefined}>
													{item.topicName || t("mkDefaultTopic")}
												</span>
											</div>
											<span
												className="mistakes-status-chip"
												data-resolved={item.resolved ? "true" : "false"}
												data-testid="mistake-resolved-chip"
											>
												{item.resolved ? t("mkResolved") : t("mkNeedsPractice")}
											</span>
										</div>

										<div className="mistakes-meta-row">
											<span>
												{t.rich("mkMissLine", { misses: item.misses, attempts: item.attempts, rate: item.missRate, strong: strongTag })}
											</span>
											<span>
												{t.rich("mkLastWrong", { date: formatMistakeDate(item.lastWrongAt, undefined, copy), strong: strongTag })}
											</span>
										</div>

										<div className="mistakes-card-actions">
											{!item.mediaUnavailable &&
												(item.videoPath || item.posterPath || item.imagePaths.length > 0) && (
													<Button
														type="button"
														variant="ghost"
														size="sm"
														onClick={() => setPreview(toLibraryEntry(item))}
													>
														<Eye size={15} aria-hidden="true" />
														{t("insViewSign")}
													</Button>
												)}
											<Button variant="ghost" size="sm" asChild>
												<AppLink href={topicHref(item.topicId, true)}>{t("insOpenTopic")}</AppLink>
											</Button>
											<Button variant="ghost" size="sm" asChild>
												<AppLink href={learningHistoryHref(item.entryId)}>{t("wordHistory")}</AppLink>
											</Button>
										</div>
									</div>
								</article>
							);
						})}
					</div>

					{shouldShowMistakesPager(data.pagination) && (
						<>
							<LearningPager
								page={data.pagination.page}
								pages={totalPages}
								busy={loading || startingPractice}
								change={setPage}
							/>
							<p className="hub-pagination-total">
								{t("mkPageTotal", { page: data.pagination.page, pages: totalPages, total: data.pagination.total, days: data.windowDays })}
							</p>
						</>
					)}
				</>
			)}

			<SentenceMistakes key={accountId} revision={revision} />
			<WordPreview word={preview} close={() => setPreview(undefined)} />
		</div>
	);
}
