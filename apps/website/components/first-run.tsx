"use client";

import { useEffect, useRef, useState } from "react";
import { record } from "../lib/auth-session";
import { finishOnboarding } from "../lib/first-run";
import { useAppAccount } from "./app-session-guard";
import { Button } from "./ui-app/button";
import "./first-run.css";

const titles = ["Chọn mục tiêu mỗi ngày", "Làm quen với camera", "Lộ trình học của bạn"];
const goals = [[3, 5], [5, 10], [10, 20]];

export function FirstRun({ close }: { close: () => void }) {
  const { id, request } = useAppAccount();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const alive = useRef(true);
  const action = useRef<AbortController | null>(null);
  const cameraPending = useRef(false);
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState(1);
  const [saving, setSaving] = useState(false);
  const [camera, setCamera] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    alive.current = true;
    const previous = document.activeElement;
    dialog.current?.showModal();
    return () => {
      alive.current = false;
      action.current?.abort();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  useEffect(() => { if (heading.current?.textContent === titles[step]) heading.current.focus(); }, [step]);

  function finish() {
    try {
      if (id) finishOnboarding(window.localStorage, id);
    } catch { /* Closing stays possible when storage is blocked; settings can retry later. */ }
    alive.current = false;
    action.current?.abort();
    close();
  }

  async function saveGoal() {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setSaving(true);
    setError("");
    try {
      const [newWords, reviewWords] = goals[goal];
      await request("/api/v1/learning/goals", record, { method: "PATCH", body: { newWords, reviewWords }, signal: controller.signal });
      if (alive.current && !controller.signal.aborted) setStep(1);
    } catch {
      if (alive.current) setError("Chưa lưu được mục tiêu. Hãy thử lại hoặc bỏ qua bước này.");
    } finally {
      action.current = null;
      if (alive.current) setSaving(false);
    }
  }

  async function allowCamera() {
    if (cameraPending.current) return;
    cameraPending.current = true;
    setCamera("Đang chờ quyền camera…");
    try {
      // Permission only: stop every track immediately, including a late grant after skip.
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      for (const track of stream.getTracks()) track.stop();
      if (alive.current) setCamera("Camera đã sẵn sàng. Camera chỉ mở lại khi bạn bắt đầu luyện tập.");
    } catch {
      if (alive.current) setCamera("Chưa mở được camera. Bạn vẫn có thể xem video mẫu và luyện tập không dùng camera.");
    } finally { cameraPending.current = false; }
  }

  return <dialog ref={dialog} className="first-run" aria-labelledby="first-run-title" onCancel={(event) => { event.preventDefault(); finish(); }}>
    <div className="first-run-head"><p>Bắt đầu cùng SignVoice · Bước {step + 1}/3</p><Button variant="ghost" onClick={finish}>Bỏ qua hướng dẫn</Button></div>
    <h2 id="first-run-title" ref={heading} tabIndex={-1}>{titles[step]}</h2>
    <div className="first-run-body">
      {step === 0 && <>
        <p>Một chút mỗi ngày. Bạn có thể đổi mục tiêu trong Tiến độ học tập.</p>
        <fieldset disabled={saving}><legend>Số từ mỗi ngày</legend>
          {goals.map(([fresh, review], index) => <label key={fresh}><input type="radio" name="first-run-goal" checked={goal === index} onChange={() => setGoal(index)} />{fresh} từ mới · {review} từ ôn</label>)}
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </>}
      {step === 1 && <>
        <p>Camera giúp bạn đối chiếu động tác với video mẫu khi luyện tập.</p>
        <p>Trong luyện tập bài học, hình ảnh được xử lý trên thiết bị để nhận diện các điểm chuyển động. Video camera không được tải lên; kết quả luyện tập được gửi để lưu tiến độ.</p>
        <p>Bạn có thể bỏ qua và xem video mẫu. Chỉ yêu cầu quyền khi bạn chọn bên dưới.</p>
        <Button variant="outline" onClick={() => void allowCamera()}>Cho phép camera</Button>
        <p role="status" className="first-run-camera-status">{camera}</p>
      </>}
      {step === 2 && <ol className="first-run-tour">
        <li><strong>Bài học → Luyện tập</strong><p>Chọn chủ đề, xem video mẫu rồi thử nhớ ký hiệu.</p></li>
        <li><strong>Camera</strong><p>Khi sẵn sàng, bật camera trong bài luyện tập để đối chiếu động tác.</p></li>
        <li><strong>Ôn tập</strong><p>Trở lại mỗi ngày để ôn những từ đã học và theo dõi tiến độ.</p></li>
      </ol>}
    </div>
    <div className="first-run-actions">
      {step > 0 && <Button variant="outline" onClick={() => { setStep(step - 1); setError(""); }}>Quay lại</Button>}
      {step === 0 && <Button variant="ghost" onClick={() => { action.current?.abort(); setStep(1); }}>Bỏ qua bước này</Button>}
      <Button disabled={step === 0 && saving} onClick={() => step === 0 ? void saveGoal() : step === 1 ? setStep(2) : finish()}>{step === 0 ? saving ? "Đang lưu…" : "Lưu và tiếp tục" : step === 1 ? "Tiếp tục" : "Bắt đầu học"}</Button>
    </div>
  </dialog>;
}
