export type RecordingPreference = "auto" | "short" | "long";
export function recordingDurationMs(
	activeSpanMs: number,
	preference: RecordingPreference = "auto",
): number {
	const duration = Number.isFinite(activeSpanMs) ? activeSpanMs : 3000;
	return Math.max(
		2500,
		Math.min(
			6000,
			duration +
				1000 +
				(preference === "short" ? -1000 : preference === "long" ? 1000 : 0),
		),
	);
}
