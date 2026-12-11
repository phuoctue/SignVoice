"use client";

import { useAdminCopy } from "../../../../../lib/i18n/admin-client";

import {
	BarChart3,
	BookOpen,
	Eye,
	RefreshCw,
	TrendingUp,
	Users,
} from "lucide-react";
import {
	type KeyboardEvent as ReactKeyboardEvent,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { ListSkeleton } from "../../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../../components/ui-app/material-icon";
import { AdminAccessDenied, AdminBadge } from "../admin-ui";
import { type AdminAuth, decodeAdminAuth } from "../quan-tri-data";
import {
	createLearningAdminClient,
	USE_LEARNING_ADMIN_FIXTURES,
} from "./learning-admin-api";
import {
	canReadLearning,
	canWriteLearning,
	type LearningOverview,
	mapLearningAdminError,
} from "./learning-admin-data";
import { AnalyticsTab } from "./analytics-tab";
import { LearnersTab } from "./learners-tab";
import { canManageStudent } from "./student-progress-data";
import { OverviewTab } from "./overview-tab";
import { TopicsTab } from "./topics-tab";
import "../quan-tri.css";
import "./learning-admin.css";

type LearningTabKey = "overview" | "topics" | "learners" | "analytics";

const TABS: ReadonlyArray<{
	key: LearningTabKey;
	label: string;
	icon: typeof BarChart3;
}> = [
	{ key: "overview", label: "Tổng quan", icon: BarChart3 },
	{ key: "topics", label: "Chủ đề", icon: BookOpen },
	{ key: "learners", label: "Học viên", icon: Users },
	{ key: "analytics", label: "Phân tích", icon: TrendingUp },
];

export function LearningAdminWorkspace() {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const { request, requestText } = useAppAccount();
	const client = useMemo(
		() => createLearningAdminClient(request, USE_LEARNING_ADMIN_FIXTURES, requestText),
		[request, requestText],
	);

	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [authLoading, setAuthLoading] = useState(true);
	const [authError, setAuthError] = useState<string | null>(null);

	const [activeTab, setActiveTab] = useState<LearningTabKey>("overview");
	const [refreshSignal, setRefreshSignal] = useState(0);

	const [overview, setOverview] = useState<LearningOverview | null>(null);
	const [overviewLoading, setOverviewLoading] = useState(true);
	const [overviewError, setOverviewError] = useState<string | null>(null);

	const authAbortRef = useRef<AbortController | null>(null);
	const overviewAbortRef = useRef<AbortController | null>(null);
	const tabRefs = useRef<Partial<Record<LearningTabKey, HTMLButtonElement | null>>>({});

	const loadAuth = useCallback(async () => {
		authAbortRef.current?.abort();
		const controller = new AbortController();
		authAbortRef.current = controller;
		setAuthLoading(true);
		setAuthError(null);
		try {
			const currentAuth = await request(
				"/api/v1/auth/me",
				(raw) => decodeAdminAuth(raw),
				{ signal: controller.signal },
			);
			if (!controller.signal.aborted) {
				setAuth(currentAuth);
			}
		} catch (err) {
			if (!controller.signal.aborted) {
				setAuthError(
					mapLearningAdminError(
						err,
						adminT("couldnTVerifyLearningAdminAccess"),
					),
				);
			}
		} finally {
			if (!controller.signal.aborted) {
				setAuthLoading(false);
			}
		}
	}, [request, adminT]);

	const loadOverview = useCallback(async () => {
		overviewAbortRef.current?.abort();
		const controller = new AbortController();
		overviewAbortRef.current = controller;
		setOverviewLoading(true);
		setOverviewError(null);
		try {
			const result = await client.getOverview(controller.signal);
			if (!controller.signal.aborted) {
				setOverview(result);
			}
		} catch (err) {
			if (!controller.signal.aborted) {
				setOverviewError(
					mapLearningAdminError(
						err,
						adminT("couldnTLoadTheLearningOverviewTryAgain"),
					),
				);
			}
		} finally {
			if (!controller.signal.aborted) {
				setOverviewLoading(false);
			}
		}
	}, [client, adminT]);

	useEffect(() => {
		void loadAuth();
		return () => {
			authAbortRef.current?.abort();
		};
	}, [loadAuth]);

	const hasRead = canReadLearning(auth);
	const hasWrite = canWriteLearning(auth);

	useEffect(() => {
		if (!hasRead) return;
		void loadOverview();
		return () => {
			overviewAbortRef.current?.abort();
		};
	}, [hasRead, loadOverview]);

	function handleRefresh() {
		if (activeTab === "overview") {
			void loadOverview();
		} else {
			setRefreshSignal((value) => value + 1);
		}
	}

	function handleTabKeyDown(
		event: ReactKeyboardEvent<HTMLButtonElement>,
		currentIndex: number,
	) {
		let nextIndex = -1;
		if (event.key === "ArrowRight") {
			nextIndex = (currentIndex + 1) % TABS.length;
		} else if (event.key === "ArrowLeft") {
			nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
		} else if (event.key === "Home") {
			nextIndex = 0;
		} else if (event.key === "End") {
			nextIndex = TABS.length - 1;
		}
		if (nextIndex < 0) return;
		event.preventDefault();
		const nextTab = TABS[nextIndex].key;
		setActiveTab(nextTab);
		tabRefs.current[nextTab]?.focus();
	}

	if (authLoading && !auth) {
		return (
			<div className="qt-page la-page" data-testid="learning-admin-loading">
				<ListSkeleton variant="stats" count={4} label={adminT("loadingLearningAdministration")} />
				<ListSkeleton variant="rows" count={4} label="" />
			</div>
		);
	}

	if (authError && !auth) {
		return (
			<div className="qt-page la-page" data-testid="learning-admin-auth-error">
				<div className="qt-error-card">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5 shrink-0" />
						<span>{authError}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={() => void loadAuth()}
					>
						<RefreshCw size={15} aria-hidden="true" />
						<span>{adminT("tryAgain")}</span>
					</button>
				</div>
			</div>
		);
	}

	if (!hasRead) {
		return (
			<AdminAccessDenied
				testId="learning-admin-denied"
				routeLabel={adminT("learningAdministration")}
				canBackOverview={Boolean(auth?.isStaff)}
			/>
		);
	}

	return (
		<div className="qt-page la-page" data-testid="learning-admin-page">
			<div className="qt-page-header">
				<div className="qt-page-heading">
					<div className="la-header-badges">
						<AdminBadge variant={auth?.isAdmin ? "blue" : "teal"}>
							{adminT("learningAdministration")}</AdminBadge>
						{!hasWrite && (
							<AdminBadge variant="neutral">
								<Eye size={13} aria-hidden="true" />
								<span>{adminT("readOnly")}</span>
							</AdminBadge>
						)}
					</div>
					<h1>{adminT("learningAdministration")}</h1>
					<p>
						{adminT("trackLearnerActivityCameraPracticeResultsAndLearning")}</p>
				</div>

				<div className="qt-page-actions">
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						onClick={handleRefresh}
						data-testid="learning-admin-refresh"
					>
						<RefreshCw size={16} aria-hidden="true" />
						<span>{adminT("refresh")}</span>
					</button>
				</div>
			</div>

			<div className="la-tabs-wrap">
				<div
					role="tablist"
					aria-label={adminT("learningAdminSections")}
					className="la-tablist"
					data-testid="learning-admin-tablist"
				>
					{TABS.map((tab, index) => {
						const Icon = tab.icon;
						const selected = activeTab === tab.key;
						return (
							<button
								key={tab.key}
								ref={(el) => {
									tabRefs.current[tab.key] = el;
								}}
								id={`learning-tab-${tab.key}`}
								type="button"
								role="tab"
								aria-selected={selected}
								aria-controls={`learning-panel-${tab.key}`}
								tabIndex={selected ? 0 : -1}
								className="la-tab"
								data-testid={`learning-tab-${tab.key}`}
								onClick={() => setActiveTab(tab.key)}
								onKeyDown={(event) => handleTabKeyDown(event, index)}
							>
								<Icon size={16} aria-hidden="true" />
								<span>{adminLabel(tab.label)}</span>
							</button>
						);
					})}
				</div>
			</div>

			<div
				id={`learning-panel-${activeTab}`}
				role="tabpanel"
				aria-labelledby={`learning-tab-${activeTab}`}
			>
				{activeTab === "overview" && (
					<OverviewTab
						data={overview}
						loading={overviewLoading}
						error={overviewError}
						onRetry={() => void loadOverview()}
						onOpenTopics={() => setActiveTab("topics")}
					/>
				)}

				{activeTab === "topics" && (
					<TopicsTab
						client={client}
						canWrite={hasWrite}
						refreshSignal={refreshSignal}
					/>
				)}

				{activeTab === "learners" && (
					<LearnersTab client={client} refreshSignal={refreshSignal} canManage={hasWrite && canManageStudent(auth)} canSearchEmail={auth?.role === "ADMIN"} />
				)}

				{activeTab === "analytics" && (
					<AnalyticsTab client={client} refreshSignal={refreshSignal} />
				)}
			</div>
		</div>
	);
}
