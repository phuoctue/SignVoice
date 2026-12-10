"use client";
import { appErrorMessage } from "../../../../lib/i18n/errors";


import { useLocale } from "next-intl";
import { useT } from "../../../../lib/i18n/client";
import { ArrowDown, ArrowUp, Check, ExternalLink, History as HistoryIcon, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent, useDesktopLayout } from "../../../../components/app-shell";
import { ListSkeleton } from "../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { notify } from "../../../../lib/notify";
import {
	buildConversationsUrl,
	type ConversationFilter,
	type ConversationItem,
	type ConversationPage,
	type ConversationSortColumn,
	getConversationFilters,
	conversationPageSizes,
	decodeConversation,
	decodeConversationPage,
	sortConversationsPage,
} from "./conversation-data";
import "./hoi-thoai.css";

const ModalDialog = dynamic(() => import("../tu-dien/library-controls").then((module) => module.ModalDialog));

export default function ConversationsPage() {
  const c = useT("conversation");
  const locale = useLocale();
	const { request } = useAppAccount();
	const desktop = useDesktopLayout();
	const [input, setInput] = useState("");
	const [search, setSearch] = useState("");
	const [filter, setFilter] = useState<ConversationFilter>("ALL");
	const [page, setPage] = useState(1);
	const [limit, setLimit] = useState<number>(20);
	const [sortColumn, setSortColumn] = useState<ConversationSortColumn>("createdAt");
	const [sortAsc, setSortAsc] = useState(false);
	const [data, setData] = useState<ConversationPage | undefined>();
	const [busy, setBusy] = useState(true);
	const [error, setError] = useState<string | undefined>();
	const [mutatingId, setMutatingId] = useState<string | undefined>();
	const [deleteTarget, setDeleteTarget] = useState<ConversationItem | null>(null);
	const [confirmClearAll, setConfirmClearAll] = useState(false);
	const [clearing, setClearing] = useState(false);

	const debounceRef = useRef<number | undefined>(undefined);
	const requestVersion = useRef(0);
	const abortRef = useRef<AbortController | null>(null);

	const load = useCallback(
		async (targetPage = page, targetLimit = limit, targetSearch = search, targetFilter = filter) => {
			abortRef.current?.abort();
			const controller = new AbortController();
			abortRef.current = controller;
			const version = ++requestVersion.current;
			setBusy(true);
			setError(undefined);
			try {
				const url = buildConversationsUrl({
					page: targetPage,
					limit: targetLimit,
					search: targetSearch,
					filter: targetFilter,
				});
				const result = await request(url, (raw) => decodeConversationPage(raw, Date.now(), locale), {
					signal: controller.signal,
				});
				if (controller.signal.aborted || version !== requestVersion.current) return;
				setData(result);
				if (targetPage > result.pages) {
					setPage(result.pages);
				}
			} catch (error) {
				if (controller.signal.aborted || version !== requestVersion.current) return;
				setError(appErrorMessage(error, locale));
			} finally {
				if (!controller.signal.aborted && version === requestVersion.current) {
					setBusy(false);
				}
			}
		},
		[request, page, limit, search, filter, locale],
	);

	useEffect(() => {
		void load();
		return () => {
			abortRef.current?.abort();
		};
	}, [load]);

	useEffect(() => () => window.clearTimeout(debounceRef.current), []);

	function handleSearchChange(value: string) {
		setInput(value);
		window.clearTimeout(debounceRef.current);
		debounceRef.current = window.setTimeout(() => {
			setSearch(value);
			setPage(1);
		}, 350);
	}

	function handleSearchSubmit() {
		window.clearTimeout(debounceRef.current);
		if (search === input && page === 1) {
			void load(1, limit, input, filter);
		} else {
			setSearch(input);
			setPage(1);
		}
	}

	function handleSort(column: ConversationSortColumn) {
		if (sortColumn === column) {
			setSortAsc((prev) => !prev);
		} else {
			setSortColumn(column);
			setSortAsc(column !== "createdAt");
		}
	}

	async function toggleFavorite(item: ConversationItem) {
		if (mutatingId) return;
		setMutatingId(item.id);
		try {
			const updated = await request(
				`/api/v1/conversations/${item.id}`,
				(raw) => decodeConversation(raw, Date.now(), locale),
				{
					method: "PATCH",
					body: { favorite: !item.favorite },
				},
			);
			setData((prev) => {
				if (!prev) return prev;
				if (filter === "FAVORITE" && !updated.favorite) {
					const filtered = prev.items.filter((row) => row.id !== item.id);
					return {
						...prev,
						items: filtered,
						total: Math.max(0, prev.total - 1),
					};
				}
				return {
					...prev,
					items: prev.items.map((row) => (row.id === item.id ? updated : row)),
				};
			});
		} catch (error) {
			notify.error(appErrorMessage(error, locale));
		} finally {
			setMutatingId(undefined);
		}
	}

	async function confirmDeleteSingle() {
		if (!deleteTarget || mutatingId) return;
		const target = deleteTarget;
		setMutatingId(target.id);
		try {
			await request(
				`/api/v1/conversations/${target.id}`,
				(raw) => (raw && typeof raw === "object" ? raw : undefined),
				{ method: "DELETE" },
			);
			setDeleteTarget(null);
			await load();
		} catch (error) {
			notify.error(appErrorMessage(error, locale));
		} finally {
			setMutatingId(undefined);
		}
	}

	async function handleClearAll() {
		if (clearing) return;
		setClearing(true);
		try {
			await request(
				"/api/v1/conversations",
				(raw) => (raw && typeof raw === "object" ? raw : undefined),
				{ method: "DELETE" },
			);
			setConfirmClearAll(false);
			setData({ items: [], total: 0, page: 1, pages: 1 });
			setPage(1);
		} catch (error) {
			notify.error(appErrorMessage(error, locale));
		} finally {
			setClearing(false);
		}
	}

	const items = data ? sortConversationsPage(data.items, sortColumn, sortAsc) : [];
	const total = data?.total ?? 0;
	const pages = data?.pages ?? 1;
	const hasActiveFilter = search.trim().length > 0 || filter !== "ALL";
	const canClearAll = !busy && items.length > 0 && !hasActiveFilter;

	return (
		<div className="conv-page" data-testid="conversations-page">
			<AppHeaderContent title={desktop ? c("conversations") : c("history")} />

			<div className="conv-toolbar">
				<button
					type="button"
					className="conv-refresh-btn"
					disabled={busy}
					onClick={() => void load()}
					data-testid="conversations-refresh"
				>
					<MaterialIcon name="refresh" className="size-[18px]" />
					<span>{c("refresh")}</span>
				</button>
			</div>

			<search>
				<form
					className="conv-search-form"
					onSubmit={(event) => {
						event.preventDefault();
						handleSearchSubmit();
					}}
				>
					<MaterialIcon name="search" className="size-5 shrink-0" />
					<input
						type="search"
						className="conv-search-input"
						value={input}
						placeholder={c("searchConversations")}
						aria-label={c("searchConversations2")}
						data-testid="conversations-search"
						onChange={(event) => handleSearchChange(event.currentTarget.value)}
					/>
					{input && (
						<button
							type="button"
							className="conv-icon-btn"
							aria-label={c("clearSearch")}
							onClick={() => {
								window.clearTimeout(debounceRef.current);
								setInput("");
								setSearch("");
								setPage(1);
							}}
						>
							<MaterialIcon name="close" className="size-5" />
						</button>
					)}
				</form>
			</search>

			<fieldset className="conv-chips" aria-label={c("filterConversationType")}>
				{getConversationFilters(locale).map((item) => {
					const selected = filter === item.id;
					return (
						<button
							key={item.id}
							type="button"
							className="conv-chip"
							aria-pressed={selected}
							data-testid={`conversations-filter-${item.id}`}
							onClick={() => {
								setFilter(item.id);
								setPage(1);
							}}
						>
							{selected && <Check size={16} aria-hidden="true" />}
							<span>{item.label}</span>
						</button>
					);
				})}
			</fieldset>

			<div className="lib-progress-slot">
				{busy && (
					<div
						className="lib-progress"
						role="progressbar"
						aria-label={c("loadingConversations")}
						data-testid="conversations-loading"
					/>
				)}
			</div>

			{busy && !data && <ListSkeleton variant="rows" count={4} />}

			{error && (
				<div className="lib-notice" data-testid="conversations-error">
					<div className="lib-notice-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5" />
						<span>{error}</span>
					</div>
					<button
						type="button"
						className="conv-refresh-btn"
						onClick={() => void load()}
					>{c("tryAgain")}</button>
				</div>
			)}

			{!busy && !error && items.length === 0 && (
				<div className="lib-empty" role="status" data-testid="conversations-empty">
					<HistoryIcon size={56} aria-hidden="true" />
					<h2>{c("noMatchingConversations")}</h2>
					<p>{c("saveContentFromACommunicationSessionToViewIt")}</p>
				</div>
			)}

			{items.length > 0 && (
				<>
					<section
						className="conv-table-card"
						aria-label={c("conversationList")}
						data-testid="conversations-table"
					>
						<div className="conv-table-head">
							<h2>{total} {c("conversations2")}</h2>
							<p>{c("sortingAppliesToTheCurrentPage")}</p>
						</div>
						<div className="conv-table-wrap">
							<table className="conv-table">
								<thead>
									<tr>
										<th
											aria-sort={
												sortColumn === "content"
													? sortAsc
														? "ascending"
														: "descending"
													: "none"
											}
										>
											<button
												type="button"
												className="conv-sort-btn"
												onClick={() => handleSort("content")}
											>
												<span>{c("content")}</span>
												{sortColumn === "content" &&
													(sortAsc ? (
														<ArrowUp size={15} aria-hidden="true" />
													) : (
														<ArrowDown size={15} aria-hidden="true" />
													))}
											</button>
										</th>
										<th
											aria-sort={
												sortColumn === "direction"
													? sortAsc
														? "ascending"
														: "descending"
													: "none"
											}
										>
											<button
												type="button"
												className="conv-sort-btn"
												onClick={() => handleSort("direction")}
											>
												<span>{c("conversationType")}</span>
												{sortColumn === "direction" &&
													(sortAsc ? (
														<ArrowUp size={15} aria-hidden="true" />
													) : (
														<ArrowDown size={15} aria-hidden="true" />
													))}
											</button>
										</th>
										<th
											aria-sort={
												sortColumn === "createdAt"
													? sortAsc
														? "ascending"
														: "descending"
													: "none"
											}
										>
											<button
												type="button"
												className="conv-sort-btn"
												onClick={() => handleSort("createdAt")}
											>
												<span>{c("time")}</span>
												{sortColumn === "createdAt" &&
													(sortAsc ? (
														<ArrowUp size={15} aria-hidden="true" />
													) : (
														<ArrowDown size={15} aria-hidden="true" />
													))}
											</button>
										</th>
										<th>{c("actions")}</th>
									</tr>
								</thead>
								<tbody>
									{items.map((item) => (
										<tr key={item.id} className="conv-row">
											<td>
												<AppLink
													href={`/app/hoi-thoai/${item.id}`}
													className="conv-content-link"
												>
										<span lang={item.shortContent === item.content ? "vi" : undefined}>{item.shortContent}</span>
												</AppLink>
											</td>
											<td>
												<span className="conv-kind">
													<MaterialIcon
														name={item.icon}
														className="size-[18px] shrink-0"
													/>
													<span>{item.label}</span>
												</span>
											</td>
											<td>
												<time dateTime={item.createdAt.toISOString()}>
													{item.tableTime}
												</time>
											</td>
											<td>
												<div className="conv-actions">
													<AppLink
														href={`/app/hoi-thoai/${item.id}`}
														className="conv-icon-btn"
														aria-label={c("openConversation")}
														title={c("openConversation")}
													>
														<ExternalLink size={18} aria-hidden="true" />
													</AppLink>
													<button
														type="button"
														className="conv-icon-btn"
														data-favorite={item.favorite}
														aria-label={
															item.favorite ? c("removeFavorite") : c("favorite")
														}
														title={
															item.favorite ? c("removeFavorite") : c("favorite")
														}
														aria-pressed={item.favorite}
														disabled={mutatingId === item.id}
														onClick={() => void toggleFavorite(item)}
													>
														<MaterialIcon
															name={
																item.favorite ? "favorite" : "favorite_border"
															}
															className="size-5"
														/>
													</button>
													<button
														type="button"
														className="conv-icon-btn"
														data-danger="true"
														aria-label={c("deleteConversation")}
														title={c("deleteConversation")}
														disabled={mutatingId === item.id}
														onClick={() => setDeleteTarget(item)}
													>
														<Trash2 size={18} aria-hidden="true" />
													</button>
												</div>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</section>

					<section
						className="conv-cards"
						aria-label={c("conversationList")}
						data-testid="conversations-cards"
					>
						{items.map((item) => (
							<article key={item.id} className="conv-card">
								<AppLink
									href={`/app/hoi-thoai/${item.id}`}
									className="conv-card-link"
								>
									<span className="conv-card-title"><span lang="vi">{item.content}</span></span>
									<span className="conv-card-meta">
										{item.label} · {item.relativeTime}
									</span>
								</AppLink>
								<div className="conv-actions">
									<button
										type="button"
										className="conv-icon-btn"
										data-favorite={item.favorite}
										aria-label={item.favorite ? c("removeFavorite") : c("favorite")}
										aria-pressed={item.favorite}
										disabled={mutatingId === item.id}
										onClick={() => void toggleFavorite(item)}
									>
										<MaterialIcon
											name={item.favorite ? "favorite" : "favorite_border"}
											className="size-5"
										/>
									</button>
									<button
										type="button"
										className="conv-icon-btn"
										data-danger="true"
										aria-label={c("deleteConversation")}
										disabled={mutatingId === item.id}
										onClick={() => setDeleteTarget(item)}
									>
										<Trash2 size={18} aria-hidden="true" />
									</button>
								</div>
							</article>
						))}
					</section>

					<div className="conv-footer">
						<label className="conv-page-size">
							<span>{c("show")}</span>
							<select
								aria-label={c("conversationsPerPage")}
								value={limit}
								disabled={busy}
								onChange={(event) => {
									setLimit(Number(event.currentTarget.value));
									setPage(1);
								}}
							>
								{conversationPageSizes.map((size) => (
									<option key={size} value={size}>
										{size}
									</option>
								))}
							</select>
						</label>

						{pages > 1 && (
							<nav className="conv-pager" aria-label={c("conversationPages")}>
								<button
									type="button"
									className="conv-icon-btn"
									aria-label={c("previousPage")}
									disabled={busy || page <= 1}
									onClick={() => setPage((p) => Math.max(1, p - 1))}
								>
									<MaterialIcon name="chevron_left" className="size-6" />
								</button>
								<span>
									{c("pageOf", { page, pages })}
								</span>
								<button
									type="button"
									className="conv-icon-btn"
									aria-label={c("nextPage")}
									disabled={busy || page >= pages}
									onClick={() => setPage((p) => Math.min(pages, p + 1))}
								>
									<MaterialIcon name="chevron_right" className="size-6" />
								</button>
							</nav>
						)}
					</div>
				</>
			)}

			<div className="conv-clear-row">
				<button
					type="button"
					className="conv-clear-btn"
					disabled={!canClearAll}
					data-testid="conversations-clear-all"
					onClick={() => setConfirmClearAll(true)}
				>
					<Trash2 size={18} aria-hidden="true" />
					<span>
						{hasActiveFilter
							? c("clearFiltersToDeleteAll")
							: c("deleteAllConversations")}
					</span>
				</button>
			</div>

			{deleteTarget !== null && <ModalDialog
				open
				onClose={() => {
					if (!mutatingId) setDeleteTarget(null);
				}}
				canClose={!mutatingId}
				ariaLabel={c("deleteConversation2")}
				testId="conversation-delete-dialog"
				panelClassName="conv-dialog"
			>
				<h2>{c("deleteConversation2")}</h2>
				<p>{c("thisConversationWillBeRemovedFromHistory")}</p>
				<div className="conv-dialog-actions">
					<button
						type="button"
						className="conv-btn conv-btn-outline"
						disabled={Boolean(mutatingId)}
						onClick={() => setDeleteTarget(null)}
					>{c("cancel")}</button>
					<button
						type="button"
						className="conv-btn conv-btn-danger-solid"
						disabled={Boolean(mutatingId)}
						onClick={() => void confirmDeleteSingle()}
					>{c("deleteConversation")}</button>
				</div>
			</ModalDialog>}

			{confirmClearAll && <ModalDialog
				open
				onClose={() => {
					if (!clearing) setConfirmClearAll(false);
				}}
				canClose={!clearing}
				ariaLabel={c("deleteAllConversations2", { count: total })}
				testId="conversations-clear-dialog"
				panelClassName="conv-dialog"
			>
				<h2>{c("deleteAllConversations2", { count: total })}</h2>
				<p>{c("deleteAllExplanation", { count: total })}</p>
				<div className="conv-dialog-actions">
					<button
						type="button"
						className="conv-btn conv-btn-outline"
						disabled={clearing}
						onClick={() => setConfirmClearAll(false)}
					>{c("cancel")}</button>
					<button
						type="button"
						className="conv-btn conv-btn-danger-solid"
						disabled={clearing}
						onClick={() => void handleClearAll()}
					>{c("deleteCount", { count: total })}</button>
				</div>
			</ModalDialog>}
		</div>
	);
}
