import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function animateLanding() {
  const hero = document.querySelector<HTMLElement>(".hero");
  const root = hero?.closest("main");
  const header = document.querySelector(".site-header");
  const demo = hero?.querySelector(".demo-frame");
  const slot = hero?.querySelector(".demo-slot");
  const story = root?.querySelector(".story");
  if (!hero || !root || !header || !demo || !slot || !story) return;

  gsap.registerPlugin(ScrollTrigger);
  const countText = new Map<HTMLElement, string>();
  const steps = Array.from(story.querySelectorAll(".steps article"));
  let demoStage = 0;
  function showDemoStage(stage: number) {
    if (stage === demoStage) return;
    demoStage = stage;
    demo?.dispatchEvent(new CustomEvent("signvoice:demo-stage", { detail: stage }));
  }
  function highlightStep(stage: number) {
    steps.forEach((step, index) => { step.toggleAttribute("data-active", stage === index); });
  }

  const context = gsap.context(() => {
    gsap.timeline({ scrollTrigger: { trigger: hero, start: 0, end: "bottom top", scrub: true } })
      .to(".hero-grid", { x: 94, y: 175, ease: "none" }, 0)
      .to(".hero-glow", { xPercent: -16, yPercent: 15, scale: 1.25, ease: "none" }, 0)
      .to(".hero-trail", { rotation: 19, x: -32, y: -134, ease: "none" }, 0);

    gsap.timeline({
      scrollTrigger: {
        trigger: slot,
        start: () => Math.max(0, slot.getBoundingClientRect().top + window.scrollY - window.innerHeight * .38),
        end: () => `+=${Math.max(260, window.innerHeight * .49)}`, scrub: true,
        onUpdate: ({ progress }) => showDemoStage(Math.min(2, Math.floor(progress * 3))),
      },
    })
      .to(".hand-scroll", { x: -37, y: 3, rotation: -24, duration: 1, ease: "none" })
      .to(".hand-scroll", { x: 33, y: -32, rotation: 9, scale: .87, duration: 1, ease: "none" })
      .to(".hand-scroll", { x: 46, y: -11, rotation: 29, scale: .91, duration: 1, ease: "none" });

    gsap.fromTo(".motion-strip-track", { xPercent: -5 }, {
      xPercent: -43, ease: "none",
      scrollTrigger: { trigger: ".motion-strip", start: "top bottom", end: "bottom top", scrub: true },
    });

    const storyLayout = gsap.matchMedia();
    storyLayout.add("(min-width: 920px) and (min-height: 630px)", () => {
      ScrollTrigger.create({
        trigger: story, start: "top 42%", end: "bottom 62%",
        onUpdate: ({ progress }) => highlightStep(Math.min(2, Math.floor(progress * 3))),
      });
      return () => highlightStep(-1);
    });
    storyLayout.add("(max-width: 919px), (max-height: 629px)", () => {
      steps.forEach((step, index) => {
        ScrollTrigger.create({ trigger: step, start: "top 78%", end: "bottom 46%",
          onEnter: () => highlightStep(index), onEnterBack: () => highlightStep(index) });
      });
      return () => highlightStep(-1);
    });

    ScrollTrigger.create({ start: 96, end: "max", toggleClass: { targets: header, className: "is-condensed" } });
    gsap.to(".reading-progress", { scaleX: 1, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: true } });

    if (!CSS.supports("animation-timeline: view()")) {
      const items = Array.from(root.querySelectorAll("[data-reveal] :is(.section-head, .feature, .entry, .faq)"))
        .filter(item => item.getBoundingClientRect().top > window.innerHeight);
      for (const item of items) {
        gsap.from(item, {
          opacity: .12, y: 64, duration: .63, ease: "power3.out",
          scrollTrigger: { trigger: item, start: "top 92%", once: true },
        });
      }
    }

    for (const node of root.querySelectorAll<HTMLElement>("[data-count]")) {
      const finalText = node.textContent ?? "";
      const value = Number(node.dataset.count);
      const counter = { value: 0 };
      countText.set(node, finalText);
      gsap.to(counter, {
        value, duration: .85, ease: "power2.out", snap: { value: 1 },
        scrollTrigger: { trigger: node, start: "top 96%", once: true },
        onUpdate: () => { node.textContent = counter.value.toLocaleString("vi"); },
        onComplete: () => { node.textContent = finalText; },
      });
    }
  }, root);
  return () => {
    context.revert();
    header.classList.remove("is-condensed");
    showDemoStage(0);
    highlightStep(-1);
    for (const [node, finalText] of countText) node.textContent = finalText;
  };
}
