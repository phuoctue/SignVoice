import type { ApiPath } from "../../../../../lib/app-session.ts";
import { type AdminAuth, mapAdminApiError } from "../quan-tri-data.ts";

export type LearningTopicStatus = "PUBLISHED" | "HIDDEN";

export type LearningTopTopic = {
	topicId: string;
	title: string;
	learners: number;
	completionRate: number;
};

export type LearningOverview = {
	learners: number;
	activeLast7Days: number;
	wordsRemembered: number;
	cameraPassRate: number;
	cameraAttempted: number;
	cameraPassed: number;
	cameraNotApplicable?: {NO_CAMERA: number; PERMISSION_DENIED: number};
	topTopics: LearningTopTopic[];
};

export type LearningAdminTopic = {
	id: string;
	title: string;
	description: string;
	wordCount: number;
	learners: number;
	completionRate: number;
	status: LearningTopicStatus;
	order: number;
	updatedAt: string | null;
};

export type LearningTopicPatch = {
	title?: string;
	description?: string;
	status?: LearningTopicStatus;
	order?: number;
};

export type LearningTopicListQuery = {
	search?: string;
	status?: LearningTopicStatus | "";
	page?: number;
	limit?: number;
};

export type LearningTopicListPage = {
	items: LearningAdminTopic[];
	total: number;
	page: number;
	limit: number;
	pages: number;
};

export type LearningAdminLearner = {
	userId: string;
	displayName: string;
	email: string | null;
	emailMasked?: boolean;
	wordsRemembered: number;
	streak: number;
	lastActiveAt: string | null;
	topicsCompleted: number;
};

export type LearningLearnerListQuery = {
	search?: string;
	page?: number;
	limit?: number;
};

export type LearningLearnerListPage = {
	items: LearningAdminLearner[];
	total: number;
	page: number;
	limit: number;
	pages: number;
};

export type LearningLearnerTopicProgress = {
	topicId: string;
	title: string;
	status: LearningTopicStatus;
	wordCount: number;
	learning: number;
	remembered: number;
	review: number;
	cameraPassed: number;
	progress: number;
	completed: boolean;
	enrolledAt: string | null;
};

export type LearningLearnerDetail = {
	learner: LearningAdminLearner;
	topics: LearningLearnerTopicProgress[];
};

export type TopicEditFieldErrors = {
	title?: string;
	description?: string;
};

export const LEARNING_TOPICS_DEFAULT_LIMIT = 10;
export const LEARNING_LEARNERS_DEFAULT_LIMIT = 10;
export const LEARNING_ADMIN_MAX_LIMIT = 50;
export const TOPIC_TITLE_MIN = 2;
export const TOPIC_TITLE_MAX = 50;
export const TOPIC_DESCRIPTION_MAX = 500;

function asRecord(value: unknown): Record<string, unknown> | undefined {
	return value !== null && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

function unwrapData(value: unknown): Record<string, unknown> {
	const root = asRecord(value) ?? {};
	const nested = asRecord(root.data);
	return nested ?? root;
}

function nonEmptyString(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : null;
}

function safeInt(value: unknown, fallback = 0): number {
	if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
	return Math.max(0, Math.trunc(value));
}

function safeRatio(value: unknown): number {
	if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
		return 0;
	}
	if (value <= 1) return Math.round(value * 1000) / 1000;
	return Math.min(1, Math.round((value / 100) * 1000) / 1000);
}

function safeIsoDate(value: unknown): string | null {
	if (value instanceof Date && !Number.isNaN(value.getTime())) {
		return value.toISOString();
	}
	const raw = nonEmptyString(value);
	if (!raw) return null;
	const parsed = Date.parse(raw);
	return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

function safeTopicStatus(value: unknown): LearningTopicStatus {
	if (typeof value !== "string") return "PUBLISHED";
	const upper = value.trim().toUpperCase();
	if (upper === "HIDDEN" || upper === "ARCHIVED") return "HIDDEN";
	return "PUBLISHED";
}

/** Checks read/write access using the standard `currentAuth.can(...)` admin permission gate. */
export function canReadLearning(auth: AdminAuth | null | undefined): boolean {
	return Boolean(auth?.can("learning:read"));
}

export function canWriteLearning(auth: AdminAuth | null | undefined): boolean {
	return Boolean(auth?.can("learning:write"));
}

export function buildLearningOverviewUrl(): ApiPath {
	return "/api/v1/admin/learning/overview";
}

export function buildLearningTopicsUrl(
	query: LearningTopicListQuery = {},
): ApiPath {
	const params = new URLSearchParams();
	const page = Math.max(1, Math.trunc(query.page ?? 1));
	const limit = Math.min(
		LEARNING_ADMIN_MAX_LIMIT,
		Math.max(1, Math.trunc(query.limit ?? LEARNING_TOPICS_DEFAULT_LIMIT)),
	);
	params.set("page", String(page));
	params.set("limit", String(limit));
	const search = query.search?.trim();
	if (search) params.set("search", search.slice(0, 100));
	if (query.status === "PUBLISHED" || query.status === "HIDDEN") {
		params.set("status", query.status);
	}
	return `/api/v1/admin/learning/topics?${params.toString()}`;
}

export function buildLearningTopicPatchUrl(topicId: string): ApiPath {
	return `/api/v1/admin/learning/topics/${encodeURIComponent(topicId.trim())}`;
}

export function buildLearningLearnersUrl(
	query: LearningLearnerListQuery = {},
): ApiPath {
	const params = new URLSearchParams();
	const page = Math.max(1, Math.trunc(query.page ?? 1));
	const limit = Math.min(
		LEARNING_ADMIN_MAX_LIMIT,
		Math.max(1, Math.trunc(query.limit ?? LEARNING_LEARNERS_DEFAULT_LIMIT)),
	);
	params.set("page", String(page));
	params.set("limit", String(limit));
	const search = query.search?.trim();
	if (search) params.set("search", search.slice(0, 100));
	return `/api/v1/admin/learning/learners?${params.toString()}`;
}

export function buildLearningLearnerDetailUrl(userId: string): ApiPath {
	return `/api/v1/admin/learning/learners/${encodeURIComponent(userId.trim())}`;
}

export function decodeLearningOverview(raw: unknown): LearningOverview {
	const data = unwrapData(raw);
	const rawTopTopics = Array.isArray(data.topTopics) ? data.topTopics : [];
	const topTopics: LearningTopTopic[] = [];
	for (const entry of rawTopTopics) {
		const row = asRecord(entry);
		if (!row) continue;
		const topicId = nonEmptyString(row.topicId) ?? nonEmptyString(row.id);
		const title = nonEmptyString(row.title) ?? nonEmptyString(row.name);
		if (!topicId || !title) continue;
		topTopics.push({
			topicId,
			title,
			learners: safeInt(row.learners),
			completionRate: safeRatio(row.completionRate),
		});
	}
	return {
		learners: safeInt(data.learners),
		activeLast7Days: safeInt(data.activeLast7Days),
		wordsRemembered: safeInt(data.wordsRemembered),
		cameraPassRate: safeRatio(data.cameraPassRate),
		cameraAttempted: safeInt(data.cameraAttempted),
		cameraPassed: safeInt(data.cameraPassed),
		cameraNotApplicable: {NO_CAMERA: safeInt(asRecord(data.cameraNotApplicable)?.NO_CAMERA), PERMISSION_DENIED: safeInt(asRecord(data.cameraNotApplicable)?.PERMISSION_DENIED)},
		topTopics,
	};
}

export function decodeLearningAdminTopic(
	raw: unknown,
): LearningAdminTopic | null {
	const row = unwrapData(raw);
	const id = nonEmptyString(row.id) ?? nonEmptyString(row._id);
	if (!id) return null;
	const title =
		nonEmptyString(row.title) ?? nonEmptyString(row.name) ?? "Chủ đề chưa đặt tên";
	const description =
		typeof row.description === "string" ? row.description.trim() : "";
	return {
		id,
		title,
		description,
		wordCount: safeInt(row.wordCount),
		learners: safeInt(row.learners),
		completionRate: safeRatio(row.completionRate),
		status: safeTopicStatus(row.status),
		order: safeInt(row.order ?? row.sortOrder),
		updatedAt: safeIsoDate(row.updatedAt),
	};
}

export function decodeLearningTopicListPage(
	raw: unknown,
	fallbackLimit = LEARNING_TOPICS_DEFAULT_LIMIT,
): LearningTopicListPage {
	const data = unwrapData(raw);
	const rawItems = Array.isArray(data.items) ? data.items : [];
	const items: LearningAdminTopic[] = [];
	for (const entry of rawItems) {
		const topic = decodeLearningAdminTopic(entry);
		if (topic) items.push(topic);
	}
	const page = Math.max(1, safeInt(data.page, 1) || 1);
	const limit = Math.min(
		LEARNING_ADMIN_MAX_LIMIT,
		Math.max(1, safeInt(data.limit, fallbackLimit) || fallbackLimit),
	);
	const total = Math.max(items.length, safeInt(data.total, items.length));
	const pages = Math.max(1, Math.ceil(total / limit));
	return { items, total, page, limit, pages };
}

/** Strict whitelist decoder: drops any sensitive fields such as tokens or password hashes. */
export function decodeLearningAdminLearner(
	raw: unknown,
): LearningAdminLearner | null {
	const row = asRecord(raw);
	if (!row) return null;
	const userId =
		nonEmptyString(row.userId) ??
		nonEmptyString(row.id) ??
		nonEmptyString(row._id);
	if (!userId) return null;
	const displayName = nonEmptyString(row.displayName) ?? "Học viên";
	const email = nonEmptyString(row.email);
	return {
		userId,
		displayName,
		email,
		emailMasked: row.emailMasked === true,
		wordsRemembered: safeInt(row.wordsRemembered),
		streak: safeInt(row.streak),
		lastActiveAt: safeIsoDate(row.lastActiveAt),
		topicsCompleted: safeInt(row.topicsCompleted),
	};
}

export function decodeLearningLearnerListPage(
	raw: unknown,
	fallbackLimit = LEARNING_LEARNERS_DEFAULT_LIMIT,
): LearningLearnerListPage {
	const data = unwrapData(raw);
	const rawItems = Array.isArray(data.items) ? data.items : [];
	const items: LearningAdminLearner[] = [];
	for (const entry of rawItems) {
		const learner = decodeLearningAdminLearner(entry);
		if (learner) items.push(learner);
	}
	const page = Math.max(1, safeInt(data.page, 1) || 1);
	const limit = Math.min(
		LEARNING_ADMIN_MAX_LIMIT,
		Math.max(1, safeInt(data.limit, fallbackLimit) || fallbackLimit),
	);
	const total = Math.max(items.length, safeInt(data.total, items.length));
	const pages = Math.max(1, Math.ceil(total / limit));
	return { items, total, page, limit, pages };
}

export function decodeLearningLearnerDetail(
	raw: unknown,
): LearningLearnerDetail | null {
	const data = unwrapData(raw);
	const learner = decodeLearningAdminLearner(data.learner ?? data);
	if (!learner) return null;
	const rawTopics = Array.isArray(data.topics) ? data.topics : [];
	const topics: LearningLearnerTopicProgress[] = [];
	for (const entry of rawTopics) {
		const row = asRecord(entry);
		if (!row) continue;
		const topicId = nonEmptyString(row.topicId) ?? nonEmptyString(row.id);
		const title = nonEmptyString(row.title) ?? nonEmptyString(row.name);
		if (!topicId || !title) continue;
		const wordCount = safeInt(row.wordCount);
		const remembered = safeInt(row.remembered);
		topics.push({
			topicId,
			title,
			status: safeTopicStatus(row.status),
			wordCount,
			learning: safeInt(row.learning),
			remembered,
			review: safeInt(row.review),
			cameraPassed: safeInt(row.cameraPassed),
			progress: safeRatio(row.progress),
			completed:
				typeof row.completed === "boolean"
					? row.completed
					: wordCount > 0 && remembered >= wordCount,
			enrolledAt: safeIsoDate(row.enrolledAt),
		});
	}
	return { learner, topics };
}

export function validateTopicEdit(draft: {
	title: string;
	description: string;
}): TopicEditFieldErrors | null {
	const errors: TopicEditFieldErrors = {};
	const title = draft.title.trim();
	const description = draft.description.trim();
	if (title.length < TOPIC_TITLE_MIN) {
		errors.title = `Tên chủ đề cần ít nhất ${TOPIC_TITLE_MIN} ký tự.`;
	} else if (title.length > TOPIC_TITLE_MAX) {
		errors.title = `Tên chủ đề tối đa ${TOPIC_TITLE_MAX} ký tự.`;
	}
	if (description.length > TOPIC_DESCRIPTION_MAX) {
		errors.description = `Mô tả tối đa ${TOPIC_DESCRIPTION_MAX} ký tự.`;
	}
	return Object.keys(errors).length > 0 ? errors : null;
}

export function buildTopicEditPatch(
	original: Pick<LearningAdminTopic, "title" | "description">,
	draft: { title: string; description: string },
): LearningTopicPatch | null {
	const nextTitle = draft.title.trim();
	const nextDescription = draft.description.trim();
	const patch: LearningTopicPatch = {};
	if (nextTitle !== original.title) patch.title = nextTitle;
	if (nextDescription !== original.description) {
		patch.description = nextDescription;
	}
	return Object.keys(patch).length > 0 ? patch : null;
}

export function applyOptimisticTopicPatch(
	topics: readonly LearningAdminTopic[],
	topicId: string,
	patch: LearningTopicPatch,
): LearningAdminTopic[] {
	return topics.map((topic) =>
		topic.id === topicId
			? {
					...topic,
					...(patch.title !== undefined ? { title: patch.title } : {}),
					...(patch.description !== undefined
						? { description: patch.description }
						: {}),
					...(patch.status !== undefined ? { status: patch.status } : {}),
					...(patch.order !== undefined ? { order: patch.order } : {}),
				}
			: topic,
	);
}

export type TopicSwapPlan = {
	nextItems: LearningAdminTopic[];
	updates: ReadonlyArray<{ id: string; order: number }>;
};

/**
 * Computes an optimistic adjacent swap (up or down) and the minimal PATCH updates
 * required to persist the new ordering.
 */
export function computeTopicSwap(
	topics: readonly LearningAdminTopic[],
	topicId: string,
	direction: "up" | "down",
): TopicSwapPlan | null {
	const index = topics.findIndex((item) => item.id === topicId);
	if (index < 0) return null;
	const targetIndex = direction === "up" ? index - 1 : index + 1;
	if (targetIndex < 0 || targetIndex >= topics.length) return null;

	const current = topics[index];
	const neighbor = topics[targetIndex];

	let nextCurrentOrder = neighbor.order;
	let nextNeighborOrder = current.order;

	if (nextCurrentOrder === nextNeighborOrder) {
		const base = Math.max(0, Math.min(current.order, neighbor.order));
		if (direction === "up") {
			nextCurrentOrder = base;
			nextNeighborOrder = base + 1;
		} else {
			nextNeighborOrder = base;
			nextCurrentOrder = base + 1;
		}
	}

	const nextItems = topics.slice();
	nextItems[index] = { ...neighbor, order: nextNeighborOrder };
	nextItems[targetIndex] = { ...current, order: nextCurrentOrder };

	const updates: Array<{ id: string; order: number }> = [];
	if (nextCurrentOrder !== current.order) {
		updates.push({ id: current.id, order: nextCurrentOrder });
	}
	if (nextNeighborOrder !== neighbor.order) {
		updates.push({ id: neighbor.id, order: nextNeighborOrder });
	}
	return { nextItems, updates };
}

export function toPercentValue(rate: number): number {
	if (!Number.isFinite(rate) || rate <= 0) return 0;
	const normalized = rate <= 1 ? rate * 100 : rate;
	return Math.max(0, Math.min(100, Math.round(normalized)));
}

export function formatPercent(rate: number): string {
	return `${toPercentValue(rate)}%`;
}

export function formatNumber(value: number): string {
	if (!Number.isFinite(value) || value < 0) return "0";
	return new Intl.NumberFormat("vi-VN").format(Math.trunc(value));
}

export function learnerAvatarInitial(displayName: string): string {
	const trimmed = displayName.trim();
	if (!trimmed) return "H";
	const parts = trimmed.split(/\s+/);
	const pick = parts.length > 1 ? parts[parts.length - 1] : parts[0];
	return (pick[0] ?? trimmed[0] ?? "H").toLocaleUpperCase("vi-VN");
}

export function learnerAvatarTone(
	seed: string,
): "blue" | "teal" | "green" | "amber" | "purple" {
	const tones = ["blue", "teal", "green", "amber", "purple"] as const;
	let hash = 0;
	for (let i = 0; i < seed.length; i++) {
		hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
	}
	return tones[hash % tones.length];
}

export function formatVietnameseDateTime(
	iso: string | null | undefined,
	now: Date = new Date(),
): string {
	if (!iso) return "Chưa có hoạt động";
	const timestamp = Date.parse(iso);
	if (Number.isNaN(timestamp)) return "Chưa có hoạt động";
	const date = new Date(timestamp);
	const diffMs = now.getTime() - date.getTime();

	if (diffMs >= 0 && diffMs < 60_000) return "Vừa xong";
	if (diffMs >= 0 && diffMs < 3_600_000) {
		return `${Math.max(1, Math.floor(diffMs / 60_000))} phút trước`;
	}

	const timeText = new Intl.DateTimeFormat("vi-VN", {
		hour: "2-digit",
		minute: "2-digit",
		hour12: false,
	}).format(date);

	const dayFormatter = new Intl.DateTimeFormat("en-CA", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
	const dateDay = dayFormatter.format(date);
	const todayDay = dayFormatter.format(now);
	const yesterdayDay = dayFormatter.format(
		new Date(now.getTime() - 86_400_000),
	);

	if (dateDay === todayDay) return `Hôm nay, ${timeText}`;
	if (dateDay === yesterdayDay) return `Hôm qua, ${timeText}`;

	const dateText = new Intl.DateTimeFormat("vi-VN", {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
	}).format(date);
	return `${dateText} · ${timeText}`;
}

export function formatTopicStatusLabel(status: LearningTopicStatus): string {
	return status === "PUBLISHED" ? "Hiển thị" : "Đã ẩn";
}

export function mapLearningAdminError(
	error: unknown,
	fallback = "Không thể tải dữ liệu quản trị học tập. Vui lòng thử lại.",
): string {
	const err = asRecord(error);
	const status = typeof err?.status === "number" ? err.status : 0;
	if (status === 403) {
		return "Bạn không có quyền thực hiện thao tác quản trị học tập này.";
	}
	if (status === 404) {
		return "Không tìm thấy chủ đề hoặc học viên tương ứng.";
	}
	if (status === 429) {
		return "Bạn thao tác quá nhanh. Vui lòng đợi vài giây rồi thử lại.";
	}
	if (status >= 500) {
		return "Máy chủ đang bận. Vui lòng thử lại sau ít phút.";
	}
	return mapAdminApiError(error, fallback);
}
