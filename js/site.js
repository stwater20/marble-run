(() => {
  "use strict";

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const script = document.currentScript;
  const base = new URL("../", script?.src ?? location.href);

  /* ---------- Navigation ---------- */
  const nav = document.getElementById("site-nav");
  if (nav && !nav.classList.contains("site-nav--solid")) {
    const solid = () => nav.classList.toggle("is-solid", scrollY > 24);
    solid();
    addEventListener("scroll", solid, { passive: true });
  }
  const toggle = document.querySelector("[data-nav-toggle]");
  if (toggle) {
    const setOpen = (open) => {
      document.body.classList.toggle("nav-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "關閉選單" : "開啟選單");
      nav?.classList.toggle("is-solid", open || scrollY > 24);
    };
    toggle.addEventListener("click", () => setOpen(!document.body.classList.contains("nav-open")));
    document.addEventListener("click", event => {
      if (document.body.classList.contains("nav-open") && !event.target.closest("#nav-links,[data-nav-toggle]")) setOpen(false);
    });
    document.querySelectorAll(".nav-links a").forEach((link) => link.addEventListener("click", () => setOpen(false)));
    addEventListener("keydown", (event) => { if (event.key === "Escape") setOpen(false); });
  }

  /* ---------- Reveal on scroll ---------- */
  const revealed = document.querySelectorAll("[data-reveal]");
  if ("IntersectionObserver" in window && !reduced.matches) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        observer.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    revealed.forEach((element) => observer.observe(element));
  } else {
    revealed.forEach((element) => element.classList.add("is-in"));
  }

  /* ---------- Scroll spy for in-page links ---------- */
  const spyLinks = [...document.querySelectorAll('.nav-links a[href^="#"], .side-dots a[href^="#"]')];
  const sections = [...new Set(spyLinks.map((link) => link.getAttribute("href")))]
    .map((hash) => document.querySelector(hash)).filter(Boolean)
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  if (sections.length) {
    let current = null;
    let timer = 0;
    const update = () => {
      timer = 0;
      const line = innerHeight * 0.35;
      let best = null;
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= line) best = section.id;
      }
      if (best === current) return;
      current = best;
      for (const link of spyLinks) {
        if (best && link.getAttribute("href") === `#${best}`) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      }
    };
    const queue = () => {
      if (!timer) timer = setTimeout(update, 60);
    };
    addEventListener("scroll", queue, { passive: true });
    addEventListener("resize", queue);
    update();
  }

  /* ---------- Background music (procedural music box) ---------- */
  const musicButtons = [...document.querySelectorAll("[data-music]")];
  let musicLoading = null;
  function loadMusic() {
    if (globalThis.MarbleMusic) return Promise.resolve(globalThis.MarbleMusic);
    musicLoading ??= new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = new URL("js/music.js?v=4", base).href;
      tag.onload = () => resolve(globalThis.MarbleMusic);
      tag.onerror = reject;
      document.head.append(tag);
    });
    return musicLoading;
  }
  for (const button of musicButtons) {
    button.addEventListener("click", async () => {
      try {
        const music = await loadMusic();
        const playing = music.toggle();
        for (const other of musicButtons) {
          other.setAttribute("aria-pressed", String(playing));
          other.title = playing ? "關閉背景音樂" : "播放背景音樂";
        }
      } catch {
        button.disabled = true;
      }
    });
  }

  /* ---------- Progress: stars and badges ---------- */
  function renderProgress() {
    const progress = globalThis.MarbleProgress;
    if (!progress) return;
    for (const card of document.querySelectorAll("[data-challenge]")) {
      const id = card.dataset.challenge;
      const mask = progress.starMask(id);
      const earned = progress.stars(id);
      const holder = card.querySelector("[data-stars]");
      if (holder) {
        holder.replaceChildren(...[0, 1, 2].map((index) => {
          const star = progress.icon("i-star");
          if (!(mask & (1 << index))) star.classList.add("is-off");
          return star;
        }));
        holder.setAttribute("aria-label", earned ? `已獲得 ${earned} 顆星章` : "尚未獲得星章");
      }
      card.querySelectorAll(".quest-goals li").forEach((goal, index) => goal.classList.toggle("is-done", Boolean(mask & (1 << index))));
      card.dataset.complete = String(earned === 3);
    }
    document.querySelectorAll("[data-star-total]").forEach((element) => { element.textContent = String(progress.totalStars()); });
    for (const element of document.querySelectorAll("[data-badge]")) {
      const earned = progress.earned(element.dataset.badge);
      element.classList.toggle("is-earned", earned);
      element.setAttribute("aria-label", `${element.querySelector("strong")?.textContent ?? ""}：${earned ? "已點亮" : "尚未點亮"}`);
    }
    const total = progress.badgeCount();
    document.querySelectorAll("[data-badge-count]").forEach((element) => { element.textContent = String(total); });
    document.querySelectorAll("[data-badge-meter]").forEach((element) => { element.style.width = `${(total / progress.BADGES.length) * 100}%`; });
  }
  renderProgress();
  globalThis.MarbleProgress?.subscribe(renderProgress);

  /* ---------- Range sliders: paint the filled part of the track ---------- */
  function paintRange(input) {
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const share = max > min ? (Number(input.value) - min) / (max - min) : 0;
    input.style.setProperty("--fill", `${Math.min(100, Math.max(0, share * 100))}%`);
  }
  const paintAllRanges = () => document.querySelectorAll('input[type="range"]').forEach(paintRange);
  document.addEventListener("input", (event) => {
    if (event.target instanceof HTMLInputElement && event.target.type === "range") paintRange(event.target);
  });
  // Presets and resets change values in code, so repaint after any click.
  document.addEventListener("click", () => requestAnimationFrame(paintAllRanges));
  if (document.readyState === "complete") paintAllRanges();
  else addEventListener("load", paintAllRanges, { once: true });

  globalThis.MarbleSite = Object.freeze({ base, reduced });
})();
