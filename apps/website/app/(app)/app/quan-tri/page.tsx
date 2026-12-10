"use client";

import { useAdminCopy } from "../../../../lib/i18n/admin-client";

import {
	ArrowRight,
	BookOpen,
	CheckCircle2,
	GraduationCap,
	KeyRound,
	RefreshCw,
	Users,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { ListSkeleton } from "../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { AdminAccessDenied, AdminBadge } from "./admin-ui";
import {
	type AdminAuth,
	type AdminStats,
	buildDashboardStatCards,
	type DashboardReportedCollection,
	type DashboardStatCard,
	decodeAdminAuth,
	decodeAdminStats,
	decodeDashboardReportedCollections,
} from "./quan-tri-data";
import { ScoringReportsSection } from "./scoring-reports-section";
import { ContentReportsSection } from "./content-reports-section";
import "./quan-tri.css";

function StatIcon({ id }: { id: DashboardStatCard["id"] }) {
	switch (id) {
		case "users":
			return <Users size={20} aria-hidden="true" />;
		case "dictionary":
			return <BookOpen size={20} aria-hidden="true" />;
		case "published":
			return <CheckCircle2 size={20} aria-hidden="true" />;
		case "sessions":
			return <KeyRound size={20} aria-hidden="true" />;
	}
}

export default function AdminDashboardPage() {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const { request } = useAppAccount();
	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [stats, setStats] = useState<AdminStats | null>(null);
	const [reported, setReported] = useState<{
		items: DashboardReportedCollection[];
		total: number;
	} | null>(null);
	const [busy, setBusy] = useState(true);
	const [partial, setPartial] = useState(false);
	const [error, setError] = useState<string | undefined>();
	const abortRef = useRef<AbortController | null>(null);
	const versionRef = useRef(0);

	const load = useCallback(async () => {
		abortRef.current?.abort();
		const controller = new AbortController();
		abortRef.current = controller;
		const version = ++versionRef.current;
		setBusy(true);
		setError(undefined);
		setPartial(false);
		try {
			const currentAuth = await request(
				"/api/v1/auth/me",
				(raw) => decodeAdminAuth(raw),
				{ signal: controller.signal },
			);
			if (controller.signal.aborted || version !== versionRef.current) return;
			setAuth(currentAuth);
			if (!currentAuth.isStaff) {
				setStats(null);
				return;
			}
			const [currentStats, reportedList] = await Promise.all([
				request(currentAuth.isAdmin ? "/api/v1/admin/stats" : "/api/v1/staff/stats", (raw) => decodeAdminStats(raw), {
					signal: controller.signal,
				}),
				currentAuth.can("collections:read")
					? request(
							"/api/v1/admin/collections?page=1&status=REPORTED",
							(raw) => decodeDashboardReportedCollections(raw),
							{ signal: controller.signal },
						).catch(() => null)
					: null,
			]);
			if (controller.signal.aborted || version !== versionRef.current) return;
			setStats(currentStats);
			setReported(reportedList);
			setPartial(Boolean(currentStats.unavailableGroups?.length) || (currentAuth.can("collections:read") && reportedList === null));
		} catch {
			if (controller.signal.aborted || version !== versionRef.current) return;
			setError(adminT("couldnTLoadAdminStatisticsTryAgain"));
		} finally {
			if (!controller.signal.aborted && version === versionRef.current) {
				setBusy(false);
			}
		}
	}, [request, adminT]);

	useEffect(() => {
		void load();
		return () => {
			abortRef.current?.abort();
		};
	}, [load]);

	if (auth && !auth.isStaff) {
		return (
			<AdminAccessDenied
				testId="quan-tri-unauthorized"
				routeLabel={adminT("administration")}
				canBackOverview={false}
			/>
		);
	}

	const statCards = auth && stats ? buildDashboardStatCards(auth, stats) : [];
	const canReadCollections = Boolean(auth?.can("collections:read"));
	const canReadLearning = Boolean(auth?.can("learning:read"));

	return (
		<div className="qt-page" data-testid="quan-tri-dashboard">
			<div className="qt-page-header">
				<div className="qt-page-heading">
					{auth && (
						<AdminBadge variant={auth.isAdmin ? "blue" : "teal"}>
							{auth.isAdmin
								? adminT("administratorOverviewAdmin")
								: auth.customRoleName || adminT("staffOverview")}
						</AdminBadge>
					)}
					<h1>{adminT("systemAndContentDashboard")}</h1>
					<p>{adminT("selectAMetricToOpenItsManagementList")}</p>
				</div>
				<div className="qt-page-actions">
					{canReadLearning && (
						<AppLink
							href="/app/quan-tri/hoc-tap"
							className="qt-btn qt-btn-outline"
							data-testid="quan-tri-open-learning"
						>
							<GraduationCap size={16} aria-hidden="true" />
							<span>{adminT("learningAdministration")}</span>
						</AppLink>
					)}
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy}
						onClick={() => void load()}
						data-testid="quan-tri-refresh"
					>
						<RefreshCw size={16} aria-hidden="true" />
						<span>{adminT("refresh")}</span>
					</button>
				</div>
			</div>

			{statCards.length > 0 && (
				<section
					className="qt-stats-grid"
					aria-label={adminT("overviewMetrics")}
					data-testid="quan-tri-stats"
				>
					{statCards.map((card) => (
						<AppLink
							key={card.id}
							href={card.href}
							className="qt-kpi-card"
							data-testid={`quan-tri-stat-${card.id}`}
						>
							<div className="qt-kpi-top">
								<span className={`qt-kpi-icon qt-kpi-icon-${card.id}`}>
									<StatIcon id={card.id} />
								</span>
								<ArrowRight
									size={16}
									className="qt-kpi-arrow"
									aria-hidden="true"
								/>
							</div>
							<div>
								<span className="qt-kpi-value">{card.value}</span>
								<span className="qt-kpi-label">{adminLabel(card.label)}</span>
								<span className="qt-kpi-hint">{adminLabel(card.hint)}</span>
							</div>
						</AppLink>
					))}
				</section>
			)}

			{stats && auth?.can("dictionary:read") && <section aria-label={adminT("moderationAndLearningActivity")} className="qt-stats-grid">
        {[{label:adminT("contentAwaitingReview"),value:stats.contentPendingReview ?? 0},
          ...(auth.isAdmin && auth.can("users:read") && stats.learning ? [
            {label:adminT("activeLearners7Days"),value:stats.learning.activeLearners7Days},
            {label:adminT("wordsRemembered837"),value:stats.learning.rememberedWords},
            {label:adminT("cameraAttempts7Days"),value:stats.learning.cameraAttempts7Days},
          ] : [])].map(card=><div key={card.label} className="qt-kpi-card"><span className="qt-kpi-value">{card.value}</span><span className="qt-kpi-label">{adminLabel(card.label)}</span></div>)}
      </section>}
      {busy && (
				<div className="qt-progress-slot">
					<div
						className="qt-progress"
						role="progressbar"
						aria-label={adminT("loadingAdminStatistics")}
						data-testid="quan-tri-loading"
					/>
				</div>
			)}

			{busy && !stats && (
				<>
					<ListSkeleton variant="stats" count={4} />
					<ListSkeleton variant="rows" count={3} label="" />
				</>
			)}

			{partial && <div className="qt-error-card" role="status" data-testid="quan-tri-partial">{adminT("someStatisticsCouldnTLoadTheRemainingMetrics")}</div>}

			{error && (
				<div className="qt-error-card" data-testid="quan-tri-error">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5" />
						<span>{adminLabel(error)}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={() => void load()}
					>
						{adminT("tryAgain")}</button>
				</div>
			)}

			{auth?.isAdmin && <ScoringReportsSection />}
			{auth?.can("content:publish") && <ContentReportsSection counts={stats?.reports} onUpdated={() => void load()} />}

			{stats && canReadCollections && (
				<div className="qt-overview-panels">
					<section
						className="qt-panel-card"
						aria-label={adminT("reportedCollections")}
						data-testid="quan-tri-reported-panel"
					>
						<div className="qt-panel-head">
							<h2>
								{adminT("reportedCollections")}{reported ? ` (${reported.total})` : ""}
							</h2>
							<AppLink
								href="/app/quan-tri/bo-suu-tap"
								className="qt-btn qt-btn-outline qt-btn-sm"
								data-testid="quan-tri-open-reported"
							>
								{adminT("viewCollections")}</AppLink>
						</div>
						{!reported ? (
							<p className="qt-panel-empty">
								{adminT("couldnTLoadCollections")}</p>
						) : reported.items.length === 0 ? (
							<p className="qt-panel-empty">
								{adminT("noCollectionsHaveReportsAwaitingAction")}</p>
						) : (
							<div className="qt-panel-list">
								{reported.items.slice(0, 5).map((col) => (
									<AppLink
										key={col.id}
										href={`/app/quan-tri/bo-suu-tap/${col.id}`}
										className="qt-panel-row"
										data-testid={`quan-tri-reported-${col.id}`}
									>
										<span className="min-w-0">
											<span className="qt-panel-row-title">{col.name}</span>
											<span className="qt-panel-row-sub">{adminLabel(col.subtitle)}</span>
										</span>
										<AdminBadge variant="red">
											{col.openReports} {" "}{adminT("reports245")}</AdminBadge>
									</AppLink>
								))}
							</div>
						)}
					</section>
				</div>
			)}
		</div>
	);
}
