"use client";

import type homeMessages from "../../../messages/vi/home";
import { useLocale } from "next-intl";
import { useT } from "../../../lib/i18n/client";
import dynamic from "next/dynamic";
import {
	type FeaturedEntry,
	featuredEntries,
} from "@signvoice/api-client/featured";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppLink } from "../../../components/app-link";
import { useAppAccount } from "../../../components/app-session-guard";
import { useDesktopLayout } from "../../../components/app-shell";
import { HomeReviewCard } from "../../../components/home-review-card";
import { useOptionalThemeAppearance } from "../../../components/theme-provider";
import {RetentionSummary} from '../../../components/learning-retention';
import { Button } from "../../../components/ui-app/button";
import {
	MaterialIcon,
	type MaterialIconName,
} from "../../../components/ui-app/material-icon";
import { conversationsRead, popularRead } from "../../../lib/app-reads";
import { signCollectionsRoute, speechToSignPath, topicHref } from "../../../lib/app-routes";
import { record } from "../../../lib/auth-session";
import {
	pickStarterTopic,
	requestOpenOnboarding,
	type StarterTopicOption,
} from "../../../lib/first-run";
import { decodeTopicPage } from "./tu-dien/learning-hub";
import { useReviewCopy } from "../../../lib/i18n/learning-review-client";
import { lazyDateFormat } from "../../../lib/lazy-date-format";
import {
	fetchReviewQueue,
	mapReviewQueueError,
	type ReviewQueueData,
} from "../../../lib/learning-review-queue";
import {
	buildHomeReviewModel,
	decodeEnrolledTopics,
	fetchLearningHomeData,
	type HomeReviewViewModel,
	type LearningHomePayload,
	readLearningCache,
	readOfflineLearningSnapshot,
	readSavedStudyPages,
	readStaleLearningCache,
	writeLearningCache,
	writeOfflineLearningSnapshot,
} from "../../../lib/learning-today";
import "./home.css";
import {TeacherEntry} from '../../../components/teacher-entry';
import { decodeRetention, getRetentionSlotState } from "../../../lib/learning-retention";
import { themeArtworkUrl, themeHeroBackdropCss } from "../../../lib/themes";

const Activity = dynamic(() => import("./learning-summary").then((module) => module.Activity));
const DailyGoals = dynamic(() => import("./learning-summary").then((module) => module.DailyGoals));

type Request = ReturnType<typeof useAppAccount>["request"];
const idPattern = /^[a-f\d]{24}$/i;
const date = lazyDateFormat({
	day: "2-digit",
	month: "2-digit",
	year: "numeric",
});
const time = lazyDateFormat({
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});
const day = lazyDateFormat({
	day: "2-digit",
	month: "2-digit",
});

const getTools = (c: (key: keyof typeof homeMessages) => string) => [
	{
		title: c("signToSpeech"),
		description: c("openTheCameraToRecognizeSignsAndConvertThem"),
		mobileDescription: c("convertHandSignsToTextAndSpeech"),
		route: "/app/giao-tiep/ky-hieu-thanh-giong-noi",
		icon: "back_hand_outlined",
		tone: "primary",
	},
	{
		title: c("speechToSign"),
		description: c("speakOrTypeTextToSeeSignVideos"),
		mobileDescription: c("speakOrTypeTextToSeeSignImagesAnd"),
		route: speechToSignPath,
		icon: "mic_none",
		tone: "secondary",
	},
	{
		title: c("yourCollections"),
		description: c("groupSignsBySituationAndReviewThemYourWay"),
		route: signCollectionsRoute.next,
		icon: "collections_bookmark_outlined",
		tone: undefined,
	},
] as const;

const metrics = [
	{ id: "remembered", icon: "task_alt" },
	{ id: "review", icon: "event_repeat_outlined" },
] as const;
const metricLabels = { remembered: "homeMetricRemembered", review: "homeMetricReview" } as const;

function records(value: unknown): Record<string, unknown>[] {
	return Array.isArray(value)
		? value.map(record).filter((item) => item !== undefined)
		: [];
}

function readDictionary(request: Request, signal: AbortSignal) {
	return request(popularRead, featuredEntries, {
		signal,
	});
}

function readHistory(request: Request, signal: AbortSignal) {
	return request(
		conversationsRead,
		(value) => {
			const items = record(value)?.items;
			if (!Array.isArray(items)) return;
			const conversations = records(items)
				.flatMap(({ _id, content, createdAt, direction }) => {
					if (
						typeof _id !== "string" ||
						!idPattern.test(_id) ||
						typeof content !== "string" ||
						typeof createdAt !== "string" ||
						!Number.isFinite(Date.parse(createdAt))
					)
						return [];
					return {
						id: _id,
						content,
						createdAt: new Date(createdAt),
						direction,
					};
				})
				.slice(0, 3);
			if (items.length && !conversations.length) return;
			return conversations;
		},
		{ signal },
	);
}

function useSecondaryRead(desktop: boolean) {
	const target = useRef<HTMLElement>(null);
	const [reached, setReached] = useState(false);
	const enabled = desktop || reached;
	useEffect(() => {
		if (enabled) return;
		if (!target.current || !("IntersectionObserver" in window)) {
			setReached(true);
			return;
		}
		const observer = new IntersectionObserver((entries) => {
			if (entries.some((entry) => entry.isIntersecting)) {
				setReached(true);
				observer.disconnect();
			}
		}, { rootMargin: "120px" });
		observer.observe(target.current);
		return () => observer.disconnect();
	}, [enabled]);
	return { target, enabled, onFocusCapture: () => setReached(true) };
}

function useHomeRead<T>(
	read: (request: Request, signal: AbortSignal) => Promise<T>,
	message: string,
	refreshOnVisible = false,
	enabled = true,
) {
	const { request } = useAppAccount();
	const [state, setState] = useState<{
		data?: T;
		loadedAt?: Date;
		busy: boolean;
		error?: string;
	}>({ busy: true });
	const pending = useRef<AbortController | null>(null);
	const lastLoaded = useRef(0);
	const load = useCallback(async () => {
		if (pending.current) return;
		const controller = new AbortController();
		pending.current = controller;
		setState((previous) => ({ ...previous, busy: true, error: undefined }));
		try {
			const data = await read(request, controller.signal);
			if (controller.signal.aborted) return;
			const loadedAt = new Date();
			lastLoaded.current = loadedAt.getTime();
			setState({ data, loadedAt, busy: false });
		} catch {
			if (controller.signal.aborted) return;
			setState((previous) => ({ ...previous, error: message, busy: false }));
		} finally {
			if (pending.current === controller) pending.current = null;
		}
	}, [request, read, message]);

	useEffect(() => {
		if (!enabled) return;
		void load();
		function refresh() {
			if (
				document.visibilityState === "visible" &&
				Date.now() - lastLoaded.current >= 30_000
			)
				void load();
		}
		if (refreshOnVisible) {
			document.addEventListener("visibilitychange", refresh);
			window.addEventListener("focus", refresh);
		}
		return () => {
			pending.current?.abort();
			pending.current = null;
			document.removeEventListener("visibilitychange", refresh);
			window.removeEventListener("focus", refresh);
		};
	}, [load, refreshOnVisible, enabled]);

	return { ...state, load };
}

type LearningHomeState = {
	data?: LearningHomePayload;
	reviewModel?: HomeReviewViewModel;
	loadedAt?: Date;
	busy: boolean;
	error?: string;
	offline: boolean;
	staleFromCache: boolean;
	load: (options?: { force?: boolean }) => Promise<void>;
};

function useLearningHome(enabled: boolean): LearningHomeState {
	const { t } = useReviewCopy();
	const { id: accountId, request } = useAppAccount();
	const initialCache = enabled ? readLearningCache(accountId) : undefined;
	const [offline, setOffline] = useState(
		() => typeof navigator !== "undefined" && !navigator.onLine,
	);
	const [state, setState] = useState<{
		data?: LearningHomePayload;
		loadedAt?: Date;
		busy: boolean;
		error?: string;
		staleFromCache: boolean;
	}>(() =>
		initialCache
			? {
					data: initialCache.data,
					loadedAt: new Date(initialCache.loadedAt),
					busy: false,
					staleFromCache: false,
				}
			: { busy: enabled, staleFromCache: false },
	);
	const pending = useRef<AbortController | null>(null);
	const lastLoaded = useRef(initialCache?.loadedAt ?? 0);

	const load = useCallback(
		async (options?: { force?: boolean }) => {
			if (!enabled) return;
			if (pending.current) return;
			const force = options?.force === true;
			if (!force) {
				const cached = readLearningCache(accountId);
				if (cached) {
					lastLoaded.current = cached.loadedAt;
					setState({
						data: cached.data,
						loadedAt: new Date(cached.loadedAt),
						busy: false,
						error: undefined,
						staleFromCache: false,
					});
					return;
				}
			}

			const controller = new AbortController();
			pending.current = controller;
			setState((previous) => ({ ...previous, busy: true, error: undefined }));
			try {
				const data = await fetchLearningHomeData(request, controller.signal, data => {
					if (!controller.signal.aborted) setState({data, loadedAt: new Date(), busy: false, staleFromCache: false});
				});
				if (controller.signal.aborted) return;
				const now = Date.now();
				lastLoaded.current = now;
				const cachedEntry = writeLearningCache(accountId, data, now);
				writeOfflineLearningSnapshot(accountId, cachedEntry);
				setOffline(false);
				setState({
					data,
					loadedAt: new Date(now),
					busy: false,
					error: undefined,
					staleFromCache: false,
				});
			} catch {
				if (controller.signal.aborted) return;
				const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
				if (isOffline) setOffline(true);
				setState((previous) => {
					if (previous.data) {
						return {
							...previous,
							error: t("homeLearningError"),
							busy: false,
							staleFromCache: isOffline || previous.staleFromCache,
						};
					}
					if (isOffline) {
						const fallback =
							readStaleLearningCache(accountId) ?? readOfflineLearningSnapshot(accountId);
						if (fallback) {
							return {
								data: fallback.data,
								loadedAt: new Date(fallback.loadedAt),
								busy: false,
								error: t("homeLearningError"),
								staleFromCache: true,
							};
						}
					}
					return { ...previous, error: t("homeLearningError"), busy: false };
				});
			} finally {
				if (pending.current === controller) pending.current = null;
			}
		},
		[accountId, enabled, request, t],
	);

	useEffect(() => {
		if (!enabled) {
			pending.current?.abort();
			pending.current = null;
			setState({ busy: false, staleFromCache: false });
			return;
		}
		void load();
		function refreshOnVisible() {
			if (
				document.visibilityState === "visible" &&
				Date.now() - lastLoaded.current >= 30_000
			) {
				void load({ force: true });
			}
		}
		function handleOnline() {
			setOffline(false);
			void load({ force: true });
		}
		function handleOffline() {
			setOffline(true);
		}
		document.addEventListener("visibilitychange", refreshOnVisible);
		window.addEventListener("focus", refreshOnVisible);
		window.addEventListener("online", handleOnline);
		window.addEventListener("offline", handleOffline);
		return () => {
			pending.current?.abort();
			pending.current = null;
			document.removeEventListener("visibilitychange", refreshOnVisible);
			window.removeEventListener("focus", refreshOnVisible);
			window.removeEventListener("online", handleOnline);
			window.removeEventListener("offline", handleOffline);
		};
	}, [enabled, load]);

	const reviewModel = useMemo(() => {
		if (!state.data) return undefined;
		const topics = decodeEnrolledTopics(state.data.progress).items;
		const savedPages = readSavedStudyPages(
			accountId,
			topics.map((topic) => topic.id),
		);
		return buildHomeReviewModel({
			insights: state.data.insights,
			progress: state.data.progress,
			reviewProgress: state.data.reviewProgress,
			streakActivity: state.data.streakActivity,
			continueCursor: state.data.continueCursor,
			savedPages,
		});
	}, [accountId, state.data]);

	return { ...state, reviewModel, offline, load };
}

type ReviewQueueState = {
	data?: ReviewQueueData;
	busy: boolean;
	error?: string;
	load: () => Promise<void>;
};

/** Independent fetch for F1 daily review queue with catch isolation so Home never breaks. */
function useReviewQueue(enabled: boolean): ReviewQueueState {
	const copy = useReviewCopy();
	const { request } = useAppAccount();
	const [state, setState] = useState<{
		data?: ReviewQueueData;
		busy: boolean;
		error?: string;
	}>({ busy: enabled });
	const pending = useRef<AbortController | null>(null);

	const load = useCallback(async () => {
		if (!enabled) return;
		if (pending.current) return;
		const controller = new AbortController();
		pending.current = controller;
		setState((previous) => ({ ...previous, busy: true, error: undefined }));
		try {
			const data = await fetchReviewQueue(request, controller.signal);
			if (controller.signal.aborted) return;
			setState({ data, busy: false, error: undefined });
		} catch (error: unknown) {
			if (controller.signal.aborted) return;
			setState((previous) => ({
				...previous,
				busy: false,
				error: mapReviewQueueError(error, copy.t("homeQueueError"), copy),
			}));
		} finally {
			if (pending.current === controller) pending.current = null;
		}
	}, [enabled, request, copy]);

	useEffect(() => {
		if (!enabled) {
			pending.current?.abort();
			pending.current = null;
			setState({ busy: false });
			return;
		}
		void load();
		return () => {
			pending.current?.abort();
			pending.current = null;
		};
	}, [enabled, load]);

	return { ...state, load };
}

function Progress({ label, testId }: { label: string; testId: string }) {
	return (
		<div
			className="home-progress"
			role="progressbar"
			aria-label={label}
			data-testid={testId}
		/>
	);
}

function Retry({ onRetry }: { onRetry: () => void }) {
	const { t } = useReviewCopy();
	return (
		<Button
			type="button"
			variant="ghost"
			className="home-text-button"
			onClick={onRetry}
		>
			{t("retry")}
		</Button>
	);
}

function useStarterTopic(enabled: boolean): StarterTopicOption | null {
	const { id: accountId, request } = useAppAccount();
	const [state, setState] = useState<{ accountId: string | null; topic: StarterTopicOption | null }>({
		accountId: null,
		topic: null,
	});

	useEffect(() => {
		if (!enabled || !accountId) return;
		const controller = new AbortController();
		void request("/api/v1/learning/topics?page=1", decodeTopicPage, { signal: controller.signal })
			.then((page) => {
				if (controller.signal.aborted) return;
				setState({ accountId, topic: pickStarterTopic(page.items) });
			})
			.catch(() => {
				/* Optional first-lesson suggestion never blocks Home. */
			});
		return () => controller.abort();
	}, [accountId, enabled, request]);

	return enabled && state.accountId === accountId ? state.topic : null;
}

function useHomeHeroMeta(
	name: string,
	learning: LearningHomeState,
	reviewQueue: ReviewQueueState,
) {
	const c = useT("home");
	const tApp = useT("app");
	const trimmed = name.trim();
	const initial = (trimmed ? Array.from(trimmed)[0] : "S").toUpperCase();
	const hour = new Date().getHours();
	const rawGreeting =
		hour < 12
			? c("goodMorning")
			: hour < 18
				? c("goodAfternoon")
				: c("goodEvening");
	const greeting = rawGreeting.replace(/,\s*$/, "").trim();
	const dueCount =
		reviewQueue.data && !reviewQueue.data.degraded
			? reviewQueue.data.counts.total
			: null;
	const streakDays = decodeRetention(learning.data?.insights.retention)?.streak.days ?? null;
	const parts: string[] = [];
	if (typeof dueCount === "number" && dueCount > 0) {
		parts.push(c("dueReviewCount", { count: dueCount }));
	}
	if (typeof streakDays === "number" && streakDays > 0) {
		parts.push(tApp("streakDays", { days: streakDays }));
	}
	const subLine = parts.length > 0 ? parts.join(" · ") : c("everyNewSignIsAWayToConnect");
	return { initial, greeting, subLine, hasMetrics: parts.length > 0 };
}

function DashboardHeading({
	name,
	learning,
	reviewQueue,
	starterTopic,
	onOpenGuide,
}: {
	name: string;
	learning: LearningHomeState;
	reviewQueue: ReviewQueueState;
	starterTopic: StarterTopicOption | null;
	onOpenGuide?: () => void;
}) {
	const c = useT("home");
	const { t, locale } = useReviewCopy();
	const hero = useHomeHeroMeta(name, learning, reviewQueue);
	const themeCtx = useOptionalThemeAppearance();
	const artworkKey = themeCtx?.resolved.theme.artworkKey ?? "default";
	const focusTarget = useRef<HTMLElement>(null);
	const insights = learning.data?.insights;
	const retentionSlot = getRetentionSlotState({
		busy: learning.busy,
		hasData: Boolean(learning.data),
		retention: insights?.retention,
	});
	const progress = learning.data?.progress;
	const summary = record(progress?.summary);
	const continuing = records(progress?.items).find((row) => {
		const stats = record(row.summary);
		const topic = record(row.topic) ?? row;
		return (
			typeof topic._id === "string" &&
			idPattern.test(topic._id) &&
			(Number(stats?.learning) > 0 || Number(stats?.review) > 0)
		);
	});
	const topicId = continuing && (record(continuing.topic) ?? continuing)._id;
	const now = new Date();
	const retryLearning = () => {
		focusTarget.current?.focus({ preventScroll: true });
		void learning.load({ force: true });
		void reviewQueue.load();
	};
	return (
		<>
			<div className="sv-hero-shell home-hero-shell" data-testid="home-theme-hero">
				<div
					className="sv-hero-art"
					aria-hidden="true"
					style={{ "--sv-hero-art-bg": themeHeroBackdropCss(artworkKey) } as CSSProperties}
				>
					{/* biome-ignore lint/performance/noImgElement: Local bundled SVG theme banner. */}
					<img
						src={themeArtworkUrl(artworkKey)}
						alt=""
						width={320}
						height={180}
						loading="eager"
						decoding="async"
					/>
				</div>
				<div className="sv-hero-body">
					<div className="home-toolbar">
						<Button
							type="button"
							variant="ghost"
							className="home-text-button"
							disabled={learning.busy || reviewQueue.busy}
							onClick={() => {
								void learning.load({ force: true });
								void reviewQueue.load();
							}}
							data-testid="home-refresh"
						>
							<MaterialIcon name="refresh" className="size-[18px]" /> {t("refresh")}
						</Button>
					</div>
					<div className="home-intro">
						<div className="home-hero-identity">
							<span
								className="home-hero-avatar"
								aria-hidden="true"
								data-testid="home-hero-avatar"
							>
								{hero.initial}
							</span>
							<div className="home-hero-copy">
								<p className="home-hero-greeting" data-testid="home-hero-greeting">
									{hero.greeting} · {date(locale).format(now)}
								</p>
								<h1 className="home-hero-name">
									<span data-testid="app-display-name">{name}</span>
								</h1>
								<p
									className="home-hero-sub"
									data-has-metrics={hero.hasMetrics ? "true" : undefined}
									data-testid="home-hero-sub"
								>
									{hero.subLine}
								</p>
							</div>
						</div>
						<Button asChild className="home-continue">
							<AppLink
								href={
									typeof topicId === "string" && idPattern.test(topicId)
										? topicHref(topicId, true)
										: learning.reviewModel?.mode === "new_learner" && starterTopic
											? topicHref(starterTopic.id)
											: "/app/tu-dien"
								}
								data-testid="home-continue"
							>
								<MaterialIcon name="school_outlined" className="size-[18px]" />
								{topicId
									? c("continueLearning")
									: learning.reviewModel?.mode === "new_learner"
										? starterTopic
											? c("startTheFirstLesson")
											: c("chooseYourFirstLesson")
										: c("exploreLessons")}
							</AppLink>
						</Button>
					</div>
				</div>
			</div>
			<section className="home-learning" aria-label={t("homeProgressAria")} tabIndex={-1} ref={focusTarget}>
				<div className="sr-only" role="status">
					{learning.busy ? t("homeLoadingOverview") : ""}
				</div>
				<div className="h-1">
					{learning.busy && (
						<Progress label={t("homeLoadingOverview")} testId="home-progress" />
					)}
				</div>
				{learning.error && (
					<div className="home-error" data-testid="home-error">
						<div className="home-notice" role="status">
							<MaterialIcon name="info_outline" className="size-[19px]" />
							{learning.error}
						</div>
						<Retry onRetry={retryLearning} />
					</div>
				)}
				{retentionSlot !== "hidden" && (
					<div
						className="home-retention-slot"
						data-loading={retentionSlot === "loading" ? "true" : undefined}
						data-testid="home-retention-slot"
					>
						<RetentionSummary value={learning.data?.insights.retention} editHref="/app/ho-so?muc=lich-hoc" />
					</div>
				)}
				<HomeReviewCard
					model={learning.reviewModel}
					busy={learning.busy}
					error={learning.error}
					offline={learning.offline}
					staleFromCache={learning.staleFromCache}
					onRetry={retryLearning}
					reviewQueue={reviewQueue.data}
					reviewQueueBusy={reviewQueue.busy}
					reviewQueueError={reviewQueue.error}
					onRetryReviewQueue={() => void reviewQueue.load()}
					starterTopic={starterTopic}
					onOpenGuide={onOpenGuide}
				/>
				{learning.busy && !learning.data && (
					<div
						className="home-learning-grid home-skeletons"
						aria-hidden="true"
						data-testid="home-skeleton"
					>
						{["goals", "activity"].map((item) => (
							<div className="home-card home-skeleton-card" key={item}>
								<span className="home-skeleton h-6 w-[180px]" />
								<span className="home-skeleton mt-7 h-20 w-full" />
								<span className="home-skeleton mt-4 h-20 w-full" />
								<span className="home-skeleton mt-auto h-3.5 w-40" />
							</div>
						))}
					</div>
				)}
				{insights && (
					<div className="home-learning-grid">
						<DailyGoals
							today={record(insights.today)}
							goals={record(insights.goals)}
							error={learning.error}
							loadedAt={learning.loadedAt}
						/>
						<Activity days={records(insights.activity).slice(0, 7)} />
					</div>
				)}
				<div className="home-metrics" data-testid="home-metrics">
					{metrics.map(({ id, icon }) => (
						<div key={id} className="home-card">
							<MaterialIcon name={icon} className="home-icon size-6" />
							<div className="home-metric-value" data-testid={`home-${id}`}>
								{learning.data ? (
									typeof summary?.[id] === "number" ? (
										summary[id]
									) : (
										0
									)
								) : learning.busy ? (
									<span
										aria-hidden="true"
										className="home-skeleton h-[34px] w-[72px]"
									/>
								) : (
									t("homeNoData")
								)}
							</div>
							{t(metricLabels[id])}
						</div>
					))}
				</div>
			</section>
			<Shortcuts />
		</>
	);
}

function Shortcuts() {
  const c = useT("home");
	return (
			<div className="home-shortcuts" data-testid="home-shortcuts">
				{getTools(c).map(({ title, description, route, icon, tone }) => (
					<AppLink
						href={route}
						className="home-card home-shortcut"
						data-tone={tone}
						key={route}
					>
						<MaterialIcon name={icon} className="home-icon size-7" />
						<h2>{title}</h2>
						<p>{description}</p>
						<span className="home-tool-action">{c("openTool")}{" "}
							<MaterialIcon name="arrow_forward" className="size-[18px]" />
						</span>
					</AppLink>
				))}
			</div>
	);
}

function MobileGreeting({
	name,
	learning,
	reviewQueue,
	showReviewCard,
	starterTopic,
	onOpenGuide,
}: {
	name: string;
	learning: LearningHomeState;
	reviewQueue: ReviewQueueState;
	showReviewCard: boolean;
	starterTopic: StarterTopicOption | null;
	onOpenGuide?: () => void;
}) {
	const c = useT("home");
	const hero = useHomeHeroMeta(name, learning, reviewQueue);
	const themeCtx = useOptionalThemeAppearance();
	const artworkKey = themeCtx?.resolved.theme.artworkKey ?? "default";
	const retentionSlot = getRetentionSlotState({
		busy: learning.busy,
		hasData: Boolean(learning.data),
		retention: learning.data?.insights.retention,
	});
	return (
		<>
			<div className="sv-hero-shell home-hero-shell home-hero-mobile" data-testid="home-theme-hero">
				<div
					className="sv-hero-art"
					aria-hidden="true"
					style={{ "--sv-hero-art-bg": themeHeroBackdropCss(artworkKey) } as CSSProperties}
				>
					{/* biome-ignore lint/performance/noImgElement: Local bundled SVG theme banner. */}
					<img
						src={themeArtworkUrl(artworkKey)}
						alt=""
						width={320}
						height={180}
						loading="eager"
						decoding="async"
					/>
				</div>
				<div className="sv-hero-body">
					<div className="home-hero-identity">
						<span
							className="home-hero-avatar"
							aria-hidden="true"
							data-testid="home-hero-avatar"
						>
							{hero.initial}
						</span>
						<div className="home-hero-copy">
							<p className="home-mobile-greeting home-hero-greeting" data-testid="home-hero-greeting">
								{hero.greeting}
							</p>
							<h1 className="home-mobile-name home-hero-name">
								<span data-testid="app-display-name">{name}</span>
							</h1>
							<p
								className="home-hero-sub"
								data-has-metrics={hero.hasMetrics ? "true" : undefined}
								data-testid="home-hero-sub"
							>
								{hero.subLine}
							</p>
						</div>
					</div>
				</div>
			</div>
			<h2 className="home-mobile-prompt">{c("communicateHeading")}</h2>
			<div className="home-features" data-testid="home-features">
				{[getTools(c)[0], getTools(c)[1]].map(
					({ title, mobileDescription, icon, route }) => (
						<AppLink href={route} className="home-feature" key={route}>
							<span className="home-feature-icon" aria-hidden="true">
								<MaterialIcon name={icon} className="size-6" />
							</span>
							<span className="home-feature-copy">
								<span className="home-feature-title">{title}</span>
								<span className="home-feature-sub">{mobileDescription}</span>
							</span>
							<span className="home-feature-arrow" aria-hidden="true">
								<MaterialIcon name="arrow_forward" className="size-5" />
							</span>
						</AppLink>
					),
				)}
			</div>
			{showReviewCard && (
				<div className="home-review-mobile-slot">
					{retentionSlot !== "hidden" && (
						<div
							className="home-retention-slot"
							data-loading={retentionSlot === "loading" ? "true" : undefined}
							data-testid="home-retention-slot"
						>
							<RetentionSummary value={learning.data?.insights.retention} editHref="/app/ho-so?muc=lich-hoc" />
						</div>
					)}
					<HomeReviewCard
						model={learning.reviewModel}
						busy={learning.busy}
						error={learning.error}
						offline={learning.offline}
						staleFromCache={learning.staleFromCache}
						onRetry={() => {
							void learning.load({ force: true });
							void reviewQueue.load();
						}}
						reviewQueue={reviewQueue.data}
						reviewQueueBusy={reviewQueue.busy}
						reviewQueueError={reviewQueue.error}
						onRetryReviewQueue={() => void reviewQueue.load()}
						starterTopic={starterTopic}
						onOpenGuide={onOpenGuide}
					/>
				</div>
			)}
		</>
	);
}

function DictionaryTile({ entry }: { entry: FeaturedEntry }) {
  const c = useT("home");
	const [status, setStatus] = useState(entry.posterPath ? "loading" : "missing");
	return (
		<AppLink
			href={`/app/tu-dien/${entry.id}`}
			className="home-card home-word"
		>
			<span className="home-word-photo" aria-hidden="true">
				{entry.posterPath && status !== "missing" && (
					// biome-ignore lint/performance/noImgElement: Managed posters already have their own bounded media route.
					<img
						width={160}
						height={100}
						loading="lazy"
						src={entry.posterPath}
						alt=""
						data-ready={status === "ready"}
						onLoad={() => setStatus("ready")}
						onError={() => setStatus("missing")}
					/>
				)}
				{status !== "ready" && (
					<>
						<MaterialIcon name="sign_language_outlined" className="size-8" />
						<small>{status === "loading" ? c("loadingImage") : c("noImageYet")}</small>
					</>
				)}
			</span>
			<span className="home-word-label">{entry.word}</span>
		</AppLink>
	);
}

function Dictionary({ desktop }: { desktop: boolean }) {
  const c = useT("home");
	const secondary = useSecondaryRead(desktop);
	const dictionary = useHomeRead(readDictionary, c("unableToLoadTheDictionary"), false, secondary.enabled);
	const focusTarget = secondary.target;
	return (
		<section
			className="home-dictionary"
			data-testid="home-dictionary"
			aria-labelledby="home-dictionary-title"
			tabIndex={-1}
			ref={focusTarget}
			onFocusCapture={secondary.onFocusCapture}
		>
			<div className="home-section-title">
				<h2 id="home-dictionary-title">{c("signDictionary")}</h2>
				<Button asChild variant="ghost" className="home-text-button">
					<AppLink href="/app/tu-dien">{c("openDictionary")}</AppLink>
				</Button>
			</div>
			<div className="sr-only" role="status">
				{dictionary.busy ? c("loadingDictionary") : ""}
			</div>
			{dictionary.busy ? (
				<div className="p-4">
					<Progress label={c("loadingDictionary")} testId="home-dictionary-loading" />
				</div>
			) : dictionary.error ? (
				<div className="home-error" data-testid="home-dictionary-error">
					<p role="status">{dictionary.error}</p>
					<Retry onRetry={() => {
						focusTarget.current?.focus({ preventScroll: true });
						void dictionary.load();
					}} />
				</div>
			) : dictionary.data?.length ? (
				<div className="home-words" data-testid="home-words">
					{dictionary.data.map((entry) => (
						<DictionaryTile key={`${entry.id}:${entry.posterPath ?? ""}`} entry={entry} />
					))}
				</div>
			) : (
				<p role="status">{c("noSignsHaveBeenPublishedYet")}</p>
			)}
		</section>
	);
}

function RecentHistory({ desktop }: { desktop: boolean }) {
  const c = useT("home");
  const locale = useLocale();
const conversationKinds: Record<
	string,
	{ label: string; icon: MaterialIconName }
> = {
	SIGN_TO_SPEECH: { label: c("signSpeech"), icon: "back_hand_outlined" },
	SPEECH_TO_TEXT: { label: c("speechSign"), icon: "mic_none" },
	TEXT: { label: c("text"), icon: "text_fields" },
};


	const secondary = useSecondaryRead(desktop);
	const { data, busy, error, load } = useHomeRead(readHistory, c("unableToLoadDataPleaseTryAgain"), false, secondary.enabled);
	const focusTarget = secondary.target;
	const items = data?.slice(0, desktop ? 3 : 2) ?? [];
	return (
		<section
			className="home-history"
			data-testid="home-history"
			aria-labelledby="home-history-title"
			tabIndex={-1}
			ref={focusTarget}
			onFocusCapture={secondary.onFocusCapture}
		>
			<div className="home-section-title">
				<h2 id="home-history-title">{c("recentConversations")}</h2>
				<Button asChild variant="ghost" className="home-text-button">
					<AppLink href="/app/hoi-thoai">{c("viewConversationHistory")}</AppLink>
				</Button>
			</div>
			{busy ? (
				<div className="home-card">
					<Progress label={c("loadingConversationHistory")} testId="home-history-loading" />
				</div>
			) : error ? (
				<div className="home-card home-error" data-testid="home-history-error">
					<p role="alert">{error}</p>
					<Retry onRetry={() => {
						focusTarget.current?.focus({ preventScroll: true });
						void load();
					}} />
				</div>
			) : items.length === 0 ? (
				<div className="home-card" data-testid="home-history-empty">
					{desktop ? (
						c("yourSavedConversationsWillAppearHere")
					) : (
						<div className="home-history-empty">
							<MaterialIcon
								name="history"
								className="size-[58px]"
							/>
							<h3>{c("noConversationHistoryYet")}</h3>
							<p>{c("saveCommunicationResultsToViewThemHere")}</p>
						</div>
					)}
				</div>
			) : (
				<div className="home-conversations">
					{items.map(({ id, direction, content, createdAt }) => {
						const kind =
							direction === "SIGN_TO_SPEECH"
								? conversationKinds.SIGN_TO_SPEECH
								: direction === "SPEECH_TO_TEXT"
									? conversationKinds.SPEECH_TO_TEXT
									: conversationKinds.TEXT;
						const stamp =
							Date.now() - createdAt.getTime() < 60_000
								? c("justNow")
								: `${time(locale).format(createdAt)} • ${day(locale).format(createdAt)}`;
						return (
							<AppLink
								className="home-card home-conversation"
								href={`/app/hoi-thoai/${id}`}
								key={id}
							>
								<span
									className="home-conversation-kind"
									data-direction={
										direction === "SIGN_TO_SPEECH" ? "sign" : "other"
									}
								>
									{desktop && (
										<MaterialIcon
											name={kind.icon}
											className="home-icon size-6"
										/>
									)}
									<span>{kind.label}</span>
									{desktop && (
										<MaterialIcon
											name="arrow_forward"
											className="size-[18px]"
										/>
									)}
								</span>
								<strong>
									{desktop && !content ? c("thisConversationHasNoContentYet") : content}
								</strong>
								<time dateTime={createdAt.toISOString()}>{stamp}</time>
							</AppLink>
						);
					})}
				</div>
			)}
		</section>
	);
}

export default function AppHome() {
	const { id, isGuest, displayName } = useAppAccount();
	const desktop = useDesktopLayout();
	const learning = useLearningHome(true);
	const reviewQueue = useReviewQueue(true);
	const starterTopic = useStarterTopic(learning.reviewModel?.mode === "new_learner");
	const onOpenGuide = id && !isGuest ? () => requestOpenOnboarding(id) : undefined;
	return (
		<div className="app-home" data-testid="app-home">
			{desktop ? (
				<DashboardHeading
					name={displayName}
					learning={learning}
					reviewQueue={reviewQueue}
					starterTopic={starterTopic}
					onOpenGuide={onOpenGuide}
				/>
			) : (
				<MobileGreeting
					name={displayName}
					learning={learning}
					reviewQueue={reviewQueue}
					showReviewCard={true}
					starterTopic={starterTopic}
					onOpenGuide={onOpenGuide}
				/>
			)}
			<TeacherEntry discovery />
			<Dictionary desktop={desktop} />
			<RecentHistory desktop={desktop} />
		</div>
	);
}
