import type { createAppSession } from "../../../../../lib/app-session.ts";
import { createStudentProgressClient } from "./student-progress-api.ts";
import {
	type AdminHardWordsPage,
	type AdminLearningExportType,
	type AdminTopicFunnel,
	buildAdminHardWordsUrl,
	buildAdminLearningExportUrl,
	buildAdminTopicFunnelUrl,
	decodeAdminHardWordsPage,
	decodeAdminTopicFunnel,
	HARD_WORDS_DEFAULT_PAGE_SIZE,
	parseCsvDownloadFilename,
} from "../../../../../lib/learning-admin-analytics.ts";
import {
	buildLearningLearnerDetailUrl,
	buildLearningLearnersUrl,
	buildLearningOverviewUrl,
	buildLearningTopicPatchUrl,
	buildLearningTopicsUrl,
	decodeLearningAdminTopic,
	decodeLearningLearnerDetail,
	decodeLearningLearnerListPage,
	decodeLearningOverview,
	decodeLearningTopicListPage,
	LEARNING_LEARNERS_DEFAULT_LIMIT,
	LEARNING_TOPICS_DEFAULT_LIMIT,
	type LearningAdminTopic,
	type LearningLearnerDetail,
	type LearningLearnerListPage,
	type LearningLearnerListQuery,
	type LearningOverview,
	type LearningTopicListPage,
	type LearningTopicListQuery,
	type LearningTopicPatch,
} from "./learning-admin-data.ts";

export type LearningAdminRequest = ReturnType<typeof createAppSession>["request"];
export type LearningAdminTextRequest = ReturnType<typeof createAppSession>["requestText"];

export type AdminHardWordsQuery = {
	topicId?: string;
	page?: number;
	pageSize?: number;
};

export type AdminCsvExportResult = {
	text: string;
	filename: string;
};

export type LearningAdminClient = {
  revealLearnerEmail: (userId: string, signal?: AbortSignal) => Promise<string | null>;
  student: ReturnType<typeof createStudentProgressClient>;
	getOverview: (signal?: AbortSignal) => Promise<LearningOverview>;
	listTopics: (
		query?: LearningTopicListQuery,
		signal?: AbortSignal,
	) => Promise<LearningTopicListPage>;
	patchTopic: (
		topicId: string,
		patch: LearningTopicPatch,
		signal?: AbortSignal,
	) => Promise<LearningAdminTopic>;
	listLearners: (
		query?: LearningLearnerListQuery,
		signal?: AbortSignal,
	) => Promise<LearningLearnerListPage>;
	getLearnerDetail: (
		userId: string,
		signal?: AbortSignal,
	) => Promise<LearningLearnerDetail>;
	getTopicFunnel: (
		topicId: string,
		signal?: AbortSignal,
	) => Promise<AdminTopicFunnel>;
	listHardWords: (
		query?: AdminHardWordsQuery,
		signal?: AbortSignal,
	) => Promise<AdminHardWordsPage>;
	exportCsv: (
		type: AdminLearningExportType,
		signal?: AbortSignal,
	) => Promise<AdminCsvExportResult>;
};

/**
 * Single switch for fixture mode vs. live Q2 backend endpoints.
 * Q2 endpoints (`/api/v1/admin/learning/*`) are mounted on `feature/learning`, so live is default.
 */
export const USE_LEARNING_ADMIN_FIXTURES = false;

export function createLiveLearningAdminClient(
	request: LearningAdminRequest,
	requestText?: LearningAdminTextRequest,
): LearningAdminClient {
	return {
    revealLearnerEmail(userId, signal) {
      return request(`${buildLearningLearnerDetailUrl(userId)}/reveal-email`,
        (raw) => {
          const email = (raw as {data?: {email?: unknown}} | null)?.data?.email;
          return typeof email === "string" || email === null ? email : undefined;
        }, {method: "POST", signal});
    },
    student: createStudentProgressClient(request),
		getOverview(signal) {
			return request(
				buildLearningOverviewUrl(),
				(raw) => decodeLearningOverview(raw),
				{ signal },
			);
		},
		listTopics(query = {}, signal) {
			const limit = query.limit ?? LEARNING_TOPICS_DEFAULT_LIMIT;
			return request(
				buildLearningTopicsUrl({ ...query, limit }),
				(raw) => decodeLearningTopicListPage(raw, limit),
				{ signal },
			);
		},
		patchTopic(topicId, patch, signal) {
			return request(
				buildLearningTopicPatchUrl(topicId),
				(raw) => decodeLearningAdminTopic(raw) ?? undefined,
				{ method: "PATCH", body: patch, signal },
			);
		},
		listLearners(query = {}, signal) {
			const limit = query.limit ?? LEARNING_LEARNERS_DEFAULT_LIMIT;
			return request(
				buildLearningLearnersUrl({ ...query, limit }),
				(raw) => decodeLearningLearnerListPage(raw, limit),
				{ signal },
			);
		},
		getLearnerDetail(userId, signal) {
			return request(
				buildLearningLearnerDetailUrl(userId),
				(raw) => decodeLearningLearnerDetail(raw) ?? undefined,
				{ signal },
			);
		},
		getTopicFunnel(topicId, signal) {
			return request(
				buildAdminTopicFunnelUrl(topicId),
				decodeAdminTopicFunnel,
				{ signal },
			);
		},
		listHardWords(query = {}, signal) {
			const pageSize = query.pageSize ?? HARD_WORDS_DEFAULT_PAGE_SIZE;
			return request(
				buildAdminHardWordsUrl({ ...query, pageSize }),
				decodeAdminHardWordsPage,
				{ signal },
			);
		},
		async exportCsv(type, signal) {
			if (!requestText) {
				throw new Error("Không hỗ trợ tải tệp CSV trong phiên hiện tại.");
			}
			const res = await requestText(buildAdminLearningExportUrl(type), { signal });
			return {
				text: res.text,
				filename: parseCsvDownloadFilename(res.contentDisposition, type),
			};
		},
	};
}

export type LearningFixtureDataset = {
	overview: LearningOverview;
	topics: LearningAdminTopic[];
	learners: LearningLearnerDetail[];
};

export function createDefaultLearningFixtures(): LearningFixtureDataset {
	const topics: LearningAdminTopic[] = [
		{
			id: "665000000000000000000101",
			title: "Chào hỏi & Giao tiếp cơ bản",
			description:
				"Các ký hiệu mở đầu cuộc trò chuyện hằng ngày: xin chào, cảm ơn, tạm biệt và giới thiệu bản thân.",
			wordCount: 18,
			learners: 142,
			completionRate: 0.84,
			status: "PUBLISHED",
			order: 1,
			updatedAt: "2026-12-06T09:15:00.000Z",
		},
		{
			id: "665000000000000000000102",
			title: "Gia đình & Người thân",
			description:
				"Từ vựng về các thành viên trong gia đình, xưng hô và mối quan hệ thân thuộc.",
			wordCount: 16,
			learners: 118,
			completionRate: 0.72,
			status: "PUBLISHED",
			order: 2,
			updatedAt: "2026-12-05T14:30:00.000Z",
		},
		{
			id: "665000000000000000000103",
			title: "Số đếm & Thời gian",
			description:
				"Cách biểu đạt chữ số, giờ giấc, ngày trong tuần và lịch hẹn cơ bản.",
			wordCount: 24,
			learners: 96,
			completionRate: 0.65,
			status: "PUBLISHED",
			order: 3,
			updatedAt: "2026-12-04T10:00:00.000Z",
		},
		{
			id: "665000000000000000000104",
			title: "Cảm xúc & Trạng thái",
			description:
				"Diễn đạt cảm xúc vui, buồn, lo lắng, mệt mỏi và sự đồng cảm trong giao tiếp.",
			wordCount: 15,
			learners: 84,
			completionRate: 0.58,
			status: "PUBLISHED",
			order: 4,
			updatedAt: "2026-12-03T16:45:00.000Z",
		},
		{
			id: "665000000000000000000105",
			title: "Trường học & Học tập",
			description:
				"Từ vựng lớp học, môn học, đồ dùng học tập và trao đổi với giảng viên.",
			wordCount: 20,
			learners: 71,
			completionRate: 0.49,
			status: "PUBLISHED",
			order: 5,
			updatedAt: "2026-12-02T11:20:00.000Z",
		},
		{
			id: "665000000000000000000106",
			title: "Y tế & Khẩn cấp",
			description:
				"Ký hiệu hỗ trợ trao đổi triệu chứng, nhà thuốc và tình huống cần giúp đỡ.",
			wordCount: 14,
			learners: 29,
			completionRate: 0.36,
			status: "HIDDEN",
			order: 6,
			updatedAt: "2026-11-30T08:10:00.000Z",
		},
	];

	const learners: LearningLearnerDetail[] = [
		{
			learner: {
				userId: "665000000000000000000201",
				displayName: "Nguyễn Minh Anh",
				email: "minhanh.nguyen@example.com",
				wordsRemembered: 68,
				streak: 14,
				lastActiveAt: "2026-12-07T14:20:00.000Z",
				topicsCompleted: 3,
			},
			topics: [
				{
					topicId: topics[0].id,
					title: topics[0].title,
					status: "PUBLISHED",
					wordCount: 18,
					learning: 0,
					remembered: 18,
					review: 0,
					cameraPassed: 16,
					progress: 1,
					completed: true,
					enrolledAt: "2026-11-12T08:00:00.000Z",
				},
				{
					topicId: topics[1].id,
					title: topics[1].title,
					status: "PUBLISHED",
					wordCount: 16,
					learning: 0,
					remembered: 16,
					review: 0,
					cameraPassed: 14,
					progress: 1,
					completed: true,
					enrolledAt: "2026-11-18T09:30:00.000Z",
				},
				{
					topicId: topics[2].id,
					title: topics[2].title,
					status: "PUBLISHED",
					wordCount: 24,
					learning: 0,
					remembered: 24,
					review: 0,
					cameraPassed: 20,
					progress: 1,
					completed: true,
					enrolledAt: "2026-11-24T13:15:00.000Z",
				},
				{
					topicId: topics[3].id,
					title: topics[3].title,
					status: "PUBLISHED",
					wordCount: 15,
					learning: 3,
					remembered: 10,
					review: 2,
					cameraPassed: 8,
					progress: 0.667,
					completed: false,
					enrolledAt: "2026-12-02T19:00:00.000Z",
				},
			],
		},
		{
			learner: {
				userId: "665000000000000000000202",
				displayName: "Trần Quốc Bảo",
				email: "quocbao.tran@example.com",
				wordsRemembered: 42,
				streak: 6,
				lastActiveAt: "2026-12-07T09:05:00.000Z",
				topicsCompleted: 1,
			},
			topics: [
				{
					topicId: topics[0].id,
					title: topics[0].title,
					status: "PUBLISHED",
					wordCount: 18,
					learning: 0,
					remembered: 18,
					review: 0,
					cameraPassed: 15,
					progress: 1,
					completed: true,
					enrolledAt: "2026-11-20T07:40:00.000Z",
				},
				{
					topicId: topics[1].id,
					title: topics[1].title,
					status: "PUBLISHED",
					wordCount: 16,
					learning: 4,
					remembered: 12,
					review: 0,
					cameraPassed: 9,
					progress: 0.75,
					completed: false,
					enrolledAt: "2026-11-28T11:20:00.000Z",
				},
				{
					topicId: topics[2].id,
					title: topics[2].title,
					status: "PUBLISHED",
					wordCount: 24,
					learning: 7,
					remembered: 12,
					review: 5,
					cameraPassed: 7,
					progress: 0.5,
					completed: false,
					enrolledAt: "2026-12-04T20:10:00.000Z",
				},
			],
		},
		{
			learner: {
				userId: "665000000000000000000203",
				displayName: "Lê Thu Hà",
				email: "thuha.le@example.com",
				wordsRemembered: 23,
				streak: 3,
				lastActiveAt: "2026-12-06T18:40:00.000Z",
				topicsCompleted: 1,
			},
			topics: [
				{
					topicId: topics[0].id,
					title: topics[0].title,
					status: "PUBLISHED",
					wordCount: 18,
					learning: 0,
					remembered: 18,
					review: 0,
					cameraPassed: 13,
					progress: 1,
					completed: true,
					enrolledAt: "2026-11-29T10:15:00.000Z",
				},
				{
					topicId: topics[4].id,
					title: topics[4].title,
					status: "PUBLISHED",
					wordCount: 20,
					learning: 6,
					remembered: 5,
					review: 2,
					cameraPassed: 4,
					progress: 0.25,
					completed: false,
					enrolledAt: "2026-12-05T15:00:00.000Z",
				},
			],
		},
		{
			learner: {
				userId: "665000000000000000000204",
				displayName: "Phạm Gia Huy",
				email: "giahuy.pham@example.com",
				wordsRemembered: 9,
				streak: 0,
				lastActiveAt: "2026-12-01T12:15:00.000Z",
				topicsCompleted: 0,
			},
			topics: [
				{
					topicId: topics[0].id,
					title: topics[0].title,
					status: "PUBLISHED",
					wordCount: 18,
					learning: 5,
					remembered: 9,
					review: 2,
					cameraPassed: 6,
					progress: 0.5,
					completed: false,
					enrolledAt: "2026-11-26T16:00:00.000Z",
				},
			],
		},
	];

	const overview: LearningOverview = {
		learners: 214,
		activeLast7Days: 97,
		wordsRemembered: 4820,
		cameraPassRate: 0.786,
		cameraAttempted: 1290,
		cameraPassed: 1014,
		topTopics: topics.slice(0, 5).map((topic) => ({
			topicId: topic.id,
			title: topic.title,
			learners: topic.learners,
			completionRate: topic.completionRate,
		})),
	};

	return { overview, topics, learners };
}

export function createFixtureLearningAdminClient(
	seed: LearningFixtureDataset = createDefaultLearningFixtures(),
): LearningAdminClient {
	let topics = seed.topics.map((item) => ({ ...item }));
	const learners = seed.learners.map((entry) => ({
		learner: { ...entry.learner },
		topics: entry.topics.map((topic) => ({ ...topic })),
	}));

	return {
    async revealLearnerEmail(userId) {
      return learners.find((entry) => entry.learner.userId === userId)?.learner.email ?? null;
    },
		student: createStudentProgressClient(async () => { throw new Error("Chế độ mẫu không hỗ trợ sửa tiến độ học viên."); }),
		async getOverview() {
			const topTopics = topics
				.filter((topic) => topic.status === "PUBLISHED")
				.slice()
				.sort((a, b) => b.learners - a.learners || a.order - b.order)
				.slice(0, 5)
				.map((topic) => ({
					topicId: topic.id,
					title: topic.title,
					learners: topic.learners,
					completionRate: topic.completionRate,
				}));
			return { ...seed.overview, topTopics };
		},

		async listTopics(query = {}) {
			const search = (query.search ?? "").trim().toLowerCase();
			const status = query.status ?? "";
			const page = Math.max(1, Math.trunc(query.page ?? 1));
			const limit = Math.max(
				1,
				Math.min(50, Math.trunc(query.limit ?? LEARNING_TOPICS_DEFAULT_LIMIT)),
			);
			const filtered = topics
				.filter((topic) => {
					if (status && topic.status !== status) return false;
					if (search && !topic.title.toLowerCase().includes(search)) return false;
					return true;
				})
				.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
			const start = (page - 1) * limit;
			const items = filtered.slice(start, start + limit).map((item) => ({ ...item }));
			const total = filtered.length;
			return {
				items,
				total,
				page,
				limit,
				pages: Math.max(1, Math.ceil(total / limit)),
			};
		},

		async patchTopic(topicId, patch) {
			const index = topics.findIndex((item) => item.id === topicId);
			if (index < 0) {
				const err = Object.assign(new Error("Chủ đề không tồn tại."), {
					status: 404,
					code: "NOT_FOUND",
				});
				throw err;
			}
			const updated: LearningAdminTopic = {
				...topics[index],
				...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
				...(patch.description !== undefined
					? { description: patch.description.trim() }
					: {}),
				...(patch.status !== undefined ? { status: patch.status } : {}),
				...(patch.order !== undefined ? { order: patch.order } : {}),
				updatedAt: new Date().toISOString(),
			};
			topics = topics.map((item, idx) => (idx === index ? updated : item));
			return { ...updated };
		},

		async listLearners(query = {}) {
			const search = (query.search ?? "").trim().toLowerCase();
			const page = Math.max(1, Math.trunc(query.page ?? 1));
			const limit = Math.max(
				1,
				Math.min(50, Math.trunc(query.limit ?? LEARNING_LEARNERS_DEFAULT_LIMIT)),
			);
			const filtered = learners
				.map((entry) => entry.learner)
				.filter((item) => {
					if (!search) return true;
					return (
						item.displayName.toLowerCase().includes(search) ||
						(item.email ?? "").toLowerCase().includes(search)
					);
				});
			const start = (page - 1) * limit;
			const items = filtered.slice(start, start + limit).map((item) => ({ ...item }));
			const total = filtered.length;
			return {
				items,
				total,
				page,
				limit,
				pages: Math.max(1, Math.ceil(total / limit)),
			};
		},

		async getLearnerDetail(userId) {
			const found = learners.find((entry) => entry.learner.userId === userId);
			if (!found) {
				const err = Object.assign(new Error("Học viên không tồn tại."), {
					status: 404,
					code: "NOT_FOUND",
				});
				throw err;
			}
			return {
				learner: { ...found.learner },
				topics: found.topics.map((topic) => ({ ...topic })),
			};
		},

		async getTopicFunnel(topicId) {
			const found = topics.find((item) => item.id === topicId);
			if (!found) {
				const err = Object.assign(new Error("Chủ đề không tồn tại."), {
					status: 404,
					code: "NOT_FOUND",
				});
				throw err;
			}
			const enrolled = found.learners;
			const started = Math.round(enrolled * 0.85);
			const remembered = Math.round(started * 0.72);
			const completed = Math.round(enrolled * found.completionRate);
			const safeDrop = (prev: number, next: number) => ({
				count: Math.max(0, prev - next),
				rate: prev > 0 ? Math.round((Math.max(0, prev - next) / prev) * 10000) / 10000 : 0,
			});
			return {
				topicId: found.id,
				topicTitle: found.title,
				wordCount: found.wordCount,
				enrolled,
				started,
				remembered,
				completed,
				dropOff: {
					enrolledToStarted: safeDrop(enrolled, started),
					startedToRemembered: safeDrop(started, remembered),
					rememberedToCompleted: safeDrop(remembered, completed),
				},
			};
		},

		async listHardWords(query = {}) {
			const fixtureRows = [
				{
					entryId: "665000000000000000000301",
					word: "Xin lỗi",
					topicId: topics[0]?.id ?? "665000000000000000000101",
					topicTitle: topics[0]?.title ?? "Chào hỏi & Giao tiếp cơ bản",
					attempts: 40,
					wrong: 18,
					wrongRate: 0.45,
					cameraAttempts: 24,
					cameraFailures: 9,
					cameraFailureRate: 0.375,
					topCameraReasons: [
						{ reason: "NO_HANDS", count: 5 },
						{ reason: "LOW_LIGHT", count: 3 },
					],
				},
				{
					entryId: "665000000000000000000302",
					word: "Bà ngoại",
					topicId: topics[1]?.id ?? "665000000000000000000102",
					topicTitle: topics[1]?.title ?? "Gia đình & Người thân",
					attempts: 25,
					wrong: 10,
					wrongRate: 0.4,
					cameraAttempts: 20,
					cameraFailures: 8,
					cameraFailureRate: 0.4,
					topCameraReasons: [
						{ reason: "POSE_MISMATCH", count: 4 },
						{ reason: "MOTION_BLUR", count: 2 },
					],
				},
			];
			const filtered = query.topicId
				? fixtureRows.filter((row) => row.topicId === query.topicId)
				: fixtureRows;
			const page = Math.max(1, Math.trunc(query.page ?? 1));
			const pageSize = Math.max(1, Math.min(50, Math.trunc(query.pageSize ?? HARD_WORDS_DEFAULT_PAGE_SIZE)));
			const start = (page - 1) * pageSize;
			return {
				items: filtered.slice(start, start + pageSize),
				pagination: {
					page,
					pageSize,
					total: filtered.length,
					totalPages: filtered.length > 0 ? Math.ceil(filtered.length / pageSize) : 0,
				},
			};
		},

		async exportCsv(type) {
			const header =
				type === "funnel"
					? '"Mã chủ đề","Chủ đề","Số từ","Đăng ký","Bắt đầu","Đã nhớ","Hoàn thành"'
					: type === "hard-words"
						? '"Mã từ","Từ","Chủ đề","Lượt trả lời","Lượt sai","Tỷ lệ sai","Lượt camera","Camera thất bại","Tỷ lệ camera thất bại","Lý do camera"'
						: '"Mã học viên","Tên hiển thị","Chủ đề đã đăng ký","Từ đã nhớ"';
			return {
				text: `\uFEFF${header}\r\n`,
				filename: `hoc-tap-${type}.csv`,
			};
		},
	};
}

export function createLearningAdminClient(
	request: LearningAdminRequest,
	useFixtures = USE_LEARNING_ADMIN_FIXTURES,
	requestText?: LearningAdminTextRequest,
): LearningAdminClient {
	return useFixtures
		? createFixtureLearningAdminClient()
		: createLiveLearningAdminClient(request, requestText);
}
