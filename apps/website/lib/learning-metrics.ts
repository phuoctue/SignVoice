type LearningEvent =
	| "learning_started"
	| "lesson_completed"
	| "review_completed"
	| "resume_conflict"
	| "request_failed";
type Flow =
	| "topic"
	| "word"
	| "review"
	| "sentence"
	| "sentence_review"
	| "practice"
	| "resume"
	| "other";
type ErrorKind =
	| "none"
	| "conflict"
	| "rate_limited"
	| "unavailable"
	| "auth"
	| "invalid"
	| "network";
export type LearningSample = {
	version: 1;
	platform: "web";
	flow: Flow;
	events: LearningEvent[];
	error: ErrorKind;
	retry: boolean;
};
type State = {
	at: number;
	started?: boolean;
	completed?: boolean;
	failed?: boolean;
};
const ttl = 3600000;
function object(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === "object"
		? (value as Record<string, unknown>)
		: {};
}

/** Local only. Keys stay in memory; neither request data nor identifiers enter samples. */
export class LearningMetrics {
	private rows: { at: number; sample: LearningSample }[] = [];
	private states = new Map<string, State>();
	private minute = -1;
	private used = 0;
	private generation = 0;
	private clock: () => number;
	private log?: (value: string) => void;
	constructor(clock = Date.now, log?: (value: string) => void) {
		this.clock = clock;
		this.log = log;
	}

	clear() {
		this.generation++;
		this.rows = [];
		this.states.clear();
		this.minute = -1;
		this.used = 0;
	}

	snapshot(): LearningSample[] {
		this.prune(this.clock());
		return this.rows.map(({ sample }) => ({
			...sample,
			events: [...sample.events],
		}));
	}
	private prune(now: number) {
		this.rows = this.rows.filter((row) => now - row.at < ttl);
		for (const [key, state] of this.states)
			if (now - state.at >= ttl) this.states.delete(key);
	}
	private state(key: string, now: number): State {
		let state = this.states.get(key);
		if (!state) {
			if (this.states.size >= 500)
				this.states.delete(this.states.keys().next().value as string);
			state = { at: now };
			this.states.set(key, state);
		}
		return state;
	}

	async request<T>(
		rawPath: string,
		method: string,
		body: unknown,
		operation: () => Promise<T>,
	): Promise<T> {
		const path = rawPath.replace(/^\/api\/v1/, "").split("?")[0];
		if (!path.startsWith("/learning/") || path.length > 2048)
			return operation();
		const now = this.clock();
		this.prune(now);
		const input = object(body);
		const receipt =
			typeof input.exerciseId === "string"
				? input.exerciseId.slice(0, 128)
				: "";
		let flow: Flow = "other";
		let start = false;
		let complete: LearningEvent | undefined;
		if (/\/cursor$/.test(path)) flow = "resume";
		if (/^\/learning\/topics\/[^/]+\/start$/.test(path) && method === "POST") {
			flow = "topic";
			start = true;
		}
		if (
			/^\/learning\/words\/[^/]+\/progress$/.test(path) &&
			method === "PATCH" &&
			input.stage === "REMEMBERED"
		) {
			flow = "word";
			start = true;
			complete = "lesson_completed";
		}
		if (
			(/^\/learning\/topics\/[^/]+\/quiz$/.test(path) ||
				path === "/learning/review/start") &&
			method === "POST"
		) {
			flow = "review";
			start = true;
		}
		if (
			/^\/learning\/quizzes\/[^/]+\/submit$/.test(path) &&
			method === "POST"
		) {
			flow = "review";
			complete = "review_completed";
		}
		if (
			/^\/learning\/sentences\/[^/]+\/(exercises|answer)$/.test(path) &&
			method === "POST"
		) {
			flow =
				input.mode === "REVIEW" || this.states.has(`sentence-review:${receipt}`)
					? "sentence_review"
					: "sentence";
			start = path.endsWith("/exercises");
			complete = start
				? undefined
				: flow === "sentence_review"
					? "review_completed"
					: "lesson_completed";
		}
		if (
			/^\/learning\/topics\/[^/]+\/practice-sessions$/.test(path) &&
			method === "POST"
		) {
			flow = "practice";
			start = true;
		}
		if (
			/^\/learning\/practice-sessions\/[^/]+\/complete$/.test(path) &&
			method === "POST"
		) {
			flow = "practice";
			complete = input.skipRemaining === true ? undefined : "lesson_completed";
		}
		const minute = Math.floor(now / 60000);
		if (minute !== this.minute) {
			this.minute = minute;
			this.used = 0;
		}
		// Sample entire logical requests, including their outcome, at most 60/minute.
		if (this.used++ >= 60) return operation();
		const key = `${method}:${path}:${receipt}`;
		const state = this.state(key, now);
		const sample: LearningSample = {
			version: 1,
			platform: "web",
			flow,
			events: [],
			error: "none",
			retry: state.failed === true,
		};
		const generation = this.generation;
		const outcome = await (async () => {
			try {
				return { ok: true as const, value: await operation() };
			} catch (error) {
				return { ok: false as const, error };
			}
		})();
		const failed = !outcome.ok;
		const failure = outcome.ok ? undefined : outcome.error;
		if (generation !== this.generation) {
			if (!outcome.ok) throw outcome.error;
			return outcome.value;
		}
		const error = object(failure);
		if (failed && error.name === "AbortError") throw failure;
		const output = outcome.ok ? object(outcome.value) : {};
		const resource =
			output._id ?? output.id ?? output.exerciseId ?? output.sessionId;
		if (
			!failed &&
			flow === "sentence_review" &&
			start &&
			typeof resource === "string"
		)
			this.state(`sentence-review:${resource.slice(0, 128)}`, now);
		const started =
			start && typeof resource === "string"
				? this.state(`${key}:start:${resource.slice(0, 128)}`, now)
				: state;
		if (start && !started.started) {
			if (!state.started || !sample.retry)
				sample.events.push("learning_started");
			started.started = true;
			state.started = true;
		}
		if (!failed && start && !complete && started !== state)
			state.started = false;
		if (failed) {
			state.failed = true;
			sample.events.push("request_failed");
			const status = error.status;
			sample.error =
				status === 409
					? "conflict"
					: status === 429
						? "rate_limited"
						: typeof status === "number" && status >= 500
							? "unavailable"
							: status === 401 || status === 403
								? "auth"
								: typeof status === "number"
									? "invalid"
									: "network";
			if (flow === "resume" && error.code === "CURSOR_CONFLICT")
				sample.events.push("resume_conflict");
		} else {
			state.failed = false;
			if (complete && !state.completed && output.replayed !== true) {
				sample.events.push(complete);
				state.completed = true;
			}
		}
		this.rows.push({ at: now, sample });
		if (this.rows.length > 500) this.rows.shift();
		try {
			this.log?.(`SIGNVOICE_LEARNING ${JSON.stringify(sample)}`);
		} catch {
			/* Metrics never interrupt learning. */
		}
		if (!outcome.ok) throw outcome.error;
		return outcome.value;
	}
}
