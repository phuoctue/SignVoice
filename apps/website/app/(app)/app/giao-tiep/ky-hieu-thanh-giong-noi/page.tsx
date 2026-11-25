"use client";

import {
  BookmarkCheck, ChevronDown, LoaderCircle, Plus, RefreshCw, Shield, SlidersHorizontal, SwitchCamera, Trash2, Video, VideoOff, Volume2, Waypoints, X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { signToSpeechPath } from "../../../../../lib/app-routes";
import { CommunicateHeader } from "../communicate-header";
import { useSaveConversation } from "../use-save-conversation";
import type { CameraMode } from "./camera-stream";
import { useSignCamera } from "./use-sign-camera";
import "./camera.css";

const connectionErrors = {
  offline: "Không thể kết nối dịch vụ AI của SignVoice. Hãy kiểm tra mạng rồi thử lại.",
  busy: "Dịch vụ AI đang bận. Hãy đợi một lát rồi thử lại.",
  timeout: "Dịch vụ AI phản hồi quá lâu. Hãy thử kết nối lại.",
} as const;
const modes = Object.entries({
  words: "Từ/cụm từ", letters: "Chữ cái", digits: "Chữ số", all: "Tất cả",
} satisfies Record<CameraMode, string>) as [CameraMode, string][];

const addedHint = "Đã thêm. Hạ tay hoặc đổi sang ký hiệu kế tiếp.";
const noHands = "Đưa một hoặc hai tay vào khung hình";
const skeletonKey = "signvoice-camera-skeleton";
const startKey = "signvoice-camera-start";
const startAge = 15_000;

function readSkeleton() {
  try {
    return window.localStorage.getItem(skeletonKey) !== "off";
  } catch {
    return true;
  }
}

/** Whether the press that opened this document asked for the camera. It counts once. */
function takeStartPress() {
  try {
    const pressed = Number(window.sessionStorage.getItem(startKey));
    window.sessionStorage.removeItem(startKey);
    return window.location.pathname === signToSpeechPath && Date.now() - pressed < startAge;
  } catch {
    return false;
  }
}

export default function SignToSpeechPage() {
  // Only drawn after a click, so the server value cannot cause a hydration mismatch.
  const [skeleton, setSkeleton] = useState(() => typeof window === "undefined" || readSkeleton());
  const [openCv, setOpenCv] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const camera = useSignCamera(skeleton);
  const [words, setWords] = useState<string[]>([]);
  const sentence = camera.status === "expired" ? [] : words;
  const [speechError, setSpeechError] = useState("");
  const conversation = useSaveConversation("SIGN_TO_SPEECH");
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const grant = useRef<HTMLButtonElement>(null);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const intro = camera.phase === "permission";
  const requesting = camera.phase === "requesting";
  const live = camera.phase === "preview";
  const { label, resting, status } = camera;
  const lost = status === "ready" && camera.hands === 0 && !label && !resting;
  const error = status && status in connectionErrors ? connectionErrors[status as keyof typeof connectionErrors] : undefined;
  const waiting = requesting ? "Đang chờ quyền camera…"
    : status === "connecting" ? "Camera đã mở. Đang kết nối AI…" : resting ? addedHint : "Đang nhận diện ký hiệu…";
  const pill = label ? "Nhận diện thành công" : error ? "Cần thử lại" : lost ? "Không thấy tay"
    : status === "connecting" ? "Đang kết nối AI" : camera.quality;
  const tone = label ? "success" : error ? "error" : lost ? "unclear" : undefined;
  const phrase = sentence.join(" ");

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
    if (intro) grant.current?.focus();
    else workspaceHeading.current?.focus();
  }, [intro]);

  const allow = useRef(camera.allow);
  allow.current = camera.allow;
  useEffect(() => { if (takeStartPress()) void allow.current(); }, []);

  function start() {
    moveFocus.current = true;
    if (window.location.pathname === signToSpeechPath) {
      void camera.allow();
      return;
    }
    // Only the camera document may use the camera, so the plain route hands the press over to it.
    try {
      window.sessionStorage.setItem(startKey, String(Date.now()));
    } catch { /* The button there starts the camera. */ }
    window.location.assign(signToSpeechPath);
  }

  function toggleSkeleton() {
    setSkeleton(!skeleton);
    try {
      window.localStorage.setItem(skeletonKey, skeleton ? "off" : "on");
    } catch { /* The choice lasts for this visit. */ }
  }

  function changeSentence(next: string[]) {
    stopReading();
    conversation.forget();
    setWords(next);
  }

  const speak = useCallback((text: string) => {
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
  }, [stopReading]);

  useEffect(() => {
    if (label && autoSpeak) speak(label);
  }, [autoSpeak, label, speak]);

  return (
    <div className="comm-page camera-page" data-testid="sign-to-speech-page">
      <CommunicateHeader mode="camera" />
      <p className="sr-only" role="status" aria-atomic="true">
        {requesting ? waiting : label ? `Nhận diện thành công. ${label}` : live && !error ? (lost ? noHands : waiting) : ""}
      </p>
      <div className="comm-grid comm-grid-camera">
        <section className="comm-card camera-card" aria-labelledby="camera-heading">
          <h2 id="camera-heading" className="sr-only" ref={workspaceHeading} tabIndex={-1}>Nhận diện ký hiệu</h2>
          <div className="camera-preview" data-testid="camera-preview">
            {live ? <>
              <video ref={camera.attachVideo} autoPlay muted playsInline disablePictureInPicture disableRemotePlayback aria-label="Xem trước camera"
                className={camera.mirrored ? "camera-mirrored" : undefined} />
              {openCv && <canvas ref={camera.openCvCanvas} className={camera.mirrored ? "camera-mirrored" : undefined} />}
              <canvas ref={camera.overlay} data-testid="camera-overlay" className={camera.mirrored ? "camera-mirrored" : undefined} />
            </> : <div className="camera-guide">
              <span className="camera-guide-icon">
                {requesting ? <LoaderCircle size={30} aria-hidden="true" /> : <Video size={30} aria-hidden="true" />}
              </span>
              <strong>{requesting ? waiting : "Cho phép sử dụng camera"}</strong>
              <p>Đặt bàn tay và phần thân trên vào giữa khung hình để bắt đầu nhận diện.</p>
            </div>}
            <div className="camera-frame" aria-hidden="true" />
            {live && pill && <span className="camera-pill" data-tone={tone} aria-hidden="true">{pill}</span>}
            {live && <div className="camera-tools">
              <button type="button" aria-label="Hiện khung xương" title={skeleton ? "Ẩn khung xương bàn tay" : "Hiện khung xương bàn tay"}
                aria-pressed={skeleton} onClick={toggleSkeleton}><Waypoints aria-hidden="true" /></button>
              {camera.canSwitch && <button type="button" aria-label="Đổi camera" title="Đổi camera" onClick={() => {
                moveFocus.current = true; stopReading(); camera.switchCamera();
              }}><SwitchCamera aria-hidden="true" /></button>}
            </div>}
            {camera.preparingOverlay && <p className="camera-preparing"><LoaderCircle aria-hidden="true" />Đang khởi tạo bộ dò tay…</p>}
          </div>

          <div className="camera-controls">
            {status === "expired" && <div className="comm-alert" role="alert">
              <strong>Phiên đã hết hạn</strong><p>Hãy đăng nhập lại để dùng camera.</p>
            </div>}
            {camera.problem && <div className="comm-alert" role="alert">
              <strong>Chưa mở được camera</strong><p>{camera.problem}</p>
            </div>}
            <div className="camera-actions">
              {live ? <>
                <button type="button" className="comm-btn comm-btn-primary" disabled={status === "connecting"} onClick={camera.retry}>
                  <RefreshCw size={16} aria-hidden="true" />Thử lại
                </button>
                <button type="button" className="comm-btn comm-btn-outline" onClick={() => {
                  moveFocus.current = true; stopReading(); camera.stop();
                }}><VideoOff size={16} aria-hidden="true" />Dừng camera</button>
              </> : <button ref={grant} type="button" className="comm-btn comm-btn-primary" disabled={requesting || status === "expired"} onClick={start}>
                <Video size={16} aria-hidden="true" />Cho phép camera
              </button>}
            </div>
            <fieldset className="camera-modes">
              <legend>Chế độ nhận diện</legend>
              <div className="camera-modes-track">
                {modes.map(([value, name]) => <label key={value}>
                  <input type="radio" name="camera-mode" value={value} checked={camera.mode === value} onChange={() => camera.changeMode(value)} />
                  <span>{name}</span>
                </label>)}
              </div>
            </fieldset>
            <div className="comm-privacy">
              <p className="comm-note">
                <Shield size={15} aria-hidden="true" />
                <span>
                  Gửi tới dịch vụ AI của SignVoice, không lưu.{" "}
                  <button
                    type="button"
                    className="comm-note-more"
                    aria-expanded={showPrivacy}
                    aria-controls="camera-privacy-detail"
                    onClick={() => setShowPrivacy((open) => !open)}
                  >
                    {showPrivacy ? "Thu gọn" : "Tìm hiểu thêm"}
                  </button>
                </span>
              </p>
              {showPrivacy && (
                <p id="camera-privacy-detail" className="comm-note-detail">
                  Khi bạn bật camera, toàn bộ khung hình được gửi tới dịch vụ AI của SignVoice để nhận diện ký hiệu.
                  Theo cấu hình mặc định, SignVoice không lưu khung hình và không gửi chúng tới dịch vụ bên ngoài.
                </p>
              )}
            </div>
            <details className="comm-details" open={Boolean(camera.problem) || undefined}>
              <summary>
                <span className="comm-details-label">
                  <SlidersHorizontal size={16} aria-hidden="true" />
                  <span>Hướng dẫn và cài đặt nhận diện</span>
                </span>
                <ChevronDown size={18} className="comm-details-chevron" aria-hidden="true" />
              </summary>
              <div className="comm-details-body">
                <label className="camera-switch"><span>Tự đọc kết quả</span>
                  <input type="checkbox" checked={autoSpeak} onChange={(event) => setAutoSpeak(event.currentTarget.checked)} /></label>
                <label className="camera-switch">
                  <span>Hiện phân tích OpenCV<small>OpenCV vẫn xử lý chuyển động khi ẩn lớp vẽ.</small></span>
                  <input type="checkbox" checked={openCv} onChange={(event) => setOpenCv(event.currentTarget.checked)} />
                </label>
                <p>Giữ mặt và cả hai tay trong khung hình, đủ sáng. Thực hiện trọn ký hiệu rồi nghỉ nhẹ.
                  Kết quả chỉ xuất hiện khi vượt qua các bước kiểm tra; điểm model không phải độ chính xác đã kiểm định.</p>
                <p className="camera-legend">Khung xương: <span data-side="left">tay trái</span><span data-side="right">tay phải</span></p>
                <strong>Nếu camera bị chặn</strong>
                <ol>
                  <li>Mở SignVoice bằng HTTPS.</li>
                  <li>Bấm Cho phép camera, rồi chọn Cho phép trong thông báo của trình duyệt.</li>
                  <li>Nếu từng chọn Chặn: mở biểu tượng bên trái thanh địa chỉ → Cài đặt trang web → Camera → Cho phép, rồi tải lại trang.</li>
                  <li>Kiểm tra quyền camera trong cài đặt của hệ điều hành nếu thiết bị vẫn bị chặn.</li>
                </ol>
              </div>
            </details>
          </div>
        </section>

        <section className="comm-card camera-result-card" aria-labelledby="camera-result-heading">
          <div className="comm-card-head">
            <h2 id="camera-result-heading">Kết quả &amp; Tạo câu</h2>
            <span className="comm-badge comm-desktop-only" data-mode="camera">Ký hiệu → Giọng nói</span>
          </div>

          <div className="camera-result" data-tone={tone}>
            <div className="camera-result-main">
              <div className="camera-result-head">
                <span>Ký hiệu vừa nhận diện</span>
                <span aria-hidden="true">·</span>
                <span>{label ? "Đã nhận diện" : error ? "Chưa kết nối AI" : lost ? "Chưa nhận diện rõ" : "Chờ kết quả"}</span>
              </div>
              <p className="camera-word" data-testid={label ? "camera-result" : undefined}>{label ?? "—"}</p>
              {error ? <p className="camera-result-hint" role="alert">{error}</p> : !label && live && <p className="camera-result-hint">{lost ? noHands : waiting}</p>}
              {error && <AppLink href="/app/tu-dien">Mở từ điển</AppLink>}
            </div>
            <div className="camera-result-actions">
              <button type="button" className="comm-btn comm-btn-primary" aria-disabled={!label} onClick={() => {
                if (!label) return;
                changeSentence([...sentence, label]);
                camera.next();
              }}>
                <Plus size={16} aria-hidden="true" />Thêm vào câu
              </button>
              {label && <button type="button" className="comm-icon-btn" aria-label="Đọc tiếng Việt" title="Đọc tiếng Việt" onClick={() => speak(label)}>
                <Volume2 size={18} aria-hidden="true" />
              </button>}
            </div>
          </div>

          <div className="camera-sentence">
            <div className="camera-sentence-head">
              <h3>Câu đang ghép ({sentence.length} cụm)</h3>
              {sentence.length > 0 && <button type="button" className="comm-text-danger" onClick={() => changeSentence([])}>
                <Trash2 size={14} aria-hidden="true" />Xóa câu
              </button>}
            </div>
            <div className="camera-chips">
              {sentence.length === 0 ? <p>Chưa có từ nào. Nhấn “Thêm vào câu” để ghép câu hoàn chỉnh.</p>
                : sentence.map((word, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: The same word may repeat, so its position identifies it.
                  <button key={`${index}:${word}`} type="button" title="Nhấn để xóa cụm này" onClick={() => changeSentence(sentence.filter((_, at) => at !== index))}>
                    {word}<X size={14} aria-hidden="true" /><span className="sr-only">, xóa khỏi câu</span>
                  </button>
                ))}
            </div>
            <p className="sr-only" role="status" aria-atomic="true">{phrase && `Câu đang ghép: ${phrase}`}</p>
          </div>

          {conversation.savedId && <div className="comm-saved-banner" role="status" data-testid="communicate-saved-banner">
            <span>Đã lưu câu vào lịch sử hội thoại.</span>
            <AppLink href={`/app/hoi-thoai/${conversation.savedId}`}>Xem chi tiết hội thoại →</AppLink>
          </div>}
          {speechError && <p className="comm-alert" role="alert">{speechError}</p>}

          <div className="camera-result-footer">
            <button type="button" className="comm-btn comm-btn-primary" disabled={!phrase} onClick={() => speak(phrase)}>
              <Volume2 size={17} aria-hidden="true" />Phát giọng nói
            </button>
            <button type="button" className="comm-btn comm-btn-outline" disabled={!phrase || conversation.saving} data-testid="communicate-save-history"
              onClick={() => void conversation.save(phrase)}>
              <BookmarkCheck size={17} aria-hidden="true" />{conversation.saving ? "Đang lưu…" : "Lưu hội thoại"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
