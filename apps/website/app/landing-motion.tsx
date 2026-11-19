"use client";

import { useEffect } from "react";

export function LandingMotion() {
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: no-preference)");
    let generation = 0;
    let started = false;
    let stop: (() => void) | undefined;

    function start() {
      if (started || !motion.matches || !window.scrollY || document.readyState !== "complete") return;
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
      stop?.();
      stop = undefined;
      started = false;
      start();
    }

    start();
    window.addEventListener("load", start);
    window.addEventListener("scroll", start, { passive: true });
    motion.addEventListener("change", reset);
    return () => {
      generation++;
      window.removeEventListener("load", start);
      window.removeEventListener("scroll", start);
      motion.removeEventListener("change", reset);
      stop?.();
    };
  }, []);
  return null;
}
