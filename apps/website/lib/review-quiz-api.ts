import type { createAppSession } from "./app-session.ts";
import { isObjectId } from "../app/(app)/app/tu-dien/library.ts";
import {
	decodeDueOverview,
	decodeReviewQuiz,
	decodeTopicReviewSummary,
	type DueOverview,
	type QuizFormat,
	type RecallAssessment,
	type ReviewQuizData,
} from "../app/(app)/app/tu-dien/on-tap/review-quiz-model.ts";
import type { SentenceCameraBypassReason } from "./sentence-api.ts";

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

function validAssignmentId(value?: string): string | undefined {
	return value && isObjectId(value) ? value.toLowerCase() : undefined;
}

export function startTopicReviewQuiz(
	request: SessionRequest,
	topicId: string,
	format: QuizFormat,
	signal?: AbortSignal,
	assignmentId?: string,
): Promise<ReviewQuizData> {
	const aid = validAssignmentId(assignmentId);
	return request(`/api/v1/learning/topics/${topicId}/quiz`, decodeReviewQuiz, {
		method: "POST",
		body: { format, ...(aid ? { assignmentId: aid } : {}) },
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
	assignmentId?: string,
): Promise<ReviewQuizData> {
	const aid = validAssignmentId(assignmentId);
	return request(`/api/v1/learning/quizzes/${quizId}/answers`, decodeReviewQuiz, {
		method: "PATCH",
		body: { answers, ...(aid ? { assignmentId: aid } : {}) },
		signal,
	});
}

export function requestRecallHint(
	request: SessionRequest,
	quizId: string,
	entryId: string,
	signal?: AbortSignal,
	assignmentId?: string,
): Promise<ReviewQuizData> {
	const aid = validAssignmentId(assignmentId);
	return request(`/api/v1/learning/quizzes/${quizId}/hint`, decodeReviewQuiz, {
		method: "POST",
		body: { entryId, ...(aid ? { assignmentId: aid } : {}) },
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
	assignmentId?: string,
): Promise<ReviewQuizData> {
	const aid = validAssignmentId(assignmentId);
	return request(`/api/v1/learning/quizzes/${quizId}/check`, decodeReviewQuiz, {
		method: "POST",
		body: { entryId, answer, skip, ...(aid ? { assignmentId: aid } : {}) },
		signal,
	});
}

export function assessRecallAnswer(
	request: SessionRequest,
	quizId: string,
	entryId: string,
	assessment: RecallAssessment,
	signal?: AbortSignal,
	assignmentId?: string,
): Promise<ReviewQuizData> {
	const aid = validAssignmentId(assignmentId);
	return request(`/api/v1/learning/quizzes/${quizId}/assessment`, decodeReviewQuiz, {
		method: "POST",
		body: { entryId, assessment, ...(aid ? { assignmentId: aid } : {}) },
		signal,
	});
}

export function submitReviewQuiz(
	request: SessionRequest,
	quizId: string,
	signal?: AbortSignal,
	assignmentId?: string,
): Promise<ReviewQuizData> {
	const aid = validAssignmentId(assignmentId);
	return request(`/api/v1/learning/quizzes/${quizId}/submit`, decodeReviewQuiz, {
		method: "POST",
		body: aid ? { assignmentId: aid } : {},
		signal,
	});
}

export type ReviewQuizCapturePayload =
	| {
			entryId: string;
			recognizedLabel?: "";
			cameraAttemptId: string;
	  }
	| {
			entryId: string;
			recognizedLabel?: "";
			selfCheck: true;
			correct: boolean;
			bypassReason: SentenceCameraBypassReason;
	  };

export function saveReviewQuizCapture(
	request: SessionRequest,
	quizId: string,
	payload: ReviewQuizCapturePayload,
	signal?: AbortSignal,
	assignmentId?: string,
): Promise<ReviewQuizData> {
	const aid = validAssignmentId(assignmentId);
	const body: Record<string, unknown> =
		"cameraAttemptId" in payload
			? {
					entryId: payload.entryId.toLowerCase(),
					recognizedLabel: "",
					cameraAttemptId: payload.cameraAttemptId,
					...(aid ? { assignmentId: aid } : {}),
				}
			: {
					entryId: payload.entryId.toLowerCase(),
					recognizedLabel: "",
					selfCheck: true,
					correct: payload.correct,
					bypassReason: payload.bypassReason,
					...(aid ? { assignmentId: aid } : {}),
				};
	return request(`/api/v1/learning/quizzes/${quizId}/captures`, decodeReviewQuiz, {
		method: "PATCH",
		body,
		signal,
	});
}
