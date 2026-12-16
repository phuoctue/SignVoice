import type { createAppSession } from "./app-session.ts";
import {
	decodeDueOverview,
	decodeReviewQuiz,
	decodeTopicReviewSummary,
	type DueOverview,
	type QuizFormat,
	type RecallAssessment,
	type ReviewQuizData,
} from "../app/(app)/app/tu-dien/on-tap/review-quiz-model.ts";

export type SessionRequest = ReturnType<typeof createAppSession>["request"];

export function fetchDueTopics(
	request: SessionRequest,
	page = 1,
	signal?: AbortSignal,
): Promise<DueOverview> {
	return request(`/api/v1/learning/progress?page=${page}&stage=REVIEW`, decodeDueOverview, { signal });
}

export async function fetchTopicReviewSummary(
	request: SessionRequest,
	topicId: string,
	signal?: AbortSignal,
): Promise<{ reviewCount: number; topicName: string }> {
	try {
		return await request(
			`/api/v1/learning/topics/${topicId}?page=1&stage=REVIEW&inlineThumbs=0`,
			decodeTopicReviewSummary,
			{ signal },
		);
	} catch {
		return { reviewCount: 0, topicName: "" };
	}
}

export function startTopicReviewQuiz(
	request: SessionRequest,
	topicId: string,
	format: QuizFormat,
	signal?: AbortSignal,
): Promise<ReviewQuizData> {
	return request(`/api/v1/learning/topics/${topicId}/quiz`, decodeReviewQuiz, {
		method: "POST",
		body: { format },
		signal,
	});
}

export function fetchReviewQuiz(
	request: SessionRequest,
	quizId: string,
	signal?: AbortSignal,
): Promise<ReviewQuizData> {
	return request(`/api/v1/learning/quizzes/${quizId}`, decodeReviewQuiz, { signal });
}

export function saveReviewQuizAnswers(
	request: SessionRequest,
	quizId: string,
	answers: readonly string[],
	signal?: AbortSignal,
): Promise<ReviewQuizData> {
	return request(`/api/v1/learning/quizzes/${quizId}/answers`, decodeReviewQuiz, {
		method: "PATCH",
		body: { answers },
		signal,
	});
}

export function requestRecallHint(
	request: SessionRequest,
	quizId: string,
	entryId: string,
	signal?: AbortSignal,
): Promise<ReviewQuizData> {
	return request(`/api/v1/learning/quizzes/${quizId}/hint`, decodeReviewQuiz, {
		method: "POST",
		body: { entryId },
		signal,
	});
}

export function checkRecallAnswer(
	request: SessionRequest,
	quizId: string,
	entryId: string,
	answer: string,
	skip = false,
	signal?: AbortSignal,
): Promise<ReviewQuizData> {
	return request(`/api/v1/learning/quizzes/${quizId}/check`, decodeReviewQuiz, {
		method: "POST",
		body: { entryId, answer, skip },
		signal,
	});
}

export function assessRecallAnswer(
	request: SessionRequest,
	quizId: string,
	entryId: string,
	assessment: RecallAssessment,
	signal?: AbortSignal,
): Promise<ReviewQuizData> {
	return request(`/api/v1/learning/quizzes/${quizId}/assessment`, decodeReviewQuiz, {
		method: "POST",
		body: { entryId, assessment },
		signal,
	});
}

export function submitReviewQuiz(
	request: SessionRequest,
	quizId: string,
	signal?: AbortSignal,
): Promise<ReviewQuizData> {
	return request(`/api/v1/learning/quizzes/${quizId}/submit`, decodeReviewQuiz, {
		method: "POST",
		body: {},
		signal,
	});
}

export function saveReviewQuizCapture(
	request: SessionRequest,
	quizId: string,
	payload: {
		entryId: string;
		recognizedLabel: string;
		score?: number;
		quality?: number;
		durationMs?: number;
	},
	signal?: AbortSignal,
): Promise<ReviewQuizData> {
	const body: Record<string, unknown> = {
		entryId: payload.entryId.toLowerCase(),
		recognizedLabel: payload.recognizedLabel,
		...(typeof payload.score === "number" ? { score: payload.score } : {}),
		...(typeof payload.quality === "number" ? { quality: payload.quality } : {}),
		...(typeof payload.durationMs === "number" ? { durationMs: payload.durationMs } : {}),
	};
	return request(`/api/v1/learning/quizzes/${quizId}/captures`, decodeReviewQuiz, {
		method: "PATCH",
		body,
		signal,
	});
}
