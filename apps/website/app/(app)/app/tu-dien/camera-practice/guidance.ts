import { activeHandSlot, decodeTemplate } from "../../../../../lib/sign-practice/matcher.ts";
import type { LandmarkFrame } from "../../../../../lib/sign-practice/types.ts";

/** "one": the scorer (v2) only compares the signing hand, either hand works. "two": both hands matter. */
export type HandsNeeded = "one" | "two";

// shortcut: a template with no hand in signing space also reads "two"; it is ~3% of READY templates, upgrade if a third copy is wanted.
export function handsNeeded(template: Parameters<typeof decodeTemplate>[0]): HandsNeeded | null {
	try {
		return activeHandSlot(decodeTemplate(template)) === null ? "two" : "one";
	} catch {
		return null;
	}
}

export type LiveHints = { hands: "ok" | "none" | "second"; edge: boolean; shoulders: boolean };

const EDGE = 0.02;
const SHOULDER_VISIBILITY = 0.5;

/** Coarse per-frame framing check for the recording chips; never feeds the score. */
export function liveHints(frame: LandmarkFrame, need: HandsNeeded | null): LiveHints {
	const hands = frame.hands.filter((hand): hand is number[][] => hand?.length === 21);
	const edge = hands.some((hand) => hand.some(([x, y]) => x < EDGE || x > 1 - EDGE || y < EDGE || y > 1 - EDGE));
	const shoulders = [11, 12].every((i) => {
		const p = frame.pose[i];
		return !!p && (p[3] ?? 1) >= SHOULDER_VISIBILITY && p[0] > 0 && p[0] < 1 && p[1] > 0 && p[1] < 1;
	});
	return { hands: hands.length === 0 ? "none" : need === "two" && hands.length < 2 ? "second" : "ok", edge, shoulders };
}

export const encodeHints = (h: LiveHints) => `${h.hands}|${h.edge ? 1 : 0}|${h.shoulders ? 1 : 0}`;
export function decodeHints(value: string): LiveHints | null {
	const [hands, edge, shoulders] = value.split("|");
	return hands === "ok" || hands === "none" || hands === "second"
		? { hands, edge: edge === "1", shoulders: shoulders === "1" }
		: null;
}

/** Reasons that mean "a hand was missing, hidden or out of frame". */
export const HAND_REASONS: ReadonlySet<string> = new Set([
	"NO_HANDS",
	"NO_USABLE_HANDS",
	"HAND_COVERAGE",
	"HAND_GAP",
]);
