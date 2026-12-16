import { leftoverCopy } from "../../../../../lib/i18n/leftover-copy";
import type { Locale } from "../../../../../lib/i18n/types";
import { useLocale } from "next-intl";
import { useT } from "../../../../../lib/i18n/client";
import { acquireCamera, cameraFailure, releaseCamera } from "../../../../../lib/camera-access";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { record } from "../../../../../lib/auth-session";
import { type CameraMode, captureCameraFrame, isCameraSessionExpired, isResting, openCameraStream, type SignRest, type StreamState } from "./camera-stream";
import type { SignLanguage } from "../../../../../lib/sign-languages";
import type { SignCandidate } from "../../../../../lib/sign-candidates";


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

export function useSignCamera(language: SignLanguage = "vsl") {
  const c = useT("communication");
  const locale = useLocale();
  const { request, isGuest } = useAppAccount();
  const [phase, setPhase] = useState<CameraPhase>("permission");
  const [problem, setProblem] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [status, setStatus] = useState<StreamState>();
  const [hands, setHands] = useState<number | null>(null);
  const [recognition, setRecognition] = useState<{ label: string | null; candidates: SignCandidate[]; notSure: boolean }>({ label: null, candidates: [], notSure: false });
  const { label, candidates, notSure } = recognition;
  const [resting, setResting] = useState(false);
  const [mode, setMode] = useState<CameraMode>("words");
  const selectedMode = useRef<CameraMode>("words");
  const [target, setTarget] = useState<CameraTarget>(defaultCamera);
  const [alternate, setAlternate] = useState<CameraTarget | null>(null);
  const [mirrored, setMirrored] = useState(true);
  const [quality, setQuality] = useState("");
  const camera = useRef<AbortController | null>(null);
  const ai = useRef<AbortController | null>(null);
  const rest = useRef<SignRest | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const attachVideo = useCallback((element: HTMLVideoElement | null) => {
    video.current = element;
    if (element) element.srcObject = stream.current;
  }, []);

  const release = useCallback(() => {
    camera.current?.abort();
    camera.current = null;
    ai.current?.abort();
    ai.current = null;
    releaseCamera(stream.current, video.current);
    stream.current = null;
  }, []);

  const endRest = useCallback(() => {
    rest.current = null;
    setResting(false);
  }, []);

  const stop = useCallback(() => {
    release();
    endRest();
    setPhase("permission");
    setStatus(undefined);
    setProblem(null);
    setBlocked(false);
    setRecognition({ label: null, candidates: [], notSure: false });
    setHands(null);
    setAlternate(null);
  }, [endRest, release]);

  useEffect(() => {
    const visibility = () => { if (document.hidden) stop(); };
    window.addEventListener("pagehide", stop);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pagehide", stop);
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

  function recognize(nextMode: CameraMode) {
    if (!stream.current || document.hidden) return;
    ai.current?.abort();
    const controller = new AbortController();
    ai.current = controller;
    endRest();
    setHands(null);
    setRecognition({ label: null, candidates: [], notSure: false });
    if (language === "asl") {
      setStatus("connecting");
      void import("../../../../../lib/asl/live").then(({startAsl}) => {
        if (controller.signal.aborted) return;
        return startAsl(() => video.current, controller.signal, {
          ready: () => setStatus("ready"),
          frame: (_frame, count) => {
            setHands(count);
            if (rest.current && !count) endRest();
          },
          result: (word, unsure, ranked) => {
            if (rest.current) endRest();
            setRecognition(current => current.candidates.length ? current : { label: word, candidates: ranked, notSure: unsure });
          },
          error: () => setStatus("offline"),
        });
      }).catch(() => { if (!controller.signal.aborted) setStatus("offline"); });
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
      capture: (sequence, timestamp) => video.current && !document.hidden
        ? captureCameraFrame(video.current, sequence, timestamp)
        : Promise.resolve(null),
      onState: (next) => {
        if (next === "expired") stop();
        setStatus(next);
      },
      onResult: (result) => {
        setHands(result.hands);
        if (rest.current) {
          if (isResting(rest.current, result.label, performance.now())) return;
          endRest();
        }
        if (result.label) setRecognition(current => current.candidates.length ? current : { label: result.label, candidates: result.candidates, notSure: false });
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

  /** The open stream goes on to the next sign. */
  function next() {
    if (!candidates.length) return;
    const now = performance.now();
    rest.current = { label: label ?? candidates[0].label, start: now, seen: now };
    setResting(true);
    setRecognition({ label: null, candidates: [], notSure: false });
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

  return { notSure, phase, problem, blocked, status, hands, label, candidates, resting, mode, mirrored, quality, canSwitch: alternate !== null,
    attachVideo, allow, stop, switchCamera, changeMode, next, retry: () => recognize(mode) };
}
