(() => {
  "use strict";

  const get = id => document.getElementById(id);
  const hero = get("top");
  const box = globalThis.MarbleBox;
  const places = [...document.querySelectorAll("[data-location]")];
  const sound = globalThis.MarbleSound.create();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let stage, sim, playing = false, paused = reduced.matches, following = false;
  let speed = 1, lost = false, visible = true, frameId = 0, last = null;
  let noticeTimer;
  let track = null;
  let mounted = null;
  function openTrack() {
    if (!sim || !location.hash.startsWith("#run=")) return;
    const { decodeShare, analyze } = globalThis.MarbleAssembly;
    const pieces = decodeShare(location.hash, true);
    const model = pieces && analyze(pieces);
    if (!model?.closed) return notify("軌道未接通，請回工作台檢查接點");
    track = { pieces, model };
    setPlaying(true);
    stage.overview();
    notify("正在運轉你的軌道");
  }

  function notify(message) {
    clearTimeout(noticeTimer);
    get("notice").textContent = message;
    get("notice").hidden = false;
    noticeTimer = setTimeout(() => get("notice").hidden = true, 2800);
  }
  function renderProgress() {
    const count = box.marbles.filter(m => box.earned(m.id)).length;
    get("box-count").textContent = count + "/" + box.marbles.length;
    get("run-name").textContent = box.place.name;
    get("lap-count").textContent = box.laps.toLocaleString("zh-TW");
    const next = box.marbles.find(m => box.places[m.place] === box.place && !box.earned(m.id));
    get("next-goal").textContent = next ? "再跑 " + (next.goal - box.laps) + " 圈獲得「" + next.name + "」" : "這裡的彈珠都收齊了";
    for (const node of document.querySelectorAll("[data-ball]")) box.paint(node, box.selected.id);
  }
  function renderBox() {
    const items = box.marbles.map(m => {
      const button = document.createElement("button");
      const orb = document.createElement("i");
      orb.className = "orb";
      box.paint(orb, m.id);
      button.disabled = !box.earned(m.id);
      button.setAttribute("aria-pressed", String(m === box.selected));
      button.append(orb, button.disabled ? box.places[m.place].name + " " + m.goal + " 圈" : m.name);
      button.onclick = () => {
        box.choose(m.id);
        renderProgress();
        sound.click();
        get("box").close();
        notify("已選「" + m.name + "」，下次放球就用它");
      };
      return button;
    });
    get("collection").replaceChildren(...items);
    get("box-status").textContent = "已選「" + box.selected.name + "」 · 點彈珠換球";
  }
  get("open-box").onclick = () => {
    box.mergeProgress();
    renderProgress();
    renderBox();
    get("give").hidden = false;
    get("gift-form").hidden = get("gift-url").hidden = true;
    get("box").showModal();
    syncFrame();
  };
  get("give").onclick = () => {
    get("give").hidden = get("collection").hidden = true;
    get("box-status").textContent = "送出「" + box.selected.name + "」，你的收藏會保留";
    get("gift-form").hidden = false;
    get("dedication").focus();
  };
  get("box").addEventListener("close", () => {
    syncFrame();
    get("collection").hidden = false;
    get("dedication").value = "";
    get("copy-gift").textContent = "複製禮物連結";
  });
  get("dedication").oninput = () => {
    get("gift-url").hidden = true;
    get("copy-gift").textContent = "複製禮物連結";
  };
  get("copy-gift").onclick = async () => {
    const url = new URL(location.pathname, location.origin);
    url.hash = new URLSearchParams({ gift: box.selected.id, place: box.place.id, note: get("dedication").value }).toString();
    try {
      await navigator.clipboard.writeText(url.href);
      get("copy-gift").textContent = "已複製，貼給朋友吧！";
    } catch {
      const field = get("gift-url");
      field.value = url.href;
      field.hidden = false;
      field.select();
      get("copy-gift").textContent = "請手動複製下方連結";
    }
  };
  function openGift() {
    if (!/^#gift=\d&/.test(location.hash) || location.hash.length > 1500) return;
    const params = new URLSearchParams(location.hash.slice(1));
    const m = box.marbles[Number(params.get("gift"))];
    const scene = box.places.findIndex(p => p.id === params.get("place"));
    if (!m || scene < 0) return;
    box.paint(get("gift").querySelector(".orb"), m.id);
    get("gift-title").textContent = "有人送你一顆「" + m.name + "」";
    get("message").textContent = (params.get("note") || "").slice(0, 60);
    get("accept").onclick = () => {
      get("gift").close();
      history.replaceState(null, "", location.pathname + location.search);
      track = null;
      visit(scene);
      box.collect(m.id);
      renderProgress();
      if (sim) setPlaying(true);
      else notify("已收下「" + m.name + "」");
    };
    get("gift").showModal();
  }

  function visit(index) {
    box.visit(index);
    hero.dataset.place = box.place.id;
    places.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.location === box.place.id)));
    get("landscape").src = "img/views/" + box.place.id + ".webp";
    renderProgress();
    if (sim && !lost) resetTrack();
  }
  places.forEach((button, i) => button.onclick = () => {
    if (button.dataset.location === box.place.id) return;
    sound.click();
    visit(i);
  });
  for (let i = 0; i < 58; i++) {
    const mote = document.createElement("i");
    mote.style.left = Math.random() * 100 + "%";
    mote.style.setProperty("--size", 1 + 3 * Math.random() + "px");
    mote.style.setProperty("--time", 6 + Math.random() * 10 + "s");
    mote.style.setProperty("--delay", -Math.random() * 16 + "s");
    get("weather").append(mote);
  }

  function resetTrack() {
    const { buildRoute, idleLayout } = globalThis.MarbleCircuit;
    // Starting a new run can reuse the existing rails and supports.
    const layout = track ?? box.place;
    if (mounted === layout) {
      sim.clear();
    } else if (track) {
      sim.setRoute(track.model.route);
      stage.setAssembly(track.pieces, track.model, { editing: false });
    } else {
      sim.setRoute(buildRoute(idleLayout(box.place.layout)));
      stage.setIdleRoute(sim.route);
    }
    mounted = layout;
    stage.lightFor(box.place.id);
    // Pose three distant demo marbles. Preview travel never counts toward a reward.
    if (!playing) {
      for (let i = 0; i < 3; i++) {
        sim.spawn([3, 6, 0][i]);
        for (let n = 0; n < 95; n++) sim.step(1 / 60);
      }
    } else sim.spawn(box.selected.id);
    stage.invalidate();
  }
  function complete() {
    if (!playing) return;
    const prize = box.lap();
    sound.lap();
    renderProgress();
    if (prize) notify("收集到「" + prize.name + "」！打開彈珠盒換球");
  }
  function syncPause() {
    hero.classList.toggle("is-paused", paused);
    const name = paused ? "繼續運轉" : "暫停運轉";
    get("pause").title = name;
    get("pause").setAttribute("aria-label", name);
    get("pause").querySelector("use").setAttribute("href", "img/sprite.svg#i-" + (paused ? "play" : "pause"));
  }
  function follow(next) {
    following = next;
    hero.classList.toggle("is-following", next);
    get("follow").setAttribute("aria-pressed", String(next));
    if (!next) stage.overview();
    stage.invalidate();
  }
  function setPlaying(next) {
    playing = next;
    document.body.classList.toggle("playing", next);
    document.querySelectorAll(".home-play").forEach(el => el.hidden = !next);
    paused = !next && reduced.matches;
    syncPause();
    if (!next) {
      if (track) {
        track = null;
        history.replaceState(null, "", location.pathname + location.search);
      }
      if (following) follow(false);
      speed = 1;
      get("speed").textContent = "1×";
    }
    get("notice").hidden = true;
    resetTrack();
    if (next) {
      sound.release();
      globalThis.MarbleProgress?.unlock("first-ball");
      hero.scrollIntoView({ block: "start", behavior: "instant" });
    } else stage.overview();
    get(next ? "more" : "launch").focus({ preventScroll: true });
  }
  get("fx").onclick = () => {
    const enabled = sound.setEnabled(get("fx").getAttribute("aria-pressed") !== "true");
    get("fx").setAttribute("aria-pressed", String(enabled));
    get("fx").querySelector("use").setAttribute("href", "img/sprite.svg#i-" + (enabled ? "sound" : "mute"));
    sound.click();
  };
  get("launch").onclick = () => setPlaying(true);
  get("leave").onclick = () => setPlaying(false);
  get("more").onclick = () => {
    if (sim.balls.length >= 12) {
      notify("機台已滿，最多同時放 12 顆");
      return;
    }
    paused = false;
    syncPause();
    if (sim.spawn(box.selected.id)) sound.release();
    else notify("等入口的彈珠離開再放");
  };
  get("pause").onclick = () => {
    paused = !paused;
    syncPause();
    sound.click();
  };
  get("speed").onclick = () => {
    speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
    get("speed").textContent = speed + "×";
    sound.click();
  };
  get("follow").onclick = () => follow(!following);
  document.addEventListener("keydown", e => {
    if (!playing || document.querySelector("dialog[open]") || document.body.classList.contains("nav-open")) return;
    if (e.key === "Escape") setPlaying(false);
  }, true);

  function frame(time) {
    const dt = last === null || paused ? 0 : Math.min(0.06, (time - last) / 1000) * speed;
    last = time;
    const lead = sim.balls.at(-1);
    const section = lead?.section;
    sim.step(dt);
    if (following) stage.follow(lead, dt);
    if (lead?.phase === "track" && lead.section !== section) sound.joint();
    sound.update(!paused, sim.balls.length, lead?.phase === "track" ? lead.speed : 0);
    stage.draw(sim.balls, time, dt, !paused, !paused);
    hero.classList.add("is-live");
    frameId = requestAnimationFrame(frame);
  }
  function syncFrame() {
    cancelAnimationFrame(frameId);
    last = null;
    if (sim && visible && !document.hidden && !lost && !get("box").open) frameId = requestAnimationFrame(frame);
    else sound.update(false, 0);
  }
  visit(box.places.indexOf(box.place));
  syncPause();
  try {
    stage = globalThis.MarbleStage.create(get("hero-canvas"), null, {
      onContextLoss(value) {
        lost = value;
        get("launch").disabled = get("more").disabled = lost;
        if (lost) notify("3D 畫面中斷，等待瀏覽器恢復");
        else resetTrack();
        syncFrame();
      },
    }, { showcase: true });
    sim = new globalThis.MarbleCircuit.Simulation(null, { onLap: complete });
    resetTrack();
    get("launch").disabled = false;
    openTrack();
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncFrame();
    }).observe(hero);
    document.addEventListener("visibilitychange", syncFrame);
    syncFrame();
  } catch (error) {
    sim = null;
    console.warn("3D unavailable", error);
    get("load-error").hidden = false;
    get("launch").disabled = true;
    document.querySelector(".view-tools").hidden = true;
    get("accept").textContent = "收下彈珠";
  }
  addEventListener("hashchange", () => {
    if (location.hash.startsWith("#gift=")) openGift();
    else if (location.hash.startsWith("#run=")) openTrack();
  });
  openGift();
})();
