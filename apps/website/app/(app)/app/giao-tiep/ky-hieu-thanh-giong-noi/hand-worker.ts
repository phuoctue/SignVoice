// Dedicated worker: frames stay in memory on this device and nothing is sent over the network.
import { HandLandmarker, PoseLandmarker } from "@mediapipe/tasks-vision";
import type { Hand } from "./hand-landmarks";
import { HandSelection } from "../../../../../lib/hand-selection";

const fail = () => self.postMessage("failed");
const selection = new HandSelection();
const files = {
  wasmLoaderPath: new URL("../../../../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js", import.meta.url).href,
  wasmBinaryPath: new URL("../../../../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm", import.meta.url).href,
};

// GPU shader compilation can block video capture for the entire first window.
const detector = HandLandmarker.createFromOptions(files, {
  baseOptions: {
    modelAssetPath: new URL("../../../../../../../android/app/hand-model/assets/hand_landmarker.task", import.meta.url).href,
    delegate: "CPU",
  },
  canvas: new OffscreenCanvas(640, 480),
  runningMode: "VIDEO",
  numHands: 4,
});
const body = PoseLandmarker.createFromOptions(files, {
  baseOptions: { modelAssetPath: "/sign-practice/pose_landmarker_lite.task", delegate: "CPU" },
  canvas: new OffscreenCanvas(640, 480), runningMode: "VIDEO", numPoses: 3,
});

self.onmessage = async ({ data: { frame, timestamp } }: MessageEvent<{ frame: ImageBitmap; timestamp: number }>) => {
  try {
    const [hands, pose] = await Promise.all([detector, body]);
    const { landmarks, handedness } = hands.detectForVideo(frame, timestamp);
    const poses = pose.detectForVideo(frame, timestamp).landmarks;
    const { indices } = selection.select(landmarks.map((points, i) => ({ points, score: handedness[i]?.[0]?.score })), poses, frame.width / frame.height, timestamp);
    self.postMessage(indices.map((index): Hand => {
      const side = handedness[index]?.[0]?.categoryName;
      return { side: side === "Left" || side === "Right" ? side : null, points: landmarks[index].map(({ x, y }) => [x, y]) };
    }));
  } catch {
    fail();
  } finally {
    frame.close();
  }
};

Promise.all([detector, body]).then(() => self.postMessage("ready"), fail);
