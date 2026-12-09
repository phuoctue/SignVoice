"use client";

import { useEffect, useRef } from "react";
import { DISPLAY_PREFS_EVENT, isMotionReduced } from "../../lib/display-prefs";
import { consumeIntroForPath, type IntroScope } from "../../lib/intro-session";
import "./brand-intro.css";

const HANDOFF_DELAY_MS = 1920;
const HANDOFF_DURATION_MS = 460;
const MAX_BLOCK_MS = 2550;

export function BrandIntro({ scope }: { scope: IntroScope }) {
  const lockupRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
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
    let handoffTimer = 0;
    let endTimer = 0;
    let failsafeTimer = 0;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(handoffTimer);
      window.clearTimeout(endTimer);
      window.clearTimeout(failsafeTimer);
      delete root.dataset.intro;
      delete root.dataset.introStage;
      delete root.dataset.introStart;
      const lockup = lockupRef.current;
      if (lockup) {
        lockup.style.transition = "";
        lockup.style.transform = "";
      }
      const veil = veilRef.current;
      if (veil) {
        veil.style.transition = "";
        veil.style.opacity = "";
        veil.style.pointerEvents = "";
      }
    };

    if (isMotionReduced()) {
      cleanup();
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") cleanup();
    };
    const onPrefsChange = () => {
      if (isMotionReduced()) cleanup();
    };
    const motionMedia = typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(DISPLAY_PREFS_EVENT, onPrefsChange);
    motionMedia?.addEventListener("change", onPrefsChange);

    const startHandoff = () => {
      if (finished) return;
      const lockup = lockupRef.current;
      const mark = markRef.current;
      const veil = veilRef.current;
      const targetBrand = document.querySelector<HTMLElement>("header.site-header .brand");
      const targetMark = targetBrand?.querySelector<HTMLElement>("img") ?? targetBrand;

      root.dataset.introStage = "handoff";

      if (veil) {
        veil.style.pointerEvents = "none";
        veil.style.transition = "opacity 420ms cubic-bezier(.22, 1, .36, 1) 40ms";
        veil.style.opacity = "0";
      }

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
          lockup.style.transition = `transform ${HANDOFF_DURATION_MS}ms cubic-bezier(.65, 0, .35, 1)`;
          lockup.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
        }
      }

      endTimer = window.setTimeout(cleanup, HANDOFF_DURATION_MS + 40);
    };

    const startedAt = Number(root.dataset.introStart);
    const elapsed = Number.isFinite(startedAt) && startedAt > 0
      ? Math.min(HANDOFF_DELAY_MS, Math.max(0, Date.now() - startedAt))
      : 0;
    const handoffIn = Math.max(0, HANDOFF_DELAY_MS - elapsed);
    const maxIn = Math.max(HANDOFF_DURATION_MS + 60, MAX_BLOCK_MS - elapsed);

    handoffTimer = window.setTimeout(startHandoff, handoffIn);
    failsafeTimer = window.setTimeout(cleanup, maxIn);

    const veil = veilRef.current;
    const onSkipClick = () => cleanup();
    veil?.addEventListener("click", onSkipClick);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(DISPLAY_PREFS_EVENT, onPrefsChange);
      motionMedia?.removeEventListener("change", onPrefsChange);
      veil?.removeEventListener("click", onSkipClick);
      cleanup();
    };
  }, [scope]);

  return (
    <div className="brand-intro" data-scope={scope} aria-hidden="true">
      <div className="brand-intro-veil" ref={veilRef} />
      <div className="brand-intro-lockup" ref={lockupRef}>
        <div className="brand-intro-slide">
          <div className="brand-intro-mark" ref={markRef}>
            <svg className="brand-intro-layer" viewBox="0 0 128 128" fill="none" aria-hidden="true">
              <path
                className="brand-intro-shard brand-intro-shard-tl"
                d="M32 0H64V64H0V32A32 32 0 0 1 32 0Z"
                fill="#3B82F6"
              />
              <path
                className="brand-intro-shard brand-intro-shard-tr"
                d="M64 0H96A32 32 0 0 1 128 32V64H64Z"
                fill="#2563EB"
              />
              <path
                className="brand-intro-shard brand-intro-shard-bl"
                d="M0 64H64V128H32A32 32 0 0 1 0 96Z"
                fill="#1D4ED8"
              />
              <path
                className="brand-intro-shard brand-intro-shard-br"
                d="M64 64H128V96A32 32 0 0 1 96 128H64Z"
                fill="#2563EB"
              />
              <rect className="brand-intro-base" width="128" height="128" rx="32" fill="#2563EB" />
              <g stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round">
                <path className="brand-intro-line brand-intro-line-palm" pathLength={1} d="M38 84q0-18 18-30" />
                <path className="brand-intro-line brand-intro-line-base" pathLength={1} d="M38 84q19 14 39 4" />
                <path className="brand-intro-line brand-intro-line-f1" pathLength={1} d="M56 35v38" />
                <path className="brand-intro-line brand-intro-line-f2" pathLength={1} d="M69 44v30" />
                <path className="brand-intro-line brand-intro-line-f3" pathLength={1} d="M82 52v22" />
                <path className="brand-intro-wave brand-intro-wave-1" d="M91 70q12 11 5 20" />
                <path className="brand-intro-wave brand-intro-wave-2" d="M97 95q7 9 1 17" />
              </g>
            </svg>
          </div>
          <span className="brand-intro-word">
            <span>SignVoice</span>
          </span>
        </div>
      </div>
    </div>
  );
}
