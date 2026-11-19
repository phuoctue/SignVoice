"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icon";

const sections = [
  ["gioi-thieu", "Giới thiệu"],
  ["cach-bat-dau", "Cách học"],
  ["tinh-nang", "Tính năng"],
  ["tu-dien-mau", "Từ điển mẫu"],
  ["hoi-dap", "Câu hỏi thường gặp"],
] as const;

export function LandingNavigation() {
  const [active, setActive] = useState<string>(sections[0][0]);
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  useEffect(() => {
    const targets = sections.map(([id]) => document.getElementById(id));
    let frame = 0;
    function update() {
      frame = 0;
      const line = Math.max(110, window.innerHeight * .27);
      const current = targets.findLast(target => target && target.getBoundingClientRect().top <= line);
      setActive(current?.id ?? sections[0][0]);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  const closeMobileMenu = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (menu.current) menu.current.open = false;
  };

  const links = (mobile: boolean) => <>
    {sections.map(([id, label]) =>
      <a key={id} href={`#${id}`} aria-current={active === id ? "location" : undefined}
        onClick={mobile ? closeMobileMenu : undefined}>{label}</a>)}
    {mobile && <a className="mobile-dictionary" href="/tu-dien" onClick={closeMobileMenu}>Từ điển</a>}
  </>;

  return <>
    <nav className="section-navigation desktop-navigation" aria-label="Các mục giới thiệu">{links(false)}</nav>
    <details className="mobile-navigation" ref={menu} onKeyDown={event => {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        trigger.current?.focus();
      }
    }}>
      <summary className="mast-icon" aria-label="Các mục giới thiệu" ref={trigger}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </summary>
      <nav className="section-navigation" aria-label="Các mục giới thiệu">{links(true)}</nav>
    </details>
  </>;
}

export function ThemeToggle() {
  const [dark, setDark] = useState<boolean>();
  const transitionTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    function sync() {
      const theme = document.documentElement.dataset.theme;
      setDark(theme ? theme === "dark" : scheme.matches);
    }
    sync();
    scheme.addEventListener("change", sync);
    return () => {
      scheme.removeEventListener("change", sync);
      if (transitionTimer.current !== undefined) clearTimeout(transitionTimer.current);
    };
  }, []);

  return <button className="mast-icon theme-toggle" type="button" aria-label="Chế độ tối" aria-pressed={dark}
    onClick={() => {
      const root = document.documentElement;
      const next = getComputedStyle(root).colorScheme === "dark" ||
        (!root.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches) ? "light" : "dark";
      if (matchMedia("(prefers-reduced-motion: no-preference)").matches) {
        root.classList.add("theme-transition");
        if (transitionTimer.current !== undefined) clearTimeout(transitionTimer.current);
        transitionTimer.current = window.setTimeout(() => root.classList.remove("theme-transition"), 260);
      }
      root.dataset.theme = next;
      setDark(next === "dark");
      try { localStorage.setItem("signvoice-theme", next); } catch { /* The current page still updates. */ }
    }}>
    <span className="theme-sun"><Icon name="sun" /></span>
    <span className="theme-moon"><Icon name="moon" /></span>
  </button>;
}
