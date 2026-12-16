"use client";

import { useT } from "../../../../lib/i18n/client";
import homeMessages from "../../../../messages/vi/home";
import {
	ArrowRight,
	CheckCircle2,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Heart,
	Layers,
	RefreshCw,
	UsersRound,
} from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Image from "next/image";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { Button } from "../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { favoritesRoute, topicHref } from "../../../../lib/app-routes";
import { pickStarterTopic } from "../../../../lib/first-run";
import { LearningError, LearningTabs } from "./learn-controls";
import { useOnlineRetry } from "../../../../lib/use-online-retry";
import {
	buildCategoryTree,
	clearCategoryTreeCache,
	decodeTopicPage,
	loadCategoryTreeCached,
	loadTopicProgress,
	type GroupedTopicCard,
	groupTopicsByParent,
	type TopicProgressEntry,
	topicColumns,
	topicInitials,
	topicGroupImage,
	topicSearch,
	writeTopicPositionCache,
} from "./learning-hub";
import {
	type CategoryTreeNode,
	normalizeViSearch,
	paginationNumbers,
} from "./library";
import { ListSkeleton } from "./list-skeleton";
import {TeacherEntry} from '../../../../components/teacher-entry';

type Topics = NonNullable<ReturnType<typeof decodeTopicPage>>;
type Progress = Map<string, TopicProgressEntry>;
type StatusFilter = "ALL" | "ENROLLED" | "UNSTARTED";

function TopicPhoto({
	src,
	title,
	orderIndex,
	completed = false,
	compact = false,
	avatar = false,
}: {
	src?: string;
	title: string;
	orderIndex: number;
	completed?: boolean;
	compact?: boolean;
	avatar?: boolean;
}) {
	const [unavailable, setUnavailable] = useState(false);
	const hasImg = Boolean(src && !unavailable);
	const width = avatar ? 48 : compact ? 64 : 92;
	const height = avatar ? 48 : compact ? 76 : 112;
	const tone = Math.max(0, orderIndex - 1) % 6;
	const stepBadge = String(orderIndex).padStart(2, "0");
	const initials = topicInitials(title);
	const AvatarIcon = [Layers, UsersRound, Heart, Layers, UsersRound, Heart][tone];

	return (
		<span
			className={`hub-photo${avatar ? " is-avatar" : compact ? " is-compact" : ""}${hasImg ? "" : " is-placeholder"}${completed ? " is-done" : ""}`}
			data-tone={!hasImg ? String(tone) : undefined}
			data-testid={hasImg ? "topic-card-img-wrap" : "topic-card-placeholder"}
			aria-hidden="true"
		>
			{hasImg ? (
				<Image
					src={src ?? ""}
					sizes={`${width}px`}
					alt=""
					loading="lazy"
					decoding="async"
					width={width}
					height={height}
					onError={() => setUnavailable(true)}
				/>
			) : (
				<span className="hub-photo-placeholder">
					{avatar ? <AvatarIcon size={24} /> : <><span className="hub-photo-step">{completed ? <CheckCircle2 size={15} /> : stepBadge}</span><span className="hub-photo-initials">{initials}</span></>}
				</span>
			)}
		</span>
	);
}

const TopicCard = memo(function TopicCard({
	card,
	showGroupOrder,
	counts,
	compactTree = false,
}: {
	card: GroupedTopicCard;
	showGroupOrder: boolean;
	counts?: TopicProgressEntry;
	compactTree?: boolean;
}) {
  const c = useT("home");
  const difficulty = {
    [homeMessages.basic]: c("basic"),
    [homeMessages.intermediate]: c("intermediate"),
    [homeMessages.advanced]: c("advanced"),
  }[card.difficulty];
	const { topic } = card;
	const total = counts?.total ?? topic.wordCount;
	const remembered = counts?.remembered ?? 0;
	const isComplete = counts?.completed ?? (total > 0 && remembered >= total);
	const percent = counts && counts.total > 0 ? Math.round(counts.fraction * 100) : 0;

	if (compactTree) {
		return (
			<AppLink
				href={topicHref(topic.id)}
				className={`learn-child-card hub-tree-child${isComplete ? " is-done" : ""}`}
				data-enrolled={topic.enrolled || undefined}
				data-testid="hub-tree-child"
			>
				<TopicPhoto
					key={topic.imagePath ?? topic.id}
					src={topic.imagePath}
					title={showGroupOrder ? card.shortTitle : topic.name}
					orderIndex={card.orderIndex}
					completed={isComplete}
					compact
				/>
				<div className="learn-child-body">
					<div className="learn-child-eyebrow">
						{showGroupOrder && (
							<span className="hub-order-pill">{c("topic")} {card.orderIndex}/{card.groupSize}
							</span>
						)}
						<span className="hub-difficulty-pill" data-level={card.difficulty}>
							{difficulty}
						</span>
					</div>
					<h3 lang="vi">{showGroupOrder ? card.shortTitle : topic.name}</h3>
					<div className="learn-child-stats">
						<strong>{topic.wordCount} {c("words")}</strong>
						{isComplete ? (
							<span className="learn-word-status" data-stage="REMEMBERED">
								<CheckCircle2 size={11} aria-hidden="true" />{c("complete")}</span>
						) : topic.enrolled ? (
							<span className="learn-word-status" data-stage="LEARNING">{c("studying")}</span>
						) : null}
					</div>
					{(
						<div className="hub-card-progress" style={{ visibility: counts ? undefined : "hidden" }} aria-hidden={!counts || undefined}>
							<progress
								max={1}
								value={counts?.fraction ?? 0}
								aria-label={c("rememberedWords", { remembered: counts?.remembered ?? 0, total: counts?.total ?? 0 })}
							/>
							<div className="hub-card-progress-meta">
								<small>{c("remembered")} {counts?.remembered ?? 0}/{counts?.total ?? 0} {c("words")}</small>
								<span className="hub-card-percent">{percent}%</span>
							</div>
						</div>
					)}
				</div>
			</AppLink>
		);
	}

	return (
		<AppLink href={topicHref(topic.id)} className="hub-card" data-enrolled={topic.enrolled || undefined}>
			<TopicPhoto
				key={topic.imagePath ?? topic.id}
				src={topic.imagePath}
				title={card.shortTitle || topic.name}
				orderIndex={card.orderIndex}
				completed={isComplete}
			/>
			<div className="hub-card-body">
				<div className="hub-card-eyebrow">
					{showGroupOrder && (
						<span className="hub-order-pill">{c("topic")} {card.orderIndex}/{card.groupSize}
						</span>
					)}
					<span className="hub-difficulty-pill" data-level={card.difficulty}>
						{difficulty}
					</span>
				</div>
				<h2>{topic.name}</h2>
				<div className="hub-card-stats">
					<strong>{topic.wordCount} {c("words")}</strong>
					{topic.learnerCount > 0 && (
						<p className="hub-learners">
							<UsersRound size={15} aria-hidden="true" />
							{topic.learnerCount} {c("learnersEnrolled")}</p>
					)}
				</div>
				{isComplete ? (
					<span className="lib-badge hub-badge-complete">
						<CheckCircle2 size={12} aria-hidden="true" />{c("complete")}</span>
				) : (
					topic.enrolled && <span className="lib-badge">{c("studying")}</span>
				)}
				{(
					<div className="hub-card-progress" style={{ visibility: counts ? undefined : "hidden" }} aria-hidden={!counts || undefined}>
						<progress
							max={1}
							value={counts?.fraction ?? 0}
							aria-label={c("rememberedWords", { remembered: counts?.remembered ?? 0, total: counts?.total ?? 0 })}
						/>
						<div className="hub-card-progress-meta">
							<small>{c("remembered")} {counts?.remembered ?? 0}/{counts?.total ?? 0} {c("words")}</small>
							<span className="hub-card-percent">{percent}%</span>
						</div>
					</div>
				)}
			</div>
		</AppLink>
	);
});

export default function LearningHub() {
  const c = useT("home");
	const { request } = useAppAccount();
	const [search, setSearch] = useState("");
	const [query, setQuery] = useState({ search: "", page: 1 });
	const [revision, setRevision] = useState(0);
	const [topics, setTopics] = useState<Topics>();
	const [loadedSearch, setLoadedSearch] = useState("");
	const [categoryNodes, setCategoryNodes] = useState<CategoryTreeNode[]>();
	const [categoriesSettled, setCategoriesSettled] = useState(false);
	const [progress, setProgress] = useState<Progress>();
	const [busy, setBusy] = useState(true);
	const [failed, setFailed] = useState(false);
	const [selectedGroup, setSelectedGroup] = useState<string>("ALL");
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
	const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});
	const [visibleCountInGroup, setVisibleCountInGroup] = useState<Record<string, number>>({});
	const debounce = useRef<number | undefined>(undefined);

	useEffect(() => () => window.clearTimeout(debounce.current), []);

	useEffect(() => {
		const controller = new AbortController();
		const params = new URLSearchParams({ page: String(query.page), search: query.search });
		setBusy(true);
		setFailed(false);
		void request(`/api/v1/learning/topics?${params}`, decodeTopicPage, { signal: controller.signal })
			.then((data) => {
				if (!controller.signal.aborted) {
					setTopics(data);
					setLoadedSearch(query.search);
					setSelectedGroup("ALL");
					setStatusFilter("ALL");
				}
			})
			.catch(() => {
				if (!controller.signal.aborted) setFailed(true);
			})
			.finally(() => {
				if (!controller.signal.aborted) setBusy(false);
			});
		return () => controller.abort();
	}, [request, query]);

	// Read GET /api/v1/categories (cached across routes, prefetched via earlyReads) before revealing flat grid to prevent CLS.
	useEffect(() => {
		const controller = new AbortController();
		void loadCategoryTreeCached(request, { signal: controller.signal, force: revision > 0 })
			.then((nodes) => {
				if (!controller.signal.aborted && nodes) setCategoryNodes(nodes);
			})
			.catch(() => {})
			.finally(() => {
				if (!controller.signal.aborted) setCategoriesSettled(true);
			});
		return () => controller.abort();
	}, [request, revision]);

	// Flutter loads progress separately so a failed background read never blocks topic browsing.
	// biome-ignore lint/correctness/useExhaustiveDependencies: revision explicitly refreshes progress while retaining the last data.
	useEffect(() => {
		const controller = new AbortController();
		void (async () => {
			try {
				const merged = await loadTopicProgress(request, { signal: controller.signal });
				if (!controller.signal.aborted) setProgress(merged);
			} catch {
				// Silent background read; never blocks topic browsing.
			}
		})();
		return () => controller.abort();
	}, [request, revision]);

	const hasParentChildTree = useMemo(
		() => !!categoryNodes?.some((node) => !!node.parentId),
		[categoryNodes],
	);

	function submit(value: string, page = 1, forceTopics = false) {
		window.clearTimeout(debounce.current);
		if (hasParentChildTree && !forceTopics) return;
		setQuery({ search: topicSearch(value), page });
	}

	function refresh() {
		clearCategoryTreeCache();
		setRevision((value) => value + 1);
		submit(search, topicSearch(search) === query.search ? query.page : 1, true);
	}
	useOnlineRetry(failed, refresh);

	const results = topics;

	const topicMetaById = useMemo(() => {
		const map = new Map<string, { imagePath: string | undefined; learnerCount: number; enrolled: boolean }>();
		if (!topics) return map;
		for (const item of topics.items) {
			map.set(item.id, { imagePath: item.imagePath, learnerCount: item.learnerCount, enrolled: item.enrolled });
		}
		return map;
	}, [topics]);

	const allGroups = useMemo(() => {
		if (hasParentChildTree && categoryNodes) {
			return buildCategoryTree(categoryNodes, progress, topicMetaById);
		}
		return results?.items.length ? groupTopicsByParent(results.items, progress) : [];
	}, [categoryNodes, hasParentChildTree, progress, results, topicMetaById]);

	useEffect(() => {
		if (allGroups.length) writeTopicPositionCache(allGroups);
	}, [allGroups]);

	// Initialize default open state for the collapsible tree (first group open; rest collapsed so 14 parents stay scannable).
	useEffect(() => {
		if (!hasParentChildTree || !allGroups.length) return;
		setExpandedMap((prev) => {
			if (Object.keys(prev).length > 0) return prev;
			const next: Record<string, boolean> = {};
			const activeGroup = allGroups.find((g) => g.enrolledCount > 0) ?? allGroups[0];
			if (activeGroup) next[activeGroup.key] = true;
			return next;
		});
	}, [allGroups, hasParentChildTree]);

	const normalizedSearch = normalizeViSearch(search || query.search);
	const hasNamedGroups = hasParentChildTree || allGroups.some((g) => g.isGrouped && g.key !== "__other__");

	const totalTopicCount = useMemo(
		() => allGroups.reduce((sum, group) => sum + group.items.length, 0),
		[allGroups],
	);
	const enrolledCount = useMemo(
		() => allGroups.reduce((sum, group) => sum + group.enrolledCount, 0),
		[allGroups],
	);
	const hasStatusMix = totalTopicCount > 1 && enrolledCount > 0 && enrolledCount < totalTopicCount;

	const visibleGroups = useMemo(() => {
		return allGroups
			.filter((group) => selectedGroup === "ALL" || group.key === selectedGroup)
			.map((group) => {
				const parentMatches =
					hasParentChildTree && normalizedSearch.length > 0 && normalizeViSearch(group.label).includes(normalizedSearch);
				const items = group.items.filter((card) => {
					if (statusFilter === "ENROLLED" && !card.topic.enrolled) return false;
					if (statusFilter === "UNSTARTED" && card.topic.enrolled) return false;
					if (hasParentChildTree && normalizedSearch.length > 0 && !parentMatches) {
						const text = normalizeViSearch(
							`${card.topic.name} ${card.shortTitle} ${card.topic.description ?? ""}`,
						);
						if (!text.includes(normalizedSearch)) return false;
					}
					return true;
				});
				return { ...group, items };
			})
			.filter((group) => group.items.length > 0);
	}, [allGroups, hasParentChildTree, normalizedSearch, selectedGroup, statusFilter]);

	function isGroupExpanded(key: string): boolean {
		if (!hasParentChildTree) return expandedMap[key] !== false;
		if (normalizedSearch.length > 0 || selectedGroup !== "ALL") return true;
		return expandedMap[key] ?? (key === (allGroups.find((group) => group.enrolledCount > 0) ?? allGroups[0])?.key);
	}

	function toggleGroup(key: string) {
		setExpandedMap((prev) => ({ ...prev, [key]: !isGroupExpanded(key) }));
	}

	const allTreeExpanded = hasParentChildTree && visibleGroups.length > 0 && visibleGroups.every((g) => isGroupExpanded(g.key));

	function toggleAllGroups() {
		const target = !allTreeExpanded;
		const next: Record<string, boolean> = {};
		for (const group of allGroups) next[group.key] = target;
		setExpandedMap(next);
	}

	const showResultsReady = categoriesSettled && (hasParentChildTree ? !!categoryNodes : !!results);
	const showLoading = !categoriesSettled || (busy && !hasParentChildTree && !results);
	const starterTopic = useMemo(() => {
		if (!showResultsReady || enrolledCount > 0 || normalizedSearch || selectedGroup !== "ALL") return null;
		return pickStarterTopic(
			allGroups.flatMap((group) =>
				group.items.map((card) => ({
					id: card.topic.id,
					name: card.topic.name,
					wordCount: card.topic.wordCount,
					enrolled: card.topic.enrolled,
				})),
			),
		);
	}, [allGroups, enrolledCount, normalizedSearch, selectedGroup, showResultsReady]);
	const pageNumbers = !hasParentChildTree && results && results.pages > 1 ? paginationNumbers(results.page, results.pages) : [];

	return (
		<div className="app-learning-hub" data-testid="learning-hub">
			<LearningTabs selected={0} mobileSecondary />
			<TeacherEntry discovery />
			<div className="hub-page-heading">
				<h1>{c("learnSignsByTopic")}</h1>
				<div className="hub-page-actions">
					<Button asChild variant="ghost" className="hub-text-button hub-mobile-favorites">
						<AppLink href={favoritesRoute.next}>
							<Heart aria-hidden="true" />
							{c("favoriteSigns")}
						</AppLink>
					</Button>
					<Button variant="ghost" className="hub-text-button" onClick={refresh} disabled={busy}>
						<RefreshCw aria-hidden="true" />{c("refresh")}</Button>
				</div>
			</div>
			<p className="hub-intro">
				{hasParentChildTree
					? c("exploreTopicsInGroupsEachTopicHasAbout10", { topics: totalTopicCount, groups: allGroups.length })
					: c("chooseAFamiliarTopicWatchImagesAndVideosAnd")}
			</p>
			<search>
				<form
					className="hub-search"
					onSubmit={(event) => {
						event.preventDefault();
						submit(search);
					}}
				>
					<MaterialIcon name="search" className="size-6" />
					<input
						type="search"
						placeholder={c("searchTopics")}
						aria-label={c("searchTopics2")}
						value={search}
						onChange={(event) => {
							const value = event.currentTarget.value;
							setSearch(value);
							window.clearTimeout(debounce.current);
							debounce.current = window.setTimeout(() => submit(value), 350);
						}}
					/>
					<button type="submit" title={c("search")} aria-label={c("search")} className="app-header-action">
						<MaterialIcon name="arrow_forward" className="size-6" />
					</button>
				</form>
			</search>

			{showLoading && (
				<div className="hub-filter-bar" aria-hidden="true">
					<div className="hub-group-chips">
						<span className="app-skeleton-line" style={{ width: 112, height: 44, borderRadius: 999 }} />
						<span className="app-skeleton-line" style={{ width: 136, height: 44, borderRadius: 999 }} />
						<span className="app-skeleton-line" style={{ width: 124, height: 44, borderRadius: 999 }} />
					</div>
					<div className="hub-filter-right"><span className="app-skeleton-line" style={{ width: 180, height: 44 }} /></div>
				</div>
			)}

			{showResultsReady && (hasNamedGroups || hasStatusMix) && (
				<div className="hub-filter-bar" data-testid="hub-filter-bar">
					{hasNamedGroups && (
						<fieldset className="hub-group-chips" onFocus={(event) => event.target.scrollIntoView({ block: "nearest", inline: "nearest" })}>
							<legend className="sr-only">{c("filterByTopicGroup")}</legend>
							<button
								type="button"
								className="hub-filter-chip"
								aria-pressed={selectedGroup === "ALL"}
								onClick={() => setSelectedGroup("ALL")}
							>
								<span>{c("allGroups")}</span>
								<span className="hub-filter-count">{totalTopicCount}</span>
							</button>
							{allGroups.map((group) => (
								<button
									key={group.key}
									type="button"
									className="hub-filter-chip"
									aria-pressed={selectedGroup === group.key}
									onClick={() => setSelectedGroup(group.key)}
								>
									<span>{group.label}</span>
									<span className="hub-filter-count">{group.items.length}</span>
								</button>
							))}
						</fieldset>
					)}

					<div className="hub-filter-right">
						{hasStatusMix && (
							<fieldset className="hub-status-chips">
								<legend className="sr-only">{c("filterByEnrollmentStatus")}</legend>
								{(
									[
										["ALL", c("all")],
										["ENROLLED", c("studying")],
										["UNSTARTED", c("notStarted")],
									] as const
								).map(([value, label]) => (
									<button
										key={value}
										type="button"
										className="hub-status-chip"
										aria-pressed={statusFilter === value}
										onClick={() => setStatusFilter(value)}
									>
										{label}
									</button>
								))}
							</fieldset>
						)}

						{hasParentChildTree && visibleGroups.length > 1 && selectedGroup === "ALL" && !normalizedSearch && (
							<button type="button" className="hub-group-toggle" onClick={toggleAllGroups}>
								<span>{allTreeExpanded ? c("collapseAll") : c("expandAll")}</span>
								<ChevronDown size={14} className={allTreeExpanded ? "is-open" : undefined} aria-hidden="true" />
							</button>
						)}
					</div>
				</div>
			)}

			<p className="sr-only" role="status">
				{busy ? c("loadingTopics") : ""}
			</p>
			{starterTopic && (
				<section
					className="hub-first-lesson"
					aria-labelledby="hub-first-lesson-title"
					data-testid="hub-first-lesson"
				>
					<div className="hub-first-lesson-copy">
						<span className="hub-first-lesson-eyebrow">{c("suggestedFirstLesson")}</span>
						<h2 id="hub-first-lesson-title" className="hub-first-lesson-title">{c("startWithThisTopic")} {starterTopic.name}</h2>
						<p>
							{starterTopic.wordCount} {c("signsWatchSampleVideosAndPracticeYouCanLearn")}</p>
					</div>
					<Button asChild className="hub-first-lesson-cta">
						<AppLink href={topicHref(starterTopic.id)} data-testid="hub-first-lesson-cta">
							<span>{c("openFirstLesson")}</span>
							<ArrowRight size={16} aria-hidden="true" />
						</AppLink>
					</Button>
				</section>
			)}
			<section className="hub-results" aria-label={c("topic")} aria-busy={showLoading}>
				{failed && topics && <p role="status">{c("showingPreviousResults")}{loadedSearch ? ` · “${loadedSearch}”` : ""}</p>}
				{showLoading && <ListSkeleton variant="topics" />}
				{failed && (
					<LearningError
						message={topics ? c("unableToRefreshTopicsShowingThePreviouslyLoadedList") : c("unableToLoadTopicsPleaseTryAgain")}
						retry={refresh}
						busy={busy}
					/>
				)}
				{showResultsReady && totalTopicCount === 0 && (
					<div className="lib-empty" role="status">
						<MaterialIcon name="auto_stories_rounded" className="size-[58px]" />
						<h2>{query.search ? c("noResultsFound") : c("noTopicsYet")}</h2>
						<p>
							{query.search
								? c("tryAShorterSearchOrAnotherTopicName")
								: c("topicsWithPublishedSignsWillAppearHere")}
						</p>
					</div>
				)}
				{showResultsReady && totalTopicCount > 0 && visibleGroups.length === 0 && (
					<div className="lib-empty" role="status">
						<MaterialIcon name="auto_stories_rounded" className="size-12" />
						<h2>{c("noResultsFound")}</h2>
						<p>{c("tryAShorterSearchOrClearFiltersToSee")}</p>
						<Button
							variant="outline"
							className="learn-empty-action"
							onClick={() => {
								setSearch("");
								submit("");
								setSelectedGroup("ALL");
								setStatusFilter("ALL");
							}}
						>{c("viewAllTopics")}</Button>
					</div>
				)}
				{showResultsReady && visibleGroups.length > 0 && (
					<div
						data-testid="hub-topics"
						className={hasParentChildTree ? "hub-tree" : hasNamedGroups ? "hub-groups" : "hub-grid-wrap"}
					>
						{hasNamedGroups ? (
							visibleGroups.map((group) => {
								const avatarSource = topicGroupImage(allGroups.find(source => source.key === group.key) ?? group);
								const avatarOrder = Array.from(group.key).reduce((sum, ch) => sum + (ch.codePointAt(0) ?? 0), 0) % 6 + 1;
								const expanded = isGroupExpanded(group.key);
								const groupFraction = group.totalWords > 0 ? Math.min(1, group.rememberedWords / group.totalWords) : 0;
								const groupPercent = Math.round(groupFraction * 100);
								const canCollapse = hasParentChildTree || group.items.length > 4;
								const panelId = `hub-group-panel-${group.key}`;

								return (
									<section
										key={group.key}
										className={`hub-group${hasParentChildTree ? " is-tree-node" : ""}`}
										aria-label={c("topicGroup", { name: group.label })}
										data-testid={hasParentChildTree ? "hub-tree-parent" : "hub-group"}
									>
										<header className="hub-group-head">
											<div className="hub-group-meta">
												{canCollapse ? (
													<button
														type="button"
														className="hub-tree-trigger"
														aria-expanded={expanded}
														aria-controls={panelId}
														onClick={() => toggleGroup(group.key)}
													>
														<ChevronDown size={18} className={expanded ? "is-open" : undefined} aria-hidden="true" />
														<TopicPhoto key={avatarSource ?? group.key} src={avatarSource} title={group.label} orderIndex={avatarOrder} avatar />
														<span className="hub-group-copy">
															<h2 className="hub-group-title">{group.label}</h2>
															<span className="hub-group-count">
																{group.items.length} {hasParentChildTree ? c("subtopics") : c("topics")} · {group.totalWords} {c("words")}
															</span>
														</span>
													</button>
												) : (
													<div className="hub-group-static">
														<TopicPhoto key={avatarSource ?? group.key} src={avatarSource} title={group.label} orderIndex={avatarOrder} avatar />
														<div className="hub-group-copy">
															<h2 className="hub-group-title">{group.label}</h2>
															<span className="hub-group-count">
																{group.items.length} {hasParentChildTree ? c("subtopics") : c("topics")} · {group.totalWords} {c("words")}
															</span>
														</div>
													</div>
												)}
											</div>
											<div className="hub-group-right">
												{group.rememberedWords > 0 && (
													<div className="hub-group-progress">
														<progress
															max={1}
															value={groupFraction}
															aria-label={c("groupRememberedWords", { name: group.label, remembered: group.rememberedWords, total: group.totalWords })}
														/>
														<span>
															{group.rememberedWords}/{group.totalWords} {c("remembered2")} {groupPercent}%
														</span>
													</div>
												)}
												{group.parentId && (
													<AppLink
														href={topicHref(group.parentId)}
														className="hub-parent-link"
														title={c("openGroup", { name: group.label })}
													>
														<span>{c("openGroup2")}</span>
														<ArrowRight size={14} aria-hidden="true" />
													</AppLink>
												)}
												{!hasParentChildTree && canCollapse && (
													<button
														type="button"
														className="hub-group-toggle"
														aria-expanded={expanded}
														aria-controls={panelId}
														onClick={() => toggleGroup(group.key)}
													>
														<span>{expanded ? c("collapse") : c("expand")}</span>
														<ChevronDown size={15} className={expanded ? "is-open" : undefined} aria-hidden="true" />
													</button>
												)}
											</div>
										</header>
										{expanded && (() => {
											const PREVIEW_LIMIT = 6;
											const BATCH_STEP = 12;
											const currentCap = visibleCountInGroup[group.key] ?? PREVIEW_LIMIT;
											const shouldCap =
												hasParentChildTree &&
												group.items.length > currentCap;
											const displayedItems = shouldCap ? group.items.slice(0, currentCap) : group.items;
											const remainingCount = group.items.length - displayedItems.length;
											const nextReveal = Math.min(remainingCount, BATCH_STEP);
											return (
												<div id={panelId} className="hub-tree-panel">
													<div
														className={hasParentChildTree ? "learn-child-grid hub-tree-children" : "hub-grid"}
														data-columns={!hasParentChildTree ? topicColumns(displayedItems.length) : undefined}
													>
														{displayedItems.map((card) => (
															<TopicCard
																key={card.topic.id}
																card={card}
																showGroupOrder={group.key !== "__other__"}
																counts={progress?.get(card.topic.id)}
																compactTree={hasParentChildTree}
															/>
														))}
													</div>
													{shouldCap && (
														<div className="hub-tree-more-row">
															<button
																type="button"
																className="hub-tree-more-btn"
																onClick={(event) => {
																	const panel = event.currentTarget.closest(".hub-tree-panel");
																	flushSync(() => setVisibleCountInGroup((prev) => ({
																		...prev,
																		[group.key]: (prev[group.key] ?? PREVIEW_LIMIT) + BATCH_STEP,
																	})));
																	panel?.querySelectorAll<HTMLAnchorElement>(".hub-tree-children > a")[currentCap]?.focus();
																}}
															>
																<span>{c("showMore")} {nextReveal}
																	{remainingCount > nextReveal ? ` / ${remainingCount}` : ""} {c("subtopics")}</span>
																<ChevronDown size={14} aria-hidden="true" />
															</button>
															{group.parentId && (
																<AppLink href={topicHref(group.parentId)} className="hub-parent-link">
																	<span>{c("openFullGroup")}{group.items.length})</span>
																	<ArrowRight size={14} aria-hidden="true" />
																</AppLink>
															)}
														</div>
													)}
												</div>
											);
										})()}
									</section>
								);
							})
						) : (
							<div className="hub-grid" data-columns={topicColumns(visibleGroups[0].items.length)}>
								{visibleGroups[0].items.map((card) => (
									<TopicCard
										key={card.topic.id}
										card={card}
										showGroupOrder={false}
										counts={progress?.get(card.topic.id)}
									/>
								))}
							</div>
						)}
					</div>
				)}
				{!hasParentChildTree && results && results.pages > 1 && (
					<>
						<nav className="hub-pagination learn-pager-controls" aria-label={c("topicPages")}>
							<Button
								variant="ghost"
								className="hub-text-button learn-pager-nav"
								disabled={results.page <= 1}
								onClick={() => submit(query.search, results.page - 1)}
							>
								<ChevronLeft size={16} aria-hidden="true" />
								<span>{c("previousPage")}</span>
							</Button>
							<div className="learn-pager-numbers">
								{pageNumbers.map((num, idx) => {
									const prev = pageNumbers[idx - 1];
									const needsEllipsis = prev !== undefined && num - prev > 1;
									return (
										<span key={num} className="learn-pager-slot">
											{needsEllipsis && (
												<span className="learn-pager-ellipsis" aria-hidden="true">
													…
												</span>
											)}
											<button
												type="button"
												className="learn-pager-num"
												aria-current={num === results.page ? "page" : undefined}
												aria-label={c("pageNumber", { page: num })}
												onClick={() => {
													if (num !== results.page) submit(query.search, num);
												}}
											>
												{num}
											</button>
										</span>
									);
								})}
							</div>
							<span className="learn-pager-compact-label">
								{c("pageOf", { page: results.page, pages: results.pages })}
							</span>
							<Button
								variant="ghost"
								className="hub-text-button learn-pager-nav"
								disabled={results.page >= results.pages}
								onClick={() => submit(query.search, results.page + 1)}
							>
								<span>{c("nextPage")}</span>
								<ChevronRight size={16} aria-hidden="true" />
							</Button>
						</nav>
						<p className="hub-pagination-total">{results.total} {c("topics10TopicsPerPage")}</p>
					</>
				)}
			</section>
		</div>
	);
}
