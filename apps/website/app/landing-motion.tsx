"use client";

import { useEffect } from "react";

export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".hero")?.closest("main");
    if (!root || !("IntersectionObserver" in window)) return;
    const motion = matchMedia("(prefers-reduced-motion: no-preference)");
    const items = root.querySelectorAll<HTMLElement>("[data-reveal], [data-reveal-group] > *, .sample-entries .entry");
    let disposed = false;
    let stopCounters: (() => void) | undefined;
    const reveals = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.add("reveal-enter");
        reveals.unobserve(target);
      }
    }, { threshold: .06 });
    for (const item of items) reveals.observe(item);

    const counters = new IntersectionObserver(entries => {
      if (!motion.matches || !entries.some(entry => entry.isIntersecting)) return;
      counters.disconnect();
      void import("./landing-animation").then(({ animateCounters }) => {
        if (!disposed) stopCounters = animateCounters(root);
      }).catch(() => {
        // The server already rendered the final values.
      });
    });
    const proof = root.querySelector(".proof");
    function watchCounters() {
      if (proof && motion.matches) counters.observe(proof);
    }
    window.addEventListener("scroll", watchCounters, { once: true, passive: true });

    return () => {
      disposed = true;
      window.removeEventListener("scroll", watchCounters);
      reveals.disconnect();
      counters.disconnect();
      stopCounters?.();
    };
  }, []);
  return null;
}
