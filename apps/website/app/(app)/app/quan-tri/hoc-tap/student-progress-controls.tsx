"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { LearningAdminClient } from "./learning-admin-api";
import type {
	LearningAdminTopic,
	LearningLearnerTopicProgress,
	LearningTopicListPage,
} from "./learning-admin-data";
import { mapLearningAdminError } from "./learning-admin-data";
import {
	canConfirmReset,
	localReviewDate,
	stageLabels,
	wordPatch,
	wordStages,
	type StudentWord,
	type StudentWords,
	type WordStage,
} from "./student-progress-data";

export type StudentAction = (
	work: () => Promise<unknown>,
	message: string,
) => Promise<boolean>;
export type ResetTarget = { topicId?: string; title?: string };

export function StudentResetPanel({
	email,
	target,
	busy,
	onCancel,
	onSubmit,
}: {
	email: string | null;
	target: ResetTarget;
	busy: boolean;
	onCancel: () => void;
	onSubmit: (typed: string, includeRewards: boolean) => void;
}) {
	const [typed, setTyped] = useState(""),
		[includeRewards, setIncludeRewards] = useState(false);
	const cancel = useRef<HTMLButtonElement>(null),
		inputId = useId();
	useEffect(() => {
		cancel.current?.focus();
	}, []);
	return (
		<form
			className="la-student-form"
			onSubmit={(event) => {
				event.preventDefault();
				if (canConfirmReset(email, typed, busy))
					onSubmit(typed, includeRewards);
			}}
			aria-busy={busy}
		>
			<h2>
				{target.topicId ? `Học lại chủ đề: ${target.title}` : "Học lại từ đầu"}
			</h2>
			<p>
				{target.topicId
					? "Xóa đăng ký, tiến độ từ, lịch sử từ và các lượt ôn/luyện có chứa từ của chủ đề này. Lượt ôn/luyện trộn nhiều chủ đề cũng bị xóa toàn bộ. Giữ tiến độ câu và dữ liệu chủ đề khác; số liệu ngày/chuỗi ngày sẽ được tính lại."
					: "Xóa mọi đăng ký chủ đề, tiến độ từ/câu, lịch ôn, bài ôn, bài tập câu, lượt luyện/camera và lịch sử học. Mục tiêu ngày, tuần và chuỗi ngày trở về 0; giữ cấu hình mục tiêu và nhắc học."}
			</p>
			<p>
				Giữ tài khoản, từ/bộ sưu tập cá nhân, yêu thích, thông báo và phần
				thưởng đã nhận (trừ khi chọn xóa phần thưởng bên dưới).
			</p>
			{!target.topicId && (
				<label className="la-student-check">
					<input
						type="checkbox"
						checked={includeRewards}
						disabled={busy}
						onChange={(event) => setIncludeRewards(event.target.checked)}
					/>{" "}
					Xóa cả phần thưởng đã nhận của học viên
				</label>
			)}
			<p>
				Bản sao lưu được giữ 30 ngày. Chỉ khôi phục khi phạm vi này chưa có tiến
				độ mới. Mã voucher đã cấp và hạn mức đã dùng không được trả lại.
			</p>
			<label htmlFor={inputId}>
				Nhập đúng email học viên:{" "}
				<strong>{email ?? "Chưa có email — không thể xác nhận"}</strong>
			</label>
			<input
				id={inputId}
				className="qt-input"
				type="email"
				autoComplete="off"
				value={typed}
				disabled={busy || !email}
				onChange={(event) => setTyped(event.target.value)}
				aria-describedby={`${inputId}-hint`}
			/>
			<p id={`${inputId}-hint`}>
				Thao tác chỉ áp dụng cho học viên đang mở. Email phải khớp chính xác.
			</p>
			<div className="la-student-actions">
				<button
					ref={cancel}
					type="button"
					className="qt-btn qt-btn-outline"
					disabled={busy}
					onClick={onCancel}
				>
					Hủy
				</button>
				<button
					type="submit"
					className="qt-btn qt-btn-danger"
					disabled={!canConfirmReset(email, typed, busy)}
				>
					{busy ? "Đang xử lý…" : "Xác nhận học lại"}
				</button>
			</div>
		</form>
	);
}

function WordEditor({
	word,
	busy,
	canManage,
	save,
	remove,
}: {
	word: StudentWord;
	busy: boolean;
	canManage: boolean;
	save: (stage: WordStage, step: string, date: string) => void;
	remove: () => void;
}) {
	const [stage, setStage] = useState<WordStage>(word.stage ?? "LEARNING");
	const [step, setStep] = useState(String(word.reviewStep)),
		[date, setDate] = useState(localReviewDate(word.nextReviewAt));
	const [confirmDelete, setConfirmDelete] = useState(false);
	const id = useId();
	return (
		<li className="la-student-word">
			<strong>{word.word}</strong>
			<span>{word.stage ? stageLabels[word.stage] : "Chưa học"}</span>
			{canManage && (
				<>
					<form
						className="la-student-form"
						onSubmit={(event) => {
							event.preventDefault();
							save(stage, step, date);
						}}
					>
						<label htmlFor={`${id}-stage`}>Trạng thái</label>
						<select
							id={`${id}-stage`}
							className="qt-input"
							value={stage}
							disabled={busy}
							onChange={(event) => setStage(event.target.value as WordStage)}
						>
							{wordStages.map((value) => (
								<option key={value} value={value}>
									{stageLabels[value]}
								</option>
							))}
						</select>
						<div className="la-student-fields">
							<label>
								Bước ôn (0–4)
								<input
									className="qt-input"
									type="number"
									min="0"
									max="4"
									value={step}
									disabled={busy}
									onChange={(event) => setStep(event.target.value)}
								/>
							</label>
							<label>
								Lần ôn tiếp (giờ máy)
								<input
									className="qt-input"
									type="datetime-local"
									value={date}
									disabled={busy}
									onChange={(event) => setDate(event.target.value)}
								/>
							</label>
						</div>
						<div className="la-student-actions">
							<button
								className="qt-btn qt-btn-outline qt-btn-sm"
								type="submit"
								disabled={busy}
							>
								Lưu tiến độ
							</button>
							<button
								className="qt-btn qt-btn-outline qt-btn-sm"
								type="button"
								disabled={busy}
								onClick={() => save("REMEMBERED", "0", "")}
							>
								Đánh dấu đã nhớ
							</button>
							{word.stage && (
								<button
									className="qt-btn qt-btn-outline qt-btn-sm"
									type="button"
									disabled={busy}
									onClick={() => setConfirmDelete(true)}
								>
									Xóa tiến độ từ
								</button>
							)}
						</div>
					</form>
					{confirmDelete && (
						<fieldset>
							<legend>Xác nhận xóa tiến độ {word.word}</legend>
							<p>
								Xóa tiến độ và các lượt ôn/luyện đang mở có từ này; giữ lịch sử
								đã hoàn thành?
							</p>
							<div className="la-student-actions">
								<button
									className="qt-btn qt-btn-outline qt-btn-sm"
									type="button"
									disabled={busy}
									onClick={() => setConfirmDelete(false)}
								>
									Hủy xóa
								</button>
								<button
									className="qt-btn qt-btn-danger qt-btn-sm"
									type="button"
									disabled={busy}
									onClick={remove}
								>
									Xác nhận xóa từ
								</button>
							</div>
						</fieldset>
					)}
				</>
			)}
		</li>
	);
}

export function StudentTopicControls({
	client,
	userId,
	topic,
	busy,
	canManage,
	action,
	onReset,
}: {
	client: LearningAdminClient;
	userId: string;
	topic: LearningLearnerTopicProgress;
	busy: boolean;
	canManage: boolean;
	action: StudentAction;
	onReset: (target: ResetTarget) => void;
}) {
	const [expanded, setExpanded] = useState(false),
		[page, setPage] = useState(1);
	const [words, setWords] = useState<StudentWords | null>(null),
		[loading, setLoading] = useState(false),
		[error, setError] = useState("");
	const listId = useId();
	const toggleRef = useRef<HTMLButtonElement>(null);
	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			setWords(await client.student.words(userId, topic.topicId, page));
		} catch (err) {
			setError(mapLearningAdminError(err, "Không tải được danh sách từ."));
		} finally {
			setLoading(false);
		}
	}, [client, userId, topic.topicId, page]);
	useEffect(() => {
		if (expanded) void load();
	}, [expanded, load]);
	const change = async (work: () => Promise<unknown>, message: string) => {
		if (await action(work, message)) {
			await load();
			requestAnimationFrame(() => toggleRef.current?.focus());
		}
	};
	return (
		<div className="la-student-form">
			<div className="la-student-actions">
				<button
					ref={toggleRef}
					className="qt-btn qt-btn-outline qt-btn-sm"
					type="button"
					aria-expanded={expanded}
					aria-controls={listId}
					onClick={() => setExpanded((value) => !value)}
				>
					{expanded ? "Ẩn danh sách từ" : "Xem / sửa từng từ"}
				</button>
				{canManage && (
					<>
						<button
							className="qt-btn qt-btn-outline qt-btn-sm"
							type="button"
							disabled={busy}
							onClick={() =>
								onReset({ topicId: topic.topicId, title: topic.title })
							}
						>
							Học lại chủ đề
						</button>
						<button
							className="qt-btn qt-btn-outline qt-btn-sm"
							type="button"
							disabled={busy}
							onClick={() =>
								void action(
									() =>
										client.student.enroll(
											userId,
											topic.topicId,
											!topic.enrolledAt,
										),
									topic.enrolledAt
										? "Đã hủy đăng ký chủ đề. Tiến độ được giữ."
										: "Đã đăng ký chủ đề.",
								)
							}
						>
							{topic.enrolledAt ? "Hủy đăng ký chủ đề" : "Đăng ký chủ đề"}
						</button>
					</>
				)}
			</div>
			{expanded && (
				<section
					id={listId}
					aria-label={`Từ trong chủ đề ${topic.title}`}
					aria-busy={loading}
				>
					{loading ? (
						<p role="status">Đang tải từ…</p>
					) : error ? (
						<div role="alert">
							<p>{error}</p>
							<button
								type="button"
								className="qt-btn qt-btn-outline"
								onClick={() => void load()}
							>
								Thử lại
							</button>
						</div>
					) : (
						<>
							{!words?.items.length && <p>Chủ đề chưa có từ đã xuất bản.</p>}
							<ul className="la-student-words">
								{words?.items.map((word) => (
									<WordEditor
										key={`${word.entryId}:${word.stage}:${word.reviewStep}:${word.nextReviewAt}`}
										word={word}
										busy={busy}
										canManage={canManage}
										save={(stage, step, date) =>
											void change(
												() =>
													client.student.setWord(
														userId,
														word.entryId,
														wordPatch(stage, step, date),
													),
												"Đã lưu tiến độ từ.",
											)
										}
										remove={() =>
											void change(
												() => client.student.deleteWord(userId, word.entryId),
												"Đã xóa tiến độ từ.",
											)
										}
									/>
								))}
							</ul>
							{words && words.total > words.limit && (
								<nav className="la-student-actions" aria-label="Phân trang từ">
									<button
										type="button"
										className="qt-btn qt-btn-outline"
										disabled={busy || page === 1}
										onClick={() => setPage((value) => value - 1)}
									>
										Trang trước
									</button>
									<span>
										Trang {page}/{Math.ceil(words.total / words.limit)}
									</span>
									<button
										type="button"
										className="qt-btn qt-btn-outline"
										disabled={busy || page * words.limit >= words.total}
										onClick={() => setPage((value) => value + 1)}
									>
										Trang sau
									</button>
								</nav>
							)}
						</>
					)}
				</section>
			)}
		</div>
	);
}

export function StudentEnrollmentPicker({
	client,
	userId,
	busy,
	action,
}: {
	client: LearningAdminClient;
	userId: string;
	busy: boolean;
	action: StudentAction;
}) {
	const [open, setOpen] = useState(false),
		[data, setData] = useState<LearningTopicListPage | null>(null),
		[selected, setSelected] = useState("");
	const [search, setSearch] = useState(""),
		[query, setQuery] = useState(""),
		[page, setPage] = useState(1),
		[loading, setLoading] = useState(false),
		[error, setError] = useState("");
	const id = useId();
	useEffect(() => {
		if (!open) return;
		const controller = new AbortController();
		setLoading(true);
		setError("");
		client
			.listTopics({ search: query, page, limit: 20 }, controller.signal)
			.then((result) => {
				if (!controller.signal.aborted) {
					setData(result);
					setSelected(result.items[0]?.id ?? "");
				}
			})
			.catch((err) => {
				if (!controller.signal.aborted)
					setError(mapLearningAdminError(err, "Không tải được chủ đề."));
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [client, open, query, page]);
	return (
		<div className="la-student-form">
			<button
				type="button"
				className="qt-btn qt-btn-outline"
				disabled={busy}
				aria-expanded={open}
				aria-controls={id}
				onClick={() => setOpen((value) => !value)}
			>
				Thêm đăng ký chủ đề
			</button>
			{open && (
				<section
					id={id}
					aria-label="Chọn chủ đề đăng ký"
					className="la-student-form"
				>
					<form
						className="la-student-actions"
						onSubmit={(event) => {
							event.preventDefault();
							setPage(1);
							setQuery(search);
						}}
					>
						<label>
							Tìm chủ đề
							<input
								className="qt-input"
								value={search}
								onChange={(event) => setSearch(event.target.value)}
							/>
						</label>
						<button
							type="submit"
							className="qt-btn qt-btn-outline"
							disabled={loading}
						>
							Tìm
						</button>
					</form>
					{loading ? (
						<p role="status">Đang tải chủ đề…</p>
					) : error ? (
						<p role="alert">{error}</p>
					) : (
						<>
							<label>
								Chủ đề
								<select
									className="qt-input"
									value={selected}
									onChange={(event) => setSelected(event.target.value)}
								>
									{data?.items.map((topic: LearningAdminTopic) => (
										<option key={topic.id} value={topic.id}>
											{topic.title}
										</option>
									))}
								</select>
							</label>
							{!data?.items.length && <p>Không tìm thấy chủ đề.</p>}
							<div className="la-student-actions">
								<button
									type="button"
									className="qt-btn qt-btn-primary"
									disabled={busy || !selected}
									onClick={() =>
										void action(
											() => client.student.enroll(userId, selected, true),
											"Đã đăng ký chủ đề.",
										)
									}
								>
									Đăng ký chủ đề
								</button>
								<button
									type="button"
									className="qt-btn qt-btn-outline"
									disabled={page === 1 || busy}
									onClick={() => setPage((value) => value - 1)}
								>
									Trước
								</button>
								<button
									type="button"
									className="qt-btn qt-btn-outline"
									disabled={!data || page * data.limit >= data.total || busy}
									onClick={() => setPage((value) => value + 1)}
								>
									Sau
								</button>
							</div>
						</>
					)}
				</section>
			)}
		</div>
	);
}
