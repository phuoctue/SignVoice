"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { Button } from "../../../../components/ui-app/button";
import { ApiError } from "../../../../lib/app-session";
import { autoSaveEnabled, blobToBase64, countStatus, nextMissingWord, nextRecordingWord, recordingMimeType, recordingShortcut } from "../../../../lib/demo-recording";
import { CameraSession, LandmarkWorker } from "../../../../lib/sign-practice/capture/camera-session";
import type { LandmarkFrame } from "../../../../lib/sign-practice/types";
import "./quay-demo.css";

type Recent = { id: string; word: string; sizeBytes: number; durationMs: number; createdAt: string };
type Overview = { words: string[]; person: string; counts: Record<string, number>; configured: boolean; recent: Recent[] };
type Take = { blob: Blob; word: string; durationMs: number; frames: LandmarkFrame[]; started: number };
type View = "both" | "skeleton" | "camera";
const endpoint = "/api/v1/demo-recordings";
const autoSaveKey = "signvoice:demo-auto-save";
const oneTakeKey = "signvoice:demo-one-take";
const handEdges = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];

function drawSkeleton(canvas: HTMLCanvasElement, frame?: LandmarkFrame) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!frame) return;
  const valid = (p?: number[]) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]) && (p.length < 4 || p[3] > 0.4);
  const point = (p: number[]) => [p[0] * canvas.width, p[1] * canvas.height];
  const lines = (points: number[][], edges: number[][], color: string) => {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 4;
    for (const [a, b] of edges) {
      if (!valid(points[a]) || !valid(points[b])) continue;
      ctx.beginPath(); ctx.moveTo(...point(points[a]) as [number, number]); ctx.lineTo(...point(points[b]) as [number, number]); ctx.stroke();
    }
    for (const p of points) if (valid(p)) {
      ctx.beginPath(); ctx.arc(...point(p) as [number, number], 4, 0, Math.PI * 2); ctx.fill();
    }
  };
  lines(frame.pose.slice(0, 25), [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24]], "#e2e8f0");
  const nose = frame.pose[0], left = frame.pose[7], right = frame.pose[8];
  if (valid(nose)) {
    const radius = valid(left) && valid(right) ? Math.max(12, Math.hypot((left[0] - right[0]) * canvas.width, (left[1] - right[1]) * canvas.height) * 0.65) : 25;
    ctx.beginPath(); ctx.arc(...point(nose) as [number, number], radius, 0, Math.PI * 2); ctx.stroke();
  }
  frame.hands.forEach((hand, index) => { if (hand) lines(hand, handEdges, index === 0 ? "#22d3ee" : "#fb923c"); });
}

function Replay({ take, view }: { take: Take; view: View }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState("");
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    const objectUrl = URL.createObjectURL(take.blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [take]);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      if (video.current && canvas.current) {
        const time = take.started + video.current.currentTime * 1000;
        const frame = take.frames.findLast(item => item.timestampMs <= time);
        canvas.current.width = video.current.videoWidth || 1280;
        canvas.current.height = video.current.videoHeight || 720;
        drawSkeleton(canvas.current, frame);
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [take]);
  return <>
    <div className="demo-preview" data-view={view}>
      <video ref={video} src={url || undefined} autoPlay muted loop playsInline onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} aria-label={`Xem lại ký hiệu ${take.word}`} />
      <canvas ref={canvas} aria-hidden="true" tabIndex={-1} />
    </div>
    <Button variant="outline" onClick={() => { if (video.current?.paused) void video.current.play().catch(() => setPlaying(false)); else video.current?.pause(); }}>{playing ? "Tạm dừng xem lại" : "Phát bản quay"}</Button>{" "}
    <a className="hub-text-button" href={url || undefined} download={`${take.word}.${take.blob.type.startsWith("video/mp4") ? "mp4" : "webm"}`}>Tải bản quay về máy</a>
  </>;
}

function overview(value: unknown): Overview | undefined {
  const data = value as Overview | null;
  if (!data || typeof data.person !== "string" || !Array.isArray(data.words) || !data.words.every(word => typeof word === "string") || typeof data.configured !== "boolean" || !data.counts || !Array.isArray(data.recent)) return;
  return data;
}
function saved(value: unknown) {
  const data = value as { counts: Record<string, number> } | null;
  return data?.counts && typeof data.counts === "object" ? data : undefined;
}
function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.serverMessage || error.message : error instanceof Error ? error.message : "Có lỗi xảy ra. Vui lòng thử lại.";
}

function SampleVideos({ word, nextWord }: { word: string; nextWord?: string }) {
  const { requestBlob } = useAppAccount();
  const cache = useRef(new Map<string, Promise<Blob | null>>());
  const lifetime = useRef<AbortController | undefined>(undefined);
  const video = useRef<HTMLVideoElement>(null);
  const [result, setResult] = useState<{ word: string; blobs?: (Blob | null)[]; error?: string }>();
  const [index, setIndex] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [retry, setRetry] = useState(0);
  const [source, setSource] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    const entries = cache.current;
    return () => { controller.abort(); entries.clear(); };
  }, []);
  const sample = useCallback((target: string, n: number) => {
    const key = `${target}:${n}`, entries = cache.current;
    const existing = entries.get(key);
    if (existing) { entries.delete(key); entries.set(key, existing); return existing; }
    const pending = requestBlob(`${endpoint}/samples/${n}?word=${encodeURIComponent(target)}`, { signal: lifetime.current?.signal })
      .catch(error => {
        if (error instanceof ApiError && error.status === 404) return null;
        if (entries.get(key) === pending) entries.delete(key);
        throw error;
      });
    entries.set(key, pending);
    while (entries.size > 6) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
    return pending;
  }, [requestBlob]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry explicitly reruns failed sample reads.
  useEffect(() => {
    let current = true;
    setIndex(1);
    setResult(undefined);
    void Promise.all([1, 2, 3].map(n => sample(word, n))).then(blobs => {
      if (!current) return;
      setResult({ word, blobs });
      setIndex(Math.max(1, blobs.findIndex(blob => blob !== null) + 1));
      if (nextWord) void sample(nextWord, 1).catch(() => {});
    }).catch(error => { if (current) setResult({ word, error: errorMessage(error) }); });
    return () => { current = false; };
  }, [word, nextWord, sample, retry]);
  const loaded = result?.word === word ? result : undefined;
  const blob = loaded?.blobs?.[index - 1];
  useEffect(() => {
    if (!blob) { setSource(undefined); return; }
    const url = URL.createObjectURL(blob);
    setSource({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  const url = blob && source?.blob === blob ? source.url : undefined;
  useEffect(() => { if (url && video.current) video.current.playbackRate = speed; }, [speed, url]);
  return <section className="demo-panel demo-samples" aria-label={`Video mẫu: ${word}`}>
    <h2>Video mẫu</h2>
    <div className="demo-actions">
      {[1, 2, 3].map(n => <Button key={n} variant="outline" disabled={!loaded?.blobs?.[n - 1]} aria-pressed={index === n} onClick={() => setIndex(n)}>Mẫu {n}</Button>)}
      <label htmlFor="demo-speed">Tốc độ <select id="demo-speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}><option value={0.5}>0.5×</option><option value={1}>1×</option></select></label>
    </div>
    <div className="demo-sample-preview">
      {url ? <video ref={video} src={url} autoPlay muted loop playsInline controls controlsList="nodownload" disablePictureInPicture aria-label={`Video mẫu ${index}: ${word}`} onLoadedMetadata={event => { event.currentTarget.playbackRate = speed; }} />
        : <p role="status" aria-live="polite">{loaded?.error || (loaded?.blobs ? "Chưa có video mẫu cho từ này" : "Đang tải video mẫu…")}</p>}
    </div>
    {loaded?.error && <Button variant="outline" onClick={() => setRetry(n => n + 1)}>Thử tải lại mẫu</Button>}
    <p className="demo-sample-notice">Video mẫu từ dataset nghiên cứu, chỉ dùng nội bộ, không tải về/chia sẻ.</p>
  </section>;
}

export default function DemoPage() {
  const { permissions } = useAppAccount();
  if (!permissions.includes("demo:record")) return <div className="app-learning-hub"><h1>Quay demo</h1><p role="alert">Bạn chưa được cấp quyền Quay demo. Nhờ quản trị viên gán vai trò Quay demo.</p></div>;
  return <DemoRecording />;
}

function DemoRecording() {
  const { request } = useAppAccount();
  const [data, setData] = useState<Overview>();
  const [word, setWord] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("Đang tải danh sách…");
  const [failed, setFailed] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [seconds, setSeconds] = useState(3);
  const [view, setView] = useState<View>("both");
  const [advance, setAdvance] = useState(true);
  const [autoSave, setAutoSave] = useState(false);
  const [oneTake, setOneTake] = useState(false);
  const [take, setTake] = useState<Take>();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const wordBand = useRef<HTMLDivElement>(null);
  const camera = useRef<CameraSession | undefined>(undefined);
  const detector = useRef<LandmarkWorker | undefined>(undefined);
  const recorder = useRef<MediaRecorder | undefined>(undefined);
  const activeTake = useRef<Take | undefined>(undefined);
  const locked = useRef(false);
  const alive = useRef(false);
  const lifetime = useRef<AbortController | undefined>(undefined);

  const load = useCallback(async () => {
    const result = await request(endpoint, overview, { signal: lifetime.current?.signal });
    if (alive.current) { setData(result); setWord(current => current || result.words[0] || ""); }
    return result;
  }, [request]);
  useEffect(() => {
    alive.current = true;
    lifetime.current = new AbortController();
    try { setAutoSave(autoSaveEnabled(localStorage.getItem(autoSaveKey))); } catch { /* Storage is optional. */ }
    try { setOneTake(autoSaveEnabled(localStorage.getItem(oneTakeKey))); } catch { /* Storage is optional. */ }
    void load().then(() => { if (alive.current) setStatus("Chọn từ và mở camera để bắt đầu."); }).catch(error => {
      if (alive.current) { setFailed(true); setStatus(errorMessage(error)); }
    });
    return () => {
      alive.current = false;
      lifetime.current?.abort();
      if (recorder.current?.state === "recording") recorder.current.stop();
      camera.current?.dispose(); detector.current?.dispose();
    };
  }, [load]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Word/search changes replace the selected DOM chip.
  useEffect(() => {
    const band = wordBand.current;
    const chip = band?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!band || !chip) return;
    // Scroll only the word band, keeping both videos in the viewport.
    const top = chip.getBoundingClientRect().top - band.getBoundingClientRect().top + band.scrollTop;
    if (top < band.scrollTop) band.scrollTop = top;
    else if (top + chip.offsetHeight > band.scrollTop + band.clientHeight) band.scrollTop = top + chip.offsetHeight - band.clientHeight;
  }, [word, search]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (take || busy) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [take, busy]);

  const upload = useCallback(async (pending: Take) => {
    if (locked.current) return;
    locked.current = true; setUploading(true); setBusy(true); setFailed(false); setStatus("Đang lưu lên Google Drive…");
    try {
      if (pending.blob.size > 8 * 1024 * 1024) throw new Error("Video vượt quá 8 MB. Hãy tải về máy và quay lại ngắn hơn.");
      const result = await request(endpoint, saved, { method: "POST", signal: lifetime.current?.signal, body: {
        word: pending.word, mimeType: pending.blob.type.split(";")[0], durationMs: pending.durationMs, video: await blobToBase64(pending.blob),
      } });
      if (!alive.current) return;
      setData(current => current ? { ...current, counts: result.counts } : current);
      setTake(undefined); setStatus(`Đã lưu “${pending.word}” lên Google Drive.`);
      if (data && oneTake) setWord(nextRecordingWord(data.words, result.counts, pending.word) ?? pending.word);
      else if (advance && data && (result.counts[pending.word] ?? 0) >= 10) setWord(nextMissingWord(data.words, result.counts, pending.word) ?? pending.word);
      try { await load(); } catch { if (alive.current) setStatus("Đã lưu video. Chưa cập nhật được danh sách gần đây; tải lại trang để xem."); }
    } catch (error) {
      if (alive.current) { setFailed(true); setStatus(`${errorMessage(error)} Bản quay vẫn còn: thử lưu lại hoặc tải về máy trước khi rời trang.`); }
    } finally {
      locked.current = false;
      if (alive.current) { setUploading(false); setBusy(false); }
    }
  }, [request, advance, oneTake, data, load]);

  async function openCamera() {
    if (!video.current || opening || busy) return;
    setOpening(true); setFailed(false); setStatus("Đang mở camera và tải khung xương…");
    camera.current?.dispose(); detector.current?.dispose();
    const session = new CameraSession({ video: video.current, signal: lifetime.current?.signal, onState: state => {
      if (alive.current) setCameraReady(state === "ready" || state === "recording");
    } });
    camera.current = session;
    try {
      await session.open();
      const worker = new LandmarkWorker({ signal: session.signal });
      detector.current = worker;
      await worker.initialize();
      session.signal?.throwIfAborted();
      if (!alive.current) return;
      setStatus("Camera sẵn sàng. Nhấn Space hoặc bấm Quay.");
      void session.record(async (bitmap, timestamp) => {
        const frame = await worker.detect(bitmap, timestamp);
        if (canvas.current && video.current) {
          canvas.current.width = video.current.videoWidth;
          canvas.current.height = video.current.videoHeight;
          drawSkeleton(canvas.current, frame);
        }
        if (activeTake.current) activeTake.current.frames.push(frame);
        return false;
      }).catch(error => {
        if (alive.current && error?.name !== "AbortError") { setFailed(true); setStatus("Khung xương bị gián đoạn. Hãy mở lại camera."); }
      });
    } catch (error) {
      session.dispose(); detector.current?.dispose();
      if (alive.current) { setFailed(true); setStatus(`Không mở được camera/khung xương. Kiểm tra quyền camera và thử lại. ${errorMessage(error)}`); }
    } finally { if (alive.current) setOpening(false); }
  }

  const record = useCallback(async () => {
    if (locked.current || take || !cameraReady || opening || !data?.configured || !word) return;
    const session = camera.current, signal = session?.signal;
    if (!signal || signal.aborted) return;
    locked.current = true; setBusy(true); setFailed(false);
    try {
      const mimeType = typeof MediaRecorder !== "undefined" ? recordingMimeType(type => MediaRecorder.isTypeSupported(type)) : null;
      if (!mimeType) throw new Error("Trình duyệt không hỗ trợ quay WebM/MP4. Hãy thử Chrome hoặc Edge.");
      for (let n = 3; n > 0; n--) {
        signal.throwIfAborted(); setCountdown(n); setStatus(`Chuẩn bị: ${n}`);
        await new Promise<void>(resolve => setTimeout(resolve, 1000));
      }
      signal.throwIfAborted(); setCountdown(0);
      const stream = video.current?.srcObject;
      if (!(stream instanceof MediaStream)) throw new Error("Camera chưa sẵn sàng.");
      const media = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_500_000 });
      recorder.current = media;
      const pending: Take = { blob: new Blob(), word, durationMs: seconds * 1000, frames: [], started: performance.now() };
      activeTake.current = pending;
      const chunks: Blob[] = [];
      await new Promise<void>((resolve, reject) => {
        let recordingError = false;
        let timer: ReturnType<typeof setTimeout>;
        const stop = () => { if (media.state !== "inactive") media.stop(); };
        media.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        media.onerror = () => { recordingError = true; };
        media.onstop = () => {
          clearTimeout(timer); signal.removeEventListener("abort", stop);
          pending.blob = new Blob(chunks, { type: media.mimeType || mimeType });
          pending.durationMs = Math.round(performance.now() - pending.started);
          if (alive.current && pending.blob.size) setTake(pending);
          if (recordingError || signal.aborted) reject(new Error("Quay bị gián đoạn. Nếu có bản quay, hãy tải về máy hoặc quay lại."));
          else if (!pending.blob.size) reject(new Error("Không nhận được video. Hãy quay lại."));
          else resolve();
        };
        media.start(); signal.addEventListener("abort", stop, { once: true });
        timer = setTimeout(stop, seconds * 1000);
        setStatus(`Đang quay “${word}” trong ${seconds} giây…`);
      });
      activeTake.current = undefined;
      locked.current = false;
      if (alive.current) {
        setStatus("Xem lại bản quay rồi bấm Lưu lên Google Drive (Enter), hoặc Quay lại (R).");
        if (autoSave) await upload(pending);
      }
    } catch (error) {
      if (alive.current) { setFailed(true); setStatus(errorMessage(error)); }
    } finally {
      activeTake.current = undefined; locked.current = false;
      if (alive.current) { setBusy(false); setCountdown(0); }
    }
  }, [take, cameraReady, opening, data, word, seconds, autoSave, upload]);

  const retake = useCallback(() => { if (!locked.current) { setTake(undefined); setFailed(false); setStatus("Đã bỏ bản quay. Nhấn Space để quay lại."); } }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || target.closest("input, select, textarea, button, a, video, [contenteditable=true]")) return;
      const action = recordingShortcut(event.code, !!take);
      if (action) event.preventDefault();
      if (action === "record") void record();
      if (take && action === "save") void upload(take);
      if (action === "retake") retake();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [record, take, upload, retake]);

  async function remove(item: Recent) {
    if (locked.current || !window.confirm(`Chuyển bản quay “${item.word}” vào thùng rác Google Drive?`)) return;
    locked.current = true; setBusy(true);
    try {
      const result = await request(`${endpoint}/${item.id}`, saved, { method: "DELETE", signal: lifetime.current?.signal });
      setData(current => current ? { ...current, counts: result.counts, recent: current.recent.filter(row => row.id !== item.id) } : current);
      setFailed(false); setStatus("Đã chuyển video vào thùng rác Drive. Có thể khôi phục trên Drive.");
    } catch (error) { setFailed(true); setStatus(errorMessage(error)); }
    finally { locked.current = false; if (alive.current) setBusy(false); }
  }
  const navigate = (offset: number) => {
    if (data) setWord(data.words[(data.words.indexOf(word) + offset + data.words.length) % data.words.length]);
  };
  const total = Object.values(data?.counts ?? {}).reduce((sum, count) => sum + count, 0);
  const complete = data?.words.filter(item => (data.counts[item] ?? 0) >= 10).length ?? 0;
  return <div className="app-learning-hub demo-page">
    <h1>Quay demo</h1>
    <p className="hub-intro">Quay 10 lần mỗi từ. Video gốc được lưu vào Google Drive của chủ dự án.</p>
    <p role={failed ? "alert" : "status"} aria-live="polite" className="demo-status">{status}</p>
    {data && !data.configured && <p role="alert">Chưa cấu hình lưu trữ</p>}
    {data && <>
      <p>Thư mục: <strong>{data.person}</strong> · {complete}/{data.words.length} từ đủ · {total} lần quay</p>
        <section className="demo-panel demo-word-list" aria-label="Danh sách từ">
          <div className="demo-search-row"><label htmlFor="demo-search">Tìm từ</label>
          <input id="demo-search" type="search" value={search} onChange={event => setSearch(event.target.value)} />
          <p>0: chưa quay · 1–9: chưa đủ · 10+: đủ</p></div>
          <div className="demo-words" ref={wordBand}>{data.words.filter(item => item.toLocaleLowerCase("vi").includes(search.toLocaleLowerCase("vi"))).map(item => <button type="button" key={item} className={`demo-chip demo-${countStatus(data.counts[item] ?? 0)}`} aria-pressed={word === item} disabled={busy || !!take} onClick={() => setWord(item)}>{item} <span>{data.counts[item] ?? 0}/10</span></button>)}</div>
        </section>
      <section className="demo-toolbar" aria-label="Từ đang quay">
          <h2 className="demo-word">{word} <small>{data.counts[word] ?? 0}/10</small></h2>
          <AppLink className="hub-text-button" href={`/app/tu-dien/kham-pha?search=${encodeURIComponent(word)}`}>Tra ký hiệu trong từ điển</AppLink>
          <div className="demo-actions">
            <Button variant="outline" disabled={busy || !!take} onClick={() => navigate(-1)}>Từ trước</Button>
            <Button variant="outline" disabled={busy || !!take} onClick={() => navigate(1)}>Từ sau</Button>
            <Button variant="outline" disabled={busy || !!take || complete === data.words.length} onClick={() => setWord(nextMissingWord(data.words, data.counts, word) ?? word)}>Từ chưa đủ</Button>
          </div>
      </section>
      <div className="demo-layout">
        {word && <SampleVideos word={word} nextWord={(oneTake ? nextRecordingWord(data.words, data.counts, word) : nextMissingWord(data.words, data.counts, word)) ?? data.words[(data.words.indexOf(word) + 1) % data.words.length]} />}
        <section className="demo-panel" aria-label="Quay ký hiệu">
          <label htmlFor="demo-view">Chế độ xem</label>
          <select id="demo-view" value={view} onChange={event => setView(event.target.value as View)}>
            <option value="both">Camera + khung xương</option><option value="skeleton">Nền trơn (chỉ khung xương)</option><option value="camera">Chỉ camera</option>
          </select>
          <div className="demo-preview" data-view={view} hidden={!!take}>
            <video ref={video} autoPlay muted playsInline aria-label="Camera trực tiếp, xem trước như gương" />
            <canvas ref={canvas} aria-hidden="true" tabIndex={-1} />
            {!!countdown && <span className="demo-countdown" aria-hidden="true">{countdown}</span>}
          </div>
          {take && <div className="demo-pending"><h3>Xem lại: {take.word}</h3><Replay take={take} view={view} />
            <div className="demo-actions"><Button disabled={busy} onClick={() => void upload(take)}>{uploading ? "Đang lưu…" : failed ? "Thử lưu lại lên Google Drive" : "Lưu lên Google Drive"}</Button><Button variant="outline" disabled={busy} onClick={retake}>Quay lại</Button></div>
            <p>Enter: lưu · R / Backspace: quay lại. Hãy lưu hoặc bỏ bản quay này trước khi quay tiếp. Bản chưa lưu sẽ mất khi rời trang.</p>
          </div>}
          <div className="demo-actions">
            <Button variant="outline" disabled={opening || busy || !!take} onClick={() => void openCamera()}>{opening ? "Đang mở…" : cameraReady ? "Mở lại camera" : "Mở camera"}</Button>
            <label htmlFor="demo-seconds">Thời gian <select id="demo-seconds" value={seconds} disabled={busy || !!take} onChange={event => setSeconds(Number(event.target.value))}>{[2, 3, 4, 5].map(n => <option key={n} value={n}>{n} giây</option>)}</select></label>
            <Button disabled={!cameraReady || opening || busy || !!take || !data.configured} onClick={() => void record()}>Quay (Space)</Button>
          </div>
          <label className="demo-check"><input type="checkbox" checked={advance} onChange={event => setAdvance(event.target.checked)} /> Tự chuyển từ khi đủ 10 lần</label>
          <label className="demo-check"><input type="checkbox" checked={autoSave} onChange={event => { setAutoSave(event.target.checked); try { localStorage.setItem(autoSaveKey, String(event.target.checked)); } catch { /* Storage is optional. */ } }} /> Tự lưu sau khi quay</label>
          <label className="demo-check"><input type="checkbox" checked={oneTake} onChange={event => { setOneTake(event.target.checked); try { localStorage.setItem(oneTakeKey, String(event.target.checked)); } catch { /* Storage is optional. */ } }} /> Quay 1 lần rồi sang từ mới</label>
          <p>Để toàn bộ thân trên và hai tay trong khung hình. Ánh sáng đều, tránh ngược sáng. Bản xem trước được lật như gương; video lưu giữ nguyên chiều camera.</p>
          <p>Nền trơn dùng để kiểm tra khả năng theo dõi tay; mô hình chỉ đọc tọa độ khung xương. Video được lưu là camera gốc.</p>
        </section>
      </div>
      <section className="demo-panel" aria-label="Các bản quay gần đây"><h2>Gần đây</h2><p>Xóa sẽ chuyển file vào thùng rác Google Drive và vẫn có thể khôi phục.</p>
        {!data.recent.length && <p>Chưa có bản quay.</p>}
        <ul className="demo-recent">{data.recent.map(item => <li key={item.id}><span><strong>{item.word}</strong> · {(item.durationMs / 1000).toFixed(1)} giây · {(item.sizeBytes / 1024 / 1024).toFixed(1)} MB · {new Date(item.createdAt).toLocaleString("vi-VN")}</span><Button variant="outline" disabled={busy} aria-label={`Xóa bản quay ${item.word} lúc ${new Date(item.createdAt).toLocaleString("vi-VN")}`} onClick={() => void remove(item)}>Xóa</Button></li>)}</ul>
      </section>
    </>}
  </div>;
}
