"use client";
import { Sparkles, Send, X } from "lucide-react";
import { createPortal } from "react-dom";
import type { CoachMeasurements } from "../lib/sign-practice/coach";
import { useEffect, useId, useRef, useState } from "react";
import type { SessionRequest } from "../lib/camera-practice-api";
import {
	requestSupport,
	tutorFallback,
	supportFallback,
	tutorQuestions,
	type SupportAnswer,
} from "../lib/learning-support";
import "./learning-support.css";
function Answer({ answer, dictionary = false }: { answer: SupportAnswer; dictionary?: boolean }) {
	return (
		<>
			<span className="support-chip">
				{dictionary ? (answer.source === "ai" ? "Nguồn: AI" : "Nguồn: từ điển") : (answer.source === "ai" ? "AI" : "Gợi ý theo dữ liệu")}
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
	measurements,
}: {
	request: SessionRequest;
	word: string;
	reasons: readonly string[];
	bestScore?: number | null;
	measurements?: CoachMeasurements;
}) {
	const [answer, setAnswer] = useState<SupportAnswer>();
	const reasonsKey = JSON.stringify(reasons.slice(0, 12));
	const measurementsKey = JSON.stringify(measurements ?? {});
	useEffect(() => {
		const abort = new AbortController();
		let active = true;
		setAnswer(undefined);
		const codes = JSON.parse(reasonsKey) as string[];
		const measured = JSON.parse(measurementsKey) as CoachMeasurements;
		const timer = setTimeout(() => {
			if (active) {
				setAnswer(supportFallback(codes, measured));
				abort.abort();
			}
		}, 6500);
		requestSupport(
			request,
			"coach",
			{
				...measured,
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
				if (active) setAnswer(supportFallback(codes, measured));
			})
			.finally(() => clearTimeout(timer));
		return () => {
			active = false;
			clearTimeout(timer);
			abort.abort();
		};
	}, [request, word, reasonsKey, bestScore, measurementsKey]);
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
 topic = "", siblings = [],
}: {
	request: SessionRequest;
	entryId: string;
	word: string;
	definition?: string;
	example?: string;
 topic?: string; siblings?: readonly {word:string;definition:string}[];
}) {
	const panelId=useId();
 const wasOpen=useRef(false);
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
    else if (wasOpen.current) trigger.current?.focus();
    wasOpen.current=open;
	}, [open]);
	const close = () => {
		pending.current?.abort();
		pending.current = null;
		setBusy(false);
		setOpen(false);
	};
	useEffect(() => {
    if (!open) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      pending.current?.abort();
      pending.current = null;
      setBusy(false);
      setOpen(false);
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open]);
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
				setAnswer(tutorFallback(body.suggested, definition, example, {word,topic,siblings}, String(body.question||"")));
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
				className="support-trigger"
				aria-expanded={open}
 aria-controls={panelId}
				onClick={() => (open ? close() : setOpen(true))}
			>
				<Sparkles size={18} aria-hidden="true"/> Hỏi trợ lý <span className="support-ai-dot">AI</span>
			</button>
			{open && createPortal(
				<section
					id={panelId}
 className="learning-support support-tutor"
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
							<X size={18} aria-hidden="true"/>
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
							<Send size={18} aria-hidden="true"/><span className="sr-only">Gửi câu hỏi</span>
						</button>
					</form>
					<div className="support-answer" aria-live="polite" aria-busy={busy}>
						{busy ? (
							<p className="support-skeleton" role="status">
								<span className="support-loading-dots" aria-hidden="true">● ● ●</span><span className="sr-only">Đang tìm câu trả lời…</span>
							</p>
						) : (
							answer && <Answer answer={answer} dictionary />
						)}
					</div>
				</section>, trigger.current?.closest(".app-ui-scope") || document.body
			)}
		</div>
	);
}
