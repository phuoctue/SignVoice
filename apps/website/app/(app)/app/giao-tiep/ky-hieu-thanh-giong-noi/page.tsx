"use client";

import { useT } from "../../../../../lib/i18n/client";
import {
  BookmarkCheck, Check, ChevronDown, LoaderCircle, Pause, Play, Plus, RefreshCw, SlidersHorizontal, SwitchCamera, Trash2, Video, VideoOff, Volume2, X,
} from "lucide-react";
import { type CSSProperties, type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { useDismiss } from "../../../../../components/ui-app/use-dismiss";
import { signToSpeechPath } from "../../../../../lib/app-routes";
import { useLocale } from "next-intl";
import { localePath, unprefixedPath } from "../../../../../lib/i18n/types";
import { CommunicateHeader } from "../communicate-header";
import { useSaveConversation } from "../use-save-conversation";
import { ModalDialog } from "../../tu-dien/library-controls";
import type { CameraMode } from "./camera-stream";
import { dictionarySentence, selectVoice, voiceLocale, type Language, type SignLanguage } from "../../../../../lib/sign-languages";
import { record } from "../../../../../lib/auth-session";
import { nextSignSuggestions } from "../../../../../lib/sign-suggestions";
import { useSignCamera } from "./use-sign-camera";
import { captureDuration, defaultCaptureSeconds } from "./sign-flow";
import { SignGuideButton, SignGuideModal } from "./sign-guide-dialog";
import "./camera.css";

const startKey = "signvoice-camera-start";
const startAge = 15_000;

/** Whether the press that opened this document asked for the camera. It counts once. */
function takeStartPress() {
  try {
    const [pressed, sign, voice] = (window.sessionStorage.getItem(startKey) ?? "").split(":");
    window.sessionStorage.removeItem(startKey);
    if (unprefixedPath(window.location.pathname) === signToSpeechPath && Date.now() - Number(pressed) < startAge) {
      return { sign, voice };
    }
  } catch {
    return false;
  }
}

function FingerCountIcon({ count }: { count: 1 | 2 | 3 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={18}
      height={18}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="camera-finger-icon"
      aria-hidden="true"
    >
      {count === 1 && <>
        <path d="M10.5 13V4.5a1.5 1.5 0 0 1 3 0V12" />
        <path d="M13.5 11.5a1.4 1.4 0 0 1 2.8 0V13" />
        <path d="M16.3 12.6a1.3 1.3 0 0 1 2.2 1V16a6 6 0 0 1-11.2 3L5.6 15.5a1.4 1.4 0 0 1 2.1-1.8l2.8 2" />
      </>}
      {count === 2 && <>
        <path d="M9.6 13.2 8.2 5a1.5 1.5 0 0 1 3-.5l1 8" />
        <path d="M12.2 12.5 13.5 4.5a1.5 1.5 0 0 1 3 .5L15 13.2" />
        <path d="M15 12.8a1.4 1.4 0 0 1 2.7.9V16a6 6 0 0 1-11.2 3l-1.5-3.4a1.4 1.4 0 0 1 2.1-1.8l2.5 1.9" />
      </>}
      {count === 3 && <>
        <path d="M8.6 13.4 7.5 6.2a1.4 1.4 0 0 1 2.8-.4l.9 7.2" />
        <path d="M11.2 13V4.5a1.4 1.4 0 0 1 2.8 0V13" />
        <path d="M14 13l.9-7a1.4 1.4 0 0 1 2.8.4l-1 7.1" />
        <path d="M16.7 13.2a1.3 1.3 0 0 1 2.1 1.1V16a6 6 0 0 1-11.3 3l-1.4-3.3a1.4 1.4 0 0 1 2.1-1.7l.6.5" />
      </>}
    </svg>
  );
}

export default function SignToSpeechPage() {
  const c = useT("communication");
  const locale = useLocale();
const connectionErrors = {
  offline: c("unableToConnectToSignVoiceAICheckYourNetwork"),
  busy: c("theAIServiceIsBusyWaitAMomentAnd"),
  timeout: c("theAIServiceTookTooLongToRespondTry"),
} as const;
const modeLabels: Record<CameraMode, string> = {
  words: c("wordsPhrases"),
  letters: c("letters"),
  digits: c("digits"),
  all: c("all"),
};
const modes = Object.entries(modeLabels) as [CameraMode, string][];

const noHands = c("placeOneOrBothHandsInTheFrame");

  const { request, id } = useAppAccount();
  const settingsKey = id ? `signvoice.camera-settings:${id}` : null;
  const [captureSeconds, setCaptureSeconds] = useState(defaultCaptureSeconds);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [translationLanguage, setTranslationLanguage] = useState<Language>("vi");
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [signLanguage, setSignLanguage] = useState<SignLanguage>("vsl");
  const [voiceLanguage, setVoiceLanguage] = useState<Language>("vi");
  const sourceLanguage: Language = signLanguage === "asl" ? "en" : "vi";
  const camera = useSignCamera(signLanguage, word => addWord(word, true), captureSeconds);
  const [translated, setTranslated] = useState("");
  const [composed, setComposed] = useState<string | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [pendingSignLanguage, setPendingSignLanguage] = useState<SignLanguage | null>(null);
  const clearCancel = useRef<HTMLButtonElement>(null);
  const clearReturnFocus = useRef<HTMLElement | null>(null);
  const [translationMessage, setTranslationMessage] = useState("");
  const [translating, setTranslating] = useState(false);
  const translationRequest = useRef<AbortController | null>(null);
  const translationPrivacySeen = useRef(false);

  const [words, setWords] = useState<string[]>([]);
  const sentence = camera.status === "expired" ? [] : words;
  const [speechError, setSpeechError] = useState("");
  const conversation = useSaveConversation("SIGN_TO_SPEECH", { signLanguage, voiceLanguage });
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const grant = useRef<HTMLButtonElement>(null);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);
  const modeMenuRoot = useRef<HTMLDivElement>(null);
  const modeMenuTrigger = useRef<HTMLButtonElement>(null);
  const modeMenuPanel = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const modeMenuId = useId();
  const modeGroupId = useId();
  const signLangGroupId = useId();
  const voiceLangGroupId = useId();
  const translateLangGroupId = useId();
  const intro = camera.phase === "permission";
  const requesting = camera.phase === "requesting";
  const live = camera.phase === "preview";
  const { label, status, step, hold } = camera;
  const lost = step.phase === "capturing" && camera.lostHands;
  const paused = step.phase === "paused";
  const counting = step.phase === "countdown";
  const duration = step.duration ?? captureSeconds;
  const captureElapsed = step.phase === "capturing" ? duration - step.seconds : 0;
  const error = signLanguage === "asl" && status === "offline" ? c("aslError") : status && status in connectionErrors ? connectionErrors[status as keyof typeof connectionErrors] : undefined;
  const waiting = requesting ? c("waitingForCameraPermission")
    : status === "connecting" ? c("cameraIsOnConnectingToAI")
    : paused ? c("pausedResume") : counting ? c("countdown", { seconds: step.seconds })
    : step.phase === "capturing" ? c("captureNow", { seconds: step.seconds })
    : step.phase === "results" ? c("noMatch") : c("recognizingSigns");
  const pill = label ? c("signRecognized") : error ? c("tryAgain2") : lost ? c("noHandsDetected")
    : status === "connecting" ? c("connectingToAI") : camera.quality;
  const tone = label ? "success" : error ? "error" : lost ? "unclear" : undefined;
  const phrase = sentence.join(" ");
  const suggestions = status === "expired" ? [] : nextSignSuggestions(sentence, sourceLanguage);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const initialChangeMode = useRef(camera.changeMode);
  useEffect(() => {
    try {
      const scoped = settingsKey && window.localStorage.getItem(settingsKey);
      const saved = JSON.parse(scoped ?? window.localStorage.getItem("signvoice.camera-settings") ?? "null");
      setCaptureSeconds(captureDuration(scoped ? saved?.captureSeconds : undefined));
      if (saved && typeof saved === "object") {
        if (saved.signLanguage === "vsl" || saved.signLanguage === "asl") setSignLanguage(saved.signLanguage);
        if (saved.voiceLanguage === "vi" || saved.voiceLanguage === "en") setVoiceLanguage(saved.voiceLanguage);
        if (saved.translationLanguage === "vi" || saved.translationLanguage === "en") setTranslationLanguage(saved.translationLanguage);
        if (typeof saved.autoSpeak === "boolean") setAutoSpeak(saved.autoSpeak);
        if (["words", "letters", "digits", "all"].includes(saved.mode)) initialChangeMode.current(saved.mode);
      }
    } catch { /* Use defaults if storage is unavailable. */ }
    setLoadedKey(settingsKey);
  }, [settingsKey]);

  useEffect(() => {
    if (!settingsKey || loadedKey !== settingsKey) return;
    try {
      window.localStorage.setItem(settingsKey, JSON.stringify({
        mode: camera.mode, autoSpeak, signLanguage, voiceLanguage, translationLanguage, captureSeconds,
      }));
    } catch { /* Keep the current settings for this visit. */ }
  }, [loadedKey, settingsKey, camera.mode, autoSpeak, signLanguage, voiceLanguage, translationLanguage, captureSeconds]);

  const closeModeMenu = useCallback((returnFocus: boolean) => {
    setModeMenuOpen(false);
    if (returnFocus) modeMenuTrigger.current?.focus();
  }, []);

  useDismiss(modeMenuRoot, modeMenuOpen, (by) => closeModeMenu(by === "escape"));

  useEffect(() => {
    if (!modeMenuOpen) return;
    const selected = modeMenuPanel.current?.querySelector<HTMLElement>(
      '[role="option"][aria-selected="true"], button[aria-pressed="true"]',
    );
    selected?.focus({ preventScroll: true });
  }, [modeMenuOpen]);

  function selectMode(next: CameraMode) {
    camera.changeMode(next);
    closeModeMenu(true);
  }

  function onModeKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]'));
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (at < 0 || items.length === 0) return;
    let next: number | undefined;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (at + 1) % items.length;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (at - 1 + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    items[next]?.focus();
  }

  const stopReading = useCallback(() => {
    if (!utterance.current) return;
    utterance.current = null;
    window.speechSynthesis.cancel();
  }, []);

  const cancelTranslation = useCallback(() => {
    translationRequest.current?.abort();
    translationRequest.current = null;
    setTranslating(false);
  }, []);

  const clearTranslation = useCallback(() => {
    cancelTranslation();
    setTranslated("");
    setComposed(null);
    setTranslationMessage("");
  }, [cancelTranslation]);

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) { cancelTranslation(); stopReading(); } };
    window.addEventListener("pagehide", stopReading);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      translationRequest.current?.abort();
      window.removeEventListener("pagehide", stopReading);
      document.removeEventListener("visibilitychange", onVisibility);
      stopReading();
    };
  }, [cancelTranslation, stopReading]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (intro) grant.current?.focus();
    else workspaceHeading.current?.focus();
  }, [intro]);

  const allow = useRef(camera.allow);
  allow.current = camera.allow;
  const [startRequested, setStartRequested] = useState(false);
  useEffect(() => {
    const press = takeStartPress();
    if (!press) return;
    if (press.sign === "asl" || press.sign === "vsl") setSignLanguage(press.sign);
    if (press.voice === "en" || press.voice === "vi") setVoiceLanguage(press.voice);
    setStartRequested(true);
  }, []);
  useEffect(() => { if (startRequested) void allow.current(); }, [startRequested]);

  function start() {
    moveFocus.current = true;
    if (unprefixedPath(window.location.pathname) === signToSpeechPath) {
      void camera.allow();
      return;
    }
    // Only the camera document may use the camera, so the plain route hands the press over to it.
    try {
      window.sessionStorage.setItem(startKey, [Date.now(), signLanguage, voiceLanguage].join(":"));
    } catch { /* The button there starts the camera. */ }
    window.location.assign(localePath(signToSpeechPath, locale));
  }

  function changeSentence(next: string[]) {
    stopReading();
    conversation.forget();
    clearTranslation();
    setWords(next);
  }

  function cancelClear() {
    setClearOpen(false);
    setPendingSignLanguage(null);
  }

  function changeSignLanguage(value: SignLanguage) {
    camera.stop();
    changeSentence([]);
    setSpeechError("");
    setSignLanguage(value);
  }

  function addWord(word: string, focusResult = false) {
    if (status === "expired") return;
    changeSentence([...sentence, word]);
    camera.next();
    if (focusResult) resultHeading.current?.focus({ preventScroll: true });
  }

  function onCandidateKey(event: globalThis.KeyboardEvent) {
    const target = event.target as HTMLElement;
    if (!target.closest(".camera-result-card")) return;
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || modeMenuOpen
      || target.closest("input, select, textarea, [contenteditable=true]")) return;
    const candidate = /^[123]$/.test(event.key) ? camera.candidates[Number(event.key) - 1] : undefined;
    if (!candidate) return;
    event.preventDefault();
    addWord(candidate.label, true);
  }

  useEffect(() => {
    window.addEventListener("keydown", onCandidateKey);
    return () => window.removeEventListener("keydown", onCandidateKey);
  });

  const speak = useCallback((text: string, language: Language) => {
    setSpeechError(language === "vi" && voiceLanguage === "en" ? c("usingVietnameseVoice") : "");
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      setSpeechError(c("thisBrowserDoesNotSupportReadingAloud"));
      return;
    }
    stopReading();
    const reading = new SpeechSynthesisUtterance(text);
    const voice = selectVoice(window.speechSynthesis.getVoices(), language);
    reading.lang = voiceLocale(language);
    if (voice) reading.voice = voice;
    reading.onend = () => { if (utterance.current === reading) utterance.current = null; };
    reading.onerror = () => {
      if (utterance.current !== reading) return;
      utterance.current = null;
      setSpeechError(language === "en" ? c("speechFailed") : c("unableToPlaySpeechCheckTheVolumeAndVietnamese"));
    };
    utterance.current = reading;
    window.speechSynthesis.speak(reading);
  }, [stopReading, c, voiceLanguage]);

  const speakWords = useCallback((items: readonly string[]) => {
    const text = dictionarySentence(items, sourceLanguage, voiceLanguage);
    if (text !== null) speak(text, voiceLanguage);
    else if (sourceLanguage === "vi") speak(items.join(" "), sourceLanguage);
    else setSpeechError(c("missingWord"));
  }, [sourceLanguage, voiceLanguage, speak, c]);
  useEffect(() => {
    if (label && autoSpeak) speakWords([label]);
  }, [autoSpeak, label, speakWords]);

  useEffect(() => {
    if (status === "expired") { clearTranslation(); stopReading(); }
  }, [status, clearTranslation, stopReading]);

  async function composeSentence() {
    if (!phrase || translating || status === "expired") return;
    clearTranslation();
    stopReading();
    const controller = new AbortController();
    translationRequest.current = controller;
    setTranslating(true);
    const mappedWords = sentence.map(word => dictionarySentence([word], sourceLanguage, "vi"));
    const fallback = mappedWords.map((word, index) => word ?? `[ASL: ${sentence[index]}]`).join(" ");
    if (mappedWords.some(word => word === null)) {
      setComposed(fallback);
      cancelTranslation();
      return;
    }
    try {
      const result = await request("/sign-ai/v1/compose", raw => {
        const value = record(raw);
        if (typeof value?.text !== "string" || value.text.length > 3000 || typeof value.used_lm !== "boolean") throw new Error("Invalid composition");
        return { text: value.text.trim(), usedLm: value.used_lm, status: value.status };
      }, { method: "POST", body: { words: mappedWords }, signal: controller.signal, timeoutMs: 18000 });
      if (controller.signal.aborted) return;
      const unavailable = !result.text || result.status === "empty" || result.status === "lm_unavailable";
      setComposed(unavailable ? fallback : result.text);
      if (unavailable || !result.usedLm) setTranslationMessage(c("composeFallback"));
    } catch {
      if (controller.signal.aborted) return;
      setComposed(fallback);
      setTranslationMessage(c("composeFallback"));
    } finally {
      if (translationRequest.current === controller) { translationRequest.current = null; setTranslating(false); }
    }
  }

  const hasUnmappedGloss = composed !== null && sentence.some(word =>
    dictionarySentence([word], sourceLanguage, "vi") === null && composed.includes(`[ASL: ${word}]`));

  async function translateSentence() {
    if (hasUnmappedGloss || !composed?.trim() || translating || status === "expired") return;
    if (!translationPrivacySeen.current) {
      if (!window.confirm(c("translatePrivacy"))) return;
      translationPrivacySeen.current = true;
    }
    translationRequest.current?.abort();
    setTranslated("");
    setTranslationMessage("");
    stopReading();
    const controller = new AbortController();
    translationRequest.current = controller;
    setTranslating(true);
    try {
      const text = await request("/api/v1/sign-translate", raw => {
        const value = record(raw)?.text;
        if (typeof value !== "string" || !value.trim()) throw new Error("Invalid translation");
        return value;
      }, {method:"POST", body:{words:composed.trim().split(/\s+/), from:"vi", to:"en"}, signal:controller.signal, timeoutMs:18000});
      if (controller.signal.aborted) return;
      setTranslated(text);
      speak(text, "en");
    } catch {
      if (controller.signal.aborted) return;
      setTranslationMessage(c("fallback"));
    } finally {
      if (translationRequest.current === controller) {translationRequest.current = null; setTranslating(false);}
    }
  }

  const statusLabel = label ? c("recognized") : error ? c("aINotConnected") : lost ? c("signUnclear") : c("waitingForResults");
  const livePill = pill ?? c("waitingForResults");
  const emptyResults = live && !error && step.phase === "results" && camera.candidates.length === 0;

  return (
    <div className="comm-page camera-page" data-testid="sign-to-speech-page">
      <CommunicateHeader mode="camera" />

      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {requesting ? waiting : camera.candidates.length ? c("candidateResultsReady", { signs: camera.candidates.slice(0, 3).map(candidate => candidate.label).join(", ") }) : live && !error ? (lost ? noHands : waiting) : ""}
      </p>
      <SignGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <div className="comm-grid comm-grid-camera">
        <section className="comm-card camera-card" aria-labelledby="camera-heading">
          <h2 id="camera-heading" className="sr-only" ref={workspaceHeading} tabIndex={-1}>{c("signSpeech")}</h2>
          <div className="camera-controls">
            {status === "expired" && <div className="comm-alert" role="alert">
              <strong>{c("sessionExpired")}</strong><p>{c("signInAgainToUseTheCamera")}</p>
            </div>}
            {camera.problem && <div className="comm-alert" role="alert">
              <strong>{c("unableToOpenTheCamera")}</strong>
              <p>{camera.problem}</p>
              {camera.blocked && (
                <ol className="camera-alert-steps">
                  <li>{c("openSignVoiceViaHTTPS")}</li>
                  <li>{c("pressAllowCameraThenChooseAllowInTheBrowser")}</li>
                  <li>{c("ifYouPreviouslySelectedBlockOpenTheIconBeside")}</li>
                  <li>{c("checkCameraPermissionsInYourOperatingSystemSettingsIf")}</li>
                </ol>
              )}
            </div>}
            <div className="camera-controls-bar">
              <div className="camera-actions">
                {live ? <>
                  <button type="button" className="comm-btn comm-btn-primary" disabled={status === "connecting"} onClick={camera.retry}>
                    <RefreshCw size={16} aria-hidden="true" />{c("tryAgain")}</button>
                  <button type="button" className="comm-btn comm-btn-outline" onClick={() => {
                    moveFocus.current = true; stopReading(); camera.stop();
                  }}><VideoOff size={16} aria-hidden="true" />{c("stopCamera")}</button>
                </> : <button ref={grant} type="button" className="comm-btn comm-btn-primary" disabled={requesting || status === "expired"} onClick={start}>
                  <Video size={16} aria-hidden="true" />{c("allowCamera")}</button>}
              </div>
              <SignGuideButton onClick={() => setGuideOpen(true)} />
              <div ref={modeMenuRoot} className="camera-mode-popover">
                <button
                  ref={modeMenuTrigger}
                  type="button"
                  className="camera-mode-trigger"
                  data-testid="camera-mode-trigger"
                  data-open={modeMenuOpen}
                  aria-label={c("recognitionSettings")}
                  title={c("recognitionSettings")}
                  aria-expanded={modeMenuOpen}
                  aria-controls={modeMenuOpen ? modeMenuId : undefined}
                  onClick={() => {
                    if (modeMenuOpen) closeModeMenu(true);
                    else setModeMenuOpen(true);
                  }}
                >
                  <span className="camera-mode-trigger-label">
                    <SlidersHorizontal size={17} aria-hidden="true" />
                    <span className="camera-mode-trigger-text">{c("recognitionSettings")}</span>
                  </span>
                  <ChevronDown size={16} className="camera-mode-chevron" aria-hidden="true" />
                </button>
                {modeMenuOpen && (
                  <div ref={modeMenuPanel} id={modeMenuId} className="camera-mode-panel" data-testid="camera-mode-panel" role="dialog" aria-label={c("recognitionSettings")}>
                    <div className="camera-settings-head">
                      <strong>{c("recognitionSettings")}</strong>
                      <button type="button" className="comm-icon-btn" aria-label={c("close")} onClick={() => closeModeMenu(true)}>
                        <X size={18} aria-hidden="true" />
                      </button>
                    </div>
                    <div className="camera-settings-group">
                      <span className="camera-settings-group-title">{c("settingsRecognitionGroup")}</span>
                      {signLanguage === "vsl" && (
                        <div className="camera-settings-field">
                          <span id={modeGroupId} className="camera-mode-section-label">{c("recognitionMode")}</span>
                          <div className="camera-segment-grid" role="listbox" aria-labelledby={modeGroupId} onKeyDown={onModeKeyDown}>
                            {modes.map(([value, name]) => {
                              const selected = camera.mode === value;
                              return (
                                <button
                                  key={value}
                                  type="button"
                                  role="option"
                                  aria-selected={selected}
                                  className="camera-segment-btn"
                                  data-testid={`camera-mode-option-${value}`}
                                  onClick={() => selectMode(value)}
                                >
                                  {selected && <Check size={15} aria-hidden="true" />}
                                  <span>{name}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <label className="camera-settings-field">
                        <span className="camera-mode-section-label">{c("captureDuration")}</span>
                        <select className="camera-segment-btn" value={captureSeconds}
                          onChange={event => setCaptureSeconds(captureDuration(Number(event.target.value)))}>
                          {Array.from({ length: 9 }, (_, i) => 2 + i / 2).map(seconds => (
                            <option key={seconds} value={seconds}>{c("captureSeconds", { seconds })}</option>
                          ))}
                        </select>
                      </label>
                      <div className="camera-settings-field">
                        <span id={signLangGroupId} className="camera-mode-section-label">{c("signLanguage")}</span>
                        <fieldset className="camera-segment-grid" aria-labelledby={signLangGroupId}>
                          {(["vsl", "asl"] as const).map((value) => {
                            const selected = signLanguage === value;
                            return (
                              <button
                                key={value}
                                type="button"
                                aria-pressed={selected}
                                className="camera-segment-btn"
                                disabled={requesting || status === "expired" || conversation.saving}
                                onClick={() => {
                                  if (selected) return;
                                  if (sentence.length || composed !== null) {
                                    clearReturnFocus.current = modeMenuTrigger.current;
                                    setPendingSignLanguage(value);
                                    closeModeMenu(false);
                                    setClearOpen(true);
                                  } else changeSignLanguage(value);
                                }}
                              >
                                {selected && <Check size={15} aria-hidden="true" />}
                                <span>{value.toUpperCase()}</span>
                              </button>
                            );
                          })}
                        </fieldset>
                      </div>
                    </div>

                    <div className="camera-settings-group">
                      <span className="camera-settings-group-title">{c("settingsSpeechGroup")}</span>
                      <div className="camera-settings-field">
                        <span id={translateLangGroupId} className="camera-mode-section-label">{c("translationLanguage")}</span>
                        <fieldset className="camera-segment-grid" aria-labelledby={translateLangGroupId}>
                          {([["vi", c("vietnameseVoice")], ["en", "English"]] as const).map(([value, name]) => {
                            const selected = translationLanguage === value;
                            return (
                              <button
                                key={value}
                                type="button"
                                aria-pressed={selected}
                                lang={value}
                                className="camera-segment-btn"
                                onClick={() => {
                                  if (selected) return;
                                  stopReading();
                                  cancelTranslation();
                                  setTranslationLanguage(value);
                                }}
                              >
                                {selected && <Check size={15} aria-hidden="true" />}
                                <span>{name}</span>
                              </button>
                            );
                          })}
                        </fieldset>
                      </div>
                      <div className="camera-settings-field">
                        <span id={voiceLangGroupId} className="camera-mode-section-label">{c("voiceLanguage")}</span>
                        <fieldset className="camera-segment-grid" aria-labelledby={voiceLangGroupId}>
                          {([["vi", c("vietnameseVoice")], ["en", "English"]] as const).map(([value, name]) => {
                            const selected = voiceLanguage === value;
                            return (
                              <button
                                key={value}
                                type="button"
                                aria-pressed={selected}
                                lang={value}
                                className="camera-segment-btn"
                                disabled={conversation.saving}
                                onClick={() => {
                                  if (selected) return;
                                  stopReading();
                                  cancelTranslation();
                                  conversation.forget();
                                  setSpeechError("");
                                  setVoiceLanguage(value);
                                }}
                              >
                                {selected && <Check size={15} aria-hidden="true" />}
                                <span>{name}</span>
                              </button>
                            );
                          })}
                        </fieldset>
                      </div>
                      <div className="camera-mode-switches">
                        <label className="camera-switch">
                          <span>{c("readResultsAloud")}</span>
                          <input type="checkbox" checked={autoSpeak} onChange={(event) => setAutoSpeak(event.currentTarget.checked)} />
                        </label>
                      </div>
                    </div>
                    <p className="camera-language-note">{signLanguage === "asl" && c("aslPrivacy")} {c("composePrivacy")} {c("translatePrivacy")}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="camera-preview" data-phase={step.phase} data-testid="camera-preview">
            {live ? <video ref={camera.attachVideo} autoPlay muted playsInline disablePictureInPicture disableRemotePlayback aria-label={c("cameraPreview")}
                className={camera.mirrored ? "camera-mirrored" : undefined} /> : <div className="camera-guide">
              <span className="camera-guide-icon">
                {requesting ? <LoaderCircle size={24} aria-hidden="true" /> : <Video size={24} aria-hidden="true" />}
              </span>
              <strong>{requesting ? waiting : c("allowCameraAccess")}</strong>
              <p>{c("centerYourHandsAndUpperBodyInTheFrame")}</p>
            </div>}
            {live && <canvas ref={camera.canvas} aria-label={c("handSkeleton")} className={camera.mirrored ? "camera-mirrored" : undefined} />}
            <div className="camera-frame" aria-hidden="true" />
            {live && <span className="camera-pill" data-testid="camera-status-pill" data-tone={tone}>{livePill}</span>}
            {counting && (
              <button
                type="button"
                className="camera-countdown"
                data-state="countdown"
                data-testid="camera-countdown"
                aria-label={c("countdown", { seconds: step.seconds })}
                onClick={camera.togglePause}
              >
                <span
                  className="camera-countdown-dial"
                  key={step.seconds}
                  style={{ "--countdown-fraction": String(step.seconds / 3) } as CSSProperties}
                >
                  <svg className="camera-countdown-ring" viewBox="0 0 100 100" aria-hidden="true">
                    <circle className="camera-countdown-track" cx="50" cy="50" r="44" />
                    <circle className="camera-countdown-arc" cx="50" cy="50" r="44" />
                  </svg>
                  <strong className="camera-countdown-num">{step.seconds}</strong>
                </span>
                <span className="camera-countdown-chip">
                  <Pause size={13} aria-hidden="true" />
                  <span>{c("tapPause")}</span>
                </span>
              </button>
            )}
            {paused && (
              <button
                type="button"
                className="camera-countdown"
                data-state="paused"
                data-testid="camera-paused"
                onClick={camera.togglePause}
              >
                <span className="camera-paused-badge">
                  <span className="camera-paused-icon" aria-hidden="true">
                    <Play size={18} />
                  </span>
                  <span className="camera-paused-text">{c("pausedResume")}</span>
                </span>
              </button>
            )}
            {step.phase === "capturing" && (
              <div
                className="camera-capturing"
                data-testid="camera-capturing"
                style={{ "--capture-duration": `${duration}s`, "--capture-step": String(captureElapsed / duration) } as CSSProperties}
              >
                <div className="camera-capturing-row">
                  <span className="camera-rec-dot" aria-hidden="true" />
                  <span className="camera-capturing-label">{c("recording")}</span>
                  <span className="camera-capturing-sec">{step.seconds}s</span>
                </div>
                <div
                  className="camera-capture-bar"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={duration}
                  aria-valuenow={captureElapsed}
                  aria-label={c("captureNow", { seconds: step.seconds })}
                >
                  <span className="camera-capture-fill" />
                </div>
              </div>
            )}
            {step.phase === "recognising" && (
              <div className="camera-capturing camera-capturing-busy" data-testid="camera-recognising">
                <div className="camera-capturing-row">
                  <LoaderCircle size={15} aria-hidden="true" />
                  <span className="camera-capturing-label">{c("recognizingSigns")}</span>
                </div>
              </div>
            )}
            {live && <div className="camera-tools">
              {camera.canSwitch && <button type="button" aria-label={c("switchCamera")} title={c("switchCamera")} onClick={() => {
                moveFocus.current = true; stopReading(); camera.switchCamera();
              }}><SwitchCamera aria-hidden="true" /></button>}
            </div>}
          </div>
        </section>

        <section className="comm-card camera-result-card" aria-labelledby="camera-result-heading">
          <div className="comm-card-head camera-result-card-head">
            <h2 id="camera-result-heading" ref={resultHeading} tabIndex={-1}>{c("resultsSentenceBuilder")}</h2>
            {!live && <span className="camera-status-pill" data-testid="camera-status-pill" data-tone={tone}>{statusLabel}</span>}
          </div>

          <div className="camera-candidates-section" data-empty={camera.candidates.length === 0 ? "true" : undefined}>
            <div className="camera-result" data-tone={tone}>
              <div className="camera-result-main">
                <span className="sr-only">{c("latestRecognizedSign")}</span>
                <p lang={sourceLanguage} className="camera-word" data-testid={label ? "camera-result" : undefined}>{label ?? "—"}</p>
                {error ? <p className="camera-result-hint" role="alert">{error}</p>
                  : live && !emptyResults && camera.candidates.length === 0 && <p className="camera-result-hint">{lost ? noHands : waiting}</p>}
                {error && <AppLink href="/app/tu-dien">{c("openDictionary")}</AppLink>}
              </div>
              <div className="camera-result-actions">
                <button type="button" className="comm-btn comm-btn-primary" aria-disabled={!label} onClick={() => {
                  if (!label) return;
                  addWord(label);
                }}>
                  <Plus size={16} aria-hidden="true" />{c("addToSentence")}</button>
                {label && <button type="button" className="comm-icon-btn" aria-label={voiceLanguage === "vi" ? c("readInVietnamese") : c("readEnglish")} title={voiceLanguage === "vi" ? c("readInVietnamese") : c("readEnglish")} onClick={() => speakWords([label])}>
                  <Volume2 size={18} aria-hidden="true" />
                </button>}
              </div>
            </div>

            {emptyResults && (
              <div className="camera-retry-hint" role="status" data-testid="camera-retry-hint">
                <p>{c("noMatch")}</p>
                <button type="button" className="comm-btn comm-btn-outline comm-btn-small" onClick={camera.retry}>
                  <RefreshCw size={14} aria-hidden="true" />{c("tryAgain")}
                </button>
              </div>
            )}

            {camera.candidates.length > 0 && <>
              <fieldset className="camera-candidates" lang={sourceLanguage} aria-label={c("recognitionCandidates")}>
                {camera.candidates.slice(0, 3).map((candidate, index) => {
                  const rank = (index + 1) as 1 | 2 | 3;
                  const choosing = hold?.rank === rank;
                  const pct = candidate.score === null ? null : Math.round(candidate.score * 100);
                  return (
                    <button
                      type="button"
                      key={candidate.label}
                      className="camera-candidate"
                      data-rank={rank}
                      data-choosing={choosing ? "true" : undefined}
                      style={choosing ? ({ "--hold-progress": String(hold.progress) } as CSSProperties) : undefined}
                      aria-keyshortcuts={String(rank)}
                      data-testid={`camera-candidate-${rank}`}
                      onClick={() => addWord(candidate.label, true)}
                    >
                      <span className="camera-candidate-fill" aria-hidden="true" />
                      <span className="camera-candidate-head">
                        <span className="camera-candidate-badge" aria-hidden="true">
                          <FingerCountIcon count={rank} />
                          <span className="camera-candidate-rank">{rank}</span>
                        </span>
                        <span className="camera-candidate-score">{pct === null ? "—" : `${pct}%`}</span>
                      </span>
                      <strong className="camera-candidate-word">{candidate.label}</strong>
                      <span className="camera-confidence" aria-hidden="true">
                        <span style={{ width: `${(candidate.score ?? 0) * 100}%` }} />
                      </span>
                      {choosing && (
                        <span
                          className="camera-hold"
                          role="progressbar"
                          aria-label={c("fingerHint")}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round(hold.progress * 100)}
                        >
                          <span className="camera-hold-bar" />
                        </span>
                      )}
                      <span className="sr-only">{rank}. {c("addToSentence")}</span>
                    </button>
                  );
                })}
              </fieldset>
              {camera.notSure && <p className="camera-score-note">{c("modelScoreHint")}</p>}

            </>}
          </div>

          {sentence.length > 0 && suggestions.length > 0 && <section className="camera-suggestions" aria-labelledby="camera-suggestions-heading">
            <h3 id="camera-suggestions-heading" className="sr-only">{c("nextWordSuggestions")}</h3>
            <div className="camera-suggestion-chips camera-suggestion-row" lang={sourceLanguage} data-testid="camera-suggestions">
              <span className="camera-suggestion-label" aria-hidden="true">{c("nextWordSuggestions")}</span>
              {suggestions.map(word => <button type="button" key={word} onClick={() => addWord(word)}>
                <Plus size={14} aria-hidden="true" />{word}<span className="sr-only">{c("addToSentence")}</span>
              </button>)}
            </div>
          </section>}

          <div className="camera-sentence">
            <div className="camera-sentence-head">
              <h3>{c("sentenceCount", { count: sentence.length })}</h3>
              {sentence.length > 0 && <button type="button" className="comm-text-danger" onClick={() => { clearReturnFocus.current = null; setClearOpen(true); }}>
                <Trash2 size={14} aria-hidden="true" />{c("clearSentence")}</button>}
            </div>
            <div className="camera-chips" lang={sourceLanguage}>
              {sentence.length === 0 ? <p>{c("noWordsYetPressAddToSentenceToBuild")}</p>
                : sentence.map((word, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: The same word may repeat, so its position identifies it.
                  <button key={`${index}:${word}`} type="button" title={c("pressToRemoveThisPhrase")} onClick={() => changeSentence(sentence.filter((_, at) => at !== index))}>
                    {word}<X size={14} aria-hidden="true" /><span className="sr-only">{c("removeFromSentence")}</span>
                  </button>
                ))}
            </div>
            <p className="sr-only" role="status" aria-atomic="true">{phrase && c("currentSentence2", { sentence: phrase })}</p>
          </div>

          {conversation.savedId && <div className="comm-saved-banner" role="status" data-testid="communicate-saved-banner">
            <span>{c("sentenceSavedToConversationHistory")}</span>
            <AppLink href={`/app/hoi-thoai/${conversation.savedId}`}>{c("viewConversationDetails")}</AppLink>
          </div>}
          {speechError && <p className="comm-alert" role="alert">{speechError}</p>}

          <ModalDialog open={clearOpen} onClose={cancelClear} ariaLabel={c("clearSentence")} initialFocusRef={clearCancel} returnFocusRef={clearReturnFocus}>
            <h2>{c("clearSentence")}</h2>
            <p>{c("clearSentenceConfirm")}</p>
            <div className="camera-result-footer">
              <button ref={clearCancel} type="button" className="comm-btn comm-btn-outline" onClick={cancelClear}>{c("cancelClearSentence")}</button>
              <button type="button" className="comm-btn comm-btn-primary" onClick={() => {
                clearReturnFocus.current = pendingSignLanguage ? modeMenuTrigger.current : resultHeading.current;
                if (pendingSignLanguage) changeSignLanguage(pendingSignLanguage);
                else changeSentence([]);
                cancelClear();
              }}>{c("confirmClearSentence")}</button>
            </div>
          </ModalDialog>
          {composed !== null && phrase && status !== "expired" && <label className="camera-translation">
            {c("composedSentence")} {c("editable")}
            <textarea value={composed} lang="vi" rows={3} maxLength={3000} style={{ display: "block", width: "100%", font: "inherit", color: "inherit", background: "var(--ui-surface)", resize: "vertical" }} onChange={event => {
              translationRequest.current?.abort(); translationRequest.current = null; setTranslating(false);
              stopReading(); conversation.forget(); setTranslated(""); setTranslationMessage(""); setComposed(event.currentTarget.value);
            }} />
          </label>}
          {translated && phrase && <p className="camera-translation" lang="en" role="status">{translated}</p>}
          {hasUnmappedGloss && <p role="status">{c("unmappedAslGloss")}</p>}
          {translationMessage && <p role="status">{translationMessage}</p>}
          <div className="camera-result-footer">
            <button type="button" className="comm-btn comm-btn-primary camera-footer-primary" disabled={!phrase || hasUnmappedGloss || (composed !== null && !composed.trim())} onClick={() => composed !== null ? (voiceLanguage === "en" && translated ? speak(translated, "en") : speak(composed, "vi")) : speakWords(sentence)}>
              <Volume2 size={16} aria-hidden="true" />{c("playSpeech")}</button>
            <button type="button" className="comm-btn comm-btn-outline" disabled={!phrase || (composed !== null && !composed.trim()) || conversation.saving} data-testid="communicate-save-history"
              onClick={() => void conversation.save(composed?.trim() ?? phrase)}>
              <BookmarkCheck size={16} aria-hidden="true" />{conversation.saving ? c("saving") : c("saveConversation")}
            </button>
            <button type="button" className="comm-btn comm-btn-outline" disabled={!phrase || sentence.length > 120 || translating} onClick={composeSentence}>
              {translating ? c("translating") : c("translateSentence")}
            </button>
            {translationLanguage === "en" && composed !== null && <button type="button" className="comm-btn comm-btn-outline" disabled={hasUnmappedGloss || !composed.trim() || composed.trim().split(/\s+/).length > 40 || translating} onClick={translateSentence}>{c("translateComposedSentence")}</button>}
          </div>
        </section>
      </div>
    </div>
  );
}
