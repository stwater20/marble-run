(() => {
  "use strict";

  const { LIFT, PARTS, SLOTS, buildRoute, buildPathRoute, defaultLayout, sanitizeLayout } = globalThis.MarbleCircuit;
  const BOUNDS = Object.freeze({ minX: -18, maxX: 18, minY: 0.55, maxY: 14, minZ: -18, maxZ: 18 });
  const MAX_PIECES = 60;
  const JOIN_DISTANCE = 0.16;
  const JOIN_HEIGHT = 0.12;
  const JOIN_HEADING = Math.cos(Math.PI / 5);
  const EPSILON = 0.00001;
  const TAU = Math.PI * 2;
  const ID = /^(?!lift$)[A-Za-z0-9_-]{1,80}$/;
  const LIFT_OUT = "lift:out";
  const LIFT_IN = "lift:in";
  const liftTop = Object.freeze([LIFT.x, LIFT.top, LIFT.z]);
  const liftBottom = Object.freeze([LIFT.x, LIFT.bottom, LIFT.z]);

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const smoothstep = (value) => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const wrap = (value) => ((value + Math.PI) % TAU + TAU) % TAU - Math.PI;
  const heading = (direction) => Math.atan2(-direction[2], direction[0]);

  function horizontalDirection(a, b) {
    const x = b[0] - a[0];
    const z = b[2] - a[2];
    const length = Math.hypot(x, z);
    return length ? [x / length, 0, z / length] : [1, 0, 0];
  }

  function rotate(point, yaw) {
    const cosine = Math.cos(yaw);
    const sine = Math.sin(yaw);
    return [cosine * point[0] + sine * point[2], point[1], cosine * point[2] - sine * point[0]];
  }

  function samples(segments, coordinateAt) {
    return Array.from({ length: segments + 1 }, (_, index) => coordinateAt(index / segments));
  }

  function cubic(a, b, c, d, t) {
    const u = 1 - t;
    return a.map((value, axis) => value * u ** 3 + 3 * b[axis] * t * u ** 2 + 3 * c[axis] * t ** 2 * u + d[axis] * t ** 3);
  }

  function coil(pointAt, entryHandle, exitHandle, destination) {
    const start = pointAt(0);
    const end = pointAt(1);
    return [
      ...samples(20, (t) => cubic([0, 0, 0], [0.26, -0.06, 0], entryHandle, start, t)),
      ...samples(60, pointAt).slice(1),
      ...samples(20, (t) => cubic(end, exitHandle, [destination[0] - 0.3, destination[1] + 0.06, destination[2]], destination, t)).slice(1),
    ];
  }

  function track(label, description, key, points, turn = 0) {
    const stable = points.map((point) => Object.freeze(point));
    const heights = stable.map((point) => point[1]);
    return Object.freeze({
      label, description, key, color: PARTS[key]?.color,
      points: Object.freeze(stable),
      minY: Math.min(...heights),
      maxY: Math.max(...heights),
      turn,
    });
  }

  function corner(side) {
    return samples(34, (t) => {
      const angle = Math.PI * t / 2;
      return [1.3 * Math.sin(angle), -0.1125 * t, side * 1.3 * (1 - Math.cos(angle))];
    });
  }

  const CATALOG = Object.freeze({
    straight: track("直軌", "保留速度的平直軌道。", "rail", samples(16, (t) => [2.1 * t, 0, 0])),
    rail: track("下坡", "把彈珠引向更低一層。", "rail", samples(24, (t) => [2.1 * t, -1.15 * t, 0])),
    left: track("左彎", "向左轉九十度，順勢降低高度。", "sweep", corner(-1), -1),
    right: track("右彎", "向右轉九十度，順勢降低高度。", "sweep", corner(1), 1),
    wave: track("波浪軌", "用連續的橫向彎道改變走向。", "wave", samples(40, (t) => [2.65 * t, -0.5 * t, 0.58 * Math.sin(TAU * t) * Math.sin(Math.PI * t) ** 2])),
    // The entry swings out to one side and the ring drifts across to the
    // other over its top, so the leg that comes down passes a full track
    // width beside the way in. Drifting while the track is level keeps the
    // rails from rolling on the steep legs. Both ends keep their old
    // position and heading, so saved and shared layouts still join.
    loop: track("垂直翻轉", "彈珠沿軌道翻轉一整圈。", "loop", coil((t) => {
      const angle = TAU * t;
      const drift = smoothstep((t - 0.3) / 0.4);
      return [1.04 + 0.62 * t + 0.74 * Math.sin(angle), -0.62 + 0.74 * (1 - Math.cos(angle)) - 0.15 * t, -0.3 + 0.57 * drift];
    }, [0.64, -0.59, -0.3], [2.06, -0.8, 0.27], [2.72, -0.98, 0.27])),
    helix: track("螺旋軌", "沿立柱繞行，再滑往較低的軌道。", "helix", coil((t) => {
      const angle = TAU * t;
      return [0.93 + 0.61 * t + 0.6 * Math.sin(angle), -0.22 - 0.62 * t, 0.6 * (1 - Math.cos(angle))];
    }, [0.53, -0.2, 0], [1.94, -0.88, 0], [2.55, -1.04, 0])),
  });

  function importedPart(index, key) {
    const raw = SLOTS.map((slot) => slot.index === index ? key : null);
    const points = buildRoute(raw).sections[index].points;
    const from = points[0];
    const yaw = heading(horizontalDirection(from, points[1]));
    const local = points.map((point) => rotate(point.map((value, axis) => value - from[axis]), -yaw));
    return {
      ...track(PARTS[key].label, PARTS[key].description, key, local),
      origin: Object.freeze(from),
      yaw,
    };
  }

  const imported = new Map(SLOTS.flatMap(({ index, options }) =>
    options.map((key) => [`sample-${index + 1}-${key}`, Object.freeze(importedPart(index, key))])));

  function getPart(type) {
    if (typeof type !== "string") return undefined;
    return Object.hasOwn(CATALOG, type) ? CATALOG[type] : imported.get(type);
  }

  function boundsFor(type) {
    const part = getPart(type);
    if (!part) return { ...BOUNDS };
    return { ...BOUNDS, minY: BOUNDS.minY - part.minY, maxY: BOUNDS.maxY - part.maxY };
  }

  function fromLegacyLayout(layout) {
    return sanitizeLayout(layout).flatMap((key, index) => {
      if (!key) return [];
      const type = `sample-${index + 1}-${key}`;
      const { origin: [x, y, z], yaw } = getPart(type);
      return [{ id: `starter-${index + 1}`, type, x, y, z, yaw }];
    });
  }

  function defaultPieces() {
    return fromLegacyLayout(defaultLayout());
  }

  function cleanPiece(piece) {
    if (!piece || typeof piece.id !== "string" || !ID.test(piece.id) || !getPart(piece.type)) return null;
    const { x, y, z, yaw } = piece;
    if (![x, y, z, yaw].every(Number.isFinite)) return null;
    const bounds = boundsFor(piece.type);
    return {
      id: piece.id, type: piece.type,
      x: clamp(x, bounds.minX, bounds.maxX),
      y: clamp(y, bounds.minY, bounds.maxY),
      z: clamp(z, bounds.minZ, bounds.maxZ),
      yaw: wrap(yaw),
    };
  }

  function sanitizePieces(value) {
    if (!Array.isArray(value)) return defaultPieces();
    const seen = new Set();
    const clean = [];
    for (const candidate of value) {
      const part = cleanPiece(candidate);
      if (!part || seen.has(part.id)) continue;
      seen.add(part.id);
      clean.push(part);
      if (clean.length === MAX_PIECES) break;
    }
    return clean;
  }

  function worldPoints(piece) {
    return (getPart(piece.type)?.points ?? []).map((point) => {
      const [x, y, z] = rotate(point, piece.yaw);
      return [piece.x + x, piece.y + y, piece.z + z];
    });
  }

  function port(id, kind, point, direction, pieceId = null) {
    return { id, kind, point, direction, pieceId, linked: false };
  }

  function localHeadings(part) {
    const { points } = part;
    if (part.turn) return [[1, 0, 0], [0, 0, part.turn]];
    return [horizontalDirection(points[0], points[1]), horizontalDirection(points.at(-2), points.at(-1))];
  }

  function portsFor(piece, points) {
    const { id, type, yaw } = piece;
    const [incoming, outgoing] = localHeadings(getPart(type));
    return [
      port(`${id}:in`, "in", points[0], rotate(incoming, yaw), id),
      port(`${id}:out`, "out", points.at(-1), rotate(outgoing, yaw), id),
    ];
  }

  function isCompatible(out, inlet) {
    if (out.pieceId === inlet.pieceId) return false;
    return !out.pieceId || !inlet.pieceId ||
      out.direction[0] * inlet.direction[0] + out.direction[2] * inlet.direction[2] >= JOIN_HEADING;
  }

  function isJoined(out, inlet) {
    return Math.abs(out.point[1] - inlet.point[1]) <= JOIN_HEIGHT &&
      distance(out.point, inlet.point) <= JOIN_DISTANCE && isCompatible(out, inlet);
  }

  function joins(ports) {
    const candidates = [];
    const outputs = ports.filter(({ kind }) => kind === "out");
    const inputs = ports.filter(({ kind }) => kind === "in");
    for (const out of outputs) {
      for (const input of inputs) {
        if (isJoined(out, input)) candidates.push({ out, input, gap: distance(out.point, input.point) });
      }
    }
    candidates.sort((a, b) => a.gap - b.gap);
    const links = [];
    for (const { out, input } of candidates) {
      if (out.linked || input.linked) continue;
      out.linked = input.linked = true;
      links.push({ from: out.id, to: input.id });
    }
    return links;
  }

  function follow(links) {
    const connections = new Map(links.map(({ from, to }) => [from, to]));
    const ids = [];
    const seen = new Set();
    let end = LIFT_OUT;
    while (connections.has(end)) {
      const next = connections.get(end);
      if (next === LIFT_IN) return { ids, closed: true, end };
      const id = next.slice(0, -3);
      if (seen.has(id)) break;
      seen.add(id);
      ids.push(id);
      end = `${id}:out`;
    }
    return { ids, closed: false, end };
  }

  function analyze(value) {
    const pieces = sanitizePieces(value);
    const sections = pieces.map((piece) => {
      const part = getPart(piece.type);
      const points = worldPoints(piece);
      return { id: piece.id, index: piece.id, key: part.key, points, localPoints: part.points, anchor: points[Math.floor(points.length / 2)] };
    });
    const ports = [
      port(LIFT_OUT, "out", liftTop, horizontalDirection(liftTop, SLOTS[0].to)),
      port(LIFT_IN, "in", liftBottom, horizontalDirection(SLOTS.at(-1).from, liftBottom)),
      ...sections.flatMap(({ points }, index) => portsFor(pieces[index], points)),
    ];
    const links = joins(ports);
    const { ids, closed, end } = follow(links);
    const byId = new Map(sections.map((section) => [section.id, section]));
    let previous = liftTop;
    const routeSections = ids.map((id, index) => {
      const section = byId.get(id);
      const points = section.points.slice();
      if (distance(previous, points[0]) > EPSILON) points.unshift(previous);
      if (closed && index === ids.length - 1 && distance(points.at(-1), liftBottom) > EPSILON) points.push(liftBottom);
      previous = points.at(-1);
      return { index: id, key: section.key, points };
    });
    const dropDirection = ports.find(({ id }) => id === end).direction;
    const route = buildPathRoute(routeSections, { closed, dropDirection });
    return { sections, ports, links, route, closed, connectedCount: ids.length, connectedIds: ids, end };
  }

  function fit(piece, moving, target, yaw) {
    const ends = getPart(piece.type).points;
    const local = moving.kind === "in" ? ends[0] : ends.at(-1);
    const [dx, dy, dz] = rotate(local, yaw);
    const [x, y, z] = target.point;
    const wanted = { ...piece, x: x - dx, y: y - dy, z: z - dz, yaw };
    const bounded = cleanPiece(wanted);
    return bounded && distance([wanted.x, wanted.y, wanted.z], [bounded.x, bounded.y, bounded.z]) < EPSILON ? bounded : null;
  }

  function meets(moving, target) {
    return moving.kind === "out" ? isJoined(moving, target) : isJoined(target, moving);
  }

  function pairedHeading(piece, moving, target, other) {
    const [start, end] = moving.kind === "in" ? [target.point, other.point] : [other.point, target.point];
    const local = getPart(piece.type).points;
    return heading(horizontalDirection(start, end)) - heading(horizontalDirection(local[0], local.at(-1)));
  }

  function snapPiece(value, id, { reach = 0.72, maxTurn = Math.PI / 4 } = {}) {
    const pieces = sanitizePieces(value);
    const selected = pieces.find((piece) => piece.id === id);
    if (!selected) return null;
    const remaining = analyze(pieces.filter((piece) => piece !== selected));
    const free = remaining.ports.filter((target) => !target.linked);
    const selectedPorts = portsFor(selected, worldPoints(selected));
    let best = null;
    let bestScore = Infinity;

    function consider(moving, target, gap, yaw, secondTarget = null) {
      const turn = Math.abs(wrap(yaw - selected.yaw));
      if (turn > maxTurn) return;
      const fitted = fit(selected, moving, target, yaw);
      if (!fitted) return;
      const ends = portsFor(fitted, worldPoints(fitted));
      const snapped = ends.find(({ kind }) => kind === moving.kind);
      if (!meets(snapped, target)) return;
      const opposite = ends.find(({ kind }) => kind !== moving.kind);
      if (secondTarget && !meets(opposite, secondTarget)) return;
      const double = secondTarget || free.some((candidate) =>
        candidate !== target && candidate.kind !== opposite.kind && meets(opposite, candidate));
      const score = gap + turn * 0.12 - (double ? 0.43 : 0);
      if (score >= bestScore) return;
      best = fitted;
      bestScore = score;
    }

    for (const moving of selectedPorts) {
      for (const target of free) {
        if (target.kind === moving.kind) continue;
        const gap = distance(moving.point, target.point);
        if (gap > reach) continue;
        const turn = target.pieceId ? wrap(heading(target.direction) - heading(moving.direction)) : 0;
        consider(moving, target, gap, selected.yaw + turn);
        for (const other of free) {
          if (other.kind !== moving.kind) continue;
          consider(moving, target, gap, pairedHeading(selected, moving, target, other), other);
        }
      }
    }
    return best;
  }

  const SPARE_POSITIONS = [
    [2.0, 1.35, 3.4], [2.8, 2.5, 2.5], [1.8, 2.8, 3.45],
    [1.2, 1.8, -3.2], [2.5, 2.8, -2.9], [-2.0, 2.0, -3.25],
    [-0.8, 1.35, 3.25], [0.2, 2.5, -0.8], [-2.5, 1.6, 3.3], [3.4, 3.5, 2.25],
  ];

  function suggestPiece(value, type, id) {
    if (!getPart(type) || typeof id !== "string" || !ID.test(id)) return null;
    const pieces = sanitizePieces(value);
    if (pieces.length >= MAX_PIECES || pieces.some((piece) => piece.id === id)) return null;
    const graph = analyze(pieces);
    if (!graph.closed) {
      const frontier = graph.ports.find((target) => target.id === graph.end && !target.linked);
      if (frontier) {
        const [direction] = localHeadings(getPart(type));
        const candidate = { id, type, x: 0, y: 0, z: 0, yaw: 0 };
        const connected = fit(candidate, { kind: "in" }, frontier, heading(frontier.direction) - heading(direction));
        if (connected) return connected;
      }
    }
    const otherPoints = graph.sections.flatMap(({ points }) => points.filter((_, index) => index % 8 === 0));
    const candidates = SPARE_POSITIONS.map(([x, y, z]) => cleanPiece({ id, type, x, y, z, yaw: 0 }));
    let best = candidates[0];
    let bestClearance = -1;
    for (const candidate of candidates) {
      const points = worldPoints(candidate).filter((_, index) => index % 8 === 0);
      let clearance = Infinity;
      for (const point of points) {
        for (const other of otherPoints) clearance = Math.min(clearance, distance(point, other));
      }
      if (clearance <= bestClearance) continue;
      best = candidate;
      bestClearance = clearance;
    }
    return best;
  }

  const SHARE_CODES = { straight: "S", rail: "D", left: "L", right: "R", wave: "W", loop: "O", helix: "H" };
  const SAMPLE_CODES = { rail: "r", sweep: "s", wave: "w", helix: "h", loop: "o" };
  const CODE_TYPES = Object.fromEntries(Object.entries(SHARE_CODES).map(([type, code]) => [code, type]));
  const SAMPLE_TYPES = Object.fromEntries(Object.entries(SAMPLE_CODES).map(([type, code]) => [code, type]));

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

  function encodeShare(pieces, precise = false) {
    const unit = precise ? 1000000 : 100;
    const angle = precise ? 1000000 : 1800 / Math.PI;
    return pieces.map((piece) => {
      const code = shareCode(piece.type);
      if (!code) return null;
      return [code, Math.round(piece.x * unit), Math.round(piece.y * unit), Math.round(piece.z * unit),
        Math.round(piece.yaw * angle)].join(".");
    }).filter(Boolean).join("_");
  }

  function decodeShare(hash, precise = false) {
    const unit = precise ? 1000000 : 100;
    const angle = precise ? 1000000 : 1800 / Math.PI;
    const match = /^#(b|run)=([A-Za-z0-9._-]{1,8000})$/.exec(hash);
    if (!match || match[1] !== (precise ? "run" : "b")) return null;
    const pieces = match[2].split("_").slice(0, MAX_PIECES).map((chunk, index) => {
      const [code, ...numbers] = chunk.split(".");
      const type = codeType(code);
      const values = numbers.map(Number);
      if (!type || values.length !== 4 || !values.every(Number.isSafeInteger)) return null;
      const [x, y, z, yaw] = values;
      return { id: `shared-${index + 1}`, type, x: x / unit, y: y / unit, z: z / unit, yaw: yaw / angle };
    }).filter(Boolean);
    const clean = sanitizePieces(pieces);
    return clean.length ? clean : null;
  }

  globalThis.MarbleAssembly = Object.freeze({
    encodeShare, decodeShare,
    CATALOG, BOUNDS, MAX_PIECES,
    getPart, boundsFor, defaultPieces, fromLegacyLayout, sanitizePieces, worldPoints, suggestPiece, snapPiece, analyze,
  });
})();
