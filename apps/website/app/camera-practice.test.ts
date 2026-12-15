import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ApiError } from "../lib/app-session.ts";
import { sessionExpired } from "../lib/auth-rules.ts";
import {
	BYPASS_REASON_COPY,
	cameraUnavailableReason,
	cameraPracticeMode,
	buildBypassAttemptPayload,
	CAMERA_SCORER_VERSION,
	DEFAULT_CAMERA_POLICY,
	buildScoredAttemptPayload,
	CAMERA_BYPASS_REASONS,
	CAMERA_REASONS,
	type CameraPolicy,
	classifyCameraError,
	recoverCameraSubmission,
	computeQualityScalar,
	decodeCameraAttemptVerdict,
	decodeCameraPolicy,
	decodeSignTemplate,
	generateAttemptId,
	getCameraPolicy,
	isSignTemplateAvailable,
	isValidAttemptId,
	mapCameraReasonsToVi,
	mapCameraReasonToVi,
	normalizeCameraReasons,
	qualityLevelLabel,
	type SessionRequest,
	submitCameraAttempt,
} from "../lib/camera-practice-api.ts";
import { decodeTopic, resolveResumeTarget } from "./(app)/app/tu-dien/learn-data.ts";
import {
	firstLessonForPolicy,
	hasCameraPracticeStep,
	isLessonUnlockedForPolicy,
	isWordCameraCleared,
	lessonPhase,
	type StudyWord,
} from "./(app)/app/tu-dien/study-model.ts";

const TOPIC_ID = "1123456789abcdef01234567";
const ENTRY_ID = "0123456789abcdef01234567";
const HASH = "a".repeat(64);

function makeWord(
	id: string,
	overrides: Partial<StudyWord> = {},
): StudyWord {
	return {
		id,
		word: id,
		stage: "LEARNING",
		cameraStatus: "NONE",
		definition: "",
		usageExample: "",
		categoryName: "Chủ đề",
		imagePaths: [],
		...overrides,
	};
}

const GATE_ON_POLICY: CameraPolicy = {
	enabled: true,
	thresholds: { score: 0.82, quality: 0.8 },
	scorerVersion: "landmark-dtw-v1",
	requiredForProgress: true,
	bypassReasons: [...CAMERA_BYPASS_REASONS],
	allowedTemplateStatuses: ["READY"],
};

test('camera unavailability needs a real failure and clears only progression', () => {
  assert.equal(cameraUnavailableReason('idle', GATE_ON_POLICY), undefined);
  assert.equal(cameraUnavailableReason('camera_busy', GATE_ON_POLICY), undefined);
  assert.equal(cameraUnavailableReason('unsupported', GATE_ON_POLICY), undefined);
  assert.equal(cameraUnavailableReason('denied', GATE_ON_POLICY), 'PERMISSION_DENIED');
  assert.equal(cameraUnavailableReason('no_camera', GATE_ON_POLICY), 'NO_CAMERA');
  assert.equal(cameraUnavailableReason('denied', {...GATE_ON_POLICY, bypassReasons: ['NO_TEMPLATE']}), undefined);
  const word = makeWord(ENTRY_ID, {cameraStatus: 'NOT_APPLICABLE', signTemplate: {status: 'READY', version: '1', url: `/sign-media/tpl/${HASH}.json`}});
  assert.equal(isWordCameraCleared(word, GATE_ON_POLICY), true);
  assert.equal(isWordCameraCleared({...word, cameraStatus: 'NONE'}, GATE_ON_POLICY), false);
  assert.equal(decodeTopic({topic: {_id: TOPIC_ID, name: 'Topic'}, items: [{...word, _id: ENTRY_ID}], pagination: {total: 1, page: 1, pages: 1}})?.items[0]?.cameraStatus, 'NOT_APPLICABLE');
});

test("decodeCameraPolicy strictly validates D3/D4 contract and allowedTemplateStatuses", () => {
	const decoded = decodeCameraPolicy({
		enabled: true,
		thresholds: { score: 0.82, quality: 0.8 },
		scorerVersion: "landmark-dtw-v1",
		requiredForProgress: true,
		bypassReasons: ["NO_CAMERA", "PERMISSION_DENIED", "ACCESSIBILITY", "NO_TEMPLATE", "DEVICE_UNSUPPORTED"],
		allowedTemplateStatuses: ["READY", "NEEDS_REVIEW"],
	});
	assert.ok(decoded);
	assert.equal(decoded.enabled, true);
	assert.equal(decoded.requiredForProgress, true);
	assert.deepEqual(decoded.allowedTemplateStatuses, ["READY", "NEEDS_REVIEW"]);

	const defaultAllowed = decodeCameraPolicy({
		enabled: false,
		thresholds: { score: 0.8, quality: 0.75 },
		scorerVersion: "landmark-dtw-v1",
		requiredForProgress: false,
		bypassReasons: ["NO_TEMPLATE"],
	});
	assert.deepEqual(defaultAllowed?.allowedTemplateStatuses, ["READY"]);

	assert.equal(decodeCameraPolicy({}), undefined);
	assert.equal(
		decodeCameraPolicy({
			enabled: true,
			thresholds: { score: 1.5, quality: 0.8 },
			scorerVersion: "landmark-dtw-v1",
			requiredForProgress: true,
			bypassReasons: [],
		}),
		undefined,
	);
	assert.equal(
		decodeCameraPolicy({
			enabled: true,
			thresholds: { score: 0.8, quality: 0.8 },
			scorerVersion: "bad version!",
			requiredForProgress: true,
			bypassReasons: [],
		}),
		undefined,
	);
});

test("decodeSignTemplate and isSignTemplateAvailable enforce managed URLs and allowed statuses", () => {
	const ready = decodeSignTemplate({
		status: "READY",
		url: `/sign-media/tpl/${HASH}.json`,
		version: "1",
	});
	assert.deepEqual(ready, { status: "READY", url: `/sign-media/tpl/${HASH}.json`, version: "1" });
	assert.equal(isSignTemplateAvailable(ready, ["READY"]), true);

	const review = decodeSignTemplate({
		status: "NEEDS_REVIEW",
		url: `/sign-media/tpl/${HASH}.json`,
		version: "1",
	});
	assert.equal(isSignTemplateAvailable(review, ["READY"]), false);
	assert.equal(isSignTemplateAvailable(review, ["READY", "NEEDS_REVIEW"]), true);
	assert.equal(isSignTemplateAvailable(null, ["READY", "NEEDS_REVIEW"]), false);

	assert.equal(
		decodeSignTemplate({ status: "FAILED", url: `/sign-media/tpl/${HASH}.json`, version: "1" }),
		null,
	);
	assert.equal(
		decodeSignTemplate({ status: "READY", url: "https://evil.example/tpl.json", version: "1" }),
		null,
	);
	assert.equal(
		decodeSignTemplate({ status: "READY", url: "/sign-media/tpl/../manifest.json", version: "1" }),
		null,
	);
});

test("decodeTopic decodes cameraStatus, unlocked, and signTemplate per item", () => {
	const decoded = decodeTopic({
		topic: { _id: TOPIC_ID, name: "Giao tiếp", learnerCount: 2 },
		enrolled: true,
		summary: { total: 2, learning: 1, remembered: 1, review: 0 },
		items: [
			{
				_id: ENTRY_ID,
				word: "Xin chào",
				stage: "LEARNING",
				cameraStatus: "PASSED",
				cameraExempt: true,
				unlocked: true,
				signTemplate: { status: "READY", url: `/sign-media/tpl/${HASH}.json`, version: "1" },
				videoUrl: `/sign-media/${HASH}.mp4`,
				imageUrls: [],
			},
			{
				_id: "0123456789abcdef01234568",
				word: "Cảm ơn",
				stage: "LEARNING",
				cameraStatus: "NONE",
				unlocked: false,
				signTemplate: null,
				videoUrl: `/sign-media/${HASH}.mp4`,
				imageUrls: [],
			},
		],
		pagination: { page: 1, pages: 1, total: 2 },
		resumePage: 1,
	});
	assert.ok(decoded);
	assert.equal(decoded.items[0].cameraStatus, "PASSED");
	assert.equal(decoded.items[0].cameraExempt, true);
	assert.equal(decoded.items[1].cameraExempt, false);
	assert.equal(decoded.items[0].unlocked, true);
	assert.deepEqual(decoded.items[0].signTemplate, {
		status: "READY",
		url: `/sign-media/tpl/${HASH}.json`,
		version: "1",
	});
	assert.equal(decoded.items[1].cameraStatus, "NONE");
	assert.equal(decoded.items[1].unlocked, false);
	assert.equal(decoded.items[1].signTemplate, null);
});

test("computeQualityScalar caps unusable captures below passing thresholds and normalizes capture reasons", () => {
	assert.equal(
		computeQualityScalar({
			usable: true,
			coverage: 0.92,
			poseCoverage: 0.96,
			fps: 12,
			durationMs: 2500,
			motion: 0.08,
			referenceMotion: 0.09,
		}),
		0.92,
	);
	const frozenQuality = computeQualityScalar(
		{
			usable: false,
			coverage: 0.95,
			poseCoverage: 0.99,
			fps: 12,
			durationMs: 2500,
			motion: 0,
			referenceMotion: 0.09,
		},
		["FROZEN_INPUT"],
	);
	assert.ok(frozenQuality <= 0.35, "unusable clip never exceeds backend quality threshold");
	assert.equal(
		computeQualityScalar(
			{
				usable: false,
				coverage: 0,
				poseCoverage: 0,
				fps: 0,
				durationMs: 1200,
				motion: 0,
				referenceMotion: 0,
			},
			["NO_USABLE_POSE"],
		),
		0,
	);
	assert.deepEqual(normalizeCameraReasons(["NO_USABLE_POSE", "NO_USABLE_HANDS", "NO_POSE", "UNKNOWN_CODE", "TOO_SHORT"]), [
		"NO_POSE",
		"NO_HANDS",
		"TOO_SHORT",
	]);
});

test("payload builders and submitCameraAttempt enforce D4 strict contract", async () => {
	const attemptId = generateAttemptId();
	assert.equal(isValidAttemptId(attemptId), true);

	const scored = buildScoredAttemptPayload({
		attemptId,
		entryId: ENTRY_ID.toUpperCase(),
		score: 0.91,
		quality: {
			usable: true,
			coverage: 0.9,
			poseCoverage: 0.95,
			fps: 12,
			durationMs: 3200,
			motion: 0.05,
			referenceMotion: 0.06,
		},
		reasons: [],
		durationMs: 3200.4,
		templateVersion: "1",
		policy: GATE_ON_POLICY,
	});
	assert.equal(scored.entryId, ENTRY_ID);
	assert.equal(scored.outcome, "PASS");
	assert.equal("bypassReason" in scored, false);
	assert.equal(scored.durationMs, 3200);

	const bypass = buildBypassAttemptPayload({
		attemptId: generateAttemptId(),
		entryId: ENTRY_ID,
		bypassReason: "NO_TEMPLATE",
		policy: GATE_ON_POLICY,
	});
	assert.equal(bypass.outcome, "BYPASS");
	// CAMSF: the payload names the scorer compiled into this bundle, not the one the server's policy announces, so a stale bundle gets the 409 "reload".
	assert.equal(GATE_ON_POLICY.scorerVersion, "landmark-dtw-v1");
	assert.equal(scored.scorerVersion, CAMERA_SCORER_VERSION);
	assert.equal(bypass.scorerVersion, CAMERA_SCORER_VERSION);
	assert.notEqual(bypass.scorerVersion, GATE_ON_POLICY.scorerVersion);
	assert.equal(DEFAULT_CAMERA_POLICY.scorerVersion, CAMERA_SCORER_VERSION);
	assert.equal(bypass.bypassReason, "NO_TEMPLATE");
	assert.equal(bypass.templateVersion, "none");
	assert.equal(bypass.score, 0);
	assert.equal(bypass.quality, 0);

	const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
	const mockRequest: SessionRequest = (async (path, decode, options) => {
		calls.push({ path, method: options?.method, body: options?.body });
		if (path.endsWith("/camera-policy")) {
			return decode(GATE_ON_POLICY);
		}
		return decode({ passed: true, bypass: false, bestScore: 0.91, unlocked: true });
	}) as SessionRequest;

	const policy = await getCameraPolicy(mockRequest);
	assert.equal(policy.requiredForProgress, true);
	const verdict = await submitCameraAttempt(mockRequest, TOPIC_ID, scored);
	assert.deepEqual(verdict, { passed: true, bypass: false, bestScore: 0.91, unlocked: true });
	assert.equal(calls[1].path, `/api/v1/learning/topics/${TOPIC_ID}/camera-attempts`);
	assert.equal(calls[1].method, "POST");
	assert.deepEqual(Object.keys(calls[1].body as Record<string, unknown>).sort(), [
		"attemptId",
		"durationMs",
		"entryId",
		"outcome",
		"quality",
		"reasons",
		"score",
		"scorerVersion",
		"templateVersion",
	]);
});

test("decodeCameraAttemptVerdict and classifyCameraError handle all D4 statuses", () => {
	assert.deepEqual(
		decodeCameraAttemptVerdict({ passed: false, bypass: true, bestScore: null, unlocked: true }),
		{ passed: false, bypass: true, bestScore: null, unlocked: true },
	);
	assert.equal(decodeCameraAttemptVerdict({ passed: "yes", bypass: false, bestScore: null, unlocked: true }), undefined);

	assert.equal(classifyCameraError(new ApiError(429, "TOO_MANY_REQUESTS")).kind, "rate_limited");
	assert.equal(classifyCameraError(new ApiError(429, "TOO_MANY_REQUESTS")).retryable, true);
	assert.equal(classifyCameraError(new ApiError(409, "CAMERA_ATTEMPT_CONFLICT")).kind, "attempt_conflict");
	assert.equal(classifyCameraError(new ApiError(409, "CAMERA_LESSON_LOCKED")).kind, "lesson_locked");
	assert.equal(classifyCameraError(new ApiError(409, "CAMERA_SCORER_MISMATCH")).kind, "scorer_mismatch");
	assert.equal(classifyCameraError(new ApiError(409, "CAMERA_REQUIRED")).kind, "camera_required");
	assert.equal(classifyCameraError(new ApiError(403, "GUEST_TRIAL_EXPIRED")).kind, "guest_expired");
	assert.equal(classifyCameraError(new Error(sessionExpired)).kind, "auth_expired");
	const net = classifyCameraError(new TypeError("Failed to fetch"));
	assert.equal(net.kind, "network");
	assert.equal(net.retryable, true);
});

test("every backend CAMERA_REASON and bypass reason maps to clear Vietnamese copy", () => {
	for (const code of CAMERA_REASONS) {
		const msg = mapCameraReasonToVi(code);
		assert.ok(msg.length >= 12, `Vietnamese copy for ${code}`);
		assert.equal(msg.includes(code), false, `Human-readable Vietnamese for ${code}`);
	}
	assert.equal(mapCameraReasonsToVi(["NO_HANDS", "LOW_LIGHT", "TOO_SHORT", "FROZEN_INPUT"], 3).length, 3);
	for (const reason of CAMERA_BYPASS_REASONS) {
		assert.ok(BYPASS_REASON_COPY[reason].label.length > 0);
		assert.ok(BYPASS_REASON_COPY[reason].buttonLabel.length > 0);
	}
	assert.equal(qualityLevelLabel(0.9, true).tone, "good");
	assert.equal(qualityLevelLabel(0.75, true).tone, "warn");
	assert.equal(qualityLevelLabel(0.9, false).tone, "bad");
});

test("policy-aware unlocking enforces sequential camera gate and never unlocks past server unlocked=false", () => {
	const readyTpl = { status: "READY" as const, url: `/sign-media/tpl/${HASH}.json`, version: "1" };
	const words: StudyWord[] = [
		makeWord("w1", { stage: "LEARNING", cameraStatus: "NONE", signTemplate: readyTpl, unlocked: true }),
		makeWord("w2", { stage: "LEARNING", cameraStatus: "NONE", signTemplate: null, unlocked: false }),
		makeWord("w3", { stage: "REMEMBERED", cameraStatus: "NONE", signTemplate: readyTpl, unlocked: false }),
		makeWord("w4", { stage: "REVIEW", cameraStatus: "NONE", signTemplate: readyTpl, unlocked: false }),
	];
	const seen = new Set<string>(["w1"]);

	// Gate ON: local seen and REMEMBERED/REVIEW stages alone are NOT camera passes!
	assert.equal(isWordCameraCleared(words[0], GATE_ON_POLICY), false);
	assert.equal(isWordCameraCleared(words[2], GATE_ON_POLICY), false);
	assert.equal(isWordCameraCleared(words[3], GATE_ON_POLICY), false);
	// Existing remembered/review words with no camera path stay valid (backend needs no receipt).
	assert.equal(isWordCameraCleared({ stage: "REMEMBERED", cameraStatus: "NONE", cameraExempt: false, signTemplate: null }, GATE_ON_POLICY), true);
	assert.equal(isWordCameraCleared({ stage: "LEARNING", cameraStatus: "NONE", cameraExempt: false, signTemplate: null }, GATE_ON_POLICY), false);
	assert.equal(lessonPhase(words[2], new Set(), GATE_ON_POLICY), "PRACTICE");
	assert.equal(lessonPhase(words[3], new Set(), GATE_ON_POLICY), "PRACTICE");
	assert.equal(isLessonUnlockedForPolicy(words, 0, seen, true, GATE_ON_POLICY), true);
	assert.equal(isLessonUnlockedForPolicy(words, 1, seen, true, GATE_ON_POLICY), false);
	assert.equal(isLessonUnlockedForPolicy(words, 2, seen, true, GATE_ON_POLICY), false);
	assert.equal(firstLessonForPolicy(words, seen, true, GATE_ON_POLICY), "w1");

	// Gate OFF: legacy local seen unlocks w2 immediately.
	assert.equal(isLessonUnlockedForPolicy(words, 1, seen, false, GATE_ON_POLICY), true);
	assert.equal(firstLessonForPolicy(words, seen, false, GATE_ON_POLICY), "w2");

	// Server unlocked:false is authoritative even if prior word appears cleared locally.
	const staleLockedNext = [
		{ ...words[0], cameraStatus: "PASSED" as const },
		words[1],
	];
	assert.equal(isLessonUnlockedForPolicy(staleLockedNext, 1, new Set(), true, GATE_ON_POLICY), false);

	// After server unlocks w2 (or in prefix mode without server unlocked flag), w2 unlocks while w3 waits.
	const afterW1Pass = [
		{ ...words[0], cameraStatus: "PASSED" as const, unlocked: true },
		{ ...words[1], unlocked: true },
		words[2],
		words[3],
	];
	assert.equal(isLessonUnlockedForPolicy(afterW1Pass, 1, new Set(), true, GATE_ON_POLICY), true);
	assert.equal(isLessonUnlockedForPolicy(afterW1Pass, 2, new Set(), true, GATE_ON_POLICY), false);
	assert.equal(firstLessonForPolicy(afterW1Pass, new Set(), true, GATE_ON_POLICY), "w2");

	// Legacy REMEMBERED word with READY template and legacy BYPASSED/NONE stays uncleared and locks w4.
	const legacyRememberedWords = [
		makeWord("r1", { stage: "REMEMBERED", cameraStatus: "NONE", signTemplate: readyTpl, unlocked: true }),
		makeWord("r2", { stage: "LEARNING", cameraStatus: "NONE", signTemplate: readyTpl, unlocked: false }),
	];
	assert.equal(isWordCameraCleared(legacyRememberedWords[0], GATE_ON_POLICY), false);
	assert.equal(
		isWordCameraCleared({ ...legacyRememberedWords[0], cameraStatus: "BYPASSED" }, GATE_ON_POLICY),
		false,
	);
	assert.equal(
		isWordCameraCleared({ ...legacyRememberedWords[0], cameraStatus: "PASSED" }, GATE_ON_POLICY),
		true,
	);
	assert.equal(isLessonUnlockedForPolicy(legacyRememberedWords, 1, new Set(["r1"]), true, GATE_ON_POLICY), false);
	assert.equal(firstLessonForPolicy(legacyRememberedWords, new Set(["r1"]), true, GATE_ON_POLICY), "r1");

	// Locked page 2 (first item unlocked: false from server) stays locked.
	const lockedPage2 = [
		makeWord("w11", { unlocked: false }),
		makeWord("w12", { unlocked: false }),
	];
	assert.equal(isLessonUnlockedForPolicy(lockedPage2, 0, new Set(), true, GATE_ON_POLICY), false);
	assert.equal(isLessonUnlockedForPolicy(lockedPage2, 1, new Set(), true, GATE_ON_POLICY), false);

	// resolveResumeTarget respects requiredForProgress=true
	assert.deepEqual(
		resolveResumeTarget({
			items: words,
			page: 1,
			pages: 2,
			resumePage: 1,
			savedPosition: { accountId: "u1", page: 1, wordId: "w2" },
			seenIds: seen,
			requiredForProgress: true,
			cameraPolicy: GATE_ON_POLICY,
		}),
		{ action: "select", wordId: "w1" },
	);
});

test("explicit exemption clears camera while null alone never does", () => {
  const ordinary = makeWord("null", { signTemplate: null });
  assert.equal(isWordCameraCleared(ordinary), false);
  const exempt = { ...ordinary, cameraExempt: true };
  assert.equal(isWordCameraCleared(exempt), true);
  assert.equal(isLessonUnlockedForPolicy([exempt, makeWord("next")], 1, new Set(), true), true);
});

test("null panel mode respects gate, explicit exemption and NO_TEMPLATE receipt", () => {
  for (const required of [false, true]) {
    const policy = { ...GATE_ON_POLICY, requiredForProgress: required };
    assert.equal(cameraPracticeMode(null, policy, true), "exempt");
    assert.equal(cameraPracticeMode(null, policy, false), required ? "no_template" : "optional");
    const word = makeWord("null", { signTemplate: null, unlocked: true });
    assert.equal(isLessonUnlockedForPolicy([word, makeWord("next")], 1, new Set([word.id]), required), !required);
    const payload = buildBypassAttemptPayload({ attemptId: "null_attempt_1", entryId: ENTRY_ID, bypassReason: "NO_TEMPLATE", policy, templateVersion: "none" });
    assert.equal(payload.templateVersion, "none");
    assert.equal(payload.bypassReason, "NO_TEMPLATE");
    assert.equal(isWordCameraCleared({ ...word, cameraStatus: "BYPASSED" }), true);
  }
});

for (const code of ["CAMERA_TEMPLATE_UNAVAILABLE", "CAMERA_TEMPLATE_MISMATCH"]) {
  test(`${code} drops the stale scored attempt, refreshes the lesson and permits fresh NO_TEMPLATE`, async () => {
    const error = new ApiError(409, code);
    const info = classifyCameraError(error);
    assert.equal(info.retryable, false);
    assert.equal(info.kind, "template_stale");
    assert.match(info.message, /tải lại bài/i);
    assert.doesNotMatch(info.message, /mạng|giữ nguyên|gửi lại/i);
    let refreshes = 0;
    const scored = { payload: { attemptId: "old_scored_1", outcome: "PASS" } };
    const recovery = recoverCameraSubmission(error, scored, () => { refreshes++; });
    assert.equal(recovery.pending, null);
    assert.equal(refreshes, 1);
    const requests: unknown[] = [];
    const fresh = decodeTopic({ topic: { _id: TOPIC_ID, name: "Topic" }, enrolled: true,
      summary: { total: 1, learning: 1, remembered: 0, review: 0 },
      items: [{ _id: ENTRY_ID, word: "Word", stage: "LEARNING", signTemplate: null }], pagination: { page: 1, pages: 1, total: 1 } });
    assert.ok(fresh);
    assert.equal(cameraPracticeMode(fresh.items[0].signTemplate, GATE_ON_POLICY), "no_template");
    const bypass = buildBypassAttemptPayload({ attemptId: "fresh_bypass_1", entryId: ENTRY_ID,
      bypassReason: "NO_TEMPLATE", templateVersion: fresh.items[0].signTemplate?.version, policy: GATE_ON_POLICY });
    const request: SessionRequest = async (_path, decode, options) => {
      requests.push(options?.body);
      const value = decode({ passed: false, bypass: true, bestScore: null, unlocked: true });
      assert.notEqual(value, undefined);
      if (value === undefined) throw new Error("Invalid receipt fixture");
      return value;
    };
    if (recovery.pending) throw new Error("A terminal payload must not be available for retry");
    const receipt = await submitCameraAttempt(request, TOPIC_ID, bypass);
    assert.equal(receipt.unlocked, true);
    assert.equal(requests.length, 1);
    assert.equal(bypass.templateVersion, "none");
    assert.notEqual(bypass.attemptId, scored.payload.attemptId);
    for (const transient of [new TypeError("offline"), new ApiError(429, "TOO_MANY_REQUESTS")]) {
      const retry = recoverCameraSubmission(transient, scored, () => { refreshes++; });
      assert.equal(retry.pending, scored);
      assert.equal(retry.error.retryable, true);
    }
    assert.equal(refreshes, 1);
  });
}

test("hasCameraPracticeStep enables Step 2 only for non-exempt words with allowed signTemplate", () => {
	const readyTpl = { status: "READY" as const, url: `/sign-media/tpl/${HASH}.json`, version: "1" };
	const reviewTpl = { status: "NEEDS_REVIEW" as const, url: `/sign-media/tpl/${HASH}.json`, version: "1" };
	const withTpl = makeWord("w1", { signTemplate: readyTpl });
	const withReview = makeWord("w2", { signTemplate: reviewTpl });
	const noTpl = makeWord("w3", { signTemplate: null });
	const exemptWithTpl = makeWord("w4", { signTemplate: readyTpl, cameraExempt: true });

	assert.equal(hasCameraPracticeStep(withTpl, GATE_ON_POLICY), true);
	assert.equal(hasCameraPracticeStep(withReview, GATE_ON_POLICY), false);
	assert.equal(
		hasCameraPracticeStep(withReview, { allowedTemplateStatuses: ["READY", "NEEDS_REVIEW"] }),
		true,
	);
	assert.equal(hasCameraPracticeStep(noTpl, GATE_ON_POLICY), false);
	assert.equal(hasCameraPracticeStep(exemptWithTpl, GATE_ON_POLICY), false);
});

test("camera duration stepper keeps >=44px touch targets across all breakpoints", () => {
	const css = readFileSync(
		new URL("./(app)/app/tu-dien/camera-practice/camera-practice.css", import.meta.url),
		"utf8",
	);
	const stepBlocks = [...css.matchAll(/\.cam-duration-step\s*\{([^}]*)\}/g)];
	assert.ok(stepBlocks.length >= 1, "expected .cam-duration-step rule");
	for (const [, body] of stepBlocks) {
		const minW = Number(body.match(/min-width:\s*(\d+)px/)?.[1] ?? 0);
		const minH = Number(body.match(/min-height:\s*(\d+)px/)?.[1] ?? 0);
		assert.ok(minW >= 44, `.cam-duration-step min-width must be >= 44px, got ${minW}`);
		assert.ok(minH >= 44, `.cam-duration-step min-height must be >= 44px, got ${minH}`);
	}
	const inputBlock = css.match(/\.cam-duration-setting\s+input\[type="number"\]\s*\{([^}]*)\}/)?.[1] ?? "";
	const inputMinW = Number(inputBlock.match(/min-width:\s*(\d+)px/)?.[1] ?? 0);
	const inputMinH = Number(inputBlock.match(/min-height:\s*(\d+)px/)?.[1] ?? 0);
	assert.ok(inputMinW >= 44, `duration input min-width must be >= 44px, got ${inputMinW}`);
	assert.ok(inputMinH >= 44, `duration input min-height must be >= 44px, got ${inputMinH}`);
});
