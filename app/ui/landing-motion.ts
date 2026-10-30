"use client";
import { useEffect, type RefObject } from "react";

export function useLandingMotion(root: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const page = root.current;
    if (!page) return;
    document.documentElement.classList.add("ranna-landing");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const animations = new Set<Animation>();
    const cards = [...page.querySelectorAll<HTMLElement>(".rnp-story-step")];
    const story = page.querySelector<HTMLElement>(".rnp-scroll-story");
    const marker = page.querySelector<HTMLElement>(".rnp-story-count");
    const hero = page.querySelector<HTMLElement>(".rnp-hero-art");
    const header = page.querySelector<HTMLElement>(".rnp-header");
    const progress = page.querySelector<HTMLElement>(".rnp-scroll-progress");
    let frame = 0, anchorFrame = 0;
    const cancelAnchor = () => { cancelAnimationFrame(anchorFrame); anchorFrame = 0; };
    const paint = () => {
      frame = 0;
      header?.toggleAttribute("data-scrolled", scrollY > 40);
      const distance = document.documentElement.scrollHeight - innerHeight;
      if (progress) progress.style.transform = `scaleX(${distance > 0 ? Math.max(0, Math.min(1, scrollY / distance)) : 0})`;
      if (hero) hero.style.setProperty("--hero-drift", motion.matches ? "0px" : `${Math.min(scrollY * .12, 90)}px`);
      if (story && cards.length) {
        let closest = 0, nearest = Infinity;
        cards.forEach((card, index) => {
          const rect = card.getBoundingClientRect();
          const gap = Math.abs(rect.top + rect.height / 2 - innerHeight * .5);
          if (gap < nearest) { nearest = gap; closest = index; }
        });
        cards.forEach((card, index) => card.dataset.active = String(index === closest));
        if (marker) marker.textContent = cards[closest].dataset.stepLabel || "01";
        const bounds = story.getBoundingClientRect();
        story.style.setProperty("--story-progress", String(Math.max(0, Math.min(1, (innerHeight * .6 - bounds.top) / Math.max(1, bounds.height - innerHeight * .4)))));
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
    const observer = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        if (!motion.matches && "animate" in entry.target) {
          const siblings = [...(entry.target.parentElement?.children || [])];
          const delay = Math.min(siblings.indexOf(entry.target), 3) * 65;
          const animation = entry.target.animate([{ opacity: 0, transform: "translateY(32px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: 720, delay, easing: "cubic-bezier(.16,1,.3,1)" });
          animations.add(animation); animation.onfinish = () => animations.delete(animation);
        }
        observer?.unobserve(entry.target);
      }
    }, { threshold: .08 }) : null;
    page.querySelectorAll(".rnp-section > h2,.rnp-grid article,.rnp-demo,.pricing-card,.rnp-footer-columns>*,.rnp-footer-lead").forEach(element => observer?.observe(element));
    // Only same-page anchor clicks are eased. Wheel/touch scrolling stays native.
    const anchor = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href^='#']");
      if (!link || link.target || link.hasAttribute("download")) return;
      const href = link.getAttribute("href");
      const target = href && document.getElementById(href.slice(1));
      if (!target) return;
      event.preventDefault(); cancelAnchor();
      const start = scrollY;
      const top = Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, target.getBoundingClientRect().top + start - (header?.offsetHeight || 0) - 24));
      const finish = () => {
        anchorFrame = 0;
        if (location.hash !== href) history.pushState(null, "", href);
        if (!target.hasAttribute("tabindex")) { target.setAttribute("tabindex", "-1"); target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true }); }
        target.focus({ preventScroll: true });
      };
      if (motion.matches) { window.scrollTo({ top, behavior: "instant" }); finish(); return; }
      const began = performance.now(), duration = Math.min(1250, 650 + Math.abs(top - start) * .09);
      const tick = (now: number) => {
        const fraction = Math.min(1, (now - began) / duration);
        const eased = fraction < .5 ? 4 * fraction ** 3 : 1 - (-2 * fraction + 2) ** 3 / 2;
        window.scrollTo({ top: start + (top - start) * eased, behavior: "instant" });
        if (fraction < 1) anchorFrame = requestAnimationFrame(tick); else finish();
      };
      anchorFrame = requestAnimationFrame(tick);
    };
    const key = (event: KeyboardEvent) => { if (["Escape", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) cancelAnchor(); };
    const reduce = () => { cancelAnchor(); if (motion.matches) { animations.forEach(animation => animation.cancel()); animations.clear(); } schedule(); };
    page.addEventListener("click", anchor);
    window.addEventListener("scroll", schedule, { passive: true }); window.addEventListener("resize", schedule);
    window.addEventListener("wheel", cancelAnchor, { passive: true }); window.addEventListener("touchstart", cancelAnchor, { passive: true }); window.addEventListener("keydown", key);
    motion.addEventListener("change", reduce); schedule();
    return () => {
      cancelAnimationFrame(frame); cancelAnchor(); observer?.disconnect(); animations.forEach(animation => animation.cancel());
      page.removeEventListener("click", anchor); window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule);
      window.removeEventListener("wheel", cancelAnchor); window.removeEventListener("touchstart", cancelAnchor); window.removeEventListener("keydown", key); motion.removeEventListener("change", reduce);
      document.documentElement.classList.remove("ranna-landing");
    };
  }, [root]);
}
