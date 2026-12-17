"use client";

import { useAdminCopy } from "../../../../lib/i18n/admin-client";

import {
	ArrowLeft,
  Award,
	BookOpen,
	ChevronRight,
	FileCheck2,
	FolderHeart,
	FolderTree,
	GraduationCap,
	KeyRound,
	LayoutDashboard,
	type LucideIcon,
	Menu,
	Palette,
	Shield,
	ShieldCheck,
	Users,
	X,
} from "lucide-react";
import { usePathname } from "../../../../lib/i18n/app-navigation";
import { type ReactNode, useContext, useEffect, useState } from "react";
import { NavigationCountBadge, NavigationCountsContext } from "../../../../components/navigation-counts";
import { AppLink } from "../../../../components/app-link";
import { NotificationBell } from "../../../../components/app-notifications";
import { AppThemeButton } from "../../../../components/theme-picker-button";
import { useAppAccount } from "../../../../components/app-session-guard";
import {
	AppAccountMenu,
	AppDictionaryLink,
	AppLanguageSwitch,
	useDesktopLayout,
} from "../../../../components/app-shell";
import { AdminBadge, ModalDialog } from "./admin-ui";
import {
	type AdminAuth,
	type AdminBadgeVariant,
	type AdminModuleCard,
	buildAdminModules,
	decodeAdminAuth,
} from "./quan-tri-data";
import "./quan-tri.css";

type NavKey = AdminModuleCard["key"];

const navIcons: Record<NavKey, LucideIcon> = {
  teachers: GraduationCap,
  rewards: Award,
	themes: Palette,
	content: FileCheck2,
	contentReview: FileCheck2,
	dictionary: BookOpen,
	categories: FolderTree,
	collections: FolderHeart,
	learning: GraduationCap,
	users: Users,
	roles: ShieldCheck,
	sessions: KeyRound,
};

const navGroups: { title: string; keys: NavKey[] }[] = [
	{
		title: "Quản trị nội dung",
		keys: ["contentReview", "content", "dictionary", "categories", "collections", "learning"],
	},
	{ title: "Quản trị hệ thống", keys: ["teachers", "users", "roles", "sessions", "rewards", "themes"] },
];

function resolveRoleBadge(auth: AdminAuth | null): {
	label: string;
	subtitle: string;
	variant: AdminBadgeVariant;
} {
	if (!auth) {
		return { label: "Quản trị", subtitle: "Đang xác minh quyền", variant: "neutral" };
	}
	if (auth.customRoleName) {
		return {
			label: auth.customRoleName,
			subtitle: auth.isAdmin ? "Quản trị hệ thống" : "Quản trị nội dung",
			variant: auth.isAdmin ? "blue" : "teal",
		};
	}
	if (auth.isAdmin) {
		return {
			label: "Quản trị viên (Admin)",
			subtitle: "Quản trị hệ thống",
			variant: "blue",
		};
	}
	if (auth.isStaff) {
		return {
			label: "Nhân viên",
			subtitle: "Quản trị nội dung",
			variant: "teal",
		};
	}
	return {
		label: "Không có quyền quản trị",
		subtitle: "Quyền truy cập",
		variant: "neutral",
	};
}

function resolveRouteCrumb(path: string): {
	sectionLabel?: string;
	sectionHref?: string;
	currentLabel: string;
} {
	if (path === "/app/quan-tri") {
		return { currentLabel: "Tổng quan" };
	}
  if (path === "/app/quan-tri/phan-thuong") return { currentLabel: "Phần thưởng" };
  if (path === "/app/quan-tri/giao-dien") return { currentLabel: "themesNav" };
  if (path === '/app/quan-tri/giao-vien') return {currentLabel: 'Duyệt giáo viên'};
	if (path === "/app/quan-tri/hoc-tap") {
		return { currentLabel: "Học tập" };
	}
	if (path === "/app/quan-tri/duyet-noi-dung") {
		return { currentLabel: "Duyệt nội dung" };
	}
	if (path === "/app/quan-tri/noi-dung") {
		return { currentLabel: "Duyệt nội dung" };
	}
	if (path.startsWith("/app/quan-tri/noi-dung/")) {
		return {
			sectionLabel: "Duyệt nội dung",
			sectionHref: "/app/quan-tri/noi-dung",
			currentLabel: "Chi tiết nội dung",
		};
	}
	if (path === "/app/quan-tri/nguoi-dung") {
		return { currentLabel: "Người dùng" };
	}
	if (path.startsWith("/app/quan-tri/nguoi-dung/")) {
		return {
			sectionLabel: "Người dùng",
			sectionHref: "/app/quan-tri/nguoi-dung",
			currentLabel: "Chi tiết người dùng",
		};
	}
	if (path === "/app/quan-tri/tu-dien") {
		return { currentLabel: "Từ điển" };
	}
	if (path === "/app/quan-tri/danh-muc") {
		return { currentLabel: "Danh mục" };
	}
	if (path === "/app/quan-tri/bo-suu-tap") {
		return { currentLabel: "Bộ sưu tập công khai" };
	}
	if (path.startsWith("/app/quan-tri/bo-suu-tap/")) {
		return {
			sectionLabel: "Bộ sưu tập công khai",
			sectionHref: "/app/quan-tri/bo-suu-tap",
			currentLabel: "Kiểm duyệt bộ",
		};
	}
	if (path === "/app/quan-tri/tai-khoan") {
		return { currentLabel: "Tài khoản" };
	}
	if (path === "/app/quan-tri/vai-tro") {
		return { currentLabel: "Vai trò & Phân quyền" };
	}
	if (path === "/app/quan-tri/phien-dang-nhap") {
		return { currentLabel: "Phiên đăng nhập" };
	}
	return { currentLabel: "Quản trị" };
}

function NavItem({
	href,
	label,
	icon: Icon,
	testId,
	current,
	onNavigate,
	count,
}: {
	href: string;
	label: string;
	icon: LucideIcon;
	testId: string;
	current: boolean;
	onNavigate: () => void;
	count?: number;
}) {
	const { label: adminLabel } = useAdminCopy();
	return (
		<li>
			<AppLink
				href={href}
				aria-current={current ? "page" : undefined}
				data-testid={testId}
				className="qt-nav-link"
				onClick={onNavigate}
			>
				<Icon size={22} aria-hidden="true" />
				<span className="qt-nav-label">{adminLabel(label)}</span>
				<NavigationCountBadge count={count} />
			</AppLink>
		</li>
	);
}

/** Draws the administration frame. The pages and the API still check every permission themselves. */
export function AdminShell({ children }: { children: ReactNode }) {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const path = usePathname();
	const { request } = useAppAccount();
	const counts = useContext(NavigationCountsContext);
	const desktop = useDesktopLayout();
	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [menuOpen, setMenuOpen] = useState(false);

	// One read per visit; it only repeats while no read has succeeded, so a failed read recovers.
	const retryKey = auth ? "" : path;
	// biome-ignore lint/correctness/useExhaustiveDependencies: The retry key is the reason to read again.
	useEffect(() => {
		const controller = new AbortController();
		request("/api/v1/auth/me", (raw) => decodeAdminAuth(raw), {
			signal: controller.signal,
		}).then(
			(next) => {
				if (!controller.signal.aborted) setAuth(next);
			},
			() => {
				/* The page shows the error; the menu keeps the last known permissions. */
			},
		);
		return () => controller.abort();
	}, [request, retryKey]);

	const modules = auth ? buildAdminModules(auth) : [];
	const role = resolveRoleBadge(auth);
	const crumb = resolveRouteCrumb(path);
	useEffect(() => {
		document.title = adminT("valueAdministrationSignvoice", { v0: String(adminLabel(crumb.currentLabel)) });
	}, [crumb.currentLabel, adminT, adminLabel]);
	const closeMenu = () => setMenuOpen(false);

	const brand = (
		<div className="qt-sidebar-brand">
			<span className="qt-sidebar-mark" aria-hidden="true">
				<Shield size={20} />
			</span>
			<span className="min-w-0">
				<span className="qt-sidebar-title">SignVoice Admin</span>
				<span className="qt-sidebar-sub">{adminLabel(role.subtitle)}</span>
			</span>
		</div>
	);

	const sidebar = (
		<>
			<nav
				aria-label={adminT("adminNavigation")}
				data-testid="admin-nav"
				className="qt-sidebar-nav"
			>
				{auth?.isStaff && (
					<ul className="qt-nav-list">
						<NavItem
							href="/app/quan-tri"
							label={adminT("overview")}
							icon={LayoutDashboard}
							testId="admin-nav-overview"
							current={path === "/app/quan-tri"}
							onNavigate={closeMenu}
						/>
					</ul>
				)}
				{navGroups.map(({ title, keys }) => {
					const items = keys.flatMap((key) =>
						modules.filter((item) => item.key === key),
					);
					return items.length > 0 ? (
						<div key={title}>
							<p className="qt-nav-group-label">{adminLabel(title)}</p>
							<ul className="qt-nav-list" aria-label={adminLabel(title)}>
								{items.map((item) => (
									<NavItem
										key={item.key}
										href={item.href}
										label={adminLabel(item.title)}
										icon={navIcons[item.key]}
										testId={`admin-nav-${item.key}`}
										count={item.key === 'contentReview' ? (auth?.can('dictionary:write') ? counts.contentReview : undefined)
                      : item.key === 'teachers' ? counts.teachers
                      : item.key === 'collections' && auth?.can('collections:moderate') ? counts.collections : undefined}
										current={
											path === item.href || path.startsWith(`${item.href}/`)
										}
										onNavigate={closeMenu}
									/>
								))}
							</ul>
						</div>
					) : null;
				})}
			</nav>
			<div className="qt-sidebar-footer">
				<AppLink
					href="/app"
					data-testid="admin-back-to-app"
					className="qt-back-app-btn"
				>
					<ArrowLeft size={16} aria-hidden="true" />
					<span>{adminT("backToApp")}</span>
				</AppLink>
			</div>
		</>
	);

	const badge = (
		<span data-testid="admin-role-badge" className="qt-role-badge">
			<AdminBadge variant={role.variant}>
				{!desktop && auth?.isAdmin && !auth.customRoleName
					? "Admin"
					: (auth?.customRoleName ? role.label : adminLabel(role.label))}
			</AdminBadge>
		</span>
	);

	return (
		<div data-testid="admin-shell" className="qt-shell">
			{desktop && (
				<aside className="qt-sidebar">
					{brand}
					{sidebar}
				</aside>
			)}

			<div className="qt-shell-body">
				<header data-testid="admin-header" className="qt-shell-header">
					<div className="qt-header-left">
						{desktop ? (
							<>
								{badge}
								<nav aria-label={adminT("breadcrumbs")} className="qt-header-crumb">
									{path !== "/app/quan-tri" && (
										<>
											<AppLink href="/app/quan-tri" className="qt-crumb-link">
												{adminT("overview")}</AppLink>
											<ChevronRight size={14} aria-hidden="true" />
										</>
									)}
									{crumb.sectionHref && (
										<>
											<AppLink
												href={crumb.sectionHref}
												className="qt-crumb-link"
											>
												{adminLabel(crumb.sectionLabel)}
											</AppLink>
											<ChevronRight size={14} aria-hidden="true" />
										</>
									)}
									<span className="qt-crumb-current" aria-current="page">
										{adminLabel(crumb.currentLabel)}
									</span>
								</nav>
							</>
						) : (
							<>
								<button
									type="button"
									className="qt-icon-btn"
									aria-label={adminT("openAdminMenu")}
									aria-haspopup="dialog"
									aria-expanded={menuOpen}
									data-testid="admin-mobile-menu-trigger"
									onClick={() => setMenuOpen(true)}
								>
									<Menu size={20} aria-hidden="true" />
								</button>
								<div className="min-w-0">
									<p className="qt-mobile-brand">{adminT("mobileAdmin")}</p>
									{badge}
								</div>
							</>
						)}
					</div>
					<div className="app-header-actions">
						<AppLanguageSwitch />
						<AppDictionaryLink />
						<NotificationBell />
						<AppThemeButton />
						<AppAccountMenu />
					</div>
				</header>

				<main
					id="noi-dung"
					tabIndex={-1}
					data-testid="admin-main"
					className="qt-shell-main"
				>
					<div className="qt-shell-container">{children}</div>
				</main>
			</div>

			{!desktop && menuOpen && (
				<ModalDialog
					open
					onClose={closeMenu}
					ariaLabel={adminT("adminMenu")}
					testId="admin-mobile-drawer"
					panelClassName="qt-mobile-drawer"
				>
					<div className="qt-mobile-drawer-head">
						{brand}
						<button
							type="button"
							className="qt-icon-btn"
							aria-label={adminT("closeMenu")}
							onClick={closeMenu}
						>
							<X size={19} aria-hidden="true" />
						</button>
					</div>
					{sidebar}
				</ModalDialog>
			)}
		</div>
	);
}
