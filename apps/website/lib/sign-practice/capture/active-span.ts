import type { LandmarkFrame } from "../types.ts";

export interface ActiveSpanResult {
	frames: LandmarkFrame[];
	durationMs: number;
	reasons: string[];
}

/** Pilot segmentation only; static templates accept hold jitter, never exact frozen frames. */
export class ActiveSpan {
	private buffer: LandmarkFrame[] = [];
	private previous?: LandmarkFrame;
	private first = -1;
	private last = -1;
	private sawHands = false;
	private complete = false;
	private motion: "static" | "dynamic";
	private minActiveMs: number;
	// Live attempts run to the recording deadline, including pauses between strokes.
	constructor(motion: "static" | "dynamic" = "dynamic", minActiveMs = Infinity) {
		this.motion = motion;
		this.minActiveMs = minActiveMs;
	}

	push(frame: LandmarkFrame, aspect: number): boolean {
		if (this.complete) return true;
		if (
			!Number.isFinite(frame.timestampMs) ||
			(this.previous && frame.timestampMs <= this.previous.timestampMs)
		)
			throw new Error("INVALID_LANDMARK_TIMING");
		const present = frame.hands.some((h) => h?.length === 21);
		this.sawHands ||= present;
		let movement = 0;
		for (let s = 0; s < 2; s++) {
			const current = frame.hands[s],
				previous = this.previous?.hands[s];
			if (!current || !previous) continue;
			for (let p = 0; p < 21; p++)
				movement = Math.max(
					movement,
					Math.hypot(
						(current[p][0] - previous[p][0]) * aspect,
						current[p][1] - previous[p][1],
						(current[p][2] - previous[p][2]) * aspect,
					),
				);
		}
		const moving =
			present && movement > (this.motion === "static" ? 0.00005 : 0.003);
		this.buffer.push(frame);
		const index = this.buffer.length - 1;
		if (moving) {
			if (this.first < 0) this.first = Math.max(0, index - 2);
			this.last = index;
		}
		this.previous = frame;
		if (this.first < 0) {
			if (this.buffer.length > 3) this.buffer.shift();
		} else if (
			frame.timestampMs - this.buffer[this.first].timestampMs >= 8000 ||
			this.buffer.length >= 160 ||
			(this.last >= 0 &&
				frame.timestampMs - this.buffer[this.first].timestampMs >= this.minActiveMs &&
				frame.timestampMs - this.buffer[this.last].timestampMs >= 900)
		)
			this.complete = true;
		return this.complete;
	}

	finish(): ActiveSpanResult {
		const selected =
			this.first < 0
				? []
				: this.buffer.slice(
						this.first,
						Math.min(this.last + 3, this.buffer.length),
					);
		const frames = selected.filter(
			(f) => f.timestampMs - selected[0].timestampMs <= 8000,
		);
		const durationMs =
			frames.length > 1
				? frames[frames.length - 1].timestampMs - frames[0].timestampMs
				: 0;
		const reasons =
			this.first < 0 ? [this.sawHands ? "FROZEN_INPUT" : "NO_HANDS"] : [];
		// Two observed samples establish motion; duration rejects flashes.
		if (durationMs < 250 || frames.length < 2) reasons.push("TOO_SHORT");
		return { frames, durationMs, reasons };
	}
	clear() {
		this.buffer = [];
		this.previous = undefined;
		this.first = this.last = -1;
		this.sawHands = false;
		this.complete = false;
	}
}
