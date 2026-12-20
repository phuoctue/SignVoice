import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { isCameraSessionExpired, openCameraStream } from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/camera-stream.ts";
import { empty, type Recognition } from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/sign-flow.ts";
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
  const completed: Recognition[] = [];
  const frames: { sequence: number; timestamp_ms: number; segment_id?: number }[] = [];
  let encode = async (): Promise<Blob | null> => new Blob(["fixture"]);
  const controller = new AbortController();
  let controls: ReturnType<typeof openCameraStream>;
  function connect(signal: AbortSignal) {
    controls = openCameraStream({
      mode: "letters", issueTicket, signal,
      openSocket() {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket;
      },
      capture(sequence, timestamp_ms, segment_id) {
        frames.push({ sequence, timestamp_ms, segment_id });
        return encode();
      },
      onState: (state) => states.push(state),
      onResult: (result) => results.push(result),
      onComplete: (result) => completed.push(result),
    });
  }
  test.after(() => controller.abort());
  connect(controller.signal);
  await Promise.resolve();
  const ready = (socket: FakeSocket, segment_control?: boolean) => {
    socket.dispatchEvent(new Event("open"));
    socket.message({ type: "ready", stream_protocol: 2, segment_control });
    controls?.start();
  };
  const tick = async () => { test.mock.timers.tick(100); await Promise.resolve(); };
  return { sockets, states, results, completed, controller, connect, ready, frames, tick,
    end() { controls?.end(); }, setEncode(fn: typeof encode) { encode = fn; } };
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
  const frame = state.frames[0];
  socket.message({ type: "result", ...frame, inference: { observation_timestamp_ms: frame.timestamp_ms }, hands: 1, confirmed: "a", landmarks: [[1, 2]] });
  socket.message({ type: "frame_received", sequence: 99 });
  await tick();
  assert.equal(socket.sent.length, 2);
  assert.deepEqual(state.results, [{ sequence: 0, sampledAt: frame.timestamp_ms - performance.timeOrigin, processed: true, hands: 1, label: "a", candidates: [{ label: "a", score: null }], landmarks: [[1, 2]], opencv: undefined }]);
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
  await state.tick();
  const frame = { type: "result", ...state.frames[0], hands: 1 };
  state.end();
  for (const time of [null, frame.timestamp_ms - 100, frame.timestamp_ms + 100]) {
    socket.message({ ...frame, confirmed: "stale", inference: { observation_timestamp_ms: time } });
  }
  assert.equal(state.completed.length, 0);
  socket.message({ ...frame, confirmed: "sign", inference: { observation_timestamp_ms: Math.round(frame.timestamp_ms) } });
  assert.deepEqual(state.results.map(value => (value as { processed: boolean }).processed), [false, false, false, true]);
  assert.equal(state.completed[0]?.label, "sign");
});

test("only sent sequence and timestamp pairs can update pose or finish a capture", async t => {
  const s = await fixture(t);
  const socket = s.sockets[0];
  s.ready(socket);
  await s.tick();
  const frame = s.frames[0];
  const result = { ...frame, type: "result", hands: 1, confirmed: "stale", inference: { observation_timestamp_ms: frame.timestamp_ms } };
  s.end();
  for (const invalid of [{ sequence: 1 }, { sequence: undefined }, { timestamp_ms: frame.timestamp_ms - 6000 },
    { timestamp_ms: undefined }, { hands: undefined }, { segment_id: "previous" }]) socket.message({ ...result, ...invalid });
  assert.deepEqual(s.results, []);
  socket.message({ ...result, inference: undefined });
  assert.deepEqual(s.completed, []);
  t.mock.timers.tick(1500);
  assert.deepEqual(s.completed, [empty]);
  socket.message(result);
  assert.equal(s.results.length, 1);
});

test("an empty encode or unsent frame never adds an inference wait", async t => {
  const s = await fixture(t);
  s.ready(s.sockets[0]);
  s.setEncode(async () => null);
  await s.tick();
  s.setEncode(async () => { s.sockets[0].bufferedAmount = 1; return new Blob(); });
  await s.tick();
  s.end();
  assert.equal(s.sockets[0].sent.length, 1);
  assert.deepEqual(s.completed, [empty]);
});

test("the last sent frame wins over dropped frames and a final null encode", async t => {
  const s = await fixture(t);
  const socket = s.sockets[0];
  s.ready(socket);
  await s.tick();
  socket.message({ type: "frame_received", sequence: 0 });
  await s.tick();
  const frame = s.frames[1];
  socket.message({ type: "frame_received", sequence: 1 });
  const candidates = [{ label: "A", score: .3 }, { label: "B", score: .5 }, { label: "C", score: .2 }];
  socket.message({ ...frame, type: "result", hands: 2, candidates, inference: { observation_timestamp_ms: frame.timestamp_ms } });
  const last = Promise.withResolvers<Blob | null>();
  s.setEncode(() => last.promise);
  await s.tick();
  s.end();
  assert.deepEqual(s.completed, []);
  last.resolve(null);
  await Promise.resolve();
  assert.deepEqual(s.completed, [{ label: null, candidates, notSure: true }]);
});

test("segment control brackets the final encode and only the matching final ranking is used", async t => {
  const s = await fixture(t);
  const socket = s.sockets[0];
  s.ready(socket, true);
  const { segment_id } = JSON.parse(socket.sent[1] as string);
  assert.ok(Number.isSafeInteger(segment_id));
  assert.deepEqual(JSON.parse(socket.sent[1] as string), { type: "segment_start", segment_id });
  const last = Promise.withResolvers<Blob | null>();
  s.setEncode(() => last.promise);
  await s.tick();
  assert.equal(s.frames[0].segment_id, segment_id);
  s.end();
  assert.equal(socket.sent.length, 2);
  const candidates = [{ label: "A", score: .2 }, { label: "B", score: .7 }, { label: "C", score: .1 }];
  const result = { type: "segment_result", segment_id, confirmed: null, candidates };
  socket.message(result);
  last.resolve(new Blob());
  await Promise.resolve();
  assert.ok(socket.sent[2] instanceof Blob);
  assert.deepEqual(JSON.parse(socket.sent[3] as string), { type: "segment_end", segment_id });
  socket.message({ type: "result", ...s.frames[0], hands: 1, confirmed: "other", inference: { observation_timestamp_ms: s.frames[0].timestamp_ms } });
  socket.message({ ...result, segment_id: segment_id - 1 });
  socket.message({ ...result, candidates: undefined });
  assert.deepEqual(s.completed, []);
  socket.message(result);
  socket.message({ ...result, confirmed: "late" });
  assert.deepEqual(s.completed, [{ label: null, candidates, notSure: true }]);
});

test("only fresh, untagged selection frames can update the pose after segment_end", async t => {
  const s = await fixture(t);
  const socket = s.sockets[0];
  s.ready(socket, true);
  await s.tick();
  const { segment_id } = s.frames[0];
  socket.message({ type: "frame_received", sequence: 0, segment_id });
  s.end();
  const candidates = [{ label: "con mèo", score: .8 }];
  socket.message({ type: "segment_result", segment_id, confirmed: "con mèo", candidates });
  await s.tick();
  assert.equal(s.frames[1].segment_id, undefined);
  socket.message({ type: "result", ...s.frames[0], hands: 1 });
  socket.message({ type: "result", ...s.frames[1], segment_id, hands: 1 });
  assert.deepEqual(s.results, []);
  socket.message({ type: "result", ...s.frames[1], hands: 1 });
  assert.equal(s.results.length, 1);
  assert.deepEqual(s.completed, [{ label: "con mèo", candidates, notSure: false }]);
});

test("empty segments finish immediately and a missing final result never promotes interim scores", async t => {
  const s = await fixture(t);
  s.ready(s.sockets[0], true);
  s.setEncode(async () => null);
  await s.tick();
  s.end();
  assert.equal(JSON.parse(s.sockets[0].sent[2] as string).type, "segment_end");
  assert.deepEqual(s.completed, [empty]);
  s.controller.abort();
  const retry = new AbortController();
  t.after(() => retry.abort());
  s.connect(retry.signal);
  await Promise.resolve();
  const socket = s.sockets[1];
  s.ready(socket, true);
  s.setEncode(async () => new Blob());
  await s.tick();
  const frame = s.frames[1];
  assert.ok(Number(frame.segment_id) > Number(s.frames[0].segment_id));
  socket.message({ ...frame, type: "result", hands: 1, confirmed: "interim", inference: { observation_timestamp_ms: frame.timestamp_ms } });
  s.end();
  t.mock.timers.tick(1500);
  assert.deepEqual(s.completed, [empty, empty]);
});

test("an encoder that outlives the grace period cannot send after segment_end", async t => {
  const s = await fixture(t);
  const socket = s.sockets[0];
  s.ready(socket, true);
  const last = Promise.withResolvers<Blob | null>();
  s.setEncode(() => last.promise);
  await s.tick();
  s.end();
  t.mock.timers.tick(1500);
  last.resolve(new Blob());
  await Promise.resolve();
  assert.deepEqual(s.completed, [empty]);
  assert.equal(socket.sent.length, 3);
  assert.equal(JSON.parse(socket.sent[2] as string).type, "segment_end");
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
