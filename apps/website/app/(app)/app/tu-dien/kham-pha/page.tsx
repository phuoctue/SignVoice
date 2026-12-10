"use client";

import { useLocale } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import {
	isMachineTranslatedMeaning,
	VslDisclaimer,
} from "../../../../../components/ui/dictionary-meaning";
import { SampleMediaCredit } from "../../../../../components/ui/media-credit";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { SelectField } from "../../../../../components/ui-app/select-field";
import { useT } from "../../../../../lib/i18n/client";
import { notify } from "../../../../../lib/notify";
import { apiErrorMessage, fetchApiJson, retainSearchResult } from "../../../../../lib/api-errors";
import { webNetworkEmptyHint } from "../../../../../lib/network-copy";
import { useOnlineRetry } from "../../../../../lib/use-online-retry";
import {
	buildDictionaryApiUrl,
	decodeCategories,
	decodeFavoriteBatch,
	decodeLibraryPage,
	favoritesPageSize,
	type LibraryEntry,
	type LibrarySort,
	type LibraryTopic,
	libraryPageSize,
	maxFavoritesPages,
	paginationNumbers,
	prioritizeTopicChips,
} from "../library";
import { SignPreview } from "../library-controls";
import { ListSkeleton } from "../list-skeleton";

export default function AppDictionaryPage() {
	const locale = useLocale();
	const t = useT("appDictionary");
	const tDict = useT("dictionary");
	const { isGuest, request } = useAppAccount();
	const [query, setQuery] = useState("");
	const [categoryId, setCategoryId] = useState<string>("");
	const [sort, setSort] = useState<LibrarySort>("");
	const [page, setPage] = useState(1);
	const [pageInput, setPageInput] = useState("1");
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [result, setResult] = useState<{ query: string; data: NonNullable<ReturnType<typeof decodeLibraryPage>> & { loadedPage: number } }>();
	const catalog = result?.data.items ?? [];
	const pages = result?.data.pages ?? 1;
	const total = result?.data.total ?? 0;
	const [topics, setTopics] = useState<LibraryTopic[]>([]);
	const [favorites, setFavorites] = useState<Set<string>>(() => new Set());
	const [togglingId, setTogglingId] = useState<string | null>(null);
	const [isOffline, setIsOffline] = useState(false);

	useEffect(() => {
		const syncStatus = () => setIsOffline(typeof navigator !== "undefined" && navigator.onLine === false);
		syncStatus();
		window.addEventListener("offline", syncStatus);
		window.addEventListener("online", syncStatus);
		return () => {
			window.removeEventListener("offline", syncStatus);
			window.removeEventListener("online", syncStatus);
		};
	}, []);

	const categoriesLoadedRef = useRef(false);
	const requestSeqRef = useRef(0);
	const debounceRef = useRef<number | null>(null);
	const controllerRef = useRef<AbortController | null>(null);
	const favoritesControllerRef = useRef<AbortController | null>(null);
	const favoritesLoadRef = useRef<Promise<Set<string> | undefined> | null>(null);
	const searchInputRef = useRef<HTMLInputElement>(null);
	const gridTopRef = useRef<HTMLDivElement>(null);
	const stateRef = useRef({ query, categoryId, sort, page });
	stateRef.current = { query, categoryId, sort, page };

	const loadFavorites = useCallback(async () => {
		if (isGuest) return;
		favoritesControllerRef.current?.abort();
		const controller = new AbortController();
		favoritesControllerRef.current = controller;
		try {
			const allIds = new Set<string>();
			for (let page = 0; page < maxFavoritesPages; page++) {
				const batch = await request(
					`/api/v1/favorites?limit=${favoritesPageSize}&skip=${page * favoritesPageSize}`,
					decodeFavoriteBatch,
					{ signal: controller.signal },
				);
				if (controller.signal.aborted) return;
				for (const id of batch.ids) allIds.add(id);
				if (batch.count < favoritesPageSize) break;
			}
			setFavorites(allIds);
			return allIds;
		} catch {
			// Initial favorites read stays silent without toast.
		}
	}, [isGuest, request]);

	const load = useCallback(
		async (overrides?: {
			query?: string;
			categoryId?: string;
			sort?: LibrarySort;
			page?: number;
			refreshCategories?: boolean;
			scrollToGrid?: boolean;
		}) => {
			if (debounceRef.current !== null) {
				window.clearTimeout(debounceRef.current);
				debounceRef.current = null;
			}
			controllerRef.current?.abort();
			const controller = new AbortController();
			controllerRef.current = controller;
			const seq = ++requestSeqRef.current;

			const nextQuery = overrides?.query ?? stateRef.current.query;
			let nextCategoryId = overrides?.categoryId ?? stateRef.current.categoryId;
			const nextSort = overrides?.sort ?? stateRef.current.sort;
			let nextPage = overrides?.page ?? stateRef.current.page;

			if (overrides?.refreshCategories) {
				categoriesLoadedRef.current = false;
			}
			setLoading(true);
			setError(null);

			try {
				if (!categoriesLoadedRef.current) {
					const loadedTopics = await request(
						"/api/v1/categories",
						decodeCategories,
						{ signal: controller.signal },
					);
					if (controller.signal.aborted || seq !== requestSeqRef.current) return;
					setTopics(loadedTopics);
					categoriesLoadedRef.current = true;
					if (
						nextCategoryId &&
						!loadedTopics.some((topic) => topic.id === nextCategoryId)
					) {
						nextCategoryId = "";
						nextPage = 1;
						setCategoryId("");
						setPage(1);
					}
				}

				const apiUrl = buildDictionaryApiUrl({
					page: nextPage,
					search: nextQuery,
					categoryId: nextCategoryId || undefined,
					sort: nextSort,
				});
				const payload = await fetchApiJson(apiUrl, {
					method: "GET",
					headers: { accept: "application/json" },
					credentials: "omit",
					cache: "no-store",
					redirect: "error",
					signal: controller.signal,
				});
				const decoded = decodeLibraryPage(payload, t("fallbackPublicCategory"));
				if (!decoded) {
					throw new Error(t("browseLoadFailed"));
				}
				if (controller.signal.aborted || seq !== requestSeqRef.current) return;
				setResult(previous => retainSearchResult(previous, nextQuery, { ...decoded, loadedPage: nextPage }));
				setPageInput(String(nextPage));
				setLoading(false);

				if (overrides?.scrollToGrid && gridTopRef.current) {
					const reduced = window.matchMedia(
						"(prefers-reduced-motion: reduce)",
					).matches;
					gridTopRef.current.scrollIntoView({
						behavior: reduced ? "auto" : "smooth",
						block: "start",
					});
				}
			} catch (err) {
				if (controller.signal.aborted || seq !== requestSeqRef.current) return;
				const message = apiErrorMessage(err);
				setResult(previous => retainSearchResult(previous, nextQuery));
				setError(message);
				setLoading(false);
			}
		},
		[request, t],
	);
	useOnlineRetry(Boolean(error), () => void load());

	useEffect(() => {
		void load();
		const pending = loadFavorites();
		favoritesLoadRef.current = pending;
		void pending.then(() => {
			if (favoritesLoadRef.current === pending) favoritesLoadRef.current = null;
		});
		return () => {
			if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
			controllerRef.current?.abort();
			favoritesControllerRef.current?.abort();
		};
	}, [load, loadFavorites]);

	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (
				event.key !== "/" ||
				event.metaKey ||
				event.ctrlKey ||
				event.altKey
			) {
				return;
			}
			if (
				document.querySelector('[role="dialog"][aria-modal="true"]') ||
				searchInputRef.current?.closest("[inert]")
			) {
				return;
			}
			const target = event.target as HTMLElement | null;
			const tag = target?.tagName;
			if (
				tag === "INPUT" ||
				tag === "TEXTAREA" ||
				tag === "SELECT" ||
				target?.isContentEditable
			) {
				return;
			}
			event.preventDefault();
			searchInputRef.current?.focus();
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	function handleSearchChange(value: string, immediate = false) {
		requestSeqRef.current++;
		setQuery(value);
		setPage(1);
		setLoading(true);
		setError(null);
		if (debounceRef.current !== null) {
			window.clearTimeout(debounceRef.current);
			debounceRef.current = null;
		}
		if (immediate) {
			void load({ query: value, page: 1 });
		} else {
			debounceRef.current = window.setTimeout(() => {
				void load({ query: value, page: 1 });
			}, 350);
		}
	}

	function handlePageChange(nextPage: number) {
		if (loading || nextPage < 1 || nextPage > pages || nextPage === page) {
			setPageInput(String(page));
			return;
		}
		setPage(nextPage);
		void load({ page: nextPage, scrollToGrid: true });
	}

	async function toggleFavorite(entry: LibraryEntry) {
		if (togglingId) return;
		if (isGuest) {
			notify.info(t("guestFavoriteHint"));
			return;
		}
		const controller = favoritesControllerRef.current;
		setTogglingId(entry.id);
		try {
			const loaded = await favoritesLoadRef.current;
			if (controller?.signal.aborted) return;
			const enabled = !(loaded ?? favorites).has(entry.id);
			if (enabled) {
				await request("/api/v1/favorites", (v) => v, {
					method: "POST",
					body: { entryId: entry.id },
				});
			} else {
				await request(`/api/v1/favorites/${entry.id}`, (v) => v, {
					method: "DELETE",
				});
			}
			setFavorites((prev) => {
				const next = new Set(prev);
				if (enabled) next.add(entry.id);
				else next.delete(entry.id);
				return next;
			});
		} catch {
			notify.error(t("favoriteSaveFailed"));
		} finally {
			setTogglingId(null);
		}
	}

	const topicOptions = [
		{ value: "", label: t("allTopics") },
		...topics.map((topic) => ({ value: topic.id, label: topic.name })),
	];
	const sortOptions: { value: LibrarySort; label: string }[] = [
		{ value: "", label: t("sortPublished") },
		{ value: "word_asc", label: t("sortAsc") },
		{ value: "word_desc", label: t("sortDesc") },
	];
	const chipTopics = prioritizeTopicChips(topics);
	const rangeStart = total === 0 ? 0 : ((result?.data.loadedPage ?? 1) - 1) * libraryPageSize + 1;
	const rangeEnd = Math.max(
		0,
		Math.min(total, ((result?.data.loadedPage ?? 1) - 1) * libraryPageSize + catalog.length),
	);
	const pageNumbers = paginationNumbers(page, pages);

	return (
		<div className="app-library" data-testid="app-library">
			<div className="lib-header">
				<div>
					<h1>{t("browseTitle")}</h1>
					<p className="lib-subtitle">
						{t("browseSubtitle")}
					</p>
				</div>
				<button
					type="button"
					className="lib-text-btn"
					data-testid="library-refresh"
					disabled={loading}
					onClick={() => void load({ refreshCategories: true })}
				>
					<MaterialIcon name="refresh" className="size-[18px]" />
					<span>{t("refresh")}</span>
				</button>
			</div>

			{locale === "en" && <VslDisclaimer locale="en" variant="app" />}

			<div className="lib-toolbar">
				<form
					className="lib-field-wrap"
					onSubmit={(event) => {
						event.preventDefault();
						handleSearchChange(query, true);
					}}
				>
					<label htmlFor="library-search" className="lib-field-label">
						{t("searchSignsLabel")}
					</label>
					<div className="lib-field-box">
						<MaterialIcon
							name="search"
							className="size-5 shrink-0 text-muted-foreground"
						/>
						<input
							ref={searchInputRef}
							id="library-search"
							data-testid="library-search"
							type="search"
							className="lib-field-input"
							placeholder={t("searchSignsPlaceholder")}
							value={query}
							onChange={(event) => handleSearchChange(event.target.value)}
						/>
						{query === "" ? (
							<span
								className="inline-flex size-10 items-center justify-center text-muted-foreground"
								title={t("searchShortcutTitle")}
							>
								<MaterialIcon name="keyboard" className="size-5" />
							</span>
						) : (
							<button
								type="button"
								className="lib-field-icon-btn"
								aria-label={t("clearSearch")}
								onClick={() => {
									handleSearchChange("", true);
									searchInputRef.current?.focus();
								}}
							>
								<MaterialIcon name="close" className="size-5" />
							</button>
						)}
					</div>
				</form>

				<div className="lib-filter-pair">
					<SelectField
						label={t("topicLabel")}
						value={categoryId}
						options={topicOptions}
						disabled={loading}
						searchable
						placeholder={t("selectChoose", { label: t("topicLabel").toLowerCase() })}
						searchPlaceholder={t("selectSearch")}
						emptyText={t("selectNoMatch")}
						testId="library-category-select"
						onChange={(next) => {
							setCategoryId(next);
							setPage(1);
							void load({ categoryId: next, page: 1 });
						}}
					/>

					<SelectField
						label={t("sortLabel")}
						value={sort}
						options={sortOptions}
						disabled={loading}
						placeholder={t("selectChoose", { label: t("sortLabel").toLowerCase() })}
						searchPlaceholder={t("selectSearch")}
						emptyText={t("selectNoMatch")}
						testId="library-sort-select"
						onChange={(next) => {
							const nextSort = next as LibrarySort;
							setSort(nextSort);
							setPage(1);
							void load({ sort: nextSort, page: 1 });
						}}
					/>
				</div>
			</div>

			{chipTopics.length > 0 && (
				<fieldset className="lib-chips">
					<legend className="sr-only">{t("popularTopicsLegend")}</legend>
					{chipTopics.map((topic) => {
						const selected = categoryId === topic.id;
						return (
							<button
								key={topic.id}
								type="button"
								className="lib-chip"
								lang="vi"
								aria-pressed={selected}
								disabled={loading}
								onClick={() => {
									const next = selected ? "" : topic.id;
									setCategoryId(next);
									setPage(1);
									void load({ categoryId: next, page: 1 });
								}}
							>
								{topic.name}
							</button>
						);
					})}
				</fieldset>
			)}

			<div className="lib-progress-slot">
				{loading && (
					<div
						className="lib-progress"
						role="progressbar"
						aria-label={t("loadingDictionaryAria")}
						data-testid="library-progress"
					/>
				)}
			</div>

			<p className="lib-count" role="status" data-testid="library-count">
				{loading && catalog.length === 0
					? t("openingLibrary")
					: result?.query
						? t("browseCountQuery", { start: rangeStart, end: rangeEnd, total, query: result.query })
						: t("browseCount", { start: rangeStart, end: rangeEnd, total })}
			</p>
			{error && result && <p role="status">{t("showingPreviousResults")}</p>}

			{error && (
				<div className="lib-notice" role="alert" data-testid="library-error">
					<div className="lib-notice-msg">
						<MaterialIcon name="info_outline" className="size-[19px]" />
						<div className="lib-notice-copy">
							<span>{error}</span>
							<small className="lib-notice-hint">{webNetworkEmptyHint(isOffline, locale)}</small>
						</div>
					</div>
					<button
						type="button"
						className="lib-text-btn"
						onClick={() => void load()}
					>
						{t("retry")}
					</button>
				</div>
			)}

			{catalog.length === 0 && !loading && !error && (
				<div className="lib-empty" data-testid="library-empty">
					<MaterialIcon name="search" className="size-[58px]" />
					<h2>{t("browseEmptyTitle")}</h2>
					<p>{t("browseEmptyHint")}</p>
				</div>
			)}

			{loading && catalog.length === 0 && (
				<ListSkeleton variant="browse" label={t("loadingList")} />
			)}

			{catalog.length > 0 && (
				<div
					ref={gridTopRef}
					className="lib-grid"
					data-loading={loading}
					data-testid="library-grid"
				>
					{catalog.map((entry) => {
						const isFav = favorites.has(entry.id);
						const meaningText = entry.meaningEn?.text.trim();
						return (
							<article key={entry.id} className="lib-card">
								<SignPreview entry={entry} />
								<div className="lib-card-body">
									<AppLink
										href={`/app/tu-dien/${entry.id}`}
										className="lib-card-link"
									>
										<div className="lib-card-word" lang="vi">{entry.word}</div>
										{locale === "en" && meaningText && (
											<div className="lib-card-meaning-en" lang="en" data-testid="library-card-meaning-en">
												{meaningText}
												{isMachineTranslatedMeaning(entry.meaningEn) && (
													<span className="lib-card-meaning-note">· {tDict("machineTranslated")}</span>
												)}
											</div>
										)}
										<div className="lib-card-topic" lang="vi">{entry.categoryName}</div>
									</AppLink>
									<button
										type="button"
										className="lib-fav-btn"
										aria-label={
											isFav
												? t("unfavoriteAria", { word: entry.word })
												: t("favoriteAria", { word: entry.word })
										}
										aria-pressed={isFav}
										disabled={togglingId === entry.id}
										onClick={() => void toggleFavorite(entry)}
									>
										<MaterialIcon
											name={isFav ? "favorite" : "favorite_border"}
											className="size-6"
										/>
									</button>
								</div>
							</article>
						);
					})}
				</div>
			)}

			{pages > 1 && (
				<nav
					className="lib-pager"
					aria-label={t("paginationAria")}
					data-testid="library-pagination"
				>
					<button
						type="button"
						className="lib-page-btn"
						aria-label={t("previousPage")}
						disabled={loading || page <= 1}
						onClick={() => handlePageChange(page - 1)}
					>
						<MaterialIcon name="chevron_left" className="size-5" />
					</button>
					{pageNumbers.map((num) => (
						<button
							key={num}
							type="button"
							className="lib-page-btn"
							aria-current={num === page ? "page" : undefined}
							disabled={loading}
							onClick={() => handlePageChange(num)}
						>
							{num}
						</button>
					))}
					<button
						type="button"
						className="lib-page-btn"
						aria-label={t("nextPage")}
						disabled={loading || page >= pages}
						onClick={() => handlePageChange(page + 1)}
					>
						<MaterialIcon name="chevron_right" className="size-5" />
					</button>

					<form
						className="lib-page-jump"
						onSubmit={(event) => {
							event.preventDefault();
							const parsed = Number.parseInt(pageInput, 10);
							handlePageChange(Number.isFinite(parsed) ? parsed : page);
						}}
					>
						<div className="lib-field-wrap">
							<label htmlFor="library-page-input" className="lib-field-label">
								{t("jumpToPage")}
							</label>
							<div className="lib-field-box">
								<input
									id="library-page-input"
									data-testid="library-page-input"
									type="text"
									inputMode="numeric"
									className="lib-field-input"
									disabled={loading}
									value={pageInput}
									onChange={(event) => setPageInput(event.target.value)}
								/>
							</div>
						</div>
						<span>/ {pages}</span>
					</form>
				</nav>
			)}

			{catalog.some((entry) => entry.videoPath) && (
				<div className="lib-credit" data-testid="library-attribution">
					<SampleMediaCredit locale={locale} />
				</div>
			)}
		</div>
	);
}
