(() => {
  "use strict";

  const { COLS, ROWS, CELL, START, PIECES, Simulation, createDemoBoard, createIdleBoard } = globalThis.MarblePhysics;
  const STORAGE_KEY = "marble-run-v1";
  const AUTO_INTERVAL = 0.95;
  const BALLS_PER_LEVEL = 8;
  const MAX_UNDO = 40;
  const COLORS = [274, 43, 157, 329, 208, 13];
  const PIECE_KEYS = [...Object.keys(PIECES), "eraser"];
  const SPEEDS = [1, 2, 4];
  const HINTS = {
    right: "右斜坡讓彈珠滾向下一列的右邊。",
    left: "左斜坡讓彈珠滾向下一列的左邊。",
    drop: "直落管把彈珠送往正下方。",
    bumper: "彈跳柱會把落下的彈珠彈開。",
    eraser: "點一下格子，移除上面的零件。",
  };

  const get = (id) => document.getElementById(id);
  const field = get("playfield");
  const launch = get("launch");
  const modeButtons = [...document.querySelectorAll("[data-set-mode]")];
  const pieceButtons = [...document.querySelectorAll("[data-piece]")];
  const speedButtons = [...document.querySelectorAll("[data-speed]")];
  const motion = matchMedia("(prefers-reduced-motion: reduce)");

  function readSave() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
    } catch {
      return {};
    }
  }

  function readCount(value) {
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  }

  function readBoard(value) {
    if (!Array.isArray(value) || value.length !== COLS * ROWS) return createDemoBoard();
    return value.map((piece) => Object.hasOwn(PIECES, piece) ? piece : null);
  }

  const saved = readSave();
  const idleCaught = readCount(saved.idle?.caught);
  const idleMissed = readCount(saved.idle?.missed);
  const level = Math.min(readCount(saved.idle?.level) || 1, 1 + Math.floor(idleCaught / BALLS_PER_LEVEL));
  const state = {
    mode: saved.mode === "idle" ? "idle" : "build",
    selected: "right",
    hover: null,
    keyboard: null,
    reducedMotion: motion.matches,
  };
  const build = { launched: 0, caught: 0, missed: 0, history: [] };
  const idle = {
    level,
    caught: idleCaught,
    missed: idleMissed,
    launched: idleCaught + idleMissed,
    speed: SPEEDS.includes(saved.idle?.speed) ? saved.idle.speed : 1,
    paused: saved.idle?.paused === true,
    untilSpawn: 0,
  };
  const games = { build, idle };
  const format = new Intl.NumberFormat("zh-TW");
  let needsDraw = true;
  let lastTime = null;

  build.sim = makeSimulation(build, readBoard(saved.board));
  idle.sim = makeSimulation(idle, createIdleBoard(idle.level));

  const renderer = globalThis.MarbleRenderer.create(field, {
    board: () => games[state.mode].sim.board,
    state: () => state,
    simulation: () => games[state.mode].sim,
  });

  function makeSimulation(game, board) {
    return new Simulation(board, {
      onFinish: () => finishBall(game, true),
      onMiss: () => finishBall(game, false),
    });
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        mode: state.mode,
        board: build.sim.board,
        idle: {
          level: idle.level,
          caught: idle.caught,
          missed: idle.missed,
          speed: idle.speed,
          paused: idle.paused,
        },
      }));
    } catch {
      // The game still runs in browsers that block local storage.
    }
  }

  function announce(message) {
    get("announcement").textContent = message;
  }

  function updateCounters() {
    const game = games[state.mode];
    get("launched").textContent = format.format(game.launched);
    get("caught").textContent = format.format(game.caught);
    get("missed").textContent = format.format(game.missed);

    if (state.mode === "idle") {
      const progress = Math.min(BALLS_PER_LEVEL, idle.caught - (idle.level - 1) * BALLS_PER_LEVEL);
      get("level").textContent = `第 ${format.format(idle.level)} 級`;
      get("upgrade-progress").value = progress;
      get("upgrade-numbers").textContent = `${progress} / ${BALLS_PER_LEVEL}`;
      get("machine-status").textContent = idle.paused ? "已暫停" : idle.caught >= idle.level * BALLS_PER_LEVEL ? "準備換軌" : "自動運轉";
    } else {
      get("machine-status").textContent = build.sim.balls.length ? "測試中" : "可編輯";
    }
  }

  function finishBall(game, caught) {
    game[caught ? "caught" : "missed"] += 1;
    if (game === build && !game.sim.balls.length) announce(caught ? "彈珠抵達終點。" : "彈珠掉出軌道。");
    if (game === idle) save();
    updateCounters();
  }

  function releaseBall(game) {
    if (!game.sim.spawn(COLORS[game.launched % COLORS.length])) {
      if (game === build) announce("軌道上已有許多彈珠，等幾顆落下後可以再投。");
      return;
    }
    game.launched += 1;
    needsDraw = true;
    updateCounters();
  }

  function tickIdle(dt) {
    if (idle.caught >= idle.level * BALLS_PER_LEVEL) {
      if (idle.sim.balls.length) {
        idle.sim.step(dt);
        return;
      }
      idle.level = 1 + Math.floor(idle.caught / BALLS_PER_LEVEL);
      idle.sim.board = createIdleBoard(idle.level);
      idle.untilSpawn = 0;
      needsDraw = true;
      save();
      updateCounters();
      announce(`已換上第 ${idle.level} 級軌道。`);
    }
    idle.untilSpawn -= dt;
    if (idle.untilSpawn <= 0) {
      releaseBall(idle);
      idle.untilSpawn = AUTO_INTERVAL;
    }
    idle.sim.step(dt);
  }

  function syncBuild() {
    const count = build.sim.board.filter(Boolean).length;
    get("part-count").textContent = `${count} 件`;
    get("undo").disabled = !build.history.length;
    get("clear").disabled = count === 0;
    needsDraw = true;
    save();
  }

  function selectPiece(piece) {
    state.selected = piece;
    for (const button of pieceButtons) button.setAttribute("aria-pressed", String(button.dataset.piece === piece));
    get("tool-hint").textContent = HINTS[piece];
    needsDraw = true;
  }

  function editBoard(board) {
    if (board.every((piece, index) => piece === build.sim.board[index])) return false;
    build.history.push(build.sim.board);
    if (build.history.length > MAX_UNDO) build.history.shift();
    build.sim.board = board;
    syncBuild();
    return true;
  }

  function editTile(tile, piece = state.selected) {
    if (!tile || state.mode !== "build") return;
    const board = build.sim.board.slice();
    const { col, row } = tile;
    const index = row * COLS + col;
    const detail = `第 ${row + 1} 列第 ${col + 1} 格`;
    board[index] = piece === "eraser" ? null : piece;
    if (editBoard(board)) announce(piece === "eraser" ? `已移除${detail}的零件。` : `${detail}已放置${PIECES[piece].label}。`);
  }

  function undo() {
    const board = build.history.pop();
    if (!board) return;
    build.sim.board = board;
    syncBuild();
    announce("已復原上一個軌道變更。");
  }

  function syncMode() {
    const isIdle = state.mode === "idle";
    document.body.dataset.mode = state.mode;
    document.body.dataset.paused = String(isIdle && idle.paused);
    for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.setMode === state.mode));
    for (const button of speedButtons) button.setAttribute("aria-pressed", String(Number(button.dataset.speed) === idle.speed));
    get("build-controls").hidden = isIdle;
    get("idle-controls").hidden = !isIdle;
    get("mode-heading").textContent = isIdle ? "自動彈珠工廠" : "搭一條彈珠軌道";
    get("mode-description").textContent = isIdle ? "機台會自動搭軌、放球，把抵達的彈珠收進終點。" : "擺上零件，放出彈珠，讓它一路滾進終點。";
    get("machine-heading").textContent = isIdle ? "自動軌道" : "彈珠工作台";
    get("launch-shortcut").hidden = isIdle;
    get("launch-label").textContent = isIdle ? (idle.paused ? "繼續運轉" : "暫停") : "放下彈珠";
    field.tabIndex = isIdle ? -1 : 0;
    field.setAttribute("aria-label", isIdle ? "自動彈珠軌道" : "彈珠軌道編輯區");
    if (isIdle) field.removeAttribute("aria-describedby");
    else field.setAttribute("aria-describedby", "board-help");
    updateCounters();
    needsDraw = true;
  }

  function runAction() {
    if (state.mode === "build") {
      releaseBall(build);
      return;
    }
    idle.paused = !idle.paused;
    syncMode();
    save();
  }

  modeButtons.forEach((button) => button.addEventListener("click", () => {
    const mode = button.dataset.setMode;
    if (mode === state.mode) return;
    state.mode = mode;
    state.hover = null;
    state.keyboard = null;
    syncMode();
    save();
  }));
  pieceButtons.forEach((button) => button.addEventListener("click", () => selectPiece(button.dataset.piece)));
  speedButtons.forEach((button) => button.addEventListener("click", () => {
    idle.speed = Number(button.dataset.speed);
    syncMode();
    save();
  }));
  launch.addEventListener("click", runAction);
  get("demo").addEventListener("click", () => {
    if (editBoard(createDemoBoard())) announce("已載入範例軌道。");
  });
  get("clear").addEventListener("click", () => {
    if (editBoard(Array(COLS * ROWS).fill(null))) announce("軌道已清空。");
  });
  get("undo").addEventListener("click", undo);

  field.addEventListener("click", (event) => editTile(renderer.hitTest(event.clientX, event.clientY)));
  field.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch" || state.mode === "idle") return;
    const tile = renderer.hitTest(event.clientX, event.clientY);
    if (!tile || tile.col !== state.hover?.col || tile.row !== state.hover?.row) {
      state.hover = tile;
      needsDraw = true;
    }
  });
  field.addEventListener("pointerleave", () => {
    state.hover = null;
    needsDraw = true;
  });
  field.addEventListener("focus", () => {
    if (!field.matches(":focus-visible")) return;
    state.keyboard = { col: Math.floor(START.x / CELL), row: 0 };
    needsDraw = true;
  });
  field.addEventListener("blur", () => {
    state.keyboard = null;
    needsDraw = true;
  });
  field.addEventListener("keydown", (event) => {
    if (state.mode !== "build") return;
    const next = state.keyboard ?? { col: Math.floor(START.x / CELL), row: 0 };
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (delta) {
      event.preventDefault();
      state.hover = null;
      state.keyboard = {
        col: Math.max(0, Math.min(COLS - 1, next.col + delta[0])),
        row: Math.max(0, Math.min(ROWS - 1, next.row + delta[1])),
      };
      needsDraw = true;
    } else if (event.key === "Enter" || event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      state.hover = null;
      state.keyboard = next;
      needsDraw = true;
      editTile(next, event.key === "Enter" ? state.selected : "eraser");
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.altKey || event.target.matches("input, textarea, select, [contenteditable]")) return;
    if (state.mode === "build" && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && !event.shiftKey) {
      event.preventDefault();
      undo();
      return;
    }
    if (event.metaKey || event.ctrlKey) return;
    if (event.code === "Space" && !event.target.closest("button, a")) {
      event.preventDefault();
      if (!event.repeat) runAction();
    } else if (state.mode === "build" && /^[1-5]$/.test(event.key)) {
      selectPiece(PIECE_KEYS[Number(event.key) - 1]);
    }
  });

  function frame(time) {
    const elapsed = lastTime === null ? 0 : Math.min((time - lastTime) / 1000, 0.05);
    lastTime = time;
    const game = games[state.mode];
    const inFlight = game.sim.balls.length > 0;
    if (state.mode === "idle" && !idle.paused) {
      let remaining = elapsed * idle.speed;
      while (remaining > 0) {
        const slice = Math.min(remaining, 1 / 60);
        tickIdle(slice);
        remaining -= slice;
      }
    } else if (state.mode === "build" && inFlight) {
      build.sim.step(elapsed);
    }
    if (needsDraw || (inFlight && !(state.mode === "idle" && idle.paused))) {
      renderer.draw(time);
      needsDraw = false;
    }
    requestAnimationFrame(frame);
  }

  new ResizeObserver(() => { needsDraw = true; }).observe(field);
  motion.addEventListener("change", (event) => {
    state.reducedMotion = event.matches;
    needsDraw = true;
  });
  document.addEventListener("visibilitychange", () => { lastTime = null; });
  syncMode();
  syncBuild();
  requestAnimationFrame(frame);
})();
