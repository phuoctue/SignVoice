import assert from "node:assert/strict";
import { test } from "node:test";
import {
	buildHomeReviewModel,
	clearLearningCache,
	computeStudyStreak,
	decodeActivityDays,
	fetchLearningHomeData,
	LEARNING_INSIGHTS_30_PATH,
	LEARNING_REVIEW_PROGRESS_PATH,
	parseIsoDayUtcMs,
	pickContinueSuggestion,
	pickLargestDueTopic,
	readLearningCache,
	readOfflineLearningSnapshot,
	readSavedStudyPages,
	type SessionRequest,
	writeLearningCache,
	writeOfflineLearningSnapshot,
} from "../lib/learning-today.ts";

const topicA = "51a110ca1d1c700000000001";
const topicB = "51a110ca1d1c700000000002";
const topicC = "51a110ca1d1c700000000003";

test("unknown sentence reviews never become caught up or zero", () => {
	for (const sentenceReview of [null, undefined]) {
		const model = buildHomeReviewModel({progress: {degraded: true,
			summary: {total: 10, review: 0, sentenceReview}, items: []}});
		assert.equal(model.mode, "unknown");
		assert.equal(model.sentenceDue, null);
	}
});

test("core Home data is published while optional cursor is stalled", async () => {
	let release!: (value: unknown) => void;
	const cursor = new Promise(resolve => {release = resolve;});
	const request = (async (path: string) => path.endsWith('/cursor') ? cursor
		: path.includes('/insights') ? {activity: []}
		: {summary: {review: 0, sentenceReview: 0}, items: [
			{topic: {_id: topicA}, summary: {learning: 1, total: 1}},
		]}) as unknown as SessionRequest;
	let published = false;
	const pending = fetchLearningHomeData(request, undefined, () => {published = true;});
	await new Promise(resolve => setImmediate(resolve));
	assert.equal(published, true);
	release({entryId: null, version: 0, page: 1, ordinal: 0, pageSize: 20});
	await pending;
});

function dayRow(date: string, learned = 0, reviewed = 0, newWords = learned) {
	return { date, learned, newWords, reviewed };
}

test("parseIsoDayUtcMs validates real calendar dates and rejects impossible ones", () => {
	assert.notEqual(parseIsoDayUtcMs("2026-11-29"), null);
	assert.notEqual(parseIsoDayUtcMs("2024-02-29"), null);
	assert.equal(parseIsoDayUtcMs("2026-02-29"), null);
	assert.equal(parseIsoDayUtcMs("2026-02-31"), null);
	assert.equal(parseIsoDayUtcMs("not-a-date"), null);
	assert.equal(parseIsoDayUtcMs(null), null);
});

test("computeStudyStreak counts consecutive active days ending today across month boundaries", () => {
	const streak = computeStudyStreak(
		[
			dayRow("2026-11-28", 0, 0),
			dayRow("2026-11-29", 2, 0),
			dayRow("2026-11-30", 0, 3),
			dayRow("2026-12-01", 1, 1),
		],
		"2026-12-01",
	);
	assert.equal(streak.days, 3);
	assert.equal(streak.studiedToday, true);
	assert.equal(streak.canExtendToday, false);
	assert.equal(streak.activeDaysInWindow, 3);
	assert.equal(streak.recentDays.length, 7);
	assert.equal(streak.recentDays.at(-1)?.date, "2026-12-01");
	assert.equal(streak.recentDays.at(-1)?.isToday, true);
	assert.equal(streak.recentDays.at(-1)?.active, true);
});

test("computeStudyStreak preserves streak from yesterday with canExtendToday=true when today is not studied yet", () => {
	const streak = computeStudyStreak(
		[
			dayRow("2026-11-25", 0, 0),
			dayRow("2026-11-26", 3, 0),
			dayRow("2026-11-27", 0, 4),
			dayRow("2026-11-28", 2, 1),
			dayRow("2026-11-29", 0, 0),
		],
		"2026-11-29",
	);
	assert.equal(streak.days, 3);
	assert.equal(streak.studiedToday, false);
	assert.equal(streak.canExtendToday, true);
	assert.equal(streak.activeDaysInWindow, 3);
});

test("computeStudyStreak returns 0 when neither today nor yesterday was active, preserving activeDaysInWindow", () => {
	const streak = computeStudyStreak(
		[
			dayRow("2026-11-24", 4, 0),
			dayRow("2026-11-25", 2, 0),
			dayRow("2026-11-26", 0, 0),
			dayRow("2026-11-27", 0, 0),
			dayRow("2026-11-28", 0, 0),
			dayRow("2026-11-29", 0, 0),
		],
		"2026-11-29",
	);
	assert.equal(streak.days, 0);
	assert.equal(streak.studiedToday, false);
	assert.equal(streak.canExtendToday, false);
	assert.equal(streak.activeDaysInWindow, 2);
});

test("computeStudyStreak marks capped when the entire 7-day or 30-day window is active", () => {
	const sevenDays = Array.from({ length: 7 }, (_, index) =>
		dayRow(`2026-11-${String(23 + index).padStart(2, "0")}`, 1, 0),
	);
	const streak7 = computeStudyStreak(sevenDays, "2026-11-29");
	assert.equal(streak7.days, 7);
	assert.equal(streak7.capped, true);

	const thirtyDays = Array.from({ length: 30 }, (_, index) => {
		const ms = Date.parse("2026-10-31T00:00:00.000Z") + index * 86_400_000;
		return dayRow(new Date(ms).toISOString().slice(0, 10), 1, 0);
	});
	const streak30 = computeStudyStreak(thirtyDays, "2026-11-29");
	assert.equal(streak30.days, 30);
	assert.equal(streak30.capped, true);
});

test("decodeActivityDays ignores invalid rows, deduplicates dates, and sorts ascending", () => {
	const decoded = decodeActivityDays([
		null,
		{ date: "invalid", learned: 5 },
		{ date: "2026-11-29", learned: 1, reviewed: 0 },
		{ date: "2026-11-28", learned: 2, reviewed: 1 },
		{ date: "2026-11-29", learned: 3, reviewed: 2 },
	]);
	assert.deepEqual(decoded, [
		{ date: "2026-11-28", learned: 2, newWords: 0, reviewed: 1 },
		{ date: "2026-11-29", learned: 3, newWords: 0, reviewed: 2 },
	]);
});

test("pickLargestDueTopic picks highest dueCount and tie-breaks by list order", () => {
	const result = pickLargestDueTopic([
		{ id: topicA, name: "Gia đình", dueCount: 2, learningCount: 5, rememberedCount: 3, totalCount: 10 },
		{ id: topicB, name: "Giao tiếp", dueCount: 6, learningCount: 4, rememberedCount: 10, totalCount: 20 },
		{ id: topicC, name: "Trường học", dueCount: 6, learningCount: 2, rememberedCount: 2, totalCount: 10 },
	]);
	assert.equal(result.largest?.id, topicB);
	assert.equal(result.largest?.dueCount, 6);
	assert.equal(result.dueTopicCount, 3);
	assert.equal(pickLargestDueTopic([]).largest, null);
});

test("pickContinueSuggestion computes lesson number from progress and saved page", () => {
	const topics = [
		{ id: topicA, name: "Chủ đề đã xong", dueCount: 0, learningCount: 0, rememberedCount: 10, totalCount: 10 },
		{ id: topicB, name: "Giao tiếp", dueCount: 0, learningCount: 14, rememberedCount: 6, totalCount: 20 },
	];
	const fromProgress = pickContinueSuggestion(topics);
	assert.deepEqual(fromProgress, {
		topicId: topicB,
		topicName: "Giao tiếp",
		lessonNumber: 7,
		rememberedCount: 6,
		totalCount: 20,
		href: `/app/tu-dien/chu-de/${topicB}?study=1`,
	});

	const fromSavedPage = pickContinueSuggestion(topics, { [topicB]: 2 });
	assert.equal(fromSavedPage?.lessonNumber, 11);

	const clamped = pickContinueSuggestion(topics, { [topicB]: 9 });
	assert.equal(clamped?.lessonNumber, 20);
});

test("buildHomeReviewModel produces due, caught_up, and new_learner modes accurately", () => {
	const dueModel = buildHomeReviewModel({
		insights: {
			today: { date: "2026-11-29", newWords: 3, reviewed: 2 },
			goals: { newWords: 5, reviewWords: 10 },
			activity: [dayRow("2026-11-28", 2, 1), dayRow("2026-11-29", 3, 2)],
		},
		progress: {
			summary: { total: 30, learning: 12, remembered: 11, review: 7 },
			items: [
				{ topic: { _id: topicA, name: "Gia đình" }, summary: { total: 10, learning: 4, remembered: 4, review: 2 } },
				{ topic: { _id: topicB, name: "Giao tiếp" }, summary: { total: 20, learning: 8, remembered: 7, review: 5 } },
			],
			pagination: { page: 1, pages: 1, total: 2 },
		},
	});
	assert.equal(dueModel.mode, "due");
	assert.equal(dueModel.dueTotal, 7);
	assert.equal(dueModel.dueTopicCount, 2);
	assert.equal(dueModel.largestDueTopic?.name, "Giao tiếp");
	assert.equal(dueModel.reviewHref, "/app/tu-dien/on-tap");
	assert.equal(dueModel.streak.days, 2);
	assert.equal(dueModel.goals.newWordsDone, 3);

	const caughtUpModel = buildHomeReviewModel({
		insights: {
			today: { date: "2026-11-29", newWords: 5, reviewed: 10 },
			goals: { newWords: 5, reviewWords: 10 },
			activity: [dayRow("2026-11-29", 5, 10)],
		},
		progress: {
			summary: { total: 20, learning: 14, remembered: 6, review: 0, sentenceReview: 0 },
			items: [
				{ topic: { _id: topicB, name: "Giao tiếp" }, summary: { total: 20, learning: 14, remembered: 6, review: 0 } },
			],
			pagination: { page: 1, pages: 1, total: 1 },
		},
	});
	assert.equal(caughtUpModel.mode, "caught_up");
	assert.equal(caughtUpModel.dueTotal, 0);
	assert.equal(caughtUpModel.continueSuggestion?.topicName, "Giao tiếp");
	assert.equal(caughtUpModel.continueSuggestion?.lessonNumber, 7);
	assert.equal(caughtUpModel.goals.allCompleted, true);

	const newLearnerModel = buildHomeReviewModel({
		insights: {
			today: { date: "2026-11-29", newWords: 0, reviewed: 0 },
			goals: { newWords: 5, reviewWords: 10 },
			activity: [dayRow("2026-11-29", 0, 0)],
		},
		progress: {
			summary: { total: 0, learning: 0, remembered: 0, review: 0, sentenceReview: 0 },
			items: [],
			pagination: { page: 1, pages: 1, total: 0 },
		},
	});
	assert.equal(newLearnerModel.mode, "new_learner");
	assert.equal(newLearnerModel.continueSuggestion, null);
	assert.equal(newLearnerModel.streak.days, 0);
});

test("session cache isolates accounts, expires after TTL, and offline snapshot round-trips", () => {
	clearLearningCache();
	const payload = {
		insights: { today: { date: "2026-11-29", newWords: 1, reviewed: 0 }, goals: { newWords: 5, reviewWords: 10 }, activity: [] },
		progress: { summary: { total: 10, learning: 9, remembered: 1, review: 0 }, items: [] },
	};
	const saved = writeLearningCache("user-a", payload, 1_000);
	assert.equal(readLearningCache("user-a", 10_000, 45_000)?.loadedAt, 1_000);
	assert.equal(readLearningCache("user-b", 10_000, 45_000), undefined);
	assert.equal(readLearningCache("user-a", 50_000, 45_000), undefined);

	const map = new Map<string, string>();
	const storage = {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => {
			map.set(key, value);
		},
	};
	writeOfflineLearningSnapshot("user-a", saved, storage);
	const restored = readOfflineLearningSnapshot("user-a", storage);
	assert.equal(restored?.loadedAt, 1_000);
	assert.equal(readOfflineLearningSnapshot("user-b", storage), undefined);

	storage.setItem(`signvoice.study.position.v1:user-a:${topicB}`, JSON.stringify({ accountId: "user-a", page: 3, wordId: "w1" }));
	assert.deepEqual(readSavedStudyPages("user-a", [topicA, topicB], storage), { [topicB]: 3 });
	clearLearningCache();
});

test("fetchLearningHomeData enriches 30-day streak and review topics only when needed", async () => {
	const called: string[] = [];
	const sevenActive = Array.from({ length: 7 }, (_, index) =>
		dayRow(`2026-11-${String(23 + index).padStart(2, "0")}`, 2, 0),
	);
	const request = (async (path: string) => {
		called.push(path);
		if (path === LEARNING_INSIGHTS_30_PATH) {
			return { activity: [...sevenActive] };
		}
		if (path === LEARNING_REVIEW_PROGRESS_PATH) {
			return {
				summary: { review: 4 },
				items: [{ topic: { _id: topicC, name: "Y tế" }, summary: { total: 10, learning: 2, remembered: 4, review: 4 } }],
			};
		}
		if (path.startsWith("/api/v1/learning/insights")) {
			return { today: { date: "2026-11-29", newWords: 2, reviewed: 0 }, goals: { newWords: 5, reviewWords: 10 }, activity: sevenActive };
		}
		return {
			summary: { total: 120, learning: 80, remembered: 36, review: 4 },
			items: [{ topic: { _id: topicA, name: "Gia đình" }, summary: { total: 10, learning: 10, remembered: 0, review: 0 } }],
			pagination: { page: 1, pages: 2, total: 12 },
		};
	}) as unknown as SessionRequest;

	const data = await fetchLearningHomeData(request);
	assert.ok(called.includes(LEARNING_INSIGHTS_30_PATH));
	assert.ok(called.includes(LEARNING_REVIEW_PROGRESS_PATH));
	const model = buildHomeReviewModel({
		insights: data.insights,
		progress: data.progress,
		reviewProgress: data.reviewProgress,
		streakActivity: data.streakActivity,
	});
	assert.equal(model.largestDueTopic?.name, "Y tế");
	assert.equal(model.largestDueTopic?.dueCount, 4);
});

test("home review remains due when only sentences are due without word enrollment", () => {
	const model = buildHomeReviewModel({
		progress: {
			items: [],
			summary: {
				total: 0,
				learning: 0,
				remembered: 0,
				review: 0,
				sentenceReview: 3,
			},
		},
	});
	assert.equal(model.mode, "due");
	assert.equal(model.sentenceDue, 3);
	assert.equal(model.dueTotal, 0);
});


test("ending learning state purges snapshots for all accounts without clearing other storage", () => {
	const map = new Map<string, string>();
	const storage = {
		get length() { return map.size; },
		key: (index: number) => [...map.keys()][index] ?? null,
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => { map.set(key, value); },
		removeItem: (key: string) => { map.delete(key); },
	};
	const entry = writeLearningCache("user-a", { insights: {}, progress: {} }, 1_000);
	writeOfflineLearningSnapshot("user-a", entry, storage);
	writeOfflineLearningSnapshot("user-b", entry, storage);
	storage.setItem("signvoice.home.learning.v1:anon", "legacy snapshot");
	storage.setItem("unrelated", "keep");
	clearLearningCache("user-a", storage);
	assert.equal(readLearningCache("user-a"), undefined);
	assert.equal(readOfflineLearningSnapshot("user-a", storage), undefined);
	assert.equal(readOfflineLearningSnapshot("user-b", storage)?.loadedAt, 1_000);
	clearLearningCache(undefined, storage);
	assert.deepEqual([...map], [["unrelated", "keep"]]);
});

test("offline snapshots require an account id and tolerate unavailable storage", () => {
	const map = new Map<string, string>();
	const storage = {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => { map.set(key, value); },
	};
	const entry = { data: { insights: {}, progress: {} }, loadedAt: 1_000 };
	writeOfflineLearningSnapshot(null, entry, storage);
	writeOfflineLearningSnapshot(undefined, entry, storage);
	assert.equal(map.size, 0);
	storage.setItem("signvoice.home.learning.v1:anon", JSON.stringify(entry));
	assert.equal(readOfflineLearningSnapshot(null, storage), undefined);
	assert.equal(readOfflineLearningSnapshot("user-b", storage), undefined);
	assert.doesNotThrow(() => clearLearningCache(undefined, {
		get length(): number { throw new Error("blocked"); },
		key: () => { throw new Error("blocked"); },
		removeItem: () => { throw new Error("blocked"); },
	}));
});
