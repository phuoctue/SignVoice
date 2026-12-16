"use client";

import "./topic-polish.css";

import {
	ArrowRight,
	BookOpen,
	CalendarClock,
	CheckCircle2,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	CircleDashed,
	Eye,
	HelpCircle,
	History,
	Info,
	Layers,
	LockKeyhole,
	MoreHorizontal,
	Play,
	RotateCcw,
	Search,
	Smartphone,
	Users,
	X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useParams, useSearchParams } from "next/navigation";
import { StudyVslNote, StudyWordMeaning } from "../../../../../../components/study-word-meaning";
import { useStudyLabel } from "../../../../../../lib/i18n/study-label";
import type learningStudy from "../../../../../../messages/vi/learningStudy";
import { useRouter } from "../../../../../../lib/i18n/app-navigation";
import { useT } from "../../../../../../lib/i18n/client";
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AppLink } from "../../../../../../components/app-link";
import { useAppAccount } from "../../../../../../components/app-session-guard";
import { Button } from "../../../../../../components/ui-app/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "../../../../../../components/ui-app/dropdown-menu";
import { MaterialIcon } from "../../../../../../components/ui-app/material-icon";
import { learningHistoryHref, reviewPlaceholderRoute, topicHref } from "../../../../../../lib/app-routes";
import { record } from "../../../../../../lib/auth-session";
import { usableDefinition } from "../../../../../../lib/learning-text";
import { notify } from "../../../../../../lib/notify";
import { LearningError, LearningRefresh } from "../../learn-controls";
import { decodeTopic, type Stage, topicPageUrl } from "../../learn-data";
import { LearningPhoto } from "../../learning-photo";
import {
	type CategoryTopicContext,
	decodeTopicPage,
	loadCategoryTreeCached,
	loadTopicProgress,
	readTopicPositionCache,
	resolveCategoryContext,
	resolveTopicPosition,
	type TopicPosition,
	type TopicProgressEntry,
	topicInitials,
	topicSearch,
} from "../../learning-hub";
import {
	type CategoryTreeNode,
	decodeTopicProgressMeta,
	deriveWordDisplayStage,
	isObjectId,
	type LibraryEntry,
	matchesTopicWord,
	normalizeViSearch,
	paginationNumbers,
	parseTopicHierarchy,
	type TopicProgressMeta,
	type WordDisplayStage,
} from "../../library";
import { isLessonUnlocked, isWordSeen, readSeenIds, seenStorageKey, type StudyWord } from "../../study-model";
import { useLearningPage } from "../../use-learning-page";

const WordPreview = dynamic(() => import("../../learn-preview").then((mod) => mod.WordPreview), { ssr: false });

function OpeningLesson() {
	const t = useT("learningStudy");
	return (
		<div className="app-learning-hub learn-topic" role="status" aria-label={t("openingLesson")}>
			<div className="learn-topic-sticky-skeleton">
				<span className="app-skeleton-line app-skeleton-title" />
				<span className="app-skeleton-line app-skeleton-mid" />
			</div>
		</div>
	);
}

const TopicStudy = dynamic(() => import("../../topic-study"), {
	ssr: false,
	loading: () => <OpeningLesson />,
});

type StudyKey = keyof typeof learningStudy;
type BaseTopicData = NonNullable<ReturnType<typeof decodeTopic>>;
type TopicData = BaseTopicData & { meta: TopicProgressMeta };
type NextLesson = { id: string; number: number; word: string; page: number };
type LearningSubFilter = "ALL" | "UNSEEN" | "IN_PROGRESS";

const UNENROLLED_PREVIEW_COUNT = 4;
const MAX_SIBLING_LOOKUP_PAGES = 3;
// Flip to true once /app/tu-dien/on-tap serves a real web review quiz instead of learning-redesign.tsx.
const WEB_REVIEW_QUIZ_READY = true;

const TOPIC_STAGE_LABELS: Record<Stage, string> = {
	ALL: "Tất cả",
	LEARNING: "Đang học",
	REMEMBERED: "Đã nhớ",
	REVIEW: "Cần ôn",
};

const DISPLAY_STAGE_LABELS: Record<WordDisplayStage, string> = {
	UNSEEN: "Chưa học",
	LEARNING: "Đang học",
	REMEMBERED: "Đã nhớ",
	REVIEW: "Cần ôn",
};

const STAGE_EXPLANATIONS: Record<Stage, string> = {
	ALL: "Toàn bộ ký hiệu trong chủ đề — bấm “Chú thích trạng thái” để xem ý nghĩa từng nhãn.",
	LEARNING: "Các từ chưa đạt “Đã nhớ”. Trả lời đúng ngay lần đầu khi luyện tập để ghi nhớ.",
	REMEMBERED: "Các từ đã trả lời đúng ngay lần đầu và sẽ tự động nhắc ôn theo lịch giãn cách.",
	REVIEW: "Các từ đến hạn ôn lại theo lịch lặp lại ngắt quãng (3 → 7 → 14 → 30 ngày).",
};

const STAGE_LEGEND: ReadonlyArray<{ stage: WordDisplayStage; label: string; desc: string }> = [
	{
		stage: "UNSEEN",
		label: "Chưa học",
		desc: "Từ bạn chưa mở bài học hoặc luyện tập lần nào.",
	},
	{
		stage: "LEARNING",
		label: "Đang học",
		desc: "Từ đã mở xem nhưng chưa trả lời đúng ngay lần đầu trong luyện tập.",
	},
	{
		stage: "REMEMBERED",
		label: "Đã nhớ",
		desc: "Từ đã trả lời đúng ngay lần đầu trong phần luyện tập.",
	},
	{
		stage: "REVIEW",
		label: "Cần ôn",
		desc: "Từ đã nhớ đã đến ngày ôn tập định kỳ (lặp lại ngắt quãng).",
	},
];

const STAGE_ORDER: readonly Stage[] = ["ALL", "LEARNING", "REMEMBERED", "REVIEW"];

function decodeTopicWithMeta(value: unknown): TopicData | undefined {
	const base = decodeTopic(value);
	if (!base) return undefined;
	return { ...base, meta: decodeTopicProgressMeta(value) };
}

function stageCount(summary: TopicData["summary"], item: Stage): number {
	if (item === "ALL") return summary.total;
	if (item === "LEARNING") return summary.learning;
	if (item === "REMEMBERED") return summary.remembered;
	return summary.review;
}

function isRowUnlocked(
	words: readonly StudyWord[],
	index: number,
	stage: Stage,
	page: number,
	seenIds: ReadonlySet<string>,
): boolean {
	const word = words[index];
	if (!word) return false;
	if (isWordSeen(word, seenIds)) return true;
	if (stage === "ALL") return isLessonUnlocked(words, index, seenIds);
	if (stage === "LEARNING") return page === 1 && words.slice(0, index).every((item) => isWordSeen(item, seenIds));
	return true;
}

type StudyT = (key: StudyKey, values?: Record<string, string | number>) => string;

function emptyCopy(stage: Stage, rememberedCount: number, t: StudyT): { title: string; body: string } {
	if (stage === "REVIEW") {
		return {
			title: t("noWordsDueForReview"),
			body:
				rememberedCount > 0
					? t("youVeRememberedOtherAnd", { count: rememberedCount })
					: t("wordsWillAppearHereAutomatically"),
		};
	}
	if (stage === "LEARNING") {
		return {
			title: t("noUnrememberedWordsLeft"),
			body: t("youVeRememberedEveryLesson"),
		};
	}
	if (stage === "REMEMBERED") {
		return {
			title: t("noRememberedWordsYet"),
			body: t("openALessonAndAnswer"),
		};
	}
	return {
		title: t("thisTopicHasNoSigns"),
		body: t("thisTopicHasNoContent"),
	};
}

function StageGlyph({ stage }: { stage: WordDisplayStage }) {
	if (stage === "REMEMBERED") return <CheckCircle2 size={12} aria-hidden="true" />;
	if (stage === "REVIEW") return <RotateCcw size={12} aria-hidden="true" />;
	if (stage === "LEARNING") return <BookOpen size={12} aria-hidden="true" />;
	return <CircleDashed size={12} aria-hidden="true" />;
}

function TopicProgressRing({ percent, ariaLabel }: { percent: number; ariaLabel?: string }) {
	const clamped = Math.max(0, Math.min(100, percent));
	const radius = 21;
	const circumference = 2 * Math.PI * radius;
	const offset = circumference - (clamped / 100) * circumference;
	const complete = clamped >= 100;
	const inner = (
		<>
			<svg viewBox="0 0 52 52" width="52" height="52" aria-hidden="true" focusable="false">
				<circle className="learn-progress-ring-track" cx="26" cy="26" r={radius} />
				<circle
					className="learn-progress-ring-fill"
					cx="26"
					cy="26"
					r={radius}
					strokeDasharray={circumference}
					strokeDashoffset={offset}
				/>
			</svg>
			<span className="learn-progress-ring-val" aria-hidden="true">{clamped}%</span>
		</>
	);

	if (ariaLabel) {
		return (
			<div
				className={`learn-progress-ring${complete ? " is-complete" : ""}`}
				role="progressbar"
				aria-label={ariaLabel}
				aria-valuenow={clamped}
				aria-valuemin={0}
				aria-valuemax={100}
			>
				{inner}
			</div>
		);
	}

	return (
		<div className={`learn-progress-ring${complete ? " is-complete" : ""}`} aria-hidden="true">
			{inner}
		</div>
	);
}

function TopicPagination({
	page,
	pages,
	busy,
	change,
}: {
	page: number;
	pages: number;
	busy?: boolean;
	change: (nextPage: number) => void;
}) {
	const t = useT("learningStudy");
	const [jumpValue, setJumpValue] = useState(String(page));
	const jumpInputId = useId();

	useEffect(() => {
		setJumpValue(String(page));
	}, [page]);

	if (pages <= 1) return null;

	const numbers = paginationNumbers(page, pages);

	function submitJump(event: React.FormEvent) {
		event.preventDefault();
		const parsed = Number.parseInt(jumpValue.trim(), 10);
		if (!Number.isFinite(parsed)) {
			setJumpValue(String(page));
			return;
		}
		const bounded = Math.max(1, Math.min(pages, parsed));
		setJumpValue(String(bounded));
		if (bounded !== page) change(bounded);
	}

	return (
		<nav className="learn-pager" aria-label={t("wordListPagination")} data-testid="learn-pager">
			<div className="learn-pager-controls">
				<Button
					variant="ghost"
					className="hub-text-button learn-pager-nav"
					disabled={busy || page <= 1}
					onClick={() => change(page - 1)}
				>
					<ChevronLeft size={16} aria-hidden="true" />
					<span>{t("previousPage")}</span>
				</Button>

				<div className="learn-pager-numbers">
					{numbers.map((num, idx) => {
						const prev = numbers[idx - 1];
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
									disabled={busy}
									aria-current={num === page ? "page" : undefined}
									aria-label={`Trang ${num}`}
									onClick={() => {
										if (num !== page) change(num);
									}}
								>
									{num}
								</button>
							</span>
						);
					})}
				</div>

				<span className="learn-pager-compact-label" aria-live="polite">
					{t("pageOf", { page, pages })}
				</span>

				<Button
					variant="ghost"
					className="hub-text-button learn-pager-nav"
					disabled={busy || page >= pages}
					onClick={() => change(page + 1)}
				>
					<span>{t("nextPageLabel")}</span>
					<ChevronRight size={16} aria-hidden="true" />
				</Button>
			</div>

			{pages > 5 && (
				<form className="learn-pager-jump" onSubmit={submitJump}>
					<label htmlFor={jumpInputId}>{t("goToPage")}</label>
					<input
						id={jumpInputId}
						type="number"
						inputMode="numeric"
						min={1}
						max={pages}
						value={jumpValue}
						disabled={busy}
						onChange={(event) => setJumpValue(event.currentTarget.value)}
					/>
					<button type="submit" className="learn-pager-jump-btn" disabled={busy}>
						{t("go")}
					</button>
				</form>
			)}
		</nav>
	);
}

const SKELETON_KEYS = ["sk-1", "sk-2", "sk-3", "sk-4", "sk-5", "sk-6"] as const;

function WordListSkeleton({ rows = 6 }: { rows?: number }) {
	return (
		<div className="learn-word-list" aria-hidden="true" data-testid="learn-word-skeleton">
			{SKELETON_KEYS.slice(0, rows).map((key) => (
				<div className="learn-word-row learn-word-row-skeleton" key={key}>
					<span className="learn-word-thumb app-skeleton-line" />
					<div className="learn-word-body">
						<span className="app-skeleton-line app-skeleton-title" />
						<span className="app-skeleton-line app-skeleton-mid" />
					</div>
				</div>
			))}
		</div>
	);
}

const TopicWordRow = memo(function TopicWordRow({
	word,
	ordinal,
	enrolled,
	unlocked,
	displayStage,
	showBadge,
	showLearningSubBadge,
	isNextLesson,
	prevWordTitle,
	onOpen,
	onPreview,
}: {
	word: StudyWord;
	ordinal?: number;
	enrolled: boolean;
	unlocked: boolean;
	displayStage: WordDisplayStage;
	showBadge: boolean;
	showLearningSubBadge: boolean;
	isNextLesson: boolean;
	prevWordTitle?: string;
	onOpen: () => void;
	onPreview: () => void;
}) {
	const t = useT("learningStudy");
	const label = useStudyLabel();
	const definition = usableDefinition(word.definition);
	const thumbSrc = word.posterPath ?? word.imagePaths[0];
	const locked = enrolled && !unlocked;
	const lockTitle = prevWordTitle
		? t("completeLessonToUnlockThis", { word: prevWordTitle })
		: t("completeThePreviousLessonTo");

	return (
		<article
			className={`learn-word-row${locked ? " is-locked" : ""}${isNextLesson ? " is-next" : ""}`}
			data-testid="learn-word-row"
		>
			<button type="button" className="learn-word-row-main" onClick={onOpen}>
				<LearningPhoto src={thumbSrc} word={word.word} className="learn-word-thumb" />
				<span className="learn-word-body">
					<span className="learn-word-title-line">
						{ordinal !== undefined && (
							<span className="learn-word-ordinal" aria-hidden="true">
								{String(ordinal).padStart(2, "0")}
							</span>
						)}
						<strong className="learn-word-title">{word.word}</strong>
						{isNextLesson && <span className="learn-word-next-pill">{t("next")}</span>}
					</span>
					<StudyWordMeaning meaning={word.meaningEn} definition={definition} className="learn-word-def" />
					{(showBadge || showLearningSubBadge || locked || !enrolled) && (
						<span className="learn-word-meta">
							{showBadge && (
								<span className="learn-word-status" data-stage={displayStage}>
									<StageGlyph stage={displayStage} />
									{label(DISPLAY_STAGE_LABELS[displayStage])}
								</span>
							)}
							{!showBadge && showLearningSubBadge && (
								<span className="learn-word-substatus" data-display-stage={displayStage}>
									<StageGlyph stage={displayStage} />
									{label(DISPLAY_STAGE_LABELS[displayStage])}
								</span>
							)}
							{locked && (
								<span className="learn-word-lock" title={lockTitle}>
									<LockKeyhole size={12} aria-hidden="true" />
									{t("unlocksAfterThePreviousLesson")}
									<span className="learn-word-lock-preview">{t("quickViewInline")}</span>
								</span>
							)}
							{!enrolled && <span className="learn-word-hint">{t("quickViewArrow")}</span>}
						</span>
					)}
				</span>
			</button>

			{enrolled && (
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<button
							type="button"
							className="learn-word-row-menu"
							aria-label={t("optionsFor", { word: word.word })}
							title={t("options")}
						>
							<MoreHorizontal size={18} aria-hidden="true" />
						</button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem onSelect={onPreview}>
							<Eye size={16} aria-hidden="true" />
							{t("quickViewOfSign")}
						</DropdownMenuItem>
						<DropdownMenuItem asChild>
							<AppLink href={learningHistoryHref(word.id)}>
								<History size={16} aria-hidden="true" />
								{t("historyForThisWord")}
							</AppLink>
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</article>
	);
});

function TopicPositionBar({ position }: { position?: TopicPosition }) {
	const t = useT("learningStudy");
	if (!position) return null;
	return (
		<div className="learn-topic-position" data-testid="learn-topic-position">
			<div className="learn-topic-position-left">
				{position.parentId && (
					<nav className="learn-breadcrumb" aria-label={t("topicBreadcrumb")} data-testid="learn-breadcrumb">
						<AppLink href="/app/tu-dien">{t("dictionary")}</AppLink>
						<ChevronRight size={13} aria-hidden="true" />
						<AppLink href={topicHref(position.parentId)}>{position.groupName}</AppLink>
					</nav>
				)}
				<span className="learn-topic-position-pill">
					<Layers size={13} aria-hidden="true" />
					{position.parentId
						? t("topic", { index: position.index, total: position.total })
						: t("topicIn", { index: position.index, total: position.total, group: position.groupName })}
				</span>
			</div>
			{(position.prev || position.next) && (
				<nav className="learn-topic-siblings" aria-label={t("quickJumpBetweenTopicsIn")}>
					{position.prev && (
						<AppLink
							href={topicHref(position.prev.id)}
							className="learn-sibling-link"
							title={t("previousTopic", { name: position.prev.name })}
						>
							<ChevronLeft size={14} aria-hidden="true" />
							<span>{t("previous")}</span>
						</AppLink>
					)}
					{position.next && (
						<AppLink
							href={topicHref(position.next.id)}
							className="learn-sibling-link"
							title={t("nextTopic", { name: position.next.name })}
						>
							<span>{t("next2")}</span>
							<ChevronRight size={14} aria-hidden="true" />
						</AppLink>
					)}
				</nav>
			)}
		</div>
	);
}

type ParentChildFilter = "ALL" | "IN_PROGRESS" | "UNSTARTED" | "DONE";
const PARENT_PAGE_SIZE = 12;

function ParentChildMedia({
	src,
	title,
	orderIndex,
	isDone,
}: {
	src?: string;
	title: string;
	orderIndex: number;
	isDone: boolean;
}) {
	const [failed, setFailed] = useState(false);
	const hasImg = Boolean(src && !failed);
	const tone = Math.max(0, orderIndex - 1) % 6;
	return (
		<span
			className={`hub-photo is-compact${hasImg ? "" : " is-placeholder"}${isDone ? " is-done" : ""}`}
			data-tone={!hasImg ? String(tone) : undefined}
			aria-hidden="true"
		>
			{hasImg ? (
				// biome-ignore lint/performance/noImgElement: Managed photos are served by Express.
				<img src={src} alt="" loading="lazy" decoding="async" width={64} height={76} onError={() => setFailed(true)} />
			) : (
				<span className="hub-photo-placeholder">
					<span className="hub-photo-step">{isDone ? <CheckCircle2 size={15} /> : String(orderIndex).padStart(2, "0")}</span>
					<span className="hub-photo-initials">{topicInitials(title)}</span>
				</span>
			)}
		</span>
	);
}

function ParentTopicView({
	context,
	progress,
}: {
	context: Extract<CategoryTopicContext, { kind: "parent" }>;
	progress?: ReadonlyMap<string, TopicProgressEntry>;
	learners?: number;
}) {
	const t = useT("learningStudy");
	const appT = useT("app");
	const [query, setQuery] = useState("");
	const [statusFilter, setStatusFilter] = useState<ParentChildFilter>("ALL");
	const [visibleCount, setVisibleCount] = useState(PARENT_PAGE_SIZE);
	const childGrid = useRef<HTMLDivElement>(null);
	const searchId = useId();

	const stats = useMemo(() => {
		let totalWords = 0;
		let rememberedWords = 0;
		let completedCount = 0;
		let enrolledCount = 0;
		let nextChild = context.children[0];
		let foundNext = false;

		for (const child of context.children) {
			const prog = progress?.get(child.id);
			const total = prog?.total ?? child.wordCount;
			const remembered = prog?.remembered ?? 0;
			const isDone = prog?.completed ?? (total > 0 && remembered >= total);
			totalWords += total;
			rememberedWords += remembered;
			if (prog?.enrolled ?? !!prog) enrolledCount++;
			if (isDone) completedCount++;
			if (!foundNext && !isDone) {
				nextChild = child;
				foundNext = true;
			}
		}

		const percent = totalWords > 0 ? Math.round((rememberedWords / totalWords) * 100) : 0;
		return { totalWords, rememberedWords, completedCount, enrolledCount, percent, nextChild };
	}, [context.children, progress]);

	const filteredChildren = useMemo(() => {
		const needle = normalizeViSearch(query);
		return context.children.filter((child) => {
			const prog = progress?.get(child.id);
			const total = prog?.total ?? child.wordCount;
			const remembered = prog?.remembered ?? 0;
			const isDone = prog?.completed ?? (total > 0 && remembered >= total);
			const isStarted = (prog?.enrolled ?? !!prog) && !isDone;
			const isUnstarted = !(prog?.enrolled ?? !!prog);
			if (statusFilter === "DONE" && !isDone) return false;
			if (statusFilter === "IN_PROGRESS" && !isStarted) return false;
			if (statusFilter === "UNSTARTED" && !isUnstarted) return false;
			if (needle) {
				const haystack = normalizeViSearch(`${child.name} ${child.shortTitle} ${child.description ?? ""}`);
				if (!haystack.includes(needle)) return false;
			}
			return true;
		});
	}, [context.children, progress, query, statusFilter]);

	return (
		<div className="learn-parent-view" data-testid="learn-parent-topic">
			<header className="learn-parent-hero">
				<div className="learn-topic-head">
					<div className="learn-topic-head-left">
						<TopicProgressRing
							percent={stats.percent}
							ariaLabel={t("rememberedOfSignsIn", {
								remembered: stats.rememberedWords,
								total: stats.totalWords,
								parent: context.parent.name,
							})}
						/>
						<div className="learn-topic-head-info">
							<div className="learn-topic-title-row">
								<h2>{context.parent.name}</h2>
							</div>
							<p className="learn-parent-stats-line">
								{t("parentStatsLine", {
									remembered: stats.rememberedWords,
									total: stats.totalWords,
									subtopics: context.children.length,
									completed: stats.completedCount,
								})}
							</p>
						</div>
					</div>

					{stats.nextChild && (
						<div className="learn-parent-continue" data-testid="parent-continue-row">
							<div className="learn-parent-continue-copy">
								<span className="learn-parent-continue-kicker">{appT("nextUpLabel")}</span>
								<span className="learn-parent-continue-topic" title={stats.nextChild.shortTitle}>
									{stats.nextChild.shortTitle}
								</span>
							</div>
							<Button className="learn-action learn-topic-cta" asChild>
								<AppLink
									href={topicHref(stats.nextChild.id)}
									aria-label={appT("continueAccessibleTopicOnly", { topic: stats.nextChild.shortTitle })}
									title={appT("continueAccessibleTopicOnly", { topic: stats.nextChild.shortTitle })}
								>
									<span className="learn-topic-cta-label">{appT("continueLearning")}</span>
									<ArrowRight size={16} aria-hidden="true" />
								</AppLink>
							</Button>
						</div>
					)}
				</div>
			</header>

			<div className="learn-topic-tools">
				<div className="learn-topic-search">
					<label htmlFor={searchId} className="sr-only">
						{t("searchSubtopicsIn", { parent: context.parent.name })}</label>
					<Search size={16} aria-hidden="true" />
					<input
						id={searchId}
						type="search"
						value={query}
						onChange={(event) => setQuery(event.currentTarget.value)}
						placeholder={t("searchOther", { count: context.children.length })}
					/>
					{query && (
						<button
							type="button"
							className="learn-topic-search-clear"
							aria-label={t("clearSubtopicSearch")}
							onClick={() => setQuery("")}
						>
							<X size={15} aria-hidden="true" />
						</button>
					)}
				</div>

				<fieldset
					className="learn-subfilter is-horizontal"
					onFocus={(event) => event.target.scrollIntoView({ block: "nearest", inline: "nearest" })}
				>
					<legend className="sr-only">{t("filterSubtopicsByProgress")}</legend>
					{(
						[
							["ALL", t("all2", { count: context.children.length })],
							["IN_PROGRESS", t("learning")],
							["UNSTARTED", t("notStarted")],
							["DONE", t("completed2", { count: stats.completedCount })],
						] as const
					).map(([value, label]) => (
						<button
							key={value}
							type="button"
							className="learn-subfilter-btn"
							aria-pressed={statusFilter === value}
							onClick={() => setStatusFilter(value)}
						>
							{label}
						</button>
					))}
				</fieldset>
			</div>

			{filteredChildren.length === 0 ? (
				<div className="lib-empty learn-topic-empty" role="status">
					<span className="learn-topic-empty-icon" aria-hidden="true">
						<Search size={24} />
					</span>
					<h3>{t("noMatchingSubtopicsFound")}</h3>
					<p>{t("tryAnotherKeywordOrReset", { count: context.children.length })}</p>
					<Button
						variant="outline"
						className="learn-empty-action"
						onClick={() => {
							setQuery("");
							setStatusFilter("ALL");
						}}
					>
						{t("showAllSubtopics")}
					</Button>
				</div>
			) : (
				<>
					<div ref={childGrid} className="learn-child-grid" data-testid="learn-child-grid">
						{filteredChildren.slice(0, visibleCount).map((child) => {
							const prog = progress?.get(child.id);
							const total = prog?.total ?? child.wordCount;
							const remembered = prog?.remembered ?? 0;
							const pct = total > 0 ? Math.round((remembered / total) * 100) : 0;
							const isDone = prog?.completed ?? (total > 0 && remembered >= total);
							const isStarted = (prog?.enrolled ?? !!prog) && !isDone;
							const isRecommended = stats.nextChild?.id === child.id && !isDone;

							return (
								<AppLink
									key={child.id}
									href={topicHref(child.id)}
									className={`learn-child-card${isRecommended ? " is-next" : ""}${isDone ? " is-done" : ""}`}
									data-testid="learn-child-card"
								>
									<ParentChildMedia
										src={child.imagePath}
										title={child.shortTitle}
										orderIndex={child.orderIndex}
										isDone={isDone}
									/>
									<div className="learn-child-body">
										<div className="learn-child-eyebrow">
											<span className="hub-order-pill">
												{t("topic", { index: child.orderIndex, total: context.children.length })}</span>
											<span className="hub-difficulty-pill" data-level={child.difficulty}>
												{child.difficulty}
											</span>
											{isRecommended && <span className="learn-word-next-pill">{t("next")}</span>}
										</div>
										<h3>{child.shortTitle}</h3>
										<div className="learn-child-stats">
											<strong>{t("other7", { count: child.wordCount })}</strong>
											{isDone ? (
												<span className="learn-word-status" data-stage="REMEMBERED">
													<CheckCircle2 size={11} aria-hidden="true" />
													{t("completed3")}
												</span>
											) : isStarted ? (
												<span className="learn-word-status" data-stage="LEARNING">
													{t("learning")}
												</span>
											) : (
												<span className="learn-word-status" data-stage="UNSEEN">
													{t("notStarted")}
												</span>
											)}
										</div>
										<div className="hub-card-progress">
											<progress
												max={total || 1}
												value={remembered}
												aria-label={t("wordsRemembered2", { name: child.shortTitle, remembered: remembered, total: total })}
											/>
											<div className="hub-card-progress-meta">
												<small>
													{t("wordsRemembered3", { remembered: remembered, total: total })}
												</small>
												<span className="hub-card-percent">{pct}%</span>
											</div>
										</div>
									</div>
								</AppLink>
							);
						})}
					</div>
					{filteredChildren.length > visibleCount && (
						<div className="hub-tree-more-row">
							<button
								type="button"
								className="hub-tree-more-btn"
								onClick={() => {
									flushSync(() => setVisibleCount((prev) => prev + PARENT_PAGE_SIZE));
									childGrid.current?.querySelectorAll<HTMLAnchorElement>("a")[visibleCount]?.focus();
								}}
							>
								<span>
									{t("showMoreOfSubtopics", { shown: Math.min(PARENT_PAGE_SIZE, filteredChildren.length - visibleCount), remaining: filteredChildren.length - visibleCount })}
								</span>
								<ChevronDown size={14} aria-hidden="true" />
							</button>
						</div>
					)}
				</>
			)}
		</div>
	);
}

function Topic({ id, assignmentId }: { id: string; assignmentId?: string }) {
	const t = useT("learningStudy");
	const label = useStudyLabel();
	const { id: accountId, request } = useAppAccount();
	const storageKey = seenStorageKey(accountId, id);
	const [seenIds, setSeenIds] = useState(() => readSeenIds(storageKey));
	useEffect(() => {
		const refreshSeen = () => setSeenIds(readSeenIds(storageKey));
		const onStorage = (event: StorageEvent) => {
			if (event.key === storageKey) refreshSeen();
		};
		refreshSeen();
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, [storageKey]);

	const router = useRouter();
	const [page, setPage] = useState(1);
	const [stage, setStage] = useState<Stage>("ALL");
	const [wordQuery, setWordQuery] = useState("");
	const [learningSubFilter, setLearningSubFilter] = useState<LearningSubFilter>("ALL");
	const [hasUnseenSummary, setHasUnseenSummary] = useState(false);
	const [legendOpen, setLegendOpen] = useState(false);
	const [preview, setPreview] = useState<LibraryEntry>();
	const [saving, setSaving] = useState("");
	const [writeError, setWriteError] = useState("");
	const [cachedTopic, setCachedTopic] = useState<Pick<TopicData, "name" | "learners" | "enrolled" | "summary">>();
	const [nextLesson, setNextLesson] = useState<NextLesson>();
	const [categoryNodes, setCategoryNodes] = useState<CategoryTreeNode[]>();
	const [childProgress, setChildProgress] = useState<Map<string, TopicProgressEntry>>();
	const [position, setPosition] = useState<TopicPosition | undefined>(() => readTopicPositionCache(id));
	const active = useRef<AbortController>(null);
	const legendId = useId();
	const searchId = useId();

	const decode = useCallback((value: unknown) => decodeTopicWithMeta(value), []);
	const { data, busy, failed, reload } = useLearningPage(
    stage === "LEARNING" && learningSubFilter === "UNSEEN" && hasUnseenSummary
      ? `/api/v1/learning/topics/${id}?page=${page}&stage=UNSEEN&inlineThumbs=0${assignmentId ? `&assignmentId=${assignmentId}` : ""}`
      : topicPageUrl(id, page, stage, assignmentId), decode);

	useEffect(() => () => active.current?.abort(), []);
	useEffect(() => {
		if (data && page > data.pages) setPage(data.pages);
	}, [data, page]);

	// Fetch active category tree once (cached across routes, non-blocking) to resolve parent landing page & child breadcrumb/position.
	useEffect(() => {
		const controller = new AbortController();
		void loadCategoryTreeCached(request, { signal: controller.signal })
			.then((nodes) => {
				if (!controller.signal.aborted && nodes) setCategoryNodes(nodes);
			})
			.catch(() => {});
		return () => controller.abort();
	}, [request]);

	const categoryContext = useMemo(
		() => (categoryNodes ? resolveCategoryContext(id, categoryNodes) : undefined),
		[categoryNodes, id],
	);

	// Load learner's enrolled progress pages when viewing a parent topic so child cards show live progress.
	useEffect(() => {
		if (categoryContext?.kind !== "parent") return;
		const controller = new AbortController();
		void (async () => {
			try {
				const merged = await loadTopicProgress(request, { parentId: id, signal: controller.signal });
				if (!controller.signal.aborted) setChildProgress(merged);
			} catch {
				// Best-effort progress read on parent overview.
			}
		})();
		return () => controller.abort();
	}, [categoryContext?.kind, request, id]);

	const topicName = data?.name ?? cachedTopic?.name;

	// Use exact parentId context from GET /api/v1/categories when present; otherwise fall back to prefix sibling lookup.
	useEffect(() => {
		if (categoryContext?.kind === "child") {
			setPosition({
				index: categoryContext.index,
				total: categoryContext.total,
				groupName: categoryContext.parent.name,
				parentId: categoryContext.parent.id,
				shortTitle: categoryContext.shortTitle,
				...(categoryContext.prev ? { prev: { id: categoryContext.prev.id, name: categoryContext.prev.name } } : {}),
				...(categoryContext.next ? { next: { id: categoryContext.next.id, name: categoryContext.next.name } } : {}),
			});
			return;
		}
		if (categoryContext?.kind === "parent") {
			setPosition(undefined);
			return;
		}
		if (!topicName) return;
		const parsed = parseTopicHierarchy(topicName);
		if (!parsed.group) {
			setPosition(undefined);
			return;
		}
		const fallbackExplicit = resolveTopicPosition(id, topicName, []);
		if (fallbackExplicit) setPosition((prev) => prev ?? fallbackExplicit);

		const controller = new AbortController();
		const searchTerm = topicSearch(parsed.group);
		if (!searchTerm) return () => controller.abort();

		void (async () => {
			try {
				const collected: Array<{ id: string; name: string }> = [];
				let pagesToRead = 1;
				for (let p = 1; p <= Math.min(pagesToRead, MAX_SIBLING_LOOKUP_PAGES); p++) {
					const params = new URLSearchParams({ page: String(p), search: searchTerm });
					const result = await request(`/api/v1/learning/topics?${params}`, decodeTopicPage, {
						signal: controller.signal,
					});
					if (controller.signal.aborted || !result) return;
					pagesToRead = result.pages;
					for (const item of result.items) {
						collected.push({ id: item.id, name: item.name });
					}
				}
				if (controller.signal.aborted) return;
				const resolved = resolveTopicPosition(id, topicName, collected);
				if (resolved) setPosition(resolved);
			} catch {
				// Best-effort hierarchy indicator; never blocks topic reading.
			}
		})();

		return () => controller.abort();
	}, [categoryContext, id, request, topicName]);

	useEffect(() => {
		if (!data) return;
		setHasUnseenSummary(data.meta.unseen !== undefined);
		setCachedTopic({
			name: data.name,
			learners: data.learners,
			enrolled: data.enrolled,
			summary: data.summary,
		});
		if (data.summary.learning === 0) {
			setNextLesson(undefined);
			return;
		}
		if (stage === "ALL") {
			const idx = data.items.findIndex((item) => !isWordSeen(item, seenIds));
			if (idx >= 0) {
				const found = data.items[idx];
				const number = (data.page - 1) * data.pageSize + idx + 1;
				setNextLesson((prev) =>
					!prev || data.page === 1 || number <= prev.number
						? { id: found.id, number, word: found.word, page: data.page }
						: prev,
				);
			} else {
				setNextLesson((prev) => (prev?.page === data.page ? undefined : prev));
			}
		}
	}, [data, seenIds, stage]);

	function filter(next: Stage) {
		setStage(next);
		setPage(1);
		setWordQuery("");
		setLearningSubFilter("ALL");
	}

	function changePage(nextPage: number) {
		setPage(nextPage);
		setWordQuery("");
		setLearningSubFilter("ALL");
	}

	async function write(key: string, message: string, action: (signal: AbortSignal) => Promise<void>) {
		if (active.current) return;
		const controller = new AbortController();
		active.current = controller;
		setSaving(key);
		setWriteError("");
		try {
			await action(controller.signal);
		} catch {
			if (!controller.signal.aborted) {
				setWriteError(message);
				notify.error(message);
			}
		} finally {
			if (!controller.signal.aborted) {
				active.current = null;
				setSaving("");
			}
		}
	}

	function start() {
		void write("start", t("couldnTOpenTheLesson"), async (signal) => {
			if (!topicMeta?.enrolled) {
				await request(`/api/v1/learning/topics/${id}/start`, record, {
					method: "POST",
					...(assignmentId ? { body: { assignmentId } } : {}),
					signal,
				});
			}
			const params = new URLSearchParams({ topic: id });
			if (assignmentId) params.set("assignmentId", assignmentId);
			if (!signal.aborted) router.push(`/app/tu-dien/dang-hoc?${params.toString()}`);
		});
	}

	function openStudyWord(word: StudyWord) {
		const params = new URLSearchParams({ topic: id, word: word.id });
		if (assignmentId) params.set("assignmentId", assignmentId);
		const studyPage = stage === "ALL" ? data?.page : word.studyPage;
		if (!studyPage) {
			setPreview(word);
			return;
		}
		params.set("page", String(studyPage));
		router.push(`/app/tu-dien/dang-hoc?${params.toString()}`);
	}

	const topicMeta = data ?? cachedTopic;
	const enrolled = topicMeta?.enrolled === true;
	const summary = topicMeta?.summary;
	const disabled = busy || !!saving;
	const percent = summary && summary.total > 0 ? Math.round((summary.remembered / summary.total) * 100) : 0;

	const showQuizCta = WEB_REVIEW_QUIZ_READY && enrolled && (summary?.review ?? 0) > 0;
	const primaryCtaLabel = (() => {
		if (saving === "start") return t("opening");
		if (!enrolled) return t("startLearning");
		if (showQuizCta && summary) return t("reviewOther", { count: summary.review });
		if (nextLesson) return t("learnNext");
		if ((summary?.learning ?? 0) > 0) return t("continueLearning");
		return t("reviewLesson");
	})();

	const offset = ((data?.page ?? page) - 1) * (data?.pageSize ?? 20);

	const decoratedItems = useMemo(() => {
		if (!data) return [];
		const progressedIds = data.meta.progressedIds;
		return data.items.map((word, index) => {
			const unlocked = isRowUnlocked(data.items, index, stage, data.page, seenIds);
			const displayStage = deriveWordDisplayStage({ ...word, displayStage: data.meta.displayStages.get(word.id) }, seenIds, progressedIds.has(word.id));
			const prevWordTitle = index > 0 ? data.items[index - 1]?.word : undefined;
			return { word, index, unlocked, displayStage, prevWordTitle };
		});
	}, [data, seenIds, stage]);

	const pageLearningBreakdown = useMemo(() => {
		let unseen = 0;
		let inProgress = 0;
		for (const item of decoratedItems) {
			if (item.displayStage === "UNSEEN") unseen++;
			else if (item.displayStage === "LEARNING") inProgress++;
		}
		return { unseen, inProgress };
	}, [decoratedItems]);

	const visibleItems = useMemo(() => {
		return decoratedItems.filter(({ word, displayStage }) => {
			if (stage === "LEARNING" && learningSubFilter === "UNSEEN" && displayStage !== "UNSEEN") return false;
			if (stage === "LEARNING" && learningSubFilter === "IN_PROGRESS" && displayStage !== "LEARNING") return false;
			if (wordQuery.trim() && !matchesTopicWord(word, wordQuery)) return false;
			return true;
		});
	}, [decoratedItems, learningSubFilter, stage, wordQuery]);

	const singlePageExactBreakdown =
		data?.meta.unseen !== undefined
      ? { unseen: data.meta.unseen, inProgress: Math.max(0, data.summary.learning - data.meta.unseen) }
      : data && data.pages === 1 && stage === "ALL"
			? {
					unseen: pageLearningBreakdown.unseen,
					inProgress: pageLearningBreakdown.inProgress,
				}
			: undefined;

	const segmentPercentages = useMemo(() => {
		const total = summary?.total || 0;
		if (total === 0 || !summary) return { remembered: 0, review: 0, inProgress: 0 };
		const remembered = (summary.remembered / total) * 100;
		const review = (summary.review / total) * 100;
		const inProgressCount = singlePageExactBreakdown
			? singlePageExactBreakdown.inProgress
			: Math.min(summary.learning, seenIds.size);
		const inProgress = (inProgressCount / total) * 100;
		return { remembered, review, inProgress };
	}, [seenIds.size, singlePageExactBreakdown, summary]);

	const hasLocalFilter = wordQuery.trim().length > 0 || (stage === "LEARNING" && learningSubFilter !== "ALL");
	const nextHighlightId = nextLesson?.id ?? decoratedItems.find((item) => item.unlocked && item.word.stage === "LEARNING")?.word.id;

	const isParentOverview = categoryContext?.kind === "parent" && (summary?.total ?? 0) === 0;

	return (
		<div className="app-learning-hub learn-topic" data-testid="learn-topic">
			<LearningRefresh
				title={isParentOverview ? categoryContext.parent.name : (topicMeta?.name ?? t("signTopic"))}
				refresh={reload}
				busy={disabled}
			/>

			{writeError && (
				<p className="hub-error learn-topic-alert" role="alert">
					{writeError}
				</p>
			)}

			{!topicMeta && !isParentOverview && busy && (
				<div className="learn-topic-loading" role="status" aria-label={t("loadingTopic")}>
					<div className="learn-topic-sticky-skeleton">
						<span className="app-skeleton-line app-skeleton-title" />
						<span className="app-skeleton-line app-skeleton-mid" />
					</div>
					<WordListSkeleton rows={6} />
				</div>
			)}

			{failed && !topicMeta && !isParentOverview && (
				<div className="learn-topic-error-state">
					<LearningError message={t("couldnTLoadTheTopic")} retry={reload} />
				</div>
			)}

			{isParentOverview && (
				<ParentTopicView
					context={categoryContext}
					progress={childProgress}
					learners={topicMeta?.learners ?? 0}
				/>
			)}

			{!isParentOverview && topicMeta && !enrolled && data && (
				<div className="learn-topic-unenrolled" data-testid="learn-topic-unenrolled">
					<section className="learn-topic-intro-card" aria-label={t("aboutThisTopic")}>
						{!!data.items.length && (
							<LearningPhoto
								src={data.items[0].posterPath ?? data.items[0].imagePaths[0]}
								word={data.name}
								className="learn-topic-intro-media"
							/>
						)}
						<div className="learn-topic-intro-body">
							<TopicPositionBar position={position} />
							<h2>{data.name}</h2>
							<p className="learn-topic-intro-stats">
								<span>
									<BookOpen size={15} aria-hidden="true" />
									{t("other4", { count: data.summary.total })}
								</span>
								<span>
									<Users size={15} aria-hidden="true" />
									{t("other6", { count: data.learners })}
								</span>
							</p>
							<p className="learn-topic-intro-desc">
								{data.meta.description ??
									t("learnEachSignWithSample")}
							</p>
							<Button
								className="learn-action learn-topic-cta"
								disabled={disabled || data.summary.total === 0}
								onClick={start}
							>
								<Play size={17} aria-hidden="true" />
								{saving === "start" ? t("opening") : t("startLearning")}
							</Button>
						</div>
					</section>

					{data.items.length === 0 ? (
						<div className="lib-empty learn-topic-empty" role="status">
							<MaterialIcon name="auto_stories_rounded" className="size-12" />
							<h3>{t("thisTopicHasNoSigns")}</h3>
							<p>{t("thisTopicHasNoContent")}</p>
						</div>
					) : (
						<section className="learn-topic-preview-section" aria-label={t("previewSignsInThisTopic")}>
							<div className="learn-topic-preview-head">
								<h3>{t("previewSigns")}</h3>
								<span>
									{t("showingWords", { shown: Math.min(UNENROLLED_PREVIEW_COUNT, data.items.length), total: data.summary.total })}
								</span>
							</div>
							<div className="learn-word-list">
								{data.items.slice(0, UNENROLLED_PREVIEW_COUNT).map((word, index) => (
									<TopicWordRow
										key={word.id}
										word={word}
										ordinal={index + 1}
										enrolled={false}
										unlocked={false}
										displayStage="UNSEEN"
										showBadge={false}
										showLearningSubBadge={false}
										isNextLesson={false}
										onOpen={() => setPreview(word)}
										onPreview={() => setPreview(word)}
									/>
								))}
							</div>
							{data.summary.total > UNENROLLED_PREVIEW_COUNT && (
								<p className="learn-topic-preview-note">
									{t("selectStartLearningToOpen", { count: data.summary.total })}
								</p>
							)}
						</section>
					)}
				</div>
			)}

			{!isParentOverview && topicMeta && enrolled && summary && (
				<>
					<TopicPositionBar position={position} />

					<header className="learn-topic-sticky" data-testid="learn-topic-sticky">
						<div className="learn-topic-head">
							<div className="learn-topic-head-left">
								<TopicProgressRing percent={percent} />
								<div className="learn-topic-head-info">
									<div className="learn-topic-title-row">
										<h2>{topicMeta.name}</h2>
										<span className="learn-topic-progress-text">
											<strong>
												{summary.remembered}/{summary.total}
											</strong>{t("remembered3", { percent: percent })}
										</span>
									</div>

									<div
										className="learn-topic-meter"
										role="progressbar"
										aria-valuenow={summary.remembered}
										aria-valuemin={0}
										aria-valuemax={summary.total || 1}
										aria-label={t("rememberedOfSigns", { remembered: summary.remembered, total: summary.total, percent: percent })}
									>
										{segmentPercentages.remembered > 0 && (
											<span
												className="learn-topic-meter-seg is-remembered"
												style={{ width: `${segmentPercentages.remembered}%` }}
											/>
										)}
										{segmentPercentages.review > 0 && (
											<span
												className="learn-topic-meter-seg is-review"
												style={{ width: `${segmentPercentages.review}%` }}
											/>
										)}
										{segmentPercentages.inProgress > 0 && (
											<span
												className="learn-topic-meter-seg is-learning"
												style={{ width: `${segmentPercentages.inProgress}%` }}
											/>
										)}
									</div>

									{singlePageExactBreakdown && (
										<p className="learn-topic-breakdown" data-testid="learn-topic-breakdown">
											<span>
												<i className="learn-dot is-unseen" aria-hidden="true" />
												{t("notStarted2", { count: singlePageExactBreakdown.unseen })}</span>
											<span>
												<i className="learn-dot is-learning" aria-hidden="true" />
												{t("learning2", { count: singlePageExactBreakdown.inProgress })}</span>
											<span>
												<i className="learn-dot is-remembered" aria-hidden="true" />
												{t("remembered2", { count: summary.remembered })}</span>
											{summary.review > 0 && (
												<span>
													<i className="learn-dot is-review" aria-hidden="true" />
													{t("needsReview2", { count: summary.review })}</span>
											)}
										</p>
									)}
								</div>
							</div>

							{showQuizCta ? (
								<Button className="learn-action learn-topic-cta" asChild>
									<AppLink href={`${reviewPlaceholderRoute.next}?topic=${id}`}>
										<RotateCcw size={16} aria-hidden="true" />
										<span className="learn-topic-cta-label">{primaryCtaLabel}</span>
									</AppLink>
								</Button>
							) : (
								<Button
									className="learn-action learn-topic-cta"
									disabled={disabled || summary.total === 0}
									title={nextLesson ? t("lesson3", { number: nextLesson.number, word: nextLesson.word }) : primaryCtaLabel}
									aria-description={nextLesson ? t("lesson3", { number: nextLesson.number, word: nextLesson.word }) : undefined}
									onClick={start}
								>
									<Play size={16} aria-hidden="true" />
									<span className="learn-topic-cta-label">{primaryCtaLabel}</span>
								</Button>
							)}
						</div>

						<div className="learn-stage-bar">
							<fieldset className="learn-segmented" disabled={disabled} data-testid="learn-segmented">
								<legend className="sr-only">{t("filterWordsByMemoryStatus")}</legend>
								{STAGE_ORDER.map((item) => (
									<button
										key={item}
										type="button"
										className="learn-seg-btn"
										data-stage={item}
										aria-pressed={stage === item}
										onClick={() => filter(item)}
									>
										<span>{label(TOPIC_STAGE_LABELS[item])}</span>
										<span className="learn-seg-count">{stageCount(summary, item)}</span>
									</button>
								))}
							</fieldset>

							<div className="learn-stage-explain-row" data-testid="learn-stage-explain">
								<p className="learn-stage-explain-text">
									<Info size={14} aria-hidden="true" />
									<span>{label(STAGE_EXPLANATIONS[stage])}</span>
								</p>
								<button
									type="button"
									className="learn-legend-toggle"
									aria-expanded={legendOpen}
									aria-controls={legendId}
									onClick={() => setLegendOpen((open) => !open)}
								>
									<HelpCircle size={14} aria-hidden="true" />
									<span>{t("statusLegend")}</span>
									<ChevronDown size={14} className={legendOpen ? "is-open" : undefined} aria-hidden="true" />
								</button>
							</div>

							{legendOpen && (
								<dl className="learn-stage-legend" id={legendId} data-testid="learn-stage-legend">
									{STAGE_LEGEND.map((item) => (
										<div key={item.stage} className="learn-stage-legend-item">
											<dt>
												<span className="learn-word-status" data-stage={item.stage}>
													<StageGlyph stage={item.stage} />
													{label(item.label)}
												</span>
											</dt>
											<dd>{label(item.desc)}</dd>
										</div>
									))}
								</dl>
							)}
						</div>

						{busy && <div className="lib-progress learn-topic-bar" role="progressbar" aria-label={t("loadingWordList")} />}
					</header>

					{failed && (
						<div className="learn-topic-error-state">
							<LearningError message={t("couldnTLoadTheWord")} retry={reload} />
						</div>
					)}

					{stage === "REVIEW" && summary.review > 0 && (
						<section className="learn-review-notice" aria-label={t("reviewInformation")} data-testid="learn-review-notice">
							<div className="learn-review-notice-icon" aria-hidden="true">
								{WEB_REVIEW_QUIZ_READY ? <Info size={20} /> : <Smartphone size={20} />}
							</div>
							<div className="learn-review-notice-body">
								<h3>{t("otherToReview", { count: summary.review })}</h3>
								{WEB_REVIEW_QUIZ_READY ? (
									<>
										<p>{t("reviewTheSignsRecallTheir")}</p>
										<Button className="learn-action" asChild>
											<AppLink href={`${reviewPlaceholderRoute.next}?topic=${id}`}>{t("startReviewQuiz")}</AppLink>
										</Button>
									</>
								) : (
									<p>
										{t("theWebReviewQuizIs")}
									</p>
								)}
							</div>
						</section>
					)}

					{data && data.items.length > 0 && (
						<div className="learn-topic-tools" data-testid="learn-topic-tools">
							<div className="learn-topic-search">
								<label htmlFor={searchId} className="sr-only">
									{t("findSignsInThisTopic")}
								</label>
								<Search size={16} aria-hidden="true" />
								<input
									id={searchId}
									type="search"
									value={wordQuery}
									onChange={(event) => setWordQuery(event.currentTarget.value)}
									placeholder={
										data.pages > 1 ? t("filterQuicklyOnPage", { page: data.page, pages: data.pages }) : t("searchWordsOrMeaningsIn")
									}
								/>
								{wordQuery && (
									<button
										type="button"
										className="learn-topic-search-clear"
										aria-label={t("clearSearch")}
										onClick={() => setWordQuery("")}
									>
										<X size={15} aria-hidden="true" />
									</button>
								)}
							</div>

							{stage === "LEARNING" && (data.meta.unseen ?? pageLearningBreakdown.unseen) > 0 && (
								<fieldset className="learn-subfilter">
									<legend className="sr-only">{t("sortWordsNotYetRemembered")}</legend>
									{(
										[
											["ALL", t("all2", { count: hasUnseenSummary ? summary.learning : data.items.length })],
											["UNSEEN", t("notStarted3", { count: data.meta.unseen ?? pageLearningBreakdown.unseen })],
											[
												"IN_PROGRESS",
												t("opened", { count: data.meta.unseen !== undefined
														? Math.max(0, summary.learning - data.meta.unseen)
														: pageLearningBreakdown.inProgress }),
											],
										] as const
									).map(([value, label]) => (
										<button
											key={value}
											type="button"
											className="learn-subfilter-btn"
											aria-pressed={learningSubFilter === value}
											onClick={() => { setLearningSubFilter(value); if (hasUnseenSummary) setPage(1); }}
										>
											{label}
										</button>
									))}
								</fieldset>
							)}
						</div>
					)}

					{data && hasLocalFilter && data.items.length > 0 && (
						<p className="learn-topic-filter-status" role="status">
							{t("showingWords2", { visible: visibleItems.length, total: data.items.length, where: data.pages > 1 ? t("onPage", { page: data.page, pages: data.pages }) : t("inThisTopic") })}
						</p>
					)}

					{busy && !data && <WordListSkeleton rows={6} />}

					{data && data.items.length === 0 && !busy && (
						<div
							className={`lib-empty learn-topic-empty${stage === "REVIEW" ? " is-review-empty" : ""}`}
							role="status"
							data-testid="learn-topic-empty"
						>
							<span className="learn-topic-empty-icon" aria-hidden="true">
								{stage === "REVIEW" ? (
									<CalendarClock size={28} />
								) : (
									<MaterialIcon name="check_circle_rounded" className="size-8" />
								)}
							</span>
							<h3>{emptyCopy(stage, summary.remembered, t).title}</h3>
							<p>{emptyCopy(stage, summary.remembered, t).body}</p>

							{stage === "REVIEW" && (
								<ol className="learn-srs-steps" aria-label={t("howTheReviewScheduleWorks")}>
									<li>
										<strong>{t("1LearnPractice")}</strong>
										<span>{t("answerCorrectlyOnTheFirst")}</span>
									</li>
									<li>
										<strong>{t("2ReachRemembered")}</strong>
										<span>{t("theSystemSchedulesYourReviews")}</span>
									</li>
									<li>
										<strong>{t("3AutomaticReminders")}</strong>
										<span>{t("comeBackAfter37")}</span>
									</li>
								</ol>
							)}

							<div className="learn-empty-actions">
								{stage === "REVIEW" && summary.learning > 0 && (
									<Button className="learn-action learn-empty-action" disabled={disabled} onClick={start}>
										<Play size={15} aria-hidden="true" />
										{t("learnNewWords")}
									</Button>
								)}
								{stage !== "ALL" && (
									<Button variant="outline" className="learn-empty-action" onClick={() => filter("ALL")}>
										{t("seeAllWords")}
									</Button>
								)}
							</div>
						</div>
					)}

					{data && data.items.length > 0 && visibleItems.length === 0 && !busy && (
						<div className="lib-empty learn-topic-empty" role="status" data-testid="learn-topic-search-empty">
							<span className="learn-topic-empty-icon" aria-hidden="true">
								<Search size={24} />
							</span>
							<h3>{t("noMatchingWordsFound")}</h3>
							<p>
								{data.pages > 1
									? t("noSignsMatchOnPage", { page: data.page, pages: data.pages })
									: t("tryAShorterKeywordOr")}
							</p>
							<Button
								variant="outline"
								className="learn-empty-action"
								onClick={() => {
									setWordQuery("");
									setLearningSubFilter("ALL");
								}}
							>
								{t("clearFilter")}
							</Button>
						</div>
					)}

					{data && visibleItems.length > 0 && (
						<>
							<StudyVslNote />
							<div className="learn-word-list" data-testid="learn-word-list" data-loading={busy || undefined}>
								{visibleItems.map(({ word, index, unlocked, displayStage, prevWordTitle }) => (
									<TopicWordRow
										key={word.id}
										word={word}
										ordinal={stage === "ALL" ? offset + index + 1 : undefined}
										enrolled
										unlocked={unlocked}
										displayStage={displayStage}
										showBadge={stage === "ALL"}
										showLearningSubBadge={stage === "LEARNING"}
										isNextLesson={stage === "ALL" && word.id === nextHighlightId && !(!unlocked)}
										prevWordTitle={prevWordTitle}
										onOpen={() => (unlocked ? openStudyWord(word) : setPreview(word))}
										onPreview={() => setPreview(word)}
									/>
								))}
							</div>
							<TopicPagination page={data.page} pages={data.pages} busy={disabled} change={changePage} />
						</>
					)}
				</>
			)}

			{preview && <WordPreview word={preview} close={() => setPreview(undefined)} />}
		</div>
	);
}

export default function TopicPage() {
	const t = useT("learningStudy");
	const params = useParams<{ id: string }>();
	const search = useSearchParams();
	const study = search.get("study") === "1";
	const rawEntry = search.get("entryId") ?? search.get("word");
	const rawAssignment = search.get("assignmentId");
	const initialWordId = rawEntry && isObjectId(rawEntry) ? rawEntry.toLowerCase() : undefined;
	const assignmentId = rawAssignment && isObjectId(rawAssignment) ? rawAssignment.toLowerCase() : undefined;
	if (!isObjectId(params.id) || params.id.length !== 24) {
		return (
			<div className="lib-empty" role="alert">
				<h1>{t("topicNotFound")}</h1>
			</div>
		);
	}
	const id = params.id.toLowerCase();
	if (study) {
		return (
			<TopicStudy
				key={`${id}:${initialWordId ?? ""}:${assignmentId ?? ""}`}
				id={id}
				initialWordId={initialWordId}
				assignmentId={assignmentId}
			/>
		);
	}
	return <Topic key={`${id}:${assignmentId ?? ""}`} id={id} assignmentId={assignmentId} />;
}
