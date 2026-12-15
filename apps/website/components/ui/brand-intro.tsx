"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { hasSessionHint, readDisplayNameHint } from "../../lib/auth-session";
import { DISPLAY_PREFS_EVENT, isMotionReduced } from "../../lib/display-prefs";
import {
  consumeIntroForPath,
  INTRO_TIMINGS,
  type IntroScope,
  shouldPlayLoginHandoff,
} from "../../lib/intro-session";
import "./brand-intro.css";

// 21 hand-landmark dots converging into the hand & wave strokes of the 128x128 mark:
// [targetCx, targetCy, startOffsetX, startOffsetY, radius, delayMs, isFingertip]
const HAND_LANDMARKS: readonly (readonly [number, number, number, number, number, number, boolean])[] = [
  // 5 fingertip accents (emerald)
  [56, 35, -34, -84, 3.1, 40, true],
  [69, 44, 6, -94, 3.1, 80, true],
  [82, 52, 54, -80, 3.1, 120, true],
  [91, 70, 92, -32, 3.0, 160, true],
  [38, 84, -92, 16, 3.0, 100, true],
  // 16 joint & palm landmarks (brand blue)
  [44, 70, -84, -44, 2.3, 20, false],
  [50, 58, -68, -68, 2.4, 55, false],
  [56, 52, -48, -76, 2.2, 95, false],
  [56, 68, -64, -18, 2.1, 130, false],
  [69, 57, 22, -84, 2.4, 70, false],
  [69, 70, 38, -64, 2.2, 145, false],
  [82, 62, 74, -56, 2.4, 110, false],
  [82, 73, 86, -12, 2.2, 175, false],
  [47, 89, -78, 52, 2.3, 90, false],
  [58, 93, -46, 82, 2.4, 135, false],
  [70, 92, -8, 90, 2.3, 165, false],
  [79, 87, 36, 84, 2.2, 195, false],
  [95, 81, 96, 18, 2.3, 180, false],
  [96, 90, 90, 48, 2.4, 210, false],
  [99, 102, 74, 72, 2.3, 230, false],
  [97, 111, 52, 86, 2.1, 250, false],
];

function landmarkStyle(dx: number, dy: number, delayMs: number): CSSProperties {
  return {
    "--dx": `${dx}px`,
    "--dy": `${dy}px`,
    "--ld": `${delayMs}ms`,
  } as CSSProperties;
}

function taglineWordStyle(delayMs: number): CSSProperties {
  return { "--td": `${delayMs}ms` } as CSSProperties;
}

function splitTaglineWords(text: string, startMs: number): Array<{ word: string; delayMs: number }> {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.map((word, offset) => ({
    word,
    delayMs: startMs + offset * INTRO_TIMINGS.taglineStaggerMs,
  }));
}

type TaglineCopy = { lead: string; accent: string };
type HandoffCopy = { greeting: string; greetingNamed: string; status: string };
const defaultHandoffCopy: HandoffCopy = {
  greeting: "Chào mừng trở lại",
  greetingNamed: "Chào mừng trở lại, {name}",
  status: "Đang vào SignVoice…",
};

export function BrandIntro({
  scope,
  handoffCopy = defaultHandoffCopy,
  tagline,
}: {
  scope: IntroScope;
  handoffCopy?: HandoffCopy;
  tagline?: TaglineCopy;
}) {
  const leadWords = tagline ? splitTaglineWords(tagline.lead, INTRO_TIMINGS.taglineStartMs) : [];
  const accentStartMs =
    INTRO_TIMINGS.taglineStartMs + leadWords.length * INTRO_TIMINGS.taglineStaggerMs + 48;
  const accentWords = tagline ? splitTaglineWords(tagline.accent, accentStartMs) : [];
  const lockupRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const [handoffName, setHandoffName] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;

    if (scope === "login") {
      const signedInHandoff = root.dataset.intro === "handoff" ||
        shouldPlayLoginHandoff(window.location.pathname, hasSessionHint(window.localStorage), window.location.search);
      if (signedInHandoff) {
        if (root.dataset.intro !== "handoff") {
          root.dataset.intro = "handoff";
          root.dataset.introStart = String(Date.now());
        }
        setHandoffName(readDisplayNameHint(window.localStorage, window.sessionStorage));
        return;
      }
    }

    let active = root.dataset.intro === scope;

    // Support client-side navigation to "/" or "/dang-nhap" on first visit in the session.
    if (!active && !isMotionReduced()) {
      const targetPath = scope === "home" ? "/" : "/dang-nhap";
      const triggered = consumeIntroForPath(targetPath, window.sessionStorage, false);
      if (triggered === scope) {
        root.dataset.intro = scope;
        root.dataset.introStart = String(Date.now());
        active = true;
      }
    }

    if (!active) return;

    let finished = false;
    let flipTimer = 0;
    let veilTimer = 0;
    let endTimer = 0;
    let revealTimer = 0;
    let failsafeTimer = 0;

    const clearReveal = () => {
      window.clearTimeout(revealTimer);
      if (root.dataset.introReveal === scope) delete root.dataset.introReveal;
    };

    const cleanup = (immediate = false) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(flipTimer);
      window.clearTimeout(veilTimer);
      window.clearTimeout(endTimer);
      window.clearTimeout(failsafeTimer);
      if (immediate) clearReveal();
      if (root.dataset.intro === scope) delete root.dataset.intro;
      delete root.dataset.introStage;
      delete root.dataset.introStart;
      const lockup = lockupRef.current;
      if (lockup) {
        lockup.style.transition = "";
        lockup.style.transform = "";
        lockup.style.opacity = "";
      }
      const veil = veilRef.current;
      if (veil) {
        veil.style.transition = "";
        veil.style.opacity = "";
        veil.style.pointerEvents = "";
      }
    };

    if (isMotionReduced()) {
      cleanup(true);
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") cleanup(true);
    };
    const onPrefsChange = () => {
      if (isMotionReduced()) {
        clearReveal();
        cleanup(true);
      }
    };
    const motionMedia = typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(DISPLAY_PREFS_EVENT, onPrefsChange);
    motionMedia?.addEventListener("change", onPrefsChange);

    const startFlip = () => {
      if (finished) return;
      const lockup = lockupRef.current;
      const mark = markRef.current;
      const veil = veilRef.current;
      const targetBrand = document.querySelector<HTMLElement>("header.site-header .brand");
      const targetMark = targetBrand?.querySelector<HTMLElement>("img") ?? targetBrand;

      root.dataset.introStage = "flight";

      if (lockup && mark && targetMark) {
        const fromLockup = lockup.getBoundingClientRect();
        const fromMark = mark.getBoundingClientRect();
        const toMark = targetMark.getBoundingClientRect();
        if (fromMark.width > 0 && toMark.width > 0) {
          const scale = toMark.width / fromMark.width;
          const markOffsetX = fromMark.left - fromLockup.left;
          const markOffsetY = fromMark.top - fromLockup.top;
          const dx = toMark.left - fromLockup.left - markOffsetX * scale;
          const dy = toMark.top - fromLockup.top - markOffsetY * scale;
          lockup.style.transition = `transform ${INTRO_TIMINGS.flipDurationMs}ms cubic-bezier(.42, 0, .14, 1)`;
          lockup.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
        }
      }

      // Keep the veil opaque until the lockup lands on the header brand, then fade veil and stagger-reveal content.
      veilTimer = window.setTimeout(() => {
        if (finished) return;
        root.dataset.introStage = "reveal";
        root.dataset.introReveal = scope;
        revealTimer = window.setTimeout(clearReveal, INTRO_TIMINGS.revealSettleMs);
        if (lockup) lockup.style.opacity = "0";
        if (veil) {
          veil.style.pointerEvents = "none";
          veil.style.transition = `opacity ${INTRO_TIMINGS.veilFadeMs}ms cubic-bezier(.22, 1, .36, 1)`;
          veil.style.opacity = "0";
        }
        endTimer = window.setTimeout(() => cleanup(false), INTRO_TIMINGS.veilFadeMs + 20);
      }, INTRO_TIMINGS.flipDurationMs);
    };

    const startedAt = Number(root.dataset.introStart);
    const elapsed = Number.isFinite(startedAt) && startedAt > 0
      ? Math.min(INTRO_TIMINGS.flipStartMs, Math.max(0, Date.now() - startedAt))
      : 0;
    const flipIn = Math.max(0, INTRO_TIMINGS.flipStartMs - elapsed);
    const maxIn = Math.max(
      INTRO_TIMINGS.flipDurationMs + INTRO_TIMINGS.veilFadeMs + 100,
      INTRO_TIMINGS.maxBlockMs - elapsed,
    );

    flipTimer = window.setTimeout(startFlip, flipIn);
    failsafeTimer = window.setTimeout(() => cleanup(true), maxIn);

    const veil = veilRef.current;
    const onSkipClick = () => cleanup(true);
    veil?.addEventListener("click", onSkipClick);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(DISPLAY_PREFS_EVENT, onPrefsChange);
      motionMedia?.removeEventListener("change", onPrefsChange);
      veil?.removeEventListener("click", onSkipClick);
      clearReveal();
      cleanup(true);
    };
  }, [scope]);

  return (
    <>
      <div className="brand-intro" data-scope={scope} aria-hidden="true">
        <div className="brand-intro-veil" ref={veilRef}>
          <div className="brand-intro-aura" />
          <div className="brand-intro-sweep" />
        </div>
        <div className="brand-intro-stage">
          <div className="brand-intro-lockup" ref={lockupRef}>
            <div className="brand-intro-slide">
              <div className="brand-intro-mark" ref={markRef}>
                <svg className="brand-intro-layer" viewBox="0 0 128 128" fill="none" aria-hidden="true">
                  <g className="brand-intro-landmarks">
                    {HAND_LANDMARKS.map(([cx, cy, dx, dy, r, delay, tip]) => (
                      <circle
                        key={`${cx}-${cy}-${delay}`}
                        className={tip ? "brand-intro-dot brand-intro-dot-tip" : "brand-intro-dot"}
                        cx={cx}
                        cy={cy}
                        r={r}
                        style={landmarkStyle(dx, dy, delay)}
                      />
                    ))}
                  </g>
                  <rect className="brand-intro-ring" x="2" y="2" width="124" height="124" rx="31" />
                  <rect className="brand-intro-base" width="128" height="128" rx="32" fill="#2563EB" />
                  <g stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round">
                    <g className="brand-intro-shard brand-intro-shard-1">
                      <path className="brand-intro-line brand-intro-line-1" pathLength={1} d="M38 84q0-18 18-30" />
                    </g>
                    <g className="brand-intro-shard brand-intro-shard-2">
                      <path className="brand-intro-line brand-intro-line-2" pathLength={1} d="M56 35v38" />
                    </g>
                    <g className="brand-intro-shard brand-intro-shard-3">
                      <path className="brand-intro-line brand-intro-line-3" pathLength={1} d="M69 44v30" />
                    </g>
                    <g className="brand-intro-shard brand-intro-shard-4">
                      <path className="brand-intro-line brand-intro-line-4" pathLength={1} d="M82 52v22" />
                    </g>
                    <g className="brand-intro-shard brand-intro-shard-5">
                      <path className="brand-intro-line brand-intro-line-5" pathLength={1} d="M38 84q19 14 39 4" />
                    </g>
                    <g className="brand-intro-shard brand-intro-shard-6">
                      <path className="brand-intro-line brand-intro-line-6" pathLength={1} d="M91 70q12 11 5 20" />
                      <path className="brand-intro-wave brand-intro-wave-2" pathLength={1} d="M97 95q7 9 1 17" />
                    </g>
                  </g>
                </svg>
              </div>
              <span className="brand-intro-word">
                <span className="brand-intro-word-text">
                  SignVoice
                  <span className="brand-intro-word-sheen" aria-hidden="true">SignVoice</span>
                </span>
              </span>
            </div>
          </div>
          {tagline && (leadWords.length > 0 || accentWords.length > 0) && (
            <p className="brand-intro-tagline">
              <span className="brand-intro-tagline-phrase brand-intro-tagline-lead">
                {leadWords.map(({ word, delayMs }) => (
                  <span
                    key={`lead-${delayMs}-${word}`}
                    className="brand-intro-tagline-word"
                    style={taglineWordStyle(delayMs)}
                  >
                    {word}
                  </span>
                ))}
              </span>
              <span className="brand-intro-tagline-phrase brand-intro-tagline-accent">
                {accentWords.map(({ word, delayMs }) => (
                  <span
                    key={`accent-${delayMs}-${word}`}
                    className="brand-intro-tagline-word"
                    style={taglineWordStyle(delayMs)}
                  >
                    {word}
                  </span>
                ))}
              </span>
            </p>
          )}
        </div>
      </div>

      {scope === "login" && (
        <div
          className="brand-handoff"
          role="status"
          aria-live="polite"
          data-testid="brand-handoff"
        >
          <div className="brand-handoff-aura" aria-hidden="true" />
          <div className="brand-handoff-card">
            <div className="brand-handoff-mark" aria-hidden="true">
              <span className="brand-handoff-ring" />
              {/* biome-ignore lint/performance/noImgElement: A tiny local SVG already fits its delivery format. */}
              <img src="/website-assets/signvoice-mark.svg" width={68} height={68} alt="" />
            </div>
            <p className="brand-handoff-greeting">
              {handoffName ? handoffCopy.greetingNamed.replace("{name}", handoffName) : handoffCopy.greeting}
            </p>
            <p className="brand-handoff-status">{handoffCopy.status}</p>
            <div className="brand-handoff-track" aria-hidden="true">
              <span className="brand-handoff-bar" />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
