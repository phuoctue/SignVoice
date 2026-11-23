"use client";

import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { accountMenuLinks } from "../lib/app-account-menu";
import { adminCollectionsPath, adminResourcePaths, appTitle, collectionHref, desktopRoutes, dictionaryBrowseRoute, favoritesRoute, learningHistoryRoute, learningInsightsRoute, mobileRoutes, notificationsRoute, passwordPath, privacyPath, profileEditPath, profileRoute, profileSubPaths, reviewPlaceholderRoute, signCollectionsRoute, signToSpeechPath, speechToSignPath, staffContentPath, staffRoute, staffUsersPath, studyingRoute, topicPath } from "../lib/app-routes";
import { readSessionHints, record } from "../lib/auth-session";
import { syncDisplayPrefsFromStorage } from "../lib/display-prefs";
import { notify } from "../lib/notify";
import { cn } from "../lib/ui-utils";
import { AppLink } from "./app-link";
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
const DESKTOP_QUERY = "(min-width: 900px)";
const dictionary = "/app/tu-dien";
const browse = dictionaryBrowseRoute.next;
const staffIcon = { default: "admin_panel_settings_outlined", selected: "admin_panel_settings_outlined" } as const;
const NOTIFICATION_INTERVAL = 60_000;
const NOTIFICATION_VISIBILITY_AGE = 30_000;
const NOTIFICATION_MAX_BACKOFF = 300_000;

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
    // A session hint only controls link visibility. The API verifies access.
    const role = readSessionHints(window.localStorage).role;
    return role === '"STAFF"' || role === '"ADMIN"';
  } catch {
    return false;
  }
}

const HeaderSlots = createContext<{ title: HTMLElement | null; actions: HTMLElement | null; renderHeading: boolean } | null>(null);

export function AppHeaderContent({ title, actions }: { title?: string; actions?: ReactNode }) {
  const slots = useContext(HeaderSlots);
  return (
    <>
      {title && slots?.title && createPortal(
        slots.renderHeading
          ? <h1 className="truncate text-[18px] font-bold">{title}</h1>
          : <span className="truncate text-[18px] font-bold">{title}</span>,
        slots.title,
      )}
      {slots?.actions && createPortal(actions, slots.actions)}
    </>
  );
}

const iconAction = "app-header-action inline-flex size-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent no-underline hover:bg-foreground/[0.08]";

function AppThemeToggle() {
  const { request } = useAppAccount();
  const [dark, setDark] = useState<boolean>();
  const syncRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const theme = document.documentElement.dataset.theme;
      setDark(theme ? theme === "dark" : scheme.matches);
    };
    sync();
    scheme.addEventListener("change", sync);
    window.addEventListener("signvoice:theme-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      scheme.removeEventListener("change", sync);
      window.removeEventListener("signvoice:theme-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return (
    <button
      type="button"
      data-testid="app-theme-toggle"
      aria-label="Chế độ tối"
      aria-pressed={dark}
      title="Chế độ tối"
      className={iconAction}
      onClick={() => {
        const root = document.documentElement;
        const next = getComputedStyle(root).colorScheme === "dark" ||
          (!root.dataset.theme && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "light" : "dark";
        root.dataset.theme = next;
        setDark(next === "dark");
        try {
          window.localStorage.setItem("signvoice-theme", next);
        } catch {
          /* Keep UI theme updated even when storage is unavailable. */
        }
        window.dispatchEvent(new Event("signvoice:theme-change"));
        syncRequest.current?.abort();
        const controller = new AbortController();
        syncRequest.current = controller;
        void request("/api/v1/users/settings", record, {
          method: "PATCH",
          body: { theme: next === "dark" ? "DARK" : "LIGHT" },
          signal: controller.signal,
        }).catch(() => {
          /* Local theme is already applied; do not block UI on sync failures. */
        });
      }}
    >
      <span className="app-theme-sun"><MaterialIcon name="light_mode_outlined" className="size-6 shrink-0" /></span>
      <span className="app-theme-moon"><MaterialIcon name="dark_mode_outlined" className="size-6 shrink-0" /></span>
    </button>
  );
}

function HeaderLink({ href, label, icon }: { href: string; label: string; icon: MaterialIconName }) {
  return (
    <AppLink href={href} aria-label={label} title={label} className={iconAction}>
      <MaterialIcon name={icon} className="size-6 shrink-0" />
    </AppLink>
  );
}

function useUnreadNotifications() {
  const { request, isGuest } = useAppAccount();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (isGuest) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let busy = false;
    let lastStarted = -Infinity;
    let nextPoll = 0;
    let delay = NOTIFICATION_INTERVAL;
    let reread = false;

    function schedule() {
      window.clearTimeout(timer);
      if (controller.signal.aborted || document.hidden || busy) return;
      timer = window.setTimeout(load, Math.max(0, nextPoll - Date.now()));
    }

    async function load() {
      window.clearTimeout(timer);
      if (busy || document.hidden || controller.signal.aborted) return;
      busy = true;
      lastStarted = Date.now();
      try {
        const count = await request("/api/v1/users/notifications", (value) => {
          const unread = record(value)?.unread;
          if (typeof unread === "number" && Number.isSafeInteger(unread) && unread >= 0) return unread;
        }, { signal: controller.signal });
        if (!controller.signal.aborted) setUnread(count);
        delay = NOTIFICATION_INTERVAL;
      } catch {
        // Keep the last known badge when the inbox cannot be refreshed.
        delay = Math.min(delay * 2, NOTIFICATION_MAX_BACKOFF);
      } finally {
        nextPoll = Date.now() + delay;
        busy = false;
        if (reread) {
          reread = false;
          void load();
        } else schedule();
      }
    }

    function onVisibilityChange() {
      if (!document.hidden && delay === NOTIFICATION_INTERVAL &&
          Date.now() - lastStarted > NOTIFICATION_VISIBILITY_AGE) {
        void load();
      } else {
        schedule();
      }
    }

    function onRead() {
      if (busy) reread = true;
      else void load();
    }

    void load();
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("signvoice:notifications-read", onRead);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("signvoice:notifications-read", onRead);
    };
  }, [request, isGuest]);
  return unread;
}

function NotificationBell({ unread }: { unread: number }) {
  const label = unread ? `Thông báo, ${unread} chưa đọc` : "Thông báo";
  return (
    <AppLink
      href={notificationsRoute.next}
      data-testid="app-notifications"
      aria-label={label}
      title={label}
      className={cn(iconAction, "relative")}
    >
      <MaterialIcon name="notifications_none" className="size-6 shrink-0" />
      {unread > 0 && <span className="app-notification-badge" aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
    </AppLink>
  );
}

export function AppShell({ children, onLogout, banner }: { children: ReactNode; onLogout: () => Promise<void>; banner?: ReactNode }) {
  const path = usePathname();
  const account = useAppAccount();
  const { isGuest } = account;
  const [savedProfile, setSavedProfile] = useState<{ displayName: string; email: string }>();
  const { displayName, email } = savedProfile ?? account;
  useEffect(() => {
    function profileSaved(event: Event) {
      const detail = event instanceof CustomEvent ? record(event.detail) : undefined;
      if (typeof detail?.displayName === "string" && typeof detail.email === "string") {
        setSavedProfile({ displayName: detail.displayName, email: detail.email });
      }
    }
    window.addEventListener("signvoice:profile-saved", profileSaved);
    return () => window.removeEventListener("signvoice:profile-saved", profileSaved);
  }, []);
  const { profile, history } = accountMenuLinks(isGuest);
  const desktop = useDesktopLayout();
  const unread = useUnreadNotifications();
  const [expanded, setExpanded] = useState(readSidebarExpanded);
  const [headerTitle, setHeaderTitle] = useState<HTMLElement | null>(null);
  const [headerActions, setHeaderActions] = useState<HTMLElement | null>(null);
  const staff = showStaffLink();

  useEffect(() => {
    syncDisplayPrefsFromStorage();
    window.addEventListener("storage", syncDisplayPrefsFromStorage);
    return () => window.removeEventListener("storage", syncDisplayPrefsFromStorage);
  }, []);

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
  const hub = path === dictionary || path === studyingRoute.next;
  const list = path === browse || path === favoritesRoute.next;
  const dictionaryDetail = /^\/app\/tu-dien\/[a-fA-F0-9]{24}$/.test(path);
  const savingEntry = /^\/app\/tu-dien\/bo-suu-tap\/them\/([a-fA-F0-9]{24})$/.exec(path)?.[1];
  const collectionDetail = /^\/app\/tu-dien\/bo-suu-tap\/[a-f0-9]{24}$/i.test(path);
  const collectionPicker = /^\/app\/tu-dien\/bo-suu-tap\/([a-f0-9]{24})\/them$/i.exec(path)?.[1];
  const accountBack = path === passwordPath ? profileEditPath : path === profileEditPath || path === privacyPath || profileSubPaths.includes(path) ? profileRoute.next : undefined;
  const review = path === reviewPlaceholderRoute.next || path.startsWith(`${reviewPlaceholderRoute.next}/`);
  const topic = path.startsWith(`${topicPath}/`);
  const learningSecondary = path === learningHistoryRoute.next || path === learningInsightsRoute.next;
  const conversationDetail = /^\/app\/hoi-thoai\/[a-f0-9]{24}$/i.test(path);
  const communicateDetail = path === signToSpeechPath || path === speechToSignPath;
  const staffList = path === staffContentPath || path === staffUsersPath || adminResourcePaths.includes(path);
  const staffContentDetail = /^\/app\/quan-tri\/noi-dung\/[a-f0-9]{24}$/i.test(path);
  const staffUserDetail = /^\/app\/quan-tri\/nguoi-dung\/[a-f0-9]{24}$/i.test(path);
  const adminCollectionDetail = /^\/app\/quan-tri\/bo-suu-tap\/[a-f0-9]{24}$/i.test(path);
  const detail = collectionDetail || collectionPicker || dictionaryDetail || topic || learningSecondary || accountBack || path === favoritesRoute.next ||
    path === notificationsRoute.next || review || conversationDetail || communicateDetail || staffList || staffContentDetail || staffUserDetail || adminCollectionDetail;
  const currentTitle = appTitle(path, desktop);
  const title = (
    <>
      <div ref={setHeaderTitle} className="app-page-title min-w-0" />
      <span className="app-page-title-fallback truncate text-[18px] font-bold">{currentTitle}</span>
    </>
  );

  const renderAccountMenuItems = (includeSummary: boolean) => (
    <>
      {includeSummary && (
        <>
          <div className="flex items-center gap-3 px-3 py-2">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-full app-avatar text-[15px] font-bold"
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
        <AppLink data-slot="dropdown-menu-item" href={profile.href} className="no-underline">
          <MaterialIcon name="person_outline" className="size-5 shrink-0 text-muted-foreground" />
          <span>{profile.label}</span>
        </AppLink>
      </DropdownMenuItem>
      {includeSummary && (
        <>
          {history && (
            <DropdownMenuItem asChild className="gap-3">
              <AppLink data-slot="dropdown-menu-item" href={history.href} className="no-underline">
                <MaterialIcon name="history" className="size-5 shrink-0 text-muted-foreground" />
                <span>{history.label}</span>
              </AppLink>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild className="gap-3">
            <AppLink data-slot="dropdown-menu-item" href="/app/ho-so/giong-doc" className="no-underline">
              <MaterialIcon name="headphones_outlined" className="size-5 shrink-0 text-muted-foreground" />
              <span>Cài đặt giọng nói</span>
            </AppLink>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="gap-3">
            <AppLink data-slot="dropdown-menu-item" href="/app/ho-so/giao-dien" className="no-underline">
              <MaterialIcon name="accessibility_new_outlined" className="size-5 shrink-0 text-muted-foreground" />
              <span>Giao diện &amp; Trợ năng</span>
            </AppLink>
          </DropdownMenuItem>
        </>
      )}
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

  const headerMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid="app-account-menu"
          aria-label="Menu tài khoản"
          title="Menu tài khoản"
          className={cn(iconAction, "ml-2")}
        >
          <span aria-hidden="true" className="app-avatar flex size-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold">
            {avatarInitial}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" sideOffset={8} className="app-account-panel min-w-[280px] max-w-[320px] rounded-2xl p-0">
        {renderAccountMenuItems(true)}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const actions = (
    <div className="flex shrink-0 items-center">
      {hub && <HeaderLink href={browse} label="Khám phá ký hiệu" icon="menu_book_outlined" />}
      <div className="flex items-center" ref={setHeaderActions} />
      {(hub || path === browse) && <HeaderLink href={favoritesRoute.next} label={favoritesRoute.label} icon="favorite_border" />}
      {(desktop || !hub) && <AppThemeToggle />}
      {!isGuest && <NotificationBell unread={unread} />}
      {headerMenu}
    </div>
  );

  const ownsMainHeading = path === "/app" || path === "/app/giao-tiep" || path === dictionary || path === studyingRoute.next || path === browse;
  const dictionarySubpage = path.startsWith(`${dictionary}/`);
  const collectionSubpage = path.startsWith(`${signCollectionsRoute.next}/`);
  const breadcrumbLink = "app-breadcrumb-home inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm no-underline hover:bg-foreground/[0.08]";

  const back = (list || detail || savingEntry) && (!desktop || path !== learningInsightsRoute.next) && (
    <HeaderLink href={accountBack ?? (adminCollectionDetail ? adminCollectionsPath : staffContentDetail ? staffContentPath : staffUserDetail ? staffUsersPath : staffList ? staffRoute.next : communicateDetail ? "/app/giao-tiep" : conversationDetail ? "/app/hoi-thoai" : path === notificationsRoute.next ? "/app" : collectionPicker ? collectionHref(collectionPicker) :
      savingEntry ? `${dictionary}/${savingEntry}` : collectionDetail ? signCollectionsRoute.next : dictionaryDetail ? browse : learningSecondary ? studyingRoute.next : dictionary)}
      label="Quay lại" icon="chevron_left" />
  );

  const layout = desktop ? (
      <div data-testid="app-shell" className="app-ui-scope flex min-h-dvh bg-background text-foreground">
        <button className="skip" type="button" onClick={() => document.getElementById("noi-dung")?.focus()}>
          Đến nội dung chính
        </button>

        <aside
          data-expanded={expanded ? "true" : "false"}
          className={cn(
            "sticky top-0 z-20 flex h-dvh shrink-0 flex-col overflow-hidden border-r border-border bg-muted transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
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
                  const href = route.next;
                  const current = isCurrentRoute(href);
                  const icon = desktopIcons[route.id] ?? desktopIcons.dashboard;
                  return (
                    <li key={route.id} className="mb-2">
                      <AppLink
                        href={href}
                        aria-current={current ? "page" : undefined}
                        aria-label={route.label}
                        title={expanded ? undefined : route.label}
                        className={cn(
                          "app-nav-sidebar flex min-h-[52px] items-center rounded-[12px] px-4 py-[14px] text-sm font-normal no-underline transition-[width,background-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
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
                        <MaterialIcon name={icon.default} className="size-6 shrink-0" />
                        <span className={cn("ml-3 truncate", !expanded && "sr-only")}>{route.label}</span>
                      </AppLink>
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
                      className="flex size-9 shrink-0 items-center justify-center rounded-full app-avatar text-[13px] font-bold"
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
                <DropdownMenuContent side="top" align="start" sideOffset={8} className="app-account-panel min-w-[232px] rounded-2xl p-0">
                  {renderAccountMenuItems(false)}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {banner}
          <header
            data-testid="app-header"
            className="sticky top-0 z-10 flex h-[57px] shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-4"
          >
            <div className="flex min-w-0 items-center">
              {back}
              <AppLink href="/app" className={breadcrumbLink}>
                <MaterialIcon name="home_outlined" className="size-[18px] shrink-0" />
                <span>SignVoice</span>
              </AppLink>
              <MaterialIcon name="chevron_right" className="mx-1.5 size-4 shrink-0 text-foreground" />
              {dictionarySubpage && <>
                <AppLink href={dictionary} className={breadcrumbLink}>Thư viện ký hiệu</AppLink>
                <MaterialIcon name="chevron_right" className="mx-1.5 size-4 shrink-0 text-foreground" />
              </>}
              {collectionSubpage && <>
                <AppLink href={signCollectionsRoute.next} className={breadcrumbLink}>Bộ sưu tập</AppLink>
                <MaterialIcon name="chevron_right" className="mx-1.5 size-4 shrink-0 text-foreground" />
              </>}
              {conversationDetail && <>
                <AppLink href="/app/hoi-thoai" className={breadcrumbLink}>Hội thoại</AppLink>
                <MaterialIcon name="chevron_right" className="mx-1.5 size-4 shrink-0 text-foreground" />
              </>}
              {(path === profileEditPath || path === passwordPath || path === privacyPath || profileSubPaths.includes(path)) && <>
                <AppLink href={profileRoute.next} className={breadcrumbLink}>Hồ sơ</AppLink>
                <MaterialIcon name="chevron_right" className="mx-1.5 size-4 shrink-0 text-foreground" />
              </>}
              {(staffList || staffContentDetail || staffUserDetail || adminCollectionDetail) && <>
                <AppLink href={staffRoute.next} className={breadcrumbLink}>Quản trị</AppLink>
                <MaterialIcon name="chevron_right" className="mx-1.5 size-4 shrink-0 text-foreground" />
              </>}
              {(path === speechToSignPath || path === signToSpeechPath) && <>
                <AppLink href="/app/giao-tiep" className={breadcrumbLink}>Giao tiếp</AppLink>
                <MaterialIcon name="chevron_right" className="mx-1.5 size-4 shrink-0 text-foreground" />
              </>}
              {title}
            </div>
            {actions}
          </header>

          <main id="noi-dung" tabIndex={-1} data-testid="app-main" className="mx-auto w-full max-w-[1440px] flex-1 p-8">
            {children}
          </main>
        </div>
      </div>
  ) : (
    <div data-testid="app-shell" className="app-ui-scope flex min-h-dvh flex-col bg-background text-foreground">
      <button className="skip" type="button" onClick={() => document.getElementById("noi-dung")?.focus()}>
        Đến nội dung chính
      </button>

      {banner}
      <header
        data-testid="app-header"
        className="sticky top-0 z-10 flex h-[57px] shrink-0 items-center justify-between gap-1 border-b border-border bg-background pl-2 pr-5"
      >
        <div className={cn("flex min-w-0 items-center", back ? "gap-4" : "pl-2")}>
          {back}
          {path === "/app" ? <span className="app-brand truncate text-[18px] font-bold">SignVoice</span> : title}
        </div>
        {actions}
      </header>

      <main id="noi-dung" tabIndex={-1} data-testid="app-main" className="w-full flex-1 p-5">
        {children}
      </main>

      {!detail && <nav
        aria-label="Điều hướng học tập"
        data-testid="app-nav"
        className="app-bottom-nav sticky bottom-0 z-10 shrink-0 bg-card pb-[env(safe-area-inset-bottom)]"
      >
        <ul className={cn("m-0 grid h-[72px] list-none p-0", staff ? "grid-cols-5" : "grid-cols-4")}>
          {(staff ? [...mobileRoutes, staffRoute] : mobileRoutes).map((route) => {
            const href = route.next;
            const current = isCurrentRoute(href);
            const icon = mobileIcons[route.id] ?? mobileIcons.home;
            return (
              <li key={route.id} className="flex">
                <AppLink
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
                </AppLink>
              </li>
            );
          })}
        </ul>
      </nav>}
    </div>
  );

  return <HeaderSlots.Provider value={{ title: headerTitle, actions: headerActions, renderHeading: !ownsMainHeading }}>{layout}</HeaderSlots.Provider>;
}
