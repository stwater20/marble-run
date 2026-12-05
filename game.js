(() => {
  "use strict";

  const { PARTS, SLOTS, defaultLayout, idleLayout, sanitizeLayout, buildRoute, Simulation } = globalThis.MarbleCircuit;
  const STORAGE_KEY = "marble-run-circuit-v1";
  const IDLE_BALLS = 5;
  const LAPS_PER_ROUTE = 24;
  const SPEEDS = [1, 2, 3];
  const SYMBOLS = { rail: "╲", sweep: "⌒", wave: "∿", helix: "◎", loop: "⟲" };
  const format = new Intl.NumberFormat("zh-TW");
  const get = (id) => document.getElementById(id);
  const action = get("action");
  const editor = get("editor");
  const dialog = get("help");
  const soundButton = get("sound");
  const modeButtons = [...document.querySelectorAll("button[data-mode]")];
  const speedButtons = [...document.querySelectorAll("button[data-speed]")];
  const sound = globalThis.MarbleSound?.create();

  function readSave() {
    try {
      const save = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return save && typeof save === "object" ? save : {};
    } catch {
      return {};
    }
  }

  function count(value) {
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  }

  const saved = readSave();
  const state = {
    mode: saved.mode === "idle" ? "idle" : "build",
    editing: false,
    selected: 0,
    sound: false,
  };
  const build = {
    layout: sanitizeLayout(saved.layout),
    repeat: saved.repeat !== false,
    history: [],
    laps: count(saved.build?.laps),
    drops: count(saved.build?.drops),
  };
  const idle = {
    level: Math.max(1, count(saved.idle?.level)),
    speed: SPEEDS.includes(saved.idle?.speed) ? saved.idle.speed : 1,
    paused: saved.idle?.paused === true,
    laps: count(saved.idle?.laps),
    drops: count(saved.idle?.drops),
    untilFeed: 0,
  };
  idle.layout = idleLayout(idle.level);
  const modes = { build, idle };
  const current = () => modes[state.mode];
  const slotButtons = [];
  let partsForSlot = null;
  let lastTime = null;
  let syncNeeded = true;
  let contextLost = false;
  let stage;

  function showFallback(value) {
    contextLost = value;
    get("fallback").hidden = !value;
    for (const button of [action, get("camera"), get("edit"), ...modeButtons]) button.disabled = value;
    if (value) sound?.update(false, 0);
    syncNeeded = true;
  }

  try {
    stage = globalThis.MarbleStage.create(get("stage"), get("markers"), {
      onSelect: selectSlot,
      onContextLoss: showFallback,
    });
  } catch (error) {
    console.error("Marble Run could not initialize WebGL.", error);
    showFallback(true);
    wireHelp();
    return;
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        mode: state.mode,
        layout: build.layout,
        repeat: build.repeat,
        build: { laps: build.laps, drops: build.drops },
        idle: { level: idle.level, laps: idle.laps, drops: idle.drops, speed: idle.speed, paused: idle.paused },
      }));
    } catch {
      // Play continues when storage is unavailable.
    }
  }

  function announce(message) {
    get("announcement").textContent = message;
  }

  function createRun(game) {
    return new Simulation(buildRoute(game.layout), {
      onLap() {
        game.laps++;
        syncNeeded = true;
        save();
        sound?.lap();
      },
      onDrop() {
        game.drops++;
        syncNeeded = true;
        save();
        sound?.drop();
        if (game === build) announce("彈珠掉落了。請檢查軌道缺口。");
      },
    });
  }

  function applyRoute() {
    stage.setRoute(current().sim.route, state.editing, state.editing ? state.selected : -1);
    syncNeeded = true;
  }

  function updateStats() {
    const { laps, drops, sim, layout } = current();
    get("laps").textContent = format.format(laps);
    get("active").textContent = format.format(sim.balls.length);
    get("drops").textContent = format.format(drops);
    let status = "等待放球";
    let style = "ready";
    if (contextLost) {
      status = "3D 場景暫停";
    } else if (state.mode === "idle" && idle.paused) {
      status = "已暫停";
    } else if (layout.includes(null)) {
      status = "軌道有缺口";
      style = "gap";
    } else if (state.mode === "idle" && !idle.sim.repeat) {
      status = "準備換軌";
      style = "active";
    } else if (sim.balls.length || state.mode === "idle") {
      status = sim.repeat ? "升降器運轉中" : "試跑中";
      style = "active";
    }
    get("status").dataset.state = style;
    get("status-text").textContent = status;
    syncNeeded = false;
  }

  function syncMode() {
    const automatic = state.mode === "idle";
    const paused = automatic && idle.paused;
    document.body.dataset.mode = state.mode;
    document.body.dataset.paused = String(paused);
    get("action-label").textContent = automatic ? (paused ? "繼續" : "暫停") : "放球";
    get("edit").hidden = automatic;
    get("speed").hidden = !automatic;
    for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.mode === state.mode));
    for (const button of speedButtons) button.setAttribute("aria-pressed", String(Number(button.dataset.speed) === idle.speed));
    syncNeeded = true;
  }

  function updateParts() {
    const { index, label, options } = SLOTS[state.selected];
    get("slot-heading").textContent = `${index + 1} · ${label}`;
    const installed = build.layout[index];
    get("slot-status").textContent = installed ? PARTS[installed].label : "缺少軌段";
    if (partsForSlot !== index) {
      get("parts").replaceChildren(...options.map((key) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "part";
        button.dataset.part = key;
        button.title = PARTS[key].description;
        const icon = document.createElement("span");
        icon.setAttribute("aria-hidden", "true");
        icon.className = "part-shape";
        icon.style.backgroundColor = PARTS[key].color + "50";
        icon.textContent = SYMBOLS[key];
        button.append(icon, PARTS[key].label);
        button.addEventListener("click", () => changePart(key));
        return button;
      }));
      partsForSlot = index;
    }
    for (const button of get("parts").children) button.setAttribute("aria-pressed", String(button.dataset.part === installed));
    for (const [slotIndex, button] of slotButtons.entries()) {
      button.setAttribute("aria-pressed", String(slotIndex === index));
      button.dataset.empty = String(build.layout[slotIndex] === null);
    }
    get("remove").disabled = !installed;
    get("undo").disabled = !build.history.length;
    get("repeat").checked = build.repeat;
  }

  function selectSlot(index) {
    if (!state.editing || !SLOTS[index]) return;
    state.selected = index;
    stage.setSelection(index);
    updateParts();
    sound?.click();
  }

  function setEditing(value) {
    if (contextLost || state.editing === value) return;
    state.editing = value;
    document.body.dataset.editing = String(value);
    editor.hidden = !value;
    get("edit-label").textContent = value ? "完成" : "搭軌";
    get("edit").setAttribute("aria-pressed", String(value));
    stage.setEditing(value);
    applyRoute();
    if (value) {
      updateParts();
      slotButtons[state.selected].focus();
    } else {
      get("edit").focus();
    }
  }

  function setLayout(layout, remember = true) {
    if (layout.every((part, index) => part === build.layout[index])) return false;
    if (remember) {
      build.history.push(build.layout);
      if (build.history.length > 30) build.history.shift();
    }
    build.layout = layout;
    build.sim.setRoute(buildRoute(layout));
    applyRoute();
    updateParts();
    save();
    sound?.click();
    return true;
  }

  function changePart(key) {
    const layout = build.layout.slice();
    layout[state.selected] = key;
    if (setLayout(layout)) {
      announce(key ? `已裝上${PARTS[key].label}。` : "已拆除軌段。放球可以測試缺口。");
    }
  }

  function undo() {
    if (!build.history.length) return;
    const layout = build.history.pop();
    setLayout(layout, false);
    announce("已復原軌道。");
  }

  function feed(game, phase = "track") {
    if (!game.sim.spawn(undefined, phase)) return false;
    syncNeeded = true;
    stage.invalidate();
    return true;
  }

  function runAction() {
    if (contextLost) return;
    if (state.mode === "idle") {
      idle.paused = !idle.paused;
      sound?.click();
      syncMode();
      save();
    } else if (feed(build)) {
      sound?.release();
      announce("已放球。");
    } else {
      announce("入球口目前有球，等它離開後可再放球。");
    }
  }

  function tickIdle(dt) {
    const sim = idle.sim;
    if (idle.laps >= idle.level * LAPS_PER_ROUTE) {
      if (sim.repeat) {
        sim.repeat = false;
        syncNeeded = true;
      }
      if (!sim.balls.length) {
        idle.level++;
        idle.layout = idleLayout(idle.level);
        sim.setRoute(buildRoute(idle.layout));
        sim.repeat = true;
        idle.untilFeed = 0;
        applyRoute();
        save();
        announce("自動機台已切換軌道。");
      }
    }
    if (sim.repeat && sim.balls.length < IDLE_BALLS) {
      idle.untilFeed -= dt;
      if (idle.untilFeed <= 0) idle.untilFeed = feed(idle, "lift") ? 0.85 : 0.22;
    }
    sim.step(dt);
  }

  function wireHelp() {
    get("help-button").addEventListener("click", () => dialog.showModal());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  }

  for (const { index, label } of SLOTS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "slot";
    button.textContent = String(index + 1);
    button.setAttribute("aria-label", `第 ${index + 1} 段 ${label}`);
    button.addEventListener("click", () => selectSlot(index));
    slotButtons.push(button);
    get("slot-buttons").append(button);
  }

  for (const button of modeButtons) {
    button.addEventListener("click", () => {
      if (state.mode === button.dataset.mode) return;
      if (state.editing) setEditing(false);
      state.mode = button.dataset.mode;
      lastTime = null;
      sound?.click();
      syncMode();
      applyRoute();
      save();
      button.focus();
    });
  }
  for (const button of speedButtons) {
    button.addEventListener("click", () => {
      idle.speed = Number(button.dataset.speed);
      sound?.click();
      syncMode();
      save();
    });
  }

  soundButton.hidden = !sound;
  soundButton.addEventListener("click", () => {
    state.sound = sound?.setEnabled(!state.sound) === true;
    soundButton.setAttribute("aria-pressed", String(state.sound));
    if (state.sound) sound?.click();
    announce(state.sound ? "音效已開啟。" : "音效已關閉。");
  });
  get("edit").addEventListener("click", () => { sound?.click(); setEditing(!state.editing); });
  get("close-editor").addEventListener("click", () => setEditing(false));
  get("restore").addEventListener("click", () => {
    if (setLayout(defaultLayout())) announce("已還原範例軌道。");
  });
  get("undo").addEventListener("click", undo);
  get("remove").addEventListener("click", () => changePart(null));
  get("repeat").addEventListener("change", (event) => {
    build.repeat = event.target.checked;
    build.sim.repeat = build.repeat;
    sound?.click();
    syncNeeded = true;
    save();
  });
  get("camera").addEventListener("click", () => {
    const view = stage.switchView();
    sound?.click();
    announce(`已切換到${view}視角。`);
  });
  action.addEventListener("click", runAction);
  wireHelp();

  document.addEventListener("keydown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (dialog.open || contextLost || event.defaultPrevented || event.altKey || target?.closest("input, select, textarea, [contenteditable]")) return;
    if (state.editing && event.key === "Escape") {
      setEditing(false);
    } else if (state.editing && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undo();
    } else if (!event.ctrlKey && !event.metaKey && state.editing && /^[1-5]$/.test(event.key)) {
      selectSlot(Number(event.key) - 1);
      slotButtons[state.selected].focus();
    } else if (!event.ctrlKey && !event.metaKey && event.code === "Space" && !target?.closest("button, a")) {
      event.preventDefault();
      if (!event.repeat) runAction();
    }
  });

  function frame(time) {
    const elapsed = lastTime === null ? 0 : Math.min(0.05, Math.max(0, (time - lastTime) / 1000));
    lastTime = time;
    const game = current();
    const running = !contextLost && (game === idle ? !idle.paused : build.sim.balls.length > 0);
    const dt = elapsed * (game === idle ? idle.speed : 1);
    if (running) {
      if (game === idle) {
        let remaining = dt;
        while (remaining > 0) {
          const slice = Math.min(1 / 60, remaining);
          tickIdle(slice);
          remaining -= slice;
        }
      } else {
        build.sim.step(dt);
      }
    }
    if (syncNeeded) updateStats();
    const motor = running && (game.sim.repeat || game.sim.balls.some((ball) => ball.phase === "lift"));
    sound?.update(motor, game.sim.balls.length);
    if (!contextLost) stage.draw(game.sim.balls, time, dt, running, motor);
    requestAnimationFrame(frame);
  }

  document.addEventListener("visibilitychange", () => {
    lastTime = null;
    if (document.hidden) sound?.update(false, 0);
  });

  build.sim = createRun(build);
  build.sim.repeat = build.repeat;
  idle.sim = createRun(idle);
  applyRoute();
  syncMode();
  if (build.layout.every(Boolean)) {
    feed(build);
    if (build.repeat) {
      feed(build, "lift");
      for (let step = 0; step < 9; step++) build.sim.step(0.1);
      feed(build);
    }
  }
  if (!idle.paused) feed(idle);
  requestAnimationFrame(frame);
})();
