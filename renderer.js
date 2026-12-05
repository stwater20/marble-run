(() => {
  'use strict';

  const { COLS, ROWS, CELL, WIDTH, HEIGHT, START, FINISH, BUMPER_RADIUS, getTrack } = globalThis.MarblePhysics;

  const railColors = {
    right: ['#f1e6ff', '#9f7af3', '#6e45d3', '#5234ae'],
    left: ['#ffe9f4', '#ee93bf', '#ce5694', '#aa3d77'],
    drop: ['#dafff4', '#76d7ca', '#35a795', '#238877'],
  };

  const sparkles = [
    [28, 44, 4], [59, 108, 3], [148, 133, 3], [307, 54, 3], [379, 20, 4],
    [456, 101, 3], [674, 57, 5], [695, 232, 4], [647, 315, 3], [574, 282, 3],
    [382, 391, 4], [159, 430, 4], [46, 411, 5], [68, 274, 3], [681, 429, 3],
  ];

  function roundedRect(ctx, x, y, width, height, radius) {
    const corner = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + corner, y);
    ctx.arcTo(x + width, y, x + width, y + height, corner);
    ctx.arcTo(x + width, y + height, x, y + height, corner);
    ctx.arcTo(x, y + height, x, y, corner);
    ctx.arcTo(x, y, x + width, y, corner);
    ctx.closePath();
  }

  function ellipse(ctx, x, y, rx, ry, fill) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function shimmer(ctx, x, y, size, fill) {
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.quadraticCurveTo(x + size * 0.19, y - size * 0.19, x + size, y);
    ctx.quadraticCurveTo(x + size * 0.19, y + size * 0.19, x, y + size);
    ctx.quadraticCurveTo(x - size * 0.19, y + size * 0.19, x - size, y);
    ctx.quadraticCurveTo(x - size * 0.19, y - size * 0.19, x, y - size);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function verticalGradient(ctx, y1, y2, colors) {
    const gradient = ctx.createLinearGradient(0, y1, 0, y2);
    colors.forEach(([position, color]) => gradient.addColorStop(position, color));
    return gradient;
  }

  function drawField(ctx) {
    ctx.fillStyle = verticalGradient(ctx, 0, HEIGHT, [[0, '#f9f3ff'], [0.55, '#f5edff'], [1, '#ede2ff']]);
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow = ctx.createRadialGradient(163, 34, 12, 235, 124, 532);
    glow.addColorStop(0, '#fffbf7');
    glow.addColorStop(0.43, '#fbf4ffb0');
    glow.addColorStop(1, '#f6eeff00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const topEdge = verticalGradient(ctx, 0, 30, [[0, '#af98db2b'], [0.22, '#c5a9ec0d'], [1, '#c5a9ec00']]);
    ctx.fillStyle = topEdge;
    ctx.fillRect(0, 0, WIDTH, 30);

    ctx.beginPath();
    for (let y = 10; y < HEIGHT; y += 10) {
      for (let x = 10; x < WIDTH; x += 10) {
        const radius = x % CELL === 0 && y % CELL === 0 ? 1.4 : 0.84;
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = '#9574cc35';
    ctx.fill();

    ctx.beginPath();
    for (let x = CELL; x < WIDTH; x += CELL) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, HEIGHT);
    }
    for (let y = CELL; y < HEIGHT; y += CELL) {
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#aa90d324';
    ctx.stroke();

    for (const [x, y, size] of sparkles) {
      shimmer(ctx, x + 0.5, y + 1, size, '#956ac530');
      shimmer(ctx, x, y, size, '#ffffffce');
    }
  }

  function drawTrack(ctx, piece, col, row) {
    const points = getTrack(piece, col, row);
    if (!points?.length) return;

    const colors = railColors[piece];
    const top = row * CELL;
    const gradient = verticalGradient(ctx, top, top + CELL, [[0, colors[1]], [0.45, colors[2]], [1, colors[3]]]);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const line = (offsetX, offsetY, width, color) => {
      ctx.beginPath();
      ctx.moveTo(points[0].x + offsetX, points[0].y + offsetY);
      for (const point of points.slice(1)) ctx.lineTo(point.x + offsetX, point.y + offsetY);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    };

    if (piece === 'drop') {
      line(1, 3, 26, '#456d8625');
      line(0, 0, 21, '#85d9d96b');
      for (const edge of [-9, 9]) {
        line(edge, 1.7, 5.5, colors[3]);
        line(edge, 0, 5, gradient);
        line(edge - 0.6, -1, 1.15, colors[0]);
      }
    } else {
      line(1, 5, 14, '#614a9a24');
      line(0, 2.6, 11.5, colors[3]);
      line(0, 0, 11, gradient);
      line(-0.9, -2, 2.2, colors[0]);
    }
    ctx.restore();
  }

  function drawBumper(ctx, col, row) {
    const x = (col + 0.5) * CELL;
    const y = (row + 0.5) * CELL;
    const radius = BUMPER_RADIUS;
    ellipse(ctx, x + 2, y + 6, radius + 3, radius * 0.75, '#89512d27');
    ellipse(ctx, x, y + 2.5, radius, radius, '#ba6537');

    const gradient = ctx.createRadialGradient(x - 5, y - 7, 1, x + 4, y + 5, radius + 3);
    gradient.addColorStop(0, '#fff0aa');
    gradient.addColorStop(0.46, '#ffc45c');
    gradient.addColorStop(0.94, '#eb932e');
    gradient.addColorStop(1, '#d27534');
    ellipse(ctx, x, y, radius, radius, gradient);
    ctx.beginPath();
    ctx.arc(x, y, radius - 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff3c8cc';
    ctx.lineWidth = 1;
    ctx.stroke();
    shimmer(ctx, x - 1, y - 1.5, 5, '#fff3bc');
  }

  function drawPiece(ctx, piece, col, row) {
    if (piece === 'bumper') drawBumper(ctx, col, row);
    if (railColors[piece]) drawTrack(ctx, piece, col, row);
  }

  function drawPieces(ctx, board) {
    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        drawPiece(ctx, board[row * COLS + col], col, row);
      }
    }
  }

  function drawFixtureLabel(ctx, text, x, y, color, scale) {
    const size = Math.max(11, 10 / scale);
    const height = size + 7;
    const center = Math.max(height / 2 + 2, Math.min(HEIGHT - height / 2 - 2, y));
    ctx.font = `700 ${size}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    const width = Math.ceil(ctx.measureText(text).width) + 15;
    roundedRect(ctx, x, center - height / 2, width, height, height / 2);
    ctx.fillStyle = '#fffc';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#8568bb21';
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(text, x + 7.5, center);
  }

  function drawLauncher(ctx, scale) {
    const { x } = START;
    ctx.save();
    ctx.shadowColor = '#8f4f3e3f';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 3;
    roundedRect(ctx, x - 26, -12, 52, 33, 9);
    ctx.fillStyle = verticalGradient(ctx, -4, 24, [[0, '#ffce70'], [0.33, '#ffb459'], [1, '#e66a32']]);
    ctx.fill();
    ctx.restore();

    roundedRect(ctx, x - 21, -9, 42, 23, 6);
    ctx.fillStyle = verticalGradient(ctx, -4, 16, [[0, '#e66f34'], [0.54, '#8c3d32'], [1, '#592b37']]);
    ctx.fill();

    roundedRect(ctx, x - 26, 11.5, 52, 7, 3);
    ctx.fillStyle = verticalGradient(ctx, 11.5, 18.5, [[0, '#fff0bb'], [0.38, '#ffd884'], [1, '#ffa247']]);
    ctx.fill();
    ellipse(ctx, x - 21.5, 14.8, 1.15, 1.15, '#bc652e');
    ellipse(ctx, x + 21.5, 14.8, 1.15, 1.15, '#bc652e');
    drawFixtureLabel(ctx, '入球口', x + 34, 11, '#874c43', scale);
  }

  function drawCatchBed(ctx, scale) {
    const { x, y, width } = FINISH;
    const left = x - width / 2;
    roundedRect(ctx, left - 5, y - 10, width + 10, 25, 9);
    ctx.fillStyle = '#b49ae86b';
    ctx.fill();
    roundedRect(ctx, left, y - 6, width, 23, 8);
    ctx.fillStyle = verticalGradient(ctx, y - 6, y + 17, [[0, '#5c428dcc'], [1, '#a385d6cc']]);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f4e6ff';
    ctx.stroke();
    drawFixtureLabel(ctx, '終點', x + width / 2 + 12, y - 1, '#67489a', scale);
  }

  function drawCatchLip(ctx) {
    const { x, y, width } = FINISH;
    const left = x - width / 2;
    roundedRect(ctx, left - 3, y + 2, width + 6, 16, 7);
    ctx.fillStyle = verticalGradient(ctx, y + 2, y + 14, [[0, '#ddc0ff'], [0.16, '#b58be7'], [1, '#7b54bb']]);
    ctx.fill();
    roundedRect(ctx, left + 13, y + 4, width - 26, 2, 1);
    ctx.fillStyle = '#f4e5ffbc';
    ctx.fill();
    roundedRect(ctx, x - 23, y + 2, 46, 10, 5);
    ctx.fillStyle = verticalGradient(ctx, y + 2, y + 10, [[0, '#ffe8b8'], [0.28, '#ffca76'], [1, '#e18644']]);
    ctx.fill();
  }

  function drawBall(ctx, ball, time, reducedMotion) {
    const { x, y, r } = ball;
    const hue = Number.isFinite(ball.hue) ? ball.hue : 267;
    const gradient = ctx.createRadialGradient(x - r * 0.37, y - r * 0.38, r * 0.04, x + r * 0.18, y + r * 0.22, r * 1.14);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(0.22, `hsl(${hue} 94% 88%)`);
    gradient.addColorStop(0.57, `hsl(${hue} 80% 66%)`);
    gradient.addColorStop(0.94, `hsl(${hue} 60% 43%)`);
    gradient.addColorStop(1, `hsl(${hue} 58% 39%)`);

    ellipse(ctx, x + r * 0.18, y + r * 0.74, r * 1.14, r * 0.47, '#42266d35');
    ellipse(ctx, x, y, r, r, gradient);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.55 + (reducedMotion ? 0 : 0.14 * Math.sin(ball.angle ?? time / 155 + x / 8)));
    ellipse(ctx, -r * 0.08, -r * 0.48, r * 0.42, r * 0.16, '#ffffffaf');
    ellipse(ctx, r * 0.44, r * 0.37, r * 0.14, r * 0.09, '#ffffff80');
    ctx.restore();
  }

  function drawPlacement(ctx, state) {
    const tile = state.hover ?? state.keyboard;
    if (state.mode !== 'build' || !tile) return;

    const { col, row } = tile;
    const erasing = state.selected === 'erase' || state.selected === 'eraser';
    roundedRect(ctx, col * CELL + 3, row * CELL + 3, CELL - 6, CELL - 6, 9);
    ctx.fillStyle = erasing ? '#e67f9b26' : '#a381ee37';
    ctx.fill();
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = erasing ? '#ad537d' : '#7957bf';
    ctx.stroke();
    ctx.setLineDash([]);

    if (erasing) return;
    ctx.save();
    ctx.globalAlpha = 0.53;
    drawPiece(ctx, state.selected, col, row);
    ctx.restore();
  }

  function create(canvas, { board, state, simulation }) {
    const ctx = canvas.getContext('2d');
    const backdrop = canvas.ownerDocument.createElement('canvas');
    const backdropCtx = backdrop.getContext('2d');
    let previousBoard = '';

    function hitTest(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height || clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) return null;
      return {
        col: Math.floor((clientX - rect.left) / rect.width * COLS),
        row: Math.floor((clientY - rect.top) / rect.height * ROWS),
      };
    }

    function draw(timeMs = 0) {
      const density = Math.min(globalThis.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const width = Math.round(rect.width * density);
      const height = Math.round(rect.height * density);
      const currentBoard = board();
      const fingerprint = currentBoard.join(',');
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      if (backdrop.width !== width || backdrop.height !== height || previousBoard !== fingerprint) {
        backdrop.width = width;
        backdrop.height = height;
        backdropCtx.setTransform(width / WIDTH, 0, 0, height / HEIGHT, 0, 0);
        drawField(backdropCtx);
        drawPieces(backdropCtx, currentBoard);
        drawCatchBed(backdropCtx, rect.width / WIDTH);
        drawLauncher(backdropCtx, rect.width / WIDTH);
        previousBoard = fingerprint;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(backdrop, 0, 0);
      ctx.setTransform(width / WIDTH, 0, 0, height / HEIGHT, 0, 0);
      const currentState = state();
      drawPlacement(ctx, currentState);
      for (const ball of simulation().balls) drawBall(ctx, ball, timeMs, currentState.reducedMotion);
      drawCatchLip(ctx);
    }

    return { draw, hitTest };
  }

  globalThis.MarbleRenderer = { create };
})();
