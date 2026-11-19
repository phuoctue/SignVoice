import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function animateLanding() {
  const hero = document.querySelector<HTMLElement>(".hero");
  const root = hero?.closest("main");
  const header = document.querySelector(".site-header");
  if (!hero || !root || !header) return;

  gsap.registerPlugin(ScrollTrigger);
  const countText = new Map<HTMLElement, string>();
  const context = gsap.context(() => {
    if (hero.getBoundingClientRect().top > -40) {
      gsap.from(".hero-line > span", { yPercent: 37, duration: .68, ease: "power3.out", stagger: .1 });
    }

    gsap.timeline({ scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true } })
      .to(".hero-grid", { y: 100, ease: "none" }, 0)
      .to(".device", { y: -22, ease: "none" }, 0)
      .to(".demo-frame", { y: 26, ease: "none" }, 0)
      .to(".hero-trail", { rotation: 8, y: -46, ease: "none" }, 0)
      .to(".hero-trail path", { strokeDashoffset: -112, ease: "none" }, 0);

    ScrollTrigger.create({ start: 96, end: "max", toggleClass: { targets: header, className: "is-condensed" } });

    for (const section of root.querySelectorAll("[data-reveal]")) {
      const items = section.querySelectorAll(".section-head, .steps article, .feature, .entry, .faq");
      if (section.getBoundingClientRect().top > window.innerHeight) {
        gsap.from(items, {
          y: 26, duration: .55, ease: "power2.out", stagger: .075,
          scrollTrigger: { trigger: section, start: "top 96%", once: true },
        });
      }
    }

    for (const node of root.querySelectorAll<HTMLElement>("[data-count]")) {
      const finalText = node.textContent ?? "";
      const value = Number(node.dataset.count);
      const counter = { value: 0 };
      countText.set(node, finalText);
      gsap.to(counter, {
        value, duration: .65, ease: "power2.out", snap: { value: 1 },
        scrollTrigger: { trigger: node, start: "top 96%", once: true },
        onUpdate: () => { node.textContent = counter.value.toLocaleString("vi"); },
        onComplete: () => { node.textContent = finalText; },
      });
    }
  }, root);
  return () => {
    context.revert();
    header.classList.remove("is-condensed");
    for (const [node, finalText] of countText) node.textContent = finalText;
  };
}
