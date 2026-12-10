import { publicLearningSessionTag, servePublicLearningSession } from './public-learning-session';
import { Application } from 'express';

const LAST_UPDATED_DISPLAY = '09/12/2026';
const LAST_UPDATED_ISO = '2026-12-09';

const escape = (value: string) =>
  value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));

const safeSettingsFrom = /^\/app\/ho-so(?:\/[a-z0-9-]+)?(?:\?muc=[a-z0-9-]+)?$/;

/** Restricts `?from=` on public policy pages strictly to `/app/ho-so...` (no traversal, double slashes, or schemes). */
export function safePublicReturn(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 128) return '';
  return safeSettingsFrom.test(raw) ? raw : '';
}

interface TocItem {
  id: string;
  label: string;
}

interface PageConfig {
  route: '/privacy' | '/data-deletion';
  title: string;
  eyebrow: string;
  subtitle: string;
  toc: TocItem[];
  renderBody: (ctx: RenderContext) => string;
}

interface RenderContext {
  configured: boolean;
  operator: string;
  email: string;
  keep: string;
}

const STYLES = `
@font-face {
  font-family: 'Be Vietnam Pro Fallback';
  font-style: normal;
  font-weight: 400 900;
  src: local('Arial');
  size-adjust: 111.24%;
  ascent-override: 90.88%;
  descent-override: 22.83%;
  line-gap-override: 0%;
}
@font-face {
  font-family: 'Be Vietnam Pro';
  font-style: normal;
  font-weight: 400 500;
  font-display: swap;
  src: url('/website-assets/be-vietnam-pro-400.woff2') format('woff2');
}
@font-face {
  font-family: 'Be Vietnam Pro';
  font-style: normal;
  font-weight: 600 700;
  font-display: swap;
  src: url('/website-assets/be-vietnam-pro-600.woff2') format('woff2');
}
@font-face {
  font-family: 'Be Vietnam Pro';
  font-style: normal;
  font-weight: 800 900;
  font-display: swap;
  src: url('/website-assets/be-vietnam-pro-800.woff2') format('woff2');
}
:root {
  color-scheme: light dark;
  --font: 'Be Vietnam Pro', 'Be Vietnam Pro Fallback', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  --page: #f8fafc;
  --canvas: #f1f5fb;
  --surface: #ffffff;
  --surface-subtle: #f4f7fd;
  --ink: #0f172a;
  --muted: #475569;
  --blue: #2563eb;
  --blue-hover: #1d4ed8;
  --link: #1d4ed8;
  --focus: #1e40af;
  --border: #dce4f2;
  --border-strong: #94a3b8;
  --hover-border: #9fb5df;
  --soft-bg: #eff6ff;
  --soft-border: #bfdbfe;
  --soft-ink: #1e3a8a;
  --positive-bg: #ecfdf5;
  --positive-border: #a7f3d0;
  --positive-ink: #0f6a3c;
  --warning-bg: #fef3c7;
  --warning-border: #f59e0b;
  --warning-ink: #78350f;
  --danger-bg: #fef2f2;
  --danger-border: #fca5a5;
  --danger-ink: #991b1b;
  --hero-glow: rgba(58, 110, 242, .12);
  --card-shadow: 0 1px 2px rgba(15, 23, 42, .04), 0 8px 24px rgba(15, 23, 42, .05);
  --radius-sm: 10px;
  --radius-md: 14px;
  --radius-lg: 20px;
  --header-h: 74px;
  --gutter: clamp(16px, 4vw, 40px);
}
@media (prefers-color-scheme: dark) {
  :root {
    --page: #05071a;
    --canvas: #070b22;
    --surface: #0a0e28;
    --surface-subtle: #0f1638;
    --ink: #f1f5ff;
    --muted: #b0bede;
    --blue: #3567eb;
    --blue-hover: #4f7ef6;
    --link: #93b4ff;
    --focus: #93b4ff;
    --border: rgba(255, 255, 255, .11);
    --border-strong: rgba(255, 255, 255, .24);
    --hover-border: rgba(147, 180, 255, .48);
    --soft-bg: #111c40;
    --soft-border: rgba(147, 180, 255, .28);
    --soft-ink: #dbe7ff;
    --positive-bg: #0b2620;
    --positive-border: rgba(71, 204, 136, .34);
    --positive-ink: #86efac;
    --warning-bg: #2a210e;
    --warning-border: rgba(251, 191, 36, .42);
    --warning-ink: #fde68a;
    --danger-bg: #2e121a;
    --danger-border: rgba(248, 113, 113, .42);
    --danger-ink: #fecaca;
    --hero-glow: rgba(58, 110, 242, .24);
    --card-shadow: inset 0 -10px 40px #101636, 0 8px 28px rgba(2, 5, 20, .45);
  }
}
*, *::before, *::after { box-sizing: border-box; }
html {
  background: var(--page);
  scroll-padding-top: calc(var(--header-h) + 20px);
}
body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  font: 400 1rem/1.68 var(--font);
  color: var(--ink);
  background: var(--page);
  -webkit-font-smoothing: antialiased;
}
img { display: block; max-width: 100%; height: auto; }
a {
  color: var(--link);
  text-underline-offset: 3px;
  text-decoration-thickness: 1.5px;
}
a:hover { color: var(--blue-hover); }
:focus-visible {
  outline: 3px solid var(--focus);
  outline-offset: 3px;
  border-radius: 6px;
}
.skip {
  position: fixed;
  z-index: 1000;
  inset: 10px auto auto 10px;
  padding: 10px 16px;
  background: var(--surface);
  color: var(--ink);
  border: 2px solid var(--focus);
  border-radius: var(--radius-sm);
  font-weight: 600;
  text-decoration: none;
  transform: translateY(-180%);
}
.skip:focus { transform: none; }
.wrap {
  width: min(1140px, calc(100% - 2 * var(--gutter)));
  margin-inline: auto;
}

/* Header */
.site-header {
  position: sticky;
  top: 0;
  z-index: 20;
  background: var(--page);
  border-bottom: 1px solid var(--border);
}
.header-inner {
  min-height: var(--header-h);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 24px;
  padding-block: 10px;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  min-height: 44px;
  color: var(--ink);
  font-size: 1.2rem;
  font-weight: 700;
  letter-spacing: -.03em;
  text-decoration: none;
  flex: none;
}
.brand img { width: 36px; height: 36px; border-radius: 9px; flex: none; }
.site-nav {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 18px;
}
.site-nav a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 4px 6px;
  color: var(--muted);
  font-size: .95rem;
  font-weight: 600;
  text-decoration: none;
  border-radius: 8px;
}
.site-nav a:hover { color: var(--link); }
.site-nav a[aria-current="page"] {
  color: var(--link);
  text-decoration: underline;
  text-underline-offset: 7px;
  text-decoration-thickness: 2.5px;
}

/* Hero */
.doc-hero {
  background: radial-gradient(ellipse 72% 85% at 78% 10%, var(--hero-glow), transparent 68%), var(--page);
  border-bottom: 1px solid var(--border);
  padding-block: clamp(24px, 4vw, 48px);
}
.back-row { margin-bottom: 14px; }
.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 6px 14px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--ink);
  font-size: .9rem;
  font-weight: 600;
  text-decoration: none;
}
.back-link:hover { border-color: var(--hover-border); color: var(--link); }
.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  padding: 5px 12px;
  border-radius: 999px;
  background: var(--soft-bg);
  border: 1px solid var(--soft-border);
  color: var(--soft-ink);
  font-size: .82rem;
  font-weight: 600;
}
.doc-hero h1 {
  margin: 0;
  font-size: clamp(1.85rem, 3.6vw, 2.8rem);
  line-height: 1.18;
  font-weight: 700;
  letter-spacing: -.03em;
  max-width: 24ch;
}
.hero-sub {
  margin: 12px 0 0;
  color: var(--muted);
  font-size: clamp(1rem, 1.3vw, 1.1rem);
  max-width: 68ch;
}
.hero-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin-top: 18px;
  font-size: .88rem;
  color: var(--muted);
}
.hero-meta strong { color: var(--ink); font-weight: 600; }

/* Alert banner */
.draft-alert {
  margin-top: 18px;
  padding: 16px 18px;
  border-radius: var(--radius-md);
  background: var(--warning-bg);
  border: 1px solid var(--warning-border);
  color: var(--warning-ink);
  font-weight: 600;
  max-width: 72ch;
}

/* Main two-column layout */
main { flex: 1; overflow-wrap: anywhere; }
.doc-shell {
  padding-block: clamp(24px, 4vw, 44px) clamp(44px, 6vw, 72px);
}
.doc-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}
@media (min-width: 960px) {
  .doc-layout {
    grid-template-columns: 252px minmax(0, 1fr);
    gap: 32px;
  }
}

/* Table of contents: collapsible mobile, sticky desktop */
.toc-mobile {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--card-shadow);
}
.toc-mobile summary {
  list-style: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 48px;
  padding: 10px 16px;
  font-weight: 600;
  color: var(--ink);
}
.toc-mobile summary::-webkit-details-marker { display: none; }
.toc-mobile summary::after {
  content: '+';
  font-size: 1.25rem;
  line-height: 1;
  color: var(--link);
  font-weight: 700;
}
.toc-mobile[open] summary::after { content: '−'; }
.toc-mobile .toc-list {
  padding: 0 12px 12px;
  border-top: 1px solid var(--border);
}
.toc-desktop {
  display: none;
}
@media (min-width: 960px) {
  .toc-mobile { display: none; }
  .toc-desktop {
    display: block;
    position: sticky;
    top: calc(var(--header-h) + 20px);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    padding: 18px 16px;
    box-shadow: var(--card-shadow);
  }
}
.toc-title {
  margin: 0 0 10px;
  padding-inline: 8px;
  font-size: .82rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: .06em;
  color: var(--muted);
}
.toc-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 2px;
}
.toc-list a {
  display: flex;
  align-items: center;
  min-height: 40px;
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  color: var(--muted);
  font-size: .9rem;
  font-weight: 500;
  text-decoration: none;
}
.toc-list a:hover {
  background: var(--soft-bg);
  color: var(--soft-ink);
}

/* Content column & cards */
.doc-main {
  display: grid;
  gap: 20px;
  min-width: 0;
}
.summary-box {
  background: var(--soft-bg);
  border: 1px solid var(--soft-border);
  border-left: 5px solid var(--blue);
  border-radius: var(--radius-lg);
  padding: clamp(18px, 3vw, 28px);
}
.summary-box h2 {
  margin: 0 0 12px;
  font-size: 1.2rem;
  line-height: 1.3;
  color: var(--soft-ink);
}
.summary-list {
  margin: 0;
  padding-left: 20px;
  display: grid;
  gap: 8px;
  max-width: 70ch;
  color: var(--ink);
}
.summary-list li::marker { color: var(--blue); }

.doc-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: clamp(20px, 3vw, 32px);
  box-shadow: var(--card-shadow);
  scroll-margin-top: calc(var(--header-h) + 20px);
}
.doc-card h2 {
  margin: 0 0 14px;
  font-size: clamp(1.22rem, 2vw, 1.45rem);
  line-height: 1.28;
  letter-spacing: -.02em;
  color: var(--ink);
}
.doc-card h3 {
  margin: 20px 0 8px;
  font-size: 1.04rem;
  line-height: 1.35;
  color: var(--ink);
}
.doc-card h3:first-child { margin-top: 0; }
.doc-card p {
  margin: 0 0 12px;
  max-width: 70ch;
  color: var(--muted);
}
.doc-card p:last-child { margin-bottom: 0; }
.doc-card strong { color: var(--ink); font-weight: 600; }
.prose-list {
  margin: 0 0 12px;
  padding-left: 22px;
  display: grid;
  gap: 8px;
  max-width: 70ch;
  color: var(--muted);
}
.prose-list:last-child { margin-bottom: 0; }
.prose-list li strong { color: var(--ink); }

/* Sub-cards / info grids */
.info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 14px;
  margin-top: 14px;
}
.info-grid-2 {
  grid-template-columns: minmax(0, 1fr);
}
@media (min-width: 640px) {
  .info-grid-2 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.info-item {
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 16px;
}
.info-item h3 {
  margin: 0 0 6px;
  font-size: .98rem;
  color: var(--ink);
}
.info-item p {
  margin: 0;
  font-size: .93rem;
  color: var(--muted);
  max-width: 65ch;
}

/* Callout boxes */
.callout {
  margin-top: 16px;
  padding: 15px 18px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  max-width: 70ch;
}
.callout p { margin: 0; color: var(--ink); font-size: .95rem; }
.callout p + p { margin-top: 8px; }
.callout-positive {
  background: var(--positive-bg);
  border-color: var(--positive-border);
}
.callout-positive p, .callout-positive strong { color: var(--positive-ink); }
.callout-warning {
  background: var(--warning-bg);
  border-color: var(--warning-border);
}
.callout-warning p, .callout-warning strong { color: var(--warning-ink); }
.callout-danger {
  background: var(--danger-bg);
  border-color: var(--danger-border);
}
.callout-danger p, .callout-danger strong { color: var(--danger-ink); }

/* Step lists */
.step-list {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  display: grid;
  gap: 12px;
  max-width: 70ch;
  counter-reset: step;
}
.step-list li {
  counter-increment: step;
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 14px 16px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  color: var(--muted);
}
.step-list li::before {
  content: counter(step);
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  background: var(--blue);
  color: #ffffff;
  font-size: .9rem;
  font-weight: 700;
}
.step-list li strong { color: var(--ink); }
.kbd {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 6px;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  color: var(--ink);
  font-family: inherit;
  font-size: .9em;
  font-weight: 700;
}

/* 7-day deletion timeline graphic */
.timeline-bar {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-top: 16px;
  padding: 14px 12px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}
.timeline-node {
  position: relative;
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 6px;
}
.timeline-node:not(:last-child)::after {
  content: '';
  position: absolute;
  top: 15px;
  left: calc(50% + 18px);
  right: calc(-50% + 18px);
  height: 3px;
  border-radius: 999px;
  background: var(--soft-border);
}
.timeline-dot {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  background: var(--blue);
  color: #ffffff;
  font-size: .74rem;
  font-weight: 800;
}
.timeline-node-grace .timeline-dot {
  background: var(--soft-bg);
  color: var(--soft-ink);
  border: 2px solid var(--blue);
}
.timeline-node-purge .timeline-dot {
  background: var(--danger-bg);
  color: var(--danger-ink);
  border: 2px solid var(--danger-border);
}
.timeline-node-backup .timeline-dot {
  background: var(--positive-bg);
  color: var(--positive-ink);
  border: 2px solid var(--positive-border);
}
.timeline-node span {
  font-size: .78rem;
  font-weight: 600;
  color: var(--ink);
  line-height: 1.25;
}
@media (max-width: 560px) {
  .timeline-bar { display: none; }
}
.timeline {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
.timeline-step {
  position: relative;
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: 14px;
  align-items: start;
  padding: 16px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}
.timeline-step:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 37px;
  top: 60px;
  bottom: -13px;
  width: 2px;
  background: var(--soft-border);
}
.timeline-badge {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 999px;
  background: var(--blue);
  color: #ffffff;
  font-size: .82rem;
  font-weight: 800;
}
.timeline-step-grace .timeline-badge {
  background: var(--soft-bg);
  color: var(--soft-ink);
  border: 2px solid var(--blue);
}
.timeline-step-purge .timeline-badge {
  background: var(--danger-bg);
  color: var(--danger-ink);
  border: 2px solid var(--danger-border);
}
.timeline-step-backup .timeline-badge {
  background: var(--positive-bg);
  color: var(--positive-ink);
  border: 2px solid var(--positive-border);
}
.timeline-tag {
  display: inline-block;
  margin-bottom: 4px;
  font-size: .78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: .04em;
  color: var(--link);
}
.timeline-step-purge .timeline-tag { color: var(--danger-ink); }
.timeline-step-backup .timeline-tag { color: var(--positive-ink); }
.timeline-body h3 {
  margin: 0 0 6px;
  font-size: 1rem;
  color: var(--ink);
}
.timeline-body p {
  margin: 0;
  font-size: .92rem;
  color: var(--muted);
}

/* Action link button */
.cta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 16px;
}
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 10px 18px;
  border-radius: var(--radius-sm);
  font-weight: 600;
  font-size: .95rem;
  text-decoration: none;
  border: 1px solid transparent;
}
.btn-primary {
  background: var(--blue);
  color: #ffffff;
}
.btn-primary:hover {
  background: var(--blue-hover);
  color: #ffffff;
}
.btn-secondary {
  background: var(--surface);
  color: var(--ink);
  border-color: var(--border-strong);
}
.btn-secondary:hover {
  border-color: var(--hover-border);
  color: var(--link);
}

/* Footer */
.site-footer {
  margin-top: auto;
  background: var(--canvas);
  background-image: radial-gradient(ellipse 68% 100% at 50% 100%, var(--hero-glow), transparent 72%);
  border-top: 1px solid var(--border);
  padding-block: 32px 24px;
}
.footer-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: 24px;
  padding-bottom: 22px;
  border-bottom: 1px solid var(--border);
}
.footer-brand p {
  margin: 10px 0 0;
  color: var(--muted);
  font-size: .92rem;
  max-width: 44ch;
}
.footer-contact {
  display: grid;
  gap: 8px;
  align-content: start;
}
.footer-contact h2 {
  margin: 0;
  font-size: .95rem;
  color: var(--ink);
}
.footer-contact p {
  margin: 0;
  font-size: .9rem;
  color: var(--muted);
}
.footer-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin-top: 6px;
}
.footer-links a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font-size: .9rem;
  font-weight: 600;
}
.footer-bottom {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 20px;
  padding-top: 16px;
  font-size: .84rem;
  color: var(--muted);
}
.footer-bottom p { margin: 0; }
@media (max-width: 720px) {
  .footer-grid { grid-template-columns: 1fr; }
}
@media (max-width: 460px) {
  .header-inner { gap: 4px 12px; padding-block: 8px; }
  .site-nav { gap: 0 10px; }
  .site-nav a { font-size: .84rem; padding: 4px 2px; }
  .doc-card { padding: 18px 16px; border-radius: 16px; }
  .summary-box { padding: 16px; border-radius: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
}
`;

function renderContactInline(ctx: RenderContext): string {
  if (!ctx.configured) {
    return 'Chưa cấu hình đơn vị vận hành và email hỗ trợ (bản nháp).';
  }
  return `<strong>${escape(ctx.operator)}</strong> · Email hỗ trợ: <a href="mailto:${escape(ctx.email)}">${escape(ctx.email)}</a>`;
}

function renderDraftBanner(ctx: RenderContext): string {
  if (ctx.configured) return '';
  return '<div class="draft-alert" role="alert">BẢN NHÁP: Chưa xác nhận tên người vận hành và email hỗ trợ. Chưa dùng trang này để phát hành hoặc nộp xét duyệt.</div>';
}

const PAGES: Record<PageConfig['route'], PageConfig> = {
  '/privacy': {
    route: '/privacy',
    title: 'Chính sách quyền riêng tư',
    eyebrow: 'Quyền riêng tư · SignVoice',
    subtitle:
      'Giải thích rõ dữ liệu nào SignVoice thu thập, dữ liệu nào không thu thập, các bên xử lý hạ tầng và cách bạn kiểm soát hoặc xóa vĩnh viễn tài khoản.',
    toc: [
      { id: 'tom-tat', label: 'Tóm tắt nhanh' },
      { id: 'don-vi-van-hanh', label: '1. Đơn vị vận hành & liên hệ' },
      { id: 'du-lieu-thu-thap', label: '2. Dữ liệu chúng tôi thu thập' },
      { id: 'khong-thu-thap', label: '3. Dữ liệu không thu thập' },
      { id: 'muc-dich-xu-ly', label: '4. Mục đích sử dụng dữ liệu' },
      { id: 'ben-xu-ly', label: '5. Hạ tầng & bên xử lý dữ liệu' },
      { id: 'luu-tru-sao-luu', label: '6. Thời hạn lưu trữ & sao lưu' },
      { id: 'quyen-cua-ban', label: '7. Quyền của bạn' },
      { id: 'xoa-vinh-vien', label: '8. Xóa vĩnh viễn tài khoản' },
      { id: 'tre-em', label: '9. Quyền riêng tư của trẻ em' },
      { id: 'lien-he', label: '10. Cập nhật & liên hệ' },
    ],
    renderBody: (ctx) => `
      <section class="summary-box" id="tom-tat" aria-labelledby="tom-tat-title">
        <h2 id="tom-tat-title">Tóm tắt nhanh</h2>
        <ul class="summary-list">
          <li><strong>Chỉ thu thập dữ liệu cần thiết</strong> để đăng nhập, đồng bộ tiến độ học ngôn ngữ ký hiệu, bộ sưu tập, phần thưởng và hội thoại bạn chọn lưu.</li>
          <li><strong>Không lưu video camera hay bản ghi âm microphone:</strong> luyện tập camera chạy trực tiếp trên thiết bị của bạn; dịch vụ AI camera máy chủ hiện chưa bật.</li>
          <li><strong>Không quảng cáo, không theo dõi chéo trang:</strong> không dùng cookie quảng cáo, không cung cấp đăng nhập Facebook và không còn chế độ dùng thử cho khách.</li>
          <li><strong>Bạn toàn quyền kiểm soát:</strong> có thể xuất dữ liệu cá nhân dạng JSON hoặc tự gửi yêu cầu <strong>Xóa vĩnh viễn tài khoản</strong> trong ứng dụng/web với <strong>7 ngày chờ</strong> và quyền hủy bất cứ lúc nào trước khi xóa.</li>
        </ul>
      </section>

      <section class="doc-card" id="don-vi-van-hanh" aria-labelledby="h-operator">
        <h2 id="h-operator">1. Đơn vị vận hành và phạm vi áp dụng</h2>
        <p>Chính sách này áp dụng cho trang web SignVoice và ứng dụng Android SignVoice.</p>
        <p>Đơn vị/cá nhân vận hành: ${renderContactInline(ctx)}.</p>
        <p>Mọi thắc mắc về dữ liệu cá nhân, yêu cầu hỗ trợ truy cập hoặc xóa tài khoản đều có thể gửi tới địa chỉ email hỗ trợ nêu trên.</p>
      </section>

      <section class="doc-card" id="du-lieu-thu-thap" aria-labelledby="h-collected">
        <h2 id="h-collected">2. Dữ liệu SignVoice thu thập</h2>
        <p>Bạn có thể tra cứu từ điển ký hiệu công khai mà không cần tài khoản. Khi bạn đăng ký và sử dụng tài khoản SignVoice, hệ thống xử lý các nhóm dữ liệu sau:</p>
        <div class="info-grid info-grid-2">
          <div class="info-item">
            <h3>Tài khoản đăng nhập bằng email</h3>
            <p>Địa chỉ email, tên hiển thị, ảnh đại diện (nếu bạn chọn hoặc tải lên) và mật khẩu được băm một chiều. SignVoice không lưu mật khẩu dạng văn bản thuần.</p>
          </div>
          <div class="info-item">
            <h3>Đăng nhập bằng Google</h3>
            <p>Mã định danh tài khoản Google, tên hiển thị, địa chỉ email (và ảnh đại diện nếu nhà cung cấp trả về) để tạo hoặc liên kết tài khoản SignVoice của bạn.</p>
          </div>
          <div class="info-item">
            <h3>Học tập, luyện tập &amp; cá nhân hóa</h3>
            <p>Tiến độ học theo chủ đề/từ vựng/câu, lịch ôn tập và bài kiểm tra ôn tập, sổ lỗi, phần thưởng/huy hiệu/khung ảnh, từ vựng và bộ sưu tập cá nhân (kèm ghi chú), mục yêu thích, lịch sử tra cứu, hội thoại bạn chọn lưu, báo cáo nội dung/chấm điểm và cài đặt (giao diện, giọng đọc, lịch nhắc học, thông báo).</p>
          </div>
          <div class="info-item">
            <h3>Phiên đăng nhập &amp; nhật ký bảo mật</h3>
            <p>Mã phiên làm việc đã băm, thời điểm đăng nhập và hoạt động gần nhất, chuỗi thông tin trình duyệt/thiết bị (User-Agent), địa chỉ IP và nhật ký kiểm toán bảo mật để bảo vệ tài khoản.</p>
          </div>
        </div>
      </section>

      <section class="doc-card" id="khong-thu-thap" aria-labelledby="h-not-collected">
        <h2 id="h-not-collected">3. Dữ liệu SignVoice không thu thập</h2>
        <ul class="prose-list">
          <li><strong>Không lưu bản ghi camera hay microphone:</strong> phần luyện tập ký hiệu qua camera xử lý trực tiếp trên thiết bị của bạn; dịch vụ AI camera phía máy chủ hiện đang tắt. Ứng dụng không lưu video camera hay bản ghi âm giọng nói lên máy chủ. Khi bạn dùng nhận dạng giọng nói, âm thanh được xử lý bởi dịch vụ nhận dạng của thiết bị hoặc trình duyệt; chỉ nội dung văn bản bạn chủ động lưu mới xuất hiện trong dữ liệu hội thoại.</li>
          <li><strong>Không dùng cookie quảng cáo hoặc theo dõi hành vi:</strong> SignVoice không gắn bộ theo dõi quảng cáo bên thứ ba và không bán dữ liệu cá nhân. Hệ thống chỉ dùng cookie/bộ nhớ cục bộ kỹ thuật cần thiết cho phiên đăng nhập, trạng thái OAuth và tùy chọn hiển thị.</li>
          <li><strong>Không cung cấp đăng nhập Facebook:</strong> SignVoice hiện chỉ hỗ trợ đăng nhập bằng email/mật khẩu hoặc tài khoản Google. Dữ liệu tài khoản Facebook cũ được giữ nguyên. Nếu đã có mật khẩu hoặc đã liên kết Google, hãy dùng phương thức đó; nếu trước đây chỉ dùng Facebook, liên hệ email hỗ trợ trên trang này để xác minh quyền sở hữu. Không tạo tài khoản khác để thay thế hoặc gửi mật khẩu, mã OTP hay token cho bộ phận hỗ trợ.</li>
          <li><strong>Không còn chế độ dùng thử cho khách (guest trial):</strong> bạn có thể đọc và tra cứu từ điển công khai không cần đăng nhập; các chức năng lưu tiến độ, bộ sưu tập và hội thoại yêu cầu tài khoản.</li>
        </ul>
      </section>

      <section class="doc-card" id="muc-dich-xu-ly" aria-labelledby="h-purposes">
        <h2 id="h-purposes">4. Mục đích xử lý dữ liệu</h2>
        <ul class="prose-list">
          <li><strong>Xác thực và bảo vệ tài khoản:</strong> đăng nhập, duy trì và thu hồi phiên trên từng thiết bị, phát hiện truy cập bất thường và hỗ trợ đặt lại mật khẩu khi bạn yêu cầu.</li>
          <li><strong>Cung cấp và đồng bộ tính năng học tập:</strong> lưu tiến độ học, lịch ôn tập ngắt quãng, sổ lỗi, phần thưởng, bộ sưu tập, mục yêu thích và hội thoại giữa web và ứng dụng Android.</li>
          <li><strong>Vận hành và hỗ trợ kỹ thuật:</strong> xử lý báo cáo nội dung, khắc phục sự cố và duy trì độ ổn định của dịch vụ.</li>
        </ul>
      </section>

      <section class="doc-card" id="ben-xu-ly" aria-labelledby="h-processors">
        <h2 id="h-processors">5. Hạ tầng lưu trữ và bên xử lý dữ liệu</h2>
        <p>Để vận hành dịch vụ ổn định và an toàn, SignVoice sử dụng các nhà cung cấp hạ tầng sau theo phạm vi cần thiết:</p>
        <div class="info-grid">
          <div class="info-item">
            <h3>Render (Singapore)</h3>
            <p>Lưu trữ và vận hành máy chủ web cùng API của SignVoice tại khu vực Singapore.</p>
          </div>
          <div class="info-item">
            <h3>MongoDB Atlas</h3>
            <p>Cơ sở dữ liệu đám mây lưu trữ dữ liệu tài khoản, học tập, bộ sưu tập và cài đặt người dùng.</p>
          </div>
          <div class="info-item">
            <h3>Cloudflare</h3>
            <p>Dịch vụ DNS và định tuyến tên miền (và hỗ trợ xử lý gợi ý học tập bằng văn bản khi người vận hành bật trên máy chủ).</p>
          </div>
          <div class="info-item">
            <h3>Brevo (khi được bật)</h3>
            <p>Gửi email giao dịch, chẳng hạn email đặt lại mật khẩu khi tính năng gửi email được kích hoạt.</p>
          </div>
          <div class="info-item">
            <h3>Google Sign-In</h3>
            <p>Xác thực đăng nhập bằng tài khoản Google theo chính sách quyền riêng tư của Google.</p>
          </div>
        </div>
      </section>

      <section class="doc-card" id="luu-tru-sao-luu" aria-labelledby="h-retention">
        <h2 id="h-retention">6. Thời hạn lưu trữ và sao lưu dữ liệu</h2>
        <ul class="prose-list">
          <li><strong>Dữ liệu tài khoản và học tập:</strong> được lưu trong suốt thời gian tài khoản hoạt động cho đến khi bạn tự xóa từng phần dữ liệu hoặc hoàn tất xóa vĩnh viễn tài khoản.</li>
          <li><strong>Phiên đăng nhập và nhật ký bảo mật:</strong> phiên làm việc tự động hết hạn và bản ghi phiên được tự động xóa sau tối đa 90 ngày; nhật ký kiểm toán bảo mật tự động hết hạn sau 1 năm.</li>
          <li><strong>Bản sao lưu cơ sở dữ liệu:</strong> hệ thống có thể có bản sao lưu mã hóa lưu tối đa 30 ngày (khi lịch sao lưu tự động được người vận hành bật theo quy trình vận hành). Các bản sao lưu này được mã hóa trước khi lưu và tự hết hạn tối đa sau 30 ngày.</li>
        </ul>
        <div class="callout">
          <p><strong>Lưu ý khi khôi phục từ sao lưu:</strong> trong trường hợp sự cố buộc phải khôi phục từ bản sao lưu cũ, quy trình vận hành đối chiếu dấu vết đã xóa ẩn danh để không phục hồi lại tài khoản đã hoàn tất xóa vĩnh viễn.</p>
        </div>
      </section>

      <section class="doc-card" id="quyen-cua-ban" aria-labelledby="h-rights">
        <h2 id="h-rights">7. Quyền của bạn đối với dữ liệu cá nhân</h2>
        <ul class="prose-list">
          <li><strong>Truy cập và xuất dữ liệu:</strong> xem hồ sơ và tải xuống toàn bộ dữ liệu cá nhân dạng tệp JSON ngay trong ứng dụng/web tại <strong>Cá nhân → Quyền riêng tư → Xuất dữ liệu cá nhân</strong>.</li>
          <li><strong>Chỉnh sửa thông tin:</strong> cập nhật tên hiển thị, ảnh đại diện, cài đặt học tập/giao diện, hoặc đổi mật khẩu (với tài khoản email).</li>
          <li><strong>Thu hồi quyền và xóa từng phần:</strong> từ chối quyền camera/microphone trên thiết bị, thu hồi từng phiên đăng nhập đang hoạt động, xóa lịch sử hội thoại hoặc xóa dữ liệu học tập/cá nhân mà vẫn giữ tài khoản.</li>
          <li><strong>Xóa vĩnh viễn tài khoản:</strong> gửi yêu cầu tự phục vụ trong ứng dụng/web theo quy trình 7 ngày chờ ở mục 8 bên dưới.</li>
        </ul>
      </section>

      <section class="doc-card" id="xoa-vinh-vien" aria-labelledby="h-deletion">
        <h2 id="h-deletion">8. Xóa vĩnh viễn tài khoản</h2>
        <p>Bạn có thể tự yêu cầu xóa vĩnh viễn tài khoản ngay trong SignVoice mà không cần gửi yêu cầu thủ công:</p>
        <ul class="prose-list">
          <li><strong>Cách gửi yêu cầu:</strong> vào <strong>Cá nhân → Quyền riêng tư → Xóa vĩnh viễn tài khoản</strong>, xác thực lại bằng mật khẩu hiện tại (tài khoản email) hoặc đăng nhập lại bằng Google trong vòng <strong>10 phút</strong> (tài khoản chỉ dùng Google), sau đó nhập <span class="kbd">XÓA</span> để xác nhận.</li>
          <li><strong>7 ngày chờ và quyền hủy:</strong> yêu cầu có <strong>7 ngày chờ</strong>. Trong thời gian chờ, các phiên đăng nhập khác bị thu hồi và tài khoản chỉ có thể xem/xuất dữ liệu hoặc chọn <strong>Hủy yêu cầu</strong> bất cứ lúc nào trước khi hệ thống thực hiện xóa.</li>
          <li><strong>Dữ liệu bị xóa:</strong> hồ sơ (kể cả liên kết Google và tệp ảnh đại diện), cài đặt, phiên đăng nhập, tiến độ và lịch sử học, lịch ôn tập, sổ lỗi, phần thưởng, từ và bộ sưu tập cá nhân, ghi chú, mục yêu thích, lịch sử tra cứu, hội thoại, thông báo, báo cáo nội dung/chấm điểm và các bản chụp khôi phục học tập. Nội dung từ điển công khai được giữ lại nhưng gỡ tên tác giả; mã phiếu thưởng đã sử dụng không hoàn lại kho.</li>
          <li><strong>Ngoại lệ kỹ thuật được giữ lại:</strong> dấu vết kiểm toán ẩn danh (chỉ gồm mã băm một chiều, thời điểm xóa và số lượng bản ghi), cùng sổ cái kỹ thuật chỉ ghi thêm (ledger) và bản ghi kỹ thuật hạn dùng thử cũ chỉ lưu mã định danh kỹ thuật mờ (opaque IDs/hashes), số phiên bản và mốc thời gian — không chứa tên, email, địa chỉ IP, hình ảnh, âm thanh hay nội dung hội thoại, và không còn liên kết với hồ sơ đã xóa.</li>
          <li><strong>Bản sao lưu:</strong> có thể có bản sao lưu mã hóa lưu tối đa 30 ngày và tự hết hạn trong vòng 30 ngày.</li>
        </ul>
        <p>Việc xóa tài khoản SignVoice không xóa tài khoản Google của bạn.</p>
        <div class="cta-row">
          <a class="btn btn-primary" href="/data-deletion${ctx.keep}">Xem hướng dẫn xóa dữ liệu chi tiết</a>
        </div>
      </section>

      <section class="doc-card" id="tre-em" aria-labelledby="h-children">
        <h2 id="h-children">9. Quyền riêng tư của trẻ em</h2>
        <p>SignVoice hỗ trợ người học ngôn ngữ ký hiệu, gia đình và giáo viên. Người dùng dưới 16 tuổi nên có sự đồng ý và hướng dẫn của cha mẹ hoặc người giám hộ hợp pháp khi tạo tài khoản.</p>
        <p>Nếu cha mẹ hoặc người giám hộ phát hiện trẻ em đã tạo tài khoản hoặc cung cấp thông tin cá nhân mà chưa được đồng ý, vui lòng liên hệ email hỗ trợ để chúng tôi kiểm tra và hỗ trợ xóa tài khoản cùng dữ liệu liên quan.</p>
      </section>

      <section class="doc-card" id="lien-he" aria-labelledby="h-contact">
        <h2 id="h-contact">10. Cập nhật chính sách và liên hệ</h2>
        <p>Khi SignVoice thay đổi tính năng hoặc cách xử lý dữ liệu, chúng tôi sẽ cập nhật trực tiếp trang này và ghi rõ ngày cập nhật mới nhất.</p>
        <p>Ngày cập nhật gần nhất: <strong><time datetime="${LAST_UPDATED_ISO}">${LAST_UPDATED_DISPLAY}</time></strong>.</p>
        <p>Liên hệ đơn vị vận hành: ${renderContactInline(ctx)}.</p>
      </section>
    `,
  },
  '/data-deletion': {
    route: '/data-deletion',
    title: 'Xóa tài khoản và dữ liệu',
    eyebrow: 'Hướng dẫn xóa dữ liệu · SignVoice',
    subtitle:
      'Hướng dẫn từng bước để tự yêu cầu xóa vĩnh viễn tài khoản SignVoice trên Web và Android, lộ trình 7 ngày chờ, cách hủy yêu cầu và kênh hỗ trợ khi không thể đăng nhập.',
    toc: [
      { id: 'tom-tat', label: 'Tóm tắt nhanh' },
      { id: 'lo-trinh-7-ngay', label: '1. Lộ trình xóa 7 ngày' },
      { id: 'buoc-tren-web', label: '2. Thực hiện trên Web' },
      { id: 'buoc-tren-android', label: '3. Thực hiện trên Android' },
      { id: 'trong-7-ngay', label: '4. Trong 7 ngày chờ & cách hủy' },
      { id: 'pham-vi-du-lieu', label: '5. Dữ liệu bị xóa & ngoại lệ' },
      { id: 'khong-dang-nhap-duoc', label: '6. Không thể đăng nhập?' },
    ],
    renderBody: (ctx) => `
      <section class="summary-box" id="tom-tat" aria-labelledby="tom-tat-del-title">
        <h2 id="tom-tat-del-title">Tóm tắt nhanh</h2>
        <ul class="summary-list">
          <li>Tự gửi yêu cầu trực tiếp trên <strong>Web</strong> hoặc ứng dụng <strong>Android</strong> tại <strong>Cá nhân → Quyền riêng tư → Xóa vĩnh viễn tài khoản</strong>.</li>
          <li>Cần <strong>xác thực lại</strong> (nhập mật khẩu hiện tại hoặc đăng nhập lại Google trong vòng <strong>10 phút</strong>) và nhập <span class="kbd">XÓA</span> để xác nhận.</li>
          <li>Mọi yêu cầu đều có <strong>7 ngày chờ</strong>; bạn có thể đăng nhập lại và bấm <strong>Hủy yêu cầu</strong> bất cứ lúc nào trước khi hệ thống thực hiện xóa.</li>
          <li>Nếu không thể đăng nhập, gửi email tới địa chỉ hỗ trợ bên dưới để xác minh quyền sở hữu — tuyệt đối không gửi mật khẩu, mã OTP hay access token.</li>
        </ul>
      </section>

      <section class="doc-card" id="lo-trinh-7-ngay" aria-labelledby="h-timeline">
        <h2 id="h-timeline">1. Lộ trình xóa vĩnh viễn 7 ngày</h2>
        <p>Để tránh xóa nhầm không thể khôi phục, SignVoice áp dụng quy trình 4 mốc rõ ràng:</p>
        <div class="timeline-bar" aria-hidden="true">
          <div class="timeline-node">
            <div class="timeline-dot">N0</div>
            <span>Gửi yêu cầu</span>
          </div>
          <div class="timeline-node timeline-node-grace">
            <div class="timeline-dot">1–7</div>
            <span>7 ngày chờ (có thể hủy)</span>
          </div>
          <div class="timeline-node timeline-node-purge">
            <div class="timeline-dot">&gt;7</div>
            <span>Xóa vĩnh viễn</span>
          </div>
          <div class="timeline-node timeline-node-backup">
            <div class="timeline-dot">≤30</div>
            <span>Hết hạn sao lưu</span>
          </div>
        </div>
        <ol class="timeline" aria-label="Lộ trình 4 giai đoạn xóa tài khoản">
          <li class="timeline-step">
            <div class="timeline-badge" aria-hidden="true">N0</div>
            <div class="timeline-body">
              <span class="timeline-tag">Ngày 0 · Gửi yêu cầu</span>
              <h3>Xác thực lại &amp; khóa ghi</h3>
              <p>Xác thực bằng mật khẩu hiện tại (hoặc đăng nhập lại Google trong 10 phút) và nhập XÓA. Các phiên trên thiết bị khác bị thu hồi ngay.</p>
            </div>
          </li>
          <li class="timeline-step timeline-step-grace">
            <div class="timeline-badge" aria-hidden="true">1–7</div>
            <div class="timeline-body">
              <span class="timeline-tag">Ngày 1 đến 7 · 7 ngày chờ</span>
              <h3>Có thể hủy bất cứ lúc nào</h3>
              <p>Tài khoản ở chế độ chỉ đọc (xem/xuất dữ liệu JSON hoặc hủy). Đăng nhập lại và bấm <strong>Hủy yêu cầu</strong> để mở khóa ngay lập tức.</p>
            </div>
          </li>
          <li class="timeline-step timeline-step-purge">
            <div class="timeline-badge" aria-hidden="true">&gt;7</div>
            <div class="timeline-body">
              <span class="timeline-tag">Sau ngày 7 · Xóa vĩnh viễn</span>
              <h3>Tự động xóa khỏi cơ sở dữ liệu</h3>
              <p>Tác vụ xóa chạy khi máy chủ khởi động và mỗi 6 giờ khi hoạt động. Nếu máy chủ tạm ngủ hoặc gặp lỗi, hệ thống có thể xóa muộn hơn và tự thử lại.</p>
            </div>
          </li>
          <li class="timeline-step timeline-step-backup">
            <div class="timeline-badge" aria-hidden="true">≤30</div>
            <div class="timeline-body">
              <span class="timeline-tag">Tối đa 30 ngày · Sao lưu</span>
              <h3>Hết hạn bản sao lưu mã hóa</h3>
              <p>Hệ thống có thể có bản sao lưu mã hóa lưu tối đa 30 ngày; các bản sao lưu cũ sẽ tự động hết hạn trong vòng tối đa 30 ngày.</p>
            </div>
          </li>
        </ol>
      </section>

      <section class="doc-card" id="buoc-tren-web" aria-labelledby="h-web-steps">
        <h2 id="h-web-steps">2. Hướng dẫn từng bước trên Web</h2>
        <p>Thực hiện trực tiếp trên trình duyệt máy tính hoặc điện thoại:</p>
        <ol class="step-list">
          <li><div>Mở <a href="/dang-nhap">trang đăng nhập SignVoice</a> và đăng nhập vào tài khoản cần xóa.</div></li>
          <li><div>Vào <strong>Cá nhân</strong> → <strong>Quyền riêng tư</strong> (hoặc mở trực tiếp <a href="/app/ho-so/quyen-rieng-tu">/app/ho-so/quyen-rieng-tu</a>) và chọn <strong>Xóa vĩnh viễn tài khoản</strong>.</div></li>
          <li><div><strong>Xác thực lại quyền sở hữu:</strong> nhập mật khẩu hiện tại (tài khoản email); nếu bạn chỉ đăng nhập bằng Google, hãy đăng xuất và đăng nhập lại bằng Google trong vòng <strong>10 phút</strong> trước khi gửi yêu cầu.</div></li>
          <li><div>Đọc kỹ thông báo, nhập <span class="kbd">XÓA</span> vào ô xác nhận và bấm <strong>Yêu cầu xóa sau 7 ngày</strong>.</div></li>
        </ol>
      </section>

      <section class="doc-card" id="buoc-tren-android" aria-labelledby="h-android-steps">
        <h2 id="h-android-steps">3. Hướng dẫn từng bước trên ứng dụng Android</h2>
        <p>Thực hiện trực tiếp trong ứng dụng SignVoice trên thiết bị Android:</p>
        <ol class="step-list">
          <li><div>Mở ứng dụng <strong>SignVoice</strong> trên điện thoại Android và đăng nhập tài khoản cần xóa.</div></li>
          <li><div>Chọn mục <strong>Cá nhân</strong> → <strong>Quyền riêng tư</strong> → <strong>Xóa vĩnh viễn tài khoản</strong>.</div></li>
          <li><div>Xác thực bằng mật khẩu hiện tại, hoặc đăng nhập lại bằng Google trong vòng <strong>10 phút</strong> nếu bạn chỉ dùng tài khoản Google.</div></li>
          <li><div>Đọc kỹ cảnh báo, nhập <span class="kbd">XÓA</span> và xác nhận yêu cầu xóa vĩnh viễn sau 7 ngày.</div></li>
        </ol>
        <div class="callout">
          <p><strong>Chỉ muốn xóa một phần dữ liệu mà vẫn giữ tài khoản?</strong> Trong cùng mục <strong>Cá nhân → Quyền riêng tư</strong>, bạn có thể chọn <strong>Xuất dữ liệu cá nhân</strong>, <strong>Xóa lịch sử hội thoại</strong> hoặc <strong>Xóa dữ liệu học tập và cá nhân</strong> mà không cần xóa tài khoản.</p>
        </div>
      </section>

      <section class="doc-card" id="trong-7-ngay" aria-labelledby="h-grace">
        <h2 id="h-grace">4. Điều gì xảy ra trong 7 ngày chờ và cách hủy</h2>
        <h3>Trạng thái tài khoản trong 7 ngày chờ</h3>
        <ul class="prose-list">
          <li>Mọi phiên đăng nhập trên các thiết bị khác bị <strong>thu hồi ngay lập tức</strong>.</li>
          <li>Tài khoản chuyển sang chế độ <strong>chỉ đọc</strong>: bạn vẫn có thể đăng nhập lại để xem ngày xóa dự kiến, tải tệp xuất dữ liệu JSON hoặc hủy yêu cầu, nhưng không thể chỉnh sửa hồ sơ, lưu tiến độ học hay tạo dữ liệu mới.</li>
          <li>Sau thời điểm hẹn 7 ngày, tác vụ tự động xóa chạy khi máy chủ khởi động và định kỳ mỗi 6 giờ khi hoạt động. Nếu máy chủ tạm ngủ hoặc gặp lỗi, việc xóa có thể diễn ra muộn hơn và hệ thống sẽ tự thử lại.</li>
        </ul>
        <h3>Cách hủy yêu cầu xóa</h3>
        <div class="callout callout-positive">
          <p><strong>Bạn có thể hủy bất cứ lúc nào trước khi hệ thống thực hiện xóa:</strong> đăng nhập lại trên Web hoặc Android, xem thông báo ngày xóa dự kiến hiển thị ở đầu màn hình (hoặc trong <strong>Cá nhân → Quyền riêng tư</strong>) và chọn <strong>Hủy yêu cầu</strong>. Tài khoản được mở khóa ngay lập tức và toàn bộ dữ liệu của bạn vẫn nguyên vẹn.</p>
        </div>
      </section>

      <section class="doc-card" id="pham-vi-du-lieu" aria-labelledby="h-scope">
        <h2 id="h-scope">5. Dữ liệu bị xóa và ngoại lệ kỹ thuật</h2>
        <ul class="prose-list">
          <li><strong>Dữ liệu bị xóa vĩnh viễn (không thể khôi phục qua ứng dụng):</strong> hồ sơ cá nhân (kể cả liên kết Google và tệp ảnh đại diện), cài đặt, phiên đăng nhập, hội thoại, mục yêu thích, lịch sử tra cứu, tiến độ và lịch sử học, lịch ôn tập, sổ lỗi, bài luyện tập, phần thưởng, từ và bộ sưu tập cá nhân, ghi chú, thông báo, báo cáo nội dung/chấm điểm và các bản chụp khôi phục học tập.</li>
          <li><strong>Nội dung công khai &amp; phiếu thưởng:</strong> mục từ điển công khai được giữ lại nhưng gỡ liên kết tên tác giả; mã phiếu thưởng đã sử dụng được tách khỏi tài khoản và không hoàn lại kho.</li>
          <li><strong>Ngoại lệ kỹ thuật được giữ lại:</strong> dấu vết kiểm toán đã ẩn danh (chỉ gồm mã băm một chiều, thời điểm xóa và số lượng bản ghi), cùng sổ cái kỹ thuật chỉ ghi thêm (ledger) và bản ghi kỹ thuật hạn dùng thử cũ chỉ giữ mã định danh/mã băm kỹ thuật mờ (opaque IDs/hashes), số phiên bản và mốc thời gian — không chứa tên, email, địa chỉ IP, hình ảnh, âm thanh hay nội dung hội thoại, và không còn liên kết với hồ sơ đã xóa.</li>
          <li><strong>Bản sao lưu &amp; nhật ký tệp:</strong> hệ thống có thể có bản sao lưu mã hóa lưu tối đa 30 ngày (nếu người vận hành bật lịch sao lưu tự động) và các bản sao lưu cũ sẽ tự hết hạn trong vòng tối đa 30 ngày. Nhật ký vận hành dạng tệp và bản sao lưu nằm ngoài giao dịch xóa cơ sở dữ liệu tức thì.</li>
        </ul>
        <p>Việc xóa tài khoản SignVoice không xóa tài khoản Google của bạn.</p>
      </section>

      <section class="doc-card" id="khong-dang-nhap-duoc" aria-labelledby="h-cant-login">
        <h2 id="h-cant-login">6. Nếu bạn không thể đăng nhập</h2>
        <p>Nếu bạn quên mật khẩu tài khoản email, hãy thử khôi phục mật khẩu trước rồi tự gửi yêu cầu xóa trong ứng dụng. Trường hợp vẫn không thể đăng nhập, hãy liên hệ đơn vị vận hành:</p>
        <p>Liên hệ hỗ trợ: ${renderContactInline(ctx)}.</p>
        <ul class="prose-list">
          <li>Cung cấp <strong>email hoặc tên hiển thị tài khoản</strong> và <strong>phương thức đăng nhập</strong> (email hoặc Google) để người vận hành <strong>xác minh quyền sở hữu</strong> trước khi hỗ trợ xử lý.</li>
          <li>Ghi rõ yêu cầu xóa vĩnh viễn tài khoản SignVoice.</li>
        </ul>
        <div class="callout callout-danger">
          <p><strong>Lưu ý bảo mật quan trọng:</strong> Không gửi mật khẩu, mã OTP hoặc access token qua email hay bất kỳ kênh hỗ trợ nào.</p>
        </div>
        <div class="cta-row">
          <a class="btn btn-secondary" href="/privacy${ctx.keep}">Đọc Chính sách quyền riêng tư</a>
        </div>
      </section>
    `,
  },
};

function renderTocList(items: TocItem[]): string {
  return `<ul class="toc-list">${items
    .map(item => `<li><a href="#${escape(item.id)}">${escape(item.label)}</a></li>`)
    .join('')}</ul>`;
}

function renderDocument(page: PageConfig, ctx: RenderContext, backHref: string, locale: 'vi' | 'en'): string {
  const isPrivacy = page.route === '/privacy';
  const t = (vi: string, en: string) => locale === 'en' ? en : vi;
  const prefix = locale === 'en' ? '/en' : '';
  const home = prefix || '/';
  const title = t(page.title, isPrivacy ? 'Privacy policy' : 'Data deletion');
  const backBlock = backHref
    ? `<div class="back-row"><a class="back-link" href="${escape(backHref)}">← ${t('Quay lại Cài đặt', 'Back to settings')}</a></div>`
    : '';
  const tocList = renderTocList(page.toc);
  const metaOperator = ctx.configured
    ? `<span>${t('Đơn vị vận hành', 'Operator')}: <strong>${escape(ctx.operator)}</strong></span>`
    : `<span>${t('Trạng thái', 'Status')}: <strong>${t('Bản nháp chưa cấu hình', 'Unconfigured draft')}</strong></span>`;

  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/website-assets/signvoice-mark.svg" type="image/svg+xml">
<title>${escape(title)} · SignVoice</title>
<style>${STYLES}</style>
</head>
<body>
<a class="skip" href="#noi-dung">${t('Đến nội dung chính', 'Skip to main content')}</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="${home}">
      <img src="/website-assets/signvoice-mark.svg" width="36" height="36" alt="">
      <span>SignVoice</span>
    </a>
    <nav class="site-nav" aria-label="${t('Điều hướng chính', 'Main navigation')}">
      <a href="${home}">${t('Trang chủ', 'Home')}</a>
      <a href="${prefix}/tu-dien">${t('Từ điển', 'Dictionary')}</a>
      <a href="${prefix}/privacy${ctx.keep}"${isPrivacy ? ' aria-current="page"' : ''}>${t('Quyền riêng tư', 'Privacy')}</a>
      <a href="${prefix}/data-deletion${ctx.keep}"${!isPrivacy ? ' aria-current="page"' : ''}>${t('Xóa dữ liệu', 'Data deletion')}</a>
    </nav>
  </div>
</header>

<main id="noi-dung" tabindex="-1">
<section class="doc-hero" aria-labelledby="page-title">
  <div class="wrap">
    ${backBlock}
    <p class="eyebrow">${escape(t(page.eyebrow, `${isPrivacy ? 'Privacy' : 'Data deletion guide'} · SignVoice`))}</p>
    <h1 id="page-title">${escape(title)}</h1>
    ${locale === 'en' ? '<p class="hero-sub">Legal text is currently available in Vietnamese</p>' : ''}
    <p class="hero-sub" lang="vi">${escape(page.subtitle)}</p>
    <div class="hero-meta">
      <span>${t('Cập nhật lần cuối', 'Last updated')}: <strong><time datetime="${LAST_UPDATED_ISO}">${t(LAST_UPDATED_DISPLAY, '9 December 2026')}</time></strong></span>
      ${metaOperator}
    </div>
    <div lang="vi">${renderDraftBanner(ctx)}</div>
  </div>
</section>

<div class="doc-shell">
  <div class="wrap doc-layout">
    <details class="toc-mobile">
      <summary>${t('Mục lục nội dung', 'Contents')}</summary>
      <nav aria-label="${t('Mục lục di động', 'Mobile contents')}" lang="vi">${tocList}</nav>
    </details>
    <aside class="toc-desktop" aria-label="${t('Mục lục', 'Contents')}">
      <p class="toc-title">${t('Mục lục', 'Contents')}</p>
      <nav aria-label="${t('Mục lục trang', 'Page contents')}" lang="vi">${tocList}</nav>
    </aside>
    <div class="doc-main" lang="vi">
      ${page.renderBody(ctx)}
    </div>
  </div>
</div>
</main>

<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-brand">
        <a class="brand" href="${home}">
          <img src="/website-assets/signvoice-mark.svg" width="32" height="32" alt="">
          <span>SignVoice</span>
        </a>
        <p>${t('Tra cứu từ vựng, quan sát động tác và luyện giao tiếp ngôn ngữ ký hiệu Việt Nam.', 'Look up vocabulary, watch signs and practise Vietnamese Sign Language communication.')}</p>
      </div>
      <div class="footer-contact">
        <h2>${t('Liên hệ &amp; tài liệu', 'Contact &amp; documents')}</h2>
        <p lang="vi">${renderContactInline(ctx)}</p>
        <div class="footer-links">
          <a href="${home}">${t('Trang chủ', 'Home')}</a>
          <a href="${prefix}/tu-dien">${t('Từ điển', 'Dictionary')}</a>
          <a href="${prefix}/privacy${ctx.keep}">${t('Quyền riêng tư', 'Privacy')}</a>
          <a href="${prefix}/data-deletion${ctx.keep}">${t('Xóa dữ liệu', 'Data deletion')}</a>
        </div>
      </div>
    </div>
    <div class="footer-bottom">
      <p>${t('SignVoice · Tài liệu quyền riêng tư và xóa dữ liệu.', 'SignVoice · Privacy and data deletion documents.')}</p>
      <p>${t('Cập nhật lần cuối', 'Last updated')}: <time datetime="${LAST_UPDATED_ISO}">${t(LAST_UPDATED_DISPLAY, '9 December 2026')}</time></p>
    </div>
  </div>
</footer>
${publicLearningSessionTag}
</body>
</html>`;
}

/** Public HTML works without Flutter, a login, or cookies (including review crawlers). */
export function servePublicInformation(app: Application): void {
  servePublicLearningSession(app);
  for (const page of Object.values(PAGES)) {
    app.get([page.route, `/en${page.route}`], (req, res) => {
      const locale = req.path.startsWith('/en/') ? 'en' : 'vi';
      const operator = process.env.PRIVACY_OPERATOR_NAME?.trim() || '';
      const email = process.env.SUPPORT_EMAIL?.trim() || '';
      const configured = !!operator && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      const from = safePublicReturn(req.query.from);
      const keep = from ? `?from=${encodeURIComponent(from)}` : '';
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res
        .status(configured ? 200 : 503)
        .type('html')
        .send(renderDocument(page, { configured, operator, email, keep }, from, locale));
    });
  }
}
