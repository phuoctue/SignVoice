// Offline benchmark: real reference pixels and the same SDK/models used by the production worker.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const cache = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
const pw = fs
	.readdirSync(cache)
	.map((x) => path.join(cache, x, "node_modules/playwright"))
	.find(fs.existsSync);
const { chromium } = require(pw);
const root = path.resolve(__dirname, "..");
const media =
	process.env.V51_REFERENCE_VIDEO ||
	"E:/WorkSpace/SignVoice/SignVoice/deploy/sign-library-media/20edee18fc6181e69b24357f1a8a1ab971a6b1042a5d111960af51160b03ecc7.mp4";
const worker = `self.exports={}; importScripts('/v51-vision.cjs');
let hand,pose;
onmessage=async({data})=>{try {
if(data.init){const files=await exports.FilesetResolver.forVisionTasks('/sign-practice/wasm');
const started=performance.now();
hand=await exports.HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'/sign-practice/hand_landmarker.task',delegate:data.delegate},canvas:new OffscreenCanvas(640,480),runningMode:'VIDEO',numHands:2});
pose=await exports.PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'/sign-practice/pose_landmarker_lite.task',delegate:data.delegate},canvas:new OffscreenCanvas(640,480),runningMode:'VIDEO',numPoses:1});
postMessage({initialized:true,ms:performance.now()-started});return;}
const start=performance.now();const p=pose.detectForVideo(data.frame,data.time);const h=hand.detectForVideo(data.frame,data.time); data.frame.close();
postMessage({ms:performance.now()-start,hands:h.landmarks.length,pose:p.landmarks.length,frame:{hands:{landmarks:h.landmarks,handedness:h.handedness},body:{landmarks:p.landmarks},time:data.time}});
}catch(e){postMessage({error:e.message});}};`;
(async () => {
	const browser = await chromium.launch({
		headless: true,
		executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
	});
	try {
		const page = await browser.newPage();
		await page.route("**/v51-bench", (r) =>
			r.fulfill({
				contentType: "text/html",
				body: "<!doctype html><title>Local benchmark</title><body></body>",
			}),
		);
		await page.route("**/v51-worker.js", (r) =>
			r.fulfill({ contentType: "application/javascript", body: worker }),
		);
		await page.route("**/v51-vision.cjs", (r) =>
			r.fulfill({
				contentType: "application/javascript",
				body: fs.readFileSync(
					path.join(
						root,
						"../../node_modules/@mediapipe/tasks-vision/vision_bundle.cjs",
					),
				),
			}),
		);
		await page.route("**/v51-reference.mp4", (r) =>
			r.fulfill({ contentType: "video/mp4", body: fs.readFileSync(media) }),
		);
		page.on("console", (m) => {
			if (m.text().startsWith("V51")) process.stderr.write(m.text() + "\n");
		});
		await page.goto("http://127.0.0.1:3198/v51-bench");
		const results = await page.evaluate(
			async ({ delegates, widths, timestamps }) => {
				const video = document.createElement("video");
				video.src = "/v51-reference.mp4";
				video.muted = true;
				document.body.append(video);
				await new Promise((r, j) => {
					const timer = setTimeout(
						() => j(new Error("video load timeout")),
						15000,
					);
					video.onloadeddata = () => {
						clearTimeout(timer);
						r();
					};
					video.onerror = j;
				});
				const results = [];
				for (const delegate of delegates)
					for (const width of widths) {
						console.log("V51 benchmark " + delegate + " " + width);
						const worker = new Worker("/v51-worker.js");
						const send = (msg, transfer = []) =>
							new Promise((resolve, reject) => {
								const timer = setTimeout(
									() => reject(new Error("benchmark timeout")),
									60000,
								);
								worker.onmessage = (e) => {
									clearTimeout(timer);
									resolve(e.data);
								};
								worker.onerror = (e) => {
									clearTimeout(timer);
									reject(new Error(e.message));
								};
								worker.postMessage(msg, transfer);
							});
						try {
							const init = await send({ init: true, delegate });
							if (init.error) throw new Error(init.error);
							const bitmap = () => {
								const scale = Math.min(
									1,
									width / Math.max(video.videoWidth, video.videoHeight),
								);
								return createImageBitmap(video, {
									resizeWidth: Math.round(video.videoWidth * scale),
									resizeHeight: Math.round(video.videoHeight * scale),
								});
							};
							// Exercise real hand/pose shaders before the recording clock, as the practice preview does.
							for (let warm = 1; warm <= 2; warm++) {
								const image = await bitmap();
								const ready = await send({ frame: image, time: warm }, [image]);
								if (ready.error) throw new Error(ready.error);
							}
							const times = [],
								frames = [];
							let hands = 0,
								pose = 0;
							video.pause();
							video.currentTime = 0;
							void video.play();
							while (!video.ended && frames.length < 80) {
								const time = await new Promise((resolve, reject) => {
									const timer = setTimeout(
										() => reject(new Error("video frame timeout")),
										10000,
									);
									const ended = () => {
										clearTimeout(timer);
										resolve(null);
									};
									video.addEventListener("ended", ended, { once: true });
									video.requestVideoFrameCallback((_now, metadata) => {
										clearTimeout(timer);
										video.removeEventListener("ended", ended);
										resolve(metadata.mediaTime * 1000);
									});
								});
								if (time === null) break;
								const frame = await bitmap();
								const out = await send({ frame, time: time + 1000 }, [frame]);
								if (out.error) throw new Error(out.error);
								times.push(out.ms);
								frames.push(out.frame);
								hands += Number(out.hands > 0);
								pose += Number(out.pose > 0);
							}
							video.pause();
							if (frames.length < 6)
								throw new Error(`TOO_FEW_VIDEO_FRAMES:${frames.length}`);
							const steady = times.slice(2).sort((a, b) => a - b);
							const mean = steady.reduce((a, b) => a + b, 0) / steady.length;
							results.push({
								delegate,
								width,
								aspect: video.videoWidth / video.videoHeight,
								frames,
								initMs: Math.round(init.ms),
								inferenceMeanMs: +mean.toFixed(1),
								inferenceP95Ms:
									+steady[Math.floor(steady.length * 0.95)].toFixed(1),
								inferenceFps: +(1000 / mean).toFixed(1),
								handCoverage: hands / frames.length,
								poseCoverage: pose / frames.length,
							});
						} catch (e) {
							results.push({ delegate, width, error: e.message });
						} finally {
							worker.terminate();
						}
					}
				return results;
			},
			{
				delegates: (process.env.V51_DELEGATES || "GPU,CPU").split(","),
				widths: (process.env.V51_WIDTHS || "640,480").split(",").map(Number),
				timestamps: JSON.parse(
					fs.readFileSync(
						path.join(
							root,
							"lib/sign-practice/__fixtures__/ban-khoe-khong.json",
						),
						"utf8",
					),
				).timestampsMs,
			},
		);
		const { extractClip, toLandmarkFrame } = await import(
			"../lib/sign-practice/capture/extractor.ts"
		);
		const { adaptD1Template, matchSign } = await import(
			"../lib/sign-practice/matcher.ts"
		);
		const packed = JSON.parse(
			fs.readFileSync(
				path.join(root, "lib/sign-practice/__fixtures__/ban-khoe-khong.json"),
				"utf8",
			),
		);
		const template = await adaptD1Template(packed, {
			dominantHand: "right",
			motion: "dynamic",
			reviewed: false,
			policyAllowed: true,
		});
		for (const result of results)
			if (result.frames) {
				const source = result.frames.map((f) =>
					toLandmarkFrame(f.hands, f.body, result.aspect, f.time),
				);
				const clip = extractClip(source, result.aspect, "right");
				const match = matchSign({ ...clip, mask: clip.observedMask }, template);
				if (
					process.env.V51_SAVE_REPLAY &&
					result.delegate === "GPU" &&
					result.width === 640
				)
					fs.writeFileSync(
						process.env.V51_SAVE_REPLAY,
						JSON.stringify({ aspect: result.aspect, source }),
					);
				result.pixelReplay = {
					score: match.score,
					passed: match.passed(0.5),
					quality: match.quality,
					reasons: match.reasons,
				};
				delete result.frames;
			}
		console.log(JSON.stringify(results, null, 2));
	} catch (e) {
		console.error(e);
		throw e;
	} finally {
		await Promise.race([
			browser.close(),
			new Promise((r) => setTimeout(r, 5000)),
		]);
	}
})().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
