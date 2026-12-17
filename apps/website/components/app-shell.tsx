"use client";
import { useLocale } from "next-intl";
import { localePath } from "../lib/i18n/types";
import { useAppLabel } from "../lib/i18n/app-label";
import { useT } from "../lib/i18n/client";


import { clsx } from "clsx";
import { BookOpen, GraduationCap, Hand, History, House, type LucideIcon, MessageSquare, Shield, User, Users, Video } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { usePathname } from "../lib/i18n/app-navigation";
import { cloneElement, createContext, type ComponentPropsWithRef, type ReactElement, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { accountMenuLinks } from "../lib/app-account-menu";
import { insightsRead } from "../lib/app-reads";
import { appTitle, collectionHref, visibleDesktopRoutes, dictionaryBrowseRoute, favoritesRoute, hasHeaderFavoritesAction, isCommunicatePath, learningHistoryRoute, learningInsightsRoute, mistakesNotebookRoute, visibleMobileRoutes, notificationsRoute, passwordPath, privacyPath, profileEditPath, profileRoute, profileSubPaths, reviewPlaceholderRoute, signCollectionsRoute, staffRoute, studyingRoute, todayReviewRoute, topicPath } from "../lib/app-routes";
import { readSessionHints, record, rememberDisplayName } from "../lib/auth-session";
import { backLabelForPath, safeFromPath } from "../lib/back-target";
import { syncDisplayPrefsFromStorage } from "../lib/display-prefs";
import { notify } from "../lib/notify";
import { onIdle } from "../lib/on-idle";
import { AvatarWithFrame } from "./avatar-with-frame";
import { useMemberCosmetics } from "./reward-cosmetics";
import type { AccountMenu, AccountMenuProps } from "./app-account-menu";
import { AppLanguageSwitch } from "./app-language-switch";
import { AppLink } from "./app-link";
import { NotificationBell, NotificationContext, useNotifications } from "./app-notifications";
import { AppThemeButton } from "./theme-picker-button";
import { useAppAccount } from "./app-session-guard";
import { MaterialIcon, type MaterialIconName } from "./ui-app/material-icon";
import { canTeach } from "../lib/teacher-workspace";
import { ClassInvitationsBadge, ClassRequestsBadge, CollectionRequestsBadge, NavigationCountsContext, useNavigationCounts } from "./navigation-counts";

export { AppLanguageSwitch };

export const desktopQuery = "(min-width: 900px)";
const dictionary = "/app/tu-dien";
const browse = dictionaryBrowseRoute.next;
export const routeIcons: Record<string, LucideIcon> = {
  dashboard: House, home: House, communicate: MessageSquare, dictionary: GraduationCap, classes: Users, history: History, profile: User, admin: Shield, demo: Video, teacher: BookOpen,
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

export const dictionaryLabel = "Khám phá từ điển";
const iconAction = "app-header-action app-header-icon no-underline";

/** On every signed-in screen, the administration area included. */
export function AppDictionaryLink() {
  const label = useAppLabel();
  const path = usePathname();
  return (
    <AppLink href={browse} aria-label={label(dictionaryLabel)} title={label(dictionaryLabel)} aria-current={path === browse ? "page" : undefined}
      data-testid="app-dictionary-link" className={clsx(iconAction, "app-dictionary-link")}>
      <BookOpen size={20} aria-hidden="true" />
      <span className="app-dictionary-text">{label(dictionaryLabel)}</span>
    </AppLink>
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

/** Shows the trigger at once and loads the menu library on the first pointer or keyboard intent. */
function LazyAccountMenu({ trigger, ...props }: Omit<AccountMenuProps, "trigger"> & { trigger: ReactElement<ComponentPropsWithRef<"button">> }) {
  const t = useT("app");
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
    if (!Menu) return;
    if (focused.current && open !== "pointer") button.current?.focus();
    focused.current = false;
    // The menu moves focus to its first item only when it sees the key press itself.
    if (open === "keyboard") button.current?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  }, [Menu, open]);

  const prepare = () => { load().catch(() => {}); };
  const show = (by: "pointer" | "keyboard") => {
    setOpen(by);
    load().catch(() => {
      setOpen(undefined);
      notify.error(t("unableToOpenTheAccountMenuPlease"));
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
  const t = useT("app");
  const menu = useContext(AccountMenuContext);
  const cosmetics = useMemberCosmetics();
  if (!menu) return null;
  return (
    <LazyAccountMenu
      {...menu}
      full
      trigger={
        <button type="button" data-testid="app-account-menu" title={t("accountMenu")} className="app-header-action app-account-trigger">
          <AvatarWithFrame
            avatarKey={cosmetics.picture?.avatarKey}
            initial={menu.avatarInitial}
            name={menu.displayName}
            frameStyle={cosmetics.frame?.frameStyle}
            size={40}
            backgroundColor="var(--button-hover, #2958d8)"
            decorative
          />
          <span className="app-account-label">{t("profile")}</span>
        </button>
      }
    />
  );
}

export function AppShell({ children, onLogout, banner }: { children: ReactNode; onLogout: () => Promise<void>; banner?: ReactNode }) {
  const label = useAppLabel();
  const t = useT("app");
  const path = usePathname();
  const searchParams = useSearchParams();
  const from = safeFromPath(searchParams.get("from"));
  const presentingCollection = (/^\/app\/tu-dien\/bo-suu-tap\/[a-f\d]{24}$/.test(path) && searchParams.get("present") === "1") || path === "/app/giao-vien/trinh-chieu" && /^[a-f\d]{24}$/i.test(searchParams.get("collection") ?? "");
  const account = useAppAccount();
  const navigationCounts = useNavigationCounts();
  const { isGuest } = account;
  const [savedProfile, setSavedProfile] = useState<{ displayName: string; email: string }>();
  const { displayName, email } = savedProfile ?? account;
  useEffect(() => {
    function profileSaved(event: Event) {
      const detail = event instanceof CustomEvent ? record(event.detail) : undefined;
      if (typeof detail?.displayName === "string" && typeof detail.email === "string") {
        setSavedProfile({ displayName: detail.displayName, email: detail.email });
        if (account.id && !isGuest) rememberDisplayName(window.localStorage, account.id, detail.displayName);
      }
    }
    window.addEventListener("signvoice:profile-saved", profileSaved);
    return () => window.removeEventListener("signvoice:profile-saved", profileSaved);
  }, [account.id, isGuest]);
  const desktop = useDesktopLayout();
  const inbox = useNotifications();
  const goal = useDailyGoal(path, desktop);
  const locale = useLocale();
  const [headerTitle, setHeaderTitle] = useState<HTMLElement | null>(null);
  const [headerActions, setHeaderActions] = useState<HTMLElement | null>(null);
  const staff = showStaffLink();
  const teacher = canTeach(account.permissions);
  const teacherRoute = { id: "teacher", label: t("teacherNav"), next: "/app/giao-vien" };
  const routes = teacher ? [...visibleDesktopRoutes(account.permissions), teacherRoute] : visibleDesktopRoutes(account.permissions);
  const baseMobile = visibleMobileRoutes(account.permissions);
  // TEST line: keep the bottom bar at most 6 items; demo recorders get Quay demo instead of the staff/teacher shortcut (still in the sidebar).
  const bottomRoutes = baseMobile.some(route => route.id === "demo") ? baseMobile : staff ? [...baseMobile, staffRoute] : teacher ? [...baseMobile, teacherRoute] : baseMobile;

  useEffect(() => {
    syncDisplayPrefsFromStorage();
    window.addEventListener("storage", syncDisplayPrefsFromStorage);
    return () => window.removeEventListener("storage", syncDisplayPrefsFromStorage);
  }, []);

  useEffect(() => {
    const handleOffline = () => {
      notify.warning(t("connectionLostPleaseCheckYourNetwork"));
    };
    const handleOnline = () => {
      notify.success(t("connectionRestored"));
    };
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [t]);

  async function handleLogout() {
    try {
      await onLogout();
    } catch {
      notify.error(t("unableToSignOutPleaseTryAgain"));
    }
  }

  const trimmedName = displayName.trim();
  const avatarInitial = trimmedName ? Array.from(trimmedName)[0].toUpperCase() : "S";
  const isCurrentRoute = (href: string) =>
    href === "/app" ? path === "/app" : path === href || path.startsWith(`${href}/`);
  const showFavorites = hasHeaderFavoritesAction(path);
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
  const currentTitle = path.startsWith("/app/giao-vien") ? t("teacherNav") : label(appTitle(path, desktop));
  useEffect(() => {
    if (path === staffRoute.next || path.startsWith(`${staffRoute.next}/`)) return;
    document.title = currentTitle === "SignVoice" ? "SignVoice" : `${currentTitle} | SignVoice`;
  }, [currentTitle, path]);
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
      {teacher && staff && !desktop && <AppLink href="/app/giao-vien" className="app-header-action">{t("teacherNav")}<ClassRequestsBadge /></AppLink>}
      <div className="flex items-center" ref={setHeaderActions} />
      {showFavorites ? (
        <HeaderLink href={favoritesRoute.next} label={label(favoritesRoute.label)} icon="favorite_border" />
      ) : (
        <AppLanguageSwitch />
      )}
      <AppDictionaryLink />
      <NotificationBell />
      <AppThemeButton />
      <AppAccountMenu />
    </div>
  );

  const ownsMainHeading = path === "/app" || path === "/app/lop-cua-toi" || path.startsWith("/app/giao-vien") || communicate || path === dictionary || path === studyingRoute.next || path === browse
    || path === todayReviewRoute.next || path === mistakesNotebookRoute.next || path === reviewPlaceholderRoute.next
    || /^\/app\/tu-dien\/on-tap\/[a-f0-9]{24}$/i.test(path);
  const dictionarySubpage = path.startsWith(`${dictionary}/`);
  const collectionSubpage = path.startsWith(`${signCollectionsRoute.next}/`);
  const breadcrumbLink = "app-breadcrumb-home inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm no-underline hover:bg-foreground/[0.08]";

  const back = (list || detail || savingEntry) && (!desktop || path !== learningInsightsRoute.next) && (
    <HeaderLink href={accountBack ?? (conversationDetail ? "/app/hoi-thoai" : path === notificationsRoute.next ? "/app" : collectionPicker ? collectionHref(collectionPicker) :
      savingEntry ? `${dictionary}/${savingEntry}` : collectionDetail ? signCollectionsRoute.next : dictionaryDetail ? from ?? browse : learningSecondary ? studyingRoute.next : dictionary)}
      label={t("back")} icon="chevron_left" />
  );

  // The administration area draws its own sidebar, header and main element.
  const layout = presentingCollection && (!path.startsWith("/app/giao-vien") || teacher) ? <>{banner}{children}</> : path === staffRoute.next || path.startsWith(`${staffRoute.next}/`) ? (
    <div data-testid="app-shell" className="app-ui-scope min-h-dvh bg-background text-foreground">
      <button className="skip" type="button" onClick={() => document.getElementById("noi-dung")?.focus()}>
        {t("skipToMainContent")}
      </button>
      {banner}
      {children}
    </div>
  ) : (
    <div data-testid="app-shell" className={clsx("app-ui-scope flex min-h-dvh bg-background text-foreground", !desktop && "flex-col")}>
      <button className="skip" type="button" onClick={() => document.getElementById("noi-dung")?.focus()}>
        {t("skipToMainContent")}
      </button>

      {desktop && (
        <aside className="app-sidebar">
          <a href={localePath("/", locale)} title={t("aboutSignVoice")} className="app-brand">
            <span className="app-brand-mark"><Hand size={21} aria-hidden="true" /></span>
            <span>
              <strong>SignVoice</strong>
              <small>{t("vietnameseSignCommunication")}</small>
            </span>
          </a>

          <nav aria-label={t("learningNavigation")} data-testid="app-nav">
            <ul>
              {(staff ? [...routes, staffRoute] : routes).map((route) => {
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
                      <span>{label(route.label)}</span>
                      {route.id === 'dictionary' && <CollectionRequestsBadge />}
                      {route.id === 'classes' && <ClassInvitationsBadge />}
                      {route.id === 'teacher' && <ClassRequestsBadge />}
                    </AppLink>
                  </li>
                );
              })}
            </ul>
          </nav>

          {goal && (
            <div className="app-goal" data-testid="app-goal">
              <strong>{t("todaySGoal")}</strong>
              <span>{t("goalProgress", { done: goal.done, target: goal.target })}</span>
              <div aria-hidden="true"><span style={{ width: `${Math.min(1, goal.done / goal.target) * 100}%` }} /></div>
            </div>
          )}
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {banner}
        <header
          data-testid="app-header"
          className={desktop ? "app-header sticky top-0 z-10 min-h-16 gap-4 px-8" : "app-header sticky top-0 z-10 min-h-[57px] gap-1 px-3"}
        >
          {desktop ? (
            <div className="flex min-w-0 items-center">
              {back}
              {dictionarySubpage && <>
                {dictionaryDetail && from
                  ? <AppLink href={from} className={breadcrumbLink}>{label(backLabelForPath(from))}</AppLink>
                  : <AppLink href={dictionary} className={breadcrumbLink}>{t("learning")}</AppLink>}
                <MaterialIcon name="chevron_right" className="mx-1.5 size-4 shrink-0 text-foreground" />
              </>}
              {collectionSubpage && <>
                <AppLink href={signCollectionsRoute.next} className={breadcrumbLink}>{t("collections")}</AppLink>
                <MaterialIcon name="chevron_right" className="mx-1.5 size-4 shrink-0 text-foreground" />
              </>}
              {conversationDetail && <>
                <AppLink href="/app/hoi-thoai" className={breadcrumbLink}>{t("conversations")}</AppLink>
                <MaterialIcon name="chevron_right" className="mx-1.5 size-4 shrink-0 text-foreground" />
              </>}
              {(path === profileEditPath || path === passwordPath || path === privacyPath || profileSubPaths.includes(path)) && <>
                <AppLink href={profileRoute.next} className={breadcrumbLink}>{t("profileDetails")}</AppLink>
                <MaterialIcon name="chevron_right" className="mx-1.5 size-4 shrink-0 text-foreground" />
              </>}
              {title}
            </div>
          ) : (
            <div className={clsx("flex min-w-0 items-center", back ? "gap-2" : "pl-2")}>
              {back}
              {path === "/app" || communicate
                ? <span className="app-brand"><span className="app-brand-mark"><Hand size={17} aria-hidden="true" /></span><strong>SignVoice</strong></span>
                : title}
            </div>
          )}
          {actions}
        </header>

        <main
          id="noi-dung"
          tabIndex={-1}
          data-testid="app-main"
          className={desktop ? "mx-auto w-full max-w-[1440px] flex-1 p-8" : "w-full flex-1 p-5"}
        >
          {children}
        </main>

        {!desktop && !detail && <nav
          aria-label={t("learningNavigation")}
          data-testid="app-nav"
          className="app-bottom-nav sticky bottom-0 z-10 shrink-0 bg-card pb-[env(safe-area-inset-bottom)]"
        >
          <ul className={bottomRoutes.length === 6 ? "grid-cols-6" : bottomRoutes.length === 5 ? "grid-cols-5" : "grid-cols-4"}>
            {bottomRoutes.map((route) => {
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
                    <span>{label(route.label)}</span>
                    {route.id === 'dictionary' && <CollectionRequestsBadge />}
                    {route.id === 'classes' && <ClassInvitationsBadge />}
                    {route.id === 'teacher' && <ClassRequestsBadge />}
                  </AppLink>
                </li>
              );
            })}
          </ul>
        </nav>}
      </div>
    </div>
  );

  return (
    <NotificationContext.Provider value={inbox}>
      <NavigationCountsContext.Provider value={navigationCounts}>
      <AccountMenuContext.Provider value={accountMenu}>
        <HeaderSlots.Provider value={{ title: headerTitle, actions: headerActions, renderHeading: !ownsMainHeading }}>{layout}</HeaderSlots.Provider>
      </AccountMenuContext.Provider>
      </NavigationCountsContext.Provider>
    </NotificationContext.Provider>
  );
}
