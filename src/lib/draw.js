const ACCENT = '#4ade80';
const ACCENT_DIM = 'rgba(74, 222, 128, 0.35)';
const LANDMARK = '#38bdf8';

/**
 * Paints detection overlays onto the canvas.
 *
 * The canvas is sized to the video's intrinsic resolution and sits directly on
 * top of it, so detection coordinates map 1:1 -- no rescaling needed. When the
 * preview is mirrored we flip x here rather than with a CSS transform, so that
 * shapes mirror but text stays readable.
 */
export function drawResults(canvas, results, options) {
  const ctx = canvas.getContext('2d');
  const width = canvas.width;

  ctx.clearRect(0, 0, width, canvas.height);
  if (!results.length) return;

  const flipX = options.mirrored ? (x) => width - x : (x) => x;

  results.forEach((result, index) => {
    const box = result.detection.box;
    const left = options.mirrored ? width - box.x - box.width : box.x;

    drawBox(ctx, left, box.y, box.width, box.height);
    drawLabel(ctx, left, box.y, `face ${index + 1} · ${Math.round(result.detection.score * 100)}%`);

    if (result.landmarks) {
      drawLandmarks(ctx, result.landmarks, flipX);
    }
  });
}

function drawBox(ctx, x, y, w, h) {
  // faint full outline, then bright corner brackets
  ctx.strokeStyle = ACCENT_DIM;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);

  const arm = Math.max(12, Math.min(w, h) * 0.22);
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // top-left
  ctx.moveTo(x, y + arm);
  ctx.lineTo(x, y);
  ctx.lineTo(x + arm, y);
  // top-right
  ctx.moveTo(x + w - arm, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + arm);
  // bottom-right
  ctx.moveTo(x + w, y + h - arm);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - arm, y + h);
  // bottom-left
  ctx.moveTo(x + arm, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - arm);
  ctx.stroke();
}

function drawLabel(ctx, x, y, text) {
  ctx.font = '600 14px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textBaseline = 'middle';

  const padding = 7;
  const boxWidth = ctx.measureText(text).width + padding * 2;
  const boxHeight = 22;
  const boxY = y - boxHeight - 6 < 0 ? y + 6 : y - boxHeight - 6;

  ctx.fillStyle = ACCENT;
  ctx.fillRect(x, boxY, boxWidth, boxHeight);

  ctx.fillStyle = '#052e16';
  ctx.fillText(text, x + padding, boxY + boxHeight / 2 + 1);
}

function drawLandmarks(ctx, landmarks, flipX) {
  ctx.fillStyle = LANDMARK;
  landmarks.positions.forEach((point) => {
    ctx.beginPath();
    ctx.arc(flipX(point.x), point.y, 1.6, 0, Math.PI * 2);
    ctx.fill();
  });
}
