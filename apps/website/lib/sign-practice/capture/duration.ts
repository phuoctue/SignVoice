export type RecordingPreference = "auto" | "short" | "long" | "custom";
export function customRecordingDurationMs(value: number): number {
	return Number.isFinite(value)
		? Math.max(2000, Math.min(8000, Math.round(value / 500) * 500))
		: 4000;
}
export function recordingDurationMs(
	activeSpanMs: number,
	preference: RecordingPreference = "auto",
	customMs = 4000,
): number {
	if (preference === "custom") return customRecordingDurationMs(customMs);
	const duration = Number.isFinite(activeSpanMs) ? activeSpanMs : 3000;
	return Math.max(
		2500,
		Math.min(
			7000,
			duration +
				1500 +
				(preference === "short" ? -1000 : preference === "long" ? 1000 : 0),
		),
	);
}
