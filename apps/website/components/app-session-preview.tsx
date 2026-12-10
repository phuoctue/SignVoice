import { useAppLabel } from "../lib/i18n/app-label";

import { useT } from "../lib/i18n/client";
import { clsx } from "clsx";
import { Bell, BookOpen, Hand } from "lucide-react";
import type { ReactNode } from "react";
import { appIntros, appTitle, type desktopRoutes, isCommunicatePath, mobileRoutes, staffRoute, visibleDesktopRoutes } from "../lib/app-routes";
import { LearningTabs } from "./learning-tabs";
import { dictionaryLabel, routeIcons } from "./app-shell";

/** Static introductions without account data, in the markup of their page, so the main text is in the first paint. */
function previewIntros(label: (value: string) => string): Record<string, ReactNode> { return {
  "/app": <div className="app-home"><h2 className="home-mobile-prompt">{label(appIntros.home)}</h2></div>,
  "/app/tu-dien": <div className="app-learning-hub">
    <LearningTabs selected={0} mobileSecondary pending />
    <div className="hub-page-heading"><h1>{label(appIntros.dictionaryTitle)}</h1><span className="app-preview-refresh" aria-hidden="true" /></div>
    <p className="hub-intro">{label(appIntros.dictionary)}</p>
  </div>,
}; }

function previewCommunicate(label: (value: string) => string) { return <div className="comm-page"><div className="comm-intro">
  <h1>{label(appIntros.communicateTitle)}</h1><p>{label(appIntros.communicate)}</p>
</div></div>; }

const isCurrent = (path: string, href: string) => path === href || (href !== "/app" && path.startsWith(`${href}/`));

/** Not links: leaving while the session refresh is in flight could lose the rotated cookie. */
function PreviewNav({ routes, path, item }: { routes: typeof desktopRoutes; path: string; item: string }) {
  const label = useAppLabel();
  return <ul>{routes.map(({ id, label: routeLabel, next }) => {
    const Icon = routeIcons[id];
    return <li key={id}>
      <span className={clsx(item, isCurrent(path, next) && "is-current")}><Icon size={20} /><span>{label(routeLabel)}</span></span>
    </li>;
  })}</ul>;
}

/** The frame of the app without any account data, shown until the session is verified. Also rendered on the server. */
export function SessionPreview({ path }: { path: string }) {
  const label = useAppLabel();
  const t = useT("app");
  const communicate = isCommunicatePath(path);
  const staff = isCurrent(path, staffRoute.next);
  const Title = communicate || path === "/app/tu-dien" ? "span" : "h1";
  const brandHeader = path === "/app" || communicate;
  const tabs = brandHeader || mobileRoutes.some(({ next }) => next === path);
  return <div className="app-ui-scope app-session-preview">
    <div className="app-sidebar" aria-hidden="true">
      {!staff && <>
        <span className="app-brand">
          <span className="app-brand-mark"><Hand size={21} /></span>
          <span><strong>SignVoice</strong><small>{t("vietnameseSignCommunication")}</small></span>
        </span>
        <div className="app-preview-nav"><PreviewNav routes={visibleDesktopRoutes()} path={path} item="app-nav-sidebar" /></div>
      </>}
    </div>
    <div className="app-preview-body">
      <header className="app-header">
        <div className="min-w-0">
          {brandHeader && <span className="app-brand app-preview-mobile" aria-hidden="true">
            <span className="app-brand-mark"><Hand size={17} /></span><strong>SignVoice</strong>
          </span>}
          <Title className={clsx("app-preview-title truncate", brandHeader && "app-preview-sr")}>
            <span className="app-preview-desktop">{label(appTitle(path, true))}</span>
            <span className="app-preview-mobile">{label(appTitle(path, false))}</span>
          </Title>
        </div>
        <div className="app-header-actions" aria-hidden="true">
          <span className="app-header-action app-dictionary-link"><BookOpen size={20} /><span className="app-dictionary-text">{label(dictionaryLabel)}</span></span>
          <span className="app-header-action"><Bell size={20} /></span>
          <span className="app-skeleton-line app-preview-account" />
        </div>
      </header>
      <main aria-busy="true" data-testid="app-loading">
        <p role="status" className="sr-only">{t("verifyingYourSession")}</p>
        {communicate ? previewCommunicate(label) : previewIntros(label)[path]}
        <div className="app-preview-blocks" aria-hidden="true">
          <span className="app-skeleton-line app-skeleton-title" />
          <span className="app-skeleton-line app-skeleton-mid" />
          <div><span className="app-skeleton-card" /><span className="app-skeleton-card" /></div>
        </div>
      </main>
      {tabs && <div className="app-bottom-nav app-preview-nav app-preview-mobile" aria-hidden="true">
        <PreviewNav routes={mobileRoutes} path={communicate ? "/app" : path} item="app-nav-bottom" />
      </div>}
    </div>
  </div>;
}
