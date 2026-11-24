// Dedicated worker: frames stay in memory on this device and nothing is sent over the network.
import { HandLandmarker } from "@mediapipe/tasks-vision";
import type { Hand } from "./hand-landmarks";

const fail = () => self.postMessage("failed");

const detector = HandLandmarker.createFromOptions({
  wasmLoaderPath: new URL("../../../../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js", import.meta.url).href,
  wasmBinaryPath: new URL("../../../../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm", import.meta.url).href,
}, {
  baseOptions: {
    modelAssetPath: new URL("../../../../../../../android/app/hand-model/assets/hand_landmarker.task", import.meta.url).href,
    // The CPU delegate reaches 2 to 4 FPS, so a browser without WebGL shows the service points instead.
    // shortcut: a browser compiles the shaders once, which stalls the page for 10 to 15 s on Iris Xe; drop to the service points if that is too long.
    delegate: "GPU",
  },
  canvas: new OffscreenCanvas(640, 480),
  runningMode: "VIDEO",
  numHands: 2,
});

self.onmessage = async ({ data: { frame, timestamp } }: MessageEvent<{ frame: ImageBitmap; timestamp: number }>) => {
  try {
    const { landmarks, handedness } = (await detector).detectForVideo(frame, timestamp);
    self.postMessage(landmarks.map((points, index): Hand => {
      const side = handedness[index]?.[0]?.categoryName;
      return { side: side === "Left" || side === "Right" ? side : null, points: points.map(({ x, y }) => [x, y]) };
    }));
  } catch {
    fail();
  } finally {
    frame.close();
  }
};

detector.then(() => self.postMessage("ready"), fail);
