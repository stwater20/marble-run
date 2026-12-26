(() => {
  "use strict";

  const BALL_RADIUS = 0.18;
  const LIFT = Object.freeze({ x: -4.2, z: 0.65, bottom: 0.85, top: 5.9, speed: 1.82 });
  const PORTS = [
    [LIFT.x, LIFT.top, LIFT.z],
    [-1.4, 4.9, -2.5],
    [3.85, 3.65, -1.65],
    [3.15, 2.15, 2],
    [-0.4, 1.38, 2.8],
    [LIFT.x, LIFT.bottom, LIFT.z],
  ].map(Object.freeze);

  const PARTS = Object.freeze({
    rail: Object.freeze({ label: "直線坡", color: "#ec6657", description: "平順下坡，讓彈珠加速。" }),
    sweep: Object.freeze({ label: "大彎道", color: "#469ed6", description: "從外側繞過平台轉角。" }),
    wave: Object.freeze({ label: "波浪道", color: "#f3ad3e", description: "擺過兩道彎，再滑向下一段。" }),
    helix: Object.freeze({ label: "螺旋道", color: "#55ad91", description: "沿立柱繞一圈，再滑往低處。" }),
    loop: Object.freeze({ label: "垂直翻轉", color: "#ed7751", description: "讓高速彈珠倒著翻過一整圈。" }),
  });

  const SLOTS = [
    { label: "出發坡", options: ["rail", "sweep", "wave"], anchor: [-3.02, 5.47, -0.83] },
    { label: "高台", options: ["loop", "rail", "sweep", "wave"], anchor: [0.89, 5.3, -2.3] },
    { label: "轉角", options: ["sweep", "rail", "wave"], anchor: [4.24, 2.97, 0.1] },
    { label: "前台", options: ["helix", "rail", "sweep", "wave"], anchor: [1.56, 2.06, 2.15] },
    { label: "回流", options: ["wave", "rail", "sweep"], anchor: [-2.17, 1.26, 2.02] },
  ].map((slot, index) => Object.freeze({
    index,
    label: slot.label,
    from: PORTS[index],
    to: PORTS[index + 1],
    options: Object.freeze(slot.options),
    anchor: Object.freeze(slot.anchor),
  }));

  const IDLE_LAYOUTS = [
    ["rail", "loop", "sweep", "helix", "wave"],
    ["sweep", "loop", "wave", "helix", "rail"],
    ["wave", "loop", "rail", "helix", "sweep"],
    ["rail", "wave", "sweep", "helix", "rail"],
    ["sweep", "loop", "rail", "wave", "wave"],
  ];

  const MAX_BALLS = 12;
  const BALL_SPACING = BALL_RADIUS * 3.1;
  const START_SPEED = 3.9;
  const GRAVITY = 13.5;
  const TAU = Math.PI * 2;

  function defaultLayout() {
    return IDLE_LAYOUTS[0].slice();
  }

  function idleLayout(level = 1) {
    const index = Number.isFinite(level) ? Math.max(0, Math.trunc(level) - 1) : 0;
    return IDLE_LAYOUTS[index % IDLE_LAYOUTS.length].slice();
  }

  function sanitizeLayout(raw) {
    const sample = defaultLayout();
    if (!Array.isArray(raw) || raw.length !== SLOTS.length) return sample;
    return SLOTS.map(({ index, options }) => {
      const part = raw[index];
      return part === null || options.includes(part) ? part : sample[index];
    });
  }

  function add(point, delta, scale = 1) {
    return [point[0] + delta[0] * scale, point[1] + delta[1] * scale, point[2] + delta[2] * scale];
  }

  function direction(from, to) {
    const dx = to[0] - from[0];
    const dz = to[2] - from[2];
    const length = Math.hypot(dx, dz);
    return [dx / length, 0, dz / length];
  }

  function tangent(port) {
    return direction(PORTS[Math.max(0, port - 1)], PORTS[Math.min(PORTS.length - 1, port + 1)]);
  }

  function controls(slot) {
    const { index, from, to } = slot;
    const reach = Math.hypot(to[0] - from[0], to[2] - from[2]) * 0.29;
    const slope = (from[1] - to[1]) * 0.29;
    const first = add(from, tangent(index), reach);
    const last = add(to, tangent(index + 1), -reach);
    first[1] -= slope;
    last[1] += slope;
    return [first, last];
  }

  function cubic(start, first, last, end, t) {
    const remaining = 1 - t;
    const startWeight = remaining ** 3;
    const firstWeight = 3 * remaining ** 2 * t;
    const lastWeight = 3 * remaining * t ** 2;
    const endWeight = t ** 3;
    return start.map((value, index) => value * startWeight + first[index] * firstWeight + last[index] * lastWeight + end[index] * endWeight);
  }

  function sample(segments, pointAt) {
    return Array.from({ length: segments + 1 }, (_, index) => pointAt(index / segments));
  }

  function localSpace(slot) {
    const along = direction(slot.from, slot.to);
    const normal = [-along[2], 0, along[0]];
    const span = Math.hypot(slot.to[0] - slot.from[0], slot.to[2] - slot.from[2]);
    const point = (forward, height, sideways = 0) => [
      slot.from[0] + forward * along[0] + sideways * normal[0],
      height,
      slot.from[2] + forward * along[2] + sideways * normal[2],
    ];
    return { along, normal, span, point };
  }

  function shapedRail(slot, key) {
    const { from, to } = slot;
    const [first, last] = controls(slot);
    const { normal, span } = localSpace(slot);
    const bend = Math.min(1.15, span * 0.2);
    return sample(36, (t) => {
      const p = cubic(from, first, last, to, t);
      const envelope = Math.sin(Math.PI * t) ** 2;
      if (key === "sweep") return add(p, normal, -bend * envelope);
      if (key === "wave") {
        const ripple = Math.sin(TAU * t) * envelope;
        p[1] += 0.24 * ripple;
        return add(p, normal, bend * ripple);
      }
      return p;
    });
  }

  function joinedCoil(slot, pointAt, along, entryReach, exitReach) {
    const start = pointAt(0);
    const end = pointAt(1);
    const [first, last] = controls(slot);
    const approach = add(start, along, -entryReach);
    const departure = add(end, along, exitReach);
    approach[1] += 0.03;
    departure[1] -= 0.03;
    return [
      ...sample(24, (t) => cubic(slot.from, first, approach, start, t)),
      ...sample(72, pointAt).slice(1),
      ...sample(24, (t) => cubic(end, departure, last, slot.to, t)).slice(1),
    ];
  }

  function verticalLoop(slot) {
    const { along, span, point } = localSpace(slot);
    const radius = 1.12;
    return joinedCoil(slot, (t) => {
      const angle = TAU * t;
      const forward = span * 0.3 + 0.88 * t + radius * Math.sin(angle);
      const height = 3.53 + radius * (1 - Math.cos(angle)) - 0.24 * t;
      return point(forward, height, 0.03 + 0.5 * t);
    }, along, 0.67, 0.63);
  }

  function horizontalHelix(slot) {
    const { along, span, point } = localSpace(slot);
    const radius = 0.7;
    return joinedCoil(slot, (t) => {
      const angle = TAU * t;
      const forward = span * 0.37 + 0.56 * t + radius * Math.sin(angle);
      return point(forward, 2.03 - 0.49 * t, 0.04 + radius * (1 - Math.cos(angle)));
    }, along, 0.44, 0.46);
  }

  function makePath(points) {
    const offsets = [0];
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1];
      const b = points[index];
      offsets.push(offsets[index - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    return { points, offsets, length: offsets.at(-1) };
  }

  function buildRoute(raw) {
    const layout = sanitizeLayout(raw);
    const sections = SLOTS.map((slot) => {
      const key = layout[slot.index];
      let points = [];
      if (key === "loop") points = verticalLoop(slot);
      else if (key === "helix") points = horizontalHelix(slot);
      else if (key) points = shapedRail(slot, key);
      return { index: slot.index, key, anchor: slot.anchor, ...makePath(points) };
    });
    return routeWithLift(sections, !layout.includes(null));
  }

  function routeWithLift(sections, closed, dropDirection) {
    const lift = makePath([PORTS.at(-1).slice(), PORTS[0].slice()]);
    const sectionStarts = [];
    let trackLength = 0;
    for (const section of sections) {
      sectionStarts.push(trackLength);
      trackLength += section.length;
    }
    return { sections, lift, sectionStarts, trackLength, length: trackLength + lift.length, closed, dropDirection };
  }

  function buildPathRoute(sections, { closed = false, dropDirection } = {}) {
    const measured = sections.map((section) => ({ ...section, ...makePath(section.points) }));
    return routeWithLift(measured, closed, dropDirection);
  }

  function positionAt(path, position) {
    const { points, offsets } = path;
    let low = 0;
    let high = offsets.length - 1;
    while (low + 1 < high) {
      const mid = (low + high) >> 1;
      if (offsets[mid] > position) high = mid;
      else low = mid;
    }
    const a = points[low];
    const b = points[high];
    const span = offsets[high] - offsets[low];
    const fraction = span ? (position - offsets[low]) / span : 0;
    return [
      a[0] + (b[0] - a[0]) * fraction,
      a[1] + (b[1] - a[1]) * fraction,
      a[2] + (b[2] - a[2]) * fraction,
    ];
  }

  function put(ball, point) {
    [ball.x, ball.y, ball.z] = point;
  }

  class Simulation {
    constructor(route, { onLap = () => {}, onDrop = () => {} } = {}) {
      this.route = route;
      this.onLap = onLap;
      this.onDrop = onDrop;
      this.balls = [];
      this.repeat = true;
      this.nextId = 0;
    }

    setRoute(route) {
      this.clear();
      this.route = route;
    }

    clear() {
      this.balls.length = 0;
    }

    returnsToStart() {
      return this.repeat && this.route.closed !== false;
    }

    spawn(palette, startPhase = "track") {
      if (this.balls.length >= MAX_BALLS) return false;
      const phase = startPhase === "lift" ? "lift" : "track";
      const start = phase === "lift" ? this.route.trackLength : 0;
      const pocketOccupied = this.balls.some((ball) => {
        if (ball.phase === "fall") return false;
        const gap = Math.abs(this.progress(ball) - start);
        return gap < BALL_SPACING || (this.returnsToStart() && this.route.length - gap < BALL_SPACING);
      });
      if (pocketOccupied) return false;
      const id = this.nextId++;
      const colors = globalThis.MarbleBox?.marbles.length ?? 6;
      const color = Number.isFinite(palette) ? ((Math.trunc(palette) % colors) + colors) % colors : id % colors;
      const ball = {
        id, palette: color, phase, section: 0, offset: 0, distance: 0,
        speed: phase === "lift" ? LIFT.speed : START_SPEED,
        vx: 0, vy: 0, vz: 0,
      };
      put(ball, phase === "lift" ? PORTS.at(-1) : PORTS[0]);
      this.balls.push(ball);
      return true;
    }

    progress(ball) {
      const sectionStart = ball.phase === "lift" ? this.route.trackLength : this.route.sectionStarts[ball.section];
      return (sectionStart ?? 0) + ball.offset;
    }

    openTravel(ball, maximum) {
      const progress = this.progress(ball);
      let travel = maximum;
      for (const other of this.balls) {
        if (other === ball || other.phase === "fall") continue;
        let separation = this.progress(other) - progress;
        if (separation < 0 && this.returnsToStart()) separation += this.route.length;
        if (separation >= 0) travel = Math.min(travel, Math.max(0, separation - BALL_SPACING));
      }
      return travel;
    }

    step(dt) {
      if (!Number.isFinite(dt) || dt <= 0 || !this.balls.length) return;
      const elapsed = Math.min(dt, 0.12);
      const slices = Math.ceil(elapsed * 120);
      const slice = elapsed / slices;
      for (let iteration = 0; iteration < slices; iteration++) {
        for (let index = this.balls.length - 1; index >= 0; index--) {
          const ball = this.balls[index];
          if (!ball) continue;
          if (ball.phase === "fall") this.fall(ball, slice);
          else if (ball.phase === "lift") this.lift(ball, slice);
          else this.roll(ball, slice);
        }
      }
    }

    remove(ball) {
      const index = this.balls.indexOf(ball);
      if (index !== -1) this.balls.splice(index, 1);
    }

    beginFall(ball) {
      const [x, , z] = this.route.dropDirection ?? tangent(ball.section);
      ball.phase = "fall";
      ball.vx = x * Math.min(3.7, ball.speed);
      ball.vy = -0.6;
      ball.vz = z * Math.min(3.7, ball.speed);
    }

    fall(ball, dt) {
      ball.vy -= GRAVITY * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.z += ball.vz * dt;
      if (ball.y < BALL_RADIUS + 0.3) {
        this.remove(ball);
        this.onDrop(ball);
      }
    }

    lift(ball, dt) {
      const path = this.route.lift;
      const travel = this.openTravel(ball, Math.min(path.length - ball.offset, LIFT.speed * dt));
      ball.offset += travel;
      ball.distance += travel;
      put(ball, positionAt(path, ball.offset));
      if (ball.offset >= path.length) {
        ball.phase = "track";
        ball.section = 0;
        ball.offset = 0;
        ball.speed = START_SPEED;
      }
    }

    roll(ball, dt) {
      const section = this.route.sections[ball.section];
      if (!section?.length) {
        this.beginFall(ball);
        return;
      }
      const ahead = Math.min(section.length, ball.offset + 0.065);
      const rise = positionAt(section, ahead)[1] - ball.y;
      const inclination = rise / Math.max(0.002, ahead - ball.offset);
      const acceleration = -GRAVITY * inclination - 0.22;
      ball.speed = Math.max(0.95, Math.min(10.5, ball.speed + acceleration * dt));
      let travel = this.openTravel(ball, ball.speed * dt);
      while (travel > 0) {
        const path = this.route.sections[ball.section];
        const remaining = path.length - ball.offset;
        const advance = Math.min(remaining, travel);
        ball.offset += advance;
        ball.distance += advance;
        put(ball, positionAt(path, ball.offset));
        if (ball.offset < path.length) return;
        travel -= advance;
        if (ball.section === this.route.sections.length - 1) {
          if (this.route.closed === false) {
            this.beginFall(ball);
            return;
          }
          ball.phase = "lift";
          ball.section = 0;
          ball.offset = 0;
          ball.speed = LIFT.speed;
          if (!this.repeat) this.remove(ball);
          this.onLap(ball);
          return;
        }
        ball.section++;
        ball.offset = 0;
        if (!this.route.sections[ball.section].length) {
          this.beginFall(ball);
          return;
        }
      }
    }
  }

  globalThis.MarbleCircuit = Object.freeze({
    BALL_RADIUS, LIFT, PARTS, SLOTS: Object.freeze(SLOTS),
    defaultLayout, idleLayout, sanitizeLayout, buildRoute, buildPathRoute, Simulation,
  });
})();
