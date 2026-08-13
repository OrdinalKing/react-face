const KNOWN = '#4ade80';
const KNOWN_DIM = 'rgba(74, 222, 128, 0.35)';
const UNKNOWN = '#fbbf24';
const UNKNOWN_DIM = 'rgba(251, 191, 36, 0.35)';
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
    const known = Boolean(result.faceId);
    const colour = known ? KNOWN : UNKNOWN;

    drawBox(ctx, left, box.y, box.width, box.height, colour, known ? KNOWN_DIM : UNKNOWN_DIM);

    // The face ID is the headline: show it above the box where it reads first.
    const heading = result.faceId
      ? result.faceId
      : options.recognising
        ? 'UNKNOWN'
        : `face ${index + 1}`;
    drawLabel(ctx, left, box.y, heading, colour, known ? '#052e16' : '#451a03');

    const detail = buildDetail(result, options);
    if (detail) drawDetail(ctx, left, box.y + box.height, detail);

    if (options.showLandmarks && result.landmarks) {
      drawLandmarks(ctx, result.landmarks, flipX);
    }
  });
}

function buildDetail(result, options) {
  const parts = [`${Math.round(result.detection.score * 100)}%`];

  if (result.label) parts.unshift(result.label);
  if (options.recognising && typeof result.distance === 'number' && Number.isFinite(result.distance)) {
    parts.push(`d=${result.distance.toFixed(2)}`);
  }

  return parts.join('  ·  ');
}

function drawBox(ctx, x, y, w, h, colour, dim) {
  ctx.strokeStyle = dim;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);

  const arm = Math.max(12, Math.min(w, h) * 0.22);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + arm);
  ctx.lineTo(x, y);
  ctx.lineTo(x + arm, y);
  ctx.moveTo(x + w - arm, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + arm);
  ctx.moveTo(x + w, y + h - arm);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - arm, y + h);
  ctx.moveTo(x + arm, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - arm);
  ctx.stroke();
}

function drawLabel(ctx, x, y, text, background, foreground) {
  ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textBaseline = 'middle';

  const padding = 8;
  const boxWidth = ctx.measureText(text).width + padding * 2;
  const boxHeight = 24;
  const boxY = y - boxHeight - 6 < 0 ? y + 6 : y - boxHeight - 6;

  ctx.fillStyle = background;
  ctx.fillRect(x, boxY, boxWidth, boxHeight);

  ctx.fillStyle = foreground;
  ctx.fillText(text, x + padding, boxY + boxHeight / 2 + 1);
}

function drawDetail(ctx, x, bottom, text) {
  ctx.font = '500 12px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textBaseline = 'middle';

  const padding = 6;
  const boxWidth = ctx.measureText(text).width + padding * 2;
  const boxHeight = 19;

  ctx.fillStyle = 'rgba(13, 17, 23, 0.78)';
  ctx.fillRect(x, bottom + 5, boxWidth, boxHeight);

  ctx.fillStyle = '#e6edf3';
  ctx.fillText(text, x + padding, bottom + 5 + boxHeight / 2 + 1);
}

function drawLandmarks(ctx, landmarks, flipX) {
  ctx.fillStyle = LANDMARK;
  landmarks.positions.forEach((point) => {
    ctx.beginPath();
    ctx.arc(flipX(point.x), point.y, 1.6, 0, Math.PI * 2);
    ctx.fill();
  });
}
