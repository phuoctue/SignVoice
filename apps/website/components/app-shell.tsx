"use client";

import { clsx } from "clsx";
import { BookOpen, Hand, History, House, type LucideIcon, MessageSquare, Moon, Shield, Sun, User } from "lucide-react";
import { usePathname } from "next/navigation";
import { cloneElement, createContext, type ComponentPropsWithRef, type ReactElement, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { accountMenuLinks } from "../lib/app-account-menu";
import { insightsRead } from "../lib/app-reads";
import { appTitle, collectionHref, desktopRoutes, dictionaryBrowseRoute, favoritesRoute, isCommunicatePath, learningHistoryRoute, learningInsightsRoute, mobileRoutes, notificationsRoute, passwordPath, privacyPath, profileEditPath, profileRoute, profileSubPaths, reviewPlaceholderRoute, signCollectionsRoute, staffRoute, studyingRoute, topicPath } from "../lib/app-routes";
import { readSessionHints, record } from "../lib/auth-session";
import { syncDisplayPrefsFromStorage } from "../lib/display-prefs";
import { notify } from "../lib/notify";
import { onIdle } from "../lib/on-idle";
import type { AccountMenu, AccountMenuProps } from "./app-account-menu";
import { AppLink } from "./app-link";
import { NotificationBell, NotificationContext, useNotifications } from "./app-notifications";
import { useAppAccount } from "./app-session-guard";
import { MaterialIcon, type MaterialIconName } from "./ui-app/material-icon";

export const desktopQuery = "(min-width: 900px)";
const dictionary = "/app/tu-dien";
const browse = dictionaryBrowseRoute.next;
const routeIcons: Record<string, LucideIcon> = {
  dashboard: House, home: House, communicate: MessageSquare, dictionary: BookOpen, history: History, profile: User, admin: Shield,
};

export function useDesktopLayout() {
  const [desktop, setDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(desktopQuery).matches : true,
  );

  useEffect(() => {
    const media = window.matchMedia(desktopQuery);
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

function readGoal(insights: unknown) {
  const data = record(insights);
  const done = record(data?.today)?.newWords;
  const target = record(data?.goals)?.newWords;
  return typeof done === "number" && typeof target === "number" && done >= 0 && target > 0 ? { done, target } : undefined;
}

// shortcut: changes made inside the dictionary show after leaving it; listen to progress events if that is too late.
function useDailyGoal(path: string, desktop: boolean) {
  const { request, isGuest } = useAppAccount();
  const [goal, setGoal] = useState<ReturnType<typeof readGoal>>();
  // Only these areas matter, so moving inside one does not read again. Home and the administration area do not need it.
  const learning = path.startsWith(`${dictionary}/`);
  const skip = learning || path === "/app" || path.startsWith(staffRoute.next);
  useEffect(() => {
    // Home reads the same numbers and shares them.
    const shared = (event: Event) => { if (event instanceof CustomEvent) setGoal(readGoal(event.detail)); };
    window.addEventListener("signvoice:learning-insights", shared);
    return () => window.removeEventListener("signvoice:learning-insights", shared);
  }, []);
  useEffect(() => {
    if (!desktop || isGuest || skip) return;
    const controller = new AbortController();
    const cancel = onIdle(() => {
      request(insightsRead, record, { signal: controller.signal }).then(
        (data) => { if (!controller.signal.aborted) setGoal(readGoal(data)); },
        () => { /* The card is optional; the last known goal stays. */ },
      );
    });
    return () => { cancel(); controller.abort(); };
  }, [request, isGuest, desktop, skip]);
  return isGuest ? undefined : goal;
}

const HeaderSlots = createContext<{ title: HTMLElement | null; actions: HTMLElement | null; renderHeading: boolean } | null>(null);

export function AppHeaderContent({ title, actions }: { title?: string; actions?: ReactNode }) {
  const slots = useContext(HeaderSlots);
  return (
    <>
      {title && slots?.title && createPortal(
        slots.renderHeading
          ? <h1 className="truncate">{title}</h1>
          : <span className="truncate">{title}</span>,
        slots.title,
      )}
      {slots?.actions && createPortal(actions, slots.actions)}
    </>
  );
}

const iconAction = "app-header-action app-header-icon no-underline";

export function AppThemeToggle() {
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
      aria-label={dark ? "Chế độ sáng" : "Chế độ tối"}
      title={dark ? "Chế độ sáng" : "Chế độ tối"}
      className={clsx(iconAction, "app-theme-toggle")}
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
      <span className="app-theme-sun"><Sun size={18} aria-hidden="true" /><span className="app-theme-text">Sáng</span></span>
      <span className="app-theme-moon"><Moon size={18} aria-hidden="true" /><span className="app-theme-text">Tối</span></span>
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

let loadedMenu: typeof AccountMenu | undefined;

/** Shows the trigger at once and loads the menu library on the first intent to use it, or once the page is idle. */
function LazyAccountMenu({ trigger, ...props }: Omit<AccountMenuProps, "trigger"> & { trigger: ReactElement<ComponentPropsWithRef<"button">> }) {
  const [Menu, setMenu] = useState(() => loadedMenu);
  const [open, setOpen] = useState<"pointer" | "keyboard">();
  const button = useRef<HTMLButtonElement>(null);
  const focused = useRef(false);

  const load = useCallback(() => import("./app-account-menu").then((module) => {
    loadedMenu = module.AccountMenu;
    // The menu brings its own trigger element, so focus must move with it.
    focused.current = document.activeElement === button.current;
    setMenu(() => module.AccountMenu);
  }), []);

  useEffect(() => {
    if (!Menu) return onIdle(() => { load().catch(() => {}); });
    if (focused.current && open !== "pointer") button.current?.focus();
    focused.current = false;
    // The menu moves focus to its first item only when it sees the key press itself.
    if (open === "keyboard") button.current?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  }, [Menu, load, open]);

  const prepare = () => { load().catch(() => {}); };
  const show = (by: "pointer" | "keyboard") => {
    setOpen(by);
    load().catch(() => {
      setOpen(undefined);
      notify.error("Không mở được menu tài khoản. Vui lòng thử lại.");
    });
  };

  if (Menu) return <Menu {...props} trigger={cloneElement(trigger, { ref: button })} defaultOpen={open === "pointer"} />;
  return cloneElement(trigger, {
    ref: button,
    "aria-haspopup": "menu",
    "aria-expanded": false,
    onPointerEnter: prepare,
    onFocus: prepare,
    onPointerDown: (event) => { if (event.button === 0 && !event.ctrlKey) show("pointer"); },
    onClick: (event) => { if (event.detail === 0) show("keyboard"); },
  });
}

type AccountMenuData = Pick<AccountMenuProps, "avatarInitial" | "displayName" | "email" | "links" | "onLogout">;
const AccountMenuContext = createContext<AccountMenuData | null>(null);

export function AppAccountMenu() {
  const menu = useContext(AccountMenuContext);
  if (!menu) return null;
  return (
    <LazyAccountMenu
      {...menu}
      full
      trigger={
        <button type="button" data-testid="app-account-menu" title="Menu tài khoản" className="app-header-action app-account-trigger">
          <span aria-hidden="true" className="app-avatar flex size-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold">
            {menu.avatarInitial}
          </span>
          <span className="app-account-label">Cá nhân</span>
        </button>
      }
    />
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
  const desktop = useDesktopLayout();
  const inbox = useNotifications();
  const goal = useDailyGoal(path, desktop);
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
  const detail = collectionDetail || collectionPicker || dictionaryDetail || topic || learningSecondary || accountBack || path === favoritesRoute.next ||
    path === notificationsRoute.next || review || conversationDetail;
  const communicate = isCommunicatePath(path);
  const currentTitle = appTitle(path, desktop);
  const title = (
    <>
      <div ref={setHeaderTitle} className="app-page-title min-w-0" />
      <span className="app-page-title-fallback truncate">{currentTitle}</span>
    </>
  );

  const accountMenu = {
    avatarInitial, displayName, email, links: accountMenuLinks(isGuest),
    onLogout: () => { void handleLogout(); },
  };

  const actions = (
    <div className="app-header-actions">
      {hub && <HeaderLink href={browse} label="Khám phá ký hiệu" icon="menu_book_outlined" />}
      <div className="flex items-center" ref={setHeaderActions} />
      {(hub || path === browse) && <HeaderLink href={favoritesRoute.next} label={favoritesRoute.label} icon="favorite_border" />}
      <NotificationBell />
      {(desktop || !hub) && <AppThemeToggle />}
      <AppAccountMenu />
    </div>
  );

  const ownsMainHeading = path === "/app" || communicate || path === dictionary || path === studyingRoute.next || path === browse;
  const dictionarySubpage = path.startsWith(`${dictionary}/`);
  const collectionSubpage = path.startsWith(`${signCollectionsRoute.next}/`);
  const breadcrumbLink = "app-breadcrumb-home inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm no-underline hover:bg-foreground/[0.08]";

  const back = (list || detail || savingEntry) && (!desktop || path !== learningInsightsRoute.next) && (
    <HeaderLink href={accountBack ?? (conversationDetail ? "/app/hoi-thoai" : path === notificationsRoute.next ? "/app" : collectionPicker ? collectionHref(collectionPicker) :
      savingEntry ? `${dictionary}/${savingEntry}` : collectionDetail ? signCollectionsRoute.next : dictionaryDetail ? browse : learningSecondary ? studyingRoute.next : dictionary)}
      label="Quay lại" icon="chevron_left" />
  );

  // The administration area draws its own sidebar, header and main element.
  const layout = path === staffRoute.next || path.startsWith(`${staffRoute.next}/`) ? (
    <div data-testid="app-shell" className="app-ui-scope min-h-dvh bg-background text-foreground">
      <button className="skip" type="button" onClick={() => document.getElementById("noi-dung")?.focus()}>
        Đến nội dung chính
      </button>
      {banner}
      {children}
    </div>
  ) : desktop ? (
      <div data-testid="app-shell" className="app-ui-scope flex min-h-dvh bg-background text-foreground">
        <button className="skip" type="button" onClick={() => document.getElementById("noi-dung")?.focus()}>
          Đến nội dung chính
        </button>

        <aside className="app-sidebar">
          <a href="/" title="Về trang giới thiệu" className="app-brand">
            <span className="app-brand-mark"><Hand size={21} aria-hidden="true" /></span>
            <span>
              <strong>SignVoice</strong>
              <small>Giao tiếp ký hiệu Việt</small>
            </span>
          </a>

          <nav aria-label="Điều hướng học tập" data-testid="app-nav">
            <ul>
              {(staff ? [...desktopRoutes, staffRoute] : desktopRoutes).map((route) => {
                const href = route.next;
                const Icon = routeIcons[route.id];
                return (
                  <li key={route.id}>
                    <AppLink
                      href={href}
                      aria-current={isCurrentRoute(href) ? "page" : undefined}
                      className="app-nav-sidebar"
                      onClick={(event) => {
                        if (href === path && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                          event.preventDefault();
                        }
                      }}
                    >
                      <Icon size={20} aria-hidden="true" />
                      <span>{route.label}</span>
                    </AppLink>
                  </li>
                );
              })}
            </ul>
          </nav>

          {goal && (
            <div className="app-goal" data-testid="app-goal">
              <strong>Mục tiêu hôm nay</strong>
              <span>Đã học {goal.done}/{goal.target} ký hiệu mới</span>
              <div aria-hidden="true"><span style={{ width: `${Math.min(1, goal.done / goal.target) * 100}%` }} /></div>
            </div>
          )}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {banner}
          <header
            data-testid="app-header"
            className="app-header sticky top-0 z-10 h-16 gap-4 px-8"
          >
            <div className="flex min-w-0 items-center">
              {back}
              {dictionarySubpage && <>
                <AppLink href={dictionary} className={breadcrumbLink}>Từ điển</AppLink>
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
        className="app-header sticky top-0 z-10 h-[57px] gap-1 px-3"
      >
        <div className={clsx("flex min-w-0 items-center", back ? "gap-2" : "pl-2")}>
          {back}
          {path === "/app" || communicate
            ? <span className="app-brand"><span className="app-brand-mark"><Hand size={17} aria-hidden="true" /></span><strong>SignVoice</strong></span>
            : title}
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
        <ul className={staff ? "grid-cols-5" : "grid-cols-4"}>
          {(staff ? [...mobileRoutes, staffRoute] : mobileRoutes).map((route) => {
            const href = route.next;
            const Icon = routeIcons[route.id];
            return (
              <li key={route.id}>
                <AppLink
                  href={href}
                  // The communication screen has no tab of its own; it belongs to Home.
                  aria-current={isCurrentRoute(href) ? "page" : href === "/app" && communicate ? "true" : undefined}
                  className="app-nav-bottom"
                  onClick={(event) => {
                    if (href === path && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                      event.preventDefault();
                    }
                  }}
                >
                  <Icon size={20} aria-hidden="true" />
                  <span>{route.label}</span>
                </AppLink>
              </li>
            );
          })}
        </ul>
      </nav>}
    </div>
  );

  return (
    <NotificationContext.Provider value={inbox}>
      <AccountMenuContext.Provider value={accountMenu}>
        <HeaderSlots.Provider value={{ title: headerTitle, actions: headerActions, renderHeading: !ownsMainHeading }}>{layout}</HeaderSlots.Provider>
      </AccountMenuContext.Provider>
    </NotificationContext.Provider>
  );
}
