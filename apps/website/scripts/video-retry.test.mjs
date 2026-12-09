import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
	classifyVideoMediaError,
	classifyVideoPlayRejection,
	reloadAndPlayVideo,
} from "../lib/video-playback.ts";

test("video playback classifier distinguishes network, decode, unsupported, and play rejections", () => {
	assert.equal(classifyVideoMediaError({ code: 2 }).kind, "network");
	assert.equal(classifyVideoMediaError({ code: 3 }).kind, "decode");
	assert.equal(classifyVideoMediaError({ code: 4 }).kind, "unsupported");
	assert.equal(classifyVideoMediaError(null).kind, "network");

	assert.equal(
		classifyVideoPlayRejection(
			Object.assign(new Error("Autoplay blocked"), { name: "NotAllowedError" }),
		).kind,
		"play_rejected",
	);
	assert.equal(
		classifyVideoPlayRejection(new Error("Aborted"), { code: 3 }).kind,
		"decode",
	);
});

test("reloadAndPlayVideo forces load on error/readyState 0 and propagates play rejection", async () => {
	let loaded = 0;
	const video = {
		error: { code: 2 },
		readyState: 0,
		playbackRate: 1,
		loop: false,
		currentTime: 3,
		load() {
			loaded++;
		},
		play() {
			return Promise.reject(new Error("still offline"));
		},
	};
	await assert.rejects(
		() =>
			reloadAndPlayVideo(video, {
				forceReload: false,
				rate: 0.75,
				loop: true,
			}),
		/still offline/,
	);
	assert.equal(loaded, 1);
	assert.equal(video.playbackRate, 0.75);
	assert.equal(video.loop, true);
	assert.equal(video.currentTime, 0);
});

for (const mode of [
	"sentence-network-retry",
	"sentence-decode-and-play-reject",
	"sign-video-masked-retry",
	"arrange-a11y",
]) {
	test(`video retry and a11y probe: ${mode}`, () => {
		const result = spawnSync(
			process.execPath,
			[
				fileURLToPath(
					new URL("./fixtures/video-retry-probe.mjs", import.meta.url),
				),
				mode,
			],
			{ encoding: "utf8", timeout: 30000 },
		);
		assert.equal(
			result.status,
			0,
			result.stderr || result.stdout || String(result.error),
		);
	});
}
