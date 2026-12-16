import assert from "node:assert/strict";
import test from "node:test";
import { CameraSession } from "../lib/sign-practice/capture/camera-session.ts";

function fixture() {
  const applied: unknown[] = [];
  const track = Object.assign(new EventTarget(), {
    readyState: "live", stop() {}, getCapabilities: () => ({ zoom: { min: 1, max: 4 } }),
    applyConstraints: async (constraints: unknown) => { applied.push(constraints); },
  });
  return { applied, stream: { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream,
    video: { pause() {}, play: async () => {}, srcObject: null } as unknown as HTMLVideoElement,
    document: Object.assign(new EventTarget(), { hidden: false }), window: new EventTarget() };
}

test("demo opts into 4:3 and minimum zoom while other camera callers retain 16:9 and zoom", async () => {
  for (const demo of [false, true]) {
    const mock = fixture(), seen: MediaStreamConstraints[] = [];
    const session = new CameraSession({ ...mock,
      ...(demo ? { videoConstraints: { height: { ideal: 960 }, aspectRatio: { ideal: 4 / 3 } }, minimizeZoom: true } : {}),
      getUserMedia: async constraints => { seen.push(constraints); return mock.stream; },
    });
    await session.open();
    assert.deepEqual(seen[0].video, { width: { ideal: 1280 }, height: { ideal: demo ? 960 : 720 },
      aspectRatio: { ideal: demo ? 4 / 3 : 16 / 9 }, facingMode: { ideal: "user" }, frameRate: { ideal: 30, max: 30 } });
    assert.deepEqual(mock.applied, demo ? [{ advanced: [{ zoom: 1 }] }] : []);
    session.dispose();
  }
});

test("demo relaxes dimensions for the selected 16:9 camera and ignores unsupported zoom", async () => {
  const mock = fixture(), seen: MediaStreamConstraints[] = [];
  mock.stream.getVideoTracks()[0].applyConstraints = async () => { throw new Error("driver zoom"); };
  const session = new CameraSession({ ...mock, minimizeZoom: true,
    videoConstraints: { deviceId: { exact: "usb" }, height: { ideal: 960 }, aspectRatio: { ideal: 4 / 3 } },
    getUserMedia: async constraints => {
      seen.push(constraints);
      if (seen.length === 1) throw new DOMException("dimensions", "OverconstrainedError");
      return mock.stream;
    },
  });
  await session.open();
  assert.deepEqual(seen[1], { audio: false, video: { deviceId: { exact: "usb" } } });
  assert.equal(session.state, "ready");
  session.dispose();
});
