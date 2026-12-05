"use client";
import { useEffect, useRef, useState } from "react";
import type { SessionRequest } from "../lib/camera-practice-api";
import {
	requestSupport,
	tutorFallback,
	supportFallback,
	tutorQuestions,
	type SupportAnswer,
} from "../lib/learning-support";
import "./learning-support.css";
function Answer({ answer }: { answer: SupportAnswer }) {
	return (
		<>
			<span className="support-chip">
				{answer.source === "ai" ? "AI" : "Gợi ý theo dữ liệu"}
			</span>
			<p>{answer.text}</p>
		</>
	);
}
export function AttemptAdvice({
	request,
	word,
	reasons,
	bestScore,
}: {
	request: SessionRequest;
	word: string;
	reasons: readonly string[];
	bestScore?: number | null;
}) {
	const [answer, setAnswer] = useState<SupportAnswer>();
	const reasonsKey = JSON.stringify(reasons.slice(0, 12));
	useEffect(() => {
		const abort = new AbortController();
		let active = true;
		setAnswer(undefined);
		const codes = JSON.parse(reasonsKey) as string[];
		const timer = setTimeout(() => {
			if (active) {
				setAnswer(supportFallback(codes));
				abort.abort();
			}
		}, 6500);
		requestSupport(
			request,
			"coach",
			{
				word: word.slice(0, 100),
				reasons: codes,
				...(typeof bestScore === "number" ? { bestScore } : {}),
			},
			abort.signal,
		)
			.then((v) => {
				if (active) setAnswer(v);
			})
			.catch(() => {
				if (active) setAnswer(supportFallback(codes));
			})
			.finally(() => clearTimeout(timer));
		return () => {
			active = false;
			clearTimeout(timer);
			abort.abort();
		};
	}, [request, word, reasonsKey, bestScore]);
	return (
		<section
			className="learning-support support-advice"
			aria-label="Lời khuyên"
			aria-live="polite"
			aria-busy={!answer}
		>
			<strong>Lời khuyên</strong>
			{answer ? (
				<Answer answer={answer} />
			) : (
				<p className="support-skeleton" role="status">
					Đang chuẩn bị lời khuyên…
				</p>
			)}
		</section>
	);
}
export function SignTutor({
	request,
	entryId,
	word,
	definition = "",
	example = "",
}: {
	request: SessionRequest;
	entryId: string;
	word: string;
	definition?: string;
	example?: string;
}) {
	const [open, setOpen] = useState(false),
		[question, setQuestion] = useState(""),
		[answer, setAnswer] = useState<SupportAnswer>(),
		[busy, setBusy] = useState(false);
	const pending = useRef<AbortController | null>(null),
		closeButton = useRef<HTMLButtonElement>(null),
		trigger = useRef<HTMLButtonElement>(null);
	useEffect(() => () => pending.current?.abort(), []);
	useEffect(() => {
		if (open) closeButton.current?.focus();
	}, [open]);
	const close = () => {
		pending.current?.abort();
		pending.current = null;
		setBusy(false);
		setOpen(false);
		trigger.current?.focus();
	};
	const ask = async (body: Record<string, unknown>) => {
		pending.current?.abort();
		const controller = new AbortController();
		pending.current = controller;
		setBusy(true);
		setAnswer(undefined);
		const timer = setTimeout(() => controller.abort(), 6500);
		try {
			const result = await requestSupport(
				request,
				`entries/${entryId}/tutor`,
				body,
				controller.signal,
			);
			if (pending.current === controller) setAnswer(result);
		} catch {
			if (pending.current === controller)
				setAnswer(tutorFallback(body.suggested, definition, example));
		} finally {
			clearTimeout(timer);
			if (pending.current === controller) setBusy(false);
		}
	};
	return (
		<div className="learning-support">
			<button
				ref={trigger}
				type="button"
				className="study-button"
				aria-expanded={open}
				onClick={() => (open ? close() : setOpen(true))}
			>
				Hỏi trợ lý
			</button>
			{open && (
				<section
					className="support-tutor"
					aria-label={`Hỏi trợ lý về ${word}`}
					onKeyDown={(e) => {
						if (e.key === "Escape") close();
					}}
				>
					<div className="support-tutor-head">
						<h3>Hỏi về “{word}”</h3>
						<button
							ref={closeButton}
							type="button"
							onClick={close}
							aria-label="Đóng trợ lý"
						>
							Đóng
						</button>
					</div>
					<p>
						Trả lời theo từ điển. Hãy xem video mẫu để quan sát cách thực hiện.
					</p>
					<div className="support-questions">
						{tutorQuestions.map((q) => (
							<button
								key={q.id}
								type="button"
								disabled={busy}
								onClick={() => void ask({ suggested: q.id })}
							>
								{q.label}
							</button>
						))}
					</div>
					<form
						onSubmit={(e) => {
							e.preventDefault();
							if (question.trim() && !busy)
								void ask({ question: question.trim() });
						}}
					>
						<label htmlFor={`tutor-${entryId}`}>
							Câu hỏi về từ đang học (tối đa 200 ký tự)
						</label>
						<textarea
							id={`tutor-${entryId}`}
							value={question}
							maxLength={200}
							rows={2}
							onChange={(e) => setQuestion(e.target.value)}
						/>
						<button type="submit" disabled={busy || !question.trim()}>
							Gửi câu hỏi
						</button>
					</form>
					<div aria-live="polite" aria-busy={busy}>
						{busy ? (
							<p className="support-skeleton" role="status">
								Đang tìm câu trả lời…
							</p>
						) : (
							answer && <Answer answer={answer} />
						)}
					</div>
				</section>
			)}
		</div>
	);
}
