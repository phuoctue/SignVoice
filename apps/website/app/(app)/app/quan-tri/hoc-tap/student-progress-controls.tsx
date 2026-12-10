"use client";

import { useAdminCopy } from "../../../../../lib/i18n/admin-client";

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
	const { t: adminT } = useAdminCopy();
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
				{target.topicId ? adminT("restartTopicValue", { v0: String(target.title) }) : adminT("startOver")}
			</h2>
			<p>
				{target.topicId
					? adminT("deleteEnrollmentWordProgressWordHistoryAndReview")
					: adminT("deleteAllTopicEnrollmentsWordSentenceProgressReview")}
			</p>
			<p>
				{adminT("keepTheAccountPersonalWordsCollectionsFavouritesNotifications")}</p>
			{!target.topicId && (
				<label className="la-student-check">
					<input
						type="checkbox"
						checked={includeRewards}
						disabled={busy}
						onChange={(event) => setIncludeRewards(event.target.checked)}
					/>{" "}
					{adminT("alsoDeleteThisLearnerSEarnedRewards")}</label>
			)}
			<p>
				{adminT("aBackupIsKeptFor30DaysRestore")}</p>
			<label htmlFor={inputId}>
				{adminT("enterTheLearnerSExactEmail")}{" "}
				<strong>{email ?? adminT("noEmailConfirmationUnavailable")}</strong>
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
				{adminT("thisAppliesOnlyToTheLearnerCurrentlyOpen")}</p>
			<div className="la-student-actions">
				<button
					ref={cancel}
					type="button"
					className="qt-btn qt-btn-outline"
					disabled={busy}
					onClick={onCancel}
				>
					{adminT("cancel")}</button>
				<button
					type="submit"
					className="qt-btn qt-btn-danger"
					disabled={!canConfirmReset(email, typed, busy)}
				>
					{busy ? adminT("processing") : adminT("confirmRestart")}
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
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const [stage, setStage] = useState<WordStage>(word.stage ?? "LEARNING");
	const [step, setStep] = useState(String(word.reviewStep)),
		[date, setDate] = useState(localReviewDate(word.nextReviewAt));
	const [confirmDelete, setConfirmDelete] = useState(false);
	const id = useId();
	return (
		<li className="la-student-word">
			<strong><span lang="vi">{word.word}</span></strong>
			<span>{adminLabel(word.stage ? stageLabels[word.stage] : "Chưa học")}</span>
			{canManage && (
				<>
					<form
						className="la-student-form"
						onSubmit={(event) => {
							event.preventDefault();
							save(stage, step, date);
						}}
					>
						<label htmlFor={`${id}-stage`}>{adminT("status")}</label>
						<select
							id={`${id}-stage`}
							className="qt-input"
							value={stage}
							disabled={busy}
							onChange={(event) => setStage(event.target.value as WordStage)}
						>
							{wordStages.map((value) => (
								<option key={value} value={value}>
									{adminLabel(stageLabels[value])}
								</option>
							))}
						</select>
						<div className="la-student-fields">
							<label>
								{adminT("reviewStep04")}<input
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
								{adminT("nextReviewLocalDeviceTime")}<input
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
								{adminT("saveProgress")}</button>
							<button
								className="qt-btn qt-btn-outline qt-btn-sm"
								type="button"
								disabled={busy}
								onClick={() => save("REMEMBERED", "0", "")}
							>
								{adminT("markAsRemembered")}</button>
							{word.stage && (
								<button
									className="qt-btn qt-btn-outline qt-btn-sm"
									type="button"
									disabled={busy}
									onClick={() => setConfirmDelete(true)}
								>
									{adminT("deleteWordProgress")}</button>
							)}
						</div>
					</form>
					{confirmDelete && (
						<fieldset>
							<legend>{adminT("confirmProgressDeletion")}{" "}<span lang="vi">{word.word}</span></legend>
							<p>
								{adminT("deleteProgressAndOpenReviewPracticeAttemptsContaining")}</p>
							<div className="la-student-actions">
								<button
									className="qt-btn qt-btn-outline qt-btn-sm"
									type="button"
									disabled={busy}
									onClick={() => setConfirmDelete(false)}
								>
									{adminT("cancelDeletion")}</button>
								<button
									className="qt-btn qt-btn-danger qt-btn-sm"
									type="button"
									disabled={busy}
									onClick={remove}
								>
									{adminT("confirmWordDeletion")}</button>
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
	const { t: adminT, label: adminLabel } = useAdminCopy();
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
			setError(mapLearningAdminError(err, adminT("couldnTLoadTheWordList")));
		} finally {
			setLoading(false);
		}
	}, [client, userId, topic.topicId, page, adminT]);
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
					{expanded ? adminT("hideWordList") : adminT("viewEditIndividualWords")}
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
							{adminT("restartTopic")}</button>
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
										? adminT("unenrolledFromTopicProgressIsKept")
										: adminT("enrolledInTopic"),
								)
							}
						>
							{topic.enrolledAt ? adminT("unenrollFromTopic") : adminT("enrollInTopic")}
						</button>
					</>
				)}
			</div>
			{expanded && (
				<section
					id={listId}
					aria-label={adminT("wordsInValue", { v0: String(topic.title) })}
					aria-busy={loading}
				>
					{loading ? (
						<p role="status">{adminT("loadingWords")}</p>
					) : error ? (
						<div role="alert">
							<p>{adminLabel(error)}</p>
							<button
								type="button"
								className="qt-btn qt-btn-outline"
								onClick={() => void load()}
							>
								{adminT("tryAgain")}</button>
						</div>
					) : (
						<>
							{!words?.items.length && <p>{adminT("thisTopicHasNoPublishedWordsYet")}</p>}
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
												adminT("wordProgressSaved"),
											)
										}
										remove={() =>
											void change(
												() => client.student.deleteWord(userId, word.entryId),
												adminT("wordProgressDeleted"),
											)
										}
									/>
								))}
							</ul>
							{words && words.total > words.limit && (
								<nav className="la-student-actions" aria-label={adminT("wordPagination")}>
									<button
										type="button"
										className="qt-btn qt-btn-outline"
										disabled={busy || page === 1}
										onClick={() => setPage((value) => value - 1)}
									>
										{adminT("previousPage")}</button>
									<span>
										{adminT("pageLabel")}{page}/{Math.ceil(words.total / words.limit)}
									</span>
									<button
										type="button"
										className="qt-btn qt-btn-outline"
										disabled={busy || page * words.limit >= words.total}
										onClick={() => setPage((value) => value + 1)}
									>
										{adminT("nextPageLabel")}</button>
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
	const { t: adminT, label: adminLabel } = useAdminCopy();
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
					setError(mapLearningAdminError(err, adminT("couldnTLoadTopics")));
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [client, open, query, page, adminT]);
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
				{adminT("addTopicEnrollment")}</button>
			{open && (
				<section
					id={id}
					aria-label={adminT("selectATopicToEnrollIn")}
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
							{adminT("searchTopics")}<input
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
							{adminT("search273")}</button>
					</form>
					{loading ? (
						<p role="status">{adminT("loadingTopics")}</p>
					) : error ? (
						<p role="alert">{adminLabel(error)}</p>
					) : (
						<>
							<label>
								{adminT("topic")}<select
									className="qt-input"
									value={selected}
									onChange={(event) => setSelected(event.target.value)}
								>
									{data?.items.map((topic: LearningAdminTopic) => (
										<option key={topic.id} value={topic.id}>
											<span lang="vi">{topic.title}</span>
										</option>
									))}
								</select>
							</label>
							{!data?.items.length && <p>{adminT("noTopicsFound")}</p>}
							<div className="la-student-actions">
								<button
									type="button"
									className="qt-btn qt-btn-primary"
									disabled={busy || !selected}
									onClick={() =>
										void action(
											() => client.student.enroll(userId, selected, true),
											adminT("enrolledInTopic"),
										)
									}
								>
									{adminT("enrollInTopic")}</button>
								<button
									type="button"
									className="qt-btn qt-btn-outline"
									disabled={page === 1 || busy}
									onClick={() => setPage((value) => value - 1)}
								>
									{adminT("previous")}</button>
								<button
									type="button"
									className="qt-btn qt-btn-outline"
									disabled={!data || page * data.limit >= data.total || busy}
									onClick={() => setPage((value) => value + 1)}
								>
									{adminT("nextLabel")}</button>
							</div>
						</>
					)}
				</section>
			)}
		</div>
	);
}
