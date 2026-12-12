"use client";

import { useT } from "../../../../../lib/i18n/client";
import {
  BookmarkCheck, Check, ChevronDown, LoaderCircle, Plus, RefreshCw, Shield, SlidersHorizontal, SwitchCamera, Trash2, Video, VideoOff, Volume2, Waypoints, X,
} from "lucide-react";
import { type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { AppLink } from "../../../../../components/app-link";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { useDismiss } from "../../../../../components/ui-app/use-dismiss";
import { signToSpeechPath } from "../../../../../lib/app-routes";
import { useLocale } from "next-intl";
import { localePath, unprefixedPath } from "../../../../../lib/i18n/types";
import { CommunicateHeader } from "../communicate-header";
import { useSaveConversation } from "../use-save-conversation";
import type { CameraMode } from "./camera-stream";
import { dictionarySentence, selectVoice, voiceLocale, type Language, type SignLanguage } from "../../../../../lib/sign-languages";
import { record } from "../../../../../lib/auth-session";
import { useSignCamera } from "./use-sign-camera";
import "./camera.css";

const skeletonKey = "signvoice-camera-skeleton";
const guideSeenBaseKey = "signvoice.camera-guide-seen";
const startKey = "signvoice-camera-start";
const startAge = 15_000;

function guideSeenStorageKey(accountId?: string | null) {
  return accountId ? `${guideSeenBaseKey}:${accountId}` : guideSeenBaseKey;
}

function readGuideSeen(accountId?: string | null) {
  try {
    return window.localStorage.getItem(guideSeenStorageKey(accountId)) === "1"
      || window.localStorage.getItem(guideSeenBaseKey) === "1";
  } catch {
    return false;
  }
}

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
    const [pressed, sign, voice] = (window.sessionStorage.getItem(startKey) ?? "").split(":");
    window.sessionStorage.removeItem(startKey);
    if (unprefixedPath(window.location.pathname) === signToSpeechPath && Date.now() - Number(pressed) < startAge) {
      return { sign, voice };
    }
  } catch {
    return false;
  }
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

const addedHint = c("addedLowerYourHandsOrMoveOnToThe");
const noHands = c("placeOneOrBothHandsInTheFrame");

  const { id: accountId, request } = useAppAccount();
  // Only drawn after a click, so the server value cannot cause a hydration mismatch.
  const [skeleton, setSkeleton] = useState(() => typeof window === "undefined" || readSkeleton());
  const [openCv, setOpenCv] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [guideSeen, setGuideSeen] = useState(true);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [signLanguage, setSignLanguage] = useState<SignLanguage>("vsl");
  const [voiceLanguage, setVoiceLanguage] = useState<Language>("vi");
  const sourceLanguage: Language = signLanguage === "asl" ? "en" : "vi";
  const camera = useSignCamera(skeleton, signLanguage);
  const [translated, setTranslated] = useState("");
  const [translationMessage, setTranslationMessage] = useState("");
  const [translating, setTranslating] = useState(false);
  const translationRequest = useRef<AbortController | null>(null);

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
  const intro = camera.phase === "permission";
  const requesting = camera.phase === "requesting";
  const live = camera.phase === "preview";
  const { label, resting, status } = camera;
  const lost = status === "ready" && camera.hands === 0 && !label && !resting;
  const error = signLanguage === "asl" && status === "offline" ? c("aslError") : status && status in connectionErrors ? connectionErrors[status as keyof typeof connectionErrors] : undefined;
  const waiting = requesting ? c("waitingForCameraPermission")
    : status === "connecting" ? c("cameraIsOnConnectingToAI") : resting ? addedHint : c("recognizingSigns");
  const pill = label ? c("signRecognized") : error ? c("tryAgain2") : lost ? c("noHandsDetected")
    : status === "connecting" ? c("connectingToAI") : camera.quality;
  const tone = label ? "success" : error ? "error" : lost ? "unclear" : undefined;
  const phrase = sentence.join(" ");
  const activeModeLabel = signLanguage === "asl" ? "ASL" : modeLabels[camera.mode];

  useEffect(() => {
    setGuideSeen(readGuideSeen(accountId));
  }, [accountId]);

  const closeModeMenu = useCallback((returnFocus: boolean) => {
    setModeMenuOpen(false);
    if (returnFocus) modeMenuTrigger.current?.focus();
  }, []);

  useDismiss(modeMenuRoot, modeMenuOpen, (by) => closeModeMenu(by === "escape"));

  useEffect(() => {
    if (!modeMenuOpen) return;
    const selected = modeMenuPanel.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]');
    selected?.focus({ preventScroll: true });
  }, [modeMenuOpen]);

  function dismissGuide() {
    setGuideSeen(true);
    try {
      window.localStorage.setItem(guideSeenStorageKey(accountId), "1");
    } catch { /* Dismissed for this visit. */ }
  }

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

  const clearTranslation = useCallback(() => {
    translationRequest.current?.abort();
    translationRequest.current = null;
    setTranslating(false);
    setTranslated("");
    setTranslationMessage("");
  }, []);

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) { clearTranslation(); stopReading(); } };
    window.addEventListener("pagehide", stopReading);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      translationRequest.current?.abort();
      window.removeEventListener("pagehide", stopReading);
      document.removeEventListener("visibilitychange", onVisibility);
      stopReading();
    };
  }, [clearTranslation, stopReading]);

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
    if (press.sign === "asl") setSignLanguage("asl");
    if (press.voice === "en") setVoiceLanguage("en");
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

  function toggleSkeleton() {
    setSkeleton(!skeleton);
    try {
      window.localStorage.setItem(skeletonKey, skeleton ? "off" : "on");
    } catch { /* The choice lasts for this visit. */ }
  }

  function changeSentence(next: string[]) {
    stopReading();
    conversation.forget();
    clearTranslation();
    setWords(next);
  }

  const speak = useCallback((text: string) => {
    setSpeechError("");
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      setSpeechError(c("thisBrowserDoesNotSupportReadingAloud"));
      return;
    }
    stopReading();
    const reading = new SpeechSynthesisUtterance(text);
    reading.lang = voiceLocale(voiceLanguage);
    const voice = selectVoice(window.speechSynthesis.getVoices(), voiceLanguage);
    if (voice) reading.voice = voice;
    reading.onend = () => { if (utterance.current === reading) utterance.current = null; };
    reading.onerror = () => {
      if (utterance.current !== reading) return;
      utterance.current = null;
      setSpeechError(voiceLanguage === "en" ? c("speechFailed") : c("unableToPlaySpeechCheckTheVolumeAndVietnamese"));
    };
    utterance.current = reading;
    window.speechSynthesis.speak(reading);
  }, [stopReading, c, voiceLanguage]);

  const speakWords = useCallback((items: readonly string[]) => {
    const text = dictionarySentence(items, sourceLanguage, voiceLanguage);
    if (text === null) {setSpeechError(c("missingWord")); return;}
    speak(text);
  }, [sourceLanguage, voiceLanguage, speak, c]);
  useEffect(() => {
    if (label && autoSpeak) speakWords([label]);
  }, [autoSpeak, label, speakWords]);

  useEffect(() => { if (status === "expired") clearTranslation(); }, [status, clearTranslation]);

  async function translateSentence() {
    clearTranslation();
    stopReading();
    const controller = new AbortController();
    translationRequest.current = controller;
    setTranslating(true);
    try {
      const text = await request("/api/v1/sign-translate", raw => {
        const value = record(raw)?.text;
        if (typeof value !== "string" || !value.trim()) throw new Error("Invalid translation");
        return value;
      }, {method:"POST", body:{words:sentence, from:sourceLanguage, to:voiceLanguage}, signal:controller.signal, timeoutMs:18000});
      if (controller.signal.aborted) return;
      setTranslated(text);
      speak(text);
    } catch {
      if (controller.signal.aborted) return;
      setTranslationMessage(c("fallback"));
      const fallback = dictionarySentence(sentence, sourceLanguage, voiceLanguage);
      if (fallback !== null) {setTranslated(fallback); speak(fallback);}
      else setSpeechError(c("missingWord"));
    } finally {
      if (translationRequest.current === controller) {translationRequest.current = null; setTranslating(false);}
    }
  }

  return (
    <div className="comm-page camera-page" data-testid="sign-to-speech-page">
      <CommunicateHeader mode="camera" />
      <div className="camera-language-controls">
        <label>{c("signLanguage")}
          <select value={signLanguage} disabled={requesting || status === "expired" || conversation.saving} onChange={event => {
            camera.stop();
            changeSentence([]);
            setSpeechError("");
            setSignLanguage(event.currentTarget.value as SignLanguage);
          }}>
            <option value="vsl">VSL</option><option value="asl">ASL</option>
          </select>
        </label>
        <label>{c("voiceLanguage")}
          <select value={voiceLanguage} disabled={conversation.saving} onChange={event => {
            stopReading();
            clearTranslation();
            conversation.forget();
            setSpeechError("");
            setVoiceLanguage(event.currentTarget.value as Language);
          }}>
            <option value="vi" lang="vi">{c("vietnameseVoice")}</option><option value="en" lang="en">English</option>
          </select>
        </label>
      </div>
      <p className="camera-language-note">{signLanguage === "asl" && c("aslPrivacy")} {c("translatePrivacy")}</p>

      <p className="sr-only" role="status" aria-atomic="true">
        {requesting ? waiting : label ? c("signRecognized2", { sign: label }) : live && !error ? (lost ? noHands : waiting) : ""}
      </p>
      {!guideSeen && (
        <aside className="camera-first-guide" aria-labelledby="camera-guide-heading" data-testid="camera-first-guide">
          <div className="camera-first-guide-head">
            <span className="camera-first-guide-title">
              <Shield size={16} aria-hidden="true" />
              <h2 id="camera-guide-heading">{c("quickStartGuide")}</h2>
            </span>
            <button
              type="button"
              className="comm-btn comm-btn-primary comm-btn-small"
              data-testid="camera-guide-dismiss"
              onClick={dismissGuide}
            >{c("gotIt")}</button>
          </div>
          <ul className="camera-first-guide-list">
            <li>{c("keepYourFaceAndBothHandsInTheFrame")}</li>
            <li><span className="camera-legend">{c("handSkeleton")} <span data-side="left">{c("leftHand")}</span><span data-side="right">{c("rightHand")}</span> {c("toggleAtTheTopOfTheCameraFrame")}</span></li>
            {signLanguage === "vsl" && <li>{c("privacyFramesAreSentToSignVoiceAIForRecognition")}</li>}
            <li>{c("ifTheCameraIsBlockedOpenViaHTTPSAnd")}</li>
          </ul>
        </aside>
      )}
      <div className="comm-grid comm-grid-camera">
        <section className="comm-card camera-card" aria-labelledby="camera-heading">
          <h2 id="camera-heading" className="sr-only" ref={workspaceHeading} tabIndex={-1}>{c("signSpeech")}</h2>
          <div className="camera-preview" data-testid="camera-preview">
            {live ? <>
              <video ref={camera.attachVideo} autoPlay muted playsInline disablePictureInPicture disableRemotePlayback aria-label={c("cameraPreview")}
                className={camera.mirrored ? "camera-mirrored" : undefined} />
              {signLanguage === "vsl" && openCv && <canvas ref={camera.openCvCanvas} className={camera.mirrored ? "camera-mirrored" : undefined} />}
              <canvas ref={camera.overlay} data-testid="camera-overlay" className={camera.mirrored ? "camera-mirrored" : undefined} />
            </> : <div className="camera-guide">
              <span className="camera-guide-icon">
                {requesting ? <LoaderCircle size={26} aria-hidden="true" /> : <Video size={26} aria-hidden="true" />}
              </span>
              <strong>{requesting ? waiting : c("allowCameraAccess")}</strong>
              <p>{c("centerYourHandsAndUpperBodyInTheFrame")}</p>
            </div>}
            <div className="camera-frame" aria-hidden="true" />
            {live && pill && <span className="camera-pill" data-tone={tone} aria-hidden="true">{pill}</span>}
            {live && <div className="camera-tools">
              <button type="button" aria-label={c("showHandSkeleton")} title={skeleton ? c("hideHandSkeleton") : c("showHandSkeleton2")}
                aria-pressed={skeleton} onClick={toggleSkeleton}><Waypoints aria-hidden="true" /></button>
              {camera.canSwitch && <button type="button" aria-label={c("switchCamera")} title={c("switchCamera")} onClick={() => {
                moveFocus.current = true; stopReading(); camera.switchCamera();
              }}><SwitchCamera aria-hidden="true" /></button>}
            </div>}
            {camera.preparingOverlay && <p className="camera-preparing"><LoaderCircle aria-hidden="true" />{c("startingHandDetection")}</p>}
          </div>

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
              <div ref={modeMenuRoot} className="camera-mode-popover">
                <button
                  ref={modeMenuTrigger}
                  type="button"
                  className="camera-mode-trigger"
                  data-testid="camera-mode-trigger"
                  data-open={modeMenuOpen}
                  aria-expanded={modeMenuOpen}
                  aria-controls={modeMenuOpen ? modeMenuId : undefined}
                  onClick={() => {
                    if (modeMenuOpen) closeModeMenu(true);
                    else setModeMenuOpen(true);
                  }}
                >
                  <span className="camera-mode-trigger-label">
                    <SlidersHorizontal size={16} aria-hidden="true" />
                    <span>{c("mode")} <strong>{activeModeLabel}</strong></span>
                  </span>
                  <ChevronDown size={18} className="camera-mode-chevron" aria-hidden="true" />
                </button>
                {modeMenuOpen && (
                  <div ref={modeMenuPanel} id={modeMenuId} className="camera-mode-panel" data-testid="camera-mode-panel">
                    {signLanguage === "vsl" && <><span id={modeGroupId} className="camera-mode-section-label">{c("recognitionMode")}</span>
                    <div className="camera-mode-group" role="listbox" aria-labelledby={modeGroupId} onKeyDown={onModeKeyDown}>
                      {modes.map(([value, name]) => {
                        const selected = camera.mode === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            className="camera-mode-option"
                            data-testid={`camera-mode-option-${value}`}
                            onClick={() => selectMode(value)}
                          >
                            <span>{name}</span>
                            {selected && <Check size={16} aria-hidden="true" />}
                          </button>
                        );
                      })}
                    </div>
                    </>}
                    <div className="camera-mode-switches">
                      <label className="camera-switch">
                        <span>{c("readResultsAloud")}</span>
                        <input type="checkbox" checked={autoSpeak} onChange={(event) => setAutoSpeak(event.currentTarget.checked)} />
                      </label>
                      {signLanguage === "vsl" && <label className="camera-switch">
                        <span>{c("showOpenCVAnalysis")}<small>{c("openCVStillProcessesMovementWhenTheOverlayIsHidden")}</small></span>
                        <input type="checkbox" checked={openCv} onChange={(event) => setOpenCv(event.currentTarget.checked)} />
                      </label>}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="comm-card camera-result-card" aria-labelledby="camera-result-heading">
          <div className="comm-card-head">
            <h2 id="camera-result-heading">{c("resultsSentenceBuilder")}</h2>
            <span className="comm-badge comm-desktop-only" data-mode="camera">{c("signSpeech")}</span>
          </div>

          <div className="camera-result" data-tone={tone}>
            <div className="camera-result-main">
              <div className="camera-result-head">
                <span>{c("latestRecognizedSign")}</span>
                <span aria-hidden="true">·</span>
                <span>{label ? c("recognized") : error ? c("aINotConnected") : lost ? c("signUnclear") : c("waitingForResults")}</span>
              </div>
              <p lang={sourceLanguage} className="camera-word" data-testid={label ? "camera-result" : undefined}>{label ?? "—"}</p>
              {error ? <p className="camera-result-hint" role="alert">{error}</p> : !label && live && <p className="camera-result-hint">{camera.notSure ? c("unsure") : lost ? noHands : waiting}</p>}
              {error && <AppLink href="/app/tu-dien">{c("openDictionary")}</AppLink>}
            </div>
            <div className="camera-result-actions">
              <button type="button" className="comm-btn comm-btn-primary" aria-disabled={!label} onClick={() => {
                if (!label) return;
                changeSentence([...sentence, label]);
                camera.next();
              }}>
                <Plus size={16} aria-hidden="true" />{c("addToSentence")}</button>
              {label && <button type="button" className="comm-icon-btn" aria-label={voiceLanguage === "vi" ? c("readInVietnamese") : c("readEnglish")} title={voiceLanguage === "vi" ? c("readInVietnamese") : c("readEnglish")} onClick={() => speakWords([label])}>
                <Volume2 size={18} aria-hidden="true" />
              </button>}
            </div>
          </div>

          <div className="camera-sentence">
            <div className="camera-sentence-head">
              <h3>{c("sentenceCount", { count: sentence.length })}</h3>
              {sentence.length > 0 && <button type="button" className="comm-text-danger" onClick={() => changeSentence([])}>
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

          {translated && phrase && <p className="camera-translation" lang={voiceLanguage} role="status">{translated}</p>}
          {translationMessage && <p role="status">{translationMessage}</p>}
          <div className="camera-result-footer">
            <button type="button" className="comm-btn comm-btn-outline" disabled={!phrase || sentence.length > 40 || translating} onClick={translateSentence}>
              {translating ? c("translating") : c("translateSentence")}
            </button>
            <button type="button" className="comm-btn comm-btn-primary" disabled={!phrase} onClick={() => translated ? speak(translated) : speakWords(sentence)}>
              <Volume2 size={17} aria-hidden="true" />{c("playSpeech")}</button>
            <button type="button" className="comm-btn comm-btn-outline" disabled={!phrase || conversation.saving} data-testid="communicate-save-history"
              onClick={() => void conversation.save(phrase)}>
              <BookmarkCheck size={17} aria-hidden="true" />{conversation.saving ? c("saving") : c("saveConversation")}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
