import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { ActiveSpan } from "../lib/sign-practice/capture/active-span.ts";
import {
	CameraSession,
	createInferenceBitmap,
} from "../lib/sign-practice/capture/camera-session.ts";
import {
	extractClip,
	toLandmarkFrame,
} from "../lib/sign-practice/capture/extractor.ts";
import { adaptD1Template } from "../lib/sign-practice/matcher.ts";
import { LandmarkWorker } from "../lib/sign-practice/capture/camera-session.ts";
import {
	createPracticeCapture,
	clearPracticeModelCache,
} from "../lib/sign-practice/capture/index.ts";
import type { LandmarkFrame } from "../lib/sign-practice/types.ts";

const golden = JSON.parse(
	readFileSync(
		new URL(
			"../lib/sign-practice/__fixtures__/python-golden.json",
			import.meta.url,
		),
		"utf8",
	),
);
function unpack(text: string) {
	const bytes = Buffer.from(text, "base64");
	return Array.from({ length: bytes.length / 8 }, (_, i) =>
		bytes.readDoubleLE(i * 8),
	);
}
function frames(): LandmarkFrame[] {
	const hands = unpack(golden.handsF64LE),
		pose = unpack(golden.poseF64LE);
	return Array.from({ length: 8 }, (_, t) => ({
		timestampMs: t * 150,
		hands: [0, 1].map((s) =>
			Array.from({ length: 21 }, (_, j) =>
				hands.slice(t * 126 + s * 63 + j * 3, t * 126 + s * 63 + j * 3 + 3),
			),
		),
		pose: Array.from({ length: 33 }, (_, j) =>
			pose.slice(t * 132 + j * 4, t * 132 + j * 4 + 4),
		),
	}));
}

test("capture extractor matches independently generated D1 packed fixture", async () => {
	const packed = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/d1-packed.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const reference = await adaptD1Template(packed, {
		dominantHand: "right",
		motion: "dynamic",
		reviewed: true,
	});
	const clip = extractClip(frames(), 1, "right");
	for (let i = 0; i < clip.features.length; i++) {
		assert.equal(clip.mask[i], reference.mask[i]);
		if (clip.mask[i])
			assert.ok(
				Math.abs(clip.features[i] - reference.features[i] * reference.scale) <=
					0.00051,
				`feature ${i}`,
			);
	}
	const expected = Buffer.from(golden.normalizedF32LE, "base64");
	assert.equal(expected.length, clip.features.length * 4);
	for (let i = 0; i < clip.features.length; i++)
		assert.ok(Math.abs(clip.features[i] - expected.readFloatLE(i * 4)) < 1e-5);
});

test("short gaps provide geometry but preserve detector presence and raw gap duration", () => {
	const source = frames();
	for (const [i, frame] of source.entries()) frame.timestampMs = i * 50;
	source[3].hands[0] = null;
	const clip = extractClip(source, 4 / 3, "right", source.length);
	const index = 3 * 134 + 27;
	assert.equal(clip.mask[index], 1);
	assert.equal(clip.observedMask[index], 1);
	assert.equal(clip.features[3 * 134 + 132], 0);
	assert.equal(clip.capture.maxHandGapMs[0], 100);
	assert.equal(clip.bridgedHands, true);
	source[2].hands[0] = source[4].hands[0] = null;
	assert.equal(extractClip(source, 4 / 3, "right", source.length).observedMask[index], 1);
	source[5].hands[0] = null;
	assert.equal(extractClip(source, 4 / 3, "right", source.length).mask[index], 1);
	// A pause in capture is not four frames of regular tracking loss.
	for (const f of source.slice(4)) f.timestampMs += 1500;
	const long = extractClip(source, 4 / 3, "right", source.length);
	assert.equal(long.mask[index], 0);
	assert.ok(Number.isNaN(long.features[index]));
	assert.equal(long.capture.maxHandGapMs[0], 1750);
});

test("hand bridges use measured cadence and grade longer gaps without a step", () => {
	for (const fps of [8, 12, 15, 24, 30]) {
		const source = [...frames(), ...frames()];
		for (const [i, frame] of source.entries()) frame.timestampMs = i * 1000 / fps;
		let credit = 1;
		for (let length = 1; length <= 6; length++) {
			source[length + 2].hands[0] = null;
			const clip = extractClip(source, 1, "right", source.length);
			assert.equal(clip.mask[3 * 134 + 27], 1);
			assert.equal(clip.features[3 * 134 + 132], 0);
			const next = clip.bridgeCredit!;
			if (length <= 3 || length * 1000 / fps <= 350) assert.equal(next, 1);
			else assert.ok(next < credit && credit - next < .15);
			credit = next;
		}
	}
});

test("edge holds require a real track and do not extend the capture span", () => {
	const source = frames();
	source[0].hands[0] = source[1].hands[0] = source[7].hands[0] = null;
	for (const [i, frame] of source.entries()) frame.timestampMs = i * 50;
	const clip = extractClip(source, 1, "right", 8);
	assert.equal(clip.features[27], clip.features[2 * 134 + 27]);
	assert.equal(clip.features[7 * 134 + 27], clip.features[6 * 134 + 27]);
	assert.equal(clip.features[132], 0);
	assert.equal(source[0].hands[0], null);
	source[0].hands[1] = source[7].hands[1] = null;
	assert.equal(extractClip(source, 1, "right").capture.sourceFrames, 6);
	source[4].hands[0] = null;
	for (const [i, frame] of source.entries()) frame.timestampMs = i * 200;
	assert.equal(extractClip(source, 1, "right", 6).mask[3 * 134 + 27], 1);
});

test("anatomical slots follow D1 pose wrists even when SDK labels disagree", () => {
	const raw = frames()[0];
	const points = (p: number[]) => ({
		x: p[0],
		y: p[1],
		z: p[2],
		visibility: p[3],
	});
	const hand = raw.hands[0];
	assert.ok(hand);
	raw.pose[15] = [...hand[0], 1];
	raw.pose[16] = [0.99, 0.99, 0, 1];
	const result = toLandmarkFrame(
		{
			landmarks: [hand.map(points)],
			handedness: [[{ categoryName: "Right" }]],
		},
		{ landmarks: [raw.pose.map(points)] },
		1,
		125,
	);
	assert.deepEqual(result.hands[0], hand);
	assert.equal(result.hands[1], null);
});

test("active span removes resting ends and rejects a frozen or too short attempt", () => {
	const span = new ActiveSpan();
	const seed = frames()[0];
	for (let i = 0; i < 32; i++) {
		const f = structuredClone(seed);
		f.timestampMs = i * 100;
		if (i >= 6 && i <= 21)
			for (const hand of f.hands)
				if (hand) for (const p of hand) p[0] += (i - 6) * 0.01;
		if (i > 21)
			for (const hand of f.hands) if (hand) for (const p of hand) p[0] += 0.15;
		span.push(f, 1);
	}
	const result = span.finish();
	assert.deepEqual(result.reasons, []);
	assert.ok(result.frames[0].timestampMs >= 400);
	assert.ok(result.frames[result.frames.length - 1].timestampMs <= 2400);
	const frozen = new ActiveSpan();
	for (let i = 0; i < 30; i++)
		frozen.push({ ...seed, timestampMs: i * 100 }, 1);
	assert.ok(frozen.finish().reasons.includes("FROZEN_INPUT"));
	const short = new ActiveSpan();
	for (const [i, frame] of frames().slice(0, 3).entries()) short.push({...frame, timestampMs:i*100}, 1);
	assert.ok(short.finish().reasons.includes("TOO_SHORT"));
});

test("permission cancellation settles promptly even while browser prompt stays pending", async () => {
	const mock = mockCamera();
	const session = new CameraSession({
		...mock,
		getUserMedia: () => new Promise(() => {}),
	});
	const opened = session.open();
	session.stop();
	await assert.rejects(
		Promise.race([
			opened,
			new Promise((_, reject) =>
				setTimeout(() => reject(new Error("permission promise hung")), 100),
			),
		]),
		{ name: "AbortError" },
	);
	session.dispose();
});

test("camera exposes denied/unsupported and closes tracks on playback failure", async () => {
	const denied = mockCamera();
	const session = new CameraSession({
		...denied,
		getUserMedia: async () => {
			throw new DOMException("Denied", "NotAllowedError");
		},
	});
	await assert.rejects(session.open());
	assert.equal(session.state, "denied");
	session.dispose();
	const missing = new CameraSession(mockCamera());
	await assert.rejects(missing.open(), /UNSUPPORTED/);
	assert.equal(missing.state, "unsupported");
	missing.dispose();
	const bad = mockCamera();
	bad.video.play = async () => {
		throw new Error("play failed");
	};
	const playback = new CameraSession({
		...bad,
		getUserMedia: async () => bad.stream,
	});
	await assert.rejects(playback.open(), /play failed/);
	assert.equal(bad.stops(), 1);
	assert.equal(playback.state, "error");
	playback.dispose();
});

test("camera drops frames during inference and closes a bitmap resolved after stop", async () => {
	const mock = mockCamera();
	let callback: (now: number) => void = () => {};
	mock.video.requestVideoFrameCallback = (next) => {
		callback = next as typeof callback;
		return 1;
	};
	mock.video.cancelVideoFrameCallback = () => {};
	let calls = 0,
		closed = 0;
	let resolve!: (bitmap: ImageBitmap) => void;
	const session = new CameraSession({
		...mock,
		getUserMedia: async () => mock.stream,
		createBitmap: () => {
			calls++;
			return new Promise((r) => {
				resolve = r;
			});
		},
	});
	await session.open();
	const recording = session.record(async () => false);
	callback(0);
	callback(100);
	callback(200);
	assert.equal(calls, 1);
	session.stop();
	resolve({
		close: () => {
			closed++;
		},
	} as ImageBitmap);
	await assert.rejects(recording, { name: "AbortError" });
	await new Promise((r) => setImmediate(r));
	assert.equal(closed, 1);
	assert.equal(mock.stops(), 1);
	session.dispose();
});

test("worker abort terminates inference and rejects every pending operation", async () => {
	let terminated = 0,
		posted = 0,
		closed = 0;
	const worker = {
		postMessage: () => {
			posted++;
		},
		terminate: () => {
			terminated++;
		},
		onmessage: null,
		onerror: null,
	} as unknown as Worker;
	const signal = new AbortController();
	const detector = new LandmarkWorker({ worker, signal: signal.signal });
	assert.equal(typeof detector.whenIdle, "function");
	const pending = detector.detect(
		{
			close: () => {
				closed++;
			},
		} as ImageBitmap,
		100,
	);
	let idle = false;
	const readyForNextPreview = detector.whenIdle().then(() => { idle = true; });
	await Promise.resolve();
	assert.equal(idle, false);
	await assert.rejects(
		detector.detect(
			{
				close: () => {
					closed++;
				},
			} as ImageBitmap,
			200,
		),
		/BUSY/,
	);
	signal.abort();
	await assert.rejects(pending, { name: "AbortError" });
	await readyForNextPreview;
	assert.equal(idle, true);
	assert.equal(posted, 1);
	assert.equal(terminated, 1);
	assert.equal(closed, 2);
	detector.dispose();
	assert.equal(terminated, 1);
});

test("disposed worker cannot deliver stale model progress to the next lesson", () => {
	let progress = 0;
	const worker = {
		postMessage: () => {},
		terminate: () => {},
		onmessage: null,
		onerror: null,
	} as unknown as Worker;
	const detector = new LandmarkWorker({
		worker,
		onProgress: () => {
			progress++;
		},
	});
	const receive = worker.onmessage;
	detector.dispose();
	receive?.call(worker, {
		data: {
			id: 1,
			type: "progress",
			progress: { asset: "hand_landmarker.task", loaded: 10, total: 20 },
		},
	} as MessageEvent);
	assert.equal(progress, 0);
});

test("attempt rejects unreviewed packed templates without ever requesting camera", async () => {
	const mock = mockCamera();
	let requests = 0;
	const capture = createPracticeCapture({
		...mock,
		getUserMedia: async () => {
			requests++;
			return mock.stream;
		},
	});
	const packed = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/d1-packed.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	await assert.rejects(capture.startAttempt(packed), /REVIEW_REQUIRED/);
	assert.equal(requests, 0);
	capture.dispose();
});

test("active span caps long attempts and allows natural jitter for a static template", () => {
	const span = new ActiveSpan();
	const source = frames()[0];
	for (let i = 0; i < 100; i++) {
		const f = structuredClone(source);
		f.timestampMs = i * 100;
		for (const hand of f.hands)
			if (hand) for (const point of hand) point[0] += i * 0.004;
		span.push(f, 1);
	}
	assert.ok(span.finish().durationMs <= 8000);
	const held = new ActiveSpan("static");
	for (let i = 0; i < 18; i++) {
		const f = structuredClone(source);
		f.timestampMs = i * 100;
		for (const hand of f.hands) if (hand) hand[4][0] += (i % 2) * 0.0001;
		held.push(f, 1);
	}
	assert.deepEqual(held.finish().reasons, []);
});

function simulatedCapture(noPose = false) {
	const mock = mockCamera();
	let time = 0,
		terminated = 0;
	mock.video.play = async () => {
		time = 0;
	};
	mock.video.requestVideoFrameCallback = (callback) =>
		Number(
			setTimeout(() => {
				time += 100;
				callback(time, {} as VideoFrameCallbackMetadata);
			}, 1),
		);
	mock.video.cancelVideoFrameCallback = (id) => clearTimeout(id);
	class WorkerMock {
		ready = false;
		constructor() {
			time = 0;
		}
		onmessage?: (event: { data: unknown }) => void;
		onerror = null;
		postMessage(request: { id: number; type: string; timestampMs: number }) {
			if (request.type === "init")
				queueMicrotask(() => {
					this.ready = true;
					this.onmessage?.({
						data: { id: request.id, type: "ready", ready: { delegate: "CPU" } },
					});
				});
			else {
				if (!this.ready) {
					queueMicrotask(() =>
						this.onmessage?.({
							data: {
								id: request.id,
								type: "error",
								reason: "DETECTOR_NOT_READY",
							},
						}),
					);
					return;
				}
				const frame = structuredClone(frames()[0]);
				frame.timestampMs = request.timestampMs;
				const motion =
					Math.max(0, Math.min(15, request.timestampMs / 100 - 5)) * 0.006;
				for (const hand of frame.hands)
					if (hand) for (const p of hand) p[0] += motion;
				if (noPose)
					frame.pose = Array.from({ length: 33 }, () => [NaN, NaN, NaN, NaN]);
				queueMicrotask(() =>
					this.onmessage?.({ data: { id: request.id, type: "result", frame } }),
				);
			}
		}
		terminate() {
			terminated++;
		}
	}
	return {
		...mock,
		WorkerMock,
		terminated: () => terminated,
		createBitmap: async () =>
			({ width: 640, height: 480, close: () => {} }) as ImageBitmap,
	};
}

function installWorker(t: TestContext, worker: unknown) {
	t.after(clearPracticeModelCache);
	const previous = Object.getOwnPropertyDescriptor(globalThis, "Worker");
	Object.defineProperty(globalThis, "Worker", {
		value: worker,
		configurable: true,
		writable: true,
	});
	t.after(() => {
		if (previous) Object.defineProperty(globalThis, "Worker", previous);
		else Reflect.deleteProperty(globalThis, "Worker");
	});
}

for (const noHands of [false, true]) {
	test(`V52 capture ${noHands ? "bounds the no-hands wait" : "gives hands the full budget after 2000 ms idle"}`, async (t) => {
		t.mock.timers.enable({ apis: ["setTimeout"] });
		let frame: LandmarkFrame;
		class WorkerMock {
			onmessage?: (event: { data: unknown }) => void;
			postMessage(request: { id: number; type: string }) {
				queueMicrotask(() => this.onmessage?.({ data: request.type === "init"
					? { id: request.id, type: "ready", ready: { delegate: "CPU" } }
					: { id: request.id, type: "result", frame } }));
			}
			terminate() {}
		}
		installWorker(t, WorkerMock);
		const controller = new AbortController();
		let now = 0;
		const recordingStarts: number[] = [];
		const preview = {
			signal: controller.signal,
			stop() { controller.abort(); },
			dispose() { controller.abort(); },
			async record(process: (bitmap: ImageBitmap, timestamp: number) => Promise<boolean>) {
				for (; now <= 10000; now += 100) {
					frame = structuredClone(frames()[Math.min(7, Math.max(0, Math.floor((now - 2000) / 200)))]);
					frame.timestampMs = now;
					if (noHands || now < 2000) frame.hands = [null, null];
					if (await process({ width: 640, height: 640, close() {} } as ImageBitmap, now)) return;
					t.mock.timers.tick(100);
					if (controller.signal.aborted) throw new DOMException("cap", "AbortError");
				}
				assert.fail("capture did not terminate within its bound");
			},
		} as unknown as CameraSession;
		const mock = mockCamera();
		const capture = createPracticeCapture({ ...mock, onRecordingStart() {
			recordingStarts.push(now);
		} });
		t.after(() => capture.dispose());
		const packed = JSON.parse(readFileSync(new URL("../lib/sign-practice/__fixtures__/d1-packed.json", import.meta.url), "utf8"));
		const result = await capture.startAttempt(packed, {
			previewSession: preview,
			review: { dominantHand: "right", motion: "dynamic", reviewed: true },
		});
		if (noHands) {
			assert.equal(result.score, 0);
			assert.equal(result.quality.usable, false);
			assert.ok(result.reasons.includes("NO_HANDS"));
			assert.deepEqual(recordingStarts, []);
			assert.equal(now + 100, 8000);
		} else {
			assert.deepEqual(recordingStarts, [2000]);
			assert.equal(result.quality.usable, true, JSON.stringify(result));
			assert.ok(result.score >= 0.5, JSON.stringify(result));
			assert.ok(result.durationMs >= 1400);
		}
	});
}

test("startAttempt captures, scores with D2, releases resources, and supports retry", async (t) => {
	const mock = simulatedCapture();
	installWorker(t, mock.WorkerMock);
	const packed = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/d1-packed.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const capture = createPracticeCapture({
		...mock,
		getUserMedia: async () => mock.stream,
	});
	for (let i = 0; i < 2; i++) {
		const result = await capture.startAttempt(packed, {
			review: { dominantHand: "right", motion: "dynamic", reviewed: true },
		});
		assert.ok(Number.isFinite(result.score));
		assert.ok(result.durationMs >= 1000 && result.durationMs <= 8000);
		assert.equal(mock.video.srcObject, null);
		assert.equal(mock.stops(), i + 1);
		assert.equal(
			mock.terminated(),
			0,
			"model worker stays warm between attempts",
		);
	}
	capture.dispose();
});

test("hands-only active attempt receives numeric feedback without a pose veto", async (t) => {
	const mock = simulatedCapture(true);
	installWorker(t, mock.WorkerMock);
	const packed = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/d1-packed.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const capture = createPracticeCapture({
		...mock,
		getUserMedia: async () => mock.stream,
	});
	const result = await capture.startAttempt(packed, {
		review: { dominantHand: "right", motion: "dynamic", reviewed: true },
	});
	assert.equal(result.quality.usable, true);
	assert.ok(Number.isFinite(result.score));
	assert.ok(!result.reasons.includes("NO_USABLE_POSE"));
	assert.equal(mock.stops(), 1);
	capture.dispose();
});

test("hiding the tab cancels template fetch before camera or worker allocation", async (t) => {
	const mock = mockCamera();
	let requested = false;
	const prior = Object.getOwnPropertyDescriptor(globalThis, "window");
	Object.defineProperty(globalThis, "window", {
		value: { location: { origin: "https://fixture.invalid" } },
		configurable: true,
	});
	t.after(() => {
		if (prior) Object.defineProperty(globalThis, "window", prior);
		else Reflect.deleteProperty(globalThis, "window");
	});
	t.mock.method(
		globalThis,
		"fetch",
		async (_url: string | URL | Request, init?: RequestInit) =>
			new Promise((_resolve, reject) => {
				requested = true;
				init?.signal?.addEventListener(
					"abort",
					() => reject(new DOMException("cancelled", "AbortError")),
					{ once: true },
				);
			}),
	);
	const capture = createPracticeCapture({
		...mock,
		getUserMedia: async () => {
			throw new Error("camera must not open");
		},
	});
	const attempt = capture.startAttempt("/template.json");
	assert.equal(requested, true);
	mock.document.hidden = true;
	mock.document.dispatchEvent(new Event("visibilitychange"));
	await assert.rejects(
		Promise.race([
			attempt,
			new Promise((_, reject) =>
				setTimeout(() => reject(new Error("fetch stayed active")), 100),
			),
		]),
		{ name: "AbortError" },
	);
	capture.dispose();
});

function mockCamera() {
	const document = Object.assign(new EventTarget(), { hidden: false });
	const window = new EventTarget();
	let stops = 0;
	const track = Object.assign(new EventTarget(), {
		readyState: "live",
		stop: () => {
			stops++;
		},
	});
	const stream = {
		getTracks: () => [track],
		getVideoTracks: () => [track],
	} as unknown as MediaStream;
	const video = {
		srcObject: null,
		muted: false,
		playsInline: false,
		videoWidth: 640,
		videoHeight: 480,
		readyState: 2,
		play: async () => {},
		pause: () => {},
	} as unknown as HTMLVideoElement;
	return { document, window, stream, video, stops: () => stops };
}

test("camera cancellation closes a stream that resolves after permission was cancelled", async () => {
	const mock = mockCamera();
	let resolve!: (stream: MediaStream) => void;
	const session = new CameraSession({
		...mock,
		getUserMedia: () =>
			new Promise((r) => {
				resolve = r;
			}),
	});
	const opened = session.open();
	assert.equal(session.state, "requesting");
	session.stop();
	resolve(mock.stream);
	await assert.rejects(opened, { name: "AbortError" });
	assert.equal(mock.stops(), 1);
	assert.equal(session.state, "idle");
	assert.equal(mock.video.srcObject, null);
	session.dispose();
});

test("hidden tab, page exit and lifetime abort release camera tracks", async () => {
	for (const cause of ["hidden", "pagehide", "logout"]) {
		const mock = mockCamera();
		const lifetime = new AbortController();
		const session = new CameraSession({
			...mock,
			signal: lifetime.signal,
			getUserMedia: async () => mock.stream,
		});
		await session.open();
		assert.equal(session.state, "ready");
		if (cause === "hidden") {
			mock.document.hidden = true;
			mock.document.dispatchEvent(new Event("visibilitychange"));
		}
		if (cause === "pagehide") mock.window.dispatchEvent(new Event("pagehide"));
		if (cause === "logout") lifetime.abort();
		assert.equal(mock.stops(), 1);
		assert.equal(mock.video.srcObject, null);
		assert.equal(session.state, "idle");
		session.dispose();
		assert.equal(mock.stops(), 1);
	}
});

test("real deployed template loads after fetch under backend policy authorization", async (t) => {
	const { loadTemplate } = await import(
		"../lib/sign-practice/capture/index.ts"
	);
	const body = readFileSync(
		new URL(
			"../lib/sign-practice/__fixtures__/ban-khoe-khong.json",
			import.meta.url,
		),
		"utf8",
	);
	const review = {
		dominantHand: "right" as const,
		motion: "dynamic" as const,
		reviewed: false,
		policyAllowed: true,
	};
	t.mock.method(globalThis, "fetch", async () => new Response(body));
	const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { origin: "http://localhost" } },
	});
	t.after(() => {
		if (previous) Object.defineProperty(globalThis, "window", previous);
		else Reflect.deleteProperty(globalThis, "window");
	});
	const signal = new AbortController().signal;
	assert.equal(
		(await loadTemplate("/sign-media/tpl/fixture.json", { review }, signal))
			.quality.usable,
		true,
	);
	await assert.rejects(
		loadTemplate("/sign-media/tpl/fixture.json", {}, signal),
		/TEMPLATE_REVIEW_REQUIRED/,
	);
	for (const bad of [
		"{",
		"{}",
		body.replace("gzip-base64-int16-le", "invalid-encoding"),
	]) {
		t.mock.method(globalThis, "fetch", async () => new Response(bad));
		await assert.rejects(
			loadTemplate("/sign-media/tpl/fixture.json", { review }, signal),
			/TEMPLATE_PARSE_FAILED/,
		);
	}
	t.mock.method(
		globalThis,
		"fetch",
		async () => new Response("", { status: 404 }),
	);
	await assert.rejects(
		loadTemplate("/sign-media/tpl/fixture.json", { review }, signal),
		/TEMPLATE_UNAVAILABLE/,
	);
	t.mock.method(globalThis, "fetch", async () => {
		throw new TypeError("Failed to fetch");
	});
	await assert.rejects(
		loadTemplate("/sign-media/tpl/fixture.json", { review }, signal),
		/TEMPLATE_FETCH_FAILED/,
	);
	t.mock.method(
		globalThis,
		"fetch",
		async () =>
			new Response(
				new ReadableStream({
					start(controller) {
						controller.error(new TypeError("body interrupted"));
					},
				}),
			),
	);
	await assert.rejects(
		loadTemplate("/sign-media/tpl/fixture.json", { review }, signal),
		/TEMPLATE_FETCH_FAILED/,
	);
});

test("capture duration cap returns an honest unscorable result without treating timeout as user cancellation", async (t) => {
	const mock = simulatedCapture();
	mock.video.requestVideoFrameCallback = () => 1;
	installWorker(t, mock.WorkerMock);
	const original = globalThis.setTimeout;
	t.mock.method(globalThis, "setTimeout", ((
		callback: () => void,
		delay?: number,
	) => original(callback, delay === 8000 ? 10 : delay)) as typeof setTimeout);
	const packed = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/ban-khoe-khong.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	const capture = createPracticeCapture({
		...mock,
		getUserMedia: async () => mock.stream,
	});
	const result = await capture.startAttempt(packed, {
		review: {
			dominantHand: "right",
			motion: "dynamic",
			reviewed: false,
			policyAllowed: true,
		},
	});
	assert.equal(result.score, 0);
	assert.equal(result.quality.usable, false);
	assert.ok(result.reasons.includes("NO_HANDS"));
	capture.dispose();
});

test("V51 prepares without camera permission, then records from the existing preview", async (t) => {
	const mock = simulatedCapture();
	installWorker(t, mock.WorkerMock);
	const packed = JSON.parse(
		readFileSync(
			new URL(
				"../lib/sign-practice/__fixtures__/d1-packed.json",
				import.meta.url,
			),
			"utf8",
		),
	);
	let opens = 0,
		ready = 0;
	const getUserMedia = async () => {
		opens++;
		return mock.stream;
	};
	const capture = createPracticeCapture({
		...mock,
		getUserMedia,
		onDetectorReady: () => {
			ready++;
		},
	});
	await capture.prepare(packed, {
		review: { dominantHand: "right", motion: "dynamic", reviewed: true },
	});
	assert.equal(opens, 0, "preloading must not request camera permission");
	assert.equal(ready, 1);
	const preview = new CameraSession({ ...mock, getUserMedia });
	await preview.open();
	await capture.warmPreview();
	await capture.warmPreview();
	await capture.startAttempt(packed, { previewSession: preview });
	assert.equal(opens, 1, "recording must reuse the preview stream");
	assert.equal(mock.terminated(), 0, "worker remains warm for the next word");
	capture.dispose();
});

test("V51 a pause between phases does not end a long reference sign early", () => {
	const span = new ActiveSpan("dynamic", 1800);
	for (let i = 0; i <= 31; i++) {
		const frame = structuredClone(frames()[0]);
		frame.timestampMs = i * 100;
		const offset =
			Math.min(i, 6) * 0.01 + Math.max(0, Math.min(i - 15, 7)) * 0.01;
		for (const hand of frame.hands)
			if (hand) for (const point of hand) point[0] += offset;
		assert.equal(span.push(frame, 1), i === 31, `frame ${i}`);
	}
	assert.ok(span.finish().durationMs >= 2200);
});

test("V51 inference bounds landscape and portrait pixels without cropping", async (t) => {
	const previous = Object.getOwnPropertyDescriptor(
		globalThis,
		"createImageBitmap",
	);
	const sizes: number[][] = [];
	Object.defineProperty(globalThis, "createImageBitmap", {
		configurable: true,
		value: async (_video: HTMLVideoElement, options: ImageBitmapOptions) => {
			sizes.push([Number(options.resizeWidth), Number(options.resizeHeight)]);
			return { close() {} };
		},
	});
	t.after(() => {
		if (previous)
			Object.defineProperty(globalThis, "createImageBitmap", previous);
		else Reflect.deleteProperty(globalThis, "createImageBitmap");
	});
	await createInferenceBitmap({
		videoWidth: 1280,
		videoHeight: 720,
	} as HTMLVideoElement);
	await createInferenceBitmap({
		videoWidth: 720,
		videoHeight: 1280,
	} as HTMLVideoElement);
	assert.deepEqual(sizes, [
		[640, 360],
		[360, 640],
	]);
});

for (const cancellation of ["cancel", "dispose", "external abort"] as const) {
	test(`V53 late first-hand inference after ${cancellation} cannot re-arm recording`, async (t) => {
		let release!: () => void;
		const pendingInference = Promise.withResolvers<void>();
		class WorkerMock {
			onmessage?: (event: { data: unknown }) => void;
			postMessage(request: { id: number; type: string }) {
				if (request.type === "init") queueMicrotask(() => this.onmessage?.({
					data: { id: request.id, type: "ready", ready: { delegate: "CPU" } },
				}));
				else {
					release = () => this.onmessage?.({ data: { id: request.id, type: "result", frame: frames()[0] } });
					pendingInference.resolve();
				}
			}
			terminate() {}
		}
		installWorker(t, WorkerMock);
		const mock = mockCamera();
		let deliver!: VideoFrameRequestCallback;
		mock.video.requestVideoFrameCallback = (callback) => { deliver = callback; return 1; };
		mock.video.cancelVideoFrameCallback = () => {};
		const lifetime = new AbortController();
		const preview = new CameraSession({ ...mock, getUserMedia: async () => mock.stream,
			createBitmap: async () => ({ width: 640, height: 480, close() {} }) as ImageBitmap });
		await preview.open();
		let starts = 0;
		const capture = createPracticeCapture({ ...mock, signal: lifetime.signal, onRecordingStart() { starts++; } });
		t.after(() => capture.dispose());
		const packed = JSON.parse(readFileSync(new URL("../lib/sign-practice/__fixtures__/d1-packed.json", import.meta.url), "utf8"));
		const template = await adaptD1Template(packed, { dominantHand: "right", motion: "dynamic", reviewed: true });
		const prepared = await capture.prepare(template);
		const attempt = capture.startAttempt(prepared, { previewSession: preview });
		const rejected = assert.rejects(attempt, { name: "AbortError" });
		await new Promise<void>((resolve) => setImmediate(resolve));
		deliver(0, {} as VideoFrameCallbackMetadata);
		await pendingInference.promise;
		if (cancellation === "cancel") capture.cancel();
		else if (cancellation === "dispose") capture.dispose();
		else { lifetime.abort(); preview.stop(); }
		await rejected;
		const deadlines = t.mock.method(globalThis, "setTimeout");
		release();
		await new Promise<void>((resolve) => setImmediate(resolve));
		assert.equal(starts, 0, "cancelled inference must not notify recording start");
		assert.equal(deadlines.mock.callCount(), 0, "cancelled inference must not install a deadline");
		assert.equal(mock.video.srcObject, null);
	});
}
