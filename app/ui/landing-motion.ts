"use client";
import { useEffect, type RefObject } from "react";

export function useLandingMotion(root: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const page = root.current;
    if (!page) return;
    document.documentElement.classList.add("ranna-landing");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const story = page.querySelector<HTMLElement>(".rnp-journey");
    const stage = page.querySelector<HTMLElement>(".rnp-scene-stage");
    const panels = [...page.querySelectorAll<HTMLElement>(".rnp-scene")];
    const chapterLinks = [...page.querySelectorAll<HTMLElement>("[data-scene-target]")];
    const tall = matchMedia("(min-height: 680px)");
    let storyTop = 0, travel = 1, pinned = false, previous = -1, active = -1, headerHeight = 0;
    const clamp = (value: number) => Math.max(0, Math.min(1, value));
    const smooth = (value: number) => { const n = clamp(value); return n * n * (3 - 2 * n); };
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
      if (story && pinned) {
        const position = clamp((scrollY - storyTop + (header?.offsetHeight || 0)) / travel);
        if (Math.abs(position - previous) < .00001) return;
        previous = position;
        const scaled = position * panels.length;
        const selected = Math.min(panels.length - 1, Math.floor(scaled + .09));
        story.style.setProperty("--journey-progress", String(position));
        panels.forEach((panel, index) => {
          const enter = index === 0 ? 1 : smooth((scaled - index + .18) / .18);
          const leave = index === panels.length - 1 ? 0 : smooth((scaled - index - .82) / .18);
          const visibility = enter * (1 - leave);
          panel.style.opacity = visibility > 0 ? "1" : "0";
          // Adjacent panels share the same edge; text never crossfades over other text.
          panel.style.transform = `translate3d(0,${((1-enter)-leave)*100}%,0)`;
          panel.style.setProperty("--scene-progress", String(clamp((scaled - index) / .7)));
          if (selected !== active) { panel.setAttribute("aria-hidden", String(index !== selected)); panel.inert = index !== selected; }
        });
        if (selected !== active) chapterLinks.forEach((link, index) => { if (index === selected) link.setAttribute("aria-current", "step"); else link.removeAttribute("aria-current"); });
        active = selected;
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
    const measure = () => {
      // A viewport change invalidates the destination of any in-flight anchor scroll.
      cancelAnchor();
      const wasPinned = pinned, oldProgress = previous, oldTop = storyTop, oldTravel = travel, oldHeader = headerHeight;
      const wasReadingPin = wasPinned && oldProgress > 0 && oldProgress < 1;
      let readingChapter = active;
      // Capture the natural-flow chapter before pinning changes its document position.
      if (!wasPinned && story) {
        const bounds = story.getBoundingClientRect();
        readingChapter = -1;
        if (bounds.top < innerHeight * .6 && bounds.bottom > (header?.offsetHeight || 0)) {
          let nearest = Infinity;
          panels.forEach((panel, index) => {
            const rect = panel.getBoundingClientRect();
            if (rect.bottom <= (header?.offsetHeight || 0) || rect.top >= innerHeight) return;
            const gap = Math.abs(rect.top + rect.height / 2 - innerHeight * .5);
            if (gap < nearest) { nearest = gap; readingChapter = index; }
          });
        }
      }
      headerHeight = header?.offsetHeight || 0;
      page.style.setProperty("--rnp-header-height", `${headerHeight}px`);
      const available = document.documentElement.clientHeight - headerHeight - 120;
      const fits = panels.every(panel => (panel.querySelector<HTMLElement>(".rnp-scene-inner")?.scrollHeight || 0) <= available);
      pinned = Boolean(story && stage && tall.matches && !motion.matches && fits);
      if (story) {
        if (pinned) story.setAttribute("data-pinned", "true"); else story.removeAttribute("data-pinned");
        storyTop = story.getBoundingClientRect().top + scrollY;
        travel = Math.max(1, story.offsetHeight - (stage?.offsetHeight || 0));
      }
      if (!pinned) {
        panels.forEach(panel => { panel.style.removeProperty("opacity"); panel.style.removeProperty("transform"); panel.style.removeProperty("--scene-progress"); panel.removeAttribute("aria-hidden"); panel.inert = false; });
        chapterLinks.forEach(link => link.removeAttribute("aria-current"));
      }
      if (wasReadingPin && !pinned && panels[readingChapter]) {
        window.scrollTo({ top: panels[readingChapter].getBoundingClientRect().top + scrollY - headerHeight - 24, behavior: "instant" });
      } else if (pinned && ((!wasPinned && readingChapter >= 0) || (wasReadingPin && (Math.abs(oldTravel-travel) > 1 || Math.abs(oldTop-storyTop) > 1 || oldHeader !== headerHeight)))) {
        const position = wasPinned ? oldProgress : (readingChapter + .35) / panels.length;
        window.scrollTo({ top: storyTop - headerHeight + travel * position, behavior: "instant" });
      }
      previous = -1; active = -1; cancelAnimationFrame(frame); paint();
    };
    const resize = new ResizeObserver(measure);
    if (header) resize.observe(header);
    panels.forEach(panel => { const inner = panel.querySelector(".rnp-scene-inner"); if (inner) resize.observe(inner); });
    let disposed = false;
    void document.fonts.ready.then(() => { if (!disposed) measure(); });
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
      const chapter = link.dataset.sceneTarget;
      const destination = chapter !== undefined && pinned ? storyTop - (header?.offsetHeight || 0) + travel * (Number(chapter) + .35) / panels.length : target.getBoundingClientRect().top + start - (header?.offsetHeight || 0) - 24;
      const top = Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, destination));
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
    const reduce = () => { cancelAnchor(); measure(); };
    page.addEventListener("click", anchor);
    window.addEventListener("scroll", schedule, { passive: true }); window.addEventListener("resize", measure);
    window.addEventListener("wheel", cancelAnchor, { passive: true }); window.addEventListener("touchstart", cancelAnchor, { passive: true }); window.addEventListener("keydown", key);
    motion.addEventListener("change", reduce); tall.addEventListener("change", measure); measure();
    return () => {
      disposed = true; cancelAnimationFrame(frame); cancelAnchor(); resize.disconnect();
      page.removeEventListener("click", anchor); window.removeEventListener("scroll", schedule); window.removeEventListener("resize", measure);
      window.removeEventListener("wheel", cancelAnchor); window.removeEventListener("touchstart", cancelAnchor); window.removeEventListener("keydown", key); motion.removeEventListener("change", reduce); tall.removeEventListener("change", measure);
      document.documentElement.classList.remove("ranna-landing");
    };
  }, [root]);
}
