import assert from "node:assert/strict";
import { test } from "node:test";
import {
	appTitle,
	signToSpeechPath,
	speechToSignPath,
} from "../lib/app-routes.ts";
import {
	buildPlaybackItems,
	decodeSignSequence,
	segmentAttribution,
	segmentPictures,
	segmentStatusMessage,
	validateSignSequenceInput,
	visibleSignSegments,
} from "./(app)/app/giao-tiep/sign-sequence-data.ts";
import {
	buildConversationsUrl,
	decodeConversation,
	decodeConversationPage,
	sortConversationsPage,
} from "./(app)/app/hoi-thoai/conversation-data.ts";

const idA = "6b0415fe65ad048c916a51e8";
const idB = "6b0415fe65ad048c916a51e9";
const sha = "a".repeat(64);

test("decodes conversations, formats short content, and validates IDs", () => {
	const now = Date.parse("2026-11-23T10:00:30Z");
	const item = decodeConversation(
		{
			_id: idA.toUpperCase(),
			content: "Xin",
			direction: "SIGN_TO_SPEECH",
			favorite: true,
			createdAt: "2026-11-23T10:00:00Z",
		},
		now,
	);
	assert.ok(item);
	assert.equal(item.id, idA);
	assert.equal(item.label, "Ký hiệu → Giọng nói");
	assert.equal(item.icon, "back_hand_outlined");
	assert.equal(item.favorite, true);
	assert.equal(item.shortContent, "Hội thoại ngắn: Xin");
	assert.equal(item.relativeTime, "Vừa xong");

	assert.equal(
		decodeConversation({
			_id: "invalid",
			content: "Xin chào",
			createdAt: "2026-11-23T10:00:00Z",
		}),
		undefined,
	);
});

test("decodes conversation page, builds query URLs, and sorts page rows", () => {
	const page = decodeConversationPage({
		items: [
			{
				_id: idA,
				content: "Cảm ơn bạn",
				direction: "SPEECH_TO_TEXT",
				favorite: false,
				createdAt: "2026-11-23T08:00:00Z",
			},
			{
				_id: idB,
				content: "Ăn cơm",
				direction: "TEXT",
				favorite: true,
				createdAt: "2026-11-23T09:00:00Z",
			},
		],
		total: 2,
		page: 1,
		pages: 1,
	});
	assert.ok(page);
	assert.equal(page.total, 2);
	assert.deepEqual(
		sortConversationsPage(page.items, "content", true).map((i) => i.content),
		["Ăn cơm", "Cảm ơn bạn"],
	);
	assert.deepEqual(
		sortConversationsPage(page.items, "createdAt", false).map((i) => i.id),
		[idB, idA],
	);

	assert.equal(
		buildConversationsUrl({
			page: 2,
			limit: 50,
			search: "  xin chào  ",
			filter: "FAVORITE",
		}),
		"/api/v1/conversations?page=2&limit=50&search=xin+ch%C3%A0o&favorite=true",
	);
	assert.equal(
		buildConversationsUrl({
			page: 1,
			limit: 20,
			filter: "SIGN_TO_SPEECH",
		}),
		"/api/v1/conversations?page=1&limit=20&direction=SIGN_TO_SPEECH",
	);
});

test("validates sign-sequence input boundaries (1..2000 non-whitespace chars)", () => {
	assert.ok(validateSignSequenceInput("").error);
	assert.ok(validateSignSequenceInput("   \n\t  ").error);
	assert.ok(validateSignSequenceInput("a".repeat(2001)).error);
	assert.equal(
		validateSignSequenceInput("Xin chào").text,
		"Xin chào",
	);
	assert.equal(
		validateSignSequenceInput("a".repeat(2000)).text?.length,
		2000,
	);
});

test("decodes sign-sequence segments, filters managed media, and flattens fingerspelling playback", () => {
	const decoded = decodeSignSequence({
		text: "Xin chào, Nam!",
		segments: [
			{
				type: "sign",
				text: "Xin chào",
				word: "Xin chào",
				entryId: idA,
				videoUrl: `http://127.0.0.1:3002/sign-media/${sha}.mp4`,
				thumbnailUrl: `https://evil.invalid/other/${sha}.jpg`,
				imageUrls: [`/sign-media/${sha}-1.jpg`, "javascript:alert(1)"],
				attribution: "Nguồn: KhangCN/Video_VSL",
			},
			{
				type: "punctuation",
				text: ",",
			},
			{
				type: "fingerspelling",
				text: "Nam",
				hasTone: true,
				letters: [
					{
						type: "sign",
						text: "N",
						word: "n",
						entryId: idB,
						videoUrl: `/sign-media/${sha}-1.mp4`,
						thumbnailUrl: `/sign-media/${sha}-2.jpg`,
						imageUrls: [`/sign-media/${sha}-2.jpg`],
						attribution: "Nguồn: QIPEDC",
					},
				],
			},
			{
				type: "ambiguous",
				text: "đoạn",
			},
		],
	});
	assert.ok(decoded);
	const visible = visibleSignSegments(decoded.segments);
	assert.equal(visible.length, 3);
	assert.equal(visible[0].videoPath, `/sign-media/${sha}.mp4`);
	assert.equal(visible[0].posterPath, undefined);
	assert.deepEqual(visible[0].imagePaths, [`/sign-media/${sha}-1.jpg`]);
	assert.deepEqual(segmentPictures(visible[1]), [`/sign-media/${sha}-2.jpg`]);
	assert.equal(segmentAttribution(visible[1]), "Nguồn: QIPEDC");
	assert.equal(
		segmentStatusMessage(visible[2].type),
		"Có nhiều mẫu cùng tên; cần duyệt biến thể trước khi hiển thị.",
	);

	const playback = buildPlaybackItems(visible);
	assert.equal(playback.length, 3);
	assert.equal(playback[1].text, "N · đánh vần “Nam”");
	assert.equal(playback[1].videoPath, `/sign-media/${sha}-1.mp4`);
});

test("maps the communication screen and its modes to one title", () => {
	assert.equal(signToSpeechPath, "/app/giao-tiep/ky-hieu-thanh-giong-noi");
	assert.equal(speechToSignPath, "/app/giao-tiep/giong-noi-thanh-ky-hieu");
	assert.equal(appTitle("/app/giao-tiep", true), "Giao tiếp hai chiều");
	assert.equal(appTitle(signToSpeechPath, true), "Giao tiếp hai chiều");
	assert.equal(appTitle(speechToSignPath, false), "Giao tiếp hai chiều");
});
