import { ApiError } from "../../../../../lib/app-session.ts";
import { sessionExpired } from "../../../../../lib/auth-rules.ts";
import { record } from "../../../../../lib/auth-session.ts";
import { fitCapture } from "./hand-landmarks.ts";

import { readSignCandidates, type SignCandidate } from "../../../../../lib/sign-candidates.ts";

export type CameraMode = "words" | "letters" | "digits" | "all";
export type StreamState = "connecting" | "ready" | "offline" | "busy" | "timeout" | "expired";
export type CameraResult = { sequence: number; sampledAt: number; processed: boolean; hands: number; label: string | null; candidates: SignCandidate[]; landmarks: unknown; opencv: unknown };

type Socket = Pick<WebSocket, "addEventListener" | "readyState" | "bufferedAmount" | "send" | "close">;
type StreamOptions = {
  mode: CameraMode;
  signal: AbortSignal;
  issueTicket: (signal: AbortSignal) => Promise<string>;
  openSocket: (ticket: string) => Socket;
  capture: (sequence: number, timestamp: number) => Promise<Blob | null>;
  onState: (state: StreamState) => void;
  onResult: (result: CameraResult) => void;
};

const timeoutMs = 10_000;
const frameIntervalMs = 100;

export function isCameraSessionExpired(error: unknown) {
  return error instanceof ApiError ? error.status === 401 : error instanceof Error && error.message === sessionExpired;
}

export function openCameraStream({ mode, signal, issueTicket, openSocket, capture, onState, onResult }: StreamOptions) {
  if (signal.aborted) return;
  const lifetime = new AbortController();
  const { signal: active } = lifetime;
  let socket: Socket | undefined;
  let deadline: ReturnType<typeof setTimeout>;
  let pump: ReturnType<typeof setInterval> | undefined;
  let capturing = false;
  let awaitingAck: number | undefined;
  let sequence = 0;

  function stop() {
    lifetime.abort();
    clearTimeout(deadline);
    clearInterval(pump);
    signal.removeEventListener("abort", stop);
    if (socket && socket.readyState < 2) socket.close();
  }

  function fail(state: StreamState) {
    if (active.aborted) return;
    stop();
    onState(state);
  }

  async function sendFrame() {
    const destination = socket;
    if (destination?.readyState !== 1 || destination.bufferedAmount !== 0 ||
        capturing || awaitingAck !== undefined) return;
    capturing = true;
    try {
      const frame = await capture(sequence, performance.timeOrigin + performance.now());
      if (!frame || active.aborted || destination.readyState !== 1 || destination.bufferedAmount !== 0) return;
      awaitingAck = sequence++;
      deadline = setTimeout(() => fail("timeout"), timeoutMs);
      destination.send(frame);
    } catch {
      fail("offline");
    } finally {
      capturing = false;
    }
  }

  async function connect() {
    try {
      // Keep the ticket in the handshake only. Never forward the URL or socket errors to the UI.
      let ticket: string | undefined = await issueTicket(active);
      try {
        if (active.aborted) return;
        socket = openSocket(ticket);
      } finally {
        ticket = undefined;
      }
      const connection = socket;
      connection.addEventListener("open", () => {
        try { connection.send(JSON.stringify({ mode })); } catch { fail("offline"); }
      }, { signal: active });
      connection.addEventListener("error", () => fail("offline"), { signal: active });
      connection.addEventListener("close", (event) => fail(event.code === 1013 ? "busy" : "offline"), { signal: active });
      connection.addEventListener("message", (event) => {
        if (typeof event.data !== "string") return;
        let message: ReturnType<typeof record>;
        try { message = record(JSON.parse(event.data)); } catch { return; }
        if (message?.type === "ready" && pump === undefined) {
          if (message.stream_protocol !== 2) { fail("offline"); return; }
          clearTimeout(deadline);
          pump = setInterval(() => { void sendFrame(); }, frameIntervalMs);
          onState("ready");
        } else if (message?.type === "frame_received" && awaitingAck !== undefined && message.sequence === awaitingAck) {
          awaitingAck = undefined;
          clearTimeout(deadline);
        } else if (message?.type === "result" && pump !== undefined && typeof message.hands === "number") {
          // A receipt or the first landmarks can precede inference on the same frame.
          const observed = record(message.inference)?.observation_timestamp_ms;
          onResult({
            processed: !message.inference || (typeof observed === "number" && typeof message.timestamp_ms === "number" && observed >= message.timestamp_ms - 1),
            sequence: typeof message.sequence === "number" && Number.isSafeInteger(message.sequence) ? message.sequence : -1,
            sampledAt: typeof message.timestamp_ms === "number" ? message.timestamp_ms - performance.timeOrigin : -Infinity,
            hands: message.hands,
            candidates: readSignCandidates(message.candidates, message.confirmed, message.score),
            label: typeof message.confirmed === "string" ? message.confirmed.trim() || null : null,
            landmarks: message.landmarks,
            opencv: message.opencv,
          });
        }
        // The service closes on protocol errors. Wait for the close code instead of exposing its message.
      }, { signal: active });
    } catch (error) {
      const expired = error instanceof ApiError
        ? error.status === 401 || error.code === "GUEST_TRIAL_EXPIRED" || error.code === "GUEST_DATA_EXPIRED"
        : error instanceof Error && error.message === sessionExpired;
      fail(expired ? "expired" : "offline");
    }
  }

  signal.addEventListener("abort", stop, { once: true });
  onState("connecting");
  deadline = setTimeout(() => fail("timeout"), timeoutMs);
  void connect();
}

export function captureCameraFrame(video: HTMLVideoElement, sequence: number, timestamp: number): Promise<Blob | null> {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return Promise.resolve(null);
  const { width, height, left, top, frameWidth, frameHeight } = fitCapture(video.videoWidth, video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) return Promise.resolve(null);
  context.drawImage(video, left, top, frameWidth, frameHeight);
  return new Promise((resolve) => {
    canvas.toBlob((image) => {
      if (!image) { resolve(null); return; }
      const header = new TextEncoder().encode(JSON.stringify({
        sequence, timestamp_ms: timestamp, width, height, format: "jpeg", rotation: 0, mirrored: false,
      }));
      const prefix = new ArrayBuffer(4);
      new DataView(prefix).setUint32(0, header.byteLength);
      resolve(new Blob([prefix, header, image]));
    }, "image/jpeg", 0.78);
    // toBlob snapshots the bitmap before encoding it off the capture path.
    canvas.width = 0;
  });
}
