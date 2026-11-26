"use client";

import { ArrowLeft, ArrowRight, BookOpen, Check, CheckCircle2, Flag, GripVertical, Lightbulb, LockKeyhole, Play, Puzzle, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../components/app-shell";
import { SignVideo } from "../../../../components/ui/sign-video";
import { record } from "../../../../lib/auth-session";
import { LearningError, LearningPager } from "./learn-controls";
import { decodeTopic } from "./learn-data";
import { LearningPhoto } from "./learn-preview";
import { firstStudyWord, isStudyWordOpen, lessonCopy, studyQuestions, type StudyWord } from "./study-model";
import "./topic-study.css";

type Topic = NonNullable<ReturnType<typeof decodeTopic>>;

export default function TopicStudy({ id }: { id: string }) {
  const { request } = useAppAccount();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Topic>();
  const [selected, setSelected] = useState("");
  const [practice, setPractice] = useState(false);
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const operation = useRef<AbortController | null>(null);
  const resume = useRef(true);
  const previousPage = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: revision explicitly retries the same API read after a failure.
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError("");
    void (async () => {
      let topic = await request(`/api/v1/learning/topics/${id}?page=${page}&stage=ALL`, decodeTopic, { signal: controller.signal });
      if (!topic.enrolled && topic.total > 0) {
        await request(`/api/v1/learning/topics/${id}/start`, record, { method: "POST", signal: controller.signal });
        topic = { ...topic, enrolled: true };
      }
      if (!controller.signal.aborted) {
        if (page > topic.pages) { setPage(topic.pages); return; }
        if (resume.current && topic.items.length > 0 && topic.items.every((item) => item.stage !== "LEARNING") && page < topic.pages) {
          setPage(page + 1);
          return;
        }
        resume.current = false;
        setData(topic);
        setSelected(previousPage.current ? topic.items.at(-1)?.id ?? "" : firstStudyWord(topic.items));
        previousPage.current = false;
        setPractice(false);
        setFinished(false);
      }
    })().catch(() => {
      if (!controller.signal.aborted) { setData(undefined); setError("Chưa tải được bài học. Hãy kiểm tra mạng và thử lại."); }
    }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [id, page, revision, request]);
  useEffect(() => () => operation.current?.abort(), []);

  const words = data?.items ?? [];
  const index = Math.max(0, words.findIndex((word) => word.id === selected));
  const word = words[index];
  const copy = word ? lessonCopy(word) : undefined;
  const pageCompleted = words.length > 0 && words.every((item) => item.stage !== "LEARNING");
  const questions = studyQuestions(words);
  const complete = data?.summary.remembered ?? 0;
  const total = data?.summary.total ?? 0;
  const percent = total ? Math.round(complete / total * 100) : 0;
  const offset = (page - 1) * 10;

  function choose(id: string) {
    if (saving || !isStudyWordOpen(words, words.findIndex((item) => item.id === id))) return;
    setSelected(id);
    setPractice(false);
    setFinished(false);
    setError("");
    heading.current?.focus();
  }

  function nextPage() {
    if (!pageCompleted) return;
    if (data && page < data.pages) { setData(undefined); setPage(page + 1); }
    else setFinished(true);
  }

  async function next() {
    if (!word || operation.current || !isStudyWordOpen(words, index)) return;
    const controller = new AbortController();
    operation.current = controller;
    setSaving(true);
    setError("");
    try {
      if (word.stage === "LEARNING") {
        await request(`/api/v1/learning/words/${word.id}/progress`, record,
          { method: "PATCH", body: { stage: "REMEMBERED" }, signal: controller.signal });
        if (controller.signal.aborted) return;
        setData((current) => current && ({ ...current,
          items: current.items.map((item) => item.id === word.id ? { ...item, stage: "REMEMBERED" } : item),
          summary: { ...current.summary, learning: Math.max(0, current.summary.learning - 1), remembered: current.summary.remembered + 1 },
        }));
      }
      if (controller.signal.aborted) return;
      const updatedWords = words.map((item) => item.id === word.id && item.stage === "LEARNING" ? { ...item, stage: "REMEMBERED" as const } : item);
      if (index + 1 < words.length) { setSelected(isStudyWordOpen(updatedWords, index + 1) ? words[index + 1].id : firstStudyWord(updatedWords)); setPractice(false); setFinished(false); }
      else if (updatedWords.some((item) => item.stage === "LEARNING")) { setSelected(firstStudyWord(updatedWords)); setPractice(false); }
      else if (questions.length) setPractice(true);
      else if (page < (data?.pages ?? 1)) { setData(undefined); setPage(page + 1); }
      else setFinished(true);
      heading.current?.focus();
    } catch {
      if (!controller.signal.aborted) setError("Chưa lưu được tiến độ. Bạn vẫn ở bài hiện tại; hãy thử lại.");
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return <div className="topic-study" data-testid="topic-study">
    <AppHeaderContent title="Đang học" />
    <header className="study-header">
      <AppLink href={`/app/tu-dien/chu-de/${id}`} className="study-back"><ArrowLeft size={20} />{data?.name ?? "Bài học chủ đề"}</AppLink>
      <div><span className="study-pill">{practice ? "Luyện tập" : `Bài ${String(offset + index + 1).padStart(2, "0")} / ${total}`}</span><span>Tiến độ <strong>{percent}%</strong></span></div>
    </header>
    <progress className="study-top-track" value={complete} max={total || 1} aria-label="Tiến độ chủ đề" />
    {busy && <p role="status" className="study-panel">Đang tải bài học…</p>}
    {error && <LearningError message={error} retry={() => data ? void next() : setRevision((value) => value + 1)} />}
    {!busy && data && !words.length && <section className="study-panel"><h1>Chủ đề chưa có ký hiệu</h1><AppLink href="/app/tu-dien">Khám phá chủ đề khác</AppLink></section>}
    {!busy && data && !!words.length && <div className="study-layout">
      <div className="study-content">
        {finished ? <section className="study-panel study-finish" role="status">
          <CheckCircle2 size={48} /><h1 ref={heading} tabIndex={-1}>Bạn đã xem hết chủ đề</h1>
          <p>Đã ghi nhớ {complete}/{total} ký hiệu. Bạn luôn có thể chọn lại bài trong danh sách để xem và ôn tập.</p>
          <AppLink href="/app/tu-dien" className="study-button primary">Khám phá chủ đề khác<ArrowRight size={18} /></AppLink>
        </section> : practice ? <VideoPractice key={`${id}-${page}`} words={words} back={() => { setPractice(false); setSelected(words[words.length - 1].id); }} done={nextPage} />
          : word && <>
            <section className="study-panel study-overview">
              <header className="study-lesson-title"><span className="study-pill">{data.name}</span>
              <h1 ref={heading} tabIndex={-1}>Bài {String(offset + index + 1).padStart(2, "0")} – {word.word}</h1>
              </header>
              <div><h2><Flag size={19} />Mục tiêu</h2><p>{copy?.objective}</p></div>
              <div><h2><BookOpen size={19} />Ứng dụng trong xã hội</h2><p>{copy?.application}</p></div>
            </section>
            <section className="study-media" aria-label={`Ký hiệu mẫu: ${word.word}`}>
              <span className="study-media-tag">Ký hiệu mẫu</span>
              {word.videoPath ? <SignVideo key={word.id} src={word.videoPath} poster={word.posterPath} label={`Video mẫu ${word.word}`} />
                : <><LearningPhoto src={word.posterPath ?? word.imagePaths[0]} word={word.word} cover /><p className="study-media-missing">Ký hiệu này chưa có video. Bạn có thể xem ảnh và nội dung bên dưới.</p></>}
            </section>
            <article className="study-panel study-details">
              <h2>Các bước thực hiện</h2>
              <ol className="study-steps">{copy?.steps.map((step) => <li key={step.title}><strong>{step.title}</strong><p>{step.text}</p></li>)}</ol>
              {word.imagePaths.length > 0 && <div className="study-images">{word.imagePaths.map((src) => <LearningPhoto key={src} src={src} word={word.word} />)}</div>}
              <aside className="study-tip"><Lightbulb size={22} /><div><h2>Mẹo học</h2><p>Giảm tốc độ video bằng menu của trình phát để quan sát chuyển động tay. Xem lại mẫu và tự thực hiện theo nhịp của bạn.</p></div></aside>
              {word.stage === "REVIEW" && <p className="study-note">Ký hiệu này đã đến hạn ôn tập. Xem lại bài không thay đổi kết quả ôn tập đã lưu.</p>}
              <footer className="study-footer">
                <button className="study-button" type="button" disabled={saving || index === 0 && page === 1 || index > 0 && !isStudyWordOpen(words, index - 1)} onClick={() => {
                  if (index) choose(words[index - 1].id);
                  else { previousPage.current = true; setData(undefined); setPage(page - 1); }
                }}><ArrowLeft size={18} />Bài trước</button>
                <button className="study-button primary" type="button" disabled={saving} onClick={() => void next()}>{saving ? "Đang lưu…" : index === words.length - 1 && page === data.pages && !questions.length ? "Hoàn thành" : "Bài tiếp theo"}<ArrowRight size={18} /></button>
              </footer>
              <p className="study-note">Tiến độ và lịch sử học được lưu khi chuyển sang bài tiếp theo.</p>
            </article>
          </>}
      </div>
      <aside className="study-panel study-sidebar" aria-label="Danh sách bài học">
        <h2>{data.name}</h2><div className="study-progress-label"><span>{complete} / {total} ký hiệu đã nhớ</span><strong>{percent}%</strong></div>
        <progress value={complete} max={total || 1} aria-label="Ký hiệu đã ghi nhớ" />
        <nav aria-label="Các bài trong chủ đề">{words.map((item, position) => <button type="button" key={item.id} disabled={saving || !isStudyWordOpen(words, position)}
          title={!isStudyWordOpen(words, position) ? "Hoàn thành các bài trước để mở bài này" : undefined}
          className={`study-lesson ${!practice && !finished && word?.id === item.id ? "active" : ""}`} aria-current={!practice && !finished && word?.id === item.id ? "step" : undefined} onClick={() => choose(item.id)}>
          {!isStudyWordOpen(words, position) ? <LockKeyhole size={17} /> : item.stage !== "LEARNING" ? <CheckCircle2 className="study-learned" size={18} /> : <Play size={17} />}
          <span className="study-ordinal">{String(offset + position + 1).padStart(2, "0")}</span><span>{item.word}</span>
        </button>)}
          {!!questions.length && <button type="button" disabled={saving || !pageCompleted} title={!pageCompleted ? "Hoàn thành các bài trên để mở luyện tập" : undefined} className={`study-lesson study-practice-link ${practice ? "active" : ""}`} aria-current={practice ? "step" : undefined} onClick={() => { if (pageCompleted) { setPractice(true); setFinished(false); } }}><Puzzle size={19} /><span>Luyện tập</span></button>}
        </nav>
        <LearningPager page={page} pages={data.pages} busy={saving} nextDisabled={!pageCompleted} change={(next) => { if (next > page && !pageCompleted) return; setData(undefined); setPage(next); }} />
        <p className="study-note">Trang {page}/{data.pages} · {total} ký hiệu<br />Học xong bài trước để mở bài tiếp theo. Các bài đã học luôn có thể xem lại.</p>
      </aside>
    </div>}
  </div>;
}

function VideoPractice({ words, back, done }: { words: StudyWord[]; back: () => void; done: () => void }) {
  const questions = studyQuestions(words);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState("");
  const [checked, setChecked] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const question = questions[index];
  const answer = question?.choices.find((word) => word.id === selected);
  const correct = selected === question?.target.id;
  if (!question) return <section className="study-panel"><h2>Chưa đủ video để ghép</h2><p>Cần ít nhất hai video khác nhau trong nhóm bài này.</p><button type="button" className="study-button" onClick={back}>Về bài học</button></section>;
  function select(id: string) { if (!checked && question.choices.some((choice) => choice.id === id)) setSelected(id); }
  function check() {
    if (!selected || checked) return;
    setChecked(true);
    if (correct && !attempted) setScore((value) => value + 1);
    setAttempted(true);
  }
  function next() {
    if (index + 1 === questions.length) setFinished(true);
    else { setIndex(index + 1); setSelected(""); setChecked(false); setAttempted(false); }
  }
  if (finished) return <section className="study-panel study-finish" role="status"><CheckCircle2 size={44} /><h1>Hoàn thành bài ghép video</h1><p>Bạn ghép đúng ngay lần đầu {score}/{questions.length} câu. Đây là bài tự kiểm tra; kết quả không thay thế tiến độ học đã lưu.</p><div className="study-footer"><button type="button" className="study-button" onClick={() => { setIndex(0); setSelected(""); setChecked(false); setAttempted(false); setScore(0); setFinished(false); }}><RotateCcw size={18} />Làm lại</button><button type="button" className="study-button primary" onClick={done}>Tiếp tục học<ArrowRight size={18} /></button></div></section>;
  return <>
    <section className="study-panel">
      <div className="study-practice-heading"><span className="study-pill"><Puzzle size={15} />Bài luyện tập · Ghép video</span><span>Câu {index + 1} / {questions.length}</span></div>
      <div className="study-prompt"><p>Hãy chọn video ký hiệu đúng với từ:</p><h1>{question.target.word}</h1></div>
      <h2 className="study-answer-title">Ô đáp án của bạn</h2>
      <section aria-label="Video đáp án của bạn" className={`study-drop ${answer ? "selected" : ""}`}
        onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); select(event.dataTransfer.getData("text/plain")); }}>
        {answer ? <>
          <strong className="study-answer-label"><Check size={20} />Đã chọn Video {String.fromCharCode(65 + question.choices.indexOf(answer))}</strong>
          {answer.videoPath && <div className="study-answer-video"><SignVideo key={`${index}-${answer.id}`} src={answer.videoPath} poster={answer.posterPath} label={`Video đáp án ${String.fromCharCode(65 + question.choices.indexOf(answer))}`} /></div>}
          {!checked && <span>Chọn hoặc kéo video khác vào đây để thay đổi đáp án</span>}
        </> : <button type="button" className="study-drop-empty" onClick={() => document.getElementById("study-choices")?.focus()}>
          <GripVertical size={28} /><strong>Kéo và thả video đúng vào đây</strong><span>Hoặc nhấn nút “Chọn” trên video bạn muốn ghép</span>
        </button>}
      </section>
      {checked && <p className={`study-feedback ${correct ? "correct" : ""}`} role="status">{correct ? "Chính xác! Bạn đã ghép đúng ký hiệu." : "Chưa đúng. Hãy xem lại các video rồi thử lại."}</p>}
    </section>
    <section className="study-panel" id="study-choices" tabIndex={-1}>
      <div className="study-practice-heading"><h2>Chọn hoặc kéo video ký hiệu đúng</h2><span>{question.choices.length} lựa chọn</span></div>
      <div className="study-choices">{question.choices.map((choice, position) => <article key={`${index}-${choice.id}`} className={`study-choice ${choice.id === selected ? "active" : ""}`}>
        <div className="study-choice-video"><span className="study-media-tag">Video {String.fromCharCode(65 + position)}</span><SignVideo src={choice.videoPath as string} poster={choice.posterPath} label={`Lựa chọn video ${String.fromCharCode(65 + position)}`} /></div>
        <div className="study-choice-footer"><button type="button" className="study-drag-handle" draggable={!checked} disabled={checked} onDragStart={(event) => { event.dataTransfer.setData("text/plain", choice.id); event.dataTransfer.effectAllowed = "copy"; }} aria-label={`Kéo video ${String.fromCharCode(65 + position)}`}><GripVertical size={18} />Kéo vào ô đáp án</button><button type="button" disabled={checked} aria-pressed={choice.id === selected} className="study-pill" onClick={() => select(choice.id)}>{choice.id === selected ? "Đã chọn" : "Chọn"}<span className="sr-only"> Video {String.fromCharCode(65 + position)}</span></button></div>
      </article>)}</div>
      <footer className="study-footer"><button type="button" className="study-button" onClick={back}><ArrowLeft size={18} />Về bài học</button>
        {!checked ? <button type="button" className="study-button primary" disabled={!selected} onClick={check}>Kiểm tra đáp án<Check size={18} /></button>
          : correct ? <button type="button" className="study-button primary" onClick={next}>{index + 1 === questions.length ? "Xem kết quả" : "Câu tiếp theo"}<ArrowRight size={18} /></button>
            : <button type="button" className="study-button primary" onClick={() => { setChecked(false); setSelected(""); }}>Thử lại<RotateCcw size={18} /></button>}
      </footer>
    </section>
  </>;
}
