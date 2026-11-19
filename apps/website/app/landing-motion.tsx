"use client";

import { useEffect } from "react";

export function LandingMotion() {
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: no-preference)");
    let generation = 0;
    let started = false;
    let stop: (() => void) | undefined;
    let cancelIdle: (() => void) | undefined;

    function start() {
      if (started || !motion.matches) return;
      started = true;
      const scheduled = generation;
      void import("./landing-animation").then(({ animateLanding }) => {
        if (scheduled === generation && motion.matches) stop = animateLanding();
      }).catch(() => {
        // SSR content and controls stay usable if motion cannot load.
      });
    }

    function reset() {
      generation++;
      cancelIdle?.();
      stop?.();
      stop = undefined;
      started = false;
      if (!motion.matches) return;
      if (typeof window.requestIdleCallback === "function") {
        const id = window.requestIdleCallback(start, { timeout: 900 });
        cancelIdle = () => window.cancelIdleCallback(id);
      } else {
        const id = window.setTimeout(start, 180);
        cancelIdle = () => window.clearTimeout(id);
      }
    }

    reset();
    window.addEventListener("scroll", start, { passive: true });
    motion.addEventListener("change", reset);
    return () => {
      generation++;
      cancelIdle?.();
      window.removeEventListener("scroll", start);
      motion.removeEventListener("change", reset);
      stop?.();
    };
  }, []);
  return null;
}
