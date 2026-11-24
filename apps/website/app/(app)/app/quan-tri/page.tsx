"use client";

import {
	ArrowRight,
	BookOpen,
	CheckCircle2,
	FileEdit,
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
	type DashboardDraftItem,
	type DashboardReportedCollection,
	type DashboardStatCard,
	decodeAdminAuth,
	decodeAdminStats,
	decodeDashboardDrafts,
	decodeDashboardReportedCollections,
} from "./quan-tri-data";
import "./quan-tri.css";

function StatIcon({ id }: { id: DashboardStatCard["id"] }) {
	switch (id) {
		case "users":
			return <Users size={20} aria-hidden="true" />;
		case "dictionary":
			return <BookOpen size={20} aria-hidden="true" />;
		case "published":
			return <CheckCircle2 size={20} aria-hidden="true" />;
		case "pending":
			return <FileEdit size={20} aria-hidden="true" />;
		case "sessions":
			return <KeyRound size={20} aria-hidden="true" />;
	}
}

export default function AdminDashboardPage() {
	const { request } = useAppAccount();
	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [stats, setStats] = useState<AdminStats | null>(null);
	// Null when the list could not be read.
	const [drafts, setDrafts] = useState<{
		items: DashboardDraftItem[];
		total: number;
	} | null>(null);
	const [reported, setReported] = useState<{
		items: DashboardReportedCollection[];
		total: number;
	} | null>(null);
	const [busy, setBusy] = useState(true);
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
			const [currentStats, draftList, reportedList] = await Promise.all([
				request("/api/v1/admin/stats", (raw) => decodeAdminStats(raw), {
					signal: controller.signal,
				}),
				currentAuth.can("dictionary:read")
					? request(
							"/api/v1/staff/content?page=1&limit=5&status=DRAFT",
							(raw) => decodeDashboardDrafts(raw),
							{ signal: controller.signal },
						).catch(() => null)
					: null,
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
			setDrafts(draftList);
			setReported(reportedList);
		} catch {
			if (controller.signal.aborted || version !== versionRef.current) return;
			setError("Không thể tải số liệu quản trị. Vui lòng thử lại.");
		} finally {
			if (!controller.signal.aborted && version === versionRef.current) {
				setBusy(false);
			}
		}
	}, [request]);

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
				routeLabel="Quản trị"
				canBackOverview={false}
			/>
		);
	}

	const statCards = auth && stats ? buildDashboardStatCards(auth, stats) : [];
	const canReadDictionary = Boolean(auth?.can("dictionary:read"));
	const canReadCollections = Boolean(auth?.can("collections:read"));

	return (
		<div className="qt-page" data-testid="quan-tri-dashboard">
			<div className="qt-page-header">
				<div className="qt-page-heading">
					{auth && (
						<AdminBadge variant={auth.isAdmin ? "blue" : "teal"}>
							{auth.isAdmin
								? "Tổng quan Quản trị viên (Admin)"
								: auth.customRoleName || "Tổng quan Nhân viên"}
						</AdminBadge>
					)}
					<h1>Bảng điều khiển hệ thống và nội dung</h1>
					<p>Nhấn vào từng chỉ số để mở nhanh danh sách quản lý tương ứng.</p>
				</div>
				<div className="qt-page-actions">
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy}
						onClick={() => void load()}
						data-testid="quan-tri-refresh"
					>
						<RefreshCw size={16} aria-hidden="true" />
						<span>Làm mới</span>
					</button>
				</div>
			</div>

			{busy && (
				<div className="qt-progress-slot">
					<div
						className="qt-progress"
						role="progressbar"
						aria-label="Đang tải số liệu quản trị"
						data-testid="quan-tri-loading"
					/>
				</div>
			)}

			{busy && !stats && (
				<>
					<ListSkeleton variant="stats" count={5} />
					<ListSkeleton variant="rows" count={3} label="" />
				</>
			)}

			{error && (
				<div className="qt-error-card" data-testid="quan-tri-error">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5" />
						<span>{error}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={() => void load()}
					>
						Thử lại
					</button>
				</div>
			)}

			{statCards.length > 0 && (
				<section
					className="qt-stats-grid"
					aria-label="Số liệu tổng quan"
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
								<span className="qt-kpi-label">{card.label}</span>
								<span className="qt-kpi-hint">{card.hint}</span>
							</div>
						</AppLink>
					))}
				</section>
			)}

			{stats && (canReadDictionary || canReadCollections) && (
				<div className="qt-overview-panels">
					{canReadDictionary && (
						<section
							className="qt-panel-card"
							aria-label="Bản nháp chờ duyệt"
							data-testid="quan-tri-drafts-panel"
						>
							<div className="qt-panel-head">
								<h2>Bản nháp chờ duyệt ({stats.contentPending})</h2>
								<AppLink
									href="/app/quan-tri/noi-dung?filter=pending"
									className="qt-btn qt-btn-outline qt-btn-sm"
									data-testid="quan-tri-open-drafts"
								>
									Mở duyệt nội dung
								</AppLink>
							</div>
							{!drafts ? (
								<p className="qt-panel-empty">Chưa tải được danh sách bản nháp.</p>
							) : drafts.items.length === 0 ? (
								<p className="qt-panel-empty">
									Hiện không có bản nháp nào đang chờ duyệt.
								</p>
							) : (
								<div className="qt-panel-list">
									{drafts.items.map((item) => (
										<AppLink
											key={item.id}
											href={`/app/quan-tri/noi-dung/${item.id}`}
											className="qt-panel-row"
											data-testid={`quan-tri-draft-${item.id}`}
										>
											<span className="min-w-0">
												<span className="qt-panel-row-title">{item.word}</span>
												<span className="qt-panel-row-sub">
													{item.author
														? `${item.category} • ${item.author}`
														: item.category}
												</span>
											</span>
											<AdminBadge variant="amber">Bản nháp</AdminBadge>
										</AppLink>
									))}
								</div>
							)}
						</section>
					)}

					{canReadCollections && (
						<section
							className="qt-panel-card"
							aria-label="Bộ sưu tập có báo cáo"
							data-testid="quan-tri-reported-panel"
						>
							<div className="qt-panel-head">
								<h2>
									Bộ sưu tập có báo cáo{reported ? ` (${reported.total})` : ""}
								</h2>
								<AppLink
									href="/app/quan-tri/bo-suu-tap"
									className="qt-btn qt-btn-outline qt-btn-sm"
									data-testid="quan-tri-open-reported"
								>
									Xem bộ sưu tập
								</AppLink>
							</div>
							{!reported ? (
								<p className="qt-panel-empty">
									Chưa tải được danh sách bộ sưu tập.
								</p>
							) : reported.items.length === 0 ? (
								<p className="qt-panel-empty">
									Hiện chưa có bộ sưu tập nào có báo cáo chờ xử lý.
								</p>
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
												<span className="qt-panel-row-sub">{col.subtitle}</span>
											</span>
											<AdminBadge variant="red">
												{col.openReports} báo cáo
											</AdminBadge>
										</AppLink>
									))}
								</div>
							)}
						</section>
					)}
				</div>
			)}
		</div>
	);
}
