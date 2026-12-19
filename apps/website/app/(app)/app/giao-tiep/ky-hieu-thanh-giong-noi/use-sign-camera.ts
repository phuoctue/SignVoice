import { leftoverCopy } from "../../../../../lib/i18n/leftover-copy";
import type { Locale } from "../../../../../lib/i18n/types";
import { useLocale } from "next-intl";
import { useT } from "../../../../../lib/i18n/client";
import { acquireCamera, cameraFailure, releaseCamera } from "../../../../../lib/camera-access";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { record } from "../../../../../lib/auth-session";
import { type CameraMode, captureCameraFrame, isCameraSessionExpired, openCameraStream, type StreamState } from "./camera-stream";
import type { SignLanguage } from "../../../../../lib/sign-languages";
import { readAslHands, readServiceHands } from "./hand-landmarks";
import { referenceChoice, type WordFrame } from "./word-reference";
import { useHandOverlay } from "./use-hand-overlay";
import { advance, bestResult, defaultCaptureSeconds, empty, idle, updateHold, type Hold, type Step } from "./sign-flow";


type CameraTarget = { facing: "user" | "environment"; deviceId?: string };
type CameraPhase = "permission" | "requesting" | "preview";
const defaultCamera = { facing: "user" } satisfies CameraTarget;

function isMissingCamera(name: string) {
  return name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError";
}

function openCamera(target: CameraTarget, signal: AbortSignal) {
  return acquireCamera(navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices), {
    audio: false,
    video: {
      width: { ideal: 640 }, height: { ideal: 480 },
      ...(target.deviceId ? { deviceId: { exact: target.deviceId } } : { facingMode: { ideal: target.facing } }),
    },
  }, signal);
}

function cameraError(error: unknown, locale: Locale) {
  const c = leftoverCopy("communication", locale);
  return cameraFailure(error, locale)?.message ?? c("checkYourCameraConnectionAndTryAgain");
}

export function useSignCamera(language: SignLanguage, onChoose: (word: string) => void, captureSeconds = defaultCaptureSeconds) {
  const c = useT("communication");
  const locale = useLocale();
  const { request, isGuest } = useAppAccount();
  const [phase, setPhase] = useState<CameraPhase>("permission");
  const [problem, setProblem] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [status, setStatus] = useState<StreamState>();
  const [lostHands, setLostHands] = useState(false);
  const missing = useRef(false);
  function updateHands(count: number) {
    if (missing.current === (count === 0)) return;
    missing.current = count === 0;
    setLostHands(missing.current);
  }
  const duration = useRef(captureSeconds);
  duration.current = captureSeconds;
  const lastCapture = useRef(-1);
  const processed = useRef(-1);
  const [recognition, setRecognition] = useState(empty);
  const { label, candidates, notSure } = recognition;
  const [step, setStep] = useState(idle);
  const current = useRef(idle);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const best = useRef(empty);
  const frames = useRef<WordFrame[]>([]);
  const asl = useRef<{ reset(): void; flush(): void } | null>(null);
  const [hold, setHold] = useState<Hold | null>(null);
  const pending = useRef<Hold | null>(null);
  const resultsSince = useRef(0);
  const progressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [mode, setMode] = useState<CameraMode>("words");
  const selectedMode = useRef<CameraMode>("words");
  const [target, setTarget] = useState<CameraTarget>(defaultCamera);
  const [alternate, setAlternate] = useState<CameraTarget | null>(null);
  const [mirrored, setMirrored] = useState(true);
  const [quality, setQuality] = useState("");
  const camera = useRef<AbortController | null>(null);
  const ai = useRef<AbortController | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const overlay = useHandOverlay(video, phase === "preview" && language === "vsl", (detected, sampledAt) => {
    if (current.current.phase !== "results" || !candidates.length || sampledAt < resultsSince.current) return;
    if (pending.current && sampledAt <= pending.current.last) return;
    const previous = pending.current;
    pending.current = updateHold(previous, "results", detected, candidates.length, sampledAt);
    if (!previous && !pending.current) return;
    if (progressTimer.current === undefined) {
      progressTimer.current = setTimeout(() => {
        progressTimer.current = undefined;
        setHold(pending.current);
      }, 100);
    }
    if (pending.current?.progress === 1) onChoose(candidates[pending.current.rank - 1].label);
  });
  const clearOverlay = overlay.clear;
  const attachVideo = useCallback((element: HTMLVideoElement | null) => {
    video.current = element;
    if (element) element.srcObject = stream.current;
  }, []);

  const release = useCallback(() => {
    clearTimeout(timer.current);
    clearTimeout(progressTimer.current);
    frames.current = [];
    asl.current = null;
    camera.current?.abort();
    camera.current = null;
    ai.current?.abort();
    ai.current = null;
    releaseCamera(stream.current, video.current);
    stream.current = null;
  }, []);

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    current.current = idle;
    best.current = empty;
    frames.current = [];
    pending.current = null;
    clearTimeout(progressTimer.current);
    progressTimer.current = undefined;
    clearOverlay();
    setHold(null);
    setStep(idle);
    setRecognition(empty);
    missing.current = false;
    setLostHands(false);
    lastCapture.current = processed.current = -1;
  }, [clearOverlay]);

  const stop = useCallback(() => {
    release();
    reset();
    setPhase("permission");
    setStatus(undefined);
    setProblem(null);
    setBlocked(false);
    setAlternate(null);
  }, [reset, release]);

  useEffect(() => {
    const visibility = () => { if (document.hidden) stop(); };
    window.addEventListener("pagehide", stop);
    window.addEventListener("signvoice:leave-camera", stop);
    window.addEventListener("popstate", stop);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("signvoice:leave-camera", stop);
      window.removeEventListener("popstate", stop);
      document.removeEventListener("visibilitychange", visibility);
      release();
    };
  }, [release, stop]);

  useEffect(() => {
    const session = camera.current?.signal;
    if (phase !== "preview" || isGuest || !session || session.aborted) return;
    const controller = new AbortController();
    let verifying = false;
    // The guest gate and proxy enforce the trial deadline. Regular sessions have no live expiry event.
    const timer = setInterval(async () => {
      if (verifying) return;
      verifying = true;
      try {
        await request("/api/v1/auth/me", record, { signal: controller.signal });
      } catch (error) {
        if (!controller.signal.aborted && isCameraSessionExpired(error)) {
          stop();
          setStatus("expired");
        }
      } finally {
        verifying = false;
      }
    }, 30_000);
    const cancel = () => { clearInterval(timer); controller.abort(); };
    session.addEventListener("abort", cancel, { once: true });
    return () => { session.removeEventListener("abort", cancel); cancel(); };
  }, [isGuest, phase, request, stop]);

  function runStep(next: Step) {
    clearTimeout(timer.current);
    current.current = next;
    setStep(next);
    if (next.phase === "recognising") {
      const finish = () => runStep(advance(next, "tick"));
      if (asl.current ? best.current.candidates.length > 0 : processed.current >= lastCapture.current) {
        finish();
        return;
      }
      timer.current = setTimeout(finish, 1500);
      asl.current?.flush();
      return;
    }
    if (next.phase === "paused") clearOverlay();
    if (next.phase === "results") {
      resultsSince.current = performance.now();
      clearOverlay();
      const choice = !best.current.label && referenceChoice(frames.current);
      if (choice && choice !== best.current.candidates[0]?.label) {
        const others = best.current.candidates.filter(item => item.label !== choice);
        best.current = { label: null, notSure: true, candidates: [{ label: choice, score: null }, ...others.slice(0, 2)] };
      }
      frames.current = [];
      setRecognition(best.current);
      // Only keep the socket for devices that need service landmarks for selection.
      if (language === "vsl" && (overlay.browser.current || !best.current.candidates.length)) ai.current?.abort();
    }
    if (next.seconds) timer.current = setTimeout(() => runStep(advance(next, "tick", duration.current)), Math.min(1, next.seconds) * 1000);
  }

  function recognize(nextMode: CameraMode, attempt = 0) {
    if (!stream.current || document.hidden) return;
    reset();
    if (asl.current) {
      asl.current.reset();
      runStep(advance(idle, "start"));
      return;
    }
    ai.current?.abort();
    const controller = new AbortController();
    ai.current = controller;
    let lastSequence = -1;
    function onState(next: StreamState) {
      if (controller.signal.aborted) return;
      if (next === "expired") stop();
      else if (next === "ready") runStep(advance(idle, "start"));
      else if (next === "busy" && current.current.phase === "idle" && attempt < 3) {
        // The previous AI session may still be releasing its slot.
        timer.current = setTimeout(() => recognize(nextMode, attempt + 1), 300 * 2 ** attempt);
        return;
      } else if (next !== "connecting") {
        asl.current = null;
        if (current.current.phase === "results") return;
        reset();
      }
      setStatus(next);
    }
    if (language === "asl") {
      setStatus("connecting");
      void import("../../../../../lib/asl/live").then(({startAsl}) => {
        if (controller.signal.aborted) return;
        return startAsl(() => video.current, controller.signal, {
          ready: (controls) => {
            asl.current = controls;
            onState("ready");
          },
          capturing: () => current.current.phase === "capturing",
          frame: (frame, count, sampledAt) => {
            if (current.current.phase === "capturing") updateHands(count);
            overlay.draw(readAslHands(frame), sampledAt);
          },
          result: (word, unsure, ranked) => {
            if (current.current.phase !== "capturing" && current.current.phase !== "recognising") return;
            if (!best.current.candidates.length) best.current = { label: word, candidates: ranked.slice(0, 3), notSure: unsure };
            if (current.current.phase === "recognising") runStep(advance(current.current, "tick"));
          },
          error: () => onState("offline"),
        });
      }).catch(() => onState("offline"));
      return;
    }
    openCameraStream({
      mode: nextMode,
      signal: controller.signal,
      issueTicket: (signal) => request("/api/v1/ai/stream-ticket", (value) => {
        const ticket = record(value)?.ticket;
        return typeof ticket === "string" && ticket ? ticket : undefined;
      }, { method: "POST", body: {}, signal }),
      openSocket: (ticket) => {
        const endpoint = new URL("/sign-ai/v1/stream", window.location.origin);
        endpoint.protocol = endpoint.protocol === "https:" ? "wss:" : "ws:";
        return new WebSocket(endpoint, ["signvoice-ai.v2", `ticket.${ticket}`]);
      },
      capture: (sequence, timestamp) => {
        const phase = current.current.phase;
        const fallback = phase === "results" && !overlay.browser.current;
        if (!video.current || document.hidden || (phase !== "capturing" && !fallback)) return Promise.resolve(null);
        if (!fallback) lastCapture.current = sequence;
        return captureCameraFrame(video.current, sequence, timestamp);
      },
      onState,
      onResult: (result) => {
        if (controller.signal.aborted) return;
        // Inference can publish a new prediction for an already drawn frame.
        if (result.sequence > lastSequence && Number.isFinite(result.sampledAt)) {
          lastSequence = result.sequence;
          if (nextMode === "words" && (current.current.phase === "capturing" || current.current.phase === "recognising")) {
            frames.current.push({ hands: readServiceHands(result.landmarks, 640, 480), time: result.sampledAt });
          }
          if (current.current.phase !== "results" || result.sampledAt >= resultsSince.current) {
            overlay.drawService(result.landmarks, result.sampledAt);
          }
        }
        if (current.current.phase !== "capturing" && current.current.phase !== "recognising") return;
        if (current.current.phase === "capturing" && result.sequence === lastSequence) updateHands(result.hands);
        // The first packet may still carry the preceding frame's tentative ranking.
        if (!result.processed && !result.label) return;
        if (result.processed) processed.current = Math.max(processed.current, result.sequence);
        best.current = bestResult(best.current, {
          label: result.label, candidates: result.candidates.slice(0, 3), notSure: !result.label,
        });
        if (current.current.phase === "recognising" && processed.current >= lastCapture.current) {
          runStep(advance(current.current, "tick"));
        }
      },
    });
  }

  async function allow() {
    if (camera.current || document.hidden || status === "expired") return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setBlocked(true);
      setProblem(c("openSignVoiceViaHTTPSInABrowserThatSupports"));
      return;
    }
    const controller = new AbortController();
    camera.current = controller;
    setProblem(null);
    setBlocked(false);
    setPhase("requesting");
    let selected = target;
    let source: MediaStream;
    try {
      source = await openCamera(selected, controller.signal).catch((error: unknown) => {
        if (!selected.deviceId || controller.signal.aborted || document.hidden ||
            !(error instanceof Error) || !isMissingCamera(error.name)) throw error;
        selected = defaultCamera;
        setTarget(selected);
        return openCamera(selected, controller.signal);
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        stop();
        setBlocked(error instanceof Error && error.name === "NotAllowedError");
        setProblem(cameraError(error, locale));
      }
      return;
    }
    if (controller.signal.aborted || document.hidden) {
      releaseCamera(source);
      if (!controller.signal.aborted) stop();
      return;
    }
    const track = source.getVideoTracks()[0];
    if (!track || track.readyState === "ended") {
      releaseCamera(source);
      stop();
      setProblem(c("theCameraWasDisconnectedReconnectItAndTryAgain"));
      return;
    }
    stream.current = source;
    track.addEventListener("ended", () => {
      stop();
      setProblem(c("theCameraWasDisconnectedReconnectItAndTryAgain"));
    }, { signal: controller.signal });
    const { deviceId, facingMode, height, frameRate } = track.getSettings();
    setQuality(height && frameRate ? `${height >= 720 ? "HD" : `${height}p`} • ${Math.round(frameRate)}fps` : c("cameraIsOn"));
    setMirrored((facingMode ?? selected.facing) === "user");
    setPhase("preview");
    recognize(selectedMode.current);

    // Camera labels and identifiers are available after the permission prompt.
    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    if (controller.signal.aborted) return;
    const otherCamera = devices.find((device) => device.kind === "videoinput" && device.deviceId && device.deviceId !== deviceId);
    if (otherCamera) {
      setAlternate({ facing: (facingMode ?? selected.facing) === "environment" ? "user" : "environment", deviceId: otherCamera.deviceId });
    }
  }

  function togglePause() {
    const next = advance(current.current, "tap");
    if (next.phase === "paused") {
      if (!asl.current) ai.current?.abort();
      runStep(next);
    } else if (current.current.phase === "paused") recognize(mode);
  }

  function changeMode(next: CameraMode) {
    selectedMode.current = next;
    setMode(next);
    recognize(next);
  }

  function switchCamera() {
    if (!alternate) return;
    setTarget(alternate);
    stop();
  }

  return { notSure, phase, problem, blocked, status, lostHands, label, candidates, step, hold, canvas: overlay.canvas, togglePause, mode, mirrored, quality, canSwitch: alternate !== null,
    attachVideo, allow, stop, switchCamera, changeMode, next: () => { if (current.current.phase === "results") recognize(mode); }, retry: () => recognize(mode) };
}
