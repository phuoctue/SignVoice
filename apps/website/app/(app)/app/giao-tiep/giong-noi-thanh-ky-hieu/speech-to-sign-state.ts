import {
	isManagedImagePath,
	isManagedVideoPath,
	maxSignSequenceTextLength,
	type SignLetterItem,
	type SignSegmentItem,
} from "../sign-sequence-data.ts";

export const speechToSignStateTtlMs = 30 * 60 * 1000;
const storagePrefix = "signvoice.speech-to-sign:";

export type SpeechToSignSnapshot = {
	typed: string;
	text: string;
	lookedUp: string;
	segments: SignSegmentItem[] | null;
	openMore: string | null;
	scrollY: number;
	heardSpeech: boolean;
};

type StoredPayload = {
	v: 1;
	owner: string;
	savedAt: number;
	typed: string;
	text: string;
	lookedUp: string;
	segments?: SignSegmentItem[] | null;
	openMore: string | null;
	scrollY: number;
	heardSpeech: boolean;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const validSegmentTypes = new Set<SignSegmentItem["type"]>([
	"sign",
	"fingerspelling",
	"missing_media",
	"ambiguous",
	"missing",
	"punctuation",
]);

function storageKey(pathname: string): string {
	return `${storagePrefix}${pathname}`;
}

function getStorage(custom?: StorageLike): StorageLike | null {
	if (custom) return custom;
	if (typeof window === "undefined") return null;
	try {
		return window.sessionStorage;
	} catch {
		return null;
	}
}

function clampText(value: unknown): string {
	return typeof value === "string"
		? value.slice(0, maxSignSequenceTextLength)
		: "";
}

function sanitizeLetter(raw: unknown): SignLetterItem | undefined {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
	const item = raw as Record<string, unknown>;
	if (typeof item.id !== "string" || typeof item.text !== "string") return undefined;
	const videoPath = isManagedVideoPath(item.videoPath) ? item.videoPath : undefined;
	const posterPath = isManagedImagePath(item.posterPath) ? item.posterPath : undefined;
	const imagePaths = Array.isArray(item.imagePaths)
		? item.imagePaths.filter((p): p is string => isManagedImagePath(p))
		: [];
	return {
		id: item.id,
		type: "sign",
		text: item.text,
		word: typeof item.word === "string" ? item.word : item.text,
		...(typeof item.entryId === "string" ? { entryId: item.entryId } : {}),
		...(videoPath ? { videoPath } : {}),
		...(posterPath ? { posterPath } : {}),
		imagePaths,
		...(typeof item.attribution === "string" && item.attribution.trim()
			? { attribution: item.attribution.trim() }
			: {}),
	};
}

function sanitizeSegments(raw: unknown): SignSegmentItem[] | null {
	if (!Array.isArray(raw)) return null;
	const result: SignSegmentItem[] = [];
	for (const entry of raw) {
		if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
		const item = entry as Record<string, unknown>;
		if (
			typeof item.id !== "string" ||
			typeof item.text !== "string" ||
			typeof item.type !== "string" ||
			!validSegmentTypes.has(item.type as SignSegmentItem["type"])
		) {
			return null;
		}
		const videoPath = isManagedVideoPath(item.videoPath) ? item.videoPath : undefined;
		const posterPath = isManagedImagePath(item.posterPath) ? item.posterPath : undefined;
		const imagePaths = Array.isArray(item.imagePaths)
			? item.imagePaths.filter((p): p is string => isManagedImagePath(p))
			: [];
		const letters = Array.isArray(item.letters)
			? item.letters.flatMap((l) => sanitizeLetter(l) ?? [])
			: [];
		result.push({
			id: item.id,
			type: item.type as SignSegmentItem["type"],
			text: item.text,
			...(typeof item.word === "string" ? { word: item.word } : {}),
			...(typeof item.entryId === "string" ? { entryId: item.entryId } : {}),
			...(videoPath ? { videoPath } : {}),
			...(posterPath ? { posterPath } : {}),
			imagePaths,
			...(typeof item.attribution === "string" && item.attribution.trim()
				? { attribution: item.attribution.trim() }
				: {}),
			letters,
			hasTone: item.hasTone === true,
		});
	}
	return result;
}

export function readSpeechToSignState(
	pathname: string,
	accountId: string | null,
	options?: { now?: number; storage?: StorageLike },
): SpeechToSignSnapshot | null {
	const store = getStorage(options?.storage);
	if (!store || !pathname) return null;
	const key = storageKey(pathname);
	try {
		const raw = store.getItem(key);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as Partial<StoredPayload> | null;
		const now = options?.now ?? Date.now();
		const expectedOwner = accountId ?? "";
		if (
			parsed?.v !== 1 ||
			typeof parsed.savedAt !== "number" ||
			!Number.isFinite(parsed.savedAt) ||
			now - parsed.savedAt > speechToSignStateTtlMs ||
			parsed.savedAt - now > 60_000 ||
			parsed.owner !== expectedOwner
		) {
			store.removeItem(key);
			return null;
		}
		const segments =
			parsed.segments === undefined || parsed.segments === null
				? null
				: sanitizeSegments(parsed.segments);
		const scrollY =
			typeof parsed.scrollY === "number" &&
			Number.isFinite(parsed.scrollY) &&
			parsed.scrollY >= 0
				? Math.round(parsed.scrollY)
				: 0;
		return {
			typed: clampText(parsed.typed),
			text: clampText(parsed.text),
			lookedUp: clampText(parsed.lookedUp),
			segments,
			openMore: typeof parsed.openMore === "string" ? parsed.openMore : null,
			scrollY,
			heardSpeech: parsed.heardSpeech === true,
		};
	} catch {
		try {
			store.removeItem(key);
		} catch {
			/* ignore storage cleanup failure */
		}
		return null;
	}
}

export function writeSpeechToSignState(
	pathname: string,
	accountId: string | null,
	snapshot: SpeechToSignSnapshot,
	options?: { now?: number; storage?: StorageLike },
): void {
	const store = getStorage(options?.storage);
	if (!store || !pathname) return;
	const key = storageKey(pathname);
	const hasContent = Boolean(
		snapshot.typed ||
			snapshot.text ||
			snapshot.lookedUp ||
			(snapshot.segments && snapshot.segments.length > 0),
	);
	if (!hasContent) {
		try {
			store.removeItem(key);
		} catch {
			/* best effort */
		}
		return;
	}

	const base: StoredPayload = {
		v: 1,
		owner: accountId ?? "",
		savedAt: options?.now ?? Date.now(),
		typed: clampText(snapshot.typed),
		text: clampText(snapshot.text),
		lookedUp: clampText(snapshot.lookedUp),
		openMore: snapshot.openMore,
		scrollY:
			Number.isFinite(snapshot.scrollY) && snapshot.scrollY >= 0
				? Math.round(snapshot.scrollY)
				: 0,
		heardSpeech: snapshot.heardSpeech,
	};

	try {
		store.setItem(
			key,
			JSON.stringify(
				snapshot.segments ? { ...base, segments: snapshot.segments } : base,
			),
		);
	} catch {
		// Fall back to storing text/lookedUp without segments when quota is tight; restore will re-fetch.
		try {
			store.setItem(key, JSON.stringify(base));
		} catch {
			/* best effort */
		}
	}
}

export function clearSpeechToSignState(
	pathname: string,
	options?: { storage?: StorageLike },
): void {
	const store = getStorage(options?.storage);
	if (!store || !pathname) return;
	try {
		store.removeItem(storageKey(pathname));
	} catch {
		/* best effort */
	}
}
