"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { useT } from "../../lib/i18n/client";
import { localePath } from "../../lib/i18n/types";
export { DisplaySettings } from "./display-settings";

const homeSections = [
  ["gioi-thieu", "about"],
  ["cach-bat-dau", "howToLearn"],
  ["tinh-nang", "features"],
  ["tu-dien-mau", "sampleSigns"],
  ["hoi-dap", "faq"],
] as const;

const subpageLinks = [
  ["/", "about"],
  ["/#cach-bat-dau", "howToLearn"],
  ["/#tinh-nang", "features"],
  ["/#hoi-dap", "faq"],
] as const;

export function SiteNavigation({ current }: { current?: "home" | "dictionary" | "detail" }) {
  const t = useT("shell");
  const locale = useLocale();
  const [active, setActive] = useState<string>(homeSections[0][0]);
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (current !== "home") return;
    const targets = homeSections.map(([id]) => document.getElementById(id));
    let frame = 0;
    function update() {
      frame = 0;
      const headerHeight = document.querySelector<HTMLElement>("header.site-header")?.getBoundingClientRect().height ?? 82;
      const atBottom = window.scrollY > 40 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 24;
      if (atBottom) {
        const last = targets.findLast(Boolean);
        if (last) {
          setActive(last.id);
          return;
        }
      }
      const line = Math.max(headerHeight + 36, window.innerHeight * 0.27);
      const found = targets.findLast((target) => target && target.getBoundingClientRect().top <= line);
      setActive(found?.id ?? homeSections[0][0]);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    function onHashChange() {
      const id = window.location.hash.slice(1);
      if (homeSections.some(([sectionId]) => sectionId === id)) setActive(id);
      schedule();
    }
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [current]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const node = menu.current;
      if (node?.open && event.target instanceof Node && !node.contains(event.target)) {
        node.open = false;
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const closeMobileMenu = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (menu.current) menu.current.open = false;
  };

  const renderLinks = (mobile: boolean) => {
    const onClick = mobile ? closeMobileMenu : undefined;
    const dictionaryClass = mobile
      ? `mobile-dictionary${current === "detail" ? " section-current" : ""}`
      : `mast-dictionary${current === "detail" ? " section-current" : ""}`;

    return <>
      {current === "home"
        ? homeSections.map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={active === id ? "location" : undefined} onClick={onClick}>
              {t(label)}
            </a>
          ))
        : subpageLinks.map(([href, label]) => (
            <a key={href} href={localePath(href, locale)} onClick={onClick}>{t(label)}</a>
          ))}
      <a
        href={localePath("/tu-dien", locale)}
        className={dictionaryClass}
        aria-current={current === "dictionary" ? "page" : undefined}
        onClick={onClick}
      >
        {t("dictionary")}
      </a>
    </>;
  };

  return <>
    <nav
      className="section-navigation desktop-navigation"
      data-nav-count={current === "home" ? "6" : "5"}
      aria-label={t("primaryNavigation")}
    >
      {renderLinks(false)}
    </nav>
    <details
      className="mobile-navigation"
      ref={menu}
      onToggle={(event) => setMenuOpen(event.currentTarget.open)}
      onKeyDown={(event) => {
        if (event.key === "Escape" && menu.current?.open) {
          menu.current.open = false;
          trigger.current?.focus();
        }
      }}
    >
      <summary className="mast-icon" aria-label={t(menuOpen ? "closeMenu" : "openMenu")} ref={trigger}>
        <svg width={21} height={21} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </summary>
      <nav className="section-navigation" aria-label={t("mobileNavigation")}>
        {renderLinks(true)}
      </nav>
    </details>
  </>;
}
