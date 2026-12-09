(() => {
  "use strict";

  // Energy ramp lab: a marble on a U-shaped track with adjustable height and friction.
  const G = 9.8;
  const MASS = 0.02; // 20 g marble
  const HALF_WIDTH = 1; // metres
  const MAX_HEIGHT = 0.5;
  const curve = (x) => MAX_HEIGHT * x * x;
  const slope = (x) => 2 * MAX_HEIGHT * x;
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
    const name = el("span", "", label);
    const out = el("output", "", `${value} ${unit}`);
    out.htmlFor = id;
    head.append(name, out);
    const input = el("input");
    Object.assign(input, { type: "range", id, min, max, step, value });
    wrap.append(head, input);
    return { wrap, input, out };
  }

  function meter(label, className) {
    const row = el("div", `lab-meter ${className}`);
    const head = el("div", "lab-meter-head");
    const name = el("span", "", label);
    const value = el("span", "lab-meter-value", "0 mJ");
    head.append(name, value);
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
    canvas.setAttribute("aria-label", "U 形軌道上的彈珠，可觀察高度與速度的變化");
    const hud = el("div", "lab-hud");
    const hudHeight = el("span", "", "高度 0.40 m");
    const hudSpeed = el("span", "", "速度 0.00 m/s");
    hud.append(hudHeight, hudSpeed);
    view.append(canvas, hud);

    const panel = el("div", "lab-panel");
    const height = control("起點高度 h", `h-${uid}`, 0.1, 0.5, 0.01, 0.4, "m");
    const friction = control("滾動阻力 μ", `mu-${uid}`, 0, 0.2, 0.01, 0.04, "");
    const rollingWrap = el("label", "lab-check");
    const rolling = el("input");
    rolling.type = "checkbox";
    rolling.checked = true;
    rollingWrap.append(rolling, el("span", "", "計入轉動動能（實心球）"));
    const meters = el("div", "lab-meters");
    const U = meter("位能 U = mgh", "is-potential");
    const K = meter("動能 K", "is-kinetic");
    const Q = meter("熱與聲音（損耗）", "is-heat");
    meters.append(U.row, K.row, Q.row);
    const total = el("p", "lab-total");
    const actions = el("div", "lab-actions");
    const play = el("button", "btn btn--sm");
    play.type = "button";
    const reset = el("button", "btn btn--sm btn--ghost", "重置");
    reset.type = "button";
    actions.append(play, reset);
    const theory = el("p", "lab-theory");
    panel.append(height.wrap, friction.wrap, rollingWrap, meters, total, theory, actions);
    body.append(view, panel);

    const ctx = canvas.getContext("2d");
    let width = 0;
    let heightPx = 0;
    let ratio = 1;
    let x = 0;
    let v = 0;
    let heat = 0;
    let running = false;
    let last = null;
    let trail = [];

    const factor = () => (rolling.checked ? 1.4 : 1);
    const h0 = () => Number(height.input.value);
    const mu = () => Number(friction.input.value);
    const startX = () => -Math.sqrt(h0() / MAX_HEIGHT) * HALF_WIDTH;

    function setPlayLabel() {
      play.textContent = running ? "暫停" : "放球";
    }

    function resetBall() {
      running = false;
      x = startX();
      v = 0;
      heat = 0;
      trail = [];
      last = null;
      setPlayLabel();
      update();
      draw();
    }

    function energies() {
      const y = curve(x);
      const potential = MASS * G * y;
      const kinetic = 0.5 * MASS * v * v * factor();
      return { y, potential, kinetic, total: MASS * G * h0() };
    }

    function step(dt) {
      const s = slope(x);
      const norm = Math.sqrt(1 + s * s);
      const sin = s / norm;
      const cos = 1 / norm;
      const k = factor();
      let a = -G * sin / k;
      const resist = mu() * G * cos / k;
      if (Math.abs(v) < 1e-4) {
        if (Math.abs(G * sin / k) <= resist) { v = 0; return false; }
        a += Math.sign(sin) * resist;
      } else {
        a -= Math.sign(v) * resist;
      }
      const before = v;
      v += a * dt;
      if (before !== 0 && Math.sign(v) !== Math.sign(before) && Math.abs(G * sin / k) <= resist) v = 0;
      const ds = v * dt;
      heat += MASS * resist * k * Math.abs(ds);
      x += ds * cos;
      if (Math.abs(x) > HALF_WIDTH) {
        x = Math.sign(x) * HALF_WIDTH;
        v = 0;
      }
      return true;
    }

    function update() {
      const { y, potential, kinetic, total: whole } = energies();
      const scale = Math.max(whole, 1e-9);
      const lost = Math.max(0, whole - potential - kinetic);
      for (const [m, value] of [[U, potential], [K, kinetic], [Q, lost]]) {
        m.value.textContent = `${fmt(value * 1000, 1)} mJ`;
        m.fill.style.width = `${Math.min(100, (value / scale) * 100)}%`;
      }
      total.textContent = `總能量 ${fmt(whole * 1000, 1)} mJ（質量 20 g）`;
      hudHeight.textContent = `高度 ${fmt(y)} m`;
      hudSpeed.textContent = `速度 ${fmt(Math.abs(v))} m/s`;
      const ideal = Math.sqrt((2 * G * h0()) / factor());
      theory.innerHTML = `無摩擦時，谷底速度 <var>v</var> = √(2<var>gh</var>${rolling.checked ? " ÷ 1.4" : ""}) = <b>${fmt(ideal)} m/s</b>`;
      height.out.textContent = `${fmt(h0())} m`;
      friction.out.textContent = fmt(mu());
    }

    function project(px, py) {
      const pad = 26;
      const usableW = width - pad * 2;
      const usableH = heightPx - pad * 2;
      const sx = width / 2 + (px / HALF_WIDTH) * (usableW / 2);
      const sy = heightPx - pad - (py / MAX_HEIGHT) * usableH * 0.86;
      return [sx, sy];
    }

    function draw() {
      if (!width) return;
      ctx.clearRect(0, 0, width, heightPx);
      // Grid
      ctx.strokeStyle = "rgba(242,210,138,0.07)";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 5; i++) {
        const [, gy] = project(0, (MAX_HEIGHT / 5) * i);
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
        ctx.fillStyle = "rgba(214,209,236,0.45)";
        ctx.font = "11px system-ui, sans-serif";
        ctx.fillText(`${fmt((MAX_HEIGHT / 5) * i, 1)} m`, 6, gy - 4);
      }
      // Release height line
      const [, ry] = project(0, h0());
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = "rgba(127,216,255,0.55)";
      ctx.beginPath();
      ctx.moveTo(0, ry);
      ctx.lineTo(width, ry);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(127,216,255,0.85)";
      // Centred over the valley, where the U-shaped track is far below the line.
      ctx.textAlign = "center";
      ctx.fillText(`起點高度 ${fmt(h0())} m`, width / 2, ry - 6);
      ctx.textAlign = "start";
      // Track
      ctx.lineCap = "round";
      for (const [w, color] of [[10, "rgba(70,42,20,0.9)"], [6, "#d9a35e"], [1.5, "rgba(255,240,200,0.6)"]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.beginPath();
        for (let i = 0; i <= 120; i++) {
          const px = -HALF_WIDTH + (2 * HALF_WIDTH * i) / 120;
          const [sx, sy] = project(px, curve(px));
          if (i === 0) ctx.moveTo(sx, sy + 7);
          else ctx.lineTo(sx, sy + 7);
        }
        ctx.stroke();
      }
      // Trail
      for (let i = 0; i < trail.length; i++) {
        const [tx, ty] = trail[i];
        ctx.fillStyle = `rgba(255,210,140,${(i / trail.length) * 0.5})`;
        ctx.beginPath();
        ctx.arc(tx, ty, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // Ball
      const [bx, by] = project(x, curve(x));
      const radius = 9;
      const gradient = ctx.createRadialGradient(bx - 3, by - 4, 1, bx, by, radius);
      gradient.addColorStop(0, "#ffffff");
      gradient.addColorStop(0.3, "#bfe9ff");
      gradient.addColorStop(1, "#4e47c4");
      ctx.fillStyle = gradient;
      ctx.shadowColor = "rgba(127,216,255,0.7)";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(bx, by - 1, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    function frame(time) {
      if (!running) return;
      const dt = last === null ? 0 : Math.min(0.05, (time - last) / 1000);
      last = time;
      let moving = true;
      const slices = Math.max(1, Math.ceil(dt * 400));
      for (let i = 0; i < slices && moving; i++) moving = step(dt / slices);
      const [bx, by] = project(x, curve(x));
      trail.push([bx, by - 1]);
      if (trail.length > 50) trail.shift();
      update();
      draw();
      if (!moving && Math.abs(v) < 1e-4 && Math.abs(x) < 0.02) {
        running = false;
        setPlayLabel();
        return;
      }
      requestAnimationFrame(frame);
    }

    function resize() {
      ratio = Math.min(devicePixelRatio || 1, 2);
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
      } else {
        if (Math.abs(x) < 0.02 && Math.abs(v) < 1e-4) resetBall();
        running = true;
        last = null;
        requestAnimationFrame(frame);
      }
      setPlayLabel();
    });
    reset.addEventListener("click", resetBall);
    height.input.addEventListener("input", resetBall);
    friction.input.addEventListener("input", update);
    rolling.addEventListener("change", () => { update(); });

    new ResizeObserver(resize).observe(canvas);
    resetBall();
    resize();
  }

  function init() { document.querySelectorAll('[data-lab="energy"]').forEach(mount); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
