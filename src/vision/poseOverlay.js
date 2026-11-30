const MIN_VISIBILITY = 0.4;

const BONES = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

const JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

/**
 * Draws a skeleton overlay for the detected pose onto a canvas that sits
 * over the video element.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {HTMLVideoElement} video
 * @param {Array<{x: number, y: number, visibility?: number}>|null} landmarks
 * @param {{isVisible?: boolean, posture?: string}|null} squatData
 */
export function drawPoseOverlay(canvas, video, landmarks, squatData) {
  if (!canvas || !video) return;

  if (video.videoWidth && video.videoHeight) {
    if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
    if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
  }

  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!landmarks || landmarks.length < 29) return;

  let color = "#facc15";
  if (squatData?.posture === "bottom") color = "#00ff88";
  else if (squatData?.isVisible) color = "#4ade80";

  const isVisible = (pt) => (pt?.visibility ?? 0) >= MIN_VISIBILITY;

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 4;

  for (const [a, b] of BONES) {
    const start = landmarks[a];
    const end = landmarks[b];
    if (!isVisible(start) || !isVisible(end)) continue;

    ctx.beginPath();
    ctx.moveTo(start.x * canvas.width, start.y * canvas.height);
    ctx.lineTo(end.x * canvas.width, end.y * canvas.height);
    ctx.stroke();
  }

  for (const index of JOINTS) {
    const pt = landmarks[index];
    if (!isVisible(pt)) continue;

    ctx.beginPath();
    ctx.arc(pt.x * canvas.width, pt.y * canvas.height, 6, 0, Math.PI * 2);
    ctx.fill();
  }
}
