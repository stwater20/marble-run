(() => {
  "use strict";

  const { buildRoute, idleLayout, Simulation } = globalThis.MarbleCircuit;
  const {
    CATALOG, analyze, defaultPieces, fromLegacyLayout, getPart, sanitizePieces, snapPiece, suggestPiece,
  } = globalThis.MarbleAssembly;
  const STORE = "marble-run-workshop-v1";
  const LEGACY_STORE = "marble-run-circuit-v1";
  const LAPS_PER_ROUTE = 24;
  const IDLE_BALLS = 5;
  const MAX_HISTORY = 40;
  const TOOLS = ["move", "rotate", "height"];
  const SPEEDS = [1, 2, 3];
  const ICONS = { rail: "╲", straight: "━", left: "╭", right: "╮", wave: "∿", loop: "⟲", helix: "◎" };
  const formatter = new Intl.NumberFormat("zh-TW");
  const get = (id) => document.getElementById(id);
  const action = get("action");
  const soundToggle = get("sound");
  const dialog = get("help");
  const modeButtons = [...document.querySelectorAll("button[data-mode]")];
  const speedButtons = [...document.querySelectorAll("button[data-speed]")];
  const toolButtons = [...document.querySelectorAll("button[data-tool]")];
  const fields = [
    { input: get("position-x"), key: "x", precision: 2 },
    { input: get("position-z"), key: "z", precision: 2 },
    { input: get("position-y"), key: "y", precision: 2 },
    { input: get("rotation"), key: "yaw", precision: 1 },
  ];
  const sound = globalThis.MarbleSound?.create();

  function read(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value && typeof value === "object" ? value : null;
    } catch {
      return null;
    }
  }

  function count(value) {
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  }

  const existing = read(STORE);
  const legacy = existing ? null : read(LEGACY_STORE);
  const prefs = existing ?? legacy ?? {};
  const state = {
    mode: prefs.mode === "idle" ? "idle" : "build",
    selected: null,
    tool: "move",
    sound: false,
    gesture: null,
  };
  const build = {
    pieces: existing ? sanitizePieces(existing.pieces) : legacy?.layout ? fromLegacyLayout(legacy.layout) : defaultPieces(),
    repeat: prefs.repeat !== false,
    past: [],
    future: [],
    laps: count(prefs.build?.laps),
    drops: count(prefs.build?.drops),
  };
  const idle = {
    level: Math.max(1, count(prefs.idle?.level)),
    speed: SPEEDS.includes(prefs.idle?.speed) ? prefs.idle.speed : 1,
    paused: prefs.idle?.paused === true,
    laps: count(prefs.idle?.laps),
    drops: count(prefs.idle?.drops),
    untilFeed: 0,
  };
  const games = { build, idle };
  const current = () => games[state.mode];
  const standalone = () => state.mode === "build";
  const pieceButtons = [];
  let stage;
  let serial = 0;
  let lastTime = null;
  let statsDirty = true;
  let previewDirty = false;
  let contextLost = false;

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        mode: state.mode,
        pieces: state.gesture?.before ?? build.pieces,
        repeat: build.repeat,
        build: { laps: build.laps, drops: build.drops },
        idle: { level: idle.level, speed: idle.speed, paused: idle.paused, laps: idle.laps, drops: idle.drops },
      }));
    } catch {
      // The workshop still works when browser storage is unavailable.
    }
  }

  function announce(message) { get("announcement").textContent = message; }

  function wireHelp() {
    get("help-button").addEventListener("click", () => dialog.showModal());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  }

  function showFallback(value) {
    contextLost = value;
    get("fallback").hidden = !value;
    for (const button of [action, get("camera"), ...modeButtons]) button.disabled = value;
    if (value) sound?.update(false, 0);
    statsDirty = true;
  }

  wireHelp();
  try {
    stage = globalThis.MarbleStage.create(get("stage"), get("markers"), {
      onSelect: select,
      onTransformStart: startTransform,
      onTransform: previewTransform,
      onTransformEnd: finishTransform,
      onContextLoss: showFallback,
    });
  } catch (error) {
    console.error("The marble workshop could not initialize WebGL.", error);
    showFallback(true);
    return;
  }

  function newId() {
    let id;
    do { id = `rail-${++serial}`; } while (build.pieces.some((piece) => piece.id === id));
    return id;
  }

  function rail(id = state.selected) {
    return build.pieces.find((piece) => piece.id === id);
  }

  function createRun(game, route) {
    return new Simulation(route, {
      onLap() {
        game.laps++;
        statsDirty = true;
        sound?.lap();
        save();
      },
      onDrop() {
        game.drops++;
        statsDirty = true;
        sound?.drop();
        save();
        if (game === build) announce("彈珠從未接合的軌道掉落。");
      },
    });
  }

  function showAssembly(rebuildSimulation = false) {
    build.analysis = analyze(build.pieces);
    if (rebuildSimulation) {
      build.sim.setRoute(build.analysis.route);
      build.sim.repeat = build.repeat && build.analysis.closed;
    }
    if (standalone()) {
      stage.setAssembly(build.pieces, build.analysis, { selected: state.selected, editing: true });
      syncInspector();
      syncConnection();
    }
    statsDirty = true;
    previewDirty = false;
  }

  function syncConnection() {
    const { closed, connectedCount } = build.analysis;
    const assembly = get("connection-title");
    assembly.textContent = closed ? "閉環已接通" : connectedCount ? "還有接點未接合" : "由升降器出口開始";
    assembly.dataset.closed = String(closed);
    get("connection-detail").textContent = `出口接通 ${connectedCount} / ${build.pieces.length} 件`;
  }

  function syncInspector() {
    const piece = standalone() ? rail() : null;
    get("selection-title").textContent = piece ? getPart(piece.type)?.label ?? "軌道零件" : "零件屬性";
    get("selection-empty").hidden = !!piece;
    get("selection-fields").hidden = !piece;
    get("snap").disabled = !piece;
    get("delete").disabled = !piece;
    get("undo").disabled = !build.past.length;
    get("redo").disabled = !build.future.length;
    get("clear").disabled = !build.pieces.length;
    get("repeat").checked = build.repeat;
    const capacity = globalThis.MarbleAssembly.MAX_PIECES ?? 50;
    for (const button of pieceButtons) button.disabled = contextLost || build.pieces.length >= capacity;
    if (!piece) return;

    for (const { input, key, precision } of fields) {
      if (document.activeElement === input) continue;
      const raw = key === "yaw" ? piece.yaw * 180 / Math.PI : piece[key];
      const shown = Number(raw.toFixed(precision));
      input.value = String(shown);
    }
  }

  function updateStats() {
    const game = current();
    get("laps").textContent = formatter.format(game.laps);
    get("active").textContent = formatter.format(game.sim.balls.length);
    get("drops").textContent = formatter.format(game.drops);
    let status = "等待放球";
    let indicator = "ready";
    if (contextLost) {
      status = "3D 場景暫停";
    } else if (game === idle && idle.paused) {
      status = "已暫停";
    } else if (game === idle) {
      status = game.sim.repeat ? "自動運轉中" : "準備換軌";
      indicator = "active";
    } else if (game.sim.balls.length) {
      status = game.sim.repeat ? "閉環運轉中" : "試跑中";
      indicator = "active";
    } else if (!build.analysis.closed) {
      status = "軌道未閉環";
      indicator = "gap";
    }
    get("status").dataset.state = indicator;
    get("status-text").textContent = status;
    statsDirty = false;
  }

  function syncMode() {
    document.body.dataset.mode = state.mode;
    document.body.dataset.paused = String(!standalone() && idle.paused);
    get("library").hidden = get("inspector").hidden = !standalone();
    get("speed").hidden = standalone();
    get("action-label").textContent = standalone() ? "放球測試" : idle.paused ? "繼續運轉" : "暫停運轉";
    for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.mode === state.mode));
    for (const button of speedButtons) button.setAttribute("aria-pressed", String(Number(button.dataset.speed) === idle.speed));
    for (const button of toolButtons) button.setAttribute("aria-pressed", String(button.dataset.tool === state.tool));
    statsDirty = true;
  }

  function select(id) {
    if (!standalone()) return;
    const next = rail(id)?.id ?? null;
    if (next === state.selected) return;
    const focusedField = fields.find(({ input }) => document.activeElement === input);
    focusedField?.input.blur();
    state.selected = next;
    stage.setSelection(next);
    syncInspector();
  }

  function setTool(tool) {
    if (!TOOLS.includes(tool) || state.gesture || !standalone()) return;
    state.tool = tool;
    stage.setTool(tool);
    syncMode();
  }

  function sameLayout(a, b) {
    return a.length === b.length && a.every((piece, index) => {
      const other = b[index];
      return piece.id === other.id && piece.type === other.type
        && ["x", "y", "z", "yaw"].every((key) => Math.abs(piece[key] - other[key]) < 0.00001);
    });
  }

  function remember(layout) {
    build.past.push(layout);
    if (build.past.length > MAX_HISTORY) build.past.shift();
    build.future.length = 0;
  }

  function commitLayout(pieces, selected = state.selected, { before = build.pieces, record = true } = {}) {
    const next = sanitizePieces(pieces);
    const changed = !sameLayout(before, next);
    if (record && changed) remember(before);
    build.pieces = next;
    state.selected = rail(selected)?.id ?? null;
    showAssembly(changed || !!state.gesture);
    if (changed) {
      sound?.click();
      save();
    }
    return changed;
  }

  function startTransform(id) {
    if (!standalone() || !rail(id) || state.gesture) return;
    select(id);
    state.gesture = { id, before: build.pieces, tool: state.tool };
    build.sim.clear();
    stage.invalidate();
    statsDirty = true;
  }

  function previewTransform(id, patch) {
    if (state.gesture?.id !== id) return;
    build.pieces = sanitizePieces(build.pieces.map((piece) => piece.id === id ? { ...piece, ...patch } : piece));
    previewDirty = true;
  }

  function finishTransform(id, cancelled = false) {
    const gesture = state.gesture;
    if (!gesture || gesture.id !== id) return;
    state.gesture = null;
    let next = cancelled ? gesture.before : build.pieces;
    if (!cancelled && gesture.tool === "move" && !sameLayout(next, gesture.before)) {
      const snapped = snapPiece(next, id);
      if (snapped) next = next.map((piece) => piece.id === id ? snapped : piece);
    }
    const changed = commitLayout(next, id, { before: gesture.before });
    if (changed && build.analysis.closed) announce("已接通。放球後可循環運轉。");
  }

  function addPart(type) {
    if (!standalone() || state.gesture || !Object.hasOwn(CATALOG, type)) return;
    const newPiece = suggestPiece(build.pieces, type, newId());
    if (!newPiece) return announce("目前沒有可放置這件零件的位置。");
    if (commitLayout([...build.pieces, newPiece], newPiece.id)) {
      setTool("move");
      announce(`已加入${getPart(type).label}。`);
    }
  }

  function snapSelected() {
    if (!standalone() || state.gesture || !rail()) return;
    const snapped = snapPiece(build.pieces, state.selected, { reach: 2.2, maxTurn: Math.PI });
    if (!snapped) return announce("附近沒有可接合的接點，請先將零件拖近。");
    commitLayout(build.pieces.map((piece) => piece.id === snapped.id ? snapped : piece));
    announce(build.analysis.closed ? "已接通完整循環。" : "已將零件接到最近的接點。");
  }

  function removeSelected() {
    if (!standalone() || state.gesture || !rail()) return;
    commitLayout(build.pieces.filter((piece) => piece.id !== state.selected), null);
    announce("已拆除零件。");
  }

  function traverseHistory(back) {
    if (!standalone() || state.gesture) return;
    const source = back ? build.past : build.future;
    const target = back ? build.future : build.past;
    if (!source.length) return;
    target.push(build.pieces);
    commitLayout(source.pop(), state.selected, { record: false });
    announce(back ? "已復原上一次編輯。" : "已重做編輯。");
  }

  function feed(game, phase = "track") {
    if (!game.sim.spawn(undefined, phase)) return false;
    statsDirty = true;
    stage.invalidate();
    return true;
  }

  function testOrPause() {
    if (contextLost || state.gesture) return;
    if (!standalone()) {
      idle.paused = !idle.paused;
      sound?.click();
      syncMode();
      save();
      return;
    }
    if (feed(build)) {
      sound?.release();
      announce(build.analysis.closed ? "已放球。" : "已放球測試未閉環的軌道。");
    } else {
      announce("入球口仍有彈珠，等它離開後再放球。");
    }
  }

  function tickIdle(dt) {
    const sim = idle.sim;
    if (idle.laps >= idle.level * LAPS_PER_ROUTE) {
      if (sim.repeat) {
        sim.repeat = false;
        statsDirty = true;
      }
      if (!sim.balls.length) {
        idle.level++;
        sim.setRoute(buildRoute(idleLayout(idle.level)));
        sim.repeat = true;
        idle.untilFeed = 0;
        stage.setIdleRoute(sim.route);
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

  for (const [key, part] of Object.entries(CATALOG)) {
    const button = document.createElement("button");
    button.className = "part";
    button.type = "button";
    button.dataset.part = key;
    button.title = part.description;
    const icon = document.createElement("span");
    icon.className = "part-shape";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = ICONS[key] ?? "━";
    const label = document.createElement("span");
    label.className = "part-name";
    label.textContent = part.label;
    button.append(icon, label);
    button.addEventListener("click", () => addPart(key));
    pieceButtons.push(button);
    get("parts").append(button);
  }

  for (const button of modeButtons) {
    button.addEventListener("click", () => {
      if (state.mode === button.dataset.mode || state.gesture) return;
      state.mode = button.dataset.mode;
      lastTime = null;
      if (standalone()) {
        showAssembly();
        stage.setTool(state.tool);
      } else {
        stage.setIdleRoute(idle.sim.route);
      }
      sound?.click();
      syncMode();
      save();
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
  for (const button of toolButtons) button.addEventListener("click", () => setTool(button.dataset.tool));

  fields.forEach(({ input, key }) => {
    let owner = null;
    let edited = false;
    const commitField = () => {
      if (!edited) return;
      edited = false;
      const piece = rail(owner);
      if (!piece || !standalone() || state.gesture || !Number.isFinite(input.valueAsNumber)) return;
      const value = key === "yaw" ? input.valueAsNumber * Math.PI / 180 : input.valueAsNumber;
      commitLayout(build.pieces.map((item) => item.id === piece.id ? { ...item, [key]: value } : item));
      const bound = rail(piece.id)?.[key];
      if (Number.isFinite(bound)) input.value = String(Number((key === "yaw" ? bound * 180 / Math.PI : bound).toFixed(2)));
    };
    input.addEventListener("focus", () => { owner = state.selected; });
    input.addEventListener("input", () => { edited = true; });
    input.addEventListener("change", commitField);
    input.addEventListener("blur", () => {
      commitField();
      owner = null;
      syncInspector();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") commitField();
      else if (event.key === "Escape") edited = false;
      else return;
      event.preventDefault();
      input.blur();
    });
  });

  action.addEventListener("click", testOrPause);
  get("snap").addEventListener("click", snapSelected);
  get("delete").addEventListener("click", removeSelected);
  get("undo").addEventListener("click", () => traverseHistory(true));
  get("redo").addEventListener("click", () => traverseHistory(false));
  get("sample").addEventListener("click", () => {
    if (standalone() && !state.gesture && commitLayout(defaultPieces(), null)) announce("範例循環軌道已載入。");
  });
  get("clear").addEventListener("click", () => {
    if (standalone() && !state.gesture && commitLayout([], null)) announce("工作台已清空，可以重新搭建。");
  });
  get("repeat").addEventListener("change", (event) => {
    build.repeat = event.target.checked;
    build.sim.repeat = build.repeat && build.analysis.closed;
    save();
    statsDirty = true;
  });
  get("camera").addEventListener("click", () => {
    const view = stage.switchView();
    sound?.click();
    announce(`已切換為${view}視角。`);
  });
  soundToggle.hidden = !sound;
  soundToggle.addEventListener("click", () => {
    state.sound = sound?.setEnabled(!state.sound) === true;
    soundToggle.setAttribute("aria-pressed", String(state.sound));
    if (state.sound) sound?.click();
    announce(state.sound ? "音效已開啟。" : "音效已關閉。");
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (event.defaultPrevented || event.altKey || contextLost || dialog.open || target?.closest("input, select, textarea, [contenteditable]")) return;
    if (state.gesture) return;
    if (event.metaKey || event.ctrlKey) {
      const key = event.key.toLowerCase();
      if (standalone() && (key === "z" || key === "y")) {
        event.preventDefault();
        traverseHistory(key === "z" && !event.shiftKey);
      }
      return;
    }
    if (event.code === "Space" && !target?.closest("button, a, summary")) {
      event.preventDefault();
      if (!event.repeat) testOrPause();
    } else if (standalone() && /^[1-3]$/.test(event.key)) {
      setTool(TOOLS[Number(event.key) - 1]);
    } else if (standalone() && (event.key === "Delete" || event.key === "Backspace")) {
      event.preventDefault();
      removeSelected();
    } else if (standalone() && event.key === "Escape") {
      select(null);
    }
  });

  function frame(time) {
    const elapsed = lastTime === null ? 0 : Math.min(0.05, Math.max(0, (time - lastTime) / 1000));
    lastTime = time;
    if (previewDirty) showAssembly();
    const game = current();
    const running = !contextLost && (game === idle ? !idle.paused : Boolean(build.sim.balls.length));
    const dt = elapsed * (game === idle ? idle.speed : 1);
    if (running && game === idle) {
      let rest = dt;
      while (rest > 0) {
        const slice = Math.min(1 / 60, rest);
        tickIdle(slice);
        rest -= slice;
      }
    } else if (running) {
      build.sim.step(dt);
    }
    if (statsDirty) updateStats();
    const motor = running && (game.sim.repeat || game.sim.balls.some((ball) => ball.phase === "lift"));
    sound?.update(motor, game.sim.balls.length);
    if (!contextLost) stage.draw(game.sim.balls, time, dt, running, motor);
    requestAnimationFrame(frame);
  }

  document.addEventListener("visibilitychange", () => {
    lastTime = null;
    if (document.hidden) sound?.update(false, 0);
  });

  build.analysis = analyze(build.pieces);
  build.sim = createRun(build, build.analysis.route);
  build.sim.repeat = build.repeat && build.analysis.closed;
  idle.sim = createRun(idle, buildRoute(idleLayout(idle.level)));
  syncMode();
  if (standalone()) {
    showAssembly();
    stage.setTool(state.tool);
  } else {
    stage.setIdleRoute(idle.sim.route);
  }
  if (build.analysis.closed && !existing && build.repeat) {
    feed(build);
    feed(build, "lift");
  }
  if (!idle.paused) feed(idle);
  requestAnimationFrame(frame);
})();
