"use client";

import { useEffect } from "react";
import { animateCounters } from "./landing-animation";

export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".hero")?.closest("main");
    if (!root || !("IntersectionObserver" in window)) return;
    const motion = matchMedia("(prefers-reduced-motion: no-preference)");
    if (!motion.matches) return;
    const items = root.querySelectorAll<HTMLElement>("[data-reveal], [data-reveal-group] > *, .sample-entries .entry");
    let stopCounters: (() => void) | undefined;
    const reveals = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.add("reveal-enter");
        reveals.unobserve(target);
      }
    }, { threshold: .06 });
    const counters = new IntersectionObserver(entries => {
      if (!motion.matches || !entries.some(entry => entry.isIntersecting)) return;
      counters.disconnect();
      stopCounters = animateCounters(root);
    }, { threshold: .15 });
    const proof = root.querySelector(".proof");
    const setup = () => {
      for (const item of items) reveals.observe(item);
      if (proof && motion.matches) counters.observe(proof);
    };
    let idleId = 0;
    let timer = 0;
    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(setup, { timeout: 350 });
    } else {
      timer = window.setTimeout(setup, 80);
    }

    return () => {
      if (idleId && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idleId);
      if (timer) window.clearTimeout(timer);
      reveals.disconnect();
      counters.disconnect();
      stopCounters?.();
    };
  }, []);
  return null;
}
