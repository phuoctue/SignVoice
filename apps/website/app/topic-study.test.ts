import assert from "node:assert/strict";
import { test } from "node:test";
import {
	clearPracticeDraft,
	decodePracticeSubmitResult,
	decodeTopic,
	hydratePracticeDraft,
	mergeMissedWordIds,
	practiceDraftKey,
	practiceMissedKey,
	readMissedWordIds,
	readPracticeDraft,
	readStudyPosition,
	resolveResumeTarget,
	stageLabels,
	studyPositionKey,
	topicPageUrl,
	writeMissedWordIds,
	writePracticeDraft,
	writeStudyPosition,
} from "./(app)/app/tu-dien/learn-data.ts";
import {
	ANSWER_MASK,
	computeVideoMaskRect,
	createPracticeId,
	firstStudyWord,
	firstUnseenWord,
	generatePracticeQuestions,
	isLessonUnlocked,
	isStudyWordOpen,
	isWordSeen,
	lessonCopy,
	makePracticeSeed,
	needsAnswerMask,
	nextLessonButtonLabel,
	retryIncorrectQuestions,
	seenStorageKey,
	sortStudyWordsByDifficulty,
	studyQuestions,
	summarizePracticeResults,
	type StudyWord,
} from "./(app)/app/tu-dien/study-model.ts";

function word(id: string, stage: StudyWord["stage"] = "LEARNING", videoPath: string | undefined = `/sign-media/${id}.mp4`): StudyWord {
	return { id, stage, word: id, videoPath, definition: "", usageExample: "", categoryName: "Chủ đề", imagePaths: [] };
}

test("resume chooses the first unlearned word but keeps completed words available", () => {
	const words = [word("a", "REMEMBERED"), word("b", "LEARNING"), word("c", "REVIEW")];
	assert.equal(firstStudyWord(words), "b");
	assert.equal(firstStudyWord([words[0]]), "a");
	assert.equal(firstStudyWord([]), "");
});

test("legacy matching keeps distinct video options for the current UI", () => {
	const words = [..."abcdef"].map((id) => word(id));
	words.push({ ...word("duplicate"), videoPath: words[0].videoPath }, { ...word("missing"), videoPath: undefined });
	const questions = studyQuestions(words);
	assert.equal(questions.length, 5);
	for (const question of questions) {
		assert.equal(question.choices.length, 4);
		assert.equal(question.choices.filter((choice) => choice.id === question.target.id).length, 1);
		assert.equal(new Set(question.choices.map((choice) => choice.videoPath)).size, 4);
	}
});

test("new practice generator covers all ten page words with four unique choices and both directions", () => {
	const page = Array.from({ length: 10 }, (_, index) => word(`p${index}`));
	const questions = generatePracticeQuestions(page, "user|2026-11-28|topic|1");
	assert.equal(questions.filter((question) => page.some((item) => item.id === question.target.id)).length, 10);
	assert.deepEqual(new Set(questions.map((question) => question.direction)), new Set(["WORD_TO_VIDEO", "VIDEO_TO_MEANING"]));
	for (const question of questions) {
		assert.equal(question.choices.length, 4);
		assert.equal(new Set(question.choices.map((choice) => choice.videoPath)).size, 4);
		assert.equal(question.choices[question.correctIndex].id, question.target.id);
	}
});

test("seed repeats the same exam, changes the exam and spreads correct positions", () => {
	const page = Array.from({ length: 10 }, (_, index) => word(`p${index}`));
	const first = generatePracticeQuestions(page, "seed-a");
	assert.deepEqual(first, generatePracticeQuestions(page, "seed-a"));
	assert.notDeepEqual(first, generatePracticeQuestions(page, "seed-b"));
	const positions = new Set(Array.from({ length: 100 }, (_, seed) => generatePracticeQuestions(page, `seed-${seed}`)[0].correctIndex));
	assert.ok(positions.size >= 3);
});

test("sparse last page borrows learned distractors and duplicate videos never share one question", () => {
	const page = [word("last-a"), word("last-b")];
	const learned = [word("old-a", "REMEMBERED"), word("old-b", "REMEMBERED"), word("old-c", "REMEMBERED"), word("old-d", "REMEMBERED")];
	const questions = generatePracticeQuestions(page, "last-page", learned);
	assert.equal(questions.length, 5, "two page items plus three interleaved review items");
	assert.ok(questions.every((question) => question.choices.length === 4));
	const duplicate = [word("same-a"), { ...word("same-b"), videoPath: "/sign-media/same-a.mp4" }, ...learned];
	assert.ok(generatePracticeQuestions(duplicate.slice(0, 2), "dupes", learned).every((question) => new Set(question.choices.map((choice) => choice.videoPath)).size === question.choices.length));
	assert.deepEqual(generatePracticeQuestions([word("single")], "small"), [], "a topic with fewer than four distinct videos has no four-choice practice");
});

test("seeded practice keeps four unambiguous choices and covers every playable page word", () => {
	const page = [
		{ ...word("a"), word: "Màu đỏ" },
		{ ...word("b"), word: "Màu xanh", aliases: ["Xanh"] },
		{ ...word("c"), word: "Xanh" },
		{ ...word("d"), word: "Đỏ đậm", videoPath: "/sign-media/a.mp4" },
		{ ...word("e"), word: "Màu đỏ".normalize("NFD") },
		{ ...word("f"), word: "Màu nâu" },
		{ ...word("g"), word: "Màu tím" },
		{ ...word("missing"), videoPath: undefined },
	];
	const prior = [word("h", "REMEMBERED"), word("i", "REMEMBERED"), word("j")];
	const correctSlots = [0, 0, 0, 0];
	for (let seed = 0; seed < 200; seed += 1) {
		const key = makePracticeSeed({ accountId: "user", topicId: "topic", date: "2026-11-29", page: 2, attempt: seed });
		const questions = generatePracticeQuestions(page, key, prior);
		assert.deepEqual(questions, generatePracticeQuestions(page, key, prior));
		assert.deepEqual(
			questions.filter(({ target }) => page.includes(target)).map(({ target }) => target.id).sort(),
			page.filter(({ videoPath }) => videoPath).map(({ id }) => id).sort(),
		);
		assert.ok(!questions.some(({ target }) => target.id === "j"));
		for (const question of questions) {
			assert.equal(question.choices.length, 4);
			assert.equal(question.choices.filter(({ id }) => id === question.target.id).length, 1);
			assert.equal(question.choices[question.correctIndex].id, question.target.id);
			assert.equal(new Set(question.choices.map(({ videoPath }) => videoPath)).size, 4);
			const labels = question.choices.flatMap((choice) =>
				[choice.word, ...(choice.aliases ?? [])].map((label) => label.normalize("NFC").toLowerCase()),
			);
			assert.equal(new Set(labels).size, labels.length);
			if (question.direction === "VIDEO_TO_MEANING") {
				assert.equal(page.filter(({ videoPath }) => videoPath === question.target.videoPath).length <= 1, true);
			}
			correctSlots[question.correctIndex] += 1;
		}
	}
	assert.ok(correctSlots.every((count) => count > 300));
});

test("practice omits a page when four distinct videos cannot supply four different meanings", () => {
	const page = [word("a"), word("b"), { ...word("c"), word: "b" }, word("d")];
	assert.deepEqual(generatePracticeQuestions(page, "ambiguous"), []);
});

test("missed questions are re-queued at the end of the current pass", () => {
	const questions = generatePracticeQuestions([word("a"), word("b"), word("c"), word("d")], "retry");
	const retried = retryIncorrectQuestions(questions, [questions[0].target.id, questions[2].target.id]);
	assert.deepEqual(retried.slice(-2).map((question) => question.target.id), [questions[0].target.id, questions[2].target.id]);
});

test("practice summary scores first-try answers and remembers only words correct on the first attempt", () => {
	const summary = summarizePracticeResults([
		{ entryId: "first", correct: true, attempts: 1, direction: "WORD_TO_VIDEO" },
		{ entryId: "second", correct: true, attempts: 2, direction: "VIDEO_TO_MEANING" },
		{ entryId: "third", correct: false, attempts: 3, direction: "WORD_TO_VIDEO" },
	]);
	assert.equal(summary.score, 1);
	assert.equal(summary.total, 3);
	assert.equal(summarizePracticeResults([{ entryId: "invalid", correct: true, attempts: 0, direction: "WORD_TO_VIDEO" }]).words[0].remembered, false);
	assert.deepEqual(summary.words.map(({ remembered }) => remembered), [true, false, false]);
	assert.deepEqual(summary.payload[0], { entryId: "first", correct: true, attempts: 1, direction: "WORD_TO_VIDEO" });
	assert.equal(summarizePracticeResults([{ entryId: "both", correct: true, attempts: 1, direction: "WORD_TO_VIDEO" }, { entryId: "both", correct: true, attempts: 2, direction: "VIDEO_TO_MEANING" }]).words[0].remembered, false);
});

test("QIPEDC mask is normalized and includes both known types and falls back for unknown sources", () => {
	assert.deepEqual(ANSWER_MASK, { x: 0.365, y: 0.055, w: 0.635, h: 0.082 });
	assert.equal(needsAnswerMask({ notes: "Nguồn: QIPEDC." }), true);
	assert.equal(needsAnswerMask({ notes: "Nguồn: Từ điển trong dataset do người vận hành cung cấp" }), true);
	assert.equal(needsAnswerMask({ notes: "Nguồn: namwu/ViSignLanguage" }), false);
	assert.equal(needsAnswerMask({ notes: "Nguồn: VieSign-10K" }), true);
	assert.equal(needsAnswerMask({ notes: "" }), true);
});

test("lesson copy exposes only real meaning, example, ordered frames and short source", () => {
	const copy = lessonCopy({
		...word("Xin chào"),
		definition: "Lời chào khi gặp nhau.",
		usageExample: "Chào bạn!",
		imagePaths: ["-1.jpg", "-2.jpg", "-3.jpg", "-4.jpg", "-5.jpg", "-6.jpg"],
		notes: "Nguồn: QIPEDC. SHA256 gốc: 12345678901234567890123456789012",
	});
	assert.deepEqual(copy, { meaning: "Lời chào khi gặp nhau.", example: "Chào bạn!", frames: ["-1.jpg", "-2.jpg", "-3.jpg", "-4.jpg", "-5.jpg"], source: "Nguồn: QIPEDC", objective: "Lời chào khi gặp nhau.", application: "Chào bạn!", steps: [] });
	const empty = lessonCopy(word("empty"));
	assert.equal("meaning" in empty, false);
	assert.equal("example" in empty, false);
	assert.equal("source" in empty, false);
	assert.deepEqual(empty.frames, []);
	assert.deepEqual(lessonCopy({ ...word("draft"), definition: "Mẫu ký hiệu tham khảo cho “draft”, theo nhãn trong dataset nguồn." }).meaning, undefined);
});

test("difficulty sorter uses supplied difficulty and video duration with stable fallback", () => {
	const words = [
		{ ...word("long"), difficulty: "BEGINNER", duration: 9 },
		{ ...word("advanced"), difficulty: "ADVANCED", duration: 1 },
		{ ...word("short"), difficulty: "BEGINNER", duration: 3 },
	];
	assert.deepEqual(sortStudyWordsByDifficulty(words).map(({ id }) => id), ["short", "long", "advanced"]);
});

test("only the first unfinished lesson opens; completed and due-review lessons remain replayable", () => {
	const words = [word("a"), word("b"), word("c", "REMEMBERED")];
	assert.equal(isStudyWordOpen(words, 0), true);
	assert.equal(isStudyWordOpen(words, 1), false);
	assert.equal(isStudyWordOpen(words, 2), true);
	assert.equal(isStudyWordOpen(words, -1), false);
	words[0].stage = "REVIEW";
	assert.equal(isStudyWordOpen(words, 1), true);
});

test("seen-based progression unlocks next lesson without promoting stage to REMEMBERED", () => {
	const words = [word("a"), word("b"), word("c", "REMEMBERED"), word("d", "REVIEW")];
	const seen = new Set<string>();
	assert.equal(isWordSeen(words[0], seen), false);
	assert.equal(isWordSeen(words[2], seen), true);
	assert.equal(isWordSeen(words[3], seen), true);
	assert.equal(isLessonUnlocked(words, 0, seen), true);
	assert.equal(isLessonUnlocked(words, 1, seen), false);
	assert.equal(isLessonUnlocked(words, 2, seen), true);
	assert.equal(isLessonUnlocked(words, 3, seen), true);
	assert.equal(firstUnseenWord(words, seen), "a");
	seen.add("a");
	assert.equal(isLessonUnlocked(words, 1, seen), true);
	assert.equal(firstUnseenWord(words, seen), "b");
	assert.equal(seenStorageKey("user1", "topic1"), "signvoice.study.seen.v1:user1:topic1");
	assert.equal(seenStorageKey(null, "topic1"), "signvoice.study.seen.v1:anon:topic1");
});

test("lesson button label matches the exact next step and practice seed/id are well-formed", () => {
	assert.equal(nextLessonButtonLabel({ isLastOnPage: false, hasPractice: true, hasNextPage: true }), "Bài tiếp theo");
	assert.equal(nextLessonButtonLabel({ isLastOnPage: true, hasPractice: true, hasNextPage: true }), "Sang luyện tập");
	assert.equal(nextLessonButtonLabel({ isLastOnPage: true, hasPractice: false, hasNextPage: true }), "Sang trang kế");
	assert.equal(nextLessonButtonLabel({ isLastOnPage: true, hasPractice: false, hasNextPage: false }), "Hoàn thành");
	assert.equal(
		makePracticeSeed({ accountId: "u1", date: "2026-11-28", topicId: "t1", page: 2, attempt: 0 }),
		"u1|2026-11-28|t1|2|0",
	);
	assert.notEqual(
		makePracticeSeed({ accountId: "u1", date: "2026-11-28", topicId: "t1", page: 2, attempt: 0 }),
		makePracticeSeed({ accountId: "u1", date: "2026-11-28", topicId: "t1", page: 2, attempt: 1 }),
	);
	assert.match(createPracticeId(), /^[A-Za-z0-9_-]{8,64}$/);
});

test("learn-data uses Cần ôn for REVIEW, requests inlineThumbs=0, and decodes resumePage & practice results", () => {
	assert.equal(stageLabels.REVIEW, "Cần ôn");
	assert.equal(topicPageUrl("1123456789abcdef01234567", 2), "/api/v1/learning/topics/1123456789abcdef01234567?page=2&stage=ALL&inlineThumbs=0");
	const decoded = decodeTopic({
		topic: { _id: "1123456789abcdef01234567", name: "Chủ đề", learnerCount: 3 },
		enrolled: true,
		summary: { total: 12, learning: 2, remembered: 10, review: 0 },
		items: [],
		pagination: { page: 1, pages: 2, total: 12 },
		resumePage: 2,
	});
	assert.equal(decoded?.resumePage, 2);
	const doneTopic = decodeTopic({
		topic: { _id: "1123456789abcdef01234567", name: "Chủ đề", learnerCount: 3 },
		enrolled: true,
		summary: { total: 10, learning: 0, remembered: 10, review: 0 },
		items: [],
		pagination: { page: 1, pages: 1, total: 10 },
		resumePage: null,
	});
	assert.equal(doneTopic?.resumePage, null);
	const submit = decodePracticeSubmitResult({
		replayed: true,
		updated: [{ entryId: "000000000000000000000001", stage: "REMEMBERED", nextReviewAt: "2026-12-01T00:00:00.000Z", promoted: true }],
	});
	assert.deepEqual(submit, {
		replayed: true,
		updated: [{ entryId: "000000000000000000000001", stage: "REMEMBERED", nextReviewAt: "2026-12-01T00:00:00.000Z", promoted: true }],
	});
});

test("computeVideoMaskRect tracks real rendered video frame across letterbox and pillarbox ratios", () => {
	// Exact 16:9 video in 16:9 box (320x180)
	assert.deepEqual(
		computeVideoMaskRect({ left: 0, top: 0, width: 320, height: 180 }, { width: 1280, height: 720 }, ANSWER_MASK, "contain"),
		{ left: 116, top: 9, width: 204, height: 16 },
	);
	// 16:9 video letterboxed inside taller 320x240 (4:3) box -> top bar 30px, content 320x180
	assert.deepEqual(
		computeVideoMaskRect({ left: 0, top: 0, width: 320, height: 240 }, { width: 1280, height: 720 }, ANSWER_MASK, "contain"),
		{ left: 116, top: 39, width: 204, height: 16 },
	);
	// 4:3 video pillarboxed inside wider 320x180 (16:9) box -> rendered width 240, left bar 40px
	assert.deepEqual(
		computeVideoMaskRect({ left: 0, top: 0, width: 320, height: 180 }, { width: 800, height: 600 }, ANSWER_MASK, "contain"),
		{ left: 127, top: 9, width: 153, height: 16 },
	);
	// Portrait 9:16 video pillarboxed inside 320x180 box -> rendered width 101.25, left bar 109.375
	const portrait = computeVideoMaskRect({ left: 0, top: 0, width: 320, height: 180 }, { width: 720, height: 1280 }, ANSWER_MASK, "contain");
	assert.deepEqual(portrait, { left: 146, top: 9, width: 65, height: 16 });
});

function createMemoryStorage() {
	const map = new Map<string, string>();
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => {
			map.set(key, value);
		},
		removeItem: (key: string) => {
			map.delete(key);
		},
	};
}

test("N-3 study position storage validates account/corruption and resolves resume target", () => {
	const storage = createMemoryStorage();
	const key = studyPositionKey("user-a", "topic-1");
	assert.equal(key, "signvoice.study.position.v1:user-a:topic-1");

	writeStudyPosition(key, { accountId: "user-a", page: 2, wordId: "w12" }, storage);
	assert.deepEqual(readStudyPosition(key, "user-a", storage), { accountId: "user-a", page: 2, wordId: "w12" });
	assert.equal(readStudyPosition(key, "user-b", storage), undefined, "rejects another account");

	storage.setItem(key, "{not-valid-json");
	assert.equal(readStudyPosition(key, "user-a", storage), undefined, "ignores corrupted JSON");

	storage.setItem(key, JSON.stringify({ accountId: "user-a", page: 0, wordId: "w12" }));
	assert.equal(readStudyPosition(key, "user-a", storage), undefined, "rejects non-positive page");

	const page2Items = [word("w11"), word("w12"), word("w13")];
	const seenW11 = new Set(["w11"]);
	// Unlocked saved word on page 2 wins over backend resumePage=1
	assert.deepEqual(
		resolveResumeTarget({
			items: page2Items,
			page: 2,
			pages: 3,
			resumePage: 1,
			savedPosition: { accountId: "user-a", page: 2, wordId: "w12" },
			seenIds: seenW11,
		}),
		{ action: "select", wordId: "w12" },
	);

	// Locked saved word falls back to backend resumePage
	assert.deepEqual(
		resolveResumeTarget({
			items: page2Items,
			page: 2,
			pages: 3,
			resumePage: 1,
			savedPosition: { accountId: "user-a", page: 2, wordId: "w13" },
			seenIds: seenW11,
		}),
		{ action: "redirect", page: 1 },
	);

	// Missing saved position redirects to backend resumePage
	assert.deepEqual(
		resolveResumeTarget({
			items: [word("w1")],
			page: 1,
			pages: 3,
			resumePage: 3,
			savedPosition: undefined,
			seenIds: new Set(),
		}),
		{ action: "redirect", page: 3 },
	);
});

test("N-4 practice draft persists in sessionStorage, hydrates cleanly, rejects mismatch/corruption, and clears", () => {
	const storage = createMemoryStorage();
	const pageWords = [word("a"), word("b"), word("c"), word("d")];
	const questions = generatePracticeQuestions(pageWords, "u1|2026-11-29|t1|1|0");
	const key = practiceDraftKey("u1", "t1", 1);

	writePracticeDraft(
		key,
		{
			accountId: "u1",
			topicId: "t1",
			page: 1,
			practiceId: "prac_1234567890",
			seed: "u1|2026-11-29|t1|1|0",
			attempt: 0,
			dateKey: "2026-11-29",
			queue: questions.map((q) => ({
				targetId: q.target.id,
				choiceIds: q.choices.map((c) => c.id),
				direction: q.direction,
			})),
			cursor: 2,
			selected: questions[2].choices[0].id,
			checked: false,
			records: [
				{ entryId: questions[0].target.id, direction: questions[0].direction, correct: true, attempts: 1 },
				{ entryId: questions[1].target.id, direction: questions[1].direction, correct: false, attempts: 2 },
			],
			requeuedIds: [questions[1].target.id],
			score: 1,
		},
		storage,
	);

	const loaded = readPracticeDraft(key, { accountId: "u1", topicId: "t1", page: 1 }, storage);
	assert.ok(loaded);
	assert.equal(loaded.cursor, 2);
	assert.equal(loaded.score, 1);
	assert.equal(readPracticeDraft(key, { accountId: "u2", topicId: "t1", page: 1 }, storage), undefined);
	assert.equal(readPracticeDraft(key, { accountId: "u1", topicId: "t1", page: 2 }, storage), undefined);

	const lookup = new Map(pageWords.map((item) => [item.id, item]));
	const hydrated = hydratePracticeDraft(loaded, lookup);
	assert.ok(hydrated);
	assert.equal(hydrated.practiceId, "prac_1234567890");
	assert.equal(hydrated.cursor, 2);
	assert.equal(hydrated.selected, questions[2].choices[0].id);
	assert.equal(Object.keys(hydrated.records).length, 2);
	assert.deepEqual(hydrated.requeuedIds, [questions[1].target.id]);

	// Missing word in lookup rejects stale draft
	const incomplete = new Map(pageWords.slice(0, 3).map((item) => [item.id, item]));
	assert.equal(hydratePracticeDraft(loaded, incomplete), undefined);

	// Corrupted JSON rejected
	storage.setItem(key, "not-json");
	assert.equal(readPracticeDraft(key, { accountId: "u1", topicId: "t1", page: 1 }, storage), undefined);

	clearPracticeDraft(key, storage);
	assert.equal(storage.getItem(key), null);
});

test("N-11 interleaved review draws remembered words from all previous pages and prioritizes prior missed words", () => {
	const page1 = [word("p1-a", "REMEMBERED"), word("p1-b", "REMEMBERED"), word("p1-miss", "LEARNING")];
	const page2 = [word("p2-a", "REMEMBERED"), word("p2-b", "REMEMBERED"), word("p2-miss", "REMEMBERED")];
	const page3 = Array.from({ length: 6 }, (_, idx) => word(`p3-${idx}`, "LEARNING"));
	const allPrevious = [...page1, ...page2];

	// Across multiple seeds, remembered words from BOTH page 1 and page 2 appear in interleaved review
	const seenReviewSources = new Set<string>();
	for (let seed = 0; seed < 30; seed += 1) {
		const questions = generatePracticeQuestions(page3, `interleave-${seed}`, allPrevious);
		// Full coverage of current page words
		const coveredPageIds = questions.filter((q) => page3.some((w) => w.id === q.target.id)).map((q) => q.target.id).sort();
		assert.deepEqual(coveredPageIds, page3.map((w) => w.id).sort());
		for (const q of questions) {
			if (q.target.id.startsWith("p1-")) seenReviewSources.add("page1");
			if (q.target.id.startsWith("p2-")) seenReviewSources.add("page2");
		}
	}
	assert.deepEqual(seenReviewSources, new Set(["page1", "page2"]), "review draws from all earlier pages, not only page 1");

	// Prior missed words (including LEARNING word missed on page 1 and REMEMBERED word missed on page 2) are prioritized
	const prioritized = generatePracticeQuestions(page3, "prior-missed-seed", allPrevious, ["p1-miss", "p2-miss", "p3-4"]);
	const reviewIds = prioritized.filter((q) => !page3.some((w) => w.id === q.target.id)).map((q) => q.target.id);
	assert.equal(reviewIds.length, 3);
	assert.ok(reviewIds.includes("p1-miss"), "missed LEARNING word from earlier page is prioritized for interleaved review");
	assert.ok(reviewIds.includes("p2-miss"), "missed REMEMBERED word from earlier page is prioritized for interleaved review");
	// Current page coverage stays complete and missed current-page word appears first
	const currentPageOrder = prioritized.filter((q) => page3.some((w) => w.id === q.target.id)).map((q) => q.target.id);
	assert.equal(currentPageOrder.length, page3.length);
	assert.equal(currentPageOrder[0], "p3-4");

	// Missed word storage merges newly missed and removes first-try correct words
	const storage = createMemoryStorage();
	const missedKey = practiceMissedKey("u1", "t1");
	const firstMerged = mergeMissedWordIds([], [
		{ entryId: "p1-miss", correctFirstTry: false },
		{ entryId: "p1-a", correctFirstTry: true },
	]);
	assert.deepEqual(firstMerged, ["p1-miss"]);
	writeMissedWordIds(missedKey, "u1", firstMerged, storage);
	assert.deepEqual(readMissedWordIds(missedKey, "u1", storage), ["p1-miss"]);
	assert.deepEqual(readMissedWordIds(missedKey, "u2", storage), [], "account-scoped missed ids");
	const clearedMerged = mergeMissedWordIds(firstMerged, [
		{ entryId: "p1-miss", correctFirstTry: true },
		{ entryId: "p2-miss", correctFirstTry: false },
	]);
	assert.deepEqual(clearedMerged, ["p2-miss"]);
});
