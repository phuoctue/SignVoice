import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { openCameraStream } from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/camera-stream.ts";
import { ApiError } from "../lib/app-session.ts";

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
  socket.message({ type: "result", hands: 1, confirmed: "a", landmarks: [[1, 2]] });
  socket.message({ type: "frame_received", sequence: 99 });
  await tick();
  assert.equal(socket.sent.length, 2);
  assert.deepEqual(state.results, [{ hands: 1, label: "a" }]);
  socket.message({ type: "frame_received", sequence: 0 });
  await tick();
  assert.equal(socket.sent.length, 3);
  state.controller.abort();
  await tick();
  assert.equal(socket.sent.length, 3);
  assert.equal(socket.readyState, 3);
});
