import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function animateCounters(root: HTMLElement) {
  gsap.registerPlugin(ScrollTrigger);
  const media = gsap.matchMedia();
  media.add("(prefers-reduced-motion: no-preference)", () => {
    const counters = Array.from(root.querySelectorAll<HTMLElement>("[data-count]"));
    const originals = counters.map(node => node.textContent ?? "");
    for (const node of counters) {
      const value = Number(node.dataset.count);
      const counter = { value: Math.round(value * .8) };
      gsap.to(counter, {
        value, duration: .65, ease: "power2.out", snap: { value: 1 },
        scrollTrigger: { trigger: node, start: "top 96%", once: true },
        onUpdate: () => { node.textContent = counter.value.toLocaleString("vi"); },
      });
    }
    return () => counters.forEach((node, index) => { node.textContent = originals[index]; });
  }, root);
  return () => media.revert();
}
