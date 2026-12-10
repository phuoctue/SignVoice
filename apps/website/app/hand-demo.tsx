"use client";

import { useEffect, useRef } from "react";
import { DISPLAY_PREFS_EVENT, isMotionReduced } from "../lib/display-prefs";
import {
  buildHandPaths,
  interpolateXinChaoPose,
  XIN_CHAO_FACE,
  XIN_CHAO_KEYFRAMES,
  XIN_CHAO_LOOP_MS,
  XIN_CHAO_STATIC_POSE_INDEX,
} from "./xin-chao-keyframes";

type HandPaths = ReturnType<typeof buildHandPaths>;
type Subscriber = {
  element: SVGSVGElement;
  visible: boolean;
  update: (paths: HandPaths, poseIndex: number, animating: boolean) => void;
};

const initialPaths = buildHandPaths(XIN_CHAO_KEYFRAMES[XIN_CHAO_STATIC_POSE_INDEX]);
const subscribers = new Set<Subscriber>();
const FRAME_INTERVAL_MS = 42; // ~24fps keeps 24-keyframe skeleton smooth while cutting SVG repaint cost >60%.
const STARTUP_DEFER_MS = 500;
let sharedFrameId = 0;
let sharedStartedAt = 0;
let lastRenderAt = 0;
let startupReady = false;
let startupTimer = 0;
let startupIdleId = 0;
let motionQuery: MediaQueryList | null = null;
let visibilityObserver: IntersectionObserver | null = null;

function isMotionPaused() {
  if (typeof document === "undefined") return true;
  if (document.hidden) return true;
  const pauseInput = document.querySelector<HTMLInputElement>(".motion-strip-pause input");
  return Boolean(pauseInput?.checked);
}

function stopLoop() {
  if (sharedFrameId) {
    cancelAnimationFrame(sharedFrameId);
    sharedFrameId = 0;
  }
}

function syncSharedLoop() {
  const reduced = (motionQuery?.matches ?? false) || isMotionReduced();
  if (reduced) {
    stopLoop();
    for (const sub of subscribers) {
      sub.update(initialPaths, XIN_CHAO_STATIC_POSE_INDEX, false);
    }
    return;
  }

  if (!startupReady || isMotionPaused()) {
    stopLoop();
    return;
  }

  let anyVisible = false;
  for (const sub of subscribers) {
    if (sub.visible) {
      anyVisible = true;
      break;
    }
  }

  if (!anyVisible) {
    stopLoop();
    return;
  }

  if (!sharedFrameId) {
    if (!sharedStartedAt) sharedStartedAt = performance.now();
    lastRenderAt = 0;
    const tick = (now: number) => {
      if (motionQuery?.matches || isMotionReduced() || isMotionPaused()) {
        sharedFrameId = 0;
        return;
      }
      if (!lastRenderAt || now - lastRenderAt >= FRAME_INTERVAL_MS) {
        lastRenderAt = now;
        const progress = ((now - sharedStartedAt) % XIN_CHAO_LOOP_MS) / XIN_CHAO_LOOP_MS;
        const poseIndex = Math.floor(progress * XIN_CHAO_KEYFRAMES.length) % XIN_CHAO_KEYFRAMES.length;
        const paths = buildHandPaths(interpolateXinChaoPose(progress));
        let stillVisible = false;
        for (const sub of subscribers) {
          if (!sub.visible) continue;
          stillVisible = true;
          sub.update(paths, poseIndex, true);
        }
        if (!stillVisible) {
          sharedFrameId = 0;
          return;
        }
      }
      sharedFrameId = requestAnimationFrame(tick);
    };
    sharedFrameId = requestAnimationFrame(tick);
  }
}

function scheduleStartup() {
  if (startupReady || startupTimer || startupIdleId) return;
  const begin = () => {
    startupTimer = 0;
    startupIdleId = 0;
    startupReady = true;
    syncSharedLoop();
  };
  if (typeof window.requestIdleCallback === "function") {
    startupIdleId = window.requestIdleCallback(begin, { timeout: STARTUP_DEFER_MS });
  } else {
    startupTimer = window.setTimeout(begin, STARTUP_DEFER_MS);
  }
}

function handlePauseInputChange(event: Event) {
  if (event.target instanceof HTMLInputElement && event.target.closest(".motion-strip-pause")) {
    syncSharedLoop();
  }
}

function registerSubscriber(sub: Subscriber): () => void {
  if (!motionQuery) {
    motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    motionQuery.addEventListener("change", syncSharedLoop);
    window.addEventListener(DISPLAY_PREFS_EVENT, syncSharedLoop);
    document.addEventListener("visibilitychange", syncSharedLoop);
    document.addEventListener("change", handlePauseInputChange);
  }
  if (!visibilityObserver && "IntersectionObserver" in window) {
    visibilityObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        for (const candidate of subscribers) {
          if (candidate.element === entry.target) {
            candidate.visible = entry.isIntersecting;
          }
        }
      }
      syncSharedLoop();
    }, { threshold: 0.01 });
  }

  subscribers.add(sub);
  if (visibilityObserver) {
    visibilityObserver.observe(sub.element);
  } else {
    sub.visible = true;
  }
  if (motionQuery.matches) {
    syncSharedLoop();
  } else {
    scheduleStartup();
    syncSharedLoop();
  }

  return () => {
    visibilityObserver?.unobserve(sub.element);
    subscribers.delete(sub);
    if (subscribers.size === 0) {
      stopLoop();
      if (startupTimer) {
        window.clearTimeout(startupTimer);
        startupTimer = 0;
      }
      if (startupIdleId && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(startupIdleId);
        startupIdleId = 0;
      }
      startupReady = false;
      sharedStartedAt = 0;
      lastRenderAt = 0;
      if (motionQuery) {
        motionQuery.removeEventListener("change", syncSharedLoop);
        window.removeEventListener(DISPLAY_PREFS_EVENT, syncSharedLoop);
        document.removeEventListener("visibilitychange", syncSharedLoop);
        document.removeEventListener("change", handlePauseInputChange);
        motionQuery = null;
      }
      visibilityObserver?.disconnect();
      visibilityObserver = null;
    } else {
      syncSharedLoop();
    }
  };
}

export function SignSimulationSvg({
  className = "hand-demo",
  titleId,
  svgTitle = "Sơ đồ khuôn mặt và bàn tay 21 khớp minh họa chuyển động đưa tay lên trán rồi hướng ra ngoài cho “Xin chào”",
  viewBox = "0 0 360 270",
}: {
  className?: string;
  titleId?: string;
  svgTitle?: string;
  viewBox?: string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const landmarksRef = useRef<SVGGElement>(null);
  const palmRef = useRef<SVGPathElement>(null);
  const bonesRef = useRef<SVGPathElement>(null);
  const jointsRef = useRef<SVGPathElement>(null);
  const tipsRef = useRef<SVGPathElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    return registerSubscriber({
      element: svg,
      visible: false,
      update(paths, poseIndex, animating) {
        palmRef.current?.setAttribute("d", paths.palm);
        bonesRef.current?.setAttribute("d", paths.bones);
        jointsRef.current?.setAttribute("d", paths.joints);
        tipsRef.current?.setAttribute("d", paths.tips);
        const group = landmarksRef.current;
        if (group) {
          group.dataset.poseIndex = String(poseIndex);
          group.dataset.animating = String(animating);
        }
      },
    });
  }, []);

  const { head, earsPath, neckPath, shouldersPath, browsPath, eyes, nosePath, mouthPath, foreheadTarget, motionGuidePath, motionArrowPath } = XIN_CHAO_FACE;

  return (
    <svg
      ref={svgRef}
      className={className}
      width={360}
      height={270}
      viewBox={viewBox}
      role={titleId ? "img" : undefined}
      aria-labelledby={titleId}
      aria-hidden={titleId ? undefined : "true"}
    >
      <title id={titleId}>{svgTitle}</title>
      <g className="hand-face">
        <path className="hand-face-shoulders" d={shouldersPath} />
        <path className="hand-face-neck" d={neckPath} />
        <path className="hand-face-ears" d={earsPath} />
        <ellipse className="hand-face-head" cx={head.cx} cy={head.cy} rx={head.rx} ry={head.ry} />
        <path className="hand-face-brows" d={browsPath} />
        {eyes.map((eye) => (
          <circle className="hand-face-eye" key={eye.cx} cx={eye.cx} cy={eye.cy} r={eye.r} />
        ))}
        <path className="hand-face-nose" d={nosePath} />
        <path className="hand-face-mouth" d={mouthPath} />
        <circle className="hand-forehead-target" cx={foreheadTarget[0]} cy={foreheadTarget[1]} r={5.5} />
      </g>
      <path className="hand-motion-guide" d={motionGuidePath} />
      <path className="hand-motion-arrow" d={motionArrowPath} />
      <g
        ref={landmarksRef}
        className="hand-landmarks"
        data-pose-index={String(XIN_CHAO_STATIC_POSE_INDEX)}
        data-animating="false"
      >
        <path ref={palmRef} className="hand-palm" d={initialPaths.palm} />
        <path ref={bonesRef} className="hand-bones" d={initialPaths.bones} />
        <path ref={jointsRef} className="hand-joints" d={initialPaths.joints} />
        <path ref={tipsRef} className="hand-tips" d={initialPaths.tips} />
      </g>
    </svg>
  );
}

export function HandDemo({
  caption = "Mô phỏng 21 khớp bàn tay",
  badge = "Minh họa",
  svgTitle,
}: {
  caption?: string;
  badge?: string;
  svgTitle?: string;
} = {}) {
  return <section className="demo-frame" aria-labelledby="demo-word">
    <div className="demo-heading">
      <div className="demo-heading-top">
        <p><span aria-hidden="true" /> {caption}</p>
        <span className="stage-demo-pill">{badge}</span>
      </div>
      <h2 id="demo-word" lang="vi">Xin chào</h2>
    </div>
    <SignSimulationSvg className="hand-demo" titleId="hand-demo-title" svgTitle={svgTitle} />
  </section>;
}
