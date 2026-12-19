import { type RefObject, useCallback, useEffect, useRef } from "react";
import { drawHands, type Hand, readServiceHands } from "./hand-landmarks";

/** Service points stand in until the in-browser detector is ready, and whenever it cannot run. */
export function useHandOverlay(video: RefObject<HTMLVideoElement | null>, active: boolean, onHands: (hands: Hand[], sampledAt: number) => void) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const browser = useRef(false);
  const latest = useRef<Hand[]>([]);
  const drawnAt = useRef(-Infinity);
  const paint = useRef<number | null>(null);
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const report = useRef(onHands);
  report.current = onHands;

  const clear = useCallback(() => {
    clearTimeout(expiry.current);
    if (paint.current !== null) cancelAnimationFrame(paint.current);
    paint.current = null;
    drawnAt.current = performance.now();
    const layer = canvas.current;
    if (layer) drawHands(layer, [], layer.width, layer.height);
  }, []);

  useEffect(() => clear, [clear]);

  const draw = useCallback((hands: Hand[], sampledAt: number) => {
    if (sampledAt < drawnAt.current) return;
    drawnAt.current = sampledAt;
    const { videoWidth = 0, videoHeight = 0 } = video.current ?? {};
    if (canvas.current && videoWidth && videoHeight) {
      latest.current = hands;
      paint.current ??= requestAnimationFrame(() => {
        paint.current = null;
        if (canvas.current) drawHands(canvas.current, latest.current, videoWidth, videoHeight);
      });
      clearTimeout(expiry.current);
      if (hands.length) expiry.current = setTimeout(() => {
        clear();
        report.current([], performance.now());
      }, 400);
      report.current(hands, sampledAt);
    }
  }, [clear, video]);

  const drawService = useCallback((landmarks: unknown, sampledAt: number) => {
    const element = video.current;
    if ((!browser.current || sampledAt - drawnAt.current > 150) && element?.videoWidth && element.videoHeight) {
      draw(readServiceHands(landmarks, element.videoWidth, element.videoHeight), sampledAt);
    }
  }, [draw, video]);

  useEffect(() => {
    const element = video.current;
    if (!active || !element) return;
    let worker: Worker | undefined;
    let callback = 0;
    let busy = false;
    let failures = 0;
    let last = -Infinity;

    function release() {
      worker?.terminate();
      worker = undefined;
      element?.cancelVideoFrameCallback?.(callback);
      browser.current = false;
    }

    function onFrame(now: number) {
      if (!element || !worker) return;
      callback = element.requestVideoFrameCallback(onFrame);
      // One frame in flight: a slow device lowers the drawing rate instead of queueing frames.
      if (busy || now - last < 32 || element.readyState < 2 || !element.videoWidth) return;
      last = now;
      busy = true;
      createImageBitmap(element, { resizeWidth: Math.min(element.videoWidth, 384) }).then((frame) => {
        if (!worker) { frame.close(); return; }
        failures = 0;
        try { worker.postMessage({ frame, timestamp: now }, [frame]); }
        catch { frame.close(); release(); }
      }, () => {
        // Chrome can reject a bitmap while the first camera frame is becoming available.
        busy = false;
        if (++failures >= 3) release();
      });
    }

    if ("OffscreenCanvas" in window && "requestVideoFrameCallback" in element && "createImageBitmap" in window) {
      try {
        worker = new Worker(new URL("./hand-worker.ts", import.meta.url));
      } catch { return; }
      worker.onerror = release;
      worker.onmessage = ({ data }: MessageEvent<"ready" | "failed" | Hand[]>) => {
        if (!worker) return;
        if (data === "failed") release();
        else if (data === "ready") callback = element.requestVideoFrameCallback(onFrame);
        else {
          busy = false;
          browser.current = true;
          draw(data, last);
        }
      };
    }

    return release;
  }, [active, draw, video]);

  return { canvas, draw, drawService, browser, clear };
}
