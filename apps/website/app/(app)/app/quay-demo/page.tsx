"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { Button } from "../../../../components/ui-app/button";
import { ApiError } from "../../../../lib/app-session";
import { LruCache, optimisticCounts, samplePrefetchWords, autoSaveEnabled, blobToBase64, countStatus, nextMissingWord, nextRecordingWord, nextHandsFreeWord, recordingMimeType, recordingShortcut } from "../../../../lib/demo-recording";
import { CameraSession, LandmarkWorker } from "../../../../lib/sign-practice/capture/camera-session";
import type { LandmarkFrame } from "../../../../lib/sign-practice/types";
import "./quay-demo.css";

type Recent = { id: string; word: string; sizeBytes: number; durationMs: number; createdAt: string };
type Overview = { words: string[]; person: string; counts: Record<string, number>; configured: boolean; recent: Recent[] };
type Take = { blob: Blob; word: string; durationMs: number; frames: LandmarkFrame[]; started: number };
type QueuedTake = { take: Take; error?: string; uploading?: boolean; deleteAfter?: boolean };
type SessionTake = Recent & { take: Take };
type View = "both" | "skeleton" | "camera";
const endpoint = "/api/v1/demo-recordings";
const autoSaveKey = "signvoice:demo-auto-save";
const oneTakeKey = "signvoice:demo-one-take";
const deviceKey = "signvoice:demo-camera";
const countdownKey = "signvoice:demo-countdown";
const continuousKey = "signvoice:demo-continuous";
const pauseKey = "signvoice:demo-pause";
function remember(key: string, value: string | number | boolean) {
  try { localStorage.setItem(key, String(value)); } catch { /* Storage is optional. */ }
}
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

function FailedDownload({ take }: { take: Take }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(take.blob);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [take]);
  return <a className="hub-text-button" href={url || undefined} download={`${take.word}.${take.blob.type.startsWith("video/mp4") ? "mp4" : "webm"}`}>Tải về</a>;
}

function overview(value: unknown): Overview | undefined {
  const data = value as Overview | null;
  if (!data || typeof data.person !== "string" || !Array.isArray(data.words) || !data.words.every(word => typeof word === "string") || typeof data.configured !== "boolean" || !data.counts || !Array.isArray(data.recent)) return;
  return data;
}
function saved(value: unknown) {
  const data = value as { id?: string; counts: Record<string, number> } | null;
  return data?.counts && typeof data.counts === "object" ? data : undefined;
}
function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.serverMessage || error.message : error instanceof Error ? error.message : "Có lỗi xảy ra. Vui lòng thử lại.";
}

function SampleVideos({ word, nextWords }: { word: string; nextWords: string[] }) {
  const { requestBlob } = useAppAccount();
  const cache = useRef(new LruCache<string | null>(30, url => { if (url) URL.revokeObjectURL(url); }));
  const pending = useRef(new Map<string, Promise<string | null>>());
  const lifetime = useRef<AbortController | undefined>(undefined);
  const video = useRef<HTMLVideoElement>(null);
  const [result, setResult] = useState<{ word: string; urls: (string | null | undefined)[]; error?: string }>();
  const [selection, setSelection] = useState({ word, index: 1 });
  const [speed, setSpeed] = useState(1);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    const entries = cache.current, requests = pending.current;
    return () => { controller.abort(); entries.clear(); requests.clear(); };
  }, []);
  const sample = useCallback((target: string, n: number) => {
    const key = `${target}:${n}`, entries = cache.current;
    const existing = entries.get(key);
    if (existing !== undefined) return Promise.resolve(existing);
    const inFlight = pending.current.get(key);
    if (inFlight) return inFlight;
    const signal = lifetime.current?.signal;
    const promise = requestBlob(`${endpoint}/samples/${n}?word=${encodeURIComponent(target)}`, { signal })
      .catch(error => {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }).then(blob => {
        signal?.throwIfAborted();
        const url = blob ? URL.createObjectURL(blob) : null;
        entries.set(key, url);
        return url;
      }).finally(() => { if (pending.current.get(key) === promise) pending.current.delete(key); });
    pending.current.set(key, promise);
    return promise;
  }, [requestBlob]);
  const prefetchKey = JSON.stringify(nextWords);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Stable serialized prefetch order avoids restarting on every render.
  useEffect(() => {
    let current = true;
    const urls: (string | null | undefined)[] = [1, 2, 3].map(n => cache.current.get(`${word}:${n}`));
    setResult({ word, urls: [...urls] });
    const show = () => { if (current) setResult(previous => ({ word, urls: [...urls], error: previous?.word === word ? previous.error : undefined })); };
    void (async () => {
      try { urls[0] = await sample(word, 1); show(); }
      catch (error) { if (current) setResult({ word, urls: [...urls], error: errorMessage(error) }); }
      if (!current) return;
      // Keep background reads sequential; a word change cancels the remaining plan.
      for (const [target, n] of [[word, 2], [word, 3], ...JSON.parse(prefetchKey).map((next: string) => [next, 1])] as [string, number][]) {
        if (!current) return;
        try {
          const url = await sample(target, n);
          if (target === word) { urls[n - 1] = url; show(); }
        } catch (error) {
          if (current && target === word) setResult({ word, urls: [...urls], error: errorMessage(error) });
        }
      }
    })();
    return () => { current = false; };
  }, [word, prefetchKey, sample, retry]);
  const loaded = result?.word === word ? result : undefined;
  const requestedIndex = selection.word === word ? selection.index : 1;
  const urls = [1, 2, 3].map(n => cache.current.get(`${word}:${n}`));
  const index = urls[requestedIndex - 1] === null ? Math.max(1, urls.findIndex(Boolean) + 1) : requestedIndex;
  const url = urls[index - 1];
  useEffect(() => { if (url && video.current) video.current.playbackRate = speed; }, [speed, url]);
  return <section className="demo-panel demo-samples" aria-label={`Video mẫu: ${word}`}>
    <h2>Video mẫu</h2>
    <div className="demo-actions">
      {[1, 2, 3].map(n => <Button key={n} variant="outline" disabled={!urls[n - 1]} aria-pressed={index === n} onClick={() => setSelection({ word, index: n })}>Mẫu {n}</Button>)}
      <label htmlFor="demo-speed">Tốc độ <select id="demo-speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}><option value={0.5}>0.5×</option><option value={1}>1×</option></select></label>
    </div>
    <div className="demo-sample-preview">
      {url ? <video key={url} ref={video} src={url} autoPlay muted loop playsInline controls controlsList="nodownload" disablePictureInPicture aria-label={`Video mẫu ${index}: ${word}`} onLoadedMetadata={event => { event.currentTarget.playbackRate = speed; }} />
        : <p role="status" aria-live="polite">{loaded?.error || (url === null ? "Chưa có video mẫu cho từ này" : "Đang tải video mẫu…")}</p>}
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
  const { request, requestBlob } = useAppAccount();
  const [data, setData] = useState<Overview>();
  const dataRef = useRef<Overview | undefined>(undefined);
  useEffect(() => { dataRef.current = data; }, [data]);
  const [word, setWord] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("Đang tải danh sách…");
  const [failed, setFailed] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [queue, setQueue] = useState<QueuedTake[]>([]);
  const queueRef = useRef<QueuedTake[]>([]);
  const processing = useRef(false);
  const mutations = useRef<Promise<unknown>>(Promise.resolve());
  const serial = useCallback(<T,>(action: () => Promise<T>): Promise<T> => {
    const next = mutations.current.then(action);
    mutations.current = next.catch(() => undefined);
    return next;
  }, []);
  const [sessionTakes, setSessionTakes] = useState<SessionTake[]>([]);
  const [wordTakes, setWordTakes] = useState<{ word: string; items: Recent[] }>();
  const [revision, setRevision] = useState(0);
  const deletedIds = useRef(new Set<string>());
  const deletingRef = useRef(new Map<string, Recent>());
  const [deleting, setDeleting] = useState<Recent[]>([]);
  const [confirmation, setConfirmation] = useState<{ key: string; until: number }>();
  const [replay, setReplay] = useState<Take>();
  const updateQueue = useCallback((items: QueuedTake[]) => { queueRef.current = items; setQueue(items); }, []);
  const [countdown, setCountdown] = useState(0);
  const [seconds, setSeconds] = useState(3);
  const [view, setView] = useState<View>("both");
  const [advance, setAdvance] = useState(true);
  const [autoSave, setAutoSave] = useState(false);
  const [oneTake, setOneTake] = useState(false);
  const [deviceId, setDeviceId] = useState("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [aspect, setAspect] = useState(4 / 3);
  const [frameHeight, setFrameHeight] = useState(400);
  const [countdownSeconds, setCountdownSeconds] = useState(3);
  const [pauseSeconds, setPauseSeconds] = useState(3);
  const [continuous, setContinuous] = useState(false);
  const [looping, setLooping] = useState(false);
  const [phase, setPhase] = useState<"idle" | "countdown" | "recording" | "pause">("idle");
  const loopRef = useRef(false);
  const recordingRun = useRef<AbortController | undefined>(undefined);
  const recordNext = useRef<(() => Promise<void>) | undefined>(undefined);
  const audio = useRef<AudioContext | undefined>(undefined);
  const [take, setTake] = useState<Take>();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const wordBand = useRef<HTMLDivElement>(null);
  const layout = useRef<HTMLDivElement>(null);
  const camera = useRef<CameraSession | undefined>(undefined);
  const detector = useRef<LandmarkWorker | undefined>(undefined);
  const recorder = useRef<MediaRecorder | undefined>(undefined);
  const activeTake = useRef<Take | undefined>(undefined);
  const locked = useRef(false);
  const alive = useRef(false);
  const lifetime = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    if (!confirmation) return;
    const timer = setTimeout(() => setConfirmation(undefined), Math.max(0, confirmation.until - Date.now()));
    return () => clearTimeout(timer);
  }, [confirmation]);

  useEffect(() => {
    if (!word) return;
    const controller = new AbortController();
    void request(`${endpoint}/takes?word=${encodeURIComponent(word)}`, value => {
      const data = value as { takes?: Omit<Recent, "word">[] } | null;
      return Array.isArray(data?.takes) ? data.takes : undefined;
    }, { signal: controller.signal }).then(items => {
      setWordTakes({ word, items: items.filter(item => !deletedIds.current.has(item.id)).map(item => ({ ...item, word })) });
    }).catch(error => { if (!controller.signal.aborted) { setFailed(true); setStatus(errorMessage(error)); } });
    return () => controller.abort();
  }, [word, revision, request]);

  const deleteSaved = useCallback(async (item: Recent) => {
    if (deletedIds.current.has(item.id)) return;
    const result = await request(`${endpoint}/${item.id}`, saved, { method: "DELETE", signal: lifetime.current?.signal });
    deletedIds.current.add(item.id);
    deletingRef.current.delete(item.id);
    setDeleting([...deletingRef.current.values()]);
    setData(current => current ? { ...current, counts: result.counts, recent: current.recent.filter(row => row.id !== item.id) } : current);
    setSessionTakes(current => current.filter(row => row.id !== item.id));
    setWordTakes(current => current ? { ...current, items: current.items.filter(row => row.id !== item.id) } : current);
    setRevision(n => n + 1);
    setFailed(false); setStatus("Đã chuyển video vào thùng rác Drive. Có thể khôi phục trên Drive.");
  }, [request]);

  const remove = useCallback((item: Recent | QueuedTake | Take) => {
    if (locked.current) return;
    const local = "blob" in item ? item : "take" in item ? item.take : undefined;
    const key = "id" in item ? item.id : `local:${local!.started}`;
    if (confirmation?.key !== key || confirmation.until < Date.now()) {
      setConfirmation({ key, until: Date.now() + 3000 });
      setStatus("Xóa thật? Bấm Xóa lần nữa trong 3 giây để xác nhận.");
      return;
    }
    setConfirmation(undefined);
    if ("id" in item) {
      if (deletingRef.current.has(item.id)) return;
      deletingRef.current.set(item.id, item); setDeleting([...deletingRef.current.values()]);
      void serial(() => deleteSaved(item)).catch(error => {
        deletingRef.current.delete(item.id); setDeleting([...deletingRef.current.values()]);
        setFailed(true); setStatus(errorMessage(error));
      });
    } else {
      const queued = queueRef.current.find(row => row.take === local);
      if (queued?.uploading) {
        updateQueue(queueRef.current.map(row => row.take === local ? { ...row, deleteAfter: true } : row));
        setStatus("Đã đánh dấu xóa sau khi lưu xong.");
      } else {
        updateQueue(queueRef.current.filter(row => row.take !== local));
        setStatus("Đã xóa bản quay chưa lưu.");
      }
      if (take === local) setTake(undefined);
    }
    if (local) setReplay(current => current === local ? undefined : current);
    else setReplay(undefined);
  }, [confirmation, take, updateQueue, deleteSaved, serial]);

  const showTake = async (item: Recent | QueuedTake | Take) => {
    if ("blob" in item) { setReplay(item); return; }
    if ("take" in item) { setReplay(item.take); return; }
    const local = sessionTakes.find(row => row.id === item.id);
    if (local) { setReplay(local.take); return; }
    try {
      const blob = await requestBlob(`${endpoint}/${item.id}/video`, { signal: lifetime.current?.signal });
      if (!deletedIds.current.has(item.id)) setReplay({ blob, word: item.word, durationMs: item.durationMs, started: 0, frames: [] });
    } catch { if (alive.current) { setFailed(true); setStatus("Chưa xem được bản trên Drive"); } }
  };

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
    try {
      setDeviceId(localStorage.getItem(deviceKey) || "");
      setContinuous(autoSaveEnabled(localStorage.getItem(continuousKey)));
      const countdown = Number(localStorage.getItem(countdownKey)), pause = Number(localStorage.getItem(pauseKey));
      setCountdownSeconds([3, 5, 10].includes(countdown) ? countdown : 3);
      setPauseSeconds([2, 3, 5].includes(pause) ? pause : 3);
    } catch { /* Storage is optional. */ }
    void load().then(() => { if (alive.current) setStatus("Chọn từ và mở camera để bắt đầu."); }).catch(error => {
      if (alive.current) { setFailed(true); setStatus(errorMessage(error)); }
    });
    return () => {
      alive.current = false;
      loopRef.current = false;
      recordingRun.current?.abort();
      void audio.current?.close().catch(() => undefined);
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
    const warn = (event: BeforeUnloadEvent) => { if (take || busy || queue.length) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [take, busy, queue.length]);

  const loaded = !!data;
  useEffect(() => {
    if (!loaded) return;
    const row = layout.current, preview = row?.querySelector<HTMLElement>(".demo-camera .demo-preview");
    if (!row || !preview) return;
    const resize = () => {
      const top = preview.getBoundingClientRect().top + window.scrollY;
      setFrameHeight(Math.max(220, Math.min(480, window.innerHeight - top - 16)));
    };
    const observer = new ResizeObserver(resize);
    for (const child of row.parentElement?.children ?? []) {
      if (child === row) break;
      observer.observe(child);
    }
    const heading = row.querySelector(".demo-camera-heading");
    if (heading) observer.observe(heading);
    window.addEventListener("resize", resize); resize();
    return () => { observer.disconnect(); window.removeEventListener("resize", resize); };
  }, [loaded]);

  const upload = useCallback((pending: Take) => {
    if (queueRef.current.some(item => item.take === pending)) return;
    const items = [...queueRef.current, { take: pending }];
    updateQueue(items);
    setTake(undefined); setFailed(false); setStatus("Đã đưa bản quay vào hàng đợi. Có thể quay tiếp.");
    // A previous upload may finish during this take's countdown/recording.
    const data = dataRef.current;
    const counts = optimisticCounts(data?.counts ?? {}, items.map(item => ({ word: item.take.word, deleteAfter: item.deleteAfter })));
    const next = data ? nextHandsFreeWord(data.words, counts, pending.word, oneTake, advance) : null;
    if (loopRef.current && next) setWord(next);
    else if (data && oneTake) setWord(nextRecordingWord(data.words, counts, pending.word) ?? pending.word);
    else if (advance && data && (counts[pending.word] ?? 0) >= 10) setWord(nextMissingWord(data.words, counts, pending.word) ?? pending.word);
    return next;
  }, [advance, oneTake, updateQueue]);

  useEffect(() => {
    const item = queueRef.current.find(entry => !entry.error);
    if (!item || processing.current) return;
    processing.current = true;
    void (async () => {
      const pending = item.take;
      try {
        if (pending.blob.size > 8 * 1024 * 1024) throw new Error("Video vượt quá 8 MB. Hãy tải về máy và quay lại ngắn hơn.");
        const video = await blobToBase64(pending.blob);
        await serial(async () => {
          if (!queueRef.current.some(entry => entry.take === pending)) return;
          updateQueue(queueRef.current.map(entry => entry.take === pending ? { ...entry, uploading: true } : entry));
          let result: { id?: string; counts: Record<string, number> } | undefined;
          for (let attempt = 0; attempt < 3; attempt++) {
            lifetime.current?.signal.throwIfAborted();
            try {
              result = await request(endpoint, saved, { method: "POST", signal: lifetime.current?.signal, body: {
                word: pending.word, mimeType: pending.blob.type.split(";")[0], durationMs: pending.durationMs, video,
              } });
              break;
            } catch (error) {
              if (attempt === 2 || lifetime.current?.signal.aborted) throw error;
              await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
            }
          }
          if (!alive.current || !result) return;
          if (!result.id) throw new Error("Chưa nhận được mã lần quay từ máy chủ.");
          const row: SessionTake = { id: result.id, word: pending.word, take: pending, durationMs: pending.durationMs, sizeBytes: pending.blob.size, createdAt: new Date().toISOString() };
          const deleteAfter = queueRef.current.find(entry => entry.take === pending)?.deleteAfter;
          setData(current => current ? { ...current, counts: result.counts } : current);
          updateQueue(queueRef.current.filter(entry => entry.take !== pending));
          setSessionTakes(current => [row, ...current]);
          setData(current => current ? { ...current, recent: [row, ...current.recent].slice(0, 10) } : current);
          setRevision(n => n + 1);
          if (deleteAfter) {
            deletingRef.current.set(row.id, row); setDeleting([...deletingRef.current.values()]);
            try { await deleteSaved(row); }
            catch (error) {
              deletingRef.current.delete(row.id); setDeleting([...deletingRef.current.values()]);
              setFailed(true); setStatus(errorMessage(error));
            }
          }
        });
      } catch (error) {
        if (alive.current) {
          updateQueue(queueRef.current.map(entry => entry.take === item.take ? { ...entry, uploading: false, deleteAfter: false, error: errorMessage(error) } : entry));
          setFailed(true); setStatus(errorMessage(error));
        }
      } finally {
        processing.current = false;
        if (alive.current) updateQueue([...queueRef.current]);
      }
    })();
  }, [queue, request, updateQueue, serial, deleteSaved]);

  const stopRecording = useCallback(() => {
    loopRef.current = false; setLooping(false); setPhase("idle");
    recordingRun.current?.abort();
    if (alive.current) setStatus("Đã dừng quay. Nhấn Space để bắt đầu lại.");
  }, []);

  const beep = useCallback((frequency: number) => {
    try {
      const ctx = audio.current;
      if (!ctx) return;
      const tone = ctx.createOscillator(), gain = ctx.createGain();
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      tone.connect(gain); gain.connect(ctx.destination);
      tone.start(); tone.stop(ctx.currentTime + 0.15);
      tone.onended = () => { tone.disconnect(); gain.disconnect(); };
    } catch { /* Audio is optional when the browser/device blocks it. */ }
  }, []);

  useEffect(() => {
    const hide = () => { if (document.hidden) stopRecording(); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [stopRecording]);

  async function openCamera(selectedDevice = deviceId) {
    if (!video.current || opening || busy || looping) return;
    setOpening(true); setFailed(false); setStatus("Đang mở camera và tải khung xương…");
    camera.current?.dispose(); detector.current?.dispose();
    const session = new CameraSession({ video: video.current, signal: lifetime.current?.signal,
      videoConstraints: { width: { ideal: 1280 }, height: { ideal: 960 }, aspectRatio: { ideal: 4 / 3 }, ...(selectedDevice ? { deviceId: { exact: selectedDevice } } : {}) },
      minimizeZoom: true, onState: state => {
      if (alive.current) {
        setCameraReady(state === "ready" || state === "recording");
        if (state === "idle" || state === "error" || state === "denied") stopRecording();
      }
    } });
    camera.current = session;
    try {
      await session.open();
      const signal = session.signal;
      if (!signal) return;
      const refreshDevices = async () => {
        try {
          const list = await navigator.mediaDevices.enumerateDevices();
          if (alive.current && camera.current === session && !signal.aborted) setDevices(list.filter(device => device.kind === "videoinput"));
        } catch { /* Some browsers restrict device enumeration. */ }
      };
      await refreshDevices();
      signal.throwIfAborted();
      navigator.mediaDevices.addEventListener("devicechange", refreshDevices, { signal });
      if (video.current?.videoWidth && video.current.videoHeight) setAspect(video.current.videoWidth / video.current.videoHeight);
      const worker = new LandmarkWorker({ signal });
      detector.current = worker;
      await worker.initialize();
      signal.throwIfAborted();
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
    const sessionSignal = camera.current?.signal;
    if (!sessionSignal || sessionSignal.aborted) return;
    const run = new AbortController();
    recordingRun.current = run;
    const signal = AbortSignal.any([sessionSignal, run.signal]);
    const handsFree = loopRef.current;
    locked.current = true; setBusy(true); setFailed(false); setReplay(undefined);
    try {
      const mimeType = typeof MediaRecorder !== "undefined" ? recordingMimeType(type => MediaRecorder.isTypeSupported(type)) : null;
      if (!mimeType) throw new Error("Trình duyệt không hỗ trợ quay WebM/MP4. Hãy thử Chrome hoặc Edge.");
      setPhase("countdown");
      for (let n = countdownSeconds; n > 0; n--) {
        signal.throwIfAborted(); setCountdown(n); setStatus(`Chuẩn bị: ${n}`);
        await new Promise<void>(resolve => setTimeout(resolve, 1000));
      }
      signal.throwIfAborted(); setCountdown(0);
      const stream = video.current?.srcObject;
      if (!(stream instanceof MediaStream)) throw new Error("Camera chưa sẵn sàng.");
      const media = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_000_000 });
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
          if (alive.current && pending.blob.size && !handsFree) setTake(pending);
          beep(440);
          if (recordingError || signal.aborted) reject(new Error("Quay bị gián đoạn. Nếu có bản quay, hãy tải về máy hoặc quay lại."));
          else if (!pending.blob.size) reject(new Error("Không nhận được video. Hãy quay lại."));
          else resolve();
        };
        media.start(); signal.addEventListener("abort", stop, { once: true });
        setPhase("recording"); beep(880);
        timer = setTimeout(stop, seconds * 1000);
        setStatus(`Đang quay “${word}” trong ${seconds} giây…`);
      });
      activeTake.current = undefined;
      locked.current = false;
      if (alive.current) {
        setStatus("Xem lại bản quay rồi bấm Lưu lên Google Drive (Enter), hoặc Quay lại (R).");
        if (autoSave || handsFree) {
          const next = upload(pending);
          if (handsFree && loopRef.current && next) setPhase("pause");
          else if (handsFree) { stopRecording(); setStatus("Đã đủ tất cả các từ. Đã dừng tự quay."); }
          else setPhase("idle");
        } else setPhase("idle");
      }
    } catch (error) {
      loopRef.current = false;
      if (alive.current) {
        setLooping(false); setPhase("idle");
        if (!run.signal.aborted && !sessionSignal.aborted) { setFailed(true); setStatus(errorMessage(error)); }
      }
    } finally {
      activeTake.current = undefined; locked.current = false;
      if (alive.current) { setBusy(false); setCountdown(0); }
    }
  }, [take, cameraReady, opening, data, word, seconds, autoSave, upload, countdownSeconds, beep, stopRecording]);

  useEffect(() => { recordNext.current = record; }, [record]);
  useEffect(() => {
    if (!looping || phase !== "pause") return;
    const timer = setTimeout(() => { if (loopRef.current) void recordNext.current?.(); }, pauseSeconds * 1000);
    return () => clearTimeout(timer);
  }, [looping, phase, pauseSeconds]);
  const startRecording = useCallback(() => {
    if (locked.current || take || !cameraReady || opening || !data?.configured) return;
    if (continuous && !data.words.some(word => (optimisticCounts(data.counts, queueRef.current.map(item => ({ word: item.take.word, deleteAfter: item.deleteAfter })))[word] ?? 0) < 10)) {
      setStatus("Đã đủ tất cả các từ. Đã dừng tự quay."); return;
    }
    try { audio.current ??= new AudioContext(); void audio.current.resume().catch(() => undefined); } catch { /* Audio is optional. */ }
    loopRef.current = continuous; setLooping(continuous);
    void record();
  }, [take, cameraReady, opening, data, continuous, record]);

  const retake = useCallback(() => { if (!locked.current) { setTake(undefined); setReplay(undefined); setFailed(false); setStatus("Đã bỏ bản quay. Nhấn Space để quay lại."); } }, []);
  const latest: Take | QueuedTake | SessionTake | undefined = [
    ...(take ? [{ take }] : []), ...queue, ...sessionTakes,
  ].sort((a, b) => b.take.started - a.take.started)[0];
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (!event.repeat && (loopRef.current || locked.current) && (event.code === "Escape" || event.code === "Space")) {
        event.preventDefault(); stopRecording(); return;
      }
      if (loopRef.current && phase === "pause" && event.code === "Delete" && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && !target.closest("input, select, textarea, [contenteditable=true]")) {
        event.preventDefault(); if (latest) remove(latest); return;
      }
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || target.closest("input, select, textarea, button, a, video, [contenteditable=true]")) return;
      const action = recordingShortcut(event.code, !!take);
      if (action) event.preventDefault();
      if (action === "record") startRecording();
      if (take && action === "save") void upload(take);
      if (action === "retake") retake();
      if (action === "delete" && latest) remove(latest);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [startRecording, stopRecording, phase, take, upload, retake, latest, remove]);
  const navigate = (offset: number) => {
    if (data) setWord(data.words[(data.words.indexOf(word) + offset + data.words.length) % data.words.length]);
  };
  const counts = optimisticCounts(data?.counts ?? {}, queue.map(item => ({ word: item.take.word, deleteAfter: item.deleteAfter })));
  for (const item of deleting) counts[item.word] = Math.max(0, (counts[item.word] ?? 0) - 1);
  const currentSaved = [...sessionTakes.filter(item => item.word === word), ...(wordTakes?.word === word ? wordTakes.items : [])]
    .filter((item, index, items) => !deletedIds.current.has(item.id) && items.findIndex(row => row.id === item.id) === index)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const currentTakes: (Recent | QueuedTake | Take)[] = [...(take?.word === word ? [take] : []), ...queue.filter(item => item.take.word === word).toReversed(), ...currentSaved];
  const itemKey = (item: Recent | QueuedTake | Take) => "id" in item ? item.id : `local:${("take" in item ? item.take : item).started}`;
  const confirmLabel = (item: Recent | QueuedTake | Take) => confirmation?.key === itemKey(item) ? "Xóa thật?" : "Xóa";
  const savingCount = queue.filter(item => !item.error).length;
  const failedUploads = queue.filter(item => item.error);
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const complete = data?.words.filter(item => (counts[item] ?? 0) >= 10).length ?? 0;
  return <div className="app-learning-hub demo-page" style={{ "--demo-aspect": aspect, "--demo-frame-height": `${frameHeight}px` } as CSSProperties}>
    <h1>Quay demo</h1>
    <p className="hub-intro">Quay 10 lần mỗi từ. Video gốc được lưu vào Google Drive của chủ dự án.</p>
    <p role={failed ? "alert" : "status"} aria-live="polite" className="demo-status">{status}</p>
    <p role="status" aria-live="polite">{savingCount ? `Đang lưu ${savingCount} video…` : failedUploads.length ? "" : "Đã lưu hết"}{failedUploads.length > 0 ? `${savingCount ? " · " : ""}${failedUploads.length} video lưu lỗi` : ""}</p>
    {failedUploads.length > 0 && <section className="demo-panel" aria-label="Lưu lỗi"><h2>Lưu lỗi</h2><ul className="demo-recent">{failedUploads.map(item => <li key={item.take.started}><span><strong>{item.take.word}</strong> · {item.error}</span><div className="demo-actions"><Button variant="outline" disabled={busy} onClick={() => updateQueue(queueRef.current.map(entry => entry === item ? { take: entry.take } : entry))}>Thử lưu lại</Button><FailedDownload take={item.take} /></div></li>)}</ul><p>Bản quay còn trong trang này. Hãy lưu lại hoặc tải về trước khi rời trang.</p></section>}
    {data && !data.configured && <p role="alert">Chưa cấu hình lưu trữ</p>}
    {data && <>
      <p>Thư mục: <strong>{data.person}</strong> · {complete}/{data.words.length} từ đủ · {total} lần quay</p>
        <section className="demo-panel demo-word-list" aria-label="Danh sách từ">
          <div className="demo-search-row"><label htmlFor="demo-search">Tìm từ</label>
          <input id="demo-search" type="search" value={search} onChange={event => setSearch(event.target.value)} />
          <p>0: chưa quay · 1–9: chưa đủ · 10+: đủ</p></div>
          <div className="demo-words" ref={wordBand}>{data.words.filter(item => item.toLocaleLowerCase("vi").includes(search.toLocaleLowerCase("vi"))).map(item => <button type="button" key={item} className={`demo-chip demo-${countStatus(counts[item] ?? 0)}`} aria-pressed={word === item} disabled={busy || looping || !!take} onClick={() => setWord(item)}>{item} <span>{counts[item] ?? 0}/10</span></button>)}</div>
        </section>
      <section className="demo-toolbar" aria-label="Từ đang quay">
          <h2 className="demo-word">{word} <small>{counts[word] ?? 0}/10</small></h2>
          <AppLink className="hub-text-button" href={`/app/tu-dien/kham-pha?search=${encodeURIComponent(word)}`}>Tra ký hiệu trong từ điển</AppLink>
          <div className="demo-actions">
            <Button variant="outline" disabled={busy || looping || !!take} onClick={() => navigate(-1)}>Từ trước</Button>
            <Button variant="outline" disabled={busy || looping || !!take} onClick={() => navigate(1)}>Từ sau</Button>
            <Button variant="outline" disabled={busy || looping || !!take || complete === data.words.length} onClick={() => setWord(nextMissingWord(data.words, counts, word) ?? word)}>Từ chưa đủ</Button>
          </div>
      </section>
      <section className="demo-panel demo-takes" data-empty={!currentTakes.length} aria-label="Các lần quay của từ này">
        <h2>Các lần quay của từ này</h2>
        {!currentTakes.length && <p>{wordTakes?.word === word ? "Chưa có lần quay." : "Đang tải các lần quay…"}</p>}
        <ul className="demo-recent">{currentTakes.map((item, index) => {
          const pending = !("id" in item) && "take" in item ? item : undefined;
          const removing = "id" in item && deleting.some(row => row.id === item.id);
          return <li key={itemKey(item)}><span>Lần {currentTakes.length - index} · {pending ? pending.deleteAfter ? "xóa sau khi lưu xong" : pending.error || "đang lưu…" : "blob" in item ? "chưa lưu" : removing ? "đang xóa…" : "đã lưu"}</span>
            <div className="demo-actions"><Button variant="outline" disabled={busy || looping} onClick={() => void showTake(item)}>Xem</Button>
              <Button variant="outline" disabled={busy || removing || pending?.deleteAfter} onClick={() => remove(item)}>{confirmLabel(item)}</Button>
              {pending?.error && <><Button variant="outline" disabled={busy} onClick={() => updateQueue(queueRef.current.map(row => row.take === pending.take ? { take: row.take } : row))}>Thử lưu lại</Button><FailedDownload take={pending.take} /></>}
            </div></li>;
        })}</ul>
      </section>
      <div className="demo-layout" ref={layout}>
        {word && <SampleVideos word={word} nextWords={samplePrefetchWords(data.words, counts, word)} />}
        <section className="demo-panel demo-camera" aria-label="Quay ký hiệu">
          <div className="demo-camera-heading">
          <label htmlFor="demo-view">Chế độ xem</label>
          <select id="demo-view" value={view} onChange={event => setView(event.target.value as View)}>
            <option value="both">Camera + khung xương</option><option value="skeleton">Nền trơn (chỉ khung xương)</option><option value="camera">Chỉ camera</option>
          </select>
          </div>
          <div className="demo-preview" data-view={view} hidden={!!take || !!replay}>
            <video ref={video} autoPlay muted playsInline aria-label="Camera trực tiếp, xem trước như gương" onLoadedMetadata={event => {
              const video = event.currentTarget;
              if (video.videoWidth && video.videoHeight) setAspect(video.videoWidth / video.videoHeight);
            }} onResize={event => {
              const video = event.currentTarget;
              if (video.videoWidth && video.videoHeight) setAspect(video.videoWidth / video.videoHeight);
            }} />
            <canvas ref={canvas} aria-hidden="true" tabIndex={-1} />
            {(busy || looping) && <button type="button" className="demo-stop-preview" onClick={stopRecording} aria-label="Dừng quay bằng khung xem trước">
              <span className="demo-overlay-word">{phase === "pause" ? `Tiếp: ${word}` : word}</span>
              {phase === "countdown" && <span className="demo-countdown">{countdown}</span>}
              {phase === "recording" && <span className="demo-recording-indicator">● ĐANG QUAY</span>}
              {phase === "pause" && <span className="demo-pause-indicator">Nghỉ {pauseSeconds} giây</span>}
              <span className="demo-stop-hint">Chạm để dừng · Space / Esc</span>
            </button>}
          </div>
          {take && !replay && <div className="demo-pending"><h3>Xem lại: {take.word}</h3><Replay take={take} view={view} />
            <div className="demo-actions"><Button disabled={busy} onClick={() => upload(take)}>Lưu lên Google Drive</Button><Button variant="outline" disabled={busy} onClick={retake}>Quay lại</Button></div>
            <p>Enter: lưu · R / Backspace: quay lại. Hãy lưu hoặc bỏ bản quay này trước khi quay tiếp. Bản chưa lưu sẽ mất khi rời trang.</p>
          </div>}
          {replay && <div className="demo-pending"><h3>Xem lại: {replay.word}</h3><Replay take={replay} view={replay.frames.length ? view : "camera"} /><Button variant="outline" onClick={() => setReplay(undefined)}>Đóng xem lại</Button></div>}
          <div className="demo-actions">
            <Button variant="outline" disabled={opening || busy || looping || !!take} onClick={() => void openCamera()}>{opening ? "Đang mở…" : cameraReady ? "Mở lại camera" : "Mở camera"}</Button>
            <label htmlFor="demo-device">Camera <select id="demo-device" value={deviceId} disabled={opening || busy || looping || !!take} onChange={event => {
              const id = event.target.value; setDeviceId(id); remember(deviceKey, id); void openCamera(id);
            }}><option value="">Camera mặc định</option>{deviceId && !devices.some(device => device.deviceId === deviceId) && <option value={deviceId}>Camera đã chọn (chưa kết nối)</option>}{devices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}</select></label>
            <label htmlFor="demo-seconds">Thời gian <select id="demo-seconds" value={seconds} disabled={busy || looping || !!take} onChange={event => setSeconds(Number(event.target.value))}>{[2, 3, 4, 5].map(n => <option key={n} value={n}>{n} giây</option>)}</select></label>
            <Button disabled={!cameraReady || opening || busy || looping || !!take || !data.configured} onClick={startRecording}>{continuous ? "Bắt đầu quay rảnh tay" : "Quay (Space)"}</Button>
            <Button variant="outline" disabled={!busy && !looping} onClick={stopRecording}>Dừng (Esc)</Button>
            <Button variant="outline" disabled={busy || !latest} onClick={() => { if (latest) remove(latest); }}>{latest && confirmation?.key === itemKey(latest) ? "Xóa thật?" : "Xóa lần vừa quay"}</Button>
          </div>
          <fieldset className="demo-hands-free" disabled={busy || looping || !!take}><legend>Quay rảnh tay</legend>
            <label htmlFor="demo-countdown">Đếm ngược <select id="demo-countdown" value={countdownSeconds} onChange={event => { setCountdownSeconds(Number(event.target.value)); remember(countdownKey, event.target.value); }}>{[3, 5, 10].map(n => <option key={n} value={n}>{n} giây</option>)}</select></label>
            <label className="demo-check"><input type="checkbox" checked={continuous} onChange={event => { setContinuous(event.target.checked); remember(continuousKey, event.target.checked); }} /> Tự quay liên tục</label>
            <label htmlFor="demo-pause">Nghỉ giữa lần quay <select id="demo-pause" value={pauseSeconds} onChange={event => { setPauseSeconds(Number(event.target.value)); remember(pauseKey, event.target.value); }}>{[2, 3, 5].map(n => <option key={n} value={n}>{n} giây</option>)}</select></label>
          </fieldset>
          {continuous && <p>Tự quay liên tục luôn tự lưu vào hàng đợi, không cần xem lại. Space / Esc, nút Dừng hoặc chạm khung camera để dừng.</p>}
          <label className="demo-check"><input type="checkbox" checked={advance} disabled={busy || looping} onChange={event => setAdvance(event.target.checked)} /> Tự chuyển từ khi đủ 10 lần</label>
          <label className="demo-check"><input type="checkbox" checked={autoSave || continuous} disabled={continuous || busy || looping} onChange={event => { setAutoSave(event.target.checked); try { localStorage.setItem(autoSaveKey, String(event.target.checked)); } catch { /* Storage is optional. */ } }} /> Tự lưu sau khi quay</label>
          <label className="demo-check"><input type="checkbox" checked={oneTake} disabled={busy || looping} onChange={event => { setOneTake(event.target.checked); try { localStorage.setItem(oneTakeKey, String(event.target.checked)); } catch { /* Storage is optional. */ } }} /> Quay 1 lần rồi sang từ mới</label>
          <p>Để toàn bộ thân trên và hai tay trong khung hình. Ánh sáng đều, tránh ngược sáng. Bản xem trước được lật như gương; video lưu giữ nguyên chiều camera.</p>
          <p>Nền trơn dùng để kiểm tra khả năng theo dõi tay; mô hình chỉ đọc tọa độ khung xương. Video được lưu là camera gốc.</p>
        </section>
      </div>
      <section className="demo-panel" aria-label="Các bản quay gần đây"><h2>Gần đây</h2><p>Xóa sẽ chuyển file vào thùng rác Google Drive và vẫn có thể khôi phục.</p>
        {!data.recent.length && <p>Chưa có bản quay.</p>}
        <ul className="demo-recent">{data.recent.map(item => <li key={item.id}><span><strong>{item.word}</strong> · {(item.durationMs / 1000).toFixed(1)} giây · {(item.sizeBytes / 1024 / 1024).toFixed(1)} MB · {new Date(item.createdAt).toLocaleString("vi-VN")}</span><Button variant="outline" disabled={busy || deleting.some(row => row.id === item.id)} aria-label={`Xóa bản quay ${item.word} lúc ${new Date(item.createdAt).toLocaleString("vi-VN")}`} onClick={() => remove(item)}>{confirmLabel(item)}</Button></li>)}</ul>
      </section>
    </>}
  </div>;
}
