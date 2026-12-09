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

  /* ---------- Twinkling sky ---------- */
  function sky(canvas) {
    const context = canvas.getContext("2d");
    if (!context) return;
    let stars = [];
    let meteors = [];
    let width = 0;
    let height = 0;
    let running = false;
    let last = 0;
    const ratio = Math.min(devicePixelRatio || 1, 2);

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const total = Math.round(Math.min(260, width * height / 5200));
      stars = Array.from({ length: total }, () => {
        const warm = Math.random();
        return {
          x: Math.random() * width,
          y: Math.random() ** 1.4 * height * 0.92,
          r: Math.random() ** 2.4 * 1.7 + 0.35,
          phase: Math.random() * Math.PI * 2,
          speed: 0.6 + Math.random() * 1.8,
          color: warm > 0.86 ? "255,226,180" : warm > 0.7 ? "190,225,255" : "255,255,255",
        };
      });
      draw(performance.now());
    }

    function draw(time) {
      context.clearRect(0, 0, width, height);
      const t = time / 1000;
      for (const star of stars) {
        const alpha = reduced.matches ? 0.75 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * star.speed + star.phase));
        context.fillStyle = `rgba(${star.color},${alpha.toFixed(3)})`;
        context.beginPath();
        context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        context.fill();
        if (star.r > 1.45) {
          context.strokeStyle = `rgba(${star.color},${(alpha * 0.35).toFixed(3)})`;
          context.lineWidth = 0.6;
          context.beginPath();
          context.moveTo(star.x - star.r * 4, star.y);
          context.lineTo(star.x + star.r * 4, star.y);
          context.moveTo(star.x, star.y - star.r * 4);
          context.lineTo(star.x, star.y + star.r * 4);
          context.stroke();
        }
      }
      for (const meteor of meteors) {
        const progress = (t - meteor.start) / meteor.duration;
        if (progress > 1) continue;
        const x = meteor.x + meteor.dx * progress;
        const y = meteor.y + meteor.dy * progress;
        const fade = Math.sin(progress * Math.PI);
        const gradient = context.createLinearGradient(x, y, x - meteor.dx * 0.18, y - meteor.dy * 0.18);
        gradient.addColorStop(0, `rgba(255,244,220,${(0.9 * fade).toFixed(3)})`);
        gradient.addColorStop(1, "rgba(255,244,220,0)");
        context.strokeStyle = gradient;
        context.lineWidth = 1.4;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x - meteor.dx * 0.18, y - meteor.dy * 0.18);
        context.stroke();
      }
      meteors = meteors.filter((meteor) => t - meteor.start < meteor.duration);
      if (!reduced.matches && Math.random() < 0.004 && meteors.length < 2) {
        meteors.push({ x: Math.random() * width * 0.8 + width * 0.1, y: Math.random() * height * 0.35, dx: -260 - Math.random() * 200, dy: 120 + Math.random() * 90, start: t, duration: 1.1 + Math.random() * 0.6 });
      }
    }

    function frame(time) {
      if (!running) return;
      if (time - last > 33) {
        draw(time);
        last = time;
      }
      requestAnimationFrame(frame);
    }

    function setRunning(value) {
      const next = value && !reduced.matches && !document.hidden;
      if (next === running) return;
      running = next;
      if (running) requestAnimationFrame(frame);
    }

    new ResizeObserver(resize).observe(canvas);
    resize();
    let inView = true;
    new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; setRunning(inView); }).observe(canvas);
    document.addEventListener("visibilitychange", () => setRunning(inView));
    setRunning(true);
  }
  document.querySelectorAll(".hero-stars, [data-sky]").forEach(sky);

  /* ---------- Background music (procedural music box) ---------- */
  const musicButtons = [...document.querySelectorAll("[data-music]")];
  let musicLoading = null;
  function loadMusic() {
    if (globalThis.MarbleMusic) return Promise.resolve(globalThis.MarbleMusic);
    musicLoading ??= new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = new URL("js/music.js?v=2", base).href;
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

  globalThis.MarbleSite = Object.freeze({ base, reduced });
})();
