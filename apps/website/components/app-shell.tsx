"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { appRoutes, screenHref } from "../lib/app-routes";
import { ThemeToggle } from "./ui/site-navigation";

export function AppShell({ children, onLogout }: { children: ReactNode; onLogout: () => Promise<void> }) {
  const path = usePathname();
  return <div data-testid="app-shell">
    <button className="skip" type="button" onClick={() => document.getElementById("noi-dung")?.focus()}>
      Đến nội dung chính
    </button>
    <header data-testid="app-header">
      <a href="/" aria-label="Về trang giới thiệu SignVoice">SignVoice</a>
      <ThemeToggle />
      <details data-testid="app-account-menu">
        <summary>Menu tài khoản</summary>
        <button type="button" data-testid="app-logout" onClick={() => { void onLogout(); }}>Đăng xuất</button>
      </details>
    </header>
    <nav aria-label="Điều hướng học tập" data-testid="app-nav">
      <ul>
        {appRoutes.map((route) => {
          const href = screenHref(route);
          return <li key={route.id}>
            <a href={href} aria-current={href === path ? "page" : undefined}
              onClick={(event) => {
                if (href === path && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                  event.preventDefault();
                }
              }}>
              {route.label}
            </a>
          </li>;
        })}
      </ul>
    </nav>
    <main id="noi-dung" tabIndex={-1} data-testid="app-main">{children}</main>
  </div>;
}
