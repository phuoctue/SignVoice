"use client";

import { useEffect } from "react";
import { DISPLAY_PREFS_EVENT, isMotionReduced } from "../lib/display-prefs";
import { animateCounters } from "./landing-animation";

export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".hero")?.closest("main");
    if (!root || !("IntersectionObserver" in window)) return;
    const motion = matchMedia("(prefers-reduced-motion: no-preference)");
    const canAnimate = () => motion.matches && !isMotionReduced();
    if (!canAnimate()) return;

    const items = root.querySelectorAll<HTMLElement>("[data-reveal], [data-reveal-group] > *, .sample-entries .entry");
    const images = Array.from(root.querySelectorAll<HTMLImageElement>("img"));
    const revealTimers = new Set<number>();
    let stopCounters: (() => void) | undefined;

    const showImage = (img: HTMLImageElement) => {
      if (img.dataset.reveal !== "waiting") return;
      img.dataset.reveal = "shown";
    };

    const showAllImages = () => {
      for (const img of images) {
        if (img.dataset.reveal === "waiting") img.dataset.reveal = "shown";
      }
    };

    const reveals = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.add("reveal-enter");
        reveals.unobserve(target);
      }
    }, { threshold: 0.06 });

    const imageObserver = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting || !(target instanceof HTMLImageElement)) continue;
        imageObserver.unobserve(target);
        if (target.complete) {
          showImage(target);
        } else {
          const revealNow = () => showImage(target);
          target.addEventListener("load", revealNow, { once: true });
          target.addEventListener("error", revealNow, { once: true });
          const fallbackId = window.setTimeout(() => {
            revealTimers.delete(fallbackId);
            revealNow();
          }, 900);
          revealTimers.add(fallbackId);
        }
      }
    }, { threshold: 0.08, rootMargin: "0px 0px -24px 0px" });

    const counters = new IntersectionObserver((entries) => {
      if (!canAnimate() || !entries.some((entry) => entry.isIntersecting)) return;
      counters.disconnect();
      stopCounters = animateCounters(root);
    }, { threshold: 0.15 });

    const proof = root.querySelector(".proof");
    const setup = () => {
      if (!canAnimate()) return;
      for (const item of items) reveals.observe(item);
      for (const img of images) {
        if (img.dataset.reveal === "shown") continue;
        img.dataset.reveal = "waiting";
        imageObserver.observe(img);
      }
      if (proof) counters.observe(proof);
    };

    const onMotionChange = () => {
      if (!canAnimate()) {
        reveals.disconnect();
        imageObserver.disconnect();
        counters.disconnect();
        stopCounters?.();
        showAllImages();
      }
    };

    window.addEventListener(DISPLAY_PREFS_EVENT, onMotionChange);
    motion.addEventListener("change", onMotionChange);

    let idleId = 0;
    let timer = 0;
    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(setup, { timeout: 350 });
    } else {
      timer = window.setTimeout(setup, 80);
    }

    return () => {
      window.removeEventListener(DISPLAY_PREFS_EVENT, onMotionChange);
      motion.removeEventListener("change", onMotionChange);
      if (idleId && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idleId);
      if (timer) window.clearTimeout(timer);
      for (const id of revealTimers) window.clearTimeout(id);
      revealTimers.clear();
      reveals.disconnect();
      imageObserver.disconnect();
      counters.disconnect();
      stopCounters?.();
    };
  }, []);
  return null;
}
