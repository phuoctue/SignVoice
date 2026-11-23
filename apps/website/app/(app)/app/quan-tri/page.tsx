"use client";

import {
	BookMarked,
	BookOpen,
	CheckCircle2,
	ChevronRight,
	ClipboardList,
	FolderTree,
	Laptop,
	ShieldCheck,
	Users,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../components/app-shell";
import { ListSkeleton } from "../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import {
	type AdminAuth,
	type AdminModuleCard,
	type AdminStats,
	buildAdminModules,
	buildDashboardStatCards,
	buildStaffQuickActions,
	type DashboardStatCard,
	decodeAdminAuth,
	decodeAdminStats,
} from "./quan-tri-data";
import "./quan-tri.css";

function StatIcon({ id }: { id: DashboardStatCard["id"] }) {
	switch (id) {
		case "users":
			return <Users size={22} aria-hidden="true" />;
		case "dictionary":
			return <BookOpen size={22} aria-hidden="true" />;
		case "published":
			return <CheckCircle2 size={22} aria-hidden="true" />;
		case "pending":
			return <ClipboardList size={22} aria-hidden="true" />;
		case "sessions":
			return <Laptop size={22} aria-hidden="true" />;
	}
}

function ModuleIcon({ moduleKey }: { moduleKey: AdminModuleCard["key"] }) {
	switch (moduleKey) {
		case "users":
			return <Users size={22} aria-hidden="true" />;
		case "roles":
			return <ShieldCheck size={22} aria-hidden="true" />;
		case "dictionary":
			return <BookOpen size={22} aria-hidden="true" />;
		case "categories":
			return <FolderTree size={22} aria-hidden="true" />;
		case "collections":
			return <BookMarked size={22} aria-hidden="true" />;
		case "sessions":
			return <Laptop size={22} aria-hidden="true" />;
		case "content":
			return <ClipboardList size={22} aria-hidden="true" />;
	}
}

export default function AdminDashboardPage() {
	const { request } = useAppAccount();
	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [stats, setStats] = useState<AdminStats | null>(null);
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
			const currentStats = await request(
				"/api/v1/admin/stats",
				(raw) => decodeAdminStats(raw),
				{ signal: controller.signal },
			);
			if (controller.signal.aborted || version !== versionRef.current) return;
			setStats(currentStats);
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
			<div className="qt-page" data-testid="quan-tri-unauthorized">
				<AppHeaderContent title="Quyền truy cập" />
				<div className="qt-unauthorized" role="status">
					Bạn không có quyền truy cập trang này.
				</div>
			</div>
		);
	}

	const statCards =
		auth && stats ? buildDashboardStatCards(auth, stats) : [];
	const modules = auth ? buildAdminModules(auth) : [];
	const quickActions = auth ? buildStaffQuickActions(auth) : [];

	return (
		<div className="qt-page" data-testid="quan-tri-dashboard">
			<AppHeaderContent
				title="Quản trị"
				actions={
					<button
						type="button"
						className="app-header-action hub-refresh-mobile"
						title="Làm mới"
						aria-label="Làm mới"
						disabled={busy}
						onClick={() => void load()}
					>
						<MaterialIcon name="refresh" className="size-6" />
					</button>
				}
			/>

			<div className="qt-toolbar">
				<button
					type="button"
					className="qt-refresh-btn"
					disabled={busy}
					onClick={() => void load()}
					data-testid="quan-tri-refresh"
				>
					<MaterialIcon name="refresh" className="size-[18px]" />
					<span>Làm mới</span>
				</button>
			</div>

			<div className="qt-heading">
				<h2>Tổng quan</h2>
				<p>
					{auth?.isAdmin
						? "Quản lý hệ thống và nội dung"
						: "Quản lý từ điển, danh mục và duyệt nội dung"}
				</p>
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
					<ListSkeleton variant="rows" count={4} label="" />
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
						className="qt-btn qt-btn-outline"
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
						<article
							key={card.id}
							className="qt-stat-card"
							data-testid={`quan-tri-stat-${card.id}`}
						>
							<span className="qt-stat-icon">
								<StatIcon id={card.id} />
							</span>
							<span className="qt-stat-value">{card.value}</span>
							<span className="qt-stat-label">{card.label}</span>
						</article>
					))}
				</section>
			)}

			{modules.length > 0 && (
				<>
					<h2 className="qt-section-title">Quản lý</h2>
					<section
						className="qt-module-list"
						aria-label="Phân hệ quản lý"
						data-testid="quan-tri-modules"
					>
						{modules.map((module) => (
							<AppLink
								key={module.key}
								href={module.href}
								className="qt-module-card"
								data-testid={`quan-tri-module-${module.key}`}
							>
								<span className="qt-module-main">
									<span className="qt-module-icon">
										<ModuleIcon moduleKey={module.key} />
									</span>
									<span className="qt-module-text">
										<span className="qt-module-title">{module.title}</span>
										<span className="qt-module-subtitle">
											{module.subtitle}
										</span>
									</span>
								</span>
								<ChevronRight
									size={20}
									className="qt-module-chevron"
									aria-hidden="true"
								/>
							</AppLink>
						))}
					</section>
				</>
			)}

			{quickActions.length > 0 && (
				<>
					<h2 className="qt-section-title">Thao tác nhanh</h2>
					<section
						className="qt-module-list"
						aria-label="Thao tác nhanh nhân viên"
						data-testid="quan-tri-quick-actions"
					>
						{quickActions.map((action) => (
							<AppLink
								key={action.key}
								href={action.href}
								className="qt-module-card"
								data-testid={`quan-tri-action-${action.key}`}
							>
								<span className="qt-module-main">
									<span className="qt-module-icon">
										{action.key === "view-users" ? (
											<Users size={22} aria-hidden="true" />
										) : (
											<ClipboardList size={22} aria-hidden="true" />
										)}
									</span>
									<span className="qt-module-text">
										<span className="qt-module-title">{action.title}</span>
										<span className="qt-module-subtitle">
											{action.subtitle}
										</span>
									</span>
								</span>
								<ChevronRight
									size={20}
									className="qt-module-chevron"
									aria-hidden="true"
								/>
							</AppLink>
						))}
					</section>
				</>
			)}
		</div>
	);
}
