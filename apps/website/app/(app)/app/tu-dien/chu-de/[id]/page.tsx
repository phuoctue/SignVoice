"use client";

import { Eye, History, Play } from "lucide-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../../components/app-link";
import { useAppAccount } from "../../../../../../components/app-session-guard";
import { Button } from "../../../../../../components/ui-app/button";
import { MaterialIcon } from "../../../../../../components/ui-app/material-icon";
import { learningHistoryHref, topicHref } from "../../../../../../lib/app-routes";
import { record } from "../../../../../../lib/auth-session";
import { notify } from "../../../../../../lib/notify";
import { LearningError, LearningPager, LearningRefresh, ProgressSummary } from "../../learn-controls";
import { decodeTopic, type Stage, stageLabels } from "../../learn-data";
import { LearningPhoto, WordPreview } from "../../learn-preview";
import { type LibraryEntry, isObjectId } from "../../library";
import { useLearningPage } from "../../use-learning-page";

function Topic({ id, study }: { id: string; study: boolean }) {
  const { request } = useAppAccount();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [stage, setStage] = useState<Stage>(study ? "LEARNING" : "ALL");
  const [preview, setPreview] = useState<LibraryEntry>();
  const [saving, setSaving] = useState("");
  const [writeError, setWriteError] = useState("");
  const active = useRef<AbortController>(null);
  const { data, busy, failed, reload } = useLearningPage(`/api/v1/learning/topics/${id}?page=${page}&stage=${stage}`, decodeTopic);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => { if (data && page > data.pages) setPage(data.pages); }, [data, page]);

  function filter(next: Stage) {
    setStage(next);
    setPage(1);
  }

  async function write(key: string, message: string, action: (signal: AbortSignal) => Promise<void>) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setSaving(key);
    setWriteError("");
    try {
      await action(controller.signal);
    } catch {
      if (!controller.signal.aborted) {
        setWriteError(message);
        notify.error(message);
      }
    } finally {
      if (!controller.signal.aborted) {
        active.current = null;
        setSaving("");
      }
    }
  }

  function start() {
    void write("start", "Chưa bắt đầu được chủ đề. Hãy thử lại.", async (signal) => {
      if (!data?.enrolled) {
        await request(`/api/v1/learning/topics/${id}/start`, record, { method: "POST", signal });
      }
      if (!signal.aborted) {
        if (study) reload();
        else router.push(topicHref(id, true));
      }
    });
  }

  function rate(wordId: string, next: "REMEMBERED" | "REVIEW") {
    void write(wordId + next, "Chưa lưu được đánh giá. Hãy kiểm tra mạng và thử lại.", async (signal) => {
      await request(`/api/v1/learning/words/${wordId}/progress`, record, { method: "PATCH", body: { stage: next }, signal });
      if (!signal.aborted) {
        notify.success(`Đã lưu: ${stageLabels[next]}`);
        reload();
      }
    });
  }

  function quiz() {
    void write("quiz", "Chưa mở được bài ôn tập. Hãy thử lại.", async (signal) => {
      const result = await request(`/api/v1/learning/topics/${id}/quiz`, record, { method: "POST", body: { format: "VIDEO_RECALL" }, signal });
      if (!isObjectId(result._id)) throw new Error("Mã bài ôn tập không hợp lệ.");
      if (!signal.aborted) window.location.assign(`/legacy-web#/learn/quiz/${result._id}`);
    });
  }

  const enrolled = data?.enrolled === true;
  const isStudy = study && enrolled;
  const disabled = busy || !!saving;
  return <div className="app-learning-hub learn-topic" data-testid="learn-topic">
    <LearningRefresh title={data?.name ?? "Chủ đề ký hiệu"} refresh={reload} busy={disabled} />
    {busy && <div className="lib-progress" role="progressbar" aria-label="Đang tải chủ đề" />}
    {failed && <LearningError message="Chưa tải được chủ đề. Hãy thử lại." retry={reload} />}
    {writeError && <p className="hub-error" role="alert">{writeError}</p>}
    {data && <>
      {isStudy ? <h2 className="learn-topic-list"><MaterialIcon name="school_outlined" className="size-6" />Danh sách học · {data.total} từ</h2>
        : <div className="learn-topic-intro">
        {!!data.items.length && <LearningPhoto src={data.items[0].posterPath} word={data.name} cover />}
        <h2>{data.name}</h2>
        <p>{data.summary.total} từ · {data.learners} người đã tham gia</p>
        <p>Xem ảnh và video, tự thực hành, rồi chọn mức độ ghi nhớ. Học chậm và đều theo nhịp của bạn.</p>
        <Button className="learn-action" disabled={disabled || data.summary.total === 0} onClick={start}>
          <Play aria-hidden="true" />{saving === "start" ? "Đang mở…" : enrolled ? "Tiếp tục học" : "Bắt đầu học"}
        </Button>
      </div>}
      {enrolled && <>
        <ProgressSummary summary={data.summary} />
        <fieldset className="learn-filters" disabled={disabled}>
          <legend className="sr-only">Lọc theo trạng thái ghi nhớ</legend>
          {(Object.keys(stageLabels) as Stage[]).map((item) =>
            <Button key={item} variant="outline" className="lib-chip" aria-pressed={stage === item} onClick={() => filter(item)}>
              {stage === item && <MaterialIcon name="task_alt" className="size-4" />}{stageLabels[item]}
            </Button>,
          )}
        </fieldset>
      </>}
      {!busy && data.items.length === 0 && <div className="lib-empty" role="status">
        <MaterialIcon name="check_circle_rounded" className="size-[58px]" />
        <h2>Không còn từ trong mục này</h2><p>Chọn bộ lọc khác để tiếp tục học hoặc ôn tập.</p>
      </div>}
      {enrolled && stage === "REVIEW" && !!data.items.length && <div className="learn-topic-quiz">
        <p className="hub-error">Xem ký hiệu, tự nhập nghĩa bạn nhớ rồi đối chiếu. Mỗi lượt tối đa 10 từ; có gợi ý khi cần.</p>
        <Button className="learn-action" disabled={disabled} onClick={quiz}>{saving === "quiz" ? "Đang mở…" : "Bắt đầu quiz ôn tập"}</Button>
      </div>}
      <div className="learn-word-grid">
        {data.items.map((word) => <article className="learn-word-card" key={word.id}>
          <button type="button" className="learn-word-heading" onClick={() => setPreview(word)}>
            <LearningPhoto src={word.posterPath} word={word.word} />
            <span><strong>{word.word}</strong><span className="learn-definition">{word.definition}</span>
              <small>{enrolled ? stageLabels[word.stage] : "Xem ảnh & video →"}</small></span>
          </button>
          <div className="learn-word-actions">
            <Button variant="ghost" className="hub-text-button" onClick={() => setPreview(word)}>
              <Eye aria-hidden="true" />Xem ký hiệu &amp; ví dụ
            </Button>
            {enrolled && <AppLink className="hub-text-button" href={learningHistoryHref(word.id)}>
              <History aria-hidden="true" />Lịch sử từ này
            </AppLink>}
          </div>
          {enrolled && word.stage === "LEARNING" && <>
            <p>Bạn nhớ từ này đến đâu?</p>
            <div className="learn-rating">
              {(["REMEMBERED", "REVIEW"] as const).map((next) => <Button
                key={next} variant="secondary" disabled={disabled} data-stage={next}
                aria-label={`${stageLabels[next]}: ${word.word}`}
                onClick={() => rate(word.id, next)}>
                <MaterialIcon name={next === "REMEMBERED" ? "check_circle_rounded" : "refresh"} className="size-5" />
                {saving === word.id + next ? "Đang lưu…" : stageLabels[next]}
              </Button>)}
            </div>
          </>}
        </article>)}
      </div>
      <LearningPager page={data.page} pages={data.pages} busy={disabled} change={setPage} />
      {!!data.items.length && <p className="hub-error learn-word-footnote">Học theo mẫu, tự nhớ nghĩa qua bài ôn tập và nhận gợi ý ôn từ AI sau khi hoàn tất.</p>}
      {isStudy && <AppLink href={topicHref(id)} className="hub-text-button learn-continue">Xem danh sách từ trong chủ đề</AppLink>}
    </>}
    <WordPreview word={preview} close={() => setPreview(undefined)} />
  </div>;
}

export default function TopicPage() {
  const params = useParams<{ id: string }>();
  const study = useSearchParams().get("study") === "1";
  if (!isObjectId(params.id) || params.id.length !== 24) {
    return <div className="lib-empty" role="alert"><h1>Không tìm thấy chủ đề</h1></div>;
  }
  const id = params.id.toLowerCase();
  return <Topic key={`${id}:${study}`} id={id} study={study} />;
}
