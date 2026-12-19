import { ApiError } from "../../../../../lib/app-session.ts";
import { sessionExpired } from "../../../../../lib/auth-rules.ts";
import { record } from "../../../../../lib/auth-session.ts";
import { fitCapture } from "./hand-landmarks.ts";
import { bestResult, empty, type Recognition } from "./sign-flow.ts";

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
  capture: (sequence: number, timestamp: number, segmentId?: number) => Promise<Blob | null>;
  onState: (state: StreamState) => void;
  onResult: (result: CameraResult) => void;
  onComplete: (result: Recognition) => void;
};

const timeoutMs = 10_000;
const frameIntervalMs = 100;
let nextSegmentId = 1;

export function isCameraSessionExpired(error: unknown) {
  return error instanceof ApiError ? error.status === 401 : error instanceof Error && error.message === sessionExpired;
}

export function openCameraStream({ mode, signal, issueTicket, openSocket, capture, onState, onResult, onComplete }: StreamOptions) {
  if (signal.aborted) return;
  const lifetime = new AbortController();
  const { signal: active } = lifetime;
  let socket: Socket | undefined;
  let deadline: ReturnType<typeof setTimeout>;
  let pump: ReturnType<typeof setInterval> | undefined;
  let capturing = false;
  let awaitingAck: number | undefined;
  let sequence = 0;
  let phase: "waiting" | "capturing" | "ending" | "results" = "waiting";
  let segmentId: number | undefined;
  let endSent = false;
  let finishTimer: ReturnType<typeof setTimeout> | undefined;
  let best = empty;
  let pending: number | undefined;
  const sent = new Map<number, number>();

  function stop() {
    lifetime.abort();
    clearTimeout(finishTimer);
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

  function control(type: "segment_start" | "segment_end") {
    try { socket?.send(JSON.stringify({ type, segment_id: segmentId })); }
    catch { fail("offline"); }
  }

  function complete() {
    if (active.aborted || phase !== "ending") return;
    clearTimeout(finishTimer);
    phase = "results";
    segmentId = undefined;
    sent.clear();
    onComplete(best);
  }

  function finishIfReady(timedOut = false) {
    if (active.aborted || phase !== "ending" || (capturing && !timedOut)) return;
    if (segmentId && !endSent) {
      endSent = true;
      control("segment_end");
    }
    if (timedOut || (segmentId ? !sent.size : pending === undefined)) complete();
  }

  async function sendFrame() {
    const destination = socket;
    if ((phase !== "capturing" && phase !== "results") ||
        destination?.readyState !== 1 || destination.bufferedAmount !== 0 ||
        capturing || awaitingAck !== undefined) return;
    capturing = true;
    const selection = phase === "results";
    const timestamp = performance.timeOrigin + performance.now();
    try {
      const frame = await capture(sequence, timestamp, segmentId);
      if (!frame || active.aborted || destination.readyState !== 1 || destination.bufferedAmount !== 0) return;
      if (!selection && phase === "results") return;
      destination.send(frame);
      sent.set(sequence, timestamp);
      // Selection can run indefinitely. Only recent frames can contribute to a hold.
      if (selection) sent.delete(sequence - 10);
      else pending = sequence;
      awaitingAck = sequence++;
      deadline = setTimeout(() => fail("timeout"), timeoutMs);
    } catch {
      fail("offline");
    } finally {
      capturing = false;
      finishIfReady();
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
          if (message.segment_control === true) segmentId = nextSegmentId++;
          clearTimeout(deadline);
          pump = setInterval(() => { void sendFrame(); }, frameIntervalMs);
          onState("ready");
        } else if (message?.type === "frame_received" && awaitingAck !== undefined && message.sequence === awaitingAck) {
          awaitingAck = undefined;
          clearTimeout(deadline);
        } else if (message?.type === "segment_result" && phase === "ending" && segmentId &&
            endSent && message.segment_id === segmentId && Array.isArray(message.candidates) &&
            (message.confirmed === null || typeof message.confirmed === "string")) {
          const label = message.confirmed?.trim() || null;
          best = { label, candidates: readSignCandidates(message.candidates, null, null).slice(0, 3), notSure: !label };
          complete();
        } else if (message?.type === "result" && typeof message.hands === "number") {
          const { sequence, timestamp_ms: timestamp } = message;
          if (typeof sequence !== "number" || typeof timestamp !== "number" || sent.get(sequence) !== timestamp ||
              (message.segment_id !== undefined && message.segment_id !== segmentId)) return;
          // A receipt or the first landmarks can precede inference on the same frame.
          const observed = record(message.inference)?.observation_timestamp_ms;
          const processed = typeof observed === "number" && Math.abs(observed - timestamp) <= 1;
          const label = typeof message.confirmed === "string" ? message.confirmed.trim() || null : null;
          const candidates = readSignCandidates(message.candidates, label, message.score).slice(0, 3);
          onResult({
            processed, sequence, sampledAt: timestamp - performance.timeOrigin,
            hands: message.hands,
            candidates, label,
            landmarks: message.landmarks,
            opencv: message.opencv,
          });
          if (segmentId || phase === "results" || !processed) return;
          best = bestResult(best, { label, candidates, notSure: !label });
          // The service may drop intermediate frames in favor of the latest one.
          if (pending === sequence) pending = undefined;
          finishIfReady();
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
  return {
    start() {
      if (phase !== "waiting" || active.aborted) return;
      phase = "capturing";
      if (segmentId) control("segment_start");
    },
    end() {
      if (phase !== "capturing" || active.aborted) return;
      phase = "ending";
      finishTimer = setTimeout(() => finishIfReady(true), 1500);
      finishIfReady();
    },
  };
}

export function captureCameraFrame(video: HTMLVideoElement, sequence: number, timestamp: number, segmentId?: number): Promise<Blob | null> {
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
        sequence, timestamp_ms: timestamp, segment_id: segmentId, width, height, format: "jpeg", rotation: 0, mirrored: false,
      }));
      const prefix = new ArrayBuffer(4);
      new DataView(prefix).setUint32(0, header.byteLength);
      resolve(new Blob([prefix, header, image]));
    }, "image/jpeg", 0.78);
    // toBlob snapshots the bitmap before encoding it off the capture path.
    canvas.width = 0;
  });
}
