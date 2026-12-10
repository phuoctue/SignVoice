"use client";

import { useAdminCopy } from "../../../../../lib/i18n/admin-client";

import {
	ArrowDown,
	ArrowUp,
	ArrowUpDown,
	ChevronLeft,
	ChevronRight,
	Download,
	LoaderCircle,
	RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ListSkeleton } from "../../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import {
	type AdminHardWordsPage,
	type AdminLearningExportType,
	type AdminTopicFunnel,
	analyticsToastOptions,
	buildFunnelStageBars,
	formatCameraReasonLabel,
	formatRatePercent,
	HARD_WORDS_DEFAULT_PAGE_SIZE,
	type HardWordsSortKey,
	type SortDirection,
	sortHardWords,
} from "../../../../../lib/learning-admin-analytics";
import { notify } from "../../../../../lib/notify";
import { AdminBadge, AdminSection } from "../admin-ui";
import type { LearningAdminClient } from "./learning-admin-api";
import {
	formatNumber,
	type LearningAdminTopic,
	mapLearningAdminError,
} from "./learning-admin-data";

const EXPORT_ACTIONS: ReadonlyArray<{
	type: AdminLearningExportType;
	label: string;
	shortLabel: string;
}> = [
	{ type: "funnel", label: "Xuất CSV phễu học tập", shortLabel: "Phễu học tập" },
	{ type: "hard-words", label: "Xuất CSV từ khó", shortLabel: "Từ khó" },
	{ type: "learners", label: "Xuất CSV học viên", shortLabel: "Học viên" },
];

function triggerCsvDownload(text: string, filename: string) {
	const hasBom = text.startsWith("\uFEFF");
	const blob = new Blob(hasBom ? [text] : ["\uFEFF", text], {
		type: "text/csv;charset=utf-8",
	});
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	anchor.rel = "noopener";
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showAnalyticsToast(tone: "success" | "error", message: string) {
	const { role, ...options } = analyticsToastOptions(tone);
	notify(tone, "", {
		...options,
		description: <span role={role}>{message}</span>,
	});
}

function SortIcon({
	active,
	direction,
}: {
	active: boolean;
	direction: SortDirection;
}) {
	if (!active) return <ArrowUpDown size={14} aria-hidden="true" />;
	return direction === "asc" ? (
		<ArrowUp size={14} aria-hidden="true" />
	) : (
		<ArrowDown size={14} aria-hidden="true" />
	);
}

export function AnalyticsTab({
	client,
	refreshSignal,
}: {
	client: LearningAdminClient;
	refreshSignal: number;
}) {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const funnelTopicSelectId = useId();
	const hardWordsTopicSelectId = useId();
	const mobileSortSelectId = useId();

	// Topics catalog for picker
	const [topics, setTopics] = useState<LearningAdminTopic[]>([]);
	const [topicsLoading, setTopicsLoading] = useState(true);
	const [topicsError, setTopicsError] = useState<string | null>(null);

	// Funnel state
	const [selectedFunnelTopicId, setSelectedFunnelTopicId] = useState("");
	const [funnel, setFunnel] = useState<AdminTopicFunnel | null>(null);
	const [funnelLoading, setFunnelLoading] = useState(false);
	const [funnelError, setFunnelError] = useState<string | null>(null);

	// Hard words state
	const [hardWordsTopicId, setHardWordsTopicId] = useState("");
	const [hardWordsPage, setHardWordsPage] = useState(1);
	const [hardWordsData, setHardWordsData] = useState<AdminHardWordsPage | null>(null);
	const [hardWordsLoading, setHardWordsLoading] = useState(true);
	const [hardWordsError, setHardWordsError] = useState<string | null>(null);
	const [sortKey, setSortKey] = useState<HardWordsSortKey>("wrongRate");
	const [sortDir, setSortDir] = useState<SortDirection>("desc");

	// Export state
	const [exportingType, setExportingType] = useState<AdminLearningExportType | null>(null);

	const topicsAbortRef = useRef<AbortController | null>(null);
	const funnelAbortRef = useRef<AbortController | null>(null);
	const hardWordsAbortRef = useRef<AbortController | null>(null);
	const exportAbortRef = useRef<AbortController | null>(null);

	const loadTopics = useCallback(async () => {
		topicsAbortRef.current?.abort();
		const controller = new AbortController();
		topicsAbortRef.current = controller;
		setTopicsLoading(true);
		setTopicsError(null);
		try {
			const page = await client.listTopics({ page: 1, limit: 50 }, controller.signal);
			if (controller.signal.aborted) return;
			setTopics(page.items);
			setSelectedFunnelTopicId((prev) => {
				if (prev && page.items.some((item) => item.id === prev)) return prev;
				return page.items[0]?.id ?? "";
			});
		} catch (err) {
			if (!controller.signal.aborted) {
				setTopicsError(
					mapLearningAdminError(
						err,
						adminT("couldnTLoadTopicsForAnalysis"),
					),
				);
			}
		} finally {
			if (!controller.signal.aborted) setTopicsLoading(false);
		}
	}, [client, adminT]);

	const loadFunnel = useCallback(
		async (topicId: string) => {
			if (!topicId) {
				setFunnel(null);
				setFunnelError(null);
				setFunnelLoading(false);
				return;
			}
			funnelAbortRef.current?.abort();
			const controller = new AbortController();
			funnelAbortRef.current = controller;
			setFunnelLoading(true);
			setFunnelError(null);
			try {
				const result = await client.getTopicFunnel(topicId, controller.signal);
				if (!controller.signal.aborted) {
					setFunnel(result);
				}
			} catch (err) {
				if (!controller.signal.aborted) {
					setFunnelError(
						mapLearningAdminError(
							err,
							adminT("couldnTLoadThisTopicSProgressFunnel"),
						),
					);
				}
			} finally {
				if (!controller.signal.aborted) setFunnelLoading(false);
			}
		},
		[client, adminT],
	);

	const loadHardWords = useCallback(async () => {
		hardWordsAbortRef.current?.abort();
		const controller = new AbortController();
		hardWordsAbortRef.current = controller;
		setHardWordsLoading(true);
		setHardWordsError(null);
		try {
			const result = await client.listHardWords(
				{
					...(hardWordsTopicId ? { topicId: hardWordsTopicId } : {}),
					page: hardWordsPage,
					pageSize: HARD_WORDS_DEFAULT_PAGE_SIZE,
				},
				controller.signal,
			);
			if (!controller.signal.aborted) {
				setHardWordsData(result);
			}
		} catch (err) {
			if (!controller.signal.aborted) {
				setHardWordsError(
					mapLearningAdminError(
						err,
						adminT("couldnTLoadDifficultWordsTryAgain"),
					),
				);
			}
		} finally {
			if (!controller.signal.aborted) setHardWordsLoading(false);
		}
	}, [client, hardWordsPage, hardWordsTopicId, adminT]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshSignal explicitly reloads tab data.
	useEffect(() => {
		void loadTopics();
		return () => topicsAbortRef.current?.abort();
	}, [loadTopics, refreshSignal]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshSignal explicitly reloads funnel data.
	useEffect(() => {
		if (!selectedFunnelTopicId) return;
		void loadFunnel(selectedFunnelTopicId);
		return () => funnelAbortRef.current?.abort();
	}, [loadFunnel, selectedFunnelTopicId, refreshSignal]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshSignal explicitly reloads hard words.
	useEffect(() => {
		void loadHardWords();
		return () => hardWordsAbortRef.current?.abort();
	}, [loadHardWords, refreshSignal]);

	useEffect(() => () => exportAbortRef.current?.abort(), []);

	async function handleExport(type: AdminLearningExportType, shortLabel: string) {
		if (exportingType) return;
		exportAbortRef.current?.abort();
		const controller = new AbortController();
		exportAbortRef.current = controller;
		setExportingType(type);
		try {
			const { text, filename } = await client.exportCsv(type, controller.signal);
			if (controller.signal.aborted) return;
			triggerCsvDownload(text, filename);
			showAnalyticsToast("success", adminT("exportedValueCsvValue", { v0: String(shortLabel.toLowerCase()), v1: String(filename) }));
		} catch (err) {
			if (!controller.signal.aborted) {
				const message = mapLearningAdminError(
					err,
					adminT("couldnTExportValueCsvTryAgain", { v0: String(shortLabel.toLowerCase()) }),
				);
				showAnalyticsToast("error", message);
			}
		} finally {
			if (exportAbortRef.current === controller) {
				exportAbortRef.current = null;
			}
			if (!controller.signal.aborted) {
				setExportingType(null);
			}
		}
	}

	function handleToggleSort(column: HardWordsSortKey) {
		if (sortKey === column) {
			setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
		} else {
			setSortKey(column);
			setSortDir("desc");
		}
	}

	const funnelStages = useMemo(
		() => (funnel ? buildFunnelStageBars(funnel) : []),
		[funnel],
	);

	const sortedHardWords = useMemo(
		() => (hardWordsData ? sortHardWords(hardWordsData.items, sortKey, sortDir) : []),
		[hardWordsData, sortKey, sortDir],
	);

	const totalHardWords = hardWordsData?.pagination.total ?? 0;
	const totalHardWordPages = Math.max(1, hardWordsData?.pagination.totalPages ?? 1);
	const pageSize = hardWordsData?.pagination.pageSize ?? HARD_WORDS_DEFAULT_PAGE_SIZE;
	const rangeStart = totalHardWords === 0 ? 0 : (hardWordsPage - 1) * pageSize + 1;
	const rangeEnd = Math.min(totalHardWords, hardWordsPage * pageSize);

	return (
		<div className="la-analytics-stack" data-testid="learning-analytics-tab">
			{/* CSV Export bar */}
			<div data-testid="analytics-export-section">
				<AdminSection
					title={adminT("exportCsvReport")}
					description={adminT("downloadCurrentAnalyticsAsUtf8CsvReal")}
				>
					<div className="la-export-actions">
						{EXPORT_ACTIONS.map((item) => {
							const busy = exportingType === item.type;
							return (
								<button
									key={item.type}
									type="button"
									className="qt-btn qt-btn-outline la-export-btn"
									disabled={exportingType !== null}
									onClick={() => void handleExport(item.type, item.shortLabel)}
									data-testid={`analytics-export-${item.type}`}
								>
									{busy ? (
										<LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
									) : (
										<Download size={16} aria-hidden="true" />
									)}
									<span>{adminLabel(busy ? "Đang xuất…" : item.label)}</span>
								</button>
							);
						})}
					</div>
				</AdminSection>
			</div>

			{/* Topic Funnel Section */}
			<div data-testid="analytics-funnel-section">
				<AdminSection
					title={adminT("topicProgressFunnel")}
					description={adminT("currentSnapshotOfRealLearnersEnrolledInA")}
				>
					<div className="la-analytics-picker">
						<label htmlFor={funnelTopicSelectId} className="la-picker-label">
							{adminT("selectTopic")}</label>
						<select
							id={funnelTopicSelectId}
							className="la-select"
							value={selectedFunnelTopicId}
							disabled={topicsLoading || topics.length === 0}
							onChange={(event) => setSelectedFunnelTopicId(event.currentTarget.value)}
							data-testid="analytics-funnel-topic-select"
						>
							{topics.length === 0 ? (
								<option value="">
									{topicsLoading ? adminT("loadingTopics") : adminT("noTopicsYet")}
								</option>
							) : (
								topics.map((topic) => (
									<option key={topic.id} value={topic.id}>
										<span lang="vi">{topic.title}</span> ({topic.wordCount} {" "}{adminT("words")}</option>
								))
							)}
						</select>
					</div>
				{topicsError && !topicsLoading && (
					<div className="qt-error-card" data-testid="analytics-topics-error">
						<div className="qt-error-msg" role="alert">
							<MaterialIcon name="info_outline" className="size-5 shrink-0" />
							<span>{topicsError}</span>
						</div>
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							onClick={() => void loadTopics()}
						>
							<RefreshCw size={15} aria-hidden="true" />
							<span>{adminT("tryAgain")}</span>
						</button>
					</div>
				)}

				{!topicsError && (topicsLoading || (funnelLoading && !funnel)) && (
					<ListSkeleton variant="rows" count={4} label={adminT("loadingLearningFunnel")} />
				)}

				{!topicsError && !topicsLoading && topics.length === 0 && (
					<div className="qt-empty" role="status" data-testid="analytics-funnel-no-topics">
						<p>{adminT("noTopicsAvailableForTheLearningFunnel")}</p>
					</div>
				)}

				{funnelError && !funnelLoading && (
					<div className="qt-error-card" data-testid="analytics-funnel-error">
						<div className="qt-error-msg" role="alert">
							<MaterialIcon name="info_outline" className="size-5 shrink-0" />
							<span>{funnelError}</span>
						</div>
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							onClick={() => void loadFunnel(selectedFunnelTopicId)}
						>
							<RefreshCw size={15} aria-hidden="true" />
							<span>{adminT("tryAgain")}</span>
						</button>
					</div>
				)}

				{!funnelLoading && !funnelError && funnel && (
					<div className="la-funnel-body" data-testid="analytics-funnel-chart">
						<div className="la-funnel-meta">
							<strong>{funnel.topicTitle}</strong>
							<AdminBadge variant="neutral">
								{formatNumber(funnel.wordCount)} {" "}{adminT("publishedWords")}</AdminBadge>
							<AdminBadge variant="blue">
								{formatNumber(funnel.enrolled)} {" "}{adminT("enrolledLearners")}</AdminBadge>
						</div>

						{funnel.enrolled === 0 ? (
							<div className="qt-empty" role="status" data-testid="analytics-funnel-empty">
								<p>{adminT("noRealLearnersHaveEnrolledInThisTopic")}</p>
							</div>
						) : (
							<>
								<ol className="la-funnel-stages" aria-label={adminT("learningFunnelForValue", { v0: String(funnel.topicTitle) })}>
									{funnelStages.map((stage) => {
										const svgSummary = adminT("valueValueLearnersValueOfEnrolledLearners", { v0: String(adminLabel(stage.label)), v1: String(formatNumber(stage.count)), v2: String(stage.cohortPercent) });
										return (
											<li
												key={stage.key}
												className="la-funnel-stage"
												data-testid={`funnel-stage-${stage.key}`}
											>
												{stage.dropOffFromPrev && (
													<div className="la-funnel-dropoff">
														<span>
															{adminT("dropOffFromPreviousStage")}{" "}
															<strong>
																-{formatNumber(stage.dropOffFromPrev.count)} {" "}{adminT("learners617")}{formatRatePercent(stage.dropOffFromPrev.rate)})
															</strong>
														</span>
													</div>
												)}
												<div className="la-funnel-row">
													<div className="la-funnel-row-head">
														<span className="la-funnel-label">{adminLabel(stage.label)}</span>
														<span className="la-funnel-numbers">
															<strong>{formatNumber(stage.count)}</strong>
															<span>({stage.cohortPercent}%)</span>
														</span>
													</div>
													<svg
														className="la-funnel-svg"
														viewBox="0 0 100 12"
														preserveAspectRatio="none"
														role="img"
														aria-label={svgSummary}
													>
														<rect
															className="la-funnel-svg-track"
															x="0"
															y="0"
															width="100"
															height="12"
															rx="6"
														/>
														{stage.barPercent > 0 && (
															<rect
																className={`la-funnel-svg-fill la-funnel-fill-${stage.key}`}
																x="0"
																y="0"
																width={stage.barPercent}
																height="12"
																rx="6"
															/>
														)}
													</svg>
												</div>
											</li>
										);
									})}
								</ol>

								<p className="sr-only">
									{adminT("topicFunnelSummary")}{" "}{funnel.topicTitle}{adminT("enrolled")}{" "}{funnel.enrolled}{adminT("started")}{" "}
									{funnel.started} {" "}{adminT("dropOff")}{" "}{funnel.dropOff.enrolledToStarted.count},{" "}
									{formatRatePercent(funnel.dropOff.enrolledToStarted.rate)}{adminT("remembered")}{" "}
									{funnel.remembered} {" "}{adminT("dropOff")}{" "}{funnel.dropOff.startedToRemembered.count},{" "}
									{formatRatePercent(funnel.dropOff.startedToRemembered.rate)}{adminT("completed")}{" "}
									{funnel.completed} {" "}{adminT("dropOff")}{" "}{funnel.dropOff.rememberedToCompleted.count},{" "}
									{formatRatePercent(funnel.dropOff.rememberedToCompleted.rate)}).
								</p>
							</>
						)}
					</div>
				)}
				</AdminSection>
			</div>

			{/* Hard Words Section */}
			<div data-testid="analytics-hard-words-section">
				<AdminSection
					title={adminT("difficultWords624")}
					description={adminT("publishedWordsWithHighAnswerErrorOrCamera")}
				>
					<div className="la-hardwords-controls">
						<div className="la-analytics-picker">
							<label htmlFor={hardWordsTopicSelectId} className="la-picker-label">
								{adminT("filterByTopic")}</label>
							<select
								id={hardWordsTopicSelectId}
								className="la-select"
								value={hardWordsTopicId}
								disabled={topicsLoading}
								onChange={(event) => {
									setHardWordsTopicId(event.currentTarget.value);
									setHardWordsPage(1);
								}}
								data-testid="analytics-hard-words-topic-filter"
							>
								<option value="">{adminT("allTopics")}</option>
								{topics.map((topic) => (
									<option key={topic.id} value={topic.id}>
										<span lang="vi">{topic.title}</span>
									</option>
								))}
							</select>
						</div>

						<div className="la-analytics-picker la-mobile-sort">
							<label htmlFor={mobileSortSelectId} className="la-picker-label">
								{adminT("sort")}</label>
							<select
								id={mobileSortSelectId}
								className="la-select"
								value={`${sortKey}:${sortDir}`}
								onChange={(event) => {
									const [nextKey, nextDir] = event.currentTarget.value.split(":") as [
										HardWordsSortKey,
										SortDirection,
									];
									setSortKey(nextKey);
									setSortDir(nextDir);
								}}
							>
								<option value="wrongRate:desc">{adminT("highestErrorRate")}</option>
								<option value="wrongRate:asc">{adminT("lowestErrorRate")}</option>
								<option value="cameraFailureRate:desc">{adminT("highestCameraFailureRate")}</option>
								<option value="cameraFailureRate:asc">{adminT("lowestCameraFailureRate")}</option>
								<option value="wrong:desc">{adminT("mostIncorrectAttempts")}</option>
							</select>
						</div>
					</div>
				{hardWordsLoading && !hardWordsData && (
					<ListSkeleton variant="rows" count={5} label={adminT("loadingDifficultWords")} />
				)}

				{hardWordsError && !hardWordsLoading && (
					<div className="qt-error-card" data-testid="analytics-hard-words-error">
						<div className="qt-error-msg" role="alert">
							<MaterialIcon name="info_outline" className="size-5 shrink-0" />
							<span>{hardWordsError}</span>
						</div>
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							onClick={() => void loadHardWords()}
						>
							<RefreshCw size={15} aria-hidden="true" />
							<span>{adminT("tryAgain")}</span>
						</button>
					</div>
				)}

				{!hardWordsLoading && !hardWordsError && hardWordsData && sortedHardWords.length === 0 && (
					<div className="qt-empty" role="status" data-testid="analytics-hard-words-empty">
						<p>{adminT("noDifficultWordsMatchTheCurrentFilters633")}</p>
					</div>
				)}

				{!hardWordsError && hardWordsData && sortedHardWords.length > 0 && (
					<>
						{/* Desktop table */}
						<div className="la-desktop-only">
							<div className="qt-table-wrap">
								<table className="qt-table" data-testid="analytics-hard-words-table">
									<thead>
										<tr>
											<th scope="col">{adminT("signWord")}</th>
											<th scope="col">{adminT("topic")}</th>
											<th
												scope="col"
												className="qt-col-right"
												aria-sort={
													sortKey === "wrongRate"
														? sortDir === "asc"
															? "ascending"
															: "descending"
														: "none"
												}
											>
												<button
													type="button"
													className="la-sort-btn"
													onClick={() => handleToggleSort("wrongRate")}
													data-testid="sort-wrong-rate"
												>
													<span>{adminT("errorRate")}</span>
													<SortIcon active={sortKey === "wrongRate"} direction={sortDir} />
												</button>
											</th>
											<th
												scope="col"
												className="qt-col-right"
												aria-sort={
													sortKey === "cameraFailureRate"
														? sortDir === "asc"
															? "ascending"
															: "descending"
														: "none"
												}
											>
												<button
													type="button"
													className="la-sort-btn"
													onClick={() => handleToggleSort("cameraFailureRate")}
													data-testid="sort-camera-failure-rate"
												>
													<span>{adminT("cameraFailures")}</span>
													<SortIcon
														active={sortKey === "cameraFailureRate"}
														direction={sortDir}
													/>
												</button>
											</th>
											<th scope="col">{adminT("topCameraFailureReason")}</th>
										</tr>
									</thead>
									<tbody>
										{sortedHardWords.map((item) => (
											<tr key={item.entryId} data-testid="hard-word-row">
												<td>
													<strong className="la-topic-name"><span lang="vi">{item.word}</span></strong>
												</td>
												<td className="qt-cell-muted">{item.topicTitle}</td>
												<td className="qt-col-right la-num-cell">
													<div>{formatRatePercent(item.wrongRate)}</div>
													<div className="la-cell-sub">
														{formatNumber(item.wrong)}/{formatNumber(item.attempts)} {" "}{adminT("attempts")}</div>
												</td>
												<td className="qt-col-right la-num-cell">
													<div>{formatRatePercent(item.cameraFailureRate)}</div>
													<div className="la-cell-sub">
														{formatNumber(item.cameraFailures)}/{formatNumber(item.cameraAttempts)} {" "}{adminT("attempts")}</div>
												</td>
												<td>
													{item.topCameraReasons.length > 0 ? (
														<div className="la-reason-chips">
															{item.topCameraReasons.map((reason) => (
																<span
																	key={reason.reason}
																	className="la-reason-chip"
																	title={`${reason.reason}: ${reason.count}`}
																>
																	{adminLabel(formatCameraReasonLabel(reason.reason))} · {formatNumber(reason.count)}
																</span>
															))}
														</div>
													) : (
														<span className="qt-cell-muted">—</span>
													)}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</div>

						{/* Mobile cards (360px-safe) */}
						<div className="la-mobile-only" data-testid="analytics-hard-words-cards">
							{sortedHardWords.map((item) => (
								<article key={item.entryId} className="la-card">
									<div className="la-card-head">
										<div className="la-learner-text">
											<h3 className="la-topic-name m-0"><span lang="vi">{item.word}</span></h3>
											<span className="la-learner-email">{item.topicTitle}</span>
										</div>
									</div>

									<div className="la-card-metrics la-card-metrics-2">
										<div className="la-metric-item">
											<span className="la-metric-label">{adminT("errorRate")}</span>
											<span className="la-metric-value">
												{formatRatePercent(item.wrongRate)} ({formatNumber(item.wrong)}/{formatNumber(item.attempts)})
											</span>
										</div>
										<div className="la-metric-item">
											<span className="la-metric-label">{adminT("cameraFailures")}</span>
											<span className="la-metric-value">
												{formatRatePercent(item.cameraFailureRate)} ({formatNumber(item.cameraFailures)}/{formatNumber(item.cameraAttempts)})
											</span>
										</div>
									</div>

									{item.topCameraReasons.length > 0 && (
										<ul className="la-reason-chips" aria-label={adminT("topCameraFailureReason")}>
											{item.topCameraReasons.map((reason) => (
												<li key={reason.reason} className="la-reason-chip">
													{adminLabel(formatCameraReasonLabel(reason.reason))} · {formatNumber(reason.count)}
												</li>
											))}
										</ul>
									)}
								</article>
							))}
						</div>

						<div className="qt-pager" data-testid="analytics-hard-words-pager">
							<span className="qt-pager-info">
								{adminT("showing")}{" "}{rangeStart}–{rangeEnd} {" "}{adminT("of")}{" "}{formatNumber(totalHardWords)} {" "}{adminT("wordsPage")}{" "}
								{hardWordsPage}/{totalHardWordPages}
							</span>
							<div className="qt-pager-btns">
								<button
									type="button"
									className="qt-btn qt-btn-outline qt-btn-sm"
									disabled={hardWordsPage <= 1 || hardWordsLoading}
									onClick={() => setHardWordsPage((p) => Math.max(1, p - 1))}
								>
									<ChevronLeft size={16} aria-hidden="true" />
									<span>{adminT("previous")}</span>
								</button>
								<button
									type="button"
									className="qt-btn qt-btn-outline qt-btn-sm"
									disabled={hardWordsPage >= totalHardWordPages || hardWordsLoading}
									onClick={() => setHardWordsPage((p) => Math.min(totalHardWordPages, p + 1))}
								>
									<span>{adminT("nextLabel")}</span>
									<ChevronRight size={16} aria-hidden="true" />
								</button>
							</div>
						</div>
					</>
				)}
				</AdminSection>
			</div>
		</div>
	);
}
