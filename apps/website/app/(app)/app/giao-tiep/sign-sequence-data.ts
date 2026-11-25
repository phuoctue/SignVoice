import { managedMedia } from "@signvoice/api-client/featured";
import { record } from "../../../../lib/auth-session.ts";
import { shortSourceLabel } from "../../../../lib/sign-source.ts";

export const maxSignSequenceTextLength = 2000;
const imageMediaPattern =
	/^\/sign-media\/[a-f\d]{64}(?:-[1-5])?\.(?:jpg|jpeg|png|webp)$/i;
const videoMediaPattern = /^\/sign-media\/[a-f\d]{64}(?:-[1-5])?\.mp4$/i;
const objectIdPattern = /^[a-f\d]{24}$/i;

export function isManagedImagePath(value: unknown): value is string {
	return typeof value === "string" && imageMediaPattern.test(value);
}

export function isManagedVideoPath(value: unknown): value is string {
	return typeof value === "string" && videoMediaPattern.test(value);
}

export type SignLetterItem = {
	id: string;
	type: "sign";
	text: string;
	word: string;
	entryId?: string;
	videoPath?: string;
	posterPath?: string;
	imagePaths: string[];
	attribution?: string;
};

export type SignSegmentItem = {
	id: string;
	type:
		| "sign"
		| "fingerspelling"
		| "missing_media"
		| "ambiguous"
		| "missing"
		| "punctuation";
	text: string;
	word?: string;
	entryId?: string;
	videoPath?: string;
	posterPath?: string;
	imagePaths: string[];
	attribution?: string;
	letters: SignLetterItem[];
	hasTone: boolean;
};

export type PlaybackSequenceItem = {
	type: SignSegmentItem["type"];
	text: string;
	word?: string;
	videoPath?: string;
	posterPath?: string;
	imagePaths: string[];
};

export function validateSignSequenceInput(value: string): {
	text?: string;
	error?: string;
} {
	if (typeof value !== "string" || !value.trim()) {
		return { error: "Vui lòng nhập văn bản tiếng Việt (không để trống)." };
	}
	if (value.length > maxSignSequenceTextLength) {
		return { error: "Văn bản phải có từ 1 đến 2.000 ký tự." };
	}
	return { text: value };
}

function decodeMediaFields(item: Record<string, unknown>) {
	const videoPath = managedMedia(item.videoUrl, videoMediaPattern);
	const posterPath = managedMedia(item.thumbnailUrl, imageMediaPattern);
	const imagePaths = Array.isArray(item.imageUrls)
		? item.imageUrls.flatMap(
				(img) => managedMedia(img, imageMediaPattern) ?? [],
			)
		: [];
	const attribution =
		typeof item.attribution === "string" && item.attribution.trim()
			? item.attribution.trim()
			: undefined;
	const entryId =
		typeof item.entryId === "string" && objectIdPattern.test(item.entryId)
			? item.entryId.toLowerCase()
			: undefined;
	return { videoPath, posterPath, imagePaths, attribution, entryId };
}

function decodeLetter(raw: unknown, position: number): SignLetterItem | undefined {
	const item = record(raw);
	if (!item || typeof item.text !== "string") return;
	const media = decodeMediaFields(item);
	return {
		id: `letter-${position}-${item.text}`,
		type: "sign",
		text: item.text,
		word: typeof item.word === "string" ? item.word : item.text,
		...media,
	};
}

export function decodeSignSequence(
	value: unknown,
): { text: string; segments: SignSegmentItem[] } | undefined {
	const data = record(value);
	if (
		!data ||
		typeof data.text !== "string" ||
		!Array.isArray(data.segments)
	) {
		return;
	}
	const segments: SignSegmentItem[] = [];
	for (let position = 0; position < data.segments.length; position++) {
		const item = record(data.segments[position]);
		if (!item || typeof item.text !== "string" || typeof item.type !== "string")
			return;
		const type =
			item.type === "sign" ||
			item.type === "fingerspelling" ||
			item.type === "missing_media" ||
			item.type === "ambiguous" ||
			item.type === "missing" ||
			item.type === "punctuation"
				? item.type
				: "missing";
		const media = decodeMediaFields(item);
		const letters = Array.isArray(item.letters)
			? item.letters.flatMap((l, idx) => decodeLetter(l, idx) ?? [])
			: [];
		const startOffset =
			typeof item.start === "number" && Number.isFinite(item.start)
				? item.start
				: position;
		segments.push({
			id: `seg-${startOffset}-${position}-${item.text}`,
			type,
			text: item.text,
			word: typeof item.word === "string" ? item.word : undefined,
			...media,
			letters,
			hasTone: item.hasTone === true,
		});
	}
	return { text: data.text, segments };
}

export function visibleSignSegments(
	segments: readonly SignSegmentItem[],
): SignSegmentItem[] {
	return segments.filter((segment) => segment.type !== "punctuation");
}

export function buildPlaybackItems(
	items: readonly SignSegmentItem[],
): PlaybackSequenceItem[] {
	const result: PlaybackSequenceItem[] = [];
	for (const item of items) {
		if (item.type === "fingerspelling") {
			for (const letter of item.letters) {
				result.push({
					type: "sign",
					text: `${letter.text} · đánh vần “${item.text}”`,
					word: letter.word,
					videoPath: letter.videoPath,
					posterPath: letter.posterPath,
					imagePaths: letter.imagePaths,
				});
			}
		} else {
			result.push({
				type: item.type,
				text: item.text,
				word: item.word,
				videoPath: item.videoPath,
				posterPath: item.posterPath,
				imagePaths: item.imagePaths,
			});
		}
	}
	return result;
}

export function segmentPictures(item: SignSegmentItem): string[] {
	if (item.type === "fingerspelling") {
		return item.letters.flatMap((letter) => {
			const first = letter.posterPath ?? letter.imagePaths[0];
			return first ? [first] : [];
		});
	}
	if (item.imagePaths.length > 0) return item.imagePaths;
	return item.posterPath ? [item.posterPath] : [];
}

export function segmentAttribution(item: SignSegmentItem): string | undefined {
	if (item.type === "fingerspelling") {
		const raw = item.letters
			.map((letter) => letter.attribution)
			.filter((v): v is string => Boolean(v))
			.join("\n");
		const short = shortSourceLabel(raw);
		return short || undefined;
	}
	const short = shortSourceLabel(item.attribution);
	return short || undefined;
}

/** Short state on the card; the full message is in its details. */
export function segmentBadge(type: SignSegmentItem["type"]): string | undefined {
	if (type === "fingerspelling") return "Đánh vần";
	if (type === "ambiguous") return "Nhiều mẫu";
	if (type === "missing_media") return "Chưa có hình";
	if (type === "missing") return "Chưa có ký hiệu";
}

export function segmentStatusMessage(type: SignSegmentItem["type"]): string {
	if (type === "ambiguous") {
		return "Có nhiều mẫu cùng tên; cần duyệt biến thể trước khi hiển thị.";
	}
	if (type === "missing_media") {
		return "Mục từ chưa có ảnh/video dùng được.";
	}
	return "Chưa có ký hiệu đã xuất bản cho đoạn này.";
}
