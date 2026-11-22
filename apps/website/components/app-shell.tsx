"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { accountMenuLinks } from "../lib/app-account-menu";
import { desktopRoutes, mobileRoutes, screenHref } from "../lib/app-routes";
import { readSessionHints } from "../lib/auth-session";
import { notify } from "../lib/notify";
import { cn } from "../lib/ui-utils";
import { useAppAccount } from "./app-session-guard";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui-app/dropdown-menu";
import { MaterialIcon, type MaterialIconName } from "./ui-app/material-icon";

const SIDEBAR_STORAGE_KEY = "web_sidebar_expanded";
const THEME_STORAGE_KEY = "signvoice-theme";
const DESKTOP_QUERY = "(min-width: 900px)";
const staffRoute = { id: "admin", label: "Quản trị", next: "/app/quan-tri", legacy: "/admin", migrated: false } as const;
const staffIcon = { default: "admin_panel_settings_outlined", selected: "admin_panel_settings_outlined" } as const;

const desktopIcons: Record<string, { default: MaterialIconName; selected: MaterialIconName }> = {
  dashboard: { default: "dashboard_outlined", selected: "dashboard" },
  communicate: { default: "forum_outlined", selected: "forum" },
  dictionary: { default: "menu_book_outlined", selected: "menu_book" },
  history: { default: "history", selected: "history" },
  admin: staffIcon,
};

const mobileIcons: Record<string, { default: MaterialIconName; selected: MaterialIconName }> = {
  home: { default: "home_outlined", selected: "home" },
  dictionary: { default: "menu_book_outlined", selected: "menu_book" },
  history: { default: "history", selected: "history" },
  profile: { default: "person_outline", selected: "person" },
  admin: staffIcon,
};

function readSidebarExpanded() {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function resolveDarkTheme() {
  if (typeof document === "undefined") return false;
  const theme = document.documentElement.dataset.theme;
  return theme ? theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function useDesktopLayout() {
  const [desktop, setDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(DESKTOP_QUERY).matches : true,
  );

  useEffect(() => {
    const media = window.matchMedia(DESKTOP_QUERY);
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return desktop;
}

function showStaffLink() {
  try {
    // A session hint only controls link visibility. Flutter verifies navigation.
    const role = readSessionHints(window.localStorage).role;
    return role === '"STAFF"' || role === '"ADMIN"';
  } catch {
    return false;
  }
}

function useAppTheme() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => setDark(resolveDarkTheme());
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    media.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", sync);
    };
  }, []);

  function toggleTheme() {
    const root = document.documentElement;
    const next =
      getComputedStyle(root).colorScheme === "dark" ||
      (!root.dataset.theme && window.matchMedia("(prefers-color-scheme: dark)").matches)
        ? "light"
        : "dark";
    root.dataset.theme = next;
    setDark(next === "dark");
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* The current page still updates. */
    }
  }

  return { dark, toggleTheme };
}

function NotificationBellPlaceholder() {
  return (
    <button
      type="button"
      data-testid="app-notifications"
      aria-label="Thông báo"
      title="Thông báo"
      className="inline-flex size-11 items-center justify-center rounded-full border-0 bg-transparent text-foreground transition-colors motion-reduce:transition-none hover:bg-foreground/[0.08]"
    >
      <MaterialIcon name="notifications_none" className="size-6 shrink-0" />
    </button>
  );
}

export function AppShell({ children, onLogout }: { children: ReactNode; onLogout: () => Promise<void> }) {
  const path = usePathname();
  const { displayName, email, isGuest } = useAppAccount();
  const { profile, study } = accountMenuLinks(isGuest);
  const desktop = useDesktopLayout();
  const [expanded, setExpanded] = useState(readSidebarExpanded);
  const { dark, toggleTheme } = useAppTheme();
  const staff = showStaffLink();

  useEffect(() => {
    const handleOffline = () => {
      notify.warning("Mất kết nối mạng. Vui lòng kiểm tra đường truyền của bạn.");
    };
    const handleOnline = () => {
      notify.success("Đã khôi phục kết nối mạng.");
    };
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  function toggleSidebar() {
    setExpanded((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        /* Keep UI state working even if storage is unavailable. */
      }
      return next;
    });
  }

  async function handleLogout() {
    try {
      await onLogout();
    } catch {
      notify.error("Không thể đăng xuất. Vui lòng thử lại.");
    }
  }

  const trimmedName = displayName.trim();
  const avatarInitial = trimmedName ? Array.from(trimmedName)[0].toUpperCase() : "S";
  const isCurrentRoute = (href: string) =>
    href === "/app" ? path === "/app" : path === href || path.startsWith(`${href}/`);
  const currentRoute = desktopRoutes.find((route) => isCurrentRoute(screenHref(route)));
  const currentTitle =
    path === "/app/tu-dien"
      ? "Từ điển ký hiệu"
      : path.startsWith("/app/tu-dien/")
        ? "Chi tiết ký hiệu"
        : (currentRoute?.label ?? "Tổng quan");

  const renderAccountMenuItems = (includeSummary: boolean) => (
    <>
      {includeSummary && (
        <>
          <div className="flex items-center gap-3 px-3 py-2">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-[15px] font-bold text-primary-foreground"
            >
              {avatarInitial}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-foreground">{displayName}</div>
              {email && <div className="mt-1 truncate text-xs text-muted-foreground">{email}</div>}
            </div>
          </div>
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuItem asChild className="gap-3">
        <a data-slot="dropdown-menu-item" href={profile.href} className="no-underline">
          <MaterialIcon name="person_outline" className="size-5 shrink-0 text-muted-foreground" />
          <span>{profile.label}</span>
        </a>
      </DropdownMenuItem>
      {includeSummary && (
        <>
          {study && (
            <DropdownMenuItem asChild className="gap-3">
              <a data-slot="dropdown-menu-item" href={study.href} className="no-underline">
                <MaterialIcon name="event_note_outlined" className="size-5 shrink-0 text-muted-foreground" />
                <span>{study.label}</span>
              </a>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild className="gap-3">
            <a data-slot="dropdown-menu-item" href="/legacy-web#/S27" className="no-underline">
              <MaterialIcon name="headphones_outlined" className="size-5 shrink-0 text-muted-foreground" />
              <span>Cài đặt giọng nói</span>
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="gap-3">
            <a data-slot="dropdown-menu-item" href="/legacy-web#/S28" className="no-underline">
              <MaterialIcon name="accessibility_new_outlined" className="size-5 shrink-0 text-muted-foreground" />
              <span>Giao diện &amp; Trợ năng</span>
            </a>
          </DropdownMenuItem>
        </>
      )}
      <DropdownMenuItem
        data-testid="app-theme-toggle"
        onSelect={toggleTheme}
        className="gap-3"
      >
        <MaterialIcon
          name={dark ? "light_mode_outlined" : "dark_mode_outlined"}
          className="size-5 shrink-0 text-muted-foreground"
        />
        <span>{dark ? "Giao diện sáng" : "Giao diện tối"}</span>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        data-testid="app-logout"
        onSelect={() => {
          void handleLogout();
        }}
        className="gap-3 text-[var(--ui-destructive-text)] focus:text-[var(--ui-destructive-text)]"
      >
        <MaterialIcon name="logout" className="size-5 shrink-0" />
        <span>Đăng xuất</span>
      </DropdownMenuItem>
    </>
  );

  if (desktop) {
    return (
      <div data-testid="app-shell" className="app-ui-scope flex min-h-dvh bg-background text-foreground">
        <button className="skip" type="button" onClick={() => document.getElementById("noi-dung")?.focus()}>
          Đến nội dung chính
        </button>

        <aside
          data-expanded={expanded ? "true" : "false"}
          className={cn(
            "sticky top-0 z-20 flex h-dvh shrink-0 flex-col overflow-hidden border-r border-border bg-card transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
            expanded ? "w-[248px]" : "w-[80px]",
          )}
        >
          <div className="flex h-full w-[248px] flex-col">
            <a
              href="/"
              aria-label="Về trang giới thiệu SignVoice"
              title={expanded ? undefined : "SignVoice"}
              className="app-brand flex h-16 shrink-0 items-center no-underline"
            >
              <span className="flex w-[80px] shrink-0 items-center justify-center">
                <MaterialIcon name="sign_language" className="size-7 shrink-0" />
              </span>
              <span
                className={cn(
                  "truncate pr-3 text-[22px] leading-[28px] font-extrabold tracking-tight text-primary",
                  !expanded && "sr-only",
                )}
              >
                SignVoice
              </span>
            </a>

            <div className="h-px shrink-0 bg-border" />

            <nav aria-label="Điều hướng học tập" data-testid="app-nav" className="flex-1 overflow-y-auto p-3">
              <ul className="m-0 list-none p-0">
                {(staff ? [...desktopRoutes, staffRoute] : desktopRoutes).map((route) => {
                  const href = screenHref(route);
                  const current = isCurrentRoute(href);
                  const icon = desktopIcons[route.id] ?? desktopIcons.dashboard;
                  return (
                    <li key={route.id} className="mb-2">
                      <a
                        href={href}
                        aria-current={current ? "page" : undefined}
                        aria-label={route.label}
                        title={expanded ? undefined : route.label}
                        className={cn(
                          "app-nav-sidebar flex min-h-[52px] items-center rounded-[12px] px-4 py-[14px] text-sm font-medium no-underline transition-[width,background-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                          expanded ? "w-[224px]" : "w-[56px]",
                          current
                            ? "bg-[var(--ui-primary-container)] text-[var(--ui-on-primary-container)]"
                            : "bg-transparent text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground",
                        )}
                        onClick={(event) => {
                          if (href === path && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                            event.preventDefault();
                          }
                        }}
                      >
                        <MaterialIcon name={current ? icon.selected : icon.default} className="size-6 shrink-0" />
                        <span className={cn("ml-3 truncate", !expanded && "sr-only")}>{route.label}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="h-px shrink-0 bg-border" />

            <button
              type="button"
              data-testid="app-sidebar-toggle"
              onClick={toggleSidebar}
              aria-expanded={expanded}
              aria-label={expanded ? "Thu gọn thanh điều hướng" : "Mở thanh điều hướng"}
              title={expanded ? "Thu gọn thanh điều hướng" : "Mở thanh điều hướng"}
              className={cn(
                "flex h-[52px] shrink-0 items-center justify-center gap-2 border-0 bg-transparent text-sm font-semibold text-primary transition-[width,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-foreground/[0.08] motion-reduce:transition-none",
                expanded ? "w-[248px] px-4" : "w-[80px]",
              )}
            >
              <MaterialIcon name={expanded ? "chevron_left" : "chevron_right"} className="size-6 shrink-0" />
              {expanded && <span className="truncate">Thu gọn</span>}
            </button>

            <div
              className={cn(
                "shrink-0 px-2 pb-2 transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                expanded ? "w-[248px]" : "w-[80px]",
              )}
            >
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    data-testid="app-sidebar-account-menu"
                    aria-label="Tài khoản trên thanh điều hướng"
                    title="Tài khoản trên thanh điều hướng"
                    className={cn(
                      "flex min-h-[52px] w-full items-center rounded-[12px] border-0 bg-transparent p-2 text-left text-sm font-medium text-foreground transition-colors motion-reduce:transition-none hover:bg-foreground/[0.08]",
                      !expanded && "justify-center",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-[13px] font-bold text-primary-foreground"
                    >
                      {avatarInitial}
                    </span>
                    {expanded && (
                      <>
                        <span className="ml-2.5 flex-1 truncate text-foreground">{displayName}</span>
                        <MaterialIcon name="expand_more" className="ml-1 size-[18px] shrink-0 text-muted-foreground" />
                      </>
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" sideOffset={8} className="min-w-[232px] rounded-2xl p-1.5">
                  {renderAccountMenuItems(false)}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header
            data-testid="app-header"
            className="sticky top-0 z-10 flex h-[57px] shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-4"
          >
            <div className="flex min-w-0 items-center">
              <a
                href="/app"
                className="app-breadcrumb-home inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium no-underline hover:bg-foreground/[0.08]"
              >
                <MaterialIcon name="home_outlined" className="size-[18px] shrink-0" />
                <span>SignVoice</span>
              </a>
              <MaterialIcon name="chevron_right" className="mx-2 size-4 shrink-0 text-muted-foreground" />
              <span className="truncate text-[18px] font-bold text-foreground">{currentTitle}</span>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <NotificationBellPlaceholder />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    data-testid="app-account-menu"
                    aria-label="Menu tài khoản"
                    title="Menu tài khoản"
                    className="inline-flex size-11 items-center justify-center rounded-full border-0 bg-transparent p-1 text-foreground transition-colors motion-reduce:transition-none hover:bg-foreground/[0.08]"
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-9 items-center justify-center rounded-full bg-primary text-[13px] font-bold text-primary-foreground"
                    >
                      {avatarInitial}
                    </span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="bottom" align="end" sideOffset={8} className="min-w-[260px] max-w-[320px] rounded-2xl p-1.5">
                  {renderAccountMenuItems(true)}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          <main id="noi-dung" tabIndex={-1} data-testid="app-main" className="mx-auto w-full max-w-[1440px] flex-1 p-8">
            {children}
          </main>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="app-shell" className="app-ui-scope flex min-h-dvh flex-col bg-background text-foreground">
      <button className="skip" type="button" onClick={() => document.getElementById("noi-dung")?.focus()}>
        Đến nội dung chính
      </button>

      <header
        data-testid="app-header"
        className="sticky top-0 z-10 flex h-[57px] shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-4"
      >
        <a
          href="/"
          aria-label="Về trang giới thiệu SignVoice"
          className="app-brand inline-flex min-h-[44px] shrink-0 items-center text-[18px] font-bold tracking-tight text-foreground no-underline"
        >
          <span>SignVoice</span>
        </a>

        <div className="flex shrink-0 items-center gap-1">
          <div className="mr-3 flex items-center">
            <a href="/legacy-web#/notifications" aria-label="Mở trang thông báo"
              className="app-home-mobile-notifications flex size-10 items-center justify-center rounded-full no-underline hover:bg-foreground/[0.08]">
              <MaterialIcon name="notifications_none" className="size-6" />
            </a>
            <a href="/legacy-web#/profile" aria-label="Mở hồ sơ"
              className="app-home-mobile-profile flex size-9 items-center justify-center rounded-full text-[13px] font-bold no-underline">
              {avatarInitial}
            </a>
          </div>
          <NotificationBellPlaceholder />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                data-testid="app-account-menu"
                aria-label="Menu tài khoản"
                title="Menu tài khoản"
                className="inline-flex size-11 items-center justify-center rounded-full border-0 bg-transparent p-1 text-foreground transition-colors motion-reduce:transition-none hover:bg-foreground/[0.08]"
              >
                <span
                  aria-hidden="true"
                  className="flex size-9 items-center justify-center rounded-full bg-primary text-[13px] font-bold text-primary-foreground"
                >
                  {avatarInitial}
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="bottom" align="end" sideOffset={8} className="min-w-[260px] max-w-[320px] rounded-2xl p-1.5">
              {renderAccountMenuItems(true)}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <main id="noi-dung" tabIndex={-1} data-testid="app-main" className="w-full flex-1 p-5">
        {children}
      </main>

      <nav
        aria-label="Điều hướng học tập"
        data-testid="app-nav"
        className="sticky bottom-0 z-10 shrink-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]"
      >
        <ul className={cn("m-0 grid h-[72px] list-none p-0", staff ? "grid-cols-5" : "grid-cols-4")}>
          {(staff ? [...mobileRoutes, staffRoute] : mobileRoutes).map((route) => {
            const href = screenHref(route);
            const current = isCurrentRoute(href);
            const icon = mobileIcons[route.id] ?? mobileIcons.home;
            return (
              <li key={route.id} className="flex">
                <a
                  href={href}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "app-nav-bottom flex flex-1 flex-col items-center justify-center gap-1 px-1 py-1.5 no-underline",
                    current ? "text-foreground" : "text-muted-foreground",
                  )}
                  onClick={(event) => {
                    if (href === path && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                      event.preventDefault();
                    }
                  }}
                >
                  <span
                    className={cn(
                      "flex h-8 w-16 max-w-full items-center justify-center rounded-[16px] transition-colors motion-reduce:transition-none",
                      current
                        ? "bg-[var(--ui-primary-container)] text-[var(--ui-on-primary-container)]"
                        : "bg-transparent text-muted-foreground",
                    )}
                  >
                    <MaterialIcon name={current ? icon.selected : icon.default} className="size-6 shrink-0" />
                  </span>
                  <span className="max-w-full truncate text-[11px] leading-[14px] font-semibold">{route.label}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
