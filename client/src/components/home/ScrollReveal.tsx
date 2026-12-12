"use client";

import { useEffect, useRef, type ReactNode } from "react";

const revealGroups = [
  { selector: "#features > div > div:first-child", effect: "feature-heading" },
  { selector: "#features article", effect: "feature-card" },
  { selector: "#workspace-preview > div > div:first-child", effect: "rise" },
  { selector: "#workspace-preview > div > div:nth-child(2)", effect: "zoom" },
  { selector: "#workspace-preview > div > div:nth-child(3)", effect: "rise" },
  { selector: "#how-it-works > div > div:first-child", effect: "rise" },
  { selector: "#how-it-works article > div", effect: "step" },
  { selector: "#pricing > div > div:first-child", effect: "rise" },
  { selector: ".landing-pricing-card", effect: "card" },
  { selector: "#about > div", effect: "rise" },
];

export default function ScrollReveal({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const elements = revealGroups.flatMap(({ selector, effect }) =>
      Array.from(root.querySelectorAll<HTMLElement>(selector)).map((element, index) => ({ element, effect, index })),
    );

    if (!("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        entry.target.classList.toggle("is-scroll-visible", entry.isIntersecting);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -10% 0px" });

    elements.forEach(({ element, effect, index }) => {
      const stepIndex = Math.floor(index / 2);
      const firstSide = stepIndex % 2 === 0 ? "from-left" : "from-right";
      const secondSide = firstSide === "from-left" ? "from-right" : "from-left";
      const stepEffect = index % 2 === 0 ? firstSide : secondSide;
      element.dataset.scrollEffect = effect === "step" ? stepEffect : effect;
      const delay = effect === "feature-card"
        ? 250 + index * 120
        : (effect === "step" ? index % 2 : index) * 140;
      element.style.setProperty("--scroll-reveal-delay", `${Math.min(delay, 850)}ms`);
      element.classList.add("scroll-reveal");
      observer.observe(element);
    });

    return () => observer.disconnect();
  }, []);

  return <div ref={rootRef} className="contents">{children}</div>;
}
