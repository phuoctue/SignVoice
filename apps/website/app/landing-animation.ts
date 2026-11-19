import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function animateLanding() {
  const hero = document.querySelector<HTMLElement>(".hero");
  const root = hero?.closest("main");
  const header = document.querySelector(".site-header");
  const demo = hero?.querySelector(".demo-frame");
  const story = root?.querySelector(".story");
  if (!hero || !root || !header || !demo || !story) return;

  gsap.registerPlugin(ScrollTrigger);
  const countText = new Map<HTMLElement, string>();
  const steps = Array.from(story.querySelectorAll(".steps article"));
  let demoStage = -1;
  function showDemoStage(stage: number) {
    if (stage === demoStage) return;
    demoStage = stage;
    demo?.dispatchEvent(new CustomEvent("signvoice:demo-stage", { detail: stage }));
  }
  function highlightStep(stage: number) {
    steps.forEach((step, index) => { step.toggleAttribute("data-active", stage === index); });
  }

  const context = gsap.context(() => {
    gsap.timeline({ scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true } })
      .to(".hero-grid", { y: 125, ease: "none" }, 0)
      .to(".hero-glow", { xPercent: -9, yPercent: 15, scale: 1.19, ease: "none" }, 0)
      .to(".hero-trail", { rotation: 12, y: -76, ease: "none" }, 0);

    gsap.timeline({
      scrollTrigger: {
        trigger: demo,
        start: () => Math.max(0, demo.getBoundingClientRect().top + window.scrollY - window.innerHeight * .55),
        end: () => `+=${window.innerHeight * .39}`, scrub: true,
        onUpdate: ({ progress }) => showDemoStage(Math.min(2, Math.floor(progress * 3))),
      },
    })
      .to(".hand-scroll", { x: -18, rotation: -17, duration: 1, ease: "none" })
      .to(".hand-scroll", { x: 19, y: -19, rotation: 13, scale: .89, duration: 1, ease: "none" })
      .to(".hand-scroll", { x: 28, y: 0, rotation: 22, scale: .97, duration: 1, ease: "none" });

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

    for (const section of root.querySelectorAll("[data-reveal]")) {
      const items = section.querySelectorAll(".section-head, .feature, .entry, .faq");
      for (const item of items) {
        if (item.getBoundingClientRect().top <= window.innerHeight) continue;
        gsap.from(item, {
          y: 42, duration: .7, ease: "power3.out",
          scrollTrigger: { trigger: item, start: "top 91%", once: true },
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
    showDemoStage(0);
    highlightStep(-1);
    for (const [node, finalText] of countText) node.textContent = finalText;
  };
}
