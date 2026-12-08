import type { LearningAdminRequest } from "./learning-admin-api.ts";
import {
	decodeStudentWords,
	studentPath,
	studentResponse,
	type StudentReset,
	type StudentResetResult,
	type StudentWordPatch,
} from "./student-progress-data.ts";

export function createStudentProgressClient(request: LearningAdminRequest) {
	const write = (
		userId: string,
		suffix: string,
		method: "POST" | "PUT" | "DELETE",
		body?: object,
	) =>
		request(studentPath(userId, suffix), studentResponse, {
			method,
			...(body ? { body } : {}),
		});
	return {
		words: (userId: string, topicId: string, page = 1) =>
			request(
				studentPath(
					userId,
					`topics/${encodeURIComponent(topicId)}/words?page=${page}&limit=20`,
				),
				decodeStudentWords,
			),
		async reset(
			userId: string,
			body: StudentReset,
		): Promise<StudentResetResult> {
			const data = await write(userId, "reset", "POST", body);
			if (
				typeof data.backupId !== "string" ||
				!data.counts ||
				typeof data.counts !== "object"
			)
				throw new Error("Phản hồi sao lưu không hợp lệ.");
			return {
				backupId: data.backupId,
				counts: data.counts as Record<string, number>,
			};
		},
		restore: (userId: string, backupId: string) =>
			write(userId, `restore/${encodeURIComponent(backupId)}`, "POST"),
		setWord: (userId: string, entryId: string, body: StudentWordPatch) =>
			write(userId, `words/${encodeURIComponent(entryId)}`, "PUT", body),
		deleteWord: (userId: string, entryId: string) =>
			write(userId, `words/${encodeURIComponent(entryId)}`, "DELETE"),
		enroll: (userId: string, topicId: string, enrolled: boolean) =>
			write(
				userId,
				`topics/${encodeURIComponent(topicId)}/enroll`,
				enrolled ? "POST" : "DELETE",
			),
	};
}
