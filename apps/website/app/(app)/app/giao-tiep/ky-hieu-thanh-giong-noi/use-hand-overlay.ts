import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { drawHands, drawOpenCv, type Hand, readOpenCv, readServiceHands } from "./hand-landmarks";

// Every second frame of a 30 FPS camera, about 15 FPS.
const frameIntervalMs = 60;

/** Service points stand in until the in-browser detector is ready, and whenever it cannot run. */
export function useHandOverlay(video: RefObject<HTMLVideoElement | null>, active: boolean) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const openCvCanvas = useRef<HTMLCanvasElement>(null);
  const source = useRef<"off" | "service" | "browser">("off");
  const [preparing, setPreparing] = useState(false);

  const draw = useCallback((read: (width: number, height: number) => Hand[]) => {
    const { videoWidth = 0, videoHeight = 0 } = video.current ?? {};
    if (canvas.current && videoWidth && videoHeight) drawHands(canvas.current, read(videoWidth, videoHeight), videoWidth, videoHeight);
  }, [video]);

  // Without a result it clears what the service drew last.
  const drawService = useCallback((result?: { landmarks: unknown; opencv: unknown }) => {
    if (source.current === "service") draw((width, height) => readServiceHands(result?.landmarks, width, height));
    const { videoWidth = 0, videoHeight = 0 } = video.current ?? {};
    if (openCvCanvas.current && videoWidth && videoHeight) {
      drawOpenCv(openCvCanvas.current, readOpenCv(result?.opencv, videoWidth, videoHeight), videoWidth, videoHeight);
    }
  }, [draw, video]);

  useEffect(() => {
    const element = video.current;
    if (!active || !element) return;
    source.current = "service";
    let worker: Worker | undefined;
    let callback = 0;
    let busy = false;
    let last = -Infinity;

    function release() {
      worker?.terminate();
      worker = undefined;
      element?.cancelVideoFrameCallback?.(callback);
      setPreparing(false);
      draw(() => []);
    }

    function fallBack() {
      release();
      source.current = "service";
    }

    function onFrame(now: number) {
      if (!element || !worker) return;
      callback = element.requestVideoFrameCallback(onFrame);
      // One frame in flight: a slow device lowers the drawing rate instead of queueing frames.
      if (busy || now - last < frameIntervalMs) return;
      last = now;
      busy = true;
      createImageBitmap(element).then((frame) => {
        if (worker) worker.postMessage({ frame, timestamp: now }, [frame]);
        else frame.close();
      }, () => { busy = false; });
    }

    if ("OffscreenCanvas" in window && "requestVideoFrameCallback" in element) {
      setPreparing(true);
      worker = new Worker(new URL("./hand-worker.ts", import.meta.url));
      worker.onerror = fallBack;
      worker.onmessage = ({ data }: MessageEvent<"ready" | "failed" | Hand[]>) => {
        if (data === "failed") fallBack();
        else if (data === "ready") callback = element.requestVideoFrameCallback(onFrame);
        else {
          busy = false;
          source.current = "browser";
          setPreparing(false);
          draw(() => data);
        }
      };
    }

    return () => {
      release();
      source.current = "off";
    };
  }, [active, draw, video]);

  return { canvas, openCvCanvas, preparing, drawService };
}
