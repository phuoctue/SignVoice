import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { isCameraSessionExpired, openCameraStream } from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/camera-stream.ts";
import { drawHands, readAslHands, readOpenCv, readServiceHands } from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/hand-landmarks.ts";
import { emptyFrame, LEFT_HAND_START, RIGHT_HAND_START } from "../lib/asl/landmarks.ts";
import { ApiError } from "../lib/app-session.ts";
import { sessionExpired } from "../lib/auth-rules.ts";

test("camera detects a 401 independently of translated messages and preserves local expiry", () => {
  for (const message of ["Unauthorized", "Your session has expired.", "Phiên không hợp lệ"]) {
    const error = new ApiError(401, "AUTH_SESSION_INVALID");
    error.message = message;
    assert.equal(isCameraSessionExpired(error), true);
  }
  assert.equal(isCameraSessionExpired(new Error(sessionExpired)), true);
  for (const error of [new ApiError(403, "AUTH_FORBIDDEN"), new ApiError(500, "UNKNOWN"), new TypeError("offline"), null]) {
    assert.equal(isCameraSessionExpired(error), false);
  }
});

class FakeSocket extends EventTarget {
  readyState: 0 | 1 | 2 | 3 = 1;
  bufferedAmount = 0;
  sent: (string | Blob)[] = [];
  send(value: string | Blob) { this.sent.push(value); }
  close() { this.readyState = 3; }
  message(value: unknown) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(value) }));
  }
  disconnect(code: number) {
    this.readyState = 3;
    this.dispatchEvent(Object.assign(new Event("close"), { code }));
  }
}

async function fixture(test: TestContext, issueTicket = async (_signal: AbortSignal) => "fixture") {
  test.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const sockets: FakeSocket[] = [];
  const states: string[] = [];
  const results: unknown[] = [];
  const controller = new AbortController();
  const connect = (signal: AbortSignal) => openCameraStream({
    mode: "letters", issueTicket, signal,
    openSocket() {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
    capture: async () => new Blob(["fixture"]),
    onState: (state) => states.push(state),
    onResult: (result) => results.push(result),
  });
  test.after(() => controller.abort());
  connect(controller.signal);
  await Promise.resolve();
  const ready = (socket: FakeSocket) => {
    socket.dispatchEvent(new Event("open"));
    socket.message({ type: "ready", stream_protocol: 2 });
  };
  return { sockets, states, results, controller, connect, ready };
}

test("a 401 stops before the WebSocket opens", async (t) => {
  const state = await fixture(t, async () => { throw new ApiError(401, "AUTH_SESSION_INVALID"); });
  assert.deepEqual(state.states, ["connecting", "expired"]);
  assert.equal(state.sockets.length, 0);
});

test("an unavailable transport and a busy AI have distinct states", async (t) => {
  const state = await fixture(t);
  state.sockets[0].dispatchEvent(new Event("error"));
  assert.equal(state.states.at(-1), "offline");
  state.connect(state.controller.signal);
  await Promise.resolve();
  state.sockets[1].disconnect(1013);
  assert.equal(state.states.at(-1), "busy");
});

test("a missing ready or ACK times out and reconnect starts a fresh socket", async (t) => {
  const state = await fixture(t);
  t.mock.timers.tick(10_000);
  assert.equal(state.states.at(-1), "timeout");
  assert.equal(state.sockets[0].readyState, 3);
  state.connect(state.controller.signal);
  await Promise.resolve();
  const socket = state.sockets[1];
  state.ready(socket);
  assert.deepEqual(JSON.parse(socket.sent[0] as string), { mode: "letters" });
  assert.equal(state.states.at(-1), "ready");
  t.mock.timers.tick(100);
  await Promise.resolve();
  assert.equal(socket.sent.length, 2);
  t.mock.timers.tick(10_000);
  assert.equal(state.states.at(-1), "timeout");
  assert.equal(socket.readyState, 3);
});

test("only a matching ACK unlocks a fresh frame and queued bytes block capture", async (t) => {
  const state = await fixture(t);
  const socket = state.sockets[0];
  state.ready(socket);
  const tick = async () => { t.mock.timers.tick(100); await Promise.resolve(); };
  socket.bufferedAmount = 1;
  await tick();
  assert.equal(socket.sent.length, 1);
  socket.bufferedAmount = 0;
  await tick();
  socket.message({ type: "result", sequence: 0, timestamp_ms: performance.timeOrigin + 120, hands: 1, confirmed: "a", landmarks: [[1, 2]] });
  socket.message({ type: "frame_received", sequence: 99 });
  await tick();
  assert.equal(socket.sent.length, 2);
  assert.deepEqual(state.results, [{ sequence: 0, sampledAt: 120, processed: true, hands: 1, label: "a", candidates: [{ label: "a", score: null }], landmarks: [[1, 2]], opencv: undefined }]);
  socket.message({ type: "frame_received", sequence: 0 });
  await tick();
  assert.equal(socket.sent.length, 3);
  state.controller.abort();
  await tick();
  assert.equal(socket.sent.length, 3);
  assert.equal(socket.readyState, 3);
});

test("an early landmark packet does not finish the capture before its inference", async (t) => {
  const state = await fixture(t);
  const socket = state.sockets[0];
  state.ready(socket);
  const frame = { type: "result", sequence: 2, timestamp_ms: 1000.3, hands: 1 };
  for (const time of [null, 900, 1000]) socket.message({ ...frame, inference: { observation_timestamp_ms: time } });
  assert.deepEqual(state.results.map(value => (value as { processed: boolean }).processed), [false, false, true]);
});

test("service points lose the JPEG letterbox and malformed hands are skipped", () => {
  const hand = (point: unknown) => Array.from({ length: 21 }, () => point);
  assert.deepEqual(readServiceHands([hand([.25, .75])], 640, 480)[0], { side: null, points: hand([.25, .75]) });
  // A portrait frame fills the middle 360 of 640 pixels, so .21875 and .78125 are its edges.
  const portrait = readServiceHands([hand([.21875, 0]), hand([.78125, 1])], 480, 640);
  assert.deepEqual(portrait.map(({ points }) => points[0]), [[0, 0], [1, 1]]);
  assert.deepEqual(readServiceHands(undefined, 640, 480), []);
  assert.deepEqual(readServiceHands([hand([Number.NaN, 1]), hand(null), [[1, 2]], hand([0, 0])], 640, 480), []);
});

test("OpenCV boxes and flow use the same mapping and drop malformed values", () => {
  assert.deepEqual(readOpenCv({
    regions: [{ box: [.25, .25, .5, .5], hull: [[.25, .25], [.75, .25], [.5, .75]] }, { box: ["x"], hull: [[0, 0]] }, null],
    flow_vectors: [[[0, 0], [.5, .5]], [[0, 0]], "x"],
  }, 640, 480), {
    shapes: [[[.25, .25], [.75, .25], [.75, .75], [.25, .75]], [[.25, .25], [.75, .25], [.5, .75]]],
    arrows: [[[0, 0], [.5, .5]]],
  });
  assert.deepEqual(readOpenCv(undefined, 640, 480), { shapes: [], arrows: [] });
});

test("drawing uses video pixels, one color per side and clears old hands", (t) => {
  const calls: unknown[] = [];
  class FakePath { moveTo() {} arc() {} lineTo(x: number, y: number) { calls.push([x, y]); } }
  t.after(() => Reflect.deleteProperty(globalThis, "Path2D"));
  Object.assign(globalThis, { Path2D: FakePath });
  const context = { strokeStyle: "", clearRect: (...area: number[]) => calls.push(area), stroke() { calls.push(context.strokeStyle); }, fill() {} };
  const canvas = { width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement;
  const points = Array.from({ length: 21 }, () => [.5, .25] as const);
  drawHands(canvas, [{ side: "Left", points }, { side: "Right", points }], 1280, 720);
  assert.deepEqual([canvas.width, canvas.height, calls[0]], [1280, 720, [0, 0, 1280, 720]]);
  assert.deepEqual(calls.filter((call) => typeof call === "string" && call.startsWith("#")), ["#22d3ee", "#22d3ee", "#fb923c", "#fb923c"]);
  // 21 bones a hand.
  assert.equal(calls.filter((call) => Array.isArray(call) && call.length === 2 && call[0] === 640 && call[1] === 180).length, 42);
  calls.length = 0;
  drawHands(canvas, [], 1280, 720);
  assert.deepEqual(calls, [[0, 0, 1280, 720]]);
});

test("the ASL adapter draws normalized hand landmarks at the video center", (t) => {
  const frame = emptyFrame();
  for (const start of [LEFT_HAND_START, RIGHT_HAND_START]) {
    for (let at = 0; at < 21; at++) {
      frame[(start + at) * 3] = .5;
      frame[(start + at) * 3 + 1] = .5;
    }
  }
  const hands = readAslHands(frame);
  assert.deepEqual(hands.map(({ side, points }) => [side, points[0]]), [["Left", [.5, .5]], ["Right", [.5, .5]]]);
  const bones: number[][] = [];
  const joints: number[][] = [];
  class FakePath {
    moveTo() {}
    lineTo(x: number, y: number) { bones.push([x, y]); }
    arc(x: number, y: number) { joints.push([x, y]); }
  }
  t.after(() => Reflect.deleteProperty(globalThis, "Path2D"));
  Object.assign(globalThis, { Path2D: FakePath });
  const context = { clearRect() {}, stroke() {}, fill() {} };
  const canvas = { width: 0, height: 0, getContext: () => context } as unknown as HTMLCanvasElement;
  drawHands(canvas, hands, 640, 480);
  assert.deepEqual([canvas.width, canvas.height], [640, 480]);
  assert.deepEqual(bones, Array.from({ length: 42 }, () => [320, 240]));
  assert.deepEqual(joints, Array.from({ length: 42 }, () => [320, 240]));
  frame[LEFT_HAND_START * 3] = Number.NaN;
  assert.deepEqual(readAslHands(frame).map(({ side }) => side), ["Right"]);
  assert.deepEqual(readAslHands(emptyFrame()), []);
});

test("the overlay bundles the pinned hand model", () => {
  const model = readFileSync(new URL("../../../android/app/hand-model/assets/hand_landmarker.task", import.meta.url));
  assert.equal(createHash("sha256").update(model).digest("hex"), "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1");
});
