import { isMotionReduced } from "../lib/display-prefs";

export function animateCounters(root: HTMLElement) {
  if (isMotionReduced() || !matchMedia("(prefers-reduced-motion: no-preference)").matches) return () => {};
  const counters = Array.from(root.querySelectorAll<HTMLElement>("[data-count]"))
    .map((node) => ({ node, target: Number(node.dataset.count), original: node.textContent ?? "", last: "" }))
    .filter(({ target }) => Number.isFinite(target) && target > 0);
  if (!counters.length) return () => {};

  const duration = 650;
  let frame = 0;
  const start = performance.now();

  const tick = (now: number) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - progress) ** 2;
    for (const item of counters) {
      const next = Math.round(item.target * (0.8 + 0.2 * eased)).toLocaleString("vi-VN");
      if (next !== item.last) {
        item.last = next;
        item.node.textContent = next;
      }
    }
    if (progress < 1) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    for (const { node, original } of counters) node.textContent = original;
  };
}
