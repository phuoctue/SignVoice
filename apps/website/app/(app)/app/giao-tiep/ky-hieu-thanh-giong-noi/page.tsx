"use client";

import { Camera, RefreshCw, Shield, SwitchCamera, Video, VideoOff, Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { AppHeaderContent } from "../../../../../components/app-shell";
import { Button, buttonVariants } from "../../../../../components/ui-app/button";
import type { CameraMode } from "./camera-stream";
import { useSignCamera } from "./use-sign-camera";
import "../giao-tiep.css";
import "./camera.css";

const connectionErrors = {
  offline: "Không thể kết nối dịch vụ AI của SignVoice. Hãy kiểm tra mạng rồi thử lại.",
  busy: "Dịch vụ AI đang bận. Hãy đợi một lát rồi thử lại.",
  timeout: "Dịch vụ AI phản hồi quá lâu. Hãy thử kết nối lại.",
} as const;
const modes: Record<CameraMode, string> = { words: "Từ", letters: "Chữ cái", digits: "Chữ số", all: "Tất cả" };

export default function SignToSpeechPage() {
  const camera = useSignCamera();
  const [sentence, setSentence] = useState<string[]>([]);
  const [speechError, setSpeechError] = useState("");
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const grant = useRef<HTMLButtonElement>(null);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const permission = camera.phase === "permission";
  const requesting = camera.phase === "requesting";
  const connected = camera.status === "ready";
  const label = camera.label;
  const aiError = camera.status && camera.status in connectionErrors
    ? connectionErrors[camera.status as keyof typeof connectionErrors] : undefined;
  const waiting = requesting ? "Đang chờ quyền camera…"
    : camera.status === "connecting" ? "Camera đã mở. Đang kết nối AI…"
      : camera.hands === 0 ? "Đưa một hoặc hai tay vào khung hình"
        : "Kết quả sẽ hiển thị ở đây…";
  const phrase = sentence.join(" ");
  const title = permission ? "Ký hiệu thành giọng nói" : "Nhận diện ký hiệu";

  const stopReading = useCallback(() => {
    if (!utterance.current) return;
    utterance.current = null;
    window.speechSynthesis.cancel();
  }, []);

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) stopReading(); };
    window.addEventListener("pagehide", stopReading);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", stopReading);
      document.removeEventListener("visibilitychange", onVisibility);
      stopReading();
    };
  }, [stopReading]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (permission) grant.current?.focus();
    else workspaceHeading.current?.focus();
  }, [permission]);

  function speak(text: string) {
    setSpeechError("");
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      setSpeechError("Trình duyệt này chưa hỗ trợ đọc thành tiếng.");
      return;
    }
    stopReading();
    const reading = new SpeechSynthesisUtterance(text);
    reading.lang = "vi-VN";
    const voice = window.speechSynthesis.getVoices().find(({ lang, localService }) => localService && /^vi(?:-|$)/i.test(lang));
    if (voice) reading.voice = voice;
    reading.onend = () => { if (utterance.current === reading) utterance.current = null; };
    reading.onerror = () => {
      if (utterance.current !== reading) return;
      utterance.current = null;
      setSpeechError("Không phát được giọng đọc. Hãy kiểm tra âm lượng và cài đặt giọng tiếng Việt của thiết bị.");
    };
    utterance.current = reading;
    window.speechSynthesis.speak(reading);
  }

  return (
    <div className={permission ? "comm-perm-page camera-page" : "camera-page camera-live"} data-testid="sign-to-speech-page">
      <AppHeaderContent title={title} />
      <p className="sr-only" role="status" aria-atomic="true">
        {requesting ? waiting : camera.label ? `Nhận diện thành công. ${camera.label}` : !permission && !aiError ? waiting : ""}
      </p>
      {permission ? (
        <div className="comm-perm-wrap">
          <div className="comm-orb comm-orb-blue" aria-hidden="true">
            <span className="comm-orb-ring comm-orb-ring-outer" />
            <span className="comm-orb-ring comm-orb-ring-mid" />
            <span className="comm-orb-core"><Video size={34} /></span>
          </div>
          <h2 className="comm-perm-title">Cho phép sử dụng camera</h2>
          <p className="comm-perm-desc">
            Khi bạn bật camera, toàn bộ khung hình được gửi tới dịch vụ AI của SignVoice để nhận diện ký hiệu.
            Theo cấu hình mặc định, SignVoice không lưu khung hình và không gửi chúng tới dịch vụ bên ngoài.
          </p>
          <div className="comm-perm-notice comm-perm-notice-blue">
            <Shield size={19} className="shrink-0" aria-hidden="true" />
            <span>Chọn Cho phép khi trình duyệt hỏi. Bạn có thể đổi quyền truy cập trong cài đặt trình duyệt bất cứ lúc nào.</span>
          </div>
          {camera.problem && <div className="camera-error" role="alert">
            <strong>Chưa mở được camera</strong><p>{camera.problem}</p>
          </div>}
          {camera.status === "expired" && <div className="camera-error" role="alert">
            <strong>Phiên đã hết hạn</strong><p>Hãy đăng nhập lại để dùng camera.</p>
          </div>}
          <div className="comm-perm-actions">
            <button ref={grant} className={buttonVariants({ className: "camera-grant" })} type="button" disabled={camera.status === "expired"}
              onClick={() => { moveFocus.current = true; void camera.allow(); }}>
              <Video aria-hidden="true" /> Cho phép camera
            </button>
            <AppLink href="/app/giao-tiep" className="comm-perm-later">Để sau</AppLink>
          </div>
        </div>
      ) : (
        <>
          <h2 className="sr-only" ref={workspaceHeading} tabIndex={-1}>Nhận diện ký hiệu</h2>
          <div className="camera-toolbar">
            <label>Chế độ nhận diện
              <select value={camera.mode} onChange={(event) => camera.changeMode(event.currentTarget.value as CameraMode)} disabled={requesting}>
                {Object.entries(modes).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
            </label>
            {!requesting && <div className="camera-actions">
              {camera.canSwitch && <Button variant="outline" type="button" onClick={() => {
                moveFocus.current = true; stopReading(); camera.switchCamera();
              }}><SwitchCamera aria-hidden="true" />Đổi camera</Button>}
              <Button variant="outline" type="button" onClick={() => {
                moveFocus.current = true; stopReading(); camera.stop();
              }}><VideoOff aria-hidden="true" />Dừng camera</Button>
            </div>}
          </div>
          <div className="camera-preview" data-testid="camera-preview">
            {requesting ? <div className="camera-placeholder">
              <Camera size={34} aria-hidden="true" /><p>{waiting}</p>
            </div> : <video ref={camera.attachVideo} autoPlay muted playsInline aria-label="Xem trước camera" className={camera.mirrored ? "camera-mirrored" : undefined} />}
          </div>
          <section className="camera-result" aria-labelledby="camera-result-heading">
            <h3 id="camera-result-heading">Kết quả nhận diện</h3>
            {camera.label ? <p className="camera-word" data-testid="camera-result">{camera.label}</p>
              : !aiError && <p className="camera-waiting">{waiting}</p>}
            {connected && camera.hands !== 0 && !camera.label && <p>Giữ mặt và cả hai tay trong khung hình, đủ sáng.</p>}
            {aiError && <div className="camera-error" role="alert"><strong>Chưa kết nối AI</strong><p>{aiError}</p></div>}
            <div className="camera-actions">
              {label && <>
                <Button type="button" onClick={() => setSentence((words) => [...words, label])}>Thêm vào câu</Button>
                <Button type="button" variant="outline" onClick={() => speak(label)}>
                  <Volume2 aria-hidden="true" />Đọc tiếng Việt
                </Button>
              </>}
              {(camera.label || aiError || (connected && camera.hands === 0)) && <Button type="button" variant="outline" onClick={camera.retry}>
                <RefreshCw aria-hidden="true" />Thử lại
              </Button>}
              {requesting && <AppLink href="/app/giao-tiep" className="comm-perm-later">Để sau</AppLink>}
            </div>
          </section>
          <details className="camera-help">
            <summary>Hướng dẫn nhận diện</summary>
            <p>Giữ mặt và cả hai tay trong khung hình, đủ sáng. Thực hiện trọn ký hiệu rồi nghỉ nhẹ trước khi làm ký hiệu tiếp theo.</p>
          </details>
        </>
      )}
      {phrase && camera.status !== "expired" && <section className="camera-result" aria-labelledby="camera-sentence-heading">
        <h3 id="camera-sentence-heading">Câu của bạn</h3>
        <p role="status" aria-atomic="true">{phrase}</p>
        <div className="camera-actions">
          <Button type="button" variant="outline" onClick={() => speak(phrase)}><Volume2 aria-hidden="true" />Đọc câu</Button>
          <Button type="button" variant="ghost" onClick={() => { stopReading(); setSentence([]); }}>Xóa câu</Button>
        </div>
      </section>}
      {speechError && <p className="camera-error" role="alert">{speechError}</p>}
    </div>
  );
}
