"use client";

import { useAdminCopy } from "../../../../../lib/i18n/admin-client";

import {
	ArrowDown,
	ArrowUp,
	BookOpen,
	Check,
	ChevronLeft,
	ChevronRight,
	Eye,
	Pencil,
	RefreshCw,
	Search,
	X,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { ListSkeleton } from "../../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { notify } from "../../../../../lib/notify";
import { AdminBadge } from "../admin-ui";
import type { LearningAdminClient } from "./learning-admin-api";
import {
	applyOptimisticTopicPatch,
	buildTopicEditPatch,
	computeTopicSwap,
	formatNumber,
	formatTopicStatusLabel,
	LEARNING_TOPICS_DEFAULT_LIMIT,
	type LearningAdminTopic,
	type LearningTopicListPage,
	type LearningTopicStatus,
	mapLearningAdminError,
	TOPIC_DESCRIPTION_MAX,
	TOPIC_TITLE_MAX,
	type TopicEditFieldErrors,
	toPercentValue,
	validateTopicEdit,
} from "./learning-admin-data";

const STATUS_FILTERS: ReadonlyArray<{
	value: LearningTopicStatus | "";
	label: string;
}> = [
	{ value: "", label: "Tất cả" },
	{ value: "PUBLISHED", label: "Hiển thị" },
	{ value: "HIDDEN", label: "Đã ẩn" },
];

export function TopicsTab({
	client,
	canWrite,
	refreshSignal,
}: {
	client: LearningAdminClient;
	canWrite: boolean;
	refreshSignal: number;
}) {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const [searchInput, setSearchInput] = useState("");
	const [search, setSearch] = useState("");
	const [statusFilter, setStatusFilter] = useState<LearningTopicStatus | "">("");
	const [page, setPage] = useState(1);

	const [data, setData] = useState<LearningTopicListPage | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);

	const [editingId, setEditingId] = useState<string | null>(null);
	const [draft, setDraft] = useState({ title: "", description: "" });
	const [fieldErrors, setFieldErrors] = useState<TopicEditFieldErrors | null>(null);
	const [mutatingIds, setMutatingIds] = useState<ReadonlySet<string>>(new Set());

	const abortRef = useRef<AbortController | null>(null);
	const versionRef = useRef(0);
	const editTitleRef = useRef<HTMLInputElement | null>(null);
	const searchId = useId();
	const titleInputId = useId();
	const descInputId = useId();

	useEffect(() => {
		if (editingId) {
			editTitleRef.current?.focus();
		}
	}, [editingId]);

	const loadTopics = useCallback(async () => {
		abortRef.current?.abort();
		const controller = new AbortController();
		abortRef.current = controller;
		const version = ++versionRef.current;

		setLoading(true);
		setError(null);
		try {
			const result = await client.listTopics(
				{
					search,
					status: statusFilter,
					page,
					limit: LEARNING_TOPICS_DEFAULT_LIMIT,
				},
				controller.signal,
			);
			if (controller.signal.aborted || version !== versionRef.current) return;
			setData(result);
		} catch (err) {
			if (controller.signal.aborted || version !== versionRef.current) return;
			setError(
				mapLearningAdminError(
					err,
					adminT("couldnTLoadLearningTopicsTryAgain"),
				),
			);
		} finally {
			if (!controller.signal.aborted && version === versionRef.current) {
				setLoading(false);
			}
		}
	}, [client, search, statusFilter, page, adminT]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshSignal triggers reload when parent clicks Refresh.
	useEffect(() => {
		void loadTopics();
		return () => {
			abortRef.current?.abort();
		};
	}, [loadTopics, refreshSignal]);

	function markMutating(ids: readonly string[], busy: boolean) {
		setMutatingIds((prev) => {
			const next = new Set(prev);
			for (const id of ids) {
				if (busy) next.add(id);
				else next.delete(id);
			}
			return next;
		});
	}

	function handleSearchSubmit(event: FormEvent) {
		event.preventDefault();
		setPage(1);
		setSearch(searchInput.trim());
	}

	function clearFilters() {
		setSearchInput("");
		setSearch("");
		setStatusFilter("");
		setPage(1);
	}

	function startEdit(topic: LearningAdminTopic) {
		if (!canWrite) return;
		setActionError(null);
		setFieldErrors(null);
		setEditingId(topic.id);
		setDraft({ title: topic.title, description: topic.description });
	}

	function cancelEdit() {
		setEditingId(null);
		setFieldErrors(null);
	}

	async function saveEdit(topic: LearningAdminTopic) {
		if (!canWrite || mutatingIds.has(topic.id)) return;
		const validation = validateTopicEdit(draft);
		if (validation) {
			setFieldErrors(validation);
			return;
		}
		const patch = buildTopicEditPatch(topic, draft);
		if (!patch) {
			cancelEdit();
			return;
		}
		const snapshot = data;
		setActionError(null);
		setFieldErrors(null);
		markMutating([topic.id], true);
		setEditingId(null);

		if (snapshot) {
			setData({
				...snapshot,
				items: applyOptimisticTopicPatch(snapshot.items, topic.id, patch),
			});
		}

		try {
			const updated = await client.patchTopic(topic.id, patch);
			setData((prev) =>
				prev
					? {
							...prev,
							items: prev.items.map((item) =>
								item.id === updated.id ? updated : item,
							),
						}
					: prev,
			);
			notify.success(adminT("topicDetailsUpdated"));
		} catch (err) {
			if (snapshot) setData(snapshot);
			const message = mapLearningAdminError(
				err,
				adminT("couldnTSaveTopicChangesPreviousDataRestored"),
			);
			setActionError(message);
			notify.error(message);
		} finally {
			markMutating([topic.id], false);
		}
	}

	async function toggleVisibility(topic: LearningAdminTopic) {
		if (!canWrite || mutatingIds.has(topic.id)) return;
		const nextStatus: LearningTopicStatus =
			topic.status === "PUBLISHED" ? "HIDDEN" : "PUBLISHED";
		const snapshot = data;
		setActionError(null);
		markMutating([topic.id], true);

		if (snapshot) {
			setData({
				...snapshot,
				items: applyOptimisticTopicPatch(snapshot.items, topic.id, {
					status: nextStatus,
				}),
			});
		}

		try {
			const updated = await client.patchTopic(topic.id, { status: nextStatus });
			setData((prev) => {
				if (!prev) return prev;
				const replaced = prev.items.map((item) =>
					item.id === updated.id ? updated : item,
				);
				if (statusFilter && updated.status !== statusFilter) {
					return {
						...prev,
						items: replaced.filter((item) => item.id !== updated.id),
						total: Math.max(0, prev.total - 1),
					};
				}
				return { ...prev, items: replaced };
			});
			notify.success(
				nextStatus === "PUBLISHED"
					? adminT("valueIsNowVisible", { v0: String(topic.title) })
					: adminT("valueIsNowHidden", { v0: String(topic.title) }),
			);
		} catch (err) {
			if (snapshot) setData(snapshot);
			const message = mapLearningAdminError(
				err,
				adminT("couldnTChangeVisibilityPreviousDataRestored"),
			);
			setActionError(message);
			notify.error(message);
		} finally {
			markMutating([topic.id], false);
		}
	}

	async function reorderTopic(topic: LearningAdminTopic, direction: "up" | "down") {
		if (!canWrite || !data) return;
		const plan = computeTopicSwap(data.items, topic.id, direction);
		if (!plan || plan.updates.length === 0) return;
		const ids = plan.updates.map((u) => u.id);
		if (ids.some((id) => mutatingIds.has(id))) return;

		const snapshot = data;
		setActionError(null);
		markMutating(ids, true);
		setData({ ...snapshot, items: plan.nextItems });

		try {
			const results = await Promise.all(
				plan.updates.map((u) => client.patchTopic(u.id, { order: u.order })),
			);
			const byId = new Map(results.map((item) => [item.id, item]));
			setData((prev) =>
				prev
					? {
							...prev,
							items: prev.items
								.map((item) => byId.get(item.id) ?? item)
								.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
						}
					: prev,
			);
			notify.success(adminT("topicOrderUpdated"));
		} catch (err) {
			setData(snapshot);
			const message = mapLearningAdminError(
				err,
				adminT("couldnTChangeTopicOrderPreviousOrderRestored"),
			);
			setActionError(message);
			notify.error(message);
		} finally {
			markMutating(ids, false);
		}
	}

	const items = data?.items ?? [];
	const total = data?.total ?? 0;
	const totalPages = data?.pages ?? 1;
	const hasActiveFilters = search.length > 0 || statusFilter !== "";
	const rangeStart = total === 0 ? 0 : (page - 1) * LEARNING_TOPICS_DEFAULT_LIMIT + 1;
	const rangeEnd = Math.min(total, page * LEARNING_TOPICS_DEFAULT_LIMIT);

	function renderInlineEditForm(topic: LearningAdminTopic) {
		const isSaving = mutatingIds.has(topic.id);
		return (
			<form
				className="la-inline-edit-form"
				data-testid={`topic-edit-form-${topic.id}`}
				onSubmit={(event) => {
					event.preventDefault();
					void saveEdit(topic);
				}}
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						event.preventDefault();
						cancelEdit();
					}
				}}
			>
				<div>
					<label htmlFor={`${titleInputId}-${topic.id}`} className="qt-field-label">
						{adminT("topicName")}</label>
					<input
						ref={editTitleRef}
						id={`${titleInputId}-${topic.id}`}
						type="text"
						className="la-input mt-1"
						value={draft.title}
						maxLength={TOPIC_TITLE_MAX}
						disabled={isSaving}
						data-testid={`topic-edit-title-${topic.id}`}
						onChange={(event) => {
							setDraft((prev) => ({ ...prev, title: event.currentTarget.value }));
							if (fieldErrors?.title) {
								setFieldErrors((prev) => ({ ...prev, title: undefined }));
							}
						}}
					/>
					<div className="la-field-meta mt-1">
						{fieldErrors?.title ? (
							<span className="qt-field-error" role="alert">
								{adminLabel(fieldErrors.title)}
							</span>
						) : (
							<span>{adminT("atLeast2Characters")}</span>
						)}
						<span>
							{draft.title.trim().length}/{TOPIC_TITLE_MAX}
						</span>
					</div>
				</div>

				<div>
					<label htmlFor={`${descInputId}-${topic.id}`} className="qt-field-label">
						{adminT("shortDescription")}</label>
					<textarea
						id={`${descInputId}-${topic.id}`}
						className="la-textarea mt-1"
						value={draft.description}
						maxLength={TOPIC_DESCRIPTION_MAX}
						disabled={isSaving}
						data-testid={`topic-edit-desc-${topic.id}`}
						onChange={(event) => {
							setDraft((prev) => ({
								...prev,
								description: event.currentTarget.value,
							}));
							if (fieldErrors?.description) {
								setFieldErrors((prev) => ({ ...prev, description: undefined }));
							}
						}}
					/>
					<div className="la-field-meta mt-1">
						{fieldErrors?.description ? (
							<span className="qt-field-error" role="alert">
								{adminLabel(fieldErrors.description)}
							</span>
						) : (
							<span>{adminT("shownToLearnersInTheTopicList")}</span>
						)}
						<span>
							{draft.description.trim().length}/{TOPIC_DESCRIPTION_MAX}
						</span>
					</div>
				</div>

				<div className="la-edit-actions">
					<button
						type="submit"
						className="qt-btn qt-btn-primary qt-btn-sm"
						disabled={isSaving}
						data-testid={`topic-edit-save-${topic.id}`}
					>
						<Check size={15} aria-hidden="true" />
						<span>{isSaving ? adminT("saving") : adminT("save")}</span>
					</button>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						disabled={isSaving}
						onClick={cancelEdit}
						data-testid={`topic-edit-cancel-${topic.id}`}
					>
						<X size={15} aria-hidden="true" />
						<span>{adminT("cancel")}</span>
					</button>
				</div>
			</form>
		);
	}

	return (
		<div className="flex flex-col gap-4" data-testid="learning-topics-panel">
			<div className="la-toolbar">
				<search className="la-toolbar-search" aria-label={adminT("searchLearningTopics")}>
					<form className="qt-search-form" onSubmit={handleSearchSubmit}>
						<Search size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
						<label htmlFor={searchId} className="sr-only">
							{adminT("searchTopics809")}</label>
						<input
							id={searchId}
							type="search"
							className="qt-search-input"
							placeholder={adminT("searchTopicsByName")}
							value={searchInput}
							maxLength={100}
							data-testid="learning-topics-search"
							onChange={(event) => setSearchInput(event.currentTarget.value)}
						/>
						{searchInput.length > 0 && (
							<button
								type="button"
								className="qt-search-btn"
								aria-label={adminT("clearSearch")}
								onClick={() => {
									setSearchInput("");
									setSearch("");
									setPage(1);
								}}
							>
								<X size={16} aria-hidden="true" />
							</button>
						)}
						<button
							type="submit"
							className="qt-btn qt-btn-outline qt-btn-sm"
							data-testid="learning-topics-search-submit"
						>
							{adminT("search273")}</button>
					</form>
				</search>

				<div className="la-toolbar-right">
					<fieldset className="qt-filters-row" aria-label={adminT("filterTopicStatus")}>
						{STATUS_FILTERS.map((filter) => (
							<button
								key={filter.value || "all"}
								type="button"
								className="qt-chip"
								aria-pressed={statusFilter === filter.value}
								data-testid={`learning-topics-filter-${filter.value || "ALL"}`}
								onClick={() => {
									setStatusFilter(filter.value);
									setPage(1);
								}}
							>
								{adminLabel(filter.label)}
							</button>
						))}
					</fieldset>
				</div>
			</div>

			{!canWrite && (
				<div className="la-readonly-note" role="note" data-testid="learning-topics-readonly">
					<Eye size={15} aria-hidden="true" />
					<span>{adminT("readOnlyYourAccountCanTEditTopics")}</span>
				</div>
			)}

			{actionError && (
				<div className="qt-error-card" role="alert" data-testid="learning-topics-action-error">
					<div className="qt-error-msg">
						<MaterialIcon name="info_outline" className="size-5 shrink-0" />
						<span>{actionError}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={() => setActionError(null)}
					>
						{adminT("close")}</button>
				</div>
			)}

			{loading && !data ? (
				<ListSkeleton variant="rows" count={5} label={adminT("loadingTopics813")} />
			) : error && !data ? (
				<div className="qt-error-card" data-testid="learning-topics-error">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5 shrink-0" />
						<span>{adminLabel(error)}</span>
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
			) : items.length === 0 ? (
				<div className="qt-empty-box" data-testid="learning-topics-empty">
					<BookOpen size={32} className="qt-empty-icon" aria-hidden="true" />
					<h3>{adminT("noMatchingTopics")}</h3>
					<p>
						{hasActiveFilters
							? adminT("tryAnotherSearchOrClearTheStatusFilter")
							: adminT("noLearningTopicsInTheSystemYet")}
					</p>
					{hasActiveFilters && (
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm mt-2"
							onClick={clearFilters}
						>
							{adminT("clearFilters")}</button>
					)}
				</div>
			) : (
				<>
					{loading && (
						<div className="qt-progress-slot">
							<div className="qt-progress" role="progressbar" aria-label={adminT("updatingTopics")} />
						</div>
					)}

					{/* Desktop table */}
					<div className="qt-table-card la-desktop-only">
						<div className="qt-table-scroll">
							<table className="qt-table" data-testid="learning-topics-table">
								<thead>
									<tr>
										<th>{adminT("order")}</th>
										<th>{adminT("topic")}</th>
										<th className="qt-col-right">{adminT("wordCount")}</th>
										<th className="qt-col-right">{adminT("learners")}</th>
										<th>{adminT("complete")}</th>
										<th>{adminT("status")}</th>
										{canWrite && <th className="qt-col-right">{adminT("actions")}</th>}
									</tr>
								</thead>
								<tbody>
									{items.map((topic, index) => {
										const pct = toPercentValue(topic.completionRate);
										const isEditing = editingId === topic.id;
										const isMutating = mutatingIds.has(topic.id);
										const isFirst = index === 0;
										const isLast = index === items.length - 1;
										return (
											<tr key={topic.id} data-testid={`learning-topic-row-${topic.id}`}>
												<td>
													<div className="la-order-cell">
														<span className="la-order-num">#{topic.order}</span>
														{canWrite && (
															<div className="la-order-btns">
																<button
																	type="button"
																	className="qt-icon-btn"
																	aria-label={adminT("moveValueUp", { v0: String(topic.title) })}
																	disabled={isFirst || isMutating || isEditing}
																	data-testid={`topic-move-up-${topic.id}`}
																	onClick={() => void reorderTopic(topic, "up")}
																>
																	<ArrowUp size={16} aria-hidden="true" />
																</button>
																<button
																	type="button"
																	className="qt-icon-btn"
																	aria-label={adminT("moveValueDown", { v0: String(topic.title) })}
																	disabled={isLast || isMutating || isEditing}
																	data-testid={`topic-move-down-${topic.id}`}
																	onClick={() => void reorderTopic(topic, "down")}
																>
																	<ArrowDown size={16} aria-hidden="true" />
																</button>
															</div>
														)}
													</div>
												</td>
												<td className="la-topic-title-cell">
													{isEditing ? (
														renderInlineEditForm(topic)
													) : (
														<>
															<div className="la-topic-name"><span lang="vi">{topic.title}</span></div>
															<p className="la-topic-desc">
																{topic.description || adminT("noDescriptionForThisTopic")}
															</p>
														</>
													)}
												</td>
												<td className="qt-col-right la-num-cell">
													{formatNumber(topic.wordCount)}
												</td>
												<td className="qt-col-right la-num-cell">
													{formatNumber(topic.learners)}
												</td>
												<td>
													<div className="la-bar-inline">
														<div
															className="la-bar-track"
															role="progressbar"
															aria-label={adminT("completionForValue", { v0: String(topic.title) })}
															aria-valuenow={pct}
															aria-valuemin={0}
															aria-valuemax={100}
														>
															<div
																className={`la-bar-fill${pct >= 100 ? " la-bar-fill-done" : ""}`}
																style={{ width: `${pct}%` }}
															/>
														</div>
														<span className="la-bar-inline-label">{pct}%</span>
													</div>
												</td>
												<td>
													<div className="la-status-cell">
														<AdminBadge
															variant={
																topic.status === "PUBLISHED" ? "green" : "amber"
															}
														>
															{adminLabel(formatTopicStatusLabel(topic.status))}
														</AdminBadge>
														{canWrite && (
															<button
																type="button"
																role="switch"
																aria-checked={topic.status === "PUBLISHED"}
																aria-label={
																	topic.status === "PUBLISHED"
																		? adminT("hideValue", { v0: String(topic.title) })
																		: adminT("showValue", { v0: String(topic.title) })
																}
																disabled={isMutating}
																className="la-switch"
																data-testid={`topic-visibility-switch-${topic.id}`}
																onClick={() => void toggleVisibility(topic)}
															>
																<span className="la-switch-track" aria-hidden="true">
																	<span className="la-switch-thumb" />
																</span>
															</button>
														)}
													</div>
												</td>
												{canWrite && (
													<td className="qt-col-right">
														{!isEditing && (
															<button
																type="button"
																className="qt-btn qt-btn-outline qt-btn-sm"
																disabled={isMutating}
																data-testid={`topic-edit-btn-${topic.id}`}
																onClick={() => startEdit(topic)}
															>
																<Pencil size={14} aria-hidden="true" />
																<span>{adminT("edit")}</span>
															</button>
														)}
													</td>
												)}
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
					</div>

					{/* Mobile cards (390px-safe, zero horizontal scroll) */}
					<div className="la-mobile-only" data-testid="learning-topics-cards">
						{items.map((topic, index) => {
							const pct = toPercentValue(topic.completionRate);
							const isEditing = editingId === topic.id;
							const isMutating = mutatingIds.has(topic.id);
							const isFirst = index === 0;
							const isLast = index === items.length - 1;
							return (
								<article
									key={topic.id}
									className="la-card"
									data-testid={`learning-topic-card-${topic.id}`}
								>
									{isEditing ? (
										renderInlineEditForm(topic)
									) : (
										<>
											<div className="la-card-head">
												<div className="la-card-title-group">
													<span className="la-rank-pill">#{topic.order}</span>
													<div className="min-w-0 flex-1">
														<h3 className="la-topic-name m-0"><span lang="vi">{topic.title}</span></h3>
														<p className="la-topic-desc">
															{topic.description || adminT("noDescriptionForThisTopic")}
														</p>
													</div>
												</div>
												<AdminBadge
													variant={topic.status === "PUBLISHED" ? "green" : "amber"}
												>
													{adminLabel(formatTopicStatusLabel(topic.status))}
												</AdminBadge>
											</div>

											<div className="la-card-metrics">
												<div className="la-metric-item">
													<span className="la-metric-label">{adminT("wordCount")}</span>
													<span className="la-metric-value">
														{formatNumber(topic.wordCount)}
													</span>
												</div>
												<div className="la-metric-item">
													<span className="la-metric-label">{adminT("learners")}</span>
													<span className="la-metric-value">
														{formatNumber(topic.learners)}
													</span>
												</div>
												<div className="la-metric-item">
													<span className="la-metric-label">{adminT("complete")}</span>
													<span className="la-metric-value">{pct}%</span>
												</div>
											</div>

											<div
												className="la-bar-track"
												role="progressbar"
												aria-label={adminT("completionForValue", { v0: String(topic.title) })}
												aria-valuenow={pct}
												aria-valuemin={0}
												aria-valuemax={100}
											>
												<div
													className={`la-bar-fill${pct >= 100 ? " la-bar-fill-done" : ""}`}
													style={{ width: `${pct}%` }}
												/>
											</div>

											{canWrite && (
												<div className="la-card-footer">
													<div className="la-card-footer-group">
														<button
															type="button"
															role="switch"
															aria-checked={topic.status === "PUBLISHED"}
															aria-label={
																topic.status === "PUBLISHED"
																	? adminT("hideValue", { v0: String(topic.title) })
																	: adminT("showValue", { v0: String(topic.title) })
															}
															disabled={isMutating}
															className="la-switch"
															onClick={() => void toggleVisibility(topic)}
														>
															<span className="la-switch-track" aria-hidden="true">
																<span className="la-switch-thumb" />
															</span>
														</button>
														<button
															type="button"
															className="qt-icon-btn"
															aria-label={adminT("moveValueUp", { v0: String(topic.title) })}
															disabled={isFirst || isMutating}
															onClick={() => void reorderTopic(topic, "up")}
														>
															<ArrowUp size={17} aria-hidden="true" />
														</button>
														<button
															type="button"
															className="qt-icon-btn"
															aria-label={adminT("moveValueDown", { v0: String(topic.title) })}
															disabled={isLast || isMutating}
															onClick={() => void reorderTopic(topic, "down")}
														>
															<ArrowDown size={17} aria-hidden="true" />
														</button>
													</div>
													<button
														type="button"
														className="qt-btn qt-btn-outline qt-btn-sm"
														disabled={isMutating}
														onClick={() => startEdit(topic)}
													>
														<Pencil size={14} aria-hidden="true" />
														<span>{adminT("edit87")}</span>
													</button>
												</div>
											)}
										</>
									)}
								</article>
							);
						})}
					</div>

					<div className="qt-pager" data-testid="learning-topics-pager">
						<span className="qt-pager-info">
							{adminT("showing")}{" "}{rangeStart}–{rangeEnd} {" "}{adminT("of")}{" "}{formatNumber(total)} {" "}{adminT("topicsPage")}{" "}
							{page}/{totalPages}
						</span>
						<div className="qt-pager-btns">
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								disabled={page <= 1 || loading}
								onClick={() => setPage((p) => Math.max(1, p - 1))}
							>
								<ChevronLeft size={16} aria-hidden="true" />
								<span>{adminT("previous")}</span>
							</button>
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								disabled={page >= totalPages || loading}
								onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
							>
								<span>{adminT("nextLabel")}</span>
								<ChevronRight size={16} aria-hidden="true" />
							</button>
						</div>
					</div>
				</>
			)}
		</div>
	);
}
