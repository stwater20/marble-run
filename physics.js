(() => {
  "use strict";

  const COLS = 12;
  const ROWS = 8;
  const CELL = 60;
  const WIDTH = COLS * CELL;
  const HEIGHT = ROWS * CELL;
  const START = Object.freeze({ x: 210, y: 10 });
  const FINISH = Object.freeze({ x: 510, y: 470, width: 144 });
  const BALL_RADIUS = 9;
  const BUMPER_RADIUS = 13;
  const GRAVITY = 790;
  const MAX_BALLS = 36;

  const PIECES = Object.freeze({
    right: { label: "右斜坡" },
    left: { label: "左斜坡" },
    drop: { label: "直落管" },
    bumper: { label: "彈跳柱" },
  });

  const RIGHT_TRACK = [[5, 11], [18, 15], [33, 28], [46, 42], [55, 49]];
  const LEFT_TRACK = RIGHT_TRACK.map(([x, y]) => [CELL - x, y]);
  const DROP_TRACK = [[30, 14], [30, 52]];
  const TRACK_POINTS = { right: RIGHT_TRACK, left: LEFT_TRACK, drop: DROP_TRACK };

  function getTrack(piece, col, row) {
    const points = TRACK_POINTS[piece];
    if (!Array.isArray(points)) return null;
    return points.map(([x, y]) => ({ x: col * CELL + x, y: row * CELL + y }));
  }

  function boardFromRoute(route, bumpers) {
    const board = Array(COLS * ROWS).fill(null);
    let col = Math.floor(START.x / CELL);
    route.forEach((piece, row) => {
      board[row * COLS + col] = piece;
      if (piece === "right") col += 1;
      if (piece === "left") col -= 1;
    });
    for (const [bumperCol, bumperRow] of bumpers) {
      const index = bumperRow * COLS + bumperCol;
      if (!board[index]) board[index] = "bumper";
    }
    return board;
  }

  function createDemoBoard() {
    return boardFromRoute(
      ["right", "right", "drop", "right", "right", "right", "drop"],
      [[3, 2], [7, 2], [4, 4], [9, 5], [6, 6]],
    );
  }

  const IDLE_ROUTES = [
    ["right", "drop", "right", "right", "right", "right", "drop"],
    ["right", "right", "right", "left", "right", "right", "right"],
    ["left", "right", "right", "right", "right", "right", "right"],
    ["right", "right", "right", "right", "drop", "right", "drop"],
    ["drop", "right", "right", "right", "right", "drop", "right"],
  ];

  function createIdleBoard(level = 1) {
    const tier = Number.isFinite(level) ? Math.max(0, Math.floor(level) - 1) : 0;
    const route = IDLE_ROUTES[tier % IDLE_ROUTES.length];
    const offset = tier % 3;
    return boardFromRoute(route, [[1, 1], [9 + offset, 3], [2, 4 + offset], [10, 6], [5, 6]]);
  }

  function railHeightAt(points, x) {
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1];
      const b = points[index];
      const ratio = (x - a.x) / (b.x - a.x);
      if (ratio >= 0 && ratio <= 1) return a.y + (b.y - a.y) * ratio;
    }
    return null;
  }

  function trackPosition(ride) {
    const { points, lengths, distance } = ride;
    let before = 0;
    for (let index = 0; index < lengths.length; index += 1) {
      const length = lengths[index];
      if (distance <= before + length || index === lengths.length - 1) {
        const ratio = Math.min(1, (distance - before) / length);
        const a = points[index];
        const b = points[index + 1];
        return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
      }
      before += length;
    }
  }

  function makeRide(piece, index, points, hitY, speed) {
    const lengths = [];
    let total = 0;
    let distance = 0;
    for (let i = 1; i < points.length; i += 1) {
      const first = points[i - 1];
      const second = points[i];
      const length = Math.hypot(second.x - first.x, second.y - first.y);
      const progress = Math.max(0, Math.min(1, (hitY - first.y) / (second.y - first.y)));
      lengths.push(length);
      total += length;
      distance += length * progress;
    }
    return { piece, index, points, lengths, total, distance, speed };
  }

  class Simulation {
    constructor(board, { onFinish = () => {}, onMiss = () => {} } = {}) {
      this.board = board;
      this.onFinish = onFinish;
      this.onMiss = onMiss;
      this.balls = [];
      this.serial = 0;
    }

    spawn(hue) {
      if (this.balls.length >= MAX_BALLS) return false;
      const id = this.serial++;
      this.balls.push({
        id, x: START.x, y: START.y - BALL_RADIUS, r: BALL_RADIUS,
        vx: 0, vy: 28, age: 0, angle: 0, ride: null,
        hue: Number.isFinite(hue) ? hue : (330 + id * 67) % 360,
      });
      return true;
    }

    clear() {
      this.balls.length = 0;
    }

    step(dt) {
      if (!Number.isFinite(dt) || dt <= 0) return;
      const seconds = Math.min(dt, 0.1);
      const steps = Math.ceil(seconds * 120);
      const slice = seconds / steps;
      for (let step = 0; step < steps; step += 1) {
        for (let index = this.balls.length - 1; index >= 0; index -= 1) {
          const ball = this.balls[index];
          if (!ball) continue;
          this.advance(ball, slice);
          if (ball.y >= FINISH.y && Math.abs(ball.x - FINISH.x) <= FINISH.width / 2) {
            this.balls.splice(index, 1);
            this.onFinish(ball);
          } else if (ball.y > HEIGHT + 24 || ball.x < -24 || ball.x > WIDTH + 24 || ball.age > 18) {
            this.balls.splice(index, 1);
            this.onMiss(ball);
          }
        }
      }
    }

    advance(ball, dt) {
      ball.age += dt;
      if (ball.ride && this.board[ball.ride.index] === ball.ride.piece) {
        this.roll(ball, dt);
        return;
      }
      ball.ride = null;
      const before = { x: ball.x, y: ball.y };
      ball.vy = Math.min(620, ball.vy + GRAVITY * dt);
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.angle += ball.vx * dt / ball.r;
      this.findContact(ball, before);
    }

    roll(ball, dt) {
      const ride = ball.ride;
      ride.speed = Math.min(245, ride.speed + (ride.piece === "drop" ? GRAVITY : 300) * dt);
      ride.distance += ride.speed * dt;
      const point = trackPosition(ride);
      ball.angle += (point.x - ball.x) / ball.r;
      ball.x = point.x;
      ball.y = point.y - ball.r + 1;
      if (ride.distance >= ride.total) {
        ball.vx = { right: 138, left: -138, drop: 0 }[ride.piece];
        ball.vy = ride.piece === "drop" ? 200 : 103;
        ball.ride = null;
      }
    }

    findContact(ball, before) {
      const col = Math.floor(ball.x / CELL);
      const row = Math.floor((ball.y + ball.r) / CELL);
      for (let r = Math.max(0, row - 1); r <= Math.min(ROWS - 1, row + 1); r += 1) {
        for (let c = Math.max(0, col - 1); c <= Math.min(COLS - 1, col + 1); c += 1) {
          const index = r * COLS + c;
          const piece = this.board[index];
          if (piece === "bumper" && this.bounce(ball, c, r)) return;
          if (ball.vy > 0 && this.catchRail(ball, before, piece, c, r, index)) return;
        }
      }
    }

    catchRail(ball, before, piece, col, row, index) {
      if (!piece || piece === "bumper") return false;
      const foot = ball.y + ball.r - 1;
      const previousFoot = before.y + ball.r - 1;
      const points = getTrack(piece, col, row);
      if (!points) return false;
      let height;
      if (piece === "drop") {
        if (Math.abs(ball.x - points[0].x) > 27) return false;
        height = points[0].y;
      } else {
        height = railHeightAt(points, ball.x);
        if (height === null) return false;
        const previousHeight = railHeightAt(points, before.x);
        if (previousHeight !== null && previousFoot > previousHeight + 0.01) return false;
      }
      if (previousFoot > height + 4 || foot < height) return false;
      const speed = Math.min(165, Math.max(115, ball.vy * 0.75));
      ball.ride = makeRide(piece, index, points, height, speed);
      return true;
    }

    bounce(ball, col, row) {
      const centerX = (col + 0.5) * CELL;
      const centerY = (row + 0.5) * CELL;
      const dx = ball.x - centerX;
      const dy = ball.y - centerY;
      const distance = Math.hypot(dx, dy);
      const separation = BUMPER_RADIUS + ball.r;
      if (distance >= separation) return false;
      const nx = distance ? dx / distance : 0;
      const ny = distance ? dy / distance : -1;
      ball.x = centerX + nx * (separation + 0.2);
      ball.y = centerY + ny * (separation + 0.2);
      const approach = ball.vx * nx + ball.vy * ny;
      if (approach < 0) {
        ball.vx -= 1.7 * approach * nx;
        ball.vy -= 1.7 * approach * ny;
        if (Math.abs(ball.vx) < 65 && ny < 0) ball.vx = nx < 0 ? -85 : 85;
      }
      return true;
    }
  }

  globalThis.MarblePhysics = Object.freeze({
    COLS, ROWS, CELL, WIDTH, HEIGHT, START, FINISH, BALL_RADIUS, BUMPER_RADIUS,
    PIECES, getTrack, createDemoBoard, createIdleBoard, Simulation,
  });
})();
