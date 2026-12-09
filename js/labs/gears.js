(() => {
  "use strict";

  // Gear lab: two meshing gears. The driven gear turns N₁/N₂ times as fast as
  // the driver, and (ignoring friction) delivers N₂/N₁ times the torque.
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
    const out = el("output", "", `${value}${unit}`);
    out.htmlFor = id;
    head.append(el("span", "", label), out);
    const input = el("input");
    Object.assign(input, { type: "range", id, min, max, step, value });
    wrap.append(head, input);
    return { wrap, input, out, unit };
  }

  function readout(label) {
    const item = el("div");
    const value = el("dd", "", "—");
    item.append(el("dt", "", label), value);
    return { item, value };
  }

  function mount(root) {
    const body = root.querySelector(".lab-body") ?? root;
    const uid = Math.random().toString(36).slice(2, 7);
    const view = el("div", "lab-view");
    const canvas = el("canvas", "lab-canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "兩個互相咬合的齒輪，左邊是主動輪，右邊是從動輪");
    const hud = el("div", "lab-hud");
    const hudDriver = el("span", "", "");
    const hudDriven = el("span", "", "");
    hud.append(hudDriver, hudDriven);
    view.append(canvas, hud);

    const panel = el("div", "lab-panel");
    const driverTeeth = control("主動輪齒數 N₁", `gear-a-${uid}`, 8, 40, 1, 22, " 齒");
    const drivenTeeth = control("從動輪齒數 N₂", `gear-b-${uid}`, 8, 40, 1, 13, " 齒");
    const rpm = control("主動輪轉速", `gear-rpm-${uid}`, 4, 40, 1, 12, " rpm");
    const values = el("dl", "lab-readout");
    const speedOut = readout("轉速倍率 ω₂ / ω₁");
    const torqueOut = readout("扭力倍率 τ₂ / τ₁");
    const drivenOut = readout("從動輪轉速");
    values.append(speedOut.item, torqueOut.item, drivenOut.item);
    const theory = el("p", "lab-theory");
    theory.setAttribute("aria-live", "polite");
    const actions = el("div", "lab-actions");
    const play = el("button", "btn btn--sm");
    play.type = "button";
    const preset = el("button", "btn btn--sm btn--ghost", "套用機台 22 : 13");
    preset.type = "button";
    actions.append(play, preset);
    panel.append(driverTeeth.wrap, drivenTeeth.wrap, rpm.wrap, values, theory, actions);
    body.append(view, panel);

    const ctx = canvas.getContext("2d");
    let width = 0;
    let heightPx = 0;
    let angle = 0;
    let turns = 0;
    let running = !reduced.matches;
    let visible = true;
    let last = null;

    const n1 = () => Number(driverTeeth.input.value);
    const n2 = () => Number(drivenTeeth.input.value);
    const omega = () => (Number(rpm.input.value) * Math.PI * 2) / 60;

    function gearPath(cx, cy, teeth, pitchRadius, module, rotation) {
      const tip = pitchRadius + module;
      const root = pitchRadius - 1.25 * module;
      const pitch = (Math.PI * 2) / teeth;
      ctx.beginPath();
      for (let i = 0; i < teeth; i++) {
        const a = rotation + i * pitch;
        const points = [
          [root, a - pitch * 0.5],
          [root, a - pitch * 0.27],
          [tip, a - pitch * 0.13],
          [tip, a + pitch * 0.13],
          [root, a + pitch * 0.27],
        ];
        points.forEach(([radius, theta], index) => {
          const x = cx + radius * Math.cos(theta);
          const y = cy + radius * Math.sin(theta);
          if (i === 0 && index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
      }
      ctx.closePath();
    }

    function drawGear(cx, cy, teeth, pitchRadius, module, rotation, palette, label) {
      gearPath(cx, cy, teeth, pitchRadius, module, rotation);
      const gradient = ctx.createRadialGradient(cx - pitchRadius * 0.3, cy - pitchRadius * 0.4, pitchRadius * 0.1, cx, cy, pitchRadius + module);
      gradient.addColorStop(0, palette[0]);
      gradient.addColorStop(1, palette[1]);
      ctx.fillStyle = gradient;
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = palette[2];
      ctx.stroke();
      // Lightening holes
      const holes = teeth >= 16 ? 5 : 3;
      const holeRadius = Math.max(3, pitchRadius * 0.17);
      for (let i = 0; i < holes; i++) {
        const a = rotation + (i * Math.PI * 2) / holes + Math.PI / holes;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * pitchRadius * 0.52, cy + Math.sin(a) * pitchRadius * 0.52, holeRadius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(11,14,52,0.9)";
        ctx.fill();
        ctx.strokeStyle = palette[2];
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // Axle
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(5, pitchRadius * 0.14), 0, Math.PI * 2);
      ctx.fillStyle = "#3a2a1c";
      ctx.fill();
      ctx.strokeStyle = "#f2d28a";
      ctx.lineWidth = 2;
      ctx.stroke();
      // Marker so turns are easy to count
      const mx = cx + Math.cos(rotation) * pitchRadius * 0.8;
      const my = cy + Math.sin(rotation) * pitchRadius * 0.8;
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(4, module * 0.7), 0, Math.PI * 2);
      ctx.fillStyle = palette[3];
      ctx.shadowColor = palette[3];
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(214,209,236,0.85)";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, cx, cy + pitchRadius + module + 22);
      ctx.textAlign = "left";
    }

    function draw() {
      if (!width) return;
      ctx.clearRect(0, 0, width, heightPx);
      const a = n1();
      const b = n2();
      const margin = 18;
      const module = Math.min((width - margin * 2) / (a + b + 4.5), (heightPx - margin * 2 - 30) / (Math.max(a, b) + 2.5));
      const r1 = (module * a) / 2;
      const r2 = (module * b) / 2;
      const total = r1 + r2;
      const cy = (heightPx - 24) / 2 + 4;
      const c1 = width / 2 - total / 2;
      const c2 = c1 + total;
      const rotation2 = Math.PI + Math.PI / b - angle * (a / b);
      drawGear(c1, cy, a, r1, module, angle, ["#ffe6a8", "#b9802f", "#6b4818", "#7fd8ff"], `主動輪 N₁ = ${a}`);
      drawGear(c2, cy, b, r2, module, rotation2, ["#fff3dc", "#c99a5e", "#7a5428", "#ef8fb3"], `從動輪 N₂ = ${b}`);
      // Direction hints
      ctx.strokeStyle = "rgba(242,210,138,0.55)";
      ctx.lineWidth = 1.5;
      for (const [cx, radius, clockwise] of [[c1, r1, true], [c2, r2, false]]) {
        const ring = radius + module + 8;
        const start = clockwise ? -Math.PI * 0.85 : -Math.PI * 0.15;
        const end = clockwise ? -Math.PI * 0.55 : -Math.PI * 0.45;
        ctx.beginPath();
        ctx.arc(cx, cy, ring, Math.min(start, end), Math.max(start, end));
        ctx.stroke();
        const tipAngle = end;
        const tx = cx + Math.cos(tipAngle) * ring;
        const ty = cy + Math.sin(tipAngle) * ring;
        const dir = clockwise ? 1 : -1;
        const tangentX = -Math.sin(tipAngle) * dir;
        const tangentY = Math.cos(tipAngle) * dir;
        ctx.fillStyle = "rgba(242,210,138,0.8)";
        ctx.beginPath();
        ctx.moveTo(tx + tangentX * 7, ty + tangentY * 7);
        ctx.lineTo(tx - tangentX * 3 - tangentY * 4, ty - tangentY * 3 + tangentX * 4);
        ctx.lineTo(tx - tangentX * 3 + tangentY * 4, ty - tangentY * 3 - tangentX * 4);
        ctx.closePath();
        ctx.fill();
      }
    }

    function update() {
      const a = n1();
      const b = n2();
      const speedRatio = a / b;
      const driverRpm = Number(rpm.input.value);
      driverTeeth.out.textContent = `${a} 齒`;
      drivenTeeth.out.textContent = `${b} 齒`;
      rpm.out.textContent = `${driverRpm} rpm`;
      speedOut.value.textContent = `× ${fmt(speedRatio)}`;
      torqueOut.value.textContent = `× ${fmt(1 / speedRatio)}`;
      drivenOut.value.textContent = `${fmt(driverRpm * speedRatio, 1)} rpm`;
      const verdict = a > b ? "從動輪轉得比較快，但扭力變小——用力氣換速度。"
        : a < b ? "從動輪轉得比較慢，但扭力變大——用速度換力氣。"
        : "兩個齒輪一樣大，轉速和扭力都不變，只是轉向相反。";
      theory.innerHTML = `<var>ω</var>₂ / <var>ω</var>₁ = <var>N</var>₁ / <var>N</var>₂ = ${a} / ${b} ≈ <b>${fmt(speedRatio)}</b>。${verdict}功率 <var>P</var> = <var>τω</var> 前後不變（忽略摩擦）。`;
      hudDriver.textContent = `主動輪 ${fmt(turns, 1)} 圈`;
      hudDriven.textContent = `從動輪 ${fmt(turns * speedRatio, 1)} 圈`;
    }

    function setPlayLabel() {
      play.textContent = running ? "暫停" : "轉動";
    }

    function frame(time) {
      if (!running || !visible) return;
      const dt = last === null ? 0 : Math.min(0.05, (time - last) / 1000);
      last = time;
      angle += omega() * dt;
      turns += (omega() * dt) / (Math.PI * 2);
      draw();
      update();
      requestAnimationFrame(frame);
    }

    function start() {
      if (!running || !visible) return;
      last = null;
      requestAnimationFrame(frame);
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

    function changed() {
      turns = 0;
      update();
      draw();
    }

    play.addEventListener("click", () => {
      running = !running;
      setPlayLabel();
      if (running && reduced.matches) {
        // Reduced motion: step a quarter turn per press instead of animating.
        angle += Math.PI / 2;
        turns += 0.25;
        running = false;
        play.textContent = "轉 1/4 圈";
        update();
        draw();
        return;
      }
      start();
    });
    preset.addEventListener("click", () => {
      driverTeeth.input.value = 22;
      drivenTeeth.input.value = 13;
      changed();
    });
    for (const input of [driverTeeth.input, drivenTeeth.input]) input.addEventListener("input", changed);
    rpm.input.addEventListener("input", update);

    new ResizeObserver(resize).observe(canvas);
    new IntersectionObserver(([entry]) => {
      const was = visible;
      visible = entry.isIntersecting;
      if (visible && !was) start();
    }).observe(view);
    if (reduced.matches) play.textContent = "轉 1/4 圈";
    else setPlayLabel();
    update();
    resize();
    start();
  }

  function init() { document.querySelectorAll('[data-lab="gears"]').forEach(mount); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
