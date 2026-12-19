import { type RefObject, useCallback, useEffect, useRef } from "react";
import { drawHands, type Hand, readServiceHands } from "./hand-landmarks";

// Every second frame of a 30 FPS camera, about 15 FPS.
const frameIntervalMs = 60;

/** Service points stand in until the in-browser detector is ready, and whenever it cannot run. */
export function useHandOverlay(video: RefObject<HTMLVideoElement | null>, active: boolean, onHands: (hands: Hand[]) => void) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const browser = useRef(false);
  const lastService = useRef(-Infinity);
  const report = useRef(onHands);
  report.current = onHands;

  const draw = useCallback((hands: Hand[]) => {
    const { videoWidth = 0, videoHeight = 0 } = video.current ?? {};
    if (canvas.current && videoWidth && videoHeight) {
      drawHands(canvas.current, hands, videoWidth, videoHeight);
      report.current(hands);
    }
  }, [video]);

  const drawService = useCallback((landmarks: unknown, capturing: boolean) => {
    const element = video.current;
    if (capturing) lastService.current = performance.now();
    if ((capturing || !browser.current) && element?.videoWidth && element.videoHeight) {
      draw(readServiceHands(landmarks, element.videoWidth, element.videoHeight));
    }
  }, [draw, video]);

  useEffect(() => {
    const element = video.current;
    if (!active || !element) return;
    let worker: Worker | undefined;
    let callback = 0;
    let busy = false;
    let last = -Infinity;

    function release() {
      worker?.terminate();
      worker = undefined;
      element?.cancelVideoFrameCallback?.(callback);
      browser.current = false;
      lastService.current = -Infinity;
    }

    function onFrame(now: number) {
      if (!element || !worker) return;
      callback = element.requestVideoFrameCallback(onFrame);
      // Reuse measured points during capture instead of running two detectors on the same frame.
      if (now - lastService.current < 300) return;
      // One frame in flight: a slow device lowers the drawing rate instead of queueing frames.
      if (busy || now - last < frameIntervalMs) return;
      last = now;
      busy = true;
      createImageBitmap(element).then((frame) => {
        if (worker) worker.postMessage({ frame, timestamp: now }, [frame]);
        else frame.close();
      }, () => { busy = false; });
    }

    if ("OffscreenCanvas" in window && "requestVideoFrameCallback" in element && "createImageBitmap" in window) {
      try {
        worker = new Worker(new URL("./hand-worker.ts", import.meta.url));
      } catch { return; }
      worker.onerror = release;
      worker.onmessage = ({ data }: MessageEvent<"ready" | "failed" | Hand[]>) => {
        if (data === "failed") release();
        else if (data === "ready") callback = element.requestVideoFrameCallback(onFrame);
        else {
          busy = false;
          browser.current = true;
          if (performance.now() - lastService.current >= 300) draw(data);
        }
      };
    }

    return release;
  }, [active, draw, video]);

  return { canvas, draw, drawService, browser };
}
