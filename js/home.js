(() => {
  "use strict";

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------- Codex tabs ---------- */
  const tabs = [...document.querySelectorAll('.codex-tabs [role="tab"]')];
  function selectTab(tab, focus = false) {
    for (const other of tabs) {
      const selected = other === tab;
      other.setAttribute("aria-selected", String(selected));
      other.tabIndex = selected ? 0 : -1;
      document.getElementById(other.getAttribute("aria-controls")).hidden = !selected;
    }
    if (focus) tab.focus();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (event) => {
      const keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
      if (event.key in keys) {
        event.preventDefault();
        selectTab(tabs[(index + keys[event.key] + tabs.length) % tabs.length], true);
      } else if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        selectTab(tabs[event.key === "Home" ? 0 : tabs.length - 1], true);
      }
    });
  });

  /* ---------- Live 3D key visual ---------- */
  const hero = document.querySelector(".hero");
  const host = document.getElementById("hero-canvas");

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = src;
      tag.onload = resolve;
      tag.onerror = reject;
      document.head.append(tag);
    });
  }

  function supportsWebGL2() {
    try { return Boolean(document.createElement("canvas").getContext("webgl2")); } catch { return false; }
  }

  async function startShowcase() {
    if (!hero || !host || reduced.matches || !supportsWebGL2()) return;
    if (navigator.connection?.saveData) return;
    for (const src of ["vendor/three.js", "js/circuit.js?v=3", "js/machine.js?v=3", "js/stage.js?v=3"]) await loadScript(src);
    const { buildRoute, idleLayout, Simulation } = globalThis.MarbleCircuit;
    const narrow = matchMedia("(max-width: 900px)").matches;
    const stage = globalThis.MarbleStage.create(host, null, {}, {
      interactive: false,
      autoRotate: true,
      autoRotateSpeed: 0.42,
      framing: narrow ? 1.05 : 0.86,
    });
    let level = 1;
    let laps = 0;
    const sim = new Simulation(buildRoute(idleLayout(level)), { onLap() { laps++; } });
    sim.repeat = true;
    stage.setIdleRoute(sim.route);
    sim.spawn(undefined, "track");

    let visible = true;
    let running = false;
    let last = null;
    let untilFeed = 0.4;
    let shown = false;

    function frame(time) {
      if (!running) return;
      const dt = last === null ? 0 : Math.min(0.05, (time - last) / 1000);
      last = time;
      if (laps >= 30 && sim.repeat) sim.repeat = false;
      if (!sim.repeat && !sim.balls.length) {
        level++;
        laps = 0;
        sim.setRoute(buildRoute(idleLayout(level)));
        sim.repeat = true;
        stage.setIdleRoute(sim.route);
      }
      if (sim.repeat && sim.balls.length < 5) {
        untilFeed -= dt;
        if (untilFeed <= 0) untilFeed = sim.spawn(undefined, "lift") ? 0.9 : 0.25;
      }
      sim.step(dt);
      stage.draw(sim.balls, time, dt, true, true);
      if (!shown) {
        shown = true;
        requestAnimationFrame(() => hero.classList.add("is-live"));
      }
      requestAnimationFrame(frame);
    }

    function setRunning(value) {
      const next = value && !document.hidden;
      if (next === running) return;
      running = next;
      last = null;
      if (running) requestAnimationFrame(frame);
    }

    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      setRunning(visible);
    }, { threshold: 0.02 }).observe(hero);
    document.addEventListener("visibilitychange", () => setRunning(visible));
    setRunning(true);
  }

  const kickoff = () => {
    const run = () => startShowcase().catch((error) => console.warn("Hero showcase unavailable:", error));
    if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 300);
  };
  if (document.readyState === "complete") kickoff();
  else addEventListener("load", kickoff, { once: true });
})();
