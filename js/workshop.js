(() => {
  "use strict";

  const { LIFT, buildRoute, idleLayout, Simulation } = globalThis.MarbleCircuit;
  const {
    CATALOG, MAX_PIECES, analyze, defaultPieces, fromLegacyLayout, getPart, sanitizePieces, snapPiece, suggestPiece,
  } = globalThis.MarbleAssembly;
  const progress = globalThis.MarbleProgress ?? null;
  const SPRITE = new URL("../img/sprite.svg", document.currentScript?.src ?? location.href).href;
  const STORE = "marble-run-workshop-v1";
  const LEGACY_STORE = "marble-run-circuit-v1";
  const MODES = ["build", "challenge", "idle"];
  const TOOLS = ["move", "rotate", "height"];
  const SPEEDS = [1, 2, 3];
  const LAPS_PER_ROUTE = 24;
  const IDLE_BALLS = 5;
  const MAX_HISTORY = 40;
  const GRAVITY = 13.5;
  const START_SPEED = 3.9;
  const JOIN_HEIGHT = 0.12;
  const LIFT_DROP = LIFT.top - LIFT.bottom;
  const START_ENERGY = GRAVITY * LIFT_DROP + START_SPEED ** 2 / 2;
  const PART_ORDER = ["straight", "rail", "left", "right", "wave", "loop", "helix"];
  const SHARE_CODES = { straight: "S", rail: "D", left: "L", right: "R", wave: "W", loop: "O", helix: "H" };
  const SAMPLE_CODES = { rail: "r", sweep: "s", wave: "w", helix: "h", loop: "o" };
  const CODE_TYPES = Object.fromEntries(Object.entries(SHARE_CODES).map(([type, code]) => [code, type]));
  const SAMPLE_TYPES = Object.fromEntries(Object.entries(SAMPLE_CODES).map(([type, code]) => [code, type]));
  const challenges = progress?.CHALLENGES ?? [];
  const formatter = new Intl.NumberFormat("zh-TW");
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const get = (id) => document.getElementById(id);

  const action = get("action");
  const soundToggle = get("sound");
  const ledgerToggle = get("ledger-toggle");
  const helpDialog = get("help");
  const challengeDialog = get("challenge-dialog");
  const completeDialog = get("complete-dialog");
  const shareDialog = get("share-dialog");
  const modeButtons = [...document.querySelectorAll("button[data-mode]")];
  const speedButtons = [...document.querySelectorAll("button[data-speed]")];
  const toolButtons = [...document.querySelectorAll("button[data-tool]")];
  const fields = [
    { input: get("position-x"), key: "x", precision: 2 },
    { input: get("position-z"), key: "z", precision: 2 },
    { input: get("position-y"), key: "y", precision: 2 },
    { input: get("rotation"), key: "yaw", precision: 1 },
  ];
  const ledger = {
    root: get("ledger"),
    phase: get("ledger-phase"),
    heatLabel: get("ledger-heat-label"),
    height: get("ledger-height"),
    speed: get("ledger-speed"),
    rows: ["pe", "ke", "heat"].map((key) => ({ bar: get(`ledger-${key}`), value: get(`ledger-${key}-value`) })),
  };
  const sound = globalThis.MarbleSound?.create();

  function icon(id) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(ns, "use");
    use.setAttribute("href", `${SPRITE}#${id}`);
    svg.append(use);
    return svg;
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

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

  /* ---------- Share links: the whole layout lives in the URL hash ---------- */
  function shareCode(type) {
    if (SHARE_CODES[type]) return SHARE_CODES[type];
    const match = /^sample-([1-5])-(\w+)$/.exec(type);
    return match && SAMPLE_CODES[match[2]] ? `${match[1]}${SAMPLE_CODES[match[2]]}` : null;
  }

  function codeType(code) {
    if (CODE_TYPES[code]) return CODE_TYPES[code];
    const match = /^([1-5])([a-z])$/.exec(code);
    return match && SAMPLE_TYPES[match[2]] ? `sample-${match[1]}-${SAMPLE_TYPES[match[2]]}` : null;
  }

  function encodeShare(pieces) {
    return pieces.map((piece) => {
      const code = shareCode(piece.type);
      if (!code) return null;
      return [code, Math.round(piece.x * 100), Math.round(piece.y * 100), Math.round(piece.z * 100),
        Math.round(piece.yaw * 1800 / Math.PI)].join(".");
    }).filter(Boolean).join("_");
  }

  function decodeShare(hash) {
    const match = /^#b=([A-Za-z0-9._-]{1,8000})$/.exec(hash);
    if (!match) return null;
    const pieces = match[1].split("_").slice(0, MAX_PIECES).map((chunk, index) => {
      const [code, ...numbers] = chunk.split(".");
      const type = codeType(code);
      const values = numbers.map(Number);
      if (!type || values.length !== 4 || !values.every(Number.isSafeInteger)) return null;
      const [x, y, z, yaw] = values;
      return { id: `shared-${index + 1}`, type, x: x / 100, y: y / 100, z: z / 100, yaw: yaw * Math.PI / 1800 };
    }).filter(Boolean);
    const clean = sanitizePieces(pieces);
    return clean.length ? clean : null;
  }

  /* ---------- Saved state ---------- */
  const existing = read(STORE);
  const legacy = existing ? null : read(LEGACY_STORE);
  const prefs = existing ?? legacy ?? {};
  const savedChallenge = prefs.challenge && typeof prefs.challenge === "object" ? prefs.challenge : {};
  const isChallenge = (id) => challenges.some((challenge) => challenge.id === id);
  const drafts = {};
  const hints = {};
  for (const { id } of challenges) {
    if (Array.isArray(savedChallenge.drafts?.[id])) drafts[id] = sanitizePieces(savedChallenge.drafts[id]);
    const level = savedChallenge.hints?.[id];
    if (Number.isInteger(level) && level > 0) hints[id] = Math.min(3, level);
  }

  const state = {
    mode: MODES.includes(prefs.mode) ? prefs.mode : "build",
    selected: null,
    tool: "move",
    sound: false,
    gesture: null,
    repeat: prefs.repeat !== false,
    ledger: typeof prefs.ledger === "boolean" ? prefs.ledger : matchMedia("(min-width: 720px)").matches,
    challengeId: isChallenge(savedChallenge.id) ? savedChallenge.id : challenges[0]?.id ?? null,
    challengeChosen: isChallenge(savedChallenge.id),
  };

  const params = new URLSearchParams(location.search);
  if (MODES.includes(params.get("mode"))) state.mode = params.get("mode");
  if (isChallenge(params.get("challenge"))) {
    state.mode = "challenge";
    state.challengeId = params.get("challenge");
    state.challengeChosen = true;
  }
  const shared = decodeShare(location.hash);
  if (shared) state.mode = "build";
  if (!challenges.length && state.mode === "challenge") state.mode = "build";
  if (location.search || location.hash) history.replaceState(null, "", location.pathname);

  function makeEditor(kind, pieces, counters = {}) {
    return {
      kind, pieces, past: [], future: [],
      laps: count(counters.laps), drops: count(counters.drops),
      streak: 0, topSpeed: 0, liveMask: 0, analysis: null, sim: null,
    };
  }

  const sandbox = makeEditor("build",
    existing ? sanitizePieces(existing.pieces) : legacy?.layout ? fromLegacyLayout(legacy.layout) : defaultPieces(),
    prefs.build);
  const trial = makeEditor("challenge", drafts[state.challengeId] ?? []);
  const idle = {
    kind: "idle",
    level: Math.max(1, count(prefs.idle?.level)),
    speed: SPEEDS.includes(prefs.idle?.speed) ? prefs.idle.speed : 1,
    paused: prefs.idle?.paused === true,
    laps: count(prefs.idle?.laps),
    drops: count(prefs.idle?.drops),
    streak: 0,
    topSpeed: 0,
    untilFeed: 0,
  };
  if (shared) {
    sandbox.past.push(sandbox.pieces);
    sandbox.pieces = shared;
  }

  const games = { build: sandbox, challenge: trial, idle };
  const current = () => games[state.mode];
  const editing = () => state.mode !== "idle";
  const editor = () => (editing() ? games[state.mode] : null);
  const authored = (game) => game.pieces.some((piece) => Object.hasOwn(CATALOG, piece.type));
  const pieceButtons = [];
  let stage;
  let serial = 0;
  let lastTime = null;
  let statsDirty = true;
  let previewDirty = false;
  let contextLost = false;
  let saveTimer = 0;
  let pendingLaps = 0;
  let ledgerBallId = null;
  let ledgerClock = -Infinity;

  function piecesOf(game) {
    return state.gesture && editor() === game ? state.gesture.before : game.pieces;
  }

  function save() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (state.challengeId) drafts[state.challengeId] = piecesOf(trial);
    try {
      localStorage.setItem(STORE, JSON.stringify({
        mode: state.mode,
        pieces: piecesOf(sandbox),
        repeat: state.repeat,
        ledger: state.ledger,
        build: { laps: sandbox.laps, drops: sandbox.drops },
        idle: { level: idle.level, speed: idle.speed, paused: idle.paused, laps: idle.laps, drops: idle.drops },
        challenge: { id: state.challengeChosen ? state.challengeId : null, drafts, hints },
      }));
    } catch {
      // The workshop still works when browser storage is unavailable.
    }
  }

  function queueSave() {
    if (!saveTimer) saveTimer = setTimeout(save, 1500);
  }

  function flushLaps() {
    if (!pendingLaps || !progress) return;
    progress.addLaps(pendingLaps);
    pendingLaps = 0;
  }

  function announce(message) { get("announcement").textContent = message; }

  function toast(options) { progress?.toast(options); }

  for (const dialog of document.querySelectorAll("dialog")) {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  }
  get("help-button").addEventListener("click", () => helpDialog.showModal());

  function showFallback(value) {
    contextLost = value;
    get("fallback").hidden = !value;
    for (const button of [action, get("camera"), ...modeButtons]) button.disabled = value;
    if (value) sound?.update(false, 0);
    statsDirty = true;
  }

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
    for (const panel of [get("library"), get("inspector")]) panel.hidden = true;
    return;
  }

  function newId(game) {
    let id;
    do { id = `rail-${++serial}`; } while (game.pieces.some((piece) => piece.id === id));
    return id;
  }

  function rail(id = state.selected) {
    return editor()?.pieces.find((piece) => piece.id === id);
  }

  function kindOf(type) {
    if (Object.hasOwn(CATALOG, type)) return type;
    const match = /^sample-\d+-(\w+)$/.exec(type ?? "");
    return match ? match[1] : null;
  }

  function context(game) {
    const byId = new Map(game.pieces.map((piece) => [piece.id, piece]));
    const typeCounts = {};
    for (const id of game.analysis.connectedIds) {
      const kind = kindOf(byId.get(id)?.type);
      if (kind) typeCounts[kind] = (typeCounts[kind] ?? 0) + 1;
    }
    return {
      closed: game.analysis.closed,
      count: game.analysis.connectedCount,
      types: new Set(Object.keys(typeCounts)),
      typeCounts,
      laps: game.laps,
      drops: game.drops,
    };
  }

  function checkBadges(game, lap = false) {
    if (!progress || !game.analysis.closed) return;
    const c = context(game);
    progress.unlock("first-loop");
    if ((c.typeCounts.helix ?? 0) >= 2) progress.unlock("helix-fan");
    if (c.count >= 16) progress.unlock("architect");
    if (c.types.size >= 6) progress.unlock("collector");
    if (lap && c.typeCounts.loop) progress.unlock("loop-master");
    if (lap && game.streak >= 20) progress.unlock("flawless");
  }

  function createRun(game, route) {
    return new Simulation(route, {
      onLap() {
        game.laps++;
        game.streak++;
        statsDirty = true;
        sound?.lap();
        if (game !== idle && authored(game)) {
          pendingLaps++;
          checkBadges(game, true);
        }
        if (game === trial) evaluate();
        queueSave();
      },
      onDrop() {
        game.drops++;
        game.streak = 0;
        statsDirty = true;
        sound?.drop();
        queueSave();
        if (game !== idle) announce("彈珠從沒接好的地方掉下去了。");
        if (game === trial) evaluate();
      },
    });
  }

  /* ---------- Challenges ---------- */
  function currentChallenge() {
    return challenges.find(({ id }) => id === state.challengeId) ?? challenges[0] ?? null;
  }

  function nextChallenge(challenge) {
    const index = challenges.indexOf(challenge);
    return index >= 0 ? challenges[index + 1] ?? null : null;
  }

  function evaluate() {
    if (state.mode !== "challenge" || !progress || state.gesture) return;
    const challenge = currentChallenge();
    if (!challenge) return;
    const c = context(trial);
    let mask = 0;
    challenge.goals.forEach((goal, index) => {
      if (goal.test(c)) mask |= 1 << index;
    });
    trial.liveMask = mask;
    const fresh = progress.addStars(challenge.id, mask);
    if (fresh) {
      challenge.goals.forEach((goal, index) => {
        if (fresh & (1 << index)) {
          toast({ label: "STAR EARNED", title: `星章 +1・${goal.text}`, text: `委託 ${challenge.numeral}・${challenge.title}`, iconId: "i-star", duration: 3800 });
        }
      });
      announce(`獲得星章：${challenge.goals.filter((_, index) => fresh & (1 << index)).map(({ text }) => text).join("、")}。`);
      if (progress.stars(challenge.id) === 3) setTimeout(() => showComplete(challenge), 1100);
    }
    renderQuest();
  }

  function renderQuest() {
    const challenge = currentChallenge();
    if (!challenge || !progress) return;
    const mask = progress.starMask(challenge.id);
    get("quest-eyebrow").textContent = `Commission ${challenge.numeral} · ${challenge.tag}`;
    get("quest-title").textContent = challenge.title;
    get("quest-brief").textContent = challenge.brief;
    get("quest-goals").replaceChildren(...challenge.goals.map((goal, index) => {
      const done = Boolean(mask & (1 << index));
      const live = Boolean(trial.liveMask & (1 << index));
      const item = element("li", done ? "is-done" : live ? "is-live" : "");
      item.append(icon("i-star"), element("span", "", goal.text), element("span", "sr-only", done ? "（已完成）" : "（未完成）"));
      return item;
    }));
    get("quest-round").textContent = `本輪：閉環 ${trial.analysis.connectedCount} 件・${formatter.format(trial.laps)} 圈・掉落 ${formatter.format(trial.drops)}`;
    const level = hints[challenge.id] ?? 0;
    const list = get("quest-hints");
    list.hidden = level === 0;
    list.replaceChildren(...challenge.hints.slice(0, level).map((hint, index) => {
      const item = element("li", index === challenge.hints.length - 1 ? "is-solution" : "");
      item.append(element("b", "", index === challenge.hints.length - 1 ? "解法" : `提示 ${index + 1}`), element("span", "", hint));
      return item;
    }));
    const hintButton = get("quest-hint");
    hintButton.disabled = level >= challenge.hints.length;
    hintButton.querySelector("span").textContent = level >= challenge.hints.length ? "提示已全部顯示"
      : level === challenge.hints.length - 1 ? "看解法" : level ? "下一則提示" : "提示";
  }

  function renderChallengeList() {
    get("challenge-list").replaceChildren(...challenges.map((challenge) => {
      const mask = progress.starMask(challenge.id);
      const item = element("li");
      const card = element("button", "challenge-card");
      card.type = "button";
      if (challenge.id === state.challengeId) card.setAttribute("aria-current", "true");
      card.dataset.complete = String(progress.stars(challenge.id) === 3);
      const head = element("span", "challenge-card-head");
      head.append(element("span", "challenge-numeral", challenge.numeral), element("span", "chip", challenge.tag));
      const stars = element("span", "stars");
      stars.setAttribute("aria-label", `已獲得 ${progress.stars(challenge.id)} 顆星章`);
      for (let index = 0; index < 3; index++) {
        const star = icon("i-star");
        if (!(mask & (1 << index))) star.classList.add("is-off");
        stars.append(star);
      }
      head.append(stars);
      const goals = element("span", "challenge-goals");
      challenge.goals.forEach((goal, index) => {
        goals.append(element("span", mask & (1 << index) ? "is-done" : "", goal.text));
      });
      card.append(head, element("strong", "challenge-title", challenge.title), element("span", "challenge-brief", challenge.brief), goals);
      card.addEventListener("click", () => {
        challengeDialog.close();
        selectChallenge(challenge.id);
      });
      item.append(card);
      return item;
    }));
  }

  function openChallenges() {
    if (!challenges.length || challengeDialog.open || contextLost) return;
    renderChallengeList();
    challengeDialog.showModal();
  }

  function selectChallenge(id) {
    if (state.gesture || !isChallenge(id)) return;
    if (state.challengeId) drafts[state.challengeId] = trial.pieces;
    state.challengeId = id;
    state.challengeChosen = true;
    trial.pieces = drafts[id] ?? [];
    trial.past = [];
    trial.future = [];
    trial.laps = trial.drops = trial.streak = trial.liveMask = 0;
    trial.topSpeed = 0;
    trial.analysis = analyze(trial.pieces);
    trial.sim.setRoute(trial.analysis.route);
    trial.sim.repeat = state.repeat && trial.analysis.closed;
    if (state.mode === "challenge") {
      state.selected = null;
      ledgerBallId = null;
      enterMode();
    } else {
      setMode("challenge");
    }
    save();
    announce(`開始委託：${currentChallenge().title}。`);
  }

  function showComplete(challenge) {
    if (document.querySelector("dialog[open]")) return;
    const next = nextChallenge(challenge);
    get("complete-title").textContent = `「${challenge.title}」完成！`;
    get("complete-text").textContent = next
      ? `三顆星章全部到手。下一道委託是「${next.title}」，準備好了嗎？`
      : "三顆星章全部到手。這是最後一道委託，看看還有哪些星章沒拿到吧！";
    const nextButton = get("complete-next");
    nextButton.hidden = !next;
    nextButton.dataset.target = next?.id ?? "";
    completeDialog.returnValue = "";
    completeDialog.showModal();
  }

  completeDialog.addEventListener("close", () => {
    const target = get("complete-next").dataset.target;
    if (completeDialog.returnValue === "next" && target) selectChallenge(target);
  });
  challengeDialog.addEventListener("close", () => {
    if (state.challengeChosen) return;
    state.challengeChosen = true;
    save();
    renderQuest();
  });

  /* ---------- Assembly display ---------- */
  function showAssembly(rebuildSimulation = false) {
    const game = editor();
    if (!game) return;
    game.analysis = analyze(game.pieces);
    if (rebuildSimulation) {
      game.sim.setRoute(game.analysis.route);
      game.sim.repeat = state.repeat && game.analysis.closed;
    }
    stage.setAssembly(game.pieces, game.analysis, { selected: state.selected, editing: true });
    syncInspector();
    syncConnection();
    statsDirty = true;
    previewDirty = false;
  }

  function syncConnection() {
    const game = editor();
    if (!game) return;
    const { closed, connectedCount, ports, end } = game.analysis;
    const title = get("connection-title");
    title.textContent = closed ? "閉環已接通"
      : connectedCount ? "還沒接回升降機"
      : game.pieces.length ? "第一件要接在升降機出口" : "從升降機出口開始鋪軌";
    get("connection").dataset.closed = String(closed);
    get("connection-detail").textContent = `已接通 ${connectedCount} / ${game.pieces.length} 件零件`;

    const point = closed ? [LIFT.x, LIFT.bottom, LIFT.z] : ports.find(({ id }) => id === end)?.point ?? [LIFT.x, LIFT.top, LIFT.z];
    const used = LIFT.top - point[1];
    const remaining = point[1] - LIFT.bottom;
    const across = Math.hypot(point[0] - LIFT.x, point[2] - LIFT.z);
    get("budget-value").textContent = `${Math.max(0, used).toFixed(2)} / ${LIFT_DROP.toFixed(2)}`;
    get("budget-fill").style.width = `${clamp(used / LIFT_DROP, 0, 1) * 100}%`;
    let budgetState = "open";
    let note = `還要下降 ${remaining.toFixed(2)}，出口離升降機入口水平 ${across.toFixed(2)}。`;
    if (!closed && !connectedCount) {
      note = "第一件零件會接在升降機出口。升降機高 5.05，零件的落差加起來要剛好這麼多。";
    } else if (closed) {
      budgetState = "closed";
      note = "落差剛好用完，彈珠會回到升降機入口。";
    } else if (remaining < -JOIN_HEIGHT) {
      budgetState = "over";
      note = `出口比入口低了 ${(-remaining).toFixed(2)}，彈珠回不去了。把一段下坡換成直軌試試。`;
    } else if (remaining <= JOIN_HEIGHT) {
      budgetState = "near";
      note = `高度剛好！再用直軌把出口接到入口，水平還差 ${across.toFixed(2)}。`;
    }
    get("budget").dataset.state = budgetState;
    get("budget-note").textContent = note;
  }

  function syncInspector() {
    const game = editor();
    const piece = game ? rail() : null;
    get("selection-title").textContent = piece ? getPart(piece.type)?.label ?? "軌道零件" : "零件屬性";
    get("selection-empty").hidden = !!piece;
    get("selection-fields").hidden = !piece;
    get("snap").disabled = !piece;
    get("delete").disabled = !piece;
    get("undo").disabled = !game?.past.length;
    get("redo").disabled = !game?.future.length;
    get("clear").disabled = !game?.pieces.length;
    get("share").disabled = !game?.pieces.length;
    get("sample").hidden = state.mode !== "build";
    get("repeat").checked = state.repeat;
    for (const button of pieceButtons) button.disabled = contextLost || !game || game.pieces.length >= MAX_PIECES;
    if (!piece) return;

    for (const { input, key, precision } of fields) {
      if (document.activeElement === input) continue;
      const raw = key === "yaw" ? piece.yaw * 180 / Math.PI : piece[key];
      input.value = String(Number(raw.toFixed(precision)));
    }
  }

  function updateStats() {
    const game = current();
    get("laps").textContent = formatter.format(game.laps);
    get("active").textContent = formatter.format(game.sim.balls.length);
    get("drops").textContent = formatter.format(game.drops);
    get("top-speed").textContent = game.topSpeed.toFixed(1);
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
    } else if (!game.analysis.closed) {
      status = "軌道未閉環";
      indicator = "gap";
    }
    get("status").dataset.state = indicator;
    get("status-text").textContent = status;
    action.classList.toggle("is-ready", game !== idle && game.analysis.closed && !game.sim.balls.length && !contextLost);
    statsDirty = false;
  }

  function syncMode() {
    const mode = state.mode;
    document.body.dataset.mode = mode;
    document.body.dataset.paused = String(mode === "idle" && idle.paused);
    get("library").hidden = get("inspector").hidden = !editing();
    get("speed").hidden = editing();
    get("quest").hidden = mode !== "challenge";
    get("idle-card").hidden = mode !== "idle";
    get("action-label").textContent = editing() ? "放球測試" : idle.paused ? "繼續運轉" : "暫停運轉";
    action.dataset.icon = editing() || idle.paused ? "play" : "pause";
    ledger.root.hidden = !state.ledger;
    ledgerToggle.setAttribute("aria-pressed", String(state.ledger));
    for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    for (const button of speedButtons) button.setAttribute("aria-pressed", String(Number(button.dataset.speed) === idle.speed));
    for (const button of toolButtons) button.setAttribute("aria-pressed", String(button.dataset.tool === state.tool));
    statsDirty = true;
  }

  function enterMode() {
    syncMode();
    if (editing()) {
      showAssembly();
      stage.setTool(state.tool);
    } else {
      stage.setIdleRoute(idle.sim.route);
    }
    if (state.mode === "challenge") {
      renderQuest();
      evaluate();
    }
  }

  function setMode(mode) {
    if (!MODES.includes(mode) || mode === state.mode || state.gesture || contextLost) return;
    if (mode === "challenge" && !challenges.length) return;
    state.mode = mode;
    state.selected = null;
    lastTime = null;
    ledgerBallId = null;
    enterMode();
    sound?.click();
    save();
    if (mode === "challenge" && !state.challengeChosen) openChallenges();
  }

  /* ---------- Editing ---------- */
  function select(id) {
    if (!editing()) return;
    const next = rail(id)?.id ?? null;
    if (next === state.selected) return;
    fields.find(({ input }) => document.activeElement === input)?.input.blur();
    state.selected = next;
    stage.setSelection(next);
    syncInspector();
  }

  function setTool(tool) {
    if (!TOOLS.includes(tool) || state.gesture || !editing()) return;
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

  function remember(game, layout) {
    game.past.push(layout);
    if (game.past.length > MAX_HISTORY) game.past.shift();
    game.future.length = 0;
  }

  function resetRound(game) {
    game.streak = 0;
    game.topSpeed = 0;
    if (game === trial) game.laps = game.drops = 0;
  }

  function commitLayout(pieces, selected = state.selected, { before, record = true } = {}) {
    const game = editor();
    if (!game) return false;
    const previous = before ?? game.pieces;
    const wasClosed = game.analysis.closed;
    const next = sanitizePieces(pieces);
    const changed = !sameLayout(previous, next);
    if (record && changed) remember(game, previous);
    game.pieces = next;
    state.selected = rail(selected)?.id ?? null;
    if (changed) resetRound(game);
    showAssembly(changed || !!state.gesture);
    if (changed) {
      sound?.click();
      const knewLoops = progress?.earned("first-loop");
      if (authored(game)) checkBadges(game);
      if (game === trial) {
        evaluate();
      } else if (game.analysis.closed && !wasClosed && knewLoops) {
        toast({ label: "LOOP CLOSED", title: "閉環接通！", text: "按「放球測試」或空白鍵，讓彈珠跑起來。", iconId: "i-cycle", duration: 2800 });
      }
      save();
    }
    return changed;
  }

  function startTransform(id) {
    const game = editor();
    if (!game || !rail(id) || state.gesture) return;
    select(id);
    state.gesture = { id, before: game.pieces, tool: state.tool };
    game.sim.clear();
    stage.invalidate();
    statsDirty = true;
  }

  function previewTransform(id, patch) {
    const game = editor();
    if (!game || state.gesture?.id !== id) return;
    game.pieces = sanitizePieces(game.pieces.map((piece) => piece.id === id ? { ...piece, ...patch } : piece));
    previewDirty = true;
  }

  function finishTransform(id, cancelled = false) {
    const gesture = state.gesture;
    const game = editor();
    if (!game || !gesture || gesture.id !== id) return;
    state.gesture = null;
    let next = cancelled ? gesture.before : game.pieces;
    if (!cancelled && gesture.tool === "move" && !sameLayout(next, gesture.before)) {
      const snapped = snapPiece(next, id);
      if (snapped) next = next.map((piece) => piece.id === id ? snapped : piece);
    }
    const changed = commitLayout(next, id, { before: gesture.before });
    if (changed && game.analysis.closed) announce("已接通。放球後可以循環運轉。");
  }

  function addPart(type) {
    const game = editor();
    if (!game || state.gesture || !Object.hasOwn(CATALOG, type)) return;
    if (game.pieces.length >= MAX_PIECES) return announce(`工作台最多放 ${MAX_PIECES} 件零件。`);
    const piece = suggestPiece(game.pieces, type, newId(game));
    if (!piece) return announce("目前沒有空間放這件零件。");
    if (commitLayout([...game.pieces, piece], piece.id)) {
      setTool("move");
      announce(game.analysis.closed ? `已加入${getPart(type).label}，閉環接通了！` : `已加入${getPart(type).label}。`);
    }
  }

  function snapSelected() {
    const game = editor();
    if (!game || state.gesture || !rail()) return;
    const snapped = snapPiece(game.pieces, state.selected, { reach: 2.2, maxTurn: Math.PI });
    if (!snapped) return announce("附近沒有可以接合的接點，先把零件拖近一點。");
    commitLayout(game.pieces.map((piece) => piece.id === snapped.id ? snapped : piece));
    announce(game.analysis.closed ? "已接通完整循環。" : "已接到最近的接點。");
  }

  function removeSelected() {
    const game = editor();
    if (!game || state.gesture || !rail()) return;
    commitLayout(game.pieces.filter((piece) => piece.id !== state.selected), null);
    announce("已拆除零件。");
  }

  function traverseHistory(back) {
    const game = editor();
    if (!game || state.gesture) return;
    const source = back ? game.past : game.future;
    const target = back ? game.future : game.past;
    if (!source.length) return;
    target.push(game.pieces);
    commitLayout(source.pop(), state.selected, { record: false });
    announce(back ? "已復原上一步。" : "已重做。");
  }

  function feed(game, phase = "track") {
    if (!game.sim.spawn(undefined, phase)) return false;
    statsDirty = true;
    stage.invalidate();
    return true;
  }

  function testOrPause() {
    if (contextLost || state.gesture) return;
    if (!editing()) {
      idle.paused = !idle.paused;
      sound?.click();
      syncMode();
      save();
      return;
    }
    const game = editor();
    if (feed(game)) {
      sound?.release();
      progress?.unlock("first-ball");
      announce(game.analysis.closed ? "已放球。" : "已放球，試跑還沒接通的軌道。");
    } else {
      announce("入球口還有彈珠，等它離開再放。");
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
        idle.topSpeed = 0;
        sim.setRoute(buildRoute(idleLayout(idle.level)));
        sim.repeat = true;
        idle.untilFeed = 0;
        stage.setIdleRoute(sim.route);
        save();
        announce("展示機台換了一種軌道。");
      }
    }
    if (sim.repeat && sim.balls.length < IDLE_BALLS) {
      idle.untilFeed -= dt;
      if (idle.untilFeed <= 0) idle.untilFeed = feed(idle, "lift") ? 0.85 : 0.22;
    }
    sim.step(dt);
  }

  /* ---------- Energy ledger ---------- */
  function updateLedger(time) {
    if (!state.ledger || time - ledgerClock < 90) return;
    ledgerClock = time;
    const { balls } = current().sim;
    let ball = balls.find(({ id }) => id === ledgerBallId);
    if (!ball) {
      ball = balls.find(({ phase }) => phase === "track") ?? balls[0] ?? null;
      ledgerBallId = ball?.id ?? null;
    }
    let shares = [0, 0, 0];
    if (ball) {
      const height = Math.max(0, ball.y - LIFT.bottom);
      const speed = ball.phase === "fall" ? Math.hypot(ball.vx, ball.vy, ball.vz) : ball.speed;
      const potential = GRAVITY * height;
      const kinetic = speed ** 2 / 2;
      const rest = Math.max(0, START_ENERGY - potential - kinetic);
      const total = Math.max(START_ENERGY, potential + kinetic + rest);
      shares = [potential, kinetic, rest].map((value) => value / total);
      ledger.height.textContent = height.toFixed(2);
      ledger.speed.textContent = speed.toFixed(1);
      ledger.phase.textContent = ball.phase === "lift" ? "升降機做功中" : ball.phase === "fall" ? "掉出軌道" : "沿軌道滾動";
      ledger.heatLabel.textContent = ball.phase === "lift" ? "待補充" : "摩擦損耗";
    } else {
      ledger.height.textContent = "–";
      ledger.speed.textContent = "–";
      ledger.phase.textContent = "等待放球";
      ledger.heatLabel.textContent = "摩擦損耗";
    }
    ledger.root.dataset.phase = ball?.phase ?? "none";
    ledger.rows.forEach(({ bar, value }, index) => {
      bar.style.transform = `scaleX(${shares[index].toFixed(3)})`;
      value.textContent = `${Math.round(shares[index] * 100)}%`;
    });
  }

  /* ---------- Library ---------- */
  for (const key of PART_ORDER) {
    const part = CATALOG[key];
    if (!part) continue;
    const drop = Math.max(0, -part.points.at(-1)[1]);
    const button = element("button", "part");
    button.type = "button";
    button.dataset.part = key;
    button.title = `${part.label}：${part.description}`;
    const art = element("span", "part-art");
    art.append(icon(`p-${key}`));
    button.append(art, element("span", "part-name", part.label), element("span", "part-meta", `落差 ${drop < 0.005 ? "0" : drop.toFixed(2)}`));
    button.addEventListener("click", () => addPart(key));
    pieceButtons.push(button);
    get("parts").append(button);
  }

  /* ---------- Wiring ---------- */
  if (!challenges.length) modeButtons.find((button) => button.dataset.mode === "challenge")?.remove();
  for (const button of modeButtons) button.addEventListener("click", () => setMode(button.dataset.mode));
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
      const game = editor();
      const piece = rail(owner);
      if (!game || !piece || state.gesture || !Number.isFinite(input.valueAsNumber)) return;
      const value = key === "yaw" ? input.valueAsNumber * Math.PI / 180 : input.valueAsNumber;
      commitLayout(game.pieces.map((item) => item.id === piece.id ? { ...item, [key]: value } : item));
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
    if (state.mode === "build" && !state.gesture && commitLayout(defaultPieces(), null)) announce("已載入範例循環軌道。");
  });
  get("clear").addEventListener("click", () => {
    if (editing() && !state.gesture && commitLayout([], null)) announce("工作台已清空。按復原可以找回剛才的軌道。");
  });
  get("repeat").addEventListener("change", (event) => {
    state.repeat = event.target.checked;
    for (const game of [sandbox, trial]) game.sim.repeat = state.repeat && game.analysis.closed;
    save();
    statsDirty = true;
  });
  get("camera").addEventListener("click", () => {
    const view = stage.switchView();
    sound?.click();
    announce(`已切換為${view}視角。`);
  });
  ledgerToggle.addEventListener("click", () => {
    state.ledger = !state.ledger;
    ledgerClock = -Infinity;
    syncMode();
    save();
  });
  get("star-chip").addEventListener("click", openChallenges);
  get("quest-switch").addEventListener("click", openChallenges);
  get("quest-hint").addEventListener("click", () => {
    const challenge = currentChallenge();
    if (!challenge) return;
    hints[challenge.id] = Math.min(challenge.hints.length, (hints[challenge.id] ?? 0) + 1);
    renderQuest();
    save();
  });
  const questFold = get("quest-fold");
  const setQuestFolded = (folded) => {
    get("quest").classList.toggle("is-folded", folded);
    questFold.setAttribute("aria-expanded", String(!folded));
    questFold.setAttribute("aria-label", folded ? "展開委託內容" : "收合委託內容");
  };
  questFold.addEventListener("click", () => setQuestFolded(!get("quest").classList.contains("is-folded")));
  setQuestFolded(matchMedia("(max-width: 720px)").matches);

  soundToggle.hidden = !sound;
  soundToggle.addEventListener("click", () => {
    state.sound = sound?.setEnabled(!state.sound) === true;
    soundToggle.setAttribute("aria-pressed", String(state.sound));
    if (state.sound) sound?.click();
    announce(state.sound ? "音效已開啟。" : "音效已關閉。");
  });

  /* ---------- Sharing ---------- */
  const shareInput = get("share-url");
  const shareCopy = get("share-copy");
  get("share").addEventListener("click", () => {
    const game = editor();
    if (!game || state.gesture) return;
    if (!game.pieces.length) return announce("工作台是空的，先鋪幾段軌道再分享。");
    shareInput.value = `${location.origin}${location.pathname}#b=${encodeShare(piecesOf(game))}`;
    get("share-native").hidden = typeof navigator.share !== "function";
    shareCopy.querySelector("span").textContent = "複製連結";
    shareDialog.showModal();
    shareInput.focus();
    shareInput.select();
    progress?.unlock("sharer");
  });
  shareCopy.addEventListener("click", async () => {
    const label = shareCopy.querySelector("span");
    try {
      await navigator.clipboard.writeText(shareInput.value);
      label.textContent = "已複製！";
      announce("分享連結已複製。");
    } catch {
      shareInput.focus();
      shareInput.select();
      label.textContent = "請手動複製";
    }
  });
  function sharedToast() {
    toast({ label: "SHARED TRACK", title: "已載入分享的軌道", text: "按「放球測試」看看它怎麼跑。按復原可以回到你原本的設計。", iconId: "i-share", duration: 5200 });
    announce("已載入分享的軌道。");
  }
  addEventListener("hashchange", () => {
    const pieces = decodeShare(location.hash);
    if (!pieces || contextLost) return;
    history.replaceState(null, "", location.pathname);
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    if (state.gesture) return;
    setMode("build");
    commitLayout(pieces, null);
    sharedToast();
  });
  get("share-native").addEventListener("click", () => {
    navigator.share?.({
      title: "我的彈珠軌道｜星軌彈珠工坊",
      text: "來看看我在星軌彈珠工坊搭的 3D 彈珠軌道！",
      url: shareInput.value,
    }).catch(() => {});
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (event.defaultPrevented || event.altKey || contextLost || document.querySelector("dialog[open]")
      || target?.closest("input, select, textarea, [contenteditable]")) return;
    if (state.gesture) return;
    if (event.metaKey || event.ctrlKey) {
      const key = event.key.toLowerCase();
      if (editing() && (key === "z" || key === "y")) {
        event.preventDefault();
        traverseHistory(key === "z" && !event.shiftKey);
      }
      return;
    }
    if (event.code === "Space" && !target?.closest("button, a, summary")) {
      event.preventDefault();
      if (!event.repeat) testOrPause();
    } else if (editing() && /^[1-3]$/.test(event.key)) {
      setTool(TOOLS[Number(event.key) - 1]);
    } else if (editing() && (event.key === "Delete" || event.key === "Backspace")) {
      event.preventDefault();
      removeSelected();
    } else if (editing() && event.key === "Escape") {
      select(null);
    }
  });

  function frame(time) {
    const elapsed = lastTime === null ? 0 : Math.min(0.05, Math.max(0, (time - lastTime) / 1000));
    lastTime = time;
    if (previewDirty) showAssembly();
    const game = current();
    const running = !contextLost && (game === idle ? !idle.paused : Boolean(game.sim.balls.length));
    const dt = elapsed * (game === idle ? idle.speed : 1);
    if (running && game === idle) {
      let rest = dt;
      while (rest > 0) {
        const slice = Math.min(1 / 60, rest);
        tickIdle(slice);
        rest -= slice;
      }
    } else if (running) {
      game.sim.step(dt);
    }
    for (const ball of game.sim.balls) {
      if (ball.phase === "track" && ball.speed > game.topSpeed + 0.05) {
        game.topSpeed = ball.speed;
        statsDirty = true;
      }
    }
    if (statsDirty) updateStats();
    updateLedger(time);
    const motor = running && (game.sim.repeat || game.sim.balls.some((ball) => ball.phase === "lift"));
    sound?.update(motor, game.sim.balls.length);
    if (!contextLost) stage.draw(game.sim.balls, time, dt, running, motor);
    requestAnimationFrame(frame);
  }

  document.addEventListener("visibilitychange", () => {
    lastTime = null;
    if (!document.hidden) return;
    sound?.update(false, 0);
    flushLaps();
    save();
  });
  addEventListener("pagehide", () => {
    flushLaps();
    save();
  });
  setInterval(flushLaps, 5000);

  for (const game of [sandbox, trial]) {
    game.analysis = analyze(game.pieces);
    game.sim = createRun(game, game.analysis.route);
    game.sim.repeat = state.repeat && game.analysis.closed;
  }
  idle.sim = createRun(idle, buildRoute(idleLayout(idle.level)));
  enterMode();
  if (state.mode === "build" && !existing && !shared && sandbox.analysis.closed && state.repeat) {
    feed(sandbox);
    feed(sandbox, "lift");
  }
  if (!idle.paused) feed(idle);
  if (shared) {
    save();
    sharedToast();
  }
  if (state.mode === "challenge" && !state.challengeChosen) openChallenges();
  requestAnimationFrame(frame);
})();
