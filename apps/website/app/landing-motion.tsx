"use client";

import { useEffect } from "react";

export function LandingMotion() {
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: no-preference)");
    let timer = 0;
    let idle = 0;
    let generation = 0;
    let stop: (() => void) | undefined;

    function reset() {
      generation++;
      window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback(idle);
      idle = 0;
      stop?.();
      stop = undefined;
      if (!motion.matches || document.readyState !== "complete") return;

      const scheduled = generation;
      async function start() {
        try {
          const { animateLanding } = await import("./landing-animation");
          if (scheduled === generation && motion.matches) stop = animateLanding();
        } catch {
          // SSR content and controls stay usable if motion cannot load.
        }
      }
      timer = window.setTimeout(() => {
        if ("requestIdleCallback" in window) idle = window.requestIdleCallback(() => { void start(); });
        else void start();
      }, 500);
    }

    reset();
    window.addEventListener("load", reset);
    motion.addEventListener("change", reset);
    return () => {
      generation++;
      window.removeEventListener("load", reset);
      motion.removeEventListener("change", reset);
      window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback(idle);
      stop?.();
    };
  }, []);
  return null;
}
