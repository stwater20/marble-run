(() => {
  "use strict";

  // Vertical loop lab: release a marble from height h (in loop radii R) and see
  // whether it makes it over the top. Speeds come from energy conservation and
  // the normal force from N/m = v²/R + g·cosθ, with θ measured from the bottom.
  const G = 9.8;
  const R = 0.5; // loop radius in metres
  const TIME_SCALE = 0.45; // slow motion so the loop is easy to follow
  const RAMP = 38 * Math.PI / 180;
  const FLAT = 0.6 * R;
  const EXIT = 2.2 * R;
  const MAX_H = 4;
  const STEP = 1 / 900;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const fmt = (value, digits = 2) => value.toFixed(digits);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function control(label, id, min, max, step, value, unit) {
    const wrap = el("label", "lab-control");
    wrap.htmlFor = id;
    const head = el("span", "lab-control-head");
    const out = el("output", "", `${value} ${unit}`);
    out.htmlFor = id;
    head.append(el("span", "", label), out);
    const input = el("input");
    Object.assign(input, { type: "range", id, min, max, step, value });
    wrap.append(head, input);
    return { wrap, input, out };
  }

  function meter(label, className) {
    const row = el("div", `lab-meter ${className}`);
    const head = el("div", "lab-meter-head");
    const value = el("span", "lab-meter-value", "—");
    head.append(el("span", "", label), value);
    const track = el("div", "lab-meter-track");
    const fill = el("i");
    track.append(fill);
    row.append(head, track);
    return { row, value, fill };
  }

  function mount(root) {
    const body = root.querySelector(".lab-body") ?? root;
    const uid = Math.random().toString(36).slice(2, 7);
    const view = el("div", "lab-view");
    const canvas = el("canvas", "lab-canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "斜坡接著一個垂直迴圈，彈珠從設定的高度放下，觀察它能否通過迴圈頂點");
    const hud = el("div", "lab-hud");
    const hudHeight = el("span", "", "高度 0.00 R");
    const hudSpeed = el("span", "", "速度 0.00 m/s");
    hud.append(hudHeight, hudSpeed);
    view.append(canvas, hud);

    const panel = el("div", "lab-panel");
    const height = control("起點高度 h", `loop-h-${uid}`, 0.5, MAX_H, 0.05, 2.2, "R");
    const rollingWrap = el("label", "lab-check");
    const rolling = el("input");
    rolling.type = "checkbox";
    rolling.checked = true;
    rollingWrap.append(rolling, el("span", "", "實心彈珠（計入轉動動能）"));
    const meters = el("div", "lab-meters");
    const speedMeter = meter("速度 v", "is-kinetic");
    const normalMeter = meter("軌道推力 N（單位：mg）", "is-potential");
    meters.append(speedMeter.row, normalMeter.row);
    const status = el("p", "lab-status");
    status.setAttribute("aria-live", "polite");
    const theory = el("p", "lab-theory");
    const actions = el("div", "lab-actions");
    const play = el("button", "btn btn--sm");
    play.type = "button";
    const reset = el("button", "btn btn--sm btn--ghost", "重置");
    reset.type = "button";
    actions.append(play, reset);
    panel.append(height.wrap, rollingWrap, meters, status, theory, actions);
    body.append(view, panel);

    const ctx = canvas.getContext("2d");
    let width = 0;
    let heightPx = 0;
    let running = false;
    let visible = true;
    let last = null;
    let sim = null;

    const H = () => Number(height.input.value);
    const k = () => (rolling.checked ? 1.4 : 1);
    const threshold = () => 2 + k() / 2;
    const rampLength = () => (H() * R) / Math.sin(RAMP);
    const loopStart = () => rampLength() + FLAT;
    const loopEnd = () => loopStart() + 2 * Math.PI * R;
    const trackEnd = () => loopEnd() + EXIT;

    // Position, slope (dy/du) and outward info for arc length u along the track.
    function pointAt(u) {
      const ramp = rampLength();
      if (u <= ramp) {
        const along = Math.max(0, u);
        return {
          part: "ramp",
          x: -FLAT - Math.cos(RAMP) * (ramp - along),
          y: Math.sin(RAMP) * (ramp - along),
          slope: -Math.sin(RAMP),
          dir: [Math.cos(RAMP), -Math.sin(RAMP)],
        };
      }
      if (u <= loopStart()) return { part: "flat", x: -FLAT + (u - ramp), y: 0, slope: 0, dir: [1, 0] };
      if (u <= loopEnd()) {
        const theta = (u - loopStart()) / R;
        return {
          part: "loop",
          theta,
          x: R * Math.sin(theta),
          y: R * (1 - Math.cos(theta)),
          slope: Math.sin(theta),
          dir: [Math.cos(theta), Math.sin(theta)],
        };
      }
      return { part: "exit", x: u - loopEnd(), y: 0, slope: 0, dir: [1, 0] };
    }

    function speedAt(y) {
      return Math.sqrt(Math.max(0, (2 * G * (H() * R - y)) / k()));
    }

    function normalOf(point, speed) {
      if (point.part === "ramp") return Math.cos(RAMP);
      if (point.part === "loop") return (speed * speed) / R / G + Math.cos(point.theta);
      return 1;
    }

    function prediction() {
      const h = H();
      const need = threshold();
      if (h >= need) {
        const topSquared = (2 * (h - 2)) / k();
        return { tone: "good", text: `預測：會通過頂點。頂點的 v² 是 gR 的 ${fmt(topSquared)} 倍（至少要 1 倍）。` };
      }
      if (h > 1) {
        const cos = (2 * (1 - h)) / (2 + k());
        const theta = Math.acos(Math.max(-1, Math.min(1, cos)));
        return { tone: "bad", text: `預測：在離底部 ${Math.round(theta * 180 / Math.PI)}°、高度約 ${fmt(1 - cos)}R 的地方脫軌。` };
      }
      return { tone: "bad", text: "預測：高度不超過 R，彈珠爬到一半就會滑回來。" };
    }

    function newSim() {
      const start = pointAt(0);
      return {
        u: 0.0005,
        v: 0.001,
        phase: "track",
        x: start.x,
        y: start.y,
        vx: 0,
        vy: 0,
        inside: false,
        leave: null,
        result: null,
        trail: [],
        normal: Math.cos(RAMP),
        backward: false,
      };
    }

    function finish(state, tone, text) {
      state.phase = "done";
      state.result = { tone, text };
    }

    function advance(state, dt) {
      if (state.phase === "done") return;
      if (state.phase === "air") {
        state.vy -= G * dt;
        state.x += state.vx * dt;
        state.y += state.vy * dt;
        state.normal = 0;
        const distance = Math.hypot(state.x, state.y - R);
        if (distance < R * 0.97) state.inside = true;
        if (state.inside && distance >= R) {
          finish(state, "bad", `在 ${Math.round(state.leave.theta * 180 / Math.PI)}° 處脫軌，騰空後撞回迴圈下緣。速度不夠快，頂點過不去。`);
        } else if (state.y <= 0) {
          state.y = 0;
          finish(state, "bad", "脫軌後掉到地面。");
        }
        return;
      }
      const before = pointAt(state.u);
      const accel = (-G * before.slope) / k();
      state.v += accel * dt;
      state.u += state.v * dt;
      const point = pointAt(state.u);
      const energySpeed = speedAt(point.y);
      if (energySpeed > 1e-6) state.v = Math.sign(state.v || 1) * energySpeed;
      state.x = point.x;
      state.y = point.y;
      state.normal = normalOf(point, energySpeed);
      if (state.v < 0) state.backward = true;
      if (point.part === "loop" && state.normal < 0 && state.v > 0) {
        state.phase = "air";
        state.leave = { x: point.x, y: point.y, theta: point.theta };
        state.vx = point.dir[0] * energySpeed;
        state.vy = point.dir[1] * energySpeed;
        state.inside = false;
        return;
      }
      if (state.backward && state.u < rampLength()) {
        finish(state, "bad", "高度不夠，彈珠沒爬過迴圈的一半就滑回斜坡了。");
      } else if (state.u >= trackEnd()) {
        state.u = trackEnd();
        finish(state, "good", "成功！彈珠通過頂點，繞完一整圈。");
      }
    }

    function run(state, seconds) {
      let rest = seconds;
      while (rest > 0 && state.phase !== "done") {
        const dt = Math.min(STEP, rest);
        advance(state, dt);
        rest -= dt;
      }
    }

    // ---------- Drawing ----------
    let scale = 1;
    let originX = 0;
    let groundY = 0;
    function layout() {
      const left = FLAT + (MAX_H * R) / Math.tan(RAMP) + 0.35 * R;
      const right = EXIT + 0.35 * R;
      const spanX = left + right;
      const spanY = (MAX_H + 0.75) * R;
      scale = Math.min(width / spanX, (heightPx - 16) / spanY);
      originX = (width - spanX * scale) / 2 + left * scale;
      groundY = heightPx - 0.35 * R * scale - 8;
    }
    const sx = (x) => originX + x * scale;
    const sy = (y) => groundY - y * scale;

    function trackPath() {
      ctx.beginPath();
      const steps = 220;
      const end = trackEnd();
      for (let i = 0; i <= steps; i++) {
        const point = pointAt((end * i) / steps);
        if (i === 0) ctx.moveTo(sx(point.x), sy(point.y));
        else ctx.lineTo(sx(point.x), sy(point.y));
      }
    }

    function arrow(x, y, dx, dy, color, label) {
      const length = Math.hypot(dx, dy);
      if (length < 2) return;
      const ux = dx / length;
      const uy = dy / length;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx - ux * 7, y + dy - uy * 7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + dx, y + dy);
      ctx.lineTo(x + dx - ux * 10 - uy * 5, y + dy - uy * 10 + ux * 5);
      ctx.lineTo(x + dx - ux * 10 + uy * 5, y + dy - uy * 10 - ux * 5);
      ctx.closePath();
      ctx.fill();
      if (label) {
        ctx.font = "600 12px system-ui, sans-serif";
        ctx.fillText(label, x + dx + 6, y + dy + 4);
      }
    }

    function draw() {
      if (!width || !sim) return;
      layout();
      ctx.clearRect(0, 0, width, heightPx);
      ctx.font = "11px system-ui, sans-serif";
      for (let level = 1; level <= MAX_H; level++) {
        const y = sy(level * R);
        ctx.strokeStyle = "rgba(242,210,138,0.07)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
        ctx.fillStyle = "rgba(214,209,236,0.45)";
        ctx.fillText(`${level}R`, 6, y - 4);
      }
      // Minimum height and release height guides
      const need = threshold();
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "rgba(242,210,138,0.6)";
      ctx.beginPath();
      ctx.moveTo(0, sy(need * R));
      ctx.lineTo(width, sy(need * R));
      ctx.stroke();
      ctx.strokeStyle = "rgba(127,216,255,0.6)";
      ctx.beginPath();
      ctx.moveTo(0, sy(H() * R));
      ctx.lineTo(width, sy(H() * R));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.fillStyle = "rgba(242,210,138,0.9)";
      ctx.textAlign = "right";
      ctx.fillText(`最低起點 ${need}R`, width - 8, sy(need * R) - 6);
      ctx.fillStyle = "rgba(127,216,255,0.95)";
      ctx.fillText(`起點 ${fmt(H())}R`, width - 8, sy(H() * R) + (Math.abs(H() - need) < 0.2 ? 16 : -6));
      ctx.textAlign = "left";
      // Ground
      ctx.strokeStyle = "rgba(242,210,138,0.18)";
      ctx.beginPath();
      ctx.moveTo(0, groundY + 6);
      ctx.lineTo(width, groundY + 6);
      ctx.stroke();
      // Track
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const [lineWidth, color] of [[10, "rgba(70,42,20,0.9)"], [6, "#d9a35e"], [1.5, "rgba(255,240,200,0.6)"]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.save();
        ctx.translate(0, 6);
        trackPath();
        ctx.stroke();
        ctx.restore();
      }
      // Trail
      sim.trail.forEach(([tx, ty], index) => {
        ctx.fillStyle = `rgba(255,210,140,${((index + 1) / sim.trail.length) * 0.55})`;
        ctx.beginPath();
        ctx.arc(sx(tx), sy(ty), 2, 0, Math.PI * 2);
        ctx.fill();
      });
      // Leave point
      if (sim.leave) {
        const lx = sx(sim.leave.x);
        const ly = sy(sim.leave.y);
        ctx.strokeStyle = "#ff8d7a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(lx, ly, 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#ffb4a6";
        ctx.font = "700 12px system-ui, sans-serif";
        ctx.fillText("脫軌", lx + 14, ly - 8);
      }
      // Ball and forces
      const bx = sx(sim.x);
      const by = sy(sim.y) - 1;
      const point = sim.phase === "air" ? null : pointAt(sim.u);
      if (point && point.part === "loop" && sim.phase !== "done") {
        const towardX = -Math.sin(point.theta);
        const towardY = Math.cos(point.theta); // toward the centre, in world coordinates (y up)
        const length = Math.max(0, sim.normal) * 16;
        arrow(bx, by, towardX * length, -towardY * length, "#8ff0cf", "N");
      }
      if (sim.phase !== "done") arrow(bx, by, 0, 26, "#ef8fb3", "mg");
      const radius = 9;
      const gradient = ctx.createRadialGradient(bx - 3, by - 4, 1, bx, by, radius);
      gradient.addColorStop(0, "#ffffff");
      gradient.addColorStop(0.3, "#bfe9ff");
      gradient.addColorStop(1, "#4e47c4");
      ctx.fillStyle = gradient;
      ctx.shadowColor = "rgba(127,216,255,0.7)";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(bx, by, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    function update() {
      const speed = sim.phase === "air" ? Math.hypot(sim.vx, sim.vy) : Math.abs(sim.v);
      const maxSpeed = Math.sqrt(2 * G * MAX_H * R);
      hudHeight.textContent = `高度 ${fmt(sim.y / R)} R`;
      hudSpeed.textContent = `速度 ${fmt(speed)} m/s`;
      speedMeter.value.textContent = `${fmt(speed)} m/s`;
      speedMeter.fill.style.width = `${Math.min(100, (speed / maxSpeed) * 100)}%`;
      const normal = Math.max(0, sim.normal);
      normalMeter.value.textContent = sim.phase === "air" ? "0（騰空）" : `${fmt(normal, 1)} mg`;
      normalMeter.fill.style.width = `${Math.min(100, (normal / 9) * 100)}%`;
      height.out.textContent = `${fmt(H())} R`;
      const guess = prediction();
      if (sim.result) {
        status.textContent = sim.result.text;
        status.dataset.tone = sim.result.tone;
      } else if (!running && sim.u < 0.01) {
        status.textContent = guess.text;
        status.dataset.tone = guess.tone;
      }
      theory.innerHTML = `頂點不脫軌需要 <var>v</var>² ≥ <var>gR</var>，所以起點至少要 <b>${threshold()}R</b>`
        + `（${rolling.checked ? "實心滾動：2R + 0.7R" : "無摩擦滑動：2R + 0.5R"}）。`;
    }

    function setPlayLabel() {
      play.textContent = running ? "暫停" : sim?.phase === "done" ? "再放一次" : "放球";
    }

    function resetBall() {
      running = false;
      last = null;
      sim = newSim();
      setPlayLabel();
      update();
      draw();
    }

    function record() {
      const tail = sim.trail.at(-1);
      if (!tail || Math.hypot(tail[0] - sim.x, tail[1] - sim.y) > R * 0.04) {
        sim.trail.push([sim.x, sim.y]);
        if (sim.trail.length > 400) sim.trail.shift();
      }
    }

    function frame(time) {
      if (!running || !visible) return;
      const elapsed = last === null ? 0 : Math.min(0.05, (time - last) / 1000);
      last = time;
      const slices = Math.max(1, Math.ceil((elapsed * TIME_SCALE) / 0.004));
      for (let i = 0; i < slices && sim.phase !== "done"; i++) {
        run(sim, (elapsed * TIME_SCALE) / slices);
        record();
      }
      if (sim.phase === "done") running = false;
      update();
      draw();
      setPlayLabel();
      if (running) requestAnimationFrame(frame);
    }

    function instant() {
      // Reduced motion: compute the whole run and show the final state at once.
      let guard = 0;
      while (sim.phase !== "done" && guard < 20000) {
        run(sim, 0.004);
        record();
        guard++;
      }
      update();
      draw();
      setPlayLabel();
    }

    function resize() {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      heightPx = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(heightPx * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    }

    play.addEventListener("click", () => {
      if (running) {
        running = false;
        setPlayLabel();
        return;
      }
      if (sim.phase === "done") resetBall();
      if (reduced.matches) {
        instant();
        return;
      }
      running = true;
      last = null;
      setPlayLabel();
      requestAnimationFrame(frame);
    });
    reset.addEventListener("click", resetBall);
    height.input.addEventListener("input", resetBall);
    rolling.addEventListener("change", resetBall);

    new ResizeObserver(resize).observe(canvas);
    new IntersectionObserver(([entry]) => {
      const was = visible;
      visible = entry.isIntersecting;
      if (visible && !was && running) {
        last = null;
        requestAnimationFrame(frame);
      }
    }).observe(view);
    resetBall();
    resize();
  }

  function init() { document.querySelectorAll('[data-lab="loop"]').forEach(mount); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
