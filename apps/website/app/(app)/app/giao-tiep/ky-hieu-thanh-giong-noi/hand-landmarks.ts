import { record } from "../../../../../lib/auth-session.ts";
import { LEFT_HAND_START, RIGHT_HAND_START } from "../../../../../lib/asl/landmarks.ts";

export type Point = readonly [number, number];
export type OpenCvAnalysis = { shapes: Point[][]; arrows: Point[][] };
export type Hand = { side: "Left" | "Right" | null; points: Point[] };

const captureWidth = 640;
const captureHeight = 480;
const bonePaths = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20], [0, 5, 9, 13, 17, 0]] as const;
// The legend in camera.css uses the same colors.
const colors = { Left: "#22d3ee", Right: "#fb923c", unknown: "#a3e635" } as const;

/** Where the whole video frame sits inside the letterboxed JPEG that recognition receives. */
export function fitCapture(videoWidth: number, videoHeight: number) {
  const scale = Math.min(captureWidth / videoWidth, captureHeight / videoHeight);
  const frameWidth = videoWidth * scale;
  const frameHeight = videoHeight * scale;
  return {
    width: captureWidth, height: captureHeight, frameWidth, frameHeight,
    left: (captureWidth - frameWidth) / 2, top: (captureHeight - frameHeight) / 2,
  };
}

const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

/** ASL frames use the normalized coordinates expected by the shared renderer. */
export function readAslHands(frame: Float32Array): Hand[] {
  return [LEFT_HAND_START, RIGHT_HAND_START].map((start, i): Hand => ({
    side: i === 0 ? "Left" : "Right",
    points: Array.from({ length: 21 }, (_, at) => [frame[(start + at) * 3], frame[(start + at) * 3 + 1]] as const),
  })).filter(hand => hand.points.every(point => point.every(Number.isFinite)));
}

/** The service reports JPEG coordinates; undo the letterbox to match the preview. A list with an invalid point is empty. */
function readPoints(value: unknown, videoWidth: number, videoHeight: number): Point[] {
  const { width, height, left, top, frameWidth, frameHeight } = fitCapture(videoWidth, videoHeight);
  const points = list(value).filter((point): point is [number, number] =>
    Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]));
  return points.length === list(value).length
    ? points.map(([x, y]) => [(x * width - left) / frameWidth, (y * height - top) / frameHeight]) : [];
}

/** Service landmarks carry no handedness. */
export function readServiceHands(value: unknown, videoWidth: number, videoHeight: number): Hand[] {
  return list(value).slice(0, 2).map((hand): Hand => ({ side: null, points: readPoints(hand, videoWidth, videoHeight) }))
    .filter(({ points }) => points.length === 21);
}

/** Hand boxes, hulls and optical flow that the service already reports with each result. */
export function readOpenCv(value: unknown, videoWidth: number, videoHeight: number): OpenCvAnalysis {
  const read = (points: unknown) => readPoints(points, videoWidth, videoHeight);
  const { regions, flow_vectors } = record(value) ?? {};
  return {
    shapes: list(regions).slice(0, 2).map(record).flatMap((region) => {
      const [x, y, width, height] = list(region?.box).map(Number);
      return [read([[x, y], [x + width, y], [x + width, y + height], [x, y + height]]), read(region?.hull)];
    }).filter((shape) => shape.length > 2),
    arrows: list(flow_vectors).slice(0, 40).map(read).filter((arrow) => arrow.length === 2),
  };
}

/** Clears a canvas with the pixel size of the video. CSS mirrors it together with the preview. */
function prepare(canvas: HTMLCanvasElement, width: number, height: number) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext("2d");
  context?.clearRect(0, 0, width, height);
  return context;
}

export function drawOpenCv(canvas: HTMLCanvasElement, { shapes, arrows }: OpenCvAnalysis, width: number, height: number) {
  const context = prepare(canvas, width, height);
  if (!context) return;
  const unit = Math.max(width, height) / 640;
  context.lineWidth = 2 * unit;
  context.strokeStyle = "#22d3ee";
  for (const shape of shapes) {
    context.beginPath();
    for (const [x, y] of shape) context.lineTo(x * width, y * height);
    context.closePath();
    context.stroke();
  }
  context.strokeStyle = "#fbbf24";
  for (const [[startX, startY], [endX, endY]] of arrows) {
    const x = endX * width;
    const y = endY * height;
    const angle = Math.atan2(y - startY * height, x - startX * width);
    context.beginPath();
    context.moveTo(startX * width, startY * height);
    context.lineTo(x, y);
    for (const side of [angle + 2.7, angle - 2.7]) {
      context.moveTo(x, y);
      context.lineTo(x + 7 * unit * Math.cos(side), y + 7 * unit * Math.sin(side));
    }
    context.stroke();
  }
}

export function drawHands(canvas: HTMLCanvasElement, hands: Hand[], width: number, height: number) {
  const context = prepare(canvas, width, height);
  if (!context) return;
  const unit = Math.max(width, height) / 640;
  context.lineCap = context.lineJoin = "round";
  for (const { side, points } of hands) {
    const bones = new Path2D();
    const joints = new Path2D();
    for (const path of bonePaths) {
      path.forEach((index, step) => {
        const [x, y] = points[index];
        if (step) bones.lineTo(x * width, y * height);
        else bones.moveTo(x * width, y * height);
      });
    }
    for (const [x, y] of points) {
      joints.moveTo(x * width + 4.5 * unit, y * height);
      joints.arc(x * width, y * height, 4.5 * unit, 0, 2 * Math.PI);
    }
    // A high-contrast dark halo around colored bones and bright joints stays readable on any background.
    context.strokeStyle = "rgba(2, 6, 23, .92)";
    context.lineWidth = 8 * unit;
    context.stroke(bones);
    context.lineWidth = 7 * unit;
    context.stroke(joints);
    context.strokeStyle = colors[side ?? "unknown"];
    context.lineWidth = 3.5 * unit;
    context.stroke(bones);
    context.fillStyle = "#ffffff";
    context.fill(joints);
    context.lineWidth = 2.2 * unit;
    context.stroke(joints);
  }
}
